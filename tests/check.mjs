import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { solve, direct, verify, parse, decode } from '../engine.mjs'
const d = parse(readFileSync(new URL('../example.json', import.meta.url), 'utf8'))
const r = solve(d),
  q = solve(d, 'quality'),
  g = direct(d)
const stats = (x) => [x.filled, x.moves, x.score]
assert.deepEqual(stats(r), [12, 2, 900])
assert.deepEqual(stats(q), [12, 4, 1010])
assert.deepEqual(stats(g), [11, 0, 855])
assert.ok(verify(d, r) && verify(d, q, 'quality'))
assert.deepEqual(r.paths[0], ['R:R1', 'P:P01', 'R:R2', 'P:P02', 'R:R3', 'P:P03', 'R:R4'])
assert.ok(r.assignments[5].includes('R1'))
let count = 0
function reject(f, reason) {
  assert.throws(f, reason)
  count++
}
function bad(change, reason) {
  const fake = structuredClone(r)
  change(fake)
  reject(() => verify(d, fake), reason)
}
bad((x) => x.certificate.pi.fill(0), /reduced cost/)
bad((x) => (x.certificate.pi[0] = 1e14), /potentials/)
bad((x) => x.certificate.bound++, /certificate/)
bad((x) => x.certificate.cut.push(1), /certificate/)
bad((x) => x.paths.pop(), /paths/)
bad((x) => x.paperIds.reverse(), /paper IDs/)
bad((x) => (x.moves = 0), /summary/)
bad((x) => x.assignments[5].shift(), /assignment/)
bad((x) => (x.assignments[0][1] = 'R1'), /eligibility/)
bad((x) => (x.assignments[0][1] = 'R5'), /capacity/)
bad((x) => (x.assignments[1][1] = 'R2'), /capacity/)
bad((x) => (x.unverified = true), /report/)
// Both rival plans have accurate scores and meet hard constraints. One
// leaves a seat that could be filled, the other sacrifices retention.
reject(() => verify(d, { ...r, ...g }), /augmenting path/)
reject(() => verify(d, { ...q, mode: 'repair' }), /reduced cost/)
const shortage = { ...d, absent: ['R1', 'R4'] }
const s = solve(shortage)
assert.ok(verify(shortage, s))
assert.deepEqual(s.missing, [['P01', 1]])
assert.deepEqual(s.certificate.blocked, ['P01', 'P02', 'P03'])
assert.deepEqual([s.certificate.demand, s.certificate.capacity], [5, 4])
s.certificate.capacity++
reject(() => verify(shortage, s), /certificate/)
const unchanged = { ...d, absent: [] }
const original = solve(unchanged)
assert.deepEqual(stats(original), stats(direct(unchanged)))
assert.deepEqual(original.paths, [])
const locked = structuredClone(d)
locked.papers[1].locked = ['R2']
assert.deepEqual(stats(solve(locked)), [11, 0, 855])
for (const [i, p] of d.reviewers.entries()) {
  const one = { ...d, absent: [p.id] },
    out = solve(one)
  assert.ok(verify(one, out))
  assert.equal(out.filled, [5, 6, 11].includes(i) ? 11 : 12)
}
for (const f of [
  (a) => (a.reviewers[0].id = '-19'),
  (a) => (a.reviewers[0].id = 'R2'),
  (a) => (a.reviewers[0].group = 'a,b'),
  (a) => (a.reviewers[0].cap = 2),
  (a) => (a.papers[0].need = 11),
  (a) => (a.papers[0].assigned = ['R5', 'R8']),
  (a) => (a.papers[0].locked = ['R3']),
  (a) => a.papers[0].bids.push(['R1', 60]),
  (a) => (a.papers[0].bids[0][1] = 101),
  (a) => a.absent.push('unknown'),
  (a) => a.absent.push('R1'),
  (a) => (a.papers[1].title = 'hidden'),
  (a) => (a.reviewers = Array(701).fill(a.reviewers[0])),
]) {
  const changed = structuredClone(d)
  f(changed)
  reject(() => parse(JSON.stringify(changed)), Error)
}
reject(() => decode('{"absent":["A"],"abs\\u0065nt":[]}'), /duplicate/)
reject(() => decode('1.000000000000001'), /integer/)
reject(() => parse(' '.repeat(2097153)), /size/)
reject(() => parse('{'), /json/)
assert.equal(decode('{"a":"b\\\\c"}').a, 'b\\c')
// A single long exchange with no direct spare until the last paper.
const chain = {
  reviewers: Array.from({ length: 700 }, (_, i) => ({ id: String(i), group: String(i), cap: 1 })),
  papers: Array.from({ length: 699 }, (_, i) => ({
    id: String(i),
    need: 1,
    bids: [
      [String(i), 100],
      [String(i + 1), 0],
    ],
    assigned: [String(i)],
    locked: [],
  })),
  absent: ['0'],
}
const long = solve(chain)
assert.ok(verify(chain, long))
assert.deepEqual(stats(long), [699, 698, 0])
assert.equal(long.paths[0].length, 1399)
console.log(
  'Verified 12 single departures, tie, lock, shortage, 699-paper chain and ' +
    count +
    ' JS negative controls.',
)
