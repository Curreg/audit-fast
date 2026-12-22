# audit-fast

**Read-only workspace checks for developers and AI-agent users.** Audit Fast helps spot configuration syntax and key mismatches, broken local references, likely credential leaks, hard-coded user paths, and debug logs without editing the files it scans.

Start with the [VS Code extension](#try-it-in-vs-code), which can run locally without Copilot or another AI. Other adapters are at different maturity levels; see the [capability matrix](#platforms-and-enforcement).

Audit Fast is not a compiler or a full security scanner. It does not replace CodeQL, Semgrep, Snyk, or a language-specific build.

## Try it in VS Code

The extension is the clearest way to try a scan without setting up an AI integration. It requires VS Code `^1.100.0`.

1. From the repository root, build and test the extension:

   ```sh
   cd "audit-fast (VSCode)"
   npm install
   npm run check
   npx @vscode/vsce package
   ```

2. In VS Code, install the generated `.vsix` using **Extensions > ... > Install from VSIX**.
3. Open a trusted local folder, then run **Audit Fast: Run Workspace Audit** from the Command Palette. No AI is required.

For Copilot Chat, the extension also exposes **Audit Workspace** as `#auditWorkspace`. VS Code asks before invoking it; the redacted findings are then sent to the selected chat model, whose hosting and privacy depend on your Copilot configuration.

No marketplace listing is asserted here. For another no-CLI option, copy the portable [`AGENTS.md`](./audit-fast%20%28Gemini%29/audit-fast-gemini-desktop/AGENTS.md) into a project that reads agent instructions, or use its [`SKILL.md`](./audit-fast%20%28Gemini%29/audit-fast-gemini-desktop/skills/audit-fast/SKILL.md) if your host supports skills. These are instructions for an agent, not runtime-enforced controls.

## What it checks

Coverage depends on the adapter; it is not uniform across every host.

| Check | Verified scope in this repository |
| --- | --- |
| JSON / JSONC and YAML syntax | VS Code uses JSONC and YAML parsers. Zed's Node MCP server checks strict JSON and uses **heuristics**, not full parsers, for YAML and TOML. |
| TOML syntax | Zed MCP checks duplicate table names heuristically; this is not full TOML validation. |
| Config and locale key consistency | VS Code compares sibling JSON/JSONC/YAML files in config/settings and locale-style folders. |
| Broken local references | VS Code checks Markdown links and selected local-path fields in structured files; Zed MCP checks relative Markdown links. |
| Potential secrets and user paths | Heuristic patterns only. VS Code redacts matched values in findings; Zed MCP masks secret evidence, but local-path evidence may include the path. Review output before sharing. |
| Debug logs | VS Code flags files named like `debug.log`; Zed MCP flags `probe.log` as a forbidden local file. This is not a general log-content analyzer. |

The VS Code scanner reads supported text files only; it skips images, PDFs, binaries, and sensitive `.env` files without reading their contents. `.env.example`, `.env.sample`, and `.env.template` are exceptions and may be scanned. The Zed MCP scanner excludes several binary extensions and skips the literal `.env` and `.env.local` filenames, but its current filename rules do **not** establish safe exclusion of every sensitive `.env.*` file. Do not point that adapter at a workspace containing other sensitive environment files.

Findings are heuristic and can be false positives or miss issues. Review them manually. There is no current ignore/allowlist feature; broader filtering is a possible future improvement, not present functionality.

## Platforms and enforcement

`Runtime guard` means code intercepts a tool call in the host. A `SKILL.md`, `AGENTS.md`, or prompt is only text guidance: the model or host can ignore it. Neither type is an operating-system sandbox.

The portable rules aim to keep audits read-only and file-first: do not use GUI/Computer Use merely to read files, do not launch background jobs, cap shell timeouts at 15000 ms (10-15 seconds recommended), and stop after a failed command instead of retrying. These are behavioral instructions unless the matrix identifies a runtime hook for that adapter.

| Adapter | What repository evidence supports | Enforcement and maturity |
| --- | --- | --- |
| **VS Code** | Local workspace scanner; Command Palette command and Copilot Chat tool. See the [extension README](./audit-fast%20%28VSCode%29/README.md). | The extension enforces trusted, local-file workspace scanning and read-only findings. It is **not** a shell retry-loop guard. VS Code `^1.100.0`; runtime dependencies: `jsonc-parser` and `yaml`. |
| **Zed** | Node.js MCP server provides scan and policy-check tools; see the [Zed guide](./audit-fast%20%28Zed%29/GUIDE_EN.md). | MCP tools run checks, but the command-policy tool is a static validator and does **not** intercept Zed's built-in terminal. Node.js `>=18.0.0`; the Node package declares no runtime dependencies. |
| **Antigravity CLI** | Hook configuration and a guard test suite are present; see its [README](./audit-fast%20%28Antigravity%20CLI%29/README.md). | Runtime hook code attempts to block GUI calls, background jobs, overlong commands, and same-turn shell retries. **Experimental:** malformed hook input fails open, so do not rely on it as a security boundary. |
| **Devin** | Hook configuration, guard code, and tests are present; see its [README](./audit-fast%20%28Devin%29/README.md). | Runtime guard is **experimental**. Its own documentation says hooks are best effort and fail open if Node or a hook fails. |
| **DeepSeek Harness** | Preset code and package metadata are present; see its [README](./audit-fast%20%28Deepseek%29/README.md). | Runtime guard code checks Computer Use, PowerShell timeout/background calls, and same-turn shell retries. No matching guard test suite was found here; treat as **experimental**. |
| **Claude Code / Desktop** | A package manifest and small MCP server are present; see its [README](./audit-fast%20%28Claude%29/README.md). | **Unverified/experimental:** the README describes hook files that are not present in the tracked package, so no Claude runtime guard is confirmed here. |
| **Gemini Desktop / Web** | Portable `AGENTS.md`, `GEMINI.md`, and skill/instruction files; see the [Gemini guide](./audit-fast%20%28Gemini%29/audit-fast-gemini-desktop/README.md). | **Text instructions only.** Gemini Desktop/Web does not run this pack's OS-level hooks. |
| **ChatGPT / Codex** | OpenAI plugin metadata and read-oriented skill files; see the [ChatGPT folder](./audit-fast%20%28ChatGPT%29/). | **No hard runtime guard verified** in the included plugin metadata or skill files. |
| **Cursor / Grok Build** | Named as target environments in product context, but no matching adapter folder or manifest was verified in this checkout. | **Target only; support and enforcement unverified.** |

The listed platform folders are retained at the repository root so their existing setup/connect documentation remains in place. Platform presence does not mean a marketplace listing, release, or uniform behavior has been verified.

## Example summary

This is a **synthetic example of a concise human/agent summary**, not a promise that every adapter emits this table or receipt. The VS Code extension currently emits line-based findings; output varies by adapter.

| File | Severity | Issue | Evidence | Fix |
| --- | --- | --- | --- | --- |
| `config/settings.json` | warning | Possible credential | `API_TOKEN=[REDACTED]` | Remove the value; rotate it if it was real |

`[audit-fast] scope=workspace text files | issues=1 | retries=0 | edits=0 | status=ok`

Use repository-relative file names in summaries. Never include secret values or personal absolute paths in evidence, screenshots, issue reports, or receipts.

## Privacy and security boundaries

- The VS Code scanner runs against a trusted local `file:` workspace, does not modify files, and its extension code makes no network requests. Its file scan is bounded and may skip oversized or unreadable files.
- Invoking `#auditWorkspace` is different from the standalone command: after confirmation, findings go to the selected Copilot model. The extension cannot guarantee that model is local or offline.
- The Zed MCP server constrains scan paths to its configured workspace root, but its current path evidence may reveal local paths, and its `.env` exclusions are narrower than VS Code's. Check findings before sharing.
- Portable text rules can guide an agent but cannot block operating-system commands. Runtime guards are adapter-specific and, where marked experimental, may fail open.
- Bug reports do not need sensitive file contents. Share the adapter/host version, a minimal synthetic reproduction, and scrubbed findings; do not upload `.env` files, tokens, or private workspace files.

False positives and misses are possible. Use manual review for findings, and use a compiler or dedicated security scanner for deeper checks. This project is not intended for production security assurance.

## Tests, dependencies, and release status

Focused local tests exist for scanner behavior such as syntax findings, secret masking, and `.env` skipping, plus selected adapter guard behavior. Test presence does not establish that every host integration or privacy property has been validated. Per-platform automated CI and host-side validation are still needed before treating these properties as uniform.

The VS Code extension declares `jsonc-parser` and `yaml` as runtime dependencies, with `esbuild` and `@vscode/vsce` for development and VSIX packaging. Several Node guard/MCP packages use only built-in Node modules; that does not make the VS Code extension zero-dependency. The root repository license is [MIT](./LICENSE).

No marketplace or release URL is included because a verified public listing is not established by this repository. Before reusing or redistributing icons or promotional artwork, check its source and license: provenance and attribution requirements are not documented for every image here.

## Repository map

The per-platform folders and existing setup entry points are preserved:

| Folder | Entry point |
| --- | --- |
| Antigravity CLI | [README](./audit-fast%20%28Antigravity%20CLI%29/README.md) |
| ChatGPT / Codex | [Skill](./audit-fast%20%28ChatGPT%29/skills/audit-fast/SKILL.md) |
| Claude | [README](./audit-fast%20%28Claude%29/README.md) |
| DeepSeek | [README](./audit-fast%20%28Deepseek%29/README.md) |
| Devin | [README](./audit-fast%20%28Devin%29/README.md) |
| Gemini | [README](./audit-fast%20%28Gemini%29/audit-fast-gemini-desktop/README.md) |
| Microsoft Edge 1.0.0 | [Package folder](./Audit-fast%20%28Microsoft%20Edge%29/) |
| Microsoft Edge 1.1.0 | [Package folder](./Audit-fast%20%28microsoft%20edge%29%20v1.1.0/) |
| Microsoft Edge screenshots | [Screenshot folder](./Screenshot%20extension%20%28Microsoft%20Edge%29/) |
| VS Code | [README](./audit-fast%20%28VSCode%29/README.md) |
| Zed | [English guide](./audit-fast%20%28Zed%29/GUIDE_EN.md) |
| Repository graph | [Graph report](./graphify-out/GRAPH_REPORT.md) |

The repository also retains its [Microsoft Edge package folders](./Audit-fast%20%28Microsoft%20Edge%29/), [Edge screenshot assets](./Screenshot%20extension%20%28Microsoft%20Edge%29/), and [README artwork and Edge promotional images](./README/assets/). These assets are not evidence of an Audit Fast workspace-audit integration for Edge.

<details>
<summary>Existing README and Microsoft Edge promotional artwork</summary>

<p align="center">
  <img src="./README/assets/audit-fast-icon.svg" alt="Audit Fast icon" width="88" />
  <img src="./README/assets/audit-fast-icon-variant-2.svg" alt="Alternate Audit Fast icon" width="88" />
  <img src="./README/assets/audit-fast-icon.png" alt="Audit Fast icon artwork" width="88" />
</p>

<p align="center">
  <img src="./README/assets/edge-store-large-promo.png" alt="Microsoft Edge large store promotion" width="680" />
  <img src="./README/assets/edge-store-small-promo.png" alt="Microsoft Edge small store promotion" width="440" />
</p>

</details>

## Troubleshooting and contributions

- For VS Code, open a trusted local folder and check that Workspace Trust is enabled. Remote or virtual workspaces are not scanned.
- For a Zed setup or package question, start with the [Zed guide](./audit-fast%20%28Zed%29/GUIDE_EN.md) and its [Node MCP package README](./audit-fast%20%28Zed%29/audit-fast-mcp-server-npm/README.md).
- Report bugs with the adapter name, host/runtime version, safe reproduction steps, and scrubbed output. Use [private vulnerability reporting](./SECURITY.md) for security issues.
- Contributions should include focused tests for behavior changes and verify claims against the relevant host. Keep dependency and asset-license/attribution information accurate.
