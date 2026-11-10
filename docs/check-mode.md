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

## What the checker does (both modes)

After each tutor turn, once the schema check passes, the checker compares the stage
data with the reference (`shared/datasets/references/<problemId>.json`) and returns a
list of issues. An empty list means the stage is correct.

| Stage | Issue                      | How it is detected                                                                      |
| ----- | -------------------------- | --------------------------------------------------------------------------------------- |
| P     | `input-type`               | hybrid type check (rules, then LLM when the rules reject)                               |
| P     | `output-type`              | hybrid type check                                                                       |
| P     | `output-meaning`           | LLM compares `output.answer` with the reference answer                                  |
| C     | `example-unreadable`       | `shared/checker/reference.py` returns `unparsed` and the LLM rewrite fails too          |
| C     | `expected-output-mismatch` | `reference.py` returns `mismatch`                                                       |
| C     | `working-mismatch`         | the expected output changed during the stage (e.g. 4, then 7 at the end of the working) |

The checker runs in both modes. Only what is done with the issues changes.

## Behaviour

|                                     | `stage`                                                                     | `end`                                          |
| ----------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------- |
| Issues found during a stage         | verdict forced to `hint`; the tutor receives the issue kinds                | stored only; the tutor is not told             |
| Can the student leave the stage?    | no, until the issues are gone or the hint limit is reached                  | yes, as soon as the schema is complete         |
| Hint limit reached with issues left | the stage ends (`exit: "limit"`) and the issues stay in the unresolved list | does not apply                                 |
| After the last stage                | one neutral message lists the unresolved issues, if any                     | one neutral message lists all the issues found |

## What the tutor may receive

- Only the issue kinds and a neutral instruction per kind, for example
  `output-type`: "Ask the student to look again at what kind of value the function gives back. Do not name the type."
- Never a reference value, a type from the reference or the true output
  (e.g. never "the answer is 7" or "it should be an int").
- Tone: never "correct" or "wrong". Use "let's check whether 4 is the expected output",
  then ask for the working.

## Recorded in the run file

`checkMode`, and per stage: issues found, issues resolved, issues still open at the end.

## Why the stage ends at the hint limit

Blocking a student forever on one stage stops the whole exercise. When the hint limit
is reached, the stage ends and the open issues are reported after the last stage, so
the student still gets feedback on every mistake.