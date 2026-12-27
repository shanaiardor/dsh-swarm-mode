/**
 * Swarm service: one record per coordinator session, its engine, and the bridge
 * between board events and the agents that produce them.
 */
import { MESSAGE_TYPE, ROLE, STATE, SWARM_STATUS, SwarmEngine } from './engine.js'

let userMessageSeq = 0

function emptyView() {
  return {
    revision: 0,
    sessionId: null,
    title: '',
    task: '',
    status: 'idle',
    startedAt: null,
    endedAt: null,
    elapsedMs: 0,
    plan: null,
    members: [],
    messages: [],
    stats: { active: 0, activeWorkers: 0, sleeping: 0, blocked: 0, quota: 0, completed: 0, messages: 0, rejections: 0 },
    usage: { input: 0, output: 0, total: 0 },
    budget: { tokenLimit: 0, warnAt: 0.8, windowUsed: 0, ratio: 0, warn: false, exceeded: false },
    limits: { maxWorkers: 4, maxRejectRounds: 3, monitorIdleMs: 120000 },
    controls: { canApprove: false, canPause: false, canResume: false, canAbort: false, canComplete: false },
  }
}

export class SwarmService {
  constructor(ctx, config = {}) {
    this.ctx = ctx
    this.config = config ?? {}
    /** @type {Map<string, { engine: SwarmEngine, coordinatorSessionId: string, runtime: any, createdAt: number }>} */
    this.records = new Map()
    /** @type {((sessionId: string, view: unknown) => void) | null} */
    this.broadcaster = null
    this.runtime = null
    this.latestSessionId = null
    this.clientStatus = null
  }

  setBroadcaster(broadcaster) {
    this.broadcaster = broadcaster
  }

  setRuntime(runtime) {
    this.runtime = runtime
    runtime?.attach?.(this)
  }

  /* ----------------------------------------------------------------- records */

  recordFor(sessionId) {
    return this.records.get(sessionId) ?? null
  }

  ensureRecord(agent) {
    const sessionId = agent?.session?.id
    if (!sessionId) throw new Error('swarm requires an owning agent session')
    let record = this.records.get(sessionId)
    if (record) return record
    const engine = new SwarmEngine({
      config: this.config,
      hooks: {
        onChange: (view) => this.broadcaster?.(sessionId, view),
        onWake: (targets, message) => {
          for (const id of targets) {
            const member = engine.getMember(id)
            if (!member) continue
            // Fire and forget: a failed wake must not break the member that posted,
            // and an unhandled rejection would surface as a Host-level error.
            Promise.resolve(this.runtime?.wake?.(record, member, message)).catch(() => {})
          }
        },
        onQuotaExceeded: () => {
          void this.runtime?.pauseAll?.(record)
        },
        onEscalated: (memberId, count) => {
          const escalatedMember = engine.getMember(memberId)
          if (escalatedMember) void this.runtime?.sleep?.(record, escalatedMember)
          void this.runtime?.escalate?.(record, memberId, count)
        },
      },
    })
    record = { engine, coordinatorSessionId: sessionId, runtime: null, createdAt: Date.now(), usageBaseline: { input: 0, output: 0 } }
    engine.sessionId = sessionId
    this.records.set(sessionId, record)
    this.latestSessionId = sessionId
    return record
  }

  cwdFor(agent) {
    try {
      return this.ctx.workingDirectory.get(agent.session)
    } catch {
      return process.cwd()
    }
  }

  memberForAgent(agent) {
    const sessionId = agent?.session?.id
    if (!sessionId) return null
    for (const record of this.records.values()) {
      for (const member of record.engine.listMembers()) {
        if (member.sessionId === sessionId) return { member, record }
      }
    }
    return null
  }

  recordForAgent(agent) {
    const sessionId = agent?.session?.id
    if (!sessionId) return null
    const direct = this.records.get(sessionId)
    if (direct) return direct
    // A swarm member runs in its own child session, so its session id is not a
    // record key. Resolve it through the member index — without this every worker
    // tool call answers "no swarm session in this conversation".
    for (const record of this.records.values()) {
      for (const member of record.engine.listMembers()) {
        if (member.sessionId === sessionId) return record
      }
    }
    return null
  }

  /* -------------------------------------------------------------------- view */

