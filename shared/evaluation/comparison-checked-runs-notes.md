## D v1 (trace) vs D v2 (scribe), LangGraph

The D stage was rewritten: the tutor used to ask for the whole algorithm and then for a
trace of it (D v1); it is now a scribe that asks for one step at a time and writes the
student's own words into a running pseudocode, confirmed at the end (D v2). The scripted
student changed with it, so the two sets of runs are not in the generated table above:
the D v1 runs are archived in `runs/d-trace/` and their figures are kept here.

Same problem (`largest-number`), same provider and model (`google/gemini-3.5-flash`),
3 runs per check mode.

| Metric | D v1 end | D v1 stage | D v2 end | D v2 stage |
|---|---|---|---|---|
| Completed | 3/3 | 2/3 | 3/3 | 3/3 |
| D ended by next | 3/3 | 2/3 | 3/3 | 3/3 |
| Design judge accepted the algorithm | 3/3 | 2/3 | 3/3 | 3/3 |
| D turns (student answers in D) | 4.0 ± 0.0 | 2.7 ± 2.3 | 8.0 ± 0.0 | 8.0 ± 0.0 |
| dHints | 3.0 ± 0.0 | 2.0 ± 1.7 | 0.0 ± 0.0 | 0.7 ± 0.6 |
| calls | 19.0 ± 0.0 | 16.0 ± 6.1 | 20.7 ± 0.6 | 22.0 ± 1.0 |
| totalTokens | 34 865 ± 1 311 | 28 243 ± 12 939 | 43 134 ± 913 | 44 001 ± 2 659 |
| timeInLLMCallsSeconds | 101.5 ± 10.1 | 131.7 ± 73.5 | 108.6 ± 2.8 | 120.8 ± 6.2 |

Reading:

- The scribe doubles the number of turns in D (4 → 8) and costs about 25 % more tokens:
  one question per step is the design, not an accident.
- It buys stability. Every D v2 run reached the end of the stage by the tutor's own
  verdict and was accepted by the design judge (6/6, against 5/6), and the spread
  collapses: 8.0 ± 0.0 turns and ± 2 % to ± 6 % on tokens, against ± 46 % for D v1 in
  stage mode.
- `dHints` is not comparable between the two versions. In D v1 every tutor message counted
  as a hint; since the scribe asks one question per step, a hint is now only a turn where
  the checker has an open issue, and in check mode `end` nothing blocks, so D counts no
  hint there (`shared/config/tutor-policy.json`, `countHints`). The number of D turns is
  the figure to read for the cost of the stage.
- `d-not-general` still fires on the student's first, concrete answer in 5 of the 6 D v2
  runs, and the student leaves the stage with no issue open.

CrewAI still runs D v1 until the scribe is ported (`docs/d-scribe-porting.md`), which is
why the generated table above has no CrewAI column.
