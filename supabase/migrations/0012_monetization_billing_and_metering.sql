-- Orbit Phase 14 — Migration 0012: Monetization, Subscriptions, Usage Metering & Billing
-- Additive migration preserving Phases 08–13.
-- All monetary amounts stored as integer minor currency units (never floats).
-- Direct browser mutations on financial records are strictly blocked by RLS.

create table if not exists orbit_private.platform_finance_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.am_i_platform_finance_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from orbit_private.platform_finance_admins where user_id = auth.uid()
  );
$$;
revoke all on function public.am_i_platform_finance_admin() from public, anon;
grant execute on function public.am_i_platform_finance_admin() to authenticated;

create table if not exists public.billing_plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_id text not null check (plan_id in ('community', 'cloud-free', 'pro', 'team')),
  version text not null,
  display_name text not null,
  illustrative_only boolean not null default true,
  entitlements jsonb not null,
  created_at timestamptz not null default now(),
  unique (plan_id, version)
);

create table if not exists public.billing_plan_prices (
  price_version_id text primary key,
  plan_version_id uuid not null references public.billing_plan_versions(id) on delete restrict,
  currency text not null check (currency in ('INR', 'USD')),
  interval text not null check (interval in ('monthly', 'annual')),
  amount_minor bigint not null check (amount_minor >= 0),
  provider text not null check (provider in ('none', 'razorpay-test', 'deterministic-test')),
  environment text not null check (environment in ('test', 'sandbox', 'live')),
  provider_plan_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.billing_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id) on delete cascade,
  provider text not null check (provider in ('none', 'razorpay-test', 'deterministic-test')),
  environment text not null default 'test' check (environment in ('test', 'sandbox', 'live')),
  provider_customer_id text,
  currency text not null default 'INR' check (currency in ('INR', 'USD')),
  overage_cap_minor bigint not null default 0 check (overage_cap_minor >= 0),
  overage_consent_given boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_billing_customer_unique
  on public.billing_accounts(provider, environment, provider_customer_id)
  where provider_customer_id is not null;

create table if not exists public.organization_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  plan_id text not null check (plan_id in ('community', 'cloud-free', 'pro', 'team')),
  price_version_id text not null references public.billing_plan_prices(price_version_id) on delete restrict,
  provider_subscription_id text unique,
  access_state text not null check (
    access_state in ('pending', 'active', 'past_due', 'grace', 'scheduled_cancel', 'expired', 'recovered')
  ),
  cancel_at_period_end boolean not null default false,
  current_period_start timestamptz not null,
  current_period_end timestamptz not null,
  check (current_period_end > current_period_start),
  updated_at timestamptz not null default now()
);

create table if not exists public.usage_reservations (
  operation_id text primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  resource text not null check (
    resource in ('build_seconds', 'workspace_seconds', 'storage_bytes', 'storage_byte_seconds', 'seats')
  ),
  period_key text not null,
  reserved_quantity bigint not null check (reserved_quantity >= 0),
  reserved_amount_minor bigint not null default 0 check (reserved_amount_minor >= 0),
  worker_lease_generation integer not null default 1,
  status text not null default 'OPEN' check (status in ('OPEN', 'SETTLED', 'RELEASED')),
  settled_quantity bigint,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.usage_ledger (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  source_event_id text not null,
  resource text not null check (
    resource in ('build_seconds', 'workspace_seconds', 'storage_bytes', 'storage_byte_seconds', 'seats')
  ),
  period_key text not null,
  quantity bigint not null check (quantity >= 0),
  billable boolean not null default true,
  amount_minor bigint not null default 0 check (amount_minor >= 0),
  currency text not null check (currency in ('INR', 'USD')),
  correction_of_id uuid references public.usage_ledger(id) on delete restrict,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  unique (organization_id, source_event_id)
);

create table if not exists public.usage_period_summaries (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period_key text not null,
  resource text not null,
  used_quantity bigint not null default 0 check (used_quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (organization_id, period_key, resource)
);

create table if not exists orbit_private.payment_webhook_inbox (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  environment text not null,
  provider_event_id text not null,
  event_type text not null,
  status text not null default 'PENDING' check (status in ('PENDING', 'PROCESSED', 'DUPLICATE', 'DEAD_LETTER')),
  attempts integer not null default 0,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, environment, provider_event_id)
);

create table if not exists public.billing_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  provider_invoice_id text unique,
  environment text not null default 'test' check (environment in ('test', 'sandbox', 'live')),
  currency text not null check (currency in ('INR', 'USD')),
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  total_minor bigint not null check (total_minor >= 0),
  status text not null check (status in ('preview', 'issued', 'paid', 'void')),
  period_start timestamptz not null,
  period_end timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_id uuid references public.billing_invoices(id) on delete set null,
  provider_payment_id text unique not null,
  environment text not null default 'test' check (environment in ('test', 'sandbox', 'live')),
  currency text not null check (currency in ('INR', 'USD')),
  amount_minor bigint not null check (amount_minor >= 0),
  status text not null check (status in ('captured', 'failed')),
  created_at timestamptz not null default now()
);

create table if not exists public.billing_refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.billing_payments(id) on delete restrict,
  provider_refund_id text unique not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency in ('INR', 'USD')),
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.billing_audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  operation text not null,
  outcome text not null,
  correlation_id text,
  created_at timestamptz not null default now()
);

alter table public.billing_plan_versions enable row level security;
alter table public.billing_plan_prices enable row level security;
alter table public.billing_accounts enable row level security;
alter table public.organization_subscriptions enable row level security;
alter table public.usage_reservations enable row level security;
alter table public.usage_ledger enable row level security;
alter table public.usage_period_summaries enable row level security;
alter table public.billing_invoices enable row level security;
alter table public.billing_payments enable row level security;
alter table public.billing_refunds enable row level security;
alter table public.billing_audit_logs enable row level security;

revoke all on orbit_private.platform_finance_admins from anon, authenticated;
revoke all on orbit_private.payment_webhook_inbox from anon, authenticated;

-- Public read-only catalog visibility; zero client writes anywhere in billing.
drop policy if exists billing_plans_select_all on public.billing_plan_versions;
create policy billing_plans_select_all on public.billing_plan_versions for select using (true);

drop policy if exists billing_prices_select_all on public.billing_plan_prices;
create policy billing_prices_select_all on public.billing_plan_prices for select using (true);

-- Tenant-scoped reads for org owners/members (direct INSERT/UPDATE/DELETE intentionally absent = denied).
drop policy if exists billing_usage_member_select on public.usage_period_summaries;
create policy billing_usage_member_select on public.usage_period_summaries
  for select to authenticated
  using (
    exists (
      select 1 from public.organization_members m
      where m.organization_id = usage_period_summaries.organization_id
        and m.user_id = auth.uid()
        and m.status = 'ACTIVE'
    )
  );

drop policy if exists billing_invoices_owner_select on public.billing_invoices;
create policy billing_invoices_owner_select on public.billing_invoices
  for select to authenticated
  using (
    public.am_i_platform_finance_admin() or exists (
      select 1 from public.organization_members m
      where m.organization_id = billing_invoices.organization_id
        and m.user_id = auth.uid()
        and m.role = 'OWNER'
        and m.status = 'ACTIVE'
    )
  );

drop policy if exists billing_payments_finance_select on public.billing_payments;
create policy billing_payments_finance_select on public.billing_payments
  for select to authenticated
  using (public.am_i_platform_finance_admin());

drop policy if exists billing_refunds_finance_select on public.billing_refunds;
create policy billing_refunds_finance_select on public.billing_refunds
  for select to authenticated
  using (public.am_i_platform_finance_admin());
