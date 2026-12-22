import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const GUARD = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "guard.mjs");
const STATE = mkdtempSync(join(tmpdir(), "audit-fast-test-"));
let n = 0;
const newSession = () => `sess-${process.pid}-${++n}`;

function run(event, payload, extraEnv = {}) {
  const r = spawnSync(process.execPath, [GUARD, event], {
    input: JSON.stringify({ hook_event_name: event, ...payload }),
    env: { ...process.env, AUDIT_FAST_STATE_DIR: STATE, ...extraEnv },
    encoding: "utf8",
  });
  let json = null;
  try { json = r.stdout ? JSON.parse(r.stdout) : null; } catch {}
  return { code: r.status, json, stdout: r.stdout, stderr: r.stderr };
}
const pre = (sid, pid, tool_name, tool_input = {}, env) => run("PreToolUse", { session_id: sid, prompt_id: pid, tool_name, tool_input }, env);
const post = (sid, pid, tool_name, tool_response, tool_input = {}) => run("PostToolUse", { session_id: sid, prompt_id: pid, tool_name, tool_input, tool_response });
const prompt = (sid, pid, text = "audit") => run("UserPromptSubmit", { session_id: sid, prompt_id: pid, prompt: text });
const ok = { success: true, output: "fine\n\nExit code: 0", error: null };

test("CUA / computer tools are blocked", () => {
  const sid = newSession();
  for (const tool of ["computer", "computer_use", "cua_click", "local_computer", "browser_tab", "local_browser_tab", "mcp__computer-use__screenshot"]) {
    const r = pre(sid, "p1", tool, { action: "screenshot" });
    assert.equal(r.code, 2, tool);
    assert.equal(r.json.decision, "block");
    assert.match(r.json.reason, /Computer use is disabled/);
  }
  assert.equal(pre(sid, "p1", "read", { file_path: "a.json" }).code, 0);
});

test("background shell job is blocked (Devin exec + Claude Bash)", () => {
  const sid = newSession();
  for (const tool of ["exec", "Bash", "PowerShell"]) {
    const r = pre(sid, "p1", tool, { command: "ls", run_in_background: true, timeout: 12000 });
    assert.equal(r.code, 2);
    assert.match(r.json.reason, /run_in_background/);
  }
  const z = pre(sid, "p1", "exec", { command: "ls", timeout: 0 });
  assert.equal(z.code, 2);
  assert.match(z.json.reason, /bg_blocked=4/);
});

test("timeout > 15000 ms is clamped (default) and rejected in reject mode", () => {
  const sid = newSession();
  const r = pre(sid, "p1", "exec", { command: "ls", timeout: 60000 });
  assert.equal(r.code, 0);
  assert.equal(r.json.hookSpecificOutput.hookEventName, "PreToolUse");
  assert.equal(r.json.hookSpecificOutput.updatedInput.timeout, 15000);
  const low = pre(sid, "p1", "exec", { command: "ls", timeout: 500 });
  assert.equal(low.json.hookSpecificOutput.updatedInput.timeout, 10000);
  const rej = pre(sid, "p1", "exec", { command: "ls", timeout: 60000 }, { AUDIT_FAST_TIMEOUT_MODE: "reject" });
  assert.equal(rej.code, 2);
  assert.match(rej.json.reason, /timeout must be 10000-15000 ms/);
});

test("missing timeout does not break shell: Devin native field is injected", () => {
  const sid = newSession();
  const r = pre(sid, "p1", "exec", { command: "Get-ChildItem", shell_flavor: "powershell" }, { BASH_DEFAULT_TIMEOUT_MS: "", BASH_MAX_TIMEOUT_MS: "" });
  assert.equal(r.code, 0);
  assert.deepEqual(r.json.hookSpecificOutput.updatedInput, { timeout: 15000, max_output_tokens: 2048 });
  const inRange = pre(sid, "p1", "exec", { command: "ls", timeout: 12000, max_output_tokens: 1000 });
  assert.equal(inRange.code, 0);
  assert.equal(inRange.stdout, "");
});

test("output cap: exec max_output_tokens capped to ~8192 chars", () => {
  const sid = newSession();
  const r = pre(sid, "p1", "exec", { command: "cat big.log", timeout: 12000, max_output_tokens: 50000 });
  assert.equal(r.json.hookSpecificOutput.updatedInput.max_output_tokens, 2048);
  const r2 = pre(sid, "p1", "exec", { command: "cat big.log", timeout: 12000 }, { BASH_MAX_OUTPUT_LENGTH: "4000" });
  assert.equal(r2.json.hookSpecificOutput.updatedInput.max_output_tokens, 1000);
});

