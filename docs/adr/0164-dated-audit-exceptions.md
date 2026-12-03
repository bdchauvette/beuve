# 0164. Dated audit exceptions, by advisory id

- Status: Accepted
- Date: 2026-12-03

## Context

`npm run audit:ci` (ADR 0103) was `npm audit --audit-level=high`, and it fails on `tar` up to 8.0.1: eighteen high advisories (symlink and path escapes during extraction, PAX header forgery, crashes and memory exhaustion on crafted archives) and one moderate. The fixes are only in `tar` 8, a rewrite with a new API; there is no fixed 7.x.

Only build tools use `tar` 7.5.24: `node-gyp` 12.4.0, which unpacks the Node headers it downloads from nodejs.org when `node-pty`'s install script runs `node-gyp rebuild` (`npm ci`), and `app-builder-lib` (`electron-builder`), which unpacks the Electron downloads it packages. Nothing beuve ships imports it.

Overriding `tar` to 8.0.5 was tried and reverted on this branch: `node-gyp` pipes the header download into `tar.extract()`, which `tar` 8 refuses ("extract needs input or file"), so `npm ci` failed on Linux CI. No `node-gyp` release accepts `tar` 8 (13.1.0 asks for `^7.5.7`).

The advisories need an archive with crafted content. The archives `tar` reads here come over HTTPS from nodejs.org (which `node-gyp` checks against the release's `SHASUMS256.txt`) and from Electron's GitHub releases, on developer machines and CI runners, not on reviewers' machines. Exploiting them takes a compromise of those publishers or of the download path, which would already hand the build hostile Node headers or a hostile Electron. The risk is real but narrow and build-time only, and blocking every dependency pull request and every release on it buys nothing until a fix can be taken.

## Decision

- **`npm run audit:ci` is `node scripts/audit-ci.ts`.** It runs `npm audit --json --package-lock-only` (the lockfile, as CI has no install; the flag makes a local run agree with CI whatever is installed) and needs only Node built-ins and `src/x`, so `audit.yml` still installs nothing.
- **Exceptions live in `scripts/audit-exceptions.json`**, each with the advisory's GHSA `id`, its `package`, a one-line `reason`, the `adr` that assesses it and an `expires` date (`YYYY-MM-DD`). The file is validated strictly: unknown keys, a duplicate id, a malformed id, date or ADR number fail the audit.
- **By advisory id, never by package.** An exception accepts one advisory in one package. A new `tar` advisory, or a high advisory in any other package, still fails. A package that is high only through others (`via` names other packages) passes when every high or critical advisory below it is excepted; a high package that no high advisory below it explains fails.
- **Dated.** An exception applies through its `expires` day in UTC (`Temporal.Now.plainDateISO('UTC')`) and fails the audit from the next day, along with the advisories it covered. The weekly scheduled run reports the expiry even when nothing changes, and a release (which calls `audit.yml`) cannot publish past it.
- **Stale exceptions warn.** An exception that matches no reported advisory is printed as no longer needed, to be removed, without failing: the fix then landed and nothing is at risk.
- **The output** lists the failing advisories (package, severity, id, title, URL), the excepted ones with their expiry, expired and stale exceptions, and the count of moderate or lower advisories, which stay reported, not blocking.
- **The eighteen high `tar` advisories are excepted until 2027-01-02**, thirty days out. The moderate one (GHSA-p96f-8xj2-g85p) does not block and is not listed. `audit.yml` also runs when the script, its `scripts/lib/audit/` helpers or the exceptions file change.
- **On 2027-01-02**, check whether `node-gyp` accepts `tar` 8 (or `tar` backported the fixes to 7.x), and take the fix if so. Renew an exception only with a fresh assessment in an ADR (a new one or an amendment here) and a new date no more than about thirty days out; never extend a date without one.

## Consequences

The audit passes today and still fails on anything new, including new `tar` advisories. An exception is a commitment with a date: when it expires, the weekly run and any release fail until someone looks again. The exceptions file is a second place to read when the audit's verdict surprises, and a dependency change that fixes an advisory leaves a warning until its exception is removed.
