## D v1 (trace) vs D v2 (scribe), LangGraph

The D stage was rewritten: the tutor used to ask for the whole algorithm and then for a
trace of it (D v1); it is now a scribe that asks for one step at a time and writes the
student's own words into a running pseudocode, confirmed at the end (D v2). The scripted
student changed with it, so the two sets of runs are not in the generated table above:
the D v1 runs are archived in `runs/d-trace/` and their figures are kept here.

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

## Careful before the next generation: P changed

The three runs of 2026-11-20, from `13-42` on, were made after the P stage stopped asking
once the input, its type, the output, its type and the problem in the student's own words
are given (version 9 of the shared library): the student reads the summary instead of
answering one more question about a special case. P now ends in two hints instead of two
to five, and no scripted run runs out of P answers any more.

Their `pHints` and `calls` are therefore not comparable with the runs made before them,
which are still in the same folder. Before regenerating the table above, decide what to do
with the earlier set, the way `runs/d-trace/` was archived when the D stage changed.
