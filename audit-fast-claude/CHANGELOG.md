# Changelog

## [1.1.0] - 2026-12-27
### Added
- Shared zero-dependency core module (`lib/core.mjs`) with workspace audit, supply-chain checks, secret/path redaction, shell policy checks, and SARIF formatting.
- Stdio MCP server (`bin/claude-audit-fast-mcp.mjs`) and `.mcp.json` exposing `audit_batch`, `check_config_syntax`, `scan_exposures`, `check_shell_policy`, and `get_rules`.
- Standalone opt-in antivirus CLI (`scripts/os-av-scan.mjs`) defaulting to dry-run with read-only Defender/ClamAV flags.
- Unit tests covering v1.1 modules, MCP JSON-RPC lifecycle, and `os-av-scan.mjs` (`tests/v11-modules.test.mjs`).

### Fixed
- Windows drive-letter casing in MCP entrypoint detection and case-insensitive link/icon inventory checks.
- JSON double-backslash user-path detection, offset-safe secret value redaction, and `resolveSafeFile` root confinement.
- TOML `[[array]]`/comment/multiline-array parsing, YAML `---` multi-doc key resets, binary skips on single-file scans, `roots/list` error handling, boolean/empty `timeout_ms` rejection, `irm`/`Invoke-RestMethod` pipe-to-shell checks, and `os-av-scan.mjs` `--engine`/flag validation.
## [1.0.0] - 2026-12-27
### Added
- Official Claude Code plugin structure (marketplace.json, plugin.json, hooks.json, SKILL.md).
- Hardened zero-dependency scripts/guard.mjs with balanced (default) and strict profiles plus AUDIT_FAST_* knobs.
- Fast zero-dependency scripts/scan.mjs CLI scanner with <redacted> output and [audit-fast] receipt.
- Slash commands (commands/), portable templates (templates/), unit tests (tests/), scripts/verify.mjs, and English security/privacy docs.
