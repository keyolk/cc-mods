// Coordinator mode's rules (hooks/lib/coord.ts): no engine, just functions.
import { expect, test } from 'claude-code/testing'

import { adoptName, parseWindows, WINDOWS_FMT, COORD_CAPS, coordGodWanted, coordRules, DECISION_BRIEF, MCP_WAIT, CC_MODS_WT_RULE, REVIEW_REQUEST_RULE, mcpText, mcpWakes, parseMcpState, wakeWorker, who, TYPED_MS, PANES_FMT, WORKER_CAPS, adoptSlug, applyOps, autoAdopt, closeArgv, foreign, handbackWarning, released, unadopt, coordSection, current, parsePending, mergeRepos, policyArgvs, policyOf, emptyLedger, typedLately, typedNote, observe, dialogUnsure, overlaps, parseLedger, parseLimits, parsePanes, recheck, spawnRefusal, splitPlan, titleArgv, unseen, workerArgv, workerPrompt, type Change, type Ledger, type PaneSeen, type Worker } from '../hooks/lib/coord'
import { canonicalOf, parseProjects, placement, trustTarget, trustedBy } from '../hooks/lib/trust'
import { askKey, askLabel, askState, dialogFor, toolOfNotice, type Asked } from '../hooks/lib/asks'
import { publishArgv } from '../hooks/lib/tmux'
import { parseDialog } from '../hooks/lib/dialog'
import { parseHeadsUp } from '../hooks/lib/headsup'

const NOW = 1_800_000_000_000
const on = (over: Partial<Ledger> = {}): Ledger => ({ ...emptyLedger('coord-sid', 'cc-mods-d9', NOW), on: true, ...over })
const worker = (over: Partial<Worker> = {}): Worker => ({ slug: 'tmc-layout', sid: 'w1', relation: 'owned', cwd: '/w/tmc-layout', at: NOW - 120_000, state: 'working', attention: 'none', ...over })
const req = { slug: 'tmc-layout', model: 'sonnet', effort: 'medium', brief: 'do it', repoDir: '/src/tmc' }

test('coord: nothing starts while the mode is off, or beyond the limits', () => {
  expect(spawnRefusal(emptyLedger('s', 'n', NOW), req)).toContain('/coord on')
  expect(spawnRefusal(on(), req)).toBeUndefined()
  expect(spawnRefusal(on(), { ...req, slug: 'Bad Slug' })).toContain('slug')
  expect(spawnRefusal(on(), { ...req, effort: 'max' })).toContain('above the limit high')
  expect(spawnRefusal(on({ limits: { models: ['sonnet'], maxEffort: 'high', maxWorkers: 4, autoAdopt: true } }), { ...req, model: 'opus' })).toContain('not allowed')
  // A full model id counts as its alias.
  expect(spawnRefusal(on(), { ...req, model: 'claude-opus-5-5' })).toBeUndefined()
  const full = on({ limits: { models: ['sonnet'], maxEffort: 'high', maxWorkers: 1, autoAdopt: true }, workers: [worker({ slug: 'other' })] })
  expect(spawnRefusal(full, req)).toContain('already 1 workers')
  // An adopted session does not take a worker slot; an ended one frees it.
  expect(spawnRefusal({ ...full, workers: [worker({ slug: 'other', relation: 'adopted' })] }, req)).toBeUndefined()
  expect(spawnRefusal({ ...full, workers: [worker({ slug: 'other', endedAt: NOW })] }, req)).toBeUndefined()
  expect(spawnRefusal(on({ workers: [worker()] }), req)).toContain('already in the ledger')
  expect(spawnRefusal(on(), { ...req, repoDir: undefined })).toContain('repo_dir')
})

test('coord: the worker runs claude with its model, effort and session id, the brief read from its file', () => {
  const argv = workerArgv({ target: 'main:', slug: 'tmc-layout', cwd: '/w/tmc-layout', model: 'claude-sonnet-5-5', effort: 'medium', sid: 'u-1', promptFile: '/r/prompt.txt' })
  expect(argv.slice(0, 12)).toEqual(['new-window', '-d', '-P', '-F', '#{window_id} #{pane_id}', '-t', 'main:', '-n', 'w:tmc-layout', '-c', '/w/tmc-layout', 'sh'])
  expect(argv[13]).toContain('--disallowedTools AskUserQuestion')
  expect(argv[13]).toContain('--session-id "$s"')
  expect(argv.slice(14)).toEqual(['worker', 'sonnet', 'medium', 'u-1', 'tmc-layout', '/r/prompt.txt'])
  const p = workerPrompt('  fix it  ', 'cc-mods-d9', 'tmc-layout')
  expect(p.startsWith('fix it\n')).toBe(true)
  expect(p).toContain('SendMessage (to: "cc-mods-d9")')
  expect(p).toContain('READY <sha>')
  expect(p).not.toContain('coord-report')
  // Live: a worker's READY failed with "No agent named 'cc-mods-d9' is
  // reachable" (the coordinator's /tmp/cc-socks file was gone): the inbox
  // reaches it anyway.
  const fb = workerPrompt('fix it', 'cc-mods-d9', 'tmc-layout', 'python3 /p/bin/coord-report coord-sid')
  expect(fb).toContain("python3 /p/bin/coord-report coord-sid '[worker tmc-layout] <report>'")
  // Live 2026-11-19: the coordinator (god, bypassPermissions) held a worker's
  // (auto) SendMessage for an approval nobody gave, and it expired unread.
  // coord_spawn always passes the command: the inbox is the one report path.
  expect(fb).toContain('Report to it with Bash: `python3 /p/bin/coord-report coord-sid')
  expect(fb).toContain('Do not report with SendMessage')
  expect(fb).not.toContain('Report to it with SendMessage')
  // A choice for the person goes on a decision brief the office can answer,
  // tagged with the coordinator's session id so the answer comes back to it.
  const ask = workerPrompt('fix it', 'cc-mods-d9', 'tmc-layout', undefined, undefined, 'coord-sid')
  expect(ask).toContain('--coordinator coord-sid --worker tmc-layout')
  expect(ask).toContain('QUESTION <one line> — <brief path>')
  expect(ask).toContain('Only a yes/no on one small step that is easy to undo goes as a plain QUESTION')
})

test('coord: a decision brief has a cost cap, the same for the coordinator and its workers', () => {
  // The person asked that a question for them never burns many tokens.
  // keyolk/briefs#2: `brief ask --new` writes the minimal page; HTML by hand
  // only when a figure is truly needed, and then still capped.
  for (const cap of ['`brief ask --new <slug> --context "<background, at most 5 lines>"', 'about 1 KB', 'no HTML written by hand', 'not the full doc:visual-brief workflow', 'At most 4 options', 'under 100 characters', 'only when a figure is truly needed', 'at most one small inline SVG', 'under 8 KB', 'no re-telling of the research'])
    expect(DECISION_BRIEF).toContain(cap)
  expect(workerPrompt('fix', 'cc-mods-d9', 'x', undefined, undefined, 'sid')).toContain(DECISION_BRIEF)
  expect(coordSection(emptyLedger('sid', 'n', NOW), NOW)).toContain(DECISION_BRIEF)
})

test('workerPrompt: a worker on a cc-mods worktree is told how to set it up, others are not', () => {
  expect(workerPrompt('fix', 'c', 'x', undefined, { cwd: '/Users/u/worktrees/cc-mods/x', addDirs: [] })).toContain(CC_MODS_WT_RULE)
  expect(workerPrompt('fix', 'c', 'x', undefined, { cwd: '/Users/u/research/x', addDirs: [], outside: '/Users/u/worktrees/cc-mods/x' })).toContain(CC_MODS_WT_RULE)
  expect(workerPrompt('fix', 'c', 'x', undefined, { cwd: '/Users/u/worktrees/ops-k8s/x', addDirs: [] })).not.toContain(CC_MODS_WT_RULE)
  expect(workerPrompt('fix', 'c', 'x')).not.toContain(CC_MODS_WT_RULE)
})

test('coord: questions for the person are gathered and asked once; a skill that failed a worker is reported and fixed as its own task', () => {
  const w = workerPrompt('fix', 'cc-mods-d9', 'x', undefined, undefined, 'sid')
  const c = coordSection(emptyLedger('sid', 'n', NOW), NOW)
  // The office's 지휘 view shows decisions; a worker never covers it.
  expect(w).toContain('Never run `brief show`')
  // One occasion per task: open questions found early, asked together.
  expect(w).toContain('list every open question the work raises, and go on with what needs no answer')
  expect(w).toContain('one `brief ask --new` per question (a brief holds one decision), in one `QUESTION` report with every brief path')
  expect(w).toContain('Ask alone and at once only what stops the work entirely')
  expect(c).toContain('say once in chat `결정 N건 대기` with the brief paths, not a message per question')
  expect(c).toContain('Ask alone and at once only what stops a worker entirely')
  // A skill that failed: reported, not silently worked around, and fixed apart.
  expect(w).toContain('`SKILL <skill name>: <the problem in one line> — <evidence: the command and its error, or file:line>`')
  expect(w).toContain('Do not edit the skill here: fixing it is a separate task')
  expect(c).toContain('A report line `SKILL <name>: <problem> — <evidence>`')
  expect(c).toContain('use the meta:self-enhancer or meta:skill-creator skill')
  expect(c).toContain('The worker that hit it does not edit the skill')
})

