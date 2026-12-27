/**
 * Swarm runtime: launches each member as a real child agent through the subagent
 * manager, wakes them from board mentions, and reads their token usage.
 *
 * Wake model: every wake starts a fresh activation whose prompt is the role
 * briefing plus the member's own inbox rows (mentions plus recent key events).
 * That IS the subscription filter — a worker never receives the whole board, and
 * a sleeping member costs nothing because its activation holds no running turn.
 */
import { MESSAGE_TYPE, ROLE, STATE } from './engine.js'

const NAME_RE = /^[a-z][a-z0-9-]{0,31}$/

// How many renamed candidates a wake may try after the first name collides. The wake
// itself is never allowed to fail on naming alone; see the wake path for the fallback.
const MAX_NAME_RETRIES = 2

const NOTICE_SUMMARY_MAX_CHARS = 120

function noticeSummary(text) {
  const firstLine =
    String(text ?? '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? '蜂群通知'
  const collapsed = firstLine.replace(/\s+/g, ' ')
  return collapsed.length <= NOTICE_SUMMARY_MAX_CHARS
    ? collapsed
    : `${collapsed.slice(0, NOTICE_SUMMARY_MAX_CHARS - 1)}…`
}

function safeChildName(name) {
  const cleaned = String(name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const prefixed = /^[a-z]/.test(cleaned) ? cleaned : `w-${cleaned}`.replace(/^-+/, '')
  const trimmed = prefixed.slice(0, 32)
  if (trimmed === 'lead' || trimmed.length === 0) return 'worker'
  return NAME_RE.test(trimmed) ? trimmed : 'worker'
}

function modelOptions(selection, ctx) {
  if (!selection) return undefined
  if (typeof selection === 'object' && selection.model) {
    return {
      ...(selection.provider ? { provider: selection.provider } : {}),
      model: selection.model,
      ...(selection.reasoningEffort ? { reasoningEffort: selection.reasoningEffort } : {}),
    }
  }
  const text = String(selection).trim()
  if (text.length === 0) return undefined
  const slash = text.indexOf('/')
  if (slash <= 0) return { model: text }
  const prefix = text.slice(0, slash)
  const rest = text.slice(slash + 1)
  let providers = null
  try {
    providers = ctx?.get?.('llm')?.listProviders?.()
  } catch {
    providers = null
  }
  if (Array.isArray(providers) && providers.length > 0) {
    const known = providers.some((p) => p && p.id === prefix)
    if (!known) return { model: text }
  }
  return { provider: prefix, model: rest }
}

function inboxLines(inbox) {
  if (!inbox || inbox.length === 0) return '- (nothing new)'
  return inbox
    .map((message) => {
      const attachment = message.attachment
        ? message.attachment.kind === 'diff'
          ? ` [diff +${message.attachment.added} -${message.attachment.removed} across ${message.attachment.files.length} files]`
          : ` [tests ${message.attachment.passed} passed ${message.attachment.failed} failed]`
        : ''
      return `#${message.seq} ${message.type} @${message.from}: ${message.text}${attachment}`
    })
    .join('\n')
}

function scopeLines(member) {
  const write = (member.files ?? []).map((file) => `- ${file}`)
  const read = (member.readOnlyFiles ?? []).map((file) => `- ${file}`)
  return [
    'Write scope (enforced by the tool layer — a write outside it is refused):',
    write.length > 0 ? write.join('\n') : '- (none assigned)',
    read.length > 0 ? `\nRead-only references:\n${read.join('\n')}` : '',
  ].join('\n')
}

const BOARD_PROTOCOL = `Board protocol
- You talk to the swarm only through the shared board: call \`swarm_post\` with your message. An \`@name\` in the text wakes that member; \`@verifiers\` wakes the verifier; \`@all\` wakes everyone.
- Read the board with \`swarm_status\` (members, states, budget, recent messages, and your own inbox).
- Never claim work you did not do: report real test output and real file changes.`

function workerPrompt(record, member) {
  const inbox = record.engine.inboxFor(member.id)
  return `You are @${member.name}, a Worker in a swarm working on this task:

${record.engine.task}

Your assignment
${member.task || '(see the board messages below)'}

${scopeLines(member)}

${BOARD_PROTOCOL}
- When your slice is implemented and the tests that cover it pass, post a \`DIFF_SUMMARY\` listing each changed file with its added/removed line counts (and a short patch excerpt for the important hunk), then \`@verifier\` ask for review.
- If the verifier answers \`REVIEW_REJECT\` and mentions you, fix exactly the listed points and post again. Do not restart unrelated work.
- If you need a file outside your scope, post a \`QUESTION\` to \`@coordinator\` and stop; do not write it yourself.
- Do not use shell commands or redirection to modify files outside your write scope.
- Finish your turn as soon as your submission is posted. Waiting is free: you will be woken with a new activation when there is news.

Messages since your last wake
${inboxLines(inbox)}`
}

function verifierPrompt(record, member) {
  const inbox = record.engine.inboxFor(member.id)
  const assignment = member.task ? `\nYour assignment\n${member.task}\n` : ''
  return `You are @${member.name}, the Verifier of a swarm working on this task:

${record.engine.task}
${assignment}
You review submissions; you never edit business code and you never implement fixes yourself.

${BOARD_PROTOCOL}

Review procedure
1. Read the accepted criteria, then read what actually changed (the diff on the board, or \`git diff\`/\`git status\` in the workspace).
2. Run the tests, type checks, or linters that cover the change. Report the real command and its real result.
3. Post exactly one verdict, always mentioning the worker:
   - \`REVIEW_PASS\` to @worker — say what you verified and which command you ran.
   - \`REVIEW_REJECT\` to @worker — list the minimal, concrete fixes, one per line. Attach the failing test output as a \`tests\` attachment when tests fail.
4. A rejection must be actionable in one round; do not reject for style you would not enforce elsewhere.
5. Finish your turn after posting the verdict.

Messages since your last wake
${inboxLines(inbox)}`
}

function memberPrompt(record, member) {
  if (member.role === ROLE.verifier) return verifierPrompt(record, member)
  return workerPrompt(record, member)
}

function abortedError() {
  const error = new Error('wake cancelled')
  error.name = 'AbortError'
  return error
}

function createGate(limit) {
  let active = 0
  const waiters = []

  const settle = (waiter) => {
    if (waiter.done) return
    waiter.done = true
    try {
      waiter.signal?.removeEventListener?.('abort', waiter.onAbort)
    } catch {
      /* ignore */
    }
  }

  return {
    /** Resolves once a slot is owned; the caller must hand it back with `release`. */
    acquire(signal) {
      if (signal?.aborted) return Promise.reject(abortedError())
      if (active < limit) {
        active += 1
        return Promise.resolve()
      }
      return new Promise((resolve, reject) => {
        const waiter = { resolve, reject, signal, done: false, onAbort: null }
        waiter.onAbort = () => {
          const index = waiters.indexOf(waiter)
          if (index >= 0) waiters.splice(index, 1)
          settle(waiter)
          reject(abortedError())
        }
        waiters.push(waiter)
        try {
          signal?.addEventListener?.('abort', waiter.onAbort, { once: true })
        } catch {
          /* a signal without listeners still works, it just cannot be cancelled */
        }
      })
    },
    /**
     * Hands the held slot straight to the next waiter. Decrementing first and
     * incrementing after the await would read as "one slot free" and over-admit a
     * third caller, which is how a swarm runs past its own concurrency limit.
     */
    release() {
      const next = waiters.shift()
      if (next) {
        settle(next)
        next.resolve()
        return
      }
      active = Math.max(0, active - 1)
    },
    /** Rejects every queued waiter, so an abort cannot leave promises pending. */
    drain(reason) {
      while (waiters.length > 0) {
        const waiter = waiters.shift()
        settle(waiter)
        waiter.reject(new Error(reason ?? 'swarm stopped'))
      }
      active = 0
    },
  }
}

export function createRuntime(ctx, service) {
  /** @type {Map<string, any>} */
  const entries = new Map()
  /** @type {Map<string, number>} how many times each member has been woken in a coordinator session */
  const wakeCounts = new Map()
  /** @type {Map<string, { input: number, output: number, contextTokens: number }>} */
  const settled = new Map()
  /** @type {Map<string, ReturnType<typeof createGate>>} */
  const gates = new Map()
  /** @type {Map<string, Set<string>>} members active or queued when pauseAll ran */
  const pausedMembers = new Map()

  const key = (record, member) => `${record.coordinatorSessionId}:${member.id}`

  const subagents = () => {
    try {
      return ctx.get('subagents')
    } catch {
      return undefined
    }
  }

  const parentOf = (record) => {
    try {
      return ctx.agents.get(record.coordinatorSessionId) ?? null
    } catch {
      return null
    }
  }

  const isChildRunning = (activation) => {
    if (!activation?.childId) return false
    try {
      return ctx.agents.get(activation.childId)?.status === 'running'
    } catch {
      return false
    }
  }

  function gateFor(record) {
    let gate = gates.get(record.coordinatorSessionId)
    if (!gate) {
      const limit = Math.max(1, record.engine.plan?.maxConcurrency ?? record.engine.maxWorkers)
      gate = createGate(limit)
      gates.set(record.coordinatorSessionId, gate)
    }
    return gate
  }

  function releaseEntry(entry) {
    if (!entry || entry.released) return
    entry.released = true
    entry.settling = true
    entries.delete(entry.key)
    entry.controller.abort()
    // The activation may not exist yet when an abort lands between the slot grant
    // and `startActivation` resolving.
    Promise.resolve(entry.activation?.dispose?.()).catch(() => {})
  }

  async function deliverLive(record, entry, text) {
    if (!entry || entry.released || entry.settling || !entry.activation) return false
    if (!isChildRunning(entry.activation)) return false
    const parent = parentOf(record)
    const sub = subagents()
    if (!parent || !sub) return false
    try {
      await sub.sendMessage(
        parent,
        entry.activation.childId,
        [{ type: 'text', text }],
        { signal: new AbortController().signal },
      )
      return true
    } catch {
      return false
    }
  }

  function scheduleFollowup(fn) {
    const timer = setTimeout(() => {
      void Promise.resolve().then(fn).catch(() => {})
    }, 0)
    timer.unref?.()
  }

  async function startMember(record, member, reason) {
    if (!member) return false
    // Neither of these is spawned: the coordinator IS the parent session, and the
    // monitor is a timer. Spawning them forked a second, context-less agent.
    if (member.role === ROLE.coordinator || member.role === ROLE.monitor) return false
    const entryKey = key(record, member)
    if (entries.has(entryKey)) return false
    const parent = parentOf(record)
    const sub = subagents()
    if (!parent || !sub) {
      const msg = !parent
        ? 'the coordinating conversation is no longer live'
        : 'the subagent service is unavailable in this profile'
      record.engine.setMemberState(member.id, STATE.blocked, { note: msg })
      record.engine.post({
        from: 'monitor',
        type: MESSAGE_TYPE.systemAlert,
        mentions: ['coordinator'],
        text: `无法启动 @${member.name}：${msg}`,
      })
      return false
    }

    const gate = gateFor(record)
    const controller = new AbortController()
    let resolveDone = () => {}
    const done = new Promise((resolve) => {
      resolveDone = resolve
    })
    const entry = {
      key: entryKey,
      memberId: member.id,
      controller,
      released: false,
      settling: false,
      activation: null,
      promptSeq: null,
      pendingWake: false,
      pendingDirect: [],
      done,
      resolveDone,
    }
    // Reserve the key before the first await: two board messages can wake the same
    // member in one tick, and checking `entries` only after the gate resolved started
    // two children for one member — the second overwrote the first's entry, so the
    // first one's cleanup deleted the survivor and left it stuck.
    entries.set(entry.key, entry)

    // The slot is handed back exactly once: when the activation settles, when the
    // start fails, or when the wake is cancelled while queued. A leaked slot stalls
    // every later wake of every member for the rest of the session.
    let slotHeld = false
    try {
      await gate.acquire(controller.signal)
      slotHeld = true
    } catch {
      releaseEntry(entry)
      entry.resolveDone()
      return false
    }
    if (record.engine.status !== 'running') {
      releaseEntry(entry)
      if (slotHeld) {
        slotHeld = false
        gate.release()
      }
      entry.resolveDone()
      return false
    }

    try {
      record.engine.setMemberState(member.id, STATE.running, reason ? { note: reason } : {})
      // A child name is reserved per parent for good: waking the same member a second
      // time (a second verifier review, a re-woken worker) collides with that member's
      // own first activation. That error used to escape this function as an unhandled
      // rejection, which the Host reports as a fatal load failure and exits on.
      //
      // So a member's Nth wake gets its own name — `upgrade`, `upgrade-2`, `upgrade-3`
      // — taken from the wake ordinal instead of from a retry ladder. The cap bounds
      // only genuine collisions: a restored session still owns the names it used.
      const baseName = safeChildName(member.name)
      const stem = baseName.slice(0, 25)
      let promptSeq = record.engine.seq
      // Workers and verifiers must not inherit the coordinator persona from preset-swarm:
      // its system prompt says "You are the swarm coordinator... Never edit business code".
      let childPreset
      try {
        const presets = ctx.get?.('agentPresets')
        if (presets) {
          const configured = record.engine.config?.workerPreset
          if (typeof configured === 'string' && configured.trim().length > 0) {
            childPreset = configured.trim()
          } else if (presets.composedPreset?.(parent.ctx) === 'swarm') {
            childPreset = 'standard'
          }
        }
      } catch {
        childPreset = undefined
      }
      const resolvedModelOptions = modelOptions(member.model, ctx)
      const launch = (childName) => {
        promptSeq = record.engine.seq
        entry.promptSeq = promptSeq
        return sub.startActivation({
          provider: 'spawn',
          label:
            !childName || childName === baseName
              ? `swarm · ${member.name}`
              : `swarm · ${member.name} · ${childName}`,
          ...(childName && NAME_RE.test(childName) ? { name: childName } : {}),
          parent,
          cwd: service.cwdFor(parent),
          ...(childPreset ? { agentPreset: childPreset } : {}),
          prompt: [{ type: 'text', text: memberPrompt(record, member) }],
          delivery: 'caller',
          maxDepth: 1,
          signal: controller.signal,
          ...(resolvedModelOptions ? { agentOptions: resolvedModelOptions } : {}),
        })
      }

      const wakeCount = wakeCounts.get(entryKey) ?? 0
      let activation = null
      let shadowName = null
      for (let attempt = 0; attempt <= MAX_NAME_RETRIES; attempt += 1) {
        const ordinal = wakeCount + attempt + 1
        const childName = ordinal === 1 ? baseName : `${stem}-${ordinal}`
        try {
          activation = await launch(childName)
          wakeCounts.set(entryKey, ordinal)
          shadowName = ordinal === 1 ? null : childName
          break
        } catch (cause) {
          // A restored session still owns the names its earlier wakes used, so every
          // candidate can be taken even though this process never used one.
          if (cause?.code !== 'DUPLICATE_AGENT_NAME') throw cause
        }
      }
      if (!activation) {
        // Out of candidates: finish the wake under a suffix that cannot collide with
        // an older one (and fall back to an auto-generated name if even that collides).
        const fallback = `${stem}-x${Date.now().toString(36).slice(-4)}`
        try {
          activation = await launch(fallback)
          shadowName = fallback
        } catch (cause) {
          if (cause?.code !== 'DUPLICATE_AGENT_NAME') throw cause
          activation = await launch('')
          shadowName = null
        }
      }
      entry.activation = activation
      record.engine.setMemberState(member.id, STATE.running, { sessionId: activation.childId })
      record.engine.markWoken(member.id, promptSeq)
      if (shadowName) {
        // A renamed child costs tokens like any other, so it must not look like a new
        // member, and the coordinator needs its real name to reach it.
        record.engine.setMemberState(member.id, STATE.running, {
          note: `子 agent ${shadowName}（该成员已多次唤醒）`,
        })
      }

      // Flush any direct instructions or board messages that arrived while `launch` was in flight.
      const lateDirect = entry.pendingDirect.splice(0)
      const deliveredDirectSeqs = new Set()
      if (lateDirect.length > 0) {
        const directText = lateDirect.map((item) => item.text).join('\n')
        const ok = await deliverLive(record, entry, `Correction from the user (highest priority):\n${directText}`)
        if (ok) {
          for (const item of lateDirect) {
            if (item.seq != null) deliveredDirectSeqs.add(item.seq)
          }
        } else {
          entry.pendingDirect.push(...lateDirect)
        }
      }
      const lateInbox = record.engine
        .actionableInboxFor(member.id)
        .filter((msg) => msg.seq > promptSeq && !deliveredDirectSeqs.has(msg.seq))
      if (lateInbox.length > 0) {
        const formatted = lateInbox
          .map((msg) => `New board message:\n#${msg.seq} ${msg.type} @${msg.from}: ${msg.text}`)
          .join('\n\n')
        const ok = await deliverLive(record, entry, formatted)
        if (ok) record.engine.markWoken(member.id)
        else entry.pendingWake = true
      } else if (deliveredDirectSeqs.size > 0) {
        record.engine.markWoken(member.id, Math.max(...deliveredDirectSeqs))
      }

      activation.result
        .then((result) => {
          entry.settling = true
          if (entry.released) return
          // Take a final reading before the child session disappears so turns shorter
          // than the 3s poll interval are never dropped from token totals.
          const finalReading = sessionUsageOf(ctx.agents.get(activation.childId)?.session)
          const previous = settled.get(entryKey) ?? { input: 0, output: 0, contextTokens: 0 }
          const last = finalReading ?? entry.lastReading ?? { input: 0, output: 0, contextTokens: 0 }
          const nextSettled = {
            input: previous.input + last.input,
            output: previous.output + last.output,
            contextTokens: last.contextTokens || previous.contextTokens,
          }
          settled.set(entryKey, nextSettled)
          if (nextSettled.input + nextSettled.output > 0) {
            record.engine.recordUsage(member.id, nextSettled)
          }
          const stopReason = result?.stopReason ?? 'completed'
          if (stopReason === 'error' || stopReason === 'max-tokens' || stopReason === 'refusal') {
            record.engine.setMemberState(member.id, STATE.blocked, {
              note: result?.diagnostic ? String(result.diagnostic).slice(0, 300) : `worker stopped (${stopReason})`,
            })
            record.engine.post({
              from: 'monitor',
              type: MESSAGE_TYPE.systemAlert,
              mentions: ['coordinator'],
              text: `@${member.name} 运行异常结束（stopReason=${stopReason}），已挂起等待处理。`,
            })
          } else if (member.state === STATE.running) {
            record.engine.setMemberState(member.id, STATE.sleeping)
          }
        })
        .catch((cause) => {
          entry.settling = true
          if (entry.released) return
          if (member.state === STATE.running) {
            record.engine.setMemberState(member.id, STATE.blocked, { note: String(cause?.message ?? cause) })
          }
        })
        .finally(() => {
          entry.settling = true
          const liveSwarm = !entry.released && record.engine.status === 'running'
          const queuedDirect = liveSwarm && member.state !== STATE.completed ? entry.pendingDirect.splice(0) : []
          const shouldRewake =
            liveSwarm &&
            member.state === STATE.sleeping &&
            (entry.pendingWake || record.engine.actionableInboxFor(member.id).length > 0)
          releaseEntry(entry)
          if (slotHeld) {
            slotHeld = false
            gate.release()
          }
          entry.resolveDone()
          if (queuedDirect.length > 0) {
            const mergedText = queuedDirect.map((item) => item.text).join('\n')
            const lastSeq = queuedDirect.reduce((max, item) => (item.seq != null ? Math.max(max, item.seq) : max), 0)
            scheduleFollowup(() => runtime.deliver(record, member, mergedText, lastSeq > 0 ? { seq: lastSeq } : {}))
          } else if (shouldRewake) {
            scheduleFollowup(() => runtime.wake(record, member, null))
          } else if (liveSwarm) {
            scheduleFollowup(() => service.notifyAllIdle?.(record))
          }
        })
    } catch (cause) {
      entries.delete(entry.key)
      controller.abort()
      if (slotHeld) {
        slotHeld = false
        gate.release()
      }
      if (!entry.released) {
        entry.released = true
        entry.settling = true
        record.engine.setMemberState(member.id, STATE.blocked, { note: String(cause?.message ?? cause) })
        record.engine.post({
          from: 'monitor',
          type: MESSAGE_TYPE.systemAlert,
          // Never mention @member without an explicit target list: that re-woke the
          // failed member on the microtask queue and spun at 100% CPU.
          mentions: ['coordinator'],
          text: `无法启动 @${member.name}：${String(cause?.message ?? cause)}`,
        })
      }
      entry.resolveDone()
      // Never rethrow: every caller is a fire-and-forget wake, and an escaped rejection
      // takes the whole Host down. The member is blocked and the board carries the reason.
      return false
    }
    return true
  }

  function sessionUsageOf(session) {
    if (!session) return null
    try {
      const snapshot = ctx.sessionProjections.getProjections(session, ['tokenUsage'])
      const usage = snapshot?.values?.tokenUsage
      if (!usage) return { input: 0, output: 0, contextTokens: 0 }
      // `ctx.tokenMeter` throws when the plugin does not inject it, which used to
      // discard the whole reading; resolve it optionally through ctx.get instead.
      let pressure
      try {
        pressure = ctx.get?.('tokenMeter')?.contextPressure?.(session)
      } catch {
        pressure = undefined
      }
      return {
        input:
          Number(usage.uncachedInputTokens ?? 0) +
          Number(usage.cacheReadTokens ?? 0) +
          Number(usage.cacheWriteTokens ?? 0),
        output: Number(usage.outputTokens ?? 0),
        contextTokens: Number(pressure?.pressureTokens ?? 0),
      }
    } catch {
      return null
    }
  }

  const runtime = {
    async launchApproved(record, approved) {
      const members = record.engine
        .listMembers()
        .filter((member) => member.role === ROLE.worker || member.role === ROLE.verifier)
      for (const member of members) {
        record.engine.setMemberState(member.id, STATE.sleeping, { note: member.note })
      }
      // Only workers start now. The verifier has nothing to review yet, and waking
      // it here burned a full turn on an empty board; it wakes on @verifier instead.
      const workers = members.filter((member) => member.role === ROLE.worker)
      for (const worker of workers) {
        startMember(record, worker).catch(() => {})
      }
      if (approved?.verifier) {
        const verifier = record.engine.getMember(approved.verifier)
        if (verifier) {
          record.engine.post({
            from: 'coordinator',
            type: MESSAGE_TYPE.taskAssign,
            // No @handle on purpose: this line must not wake the verifier early.
            text: `${verifier.name} 已就位：Worker 提交后请审查并给出 REVIEW_PASS / REVIEW_REJECT。`,
            mentions: [],
          })
        }
      }
    },

    async wake(record, member, message, options = {}) {
      if (!member) return
      if (member.role === ROLE.monitor) return
      if (record.engine.status !== 'running') return
      if (member.role === ROLE.coordinator) {
        // Wake the real coordinator session. Spawning a child named "coordinator"
        // forked an agent with none of the planning context, which is why the board
        // could look alive while the actual coordinator never saw a word of it.
        const from = message?.from ? `@${message.from}` : '系统'
        const text = message?.text ? `\n\n${message.text}` : ''
        await runtime.notifyCoordinator(record, `【公告板】${from}：${message?.type ?? 'CHAT'}${text}`)
        record.engine.markWoken(member.id)
        return
      }
      if (
        member.state === STATE.blocked ||
        member.state === STATE.pausedQuota ||
        member.state === STATE.completed
      ) {
        return
      }
      const entryKey = key(record, member)
      const existing = entries.get(entryKey)
      if (existing) {
        if (!existing.activation) {
          existing.pendingWake = true
          return
        }
        const sent = await deliverLive(
          record,
          existing,
          `New board message:\n#${message?.seq ?? '?'} ${message?.type ?? 'CHAT'} @${message?.from ?? 'system'}: ${message?.text ?? ''}`,
        )
        if (sent) {
          record.engine.markWoken(member.id)
          return
        }
        // Child is already idle/closing in subagent manager; wait for its entry to
        // settle instead of calling sendMessage (which would restore a ghost child).
        existing.pendingWake = true
        if (options.nonBlocking) return
        await existing.done
        if (
          record.engine.status !== 'running' ||
          member.state === STATE.blocked ||
          member.state === STATE.pausedQuota ||
          member.state === STATE.completed ||
          entries.has(entryKey)
        ) {
          return
        }
      }
      const startPromise = startMember(record, member)
      if (options.nonBlocking) {
        void startPromise.catch(() => {})
        return
      }
      await startPromise
    },

    async deliver(record, member, text, options = {}) {
      if (!member) return false
      if (member.role === ROLE.monitor) return false
      if (member.role === ROLE.coordinator) {
        const sent = await runtime.notifyCoordinator(record, `【用户纠偏】${text}`)
        if (sent) record.engine.markWoken(member.id)
        return sent
      }
      if (record.engine.status !== 'running') return false
      if (member.state === STATE.pausedQuota || member.state === STATE.completed) return false
      if (member.state === STATE.blocked) {
        member.rejectCount = 0
        record.engine.setMemberState(member.id, STATE.sleeping, { note: '用户纠偏解除阻塞' })
      }
      const entryKey = key(record, member)
      const existing = entries.get(entryKey)
      if (existing) {
        if (!existing.activation) {
          // Only queue a live steer if launch() has already snapshot the board inbox;
          // otherwise the board message posted by `intervene` will be read into the prompt.
          if (existing.promptSeq !== null) existing.pendingDirect.push({ text, seq: options.seq ?? null })
          return true
        }
        const sent = await deliverLive(record, existing, `Correction from the user (highest priority):\n${text}`)
        if (sent) {
          record.engine.markWoken(member.id, options.seq ?? undefined)
          return true
        }
        if (options.nonBlocking && !existing.released) {
          existing.pendingDirect.push({ text, seq: options.seq ?? null })
          return true
        }
        await existing.done
        if (record.engine.status !== 'running' || entries.has(entryKey)) return false
      }
      const startPromise = startMember(record, member, '用户纠偏')
      if (options.nonBlocking) {
        void startPromise.catch(() => {})
        return true
      }
      return await startPromise
    },

    async sleep(record, member) {
      const existing = entries.get(key(record, member))
      if (!existing) return
      if (!existing.activation) {
        releaseEntry(existing)
        return
      }
      try {
        subagents()?.interrupt?.(existing.activation.childId, { kind: 'user' })
      } catch {
        /* ignore */
      }
    },

    async pauseAll(record) {
      const interrupted = pausedMembers.get(record.coordinatorSessionId) ?? new Set()
      for (const entry of [...entries.values()]) {
        if (!entry.key.startsWith(`${record.coordinatorSessionId}:`)) continue
        if (!entry.released && !entry.settling) interrupted.add(entry.memberId)
        try {
          if (entry.activation?.childId) {
            subagents()?.interrupt?.(entry.activation.childId, { kind: 'user' })
          } else if (!entry.released) {
            releaseEntry(entry)
          }
        } catch {
          /* ignore */
        }
      }
      if (interrupted.size > 0) pausedMembers.set(record.coordinatorSessionId, interrupted)
    },

    async resumeAll(record) {
      // A resume must replay both queued board mentions AND any worker whose turn was
      // interrupted by the pause after it had already read its inbox. Launch concurrently
      // so resuming more members than maxConcurrency never blocks the action handler.
      const interrupted = pausedMembers.get(record.coordinatorSessionId)
      pausedMembers.delete(record.coordinatorSessionId)
      for (const member of record.engine.listMembers()) {
        if (member.role === ROLE.coordinator || member.role === ROLE.monitor) continue
        if (
          member.state === STATE.blocked ||
          member.state === STATE.pausedQuota ||
          member.state === STATE.completed
        ) {
          continue
        }
        const actionable = record.engine.actionableInboxFor(member.id)
        if (actionable.length > 0) {
          void runtime.wake(record, member, actionable[actionable.length - 1]).catch(() => {})
        } else if (interrupted?.has(member.id)) {
          void startMember(record, member, '从暂停恢复继续执行').catch(() => {})
        }
      }
      await runtime.notifyCoordinator(
        record,
        '【蜂群已恢复】蜂群从暂停中恢复。请用一两句话向用户确认当前进度，以及接下来在等哪个成员。',
      )
    },

    async abortAll(record) {
      pausedMembers.delete(record.coordinatorSessionId)
      for (const entry of [...entries.values()]) {
        if (!entry.key.startsWith(`${record.coordinatorSessionId}:`)) continue
        releaseEntry(entry)
      }
      const gate = gates.get(record.coordinatorSessionId)
      gates.delete(record.coordinatorSessionId)
      // Wakes still queued for a slot must be rejected here; otherwise those
      // promises sit pending forever and their members never settle.
      gate?.drain?.('swarm stopped')
    },

    resetSession(sessionId) {
      pausedMembers.delete(sessionId)
      const prefix = `${sessionId}:`
      for (const k of [...settled.keys()]) {
        if (k.startsWith(prefix)) settled.delete(k)
      }
    },

    cleanupSession(sessionId) {
      pausedMembers.delete(sessionId)
      const prefix = `${sessionId}:`
      for (const k of [...settled.keys()]) {
        if (k.startsWith(prefix)) settled.delete(k)
      }
      for (const k of [...wakeCounts.keys()]) {
        if (k.startsWith(prefix)) wakeCounts.delete(k)
      }
      const gate = gates.get(sessionId)
      gates.delete(sessionId)
      gate?.drain?.('session disposed')
    },

    async usage(record) {
      const result = {}
      for (const member of record.engine.listMembers()) {
        if (member.role === ROLE.monitor) continue

        // The coordinator spends real tokens too (exploring, planning, reporting), so
        // the budget counts its session from the moment the swarm opened.
        if (member.role === ROLE.coordinator) {
          const parent = parentOf(record)
          const reading = sessionUsageOf(parent?.session)
          if (!reading) continue
          const baseline = record.usageBaseline ?? { input: 0, output: 0 }
          const input = Math.max(0, reading.input - baseline.input)
          const output = Math.max(0, reading.output - baseline.output)
          if (input + output === 0) continue
          result[member.id] = { input, output, total: input + output, contextTokens: reading.contextTokens }
          continue
        }

        const entryKey = key(record, member)
        const entry = entries.get(entryKey)
        const previous = settled.get(entryKey) ?? { input: 0, output: 0, contextTokens: 0 }
        let live = null
        if (entry?.activation?.childId) {
          live = sessionUsageOf(ctx.agents.get(entry.activation.childId)?.session)
          if (live) entry.lastReading = live
        }
        const input = previous.input + (live?.input ?? 0)
        const output = previous.output + (live?.output ?? 0)
        if (input + output === 0) continue
        result[member.id] = {
          input,
          output,
          total: input + output,
          contextTokens: live?.contextTokens ?? previous.contextTokens,
        }
      }
      return result
    },

    async escalate(record, memberId) {
      const member = record.engine.getMember(memberId)
      if (!member) return
      await runtime.notifyCoordinator(
        record,
        `【蜂群告警】@${member.name} 已被打回超过上限并挂起。请判断是重新划定范围、自己接手，还是停止蜂群，并把这个判断告诉用户。`,
      )
    },

    hasActiveMembers(record) {
      if (!record) return false
      const prefix = `${record.coordinatorSessionId}:`
      for (const entry of entries.values()) {
        if (entry.key.startsWith(prefix) && !entry.released) return true
      }
      return false
    },

    /**
     * Wake or steer the coordinating agent with a host-authored notice.
     *
     * Uses `steer()` (`next-step`) when the coordinator is actively running so the
     * notice immediately wakes `wait_agent`, enters the next step boundary, and
     * never blocks in the bottom `next-turn` QueueDock. Uses `followup()` when idle
     * to open a fresh turn cleanly (matching DSH's native SubagentManager).
     */
    async notifyCoordinator(record, text, options = {}) {
      const parent = parentOf(record)
      if (!parent) return false
      const canSteer = typeof parent.steer === 'function'
      const canFollowup = typeof parent.followup === 'function'
      if (!canSteer && !canFollowup) return false
      const isDigest = options.kind === 'digest'
      const prefix = isDigest ? 'swarm-digest-' : 'swarm-'
      const message = {
        id: `${prefix}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        role: 'user',
        source: {
          kind: 'swarm-mode',
          form: 'notice',
          summary: noticeSummary(text),
        },
        content: [{ type: 'text', text }],
      }
      try {
        if (isDigest && parent.inbox) {
          // Drop any still-pending older digest from both lanes before delivering the
          // fresher snapshot so stale progress rows never pile up or block QueueDock.
          const staleIds = [
            ...(parent.inbox.nextStep ?? []),
            ...(parent.inbox.nextTurn ?? []),
          ]
            .filter((item) => typeof item?.id === 'string' && item.id.startsWith('swarm-digest-'))
            .map((item) => item.id)
          if (typeof parent.inbox.remove === 'function') {
            for (const id of staleIds) {
              try {
                parent.inbox.remove(id)
              } catch {
                /* already claimed or removed */
              }
            }
          } else if (staleIds.length > 0) {
            return false
          }
        }
        if (parent.status === 'running' && canSteer) {
          parent.steer(message)
        } else if (canFollowup) {
          parent.followup(message)
        } else {
          parent.steer(message)
        }
        return true
      } catch {
        return false
      }
    },

    async dispose(record) {
      await runtime.abortAll(record)
    },

    memberForSession(sessionId) {
      for (const record of service.records.values()) {
        for (const member of record.engine.listMembers()) {
          if (member.sessionId === sessionId) return { record, member }
        }
      }
      return null
    },

    noteTool(record, member, toolName) {
      record.engine.setMemberState(member.id, STATE.running, { currentTool: toolName })
    },
  }

  return runtime
}
