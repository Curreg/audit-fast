import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const name = 'audit-fast-policy'
export const inject = ['tools', 'systemPrompt', 'ptcRuntime']

const DEFAULT_PWSH_TIMEOUT_MS = 15_000
const PTC_REGISTRY_PACKAGE = '@deepseek-ai/dsh-tool-registry-ptc'

/**
 * Find the installed DSH PTC registry without assuming a single install layout.
 * Throws an actionable error before any dynamic import is attempted.
 */
export function locatePtcRegistry({
  env = process.env,
  resourcesPath = process.resourcesPath,
  execPath = process.execPath,
  fileExists = existsSync,
} = {}) {
  const candidates = []
  const installDir = env.DSH_INSTALL_DIR
  if (installDir) {
    candidates.push(path.resolve(installDir, '..', 'dsh-tool-registry-ptc', 'lib', 'index.js'))
    try {
      const requireFromDsh = createRequire(path.join(installDir, 'package.json'))
      const manifestPath = requireFromDsh.resolve(`${PTC_REGISTRY_PACKAGE}/package.json`)
      candidates.push(path.join(path.dirname(manifestPath), 'lib', 'index.js'))
    } catch {
      // The sibling-path candidate above covers the packaged Desktop layout.
    }
  }
  if (typeof resourcesPath === 'string' && resourcesPath.length > 0) {
    candidates.push(path.join(resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-tool-registry-ptc', 'lib', 'index.js'))
  }
  if (typeof execPath === 'string' && execPath.length > 0) {
    candidates.push(path.join(path.dirname(execPath), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-tool-registry-ptc', 'lib', 'index.js'))
  }
  const searched = [...new Set(candidates)]
  const found = searched.find((candidate) => fileExists(candidate))
  if (found !== undefined) return found
  const detail = searched.length > 0 ? ` Searched: ${searched.join('; ')}` : ''
  throw new Error(
    `audit-fast: cannot locate ${PTC_REGISTRY_PACKAGE}. ` +
    'The installed DeepSeek Harness version or layout is not supported by this build ' +
    '(tested target: Windows, DSH 0.4.x). Update DeepSeek Harness or @curreg/dsh-audit-fast and retry.' +
    detail,
  )
}

/** Match every legacy and prefixed name used by Computer-use tools. */
export function isCuaTool(toolName) {
  if (typeof toolName !== 'string') return false
  return /^cua(?:_|$)/.test(toolName) || /^computer_use(?:_|$)/.test(toolName)
}

/**
 * DSH Agents and their Sessions share one ID for ordinary sessions. Prefer the
 * Session ID carried by the Agent so turn/start and disposal clear the same key.
 */
export function breakerId(agent) {
  const id = agent?.session?.id ?? agent?.id
  return typeof id === 'string' && id.length > 0 ? id : undefined
}

function resultText(result) {
  return (result?.content ?? [])
    .filter((block) => block?.type === 'text')
    .map((block) => block.text)
    .join('\n')
}

const PWSH_MARKER_LINE = /^\[(?:exit code: (?!0\b)\d+|timed out after \d+ms|stopped: [^\]]+|killed by signal: [^\]]+|still running after \d+ms; moved to background job [^\]]+|sandbox: [^\]]+)\]$/

/**
 * Prefer DSH's structured pwsh value. Only fall back to a final marker line
 * when no structured value is present, so command output containing marker-like
 * text cannot trip the breaker by itself.
 */
export function pwshFailed(result) {
  if (result?.isError === true) return true
  const value = result?.value
  if (value !== null && typeof value === 'object') {
    if (value.kind === 'background') return false
    if (value.kind === 'promoted' || value.timedOut === true || value.stopped !== undefined) return true
    if (value.signal !== null && value.signal !== undefined) return true
    if (value.sandbox?.denied === true || value.sandbox?.runnerFailed === true) return true
    if (typeof value.exitCode === 'number') return value.exitCode !== 0
    if (value.exitCode === null) return true
  }
  const text = resultText(result).trimEnd()
  const lastLine = text.slice(text.lastIndexOf('\n') + 1).trim()
  return PWSH_MARKER_LINE.test(lastLine)
}

