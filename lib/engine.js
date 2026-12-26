/**
 * Swarm engine: board, members, lifecycle state machine, budget guard and the
 * monitor heuristics. Transport-agnostic: the Host plugin wires it to agents and
 * to the Web UI through the hooks passed to the constructor.
 */

export const ROLE = {
  coordinator: 'coordinator',
  worker: 'worker',
  verifier: 'verifier',
  monitor: 'monitor',
}

export const STATE = {
  sleeping: 'sleeping',
  running: 'running',
  blocked: 'blocked',
  pausedQuota: 'paused_quota',
  completed: 'completed',
}

export const MESSAGE_TYPE = {
  taskAssign: 'TASK_ASSIGN',
  question: 'QUESTION',
  diffSummary: 'DIFF_SUMMARY',
  reviewPass: 'REVIEW_PASS',
  reviewReject: 'REVIEW_REJECT',
  systemAlert: 'SYSTEM_ALERT',
  userNote: 'USER_NOTE',
  chat: 'CHAT',
}

export const SWARM_STATUS = {
  idle: 'idle',
  planning: 'planning',
  awaitingApproval: 'awaiting_approval',
  running: 'running',
  paused: 'paused',
  completed: 'completed',
  aborted: 'aborted',
}

const KEY_MESSAGE_TYPES = new Set([
  MESSAGE_TYPE.taskAssign,
  MESSAGE_TYPE.reviewPass,
  MESSAGE_TYPE.reviewReject,
  MESSAGE_TYPE.systemAlert,
  MESSAGE_TYPE.diffSummary,
])

const MAX_MESSAGES = 600

let sequence = 0
function nextId(prefix) {
  sequence += 1
  return `${prefix}${sequence.toString(36)}`
}

