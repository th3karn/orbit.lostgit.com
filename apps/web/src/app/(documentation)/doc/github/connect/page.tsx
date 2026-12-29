import { CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Connect GitHub",
};

export default function DocGitHubConnectPage() {
  return (
    <article className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Connect GitHub &amp; Setup URL</h1>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        GitHub App user authorization and installation setup use single-use state nonces stored as
        SHA-256 digests in <code>orbit_private.github_authorization_states</code>. Orbit never
        trusts an <code>installation_id</code> query parameter alone.
      </p>
      <CodeBlock
        title="GitHub App URL Configuration"
        language="text"
        code={`Homepage URL : https://orbit.lostgit.com\nCallback URL : https://orbit.lostgit.com/github/callback\nSetup URL    : https://orbit.lostgit.com/github/setup\nWebhook URL  : https://orbit.lostgit.com/api/v1/webhooks/github`}
      />
    </article>
  );
}
