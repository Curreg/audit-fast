const DIAGNOSTIC_SEVERITY = {
  error: 'error',
  warning: 'warning',
  info: 'information',
  H: 'error',
  M: 'warning',
  L: 'information'
};

export function toDiagnosticSeverity(severity) {
  return DIAGNOSTIC_SEVERITY[severity] ?? 'information';
}

export function diagnosticRange(issue) {
  const line = Math.max(0, (issue.line ?? 1) - 1);
  return { startLine: line, startCharacter: 0, endLine: line, endCharacter: 0 };
}

export function buildDiagnostic(issue) {
  const range = diagnosticRange(issue);
  const detail = issue.message ? ` ${issue.message}` : '';
  return {
    severity: toDiagnosticSeverity(issue.severity),
    message: `${issue.ruleId}:${detail}`.trim(),
    range
  };
}

export function countBySeverityLetter(issues) {
  const counts = { H: 0, M: 0, L: 0 };
  const letterFor = { error: 'H', warning: 'M', info: 'L' };
  for (const issue of issues ?? []) {
    counts[letterFor[issue.severity] ?? 'M'] += 1;
  }
  return counts;
}
