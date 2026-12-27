"""Independent panel enumeration, including the choice to leave any slot vacant."""
from collections import Counter
from functools import lru_cache
from itertools import combinations
import json
from pathlib import Path
from random import Random
import subprocess

SEED = 931742
N = 720
ROOT = Path(__file__).resolve().parents[1]


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def optimum(plan):
    """Exhaust all panels. Equal remaining workloads share an identical suffix."""
    people = plan['reviewers']
    group = {r['id']: r['group'] for r in people}
    absent = set(plan['absent'])
    options = []
    for paper in plan['papers']:
        fixed = set(paper['locked'])
        old = set(paper['assigned']) - absent
        scores = dict(paper['bids'])
        pool = sorted(set(scores) - fixed - absent)
        choices = []
        for n in range(min(len(pool), paper['need'] - len(fixed)) + 1):
            for extra in combinations(pool, n):
                ids = fixed.union(extra)
                if len({group[r] for r in ids}) != len(ids):
                    continue
                used = tuple(i for i, r in enumerate(people) if r['id'] in ids)
                value = len(ids), -len(old - ids), sum(scores[r] for r in ids)
                choices.append((used, value))
        options.append(choices)

    transitions = 0

    @lru_cache(None)
    def search(index, remaining):
        nonlocal transitions
        if index == len(options):
            return 0, 0, 0
        best = None
        for users, score in options[index]:
            if any(not remaining[i] for i in users):
                continue
            transitions += 1
            next_caps = list(remaining)
            for i in users:
                next_caps[i] -= 1
            suffix = search(index + 1, tuple(next_caps))
            if suffix is None:  # A later locked review cannot fit.
                continue
            candidate = tuple(x + y for x, y in zip(score, suffix))
            if best is None or candidate > best:
                best = candidate
        return best

    filled, neg_moves, score = search(0, tuple(r['cap'] for r in people))
    search.cache_clear()
    return (filled, -neg_moves, score), transitions


def evaluate(plan, panels):
    """Reconstruct the realised quantities from IDs, ignoring the solver's claims."""
    people = {r['id']: r for r in plan['reviewers']}
    loads = Counter()
    moves = score = 0
    require(type(panels) is list and len(panels) == len(plan['papers']), 'shape')
    for p, ids in zip(plan['papers'], panels):
        require(type(ids) is list and all(type(r) is str for r in ids), 'panel')
        require(len(ids) <= p['need'], 'demand')
        require(len(set(ids)) == len(ids), 'duplicate')
        require(all(r in ids for r in p['locked']), 'locked')
        groups = set()
        for r in ids:
            require(r in dict(p['bids']), 'eligibility')
            require(r not in plan['absent'] or r in p['locked'], 'absent')
            require(people[r]['group'] not in groups, 'group')
            groups.add(people[r]['group'])
            loads[r] += 1
            require(loads[r] <= people[r]['cap'], 'capacity')
            score += dict(p['bids'])[r]
        moves += sum(r not in ids and r not in plan['absent'] for r in p['assigned'])
    return sum(loads.values()), moves, score


def check(plan, report, expected):
    actual = evaluate(plan, report['assignments'])
    for field, value in zip(('filled', 'moves', 'score'), actual):
        require(type(report[field]) is int and report[field] == value, field)
    require(actual == expected, 'objective')


def fixtures():
    def r(i, g, c):
        return dict(id=i, group=g, cap=c)

    def p(i, n, bids, old=(), fixed=()):
        return dict(id=i, need=n, bids=list(map(list, bids)), assigned=list(old), locked=list(fixed))

    people = [r('A', 'X', 2), r('B', 'X', 2), r('C', 'Y', 1),
              r('D', 'Z', 1), r('E', 'Z', 1), r('F', 'W', 0)]
    papers = [p('P1', 2, zip('ABCDEF', (5, 100, 90, 20, 40, 50)), 'A', 'A'),
              p('P2', 1, zip('ABCDF', (90, 0, 1, 100, 100)), 'B'),
              p('P3', 1, zip('ADE', (100, 80, 0)))]
    yield dict(reviewers=people, papers=papers, absent=['A']), (4, 0, 175)
    people = [r(str(i), str(i), 1) for i in range(9)]
    papers = [p(str(i), 1, [(str(i), 100), (str(i + 1), 0)], [str(i)]) for i in range(8)]
    yield dict(reviewers=people, papers=papers, absent=['0']), (8, 7, 0)
    yield dict(reviewers=[r('A', 'Z', 0)], papers=[p('P', 10, [])], absent=[]), (0, 0, 0)
    yield dict(reviewers=[r('A', 'Z', 1)], papers=[p('P', 1, [('A', 99)], 'A', 'A')],
               absent=['A']), (1, 0, 99)
    yield dict(reviewers=[r('constructor', 'toString', 100), r('B', 'toString', 1)],
               papers=[p('P', 2, [('constructor', 100), ('B', 0)])], absent=[]), (1, 0, 100)


