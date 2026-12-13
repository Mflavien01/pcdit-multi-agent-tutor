import * as assert from "assert";
import {
  cleanDesignSummary,
  commentPrefixFor,
  designInsertPoint,
  findCommentBlock,
  findPythonFunction,
  findStudentDesign,
  formatCommentLines,
  formatDesignComments,
  stripCommentLines,
} from "../editor/commentLines";



suite("comment lines", () => {
  suite("comment prefix", () => {
    test("knows python, javascript and typescript", () => {
      assert.strictEqual(commentPrefixFor("python"), "#");
      assert.strictEqual(commentPrefixFor("javascript"), "//");
      assert.strictEqual(commentPrefixFor("typescript"), "//");
      assert.strictEqual(commentPrefixFor("markdown"), null);
    });
  });



  suite("comment block", () => {
    const lines=[
      "def largest(numbers):",
      "    # keep the first number as the biggest",
      "    # for every other number in the list",
      "    #     if it is bigger, keep it instead",
      "    # give back the biggest",
      "    return 0",
    ];

    test("finds the whole block from a line in the middle", () => {
      const block=findCommentBlock(lines, 2, "#");
      assert.notStrictEqual(block, null);
      if (block === null) {
        return;
      }
      assert.strictEqual(block.startLine, 1);
      assert.strictEqual(block.endLine, 4);
      assert.strictEqual(block.indent, "    ");
      assert.strictEqual(
        block.text,
        "keep the first number as the biggest\n" +
          "for every other number in the list\n" +
          "    if it is bigger, keep it instead\n" +
          "give back the biggest"
      );
    });

    test("gives the same block from the first and the last line", () => {
      const fromFirst=findCommentBlock(lines, 1, "#");
      const fromLast=findCommentBlock(lines, 4, "#");
      assert.deepStrictEqual(fromFirst, fromLast);
    });

    test("returns null when the cursor is not on a comment", () => {
      assert.strictEqual(findCommentBlock(lines, 0, "#"), null);
      assert.strictEqual(findCommentBlock(lines, 5, "#"), null);
    });

    test("stops at a line that is not a comment", () => {
      const twoBlocks=["# first", "x=1", "# second", "# third"];
      const block=findCommentBlock(twoBlocks, 3, "#");
      assert.notStrictEqual(block, null);
      if (block === null) {
        return;
      }
      assert.strictEqual(block.startLine, 2);
      assert.strictEqual(block.endLine, 3);
      assert.strictEqual(block.indent, "");
      assert.strictEqual(block.text, "second\nthird");
    });

    test("works with the // prefix", () => {
      const jsLines=["function largest(numbers) {", "  // keep the first one", "  // loop on the rest", "}"];
      const block=findCommentBlock(jsLines, 1, "//");
      assert.notStrictEqual(block, null);
      if (block === null) {
        return;
      }
      assert.strictEqual(block.startLine, 1);
      assert.strictEqual(block.endLine, 2);
      assert.strictEqual(block.indent, "  ");
      assert.strictEqual(block.text, "keep the first one\nloop on the rest");
    });
  });



  suite("strip comment lines", () => {
    test("removes the lines that are only a comment, at any indentation", () => {
      const lines=[
        "def largest(numbers):",
        "    # keep the first number",
        "    biggest = numbers[0]",
        "        # nested step",
        "    return biggest",
      ];
      assert.strictEqual(
        stripCommentLines(lines, "#"),
        "def largest(numbers):\n    biggest = numbers[0]\n    return biggest"
      );
    });

    test("keeps a comment at the end of a code line", () => {
      const lines=["biggest = 0  # wrong for negative numbers"];
      assert.strictEqual(stripCommentLines(lines, "#"), "biggest = 0  # wrong for negative numbers");
    });

    test("drops the blank lines at the start and the end, keeps the ones inside", () => {
      const lines=["# header", "", "x = 1", "", "y = 2", "   ", "# end"];
      assert.strictEqual(stripCommentLines(lines, "#"), "x = 1\n\ny = 2");
    });

    test("a file with only comments gives an empty text", () => {
      assert.strictEqual(stripCommentLines(["# one", "    # two"], "#"), "");
    });

    test("works with the // prefix", () => {
      assert.strictEqual(stripCommentLines(["// step", "const x = 1; // note"], "//"), "const x = 1; // note");
    });
  });



  suite("python function", () => {
    const lines=[
      "import math",
      "",
      "def largest(numbers):",
      "    biggest=numbers[0]",
      "",
      "    for number in numbers:",
      "        if number > biggest:",
      "            biggest=number",
      "    return biggest",
      "",
      "",
      "def smallest(numbers):",
      "    return min(numbers)",
      "",
      "print(largest([3, 7, 2]))",
    ];

    test("finds the function from a line of its body", () => {
      const block=findPythonFunction(lines, 7);
      assert.notStrictEqual(block, null);
      if (block === null) {
        return;
      }
      assert.strictEqual(block.startLine, 2);
      assert.strictEqual(block.endLine, 8);
      assert.strictEqual(block.text.split("\n")[0], "def largest(numbers):");
    });

    test("finds the function from its def line", () => {
      const block=findPythonFunction(lines, 11);
      assert.notStrictEqual(block, null);
      if (block === null) {
        return;
      }
      assert.strictEqual(block.startLine, 11);
      assert.strictEqual(block.endLine, 12);
      assert.strictEqual(block.text, "def smallest(numbers):\n    return min(numbers)");
    });

    test("keeps blank lines inside the body", () => {
      const block=findPythonFunction(lines, 3);
      assert.notStrictEqual(block, null);
      if (block === null) {
        return;
      }
      assert.strictEqual(block.endLine, 8);
    });

    test("returns null outside a function", () => {
      assert.strictEqual(findPythonFunction(lines, 0), null);
      assert.strictEqual(findPythonFunction(lines, 14), null);
    });

    test("finds the inner function when they are nested", () => {
      const nested=[
        "def outer():",
        "    def inner():",
        "        return 1",
        "    return inner()",
      ];
      const block=findPythonFunction(nested, 2);
      assert.notStrictEqual(block, null);
      if (block === null) {
        return;
      }
      assert.strictEqual(block.startLine, 1);
      assert.strictEqual(block.endLine, 2);

      const outer=findPythonFunction(nested, 3);
      assert.notStrictEqual(outer, null);
      if (outer === null) {
        return;
      }
      assert.strictEqual(outer.startLine, 0);
      assert.strictEqual(outer.endLine, 3);
    });
  });



  suite("comment formatting", () => {
    test("writes plain lines as comments with the indentation", () => {
      const result=formatCommentLines(["first step", "second step"], "#", "    ");
      assert.deepStrictEqual(result, ["    # first step", "    # second step"]);
    });

    test("adds 4 spaces per depth level for a D summary", () => {
      const summary =
        "1. Set biggest to the first number\n" +
        "2. For every other number in the list\n" +
        "2.1 If number > biggest\n" +
        "2.1.1 Set biggest to number\n" +
        "3. Return biggest";
      const result=formatDesignComments(summary, "#", "    ");
      assert.deepStrictEqual(result, [
        "    # 1. Set biggest to the first number",
        "    # 2. For every other number in the list",
        "    #     2.1 If number > biggest",
        "    #         2.1.1 Set biggest to number",
        "    # 3. Return biggest",
      ]);
    });

    test("uses the prefix of the language", () => {
      const result=formatDesignComments("1. Set x to 0\n1.1 Return x", "//", "  ");
      assert.deepStrictEqual(result, ["  // 1. Set x to 0", "  //     1.1 Return x"]);
    });

    test("writes the lines as they are when it is not a D summary", () => {
      const result=formatDesignComments("keep the first\ngive it back", "#", "");
      assert.deepStrictEqual(result, ["# keep the first", "# give it back"]);
    });
  });


  suite("clean design summary", () => {
    test("removes the notes and keeps the steps", () => {
      const summary="1. Set biggest to the first number\n(note: the list is not empty)\n2. For each number";
      assert.strictEqual(
        cleanDesignSummary(summary),
        "1. Set biggest to the first number\n2. For each number"
      );
    });

    test("removes the no step yet line", () => {
      assert.strictEqual(cleanDesignSummary("(no step yet)"), "");
    });

    test("gives numbered and indented comments once cleaned", () => {
      const summary="1. For each number\n(note: from the start)\n1.1 If number > biggest\n2. Return biggest";
      assert.deepStrictEqual(formatDesignComments(cleanDesignSummary(summary), "#", "    "), [
        "    # 1. For each number",
        "    #     1.1 If number > biggest",
        "    # 2. Return biggest",
      ]);
    });
  });


  suite("design insert point", () => {
    test("goes under the def of the function around the cursor", () => {
      const lines=["def largest(numbers):", "    pass"];
      assert.deepStrictEqual(designInsertPoint(lines, 1), { line: 1, indent: "    " });
    });

    test("goes after a docstring on one line", () => {
      const lines=["def largest(numbers):", "    \"\"\"Return the largest number.\"\"\"", "    pass"];
      assert.deepStrictEqual(designInsertPoint(lines, 2), { line: 2, indent: "    " });
    });

    test("goes after a docstring on several lines", () => {
      const lines=["def largest(numbers):", "    '''", "    Return the largest number.", "    '''", "    pass"];
      assert.deepStrictEqual(designInsertPoint(lines, 0), { line: 4, indent: "    " });
    });

    test("uses the first def of the file when the cursor is outside a function", () => {
      const lines=["import math", "", "def largest(numbers):", "    pass", "", "print(largest([1]))"];
      assert.deepStrictEqual(designInsertPoint(lines, 5), { line: 3, indent: "    " });
    });

    test("adds 4 spaces to the def indent when the body is empty", () => {
      const lines=["class Finder:", "    def largest(self, numbers):"];
      assert.deepStrictEqual(designInsertPoint(lines, 1), { line: 2, indent: "        " });
    });

    test("goes at the cursor line when there is no def", () => {
      const lines=["numbers = [3, 1, 2]", "    ", "print(numbers)"];
      assert.deepStrictEqual(designInsertPoint(lines, 1), { line: 1, indent: "    " });
    });
  });


  suite("design insert point and docstrings", () => {
    test("goes after a docstring on one line", () => {
      const lines=["def largest(numbers):", "    \"\"\"Return the biggest number.\"\"\"", "    pass"];
      assert.deepStrictEqual(designInsertPoint(lines, 0), { line: 2, indent: "    " });
    });

    test("goes after a docstring on three lines", () => {
      const lines=[
        "def largest(numbers):",
        "    \"\"\"",
        "    Return the biggest number.",
        "    \"\"\"",
        "    pass",
      ];
      assert.deepStrictEqual(designInsertPoint(lines, 0), { line: 4, indent: "    " });
    });

    test("goes after a docstring written with single quotes", () => {
      const lines=["def largest(numbers):", "    '''Return the biggest number.'''", "    pass"];
      assert.deepStrictEqual(designInsertPoint(lines, 0), { line: 2, indent: "    " });
    });

    test("goes just under the def when there is no docstring", () => {
      const lines=["def largest(numbers):", "    pass"];
      assert.deepStrictEqual(designInsertPoint(lines, 0), { line: 1, indent: "    " });
    });
  });
  suite("student design under the insert point", () => {
    const design=[
      "#set biggest to the first number of the list",
      "#for every number in the list",
      "    #if the number is bigger than biggest",
      "        #set biggest to the number",
      "#return biggest",
    ];

    test("finds the whole block when there is no def and the cursor is on its first line", () => {
      const block=findStudentDesign(design, { line: 0, indent: "" }, "#");
      assert.strictEqual(block?.startLine, 0);
      assert.strictEqual(block?.endLine, 4);
    });

    test("goes up to the first comment when the cursor is in the middle", () => {
      const block=findStudentDesign(design, { line: 2, indent: "    " }, "#");
      assert.strictEqual(block?.startLine, 0);
      assert.strictEqual(block?.endLine, 4);
    });

    test("finds the comments under the def, blank lines between them included", () => {
      const lines=["def largest(numbers):", "    # set biggest", "", "    # for every number", "    pass"];
      const block=findStudentDesign(lines, { line: 1, indent: "    " }, "#");
      assert.strictEqual(block?.startLine, 1);
      assert.strictEqual(block?.endLine, 3);
      assert.strictEqual(block?.indent, "    ");
      assert.strictEqual(block?.text, "set biggest\nfor every number");
    });

    test("is null when the body starts with code", () => {
      const lines=["def largest(numbers):", "    biggest = numbers[0]", "    # a comment"];
      assert.strictEqual(findStudentDesign(lines, { line: 1, indent: "    " }, "#"), null);
    });
  });

});
