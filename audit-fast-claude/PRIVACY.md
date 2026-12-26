# Privacy Policy

audit-fast runs strictly locally on your machine with zero telemetry and zero outbound network requests.

- No analytics, tracking, or remote logging.
- Sensitive .env and private key files are skipped before reading.
- Findings returned by `scan.mjs` or the `audit-fast` MCP server (`bin/claude-audit-fast-mcp.mjs`) inside a Claude Code session are redacted (`<redacted>`), and any text returned to your chosen Claude model is processed under Anthropic's privacy policy.
- Binary files and paths outside configured MCP workspace roots are skipped without reading.
- The optional standalone CLI (`scripts/os-av-scan.mjs`) only runs local `MpCmdRun.exe` or `clamscan` when invoked manually with `--confirm`, masks matched output (`<redacted>`, capped at 4000 chars), and never uploads files itself.
