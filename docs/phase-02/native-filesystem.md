# Native Filesystem Abstraction (`crates/orbit-storage`)

## Purpose

While the TypeScript storage analyzer handles portable directory traversal, hard-link deduplication, and POSIX `blocks * 512` accounting, standard Node.js `fs.lstat` returns `blocks: 0` on Windows NTFS. `crates/orbit-storage` implements native OS inspection boundaries.

## Windows Implementation (`#[cfg(windows)]`)

Located in `crates/orbit-storage/src/lib.rs` using `windows-sys` (`v0.59.0`):

- Checks `GetFileAttributesW` first and flags cloud placeholder attributes (`FILE_ATTRIBUTE_OFFLINE`, `FILE_ATTRIBUTE_RECALL_ON_OPEN`, `FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS`) without opening or hydrating remote OneDrive/cloud files.
- Opens local metadata handle via `CreateFileW` (`dwDesiredAccess = 0`, `FILE_FLAG_OPEN_REPARSE_POINT`) so reparse points/junctions are inspected cleanly without dereferencing.
- Queries `GetFileInformationByHandle` (`dwVolumeSerialNumber`, `nFileIndexHigh/Low`, `nNumberOfLinks`, `nFileSizeHigh/Low`) and `GetFileInformationByHandleEx(FileStandardInfo)` (`AllocationSize`), returning explicit safety invariants around every `unsafe` block.

## Build Status Note

On workstations lacking Microsoft Visual C++ Build Tools (`link.exe`), `cargo fmt --all --check` succeeds while `cargo check` / `cargo test` require Visual Studio C++ Build Tools (`Microsoft.VisualStudio.Component.VC.Tools.x86.x64`). TypeScript callers explicitly degrade `allocatedStorage` to `quality: "unavailable"` until native compilation is enabled.
