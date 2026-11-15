"""Generate reference JSON files for PCDIT problems with an LLM.

The model sees the instructor's Python solution and the test cases (and, if a
prompt version asks for it, the problem statement) and writes the P part of the
reference. The C part (f_name and argNames) is read from the code with the ast
module: it needs no model. Every reference is written in the format of
shared/schemas/reference.schema.json, marked "generatedBy": "llm" and
"verified": false, and checked against that schema before it is saved.

Usage (from the prompt-engineering folder):
    python references/generate_reference.py references/versions/R-v1.json
    python references/generate_reference.py references/versions/R-v1.json --all
    python references/generate_reference.py references/versions/R-v1.json second-largest average

Without problem ids it runs on the three problems that have a hand-written
reference (largest-number, second-largest, balanced-brackets). --all runs on
every problem. The references go to references/generated/<version>/ and the run
(prompts and raw replies) to references/runs/. Compare with the hand-written
references with compare_references.py.

Uses the same .env and model call as run_stage.py.
"""
import argparse
import ast
import json
import os
import sys
from datetime import datetime

here = os.path.dirname(os.path.abspath(__file__))
prompt_dir = os.path.dirname(here)
sys.path.insert(0, prompt_dir)
import run_stage  # noqa: E402  (same .env, provider and model call)

shared_dir = os.path.join(prompt_dir, "..", "shared")
problems_dir = os.path.join(shared_dir, "datasets", "problems")
references_dir = os.path.join(shared_dir, "datasets", "references")
schemas_dir = os.path.join(shared_dir, "schemas")

HAND_WRITTEN = ["largest-number", "second-largest", "balanced-brackets"]


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save(data, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")


def reference_validator():
    """Validator for reference.schema.json, which points to p-output.schema.json by file name."""
    from jsonschema import Draft202012Validator
    from referencing import Registry, Resource
    registry = Registry().with_resources(
        (name, Resource.from_contents(load(os.path.join(schemas_dir, name))))
        for name in os.listdir(schemas_dir) if name.endswith(".schema.json"))
    return Draft202012Validator(load(os.path.join(schemas_dir, "reference.schema.json")), registry=registry)


# --- C part: read from the code ----------------------------------------------

def c_reference(code, function_name):
    """f_name and argNames of the instructor's function, read with ast (no model)."""
    for node in ast.walk(ast.parse(code)):
        if isinstance(node, ast.FunctionDef) and node.name == function_name:
            return {"f_name": node.name, "argNames": [a.arg for a in node.args.args]}
    raise ValueError(f"the solution does not define {function_name}()")


# --- P part: written by the model --------------------------------------------

def test_lines(problem):
    """One line per test, as a call: largest([3, 7, 2]) -> 7"""
    name = problem["functionName"]
    lines = []
    for test in problem["tests"]:
        # repr gives Python spelling (None, True, 'text'), as the instructor would write it.
        args = ", ".join(repr(a) for a in test["args"])
        lines.append(f"{name}({args}) -> {test['expected']!r}")
    return lines


def build_prompt(version, problem):
    parts = ["\n".join("- " + rule for rule in version["instructions"]), ""]
    if "statement" in version.get("uses", []):
        parts += ["Problem statement:", problem["statement"], ""]
    parts += ["Instructor's solution:", "```python", problem["referenceSolution"]["code"].rstrip(), "```", "",
              "Test cases (call -> expected result):"]
    parts += test_lines(problem)
    parts += ["", version["replyFormat"]]
    return "\n".join(parts)


def generate(env, version, problem, validator):
    prompt = build_prompt(version, problem)
    reply, tokens = run_stage.call_model(env, None, [{"role": "student", "text": prompt}])
    data = run_stage.parse_json(reply) or {}
    reference = {
        "problemId": problem["id"],
        "version": 1,
        "source": {"generatedBy": "llm", "model": run_stage.model_name(env), "verified": False},
        "P": data.get("P"),
        "C": c_reference(problem["referenceSolution"]["code"], problem["functionName"]),
    }
    errors = [f"{'/'.join(str(p) for p in e.absolute_path) or '(root)'}: {e.message}"
              for e in validator.iter_errors(reference)]
    return reference, {"problemId": problem["id"], "prompt": prompt, "reply": reply,
                       "tokens": tokens, "schemaErrors": errors}


def main():
    parser = argparse.ArgumentParser(description="Generate PCDIT references with an LLM.")
    parser.add_argument("version", help="prompt version file, e.g. references/versions/R-v1.json")
    parser.add_argument("problems", nargs="*", help="problem ids (default: the three with a hand-written reference)")
    parser.add_argument("--all", action="store_true", help="run on every problem")
    args = parser.parse_args()

    version = load(args.version)
    if args.all:
        ids = sorted(name[:-5] for name in os.listdir(problems_dir) if name.endswith(".json"))
    else:
        ids = args.problems or HAND_WRITTEN

    env = run_stage.load_env()
    env.setdefault("OPENROUTER_MODEL", "google/gemini-3.5-flash")
    run_stage.ask_key(env)
    validator = reference_validator()

    out_dir = os.path.join(here, "generated", version["version"])
    log = []
    for problem_id in ids:
        problem = load(os.path.join(problems_dir, problem_id + ".json"))
        reference, entry = generate(env, version, problem, validator)
        log.append(entry)
        if entry["schemaErrors"]:
            print(f"{problem_id:<24} INVALID: {'; '.join(entry['schemaErrors'])}")
            continue
        save(reference, os.path.join(out_dir, problem_id + ".json"))
        print(f"{problem_id:<24} ok  input={reference['P']['input']['type']}  output={reference['P']['output']['type']}")

    run_path = os.path.join(here, "runs", f"{version['version']}-{datetime.now():%Y%m%d-%H%M%S}.json")
    save({"version": version["version"], "provider": env["LLM_PROVIDER"], "model": run_stage.model_name(env),
          "temperature": 0, "date": datetime.now().isoformat(timespec="seconds"), "problems": log}, run_path)
    valid = sum(not e["schemaErrors"] for e in log)
    print(f"\n{valid}/{len(log)} references valid, saved in {os.path.relpath(out_dir, prompt_dir)}")
    print("Run saved to", os.path.relpath(run_path, prompt_dir))
    print("Next: python references/compare_references.py", version["version"])


if __name__ == "__main__":
    main()
