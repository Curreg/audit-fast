# Audit Fast — Project Rules

1. **No GUI / Computer Use:** inspect files and status via read-only tools or MCP servers only.
2. **Read order (batch in parallel):** file read/search tools -> optional memory/graph MCP -> shell last.
3. **Shell fail-fast:** read-only verbs only by default; explicit timeout `1-15000 ms` (recommended `10000-15000 ms`); never run background jobs.
4. **Stop after 1 failure:** on non-zero exit, hang, or timeout, STOP immediately and report evidence + next step. Do not retry loop.
5. **Read-only boundary:** do not edit files, configs, or state when asked for an audit, question, or cross-check.
6. **Output format:** concise bullets/tables ending with `[audit-fast] scope=<items> | issues=<count> | retries=0 | edits=0 | status=<ok|stopped>`.