  view(sessionId, options = {}) {
    // A given session id never falls back to "whichever swarm started last": that
    // made session A's board show up in session B's composer button and dashboard.
    const resolved = sessionId ? (this.records.has(sessionId) ? sessionId : null) : this.latestSessionId
    if (!resolved) return emptyView()
    const record = this.records.get(resolved)
    if (!record) return emptyView()
    return record.engine.view(options)
  }

  /* ----------------------------------------------------------------- actions */

  noteClientContact() {
    if (!this.clientStatus) {
      this.clientStatus = { at: Date.now(), ok: true }
    } else if (this.clientStatus.ok === true) {
      this.clientStatus = { ...this.clientStatus, at: Date.now() }
    }
  }

  async act(sessionId, verb, payload) {
    if (verb === 'hello') {
      // The Web half reports that it loaded (and whether its own apply failed).
      this.clientStatus = { at: Date.now(), ...(payload && typeof payload === 'object' ? payload : {}) }
      return { ok: true, client: this.clientStatus }
    }
    const resolved = sessionId ? (this.records.has(sessionId) ? sessionId : null) : this.latestSessionId
    const record = resolved ? this.records.get(resolved) : null
    if (!record && verb !== 'none') {
      if (verb === 'refresh') return { ok: true, view: this.view(sessionId) }
      return { ok: false, error: 'no swarm session for this session yet' }
    }
    const engine = record?.engine
    try {
      switch (verb) {
        case 'approve': {
          const approved = engine.approvePlan('user')
          await this.runtime?.launchApproved?.(record, approved)
          record.lastReportAt = Date.now()
          record.lastReportSeq = engine.seq
          await this.runtime?.notifyCoordinator?.(
            record,
            `【蜂群已启动】用户已批准执行计划，${approved.workers.length} 个 Worker 已开始运行。请用一句话向用户确认蜂群已启动，并说明你会每隔一段时间汇报进度。`,
          )
          return { ok: true, view: engine.view() }
        }
        case 'rejectPlan': {
          const note = typeof payload?.text === 'string' && payload.text.trim().length > 0
            ? payload.text.trim()
            : '用户退回了执行计划，请调整拆分方式或文件边界后重新提交 swarm_plan。'
          engine.status = SWARM_STATUS.planning
          engine.post({
            from: 'user',
            type: MESSAGE_TYPE.question,
            text: note,
            mentions: ['coordinator'],
            silentWake: true,
          })
          await this.runtime?.notifyCoordinator?.(record, note)
          return { ok: true, view: engine.view() }
        }
        case 'pause': {
          engine.pauseAll()
          await this.runtime?.pauseAll?.(record)
          return { ok: true, view: engine.view() }
        }
        case 'resume': {
          engine.resumeAll()
          await this.runtime?.resumeAll?.(record)
          return { ok: true, view: engine.view() }
        }
        case 'abort': {
          engine.abort()
          await this.runtime?.abortAll?.(record)
          return { ok: true, view: engine.view() }
        }
        case 'complete': {
          engine.complete('用户确认收敛，蜂群会话结束。')
          await this.runtime?.abortAll?.(record)
          return { ok: true, view: engine.view() }
        }
        case 'post': {
          const text = typeof payload?.text === 'string' ? payload.text.trim() : ''
          if (text.length === 0) return { ok: false, error: 'empty message' }
          userMessageSeq += 1
          engine.post({
            from: 'user',
            type: MESSAGE_TYPE.userNote,
            text,
            mentions: undefined,
          })
          return { ok: true, view: engine.view() }
        }
        case 'intervene': {
          const memberId = String(payload?.memberId ?? '')
          const text = typeof payload?.text === 'string' ? payload.text.trim() : ''
          const member = engine.getMember(memberId)
          if (!member) return { ok: false, error: `unknown member ${memberId}` }
          if (text.length === 0) return { ok: false, error: 'empty instruction' }
          const posted = engine.post({
            from: 'user',
            type: MESSAGE_TYPE.question,
            text: `@${member.name} ${text}`,
            mentions: [memberId],
            // `runtime.deliver` owns the single high-priority delivery for interventions;
            // firing `onWake` here too sent every correction twice.
            silentWake: true,
          })
          await this.runtime?.deliver?.(record, member, text, {
            priority: true,
            seq: posted.seq,
            nonBlocking: true,
          })
          return { ok: true, view: engine.view() }
        }
        case 'setMemberState': {
          const memberId = String(payload?.memberId ?? '')
          const state = payload?.state === 'running' ? STATE.running : STATE.sleeping
          const member = engine.getMember(memberId)
          if (!member) return { ok: false, error: `unknown member ${memberId}` }
          if (member.role === ROLE.monitor) return { ok: false, error: 'the monitor has no agent to wake' }
          if (state === STATE.running && engine.status !== SWARM_STATUS.running) {
            return { ok: false, error: `cannot wake member while swarm is ${engine.status}` }
          }
          if (state === STATE.sleeping) {
            engine.setMemberState(memberId, STATE.sleeping)
            await this.runtime?.sleep?.(record, member)
          } else {
            if (member.state === STATE.pausedQuota) {
              return { ok: false, error: 'member is paused for quota; resume the swarm first' }
            }
            if (member.state === STATE.blocked || member.state === STATE.completed) {
              // Manual wake after human review clears the rejection deadlock counter so
              // the 3s monitor tick does not immediately re-block the worker.
              member.rejectCount = 0
              engine.setMemberState(memberId, STATE.sleeping, { note: '用户手动唤醒' })
            }
            // A failed wake is a board-visible state, not a transport error: never let
            // it reject into the caller, where an unhandled rejection kills the Host.
            try {
              await this.runtime?.wake?.(record, member, null, { nonBlocking: true })
            } catch {
              /* the member is marked blocked and the alert is posted */
            }
          }
          return { ok: true, view: engine.view() }
        }
        case 'refresh':
          return { ok: true, view: this.view(sessionId) }
        default:
          return { ok: false, error: `unknown verb ${verb}` }
      }
    } catch (cause) {
      return { ok: false, error: String(cause?.message ?? cause), view: engine?.view() }
    }
  }

