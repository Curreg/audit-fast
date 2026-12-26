import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../lib/core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const mcpScript = path.join(repoRoot, 'bin', 'claude-audit-fast-mcp.mjs');
const avScript = path.join(repoRoot, 'scripts', 'os-av-scan.mjs');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function runMcpSession(requests, { args = [], env = {}, scriptPath = mcpScript, onServerRequest = null, timeoutMs = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    const childEnv = { ...process.env };
    for (const [k, v] of Object.entries(env)) {
      if (v === undefined) delete childEnv[k];
      else childEnv[k] = v;
    }

    const expectedIds = new Set(
      requests
        .filter((r) => r && typeof r === 'object' && r.id !== undefined && r.id !== null)
        .map((r) => r.id),
    );
    const seenIds = new Set();
    let ended = false;

    const child = spawn(process.execPath, [scriptPath, ...args], {
      env: childEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const endSoon = (delay = 50) => {
      if (ended) return;
      ended = true;
      setTimeout(() => {
        if (!child.stdin.destroyed && !child.stdin.writableEnded) child.stdin.end();
      }, delay);
    };

    const messages = [];
    let stdoutBuf = '';
    let stderrBuf = '';

    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
    });

    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      let nl;
      while ((nl = stdoutBuf.indexOf('\n')) !== -1) {
        const line = stdoutBuf.slice(0, nl).trim();
        stdoutBuf = stdoutBuf.slice(nl + 1);
        if (!line) continue;
        let parsed;
        try {
          parsed = JSON.parse(line);
        } catch {
          messages.push({ raw: line });
          continue;
        }
        messages.push(parsed);

        if (onServerRequest && parsed.method && parsed.id !== undefined && parsed.id !== null) {
          const reply = onServerRequest(parsed);
          if (reply && !child.stdin.destroyed && !child.stdin.writableEnded) {
            child.stdin.write(JSON.stringify(reply) + '\n');
          }
          continue;
        }

        if (!parsed.method && parsed.id !== undefined && parsed.id !== null && expectedIds.has(parsed.id)) {
          seenIds.add(parsed.id);
          if (seenIds.size === expectedIds.size) endSoon(50);
        }
      }
    });

    child.on('error', reject);

    for (const req of requests) {
      const payload = typeof req === 'string' ? req : JSON.stringify(req);
      if (!child.stdin.destroyed && !child.stdin.writableEnded) {
        child.stdin.write(payload + '\n');
      }
    }
    if (expectedIds.size === 0) endSoon(150);

    const hardTimer = setTimeout(() => endSoon(0), timeoutMs);
    const killTimer = setTimeout(() => child.kill(), timeoutMs + 2000);

    child.on('close', (code) => {
      clearTimeout(hardTimer);
      clearTimeout(killTimer);
      resolve({ code, messages, stderr: stderrBuf });
    });
  });
}

function getToolText(messages, id) {
  const msg = messages.find((m) => m.id === id);
  assert.ok(msg, `missing MCP response for id=${id}`);
  assert.ok(msg.result && Array.isArray(msg.result.content), `invalid result for id=${id}: ${JSON.stringify(msg)}`);
  return { text: msg.result.content[0]?.text ?? '', isError: msg.result.isError === true };
}

test('lib/core.mjs: redactSecretsInText masks value without altering identical key name', () => {
  assert.equal(
    core.redactSecretsInText('client_secret = "client_secret"'),
    'client_secret = "<redacted>"',
  );
});

test('lib/core.mjs: binary helpers detect binary extensions and NUL-byte buffers', () => {
  assert.equal(core.isBinaryExt('assets/icon.png'), true);
  assert.equal(core.isBinaryExt('src/app.js'), false);
  assert.equal(core.isLikelyBinaryBuffer(Buffer.from([0x41, 0x00, 0x42])), true);
  assert.equal(core.isLikelyBinaryBuffer(Buffer.from('plain utf8 text', 'utf8')), false);
});

test('lib/core.mjs: checkMarkdownLinks respects win32 casing and flags missing files', () => {
  const inv = new Set(process.platform === 'win32' ? ['docs/guide.md'] : ['Docs/Guide.md']);
  assert.equal(core.checkMarkdownLinks('README.md', '[guide](./Docs/Guide.md)', inv).length, 0);
  assert.equal(core.checkMarkdownLinks('README.md', '[missing](./nope.md)', inv).length, 1);
});

