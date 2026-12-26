/**
 * Swarm mode — Web client half (Q-style Fat Whale / 大肥鱼 theme).
 *
 * Renders the swarm dashboard as a right-column tab: an ocean-bubble status &
 * budget top bar, collapsible plan banner, and three chibi whale-themed views
 * over the same shared board (Board, Members, Graph). All state comes from the
 * Host half over `/api/swarm-mode/*`; theme containers inherit DSH `--dsw-alias-*`
 * tokens so both light and dark modes stay crisp and readable.
 */
window.__ModuleLoader__.load({
  id: '@shanaiardor/dsh-swarm-mode',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    /* ------------------------------------------------------------------ i18n */

    const DICT = {
      en: {
        tab: 'Swarm',
        titleIdle: 'Whale Swarm Deck',
        emptyTitle: 'The whale pond is quiet',
        emptyBody:
          'Start a session in Swarm mode and describe your task: the chief whale splits the work and wakes the little whales right here.',
        emptyHint: 'Switch the session mode to 蜂群模式 (Swarm) to summon the pod.',
        status: {
          idle: 'Idle',
          planning: 'Planning',
          awaiting_approval: 'Awaiting approval',
          running: 'Swimming',
          paused: 'Resting',
          completed: 'Done',
          aborted: 'Stopped',
        },
        state: {
          running: 'Working',
          sleeping: 'Napping',
          blocked: 'Stuck',
          paused_quota: 'Out of treats',
          completed: 'Done',
        },
        role: {
          coordinator: 'Chief Whale',
          worker: 'Worker',
          verifier: 'Inspector',
          monitor: 'Watchfish',
          user: 'You',
        },
        active: 'Active',
        sleeping: 'Napping',
        blocked: 'Stuck',
        pauseAll: 'Pause all',
        resumeAll: 'Resume',
        emergency: 'Stop',
        confirmEmergency: 'Confirm stop?',
        complete: 'Finish',
        confirmComplete: 'Confirm finish?',
        loading: 'Waking the whale pond…',
        retry: 'Retry',
        noMembers: 'No members yet.',
        wakeUnavailable: 'Available only while the swarm is running (and not quota-paused).',
        refresh: 'Refresh',
        fullscreen: 'Toggle fullscreen',
        tokens: 'Tokens',
        budgetScope: 'Token budget: coordinator plus every member, counted from swarm start',
        budgetWarning: 'Budget nearly spent',
        budgetExceeded: 'Budget exhausted — pod is resting',
        planTitle: 'Plan approval required',
        planWorkers: 'Pod members',
        planCriteria: 'Acceptance criteria',
        approve: 'Approve & launch',
        rejectPlan: 'Ask for changes',
        planRejected: 'Change request sent to the coordinator',
        planConfirmedTitle: 'Plan confirmed by coordinator',
        planConfirmed: 'Auto-confirmed — the little whales are swimming.',
        files: 'File scope',
        readOnly: 'Read-only',
        board: 'Board',
        members: 'Members',
        graph: 'Aquarium',
        allSenders: 'Everyone',
        allTypes: 'All',
        onlyDiff: 'Changes',
        onlyAlerts: 'Alerts',
        autoScroll: 'Auto-scroll',
        broadcast: 'Post to the bubble board',
        broadcastPlaceholder: 'Send a bubble — @all, @verifiers, or @member-name…',
        send: 'Send',
        mentionAll: '@all',
        mentionVerifiers: '@verifiers',
        noMessages: 'No bubbles on the board yet — the pod is getting ready.',
        noMatchingMessages: 'No bubbles match the current filters.',
        resetFilters: 'Reset filters',
        diffSummary: 'Change summary',
        testSummary: 'Test run',
        expanded: 'Hide details',
        collapsed: 'Show details',
        lines: 'lines',
        filesCount: 'files',
        passed: 'passed',
        failed: 'failed',
        selected: 'Member details',
        currentTool: 'Current tool',
        idle: 'Resting quietly',
        rejectCount: 'Rejections',
        model: 'Model',
        inherited: 'inherited',
        intervene: 'Direct note',
        intervenePlaceholder: 'Send a direct instruction to this whale without waking the whole pod…',
        sendInstruction: 'Send note',
        wake: 'Wake up',
        sleep: 'Nap',
        close: 'Close',
        context: 'Context',
        session: 'Session',
        openSession: 'Open session',
        noSession: 'Not launched yet',
        log: 'Recent bubbles',
        noActivity: 'Nothing yet.',
        graphCaption: 'Click any whale to inspect it. Bubble trails show @mentions; dashed coral trails are rejections.',
        graphEmpty: 'Bubble trails will appear once the pod starts talking on the board.',
        bottleneck: 'Busy lane',
        timeline: 'Timeline',
        replayAll: 'Now',
        monitor: 'Watchfish',
        started: 'Elapsed',
        workers: 'Workers',
        maxWorkers: 'Max workers',
        rejectLimit: 'Reject limit',
        mentionHint: 'Enter to send · Shift+Enter newline',
        planEmpty: 'No plan yet.',
        scope: 'Scope',
        taskLabel: 'Assignment',
        permission: 'No write paths assigned yet',
        scopeCoordinator: 'Plans & coordinates · never edits code directly',
        scopeMonitor: 'Automatic watchfish · 0 token cost',
        scopeVerifier: 'Reviews diffs & runs tests · read-only workspace',
        monitorReadOnlyHint: 'Watchfish runs on a lightweight timer and needs no manual wakeup.',
      },
      zh: {
        tab: '蜂群',
        titleIdle: '大肥鱼蜂群舱',
        emptyTitle: '大肥鱼鱼塘现在静悄悄的',
        emptyBody: '在「蜂群模式」新建会话并交代任务，大肥鱼女仆长会拆好分工，带着小肥鱼们在这里并行开工～',
        emptyHint: '把会话模式切换为「蜂群模式」即可召唤鱼群',
        status: {
          idle: '摸鱼中',
          planning: '规划中',
          awaiting_approval: '待批准',
          running: '游动中',
          paused: '午睡中',
          completed: '已收工',
          aborted: '已停游',
        },
        state: {
          running: '开工中',
          sleeping: '打盹中',
          blocked: '卡住了',
          paused_quota: '鱼粮用尽',
          completed: '已完成',
        },
        role: {
          coordinator: '大肥鱼总指挥',
          worker: '小肥鱼',
          verifier: '质检肥鱼',
          monitor: '巡逻小灯鱼',
          user: '投喂官',
        },
        active: '在泳',
        sleeping: '打盹',
        blocked: '卡住',
        pauseAll: '全体午睡',
        resumeAll: '继续开工',
        emergency: '急停',
        confirmEmergency: '确认急停？',
        complete: '收工',
        confirmComplete: '确认收工？',
        loading: '正在呼唤大肥鱼…',
        retry: '重试',
        noMembers: '暂无成员。',
        wakeUnavailable: '仅在蜂群运行且未配额暂停时可用。',
        refresh: '刷新',
        fullscreen: '全屏切换',
        tokens: '鱼粮 Token',
        budgetScope: 'Token 消耗：总指挥 + 全体鱼群，从蜂群启动开始累计',
        budgetWarning: '鱼粮快见底啦',
        budgetExceeded: '鱼粮耗尽，全体午睡中',
        planTitle: '需要你批准分工计划',
        planWorkers: '出动鱼群',
        planCriteria: '验收标准',
        approve: '批准并出动',
        rejectPlan: '退回调整',
        planRejected: '修改意见已吐泡泡发给总指挥啦',
        planConfirmedTitle: '总指挥已确认分工计划',
        planConfirmed: '无需手动批准，小肥鱼们已经在游啦～',
        files: '负责文件',
        readOnly: '只读',
        board: '公告板',
        members: '成员',
        graph: '拓扑',
        allSenders: '全体',
        allTypes: '全部',
        onlyDiff: '只看变更',
        onlyAlerts: '打回与告警',
        autoScroll: '自动滚底',
        broadcast: '在泡泡公告板发言',
        broadcastPlaceholder: '发一条泡泡消息：@all、@verifiers 或 @某条小肥鱼…',
        send: '发送',
        mentionAll: '@all',
        mentionVerifiers: '@verifiers',
        noMessages: '泡泡板还空空的，等小肥鱼们游起来冒泡吧～',
        noMatchingMessages: '当前筛选条件下没有冒泡消息。',
        resetFilters: '重置筛选',
        diffSummary: '变更摘要',
        testSummary: '测试报告',
        expanded: '收起',
        collapsed: '展开详情',
        lines: '行',
        filesCount: '个文件',
        passed: '通过',
        failed: '失败',
        selected: '成员详情',
        currentTool: '正在干活',
        idle: '安静吐泡泡中',
        rejectCount: '被打回',
        model: '模型',
        inherited: '继承默认',
        intervene: '单独叮嘱',
        intervenePlaceholder: '只悄悄叮嘱这条小肥鱼，不打扰其他鱼群…',
        sendInstruction: '发送叮嘱',
        wake: '叫醒',
        sleep: '哄睡',
        close: '关闭',
        context: '上下文',
        session: '子会话',
        openSession: '去看看它的会话',
        noSession: '尚未游出',
        log: '冒泡动态',
        noActivity: '暂时没有冒泡记录。',
        graphCaption: '点击任意大肥鱼查看详情；蓝线为 @ 泡泡航道，红虚线为打回。',
        graphEmpty: '鱼群在公告板互相 @ 后，这里就会浮现泡泡航道～',
        bottleneck: '拥堵航道',
        timeline: '时光轴',
        replayAll: '回到现在',
        monitor: '巡逻小灯鱼',
        started: '已耗时',
        workers: '干活鱼',
        maxWorkers: '并发上限',
        rejectLimit: '打回上限',
        mentionHint: 'Enter 发送 · Shift+Enter 换行',
        planEmpty: '还没有分工计划。',
        scope: '文件边界',
        taskLabel: '领到的任务',
        permission: '暂未分配写路径',
        scopeCoordinator: '总指挥 · 负责拆解与调度，不直接改业务代码',
        scopeMonitor: '自动巡逻看护 · 零 Token 消耗',
        scopeVerifier: '审查变更并跑测试 · 只读工作区',
        monitorReadOnlyHint: '巡逻小灯鱼由定时器驱动，无需手动叫醒或单独叮嘱。',
      },
    }

    function makeTranslate(ctx) {
      let locale = 'zh'
      try {
        const snapshot = ctx.locale?.getLocale?.() ?? ctx.locale?.getSnapshot?.()
        const active = snapshot?.active ?? snapshot?.id
        if (typeof active === 'string' && active.length > 0) {
          locale = active.toLowerCase().startsWith('zh') ? 'zh' : 'en'
        }
      } catch {
        /* keep default */
      }
      const dict = DICT[locale] ?? DICT.en
      return function translate(key, params) {
        const parts = String(key).split('.')
        let node = dict
        for (const part of parts) {
          if (node && typeof node === 'object' && part in node) node = node[part]
          else {
            node = undefined
            break
          }
        }
        if (node === undefined) {
          node = parts.reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), DICT.en)
        }
        let text = typeof node === 'string' ? node : key
        if (params) {
          for (const [name, value] of Object.entries(params)) {
            text = text.replace(new RegExp(`\\{${name}\\}`, 'g'), String(value))
          }
        }
        return text
      }
    }

    function useTranslate(ctx, fallback) {
      const [version, setVersion] = useState(0)
      useEffect(() => {
        if (typeof ctx?.locale?.subscribe !== 'function') return undefined
        try {
          return ctx.locale.subscribe(() => setVersion((n) => n + 1))
        } catch {
          return undefined
        }
      }, [ctx])
      return useMemo(() => (ctx ? makeTranslate(ctx) : fallback), [ctx, fallback, version])
    }

    /* ----------------------------------------------------------- whale theme */

    // Six adorable ocean-candy palettes deterministically assigned to workers.
    const WORKER_PALETTES = [
      { body: '#5A8AF2', shade: '#3D6AD6', belly: '#F4F9FF', accent: '#99C7FF', bg: '#E8F2FF' },
      { body: '#45BCE0', shade: '#2899BE', belly: '#F2FCFF', accent: '#9CE9FF', bg: '#E4F8FE' },
      { body: '#8C7FF6', shade: '#6C5CE0', belly: '#F7F5FF', accent: '#C4BCFF', bg: '#EFEBFF' },
      { body: '#3EC4A0', shade: '#249E7E', belly: '#F2FFF9', accent: '#9AEBD4', bg: '#E4FAF3' },
      { body: '#F48CA8', shade: '#D96686', belly: '#FFF5F8', accent: '#FFC4D4', bg: '#FFEBF1' },
      { body: '#F2AD4E', shade: '#D68928', belly: '#FFFBF2', accent: '#FFD99E', bg: '#FFF4E0' },
    ]

    function workerPalette(name) {
      const str = String(name ?? '')
      let hash = 0
      for (let i = 0; i < str.length; i += 1) hash = (hash * 31 + str.charCodeAt(i)) >>> 0
      return WORKER_PALETTES[hash % WORKER_PALETTES.length]
    }

    const INK = '#263258'

    /* ---------------------------------------------------------------- styles */

    const CSS = `
.swarm-root,.swarm-root *,.swarm-root *::before,.swarm-root *::after{box-sizing:border-box}
.swarm-root{
  --fw-blue:#4B74DC;
  --fw-accent-text:color-mix(in srgb,var(--fw-blue) 68%,var(--dsw-alias-label-primary));
  --fw-sky:#6CA8FF;
  --fw-aqua:#4EC9F0;
  --fw-navy:#263258;
  --fw-blush:#FF9EB5;
  --fw-mint:#34C79B;
  --fw-coral:#FF6B8A;
  --fw-honey:#F5B342;
  --fw-surface-tint:color-mix(in srgb,var(--fw-blue) 6%,var(--dsw-alias-bg-layer-1));
  --fw-card-bg:color-mix(in srgb,var(--fw-blue) 3%,var(--dsw-alias-bg-layer-1));
  --fw-card-hover:color-mix(in srgb,var(--fw-blue) 8%,var(--dsw-alias-bg-layer-1));
  --fw-border:color-mix(in srgb,var(--fw-blue) 22%,var(--dsw-alias-border-l1));
  --fw-border-strong:color-mix(in srgb,var(--fw-blue) 45%,var(--dsw-alias-border-l2));
  --fw-shadow:0 3px 12px color-mix(in srgb,var(--fw-blue) 10%,transparent);
  display:flex;flex-direction:column;width:100%;max-width:100%;height:100%;max-height:100%;min-width:0;min-height:0;
  overflow:hidden;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);
  font-size:12.5px;line-height:1.5;container-type:inline-size;
  font-family:inherit;
}

/* Animations */
@keyframes swarm-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
@keyframes swarm-wiggle{0%,100%{transform:rotate(0deg)}25%{transform:rotate(-4deg)}75%{transform:rotate(4deg)}}
@keyframes swarm-breathe{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.5;transform:scale(.94)}}
@keyframes swarm-ripple{0%{opacity:.55;transform:scale(.96)}50%{opacity:.18;transform:scale(1.12)}100%{opacity:.55;transform:scale(.96)}}
@keyframes swarm-bubble-rise{0%{transform:translateY(0);opacity:.7}60%{opacity:.95}100%{transform:translateY(-10px);opacity:0}}
@keyframes swarm-edge-pulse{0%,100%{stroke-opacity:.95}50%{stroke-opacity:.35}}
@media (prefers-reduced-motion:reduce){
  .swarm-root *,.swarm-toggle-btn *{animation:none!important;transition:none!important}
}

/* Top bar */
.swarm-topbar{
  display:flex;align-items:center;gap:10px;padding:10px 14px;flex-wrap:wrap;
  border-bottom:1.5px solid var(--fw-border);
  background:
    radial-gradient(circle at 92% 18%,color-mix(in srgb,var(--fw-aqua) 14%,transparent) 0 42px,transparent 43px),
    radial-gradient(circle at 84% 78%,color-mix(in srgb,var(--fw-blush) 12%,transparent) 0 22px,transparent 23px),
    linear-gradient(135deg,color-mix(in srgb,var(--fw-blue) 9%,var(--dsw-alias-bg-layer-1)),var(--dsw-alias-bg-layer-1));
}
.swarm-title{display:flex;align-items:center;gap:9px;min-width:0;flex:1 1 200px}
.swarm-title-whale{flex:none;display:inline-flex;align-items:center;justify-content:center;filter:drop-shadow(0 2px 4px color-mix(in srgb,var(--fw-blue) 22%,transparent))}
.swarm-title-whale[data-status="running"]{animation:swarm-bob 2.6s ease-in-out infinite}
.swarm-title-meta{display:flex;flex-direction:column;gap:2px;min-width:0}
.swarm-title-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.swarm-name{font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px;letter-spacing:-.01em}
.swarm-timer{
  display:inline-flex;align-items:center;gap:4px;padding:1px 8px;border-radius:999px;
  background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);
  font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);font-size:11px;white-space:nowrap
}
.swarm-pill{
  display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;
  border:1.5px solid var(--fw-border);font-size:11px;font-weight:600;
  color:var(--dsw-alias-label-secondary);white-space:nowrap;
  background:var(--dsw-alias-bg-layer-2)
}
.swarm-pill[data-tone="ok"]{
  color:var(--dsw-alias-state-success-primary);
  border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 48%,var(--dsw-alias-border-l1));
  background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,var(--dsw-alias-bg-base))
}
.swarm-pill[data-tone="warn"]{
  color:var(--dsw-alias-state-warn-primary);
  border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-border-l1));
  background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 12%,var(--dsw-alias-bg-base))
}
.swarm-pill[data-tone="error"]{
  color:var(--dsw-alias-state-error-primary);
  border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 50%,var(--dsw-alias-border-l1));
  background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,var(--dsw-alias-bg-base))
}
.swarm-pill[data-tone="ocean"]{
  color:var(--fw-accent-text);
  border-color:color-mix(in srgb,var(--fw-blue) 45%,var(--dsw-alias-border-l1));
  background:color-mix(in srgb,var(--fw-blue) 11%,var(--dsw-alias-bg-base))
}
.swarm-dot{width:7px;height:7px;border-radius:50%;flex:none;background:currentColor}
.swarm-dot[data-pulse="true"]{animation:swarm-breathe 1.8s ease-in-out infinite}

.swarm-metrics-group{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.swarm-metric-pill{
  display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;
  background:var(--dsw-alias-bg-base);border:1.5px solid var(--fw-border);
  color:var(--dsw-alias-label-secondary);font-size:11.5px;white-space:nowrap
}
.swarm-metric-pill b{color:var(--dsw-alias-label-primary);font-weight:700;font-variant-numeric:tabular-nums}
.swarm-sep{opacity:.35}

.swarm-budget{
  display:flex;flex-direction:column;gap:3px;min-width:148px;flex:0 1 210px;
  padding:4px 10px;border-radius:12px;background:var(--dsw-alias-bg-base);border:1.5px solid var(--fw-border)
}
.swarm-budget-head{display:flex;justify-content:space-between;gap:8px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.swarm-budget-head b{color:var(--dsw-alias-label-primary);font-weight:700;font-variant-numeric:tabular-nums}
.swarm-budget-track{height:7px;border-radius:999px;background:color-mix(in srgb,var(--fw-blue) 12%,var(--dsw-alias-bg-layer-2));overflow:hidden}
.swarm-budget-fill{
  height:100%;border-radius:999px;
  background:linear-gradient(90deg,var(--fw-blue),var(--fw-aqua));
  transition:width .35s ease
}
.swarm-budget-fill[data-warn="true"]{background:linear-gradient(90deg,var(--fw-honey),#FF9F43)}
.swarm-budget-fill[data-over="true"]{background:linear-gradient(90deg,var(--fw-coral),var(--dsw-alias-state-error-primary))}
.swarm-budget-alert{font-size:10.5px;font-weight:600;color:var(--dsw-alias-state-warn-primary);white-space:nowrap}
.swarm-budget-alert[data-over="true"]{color:var(--dsw-alias-state-error-primary)}

.swarm-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-left:auto}
.swarm-btn{
  appearance:none;border:1.5px solid var(--fw-border);
  background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);
  border-radius:999px;padding:4px 11px;font-size:11.5px;font-weight:600;cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;gap:5px;
  transition:transform .12s ease,background .15s ease,border-color .15s ease,box-shadow .15s ease;
  white-space:nowrap;font-family:inherit;
  box-shadow:0 1.5px 0 color-mix(in srgb,var(--fw-blue) 16%,transparent)
}
.swarm-btn:hover:not(:disabled){
  background:color-mix(in srgb,var(--fw-blue) 10%,var(--dsw-alias-bg-base));
  border-color:var(--fw-border-strong);
  transform:translateY(-1px)
}
.swarm-btn:active:not(:disabled){transform:translateY(1px);box-shadow:none}
.swarm-btn:disabled{opacity:.42;cursor:not-allowed;box-shadow:none}
.swarm-btn:focus-visible{outline:2px solid var(--fw-blue);outline-offset:2px}
.swarm-btn[data-variant="primary"]{
  background:linear-gradient(180deg,#5C88EE,#446ED8);
  border-color:#355CC2;color:#FFFFFF;
  box-shadow:0 2px 0 #2D4EA8
}
.swarm-btn[data-variant="primary"]:hover:not(:disabled){
  background:linear-gradient(180deg,#6A94F5,#4C78E2);border-color:#2D4EA8
}
.swarm-btn[data-variant="danger"]{
  color:var(--dsw-alias-state-error-primary);
  border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,var(--dsw-alias-border-l1));
  background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 7%,var(--dsw-alias-bg-base))
}
.swarm-btn[data-variant="icon"]{padding:4px 8px;min-width:28px}
.swarm-btn[data-active="true"]{border-color:var(--fw-blue);color:var(--fw-accent-text)}

/* Segmented Pill Tabs */
.swarm-tabs{
  display:flex;align-items:center;gap:6px;padding:8px 14px;flex-wrap:wrap;
  border-bottom:1.5px solid var(--fw-border);
  background:var(--dsw-alias-bg-base)
}
.swarm-tab-group{
  display:inline-flex;align-items:center;gap:4px;padding:3px;border-radius:999px;
  background:color-mix(in srgb,var(--fw-blue) 7%,var(--dsw-alias-bg-layer-2));
  border:1.5px solid var(--fw-border)
}
.swarm-tab{
  appearance:none;border:none;background:transparent;color:var(--dsw-alias-label-secondary);
  font-size:12px;font-weight:600;padding:4px 12px;border-radius:999px;cursor:pointer;
  display:inline-flex;align-items:center;gap:6px;font-family:inherit;
  transition:background .15s ease,color .15s ease,box-shadow .15s ease
}
.swarm-tab:hover{color:var(--dsw-alias-label-primary)}
.swarm-tab:focus-visible{outline:2px solid var(--fw-blue);outline-offset:1px}
.swarm-tab[data-active="true"]{
  background:var(--dsw-alias-bg-base);color:var(--fw-accent-text);
  box-shadow:0 2px 6px color-mix(in srgb,var(--fw-blue) 18%,transparent)
}
.swarm-tab-count{
  display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;
  padding:0 5px;border-radius:999px;font-size:10.5px;font-weight:700;font-variant-numeric:tabular-nums;
  background:color-mix(in srgb,var(--fw-blue) 12%,var(--dsw-alias-bg-layer-2));
  color:var(--dsw-alias-label-secondary)
}
.swarm-tab[data-active="true"] .swarm-tab-count{
  background:color-mix(in srgb,var(--fw-blue) 18%,transparent);color:var(--fw-accent-text)
}
.swarm-spacer{flex:1}
.swarm-pod-counter{
  display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:999px;
  font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary);
  background:color-mix(in srgb,var(--fw-blue) 6%,var(--dsw-alias-bg-layer-2));
  border:1px solid var(--fw-border)
}
.swarm-pod-counter b{color:var(--fw-accent-text);font-variant-numeric:tabular-nums}

/* Plan banner */
.swarm-plan{
  margin:10px 14px 0;border:1.5px solid color-mix(in srgb,var(--fw-honey) 55%,var(--dsw-alias-border-l1));
  border-radius:16px;
  background:color-mix(in srgb,var(--fw-honey) 8%,var(--dsw-alias-bg-layer-1));
  padding:9px 12px;display:flex;flex-direction:column;gap:7px;flex:0 0 auto;
  min-height:0;max-height:min(46vh,400px);box-shadow:var(--fw-shadow)
}
.swarm-plan[data-approval="false"]{
  border-color:var(--fw-border);
  background:var(--fw-card-bg)
}
.swarm-plan-title{display:flex;align-items:center;gap:6px;font-weight:700;font-size:12.5px;color:var(--dsw-alias-state-warn-primary);min-width:0}
.swarm-plan[data-approval="false"] .swarm-plan-title{color:var(--fw-accent-text)}
.swarm-plan-toggle{
  appearance:none;border:none;background:transparent;margin:0;padding:2px 0;width:100%;min-width:0;
  display:flex;align-items:center;gap:7px;color:inherit;font:inherit;font-weight:700;cursor:pointer;text-align:left
}
.swarm-plan-toggle:hover .swarm-plan-heading{text-decoration:underline}
.swarm-plan-toggle:focus-visible{outline:2px solid var(--fw-blue);outline-offset:2px;border-radius:6px}
.swarm-plan-heading{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.swarm-plan-meta{
  flex:none;font-size:11px;font-weight:600;padding:1px 8px;border-radius:999px;
  background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);white-space:nowrap
}
.swarm-plan-caret{margin-left:auto;flex:none;font-size:11px;color:var(--dsw-alias-label-secondary)}
.swarm-plan-body{display:flex;flex-direction:column;gap:8px;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding-right:2px}
.swarm-plan-summary{font-size:12px;color:var(--dsw-alias-label-primary);white-space:pre-wrap}
.swarm-plan-sub{font-size:10.5px;font-weight:700;letter-spacing:.05em;color:var(--dsw-alias-label-secondary);margin-top:2px}
.swarm-plan-workers{display:flex;flex-direction:column;gap:6px}
.swarm-plan-worker{
  display:flex;align-items:flex-start;gap:8px;font-size:11.5px;padding:7px 9px;border-radius:12px;
  background:var(--dsw-alias-bg-base);border:1px solid var(--fw-border)
}
.swarm-plan-worker b{font-weight:700;color:var(--fw-accent-text);white-space:nowrap}
.swarm-plan-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}

/* File chips */
.swarm-files{display:flex;flex-wrap:wrap;gap:4px}
.swarm-file{
  font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10.5px;
  padding:2px 7px;border-radius:999px;
  background:color-mix(in srgb,var(--fw-blue) 8%,var(--dsw-alias-bg-layer-2));
  border:1px solid var(--fw-border);color:var(--dsw-alias-label-primary);
  max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap
}
.swarm-file[data-ro="true"]{
  border-style:dashed;background:var(--dsw-alias-bg-layer-2);
  color:var(--dsw-alias-label-secondary);opacity:.88
}
.swarm-scope-tag{
  display:inline-block;padding:3px 9px;border-radius:999px;
  font-size:11px;color:var(--dsw-alias-label-secondary);
  background:color-mix(in srgb,var(--fw-blue) 6%,var(--dsw-alias-bg-layer-2));
  border:1px dashed var(--fw-border);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  vertical-align:middle
}

/* Filters (Board) */
.swarm-filters{
  display:flex;align-items:center;gap:6px;padding:8px 14px;flex-wrap:wrap;
  border-bottom:1px solid var(--dsw-alias-border-l1);
  background:color-mix(in srgb,var(--fw-blue) 3%,var(--dsw-alias-bg-base))
}
.swarm-chip{
  appearance:none;border:1.5px solid var(--dsw-alias-border-l1);
  background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);
  border-radius:999px;padding:3px 10px;font-size:11px;font-weight:600;cursor:pointer;
  display:inline-flex;align-items:center;gap:5px;font-family:inherit;
  transition:all .14s ease
}
.swarm-chip:hover{border-color:var(--fw-border-strong);color:var(--dsw-alias-label-primary)}
.swarm-chip:focus-visible{outline:2px solid var(--fw-blue);outline-offset:1px}
.swarm-chip[data-active="true"]{
  border-color:var(--fw-blue);color:var(--fw-accent-text);
  background:color-mix(in srgb,var(--fw-blue) 12%,var(--dsw-alias-bg-base))
}
.swarm-chip-dot{width:6px;height:6px;border-radius:50%;flex:none}
.swarm-switch{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--dsw-alias-label-secondary);cursor:pointer;user-select:none}
.swarm-switch input{accent-color:var(--fw-blue);margin:0}

/* Board view */
.swarm-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:12px 14px 16px}
.swarm-board{display:flex;flex-direction:column;gap:10px}
.swarm-msg{
  display:flex;gap:10px;align-items:flex-start;
  border:1.5px solid var(--fw-border);border-radius:16px;
  background:var(--fw-card-bg);padding:10px 12px;
  box-shadow:var(--fw-shadow);position:relative;overflow:hidden
}
.swarm-msg::before{
  content:'';position:absolute;left:0;top:10px;bottom:10px;width:3.5px;border-radius:999px;
  background:color-mix(in srgb,var(--fw-blue) 45%,transparent)
}
.swarm-msg[data-type="TASK_ASSIGN"]::before{background:var(--fw-blue)}
.swarm-msg[data-type="DIFF_SUMMARY"]::before{background:var(--fw-aqua)}
.swarm-msg[data-type="SYSTEM_ALERT"]{
  border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 48%,var(--dsw-alias-border-l1));
  background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 5%,var(--dsw-alias-bg-layer-1))
}
.swarm-msg[data-type="SYSTEM_ALERT"]::before{background:var(--dsw-alias-state-warn-primary)}
.swarm-msg[data-type="REVIEW_REJECT"]{
  border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 48%,var(--dsw-alias-border-l1));
  background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 5%,var(--dsw-alias-bg-layer-1))
}
.swarm-msg[data-type="REVIEW_REJECT"]::before{background:var(--dsw-alias-state-error-primary)}
.swarm-msg[data-type="REVIEW_PASS"]{
  border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 46%,var(--dsw-alias-border-l1));
  background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 5%,var(--dsw-alias-bg-layer-1))
}
.swarm-msg[data-type="REVIEW_PASS"]::before{background:var(--dsw-alias-state-success-primary)}
.swarm-msg-avatar{flex:none;margin-top:1px}
.swarm-msg-body{flex:1;min-width:0}
.swarm-msg-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px}
.swarm-who{font-weight:700;font-size:12.5px}
.swarm-role-chip{
  font-size:10.5px;font-weight:600;padding:1px 7px;border-radius:999px;
  background:color-mix(in srgb,var(--fw-blue) 10%,var(--dsw-alias-bg-layer-2));
  color:var(--dsw-alias-label-secondary)
}
.swarm-role{font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.swarm-tag{
  font-size:10px;font-weight:700;letter-spacing:.02em;padding:1.5px 8px;border-radius:999px;
  border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);
  background:var(--dsw-alias-bg-base);white-space:nowrap
}
.swarm-tag[data-type="TASK_ASSIGN"]{color:var(--fw-accent-text);border-color:color-mix(in srgb,var(--fw-blue) 45%,transparent)}
.swarm-tag[data-type="DIFF_SUMMARY"]{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--fw-aqua) 55%,transparent)}
.swarm-tag[data-type="REVIEW_PASS"]{color:var(--dsw-alias-state-success-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 48%,transparent)}
.swarm-tag[data-type="REVIEW_REJECT"]{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 48%,transparent)}
.swarm-tag[data-type="SYSTEM_ALERT"]{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 48%,transparent)}
.swarm-tag[data-type="USER_NOTE"]{color:var(--fw-accent-text);border-color:color-mix(in srgb,var(--fw-blush) 65%,transparent);background:color-mix(in srgb,var(--fw-blush) 10%,var(--dsw-alias-bg-base))}
.swarm-time{font-size:10.5px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;margin-left:auto}
.swarm-text{white-space:pre-wrap;word-break:break-word;font-size:12.5px;line-height:1.55}
.swarm-mention{
  display:inline-flex;align-items:center;color:var(--fw-accent-text);
  background:color-mix(in srgb,var(--fw-blue) 12%,transparent);
  border-radius:999px;padding:0 6px;font-weight:700
}
.swarm-mention[data-clickable="true"]{cursor:pointer}
.swarm-mention[data-clickable="true"]:hover{background:color-mix(in srgb,var(--fw-blue) 22%,transparent)}
.swarm-mention[data-clickable="true"]:focus-visible{outline:2px solid var(--fw-blue);outline-offset:1px}

/* Attachments */
.swarm-attach{margin-top:8px;border:1.5px solid var(--fw-border);border-radius:12px;background:var(--dsw-alias-bg-base);overflow:hidden}
.swarm-attach-head{display:flex;align-items:center;gap:8px;padding:6px 10px;font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.swarm-attach-head[data-expandable="true"]{cursor:pointer}
.swarm-attach-head[data-expandable="true"]:hover{background:color-mix(in srgb,var(--fw-blue) 6%,var(--dsw-alias-bg-base))}
.swarm-attach-head[data-expandable="true"]:focus-visible{outline:2px solid var(--fw-blue);outline-offset:-2px}
.swarm-add{color:var(--dsw-alias-state-success-primary);font-variant-numeric:tabular-nums;font-weight:700}
.swarm-del{color:var(--dsw-alias-state-error-primary);font-variant-numeric:tabular-nums;font-weight:700}
.swarm-attach-body{border-top:1px solid var(--dsw-alias-border-l1);padding:8px 10px;max-height:320px;overflow:auto;background:var(--dsw-alias-bg-layer-1)}
.swarm-difffile{margin-bottom:8px}
.swarm-diffpath{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary);margin-bottom:3px}
.swarm-diffline{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;white-space:pre-wrap;word-break:break-all;padding:0 5px;border-radius:4px}
.swarm-diffline[data-kind="add"]{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 14%,transparent);color:var(--dsw-alias-state-success-primary)}
.swarm-diffline[data-kind="del"]{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent);color:var(--dsw-alias-state-error-primary)}
.swarm-diffline[data-kind="hunk"]{color:var(--fw-accent-text)}
.swarm-logbox{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;white-space:pre-wrap;color:var(--dsw-alias-label-secondary)}

/* Broadcast dock */
.swarm-broadcast{
  display:flex;flex-direction:column;gap:6px;padding:9px 14px 11px;
  border-top:1.5px solid var(--fw-border);
  background:linear-gradient(180deg,var(--fw-surface-tint),var(--dsw-alias-bg-layer-1))
}
.swarm-quick-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.swarm-broadcast-row{display:flex;gap:8px;align-items:flex-end}
.swarm-input{
  flex:1;min-height:36px;max-height:110px;resize:vertical;
  border:1.5px solid var(--fw-border);border-radius:14px;
  background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);
  padding:7px 11px;font-size:12px;font-family:inherit;line-height:1.45;
  transition:border-color .15s ease,box-shadow .15s ease
}
.swarm-input:focus{outline:none;border-color:var(--fw-blue);box-shadow:0 0 0 3px color-mix(in srgb,var(--fw-blue) 16%,transparent)}

/* Members view (responsive chibi card grid) */
.swarm-members{display:flex;flex:1;min-width:0;min-height:0;overflow:hidden}
.swarm-member-list{
  flex:1;min-width:0;overflow-y:auto;overflow-x:hidden;padding:12px 14px 18px;
  display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));
  align-content:start;gap:11px
}
.swarm-members[data-has-detail="true"] .swarm-member-list{
  grid-template-columns:1fr
}
.swarm-card{
  border:1.5px solid var(--fw-border);border-radius:18px;
  background:var(--fw-card-bg);padding:12px 13px;
  display:flex;flex-direction:column;gap:9px;cursor:pointer;min-width:0;
  box-shadow:var(--fw-shadow);
  transition:transform .14s ease,border-color .15s ease,background .15s ease,box-shadow .15s ease
}
.swarm-card:hover{
  transform:translateY(-2px);border-color:var(--fw-border-strong);
  background:var(--fw-card-hover);
  box-shadow:0 6px 18px color-mix(in srgb,var(--fw-blue) 14%,transparent)
}
.swarm-card:focus-visible{outline:2px solid var(--fw-blue);outline-offset:2px}
.swarm-card[data-selected="true"]{
  border-color:var(--fw-blue);
  background:color-mix(in srgb,var(--fw-blue) 10%,var(--dsw-alias-bg-layer-1));
  box-shadow:0 0 0 2px color-mix(in srgb,var(--fw-blue) 22%,transparent)
}
.swarm-card[data-state="blocked"]{
  border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 55%,var(--dsw-alias-border-l1))
}
.swarm-card[data-state="paused_quota"]{
  border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 55%,var(--dsw-alias-border-l1))
}
.swarm-card-top{display:flex;align-items:center;gap:10px;min-width:0}
.swarm-card-id{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.swarm-card-name-row{display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap}
.swarm-card-meta{display:flex;gap:6px;flex-wrap:wrap;font-size:11px;color:var(--dsw-alias-label-secondary)}
.swarm-stat-chip{
  display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;
  background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);
  max-width:100%;min-width:0;overflow:hidden;white-space:nowrap
}
.swarm-stat-chip b{color:var(--dsw-alias-label-primary);font-weight:700;font-variant-numeric:tabular-nums;min-width:0;overflow:hidden;text-overflow:ellipsis}
.swarm-stat-chip[data-tone="danger"]{
  color:var(--dsw-alias-state-error-primary);
  border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 42%,transparent);
  background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--dsw-alias-bg-base))
}
.swarm-badge{
  display:inline-flex;align-items:center;gap:5px;font-size:10.5px;font-weight:700;
  padding:2px 9px;border-radius:999px;border:1.5px solid var(--dsw-alias-border-l1);
  color:var(--dsw-alias-label-secondary);white-space:nowrap;
  background:var(--dsw-alias-bg-base);flex:none
}
.swarm-badge[data-state="running"]{
  color:var(--dsw-alias-state-success-primary);
  border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 48%,transparent);
  background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 11%,var(--dsw-alias-bg-base))
}
.swarm-badge[data-state="running"] .swarm-state-dot{background:var(--dsw-alias-state-success-primary);animation:swarm-breathe 1.6s ease-in-out infinite}
.swarm-badge[data-state="sleeping"] .swarm-state-dot{background:var(--dsw-alias-state-idle-primary)}
.swarm-badge[data-state="blocked"]{
  color:var(--dsw-alias-state-warn-primary);
  border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,transparent);
  background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 11%,var(--dsw-alias-bg-base))
}
.swarm-badge[data-state="blocked"] .swarm-state-dot{background:var(--dsw-alias-state-warn-primary)}
.swarm-badge[data-state="paused_quota"]{
  color:var(--dsw-alias-state-error-primary);
  border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 50%,transparent);
  background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 11%,var(--dsw-alias-bg-base))
}
.swarm-badge[data-state="paused_quota"] .swarm-state-dot{background:var(--dsw-alias-state-error-primary)}
.swarm-badge[data-state="completed"]{
  color:var(--dsw-alias-state-success-primary);
  border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 40%,transparent)
}
.swarm-badge[data-state="completed"] .swarm-state-dot{background:var(--dsw-alias-state-success-primary)}
.swarm-state-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-idle-primary);flex:none}
.swarm-tool-pill{
  display:block;padding:4px 9px;border-radius:10px;
  font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;
  color:var(--fw-accent-text);
  background:color-mix(in srgb,var(--fw-blue) 9%,var(--dsw-alias-bg-base));
  border:1px solid color-mix(in srgb,var(--fw-blue) 26%,transparent);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%
}
.swarm-note-line{
  font-size:11.5px;color:var(--dsw-alias-label-secondary);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%
}

/* Member detail drawer */
.swarm-detail{
  width:clamp(280px,44%,350px);flex:none;border-left:1.5px solid var(--fw-border);
  overflow-y:auto;padding:14px;background:var(--fw-surface-tint);
  display:flex;flex-direction:column;gap:11px
}
.swarm-detail-hero{
  display:flex;align-items:center;gap:11px;padding:10px 11px;border-radius:16px;
  background:var(--dsw-alias-bg-base);border:1.5px solid var(--fw-border);box-shadow:var(--fw-shadow)
}
.swarm-detail-title-col{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.swarm-detail-title{font-weight:700;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.swarm-kv-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.swarm-kv-card{
  padding:7px 9px;border-radius:12px;background:var(--dsw-alias-bg-base);
  border:1px solid var(--fw-border);display:flex;flex-direction:column;gap:2px;min-width:0
}
.swarm-kv-card span{font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.swarm-kv-card b{
  font-size:12px;font-weight:700;color:var(--dsw-alias-label-primary);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums
}
.swarm-kv-card[data-wide="true"]{grid-column:1/-1}
.swarm-task-box{
  padding:8px 10px;border-radius:12px;background:var(--dsw-alias-bg-base);
  border:1px solid var(--fw-border);font-size:12px;white-space:pre-wrap;word-break:break-word
}
.swarm-section{font-size:11px;font-weight:700;letter-spacing:.04em;color:var(--fw-accent-text);margin-top:2px}
.swarm-activity{
  border-radius:12px;background:var(--dsw-alias-bg-base);border:1px solid var(--fw-border);
  padding:8px 10px;display:flex;flex-direction:column;gap:6px;max-height:240px;overflow:auto
}
.swarm-activity-row{font-size:11px;color:var(--dsw-alias-label-secondary);display:flex;gap:6px;align-items:baseline}
.swarm-activity-row span:last-child{color:var(--dsw-alias-label-primary);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

/* Graph view (Chibi Whale Aquarium) */
.swarm-graph-wrap{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.swarm-graph{
  flex:1;min-height:220px;position:relative;overflow:hidden;
  background:
    radial-gradient(ellipse at 50% 18%,color-mix(in srgb,var(--fw-aqua) 13%,transparent),transparent 62%),
    linear-gradient(180deg,color-mix(in srgb,var(--fw-blue) 6%,var(--dsw-alias-bg-base)),color-mix(in srgb,var(--fw-blue) 12%,var(--dsw-alias-bg-base)))
}
.swarm-graph svg{display:block;width:100%;height:100%}
.swarm-graph g[role="button"]:focus-visible{outline:2px solid var(--fw-blue);outline-offset:4px}
.swarm-graph-empty-pill{
  position:absolute;top:12px;left:50%;transform:translateX(-50%);
  padding:4px 12px;border-radius:999px;font-size:11px;font-weight:600;
  color:var(--fw-accent-text);
  background:color-mix(in srgb,var(--dsw-alias-bg-base) 88%,transparent);
  border:1.5px solid var(--fw-border);backdrop-filter:blur(6px);white-space:nowrap;
  pointer-events:none
}
.swarm-legend{
  display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:6px 14px;
  font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary);
  background:var(--dsw-alias-bg-layer-1);border-top:1px solid var(--fw-border)
}
.swarm-legend i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;vertical-align:middle}
.swarm-scrubber{
  display:flex;align-items:center;gap:10px;padding:8px 14px;
  border-top:1.5px solid var(--fw-border);background:var(--fw-surface-tint)
}
.swarm-scrubber input[type="range"]{flex:1;accent-color:var(--fw-blue)}
.swarm-scrub-label{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}

/* Empty states & notices */
.swarm-empty{
  flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;
  gap:10px;padding:28px 20px;text-align:center;color:var(--dsw-alias-label-secondary);
  background:
    radial-gradient(circle at 50% 38%,color-mix(in srgb,var(--fw-blue) 9%,transparent),transparent 58%),
    var(--dsw-alias-bg-base)
}
.swarm-empty-mascot{animation:swarm-bob 3.2s ease-in-out infinite}
.swarm-empty h3{margin:0;font-size:15px;color:var(--dsw-alias-label-primary);font-weight:700}
.swarm-empty p{margin:0;font-size:12.5px;max-width:390px;line-height:1.6}
.swarm-empty-pill{
  display:inline-flex;align-items:center;gap:6px;padding:5px 13px;border-radius:999px;
  font-size:11.5px;font-weight:600;color:var(--fw-accent-text);
  background:color-mix(in srgb,var(--fw-blue) 10%,var(--dsw-alias-bg-base));
  border:1.5px solid var(--fw-border)
}
.swarm-board-empty{
  display:flex;flex-direction:column;align-items:center;justify-content:center;
  gap:8px;padding:34px 16px;text-align:center;color:var(--dsw-alias-label-secondary)
}
.swarm-error{
  margin:8px 14px 0;padding:7px 11px;border-radius:12px;
  border:1.5px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 48%,var(--dsw-alias-border-l1));
  color:var(--dsw-alias-state-error-primary);font-size:11.5px;font-weight:600;
  background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--dsw-alias-bg-base))
}
.swarm-notice{
  margin:8px 14px 0;padding:7px 11px;border-radius:12px;
  border:1.5px solid color-mix(in srgb,var(--fw-blue) 45%,var(--dsw-alias-border-l1));
  color:var(--fw-accent-text);font-size:11.5px;font-weight:600;
  background:color-mix(in srgb,var(--fw-blue) 8%,var(--dsw-alias-bg-base))
}
.swarm-hint{font-size:11px;color:var(--dsw-alias-label-secondary)}

/* Composer toggle button (outside .swarm-root) */
.swarm-toggle-btn{
  appearance:none;border:1px solid var(--dsw-alias-border-l1);
  background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);
  border-radius:999px;padding:3px 10px 3px 7px;font-size:11.5px;font-weight:600;cursor:pointer;
  display:inline-flex;align-items:center;gap:5px;white-space:nowrap;font-family:inherit;
  transition:border-color .15s ease,background .15s ease,transform .12s ease
}
.swarm-toggle-btn:hover{border-color:#4B74DC;background:color-mix(in srgb,#4B74DC 10%,var(--dsw-alias-bg-layer-2))}
.swarm-toggle-btn:focus-visible{outline:2px solid #4B74DC;outline-offset:1px}
.swarm-toggle-btn[data-active="true"]{
  border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);
  background:color-mix(in srgb,#4B74DC 12%,var(--dsw-alias-bg-base))
}
.swarm-toggle-btn[data-running="true"] svg{animation:swarm-wiggle 2.2s ease-in-out infinite}

@container (max-width: 660px){
  .swarm-members{flex-direction:column}
  .swarm-detail{width:100%;max-height:52%;border-left:none;border-top:1.5px solid var(--fw-border)}
  .swarm-member-list{grid-template-columns:1fr}
}
`

    /* --------------------------------------------------------------- helpers */

    function formatDuration(ms) {
      const total = Math.max(0, Math.floor(ms / 1000))
      const hours = Math.floor(total / 3600)
      const minutes = Math.floor((total % 3600) / 60)
      const seconds = total % 60
      const mm = String(minutes).padStart(2, '0')
      const ss = String(seconds).padStart(2, '0')
      return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`
    }

    function formatTokens(value) {
      const number = Number(value) || 0
      if (number >= 1_000_000) return `${(number / 1_000_000).toFixed(2)}M`
      if (number >= 1_000) return `${(number / 1_000).toFixed(1)}k`
      return String(Math.round(number))
    }

    function formatClock(iso) {
      if (!iso) return ''
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return ''
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(
        date.getSeconds(),
      ).padStart(2, '0')}`
    }

    function isMentionToken(token) {
      const lowered = token.toLowerCase()
      return (
        lowered === 'all' ||
        lowered === 'everyone' ||
        lowered === '全体' ||
        lowered === 'verifier' ||
        lowered === 'verifiers' ||
        lowered === 'worker' ||
        lowered === 'workers'
      )
    }

    function renderTextWithMentions(text, memberNames, onMention) {
      const parts = String(text ?? '').split(/(@[A-Za-z0-9_\-\u4e00-\u9fa5]+)/g)
      return parts.map((part, index) => {
        if (part.startsWith('@') && part.length > 1) {
          const token = part.slice(1)
          const lowered = token.toLowerCase()
          const isMember = memberNames.includes(lowered)
          if (isMember) {
            return h(
              'span',
              {
                key: `m${index}`,
                className: 'swarm-mention',
                'data-clickable': 'true',
                role: 'button',
                tabIndex: 0,
                title: token,
                onClick: () => onMention?.(lowered),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onMention?.(lowered)
                  }
                },
              },
              part,
            )
          }
          if (isMentionToken(token)) {
            return h('span', { key: `g${index}`, className: 'swarm-mention' }, part)
          }
        }
        return h('span', { key: `t${index}` }, part)
      })
    }

    function diffLines(patch) {
      const lines = String(patch ?? '').split(/\r?\n/)
      const rows = []
      for (const line of lines) {
        if (line.length === 0) continue
        let kind = 'ctx'
        if (line.startsWith('@@') || line.startsWith('diff ') || line.startsWith('---') || line.startsWith('+++')) kind = 'hunk'
        else if (line.startsWith('+')) kind = 'add'
        else if (line.startsWith('-')) kind = 'del'
        rows.push({ kind, text: line })
        if (rows.length >= 200) break
      }
      return rows
    }

    /* -------------------------------------------------- Q-style whale SVGs */

    function renderChibiEyes(state, lx, rx, cy, sweatOffsetX = 7.5) {
      if (state === 'sleeping') {
        return h(
          'g',
          null,
          h('path', { d: `M ${lx - 3.6} ${cy} Q ${lx} ${cy + 3.2} ${lx + 3.6} ${cy}`, fill: 'none', stroke: INK, strokeWidth: 2.3, strokeLinecap: 'round' }),
          h('path', { d: `M ${rx - 3.6} ${cy} Q ${rx} ${cy + 3.2} ${rx + 3.6} ${cy}`, fill: 'none', stroke: INK, strokeWidth: 2.3, strokeLinecap: 'round' }),
        )
      }
      if (state === 'blocked') {
        return h(
          'g',
          null,
          h('path', { d: `M ${lx - 3} ${cy - 2.6} L ${lx + 2.4} ${cy} L ${lx - 3} ${cy + 2.6}`, fill: 'none', stroke: INK, strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' }),
          h('path', { d: `M ${rx + 3} ${cy - 2.6} L ${rx - 2.4} ${cy} L ${rx + 3} ${cy + 2.6}`, fill: 'none', stroke: INK, strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' }),
          h('path', { d: `M ${rx + sweatOffsetX} ${cy - 10} Q ${rx + sweatOffsetX + 2.8} ${cy - 5.2} ${rx + sweatOffsetX} ${cy - 3.4} Q ${rx + sweatOffsetX - 2.8} ${cy - 5.2} ${rx + sweatOffsetX} ${cy - 10} Z`, fill: '#58D1FF', stroke: INK, strokeWidth: 1.4 }),
        )
      }
      if (state === 'paused_quota') {
        return h(
          'g',
          null,
          h('path', { d: `M ${lx - 2.6} ${cy - 2.6} L ${lx + 2.6} ${cy + 2.6} M ${lx + 2.6} ${cy - 2.6} L ${lx - 2.6} ${cy + 2.6}`, stroke: INK, strokeWidth: 2.1, strokeLinecap: 'round' }),
          h('path', { d: `M ${rx - 2.6} ${cy - 2.6} L ${rx + 2.6} ${cy + 2.6} M ${rx + 2.6} ${cy - 2.6} L ${rx - 2.6} ${cy + 2.6}`, stroke: INK, strokeWidth: 2.1, strokeLinecap: 'round' }),
        )
      }
      if (state === 'completed') {
        return h(
          'g',
          null,
          h('path', { d: `M ${lx - 3.6} ${cy + 1} Q ${lx} ${cy - 3.8} ${lx + 3.6} ${cy + 1}`, fill: 'none', stroke: INK, strokeWidth: 2.3, strokeLinecap: 'round' }),
          h('path', { d: `M ${rx - 3.6} ${cy + 1} Q ${rx} ${cy - 3.8} ${rx + 3.6} ${cy + 1}`, fill: 'none', stroke: INK, strokeWidth: 2.3, strokeLinecap: 'round' }),
        )
      }
      // Big watery glossy Q-style eyes (inspired by the Fat Whale maid mascot)
      return h(
        'g',
        null,
        h('ellipse', { cx: lx, cy, rx: 3.7, ry: 4.3, fill: INK }),
        h('ellipse', { cx: lx, cy: cy + 1.3, rx: 2.5, ry: 2.1, fill: '#6FA6FF' }),
        h('circle', { cx: lx - 1.2, cy: cy - 1.5, r: 1.45, fill: '#FFFFFF' }),
        h('circle', { cx: lx + 1.2, cy: cy + 1.5, r: 0.7, fill: '#FFFFFF' }),
        h('ellipse', { cx: rx, cy, rx: 3.7, ry: 4.3, fill: INK }),
        h('ellipse', { cx: rx, cy: cy + 1.3, rx: 2.5, ry: 2.1, fill: '#6FA6FF' }),
        h('circle', { cx: rx - 1.2, cy: cy - 1.5, r: 1.45, fill: '#FFFFFF' }),
        h('circle', { cx: rx + 1.2, cy: cy + 1.5, r: 0.7, fill: '#FFFFFF' }),
      )
    }

    function renderWhaleGlyph({ name, role, state }) {
      // 1. Coordinator: Chibi Fat-Whale Maid Girl (ahoge + frilly lace + fin ears + navy gem bow)
      if (role === 'coordinator') {
        return h(
          'g',
          null,
          h('circle', { cx: 32, cy: 32, r: 29, fill: '#E8F1FF', stroke: '#9BBDF8', strokeWidth: 2 }),
          // Cute whale-fin ears
          h('path', { d: 'M 14 35 Q 4 36 5 41 Q 10 43 16 40 Z', fill: '#3A5EC0', stroke: INK, strokeWidth: 2, strokeLinejoin: 'round' }),
          h('path', { d: 'M 13 37 Q 8 38 8 40 Q 11 41 14 39 Z', fill: '#D7E8FF' }),
          h('path', { d: 'M 50 35 Q 60 36 59 41 Q 54 43 48 40 Z', fill: '#3A5EC0', stroke: INK, strokeWidth: 2, strokeLinejoin: 'round' }),
          h('path', { d: 'M 51 37 Q 56 38 56 40 Q 53 41 50 39 Z', fill: '#D7E8FF' }),
          // Back hair silhouette
          h('path', { d: 'M 14 34 C 12 20 20 13 32 13 C 44 13 52 20 50 34 L 51 47 C 46 53 18 53 13 47 Z', fill: '#3F66CB', stroke: INK, strokeWidth: 2.2, strokeLinejoin: 'round' }),
          // Frilly white maid headdress + ahoge
          h('path', { d: 'M 31 12 Q 35 4 42 7 Q 37 8 34 13 Z', fill: '#4B74DC', stroke: INK, strokeWidth: 1.9, strokeLinejoin: 'round' }),
          h('path', { d: 'M 15 22 Q 16 14 22 15 Q 25 10 32 12 Q 39 10 42 15 Q 48 14 49 22 Q 41 18 32 18 Q 23 18 15 22 Z', fill: '#FFFFFF', stroke: INK, strokeWidth: 1.9, strokeLinejoin: 'round' }),
          // Tiny aqua hair ribbon on right
          h('path', { d: 'M 47 22 L 52 19 L 51 25 Z M 47 22 L 53 26 L 48 27 Z', fill: '#58C7E8', stroke: INK, strokeWidth: 1.4, strokeLinejoin: 'round' }),
          // Round chubby face
          h('ellipse', { cx: 32, cy: 36, rx: 14.5, ry: 12.2, fill: '#FFF5EE', stroke: INK, strokeWidth: 2.1 }),
          // Front bangs + sky highlights
          h('path', { d: 'M 16 32 C 16 20 23 16 32 16 C 41 16 48 20 48 32 Q 43 27 39 30 Q 35 25 32 29 Q 28 24 23 30 Q 19 27 16 32 Z', fill: '#4E77DF', stroke: INK, strokeWidth: 2, strokeLinejoin: 'round' }),
          h('path', { d: 'M 22 22 Q 26 19 30 21', fill: 'none', stroke: '#9DC5FF', strokeWidth: 2.4, strokeLinecap: 'round' }),
          h('path', { d: 'M 35 20 Q 39 19 42 22', fill: 'none', stroke: '#9DC5FF', strokeWidth: 2.2, strokeLinecap: 'round' }),
          // Rosy blush
          h('ellipse', { cx: 21.5, cy: 40.5, rx: 3.3, ry: 1.9, fill: '#FF9EB5', opacity: 0.78 }),
          h('ellipse', { cx: 42.5, cy: 40.5, rx: 3.3, ry: 1.9, fill: '#FF9EB5', opacity: 0.78 }),
          // Eyes
          renderChibiEyes(state, 26, 38, 36.2),
          state !== 'blocked' && state !== 'paused_quota'
            ? h('path', { d: 'M 30.2 41.6 Q 32 43.3 33.8 41.6', fill: 'none', stroke: INK, strokeWidth: 1.7, strokeLinecap: 'round' })
            : null,
          // Navy maid bow + cyan diamond gem
          h('path', { d: 'M 32 51 L 23 47 L 24 55 Z M 32 51 L 41 47 L 40 55 Z', fill: '#2A3663', stroke: INK, strokeWidth: 1.8, strokeLinejoin: 'round' }),
          h('polygon', { points: '32,48 35,51 32,54 29,51', fill: '#58D1FF', stroke: INK, strokeWidth: 1.4 }),
          state === 'sleeping'
            ? h('text', { x: 41, y: 18, fontSize: 9.5, fontWeight: 800, fill: '#3558B8', stroke: '#FFFFFF', strokeWidth: 2.2, paintOrder: 'stroke' }, 'zZ')
            : null,
        )
      }

      // 2. Verifier: Chibi Inspector Whale with round glasses & mint sparkle
      if (role === 'verifier') {
        return h(
          'g',
          null,
          h('circle', { cx: 32, cy: 32, r: 29, fill: '#EAF3FF', stroke: '#90B8F8', strokeWidth: 2 }),
          // Tail fin
          h('path', { d: 'M 47 36 Q 55 31 57 25 Q 52 27 48 31 Q 54 35 57 40 Q 52 40 47 38 Z', fill: '#4E6DD8', stroke: INK, strokeWidth: 2, strokeLinejoin: 'round' }),
          // Plump whale body
          h('path', { d: 'M 11 36 C 11 21 20 15 31 15 C 43 15 50 22 50 34 C 50 45 42 50 30 50 C 19 50 11 45 11 36 Z', fill: '#5B7EE6', stroke: INK, strokeWidth: 2.2 }),
          h('path', { d: 'M 14 41 Q 29 36 45 41 Q 41 49 30 49 Q 19 49 14 41 Z', fill: '#F5FAFF' }),
          // Forehead highlight + tiny check-star clip
          h('ellipse', { cx: 23, cy: 22, rx: 4.5, ry: 2, fill: '#A8C8FF', opacity: 0.8 }),
          h('polygon', { points: '38,11 40,15 44,16 41,19 42,23 38,21 34,23 35,19 32,16 36,15', fill: '#4CE0B3', stroke: INK, strokeWidth: 1.5, strokeLinejoin: 'round' }),
          // Blush + eyes
          h('ellipse', { cx: 18.5, cy: 38.5, rx: 3, ry: 1.7, fill: '#FF9EB5', opacity: 0.78 }),
          h('ellipse', { cx: 40.5, cy: 38.5, rx: 3, ry: 1.7, fill: '#FF9EB5', opacity: 0.78 }),
          renderChibiEyes(state, 24, 35.5, 34, 9.2),
          state !== 'blocked' && state !== 'paused_quota'
            ? h('path', { d: 'M 28.2 39.2 Q 29.8 41 31.4 39.2', fill: 'none', stroke: INK, strokeWidth: 1.7, strokeLinecap: 'round' })
            : null,
          // Cute round inspector glasses
          h('circle', { cx: 24, cy: 34, r: 5.5, fill: '#FFFFFF', fillOpacity: 0.2, stroke: INK, strokeWidth: 1.8 }),
          h('circle', { cx: 35.5, cy: 34, r: 5.5, fill: '#FFFFFF', fillOpacity: 0.2, stroke: INK, strokeWidth: 1.8 }),
          h('path', { d: 'M 29.5 34 L 30 34', stroke: INK, strokeWidth: 1.9, strokeLinecap: 'round' }),
          state === 'sleeping'
            ? h('text', { x: 41, y: 18, fontSize: 9.5, fontWeight: 800, fill: '#3558B8', stroke: '#FFFFFF', strokeWidth: 2.2, paintOrder: 'stroke' }, 'zZ')
            : null,
        )
      }

      // 3. Monitor: Warm Honey Watchfish with bobble lantern antenna
      if (role === 'monitor') {
        return h(
          'g',
          null,
          h('circle', { cx: 32, cy: 32, r: 29, fill: '#FFF6E0', stroke: '#F5CB78', strokeWidth: 2 }),
          // Antenna + warm glowing orb
          h('path', { d: 'M 30 19 Q 32 9 40 10', fill: 'none', stroke: INK, strokeWidth: 2.1, strokeLinecap: 'round' }),
          h('circle', { cx: 42, cy: 11, r: 4.2, fill: '#FFE57F', stroke: INK, strokeWidth: 1.8 }),
          // Tail
          h('path', { d: 'M 47 37 Q 55 32 56 27 Q 51 29 48 33 Q 53 37 56 41 Q 51 41 47 39 Z', fill: '#F3B445', stroke: INK, strokeWidth: 2, strokeLinejoin: 'round' }),
          // Chubby golden fish body
          h('path', { d: 'M 12 37 C 12 24 20 18 31 18 C 42 18 49 25 49 36 C 49 46 41 51 30 51 C 19 51 12 46 12 37 Z', fill: '#F7C65E', stroke: INK, strokeWidth: 2.2 }),
          h('path', { d: 'M 15 42 Q 29 38 44 42 Q 40 50 30 50 Q 20 50 15 42 Z', fill: '#FFF9EC' }),
          h('ellipse', { cx: 19, cy: 40, rx: 2.8, ry: 1.6, fill: '#FF9EB5', opacity: 0.72 }),
          h('ellipse', { cx: 39.5, cy: 40, rx: 2.8, ry: 1.6, fill: '#FF9EB5', opacity: 0.72 }),
          renderChibiEyes('running', 24.5, 35, 35.5),
          h('path', { d: 'M 28.2 40.2 Q 29.8 42 31.4 40.2', fill: 'none', stroke: INK, strokeWidth: 1.8, strokeLinecap: 'round' }),
        )
      }

      // 4. User: Warm Peach-Pink Feeder Badge
      if (role === 'user') {
        return h(
          'g',
          null,
          h('circle', { cx: 32, cy: 32, r: 29, fill: '#FFF0F4', stroke: '#F9B2C4', strokeWidth: 2 }),
          h('path', { d: 'M 46 35 Q 54 29 55 24 Q 50 27 47 31 Q 52 35 55 40 Q 50 40 46 37 Z', fill: '#FF8AA7', stroke: INK, strokeWidth: 2, strokeLinejoin: 'round' }),
          h('path', { d: 'M 12 36 C 12 23 20 17 31 17 C 42 17 48 24 48 35 C 48 45 41 50 30 50 C 19 50 12 45 12 36 Z', fill: '#FF9EB5', stroke: INK, strokeWidth: 2.2 }),
          h('path', { d: 'M 15 41 Q 29 37 44 41 Q 40 49 30 49 Q 20 49 15 41 Z', fill: '#FFF8FA' }),
          renderChibiEyes('completed', 24, 35, 34),
          h('path', { d: 'M 28 38.5 Q 29.8 40.8 31.6 38.5', fill: 'none', stroke: INK, strokeWidth: 1.9, strokeLinecap: 'round' }),
        )
      }

      // 5. Worker: Chubby Pastel Fat Whale with spout bubbles & expressive face
      const p = workerPalette(name)
      return h(
        'g',
        null,
        h('circle', { cx: 32, cy: 32, r: 29, fill: p.bg, stroke: p.accent, strokeWidth: 2 }),
        // Water spout / bubbles when working, zZz when sleeping
        state === 'running'
          ? h(
              'g',
              null,
              h('path', { d: 'M 30 16 Q 27 9 22 10 M 30 16 Q 33 9 38 10', fill: 'none', stroke: '#58C7F0', strokeWidth: 2, strokeLinecap: 'round' }),
              h('circle', { cx: 20, cy: 9, r: 2, fill: '#96E4FF' }),
              h('circle', { cx: 40, cy: 9, r: 1.7, fill: '#96E4FF' }),
            )
          : state === 'sleeping'
            ? h('text', { x: 40, y: 18, fontSize: 9.5, fontWeight: 800, fill: p.shade, stroke: '#FFFFFF', strokeWidth: 2.2, paintOrder: 'stroke' }, 'zZ')
            : state === 'completed'
              ? h('path', { d: 'M 47 10 L 48.5 13.5 L 52 15 L 48.5 16.5 L 47 20 L 45.5 16.5 L 42 15 L 45.5 13.5 Z', fill: '#FFD25A', stroke: INK, strokeWidth: 1.2 })
              : null,
        // Tail fin
        h('path', { d: 'M 47 36 Q 55 30 57 24 Q 52 27 48 31 Q 54 35 57 40 Q 52 40 47 38 Z', fill: p.shade, stroke: INK, strokeWidth: 2, strokeLinejoin: 'round' }),
        // Plump whale body
        h('path', { d: 'M 11 36 C 11 21 20 16 31 16 C 43 16 49 23 49 35 C 49 45 41 50 30 50 C 19 50 11 45 11 36 Z', fill: p.body, stroke: INK, strokeWidth: 2.2 }),
        // Belly
        h('path', { d: 'M 14 41 Q 29 36 45 41 Q 41 49 30 49 Q 19 49 14 41 Z', fill: p.belly }),
        // Cute side flipper
        h('path', { d: 'M 15 39 Q 8 42 11 46 Q 15 46 19 43 Z', fill: p.shade, stroke: INK, strokeWidth: 1.8, strokeLinejoin: 'round' }),
        // Forehead shine
        h('ellipse', { cx: 23, cy: 23, rx: 4.5, ry: 2, fill: '#FFFFFF', opacity: 0.5 }),
        // Blush
        h('ellipse', { cx: 18, cy: 38.5, rx: 3, ry: 1.7, fill: '#FF9EB5', opacity: 0.78 }),
        h('ellipse', { cx: 39.5, cy: 38.5, rx: 3, ry: 1.7, fill: '#FF9EB5', opacity: 0.78 }),
        // Dynamic expression
        renderChibiEyes(state, 23.5, 34.5, 34.2),
        state !== 'blocked' && state !== 'paused_quota'
          ? h('path', { d: 'M 27.4 39 Q 29 41 30.6 39', fill: 'none', stroke: INK, strokeWidth: 1.8, strokeLinecap: 'round' })
          : null,
      )
    }

    function Avatar({ name, role, state = 'running', size = 32 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 64 64',
          role: 'img',
          'aria-label': `@${name ?? role ?? 'whale'}`,
          style: { flex: 'none', display: 'block', overflow: 'visible' },
        },
        renderWhaleGlyph({ name, role, state }),
      )
    }

    function MiniWhaleIcon({ size = 16 }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, style: { flex: 'none', display: 'block' } },
        h('path', { d: 'M 11 6 Q 10 3 7.5 3.5 M 11 6 Q 12.5 3 15 3.5', fill: 'none', stroke: '#58C7F0', strokeWidth: 1.7, strokeLinecap: 'round' }),
        h('path', { d: 'M 18 14 Q 21.5 11.5 22 9 Q 20 10.5 18.5 12 Q 21 13.5 22 16 Q 19.5 16 18 15 Z', fill: '#3B62C4', stroke: INK, strokeWidth: 1.4, strokeLinejoin: 'round' }),
        h('path', { d: 'M 3 14 C 3 8.5 6.8 6.5 11.5 6.5 C 16.2 6.5 19 9.5 19 14 C 19 18 16 20 11 20 C 6.2 20 3 18 3 14 Z', fill: '#5482EA', stroke: INK, strokeWidth: 1.6 }),
        h('path', { d: 'M 4.5 16.5 Q 11 14.5 17.5 16.5 Q 15.8 19.5 11 19.5 Q 6.2 19.5 4.5 16.5 Z', fill: '#FFFFFF' }),
        h('circle', { cx: 8.5, cy: 13.3, r: 1.4, fill: INK }),
        h('circle', { cx: 8.1, cy: 12.8, r: 0.5, fill: '#FFFFFF' }),
        h('circle', { cx: 13.5, cy: 13.3, r: 1.4, fill: INK }),
        h('circle', { cx: 13.1, cy: 12.8, r: 0.5, fill: '#FFFFFF' }),
        h('ellipse', { cx: 6.2, cy: 15, rx: 1.2, ry: 0.7, fill: '#FF9EB5' }),
      )
    }

    function ChibiWhaleMascot({ size = 148, sleeping = false }) {
      return h(
        'svg',
        {
          width: size,
          height: Math.round(size * 0.78),
          viewBox: '0 0 200 156',
          className: 'swarm-empty-mascot',
          role: 'img',
          'aria-label': 'Chibi Whale Mascot',
        },
        // Soft water-cushion shadow & wave pillow
        h('ellipse', { cx: 100, cy: 138, rx: 68, ry: 12, fill: '#5A8AF2', opacity: 0.14 }),
        h('path', { d: 'M 28 128 Q 52 114 78 122 Q 100 110 124 122 Q 150 114 172 128 Q 150 140 100 140 Q 50 140 28 128 Z', fill: '#D9EBFF', stroke: '#8AB8FF', strokeWidth: 2 }),
        // Floating translucent bubbles
        h('circle', { cx: 36, cy: 52, r: 7, fill: '#BEE6FF', fillOpacity: 0.55, stroke: '#6CA8FF', strokeWidth: 1.6 }),
        h('circle', { cx: 34, cy: 50, r: 2, fill: '#FFFFFF' }),
        h('circle', { cx: 162, cy: 38, r: 9, fill: '#BEE6FF', fillOpacity: 0.5, stroke: '#6CA8FF', strokeWidth: 1.6 }),
        h('circle', { cx: 159, cy: 35, r: 2.5, fill: '#FFFFFF' }),
        h('circle', { cx: 174, cy: 62, r: 5, fill: '#FFE2EC', fillOpacity: 0.7, stroke: '#FF9EB5', strokeWidth: 1.4 }),
        // Whale-fin ears
        h('path', { d: 'M 56 80 Q 32 82 35 94 Q 47 98 61 91 Z', fill: '#3A5EC0', stroke: INK, strokeWidth: 3, strokeLinejoin: 'round' }),
        h('path', { d: 'M 54 84 Q 42 86 43 91 Q 49 93 56 89 Z', fill: '#D7E8FF' }),
        h('path', { d: 'M 144 80 Q 168 82 165 94 Q 153 98 139 91 Z', fill: '#3A5EC0', stroke: INK, strokeWidth: 3, strokeLinejoin: 'round' }),
        h('path', { d: 'M 146 84 Q 158 86 157 91 Q 151 93 144 89 Z', fill: '#D7E8FF' }),
        // Back hair
        h('path', { d: 'M 56 76 C 52 44 72 28 100 28 C 128 28 148 44 144 76 L 146 112 C 134 126 66 126 54 112 Z', fill: '#3F66CB', stroke: INK, strokeWidth: 3.2, strokeLinejoin: 'round' }),
        // Bouncy ahoge
        h('path', { d: 'M 98 28 Q 108 10 124 16 Q 112 18 105 30 Z', fill: '#4B74DC', stroke: INK, strokeWidth: 2.8, strokeLinejoin: 'round' }),
        // Scalloped white maid lace headdress
        h('path', { d: 'M 58 51 Q 61 32 76 35 Q 84 22 100 27 Q 116 22 124 35 Q 139 32 142 51 Q 123 41 100 41 Q 77 41 58 51 Z', fill: '#FFFFFF', stroke: INK, strokeWidth: 2.8, strokeLinejoin: 'round' }),
        // Cyan bow on right side
        h('path', { d: 'M 138 51 L 151 44 L 148 58 Z M 138 51 L 152 60 L 141 64 Z', fill: '#58C7E8', stroke: INK, strokeWidth: 2.2, strokeLinejoin: 'round' }),
        // Chubby face
        h('ellipse', { cx: 100, cy: 84, rx: 36, ry: 29, fill: '#FFF5EE', stroke: INK, strokeWidth: 3 }),
        // Bangs + glossy blue highlights
        h('path', { d: 'M 61 74 C 61 46 78 36 100 36 C 122 36 139 46 139 74 Q 126 62 117 70 Q 108 58 100 68 Q 91 56 80 70 Q 71 62 61 74 Z', fill: '#4E77DF', stroke: INK, strokeWidth: 3, strokeLinejoin: 'round' }),
        h('path', { d: 'M 75 51 Q 85 45 94 49', fill: 'none', stroke: '#9DC5FF', strokeWidth: 4.5, strokeLinecap: 'round' }),
        h('path', { d: 'M 108 48 Q 118 46 125 52', fill: 'none', stroke: '#9DC5FF', strokeWidth: 4, strokeLinecap: 'round' }),
        // Rosy blush cheeks + cute // marks
        h('ellipse', { cx: 74, cy: 95, rx: 8.5, ry: 4.8, fill: '#FF9EB5', opacity: 0.78 }),
        h('ellipse', { cx: 126, cy: 95, rx: 8.5, ry: 4.8, fill: '#FF9EB5', opacity: 0.78 }),
        h('path', { d: 'M 71 96 L 73 93 M 75 96 L 77 93 M 123 96 L 125 93 M 127 96 L 129 93', stroke: '#F07594', strokeWidth: 1.6, strokeLinecap: 'round' }),
        // Eyes
        sleeping
          ? h(
              'g',
              null,
              h('path', { d: 'M 77 84 Q 85 91 93 84', fill: 'none', stroke: INK, strokeWidth: 3.6, strokeLinecap: 'round' }),
              h('path', { d: 'M 107 84 Q 115 91 123 84', fill: 'none', stroke: INK, strokeWidth: 3.6, strokeLinecap: 'round' }),
              h('text', { x: 146, y: 24, fontSize: 15, fontWeight: 800, fill: '#3558B8', stroke: '#FFFFFF', strokeWidth: 3, paintOrder: 'stroke' }, 'zZz'),
            )
          : h(
              'g',
              null,
              h('ellipse', { cx: 85, cy: 84, rx: 9.2, ry: 10.6, fill: INK }),
              h('ellipse', { cx: 85, cy: 87.5, rx: 6.4, ry: 5.2, fill: '#6FA6FF' }),
              h('circle', { cx: 81.5, cy: 80, r: 3.4, fill: '#FFFFFF' }),
              h('circle', { cx: 88, cy: 88, r: 1.6, fill: '#FFFFFF' }),
              h('ellipse', { cx: 115, cy: 84, rx: 9.2, ry: 10.6, fill: INK }),
              h('ellipse', { cx: 115, cy: 87.5, rx: 6.4, ry: 5.2, fill: '#6FA6FF' }),
              h('circle', { cx: 111.5, cy: 80, r: 3.4, fill: '#FFFFFF' }),
              h('circle', { cx: 118, cy: 88, r: 1.6, fill: '#FFFFFF' }),
              // Cute sleepy eyebrows like Image 2
              h('path', { d: 'M 75 73 L 93 74', stroke: INK, strokeWidth: 3.2, strokeLinecap: 'round' }),
              h('path', { d: 'M 107 74 L 125 73', stroke: INK, strokeWidth: 3.2, strokeLinecap: 'round' }),
            ),
        // Cute tiny smile
        h('path', { d: 'M 95.5 96.5 Q 100 100.5 104.5 96.5', fill: 'none', stroke: INK, strokeWidth: 2.3, strokeLinecap: 'round' }),
        // White collar + navy bow + sparkling cyan diamond gem
        h('path', { d: 'M 78 112 Q 100 120 122 112 L 128 127 Q 100 132 72 127 Z', fill: '#FFFFFF', stroke: INK, strokeWidth: 2.6, strokeLinejoin: 'round' }),
        h('path', { d: 'M 100 120 L 80 111 L 82 129 Z M 100 120 L 120 111 L 118 129 Z', fill: '#2A3663', stroke: INK, strokeWidth: 2.6, strokeLinejoin: 'round' }),
        h('polygon', { points: '100,113 107,120 100,127 93,120', fill: '#58D1FF', stroke: INK, strokeWidth: 2.2 }),
      )
    }

    /* ----------------------------------------------------------------- atoms */

    function StateBadge({ state, t }) {
      return h(
        'span',
        { className: 'swarm-badge', 'data-state': state },
        h('i', { className: 'swarm-state-dot' }),
        t(`state.${state}`),
      )
    }

    function FileChips({ files, readOnly, role, t, max = 6 }) {
      const all = [
        ...(files ?? []).map((path) => ({ path, ro: false })),
        ...(readOnly ?? []).map((path) => ({ path, ro: true })),
      ]
      if (all.length === 0) {
        if (role === 'coordinator') return h('span', { className: 'swarm-scope-tag' }, t('scopeCoordinator'))
        if (role === 'monitor') return h('span', { className: 'swarm-scope-tag' }, t('scopeMonitor'))
        if (role === 'verifier') return h('span', { className: 'swarm-scope-tag' }, t('scopeVerifier'))
        return h('span', { className: 'swarm-scope-tag' }, t('permission'))
      }
      const shown = all.slice(0, max)
      const more = all.length - shown.length
      return h(
        'div',
        { className: 'swarm-files', title: all.map((item) => `${item.ro ? 'R ' : 'RW'} ${item.path}`).join('\n') },
        ...shown.map((item) =>
          h('span', { key: `${item.ro ? 'r' : 'w'}:${item.path}`, className: 'swarm-file', 'data-ro': item.ro }, item.path),
        ),
        more > 0 ? h('span', { className: 'swarm-file' }, `+${more}`) : null,
      )
    }

    /* --------------------------------------------------------------- top bar */

    function TopBar({ view, actions, t, busy }) {
      const status = view?.status ?? 'idle'
      const stats = view?.stats ?? {}
      const budget = view?.budget ?? { tokenLimit: 0, ratio: 0 }
      const hasBudget = (budget.tokenLimit ?? 0) > 0
      const ratio = hasBudget ? Math.min(1, Math.max(0, budget.ratio ?? 0)) : 0
      const overBudget = hasBudget && budget.exceeded === true
      const warn = hasBudget && budget.warn === true && !overBudget
      const controls = view?.controls ?? {}
      const baseElapsedMs = view?.elapsedMs ?? 0
      const [liveElapsedMs, setLiveElapsedMs] = useState(baseElapsedMs)
      const [confirmAction, setConfirmAction] = useState(null)

      useEffect(() => {
        setLiveElapsedMs(baseElapsedMs)
        if (status !== 'running') return undefined
        const syncedAt = Date.now()
        const timer = setInterval(() => {
          setLiveElapsedMs(baseElapsedMs + (Date.now() - syncedAt))
        }, 1000)
        return () => clearInterval(timer)
      }, [baseElapsedMs, status, view?.revision])

      useEffect(() => {
        if (!confirmAction) return undefined
        const timer = setTimeout(() => setConfirmAction(null), 4000)
        return () => clearTimeout(timer)
      }, [confirmAction])

      useEffect(() => {
        setConfirmAction(null)
      }, [view?.sessionId, status])

      const statusTone =
        status === 'running'
          ? 'ok'
          : status === 'aborted'
            ? 'error'
            : status === 'planning' || status === 'awaiting_approval' || status === 'paused'
              ? 'warn'
              : 'ocean'

      const mascotState =
        status === 'paused'
          ? 'sleeping'
          : status === 'aborted'
            ? 'blocked'
            : status === 'completed'
              ? 'completed'
              : 'running'

      return h(
        'div',
        { className: 'swarm-topbar' },
        h(
          'div',
          { className: 'swarm-title' },
          h(
            'div',
            { className: 'swarm-title-whale', 'data-status': status },
            h(Avatar, { name: 'coordinator', role: 'coordinator', state: mascotState, size: 36 }),
          ),
          h(
            'div',
            { className: 'swarm-title-meta' },
            h(
              'div',
              { className: 'swarm-title-row' },
              h('span', { className: 'swarm-name', title: view?.title ?? '' }, view?.title || t('titleIdle')),
              h(
                'span',
                { className: 'swarm-pill', 'data-tone': statusTone },
                h('i', { className: 'swarm-dot', 'data-pulse': status === 'running' || status === 'paused' }),
                t(`status.${status}`),
              ),
              h('span', { className: 'swarm-timer', title: t('started') }, formatDuration(liveElapsedMs)),
            ),
          ),
        ),
        h(
          'div',
          { className: 'swarm-metrics-group' },
          h(
            'div',
            { className: 'swarm-metric-pill' },
            h('span', null, t('active')),
            h('b', null, stats.active ?? 0),
            h('span', { className: 'swarm-sep' }, '·'),
            h('span', null, t('sleeping')),
            h('b', null, stats.sleeping ?? 0),
            stats.blocked ? h('span', { className: 'swarm-pill', 'data-tone': 'warn' }, `${t('blocked')} ${stats.blocked}`) : null,
          ),
          hasBudget
            ? h(
                'div',
                {
                  className: 'swarm-budget',
                  title: `${t('budgetScope')}\n${formatTokens(budget.windowUsed ?? view?.usage?.total ?? 0)} / ${formatTokens(budget.tokenLimit ?? 0)}`,
                },
                h(
                  'div',
                  { className: 'swarm-budget-head' },
                  h('span', null, t('tokens')),
                  h('b', null, `${formatTokens(budget.windowUsed ?? view?.usage?.total ?? 0)} / ${formatTokens(budget.tokenLimit ?? 0)}`),
                ),
                h(
                  'div',
                  {
                    className: 'swarm-budget-track',
                    role: 'progressbar',
                    'aria-label': t('tokens'),
                    'aria-valuemin': 0,
                    'aria-valuemax': 100,
                    'aria-valuenow': Math.round(ratio * 100),
                  },
                  h('div', {
                    className: 'swarm-budget-fill',
                    'data-warn': warn,
                    'data-over': overBudget,
                    style: { width: `${ratio > 0 ? Math.max(4, ratio * 100) : 0}%` },
                  }),
                ),
                overBudget
                  ? h('span', { className: 'swarm-budget-alert', 'data-over': true }, t('budgetExceeded'))
                  : warn
                    ? h('span', { className: 'swarm-budget-alert' }, t('budgetWarning'))
                    : null,
              )
            : h(
                'div',
                { className: 'swarm-metric-pill', title: t('budgetScope') },
                h('span', null, t('tokens')),
                h('b', null, formatTokens(view?.usage?.total ?? 0)),
              ),
        ),
        h(
          'div',
          { className: 'swarm-actions' },
          controls.canPause
            ? h('button', { className: 'swarm-btn', type: 'button', disabled: busy, onClick: () => actions.pause() }, t('pauseAll'))
            : null,
          controls.canResume
            ? h(
                'button',
                { className: 'swarm-btn', type: 'button', 'data-variant': 'primary', disabled: busy, onClick: () => actions.resume() },
                t('resumeAll'),
              )
            : null,
          controls.canComplete
            ? h(
                'button',
                {
                  className: 'swarm-btn',
                  type: 'button',
                  'data-variant': confirmAction === 'complete' ? 'primary' : undefined,
                  disabled: busy,
                  onClick: () => {
                    if (confirmAction === 'complete') {
                      setConfirmAction(null)
                      void actions.complete()
                    } else {
                      setConfirmAction('complete')
                    }
                  },
                },
                confirmAction === 'complete' ? t('confirmComplete') : t('complete'),
              )
            : null,
          controls.canAbort
            ? h(
                'button',
                {
                  className: 'swarm-btn',
                  type: 'button',
                  'data-variant': 'danger',
                  disabled: busy,
                  onClick: () => {
                    if (confirmAction === 'abort') {
                      setConfirmAction(null)
                      void actions.abort()
                    } else {
                      setConfirmAction('abort')
                    }
                  },
                },
                confirmAction === 'abort' ? t('confirmEmergency') : t('emergency'),
              )
            : null,
          h('button', { className: 'swarm-btn', type: 'button', 'data-variant': 'icon', onClick: () => actions.toggleFullscreen(), title: t('fullscreen'), 'aria-label': t('fullscreen') }, '⤢'),
          h('button', { className: 'swarm-btn', type: 'button', 'data-variant': 'icon', disabled: busy, onClick: () => actions.refresh(), title: t('refresh'), 'aria-label': t('refresh') }, '↻'),
        ),
      )
    }

    /* ------------------------------------------------------------ plan banner */

    function PlanBanner({ view, actions, t, busy }) {
      const [override, setOverride] = useState(null)
      const plan = view?.plan
      useEffect(() => {
        setOverride(null)
      }, [view?.sessionId, plan?.createdAt])

      const needsApproval = view?.controls?.canApprove === true
      const active = view?.status === 'running' || view?.status === 'paused'
      if (!plan || (!needsApproval && !active)) return null

      const open = override === null ? needsApproval : override
      const workerCount = plan.workers?.length ?? 0

      return h(
        'div',
        { className: 'swarm-plan', 'data-open': open, 'data-approval': needsApproval },
        h(
          'div',
          { className: 'swarm-plan-title' },
          h(
            'button',
            {
              className: 'swarm-plan-toggle',
              type: 'button',
              'aria-expanded': open,
              title: open ? t('expanded') : t('collapsed'),
              onClick: () => setOverride(!open),
            },
            h(MiniWhaleIcon, { size: 16 }),
            h('span', { className: 'swarm-plan-heading' }, needsApproval ? t('planTitle') : t('planConfirmedTitle')),
            h('span', { className: 'swarm-plan-meta' }, `${t('planWorkers')} · ${workerCount}`),
            h('span', { className: 'swarm-plan-caret' }, open ? '▾' : '▸'),
          ),
        ),
        open
          ? h(
              'div',
              { className: 'swarm-plan-body' },
              plan.summary ? h('div', { className: 'swarm-plan-summary' }, plan.summary) : null,
              h(
                'div',
                { className: 'swarm-plan-workers' },
                ...(plan.workers ?? []).map((worker) =>
                  h(
                    'div',
                    { key: worker.name, className: 'swarm-plan-worker' },
                    h(Avatar, { name: worker.name, role: worker.role, state: 'running', size: 28 }),
                    h(
                      'div',
                      { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '3px' } },
                      h(
                        'div',
                        { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
                        h('b', null, `@${worker.name}`),
                        h('span', { className: 'swarm-role-chip' }, t(`role.${worker.role}`)),
                        worker.model ? h('span', { className: 'swarm-role' }, worker.model) : null,
                      ),
                      worker.task ? h('div', { className: 'swarm-hint' }, worker.task) : null,
                      h(FileChips, { files: worker.files, readOnly: worker.readOnlyFiles, role: worker.role, t, max: 8 }),
                    ),
                  ),
                ),
              ),
              plan.criteria
                ? h(
                    'div',
                    null,
                    h('div', { className: 'swarm-plan-sub' }, t('planCriteria')),
                    h('div', { className: 'swarm-plan-summary' }, plan.criteria),
                  )
                : null,
            )
          : null,
        open || needsApproval
          ? h(
              'div',
              { className: 'swarm-plan-actions' },
              needsApproval
                ? h(
                    'button',
                    { className: 'swarm-btn', type: 'button', 'data-variant': 'primary', disabled: busy, onClick: () => actions.approve() },
                    t('approve'),
                  )
                : null,
              needsApproval
                ? h('button', { className: 'swarm-btn', type: 'button', disabled: busy, onClick: () => actions.rejectPlan() }, t('rejectPlan'))
                : h('span', { className: 'swarm-hint' }, t('planConfirmed')),
              h('span', { className: 'swarm-spacer' }),
              h('span', { className: 'swarm-hint' }, `${t('maxWorkers')} ${view?.limits?.maxWorkers ?? 4} · ${t('rejectLimit')} ${view?.limits?.maxRejectRounds ?? 3}`),
            )
          : null,
      )
    }

    /* ------------------------------------------------------------------ board */

    function AttachmentCard({ attachment, t }) {
      const [open, setOpen] = useState(false)
      if (!attachment) return null
      if (attachment.kind === 'tests') {
        const hasLog = Boolean(attachment.log)
        return h(
          'div',
          { className: 'swarm-attach' },
          h(
            'div',
            {
              className: 'swarm-attach-head',
              'data-expandable': hasLog,
              ...(hasLog
                ? {
                    role: 'button',
                    tabIndex: 0,
                    'aria-expanded': open,
                    onClick: () => setOpen((value) => !value),
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setOpen((value) => !value)
                      }
                    },
                  }
                : {}),
            },
            h('span', null, `${t('testSummary')}`),
            h('span', { className: 'swarm-add' }, `${attachment.passed} ${t('passed')}`),
            h('span', null, '·'),
            h('span', { className: attachment.failed > 0 ? 'swarm-del' : 'swarm-add' }, `${attachment.failed} ${t('failed')}`),
            h('span', { className: 'swarm-spacer' }),
            hasLog ? h('span', null, open ? t('expanded') : t('collapsed')) : null,
          ),
          open && hasLog ? h('div', { className: 'swarm-attach-body' }, h('div', { className: 'swarm-logbox' }, attachment.log)) : null,
        )
      }
      const hasFiles = (attachment.files?.length ?? 0) > 0
      return h(
        'div',
        { className: 'swarm-attach' },
        h(
          'div',
          {
            className: 'swarm-attach-head',
            'data-expandable': hasFiles,
            ...(hasFiles
              ? {
                  role: 'button',
                  tabIndex: 0,
                  'aria-expanded': open,
                  onClick: () => setOpen((value) => !value),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setOpen((value) => !value)
                    }
                  },
                }
              : {}),
          },
          h('span', null, t('diffSummary')),
          h('span', { className: 'swarm-add' }, `+${attachment.added}`),
          h('span', { className: 'swarm-del' }, `-${attachment.removed}`),
          h('span', null, `${attachment.files?.length ?? 0} ${t('filesCount')}`),
          h('span', { className: 'swarm-spacer' }),
          hasFiles ? h('span', null, open ? t('expanded') : t('collapsed')) : null,
        ),
        open && hasFiles
          ? h(
              'div',
              { className: 'swarm-attach-body' },
              ...(attachment.files ?? []).map((file) =>
                h(
                  'div',
                  { key: file.path, className: 'swarm-difffile' },
                  h('div', { className: 'swarm-diffpath' }, `${file.path}   +${file.added} -${file.removed}`),
                  ...diffLines(file.patch).map((row, index) =>
                    h('div', { key: index, className: 'swarm-diffline', 'data-kind': row.kind }, row.text),
                  ),
                ),
              ),
            )
          : null,
      )
    }

    function MessageCard({ message, memberState, t, memberNames, onMention }) {
      const expression =
        message.type === 'REVIEW_PASS'
          ? 'completed'
          : message.type === 'REVIEW_REJECT' || message.type === 'SYSTEM_ALERT'
            ? 'blocked'
            : memberState ?? 'running'
      return h(
        'div',
        { className: 'swarm-msg', 'data-type': message.type, id: `swarm-msg-${message.id}` },
        h(
          'div',
          { className: 'swarm-msg-avatar' },
          h(Avatar, { name: message.from, role: message.fromRole, state: expression, size: 32 }),
        ),
        h(
          'div',
          { className: 'swarm-msg-body' },
          h(
            'div',
            { className: 'swarm-msg-head' },
            h('span', { className: 'swarm-who' }, `@${message.from}`),
            h('span', { className: 'swarm-role-chip' }, t(`role.${message.fromRole}`)),
            h('span', { className: 'swarm-tag', 'data-type': message.type }, message.type),
            h('span', { className: 'swarm-time' }, formatClock(message.at)),
          ),
          message.text ? h('div', { className: 'swarm-text' }, ...renderTextWithMentions(message.text, memberNames, onMention)) : null,
          h(AttachmentCard, { attachment: message.attachment, t }),
        ),
      )
    }

    function BoardView({ view, actions, t, onOpenMember }) {
      const [senders, setSenders] = useState([])
      const [typeFilter, setTypeFilter] = useState('all')
      const [autoScroll, setAutoScroll] = useState(true)
      const [draft, setDraft] = useState('')
      const [sending, setSending] = useState(false)
      const [error, setError] = useState(null)
      const scrollRef = useRef(null)
      const inputRef = useRef(null)
      const members = view?.members ?? []
      const memberNames = useMemo(() => members.map((member) => member.name.toLowerCase()), [members])
      const memberStateMap = useMemo(
        () => new Map(members.map((member) => [member.id, member.state])),
        [members],
      )
      const messages = view?.messages ?? []

      const filtered = useMemo(() => {
        return messages.filter((message) => {
          if (senders.length > 0 && !senders.includes(message.from)) return false
          if (typeFilter === 'diff') return message.attachment != null
          if (typeFilter === 'alerts') {
            return message.type === 'REVIEW_REJECT' || message.type === 'SYSTEM_ALERT'
          }
          return true
        })
      }, [messages, senders, typeFilter])

      useEffect(() => {
        setSenders([])
        setTypeFilter('all')
        setDraft('')
        setError(null)
      }, [view?.sessionId])

      const lastMessageId = filtered.length > 0 ? filtered[filtered.length - 1].id : null
      useEffect(() => {
        if (!autoScroll) return
        const node = scrollRef.current
        if (!node) return
        node.scrollTop = node.scrollHeight
      }, [autoScroll, lastMessageId])

      const handleMention = useCallback(
        (token) => {
          if (token === 'all' || token === 'everyone' || token === '全体' || token === 'verifiers' || token === 'workers' || token === 'verifier' || token === 'worker') return
          const member = members.find((item) => item.name.toLowerCase() === token)
          if (member) onOpenMember(member.id)
        },
        [members, onOpenMember],
      )

      const insertToken = useCallback((token) => {
        setDraft((current) => {
          const prefix = current.length === 0 || /\s$/.test(current) ? '' : ' '
          return `${current}${prefix}${token} `
        })
        inputRef.current?.focus?.()
      }, [])

      const send = useCallback(async () => {
        if (sending) return
        const text = draft.trim()
        if (text.length === 0) return
        setSending(true)
        setError(null)
        try {
          const result = await actions.broadcast(text)
          if (result?.ok === false) setError(result.error || 'send failed')
          else setDraft('')
        } catch (cause) {
          setError(String(cause?.message ?? cause))
        } finally {
          setSending(false)
        }
      }, [draft, sending, actions])

      const toggleSender = useCallback((id) => {
        setSenders((current) =>
          current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
        )
      }, [])

      return h(
        React.Fragment,
        null,
        h(
          'div',
          { className: 'swarm-filters' },
          h(
            'button',
            {
              className: 'swarm-chip',
              type: 'button',
              'data-active': senders.length === 0,
              onClick: () => setSenders([]),
            },
            t('allSenders'),
          ),
          ...members
            .filter((member) => !member.hidden)
            .map((member) => {
              const dotColor =
                member.role === 'coordinator'
                  ? '#4B74DC'
                  : member.role === 'verifier'
                    ? '#5B7EE6'
                    : member.role === 'monitor'
                      ? '#F5B342'
                      : workerPalette(member.name).body
              return h(
                'button',
                {
                  key: member.id,
                  className: 'swarm-chip',
                  type: 'button',
                  'data-active': senders.includes(member.id),
                  onClick: () => toggleSender(member.id),
                  title: `@${member.name}`,
                },
                h('i', { className: 'swarm-chip-dot', style: { background: dotColor } }),
                `@${member.name}`,
              )
            }),
          h('span', { className: 'swarm-spacer' }),
          h(
            'button',
            { className: 'swarm-chip', type: 'button', 'data-active': typeFilter === 'all', onClick: () => setTypeFilter('all') },
            t('allTypes'),
          ),
          h(
            'button',
            { className: 'swarm-chip', type: 'button', 'data-active': typeFilter === 'diff', onClick: () => setTypeFilter('diff') },
            t('onlyDiff'),
          ),
          h(
            'button',
            { className: 'swarm-chip', type: 'button', 'data-active': typeFilter === 'alerts', onClick: () => setTypeFilter('alerts') },
            t('onlyAlerts'),
          ),
          h(
            'label',
            { className: 'swarm-switch' },
            h('input', { type: 'checkbox', checked: autoScroll, onChange: (event) => setAutoScroll(event.target.checked) }),
            t('autoScroll'),
          ),
        ),
        error ? h('div', { className: 'swarm-error' }, error) : null,
        h(
          'div',
          { className: 'swarm-scroll', ref: scrollRef },
          filtered.length === 0
            ? h(
                'div',
                { className: 'swarm-board-empty' },
                h(ChibiWhaleMascot, { size: 118, sleeping: true }),
                h('div', { className: 'swarm-hint' }, messages.length > 0 ? t('noMatchingMessages') : t('noMessages')),
                messages.length > 0
                  ? h(
                      'button',
                      {
                        className: 'swarm-btn',
                        type: 'button',
                        onClick: () => {
                          setSenders([])
                          setTypeFilter('all')
                        },
                      },
                      t('resetFilters'),
                    )
                  : null,
              )
            : h(
                'div',
                { className: 'swarm-board' },
                ...filtered.map((message) =>
                  h(MessageCard, {
                    key: message.id,
                    message,
                    memberState: memberStateMap.get(message.from),
                    t,
                    memberNames,
                    onMention: handleMention,
                  }),
                ),
              ),
        ),
        h(
          'div',
          { className: 'swarm-broadcast' },
          h(
            'div',
            { className: 'swarm-quick-row' },
            h('button', { className: 'swarm-chip', type: 'button', onClick: () => insertToken('@all') }, t('mentionAll')),
            h('button', { className: 'swarm-chip', type: 'button', onClick: () => insertToken('@verifiers') }, t('mentionVerifiers')),
            h('span', { className: 'swarm-spacer' }),
            h('span', { className: 'swarm-hint' }, t('mentionHint')),
          ),
          h(
            'div',
            { className: 'swarm-broadcast-row' },
            h('textarea', {
              ref: inputRef,
              className: 'swarm-input',
              rows: 1,
              value: draft,
              placeholder: t('broadcastPlaceholder'),
              'aria-label': t('broadcast'),
              onChange: (event) => setDraft(event.target.value),
              onKeyDown: (event) => {
                if (event.nativeEvent?.isComposing || event.keyCode === 229) return
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void send()
                }
              },
            }),
            h(
              'button',
              {
                className: 'swarm-btn',
                type: 'button',
                'data-variant': 'primary',
                disabled: sending || draft.trim().length === 0,
                onClick: () => void send(),
              },
              t('send'),
            ),
          ),
        ),
      )
    }

    /* ---------------------------------------------------------------- members */

    function MemberCard({ member, t, selected, onSelect }) {
      const tokens = member.tokens ?? { total: 0 }
      return h(
        'div',
        {
          className: 'swarm-card',
          'data-selected': selected,
          'data-state': member.state,
          role: 'button',
          tabIndex: 0,
          onClick: () => onSelect(member.id),
          onKeyDown: (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onSelect(member.id)
            }
          },
        },
        h(
          'div',
          { className: 'swarm-card-top' },
          h(Avatar, { name: member.name, role: member.role, state: member.state, size: 44 }),
          h(
            'div',
            { className: 'swarm-card-id' },
              h(
                'div',
                { className: 'swarm-card-name-row' },
                h('span', { className: 'swarm-who', title: `@${member.name}` }, `@${member.name}`),
                h('span', { className: 'swarm-role-chip' }, t(`role.${member.role}`)),
              ),
          ),
          h(StateBadge, { state: member.state, t }),
        ),
        h(
          'div',
          { className: 'swarm-card-meta' },
          h('span', { className: 'swarm-stat-chip' }, t('tokens'), ' ', h('b', null, formatTokens(tokens.total))),
          h(
            'span',
            { className: 'swarm-stat-chip', title: member.model || t('inherited') },
            t('model'),
            ' ',
            h('b', null, member.model || t('inherited')),
          ),
          member.rejectCount > 0
            ? h('span', { className: 'swarm-stat-chip', 'data-tone': 'danger' }, `${t('rejectCount')} ${member.rejectCount}`)
            : null,
        ),
        member.state === 'running' && member.currentTool
          ? h('div', { className: 'swarm-tool-pill', title: member.currentTool }, `▸ ${member.currentTool}`)
          : member.note || member.task
            ? h('div', { className: 'swarm-note-line', title: member.note || member.task }, `· ${member.note || member.task}`)
            : null,
        h(FileChips, { files: member.files, readOnly: member.readOnlyFiles, role: member.role, t, max: 4 }),
      )
    }

    function MemberDetail({ member, view, actions, t, onClose }) {
      const [draft, setDraft] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const isMonitor = member.role === 'monitor'
      const canToggleState = view?.status === 'running' && member.state !== 'paused_quota'

      useEffect(() => {
        setDraft('')
        setError(null)
      }, [member.id])

      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])

      const activity = useMemo(() => {
        const messages = view?.messages ?? []
        return messages
          .filter((message) => message.from === member.id || (message.mentions ?? []).includes(member.id))
          .slice(-14)
          .reverse()
      }, [view?.messages, member.id])

      const send = useCallback(async () => {
        const text = draft.trim()
        if (text.length === 0) return
        setBusy(true)
        setError(null)
        try {
          const result = await actions.intervene(member.id, text)
          if (result?.ok === false) setError(result.error || 'failed')
          else setDraft('')
        } catch (cause) {
          setError(String(cause?.message ?? cause))
        } finally {
          setBusy(false)
        }
      }, [actions, draft, member.id])

      const toggleWait = useCallback(async () => {
        setBusy(true)
        setError(null)
        try {
          const next = member.state === 'running' ? 'sleeping' : 'running'
          const result = await actions.setMemberState(member.id, next)
          if (result?.ok === false) setError(result.error || 'failed')
        } catch (cause) {
          setError(String(cause?.message ?? cause))
        } finally {
          setBusy(false)
        }
      }, [actions, member.id, member.state])

      return h(
        'div',
        { className: 'swarm-detail' },
        h(
          'div',
          { className: 'swarm-detail-hero' },
          h(Avatar, { name: member.name, role: member.role, state: member.state, size: 52 }),
          h(
            'div',
            { className: 'swarm-detail-title-col' },
            h('span', { className: 'swarm-detail-title', title: `@${member.name}` }, `@${member.name}`),
            h(
              'div',
              { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
              h('span', { className: 'swarm-role-chip' }, t(`role.${member.role}`)),
              h(StateBadge, { state: member.state, t }),
            ),
          ),
          h('button', { className: 'swarm-btn', type: 'button', 'data-variant': 'icon', onClick: onClose, title: t('close'), 'aria-label': t('close') }, '×'),
        ),
        h(
          'div',
          { className: 'swarm-kv-grid' },
          h('div', { className: 'swarm-kv-card', 'data-wide': true }, h('span', null, t('model')), h('b', { title: member.model || t('inherited') }, member.model || t('inherited'))),
          h('div', { className: 'swarm-kv-card' }, h('span', null, t('tokens')), h('b', null, formatTokens(member.tokens?.total ?? 0))),
          h('div', { className: 'swarm-kv-card' }, h('span', null, t('rejectCount')), h('b', null, String(member.rejectCount ?? 0))),
          member.contextTokens
            ? h('div', { className: 'swarm-kv-card' }, h('span', null, t('context')), h('b', null, formatTokens(member.contextTokens)))
            : null,
          h(
            'div',
            { className: 'swarm-kv-card', 'data-wide': !member.contextTokens },
            h('span', null, t('currentTool')),
            h('b', { title: member.currentTool ?? '' }, member.currentTool || t('idle')),
          ),
        ),
        member.task
          ? h(
              React.Fragment,
              null,
              h('div', { className: 'swarm-section' }, t('taskLabel')),
              h('div', { className: 'swarm-task-box' }, member.task),
            )
          : null,
        h('div', { className: 'swarm-section' }, t('files')),
        h(FileChips, { files: member.files, readOnly: member.readOnlyFiles, role: member.role, t, max: 12 }),
        member.sessionId
          ? h(
              'div',
              { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
              h('span', { className: 'swarm-hint', title: member.sessionId }, `${t('session')} · ${member.sessionId.slice(0, 10)}`),
              h('button', { className: 'swarm-btn', type: 'button', onClick: () => actions.openSession(member) }, t('openSession')),
            )
          : !isMonitor
            ? h('div', { className: 'swarm-hint' }, t('noSession'))
            : null,
        isMonitor
          ? h('div', { className: 'swarm-hint' }, t('monitorReadOnlyHint'))
          : h(
              React.Fragment,
              null,
              h('div', { className: 'swarm-section' }, t('intervene')),
              h('textarea', {
                className: 'swarm-input',
                rows: 3,
                value: draft,
                placeholder: t('intervenePlaceholder'),
                onChange: (event) => setDraft(event.target.value),
              }),
              error ? h('div', { className: 'swarm-error', style: { margin: 0 } }, error) : null,
              h(
                'div',
                { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                h(
                  'button',
                  { className: 'swarm-btn', type: 'button', 'data-variant': 'primary', disabled: busy || draft.trim().length === 0, onClick: () => void send() },
                  t('sendInstruction'),
                ),
                h(
                  'button',
                  {
                    className: 'swarm-btn',
                    type: 'button',
                    disabled: busy || !canToggleState,
                    title: canToggleState ? undefined : t('wakeUnavailable'),
                    onClick: () => void toggleWait(),
                  },
                  member.state === 'running' ? t('sleep') : t('wake'),
                ),
              ),
            ),
        h('div', { className: 'swarm-section' }, t('log')),
        activity.length === 0
          ? h('div', { className: 'swarm-hint' }, t('noActivity'))
          : h(
              'div',
              { className: 'swarm-activity' },
              ...activity.map((message) =>
                h(
                  'div',
                  { key: message.id, className: 'swarm-activity-row' },
                  h('span', { className: 'swarm-time', style: { marginLeft: 0 } }, formatClock(message.at)),
                  h('span', { title: message.text ?? '' }, `${message.type} · ${String(message.text ?? '').slice(0, 80)}`),
                ),
              ),
            ),
      )
    }

    function MembersView({ view, actions, t, selectedId, onSelect }) {
      const members = view?.members ?? []
      const selected = members.find((member) => member.id === selectedId) ?? null
      const order = { coordinator: 0, verifier: 1, worker: 2, monitor: 3 }
      const sorted = [...members].sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9))
      return h(
        'div',
        { className: 'swarm-members', 'data-has-detail': Boolean(selected) },
        h(
          'div',
          { className: 'swarm-member-list' },
          sorted.length === 0
            ? h('div', { className: 'swarm-hint' }, t('noMembers'))
            : sorted.map((member) =>
                h(MemberCard, { key: member.id, member, t, selected: member.id === selectedId, onSelect }),
              ),
        ),
        selected ? h(MemberDetail, { member: selected, view, actions, t, onClose: () => onSelect(null) }) : null,
      )
    }

    /* ------------------------------------------------------------------ graph */

    const STATE_COLOR = {
      running: 'var(--dsw-alias-state-success-primary)',
      sleeping: 'var(--dsw-alias-state-idle-primary)',
      blocked: 'var(--dsw-alias-state-warn-primary)',
      paused_quota: 'var(--dsw-alias-state-error-primary)',
      completed: 'var(--dsw-alias-state-success-primary)',
    }

    function layoutNodes(members, width, height) {
      const positions = new Map()
      const centerX = width / 2
      const centerY = height / 2 + 8
      const coordinator = members.find((member) => member.role === 'coordinator')
      const monitor = members.find((member) => member.role === 'monitor')
      const ring = members.filter((member) => member.role !== 'coordinator' && member.role !== 'monitor')

      if (coordinator) {
        positions.set(coordinator.id, {
          x: ring.length === 0 && monitor ? width * 0.38 : centerX,
          y: centerY,
        })
      }
      const radiusX = Math.max(155, Math.min(width * 0.34, 290))
      const radiusY = Math.max(105, Math.min(height * 0.3, 168))
      ring.forEach((member, index) => {
        const angle = -Math.PI / 2 + (index / Math.max(1, ring.length)) * Math.PI * 2
        positions.set(member.id, {
          x: centerX + Math.cos(angle) * radiusX,
          y: centerY + Math.sin(angle) * radiusY,
        })
      })
      if (monitor) {
        positions.set(monitor.id, {
          x: ring.length === 0 && coordinator ? width * 0.62 : 96,
          y: ring.length === 0 ? centerY : 92,
        })
      }
      return positions
    }

    function buildEdges(messages, members) {
      const known = new Set(members.map((member) => member.id))
      const edges = new Map()
      for (const message of messages) {
        if (!known.has(message.from)) continue
        for (const target of message.mentions ?? []) {
          if (!known.has(target) || target === message.from) continue
          const key = `${message.from}->${target}`
          const current = edges.get(key) ?? { from: message.from, to: target, count: 0, rejects: 0 }
          current.count += 1
          if (message.type === 'REVIEW_REJECT') current.rejects += 1
          edges.set(key, current)
        }
      }
      return [...edges.values()]
    }

    /** Estimates SVG pill width with CJK-aware glyph widths. */
    function measureLabelWidth(text) {
      let px = 0
      for (const ch of String(text ?? '')) {
        px += ch.charCodeAt(0) > 0x2e7f ? 12.2 : 7.2
      }
      return Math.max(82, Math.min(184, Math.ceil(px + 28)))
    }

    /** Trims a quadratic edge cleanly to start & end at the rim of each whale bubble. */
    function curvedEdgeGeometry(from, to, startRadius = 36, endRadius = 36) {
      const dx = to.x - from.x
      const dy = to.y - from.y
      const dist = Math.hypot(dx, dy) || 1
      const midX = (from.x + to.x) / 2
      const midY = (from.y + to.y) / 2
      const offset = Math.min(54, Math.max(22, dist * 0.14))
      const cx = midX + (dy / dist) * offset
      const cy = midY - (dx / dist) * offset

      const sDx = cx - from.x
      const sDy = cy - from.y
      const sLen = Math.hypot(sDx, sDy) || 1
      const startX = from.x + (sDx / sLen) * startRadius
      const startY = from.y + (sDy / sLen) * startRadius

      const eDx = to.x - cx
      const eDy = to.y - cy
      const eLen = Math.hypot(eDx, eDy) || 1
      // When approaching from below, add extra clearance so arrowheads sit cleanly
      // beneath the target whale's nameplate instead of hiding behind it.
      const bottomClearance = eDy < -0.45 * eLen ? 28 : 0
      const endTrim = endRadius + 4 + bottomClearance
      const endX = to.x - (eDx / eLen) * endTrim
      const endY = to.y - (eDy / eLen) * endTrim

      // Midpoint on quadratic Bezier at t = 0.5
      const labelX = 0.25 * startX + 0.5 * cx + 0.25 * endX
      const labelY = 0.25 * startY + 0.5 * cy + 0.25 * endY

      return {
        d: `M ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`,
        labelX,
        labelY,
      }
    }

    function GraphView({ view, t, onOpenMember, selectedId }) {
      const rawMembers = view?.members
      const members = useMemo(() => (rawMembers ?? []).filter((member) => !member.hidden), [rawMembers])
      const allMessages = view?.messages ?? []
      const maxSeq = useMemo(() => allMessages.reduce((max, message) => Math.max(max, message.seq ?? 0), 0), [allMessages])
      const [cursor, setCursor] = useState(null)
      const effectiveCursor = cursor == null ? maxSeq : Math.min(cursor, maxSeq)
      const width = 900
      const height = 560
      const positions = useMemo(() => layoutNodes(members, width, height), [members])
      const visibleMessages = useMemo(
        () => allMessages.filter((message) => (message.seq ?? 0) <= effectiveCursor),
        [allMessages, effectiveCursor],
      )
      const edges = useMemo(() => buildEdges(visibleMessages, members), [visibleMessages, members])
      const maxEdge = edges.reduce((max, edge) => Math.max(max, edge.count), 1)
      const bottlenecks = edges.filter((edge) => edge.count >= 4 || edge.rejects >= 1)
      const nodeNames = new Map(members.map((member) => [member.id, member.name]))
      const memberById = new Map(members.map((member) => [member.id, member]))

      useEffect(() => {
        setCursor(null)
      }, [view?.sessionId])

      const decorativeBubbles = [
        { cx: 120, cy: 96, r: 9 },
        { cx: 145, cy: 132, r: 5 },
        { cx: 770, cy: 88, r: 11 },
        { cx: 798, cy: 128, r: 6 },
        { cx: 685, cy: 448, r: 8 },
        { cx: 245, cy: 430, r: 6 },
      ]

      return h(
        'div',
        { className: 'swarm-graph-wrap' },
        h(
          'div',
          { className: 'swarm-graph' },
          edges.length === 0 ? h('div', { className: 'swarm-graph-empty-pill' }, t('graphEmpty')) : null,
          h(
            'svg',
            { viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': t('graph') },
            h(
              'defs',
              null,
              h(
                'marker',
                { id: 'swarm-whale-arrow', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' },
                h('path', { d: 'M 0 1 L 9 5 L 0 9 Q 2 5 0 1 Z', fill: '#5B8AF2' }),
              ),
              h(
                'marker',
                { id: 'swarm-whale-arrow-reject', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' },
                h('path', { d: 'M 0 1 L 9 5 L 0 9 Q 2 5 0 1 Z', fill: '#FF6B8A' }),
              ),
            ),
            // Gentle aquarium seabed wave & kelp silhouettes (low-contrast, theme-safe)
            h('path', {
              d: `M 0 ${height - 54} Q 180 ${height - 86} 380 ${height - 58} T 760 ${height - 62} T ${width} ${height - 46} L ${width} ${height} L 0 ${height} Z`,
              fill: '#5A8AF2',
              fillOpacity: 0.08,
            }),
            h('path', {
              d: `M 44 ${height} Q 34 ${height - 42} 48 ${height - 78} Q 58 ${height - 40} 54 ${height} Z`,
              fill: '#3EC4A0',
              fillOpacity: 0.14,
            }),
            h('path', {
              d: `M 838 ${height} Q 826 ${height - 46} 842 ${height - 88} Q 856 ${height - 42} 848 ${height} Z`,
              fill: '#3EC4A0',
              fillOpacity: 0.14,
            }),
            h('path', {
              d: `M 858 ${height} Q 870 ${height - 34} 862 ${height - 64} Q 852 ${height - 34} 864 ${height} Z`,
              fill: '#4EC9F0',
              fillOpacity: 0.13,
            }),
            // Subtle ambient ocean bubbles
            ...decorativeBubbles.map((b, i) =>
              h(
                'g',
                { key: `bub-${i}`, opacity: 0.32 },
                h('circle', { cx: b.cx, cy: b.cy, r: b.r, fill: '#90D5FF', fillOpacity: 0.25, stroke: '#5A8AF2', strokeWidth: 1.4 }),
                h('circle', { cx: b.cx - b.r * 0.3, cy: b.cy - b.r * 0.3, r: b.r * 0.24, fill: '#FFFFFF' }),
              ),
            ),
            // Bubble communication trails
            ...edges.map((edge) => {
              const from = positions.get(edge.from)
              const to = positions.get(edge.to)
              if (!from || !to) return null
              const isReject = edge.rejects > 0
              const stroke = isReject ? '#FF6B8A' : '#5B8AF2'
              const strokeWidth = 1.8 + (edge.count / maxEdge) * 2.4
              const hot = edge.count >= 4 || isReject
              const startR = memberById.get(edge.from)?.role === 'coordinator' ? 42 : 35
              const endR = memberById.get(edge.to)?.role === 'coordinator' ? 42 : 35
              const geom = curvedEdgeGeometry(from, to, startR, endR)
              const countLabel = `×${edge.count}`
              const countPillW = Math.max(28, countLabel.length * 7 + 12)
              return h(
                'g',
                { key: `${edge.from}->${edge.to}` },
                h('path', {
                  d: geom.d,
                  fill: 'none',
                  stroke,
                  strokeWidth,
                  strokeLinecap: 'round',
                  strokeOpacity: hot ? 0.92 : 0.58,
                  strokeDasharray: isReject ? '7 5' : undefined,
                  markerEnd: `url(#${isReject ? 'swarm-whale-arrow-reject' : 'swarm-whale-arrow'})`,
                  style: hot ? { animation: 'swarm-edge-pulse 1.5s ease-in-out infinite' } : undefined,
                }),
                h(
                  'g',
                  { transform: `translate(${geom.labelX.toFixed(1)} ${geom.labelY.toFixed(1)})` },
                  h('rect', {
                    x: -countPillW / 2,
                    y: -10,
                    width: countPillW,
                    height: 20,
                    rx: 10,
                    fill: 'var(--dsw-alias-bg-base)',
                    stroke,
                    strokeWidth: 1.5,
                  }),
                  h(
                    'text',
                    {
                      textAnchor: 'middle',
                      dominantBaseline: 'central',
                      fontSize: 10.5,
                      fontWeight: 700,
                      fill: isReject ? 'var(--dsw-alias-state-error-primary)' : 'var(--fw-accent-text)',
                    },
                    countLabel,
                  ),
                ),
              )
            }),
            // Chibi Whale member nodes
            ...members.map((member) => {
              const position = positions.get(member.id)
              if (!position) return null
              const color = STATE_COLOR[member.state] ?? '#94A3B8'
              const isSelected = member.id === selectedId
              const isCoordinator = member.role === 'coordinator'
              const scale = isCoordinator ? 1.18 : 1.0
              const labelText = `@${member.name}`
              const displayLabel = labelText.length > 16 ? `${labelText.slice(0, 15)}…` : labelText
              const pillWidth = measureLabelWidth(displayLabel)
              return h(
                'g',
                {
                  key: member.id,
                  transform: `translate(${position.x} ${position.y})`,
                  style: { cursor: 'pointer' },
                  onClick: () => onOpenMember(member.id),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      onOpenMember(member.id)
                    }
                  },
                  role: 'button',
                  tabIndex: 0,
                  'aria-label': `${labelText} (${t(`state.${member.state}`)})`,
                },
                member.state === 'running'
                  ? h('circle', {
                      r: isCoordinator ? 47 : 41,
                      fill: 'none',
                      stroke: color,
                      strokeOpacity: 0.35,
                      strokeWidth: 3,
                      style: { animation: 'swarm-ripple 2.2s ease-in-out infinite', transformOrigin: '0px 0px' },
                    })
                  : null,
                isSelected
                  ? h('circle', {
                      r: isCoordinator ? 43 : 37,
                      fill: 'none',
                      stroke: '#4B74DC',
                      strokeWidth: 3,
                      strokeDasharray: '6 4',
                    })
                  : null,
                // Render the 64x64 chibi whale centered at (0, 0)
                h(
                  'g',
                  { transform: `scale(${scale}) translate(-32 -32)` },
                  renderWhaleGlyph({ name: member.name, role: member.role, state: member.state }),
                ),
                // Rounded nameplate pill beneath the whale
                h('rect', {
                  x: -pillWidth / 2,
                  y: isCoordinator ? 40 : 35,
                  width: pillWidth,
                  height: 22,
                  rx: 11,
                  fill: 'var(--dsw-alias-bg-base)',
                  stroke: isSelected ? '#4B74DC' : color,
                  strokeWidth: isSelected ? 2 : 1.5,
                }),
                h('circle', {
                  cx: -pillWidth / 2 + 10,
                  cy: (isCoordinator ? 40 : 35) + 11,
                  r: 3.5,
                  fill: color,
                }),
                h(
                  'text',
                  {
                    textAnchor: 'middle',
                    dominantBaseline: 'central',
                    x: 6,
                    y: (isCoordinator ? 40 : 35) + 11,
                    fontSize: 11.5,
                    fontWeight: 700,
                    fill: 'var(--dsw-alias-label-primary)',
                  },
                  displayLabel,
                ),
                h(
                  'text',
                  {
                    textAnchor: 'middle',
                    y: (isCoordinator ? 40 : 35) + 34,
                    fontSize: 10.5,
                    fontWeight: 600,
                    fill: color,
                  },
                  t(`state.${member.state}`),
                ),
              )
            }),
          ),
        ),
        h(
          'div',
          { className: 'swarm-legend' },
          h('span', null, h('i', { style: { background: STATE_COLOR.running } }), t('state.running')),
          h('span', null, h('i', { style: { background: STATE_COLOR.sleeping } }), t('state.sleeping')),
          h('span', null, h('i', { style: { background: STATE_COLOR.blocked } }), t('state.blocked')),
          h('span', null, h('i', { style: { background: STATE_COLOR.paused_quota } }), t('state.paused_quota')),
          h('span', null, h('i', { style: { background: STATE_COLOR.completed } }), t('state.completed')),
          bottlenecks.length > 0
            ? h(
                'span',
                { style: { color: 'var(--dsw-alias-state-warn-primary)' } },
                `⚡ ${t('bottleneck')}: ${bottlenecks
                  .slice(0, 3)
                  .map((edge) => `${nodeNames.get(edge.from)}→${nodeNames.get(edge.to)}`)
                  .join(', ')}`,
              )
            : null,
        ),
        h(
          'div',
          { className: 'swarm-scrubber' },
          h('span', { className: 'swarm-scrub-label' }, t('timeline')),
          h('input', {
            type: 'range',
            min: 0,
            max: Math.max(1, maxSeq),
            value: effectiveCursor,
            disabled: maxSeq === 0,
            'aria-label': t('timeline'),
            onChange: (event) => setCursor(Number(event.target.value)),
          }),
          h('span', { className: 'swarm-scrub-label' }, `${effectiveCursor} / ${maxSeq}`),
          h(
            'button',
            { className: 'swarm-btn', type: 'button', onClick: () => setCursor(null), disabled: cursor == null },
            t('replayAll'),
          ),
        ),
        h('div', { className: 'swarm-hint', style: { padding: '4px 14px 8px' } }, t('graphCaption')),
      )
    }

    /* ------------------------------------------------------------------ shell */

    const BASE = 'api/swarm-mode'

    function createBridge() {
      let source = null
      let currentSessionId = null
      const listeners = new Set()
      const activeListeners = new Set()

      const emit = (sessionId, value) => {
        for (const listener of listeners) {
          try {
            listener(value, sessionId)
          } catch {
            /* one broken listener must not stop the others */
          }
        }
      }

      const fetchSnapshot = async (sessionId, options = {}) => {
        const params = new URLSearchParams()
        if (sessionId) params.set('sessionId', sessionId)
        if (options.slim === true) params.set('slim', '1')
        const serialized = params.toString()
        const query = serialized ? `?${serialized}` : ''
        const response = await fetch(`${BASE}/state${query}`, { headers: { accept: 'application/json' } })
        if (!response.ok) throw new Error(`state request failed: ${response.status}`)
        const body = await response.json()
        return body?.view ?? null
      }

      const connect = (sessionId) => {
        if (typeof EventSource === 'undefined') return
        if (source && currentSessionId === sessionId) return
        if (source) {
          source.close()
          source = null
        }
        currentSessionId = sessionId
        const query = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : ''
        try {
          source = new EventSource(`${BASE}/stream${query}`)
          source.onmessage = (event) => {
            try {
              const message = JSON.parse(event.data)
              if (message?.type === 'state') emit(sessionId, message.view)
            } catch {
              /* ignore malformed frame */
            }
          }
        } catch {
          source = null
        }
      }

      const act = async (sessionId, verb, payload) => {
        const response = await fetch(`${BASE}/action`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId, verb, payload: payload ?? {} }),
        })
        let body = null
        try {
          body = await response.json()
        } catch {
          body = null
        }
        if (!response.ok) {
          return { ok: false, error: body?.error || `request failed: ${response.status}` }
        }
        if (body?.view) emit(sessionId, body.view)
        return body ?? { ok: true }
      }

      return {
        fetchSnapshot,
        connect,
        subscribe(listener, options = {}) {
          listeners.add(listener)
          if (!options.passive) activeListeners.add(listener)
          return () => {
            listeners.delete(listener)
            activeListeners.delete(listener)
            if (activeListeners.size === 0 && source) {
              source.close()
              source = null
              currentSessionId = null
            }
          }
        },
        act,
        dispose() {
          if (source) source.close()
          source = null
          currentSessionId = null
          listeners.clear()
          activeListeners.clear()
        },
      }
    }

    function SwarmTab({ ctx, sessionId, bridge, t: fallbackT, onOpenSession, toggleFullscreen }) {
      const t = useTranslate(ctx, fallbackT)
      const [view, setView] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState(null)
      const [busy, setBusy] = useState(false)
      const [tab, setTab] = useState('board')
      const [selectedMember, setSelectedMember] = useState(null)
      const [notice, setNotice] = useState(null)
      const sessionRef = useRef(sessionId)

      useEffect(() => {
        if (!notice) return undefined
        const timer = setTimeout(() => setNotice(null), 7000)
        return () => clearTimeout(timer)
      }, [notice])

      useEffect(() => {
        sessionRef.current = sessionId
        let cancelled = false
        setError(null)
        setView(null)
        setLoading(true)
        setSelectedMember(null)
        bridge
          .fetchSnapshot(sessionId)
          .then((next) => {
            if (!cancelled) {
              setView(next)
              setLoading(false)
            }
          })
          .catch((cause) => {
            if (!cancelled) {
              setError(String(cause?.message ?? cause))
              setLoading(false)
            }
          })
        bridge.connect(sessionId)
        const unsubscribe = bridge.subscribe((next, frameSessionId) => {
          if (!next || typeof next !== 'object') return
          if (frameSessionId && sessionId && frameSessionId !== sessionId) return
          if (next.sessionId && sessionId && next.sessionId !== sessionId) return
          setLoading(false)
          setView((previous) => {
            if (previous && previous.sessionId === next.sessionId && next.revision === previous.revision) {
              return previous
            }
            return next
          })
        })
        return () => {
          cancelled = true
          unsubscribe()
        }
      }, [bridge, sessionId])

      const run = useCallback(
        async (verb, payload, options = {}) => {
          setBusy(true)
          if (!options.silentError) setError(null)
          try {
            const result = await bridge.act(sessionRef.current, verb, payload)
            if (result?.ok === false) {
              if (!options.silentError) setError(result.error || 'failed')
            } else {
              if (result?.view) setView(result.view)
              if (verb === 'rejectPlan') setNotice(t('planRejected'))
            }
            return result
          } catch (cause) {
            const message = String(cause?.message ?? cause)
            if (!options.silentError) setError(message)
            return { ok: false, error: message }
          } finally {
            setBusy(false)
          }
        },
        [bridge, t],
      )

      const actions = useMemo(
        () => ({
          pause: () => run('pause', {}),
          resume: () => run('resume', {}),
          abort: () => run('abort', {}),
          complete: () => run('complete', {}),
          approve: () => run('approve', {}),
          rejectPlan: () => run('rejectPlan', {}),
          refresh: () => {
            const requestedSession = sessionRef.current
            setBusy(true)
            setError(null)
            bridge
              .fetchSnapshot(requestedSession)
              .then((next) => {
                if (sessionRef.current === requestedSession) setView(next)
              })
              .catch((cause) => {
                if (sessionRef.current === requestedSession) setError(String(cause?.message ?? cause))
              })
              .finally(() => {
                if (sessionRef.current === requestedSession) {
                  setBusy(false)
                  setLoading(false)
                }
              })
          },
          broadcast: (text) => run('post', { text }, { silentError: true }),
          intervene: (memberId, text) => run('intervene', { memberId, text }, { silentError: true }),
          setMemberState: (memberId, state) => run('setMemberState', { memberId, state }, { silentError: true }),
          openSession: (member) => {
            if (member?.sessionId && onOpenSession) onOpenSession(member.sessionId)
          },
          toggleFullscreen: () => {
            try {
              toggleFullscreen?.()
            } catch {
              /* ignore */
            }
          },
        }),
        [run, bridge, onOpenSession, toggleFullscreen],
      )

      const openMember = useCallback((id) => {
        setSelectedMember(id)
        setTab('members')
      }, [])

      const status = view?.status ?? 'idle'
      const isEmpty = !view || status === 'idle'

      return h(
        React.Fragment,
        null,
        h(
          'div',
          { className: 'swarm-root' },
          loading && !view
            ? h(
                'div',
                { className: 'swarm-empty' },
                h(ChibiWhaleMascot, { size: 128, sleeping: true }),
                h('p', null, t('loading')),
              )
            : isEmpty
            ? h(
                'div',
                { className: 'swarm-empty' },
                h(ChibiWhaleMascot, { size: 156, sleeping: false }),
                h('h3', null, t('emptyTitle')),
                h('p', null, t('emptyBody')),
                h('span', { className: 'swarm-empty-pill' }, h(MiniWhaleIcon, { size: 15 }), t('emptyHint')),
                error ? h('div', { className: 'swarm-error' }, error) : null,
                error
                  ? h('button', { className: 'swarm-btn', type: 'button', onClick: () => actions.refresh() }, t('retry'))
                  : null,
              )
            : h(
                React.Fragment,
                null,
                h(TopBar, { view, actions, t, busy }),
                h(PlanBanner, { view, actions, t, busy }),
                error ? h('div', { className: 'swarm-error' }, error) : null,
                notice ? h('div', { className: 'swarm-notice' }, notice) : null,
                h(
                  'div',
                  { className: 'swarm-tabs' },
                  h(
                    'div',
                    { className: 'swarm-tab-group', role: 'tablist' },
                    h(
                      'button',
                      { className: 'swarm-tab', type: 'button', role: 'tab', 'aria-selected': tab === 'board', 'data-active': tab === 'board', onClick: () => setTab('board') },
                      t('board'),
                      h('span', { className: 'swarm-tab-count' }, view?.stats?.messages ?? 0),
                    ),
                    h(
                      'button',
                      { className: 'swarm-tab', type: 'button', role: 'tab', 'aria-selected': tab === 'members', 'data-active': tab === 'members', onClick: () => setTab('members') },
                      t('members'),
                      h('span', { className: 'swarm-tab-count' }, view?.members?.length ?? 0),
                    ),
                    h(
                      'button',
                      { className: 'swarm-tab', type: 'button', role: 'tab', 'aria-selected': tab === 'graph', 'data-active': tab === 'graph', onClick: () => setTab('graph') },
                      t('graph'),
                    ),
                  ),
                  h('span', { className: 'swarm-spacer' }),
                  h(
                    'span',
                    { className: 'swarm-pod-counter' },
                    h(MiniWhaleIcon, { size: 14 }),
                    t('workers'),
                    ' ',
                    h('b', null, `${view?.stats?.activeWorkers ?? view?.stats?.active ?? 0}/${view?.limits?.maxWorkers ?? 4}`),
                  ),
                ),
                tab === 'board' ? h(BoardView, { view, actions, t, onOpenMember: openMember }) : null,
                tab === 'members'
                  ? h(MembersView, { view, actions, t, selectedId: selectedMember, onSelect: setSelectedMember })
                  : null,
                tab === 'graph' ? h(GraphView, { view, t, onOpenMember: openMember, selectedId: selectedMember }) : null,
              ),
        ),
      )
    }

    /* ------------------------------------------------------- tab registration */

    function safeEffect(ctx, label, install) {
      try {
        ctx.effect(install)
      } catch (error) {
        console.warn(`[swarm-mode] ${label} failed`, error)
      }
    }

    function reportClientReady(ctx, info) {
      try {
        void fetch(`${BASE}/action`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: '', verb: 'hello', payload: info }),
        })
      } catch {
        /* diagnostics only */
      }
    }

    function registerTab(ctx, deps) {
      const { t, bridge, onOpenSession } = deps
      const id = '@shanaiardor/dsh-swarm-mode'
      const kind = 'swarm'

      safeEffect(ctx, 'sidebarRightTabs.register', () =>
        ctx.sidebarRightTabs.register({
          id,
          kind,
          multiple: false,
          keepMounted: true,
          priority: 'extension',
          title: () => t('tab'),
        }),
      )

      safeEffect(ctx, 'sidebar.right.pane.tab', () =>
        ctx.slots.inject('sidebar.right.pane.tab', () =>
          ctx.slots.register(
            {
              name: 'sidebar.right.pane.tab',
              key: id,
              inject: (sessionId) => ({
                sessionId,
                onOpenSession,
                toggleFullscreen: () => {
                  try {
                    if (!ctx.sidebarRight.isExpanded()) ctx.sidebarRight.toggleExpanded()
                    const target = ctx.sidebarRight.commandTarget()
                    if (target !== undefined) ctx.sidebarRight.toggleFullscreen(target)
                  } catch {
                    /* the column may not be settlable right now */
                  }
                },
              }),
            },
            (props) => h(SwarmTab, { ...props, ctx, bridge, t }),
          ),
        ),
      )

      const openSwarm = () => {
        try {
          ctx.sidebarRight.openTab(kind, { revealIfOpened: true })
        } catch {
          /* no session surface is mounted yet */
        }
      }

      safeEffect(ctx, 'conversation.input.left', () =>
        ctx.slots.inject('conversation.input.left', () =>
          ctx.slots.register(
            { name: 'conversation.input.left', id: 'swarm-mode-toggle', order: 40 },
            (props) =>
              h(SwarmToggle, {
                ctx,
                sessionId: props?.sessionId,
                bridge,
                t,
                onOpen: openSwarm,
              }),
          ),
        ),
      )

      return openSwarm
    }

    function SwarmToggle({ ctx, sessionId, bridge, t: fallbackT, onOpen }) {
      const t = useTranslate(ctx, fallbackT)
      const [status, setStatus] = useState('idle')
      const autoOpened = useRef(false)
      const openRef = useRef(onOpen)
      openRef.current = onOpen

      useEffect(() => {
        autoOpened.current = false
        setStatus('idle')
        if (!sessionId) return undefined
        let cancelled = false
        const tick = async () => {
          try {
            const view = await bridge.fetchSnapshot(sessionId, { slim: true })
            if (cancelled) return
            const next = view?.status ?? 'idle'
            setStatus(next)
            if (!autoOpened.current && next !== 'idle') {
              autoOpened.current = true
              openRef.current?.()
            }
          } catch {
            /* the host may be restarting */
          }
        }
        void tick()
        const timer = setInterval(tick, 12000)
        const unsubscribe = bridge.subscribe(
          (next, frameSessionId) => {
            if (cancelled || !next || typeof next !== 'object') return
            if (frameSessionId && frameSessionId !== sessionId) return
            if (next.sessionId && next.sessionId !== sessionId) return
            const nextStatus = next.status ?? 'idle'
            setStatus(nextStatus)
            if (!autoOpened.current && nextStatus !== 'idle') {
              autoOpened.current = true
              openRef.current?.()
            }
          },
          { passive: true },
        )
        return () => {
          cancelled = true
          clearInterval(timer)
          unsubscribe()
        }
      }, [bridge, sessionId])

      const active = status !== 'idle'
      return h(
        'button',
        {
          className: 'swarm-toggle-btn',
          type: 'button',
          title: t('tab'),
          onClick: () => openRef.current?.(),
          'data-active': active,
          'data-running': status === 'running',
        },
        h(MiniWhaleIcon, { size: 15 }),
        t('tab'),
      )
    }

    return {
      inject: ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight', 'uiWorkspace'],
      apply(ctx) {
        const info = {
          version: '0.2.0-whale',
          hasSlots: Boolean(ctx.slots),
          hasTabs: Boolean(ctx.sidebarRightTabs),
          hasSidebarRight: Boolean(ctx.sidebarRight),
        }
        try {
          const t = makeTranslate(ctx)
          const bridge = createBridge()
          const onOpenSession = (sessionId) => {
            if (!sessionId) return
            try {
              ctx.uiWorkspace?.openSession?.(sessionId)
            } catch (error) {
              console.warn('[swarm-mode] openSession failed', error)
            }
          }

          try {
            ctx.effect(() => {
              const style = document.createElement('style')
              style.setAttribute('data-plugin', '@shanaiardor/dsh-swarm-mode')
              style.textContent = CSS
              document.head.appendChild(style)
              return () => style.remove()
            })
          } catch {
            /* disposal is best effort */
          }

          registerTab(ctx, { t, bridge, onOpenSession })
          try {
            ctx.effect?.(() => () => bridge.dispose())
          } catch {
            /* disposal is best effort */
          }
          reportClientReady(ctx, { ...info, ok: true })
        } catch (error) {
          console.warn('[swarm-mode] client plugin failed to apply', error)
          reportClientReady(ctx, { ...info, ok: false, error: String(error?.message ?? error) })
        }
      },
    }
  },
})
