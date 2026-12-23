"""Local regression checks. No downloaded weights, camera, or real images required."""
import io
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image
import medgemma_server as server


class CameraTests(unittest.TestCase):
    def test_quick_view_uses_same_guards_and_needs_no_medgemma(self):
        with patch.object(server, "quick_review", return_value={"view":"uncertain"}) as review:
            self.assertEqual(self.client.post("/quick", content=self.frame).status_code, 403)
            response = self.client.post("/quick", headers=self.headers, content=self.frame)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["view"], "uncertain")
            self.assertTrue(response.json()["researchOnly"])
            self.assertIn("no-store", response.headers["cache-control"])
            review.assert_called_once()

    def setUp(self):
        self.client = TestClient(server.app, base_url=server.ORIGIN)
        self.headers = {"origin": server.ORIGIN, "x-deidentified": "yes",
                        "content-type": "image/jpeg"}
        frame = io.BytesIO()
        Image.new("RGB", (48, 32), "blue").save(frame, "JPEG")
        self.frame = frame.getvalue()

    def post(self):
        return self.client.post("/analyze", headers=self.headers, content=self.frame)

    def test_frame_guards(self):
        self.assertEqual(self.post().status_code, 503)
        for field, value, code in [("origin", "https://example.org", 403),
                                   ("x-deidentified", "no", 403),
                                   ("content-type", "text/plain", 415)]:
            with patch.dict(self.headers, {field: value}):
                self.assertEqual(self.post().status_code, code)
        self.frame = b"invalid"
        self.assertEqual(self.post().status_code, 400)
        self.frame = bytes(server.LIMIT + 1)
        self.assertEqual(self.post().status_code, 413)

    def test_guide(self):
        headers = {"origin":server.ORIGIN}
        with patch.object(server,"state","Ready"), patch("guide_selection.select_line",return_value=1) as select:
            self.assertEqual(self.client.post("/guide",json={"topic":"QA07"}).status_code,403)
            self.assertEqual(self.client.post("/guide",headers=headers,json={"photo":"bad"}).status_code,400)
            self.assertEqual(self.client.post("/guide",headers=headers,json={"topic":"QA07"}).json(),{"index":1})
            select.assert_called_once()

    @patch.object(server,"dictionary_review",return_value={"research_only":True})
    def test_review_guards(self,pilot):
        def review():
            return self.client.post("/review", headers=self.headers, content=self.frame)
        with patch.object(server, "state", "Ready"), patch("local_region.check_view") as check, \
                patch("local_region.locate") as locate, patch.object(server, "infer") as infer:
            check.return_value = "rejected"
            self.assertEqual(review().status_code, 422)
            infer.assert_not_called()
            check.return_value = "accepted"
            infer.return_value = "View: oral\nFraming: partial\nLocation: tongue\nFinding: visible"
            self.assertIsNone(review().json()["region"])
            locate.assert_not_called()
            check.return_value = "uncertain"
            infer.return_value = infer.return_value.replace("partial","complete")
            self.assertTrue(review().json()["pilot"]["research_only"])
            locate.assert_not_called()
            infer.return_value = "View: nonoral"
            self.assertEqual(review().status_code, 422)

    def test_local_scan(self):
        self.assertEqual(server.descriptive_only("Bright lighting. No obvious abnormalities are visible."), "Bright lighting.")
        with patch.object(server, "state", "Ready"), patch.object(server, "infer", return_value="Blue frame") as infer:
            response = self.post()
            self.assertEqual(response.status_code, 200)
            self.assertIn("no-store", response.headers["cache-control"])
            self.assertTrue(response.json()["researchOnly"])
            self.assertEqual(response.json()["description"], "Blue frame")
            self.assertEqual(infer.call_args.args[0].size, (48, 32))
            with server.lock:
                self.assertEqual(self.post().status_code, 409)
            infer.assert_called_once()


if __name__ == "__main__":
    unittest.main()
