# Shared Storage Accounting

`measureDependencySharing` distinguishes:

- `totalLogicalBytes`: sum of regular file lengths inside inspected `node_modules` trees.
- `uniqueIdentityBytes`: logical sum counted once per unique `(dev, ino)` identity.
- `sharedIdentityLogicalBytes`: bytes of identities with `nlink > 1` or observed across multiple projects.
- `distinctCopyLogicalBytes`: bytes of unshared single-link files.
- `allocatedBytes`: `null` where OS allocation probes are unavailable via Node.js `stat` (Windows).

Physical sharing (`SHARED_FILE_IDENTITY_CONFIRMED`) is never inferred solely from identical package versions or content hashes.
