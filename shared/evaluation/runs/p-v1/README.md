# Runs made before P stopped asking (archived)

The 12 run files here were made with the D scribe stage, as the runs in the parent folder,
but with the first version of the P stage: the tutor kept asking about special cases and
constraints after the student had already given the input, its type, the output, its type
and the problem in their own words, and the stage ended only when the tutor decided to
stop. Since version 9 of the shared library, P ends as soon as those fields are there and
the student reads the summary instead, where they can still correct a field or add a
constraint (`exitWhenComplete` in `langgraph/src/graph.js`).

`pHints` and `calls` of these runs are therefore not comparable with the current ones, so
they are kept out of the generated comparison: `compare_checked_runs.py` reads only
`runs/*.json`. Their figures are kept in the P v1 / P v2 table of
`shared/evaluation/comparison-checked-runs.md`.

The runs of the D stage before the scribe are archived one folder further, in
`runs/d-trace/`.
