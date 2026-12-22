const DEFAULT_MAX_TIMEOUT_MS = 15000;

const MUTATING_PATTERNS = [
  { label: 'pwsh_set', re: /\bset-(?:item|content|location|variable|acl|executionpolicy)\b/i },
  { label: 'pwsh_new', re: /\bnew-(?:item|object|module)\b/i },
  { label: 'pwsh_remove', re: /\bremove-(?:item|module|variable)\b/i },
  { label: 'pwsh_process', re: /\b(?:start|stop|restart)-(?:process|service|job)\b/i },
  { label: 'pwsh_fs_write', re: /\b(?:copy|move|rename|clear|add|out)-(?:item|content|file)\b/i },
  { label: 'pwsh_exec', re: /\b(?:invoke-expression|iex)\b/i },
  { label: 'posix_destructive', re: /(?:^|[;&|]\s*)(?:rm|mv|cp|chmod|chown|sudo|dd|mkfs|shutdown|reboot|nohup)\b/i },
  { label: 'pipe_to_shell', re: /\b(?:curl|wget)\b[^|]*\|\s*(?:sh|bash|zsh|pwsh|powershell)\b/i },
  { label: 'bg_ampersand', re: /&\s*$/ }
];

export function checkShellCommandPolicy({
  command = '',
  timeout_ms,
  run_in_background = false,
  max_timeout_ms = DEFAULT_MAX_TIMEOUT_MS,
  allow_mutating = false
} = {}) {
  const checks = [];
  let allowed = true;
  let action = 'allow';
  let reason = 'Command complies with Audit Fast read-only fail-fast policy.';

  const maxMs =
    typeof max_timeout_ms === 'number' && Number.isFinite(max_timeout_ms) && max_timeout_ms > 0
      ? Math.floor(max_timeout_ms)
      : DEFAULT_MAX_TIMEOUT_MS;

  if (run_in_background === true) {
    allowed = false;
    action = 'block_background';
    reason = 'Background jobs are disabled by Audit Fast policy.';
    checks.push({ rule: 'no_background', passed: false, detail: 'run_in_background=true' });
  } else {
    checks.push({ rule: 'no_background', passed: true, detail: 'foreground' });
  }

  if (
    typeof timeout_ms !== 'number' ||
    !Number.isFinite(timeout_ms) ||
    timeout_ms < 1 ||
    timeout_ms > maxMs
  ) {
    if (allowed) {
      allowed = false;
      action = 'block_timeout';
      reason = `timeout_ms must be a finite number between 1 and ${maxMs}.`;
    }
    checks.push({
      rule: 'timeout_bounds',
      passed: false,
      detail: `timeout_ms=${String(timeout_ms)} (allowed: 1..${maxMs})`
    });
  } else {
    checks.push({
      rule: 'timeout_bounds',
      passed: true,
      detail: `timeout_ms=${timeout_ms} <= ${maxMs}`
    });
  }

  const cmd = String(command ?? '').trim();
  if (!cmd) {
    if (allowed) {
      allowed = false;
      action = 'block_empty';
      reason = 'Empty command string.';
    }
    checks.push({ rule: 'non_empty', passed: false, detail: 'empty command' });
  } else if (!allow_mutating) {
    const hits = MUTATING_PATTERNS.filter((p) => p.re.test(cmd)).map((p) => p.label);
    if (hits.length > 0) {
      if (allowed) {
        allowed = false;
        action = 'block_mutating';
        reason = `Mutating or background-style pattern detected (${hits.join(', ')}). Explicit user approval is required.`;
      }
      checks.push({ rule: 'read_only_command', passed: false, detail: hits.join(', ') });
    } else {
      checks.push({ rule: 'read_only_command', passed: true, detail: 'no mutating patterns matched' });
    }
  }

  const failCount = checks.filter((c) => !c.passed).length;
  const receipt = `[audit-fast] scope=1_command | issues=${failCount} | retries=0 | edits=0 | status=${allowed ? 'ok' : 'stopped'}`;

  return {
    mode: 'static_dry_run_validator',
    note: 'Validates command policy only; MCP servers do not hook Zed built-in terminal execution.',
    allowed,
    action,
    reason,
    checks,
    receipt
  };
}
