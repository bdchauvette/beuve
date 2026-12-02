# 0164. `tar` 8 by override in the build tools

- Status: Accepted
- Date: 2026-12-02

## Context

`npm audit --audit-level=high` (ADR 0103) failed on `main`: `tar` up to 8.0.1 has a run of new advisories (symlink and path escapes during extraction, PAX header forgery, resource exhaustion), and `cross-spawn` 7.0.0–7.0.6 a critical one. `cross-spawn`, `hono` and `@hono/node-server` have fixed releases within the ranges their dependents ask for, so a lockfile refresh (`npm audit fix`) takes them. `tar` has no fixed 7.x: the fixes are in 8.0.2 and later, and 8.0.0 (2026-11-28) is a rewrite with a new API.

Only the build tools use `tar`: `electron-builder` → `app-builder-lib` (`^7.5.7`), and through `@electron/rebuild` → `node-gyp` (`^7.5.4`). Neither has a release that accepts 8.x. Nothing beuve ships imports it.

## Decision

- **Override `tar` to 8.0.5** in `package.json` `overrides`, for the whole tree.
- **Why it is safe today.**
  - `app-builder-lib` calls `tar.extract({ file, cwd, strip })` (unpacking an Electron `.tar.gz` download) and `tar.create(options, files)` (tar targets, which beuve does not build). Both keep their names and these options in 8.x. A smoke test of both calls passes, and `npm run dist:linux-dir` builds `out/linux-unpacked/`.
  - `node-gyp` 12.4.0 pipes a download stream into `tar.extract({ … })`, which 8.x no longer supports (its migration guide replaces `stream.pipe(tar.x())` with `extract({ input })`). That path runs only when `@electron/rebuild` rebuilds native modules, and `electron-builder.yml` sets `npmRebuild: false` (ADR 0095: `node-pty` is N-API). `npm ci` compiles `node-pty` with npm's own bundled `node-gyp` and `tar`, not these.
- **Revisit** when `app-builder-lib` and `node-gyp` accept `tar` 8: drop the override then. Before enabling `npmRebuild` or calling `@electron/rebuild`, drop the override or confirm `node-gyp` has moved to 8.x. A bump of `electron-builder` that still asks for `^7` keeps the override and needs `npm run dist:linux-dir` again.

## Consequences

The audit passes and the advisories are out of the build tools. The override pins a transitive package across a major version that its dependents do not declare, so it can break a build path that beuve does not use today (`node-gyp`'s header download) and must be remembered when packaging changes. `tar` 8 needs Node 22 or later, which the tooling (Node 26) and the release runners meet.
