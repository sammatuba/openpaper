"""The reading companion's repair rules and prompts, without a database or a model."""
import unittest

from pydantic import ValidationError

from app.schemas.reading_companion import CheckRequest, question_hash, repair_check, repair_guide
from app.services.reading_companion import FIXED, check_prompt, guide_prompt


class GuideRepairTests(unittest.TestCase):
    def test_missing_and_empty_questions_fall_back_to_the_fixed_ones(self):
        guide = repair_guide({
            "asks": {"prompt": "  Which   benchmark do they ask about?  ", "where": "Abstract; §1, p. 1"},
            "did": {"prompt": "", "where": "Section 3"},
            "observed": "not an object",
            "unknown": {"prompt": "Ignored?"},
        })
        self.assertEqual(guide["format"], "openpaper/reading-guide")
        self.assertEqual(guide["questions"]["asks"], {"prompt": "Which benchmark do they ask about?", "where": "Abstract; §1, p. 1"})
        # A pointer without its question is dropped with it: the fixed question shows with no pointer.
        self.assertEqual(guide["questions"]["did"], {"prompt": "", "where": ""})
        self.assertEqual(guide["questions"]["observed"], {"prompt": "", "where": ""})
        self.assertEqual(sorted(guide["questions"]), sorted(FIXED))

    def test_over_long_text_is_cut(self):
        guide = repair_guide({"asks": {"prompt": "x" * 900, "where": "y" * 900}})
        self.assertEqual(len(guide["questions"]["asks"]["prompt"]), 300)
        self.assertEqual(len(guide["questions"]["asks"]["where"]), 200)

    def test_nothing_usable_is_no_guide(self):
        for value in (None, [], "text", {}, {"asks": {"prompt": "   "}}, {"asks": {"prompt": {"nested": 1}}}):
            with self.subTest(value=value):
                self.assertIsNone(repair_guide(value))


class CheckRepairTests(unittest.TestCase):
    def test_quotations_are_capped_deduplicated_and_not_yet_located(self):
        check = repair_check({
            "quotes": [{"quote": f"Passage {n}.", "note": "n"} for n in range(6)] + [{"quote": "Passage 0."}],
            "not_settled": "s", "wording": "w", "follow_up": "",
        })
        self.assertEqual([q["quote"] for q in check["quotes"]], ["Passage 0.", "Passage 1.", "Passage 2.", "Passage 3."])
        self.assertTrue(all(q["located"] is None for q in check["quotes"]))
        self.assertIsNone(check["follow_up"])

    def test_duplicates_do_not_use_up_the_cap(self):
        quotes = [{"quote": "Same."}] * 5 + [{"quote": "Other."}]
        self.assertEqual([q["quote"] for q in repair_check({"quotes": quotes})["quotes"]], ["Same.", "Other."])

    def test_a_follow_up_is_one_question(self):
        check = repair_check({"follow_up": "Which table? And which row? Also this."})
        self.assertEqual(check["follow_up"], "Which table?")

    def test_fields_are_cut_to_their_bounds(self):
        check = repair_check({"quotes": [{"quote": "q" * 900, "note": "n" * 900}], "not_settled": "s" * 900, "wording": "w" * 900, "follow_up": "f" * 900})
        self.assertEqual(len(check["quotes"][0]["quote"]), 500)
        self.assertEqual(len(check["quotes"][0]["note"]), 300)
        self.assertEqual((len(check["not_settled"]), len(check["wording"]), len(check["follow_up"])), (600, 600, 300))

    def test_an_empty_answer_is_no_check(self):
        for value in (None, {}, {"quotes": [], "not_settled": " ", "wording": "", "follow_up": ""}, {"quotes": [{"note": "only"}]}):
            with self.subTest(value=value):
                self.assertIsNone(repair_check(value))

    def test_the_check_has_no_field_for_a_score(self):
        check = repair_check({"wording": "w", "score": 3, "verdict": "correct", "level": 4})
        self.assertEqual(sorted(check), ["follow_up", "not_settled", "quotes", "wording"])


class CheckRequestTests(unittest.TestCase):
    def test_bounded_as_an_answer_is(self):
        CheckRequest.model_validate({"question": "observed", "text": "x", "passages": [{"quote": "q", "page": 2}]})
        for bad in (
            {"question": "observed", "text": ""},
            {"question": "observed", "text": "x" * 4001},
            {"question": "other", "text": "x"},
            {"question": "observed", "text": "x", "passages": [{"quote": "q"}] * 7},
            {"question": "observed", "text": "x", "extra": 1},
        ):
            with self.subTest(bad=str(bad)[:60]):
                with self.assertRaises(ValidationError):
                    CheckRequest.model_validate(bad)


class PromptTests(unittest.TestCase):
    def test_question_hash_ignores_spacing_only(self):
        self.assertEqual(question_hash("Does  scale\nhelp?"), question_hash(" Does scale help? "))
        self.assertNotEqual(question_hash("Does scale help?"), question_hash("Does scale hurt?"))

    def test_guide_prompt_carries_the_question_and_all_six(self):
        prompt = guide_prompt("Does probing transfer across tasks?")
        self.assertIn("Does probing transfer across tasks?", prompt)
        for text, _hint in FIXED.values():
            self.assertIn(text, prompt)
        self.assertIn("never give a score", prompt.lower())
        self.assertIn("(not stated yet)", guide_prompt(""))

    def test_check_prompt_carries_the_answer_question_and_passages(self):
        request = CheckRequest.model_validate({
            "question": "observed", "text": "  The probe adds 12 points. ",
            "passages": [{"quote": "Accuracy rises to 91%.", "page": 6}],
        })
        prompt = check_prompt("Does probing transfer?", request)
        self.assertIn("Does probing transfer?", prompt)
        self.assertIn(FIXED["observed"][0], prompt)
        self.assertIn("<answer>\nThe probe adds 12 points.\n</answer>", prompt)
        self.assertIn("“Accuracy rises to 91%.” (page 6)", prompt)
        self.assertIn("(none attached)", check_prompt("", CheckRequest.model_validate({"question": "asks", "text": "x"})))


class SpendTests(unittest.TestCase):
    def test_each_reader_gets_a_fixed_number_an_hour(self):
        from fastapi import HTTPException

        from app.services import reading_companion as service

        service._calls.clear()
        for n in range(service.CALLS_PER_HOUR):
            service.spend("a", now=1000.0 + n)
        with self.assertRaises(HTTPException) as refused:
            service.spend("a", now=2000.0)
        self.assertEqual(refused.exception.status_code, 429)
        service.spend("b", now=2000.0)
        # An hour after the first call, one more is allowed.
        service.spend("a", now=1000.0 + 3600)
        service._calls.clear()


if __name__ == "__main__":
    unittest.main()