test('coord: a worker is split off the coordinator\'s pane, the longer side, a third of it; too small either way, a window', () => {
  // Wide: beside it. Tall (cells are about twice as tall as wide): below it.
  expect(splitPlan(200, 50)).toEqual({ dir: '-h', size: 66 })
  expect(splitPlan(100, 60)).toEqual({ dir: '-v', size: 20 })
  // Wide but too narrow for a 60-column worker: below, when 15 rows fit.
  expect(splitPlan(150, 60)).toEqual({ dir: '-v', size: 20 })
  // 60 columns on each side is the least.
  expect(splitPlan(180, 40)).toEqual({ dir: '-h', size: 60 })
  expect(splitPlan(179, 40)).toBeUndefined()
  expect(splitPlan(120, 40)).toBeUndefined()
  expect(splitPlan(0, 0)).toBeUndefined()
  const argv = workerArgv({ target: '%42', split: { dir: '-h', size: 66 }, slug: 'tmc-layout', cwd: '/w/tmc-layout', model: 'sonnet', effort: 'medium', sid: 'u-1', promptFile: '/r/prompt.txt', addDirs: ['/r'] })
  // Detached (the person's keyboard stays), off the coordinator's pane; no
  // window name, no select-layout over the tweb panes and the cockpit.
  expect(argv.slice(0, 12)).toEqual(['split-window', '-d', '-h', '-l', '66', '-P', '-F', '#{window_id} #{pane_id}', '-t', '%42', '-c', '/w/tmc-layout'])
  expect(argv.slice(12, 14)).toEqual(['sh', '-c'])
  expect(argv.slice(15)).toEqual(['worker', 'sonnet', 'medium', 'u-1', 'tmc-layout', '/r/prompt.txt', '--add-dir=/r'])
  expect(argv).not.toContain('-n')
  // Labelled by @title: Claude Code rewrites pane_title over OSC.
  expect(titleArgv('%90', 'tmc-layout')).toEqual(['set', '-p', '-t', '%90', '@title', 'w:tmc-layout'])
})

test('coord: close kills only the pane (or fallback window) the spawn made, never the coordinator\'s own', () => {
  const coord = { pane: '%1', window: '@1' }
  expect(closeArgv(worker({ pane: '%90', window: '@1', made: { kind: 'pane', pane: '%90', window: '@1' } }), coord)).toEqual(['kill-pane', '-t', '%90'])
  // The session moved elsewhere since (pane/window follow it): the recorded pane is still the one.
  expect(closeArgv(worker({ pane: '%77', window: '@7', made: { kind: 'pane', pane: '%90', window: '@1' } }), coord)).toEqual(['kill-pane', '-t', '%90'])
  expect(closeArgv(worker({ made: { kind: 'window', pane: '%91', window: '@9' } }), coord)).toEqual(['kill-window', '-t', '@9'])
  // Never the coordinator's pane, nor the window it is in.
  expect(closeArgv(worker({ made: { kind: 'pane', pane: '%1', window: '@1' } }), coord)).toBeUndefined()
  expect(closeArgv(worker({ made: { kind: 'window', pane: '%91', window: '@1' } }), coord)).toBeUndefined()
  expect(closeArgv(worker({ made: { kind: 'pane', pane: '', window: '@1' } }), coord)).toBeUndefined()
  // A worker from before `made` had its own window; an adopted one is not ours to kill.
  expect(closeArgv(worker({ pane: '%5', window: '@5' }), coord)).toEqual(['kill-window', '-t', '@5'])
  expect(closeArgv(worker({ pane: '%1', window: '@1' }), coord)).toBeUndefined()
  expect(closeArgv(worker({ relation: 'adopted', pane: '%5', window: '@5' }), coord)).toBeUndefined()
})

test('coord: a worker whose pane names another session is not gone while its own session is alive', () => {
  // Live: worker coord-route (pane %386, 96a4ba54) ran `claude -p`; the child
  // (8edc482b) took the pane's @cc_pane_session and the coordinator heard
  // "coord-route: its session is gone" with the worker still at work.
  const l = on({ workers: [worker({ slug: 'coord-route', sid: '96a4ba54', pane: '%386', window: '@1' })] })
  const seen = parsePanes('%386\t@1\t8edc482b\tworking\tnone\t/w/coord-route\t')
  expect(unseen(l, seen, NOW).map((w) => w.sid)).toEqual(['96a4ba54'])
  const kept = observe(l, seen, NOW, new Set(['96a4ba54']))
  expect(kept.changes).toEqual([])
  expect(kept.ledger.workers[0]!.endedAt).toBeUndefined()
  expect(kept.ledger.workers[0]!.pane).toBe('%386')
  // Its session really ended: gone, once, on the second tick that misses it.
  const once = observe(l, seen, NOW, new Set())
  expect(once.changes).toEqual([])
  const gone = observe(once.ledger, seen, NOW + 10_000, new Set())
  expect(gone.changes.map((c) => c.text)).toEqual(['coord-route: its session is gone (pane closed or claude exited)'])
  // Just started, or already ended: not asked about.
  expect(unseen(on({ workers: [worker({ at: NOW - 5_000 }), worker({ slug: 'b', sid: 'w2', endedAt: NOW })] }), [], NOW)).toEqual([])
})

test('coord: one tick that sees no worker is not gone; two in a row are', () => {
  // Live (2026-11-10 20:16): after a reload, one tick found no pane and no
  // live claude for all 22 workers, every one alive. The owned ones came
  // back as adopted (auto), so coord_close handed them back instead of
  // closing their panes and worktrees.
  const l = on({ workers: [worker(), worker({ slug: 'b', sid: 'w2', relation: 'adopted', auto: true })] })
  const both = parsePanes('%1\t@1\tw1\tworking\tnone\t/w/tmc-layout\t\n%2\t@2\tw2\tworking\tnone\t/w/b\t')
  const miss = observe(l, [], NOW)
  expect(miss.changes).toEqual([])
  expect(miss.ledger.workers.map((w) => [w.endedAt, w.missed])).toEqual([[undefined, 1], [undefined, 1]])
  // Seen again: the miss is forgotten.
  const seen = observe(miss.ledger, both, NOW + 10_000)
  expect(seen.ledger.workers.map((w) => w.missed)).toEqual([undefined, undefined])
  expect(observe(seen.ledger, [], NOW + 20_000).changes).toEqual([])
  // A live claude found for it also forgets the miss.
  expect(observe(miss.ledger, [], NOW + 10_000, new Set(['w1', 'w2'])).ledger.workers.map((w) => w.missed)).toEqual([undefined, undefined])
  // Two misses in a row: gone.
  const gone = observe(miss.ledger, [], NOW + 10_000)
  expect(gone.changes.map((c) => c.kind)).toEqual(['gone', 'gone'])
  expect(gone.ledger.workers.every((w) => w.endedAt === NOW + 10_000 && w.goneAt === NOW + 10_000)).toBe(true)
})

test('coord: a worker taken for gone whose session a pane names again is taken back as it was, owned stays owned', () => {
  const made = { kind: 'pane' as const, pane: '%9', window: '@3' }
  const gone = on({ workers: [worker({ made, worktree: '/w/tmc-layout', endedAt: NOW - 5_000, goneAt: NOW - 5_000 })] })
  const seen = parsePanes('%9\t@3\tw1\tworking\tnone\t/w/tmc-layout\t')
  // autoAdopt leaves it to observe: no second record, no adoption.
  expect(autoAdopt(gone, seen, new Map(), new Set(), NOW).adopted).toEqual([])
  const r = observe(gone, seen, NOW)
  expect(r.changes.map((c) => c.text)).toEqual(['tmc-layout: its session is back (taken for gone, it was alive)'])
  const w = r.ledger.workers[0]!
  expect([w.relation, w.endedAt, w.goneAt, w.worktree, w.made]).toEqual(['owned', undefined, undefined, '/w/tmc-layout', made])
  // The gone wake still queued is no longer true; the back one is.
  const gc = { slug: 'tmc-layout', sid: 'w1', kind: 'gone' as const, text: 'tmc-layout: its session is gone (pane closed or claude exited)', wake: true }
  expect(current(gc, gone, NOW)).toBe(true)
  expect(current(gc, r.ledger, NOW)).toBe(false)
  expect(current({ ...gc, kind: 'back' }, r.ledger, NOW)).toBe(true)
  expect(recheck('[coord] ' + gc.text, r.ledger, NOW, new Map())).toBeUndefined()
  // Closed (coord_close) or released: no goneAt, never taken back.
  const closed = on({ workers: [worker({ endedAt: NOW - 5_000 })] })
  expect(observe(closed, seen, NOW).changes).toEqual([])
  // A newer record for the same session is live: the old one stays ended.
  const twice = on({ workers: [worker({ endedAt: NOW - 5_000, goneAt: NOW - 5_000 }), worker({ slug: 'w1-again', relation: 'adopted', auto: true })] })
  expect(observe(twice, seen, NOW).ledger.workers.map((x) => !!x.endedAt)).toEqual([true, false])
  // Respawned under the same slug meanwhile: the old record stays ended, and
  // its session is adopted under a slug of its own, not taken back beside it.
  const respawned = on({ workers: [worker({ endedAt: NOW - 50_000, goneAt: NOW - 50_000 }), worker({ sid: 'w9', at: NOW - 40_000 })] })
  expect(observe(respawned, seen, NOW).ledger.workers.filter((x) => !x.endedAt).map((x) => x.sid)).toEqual(['w9'])
  const adopted = autoAdopt(respawned, seen, new Map([['w1', 'tmc-layout']]), new Set(), NOW).adopted
  expect(adopted.map((x) => [x.sid, x.relation])).toEqual([['w1', 'adopted']])
  expect(adopted[0]!.slug).not.toBe('tmc-layout')
})

test('coord: the watch wakes the coordinator for a question, a finished turn and an exit; the person typing is recorded, not told', () => {
  const l = on({ workers: [worker(), worker({ slug: 'b', sid: 'w2' }), worker({ slug: 'c', sid: 'w3' }), worker({ slug: 'fresh', sid: 'w4', at: NOW - 5_000 })] })
  const seen = parsePanes(['%1\t@1\tw1\tworking\task\t/w/tmc-layout\t', '%2\t@2\tw2\tdone\tnone\t/w/b\t' + Math.floor((NOW - 1000) / 1000), ''].join('\n'))
  // c is missed once already: this tick is its second.
  const { ledger, changes } = observe({ ...l, workers: l.workers.map((w) => (w.sid === 'w3' ? { ...w, missed: 1 } : w)) }, seen, NOW)
  expect(changes.map((c) => c.slug)).toEqual(['tmc-layout', 'b', 'c'])
  expect(changes[0]!.text).toContain('waiting on an answer')
  expect(changes[1]!.text).toContain('finished its turn')
  expect(changes[2]!.text).toContain('gone')
  expect(changes.some((c) => /send it nothing|typing/.test(c.text))).toBe(false)
  // Just started and not yet published: not counted gone.
  expect(ledger.workers.find((w) => w.slug === 'fresh')!.endedAt).toBeUndefined()
  expect(ledger.workers.find((w) => w.slug === 'c')!.endedAt).toBe(NOW)
  const b = ledger.workers.find((w) => w.slug === 'b')!
  expect(b.typedAt).toBe(NOW - 1000)
  expect(typedLately(b, NOW)).toBe(true)
  expect(typedLately(b, NOW + TYPED_MS)).toBe(false)
  // Seen again unchanged: nothing new to say.
  expect(observe(ledger, seen, NOW + 10_000).changes).toEqual([])
})

