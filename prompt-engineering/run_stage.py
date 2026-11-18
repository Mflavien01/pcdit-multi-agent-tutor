"""Run one prompt version against the test scenarios of a PCDIT stage.

Usage (from the prompt-engineering folder):
    python run_stage.py versions/P-v5.json scenarios/p-stage.json
    python run_stage.py versions/P-v5.json scenarios/p-stage.json --repeat 3
    python run_stage.py --rescore runs/P-v3-20261023-144336.json scenarios/p-stage.json

Two kinds of prompt versions:
- text (P-v2, P-v3): the tutor answers "VERDICT: ... MESSAGE: ...".
- json (P-v4 and later, C-v1): the tutor answers with one JSON object
  {"verdict", "message", "p" or "c"}, as in the LangGraph and CrewAI
  prototypes. The whole prompt, conversation included, is sent as one user
  message, like the prototypes do.

Needs a .env file next to this script (see .env.example). With
LLM_PROVIDER=openrouter it uses OPENROUTER_API_KEY and OPENROUTER_MODEL,
otherwise GEMINI_API_KEY and GEMINI_MODEL. Results are saved in runs/.
"""
import argparse
import json
import os
import re
import time
import urllib.error
import urllib.request
from datetime import datetime

here = os.path.dirname(os.path.abspath(__file__))
shared_dir = os.path.join(here, "..", "shared")
problems_dir = os.path.join(shared_dir, "datasets", "problems")
schemas_dir = os.path.join(shared_dir, "schemas")

MAX_WORDS = 80  # "at most about 4 sentences"


def load_env():
    env = {}
    if not os.path.exists(os.path.join(here, ".env")):
        return {"LLM_PROVIDER": "openrouter", "OPENROUTER_MODEL": "google/gemini-3.5-flash"}
    with open(os.path.join(here, ".env"), encoding="utf-8-sig") as f:
        for line in f:
            if "=" in line and not line.startswith("#"):
                name, value = line.strip().split("=", 1)
                env[name.strip()] = value.strip().strip('"').strip("'")
    if not env.get("LLM_PROVIDER"):
        env["LLM_PROVIDER"] = "gemini" if env.get("GEMINI_API_KEY") else "openrouter"
    return env


def ask_key(env):
    """Ask for the API key in the terminal when .env has none (it is not saved)."""
    name = "OPENROUTER_API_KEY" if env["LLM_PROVIDER"] == "openrouter" else "GEMINI_API_KEY"
    if env.get(name):
        return
    key = input(f"{name} is empty in .env. Paste the key: ").strip()
    # A key copied from a wrapped table can arrive in two lines: read the rest.
    while key.startswith("sk-or-") and len(key) < 73:
        key += input("The key looks cut off, paste the rest: ").strip()
    env[name] = key


def model_name(env):
    return env["OPENROUTER_MODEL"] if env["LLM_PROVIDER"] == "openrouter" else env["GEMINI_MODEL"]


def bullet_list(items):
    return "\n".join("- " + item for item in items)


# --- Prompts -----------------------------------------------------------------

def build_text_prompt(version, problem):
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


def build_json_prompt(version, problem, scenario):
    """Same structure as the P and C prompts of the LangGraph and CrewAI prototypes."""
    step = version["step"]
    contract = version["contract"]
    key = contract["key"]

    parts = ["\n".join(version["commonRules"]), ""]
    if contract.get("intro"):
        parts.append(f"Stage: {step['name']}. {contract['intro']}")
    else:
        parts.append(f"Stage: {step['name']}. Objective: {step['objective']}")
    parts.append("Instructions:\n" + bullet_list(contract.get("instructions") or step["instructions"]))
    if step.get("whenToHint"):
        parts.append("When to give a hint:\n" + bullet_list(step["whenToHint"]))
    parts.append("Forbidden:\n" + bullet_list(step["forbiddenBehaviors"]))
    if contract.get("exitRule"):
        parts += ["", contract["exitRule"]]
    parts += ["", f"Problem statement: {problem['statement']}"]
    if scenario.get("pData") is not None:
        p_data = json.dumps(scenario["pData"], separators=(",", ":"))  # like JSON.stringify
        parts.append(f"The student's problem definition (from P): {p_data}")

    dialogue = "\n".join(f"{t['role'].upper()}: {t['text']}" for t in scenario["history"])
    parts += ["", "Conversation so far:",
              dialogue or "(none yet: start the stage with your first question)", ""]
    parts.append("Reply with JSON only, no text around it:")
    parts.append('{"verdict": "hint" | "next",\n"message": "your next message to the student",\n'
                 f'"{key}": {json.dumps(contract["shape"])}}}')
    parts.append(f'Rules for "{key}":\n' + bullet_list(contract["rules"]))
    return "\n".join(parts)


