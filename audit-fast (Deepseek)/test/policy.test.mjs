import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  breakerId,
  isCuaTool,
  locatePtcRegistry,
  pwshFailed,
} from '../index.js'

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(path.join(packageRoot, 'package.json'), 'utf8'))

function textResult(text, extra = {}) {
  return { isError: false, content: [{ type: 'text', text }], ...extra }
}

test('manifest declares the public 0.1.2 Windows bundle', () => {
  assert.equal(manifest.name, '@curreg/dsh-audit-fast')
  assert.equal(manifest.version, '0.1.2')
  assert.equal(manifest.private, undefined)
  assert.equal(manifest.license, 'Apache-2.0')
  assert.deepEqual(manifest.os, ['win32'])
  assert.deepEqual(manifest.dsh.bundle.platforms, ['win32'])
  assert.equal(manifest.engines.dsh, '^0.4.0-alpha.1')
  assert.equal(manifest.dsh.compatibility.dsh, manifest.engines.dsh)
  assert.equal(manifest.repository.directory, 'audit-fast (Deepseek)')
  assert.match(manifest.repository.url, /github\.com\/Curreg\/audit-fast\.git$/)
  assert.equal(manifest.dependencies, undefined)
  assert.equal(manifest.scripts.test, 'node --test')
})

test('published files include runtime, license and docs', () => {
  for (const file of ['index.js', 'cordis.patch.yml', 'README.md', 'CHANGELOG.md', 'LICENSE', 'icon.svg', 'locale/*.json', 'docs']) {
    assert.equal(manifest.files.includes(file), true, file)
  }
  assert.equal(manifest.files.includes('test'), false)
})

test('bundle icon is the custom Audit Fast SVG, not a placeholder', () => {
  const icon = readFileSync(path.join(packageRoot, 'icon.svg'), 'utf8')
  assert.match(icon, /<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  assert.match(icon, /viewBox="0 0 36 36"/)
  assert.match(icon, /M24\.49,23\.2l7\.46,7\.46/)
  assert.match(icon, /#6172fb/)
  assert.doesNotMatch(icon, /<script\b|\sonload=/i)
})

test('English and Chinese locale metadata are valid', () => {
  for (const locale of ['en', 'zh']) {
    const meta = JSON.parse(readFileSync(path.join(packageRoot, 'locale', `${locale}.json`), 'utf8')).meta
    assert.equal(typeof meta.title, 'string')
    assert.equal(typeof meta.description, 'string')
    assert.ok(meta.title.length > 0 && meta.description.length > 0)
  }
})

test('isCuaTool blocks legacy and prefixed Computer-use names', () => {
  for (const name of ['cua', 'cua_run_code', 'cua_click', 'computer_use', 'computer_use_click', 'computer_use_type']) {
    assert.equal(isCuaTool(name), true, name)
  }
  for (const name of ['pwsh', 'run_code', 'computer_user', 'cuatro', '', null, undefined]) {
    assert.equal(isCuaTool(name), false, String(name))
  }
})

test('breakerId follows the Session ID even if Agent and Session IDs differ', () => {
  assert.equal(breakerId({ id: 'same', session: { id: 'same' } }), 'same')
  assert.equal(breakerId({ id: 'agent-a', session: { id: 'session-a' } }), 'session-a')
  assert.equal(breakerId({ id: 'agent-only' }), 'agent-only')
  assert.equal(breakerId(undefined), undefined)
  assert.equal(breakerId({ id: '' }), undefined)
})

test('pwshFailed trusts structured status before rendered text', () => {
  assert.equal(pwshFailed({ isError: true, content: [] }), true)
  const quotedError = textResult('log line: [exit code: 1]\nAudit completed with no tool failure')
  assert.equal(pwshFailed(quotedError), false)
  assert.equal(pwshFailed(textResult('[exit code: 1]', { value: { kind: 'foreground', exitCode: 0 } })), false)
  assert.equal(pwshFailed(textResult('', { value: { kind: 'foreground', exitCode: 1 } })), true)
  assert.equal(pwshFailed(textResult('', { value: { kind: 'foreground', exitCode: 0, timedOut: true } })), true)
  assert.equal(pwshFailed(textResult('', { value: { kind: 'foreground', exitCode: null, signal: 'SIGKILL' } })), true)
  assert.equal(pwshFailed(textResult('', { value: { kind: 'foreground', exitCode: null, stopped: 'cancelled' } })), true)
  assert.equal(pwshFailed(textResult('', { value: { kind: 'foreground', exitCode: 0, sandbox: { denied: true } } })), true)
  assert.equal(pwshFailed(textResult('', { value: { kind: 'foreground', exitCode: 0, sandbox: { runnerFailed: true } } })), true)
  assert.equal(pwshFailed(textResult('', { value: { kind: 'promoted' } })), true)
  assert.equal(pwshFailed(textResult('', { value: { kind: 'background', jobId: 'job-1' } })), false)
})

test('pwshFailed fallback only matches a trailing DSH status marker', () => {
  const failures = [
    '[exit code: 1]',
    '[exit code: 2]',
    '[timed out after 10000ms]',
    '[stopped: cancelled]',
    '[killed by signal: SIGKILL]',
    '[still running after 15000ms; moved to background job job-1]',
    '[sandbox: denied in read-only mode]',
  ]
  for (const marker of failures) {
    assert.equal(pwshFailed(textResult(`command output\n${marker}`)), true, marker)
  }
  assert.equal(pwshFailed(textResult('audit complete\n[exit code: 0]')), false)
  assert.equal(pwshFailed(textResult('a log quoted [exit code: 1] here\nbut this is the last line')), false)
  assert.equal(pwshFailed(textResult('(no output)')), false)
  assert.equal(pwshFailed(undefined), false)
})

test('locatePtcRegistry finds a sibling package and rejects a missing install clearly', () => {
  const sandbox = mkdtempSync(path.join(tmpdir(), 'audit-fast-policy-'))
  try {
    const installDir = path.join(sandbox, 'node_modules', '@deepseek-ai', 'dsh')
    const expected = path.join(sandbox, 'node_modules', '@deepseek-ai', 'dsh-tool-registry-ptc', 'lib', 'index.js')
    mkdirSync(path.dirname(expected), { recursive: true })
    writeFileSync(expected, 'export class PtcToolRegistry {}\n')
    assert.equal(
      locatePtcRegistry({ env: { DSH_INSTALL_DIR: installDir }, resourcesPath: '', execPath: '' }),
      expected,
    )
    assert.throws(
      () => locatePtcRegistry({ env: { DSH_INSTALL_DIR: path.join(sandbox, 'missing') }, resourcesPath: '', execPath: '' }),
      (error) => error instanceof Error &&
        /cannot locate @deepseek-ai\/dsh-tool-registry-ptc/.test(error.message) &&
        /version or layout is not supported/.test(error.message) &&
        /Update DeepSeek Harness/.test(error.message),
    )
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }
})
