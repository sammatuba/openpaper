"""Reading records over HTTP on the guarded disposable cluster."""
import os
import unittest
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4


@unittest.skipUnless(os.environ.get("OPENPAPER_ISOLATED_PG_TEST") == "1", "requires isolated PostgreSQL")
class ReadingPostgresTests(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        from tests.test_mcp_postgres import MCPPostgresTests

        MCPPostgresTests.setUpClass.__func__(cls)
        from app.database.models import ProjectPaperReading

        with cls.engine.begin() as conn:
            ProjectPaperReading.__table__.create(conn)

    @classmethod
    def tearDownClass(cls):
        from tests.test_mcp_postgres import MCPPostgresTests

        MCPPostgresTests.tearDownClass.__func__(cls)

    def seed(self):
        owner, viewer, outsider, project, paper, bare = [uuid4() for _ in range(6)]
        with self.engine.begin() as conn:
            for uid in (owner, viewer, outsider):
                conn.execute(self.text("INSERT INTO users (id,email,auth_provider,provider_user_id,is_active,is_blocked,is_email_verified) VALUES (:u,:e,'google',:e,true,false,true)"), {"u": uid, "e": str(uid) + "@test.invalid"})
            conn.execute(self.text("INSERT INTO project (id,admin_id,title,description) VALUES (:p,:u,'Reading','d')"), {"p": project, "u": owner})
            conn.execute(self.text("INSERT INTO project_role (id,project_id,user_id,role) VALUES (:id,:p,:u,'viewer')"), {"id": uuid4(), "p": project, "u": viewer})
            conn.execute(self.text("INSERT INTO papers (id,user_id,file_url,status,title,raw_content) VALUES (:p,:u,'x','reading','A',:t)"), {"p": paper, "u": owner, "t": "Title\nWe observe a large\neffect of scale.\nLimits."})
            conn.execute(self.text("INSERT INTO papers (id,user_id,file_url,status,title) VALUES (:p,:u,'x','reading','No text')"), {"p": bare, "u": owner})
            for pid in (paper, bare):
                conn.execute(self.text("INSERT INTO project_paper (id,project_id,paper_id) VALUES (:id,:p,:paper)"), {"id": uuid4(), "p": project, "paper": pid})
        return owner, viewer, outsider, project, paper, bare

    def client(self, actor):
        import httpx
        from fastapi import FastAPI

        from app.api.projects.project_reading_api import reading_router
        from app.auth.dependencies import get_required_user
        from app.database.database import get_db

        app = FastAPI()
        app.include_router(reading_router, prefix="/api/projects")
        app.dependency_overrides[get_required_user] = lambda: actor

        def sessions():
            with self.Session() as db:
                yield db

        app.dependency_overrides[get_db] = sessions
        return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")

    def rows(self, project):
        with self.engine.connect() as conn:
            return conn.execute(self.text("SELECT count(*) FROM project_paper_reading WHERE project_id=:p"), {"p": project}).scalar_one()

    async def test_read_save_conditions_and_ownership(self):
        owner, viewer, outsider, project, paper, bare = self.seed()
        actor = SimpleNamespace(id=owner)
        base = f"/api/projects/{project}"
        record = {"answers": {"asks": {"text": "Whether scale helps.", "passages": [{"quote": "We observe", "page": 1}]}}}
        async with self.client(actor) as client:
            first = await client.get(f"{base}/readings/{paper}")
            self.assertEqual(first.status_code, 200, first.text)
            self.assertEqual((first.json()["status"], first.json()["revision"]), ("not_started", 0))
            self.assertEqual(self.rows(project), 0, "a read never creates a row")
            self.assertEqual((await client.get(f"{base}/readings")).json(), {"readings": []})

            body = {"status": "reading", "record": record}
            self.assertEqual((await client.put(f"{base}/readings/{paper}", json=body)).status_code, 428)
            saved = await client.put(f"{base}/readings/{paper}", json=body, headers={"If-Match": first.headers["etag"]})
            self.assertEqual(saved.status_code, 200, saved.text)
            self.assertEqual((saved.json()["revision"], saved.json()["answered"], saved.json()["passages"]), (1, 1, 1))
            stale = await client.put(f"{base}/readings/{paper}", json=body, headers={"If-Match": first.headers["etag"]})
            self.assertEqual(stale.status_code, 412)
            proxied = saved.headers["etag"][:-1] + '-gzip"'
            read = await client.put(f"{base}/readings/{paper}", json={**body, "status": "read"}, headers={"If-Match": "W/" + proxied})
            self.assertEqual(read.status_code, 200, read.text)
            self.assertEqual(read.json()["status"], "read")
            listed = (await client.get(f"{base}/readings")).json()["readings"]
            self.assertEqual([(r["paper_id"], r["status"], r["answered"]) for r in listed], [(str(paper), "read", 1)])
            self.assertNotIn("record", listed[0])

            bad = await client.put(f"{base}/readings/{paper}", json={"status": "read", "record": {"answers": {"asks": {"text": "x" * 4001}}}}, headers={"If-Match": read.headers["etag"]})
            self.assertEqual(bad.status_code, 422)

            # A viewer keeps their own record and never sees the owner's.
            actor.id = viewer
            mine = await client.get(f"{base}/readings/{paper}")
            self.assertEqual((mine.json()["status"], mine.json()["revision"]), ("not_started", 0))
            self.assertNotIn("Whether scale", mine.text)
            viewer_saved = await client.put(f"{base}/readings/{paper}", json=body, headers={"If-Match": mine.headers["etag"]})
            self.assertEqual(viewer_saved.status_code, 200, viewer_saved.text)
            self.assertEqual(self.rows(project), 2)

            actor.id = outsider
            self.assertEqual((await client.get(f"{base}/readings")).status_code, 404)
            self.assertEqual((await client.get(f"{base}/readings/{paper}")).status_code, 404)
            self.assertEqual((await client.put(f"{base}/readings/{paper}", json=body, headers={"If-Match": first.headers["etag"]})).status_code, 404)

            actor.id = owner
            self.assertEqual((await client.get(f"{base}/readings/{uuid4()}")).status_code, 404)

            # Removed from the project: kept, not served; back again: served.
            with self.engine.begin() as conn:
                conn.execute(self.text("DELETE FROM project_paper WHERE project_id=:p AND paper_id=:paper"), {"p": project, "paper": paper})
            self.assertEqual((await client.get(f"{base}/readings/{paper}")).status_code, 404)
            self.assertEqual((await client.get(f"{base}/readings")).json(), {"readings": []})
            self.assertEqual(self.rows(project), 2)
            with self.engine.begin() as conn:
                conn.execute(self.text("INSERT INTO project_paper (id,project_id,paper_id) VALUES (:id,:p,:paper)"), {"id": uuid4(), "p": project, "paper": paper})
            back = await client.get(f"{base}/readings/{paper}")
            self.assertEqual((back.json()["status"], back.json()["revision"]), ("read", 2))

        with self.engine.begin() as conn:
            conn.execute(self.text("DELETE FROM project_paper WHERE project_id=:p"), {"p": project})
            conn.execute(self.text("DELETE FROM project WHERE id=:p"), {"p": project})
        self.assertEqual(self.rows(project), 0, "records go with the project")

    def test_a_save_answers_with_its_own_revision_when_another_lands_right_after(self):
        from app.schemas.reading import SaveReading
        from app.services import reading as service

        owner, viewer, outsider, project, paper, bare = self.seed()
        body = lambda text: SaveReading.model_validate({"status": "reading", "record": {"answers": {"asks": {"text": text}}}})
        with self.Session() as first, self.Session() as second:
            commit = first.commit

            def commit_then_another_tab_saves():
                commit()
                service.save(second, project, paper, owner, body("From tab B"), service.etag(project, paper, 1))

            first.commit = commit_then_another_tab_saves
            answer = service.save(first, project, paper, owner, body("From tab A"), service.etag(project, paper, 0))
        self.assertEqual(answer["revision"], 1, "tab A is told its own revision, so its next save is refused")
        self.assertEqual(answer["record"]["answers"]["asks"]["text"], "From tab A")
        with self.engine.connect() as conn:
            self.assertEqual(conn.execute(self.text("SELECT revision FROM project_paper_reading WHERE paper_id=:p"), {"p": paper}).scalar_one(), 2)

    async def test_locate(self):
        owner, viewer, outsider, project, paper, bare = self.seed()
        actor = SimpleNamespace(id=viewer)
        url = f"/api/projects/{project}/investigation/sources"
        async with self.client(actor) as client:
            found = await client.post(f"{url}/{paper}/locate", json={"quote": "a large effect of scale"})
            self.assertEqual(found.status_code, 200, found.text)
            self.assertEqual((found.json()["start_line"], found.json()["end_line"], found.json()["occurrences"]), (2, 3, 1))
            self.assertEqual((await client.post(f"{url}/{paper}/locate", json={"quote": "not there"})).status_code, 404)
            self.assertEqual((await client.post(f"{url}/{bare}/locate", json={"quote": "anything"})).status_code, 404)
            self.assertEqual((await client.post(f"{url}/{uuid4()}/locate", json={"quote": "Title"})).status_code, 404)
            self.assertEqual((await client.post(f"{url}/{paper}/locate", json={"quote": ""})).status_code, 422)
            actor.id = outsider
            self.assertEqual((await client.post(f"{url}/{paper}/locate", json={"quote": "Title"})).status_code, 404)

    def test_migration_upgrade_downgrade_upgrade(self):
        import importlib.util

        from alembic.migration import MigrationContext
        from alembic.operations import Operations
        from sqlalchemy import create_engine

        schema = "reading_migration_" + uuid4().hex
        with self.admin.begin() as conn:
            conn.execute(self.text("CREATE SCHEMA " + schema))
        engine = create_engine(self.admin.url, connect_args={"options": "-csearch_path=" + schema})
        try:
            path = Path(__file__).resolve().parents[1] / "migrations/versions/2026_11_29_1200_project_reading.py"
            spec = importlib.util.spec_from_file_location("reading_migration_test", path)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            self.assertEqual((module.revision, module.down_revision), ("project_reading_01", "research_core_01"))
            exists = self.text("SELECT to_regclass('project_paper_reading') IS NOT NULL")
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