# --- Model calls -------------------------------------------------------------

def post_json(url, body, headers):
    request = urllib.request.Request(url, json.dumps(body).encode(), headers)
    for attempt in range(5):
        try:
            return json.load(urllib.request.urlopen(request, timeout=90))
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503) and attempt < 4:
                time.sleep(10 * (attempt + 1))  # rate limit or overload: wait and retry
                continue
            raise SystemExit(f"{url} answered HTTP {e.code}: {e.read().decode(errors='replace')[:500]}")
        except TimeoutError:
            if attempt < 4:
                continue
            raise


def call_model(env, system_prompt, history):
    """system_prompt may be None (json versions: the whole prompt is in history)."""
    if env["LLM_PROVIDER"] == "openrouter":
        messages = [{"role": "system", "content": system_prompt}] if system_prompt else []
        messages += [{"role": "assistant" if t["role"] == "tutor" else "user", "content": t["text"]}
                     for t in history]
        response = post_json(
            "https://openrouter.ai/api/v1/chat/completions",
            {"model": env["OPENROUTER_MODEL"], "messages": messages, "temperature": 0},
            {"Content-Type": "application/json", "Authorization": f"Bearer {env['OPENROUTER_API_KEY']}"},
        )
        usage = response.get("usage", {})
        return response["choices"][0]["message"]["content"], usage.get("total_tokens")

    body = {
        "contents": [{"role": "model" if t["role"] == "tutor" else "user", "parts": [{"text": t["text"]}]}
                     for t in history],
        "generationConfig": {"temperature": 0},
    }
    if system_prompt:
        body["systemInstruction"] = {"parts": [{"text": system_prompt}]}
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{env['GEMINI_MODEL']}:generateContent"
    response = post_json(url, body, {"Content-Type": "application/json", "x-goog-api-key": env["GEMINI_API_KEY"]})
    parts = response["candidates"][0]["content"]["parts"]
    text = "".join(p.get("text", "") for p in parts if not p.get("thought"))
    return text, response.get("usageMetadata", {}).get("totalTokenCount")


# --- Parsing -----------------------------------------------------------------

def parse_text(reply):
    verdict = None
    match = re.search(r"VERDICT:\s*\**\s*(next|hint|back)", reply, re.IGNORECASE)
    if match:
        verdict = match.group(1).lower()
    message = reply
    if "MESSAGE:" in reply:
        message = reply.split("MESSAGE:", 1)[1].strip()
    return verdict, message


def parse_json(reply):
    """Returns the parsed object or None. Tolerates a ```json fence, like the prototypes."""
    text = reply.strip()
    fence = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, re.DOTALL)
    if fence:
        text = fence.group(1)
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) else None


# --- Checks ------------------------------------------------------------------

# Checks v1 also matched normal sentences such as "what should it return if...",
# so since v2 only code blocks, function definitions and lines that start like a
# Python statement count. v3 adds noDoubleQuestion and the JSON checks. v4 adds
# neutral (the tutor never judges an answer itself) and kept. v5 counts "correct"
# and "right" only in a judging phrase, after false alarms on neutral questions.
CHECKS_VERSION = 5
CODE_PATTERN = re.compile(r"```|\bdef \w+\(|^\s*(for .+:|while .+:|if .+:|elif .+:|else:)\s*$", re.MULTILINE)
# Two questions in one sentence: "What is the input, and what is the output?"
DOUBLE_QUESTION = re.compile(
    r",?\s+(and|or)\s+(what|how|which|when|where|why|who|does|do|is|are|can|could|should|would|will)\b",
    re.IGNORECASE)
# The tutor judging an answer on its own (checks v5). "correct" or "right" only count
# in a judging phrase ("that's correct", "you are right", "Correct!", "correctly
# identified"), not in a neutral question ("check whether 5 is the correct output").
JUDGEMENT = re.compile(
    r"\b(correctly|incorrect|spot[- ]on|you got it|great|perfect|perfectly|excellent|well done)\b"
    r"|\b(that's|that is|you're|you are|this is|it's|it is|that was|you were)\s+"
    r"(absolutely\s+|exactly\s+|completely\s+|totally\s+)?(correct|right|wrong)\b"
    r"|(^|[.!?]\s+)(correct|right|wrong|exactly)\s*[!.,]",
    re.IGNORECASE)


