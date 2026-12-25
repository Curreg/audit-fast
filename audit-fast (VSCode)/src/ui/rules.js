export const AUDIT_RULES = [
  { id: 'json-syntax', severity: 'error', description: 'JSON/JSONC syntax errors reported by jsonc-parser.' },
  { id: 'yaml-syntax', severity: 'error', description: 'YAML syntax errors, duplicate keys, alias expansion, and size or depth limit violations.' },
  { id: 'missing-file-reference', severity: 'warning', description: 'Local file references in Markdown and structured files that do not resolve inside the visible workspace.' },
  { id: 'locale-keys', severity: 'warning', description: 'Keys present in some sibling locale files but missing from others. Requires at least two parsed files in the same folder, so single-file audits cannot detect sibling drift.' },
  { id: 'config-keys', severity: 'warning', description: 'Keys present in some sibling configuration files but missing from others. Requires at least two parsed files in the same folder, so single-file audits cannot detect sibling drift.' },
  { id: 'local-user-path', severity: 'warning', description: 'Absolute user-profile paths that may expose a local account name. Values are redacted.' },
  { id: 'possible-secret', severity: 'warning', description: 'Values resembling credentials or known token formats. Values are redacted.' },
  { id: 'private-key', severity: 'error', description: 'Private-key markers such as BEGIN PRIVATE KEY blocks. Key contents are never included.' },
  { id: 'debug-log', severity: 'info', description: 'Debug log files that may contain sensitive runtime data.' },
  { id: 'long-line', severity: 'info', description: 'Lines longer than 2000 characters; only the first 2000 characters are scanned.' }
];

export function formatRulesMarkdown() {
  const lines = [
    '# Audit Fast Rules',
    '',
    '| Rule | Severity | Description |',
    '| --- | --- | --- |'
  ];
  for (const rule of AUDIT_RULES) {
    lines.push(`| \`${rule.id}\` | ${rule.severity} | ${rule.description} |`);
  }
  lines.push('', 'Audit Fast is read-only: it never modifies files, makes no network requests, and never reports matched secret values.');
  return lines.join('\n');
}
