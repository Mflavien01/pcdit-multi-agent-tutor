"""Tests for the checks on the student's own code. Run from the repository root:
    python3 -m unittest shared.checker.test_student_code
"""
import unittest

from shared.checker.student_code import check_code, run_code

GOOD = """
def largest(numbers):
    biggest = numbers[0]
    for n in numbers[1:]:
        if n > biggest:
            biggest = n
    return biggest
"""
# The mistake the problem file lists first: starting from 0 fails on an all-negative list
FROM_ZERO = """
def largest(numbers):
    biggest = 0
    for n in numbers:
        if n > biggest:
            biggest = n
    return biggest
"""
CRASHES = """
def largest(numbers):
    biggest = numbers[0]
    for i in range(len(numbers) + 1):
        if numbers[i] > biggest:
            biggest = numbers[i]
    return biggest
"""
FOREVER = """
def largest(numbers):
    while True:
        pass
"""


def kinds(result):
    return [i["kind"] for i in result["issues"]]


class Static(unittest.TestCase):
    def test_code_that_reads(self):
        self.assertEqual(kinds(check_code("largest-number", GOOD)), [])

    def test_another_function_name(self):
        result = check_code("largest-number", "def biggest(numbers):\n    return 0\n")
        self.assertEqual(kinds(result), ["i-signature"])
        self.assertEqual(result["issues"][0]["note"], "largest")  # the name the problem asks for

    def test_code_python_cannot_read(self):
        result = check_code("largest-number", "def largest(numbers)\n    return 0\n")
        self.assertEqual(kinds(result), ["i-syntax"])
        self.assertEqual(result["issues"][0]["note"], "line 1")  # the student's own line

    def test_nothing_is_executed(self):
        # a static check must not run the code: this would raise if it did
        self.assertEqual(kinds(check_code("largest-number", "def largest(numbers):\n    return 1/0\n")), [])


class Run(unittest.TestCase):
    def test_code_that_passes_every_case(self):
        result = run_code("largest-number", GOOD, "[3, 7, 2]")
        self.assertEqual(kinds(result), [])
        self.assertTrue(all(r["status"] == "pass" for r in result["results"]))
        self.assertIn("your own example", [r["name"] for r in result["results"]])

    def test_starting_from_zero_fails_the_special_case_only(self):
        result = run_code("largest-number", FROM_ZERO, "[3, 7, 2]")
        self.assertEqual(kinds(result), ["t-edge-case-failed"])
        failed = [r["name"] for r in result["results"] if r["status"] == "fail"]
        self.assertEqual(failed, ["all negative"])

    def test_results_never_hold_an_expected_value(self):
        result = run_code("largest-number", FROM_ZERO, "[3, 7, 2]")
        for r in result["results"]:
            self.assertEqual(set(r), {"name", "kind", "status", "detail"})

    def test_code_that_raises(self):
        result = run_code("largest-number", CRASHES, "[3, 7, 2]")
        self.assertEqual(kinds(result), ["t-run-error"])
        self.assertEqual(result["issues"][0]["note"], "IndexError")  # the error of their own code

    def test_code_that_never_finishes(self):
        result = run_code("largest-number", FOREVER, "[3, 7, 2]", timeout=1)
        self.assertEqual(kinds(result), ["t-run-error"])
        self.assertIn("did not finish", result["issues"][0]["note"])

    def test_unreadable_code_is_not_run(self):
        result = run_code("largest-number", "def largest(numbers)\n", "[3, 7, 2]")
        self.assertEqual(kinds(result), ["i-syntax"])
        self.assertEqual(result["results"], [])


if __name__ == "__main__":
    unittest.main()
