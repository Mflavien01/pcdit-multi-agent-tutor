# Generated references R-v2 vs hand-written

Automatic: C and types (normalised). By hand: fill in the OK? column (yes / no / partly) for the free-text fields, then count. A field is OK when a checker comparing a student with it would decide the same as with the hand-written one.

## balanced-brackets

| Field | Generated | Hand-written | OK? |
| --- | --- | --- | --- |
| C | {'f_name': 'is_balanced', 'argNames': ['text']} | {'f_name': 'is_balanced', 'argNames': ['text']} | yes (auto) |
| input.type | `str` | `str` | yes (auto) |
| input.answer | a string of text | a string that may contain brackets and other characters || partly (too simple) |
| output.type | `bool` | `bool` | yes (auto) |
| output.answer | a boolean indicating whether all parentheses, square brackets, and curly braces in the string are correctly balanced | True if every bracket is matched and correctly nested, False otherwise || yes |
| problem | Determine whether all parentheses, square brackets, and curly braces in a given string of text are correctly paired and nested. | Check whether all the (), [] and {} brackets in a text are properly opened, closed and nested. || yes |
| constraints | the input string can be empty; the input string can contain characters other than brackets, which should be ignored; brackets must be closed in the correct order of nesting | the string can be empty; three bracket types: (), [] and {}; other characters are ignored || partly (misses the three bracket types) |

## largest-number

| Field | Generated | Hand-written | OK? |
| --- | --- | --- | --- |
| C | {'f_name': 'largest', 'argNames': ['numbers']} | {'f_name': 'largest', 'argNames': ['numbers']} | yes (auto) |
| input.type | `list[int]` | `list[int]` | yes (auto) |
| input.answer | a list of integers numbers | a list of integers || yes (odd wording: "integers numbers") |
| output.type | `int` | `int` | yes (auto) |
| output.answer | the largest integer in the list | the largest number in the list || yes |
| problem | Finds and returns the largest integer in a list of integers. | Find and return the biggest value in a list of integers. || yes |
| constraints | The list of integers is non-empty.; The list can contain negative integers.; The list can contain duplicate integers.; The list can contain only one integer. | the list is never empty; the list can contain negative numbers || yes |

## second-largest

| Field | Generated | Hand-written | OK? |
| --- | --- | --- | --- |
| C | {'f_name': 'second_largest', 'argNames': ['numbers']} | {'f_name': 'second_largest', 'argNames': ['numbers']} | yes (auto) |
| input.type | `list[int]` | `list[int]` | yes (auto) |
| input.answer | a list of integers numbers | a list of integers, possibly empty || yes (odd wording: "integers numbers") |
| output.type | `int \| None` | `int \| None` | yes (auto) |
| output.answer | the second largest unique integer in the list, or None if there are fewer than two unique integers | the second-largest distinct value, or None if there is none || yes |
| problem | Finds the second largest unique integer in a list of integers, returning None if it does not exist. | Return the second biggest different value in a list of integers, or None when there are fewer than two different values. || yes |
| constraints | the input list can be empty; the input list can contain negative integers; the input list can contain duplicate integers; returns None if there are fewer than two unique integers in the list | the list can be empty; a repeated maximum does not count as the second-largest; return None when there are fewer than two distinct values || yes |

## Summary

- Automatic fields (C and types): **9/9** equal to the hand-written reference.
- Free-text fields (checked by hand): **10/12 OK, 2 partly, 0 not OK** (R-v1: 6/12 OK, 4 not OK).
- The four fields that said "numbers" in R-v1 now say "integers", but the input reads oddly ("a list of integers numbers").
