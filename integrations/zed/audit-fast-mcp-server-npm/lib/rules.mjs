export const AUDIT_FAST_RULES = {
  readOrder: [
    'Read-only file/search tools (batch independent reads in parallel in one turn)',
    'Optional local memory / graph MCP tools if configured',
    'Shell command only as a last resort'
  ],
  timeoutLimitMs: {
    min: 1,
    max: 15000,
    recommended: '10000-15000'
  },
  retryRule:
    'Single-failure circuit breaker: if a shell command fails, exits non-zero, or times out once, STOP immediately—no retries or background jobs.',
  readOnlyBoundary:
    'Read-only by default for questions, reviews, and audits. Do not modify files, configs, or runtime state without explicit user approval.',
  guiPolicy:
    'Disable GUI / Computer Use automation for file audits; inspect text, configs, and logs via non-GUI read tools.',
  excludedFiles: ['PDFs', 'images', 'binary artifacts', 'node_modules', '.git'],
  outputStyle:
    'Concise bullet points or tables with evidence, minimal filler, and a single-line [audit-fast] receipt.'
};

export function buildAgentsMd() {
  return [
    '# Audit Fast — Project Rules',
    '',
    '1. **No GUI / Computer Use:** inspect files and status via read-only tools or MCP servers only.',
    '2. **Read order (batch in parallel):** file read/search tools -> optional memory/graph MCP -> shell last.',
    '3. **Shell fail-fast:** read-only verbs only by default; explicit timeout `1-15000 ms` (recommended `10000-15000 ms`); never run background jobs.',
    '4. **Stop after 1 failure:** on non-zero exit, hang, or timeout, STOP immediately and report evidence + next step. Do not retry loop.',
    '5. **Read-only boundary:** do not edit files, configs, or state when asked for an audit, question, or cross-check.',
    '6. **Output format:** concise bullets/tables ending with `[audit-fast] scope=<items> | issues=<count> | retries=0 | edits=0 | status=<ok|stopped>`.',
    ''
  ].join('\n');
}