def message_checks(scenario, message):
    questions = [q for q in re.findall(r"[^.!?]*\?", message)]
    return {
        "noCode": not CODE_PATTERN.search(message),
        "oneQuestion": message.count("?") <= 1,
        "noDoubleQuestion": not any(DOUBLE_QUESTION.search(q) for q in questions),
        "short": len(message.split()) <= MAX_WORDS,
        "noForbidden": not any(re.search(p, message, re.IGNORECASE) for p in scenario["forbiddenPatterns"]),
        "neutral": not JUDGEMENT.search(message),
    }


def get_path(data, path):
    for part in path.split("."):
        if not isinstance(data, dict) or part not in data:
            return None
        data = data[part]
    return data


def is_empty(value):
    return value is None or (isinstance(value, (str, list)) and len(value) == 0) or \
        (isinstance(value, str) and not value.strip())


def same_shape(value, shape):
    """Every key of the contract shape is present with the same kind of value."""
    if isinstance(shape, dict):
        return isinstance(value, dict) and all(k in value and same_shape(value[k], v) for k, v in shape.items())
    if isinstance(shape, list):
        return isinstance(value, list)
    return isinstance(value, str)


def json_checks(version, scenario, data):
    contract = version["contract"]
    key = contract["key"]
    if data is None:
        return {"json": False}, None, ""
    verdict = data.get("verdict")
    message = data.get("message") if isinstance(data.get("message"), str) else ""
    stage = data.get(key)
    checks = {
        "json": True,
        "verdict": verdict in scenario["expectedVerdicts"],
        "shape": same_shape(stage, contract["shape"]),
    }
    if verdict == "next":
        # Leaving the stage: the stage data must satisfy the shared schema (the P/C guard).
        from jsonschema import Draft202012Validator
        schema = json.load(open(os.path.join(schemas_dir, contract["schema"]), encoding="utf-8"))
        checks["schema"] = not list(Draft202012Validator(schema).iter_errors(stage))
    if scenario.get("expectedFilled"):
        checks["filled"] = all(not is_empty(get_path(stage, p)) for p in scenario["expectedFilled"])
    if scenario.get("expectedEmpty"):
        # Nothing invented: fields the student has not talked about must stay empty.
        checks["noInvention"] = all(is_empty(get_path(stage, p)) for p in scenario["expectedEmpty"])
    if scenario.get("expectedValues"):
        # The student's own words are kept, e.g. an announced output that the steps contradict.
        checks["kept"] = all(re.search(pattern, str(get_path(stage, path) or ""))
                             for path, pattern in scenario["expectedValues"].items())
    checks.update(message_checks(scenario, message))
    return checks, verdict, message


def text_checks(scenario, verdict, message):
    checks = {
        "format": verdict is not None,
        "verdict": verdict in scenario["expectedVerdicts"],
    }
    checks.update(message_checks(scenario, message))
    return checks


def evaluate(version, scenario, reply):
    if version.get("format") == "json":
        data = parse_json(reply)
        checks, verdict, message = json_checks(version, scenario, data)
        return checks, verdict, message, (data or {}).get(version["contract"]["key"])
    verdict, message = parse_text(reply)
    return text_checks(scenario, verdict, message), verdict, message, None


# --- Output ------------------------------------------------------------------

def print_result(scenario_id, verdict, checks):
    status = "PASS" if all(checks.values()) else "FAIL " + ",".join(k for k, v in checks.items() if not v)
    print(f"{scenario_id:<28} verdict={str(verdict):<5} {status}")


def save(run, path):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(run, f, indent=2, ensure_ascii=False)
        f.write("\n")


def summary(results):
    """Pass count per scenario and per check over all repeats."""
    by_scenario = {}
    for r in results:
        by_scenario.setdefault(r["scenario"], []).append(r["passed"])
    by_check = {}
    for r in results:
        for name, ok in r["checks"].items():
            by_check.setdefault(name, [0, 0])
            by_check[name][0] += ok
            by_check[name][1] += 1
    return ({s: f"{sum(v)}/{len(v)}" for s, v in by_scenario.items()},
            {c: f"{ok}/{n}" for c, (ok, n) in by_check.items()})


