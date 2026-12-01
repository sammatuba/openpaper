"""A reader's own reading records in a project, and locating a selected quotation.

Every member, viewers included, reads and writes only their own records.
"""
from uuid import UUID

from fastapi import APIRouter, Depends, Header
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.auth.dependencies import get_required_user
from app.database.database import get_db
from app.schemas.reading import LocateQuote, SaveReading
from app.schemas.reading_companion import CheckRequest
from app.schemas.user import CurrentUser
from app.services import reading as service
from app.services import reading_companion as companion

reading_router = APIRouter(prefix="/{project_id}")
PRIVATE = {"Cache-Control": "private, no-store"}


def answer(project_id, paper_id, body):
    return JSONResponse(
        body, headers={**PRIVATE, "ETag": service.etag(project_id, paper_id, body["revision"])}
    )


@reading_router.get("/readings")
def list_readings(project_id: UUID, db: Session = Depends(get_db), actor: CurrentUser = Depends(get_required_user)):
    return JSONResponse({"readings": service.list_readings(db, project_id, actor.id)}, headers=PRIVATE)


@reading_router.get("/readings/{paper_id}")
def get_reading(project_id: UUID, paper_id: UUID, db: Session = Depends(get_db), actor: CurrentUser = Depends(get_required_user)):
    return answer(project_id, paper_id, service.get_reading(db, project_id, paper_id, actor.id))


@reading_router.put("/readings/{paper_id}")
def put_reading(
    project_id: UUID,
    paper_id: UUID,
    request: SaveReading,
    if_match: str | None = Header(None),
    db: Session = Depends(get_db),
    actor: CurrentUser = Depends(get_required_user),
):
    return answer(project_id, paper_id, service.save(db, project_id, paper_id, actor.id, request, if_match))


def companion_llm():
    """The model client the companion asks. A dependency so tests can stand a fake in for it."""
    from app.llm.operations import operations

    return operations


@reading_router.get("/readings/{paper_id}/guide")
def get_guide(project_id: UUID, paper_id: UUID, db: Session = Depends(get_db), actor: CurrentUser = Depends(get_required_user)):
    return JSONResponse(companion.get_guide(db, project_id, paper_id, actor.id), headers=PRIVATE)


@reading_router.post("/readings/{paper_id}/guide")
def write_guide(
    project_id: UUID,
    paper_id: UUID,
    db: Session = Depends(get_db),
    actor: CurrentUser = Depends(get_required_user),
    llm=Depends(companion_llm),
):
    return JSONResponse(companion.write_guide(db, project_id, paper_id, actor, llm), headers=PRIVATE)


@reading_router.post("/readings/{paper_id}/check")
def check_answer(
    project_id: UUID,
    paper_id: UUID,
    request: CheckRequest,
    db: Session = Depends(get_db),
    actor: CurrentUser = Depends(get_required_user),
    llm=Depends(companion_llm),
):
    return JSONResponse(companion.check(db, project_id, paper_id, actor, request, llm), headers=PRIVATE)


@reading_router.post("/investigation/sources/{paper_id}/locate")
def locate_quote(
    project_id: UUID,
    paper_id: UUID,
    request: LocateQuote,
    db: Session = Depends(get_db),
    actor: CurrentUser = Depends(get_required_user),
):
    return JSONResponse(service.locate(db, project_id, paper_id, actor.id, request.quote), headers=PRIVATE)