test('coord: sessions already in a directory or the repository around it are found', () => {
  const seen = parsePanes(['%1\t@1\ts1\tdone\tnone\t/src/tmc', '%2\t@2\ts2\tdone\tnone\t/src/tmc/crates', '%3\t@3\ts3\tdone\tnone\t/src/tmcx', '%4\t@4\tcoord-sid\tdone\tnone\t/src/tmc'].join('\n'))
  expect(overlaps(seen, on(), '/src/tmc/').map((s) => s.sid)).toEqual(['s1', 's2'])
})

test('coord: a session in a parent directory is not in the repository; one in its worktree is', () => {
  // Live: a spawn in ~/src/keyolk/briefs named 13 sessions sitting in ~ and
  // one in ~/src as "other live sessions in this repository".
  const seen = parsePanes(['%1\t@1\thome\tdone\tnone\t/Users/g', '%2\t@2\tsrc\tdone\tnone\t/Users/g/src', '%3\t@3\twt\tdone\tnone\t/Users/g/worktrees/briefs/old', '%4\t@4\tsub\tdone\tnone\t/Users/g/src/keyolk/briefs/docs', '%5\t@5\tother\tdone\tnone\t/Users/g/worktrees/tmc/x'].join('\n'))
  const of = new Map([['/Users/g/worktrees/briefs/old', '/Users/g/src/keyolk/briefs/.git'], ['/Users/g/src/keyolk/briefs/docs', '/Users/g/src/keyolk/briefs/.git'], ['/Users/g/worktrees/tmc/x', '/Users/g/src/tmc/.git']])
  expect(overlaps(seen, on(), '/Users/g/src/keyolk/briefs', { common: '/Users/g/src/keyolk/briefs/.git', of }).map((s) => s.sid)).toEqual(['wt', 'sub'])
  // Git unknown: only the directory and what is under it.
  expect(overlaps(seen, on(), '/Users/g/src/keyolk/briefs').map((s) => s.sid)).toEqual(['sub'])
})

test('coord: an approval the auto classifier settles between ticks is neither a question nor a finished turn', () => {
  // Live: a worker read code; its Bash call was an ask the classifier
  // allowed, and the pane showed waiting/action. The watch said "finished
  // its turn".
  const l = on({ workers: [worker()] })
  const asking = parsePanes('%1\t@1\tw1\twaiting\taction\t/w/tmc-layout\t')
  const first = observe(l, asking, NOW)
  expect(first.changes).toEqual([])
  // Settled by the next tick: nothing.
  expect(observe(first.ledger, parsePanes('%1\t@1\tw1\tworking\tnone\t/w/tmc-layout\t'), NOW + 10_000).changes).toEqual([])
  // Still asking a tick later: the person's dialog. Once.
  const second = observe(first.ledger, asking, NOW + 10_000)
  expect(second.changes.map((c) => c.text)).toEqual(['tmc-layout (pane %1, window @1): waiting on an approval in its pane'])
  expect(observe(second.ledger, asking, NOW + 20_000).changes).toEqual([])
  // The turn's real end is still seen after it.
  const done = observe(second.ledger, parsePanes('%1\t@1\tw1\tdone\tnone\t/w/tmc-layout\t'), NOW + 30_000)
  expect(done.changes.map((c) => c.text)).toEqual(['tmc-layout: finished its turn'])
})

test('coord: a worker that declared blocked (any kind) or done, with no call pending, is not told as waiting on an approval', () => {
  // Live 2026-11-12: a Heads up band made turn_question.py call the turn an
  // action; the coordinator got "waiting on an approval" every few minutes.
  const asking = parsePanes('%1\t@1\tw1\twaiting\taction\t/w/tmc-layout\t')
  // blocked:auth too (live 2026-11-16, common-gw: `aws sso login` declared,
  // "waiting on an approval" told, no dialog on its screen), and permission.
  for (const status of [{ state: 'blocked', kind: 'question', at: NOW }, { state: 'blocked', kind: 'wait', at: NOW }, { state: 'blocked', kind: 'auth', at: NOW }, { state: 'blocked', kind: 'permission', at: NOW }, { state: 'done', at: NOW }] as const) {
    let l = on({ workers: [worker({ attention: 'action', status })] })
    for (let i = 0; i < 4; i++) {
      const r = observe(l, asking, NOW + i * 10_000)
      expect(r.changes.filter((c) => c.kind === 'ask')).toEqual([])
      l = r.ledger
    }
  }
  // No status, or a working one, still wakes.
  for (const status of [undefined, { state: 'working', at: NOW } as const]) {
    const l = on({ workers: [worker({ attention: 'action', status })] })
    expect(observe(l, asking, NOW).changes.map((c) => c.kind)).toEqual(['ask'])
  }
  // The wake held through the coordinator's turn is dropped for blocked:auth too.
  const held = on({ workers: [worker({ attention: 'ask', status: { state: 'blocked', kind: 'auth', at: NOW } })] })
  expect(current({ slug: 'tmc-layout', sid: 'w1', kind: 'ask', text: '', wake: true }, held, NOW)).toBe(false)
  // A pending tool call (asks) is a real dialog whatever the status.
  const call = parsePanes('%1\t@1\tw1\twaiting\taction\t/w/tmc-layout\t\tBash: rm x')
  const l2 = on({ workers: [worker({ attention: 'action', asks: 'Bash: rm x', status: { state: 'blocked', kind: 'question', at: NOW } })] })
  expect(observe(l2, call, NOW).changes.map((c) => c.kind)).toEqual(['ask'])
})

// Live 2026-11-16 ~11:55 KST, common-gw (pane %47), as `tmux capture-pane`
// gave it (right padding trimmed): the turn ended with a monitor running,
// an old Heads up band above the prompt box, no dialog.
const PANE_47_HEADSUP = [
  '  - PR 감시를 걸어 두었습니다. 지금은 CI가 진행 중이고 리뷰를 기다리고 있습니다.',
  '  - merge는 1단계 sync 4건이 모두 끝난 뒤(ap5 19:35Z 이후)에 해야 합니다. 먼저 merge하면 1단계 sync 직전의 diff 확인이 실패해 sync가 중단됩니다. coordinator에게도 이 점을 전달했습니다.                    │',
  '✻ Cooked for 2m 25s · done 11:52 AM · 1 shell, 1 monitor still running',
  '✦ Heads up · 사용자는 cepext ap2의 1건만 보고 함께 지우자고 했습니다. 그 뒤 us3·eu1·ap8 ALB에도 정상 응답이 다시 나와서, 이 세 리전도 "7일 연속 0건" 기준을 채우지 못했습니다.                          │',
  '  1: Learn more   2: Knew this already   0: Dismiss',
  '─'.repeat(120),
  '❯ ',
  '─'.repeat(120),
  '  in ~/exp/2026-10-13_common_gw',
  '  -- INSERT -- ⏵⏵ bypass permissions on · 1 shell, 1 monitor · ← 11 agents',
].join('\n')
// ~11:56, the same pane: no band at all, the turn over, a shell and a monitor running.
const PANE_47_BARE = PANE_47_HEADSUP.split('\n').filter((l) => !l.includes('Heads up') && !l.includes('Dismiss')).join('\n')

test('coord: an action with no call named and no dialog on the screen (a Heads up band, or nothing) is a finished turn, not an approval', () => {
  // The band is read as one (office ✦, headsUpWakes); it is not a dialog.
  expect(parseHeadsUp(PANE_47_HEADSUP)).toContain('사용자는 cepext ap2의 1건만')
  for (const screen of [PANE_47_HEADSUP, PANE_47_BARE]) expect(parseDialog(screen)).toBeUndefined()
  // Jev read the turn's last words as an action; the pane names no call.
  const action = parsePanes('%47\t@27\tw1\twaiting\taction\t/w/common-gw\t')
  expect(dialogUnsure(action[0]!)).toBe(true)
  // A call named, or a question (AskUserQuestion names none), is not read for.
  expect(dialogUnsure(parsePanes('%47\t@27\tw1\twaiting\taction\t/w/common-gw\t\tBash: rm x')[0]!)).toBe(false)
  expect(dialogUnsure(parsePanes('%47\t@27\tw1\twaiting\task\t/w/common-gw\t')[0]!)).toBe(false)
  const noDialog = new Map([['w1', false]])
  for (const status of [undefined, { state: 'working', at: NOW } as const]) {
    let l = on({ workers: [worker({ state: 'working', attention: 'none', status })] })
    const told: string[] = []
    for (let i = 0; i < 4; i++) {
      const r = observe(l, action, NOW + i * 10_000, new Set(), new Map(), new Map(), noDialog)
      told.push(...r.changes.map((c) => c.kind))
      l = r.ledger
    }
    // Once, as its turn's end; never "waiting on an approval".
    expect(told).toEqual(['turn'])
    expect(l.workers[0]!.attention).toBe('none')
    expect(current({ slug: 'tmc-layout', sid: 'w1', kind: 'ask', text: '', wake: true }, l, NOW)).toBe(false)
  }
  // A real dialog on the screen, or a screen not read: the approval wake stays.
  for (const drawn of [new Map([['w1', true]]), new Map<string, boolean>()]) {
    let l = on({ workers: [worker({ state: 'working', attention: 'none' })] })
    const told: string[] = []
    for (let i = 0; i < 3; i++) {
      const r = observe(l, action, NOW + i * 10_000, new Set(), new Map(), new Map(), drawn)
      told.push(...r.changes.map((c) => c.text))
      l = r.ledger
    }
    expect(told).toEqual(['tmc-layout (pane %47, window @27): waiting on an approval in its pane'])
  }
})

