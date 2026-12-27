import { Network } from './flow.mjs'
const check = (ok, msg = 'invalid') => {
  if (!ok) throw Error(msg)
}
const integer = (v, n) => Number.isInteger(v) && v >= 0 && v <= n
const label = (x) => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(x)
const shape = (x, keys) =>
  x &&
  typeof x === 'object' &&
  !Array.isArray(x) &&
  Object.keys(x).length === keys.length &&
  keys.every((k) => Object.hasOwn(x, k))
const list = (x, max) => Array.isArray(x) && x.length <= max
const distinct = (a) => new Set(a).size === a.length
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)
// JSON.parse checks syntax first. Scan complete tokens to catch duplicate
// keys (including escaped spellings) and fractional or rounded number literals.
export function decode(text, limit = 2097152) {
  check(typeof text === 'string' && new TextEncoder().encode(text).length <= limit, 'size')
  let d
  try {
    d = JSON.parse(text)
  } catch {
    throw Error('json')
  }
  const stack = []
  for (const m of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)) {
    const token = m[0]
    if (token === '{' || token === '[') {
      check(stack.length < 10, 'depth')
      stack.push(token === '{' ? new Set() : null)
    } else if (token === '}' || token === ']') stack.pop()
    else if (token.endsWith(':')) {
      const key = JSON.parse(token.slice(0, -1))
      check(!stack.at(-1).has(key), 'duplicate')
      stack.at(-1).add(key)
    } else if (token[0] !== '"') check(/^\d+$/.test(token), 'integer')
  }
  return d
}
export function parse(text) {
  const d = decode(text)
  validate(d)
  return d
}
export function validate(d) {
  check(shape(d, ['reviewers', 'papers', 'absent']), 'schema')
  check(list(d.reviewers, 700) && d.reviewers.length && list(d.papers, 900) && d.papers.length, 'size')
  const people = new Map(),
    load = new Map(),
    locked = new Map(),
    names = new Set()
  for (const r of d.reviewers) {
    check(
      shape(r, ['id', 'group', 'cap']) &&
        label(r.id) &&
        label(r.group) &&
        integer(r.cap, 100) &&
        !people.has(r.id),
      'reviewer',
    )
    people.set(r.id, r)
    load.set(r.id, 0)
    locked.set(r.id, 0)
  }
  const validIds = (a, max) => list(a, max) && distinct(a) && a.every((id) => people.has(id))
  check(validIds(d.absent, people.size), 'absent')
  const absent = new Set(d.absent)
  let slots = 0,
    edges = 0,
    pinned = 0
  const bids = []
  for (const p of d.papers) {
    check(
      shape(p, ['id', 'need', 'bids', 'assigned', 'locked']) &&
        label(p.id) &&
        !names.has(p.id) &&
        integer(p.need, 10) &&
        p.need > 0,
      'paper',
    )
    names.add(p.id)
    check(list(p.bids, people.size), 'bid')
    slots += p.need
    edges += p.bids.length
    check(slots <= 3000 && edges <= 30000, 'size')
    const scores = new Map()
    for (const row of p.bids) {
      check(
        list(row, 2) &&
          row.length === 2 &&
          people.has(row[0]) &&
          !scores.has(row[0]) &&
          integer(row[1], 100),
        'bid',
      )
      scores.set(...row)
    }
    bids.push(scores)
    check(
      validIds(p.assigned, p.need) && distinct(p.assigned.map((id) => people.get(id).group)),
      'original',
    )
    for (const id of p.assigned) {
      load.set(id, load.get(id) + 1)
      check(scores.has(id) && load.get(id) <= people.get(id).cap, 'original')
    }
    check(validIds(p.locked, p.need) && p.locked.every((id) => p.assigned.includes(id)), 'locked')
    for (const id of p.locked) {
      locked.set(id, locked.get(id) + 1)
      pinned++
    }
  }
  return { people, bids, absent, locked, slots, pinned }
}
function build(d, mode) {
  check(mode === 'repair' || mode === 'score' || mode === 'quality', 'mode')
  const ctx = validate(d)
  const { people, absent, locked, pinned, slots } = ctx
  const g = new Network(),
    nodes = new Map(),
    loads = new Map()
  const premium = mode === 'repair' ? 100 * (slots - pinned) + 1 : mode === 'quality' ? 1 : 0
  const weight = mode === 'quality' ? slots - pinned + 1 : 1
  for (const r of d.reviewers) {
    const u = g.vertex()
    nodes.set(r.id, u)
    loads.set(r.id, g.arc(u, 1, absent.has(r.id) ? 0 : r.cap - locked.get(r.id)))
  }
  const papers = d.papers.map((p) => {
    const u = g.vertex()
    const root = g.arc(0, u, p.need - p.locked.length)
    const used = new Set(p.locked.map((id) => people.get(id).group))
    const arcs = new Map(),
      groups = new Map()
    for (const [id, score] of p.bids) {
      const group = people.get(id).group
      if (absent.has(id) || used.has(group)) continue
      if (!groups.has(group)) groups.set(group, g.arc(u, g.vertex(), 1))
      const gate = groups.get(group)
      const cost = (100 - score) * weight + (p.assigned.includes(id) ? 0 : premium)
      arcs.set(id, { gate, arc: g.arc(gate.v, nodes.get(id), 1, cost) })
    }
    return { u, root, arcs }
  })
  return { ctx, g, papers, loads }
}
// The change graph has reviewer -> paper arcs for removals and
// paper -> reviewer arcs for additions. At each intermediate vertex
// pair incoming with outgoing in input order. Leftovers start trails.
function trails(d, a) {
  const edges = [],
    incoming = new Map(),
    outgoing = new Map()
  function add(u, v) {
    const edge = { from: u, to: v }
    edges.push(edge)
    for (const [map, key] of [
      [incoming, v],
      [outgoing, u],
    ]) {
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(edge)
    }
  }
  d.papers.forEach((p, i) => {
    const node = 'P:' + p.id
    for (const id of p.assigned) if (!a[i].includes(id)) add('R:' + id, node)
    for (const id of a[i]) if (!p.assigned.includes(id)) add(node, 'R:' + id)
  })
  const next = new Map(),
    starts = []
  for (const [u, out] of outgoing) {
    const ins = incoming.get(u) || []
    out.forEach((e, i) => {
      if (i < ins.length) next.set(ins[i], e)
      else starts.push(e)
    })
  }
  const seen = new Set(),
    paths = []
  for (let edge of [...starts, ...edges]) {
    if (seen.has(edge)) continue
    const path = [edge.from]
    while (edge && !seen.has(edge)) {
      seen.add(edge)
      path.push(edge.to)
      edge = next.get(edge)
    }
    paths.push(path)
  }
  return paths
}
function measure(d, assignments, ctx) {
  const { people, bids, absent, slots } = ctx
  const load = new Map()
  let filled = 0,
    moves = 0,
    forced = 0,
    score = 0
  check(list(assignments, d.papers.length) && assignments.length === d.papers.length, 'assignments')
  const missing = []
  for (const [i, p] of d.papers.entries()) {
    const a = assignments[i]
    check(list(a, p.need) && distinct(a) && p.locked.every((id) => a.includes(id)), 'assignment')
    const groups = new Set()
    for (const id of a) {
      check(bids[i].has(id) && (!absent.has(id) || p.locked.includes(id)), 'eligibility')
      const r = people.get(id)
      load.set(id, (load.get(id) || 0) + 1)
      check(load.get(id) <= r.cap && !groups.has(r.group), 'capacity')
      groups.add(r.group)
      score += bids[i].get(id)
      filled++
    }
    for (const id of p.assigned)
      if (!a.includes(id)) {
        if (absent.has(id)) forced++
        else moves++
      }
    if (a.length < p.need) missing.push([p.id, p.need - a.length])
  }
  return { slots, filled, moves, forced, score, missing }
}
function proof(d, net, pi) {
  const { g, papers, ctx } = net
  const cut = g.reachable()
  const side = new Set(cut)
  check(!side.has(1), 'augmenting path')
  for (const edges of g.adj)
    for (const e of edges) if (e.left) check(e.cost + pi[e.u] >= pi[e.v], 'reduced cost')
  let bound = ctx.pinned
  for (const e of g.edges) if (side.has(e.u) && !side.has(e.v)) bound += e.capacity
  const blocked = []
  let demand = 0
  for (const [i, p] of d.papers.entries())
    if (side.has(papers[i].u)) {
      blocked.push(p.id)
      demand += p.need - p.locked.length
    }
  // Outside papers contribute their entire demand via source arcs, and
  // pinned reviews are constants. Remaining cut capacity bounds this set.
  const capacity = bound - (ctx.slots - demand)
  return { pi, cut, bound, blocked, demand, capacity }
}
export function solve(d, mode = 'repair') {
  const net = build(d, mode),
    { ctx, g, papers } = net
  const pi = g.optimise()
  const assignments = d.papers.map((p, i) => [
    ...p.locked,
    ...Array.from(papers[i].arcs)
      .filter(([, e]) => e.arc.back.left)
      .map(([id]) => id),
  ])
  const stats = measure(d, assignments, ctx)
  const certificate = proof(d, net, pi)
  check(certificate.bound === stats.filled, 'cut')
  return {
    format: 'paper-relay/1',
    mode,
    paperIds: d.papers.map((p) => p.id),
    assignments,
    ...stats,
    paths: trails(d, assignments),
    certificate,
  }
}
// Recreate the flow from assignments. No call to the optimiser is needed.
export function verify(d, r, mode = 'repair') {
  const net = build(d, mode)
  check(r?.format === 'paper-relay/1' && r.mode === mode, 'mode')
  check(
    same(
      r.paperIds,
      d.papers.map((p) => p.id),
    ),
    'paper IDs',
  )
  check(
    shape(r, [
      'format',
      'mode',
      'paperIds',
      'assignments',
      'slots',
      'filled',
      'moves',
      'forced',
      'score',
      'missing',
      'paths',
      'certificate',
    ]),
    'report',
  )
  const stats = measure(d, r.assignments, net.ctx)
  for (const k of Object.keys(stats)) check(same(stats[k], r[k]), 'summary')
  const take = (e) => {
    check(e.left > 0, 'capacity')
    e.left--
    e.back.left++
  }
  r.assignments.forEach((a, i) => {
    const { arcs, root } = net.papers[i]
    for (const id of a)
      if (!d.papers[i].locked.includes(id)) {
        const { gate, arc } = arcs.get(id)
        for (const e of [root, gate, arc, net.loads.get(id)]) take(e)
      }
  })
  const pi = r.certificate?.pi
  check(
    Array.isArray(pi) && pi.length === net.g.adj.length && Array.from(pi).every((v) => integer(v, 1e13)),
    'potentials',
  )
  const expected = proof(d, net, pi)
  check(
    shape(r.certificate, Object.keys(expected)) &&
      expected.bound === stats.filled &&
      Object.keys(expected).every((k) => same(expected[k], r.certificate[k])),
    'certificate',
  )
  check(same(trails(d, r.assignments), r.paths), 'paths')
  return true
}
// Keep all remaining assignments. Visit papers in input order and take
// the highest eligible bid with spare capacity, breaking ties by bid order.
export function direct(d) {
  const ctx = validate(d),
    { people, absent } = ctx
  const assignments = d.papers.map((p) =>
    p.assigned.filter((id) => !absent.has(id) || p.locked.includes(id)),
  )
  const left = new Map(d.reviewers.map((r) => [r.id, r.cap]))
  for (const id of assignments.flat()) left.set(id, left.get(id) - 1)
  d.papers.forEach((p, i) => {
    const a = assignments[i],
      groups = new Set(a.map((id) => people.get(id).group))
    for (const [id] of p.bids.slice().sort((a, b) => b[1] - a[1])) {
      if (a.length === p.need) break
      const g = people.get(id).group
      if (!absent.has(id) && left.get(id) && !groups.has(g)) {
        a.push(id)
        groups.add(g)
        left.set(id, left.get(id) - 1)
      }
    }
  })
  return { assignments, ...measure(d, assignments, ctx) }
}
