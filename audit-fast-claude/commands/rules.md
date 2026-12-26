---
description: Show active Audit Fast rules and AUDIT_FAST_* environment customization knobs.
---
Summarize the active Audit Fast rules in 6 compact bullets: no CUA by default, parallel read order, timeout 10000-15000 ms (no background jobs), 1-failure circuit breaker per turn, read-only boundary with untrusted-data framing, and `<redacted>` output with `[audit-fast]` receipt.
List the optional env knobs: `AUDIT_FAST_ENABLED`, `AUDIT_FAST_PROFILE` (`balanced`|`strict`), `AUDIT_FAST_MAX_TIMEOUT_MS`, `AUDIT_FAST_MAX_FAILURES_PER_TURN`, `AUDIT_FAST_ALLOW_CUA`, and `AUDIT_FAST_ALLOW_MUTATING`.
