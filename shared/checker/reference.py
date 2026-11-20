"""Run the instructor's solution on the student's own example.

Used by the checker only, never by the tutor: the true output must not reach
the student. Shared by both frameworks so they check the same way:
- CrewAI imports check_example() directly;
- LangGraph runs the command line below and reads the JSON it prints.

Usage (from the repository root):
    python3 -m shared.checker.reference largest-number --input "3,1,4,-11,7,2" --output "4"
"""
import argparse
import ast
import json
import os

shared_dir = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
MAX_INPUT_LENGTH = 1000  # a hand-solved example is short; refuse anything bigger


def load(folder, problem_id):
    with open(os.path.join(shared_dir, "datasets", folder, f"{problem_id}.json"), encoding="utf-8") as f:
        return json.load(f)


def parse_value(text, expected_type):
    """Turn what the student typed into a Python value, without ever running their text.

    Returns (True, value) or (False, None) when the text cannot be read safely.
    """
    text = text.strip()
    if expected_type == "str":
        # "(a[b])" must stay a string: literal_eval would read "(1)" as the number 1
        if len(text) >= 2 and text[0] == text[-1] and text[0] in "'\"":
            text = text[1:-1]
        return True, text
    words = {"true": True, "false": False, "none": None, "null": None}
    if text.lower() in words:  # students write "true" or "none" without Python's capital letter
        return True, words[text.lower()]
    try:
        value = ast.literal_eval(text)  # only literals: numbers, strings, lists... never code
    # "{[()]}" is valid syntax, a set holding a list, and raises TypeError when it is built
    except (ValueError, SyntaxError, TypeError, MemoryError, RecursionError):
        return False, None
    if expected_type.startswith("list") and isinstance(value, tuple):
        value = list(value)  # "3,1,4" is read as a tuple, the student means a list
    if expected_type.startswith("list") and isinstance(value, int) and not isinstance(value, bool):
        value = [value]  # "4" for a list input means the one-element list [4]
    return True, value


def same(a, b):
    # True == 1 in Python, so booleans are compared by type as well (same rule as validate.py)
    return a == b and isinstance(a, bool) == isinstance(b, bool)


def run_reference(problem_id, args):
    problem = load("problems", problem_id)
    reference = load("references", problem_id)
    namespace = {}
    exec(problem["referenceSolution"]["code"], namespace)  # instructor code: trusted
    func = namespace[reference["C"]["f_name"]]
    return func(*json.loads(json.dumps(args)))  # copy so the solution cannot change the input


def check_example(problem_id, input_text, stated_output_text):
    """Compare the output the student announced with the true output on their example.

    status: "match", "mismatch", or "unparsed" when the input or the stated output
    cannot be read safely (the caller can then ask an LLM to rewrite it).
    """
    if len(input_text) > MAX_INPUT_LENGTH:
        return {"status": "unparsed", "reason": "input too long"}
    reference = load("references", problem_id)
    ok, value = parse_value(input_text, reference["P"]["input"]["type"])
    if not ok:
        return {"status": "unparsed", "reason": "input"}
    try:
        true_output = run_reference(problem_id, [value])
    except Exception as exc:  # e.g. a string where the solution expects a list
        return {"status": "unparsed", "reason": f"reference raised {type(exc).__name__}"}
    ok, stated = parse_value(stated_output_text, reference["P"]["output"]["type"])
    if not ok:
        return {"status": "unparsed", "reason": "stated output", "trueOutput": true_output}
    return {
        "status": "match" if same(stated, true_output) else "mismatch",
        "input": value,
        "statedOutput": stated,
        "trueOutput": true_output,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("problem_id")
    parser.add_argument("--input", required=True, help="the example input, as the student typed it")
    parser.add_argument("--output", required=True, help="the output the student expects")
    a = parser.parse_args()
    print(json.dumps(check_example(a.problem_id, a.input, a.output)))