"""Checks of the D stage that need no LLM, shared by both frameworks.

- d-not-general: the pattern or the steps still contain values of the C example
  ("compare 3 with 1"), so the student has not generalised the manual steps yet.
- trace-mismatch: the result of the student's trace is not the true output on the
  trace input (same check as C, through shared/checker/reference.py).
The third D issue, design-structure, needs the designJudge prompt of
shared/prompts/checker-prompts.json; format_steps() gives it the steps as text.

Usage (from the repository root):
    python3 -m shared.checker.design largest-number --d='{"pattern": "...", "steps": [...], "trace": {...}}' --c-input="3,1,4,-11,7,2"
"""
import argparse
import ast
import json
import re

from shared.checker.reference import check_example

NUMBER = re.compile(r"(?<![\w.])-?\d+(?:\.\d+)?(?![\w.])")


def all_step_text(steps):
    lines = []
    for step in steps:
        lines.append(step.get("text", ""))
        lines.extend(step.get("substeps", []))
    return "\n".join(lines)


def example_values(c_input):
    """The values a student would copy from their C example: numbers, or the whole text."""
    try:
        value = ast.literal_eval(c_input.strip())  # same safe reading as reference.py
    except (ValueError, SyntaxError):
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


def format_steps(steps):
    """The steps as numbered lines, the text given to designJudge by both frameworks."""
    lines = []
    for number, step in enumerate(steps, start=1):
        lines.append(f"{number}. {step.get('text', '')}")
        lines.extend(f"   - {sub}" for sub in step.get("substeps", []))
    return "\n".join(lines)


def check_design(problem_id, d, c_input):
    """Rule-based D checks. Returns the issue kinds found and the steps text for the judge."""
    steps = d.get("steps") or []
    trace = d.get("trace") or {}
    issues = []
    if is_not_general(steps, c_input, d.get("pattern") or ""):
        issues.append("d-not-general")
    trace_input = (trace.get("input") or "").strip()
    trace_result = (trace.get("result") or "").strip()
    trace_status = None
    if trace_input and trace_result:
        trace_status = check_example(problem_id, trace_input, trace_result)["status"]
        if trace_status == "mismatch":
            issues.append("trace-mismatch")
    return {"issues": issues, "traceStatus": trace_status, "stepsText": format_steps(steps)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("problem_id")
    parser.add_argument("--d", required=True, help="the D data as JSON")
    parser.add_argument("--c-input", default="", help="the example input of C, as the student typed it")
    a = parser.parse_args()
    print(json.dumps(check_design(a.problem_id, json.loads(a.d), a.c_input)))