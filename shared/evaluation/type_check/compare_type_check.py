"""Compare two ways of checking the type a student gives in P.

Option A, type inference (no LLM):
    the reference type is inferred by running the instructor's tests (Python is
    dynamically typed, so the values tell us the types), and the student's words
    are mapped to a type with fixed keyword rules.
Option B, LLM judge:
    the LLM reads the reference type and the student's words and answers match or not.

Option H, hybrid (computed from A and B, no extra call):
    accept when the rules accept, ask the LLM only when the rules reject.

All are scored against answers.json, labelled by hand.

Usage (from the repository root):
    python -m shared.evaluation.type_check.compare_type_check            # A and B
    python -m shared.evaluation.type_check.compare_type_check --no-llm   # A only, free
Option B needs OPENROUTER_API_KEY (environment or langgraph/.env) and uses the
benchmark model of shared/config/llm-policy.json.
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
root = os.path.normpath(os.path.join(here, "..", "..", ".."))
shared_dir = os.path.join(root, "shared")


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


# ---------- Option A: type inference + keyword rules ----------

def type_of(value):
    """Python type of one value, written like a type hint: [3, 7] -> 'list[int]'."""
    if value is None:
        return "None"
    if isinstance(value, bool):  # checked before int: True is also an int in Python
        return "bool"
    if isinstance(value, list):
        inner = union(type_of(v) for v in value)
        return f"list[{inner}]" if inner else "list"
    return type(value).__name__  # int, float, str


def union(names):
    names = sorted(set(n for n in names if n), key=lambda n: (n == "None", n))  # None always last
    return " | ".join(names)


def infer_types(problem):
    """Infer the input and output types from the instructor's test cases."""
    inputs = [type_of(t["args"][0]) for t in problem["tests"]]
    inputs = [t for t in inputs if t != "list"] or inputs  # an empty list says nothing about its elements
    outputs = [type_of(t["expected"]) for t in problem["tests"]]
    return {"input": union(inputs), "output": union(outputs)}


ELEMENT_RULES = [  # order matters: the first rule that matches wins
    ("bool", r"\bbool(ean)?s?\b|\btrue\s*(or|/)\s*false\b"),
    ("str", r"\bstr(ing)?s?\b|\btext\b|\bcharacters?\b"),
    ("float", r"\bfloats?\b|\bdecimal numbers?\b|\breal numbers?\b"),
    ("int", r"\bint(eger)?s?\b|\bwhole numbers?\b|\bno decimals?\b"),
]
CONTAINER_RULE = r"\blist\b|\barray\b|\bsequence\b"
NONE_RULE = r"\bnone\b|\bnothing\b|\bnull\b|\boptional\b"


def words_to_type(text):
    """Map a student's words to a type with fixed rules. None when the words are too vague."""
    t = text.lower()
    element = next((name for name, rule in ELEMENT_RULES if re.search(rule, t)), None)
    if re.search(r"\bstr(ing)?\b", t) and re.search(r"\bnumbers?\b", t):
        element = "str"  # "a string of numbers" is still a string
    if element is None:
        return "None" if re.search(NONE_RULE, t) else None
    if re.search(CONTAINER_RULE, t) and element != "str":
        result = f"list[{element}]"
    elif re.search(CONTAINER_RULE, t) and re.search(r"\bcharacters?\b", t):
        result = "list[str]"  # "a list of characters" is not a string
    else:
        result = element
    if re.search(NONE_RULE, t):
        result = union([result, "None"])
    return result


def same_type(a, b):
    def parts(s):
        return union(p.strip() for p in s.split("|"))
    return a is not None and parts(a) == parts(b)


# ---------- Option B: LLM judge ----------

def load_key():
    if os.getenv("OPENROUTER_API_KEY"):
        return os.environ["OPENROUTER_API_KEY"]
    with open(os.path.join(root, "langgraph", ".env"), encoding="utf-8") as f:
        for line in f:
            if line.startswith("OPENROUTER_API_KEY="):
                return line.strip().split("=", 1)[1]
    raise EnvironmentError("OPENROUTER_API_KEY not found")


def judge_prompt(reference_type, text):
    return f"""You check one answer of a novice programmer in the Problem stage of PCDIT.
Reference type, in Python notation: {reference_type}
The student described this type as: "{text}"

Does the student's description name the same type?
- Accept any plain-English wording of the same type ("a list of whole numbers" = list[int], "True or False" = bool).
- Reject when the container or the element type is missing, different or ambiguous ("numbers" does not say integer).
- When the reference type can be None, reject if the student does not mention the None case.
Reply with JSON only: {{"match": true}} or {{"match": false}}"""


def call_llm(key, model, prompt):
    body = json.dumps({
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0,
        "response_format": {"type": "json_object"},
        "usage": {"include": True},  # OpenRouter adds the cost to the usage
    }).encode()
    request = urllib.request.Request(
        "https://openrouter.ai/api/v1/chat/completions", body,
        {"Content-Type": "application/json", "Authorization": f"Bearer {key}"},
    )
    for attempt in range(4):
        try:
            start = time.time()
            response = json.load(urllib.request.urlopen(request, timeout=60))
            return response["choices"][0]["message"]["content"], response.get("usage", {}), time.time() - start
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503) and attempt < 3:
                time.sleep(5 * (attempt + 1))
                continue
            raise


