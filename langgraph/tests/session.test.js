import test from "node:test";
import assert from "node:assert/strict";

import { createSession } from "../src/session.js";
import { extractCode, reviewOf } from "../src/graph.js";
import { checkerPrompts } from "../src/checker.js";

// These tests stay offline: they never call start(), so no LLM call is made.

test("a session carries the problem it was created for", () => {
  const session = createSession({
    problemId: "largest-number",
    checkMode: "stage",
  });

  assert.equal(session.problemId, "largest-number");
  assert.equal(session.checkMode, "stage");
  assert.match(session.problem, /\S/);
  assert.match(session.testCase, /->/); // the instructor's first test case, for the T stage
  assert.equal(session.stage, null); // nothing has been asked yet
  assert.equal(session.done, false);
});

test("the check mode comes from the shared policy when the caller gives none", () => {
  assert.equal(createSession({ problemId: "largest-number" }).checkMode, "stage");
});

test("rejects a check mode that is not in the shared policy", () => {
  assert.throws(
    () => createSession({ problemId: "largest-number", checkMode: "always" }),
    /checkMode must be one of/,
  );
});

test("the I and T mode comes from the shared policy, and only two values exist", () => {
  assert.equal(createSession({ problemId: "largest-number" }).itMode, "guided");
  assert.equal(
    createSession({ problemId: "largest-number", itMode: "generated" }).itMode,
    "generated",
  );
  assert.throws(
    () => createSession({ problemId: "largest-number", itMode: "written" }),
    /itMode must be one of/,
  );
});

test("the student's code is read from their own message", () => {
  const code = "def largest(numbers):\n    return numbers[0]";
  // a fenced block, with text around it
  assert.equal(extractCode(`here it is:\n\`\`\`python\n${code}\n\`\`\`\nis that right?`), code);
  // a message that is only code
  assert.equal(extractCode(code), code);
  // a question is not code
  assert.equal(extractCode("should the loop start at the second item?"), "");
});

test("send() before start() is refused", async () => {
  const session = createSession({ problemId: "largest-number" });

  await assert.rejects(() => session.send("hello"), /call start\(\) before send\(\)/);
});

test("a review lists what the checker still finds open, with fixed texts", () => {
  // the review after I and T: one line per issue kind, from shared/prompts/checker-prompts.json
  const review = reviewOf([[{ kind: "i-syntax" }], [{ kind: "t-edge-case-failed" }]]);

  assert.deepEqual(review.openIssues, ["i-syntax", "t-edge-case-failed"]);
  assert.match(review.message, /^Before we go on/); // the review between two stages
  assert.match(review.message, /line Python could not read/);
  assert.match(review.message, /unusual input/);
  // the same kind found in two stages is listed once
  assert.deepEqual(
    reviewOf([[{ kind: "t-run-error" }], [{ kind: "t-run-error" }]]).openIssues,
    ["t-run-error"],
  );
  // the review after the last stage closes the session instead of introducing the next one
  assert.match(
    reviewOf([[{ kind: "t-run-error" }], []], checkerPrompts.reviewFinalIntro).message,
    /^That is the end\./,
  );
  // nothing open: nothing is shown to the student
  assert.equal(reviewOf([[], []]).message, "");
});
