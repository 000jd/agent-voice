import { describeApiError } from '#lib/api/client.js';
import type { ApiErrorPayload } from '#lib/api/types.js';
import {
	createScript,
	deleteScript,
	getScript,
	listScripts,
	saveScript,
	type BatchRequest,
	type SavedScript,
	type ScriptContent,
	type ScriptSummary
} from '#lib/api/workspace.js';
import { buildSpeakRequest, defaultSpeakConfig, findEngine } from '#lib/speak.js';
import { speak } from './speak.svelte.js';
import { studio } from './studio.svelte.js';

function emptyBatch(): BatchRequest {
	return {
		beats: [],
		export_srt: true,
		format: 'wav',
		markup: true,
		paragraph_gap_ms: 0,
		quality: 'high',
		spell_identifiers: false
	};
}

class Scripts {
	items = $state<ScriptSummary[]>([]);
	active = $state<SavedScript | null>(null);
	title = $state('Untitled script');
	batch = $state<BatchRequest>(emptyBatch());
	busy = $state(false);
	saving = $state(false);
	error = $state<ApiErrorPayload | null>(null);
	private saved = $state('');
	private inFlight: Promise<boolean> | null = null;

	get content(): ScriptContent {
		return {
			title: this.title.trim() || 'Untitled script',
			speech: { ...buildSpeakRequest(speak.text, speak.config), text: speak.text },
			batch: $state.snapshot(this.batch)
		};
	}

	get pendingChanges(): boolean {
		return this.active !== null && this.saved !== JSON.stringify(this.content);
	}

	async refresh() {
		try {
			this.items = await listScripts();
		} catch (error) {
			this.error = describeApiError(error);
		}
	}

	private select(script: SavedScript) {
		this.active = script;
		this.title = script.title;
		this.batch = script.batch;
		speak.text = script.speech.text;
		const voice = script.speech;
		const engine = findEngine(studio.engines, voice.engine ?? '');
		const model = engine?.models.find((item) => item.alias === voice.model);
		speak.config = {
			...defaultSpeakConfig(),
			mode:
				model?.mode ??
				(voice.speaker
					? 'custom_voice'
					: voice.instruct && !voice.voice
						? 'voice_design'
						: 'clone'),
			engineId: voice.engine ?? '',
			modelAlias: voice.model ?? '',
			voiceId: voice.voice ?? '',
			speaker: voice.speaker ?? '',
			presetId: voice.speaker ? `${voice.engine}:${voice.model}:${voice.speaker}` : '',
			instruct: voice.instruct ?? '',
			language: voice.language ?? 'Auto',
			format: voice.format === 'pcm' ? 'wav' : (voice.format ?? 'wav'),
			speed: voice.speed ?? 1,
			quality: voice.quality ?? 'high',
			take: voice.take ?? null,
			seed: voice.seed ?? null,
			markup: voice.markup ?? true,
			spellIdentifiers: voice.spell_identifiers ?? false,
			paragraphGapMs: voice.paragraph_gap_ms ?? 0,
			project: voice.project ?? ''
		};
		if (studio.engines.length > 0) speak.syncCatalog();
		this.saved = JSON.stringify(this.content);
	}

	async open(id: string, discard = false) {
		if (this.busy || (!discard && !(await this.flush()))) return;
		if (this.busy) return;
		this.busy = true;
		this.error = null;
		try {
			this.select(await getScript(id));
		} catch (error) {
			this.error = describeApiError(error);
		} finally {
			this.busy = false;
		}
	}

	async create(copy = false) {
		if (this.busy || (!copy && !(await this.flush()))) return;
		if (this.busy) return;
		this.busy = true;
		this.error = null;
		try {
			const content = this.content;
			if (copy && this.active) content.title = `${content.title.slice(0, 112)} copy`;
			if (!copy && this.active) {
				content.title = 'Untitled script';
				content.speech.text = '';
				content.batch = emptyBatch();
			}
			this.select(await createScript(content));
			await this.refresh();
		} catch (error) {
			this.error = describeApiError(error);
		} finally {
			this.busy = false;
		}
	}

	async flush(): Promise<boolean> {
		while (this.inFlight) {
			if (!(await this.inFlight)) return false;
		}
		const script = this.active;
		if (!script || !this.pendingChanges) return true;
		if (this.error?.code === 'EDIT_CONFLICT') return false;

		const content = this.content;
		this.saving = true;
		this.inFlight = saveScript(script.id, script.revision, content)
			.then(
				(updated) => {
					if (this.active?.id === script.id) {
						this.active = updated;
						this.saved = JSON.stringify(content);
						this.items = [updated, ...this.items.filter((item) => item.id !== updated.id)];
						this.error = null;
					}
					return true;
				},
				(error: unknown) => {
					this.error = describeApiError(error);
					return false;
				}
			)
			.finally(() => {
				this.inFlight = null;
				this.saving = false;
			});
		return this.inFlight;
	}

	async remove() {
		const script = this.active;
		if (!script || this.busy || this.saving) return;
		this.busy = true;
		try {
			await deleteScript(script.id, script.revision);
			this.active = null;
			this.error = null;
			this.saved = '';
			this.title = 'Untitled script';
			this.batch = emptyBatch();
			speak.text = '';
			await this.refresh();
		} catch (error) {
			this.error = describeApiError(error);
		} finally {
			this.busy = false;
		}
	}
}

export const scripts = new Scripts();
