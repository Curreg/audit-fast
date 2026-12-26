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
check(Array.isArray(mp.plugins) && mp.plugins[0]?.source === './audit-fast-claude', 'marketplace.json source mismatch');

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

const coreModPath = path.join(pluginRoot, 'lib', 'core.mjs');
const mcpBinPath = path.join(pluginRoot, 'bin', 'claude-audit-fast-mcp.mjs');
const avScanPath = path.join(pluginRoot, 'scripts', 'os-av-scan.mjs');
check(fs.existsSync(coreModPath), 'Missing lib/core.mjs');
check(fs.existsSync(mcpBinPath), 'Missing bin/claude-audit-fast-mcp.mjs');
check(fs.existsSync(avScanPath), 'Missing scripts/os-av-scan.mjs');
const coreSrc = fs.existsSync(coreModPath) ? fs.readFileSync(coreModPath, 'utf8') : '';
const coreVerMatch = /PLUGIN_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(coreSrc);
check(Boolean(coreVerMatch), 'lib/core.mjs missing PLUGIN_VERSION');
const coreVersion = coreVerMatch ? coreVerMatch[1] : '';
check(pj.version === pkg.version, `Version mismatch: plugin.json (${pj.version}) vs package.json (${pkg.version})`);
check(pj.version === coreVersion, `Version mismatch: plugin.json (${pj.version}) vs lib/core.mjs (${coreVersion})`);
check(lock.version === pkg.version, `Version mismatch: package-lock.json (${lock.version}) vs package.json (${pkg.version})`);
if (lock.packages?.['']?.version) {
  check(lock.packages[''].version === pkg.version, `Version mismatch: package-lock.json packages[""] (${lock.packages[''].version}) vs package.json (${pkg.version})`);
}
if (typeof mp.plugins?.[0]?.version === 'string') {
  check(mp.plugins[0].version === pj.version, `Version mismatch: marketplace.json (${mp.plugins[0].version}) vs plugin.json (${pj.version})`);
}
if (typeof pj.icon === 'string' && pj.icon.trim() && !/^https?:|^data:/i.test(pj.icon.trim())) {
  check(fs.existsSync(path.resolve(pluginRoot, pj.icon.trim())), `plugin.json icon missing: ${pj.icon}`);
}
const mcpJsonPath = path.join(pluginRoot, '.mcp.json');
check(fs.existsSync(mcpJsonPath), 'Missing .mcp.json');
if (fs.existsSync(mcpJsonPath)) {
  const mcpRaw = fs.readFileSync(mcpJsonPath, 'utf8');
  const mcp = JSON.parse(mcpRaw);
  const srv = mcp.mcpServers?.['audit-fast'];
  check(Boolean(srv && srv.command && Array.isArray(srv.args)), '.mcp.json missing mcpServers.audit-fast');
  check(mcpRaw.includes('${CLAUDE_PLUGIN_ROOT}/bin/claude-audit-fast-mcp.mjs'), '.mcp.json must reference ${CLAUDE_PLUGIN_ROOT}/bin/claude-audit-fast-mcp.mjs');
}

const hooksRaw = fs.readFileSync(path.join(pluginRoot, 'hooks', 'hooks.json'), 'utf8');
const hooks = JSON.parse(hooksRaw);
check(hooksRaw.includes('node \\"${CLAUDE_PLUGIN_ROOT}/scripts/guard.mjs\\"'), 'hooks.json must quote ${CLAUDE_PLUGIN_ROOT}/scripts/guard.mjs');
for (const ev of ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure']) {
  check(Array.isArray(hooks.hooks?.[ev]) && hooks.hooks[ev].length > 0, `hooks.json missing event ${ev}`);
}

const bannedRe = /(?:from\s+[\x27"](?:node:)?(?:child_process|http|https|net|tls|dns|dgram)[\x27"]|require\s*\(\s*[\x27"](?:node:)?(?:child_process|http|https|net|tls|dns|dgram)[\x27"]\)|\beval\s*\(|new\s+Function\b|\bimport\s*\()/;
for (const rel of ['scripts/guard.mjs', 'scripts/scan.mjs', 'lib/core.mjs', 'bin/claude-audit-fast-mcp.mjs']) {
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
