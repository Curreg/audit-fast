# Security Policy

## Security Model
- Zero external runtime dependencies; zero network access.
- No postinstall, preinstall, or prepare lifecycle scripts.
- Read-only by default: `scripts/scan.mjs`, `lib/core.mjs`, and `bin/claude-audit-fast-mcp.mjs` never modify workspace files, enforce configured root boundaries, and skip binary and sensitive secret files.
- State written by guard.mjs stores only a hashed session ID, boolean halted flag, and numeric counters.
- `scripts/guard.mjs`, `scripts/scan.mjs`, `lib/core.mjs`, and `bin/claude-audit-fast-mcp.mjs` are checked by `scripts/verify.mjs` to ensure zero `child_process`, network, `eval`, or `new Function` usage.
- The optional standalone CLI (`scripts/os-av-scan.mjs`) is never imported by the MCP server or hooks; it runs local `MpCmdRun.exe` or `clamscan` via `spawnSync(..., { shell: false })` only when manually executed with `--confirm`, defaults to dry-run, rejects drive/home roots without `--allow-broad-root`, and enforces read-only flags (`-DisableRemediation` / no `--remove`).

## Reporting a Vulnerability
Please open a private security advisory on GitHub at https://github.com/Curreg/audit-fast/security/advisories or report non-sensitive issues at https://github.com/Curreg/audit-fast/issues.