  /* -------------------------------------------------------------- tool facing */

  start(agent, request) {
    const owner = this.recordForAgent(agent)
    if (owner && owner.coordinatorSessionId !== agent?.session?.id) {
      throw new Error('only the coordinating conversation can open or reset a swarm session')
    }
    const existing = this.records.get(agent?.session?.id)
    if (existing) {
      void this.runtime?.abortAll?.(existing)
      this.runtime?.resetSession?.(existing.coordinatorSessionId)
    }
    const record = this.ensureRecord(agent)
    record.engine.reset(request.task, request.title)
    record.engine.sessionId = agent.session.id
    record.usageBaseline = this.sessionUsageOf(agent.session)
    record.lastReportAt = Date.now()
    record.lastReportSeq = 0
    record.lastIdleNotifySeq = null
    record.staleReports = 0
    const coordinator = record.engine.getMember('coordinator')
    if (coordinator) {
      let currentModel = this.config.coordinatorModel ?? null
      if (!currentModel) {
        try {
          const sel = agent.model?.current?.()
          if (sel?.model) currentModel = sel.provider ? `${sel.provider}/${sel.model}` : sel.model
        } catch {
          /* optional display metadata */
        }
      }
      coordinator.model = currentModel
      coordinator.sessionId = agent.session.id
      record.engine.setMemberState('coordinator', STATE.running)
    }
    this.latestSessionId = agent.session.id
    return record
  }

  /** Cumulative token usage of one session, or a zero baseline when unavailable. */
  sessionUsageOf(session) {
    try {
      const snapshot = this.ctx.sessionProjections.getProjections(session, ['tokenUsage'])
      const usage = snapshot?.values?.tokenUsage
      if (!usage) return { input: 0, output: 0 }
      return {
        input:
          Number(usage.uncachedInputTokens ?? 0) +
          Number(usage.cacheReadTokens ?? 0) +
          Number(usage.cacheWriteTokens ?? 0),
        output: Number(usage.outputTokens ?? 0),
      }
    } catch {
      return { input: 0, output: 0 }
    }
  }

  async plan(agent, plan) {
    let record = this.recordForAgent(agent)
    if (!record) {
      record = this.start(agent, { task: plan.summary ?? '', title: plan.summary })
    }
    if (record.coordinatorSessionId !== agent?.session?.id) {
      throw new Error('only the coordinator may submit a swarm plan')
    }
    if (record.engine.status !== SWARM_STATUS.planning && record.engine.status !== SWARM_STATUS.awaitingApproval) {
      throw new Error(`cannot plan while the swarm is ${record.engine.status}`)
    }
    const result = record.engine.setPlan(plan)
    // The coordinator confirms its own plan: submitting it IS the decision, and the
    // workers start inside the same tool call. `requireApproval: true` restores the
    // old behaviour where only a click in the dashboard could launch the swarm.
    if (record.engine.requireApproval) {
      return { plan: result, status: record.engine.status, launched: false, view: record.engine.view() }
    }
    const approved = record.engine.approvePlan('coordinator')
    record.lastReportAt = Date.now()
    record.lastReportSeq = record.engine.seq
    await this.runtime?.launchApproved?.(record, approved)
    return {
      plan: result,
      status: record.engine.status,
      launched: true,
      workers: approved.workers,
      view: record.engine.view(),
    }
  }

