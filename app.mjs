import { parse } from './engine.mjs'
const el = (id) => document.getElementById(id)
let zh = false,
  demo,
  plan,
  result,
  custom = false,
  working = false
const t = (en, cn) => (zh ? cn : en)
const label = (id, en, cn) => (el(id).textContent = t(en, cn))
const html = (id, value) => (el(id).innerHTML = value)
const json = (data) => JSON.stringify(data, null, 2) + '\n'
function download(name, data, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
function changes() {
  const rows = ['paper,reviewer,action,score']
  plan.papers.forEach((p, i) => {
    const bids = new Map(p.bids),
      after = result.r.assignments[i]
    for (const [before, next, verb] of [
      [p.assigned, after, 'remove'],
      [after, p.assigned, 'add'],
    ])
      for (const id of before)
        if (!next.includes(id)) rows.push([p.id, id, verb, bids.get(id)].join(','))
  })
  return rows.join('\r\n') + '\r\n'
}
function describe() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en'
  document.title = t('Paper Relay · Review assignments', 'Paper Relay · 审稿分配')
  label('lang', '简体中文', 'English')
  label('open', 'Import JSON', '导入 JSON')
  label('demo', 'Reset example', '恢复示例')
  label('title', 'Repair review assignments', '修复审稿分配')
  label(
    'subtitle',
    'Fill as many seats as possible, keep existing work, then maximise bid scores.',
    '依次追求填满席位、保留原有任务、提高投标总分。',
  )
  label('rosterTitle', 'Reviewer availability', '审稿人状态')
  label(
    'hint',
    'Select a reviewer to mark them out. Select again to bring them back.',
    '点选审稿人模拟退出，再点一次就能恢复。',
  )
  label(
    'foot',
    'Bars show assigned work after repair against each reviewer’s limit. Locked work still counts.',
    '横条表示修复后任务数占上限的比例，锁定的任务仍然计入。',
  )
  label('pathTitle', 'How work changes hands', '改派路径')
  html(
    'legend',
    [t('Out', '已退出'), t('Reviewer', '审稿人'), t('Paper', '论文')]
      .map((x) => '<span>' + x + '</span>')
      .join(''),
  )
  label(
    'explain',
    'Reviewer → paper gives up a review. Paper → reviewer assigns one. Read all changes together before acting.',
    '审稿人 → 论文代表移除任务，论文 → 审稿人代表接手任务。请将全部改派作为整体核查。',
  )
  label('how', 'Compare strategies', '方案对比')
  label('planTitle', 'Paper assignments', '逐篇查看')
  for (const [id, name] of [
    ['who', t('Find reviewer or group', '搜索审稿人或组')],
    ['find', t('Paper or reviewer ID', '论文或审稿人 ID')],
  ]) {
    el(id).placeholder = name
    el(id).setAttribute('aria-label', name)
  }
  el('subset').setAttribute('aria-label', t('Show papers', '筛选论文'))
  ;[t('All papers', '全部论文'), t('Changed', '分配有变动'), t('Open seats', '仍有空缺')].forEach(
    (x, i) => (el('subset').options[i].textContent = x),
  )
  label(
    'pin',
    'Click an original reviewer to lock or unlock a review. A lock keeps completed work even after withdrawal. Struck names leave the paper. + marks new assignments. The number in parentheses is the bid score.',
    '点选原审稿人可锁定或解锁任务。锁定的已完成工作在退出后仍会保留。删除线表示移除，+ 表示新增，括号内是投标分数。',
  )
  label('csv', 'Changes CSV', '改派 CSV')
  label('input', 'Scenario JSON', '情景 JSON')
  label('json', 'Report JSON', '报告 JSON')
  label('about', 'Input format and verification', '输入格式与验证')
  html(
    'guide',
    t(
      '<p>Download Scenario JSON as a template. Import a UTF-8 file up to 2 MiB with reviewers (id, group, cap), papers (id, need, assigned, locked, bids) and absent (reviewer IDs). Use anonymous IDs up to 24 ASCII letters, digits, underscores or hyphens, starting with a letter or digit.</p><p>Each [reviewer ID, score] bid explicitly allows a pairing. Remove conflicts before importing. Use integer scores 0–100. Each paper needs 1–10 reviewers with distinct groups. Caps are 0–100. Existing panels must be valid, locks must be a subset. Limits are 700 reviewers, 900 papers, 3,000 seats and 30,000 bids.</p><p>Direct fills gaps in paper order without moves. Score first maximises coverage, then score, then retention. Repair puts retention before score. Moves count original assignments removed from available reviewers. The report includes all panels, a minimum cut and cost potentials. Verify with node cli.mjs --verify scenario.json report.json from the source package.</p>',
      '<p>下载情景 JSON 作为模板。导入不超过 2 MiB 的 UTF-8 文件。reviewers 包含 id、group、cap，papers 包含 id、need、assigned、locked、bids，absent 列出退出者 ID。请使用不超过 24 位的匿名标识，由英文字母、数字、下划线或短横线组成，首位必须是字母或数字。</p><p>每个 [审稿人 ID, 分数] 表示允许配对，导入前请排除利益冲突。分数为 0–100 的整数。每篇稿件需要 1–10 位不同组的审稿人，每人上限 0–100。原分配须有效，锁定任务须为原分配的子集。最多 700 人、900 篇、3000 席和 30000 个投标。</p><p>直接补位按顺序填空，不改派。总分优先在覆盖率最高的前提下先求最高分再尽量保留任务。修复方案优先保留任务再比较分数。改派数指仍在岗人员失去的原任务数。报告包含最终分配、最小割和节点势，可在源码包中运行 node cli.mjs --verify scenario.json report.json 复核。</p>',
    ),
  )
  label(
    'privacy',
    'Local calculation · No invitations sent · Reload restores the example',
    '仅在浏览器中计算 · 不发送邀请 · 刷新后恢复示例',
  )
}
const group = (row, tag = 'td') => row.map((x) => '<' + tag + '>' + x + '</' + tag + '>').join('')
function table(head, body) {
  return '<table><thead><tr>' + group(head, 'th') + '</tr></thead><tbody>' + body + '</tbody></table>'
}
// All interpolated IDs have passed the engine's narrow ASCII allowlist.
// File names and raw input errors are never inserted into HTML.
function show() {
  const { r, q, g } = result
  const focus = document.activeElement.id
  const y = el('buttons').scrollTop,
    z = el('table').scrollTop
  const absent = new Set(plan.absent)
  const load = new Map(plan.reviewers.map(({ id }) => [id, 0]))
  for (const id of r.assignments.flat()) load.set(id, load.get(id) + 1)
  label(
    'source',
    (custom ? 'Imported plan' : 'Fictional example') +
      ' / ' +
      plan.papers.length +
      ' papers · ' +
      load.size +
      ' reviewers',
    (custom ? '已导入' : '虚构示例') + ' / ' + plan.papers.length + ' 篇 · ' + load.size + ' 位审稿人',
  )
  label(
    'status',
    '✓ Verified · ' + (r.slots - r.filled) + ' open',
    '✓ 已验证 · 缺 ' + (r.slots - r.filled) + ' 席',
  )
  html(
    'buttons',
    plan.reviewers
      .map(({ id, group, cap }) => {
        const n = load.get(id),
          out = absent.has(id)
        return (
          '<button id="r-' +
          id +
          '" data-person="' +
          id +
          '" aria-pressed="' +
          out +
          '"><small>' +
          n +
          '/' +
          cap +
          '</small><b>' +
          id +
          '</b><i><em style="width:' +
          (100 * n) / (cap || 1) +
          '%"></em></i><span>' +
          (out ? t('Out · ', '退出 · ') : '') +
          group +
          '</span></button>'
        )
      })
      .join(''),
  )
  const stats = [
    ['filled', t('Filled', '已分配'), r.filled, ' / ' + r.slots],
    ['moves', t('Moves', '改派'), r.moves],
    ['forced', t('Forced drops', '因退出移除'), r.forced],
    ['score', t('Bid score', '投标总分'), r.score],
  ]
  html(
    'stats',
    stats
      .map(
        ([id, name, n, extra]) =>
          '<div><span>' +
          name +
          '</span><strong><b id="' +
          id +
          '">' +
          n +
          '</b><small>' +
          (extra || '') +
          '</small></strong></div>',
      )
      .join(''),
  )
  html(
    'paths',
    r.paths
      .map(
        (path, i) =>
          '<div class="trail"><span class="steps">' +
          String(i + 1).padStart(2, '0') +
          '</span>' +
          path
            .map((key) => {
              const id = key.slice(2)
              return (
                '<span class="node ' +
                (key.startsWith('P:') ? 'paper' : absent.has(id) ? 'out' : '') +
                '">' +
                id +
                '</span>'
              )
            })
            .join('<span class="arrow">→</span>') +
          '</div>',
      )
      .join('') || t('No assignments changed.', '没有改派。'),
  )
  el('shortage').hidden = !r.missing.length
  el('shortage').textContent =
    t('Unfilled seats · ', '空缺席位 · ') +
    r.missing.map(([id, n]) => id + ' × ' + n).join(', ') +
    t('. Verified ceiling: ', '。可分配上限为 ') +
    r.certificate.bound +
    '/' +
    r.slots +
    t(
      '. Papers sharing the bottleneck (including any full ones): ',
      '。涉及瓶颈的论文（可能包括已满员的论文）有 ',
    ) +
    r.certificate.blocked.join(', ') +
    t('. After locks, at most ', '。扣除锁定任务后，这组论文最多可填 ') +
    r.certificate.capacity +
    '/' +
    r.certificate.demand +
    t(' seats can be filled across this group.', ' 席。')
  html(
    'matrix',
    table(
      [t('Strategy', '方案'), t('Filled', '已分配'), t('Moves', '改派'), t('Score', '总分')],
      [
        [t('Direct', '直接补位'), g],
        [t('Repair', '修复方案'), r],
        [t('Score first', '总分优先'), q],
      ]
        .map(
          ([name, a]) =>
            '<tr class="' +
            (a === r ? 'pick' : '') +
            '">' +
            group([name, a.filled, a.moves, a.score]) +
            '</tr>',
        )
        .join(''),
    ),
  )
  label(
    'impact',
    'Repair fills ' +
      (r.filled - g.filled) +
      ' more than direct replacement. Compared to score first, it saves ' +
      (q.moves - r.moves) +
      ' moves at a cost of ' +
      (q.score - r.score) +
      ' points.',
    '修复方案比直接补位多填 ' +
      (r.filled - g.filled) +
      ' 席。与总分优先相比，少改派 ' +
      (q.moves - r.moves) +
      ' 项，总分少 ' +
      (q.score - r.score) +
      '。',
  )
  html(
    'table',
    table(
      [t('Paper', '论文'), t('Original', '原分配'), t('Repaired', '新分配'), t('Open', '空缺')],
      plan.papers
        .map((p, i) => {
          const a = r.assignments[i]
          const bids = new Map(p.bids)
          const old = p.assigned
            .map((id) => {
              const lock = p.locked.includes(id)
              return (
                '<button data-paper="' +
                i +
                '" data-id="' +
                id +
                '" id="lock-' +
                i +
                '-' +
                id +
                '" aria-pressed="' +
                lock +
                '" aria-label="' +
                t('Lock ', '锁定 ') +
                p.id +
                ' ' +
                id +
                '" class="' +
                (a.includes(id) ? '' : 'del') +
                '">' +
                id +
                (lock ? t(' · fixed', ' · 锁定') : '') +
                '</button>'
              )
            })
            .join('')
          return (
            '<tr>' +
            group([
              p.id,
              old || '—',
              a
                .map(
                  (id) =>
                    '<span class="tag' +
                    (p.assigned.includes(id) ? '">' : ' add">+ ') +
                    id +
                    ' <small>(' +
                    bids.get(id) +
                    ')</small></span>',
                )
                .join('') || '—',
              p.need - a.length,
            ]) +
            '</tr>'
          )
        })
        .join(''),
    ),
  )
  filterPeople()
  filterPapers()
  el('buttons').scrollTop = y
  el('table').scrollTop = z
  if (focus) el(focus)?.focus({ preventScroll: true })
}
function filterPeople() {
  if (!plan) return
  const query = el('who').value.toLowerCase().trim()
  const buttons = el('buttons').children
  plan.reviewers.forEach(
    ({ id, group }, i) =>
      (buttons[i].hidden = ![id, group].some((x) => x.toLowerCase().includes(query))),
  )
}
function filterPapers() {
  if (!plan) return
  const query = el('find').value.trim().toLowerCase(),
    filter = el('subset').value
  const rows = el('table').querySelectorAll('tbody tr')
  let count = 0
  plan.papers.forEach((p, i) => {
    const a = result.r.assignments[i]
    const found = [p.id, ...a, ...p.assigned].some((id) => id.toLowerCase().includes(query))
    const changed = a.length !== p.assigned.length || a.some((id) => !p.assigned.includes(id))
    const visible = found && (filter === 'all' || (filter === 'changes' ? changed : a.length < p.need))
    if (visible) count++
    rows[i].hidden = !visible
  })
  el('matches').textContent = count + ' / ' + plan.papers.length
}
el('find').oninput = filterPapers
el('subset').onchange = filterPapers
el('who').oninput = filterPeople
function busy(value) {
  working = value
  for (const btn of document.querySelectorAll('#csv,#input,#json,#demo,#open,#lang'))
    btn.disabled = value
  if (value) {
    el('error').hidden = true
    label('status', 'Solving…', '计算中…')
  }
}
function fail(code) {
  busy(false)
  if (result) show()
  else label('status', 'Unavailable', '不可用')
  el('error').hidden = false
  label(
    'error',
    'Could not apply this scenario. Check the example format. ',
    '无法应用情景，请检查示例格式。',
  )
  el('error').textContent += '(' + code + ')'
}
function run(d, isCustom, reset = true) {
  busy(true)
  const w = new Worker('./worker.mjs', { type: 'module' })
  w.onerror = () => {
    w.terminate()
    fail('worker')
  }
  w.onmessage = ({ data }) => {
    w.terminate()
    if (data.error) return fail('solve')
    if (reset) {
      el('who').value = ''
      el('find').value = ''
      el('subset').value = 'all'
      el('buttons').scrollTop = 0
      el('table').scrollTop = 0
    }
    plan = d
    result = data
    custom = isCustom
    busy(false)
    show()
  }
  w.postMessage(d)
}
el('lang').onclick = () => {
  zh = !zh
  describe()
  if (result) show()
}
el('demo').onclick = () => {
  if (demo) run(demo, false)
}
el('open').onclick = () => el('file').click()
el('file').onchange = async (e) => {
  const f = e.target.files[0]
  if (!f || working) return
  e.target.value = ''
  busy(true)
  try {
    if (f.size > 2097152) throw Error('size')
    run(parse(new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer())), true)
  } catch (error) {
    fail(error.message)
  }
}
function toggle(a, id) {
  if (a.includes(id)) a.splice(a.indexOf(id), 1)
  else a.push(id)
}
function edit(e) {
  const b = e.target.closest('button')
  if (!b || working) return
  const d = structuredClone(plan)
  const { person, paper, id } = b.dataset
  if (person) toggle(d.absent, person)
  else toggle(d.papers[+paper].locked, id)
  if (new TextEncoder().encode(JSON.stringify(d)).length > 2097152) return fail('size')
  run(d, custom, false)
}
el('buttons').onclick = edit
el('table').onclick = edit
el('input').onclick = () => {
  if (plan) download('scenario.json', JSON.stringify(plan))
}
el('json').onclick = () => {
  if (result) download('report.json', json(result.r))
}
el('csv').onclick = () => {
  if (result) download('changes.csv', changes(), 'text/csv;charset=utf-8')
}
describe()
busy(true)
try {
  const response = await fetch('./example.json')
  if (!response.ok) throw Error()
  demo = parse(await response.text())
  run(demo, false)
} catch {
  fail('example')
}
