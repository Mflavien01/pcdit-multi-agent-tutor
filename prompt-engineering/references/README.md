# Reference generator

Instructors usually give only the final Python solution and its test cases. The checker needs a reference per problem (`shared/schemas/reference.schema.json`). This folder generates that reference with an LLM and measures how close it is to the three hand-written references in `shared/datasets/references/`.

- **P part:** written by the model from the solution and the tests, with the prompt of a version file in `versions/` (R-v1, R-v2, ...). Each version says what changed and why, as in the prompt log.
- **C part** (`f_name`, `argNames`): read from the solution with Python's `ast` module. No model is needed, so it cannot be wrong.
- Every reference is marked `"generatedBy": "llm"`, `"verified": false` and checked against the shared schema before it is saved.

## Run

From the `prompt-engineering` folder, with the same `.env` as `run_stage.py`:

```bash
python references/generate_reference.py references/versions/R-v1.json        # the 3 hand-written problems
python references/compare_references.py R-v1                                 # accuracy report
python references/generate_reference.py references/versions/R-v1.json --all  # then every problem
```

- `generated/<version>/<problemId>.json`: the generated references.
- `runs/`: prompt, raw reply and tokens per problem.
- `reference-log.md`: every version, its result and the next change.
- `report-<version>.md`: generated vs hand-written. C and the types are compared automatically (types normalised, so `Optional[int]` = `int | None`); the free-text fields have an "OK?" column to fill in by hand.

Generated references stay here until they are checked. A checked reference can be copied to `shared/datasets/references/` with `"verified": true`.
