import { direct, solve, verify } from '../engine.mjs'
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
const seed = 781230
let x = seed
function rand(n) {
  x = (Math.imul(x, 1664525) + 1013904223) >>> 0
  return Math.floor((n * x) / 2 ** 32)
}
const reviewers = Array.from({ length: 400 }, (_, i) => ({ id: 'R' + i, group: 'G' + (i % 40), cap: 4 }))
const papers = Array.from({ length: 600 }, (_, i) => {
  const assigned = [0, 1].map((k) => reviewers[(2 * i + k) % 400].id)
  const pool = new Set(assigned)
  while (pool.size < 16) pool.add(reviewers[rand(400)].id)
  return {
    id: 'P' + i,
    need: 2,
    assigned,
    bids: [...pool].map((id) => [id, rand(101)]),
    locked: assigned.filter(() => rand(20) === 0),
  }
})
const d = { reviewers, papers, absent: reviewers.filter(() => rand(10) === 0).map((r) => r.id) }
const rows = {}
for (let k = 0; k < 4; k++) {
  const methods = ['direct', 'repair', 'quality']
  for (let j = 0; j < 3; j++) {
    const method = methods[(j + k) % 3]
    const t = performance.now()
    const r = method === 'direct' ? direct(d) : solve(d, method)
    if (method !== 'direct') verify(d, r, method)
    const ms = Math.round((performance.now() - t) * 10) / 10
    const { filled, moves, score } = r
    if (k === 0) rows[method] = { filled, moves, score, coldMs: ms, warmMs: [] }
    else rows[method].warmMs.push(ms)
    if (method === 'repair') assert.ok(ms < 5000)
  }
}
const peakMiB = process.resourceUsage().maxRSS / 1024
assert.ok(peakMiB < 512)
console.log(
  JSON.stringify(
    {
      node: process.version,
      platform: process.platform,
      cpu: cpus()[0].model,
      seed,
      absent: d.absent.length,
      locked: papers.flatMap((p) => p.locked).length,
      peakMiB,
      rows,
    },
    null,
    2,
  ),
)
