"""Aarogya Drishti local research camera. Never download weights during an image request."""
import io
import os
import re
import threading
import time
from pathlib import Path

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse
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
                str(LITE), backend=lm.Backend.CPU(thread_count=4),
                vision_backend=lm.Backend.CPU(thread_count=4),
                max_num_tokens=2048, max_num_images=1, cache_dir=str(CACHE)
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
        "default-src 'self'; style-src 'unsafe-inline'; media-src 'self' blob:; "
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
        r"ulcers?|concerning|evidence of|signs of)\b", re.I)
    return " ".join(s for s in re.split(r"(?<=[.!?])\s+|\n+", text) if not clinical.search(s))


def infer(image):
    prompt = ("In two short sentences describe the camera lighting, focus, colors and "
              "visible anatomy only. Stop after the visual description. "
              "Exclude health judgments, positive or negative findings and advice.")
    if backend == "LiteRT CPU":
        import litert_lm as lm
        buffer = io.BytesIO()
        image.save(buffer, format="JPEG", quality=95)
        contents = lm.Contents.of(lm.Content.ImageBytes(buffer.getvalue()), prompt)
        with model.create_conversation(
            sampler_config=lm.SamplerConfig(top_k=1),
            extra_context={"enable_thinking": False}
        ) as conversation:
            return str(conversation.send_message(contents, max_output_tokens=80)).strip()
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


@app.post("/analyze")
async def analyze(request: Request):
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


if __name__ == "__main__":
    threading.Thread(target=load, daemon=True).start()
    uvicorn.run(app, host="127.0.0.1", port=8765, access_log=False, proxy_headers=False)
