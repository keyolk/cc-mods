// Messages waiting to go out to other people: Slack, Jira comments, GitHub
// comments. The person approves every outward message after reading its full
// text (harness sb/skills/_shared/slack-send-preview.md); the preview used to
// live only in the transcript, where it scrolled away and nobody could see
// what was still waiting (2026-12-03). Now each one is an Output of kind
// `outbox`: Now › Needs you lists this session's with their text and a send
// button, and In/Out lists them (all sessions' under "all today").
//
// Two ways in:
//   1. the `outbox` tool: the session stages the exact text it will send once
//      the person approves, instead of only printing it;
//   2. a send a guard refused (session policy, message brevity): the text it
//      tried is kept, with the first line of the refusal.
// Out: the matching send succeeds (same channel and thread, same Jira issue,
// same PR/issue number), or the person dismisses it.
//
// Pure: register.ts makes the calls and keeps the outputs.

import type { Output } from './record'

export type OutboxVia = 'slack' | 'jira' | 'github' | 'other'
export type OutboxState = 'pending' | 'blocked' | 'sent'

export type OutboxSend = {
  via: OutboxVia
  text: string
  why?: string // what the reader must do or know, one line
  channel?: string // Slack channel id
  thread?: string // Slack thread ts
  issue?: string // Jira key
  repo?: string // owner/name
  number?: number // PR or issue number
  reason?: string // why a guard refused it (blocked)
}

export type OutboxOutput = Output & { kind: 'outbox'; detail: OutboxState; send: OutboxSend }

export const OUTBOX_TOOL = {
  name: 'outbox',
  description:
    'Stage a message for another person (Slack, a Jira comment, a GitHub comment) that you will send only after the person approves its exact text (cc-mods). ' +
    'Call it with the final text whenever you show a message for approval, instead of leaving it only in your reply: the cockpit lists it under Now › Needs you with a send button, and In/Out keeps it until it goes out. ' +
    'Calling again with the same id replaces that message (after an edit the person asked for). ' +
    'When the person answers "보내: outbox <id>", send exactly the staged text to the staged target with the real tool; the entry clears itself when that send succeeds. ' +
    '"수정: outbox <id> — <notes>" means rewrite it per the notes and stage it again with the same id. ' +
    'via: slack | jira | github | other. target: who reads it, as the person would say it (#channel, a thread, CPLAT-123, owner/repo#12). ' +
    'For slack give channel (id, C…/D…/G…) and thread (ts) when it is a reply; for jira give issue; for github give repo and number. why: what the reader must do or know, one line.',
  inputSchema: {
    type: 'object',
    properties: {
      id: { type: ['string', 'null'] },
      via: { type: 'string', enum: ['slack', 'jira', 'github', 'other'] },
      target: { type: 'string' },
      text: { type: 'string' },
      why: { type: ['string', 'null'] },
      channel: { type: ['string', 'null'] },
      thread: { type: ['string', 'null'] },
      issue: { type: ['string', 'null'] },
      repo: { type: ['string', 'null'] },
      number: { type: ['number', 'null'] },
    },
    required: ['via', 'target', 'text'],
  },
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() && v.trim() !== 'null' ? v.trim() : undefined)

// A short id the person can read in a prompt: time plus a hash of the target.
export function outboxId(seed: string, now: number): string {
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return 'ob' + (now % 1_000_000).toString(36) + (h % 1296).toString(36).padStart(2, '0')
}

export function outboxOutput(id: string, title: string, send: OutboxSend, state: OutboxState, at: number, url?: string): OutboxOutput {
  return { id: 'outbox:' + id, kind: 'outbox', title, at, detail: state, send, ...(url ? { url } : {}) }
}

export const outboxKey = (o: Pick<Output, 'id'>) => o.id.replace(/^outbox:/, '')

export function isOutbox(o: Output): o is OutboxOutput {
  return o.kind === 'outbox' && typeof (o as OutboxOutput).send?.text === 'string'
}

// Waiting on the person: staged or refused, not yet sent.
export const waiting = (o: Output): o is OutboxOutput => isOutbox(o) && o.detail !== 'sent'

// The tool's call: the entry to keep, or why it was refused.
export function parseStage(e: Record<string, unknown>, now: number): { id: string; title: string; send: OutboxSend } | string {
  const via = str(e.via)
  if (via !== 'slack' && via !== 'jira' && via !== 'github' && via !== 'other') return 'via must be slack, jira, github or other'
  const target = str(e.target)
  const text = typeof e.text === 'string' ? e.text.replace(/\s+$/, '') : ''
  if (!target) return 'target is required: who reads it (#channel, CPLAT-123, owner/repo#12)'
  if (!text.trim()) return 'text is required: the exact message, in full'
  const channel = str(e.channel)?.toUpperCase()
  if (via === 'slack' && channel && !/^[CDG][A-Z0-9]{6,}$/.test(channel)) return 'channel must be a Slack id (C…, D…, G…), not a name'
  const number = typeof e.number === 'number' && Number.isFinite(e.number) ? Math.trunc(e.number) : undefined
  const send: OutboxSend = {
    via,
    text,
    ...(str(e.why) ? { why: str(e.why) } : {}),
    ...(channel ? { channel } : {}),
    ...(str(e.thread) ? { thread: str(e.thread) } : {}),
    ...(str(e.issue) ? { issue: str(e.issue)!.toUpperCase() } : {}),
    ...(str(e.repo) ? { repo: str(e.repo) } : {}),
    ...(number !== undefined ? { number } : {}),
  }
  const id = str(e.id)?.replace(/^outbox:/, '') ?? outboxId(via + target + text.slice(0, 40), now)
  if (!/^[\w-]{1,40}$/.test(id)) return 'id must be the one a previous outbox call returned'
  return { id, title: target, send }
}

