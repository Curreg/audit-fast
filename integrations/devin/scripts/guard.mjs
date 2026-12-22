#!/usr/bin/env node
// Audit Fast guard for Devin hooks (PreToolUse / PostToolUse / UserPromptSubmit).
// Zero dependencies, no network. Persists only: hashed session id, hashed turn id,
// booleans (halted, write_ok) and numeric counters. Never stores prompts, commands, or paths.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const env = process.env;
const MIN_TIMEOUT_MS = 10000;
const MAX_TIMEOUT_MS = 15000;
const MAX_OUTPUT_CHARS = toInt(env.AUDIT_FAST_MAX_OUTPUT_CHARS ?? env.BASH_MAX_OUTPUT_LENGTH, 8192);
const MAX_OUTPUT_TOKENS = Math.ceil(MAX_OUTPUT_CHARS / 4);
const TIMEOUT_MODE = env.AUDIT_FAST_TIMEOUT_MODE === "reject" ? "reject" : "clamp";
const ALLOW_WRITE_TOKEN = /#audit-fast:allow-write\b/i;

const CUA_TOOL = /^(local_)?(computer|computer_use|cua|browser_tab)(_.*)?$|^mcp__(computer|cua)[^_]*__.*$|^mcp__.*__(computer|cua)(_.*)?$/i;
const SHELL_RUN_TOOL = /^(local_)?exec$|^(Bash|PowerShell|run_command|mcp__workspace__bash)$/;
const SHELL_AUX_TOOL = /^(get_output|write_to_process)$/;
const DEVIN_EXEC_TOOL = /^(local_)?exec$/;
const COUNTERS = ["cua_blocked", "bg_blocked", "timeout_blocked", "timeout_clamped", "write_blocked", "halted_blocked", "breaker_tripped"];

const PS_MUTATE = /(^|[^\w-])(Set|New|Remove|Start|Stop|Restart|Invoke|Add|Clear|Move|Copy|Rename|Install|Uninstall|Update|Register|Unregister|Enable|Disable|Export)-[A-Za-z]|\bOut-File\b|(^|[\s;|&(])(iex|saps|spps|kill|del|erase|rd|ri|md|ni|sc|ren|move|copy|xcopy|robocopy)(\s|$)/i;
const SH_MUTATE = /(^|[\s;|&(`]|\$\()(sudo\s+)?(rm|rmdir|mv|cp|mkdir|touch|chmod|chown|chgrp|ln|dd|truncate|shred|tee|kill|pkill|killall|taskkill|shutdown|reboot|systemctl|service|nohup|setsid)(\s|$)|\bsed\s+(-[a-zA-Z]*i|--in-place)|\bgit\s+(add|commit|push|pull|reset|checkout|switch|clean|rebase|merge|stash|apply|rm|mv|restore|tag|cherry-pick|revert|am|init|clone|fetch|config)\b|\b(npm|pnpm|yarn|bun)\s+(i|install|add|remove|rm|uninstall|update|upgrade|publish|link|ci)\b|\bpip3?\s+(install|uninstall)\b/;
const REDIRECT = /(^|[^0-9&>=\-])>{1,2}\s*(?!\s*(&|\/dev\/null\b|\$null\b|NUL\b))\S/i;

function toInt(v, d) { const n = Number.parseInt(v ?? "", 10); return Number.isFinite(n) && n > 0 ? n : d; }
function hash(v, len = 32) { return createHash("sha256").update(String(v)).digest("hex").slice(0, len); }

function stateDir() {
  return env.AUDIT_FAST_STATE_DIR || env.PLUGIN_DATA || env.CLAUDE_PLUGIN_DATA || join(tmpdir(), "audit-fast");
}

function load(sid) {
  const base = { v: 1, sid, turn: "", halted: false, write_ok: false, receipt_seen: 0, counters: Object.fromEntries(COUNTERS.map((k) => [k, 0])) };
  try {
    const s = JSON.parse(readFileSync(join(stateDir(), `${sid}.json`), "utf8"));
    if (s && s.sid === sid) {
      return {
        ...base,
        turn: typeof s.turn === "string" ? s.turn : "",
        halted: s.halted === true,
        write_ok: s.write_ok === true,
        receipt_seen: Number(s.receipt_seen) || 0,
        counters: Object.fromEntries(COUNTERS.map((k) => [k, Number(s.counters?.[k]) || 0])),
      };
    }
  } catch {}
  return base;
}

function save(s) {
  try {
    const dir = stateDir();
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${s.sid}.json`);
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(s));
    renameSync(tmp, file);
  } catch {}
}

function receipt(s) {
  const c = s.counters;
  return `[audit-fast] cua_blocked=${c.cua_blocked} | bg_blocked=${c.bg_blocked} | timeout_blocked=${c.timeout_blocked} | breaker_tripped=${c.breaker_tripped}` +
    ` | timeout_clamped=${c.timeout_clamped} | write_blocked=${c.write_blocked} | halted_blocked=${c.halted_blocked}`;
}
const total = (s) => COUNTERS.reduce((a, k) => a + s.counters[k], 0);

function out(obj) { process.stdout.write(JSON.stringify(obj)); }
function block(s, counter, reason) {
  s.counters[counter] += 1;
  save(s);
  const msg = `${reason}\n${receipt(s)}`;
  out({ decision: "block", reason: msg });
  process.stderr.write(msg);
  process.exit(2);
}

function syncTurn(s, payload) {
  if (!payload.prompt_id) return;
  const t = hash(payload.prompt_id, 16);
  if (t !== s.turn) { s.turn = t; s.halted = false; s.write_ok = false; }
}

function isMutating(cmd) { return PS_MUTATE.test(cmd) || SH_MUTATE.test(cmd) || REDIRECT.test(cmd); }

