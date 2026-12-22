#!/usr/bin/env node
import readline from 'node:readline';
import { AUDIT_FAST_RULES, buildAgentsMd } from '../lib/rules.mjs';
import { checkShellCommandPolicy } from '../lib/policy.mjs';
import { auditBatch, checkConfigSyntax, scanSecretsAndPaths } from '../lib/scanner.mjs';

const SERVER_NAME = 'audit-fast-mcp-server';
const SERVER_VERSION = '1.0.0';
const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const TOOLS = [
  {
    name: 'audit_batch',
    description:
      'Read-only batch audit across files/directories: validates JSON (strict) and YAML/TOML (heuristic), scans secrets/user paths (masked), checks broken relative Markdown links, flags .env/probe.log, and returns a compact [audit-fast] receipt.',
    inputSchema: {
      type: 'object',
      properties: {
        root: { type: 'string', description: 'Workspace root directory (defaults to cwd).' },
        paths: { type: 'array', items: { type: 'string' }, description: 'Relative paths to inspect.' },
        custom_patterns: { type: 'array', items: { type: 'string' }, description: 'Optional extra plain-text patterns to flag.' },
        max_files: { type: 'number', description: 'Max files to scan (default 100, cap 500).' },
        max_bytes_per_file: { type: 'number', description: 'Max bytes per file (default 262144).' }
      }
    }
  },
  {
    name: 'check_config_syntax',
    description: 'Validate JSON strictly and run zero-dependency structural sanity checks on YAML/TOML files.',
    inputSchema: {
      type: 'object',
      properties: {
        root: { type: 'string' },
        paths: { type: 'array', items: { type: 'string' } }
      }
    }
  },
  {
    name: 'scan_secrets_and_paths',
    description: 'Scan text files read-only for leaked tokens, absolute home paths, debug logs, and optional custom patterns (secrets are masked).',
    inputSchema: {
      type: 'object',
      properties: {
        root: { type: 'string' },
        paths: { type: 'array', items: { type: 'string' } },
        custom_patterns: { type: 'array', items: { type: 'string' } },
        max_files: { type: 'number' },
        max_bytes_per_file: { type: 'number' }
      }
    }
  },
  {
    name: 'check_shell_command_policy',
    description: 'Static dry-run validator checking a proposed shell command, timeout_ms (1-15000), and background flag against Audit Fast fail-fast rules.',
    inputSchema: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        timeout_ms: { type: 'number' },
        run_in_background: { type: 'boolean' },
        max_timeout_ms: { type: 'number' },
        allow_mutating: { type: 'boolean' }
      },
      required: ['command']
    }
  },
  {
    name: 'get_audit_fast_rules',
    description: 'Return portable Audit Fast rules and a ready-to-paste AGENTS.md snippet.',
    inputSchema: {
      type: 'object',
      properties: {
        include_agents_md: { type: 'boolean' }
      }
    }
  }
];

const PROMPTS = [
  {
    name: 'audit_fast_repo_check',
    description: 'Run a read-only pre-release audit using audit_batch.',
    arguments: [{ name: 'path', description: 'Optional relative folder path', required: false }]
  },
  {
    name: 'audit_fast_error_triage',
    description: 'Single-failure root-cause triage without retry loops.',
    arguments: [{ name: 'error_log', description: 'Short error snippet', required: true }]
  }
];

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function sendResult(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function sendError(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

function handleToolCall(name, args = {}) {
  switch (name) {
    case 'audit_batch':
      return auditBatch(args);
    case 'check_config_syntax':
      return checkConfigSyntax(args);
    case 'scan_secrets_and_paths':
      return scanSecretsAndPaths(args);
    case 'check_shell_command_policy':
      return checkShellCommandPolicy(args);
    case 'get_audit_fast_rules':
      return args.include_agents_md === false
        ? { rules: AUDIT_FAST_RULES }
        : { rules: AUDIT_FAST_RULES, agents_md: buildAgentsMd() };
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function handleRequest(msg) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    sendError(msg?.id ?? null, -32600, 'Invalid JSON-RPC 2.0 request.');
    return;
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== null;
  const { id, method, params = {} } = msg;

  if (method === 'notifications/initialized' || !hasId) {
    return;
  }

  if (method === 'initialize') {
    const requested = params.protocolVersion;
    const protocolVersion = SUPPORTED_VERSIONS.includes(requested)
      ? requested
      : SUPPORTED_VERSIONS[0];
    sendResult(id, {
      protocolVersion,
      capabilities: {
        tools: {},
        prompts: {}
      },
      serverInfo: {
        name: SERVER_NAME,
        version: SERVER_VERSION
      }
    });
    return;
  }

  if (method === 'ping') {
    sendResult(id, {});
    return;
  }

  if (method === 'tools/list') {
    sendResult(id, { tools: TOOLS });
    return;
  }

  if (method === 'tools/call') {
    const toolName = params.name;
    if (typeof toolName !== 'string') {
      sendError(id, -32602, 'Missing tool name.');
      return;
    }
    try {
      const output = handleToolCall(toolName, params.arguments ?? {});
      sendResult(id, {
        content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
        isError: false
      });
    } catch (err) {
      sendResult(id, {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: err instanceof Error ? err.message : String(err),
              receipt: '[audit-fast] scope=tool_call | issues=1 (1H/0M/0L) | retries=0 | edits=0 | status=stopped'
            })
          }
        ],
        isError: true
      });
    }
    return;
  }

  if (method === 'prompts/list') {
    sendResult(id, { prompts: PROMPTS });
    return;
  }

  if (method === 'prompts/get') {
    if (params.name === 'audit_fast_repo_check') {
      const target = params.arguments?.path || '.';
      sendResult(id, {
        description: 'Read-only Audit Fast workspace check.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Run audit_batch on "${target}" in read-only mode. Report issues ranked HIGH to LOW in concise bullets and end with the [audit-fast] receipt. Do not modify files.`
            }
          }
        ]
      });
      return;
    }
    if (params.name === 'audit_fast_error_triage') {
      const log = params.arguments?.error_log || '<paste short error>';
      sendResult(id, {
        description: 'Single-failure Audit Fast triage.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Analyze this error once without retry loops. Give the single most likely root cause, at most 1 read-only check command (timeout 10000-15000 ms), and the smallest reversible fix.\n\n${log}`
            }
          }
        ]
      });
      return;
    }
    sendError(id, -32602, `Unknown prompt: ${String(params.name)}`);
    return;
  }

  sendError(id, -32601, `Method not found: ${method}`);
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
  terminal: false
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    sendError(null, -32700, 'Parse error: invalid JSON.');
    return;
  }
  handleRequest(parsed);
});
