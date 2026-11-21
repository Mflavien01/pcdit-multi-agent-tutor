import * as assert from "assert";
import {
  parseCaseSummary,
  parseDesignSummary,
  parseProblemSummary,
} from "../panel/summaryParsers";



suite("summary parsers", () => {
  suite("P summary", () => {
    test("reads the three I, O, P lines", () => {
      const summary =
        "I: The function takes in a list of integers that is never empty.\n" +
        "O: It gives back the biggest number of the list, the value not its position.\n" +
        "P: It finds the biggest number without using max() or sorted().";
      const parsed=parseProblemSummary(summary);
      assert.notStrictEqual(parsed, null);
      if (parsed===null) {
        return;
      }
      assert.strictEqual(parsed.input, "The function takes in a list of integers that is never empty.");
      assert.strictEqual(
        parsed.output,
        "It gives back the biggest number of the list, the value not its position."
      );
      assert.strictEqual(parsed.process, "It finds the biggest number without using max() or sorted().");
    });

    
    test("returns null when a line is missing", () => {
      const summary="I: only the input line\nO: and the output line";
      assert.strictEqual(parseProblemSummary(summary), null);
    });

    test("returns null when the prefixes are wrong", () => {
      const summary="Input: a\nOutput: b\nProcess: c";
      assert.strictEqual(parseProblemSummary(summary), null);
    });
  });



  suite("C summary", () => {
    test("reads the example and the human steps", () => {
      const summary =
        "Example: [3, 7, 2] -> 7\n" +
        "I look at 3, it is the biggest so far\n" +
        "7 is bigger than 3, so 7 is the biggest so far\n" +
        "2 is smaller than 7, so I keep 7\n" +
        "No more numbers, the answer is 7";
      const parsed=parseCaseSummary(summary);
      assert.notStrictEqual(parsed, null);
      if (parsed===null) {
        return;
      }
      assert.strictEqual(parsed.inputText, "[3, 7, 2]");
      assert.strictEqual(parsed.outputText, "7");
      assert.strictEqual(parsed.steps.length, 4);
      assert.strictEqual(parsed.steps[0], "I look at 3, it is the biggest so far");
      assert.strictEqual(parsed.steps[1], "7 is bigger than 3, so 7 is the biggest so far");
      assert.strictEqual(parsed.steps[2], "2 is smaller than 7, so I keep 7");
      assert.strictEqual(parsed.steps[3], "No more numbers, the answer is 7");
    });

    test("returns null when the first line is not an Example", () => {
      const summary="[3, 7, 2] -> 7\nsome step";
      assert.strictEqual(parseCaseSummary(summary), null);
    });

    test("returns null when the arrow is missing", () => {
      const summary="Example: [3, 7, 2] gives 7";
      assert.strictEqual(parseCaseSummary(summary), null);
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


    test("returns null when a line has no step number", () => {
      const summary="1. Set biggest to the first number\nthen return it";
      assert.strictEqual(parseDesignSummary(summary), null);
    });
  });
});
