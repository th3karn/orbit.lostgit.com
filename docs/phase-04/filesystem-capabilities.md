# Filesystem Capabilities Detection

`detectVolumeCapabilities` probes volume properties using disposable Orbit-owned probe files strictly inside Orbit temp/probe roots (never inside user projects) and removes them unconditionally in `finally`:

- Hard links (`fs.link`)
- Symbolic links (`fs.symlink(..., "dir")`)
- Windows NTFS junctions (`fs.symlink(..., "junction")`)
- Free disk space (`fs.statfs`)
- Copy-on-write (`"unknown"` honestly reported via portable Node.js APIs)
- Physical block allocation availability (`false` on Windows Node.js `stat`, planned for Phase 05 Rust Win32 probes)
