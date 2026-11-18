# Generated references R-v1 vs hand-written

Automatic: C and types (normalised). By hand: fill in the OK? column (yes / no / partly) for the free-text fields, then count. A field is OK when a checker comparing a student with it would decide the same as with the hand-written one.

## balanced-brackets

| Field | Generated | Hand-written | OK? |
| --- | --- | --- | --- |
| C | {'f_name': 'is_balanced', 'argNames': ['text']} | {'f_name': 'is_balanced', 'argNames': ['text']} | yes (auto) |
| input.type | `str` | `str` | yes (auto) |
| input.answer | a string of text | a string that may contain brackets and other characters || partly (too simple) |
| output.type | `bool` | `bool` | yes (auto) |
| output.answer | True if all parentheses, square brackets, and curly braces in the text are correctly balanced and nested, or False otherwise | True if every bracket is matched and correctly nested, False otherwise || yes |
| problem | Determine whether the parentheses, square brackets, and curly braces in a given string are balanced and correctly nested. | Check whether all the (), [] and {} brackets in a text are properly opened, closed and nested. || yes |
| constraints | The input string can be empty.; The input string can contain non-bracket characters, which should be ignored.; A string with no brackets is considered balanced. | the string can be empty; three bracket types: (), [] and {}; other characters are ignored || partly (misses the three bracket types, one extra) |

## largest-number

| Field | Generated | Hand-written | OK? |
| --- | --- | --- | --- |
| C | {'f_name': 'largest', 'argNames': ['numbers']} | {'f_name': 'largest', 'argNames': ['numbers']} | yes (auto) |
| input.type | `list[int]` | `list[int]` | yes (auto) |
| input.answer | a list of numbers | a list of integers || no (numbers, not integers) |
| output.type | `int` | `int` | yes (auto) |
| output.answer | the largest number in the list | the largest number in the list || yes |
| problem | Finds and returns the largest number in a list of numbers. | Find and return the biggest value in a list of integers. || no (numbers, not integers) |
| constraints | the list is non-empty; the list can contain negative numbers; the list can contain duplicate values; the list can contain a single element | the list is never empty; the list can contain negative numbers || yes (two extra, both true) |

## second-largest

| Field | Generated | Hand-written | OK? |
| --- | --- | --- | --- |
| C | {'f_name': 'second_largest', 'argNames': ['numbers']} | {'f_name': 'second_largest', 'argNames': ['numbers']} | yes (auto) |
| input.type | `list[int]` | `list[int]` | yes (auto) |
| input.answer | a list of numbers | a list of integers, possibly empty || no (numbers, not integers) |
| output.type | `int \| None` | `int \| None` | yes (auto) |
| output.answer | the second largest distinct number in the list, or None if it does not exist | the second-largest distinct value, or None if there is none || yes |
| problem | Find the second largest distinct number in a list of numbers. | Return the second biggest different value in a list of integers, or None when there are fewer than two different values. || no (numbers, not integers) |
| constraints | The input list can be empty or contain fewer than two elements.; The input list can contain duplicate values, but the second largest number must be strictly less than the largest.; The input list can contain negative numbers.; Returns None if there are fewer than two distinct numbers in the list. | the list can be empty; a repeated maximum does not count as the second-largest; return None when there are fewer than two distinct values || yes (more than the hand-written one) |

## Summary

- Automatic fields (C and types): **9/9** equal to the hand-written reference.
- Free-text fields (checked by hand): **6/12 OK, 2 partly, 4 not OK**.
- All four "not OK" fields have the same cause: the generated text says "numbers" where the type is `list[int]`, so a checker comparing a student with it would accept "numbers", which the type check rejects. Next version R-v2: the free text must be as precise as the type.
