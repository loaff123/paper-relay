const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const { execFileSync } = require('node:child_process')
const { chromium } = require('playwright')

const here = path.resolve(__dirname, '..')
const root = process.env.STATIC_ROOT || here
const capture = process.env.CAPTURE
const prefix = '/paper-relay/'
const demo = JSON.parse(fs.readFileSync(path.join(here, 'example.json'), 'utf8'))
const files = new Set([
  'index.html',
  'style.css',
  'app.mjs',
  'engine.mjs',
  'flow.mjs',
  'worker.mjs',
  'example.json',
  'LICENSE',
])
const mime = {
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.html': 'text/html',
}
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname
  const file = pathname.slice(prefix.length) || 'index.html'
  if (req.method !== 'GET' || !pathname.startsWith(prefix) || !files.has(file))
    return res.writeHead(404).end()
  fs.readFile(path.join(root, file), (err, buf) => {
    if (err) return res.writeHead(404).end()
    res.setHeader('Content-Type', (mime[path.extname(file)] || 'text/plain') + '; charset=utf-8')
    res.end(buf)
  })
})

// Derive the change set from panels alone, independently of the exchange trails.
function checkCSV(text, input, report) {
  const [header, ...rows] = text.trim().split(/\r?\n/)
  assert.equal(header, 'paper,reviewer,action,score')
  const expected = []
  for (const [i, paper] of input.papers.entries()) {
    const scores = new Map(paper.bids)
    const after = report.assignments[i]
    for (const id of paper.assigned) {
      if (!after.includes(id)) expected.push([paper.id, id, 'remove', scores.get(id)].join(','))
    }
    for (const id of after) {
      if (!paper.assigned.includes(id)) expected.push([paper.id, id, 'add', scores.get(id)].join(','))
    }
  }
  assert.deepEqual(rows.sort(), expected.sort())
}

