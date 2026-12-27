# When is a change necessary?

In the example, the only available candidate who can replace R1 on P01 is R2. A higher scoring bid from R5 shares a group with locked R8. R2 has no spare capacity. Releasing P02 to R3 requires releasing P03 to R4 in turn. A separate direct move fills P04. R1's completed review on P06 stays. Mark R4 unavailable as well and the ceiling drops to 11. The two remaining moves no longer improve coverage, so the repair makes neither.

## Algorithm and evidence

The engine measures disruption in removed original assignments of still available reviewers. Losses due to departure are counted separately. Let L be the number of locks and U the total number of seats minus L. Lock reviewers first, subtract their loads and exclude their groups on the corresponding paper.

The residual assignment network in [engine.mjs](engine.mjs) has one source arc per paper for its remaining demand. Each paper has unit arcs to its eligible groups, with a unit arc per bid from the relevant group to a reviewer. Reviewer-to-sink capacity is the remaining workload limit, zero for a departed reviewer. Integer flows correspond to feasible unlocked panels. An empty original seat is allowed.

At fixed flow F, the number of new edges used equals F minus the number of retained unlocked assignments. The original pool of available unlocked assignments is constant, so minimising new edges also minimises moves. Each assignment costs 100 minus its score, plus 100U + 1 for a new edge. One fewer new edge dominates the entire possible score swing. The score-first comparator instead multiplies the score loss by U + 1 and adds one per new edge, putting retention last. The plain score ablation drops move costs entirely.

[flow.mjs](flow.mjs) uses shortest augmenting paths with nonnegative reduced costs. Truncate distance updates at the settled sink distance to preserve feasibility on unreachable arcs. At each price, route blocking flows over tight arcs. Reverse arcs created there are tight too. The path stack is iterative. Flow increases by an integer per augmentation and cannot exceed U. Storage grows linearly with vertices and arcs. Large numbers of distinct costs or long chains may require many searches.

The report checker rebuilds the network from the input and panel IDs without running the optimiser. It checks all constraints and metrics. The residual source side must exclude the sink. Forward capacities crossing this cut plus L bound coverage and must equal the actual filled count. Source arcs to papers outside the cut contribute their full residual demands. Subtracting those and L gives the joint capacity bound for the papers inside the cut. A paper in the bottleneck may itself be full.

Every residual arc must have cost + potential at tail − potential at head ≥ 0. Any alternative flow of equal size differs by a circulation, whose potential terms cancel. It cannot have smaller cost. All operations use integer values. Even with 3,000 seats, individual costs are at most 300,101. A simple alternating path uses at most twice the 700 reviewer vertices in assignment arcs. Potentials never exceed the sink potential, bounded by the cost of the latest such path. The verifier limits submitted potentials to 10¹³ for exact arithmetic.

A deterministic decomposition pairs changes in input order at each paper and reviewer. The trails describe the difference between two plans. Ties may give other optimal panels and other decompositions. Verification binds the report to the stated constraints and paper order, with no claim of provenance. The worker and CLI share this checker, so an independent implementation is important.

## Conference experiment

[PrefLib dataset 00037](https://preflib.github.io/PrefLib-Jekyll/dataset/00037) supplies opt-in AAMAS 2015 preferences. See Mattei and Walsh, *PrefLib: A Library for Preferences*, 2013. [Script](tests/conference.mjs) checks the exact file digest. Its 201 rows over 613 alternatives contain 1,257 Yes, 2,981 Maybe, 113,396 No answer and 4,936 No entries. The 643 missing pairs and all No or No answer pairs are excluded. Only the observed 4,238 positive pairs are eligible, worth 100 and 50 points respectively. Results are sensitive to these choices. No raw votes are included.

All other conditions are synthetic. Give each reviewer a distinct group and capacity seven, each paper two seats, no locks. Start with a maximum-coverage, maximum-score allocation. Sample ten reviewers without replacement per trial using a partial shuffle, seed 91625. Run eight draws on all papers and replay the draws on the subset with at least three positive bids, recomputing its starting plan. Give every method the same starting panels, eligible edges and capacities. Each runs to completion. Direct keeps all available work and fills in paper order by descending bid with input-order ties.

Means over eight draws from [the recorded trials](conference.json)

| Papers | Strategy | Filled | Moves | Points |
|---|---|---:|---:|---:|
| 613 | Direct | 1093.875 | 0 | 88012.5 |
| 613 | Repair | 1117.25 | 28.25 | 88356.25 |
| 613 | Score first | 1117.25 | 57.125 | 89037.5 |
| 613 | Score only | 1117.25 | 87.25 | 89037.5 |
| 488 | Direct | 963.25 | 0 | 82600 |
| 488 | Repair | 975.875 | 13.125 | 82993.75 |
| 488 | Score first | 975.875 | 20.25 | 83231.25 |
| 488 | Score only | 975.875 | 40.25 | 83231.25 |

The full set started at just 1,125 of 1,226 seats. Its shortages predate the simulated withdrawals. Even the filtered set lost a seat in one trial. Some apparent savings against score alone disappear when ties favour retention. Compared with that stronger baseline, repair saves 28.875 moves on average on the full set, giving up 681.25 points (0.77%). These are descriptive comparisons for one partial dataset. Review quality, acceptance by chairs and actual notifications were never measured.

## Reproduction and review

- Independent Python panel enumeration checked 720 seeded cases and five known answers, including 641 shortages and 190 cases with locks on absent reviewers. It evaluated 21,419 transitions and rejected 14 negative controls. JavaScript rejected 32 invalid inputs or reports including feasible but suboptimal plans, altered potentials, a false cut, swapped paper IDs and duplicate JSON keys. The long-chain test fills 699 papers with 698 moves.
- [Cross-check](tests/crosscheck.py) used HiGHS dual simplex on a separate bipartite LP over the same conference inputs. At each step, fix the previous optimum by equality before solving the next objective. These trials have unique groups and no locks. All 80 solves returned integral solutions within tolerance and matched both objective triples in all 16 scenarios. The LP shares the parsed eligibility data and initial allocation. It checks optimisation, not data interpretation.
- [Performance](performance.json) on Linux, Node 24.22.3, AMD EPYC 9V74, one JS thread, seed 781230. The 600-paper fixture has 400 reviewers, 1,200 seats, 9,600 bids, 75 locks and 36 departures. One first pass and three rotating-order warmed passes per strategy. Repair plus verification took 1,037.8 ms first and 410 ms median warm. Process peak across all strategies was 237.5 MiB. Score first with verification took 431 ms first and 279.7 ms median warm. Direct took 29.7 ms first and 8.7 ms median warm, with no optimality check. Direct and repair both filled every seat with zero moves. Repair gained only 131 points. This is a resource check on one fixture, with no general speed advantage.
- Browser tests used Chromium 156 on Linux at 1280 and 390 CSS pixels under a project subpath. Checked touch emulation, keyboard, English and Simplified Chinese, filters, locks, simultaneous departures, invalid import recovery, reload and downloaded JSON and CSV. No observed request or console errors or axe findings under the tested WCAG 2 A, AA and 2.1 AA tags. Physical devices, assistive technology and other engines remain untested.
- Test-only tools include Playwright (Apache-2.0), axe-core (MPL-2.0), optional fsevents (MIT), NumPy and SciPy (BSD family with bundled third-party notices). Versions are pinned. Python 3.12.14 ran the checks. No third-party runtime, fonts, votes or dependency bundles ship with the static planner. See [MIT licence](LICENSE).
