# PCDIT Multi-Agent Tutor

A tutor that walks a first-year programming student through **PCDIT**, a method that puts
understanding before code: **P**roblem (define the input, the output and what the function
must do), **C**oncrete cases (solve one small example by hand), **D**esign (write the
algorithm as pseudocode, one step at a time), **I**mplementation (translate that pseudocode
into Python), **T**esting (run it and find the mistakes). The tutor asks questions and never
gives the solution: the student writes every answer, every step and every line of code.

The repository holds **two implementations** of the same tutor, one on LangGraph
(JavaScript) and one on CrewAI (Python), built on the same problems, prompts, schemas and
reference answers, so that the two frameworks can be measured against each other. It also
holds a VS Code extension that is the student-facing interface of the LangGraph one.

## Architecture

Four parts work on every student turn.

**The tutor** is the LLM. It writes one short question at a time and, in the same call,
returns the stage data it read from the student's answer (`shared/prompts/pcdit-prompts.json`).
It never writes code. In D it is a **scribe**: it does not invent steps, it writes the
student's own step into a running pseudocode, numbered and indented.

**The no-code guardrail** reads the tutor's message before the student sees it and rejects
it when it contains code. The point of the method is that the student writes the code, so a
tutor that leaks a fenced block or a `def` line is retried, up to three times
(`langgraph/src/guardrails.js`, `crewai/src/guardrails.py`).

