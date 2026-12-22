import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DEFAULT_MAX_TIMEOUT_MS = 15000;
const STALE_FILE_MS = 24 * 60 * 60 * 1000;
const STATE_DIR_NAME = "audit-fast-agy-guard";
const STATE_FILE_PATTERN = /^[a-f0-9]{32}\.json$/;
const BLOCKED_TOOL_PATTERN = /^(?:browser_|computer_|computer_use|cua(?:_|$)|gui_|mcp_.*browser)/i;
const SHELL_TOOL_PATTERN = /^(?:run_command|execute_command|bash|powershell|pwsh)$/i;
const FAILURE_OUTPUT_PATTERN = /(?:command exited with code (?!0\b)\d+|exit status (?!0\b)\d+|\[exit code: (?!0\b)\d+\]|timed out after\s+\d+|etimedout|killed by signal|still running after|\[sandbox:|\[stopped:|interrupted)/i;

function resolveMaxTimeoutMs(env) {
  const raw = env && env.AUDIT_FAST_MAX_TIMEOUT_MS;
  if (raw === undefined || raw === null || raw === "") {
    return DEFAULT_MAX_TIMEOUT_MS;
  }
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= 1) {
    return Math.floor(parsed);
  }
  return DEFAULT_MAX_TIMEOUT_MS;
}

function resolveStateDir(options) {
  if (options && typeof options.stateDir === "string" && options.stateDir.length > 0) {
    return options.stateDir;
  }
  return path.join(os.tmpdir(), STATE_DIR_NAME);
}

function getSessionKey(payload) {
  const rawId =
    (payload && typeof payload.conversationId === "string" && payload.conversationId) ||
    (payload && typeof payload.sessionId === "string" && payload.sessionId) ||
    (payload && typeof payload.session_id === "string" && payload.session_id) ||
    "default";
  return crypto.createHash("sha256").update(rawId).digest("hex").slice(0, 32);
}

function getStatePath(stateDir, sessionKey) {
  return path.join(stateDir, `${sessionKey}.json`);
}

function cleanupStaleFiles(stateDir, nowMs) {
  try {
    if (!fs.existsSync(stateDir)) return;
    const entries = fs.readdirSync(stateDir);
    for (const entry of entries) {
      if (!STATE_FILE_PATTERN.test(entry)) continue;
      const fullPath = path.join(stateDir, entry);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isFile() && nowMs - stat.mtimeMs > STALE_FILE_MS) {
          fs.unlinkSync(fullPath);
        }
      } catch {
        // Ignore individual cleanup errors.
      }
    }
  } catch {
    // Ignore read-only or unavailable temp directory.
  }
}

