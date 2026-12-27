import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { direct, solve, verify } from '../engine.mjs'
if (process.argv[2] === '--crosscheck' && process.stdout.isTTY) throw Error('Use crosscheck.py')
const data = readFileSync(0)
const sha256 = createHash('sha256').update(data).digest('hex')
assert.equal(
  sha256,
  'bd62012300305b2a474590753d7357f8f9acde26152c87a091cad1c1bbd14ca0',
  'expected PrefLib 00037-00000001.cat',
)
const rows = data
  .toString()
  .trim()
  .split('\n')
  .filter((s) => !s.startsWith('#'))
assert.equal(rows.length, 201)
const papers = Array.from({ length: 613 }, (_, i) => ({
  id: 'P' + (i + 1),
  need: 2,
  bids: [],
  assigned: [],
  locked: [],
}))
const categories = [0, 0, 0, 0]
const reviewers = rows.map((row, i) => {
  const id = 'R' + i
  assert.ok(row.startsWith('1: '))
  const groups = row.slice(3).match(/\{[^}]*\}|\d+/g)
  assert.equal(groups.length, 4)
  const seen = new Set()
  groups.forEach((s, j) => {
    for (const key of s.match(/\d+/g) || []) {
      const p = papers[Number(key) - 1]
      assert.ok(p && !seen.has(p))
      seen.add(p)
      categories[j]++
      if (j < 2) p.bids.push([id, 100 - 50 * j])
    }
  })
  assert.ok(seen.size <= 613)
  return { id, group: id, cap: 7 }
})
const seed = 91625
let x = seed
function sample() {
  const ids = reviewers.map((r) => r.id)
  for (let i = 0; i < 10; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0
    const j = i + Math.floor(((ids.length - i) * x) / 2 ** 32)
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  return ids.slice(0, 10)
}
function summary({ filled, moves, score }) {
  return { filled, moves, score }
}
function exact(d, mode) {
  const r = solve(d, mode)
  verify(d, r, mode)
  return r
}
function run(ps) {
  const d = { reviewers, papers: structuredClone(ps), absent: [] }
  const initial = exact(d, 'score')
  d.papers.forEach((p, i) => {
    p.assigned = initial.assignments[i]
  })
  x = seed
  const trials = Array.from({ length: 8 }, () => {
    d.absent = sample()
    if (process.argv[2] === '--crosscheck') console.log(JSON.stringify(d))
    const greedy = direct(d),
      repair = exact(d, 'repair'),
      score = exact(d, 'score'),
      quality = exact(d, 'quality')
    assert.ok(
      repair.filled >= greedy.filled &&
        score.filled === repair.filled &&
        repair.moves <= score.moves &&
        repair.score <= score.score,
    )
    assert.ok(
      quality.score === score.score &&
        quality.filled === score.filled &&
        quality.moves <= score.moves &&
        repair.moves <= quality.moves,
    )
    return {
      quality: summary(quality),
      forced: repair.forced,
      direct: summary(greedy),
      repair: summary(repair),
      scoreOnly: summary(score),
    }
  })
  return { papers: ps.length, slots: initial.slots, initial: summary(initial), trials }
}
const report = {
  dataset: 'PrefLib 00037-00000001, bids only. All panels and withdrawals simulated.',
  sha256,
  categories,
  seed,
  all: run(papers),
  threeOrMore: run(papers.filter((p) => p.bids.length >= 3)),
}
if (process.argv[2] !== '--crosscheck') console.log(JSON.stringify(report, null, 2))
