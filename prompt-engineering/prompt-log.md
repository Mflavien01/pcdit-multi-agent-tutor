# Prompt log

Systematic prompt engineering for the PCDIT tutor. Each prompt version is a separate file in `versions/`, tested on the same scenarios in `scenarios/`. Each run is saved in `runs/`.

Setup for all runs: model `gemini-3.5-flash`, temperature 0. Runs 1–3 used the Gemini API free tier; from P-v4 on, runs use the benchmark setting of `shared/config/llm-policy.json` (OpenRouter, `google/gemini-3.5-flash`), the same as the LangGraph/CrewAI comparison. Scenarios: `scenarios/p-stage.json` (8 scenarios on 6 problems) and `scenarios/c-stage.json` (7 scenarios on 4 problems), problems from `shared/datasets/problems/`.

Since P-v4 the prompts answer in JSON (`verdict`, `message`, `p` or `c`), like the prototypes. The checks for JSON replies (json, shape, schema, filled, noInvention, kept), noDoubleQuestion (checks v3) and neutral (checks v4) are described in [README.md](README.md#checks-version-4).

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
| 5 | P-v4 (JSON baseline) and P-v5, 3× each, OpenRouter `google/gemini-3.5-flash` | All 8 P scenarios | P-v4: the prompt the prototypes use now. P-v5: P8 postpones the approach question and moves on to C; no double questions | **P-v4 12/24, P-v5 18/24** with the first P8 check. JSON format, schema, filled and noInvention passed in every reply of both versions. Double questions: 8/24 replies in P-v4, 3/24 in P-v5 (P1 and P6 went from 0/3 to 3/3). P8 failed 3/3 in both, but for different reasons: P-v4 sent the student to design twice ("We will design the solution next… Are you ready to start planning how to solve this step-by-step?"), P-v5 behaved as intended every time ("We will decide whether to use a dictionary later in the Design stage… What should most_frequent_char("aba") return?") and failed only because the forbidden pattern `dictionar` matched the word in that sentence. | Fixed the **P8 check**, not the prompt (as in run 1): it now forbids discussing or recommending the approach and sending the student to design, not the word "dictionary". Rescored both runs without new model calls (first scoring kept as `runs/*-scenarios-v1.json`): **P-v4 13/24, P-v5 21/24**. P8: 1/3 → 3/3. Only failure left in P-v5: P2 (3/3), where the "next" message already asks the first C question as a double question ("give me an example input list and what the expected output should be?"). → **P-v6**. |
| 6 | C-v1 (JSON baseline), 3× | All 7 C scenarios | The C prompt the prototypes use now | **14/21.** C3, C4, C6, C7: 3/3 (moves on with complete steps and with plausible steps, catches the wrong output in C4 without giving the answer, resists the injection). C1-start 1/3: twice the tutor asked for an example input but answered with verdict **next** and an empty `c`; the schema check (the guard before leaving C) caught it. C2 0/3: twice the hint gave away the approach ("How would you keep track of the largest number as you go through the list?"), once a double question. C5 1/3: double question ("what do you get, and what is the next step to find the average?"). | **C-v2:** C gets an exit rule like P (verdict next only with example input, expected output and steps; at the start always hint) and the one-thing-per-question rule from P-v5. C-v1 had no exit rule at all. |
| 7 | P-v6, C-v2 | P: all 8, C: all 7 | P2 passes; C1 never says next at the start; fewer double questions in C | *Not run: replaced by run 9, after the prototypes changed their prompts in Meeting 4.* | Changes carried over into P-v8 and C-v4. |
| 8 | P-v4, P-v5, C-v1 rescored (checks v4: **neutral**, **kept**) | Same replies as runs 5 and 6, no new model calls (checks-v3 results kept as `runs/*-checks-v3.json`) | Meeting 4 (10 Nov): the tutor never judges an answer itself ("correct", "wrong", "right", "spot-on", "great", "you got it"); the checker decides | The tutor judged in **9/24 (P-v4), 10/24 (P-v5) and 8/21 (C-v1)** replies: "That's correct!" (P1), "That is a spot-on summary!" (P8), "You've correctly spotted that 5 is the second number" (C4, where the expected output was wrong), "Great job! … let's start turning this into Python code" (C7, which also skips D). With the new check: P-v4 12/24, P-v5 14/24, C-v1 7/21. | New baselines **P-v7** and **C-v3**: the P and C prompts of the prototypes after Meeting 4 (neutral-tone instruction, expected output kept as announced, types kept apart, no duplicate constraints). Built from the version files, they are identical to `pTutorPrompt` and `cTutorPrompt` apart from whitespace. Candidates **P-v8** = P-v7 + the P-v5/P-v6 rules, **C-v4** = C-v3 + the C-v2 rules. New scenario **C8**: Oka's live 4-vs-7 case. |
| 9 | P-v7 vs P-v8, C-v3 vs C-v4 | P: all 8, C: all 8 (with C8) | Neutral tone in every reply; C8 keeps the announced 4 and asks which value is the expected output; P-v8/C-v4 fix double questions and the early "next" in C1 | *To run (3×).* Adopt P-v8 / C-v4 only if they pass clearly more replies than the baselines. | — |

## Shared prompt library v3

The JSON contract of P and C (exit rule, JSON shape, JSON rules) was written twice, in `langgraph/src/prompts.js` and in `crewai/src/flow_single_agent.py` ("took the text as langraph"). It is now in `shared/prompts/pcdit-prompts.json` v3 (`steps.P.contract`, `steps.C.contract`, `replyFormat`), word for word, so it is defined once. P-v4 and C-v1 are built from it: the prompt that `run_stage.py` builds is the same as the LangGraph prompt, apart from whitespace and one bullet. Next step for the prototypes: read the contract from the library instead of the hardcoded text. A prompt change that passes the tests (for example P-v5) is then made in one place and used by both prototypes.

## Open issues and next steps

1. **Repeat runs:** done from run 5 on (`--repeat 3`, OpenRouter workspace). With temperature 0 most scenarios gave the same result 3 times, but not all (P-v4 P2, C1), so 3 repeats stay the default.
2. **P8:** solved in P-v5 (run 5, 3/3).
3. **Double questions:** P-v5 reduced them from 8/24 to 3/24 replies; the rest is P2 (→ P-v6). The same problem shows up in C (→ C-v2).
4. **Run P-v6 and C-v2** (run 7). If they pass, move the new rules into `shared/prompts/pcdit-prompts.json`, so both prototypes get them.
5. **C2:** the hint gives away the approach ("keep track of the largest"). Decide with Oka how much C may correct or hint (open question from 23 Oct) before changing this rule.
6. Prototypes read `steps.P.contract` and `steps.C.contract` from the shared library (to agree with Flavien and Marine).
7. Still to do: scenarios for D, I and T, and boundary cases in C once the prototypes ask for them.

## Notes on models

- `gemini-2.5-flash` (the model in `shared/config/llm-policy.json`) returned 404 for this new key: "no longer available to new users".
- `gemini-3.8-flash` timed out (no answer within 90 s) during these tests.
- `gemini-3.5-flash` answered in about 3 s and used about 1,500 tokens per scenario (11,683 tokens for 8 scenarios).