  postFromAgent(agent, message) {
    const record = this.recordForAgent(agent)
    if (!record) throw new Error('no swarm session in this conversation')
    const member = record.engine.listMembers().find((item) => item.sessionId === agent.session.id)
    const from = member ? member.id : 'coordinator'
    const posted = record.engine.post({
      from,
      type: message.type ?? MESSAGE_TYPE.chat,
      text: message.text ?? '',
      attachment: message.attachment ?? null,
      mentions: message.mentions,
      mergeTextMentions: message.mergeTextMentions === true,
    })
    return {
      seq: posted.seq,
      id: posted.id,
      type: posted.type,
      mentions: posted.mentions,
      woke: posted.woke ?? [],
    }
  }

  status(agent) {
    const client = this.clientStatus
      ? { loaded: this.clientStatus.ok === true, at: new Date(this.clientStatus.at).toISOString(), error: this.clientStatus.error ?? null }
      : { loaded: false, at: null, error: null }
    const record = this.recordForAgent(agent)
    if (!record) {
      return {
        status: 'idle',
        webClient: client,
        you: 'coordinator',
        hint: 'no swarm session yet; call swarm_start to open one, then swarm_plan to propose the split',
      }
    }
    const view = record.engine.view()
    const self = record.engine.listMembers().find((member) => member.sessionId === agent?.session?.id) ?? null
    return {
      status: view.status,
      title: view.title,
      task: view.task,
      you: self ? `${self.name} (${self.role})` : 'coordinator',
      budget: view.budget,
      usage: view.usage,
      limits: view.limits,
      stats: view.stats,
      webClient: client,
      plan: view.plan
        ? {
            summary: view.plan.summary,
            criteria: view.plan.criteria,
            workers: view.plan.workers.map((worker) => ({
              name: worker.name,
              role: worker.role,
              files: worker.files,
            })),
          }
        : null,
      members: view.members
        .filter((member) => member.role !== ROLE.monitor)
        .map((member) => ({
          name: member.name,
          role: member.role,
          state: member.state,
          model: member.model,
          tokens: member.tokens.total,
          rejections: member.rejectCount,
          currentTool: member.currentTool,
        })),
      recent: view.messages.slice(-10).map((message) => ({
        seq: message.seq,
        from: message.from,
        type: message.type,
        text: message.text.slice(0, 240),
      })),
      inbox: this.inboxForAgent(agent, record),
    }
  }

  inboxForAgent(agent, record) {
    const member = record.engine.listMembers().find((item) => item.sessionId === agent.session.id)
    if (!member) return []
    return record.engine.inboxFor(member.id).map((message) => ({
      seq: message.seq,
      from: message.from,
      type: message.type,
      text: message.text,
      attachment: message.attachment ? message.attachment.kind : null,
    }))
  }

  control(agent, action, reason) {
    const record = this.recordForAgent(agent)
    if (!record) throw new Error('no swarm session in this conversation')
    if (record.coordinatorSessionId !== agent?.session?.id) {
      throw new Error('only the coordinator may control the swarm; post on the board instead')
    }
    const engine = record.engine
    if (action === 'pause') {
      engine.pauseAll(reason)
      void this.runtime?.pauseAll?.(record)
    } else if (action === 'resume') {
      engine.resumeAll()
      void this.runtime?.resumeAll?.(record)
    } else if (action === 'abort') {
      engine.abort(reason)
      void this.runtime?.abortAll?.(record)
    } else if (action === 'complete') {
      engine.complete(reason)
      void this.runtime?.abortAll?.(record)
    } else if (action === 'report') {
      this.forceReport(record)
    } else {
      throw new Error(`unknown control action ${action}`)
    }
    return engine.view()
  }

  /* ---------------------------------------------------------------- reporting */

  reportIntervalMs() {
    return Math.max(0, Number(this.config.reportIntervalMs ?? 0))
  }

  reportMinGapMs() {
    return Math.max(5000, Number(this.config.reportMinGapMs ?? 20000))
  }

