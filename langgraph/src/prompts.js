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

// The question asked with the summary a stage shows before the student may leave it.
// Fixed texts from the shared library, no LLM call, so both prototypes ask the same thing.
export const confirmQuestion = {
  P: lib.steps.P.summary.question,
  D: lib.steps.D.summary.question,
};

// What the D summary shows while the student has not given a step yet.
export const dPseudocodeEmpty = lib.steps.D.summary.empty;

// End of P: the student checks this text before C. Plain sentences, no JSON, no LLM call.
// The lines and their I / O / P labels come from the shared library (steps.P.summary),
// so both prototypes show the student the same summary.
const pSummary = lib.steps.P.summary;

const fill = (template, values) =>
  template.replace(/<<(\w+)>>/g, (_, key) => values[key] ?? "");

// One line of the summary: the student's answer, or "(not given yet)", and the type
// only when they have given one. The summary stays on screen during the whole stage,
// so an empty field has to say that it is still empty.
function summaryLine(template, answer, type) {
  const text = fill(template, { answer: answer?.trim() || pSummary.missing });
  return type?.trim() ? text + fill(pSummary.typeSuffix, { type: type.trim() }) : text;
}

export function pSummaryText(p) {
  return [
    summaryLine(pSummary.lines.input, p.input?.answer, p.input?.type),
    summaryLine(pSummary.lines.output, p.output?.answer, p.output?.type),
    summaryLine(pSummary.lines.process, p.problem),
    summaryLine(pSummary.lines.constraints, p.constraints?.join("; ")),
  ].join("\n");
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

// D, scribe mode: the tutor writes the student's own steps into the running pseudocode.
// Everything pedagogical comes from the shared contract (steps.D.contract, version 6).
export function dTutorPrompt(state) {
  const step = lib.steps.D;
  const contract = step.contract;
  const dialogue = (state.dHistory ?? [])
    .map((t) => `${t.role.toUpperCase()}: ${t.text}`)
    .join("\n");
  const retry = state.problemGuardrailFeedback
    ? `\nYour previous reply was rejected: ${state.problemGuardrailFeedback}\n`
    : "";

  return `${lib.commonRules.join("\n")}

  Stage: ${step.name}. ${contract.intro}
  Instructions:
  - ${contract.instructions.join("\n- ")}
  Forbidden:
  - ${step.forbiddenBehaviors.join("\n- ")}

  ${contract.exitRule}

  Problem statement: ${state.problem}
  The student's problem definition (from P): ${JSON.stringify(state.pData)}
  The student's concrete case and manual steps (from C): ${JSON.stringify(state.cData)}

  The pseudocode you have written so far:
  ${state.dPseudocode?.trim() || step.summary.empty}

  Conversation so far:
  ${dialogue || "(none yet: start the stage with your first question)"}
  ${retry}${checkerSection(state, state.dIssues)}
  Reply with JSON only, no text around it:
  {"verdict": "hint" | "next",
  "message": "your next message to the student",
  "d": ${JSON.stringify(contract.shape)}}
  Rules for "d":
  - ${contract.rules.join("\n- ")}`;
}

// The call the student has to write, as the problem statement writes it: "largest(numbers)".
// The "def ..." line is never given to the tutor: the student writes it, and the no-code
// guardrail rejects a tutor message that holds it.
function callSignature(file) {
  return file.signature.replace(/^\s*def\s+/, "").replace(/\s*:\s*$/, "");
}

// I and T, guided mode: the student writes the code, the tutor never does.
// Both prompts receive the problem file (language, signature, rules), as the generated
// mode did, and never the reference solution.
function codeStagePrompt(state, key, historyKey, extra) {
  const step = lib.steps[key];
  const contract = step.contract;
  const file = problemFile(state.problemId);
  const dialogue = (state[historyKey] ?? [])
    .map((t) => `${t.role.toUpperCase()}: ${t.text}`)
    .join("\n");
  const retry = state.problemGuardrailFeedback
    ? `\nYour previous reply was rejected: ${state.problemGuardrailFeedback}\n`
    : "";
  return `${lib.commonRules.join("\n")}

  Stage: ${step.name}. ${contract.intro}
  Instructions:
  - ${contract.instructions.join("\n- ")}
  Forbidden:
  - ${step.forbiddenBehaviors.join("\n- ")}

  ${contract.exitRule}

  Problem statement: ${state.problem}
  Language: ${file.language}. The function the student has to write: ${callSignature(file)}
  Rules of the problem: ${file.constraints.join(" ")}

  The pseudocode the student confirmed in D:
  ${state.dPseudocode?.trim() || lib.steps.D.summary.empty}
${extra}
  The code the student has written so far:
  ${state.code?.trim() || "(nothing yet)"}

  Conversation so far:
  ${dialogue || "(none yet: start the stage with your first question)"}
  ${retry}${checkerSection(state, state[`${key.toLowerCase()}Issues`])}
  Reply with JSON only, no text around it:
  {"verdict": "hint" | "next",
  "message": "your next message to the student"}
  Rules:
  - ${contract.rules.join("\n- ")}`;
}

export function iTutorPrompt(state) {
  return codeStagePrompt(state, "I", "iHistory", "");
}

export function tTutorPrompt(state) {
  const example = state.cData?.example ?? {};
  const extra = example.input?.trim()
    ? `
  The student's own example from C: input ${example.input}, and the output they announced: ${example.expectedOutput ?? ""}
`
    : "";
  return codeStagePrompt(state, "T", "tHistory", extra);
}

// Generated mode (shared/config/tutor-policy.json, itMode): the first version of the
// prototype, where the LLM writes the code and traces it alone. Kept so that the earlier
// experiments can be reproduced.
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
