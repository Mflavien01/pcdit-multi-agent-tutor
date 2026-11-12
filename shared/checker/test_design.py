"""Tests for the rule-based D checks. Run from the repository root:
    python3 -m unittest shared.checker.test_design
"""
import unittest

from shared.checker.design import check_design, format_steps, is_not_general

GENERAL = [
    {"text": "keep the first number as the biggest so far", "substeps": []},
    {"text": "for every other number of the list", "substeps": ["if it is bigger than the biggest so far, keep it instead"]},
    {"text": "give back the biggest so far", "substeps": []},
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
        steps = [{"text": "start at index 1 and go to the end", "substeps": ["keep the bigger value"]}]
        self.assertFalse(is_not_general(steps, "3,1,4,-11,7,2"))

    def test_pattern_that_copies_the_example(self):
        # the student answers "what repeats?" with the values of the example
        self.assertTrue(is_not_general([], "3,1,4,-11,7,2", "I compare 3 with 1 and keep 3, then 3 with 4"))
        self.assertFalse(is_not_general([], "3,1,4,-11,7,2", "I compare the next number with the biggest so far"))

    def test_text_example(self):
        steps = [{"text": "compare the first and last letter of level", "substeps": []}]
        self.assertTrue(is_not_general(steps, "level"))
        self.assertFalse(is_not_general([{"text": "compare the first and last letter", "substeps": []}], "level"))


class Trace(unittest.TestCase):
    def test_right_trace(self):
        d = {"pattern": "p", "steps": GENERAL, "trace": {"input": "3,1,4,-11,7,2", "result": "7"}}
        self.assertEqual(check_design("largest-number", d, "3,1,4,-11,7,2")["issues"], [])

    def test_wrong_trace(self):
        d = {"pattern": "p", "steps": GENERAL, "trace": {"input": "[-5, -1, -9]", "result": "0"}}
        self.assertEqual(check_design("largest-number", d, "3,1,4,-11,7,2")["issues"], ["trace-mismatch"])

    def test_no_trace_yet(self):
        d = {"pattern": "p", "steps": CONCRETE, "trace": {"input": "", "result": ""}}
        r = check_design("largest-number", d, "3,1,4,-11,7,2")
        self.assertEqual(r["issues"], ["d-not-general"])
        self.assertIsNone(r["traceStatus"])


class Format(unittest.TestCase):
    def test_numbered_with_substeps(self):
        self.assertEqual(
            format_steps(GENERAL),
            "1. keep the first number as the biggest so far\n"
            "2. for every other number of the list\n"
            "   - if it is bigger than the biggest so far, keep it instead\n"
            "3. give back the biggest so far",
        )


if __name__ == "__main__":
    unittest.main()