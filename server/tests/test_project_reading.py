"""Reading records and quotation location, without a database."""
import unittest

from pydantic import ValidationError

from app.schemas.reading import ReadingRecord, SaveReading, backing
from app.services.reading import locate_in


class ReadingRecordTests(unittest.TestCase):
    def test_an_empty_record_has_six_empty_answers(self):
        record = ReadingRecord().model_dump(mode="json")
        self.assertEqual(record["format"], "openpaper/reading")
        self.assertEqual(sorted(record["answers"]), sorted(["asks", "did", "observed", "concludes", "leaves_open", "bears"]))
        self.assertEqual(backing(record), {"answered": 0, "passages": 0})

    def test_backing_counts_answers_with_text_and_every_passage(self):
        record = ReadingRecord.model_validate({"answers": {
            "asks": {"text": "Whether X.", "passages": [{"quote": "We ask whether X.", "page": 1}]},
            "did": {"text": "   ", "passages": [{"quote": "We trained", "start_line": 3, "end_line": 4}]},
        }}).model_dump(mode="json")
        self.assertEqual(backing(record), {"answered": 1, "passages": 2})

    def test_out_of_bounds_input_is_refused(self):
        bad = [
            {"answers": {"asks": {"text": "x" * 4001}}},
            {"answers": {"asks": {"passages": [{"quote": "q"}] * 7}}},
            {"answers": {"asks": {"passages": [{"quote": "q" * 2001}]}}},
            {"answers": {"asks": {"passages": [{"quote": ""}]}}},
            {"answers": {"asks": {"passages": [{"quote": "q", "start_line": 3}]}}},
            {"answers": {"asks": {"passages": [{"quote": "q", "start_line": 3, "end_line": 2}]}}},
            {"answers": {"asks": {"passages": [{"quote": "q", "page": "1"}]}}},
            {"answers": {"other": {"text": "x"}}},
            {"format": "openpaper/investigation"},
            {"version": 2},
            {"answers": {key: {"text": "é" * 4000, "passages": [{"quote": "é" * 2000}] * 2} for key in
                         ("asks", "did", "observed", "concludes", "leaves_open", "bears")}},
        ]
        for value in bad:
            with self.subTest(value=str(value)[:80]):
                with self.assertRaises(ValidationError):
                    ReadingRecord.model_validate(value)

    def test_status_is_reading_or_read(self):
        SaveReading.model_validate({"status": "read", "record": {}})
        with self.assertRaises(ValidationError):
            SaveReading.model_validate({"status": "not_started", "record": {}})


class LocateTests(unittest.TestCase):
    TEXT = "\n".join([
        "Title of the paper",                       # 1
        "We find that accuracy rises with scale,",  # 2
        "reaching 91% on the held-out set.",         # 3
        "The model was trained on a large experi-",  # 4
        "mental corpus with the ﬁne-tuning recipe.", # 5
        "Accuracy rises again in Table 2.",          # 6
        "Accuracy rises again in Table 2.",          # 7
    ])

    def test_clean_text_on_one_line(self):
        self.assertEqual(locate_in(self.TEXT, "Title of the paper"), {"start_line": 1, "end_line": 1, "occurrences": 1, "exact": True})

    def test_across_a_line_break(self):
        found = locate_in(self.TEXT, "accuracy rises with scale, reaching 91%")
        self.assertEqual((found["start_line"], found["end_line"]), (2, 3))

    def test_a_word_hyphenated_across_lines(self):
        for quote in ("a large experimental corpus", "a large experi-\nmental corpus", "a large experi- mental corpus"):
            with self.subTest(quote=quote):
                found = locate_in(self.TEXT, quote)
                self.assertEqual((found["start_line"], found["end_line"]), (4, 5))

    def test_a_ligature_and_typographic_marks(self):
        found = locate_in(self.TEXT, "the fine-tuning recipe")
        self.assertEqual((found["start_line"], found["end_line"]), (5, 5))
        self.assertIsNotNone(locate_in("He said “yes” – twice.", 'he said "yes" - twice.'))

    def test_a_repeated_quotation_uses_the_first_and_counts_them(self):
        self.assertEqual(locate_in(self.TEXT, "Accuracy rises again in Table 2."), {"start_line": 6, "end_line": 6, "occurrences": 2, "exact": True})

    def test_extraction_that_joined_words_is_matched_and_flagged(self):
        found = locate_in("Results\nWefindthat the effect holds across all seeds.", "We find that the effect holds across")
        self.assertEqual((found["start_line"], found["end_line"], found["exact"]), (2, 2, False))

    def test_a_match_must_start_and_end_on_word_boundaries(self):
        source = "There was an insignificant change in the score after all the training runs."
        self.assertIsNone(locate_in(source, "significant change"))
        self.assertIsNone(locate_in(source, "significant change in the score after all"), "nor with spacing ignored")
        self.assertIsNone(locate_in(source, "an insignificant chan"))
        self.assertEqual(locate_in(source, "an insignificant change")["exact"], True)
        self.assertEqual(locate_in("Results improved. Insignificant change.\nA significant change was seen.", "significant change")["start_line"], 2)

    def test_a_word_broken_across_lines_or_joined_by_a_hyphen_is_one_word(self):
        self.assertIsNone(locate_in("There was an in-\nsignificant change in the score.", "significant change"))
        self.assertIsNone(locate_in("A significant change-\nable result was seen.", "significant change"))
        self.assertIsNone(locate_in("There was a non-significant change.", "significant change"))
        found = locate_in("There was a non-significant change.\nLater a significant change appeared.", "significant change")
        self.assertEqual((found["start_line"], found["occurrences"]), (2, 1))
        self.assertIsNotNone(locate_in("There was an in-\nsignificant change in the score.", "an insignificant change"))

    def test_erasing_word_boundaries_does_not_match_a_different_phrase(self):
        self.assertIsNone(locate_in("The result was notable.", "no table"))
        self.assertIsNone(locate_in("Results\nWefindthat the effect holds.", "We find that the effect"))

    def test_absent_or_empty(self):
        self.assertIsNone(locate_in(self.TEXT, "a sentence that is not there"))
        self.assertIsNone(locate_in(self.TEXT, "   "))


if __name__ == "__main__":
    unittest.main()
