"""Aarogya Drishti local research camera. Never download weights during an image request."""
import io
import json
import os
import re
import threading
import time
from pathlib import Path

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware
import uvicorn

MODEL = "google/medgemma-2-E4B-it"
CACHE = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".cache")) / "AarogyaDrishti"
LITE = CACHE / "medgemma-2-e4b-it.litertlm"
FULL = CACHE / "medgemma-2-E4B-it"
backend = "Transformers"
ORIGIN = "http://127.0.0.1:8765"
ROOT = Path(__file__).parent
LIMIT = 2 * 1024 * 1024
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1"])
lock = threading.Lock()
state = "Weights unavailable. Authorize and download the model, then restart."
model = processor = None


def load():
    global model, processor, state, backend
    try:
        if LITE.is_file() and os.getenv("MEDGEMMA_BACKEND") != "transformers":
            backend = "LiteRT CPU"
            state = "Loading local vision model…"
            import litert_lm as lm
            model = lm.Engine(
                str(LITE), backend=lm.Backend.CPU(thread_count=min(8, os.cpu_count() or 4)),
                vision_backend=lm.Backend.CPU(thread_count=min(8, os.cpu_count() or 4)),
                max_num_tokens=1024, max_num_images=1, max_vision_tokens_per_image=280, cache_dir=str(CACHE)
            )
            state = "Ready"
            return
        source = MODEL
        if (FULL / "model.safetensors").is_file():
            source = str(FULL)
        else:
            from huggingface_hub import try_to_load_from_cache
            if not try_to_load_from_cache(MODEL, "config.json"):
                return
        state = "Loading model…"
        import torch
        from transformers import AutoProcessor, AutoModelForMultimodalLM
        processor = AutoProcessor.from_pretrained(source, local_files_only=True)
        model = AutoModelForMultimodalLM.from_pretrained(
            source, local_files_only=True, dtype="auto", device_map="auto"
        ).eval()
        state = "Ready"
    except Exception as exc:
        state = "Model loading failed. Check dependencies and cached weights."
        print("Load error:", type(exc).__name__, flush=True)


