# Paper Relay

[Try Paper Relay · 在线体验](https://loaff123.github.io/paper-relay/)

When a reviewer leaves, the only suitable replacement may already have a full workload. In the six-paper example, R2 takes P01, R3 takes P02 and R4 takes P03. The last seat becomes reachable through two moves. Direct replacement leaves it empty.

Run the offline example with Node.js 22.12+ from this directory. There are no runtime dependencies.

```sh
node cli.mjs
```

```text
Direct  11/12 filled, 0 moves, 855 points
Repair  12/12 filled, 2 moves, 900 points
Score first  12/12 filled, 4 moves, 1010 points
Forced removals: 2 | verified upper bound: 12
R:R1 -> P:P01 -> R:R2 -> P:P02 -> R:R3 -> P:P03 -> R:R4
R:R1 -> P:P04 -> R:R5
```

## Make a decision

1. To run the planner locally, use `sh tests/static.sh preview-site` with a fresh output directory, then `python3 -m http.server 8000 --bind 127.0.0.1 --directory preview-site`. Visit [the planner](http://127.0.0.1:8000/). Use HTTP for module workers.
2. Mark R4 out too. P01 is short and only four of the five unlocked seats across P01–P03 can be filled. Reset and lock R2 on P02 instead. That blocks the exchange even when R4 is available. Use Enter or Space on focused buttons.
3. Download the scenario as a template. Search by reviewer or group, filter the paper list, check proposed moves and export the report and change list. Filters never limit the export. Reloading restores the fictional example.
4. Review the whole change set together. A reviewer-to-paper arrow removes an assignment. A paper-to-reviewer arrow adds one. Trails can include cycles or end at a vacancy. Intermediate changes may violate limits if applied individually.

OpenReview's [manual assignment guide](https://docs.openreview.net/how-to-guides/paper-matching-and-assignment/how-to-do-manual-assignments) describes assignment notifications. Limiting disruption might help chairs, but the number of moves is only a proxy. The tool has no conference connection, sends no messages and makes no changes to conference systems.

## Inputs and exports

Start with [example.json](example.json). UTF-8 JSON, maximum 2 MiB. Use exactly the listed keys and unsigned integer literals. Duplicate keys are rejected. Identifiers match `[A-Za-z0-9][A-Za-z0-9_-]{0,23}` and are case-sensitive.

| Field | Meaning |
|---|---|
| reviewers | 1–700 objects with unique id, group and cap (0–100). A paper can use at most one reviewer from a group. |
| papers | 1–900 objects with unique id, need (1–10), bids, assigned and locked. Up to 3,000 seats overall. |
| bids | Unique eligible [reviewer ID, score] pairs per paper, scores 0–100. At most 30,000 pairs overall. Omission forbids a pairing. Zero still permits it. |
| assigned | Original eligible IDs, possibly partial, respecting caps, groups and paper sizes. |
| locked | Completed or fixed assignments, a subset of assigned. These stay and consume capacity even after departure. |
| absent | Reviewer IDs unavailable for every unlocked assignment. |

Remove conflicts before generating any bid lists. Rebuild invalid original plans upstream. Anonymise identifiers and use a trusted local copy for sensitive work. Calculations run locally. Downloads include IDs and the scenario includes all bids. Keep those files private. Treat CSV identifiers as text to avoid spreadsheet conversions.

```sh
node cli.mjs --json example.json > report.json
node cli.mjs --verify example.json report.json
node cli.mjs --sweep example.json
```

Report arrays follow paper order, with `paperIds` for alignment. Verification reconstructs the flow and checks feasibility, totals, changes and optimality for the supplied scenario. It does not authenticate files. The sweep replaces the absence list with each single departure in turn. It is limited to 100,000 reviewer × (paper + bid) operations as an input-size guard. See [all example outcomes](departures.csv).

## Reproduction

- `sh tests/run.sh` runs offline with Node and Python 3.12 standard library on Linux. Includes a resource gate sensitive to machine load.
- `sh tests/public-case.sh` uses curl to read the pinned [AAMAS 2015 bid data](https://preflib.github.io/PrefLib-Jekyll/dataset/00037) and writes aggregate JSON. The [recorded results](conference.json) use real preferences with **simulated** panels, capacities and departures. The raw data is excluded.
- For browser tests use Chromium at `/usr/bin/chromium` or set `CHROMIUM`. Install dev tools with `npm ci --ignore-scripts`. Run `BROWSER_TESTS=1 sh tests/run.sh`. Screenshots and downloads go to `preview/`.
- For a separate HiGHS check on both sets of bid scenarios, run the following in a fresh checkout. Only this optional check requires NumPy and SciPy.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-test.txt
mkdir -p preview
curl -q -fsSL 'https://raw.githubusercontent.com/PrefLib/PrefLib-Data/main/datasets/00037%20-%20aamas/00037-00000001.cat' -o preview/bids.cat
PYTHON=.venv/bin/python BIDS=preview/bids.cat sh tests/run.sh
```

See [technical report](REPORT.md), [acceptance gates](ACCEPTANCE.md) and [MIT licence](LICENSE). No fairness guarantee, identity checking, inferred conflicts, overlapping groups or minimum reviewer load. Maximising seats can concentrate vacancies on a few papers. A chair must assess the consequences.

## 简体中文

审稿人临时退出时，合适的接替者可能已经满负荷。运行 `node cli.mjs` 可离线复现六篇论文的案例。直接补位只能填 11 席。通过 R2、R3、R4 接力，改派两项在岗任务就能填满 12 席。优先总分则要改派四项。

网页右上角可切换中文。再点选 R4 模拟退出，P01 会出现一席空缺。恢复示例后锁定 P02 上的 R2，也能观察到接力中断。可按组或审稿人搜索，按变动和缺口筛选论文。下载情景 JSON、报告 JSON 和改派 CSV 后，用 `node cli.mjs --verify scenario.json report.json` 核实结果。页面刷新后恢复示例。

以 [example.json](example.json) 为模板。reviewers 列出匿名编号、所属组和工作量上限。papers 列出每篇的需求、允许配对与分数、原分配和锁定任务。absent 是退出名单。请预先排除利益冲突，每篇论文同组最多一人，锁定任务即使退出也占用名额。未列出的配对一律禁用。按整套方案核查，逐步执行可能暂时超限。工具不会发送邀请，敏感数据请用可信的本地副本，妥善保管下载文件。

修复目标依次为填补席位、保留在岗人员的原任务、提高总分。优先填满总席位可能导致个别稿件集中缺人，仍需人工判断。公开实验只使用真实投标，原分配、工作量上限和退出均为模拟。运行 `sh tests/public-case.sh` 可联网复现，`sh tests/run.sh` 可离线运行基础验证。上方列有部署和独立求解器复核命令。
