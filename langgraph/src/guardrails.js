export function noCodeGuardrail(output) {
  const codePattern = /```|\bdef\s+\w+\s*\(/;
  if (typeof output !== "string") {
    return {
      passed: false,
      feedback: "Guardrail expected a string output.",
    };
  }
  if (codePattern.test(output)) {
    return {
      passed: false,
      feedback:
        "Do not write Python code. Ask a question or give a hint instead.",
    };
  }
  return { passed: true, output };
}