async function exercise(browser, url, width, { verify }, cliBytes) {
  const mobile = width < 500
  const page = await browser.newPage({
    viewport: { width, height: mobile ? 844 : 940 },
    isMobile: mobile,
    hasTouch: mobile,
  })
  page.setDefaultTimeout(15000)
  const get = (id) => page.locator('#' + id)
  const click = (el) => (mobile ? el.tap() : el.click())
  const save = (name, bytes) => {
    if (capture) fs.writeFileSync(path.join(capture, width + '-' + name), bytes)
  }
  const errors = [],
    issues = [],
    requests = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('requestfailed', (r) => errors.push([r.url(), r.failure()?.errorText]))
  page.on('response', (r) => {
    if (!r.ok() && r.status() !== 304) errors.push([r.status(), r.url()])
  })
  page.on('request', (r) => requests.push([r.method(), r.url()]))
  async function checkView(label) {
    assert.deepEqual(
      await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth <= innerWidth]),
      [width, true],
      label + ' viewport or overflow',
    )
    const violations = await page.evaluate(async () => {
      const report = await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      })
      return report.violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])])
    })
    if (violations.length) issues.push({ label, violations })
    if (capture) save(label + '.png', await page.screenshot({ fullPage: true, animations: 'disabled' }))
  }
  async function expectResult(filled, moves, score) {
    await page.waitForFunction(
      (expected) =>
        Object.entries(expected).every(
          ([id, value]) => document.getElementById(id)?.textContent.trim() === String(value),
        ),
      { filled, moves, score },
    )
  }
  async function download(id) {
    const pending = page.waitForEvent('download')
    await click(get(id))
    const file = await pending
    assert(
      file
        .suggestedFilename()
        .toLowerCase()
        .endsWith(id === 'csv' ? '.csv' : '.json'),
    )
    return fs.readFileSync(await file.path(), 'utf8')
  }
  async function exportsFor(input, label) {
    const json = await download('json')
    if (label === 'demo') assert.equal(json, cliBytes)
    const record = JSON.parse(json)
    assert(verify(input, record))
    const snapshot = await download('input')
    assert.deepEqual(JSON.parse(snapshot), input)
    const csv = await download('csv')
    checkCSV(csv, input, record)
    save(label + '.json', json)
    save(label + '-input.json', snapshot)
    save(label + '.csv', csv)
  }
  const upload = (text) =>
    get('file').setInputFiles({
      name: 'scenario.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    })
  try {
    await page.goto(url)
    await expectResult(12, 2, 900)
    assert.match(await page.locator('html').getAttribute('lang'), /^en/)
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
    await checkView('demo')
    for (const selector of ['#buttons', '.trail:first-child']) {
      assert(await page.locator(selector).evaluate((e) => e.scrollHeight <= e.clientHeight + 1))
    }
    assert.equal(
      await page
        .locator('.trail:first-child .node')
        .evaluateAll((nodes) => new Set(nodes.map((e) => e.offsetTop)).size),
      1,
    )

    await exportsFor(demo, 'demo')
    await get('who').fill('G5')
    assert.equal(await page.locator('#buttons button:visible').count(), 2)
    await get('who').fill('')
    await get('subset').selectOption('changes')
    assert.equal(await page.locator('#table tbody tr:visible').count(), 4)
    await get('find').fill('P02')
    assert.equal(await page.locator('#table tbody tr:visible').count(), 1)
    await get('find').fill('')
    await get('subset').selectOption('all')
    const lock = get('lock-1-R2')
    await click(lock)
    await expectResult(11, 0, 855)
    assert.equal(await lock.getAttribute('aria-pressed'), 'true')
    const locked = structuredClone(demo)
    locked.papers[1].locked.push('R2')
    await exportsFor(locked, 'locked')
    await click(lock)
    await expectResult(12, 2, 900)
    assert.equal(await lock.getAttribute('aria-pressed'), 'false')
    const r4 = get('r-R4')
    assert.equal(await r4.getAttribute('aria-pressed'), 'false')
    if (mobile) await r4.tap()
    else await r4.press('Enter')
    await expectResult(11, 0, 855)
    assert.equal(await r4.getAttribute('aria-pressed'), 'true')
    assert.match(await get('shortage').innerText(), /P01/)
    await checkView('shortage')
    await exportsFor({ ...demo, absent: ['R1', 'R4'] }, 'shortage')
    await click(get('demo'))
    await expectResult(12, 2, 900)
    await click(get('lang'))
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
    assert.match(await page.locator('body').innerText(), /[\u4e00-\u9fff]{4}/)
    await expectResult(12, 2, 900)
    await checkView('zh')
    const noLoss = { ...demo, absent: [] }
    await upload(JSON.stringify(noLoss))
    await expectResult(12, 0, 960)
    assert(!(await get('error').isVisible()))
    await upload('{"papers":')
    await get('error').waitFor({ state: 'visible' })
    assert.equal(await get('error').getAttribute('role'), 'alert')
    assert((await get('error').innerText()).trim())
    await expectResult(12, 0, 960)
    assert.deepEqual(JSON.parse(await download('input')), noLoss)
    assert(verify(noLoss, JSON.parse(await download('json'))))
    await checkView('invalid')
    await page.reload()
    await expectResult(12, 2, 900)
    assert(requests.every(([method, u]) => method === 'GET' && u.startsWith(url)))
    assert.deepEqual(errors, [])
    assert.deepEqual(issues, [])
  } finally {
    console.log(JSON.stringify({ width, requests: requests.length, errors, issues }))
    await page.close()
  }
}

async function main() {
  const model = await import('../engine.mjs')
  const cliBytes = execFileSync(process.execPath, ['cli.mjs', '--json'], { cwd: here, encoding: 'utf8' })
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  try {
    let url = process.argv[2]
    if (!url) {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      url = 'http://127.0.0.1:' + server.address().port + prefix
    }
    assert.equal(new URL(url).pathname, prefix)
    if (capture) fs.mkdirSync(capture, { recursive: true })
    for (const width of [1280, 390]) await exercise(browser, url, width, model, cliBytes)
  } finally {
    await browser.close()
    if (server.listening) server.close()
  }
}

main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
