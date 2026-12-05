import * as assert from "assert";
import { chooseTextToSend, sourceLabel } from "../editor/chooseText";




suite("choose text to send", () => {
  const python=[
    "def largest(numbers):",
    "    # keep the first number as the biggest",
    "    # for every other number in the list",
    "    #     if it is bigger, keep it instead",
    "    # give back the biggest",
    "    biggest = numbers[0]",
    "    return biggest",
    "",
    "print(largest([3, 7, 2]))",
  ];

  const typescript=[
    "// keep the first number",
    "// give back the biggest",
    "const x = 1;",
  ];



  suite("selection", () => {
    test("the selection wins over the comment block", () => {
      const selection={ startLine: 2, endLine: 3, text: "for every\nif bigger" };
      const choice=chooseTextToSend(python, 2, selection, "python", "D");
      assert.strictEqual(choice.kind, "selection");
      assert.strictEqual(choice.text, "for every\nif bigger");
      assert.strictEqual(choice.startLine, 2);
      assert.strictEqual(choice.endLine, 3);
    });

    test("the selection wins over the function at stage I", () => {
      const selection={ startLine: 5, endLine: 5, text: "biggest = numbers[0]" };
      const choice=chooseTextToSend(python, 5, selection, "python", "I");
      assert.strictEqual(choice.kind, "selection");
      assert.strictEqual(choice.text, "biggest = numbers[0]");
    });
  });



  suite("comment block", () => {
    test("sends the python comment block under the cursor at stage D", () => {
      const choice=chooseTextToSend(python, 3, null, "python", "D");
      assert.strictEqual(choice.kind, "comment");
      assert.strictEqual(choice.startLine, 1);
      assert.strictEqual(choice.endLine, 4);
      assert.strictEqual(
        choice.text,
        "# keep the first number as the biggest\n" +
          "# for every other number in the list\n" +
          "#     if it is bigger, keep it instead\n" +
          "# give back the biggest"
      );
    });

    test("sends a typescript comment block", () => {
      const choice=chooseTextToSend(typescript, 0, null, "typescript", "D");
      assert.strictEqual(choice.kind, "comment");
      assert.strictEqual(choice.text, "// keep the first number\n// give back the biggest");
      assert.strictEqual(choice.endLine, 1);
    });
  });



  suite("current line", () => {
    test("sends the line when the cursor is on code at stage D", () => {
      const choice=chooseTextToSend(python, 5, null, "python", "D");
      assert.strictEqual(choice.kind, "line");
      assert.strictEqual(choice.text, "    biggest = numbers[0]");
      assert.strictEqual(choice.startLine, 5);
      assert.strictEqual(choice.endLine, 5);
    });

    test("sends the line for an unknown language", () => {
      const choice=chooseTextToSend(["# not a comment here"], 0, null, "plaintext", "D");
      assert.strictEqual(choice.kind, "line");
      assert.strictEqual(choice.text, "# not a comment here");
    });
  });



  suite("whole file at stages I and T", () => {
    test("sends the whole file without the comment lines at stage I", () => {
      const choice=chooseTextToSend(python, 5, null, "python", "I");
      assert.strictEqual(choice.kind, "file");
      assert.strictEqual(choice.startLine, 0);
      assert.strictEqual(choice.endLine, 8);
      assert.strictEqual(
        choice.text,
        "def largest(numbers):\n" +
          "    biggest = numbers[0]\n" +
          "    return biggest\n" +
          "\n" +
          "print(largest([3, 7, 2]))"
      );
    });

    test("sends the whole file at stage T, even when the cursor is on a comment", () => {
      const choice=chooseTextToSend(python, 2, null, "python", "T");
      assert.strictEqual(choice.kind, "file");
      assert.ok(choice.text.includes("print(largest([3, 7, 2]))"));
      assert.strictEqual(choice.text.includes("#"), false);
    });

    test("the selection still wins at stage I", () => {
      const selection={ startLine: 6, endLine: 6, text: "    return biggest" };
      const choice=chooseTextToSend(python, 6, selection, "python", "I");
      assert.strictEqual(choice.kind, "selection");
      assert.strictEqual(choice.text, "    return biggest");
    });

    test("removes the // comment lines in a typescript file", () => {
      const choice=chooseTextToSend(typescript, 1, null, "typescript", "I");
      assert.strictEqual(choice.kind, "file");
      assert.strictEqual(choice.text, "const x = 1;");
    });

    test("sends the file as it is for an unknown language", () => {
      const choice=chooseTextToSend(["", "# not a comment here", ""], 0, null, "plaintext", "T");
      assert.strictEqual(choice.kind, "file");
      assert.strictEqual(choice.text, "# not a comment here");
    });

    test("an empty file gives an empty text", () => {
      const choice=chooseTextToSend([""], 0, null, "python", "I");
      assert.strictEqual(choice.kind, "file");
      assert.strictEqual(choice.text, "");
    });
  });


  suite("labels", () => {
    test("label with one line or several lines, counted from 1", () => {
      assert.strictEqual(sourceLabel("largest.py", 3, 3), "largest.py:4");
      assert.strictEqual(sourceLabel("largest.py", 1, 5), "largest.py:2-6");
    });
  });
});
