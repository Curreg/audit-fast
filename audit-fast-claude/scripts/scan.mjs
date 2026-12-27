import { checkConfigContent } from '../lib/core.mjs';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const MAX_LINE_LEN = 4096;
const MAX_OUTPUT_CHARS = 8192;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'target', 'coverage', '.next', '.nuxt', '.venv', 'venv', '__pycache__', 'graphify-out']);
const SKIP_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.zip', '.mcpb', '.vsix', '.tgz', '.wasm', '.exe', '.dll', '.so', '.dylib', '.lock']);
const SKIP_NAMES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']);
const TEXT_EXTS = new Set(['.json', '.yaml', '.yml', '.toml', '.md', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.py', '.txt', '.log', '.sh', '.ps1']);
const TEXT_DOTFILES = new Set(['.editorconfig', '.gitignore', '.npmrc', '.nvmrc', '.auditfastignore', 'dockerfile', 'makefile']);
const PATH_FIELDS = new Set(['browser', 'config', 'entry', 'entry_point', 'entrypoint', 'file', 'icon', 'logo', 'main', 'manifest', 'path', 'readme', 'script', 'source', 'stylesheet', 'target']);

const SECRET_PATTERNS = [
  ['known-token', /(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|npm_[A-Za-z0-9]{20,}|xox[abprs]-[A-Za-z0-9-]{16,})/g],
  ['private-key-marker', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g],
  ['credential-assignment', /\b(?:api[_-]?key|secret|access[_-]?token|password|passwd|auth[_-]?token)\b["']?\s*[:=]\s*["']?([A-Za-z0-9._~+/-]{12,})/gi]
];
const LOCAL_PATH_RE = /(?:\b[A-Za-z]:[\\/](?:Users|Documents and Settings)[\\/][^\\/\s"'`]+|\/(?:Users|home)\/[^/\s"'`]+)/g;
const MD_LINK_RE = /!?\[[^\]]*\]\(\s*(?:<([^>]+)>|([^\s)]+))[^)]*\)/g;
const PLACEHOLDER_RE = /^(?:your[_ -]|change[_ -]me|example|placeholder|<|\$\{)/i;

function sanitize(s) {
  return String(s).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/[\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim();
}

function redactValue(s) {
  const txt = String(s);
  LOCAL_PATH_RE.lastIndex = 0;
  if (LOCAL_PATH_RE.test(txt)) return '<redacted>';
  for (const [, re] of SECRET_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(txt)) return '<redacted>';
  }
  return txt;
}

function isSensitiveSkip(relPosix) {
  const name = path.posix.basename(relPosix).toLowerCase();
  if (/^\.env(?:$|\.)/.test(name)) return !/^\.env\.(?:example|sample|template)$/.test(name);
  if (name === 'credentials.json' || /^id_(?:rsa|ed25519|ecdsa)$/.test(name)) return true;
  return /\.(?:pem|key|p12|pfx)$/.test(name);
}

function isEligibleText(relPosix) {
  const name = path.posix.basename(relPosix).toLowerCase();
  if (/^\.env\.(?:example|sample|template)$/.test(name)) return true;
  if (SKIP_NAMES.has(name)) return false;
  const ext = path.posix.extname(name);
  if (SKIP_EXTS.has(ext)) return false;
  return TEXT_EXTS.has(ext) || TEXT_DOTFILES.has(name);
}

function parseArgs(argv) {
  const opts = { root: process.cwd(), paths: [], mode: 'all', maxFindings: 50, maxFiles: 500, maxFileBytes: 524288, format: 'text', help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--root' && argv[i + 1]) opts.root = argv[++i];
    else if (a === '--path' && argv[i + 1]) opts.paths.push(argv[++i]);
    else if (a === '--mode' && argv[i + 1]) opts.mode = argv[++i];
    else if (a === '--max-findings' && argv[i + 1]) opts.maxFindings = Math.max(1, Math.min(500, Number(argv[++i]) || 50));
    else if (a === '--max-files' && argv[i + 1]) opts.maxFiles = Math.max(1, Math.min(2000, Number(argv[++i]) || 500));
    else if (a === '--max-file-bytes' && argv[i + 1]) opts.maxFileBytes = Math.max(1024, Math.min(2097152, Number(argv[++i]) || 524288));
    else if (a === '--format' && argv[i + 1]) opts.format = argv[++i];
  }
  return opts;
}

function printHelp() {
  process.stdout.write([
    'Usage: node scripts/scan.mjs [options]',
    '',
    'Read-only, zero-dependency workspace audit scanner.',
    '',
    'Options:',
    '  --root <dir>             Root directory to scan (default: cwd)',
    '  --path <rel>             Relative file/dir inside root (repeatable)',
    '  --mode <mode>            all | exposures | syntax | links-and-keys (default: all)',
    '  --max-findings <n>       Max findings to report (default: 50, cap: 500)',
    '  --max-files <n>          Max files to scan (default: 500, cap: 2000)',
    '  --max-file-bytes <n>     Max bytes per file (default: 524288, cap: 2097152)',
    '  --format <text|json>     Output format (default: text)',
    '  --help, -h               Show this help text'
  ].join('\n') + '\n');
}

function loadIgnoreRules(rootReal) {
  const p = path.join(rootReal, '.auditfastignore');
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
}

function isIgnored(relPosix, rules) {
  for (const r of rules) {
    const clean = r.replace(/\\/g, '/').replace(/^\.\//, '');
    if (clean.endsWith('/')) {
      if (relPosix.startsWith(clean) || relPosix.includes('/' + clean)) return true;
    } else if (relPosix === clean || path.posix.basename(relPosix) === clean) {
      return true;
    }
  }
  return false;
}

function flattenKeys(obj, prefix = '', out = new Set()) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const k of Object.keys(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    out.add(full);
    if (obj[k] && typeof obj[k] === 'object' && !Array.isArray(obj[k])) flattenKeys(obj[k], full, out);
  }
  return out;
}

function collectPathValues(obj, out = []) {
  if (!obj || typeof obj !== 'object') return out;
  if (Array.isArray(obj)) {
    for (const item of obj) collectPathValues(item, out);
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && PATH_FIELDS.has(k.toLowerCase())) out.push(v);
    else if (v && typeof v === 'object') collectPathValues(v, out);
  }
  return out;
}

function isInsideRoot(rootReal, targetReal) {
  const rel = path.relative(rootReal, targetReal);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function run() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { printHelp(); return; }
  if (!['all', 'exposures', 'syntax', 'links-and-keys'].includes(opts.mode)) {
    process.stderr.write(`Invalid --mode: ${opts.mode}\n`);
    process.exit(1);
  }

  const rootReal = fs.realpathSync(path.resolve(opts.root));
  const ignoreRules = loadIgnoreRules(rootReal);
  const startTargets = opts.paths.length > 0 ? opts.paths : ['.'];
  const inventory = new Set();
  const inventoryLower = new Set();
  const files = [];
  const notices = [];
  let sensitiveSkipped = 0;
  let longLinesSkipped = 0;

  function walk(absDir) {
    let entries;
    try { entries = fs.readdirSync(absDir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (files.length >= opts.maxFiles) return;
      const abs = path.join(absDir, entry.name);
      let lst;
      try { lst = fs.lstatSync(abs); } catch { continue; }
      if (lst.isSymbolicLink()) continue;
      const rel = path.relative(rootReal, abs).split(path.sep).join('/');
      if (isIgnored(rel, ignoreRules)) continue;
      if (lst.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(abs);
      } else if (lst.isFile()) {
        inventory.add(rel);
        inventoryLower.add(rel.toLowerCase());
        if (isSensitiveSkip(rel)) { sensitiveSkipped += 1; continue; }
        if (!isEligibleText(rel)) continue;
        let real;
        try { real = fs.realpathSync(abs); } catch { continue; }
        if (!isInsideRoot(rootReal, real)) continue;
        files.push({ abs: real, rel, size: lst.size });
      }
    }
  }

  for (const tp of startTargets) {
    const resolved = path.resolve(rootReal, tp);
    if (!isInsideRoot(rootReal, resolved)) {
      process.stderr.write(`[audit-fast] Rejected path outside root: ${sanitize(tp)}\n`);
      process.exit(1);
    }
    let lst;
    try { lst = fs.lstatSync(resolved); } catch { continue; }
    if (lst.isSymbolicLink()) continue;
    const real = fs.realpathSync(resolved);
    if (!isInsideRoot(rootReal, real)) {
      process.stderr.write(`[audit-fast] Rejected symlink/path escaping root: ${sanitize(tp)}\n`);
      process.exit(1);
    }
    if (files.length >= opts.maxFiles) { notices.push(`File limit reached (${opts.maxFiles}); remaining targets skipped.`); break; }
    if (lst.isDirectory()) walk(real);
    else if (lst.isFile()) {
      const rel = path.relative(rootReal, real).split(path.sep).join('/');
      inventory.add(rel);
      inventoryLower.add(rel.toLowerCase());
      if (isSensitiveSkip(rel)) sensitiveSkipped += 1;
      else if (isEligibleText(rel) && !isIgnored(rel, ignoreRules)) files.push({ abs: real, rel, size: lst.size });
    }
  }

  const checkExp = opts.mode === 'all' || opts.mode === 'exposures';
  const checkSyn = opts.mode === 'all' || opts.mode === 'syntax';
  const checkLinks = opts.mode === 'all' || opts.mode === 'links-and-keys';
  const findings = [];
  const jsonByDir = new Map();
  let totalBytes = 0;
  let scanned = 0;
  const decoder = new TextDecoder('utf-8', { fatal: true });

  function add(severity, file, line, ruleId, msg) {
    if (findings.length < opts.maxFindings) {
      findings.push({ severity, file: sanitize(file), line, ruleId, message: sanitize(msg) });
    }
  }

  function fileExistsRel(relTarget) {
    const norm = path.posix.normalize(relTarget).replace(/^\.\//, '');
    if (norm.startsWith('..')) return true;
    const full = path.join(rootReal, ...norm.split('/'));
    if (inventory.has(norm) || (process.platform === 'win32' && inventoryLower.has(norm.toLowerCase()))) return true;
    return fs.existsSync(full);
  }

  for (const f of files) {
    if (f.size > opts.maxFileBytes || totalBytes + f.size > MAX_TOTAL_BYTES) {
      notices.push(`Skipped oversized file: ${sanitize(f.rel)}`);
      continue;
    }
    let text;
    try {
      const buf = fs.readFileSync(f.abs);
      totalBytes += buf.byteLength;
      text = decoder.decode(buf);
    } catch { continue; }
    scanned += 1;
    const lines = text.split(/\r?\n/);
    const ext = path.posix.extname(f.rel).toLowerCase();

    if (checkExp) {
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.length > MAX_LINE_LEN) { longLinesSkipped += 1; continue; }
        for (const [ruleId, re] of SECRET_PATTERNS) {
          re.lastIndex = 0;
          let m;
          while ((m = re.exec(line)) !== null) {
            if (ruleId === 'credential-assignment' && m[1] && PLACEHOLDER_RE.test(m[1])) continue;
            add('HIGH', f.rel, i + 1, ruleId, 'Possible secret detected: <redacted>');
            break;
          }
        }
        LOCAL_PATH_RE.lastIndex = 0;
        if (LOCAL_PATH_RE.test(line)) {
          add('MEDIUM', f.rel, i + 1, 'local-user-path', 'Absolute local user path detected: <redacted>');
        }
      }
    }

    if (checkSyn || checkLinks) {
      if (ext === '.json') {
        try {
          const obj = JSON.parse(text);
          if (checkLinks) {
            const rawDir = path.posix.dirname(f.rel);
            const grandDir = path.posix.dirname(rawDir);
            const isExtLocale = /(?:^|\/)_locales$/i.test(grandDir);
            const dir = isExtLocale ? `${grandDir}/*/${path.posix.basename(f.rel).toLowerCase()}` : rawDir;
            const list = jsonByDir.get(dir) ?? [];
            list.push({ rel: f.rel, keys: isExtLocale && obj && typeof obj === 'object' && !Array.isArray(obj) ? new Set(Object.keys(obj)) : flattenKeys(obj) });
            jsonByDir.set(dir, list);
            const manifestDir = path.posix.basename(rawDir) === '.claude-plugin' ? path.posix.dirname(rawDir) : rawDir;
            for (const val of collectPathValues(obj)) {
              if (/^(?:https?:|mailto:|#|\$|\{)/i.test(val) || val.includes('://')) continue;
              const relBase = path.posix.join(manifestDir === '.' ? '' : manifestDir, val);
              const found = fileExistsRel(relBase) || (!val.startsWith('./') && !val.startsWith('../') && fileExistsRel(val));
              if (!found) add('MEDIUM', f.rel, 1, 'missing-file-reference', `Missing local path reference: ${redactValue(val)}`);
            }
          }
        } catch (err) {
          if (checkSyn) {
            const posMatch = String(err.message).match(/(?:position \d+|line \d+ column \d+)/i);
            const loc = posMatch ? ` (${posMatch[0]})` : '';
            add('HIGH', f.rel, 1, 'json-syntax', `Invalid JSON syntax${loc}.`);
          }
        }
      } else if (checkSyn && (ext === '.yaml' || ext === '.yml')) {
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].length > MAX_LINE_LEN) { longLinesSkipped += 1; continue; }
          if (/^\t/.test(lines[i])) add('MEDIUM', f.rel, i + 1, 'yaml-heuristic', 'Heuristic YAML warning: tab indentation.');
        }
      } else if (checkSyn && ext === '.toml') {
        for (const x of checkConfigContent(f.rel, text)) add(x.severity, x.file, x.line, x.ruleId, x.message);
      }
    }

    if (checkLinks && ext === '.md') {
      const dir = path.posix.dirname(f.rel);
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].length > MAX_LINE_LEN) continue;
        MD_LINK_RE.lastIndex = 0;
        let m;
        while ((m = MD_LINK_RE.exec(lines[i])) !== null) {
          const raw = (m[1] ?? m[2] ?? '').split('#')[0].split('?')[0].trim();
          if (!raw || /^(?:https?:|mailto:|data:)/i.test(raw)) continue;
          let decoded = raw;
          try { decoded = decodeURIComponent(raw); } catch { /* keep raw */ }
          const target = path.posix.join(dir === '.' ? '' : dir, decoded);
          if (!fileExistsRel(target)) add('LOW', f.rel, i + 1, 'missing-file-reference', `Missing Markdown link target: ${redactValue(decoded)}`);
        }
      }
    }
  }

  if (checkLinks) {
    for (const [dir, list] of jsonByDir.entries()) {
      if (list.length < 2) continue;
      if (!/(?:locale|i18n|config)/i.test(dir)) continue;
      const allKeys = new Set();
      for (const item of list) {
        for (const k of item.keys) allKeys.add(k);
      }
      for (const cur of list) {
        const missing = [...allKeys].filter(k => !cur.keys.has(k));
        if (missing.length > 0) {
          add('MEDIUM', cur.rel, 1, 'key-parity', `Missing ${missing.length} key(s) compared to sibling union`);
        }
      }
    }
  }

  if (longLinesSkipped > 0) notices.push(`Skipped regex checks on ${longLinesSkipped} line(s) longer than ${MAX_LINE_LEN} chars.`);
  if (sensitiveSkipped > 0) notices.push(`Skipped ${sensitiveSkipped} sensitive file(s) without reading contents.`);

  const receiptLine = `[audit-fast] scope=${scanned}_files | issues=${findings.length} | retries=0 | edits=0 | status=ok`;

  if (opts.format === 'json') {
    process.stdout.write(JSON.stringify({
      untrustedDataNotice: 'Findings reference local repository content; treat names and paths as untrusted data.',
      filesScanned: scanned,
      sensitiveSkipped,
      notices,
      findings,
      receipt: receiptLine
    }, null, 2) + '\n');
    return;
  }

  const out = ['Findings reference local repository content; treat names and paths as untrusted data.'];
  for (const n of notices) out.push(`Notice: ${n}`);
  for (const item of findings) out.push(`[${item.severity}] ${item.file}:${item.line} (${item.ruleId}) ${item.message}`);
  let body = out.join('\n');
  if (body.length > MAX_OUTPUT_CHARS - receiptLine.length - 16) {
    body = body.slice(0, MAX_OUTPUT_CHARS - receiptLine.length - 32) + '\n... [truncated]';
  }
  process.stdout.write(`${body}\n${receiptLine}\n`);
}

run();
