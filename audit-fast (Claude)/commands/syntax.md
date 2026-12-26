---
description: Check JSON syntax and heuristic YAML/TOML structural issues.
---
Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/scan.mjs" --root . --mode syntax` using an explicit `timeout` <= `AUDIT_FAST_MAX_TIMEOUT_MS` (default `15000` ms; read-only). Report findings concisely.