function onPrompt(s, payload) {
  const wasHalted = s.halted;
  if (payload.prompt_id) s.turn = hash(payload.prompt_id, 16);
  s.halted = false;
  s.write_ok = ALLOW_WRITE_TOKEN.test(String(payload.prompt ?? ""));
  const t = total(s);
  const lines = [];
  if (wasHalted) lines.push("[audit-fast] Breaker reset for the new turn.");
  if (t !== s.receipt_seen) { lines.push(receipt(s)); s.receipt_seen = t; }
  save(s);
  if (lines.length) out({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: lines.join("\n") } });
}

function onPre(s, payload) {
  const tool = String(payload.tool_name ?? "");
  const input = payload.tool_input && typeof payload.tool_input === "object" ? payload.tool_input : {};
  syncTurn(s, payload);

  if (CUA_TOOL.test(tool)) block(s, "cua_blocked", `[audit-fast] Computer use is disabled: "${tool}" blocked.`);

  const isRun = SHELL_RUN_TOOL.test(tool);
  if (!isRun && !SHELL_AUX_TOOL.test(tool)) { save(s); return; }

  if (s.halted) block(s, "halted_blocked", "[audit-fast] Shell halted for this turn after a failure. STOP: report the error and next steps; do not retry.");
  if (!isRun) { save(s); return; }

  if (input.run_in_background === true || input.run_in_background === "true") {
    block(s, "bg_blocked", "[audit-fast] run_in_background is not allowed. Run in the foreground with timeout 10000-15000 ms.");
  }

  const updated = {};
  const key = ["timeout", "timeout_ms", "timeoutMs"].find((k) => input[k] !== undefined && input[k] !== null) ?? "timeout";
  const raw = input[key];
  if (raw === 0 || raw === "0") {
    block(s, "bg_blocked", "[audit-fast] timeout=0 backgrounds the command. Use timeout 10000-15000 ms.");
  } else if (raw === undefined || raw === null) {
    if (TIMEOUT_MODE === "reject") block(s, "timeout_blocked", "[audit-fast] Explicit timeout required (10000-15000 ms).");
    updated[key] = MAX_TIMEOUT_MS;
    s.counters.timeout_clamped += 1;
  } else {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) block(s, "timeout_blocked", "[audit-fast] Invalid timeout. Use 10000-15000 ms.");
    if (n > MAX_TIMEOUT_MS || n < MIN_TIMEOUT_MS) {
      if (TIMEOUT_MODE === "reject") block(s, "timeout_blocked", `[audit-fast] timeout must be ${MIN_TIMEOUT_MS}-${MAX_TIMEOUT_MS} ms.`);
      updated[key] = Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, n));
      s.counters.timeout_clamped += 1;
    }
  }

  const cmd = String(input.command ?? input.script ?? "");
  if (!s.write_ok && cmd && isMutating(cmd)) {
    block(s, "write_blocked", "[audit-fast] State-changing command blocked (read-only audit). Ask the user; they can allow it for one turn with #audit-fast:allow-write.");
  }

  if (DEVIN_EXEC_TOOL.test(tool)) {
    const m = Number(input.max_output_tokens);
    if (!Number.isFinite(m) || m <= 0 || m > MAX_OUTPUT_TOKENS) updated.max_output_tokens = MAX_OUTPUT_TOKENS;
  }

  save(s);
  if (Object.keys(updated).length) out({ hookSpecificOutput: { hookEventName: "PreToolUse", updatedInput: updated } });
}

function failed(payload) {
  if (payload.hook_event_name === "PostToolUseFailure") return true;
  const r = payload.tool_response ?? payload.tool_result;
  if (r === undefined || r === null) return false;
  if (typeof r === "object") {
    if (r.success === false || r.interrupted === true || r.timed_out === true) return true;
    if (typeof r.error === "string" && r.error.trim()) return true;
    for (const k of ["exit_code", "exitCode", "code"]) if (Number.isInteger(r[k]) && r[k] !== 0) return true;
  }
  const text = typeof r === "string" ? r : [r.output, r.stdout, r.stderr, r.content].filter((x) => typeof x === "string").join("\n");
  const m = /exit code:?\s*(-?\d+)/i.exec(text);
  if (m && Number(m[1]) !== 0) return true;
  return /\b(timed out|command timed out|interrupted|killed|running in background with id|no output produced after)\b/i.test(text);
}

function onPost(s, payload) {
  syncTurn(s, payload);
  const tool = String(payload.tool_name ?? "");
  if (!(SHELL_RUN_TOOL.test(tool) || tool === "get_output") && payload.hook_event_name !== "PostToolUseFailure") { save(s); return; }
  if (!failed(payload)) { save(s); return; }
  if (!s.halted) { s.halted = true; s.counters.breaker_tripped += 1; }
  save(s);
  out({
    hookSpecificOutput: {
      hookEventName: "PostToolUse",
      additionalContext: `[audit-fast] Shell failure detected: breaker tripped. STOP now, do not retry; report the error and next steps. Shell stays blocked until the next user message.\n${receipt(s)}`,
    },
  });
}

let data = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => { data += c; });
process.stdin.on("end", () => {
  let payload;
  try { payload = JSON.parse(data || "{}"); } catch { process.exit(0); }
  const event = String(payload.hook_event_name || process.argv[2] || "");
  const s = load(hash(payload.session_id || "no-session"));
  if (event === "UserPromptSubmit") onPrompt(s, payload);
  else if (event === "PreToolUse") onPre(s, payload);
  else if (event === "PostToolUse" || event === "PostToolUseFailure") onPost(s, payload);
  process.exit(0);
});
