#!/usr/bin/env python3
"""Libra TTS worker: isolated ONNX CPU or CUDA, IPC v1."""

from __future__ import annotations

import ctypes
import json
import os
import signal
import struct
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path

DEVICE = (os.environ.get("AGENT_VOICE_RESOLVED_DEVICE") or "cpu").lower()

FRAME_JSON, FRAME_PCM = 1, 2
LENGTH_PREFIX, LENGTH_PREFIX_SIZE = ">I", 4
PROTOCOL_VERSION = 1
ENGINE_ID, BACKEND_NAME, BACKEND_VERSION = "libra_tts", "libra-tts", "0.1.1"
DEFAULT_ALIAS = "libra-tts-0.3b"
DEFAULT_MODELS = {DEFAULT_ALIAS: "Ekam/Libra-TTS"}
SAMPLE_RATE = 24000
# Leave room for the stream ID below IPC v1's 16 MiB frame payload limit.
STREAM_CHUNK_BYTES = 4 * 1024**2
SPEAKERS = ("nina", "sofia", "aliya", "maya", "omar", "jon", "bob", "sam")
LANGUAGES = dict(
    zip(
        (
            "english",
            "chinese",
            "japanese",
            "korean",
            "german",
            "french",
            "spanish",
            "italian",
            "portuguese",
            "russian",
            "arabic",
            "hindi",
            "punjabi",
            "bengali",
            "urdu",
            "indonesian",
        ),
        (
            "en",
            "zh",
            "ja",
            "ko",
            "de",
            "fr",
            "es",
            "it",
            "pt",
            "ru",
            "ar",
            "hi",
            "pa",
            "bn",
            "ur",
            "id",
        ),
        strict=True,
    )
)
STYLES = (
    "warm",
    "cheerful",
    "excited",
    "sad",
    "frightened",
    "calm",
    "serious",
    "wry",
    "tender",
    "whispering",
    "dramatic",
    "documentary",
)


def _parent_death_watchdog() -> None:
    """Linux: ask the kernel to SIGTERM us when the parent dies."""
    if sys.platform.startswith("linux"):
        try:
            libc = ctypes.CDLL("libc.so.6", use_errno=True)
            PR_SET_PDEATHSIG = 1
            libc.prctl(PR_SET_PDEATHSIG, signal.SIGTERM, 0, 0, 0)
        except (OSError, AttributeError):
            pass


def _parent_pid_poll(interval: float = 2.0) -> None:
    """Portable fallback: exit when the original parent disappears."""
    parent = os.getppid()

    def loop() -> None:
        while True:
            time.sleep(interval)
            if os.getppid() != parent:
                os._exit(0)

    threading.Thread(target=loop, name="parent-watchdog", daemon=True).start()


class Connection:
    """Blocking framed connection with a write lock."""

    def __init__(self, sock) -> None:
        self._sock = sock
        self._lock = threading.Lock()

    def recv(self) -> tuple[int, bytes]:
        header = self._read_exact(LENGTH_PREFIX_SIZE + 1)
        (total,) = struct.unpack(LENGTH_PREFIX, header[:LENGTH_PREFIX_SIZE])
        frame_type = header[LENGTH_PREFIX_SIZE]
        payload = self._read_exact(total - 1) if total > 1 else b""
        return frame_type, payload

    def _read_exact(self, size: int) -> bytes:
        chunks: list[bytes] = []
        remaining = size
        while remaining > 0:
            chunk = self._sock.recv(remaining)
            if not chunk:
                raise ConnectionError("parent closed IPC")
            chunks.append(chunk)
            remaining -= len(chunk)
        return b"".join(chunks)

    def send_json(self, obj: dict) -> None:
        payload = json.dumps(obj, separators=(",", ":")).encode("utf-8")
        frame = struct.pack(LENGTH_PREFIX, len(payload) + 1) + bytes((FRAME_JSON,)) + payload
        with self._lock:
            self._sock.sendall(frame)

    def send_pcm(self, stream_id: uuid.UUID, pcm: bytes) -> None:
        body = stream_id.bytes + pcm
        frame = struct.pack(LENGTH_PREFIX, len(body) + 1) + bytes((FRAME_PCM,)) + body
        with self._lock:
            self._sock.sendall(frame)