test('coord: a wake held through the coordinator\'s turn is delivered only while still true', () => {
  // Live: "its session is gone" was queued behind the coordinator's turn and
  // arrived two minutes later, after it had found out and respawned.
  const l = on({ workers: [worker({ state: 'done', attention: 'none' }), worker({ slug: 'b', sid: 'w2', endedAt: NOW }), worker({ slug: 'c', sid: 'w3', state: 'working', attention: 'none' })] })
  const c = (sid: string, kind: 'ask' | 'turn' | 'gone') => ({ slug: sid, sid, kind, text: '', wake: true })
  expect(current(c('w1', 'turn'), l, NOW)).toBe(true)
  expect(current(c('w2', 'gone'), l, NOW)).toBe(true)
  // Working again (the coordinator sent it more): no longer finished.
  expect(current(c('w3', 'turn'), l, NOW)).toBe(false)
  expect(current(c('w3', 'ask'), l, NOW)).toBe(false)
  expect(current(c('nobody', 'gone'), l, NOW)).toBe(false)
})

test('trust: Claude Code\'s rule, read only', () => {
  const projects = parseProjects(JSON.stringify({ projects: { '/Users/g': { hasTrustDialogAccepted: true }, '/Users/g/src/keyolk/cc-mods': { hasTrustDialogAccepted: true }, '/Users/g/src': { hasTrustDialogAccepted: false }, '/odd': [] } }))
  // A worktree shares its main checkout's trust.
  const ccWt = { dir: '/Users/g/worktrees/cc-mods/x', top: '/Users/g/worktrees/cc-mods/x', canonical: canonicalOf('/Users/g/src/keyolk/cc-mods/.git') }
  expect(trustedBy(projects, ccWt)).toBe('/Users/g/src/keyolk/cc-mods')
  // Live: ~ was trusted and the dialog still came: inside git the walk
  // stops at the toplevel.
  const briefsWt = { dir: '/Users/g/worktrees/briefs/b', top: '/Users/g/worktrees/briefs/b', canonical: canonicalOf('/Users/g/src/keyolk/briefs/.git') }
  expect(trustedBy(projects, briefsWt)).toBeUndefined()
  expect(trustTarget(briefsWt)).toBe('/Users/g/src/keyolk/briefs')
  // A trusted folder between the directory and its toplevel counts.
  expect(trustedBy(projects, { dir: '/Users/g/src/keyolk/cc-mods/hooks', top: '/Users/g/src/keyolk/cc-mods', canonical: '/elsewhere' })).toBe('/Users/g/src/keyolk/cc-mods')
  // Outside git, any parent.
  expect(trustedBy(projects, { dir: '/Users/g/research/x' })).toBe('/Users/g')
  expect(trustedBy(projects, { dir: '/odd/x' })).toBeUndefined()
  expect(parseProjects('{oops')).toEqual({})
  expect(canonicalOf('/srv/repo.git/')).toBe('/srv/repo.git')
})

test('coord: a ledger from disk keeps sane limits; the prompt names the workers', () => {
  const l = parseLedger(JSON.stringify({ on: true, limits: { models: [], maxEffort: 'turbo', maxWorkers: -1 }, workers: [{ slug: 'a', sid: 'x', relation: 'owned', cwd: '/a', at: 1 }, { nope: 1 }] }), 'sid', 'n', NOW)
  expect(l.limits).toEqual({ models: ['haiku', 'sonnet', 'opus'], maxEffort: 'high', maxWorkers: 4, autoAdopt: true })
  expect(l.workers.length).toBe(1)
  expect(parseLedger('{oops', 'sid', 'n', NOW).on).toBe(false)
  const text = coordSection(l, NOW)
  expect(text).toContain('`n`, the coordinator')
  expect(text).toContain('| a | owned |')
  // The office's two prompts are named, so the coordinator knows what to do with them.
  expect(text).toContain('`brief ask <brief>`')
  // A decision is shown on a brief by default; chat alone only for a small yes/no.
  expect(text).toContain('the default is a decision brief, not a question in chat alone')
  expect(text).toContain('`--coordinator sid`')
  // Live: `brief show` covered the office's pane and its controls.
  expect(text).toContain('while the office is up (`curl -sf http://localhost:8796/` answers), never run `brief show`')
  expect(text).toContain('In chat write one line and the brief path')
  expect(text).toContain('Only a yes/no on one small step that is easy to undo')
  expect(text).toContain('do not ask it again')
  expect(text).toContain('[brief answer]')
  expect(text).toContain('Every task goes to another Claude session, however small')
  expect(text).toContain('[office→coord]')
  // The office's box is the person saying "you pick": never asked back where it goes.
  expect(text).toContain("hand it out at once with `coord_route`")
  expect(text).toContain('never ask the person where it goes')
  expect(text).toContain('spawn in the most plausible repository and report the reason in one line')
  expect(text).toContain('Never ask the person where a task goes')
  expect(text).not.toContain('Ask the person where a task goes only when')
  expect(text).toContain("`[office→coord] (re: <brief file>, worker <slug>) <text>`")
  expect(text).toContain('when it names no worker or that worker is gone, `coord_route` it')
})

test('coord: /coord limits', () => {
  const cur = on().limits
  expect(parseLimits('models opus,claude-sonnet-5-5', cur)).toEqual({ ...cur, models: ['opus', 'sonnet'] })
  expect(parseLimits('models gpt', cur)).toContain('comma list')
  expect(parseLimits('effort xhigh', cur)).toEqual({ ...cur, maxEffort: 'xhigh' })
  expect(parseLimits('workers 99', cur)).toContain('1 to 12')
  expect(parseLimits('', cur)).toContain('limits:')
})

test('coord: the brief, the worker\'s first prompt, does not count as the person typing', () => {
  const l = on({ workers: [worker({ at: NOW - 30_000 })] })
  const seen = parsePanes('%1\t@1\tw1\tworking\tnone\t/w/tmc-layout\t' + Math.floor((NOW - 29_000) / 1000))
  const first = observe(l, seen, NOW)
  expect(first.changes).toEqual([])
  expect(first.ledger.workers[0]!.typedAt).toBeUndefined()
  const later = parsePanes('%1\t@1\tw1\tworking\tnone\t/w/tmc-layout\t' + Math.floor((NOW + 60_000) / 1000))
  expect(observe(l, later, NOW + 61_000).ledger.workers[0]!.typedAt).toBe(NOW + 60_000)
})

test('coord: a turn that ended between two ticks still wakes the coordinator', () => {
  // Live: the ledger went from no state straight to waiting; the worker had
  // already sent READY.
  const l = on({ workers: [worker({ state: undefined, at: NOW - 300_000 })] })
  const seen = parsePanes('%1\t@1\tw1\twaiting\tnone\t/w/tmc-layout\t')
  expect(observe(l, seen, NOW).changes.map((c) => c.text)).toEqual(['tmc-layout: finished its turn'])
  // Just started, not yet working: nothing.
  expect(observe(on({ workers: [worker({ state: undefined, at: NOW - 5_000 })] }), seen, NOW).changes).toEqual([])
  // Already idle last time: nothing new.
  expect(observe(on({ workers: [worker({ state: 'done' })] }), seen, NOW).changes).toEqual([])
})

test('coord: the coordinator merges only in its workers\' repositories; a worker does nothing outward', () => {
  expect(policyArgvs(COORD_CAPS, ['keyolk/tmc'])).toEqual([['mode', 'default'], ['block', 'gh_merge'], ['block', 'prod_eks_write'], ['block', 'slack_send'], ['block', 'tmux_window_escape'], ['allow', 'auto_continue'], ['allow', 'gh_merge', '--repo', 'keyolk/tmc']])
  expect(WORKER_CAPS).toMatchObject({ gh_merge: 'block', slack_send: 'block', auto_model: 'block', auto_effort: 'block', auto_continue: 'allow' })
  const l = on({ workers: [worker({ repo: 'keyolk/tmc' }), worker({ slug: 'b', repo: 'keyolk/tmc' }), worker({ slug: 'c', repo: undefined }), worker({ slug: 'd', repo: 'keyolk/tweb', endedAt: NOW })] })
  expect(mergeRepos(l)).toEqual(['keyolk/tmc'])
  const base = { mode: 'custom', caps: { gh_merge: 'allow', prod_eks_access: 'allow', prod_eks_write: 'allow', slack_send: 'allow', tmux_window_escape: 'allow', auto_continue: 'inherit', auto_effort: 'inherit', auto_model: 'inherit' }, explicit: {}, scopes: {} } as any
  const p = policyOf(COORD_CAPS, ['keyolk/tmc'], base)
  expect(p.caps.gh_merge).toBe('block')
  expect(p.caps.prod_eks_access).toBe('allow')
  expect(p.scopes).toEqual({ gh_merge: ['keyolk/tmc'] })
})

test('coord: the coordinator is god by default until /god off; the ledger keeps that across a reload; workers never are', () => {
  expect(coordGodWanted({ on: true })).toBe(true)
  expect(coordGodWanted({ on: true, godOff: true })).toBe(false)
  expect(coordGodWanted({ on: false })).toBe(false)
  const l = parseLedger(JSON.stringify({ on: true, godOff: true }), 'sid-1', 'c', NOW)
  expect(l.godOff).toBe(true)
  expect(parseLedger(JSON.stringify({ on: true, godOff: 'yes' }), 'sid-1', 'c', NOW).godOff).toBeUndefined()
  // The worker's policy stays outward-blocked: god is the coordinator's alone.
  expect(WORKER_CAPS).toMatchObject({ gh_merge: 'block', slack_send: 'block', prod_eks_write: 'block', tmux_window_escape: 'block' })
  expect(coordRules(on({}))).toContain('You are god by default')
})

test('coord: pending decisions from command.py keep only what the tab can draw', () => {
  const got = parsePending(JSON.stringify([
    { file: 'a.html', title: 'A', coordinatorName: 'c', decision: { question: 'q?', options: [{ label: 'x' }, { nope: 1 }, { label: 'y', detail: 'd' }], recommended: 5, worker: 'w', asked: 't' } },
    { file: 'b.html', decision: { options: [] } },
    'junk',
  ]))
  expect(got).toEqual([{ file: 'a.html', title: 'A', question: 'q?', options: [{ label: 'x', detail: '' }, { label: 'y', detail: 'd' }], recommended: null, coordinator: 'c', worker: 'w', asked: 't' }])
  expect(parsePending('{oops')).toEqual([])
  expect(parsePending('{}')).toEqual([])
})

