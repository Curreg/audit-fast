# Limitations & Honesty Matrix: Gemini Desktop vs Runtime Hooks

Because Gemini Desktop / Web does not execute local `.zip` plugins or OS-level command hooks, it is important to understand exactly what this pack **does** and **cannot** enforce.

| Capability | Gemini Desktop / Web (Gem + Knowledge) | Desktop IDE Reading `AGENTS.md` / `GEMINI.md` | Local Runtime Hook (CLI / Harness — *Not included here*) |
| --- | --- | --- | --- |
| Zero-CLI installation | Yes (copy-paste + upload) | Yes (drop file in folder) | No (requires CLI & Node.js) |
| Read-only audit workflow & compact receipt | Yes (behavioral rule) | Yes (behavioral rule) | Yes (rule + runtime output) |
| Batch-first / low-token prompt discipline | Yes | Yes | Yes |
| Hard block on GUI / Computer Use tool calls | **No** (model guidance only) | Depends on IDE permissions | Yes (pre-tool hook intercept) |
| Hard 15s OS command timeout cap | **No** (prompt guidance only) | Depends on IDE settings | Yes (enforced before execution) |
| Hard 1-failure circuit breaker locking shell | **No** (prompt guidance only) | Depends on IDE agent mode | Yes (persisted turn state) |

## Practical Recommendation
- Use **this pack** when you want an instant, zero-CLI, shareable audit workflow for Gemini Desktop and `AGENTS.md` / `GEMINI.md` projects.
- Always pair it with **human-in-the-loop approvals** (Read-Only mode / ask-before-run) inside any desktop tool that has terminal or file-write access.
