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
node "audit-fast (Claude)/scripts/scan.mjs" --root . --mode all
```
Modes: all, exposures, syntax, links-and-keys. Matched secrets and personal home paths are always masked as <redacted>.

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

## Compatibility
| Surface | Runtime Hooks | How to Use |
| --- | --- | --- |
| Claude Code (CLI / VS Code / Desktop Code) | Yes (hooks/hooks.json) | Install via marketplace or --plugin-dir |
| Claude Desktop Chat / Projects | No | Paste templates/CUSTOM_INSTRUCTIONS.md |

## Uninstall
```powershell
claude plugin uninstall audit-fast@curreg-audit-fast
```

## License
Apache-2.0 — see [LICENSE](./LICENSE).
