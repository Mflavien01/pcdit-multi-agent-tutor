"""Check the type a student gives in P against the reference, without an LLM.

Part of the hybrid type check: when these rules accept, the type is accepted;
when they reject, the caller asks the LLM judge (typeJudge in
shared/prompts/checker-prompts.json). The rules never accepted a wrong type on
the labelled set of shared/evaluation/type_check/.

Usage (from the repository root):
    python3 -m shared.checker.types largest-number output --text="an int"
"""
import argparse
import json
import os
import re

shared_dir = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))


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


def rules_check(problem_id, field, text):
    with open(os.path.join(shared_dir, "datasets", "references", f"{problem_id}.json"), encoding="utf-8") as f:
        reference_type = json.load(f)["P"][field]["type"]
    return {"rulesMatch": same_type(words_to_type(text), reference_type), "referenceType": reference_type}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("problem_id")
    parser.add_argument("field", choices=["input", "output"])
    parser.add_argument("--text", required=True, help="the type, as the student wrote it")
    a = parser.parse_args()
    print(json.dumps(rules_check(a.problem_id, a.field, a.text)))