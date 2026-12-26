#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_MAX_FILES,
  DEFAULT_MAX_FINDINGS,
  MAX_FILES_CAP,
  MAX_FINDINGS_CAP,
  PLUGIN_VERSION,
  SERVER_NAME,
  UNTRUSTED_END,
  UNTRUSTED_START,
  auditWorkspace,
  buildReceipt,
  canonicalizeAllowedRoots,
  checkConfigContent,
  checkExposuresContent,
  checkShellPolicy,
  clampInt,
  formatResult,
  getRules,
  isBinaryExt,
  isLikelyBinaryBuffer,
  neutralizeDelimiters,
  resolveRootChoice,
  resolveSafeFile,
} from '../lib/core.mjs';

const MAX_MSG_BYTES = 1024 * 1024;
const ROOTS_TIMEOUT_MS = 2000;
const SUPPORTED_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const READ_ONLY_ANNOTATIONS = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
});

export const TOOLS = Object.freeze([
  {
    name: 'audit_batch',
    description: 'Read-only batch workspace audit (config syntax, redacted secrets/paths, Markdown links, locale parity, static supply-chain flags). Returns compact findings or SARIF 2.1.0 with [audit-fast] receipt.',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        root: { type: 'string', description: 'Optional directory inside configured allowed roots.' },
        mode: { type: 'string', enum: ['all', 'exposures', 'syntax', 'links-keys', 'supply-chain'], default: 'all' },
        format: { type: 'string', enum: ['compact', 'json', 'sarif'], default: 'compact' },
        max_files: { type: 'integer', minimum: 1, maximum: MAX_FILES_CAP, default: DEFAULT_MAX_FILES },
        max_findings: { type: 'integer', minimum: 1, maximum: MAX_FINDINGS_CAP, default: DEFAULT_MAX_FINDINGS },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'check_config_syntax',
    description: 'Read-only strict JSON and heuristic YAML/TOML syntax check for a workspace root, single allowed file, or pasted snippet.',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        root: { type: 'string' },
        path: { type: 'string', description: 'Optional single file path inside allowed roots.' },
        content: { type: 'string', description: 'Optional raw snippet content (max 512 KB).' },
        filename: { type: 'string', description: 'Virtual filename/extension when using content (e.g. config.json).' },
        max_files: { type: 'integer', minimum: 1, maximum: MAX_FILES_CAP, default: DEFAULT_MAX_FILES },
        max_findings: { type: 'integer', minimum: 1, maximum: MAX_FINDINGS_CAP, default: DEFAULT_MAX_FINDINGS },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'scan_exposures',
    description: 'Read-only scanner for leaked tokens, credential assignments, and local user paths. Values are always masked as <redacted>.',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        root: { type: 'string' },
        path: { type: 'string' },
        content: { type: 'string' },
        filename: { type: 'string' },
        max_files: { type: 'integer', minimum: 1, maximum: MAX_FILES_CAP, default: DEFAULT_MAX_FILES },
        max_findings: { type: 'integer', minimum: 1, maximum: MAX_FINDINGS_CAP, default: DEFAULT_MAX_FINDINGS },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'check_shell_policy',
    description: 'Dry-run fail-fast shell policy classifier (timeout 1-15000 ms, no background jobs, read-only verbs). Never executes commands.',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        timeout_ms: { type: 'number' },
        run_in_background: { type: 'boolean' },
        profile: { type: 'string', enum: ['balanced', 'strict'], default: 'balanced' },
      },
      required: ['command'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_rules',
    description: 'Returns portable Audit Fast rules, env variable reference, receipt syntax, and Chat-only fallback guidance.',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        section: { type: 'string', enum: ['all', 'rules', 'env', 'receipt', 'chat-fallback'], default: 'all' },
      },
      additionalProperties: false,
    },
  },
]);

function parseCliRoots(argv) {
  const roots = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) {
      roots.push(argv[i + 1]);
      i++;
    } else if (argv[i].startsWith('--root=')) {
      roots.push(argv[i].slice('--root='.length));
    }
  }
  return roots;
}

function getEnvAndCliRoots(argv) {
  const candidates = [...parseCliRoots(argv)];
  if (process.env.AUDIT_FAST_ROOTS) {
    for (const seg of process.env.AUDIT_FAST_ROOTS.split(path.delimiter)) {
      if (seg.trim()) candidates.push(seg.trim());
    }
  }
  if (process.env.CLAUDE_PROJECT_DIR && process.env.CLAUDE_PROJECT_DIR.trim()) {
    candidates.push(process.env.CLAUDE_PROJECT_DIR.trim());
  }
  return canonicalizeAllowedRoots(candidates, {
    allowBroadRoot: process.env.AUDIT_FAST_ALLOW_BROAD_ROOT === '1',
  });
}

function writeMsg(obj) {
  try {
    process.stdout.write(`${JSON.stringify(obj)}\n`);
  } catch {
    process.exit(0);
  }
}

function textResult(text, isError = false) {
  return {
    content: [{ type: 'text', text }],
    isError,
  };
}

