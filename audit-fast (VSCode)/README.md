# Audit Fast for VS Code

Audit Fast runs local workspace consistency and exposure checks from VS Code and GitHub Copilot Chat, and can export agent instruction files on request.

## Install

- Visual Studio Marketplace: publisher `Curreg`.
- Open VSX Registry.
- Local `.vsix`: `npx @vscode/vsce package` in this folder, then **Extensions: Install from VSIX**.
- Development: `npm install`, then press **F5**. After `npm install`, run `npm run bundle` before pressing F5. The launch uses `dist/extension.cjs`.

## Commands

| Command | ID | Scope |
| --- | --- | --- |
| Run Workspace Audit | `auditFast.runWorkspaceAudit` | Whole workspace |
| Audit Active File | `auditFast.auditActiveFile` | Active editor (also in editor context menu) |
| Audit Selection | `auditFast.auditSelection` | Current selection (editor context menu) |
| Scan Exposures | `auditFast.scanExposures` | Active file, exposure rules only |
| Check Syntax | `auditFast.checkSyntax` | Active file, syntax rules only |
| Check Links and Keys | `auditFast.checkLinksAndKeys` | Active file, reference/key rules only |
| Show Last Report | `auditFast.showLastReport` | Reopen the last report in the output channel |
| Show Rules | `auditFast.showRules` | Rule list; can export rules to Markdown |
| Export Agent Files | `auditFast.exportAgentFiles` | Write AGENTS.md / SKILL.md / copilot-instructions.md |

Copilot Chat can also call the `auditFast_audit_workspace` tool; VS Code asks for confirmation first.

The `locale-keys` and `config-keys` rules compare sibling files, so they need at least two parsed files in the same folder. Single-file audits (`auditActiveFile`, `auditSelection`, and the rule-filtered commands) cannot detect sibling drift.

## Settings

| Setting | Default | Effect |
| --- | --- | --- |
| `auditFast.proMode` | `false` | Show findings as Diagnostics and a status bar item (`$(shield) Audit: H H · M M`). |
| `auditFast.scanOnSave` | `false` | Audit the active file 1.5 s after save. |

## Privacy

Audit Fast reads eligible text files inside the trusted local workspace and makes no network requests. Nothing leaves the machine.

- **Skipped without reading:** `.env*` files (only counted), binaries, files over 512 KB, `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `*.min.js`, and anything excluded by `.gitignore`-style `.auditfastignore` or the built-in ignore list (`node_modules`, `.git`, `dist`, `build`, `coverage`, `out`, `target`, `.next`, `.venv`).
- **Redacted:** credential-like values in findings show at most the first four characters plus `***`; `.npmrc` and `*.log` report only rule, path, and line; control, bidi-override, and zero-width characters are stripped from Copilot Chat output.
- **Cache:** per-file SHA-256 hash plus a compact findings list (rule, severity, line, path — never match text or file contents) keyed by content hash and rules version, kept in workspace state.
- **Writes:** only via **Export Agent Files** (writes `AGENTS.md`, `SKILL.md`, or `.github/copilot-instructions.md` inside the workspace root after confirmation, never overwriting without a second confirmation) and **Show Rules → Export rules to Markdown** (save dialog restricted to the workspace root). Both refuse symlinked path components and symlinked targets. Audits themselves never modify files.

Audit findings are heuristic and require review; they are not a substitute for a dedicated security scanner.

## Limits

Path scoping is not in 0.2.0. Scans cover the whole workspace. Multi-root scoping is planned for 0.2.1.

## Before / after

Enable `auditFast.proMode`, then run **Audit Fast: Audit Active File** on a file containing a likely credential:

- Before: nothing in the Problems panel.
- After: `possible-secret` warning squiggle on the matching line, plus `$(shield) Audit: 0 H · 1 M` in the status bar.

## Suggested keybindings (examples, not defaults)

```json
{
  "key": "ctrl+alt+a",
  "command": "auditFast.runWorkspaceAudit"
},
{
  "key": "ctrl+alt+f",
  "command": "auditFast.auditActiveFile"
}
```

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE). Versions 0.1.0 and earlier were released under MIT. Third-party dependency notices are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
