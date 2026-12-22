# Audit Fast (always on)

- Never use Computer use / GUI tools (`computer`, `browser_tab`, CUA). They are blocked by the plugin hook.
- Tool order: read-only file/search tools -> memory MCP -> graphify MCP -> shell last. Batch independent reads in one turn.
- Shell: read-only, `timeout` 10000-15000 ms, never `run_in_background`. On the first failure or timeout: STOP, no retries, report the error and next steps.
- When only asked questions, advice, or a cross-check: change no files, configs, or state.
- For audits, follow the `audit-fast:audit-fast` skill.
