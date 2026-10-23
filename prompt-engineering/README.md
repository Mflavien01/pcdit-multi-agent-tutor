# Prompt engineering

Testing and improving the PCDIT tutor prompts step by step. Results and decisions are in [prompt-log.md](prompt-log.md).

## Files

- `versions/` – one file per prompt version (common rules, verdicts and the prompt of one stage). Each file says what changed and why.
- `scenarios/p-stage.json` – test conversations for the P stage: the conversation so far, the expected verdict and forbidden words.
- `run_stage.py` – sends a prompt version with each scenario to Gemini, checks the reply automatically and saves the run.
- `runs/` – saved runs: every tutor reply with its checks.

## Run

Copy `.env.example` to `.env` and add your Gemini API key (never commit `.env`).

```bash
python run_stage.py versions/P-v3.json scenarios/p-stage.json
```

Apply the current checks to a saved run again, without calling the model:

```bash
python run_stage.py --rescore runs/P-v3-20261023-144336.json scenarios/p-stage.json
```
