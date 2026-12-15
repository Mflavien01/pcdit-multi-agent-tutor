# PCDIT Multi-Agent Tutor

> *Can a multi-agent LLM system guide a novice programmer from a problem statement to tested
> code, without ever writing the code for them?*

<p align="left">
  <img alt="Node" src="https://img.shields.io/badge/node-20+-green.svg">
  <img alt="Python" src="https://img.shields.io/badge/python-3.11-blue.svg">
  <img alt="Frameworks" src="https://img.shields.io/badge/frameworks-LangGraph.js%20%7C%20CrewAI-teal.svg">
  <img alt="Front end" src="https://img.shields.io/badge/front%20end-VS%20Code%20extension-purple.svg">
  <img alt="Model" src="https://img.shields.io/badge/model-Gemini%203.5%20Flash%20via%20OpenRouter-orange.svg">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-lightgrey.svg">
  <img alt="Status" src="https://img.shields.io/badge/status-complete-success.svg">
</p>

**Authors:** Flavien Mathieu, Marine Krebs, Gosse Zandstra · **Supervisor:** Dr Oka Kurniawan (ISTD)<br>
Built during the IROP Max research programme at the Singapore University of Technology and Design (SUTD), Fall 2026.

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

<p align="center">
  <img src="docs/images/stage-i-copy-to-editor.png" alt="The VS Code extension in stage I: the confirmed pseudocode copied into the file, the student's code written between the steps, and the side panel" width="900">
  <br>
  <em>Stage I in the extension: the confirmed design is copied into the file, the student writes the code between its steps.</em>
</p>

---

## TL;DR

- **One tutor, two frameworks, same behaviour.** On the same scripted student and the same
  model, LangGraph and CrewAI make the same number of calls from P to C; LangGraph uses 7 %
  fewer tokens, and the difference in time (8 % in favour of CrewAI) is within the variation
  between runs. LangGraph was kept because the extension can load it directly.
- **Code decides where it can, an LLM only where meaning must be judged.** A hybrid type check
  matches the accuracy of an LLM-only judge (46/47) with 47 % fewer LLM calls and no false
  rejection.
- **The tutor as a scribe, not an author.** In D the tutor writes the student's own steps into
  the pseudocode instead of suggesting them. Turns double (4 to 8) and tokens rise by about
  25 %; in 26 scripted runs the pseudocode holds the student's steps and nothing more, a
  deliberately wrong start value included.
- **The checker never gives the answer.** It sends the tutor issue kinds only. In eight
  complete guided sessions, P to T, the checker's test run catches the edge-case bug of the
  flawed design, the tutor is told the kind of failure only, and the no-code guardrail
  rejects none of the 24 tutor messages in I and T. The student is scripted: these runs
  measure the mechanics of the tutor, not learning.
- **Every number is reproducible.** Scripted runs, committed run files and generated tables;
  the commands are in [Evaluation](#evaluation).

## Results at a glance

| What was measured | Result | Where |
|---|---|---|
| LangGraph vs CrewAI, P to C | same calls; LangGraph −7 % tokens; time within run-to-run variation | `shared/evaluation/comparison-runs.md` |
| Type check in P: rules, LLM judge, hybrid | hybrid 46/47, 47 % fewer LLM calls, 0 false rejection; on 21 held-out wordings: rules 19/21, judge 20/21, hybrid 21/21, 0 false accept | `shared/evaluation/type_check/` |
| D stage: trace (v1) vs scribe (v2) | turns 4 → 8, +25 % tokens, 12/12 runs completed; the student's steps kept as given in 26/26 scribe runs | `shared/evaluation/comparison-checked-runs-notes.md` |
| Design judge vs hand labels | 54/54 judgements agree | `shared/evaluation/design_judge/` |
| Guided sessions P to T, correct design | 26.2 ± 0.5 calls, 53,712 ± 942 tokens | `shared/evaluation/runs/` |
| Guided sessions P to T, flawed design | 29.0 ± 0.8 calls, 62,133 ± 3,015 tokens | `shared/evaluation/runs/` |
| No-code guardrail in I and T | 0 rejections on 24 tutor messages | `shared/evaluation/runs/` |
| Tests | extension 76, LangGraph 19, checker 31, all passing | see [Evaluation](#evaluation) |

Every measured run uses the same model, `google/gemini-3.5-flash` through OpenRouter, set in
`shared/config/llm-policy.json`.

## Contributions

1. **A PCDIT tutor built twice**, on LangGraph (JavaScript) and CrewAI (Python), over the same
   prompts, problems, schemas and reference answers, so that the two frameworks can be
   compared on equal terms.
2. **A checker that grades without telling.** Deterministic Python where possible, an LLM
   judge where not, and only issue kinds passed to the tutor, so the student finds the
   mistake.
3. **A scribe D stage** that turns the student's own words into pseudocode, one step at a
   time.
4. **A VS Code extension** that loads the agent at run time: the student writes the design and
   the code in the editor and talks to the tutor in a side panel.
5. **A reproducible evaluation**: scripted students, committed run files, generated comparison
   tables and a measured advisory design judge.

---

## Architecture

Four parts work on every student turn.

**The tutor** is the LLM. It writes one short question at a time and, in the same call,
returns the stage data it read from the student's answer (`shared/prompts/pcdit-prompts.json`).
It never writes code. In D it is a **scribe**: it does not invent steps, it writes the
student's own step into a running pseudocode, numbered and indented.

**The no-code guardrail** reads the tutor's message before the student sees it and rejects
it when it contains code. The point of the method is that the student writes the code, so a
tutor that leaks a fenced block or a `def` line is asked to write again; after three
rejected attempts the student gets a fixed neutral sentence instead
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
python -m shared.evaluation.type_check.compare_type_check --dataset answers-heldout.json   # the same on held-out wordings (add --no-llm for rules only)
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
cd vscode-extension && npm run test:unit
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

---

## References

- **PCDIT**: O. Kurniawan et al., *Steps Before Syntax: Helping Novice Programmers Solve Problems using the PCDIT Framework*, HICSS-55, 2022. [doi:10.24251/HICSS.2022.121](https://doi.org/10.24251/HICSS.2022.121) · [worksheets](https://github.com/kurniawano/pcdit)
- **CodeHinter**: O. Kurniawan et al., *Designing for Novice Debuggers: A Pilot Study on an AI-Assisted Debugging Tool*, Koli Calling 2025. [doi:10.1145/3769994.3769997](https://doi.org/10.1145/3769994.3769997)
- **CodeHelp**: M. Liffiton et al., *CodeHelp: Using Large Language Models with Guardrails for Scalable Support in Programming Classes*, Koli Calling 2023. [arXiv:2308.06921](https://arxiv.org/abs/2308.06921)
- **Agent design**: E. Schluntz and B. Zhang, *Building effective agents*, 2024. [link](https://www.anthropic.com/engineering/building-effective-agents)
- **LLM as a judge**: L. Zheng et al., *Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena*, NeurIPS 2023.
- **Frameworks**: [LangGraph.js](https://langchain-ai.github.io/langgraphjs/) · [CrewAI](https://docs.crewai.com/) · [OpenRouter](https://openrouter.ai/docs)

---

## License

Released under the [MIT License](LICENSE). The PCDIT framework itself is described in the
paper cited above and its worksheets are published at
[kurniawano/pcdit](https://github.com/kurniawano/pcdit).
