import { z } from "zod";

export const STUDIO_ERROR_CODES = [
  "WORKSPACE_NOT_READY",
  "WORKSPACE_SLEEPING",
  "WORKSPACE_DISCONNECTED",
  "SESSION_EXPIRED",
  "PERMISSION_DENIED",
  "FILE_NOT_FOUND",
  "FILE_ALREADY_EXISTS",
  "FILE_CONFLICT",
  "FILE_TOO_LARGE",
  "UNSUPPORTED_ENCODING",
  "READ_ONLY_FILE",
  "STORAGE_QUOTA_EXCEEDED",
  "TERMINAL_UNAVAILABLE",
  "PREVIEW_UNAVAILABLE",
  "LANGUAGE_SERVICE_UNAVAILABLE",
  "VALIDATION_ERROR",
] as const;
export type StudioErrorCode = (typeof STUDIO_ERROR_CODES)[number];

export const DOCUMENT_STATES = [
  "CLEAN",
  "DIRTY",
  "SAVING",
  "SAVED",
  "SAVE_FAILED",
  "CONFLICT",
  "READ_ONLY",
  "DELETED_REMOTELY",
  "RECOVERY_REQUIRED",
] as const;
export type DocumentState = (typeof DOCUMENT_STATES)[number];

export const TERMINAL_SESSION_STATES = [
  "CONNECTING",
  "CONNECTED",
  "DISCONNECTED",
  "RECONNECTING",
  "EXITED",
  "FAILED",
  "REVOKED",
] as const;
export type TerminalSessionState = (typeof TERMINAL_SESSION_STATES)[number];

export const STUDIO_CONNECTION_STATES = [
  "CONNECTED",
  "CONNECTING",
  "RECONNECTING",
  "OFFLINE",
  "WORKSPACE_STOPPED",
  "AUTHENTICATION_REQUIRED",
  "ACCESS_REVOKED",
  "RECOVERY_REQUIRED",
] as const;
export type StudioConnectionState = (typeof STUDIO_CONNECTION_STATES)[number];

export const STUDIO_DESIGN_TOKENS = {
  appBg: "#090B0F",
  editorBg: "#0B0D11",
  activityBarBg: "#090A0E",
  explorerBg: "#101217",
  panelBg: "#0D1015",
  terminalBg: "#090B0F",
  activeTabBg: "#181B23",
  inactiveTabBg: "#101217",
  border: "#252832",
  fgPrimary: "#E5E7EB",
  fgSecondary: "#9CA3AF",
  fgMuted: "#7C8494",
  accent: "#8B5CF6",
  success: "#22C55E",
  warning: "#F59E0B",
  danger: "#EF4444",
  info: "#3B82F6",
  defaultFontSize: 14,
  defaultLineHeight: 22,
  defaultTabSize: 2,
} as const;

export const PREVIEW_VIEWPORT_PRESETS = [
  { id: "mobile-sm", label: "Small Mobile", width: 320, height: 568 },
  { id: "mobile-std", label: "Standard Mobile", width: 390, height: 844 },
  { id: "mobile-lg", label: "Large Mobile", width: 430, height: 932 },
  { id: "tablet", label: "Tablet", width: 768, height: 1024 },
  { id: "laptop", label: "Laptop", width: 1366, height: 768 },
  { id: "desktop", label: "Desktop", width: 1440, height: 900 },
  { id: "desktop-lg", label: "Large Desktop", width: 1920, height: 1080 },
] as const;

export const DEFAULT_SEARCH_EXCLUSIONS = [
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  "coverage",
  ".turbo",
] as const;

export const MAX_EDITOR_FILE_BYTES = 5 * 1024 * 1024; // 5 MiB guard
export const MAX_REALTIME_PAYLOAD_BYTES = 256 * 1024; // 256 KiB per WS frame

export const STUDIO_LANGUAGE_CAPABILITIES = [
  {
    id: "typescript",
    label: "TypeScript",
    highlighting: true,
    completion: "browser-basic",
    diagnostics: "browser-basic",
  },
  {
    id: "javascript",
    label: "JavaScript",
    highlighting: true,
    completion: "browser-basic",
    diagnostics: "browser-basic",
  },
  {
    id: "json",
    label: "JSON",
    highlighting: true,
    completion: "browser-basic",
    diagnostics: "schema-basic",
  },
  {
    id: "html",
    label: "HTML",
    highlighting: true,
    completion: "browser-basic",
    diagnostics: "basic",
  },
  {
    id: "css",
    label: "CSS / SCSS",
    highlighting: true,
    completion: "browser-basic",
    diagnostics: "basic",
  },
  {
    id: "markdown",
    label: "Markdown",
    highlighting: true,
    completion: "none",
    diagnostics: "none",
  },
  { id: "yaml", label: "YAML", highlighting: true, completion: "none", diagnostics: "none" },
  { id: "sql", label: "SQL", highlighting: true, completion: "none", diagnostics: "none" },
  { id: "rust", label: "Rust", highlighting: true, completion: "none", diagnostics: "none" },
  { id: "python", label: "Python", highlighting: true, completion: "none", diagnostics: "none" },
  { id: "shell", label: "Shell", highlighting: true, completion: "none", diagnostics: "none" },
  {
    id: "dockerfile",
    label: "Dockerfile",
    highlighting: true,
    completion: "none",
    diagnostics: "none",
  },
] as const;

