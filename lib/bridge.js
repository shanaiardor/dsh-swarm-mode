/**
 * Host side of the dashboard channel.
 *
 * Exact routes are registered on the Connection carrier, so the carrier applies its
 * own authentication and refuses every non-owner peer before the handler runs. The
 * page reaches them with a document-relative `api/swarm-mode/...` URL.
 */

const BASE = '/api/swarm-mode'

export function installRoutes(ctx, service) {
  /** @type {Map<string, Set<(frame: unknown) => void>>} */
  const subscribers = new Map()
  /** @type {Map<string, { view: unknown, timer: ReturnType<typeof setTimeout> }>} */
  const queued = new Map()
  /** @type {Set<() => void>} */
  const activeStreams = new Set()

  const deliver = (sessionId, view) => {
    const set = subscribers.get(sessionId)
    if (!set) return
    for (const send of [...set]) {
      try {
        send({ type: 'state', view })
      } catch {
        set.delete(send)
      }
    }
  }

  /*
   * Coalesce: the engine touches on every state change and twice per tool call, and
   * one frame carries the whole board. Sending each of them made the Host serialize
   * and the page re-render several times per second, which is what froze the panel.
   * Only the newest view inside a short window is sent.
   */
  const broadcast = (sessionId, view) => {
    const set = subscribers.get(sessionId)
    if (!set || set.size === 0) return
    const pending = queued.get(sessionId)
    if (pending) {
      pending.view = view
      return
    }
    const slot = {
      view,
      timer: setTimeout(() => {
        queued.delete(sessionId)
        deliver(sessionId, slot.view)
      }, 120),
    }
    if (typeof slot.timer?.unref === 'function') slot.timer.unref()
    queued.set(sessionId, slot)
  }

  /** Drop a queued frame for one peer group, e.g. once its last listener leaves. */
  const dropQueued = (sessionId) => {
    const pending = queued.get(sessionId)
    if (!pending) return
    clearTimeout(pending.timer)
    queued.delete(sessionId)
  }

  service.setBroadcaster(broadcast)

  const jsonResponse = (value, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    })

  const stateDisposer = ctx.connection.fetch.register({
    path: `${BASE}/state`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      const url = new URL(request.url)
      const sessionId = url.searchParams.get('sessionId') ?? ''
      // The composer button polls this every 12s and only needs the status line; it
      // must not pull the whole board with every message payload attached.
      const slim = url.searchParams.get('slim') === '1'
      try {
        service.noteClientContact?.()
        return jsonResponse({ view: service.view(sessionId, slim ? { compact: true } : {}) })
      } catch (cause) {
        return jsonResponse({ error: String(cause?.message ?? cause) }, 500)
      }
    },
  })

  const actionDisposer = ctx.connection.fetch.register({
    path: `${BASE}/action`,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body = {}
      try {
        body = await request.json()
      } catch {
        return jsonResponse({ ok: false, error: 'invalid JSON body' }, 400)
      }
      const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : ''
      const verb = typeof body?.verb === 'string' ? body.verb : ''
      const payload = body?.payload && typeof body.payload === 'object' ? body.payload : {}
      try {
        const result = await service.act(sessionId, verb, payload)
        return jsonResponse(result, result.ok === false ? 400 : 200)
      } catch (cause) {
        return jsonResponse({ ok: false, error: String(cause?.message ?? cause) }, 500)
      }
    },
  })

  const streamDisposer = ctx.connection.fetch.register({
    path: `${BASE}/stream`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      const sessionId = new URL(request.url).searchParams.get('sessionId') ?? ''
      service.noteClientContact?.()
      const encoder = new TextEncoder()
      let heartbeat = null
      let cleaned = false
      let cleanup = () => {}
      const stream = new ReadableStream({
        start(controller) {
          const set = subscribers.get(sessionId) ?? new Set()
          const send = (frame) => {
            if (cleaned) return
            try {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`))
            } catch {
              cleanup()
            }
          }
          cleanup = () => {
            if (cleaned) return
            cleaned = true
            activeStreams.delete(cleanup)
            if (heartbeat) {
              clearInterval(heartbeat)
              heartbeat = null
            }
            set.delete(send)
            if (set.size === 0) {
              subscribers.delete(sessionId)
              dropQueued(sessionId)
            }
            try {
              controller.close()
            } catch {
              /* already closed */
            }
          }
          activeStreams.add(cleanup)
          set.add(send)
          subscribers.set(sessionId, set)
          if (request.signal.aborted) {
            cleanup()
            return
          }
          send({ type: 'state', view: service.view(sessionId) })
          heartbeat = setInterval(() => {
            if (cleaned) return
            try {
              controller.enqueue(encoder.encode(': ping\n\n'))
            } catch {
              cleanup()
            }
          }, 15000)
          request.signal.addEventListener('abort', cleanup, { once: true })
        },
        cancel() {
          cleanup()
        },
      })
      return new Response(stream, {
        headers: {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store',
          connection: 'keep-alive',
        },
      })
    },
  })

  ctx.effect(() => () => {
    for (const sessionId of [...queued.keys()]) dropQueued(sessionId)
    for (const closeStream of [...activeStreams]) closeStream()
    activeStreams.clear()
    subscribers.clear()
    void stateDisposer()
    void actionDisposer()
    void streamDisposer()
  })
}
