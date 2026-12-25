import * as vscode from 'vscode';
import path from 'node:path';
import { analyzeFiles, formatReport, formatToolReceipt, isSupportedTextFile, sanitizeModelText, offsetIssueLines, RULES_VERSION } from './audit.js';
import { buildDiagnostic, countBySeverityLetter } from './ui/diagnostics.js';
import { createAuditStatusBar } from './ui/statusBar.js';
import { AUDIT_RULES, formatRulesMarkdown } from './ui/rules.js';
import { AGENT_FILE_KINDS, buildAgentFileContent, resolveInsideRoot } from './ui/exportAgents.js';
import { hashText, readFileCache, getCachedFindings, recordFileFindings, FILE_CACHE_KEY } from './ui/cache.js';
import { scopeToPatterns } from './ui/scope.js';
import { writeInsideRoot } from './ui/safeWrite.js';
import { parseToolInput } from './ui/toolInput.js';
import { isIgnoredByMatchers, parseIgnorePatterns } from './ui/ignorePatterns.js';

const MAX_FILES = 500;
const MAX_FILE_BYTES = 512 * 1024;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const BINARY_SNIFF_BYTES = 8 * 1024;
const EXCLUDE = '**/{node_modules,.git,dist,build,coverage,out,target,.next,.venv}/**';
const IGNORE_FILE_NAME = '.auditfastignore';
const LOCK_FILE_NAMES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']);
const TOOL_NAME = 'auditFast_audit_workspace';
const EXPOSURE_RULES = ['local-user-path', 'possible-secret', 'private-key', 'debug-log'];
const SYNTAX_RULES = ['json-syntax', 'yaml-syntax', 'long-line'];
const LINK_KEY_RULES = ['missing-file-reference', 'locale-keys', 'config-keys'];
const output = vscode.window.createOutputChannel('Audit Fast');

let diagnostics;
let statusBar;
let lastReportText = '';
let saveDebounce;
let extensionContext;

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

function isProMode() {
  return vscode.workspace.getConfiguration('auditFast').get('proMode') === true;
}

function ensureAuditAllowed() {
  if (!vscode.workspace.isTrusted) {
    throw new Error('Workspace Trust is required before Audit Fast can read workspace files.');
  }
  if (!localWorkspaceFolders().length) {
    throw new Error('Open a trusted local folder or workspace before running Audit Fast. Remote and virtual workspaces are not read.');
  }
}

async function loadIgnoreMatchers(folder) {
  try {
    const bytes = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder.uri, IGNORE_FILE_NAME));
    return parseIgnorePatterns(new TextDecoder('utf-8').decode(bytes));
  } catch {
    return { matchers: [], rejectedCount: 0 };
  }
}

function isLockFile(relativePath) {
  return LOCK_FILE_NAMES.has(path.posix.basename(relativePath).toLowerCase());
}

function isMinifiedFile(relativePath) {
  return /\.min\.js$/i.test(relativePath);
}

function hasBinaryHeader(bytes) {
  const head = bytes.subarray(0, Math.min(bytes.byteLength, BINARY_SNIFF_BYTES));
  return head.includes(0);
}

async function workspaceInventoryPaths(token) {
  const folders = localWorkspaceFolders();
  const uris = await vscode.workspace.findFiles('**/*', EXCLUDE, MAX_FILES + 1, token);
  const multiRoot = folders.length > 1;
  const paths = [];
  for (const uri of uris) {
    if (uri.scheme !== 'file') continue;
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (folder && folder.uri.scheme === 'file') paths.push(workspacePath(uri, folder, multiRoot));
  }
  return paths;
}

function applyRuleFilter(result, ruleIds) {
  if (!ruleIds) return result;
  const allowed = new Set(ruleIds);
  result.issues = (result.issues ?? []).filter((issue) => allowed.has(issue.ruleId));
  result.truncated = false;
  return result;
}