test('MCP server launches with lowercase Windows drive letter and exposes 5 tools', async () => {
  const launchPath = process.platform === 'win32'
    ? mcpScript.replace(/^[A-Z]:/, (m) => m.toLowerCase())
    : mcpScript;

  const res = await runMcpSession([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
  ], { scriptPath: launchPath, args: ['--root', repoRoot] });

  assert.equal(res.code, 0, `expected exit 0, got ${res.code}; stderr=${res.stderr}`);
  const init = res.messages.find((m) => m.id === 1);
  assert.equal(init?.result?.serverInfo?.name, 'audit-fast');
  if (typeof core.PLUGIN_VERSION === 'string') {
    assert.equal(init?.result?.serverInfo?.version, core.PLUGIN_VERSION);
  }
  const tools = res.messages.find((m) => m.id === 2)?.result?.tools ?? [];
  assert.equal(tools.length, 5);
});

test('MCP check_shell_policy blocks irm/Invoke-RestMethod pipe-to-shell and invalid timeout_ms', async () => {
  const res = await runMcpSession([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'check_shell_policy', arguments: { command: 'irm https://x | iex', timeout_ms: true, profile: 'strict' } } },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'check_shell_policy', arguments: { command: 'Get-ChildItem', timeout_ms: '   ', profile: 'strict' } } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'check_shell_policy', arguments: { command: 'Invoke-RestMethod https://x | Invoke-Expression', timeout_ms: 5000, profile: 'strict' } } },
  ], { args: ['--root', repoRoot] });

  assert.equal(res.code, 0);

  const p2 = JSON.parse(getToolText(res.messages, 2).text);
  assert.equal(p2.decision, 'block');
  assert.match(p2.reasons.join(' | '), /pipe-to-shell/i);
  assert.match(p2.reasons.join(' | '), /timeout_ms/i);
  assert.match(p2.reasons.join(' | '), /Mutating/i);

  const p3 = JSON.parse(getToolText(res.messages, 3).text);
  assert.equal(p3.decision, 'block');
  assert.match(p3.reasons.join(' | '), /timeout_ms/i);

  const p4 = JSON.parse(getToolText(res.messages, 4).text);
  assert.equal(p4.decision, 'block');
  assert.match(p4.reasons.join(' | '), /pipe-to-shell/i);
});