export async function apply(ctx, config = {}) {
  const denyTools = new Set(
    (Array.isArray(config.denyTools) ? config.denyTools : [])
      .filter((toolName) => typeof toolName === 'string' && toolName.length > 0),
  )
  denyTools.add('cua')
  denyTools.add('cua_run_code')
  const maxPwshTimeoutMs = Number.isFinite(config.maxPwshTimeoutMs) && config.maxPwshTimeoutMs > 0
    ? config.maxPwshTimeoutMs
    : DEFAULT_PWSH_TIMEOUT_MS
  const denied = (toolName) => denyTools.has(toolName) || isCuaTool(toolName)

  const modulePath = locatePtcRegistry()
  const { PtcToolRegistry } = await import(pathToFileURL(modulePath).href)

  // Same PTC registry as the built-in `ptc` preset, but its registration view
  // never binds Computer use tools into the generated TypeScript SDK.
  class AuditFastPtcRegistry extends PtcToolRegistry {
    include(source) {
      return super.include({
        get(toolName, scope) {
          return denied(toolName) ? undefined : source.get(toolName, scope)
        },
        getAll(scope) {
          return source.getAll(scope).filter((tool) => !denied(tool.name))
        },
      })
    }
  }

  const limits = {
    maxSubCallsPerMinute: Number.isFinite(config.maxSubCallsPerMinute) ? config.maxSubCallsPerMinute : 120,
    maxParallelSubCalls: Number.isFinite(config.maxParallelSubCalls) ? config.maxParallelSubCalls : 10,
  }
  new AuditFastPtcRegistry(ctx, { name: 'run_code', config: limits, host: 'bound' }).mountRoot()

  const halted = new Set()

  // Defense in depth: even a direct call that bypasses the SDK binding is denied.
  ctx.tools.guard((exec) => {
    if (isCuaTool(exec.name) || denyTools.has(exec.name)) {
      return 'Computer use is completely disabled for the audit-fast preset. Do not open, inspect, or relaunch GUI apps via Computer use; use read-only tools instead.'
    }
    if (exec.name !== 'pwsh') return
    const id = breakerId(exec.agent)
    if (id !== undefined && halted.has(id)) {
      return 'STOP: pwsh already failed or timed out in this turn. Do not retry or run another command; report the failure and next steps to the user.'
    }
    const args = exec.arguments && typeof exec.arguments === 'object' && !Array.isArray(exec.arguments)
      ? exec.arguments
      : {}
    if (args.run_in_background === true) {
      return 'pwsh call rejected: background jobs require explicit user permission and are disabled by the audit-fast preset. This call failed — STOP and report; do not retry in this turn.'
    }
    const timeoutMs = args.timeoutMs
    if (typeof timeoutMs !== 'number' || !Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > maxPwshTimeoutMs) {
      return `pwsh call rejected: timeoutMs must be explicitly set as a number between 1 and ${maxPwshTimeoutMs} ms (recommended: 10000-15000 ms). This call failed — STOP and report; do not retry in this turn.`
    }
  })

  ctx.on('tools/result', (exec, result) => {
    if (exec.name === 'pwsh' && exec.agent !== undefined && pwshFailed(result)) {
      const id = breakerId(exec.agent)
      if (id !== undefined) halted.add(id)
    }
  })

  ctx.on('session/event', (session, event) => {
    if (event.type === 'turn/start') halted.delete(session.id)
  }, { global: true })

  // A failed turn may be the last turn of a session. Drop its breaker key when
  // the session or agent leaves the live store to avoid retaining stale IDs.
  ctx.on('session/disposed', (session) => {
    halted.delete(session.id)
  }, { global: true })
  ctx.on('agent/disposed', ({ agent }) => {
    const id = breakerId(agent)
    if (id !== undefined) halted.delete(id)
  }, { global: true })
}
