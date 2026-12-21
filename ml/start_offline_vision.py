"""Launch the private CPU-only desktop field workspace on Windows."""
import json
import subprocess
import sys
import time
from pathlib import Path
from urllib.request import urlopen
import webbrowser

URL = "http://127.0.0.1:8765"


def status():
    try:
        with urlopen(URL + "/status", timeout=3) as response:
            data = json.load(response)
        if data.get("model") != "google/medgemma-2-E4B-it":
            raise RuntimeError("Another application is using port 8765.")
        return data
    except (OSError, ValueError):
        return None


if __name__ == "__main__":
    process = None
    try:
        if status() is None:
            process = subprocess.Popen([sys.executable, str(Path(__file__).with_name("medgemma_server.py"))])
        print("Starting local vision. Leave this window open while screening.")
        for _ in range(120):
            if process and process.poll() is not None:
                raise SystemExit("Could not start the local engine.")
            state = status()
            if state and (state.get("ready") or "failed" in state.get("message", "").lower()):
                break
            time.sleep(1)
        print(URL + "/index.html#offline")
        webbrowser.open(URL + "/index.html#offline")
        if process:
            process.wait()
    except KeyboardInterrupt:
        pass
    finally:
        if process and process.poll() is None:
            process.terminate()