  /** One compact digest for the coordinator: states, tokens, and what changed. */
  buildDigest(record, view, fresh, options = {}) {
    const members = view.members.filter(
      (member) => member.role !== ROLE.monitor && member.role !== ROLE.coordinator,
    )
    const active = members.filter((member) => member.state === STATE.running)
    const sleeping = members.filter((member) => member.state === STATE.sleeping)
    const blocked = members.filter(
      (member) => member.state === STATE.blocked || member.state === STATE.pausedQuota,
    )
    const lines = [
      `【蜂群进度】${view.title || '蜂群'} · ${view.status} · 已运行 ${Math.round(view.elapsedMs / 1000)}s · 累计 Token ${view.usage.total}`,
      `成员：运行 ${active.length} · 休眠 ${sleeping.length}${blocked.length > 0 ? ` · 阻塞 ${blocked.length}` : ''}`,
    ]
    if (view.status === SWARM_STATUS.awaitingApproval && view.plan) {
      lines.push(
        `计划待你批准：${view.plan.workers.map((worker) => `@${worker.name}`).join('、')}（共 ${view.plan.workers.length} 个 Worker），批准后才会真正启动。`,
      )
    }
    if (members.length === 0 && view.status !== SWARM_STATUS.awaitingApproval) {
      lines.push('尚未启动任何 Worker。')
    }
    for (const member of members) {
      const bits = [`@${member.name} ${member.state}`]
      if (member.currentTool) bits.push(`▸ ${member.currentTool}`)
      bits.push(`${member.tokens.total} tok`)
      if (member.rejectCount > 0) bits.push(`打回 ${member.rejectCount} 次`)
      lines.push(`- ${bits.join(' · ')}`)
    }
    const notable = fresh.filter((message) => message.type !== MESSAGE_TYPE.chat).slice(-8)
    if (notable.length > 0) {
      lines.push('自上次汇报以来的关键消息：')
      for (const message of notable) {
        lines.push(
          `- #${message.seq} ${message.type} @${message.from}: ${String(message.text ?? '').slice(0, 180)}`,
        )
      }
    } else {
      lines.push('自上次汇报以来：公告板没有新的关键消息。')
    }
    if (blocked.length > 0) {
      lines.push(
        `需要你决策：${blocked.map((member) => `@${member.name}`).join('、')} 处于阻塞/配额暂停，请给出处理方式，或在公告板向它提问。`,
      )
    }
    if (options.allIdle === true) {
      lines.push(
        '所有 Worker 与验证者当前均已结束运行（无活跃成员）。请检查最新公告板结论：若任务已全部验收通过，请向用户汇总交付结果并调用 swarm_control(action: "complete")；若仍有遗留或失败项，请 @ 对应成员继续处理或向用户请示。',
      )
    } else {
      lines.push(
        '请用 2-3 句话向用户汇报进度（只讲结论与下一步，不要贴全量日志，也不要重复上一条汇报）。若仍有成员在运行，汇报后立即结束本轮回复，不要轮询或调用 wait_agent。',
      )
    }
    return lines.join('\n')
  }

  /** Manual "report now": builds the same digest and wakes the coordinator on demand. */
  forceReport(record) {
    const view = record.engine.view()
    const lastSeq = record.lastReportSeq ?? 0
    const fresh = view.messages.filter((message) => message.seq > lastSeq)
    record.lastReportAt = Date.now()
    record.lastReportSeq = view.messages.length > 0 ? view.messages[view.messages.length - 1].seq : lastSeq
    record.staleReports = 0
    const digest = this.buildDigest(record, view, fresh)
    const pending = this.runtime?.notifyCoordinator?.(record, digest)
    if (pending && typeof pending.then === 'function') {
      pending.then(
        () => {},
        () => {},
      )
    }
    return pending !== false
  }

