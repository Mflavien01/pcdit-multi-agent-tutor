"""Read and run the student's own code, and report issue kinds only.

The tutor never runs the student's code and never receives an expected output. This
module returns issue kinds, plus two things the tutor may quote because they come from
the student's own code: the line number of a syntax error and the name of the error
Python raised. Shared by both frameworks, as the other checks:
- CrewAI imports check_code() and run_code();
- LangGraph runs the command line below and reads the JSON it prints.

Static, nothing is executed (I stage):
- i-signature: the code does not define the function the problem asks for;
- i-syntax: Python cannot read the code (the note holds the line number).

With --run (T stage), the code runs in a separate process with a timeout, on the
student's own example from C, on the instructor's tests and on the special cases:
- t-run-error: the code raised an error, or did not finish in time;
- t-example-failed: a different result on the student's own example;
- t-test-failed: a different result on one of the instructor's tests;
- t-edge-case-failed: a different result on one of the special cases.

The results list says which case failed and how, for the run file. It holds no expected
value, so it can be read by a human without giving the solution away.

Usage (from the repository root):
    python3 -m shared.checker.student_code largest-number --code-file=/tmp/student.py
    python3 -m shared.checker.student_code largest-number --code-file=/tmp/student.py --run --c-input="[3, 7, 2]"
"""
import argparse
import ast
import json
import os
import subprocess
import sys
import tempfile

from shared.checker.reference import load, parse_value, run_reference

MAX_CODE_LENGTH = 20000  # an exercise of this size is short; refuse anything bigger
TIMEOUT_SECONDS = 5.0

# Run in its own process: the student's code must not be able to touch the checker.
# "-I" starts Python in isolated mode, the job runs in a temporary folder, the student's
# prints stay out of the result file and the parent kills the process after the timeout.
RUNNER = '''
import json, sys

def same(a, b):
    return a == b and isinstance(a, bool) == isinstance(b, bool)

job = json.load(open(sys.argv[1], encoding="utf-8"))
results = []
namespace = {}
try:
    exec(open(job["codeFile"], encoding="utf-8").read(), namespace)
except BaseException as exc:
    results.append({"name": "reading the code", "kind": "load", "status": "error",
                    "detail": type(exc).__name__})
else:
    func = namespace.get(job["functionName"])
    if not callable(func):
        results.append({"name": "the function", "kind": "load", "status": "error",
                        "detail": "NameError"})
    else:
        for case in job["cases"]:
            args = json.loads(json.dumps(case["args"]))  # a copy, so the code cannot change it
            try:
                got = func(*args)
            except BaseException as exc:
                results.append({"name": case["name"], "kind": case["kind"],
                                "status": "error", "detail": type(exc).__name__})
                continue
            passed = same(got, case["expected"])
            results.append({"name": case["name"], "kind": case["kind"],
                            "status": "pass" if passed else "fail", "detail": ""})
json.dump(results, open(sys.argv[2], "w", encoding="utf-8"))
'''


def function_name(problem_id):
    return load("problems", problem_id)["functionName"]


def check_code(problem_id, code):
    """Static checks of the student's code: can Python read it, is the function there."""
    issues = []
    if len(code) > MAX_CODE_LENGTH:
        return {"issues": [{"kind": "i-syntax", "note": "the code is too long to read"}]}
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return {"issues": [{"kind": "i-syntax", "note": f"line {exc.lineno}"}]}
    except (ValueError, MemoryError, RecursionError):
        return {"issues": [{"kind": "i-syntax", "note": ""}]}
    name = function_name(problem_id)
    defined = any(
        isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == name
        for node in ast.walk(tree)
    )
    if not defined:
        issues.append({"kind": "i-signature", "note": name})
    return {"issues": issues}


def cases_of(problem_id, c_input=""):
    """The cases the student's code is run on: their own example, then the instructor's."""
    problem = load("problems", problem_id)
    cases = []
    if c_input and c_input.strip():
        reference = load("references", problem_id)
        ok, value = parse_value(c_input, reference["P"]["input"]["type"])
        if ok:
            try:
                expected = run_reference(problem_id, [value])
            except Exception:  # the example does not fit the problem: C reports that
                expected = None
                ok = False
            if ok:
                cases.append({"name": "your own example", "kind": "example",
                              "args": [value], "expected": expected})
    for test in problem.get("tests") or []:
        cases.append({
            "name": test["name"],
            "kind": "edge" if test.get("edgeCase") else "test",
            "args": test["args"],
            "expected": test["expected"],
        })
    return cases


def issues_of(results):
    """Issue kinds from the results: one per kind, in the order the tutor should read them."""
    issues = []
    errors = [r for r in results if r["status"] == "error"]
    if errors:
        issues.append({"kind": "t-run-error", "note": errors[0]["detail"]})
    failed = {r["kind"] for r in results if r["status"] == "fail"}
    for kind, issue in [("example", "t-example-failed"), ("test", "t-test-failed"),
                        ("edge", "t-edge-case-failed")]:
        if kind in failed:
            issues.append({"kind": issue, "note": ""})
    return issues


def run_code(problem_id, code, c_input="", timeout=TIMEOUT_SECONDS):
    """Run the student's code on every case, in a separate process with a timeout."""
    static = check_code(problem_id, code)
    if static["issues"]:  # unreadable code or no function: nothing to run
        return {"issues": static["issues"], "results": []}
    cases = cases_of(problem_id, c_input)
    with tempfile.TemporaryDirectory() as folder:
        code_file = os.path.join(folder, "student_code.py")
        job_file = os.path.join(folder, "job.json")
        out_file = os.path.join(folder, "results.json")
        runner_file = os.path.join(folder, "runner.py")
        for path, text in [(code_file, code), (runner_file, RUNNER)]:
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
        with open(job_file, "w", encoding="utf-8") as f:
            json.dump({"codeFile": code_file, "functionName": function_name(problem_id),
                       "cases": cases}, f)
        try:
            subprocess.run(
                [sys.executable, "-I", runner_file, job_file, out_file],
                cwd=folder, capture_output=True, timeout=timeout, check=False,
            )
        except subprocess.TimeoutExpired:
            return {"issues": [{"kind": "t-run-error", "note": f"did not finish in {timeout:g} s"}],
                    "results": [{"name": "every case", "kind": "load", "status": "error",
                                 "detail": "timeout"}]}
        if not os.path.exists(out_file):
            return {"issues": [{"kind": "t-run-error", "note": "the code stopped the program"}],
                    "results": [{"name": "every case", "kind": "load", "status": "error",
                                 "detail": "exit"}]}
        with open(out_file, encoding="utf-8") as f:
            results = json.load(f)
    return {"issues": issues_of(results), "results": results}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("problem_id")
    parser.add_argument("--code-file", required=True, help="a file holding the student's code")
    parser.add_argument("--c-input", default="", help="the example input of C, as the student typed it")
    parser.add_argument("--run", action="store_true", help="also run the code on every case")
    parser.add_argument("--timeout", type=float, default=TIMEOUT_SECONDS)
    a = parser.parse_args()
    with open(a.code_file, encoding="utf-8") as f:
        student_code = f.read()
    if a.run:
        print(json.dumps(run_code(a.problem_id, student_code, a.c_input, a.timeout)))
    else:
        print(json.dumps(check_code(a.problem_id, student_code)))
