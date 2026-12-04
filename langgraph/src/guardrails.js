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

// In I and T the student writes every character of their program, so the tutor must not
// even write one line inline. Python syntax inside backticks: an index, an assignment or
// a call. Quoting is still allowed, because a quote teaches nothing new: a fragment that
// appears in the student's own code, or in the problem statement, passes.
const pythonSyntax = /\w\s*\[|[^=!<>]=[^=]|\w\s*\(/;

export function noCodeFragmentGuardrail(output, { code = "", problem = "" } = {}) {
  const plain = noCodeGuardrail(output);
  if (!plain.passed) return plain;
  const known = `${code}\n${problem}`;
  for (const [, fragment] of output.matchAll(/`([^`\n]+)`/g)) {
    const text = fragment.trim();
    if (!pythonSyntax.test(text)) continue;
    if (known.includes(text)) continue; // the student's own line, or the problem's own words
    return {
      passed: false,
      feedback:
        "Do not write Python, not even a fragment between backticks: the student writes every character of their program. Describe what the line has to do in words, or quote a line the student has already written.",
    };
  }
  return { passed: true, output };
}
