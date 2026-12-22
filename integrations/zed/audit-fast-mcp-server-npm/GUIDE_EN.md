# Audit Fast for Zed — Complete English Guide

This guide explains how to test, install locally, and publicly publish **Audit Fast** for **Zed Desktop** so anyone searching for `audit-fast` in Zed Extensions can find and install it.

## 1. Why Two Packages Are Included

Zed Extensions only supports these official categories: **Languages**, **Themes**, **Icon Themes**, **Language Servers**, **Debug Adapters**, **MCP Servers**, and **Snippets**.
To comply with Zed registry rules (MCP extension IDs end with `-mcp-server`, no bundled server binaries inside the extension repo, MIT license, English documentation), this kit is split into two clean packages:

1. **`audit-fast-mcp-server/` (`audit-fast-(zed).zip`)** — Rust/WebAssembly (`wasm32-wasip2`) Zed MCP Server extension using `zed_extension_api = "0.7.0"`.
2. **`audit-fast-mcp-server-npm/` (`audit-fast-mcp-server-npm.zip`)** — Zero-dependency, read-only Node.js MCP server (`@curreg/audit-fast-mcp-server`) exposing 5 tools and 2 prompts over stdio.

> **Important limitation:** MCP server extensions in Zed only expose MCP tools and prompts. They cannot intercept Zed's built-in terminal tool at runtime. Copy `AGENTS.md` into your project root if you also want behavioral fail-fast instructions in the Agent Panel.

## 2. Included MCP Tools & Prompts

### Tools
- `audit_batch` — Read-only batch audit across files/directories: strict JSON validation, heuristic YAML/TOML checks, secret/path leak scan (masked), broken relative Markdown link detection, forbidden local file detection (`.env`, `probe.log`), and a compact `[audit-fast]` receipt.
- `check_config_syntax` — Strict JSON validation and structural YAML/TOML sanity checks.
- `scan_secrets_and_paths` — Read-only scan for leaked tokens, absolute user home paths, debug logs, and optional custom patterns (secrets are masked).
- `check_shell_command_policy` — Static dry-run validator checking a command string, `timeout_ms` (`1-15000`), and `run_in_background` against Audit Fast fail-fast rules.
- `get_audit_fast_rules` — Returns portable Audit Fast rules and a ready-to-paste `AGENTS.md` snippet.

### Prompts
- `audit_fast_repo_check` — Run a read-only pre-release workspace check using `audit_batch`.
- `audit_fast_error_triage` — Single-failure root-cause triage without retry loops.

## 3. Quick Start: Test the MCP Server (No Rust Required)

```powershell
cd audit-fast-mcp-server-npm
node --test
```

Expected result: 1 test passing, 0 failures.

### Optional Instant Setup (Without Compiling Rust)
Add this block to `%APPDATA%\Zed\settings.json` (replace the path with your actual folder path):

```json
{
  "context_servers": {
    "audit-fast": {
      "command": "node",
      "args": [
        "C:\\path\\to\\audit-fast-mcp-server-npm\\bin\\audit-fast-mcp.mjs"
      ],
      "env": {}
    }
  }
}
```

## 4. Install Locally via Zed "Install Dev Extension"

`Install Dev Extension` installs the extension only on your local machine for testing.

1. Ensure Rust and the WebAssembly target are installed:
   ```powershell
   rustup target add wasm32-wasip2
   ```
2. Stage the local npm server into Zed's extension work directory (required before publishing `@curreg/audit-fast-mcp-server` to npm):
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\audit-fast-mcp-server-npm\scripts\install-local-zed-work.ps1
   ```
3. Open **Zed** -> open **Extensions** (`Ctrl+Shift+X`) -> click **Install Dev Extension**.
4. Select the extracted **`audit-fast-mcp-server/`** folder (do **not** select the `.zip` file directly).
5. Open **Settings -> AI -> MCP Servers** and verify `audit-fast` shows a green status indicator (`Server is active`).

## 5. Publish Publicly So Anyone Can Search `audit-fast` in Zed

1. **Publish the MCP server package to npm:**
   ```powershell
   cd audit-fast-mcp-server-npm
   npm login
   npm publish --access public
   ```
   *(Because Zed plans to transition MCP server extensions toward the official MCP registry, also consider registering `@curreg/audit-fast-mcp-server` there.)*
2. **Push the extension repo to GitHub:**
   - Upload `audit-fast-mcp-server/` to a public repository such as `https://github.com/Curreg/audit-fast-mcp-server`.
   - Ensure no local paths, tokens, `.env`, or `probe.log` exist in the repository.
3. **Submit a Pull Request to `zed-industries/extensions`:**
   - Fork `https://github.com/zed-industries/extensions`.
   - Add your extension repo as an HTTPS Git submodule at `extensions/audit-fast-mcp-server`.
   - Add the `[audit-fast-mcp-server]` entry to `extensions.toml` in alphabetical order (run `pnpm sort-extensions` if available).
   - Open a Pull Request and wait for CI checks and maintainer review.
4. **Verify after merge:**
   - Open Zed -> **Extensions** -> **Not Installed** -> search `audit-fast`. Your extension will appear with an **Install** button.

## 6. Security & Privacy Guarantees

- Zero external runtime dependencies in `@curreg/audit-fast-mcp-server`.
- Zero outbound network calls and zero telemetry.
- Strictly read-only file inspection bounded inside the provided workspace root (path traversal is rejected).
- Secrets matched during scanning are masked in output.
