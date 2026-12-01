"""Named narration drafts stored independently of generated history."""

from __future__ import annotations

import sqlite3
import time
import uuid
from contextlib import closing
from pathlib import Path

from .ids import validate_hex_id
from .schemas import (
    AgentVoiceError,
    ErrorCode,
    SavedScript,
    SavedScriptContent,
    SavedScriptSummary,
    SavedScriptUpdate,
)


class ScriptStore:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.touch(mode=0o600, exist_ok=True)
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                """CREATE TABLE IF NOT EXISTS scripts (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    updated_at REAL NOT NULL,
                    revision INTEGER NOT NULL,
                    content TEXT NOT NULL
                )"""
            )

    def list(self) -> list[SavedScriptSummary]:
        with closing(sqlite3.connect(self.path)) as db:
            rows = db.execute(
                "SELECT id, title, updated_at FROM scripts ORDER BY updated_at DESC, id"
            ).fetchall()
        return [SavedScriptSummary(id=i, title=title, updated_at=at) for i, title, at in rows]

    @staticmethod
    def _missing(script_id: str) -> AgentVoiceError:
        return AgentVoiceError(ErrorCode.RECORD_NOT_FOUND, f"No saved script: {script_id}")

    def get(self, script_id: str) -> SavedScript:
        validate_hex_id(script_id, noun="script id")
        with closing(sqlite3.connect(self.path)) as db:
            row = db.execute(
                "SELECT updated_at, revision, content FROM scripts WHERE id = ?", (script_id,)
            ).fetchone()
        if row is None:
            raise self._missing(script_id)
        at, revision, content = row
        return SavedScript(
            **SavedScriptContent.model_validate_json(content).model_dump(),
            id=script_id,
            updated_at=at,
            revision=revision,
        )

    def create(self, content: SavedScriptContent) -> SavedScript:
        script = SavedScript(
            **content.model_dump(), id=uuid.uuid4().hex[:16], updated_at=time.time(), revision=1
        )
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT count(*) FROM scripts").fetchone()[0] >= 500:
                raise AgentVoiceError(
                    ErrorCode.QUOTA_EXCEEDED,
                    "The saved script limit is 500.",
                    "Delete a script you no longer need.",
                )
            db.execute(
                "INSERT INTO scripts VALUES (?, ?, ?, ?, ?)",
                (
                    script.id,
                    script.title,
                    script.updated_at,
                    script.revision,
                    content.model_dump_json(),
                ),
            )
        return script

    def update(self, script_id: str, update: SavedScriptUpdate) -> SavedScript:
        validate_hex_id(script_id, noun="script id")
        content = SavedScriptContent(**update.model_dump(exclude={"revision"}))
        script = SavedScript(
            **content.model_dump(),
            id=script_id,
            updated_at=time.time(),
            revision=update.revision + 1,
        )
        with closing(sqlite3.connect(self.path)) as db, db:
            result = db.execute(
                """UPDATE scripts SET title = ?, updated_at = ?, revision = ?, content = ?
                   WHERE id = ? AND revision = ?""",
                (
                    script.title,
                    script.updated_at,
                    script.revision,
                    content.model_dump_json(),
                    script_id,
                    update.revision,
                ),
            )
            if not result.rowcount:
                if (
                    db.execute("SELECT 1 FROM scripts WHERE id = ?", (script_id,)).fetchone()
                    is None
                ):
                    raise self._missing(script_id)
                raise AgentVoiceError(
                    ErrorCode.EDIT_CONFLICT,
                    "This script was saved elsewhere.",
                    "Keep your edits as a copy or reopen the saved script.",
                )
        return script

    def delete(self, script_id: str, revision: int) -> None:
        validate_hex_id(script_id, noun="script id")
        with closing(sqlite3.connect(self.path)) as db, db:
            result = db.execute(
                "DELETE FROM scripts WHERE id = ? AND revision = ?", (script_id, revision)
            )
            if not result.rowcount:
                if (
                    db.execute("SELECT 1 FROM scripts WHERE id = ?", (script_id,)).fetchone()
                    is None
                ):
                    raise self._missing(script_id)
                raise AgentVoiceError(
                    ErrorCode.EDIT_CONFLICT,
                    "This script has newer edits.",
                    "Reopen the script before deleting it.",
                )
