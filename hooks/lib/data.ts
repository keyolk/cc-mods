// What cc-mods knows about this session, as tables the model can chart: the
// `data` tool. The cockpit draws these numbers in a narrow pane; the
// conversation can draw them larger through easel (`mcp__easel__chart`),
// which charts the tool result just before its call when it is left without
// `data`. So every dataset is one CSV with a header, times written as local
// "YYYY-MM-DD HH:MM" (easel shows a time that names no zone as written) and
// one column per number, so easel finds x and y without being told twice.
//
// Pure: register.ts reads ccproxy, Jev and the atoms, then calls toCsv here.

import type { AgentNode, TurnRecord } from './record'
import type { JevUsage, Quota, Usage } from './usage'

export const DATASETS = ['usage', 'usage-by-model', 'usage-by-account', 'quota', 'jev', 'agents', 'turns'] as const
export type Dataset = (typeof DATASETS)[number]

export const DATA_WINDOWS = ['1h', '6h', 'session'] as const
export type DataWindow = (typeof DATA_WINDOWS)[number]

export const DATA_TOOL = {
  name: 'data',
  description:
    'This session\'s numbers as a CSV table, from cc-mods: chart them with mcp__easel__chart right after, leaving its data out so it charts this result. ' +
    'dataset: usage (ccproxy tokens and requests per time bucket), usage-by-model and usage-by-account (the same output split, one row per bucket and name: chart with by), ' +
    'quota (each account\'s quota windows, percent left), jev (the hooks\' Jev calls and cost per hour, last 24h), ' +
    'agents (this session\'s subagents and background tasks: seconds, tokens, tool calls), turns (each request: seconds and tool calls). ' +
    'window, for the usage datasets: 1h (5m buckets), 6h (30m buckets) or session (the whole session, the default). ' +
    'Times are local, written without a zone. Only usage and jev come in even time steps, so only they suit form columns; agents and turns are events at uneven times: chart them as bars over agent or prompt, or as a line. quota has no times: chart it as bars over account, by window. ' +
    'Use it when the person asks how this session used tokens, accounts, models, agents or time, or for a chart of any of them.',
  inputSchema: {
    type: 'object',
    properties: {
      dataset: { type: 'string', enum: [...DATASETS] },
      window: { type: ['string', 'null'], enum: [...DATA_WINDOWS, null] },
    },
    required: ['dataset'],
  },
}

export type DataAsk = { dataset: Dataset; window: DataWindow }

// The call's arguments arrive spread on the event, as status's do; a strict
// gateway fills what does not apply with null.
export function parseDataAsk(e: Record<string, unknown>): DataAsk | string {
  const d = e.dataset
  if (typeof d !== 'string' || !(DATASETS as readonly string[]).includes(d)) return 'dataset must be one of ' + DATASETS.join(', ')
  const w = e.window
  if (w === undefined || w === null || w === '') return { dataset: d as Dataset, window: 'session' }
  if (typeof w !== 'string' || !(DATA_WINDOWS as readonly string[]).includes(w)) return 'window must be one of ' + DATA_WINDOWS.join(', ')
  return { dataset: d as Dataset, window: w as DataWindow }
}

// Local wall time, minutes: easel reads it as ISO 8601 and shows it as written.
export function localTime(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

// One CSV field: quoted when it holds a comma, a quote or a line break.
function field(v: string | number | undefined): string {
  if (v === undefined) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : ''
  const s = v.replace(/\s+/g, ' ').trim()
  return /[",]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

export function csv(header: readonly string[], rows: readonly (string | number | undefined)[][]): string {
  return [header.join(','), ...rows.map((r) => r.map(field).join(','))].join('\n')
}

// The whole-session window starts at its first busy bucket, as the Usage tab
// draws it: ccproxy sizes buckets to cover the session, and the leading ones
// are before it began.
function busy(u: Usage, window: DataWindow): Usage['trend'] {
  if (window !== 'session') return u.trend
  const lead = u.trend.findIndex((b) => b.requests > 0)
  return lead > 0 ? u.trend.slice(lead) : u.trend
}

function split(trend: Usage['trend'], by: 'by_model' | 'by_account', name: string): string {
  const rows: (string | number)[][] = []
  for (const b of trend)
    for (const [n, s] of Object.entries(b[by] ?? {}).sort((x, y) => y[1].output - x[1].output)) rows.push([localTime(b.start * 1000), n.replace(/^claude-/, ''), s.output, s.requests])
  return csv(['time', name, 'output', 'requests'], rows)
}

export type DataSources = {
  usage?: Usage
  quota: readonly Quota[]
  jev?: JevUsage
  agents: readonly AgentNode[]
  turns: readonly TurnRecord[]
  now: number
}

// The table for one ask, or why there is none (what the model tells the person).
export function dataTable(ask: DataAsk, s: DataSources): { csv: string; rows: number } | string {
  const out = (text: string) => ({ csv: text, rows: text.split('\n').length - 1 })
  switch (ask.dataset) {
    case 'usage':
    case 'usage-by-model':
    case 'usage-by-account': {
      if (!s.usage || !s.usage.requests) return 'no requests through ccproxy in this session yet'
      const trend = busy(s.usage, ask.window)
      if (ask.dataset === 'usage-by-model') {
        if (!trend.some((b) => b.by_model)) return 'this ccproxy has no per-model trend (needs ccproxy PR #267)'
        return out(split(trend, 'by_model', 'model'))
      }
      if (ask.dataset === 'usage-by-account') {
        if (!trend.some((b) => b.by_account)) return 'this ccproxy has no per-account trend (needs ccproxy PR #267)'
        return out(split(trend, 'by_account', 'account'))
      }
      const cache = trend.some((b) => b.cache_read !== undefined)
      const header = ['time', 'requests', 'output', 'input', ...(cache ? ['cache_read', 'cache_write'] : [])]
      return out(csv(header, trend.map((b) => [localTime(b.start * 1000), b.requests, b.output, b.input ?? 0, ...(cache ? [b.cache_read ?? 0, b.cache_create ?? 0] : [])])))
    }
    case 'quota': {
      const rows = s.quota.flatMap((q) => q.windows.map((w) => [q.name, w.label, Math.round(w.left), w.resetAt ? localTime(w.resetAt * 1000) : undefined, q.state]))
      if (!rows.length) return 'no quota readings from cco or ccproxy'
      return out(csv(['account', 'window', 'left_pct', 'resets', 'state'], rows))
    }
    case 'jev': {
      if (!s.jev?.hours.length) return 'no Jev calls recorded (~/.claude/state/jev-usage.jsonl)'
      return out(csv(['hour', 'calls', 'cost_usd'], s.jev.hours.map((h) => [localTime(h.start * 1000), h.calls, h.cost])))
    }
    case 'agents': {
      if (!s.agents.length) return 'no subagents or background tasks in this session'
      const rows = s.agents.map((a) => [a.description || a.type, a.type, a.kind, a.status, Math.round(((a.endedAt ?? s.now) - a.startedAt) / 1000), a.tokens ?? 0, a.tools, localTime(a.startedAt)])
      return out(csv(['agent', 'type', 'kind', 'status', 'seconds', 'tokens', 'tools', 'started'], rows))
    }
    case 'turns': {
      if (!s.turns.length) return 'no requests recorded in this session yet'
      const rows = s.turns.map((t) => [localTime(t.at), Math.round(((t.endedAt ?? s.now) - t.at) / 1000), Object.values(t.tools).reduce((x, y) => x + y, 0), t.text.slice(0, 60)])
      return out(csv(['started', 'seconds', 'tools', 'prompt'], rows))
    }
  }
}
