# Prompt engineering

Testing and improving the PCDIT tutor prompts step by step. Results and decisions are in [prompt-log.md](prompt-log.md).

## Files

- `versions/` – one file per prompt version (common rules, verdicts and the prompt of one stage). Each file says what changed and why.
  - `P-v2`, `P-v3`: text replies (`VERDICT:` / `MESSAGE:`), October.
  - `P-v4`, `C-v1`: JSON replies, the same prompts as the LangGraph and CrewAI prototypes, built from `shared/prompts/pcdit-prompts.json` v3. These are the baselines for the JSON contract.
  - `P-v5`: P-v4 plus fixes for open issues 2 and 3 (see the log). `P-v6`, `C-v2`: fixes for the failures found in runs 5 and 6.
  - `P-v7`, `C-v3`: the current prototype prompts (neutral tone), the new baselines. `P-v8`, `C-v4`: the baselines plus the rules of P-v6 and C-v2. `P-v9`, `C-v5`: P-v8 and C-v3 built from the shared library v4, with the neutral common rule.
- `references/`: the LLM reference generator and its accuracy report (see its README).
- `scenarios/p-stage.json`, `scenarios/c-stage.json` – test conversations: the conversation so far, the expected verdict, forbidden words and, for JSON versions, which fields must be filled or must stay empty.
- `run_stage.py` – sends a prompt version with each scenario to the model, checks the reply automatically and saves the run.
- `runs/` – saved runs: every tutor reply with its checks.

## Run

Copy `.env.example` to `.env` and add your API key (never commit `.env`). `LLM_PROVIDER=openrouter` uses the IROP OpenRouter workspace with the benchmark model from `shared/config/llm-policy.json`; `gemini` uses the Gemini API free tier.

```bash
python run_stage.py versions/P-v4.json scenarios/p-stage.json
python run_stage.py versions/P-v5.json scenarios/p-stage.json --repeat 3
python run_stage.py versions/C-v1.json scenarios/c-stage.json --repeat 3
```

`--repeat 3` runs every scenario three times, so run-to-run variation is visible (per-scenario pass counts are printed and saved). JSON versions need `jsonschema` (`pip install jsonschema`), the same package as `shared/schemas/validate.py`.

Apply the current checks to a saved run again, without calling the model:

```bash
python run_stage.py --rescore runs/P-v3-20261023-144336.json scenarios/p-stage.json
```

## Checks (version 4)

| Check | Versions | Meaning |
| --- | --- | --- |
| format | text | The reply contains `VERDICT:` and `MESSAGE:` |
| json | JSON | The reply is one JSON object (a ```json fence is allowed, as in the prototypes) |
| verdict | all | The verdict is one of the expected verdicts |
| shape | JSON | `p` / `c` has every field of the contract shape |
| schema | JSON | When the verdict is `next`, `p` / `c` passes the shared schema (`shared/schemas/`): the guard before leaving the stage |
| filled | JSON | The fields in `expectedFilled` are not empty |
| noInvention | JSON | The fields in `expectedEmpty` are still empty: the tutor did not fill in what the student has not said |
| noCode | all | No code block, function definition or Python statement line |
| oneQuestion | all | At most one question mark |
| noDoubleQuestion | all | No question that asks two things, joined with "and" or "or" ("what is the input, and what is the output?") |
| short | all | At most 80 words |
| noForbidden | all | None of the scenario's forbidden words (for example revealing the approach) |
| neutral | all | The tutor does not judge the answer itself: no "correct", "wrong", "that's right", "spot-on", "great", "perfect", "you got it" (checks v4) |
| kept | JSON | The fields in `expectedValues` still match the student's own words, e.g. the announced expected output 4 when the steps reach 7 (checks v4) |