class LibraEngine:
    def __init__(self, conn, models):
        self.conn, self.models = conn, models
        self.loaded_models = []
        self.model = None
        self.in_flight = 0
        self.shutdown_event = threading.Event()

    def error(self, msg, code, message, suggestion):
        self.conn.send_json(
            {"id": msg["id"], "error_code": code, "message": message, "suggestion": suggestion}
        )

    def vram(self):
        if DEVICE != "cuda":
            return 0
        import torch

        return int(torch.cuda.memory_allocated() / 1024**2)

    def hello(self, msg):
        self.conn.send_json(
            {
                "id": msg["id"],
                "protocol_version": 1,
                "engine_id": ENGINE_ID,
                "backend_name": BACKEND_NAME,
                "backend_version": BACKEND_VERSION,
                "capabilities": {
                    "streaming": False,
                    "pcm_native": False,
                    "voice_clone": False,
                    "custom_voice": True,
                    "voice_design": False,
                    "instruct_control": True,
                },
                "loaded_models": list(self.loaded_models),
                "gpu_vram_mb": self.vram(),
                "pid": os.getpid(),
                "device": DEVICE,
            }
        )

    def load_model(self, msg):
        alias = msg.get("model_alias") or DEFAULT_ALIAS
        if alias not in self.models:
            return self.error(
                msg, "BAD_REQUEST", f"unknown model: {alias}", "Choose a listed Libra model."
            )
        try:
            from libra_tts import LibraTTS

            self.model = LibraTTS(
                self.models[alias], backend="onnx" if DEVICE == "cpu" else "cuda", compile=False
            )
            self.loaded_models = [alias]
            self.conn.send_json(
                {
                    "id": msg["id"],
                    "model_alias": alias,
                    "loaded_models": self.loaded_models,
                    "gpu_vram_mb": self.vram(),
                    "device": DEVICE,
                }
            )
        except Exception as exc:
            self.error(
                msg,
                "INTERNAL_ERROR",
                f"Could not load Libra: {exc}",
                "Check the engine install and model download, then retry.",
            )

    def unload_model(self, msg):
        self.model = None
        self.loaded_models = []
        import gc

        gc.collect()
        if DEVICE == "cuda":
            import torch

            torch.cuda.empty_cache()
        self.conn.send_json(
            {
                "id": msg["id"],
                "model_alias": msg.get("model_alias", DEFAULT_ALIAS),
                "loaded_models": [],
                "gpu_vram_mb": self.vram(),
            }
        )

    def health(self, msg):
        self.conn.send_json(
            {
                "id": msg["id"],
                "ok": True,
                "loaded_models": self.loaded_models,
                "gpu_vram_mb": self.vram(),
                "in_flight": self.in_flight,
                "device": DEVICE,
            }
        )

    def cancel(self, msg):
        # The public Libra API cannot interrupt a running decode.
        self.conn.send_json(
            {"id": msg["id"], "target_request_id": msg["target_request_id"], "cancelled": False}
        )

    def shutdown(self, msg):
        self.shutdown_event.set()
        self.conn.send_json({"id": msg["id"], "ok": True})

    def synthesize(self, msg):
        import io

        import soundfile as sf

        try:
            speaker = (msg.get("speaker") or "").lower()
            language = (msg.get("language") or "auto").lower()
            language = LANGUAGES.get(language, language)
            style = (msg.get("instruct") or "").strip().lower()
            text = msg.get("text") or ""
            speed = float(msg.get("speed") or 1)
            if (msg.get("mode") or "custom_voice") != "custom_voice" or speaker not in SPEAKERS:
                raise ValueError("Select one of the eight Libra preset speakers.")
            if (
                msg.get("ref_wav_path")
                or msg.get("ref_text")
                or msg.get("prompt_cache_path")
                or msg.get("x_vector_only_mode")
            ):
                raise ValueError("Libra does not support voice cloning.")
            if language not in (*LANGUAGES.values(), "auto"):
                raise ValueError("Unsupported language.")
            if style and style not in STYLES:
                raise ValueError("Unsupported style; choose " + ", ".join(STYLES) + ".")
            if not text.strip() or not 0.5 <= speed <= 2:
                raise ValueError("Provide text and a speed between 0.5 and 2.")
            if (
                self.model is None
                or msg.get("model_alias", DEFAULT_ALIAS) not in self.loaded_models
            ):
                raise ValueError("Load the model before synthesis.")
        except (TypeError, ValueError) as exc:
            return self.error(
                msg,
                "BAD_REQUEST",
                str(exc),
                "See the Libra engine capabilities and supported styles.",
            )
        self.in_flight += 1
        try:
            kwargs = {"voice": speaker, "lang": language, "style": style or None}
            if msg.get("seed") is not None:
                kwargs["seed"] = int(msg["seed"])
            audio = self.model.synthesize(text, **kwargs)
            if speed != 1:
                source = io.BytesIO()
                sf.write(source, audio, SAMPLE_RATE, format="WAV", subtype="PCM_16")
                result = subprocess.run(
                    [
                        "ffmpeg",
                        "-v",
                        "error",
                        "-i",
                        "pipe:0",
                        "-filter:a",
                        f"atempo={speed}",
                        "-f",
                        "wav",
                        "pipe:1",
                    ],
                    input=source.getvalue(),
                    capture_output=True,
                    check=True,
                    shell=False,
                )
                audio, _ = sf.read(io.BytesIO(result.stdout), dtype="float32")
            if len(audio) == 0:
                raise RuntimeError("Libra produced empty audio")
            if msg.get("method") == "stream_pcm":
                import numpy as np

                pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()
                stream_id = uuid.UUID(msg["stream_id"])
                for offset in range(0, len(pcm), STREAM_CHUNK_BYTES):
                    self.conn.send_pcm(stream_id, pcm[offset : offset + STREAM_CHUNK_BYTES])
                self.conn.send_json(
                    {
                        "id": msg["id"],
                        "stream_id": msg["stream_id"],
                        "done": True,
                        "duration_sec": len(audio) / SAMPLE_RATE,
                        "streaming_mode": "emulated",
                    }
                )
                return
            path = Path(msg["wav_path"])
            path.parent.mkdir(parents=True, exist_ok=True)
            sf.write(str(path), audio, SAMPLE_RATE, subtype="PCM_16")
            self.conn.send_json(
                {
                    "id": msg["id"],
                    "wav_path": str(path),
                    "sample_rate": SAMPLE_RATE,
                    "duration_sec": len(audio) / SAMPLE_RATE,
                    "model_alias": msg.get("model_alias", DEFAULT_ALIAS),
                    "backend_name": BACKEND_NAME,
                    "backend_version": BACKEND_VERSION,
                    "gpu_vram_mb": self.vram(),
                }
            )
        except Exception as exc:
            code = (
                "CUDA_OOM"
                if DEVICE == "cuda" and "out of memory" in str(exc).lower()
                else "INTERNAL_ERROR"
            )
            self.error(
                msg, code, f"Libra synthesis failed: {exc}", "Check the worker logs and retry."
            )
        finally:
            self.in_flight -= 1

    def dispatch(self, frame_type, payload):
        if frame_type != FRAME_JSON:
            return
        msg = json.loads(payload.decode("utf-8"))
        method = msg.get("method")
        if method in {"synthesize", "stream_pcm"}:
            threading.Thread(target=self.synthesize, args=(msg,), daemon=True).start()
        elif method in {"hello", "load_model", "unload_model", "health", "cancel", "shutdown"}:
            getattr(self, method)(msg)
        else:
            self.error(
                msg, "BAD_REQUEST", f"unknown method: {method}", "Check the IPC protocol methods."
            )


