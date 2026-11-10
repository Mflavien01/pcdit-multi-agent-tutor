// Checker side of the tutor: compares the student's stage data with the reference.
// The tutor never imports this file and never receives a reference value.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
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
