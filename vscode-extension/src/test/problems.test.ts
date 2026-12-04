import * as assert from "assert";
import * as fs from "fs";
import * as path from "path";
import { headerSignature, listProblems, problemsFolder } from "../agent/problems";




suite("problems", () => {
  suite("header signature", () => {
    test("turns a def line and a language into what the panel header shows", () => {
      assert.strictEqual(
        headerSignature("def largest(numbers):", "Python"),
        "largest(numbers) · Python"
      );
    });

    test("accepts a call already written without def", () => {
      assert.strictEqual(headerSignature("largest(numbers)", "Python"), "largest(numbers) · Python");
    });

    test("leaves out the separator when there is no language", () => {
      assert.strictEqual(headerSignature("def largest(numbers):", ""), "largest(numbers)");
    });
  });


  suite("the list of problems", () => {
    const folder=problemsFolder();
    const problems=listProblems(folder);

    test("finds the problems of the shared folder", () => {
      assert.ok(problems.length > 0, "no problem was found in " + folder);
    });

    //the checker reads shared/datasets/references/<id>.json for the P, C, I and T checks,
    //and langgraph/src/checker.js reads it without a guard: a problem without it would end
    //the session with ENOENT in the middle of P
    test("offers exactly the problems that have a reference file", () => {
      const withReference=fs
        .readdirSync(folder)
        .filter((name) => name.endsWith(".json"))
        .filter((name) => fs.existsSync(path.join(folder, "..", "references", name)))
        .map((name) => name.slice(0, -".json".length))
        .sort();
      const offered=problems.map((problem) => problem.id).sort();
      assert.deepStrictEqual(offered, withReference);
    });

    test("every problem has what the agent and the panel need", () => {
      for (const problem of problems) {
        assert.ok(problem.id.length > 0, "a problem has no id");
        assert.ok(problem.title.length > 0, problem.id + " has no title");
        assert.ok(problem.signature.length > 0, problem.id + " has no signature");
      }
    });

    test("the id is the file name, which is what createSession takes", () => {
      const ids=problems.map((problem) => problem.id);
      assert.ok(ids.includes("largest-number"), "largest-number is missing from " + ids.join(", "));
      for (const id of ids) {
        assert.ok(id.endsWith(".json") === false, id + " still holds the extension");
      }
    });

    test("the easy problems come first", () => {
      const first=problems.findIndex((problem) => problem.difficulty !== "easy");
      const easyAfter=problems.slice(first + 1).some((problem) => problem.difficulty === "easy");
      assert.strictEqual(easyAfter, false, "an easy problem comes after a harder one");
    });
  });
});
