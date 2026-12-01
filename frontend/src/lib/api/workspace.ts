import { api, apiFetch, readJsonBody, ApiError, unwrap } from './client.js';
import {
	parseChapterList,
	parseDubProject,
	parseDubProjects,
	parseErrorPayload,
	parseJobStarted,
	parseSavedScript,
	parseSavedScripts
} from './guards.js';
import type { ChapterList } from './types.js';
import type { components } from './schema.js';
import { uploadForm } from './uploads.js';

type Schemas = components['schemas'];
export type Beat = Schemas['BeatSpec'];
export type BatchRequest = Schemas['ScriptRequest'];
export type WireSpeech = Schemas['SpeakRequest'];
export type ScriptContent = { title: string; speech: WireSpeech; batch: BatchRequest };
export type ScriptSummary = Schemas['SavedScriptSummary'];
export type SavedScript = ScriptContent & ScriptSummary & { revision: number };

export async function listScripts() {
	return parseSavedScripts(unwrap(await api['/v1/scripts'].GET(), '/v1/scripts'));
}

export async function getScript(id: string) {
	return parseSavedScript(
		unwrap(
			await api['/v1/scripts/{script_id}'].GET({ params: { path: { script_id: id } } }),
			'/v1/scripts'
		)
	);
}

export async function createScript(body: ScriptContent) {
	return parseSavedScript(unwrap(await api['/v1/scripts'].POST({ body }), '/v1/scripts'));
}

export async function saveScript(id: string, revision: number, content: ScriptContent) {
	const result = await api['/v1/scripts/{script_id}'].PUT({
		params: { path: { script_id: id } },
		body: { ...content, revision }
	});
	return parseSavedScript(unwrap(result, '/v1/scripts'));
}

async function remove(path: string) {
	const response = await apiFetch(path, { method: 'DELETE' });
	if (!response.ok)
		throw new ApiError(parseErrorPayload(await readJsonBody(response), response.status));
}

export async function deleteScript(id: string, revision: number) {
	await remove(`/v1/scripts/${encodeURIComponent(id)}?revision=${revision}`);
}

export async function startBatch(body: BatchRequest) {
	const result = await api['/v1/agent/script'].POST({ params: { query: { async: true } }, body });
	return parseJobStarted(unwrap(result, '/v1/agent/script'));
}

export async function saveChapters(kind: 'history' | 'captures', id: string, body: ChapterList) {
	const result =
		kind === 'history'
			? await api['/v1/history/{entry_id}/chapters'].PUT({
					params: { path: { entry_id: id } },
					body
				})
			: await api['/v1/captures/{capture_id}/chapters'].PUT({
					params: { path: { capture_id: id } },
					body
				});
	return parseChapterList(unwrap(result, '/chapters'));
}

export type DubProject = ReturnType<typeof parseDubProject>;
export type DubRequest = Schemas['DubRenderRequest'];

export async function listDubs() {
	return parseDubProjects(unwrap(await api['/v1/dubs'].GET(), '/v1/dubs'));
}

export async function getDub(id: string) {
	return parseDubProject(
		unwrap(await api['/v1/dubs/{dub_id}'].GET({ params: { path: { dub_id: id } } }), '/v1/dubs')
	);
}

export function uploadDub(file: File, sourceLanguage: string, onProgress: (ratio: number) => void) {
	const form = new FormData();
	form.set('file', file);
	if (sourceLanguage.trim()) form.set('source_language', sourceLanguage.trim());
	return uploadForm('/v1/dubs', form, { parse: parseDubProject, onProgress });
}

export async function updateDub(id: string, revision: number, translations: string[]) {
	return parseDubProject(
		unwrap(
			await api['/v1/dubs/{dub_id}/translations'].PUT({
				params: { path: { dub_id: id } },
				body: { revision, translations }
			}),
			'/v1/dubs'
		)
	);
}

export async function deleteDub(id: string) {
	await remove(`/v1/dubs/${encodeURIComponent(id)}`);
}

export async function startDub(body: DubRequest) {
	return parseJobStarted(
		unwrap(await api['/v1/agent/dub/jobs'].POST({ body }), '/v1/agent/dub/jobs')
	);
}

export function dubMediaPath(id: string, kind: 'source' | 'wav' | 'mp4' | 'srt' | 'vtt') {
	return `/v1/dubs/${encodeURIComponent(id)}/media/${kind}`;
}
