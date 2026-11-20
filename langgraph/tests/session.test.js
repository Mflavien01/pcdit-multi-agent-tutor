import test from "node:test";
import assert from "node:assert/strict";

import { createSession } from "../src/session.js";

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

test("send() before start() is refused", async () => {
  const session = createSession({ problemId: "largest-number" });

  await assert.rejects(() => session.send("hello"), /call start\(\) before send\(\)/);
});
