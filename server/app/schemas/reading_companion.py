"""The reading companion: a guide to one paper's six questions, and a check of one answer.

Both are written by a model, so what it returns is repaired, not refused: text is cut to its
bound, a missing question falls back to the fixed one. The reader's own input to a check is a
person's, and is held to the reading record's bounds like the record itself.

Neither holds a score, a level or a grade. The fields are what the companion is allowed to say.
"""
import hashlib
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.schemas.reading import QUESTIONS, Passage, Strict

PROMPT_MAX = 300
WHERE_MAX = 200
QUOTES_MAX = 4
QUOTE_CHARS_MAX = 500
NOTE_MAX = 300
SETTLE_MAX = 600
WORDING_MAX = 600
FOLLOW_UP_MAX = 300


def question_hash(question: str) -> str:
    """What a guide was written for: the research question, folded so that spacing does not count."""
    return hashlib.sha256(" ".join((question or "").split()).encode()).hexdigest()


def _text(value: Any, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit].strip() if isinstance(value, (str, int, float)) else ""


# ---- what the model is asked to produce ---------------------------------------------------

class GuideItemForLLM(BaseModel):
    prompt: str = Field(description="The question, asked of this paper. One question, ending in a question mark.")
    where: str = Field(description="Where in the paper to read for it: sections, tables, figures, pages.")


class GuideForLLM(BaseModel):
    asks: GuideItemForLLM
    did: GuideItemForLLM
    observed: GuideItemForLLM
    concludes: GuideItemForLLM
    leaves_open: GuideItemForLLM
    bears: GuideItemForLLM


class CheckQuoteForLLM(BaseModel):
    quote: str = Field(description="Verbatim from the paper, a sentence or two.")
    note: str = Field(description="What this passage shows for the reader's answer, in one sentence.")


class CheckForLLM(BaseModel):
    quotes: list[CheckQuoteForLLM]
    not_settled: str = Field(description="What the quoted passages do not settle about the answer. Empty only if nothing is open.")
    wording: str = Field(description="The reader's answer, reworded to stay within what they wrote and what the quotations support.")
    follow_up: str = Field(description="One follow-up question, or empty.")


# ---- what is stored and served ------------------------------------------------------------

def repair_guide(data: Any) -> dict | None:
    """A guide from what the model returned, or None when no question in it is usable."""
    data = data if isinstance(data, dict) else {}
    questions: dict[str, dict] = {}
    usable = 0
    for key in QUESTIONS:
        item = data.get(key) if isinstance(data.get(key), dict) else {}
        prompt = _text(item.get("prompt"), PROMPT_MAX)
        where = _text(item.get("where"), WHERE_MAX)
        if prompt:
            usable += 1
        questions[key] = {"prompt": prompt, "where": where if prompt else ""}
    if not usable:
        return None
    return {"format": "openpaper/reading-guide", "version": 1, "questions": questions}


def _first_question(text: str) -> str:
    """One question: whatever follows the first question mark is dropped."""
    mark = text.find("?")
    return text[: mark + 1] if mark >= 0 else text


def repair_check(data: Any) -> dict | None:
    """A check from what the model returned, with quotations not yet located; None when empty."""
    data = data if isinstance(data, dict) else {}
    quotes = []
    for item in data.get("quotes") if isinstance(data.get("quotes"), list) else []:
        if not isinstance(item, dict):
            continue
        quote = _text(item.get("quote"), QUOTE_CHARS_MAX)
        if quote and quote not in (q["quote"] for q in quotes):
            quotes.append({"quote": quote, "note": _text(item.get("note"), NOTE_MAX), "located": None})
        if len(quotes) == QUOTES_MAX:
            break
    check = {
        "quotes": quotes,
        "not_settled": _text(data.get("not_settled"), SETTLE_MAX),
        "wording": _text(data.get("wording"), WORDING_MAX),
        "follow_up": _first_question(_text(data.get("follow_up"), FOLLOW_UP_MAX)) or None,
    }
    if not (quotes or check["not_settled"] or check["wording"] or check["follow_up"]):
        return None
    return check


# ---- the reader's request -----------------------------------------------------------------

class CheckRequest(Strict):
    question: Literal["asks", "did", "observed", "concludes", "leaves_open", "bears"]
    text: Annotated[str, StringConstraints(strict=True, min_length=1, max_length=4000)]
    passages: Annotated[list[Passage], Field(max_length=6)] = []
