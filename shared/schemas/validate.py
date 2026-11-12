"""Validate the shared PCDIT resources.

Checks every problem, golden interaction, reference and the prompt library
against its JSON Schema, then runs each problem's reference solution on its tests.

Usage (from the repository root):
    python3 -m venv .venv
    .venv/bin/python -m pip install jsonschema
    .venv/bin/python -m shared.schemas.validate
"""
import json
import os
import sys

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

shared_dir = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
schemas_dir = os.path.join(shared_dir, "schemas")
problems_dir = os.path.join(shared_dir, "datasets", "problems")
golden_dir = os.path.join(shared_dir, "datasets", "golden-interactions")
references_dir = os.path.join(shared_dir, "datasets", "references")
prompts_file = os.path.join(shared_dir, "prompts", "pcdit-prompts.json")

errors = []


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


# Lets a schema point to another one by file name, e.g. "$ref": "p-output.schema.json".
registry = Registry().with_resources(
    (name, Resource.from_contents(load(os.path.join(schemas_dir, name))))
    for name in os.listdir(schemas_dir)
    if name.endswith(".schema.json")
)


def schema(name):
    return Draft202012Validator(load(os.path.join(schemas_dir, name)), registry=registry)


def check_schema(validator, data, label):
    for e in validator.iter_errors(data):
        location = "/".join(str(p) for p in e.absolute_path) or "(root)"
        errors.append(f"{label}: {location}: {e.message}")


def json_files(folder):
    return sorted(f for f in os.listdir(folder) if f.endswith(".json"))


def run_tests(problem, label):
    namespace = {}
    exec(problem["referenceSolution"]["code"], namespace)
    func = namespace.get(problem["functionName"])
    if func is None:
        errors.append(f"{label}: reference code does not define {problem['functionName']}()")
        return 0
    for test in problem["tests"]:
        # deep copy through JSON so a solution cannot modify the test data
        args = json.loads(json.dumps(test["args"]))
        try:
            result = func(*args)
        except Exception as exc:
            errors.append(f"{label}: test '{test['name']}' raised {exc!r}")
            continue
        # True == 1 in Python, so booleans are compared by type as well
        if result != test["expected"] or isinstance(result, bool) != isinstance(test["expected"], bool):
            errors.append(f"{label}: test '{test['name']}' expected {test['expected']!r}, got {result!r}")
    return len(problem["tests"])


problem_schema = schema("problem.schema.json")
problem_ids = set()
function_names = {}
test_count = 0
for name in json_files(problems_dir):
    data = load(os.path.join(problems_dir, name))
    label = f"problems/{name}"
    before = len(errors)
    check_schema(problem_schema, data, label)
    if data.get("id") != name[:-5]:
        errors.append(f"{label}: id '{data.get('id')}' does not match the file name")
    problem_ids.add(data.get("id"))
    function_names[data.get("id")] = data.get("functionName")
    if len(errors) == before:
        test_count += run_tests(data, label)

golden_schema = schema("golden-interaction.schema.json")
golden_files = json_files(golden_dir)
for name in golden_files:
    data = load(os.path.join(golden_dir, name))
    label = f"golden-interactions/{name}"
    check_schema(golden_schema, data, label)
    if data.get("problemId") not in problem_ids:
        errors.append(f"{label}: problemId '{data.get('problemId')}' has no problem file")

# A reference must match an existing problem and call the same function as its solution.
reference_schema = schema("reference.schema.json")
reference_files = json_files(references_dir)
for name in reference_files:
    data = load(os.path.join(references_dir, name))
    label = f"references/{name}"
    check_schema(reference_schema, data, label)
    problem_id = data.get("problemId")
    if problem_id != name[:-5]:
        errors.append(f"{label}: problemId '{problem_id}' does not match the file name")
    if problem_id not in problem_ids:
        errors.append(f"{label}: problemId '{problem_id}' has no problem file")
    elif data.get("C", {}).get("f_name") != function_names[problem_id]:
        errors.append(f"{label}: C.f_name should be '{function_names[problem_id]}'")

examples_dir = os.path.join(schemas_dir, "examples")
for stage in ["p", "c", "d"]:
    stage_schema = schema(f"{stage}-output.schema.json")
    check_schema(stage_schema, load(os.path.join(examples_dir, f"{stage}-valid.json")), f"examples/{stage}-valid.json")
    if not list(stage_schema.iter_errors(load(os.path.join(examples_dir, f"{stage}-invalid.json")))):
        errors.append(f"examples/{stage}-invalid.json: should be rejected but passed")

check_schema(schema("prompts.schema.json"), load(prompts_file), "prompts/pcdit-prompts.json")

print(f"{len(problem_ids)} problems, {test_count} reference tests, "
      f"{len(golden_files)} golden interactions, {len(reference_files)} references, 1 prompt library")
if errors:
    print(f"\n{len(errors)} error(s):")
    for e in errors:
        print(" -", e)
    sys.exit(1)
print("All shared resources are valid.")