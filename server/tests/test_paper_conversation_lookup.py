"""Empty chat history and an inaccessible paper have different meanings to the reader."""
import asyncio
import json
import unittest
from unittest.mock import Mock, patch
from uuid import uuid4

from app.api import paper_api


class PaperConversationLookupTests(unittest.TestCase):
    def lookup(self, *, accessible=True, allow_empty=False, conversations=None):
        with patch.object(paper_api.paper_crud, "get", return_value=Mock() if accessible else None), patch.object(
            paper_api.conversation_crud, "get_document_conversations", return_value=conversations or []
        ) as lookup:
            response = asyncio.run(paper_api.get_mru_paper_conversation(str(uuid4()), Mock(), Mock(), allow_empty))
            if not accessible:
                lookup.assert_not_called()
        return response.status_code, json.loads(response.body)

    def test_empty_history_for_reader(self):
        self.assertEqual(self.lookup(allow_empty=True), (200, {"id": None}))

    def test_missing_paper_remains_inaccessible(self):
        self.assertEqual(self.lookup(accessible=False, allow_empty=True)[0], 404)

    def test_existing_clients_keep_empty_history_status(self):
        self.assertEqual(self.lookup()[0], 404)

    def test_existing_conversation_is_returned(self):
        item = Mock()
        item.to_dict.return_value = {"id": "existing"}
        self.assertEqual(self.lookup(allow_empty=True, conversations=[item]), (200, {"id": "existing"}))
