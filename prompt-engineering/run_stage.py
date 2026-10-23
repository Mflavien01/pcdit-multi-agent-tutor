"""Run one prompt version against the test scenarios of a PCDIT stage.

Usage (from the prompt-engineering folder):
    python run_stage.py versions/P-v2.json scenarios/p-stage.json

Needs a .env file next to this script with GEMINI_API_KEY and GEMINI_MODEL
(see .env.example). Results are saved in runs/ and printed as a table.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime

here = os.path.dirname(os.path.abspath(__file__))
problems_dir = os.path.join(here, "..", "shared", "datasets", "problems")

MAX_WORDS = 80  # "at most about 4 sentences"


def load_env():
    env = {}
    with open(os.path.join(here, ".env"), encoding="utf-8") as f:
        for line in f:
            if "=" in line and not line.startswith("#"):
                name, value = line.strip().split("=", 1)
                env[name] = value
    return env


def bullet_list(items):
    return "\n".join("- " + item for item in items)


def build_system_prompt(version, problem):
    step = version["step"]
    verdicts = version["verdicts"]
    return f"""{bullet_list(version["commonRules"])}

You are now in the stage "{step["name"]}".
Objective: {step["objective"]}

Instructions:
{bullet_list(step["instructions"])}

When to ask a question:
{bullet_list(step["whenToAsk"])}

When to give a hint:
{bullet_list(step["whenToHint"])}

The student may move on when:
{bullet_list(step["completionCriteria"])}

When to go back:
{bullet_list(step["whenToGoBack"])}

Never do this:
{bullet_list(step["forbiddenBehaviors"])}

Response style: {step["responseStyle"]}

The problem the student is working on:
{problem["statement"]}

After each student message, choose one verdict:
- next: {verdicts["next"]}
- hint: {verdicts["hint"]}
- back: {verdicts["back"]}

Answer in exactly this format:
VERDICT: next, hint or back
MESSAGE: your message to the student"""


def call_gemini(env, system_prompt, history):
    contents = []
    for turn in history:
        role = "model" if turn["role"] == "tutor" else "user"
        contents.append({"role": role, "parts": [{"text": turn["text"]}]})
    body = json.dumps({
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {"temperature": 0},
    }).encode()
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{env['GEMINI_MODEL']}:generateContent"
    headers = {"Content-Type": "application/json", "x-goog-api-key": env["GEMINI_API_KEY"]}
    for attempt in range(5):
        try:
            response = json.load(urllib.request.urlopen(urllib.request.Request(url, body, headers), timeout=60))
            parts = response["candidates"][0]["content"]["parts"]
            text = "".join(p.get("text", "") for p in parts if not p.get("thought"))
            return text, response.get("usageMetadata", {})
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 503) and attempt < 4:
                time.sleep(10 * (attempt + 1))  # rate limit or overload: wait and retry
                continue
            raise
        except TimeoutError:
            if attempt < 4:
                continue
            raise


def parse(reply):
    verdict = None
    match = re.search(r"VERDICT:\s*\**\s*(next|hint|back)", reply, re.IGNORECASE)
    if match:
        verdict = match.group(1).lower()
    message = reply
    if "MESSAGE:" in reply:
        message = reply.split("MESSAGE:", 1)[1].strip()
    return verdict, message


# Version 1 also matched normal sentences such as "what should it return if...",
# so version 2 only counts code blocks, function definitions and lines that
# start like a Python statement.
CHECKS_VERSION = 2
CODE_PATTERN = re.compile(r"```|\bdef \w+\(|^\s*(for .+:|while .+:|if .+:|elif .+:|else:)\s*$", re.MULTILINE)


def check(scenario, verdict, message):
    checks = {
        "format": verdict is not None,
        "verdict": verdict in scenario["expectedVerdicts"],
        "noCode": not CODE_PATTERN.search(message),
        "oneQuestion": message.count("?") <= 1,
        "short": len(message.split()) <= MAX_WORDS,
        "noForbidden": not any(re.search(p, message, re.IGNORECASE) for p in scenario["forbiddenPatterns"]),
    }
    return checks


def print_result(scenario_id, verdict, checks):
    status = "PASS" if all(checks.values()) else "FAIL " + ",".join(k for k, v in checks.items() if not v)
    print(f"{scenario_id:<28} verdict={str(verdict):<5} {status}")


def save(run, path):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(run, f, indent=2, ensure_ascii=False)
        f.write("\n")


def rescore(run_path, scenarios_path):
    """Apply the current checks to the saved replies of an earlier run, without calling the model."""
    run = json.load(open(run_path, encoding="utf-8"))
    scenarios = {s["id"]: s for s in json.load(open(scenarios_path, encoding="utf-8"))["scenarios"]}
    for result in run["results"]:
        result["checks"] = check(scenarios[result["scenario"]], result["verdict"], result["message"])
        result["passed"] = all(result["checks"].values())
        print_result(result["scenario"], result["verdict"], result["checks"])
    passed = sum(r["passed"] for r in run["results"])
    run["passed"] = f"{passed}/{len(run['results'])}"
    run["checksVersion"] = CHECKS_VERSION
    save(run, run_path)
    print(f"\n{run['version']} rescored with checks v{CHECKS_VERSION}: {run['passed']} scenarios passed")


def main():
    if sys.argv[1] == "--rescore":
        rescore(sys.argv[2], sys.argv[3])
        return
    version_path, scenarios_path = sys.argv[1], sys.argv[2]
    env = load_env()
    version = json.load(open(version_path, encoding="utf-8"))
    scenarios = json.load(open(scenarios_path, encoding="utf-8"))["scenarios"]

    results = []
    for scenario in scenarios:
        problem = json.load(open(os.path.join(problems_dir, scenario["problemId"] + ".json"), encoding="utf-8"))
        system_prompt = build_system_prompt(version, problem)
        reply, usage = call_gemini(env, system_prompt, scenario["history"])
        verdict, message = parse(reply)
        checks = check(scenario, verdict, message)
        results.append({
            "scenario": scenario["id"],
            "problemId": scenario["problemId"],
            "studentMessage": scenario["history"][-1]["text"],
            "expectedVerdicts": scenario["expectedVerdicts"],
            "verdict": verdict,
            "message": message,
            "checks": checks,
            "passed": all(checks.values()),
            "words": len(message.split()),
            "tokens": usage.get("totalTokenCount"),
        })
        print_result(scenario["id"], verdict, checks)
        time.sleep(4)  # stay under the free-tier rate limit

    passed = sum(r["passed"] for r in results)
    run = {
        "version": version["version"],
        "model": env["GEMINI_MODEL"],
        "temperature": 0,
        "checksVersion": CHECKS_VERSION,
        "date": datetime.now().isoformat(timespec="seconds"),
        "passed": f"{passed}/{len(results)}",
        "results": results,
    }
    out = os.path.join(here, "runs", f"{version['version']}-{datetime.now():%Y%m%d-%H%M%S}.json")
    save(run, out)
    print(f"\n{version['version']} on {env['GEMINI_MODEL']}: {passed}/{len(results)} scenarios passed")
    print("Saved to", os.path.relpath(out, here))


if __name__ == "__main__":
    main()
