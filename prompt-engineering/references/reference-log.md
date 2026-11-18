# Reference log

Prompt versions for the reference generator (`versions/R-v*.json`), tested on the three problems with a hand-written reference. C and the types are compared automatically; the free-text fields are checked by hand (`report-<version>.md`): a field is OK when a checker comparing a student with it would decide the same as with the hand-written reference.

| # | Version | Model sees | Result | Change made |
| --- | --- | --- | --- | --- |
| 1 | R-v1 | Solution + tests only (no problem statement) | **3/3 valid** against the schema. **C and types 9/9** equal to the hand-written references (including `int \| None` for second-largest). **Free text 6/12 OK, 2 partly, 4 not OK.** All four "not OK" fields have one cause: "a list of numbers" where the type is `list[int]` (input and problem of largest-number and second-largest). Constraints were complete and sometimes longer than the hand-written ones (duplicates, a single element), never wrong. | **R-v2:** the free text must be as precise as the type ("integers", not "numbers"). |
| 2 | R-v2 | Same | *To run.* | — |

## Notes

- The C part (`f_name`, `argNames`) is read from the code with `ast`, so it is always right and needs no model call.
- Next, after R-v2: run on all 10 problems (`--all`) and check the 7 problems without a hand-written reference by hand.
