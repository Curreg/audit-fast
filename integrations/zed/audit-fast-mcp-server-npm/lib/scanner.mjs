import fs from 'node:fs';
import path from 'node:path';

const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  'target',
  'dist',
  'build',
  'coverage',
  '.next'
]);

const EXCLUDED_EXTS = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico',
  '.zip', '.tgz', '.gz', '.exe', '.dll', '.wasm', '.toe', '.tox',
  '.mp4', '.mov', '.mp3', '.wav', '.woff', '.woff2', '.lock'
]);

const FORBIDDEN_FILENAMES = new Set(['probe.log', '.env', '.env.local']);

const LEAK_PATTERNS = [
  { severity: 'HIGH', code: 'secret_sk_token', re: /\bsk-[A-Za-z0-9_-]{16,}\b/g },
  { severity: 'HIGH', code: 'secret_gh_token', re: /\b(?:ghp|gho|github_pat)_[A-Za-z0-9_]{16,}\b/g },
  { severity: 'HIGH', code: 'secret_aws_key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  {
    severity: 'HIGH',
    code: 'secret_assignment',
    re: /\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|password|client[_-]?secret)\s*[:=]\s*["']?[A-Za-z0-9_./+=-]{8,}/gi
  },
  { severity: 'MEDIUM', code: 'path_windows_user', re: /[A-Za-z]:\\Users\\[^\\\s"'`<>|]+/g },
  { severity: 'MEDIUM', code: 'path_posix_home', re: /(?:\/Users\/[^/\s"'`]+|\/home\/[^/\s"'`]+)/g }
];

function maskValue(raw) {
  if (!raw || raw.length <= 6) return '<redacted>';
  return `${raw.slice(0, 4)}***<redacted>`;
}

function safeResolve(rootDir, targetPath) {
  const root = path.resolve(rootDir);
  const resolved = path.resolve(root, targetPath || '.');
  const rel = path.relative(root, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path escapes workspace root: ${targetPath}`);
  }
  return { root, resolved };
}

function collectFiles(rootDir, targets, maxFiles) {
  const root = path.resolve(rootDir);
  const seen = new Set();
  const files = [];
  const startPaths = Array.isArray(targets) && targets.length > 0 ? targets : ['.'];

  function walk(absPath) {
    if (files.length >= maxFiles) return;
    let stat;
    try {
      stat = fs.lstatSync(absPath);
    } catch {
      return;
    }
    if (stat.isSymbolicLink()) return;

    if (stat.isDirectory()) {
      const base = path.basename(absPath);
      if (EXCLUDED_DIRS.has(base)) return;
      let entries;
      try {
        entries = fs.readdirSync(absPath).sort();
      } catch {
        return;
      }
      for (const entry of entries) {
        if (files.length >= maxFiles) break;
        walk(path.join(absPath, entry));
      }
      return;
    }

    if (!stat.isFile()) return;
    const ext = path.extname(absPath).toLowerCase();
    const base = path.basename(absPath);
    if (EXCLUDED_EXTS.has(ext) && !FORBIDDEN_FILENAMES.has(base)) return;
    if (seen.has(absPath)) return;
    seen.add(absPath);
    files.push(absPath);
  }

  for (const t of startPaths) {
    const { resolved } = safeResolve(root, t);
    walk(resolved);
  }
  return { root, files };
}

export function formatReceipt({ scope, issues, retries = 0, edits = 0, status = 'ok' }) {
  const list = Array.isArray(issues) ? issues : [];
  const high = list.filter((i) => i.severity === 'HIGH').length;
  const med = list.filter((i) => i.severity === 'MEDIUM').length;
  const low = list.filter((i) => i.severity === 'LOW').length;
  const count = list.length > 0 ? `${list.length} (${high}H/${med}M/${low}L)` : '0';
  return `[audit-fast] scope=${scope} | issues=${count} | retries=${retries} | edits=${edits} | status=${status}`;
}

function validateConfigContent(relPath, content) {
  const ext = path.extname(relPath).toLowerCase();
  const issues = [];

  if (ext === '.json') {
    try {
      JSON.parse(content);
    } catch (err) {
      issues.push({
        file: relPath,
        severity: 'HIGH',
        code: 'json_parse_error',
        validation: 'strict',
        message: err instanceof Error ? err.message : String(err)
      });
    }
    return issues;
  }

  const lines = content.split(/\r?\n/);
  if (ext === '.yml' || ext === '.yaml') {
    const topKeys = new Set();
    lines.forEach((line, idx) => {
      if (/^\t+/.test(line)) {
        issues.push({
          file: relPath,
          line: idx + 1,
          severity: 'MEDIUM',
          code: 'yaml_tab_indent',
          validation: 'heuristic (zero-dep)',
          message: 'Leading tab character detected in YAML indentation.'
        });
      }
      const match = line.match(/^([A-Za-z0-9_.-]+)\s*:/);
      if (match && !line.trimStart().startsWith('#')) {
        const key = match[1];
        if (topKeys.has(key)) {
          issues.push({
            file: relPath,
            line: idx + 1,
            severity: 'HIGH',
            code: 'yaml_duplicate_key',
            validation: 'heuristic (zero-dep)',
            message: `Duplicate top-level YAML key '${key}'.`
          });
        }
        topKeys.add(key);
      }
    });
    return issues;
  }

  if (ext === '.toml') {
    const tables = new Set();
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      const tbl = trimmed.match(/^\[([^\[\]]+)\]$/);
      if (tbl) {
        const name = tbl[1].trim();
        if (tables.has(name)) {
          issues.push({
            file: relPath,
            line: idx + 1,
            severity: 'HIGH',
            code: 'toml_duplicate_table',
            validation: 'heuristic (zero-dep)',
            message: `Duplicate TOML table '[${name}]'.`
          });
        }
        tables.add(name);
      }
    });
    return issues;
  }

  return issues;
}

function scanContentForLeaks(relPath, content, customPatterns = []) {
  const issues = [];
  const lines = content.split(/\r?\n/);
  const lowerCustoms = customPatterns
    .filter((p) => typeof p === 'string' && p.trim().length > 0)
    .map((p) => p.trim());

  lines.forEach((line, idx) => {
    for (const pattern of LEAK_PATTERNS) {
      pattern.re.lastIndex = 0;
      let match;
      while ((match = pattern.re.exec(line)) !== null) {
        const sample = pattern.code.startsWith('secret_') ? maskValue(match[0]) : match[0];
        issues.push({
          file: relPath,
          line: idx + 1,
          severity: pattern.severity,
          code: pattern.code,
          evidence: sample,
          message: `Matched ${pattern.code}.`
        });
      }
    }

    const lineLower = line.toLowerCase();
    for (const custom of lowerCustoms) {
      if (lineLower.includes(custom.toLowerCase())) {
        issues.push({
          file: relPath,
          line: idx + 1,
          severity: 'MEDIUM',
          code: 'custom_pattern',
          evidence: '<custom-match-masked>',
          message: `Matched custom pattern (length ${custom.length}).`
        });
      }
    }
  });

  return issues;
}

function checkMarkdownLinks(absFile, relPath, root, content) {
  const issues = [];
  const linkRe = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let match;
  while ((match = linkRe.exec(content)) !== null) {
    const raw = match[1];
    if (
      raw.startsWith('http://') ||
      raw.startsWith('https://') ||
      raw.startsWith('mailto:') ||
      raw.startsWith('#')
    ) {
      continue;
    }
    const clean = raw.split('#')[0].split('?')[0];
    if (!clean) continue;
    const candidate = path.resolve(path.dirname(absFile), clean);
    const relCheck = path.relative(root, candidate);
    if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      issues.push({
        file: relPath,
        severity: 'MEDIUM',
        code: 'md_link_outside_root',
        evidence: raw,
        message: 'Relative Markdown link points outside workspace root.'
      });
      continue;
    }
    if (!fs.existsSync(candidate)) {
      issues.push({
        file: relPath,
        severity: 'MEDIUM',
        code: 'md_broken_link',
        evidence: raw,
        message: 'Referenced relative file does not exist.'
      });
    }
  }
  return issues;
}

export function checkConfigSyntax({ root = process.cwd(), paths = [] } = {}) {
  const { root: resolvedRoot, files } = collectFiles(root, paths, 100);
  const configFiles = files.filter((f) =>
    ['.json', '.toml', '.yml', '.yaml'].includes(path.extname(f).toLowerCase())
  );
  const issues = [];
  for (const abs of configFiles) {
    const rel = path.relative(resolvedRoot, abs);
    const content = fs.readFileSync(abs, 'utf8');
    issues.push(...validateConfigContent(rel, content));
  }
  return {
    checkedFiles: configFiles.map((f) => path.relative(resolvedRoot, f)),
    issues,
    receipt: formatReceipt({ scope: `${configFiles.length}_configs`, issues })
  };
}

export function scanSecretsAndPaths({
  root = process.cwd(),
  paths = [],
  custom_patterns = [],
  max_files = 100,
  max_bytes_per_file = 262144
} = {}) {
  const { root: resolvedRoot, files } = collectFiles(root, paths, Math.min(max_files, 500));
  const issues = [];
  for (const abs of files) {
    const rel = path.relative(resolvedRoot, abs);
    const base = path.basename(abs);
    if (FORBIDDEN_FILENAMES.has(base)) {
      issues.push({
        file: rel,
        severity: 'HIGH',
        code: 'forbidden_local_file',
        evidence: base,
        message: `Local runtime/env file '${base}' should not be committed or bundled.`
      });
      continue;
    }
    const stat = fs.statSync(abs);
    if (stat.size > max_bytes_per_file) continue;
    const content = fs.readFileSync(abs, 'utf8');
    issues.push(...scanContentForLeaks(rel, content, custom_patterns));
  }
  return {
    scannedCount: files.length,
    issues,
    receipt: formatReceipt({ scope: `${files.length}_files`, issues })
  };
}

export function auditBatch({
  root = process.cwd(),
  paths = [],
  custom_patterns = [],
  max_files = 100,
  max_bytes_per_file = 262144
} = {}) {
  const { root: resolvedRoot, files } = collectFiles(root, paths, Math.min(max_files, 500));
  const issues = [];
  let skippedOversize = 0;

  for (const abs of files) {
    const rel = path.relative(resolvedRoot, abs);
    const base = path.basename(abs);
    if (FORBIDDEN_FILENAMES.has(base)) {
      issues.push({
        file: rel,
        severity: 'HIGH',
        code: 'forbidden_local_file',
        evidence: base,
        message: `Local runtime/env file '${base}' should not be committed or published.`
      });
      continue;
    }
    const stat = fs.statSync(abs);
    if (stat.size > max_bytes_per_file) {
      skippedOversize += 1;
      issues.push({
        file: rel,
        severity: 'LOW',
        code: 'oversized_file_skipped',
        evidence: `${stat.size} bytes`,
        message: `Skipped reading content exceeding max_bytes_per_file (${max_bytes_per_file}).`
      });
      continue;
    }
    const content = fs.readFileSync(abs, 'utf8');
    const ext = path.extname(rel).toLowerCase();

    if (['.json', '.toml', '.yml', '.yaml'].includes(ext)) {
      issues.push(...validateConfigContent(rel, content));
    }
    if (ext === '.md') {
      issues.push(...checkMarkdownLinks(abs, rel, resolvedRoot, content));
    }
    issues.push(...scanContentForLeaks(rel, content, custom_patterns));
  }

  return {
    root: path.basename(resolvedRoot),
    scannedCount: files.length,
    skippedOversize,
    issues,
    receipt: formatReceipt({ scope: `${files.length}_files`, issues })
  };
}
