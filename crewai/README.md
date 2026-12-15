# CrewAI prototype

The CrewAI prototype is the **comparison baseline** of this repository. It is the second
implementation of the same tutor, built on the same problems, prompts, schemas and
reference answers as the LangGraph one (`shared/`), so that the two can be measured
against each other on identical runs.

## What it covers, and what it does not

CrewAI is the baseline on **three stages**:

| Stage | In CrewAI | Note |
| ----- | --------- | ---- |
| P (problem definition) | yes | same prompts, same checker, same I / O / P summary |
| C (concrete cases) | yes | same reference solution run on the student's example |
| D (design) | yes, **first version only** | the tutor asks for the repeating action, the steps and a trace of the steps on the C example |
| I, T | LLM writes and traces the code | the guided versions, where the student writes the code and the checker runs it, exist only in LangGraph |

The D stage was later rewritten in LangGraph: the tutor became a scribe that writes one
student step at a time into a running pseudocode, with no trace step. That rewrite, and
the guided I and T stages that followed, were **not ported to CrewAI**. The two porting
guides are `docs/d-scribe-porting.md` and `docs/guided-i-t-porting.md`.

This is why the comparison is read at a fixed point in history, not on `main`: on `main`,
CrewAI and LangGraph no longer run the same D stage.

## Running the baseline: the `framework-comparison` tag

The annotated tag `framework-comparison` marks the last commit where CrewAI runs P, C and
the first version of D from start to finish. Every comparison figure that involves CrewAI
is reproduced there.

```bash
git checkout framework-comparison           # detached HEAD: read-only, expected
crewai/.venv/bin/python crewai/src/flow_single_agent.py
```

To come back afterwards:

```bash
git checkout main
```

A session starts with the check mode printed, then the first question of P. It reads one
answer per line from the terminal. At the end it writes a run file to
`shared/evaluation/runs/`.

### Options

```bash
# feedback at the end of the last stage instead of at every stage (docs/check-mode.md)
crewai/.venv/bin/python crewai/src/flow_single_agent.py --check-mode end

# scripted student: no typing, comparable with the LangGraph run of the same script
crewai/.venv/bin/python crewai/src/flow_single_agent.py \
  --script shared/evaluation/scripts/largest-number-p-c-d.json
```

A scripted run is the one to use for a comparison: it replaces the student with a fixed
list of answers, and it forces the provider and the model to the `benchmark` block of
`shared/config/llm-policy.json`, so that both frameworks are measured on the same model.
An interactive run uses the `development` block instead.

The problem is `largest-number` in an interactive run, and comes from `problemId` in a
scripted one.

### A scripted run that stops early

A run can end with `status: script-exhausted-at-P` instead of `completed`. This is not a
failure of the tutor: the scripted student simply ran out of answers, because the LLM asked
one question more than the script holds. It measures the length of the script, not the
correctness of the stage. Re-run it, or add an answer to the script.

## Installation

Python 3.11, from the repository root:

```bash
python3 -m venv crewai/.venv
crewai/.venv/bin/pip install -r crewai/requirements.txt
cp crewai/.env.example crewai/.env        # then put the real keys in crewai/.env
```

`crewai/.env` is ignored by Git and must never be committed. Only `.env.example`, with no
real key, belongs in the repository.

## Layout

- `src/flow_single_agent.py` — the flow. One CrewAI agent per stage (P, C, D, I, T), the
  checker after each tutor turn, the run file at the end. "Single agent" in the name means
  one LLM agent **per turn**: it writes the message to the student and the stage data in the
  same call. The earlier shape used two LLM agents per turn, a tutor and a checker; it is
  kept in `previous-versions/` and measured in `shared/evaluation/comparison.md`.
- `src/checker.py` — the CrewAI side of the shared checker (`shared/checker/`)
- `src/prompts.py` — reads `shared/prompts/`
- `src/guardrails.py` — the no-code guardrail
- `src/llm.py` — provider and model, from the environment and `shared/config/llm-policy.json`
- `src/pcdit_utils.py` — problem loading, answer reading, run files
- `previous-versions/` — two earlier shapes kept for the comparison: one single agent for
  the whole session, and one agent per stage
- `requirements.txt`, `.env.example`

## Where the results are

- run files: `shared/evaluation/runs/` (the runs of the first D stage are in
  `shared/evaluation/runs/d-trace/`)
- the comparison tables and how they are built: `shared/evaluation/comparison-runs.md` (P and
  C, both frameworks), `shared/evaluation/comparison-checked-runs.md` and
  `shared/evaluation/comparison-checked-runs-notes.md` (with the checker)
- the scripts that build them: `shared/evaluation/compare_runs.py` and
  `shared/evaluation/compare_checked_runs.py`
