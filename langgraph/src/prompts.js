import { readFileSync } from "node:fs";

const lib = JSON.parse(
  readFileSync(
    new URL("../../shared/prompts/pcdit-prompts.json", import.meta.url),
    "utf8",
  ),
);

// Checker side of the prompt, shared with CrewAI (shared/prompts/checker-prompts.json, docs/check-mode.md).
// In "stage" mode: one neutral note per open issue, never a reference value ("note" only holds the
// student's own words). In "end" mode: no note, and the tutor must not correct the content on its own.
const checker = JSON.parse(
  readFileSync(
    new URL("../../shared/prompts/checker-prompts.json", import.meta.url),
    "utf8",
  ),
);

function checkerSection(state, issues) {
  if (state.checkMode === "end") return `\n  ${checker.endModeRule}`;
  if (!issues?.length) return "";
  const notes = issues.map((i) => checker.tutorNotes[i.kind].replaceAll("<<note>>", i.note ?? ""));
  return `\n${checker.tutorNotesHeader}\n  - ${notes.join("\n  - ")}\n`;
}


// The problem file (language, signature, rules): read by I and T, never shown to the tutor of P, C or D
function problemFile(problemId) {
  return JSON.parse(
    readFileSync(
      new URL(`../../shared/datasets/problems/${problemId}.json`, import.meta.url),
      "utf8",
    ),
  );
}

// The question asked with a summary the student has to accept before leaving a stage.
// Fixed text, no LLM call, so the summary itself stays the only content of the turn.
export const confirmQuestion = {
  P: "Here is what I understood. Is this right? Answer yes, or say what is wrong.",
};

// End of P: the student checks this text before C. Plain sentences, no JSON, no LLM call.
// The lines and their I / O / P labels come from the shared library (steps.P.summary),
// so both prototypes show the student the same summary.
const pSummaryLines = lib.steps.P.summary.lines;

const fill = (template, values) =>
  template.replace(/<<(\w+)>>/g, (_, key) => values[key] ?? "");

export function pSummaryText(p) {
  const lines = [
    fill(pSummaryLines.input, {
      answer: p.input?.answer ?? "",
      type: p.input?.type ?? "",
    }),
    fill(pSummaryLines.output, {
      answer: p.output?.answer ?? "",
      type: p.output?.type ?? "",
    }),
    fill(pSummaryLines.process, { answer: p.problem ?? "" }),
  ];
  if (p.constraints?.length)
    lines.push(fill(pSummaryLines.constraints, { answer: p.constraints.join("; ") }));
  return lines.join("\n");
}

export function pTutorPrompt(state) {
  const step = lib.steps.P;
  const dialogue = (state.history ?? [])
    .map((t) => `${t.role.toUpperCase()}: ${t.text}`)
    .join("\n");
  const retry = state.problemGuardrailFeedback
    ? `\nYour previous reply was rejected: ${state.problemGuardrailFeedback}\n`
    : "";
  return `${lib.commonRules.join("\n")}

  Stage: ${step.name}. Objective: ${step.objective}
  Instructions:
  - ${step.instructions.join("\n- ")}
  - Never judge an answer: no "correct", "wrong", "right", "spot-on", "great" or "you got it". Repeat what the student said in neutral words, then ask your next question.
  Forbidden:
  - ${step.forbiddenBehaviors.join("\n- ")}

  The student may leave P only when they have given: the input, its type, the expected output, its type, and a short summary of the problem in their own words. Approximate answers are fine; missing ones are not.

  Problem statement: ${state.problem}

  Conversation so far:
  ${dialogue || "(none yet: start the stage with your first question)"}
  ${retry}${checkerSection(state, state.pIssues)}
  Reply with JSON only, no text around it:
  {"verdict": "hint" | "next",
  "message": "your next message to the student",
  "p": {"input": {"answer": "", "type": ""}, "output": {"answer": "", "type": ""}, "problem": "", "constraints": []}}
  Rules for "p":
  - Fill it only with what the student actually said. Leave "" for anything they have not said yet.
  - Always return the full "p", updated with the student's latest words. When the student corrects or adds something, change the matching field.
  - "constraints" lists conditions the student mentions about the input or the output (for example "never empty", "can contain negative numbers"). Do not add a condition that is already listed in other words.
  - "type" holds the student's words for the kind of value (for example "a list of integers", "an integer"). When the student answers about the input or the output, update that side only: never copy the output type into the input, or the reverse.
  When the student corrects your summary, do not ask a new question: update "p" and, if nothing is missing, answer with verdict "next" so they can confirm again.`;
}

