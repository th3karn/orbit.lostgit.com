export interface CliStreams {
  stdout: NodeJS.WritableStream;
  stderr: NodeJS.WritableStream;
  isStderrTty: boolean;
  isStdoutTty: boolean;
  cwd: string;
}

/**
 * Strips ANSI escape sequences and C0/C1 control characters from untrusted project paths or names
 * before rendering to terminal tables.
 */
export function sanitizeTerminalText(input: string): string {
  let result = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    // Strip ESC sequences: ESC [ ... final byte
    if (code === 0x1b && input[i + 1] === "[") {
      i += 2;
      while (i < input.length) {
        const ch = input.charCodeAt(i);
        if (ch >= 0x40 && ch <= 0x7e) {
          break;
        }
        i += 1;
      }
      continue;
    }
    if ((code >= 0x00 && code <= 0x1f) || code === 0x7f || (code >= 0x80 && code <= 0x9f)) {
      continue;
    }
    result += input[i];
  }
  return result;
}

export function shouldUseColor(isTty: boolean, colorFlagDisabled = false): boolean {
  if (colorFlagDisabled) {
    return false;
  }
  if (process.env.NO_COLOR !== undefined) {
    return false;
  }
  return isTty;
}

export function getTerminalWidth(): number {
  const cols = process.stdout.columns;
  if (typeof cols === "number" && cols >= 60) {
    return cols;
  }
  return 100;
}

export function parseBoundedInt(value: string, flagName: string, min = 0, max = 64): number {
  if (!/^\d+$/.test(value.trim())) {
    throw new Error(`Invalid value for ${flagName}: "${value}" must be a non-negative integer.`);
  }
  const parsed = Number.parseInt(value, 10);
  if (parsed < min || parsed > max) {
    throw new Error(`Invalid value for ${flagName}: ${parsed} must be between ${min} and ${max}.`);
  }
  return parsed;
}
