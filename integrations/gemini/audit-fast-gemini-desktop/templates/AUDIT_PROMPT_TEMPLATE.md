# Ready-to-Use Audit Fast Prompt Templates

Copy any template below into Gemini Desktop (preferably inside your **Audit Fast** Gem) and attach the target files.

## 1. Config & Repo Sanity Audit
```text
Run an Audit Fast read-only check on the attached files.
Check strictly for:
1. Syntax/parse errors (.json, .yml, .yaml, .toml, .svg/.xml).
2. Mismatched keys between configs, code, and docs.
3. Broken file links or missing referenced files.
4. Leaked secrets, API keys, runtime logs, or personal absolute paths.

Do not rewrite full files. Output a compact table (File | Severity | Issue | Evidence | Fix) and end with the [audit-fast] receipt.
```

## 2. Pre-Public GitHub Release Audit
```text
Audit these repo files before I publish to GitHub (read-only).
Flag:
- Any personal paths, usernames, internal ports, tokens, or unredacted logs
- Any unverified claims (e.g., claiming text rules block OS commands)
- Missing LICENSE, SECURITY.md, or broken README links
- Unclear install steps for non-CLI desktop users

Return max 10 concise bullets ranked HIGH -> LOW plus the [audit-fast] receipt.
```

## 3. Single-Failure Error Triage (No Retry Loop)
```text
Analyze this single error/log output in Audit Fast mode.
1. Identify the single most likely root cause from the evidence only.
2. Do NOT suggest speculative retry loops or destructive resets.
3. Give at most 1 safe read-only verification command (with 10-15s timeout) and the smallest reversible fix.
4. End with the [audit-fast] receipt (status=stopped until verified).

Error log:
<PASTE_SHORT_ERROR_HERE>
```

## 4. Safe Optional Local Override Note
If you personally use specific read-only tools or a local service port, add this line at the bottom of your prompt instead of hardcoding it into public GitHub files:
```text
Local context: preferred read-only tools are <your-tools>; if checking local port <port> fails once, STOP immediately.
```
