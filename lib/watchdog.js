/**
 * Host freeze watchdog.
 *
 * The Host once froze with its main thread pinned at ~100% of one core while its
 * HTTP server held the socket open and rejected every new connection: a synchronous
 * JS spin starves the event loop, so there is no crash, no crash log, and no timer
 * that could report it from inside. This module records the two things that survive
 * that situation:
 *
 *  - a lag sampler: a stall is measured once the loop recovers, which is exactly how
 *    a long-but-finite block looks (an infinite one never gets here, and its silence
 *    is what the heartbeat file timestamps);
 *  - a pre-opened inspector port: an infinite loop can be paused from outside
 *    through it, and that pause yields the JS stack naming the spinning line.
 *
 * Everything here is fail-safe and unref'd: a probe must never keep the Host alive
 * or take it down.
 */
import fs from 'node:fs'
import inspector from 'node:inspector'
import os from 'node:os'
import path from 'node:path'

const MAX_LOG_BYTES = 2 * 1024 * 1024

function nowIso() {
  return new Date().toISOString()
}

function describeError(cause) {
  try {
    return String(cause?.message ?? cause ?? 'unknown')
  } catch {
    return 'unknown'
  }
}

function ensureDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true })
    return true
  } catch {
    return false
  }
}

function rotate(file) {
  try {
    if (fs.statSync(file).size < MAX_LOG_BYTES) return
    fs.renameSync(file, `${file}.1`)
  } catch {
    /* absent or locked: nothing to rotate */
  }
}

function appendJsonl(file, record) {
  try {
    rotate(file)
    fs.appendFileSync(file, `${JSON.stringify(record)}\n`, 'utf8')
    return true
  } catch {
    return false
  }
}

function defaultDir() {
  const override = process.env.DSH_WATCHDOG_DIR
  if (typeof override === 'string' && override.length > 0) return override
  try {
    // Next to the profile, so the evidence travels with the installation.
    return path.join(os.homedir(), '.dsh', 'logs', 'watchdog')
  } catch {
    return path.join(process.cwd(), '.dsh-watchdog')
  }
}

export function installWatchdog(_ctx, config = {}) {
  const settings = config && typeof config === 'object' ? config : {}
  if (settings.enabled === false) return () => {}

  const intervalMs = Math.max(50, Number(settings.intervalMs) || 500)
  const stallMs = Math.max(intervalMs * 2, Number(settings.stallMs) || 2000)
  const heartbeatMs = Math.max(intervalMs, Number(settings.heartbeatMs) || 10000)
  const wantedPort = Math.max(0, Math.min(65535, Math.round(Number(settings.inspectPort) || 0)))

  const dir = defaultDir()
  ensureDir(dir)
  const logFile = path.join(dir, 'watchdog.jsonl')
  const heartbeatFile = path.join(dir, 'watchdog-heartbeat.json')

  const record = (entry) => appendJsonl(logFile, { at: nowIso(), pid: process.pid, ...entry })

  let inspectorOpen = false
  let inspectorUrl = null
  if (wantedPort > 0) {
    try {
      // 127.0.0.1 only: the debugger is a code-execution endpoint for this machine.
      inspector.open(wantedPort, '127.0.0.1', false)
      inspectorOpen = true
      inspectorUrl = typeof inspector.url === 'function' ? inspector.url() : null
    } catch (cause) {
      record({ kind: 'inspector-failed', port: wantedPort, error: describeError(cause) })
    }
  }

  record({
    kind: 'start',
    intervalMs,
    stallMs,
    inspectPort: inspectorOpen ? wantedPort : 0,
    inspectorUrl,
    dir,
  })

  let ticks = 0
  let stalls = 0
  let maxLagMs = 0
  let expectedAt = Date.now()
  let lastHeartbeatAt = 0

  const snapshot = () => {
    const out = {}
    try {
      const mem = process.memoryUsage()
      out.rssMB = Math.round(mem.rss / 1048576)
      out.heapUsedMB = Math.round(mem.heapUsed / 1048576)
    } catch {
      /* memory stats are optional */
    }
    try {
      const resources = process.getActiveResourcesInfo?.()
      if (Array.isArray(resources)) out.activeResources = resources.length
    } catch {
      /* resource stats are optional */
    }
    return out
  }

  const tick = () => {
    const at = Date.now()
    const lag = at - expectedAt
    expectedAt = at
    ticks += 1
    if (lag > maxLagMs) maxLagMs = lag
    if (lag >= stallMs) {
      stalls += 1
      record({ kind: 'stall', lagMs: Math.round(lag), tick: ticks, ...snapshot() })
    }
    if (at - lastHeartbeatAt >= heartbeatMs) {
      lastHeartbeatAt = at
      // A stalled Host cannot rewrite this file, so a stale mtime is the one freeze
      // signal another process can see without attaching to anything.
      try {
        fs.writeFileSync(
          heartbeatFile,
          JSON.stringify({
            at: nowIso(),
            pid: process.pid,
            ticks,
            stalls,
            maxLagMs,
            uptimeSec: Math.round(process.uptime()),
            inspectPort: inspectorOpen ? wantedPort : 0,
          }),
          'utf8',
        )
      } catch {
        /* a heartbeat that cannot be written is not worth crashing over */
      }
    }
  }

  const timer = setInterval(tick, intervalMs)
  timer.unref?.()

  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    try {
      clearInterval(timer)
    } catch {
      /* already cleared */
    }
    if (inspectorOpen) {
      try {
        inspector.close()
      } catch {
        /* closing a dead inspector is not an error */
      }
      inspectorOpen = false
    }
  }
}
