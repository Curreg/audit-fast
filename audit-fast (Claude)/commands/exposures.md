---
description: Scan for leaked secrets, tokens, and local user paths (fully redacted).
---
Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/scan.mjs" --root . --mode exposures` using an explicit `timeout` <= `AUDIT_FAST_MAX_TIMEOUT_MS` (default `15000` ms; read-only). Keep all matched values redacted as `<redacted>`.
