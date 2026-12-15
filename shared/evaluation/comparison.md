# LangGraph and CrewAI comparison

This document holds the first, mid-term measurement, kept for the record: the two prototypes did not yet run the same interaction, so it compares two interaction designs, not two frameworks. The aligned experiment is in `comparison-runs.md`.

## Current scope

- Problem: `largest-number`
- Provider: Gemini
- Model: `gemini-2.5-flash`
- LangGraph design: automatic PCDIT workflow with human review after P
- CrewAI design: interactive PCDIT Flow with separate tutor and checker

## Initial measurements

| Criterion                      | LangGraph                | CrewAI tutor + checker                                            |
| ------------------------------ | ------------------------ | ----------------------------------------------------------------- |
| Source size                    | 577 lines across 5 files | 520 lines across 3 files                                          |
| Direct dependencies            | 4                        | 3                                                                 |
| Successful LLM calls           | 5                        | 16                                                                |
| Prompt tokens                  | 2,271                    | 9,530                                                             |
| Answer tokens                  | 2,031                    | 4,726                                                             |
| Total tokens                   | 6,767                    | 14,256                                                            |
| LLM time                       | 25.39 seconds            | 66.61 seconds                                                     |
| Completed run                  | Yes                      | Yes                                                               |
| Exportable graph tested        | Yes                      | Not tested                                                        |
| Final state inspectable        | Yes                      | Partial state through session history                             |
| Session saved                  | No                       | Yes                                                               |
| Guardrail present              | Yes                      | Yes                                                               |
| Automated guardrail tests      | 4 passing tests          | No automated tests currently                                      |
| Human approval gate            | Yes                      | Interactive student input, but no equivalent approval gate tested |
| Backward transition            | P review can return to P | T can return to D                                                 |
| Checkpointer tested            | Yes                      | Not tested                                                        |
| Shared prompts used at runtime | No                       | No                                                                |

## Important limitations

- Only one common problem has been tested.
- The two prototypes currently implement different interaction designs.
- Setup time was not recorded and must not be invented retrospectively.
- Raw source lines include prompts, comments and configuration code.
- More runs are required before drawing general conclusions.

## CrewAI single agent versus tutor-checker

| Criterion                     |   Single agent | Tutor + checker |
| ----------------------------- | -------------: | --------------: |
| Successful LLM calls          |             12 |              16 |
| Prompt tokens                 |          8,695 |           9,530 |
| Answer tokens                 |          3,993 |           4,726 |
| Total tokens                  |         12,688 |          14,256 |
| LLM time                      | 242.01 seconds |   66.61 seconds |
| Completed run                 |            Yes |             Yes |
| Incorrect transition observed |            Yes |              No |

The single-agent version used fewer calls and tokens. However, during step C, it returned `next` while its message still asked the student to complete the final test case. The Flow therefore moved to D too early.

The single-agent duration is not directly comparable because the run included a temporary Gemini connection failure and automatic retries.

## Provisional multi-agent hypothesis

- P: a single agent may be sufficient when the completion criteria are simple.
- C: a separate verifier appears useful because all cases and explanations must be checked.
- D: the single agent correctly detected an incomplete design, but more experiments are required.
- I: structural checks may be handled by one agent, ideally with executable tests.
- T: a verifier may be useful for checking results, diagnosing failures and deciding whether to return to D.