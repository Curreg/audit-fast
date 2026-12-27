# audit-fast (Claude Code Plugin)

Read-only, zero-dependency batch workspace audit, secret redaction, and fail-fast shell guard for **Claude Code**.

## Quick Start (GitHub Marketplace)
```powershell
claude plugin marketplace add "https://github.com/Curreg/audit-fast"
claude plugin install audit-fast@curreg-audit-fast
claude plugin list
```

## Quick Start (Local Clone)
```powershell
claude plugin validate "C:\audit-fast-repo"
claude plugin marketplace add "C:\audit-fast-repo"
claude plugin install audit-fast@curreg-audit-fast
```

## Bundled Zero-Dep Scanner
```powershell
node "audit-fast-claude/scripts/scan.mjs" --root . --mode all
```
Modes: all, exposures, syntax, links-and-keys. Matched secrets and personal home paths are always masked as <redacted>.

## Bundled MCP Server (v1.1.0)
`.mcp.json` launches `${CLAUDE_PLUGIN_ROOT}/bin/claude-audit-fast-mcp.mjs` over stdio with zero external runtime dependencies and no network access.

Root resolution order: `--root <dir>`, `CLAUDE_PROJECT_DIR`, `AUDIT_FAST_ROOTS`, or MCP `roots/list`.

| Tool | Purpose |
| --- | --- |
| `audit_batch` | Read-only batch workspace audit with compact `[audit-fast]` receipt |
| `check_config_syntax` | Strict JSON and heuristic YAML/TOML syntax checks |
| `scan_exposures` | Token, credential assignment, and local user-path leak scan (`<redacted>`) |
| `check_shell_policy` | Dry-run classifier for fail-fast shell rules (does not execute commands) |
| `get_rules` | Portable Audit Fast rules and configuration guidance |

Standalone launch:
```powershell
node "audit-fast-claude/bin/claude-audit-fast-mcp.mjs" --root .
```

## Optional OS Antivirus CLI (Manual Opt-In)
`scripts/os-av-scan.mjs` is strictly separate from the MCP server, hooks, and `lib/core.mjs` audit flow (never called automatically). It defaults to dry-run without `--confirm` and always passes read-only flags (`-DisableRemediation` on Windows Defender, `--no-summary --infected --recursive` without `--remove` on ClamAV).
```powershell
node "audit-fast-claude/scripts/os-av-scan.mjs" --target <file-or-dir> --engine auto
# Add --confirm to execute; add --allow-broad-root only if scanning a drive/home root.
```

## Slash Commands
| Command | Purpose |
| --- | --- |
| /audit-fast:scan | Full read-only scan (--mode all) |
| /audit-fast:exposures | Token & local path leak scan (<redacted>) |
| /audit-fast:syntax | Strict JSON + heuristic YAML/TOML check |
| /audit-fast:links-keys | Broken relative links & locale/config key parity |
| /audit-fast:rules | Show active rules and AUDIT_FAST_* knobs |

## Configuration (AUDIT_FAST_*)
| Variable | Default | Purpose |
| --- | --- | --- |
| AUDIT_FAST_ENABLED | 1 | Set 0 to disable guard.mjs |
| AUDIT_FAST_PROFILE | balanced | balanced (advisory on omitted timeout) or strict (hard-block) |
| AUDIT_FAST_MAX_TIMEOUT_MS | 15000 | Max shell timeout (clamped 1000..120000) |
| AUDIT_FAST_MAX_FAILURES_PER_TURN | 1 | Shell failures before halting turn (1..10) |
| AUDIT_FAST_ALLOW_CUA | 0 | Set 1 to allow GUI/Computer Use tools |
| AUDIT_FAST_ALLOW_MUTATING | 0 | Set 1 to allow mutating verbs in strict mode |
| AUDIT_FAST_ROOTS | (unset) | Optional allowed root list for the stdio MCP server |

## Compatibility
| Surface | Runtime Hooks | How to Use |
| --- | --- | --- |
| Claude Code (CLI / VS Code / Desktop Code) | Yes (hooks/hooks.json) | Install via marketplace or --plugin-dir (also loads `.mcp.json`) |
| Claude Desktop Chat / Projects | No | Paste templates/CUSTOM_INSTRUCTIONS.md |
| Standalone MCP (`bin/claude-audit-fast-mcp.mjs`) | No | Launch over stdio with `--root <dir>` |

## Uninstall
```powershell
claude plugin uninstall audit-fast@curreg-audit-fast
```

## License
Apache-2.0 — see [LICENSE](./LICENSE).
