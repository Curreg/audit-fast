---
description: Run a full read-only Audit Fast scan on the current workspace.
---
Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/scan.mjs" --root . --mode all` using an explicit `timeout` <= `AUDIT_FAST_MAX_TIMEOUT_MS` (default `15000` ms; read-only). Report findings concisely and end with the `[audit-fast]` receipt.
