# Prompt log

Systematic prompt engineering for the PCDIT tutor. Each prompt version is a separate file in `versions/`, tested on the same scenarios in `scenarios/`. Each run is saved in `runs/`.

Setup for all runs: model `gemini-3.5-flash`, temperature 0. Runs 1–3 used the Gemini API free tier; from P-v4 on, runs use the benchmark setting of `shared/config/llm-policy.json` (OpenRouter, `google/gemini-3.5-flash`), the same as the LangGraph/CrewAI comparison. Scenarios: `scenarios/p-stage.json` (8 scenarios on 6 problems) and `scenarios/c-stage.json` (7 scenarios on 4 problems), problems from `shared/datasets/problems/`.

Since P-v4 the prompts answer in JSON (`verdict`, `message`, `p` or `c`), like the prototypes. The checks for JSON replies (json, shape, schema, filled, noInvention) and the check noDoubleQuestion (checks v3) are described in [README.md](README.md#checks-version-3).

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
| 4 | P-v2 and P-v3 rescored (checks v3) | All 8 scenarios | Same as above, plus at most one thing asked per question | **P-v2 1/8, P-v3 5/8** (same replies, no new model calls; the checks-v2 results are kept as `runs/*-checks-v2.json`). The new check noDoubleQuestion fails in 6 of 8 P-v2 replies and 2 of 8 P-v3 replies, for example "what kind of input does the function take, and what type of values are in it?" (P1) and "what input it receives and what output it returns?" (P4). All flagged questions were read by hand: each really asks two things. This confirms the side observation of run 2. | **P-v5** (b): ask about one thing only, never two questions joined with "and"/"or". |
| 5 | P-v4, C-v1 (JSON baselines) | P: all 8 scenarios. C: all 7 scenarios | The prompts the prototypes use now, measured on the scenarios before changing them | *To run (3×).* | — |
| 6 | P-v5 | All 8 P scenarios | P8: the approach question is postponed to Design and the tutor moves on to C. No double questions | *To run (3×), compare with P-v4.* | — |

## Shared prompt library v3

The JSON contract of P and C (exit rule, JSON shape, JSON rules) was written twice, in `langgraph/src/prompts.js` and in `crewai/src/flow_single_agent.py` ("took the text as langraph"). It is now in `shared/prompts/pcdit-prompts.json` v3 (`steps.P.contract`, `steps.C.contract`, `replyFormat`), word for word, so it is defined once. P-v4 and C-v1 are built from it: the prompt that `run_stage.py` builds is the same as the LangGraph prompt, apart from whitespace and one bullet. Next step for the prototypes: read the contract from the library instead of the hardcoded text. A prompt change that passes the tests (for example P-v5) is then made in one place and used by both prototypes.

## Open issues and next steps

1. **Repeat runs** (3× per version) to separate real effects from randomness, before changing anything else. `run_stage.py --repeat 3` does this; with the OpenRouter workspace the free-tier quota no longer applies.
2. **P8:** add a P rule: questions about the approach are acknowledged and postponed ("we'll decide that in the Design stage"), and after P always comes C. Done in P-v5 (a), to be tested.
3. **Double questions:** check added (checks v3, run 4) and rule added in P-v5 (b), to be tested.
4. C scenarios added (`scenarios/c-stage.json`, C-v1 baseline). Still to do: D, I and T, and boundary cases in C once the prototypes ask for them.
5. Prototypes read `steps.P.contract` and `steps.C.contract` from the shared library (to agree with Flavien and Marine).

## Notes on models

- `gemini-2.5-flash` (the model in `shared/config/llm-policy.json`) returned 404 for this new key: "no longer available to new users".
- `gemini-3.8-flash` timed out (no answer within 90 s) during these tests.
- `gemini-3.5-flash` answered in about 3 s and used about 1,500 tokens per scenario (11,683 tokens for 8 scenarios).
