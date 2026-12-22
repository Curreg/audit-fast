# Sterilized Benchmark Template (Before vs After)

Test on a **clean sample folder** with zero private data or secrets so you can safely share results publicly on GitHub.

## Sample Test Setup
- 10–15 small text/config/code files (`.json`, `.yml`, `.md`, `.js`)
- 1 intentional JSON syntax or mismatched-key bug
- 1 short failing log snippet (to verify the 1-failure STOP rule instead of retry loops)

## Identical Prompt for Both Runs
```text
Audit the attached sample config/doc files, find every mismatch or syntax error, and explain what caused the attached error log. Do not rewrite files.
```

## Record Results
| Mode | Turns | Follow-up Questions | Repeated/Loop Steps | Unrequested Edits | Output Length |
| --- | --- | --- | --- | --- | --- |
| Default Gemini Desktop | TBD | TBD | TBD | TBD | TBD |
| Audit Fast Gem / `AGENTS.md` | TBD | TBD | TBD | TBD | TBD |

Replace the `TBD` cells in `README.md` and `README.id.md` only with real, reproducible numbers from your own run.
