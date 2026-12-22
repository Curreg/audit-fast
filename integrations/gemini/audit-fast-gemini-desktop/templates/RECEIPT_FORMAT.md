# Compact Receipt Format (`[audit-fast]`)

Every completed Audit Fast response ends with one concise line so you can quickly verify scope and discipline without scrolling through paragraphs.

## Syntax
```text
[audit-fast] scope=<items_checked> | issues=<count> | retries=0 | edits=0 | status=<ok|stopped>
```

## Field Reference
- `scope` — Number or short label of files/items inspected (e.g., `6_files`, `config_only`).
- `issues` — Total count, optionally broken down by severity (`3 (1H/1M/1L)`).
- `retries` — Should stay `0` under the fail-fast rule.
- `edits` — Should stay `0` for read-only reviews and cross-checks.
- `status` — `ok` when audit completed cleanly, or `stopped` when blocked by missing evidence, error, or timeout.

## Note on Desktop Mode
In Gemini Desktop / Web chat, the receipt is **assistant-reported** from your prompt rules (not emitted by a local runtime interceptor). Always verify findings against the real files or error logs.
