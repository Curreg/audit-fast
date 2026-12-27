#!/usr/bin/env node
// Standalone manual opt-in CLI for local OS antivirus scanning (Defender / ClamAV).
// Strictly SEPARATE from @curreg/claude-audit-fast MCP server (never imported by MCP or lib/core.mjs).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { clampInt, isBroadRoot, redactSecretsInText } from '../lib/core.mjs';

function parseArgs(argv) {
  const out = { engine: 'auto', timeoutMs: 60000, confirm: false, allowBroadRoot: false, target: '', help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--confirm') out.confirm = true;
    else if (a === '--allow-broad-root') out.allowBroadRoot = true;
    else if (a === '--target' && argv[i + 1] && !argv[i + 1].startsWith('--')) { out.target = argv[++i]; }
    else if (a.startsWith('--target=')) out.target = a.slice('--target='.length);
    else if (a === '--engine' && argv[i + 1] && !argv[i + 1].startsWith('--')) { out.engine = argv[++i]; }
    else if (a.startsWith('--engine=')) out.engine = a.slice('--engine='.length);
    else if (a === '--timeout-ms' && argv[i + 1] && !argv[i + 1].startsWith('--')) { out.timeoutMs = clampInt(argv[++i], 60000, 5000, 300000); }
    else if (a.startsWith('--timeout-ms=')) out.timeoutMs = clampInt(a.slice('--timeout-ms='.length), 60000, 5000, 300000);
  }
  return out;
}

function findDefender() {
  if (os.platform() !== 'win32') return null;
  const base = process.env.ProgramFiles || 'C:\\Program Files';
  const candidate = path.join(base, 'Windows Defender', 'MpCmdRun.exe');
  return fs.existsSync(candidate) ? candidate : null;
}

function findClamscan() {
  const probe = spawnSync('clamscan', ['--version'], { shell: false, timeout: 5000, encoding: 'utf8' });
  return !probe.error && probe.status === 0 ? 'clamscan' : null;
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.target) {
  process.stdout.write([
    'Usage: node scripts/os-av-scan.mjs --target <file-or-dir> [--engine auto|defender|clamav] [--timeout-ms 60000] [--confirm]',
    'Defaults to dry-run without --confirm. Always runs read-only (-DisableRemediation / no --remove).',
  ].join('\n') + '\n');
  process.exit(args.help ? 0 : 1);
}

let targetReal;
try {
  targetReal = fs.realpathSync(path.resolve(args.target));
} catch {
  process.stderr.write('[audit-fast-av] Target does not exist or cannot be accessed.\n');
  process.exit(1);
}

if (!args.allowBroadRoot && isBroadRoot(targetReal)) {
  process.stderr.write('[audit-fast-av] Refusing to scan drive or home root without --allow-broad-root.\n');
  process.exit(1);
}

if (!['auto', 'defender', 'clamav'].includes(args.engine)) {
  process.stderr.write(`[audit-fast-av] Unsupported --engine value: ${redactSecretsInText(args.engine)}. Use auto, defender, or clamav.\n`);
  process.exit(1);
}
let engine = args.engine;
let bin = null;
let cmdArgs = [];
let threatCode = 2;

if (engine === 'defender' || (engine === 'auto' && os.platform() === 'win32')) {
  bin = findDefender();
  if (bin) {
    engine = 'defender';
    cmdArgs = ['-Scan', '-ScanType', '3', '-File', targetReal, '-DisableRemediation'];
    threatCode = 2;
  }
}
if (!args.confirm) {
  const dryEngine = (engine === 'defender' || (engine === 'auto' && os.platform() === 'win32') && findDefender())
    ? 'defender'
    : (engine === 'clamav' || engine === 'auto') ? 'clamav' : engine;
  process.stdout.write(`[audit-fast-av] dry-run | engine=${dryEngine} | timeout_ms=${args.timeoutMs} | add --confirm to execute\n`);
  process.exit(0);
}

if (!bin && (engine === 'clamav' || engine === 'auto')) {
  bin = findClamscan();
  if (bin) {
    engine = 'clamav';
    cmdArgs = ['--no-summary', '--infected', '--recursive', targetReal];
    threatCode = 1;
  }
}

if (!bin) {
  process.stderr.write('[audit-fast-av] No supported OS antivirus CLI found (MpCmdRun.exe or clamscan).\n');
  process.exit(1);
}

const res = spawnSync(bin, cmdArgs, { shell: false, timeout: args.timeoutMs, encoding: 'utf8', maxBuffer: 1024 * 1024 });
if (res.error) {
  const isTimeout = res.error.code === 'ETIMEDOUT';
  process.stderr.write(`[audit-fast-av] engine=${engine} | status=${isTimeout ? 'timeout' : 'error'}\n`);
  process.exit(1);
}

const rawOut = `${res.stdout ?? ''}\n${res.stderr ?? ''}`.trim();
if (rawOut) {
  process.stdout.write(redactSecretsInText(rawOut).slice(0, 4000) + '\n');
}

if (res.status === 0) {
  process.stdout.write(`[audit-fast-av] engine=${engine} | status=clean\n`);
  process.exit(0);
}
if (res.status === threatCode) {
  process.stdout.write(`[audit-fast-av] engine=${engine} | status=threat_detected | remediated=0\n`);
  process.exit(2);
}
process.stderr.write(`[audit-fast-av] engine=${engine} | exit=${res.status} | status=error\n`);
process.exit(1);
