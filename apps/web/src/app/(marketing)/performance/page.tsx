import type { Metadata } from "next";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
} from "@orbit/ui";

export const metadata: Metadata = {
  title: "Performance Benchmarks",
  description:
    "Verified synthetic benchmark measurements collected inside isolated os.tmpdir() fixtures.",
};

export default function PerformancePage() {
  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <Badge variant="accent">Verified Synthetic Local Measurements</Badge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Performance Benchmarks
        </h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] sm:text-base">
          All numbers below come directly from isolated <code>os.tmpdir()</code> runs on Windows 11
          x64 (4 logical CPUs, 7.65 GiB RAM, Node.js v26.7.0, pnpm 12.31.0, npm 11.19.0). Zero real
          repositories or external networks were used.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Phase 04 Local Mock-Registry Install Timing (3 runs each)</CardTitle>
          <CardDescription>3 synthetic packages × 64 KiB payload, scripts disabled</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto text-xs">
          <table className="w-full text-left font-mono">
            <thead className="border-b border-[var(--orbit-border)] text-[var(--orbit-fg-muted)]">
              <tr>
                <th className="py-2 pr-4">Mode</th>
                <th className="py-2 pr-4 text-right">Min (ms)</th>
                <th className="py-2 pr-4 text-right">Median (ms)</th>
                <th className="py-2 text-right">Max (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--orbit-border)]">
              <tr>
                <td className="py-2 pr-4">npm cold</td>
                <td className="pr-4 text-right">984.97</td>
                <td className="pr-4 text-right">1,038.79</td>
                <td className="text-right">1,048.53</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">pnpm cold</td>
                <td className="pr-4 text-right">188.91</td>
                <td className="pr-4 text-right">205.98</td>
                <td className="text-right">216.85</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">pnpm warm shared store</td>
                <td className="pr-4 text-right">118.58</td>
                <td className="pr-4 text-right">121.90</td>
                <td className="text-right">240.87</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">pnpm offline frozen</td>
                <td className="pr-4 text-right">93.66</td>
                <td className="pr-4 text-right">101.00</td>
                <td className="text-right">114.02</td>
              </tr>
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Phase 05 TypeScript Baseline vs Rust Native</CardTitle>
          <CardDescription>100 synthetic projects (300 files)</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-xs text-[var(--orbit-fg-muted)]">
          <p>
            TypeScript baseline:{" "}
            <strong className="font-mono text-[var(--orbit-fg)]">
              348.76 ms cold / 345.15 ms warm
            </strong>{" "}
            (`compare`: <strong className="font-mono text-[var(--orbit-fg)]">359.94 ms</strong>).
          </p>
          <p>
            Rust native engine: <Badge variant="warning">BLOCKED locally</Badge> — Visual Studio C++
            Build Tools (<code>link.exe</code>) are not installed on this workstation, so no Rust
            timings or speedup claims are published.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Reproduce Locally</CardTitle>
        </CardHeader>
        <CardContent>
          <CodeBlock
            language="powershell"
            code={`pnpm benchmark:install\npnpm benchmark:sharing\npnpm benchmark:migration\npnpm benchmark:compare`}
          />
        </CardContent>
      </Card>
    </div>
  );
}
