import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException
from app.api.projects.project_investigation_api import check_connection, preview_import
from app.schemas.investigation import ConnectionCheck, InvestigationDocument


class ConnectionTests(unittest.TestCase):
    def setUp(self):
        self.project = uuid4()
        self.actor = SimpleNamespace(id=uuid4())
        self.request = ConnectionCheck(claim="Different reviewers catch different errors.", finding="Joint misses",
                                       observation="Two reviewers missed the same omission.", relation="qualifies",
                                       reasoning="The shared brief might explain both misses.")

    def test_check_uses_only_authored_context_and_preserves_access_gate(self):
        question = "Would independently worded briefs change the joint misses?"
        with patch("app.services.investigation.access") as access, patch("app.services.reading_companion.allowed") as allowed, patch("app.services.investigation_drafting.client") as client:
            client.return_value.generate_content.return_value = SimpleNamespace(text=json.dumps({"question": question}))
            result = check_connection(self.project, self.request, None, self.actor)
            self.assertEqual(json.loads(result.body), {"question": question})
            access.assert_called_once_with(None, self.project, self.actor.id, write=True)
            allowed.assert_called_once_with(None, self.actor)
            contents = client.return_value.generate_content.call_args.kwargs["contents"]
            self.assertEqual(len(contents), 1)
            self.assertIn(self.request.reasoning, contents[0].text)
            access.side_effect = HTTPException(403)
            with self.assertRaises(HTTPException):
                check_connection(self.project, self.request, None, self.actor)
            self.assertEqual(client.call_count, 1)

    def test_bad_model_response_can_be_handled_without_a_document_write(self):
        with patch("app.services.investigation.access"), patch("app.services.reading_companion.allowed"), patch("app.services.investigation_drafting.client") as client:
            client.return_value.generate_content.return_value = SimpleNamespace(text="{}")
            with self.assertRaises(HTTPException) as error:
                check_connection(self.project, self.request, None, self.actor)
            self.assertEqual(error.exception.status_code, 503)

    def test_import_remaps_card_positions(self):
        claim = str(uuid4())
        position = {"x": 260, "y": 94}
        doc = InvestigationDocument.model_validate({"claims": [{"id": claim, "statement": "Claim"}], "positions": {
            "claim:"+claim: position, "paper:"+str(uuid4()): position, "question:question": position}})
        with patch("app.services.investigation.access"):
            result = preview_import(self.project, {"format": "openpaper/investigation-bundle", "version": 1,
                                    "document": doc.model_dump(mode="json")}, None, self.actor)
        imported = json.loads(result.body)["document"]
        self.assertEqual(imported["positions"], {"claim:"+imported["claims"][0]["id"]: position, "question:question": position})
