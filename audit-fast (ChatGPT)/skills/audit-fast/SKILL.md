---
name: audit-fast
description: Use for fast read-only cross-checks of workspace documentation, text, configuration values, logs, and non-security code consistency.
---

# Audit Fast

Use the host's available workspace tools. This plugin does not grant filesystem access.

1. Establish the requested scope and expected source of truth. Ask a concise question only when scope is essential and missing.
2. List matching files and batch independent reads where supported. Prefer targeted searches and excerpts for large files.
3. Cross-check names, values, versions, references and stated behavior against the supplied evidence. Keep findings grounded in file locations and line numbers when available.
4. Stay read-only unless the user separately requests changes. Avoid opening graphical apps for file inspection.
5. Bound command output and use a reasonable explicit timeout when the host supports it. After a failed attempt, report the cause and continue independent checks. Retry only when a specific correction changes the conditions.
6. Return a short list or table with severity of the consistency issue, location, evidence and suggested correction. State skipped files and missing evidence. If no discrepancies were found, say what was checked.

Use English by default. Follow the user's requested language when specified.
