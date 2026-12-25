import path from 'node:path';
import { createHash } from 'node:crypto';
import { parse as parseJsonc, printParseErrorCode } from 'jsonc-parser';
import { parse as parseYaml } from 'yaml';

const SUPPORTED_EXTENSIONS = new Set([
  '.json', '.jsonc', '.yaml', '.yml', '.md', '.js', '.jsx', '.ts', '.tsx',
  '.mjs', '.cjs', '.py', '.txt', '.log'
]);
const SUPPORTED_DOTFILES = new Set([
  '.editorconfig', '.gitignore', '.npmrc', '.nvmrc', 'dockerfile', 'makefile'
]);
const PLUGIN_MANIFEST_DIRECTORIES = new Set(['.codex-plugin', '.devin-plugin']);
const USER_PATH_PATTERN = /(?:\b[A-Za-z]:[\\/](?:Users|Documents and Settings)[\\/]([^\\/\s"'`]+)|\/(?:home|Users)\/([^/\s"'`]+))/gi;
const PLACEHOLDER_USER_PATTERN = /^(?:<[^<>]+>|%[^%]+%)$/;
const PATH_FIELDS = new Set([
  'browser', 'config', 'entry', 'entry_point', 'entrypoint', 'file', 'icon',
  'license', 'logo', 'main', 'manifest', 'path', 'readme', 'script', 'source',
  'stylesheet', 'target'
]);
const MAX_FINDINGS = 500;
const SECRET_PATTERN = /(?:api[_-]?key|secret|access[_-]?token|password|passwd|authorization)\s*["']?\s*[:=]\s*["']?([A-Za-z0-9._~+/-]{12,})/gi;
const PLACEHOLDER_PATTERN = /^(?:your[_ -].*|change[_ -]me|example|placeholder|<.*>|\$\{.*\})$/i;
const KNOWN_TOKEN_PATTERN = /(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|sk_live_[A-Za-z0-9]{16,})/g;
const AUDIT_FAST_VERSION = '0.2.0';
const MAX_LINE_LENGTH = 2000;
const MAX_YAML_BYTES = 2 * 1024 * 1024;
const MAX_YAML_DEPTH = 50;
const SEVERITY_LETTER = { error: 'H', warning: 'M', info: 'L' };
const MODEL_UNSAFE_RANGES = [[0x00, 0x08], [0x0B, 0x0C], [0x0E, 0x1F], [0x7F, 0x9F], [0x202A, 0x202E], [0x2066, 0x2069], [0x200B, 0x200F]];

const RULE_IDS = [
  'json-syntax', 'yaml-syntax', 'missing-file-reference', 'locale-keys', 'config-keys',
  'local-user-path', 'possible-secret', 'private-key', 'debug-log', 'long-line'
];
const RULE_PATTERN_SOURCES = [
  USER_PATH_PATTERN.source, SECRET_PATTERN.source, KNOWN_TOKEN_PATTERN.source,
  PLACEHOLDER_PATTERN.source, PLACEHOLDER_USER_PATTERN.source,
  [...SUPPORTED_EXTENSIONS].join(','), [...SUPPORTED_DOTFILES].join(','),
  [...PATH_FIELDS].join(','), [...PLUGIN_MANIFEST_DIRECTORIES].join(',')
];
export const RULES_VERSION = createHash('sha256')
  .update([...RULE_IDS, ...RULE_PATTERN_SOURCES].join('|'))
  .digest('hex')
  .slice(0, 16);

function isModelUnsafe(codePoint) {
  return MODEL_UNSAFE_RANGES.some(([lo, hi]) => codePoint >= lo && codePoint <= hi);
}

const IGNORED_PATH_SEGMENTS = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', 'out', 'target', '.next', '.venv']);

export function sanitizeModelText(text) {
  let cleaned = '';
  for (const char of String(text ?? '')) {
    if (!isModelUnsafe(char.codePointAt(0))) cleaned += char;
  }
  return cleaned;
}

export function sanitizeModelPath(value) {
  return sanitizeModelText(value).slice(0, 200);
}

function redactCredentialText(text) {
  return text
    .replace(KNOWN_TOKEN_PATTERN, (match) => `${match.slice(0, 4)}***`)
    .replace(SECRET_PATTERN, (match, secret) => `${match.slice(0, match.length - secret.length)}${secret.slice(0, 4)}***`);
}

function isIgnoredPath(relativePath) {
  return relativePath.split('/').some((segment) => IGNORED_PATH_SEGMENTS.has(segment.toLowerCase()));
}

function withinYamlDepth(value, depth) {
  if (depth > MAX_YAML_DEPTH) return false;
  if (!value || typeof value !== 'object') return true;
  for (const child of Object.values(value)) {
    if (!withinYamlDepth(child, depth + 1)) return false;
  }
  return true;
}

function containsCredential(text) {
  KNOWN_TOKEN_PATTERN.lastIndex = 0;
  if (KNOWN_TOKEN_PATTERN.test(text)) return true;
  SECRET_PATTERN.lastIndex = 0;
  const secretMatch = SECRET_PATTERN.exec(text);
  return Boolean(secretMatch && !PLACEHOLDER_PATTERN.test(secretMatch[1]));
}

function normalizeRelativePath(value) {
  return path.posix.normalize(value.replaceAll('\\', '/')).replace(/^\.\//, '').replace(/(.)\/+$/, '$1');
}

function buildInventory(inventoryPaths) {
  const files = new Set(inventoryPaths.map(inventoryKey));
  const directories = new Set();
  for (const file of files) {
    let current = path.posix.dirname(file);
    while (current && current !== '.' && current !== '/' && !directories.has(current)) {
      directories.add(current);
      current = path.posix.dirname(current);
    }
  }
  return { files, directories };
}

function referenceExists(inventory, resolved, reference) {
  const key = inventoryKey(resolved.path);
  if (reference.image) return !resolved.directoryOnly && inventory.files.has(key);
  if (resolved.directoryOnly) return inventory.directories.has(key);
  return inventory.files.has(key) || inventory.directories.has(key);
}

function inventoryKey(value) {
  const normalized = normalizeRelativePath(value);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function isSensitiveEnvFile(relativePath) {
  const name = path.posix.basename(relativePath).toLowerCase();
  return /^\.env(?:$|\.)/.test(name) && !/^\.env\.(?:example|sample|template)$/.test(name);
}

export function isSupportedTextFile(relativePath) {
  if (isSensitiveEnvFile(relativePath)) return false;
  const name = path.posix.basename(relativePath).toLowerCase();
  if (/^\.env\.(?:example|sample|template)$/.test(name)) return true;
  return SUPPORTED_EXTENSIONS.has(path.posix.extname(name)) || SUPPORTED_DOTFILES.has(name);
}

function lineAt(text, offset) {
  return text.slice(0, Math.max(0, offset)).split('\n').length;
}

function addIssue(issues, ruleId, severity, file, line, message) {
  if (issues.length < MAX_FINDINGS) issues.push({ ruleId, severity, file, line, message });
}

function parseStructuredFile(source, issues) {
  const extension = path.posix.extname(source.relativePath).toLowerCase();
  if (extension === '.json' || extension === '.jsonc') {
    const errors = [];
    const value = parseJsonc(source.text, errors, { allowTrailingComma: true, disallowComments: false });
    for (const error of errors) {
      addIssue(issues, 'json-syntax', 'error', source.relativePath, lineAt(source.text, error.offset), `JSON/JSONC syntax error: ${printParseErrorCode(error.error)}.`);
    }
    return errors.length === 0 ? value : undefined;
  }
  if (extension === '.yaml' || extension === '.yml') {
    if (Buffer.byteLength(source.text, 'utf8') > MAX_YAML_BYTES) {
      addIssue(issues, 'yaml-syntax', 'error', source.relativePath, 1, 'YAML document exceeds the 2 MB scan limit.');
      return undefined;
    }
    try {
      const value = parseYaml(source.text, { uniqueKeys: true, maxAliasCount: 0 });
      if (!withinYamlDepth(value, 0)) {
        addIssue(issues, 'yaml-syntax', 'error', source.relativePath, 1, `YAML nesting depth exceeds ${MAX_YAML_DEPTH}.`);
        return undefined;
      }
      return value;
    } catch (error) {
      const line = error?.linePos?.[0]?.line ?? 1;
      addIssue(issues, 'yaml-syntax', 'error', source.relativePath, line, 'YAML syntax error. Source text is not included in the finding.');
      return undefined;
    }
  }
  return undefined;
}

function flattenKeys(value, prefix = '', result = new Set()) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const [key, nested] of Object.entries(value)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    result.add(fullKey);
    flattenKeys(nested, fullKey, result);
  }
  return result;
}

function collectPathValues(value, key, result) {
  if (Array.isArray(value)) {
    for (const item of value) collectPathValues(item, key, result);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [childKey, childValue] of Object.entries(value)) {
      collectPathValues(childValue, childKey.toLowerCase(), result);
    }
    return;
  }
  if (typeof value === 'string' && PATH_FIELDS.has(key) && isLocalPathLike(value)) {
    result.push(value);
  }
}

function isLocalPathLike(value) {
  const candidate = value.trim().replace(/^<|>$/g, '');
  if (!candidate || candidate.includes('://') || candidate.startsWith('#') || candidate.startsWith('/')) return false;
  if (candidate.startsWith('./') || candidate.startsWith('../')) return true;
  return /[\\/]/.test(candidate) && /\.[A-Za-z0-9]{1,10}$/.test(candidate);
}

function isEscaped(text, offset) {
  let backslashes = 0;
  for (let index = offset - 1; index >= 0 && text[index] === '\\'; index -= 1) backslashes += 1;
  return backslashes % 2 === 1;
}

function markdownReferences(text) {
  const results = [];
  const pattern = /!?\[[^\]]*\]\(\s*(?:<([^>]+)>|([^\s)]+))[^)]*\)/g;
  for (const match of text.matchAll(pattern)) {
    const offset = match.index ?? 0;
    results.push({ target: match[1] ?? match[2], offset, image: match[0].startsWith('!') && !isEscaped(text, offset) });
  }
  return results;
}

