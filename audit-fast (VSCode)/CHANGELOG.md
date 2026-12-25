# Changelog

## 0.2.0

### Security

- Relicense from MIT to Apache-2.0 (versions 0.1.0 and earlier remain MIT).
- Add ReDoS guards: lines over 2000 characters are truncated before matching and reported as `long-line` findings.
- YAML parsing now rejects alias expansion (`maxAliasCount: 0`), documents over 2 MB, and nesting deeper than 50 levels.
- `.env*` files are skipped entirely and only counted.
- `.npmrc` and `*.log` files are scanned, but matched secret values are redacted to the first four characters plus `***`.
- Control characters, bidi overrides, and zero-width characters are stripped from Copilot Chat tool output.

### Added

- Nine commands: workspace audit, active-file and selection audits, exposure/syntax/link-key scoped audits, last-report view, rules browser, and agent-file export.
- `auditFast.proMode` setting: Diagnostics collection and status bar item.
- `auditFast.scanOnSave` setting: debounced active-file audit on save.
- `.auditfastignore` support with gitignore-style patterns.
- Per-file SHA-256 finding cache in workspace state (no file contents stored).

### Changed

- Copilot Chat tool returns a compact receipt (`[audit-fast 0.2.0] scanned=N ...`) instead of a full report; `mode`, `path`, and `maxFindings` options added (default `maxFindings` 20).
- Per-file scan limit reduced to 512 KB; lock files, `*.min.js`, and binaries are skipped before reading.
- Missing-reference findings redact credential-like path segments to `first4***`.

### Removed

- Manual `activationEvents` (VS Code generates them from `contributes`).

## 0.1.0

- Add a read-only, offline workspace audit command.
- Add a Copilot Chat workspace-audit tool with explicit invocation confirmation.
- Check structured syntax, locale keys, local file references, and likely data exposures.