@app.middleware("http")
async def private(request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; "
        "img-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; "
        "frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    )
    response.headers["Permissions-Policy"] = "camera=(self), microphone=()"
    return response


@app.get("/")
def camera():
    return FileResponse(ROOT / "camera.html")


@app.get("/camera.js")
def script():
    return FileResponse(ROOT / "camera.js", media_type="text/javascript")


@app.get("/status")
def status():
    return {"model": MODEL, "backend": backend, "ready": state == "Ready", "message": state, "busy": lock.locked()}


def descriptive_only(text):
    # Conservative backstop for common clinical claims. All output remains research-only.
    clinical = re.compile(
        r"\b(?:abnormal\w*|normal\w*|healthy|disease\w*|lesions?|cancer\w*|diagnos\w*|"
        r"benign|malignan\w*|risks?|referr\w*|treat\w*|consult\w*|recommend\w*|"
        r"infection\w*|cavit(?:y|ies)|caries|gingivitis|patholog\w*|suspicious|"
        r"ulcers?|concerning|evidence of|signs of|leukoplakia|erythroplakia|carcinoma|"
        r"fibrosis|oscc|opmd|biopsy|candidiasis|consistent with|suggestive of|indicat\w*)\b", re.I)
    return " ".join(s for s in re.split(r"(?<=[.!?])\s+|\n+", text) if not clinical.search(s))


def infer(image, prompt=None):
    prompt = prompt or ("Describe the visible mouth photograph in up to three short sentences. "
              "Name the visible anatomical area, colours and where they occur, the shape, "
              "border and surface if clear. Only describe what you can see. "
              "Do not provide diagnoses, risk, treatment, measurements or advice. "
              "Do not transcribe text. If the view is unclear say so.")
    if backend == "LiteRT CPU":
        import litert_lm as lm
        buffer = io.BytesIO()
        image.save(buffer, format="JPEG", quality=95)
        contents = lm.Contents.of(lm.Content.ImageBytes(buffer.getvalue()), prompt)
        with model.create_conversation(
            sampler_config=lm.SamplerConfig(top_k=1), visual_token_budget=280,
            extra_context={"enable_thinking": False}
        ) as conversation:
            return str(conversation.send_message(contents, max_output_tokens=128)).strip()
    import torch
    messages = [{"role": "user", "content": [
        {"type": "image", "image": image}, {"type": "text", "text": prompt}]}]
    with torch.inference_mode():
        inputs = processor.apply_chat_template(
            messages, tokenize=True, return_dict=True, return_tensors="pt",
            add_generation_prompt=True, enable_thinking=False
        ).to(model.device)
        length = inputs["input_ids"].shape[-1]
        output = model.generate(**inputs, max_new_tokens=128, do_sample=False)
        return processor.decode(output[0, length:], skip_special_tokens=True).strip()


async def read_frame(request: Request):
    headers = request.headers
    if headers.get("origin") != ORIGIN or headers.get("x-deidentified") != "yes":
        raise HTTPException(403, "Confirm de-identification in the local camera.")
    if headers.get("content-type") != "image/jpeg":
        raise HTTPException(415, "JPEG required.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > LIMIT:
            raise HTTPException(413, "Frame too large.")
        data.extend(chunk)
    try:
        with Image.open(io.BytesIO(data), formats=["JPEG"]) as source:
            if max(source.size) > 1280 or source.getexif():
                raise HTTPException(400, "Use the camera to resize and remove metadata.")
            image = source.convert("RGB")
            image.info.clear()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(400, "Invalid frame.")
    return image


view_session = None
view_lock = threading.Lock()


def quick_review(image):
    """Local camera-view estimate and pixel measurements, without disease labels."""
    global view_session
    import numpy as np
    import onnxruntime as ort
    with view_lock:
        if view_session is None:
            options = ort.SessionOptions()
            options.intra_op_num_threads = 2
            view_session = ort.InferenceSession(
                str(ROOT / "artifacts/field-multi/field-research.onnx"),
                sess_options=options, providers=["CPUExecutionProvider"])
    pixels = np.asarray(image.resize((128,128), Image.Resampling.BILINEAR), dtype=np.float32)
    normalized = (pixels / 255 - [.485,.456,.406]) / [.229,.224,.225]
    tensor = normalized.transpose(2,0,1)[None].astype(np.float32)
    oral, site = view_session.run(["oral","site"], {"image":tensor})

    def probabilities(logits, count):
        if logits.shape != (1,count) or not np.isfinite(logits).all():
            raise ValueError("Invalid prediction")
        weights = np.exp(logits[0] - logits.max())
        return weights / weights.sum()

    gate = probabilities(oral,2)
    scores = probabilities(site,8)
    # Collapse laterality and surface distinctions that need manual confirmation.
    views = ("tongue","tongue","inner cheek","inner cheek","lip","lip","dental arch","dental arch")
    view = views[scores.argmax()] if gate[1] >= .75 and scores.max() >= .8 else "uncertain"
    y = pixels @ [.299,.587,.114]
    return {"view":view, "brightness":round(float(y.mean())), "glare":round(float((y>=248).mean()*100),1)}


@app.post("/quick")
async def quick(request: Request):
    started = time.monotonic()
    image = await read_frame(request)
    try:
        measurements = await run_in_threadpool(quick_review, image)
    except Exception:
        raise HTTPException(503, "Quick view model unavailable. Check local ONNX files and dependencies.")
    return {"researchOnly":True, "model":"field-research.onnx", **measurements,
            "seconds":round(time.monotonic()-started,3)}


@app.post("/analyze")
async def analyze(request: Request):
    image = await read_frame(request)
    if state != "Ready":
        raise HTTPException(503, state)
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "Model busy. Try again shortly.")
    try:
        start = time.monotonic()
        description = descriptive_only(await run_in_threadpool(infer, image))
        if not description:
            raise HTTPException(422, "No usable visual description. Review the frame and try again.")
        return {"researchOnly": True, "model": MODEL, "backend": backend, "description": description,
                "seconds": round(time.monotonic() - start, 2)}
    except HTTPException:
        raise
    except Exception as exc:
        print("Inference failed:", type(exc).__name__, flush=True)
        raise HTTPException(503, "Inference failed. Check model compatibility and available RAM.")
    finally:
        lock.release()


def dictionary_review(image):
    # Reuse the offline CLI with a metadata-free in-memory frame. No disk copy.
    try:
        import dictionary_report
        stream = io.BytesIO()
        image.save(stream, format="PNG")
        stream.seek(0)
        return dictionary_report.report(stream)
    except Exception as exc:
        print("Private pilot unavailable:", type(exc).__name__, flush=True)
        return None


@app.post("/guide")
async def guide(request: Request):
    from guide_selection import select_line
    if request.headers.get("origin") != ORIGIN:
        raise HTTPException(403, "Local requests only.")
    if request.headers.get("content-type","").split(";")[0] != "application/json":
        raise HTTPException(415, "JSON required.")
    body = bytearray()
    async for chunk in request.stream():
        if len(body)+len(chunk)>256:
            raise HTTPException(413,"Topic too long.")
        body.extend(chunk)
    try:
        item = json.loads(body)
        if not isinstance(item,dict) or set(item)!={"topic"} or not isinstance(item["topic"],str):
            raise ValueError
    except ValueError:
        raise HTTPException(400,"Select a dictionary topic.")
    if state != "Ready":
        raise HTTPException(503, state)
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "Model busy.")
    try:
        index = await run_in_threadpool(select_line,item["topic"],model,backend,processor)
        return {"index":index}
    except ValueError:
        raise HTTPException(422,"No matching guide entry.")
    finally:
        lock.release()


