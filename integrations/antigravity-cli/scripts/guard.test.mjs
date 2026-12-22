import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { handleHookPayload, processRawInput } from "./guard.mjs";

const tempDirs = [];

function makeStateDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "audit-fast-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors.
    }
  }
});

describe("audit-fast guard", () => {
  it("blocks browser and GUI automation tools", () => {
    const stateDir = makeStateDir();
    for (const toolName of ["browser_navigate", "browser_click", "computer_use", "cua_run_code", "gui_click", "mcp_browser_open"]) {
      const res = handleHookPayload(
        {
          hookEventName: "PreToolUse",
          conversationId: "sess-1",
          toolCall: { name: toolName, args: {} },
        },
        { stateDir },
      );
      assert.equal(res.decision, "deny", `expected ${toolName} to be denied`);
      assert.match(res.reason, /\[audit-fast\]/);
    }
  });

  it("blocks background jobs", () => {
    const stateDir = makeStateDir();
    const daemonRes = handleHookPayload(
      {
        hookEventName: "PreToolUse",
        conversationId: "sess-bg",
        toolCall: {
          name: "run_command",
          args: { CommandLine: "echo hi", WaitMsBeforeAsync: 5000, IsDaemon: true },
        },
      },
      { stateDir },
    );
    assert.equal(daemonRes.decision, "deny");

    const bgRes = handleHookPayload(
      {
        hookEventName: "PreToolUse",
        conversationId: "sess-bg",
        toolCall: {
          name: "run_command",
          args: { CommandLine: "echo hi", WaitMsBeforeAsync: 5000, run_in_background: true },
        },
      },
      { stateDir },
    );
    assert.equal(bgRes.decision, "deny");
  });

  it("blocks timeout above 15000 ms and respects AUDIT_FAST_MAX_TIMEOUT_MS", () => {
    const stateDir = makeStateDir();
    const over = handleHookPayload(
      {
        hookEventName: "PreToolUse",
        conversationId: "sess-timeout",
        toolCall: {
          name: "run_command",
          args: { CommandLine: "echo hi", WaitMsBeforeAsync: 20000 },
        },
      },
      { stateDir, env: {} },
    );
    assert.equal(over.decision, "deny");

    const allowedByOverride = handleHookPayload(
      {
        hookEventName: "PreToolUse",
        conversationId: "sess-timeout",
        toolCall: {
          name: "run_command",
          args: { CommandLine: "echo hi", WaitMsBeforeAsync: 20000 },
        },
      },
      { stateDir, env: { AUDIT_FAST_MAX_TIMEOUT_MS: "25000" } },
    );
    assert.equal(allowedByOverride.decision, "allow");

    const notifyTooHigh = handleHookPayload(
      {
        hookEventName: "PreToolUse",
        conversationId: "sess-timeout",
        toolCall: {
          name: "run_command",
          args: { CommandLine: "echo hi", WaitMsBeforeAsync: 5000, NotificationTimeoutSeconds: 20 },
        },
      },
      { stateDir, env: {} },
    );
    assert.equal(notifyTooHigh.decision, "deny");
  });

  it("blocks missing or invalid timeouts", () => {
    const stateDir = makeStateDir();
    for (const args of [
      { CommandLine: "echo hi" },
      { CommandLine: "echo hi", WaitMsBeforeAsync: 0 },
      { CommandLine: "echo hi", WaitMsBeforeAsync: -100 },
      { CommandLine: "echo hi", WaitMsBeforeAsync: "5000" },
      { CommandLine: "echo hi", WaitMsBeforeAsync: Number.NaN },
    ]) {
      const res = handleHookPayload(
        {
          hookEventName: "PreToolUse",
          conversationId: "sess-invalid",
          toolCall: { name: "run_command", args },
        },
        { stateDir, env: {} },
      );
      assert.equal(res.decision, "deny");
    }
  });

  it("allows valid shell commands and non-shell read tools", () => {
    const stateDir = makeStateDir();
    const shellRes = handleHookPayload(
      {
        hookEventName: "PreToolUse",
        conversationId: "sess-ok",
        toolCall: {
          name: "run_command",
          args: { CommandLine: "node --version", WaitMsBeforeAsync: 10000 },
        },
      },
      { stateDir, env: {} },
    );
    assert.equal(shellRes.decision, "allow");

    const readRes = handleHookPayload(
      {
        hookEventName: "PreToolUse",
        conversationId: "sess-ok",
        toolCall: { name: "read_file", args: { Path: "README.md" } },
      },
      { stateDir, env: {} },
    );
    assert.equal(readRes.decision, "allow");
  });

  it("trips breaker on PostToolUse error or failure output and blocks retries", () => {
    const stateDir = makeStateDir();
    const postErr = handleHookPayload(
      {
        hookEventName: "PostToolUse",
        conversationId: "sess-trip",
        toolCall: { name: "run_command", args: { CommandLine: "false" } },
        error: "exit status 1",
      },
      { stateDir },
    );
    assert.deepEqual(postErr, {});

    const blocked = handleHookPayload(
      {
        hookEventName: "PreToolUse",
        conversationId: "sess-trip",
        toolCall: { name: "run_command", args: { CommandLine: "echo retry", WaitMsBeforeAsync: 5000 } },
      },
      { stateDir },
    );
    assert.equal(blocked.decision, "deny");
    assert.match(blocked.reason, /STOP/);

    // Verify another session is unaffected.
    const otherSession = handleHookPayload(
      {
        hookEventName: "PreToolUse",
        conversationId: "sess-other",
        toolCall: { name: "run_command", args: { CommandLine: "echo ok", WaitMsBeforeAsync: 5000 } },
      },
      { stateDir },
    );
    assert.equal(otherSession.decision, "allow");

    // Verify state file holds only minimal metadata.
    const files = fs.readdirSync(stateDir);
    assert.equal(files.length, 1);
    assert.match(files[0], /^[a-f0-9]{32}\.json$/);
    const saved = JSON.parse(fs.readFileSync(path.join(stateDir, files[0]), "utf8"));
    assert.deepEqual(Object.keys(saved).sort(), ["at", "halted"]);
  });

  it("trips breaker on timeout text output and resets only on SessionStart or PreInvocation(0)", () => {
    const stateDir = makeStateDir();
    handleHookPayload(
      {
        hookEventName: "PostToolUse",
        conversationId: "sess-reset",
        toolCall: { name: "run_command", args: {} },
        result: "Command timed out after 15000 ms",
      },
      { stateDir },
    );

    // Mid-turn model call (invocationNum: 1) must NOT clear breaker.
    handleHookPayload(
      {
        hookEventName: "PreInvocation",
        conversationId: "sess-reset",
        invocationNum: 1,
      },
      { stateDir },
    );
    const stillBlocked = handleHookPayload(
      {
        hookEventName: "PreToolUse",
        conversationId: "sess-reset",
        toolCall: { name: "run_command", args: { CommandLine: "echo retry", WaitMsBeforeAsync: 5000 } },
      },
      { stateDir },
    );
    assert.equal(stillBlocked.decision, "deny");

    // Start of next user turn (invocationNum: 0) MUST clear breaker.
    handleHookPayload(
      {
        hookEventName: "PreInvocation",
        conversationId: "sess-reset",
        invocationNum: 0,
      },
      { stateDir },
    );
    const clearedByTurn = handleHookPayload(
      {
        hookEventName: "PreToolUse",
        conversationId: "sess-reset",
        toolCall: { name: "run_command", args: { CommandLine: "echo ok", WaitMsBeforeAsync: 5000 } },
      },
      { stateDir },
    );
    assert.equal(clearedByTurn.decision, "allow");

    // Trip again and clear with SessionStart.
    handleHookPayload(
      {
        hookEventName: "PostToolUse",
        conversationId: "sess-reset",
        toolCall: { name: "run_command", args: {} },
        error: "exit status 2",
      },
      { stateDir },
    );
    handleHookPayload(
      {
        hookEventName: "SessionStart",
        conversationId: "sess-reset",
      },
      { stateDir },
    );
    const clearedBySession = handleHookPayload(
      {
        hookEventName: "PreToolUse",
        conversationId: "sess-reset",
        toolCall: { name: "run_command", args: { CommandLine: "echo ok", WaitMsBeforeAsync: 5000 } },
      },
      { stateDir },
    );
    assert.equal(clearedBySession.decision, "allow");
  });

  it("cleans up stale state files older than 24 hours", () => {
    const stateDir = makeStateDir();
    const staleName = "0123456789abcdef0123456789abcdef.json";
    const stalePath = path.join(stateDir, staleName);
    fs.writeFileSync(stalePath, JSON.stringify({ halted: true, at: 1000 }), "utf8");
    const oldTime = new Date(Date.now() - 25 * 60 * 60 * 1000);
    fs.utimesSync(stalePath, oldTime, oldTime);

    handleHookPayload(
      { hookEventName: "SessionStart", conversationId: "sess-clean" },
      { stateDir, nowMs: Date.now() },
    );
    assert.equal(fs.existsSync(stalePath), false);
  });

  it("handles empty or malformed stdin safely without throwing", () => {
    const stateDir = makeStateDir();
    assert.deepEqual(processRawInput("", { stateDir }), {});
    assert.deepEqual(processRawInput("   \n ", { stateDir }), {});
    assert.deepEqual(processRawInput("{bad-json", { stateDir }), {});
    assert.deepEqual(processRawInput("[]", { stateDir }), {});
    assert.deepEqual(processRawInput("null", { stateDir }), {});
  });
});
