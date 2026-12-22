# Audit Fast (`@curreg/dsh-audit-fast`)

Preset ID: `audit-fast`

This preset is based on the `ptc` pattern: the model only calls `run_code`, which then runs several tools as a batch within a single TypeScript program.

- PDFs and images are excluded; the focus is auditing and cross-checking text, configuration, code, and local data.
- `rust-fs`, `memory`, and `graphify` are prioritized over the terminal.
- Computer use is not included in the SDK, and `cua`/`cua_*` calls are still rejected by the guard.
- PowerShell calls must include `timeoutMs` between 1 and 15,000 ms; background jobs and automatic timeout promotion are disabled. After one failure, `pwsh` is blocked until the next user turn.
- Context-heavy tools such as web, subagents, workflows, schedules, goals, the plugin manager, and skills are disabled to conserve context.

## Choosing the preset

In DeepSeek Harness Desktop, open **Settings → Agent presets**, set **Audit Fast** as the default if desired, then create a **New Session**. For an empty session, you can also select the preset using that session's preset picker. A preset cannot be changed after the session has started a turn.

## Configuration

This bundle is configured under the `@curreg/dsh-audit-fast` scope (`package.json` and `cordis.patch.yml`).

- **Directory:** `%USERPROFILE%\.dsh\profiles\desktop\node_modules\@curreg\dsh-audit-fast`
- **Bundle patch:** `cordis.patch.yml`
- **Custom icon:** the custom `icon.svg` (36×36, inline attributes) is bundled directly at the package root.

If migrating from `@local/dsh-audit-fast`, remove the old `@local/dsh-audit-fast` entry from the profile before enabling `@curreg/dsh-audit-fast`, then restart DeepSeek Harness Desktop.