test("state-changing commands blocked; read-only verbs allowed; opt-in per turn", () => {
  const sid = newSession();
  prompt(sid, "p1", "audit configs");
  for (const cmd of ["Get-ChildItem -Recurse", "Select-String -Pattern x a.txt", "Measure-Object", "Test-Path a", "rg foo", "git status", "ls 2>&1", "cat a > /dev/null"]) {
    assert.equal(pre(sid, "p1", "exec", { command: cmd, timeout: 12000 }).code, 0, cmd);
  }
  for (const cmd of ["Remove-Item a.txt", "Set-Content a b", "Start-Process x", "Invoke-Expression y", "rm -rf build", "git push", "echo x > a.txt", "npm install"]) {
    assert.equal(pre(sid, "p1", "exec", { command: cmd, timeout: 12000 }).code, 2, cmd);
  }
  prompt(sid, "p2", "please delete it #audit-fast:allow-write");
  assert.equal(pre(sid, "p2", "exec", { command: "Remove-Item a.txt", timeout: 12000 }).code, 0);
  prompt(sid, "p3", "next");
  assert.equal(pre(sid, "p3", "exec", { command: "Remove-Item a.txt", timeout: 12000 }).code, 2);
});

test("1st failure trips breaker; next shell call same turn blocked; new turn resets", () => {
  const sid = newSession();
  prompt(sid, "t1");
  assert.equal(post(sid, "t1", "exec", ok).stdout, "");
  const f = post(sid, "t1", "exec", { success: false, output: "boom\n\nExit code: 1", error: null });
  assert.equal(f.code, 0);
  assert.match(f.json.hookSpecificOutput.additionalContext, /breaker tripped/);
  assert.match(f.json.hookSpecificOutput.additionalContext, /breaker_tripped=1/);
  const b = pre(sid, "t1", "exec", { command: "ls", timeout: 12000 });
  assert.equal(b.code, 2);
  assert.match(b.json.reason, /halted/);
  assert.equal(pre(sid, "t1", "get_output", { shell_id: "x" }).code, 2);
  assert.equal(pre(sid, "t1", "read", { file_path: "a" }).code, 0, "read-only tools stay available");
  const p = prompt(sid, "t2");
  assert.match(p.json.hookSpecificOutput.additionalContext, /Breaker reset/);
  assert.equal(pre(sid, "t2", "exec", { command: "ls", timeout: 12000 }).code, 0);
});

test("failure variants: timeout, interrupted, error, Claude PostToolUseFailure", () => {
  const cases = [
    { success: true, output: "partial\nCommand timed out after 15000ms", error: null },
    { interrupted: true, stdout: "", stderr: "" },
    { success: false, output: "", error: "spawn failed" },
    { exit_code: 127 },
  ];
  for (const resp of cases) {
    const sid = newSession();
    post(sid, "t1", "exec", resp);
    assert.equal(pre(sid, "t1", "exec", { command: "ls", timeout: 12000 }).code, 2, JSON.stringify(resp));
  }
  const sid = newSession();
  run("PostToolUseFailure", { session_id: sid, prompt_id: "t1", tool_name: "Bash", tool_input: {}, error: "x" });
  assert.equal(pre(sid, "t1", "Bash", { command: "ls", timeout: 12000 }).code, 2);
});

test("fallback per-turn reset via prompt_id when UserPromptSubmit does not fire", () => {
  const sid = newSession();
  post(sid, "t1", "exec", { success: false, output: "Exit code: 2", error: null });
  assert.equal(pre(sid, "t1", "exec", { command: "ls", timeout: 12000 }).code, 2);
  assert.equal(pre(sid, "t2", "exec", { command: "ls", timeout: 12000 }).code, 0);
});

test("privacy: state holds only hashes, booleans, counters", () => {
  const sid = newSession();
  prompt(sid, "t1", "secret prompt sk-123 C:\\Users\\me");
  pre(sid, "t1", "exec", { command: "cat C:\\Users\\me\\secret.txt > out.txt", timeout: 99999 });
  for (const f of readdirSync(STATE)) {
    const raw = readFileSync(join(STATE, f), "utf8");
    assert.doesNotMatch(raw, /secret|sk-123|Users|sess-|cat /);
    const s = JSON.parse(raw);
    assert.deepEqual(Object.keys(s).sort(), ["counters", "halted", "receipt_seen", "sid", "turn", "v", "write_ok"]);
    assert.match(s.sid, /^[0-9a-f]{32}$/);
    for (const v of Object.values(s.counters)) assert.equal(typeof v, "number");
  }
});

test("malformed stdin fails open without crashing", () => {
  const r = spawnSync(process.execPath, [GUARD, "PreToolUse"], { input: "not json", encoding: "utf8", env: { ...process.env, AUDIT_FAST_STATE_DIR: STATE } });
  assert.equal(r.status, 0);
});
