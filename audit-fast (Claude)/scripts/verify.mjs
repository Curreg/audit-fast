import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(pluginRoot, '..');
const errors = [];

function check(cond, msg) {
  if (!cond) errors.push(msg);
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

const mp = readJson(path.join(repoRoot, '.claude-plugin', 'marketplace.json'));
check(mp.name === 'curreg-audit-fast', 'marketplace.json name mismatch');
check(Array.isArray(mp.plugins) && mp.plugins[0]?.source === './audit-fast (Claude)', 'marketplace.json source mismatch');

const pj = readJson(path.join(pluginRoot, '.claude-plugin', 'plugin.json'));
check(pj.name === 'audit-fast' && pj.license === 'Apache-2.0', 'plugin.json name/license mismatch');

const pkg = readJson(path.join(pluginRoot, 'package.json'));
check(!pkg.dependencies && !pkg.devDependencies, 'package.json must have zero dependencies');
check(pkg.license === 'Apache-2.0', 'package.json license must be Apache-2.0');
check(pkg.type === 'module', 'package.json type must be module');
for (const s of ['postinstall', 'preinstall', 'prepare']) {
  check(!pkg.scripts?.[s], `Forbidden lifecycle script: ${s}`);
}

const lock = readJson(path.join(pluginRoot, 'package-lock.json'));
const pkgKeys = Object.keys(lock.packages ?? {}).filter(k => k !== '');
check(pkgKeys.length === 0, `package-lock.json has external packages: ${pkgKeys.join(', ')}`);

const hooksRaw = fs.readFileSync(path.join(pluginRoot, 'hooks', 'hooks.json'), 'utf8');
const hooks = JSON.parse(hooksRaw);
check(hooksRaw.includes('node \\"${CLAUDE_PLUGIN_ROOT}/scripts/guard.mjs\\"'), 'hooks.json must quote ${CLAUDE_PLUGIN_ROOT}/scripts/guard.mjs');
for (const ev of ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure']) {
  check(Array.isArray(hooks.hooks?.[ev]) && hooks.hooks[ev].length > 0, `hooks.json missing event ${ev}`);
}

const bannedRe = /(?:from\s+[\x27"](?:node:)?(?:child_process|http|https|net|tls|dns|dgram)[\x27"]|require\s*\(\s*[\x27"](?:node:)?(?:child_process|http|https|net|tls|dns|dgram)[\x27"]\)|\beval\s*\(|new\s+Function\b|\bimport\s*\()/;
for (const rel of ['scripts/guard.mjs', 'scripts/scan.mjs']) {
  const src = fs.readFileSync(path.join(pluginRoot, rel), 'utf8');
  check(!bannedRe.test(src), `Banned API found in ${rel}`);
}

const rootLic = fs.readFileSync(path.join(repoRoot, 'LICENSE'));
const plugLic = fs.readFileSync(path.join(pluginRoot, 'LICENSE'));
check(rootLic.equals(plugLic), 'Plugin LICENSE does not match root LICENSE');

if (errors.length > 0) {
  for (const e of errors) process.stderr.write(`[FAIL] ${e}\n`);
  process.exit(1);
}
process.stdout.write('[audit-fast] verify passed | issues=0 | status=ok\n');
