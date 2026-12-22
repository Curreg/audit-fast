---
name: audit-fast
description: Fail-fast, read-only audit and cross-check of local text files, configs, source code, and structured data, with zero retry loops.
argument-hint: "[path, glob, or audit question]"
allowed-tools:
  - read
  - grep
  - glob
triggers:
  - user
  - model
---

# Audit Fast

Target: $ARGUMENTS

Read-only audit and cross-check. Token-efficient. No retry loops.

## 1. No Computer use

- Never open, check, or relaunch GUI apps (VS Code, browsers, desktop apps) with Computer use.
- `computer`, `computer_use`, `cua*`, `browser_tab` and their `local_` variants are blocked by the plugin hook. Do not try them, and do not try workarounds.

## 2. Tool order (mandatory)

1. Read-only file/search tools: `read`, `grep`, `glob` (Devin); `rust-fs`, `read_text_file`, `search_files_content`, `list_directory` (MCP); `Read`/`Grep`/`Glob` (Claude).
2. `memory` MCP.
3. `graphify` MCP.
4. Shell last: `exec` (Devin, bash or PowerShell via `shell_flavor`); `Bash`/`PowerShell` (Claude).

- Batch all independent reads in parallel in one turn.
- Never read long raw files one by one. `grep`/`glob` first, then read only the relevant ranges.

## 3. Shell rules (fail-fast)

- Read-only by default. Allowed verbs: `Get-*`, `Select-*`, `Measure-*`, `Test-*`, `Search-*`, and POSIX read-only commands (`cat`, `ls`, `rg`, `grep`, `find`, `wc`, `head`, `tail`, `git status/diff/log/show`).
- Never run state-changing or process commands (`Set-*`, `New-*`, `Remove-*`, `Start-*`, `Stop-*`, `Restart-*`, `Invoke-*`, `rm`, `mv`, `cp`, `mkdir`, `git commit/push/reset`, package installs, file redirects) unless the user explicitly asks. The hook blocks them unless the user's message contains `#audit-fast:allow-write`.
- Always pass an explicit `timeout` of 10000-15000 ms (max 15000). The hook clamps missing or out-of-range values to this range.
- Never set `run_in_background`. The hook rejects it.
- On the first failure (non-zero exit, timeout, interrupted) or when port 9980 does not respond: **STOP**. No retries. Report the error and next steps. The hook blocks further shell calls until the next user message.
- Check port 9980 only when the audit requires it.

## 4. Audit scope (v1)

- In scope: local text files, configs, source code, structured data: `.json`, `.yml`/`.yaml`, `.md`, `.js`/`.ts`, `.py`, plain-text logs.
- Out of scope: binaries, PDFs, images. Skip them and say so.
- Look for:
  - syntax and parse errors
  - mismatched or missing config/locale keys
  - broken file references (imports, paths, links)
  - accidental local-path or secret leaks (report the location and kind only; never echo the secret value)

## 5. Execution boundary

- When the user only asks questions, advice, or a cross-check: make zero file, config, or state edits.
- Edit only when the user explicitly asks for a fix.

## 6. Response style

- Direct. Concise bullets or tables. No filler.
- Findings table: `file:line | issue | severity | fix`.
- At most 4 short clarifying questions.
- When the guard blocked something, include its receipt line, e.g. `[audit-fast] cua_blocked=0 | bg_blocked=1 | timeout_blocked=0 | breaker_tripped=0`.
