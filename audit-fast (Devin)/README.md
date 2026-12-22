# Audit Fast (Devin plugin)

Fail-fast, read-only workspace audits with zero retry loops.

Devin port of `audit-fast` (Claude). Zero dependencies, no network, no postinstall. Needs Node.js >= 18 on `PATH` for the hooks.

## Layout

```
audit-fast/
├── .devin-plugin/plugin.json   # native manifest
├── AGENTS.md                   # always-on rule (short)
├── hooks.json                  # PreToolUse / PostToolUse / UserPromptSubmit
├── scripts/guard.mjs           # guard (zero deps)
├── skills/audit-fast/SKILL.md  # /audit-fast:audit-fast
├── assets/icon.png             # 512x512 PNG logo
└── tests/guard.test.mjs        # node --test tests/guard.test.mjs
```

## Install

- Devin Desktop / CLI (this machine): `devin plugins install --local ./audit-fast`, start a new session, run `/hooks` to confirm 3 hooks are loaded.
- Devin Cloud / Workspace: Customize -> Plugins -> upload this folder (or push it to a repo and install `owner/repo`).

## Guard behavior

| Hook | Tools | Effect |
| - | - | - |
| PreToolUse | `computer`, `computer_use`, `cua*`, `browser_tab`, `local_*` variants, `mcp__computer*__*` | Block (exit 2) |
| PreToolUse | `exec`, `local_exec`, `Bash`, `PowerShell`, `mcp__workspace__bash` | Block `run_in_background` / `timeout: 0`; clamp `timeout` to 10000-15000 ms (inject 15000 when missing); cap `max_output_tokens`; block state-changing commands |
| PreToolUse | `exec`, `get_output`, `write_to_process` | Block while breaker is tripped |
| PostToolUse | `exec`, `get_output`, ... | Non-zero exit, timeout, interrupted, error -> trip breaker for the rest of the turn |
| UserPromptSubmit | - | Reset breaker; enable writes for this turn only if prompt contains `#audit-fast:allow-write` |

Fallback reset: if `UserPromptSubmit` does not fire, a changed `prompt_id` also resets the breaker.

## Environment (optional)

| Variable | Default | Effect |
| - | - | - |
| `AUDIT_FAST_TIMEOUT_MODE` | `clamp` | `reject` blocks missing/out-of-range timeouts instead of clamping |
| `AUDIT_FAST_MAX_OUTPUT_CHARS` / `BASH_MAX_OUTPUT_LENGTH` | `8192` | Output cap; sent to `exec` as `max_output_tokens = chars / 4` |
| `AUDIT_FAST_STATE_DIR` | `$PLUGIN_DATA`, else `<tmp>/audit-fast` | State directory |

## State and privacy

One file per session, `<sha256(session_id)>.json`, holding: hashed session id, hashed turn id, `halted`, `write_ok`, and numeric counters. No prompts, commands, secrets, or paths are written.

## Limits

- Devin plugin hooks are best effort and fail open: if Node is missing or the hook fails, the call proceeds.
- `max_output_tokens` is a token cap (~4 chars/token), not an exact 8192-char cut.
