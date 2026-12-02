"""Libra's integration contract, without downloading model weights."""

import importlib.util
from pathlib import Path

import pytest
import yaml

from agent_voice.engine_registry import hf_model_downloaded

ROOT = Path(__file__).resolve().parents[1]
ENGINE = ROOT / "engines" / "libra_tts"
spec = importlib.util.spec_from_file_location("libra_worker", ENGINE / "worker.py")
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)


class Connection:
    def __init__(self):
        self.replies = []
        self.pcm = []

    def send_json(self, message):
        self.replies.append(message)

    def send_pcm(self, stream_id, data):
        self.pcm.append((stream_id, data))


class Model:
    def __init__(self):
        self.calls = []

    def synthesize(self, text, **kwargs):
        import numpy as np

        self.calls.append((text, kwargs))
        return np.full(2400, 0.25, dtype=np.float32)


@pytest.fixture
def engine():
    conn = Connection()
    result = worker.LibraEngine(conn, worker.DEFAULT_MODELS)
    result.model = Model()
    result.loaded_models = [worker.DEFAULT_ALIAS]
    return result


def request(**kwargs):
    return {
        "id": "1",
        "model_alias": worker.DEFAULT_ALIAS,
        "text": "hello",
        "speaker": "nina",
        **kwargs,
    }


def test_manifest_matches_worker_capabilities():
    manifest = yaml.safe_load((ENGINE / "engine.yaml").read_text())
    assert set(manifest["models"][0]["preset_speakers"]) == set(worker.SPEAKERS)
    assert {name.lower() for name in manifest["capabilities"]["languages"]} == {
        *worker.LANGUAGES,
        "auto",
    }
    assert manifest["capabilities"]["streaming"] is False


@pytest.mark.parametrize("language,code", list(worker.LANGUAGES.items()))
def test_synthesis_passes_language_voice_style_and_seed(engine, tmp_path, language, code):
    engine.synthesize(
        request(
            language=language,
            speaker="sam",
            instruct="warm",
            seed=42,
            wav_path=str(tmp_path / "test.wav"),
        )
    )
    assert engine.model.calls == [
        ("hello", {"voice": "sam", "lang": code, "style": "warm", "seed": 42})
    ]
    assert engine.conn.replies[-1]["duration_sec"] == pytest.approx(0.1)
    assert (tmp_path / "test.wav").is_file()


def test_stream_splits_pcm_and_reports_emulated_mode(engine, monkeypatch):
    monkeypatch.setattr(worker, "STREAM_CHUNK_BYTES", 2048)
    engine.synthesize(
        request(method="stream_pcm", stream_id="7f60d137-9b8a-480b-8728-01185e624add")
    )
    assert [len(data) for _, data in engine.conn.pcm] == [2048, 2048, 704]
    assert engine.conn.replies[-1]["streaming_mode"] == "emulated"


def test_cancel_reports_that_decode_cannot_be_interrupted(engine):
    engine.cancel({"id": "2", "target_request_id": "1"})
    assert engine.conn.replies[-1]["cancelled"] is False


def test_speed_changes_duration(engine, tmp_path):
    engine.synthesize(request(speed=1.5, wav_path=str(tmp_path / "faster.wav")))
    assert 0 < engine.conn.replies[-1]["duration_sec"] < 0.1


@pytest.mark.parametrize(
    "params",
    [
        {"instruct": "invented"},
        {"speaker": "nobody"},
        {"language": "esperanto"},
        {"ref_wav_path": "ref.wav"},
    ],
)
def test_unsupported_requests_fail(engine, params):
    engine.synthesize(request(**params))
    assert engine.conn.replies[-1]["error_code"] == "BAD_REQUEST"
    assert not engine.model.calls


def test_huggingface_nested_onnx_is_detected(tmp_path, monkeypatch):
    monkeypatch.setattr(Path, "home", classmethod(lambda cls: tmp_path))
    graph = (
        tmp_path / ".cache/huggingface/hub/models--example--model/snapshots/rev/onnx/talker.onnx"
    )
    graph.parent.mkdir(parents=True)
    graph.write_bytes(b"graph")
    assert hf_model_downloaded("example/model")