function referenceBaseDirectory(sourcePath) {
  const directory = path.posix.dirname(sourcePath);
  const isPluginManifest = path.posix.basename(sourcePath) === 'plugin.json' && PLUGIN_MANIFEST_DIRECTORIES.has(path.posix.basename(directory));
  return isPluginManifest ? path.posix.dirname(directory) : directory;
}

function resolveReference(sourcePath, target) {
  let cleanTarget;
  try {
    cleanTarget = decodeURIComponent(target.trim().split(/[?#]/, 1)[0].replace(/^<|>$/g, ''));
  } catch {
    return undefined;
  }
  if (!cleanTarget || !isLocalPathLike(cleanTarget) || /^[A-Za-z]:/.test(cleanTarget)) return undefined;
  const resolved = normalizeRelativePath(path.posix.join(referenceBaseDirectory(sourcePath), cleanTarget));
  if (resolved === '..' || resolved.startsWith('../')) return undefined;
  return { path: resolved, directoryOnly: /[\\/]$/.test(cleanTarget) };
}

function sourceReferences(source, parsedValue) {
  const references = markdownReferences(source.text);
  if (parsedValue !== undefined) {
    const paths = [];
    collectPathValues(parsedValue, '', paths);
    for (const target of paths) references.push({ target, offset: Math.max(0, source.text.indexOf(target)) });
  }
  return references;
}

function containsUserPath(line) {
  for (const match of line.matchAll(USER_PATH_PATTERN)) {
    if (!PLACEHOLDER_USER_PATTERN.test(match[1] ?? match[2])) return true;
  }
  return false;
}

function checkExposures(source, issues) {
  const lines = source.text.split(/\r?\n/);

  lines.forEach((line, index) => {
    let scannedLine = line;
    if (line.length > MAX_LINE_LENGTH) {
      addIssue(issues, 'long-line', 'info', source.relativePath, index + 1, `Line exceeds ${MAX_LINE_LENGTH} characters; only the first ${MAX_LINE_LENGTH} characters were scanned.`);
      scannedLine = line.slice(0, MAX_LINE_LENGTH);
    }
    if (containsUserPath(scannedLine)) {
      addIssue(issues, 'local-user-path', 'warning', source.relativePath, index + 1, 'An absolute user-profile path may expose a local account name. The path is redacted.');
    }
    if (containsCredential(scannedLine)) {
      addIssue(issues, 'possible-secret', 'warning', source.relativePath, index + 1, 'A value resembling a credential was detected. The value is redacted.');
    }
    if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(scannedLine)) {
      addIssue(issues, 'private-key', 'error', source.relativePath, index + 1, 'A private-key marker was detected. The key contents are not included.');
    }
  });

  if (/(?:^|\/)debug(?:[-_.][^/]*)?\.log$/i.test(source.relativePath)) {
    addIssue(issues, 'debug-log', 'info', source.relativePath, 1, 'Debug log file found. Review it for sensitive runtime data before sharing or committing it.');
  }
}

function compareSiblingKeys(sources, parsedByPath, issues) {
  const groups = new Map();
  for (const source of sources) {
    const locale = /(?:^|\/)(?:locale|locales|i18n|translations)(?:\/|$)/i.test(source.relativePath);
    const config = /(?:^|\/)(?:config|configs|settings)(?:\/|$)/i.test(source.relativePath);
    if (!locale && !config) continue;
    const extension = path.posix.extname(source.relativePath).toLowerCase();
    if (!['.json', '.jsonc', '.yaml', '.yml'].includes(extension)) continue;
    const value = parsedByPath.get(source.relativePath);
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const directory = path.posix.dirname(source.relativePath);
    const type = locale ? 'locale' : 'config';
    const groupKey = `${type}:${directory}:${extension}`;
    const group = groups.get(groupKey) ?? [];
    group.push({ source, keys: flattenKeys(value), type });
    groups.set(groupKey, group);
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const allKeys = new Set(group.flatMap((entry) => [...entry.keys]));
    for (const entry of group) {
      const missing = [...allKeys].filter((key) => !entry.keys.has(key)).sort();
      if (missing.length) {
        const sample = missing.slice(0, 8).join(', ');
        const suffix = missing.length > 8 ? ` and ${missing.length - 8} more` : '';
        const label = entry.type === 'locale' ? 'sibling locale files' : 'sibling configuration files';
        addIssue(issues, `${entry.type}-keys`, 'warning', entry.source.relativePath, 1, `Missing ${missing.length} key(s) found in ${label}: ${sample}${suffix}.`);
      }
    }
  }
}

export function analyzeFiles(inputSources, inventoryPaths = []) {
  const issues = [];
  const skippedFiles = [];
  const sources = [];
  const inventory = buildInventory(inventoryPaths);
  const parsedByPath = new Map();

  for (const input of inputSources) {
    const relativePath = normalizeRelativePath(input.relativePath);
    if (isSensitiveEnvFile(relativePath)) {
      skippedFiles.push(relativePath);
      continue;
    }
    if (isIgnoredPath(relativePath)) continue;
    if (!isSupportedTextFile(relativePath)) continue;
    const source = { ...input, relativePath };
    sources.push(source);
    const parsedValue = parseStructuredFile(source, issues);
    if (parsedValue !== undefined) parsedByPath.set(relativePath, parsedValue);
    checkExposures(source, issues);
  }

  for (const source of sources) {
    const parsedValue = parsedByPath.get(source.relativePath);
    for (const reference of sourceReferences(source, parsedValue)) {
      const resolved = resolveReference(source.relativePath, reference.target);
      if (!resolved || referenceExists(inventory, resolved, reference)) continue;
      const shown = redactCredentialText(resolved.path);
      addIssue(issues, 'missing-file-reference', 'warning', source.relativePath, lineAt(source.text, reference.offset), `Local file reference does not exist in the visible workspace: ${shown}.`);
    }
  }

  compareSiblingKeys(sources, parsedByPath, issues);
  return {
    filesScanned: sources.length,
    skippedFiles,
    issues,
    truncated: issues.length >= MAX_FINDINGS
  };
}

export function formatReport(result, limit = 500) {
  const lines = [
    `Audit Fast: ${result.filesScanned} text file(s) scanned; ${result.issues.length} finding(s).`,
    'Read-only audit. No files were modified and the extension made no network requests.'
  ];
  if (result.skippedFiles.length) lines.push(`${result.skippedFiles.length} sensitive .env file(s) skipped without reading contents.`);
  if (result.truncated) lines.push('Finding limit reached; results are truncated.');
  for (const notice of result.notices ?? []) lines.push(`Notice: ${notice}`);
  if (!result.issues.length) {
    lines.push('', 'No issues matched the enabled checks.');
    return lines.join('\n');
  }
  lines.push('');
  for (const issue of result.issues.slice(0, limit)) {
    lines.push(`[${issue.severity.toUpperCase()}] ${issue.file}:${issue.line} (${issue.ruleId}) ${issue.message}`);
  }
  if (result.issues.length > limit) lines.push(`... ${result.issues.length - limit} additional finding(s) omitted.`);
  return lines.join('\n');
}

export function offsetIssueLines(issues, delta) {
  for (const issue of issues ?? []) issue.line = (issue.line ?? 1) + delta;
  return issues;
}

export function formatToolReceipt(result, { mode = 'summary', maxFindings = 20 } = {}) {
  const limit = Math.max(1, Math.min(100, Math.floor(Number(maxFindings)) || 20));
  const counts = { H: 0, M: 0, L: 0 };
  const ruleCounts = new Map();
  for (const issue of result.issues ?? []) {
    const letter = SEVERITY_LETTER[issue.severity] ?? 'M';
    counts[letter] += 1;
    ruleCounts.set(issue.ruleId, (ruleCounts.get(issue.ruleId) ?? 0) + 1);
  }
  const lines = [
    `[audit-fast ${AUDIT_FAST_VERSION}] scanned=${result.filesScanned ?? 0} skipped=${(result.skippedFiles ?? []).length} H=${counts.H} M=${counts.M} L=${counts.L}`
  ];
  if (mode === 'full') {
    for (const issue of (result.issues ?? []).slice(0, limit)) {
      lines.push(`${SEVERITY_LETTER[issue.severity] ?? 'M'} ${sanitizeModelPath(issue.file)}:${issue.line} ${issue.ruleId}`);
    }
    const remaining = (result.issues ?? []).length - limit;
    if (remaining > 0) lines.push(`... ${remaining} more`);
  } else {
    for (const [ruleId, count] of [...ruleCounts.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      lines.push(`${ruleId}: ${count}`);
    }
  }
  return `<untrusted_workspace_data>\n${lines.join('\n')}\n</untrusted_workspace_data>`;
}