def llm_match(reply):
    try:
        return bool(json.loads(re.sub(r"^\s*```(json)?|```\s*$", "", reply))["match"])
    except (ValueError, KeyError, TypeError):
        return None  # unreadable reply, counted as an error


# ---------- Scoring ----------

def score(rows, key):
    done = [r for r in rows if r[key] is not None]
    return {
        "accuracy": sum(r[key] == r["label"] for r in done) / len(rows),
        "falseAccepts": sum(r[key] is True and not r["label"] for r in rows),  # wrong type let through
        "falseRejects": sum(r[key] is False and r["label"] for r in rows),  # right type refused
        "unreadable": len(rows) - len(done),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-llm", action="store_true", help="run option A only")
    args = parser.parse_args()

    dataset = load(os.path.join(here, "answers.json"))
    model = load(os.path.join(shared_dir, "config", "llm-policy.json"))["benchmark"]["model"]
    key = None if args.no_llm else load_key()

    # 1. Type inference against the hand-written references
    inferred, written = {}, {}
    for pid in sorted({item["problemId"] for item in dataset["items"]}):
        inferred[pid] = infer_types(load(os.path.join(shared_dir, "datasets", "problems", f"{pid}.json")))
        ref = load(os.path.join(shared_dir, "datasets", "references", f"{pid}.json"))["P"]
        written[pid] = {"input": ref["input"]["type"], "output": ref["output"]["type"]}
    print("Inferred types vs hand-written references:")
    for pid in inferred:
        for field in ("input", "output"):
            ok = same_type(inferred[pid][field], written[pid][field])
            print(f"  {pid:<18} {field:<6} inferred {inferred[pid][field]:<12} written {written[pid][field]:<12} {'OK' if ok else 'DIFFERENT'}")

    # 2. Both options on every labelled answer
    rows, calls, prompt_tokens, answer_tokens, cost, seconds = [], 0, 0, 0, 0.0, []
    for item in dataset["items"]:
        reference_type = inferred[item["problemId"]][item["field"]]
        row = {**item, "label": item["match"], "referenceType": reference_type}
        row["ruleType"] = words_to_type(item["text"])
        row["A"] = same_type(row["ruleType"], reference_type)
        row["B"] = None
        if key:
            reply, usage, elapsed = call_llm(key, model, judge_prompt(reference_type, item["text"]))
            row["B"], row["llmReply"] = llm_match(reply), reply
            calls += 1
            prompt_tokens += usage.get("prompt_tokens", 0)
            answer_tokens += usage.get("completion_tokens", 0)
            cost += usage.get("cost", 0) or 0
            seconds.append(elapsed)
        rows.append(row)

    summary = {"A": {**score(rows, "A"), "llmCalls": 0}}
    if key:
        summary["B"] = {
            **score(rows, "B"), "llmCalls": calls, "promptTokens": prompt_tokens,
            "answerTokens": answer_tokens, "costUSD": round(cost, 4),
            "medianLatencyS": round(sorted(seconds)[len(seconds) // 2], 2),
        }
        
        # Hybrid: the rules never accepted a wrong type, so trust their "match"
        # and only pay for an LLM call when they say "no match".
        for r in rows:
            r["H"] = r["A"] if r["A"] else r["B"]
        hybrid_calls = sum(not r["A"] for r in rows)
        summary["H"] = {
            **score(rows, "H"), "llmCalls": hybrid_calls,
            "costUSD": round(cost * hybrid_calls / calls, 4),  # estimate: same mean cost per call
        }

    print(f"\n{len(rows)} labelled answers ({sum(r['label'] for r in rows)} match, {sum(not r['label'] for r in rows)} no match)\n")
    print("| Metric | A: inference + rules | B: LLM judge | H: hybrid |")
    print("| --- | --- | --- | --- |")
    for metric in ("accuracy", "falseAccepts", "falseRejects", "unreadable", "llmCalls", "promptTokens", "answerTokens", "costUSD", "medianLatencyS"):
        a = summary["A"].get(metric, "-")
        b = summary.get("B", {}).get(metric, "-")
        h = summary.get("H", {}).get(metric, "-")
        if metric == "accuracy":
            a, b, h = (f"{v:.0%}" if v != "-" else v for v in (a, b, h))
        print(f"| {metric} | {a} | {b} | {h} |")

    print("\nDisagreements with the label:")
    for r in rows:
        wrong = [name for name in ("A", "B", "H") if r.get(name) is not None and r[name] != r["label"]]
        if wrong:
            print(f"  [{','.join(wrong)} wrong] {r['problemId']}/{r['field']}: \"{r['text']}\" (label {r['label']}, rules read {r['ruleType']})")

    out = os.path.join(here, "runs", f"type-check-{datetime.now():%Y%m%d-%H%M%S}.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"date": datetime.now().isoformat(timespec="seconds"), "model": model if key else None,
                   "inferredTypes": inferred, "summary": summary, "rows": rows}, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print("\nSaved to", os.path.relpath(out, root))


if __name__ == "__main__":
    main()