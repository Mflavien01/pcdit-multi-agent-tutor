import test from "node:test";
import assert from "node:assert/strict";

import { testsSummary } from "../src/testsSummary.js";

const pass = (name, kind) => ({ name, kind, status: "pass", detail: "" });

test("lists the kinds of checks when everything passes", () => {
  const results = [
    pass("your own example", "example"),
    pass("largest in the middle", "test"),
    pass("largest at the end", "test"),
    pass("all negative", "edge"),
    pass("single element", "edge"),
  ];
  assert.equal(
    testsSummary(results),
    "Your code passed all 5 checks: your own example, 2 instructor tests and 2 special cases (all negative, single element).",
  );
});

test("names the failing checks without any expected value", () => {
  const results = [
    pass("your own example", "example"),
    { name: "all negative", kind: "edge", status: "fail", detail: "expected -1, got 0" },
  ];
  const text = testsSummary(results);
  assert.equal(text, "Your code passed 1 of 2 checks. Still failing: all negative.");
  assert.doesNotMatch(text, /-1|got/);
});

test("says nothing when no check ran", () => {
  assert.equal(testsSummary([]), null);
  assert.equal(testsSummary(undefined), null);
});
