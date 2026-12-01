"""Durable, editable narration scripts. Rendering uses the existing script API."""

from fastapi import APIRouter, Query, Request, Response

from ..schemas import (
    AgentVoiceError,
    ErrorCode,
    SavedScript,
    SavedScriptContent,
    SavedScriptSummary,
    SavedScriptUpdate,
)

router = APIRouter(prefix="/v1/scripts", tags=["scripts"])


def _validate(request: Request, content: SavedScriptContent) -> None:
    settings = request.app.state.ctx.settings
    if len(content.batch.beats) > settings.max_script_beats:
        raise AgentVoiceError(
            ErrorCode.BAD_REQUEST, f"At most {settings.max_script_beats} lines fit in one script."
        )
    if any(
        len(text) > settings.max_text_chars
        for text in [content.speech.text, *(beat.text for beat in content.batch.beats)]
    ):
        raise AgentVoiceError(
            ErrorCode.TEXT_TOO_LONG, f"Each text field allows {settings.max_text_chars} characters."
        )
    if len(content.model_dump_json().encode()) > 2 * 1024**2:
        raise AgentVoiceError(ErrorCode.TEXT_TOO_LONG, "The saved script exceeds 2 MiB.")


@router.get("", response_model=list[SavedScriptSummary])
async def list_scripts(request: Request):
    return request.app.state.ctx.scripts.list()


@router.post("", response_model=SavedScript, status_code=201)
async def create_script(payload: SavedScriptContent, request: Request):
    _validate(request, payload)
    return request.app.state.ctx.scripts.create(payload)


@router.get("/{script_id}", response_model=SavedScript)
async def get_script(script_id: str, request: Request):
    return request.app.state.ctx.scripts.get(script_id)


@router.put("/{script_id}", response_model=SavedScript)
async def update_script(script_id: str, payload: SavedScriptUpdate, request: Request):
    _validate(request, payload)
    return request.app.state.ctx.scripts.update(script_id, payload)


@router.delete("/{script_id}", status_code=204)
async def delete_script(script_id: str, request: Request, revision: int = Query(ge=1)):
    request.app.state.ctx.scripts.delete(script_id, revision)
    return Response(status_code=204)
