import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { toDiagnosticSeverity, buildDiagnostic, countBySeverityLetter } from '../src/ui/diagnostics.js';
import { AUDIT_RULES, formatRulesMarkdown } from '../src/ui/rules.js';
import { AGENT_FILE_KINDS, buildAgentFileContent, resolveInsideRoot } from '../src/ui/exportAgents.js';
import { hashText, readFileCache, recordFileResult, recordFileFindings, fileCacheKey, FILE_CACHE_KEY } from '../src/ui/cache.js';
import { RULES_VERSION, offsetIssueLines } from '../src/audit.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('maps H/M/L severities to Error/Warning/Information', () => {
  assert.equal(toDiagnosticSeverity('H'), 'error');
  assert.equal(toDiagnosticSeverity('M'), 'warning');
  assert.equal(toDiagnosticSeverity('L'), 'information');
  assert.equal(toDiagnosticSeverity('error'), 'error');
  assert.equal(toDiagnosticSeverity('warning'), 'warning');
  assert.equal(toDiagnosticSeverity('info'), 'information');
  assert.equal(toDiagnosticSeverity('unknown'), 'information');
});

test('builds diagnostics with 0-based line ranges', () => {
  const diagnostic = buildDiagnostic({ ruleId: 'possible-secret', severity: 'warning', file: 'a.js', line: 3, message: 'redacted' });
  assert.equal(diagnostic.severity, 'warning');
  assert.equal(diagnostic.range.startLine, 2);
  assert.match(diagnostic.message, /possible-secret/);
  assert.doesNotMatch(diagnostic.message, /secret value/i);
});

test('counts findings by severity letter', () => {
  const counts = countBySeverityLetter([
    { severity: 'error' }, { severity: 'warning' }, { severity: 'info' }, { severity: 'warning' }
  ]);
  assert.deepEqual(counts, { H: 1, M: 2, L: 1 });
});

test('resolveInsideRoot rejects escapes and outside absolute paths', () => {
  const rootPath = path.join('C:', 'ws', 'root');
  assert.equal(resolveInsideRoot(rootPath, 'docs/notes.md') !== null, true);
  assert.equal(resolveInsideRoot(rootPath, '../outside.md'), null);
  assert.equal(resolveInsideRoot(rootPath, 'docs/../../outside.md'), null);
  assert.equal(resolveInsideRoot(rootPath, path.resolve('C:', 'elsewhere', 'file.md')), null);
  assert.equal(resolveInsideRoot(rootPath, ''), null);
  assert.equal(resolveInsideRoot(rootPath, '   '), null);
});

test('resolveInsideRoot accepts absolute paths inside the root', () => {
  const rootPath = path.resolve('ws', 'root');
  const inside = path.resolve(rootPath, 'nested', 'file.md');
  assert.equal(resolveInsideRoot(rootPath, inside), inside);
});

test('resolveInsideRoot accepts C:\\ paths inside the root on Windows', { skip: process.platform !== 'win32' }, () => {
  const rootPath = path.join('C:', 'ws', 'root');
  const inside = path.join(rootPath, 'nested', 'file.md');
  assert.equal(resolveInsideRoot(rootPath, inside), inside);
});

test('agent file export templates contain no secret-looking values', () => {
  const secretLike = /(?:api[_-]?key|secret|access[_-]?token|password|passwd|authorization|private[_-]?key)\s*["']?\s*[:=]\s*["']?[A-Za-z0-9._~+/-]{8,}|gh[pousr]_[A-Za-z0-9_]{10,}|sk_live_[A-Za-z0-9]{10,}/i;
  for (const kind of AGENT_FILE_KINDS) {
    const content = buildAgentFileContent(kind.id);
    assert.ok(content.length > 50, `${kind.id} template is too short`);
    assert.doesNotMatch(content, secretLike);
    assert.doesNotMatch(content, /[A-Za-z]:\\Users\\[^\s"'`]+/);
  }
});

test('rules markdown lists every rule without secret-looking values', () => {
  const markdown = formatRulesMarkdown();
  for (const rule of AUDIT_RULES) assert.ok(markdown.includes('`' + rule.id + '`'), `missing ${rule.id}`);
  assert.doesNotMatch(markdown, /gh[pousr]_[A-Za-z0-9_]{10,}/);
});

test('file cache stores hashes and counts, never content', () => {
  const hash = hashText('const x = 1;');
  assert.match(hash, /^[0-9a-f]{64}$/);
  let cache = readFileCache({ get: (key) => (key === FILE_CACHE_KEY ? {} : undefined) });
  cache = recordFileResult(cache, 'src/app.js', hash, 2);
  assert.deepEqual(cache['src/app.js'], { hash, count: 2 });
  assert.equal(JSON.stringify(cache).includes('const x'), false);
});

test('file findings cache round-trips and keys include RULES_VERSION', () => {
  const findings = [{ ruleId: 'possible-secret', severity: 'warning', line: 4, path: 'src/app.js' }];
  const keyV1 = fileCacheKey('src/app.js', 'abc123', RULES_VERSION);
  const keyOtherRules = fileCacheKey('src/app.js', 'abc123', 'different-rules-version');
  assert.notEqual(keyV1, keyOtherRules);
  let cache = {};
  cache = recordFileFindings(cache, keyV1, findings);
  const hit = cache[keyV1];
  assert.deepEqual(hit, findings);
  assert.equal(JSON.stringify(hit).includes('token'), false);
  assert.equal(cache[keyOtherRules], undefined);
});

test('offsetIssueLines shifts selection-relative lines to document lines', () => {
  const issues = [{ ruleId: 'json-syntax', severity: 'error', file: 'a.js', line: 3, message: 'x' }];
  offsetIssueLines(issues, 39);
  assert.equal(issues[0].line, 42);
});

test('every command ID in package.json is registered in extension.js', () => {
  const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const source = readFileSync(path.join(root, 'src', 'extension.js'), 'utf8');
  const commandIds = new Set(manifest.contributes.commands.map((command) => command.command));
  for (const menuItems of Object.values(manifest.contributes.menus ?? {})) {
    for (const item of menuItems) commandIds.add(item.command);
  }
  for (const id of commandIds) {
    assert.ok(source.includes(`registerCommand('${id}'`), `missing registration for ${id}`);
  }
});

test('proMode and scanOnSave settings are declared', () => {
  const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const properties = manifest.contributes.configuration.properties;
  assert.equal(properties['auditFast.proMode'].default, false);
  assert.equal(properties['auditFast.proMode'].type, 'boolean');
  assert.equal(properties['auditFast.scanOnSave'].default, false);
  assert.equal(properties['auditFast.scanOnSave'].type, 'boolean');
});
