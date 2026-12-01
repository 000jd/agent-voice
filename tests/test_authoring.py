from pathlib import Path

from fastapi.testclient import TestClient

from agent_voice.api.app import create_app
from agent_voice.schemas import TranscribeSegment


def test_saved_script_revision_and_reopen(tmp_path, settings):
    app = create_app(settings=settings, mount_mcp=False)
    with TestClient(app) as client:
        payload = {
            "title": "Narration",
            "speech": {"text": "First version", "speed": 1.25},
            "batch": {"beats": [{"text": "Line one", "take": 2}]},
        }
        response = client.post("/v1/scripts", json=payload)
        assert response.status_code == 201, response.text
        script = response.json()
        path = f"/v1/scripts/{script['id']}"
        updated = client.put(path, json={**payload, "title": "Final", "revision": 1})
        assert updated.json()["revision"] == 2
        assert client.put(path, json={**payload, "revision": 1}).status_code == 409
        assert client.delete(path, params={"revision": 1}).status_code == 409

    with TestClient(create_app(settings=settings, mount_mcp=False)) as client:
        scripts = client.get("/v1/scripts").json()
        assert scripts[0]["title"] == "Final"
        saved = client.get(path).json()
        assert saved["speech"]["speed"] == 1.25
        assert saved["batch"]["beats"][0]["take"] == 2
        assert client.delete(path, params={"revision": 2}).status_code == 204


def test_edited_cues_and_chapters_survive_recapture(tmp_path: Path, settings):
    app = create_app(settings=settings, mount_mcp=False)
    with TestClient(app) as client:
        ctx = app.state.ctx
        audio = tmp_path / "fixture.wav"
        audio.write_bytes(b"fixture bytes")
        source = {
            "audio_path": audio,
            "media_sha256": "sample",
            "transcript": "Original.",
            "language": "en",
            "duration_sec": 3,
            "segments": [TranscribeSegment(index=0, start_sec=0, end_sec=2, text="Original.")],
            "engine_id": "mock_asr",
            "model_alias": "mock-asr-parity",
            "source": "upload",
        }
        capture = ctx.captures.save(**source)
        path = f"/v1/captures/{capture.id}"
        cues = {
            "subtitle_revision": 0,
            "cues": [{"start_sec": 0.25, "end_sec": 2, "text": "Edited."}],
        }
        changed = client.patch(path, json=cues)
        assert changed.status_code == 200, changed.text
        assert client.patch(path, json=cues).status_code == 409
        assert (
            client.patch(
                path,
                json={
                    "subtitle_revision": 1,
                    "cues": [{"start_sec": 0.25, "end_sec": 4, "text": "Outside."}],
                },
            ).status_code
            == 400
        )

        chapters = {"revision": 0, "chapters": [{"time_sec": 1, "title": "Review"}]}
        assert client.put(f"{path}/chapters", json=chapters).json()["revision"] == 1
        assert client.put(f"{path}/chapters", json=chapters).status_code == 409
        ctx.captures.save(**source)
        assert client.get(path).json()["chapter_list"]["chapters"] == chapters["chapters"]
        for format in ("srt", "vtt"):
            export = client.get(f"{path}/export", params={"format": format})
            assert "Edited." in export.text and "Original." not in export.text
