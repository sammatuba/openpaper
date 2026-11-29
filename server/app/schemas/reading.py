"""A reader's record of one paper: six fixed questions, each answered in their words with passages.

Written by a person, so out-of-bounds input is refused, never repaired.
"""
import json
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, StringConstraints, model_validator

QUESTIONS = ("asks", "did", "observed", "concludes", "leaves_open", "bears")
RECORD_BYTES = 64_000


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Passage(Strict):
    quote: Annotated[str, StringConstraints(strict=True, min_length=1, max_length=2000)]
    page: Annotated[StrictInt, Field(ge=1, le=100_000)] | None = None
    start_line: Annotated[StrictInt, Field(ge=1)] | None = None
    end_line: Annotated[StrictInt, Field(ge=1)] | None = None
    # How the lines were found, kept with them: false when the match needed spacing ignored.
    exact: StrictBool | None = None
    occurrences: Annotated[StrictInt, Field(ge=1, le=100_000)] | None = None

    @model_validator(mode="after")
    def lines_together(self):
        if (self.start_line is None) != (self.end_line is None):
            raise ValueError("start_line and end_line go together")
        if self.start_line is not None and self.end_line < self.start_line:
            raise ValueError("end_line precedes start_line")
        return self


class Answer(Strict):
    text: Annotated[str, StringConstraints(strict=True, max_length=4000)] = ""
    passages: Annotated[list[Passage], Field(max_length=6)] = []


class Answers(Strict):
    asks: Answer = Answer()
    did: Answer = Answer()
    observed: Answer = Answer()
    concludes: Answer = Answer()
    leaves_open: Answer = Answer()
    bears: Answer = Answer()


class ReadingRecord(Strict):
    format: Literal["openpaper/reading"] = "openpaper/reading"
    version: Literal[1] = 1
    answers: Answers = Answers()

    @model_validator(mode="after")
    def bounded(self):
        size = len(json.dumps(self.model_dump(mode="json"), ensure_ascii=False, separators=(",", ":")).encode())
        if size > RECORD_BYTES:
            raise ValueError("Reading record exceeds 64 KB")
        return self


class SaveReading(Strict):
    status: Literal["reading", "read"]
    record: ReadingRecord


class LocateQuote(Strict):
    quote: Annotated[str, StringConstraints(strict=True, min_length=1, max_length=2000)]


def backing(record: dict) -> dict:
    """What backs a declaration of 'read': questions answered and passages attached."""
    answers = record.get("answers", {})
    answered = sum(1 for key in QUESTIONS if answers.get(key, {}).get("text", "").strip())
    passages = sum(len(answers.get(key, {}).get("passages", [])) for key in QUESTIONS)
    return {"answered": answered, "passages": passages}
