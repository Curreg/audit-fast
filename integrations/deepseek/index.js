import { existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const name = 'audit-fast-policy'
export const inject = ['tools', 'systemPrompt', 'ptcRuntime']

const DEFAULT_PWSH_TIMEOUT_MS = 15_000

function locatePtcRegistry() {
  const candidates = []
  const installDir = process.env.DSH_INSTALL_DIR
  if (installDir) {
    candidates.push(path.resolve(installDir, '..', 'dsh-tool-registry-ptc', 'lib', 'index.js'))
  }
  if (typeof process.resourcesPath === 'string') {
    candidates.push(path.join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-tool-registry-ptc', 'lib', 'index.js'))
  }
  candidates.push(path.join(path.dirname(process.execPath), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-tool-registry-ptc', 'lib', 'index.js'))
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0]
}

function isCuaTool(toolName) {
  return /^cua(?:_|$)/.test(toolName) || toolName === 'computer_use'
}

function pwshFailed(result) {
  if (result?.isError === true) return true
  const text = (result?.content ?? [])
    .filter((block) => block?.type === 'text')
    .map((block) => block.text)
    .join('\n')
  return /\[exit code: (?!0\b)\d+\]|\[timed out after |\[still running after |\[sandbox: |\[stopped: |\[killed by signal: /.test(text)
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
    if (exec.agent && halted.has(exec.agent.id)) {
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
      halted.add(exec.agent.id)
    }
  })

  ctx.on('session/event', (session, event) => {
    if (event.type === 'turn/start') halted.delete(session.id)
  }, { global: true })
}
