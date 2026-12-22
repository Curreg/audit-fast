# audit-fast
audit-fast is a read-only, offline multi-platform toolkit for token-efficient batch audits across workspaces and AI agents. Zero telemetry. This MIT-licensed monorepo ships extensions, plugins with anti-retry-loop circuit-breakers, and portable AGENTS.md rules for VS Code, Zed, Claude, ChatGPT, Gemini, DeepSeek, and more.

## Repository layout

Platform-specific projects live under [`integrations/`](./integrations/):

- `antigravity-cli/`, `chatgpt/`, `claude/`, `deepseek/`, `devin/`, and `gemini/`
- `microsoft-edge/1.0.0/` and `microsoft-edge/1.1.0/`, with shared screenshots in `microsoft-edge/screenshots/`
- `vscode/` and `zed/`

[`graphify-out/`](./graphify-out/) contains the repository graph visualization, data, and report.
