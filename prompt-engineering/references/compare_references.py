"""Compare generated references with the hand-written ones (accuracy).

Usage (from the prompt-engineering folder):
    python references/compare_references.py R-v1

For every problem that has both a generated reference (references/generated/<version>/)
and a hand-written one (shared/datasets/references/):
- C (f_name, argNames) and the two types are compared automatically. Types are
  normalised first, so "List[int]" = "list[int]" and "Optional[int]" = "int | None".
- The free-text fields (input.answer, output.answer, problem, constraints) cannot be
  compared by string: the report shows them side by side with an empty "OK?" column
  to fill in by hand.

Writes references/report-<version>.md.
"""
import json
import os
import re
import sys

here = os.path.dirname(os.path.abspath(__file__))
references_dir = os.path.join(here, "..", "..", "shared", "datasets", "references")


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def normalise_type(text):
    """Same type, same string: lower case, no spaces, typing names, sorted unions."""
    t = text.strip().lower().replace(" ", "")
    t = re.sub(r"\btyping\.", "", t).replace("nonetype", "none")
    t = re.sub(r"optional\[(.+)\]", r"\1|none", t)
    t = re.sub(r"union\[(.+)\]", lambda m: m.group(1).replace(",", "|"), t)
    # Sort the members of a top-level union: "none|int" = "int|none".
    depth, parts, current = 0, [], ""
    for ch in t:
        depth += ch == "["
        depth -= ch == "]"
        if ch == "|" and depth == 0:
            parts.append(current)
            current = ""
        else:
            current += ch
    parts.append(current)
    return "|".join(sorted(parts))


def cell(text):
    return str(text).replace("|", "\\|").replace("\n", " ")


def main():
    version = sys.argv[1]
    generated_dir = os.path.join(here, "generated", version)
    ids = sorted(n[:-5] for n in os.listdir(generated_dir) if n.endswith(".json")
                 and os.path.exists(os.path.join(references_dir, n)))
    if not ids:
        sys.exit(f"No generated reference in {generated_dir} has a hand-written reference to compare with.")

    auto_ok = auto_total = 0
    lines = [f"# Generated references {version} vs hand-written", "",
             "Automatic: C and types (normalised). By hand: fill in the OK? column (yes / no / partly) "
             "for the free-text fields, then count. A field is OK when a checker comparing a student "
             "with it would decide the same as with the hand-written one.", ""]
    for problem_id in ids:
        gen = load(os.path.join(generated_dir, problem_id + ".json"))
        gold = load(os.path.join(references_dir, problem_id + ".json"))
        gp, rp = gen["P"], gold["P"]
        lines += [f"## {problem_id}", "", "| Field | Generated | Hand-written | OK? |", "| --- | --- | --- | --- |"]

        c_ok = gen["C"] == gold["C"]
        auto_ok += c_ok
        auto_total += 1
        lines.append(f"| C | {cell(gen['C'])} | {cell(gold['C'])} | {'yes (auto)' if c_ok else 'NO (auto)'} |")
        for side in ["input", "output"]:
            same = normalise_type(gp[side]["type"]) == normalise_type(rp[side]["type"])
            auto_ok += same
            auto_total += 1
            lines.append(f"| {side}.type | `{cell(gp[side]['type'])}` | `{cell(rp[side]['type'])}` | "
                         f"{'yes (auto)' if same else 'NO (auto)'} |")
            lines.append(f"| {side}.answer | {cell(gp[side]['answer'])} | {cell(rp[side]['answer'])} |  |")
        lines.append(f"| problem | {cell(gp['problem'])} | {cell(rp['problem'])} |  |")
        lines.append(f"| constraints | {cell('; '.join(gp.get('constraints', [])))} | "
                     f"{cell('; '.join(rp.get('constraints', [])))} |  |")
        lines.append("")

    lines += ["## Summary", "",
              f"- Automatic fields (C and types): **{auto_ok}/{auto_total}** equal to the hand-written reference.",
              f"- Free-text fields: __ /{4 * len(ids)} OK (count the OK? column).", ""]
    out = os.path.join(here, f"report-{version}.md")
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))
    print(f"{version}: C and types {auto_ok}/{auto_total} equal. Free text: fill in {os.path.relpath(out)}")


if __name__ == "__main__":
    main()
