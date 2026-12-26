---
description: Scan for leaked secrets, tokens, and local user paths (fully redacted).
---
Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/scan.mjs" --root . --mode exposures` with `timeout: 15000` (read-only). Keep all matched values redacted as `<redacted>`.
