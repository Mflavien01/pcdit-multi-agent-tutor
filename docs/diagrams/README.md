# Graph diagrams of the LangGraph prototype

| File | What it is |
| ---- | ---------- |
| `current.mmd` | The flow as implemented, drawn by hand to be readable: the three interactive stages with their nodes, the two confirmations, the design judge, the review, I and T. |
| `generated-current.mmd` | The same graph exported by LangGraph itself, with the technical node names. |
| `target.mmd` | The architecture that was planned for the P stage at the start of the series, kept as a reference. |
| `generated-guardrail.mmd`, `generated-hitl.mmd`, `generated-p-interactive.mmd`, `generated-p-subgraph.mmd`, `generated-pc-subgraphs.mmd` | Exports kept from the earlier steps of the build, when the guardrail, the student turn and the subgraphs of P and C were added one at a time. They show the graph of that moment, not the current one. |

Regenerate the exported one from the code:

```bash
cd langgraph
node scripts/export-graph.js > ../docs/diagrams/generated-current.mmd
```

`scripts/export-graph.js` calls `graph.getGraphAsync({ xray: true })`, so the subgraph of
each stage is expanded instead of being shown as one node.

## What the two diagrams say

Both contain the same nodes and the same transitions. The differences are visual:
`current.mmd` is horizontal, names the PCDIT stages and says what each node does;
`generated-current.mmd` is vertical, uses the node identifiers (`P_P_TUTOR`, `D_D_JUDGE`)
and adds LangGraph's own styles for the start and end nodes.

The three interactive stages are built by the same function (`makeStage` in
`langgraph/src/graph.js`), so they have the same shape:

```text
tutor → no-code guardrail → checker → decision → student → tutor
```

- The **checker runs on every stage and in both check modes** (`docs/check-mode.md`). Only
  what is done with its issues changes: in `stage` mode they keep the student in the stage
  and the tutor message is rewritten once with the notes; in `end` mode they are only
  recorded.
- The **guardrail** sends the tutor back to write again, up to three times, and then lets
  a fixed neutral message through, so a stage can never be stuck on an unreadable reply.
- **P ends with a confirmation**: the student accepts the I / O / P summary, or says what
  is wrong and the stage continues.
- **D ends with two more nodes**: `D_CONFIRM`, where the student accepts the pseudocode the
  scribe wrote from their own steps ("Is this the overall pseudocode?"), then `D_JUDGE`,
  where the design judge reads that confirmed pseudocode once. The judge is an advisory: it
  is written to the run file and never shown to the student.
- **C has no confirmation**: its example and steps are checked against the reference
  solution, and the stage ends on the tutor's verdict.
- **I and T are two stages as well** when `itMode` is `guided` (the default): the student
  writes their own code in I, where the checker only reads it, and corrects it in T, where
  the checker runs it in its own process on the student's example, the instructor's tests
  and the special cases. With `itMode: generated` the two stages are replaced by the two
  single nodes of the first version, where the LLM writes the code and traces it alone;
  the diagram shows that option as one box.
- The dotted exits of a scripted run (stop after C, stop after the review) are the
  conditional edges of the parent graph, which is why they appear in both diagrams.

`target.mmd` is reached for P and generalised: the tutor, the regex guardrail, the verifier
(the checker), the decision and the human validation of the planned diagram all exist, and
the same shape now runs in C and D as well.
