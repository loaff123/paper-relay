"""Independent LP objectives for the simulated conference. Feed the .cat file on stdin."""
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import csr_matrix

ROOT = Path(__file__).resolve().parents[1]


def check(ok):
    if not ok:
        raise ValueError("conference validation failed")


def compare(plan, trial):
    """In these trials all groups are unique, without locks. Use the bipartite LP."""
    people = plan["reviewers"]
    papers = plan["papers"]
    check(len({r["group"] for r in people}) == len(people))
    check(not any(p["locked"] for p in papers))
    index = {r["id"]: i for i, r in enumerate(people)}
    away = set(plan["absent"])
    check(len(away) == 10)
    arcs = [(i, index[r], int(r in p["assigned"]), score)
            for i, p in enumerate(papers) for r, score in p["bids"] if r not in away]
    surviving = sum(r not in away for p in papers for r in p["assigned"])
    check(surviving == sum(e[2] for e in arcs))
    size = len(arcs)
    i, j, retain, score = np.array(arcs).T
    cap = [p["need"] for p in papers] + [r["cap"] for r in people]
    rows = np.r_[i, j + len(papers)]
    cols = np.tile(np.arange(size), 2)
    A = csr_matrix((np.ones(2 * size), (rows, cols)), shape=(len(cap), size))
    fill = np.ones(size)

    def maximise(c, fixed=()):
        eq = {}
        if fixed:
            eq = dict(A_eq=np.stack([a for a, _ in fixed]), b_eq=[v for _, v in fixed])
        res = linprog(-c, A_ub=A, b_ub=cap, bounds=(0, 1), method="highs-ds", **eq)
        check(res.success)
        binary = res.x.round()
        check(np.max(np.abs(binary - res.x)) < 1e-6)
        check(np.all(A @ binary <= cap) and np.all((binary >= 0) & (binary <= 1)))
        check(all(a @ binary == v for a, v in fixed))
        check(abs(c @ binary + res.fun) < 1e-5)
        return int(c @ binary)

    f = maximise(fill)
    keep = maximise(retain, [(fill, f)])
    points = maximise(score, [(fill, f), (retain, keep)])
    best = maximise(score, [(fill, f)])
    kept_at_best = maximise(retain, [(fill, f), (score, best)])
    check(trial["repair"] == dict(filled=f, moves=surviving - keep, score=points))
    check(trial["quality"] == dict(filled=f, moves=surviving - kept_at_best, score=best))


def main():
    evidence = json.loads((ROOT / "conference.json").read_text())
    # Share the exact starting panels and eligibility lists in memory only.
    out = subprocess.run(["node", "tests/conference.mjs", "--crosscheck"], cwd=ROOT,
                         input=sys.stdin.buffer.read(), stdout=subprocess.PIPE, check=True)
    scenarios = out.stdout.splitlines()
    trials = evidence["all"]["trials"] + evidence["threeOrMore"]["trials"]
    check(len(scenarios) == len(trials) == 16)
    for data, trial in zip(scenarios, trials):
        compare(json.loads(data), trial)
    print("HiGHS dual simplex: 16 scenarios, 80 LP optima, both strategy triples matched.")


if __name__ == "__main__":
    main()
