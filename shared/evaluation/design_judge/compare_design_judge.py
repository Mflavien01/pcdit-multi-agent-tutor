"""Measure the designJudge prompt on hand-labelled D designs.

The judge gets exactly what the tutors give it (crewai/src/checker.py,
langgraph/src/checker.js): the problem statement, the explanation of the
reference solution, the edge cases of the problem file (one per line, each
starting with "- ") and the steps as numbered by shared/checker/design.py
format_steps(). Its answer is compared with the label of designs.json.

Usage (from the repository root):
    python -m shared.evaluation.design_judge.compare_design_judge             # every design once
    python -m shared.evaluation.design_judge.compare_design_judge --repeat 3  # run-to-run variation
Needs OPENROUTER_API_KEY (environment, langgraph/.env or prompt-engineering/.env)
and uses the benchmark model of shared/config/llm-policy.json.
"""
import argparse
import json
import os
from datetime import datetime

from shared.checker.design import format_steps
from shared.evaluation.type_check.compare_type_check import call_llm, llm_match, load

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.normpath(os.path.join(here, "..", "..", ".."))
shared_dir = os.path.join(root, "shared")


def load_key():
    if os.getenv("OPENROUTER_API_KEY"):
        return os.environ["OPENROUTER_API_KEY"]
    for env_file in (os.path.join(root, "langgraph", ".env"), os.path.join(root, "prompt-engineering", ".env")):
        if os.path.exists(env_file):
            with open(env_file, encoding="utf-8") as f:
                for line in f:
                    if line.startswith("OPENROUTER_API_KEY="):
                        return line.strip().split("=", 1)[1]
    raise EnvironmentError("OPENROUTER_API_KEY not found")


def judge_prompt(problem, steps):
    # same prompt and the same fields as the tutors' checker
    template = load(os.path.join(shared_dir, "prompts", "checker-prompts.json"))["designJudge"]
    fields = {
        "problem": problem["statement"],
        "reference": problem["referenceSolution"]["explanation"],
        "edgeCases": "\n".join("- " + case for case in problem["edgeCases"]),
        "steps": format_steps(steps),
    }
    for name, value in fields.items():
        template = template.replace(f"<<{name}>>", value)
    return template


def score(rows):
    done = [r for r in rows if r["judge"] is not None]
    return {
        "accuracy": round(sum(r["judge"] == r["label"] for r in done) / len(rows), 3),
        "falseAccepts": sum(r["judge"] is True and not r["label"] for r in rows),  # wrong design let through
        "falseRejects": sum(r["judge"] is False and r["label"] for r in rows),  # right design refused
        "unreadable": len(rows) - len(done),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--repeat", type=int, default=1, help="ask the judge this many times per design")
    args = parser.parse_args()

    dataset = load(os.path.join(here, "designs.json"))
    model = load(os.path.join(shared_dir, "config", "llm-policy.json"))["benchmark"]["model"]
    key = load_key()

    rows, cost, seconds = [], 0.0, []
    for item in dataset["items"]:
        problem = load(os.path.join(shared_dir, "datasets", "problems", f"{item['problemId']}.json"))
        prompt = judge_prompt(problem, item["steps"])
        for attempt in range(args.repeat):
            reply, usage, elapsed = call_llm(key, model, prompt)
            judge = llm_match(reply)
            rows.append({"id": item["id"], "problemId": item["problemId"], "kind": item["kind"],
                         "label": item["match"], "judge": judge, "attempt": attempt + 1, "reply": reply})
            cost += usage.get("cost", 0) or 0
            seconds.append(elapsed)
            mark = "OK " if judge == item["match"] else ("?? " if judge is None else "XX ")
            print(f"{mark}{item['id']:<3} label={str(item['match']):<5} judge={str(judge):<5} {item['kind']}")

    result = score(rows)
    run = {
        "model": model,
        "repeat": args.repeat,
        "labelStatus": dataset.get("labelStatus", ""),
        "date": datetime.now().isoformat(timespec="seconds"),
        "designs": len(dataset["items"]),
        "calls": len(rows),
        "cost": round(cost, 6),
        "secondsPerCall": round(sum(seconds) / len(seconds), 2),
        "score": result,
        "rows": rows,
    }
    os.makedirs(os.path.join(here, "runs"), exist_ok=True)
    out = os.path.join(here, "runs", f"design-judge-{datetime.now():%Y%m%d-%H%M%S}.json")
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(run, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"\n{model}: accuracy {result['accuracy']}, false accepts {result['falseAccepts']}, "
          f"false rejects {result['falseRejects']}, unreadable {result['unreadable']} "
          f"({len(rows)} calls, cost {run['cost']})")
    print("Saved to", os.path.relpath(out, root))


if __name__ == "__main__":
    main()
