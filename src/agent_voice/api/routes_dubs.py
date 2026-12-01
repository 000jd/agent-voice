"""Uploaded dub projects and their protected media."""

from __future__ import annotations

import tempfile
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, File, Form, Request, Response, UploadFile
from fastapi.responses import FileResponse

from ..ingest import persist_upload
from ..schemas import (
    AgentVoiceError,
    DubProject,
    DubProjectSummary,
    DubTranslationUpdate,
    ErrorCode,
)
from ..services.dub_service import (
    delete_uploaded_dub,
    get_uploaded_dub,
    list_uploaded_dubs,
    prepare_uploaded_dub,
    update_uploaded_dub,
    uploaded_dub_media,
)

router = APIRouter(prefix="/v1/dubs", tags=["dubs"])


@router.get("", response_model=list[DubProjectSummary])
async def list_dubs(request: Request):
    return list_uploaded_dubs(request.app.state.ctx)


@router.post("", response_model=DubProject, status_code=201)
async def upload_dub(
    request: Request,
    file: UploadFile = File(...),
    source_language: str | None = Form(None, max_length=80),
):
    ctx = request.app.state.ctx
    title = (Path((file.filename or "").replace("\\", "/")).name or "Untitled video")[:200]
    with tempfile.TemporaryDirectory(dir=ctx.settings.dubs_dir, prefix=".upload-") as temp:
        source = Path(temp) / "upload.bin"
        await persist_upload(file, source, max_bytes=ctx.settings.ingest_max_bytes)
        return await prepare_uploaded_dub(ctx, source, title=title, language=source_language)


@router.get("/{dub_id}", response_model=DubProject)
async def get_dub(dub_id: str, request: Request):
    return get_uploaded_dub(request.app.state.ctx, dub_id)


@router.put("/{dub_id}/translations", response_model=DubProject)
async def save_translations(dub_id: str, payload: DubTranslationUpdate, request: Request):
    return update_uploaded_dub(request.app.state.ctx, dub_id, payload)


@router.delete("/{dub_id}", status_code=204)
async def delete_dub(dub_id: str, request: Request):
    delete_uploaded_dub(request.app.state.ctx, dub_id)
    return Response(status_code=204)


@router.get("/{dub_id}/media/{format}")
async def dub_media(
    dub_id: str, format: Literal["source", "wav", "mp4", "srt", "vtt"], request: Request
):
    path = uploaded_dub_media(request.app.state.ctx, dub_id, format)
    if not path.is_file():
        raise AgentVoiceError(ErrorCode.RECORD_NOT_FOUND, "The dub file is unavailable.")
    if format in ("source", "wav"):
        return FileResponse(path, media_type="audio/wav")
    return FileResponse(path, filename=path.name)
