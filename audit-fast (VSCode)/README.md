# Audit Fast for VS Code

Audit Fast runs local workspace consistency and exposure checks from VS Code and GitHub Copilot Chat.

## Features

- Run **Audit Fast: Run Workspace Audit** from the Command Palette.
- Call **Audit Workspace** from Copilot Chat as a language-model tool.
- Check JSON/JSONC and YAML syntax, sibling configuration and locale key parity, missing local file references, likely credentials, and hardcoded user-profile paths.
- Scan supported text and configuration files only. Images, PDFs, binaries, and sensitive `.env` files are not read.
- Require Workspace Trust and scan local `file:` workspaces only. VS Code file-search exclusions are respected.

## Privacy and safety

The extension makes no network requests, collects no telemetry, and does not modify files. Findings redact detected path and credential values. Sensitive `.env` files are skipped without reading their contents.

The command runs entirely on the local machine. When the Copilot Chat tool is invoked, VS Code asks for confirmation. The extension returns findings, not source-file contents or detected secret values, to the selected chat model. Whether that model runs locally or remotely is controlled by the user's VS Code and Copilot configuration; therefore, the Copilot workflow itself is not guaranteed to be offline.

Audit Fast uses heuristic checks for possible secrets and file references. Findings require review and are not a substitute for a dedicated security scanner or language-specific compiler.

## Supported inputs in v1

JSON, JSONC, YAML, Markdown, JavaScript, TypeScript, Python, plain text, and text logs. Common text dotfiles such as `.gitignore`, `.npmrc`, and `.editorconfig` are included. PDFs, images, and other binary files are excluded.

## Development

Requirements: Node.js and npm.

```sh
npm install
npm test
npm run check
npx @vscode/vsce package
```

Open this folder in VS Code and press **F5** to launch the Extension Development Host. Run the command from the Command Palette or call the tool from Copilot Chat.

## Publishing

The Marketplace publisher is `Curreg`. The GitHub repository is configured as `https://github.com/Curreg/audit-fast`; use that repository if it exists, or create it before the first push. Package a `.vsix` for local testing, then publish through the Visual Studio Marketplace publisher management page or `@vscode/vsce`. GitHub Releases can also host the `.vsix` for direct installation.

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE). Versions 0.1.0 and earlier were released under MIT.