export const StudioShortcutSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  category: z.enum(["File", "Edit", "View", "Terminal", "Navigation", "Workspace"]),
  binding: z.string().min(1),
  destructive: z.boolean().default(false),
});
export type StudioShortcut = z.infer<typeof StudioShortcutSchema>;

export const DEFAULT_STUDIO_SHORTCUTS: readonly StudioShortcut[] = [
  { id: "file.save", label: "Save File", category: "File", binding: "Mod+S", destructive: false },
  {
    id: "file.saveAll",
    label: "Save All",
    category: "File",
    binding: "Mod+Shift+S",
    destructive: false,
  },
  {
    id: "nav.quickOpen",
    label: "Quick Open",
    category: "Navigation",
    binding: "Mod+P",
    destructive: false,
  },
  {
    id: "nav.commandPalette",
    label: "Command Palette",
    category: "Navigation",
    binding: "Mod+Shift+P",
    destructive: false,
  },
  { id: "edit.find", label: "Find", category: "Edit", binding: "Mod+F", destructive: false },
  { id: "edit.replace", label: "Replace", category: "Edit", binding: "Mod+H", destructive: false },
  {
    id: "search.global",
    label: "Global Search",
    category: "Navigation",
    binding: "Mod+Shift+F",
    destructive: false,
  },
  {
    id: "view.toggleSidebar",
    label: "Toggle Sidebar",
    category: "View",
    binding: "Mod+B",
    destructive: false,
  },
  {
    id: "view.toggleBottomPanel",
    label: "Toggle Bottom Panel",
    category: "View",
    binding: "Mod+J",
    destructive: false,
  },
  {
    id: "terminal.toggle",
    label: "Toggle Terminal",
    category: "Terminal",
    binding: "Ctrl+`",
    destructive: false,
  },
  {
    id: "view.splitEditor",
    label: "Split Editor",
    category: "View",
    binding: "Mod+\\",
    destructive: false,
  },
  {
    id: "settings.open",
    label: "Open Settings",
    category: "View",
    binding: "Mod+,",
    destructive: false,
  },
] as const;

export function detectShortcutConflicts(shortcuts: readonly StudioShortcut[]): string[] {
  const seen = new Map<string, string>();
  const conflicts: string[] = [];
  for (const s of shortcuts) {
    const key = s.binding.toLowerCase();
    const existing = seen.get(key);
    if (existing) {
      conflicts.push(`${key}: ${existing} <-> ${s.id}`);
    } else {
      seen.set(key, s.id);
    }
  }
  return conflicts;
}

export const StudioEditorSettingsSchema = z
  .object({
    theme: z.enum(["orbit-dark", "orbit-light", "system"]).default("orbit-dark"),
    fontSize: z.number().int().min(10).max(28).default(14),
    lineHeight: z.number().int().min(14).max(40).default(22),
    tabSize: z.number().int().min(2).max(8).default(2),
    insertSpaces: z.boolean().default(true),
    wordWrap: z.enum(["off", "on", "bounded"]).default("off"),
    minimap: z.boolean().default(true),
    lineNumbers: z.enum(["on", "off", "relative"]).default("on"),
    autoSave: z.enum(["off", "afterDelay", "onFocusChange"]).default("afterDelay"),
    autoSaveDelayMs: z.number().int().min(500).max(30_000).default(1500),
    formatOnSave: z.boolean().default(false),
    terminalScrollback: z.number().int().min(200).max(10_000).default(2000),
    confirmMultilinePaste: z.boolean().default(true),
  })
  .strict();
export type StudioEditorSettings = z.infer<typeof StudioEditorSettingsSchema>;

export const REALTIME_MESSAGE_TYPES = [
  "SESSION_INIT",
  "CONNECTION_STATUS",
  "TERMINAL_DATA",
  "TERMINAL_RESIZE",
  "TERMINAL_EXIT",
  "FILE_CHANGED",
  "FILE_CONFLICT",
  "DIAGNOSTICS_UPDATE",
  "RUNTIME_STATUS",
  "HEARTBEAT",
  "CANCEL",
] as const;

export const RealtimeEnvelopeSchema = z.object({
  protocolVersion: z.literal("1.0.0"),
  type: z.enum(REALTIME_MESSAGE_TYPES),
  requestId: z.string().min(1).max(64),
  sessionId: z.string().min(1).max(64),
  workspaceId: z.string().uuid(),
  runtimeGeneration: z.number().int().min(1),
  sequence: z.number().int().min(0),
  payload: z.record(z.string(), z.unknown()),
});
export type RealtimeEnvelope = z.infer<typeof RealtimeEnvelopeSchema>;

