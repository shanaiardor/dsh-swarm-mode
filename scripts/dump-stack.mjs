#!/usr/bin/env node
/**
 * Pause a spinning Host through its inspector and print the JS stack.
 *
 *   node scripts/dump-stack.mjs --port 9229
 *   node scripts/dump-stack.mjs --port 9229 --list
 *   node scripts/dump-stack.mjs --port 9229 --keep-paused --out stack.txt
 *
 * The Host must have been started with the watchdog's `inspectPort` (lib/watchdog.js
 * opens it at load): without a pre-opened inspector there is no way in after the
 * freeze, because the protocol needs a socket the spinning process never accepts.
 *
 * Runs on the Node in this shell (>= 22 for the global WebSocket), not inside DSH.
 */
import fs from 'node:fs'

const options = { port: 9229, keepPaused: false, out: null, list: false }

function usage() {
  process.stdout.write(
    [
      'Usage: node dump-stack.mjs [--port 9229] [--list] [--keep-paused] [--out file]',
      '',
      '  --port         inspector port opened by the swarm watchdog (default 9229)',
      '  --list         print inspector targets and exit',
      '  --keep-paused  leave the process paused after dumping (default: resume)',
      '  --out          also write the stack to a file',
      '',
    ].join('\n'),
  )
}

function parseArgs(argv) {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--port') {
      index += 1
      options.port = Number(argv[index])
    } else if (arg.startsWith('--port=')) {
      options.port = Number(arg.slice('--port='.length))
    } else if (arg === '--keep-paused') {
      options.keepPaused = true
    } else if (arg === '--list') {
      options.list = true
    } else if (arg === '--out') {
      index += 1
      options.out = argv[index]
    } else if (arg === '--help' || arg === '-h') {
      usage()
      process.exit(0)
    } else {
      process.stderr.write(`unknown argument: ${arg}\n`)
      usage()
      process.exit(2)
    }
  }
  if (!Number.isInteger(options.port) || options.port <= 0 || options.port > 65535) {
    process.stderr.write(`invalid port: ${options.port}\n`)
    process.exit(2)
  }
}

function nowIso() {
  return new Date().toISOString()
}

async function listTargets(port) {
  let response
  try {
    response = await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(5000),
    })
  } catch (cause) {
    throw new Error(
      `no inspector on 127.0.0.1:${port} (${cause?.message ?? cause}); was the Host started with watchdog.inspectPort > 0?`,
    )
  }
  if (!response.ok) throw new Error(`GET /json/list -> HTTP ${response.status}`)
  const payload = await response.json()
  if (!Array.isArray(payload) || payload.length === 0) throw new Error('inspector listed no targets')
  return payload
}

function openSocket(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url)
    const timer = setTimeout(() => reject(new Error('inspector websocket timed out')), 8000)
    socket.addEventListener(
      'open',
      () => {
        clearTimeout(timer)
        resolve(socket)
      },
      { once: true },
    )
    socket.addEventListener(
      'error',
      () => {
        clearTimeout(timer)
        reject(new Error('inspector websocket failed'))
      },
      { once: true },
    )
  })
}

parseArgs(process.argv.slice(2))

const targets = await listTargets(options.port)
if (options.list) {
  for (const target of targets) {
    process.stdout.write(`${target.title ?? '(untitled)'}  ${target.url ?? ''}\n`)
  }
  process.exit(0)
}

const target = targets[0]
const socket = await openSocket(target.webSocketDebuggerUrl)

/** scriptId -> source url, filled from Debugger.scriptParsed (ESM frames carry no url). */
const scripts = new Map()

let nextId = 1
const pending = new Map()
let onPaused = null

socket.addEventListener('message', (event) => {
  const text = typeof event.data === 'string' ? event.data : Buffer.from(event.data).toString('utf8')
  let message
  try {
    message = JSON.parse(text)
  } catch {
    return
  }
  if (message.method === 'Debugger.scriptParsed') {
    if (message.params?.scriptId) scripts.set(message.params.scriptId, message.params.url ?? '')
    return
  }
  if (message.id && pending.has(message.id)) {
    const waiter = pending.get(message.id)
    pending.delete(message.id)
    if (message.error) waiter.reject(new Error(`${waiter.method}: ${message.error.message}`))
    else waiter.resolve(message.result)
    return
  }
  if (message.method === 'Debugger.paused' && onPaused) {
    const resume = onPaused
    onPaused = null
    resume(message.params)
  }
})

function send(method, params = {}) {
  const id = nextId
  nextId += 1
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, method })
    socket.send(JSON.stringify({ id, method, params }))
    setTimeout(() => {
      if (pending.delete(id)) reject(new Error(`${method} timed out`))
    }, 12000).unref()
  })
}

function urlOf(frame) {
  if (frame.url) return frame.url
  const scriptId = frame.location?.scriptId
  return (scriptId && scripts.get(scriptId)) || `script:${scriptId ?? '?'}`
}

/** A few source lines around the paused line, so the report names what is spinning. */
async function sourceExcerpt(scriptId, lineNumber) {
  if (!scriptId || lineNumber === undefined) return []
  try {
    const result = await send('Debugger.getScriptSource', { scriptId })
    const source = result?.scriptSource
    if (typeof source !== 'string' || source.length > 4000000) return []
    const all = source.split('\n')
    const from = Math.max(0, lineNumber - 2)
    const to = Math.min(all.length - 1, lineNumber + 2)
    const lines = []
    for (let index = from; index <= to; index += 1) {
      const marker = index === lineNumber ? '>' : ' '
      lines.push(`   ${marker} ${String(index + 1).padStart(5, ' ')} | ${all[index] ?? ''}`)
    }
    return lines
  } catch {
    return [] // builtins and lazy sources are not always readable
  }
}

await send('Debugger.enable')
const paused = new Promise((resolve, reject) => {
  onPaused = resolve
  setTimeout(() => reject(new Error('no Debugger.paused within 10s')), 10000).unref()
})
await send('Debugger.pause')
const params = await paused

const frames = Array.isArray(params.callFrames) ? params.callFrames : []
const lines = [
  `# paused in ${target.title ?? '(untitled)'} (reason=${params.reason ?? 'other'}, pid=${target.pid ?? '?'})`,
  `# ${nowIso()}`,
]

if (frames.length === 0) {
  lines.push('# no JS frame on the stack: the loop was idle when the pause landed')
}

frames.forEach((frame, index) => {
  const name = frame.functionName || '(anonymous)'
  const location = frame.location ?? {}
  const line = Number(location.lineNumber ?? 0) + 1
  const column = Number(location.columnNumber ?? 0) + 1
  lines.push(`${String(index + 1).padStart(2, ' ')}. ${name}  ${urlOf(frame)}:${line}:${column}`)
})

const top = frames[0]
if (top) {
  const excerpt = await sourceExcerpt(top.location?.scriptId, top.location?.lineNumber)
  if (excerpt.length > 0) lines.push('', ...excerpt)
}

const report = `${lines.join('\n')}\n`
process.stdout.write(report)
if (options.out) {
  fs.writeFileSync(options.out, report, 'utf8')
  process.stdout.write(`# written to ${options.out}\n`)
}

if (!options.keepPaused) {
  try {
    await send('Debugger.resume')
  } catch {
    /* the target may already be gone */
  }
}

socket.close()
