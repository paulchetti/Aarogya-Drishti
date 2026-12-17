"""Loopback ONNX evaluation worker. Never produces a clinical report."""
import base64
import hashlib
import io
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

ROOT = Path(__file__).resolve().parent / "artifacts"
MODEL = (ROOT / "oral_screening.onnx").read_bytes()
LABELS = json.loads((ROOT / "labels.json").read_text())
VERSION = "baseline-" + hashlib.sha256(MODEL + json.dumps(LABELS).encode()).hexdigest()[:16]
SESSION = ort.InferenceSession(MODEL, providers=["CPUExecutionProvider"])
if SESSION.get_inputs()[0].shape != [1, 3, 128, 128] or SESSION.get_outputs()[0].shape != [1, len(LABELS)]:
    raise RuntimeError("Unexpected model dimensions")


def evaluate(payload):
    if payload["task"] != "research_evaluation":
        raise ValueError()
    header, data = payload["imageDataUrl"].split(",", 1)
    if header.lower() not in {"data:image/" + fmt + ";base64" for fmt in ("jpeg", "jpg", "png", "webp")}:
        raise ValueError()
    raw = base64.b64decode(data, validate=True)
    if len(raw) > 8 * 1024 * 1024:
        raise ValueError()
    with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as im:
        if im.width * im.height > 16000000:
            raise ValueError()
        rgb = im.convert("RGB").resize((128, 128), Image.Resampling.BILINEAR)
        pixels = np.asarray(rgb, dtype=np.float32) / 255
    normalized = (pixels - [.485, .456, .406]) / [.229, .224, .225]
    batch = normalized.transpose(2, 0, 1)[None].astype(np.float32)
    logits = SESSION.run(["logits"], {"image": batch})[0][0]
    if not np.isfinite(logits).all():
        raise ValueError()
    return {"modelVersion": VERSION, "predictions": [
        {"label": label, "score": float(score)} for label, score in zip(LABELS, logits)
    ]}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        if self.path != "/evaluate" or self.headers.get_content_type() != "application/json":
            return self.send_error(400)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 12 * 1024 * 1024:
                raise ValueError()
            response = json.dumps(evaluate(json.loads(self.rfile.read(length)))).encode()
        except (ValueError, KeyError, AttributeError, TypeError, OSError, Image.DecompressionBombError):
            return self.send_error(400, "Invalid research image")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(response)))
        self.end_headers()
        self.wfile.write(response)


if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 8791), Handler).serve_forever()
