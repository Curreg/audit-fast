import * as vscode from 'vscode';
import path from 'node:path';
import { analyzeFiles, formatReport, isSupportedTextFile } from './audit.js';

const MAX_FILES = 500;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const TOOL_NAME = 'auditFast_audit_workspace';
const output = vscode.window.createOutputChannel('Audit Fast');

function localWorkspaceFolders() {
  return (vscode.workspace.workspaceFolders ?? []).filter((folder) => folder.uri.scheme === 'file');
}

function relativePathFor(uri, folder) {
  return path.relative(folder.uri.fsPath, uri.fsPath).split(path.sep).join('/');
}

function workspacePath(uri, folder, multiRoot) {
  const relativePath = relativePathFor(uri, folder);
  return multiRoot ? `${folder.index}/${relativePath}` : relativePath;
}

function ensureAuditAllowed() {
  if (!vscode.workspace.isTrusted) {
    throw new Error('Workspace Trust is required before Audit Fast can read workspace files.');
  }
  if (!localWorkspaceFolders().length) {
    throw new Error('Open a trusted local folder or workspace before running Audit Fast. Remote and virtual workspaces are not read.');
  }
}

async function runAudit(token) {
  ensureAuditAllowed();
  const folders = localWorkspaceFolders();
  const uris = await vscode.workspace.findFiles('**/*', undefined, MAX_FILES + 1, token);
  const folderByUri = new Map();
  for (const uri of uris) {
    if (uri.scheme !== 'file') continue;
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (folder && folder.uri.scheme === 'file') folderByUri.set(uri.toString(), { uri, folder });
  }

  const allLocal = [...folderByUri.values()];
  const supported = allLocal.filter(({ uri, folder }) => isSupportedTextFile(relativePathFor(uri, folder)));
  const envFiles = allLocal
    .map(({ uri, folder }) => relativePathFor(uri, folder))
    .filter((relativePath) => /^\.env(?:$|\.)/i.test(path.posix.basename(relativePath)) && !/^\.env\.(?:example|sample|template)$/i.test(path.posix.basename(relativePath)));
  const multiRoot = folders.length > 1;
  const inventoryPaths = allLocal.map(({ uri, folder }) => workspacePath(uri, folder, multiRoot));
  const sources = [];
  const notices = [];
  let totalBytes = 0;
  let processedFiles = 0;
  let oversizedFiles = 0;
  let unreadableFiles = 0;
  const visibleInventory = inventoryPaths;

  for (const item of supported) {
    if (token?.isCancellationRequested) break;
    if (processedFiles >= MAX_FILES) break;
    try {
      const stat = await vscode.workspace.fs.stat(item.uri);
      if ((stat.type & vscode.FileType.File) === 0 || (stat.type & vscode.FileType.SymbolicLink) !== 0) continue;
      if (stat.size > MAX_FILE_BYTES || totalBytes + stat.size > MAX_TOTAL_BYTES) {
        oversizedFiles += 1;
        continue;
      }
      const bytes = await vscode.workspace.fs.readFile(item.uri);
      totalBytes += bytes.byteLength;
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      sources.push({ relativePath: workspacePath(item.uri, item.folder, multiRoot), text });
      processedFiles += 1;
    } catch {
      // Files that are unreadable or not valid UTF-8 are skipped without exposing their contents.
      unreadableFiles += 1;
    }
  }

  const result = analyzeFiles(sources, visibleInventory);
  result.skippedFiles.push(...envFiles.map((relativePath) => `workspace/${relativePath}`));
  if (uris.length > MAX_FILES) notices.push(`Workspace inventory capped at ${MAX_FILES} files; some checks may be incomplete.`);
  if (oversizedFiles) notices.push(`${oversizedFiles} file(s) exceeded the per-file or total scan size limit.`);
  if (unreadableFiles) notices.push(`${unreadableFiles} file(s) were unreadable or not valid UTF-8 and were skipped.`);
  if (token?.isCancellationRequested) notices.push('Scan cancelled; these results are partial.');
  result.notices = notices;
  return result;
}

function showReport(result) {
  output.clear();
  output.appendLine(formatReport(result));
  output.show(true);
  vscode.window.showInformationMessage(`Audit Fast: ${result.filesScanned} file(s), ${result.issues.length} finding(s).`);
}

async function runCommand() {
  try {
    const result = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Audit Fast: scanning local workspace', cancellable: true },
      async (_progress, token) => runAudit(token)
    );
    showReport(result);
  } catch (error) {
    vscode.window.showWarningMessage(error instanceof Error ? error.message : 'Audit Fast could not scan this workspace.');
  }
}

class AuditWorkspaceTool {
  async prepareInvocation() {
    return {
      invocationMessage: 'Auditing the local workspace',
      confirmationMessages: {
        title: 'Run Audit Fast on this workspace?',
        message: new vscode.MarkdownString('This reads eligible files in the trusted local workspace. The extension makes no network requests and returns only redacted findings, but those findings are sent to the selected Copilot chat model. Continue?')
      }
    };
  }

  async invoke(_options, token) {
    try {
      const result = await runAudit(token);
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(formatReport(result, 100))
      ]);
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Audit Fast could not scan this workspace.');
    }
  }
}

export function activate(context) {
  context.subscriptions.push(output);
  context.subscriptions.push(vscode.commands.registerCommand('auditFast.runWorkspaceAudit', runCommand));
  context.subscriptions.push(vscode.lm.registerTool(TOOL_NAME, new AuditWorkspaceTool()));
}

export function deactivate() {}
