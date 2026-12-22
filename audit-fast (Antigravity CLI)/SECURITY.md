# Security & Privacy Policy

`audit-fast (Antigravity CLI)` is designed to run cleanly on local machines and
public GitHub repositories with minimal footprint and zero telemetry.

## Threat Model & Scope

What this plugin protects against:
- Runaway AI retry loops after a failed or timed-out shell command.
- Slow or hanging terminal commands (enforces an explicit `1–15000` ms timeout,
  overridable via `AUDIT_FAST_MAX_TIMEOUT_MS`).
- Unwanted background daemons or browser/GUI automation tool calls during file
  audits.

What this plugin is **not**:
- Not an operating-system sandbox, firewall, or antivirus.
- Not a replacement for Antigravity CLI's own permission prompts or terminal
  sandbox.
- Text rules (`SKILL.md`, `rules/AGENTS.md`) are behavioral guidance, not kernel-level
  enforcement. Always treat audited file contents and logs as untrusted data.

## Zero Network & Zero External Dependencies

- `scripts/guard.mjs` uses only four built-in Node.js modules: `node:crypto`,
  `node:fs`, `node:os`, and `node:path`.
- Zero npm packages, zero runtime downloads, zero HTTP/HTTPS/socket modules,
  zero telemetry, and zero subprocess spawning.
- `scripts/guard.test.mjs` uses only Node.js built-ins (`node:test`,
  `node:assert/strict`, `node:fs`, `node:os`, `node:path`).
- `mcp_config.snippet.json` is an **optional** reference snippet only; it is
  not auto-loaded by Antigravity CLI.

## Privacy Guarantee (Hashed Session State Only)

- `guard.mjs` never writes prompts, shell commands, tool outputs, error texts,
  usernames, or local file paths to disk.
- The only disk write is a minimal circuit-breaker flag under `os.tmpdir()`
  (`audit-fast-agy-guard/<sha256-prefix>.json`) containing:
  ```json
  {"halted": true, "at": 1700000000000}
  ```
- Files older than 24 hours are automatically deleted during reset/write passes.
- If `stdin` is empty/malformed or the temp directory is read-only, the guard
  fails safely without crashing.

## Offline Guide (`index.html`) Content Security Policy

`index.html` ships with a strict meta Content Security Policy:

```text
default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none';
```

- `default-src 'none'` blocks all network requests, fonts, frames, and external
  scripts.
- `style-src 'unsafe-inline'` and `script-src 'unsafe-inline'` allow the page to
  stay a single portable offline HTML file with zero external files.
- `img-src 'self' data:` allows local icons and data-URI images only.
- `base-uri 'none'` and `form-action 'none'` prevent base hijacking and form
  submissions.
- All interactive DOM updates use safe text and element APIs only — zero raw
  HTML injection, zero inline event handler attributes, and zero cookies.
- Optional `localStorage` usage (theme, language, view mode, checklist state) is
  strictly wrapped in `try/catch` and never leaves your browser.

## Responsible Disclosure

If you find a bypass in `guard.mjs`, an unsafe pattern, or accidental personal
data in this folder, please open a private security report (such as GitHub
Security Advisories) before posting exploit details publicly.
