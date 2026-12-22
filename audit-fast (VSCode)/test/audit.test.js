import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFiles, formatReport, isSupportedTextFile } from '../src/audit.js';

const inventory = ['package.json', 'README.md', 'locale/en.json', 'locale/es.json', 'assets/logo.png'];

test('supports declared text formats and excludes binaries and secret env files', () => {
  assert.equal(isSupportedTextFile('src/main.ts'), true);
  assert.equal(isSupportedTextFile('config/settings.yaml'), true);
  assert.equal(isSupportedTextFile('logo.png'), false);
  assert.equal(isSupportedTextFile('.env'), false);
  assert.equal(isSupportedTextFile('.env.example'), true);
});

test('reports JSONC and YAML syntax errors', () => {
  const result = analyzeFiles([
    { relativePath: 'broken.json', text: '{ "enabled": true,, }' },
    { relativePath: 'broken.yaml', text: 'items:\n  - one\n    invalid: yes\n' }
  ]);
  assert.ok(result.issues.some((issue) => issue.ruleId === 'json-syntax'));
  assert.ok(result.issues.some((issue) => issue.ruleId === 'yaml-syntax'));
});

test('reports missing Markdown links but accepts existing local assets', () => {
  const result = analyzeFiles([
    { relativePath: 'README.md', text: '[present](./assets/logo.png)\n[missing](./docs/absent.md)' }
  ], inventory);
  const missing = result.issues.filter((issue) => issue.ruleId === 'missing-file-reference');
  assert.equal(missing.length, 1);
  assert.match(missing[0].message, /docs\/absent\.md/);
});

test('redacts credentials in missing file references', () => {
  const token = 'ghp_abcdefghijklmnopqrstuvwxyz123456';
  const result = analyzeFiles([
    { relativePath: 'README.md', text: `[a](./docs/guide.md?token=${token})\n[b](./docs/${token}.md)\n[c](./docs/api_key=supersecretvalue123/x.md)\n[d](./docs/page.md#access_token=abcdefghijklmnop)` }
  ], inventory);
  const missing = result.issues.filter((issue) => issue.ruleId === 'missing-file-reference');
  assert.equal(missing.length, 4);
  const report = formatReport(result);
  assert.doesNotMatch(report, /ghp_abcdefghijklmnopqrstuvwxyz123456|supersecretvalue123|abcdefghijklmnop/);
  assert.match(missing[0].message, /docs\/guide\.md\.$/);
});

test('accepts links to existing directories and reports missing ones', () => {
  const result = analyzeFiles([
    { relativePath: 'README.md', text: '[pkg](./audit-fast%20%28Antigravity%20CLI%29/)\n[assets](./README/assets/)\n[nested](<./audit-fast (Antigravity CLI)/src>)\n[gone](./audit-fast%20%28Missing%29/)' }
  ], ['README.md', 'audit-fast (Antigravity CLI)/src/index.js', 'README/assets/logo.png']);
  const missing = result.issues.filter((issue) => issue.ruleId === 'missing-file-reference');
  assert.equal(missing.length, 1);
  assert.match(missing[0].message, /audit-fast \(Missing\)\.$/);
});

test('requires directories for slash-terminated links and files for image embeds', () => {
  const result = analyzeFiles([
    { relativePath: 'README.md', text: '[file-as-dir](./assets/logo.png/)\n[dir](./assets/)\n[file](./assets/logo.png)\n![dir-image](./assets)\n![image](./assets/logo.png)\n![dir-slash-image](./assets/)\n\\![escaped-bang](./assets/)\n\\\\![escaped-backslash-image](./assets/)' }
  ], ['assets/logo.png']);
  const missing = result.issues.filter((issue) => issue.ruleId === 'missing-file-reference');
  assert.deepEqual(missing.map((issue) => issue.line), [1, 4, 6, 8]);
});