async function runAudit(token, options = {}) {
  ensureAuditAllowed();
  const folders = localWorkspaceFolders();
  const scopeEntries = scopeToPatterns(options.path, folders.map((folder) => folder.name));
  const scopeRejected = Boolean(options.path) && !scopeEntries.length;
  const uris = [];
  const seenUris = new Set();
  let discoveryCapped = false;
  if (!scopeRejected) {
    for (const entry of scopeEntries) {
      if (token?.isCancellationRequested) break;
      const remaining = MAX_FILES + 1 - uris.length;
      if (remaining <= 0) {
        discoveryCapped = true;
        break;
      }
      const folder = folders[entry.folderIndex];
      if (!folder) continue;
      const found = await vscode.workspace.findFiles(new vscode.RelativePattern(folder.uri, entry.glob), EXCLUDE, remaining, token);
      for (const uri of found) {
        if (uri.scheme !== 'file' || seenUris.has(uri.toString())) continue;
        seenUris.add(uri.toString());
        uris.push(uri);
      }
      if (uris.length > MAX_FILES) {
        discoveryCapped = true;
        break;
      }
    }
  }
  const multiRoot = folders.length > 1;
  const ignoreMatchersByFolder = new Map();
  let rejectedIgnorePatterns = 0;
  for (const folder of folders) {
    const parsed = await loadIgnoreMatchers(folder);
    ignoreMatchersByFolder.set(folder.index, parsed);
    rejectedIgnorePatterns += parsed.rejectedCount;
  }

  const folderByUri = new Map();
  for (const uri of uris) {
    if (uri.scheme !== 'file') continue;
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (folder && folder.uri.scheme === 'file') folderByUri.set(uri.toString(), { uri, folder });
  }

  const allLocal = [...folderByUri.values()];
  const scannable = allLocal.filter(({ uri, folder }) => {
    const relativePath = relativePathFor(uri, folder);
    return !isIgnoredByMatchers(relativePath, ignoreMatchersByFolder.get(folder.index)?.matchers ?? []);
  });
  const supported = scannable.filter(({ uri, folder }) => isSupportedTextFile(relativePathFor(uri, folder)));
  const envFiles = scannable
    .map(({ uri, folder }) => relativePathFor(uri, folder))
    .filter((relativePath) => /^\.env(?:$|\.)/i.test(path.posix.basename(relativePath)) && !/^\.env\.(?:example|sample|template)$/i.test(path.posix.basename(relativePath)));
  const inventoryPaths = allLocal.map(({ uri, folder }) => workspacePath(uri, folder, multiRoot));
  const sources = [];
  const notices = [];
  let totalBytes = 0;
  let processedFiles = 0;
  let oversizedFiles = 0;
  let skippedByRule = 0;
  let unreadableFiles = 0;
  const visibleInventory = inventoryPaths;

  let exhausted = true;
  for (let index = 0; index < supported.length; index += 1) {
    const item = supported[index];
    if (token?.isCancellationRequested || processedFiles >= MAX_FILES) {
      exhausted = false;
      break;
    }
    const relativePath = relativePathFor(item.uri, item.folder);
    if (isLockFile(relativePath) || isMinifiedFile(relativePath)) {
      skippedByRule += 1;
      continue;
    }
    try {
      const stat = await vscode.workspace.fs.stat(item.uri);
      if ((stat.type & vscode.FileType.File) === 0 || (stat.type & vscode.FileType.SymbolicLink) !== 0) continue;
      if (stat.size > MAX_FILE_BYTES || totalBytes + stat.size > MAX_TOTAL_BYTES) {
        oversizedFiles += 1;
        continue;
      }
      const bytes = await vscode.workspace.fs.readFile(item.uri);
      if (hasBinaryHeader(bytes)) {
        skippedByRule += 1;
        continue;
      }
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
  const findingsTruncated = result.truncated;
  applyRuleFilter(result, options.ruleIds);
  result.skippedFiles.push(...envFiles.map((relativePath) => `workspace/${relativePath}`));
  const scanPartial = discoveryCapped || !exhausted || Boolean(token?.isCancellationRequested);
  const scanComplete = !findingsTruncated && !scanPartial && !scopeRejected;
  if (scopeRejected) notices.push('The requested scan path was rejected; no files were scanned.');
  if (uris.length > MAX_FILES || discoveryCapped) notices.push(`Workspace inventory capped at ${MAX_FILES} files; some checks may be incomplete.`);
  if (oversizedFiles) notices.push(`${oversizedFiles} file(s) exceeded the per-file or total scan size limit.`);
  if (skippedByRule) notices.push(`${skippedByRule} file(s) skipped as lock files, minified bundles, or binaries.`);
  if (unreadableFiles) notices.push(`${unreadableFiles} file(s) were unreadable or not valid UTF-8 and were skipped.`);
  if (rejectedIgnorePatterns) notices.push(`${rejectedIgnorePatterns} .auditfastignore pattern(s) rejected as unsafe or overlong.`);
  if (token?.isCancellationRequested) notices.push('Scan cancelled; these results are partial.');
  if (scanPartial || findingsTruncated) notices.push('Scan ended early or hit the finding limit; results are partial and are not cached as complete.');
  result.notices = notices;
  return { result, sources, scanComplete };
}

function uriForWorkspacePath(file) {
  const folders = localWorkspaceFolders();
  if (folders.length === 1) return vscode.Uri.joinPath(folders[0].uri, file);
  const separator = file.indexOf('/');
  if (separator === -1) return undefined;
  const folderIndex = Number(file.slice(0, separator));
  const folder = folders.find((entry) => entry.index === folderIndex);
  if (!folder) return undefined;
  return vscode.Uri.joinPath(folder.uri, file.slice(separator + 1));
}

function publishDiagnostics(result) {
  if (!isProMode() || !diagnostics) return;
  diagnostics.clear();
  const byFile = new Map();
  for (const issue of result.issues ?? []) {
    const list = byFile.get(issue.file) ?? [];
    list.push(issue);
    byFile.set(issue.file, list);
  }
  for (const [file, issues] of byFile) {
    const uri = uriForWorkspacePath(file);
    if (!uri) continue;
    diagnostics.set(uri, issues.map((issue) => {
      const built = buildDiagnostic(issue);
      const range = new vscode.Range(built.range.startLine, built.range.startCharacter, built.range.endLine, built.range.endCharacter);
      return new vscode.Diagnostic(range, sanitizeModelText(built.message), built.severity === 'error' ? vscode.DiagnosticSeverity.Error : built.severity === 'warning' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information);
    }));
  }
}

function presentResult(result) {
  lastReportText = formatReport(result);
  output.clear();
  output.appendLine(lastReportText);
  output.show(true);
  statusBar?.update(countBySeverityLetter(result.issues ?? []));
  publishDiagnostics(result);
  vscode.window.showInformationMessage(`Audit Fast: ${result.filesScanned} file(s), ${result.issues.length} finding(s).`);
}

function updateFileCache(sources, issues, complete) {
  try {
    const context = extensionContext;
    if (!context) return;
    let cache = readFileCache(context.workspaceState);
    const findingsByFile = new Map();
    for (const issue of issues ?? []) {
      const list = findingsByFile.get(issue.file) ?? [];
      list.push({ ruleId: issue.ruleId, severity: issue.severity, line: issue.line, path: issue.file, message: issue.message ?? '' });
      findingsByFile.set(issue.file, list);
    }
    for (const source of sources ?? []) {
      cache = recordFileFindings(cache, source.relativePath, {
        contentHash: hashText(source.text),
        rulesVersion: RULES_VERSION,
        complete: complete === true,
        findings: findingsByFile.get(source.relativePath) ?? []
      });
    }
    context.workspaceState.update(FILE_CACHE_KEY, cache);
  } catch {
    // Cache is best-effort; never block an audit on it.
  }
}

async function runCommand() {
  try {
    const { result, sources, scanComplete } = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Audit Fast: scanning local workspace', cancellable: true },
      async (_progress, token) => runAudit(token)
    );
    updateFileCache(sources, result.issues, scanComplete);
    presentResult(result);
  } catch (error) {
    vscode.window.showWarningMessage(error instanceof Error ? error.message : 'Audit Fast could not scan this workspace.');
  }
}

async function auditDocument({ selection = false, ruleIds } = {}) {
  ensureAuditAllowed();
  const editor = vscode.window.activeTextEditor;
  if (!editor) throw new Error('No active text editor.');
  const document = editor.document;
  if (document.uri.scheme !== 'file') throw new Error('The active document is not a local file.');
  const folder = vscode.workspace.getWorkspaceFolder(document.uri);
  if (!folder || folder.uri.scheme !== 'file') throw new Error('The active document is outside the workspace.');
  const relativePath = relativePathFor(document.uri, folder);
  if (!isSupportedTextFile(relativePath)) throw new Error(`Audit Fast does not support ${path.posix.basename(relativePath)}.`);
  const multiRoot = localWorkspaceFolders().length > 1;
  const cacheKey = workspacePath(document.uri, folder, multiRoot);
  const text = selection ? document.getText(editor.selection) : document.getText();
  if (!text.trim()) throw new Error(selection ? 'The selection is empty.' : 'The active file is empty.');

  if (!selection && !ruleIds) {
    const contentHash = hashText(text);
    const cachedFindings = getCachedFindings(readFileCache(extensionContext?.workspaceState), cacheKey, contentHash, RULES_VERSION);
    if (cachedFindings) {
      const issues = cachedFindings.map((finding) => ({
        ruleId: finding.ruleId,
        severity: finding.severity,
        file: finding.path ?? cacheKey,
        line: finding.line,
        message: finding.message ?? ''
      }));
      const result = { filesScanned: 1, skippedFiles: [], issues, truncated: false, notices: ['File unchanged since last audit; cached findings are complete.'] };
      presentResult(result);
      return result;
    }
  }

  const inventoryPaths = await workspaceInventoryPaths(undefined);
  const result = analyzeFiles([{ relativePath: cacheKey, text }], inventoryPaths);
  applyRuleFilter(result, ruleIds);
  if (selection) offsetIssueLines(result.issues, editor.selection.start.line);
  if (!selection && !ruleIds) updateFileCache([{ relativePath: cacheKey, text }], result.issues, !result.truncated);
  presentResult(result);
  return result;
}

async function runDocumentCommand(options) {
  try {
    await auditDocument(options);
  } catch (error) {
    vscode.window.showWarningMessage(error instanceof Error ? error.message : 'Audit Fast could not audit this file.');
  }
}

function showLastReport() {
  if (!lastReportText) {
    vscode.window.showInformationMessage('Audit Fast: no audit has run yet in this session.');
    return;
  }
  output.clear();
  output.appendLine(lastReportText);
  output.show(true);
}

async function exportRulesMarkdown() {
  const folder = localWorkspaceFolders()[0];
  if (!folder) throw new Error('Open a local workspace folder first.');
  const target = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.joinPath(folder.uri, 'audit-fast-rules.md'),
    filters: { Markdown: ['md'] },
    saveLabel: 'Export Rules'
  });
  if (!target) return;
  const write = await writeInsideRoot(folder.uri.fsPath, target.fsPath, new TextEncoder().encode(formatRulesMarkdown()), { overwrite: true });
  if (!write.ok) {
    vscode.window.showWarningMessage(`Audit Fast: export refused (${write.reason}).`);
    return;
  }
  vscode.window.showInformationMessage(`Audit Fast: rules exported to ${write.path}.`);
}