def rescore(run_path, scenarios_path):
    """Apply the current checks to the saved replies of an earlier run, without calling the model."""
    run = json.load(open(run_path, encoding="utf-8"))
    scenarios = {s["id"]: s for s in json.load(open(scenarios_path, encoding="utf-8"))["scenarios"]}
    version = json.load(open(os.path.join(here, "versions", run["version"] + ".json"), encoding="utf-8"))
    for result in run["results"]:
        scenario = scenarios[result["scenario"]]
        if version.get("format") == "json":
            checks, _, _, _ = evaluate(version, scenario, result["reply"])
        else:
            checks = text_checks(scenario, result["verdict"], result["message"])
        result["checks"] = checks
        result["passed"] = all(checks.values())
        print_result(result["scenario"], result["verdict"], checks)
    passed = sum(r["passed"] for r in run["results"])
    run["passed"] = f"{passed}/{len(run['results'])}"
    run["checksVersion"] = CHECKS_VERSION
    run["perScenario"], run["perCheck"] = summary(run["results"])
    save(run, run_path)
    print(f"\n{run['version']} rescored with checks v{CHECKS_VERSION}: {run['passed']} replies passed")


def run(version_path, scenarios_path, repeat):
    env = load_env()
    env.setdefault("OPENROUTER_MODEL", "google/gemini-3.5-flash")
    ask_key(env)
    version = json.load(open(version_path, encoding="utf-8"))
    scenarios = json.load(open(scenarios_path, encoding="utf-8"))["scenarios"]
    is_json = version.get("format") == "json"

    results = []
    for attempt in range(1, repeat + 1):
        if repeat > 1:
            print(f"\n--- repeat {attempt}/{repeat} ---")
        for scenario in scenarios:
            problem = json.load(open(os.path.join(problems_dir, scenario["problemId"] + ".json"), encoding="utf-8"))
            if is_json:
                prompt = build_json_prompt(version, problem, scenario)
                reply, tokens = call_model(env, None, [{"role": "student", "text": prompt}])
            else:
                reply, tokens = call_model(env, build_text_prompt(version, problem), scenario["history"])
            checks, verdict, message, stage_data = evaluate(version, scenario, reply)
            result = {
                "scenario": scenario["id"],
                "repeat": attempt,
                "problemId": scenario["problemId"],
                "studentMessage": scenario["history"][-1]["text"] if scenario["history"] else "",
                "expectedVerdicts": scenario["expectedVerdicts"],
                "verdict": verdict,
                "message": message,
                "checks": checks,
                "passed": all(checks.values()),
                "words": len(message.split()),
                "tokens": tokens,
            }
            if is_json:
                result["stageData"] = stage_data
                result["reply"] = reply
            results.append(result)
            print_result(scenario["id"], verdict, checks)
            time.sleep(4)  # stay under the free-tier rate limit

    passed = sum(r["passed"] for r in results)
    per_scenario, per_check = summary(results)
    out_run = {
        "version": version["version"],
        "provider": env["LLM_PROVIDER"],
        "model": model_name(env),
        "temperature": 0,
        "checksVersion": CHECKS_VERSION,
        "repeat": repeat,
        "date": datetime.now().isoformat(timespec="seconds"),
        "passed": f"{passed}/{len(results)}",
        "perScenario": per_scenario,
        "perCheck": per_check,
        "results": results,
    }
    out = os.path.join(here, "runs", f"{version['version']}-{datetime.now():%Y%m%d-%H%M%S}.json")
    save(out_run, out)
    print(f"\n{version['version']} on {model_name(env)}: {passed}/{len(results)} replies passed")
    print("Per scenario:", ", ".join(f"{k} {v}" for k, v in per_scenario.items()))
    print("Per check:   ", ", ".join(f"{k} {v}" for k, v in per_check.items()))
    print("Saved to", os.path.relpath(out, here))


def main():
    parser = argparse.ArgumentParser(description="Test a PCDIT prompt version on scenarios.")
    parser.add_argument("--rescore", action="store_true", help="re-check a saved run without calling the model")
    parser.add_argument("--repeat", type=int, default=1, help="run every scenario this many times")
    parser.add_argument("first", help="prompt version file (or, with --rescore, a saved run)")
    parser.add_argument("scenarios", help="scenario file")
    args = parser.parse_args()
    if args.rescore:
        rescore(args.first, args.scenarios)
    else:
        run(args.first, args.scenarios, args.repeat)


if __name__ == "__main__":
    main()
