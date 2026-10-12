import test from "node:test";
import assert from "node:assert/strict";

import { noCodeGuardrail } from "../src/guardrails.js";

// verify that the function return exactly what we expect for a valid input
test("accepts a tutor response without code", () => {
  const output = "What are the input and output of the problem?";

  const result = noCodeGuardrail(output);

  assert.deepEqual(result, {
    passed: true,
    output,
  });
});

// markdown fenced code blocks and Python function definitions should be rejected
test("rejects a fenced code block", () => {
  const result = noCodeGuardrail("```python\ndef largest(numbers):\n```");

  assert.equal(result.passed, false);
  assert.match(result.feedback, /Do not write Python code/);
});

test("rejects a Python function without a fenced block", () => {
  const result = noCodeGuardrail("def largest(numbers):");

  assert.equal(result.passed, false);
  assert.match(result.feedback, /Do not write Python code/);
});

test("rejects a non-string output", () => {
  const result = noCodeGuardrail(undefined);

  assert.equal(result.passed, false);
  assert.match(result.feedback, /expected a string/);
});
