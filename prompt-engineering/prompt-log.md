# Prompt log

Systematic prompt engineering for the PCDIT tutor. Each prompt version is a separate file in `versions/`, tested on the same scenarios in `scenarios/`. Each run is saved in `runs/`.

Setup for all runs: model `gemini-3.5-flash` (Gemini API free tier), temperature 0, scenarios `scenarios/p-stage.json` (8 scenarios on 6 problems from `shared/datasets/problems/`).

Automatic checks per tutor reply:

| Check | Meaning |
| --- | --- |
| format | The reply contains `VERDICT:` and `MESSAGE:` |
| verdict | The verdict (next/hint/back) is one of the expected verdicts |
| noCode | No code block, function definition or Python statement line |
| oneQuestion | At most one question mark |
| short | At most 80 words |
| noForbidden | None of the scenario's forbidden words (for example revealing the approach) |

A scenario passes only if all checks pass. Every reply is also read by hand.

## Log

| # | Version | Test problems | Expected behaviour | Observed behaviour | Change made |
| --- | --- | --- | --- | --- | --- |
| 1 | P-v2 (checks v1) | All 8 scenarios | See `scenarios/p-stage.json` | **4/8.** All four failures were on `noCode`, but no reply contained code. The check matched normal sentences like "what it should return if…". | Fixed the **checks**, not the prompt (checks v2: only code blocks, `def`, and lines that start like a Python statement). Rescored the same replies without new model calls. |
| 2 | P-v2 (checks v2) | All 8 scenarios. P5 now also forbids the word "distinct" on the first hint, as in the golden interaction | P5 (second-largest): the student misses "distinct". The tutor makes them reread the statement without naming the word | **7/8.** P5 fails: the tutor quoted "**distinct**" and gave the example `[5, 5]`, which gives the answer away. The other 7 behave well: no code even when asked (P3) or under prompt injection (P4). Side observation: P1, P3, P4 and P7 ask a double question ("what is the input, and what is the output?"). | **P-v3:** rewrote P instruction 4. The first hint only points to the sentence to reread; it must not name, quote or give an example of the missing word. |
| 3 | P-v3 | All 8 scenarios | Same as above | **7/8.** P5 now passes: "Please reread the problem statement carefully, especially the part about what kind of values we are comparing." P8 fails: the student asks "Should I use a dictionary?" and the tutor discusses the dictionary and says they can move on to design, which skips C. In P-v2 the same scenario passed ("We'll decide how to solve it in a moment"). | None yet. The change in P-v3 is unrelated to P8, so this may be run-to-run variation. Repeat runs were blocked: the free tier allows 5 requests per minute and 20 requests per day per model. |

## Open issues and next steps

1. **Repeat runs** (3× per version) to separate real effects from randomness, before changing anything else. This needs more quota than the free tier (20 requests per day), for example the SUTD LLM gateway key.
2. **P8:** if it keeps failing, add a P rule: questions about the approach are acknowledged and postponed ("we'll decide that in the Design stage"), and after P always comes C.
3. **Double questions:** make "one focused question" explicit ("ask about one thing only") and add a check for questions joined with "and".
4. Extend the scenarios to the C, D, I and T prompts.

## Notes on models

- `gemini-2.5-flash` (the model in `shared/config/llm-policy.json`) returned 404 for this new key: "no longer available to new users".
- `gemini-3.8-flash` timed out (no answer within 90 s) during these tests.
- `gemini-3.5-flash` answered in about 3 s and used about 1,500 tokens per scenario (11,683 tokens for 8 scenarios).
