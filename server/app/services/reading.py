"""Reading records: one per reader, paper and project. Reads never create rows.

Also locates a quotation the reader selected in the PDF within the paper's
extracted text, so a passage can carry the lines a finding is anchored to.
"""
import re
import unicodedata
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database.models import Paper, ProjectPaper, ProjectPaperReading
from app.schemas.reading import ReadingRecord, SaveReading, backing
from app.services.investigation import access


def empty_record() -> dict:
    return ReadingRecord().model_dump(mode="json")


def etag(project_id, paper_id, revision) -> str:
    return f'"reading:{project_id}:{paper_id}:{revision}"'


def in_project(db: Session, project_id, paper_id) -> bool:
    return (
        db.query(ProjectPaper.id)
        .filter(ProjectPaper.project_id == project_id, ProjectPaper.paper_id == paper_id)
        .first()
        is not None
    )


def representation(paper_id, row) -> dict:
    record = row.record if row else empty_record()
    return {
        "paper_id": str(paper_id),
        "status": row.status if row else "not_started",
        "record": record,
        "revision": row.revision if row else 0,
        **backing(record),
        "updated_at": row.updated_at.isoformat() if row and row.updated_at else None,
    }


def own(db: Session, project_id, paper_id, actor_id, *, lock=False):
    query = db.query(ProjectPaperReading).filter(
        ProjectPaperReading.project_id == project_id,
        ProjectPaperReading.paper_id == paper_id,
        ProjectPaperReading.user_id == actor_id,
    )
    if lock:
        query = query.with_for_update()
    return query.first()


def list_readings(db: Session, project_id, actor_id) -> list[dict]:
    access(db, project_id, actor_id)
    rows = (
        db.query(ProjectPaperReading)
        .join(
            ProjectPaper,
            (ProjectPaper.project_id == ProjectPaperReading.project_id)
            & (ProjectPaper.paper_id == ProjectPaperReading.paper_id),
        )
        .filter(ProjectPaperReading.project_id == project_id, ProjectPaperReading.user_id == actor_id)
        .all()
    )
    result = []
    for row in rows:
        body = representation(row.paper_id, row)
        del body["record"]
        result.append(body)
    return result


def get_reading(db: Session, project_id, paper_id, actor_id):
    access(db, project_id, actor_id)
    if not in_project(db, project_id, paper_id):
        raise HTTPException(404, "Paper not found in this project")
    row = own(db, project_id, paper_id, actor_id)
    return representation(paper_id, row)


def save(db: Session, project_id, paper_id, actor_id, request: SaveReading, if_match):
    try:
        access(db, project_id, actor_id)
        if not in_project(db, project_id, paper_id):
            raise HTTPException(404, "Paper not found in this project")
        if if_match is None:
            raise HTTPException(428, "If-Match is required")
        from app.helpers.etag import issued_tag

        if_match = issued_tag(if_match)
        row = own(db, project_id, paper_id, actor_id, lock=True)
        current = etag(project_id, paper_id, row.revision if row else 0)
        if if_match != current:
            raise HTTPException(412, "Reading record changed", headers={"ETag": current})
        record = request.record.model_dump(mode="json")
        if row is None:
            row = ProjectPaperReading(
                project_id=project_id, paper_id=paper_id, user_id=actor_id,
                status=request.status, record=record, revision=1,
            )
            db.add(row)
        else:
            row.status = request.status
            row.record = record
            row.revision += 1
        try:
            db.flush()
        except IntegrityError as error:
            # Two first saves raced; the other one won.
            db.rollback()
            raise HTTPException(412, "Reading record changed", headers={"ETag": etag(project_id, paper_id, 1)}) from error
        # The answer describes this save, read while the row is still locked: after the commit another
        # save could land first, and its revision handed back here would let this tab overwrite it.
        db.refresh(row)
        body = representation(paper_id, row)
        db.commit()
        return body
    except Exception:
        db.rollback()
        raise


# ---- locating a quotation in the extracted text -------------------------------

LIGATURES = {"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl", "ﬅ": "st", "ﬆ": "st"}
QUOTES = {"‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", "−": "-"}


