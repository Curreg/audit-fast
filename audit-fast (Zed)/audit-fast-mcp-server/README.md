# Audit Fast MCP Server (Zed Extension)

Zed extension exposing the `@curreg/audit-fast-mcp-server` read-only audit toolkit to Zed's Agent Panel.

See [GUIDE_EN.md](./GUIDE_EN.md) for full local dev installation and public publishing instructions.

## Tools Provided
- `audit_batch` — Read-only batch workspace audit (config syntax, secret/path leaks, broken Markdown links, compact `[audit-fast]` receipt).
- `check_config_syntax` — JSON syntax validation and heuristic YAML/TOML structural checks.
- `scan_secrets_and_paths` — Leak scanner for tokens, absolute user paths, and debug logs (matched values are masked).
- `check_shell_command_policy` — Dry-run validator for fail-fast shell rules (timeout 1–15000 ms, no background jobs, read-only verbs).
- `get_audit_fast_rules` — Portable Audit Fast rules and ready-to-paste `AGENTS.md` snippet.

## License
MIT
