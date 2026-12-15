# Check mode: when the checker may block the student

Shared by LangGraph and CrewAI: both frameworks must follow this file exactly,
so that runs stay comparable.

## Values

| Mode              | Meaning                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------- |
| `stage` (default) | Feedback at every stage. The student cannot leave a stage while the checker finds an issue. |
| `end`             | The student may carry mistakes to the end. Issues are reported only after the last stage.   |

`stage` is the default because most students would pick the fastest path if asked.

## Where it is set

1. Default: `shared/config/tutor-policy.json` (`checkMode.default`), set by the instructor.
2. Override for one run: `--check-mode stage|end` on the command line (both frameworks).
3. The mode used is printed at start and written as `checkMode` in every run file.
4. The hint limit of each stage (P, C, D) is in the same file (`hintLimit`), with what
   counts as a hint (`countHints`) and the turn limit of D (`turnLimit`).

## What counts as a hint

A hint is a tutor message that does not close the stage. In P and C every such message
pushes for something the student has not given, so every turn counts as a hint.

In D the tutor is a scribe: it asks one question per step, so the number of turns follows
the length of the student's algorithm and not their mistakes. There, **only a turn where
the checker has an open issue counts as a hint**, so the limit keeps measuring the same
thing in every stage: how long the student may stay blocked. The turns that are not hints
are bounded by `turnLimit.D`, a safety net against a student who never ends the stage; it
also ends the stage with `exit: "limit"`.

A hint therefore depends on the check mode, since nothing blocks in `end` mode. Next to
it, every stage counts `pIssueTurns`, `cIssueTurns` and `dIssueTurns`: the student turns
where the checker had an issue open, blocking or not. That number is built the same way in
both modes, so it is the one to compare `stage` with `end`. Advisories are not counted
there: `design-structure` judges the whole algorithm once, after the confirmation, and not
one turn.

## What the checker does (both modes)

After each tutor turn, as soon as the stage data contains what the check needs (for C:
an example input and an expected output; for D: a repeated action or a step), the checker
compares the stage data with the reference and returns a list of issues. An empty list
means the stage is correct. The D call also returns the pseudocode of the student's steps,
the text shown to the student at every turn, so the student and the judge read the same
lines; that formatting holds no reference value.

