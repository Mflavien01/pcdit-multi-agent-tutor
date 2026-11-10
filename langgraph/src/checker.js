// Checker side of the tutor: compares the student's stage data with the reference.
// The tutor never imports this file and never receives a reference value.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { callLLM } from "./llm.js";

const run = promisify(execFile);
const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

// Same Python checker as CrewAI: shared/checker/reference.py
async function runReference(problemId, input, output) {
  const { stdout } = await run(
    process.env.PYTHON ?? "python3",
    // "--input=..." and not "--input ...": an example such as "-11,7" would be read as an option
    [
      "-m",
      "shared.checker.reference",
      problemId,
      `--input=${input}`,
      `--output=${output}`,
    ],
    { cwd: repoRoot, timeout: 10_000 },
  );
  return JSON.parse(stdout);
}

// Only when the rules cannot read the example ("three, one and four"): ask the LLM to rewrite it.
async function rewriteAsValue(input) {
  const reply =
    await callLLM(`Rewrite this example input as a Python literal, for instance a list in square brackets.
Do not change, add or remove any element.
Example input: ${input}
Reply with JSON only: {"value": "..."}. If it cannot be written as a value, reply {"value": ""}.`);
  try {
    return (
      JSON.parse(
        reply.replace(/^\s*```(json)?\s*|\s*```\s*$/g, ""),
      ).value?.trim() || null
    );
  } catch {
    return null;
  }
}

// Returns "match", "mismatch" or "unparsed". The true output stays here.
export async function checkExample(problemId, input, output) {
  let result = await runReference(problemId, input, output);
  if (result.status === "unparsed" && result.reason === "input") {
    const rewritten = await rewriteAsValue(input);
    if (rewritten) result = await runReference(problemId, rewritten, output);
  }
  return result.status;
}

// ---------- P: type and meaning of the student's answers ----------

export const checkerPrompts = JSON.parse(
  readFileSync(
    new URL("../../shared/prompts/checker-prompts.json", import.meta.url),
    "utf8",
  ),
);

function fill(template, values) {
  return Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`<<${name}>>`, value),
    template,
  );
}

// true / false, or null when the LLM reply cannot be read (then the field is not blocked)
async function judge(template, values) {
  const reply = await callLLM(fill(template, values));
  try {
    return JSON.parse(reply.replace(/^\s*```(json)?\s*|\s*```\s*$/g, "")).match === true;
  } catch {
    return null;
  }
}

// Hybrid type check: trust the rules when they accept, ask the LLM only when they reject.
export async function checkType(problemId, field, text) {
  const { stdout } = await run(
    process.env.PYTHON ?? "python3",
    ["-m", "shared.checker.types", problemId, field, `--text=${text}`],
    { cwd: repoRoot, timeout: 10_000 },
  );
  const rules = JSON.parse(stdout);
  if (rules.rulesMatch) return true;
  return judge(checkerPrompts.typeJudge, { referenceType: rules.referenceType, text });
}

// Does the student describe the same returned value as the reference? ("its position" does not)
export async function checkOutputMeaning(problemId, problem, text) {
  const reference = JSON.parse(
    readFileSync(
      new URL(`../../shared/datasets/references/${problemId}.json`, import.meta.url),
      "utf8",
    ),
  );
  return judge(checkerPrompts.meaningJudge, {
    problem,
    reference: reference.P.output.answer,
    text,
  });
}