  /**
   * Wake the coordinator immediately once all workers and verifiers have settled
   * (no active child activations or running members left) while the swarm is still open.
   */
  notifyAllIdle(record) {
    if (!record) return false
    const engine = record.engine
    if (engine.status !== SWARM_STATUS.running) return false
    if (this.runtime?.hasActiveMembers?.(record)) return false
    const tracked = engine
      .listMembers()
      .filter((member) => member.role !== ROLE.monitor && member.role !== ROLE.coordinator)
    if (tracked.length === 0) return false
    if (tracked.some((member) => member.state === STATE.running)) return false
    if (record.lastIdleNotifySeq === engine.seq) return false
    const lastMessage = engine.messages[engine.messages.length - 1]
    if (
      lastMessage &&
      (lastMessage.mentions ?? []).includes('coordinator') &&
      Date.now() - (lastMessage.atMs ?? 0) < 5000
    ) {
      record.lastIdleNotifySeq = engine.seq
      return false
    }
    const view = engine.view()
    const lastSeq = record.lastReportSeq ?? 0
    const fresh = view.messages.filter((message) => message.seq > lastSeq)
    record.lastIdleNotifySeq = engine.seq
    record.lastReportAt = Date.now()
    record.lastReportSeq = view.messages.length > 0 ? view.messages[view.messages.length - 1].seq : engine.seq
    record.staleReports = 0
    record.reportCount = (record.reportCount ?? 0) + 1
    const digest = this.buildDigest(record, view, fresh, { allIdle: true })
    const pending = this.runtime?.notifyCoordinator?.(record, digest, { kind: 'digest' })
    if (pending && typeof pending.then === 'function') {
      pending.then(
        () => {},
        () => {},
      )
    }
    return pending !== false
  }

  /**
   * Wake the coordinator on a cadence and on significant board events. A member
   * never burns tokens while nothing happens; `reportIntervalMs: 0` disables the
   * periodic cadence while preserving significant event wakes.
   */
  maybeReport(record) {
    const interval = this.reportIntervalMs()
    const engine = record.engine
    if (engine.status !== SWARM_STATUS.running) return
    const now = Date.now()
    const lastAt = record.lastReportAt ?? record.createdAt
    const lastSeq = record.lastReportSeq ?? 0
    const view = engine.view()
    const fresh = view.messages.filter((message) => message.seq > lastSeq)
    const significant = fresh.some(
      (message) =>
        !(message.mentions ?? []).includes('coordinator') &&
        (message.type === MESSAGE_TYPE.diffSummary ||
          message.type === MESSAGE_TYPE.reviewReject ||
          message.type === MESSAGE_TYPE.reviewPass ||
          message.type === MESSAGE_TYPE.systemAlert ||
          message.type === MESSAGE_TYPE.question),
    )
    const due = interval > 0 && now - lastAt >= interval
    const eventDue = significant && now - lastAt >= this.reportMinGapMs()
    if (!due && !eventDue) return
    if (!due && fresh.length === 0) return
    // A quiet interval is reported at most once in a row: a coordinator repeating
    // "no change" every interval would burn tokens without informing anyone.
    const unchanged = fresh.length === 0
    if (due && unchanged && (record.staleReports ?? 0) >= 1) {
      record.lastReportAt = now
      return
    }
    record.staleReports = unchanged ? (record.staleReports ?? 0) + 1 : 0
    record.lastReportAt = now
    record.lastReportSeq = view.messages.length > 0 ? view.messages[view.messages.length - 1].seq : lastSeq
    record.reportCount = (record.reportCount ?? 0) + 1
    void this.runtime?.notifyCoordinator?.(record, this.buildDigest(record, view, fresh), { kind: 'digest' })
  }

  /* ------------------------------------------------------------- housekeeping */

  async poll() {
    // The Host ticks every 3s; overlapping polls multiply the work instead of
    // queueing it, and one slow usage read is enough to start a pile-up.
    if (this.polling) return
    this.polling = true
    try {
      for (const record of this.records.values()) {
        record.engine.tick()
        const usage = await this.runtime?.usage?.(record)
        if (usage) {
          for (const [memberId, tokens] of Object.entries(usage)) {
            record.engine.recordUsage(memberId, tokens)
          }
        }
        try {
          this.maybeReport(record)
        } catch {
          /* a failed report must never break the poll */
        }
      }
    } finally {
      this.polling = false
    }
  }

  cleanupSession(sessionId) {
    const record = this.records.get(sessionId)
    if (!record) return
    void this.runtime?.abortAll?.(record)
    this.runtime?.cleanupSession?.(sessionId)
    this.records.delete(sessionId)
    if (this.latestSessionId === sessionId) {
      const remaining = [...this.records.keys()]
      this.latestSessionId = remaining.length > 0 ? remaining[remaining.length - 1] : null
    }
  }

  dispose() {
    for (const record of this.records.values()) {
      void this.runtime?.dispose?.(record)
    }
    this.records.clear()
    this.polling = false
  }
}