async function showRules() {
  const items = [
    { label: '$(export) Export rules to Markdown…', export: true },
    ...AUDIT_RULES.map((rule) => ({ label: `${rule.id}`, description: rule.severity, detail: rule.description, rule }))
  ];
  const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Audit Fast rules' });
  if (!pick) return;
  if (pick.export) {
    await exportRulesMarkdown();
    return;
  }
  vscode.window.showInformationMessage(`${pick.rule.id} [${pick.rule.severity}]: ${pick.rule.description}`);
}

async function exportAgentFiles() {
  ensureAuditAllowed();
  const folder = localWorkspaceFolders()[0];
  const pick = await vscode.window.showQuickPick(AGENT_FILE_KINDS, { placeHolder: 'Export which agent file?' });
  if (!pick) return;
  const resolved = resolveInsideRoot(folder.uri.fsPath, pick.fileName);
  if (!resolved) {
    vscode.window.showWarningMessage('Audit Fast: refusing to write outside the workspace root.');
    return;
  }
  const targetUri = vscode.Uri.file(resolved);
  let targetExists = false;
  try {
    await vscode.workspace.fs.stat(targetUri);
    targetExists = true;
    const overwrite = await vscode.window.showWarningMessage(
      `${pick.label} already exists. Overwrite it?`,
      { modal: true },
      'Overwrite'
    );
    if (overwrite !== 'Overwrite') return;
  } catch {
    // File does not exist yet; safe to create.
  }
  const confirmed = await vscode.window.showInformationMessage(
    `Write ${pick.label} inside the workspace root?`,
    { modal: true },
    'Write File'
  );
  if (confirmed !== 'Write File') return;
  const write = await writeInsideRoot(folder.uri.fsPath, pick.fileName, new TextEncoder().encode(buildAgentFileContent(pick.id)), { overwrite: targetExists });
  if (!write.ok) {
    vscode.window.showWarningMessage(`Audit Fast: export refused (${write.reason}).`);
    return;
  }
  vscode.window.showInformationMessage(`Audit Fast: wrote ${pick.label}.`);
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

  async invoke(options, token) {
    try {
      const { mode, path: scanPath, maxFindings } = parseToolInput(options?.input);
      const { result, sources, scanComplete } = await runAudit(token, { path: scanPath });
      updateFileCache(sources, result.issues, scanComplete);
      return new vscode.LanguageModelToolResult([
        new vscode.LanguageModelTextPart(formatToolReceipt(result, { mode, maxFindings }))
      ]);
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : 'Audit Fast could not scan this workspace.');
    }
  }
}

