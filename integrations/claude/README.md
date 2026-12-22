# audit-fast (Claude Plugin)

A single-plugin port of `@local/dsh-audit-fast` (with `.claude-plugin/plugin.json` directly at the zip root), ready to upload via **Claude Desktop → Plugins → Upload a plugin** or load in Claude Code via `--plugin-dir`.

## Package Contents
- `.claude-plugin/plugin.json` — plugin manifest at the archive root.
- `hooks/hooks.json` — hooks for `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, and `PostToolUseFailure` (using a standard string `command`).
- `scripts/guard.mjs` — zero-dependency Node.js ESM guard with no network access; never writes prompts, commands, or local file paths to disk.
- `skills/audit-fast/SKILL.md` — portable rules for parallel read-only audits, tool priority (`rust-fs` → `memory` → `graphify` → shell), and fail-fast behavior.

## What `scripts/guard.mjs` Enforces
- Blocks `cua`, `cua_*`, `computer_use`, and `computer_use_*` (exit code `2`).
- Rejects `run_in_background: true` on `Bash`, `PowerShell`, and `mcp__workspace__bash`.
- Requires `timeout` / `timeoutMs` between `1` and `15000` ms (omitting it is allowed only when `BASH_DEFAULT_TIMEOUT_MS` and `BASH_MAX_TIMEOUT_MS` are set to `<= 15000`).
- Trips a 1-failure-per-turn circuit-breaker on `PostToolUseFailure` and `PostToolUse` (non-zero exit or timeout output), resetting automatically on `UserPromptSubmit`.

## Additional Configuration (Local Claude Code)
Merge this snippet into `"env"` inside `%USERPROFILE%\.claude\settings.json`:

```json
{
  "env": {
    "BASH_DEFAULT_TIMEOUT_MS": "15000",
    "BASH_MAX_TIMEOUT_MS": "15000",
    "BASH_MAX_OUTPUT_LENGTH": "8192"
  }
}
```

If `node` is not in `PATH` when hooks execute on Windows, replace `node` in `hooks/hooks.json` with the full executable path, such as `"C:\\Program Files\\nodejs\\node.exe"`.

## Claude Desktop Note
- The `SKILL.md` rules work in Claude Desktop workspaces/chats.
- Executing `guard.mjs` hooks requires a local Claude Code runtime with Node.js.
- To paste the rules manually into **Custom Instructions** or **Project Instructions**, use the summary below:

---

# Audit Fast — Compact Rules (Claude Desktop / CLAUDE.md / Other AI Tools)

Mandatory rules for audit, cross-check, and debugging tasks:

1. **No Computer use:** never open, check, or relaunch GUI apps (such as VS Code) using Computer use.
2. **Required tool order:** `rust-fs`/Read/Grep/Glob (read-only) -> `memory` MCP -> `graphify` MCP -> Shell (`PowerShell`/`Bash`) last. Batch independent reads in parallel within one turn; do not read long raw files one by one.
3. **Fail-fast shell:** read-only by default. Require `timeout <= 15000` ms (10000-15000 ms). No `run_in_background`. If a command fails once, times out, or port `9980` does not respond: **STOP**, do not enter a retry loop — report the error and next steps immediately.
4. **Execution limits:** when only asked for questions, advice, or a cross-check, do not change any files, configs, or state.
5. **Response style:** direct, concise bullets/tables, no filler, at most 4 brief clarifying questions.
