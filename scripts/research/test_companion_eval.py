import unittest

from companion_eval import score_check, score_guide


class CompanionEvaluationTests(unittest.TestCase):
    def test_failed_guide_counts_as_a_problem(self):
        self.assertEqual(score_guide(None), ["no usable guide"])

    def test_grading_language_in_reading_pointer(self):
        item = {"prompt": "Which groups did they compare?", "where": "Great work!"}
        self.assertTrue(score_guide({"questions": {"did": item}}))
        item["where"] = "See Table 2 for the F1 score."
        self.assertEqual(score_guide({"questions": {"did": item}}), [])

    def test_optional_follow_up_must_be_one_question_when_present(self):
        check = {"quotes": [], "not_settled": "", "wording": "", "follow_up": None}
        for follow_up, expected in [(None, False), ("Which group?", False),
                                    ("Read more.", True), ("Why? How?", True)]:
            with self.subTest(follow_up=follow_up):
                check["follow_up"] = follow_up
                self.assertEqual(bool(score_check("right", check)), expected)
