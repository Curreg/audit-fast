import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCAN = path.resolve(__dirname, '..', 'scripts', 'scan.mjs');

function makeFixture() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'af-scan-test-'));
}

function runScan(args) {
  return spawnSync(process.execPath, [SCAN, ...args], { encoding: 'utf8' });
}

test('detects broken JSON, heuristic YAML/TOML issues, and receipt', () => {
  const dir = makeFixture();
  try {
    fs.writeFileSync(path.join(dir, 'ok.json'), '{"a":1}');
    fs.writeFileSync(path.join(dir, 'bad.json'), '{ "a": }');
    fs.writeFileSync(path.join(dir, 'bad.yml'), '\tkey: value\n');
    fs.writeFileSync(path.join(dir, 'bad.toml'), '[section\n');
    const r = runScan(['--root', dir, '--mode', 'syntax']);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /json-syntax/);
    assert.match(r.stdout, /yaml-heuristic/);
    assert.match(r.stdout, /toml-header-syntax/);
    assert.match(r.stdout, /\[audit-fast\] scope=/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('detects broken Markdown link and sibling locale key parity', () => {
  const dir = makeFixture();
  try {
    fs.mkdirSync(path.join(dir, 'locale'));
    fs.writeFileSync(path.join(dir, 'README.md'), '[missing](./nope.md)\n');
    fs.writeFileSync(path.join(dir, 'locale', 'en.json'), '{"a":1,"b":2}');
    fs.writeFileSync(path.join(dir, 'locale', 'id.json'), '{"a":1}');
    const r = runScan(['--root', dir, '--mode', 'links-and-keys']);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /missing-file-reference/);
    assert.match(r.stdout, /key-parity/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('skips .env and .pem without reading; scans .npmrc and .log with full redaction', () => {
  const dir = makeFixture();
  try {
    const fakeTok = ['ghp', '_', 'abcdefghijklmnopqrstuvwxyz123456'].join('');
    fs.writeFileSync(path.join(dir, '.env'), `API_KEY=${fakeTok}`);
    fs.writeFileSync(path.join(dir, 'priv.pem'), 'SECRET_PEM_BODY');
    fs.writeFileSync(path.join(dir, '.npmrc'), `//registry.npmjs.org/:_authToken=${fakeTok}`);
    fs.writeFileSync(path.join(dir, 'app.log'), 'path C:\\Users\\alice\\demo\n');
    const r = runScan(['--root', dir, '--mode', 'exposures']);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /<redacted>/);
    assert.match(r.stdout, /local-user-path/);
    assert.doesNotMatch(r.stdout, new RegExp(fakeTok));
    assert.doesNotMatch(r.stdout, /alice|SECRET_PEM_BODY/);
    assert.match(r.stdout, /Skipped 2 sensitive file/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('rejects path traversal outside root', () => {
  const dir = makeFixture();
  try {
    const r = runScan(['--root', dir, '--path', '../outside']);
    assert.equal(r.status, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('handles long lines (>4096 chars), untrusted framing, and .auditfastignore', () => {
  const dir = makeFixture();
  try {
    fs.writeFileSync(path.join(dir, '.auditfastignore'), 'ignored.txt\n');
    fs.writeFileSync(path.join(dir, 'ignored.txt'), 'C:\\Users\\bob\\secret');
    fs.writeFileSync(path.join(dir, 'long.txt'), 'a'.repeat(5000));
    const r = runScan(['--root', dir, '--mode', 'exposures']);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /untrusted data/);
    assert.match(r.stdout, /longer than 4096 chars/);
    assert.doesNotMatch(r.stdout, /bob/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
