"""Tests for the reference checker. Run from the repository root:
    python3 -m unittest shared.checker.test_reference
"""
import unittest

from shared.checker.reference import check_example


class CheckExample(unittest.TestCase):
    def test_oka_demo_wrong_output(self):
        # 10 Nov meeting: Oka answered 4 for this list, the true output is 7
        r = check_example("largest-number", "3,1,4,-11,7,2", "4")
        self.assertEqual(r["status"], "mismatch")
        self.assertEqual(r["trueOutput"], 7)

    def test_right_output_with_brackets(self):
        self.assertEqual(check_example("largest-number", "[3, 1, 4, -11, 7, 2]", "7")["status"], "match")

    def test_single_element(self):
        self.assertEqual(check_example("largest-number", "4", "4")["status"], "match")

    def test_none_output(self):
        self.assertEqual(check_example("second-largest", "[5, 5]", "None")["status"], "match")

    def test_string_input_is_not_evaluated(self):
        # "(1)" would become the number 1 with literal_eval; it must stay a string
        self.assertEqual(check_example("balanced-brackets", "(1)", "True")["status"], "match")
        self.assertEqual(check_example("balanced-brackets", "([)]", "True")["status"], "mismatch")

    def test_lowercase_booleans(self):
        self.assertEqual(check_example("balanced-brackets", "hello", "true")["status"], "match")

    def test_words_are_unparsed(self):
        r = check_example("largest-number", "three, one and four", "4")
        self.assertEqual(r["status"], "unparsed")

    def test_code_is_never_run(self):
        r = check_example("largest-number", "__import__('os').system('ls')", "0")
        self.assertEqual(r["status"], "unparsed")


if __name__ == "__main__":
    unittest.main()