test('resolves plugin manifest paths from the plugin root folder', () => {
  const manifest = (logo) => JSON.stringify({ logo, interface: { logo } });
  const result = analyzeFiles([
    { relativePath: 'pkg/.codex-plugin/plugin.json', text: manifest('./assets/icon.png') },
    { relativePath: 'pkg/.devin-plugin/plugin.json', text: manifest('assets/icon.png') },
    { relativePath: 'other/.devin-plugin/plugin.json', text: manifest('assets/missing.png') },
    { relativePath: 'pkg/config/settings.json', text: manifest('./assets/icon.png') },
    { relativePath: 'pkg/.devin-plugin/README.md', text: '[sibling](./notes.md)\n[root-namesake](./assets/icon.png)' }
  ], ['pkg/assets/icon.png', 'pkg/.devin-plugin/notes.md']);
  const missing = result.issues.filter((issue) => issue.ruleId === 'missing-file-reference');
  assert.deepEqual([...new Set(missing.map((issue) => issue.file))], ['other/.devin-plugin/plugin.json', 'pkg/config/settings.json', 'pkg/.devin-plugin/README.md']);
  assert.match(missing[0].message, /other\/assets\/missing\.png\.$/);
});

test('skips placeholder user-profile paths but flags real ones', () => {
  const result = analyzeFiles([
    { relativePath: 'docs/rules.md', text: [
      'Avoid `C:\\Users\\<name>\\...`, `/Users/<name>/...`, `/home/<user>/...`.',
      'Use `C:\\Users\\%USERNAME%\\AppData` or `%USERPROFILE%\\.config`.',
      'Real: C:\\Users\\alice\\project',
      'Real: /home/bob/project',
      'Mixed: /home/<user>/x and /Users/carol/y'
    ].join('\n') }
  ], []);
  const userPaths = result.issues.filter((issue) => issue.ruleId === 'local-user-path');
  assert.deepEqual(userPaths.map((issue) => issue.line), [3, 4, 5]);
});

test('matches local reference paths case-insensitively on Windows', () => {
  const assetPath = process.platform === 'win32' ? 'Assets/Logo.png' : 'assets/logo.png';
  const result = analyzeFiles([
    { relativePath: 'README.md', text: '[logo](./assets/logo.png)' }
  ], [assetPath]);
  assert.equal(result.issues.filter((issue) => issue.ruleId === 'missing-file-reference').length, 0);
});

test('compares locale key sets and redacts detected exposure values', () => {
  const result = analyzeFiles([
    { relativePath: 'locale/en.json', text: '{"hello":"Hello","nested":{"ok":true}}' },
    { relativePath: 'locale/es.json', text: '{"hello":"Hola"}' },
    { relativePath: 'src/config.js', text: 'const home = "C:\\Users\\alice\\project";\nconst api_key = "sk_live_123456789012345";' }
  ], inventory);
  assert.ok(result.issues.some((issue) => issue.ruleId === 'locale-keys'));
  assert.ok(result.issues.some((issue) => issue.ruleId === 'local-user-path'));
  assert.ok(result.issues.some((issue) => issue.ruleId === 'possible-secret'));
  assert.doesNotMatch(formatReport(result), /alice|sk_live_123456789012345/);
});

test('compares sibling config keys and detects common token formats without printing them', () => {
  const token = 'ghp_abcdefghijklmnopqrstuvwxyz123456';
  const result = analyzeFiles([
    { relativePath: 'config/dev.json', text: '{"host":"localhost","port":3000}' },
    { relativePath: 'config/prod.json', text: '{"host":"example.test"}' },
    { relativePath: 'src/token.js', text: `const token = "${token}";` }
  ], ['config/dev.json', 'config/prod.json']);
  assert.ok(result.issues.some((issue) => issue.ruleId === 'config-keys'));
  assert.ok(result.issues.some((issue) => issue.ruleId === 'possible-secret'));
  assert.doesNotMatch(formatReport(result), /ghp_abcdefghijklmnopqrstuvwxyz123456/);
});

test('never includes contents of .env files in scanned sources', () => {
  const result = analyzeFiles([
    { relativePath: '.env', text: 'API_KEY=should_never_be_read' },
    { relativePath: 'src/app.js', text: 'console.log("ok")' }
  ]);
  assert.equal(result.filesScanned, 1);
  assert.deepEqual(result.skippedFiles, ['.env']);
  assert.doesNotMatch(formatReport(result), /should_never_be_read/);
});

test('includes partial-scan notices in formatted reports', () => {
  const report = formatReport({ filesScanned: 2, skippedFiles: [], issues: [], notices: ['Inventory limit reached.'] });
  assert.match(report, /Inventory limit reached/);
});