def review_frame(image):
    from local_region import check_view, locate
    gate = check_view(image)
    if gate == "rejected":
        raise HTTPException(422, "Oral view uncertain. Retake a close, well-lit oral photograph.")
    shared = ROOT.parent / "shared"
    fields = json.loads((shared / "visualFields.json").read_text(encoding="utf8"))
    instructions = json.loads((shared / "visualInstructions.json").read_text(encoding="utf8"))
    prompt = "\n".join(instructions + [k + ": " + " | ".join(v) for k,v in fields.items()])
    text = infer(image, prompt)
    # An experimental contour is independent of the language model. Never draw
    # it for partial views, uncertain findings or unconfirmed oral content.
    def matches(key, value):
        return re.search(rf"^\s*(?:[-*]\s*)?{key}\s*:\s*{value}\.?\s*$", text, re.I | re.M)
    if not matches("View","oral"):
        raise HTTPException(422, "Oral view uncertain.")
    region = locate(image) if gate == "accepted" and matches("Finding","visible") and matches("Framing","complete") else None
    return {"researchOnly": True, "model": MODEL, "fields": text, "region": region, "gate":gate,
            "pilot":dictionary_review(image)}


@app.post("/review")
async def review(request: Request):
    image = await read_frame(request)
    if state != "Ready":
        raise HTTPException(503, state)
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "Model busy.")
    try:
        return await run_in_threadpool(review_frame, image)
    finally:
        lock.release()


# The optional local build shares the camera server's strict loopback origin.
# Never expose the workspace, model directory or patient archives.
DIST = ROOT.parent / "dist"
if (DIST / "index.html").is_file():
    app.mount("/", StaticFiles(directory=DIST), name="field")

if __name__ == "__main__":
    threading.Thread(target=load, daemon=True).start()
    uvicorn.run(app, host="127.0.0.1", port=8765, access_log=False, proxy_headers=False)
