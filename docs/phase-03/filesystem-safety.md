# Filesystem Safety & Containment Boundaries

Before classifying, planning, quarantining, restoring, or purging any directory:

1. **Critical Root Blocks (`isCriticalSystemOrUserRoot`)**: Unconditionally refuses drive/filesystem roots (`/`, `C:\`), OS directories (`C:\Windows`, `/etc`, `/usr`), user home directory (`os.homedir()`), `%LOCALAPPDATA%\Orbit` (`ORBIT_DATA_DIR`), and Orbit quarantine roots (`ORBIT_QUARANTINE_DIR`).
2. **Lexical & Traversal Rejection**: Rejects absolute paths, NUL bytes, `.` / `..` components, or normalized targets outside the project root boundary.
3. **Ancestor Non-Following `lstat` Verification (`validateCandidateContainment`)**: Walks every directory component from root down to the target checking `lstat` so symlinks and Windows NTFS junctions can never redirect mutations outside the project.
4. **Live Identity Re-Verification**: Checks `projectRootIdentity` and `candidateIdentity` before moving or removing directories to prevent TOCTOU swaps.
5. **Context-Aware Source Protection**: Project-owned `src/`, `app/`, `.env*`, `.git/`, manifests, lockfiles, and databases remain protected while third-party `node_modules/<pkg>/src` inside an approved `node_modules` tree stays distinguishable.
6. **Symlink-Safe Recursive Removal**: `safeRemoveDirectoryTreeNoFollow` deletes files and folders post-order with `lstat`, unlinking symlinks/junctions directly (`fs.unlink`) without traversing into their targets.
