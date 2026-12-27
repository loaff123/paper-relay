// Residual network. Every forward arc has a reverse arc with negated cost.
export class Network {
  constructor() {
    this.adj = [[], []]
    this.edges = []
  }
  vertex() {
    return this.adj.push([]) - 1
  }
  arc(u, v, capacity, cost = 0) {
    const a = { u, v, left: capacity, capacity, cost }
    const b = { u: v, v: u, left: 0, cost: -cost }
    a.back = b
    b.back = a
    this.adj[u].push(a)
    this.adj[v].push(b)
    this.edges.push(a)
    return a
  }
  reachable() {
    const seen = new Uint8Array(this.adj.length),
      q = [0]
    seen[0] = 1
    for (const u of q)
      for (const e of this.adj[u]) {
        if (e.left && !seen[e.v]) {
          seen[e.v] = 1
          q.push(e.v)
        }
      }
    return q.sort((a, b) => a - b)
  }
  // Dijkstra on reduced costs, stopping when sink 1 is settled.
  price(pi) {
    const d = new Float64Array(pi.length).fill(Infinity)
    const heap = []
    d[0] = 0
    push(heap, [0, 0])
    while (heap.length) {
      const [cost, u] = pop(heap)
      if (d[u] !== cost) continue
      if (u === 1) {
        // Truncation preserves feasibility including arcs from unreachable nodes.
        for (let i = 0; i < pi.length; i++) pi[i] += Math.min(cost, d[i])
        return true
      }
      for (const { v, left, cost: c } of this.adj[u]) {
        if (!left) continue
        const next = cost + c + pi[u] - pi[v]
        if (next < d[v]) {
          d[v] = next
          push(heap, [next, v])
        }
      }
    }
    return false
  }
  // Send a blocking flow through tight arcs. Each s-t path includes a
  // unit-capacity assignment. An explicit path stack avoids recursion.
  block(pi) {
    const depth = new Int32Array(pi.length).fill(-1),
      next = new Int32Array(pi.length)
    const q = [0]
    depth[0] = 0
    const tight = (e) => e.left > 0 && e.cost + pi[e.u] === pi[e.v]
    for (const u of q) {
      if (u === 1) break
      for (const e of this.adj[u])
        if (tight(e) && depth[e.v] < 0) {
          depth[e.v] = depth[u] + 1
          q.push(e.v)
        }
    }
    if (depth[1] < 0) return 0
    const path = []
    let u = 0,
      count = 0
    while (true) {
      if (u === 1) {
        for (const e of path) {
          e.left--
          e.back.left++
        }
        path.length = 0
        u = 0
        count++
        continue
      }
      const list = this.adj[u]
      while (next[u] < list.length) {
        const e = list[next[u]]
        if (tight(e) && depth[e.v] === depth[u] + 1) break
        next[u]++
      }
      if (next[u] === list.length) {
        if (!u) return count
        depth[u] = -1
        u = path.pop().u
        next[u]++
      } else {
        const e = list[next[u]]
        path.push(e)
        u = e.v
      }
    }
  }
  optimise() {
    const pi = Array(this.adj.length).fill(0)
    while (this.price(pi)) {
      if (!this.block(pi)) throw Error('internal')
      while (this.block(pi)) {}
    }
    return pi
  }
}
function push(h, item) {
  let k = h.length
  h.push(item)
  while (k) {
    const p = (k - 1) >> 1
    if (h[p][0] <= item[0]) break
    h[k] = h[p]
    k = p
  }
  h[k] = item
}
function pop(h) {
  const first = h[0],
    last = h.pop()
  if (h.length) {
    let i = 0
    while (2 * i + 1 < h.length) {
      let j = 2 * i + 1
      if (j + 1 < h.length && h[j + 1][0] < h[j][0]) j++
      if (h[j][0] >= last[0]) break
      h[i] = h[j]
      i = j
    }
    h[i] = last
  }
  return first
}