test('coord: a worker spawned with add_dirs runs claude --add-dir=<dir>, never swallowing the brief', () => {
  // Live: brief-decision-3 ran in ~/research/brief-decision and stopped at a
  // dialog reading ~/worktrees/briefs/brief-decision/bin/brief.py.
  const argv = workerArgv({ target: 'main:', slug: 'b', cwd: '/r/b', model: 'opus', effort: 'high', sid: 'u-2', promptFile: '/r/b/prompt.txt', addDirs: ['/w/briefs/b', '/odd dir'] })
  expect(argv.slice(14)).toEqual(['worker', 'opus', 'high', 'u-2', 'b', '/r/b/prompt.txt', '--add-dir=/w/briefs/b', '--add-dir=/odd dir'])
  // The shell keeps the first five and hands the rest to claude before its
  // other options: --add-dir takes several values, so a spaced form before
  // the prompt would read the prompt as a directory.
  // Under bun test only: the plugin test runtime has no process to spawn.
  const bun = (globalThis as any).Bun
  const script = argv[13]!.replace('exec "$@"', 'printf "%s\\n" "$@"').replace('"$(cat "$p")"', '"<$p>"')
  const tail = ['--add-dir=/w/briefs/b', '--add-dir=/odd dir', '--settings', '{"crossSessionInbound":"accept"}', '--model', 'opus', '--effort', 'high', '--permission-mode', 'auto', '--disallowedTools', 'AskUserQuestion', '--session-id', 'u-2', '-n', 'b', '</r/b/prompt.txt>']
  // No ccproxy on PATH: claude itself.
  const run = bun?.spawnSync(['sh', '-c', script, ...argv.slice(14)], { env: { PATH: '/usr/bin:/bin' } })
  if (run) expect(run.stdout.toString().trim().split('\n')).toEqual(['claude', ...tail])
  // ccproxy on PATH: through it, as the person's own `claude` runs.
  if (bun) {
    const dir = bun.spawnSync(['mktemp', '-d']).stdout.toString().trim()
    bun.spawnSync(['sh', '-c', 'printf "#!/bin/sh\\n" > "$1/ccproxy" && chmod +x "$1/ccproxy"', 'x', dir])
    const via = bun.spawnSync(['sh', '-c', script, ...argv.slice(14)], { env: { PATH: dir + ':/usr/bin:/bin' } })
    expect(via.stdout.toString().trim().split('\n')).toEqual(['ccproxy', 'claude', '--intercept=mitm', '--', ...tail])
    bun.spawnSync(['rm', '-rf', dir])
  }
  expect(spawnRefusal(on(), { ...req, addDirs: ['~/worktrees/briefs', '/abs'] })).toBeUndefined()
  expect(spawnRefusal(on(), { ...req, addDirs: ['relative/dir'] })).toContain('add_dirs')
  expect(spawnRefusal(on(), { ...req, addDirs: '/not/a/list' })).toContain('add_dirs')
})

test('coord: with cco a worker starts as ccoc does: its config dir and the cco plugin, one --settings', () => {
  // Live 2026-12-04: workers went through ccproxy on ~/.claude's settings and
  // ccproxy's account pool (at its weekly limit) while every other session
  // ran on cco, and the roster never saw them in ~/.claude-cco/sessions.
  const bun = (globalThis as any).Bun
  if (!bun) return
  const argv = workerArgv({ target: 'main:', slug: 'b', cwd: '/r/b', model: 'opus', effort: 'high', sid: 'u-3', promptFile: '/r/b/prompt.txt' })
  const script = argv[13]!.replace('exec "$@"', 'printf "%s\\n" "${CLAUDE_CONFIG_DIR:-none}" "$@"').replace('"$(cat "$p")"', '"<$p>"')
  const tail = (settings: string) => ['--settings', settings, '--model', 'opus', '--effort', 'high', '--permission-mode', 'auto', '--disallowedTools', 'AskUserQuestion', '--session-id', 'u-3', '-n', 'b', '</r/b/prompt.txt>']
  const plain = '{"crossSessionInbound":"accept"}'
  const dir = bun.spawnSync(['mktemp', '-d']).stdout.toString().trim()
  const stub = (name: string) => bun.spawnSync(['sh', '-c', 'mkdir -p "$1/bin" && printf "#!/bin/sh\\n" > "$1/bin/$2" && chmod +x "$1/bin/$2"', 'x', dir, name])
  const run = (home: string) => bun.spawnSync(['sh', '-c', script, ...argv.slice(14)], { env: { PATH: dir + '/bin:/usr/bin:/bin', HOME: home } }).stdout.toString().trim().split('\n')
  try {
    stub('cco')
    stub('ccproxy')
    // The laptop: cco has a claude_config_dir. ccproxy installed too, unused.
    bun.spawnSync(['sh', '-c', 'mkdir -p "$1/home/.cco" && printf \'{"claude_config_dir": "/cfg/cco"}\' > "$1/home/.cco/config.json"', 'x', dir])
    expect(run(dir + '/home')).toEqual(['/cfg/cco', 'claude', ...tail('{"crossSessionInbound":"accept","enabledPlugins":{"cco@claude-code-plugin":true}}')])
    // A warren workspace: cco without a claude_config_dir. Plain claude.
    bun.spawnSync(['sh', '-c', 'printf "{}" > "$1/home/.cco/config.json"', 'x', dir])
    expect(run(dir + '/home')).toEqual(['none', 'claude', ...tail(plain)])
    // No readable cco config: the same.
    expect(run(dir + '/nohome')).toEqual(['none', 'claude', ...tail(plain)])
    // No cco on PATH: ccproxy, as before.
    bun.spawnSync(['rm', '-f', dir + '/bin/cco'])
    expect(run(dir + '/home')).toEqual(['none', 'ccproxy', 'claude', '--intercept=mitm', '--', ...tail(plain)])
  } finally {
    bun.spawnSync(['rm', '-rf', dir])
  }
})

test('asks: a call is named by its tool and target; a dialog is matched to its call', () => {
  expect(askLabel('Read', { file_path: '/Users/g/worktrees/briefs/b/bin/brief.py' }, '/Users/g')).toBe('Read ~/worktrees/briefs/b/bin/brief.py')
  expect(askLabel('Bash', { command: 'git push\torigin\n main' })).toBe('Bash git push origin main')
  expect(askLabel('mcp__slack__send', {})).toBe('slack send')
  expect(askLabel('Bash', { command: 'x'.repeat(300) }).length).toBe(140)
  expect(toolOfNotice('Claude needs your permission to use Read')).toBe('Read')
  expect(toolOfNotice('Claude is waiting for your input')).toBeUndefined()
  const a = (id: string, tool: string, input: unknown, shown?: boolean): Asked => ({ id, tool, label: askLabel(tool, input), key: askKey(tool, input), shown })
  // Live: two parallel Reads outside the cwd both asked.
  const brief = a('t1', 'Read', { file_path: '/w/bin/brief.py' })
  const readme = a('t2', 'Read', { file_path: '/w/README.md' })
  expect(dialogFor([brief, readme], 'Read', { file_path: '/w/README.md' })).toBe(readme)
  expect(dialogFor([brief, readme], 'Read')).toBe(brief)
  // A notice after the request hook marked one: the same one.
  expect(dialogFor([brief, { ...readme, shown: true }], 'Read')?.id).toBe('t2')
  expect(dialogFor([brief], 'Bash')).toBeUndefined()
  expect(askState([])).toBeUndefined()
  expect(askState([brief, readme])).toEqual({ attention: 'action', label: 'Read /w/bin/brief.py' })
  expect(askState([brief, { ...readme, shown: true }])).toEqual({ attention: 'ask', label: 'Read /w/README.md' })
})

test('coord: a permission dialog in a worker is "asks: <tool> <target>" with its pane and window, not a finished turn', () => {
  // Live: brief-decision-3 (pane %358) sat at a dialog for a Read outside its
  // cwd; its pane said waiting/none and the coordinator heard "finished its turn".
  expect(PANES_FMT.split('\t').at(-1)).toBe('#{@cc_pane_asks}')
  expect(publishArgv('%358', { attention: 'ask', extra: { '@cc_pane_asks': 'Read ~/x.py' } }, 1)).toEqual([
    ['set-window-option', '-t', '%358', '@cc_attention', 'ask'],
    ['set', '-p', '-t', '%358', '@cc_pane_attention', 'ask'],
    ['set', '-p', '-t', '%358', '@cc_pane_asks', 'Read ~/x.py'],
  ])
  expect(publishArgv('%358', { extra: { '@cc_pane_asks': '' } }, 1)).toEqual([['set', '-p', '-t', '%358', '-u', '@cc_pane_asks']])
  const l = on({ workers: [worker({ slug: 'brief-decision-3', sid: 'w1' })] })
  const dialog = parsePanes('%358\t@132\tw1\twaiting\task\t/r/brief-decision\t\tRead ~/worktrees/briefs/brief-decision/bin/brief.py')
  const first = observe(l, dialog, NOW)
  expect(first.changes.map((c) => [c.kind, c.text])).toEqual([['ask', 'brief-decision-3 (pane %358, window @132): asks: Read ~/worktrees/briefs/brief-decision/bin/brief.py (a permission dialog: read its pane, check the command, answer it with coord_answer)']])
  expect(first.ledger.workers[0]!.asks).toBe('Read ~/worktrees/briefs/brief-decision/bin/brief.py')
  expect(observe(first.ledger, dialog, NOW + 10_000).changes).toEqual([])
  // Its action ticks first, then the dialog for the same call: told once.
  const action = parsePanes('%358\t@132\tw1\twaiting\taction\t/r/brief-decision\t\tRead ~/x.py')
  const a1 = observe(l, action, NOW)
  const a2 = observe(a1.ledger, action, NOW + 10_000)
  expect(a2.changes.map((c) => c.text)).toEqual(['brief-decision-3 (pane %358, window @132): asks: Read ~/x.py (a permission ask still unsettled; if a dialog stays, read its pane, check the command, answer it with coord_answer)'])
  expect(observe(a2.ledger, parsePanes('%358\t@132\tw1\twaiting\task\t/r/brief-decision\t\tRead ~/x.py'), NOW + 20_000).changes).toEqual([])
  // Answered: it runs (working), then its turn ends.
  const ran = observe(a2.ledger, parsePanes('%358\t@132\tw1\tworking\tnone\t/r/brief-decision\t\t'), NOW + 30_000)
  expect(ran.changes).toEqual([])
  expect(observe(ran.ledger, parsePanes('%358\t@132\tw1\tdone\tnone\t/r/brief-decision\t\t'), NOW + 40_000).changes.map((c) => c.text)).toEqual(['brief-decision-3: finished its turn'])
  expect(coordSection(l, NOW)).toContain('asks: <tool> <target>')
})

