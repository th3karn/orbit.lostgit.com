import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Linux & VPS Deployment",
};

export default function DocSelfHostLinuxPage() {
  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Linux &amp; VPS Deployment</h1>
        <Badge variant="neutral">Config Ready / Live VPS Pending</Badge>
      </div>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        <code>docker-compose.linux.yml</code> configures a private single-server deployment with{" "}
        <code>publicRegistrationEnabled=false</code> and{" "}
        <code>untrustedExecutionEnabled=false</code>. Point your DNS <code>A</code>/
        <code>AAAA</code> records manually to the server IP before starting Caddy—Orbit never
        modifies live DNS.
      </p>
      <CodeBlock
        title="Single-Server Setup"
        language="bash"
        code={`pnpm selfhost:init -- --mode single-server --base-url https://orbit.example.com
pnpm selfhost:doctor -- --require-docker
pnpm selfhost:up`}
      />
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Remember that <code>NEXT_PUBLIC_*</code> values are compiled at build time in{" "}
        <code>Dockerfile.web</code>. Changing your base URL or Supabase public URL requires
        rebuilding the <code>orbit-web</code> image. Serve untrusted previews on a separate
        registrable domain so control-plane cookies are never shared.
      </p>
    </article>
  );
}
