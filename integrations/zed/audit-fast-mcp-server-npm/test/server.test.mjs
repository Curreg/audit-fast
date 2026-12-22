import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_BIN = path.resolve(__dirname, '../bin/audit-fast-mcp.mjs');

function createClient() {
  const child = spawn(process.execPath, [SERVER_BIN], {
    stdio: ['pipe', 'pipe', 'pipe']
  });
  const pending = new Map();
  let nextId = 1;

  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const msg = JSON.parse(line);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });

  function request(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve) => {
      pending.set(id, resolve);
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  function notify(method, params = {}) {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  async function close() {
    rl.close();
    child.kill();
  }

  return { request, notify, close };
}

test('MCP stdio lifecycle, tools, masking, policy, and path boundary', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-fast-mcp-test-'));
  const client = createClient();

  try {
    fs.writeFileSync(path.join(tmpDir, 'bad.json'), '{ "broken": }', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'README.md'), '[missing](./nope.md)\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'notes.txt'), 'token=sk-1234567890abcdefghijklmnop\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'probe.log'), 'debug\n', 'utf8');

    const init = await client.request('initialize', { protocolVersion: '2025-03-26' });
    assert.equal(init.result.serverInfo.name, 'audit-fast-mcp-server');
    client.notify('notifications/initialized');

    const tools = await client.request('tools/list');
    assert.equal(tools.result.tools.length, 5);

    const auditRes = await client.request('tools/call', {
      name: 'audit_batch',
      arguments: { root: tmpDir }
    });
    const auditBody = JSON.parse(auditRes.result.content[0].text);
    assert.match(auditBody.receipt, /^\[audit-fast\] scope=4_files/);
    assert.ok(auditBody.issues.some((i) => i.code === 'json_parse_error'));
    assert.ok(auditBody.issues.some((i) => i.code === 'md_broken_link'));
    assert.ok(auditBody.issues.some((i) => i.code === 'forbidden_local_file'));
    assert.ok(!auditRes.result.content[0].text.includes('1234567890abcdefghijklmnop'));

    const policyBlock = await client.request('tools/call', {
      name: 'check_shell_command_policy',
      arguments: { command: 'Remove-Item foo', timeout_ms: 30000, run_in_background: true }
    });
    const policyBody = JSON.parse(policyBlock.result.content[0].text);
    assert.equal(policyBody.allowed, false);

    const escapeRes = await client.request('tools/call', {
      name: 'audit_batch',
      arguments: { root: tmpDir, paths: ['../../etc/passwd'] }
    });
    assert.equal(escapeRes.result.isError, true);

    const rulesRes = await client.request('tools/call', {
      name: 'get_audit_fast_rules',
      arguments: {}
    });
    const rulesBody = JSON.parse(rulesRes.result.content[0].text);
    assert.ok(rulesBody.agents_md.includes('Audit Fast'));
  } finally {
    await client.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
