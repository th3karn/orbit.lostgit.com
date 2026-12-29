import { formatBytes, formatNullableBytes } from "@orbit/storage";
import type { OrbitAnalysisBundle, PrecisionStorageMeasurement } from "@orbit/types";
import { parseBigIntBytes } from "@orbit/types";
import { redactAnalysisBundle } from "../redact.js";

export interface HtmlReportOptions {
  redactPaths?: boolean | undefined;
}

function stripControlChars(str: string): string {
  let out = "";
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    // Keep tab (9), LF (10), CR (13); strip C0/DEL control bytes
    if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127) {
      continue;
    }
    out += str[i] ?? "";
  }
  return out;
}

export function escapeHtml(input: string | number | boolean | null | undefined): string {
  if (input === null || input === undefined) {
    return "";
  }
  return stripControlChars(String(input))
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/`/g, "&#96;");
}

function fmtMeasurement(m: PrecisionStorageMeasurement): string {
  if (m.bytes === null) {
    return `Unavailable (${m.quality})`;
  }
  return formatBytes(parseBigIntBytes(m.bytes));
}

function renderSvgTopProjectsChart(bundle: OrbitAnalysisBundle): string {
  const sorted = [...bundle.projects]
    .map((p) => ({
      name: p.name,
      bytes:
        BigInt(Math.max(0, p.logicalDependencyBytes ?? 0)) +
        BigInt(Math.max(0, p.logicalCacheBytes ?? 0)) +
        BigInt(Math.max(0, p.logicalBuildBytes ?? 0)),
    }))
    .sort((a, b) => (b.bytes > a.bytes ? 1 : b.bytes < a.bytes ? -1 : 0))
    .slice(0, 8);

  if (sorted.length === 0) {
    return `<p class="muted">No project storage usage recorded for chart visualization.</p>`;
  }

  const maxBytes = sorted[0]?.bytes && sorted[0].bytes > 0n ? sorted[0].bytes : 1n;
  const barHeight = 24;
  const gap = 8;
  const width = 640;
  const height = sorted.length * (barHeight + gap) + 16;

  const bars = sorted
    .map((item, idx) => {
      const y = 8 + idx * (barHeight + gap);
      const ratio = Number((item.bytes * 1000n) / maxBytes) / 1000;
      const barW = Math.max(4, Math.round(ratio * 360));
      return `
        <g transform="translate(0, ${y})">
          <text x="0" y="16" font-size="12" fill="currentColor">${escapeHtml(item.name.slice(0, 22))}</text>
          <rect x="170" y="3" width="${barW}" height="18" rx="4" fill="#8B5CF6" opacity="0.88" />
          <text x="${178 + barW}" y="16" font-size="11" fill="currentColor">${escapeHtml(formatBytes(item.bytes))}</text>
        </g>
      `;
    })
    .join("");

  return `<svg viewBox="0 0 ${width} ${height}" class="chart" role="img" aria-label="Largest projects by logical storage">${bars}</svg>`;
}

/**
 * Generates a completely self-contained, offline HTML report with strict escaping and zero
 * external CDN, font, image, or JavaScript execution dependencies.
 */
export function formatAnalysisHtml(
  inputBundle: OrbitAnalysisBundle,
  options: HtmlReportOptions = {},
): string {
  const bundle = options.redactPaths ? redactAnalysisBundle(inputBundle) : inputBundle;

  const measurementRows: Array<[string, PrecisionStorageMeasurement]> = [
    ["1. Logical Storage", bundle.measurements.logicalStorage],
    ["2. Unique Identity Storage", bundle.measurements.uniqueIdentityStorage],
    ["3. Allocated Storage", bundle.measurements.allocatedStorage],
    ["4. Shared Identity Storage", bundle.measurements.sharedIdentityStorage],
    ["5. Duplicate Content Storage", bundle.measurements.duplicateContentStorage],
    ["6. Est. Optimization Opportunity", bundle.measurements.estimatedOptimizationOpportunity],
    ["7. Confirmed Recovered Storage", bundle.measurements.confirmedRecoveredStorage],
  ];

  const inactivityByProject = new Map(bundle.inactivity.map((a) => [a.projectId, a]));

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
  <title>Orbit Storage Intelligence Report</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #09090b;
      --surface: #111113;
      --border: #27272a;
      --text: #fafafa;
      --muted: #a1a1aa;
      --accent: #8b5cf6;
    }
    @media (prefers-color-scheme: light) {
      :root {
        --bg: #fafafa;
        --surface: #ffffff;
        --border: #e4e4e7;
        --text: #09090b;
        --muted: #52525b;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 2rem;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    main { max-width: 1120px; margin: 0 auto; }
    h1, h2, h3 { margin: 0 0 0.75rem; font-weight: 600; }
    .meta { color: var(--muted); font-size: 0.9rem; margin-bottom: 1.5rem; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 1rem; margin-bottom: 2rem; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 0.5rem;
      padding: 1rem;
    }
    .card .label { font-size: 0.8rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .card .value { font-size: 1.4rem; font-weight: 600; margin-top: 0.25rem; }
    .card .quality { font-size: 0.8rem; color: var(--accent); margin-top: 0.25rem; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 2rem; font-size: 0.9rem; }
    th, td { text-align: left; padding: 0.65rem 0.75rem; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { color: var(--muted); font-weight: 500; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.85em; }
    .chart { width: 100%; max-width: 680px; height: auto; display: block; margin: 0.5rem 0 1.5rem; }
    .muted { color: var(--muted); }
    section { margin-bottom: 2.5rem; }
    ul { margin: 0.5rem 0; padding-left: 1.25rem; }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>Orbit Storage Intelligence Report</h1>
      <p class="meta">
        Root: <code>${escapeHtml(bundle.rootPath)}</code> · Generated: ${escapeHtml(bundle.generatedAt)} ·
        Mode: <code>${escapeHtml(bundle.mode)}</code> · Schema: <code>${escapeHtml(bundle.schemaVersion)}</code> ·
        Redacted Paths: ${escapeHtml(bundle.redactedPaths ? "Yes" : "No")}
      </p>
    </header>

    <section>
      <h2>Seven Storage Measurements</h2>
      <div class="grid">
        ${measurementRows
          .map(
            ([label, m]) => `
          <div class="card">
            <div class="label">${escapeHtml(label)}</div>
            <div class="value">${escapeHtml(fmtMeasurement(m))}</div>
            <div class="quality">quality: ${escapeHtml(m.quality)}</div>
            <div class="muted" style="font-size:0.8rem;margin-top:0.35rem;">${escapeHtml(m.method)}</div>
          </div>
        `,
          )
          .join("")}
      </div>
    </section>

    <section>
      <h2>Largest Projects by Logical Storage</h2>
      <div class="card">${renderSvgTopProjectsChart(bundle)}</div>
    </section>

    <section>
      <h2>Discovered Projects (${escapeHtml(bundle.projects.length)})</h2>
      <table>
        <thead>
          <tr>
            <th>Project</th>
            <th>Frameworks</th>
            <th>PM</th>
            <th>Dependencies</th>
            <th>Cache</th>
            <th>Build</th>
            <th>Physical</th>
            <th>Activity</th>
          </tr>
        </thead>
        <tbody>
          ${bundle.projects
            .map((p) => {
              const act = inactivityByProject.get(p.id);
              return `<tr>
                <td><strong>${escapeHtml(p.name)}</strong><br /><code>${escapeHtml(p.path)}</code></td>
                <td>${escapeHtml(p.frameworks.join(", "))}</td>
                <td>${escapeHtml(p.packageManager)}</td>
                <td>${escapeHtml(formatNullableBytes(p.logicalDependencyBytes))}</td>
                <td>${escapeHtml(formatNullableBytes(p.logicalCacheBytes))}</td>
                <td>${escapeHtml(formatNullableBytes(p.logicalBuildBytes))}</td>
                <td>${escapeHtml(p.physicalSizeBytes !== null ? formatBytes(p.physicalSizeBytes) : `Unavailable (${p.physicalSizeStatus})`)}</td>
                <td>${escapeHtml(act?.category ?? "unknown")}${act?.daysSinceObservedSourceActivity !== null && act?.daysSinceObservedSourceActivity !== undefined ? ` (${escapeHtml(act.daysSinceObservedSourceActivity)}d)` : ""}</td>
              </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </section>

    <section>
      <h2>Recommendations (${escapeHtml(bundle.recommendations.length)})</h2>
      <table>
        <thead>
          <tr>
            <th>Title</th>
            <th>Category</th>
            <th>Confidence / Risk</th>
            <th>Overlap-Adjusted Opportunity</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>
          ${bundle.recommendations
            .map(
              (r) => `<tr>
                <td><strong>${escapeHtml(r.title)}</strong><br /><span class="muted">${escapeHtml(r.description)}</span></td>
                <td><code>${escapeHtml(r.category)}</code></td>
                <td>${escapeHtml(r.confidence)} / ${escapeHtml(r.risk)}</td>
                <td>${escapeHtml(formatBytes(parseBigIntBytes(r.overlapAdjustedLogicalOpportunityBytes)))}</td>
                <td>${escapeHtml(r.suggestedFutureAction)}</td>
              </tr>`,
            )
            .join("")}
        </tbody>
      </table>
    </section>

    <section>
      <h2>Methodology &amp; Limitations</h2>
      <div class="card">
        <ul>
          ${bundle.methodology.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}
        </ul>
      </div>
    </section>
  </main>
</body>
</html>
`;
}
