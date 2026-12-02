"""The reading companion: a model-written guide to a paper's six questions, and a check of one answer.

Nothing here writes the reader's record. A guide is stored per reader, paper and project with the
research question it was written for; a check is returned and forgotten. Every quotation a check
offers is looked up in the paper's extracted text before it is served, so the page can tell the
paper's lines from what the model only says are its lines.
"""
import logging
import threading
import time
from collections import deque

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database.models import Paper, ProjectPaperGuide
from app.helpers.s3 import s3_service
from app.llm.json_parser import JSONParser
from app.llm.prompts import READING_CHECK_PROMPT, READING_COMPANION_RULES, READING_GUIDE_PROMPT
from app.llm.provider import FileContent, TextContent
from app.schemas.reading import QUESTIONS
from app.schemas.reading_companion import (
    CheckForLLM, CheckRequest, GuideForLLM, question_hash, repair_check, repair_guide,
)
from app.services.investigation import access, read_document
from app.services.reading import in_project, locate_in

logger = logging.getLogger(__name__)

GUIDE_FAILED = "The guide could not be written just now. The six questions are unchanged; try again in a moment."
CHECK_FAILED = "The check could not be made just now. Your answer is unchanged; try again in a moment."
NO_TEXT = "This paper has no readable text yet, so the companion cannot read it."

# The six questions as slice 1 shows them (client/src/lib/reading.ts), for the model.
FIXED = {
    "asks": ("What question is this paper answering?", "Theirs, not ours. Look at the abstract and the end of the introduction."),
    "did": ("What did they do?", "Model, task, data, comparison."),
    "observed": ("What did they observe, in their own terms?", "The number, table or figure."),
    "concludes": ("What do the authors conclude, and does the result carry it?", "Their claim, then whether the observation is enough for it."),
    "leaves_open": ("What does it leave open?", "Limits they state, and ones they do not."),
    "bears": ("What does it mean for our question?", "“Nothing” is a valid answer."),
}
assert tuple(FIXED) == QUESTIONS


# Each guide or check sends the whole paper to the model. Nothing else counts these calls, so each
# reader gets a fixed number an hour on this instance: enough to read several papers closely, not
# enough for a loop to run up the bill.
CALLS_PER_HOUR = 40
_calls: dict = {}
_calls_lock = threading.Lock()


def spend(actor_id, *, now=None) -> None:
    """Count one companion call for this reader, or refuse it (429) when the hour's are used."""
    now = time.monotonic() if now is None else now
    with _calls_lock:
        recent = _calls.setdefault(str(actor_id), deque())
        while recent and now - recent[0] >= 3600:
            recent.popleft()
        if len(recent) >= CALLS_PER_HOUR:
            raise HTTPException(429, "The companion has been asked a lot this hour. The six questions work without it; try again later.")
        recent.append(now)


def allowed(db: Session, actor) -> None:
    """The plan's weekly chat allowance, as drafting checks it, then this hour's companion calls."""
    from app.services.investigation_drafting import quota

    quota(db, actor)
    spend(actor.id)


def research_question(db: Session, project_id) -> str:
    _, document = read_document(db, project_id)
    return str((document.get("case") or {}).get("question") or "").strip()


def _paper(db: Session, project_id, paper_id) -> Paper:
    if not in_project(db, project_id, paper_id):
        raise HTTPException(404, "Paper not found in this project")
    paper = db.get(Paper, paper_id)
    if paper is None:
        raise HTTPException(404, "Paper not found in this project")
    return paper


def paper_contents(paper: Paper) -> list:
    """The paper as the model reads it: the PDF, or its extracted text when the PDF cannot be had."""
    text = str(paper.raw_content) if paper.raw_content else None
    if paper.s3_object_key:
        try:
            data = s3_service.download_bytes(str(paper.s3_object_key))
            return [FileContent(data=data, mime_type="application/pdf", filename=f"{paper.title or 'paper'}.pdf", text_fallback=text)]
        except Exception as error:  # A missing or unreadable object: read the text instead.
            logger.warning("Reading companion could not fetch the PDF of %s: %s", paper.id, error)
    if text:
        return [TextContent(text=f"The paper's extracted text:\n<paper>\n{text}\n</paper>")]
    raise HTTPException(409, NO_TEXT)


