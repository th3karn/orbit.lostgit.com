import type { OrbitConfig } from "@orbit/types";

export type LogLevel = OrbitConfig["logLevel"];

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
};

export interface LoggerSink {
  write(line: string): void;
}

export interface OrbitLoggerOptions {
  level?: LogLevel;
  scope?: string;
  sink?: LoggerSink;
}

const SENSITIVE_KEY_PATTERN = /(secret|token|password|api_?key|service_role|auth)/i;

export function redactSensitiveData(value: unknown): unknown {
  if (value === null || value === undefined || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item));
  }
  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      output[key] = "[REDACTED]";
    } else {
      output[key] = redactSensitiveData(entry);
    }
  }
  return output;
}

export class OrbitLogger {
  private readonly level: LogLevel;
  private readonly scope: string;
  private readonly sink: LoggerSink;

  constructor(options: OrbitLoggerOptions = {}) {
    this.level = options.level ?? "warn";
    this.scope = options.scope ?? "orbit";
    this.sink = options.sink ?? {
      write(line: string) {
        process.stderr.write(`${line}\n`);
      },
    };
  }

  child(scope: string): OrbitLogger {
    return new OrbitLogger({
      level: this.level,
      scope: `${this.scope}:${scope}`,
      sink: this.sink,
    });
  }

  error(message: string, context?: Record<string, unknown>): void {
    this.log("error", message, context);
  }

  warn(message: string, context?: Record<string, unknown>): void {
    this.log("warn", message, context);
  }

  info(message: string, context?: Record<string, unknown>): void {
    this.log("info", message, context);
  }

  debug(message: string, context?: Record<string, unknown>): void {
    this.log("debug", message, context);
  }

  private log(
    level: Exclude<LogLevel, "silent">,
    message: string,
    context?: Record<string, unknown>,
  ): void {
    if (LEVEL_WEIGHT[level] > LEVEL_WEIGHT[this.level]) {
      return;
    }
    const timestamp = new Date().toISOString();
    const prefix = `[${timestamp}] [${level.toUpperCase()}] [${this.scope}] ${message}`;
    if (context && Object.keys(context).length > 0) {
      const safeContext = redactSensitiveData(context);
      this.sink.write(`${prefix} ${JSON.stringify(safeContext)}`);
      return;
    }
    this.sink.write(prefix);
  }
}

export function createSilentLogger(scope = "orbit"): OrbitLogger {
  return new OrbitLogger({ level: "silent", scope });
}
