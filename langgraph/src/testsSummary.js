// The last line of T: how the code did on the checks the checker ran, as one sentence.
// Only the names of the checks are given, never an expected value, so it leaks nothing.

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function testsSummary(results) {
  if (!Array.isArray(results) || results.length === 0) return null;
  const failed = results.filter((r) => r.status !== "pass");
  if (failed.length > 0) {
    const passed = results.length - failed.length;
    const names = failed.map((r) => r.name).join(", ");
    return `Your code passed ${passed} of ${results.length} checks. Still failing: ${names}.`;
  }

  const of = (kind) => results.filter((r) => r.kind === kind);
  const parts = [];
  const examples = of("example").length;
  if (examples === 1) parts.push("your own example");
  else if (examples > 1) parts.push(`${examples} of your examples`);
  const tests = of("test").length;
  if (tests > 0) parts.push(plural(tests, "instructor test"));
  const edges = of("edge");
  if (edges.length > 0)
    parts.push(
      `${plural(edges.length, "special case")} (${edges.map((r) => r.name).join(", ")})`,
    );
  if (parts.length === 0) return `Your code passed all ${results.length} checks.`;
  const list =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `Your code passed all ${results.length} checks: ${list}.`;
}