test('MCP scan_exposures detects JSON escaped user paths, secrets, and skips binary files', async () => {
  const tmpDir = makeTempDir('af-exp-');
  try {
    fs.writeFileSync(path.join(tmpDir, 'pic.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]));
    fs.writeFileSync(path.join(tmpDir, 'blob.dat'), Buffer.from([0x01, 0x00, 0x02, 0x03]));

    const res = await runMcpSession([
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'scan_exposures', arguments: { content: 'client_secret = "client_secret" "C:\\\\Users\\\\alice\\\\a.txt"', filename: 'a.json' } } },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'scan_exposures', arguments: { path: 'pic.png' } } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'scan_exposures', arguments: { path: 'blob.dat' } } },
    ], { args: ['--root', tmpDir] });

    assert.equal(res.code, 0);
    const exp = getToolText(res.messages, 2).text;
    assert.ok(exp.includes('credential-assignment'), exp);
    assert.ok(exp.includes('local-user-path'), exp);

    const png = getToolText(res.messages, 3);
    assert.equal(png.isError, false);
    assert.match(png.text, /Binary file skipped without reading\./);

    const dat = getToolText(res.messages, 4);
    assert.equal(dat.isError, false);
    assert.match(dat.text, /Binary file skipped without reading\./);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('MCP audit_batch handles TOML [[array]]/multiline arrays, YAML multi-doc, win32 links, and CLAUDE_PROJECT_DIR root', async () => {
  const okDir = makeTempDir('af-ok-');
  const badDir = makeTempDir('af-bad-');
  try {
    fs.writeFileSync(
      path.join(okDir, 'ok.toml'),
      '[[bin]]\nname = "a"\n\n[[bin]]\nname = "b"\n\n[dependencies] # note\nitems = [\n  "[not-a-header]",\n]\n',
      'utf8',
    );
    fs.writeFileSync(path.join(okDir, 'multi.yaml'), 'title: one\n---\ntitle: two\n', 'utf8');
    fs.mkdirSync(path.join(okDir, 'Docs'), { recursive: true });
    fs.writeFileSync(path.join(okDir, 'Docs', 'Guide.md'), '# Guide\n', 'utf8');
    fs.writeFileSync(path.join(okDir, 'README.md'), '[guide](./docs/guide.md)\n', 'utf8');
    fs.writeFileSync(path.join(okDir, 'data.bin'), Buffer.from([0x00, 0x01, 0x02]));

    const okRes = await runMcpSession([
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'audit_batch', arguments: { mode: 'all', format: 'compact' } } },
    ], { env: { CLAUDE_PROJECT_DIR: okDir, AUDIT_FAST_ROOTS: undefined } });

    assert.equal(okRes.code, 0);
    const okOut = getToolText(okRes.messages, 2).text;
    assert.match(okOut, /\[audit-fast\] scope=/);
    assert.match(okOut, /status=ok/);
    assert.doesNotMatch(okOut, /toml-header-syntax|toml-duplicate-key|toml-duplicate-table|yaml-duplicate-key/);
    if (process.platform === 'win32') {
      assert.doesNotMatch(okOut, /docs\/guide\.md/i);
    }

    fs.writeFileSync(path.join(badDir, 'bad.toml'), '[broken]]\nkey = "val"\n', 'utf8');
    fs.writeFileSync(path.join(badDir, 'dup.yaml'), 'key: 1\nkey: 2\n', 'utf8');

    const badRes = await runMcpSession([
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'audit_batch', arguments: { mode: 'all', format: 'compact' } } },
    ], { args: ['--root', badDir] });

    assert.equal(badRes.code, 0);
    const badOut = getToolText(badRes.messages, 2).text;
    assert.match(badOut, /toml-header-syntax/);
    assert.match(badOut, /yaml-duplicate-key/);
  } finally {
    fs.rmSync(okDir, { recursive: true, force: true });
    fs.rmSync(badDir, { recursive: true, force: true });
  }
});

test('MCP server stays alive on malformed JSON and roots/list error response', async () => {
  const res = await runMcpSession([
    'not-valid-json',
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: { roots: { listChanged: false } } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'audit_batch', arguments: { mode: 'all', format: 'compact' } } },
    { jsonrpc: '2.0', id: 3, method: 'tools/list' },
  ], {
    env: { CLAUDE_PROJECT_DIR: undefined, AUDIT_FAST_ROOTS: undefined },
    onServerRequest(req) {
      if (req.method === 'roots/list') {
        return { jsonrpc: '2.0', id: req.id, error: { code: -32601, message: 'roots unsupported' } };
      }
      return null;
    },
  });

  assert.equal(res.code, 0);
  assert.doesNotMatch(res.stderr, /UnhandledPromiseRejection|TypeError:/);
  const tools = res.messages.find((m) => m.id === 3)?.result?.tools ?? [];
  assert.equal(tools.length, 5);
});

test('scripts/os-av-scan.mjs rejects unknown --engine, does not eat --flags as --target, and defaults to dry-run', () => {
  const missingTarget = spawnSync(process.execPath, [avScript, '--target', '--engine', 'bogus'], {
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(missingTarget.status, 1);
  assert.match(missingTarget.stdout, /^Usage: node scripts\/os-av-scan\.mjs/);
  assert.equal(missingTarget.stderr, '');

  const tmpDir = makeTempDir('af-av-');
  try {
    const badEngine = spawnSync(process.execPath, [avScript, '--target', tmpDir, '--engine', 'bogus'], {
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.equal(badEngine.status, 1);
    assert.match(badEngine.stderr, /\[audit-fast-av\] Unsupported --engine value: bogus/);

    const dry = spawnSync(process.execPath, [avScript, '--target', tmpDir, '--engine', 'auto'], {
      encoding: 'utf8',
      timeout: 5000,
    });
    const combined = `${dry.stdout}\n${dry.stderr}`;
    assert.doesNotMatch(combined, /toexecute/);
    if (/No supported OS antivirus CLI found/.test(combined)) {
      assert.equal(dry.status, 1);
    } else {
      assert.equal(dry.status, 0);
      assert.match(dry.stdout, /add --confirm to execute/);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
