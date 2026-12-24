# Audit Fast (`@curreg/dsh-audit-fast`)

> **IMPORTANT — type the install name exactly as `@curreg/dsh-audit-fast`.**
>
> - **Do NOT use `curreg/dsh-audit-fast` without the leading `@`.** DSH rejects it as an invalid package spec before downloading anything.
> - **Do NOT paste a raw GitHub URL** or manually copy files into a DSH profile. Install the npm package through **Plugins → Add plugin**.

**English** | [中文](#中文)

Audit Fast is a free, open-source (Apache-2.0), **Windows-only** agent preset for DeepSeek Harness (DSH). It is tuned for fast, token-efficient, read-only-first audits and cross-checks of code, configuration, logs, and local text data.

## Requirements

- Windows (`win32`) with DeepSeek Harness Desktop.
- DSH runtime in the `0.4.x` line. The package declares `engines.dsh: "^0.4.0-alpha.1"`; DSH evaluates this range with prereleases included, so `0.4.0-alpha.1`, `0.4.0-alpha.2`, `0.4.0-beta.1`, `0.4.0`, and `0.4.x` patch releases satisfy it. DSH `0.5.0-alpha.1` and newer majors are rejected until a newer plugin release is tested.
- Internet access to npm only for installation. The preset has zero runtime dependencies and no install scripts.

## Install in DSH Desktop

1. Open **Plugins → Add plugin**.
2. Enter **`@curreg/dsh-audit-fast`** exactly, including the leading `@` and the slash. Do not enter a GitHub URL or a folder path.
3. Confirm the install and wait until the plugin card shows **Audit Fast preset**, version `0.1.2`, installed and enabled. Click **Refresh** if the page still shows older state.
4. Open **New Session**, then choose **Audit Fast** in the preset picker. Installing does not change your profile's default preset automatically. A session cannot switch preset after its first turn starts, so use a new session.

See the [Indonesian quick guide](docs/README.id.md) for a short local-language walkthrough.

## Use it

Start a new **Audit Fast** session and describe the audit. For example:

```text
Audit this workspace read-only. Start with README.md and package.json.
Report security, reliability, and packaging issues with file:line evidence.
Do not modify files.
```

In this preset the model calls `run_code` as the single program entry; its TypeScript programs batch independent read-only tool calls. The preset prompt prefers read-only file and search tools, uses `pwsh` only when needed, and requires an explicit `timeoutMs` between 1 and 15000 ms (the prompt recommends 10000–15000 ms).

### Optional MCP tools

`rust-fs`, `memory`, and `graphify` are **optional** MCP servers, not bundled dependencies. When they are present in your DSH session, Audit Fast prefers them for file reads, prior decisions, and project context. A fresh profile without those MCP servers still works with DSH's built-in file/search tools and `pwsh`.

### Safety model and limits

- Computer-use tools (`cua`, `cua_*`, `computer_use`, `computer_use_*`) are omitted from the generated PTC SDK and rejected by the policy guard.
- `run_in_background` is rejected, timeout promotion is disabled in the bundle, and every `pwsh` call needs a finite `timeoutMs` no greater than 15000 ms.
- After one failed, timed-out, or rejected `pwsh` call, further `pwsh` calls are blocked until the next user turn; breaker entries are also cleared when the session or agent is disposed.
- **Read-only is a prompt-level policy, not a sandbox or a command allowlist.** The guard does not prove that an arbitrary PowerShell command is non-mutating. Use DSH's own sandbox/permission controls when you need hard enforcement; a read-only command allowlist is planned for a later release.
- This is an audit assistant, not an antivirus, malware classifier, or guarantee that a repository is vulnerability-free.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `invalid-spec` or package not found | You probably typed `curreg/dsh-audit-fast` without `@` or used a GitHub URL. Paste `@curreg/dsh-audit-fast` exactly. |
| Plugin is rejected or does not appear on macOS/Linux | This release is Windows-only by design (`os` and `dsh.bundle.platforms`). |
| Incompatible with this DSH version | This build targets DSH `0.4.x`. Update DSH to a supported `0.4.x` release or wait for a newer tested plugin release; `0.5.x` needs a new compatibility test. |
| Preset is not in the picker | Click **Refresh** on Plugins, then create a **New Session**. A session with an already-started turn cannot change preset. |
| Install fails after a previous local/link install | Remove the old plugin entry from Plugins, avoid hand-made symlinks inside DSH's `node_modules`, and install from npm again. |
| `pwsh` is blocked mid-session | A previous PowerShell call failed, timed out, or was rejected. Read the error report, then retry in a new user turn. |

## Development and verification

```powershell
npm test
npm pack --dry-run
```

The package uses Node's built-in test runner and has no dependencies. The GitHub workflow `.github/workflows/dsh-audit-fast.yml` runs the same checks for changes limited to the DeepSeek Harness plugin folder.

**Community discovery metadata:** GitHub topics `dsh-plugin`, `deepseek-harness`, and `audit-fast`; community directory `dshTarget` value: `^0.4.0-alpha.1` (Windows). `dsh.compatibility` mirrors the official `engines.dsh` range for directories that read that convention; DSH itself enforces `engines.dsh`.

## License

Apache-2.0. See [LICENSE](LICENSE).

---

## 中文

> **重要：安装时请原样输入 `@curreg/dsh-audit-fast`。**
>
> - **不要省略开头的 `@` 写成 `curreg/dsh-audit-fast`**。DSH 会在下载前把它判为无效的包名（`invalid-spec`）。
> - **不要粘贴 GitHub 原始链接**，也不要手动复制文件到 DSH profile。请通过 **Plugins → Add plugin** 安装 npm 包。

Audit Fast 是一个免费、开源（Apache-2.0）、**仅限 Windows** 的 DeepSeek Harness（DSH）代理预设，面向代码、配置、日志和本地文本数据的快速、省 token、读取优先的审计与交叉核验。

### 环境要求

- Windows（`win32`）和 DeepSeek Harness Desktop。
- DSH 运行时 `0.4.x`。`engines.dsh` 为 `^0.4.0-alpha.1`；DSH 在匹配时包含预发布版本，因此 `0.4.0-alpha.1`、`0.4.0-alpha.2`、`0.4.0-beta.1`、`0.4.0` 以及后续 `0.4.x` 补丁版都满足。`0.5.0-alpha.1` 及更高主版本会被拒绝，直到新版本插件完成测试并发布。
- 只有安装时需要访问 npm。预设没有运行时依赖，也没有安装脚本。

### 在 DSH Desktop 中安装

1. 打开 **Plugins → Add plugin**。
2. 原样输入 **`@curreg/dsh-audit-fast`**，必须有开头的 `@` 和斜杠。不要填 GitHub URL 或本地路径。
3. 确认安装，等待插件卡片显示 **Audit Fast preset**、版本 `0.1.2`、已安装且已启用。若界面仍是旧状态，点击 **Refresh**。
4. 打开 **New Session**，在预设选择器中选择 **Audit Fast**。安装不会自动修改默认预设；会话开始第一轮后不能切换预设，所以请新建会话。

另有一份简短的[印度尼西亚语快速指南](docs/README.id.md)。

### 使用

新建 **Audit Fast** 会话后直接描述任务，例如：

```text
只读审计当前工作区。先看 README.md 和 package.json，
按 file:line 报告安全、可靠性和打包问题，不要修改文件。
```

该预设只暴露 `run_code` 作为直接程序入口，模型在 TypeScript 程序中批量调用相互独立的只读工具。`rust-fs`、`memory`、`graphify` 是**可选的 MCP**，不会随插件捆绑；没有这些 MCP 的全新 profile 仍可使用 DSH 内置的文件/搜索工具和 `pwsh`。

### 安全边界

- `cua`、`cua_*`、`computer_use`、`computer_use_*` 不会进入生成的 PTC SDK，并被 guard 拒绝。
- 禁止 `run_in_background`；bundle 关闭了超时转后台；每次 `pwsh` 必须显式传入不超过 15000 ms 的 `timeoutMs`。
- 一次 `pwsh` 失败、超时或被拒后，该用户轮次内不再允许新的 `pwsh`；会话或 agent 销毁时也会清理熔断记录。
- **“只读”是提示词层面的策略，不是沙箱，也不是命令白名单。** 需要硬性保证时，请使用 DSH 自身的沙箱/权限控制；只读命令 allowlist 计划在后续版本提供。
- 本工具是审计助手，不是杀毒软件，也不保证仓库绝对没有漏洞。

### 故障排查

| 现象 | 处理 |
|---|---|
| `invalid-spec` 或找不到包 | 多半是漏了 `@`，写成了 `curreg/dsh-audit-fast`，或用了 GitHub URL。请原样粘贴 `@curreg/dsh-audit-fast`。 |
| macOS/Linux 被拒绝或不显示 | 本版本有意仅支持 Windows（`os` 与 `dsh.bundle.platforms`）。 |
| 提示 DSH 版本不兼容 | 当前构建目标为 DSH `0.4.x`。请使用受支持的 `0.4.x`，或等待更新后的插件；`0.5.x` 需要重新做兼容测试。 |
| 预设选择器里没有 Audit Fast | 在 Plugins 点击 **Refresh**，然后新建 **New Session**；已经开始的会话不能切换预设。 |
| 旧版本地链接安装后报错 | 先在 Plugins 移除旧条目，不要手工在 DSH 的 `node_modules` 里建 junction，再从 npm 重新安装。 |
| 会话中途 `pwsh` 被阻止 | 上一次 PowerShell 调用失败、超时或被拒。先读错误，再在下一个用户轮次重试。 |

### 开发与许可

运行 `npm test` 和 `npm pack --dry-run`；包没有第三方依赖。许可证为 Apache-2.0，见 [LICENSE](LICENSE)。
