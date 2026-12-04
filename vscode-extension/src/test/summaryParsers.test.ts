import * as assert from "assert";
import { parseDesignSummary, parseProblemSummary } from "../panel/summaryParsers";




suite("summary parsers", () => {
  suite("P summary", () => {
    test("reads the four labelled lines", () => {
      const summary =
        "- The function takes in (I): a list of numbers (type: list of integers)\n" +
        "- It returns (O): the biggest number (type: integer)\n" +
        "- Process (P): (not given yet)\n" +
        "- Constraints: the list is never empty";
      const parsed=parseProblemSummary(summary);
      assert.notStrictEqual(parsed, null);
      if (parsed===null) {
        return;
      }
      assert.strictEqual(parsed.input, "a list of numbers (type: list of integers)");
      assert.strictEqual(parsed.output, "the biggest number (type: integer)");
      assert.strictEqual(parsed.process, "(not given yet)");
      assert.strictEqual(parsed.constraints, "the list is never empty");
    });



    test("returns null when a line is missing", () => {
      const summary="- The function takes in (I): a\n- It returns (O): b\n- Process (P): c";
      assert.strictEqual(parseProblemSummary(summary), null);
    });



    test("returns null when the labels are wrong", () => {
      const summary="Input: a\nOutput: b\nProcess: c\nConstraints: d";
      assert.strictEqual(parseProblemSummary(summary), null);
    });
  });



  suite("D summary", () => {
    test("reads the steps with number, depth, keyword and rest", () => {
      const summary =
        "1. Set biggest to the first number\n" +
        "2. For every other number in the list\n" +
        "2.1 If number > biggest\n" +
        "2.1.1 Set biggest to number\n" +
        "3. Return biggest";
      const parsed=parseDesignSummary(summary);
      assert.notStrictEqual(parsed, null);
      if (parsed===null) {
        return;
      }
      assert.strictEqual(parsed.length, 5);

      assert.strictEqual(parsed[0].number, "1.");
      assert.strictEqual(parsed[0].depth, 0);
      assert.strictEqual(parsed[0].keyword, "Set");
      assert.strictEqual(parsed[0].rest, "biggest to the first number");

      assert.strictEqual(parsed[1].number, "2.");
      assert.strictEqual(parsed[1].depth, 0);
      assert.strictEqual(parsed[1].keyword, "For");
      assert.strictEqual(parsed[1].rest, "every other number in the list");

      assert.strictEqual(parsed[2].number, "2.1");
      assert.strictEqual(parsed[2].depth, 1);
      assert.strictEqual(parsed[2].keyword, "If");
      assert.strictEqual(parsed[2].rest, "number > biggest");

      assert.strictEqual(parsed[3].number, "2.1.1");
      assert.strictEqual(parsed[3].depth, 2);
      assert.strictEqual(parsed[3].keyword, "Set");
      assert.strictEqual(parsed[3].rest, "biggest to number");

      assert.strictEqual(parsed[4].number, "3.");
      assert.strictEqual(parsed[4].depth, 0);
      assert.strictEqual(parsed[4].keyword, "Return");
      assert.strictEqual(parsed[4].rest, "biggest");
    });




    test("reads the steps indented by the tutor", () => {
      const summary =
        "1. Set largest to the first item\n" +
        "2. For every item from the second to the end\n" +
        "   2.1 If item is bigger than largest\n" +
        "       2.1.1 Set largest to item";
      const parsed=parseDesignSummary(summary);
      assert.notStrictEqual(parsed, null);
      if (parsed===null) {
        return;
      }
      assert.strictEqual(parsed.length, 4);
      assert.strictEqual(parsed[2].number, "2.1");
      assert.strictEqual(parsed[2].depth, 1);
      assert.strictEqual(parsed[3].depth, 2);
      assert.strictEqual(parsed[3].rest, "largest to item");
    });


    test("keeps a note with the step above it", () => {
      const summary="1. Set largest to the first item\n(note: the list is never empty)\n2. Return largest";
      const parsed=parseDesignSummary(summary);
      assert.notStrictEqual(parsed, null);
      if (parsed===null) {
        return;
      }
      assert.strictEqual(parsed.length, 2);
      assert.deepStrictEqual(parsed[0].notes, ["the list is never empty"]);
      assert.deepStrictEqual(parsed[1].notes, []);
    });


    test("returns null when there is no step yet", () => {
      assert.strictEqual(parseDesignSummary("(no step yet)"), null);
    });



    test("returns null when a line has no step number", () => {
      const summary="1. Set biggest to the first number\nthen return it";
      assert.strictEqual(parseDesignSummary(summary), null);
    });
  });
});
