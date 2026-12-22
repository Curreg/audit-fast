# Audit Fast (Antigravity CLI)

A lightweight, zero-dependency native plugin for **Antigravity CLI (`agy`)**
that keeps audits fast, read-only, and safe from runaway retry loops.

Open [index.html](./index.html) in any browser for the interactive, offline,
beginner-friendly guide (Light/Dark theme, EN/ID toggle, copy buttons, checklist,
and searchable FAQ).

## Folder Map

```text
audit-fast (Antigravity CLI)/
├── plugin.json                 # Native Antigravity CLI plugin manifest
├── hooks.json                  # Root lifecycle hooks (SessionStart, PreInvocation, PreToolUse, PostToolUse)
├── scripts/
│   ├── guard.mjs               # Zero-dep ESM runtime guard (no network, hashed temp state)
│   └── guard.test.mjs          # Built-in node:test unit tests
├── skills/
│   └── audit-fast/
│       └── SKILL.md            # On-demand audit skill & [audit-fast] receipt rules
├── rules/
│   └── AGENTS.md               # Always-on plugin rules (also portable to project root)
├── mcp_config.snippet.json     # Optional MCP snippet for @curreg/audit-fast-mcp-server
├── assets/
│   └── icon.svg                # Standalone vector icon
├── index.html                  # Offline interactive setup & transparency guide
├── SECURITY.md                 # Threat model, privacy guarantees, CSP notes
├── LICENSE                     # MIT License (Copyright 2026 Curreg)
└── .gitignore                  # Standard local/temp ignores
```

## Quick Install

### From a local folder

```bash
agy plugin validate "./audit-fast (Antigravity CLI)" --strict
agy plugin install "./audit-fast (Antigravity CLI)"
```

### From a GitHub monorepo subfolder

```bash
agy plugin install "https://github.com/<owner>/<repo>/tree/<branch>/audit-fast%20(Antigravity%20CLI)"
```

> **Windows tip:** Ensure `node` (Node.js 18+) is on your `PATH`. To raise or
> lower the shell timeout cap, set `AUDIT_FAST_MAX_TIMEOUT_MS` (default
> `15000`).

### Optional MCP Server

`mcp_config.snippet.json` is intentionally named as a snippet so it does not
auto-start anything. Merge its `mcpServers.audit-fast` entry into your
`mcp_config.json` only if you want the optional read-only
`@curreg/audit-fast-mcp-server` (5 read-only tools + 2 prompts).

## Verify

Run the built-in tests and plugin validator (no installs required):

```bash
node --test "./audit-fast (Antigravity CLI)/scripts/guard.test.mjs"
agy plugin validate "./audit-fast (Antigravity CLI)" --strict
```

## Antigravity CLI 1.6.1 Schema Adaptations

Verified directly against Antigravity CLI `1.6.1` built-in plugin and hook docs:

- **Native manifest & root hooks:** Uses root `plugin.json` (with `"logo": "assets/icon.svg"`,
  since Antigravity CLI ignores `"icon"` and loads `"logo"`) and root
  `hooks.json` (native plugins do not use `.claude-plugin/` or
  `hooks/hooks.json` staging).
- **Plugin rules path:** Placed at `rules/AGENTS.md` (not root `AGENTS.md`),
  because Antigravity CLI loads plugin rules exclusively from `rules/`. Copy it
  to any project root as `AGENTS.md` if you only want standalone text rules.
- **Hook invocation format:** Handlers use string `"command": "node scripts/guard.mjs"`
  with integer `"timeout"` in seconds (executed with CWD set to the plugin
  root via `sh -c` on Unix or `cmd /c` on Windows; no separate `args` field).
- **camelCase protojson contract:** Reads `conversationId`, `hookEventName`,
  `invocationNum`, `toolCall.name`, `toolCall.args`, and `error`.
- **Fail-closed blocking decision:** In Antigravity CLI, non-zero hook exit
  codes fail open. `guard.mjs` exits `0` and emits strict protojson
  `{"decision":"deny","reason":"..."}` on stdout to hard-block tool calls.
- **Turn-start reset:** Resets the circuit-breaker on `SessionStart` and on
  `PreInvocation` **only** when `invocationNum === 0` (start of a new user
  turn), so mid-turn follow-up calls keep the brake engaged.
- **Shell tool names & timeout keys:** Matches `run_command` (plus common
  aliases `execute_command`, `bash`, `powershell`, `pwsh`) and validates
  `WaitMsBeforeAsync` (plus `timeoutMs` / `timeout_ms` / `timeout`) and
  `NotificationTimeoutSeconds`, rejecting `IsDaemon: true` /
  `run_in_background: true`.

## What Runtime Hooks Enforce vs Text Rules

| Behavior | Runtime Hook (`guard.mjs`) | Text Rules (`SKILL.md` / `rules/AGENTS.md`) |
| --- | :---: | :---: |
| Block browser/GUI tools (`browser_*`, `computer_*`, `cua*`, `gui_*`) | Enforced | Reinforced |
| Reject background jobs & daemons | Enforced | Reinforced |
| Require explicit timeout (`1–15000` ms) | Enforced | Reinforced |
| Trip 1-failure circuit breaker & block retries until next turn | Enforced | Reinforced |
| Parallel read-first tool ordering | — | Guidance |
| Zero edits for Q&A/audits & `[audit-fast]` receipt line | — | Guidance |

## License

MIT — see [LICENSE](./LICENSE). Security and privacy details are in
[SECURITY.md](./SECURITY.md).