function formatSnippetFindings(label, findings, maxFindings) {
  const limited = findings.slice(0, maxFindings);
  const lines = [
    UNTRUSTED_START,
    `target=${neutralizeDelimiters(label)} | issues=${findings.length}`,
  ];
  for (const f of limited) {
    lines.push(`[${f.severity}] ${f.file}:${f.line} (${f.ruleId}) ${f.message}`);
  }
  if (findings.length > limited.length) {
    lines.push(`NOTICE: ${findings.length - limited.length} additional finding(s) omitted.`);
  }
  lines.push(UNTRUSTED_END);
  lines.push(buildReceipt(1, findings.length, 'ok'));
  return lines.join('\n');
}

function handleSingleOrBatch(name, args, allowedRoots, modeOverride) {
  const maxFindings = clampInt(args.max_findings, DEFAULT_MAX_FINDINGS, 1, MAX_FINDINGS_CAP);

  if (typeof args.content === 'string') {
    if (Buffer.byteLength(args.content, 'utf8') > 512 * 1024) {
      return textResult('Content snippet exceeds 512 KB limit.', true);
    }
    const vname = typeof args.filename === 'string' && args.filename.trim()
      ? path.posix.basename(args.filename.replace(/\\/g, '/'))
      : (modeOverride === 'syntax' ? 'snippet.json' : 'snippet.txt');
    const found = modeOverride === 'syntax'
      ? checkConfigContent(vname, args.content)
      : checkExposuresContent(vname, args.content);
    return textResult(formatSnippetFindings(vname, found, maxFindings));
  }

  const rootRes = resolveRootChoice(args.root, allowedRoots);
  if (rootRes.error) return textResult(rootRes.error, true);

  if (typeof args.path === 'string' && args.path.trim()) {
    const fileRes = resolveSafeFile(args.path, rootRes.root, allowedRoots);
    if (fileRes.skipped) return textResult(`${fileRes.error}\n${buildReceipt(0, 0, 'ok')}`);
    if (fileRes.error) return textResult(fileRes.error, true);
    if (isBinaryExt(fileRes.relPosix)) {
      return textResult(`Binary file skipped without reading.\n${buildReceipt(0, 0, 'ok')}`);
    }
    if (fileRes.size > 512 * 1024) return textResult('File exceeds 512 KB limit.', true);
    let content;
    try {
      const buf = fs.readFileSync(fileRes.realFile);
      if (isLikelyBinaryBuffer(buf)) {
        return textResult(`Binary file skipped without reading.\n${buildReceipt(0, 0, 'ok')}`);
      }
      content = buf.toString('utf8');
    } catch {
      return textResult('Cannot read target file.', true);
    }
    const found = modeOverride === 'syntax'
      ? checkConfigContent(fileRes.relPosix, content)
      : checkExposuresContent(fileRes.relPosix, content);
    return textResult(formatSnippetFindings(fileRes.relPosix, found, maxFindings));
  }

  const result = auditWorkspace({
    rootReal: rootRes.root,
    mode: modeOverride,
    maxFiles: clampInt(args.max_files, DEFAULT_MAX_FILES, 1, MAX_FILES_CAP),
    maxFindings,
  });
  return textResult(formatResult(result, 'compact'), result.status === 'stopped' && result.filesScanned === 0);
}

function handleToolCall(name, rawArgs, allowedRoots) {
  const args = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {};

  if (name === 'get_rules') {
    const section = typeof args.section === 'string' ? args.section : 'all';
    return textResult(JSON.stringify(getRules(section)));
  }

  if (name === 'check_shell_policy') {
    return textResult(JSON.stringify(checkShellPolicy(args)));
  }

  if (name === 'check_config_syntax') {
    return handleSingleOrBatch(name, args, allowedRoots, 'syntax');
  }

  if (name === 'scan_exposures') {
    return handleSingleOrBatch(name, args, allowedRoots, 'exposures');
  }

  if (name === 'audit_batch') {
    const rootRes = resolveRootChoice(args.root, allowedRoots);
    if (rootRes.error) return textResult(rootRes.error, true);
    const format = args.format === 'sarif' ? 'sarif' : args.format === 'json' ? 'json' : 'compact';
    const result = auditWorkspace({
      rootReal: rootRes.root,
      mode: typeof args.mode === 'string' ? args.mode : 'all',
      maxFiles: clampInt(args.max_files, DEFAULT_MAX_FILES, 1, MAX_FILES_CAP),
      maxFindings: clampInt(args.max_findings, DEFAULT_MAX_FINDINGS, 1, MAX_FINDINGS_CAP),
    });
    return textResult(formatResult(result, format), result.status === 'stopped' && result.filesScanned === 0);
  }

  return textResult(`Unknown tool: ${neutralizeDelimiters(name)}`, true);
}

