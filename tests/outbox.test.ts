// lib/outbox.ts: staging a message for the person's ok, keeping a refused
// send, clearing the entry a successful send matches, and the prompts a press
// types.
import { expect, test } from 'claude-code/testing'

import { blockedEntry, editPrompt, outboxOutput, parseStage, sendPrompt, sentBy, waiting, type OutboxOutput } from '../hooks/lib/outbox'
import { repoFromGh } from '../hooks/lib/prs'

const SEND = 'mcp__claude_ai_Slack__slack_send_message'
const JIRA = 'mcp__claude_ai_Atlassian__addCommentToJiraIssue'
const NOW = 1_796_000_000_000

const slackItem = (id: string, text: string, thread?: string, state: 'pending' | 'blocked' | 'sent' = 'pending'): OutboxOutput =>
  outboxOutput(id, '#team-x', { via: 'slack', text, channel: 'C0AR17WDTQ9', ...(thread ? { thread } : {}) }, state, NOW)

test('a staged Slack message keeps its target, text and an id the person can type', () => {
  const st = parseStage({ via: 'slack', target: '#team-x', text: 'Review please\nhttps://github.com/o/r/pull/1', channel: 'c0ar17wdtq9', thread: '1.2', why: 'approve PR', id: null }, NOW)
  if (typeof st === 'string') throw new Error(st)
  expect(st.send).toEqual({ via: 'slack', text: 'Review please\nhttps://github.com/o/r/pull/1', why: 'approve PR', channel: 'C0AR17WDTQ9', thread: '1.2' })
  expect(st.title).toBe('#team-x')
  expect(/^ob[0-9a-z]+$/.test(st.id)).toBe(true)
})

test('a restage with the same id keeps that id', () => {
  const st = parseStage({ id: 'outbox:obabc12', via: 'jira', target: 'CPLAT-1', text: 'x', issue: 'cplat-1' }, NOW)
  if (typeof st === 'string') throw new Error(st)
  expect(st.id).toBe('obabc12')
  expect(st.send.issue).toBe('CPLAT-1')
})

test('staging refuses what cannot be sent: no text, a channel name, an unknown medium', () => {
  expect(parseStage({ via: 'slack', target: '#x', text: '  ' }, NOW)).toContain('text is required')
  expect(parseStage({ via: 'slack', target: '#x', text: 'hi', channel: '#team-x' }, NOW)).toContain('Slack id')
  expect(parseStage({ via: 'email', target: 'a', text: 'hi' }, NOW)).toContain('via must be')
})

test('a refused Slack send updates the staged entry to the same thread and keeps the reason', () => {
  const staged = slackItem('ob1', 'old text', '1.2')
  const b = blockedEntry([staged], SEND, { channel_id: 'C0AR17WDTQ9', thread_ts: '1.2', message: 'new text' }, 'MESSAGE TOO LONG for a request\nShape: ...', NOW)
  expect(b?.id).toBe('outbox:ob1')
  expect(b?.detail).toBe('blocked')
  expect(b?.send.text).toBe('new text')
  expect(b?.send.reason).toBe('MESSAGE TOO LONG for a request')
})

test('a refused send with nothing staged becomes a new blocked entry', () => {
  const b = blockedEntry([], JIRA, { issueIdOrKey: 'cplat-9', commentBody: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Milo님 확인' }] }] }) }, 'BLOCKED: `Milo님`', NOW)
  expect(b?.send).toEqual({ via: 'jira', text: 'Milo님 확인\n', issue: 'CPLAT-9', reason: 'BLOCKED: `Milo님`' })
  expect(b?.detail).toBe('blocked')
})

test('other tools leave no entry', () => {
  expect(blockedEntry([], 'Read', { file_path: '/x' }, 'denied', NOW)).toBeUndefined()
})

test('a successful send clears the entry with the same text, else the only one to that thread', () => {
  const a = slackItem('a', 'first', '1.2')
  const b = slackItem('b', 'second', '1.2')
  expect(sentBy([a, b], SEND, { channel_id: 'C0AR17WDTQ9', thread_ts: '1.2', message: 'second' })).toEqual(['outbox:b'])
  expect(sentBy([a, b], SEND, { channel_id: 'C0AR17WDTQ9', thread_ts: '1.2', message: 'edited by hand' })).toEqual([])
  expect(sentBy([a], SEND, { channel_id: 'C0AR17WDTQ9', thread_ts: '1.2', message: 'edited by hand' })).toEqual(['outbox:a'])
  // a top-level message is not a reply in that thread
  expect(sentBy([a], SEND, { channel_id: 'C0AR17WDTQ9', message: 'first' })).toEqual([])
})

test('a gh comment on the staged PR clears it', () => {
  const g = outboxOutput('g', 'sendbird/ops-k8s#12', { via: 'github', text: 'LGTM after the rename', repo: 'sendbird/ops-k8s', number: 12 }, 'pending', NOW)
  expect(sentBy([g], 'Bash', { command: 'gh pr comment 12 --repo sendbird/ops-k8s --body "LGTM after the rename"' }, repoFromGh)).toEqual(['outbox:g'])
  expect(sentBy([g], 'Bash', { command: 'gh pr comment 13 --repo sendbird/ops-k8s --body "x"' }, repoFromGh)).toEqual([])
  expect(sentBy([g], 'Bash', { command: 'gh pr comment 12 --repo sendbird/other --body "x"' }, repoFromGh)).toEqual([])
})

test('sent entries no longer wait; the prompts name the id and target', () => {
  const s = slackItem('s', 'done', undefined, 'sent')
  const p = slackItem('p', 'todo')
  expect([s, p].filter(waiting).map((o) => o.id)).toEqual(['outbox:p'])
  expect(sendPrompt(p)).toBe('보내: outbox p (#team-x) — 보여 준 전문 그대로 보내.')
  expect(editPrompt(p, ' 더 짧게 ')).toBe('수정: outbox p (#team-x) — 더 짧게')
})
