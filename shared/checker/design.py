"""Checks of the D stage that need no LLM, shared by both frameworks.

- d-not-general: the pattern or the steps still contain values of the C example
  ("compare 3 with 1"), so the student has not generalised the manual steps yet.
The second D issue, design-structure, needs the designJudge prompt of
shared/prompts/checker-prompts.json; format_steps() gives it the pseudocode the
student confirmed.

format_steps() is a formatter, not a check: it holds no reference value. Both
frameworks use its text, so the student and the judge read the same pseudocode.

Usage (from the repository root):
    python3 -m shared.checker.design largest-number --d='{"pattern": "...", "steps": [...]}' --c-input="3,1,4,-11,7,2"
"""
import argparse
import ast
import json
import re

NUMBER = re.compile(r"(?<![\w.])-?\d+(?:\.\d+)?(?![\w.])")

# What a C example can raise when it is not a Python value. A bracket example such as
# "{[()]}" is valid syntax, a set holding a list, and raises TypeError when it is built.
LITERAL_ERRORS = (ValueError, SyntaxError, TypeError, MemoryError, RecursionError)


def step_text(step):
    """A substep used to be a plain sentence, so a string is still read as a step."""
    if isinstance(step, str):
        return step
    return str(step.get("text", ""))


def substeps_of(step):
    if isinstance(step, str):
        return []
    return step.get("substeps") or []


def all_step_text(steps):
    """Every line of the algorithm, at every depth, for the rule-based checks."""
    lines = []
    for step in steps:
        lines.append(step_text(step))
        inside = all_step_text(substeps_of(step))
        if inside:
            lines.append(inside)
    return "\n".join(line for line in lines if line)


def example_values(c_input):
    """The values a student would copy from their C example: numbers, or the whole text."""
    try:
        value = ast.literal_eval(c_input.strip())  # same safe reading as reference.py
    except LITERAL_ERRORS:
        value = c_input.strip()
    if isinstance(value, str):
        text = value.strip("'\"")
        numbers = NUMBER.findall(text)
        return {"numbers": set(numbers), "text": text if not numbers else ""}
    return {"numbers": set(NUMBER.findall(str(value))), "text": ""}


def is_not_general(steps, c_input, pattern=""):
    """True when the pattern or the steps still quote the C example.

    Two different numbers of the example are needed, because one number can be
    general ("start at index 1", "add 1 to the count"). For a text example
    ("level"), the whole text must appear in the steps.
    """
    if not c_input or not c_input.strip():
        return False
    found = example_values(c_input)
    text = all_step_text(steps) + "\n" + (pattern or "")
    in_steps = set(NUMBER.findall(text)) & found["numbers"]
    needed = min(2, len(found["numbers"]))
    if needed and len(in_steps) >= needed:
        return True
    return len(found["text"]) >= 2 and found["text"].lower() in text.lower()


def step_lines(steps, numbers=(), indent=0):
    """The pseudocode lines of the student's steps, numbered and indented.

    1. Set largest to the first item
    2. For every item from the second to the end
       2.1 If item is bigger than largest
           2.1.1 Set largest to item

    A step is indented to the column where the text of its parent starts, so the
    numbers of one level stay under each other. The rule is written once in
    shared/prompts/pcdit-prompts.json (steps.D.summary).
    """
    lines = []
    for position, step in enumerate(steps, start=1):
        path = tuple(numbers) + (position,)
        label = ".".join(str(n) for n in path) + ("." if len(path) == 1 else "") + " "
        lines.append(" " * indent + label + step_text(step))
        lines.extend(step_lines(substeps_of(step), path, indent + len(label)))
    return lines


def format_steps(steps):
    """The pseudocode as one text: what the student sees and what the judge receives."""
    return "\n".join(step_lines(steps))


def check_design(d, c_input):
    """Rule-based D checks. Returns the issue kinds found and the pseudocode text."""
    steps = d.get("steps") or []
    issues = []
    if is_not_general(steps, c_input, d.get("pattern") or ""):
        issues.append("d-not-general")
    return {"issues": issues, "stepsText": format_steps(steps)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    # problem_id is still accepted so both prototypes keep one command line; the D rules
    # need no reference, so it is not used any more.
    parser.add_argument("problem_id")
    parser.add_argument("--d", required=True, help="the D data as JSON")
    parser.add_argument("--c-input", default="", help="the example input of C, as the student typed it")
    a = parser.parse_args()
    print(json.dumps(check_design(json.loads(a.d), a.c_input)))
