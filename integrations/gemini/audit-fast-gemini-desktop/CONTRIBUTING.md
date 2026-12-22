# Contributing

Thank you for helping keep `audit-fast-gemini-desktop` lightweight, accurate, and easy to use without a terminal.

## Core Principles
1. **Desktop-first, zero CLI required.** Users must be able to read, download, copy, or upload files straight from a browser and desktop app.
2. **Zero executable bloat & zero network calls.** Keep this repository pure documentation, Markdown instructions, JSON templates, and clean SVG assets.
3. **No personal leaks.** Strip local usernames, absolute OS paths, private MCP endpoints, API keys, and runtime logs before submitting a PR.
4. **Honest guardrails.** Never claim that Markdown rules provide hard OS-level blocking inside Gemini Desktop chat.

## Pull Request Checklist
- Keep rules aligned across `AGENTS.md`, `GEMINI.md`, `skills/audit-fast/SKILL.md`, and `gemini-desktop/GEM_INSTRUCTIONS.md`.
- Keep `README.md` and `README.id.md` synchronized for user-facing changes.
- Verify `config/audit-fast.example.json` parses cleanly as valid JSON.
- Avoid adding hardcoded personal tool names or local port numbers to default rules.