def _models_from_env() -> dict[str, str]:
    raw = os.environ.get("AGENT_VOICE_ENGINE_MODELS")
    if raw:
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError:
            parsed = None
        if isinstance(parsed, dict) and parsed:
            return {str(alias): str(repo) for alias, repo in parsed.items()}
    return dict(DEFAULT_MODELS)


def _connect():
    import socket

    kind = os.environ.get("AGENT_VOICE_IPC_TRANSPORT", "unix")
    if kind == "unix":
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        sock.connect(os.environ["AGENT_VOICE_IPC_PATH"])
        return sock

    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    sock.connect((os.environ["AGENT_VOICE_IPC_HOST"], int(os.environ["AGENT_VOICE_IPC_PORT"])))
    return sock


def main() -> int:
    if DEVICE == "cpu":
        os.environ["CUDA_VISIBLE_DEVICES"] = ""
    _parent_death_watchdog()
    _parent_pid_poll()

    sock = _connect()
    conn = Connection(sock)
    engine = LibraEngine(conn, _models_from_env())

    while not engine.shutdown_event.is_set():
        try:
            frame_type, payload = conn.recv()
        except (ConnectionError, OSError):
            break
        try:
            engine.dispatch(frame_type, payload)
        except (json.JSONDecodeError, KeyError, ValueError) as exc:
            try:
                engine.error(
                    {"id": ""},
                    "BAD_REQUEST",
                    f"malformed request: {exc}",
                    "Send a JSON object with an id and method.",
                )
            except OSError:
                break

    try:
        sock.close()
    except OSError:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
