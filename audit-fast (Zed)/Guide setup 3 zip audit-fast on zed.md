# Set Up Audit Fast for Zed

This guide explains how to set up Audit Fast in Zed from the downloaded ZIP packages on Windows, macOS, or Linux.

## Prerequisites

- Zed Desktop.
- Node.js 18 or later.
- Rust and the `wasm32-wasip2` target only if you use **Install Dev Extension** (Method B). They are not required for Methods A or C.

## 1. Choose and extract the ZIP files

Use **one** of these options:

- Extract `audit-fast-zed-complete-kit.zip` by itself. This is the simplest option.
- Extract both `audit-fast-(zed).zip` and `audit-fast-mcp-server-npm.zip` into the same working folder.

Do not extract the complete kit together with the two separate ZIPs. The extracted packages should include `audit-fast-mcp-server/` and `audit-fast-mcp-server-npm/`.

Run the commands from the folder containing the ZIP file or files.

### Windows (PowerShell): complete kit

```powershell
Expand-Archive -LiteralPath ".\audit-fast-zed-complete-kit.zip" -DestinationPath ".\extracted"
Set-Location ".\extracted\audit-fast-mcp-server-npm"
node --test
```

### macOS or Linux (bash or zsh): complete kit

```bash
mkdir -p extracted
unzip -q audit-fast-zed-complete-kit.zip -d extracted
cd extracted/audit-fast-mcp-server-npm
node --test
```

For the two-ZIP option, create an `extracted` folder and extract both archives into it. On Windows, run:

```powershell
New-Item -ItemType Directory -Force ".\extracted"
Expand-Archive -LiteralPath ".\audit-fast-(zed).zip" -DestinationPath ".\extracted"
Expand-Archive -LiteralPath ".\audit-fast-mcp-server-npm.zip" -DestinationPath ".\extracted"
Set-Location ".\extracted\audit-fast-mcp-server-npm"
node --test
```

On macOS or Linux, run:

```bash
mkdir -p extracted
unzip -q 'audit-fast-(zed).zip' -d extracted
unzip -q audit-fast-mcp-server-npm.zip -d extracted
cd extracted/audit-fast-mcp-server-npm
node --test
```

**Verification:** `node --test` should report `pass 1` and `fail 0`.

## 2. Choose an installation method

### Method A — Configure `settings.json`

This registers the Node.js MCP server directly with Zed. Rust is not required.

1. In Zed, open **Settings** and locate `settings.json`. The menu location and shortcut can vary by platform.
2. Add the appropriate configuration for your operating system. Replace `<EXTRACTED_FOLDER>` with the full path to the folder containing `audit-fast-mcp-server-npm`.

The following are complete JSON examples with the required outer braces. In JSON, Windows path separators must be escaped as `\\`; macOS and Linux paths use `/`.

**Windows:**

```json
{
  "context_servers": {
    "audit-fast": {
      "command": "node",
      "args": [
        "<EXTRACTED_FOLDER>\\audit-fast-mcp-server-npm\\bin\\audit-fast-mcp.mjs"
      ],
      "env": {}
    }
  }
}
```

**macOS or Linux:**

```json
{
  "context_servers": {
    "audit-fast": {
      "command": "node",
      "args": [
        "<EXTRACTED_FOLDER>/audit-fast-mcp-server-npm/bin/audit-fast-mcp.mjs"
      ],
      "env": {}
    }
  }
}
```

**Important:** If `settings.json` already contains other settings, merge only the `"audit-fast": { ... }` entry inside your existing `"context_servers": { ... }`. Do not replace the whole file or add a second `context_servers` key.

3. Save `settings.json`. Reload Zed if the server does not appear.
4. **Verification:** In the Agent Panel or **Settings → AI → MCP Servers**, confirm that `audit-fast` is active and lists its tools.

### Method B — Install Dev Extension

Use this method to install or test the Rust/WASM extension package. Rust and the `wasm32-wasip2` target are required for this method.

1. Add the target:

   ```sh
   rustup target add wasm32-wasip2
   ```

2. If using the local development package, stage the MCP server in Zed's `work` folder. On Windows, run the supplied script from the extracted package:

   ```powershell
   $stageScript = ".\extracted\audit-fast-mcp-server-npm\scripts\install-local-zed-work.ps1"
   powershell -ExecutionPolicy Bypass -File $stageScript
   ```

   On macOS or Linux, use PowerShell 7 (`pwsh`) if the script supports your environment. Its path is `extracted/audit-fast-mcp-server-npm/scripts/install-local-zed-work.ps1`.

3. In Zed, open **Extensions**, select **Install Dev Extension**, and choose the extracted `audit-fast-mcp-server` folder, not a ZIP file.
4. **Verification:** Confirm the extension appears in Zed and that `audit-fast` is active in MCP server settings.

### Method C — Ask the Zed Agent Panel

Paste this prompt into Zed's Agent Panel. Replace `<ZIP_FOLDER>` with the folder containing the downloaded ZIP files. Review proposed changes before allowing settings to be modified.

```text
Please set up the Audit Fast MCP Server for Zed using the ZIP files in "<ZIP_FOLDER>".

1. Extract either "audit-fast-zed-complete-kit.zip" by itself, or both "audit-fast-(zed).zip" and "audit-fast-mcp-server-npm.zip" into an "extracted" folder. Do not extract all three ZIPs together.
2. Run "node --test" inside "extracted/audit-fast-mcp-server-npm" and report whether it passes.
3. Explain how to register the "audit-fast" MCP server in Zed's "settings.json" with the path format for this operating system. Preserve existing settings and merge only the "audit-fast" entry into "context_servers".
4. If Rust and "wasm32-wasip2" are available, explain Method B. Do not run installation or staging scripts without showing me the command and getting my approval.
5. Report each step briefly. Do not modify files outside the extracted folder or Zed's "settings.json".
```

## 3. Optional: Add `AGENTS.md` guidance

An `AGENTS.md` file can describe the intended audit workflow for agents. However, an MCP server cannot intercept or enforce restrictions on Zed's built-in terminal tool at runtime. Copy the package's `extras/AGENTS.md` into the project root only if its guidance is appropriate for that project.

On Windows (PowerShell):

```powershell
Copy-Item ".\extracted\audit-fast-mcp-server-npm\extras\AGENTS.md" ".\AGENTS.md"
```

On macOS or Linux:

```bash
cp extracted/audit-fast-mcp-server-npm/extras/AGENTS.md ./AGENTS.md
```

## Troubleshooting

| Issue | What to check |
| --- | --- |
| `node` is not found | Install Node.js 18 or later, then restart the terminal and confirm `node --version` works. |
| `Invalid type: string "context_servers", expected a map` | `context_servers` must be a JSON object (map), not a string. Check its value and merge the `audit-fast` entry into that object. |
| Invalid JSON in `settings.json` | Check commas, quotation marks, and braces. Make sure the file has one top-level JSON object and no duplicate `context_servers` keys. |
| `wasm32-wasip2` target is missing | Run `rustup target add wasm32-wasip2`, then retry Method B. |
| `audit-fast` does not appear | Reload or restart Zed, then check the MCP server status again. |

## Security & Privacy

The package describes the Node.js MCP server as having no external dependencies and read-only operations bounded to the workspace root. Review the package and its permissions before use. Do not commit personal settings paths, access tokens, or other secrets to a public repository.