export const StudioSearchRequestSchema = z
  .object({
    query: z.string().min(1).max(300),
    caseSensitive: z.boolean().default(false),
    wholeWord: z.boolean().default(false),
    useRegex: z.boolean().default(false),
    includePattern: z.string().max(120).optional(),
    excludePatterns: z.array(z.string().max(120)).max(20).optional(),
    maxResults: z.number().int().min(1).max(500).default(100),
  })
  .strict();

export const StudioFileMoveSchema = z
  .object({
    fromPath: z.string().min(1).max(500),
    toPath: z.string().min(1).max(500),
  })
  .strict();

export function normalizeWorkspaceRelativePath(raw: string): string | null {
  if (!raw || raw.includes("\0") || raw.includes("\n") || raw.includes("\r")) {
    return null;
  }
  const normalized = raw.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
  if (!normalized || /^[A-Za-z]:/.test(normalized)) {
    return null;
  }
  const segments = normalized.split("/");
  if (segments.some((s) => s === "" || s === "." || s === "..")) {
    return null;
  }
  return segments.join("/");
}

/**
 * Revision-aware document save state tracker.
 * Guarantees slower save A never marks newer edit B as CLEAN.
 */
export interface SaveTrackerState {
  readonly localVersion: number;
  readonly savedVersion: number;
  readonly fileRevision: string;
  readonly state: DocumentState;
  readonly inflightVersion: number | null;
}

export function createSaveTracker(initialRevision: string): SaveTrackerState {
  return {
    localVersion: 0,
    savedVersion: 0,
    fileRevision: initialRevision,
    state: "CLEAN",
    inflightVersion: null,
  };
}

export function markDocumentEdited(prev: SaveTrackerState): SaveTrackerState {
  return {
    ...prev,
    localVersion: prev.localVersion + 1,
    state: prev.inflightVersion !== null ? "SAVING" : "DIRTY",
  };
}

export function beginDocumentSave(prev: SaveTrackerState): SaveTrackerState {
  return {
    ...prev,
    inflightVersion: prev.localVersion,
    state: "SAVING",
  };
}

export function completeDocumentSave(
  prev: SaveTrackerState,
  persistedVersion: number,
  newRevision: string,
): SaveTrackerState {
  const stillDirty = prev.localVersion > persistedVersion;
  return {
    ...prev,
    savedVersion: Math.max(prev.savedVersion, persistedVersion),
    fileRevision: newRevision,
    inflightVersion: null,
    state: stillDirty ? "DIRTY" : "SAVED",
  };
}

export function detectLanguageFromPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "typescript";
  if (
    lower.endsWith(".js") ||
    lower.endsWith(".jsx") ||
    lower.endsWith(".mjs") ||
    lower.endsWith(".cjs")
  )
    return "javascript";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "html";
  if (lower.endsWith(".css") || lower.endsWith(".scss")) return "css";
  if (lower.endsWith(".md") || lower.endsWith(".mdx")) return "markdown";
  if (lower.endsWith(".yml") || lower.endsWith(".yaml")) return "yaml";
  if (lower.endsWith(".sql")) return "sql";
  if (lower.endsWith(".rs")) return "rust";
  if (lower.endsWith(".py")) return "python";
  if (lower.endsWith(".sh")) return "shell";
  if (lower.endsWith("dockerfile") || lower.includes("dockerfile.")) return "dockerfile";
  return "plaintext";
}

export function validatePreviewOriginIsolation(params: {
  readonly controlPlaneOrigin: string;
  readonly previewOrigin: string | null | undefined;
}): { readonly safe: boolean; readonly reason: string } {
  if (!params.previewOrigin?.trim()) {
    return {
      safe: false,
      reason:
        "Isolated preview origin is not configured. Untrusted HTML must never load on the main Orbit origin.",
    };
  }
  try {
    const cp = new URL(params.controlPlaneOrigin);
    const pv = new URL(params.previewOrigin);
    if (pv.protocol !== "https:" && pv.protocol !== "http:") {
      return { safe: false, reason: "Preview origin must use http(s)." };
    }
    if (cp.origin === pv.origin) {
      return {
        safe: false,
        reason: "Preview origin matches control-plane origin; origin separation is mandatory.",
      };
    }
    return { safe: true, reason: "Preview origin is isolated from the control plane." };
  } catch {
    return { safe: false, reason: "Invalid preview origin URL." };
  }
}

export function validateRealtimeOrigin(params: {
  readonly requestOrigin: string | null | undefined;
  readonly allowedOrigins: readonly string[];
}): boolean {
  if (!params.requestOrigin) return false;
  return params.allowedOrigins.includes(params.requestOrigin);
}