**The checker** runs after each tutor turn and compares the stage data with the
instructor's reference. It is deterministic Python where it can be (type rules, running the
reference solution on the student's example, detecting a design that only repeats the
example) and an LLM judge where it cannot (does the student's wording mean the same answer).
In I it reads the student's code without running it; in T it runs that code in its own
process with a timeout. It sends the tutor **issue kinds only** — never a reference value,
never the true output — so that the student is the one who finds the mistake
(`shared/checker/`, `docs/check-mode.md`).

**The design judge** is an LLM that reads the whole confirmed pseudocode and says whether
the algorithm works. It is an **advisory**: it is written to the run file but the tutor is
never told and the student is never blocked, because it has not been measured well enough
to block on. Its measurement on hand-labelled designs is in
`shared/evaluation/design_judge/`.

### Two check modes

Set in `shared/config/tutor-policy.json`, overridden per run with `--check-mode`:

| Mode | Behaviour |
| ---- | --------- |
| `stage` (default) | Feedback at every stage. The student cannot leave a stage while the checker has an open issue. |
| `end` | The student may carry mistakes to the end. The issues are reported only after the last stage. |

`stage` is the default because most students would pick the fastest path if offered the
choice. The checker runs in both modes; only what is done with the issues changes. Each
stage also has a hint limit, so a student is never blocked forever: at the limit the stage
ends and the open issues come back in the final review. Full rules in `docs/check-mode.md`.

### Two I and T modes

`guided` (default) is what the editor needs: the student writes the code and the checker
runs it. `generated` keeps the first version of the prototype, where the LLM wrote the code
and traced it alone, so that the earlier experiments can be reproduced.

## Layout

```
langgraph/              LangGraph prototype (JavaScript), the one the extension uses
  src/session.js        the only entry point a front end needs (docs/agent-api.md)
  src/index.js          terminal front end
  src/graph.js          the graph: one subgraph per stage
  src/checker.js        calls into shared/checker/
crewai/                 CrewAI prototype (Python), the comparison baseline (crewai/README.md)
vscode-extension/       VS Code extension: the side panel the student talks to
shared/
  prompts/              the prompts, read by both implementations
  datasets/problems/    the problems: statement, tests, reference solution, edge cases
  schemas/              the shape of the stage data
  checker/              the checker, in Python, shared by both implementations
  config/               llm-policy.json (provider and model), tutor-policy.json (check mode, limits)
  evaluation/           comparison scripts, run files and result tables
prompt-engineering/     prompt versions, scenarios and their measured runs
docs/                   the API, the check mode, the diagrams, the porting guides
```

## Installation

Node 20 or later, Python 3.11, and an OpenRouter API key.

```bash
# 1. the LangGraph agent
cd langgraph && npm install && cd ..

# 2. the VS Code extension
cd vscode-extension && npm install && cd ..

# 3. the CrewAI prototype (only needed for the framework comparison)
python3 -m venv crewai/.venv
crewai/.venv/bin/pip install -r crewai/requirements.txt
```

### API keys

Each part reads its own `.env`, copied from the `.env.example` next to it:

```bash
cp langgraph/.env.example langgraph/.env
cp crewai/.env.example crewai/.env
cp prompt-engineering/.env.example prompt-engineering/.env   # only for the prompt experiments
```

Then put a real key in each one. The smallest working configuration is OpenRouter only:

```text
LLM_PROVIDER=openrouter
OPENROUTER_API_KEY=your_key
```

`LLM_PROVIDER` accepts `openrouter`, `gemini`, or `auto` (Gemini first, OpenRouter as
fallback, which is what the free Gemini keys are for in development). The model comes from
`shared/config/llm-policy.json` and not from the code: the `development` block for an
interactive run, the `benchmark` block for a scripted one, so that both frameworks are
always measured on the same model.

**`.env` files are ignored by Git and must never be committed.** Only `.env.example`, with
no real key, belongs in the repository.

## Running it in the terminal

```bash
cd langgraph
node src/index.js                      # largest-number, the default
node src/index.js second-largest       # a file name in shared/datasets/problems/, without .json
node src/index.js largest-number --check-mode end
node src/index.js largest-number --it-mode generated
```

**Only a problem that has a reference file in `shared/datasets/references/` can be run.**
The P type check, the C check and the I and T checks all read
`shared/datasets/references/<id>.json`, so a problem of `shared/datasets/problems/` without
one ends the session in the middle of P. Today that means `largest-number`,
`balanced-brackets` and `second-largest`. Adding a problem means adding both files, and the
checker runs the reference solution with a single argument, so the function must take one.

One answer per line. In I and T, a code answer is closed by a line holding only `END`,
because the terminal reads one line at a time. At the end the session writes a run file to
`shared/evaluation/runs/`. **Delete the run files you made only to try something out**: the
ones in the repository are experiment data.

A scripted run replaces the student with a fixed list of answers. It stops after C or D,
or goes to the end of the session when the script also answers in I and T:

```bash
node src/index.js --script ../shared/evaluation/scripts/largest-number-p-c-d.json
node src/index.js --script ../shared/evaluation/scripts/largest-number-guided.json
node src/index.js --script ../shared/evaluation/scripts/largest-number-guided-flawed-design.json
```

For CrewAI, see `crewai/README.md`: it must be run at the `framework-comparison` tag, the
last commit where both frameworks run the same D stage.

## Running the extension

```bash
cd vscode-extension
npm install
npm run compile          # or npm run watch
```

Then open the `vscode-extension` folder in VS Code and press **F5**. That opens an
Extension Development Host; in it, open the **PCDIT Tutor** view in the activity bar, or run
the command **PCDIT Tutor: Open panel**.

The extension imports the agent from `langgraph/src/session.js` at run time, so
`langgraph/npm install` and `langgraph/.env` must both be done first, or the panel will say
the agent was not found.

In the panel: the stage summary on top (the I / O / P definition in P and C, the pseudocode
from D on), the dialogue below. From the editor, **Ctrl+Alt+Enter** (Ctrl+Option+Enter on
macOS) sends the selection, or else the comment block under the cursor in P, C and D, or the
whole file without its comment lines in I and T. The full list of features is in
`vscode-extension/README.md`.

## Evaluation

Every script is run from the repository root.

```bash
# the framework comparison on the scripted runs, per framework and check mode
python shared/evaluation/compare_checked_runs.py shared/evaluation/scripts/largest-number-p-c-d.json

# the design judge against hand-labelled designs
python -m shared.evaluation.design_judge.compare_design_judge
python -m shared.evaluation.design_judge.compare_design_judge --repeat 3

# the two ways of checking the type a student gives in P: rules, LLM judge, hybrid
python -m shared.evaluation.type_check.compare_type_check
python -m shared.evaluation.type_check.compare_type_check --no-llm   # rules only, no API call
```

- run files: `shared/evaluation/runs/`, with archived sets in subfolders (`d-trace/` for the
  first D stage, `p-v1/` for the first P prompt)
- generated tables: `shared/evaluation/comparison-checked-runs.md` (do not edit by hand; the
  hand-written part goes in `comparison-checked-runs-notes.md`)
- what is measured and why: `shared/evaluation/criteria.md`

Tests:

```bash
cd langgraph && node --test
python -m unittest shared.checker.test_design shared.checker.test_reference shared.checker.test_student_code
cd vscode-extension && npm test
```

## Documentation

| File | What is in it |
| ---- | ------------- |
| `docs/agent-api.md` | the agent as a library: `createSession`, `start`, `send`, what a reply holds |
| `docs/check-mode.md` | every check, when it blocks, what the tutor may and may not be told |
| `docs/diagrams/current.mmd` | the flow as it is today, stage by stage (Mermaid) |
| `docs/d-scribe-porting.md` | what is left to port to CrewAI for the D scribe |
| `docs/guided-i-t-porting.md` | the same for the guided I and T stages (optional) |
| `crewai/README.md` | the CrewAI baseline and how to run it at the comparison tag |
| `vscode-extension/README.md` | the extension: layout, build, tests |
| `prompt-engineering/README.md` | how a prompt version is measured before it is adopted |
