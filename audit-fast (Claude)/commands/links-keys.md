---
description: Check broken relative Markdown/JSON links and sibling locale/config key parity.
---
Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/scan.mjs" --root . --mode links-and-keys` using an explicit `timeout` <= `AUDIT_FAST_MAX_TIMEOUT_MS` (default `15000` ms; read-only). Report findings concisely.