function startServer() {
  const staticRoots = getEnvAndCliRoots(process.argv.slice(2));
  let mcpRoots = [];
  let clientSupportsRoots = false;
  let rootsSeq = 1;
  let pendingRoots = null;

  function mergedRoots() {
    const seen = new Set();
    const out = [];
    for (const r of [...staticRoots, ...mcpRoots]) {
      const k = process.platform === 'win32' ? r.toLowerCase() : r;
      if (!seen.has(k)) {
        seen.add(k);
        out.push(r);
      }
    }
    return out;
  }

  function requestClientRoots() {
    if (!clientSupportsRoots) return Promise.resolve();
    if (pendingRoots) {
      pendingRoots.cancel();
      pendingRoots = null;
    }
    const reqId = `audit-fast-roots-${rootsSeq++}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (pendingRoots && pendingRoots.id === reqId) pendingRoots = null;
        resolve();
      }, ROOTS_TIMEOUT_MS);
      pendingRoots = {
        id: reqId,
        cancel() {
          clearTimeout(timer);
          resolve();
        },
        finish(msg) {
          clearTimeout(timer);
          pendingRoots = null;
          if (msg?.error || !Array.isArray(msg?.result?.roots)) {
            resolve();
            return;
          }
          const items = msg.result.roots;
          const paths = [];
          for (const it of items) {
            if (typeof it?.uri === 'string' && it.uri.startsWith('file://')) {
              try {
                paths.push(fileURLToPath(it.uri));
              } catch { /* ignore bad URI */ }
            }
          }
          mcpRoots = canonicalizeAllowedRoots(paths, {
            allowBroadRoot: process.env.AUDIT_FAST_ALLOW_BROAD_ROOT === '1',
          });
          resolve();
        },
      };
      writeMsg({ jsonrpc: '2.0', id: reqId, method: 'roots/list', params: {} });
    });
  }

  let activeRootsPromise = Promise.resolve();

  async function onMessage(msg) {
    if (!msg || typeof msg !== 'object') return;

    // Handle response to our outgoing roots/list request
    if (msg.method === undefined && pendingRoots && msg.id === pendingRoots.id) {
      pendingRoots.finish(msg);
      return;
    }

    const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined && msg.id !== null;
    const method = msg.method;

    if (method === 'initialize') {
      const requested = msg.params?.protocolVersion;
      const protocolVersion = SUPPORTED_PROTOCOLS.includes(requested) ? requested : '2025-06-18';
      clientSupportsRoots = Boolean(msg.params?.capabilities?.roots);
      if (hasId) {
        writeMsg({
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            protocolVersion,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: SERVER_NAME, version: PLUGIN_VERSION },
          },
        });
      }
      return;
    }

    if (method === 'notifications/initialized') {
      if (clientSupportsRoots) activeRootsPromise = requestClientRoots();
      return;
    }

    if (method === 'notifications/roots/list_changed') {
      if (clientSupportsRoots) activeRootsPromise = requestClientRoots();
      return;
    }

    if (method === 'ping') {
      if (hasId) writeMsg({ jsonrpc: '2.0', id: msg.id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      if (hasId) writeMsg({ jsonrpc: '2.0', id: msg.id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      if (!hasId) return;
      await activeRootsPromise;
      const toolName = typeof msg.params?.name === 'string' ? msg.params.name : '';
      const result = handleToolCall(toolName, msg.params?.arguments, mergedRoots());
      writeMsg({ jsonrpc: '2.0', id: msg.id, result });
      return;
    }

    if (hasId) {
      writeMsg({
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: -32601, message: 'Method not found' },
      });
    }
  }

  let buffer = Buffer.alloc(0);
  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.byteLength > MAX_MSG_BYTES * 2) {
      process.stderr.write('[audit-fast] stdin message exceeded maximum size limit\n');
      process.exit(1);
    }
    let idx;
    while ((idx = buffer.indexOf(0x0a)) !== -1) {
      const lineBuf = buffer.subarray(0, idx);
      buffer = buffer.subarray(idx + 1);
      if (lineBuf.byteLength === 0) continue;
      if (lineBuf.byteLength > MAX_MSG_BYTES) {
        writeMsg({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Message exceeds max byte limit' } });
        continue;
      }
      const line = lineBuf.toString('utf8').trim();
      if (!line) continue;
      let parsed;
      try {
        parsed = JSON.parse(line);
      } catch {
        writeMsg({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
        continue;
      }
      void onMessage(parsed).catch(() => {
        if (parsed && typeof parsed === 'object' && Object.prototype.hasOwnProperty.call(parsed, 'id') && parsed.id !== undefined && parsed.id !== null) {
          writeMsg({ jsonrpc: '2.0', id: parsed.id, error: { code: -32603, message: 'Internal error' } });
        }
      });
    }
  });

  process.stdin.on('end', () => process.exit(0));
  process.stdout.on('error', () => process.exit(0));
}

function isMainModule() {
  if (!process.argv[1]) return false;
  let invoked = path.resolve(process.argv[1]);
  let self = fileURLToPath(import.meta.url);
  try { invoked = fs.realpathSync(invoked); } catch { /* keep resolved */ }
  try { self = fs.realpathSync(self); } catch { /* keep url path */ }
  return process.platform === 'win32'
    ? invoked.toLowerCase() === self.toLowerCase()
    : invoked === self;
}
if (isMainModule()) {
  startServer();
}
