# Porting the D scribe stage to CrewAI

The D stage was rewritten in the LangGraph prototype and has to be ported to CrewAI so
that both prototypes stay comparable. This file lists what is already shared and what is
left to do in `crewai/`. The I and T stages were rewritten after it, and have their own
list in `docs/guided-i-t-porting.md`.

## What the stage does now

The tutor is a scribe. The student gives one step at a time, and the tutor writes that step
into a running pseudocode, numbered and indented, shown to the student at every turn:

```text
1. Set largest to the first item
2. For every item from the second to the end
   2.1 If item is bigger than largest
       2.1.1 Set largest to item
3. Give back largest
```

The tutor rewrites only what the student said, with the keywords `Set`, `For every ... in
the list`, `If` and `Give back`, and never adds, completes or generalises a step. At the
end it asks "Is this the overall pseudocode?" and the student confirms, as for the P
summary. There is no trace in D any more: the student already traced their example in C.

## Already done, in the shared files

Nothing of this has to be written again; CrewAI only has to read it.

| Where | What |
| ----- | ---- |
| `shared/prompts/pcdit-prompts.json` (version 6) | `steps.D.contract`: the scribe instructions, the exit rule, the JSON shape with recursive substeps and the rules. `steps.D.summary`: the numbering and indentation rule, the question `"Is this the overall pseudocode?"` and the text shown when no step has been given yet. CrewAI already builds its D prompt from `steps.D.contract` (`crewai/src/prompts.py`), so the new instructions arrive on their own. |
| `shared/schemas/d-output.schema.json` | `{pattern, steps}`, where a step is `{text, substeps}` and a substep is a step at any depth. No `trace`, and `additionalProperties: false`. |
| `shared/checker/design.py` | `check_design(d, c_input)` returns `issues` and `stepsText`. `stepsText` **is** the pseudocode: `format_steps()` is the single formatter for both prototypes and for the design judge, so the rendering cannot drift. `d-not-general` now reads every depth of the substeps. `trace-mismatch` is gone. Note the signature: `problem_id` is still accepted on the command line but no longer passed to `check_design`. |
| `shared/prompts/checker-prompts.json` (version 2) | `trace-mismatch` removed from `tutorNotes` and from `review`. |
| `shared/config/tutor-policy.json` (version 2) | `hintLimit.D` back to 5, `countHints` (what counts as a hint per stage) and `turnLimit.D`. |
| `shared/evaluation/scripts/largest-number-p-c-d.json` | The scripted student of the new flow: one step per answer, then "no step left", then the confirmation. |
| `docs/check-mode.md` | The D rows of the issue table and the new section "What counts as a hint". |

## Left to do in `crewai/`

1. **Recursive `merge_d`** (`crewai/src/flow_single_agent.py`). It currently flattens a
   substep to its text, which loses every level below the first. A substep is now a step:
   keep `{text, substeps}` and recurse, dropping empty texts. Keep reading a plain string
   as a step with nothing inside it: the LLM still sends one sometimes. Remove `trace`
   from the merged object. The LangGraph version is `mergeSteps` / `mergeD` in
   `langgraph/src/graph.js`.

2. **Show the pseudocode at every turn.** `check_d_rules` already returns `stepsText`;
   store it (next to `d_issues`) and print it under the tutor's message at every D turn,
   exactly as `p_summary_text` is printed at the end of P. The tutor must not write the
   pseudocode in its own message; that rule is already in the shared contract.

3. **Confirmation of D.** `student_confirms` is written for P only. Generalise it (or add
   the D case) so that, when D would end, the student is shown
   `steps.D.summary.question` then the pseudocode, and answers. A first word of `yes`
   accepts; anything else is recorded in the history as the correction and the stage
   continues, as in P. Keep the transcript line `question + "\n" + summary`, which is what
   LangGraph writes.

4. **Design judge after the confirmation.** Today the judge runs inside `check_d_ref` at
   every turn, whenever the steps text changed. It must run once, on the pseudocode the
   student has just confirmed, and still be an advisory: `dAdvisories`, the `advisories`
   of `checkLog`, never shown to the student and never blocking. Keep the
   `d_checked["stepsText"]` guard so a second confirmation of the same text does not pay
   for a second call.

5. **New hint counting for D.** In P and C every tutor message still counts as a hint. In
   D the tutor asks one question per step, so the number of turns follows the length of
   the algorithm: only a turn where the checker has an **open blocking issue** counts as a
   hint (`countHints` in the policy). The turns that are not hints are bounded by
   `turnLimit.D`, which ends the stage with `exit: "limit"` like the hint limit. In check
   mode `end` nothing blocks, so `dHints` is 0 there by construction.

6. **The `*IssueTurns` metrics.** Because a hint now depends on the check mode, every
   stage also counts the student turns where the checker had an issue open, blocking or
   not: `pIssueTurns`, `cIssueTurns` and `dIssueTurns` in the `metrics` of the run file.
   Count one per student turn where the checker returned at least one issue, advisories
   excluded, and do not count the same turn twice when the tutor message is rewritten —
   the LangGraph version uses the guard that already keeps `checkLog` free of duplicates
   (`refNode` in `langgraph/src/graph.js`). This is the number that compares `stage` with
   `end`, and the comparison script shows one row per stage.

## How to check the port

```bash
# from the repository root
crewai/.venv/bin/python -m shared.schemas.validate
python3 -m unittest shared.checker.test_design shared.checker.test_reference
cd crewai && .venv/bin/python src/flow_single_agent.py --script ../shared/evaluation/scripts/largest-number-p-c-d.json --check-mode stage
```

Expected in the run file: a `dData` with nested substeps and no `trace`, `dExit: "next"`,
`dHints` of 0 or 1, `dIssueTurns` of 1 in both check modes, `d-not-general` found on the
student's first concrete answer, and a
`dDesignJudge` whose `stepsText` is the confirmed pseudocode. Then run three runs per
check mode and regenerate the table:

```bash
crewai/.venv/bin/python shared/evaluation/compare_checked_runs.py shared/evaluation/scripts/largest-number-p-c-d.json
```

The CrewAI columns will come back in `shared/evaluation/comparison-checked-runs.md`. The
runs of the first D stage are archived in `shared/evaluation/runs/d-trace/` and are left
out of that table on purpose; their figures are kept in the D v1 / D v2 section, which
lives in `comparison-checked-runs-notes.md` and is appended to the generated file.

## Until then

CrewAI still produces `trace` in its D data, so that data no longer validates against
`d-output.schema.json` and the D stage of CrewAI cannot complete. A CrewAI run of P and C
(`largest-number-p-c.json`) is not affected.
