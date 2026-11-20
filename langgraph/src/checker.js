// Checker side of the tutor: compares the student's stage data with the reference.
// The tutor never imports this file and never receives a reference value.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { callLLM } from "./llm.js";

const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

// Same Python checker as CrewAI: shared/checker/reference.py
async function runReference(problemId, input, output) {
  const { stdout } = await execFileAsync(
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
    const reply = await callLLM(fill(checkerPrompts.rewriteExample, { input }));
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

// The judge's JSON reply, or null when it cannot be read
async function judgeReply(template, values) {
  const reply = await callLLM(fill(template, values));
  try {
    return JSON.parse(reply.replace(/^\s*```(json)?\s*|\s*```\s*$/g, ""));
  } catch {
    return null;
  }
}

// true / false, or null when the LLM reply cannot be read (then the field is not blocked)
async function judge(template, values) {
  const reply = await judgeReply(template, values);
  return reply === null ? null : reply.match === true;
}

// Hybrid type check: trust the rules when they accept, ask the LLM only when they reject.
export async function checkType(problemId, field, text) {
  const { stdout } = await execFileAsync(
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


// ---------- D: design ----------

// Rules without LLM (shared/checker/design.py): d-not-general, plus the pseudocode of the
// student's steps, the text shown to the student and given to the design judge.
export async function checkDesignRules(problemId, d, cInput) {
  const { stdout } = await execFileAsync(
    process.env.PYTHON ?? "python3",
    ["-m", "shared.checker.design", problemId, `--d=${JSON.stringify(d)}`, `--c-input=${cInput}`],
    { cwd: repoRoot, timeout: 10_000 },
  );
  return JSON.parse(stdout);
}

// ---------- I and T: the student's own code ----------

// The code goes through a file: it can hold quotes, newlines and anything else.
// static: can Python read it, is the function there (nothing is executed).
// run: the same, then the code runs in its own process with a timeout, on the student's
// example, the instructor's tests and the special cases (shared/checker/student_code.py).
// Only issue kinds come back to the tutor; the results are for the run file.
export async function checkStudentCode(problemId, code, { run = false, cInput = "" } = {}) {
  const file = path.join(
    await mkdtemp(path.join(tmpdir(), "pcdit-")),
    "student_code.py",
  );
  await writeFile(file, code, "utf8");
  try {
    const { stdout } = await execFileAsync(
      process.env.PYTHON ?? "python3",
      [
        "-m",
        "shared.checker.student_code",
        problemId,
        `--code-file=${file}`,
        ...(run ? ["--run", `--c-input=${cInput}`] : []),
      ],
      { cwd: repoRoot, timeout: 30_000 },
    );
    return JSON.parse(stdout);
  } finally {
    await rm(path.dirname(file), { recursive: true, force: true });
  }
}

// Would the student's algorithm solve the problem? Compared with the instructor's explanation and
// the edge cases of the problem file, never with the code. Logged only until this judge is measured.
export async function judgeDesign(problemId, problem, pseudocode) {
  const problemFile = JSON.parse(
    readFileSync(
      new URL(`../../shared/datasets/problems/${problemId}.json`, import.meta.url),
      "utf8",
    ),
  );
  const reply = await judgeReply(checkerPrompts.designJudge, {
    problem,
    reference: problemFile.referenceSolution.explanation,
    edgeCases: problemFile.edgeCases.map((e) => `- ${e}`).join("\n"),
    steps: pseudocode,
  });
  // the reason is only logged: it helps to understand and measure the judge, never shown to the student
  if (reply === null) return { ok: null, reason: "" };
  return {
    ok: reply.match === true,
    reason: typeof reply.reason === "string" ? reply.reason : "",
  };
}