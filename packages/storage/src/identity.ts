import type fs from "node:fs";

export interface FileIdentity {
  /** Stable filesystem identity string `<dev>:<ino>` when reliable, otherwise null. */
  identityKey: string | null;
  nlink: bigint;
  logicalSize: bigint;
  /** Allocated disk blocks converted to bytes when exposed by the platform, otherwise null. */
  allocatedPhysicalBytes: bigint | null;
}

export interface FileIdentityProvider {
  readonly platformName: string;
  readonly supportsPhysicalBlockAllocation: boolean;
  inspect(stat: fs.BigIntStats): FileIdentity;
}

/**
 * Default Node.js libuv identity provider.
 * Uses dev:ino when non-zero (available on POSIX and modern Windows NTFS).
 * Physical block allocation (`stat.blocks * 512`) is only populated reliably on POSIX platforms;
 * on Windows NTFS Node/libuv sets `blocks` to 0 for regular files, so null is returned explicitly
 * until the native Win32 Rust storage provider is enabled.
 */
export class NodeFileIdentityProvider implements FileIdentityProvider {
  readonly platformName = process.platform;
  readonly supportsPhysicalBlockAllocation = process.platform !== "win32";

  inspect(stat: fs.BigIntStats): FileIdentity {
    const hasReliableInode = stat.ino > 0n;
    const identityKey = hasReliableInode ? `${stat.dev.toString()}:${stat.ino.toString()}` : null;

    let allocatedPhysicalBytes: bigint | null = null;
    if (this.supportsPhysicalBlockAllocation) {
      if (stat.size === 0n) {
        allocatedPhysicalBytes = 0n;
      } else if (stat.blocks > 0n) {
        allocatedPhysicalBytes = stat.blocks * 512n;
      }
    }

    return {
      identityKey,
      nlink: stat.nlink > 0n ? stat.nlink : 1n,
      logicalSize: stat.size >= 0n ? stat.size : 0n,
      allocatedPhysicalBytes,
    };
  }
}

export const defaultFileIdentityProvider = new NodeFileIdentityProvider();
