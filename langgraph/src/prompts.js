export function problemPrompt(state) {
  const previousFeedback = state.problemGuardrailFeedback
    ? `Previous attempt was rejected: ${state.problemGuardrailFeedback}
Try again and follow this feedback.`
    : "";
  return `
You are performing the P step of the PCDIT framework.

Your goal is to understand exactly what the programming problem asks.

Problem:
${state.problem}

Identify:
- INPUT
- OUTPUT
- TYPES
- CONSTRAINTS
- GOAL

Do not design the algorithm.
Do not write code.

${previousFeedback}
`;
}

export function casesPrompt(state) {
  return `
You are performing the C step of the PCDIT framework.

Problem definition:
${state.problemDefinition}

Concrete test case:
${state.testCase}

Your goal is to solve this specific case manually.

Explain step by step how a human would transform the input into the expected output.

Do not generalize into an algorithm.
Do not write code.
`;
}

export function designPrompt(state) {
  return `
You are performing the D step of the PCDIT framework.

Problem definition:
${state.problemDefinition}

Concrete case reasoning:
${state.cases}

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
${state.problemDefinition}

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
${state.problemDefinition}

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