def normalised(text: str, *, spaces: bool = True, origins: list[int] | None = None) -> tuple[str, list[int]]:
    """Text folded for matching, and for each output character the 1-based line it came from.

    ``origins``, when given, receives for each output character the index in ``text`` it came from.

    Folds ligatures, typographic quotes and dashes, case and Unicode compatibility forms;
    joins words hyphenated across a line break; collapses whitespace to one space, or
    drops it entirely when ``spaces`` is false (for extraction that joined words).
    """
    out: list[str] = []
    lines: list[int] = []
    line = 1
    i, n = 0, len(text)
    pending_space = False
    while i < n:
        char = text[i]
        if char == "­":  # soft hyphen
            i += 1
            continue
        if char == "-" and out and out[-1].isalpha():
            j = i + 1
            while j < n and text[j] in " \t\r":
                j += 1
            if j < n and text[j] == "\n":
                # A word broken across lines: drop the hyphen and the break.
                k = j + 1
                breaks = 1
                while k < n and text[k].isspace():
                    breaks += text[k] == "\n"
                    k += 1
                if k < n and text[k].isalpha() and text[k].islower():
                    line += breaks
                    i = k
                    continue
        if char.isspace():
            if char == "\n":
                line += 1
            pending_space = True
            i += 1
            continue
        if pending_space and out and spaces:
            out.append(" ")
            lines.append(line)
            if origins is not None:
                origins.append(i)
        pending_space = False
        folded = LIGATURES.get(char) or QUOTES.get(char) or unicodedata.normalize("NFKC", char)
        for piece in folded.lower():
            if piece.isspace():
                if spaces and out and out[-1] != " ":
                    out.append(" ")
                    lines.append(line)
                    if origins is not None:
                        origins.append(i)
                continue
            out.append(piece)
            lines.append(line)
            if origins is not None:
                origins.append(i)
        i += 1
    return "".join(out), lines


def occurrences(haystack: str, needle: str) -> list[int]:
    found, start = [], 0
    while True:
        index = haystack.find(needle, start)
        if index < 0:
            return found
        found.append(index)
        start = index + 1


SPACELESS_MIN = 24


def inside_word(char: str) -> bool:
    """A character that continues a word: letters, digits, and a hyphen joining two parts of one."""
    return char.isalnum() or char == "-"


def bounded(words: str, positions: dict[int, tuple[int, int]], origins: list[int], start: int, end: int, needle: str) -> bool:
    """Whether a match starts and ends on word boundaries.

    "significant change" must not be found inside "insignificant change", "non-significant change"
    or "in-\nsignificant change": the reader's quotation would be anchored to a passage that says
    the opposite. Boundaries are read in ``words``, the folded text with spacing kept, where words
    broken across lines are already joined; ``positions`` maps an index of the original text to the
    first and last index in ``words`` that came from it.
    """
    first = positions.get(origins[start])
    last = positions.get(origins[end])
    if first is None or last is None:
        return False
    if inside_word(needle[0]) and first[0] > 0 and inside_word(words[first[0] - 1]):
        return False
    if inside_word(needle[-1]) and last[1] + 1 < len(words) and inside_word(words[last[1] + 1]):
        return False
    return True


def locate_in(raw: str, quote: str) -> dict | None:
    # A selection copied from a PDF viewer can carry a line-break hyphen as "experi- ment".
    candidates = [quote, re.sub(r"(?<=[A-Za-z])-\s+(?=[a-z])", "", quote)]
    word_origins: list[int] = []
    words, _ = normalised(raw, spaces=True, origins=word_origins)
    positions: dict[int, tuple[int, int]] = {}
    for index, origin in enumerate(word_origins):
        if words[index] == " ":
            continue
        positions[origin] = (positions[origin][0], index) if origin in positions else (index, index)
    for spaces in (True, False):
        origins: list[int] = []
        text, lines = normalised(raw, spaces=spaces, origins=origins)
        for candidate in candidates:
            needle, _ = normalised(candidate, spaces=spaces)
            if not needle:
                return None
            # Without word boundaries, short phrases collide ("no table" is "notable"). Only a
            # quotation long enough that a collision is implausible is matched that way, and the
            # answer says the spacing differed so the reader can check it.
            if not spaces and (len(needle) < SPACELESS_MIN or len(candidate.split()) < 4):
                continue
            found = [at for at in occurrences(text, needle) if bounded(words, positions, origins, at, at + len(needle) - 1, needle)]
            if found:
                first = found[0]
                return {
                    "start_line": lines[first],
                    "end_line": lines[first + len(needle) - 1],
                    "occurrences": len(found),
                    "exact": spaces,
                }
    return None


def locate(db: Session, project_id, paper_id: UUID, actor_id, quote: str) -> dict:
    access(db, project_id, actor_id)
    if not in_project(db, project_id, paper_id):
        raise HTTPException(404, "Source not found")
    raw = db.query(Paper.raw_content).filter(Paper.id == paper_id).scalar()
    if not raw:
        raise HTTPException(404, "Extracted text unavailable")
    found = locate_in(raw, quote)
    if not found:
        raise HTTPException(404, "Quotation not found in the extracted text")
    return {"paper_id": str(paper_id), **found}