test('coord: two calls each caught in action on consecutive ticks are not one stuck ask', () => {
  // Live: coord-ask-order ran a python test (in action at one tick), then a
  // cp to its own scratchpad (in action at the next); auto mode allowed both
  // in ~3 s with no dialog, and the coordinator heard "asks: Bash cp …".
  const l = on({ workers: [worker({ slug: 'coord-ask-order' })] })
  const at = (asks: string) => parsePanes('%367\t@136\tw1\twaiting\taction\t/w/x\t\t' + asks)
  const first = observe(l, at('Bash python3 -m unittest discover'), NOW)
  expect(observe(first.ledger, at('Bash cp hooks/register.ts /private/tmp/claude-502/x/scratchpad/r.ts'), NOW + 10_000).changes).toEqual([])
  // The same call still deciding a tick later is the ask.
  const again = observe(first.ledger, at('Bash python3 -m unittest discover'), NOW + 10_000)
  expect(again.changes.map((c) => c.kind)).toEqual(['ask'])
})

test('coord: a [coord] prompt that waited in the queue loses the lines about workers closed since', () => {
  // Live: brief-decision-4's ask went out mid-turn (a reload had reset the
  // turn flag), sat queued, and arrived a minute after coord_close.
  const ask = { slug: 'brief-decision-4', sid: 'w4', kind: 'ask' as const, text: 'brief-decision-4 (pane %365, window @134): asks: Read ~/r/prompt.txt (a permission ask still unsettled; if a dialog stays, read its pane, check the command, answer it with coord_answer)', wake: true }
  const turn = { slug: 'tmc-layout', sid: 'w1', kind: 'turn' as const, text: 'tmc-layout: finished its turn', wake: true }
  const open = on({ workers: [worker({ state: 'done', attention: 'none' }), worker({ slug: 'brief-decision-4', sid: 'w4', state: 'waiting', attention: 'action', asks: 'Read ~/r/prompt.txt' })] })
  const closed: Ledger = { ...open, workers: open.workers.map((w) => (w.sid === 'w4' ? { ...w, endedAt: NOW } : w)) }
  const sent = new Map<string, Change>([[ask.text, ask], [turn.text, turn]])
  const both = '[coord] ' + ask.text + '\n[coord] ' + turn.text
  expect(recheck(both, open, NOW, sent)).toBe(both)
  expect(recheck(both, closed, NOW, sent)).toBe('[coord] ' + turn.text)
  expect(recheck('[coord] ' + ask.text, closed, NOW, sent)).toBeUndefined()
  // Sent before a reload (no record of it): matched by slug, dropped once ended.
  expect(recheck('[coord] ' + ask.text, closed, NOW, new Map())).toBeUndefined()
  expect(recheck('[coord] ' + ask.text, open, NOW, new Map())).toBe('[coord] ' + ask.text)
  // A gone worker stays news; other prompts pass untouched.
  expect(recheck('[coord] brief-decision-4: its session is gone (window closed or claude exited)', closed, NOW, new Map())).toContain('gone')
  expect(recheck('[brief answer] x.html: A', closed, NOW, sent)).toBe('[brief answer] x.html: A')
})

test('coord: where a worker runs: its research folder always reachable, an untrusted repository reached as an add-dir', () => {
  const base = { code: '/h/worktrees/ar/x', research: '/h/research/x/', addDirs: ['/h/worktrees/briefs'] }
  expect(placement({ ...base, codeTrusted: true, researchTrusted: true })).toEqual({ cwd: '/h/worktrees/ar/x', addDirs: ['/h/worktrees/briefs', '/h/research/x'] })
  // Live: brief-decision-4 was told to read ~/research/<slug>/prompt.txt from
  // a worktree cwd and stopped at "Read outside the working directories".
  expect(placement({ ...base, codeTrusted: false, researchTrusted: true })).toEqual({ cwd: '/h/research/x', addDirs: ['/h/worktrees/ar/x', '/h/worktrees/briefs'], outside: '/h/worktrees/ar/x' })
  expect(placement({ ...base, codeTrusted: false, researchTrusted: false })).toBeUndefined()
  // The cwd itself, or a folder under it, needs no add-dir.
  expect(placement({ code: '/h/research/x', research: '/h/research/x', addDirs: ['/h/research/x/ev', '/h/a/', '/h/a'], codeTrusted: true, researchTrusted: true })).toEqual({ cwd: '/h/research/x', addDirs: ['/h/a'] })
})

test('coord: the worker is told what its tools reach and to ask for anything else; the coordinator never sends it outside them', () => {
  const p = workerPrompt('fix', 'cc-mods-d9', 'x', undefined, { cwd: '/h/research/x', addDirs: ['/h/worktrees/ar/x'], outside: '/h/worktrees/ar/x' })
  expect(p).toContain('Your tools reach `/h/research/x`, `/h/worktrees/ar/x` without a permission dialog')
  expect(p).toContain('do not read it; send the coordinator `QUESTION need <path>`')
  expect(p).toContain('`git -C /h/worktrees/ar/x …`')
  expect(p).toContain(".claude settings (hooks, permissions, MCP servers) do not apply")
  const trusted = workerPrompt('fix', 'cc-mods-d9', 'x', undefined, { cwd: '/w/x', addDirs: ['/h/research/x'] })
  expect(trusted).toContain('QUESTION need <path>')
  expect(trusted).not.toContain('git -C')
  const text = coordSection(on({ workers: [worker({ cwd: '/h/research/x', code: '/h/worktrees/ar/x' })] }), NOW)
  expect(text).toContain('never tell it to read a path outside them')
  expect(text).toContain('put a folder it needs in add_dirs at spawn')
  expect(text).toContain('A repository Claude Code does not trust is not refused')
  expect(text).toContain('/h/research/x (code /h/worktrees/ar/x)')
})

// ---- auto-adopt: every live session is a worker while the mode is on ------

const live = (sid: string, over: Partial<PaneSeen> = {}): PaneSeen => ({ pane: '%' + sid, window: '@1', sid, state: 'done', attention: 'none', cwd: '/src/' + sid, ...over })

test('coord: with the mode on every live session is adopted, but not itself, a worker it has, or one it handed back', () => {
  const l = on({ workers: [worker({ sid: 'w1' })], released: ['gone-back'] })
  const seen = [live('coord-sid'), live('w1'), live('ops'), live('ops'), live('gone-back'), live('x9abcdef')]
  const { ledger: next, adopted } = autoAdopt(l, seen, new Map([['ops', 'ops-k8s']]), new Set(), NOW)
  expect(adopted.map((w) => [w.slug, w.sid, w.relation, w.auto])).toEqual([['ops-k8s', 'ops', 'adopted', true], ['x9abcdef', 'x9abcdef', 'adopted', true]])
  expect(adopted[0]).toMatchObject({ pane: '%ops', cwd: '/src/ops', at: NOW })
  expect(next.workers.length).toBe(3)
  expect(next.log.at(-1)).toMatchObject({ kind: 'adopt', text: 'auto: ops-k8s (%ops), x9abcdef (%x9abcdef)' })
  // Nothing new: the very same ledger, so the mod does not save.
  expect(autoAdopt(next, seen, new Map(), new Set(), NOW + 1).ledger).toBe(next)
  // Off, or the mode off: nothing.
  expect(autoAdopt(on({ limits: { ...on().limits, autoAdopt: false } }), seen, new Map(), new Set(), NOW).adopted).toEqual([])
  expect(autoAdopt({ ...l, on: false }, seen, new Map(), new Set(), NOW).adopted).toEqual([])
})

test('coord: another coordinator that is on, and its owned workers, are not adopted', () => {
  const other = JSON.stringify({ on: true, sid: 'c2', workers: [{ slug: 'a', sid: 'c2w', relation: 'owned' }, { slug: 'b', sid: 'c2old', endedAt: 1 }, { slug: 'c', sid: 'c2ad', relation: 'adopted' }, { slug: 'd', sid: 'c2legacy' }] })
  const skip = foreign([other, JSON.stringify({ on: false, sid: 'c3', workers: [{ slug: 'z', sid: 'c3w' }] }), '{oops', JSON.stringify({ on: true, sid: 'coord-sid' })], 'coord-sid')
  // A worker from before `relation` was written is owned, as the office reads it.
  expect([...skip].sort()).toEqual(['c2', 'c2legacy', 'c2w'])
  const { adopted } = autoAdopt(on(), ['c2', 'c2w', 'c2old', 'c2ad', 'c3', 'c3w'].map((s) => live(s)), new Map(), skip, NOW)
  expect(adopted.map((w) => w.sid)).toEqual(['c2old', 'c2ad', 'c3', 'c3w'])
  // One adopted before it turned coordinator is dropped while still quiet;
  // one the coordinator has instructed stays.
  const l = on({ workers: [worker({ sid: 'c2', slug: 'c2', relation: 'adopted', auto: true }), worker({ sid: 'c2w', slug: 'c2w', relation: 'adopted', auto: true, instructed: NOW - 5 })] })
  expect(autoAdopt(l, [], new Map(), skip, NOW).ledger.workers.map((w) => w.sid)).toEqual(['c2w'])
})