| Stage | Issue                      | How it is detected                                                                                                                                                                                                                              |
| ----- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P     | `input-type`               | hybrid type check: rules of `shared/checker/types.py`, then `typeJudge` (`shared/prompts/checker-prompts.json`) only when the rules reject                                                                                                      |
| P     | `output-type`              | same hybrid type check                                                                                                                                                                                                                          |
| P     | `output-meaning`           | `meaningJudge` compares `output.answer` with the reference answer                                                                                                                                                                               |
| C     | `example-unreadable`       | `shared/checker/reference.py` returns `unparsed` and the LLM rewrite fails too                                                                                                                                                                  |
| C     | `expected-output-mismatch` | `reference.py` returns `mismatch`                                                                                                                                                                                                               |
| C     | `working-mismatch`         | the expected output changed during the stage (e.g. 4, then 7 at the end of the working)                                                                                                                                                         |
| D     | `d-not-general`            | `shared/checker/design.py`: the steps still quote two numbers of the C example (or the whole text of a text example), at any depth of the substeps                                                                                              |
| D     | `design-structure`         | `designJudge`, with the instructor's `referenceSolution.explanation` and the `edgeCases` of the problem file (one per line, each starting with `- `) and the pseudocode the student confirmed, as written by `format_steps()`. It runs once, after the confirmation. **Logged only, never blocking** (see below) |
| I     | `i-signature`              | `shared/checker/student_code.py` reads the student's code without running it: it does not define the function the problem asks for                                                                                                                                                                              |
| I     | `i-syntax`                 | same file: Python cannot read the code (the note holds the line number of the student's own code)                                                                                                                                                                                                              |
| T     | `t-run-error`              | the student's code raised an error, or did not finish before the timeout (the note holds the name of the error, for example `IndexError`)                                                                                                                                                                       |
| T     | `t-example-failed`         | the code gives something else than the true output on the student's own example from C                                                                                                                                                                                                                          |
| T     | `t-test-failed`            | the code fails one of the instructor's tests in the problem file                                                                                                                                                                                                                                                |
| T     | `t-edge-case-failed`       | the code fails one of the tests marked `edgeCase` in the problem file                                                                                                                                                                                                                                           |

The I and T issues exist only in `itMode: "guided"`, where the student writes the code
themselves (`shared/config/tutor-policy.json`, `docs/agent-api.md`). In the `generated`
mode the LLM writes the code and traces it alone, and nothing is checked.

A P field is checked again only when its text changed; the design judge runs again only when
the confirmed pseudocode changed, which happens when the student refuses it and goes on.
The student's code is read, and run, only when it changed since the last turn.
When a judge reply cannot be read, nothing is blocked.

The student's code runs in its own process, started in isolated mode in a temporary folder
and killed after a timeout, and the tutor never runs it. The checker compares the result
with the instructor's tests and with the reference solution; what it sends back is the
list of issue kinds, never a case, a result or an expected value. The per-case results are
written to the run file (`tResults`) for the instructor, not for the student.

The checker runs in both modes. Only what is done with the issues changes.

## Issues that are logged but never block

`design-structure` is an LLM judging a whole algorithm. It was measured on 18 labelled designs
(`shared/evaluation/design_judge/`), which is too few to block a student on, so it stays an
advisory: it is written to the run file (`dAdvisories`
and the `advisories` of `checkLog`) but the tutor is not told, the student is not blocked and the
final review does not mention it.

## Behaviour

|                                     | `stage`                                                                     | `end`                                                                                      |
| ----------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Issues found during a stage         | verdict forced to `hint`; the tutor receives the issue kinds                | stored only; the tutor is not told and is instructed not to correct the content on its own |
| Can the student leave the stage?    | no, until the issues are gone or the hint limit is reached                  | yes, as soon as the schema is complete                                                     |
| Hint limit reached with issues left | the stage ends (`exit: "limit"`) and the issues stay in the unresolved list | does not apply                                                                             |
| After the last checked stage (D)    | one neutral message lists the issues still open in P, C and D, if any       | same                                                                                       |

The final message uses fixed texts (`reviewIntro` and `review` in `shared/prompts/checker-prompts.json`),
with no LLM call and no reference value. In `stage` mode an issue is still open only when a stage
ended at its hint limit; in `end` mode it is any issue the student did not fix alone.

A scripted run stops after the last stage of its script: after C when the script has no D
answers, after D when it has them, and not at all when it also has I or T answers, where it
goes to the end of the session so that the guided stages are measured too
(`largest-number-guided.json` and `largest-number-guided-flawed-design.json` in
`shared/evaluation/scripts/`). The final review always runs before the run stops.

## What the tutor may receive

- All tutor-facing texts of the checker (notes per issue, the `end` mode rule, the final review)
  are in `shared/prompts/checker-prompts.json`. Both frameworks read them from there.
- Only the issue kinds and a neutral instruction per kind, for example
  `output-type`: "Ask the student to look again at what kind of value the function gives back. Do not name the type."
- Never a reference value, a type from the reference or the true output
  (e.g. never "the answer is 7" or "it should be an int").
- Tone: never "correct" or "wrong". Use "let's check whether 4 is the expected output",
  then ask for the working.
- Exception: the student's own earlier answers may be quoted (`working-mismatch`: "first 4, now 7").
- The expected output stays as the student announced it: the tutor never changes it on its own,
  it asks the student which value is the expected one.

## Rewriting the tutor message

The tutor writes its message and reads the student's answer in the same LLM call, so it
writes before the checker runs. In `stage` mode, when the checker finds an issue the tutor
did not know about, the tutor message is written again, once, with the checker notes.
At most one rewrite per student turn, and the rewrite keeps the stage data of the first pass.

## Recorded in the run file

- `checkMode`;
- `checkLog`: one entry per student turn where the checker found issues (`stage`, `turn`, issue kinds,
  and `advisories` when there are some);
- `pIssueTurns`, `cIssueTurns`, `dIssueTurns` in `metrics`: student turns where the checker
  had an issue open, counted the same way in both modes;
- `pOpenIssues`, `cOpenIssues`, `dOpenIssues`: issue kinds still open when each stage ended;
- `dAdvisories`: advisories still raised when D ended;
- `guardrailRejections`: one entry per tutor message a guardrail refused, with the stage, which
  of the two guardrails refused it, the attempt number, the refused text and the feedback sent
  back; the per-stage counts of I and T are in `metrics` as `iGuardrailRejections` and
  `tGuardrailRejections`. Written for the run file only: nothing in the flow reads it, so it
  does not change what a guardrail accepts;
- `review`: the issues still open after the last stage and the message shown to the student.

## Why the stage ends at the hint limit

Blocking a student forever on one stage stops the whole exercise. When the hint limit
is reached, the stage ends and the open issues are reported after the last stage, so
the student still gets feedback on every mistake. In `end` mode nothing blocks, so the
limit of a stage that counts only blocked turns, D, is never reached there.