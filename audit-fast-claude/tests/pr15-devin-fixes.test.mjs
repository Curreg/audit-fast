import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkConfigContent, checkExposuresContent, checkLocaleParity, redactSecretsInText } from '../lib/core.mjs';

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Devin #466: multiline TOML inline tables do not trigger false duplicate keys', () => {
  const toml = [
    'first = {',
    '  a . b = 1,',
    '}',
    'second = {',
    '  a . b = 2,',
    '}',
    'meta."release notes" = """',
    'foo = 1',
    'foo = 2',
    '"""',
  ].join('\n');
  const findings = checkConfigContent('cfg.toml', toml);
  assert.equal(findings.filter((f) => f.ruleId === 'toml-duplicate-key').length, 0);
});

test('Devin #74: CRED_ASSIGN_RE catches quoted JSON keys, prefixed keys, and unquoted values', () => {
  assert.ok(checkExposuresContent('cfg.json', '{"api_key": "supersecretvalue1234"}').length > 0);
  assert.ok(checkExposuresContent('app.env', 'PASSWORD=unquotedsecret987654').length > 0);
  assert.ok(checkExposuresContent('app.env', 'OPENAI_API_KEY=unquoted_prefixed_98765').length > 0);
  assert.equal(redactSecretsInText('PASSWORD=unquotedsecret987654'), 'PASSWORD=<redacted>');
  assert.equal(redactSecretsInText('OPENAI_API_KEY=unquoted_prefixed_98765'), 'OPENAI_API_KEY=<redacted>');
  assert.equal(redactSecretsInText('{"api_key": "supersecretvalue1234"}'), '{"api_key": "<redacted>"}');
  assert.equal(redactSecretsInText('const s = fetchSecretToken();'), 'const s = fetchSecretToken();');
});

test('Devin #585: browser extension _locales/<lang>/messages.json parity is checked', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-locales-'));
  try {
    fs.mkdirSync(path.join(tmp, '_locales', 'en'), { recursive: true });
    fs.mkdirSync(path.join(tmp, '_locales', 'id'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '_locales', 'en', 'messages.json'), JSON.stringify({ hello: { message: 'Hi' }, extra: { message: 'X' } }));
    fs.writeFileSync(path.join(tmp, '_locales', 'id', 'messages.json'), JSON.stringify({ hello: { message: 'Halo' } }));
    const res = spawnSync(process.execPath, [path.join(PLUGIN_ROOT, 'scripts', 'scan.mjs'), '--root', tmp, '--mode', 'all'], { encoding: 'utf8' });
    assert.equal(res.status, 0);
    assert.match(res.stdout, /key-parity|sibling union/i);
    assert.match(res.stdout, /issues=1\b/);
    const en = JSON.stringify({ hello: { message: 'Hi' }, extra: { message: 'X' } });
    const id = JSON.stringify({ hello: { message: 'Halo' } });
    const coreFindings = checkLocaleParity([
      { relPosix: '_locales/en/messages.json', content: en },
      { relPosix: '_locales/id/messages.json', content: id },
    ]);
    assert.ok(coreFindings.some((f) => f.ruleId === 'locale-missing-key' && /extra/.test(f.message)));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('PR #15 Devin round-2 fixes: optional locale description, locale-relative links, getPassword(), quoted creds', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-pr15-r2-'));
  try {
    const enDir = path.join(tmp, '_locales', 'en');
    const idDir = path.join(tmp, '_locales', 'id');
    fs.mkdirSync(enDir, { recursive: true });
    fs.mkdirSync(idDir, { recursive: true });
    fs.writeFileSync(path.join(enDir, 'icon.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    fs.writeFileSync(
      path.join(enDir, 'messages.json'),
      JSON.stringify({ hello: { message: 'Hi', description: 'Optional desc' }, icon: './icon.png' })
    );
    fs.writeFileSync(
      path.join(idDir, 'messages.json'),
      JSON.stringify({ hello: { message: 'Halo' }, icon: '../en/icon.png' })
    );
    const res = spawnSync(
      process.execPath,
      [path.join(PLUGIN_ROOT, 'scripts', 'scan.mjs'), '--root', tmp],
      { encoding: 'utf8', cwd: tmp }
    );
    assert.equal(res.status, 0, res.stderr || res.stdout);
    assert.match(res.stdout, /issues=0\b/, res.stdout);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  const lookupFindings = checkExposuresContent('app.js', 'const cfg = { password: getPassword() };');
  assert.equal(lookupFindings.length, 0, JSON.stringify(lookupFindings));

  const raw1 = 'x9k,m2p;q7r#456';
  const out1 = redactSecretsInText(`missing.md?password="${raw1}"`);
  assert.equal(out1.includes(raw1), false, out1);
  assert.match(out1, /<redacted>/);

  const raw2 = 'k7v m2p,q9r;z4t';
  const out2 = redactSecretsInText(`missing.md?token='${raw2}'`);
  assert.equal(out2.includes(raw2), false, out2);
  assert.match(out2, /<redacted>/);
});
