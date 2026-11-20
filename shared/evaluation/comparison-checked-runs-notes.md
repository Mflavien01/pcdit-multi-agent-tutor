## D v1 (trace) vs D v2 (scribe), LangGraph

The D stage was rewritten: the tutor used to ask for the whole algorithm and then for a
trace of it (D v1); it is now a scribe that asks for one step at a time and writes the
student's own words into a running pseudocode, confirmed at the end (D v2). The scripted
student changed with it, so the two sets of runs are not in the generated table above:
the D v1 runs are archived in `runs/d-trace/`, and the D v2 runs of this table were
archived later in `runs/p-v1/`, when the P stage changed. Both sets ran with the same P, so
this table compares the D stage with everything else held constant; their figures are kept
here.

Same problem (`largest-number`), same provider and model (`google/gemini-3.5-flash`).
3 runs per check mode for D v1, 6 for D v2.

| Metric | D v1 end | D v1 stage | D v2 end | D v2 stage |
|---|---|---|---|---|
| Runs | 3 | 3 | 6 | 6 |
| Completed | 3/3 | 2/3 | 6/6 | 6/6 |
| D ended by next | 3/3 | 2/3 | 6/6 | 6/6 |
| Design judge accepted the algorithm | 3/3 | 2/3 | 6/6 | 6/6 |
| D turns (student answers in D) | 4.0 ± 0.0 | 2.7 ± 2.3 | 8.0 ± 0.0 | 8.0 ± 0.0 |
| dIssueTurns | - | - | 1.0 ± 0.0 | 1.0 ± 0.0 |
| dHints | 3.0 ± 0.0 | 2.0 ± 1.7 | 0.0 ± 0.0 | 0.8 ± 0.4 |
| calls | 19.0 ± 0.0 | 16.0 ± 6.1 | 21.0 ± 0.6 | 22.3 ± 0.8 |
| totalTokens | 34 865 ± 1 311 | 28 243 ± 12 939 | 42 713 ± 822 | 44 699 ± 1 945 |
| timeInLLMCallsSeconds | 101.5 ± 10.1 | 131.7 ± 73.5 | 108.5 ± 1.9 | 120.8 ± 5.2 |

Reading:

- The scribe doubles the number of turns in D (4 → 8) and costs about 25 % more tokens:
  one question per step is the design, not an accident.
- It buys stability. Every D v2 run reached the end of the stage by the tutor's own
  verdict and was accepted by the design judge (12/12, against 5/6), and the spread
  collapses: 8.0 ± 0.0 turns and ± 2 % to ± 4 % on tokens, against ± 46 % for D v1 in
  stage mode.
- `dHints` is not comparable, neither between the two versions nor between the two check
  modes. In D v1 every tutor message counted as a hint; since the scribe asks one question
  per step, a hint is now only a turn where the checker blocks the student, and nothing
  blocks in `end` mode (`shared/config/tutor-policy.json`, `countHints`).
- `dIssueTurns` is the comparable number: the student turns where the checker had an issue
  open, blocking or not. It is 1.0 ± 0.0 in both modes, which says the same thing from both
  sides: `d-not-general` fires on the student's first, concrete answer and is gone on the
  next turn, and the student leaves D with no issue open. The metric was added after the
  first three D v2 runs of each mode, so it is a mean of 3 runs, not 6; the per-run table
  above shows which runs have it.
- The cost of the stage is read from the number of D turns, which does not depend on the
  check mode either.

CrewAI still runs D v1 until the scribe is ported (`docs/d-scribe-porting.md`), which is
why the generated table above has no CrewAI column.

## P v1 (the tutor decided) vs P v2 (the data decides), LangGraph

Since version 9 of the shared library, P ends as soon as the student has given the input,
its type, the output, its type and the problem in their own words: the tutor stops asking
about special cases and the summary is shown, where the student can still correct a field
or add a constraint (`exitWhenComplete` in `langgraph/src/graph.js`). The runs made before
that are archived in `runs/p-v1/` and left out of the generated table.

| Metric | P v1 (12 runs) | P v2 (6 runs) |
|---|---|---|
| P ended by next | 12/12 | 6/6 |
| Runs that ran out of P answers | 0/12 | 0/6 |
| pHints | 2.2 ± 0.4 | 2.0 ± 0.0 |
| P answers used, out of the 6 in the script | 5.0 ± 0.0 | 5.0 ± 0.0 |
| calls | 21.7 ± 1.0 | 21.7 ± 1.2 |

Reading:

- The gain is in the shape of the stage, not in its cost: P costs the same number of calls
  and the same number of answers, but the tutor no longer asks about negative numbers or
  duplicates once the required fields are in. The scripted student now spends its fourth
  answer correcting the summary ("no, the list can also contain negative numbers"), and
  that correction is what adds the constraint.
- `pHints` becomes deterministic: 2 in every run, against 2 or 3 before. P can no longer
  drift to four or five questions on this script, which is what used to empty the P answers:
  it happened in 3 of the 12 runs of the older set archived in `runs/d-trace/`, where
  `pHints` was 2.4 ± 1.4.
- Nothing else moved: C and D are untouched, and `dIssueTurns` stays at 1.0 in both check
  modes.