const SLACK_SEND = /^mcp__claude_ai_Slack__slack_(send_message|send_message_draft|schedule_message)$/
const JIRA_COMMENT = /(addCommentToJiraIssue|addOrEditJiraIssueComment)$/

const norm = (s: string) => s.replace(/\s+/g, ' ').trim()

function jiraText(v: unknown): string {
  if (typeof v === 'string') {
    const t = v.trim()
    if (t.startsWith('{') && t.includes('"type"')) {
      try {
        return jiraText(JSON.parse(t))
      } catch {
        return v
      }
    }
    return v
  }
  if (Array.isArray(v)) return v.map(jiraText).join('')
  if (v && typeof v === 'object') {
    const n = v as { type?: string; text?: string; content?: unknown }
    if (n.type === 'text') return n.text ?? ''
    return jiraText(n.content ?? []) + (n.type === 'paragraph' ? '\n' : '')
  }
  return ''
}

// What a Slack send or Jira comment call would post, as an outbox entry.
export function fromCall(tool: string, input: Record<string, unknown>): { title: string; send: OutboxSend } | undefined {
  if (SLACK_SEND.test(tool)) {
    const channel = str(input.channel_id)?.toUpperCase()
    const text = typeof input.message === 'string' ? input.message : typeof input.text === 'string' ? input.text : ''
    if (!channel || !text.trim()) return undefined
    const thread = str(input.thread_ts)
    return { title: (thread ? 'thread in ' : '') + channel, send: { via: 'slack', text, channel, ...(thread ? { thread } : {}) } }
  }
  if (JIRA_COMMENT.test(tool)) {
    const issue = str(input.issueIdOrKey ?? input.issueKey)?.toUpperCase()
    const text = jiraText(input.commentBody ?? input.comment ?? input.body)
    if (!issue || !text.trim()) return undefined
    return { title: issue, send: { via: 'jira', text, issue } }
  }
  return undefined
}

// A send a guard refused: the entry it leaves (staged one updated, else new).
export function blockedEntry(items: readonly OutboxOutput[], tool: string, input: Record<string, unknown>, deny: string, now: number): OutboxOutput | undefined {
  const call = fromCall(tool, input)
  if (!call) return undefined
  const reason = deny.split('\n').find((l) => l.trim())?.trim().slice(0, 200)
  const have = matching(items, call.send)
  if (have) return { ...have, detail: 'blocked', send: { ...have.send, text: call.send.text, ...(reason ? { reason } : {}) } }
  return outboxOutput(outboxId(call.title + call.send.text.slice(0, 40), now), call.title, { ...call.send, ...(reason ? { reason } : {}) }, 'blocked', now)
}

// The waiting entry a send goes to: same text first, else the only one with
// the same destination.
function matching(items: readonly OutboxOutput[], s: OutboxSend): OutboxOutput | undefined {
  const same = items.filter((o) => o.detail !== 'sent' && o.send.via === s.via && sameDest(o.send, s))
  return same.find((o) => norm(o.send.text) === norm(s.text)) ?? (same.length === 1 ? same[0] : undefined)
}

function sameDest(a: OutboxSend, b: OutboxSend): boolean {
  if (a.via === 'slack') return !!a.channel && a.channel === b.channel && (a.thread ?? '') === (b.thread ?? '')
  if (a.via === 'jira') return !!a.issue && a.issue === b.issue
  if (a.via === 'github') return a.number !== undefined && a.number === b.number && (!a.repo || !b.repo || a.repo.toLowerCase() === b.repo.toLowerCase())
  return false
}

// Ids of the entries a successful call sent.
export function sentBy(items: readonly OutboxOutput[], tool: string, input: Record<string, unknown>, repoOf?: (command: string) => string | undefined): string[] {
  const call = fromCall(tool, input)
  if (call) {
    const m = matching(items, call.send)
    return m ? [m.id] : []
  }
  if (tool === 'Bash' && typeof input.command === 'string') {
    const c = input.command
    const n =
      /\bgh\s+(?:pr|issue)\s+(?:comment|review)\s+(\d+)\b/.exec(c)?.[1] ??
      /\bgh\s+api\b[^|;&]*?\/(?:issues|pulls)\/(\d+)\/(?:comments|reviews)\b/.exec(c)?.[1]
    if (!n) return []
    const send: OutboxSend = { via: 'github', text: '', number: Number(n), ...(repoOf?.(c) ? { repo: repoOf(c) } : {}) }
    const same = items.filter((o) => o.detail !== 'sent' && o.send.via === 'github' && sameDest(o.send, send))
    return same.length === 1 ? [same[0]!.id] : same.filter((o) => c.includes(norm(o.send.text).slice(0, 60))).map((o) => o.id)
  }
  return []
}

// What a press on the cockpit's buttons types for the person.
export function sendPrompt(o: OutboxOutput): string {
  return '보내: outbox ' + outboxKey(o) + ' (' + o.title + ') — 보여 준 전문 그대로 보내.'
}

export function editPrompt(o: OutboxOutput, notes: string): string {
  return '수정: outbox ' + outboxKey(o) + ' (' + o.title + ') — ' + notes.trim()
}

// One line for In/Out and the Needs you head.
export function outboxLine(o: OutboxOutput): string {
  const where = o.send.via === 'slack' ? 'Slack' : o.send.via === 'jira' ? 'Jira' : o.send.via === 'github' ? 'GitHub' : 'message'
  const state = o.detail === 'blocked' ? 'blocked' + (o.send.reason ? ': ' + o.send.reason : '') : o.detail === 'sent' ? 'sent' : 'waiting for your ok'
  return where + ' · ' + state
}