def ask_structured(llm, contents: list, prompt: str, schema) -> tuple[dict | None, str | None]:
    """The model's structured answer as a dict, and the model's name; (None, None) when it fails."""
    try:
        response = llm.generate_content(contents=[*contents, TextContent(text=prompt)], schema=schema)
    except Exception as error:
        logger.warning("Reading companion model call failed: %s", error)
        return None, None
    try:
        return JSONParser.validate_and_extract_json(response.text or ""), getattr(response, "model", None)
    except ValueError as error:
        logger.warning("Reading companion model answer did not parse: %s", error)
        return None, None


def guide_prompt(question: str) -> str:
    listed = "\n".join(f"- {key}: {text} ({hint})" for key, (text, hint) in FIXED.items())
    return READING_GUIDE_PROMPT.format(
        research_question=question or "(not stated yet)", questions=listed, rules=READING_COMPANION_RULES,
    )


def check_prompt(question: str, request: CheckRequest) -> str:
    text, hint = FIXED[request.question]
    passages = "\n".join(
        f"- “{p.quote}”" + (f" (page {p.page})" if p.page else "") for p in request.passages
    ) or "(none attached)"
    return READING_CHECK_PROMPT.format(
        research_question=question or "(not stated yet)", question=text, hint=hint,
        answer=request.text.strip(), passages=passages, rules=READING_COMPANION_RULES,
    )


def _served(row: ProjectPaperGuide, question: str) -> dict:
    return {
        "guide": row.guide,
        "stale": row.question_sha256 != question_hash(question),
        "model": row.model,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def _own(db: Session, project_id, paper_id, actor_id):
    return db.query(ProjectPaperGuide).filter(
        ProjectPaperGuide.project_id == project_id,
        ProjectPaperGuide.paper_id == paper_id,
        ProjectPaperGuide.user_id == actor_id,
    ).first()


def get_guide(db: Session, project_id, paper_id, actor_id) -> dict:
    access(db, project_id, actor_id)
    _paper(db, project_id, paper_id)
    row = _own(db, project_id, paper_id, actor_id)
    if row is None:
        raise HTTPException(404, "No guide for this paper yet")
    return _served(row, research_question(db, project_id))


def write_guide(db: Session, project_id, paper_id, actor, llm) -> dict:
    actor_id = actor.id
    access(db, project_id, actor_id)
    paper = _paper(db, project_id, paper_id)
    question = research_question(db, project_id)
    contents = paper_contents(paper)
    allowed(db, actor)
    # The session is not held open across a model call that can take a minute.
    db.commit()
    data, model = ask_structured(llm, contents, guide_prompt(question), GuideForLLM)
    guide = repair_guide(data)
    if guide is None:
        raise HTTPException(502, GUIDE_FAILED)
    written_for = question_hash(question)
    try:
        # Membership and the paper's place in the project are read again: either can change during the call.
        access(db, project_id, actor_id)
        _paper(db, project_id, paper_id)
        row = _own(db, project_id, paper_id, actor_id)
        if row is None:
            row = ProjectPaperGuide(project_id=project_id, paper_id=paper_id, user_id=actor_id,
                                    question_sha256=written_for, guide=guide, model=model)
            db.add(row)
        else:
            row.question_sha256, row.guide, row.model = written_for, guide, model
        try:
            db.flush()
        except IntegrityError:
            # Two guides were asked for at once and the other was stored first: this one replaces it.
            # Or the paper or project went in the meantime, and there is nothing to store it against.
            db.rollback()
            row = _own(db, project_id, paper_id, actor_id)
            if row is None:
                raise HTTPException(404, "Paper not found in this project")
            row.question_sha256, row.guide, row.model = written_for, guide, model
            db.flush()
        db.refresh(row)
        # Stale against the question as it stands now, which may have changed during the call.
        body = _served(row, research_question(db, project_id))
        db.commit()
        return body
    except Exception:
        db.rollback()
        raise


def check(db: Session, project_id, paper_id, actor, request: CheckRequest, llm) -> dict:
    actor_id = actor.id
    access(db, project_id, actor_id)
    if not request.text.strip():
        raise HTTPException(422, "Write an answer first; the check reads it against the paper.")
    paper = _paper(db, project_id, paper_id)
    question = research_question(db, project_id)
    contents = paper_contents(paper)
    raw = str(paper.raw_content) if paper.raw_content else ""
    allowed(db, actor)
    db.commit()
    data, _ = ask_structured(llm, contents, check_prompt(question, request), CheckForLLM)
    result = repair_check(data)
    if result is None:
        raise HTTPException(502, CHECK_FAILED)
    for quote in result["quotes"]:
        found = locate_in(raw, quote["quote"]) if raw else None
        quote["located"] = found
    result["extracted_text"] = bool(raw)
    return result
