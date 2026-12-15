# Porting the guided I and T stages to CrewAI

**This port is optional.** The comparison between the two frameworks runs on P, C and D:
those three stages must stay aligned (`docs/d-scribe-porting.md`), and CrewAI can keep its
own I and T. This file is here for the day the guided stages are wanted there too.

The I and T stages were rewritten in the LangGraph prototype: the student writes their own
code and the checker runs it. It lists what is already shared and what would be left to
do in `crewai/`.

## What the two stages do now

- **I**: the tutor works from the pseudocode the student confirmed in D and asks them to
  write the code of one step at a time. It never writes code, not even one line, and never
  runs the code. The student's code is read from their own message, never from a tutor
  reply: a fenced block if there is one, otherwise a message that defines a function.
- **T**: the checker runs the student's code in a separate process with a timeout, on the
  student's own example from C, on the instructor's tests and on the tests marked
  `edgeCase` in the problem file. The tutor receives issue kinds only, never a result,
  never an expected value and never which input failed, so the student is the one who
  finds the mistake. The student sends their corrected code and the checker runs it again.
- The old behaviour, where the LLM wrote the code and traced it alone, stays available as
  `itMode: "generated"`, so the earlier experiments can be reproduced.

## Already done, in the shared files

| Where | What |
| ----- | ---- |
| `shared/prompts/pcdit-prompts.json` (version 7) | `steps.I.contract` and `steps.T.contract`: the guided instructions, the exit rule and the reply rules. The reply of these two stages is `{verdict, message}` only: there is no `key` and no `shape`, because the data comes from the student. Two lines of `steps.I` that still allowed a short example of code are rewritten: the no-code guardrail of both prototypes rejects any code in a tutor message. |
| `shared/schemas/student-code.schema.json` | `{code}`, used by both I and T: the stage is complete when the student has sent code. |
| `shared/checker/student_code.py` | `check_code(problem_id, code)` for the static checks (`i-signature`, `i-syntax`), `run_code(problem_id, code, c_input, timeout)` to run it (`t-run-error`, `t-example-failed`, `t-test-failed`, `t-edge-case-failed`). The code runs in its own process, started in isolated mode in a temporary folder and killed after the timeout, and the results hold no expected value. Tested in `shared/checker/test_student_code.py`. |
| `shared/prompts/checker-prompts.json` (version 3) | `tutorNotes` and `review` for the six new issue kinds. The notes may quote the line number of the student's own syntax error and the name of the error their code raised, nothing else. |
| `shared/config/tutor-policy.json` (version 3) | `itMode` (`guided` by default, `generated` for the old behaviour), `hintLimit.I` and `hintLimit.T`, `countHints` and `turnLimit` for I and T. |
| `docs/check-mode.md` | The I and T rows of the issue table, and how the student's code is run. |
| `docs/agent-api.md` | What a front end receives in I and T. |

## Left to do in `crewai/`

CrewAI is closer than LangGraph was: its flow already asks the student in I and T
(`open_turn` / `reply_turn` already run for those two steps). What is missing is the
student's code, the checker and the new option.

1. **The `itMode` option.** Read `itMode` from the policy, accept `--it-mode
   guided|generated` on the command line like `--check-mode`, print it at start and write
   it next to `checkMode` in the run file. In `generated` mode, keep exactly what the step
   does today.

2. **The student's code.** Take it from the student's own message: the fenced block if
   there is one, otherwise the message when it defines a function; keep the previous code
   when the message is a question. Never let the code pass through the LLM reply. The
   LangGraph version is `extractCode` in `langgraph/src/graph.js`. The terminal reads one
   line at a time, so a code answer needs a terminator: LangGraph closes it with a line
   holding only `END`.

3. **The I checker.** Call `check_code` when the code changed since the last turn, and
   feed its issue kinds to the tutor through the notes that already exist. Add
   `student-code.schema.json` to `schema_files` for I and T, so a stage with no code yet
   stays open.

4. **The T checker.** Call `run_code` with the example input of C when the code changed.
   Give the tutor the issue kinds only. Keep the per-case results for the run file
   (`tResults` in LangGraph) and never print the name of a failing case on the student's
   screen: LangGraph prints only `[T] Cases: 6/7 pass`.

5. **Hints and metrics of I and T.** Count a hint only on a turn where the checker has an
   open blocking issue, as for D, with `hintLimit` 5 and `turnLimit` 20, and add
   `iHints`, `tHints`, `iIssueTurns`, `tIssueTurns`, `iExit` and `tExit` to the metrics —
   absent from the run file when the run never reached the stage, so that a mean is not
   built on zeros. See point 6 of `docs/d-scribe-porting.md` for the counting rule.

6. **The run file.** Add `code` (the code the student ended with) and `tResults`, next to
   `pData`, `cData` and `dData`.

## How to check the port

```bash
# from the repository root
crewai/.venv/bin/python -m shared.schemas.validate
python3 -m unittest shared.checker.test_student_code
cd crewai && .venv/bin/python src/flow_single_agent.py largest-number
```

Type a `largest` that starts from `0` instead of the first element. Expected: I accepts the
code once Python can read it and it defines `largest`, then T reports a special case that
fails without naming it, the tutor asks about the line that decides the result and about an
unusual input, and the stage ends only once the corrected code passes every case. The run
file must hold `itMode`, `code`, `tResults` and the I and T metrics.

A scripted run whose script stops after C or D never reaches I and T. The scripts
`largest-number-guided.json` and `largest-number-guided-flawed-design.json` also answer in
I and T, so a run with one of them goes to the end of the session and measures both stages.
