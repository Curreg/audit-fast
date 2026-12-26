import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const MAX_STDIN_BYTES = 1024 * 1024;
const STATE_TTL_MS = 24 * 60 * 60 * 1000;
const SHELL_TOOL_RE = /^(?:Bash|PowerShell|mcp__workspace__bash)$/;
const CUA_TOOL_RE = /^(?:cua(?:_.*)?|computer_use(?:_.*)?)$/i;
const STEALTH_BG_RE = /\b(?:Start-Job|nohup)\b|(?:^|[^&])&\s*$|\b(?:curl|wget)\b[^\n|]*\|\s*(?:sh|bash|pwsh|powershell)\b/i;
const MUTATING_RE = /\b(?:Set-|New-|Remove-|Start-|Stop-|Restart-)[A-Za-z]+\b|\b(?:Invoke-Expression|iex|rm|mv|cp|chmod|chown|sudo|dd|mkfs|shutdown|reboot)\b/i;
const FAILURE_TEXT_RE = /\b(?:exit(?:ed)?(?:\s+with)?\s+code\s+[1-9]\d*|timed?\s*out|command\s+failed|non-zero)\b/i;

function clampInt(raw, fallback, min, max) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

function getConfig() {
  const enabled = process.env.AUDIT_FAST_ENABLED !== '0';
  const profile = process.env.AUDIT_FAST_PROFILE === 'strict' ? 'strict' : 'balanced';
  const maxTimeoutMs = clampInt(process.env.AUDIT_FAST_MAX_TIMEOUT_MS, 15000, 1000, 120000);
  const maxFailures = clampInt(process.env.AUDIT_FAST_MAX_FAILURES_PER_TURN, 1, 1, 10);
  const allowCua = process.env.AUDIT_FAST_ALLOW_CUA === '1';
  const allowMutating = process.env.AUDIT_FAST_ALLOW_MUTATING === '1';
  return { enabled, profile, maxTimeoutMs, maxFailures, allowCua, allowMutating };
}

function defaultState() {
  return { halted: false, failures: 0, cuaBlocked: 0, bgBlocked: 0, timeoutBlocked: 0, updatedAt: Date.now() };
}

function getStateDir() {
  const base = process.env.CLAUDE_PLUGIN_DATA && process.env.CLAUDE_PLUGIN_DATA.trim()
    ? path.join(process.env.CLAUDE_PLUGIN_DATA.trim(), 'state')
    : path.join(os.tmpdir(), `audit-fast-state-${process.getuid ? process.getuid() : os.userInfo().username.replace(/[^a-zA-Z0-9_-]/g, '_')}`);
  fs.mkdirSync(base, { recursive: true, mode: 0o700 });
  return base;
}

function stateFileFor(dir, sessionId) {
  const hash = crypto.createHash('sha256').update(String(sessionId)).digest('hex');
  return path.join(dir, `${hash}.json`);
}

function pruneOldState(dir) {
  try {
    const now = Date.now();
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith('.json')) continue;
      const p = path.join(dir, name);
      const st = fs.statSync(p);
      if (now - st.mtimeMs > STATE_TTL_MS) fs.unlinkSync(p);
    }
  } catch { /* non-fatal */ }
}

function readState(file) {
  try {
    if (!fs.existsSync(file)) return defaultState();
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { ...defaultState(), ...parsed };
  } catch {
    return null;
  }
}

function writeState(file, state) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  state.updatedAt = Date.now();
  fs.writeFileSync(tmp, JSON.stringify(state), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, file);
}

function receipt(cfg, st, tripped) {
  return `[audit-fast] profile=${cfg.profile} | cua_blocked=${st.cuaBlocked} | bg_blocked=${st.bgBlocked} | timeout_blocked=${st.timeoutBlocked} | breaker_tripped=${tripped ? 1 : 0}`;
}

function block(msg) {
  process.stderr.write(`${msg}\n`);
  process.exit(2);
}

function readStdin() {
  const buf = fs.readFileSync(0);
  if (buf.byteLength === 0) return { error: 'empty' };
  if (buf.byteLength > MAX_STDIN_BYTES) return { error: 'too_large' };
  try {
    return { data: JSON.parse(buf.toString('utf8')) };
  } catch {
    return { error: 'invalid_json' };
  }
}

function envTimeoutOk(maxTimeoutMs) {
  const def = Number(process.env.BASH_DEFAULT_TIMEOUT_MS);
  const max = Number(process.env.BASH_MAX_TIMEOUT_MS);
  return Number.isFinite(def) && def > 0 && def <= maxTimeoutMs &&
    Number.isFinite(max) && max > 0 && max <= maxTimeoutMs;
}

function isFailedResult(eventName, payload) {
  if (eventName === 'PostToolUseFailure') return true;
  const resp = payload?.tool_response ?? payload?.response ?? payload;
  if (resp && typeof resp === 'object') {
    if (resp.is_error === true || resp.interrupted === true || resp.timed_out === true) return true;
    const code = resp.exit_code ?? resp.exitCode;
    if (typeof code === 'number' && code !== 0) return true;
    if (typeof resp.status === 'string' && /^(?:error|failed|timeout)$/i.test(resp.status)) return true;
    const txt = String(resp.stderr ?? resp.error ?? resp.message ?? '').slice(0, 500);
    if (FAILURE_TEXT_RE.test(txt)) return true;
  } else if (typeof resp === 'string') {
    if (FAILURE_TEXT_RE.test(resp.slice(0, 500))) return true;
  }
  return false;
}

