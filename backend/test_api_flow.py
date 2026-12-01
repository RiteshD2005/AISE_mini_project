"""API smoke tests for the requested create/analyze/edit/history/export flow.

Run with: python -m unittest test_api_flow.py
Gemini itself is not mocked in the application. This test substitutes its response
only to verify the REST and persistence workflow without spending API quota.
"""

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import app as application
import database


SAMPLE_ANALYSIS = {
    "category": "Functional",
    "classification_explanation": "Describes system behavior.",
    "priority": "Should Have",
    "priority_reasoning": "Useful after core account flows are complete.",
    "importance": "Medium",
    "ambiguity_status": "Ambiguous",
    "ambiguity_explanation": "The completion time is not defined.",
    "recommendations": ["Specify an acceptable response time."],
    "improved_requirement": "The system shall display the course list within 2 seconds.",
}


class RequirementFlowTest(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        database.DB_PATH = Path(self.temp_dir.name) / "test.db"
        database.init_db()
        self.client = application.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_create_analyze_save_edit_history_export(self):
        project_response = self.client.post("/api/projects", json={
            "project_name": "Flow test project", "description": "Temporary smoke test"
        })
        self.assertEqual(project_response.status_code, 201)
        project_id = project_response.get_json()["project_id"]

        with patch.object(application, "analyze_requirement", return_value=SAMPLE_ANALYSIS):
            analyzed = self.client.post("/api/analyze", json={"title": "Course list", "description": "Show students their available courses."})
        self.assertEqual(analyzed.status_code, 200)
        self.assertEqual(analyzed.get_json()["results"][0]["analysis"]["category"], "Functional")

        saved = self.client.post("/api/requirements", json={
            "project_id": project_id, "title": "Course list",
            "description": "Show students their available courses.", "analysis": SAMPLE_ANALYSIS
        })
        self.assertEqual(saved.status_code, 201)
        requirement = saved.get_json()
        requirement_id = requirement["requirement_id"]
        self.assertEqual(requirement["priority"], "Should Have")

        edited = self.client.put(f"/api/requirements/{requirement_id}", json={
            "project_id": project_id, "title": "Course list", "description": "Show courses within 2 seconds."
        })
        self.assertEqual(edited.status_code, 200)
        history = self.client.get(f"/api/requirements/{requirement_id}/history")
        self.assertEqual(history.status_code, 200)
        self.assertEqual(history.get_json()[0]["old_description"], "Show students their available courses.")

        csv_response = self.client.get("/api/reports/requirements.csv")
        self.assertEqual(csv_response.status_code, 200)
        self.assertIn(b"REQ-", csv_response.data)
        self.assertIn(b"Improved requirement", csv_response.data)

        filtered = self.client.get("/api/requirements?project_id=" + str(project_id) + "&category=Functional")
        self.assertEqual(len(filtered.get_json()), 1)
        self.assertEqual(self.client.delete(f"/api/requirements/{requirement_id}").status_code, 204)
        self.assertEqual(self.client.delete(f"/api/projects/{project_id}").status_code, 204)

    def test_missing_gemini_key_is_not_reported_as_success(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "your_gemini_api_key_here"}):
            self.assertFalse(self.client.get("/api/health").get_json()["gemini_configured"])
            response = self.client.post("/api/analyze", json={"title": "Test", "description": "Test description"})
        self.assertEqual(response.status_code, 503)
        self.assertIn("API key", response.get_json()["error"])


if __name__ == "__main__":
    unittest.main()