test('coord: a slug from the session name, SLUG-shaped and unique among the active workers', () => {
  expect(adoptSlug('ops-k8s', 'abcd1234', new Set())).toBe('ops-k8s')
  expect(adoptSlug('My Session!', 'abcd1234', new Set())).toBe('my-session')
  expect(adoptSlug(undefined, 'ABCD1234-ffff', new Set())).toBe('abcd1234')
  expect(adoptSlug('--', 'abcd1234', new Set())).toBe('abcd1234')
  expect(adoptSlug('ops-k8s', 'abcd1234', new Set(['ops-k8s']))).toBe('ops-k8s-abcd')
  expect(adoptSlug('ops-k8s', 'abcd1234', new Set(['ops-k8s', 'ops-k8s-abcd']))).toBe('ops-k8s-abcd1')
  expect(adoptSlug('x'.repeat(60), 'abcd1234', new Set(['x'.repeat(40)]))).toMatch(/^x{34}-abcd$/)
  // Two sessions with one name, adopted in one pass.
  const { adopted } = autoAdopt(on(), [live('s1aaaaaa'), live('s2bbbbbb')], new Map([['s1aaaaaa', 'cc-mods'], ['s2bbbbbb', 'cc-mods']]), new Set(), NOW)
  expect(adopted.map((w) => w.slug)).toEqual(['cc-mods', 'cc-mods-s2bb'])
})

test('coord: an adopted session is named after its own window, not after a closed worker whose folder it opened in', () => {
  // Live 2026-11-16: daily-checkin-1116 (owned) was closed; a new session in
  // its task folder, writing an sbcorp Wi-Fi post in a window the person
  // named `wifi`, was adopted as `daily-checkin-1116-34` (Claude Code's
  // registry name: the folder and two hex digits).
  const closed = worker({ slug: 'daily-checkin-1116', sid: 'e4ccf0d0', cwd: '/r/daily-checkin-1116', endedAt: NOW - 60_000 })
  const l = on({ workers: [closed] })
  const wifi = live('6b898d7b', { pane: '%167', window: '@61', cwd: '/r/daily-checkin-1116' })
  const windows = parseWindows(['@61\t0\twifi', '@62\t0\tw:office-state-drift', '@63\t1\tfish', '@64\t0\t2026-10-13-common-gw-0e', 'junk', ''].join('\n'))
  expect([...windows]).toEqual([['@61', 'wifi'], ['@62', 'w:office-state-drift'], ['@64', '2026-10-13-common-gw-0e']])
  expect(WINDOWS_FMT).toBe('#{window_id}\t#{automatic-rename}\t#{window_name}')
  const reg = new Map([['6b898d7b', 'daily-checkin-1116-34']])
  expect(autoAdopt(l, [wifi], reg, new Set(), NOW, windows).adopted.map((w) => w.slug)).toEqual(['wifi'])
  // Its window holds other sessions, or has no name the person gave: the
  // registry name, except one made from a worker's folder: the sid's start.
  const shared = [wifi, live('other', { window: '@61' })]
  expect(autoAdopt(l, shared, reg, new Set(), NOW, windows).adopted[0]!.slug).toBe('6b898d7b')
  expect(autoAdopt(l, [wifi], reg, new Set(), NOW).adopted[0]!.slug).toBe('6b898d7b')
  // The same session with no worker of that folder: its registry name, as before.
  expect(autoAdopt(on(), [wifi], reg, new Set(), NOW).adopted[0]!.slug).toBe('daily-checkin-1116-34')
  // Names cc-mods or Claude Code made are not given names.
  expect(adoptName(l, 's', 'ops-k8s', { name: 'w:office-state-drift', shared: false })).toBe('ops-k8s')
  expect(adoptName(l, 's', 'ops-k8s', { name: '2026-10-13-common-gw-0e', shared: false })).toBe('ops-k8s')
  expect(adoptName(l, 's', 'ops-k8s', { name: '와이파이', shared: false })).toBe('ops-k8s')
  // A name the person gave the session itself still counts.
  expect(adoptName(l, 's', 'Wi-Fi post', undefined)).toBe('Wi-Fi post')
  // The worker's own session (taken back after a reload) keeps its folder name.
  expect(adoptName(l, 'e4ccf0d0', 'daily-checkin-1116-34', undefined)).toBe('daily-checkin-1116-34')
})

test('coord: the office asks a release and this coordinator applies it to its own ledger', () => {
  const w = worker({ slug: 'ops-k8s', sid: 'ops', relation: 'adopted', auto: true })
  const l = on({ workers: [w, worker({ slug: 'mine', sid: 'w2' })] })
  const raw = JSON.stringify({ ops: [{ op: 'release', sid: 'ops', slug: 'ops-k8s', at: 1 }, { op: 'release', sid: 'nobody' }, { op: 'close', sid: 'w2' }, 7] })
  const { ledger, done } = applyOps(l, raw, NOW)
  expect(done).toEqual(['ops-k8s'])
  expect(ledger.released).toEqual(['ops'])
  expect(ledger.workers.map((x) => [x.slug, x.endedAt])).toEqual([['ops-k8s', NOW], ['mine', undefined]])
  // A half-written or empty file asks nothing.
  for (const bad of ['{half', undefined, '{}', '{"ops": 3}']) expect(applyOps(l, bad, NOW)).toEqual({ ledger: l, done: [] })
})

test('coord: a session handed back is never adopted again, until the person adopts it', () => {
  const w = worker({ slug: 'ops-k8s', sid: 'ops', relation: 'adopted', auto: true })
  const l = released(on({ workers: [w] }), w, NOW)
  expect(l.workers[0]!.endedAt).toBe(NOW)
  expect(l.released).toEqual(['ops'])
  expect(l.log.at(-1)).toMatchObject({ kind: 'release', text: 'ops-k8s' })
  expect(autoAdopt(l, [live('ops')], new Map(), new Set(), NOW + 60_000).adopted).toEqual([])
  // Recorded once, and kept across a save.
  expect(released(l, w, NOW + 1).released).toEqual(['ops'])
  expect(parseLedger(JSON.stringify({ ...l, released: ['ops', 7] }), 'coord-sid', 'n', NOW).released).toEqual(['ops'])
  // The ended quiet entry itself is dropped at the next pass.
  expect(autoAdopt(l, [live('new')], new Map(), new Set(), NOW).ledger.workers.map((x) => x.sid)).toEqual(['new'])
})

test('coord: adopted sessions never count toward the worker limit; only owned ones do', () => {
  const lim = { ...on().limits, maxWorkers: 1 }
  const many = autoAdopt(on({ limits: lim }), ['a1', 'a2', 'a3', 'a4', 'a5'].map((s) => live(s)), new Map(), new Set(), NOW).ledger
  expect(many.workers.length).toBe(5)
  expect(spawnRefusal(many, req)).toBeUndefined()
  expect(spawnRefusal({ ...many, workers: [...many.workers, worker({ slug: 'mine', sid: 'm1' })] }, req)).toContain('already 1 workers')
})

test('coord: /coord limits adopt on|off; a ledger from before the setting adopts; off sends the quiet ones back to observed', () => {
  const cur = on().limits
  expect(cur.autoAdopt).toBe(true)
  expect(parseLimits('adopt off', cur)).toEqual({ ...cur, autoAdopt: false })
  expect(parseLimits('adopt on', { ...cur, autoAdopt: false })).toEqual(cur)
  expect(parseLimits('adopt maybe', cur)).toBe('adopt: on or off')
  expect(parseLedger(JSON.stringify({ on: true, limits: { maxWorkers: 2 } }), 's', 'n', NOW).limits.autoAdopt).toBe(true)
  expect(parseLedger(JSON.stringify({ on: true, limits: { autoAdopt: false } }), 's', 'n', NOW).limits.autoAdopt).toBe(false)
  const l = on({ workers: [worker({ slug: 'q', sid: 'q', relation: 'adopted', auto: true }), worker({ slug: 't', sid: 't', relation: 'adopted', auto: true, instructed: NOW - 1 }), worker({ slug: 'h', sid: 'h', relation: 'adopted' }), worker()] })
  const off = unadopt(l, NOW)
  expect(off.workers.map((w) => w.slug)).toEqual(['t', 'h', 'tmc-layout'])
  expect(off.released).toEqual([])
  expect(unadopt(off, NOW)).toBe(off)
  expect(coordSection(on({ limits: { ...cur, autoAdopt: false } }), NOW)).toContain('/coord limits adopt off')
  const text = coordSection(on({ workers: [worker({ slug: 'q', sid: 'q', relation: 'adopted', auto: true })] }), NOW)
  expect(text).toContain('Every live session is your adopted worker')
  expect(text).toContain("Adopted, the person's (not instructed yet; coord_roster has their state): q /w/tmc-layout.")
  expect(text).toContain('No workers yet.')
  const told = coordSection(on({ workers: [worker({ slug: 'q', sid: 'q', relation: 'adopted', auto: true, instructed: NOW })] }), NOW)
  expect(told).toContain('| q | adopted (auto) |')
  expect(told).not.toContain("Adopted, the person's")
  expect(text).toContain('4 owned workers; auto-adopt on.')
})

test('coord: the person typing in an auto-adopted session is only noted; its own work wakes nobody until the coordinator instructs it', () => {
  const t = (ms: number) => String(Math.floor(ms / 1000))
  // Typed 2 minutes before it was adopted: noted for the rest of TYPED_MS.
  const [a] = autoAdopt(on(), parsePanes('%7\t@1\tops\tdone\tnone\t/src/ops\t' + t(NOW - 120_000)), new Map(), new Set(), NOW).adopted
  expect(a!.typedAt).toBe(NOW - 120_000)
  expect(typedLately(a!, NOW)).toBe(true)
  expect(typedNote(a!, NOW)).toBe(' Note: the person typed in this pane lately (' + new Date(NOW - 120_000).toTimeString().slice(0, 5) + ', 2 min ago); their draft is not touched.')
  expect(typedNote(a!, NOW - 120_000 + TYPED_MS)).toBe('')
  // Typed again after adoption, even within the first minute: recorded, no change at all.
  const l = on({ workers: [{ ...a!, typedAt: undefined }] })
  const r = observe(l, parsePanes('%7\t@1\tops\tworking\tnone\t/src/ops\t' + t(NOW + 5_000)), NOW + 6_000)
  expect(r.changes).toEqual([])
  expect(r.ledger.workers[0]!.typedAt).toBe(NOW + 5_000)
  // Its turns end silently, its asks do not wake; gone does not wake either.
  const busy = on({ workers: [{ ...a!, state: 'working', typedAt: undefined }] })
  expect(observe(busy, parsePanes('%7\t@1\tops\tdone\tnone\t/src/ops\t'), NOW + 600_000).changes).toEqual([])
  expect(observe(busy, parsePanes('%7\t@1\tops\twaiting\task\t/src/ops\t'), NOW + 600_000).changes).toEqual([expect.objectContaining({ kind: 'ask', wake: false })])
  expect(observe(observe(busy, [], NOW + 600_000).ledger, [], NOW + 610_000).changes).toEqual([expect.objectContaining({ kind: 'gone', wake: false })])
  // Instructed once: its turns are news.
  const told = on({ workers: [{ ...a!, state: 'working', typedAt: undefined, instructed: NOW + 1 }] })
  expect(observe(told, parsePanes('%7\t@1\tops\tdone\tnone\t/src/ops\t'), NOW + 600_000).changes).toEqual([expect.objectContaining({ kind: 'turn', wake: true })])
  // Handed over by the person (/coord adopt): wakes as before.
  const manual = on({ workers: [{ ...a!, auto: undefined, state: 'working', typedAt: undefined }] })
  expect(observe(manual, parsePanes('%7\t@1\tops\tdone\tnone\t/src/ops\t'), NOW + 600_000).changes).toEqual([expect.objectContaining({ kind: 'turn', wake: true })])
})