def negative_controls():
    plan, expected = next(fixtures())
    ok = dict(assignments=[['A', 'C'], ['B'], ['D']], filled=4, moves=0, score=175)
    check(plan, ok, expected)
    bad = [(key, dict(ok, **{key: 1})) for key in ('filled', 'moves', 'score')]
    for reason, a, b, c in [('duplicate', 'AA', 'B', 'D'), ('locked', 'C', 'B', 'D'),
                            ('group', 'AB', 'B', 'D'), ('capacity', 'AC', 'C', 'D'),
                            ('absent', 'AC', 'A', 'D'), ('eligibility', 'AC', 'E', 'D'),
                            ('demand', 'ACD', 'B', ''), ('capacity', 'AC', 'F', 'D')]:
        bad.append((reason, dict(ok, assignments=list(map(list, (a, b, c))))))
    # Each plan is feasible and truthfully scored, but loses on a different priority.
    for panels in [('AC', 'B', ''), ('AC', 'D', 'E'), ('AE', 'B', 'D')]:
        ids = list(map(list, panels))
        f, m, s = evaluate(plan, ids)
        bad.append(('objective', dict(assignments=ids, filled=f, moves=m, score=s)))
    for reason, report in bad:
        try:
            check(plan, report, expected)
        except ValueError as e:
            require(str(e) == reason, (report, e))
        else:
            raise AssertionError(report)
    return len(bad)


def generated():
    rng = Random(SEED)
    for k in range(N):
        n = rng.randint(2, 8)
        people = [dict(id=f'R{i}', group=f'G{rng.randrange(1 + k % n)}',
                       cap=rng.choice([0, 1, 1, 2, 3])) for i in range(n)]
        remaining = [r['cap'] for r in people]
        papers = []
        for index in range(rng.randint(1, 6)):
            need = rng.randint(1, 3)
            bids, old, locked, groups = [], [], [], set()
            for i in rng.sample(range(n), rng.randint(0 if k % 6 == 0 else 1, min(5, n))):
                r = people[i]
                bids.append([r['id'], rng.choice([0, 1, 50, 100, rng.randrange(101)])])
                if (len(old) < need and remaining[i] and r['group'] not in groups
                        and rng.random() < .77):
                    old.append(r['id'])
                    remaining[i] -= 1
                    groups.add(r['group'])
                    if rng.random() < .35:
                        locked.append(r['id'])
            papers.append(dict(id=f'P{index}', need=need, bids=bids, assigned=old, locked=locked))
        rate = (0, .15, .35, .65, 1)[k % 5] if k % 3 == 0 else .25
        absent = [r['id'] for r in people if rng.random() < rate]
        yield dict(reviewers=people, papers=papers, absent=absent)


def main():
    fixed = list(fixtures())
    plans = [p for p, _ in fixed] + list(generated())
    bridge = """
    import {solve} from './engine.mjs'
    import {readFileSync} from 'node:fs'
    for (const [index, plan] of JSON.parse(readFileSync(0, 'utf8')).entries()) {
      try {
        const {assignments,filled,moves,score} = solve(plan)
        console.log(JSON.stringify({assignments,filled,moves,score}))
      } catch(e) {
        throw Error(JSON.stringify({index,plan,error:e.message}))
      }
    }
    """
    rows = subprocess.run(['node', '--input-type=module', '-e', bridge], cwd=ROOT,
                          input=json.dumps(plans), text=True, stdout=subprocess.PIPE,
                          check=True).stdout.splitlines()
    require(len(rows) == len(plans), 'result count')
    counts = Counter()
    for i, (plan, row) in enumerate(zip(plans, rows)):
        expected, examined = optimum(plan)
        try:
            if i < len(fixed):
                require(fixed[i][1] == expected, 'known answer')
            check(plan, json.loads(row), expected)
        except Exception as e:
            raise AssertionError((i, plan, expected, row)) from e
        counts['transitions'] += examined
        counts['shortages'] += expected[0] < sum(p['need'] for p in plan['papers'])
        counts['with_moves'] += expected[1] > 0
        counts['absent_locked'] += any(r in plan['absent'] for p in plan['papers'] for r in p['locked'])
    print(json.dumps(dict(seed=SEED, generated=N, analytic=len(fixed), **counts,
                          corruptions_rejected=negative_controls())))


if __name__ == '__main__':
    main()
