import { readFileSync, statSync } from 'node:fs'
import { parse, decode, solve, verify, direct } from './engine.mjs'
const usage =
  'node cli.mjs [--demo | --json | --sweep] [plan.json]  or  node cli.mjs --verify plan.json report.json'
const read = (path, limit) => {
  const stat = statSync(path)
  if (!stat.isFile() || stat.size > limit) throw Error('size or file')
  return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path))
}
function run(args) {
  const op = args[0]?.startsWith('--') ? args.shift() : '--demo'
  if (op === '--help') return console.log(usage)
  if (
    !['--demo', '--json', '--sweep', '--verify'].includes(op) ||
    (op === '--verify' ? args.length !== 2 : args.length > 1)
  )
    throw Error(usage)
  const d = parse(
    read(
      !args.length || args[0] === '-' ? new URL('./example.json', import.meta.url) : args[0],
      2097152,
    ),
  )
  if (op === '--verify') {
    verify(d, decode(read(args[1], 8388608), 8388608))
    return console.log('Verified maximum coverage, minimum moves and best score at those priorities.')
  }
  if (op === '--sweep') {
    if (d.reviewers.length * d.papers.reduce((s, p) => s + 1 + p.bids.length, 0) > 100000)
      throw Error('sweep budget exceeded')
    console.log('absent,slots,filled,forced,moves,score')
    for (const { id } of d.reviewers) {
      const plan = { ...d, absent: [id] },
        r = solve(plan)
      verify(plan, r)
      console.log([id, r.slots, r.filled, r.forced, r.moves, r.score].join(','))
    }
    return
  }
  const r = solve(d)
  verify(d, r)
  if (op === '--json') return console.log(JSON.stringify(r, null, 2))
  const quality = solve(d, 'quality')
  verify(d, quality, 'quality')
  for (const [method, t] of [
    ['Direct', direct(d)],
    ['Repair', r],
    ['Score first', quality],
  ])
    console.log(
      method +
        '  ' +
        t.filled +
        '/' +
        t.slots +
        ' filled, ' +
        t.moves +
        ' moves, ' +
        t.score +
        ' points',
    )
  console.log('Forced removals: ' + r.forced + ' | verified upper bound: ' + r.certificate.bound)
  for (const path of r.paths) console.log(path.join(' -> '))
  for (const [paper, n] of r.missing) console.log(paper + ' short by ' + n)
}
try {
  run(process.argv.slice(2))
} catch (e) {
  console.error('Paper Relay: ' + (e.code || e.message))
  process.exitCode = 1
}