test('coord: a wake names the worker by what it was doing, the slug after it, and recheck still finds the worker', () => {
  // The person: "ops-k8s-4a 라고 해봤자 내가 뭔지 알기도 어려워".
  const sums = new Map([['w1', 'tmux 레이아웃 정리']])
  const l = on({ workers: [worker({ state: 'working' })] })
  const done = observe(l, parsePanes('%1\t@1\tw1\tdone\tnone\t/w/tmc-layout\t'), NOW, new Set(), sums)
  expect(done.changes.map((c) => c.text)).toEqual(['tmux 레이아웃 정리 (tmc-layout): finished its turn'])
  const ask = observe(l, parsePanes('%1\t@1\tw1\twaiting\task\t/w/tmc-layout\t'), NOW, new Set(), sums)
  expect(ask.changes.map((c) => c.text)).toEqual(['tmux 레이아웃 정리 (tmc-layout, pane %1, window @1): waiting on an answer in its pane'])
  // Gone on the second tick in a row that misses it.
  const gone = observe(observe(l, [], NOW + 590_000, new Set(), sums).ledger, [], NOW + 600_000, new Set(), sums)
  expect(gone.changes.map((c) => c.text)).toEqual(['tmux 레이아웃 정리 (tmc-layout): its session is gone (pane closed or claude exited)'])
  // No summary, or one that is the slug: the slug alone, as before.
  expect([who('fix'), who('fix', 'fix'), who('fix', '  a   b ')]).toEqual(['fix', 'fix', 'a b (fix)'])
  // recheck's fallback (no record of the line) finds the slug at either spot,
  // and the longer slug of two that share a start.
  const two = on({ workers: [worker(), worker({ slug: 'tmc-layout-2', sid: 'w2', at: NOW - 60_000 })] })
  for (const body of ['tmc-layout: finished its turn', 'tmc-layout (pane %1, window @1): waiting on an answer in its pane', 'tmux 레이아웃 정리 (tmc-layout): finished its turn', 'tmux 레이아웃 정리 (tmc-layout, pane %1, window @1): asks: Read x'])
    expect(wakeWorker(body, two)?.sid).toBe('w1')
  expect(wakeWorker('x (tmc-layout-2): finished its turn', two)?.sid).toBe('w2')
  expect(wakeWorker('nobody: x', two)).toBeUndefined()
  const closed: Ledger = { ...two, workers: two.workers.map((w) => (w.sid === 'w1' ? { ...w, endedAt: NOW } : w)) }
  expect(recheck('[coord] tmux 레이아웃 정리 (tmc-layout): finished its turn', closed, NOW, new Map())).toBeUndefined()
  expect(recheck('[coord] tmux 레이아웃 정리 (tmc-layout): its session is gone (pane closed or claude exited)', closed, NOW, new Map())).toContain('gone')
  // Taken back meanwhile (its pane named it again): the gone line, sent
  // before a reload, is no longer true.
  expect(recheck('[coord] tmux 레이아웃 정리 (tmc-layout): its session is gone (pane closed or claude exited)', two, NOW, new Map())).toBeUndefined()
  const back = observe({ ...l, workers: [worker({ endedAt: NOW - 5_000, goneAt: NOW - 5_000 })] }, parsePanes('%1\t@1\tw1\tworking\tnone\t/w/tmc-layout\t'), NOW, new Set(), sums)
  expect(back.changes.map((c) => c.text)).toEqual(['tmux 레이아웃 정리 (tmc-layout): its session is back (taken for gone, it was alive)'])
})

test('coord: a stuck MCP server of a worker or of the coordinator wakes it once, until it comes back and falls again', () => {
  const w: Worker = { slug: 'daily', sid: 'w-1', relation: 'owned', cwd: '/w', at: NOW }
  const l = on({ workers: [w] })
  const state = (stuck: boolean, last = 'failed') => JSON.stringify({ live: [], dropped: [{ server: 'claude.ai Slack', since: 1, tries: 3, last, text: 'Failed to reconnect: ECONNRESET', ...(stuck ? { stuck: true } : {}) }] })
  // Not stuck yet (still retrying on its own): nothing.
  let r = mcpWakes(l, new Map([['w-1', state(false)]]))
  expect(r.changes).toEqual([])
  // Stuck: one wake that names the worker, the server and why.
  r = mcpWakes(r.ledger, new Map([['w-1', state(true)]]), new Map([['w-1', 'daily check-in']]))
  expect(r.changes.map((c) => c.text)).toEqual(['daily check-in (daily): MCP claude.ai Slack 끊김 (자동 재연결 3회 실패: Failed to reconnect: ECONNRESET)'])
  expect(r.ledger.workers[0]!.mcpDown).toEqual(['claude.ai Slack'])
  // Held while the coordinator's turn ran: true while it is still down.
  expect(current(r.changes[0]!, r.ledger, NOW)).toBe(true)
  // Still stuck: not told again.
  const again = mcpWakes(r.ledger, new Map([['w-1', state(true)]]))
  expect(again.changes).toEqual([])
  expect(again.ledger).toBe(r.ledger)
  // Back: the held line is dropped, and a new fall is told again.
  const back = mcpWakes(r.ledger, new Map([['w-1', JSON.stringify({ live: ['claude_ai_Slack'], dropped: [] })]]))
  expect(back.ledger.workers[0]!.mcpDown).toBeUndefined()
  expect(current(r.changes[0]!, back.ledger, NOW)).toBe(false)
  expect(mcpWakes(back.ledger, new Map([['w-1', state(true)]])).changes).toHaveLength(1)
  // The coordinator's own session: the name it saw at its start fail, a
  // spelling /mcp did not know.
  const self = mcpWakes(l, new Map([['coord-sid', JSON.stringify({ dropped: [{ server: 'claude_ai_Slack', tries: 1, last: 'unknown', stuck: true }] })]]))
  expect(self.changes.map((c) => c.text)).toEqual(['coordinator: MCP claude_ai_Slack 끊김 (/mcp가 이 이름을 모름: 이름 매핑 실패, 자동 재연결 멈춤)'])
  expect(current(self.changes[0]!, self.ledger, NOW)).toBe(true)
  // A quiet worker (the person's own session): recorded, not told.
  const quietL = on({ workers: [{ ...w, auto: true }] })
  const q = mcpWakes(quietL, new Map([['w-1', state(true)]]))
  expect(q.changes.map((c) => c.wake)).toEqual([false])
  // A file that is not JSON, or none: nothing down.
  expect(parseMcpState('nope')).toEqual([])
  expect(parseMcpState(undefined)).toEqual([])
  expect(mcpText('x', { server: 's', tries: 2, atStart: true })).toBe('x: MCP s 끊김 (세션 시작 때 연결 실패, 자동 재연결 2회 실패)')
})

test('coord: a worker is told to end its turn on a dropped MCP server, not to send BLOCKED', () => {
  const p = workerPrompt('fix it', 'cc-mods-d9', 'tmc-layout')
  expect(p).toContain(MCP_WAIT)
  expect(MCP_WAIT).toContain('do not send BLOCKED')
  expect(MCP_WAIT).toContain('end your turn')
  expect(coordSection(on(), NOW)).toContain('MCP <server> 끊김')
})

test('review requests to #team-core-platform-pr-review are pre-approved in the coordinator and worker rules', () => {
  expect(workerPrompt('fix', 'c', 'x')).toContain(REVIEW_REQUEST_RULE)
  expect(REVIEW_REQUEST_RULE).toContain('C0AR17WDTQ9')
  expect(REVIEW_REQUEST_RULE).toContain('READY')
  const rules = coordRules(on({}))
  expect(rules).toContain('C0AR17WDTQ9')
  expect(rules).toContain('without a decision brief')
})

test('coord: rules forbid an early hand-back and tell the coordinator to answer in-scope asks', () => {
  const rules = coordRules(emptyLedger('sid', 'cc-mods-d9', NOW))
  expect(rules).toContain('Do not `coord_close` (hand back) a worker whose intent is not finished')
  expect(rules).toContain('answer yes yourself')
  expect(rules).toContain('every open request of the other party')
})

test('handbackWarning: blocked:question or an open PR stops a hand-back', () => {
  const a = worker({ relation: 'adopted' })
  expect(handbackWarning(a)).toBeUndefined()
  expect(handbackWarning({ ...a, status: { at: NOW, state: 'working' } })).toBeUndefined()
  expect(handbackWarning({ ...a, status: { at: NOW, state: 'blocked', kind: 'question', needs: 'Luther 메시지 초안' } })).toContain('blocked:question')
  expect(handbackWarning({ ...a, status: { at: NOW, state: 'blocked', kind: 'wait' } })).toBeUndefined()
  expect(handbackWarning({ ...a, status: { at: NOW, state: 'working', link: 'https://github.com/o/r/pull/3' } })).toContain('open PR')
  expect(handbackWarning({ ...a, status: { at: NOW, state: 'done', link: 'https://github.com/o/r/pull/3' } })).toBeUndefined()
  expect(handbackWarning(a, true)).toContain('open PR')
})
