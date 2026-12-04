// The data tool (hooks/lib/data.ts): what it accepts, and the CSV it gives
// easel to chart. Plus the Usage tab's taller trend (lib/usage.ts columns,
// trendSummary). No engine.
import { expect, test } from 'claude-code/testing'

import { DATASETS, DATA_TOOL, csv, dataTable, localTime, parseDataAsk, type DataSources } from '../hooks/lib/data'
import { columns, trendSummary, type Usage } from '../hooks/lib/usage'

const T0 = Date.UTC(2026, 11, 4, 9, 0) / 1000
const NOW = (T0 + 3600) * 1000

const usage: Usage = {
  requests: 5,
  totals: { input: 10, output: 900, cache_read: 50, cache_create: 5 },
  accounts: [],
  models: [],
  bucket_seconds: 300,
  trend: [
    { start: T0 - 300, requests: 0, output: 0 },
    { start: T0, requests: 3, output: 600, input: 6, cache_read: 30, cache_create: 5, by_model: { 'claude-opus-5-5': { requests: 2, output: 500, input: 4, cache_read: 20 }, 'claude-haiku-5-5': { requests: 1, output: 100, input: 2, cache_read: 10 } } },
    { start: T0 + 300, requests: 2, output: 300, input: 4, cache_read: 20, cache_create: 0 },
  ],
}

const src = (over: Partial<DataSources> = {}): DataSources => ({ usage, quota: [], agents: [], turns: [], now: NOW, ...over })

test('data: the tool names every dataset, defaults the window, and refuses what it does not know', () => {
  expect(DATA_TOOL.inputSchema.properties.dataset.enum).toEqual([...DATASETS])
  expect(DATA_TOOL.description).toContain('mcp__easel__chart')
  expect(parseDataAsk({ dataset: 'usage' })).toEqual({ dataset: 'usage', window: 'session' })
  // A strict gateway fills the unused field with null.
  expect(parseDataAsk({ dataset: 'agents', window: null })).toEqual({ dataset: 'agents', window: 'session' })
  expect(parseDataAsk({ dataset: 'usage', window: '1h' })).toEqual({ dataset: 'usage', window: '1h' })
  expect(parseDataAsk({ dataset: 'cost' })).toContain('dataset must be')
  expect(parseDataAsk({ dataset: 'usage', window: '2d' })).toContain('window must be')
})

test('data: usage is one row per bucket from the first busy one, times local and zoneless', () => {
  const t = dataTable({ dataset: 'usage', window: 'session' }, src()) as { csv: string; rows: number }
  const lines = t.csv.split('\n')
  expect(lines[0]).toBe('time,requests,output,input,cache_read,cache_write')
  expect(t.rows).toBe(2)
  expect(lines[1]).toBe(localTime(T0 * 1000) + ',3,600,6,30,5')
  expect(localTime(T0 * 1000)).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d$/)
  // A fixed window keeps its leading empty buckets: they are part of the hour.
  expect((dataTable({ dataset: 'usage', window: '1h' }, src()) as { rows: number }).rows).toBe(3)
})

test('data: the per-model split is long form, busiest first in each bucket, without the claude- prefix', () => {
  const t = dataTable({ dataset: 'usage-by-model', window: 'session' }, src()) as { csv: string }
  expect(t.csv.split('\n')).toEqual(['time,model,output,requests', localTime(T0 * 1000) + ',opus-5-5,500,2', localTime(T0 * 1000) + ',haiku-5-5,100,1'])
  expect(dataTable({ dataset: 'usage-by-account', window: 'session' }, src())).toContain('PR #267')
})

test('data: agents and turns carry their seconds, and a running one counts up to now', () => {
  const started = NOW - 90_000
  const t = dataTable({ dataset: 'agents', window: 'session' }, src({ agents: [{ id: 'a', toolUseId: 'u', type: 'Explore', description: 'find, "the" hook', prompt: '', status: 'running', startedAt: started, tools: 4, kind: 'agent' }] })) as { csv: string }
  expect(t.csv.split('\n')[1]).toBe('"find, ""the"" hook",Explore,agent,running,90,0,4,' + localTime(started))
  const turns = dataTable({ dataset: 'turns', window: 'session' }, src({ turns: [{ turnId: 't', text: 'chart\nit', at: NOW - 30_000, endedAt: NOW - 10_000, tools: { Bash: 2, Read: 1 } }] })) as { csv: string }
  expect(turns.csv.split('\n')[1]).toBe(localTime(NOW - 30_000) + ',20,3,chart it')
})

test('data: nothing to chart is said in words, not as an empty table', () => {
  expect(dataTable({ dataset: 'usage', window: 'session' }, src({ usage: undefined }))).toContain('no requests')
  expect(dataTable({ dataset: 'quota', window: 'session' }, src())).toContain('no quota')
  expect(dataTable({ dataset: 'jev', window: 'session' }, src())).toContain('no Jev')
  expect(dataTable({ dataset: 'agents', window: 'session' }, src())).toContain('no subagents')
  expect(csv(['a'], [])).toBe('a')
})

test('usage: columns are three rows in eighths, an empty bucket blank, a small one still drawn', () => {
  const [top, mid, bot] = columns([0, 24, 12, 1], 3)
  expect(top).toBe(' █  ')
  expect(mid).toBe(' █▄ ')
  expect(bot).toBe(' ██▁')
  expect(columns([0, 0], 2)).toEqual(['  ', '  '])
})

test('usage: the trend summary names the peak and when, the latest, the mean and the total', () => {
  const s = trendSummary([2, 9, 4], [T0, T0 + 300, T0 + 600], String, (ms: number) => String(ms / 1000 - T0))
  expect(s).toEqual({ peak: 'max 9 at 300', last: 'last 4 · mean 5', total: 'total 15' })
  expect(trendSummary([], [], String, String)).toEqual({ peak: '', last: '', total: '' })
})