function nowIso() {
  return new Date().toISOString()
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function toNumber(value, fallback) {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

/** Resolves one mention token (with or without leading `@`) into matching member ids. */
function resolveMentionToken(rawToken, members, targets) {
  const token = String(rawToken ?? '').trim().replace(/^@+/, '').toLowerCase()
  if (token.length === 0) return
  if (token === 'all' || token === 'everyone' || token === '全体') {
    for (const member of members) if (member.role !== ROLE.monitor) targets.add(member.id)
    return
  }
  if (token === 'verifiers' || token === 'verifier') {
    for (const member of members) if (member.role === ROLE.verifier) targets.add(member.id)
    return
  }
  if (token === 'workers' || token === 'worker') {
    for (const member of members) if (member.role === ROLE.worker) targets.add(member.id)
    return
  }
  for (const member of members) {
    if (member.role === ROLE.monitor) continue
    if (member.id.toLowerCase() === token || member.name.toLowerCase() === token) {
      targets.add(member.id)
    }
  }
}

/** Parses `@name`, `@role` plurals, and `@all` out of one board message. */
export function resolveMentions(text, members) {
  const targets = new Set()
  if (typeof text !== 'string' || text.length === 0) return []
  const pattern = /@([A-Za-z0-9_\-\u4e00-\u9fa5]+)/g
  let match
  while ((match = pattern.exec(text)) !== null) {
    resolveMentionToken(match[1], members, targets)
  }
  return [...targets]
}

const RESERVED_MEMBER_NAMES = new Set([
  'coordinator',
  'monitor',
  'all',
  'everyone',
  '全体',
  'worker',
  'workers',
  'verifier',
  'verifiers',
  'user',
])

function normalizeScopeForOverlap(entry) {
  const raw = String(entry ?? '').trim().replace(/\\/g, '/').replace(/^\.\//, '')
  if (raw.length === 0) return null
  if (raw === '.' || raw === '*' || raw === '**') return { key: '.', hasInlineGlob: false }
  const stripped = raw.replace(/\/+\*+$/, '').replace(/\/+$/, '')
  if (stripped.length === 0) return { key: '.', hasInlineGlob: false }
  return { key: stripped.toLowerCase(), hasInlineGlob: /[*?]/.test(stripped) }
}

function scopesOverlap(a, b) {
  if (a.hasInlineGlob || b.hasInlineGlob) return a.key === b.key
  if (a.key === '.' || b.key === '.') return true
  return a.key === b.key || a.key.startsWith(`${b.key}/`) || b.key.startsWith(`${a.key}/`)
}

export class SwarmEngine {
  constructor(options = {}) {
    this.hooks = options.hooks ?? {}
    this.config = options.config ?? {}
    this.revision = 0
    this.reset(options.task ?? '', options.title ?? '')
  }

  /* ---------------------------------------------------------------- state */

  reset(task, title) {
    this.sessionId = null
    this.task = task
    this.title = title || defaultTitle(task)
    this.status = task ? SWARM_STATUS.planning : SWARM_STATUS.idle
    this.startedAt = Date.now()
    this.endedAt = null
    this.pausedAt = null
    this.pausedMs = 0
    this.plan = null
    this.members = new Map()
    this.messages = []
    this.seq = 0
    this.budgetState = { warn: false, exceeded: false, warnedAt: null, floor: 0 }
    this.lastRealActivity = Date.now()
    this.monitorAlerts = 0
    this.usage = { input: 0, output: 0, total: 0 }
    this.revision += 1
    this.seedMembers()
  }

  seedMembers() {
    this.addMember({
      name: 'coordinator',
      role: ROLE.coordinator,
      model: this.config.coordinatorModel || null,
      state: this.status === SWARM_STATUS.idle ? STATE.sleeping : STATE.running,
    })
    this.addMember({
      name: 'monitor',
      role: ROLE.monitor,
      model: null,
      state: STATE.sleeping,
      hidden: false,
    })
  }

  addMember(definition) {
    const id = definition.name
    const member = {
      id,
      name: definition.name,
      role: definition.role,
      state: definition.state ?? STATE.sleeping,
      model: definition.model ?? null,
      sessionId: definition.sessionId ?? null,
      files: definition.files ?? [],
      readOnlyFiles: definition.readOnlyFiles ?? [],
      tokens: { input: 0, output: 0, total: 0 },
      contextTokens: 0,
      currentTool: null,
      rejectCount: 0,
      lastWakeSeq: this.seq,
      lastActivityAt: Date.now(),
      startedAt: null,
      completedAt: null,
      task: definition.task ?? '',
      note: definition.note ?? null,
      hidden: definition.hidden === true,
    }
    this.members.set(id, member)
    return member
  }

  getMember(id) {
    return this.members.get(id) ?? null
  }

  listMembers() {
    return [...this.members.values()]
  }

  hasWorker(name) {
    return this.members.has(name)
  }

  /* ------------------------------------------------------------- lifecycle */

  setStatus(status, note) {
    this.status = status
    if (status === SWARM_STATUS.running) {
      this.pausedAt = null
    }
    if (status === SWARM_STATUS.completed || status === SWARM_STATUS.aborted) {
      this.endedAt = Date.now()
    }
    if (note) this.post({ from: 'monitor', type: MESSAGE_TYPE.systemAlert, text: note })
    this.touch()
  }

  setPlan(plan) {
    const rawWorkers = Array.isArray(plan.workers) ? plan.workers : []
    if (rawWorkers.length === 0) {
      throw new Error('swarm plan requires at least one worker')
    }
    const normalized = rawWorkers.map((worker, index) => ({
      name: sanitizeName(worker.name || `worker-${index + 1}`),
      role: worker.role === ROLE.verifier ? ROLE.verifier : ROLE.worker,
      files: Array.isArray(worker.files) ? worker.files.map(String) : [],
      readOnlyFiles: Array.isArray(worker.readOnlyFiles) ? worker.readOnlyFiles.map(String) : [],
      model: worker.model ?? null,
      task: worker.task ?? '',
      hidden: false,
    }))
    const seenNames = new Set()
    for (const worker of normalized) {
      if (RESERVED_MEMBER_NAMES.has(worker.name)) {
        throw new Error(`invalid member name "${worker.name}": reserved handle`)
      }
      if (seenNames.has(worker.name)) {
        throw new Error(`duplicate member name "${worker.name}" in swarm plan`)
      }
      seenNames.add(worker.name)
    }
    const workerOnly = normalized.filter((w) => w.role === ROLE.worker)
    const verifierOnly = normalized.filter((w) => w.role === ROLE.verifier)
    if (workerOnly.length === 0) {
      throw new Error('swarm plan requires at least one worker with role "worker"')
    }
    if (workerOnly.length > this.maxWorkers) {
      throw new Error(
        `swarm plan has ${workerOnly.length} workers, exceeding maxWorkers (${this.maxWorkers}); reduce or merge slices`,
      )
    }
    if (verifierOnly.length > 2) {
      throw new Error(`swarm plan has ${verifierOnly.length} verifiers; at most 2 are allowed`)
    }
    for (let i = 0; i < workerOnly.length; i += 1) {
      const leftScopes = workerOnly[i].files.map(normalizeScopeForOverlap).filter(Boolean)
      for (let j = i + 1; j < workerOnly.length; j += 1) {
        const rightScopes = workerOnly[j].files.map(normalizeScopeForOverlap).filter(Boolean)
        for (const a of leftScopes) {
          for (const b of rightScopes) {
            if (scopesOverlap(a, b)) {
              throw new Error(
                `overlapping write scopes between @${workerOnly[i].name} (${a.key}) and @${workerOnly[j].name} (${b.key}); assign each path to one worker or use readOnlyFiles`,
              )
            }
          }
        }
      }
    }
    this.plan = {
      summary: plan.summary ?? '',
      criteria: plan.criteria ?? '',
      maxConcurrency: clamp(toNumber(plan.maxConcurrency, this.maxWorkers), 1, this.maxWorkers),
      workers: normalized,
      createdAt: Date.now(),
    }
    this.status = SWARM_STATUS.awaitingApproval
    this.post({
      from: 'coordinator',
      type: MESSAGE_TYPE.taskAssign,
      // The coordinator owns the go/no-go. Without a human gate this line announces
      // the plan it just confirmed instead of asking someone to approve it.
      mentions: [],
      text:
        plan.summary ||
        (this.requireApproval
          ? `计划已就绪：${workerOnly.length} 个 Worker 待批准后启动。`
          : `计划已确认：${workerOnly.length} 个 Worker 即将启动。`),
    })
    return this.plan
  }

  /** Materializes plan workers as members; the caller launches the agents. */
  approvePlan(actor = 'coordinator') {
    if (!this.plan) throw new Error('no plan to approve')
    if (this.status !== SWARM_STATUS.awaitingApproval) {
      throw new Error(`swarm is ${this.status}, not awaiting approval`)
    }
    for (const worker of this.plan.workers) {
      if (this.members.has(worker.name)) continue
      this.addMember({
        name: worker.name,
        role: worker.role,
        model: worker.model ?? this.defaultModelFor(worker.role),
        files: worker.files,
        readOnlyFiles: worker.readOnlyFiles,
        task: worker.task,
        note: null,
      })
    }
    const verifiers = this.listMembers().filter((m) => m.role === ROLE.verifier)
    let verifierName = verifiers[0]?.name ?? 'verifier'
    if (verifiers.length === 0) {
      this.addMember({
        name: 'verifier',
        role: ROLE.verifier,
        model: this.defaultModelFor(ROLE.verifier),
      })
      verifierName = 'verifier'
    }
    this.status = SWARM_STATUS.running
    this.startedAt = Date.now()
    this.post({
      from: 'coordinator',
      type: MESSAGE_TYPE.systemAlert,
      // An announcement, not a task: launchApproved is what starts the workers.
      mentions: [],
      text: `计划已由${actor === 'user' ? '用户' : '协调者'}批准，蜂群启动：${this.plan.workers
        .map((w) => `@${w.name}`)
        .join(' ')}`,
    })
    this.touch()
    return { workers: this.plan.workers, verifier: verifierName }
  }

  pauseAll(reason) {
    for (const member of this.members.values()) {
      if (member.state === STATE.running) member.state = STATE.sleeping
    }
    this.status = SWARM_STATUS.paused
    this.pausedAt = Date.now()
    this.post({
      from: 'monitor',
      type: MESSAGE_TYPE.systemAlert,
      text: reason || '蜂群已暂停，所有成员进入休眠，不再消耗 Token。',
    })
    this.touch()
  }

  resumeAll() {
    this.status = SWARM_STATUS.running
    if (this.pausedAt) {
      this.pausedMs += Date.now() - this.pausedAt
      this.pausedAt = null
    }
    // A budget latch parks every member in PAUSED_QUOTA, and `wake` refuses those
    // members; without clearing the latch a resume would leave the swarm dead.
    for (const member of this.members.values()) {
      if (member.state === STATE.pausedQuota) member.state = STATE.sleeping
    }
    if (this.budgetState.exceeded) {
      // An explicit resume opens a fresh budget window measured from what was
      // already spent, instead of re-tripping on the same total one poll later.
      this.budgetState.floor = this.usage.total
      this.budgetState.exceeded = false
      this.budgetState.warn = false
    }
    this.post({
      from: 'monitor',
      type: MESSAGE_TYPE.systemAlert,
      text: '蜂群恢复运行。',
    })
    this.touch()
  }

  abort(reason) {
    this.status = SWARM_STATUS.aborted
    this.endedAt = Date.now()
    for (const member of this.members.values()) {
      member.state = STATE.completed
      member.currentTool = null
    }
    this.post({
      from: 'monitor',
      type: MESSAGE_TYPE.systemAlert,
      text: reason || '蜂群已被紧急停止。',
    })
    this.touch()
  }

  complete(summary) {
    this.status = SWARM_STATUS.completed
    this.endedAt = Date.now()
    for (const member of this.members.values()) {
      if (member.role === ROLE.monitor) continue
      if (member.state !== STATE.blocked) member.state = STATE.completed
      member.currentTool = null
    }
    if (summary) {
      this.post({ from: 'coordinator', type: MESSAGE_TYPE.chat, text: summary, silentWake: true })
    }
    this.touch()
  }

  /* ------------------------------------------------------------------ board */

  post(input) {
    const from = input.from ?? 'monitor'
    const member = this.members.get(from)
    const text = typeof input.text === 'string' ? input.text : ''
    this.seq += 1
    const allMembers = this.listMembers()
    // An explicit list overrides the text scan by default (so `[]` wakes nobody and
    // `['coordinator']` cannot re-wake a failed member named in the text). Model
    // calls set `mergeTextMentions: true` so explicit mentions add to text `@handles`.
    let mentions
    if (Array.isArray(input.mentions)) {
      const resolved = new Set()
      for (const token of input.mentions) resolveMentionToken(token, allMembers, resolved)
      if (input.mergeTextMentions === true) {
        for (const id of resolveMentions(text, allMembers)) resolved.add(id)
      }
      mentions = [...resolved]
    } else {
      mentions = resolveMentions(text, allMembers)
    }
    const message = {
      id: nextId('m'),
      seq: this.seq,
      at: nowIso(),
      atMs: Date.now(),
      from,
      fromRole: member ? member.role : 'user',
      type: input.type ?? MESSAGE_TYPE.chat,
      text,
      mentions,
      woke: [],
      attachment: normalizeAttachment(input.attachment),
      private: input.private === true,
    }
    this.messages.push(message)
    if (this.messages.length > MAX_MESSAGES) this.messages.splice(0, this.messages.length - MAX_MESSAGES)
    if (member) {
      member.lastActivityAt = Date.now()
    }
    this.lastRealActivity = Date.now()
    // Any real member message re-arms the idle monitor. The monitor's own alerts
    // must not reset it, or a silent swarm would ping the coordinator forever.
    if (from !== 'monitor') this.monitorAlerts = 0
    const targets = mentions.filter((id) => id !== from)
    const escalatedTargets = new Set()
    if (message.type === MESSAGE_TYPE.reviewReject) {
      for (const target of targets) {
        const targetMember = this.members.get(target)
        if (targetMember && targetMember.role === ROLE.worker) {
          const outcome = this.registerReject(target, from, text)
          if (outcome.escalated) escalatedTargets.add(target)
        }
      }
    } else if (message.type === MESSAGE_TYPE.reviewPass) {
      for (const target of targets) {
        const targetMember = this.members.get(target)
        if (targetMember && targetMember.role === ROLE.worker) {
          this.registerPass(target)
        }
      }
    }
    const wakeTargets =
      input.silentWake === true ? [] : targets.filter((id) => !escalatedTargets.has(id))
    message.woke = wakeTargets
    if (wakeTargets.length > 0) {
      this.hooks.onWake?.(wakeTargets, message)
    }
    this.hooks.onMessage?.(message)
    this.touch()
    return message
  }

  /** Subscription filter: only what wakes a member, never the whole board. */
  inboxFor(memberId) {
    const member = this.members.get(memberId)
    if (!member) return []
    const since = member.lastWakeSeq
    const budget = clamp(toNumber(this.config.wakeContextMessages, 12), 1, 200)
    const keyMessages = this.messages
      .filter((message) => message.seq > since && message.from !== memberId && KEY_MESSAGE_TYPES.has(message.type))
      .slice(-budget)
    const mentioned = this.messages.filter(
      (message) => message.seq > since && message.from !== memberId && message.mentions.includes(memberId),
    )
    const bySeq = new Map()
    for (const message of [...keyMessages, ...mentioned]) bySeq.set(message.seq, message)
    return [...bySeq.values()].sort((a, b) => a.seq - b.seq)
  }

  /** Messages from others that explicitly mention this member since its last wake. */
  actionableInboxFor(memberId) {
    const member = this.members.get(memberId)
    if (!member) return []
    const since = member.lastWakeSeq
    return this.messages.filter(
      (message) => message.seq > since && message.from !== memberId && message.mentions.includes(memberId),
    )
  }

  markWoken(memberId, seq = this.seq) {
    const member = this.members.get(memberId)
    if (member) member.lastWakeSeq = Math.max(member.lastWakeSeq ?? 0, Math.min(seq, this.seq))
  }

  /* ---------------------------------------------------------------- members */

  setMemberState(memberId, state, extra = {}) {
    const member = this.members.get(memberId)
    if (!member) return null
    member.state = state
    member.lastActivityAt = Date.now()
    if (state === STATE.running) {
      member.startedAt = member.startedAt ?? Date.now()
      member.currentTool = extra.currentTool ?? null
    }
    if (state === STATE.completed) {
      member.completedAt = Date.now()
      member.currentTool = null
    }
    if (extra.currentTool !== undefined) member.currentTool = extra.currentTool
    if (extra.note !== undefined) member.note = extra.note
    if (extra.sessionId !== undefined) member.sessionId = extra.sessionId
    if (extra.model !== undefined) member.model = extra.model
    this.hooks.onMemberState?.(member)
    this.touch()
    return member
  }

  recordUsage(memberId, usage) {
    const member = this.members.get(memberId)
    if (!member) return null
    const input = Math.max(0, toNumber(usage.input, 0))
    const output = Math.max(0, toNumber(usage.output, 0))
    member.tokens = {
      input: Math.max(member.tokens.input, input),
      output: Math.max(member.tokens.output, output),
      total: Math.max(member.tokens.total, input + output),
    }
    if (usage.contextTokens != null) member.contextTokens = toNumber(usage.contextTokens, member.contextTokens)
    this.recomputeUsage()
    return member
  }

  recomputeUsage() {
    const total = { input: 0, output: 0, total: 0 }
    for (const member of this.members.values()) {
      total.input += member.tokens.input
      total.output += member.tokens.output
      total.total += member.tokens.total
    }
    this.usage = total
    this.checkBudget()
  }

  /* ----------------------------------------------------------------- budget */

  get maxWorkers() {
    return clamp(toNumber(this.config.maxWorkers, 4), 1, 32)
  }

  /** When false (the default) the coordinator confirms its own plan; nobody else. */
  get requireApproval() {
    return this.config.requireApproval === true
  }

  get tokenBudget() {
    return Math.max(0, toNumber(this.config.tokenBudget, 400000))
  }

  get warnAt() {
    return clamp(toNumber(this.config.warnAt, 0.8), 0.1, 1)
  }

  get maxRejectRounds() {
    return clamp(toNumber(this.config.maxRejectRounds, 3), 1, 50)
  }

  defaultModelFor(role) {
    if (role === ROLE.worker) return this.config.workerModel ?? null
    if (role === ROLE.verifier) return this.config.verifierModel ?? null
    return this.config.coordinatorModel ?? null
  }

  windowUsed() {
    // `floor` is the total at the moment the user resumed after a budget pause, so
    // the new window measures only what was spent after that decision.
    const floor = Math.max(0, toNumber(this.budgetState.floor, 0))
    return Math.max(0, this.usage.total - floor)
  }

  usageRatio() {
    const limit = this.tokenBudget
    if (limit <= 0) return 0
    return this.windowUsed() / limit
  }

  checkBudget() {
    const limit = this.tokenBudget
    if (limit <= 0) return
    const ratio = this.usageRatio()
    const used = this.windowUsed()
    const totalNote = this.budgetState.floor > 0 ? `，累计 ${this.usage.total}` : ''
    if (!this.budgetState.warn && ratio >= this.warnAt) {
      this.budgetState.warn = true
      this.budgetState.warnedAt = Date.now()
      this.post({
        from: 'monitor',
        type: MESSAGE_TYPE.systemAlert,
        mentions: [],
        text: `预算预警：已使用 ${(ratio * 100).toFixed(0)}%（${used} / ${limit} Token${totalNote}）。请收敛收尾。`,
      })
    }
    if (!this.budgetState.exceeded && ratio >= 1) {
      this.budgetState.exceeded = true
      for (const member of this.members.values()) {
        if (member.role === ROLE.monitor) continue
        member.state = STATE.pausedQuota
        member.currentTool = null
      }
      this.status = SWARM_STATUS.paused
      this.pausedAt = Date.now()
      this.post({
        from: 'monitor',
        type: MESSAGE_TYPE.systemAlert,
        mentions: [],
        text: `预算耗尽（${used} / ${limit} Token${totalNote}），全员进入 PAUSED_QUOTA，不会自动重试，等待人工介入。`,
      })
      this.hooks.onQuotaExceeded?.()
      this.touch()
    }
  }

  /* ---------------------------------------------------------------- monitor */

  registerReject(workerId, reviewerId, reason) {
    const worker = this.members.get(workerId)
    if (!worker) return { escalated: false }
    worker.rejectCount += 1
    const escalated = worker.rejectCount >= this.maxRejectRounds
    if (escalated) {
      worker.state = STATE.blocked
      worker.currentTool = null
      worker.note = `连续被打回 ${worker.rejectCount} 次，转人工处理`
      this.post({
        from: 'monitor',
        type: MESSAGE_TYPE.systemAlert,
        mentions: ['coordinator'],
        text: `@${worker.name} 已被 @${reviewerId} 连续打回 ${worker.rejectCount} 次，达到上限 ${this.maxRejectRounds}，自动转人工处理：${reason ?? ''}`,
      })
      this.hooks.onEscalated?.(worker.id, worker.rejectCount)
    }
    return { escalated, rejectCount: worker.rejectCount }
  }

  registerPass(workerId) {
    const worker = this.members.get(workerId)
    if (!worker) return
    worker.rejectCount = 0
  }

  /** Cheap, token-free supervision: called by the Host monitor interval. */
  tick() {
    if (this.status !== SWARM_STATUS.running) return
    const idleMs = Date.now() - this.lastRealActivity
    const limit = Math.max(15000, toNumber(this.config.monitorIdleMs, 120000))
    if (idleMs >= limit && this.monitorAlerts < 5) {
      const running = this.listMembers().filter(
        (m) => m.role !== ROLE.coordinator && m.role !== ROLE.monitor && m.state === STATE.running,
      )
      this.monitorAlerts += 1
      this.post({
        from: 'monitor',
        type: MESSAGE_TYPE.systemAlert,
        mentions: running.length === 0 ? ['coordinator'] : [],
        text:
          running.length === 0
            ? `@coordinator 全员静默 ${Math.round(idleMs / 1000)}s，且没有成员在运行；请确认是否已收敛，否则 @ 一个成员继续。`
            : `已 ${Math.round(idleMs / 1000)}s 没有新的公告板消息，但 @${running
                .map((m) => m.name)
                .join('、@')} 仍在运行；若无进展将触发唤醒。`,
      })
      this.lastRealActivity = Date.now()
    }
    const rejected = this.listMembers().filter(
      (m) =>
        m.role === ROLE.worker &&
        m.rejectCount >= this.maxRejectRounds &&
        m.state !== STATE.blocked &&
        m.state !== STATE.completed &&
        m.state !== STATE.pausedQuota,
    )
    for (const worker of rejected) {
      worker.state = STATE.blocked
      worker.currentTool = null
      worker.note = `连续被打回 ${worker.rejectCount} 次，转人工处理`
      this.post({
        from: 'monitor',
        type: MESSAGE_TYPE.systemAlert,
        mentions: ['coordinator'],
        text: `死锁检测：@${worker.name} 陷入打回循环（${worker.rejectCount} 次），已挂起等待人工决策。`,
      })
      this.hooks.onEscalated?.(worker.id, worker.rejectCount)
    }
  }

  /* ------------------------------------------------------------------ view */

  elapsedMs() {
    const end = this.endedAt ?? Date.now()
    const paused = this.pausedAt ? pausedMs(this.pausedAt, end) : 0
    return Math.max(0, end - this.startedAt - this.pausedMs - paused)
  }

  view(options = {}) {
    const compact = options.compact === true
    const members = this.listMembers().map((member) => ({
      ...member,
      tokens: { ...member.tokens },
      files: [...member.files],
      readOnlyFiles: [...member.readOnlyFiles],
    }))
    const tracked = members.filter((m) => m.role !== ROLE.monitor && m.role !== ROLE.coordinator)
    const stats = {
      active: tracked.filter((m) => m.state === STATE.running).length,
      activeWorkers: tracked.filter((m) => m.role === ROLE.worker && m.state === STATE.running).length,
      sleeping: tracked.filter((m) => m.state === STATE.sleeping).length,
      blocked: tracked.filter((m) => m.state === STATE.blocked).length,
      quota: tracked.filter((m) => m.state === STATE.pausedQuota).length,
      completed: tracked.filter((m) => m.state === STATE.completed).length,
      messages: this.messages.length,
      rejections: members.reduce((sum, m) => sum + (m.role === ROLE.worker ? m.rejectCount : 0), 0),
    }
    return {
      revision: this.revision,
      sessionId: this.sessionId,
      title: this.title,
      task: this.task,
      status: this.status,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      elapsedMs: this.status === SWARM_STATUS.idle ? 0 : this.elapsedMs(),
      plan: this.plan,
      members,
      messages: compact ? compactMessages(this.messages) : this.messages.map((message) => ({ ...message })),
      messagesTotal: this.messages.length,
      stats,
      usage: { ...this.usage },
      budget: {
        tokenLimit: this.tokenBudget,
        warnAt: this.warnAt,
        windowUsed: this.windowUsed(),
        ratio: this.usageRatio(),
        warn: this.budgetState.warn,
        exceeded: this.budgetState.exceeded,
      },
      limits: {
        maxWorkers: this.maxWorkers,
        maxRejectRounds: this.maxRejectRounds,
        monitorIdleMs: toNumber(this.config.monitorIdleMs, 120000),
      },
      controls: {
        // Only a profile that explicitly asks for a human gate gets the buttons.
        canApprove: this.requireApproval && this.status === SWARM_STATUS.awaitingApproval,
        canPause: this.status === SWARM_STATUS.running,
        canResume: this.status === SWARM_STATUS.paused,
        canAbort:
          this.status === SWARM_STATUS.running ||
          this.status === SWARM_STATUS.paused ||
          this.status === SWARM_STATUS.awaitingApproval,
        canComplete: this.status === SWARM_STATUS.running,
      },
    }
  }

  touch() {
    this.revision += 1
    // This fires on every tool call and every state change, and the board grows
    // without bound; the wire payload is trimmed so the dashboard cannot choke.
    this.hooks.onChange?.(this.view({ compact: true }))
  }
}

function pausedMs(from, to) {
  return Math.max(0, to - from)
}

function sanitizeName(name) {
  const cleaned = String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_\u4e00-\u9fa5-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned.length > 0 ? cleaned.slice(0, 32) : 'worker'
}

function defaultTitle(task) {
  const text = String(task ?? '').trim().replace(/\s+/g, ' ')
  if (text.length === 0) return '蜂群会话'
  return text.length > 32 ? `${text.slice(0, 32)}…` : text
}

function normalizeAttachment(attachment) {
  if (!attachment || typeof attachment !== 'object') return null
  const kind = attachment.kind === 'tests' ? 'tests' : 'diff'
  if (kind === 'tests') {
    return {
      kind: 'tests',
      passed: Math.max(0, toNumber(attachment.passed, 0)),
      failed: Math.max(0, toNumber(attachment.failed, 0)),
      log: truncate(attachment.log, 20000),
    }
  }
  const files = Array.isArray(attachment.files)
    ? attachment.files.slice(0, 40).map((file) => ({
        path: String(file.path ?? ''),
        added: Math.max(0, toNumber(file.added, 0)),
        removed: Math.max(0, toNumber(file.removed, 0)),
        patch: truncate(file.patch, 12000),
      }))
    : []
  return {
    kind: 'diff',
    added: files.reduce((sum, file) => sum + file.added, 0),
    removed: files.reduce((sum, file) => sum + file.removed, 0),
    files,
  }
}

function truncate(value, max) {
  if (value == null) return ''
  const text = String(value)
  return text.length > max ? `${text.slice(0, max)}\n… (truncated ${text.length - max} chars)` : text
}

/*
 * Compact view: what crosses the SSE wire.
 *
 * `maxMessages` caps the board and `text`/attachment payloads are trimmed, because
 * one frame is sent per state change (including twice per tool call). Full payloads
 * stay available through the HTTP snapshot and the session log.
 */
const COMPACT_MESSAGE_LIMIT = 400
const COMPACT_TEXT_LIMIT = 1600
const COMPACT_PAYLOAD_LIMIT = 1600
const COMPACT_FILE_LIMIT = 12
const COMPACT_PAYLOAD_DEPTH = 25

function trimForWire(text, limit) {
  const value = typeof text === 'string' ? text : ''
  if (value.length <= limit) return value
  return `${value.slice(0, limit)}… (${value.length - limit} chars trimmed on the wire)`
}

function compactAttachment(attachment, keepPayload) {
  if (!attachment || typeof attachment !== 'object') return null
  if (attachment.kind === 'tests') {
    return {
      kind: 'tests',
      passed: attachment.passed,
      failed: attachment.failed,
      log: keepPayload ? trimForWire(attachment.log, COMPACT_PAYLOAD_LIMIT) : '',
    }
  }
  const files = Array.isArray(attachment.files) ? attachment.files : []
  return {
    kind: 'diff',
    added: attachment.added,
    removed: attachment.removed,
    files: files.slice(0, COMPACT_FILE_LIMIT).map((file) => ({
      path: file.path,
      added: file.added,
      removed: file.removed,
      patch: keepPayload ? trimForWire(file.patch, COMPACT_PAYLOAD_LIMIT) : '',
    })),
  }
}

function compactMessages(messages) {
  const windowed = messages.slice(-COMPACT_MESSAGE_LIMIT)
  const deepSeqs = new Set()
  for (let index = windowed.length - 1; index >= 0 && deepSeqs.size < COMPACT_PAYLOAD_DEPTH; index -= 1) {
    if (windowed[index].attachment) deepSeqs.add(windowed[index].seq)
  }
  return windowed.map((message) => ({
    ...message,
    text: trimForWire(message.text, COMPACT_TEXT_LIMIT),
    attachment: compactAttachment(message.attachment, deepSeqs.has(message.seq)),
  }))
}
