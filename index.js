/**
 * Swarm mode — Host half.
 *
 * Owns the swarm service (board, roster, budget, monitor), the dashboard routes,
 * the model-facing swarm tools, and the file-scope guard. The Web client half in
 * `client.js` renders the dashboard; both talk over `/api/swarm-mode/*`.
 */
import { installWatchdog } from './lib/watchdog.js'
import { installScopeGuard } from './lib/guard.js'
import { installRoutes } from './lib/bridge.js'
import { installTools } from './lib/tools.js'
import { createRuntime } from './lib/agents.js'
import { SwarmService } from './lib/service.js'
import { STATE } from './lib/engine.js'

export const name = 'swarm-mode'
export const inject = ['tools', 'connection', 'agents', 'workingDirectory', 'sessionProjections', 'subagents']

function numberOr(value, fallback) {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function intInRange(value, fallback, min, max) {
  const parsed = Math.round(numberOr(value, fallback))
  return Math.max(min, Math.min(max, parsed))
}

function normalizeConfig(config) {
  const source = config && typeof config === 'object' ? config : {}
  return {
    maxWorkers: intInRange(source.maxWorkers, 4, 1, 7),
    // 0 = unlimited: no warning, no quota pause. Set a positive number to re-enable the cap.
    tokenBudget: Math.max(0, Math.round(numberOr(source.tokenBudget, 0))),
    warnAt: Math.min(1, Math.max(0.1, numberOr(source.warnAt, 0.8))),
    maxRejectRounds: intInRange(source.maxRejectRounds, 3, 1, 50),
    workerModel: source.workerModel ?? null,
    verifierModel: source.verifierModel ?? null,
    coordinatorModel: source.coordinatorModel ?? null,
    workerPreset:
      typeof source.workerPreset === 'string' && source.workerPreset.trim().length > 0
        ? source.workerPreset.trim()
        : null,
    monitorIdleMs: Math.max(15000, Math.round(numberOr(source.monitorIdleMs, 120000))),
    // Wake the coordinator to report progress; 0 disables the cadence entirely.
    reportIntervalMs: Math.max(0, Math.round(numberOr(source.reportIntervalMs, 180000))),
    reportMinGapMs: Math.max(5000, Math.round(numberOr(source.reportMinGapMs, 20000))),
    fileScopeGuard: source.fileScopeGuard !== false,
    wakeContextMessages: intInRange(source.wakeContextMessages, 12, 1, 60),
    // false = the coordinator confirms its own plan; true restores the human gate.
    requireApproval: source.requireApproval === true,
    // Host freeze probe (lib/watchdog.js): records stalls once the loop recovers, and
    // with a positive inspectPort keeps a loopback inspector open so a spinning main
    // thread can still be paused from outside (scripts/dump-stack.mjs).
    watchdog: {
      enabled: source.watchdog?.enabled !== false,
      intervalMs: numberOr(source.watchdog?.intervalMs, 500),
      stallMs: numberOr(source.watchdog?.stallMs, 2000),
      heartbeatMs: numberOr(source.watchdog?.heartbeatMs, 10000),
      inspectPort: intInRange(source.watchdog?.inspectPort, 0, 0, 65535),
    },
  }
}

function briefToolLabel(name, args) {
  if (!args || typeof args !== 'object') return name
  const path = args.file_path ?? args.path
  if (typeof path === 'string' && path.length > 0) {
    const tail = path.split(/[\\/]/).slice(-2).join('/')
    return `${name} ${tail}`
  }
  const command = args.command
  if (typeof command === 'string' && command.length > 0) {
    return `${name} ${command.length > 48 ? `${command.slice(0, 48)}…` : command}`
  }
  const query = args.pattern ?? args.query
  if (typeof query === 'string' && query.length > 0) return `${name} ${query.slice(0, 32)}`
  return name
}

export function apply(ctx, config) {
  const resolved = normalizeConfig(config)
  const service = new SwarmService(ctx, resolved)
  const runtime = createRuntime(ctx, service)
  service.setRuntime(runtime)

  installRoutes(ctx, service)
  installTools(ctx, service)

  installScopeGuard(ctx, {
    enabled: () => resolved.fileScopeGuard,
    resolveMember: (agent) => {
      const found = service.memberForAgent(agent)
      if (!found) return null
      if (found.member.role === 'coordinator' || found.member.role === 'monitor') return null
      return found.member
    },
    cwdFor: (agent) => {
      try {
        return ctx.workingDirectory.get(agent.session)
      } catch {
        return process.cwd()
      }
    },
  })

  let stopWatchdog = () => {}
  try {
    stopWatchdog = installWatchdog(ctx, resolved.watchdog)
  } catch {
    // A diagnostic probe must never keep the plugin (or the Host) from loading.
  }

  // Live "current tool" per member, from the around-dispatch hook.
  const activeToolCounts = new Map()
  ctx.on('tools/execute', async (execution, next) => {
    let found = null
    try {
      found = service.memberForAgent(execution.agent)
    } catch {
      found = null
    }
    const active = found && found.member.role !== 'monitor' && found.record.engine.status === 'running' && found.member.state === STATE.running
    const toolKey = active ? `${found.record.coordinatorSessionId}:${found.member.id}` : null
    if (active) {
      activeToolCounts.set(toolKey, (activeToolCounts.get(toolKey) ?? 0) + 1)
      try {
        found.record.engine.setMemberState(found.member.id, found.member.state, {
          currentTool: briefToolLabel(execution.name, execution.arguments),
        })
      } catch {
        /* presentation only */
      }
    }
    try {
      return await next()
    } finally {
      if (toolKey) {
        const remaining = Math.max(0, (activeToolCounts.get(toolKey) ?? 1) - 1)
        if (remaining === 0) activeToolCounts.delete(toolKey)
        else activeToolCounts.set(toolKey, remaining)
        if (
          remaining === 0 &&
          found.record.engine.status === 'running' &&
          found.member.state === STATE.running &&
          found.member.currentTool !== null
        ) {
          try {
            found.record.engine.setMemberState(found.member.id, found.member.state, { currentTool: null })
          } catch {
            /* presentation only */
          }
        }
      }
    }
  })

  ctx.on('agent/disposed', ({ agent }) => {
    if (agent?.id) service.cleanupSession(agent.id)
  })

  // The monitor is a timer, not a model: it costs nothing and never sleeps.
  const timer = setInterval(() => {
    void service.poll().catch(() => {})
  }, 3000)

  ctx.effect(() => () => {
    clearInterval(timer)
    stopWatchdog()
    service.dispose()
  })
}
