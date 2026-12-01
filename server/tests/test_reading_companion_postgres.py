"""The reading companion over HTTP on the guarded disposable cluster, with a fake model."""
import json
import os
import unittest
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

TEXT = "Title\nWe observe a large\neffect of scale.\nLimits remain."


class FakeModel:
    """Stands in for the model client: answers with what it was given, and records what it was asked."""

    def __init__(self, answer=None, fail=False):
        self.answer, self.fail, self.asked = answer, fail, []

    def generate_content(self, contents, schema=None, **_):
        self.asked.append({"contents": contents, "schema": schema})
        if self.fail:
            raise RuntimeError("model down")
        return SimpleNamespace(text=json.dumps(self.answer) if not isinstance(self.answer, str) else self.answer, model="fake-model-1")


GUIDE = {key: {"prompt": f"About {key}?", "where": "Section 2, page 3"} for key in ("asks", "did", "observed", "concludes", "leaves_open", "bears")}


@unittest.skipUnless(os.environ.get("OPENPAPER_ISOLATED_PG_TEST") == "1", "requires isolated PostgreSQL")
class ReadingCompanionPostgresTests(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        from tests.test_mcp_postgres import MCPPostgresTests

        MCPPostgresTests.setUpClass.__func__(cls)
        from app.database.models import ProjectInvestigation, ProjectPaperGuide, ProjectPaperReading

        with cls.engine.begin() as conn:
            for table in (ProjectInvestigation.__table__, ProjectPaperReading.__table__, ProjectPaperGuide.__table__):
                table.create(conn, checkfirst=True)

    @classmethod
    def tearDownClass(cls):
        from tests.test_mcp_postgres import MCPPostgresTests

        MCPPostgresTests.tearDownClass.__func__(cls)

    def setUp(self):
        from unittest import mock

        from app.services import reading_companion

        reading_companion._calls.clear()
        # The plan's weekly allowance is drafting's check, tested with drafting; here it is recorded.
        # A refusal from it is a 429 before the model, as test_the_plan_allowance_is_checked_first shows.
        self.quota = mock.patch("app.services.investigation_drafting.quota").start()
        self.addCleanup(mock.patch.stopall)

    def seed(self, question="Does scale help?"):
        owner, viewer, outsider, project, paper, bare = [uuid4() for _ in range(6)]
        with self.engine.begin() as conn:
            for uid in (owner, viewer, outsider):
                conn.execute(self.text("INSERT INTO users (id,email,auth_provider,provider_user_id,is_active,is_blocked,is_email_verified) VALUES (:u,:e,'google',:e,true,false,true)"), {"u": uid, "e": str(uid) + "@test.invalid"})
            conn.execute(self.text("INSERT INTO project (id,admin_id,title,description) VALUES (:p,:u,'Companion','d')"), {"p": project, "u": owner})
            conn.execute(self.text("INSERT INTO project_role (id,project_id,user_id,role) VALUES (:id,:p,:u,'viewer')"), {"id": uuid4(), "p": project, "u": viewer})
            conn.execute(self.text("INSERT INTO papers (id,user_id,file_url,status,title,raw_content) VALUES (:p,:u,'x','reading','A',:t)"), {"p": paper, "u": owner, "t": TEXT})
            conn.execute(self.text("INSERT INTO papers (id,user_id,file_url,status,title) VALUES (:p,:u,'x','reading','No text')"), {"p": bare, "u": owner})
            for pid in (paper, bare):
                conn.execute(self.text("INSERT INTO project_paper (id,project_id,paper_id) VALUES (:id,:p,:paper)"), {"id": uuid4(), "p": project, "paper": pid})
        self.set_question(project, question)
        return owner, viewer, outsider, project, paper, bare

    def set_question(self, project, question):
        from app.schemas.investigation import InvestigationDocument

        document = InvestigationDocument().model_dump(mode="json")
        document["case"]["question"] = question
        with self.engine.begin() as conn:
            conn.execute(self.text("DELETE FROM project_investigations WHERE project_id=:p"), {"p": project})
            conn.execute(self.text("INSERT INTO project_investigations (project_id,schema_version,revision,document) VALUES (:p,1,1,CAST(:d AS jsonb))"), {"p": project, "d": json.dumps(document)})

    def client(self, actor, model):
        import httpx
        from fastapi import FastAPI

        from app.api.projects.project_reading_api import companion_llm, reading_router
        from app.auth.dependencies import get_required_user
        from app.database.database import get_db

        app = FastAPI()
        app.include_router(reading_router, prefix="/api/projects")
        app.dependency_overrides[get_required_user] = lambda: actor
        app.dependency_overrides[companion_llm] = lambda: model

        def sessions():
            with self.Session() as db:
                yield db

        app.dependency_overrides[get_db] = sessions
        return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")

    def guides(self, project):
        with self.engine.connect() as conn:
            return conn.execute(self.text("SELECT count(*) FROM project_paper_guide WHERE project_id=:p"), {"p": project}).scalar_one()

    async def test_guide_is_written_on_request_stored_per_reader_and_stale_when_the_question_changes(self):
        owner, viewer, outsider, project, paper, bare = self.seed()
        actor, model = SimpleNamespace(id=owner), FakeModel(GUIDE)
        url = f"/api/projects/{project}/readings/{paper}/guide"
        async with self.client(actor, model) as client:
            self.assertEqual((await client.get(url)).status_code, 404)
            self.assertEqual(model.asked, [], "a GET never calls the model")

            written = await client.post(url)
            self.assertEqual(written.status_code, 200, written.text)
            body = written.json()
            self.assertEqual(body["guide"]["questions"]["observed"], {"prompt": "About observed?", "where": "Section 2, page 3"})
            self.assertEqual((body["stale"], body["model"]), (False, "fake-model-1"))
            self.assertEqual(written.headers["cache-control"], "private, no-store")
            asked = model.asked[0]["contents"]
            self.assertIn("Does scale help?", asked[-1].text)
            # No PDF stored for this paper: the model reads its extracted text.
            self.assertIn("We observe a large", asked[0].text)

            self.assertEqual((await client.get(url)).json()["guide"], body["guide"])
            model.answer = {**GUIDE, "asks": {"prompt": "Rewritten?", "where": ""}}
            await client.post(url)
            self.assertEqual((await client.get(url)).json()["guide"]["questions"]["asks"]["prompt"], "Rewritten?")
            self.assertEqual(self.guides(project), 1, "a second guide replaces the first")
            # Edited while the guide was being written: the answer says it is already stale.
            original = model.generate_content

            def edit_during_call(*a, **k):
                self.set_question(project, "Edited during the call?")
                return original(*a, **k)

            model.generate_content = edit_during_call
            self.assertTrue((await client.post(url)).json()["stale"])
            model.generate_content = original
            self.set_question(project, "Does scale help?")
            model.answer = {**GUIDE, "asks": {"prompt": "Rewritten?", "where": ""}}
            await client.post(url)

            self.set_question(project, "Does   scale help?")
            self.assertFalse((await client.get(url)).json()["stale"], "spacing alone is not a new question")
            self.set_question(project, "Does scale hurt?")
            self.assertTrue((await client.get(url)).json()["stale"])

            # Each reader has their own; an outsider and a paper outside the project have none.
            actor.id = viewer
            self.assertEqual((await client.get(url)).status_code, 404)
            model.answer = {**GUIDE, "asks": {"prompt": "The viewer's?", "where": ""}}
            self.assertEqual((await client.post(url)).status_code, 200)
            actor.id = owner
            self.assertEqual((await client.get(url)).json()["guide"]["questions"]["asks"]["prompt"], "Rewritten?", "another reader's guide leaves this one as it was")
            actor.id = viewer
            self.assertEqual((await client.get(url)).json()["guide"]["questions"]["asks"]["prompt"], "The viewer's?")
            actor.id = outsider
            self.assertEqual((await client.get(url)).status_code, 404)
            self.assertEqual((await client.post(url)).status_code, 404)
            actor.id = owner
            self.assertEqual((await client.post(f"/api/projects/{project}/readings/{uuid4()}/guide")).status_code, 404)

        with self.engine.begin() as conn:
            conn.execute(self.text("DELETE FROM project_paper WHERE project_id=:p"), {"p": project})
            conn.execute(self.text("DELETE FROM project_investigations WHERE project_id=:p"), {"p": project})
            conn.execute(self.text("DELETE FROM project WHERE id=:p"), {"p": project})
        self.assertEqual(self.guides(project), 0, "guides go with the project")

    async def test_guide_failures_store_nothing(self):
        owner, viewer, outsider, project, paper, bare = self.seed()
        actor = SimpleNamespace(id=owner)
        url = f"/api/projects/{project}/readings/{paper}/guide"
        for model in (FakeModel(fail=True), FakeModel("not json at all"), FakeModel({"asks": {"prompt": " "}})):
            async with self.client(actor, model) as client:
                failed = await client.post(url)
                self.assertEqual(failed.status_code, 502, failed.text)
                self.assertIn("could not be written", failed.json()["detail"])
        self.assertEqual(self.guides(project), 0)
        async with self.client(actor, FakeModel(GUIDE)) as client:
            none = await client.post(f"/api/projects/{project}/readings/{bare}/guide")
            self.assertEqual(none.status_code, 409)
            self.assertIn("no readable text", none.json()["detail"])

    async def test_check_locates_every_quotation_and_stores_nothing(self):
        owner, viewer, outsider, project, paper, bare = self.seed()
        model = FakeModel({
            "quotes": [
                {"quote": "a large effect of scale", "note": "Supports it."},
                {"quote": "Scale has no effect at all.", "note": "Invented."},
            ],
            "not_settled": "The paper does not say how large.",
            "wording": "They observe a large effect of scale.",
            "follow_up": "Which table? And then?",
        })
        actor = SimpleNamespace(id=viewer)
        url = f"/api/projects/{project}/readings/{paper}/check"
        body = {"question": "observed", "text": "Scale helps a lot.", "passages": [{"quote": "We observe", "page": 1}]}
        async with self.client(actor, model) as client:
            checked = await client.post(url, json=body)
            self.assertEqual(checked.status_code, 200, checked.text)
            result = checked.json()
            located = [q["located"] for q in result["quotes"]]
            self.assertEqual((located[0]["start_line"], located[0]["end_line"]), (2, 3))
            self.assertIsNone(located[1], "a quotation the paper does not hold is never given lines")
            self.assertEqual(result["follow_up"], "Which table?")
            self.assertTrue(result["extracted_text"])
            self.assertIn("<answer>\nScale helps a lot.\n</answer>", model.asked[0]["contents"][-1].text)
            with self.engine.connect() as conn:
                self.assertEqual(conn.execute(self.text("SELECT count(*) FROM project_paper_reading WHERE project_id=:p"), {"p": project}).scalar_one(), 0)

            self.assertEqual((await client.post(url, json={**body, "text": "   "})).status_code, 422)
            self.assertEqual((await client.post(url, json={**body, "question": "other"})).status_code, 422)
            actor.id = outsider
            self.assertEqual((await client.post(url, json=body)).status_code, 404)

        async with self.client(SimpleNamespace(id=owner), FakeModel(fail=True)) as client:
            failed = await client.post(url, json=body)
            self.assertEqual(failed.status_code, 502)
            self.assertIn("could not be made", failed.json()["detail"])

    async def test_check_on_a_pdf_without_extracted_text_locates_nothing(self):
        from unittest import mock

        owner, viewer, outsider, project, paper, bare = self.seed()
        with self.engine.begin() as conn:
            conn.execute(self.text("UPDATE papers SET s3_object_key='k.pdf' WHERE id=:p"), {"p": bare})
        model = FakeModel({"quotes": [{"quote": "Anything at all.", "note": "n"}], "not_settled": "s", "wording": "w", "follow_up": ""})
        with mock.patch("app.services.reading_companion.s3_service.download_bytes", return_value=b"%PDF-1.4 scanned"):
            async with self.client(SimpleNamespace(id=owner), model) as client:
                checked = await client.post(f"/api/projects/{project}/readings/{bare}/check", json={"question": "asks", "text": "Whether X."})
        self.assertEqual(checked.status_code, 200, checked.text)
        self.assertFalse(checked.json()["extracted_text"])
        self.assertEqual([q["located"] for q in checked.json()["quotes"]], [None])
        self.assertEqual(model.asked[0]["contents"][0].mime_type, "application/pdf", "the scanned PDF itself goes to the model")

    async def test_companion_calls_are_capped_per_reader(self):
        import collections
        import time

        from app.services import reading_companion

        owner, viewer, outsider, project, paper, bare = self.seed()
        url = f"/api/projects/{project}/readings/{paper}/check"
        body = {"question": "asks", "text": "Whether X."}
        model = FakeModel({"quotes": [], "not_settled": "s", "wording": "w", "follow_up": ""})
        reading_companion._calls[str(owner)] = collections.deque([time.monotonic()] * reading_companion.CALLS_PER_HOUR)
        async with self.client(SimpleNamespace(id=owner), model) as client:
            self.assertEqual((await client.post(url, json=body)).status_code, 429)
            self.assertEqual((await client.post(f"/api/projects/{project}/readings/{paper}/guide")).status_code, 429)
        self.assertEqual(model.asked, [], "a refused call never reaches the model")
        async with self.client(SimpleNamespace(id=viewer), model) as client:
            self.assertEqual((await client.post(url, json=body)).status_code, 200, "the cap is per reader")

    def test_a_guide_stored_meanwhile_is_replaced_and_a_vanished_paper_is_404(self):
        from unittest import mock

        from fastapi import HTTPException

        from app.services import reading_companion as service

        owner, viewer, outsider, project, paper, bare = self.seed()
        with self.Session() as db:
            service.write_guide(db, project, paper, SimpleNamespace(id=owner), FakeModel(GUIDE))
        real = service._own
        calls = {"n": 0}

        def first_misses(*a, **k):
            calls["n"] += 1
            return None if calls["n"] == 1 else real(*a, **k)

        newer = {**GUIDE, "asks": {"prompt": "Raced?", "where": ""}}
        with self.Session() as db, mock.patch.object(service, "_own", side_effect=first_misses):
            body = service.write_guide(db, project, paper, SimpleNamespace(id=owner), FakeModel(newer))
        self.assertEqual(body["guide"]["questions"]["asks"]["prompt"], "Raced?")
        self.assertEqual(self.guides(project), 1)

        # The paper leaves the project during the call: nothing is stored, and the reader gets 404.
        with self.engine.begin() as conn:
            conn.execute(self.text("UPDATE papers SET raw_content='Some text' WHERE id=:p"), {"p": bare})
        model = FakeModel(GUIDE)
        original = model.generate_content

        def remove_then_answer(*a, **k):
            with self.engine.begin() as conn:
                conn.execute(self.text("DELETE FROM project_paper WHERE project_id=:p AND paper_id=:paper"), {"p": project, "paper": bare})
            return original(*a, **k)

        model.generate_content = remove_then_answer
        with self.Session() as db:
            with self.assertRaises(HTTPException) as raised:
                service.write_guide(db, project, bare, SimpleNamespace(id=owner), model)
        self.assertEqual(raised.exception.status_code, 404)
        with self.engine.connect() as conn:
            self.assertEqual(conn.execute(self.text("SELECT count(*) FROM project_paper_guide WHERE paper_id=:p"), {"p": bare}).scalar_one(), 0)

    async def test_the_plan_allowance_is_checked_first(self):
        from fastapi import HTTPException

        owner, viewer, outsider, project, paper, bare = self.seed()
        model = FakeModel(GUIDE)
        self.quota.side_effect = HTTPException(429, "Chat credits exhausted; manual drafting remains available")
        async with self.client(SimpleNamespace(id=owner), model) as client:
            self.assertEqual((await client.post(f"/api/projects/{project}/readings/{paper}/guide")).status_code, 429)
            self.assertEqual((await client.post(f"/api/projects/{project}/readings/{paper}/check", json={"question": "asks", "text": "x"})).status_code, 429)
        self.assertEqual(model.asked, [])
        self.assertEqual([call.args[1].id for call in self.quota.call_args_list], [owner, owner])

    def test_migration_upgrade_downgrade_upgrade(self):
        import importlib.util

        from alembic.migration import MigrationContext
        from alembic.operations import Operations
        from sqlalchemy import create_engine

        schema = "guide_migration_" + uuid4().hex
        with self.admin.begin() as conn:
            conn.execute(self.text("CREATE SCHEMA " + schema))
        engine = create_engine(self.admin.url, connect_args={"options": "-csearch_path=" + schema})
        try:
            path = Path(__file__).resolve().parents[1] / "migrations/versions/2026_11_30_1200_project_reading_guide.py"
            spec = importlib.util.spec_from_file_location("guide_migration_test", path)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            self.assertEqual((module.revision, module.down_revision), ("project_reading_02", "project_reading_01"))
            exists = self.text("SELECT to_regclass('project_paper_guide') IS NOT NULL")
            with engine.begin() as conn:
                for table in ("users", "papers", "project"):
                    conn.execute(self.text(f"CREATE TABLE {table} (id uuid PRIMARY KEY)"))
                with Operations.context(MigrationContext.configure(conn)):
                    module.upgrade()
                    self.assertTrue(conn.execute(exists).scalar_one())
                    module.downgrade()
                    self.assertFalse(conn.execute(exists).scalar_one())
                    module.upgrade()
                    self.assertTrue(conn.execute(exists).scalar_one())
        finally:
            engine.dispose()
            with self.admin.begin() as conn:
                conn.execute(self.text("DROP SCHEMA " + schema + " CASCADE"))


if __name__ == "__main__":
    unittest.main()
