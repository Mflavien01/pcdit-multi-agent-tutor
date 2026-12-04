# Runs of the D stage before the scribe (archived)

The 12 run files here were made with the first version of the D stage, the one that asked
the student for the whole algorithm and then for a trace of it (`trace` in the D data,
`trace-mismatch` in the checker). The scripted student was
`shared/evaluation/scripts/largest-number-p-c-d.json`, which has since been rewritten for
the scribe stage, so these runs are not comparable with the runs in the parent folder any
more and they are kept out of the generated comparison.

`shared/evaluation/compare_checked_runs.py` reads only `runs/*.json`, so nothing in this
folder is counted. The numbers of these runs are kept in the D v1 / D v2 table of
`shared/evaluation/comparison-checked-runs.md`.

Six of them are CrewAI runs: CrewAI still has the first D stage until the scribe is ported
(see `docs/d-scribe-porting.md`).
