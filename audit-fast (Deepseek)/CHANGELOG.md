# Changelog

## 0.1.2 — Packaging and reliability

- Declare Windows-only support through `os`, `dsh.bundle.platforms`, and the DSH-tested semver range `^0.4.0-alpha.1`.
- Add publish metadata, Apache-2.0 package license, bilingual README, and Chinese locale metadata.
- Make optional MCP tools explicit in the preset prompt; remove machine-local guidance.
- Block `computer_use_*` in addition to `cua`, `cua_*`, and `computer_use`.
- Key the PowerShell breaker by Session ID, with cleanup on session and agent disposal.
- Prefer structured pwsh status over rendered text to avoid false positives from audit output.
- Fail with an actionable error when the DSH PTC registry cannot be located.
- Add Node unit tests, CI, packaging checks, and a Copilot handoff guide.

## 0.1.1

- Initial public npm release of the Windows Audit Fast agent preset.
