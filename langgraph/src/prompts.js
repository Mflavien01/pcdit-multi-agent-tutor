import { readFileSync } from "node:fs";

const lib = JSON.parse(
  readFileSync(
    new URL("../../shared/prompts/pcdit-prompts.json", import.meta.url),
    "utf8",
  ),
);

// "end" check mode: the student may carry mistakes to the end (docs/check-mode.md).
// The checker notes are not shown, and the tutor must not correct the content on its own either.
const END_MODE_RULE = `
  Check mode "end": do not judge or correct the content of the student's answers, and do not point out contradictions with the problem statement or with earlier stages. Only ask for what is still missing. The student's mistakes are reviewed after the last stage.`;

// What the tutor may hear from the checker in P (same rules as C_CHECKER_NOTES below).
const P_CHECKER_NOTES = {
  "input-type": () =>
    "The type the student gave for the input does not fit the problem. Do not name a type and do not say it is wrong. Ask them to look again at what kind of value the function receives, and what its elements are.",
  "output-type": () =>
    "The type the student gave for the output does not fit the problem. Do not name a type and do not say it is wrong. Ask them to look again at what kind of value the function gives back, including any special case in the statement.",
  "output-meaning": () =>
    "What the student says the function returns does not fit the problem statement. Do not say it is wrong and do not give the answer. Ask them to re-read the statement and say in their own words exactly what the function returns.",
};


export function pTutorPrompt(state) {
  const step = lib.steps.P;
  const dialogue = (state.history ?? [])
    .map((t) => `${t.role.toUpperCase()}: ${t.text}`)
    .join("\n");
  const retry = state.problemGuardrailFeedback
    ? `\nYour previous reply was rejected: ${state.problemGuardrailFeedback}\n`
    : "";
  const issues = state.checkMode === "end" ? [] : (state.pIssues ?? []);
  const notes = issues.length
    ? `\nChecker notes, for you only (follow them, never quote them, do not move on with "next"):\n  - ${issues
        .map((i) => P_CHECKER_NOTES[i.kind](i))
        .join("\n  - ")}\n`
    : "";
  const endMode = state.checkMode === "end" ? END_MODE_RULE : "";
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
  ${retry}${notes}${endMode}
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

// What the tutor may hear from the checker: an issue kind and a neutral instruction, never a value
// from the reference (docs/check-mode.md). "note" only holds the student's own words.
const C_CHECKER_NOTES = {
  "expected-output-mismatch": () =>
    "The expected output the student announced does not fit their example. Do not say it is wrong and do not give any value. Say you will check it together, and ask them to apply their steps to their example one element at a time and compare the result with the output they announced.",
  "working-mismatch": (issue) =>
    `The student changed the expected output (${issue.note}). Point out neutrally that their own steps made them change it, and ask them to explain in one sentence why the new value is the expected output.`,
  "example-unreadable": () =>
    "The example input could not be read as a value. Ask the student to write it the way it would be given to the function, for example a list in square brackets.",
};

export function cTutorPrompt(state) {
  const step = lib.steps.C;
  const dialogue = (state.cHistory ?? [])
    .map((t) => `${t.role.toUpperCase()}: ${t.text}`)
    .join("\n");
  const retry = state.problemGuardrailFeedback
    ? `\nYour previous reply was rejected: ${state.problemGuardrailFeedback}\n`
    : "";
  const issues = state.checkMode === "end" ? [] : (state.cIssues ?? []);
  const notes = issues.length
    ? `\nChecker notes, for you only (follow them, never quote them, do not move on with "next"):\n  - ${issues
        .map((i) => C_CHECKER_NOTES[i.kind](i))
        .join("\n  - ")}\n`
    : "";
  const endMode = state.checkMode === "end" ? END_MODE_RULE : "";
  return `${lib.commonRules.join("\n")}

  Stage: ${step.name}. This version of the stage works on ONE concrete case only.
  Instructions:
  - Ask the student to choose one small example input, then to give the expected output, then to explain the steps they would do by hand.
  - Ask about one thing at a time.
  - Never judge an answer: no "correct", "wrong", "right" or "you got it". When they give an expected output, say you will check it together with their steps.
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
  ${retry}${notes}${endMode}
  Reply with JSON only, no text around it:
  {"verdict": "hint" | "next",
  "message": "your next message to the student",
  "c": {"example": {"input": "", "expectedOutput": ""}, "steps": []}}
  Rules for "c":
  - Fill it only with what the student actually said. Leave "" or [] for anything they have not said yet.
  - "steps" lists the student's manual steps in order, one short sentence each, in their words.
  - Always return the full "c", updated with the student's latest words.`;
}

export function designPrompt(state) {
  return `
  You are performing the D step of the PCDIT framework.

  Problem definition:
  ${JSON.stringify(state.pData, null, 2)}

  Concrete case reasoning:
  ${JSON.stringify(state.cData, null, 2)}

  Your goal is to generalize the reasoning from the concrete case into a reusable algorithm.

  Provide:
  - clear algorithmic steps
  - pseudocode if useful

  Do not write JavaScript code yet.
  `;
}

export function implementationPrompt(state) {
  return `
  You are performing the I step of the PCDIT framework.

  Problem definition:
  ${JSON.stringify(state.pData, null, 2)}

  Algorithm design:
  ${state.design}

  Your goal is to translate the algorithm design into JavaScript code.

  Requirements:
  - Follow the algorithm design closely.
  - Write simple and readable JavaScript.
  - Do not change the algorithm unnecessarily.
  - Return the complete JavaScript implementation.
  - Do not perform testing yet.
  `;
}

export function testingPrompt(state) {
  return `
  You are performing the T step of the PCDIT framework.

  Problem definition:
  ${JSON.stringify(state.pData, null, 2)}

  JavaScript implementation:
  ${state.implementation}

  Test case:
  ${state.testCase}

  Your goal is to test the implementation using the provided concrete test case.

  For the test case:
  1. Identify the input.
  2. Identify the expected output.
  3. Trace what the implementation would produce.
  4. Compare the actual result with the expected result.
  5. State PASS or FAIL.

  Do not modify the implementation.
  `;
}
