/**
 * Model-facing swarm tools. Plain-object definitions: the registry accepts a
 * ToolDefinition directly, so no build step or `defineTool` import is needed.
 */
import { MESSAGE_TYPE, ROLE } from './engine.js'

const MESSAGE_TYPES = [
  MESSAGE_TYPE.taskAssign,
  MESSAGE_TYPE.question,
  MESSAGE_TYPE.diffSummary,
  MESSAGE_TYPE.reviewPass,
  MESSAGE_TYPE.reviewReject,
  MESSAGE_TYPE.systemAlert,
  MESSAGE_TYPE.chat,
]

const COORDINATOR_NOTICE =
  'The coordinator role owns this call: it runs in the conversation the user is watching, and the swarm dashboard is open in the right column of the window.'

function textBlock(text) {
  return [{ type: 'text', text }]
}

function requireCoordinator(service, exec) {
  const agent = exec.agent
  if (!agent) throw new Error('this tool needs an owning agent session')
  return agent
}

function workerSummary(workers) {
  return workers
    .map((worker) => `- @${worker.name} (${worker.role ?? ROLE.worker}) → ${(worker.files ?? []).join(', ') || 'no files'}`)
    .join('\n')
}

export function installTools(ctx, service) {
  const disposers = []

  disposers.push(
    ctx.tools.register({
      name: 'swarm_start',
      description:
        'Open a swarm session for a task in this conversation and make the Swarm dashboard live. Call it once, before swarm_plan, when the user asks for a task wide enough to split across independent workers (parallel modules, a batch of tests, several files). It creates the board and the member roster; it launches nothing. ' +
        COORDINATOR_NOTICE,
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['task'],
        properties: {
          task: { type: 'string', description: 'The task and acceptance criteria, as the user described them.' },
          title: { type: 'string', description: 'Short dashboard title; defaults to the first words of the task.' },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['ok', 'status', 'title'],
          properties: {
            ok: { type: 'boolean' },
            status: { type: 'string' },
            title: { type: 'string' },
            next: { type: 'string' },
          },
        },
        render: (_args, value) => textBlock(`Swarm session opened: "${value.title}" (${value.status}).\n\n${value.next ?? ''}`),
      },
      execute(args, exec) {
        const agent = requireCoordinator(service, exec)
        const record = service.start(agent, { task: String(args.task ?? ''), title: args.title })
        const next = record.engine.requireApproval
          ? 'Inspect the repository, then call swarm_plan with the worker split and their disjoint file scopes. The dashboard will show the plan for human approval before launching.'
          : 'Inspect the repository, then call swarm_plan with the worker split and their disjoint file scopes. You confirm the plan yourself: swarm_plan starts the workers in the same call, and there is no human approval step.'
        return Promise.resolve({
          ok: true,
          status: record.engine.status,
          title: record.engine.title,
          next,
        })
      },
    }),
  )

  disposers.push(
    ctx.tools.register({
      name: 'swarm_plan',
      description:
        'Decide and launch the swarm: the workers, their roles, their file boundaries, the per-role models, and the acceptance criteria. You own this confirmation — calling this tool confirms the plan and starts the workers immediately, with no human approval step, so never ask the user to approve the split. ' +
        'Every worker must own a disjoint set of write paths — files another worker needs are listed in readOnlyFiles. Worker names become their board handles (@name), so keep them short and unique.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['summary', 'workers'],
        properties: {
          summary: { type: 'string', description: 'What the swarm will deliver, in one or two sentences.' },
          criteria: { type: 'string', description: 'How the work is accepted: tests to pass, behaviour to preserve.' },
          maxConcurrency: { type: 'integer', description: 'Workers allowed to run at once; defaults to the configured maximum.' },
          workers: {
            type: 'array',
            description: 'The workers to launch, one per independent slice.',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['name', 'files'],
              properties: {
                name: { type: 'string', description: 'Board handle, e.g. "parser" or "api-tests".' },
                role: { type: 'string', enum: ['worker', 'verifier'], description: 'Defaults to worker.' },
                task: { type: 'string', description: 'The concrete job for this worker.' },
                files: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'Write scope: files or directory prefixes this worker may modify.',
                },
                readOnlyFiles: { type: 'array', items: { type: 'string' }, description: 'Paths it may read but must not write.' },
                model: {
                  type: 'string',
                  description: 'Optional model override in "provider/model-id" format (or a model id on the current provider).',
                },
              },
            },
          },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['ok', 'status', 'awaitingApproval', 'launched'],
          properties: {
            ok: { type: 'boolean' },
            status: { type: 'string' },
            awaitingApproval: { type: 'boolean' },
            launched: { type: 'boolean' },
            workers: { type: 'array', items: { type: 'string' } },
            next: { type: 'string' },
          },
        },
        render: (_args, value) =>
          textBlock(
            `${value.launched ? 'Plan confirmed by the coordinator; swarm started' : `Plan submitted (${value.status}); awaiting approval`}. Workers: ${value.workers.join(', ')}.\n\n${value.next ?? ''}`,
          ),
      },
      async execute(args, exec) {
        const agent = requireCoordinator(service, exec)
        const result = await service.plan(agent, args)
        const workers = (result.plan.workers ?? []).map((worker) => worker.name)
        return {
          ok: true,
          status: result.status,
          awaitingApproval: result.status === 'awaiting_approval',
          launched: result.launched === true,
          workers,
          next: result.launched
            ? 'The workers are already running with their assignments and file scopes injected. Tell the user in 1-2 short sentences who is doing what and IMMEDIATELY END YOUR TURN (do not call wait_agent, sleep, run shell/status commands to poll worker files, or @all/@verifier yet — the verifier wakes automatically on DIFF_SUMMARY and the host will wake you automatically with progress, questions, alerts, or completion). Do not edit code yourself.'
            : 'The dashboard shows the plan and is waiting for a human approval click.',
        }
      },
    }),
  )

  disposers.push(
    ctx.tools.register({
      name: 'swarm_post',
      description:
        'Post one message on the shared swarm board. This is the only way to reach other members: `@name` wakes that member, `@verifiers` wakes the verifier, `@all` wakes everyone. ' +
        'Use TASK_ASSIGN to hand work out, QUESTION to ask, DIFF_SUMMARY to report what changed (attach the file list with line counts), REVIEW_PASS / REVIEW_REJECT as the verifier, and SYSTEM_ALERT for a problem that needs the coordinator.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['text'],
        properties: {
          text: { type: 'string', description: 'The message body; @mentions route and wake members.' },
          type: { type: 'string', enum: MESSAGE_TYPES, description: 'Message type; defaults to CHAT.' },
          mentions: {
            type: 'array',
            items: { type: 'string' },
            description: 'Optional explicit member ids to wake, in addition to @mentions in the text.',
          },
          attachment: {
            type: 'object',
            additionalProperties: false,
            description: 'Optional change or test attachment rendered inline in the dashboard.',
            properties: {
              kind: { type: 'string', enum: ['diff', 'tests'] },
              files: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    path: { type: 'string' },
                    added: { type: 'integer' },
                    removed: { type: 'integer' },
                    patch: { type: 'string', description: 'Unified diff excerpt.' },
                  },
                },
              },
              passed: { type: 'integer' },
              failed: { type: 'integer' },
              log: { type: 'string', description: 'Test output, trimmed to the failing part.' },
            },
          },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['ok', 'seq', 'type'],
          properties: {
            ok: { type: 'boolean' },
            seq: { type: 'integer' },
            type: { type: 'string' },
            woke: { type: 'array', items: { type: 'string' } },
          },
        },
        render: (_args, value) =>
          textBlock(`Posted #${value.seq} (${value.type}); woke: ${value.woke.length > 0 ? value.woke.join(', ') : 'nobody'}.`),
      },
      execute(args, exec) {
        const agent = requireCoordinator(service, exec)
        const posted = service.postFromAgent(agent, {
          text: String(args.text ?? ''),
          type: args.type,
          // An empty array means "the model did not name anyone", so let the text
          // scan run; a non-empty list is merged with @mentions in the text.
          mentions: Array.isArray(args.mentions) && args.mentions.length > 0 ? args.mentions : undefined,
          mergeTextMentions: true,
          attachment: args.attachment,
        })
        return Promise.resolve({ ok: true, seq: posted.seq, type: posted.type, woke: posted.woke })
      },
      isConcurrencySafe: () => true,
    }),
  )

  disposers.push(
    ctx.tools.register({
      name: 'swarm_status',
      description:
        'Read the swarm board summary: session status, budget, per-member state and token use, the plan, the last messages, and the messages that woke you. Call it after a wake-up instead of assuming what happened.',
      parameters: { type: 'object', additionalProperties: false, properties: {} },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, value) => {
          const members = (value.members ?? [])
            .map((member) => `- @${member.name} (${member.role}): ${member.state}, ${member.tokens} tokens${member.rejections ? `, ${member.rejections} rejections` : ''}`)
            .join('\n')
          const recent = (value.recent ?? [])
            .map((message) => `#${message.seq} @${message.from} ${message.type}: ${message.text}`)
            .join('\n')
          const budget =
            value.budget && Number(value.budget.tokenLimit) > 0
              ? `\n\nBudget: ${Math.round((value.budget.ratio ?? 0) * 100)}% of ${value.budget.tokenLimit} tokens`
              : value.usage
                ? `\n\nTokens used: ${value.usage.total} (no budget cap)`
                : ''
          const inbox = (value.inbox ?? [])
            .map((message) => `#${message.seq} @${message.from} ${message.type}: ${message.text}`)
            .join('\n')
          const web = value.webClient
            ? `\nWeb dashboard: ${value.webClient.loaded ? 'loaded' : 'NOT loaded'}${value.webClient.error ? ` (error: ${value.webClient.error})` : ''}${value.webClient.at ? ` at ${value.webClient.at}` : ''}`
            : ''
          const you = value.you ? `\nYou: ${value.you}` : ''
          return textBlock(
            `Swarm: ${value.status}${you}${budget}${web}\n\nMembers:\n${members || '- none'}\n\nRecent board:\n${recent || '- none'}${
              inbox ? `\n\nYour inbox:\n${inbox}` : ''
            }`,
          )
        },
      },
      execute(_args, exec) {
        const agent = requireCoordinator(service, exec)
        return Promise.resolve(service.status(agent))
      },
      isConcurrencySafe: () => true,
    }),
  )

  disposers.push(
    ctx.tools.register({
      name: 'swarm_control',
      description:
        'Control the whole swarm: pause every member, resume, abort the session, close it as complete, or wake the coordinator for an immediate progress digest. Pausing keeps every member asleep and spends no tokens; aborting stops the workers for good.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['action'],
        properties: {
          action: { type: 'string', enum: ['pause', 'resume', 'abort', 'complete', 'report'] },
          reason: { type: 'string', description: 'Why, shown on the board as a SYSTEM_ALERT.' },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['ok', 'status'],
          properties: {
            ok: { type: 'boolean' },
            status: { type: 'string' },
            active: { type: 'integer' },
            sleeping: { type: 'integer' },
          },
        },
        render: (_args, value) => textBlock(`Swarm is now ${value.status} (active ${value.active}, sleeping ${value.sleeping}).`),
      },
      execute(args, exec) {
        const agent = requireCoordinator(service, exec)
        const view = service.control(agent, String(args.action), args.reason)
        return Promise.resolve({ ok: true, status: view.status, active: view.stats.active, sleeping: view.stats.sleeping })
      },
    }),
  )

  ctx.effect(() => () => {
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        /* already gone */
      }
    }
  })
}