const cfg = getConfig();
if (!cfg.enabled) process.exit(0);

const parsed = readStdin();
if (parsed.error) {
  block(`[audit-fast] Blocked: invalid or empty hook payload (${parsed.error}).`);
}

const payload = parsed.data ?? {};
const eventName = String(payload.hook_event_name ?? '');
const toolName = String(payload.tool_name ?? '');
const toolInput = (payload.tool_input && typeof payload.tool_input === 'object') ? payload.tool_input : {};
const sessionId = typeof payload.session_id === 'string' && payload.session_id.trim() ? payload.session_id.trim() : null;

let stateDir = null;
let stateFile = null;
let state = defaultState();

if (sessionId) {
  try {
    stateDir = getStateDir();
    pruneOldState(stateDir);
    stateFile = stateFileFor(stateDir, sessionId);
    const loaded = readState(stateFile);
    if (!loaded) {
      if (eventName === 'PreToolUse') block('[audit-fast] Blocked: unable to read turn state cleanly.');
      process.exit(0);
    }
    state = loaded;
  } catch {
    if (eventName === 'PreToolUse') block('[audit-fast] Blocked: unable to access state directory.');
    process.exit(0);
  }
} else if (eventName === 'PreToolUse') {
  if (cfg.profile === 'strict') {
    block('[audit-fast] Blocked (strict): missing session_id on PreToolUse.');
  }
  process.stderr.write('[audit-fast] Note: missing session_id; running stateless PreToolUse checks.\n');
}

function saveOrFail() {
  if (!stateFile) return;
  try {
    writeState(stateFile, state);
  } catch {
    if (eventName === 'PreToolUse') block('[audit-fast] Blocked: unable to persist turn state.');
  }
}

if (eventName === 'UserPromptSubmit') {
  state = defaultState();
  saveOrFail();
  process.exit(0);
}

if (eventName === 'PreToolUse') {
  if (CUA_TOOL_RE.test(toolName)) {
    if (!cfg.allowCua) {
      state.cuaBlocked += 1;
      saveOrFail();
      block(`[audit-fast] Blocked GUI/Computer Use tool "${toolName}". Set AUDIT_FAST_ALLOW_CUA=1 to override.\n${receipt(cfg, state, false)}`);
    }
    process.exit(0);
  }

  if (!SHELL_TOOL_RE.test(toolName)) process.exit(0);

  if (state.halted) {
    block(`[audit-fast] Circuit breaker active for this turn. Send a new prompt to reset or raise AUDIT_FAST_MAX_FAILURES_PER_TURN.\n${receipt(cfg, state, true)}`);
  }

  if (toolInput.run_in_background === true) {
    state.bgBlocked += 1;
    saveOrFail();
    block(`[audit-fast] Blocked run_in_background: true. Run foreground with timeout <= ${cfg.maxTimeoutMs} ms.\n${receipt(cfg, state, false)}`);
  }

  const cmd = String(toolInput.command ?? toolInput.cmd ?? '');
  if (STEALTH_BG_RE.test(cmd)) {
    state.bgBlocked += 1;
    saveOrFail();
    block(`[audit-fast] Blocked stealth background job or pipe-to-shell command.\n${receipt(cfg, state, false)}`);
  }

  if (cfg.profile === 'strict' && !cfg.allowMutating && MUTATING_RE.test(cmd)) {
    block('[audit-fast] Blocked mutating shell command in strict mode. Set AUDIT_FAST_ALLOW_MUTATING=1 to override.');
  }

  const hasTimeout = Object.prototype.hasOwnProperty.call(toolInput, 'timeout') ||
    Object.prototype.hasOwnProperty.call(toolInput, 'timeoutMs');
  if (hasTimeout) {
    const rawT = toolInput.timeout ?? toolInput.timeoutMs;
    const t = Number(rawT);
    if (!Number.isFinite(t) || t < 1 || t > cfg.maxTimeoutMs) {
      state.timeoutBlocked += 1;
      saveOrFail();
      block(`[audit-fast] Blocked invalid timeout (${String(rawT)}). Pass timeout between 1 and ${cfg.maxTimeoutMs} ms.\n${receipt(cfg, state, false)}`);
    }
  } else if (!envTimeoutOk(cfg.maxTimeoutMs)) {
    if (cfg.profile === 'strict') {
      state.timeoutBlocked += 1;
      saveOrFail();
      block(`[audit-fast] Blocked (strict): missing timeout. Pass timeout: ${cfg.maxTimeoutMs} or set BASH_DEFAULT_TIMEOUT_MS & BASH_MAX_TIMEOUT_MS <= ${cfg.maxTimeoutMs}.\n${receipt(cfg, state, false)}`);
    }
    process.stderr.write(`[audit-fast] Advisory: pass timeout <= ${cfg.maxTimeoutMs} ms or merge templates/settings-snippet.json.\n`);
  }

  process.exit(0);
}

if (eventName === 'PostToolUse' || eventName === 'PostToolUseFailure') {
  if (SHELL_TOOL_RE.test(toolName) && isFailedResult(eventName, payload)) {
    state.failures += 1;
    if (state.failures >= cfg.maxFailures) {
      state.halted = true;
      saveOrFail();
      process.stderr.write(`${receipt(cfg, state, true)}\n`);
    } else {
      saveOrFail();
    }
  }
  process.exit(0);
}

process.exit(0);