export function activate(context) {
  extensionContext = context;
  diagnostics = vscode.languages.createDiagnosticCollection('audit-fast');
  statusBar = createAuditStatusBar();
  context.subscriptions.push(output, diagnostics, { dispose: () => statusBar.dispose() });
  if (isProMode()) statusBar.setVisible(true);

  const onSave = (document) => {
    if (!vscode.window.activeTextEditor || document !== vscode.window.activeTextEditor.document) return;
    clearTimeout(saveDebounce);
    saveDebounce = setTimeout(() => {
      auditDocument({}).catch((error) => {
        vscode.window.showWarningMessage(error instanceof Error ? error.message : 'Audit Fast could not audit this file.');
      });
    }, 1500);
  };
  let saveListener;
  const refreshSaveListener = () => {
    saveListener?.dispose();
    saveListener = vscode.workspace.getConfiguration('auditFast').get('scanOnSave')
      ? vscode.workspace.onDidSaveTextDocument(onSave)
      : undefined;
  };
  refreshSaveListener();
  context.subscriptions.push({ dispose: () => saveListener?.dispose() });

  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration('auditFast.scanOnSave')) refreshSaveListener();
    if (!event.affectsConfiguration('auditFast.proMode')) return;
    if (isProMode()) {
      statusBar.setVisible(true);
    } else {
      diagnostics.clear();
      statusBar.setVisible(false);
    }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('auditFast.runWorkspaceAudit', runCommand));
  context.subscriptions.push(vscode.commands.registerCommand('auditFast.auditActiveFile', () => runDocumentCommand({})));
  context.subscriptions.push(vscode.commands.registerCommand('auditFast.auditSelection', () => runDocumentCommand({ selection: true })));
  context.subscriptions.push(vscode.commands.registerCommand('auditFast.scanExposures', () => runDocumentCommand({ ruleIds: EXPOSURE_RULES })));
  context.subscriptions.push(vscode.commands.registerCommand('auditFast.checkSyntax', () => runDocumentCommand({ ruleIds: SYNTAX_RULES })));
  context.subscriptions.push(vscode.commands.registerCommand('auditFast.checkLinksAndKeys', () => runDocumentCommand({ ruleIds: LINK_KEY_RULES })));
  context.subscriptions.push(vscode.commands.registerCommand('auditFast.showLastReport', showLastReport));
  context.subscriptions.push(vscode.commands.registerCommand('auditFast.showRules', () => showRules().catch((error) => vscode.window.showWarningMessage(error instanceof Error ? error.message : 'Audit Fast failed.'))));
  context.subscriptions.push(vscode.commands.registerCommand('auditFast.exportAgentFiles', () => exportAgentFiles().catch((error) => vscode.window.showWarningMessage(error instanceof Error ? error.message : 'Audit Fast failed.'))));
  context.subscriptions.push(vscode.lm.registerTool(TOOL_NAME, new AuditWorkspaceTool()));
}

export function deactivate() {}
