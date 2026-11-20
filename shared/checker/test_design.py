"""Tests for the rule-based D checks. Run from the repository root:
    python3 -m unittest shared.checker.test_design
"""
import unittest

from shared.checker.design import check_design, format_steps, is_not_general

GENERAL = [
    {"text": "Set largest to the first item", "substeps": []},
    {
        "text": "For every item from the second to the end",
        "substeps": [
            {
                "text": "If item is bigger than largest",
                "substeps": [{"text": "Set largest to item", "substeps": []}],
            }
        ],
    },
    {"text": "Give back largest", "substeps": []},
]
CONCRETE = [
    {"text": "compare 3 with 1, keep 3", "substeps": []},
    {"text": "compare 3 with 4, keep 4", "substeps": []},
]


class NotGeneral(unittest.TestCase):
    def test_general_steps(self):
        self.assertFalse(is_not_general(GENERAL, "3,1,4,-11,7,2"))

    def test_steps_that_copy_the_example(self):
        self.assertTrue(is_not_general(CONCRETE, "3,1,4,-11,7,2"))

    def test_one_number_can_be_general(self):
        # "start at index 1" is general even if 1 is in the example
        steps = [{"text": "start at index 1 and go to the end", "substeps": [{"text": "keep the bigger value", "substeps": []}]}]
        self.assertFalse(is_not_general(steps, "3,1,4,-11,7,2"))

    def test_a_deep_substep_is_read_too(self):
        # the values of the example are two levels down, inside the condition
        steps = [
            {
                "text": "For every item from the second to the end",
                "substeps": [
                    {
                        "text": "If item is bigger than largest",
                        "substeps": [{"text": "keep 7 instead of 3", "substeps": []}],
                    }
                ],
            }
        ]
        self.assertTrue(is_not_general(steps, "[3, 7, 2]"))

    def test_pattern_that_copies_the_example(self):
        # the student answers "what repeats?" with the values of the example
        self.assertTrue(is_not_general([], "3,1,4,-11,7,2", "I compare 3 with 1 and keep 3, then 3 with 4"))
        self.assertFalse(is_not_general([], "3,1,4,-11,7,2", "I compare the next number with the biggest so far"))

    def test_bracket_example_is_read_as_text(self):
        # "{[()]}" is valid Python syntax, a set holding a list: reading it raises TypeError
        steps = [{"text": "check the brackets of {[()]} one by one", "substeps": []}]
        self.assertTrue(is_not_general(steps, "{[()]}"))
        self.assertFalse(is_not_general([{"text": "check every bracket of the text", "substeps": []}], "{[()]}"))

    def test_text_example(self):
        steps = [{"text": "compare the first and last letter of level", "substeps": []}]
        self.assertTrue(is_not_general(steps, "level"))
        self.assertFalse(is_not_general([{"text": "compare the first and last letter", "substeps": []}], "level"))

    def test_substep_as_a_plain_sentence_is_still_read(self):
        # the shape before version 6 of the shared library: a substep was a string
        self.assertTrue(is_not_general([{"text": "go through the list", "substeps": ["keep 7 over 3"]}], "[3, 7, 2]"))


class CheckDesign(unittest.TestCase):
    def test_general_design_has_no_issue(self):
        d = {"pattern": "I compare the next number with the biggest so far", "steps": GENERAL}
        self.assertEqual(check_design(d, "3,1,4,-11,7,2")["issues"], [])

    def test_concrete_design_is_reported(self):
        d = {"pattern": "p", "steps": CONCRETE}
        self.assertEqual(check_design(d, "3,1,4,-11,7,2")["issues"], ["d-not-general"])

    def test_no_step_yet(self):
        r = check_design({"pattern": "", "steps": []}, "3,1,4,-11,7,2")
        self.assertEqual(r["issues"], [])
        self.assertEqual(r["stepsText"], "")


class Format(unittest.TestCase):
    def test_numbered_and_indented(self):
        self.assertEqual(
            format_steps(GENERAL),
            "1. Set largest to the first item\n"
            "2. For every item from the second to the end\n"
            "   2.1 If item is bigger than largest\n"
            "       2.1.1 Set largest to item\n"
            "3. Give back largest",
        )

    def test_a_fourth_level_keeps_the_rule(self):
        steps = [{"text": "a", "substeps": [{"text": "b", "substeps": [{"text": "c", "substeps": [{"text": "d", "substeps": []}]}]}]}]
        self.assertEqual(
            format_steps(steps),
            "1. a\n"
            "   1.1 b\n"
            "       1.1.1 c\n"
            "             1.1.1.1 d",
        )


if __name__ == "__main__":
    unittest.main()
