import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { toDiagnosticSeverity, buildDiagnostic, countBySeverityLetter } from '../src/ui/diagnostics.js';
import { AUDIT_RULES, formatRulesMarkdown } from '../src/ui/rules.js';
import { AGENT_FILE_KINDS, buildAgentFileContent, resolveInsideRoot } from '../src/ui/exportAgents.js';
import { hashText, readFileCache, getCachedFindings, recordFileFindings, MAX_CACHE_ENTRIES, FILE_CACHE_KEY } from '../src/ui/cache.js';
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

test('file cache stores hashes and findings, never content', () => {
  const hash = hashText('const x = 1;');
  assert.match(hash, /^[0-9a-f]{64}$/);
  let cache = readFileCache({ get: (key) => (key === FILE_CACHE_KEY ? {} : undefined) });
  cache = recordFileFindings(cache, 'src/app.js', {
    contentHash: hash,
    rulesVersion: RULES_VERSION,
    complete: true,
    findings: [{ ruleId: 'possible-secret', severity: 'warning', line: 2, path: 'src/app.js', message: 'redacted' }]
  });
  assert.equal(JSON.stringify(cache).includes('const x'), false);
  assert.equal(getCachedFindings(cache, 'src/app.js', hash, RULES_VERSION).length, 1);
});

test('cache hit returns the same redacted findings, including both links on one line', () => {
  const findings = [
    { ruleId: 'missing-file-reference', severity: 'warning', line: 7, path: 'a.md', message: 'missing: docs/one.md -> ~/***' },
    { ruleId: 'missing-file-reference', severity: 'warning', line: 7, path: 'a.md', message: 'missing: docs/two.md -> ~/***' }
  ];
  let cache = {};
  cache = recordFileFindings(cache, 'a.md', { contentHash: 'h1', rulesVersion: RULES_VERSION, complete: true, findings });
  const hit = getCachedFindings(cache, 'a.md', 'h1', RULES_VERSION);
  assert.deepEqual(hit, findings);
  assert.equal(hit.length, 2);
  assert.ok(hit.every((finding) => finding.message.includes('***')));
});

test('incomplete cache entries are never served as hits', () => {
  let cache = {};
  cache = recordFileFindings(cache, 'a.js', { contentHash: 'h', rulesVersion: RULES_VERSION, complete: false, findings: [{ ruleId: 'x' }] });
  assert.equal(getCachedFindings(cache, 'a.js', 'h', RULES_VERSION), undefined);
  cache = recordFileFindings(cache, 'b.js', { contentHash: 'h', rulesVersion: RULES_VERSION, complete: true, findings: [] });
  assert.equal(getCachedFindings(cache, 'b.js', 'other-hash', RULES_VERSION), undefined);
  assert.equal(getCachedFindings(cache, 'b.js', 'h', 'old-rules-version'), undefined);
});

test('cache evicts the oldest entry beyond the entry cap', () => {
  let cache = {};
  for (let index = 0; index < MAX_CACHE_ENTRIES + 1; index += 1) {
    cache = recordFileFindings(cache, `dir/file-${index}.js`, { contentHash: `h${index}`, rulesVersion: RULES_VERSION, complete: true, findings: [] });
  }
  assert.equal(Object.keys(cache).length, MAX_CACHE_ENTRIES);
  assert.equal(cache['dir/file-0.js'], undefined);
  assert.ok(cache[`dir/file-${MAX_CACHE_ENTRIES}.js`]);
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
