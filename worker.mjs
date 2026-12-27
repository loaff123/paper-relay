import { solve, verify, direct } from './engine.mjs'
self.onmessage = ({ data }) => {
  try {
    const r = solve(data),
      q = solve(data, 'quality')
    verify(data, r)
    verify(data, q, 'quality')
    self.postMessage({ r, q, g: direct(data) })
  } catch {
    self.postMessage({ error: true })
  }
}