function readBreaker(stateDir, sessionKey, nowMs) {
  try {
    const filePath = getStatePath(stateDir, sessionKey);
    if (!fs.existsSync(filePath)) return false;
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!parsed || parsed.halted !== true) return false;
    if (typeof parsed.at === "number" && nowMs - parsed.at > STALE_FILE_MS) {
      fs.unlinkSync(filePath);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function tripBreaker(stateDir, sessionKey, nowMs) {
  try {
    fs.mkdirSync(stateDir, { recursive: true });
    cleanupStaleFiles(stateDir, nowMs);
    const filePath = getStatePath(stateDir, sessionKey);
    // Store only minimal non-sensitive breaker state (no prompts, commands, or paths).
    fs.writeFileSync(filePath, JSON.stringify({ halted: true, at: nowMs }), "utf8");
  } catch {
    // Fail safely when temp storage is read-only.
  }
}

function resetBreaker(stateDir, sessionKey, nowMs) {
  try {
    cleanupStaleFiles(stateDir, nowMs);
    const filePath = getStatePath(stateDir, sessionKey);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Fail safely when temp storage is read-only.
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function getToolCall(payload) {
  if (isObject(payload.toolCall)) {
    return {
      name: typeof payload.toolCall.name === "string" ? payload.toolCall.name : "",
      args: isObject(payload.toolCall.args) ? payload.toolCall.args : {},
    };
  }
  return {
    name: typeof payload.tool_name === "string" ? payload.tool_name : "",
    args: isObject(payload.tool_input) ? payload.tool_input : {},
  };
}

function isBackgroundCall(args) {
  return (
    args.IsDaemon === true ||
    args.isDaemon === true ||
    args.run_in_background === true ||
    args.runInBackground === true ||
    args.background === true
  );
}

function extractTimeoutMs(args) {
  const candidates = [
    args.WaitMsBeforeAsync,
    args.waitMsBeforeAsync,
    args.timeoutMs,
    args.timeout_ms,
    args.timeout,
  ];
  for (const value of candidates) {
    if (value !== undefined) {
      return value;
    }
  }
  return undefined;
}

function isValidTimeoutMs(value, maxTimeoutMs) {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= maxTimeoutMs;
}

function isNotificationTimeoutTooHigh(args, maxTimeoutMs) {
  const seconds = args.NotificationTimeoutSeconds;
  if (seconds === undefined) return false;
  return typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0 || seconds * 1000 > maxTimeoutMs;
}

function detectToolFailure(payload) {
  if (typeof payload.error === "string" && payload.error.trim().length > 0) {
    return true;
  }
  if (payload.isError === true || payload.is_error === true) {
    return true;
  }
  const exitCode = payload.exitCode ?? payload.exit_code;
  if (typeof exitCode === "number" && Number.isFinite(exitCode) && exitCode !== 0) {
    return true;
  }
  const textCandidates = [payload.result, payload.output, payload.toolResponse];
  for (const item of textCandidates) {
    if (typeof item === "string" && FAILURE_OUTPUT_PATTERN.test(item)) {
      return true;
    }
    if (isObject(item) && typeof item.text === "string" && FAILURE_OUTPUT_PATTERN.test(item.text)) {
      return true;
    }
    if (isObject(item) && typeof item.exitCode === "number" && item.exitCode !== 0) {
      return true;
    }
  }
  return false;
}

function deny(reason) {
  return { decision: "deny", reason };
}

export function handleHookPayload(payload, options = {}) {
  if (!isObject(payload)) {
    return {};
  }

  const env = options.env || process.env;
  const maxTimeoutMs = resolveMaxTimeoutMs(env);
  const stateDir = resolveStateDir(options);
  const nowMs = typeof options.nowMs === "number" ? options.nowMs : Date.now();
  const sessionKey = getSessionKey(payload);
  const eventName =
    (typeof payload.hookEventName === "string" && payload.hookEventName) ||
    (typeof payload.hook_event_name === "string" && payload.hook_event_name) ||
    "";

  if (eventName === "SessionStart" || eventName === "UserPromptSubmit") {
    resetBreaker(stateDir, sessionKey, nowMs);
    return {};
  }

  if (eventName === "PreInvocation") {
    if (payload.invocationNum === 0) {
      resetBreaker(stateDir, sessionKey, nowMs);
    }
    return {};
  }

  if (eventName === "PostToolUse" || eventName === "PostToolUseFailure") {
    const tool = getToolCall(payload);
    if (SHELL_TOOL_PATTERN.test(tool.name)) {
      if (eventName === "PostToolUseFailure" || detectToolFailure(payload)) {
        tripBreaker(stateDir, sessionKey, nowMs);
      }
    }
    return {};
  }

  if (eventName === "PreToolUse") {
    const tool = getToolCall(payload);
    if (BLOCKED_TOOL_PATTERN.test(tool.name)) {
      return deny(
        "[audit-fast] Browser and GUI automation tools are blocked. Use read-only file and search tools instead.",
      );
    }

    if (!SHELL_TOOL_PATTERN.test(tool.name)) {
      return { decision: "allow" };
    }

    if (readBreaker(stateDir, sessionKey, nowMs)) {
      return deny(
        "[audit-fast] STOP: A shell command already failed or timed out in this turn. Do not retry in a loop — report the error and next steps.",
      );
    }

    if (isBackgroundCall(tool.args)) {
      return deny(
        "[audit-fast] Background jobs are blocked. Run a foreground read-only command with an explicit timeout.",
      );
    }

    const timeoutMs = extractTimeoutMs(tool.args);
    if (!isValidTimeoutMs(timeoutMs, maxTimeoutMs)) {
      return deny(
        `[audit-fast] Shell timeout must be an explicit number between 1 and ${maxTimeoutMs} ms (recommended: 10000-15000 ms).`,
      );
    }

    if (isNotificationTimeoutTooHigh(tool.args, maxTimeoutMs)) {
      return deny(
        `[audit-fast] NotificationTimeoutSeconds must be between 1 and ${Math.floor(maxTimeoutMs / 1000)} seconds.`,
      );
    }

    return { decision: "allow" };
  }

  return {};
}

export function processRawInput(rawInput, options = {}) {
  try {
    if (typeof rawInput !== "string" || rawInput.trim().length === 0) {
      return {};
    }
    const parsed = JSON.parse(rawInput);
    return handleHookPayload(parsed, options);
  } catch {
    return {};
  }
}

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(data);
    };
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", finish);
    process.stdin.on("error", finish);
  });
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  return path.basename(process.argv[1]) === "guard.mjs";
}

if (isExecutedDirectly()) {
  const raw = await readStdin();
  const result = processRawInput(raw);
  process.stdout.write(`${JSON.stringify(result)}\n`);
}
