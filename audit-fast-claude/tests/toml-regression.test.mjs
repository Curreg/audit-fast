import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const scan = (dir) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'scan.mjs'), '--root', dir, '--mode', 'all'], { encoding: 'utf8' });
const withTmp = (files, fn) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'af-toml-'));
  try {
    for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body);
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

test('TOML: real duplicate key is reported', () => {
  withTmp({ 'a.toml': 'a = 1\na = 2\n' }, (dir) => {
    const res = scan(dir);
    assert.equal(res.stderr, '', res.stderr);
    assert.match(res.stdout, /toml-duplicate-key|Duplicate TOML key/);
  });
});

test('TOML: array-of-tables, subtables and multiline strings are not flagged', () => {
  const body = ['[[products]]', 'name = "Hammer"', '[products.details]', 'sku = 1',
    '[[products]]', 'name = "Nail"', '[products.details]', 'sku = 2',
    'note = """', '[not-a-header', 'sku = 3', '"""', "raw = '''", 'sku = 4', "'''",
    '[server]', 'ok = true'].join('\n');
  withTmp({ 'b.toml': body }, (dir) => {
    const res = scan(dir);
    assert.equal(res.stderr, '', res.stderr);
    assert.match(res.stdout, /\[audit-fast\] scope=/);
    assert.doesNotMatch(res.stdout, /toml-/);
  });
});

test('AV: run without --confirm stays dry-run', () => {
  withTmp({ 'sample.txt': 'ok' }, (dir) => {
    const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'os-av-scan.mjs'), '--target', path.join(dir, 'sample.txt'), '--engine', 'clamav'], { encoding: 'utf8' });
    assert.equal(res.status, 0);
    assert.match(res.stdout, /dry-run/);
  });
});