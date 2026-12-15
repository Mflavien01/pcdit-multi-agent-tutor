import test from "node:test";
import assert from "node:assert/strict";

import { noCodeGuardrail, noCodeFragmentGuardrail } from "../src/guardrails.js";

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

// I and T: no Python syntax between backticks, unless the student or the problem wrote it first
const studentCode = "def largest(numbers):\n    biggest = 0\n    return biggest";

test("rejects a new Python fragment between backticks", () => {
  const result = noCodeFragmentGuardrail(
    "Try `biggest = numbers[0]` on the first line.",
    { code: studentCode },
  );

  assert.equal(result.passed, false);
  assert.match(result.feedback, /not even a fragment/);
});

test("accepts a quote of a line the student has already written", () => {
  const result = noCodeFragmentGuardrail(
    "Look at your line `biggest = 0`: what does it say?",
    { code: studentCode },
  );

  assert.equal(result.passed, true);
});

test("accepts a call that the problem statement writes itself", () => {
  const result = noCodeFragmentGuardrail(
    "The problem asks for `largest(numbers)`.",
    { problem: "Write a function largest(numbers) that returns the largest number." },
  );

  assert.equal(result.passed, true);
});

test("accepts a plain name between backticks", () => {
  const result = noCodeFragmentGuardrail("What does `biggest` hold at the start?", {
    code: studentCode,
  });

  assert.equal(result.passed, true);
});

// known limit: only the text between backticks is screened, so Python written as plain prose passes
test("does not screen Python written as prose", () => {
  const result = noCodeFragmentGuardrail("Add print(n) after the loop.", {
    code: studentCode,
  });

  assert.equal(result.passed, true);
});
