# Evaluation criteria

The comparison keeps the problem, test cases, prompts, provider and model as consistent as possible. Each framework is evaluated using measurable observations rather than general impressions.

## Criteria

| Criterion                 | Measurement                                                                    |
| ------------------------- | ------------------------------------------------------------------------------ |
| Setup effort              | Time to first successful run and number of configuration errors                |
| Implementation complexity | Source lines, framework-specific files and direct dependencies                 |
| Workflow flexibility      | Changes required to add a guardrail, loop, human review or backward transition |
| Prompt engineering        | Number of prompts, shared-prompt reuse and output-format errors                |
| Traceability              | Exportable graph, inspectable state, saved sessions and recorded metrics       |
| Reliability               | Completed runs, incorrect transitions and unrecovered failures                 |
| Efficiency                | Successful LLM calls, failed calls, prompt tokens, answer tokens and LLM time  |
| Control and safety        | Guardrail tests, human approval and backward-transition support                |

## Sources

1. [Auto-SLURP: Benchmarking and Studying LLM-based Multi-agent Frameworks](https://aclanthology.org/2025.findings-emnlp.596.pdf)  
   Used for successful execution rate, controlled comparisons, cost, speed and error analysis.

2. [Agentic AI Frameworks: Architectures, Protocols, and Design Challenges](https://arxiv.org/abs/2508.10146)  
   Used for orchestration, communication, memory, modularity and guardrail criteria.

3. [Agentproof: Static Verification of Agent Workflow Graphs](https://arxiv.org/abs/2603.20356)  
   Used for workflow structure, dead ends, reachability and human-gate verification.