export function cTutorPrompt(state) {
  const step = lib.steps.C;
  const dialogue = (state.cHistory ?? [])
    .map((t) => `${t.role.toUpperCase()}: ${t.text}`)
    .join("\n");
  const retry = state.problemGuardrailFeedback
    ? `\nYour previous reply was rejected: ${state.problemGuardrailFeedback}\n`
    : "";
  return `${lib.commonRules.join("\n")}

  Stage: ${step.name}. This version of the stage works on ONE concrete case only.
  Instructions:
  - Ask the student to choose one small example input, then to give the expected output, then to explain the steps they would do by hand.
  - Ask about one thing at a time.
    - Never judge an answer: no "correct", "wrong", "right", "spot-on", "great" or "you got it". When they give an expected output, say you will check it together with their steps.
  - Keep "expectedOutput" exactly as the student announced it. If their steps lead to another value, do not change it yourself: ask which one is the expected output, and change it only when the student says so.
  - A plausible attempt is enough to move on, even if a step is not perfect: later stages will reveal mistakes.
  When to give a hint:
  - ${step.whenToHint.join("\n- ")}
  Forbidden:
  - ${step.forbiddenBehaviors.join("\n- ")}

  Problem statement: ${state.problem}
  The student's problem definition (from P): ${JSON.stringify(state.pData)}

  Conversation so far:
  ${dialogue || "(none yet: start the stage with your first question)"}
  ${retry}${checkerSection(state, state.cIssues)}
  Reply with JSON only, no text around it:
  {"verdict": "hint" | "next",
  "message": "your next message to the student",
  "c": {"example": {"input": "", "expectedOutput": ""}, "steps": []}}
  Rules for "c":
  - Fill it only with what the student actually said. Leave "" or [] for anything they have not said yet.
  - "steps" lists the student's manual steps in order, one short sentence each, in their words.
  - Always return the full "c", updated with the student's latest words.`;
}

// Provisional D prompt, built like P and C from the shared library, until the shared D prompt is ready.
export function dTutorPrompt(state) {
  const step = lib.steps.D;
  const dialogue = (state.dHistory ?? [])
    .map((t) => `${t.role.toUpperCase()}: ${t.text}`)
    .join("\n");
  const retry = state.problemGuardrailFeedback
    ? `\nYour previous reply was rejected: ${state.problemGuardrailFeedback}\n`
    : "";

  return `${lib.commonRules.join("\n")}

  Stage: ${step.name}. Objective: ${step.objective}
  Instructions:
  - ${step.instructions.join("\n- ")}
  - Ask about one thing at a time.
  - Never judge an answer: no "correct", "wrong", "right", "spot-on", "great" or "you got it". Repeat what the student said in neutral words, then ask your next question.
  - Do not generalise for the student. When they answer with the values of their example, do not rephrase it in general words yourself: ask them to say the repeated action without the numbers of their example.
  Forbidden:
  - ${step.forbiddenBehaviors.join("\n- ")}

  The student may leave D only when they have given: the action that repeats in their manual steps from C, a general algorithm, and a trace of that algorithm on one example with its result.

  Problem statement: ${state.problem}
  The student's problem definition (from P): ${JSON.stringify(state.pData)}
  The student's concrete case and manual steps (from C): ${JSON.stringify(state.cData)}

  Conversation so far:
  ${dialogue || "(none yet: start the stage with your first question)"}
  ${retry}${checkerSection(state, state.dIssues)}
  Reply with JSON only, no text around it:
  {"verdict": "hint" | "next",
  "message": "your next message to the student",
  "d": {"pattern": "", "steps": [{"text": "", "substeps": []}], "trace": {"input": "", "result": ""}}}
  Rules for "d":
  - Fill it only with what the student actually said. Leave "" or [] for anything they have not said yet.
  - "pattern" is the action the student says repeats in their manual steps, in their own words, even when they still contain the values of their example.
  - "steps" is the general algorithm, in order. A step repeated for every element holds the repeated actions in "substeps". Each substep is a plain sentence (a string), never an object.
  - "trace" is the student following their own algorithm on one example: the example in "input", the result they reach in "result". The trace never changes "steps".
  - Always return the full "d", updated with the student's latest words.`;
}

export function implementationPrompt(state) {
  const file = problemFile(state.problemId);
  return `
  You are performing the I step of the PCDIT framework.

  Problem: ${state.problem}

  Problem definition (the student's words, step P):
  ${JSON.stringify(state.pData, null, 2)}

  Algorithm design (the student's steps, step D):
  ${JSON.stringify(state.dData, null, 2)}

  Your goal is to translate the student's algorithm into ${file.language} code.

  Requirements:
  - Start with exactly this line: ${file.signature}
  - Follow the student's steps in order. Put each step as a short comment above its code.
  - Translate faithfully. Do not add a step the student did not write and do not fix their algorithm, even if you see a mistake: the T step must be able to show it.
  - Rules of the problem: ${file.constraints.join(" ")}
  - Return only the code, in one ${file.language} code block, with no text before or after.
  - Do not perform testing yet.
  `;
}

export function testingPrompt(state) {
  const file = problemFile(state.problemId);
  const example = state.cData?.example ?? {};
  const tests = [];
  if (example.input?.trim())
    tests.push(
      `Test ${tests.length + 1}, the student's own example from step C: input ${example.input}, expected output ${example.expectedOutput ?? ""}`,
    );
  tests.push(
    `Test ${tests.length + 1}, a test case from the instructor: ${state.testCase}`,
  );
  return `
  You are performing the T step of the PCDIT framework.

  Problem: ${state.problem}

  ${file.language} implementation:
  ${state.implementation}

  ${tests.join("\n  ")}

  For each test:
  1. Write the call with its input.
  2. Trace the code line by line on this input and give the value it returns.
  3. Compare it with the expected output.
  4. State PASS or FAIL.

  Do not modify the implementation.
  `;
}
