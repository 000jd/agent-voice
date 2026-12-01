<script lang="ts">
	import { onMount } from 'svelte';
	import AudioLines from '@lucide/svelte/icons/audio-lines';
	import Download from '@lucide/svelte/icons/download';
	import Film from '@lucide/svelte/icons/film';
	import Play from '@lucide/svelte/icons/play';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { describeApiError, requestBlob } from '#lib/api/client.js';
	import { cancelJob, isTerminal, waitForJob } from '#lib/api/jobs.js';
	import type { ApiErrorPayload, Job, VoiceTarget } from '#lib/api/types.js';
	import {
		deleteDub,
		dubMediaPath,
		getDub,
		listDubs,
		startDub,
		updateDub,
		uploadDub,
		type DubProject,
		type DubRequest
	} from '#lib/api/workspace.js';
	import ConfirmDialog from '#lib/components/common/confirm-dialog.svelte';
	import Dropzone from '#lib/components/common/dropzone.svelte';
	import EmptyState from '#lib/components/common/empty-state.svelte';
	import ErrorNotice from '#lib/components/common/error-notice.svelte';
	import RenderJob from '#lib/components/common/render-job.svelte';
	import VoiceChoice from '#lib/components/common/voice-choice.svelte';
	import { downloadBlob, formatClock, formatTimestamp, sanitizeFilename } from '#lib/format.js';
	import { getPlayer } from '#lib/stores/player.svelte.js';
	import { studio } from '#lib/stores/studio.svelte.js';

	const player = getPlayer();
	const pageSize = 12;
	let projects = $state<Awaited<ReturnType<typeof listDubs>>>([]);
	let project = $state<DubProject | null>(null);
	let translations = $state<string[]>([]);
	let language = $state('');
	let target = $state<VoiceTarget>({});
	let cloneSource = $state(false);
	let keepBed = $state(true);
	let burn = $state(false);
	let loading = $state(true);
	let uploading = $state(false);
	let uploadRatio = $state(0);
	let saving = $state(false);
	let busy = $state(false);
	let deleting = $state(false);
	let preview = $state<string | null>(null);
	let previewCaptions = $state<string | null>(null);
	let previewing = $state(false);
	let job = $state<Job | null>(null);
	let observedJob = $state('');
	let error = $state<ApiErrorPayload | null>(null);
	let first = $state(0);

	const dirty = $derived(
		project !== null && translations.some((line, index) => line !== project?.translations[index])
	);
	const filled = $derived(translations.filter((text) => text.trim()).length);
	const needsRepair = $derived(
		!!project?.result && (dirty || project.result.revision !== project.revision)
	);
	const cues = $derived(
		project?.segments.slice(first, first + pageSize).map((cue, offset) => ({
			cue,
			index: first + offset,
			overrun: project?.result?.overflows.find((warning) => warning.index === cue.index)
		})) ?? []
	);
	const working = $derived(
		loading || uploading || saving || busy || (job !== null && !isTerminal(job))
	);

	onMount(() => {
		if (studio.engines.length === 0) void studio.refreshCatalog();
		void refresh().then(() => {
			if (projects[0]) void openProject(projects[0].id);
		});
		return closePreview;
	});

	function beforeUnload(event: BeforeUnloadEvent) {
		if (!dirty) return;
		event.preventDefault();
		event.returnValue = '';
	}

	async function refresh() {
		loading = true;
		try {
			projects = await listDubs();
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			loading = false;
		}
	}

	function closePreview() {
		if (preview) URL.revokeObjectURL(preview);
		if (previewCaptions) URL.revokeObjectURL(previewCaptions);
		preview = null;
		previewCaptions = null;
	}

	function select(item: DubProject) {
		closePreview();
		project = item;
		translations = [...item.translations];
		first = 0;
		const options = item.renderOptions;
		target = options
			? {
					voice: options.voice,
					speaker: options.speaker,
					engine: options.engine,
					model: options.model
				}
			: {};
		cloneSource = options?.cloneSource ?? false;
		keepBed = options?.keepBed ?? true;
		burn = options?.burn ?? false;
		job = null;
		observedJob = storedJob(item.id);
	}

	function storedJob(id: string, value?: string): string {
		try {
			const key = `agent-voice-dub-job:${id}`;
			if (value !== undefined) {
				if (value) sessionStorage.setItem(key, value);
				else sessionStorage.removeItem(key);
			}
			return sessionStorage.getItem(key) ?? '';
		} catch {
			return '';
		}
	}

	async function openProject(id: string) {
		if (id === project?.id || uploading || saving || busy || !(await save())) return;
		loading = true;
		error = null;
		try {
			select(await getDub(id));
			if (observedJob) void resume();
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			loading = false;
		}
	}

	async function prepare(file: File) {
		if (working || !(await save())) return;
		uploading = true;
		uploadRatio = 0;
		error = null;
		try {
			const item = await uploadDub(file, language, (ratio) => (uploadRatio = ratio)).promise;
			select(item);
			await refresh();
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			uploading = false;
		}
	}

	async function save(): Promise<boolean> {
		const current = project;
		if (!current || !dirty) return true;
		if (saving) return false;
		saving = true;
		error = null;
		try {
			project = await updateDub(current.id, current.revision, $state.snapshot(translations));
			return true;
		} catch (failure) {
			error = describeApiError(failure);
			return false;
		} finally {
			saving = false;
		}
	}

	async function remove() {
		if (!project || working) return;
		const id = project.id;
		saving = true;
		error = null;
		try {
			await deleteDub(id);
			closePreview();
			project = null;
			translations = [];
			await refresh();
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			saving = false;
		}
	}

	function sourcePayload(current: DubProject) {
		return current.segments.map((cue, index) => ({
			index: cue.index,
			start_sec: cue.startSec,
			end_sec: cue.endSec,
			text: translations[index]?.trim() ?? '',
			instruct: ''
		}));
	}

	function exportTranslation() {
		if (!project) return;
		const segments = sourcePayload(project).map((cue, index) => ({
			...cue,
			source_text: project?.segments[index]?.text ?? ''
		}));
		downloadBlob(
			`${sanitizeFilename(project.title)}-translations.json`,
			new Blob([JSON.stringify({ dub_id: project.id, segments }, null, 2)], {
				type: 'application/json'
			})
		);
	}

	async function importTranslation(file?: File) {
		if (!file || !project) return;
		const current = project;
		error = null;
		try {
			if (file.size > 2 * 1024 * 1024) throw new Error('Choose a JSON file under 2 MiB.');
			const body: unknown = JSON.parse(await file.text());
			if (project?.id !== current.id) return;
			const rows: unknown =
				typeof body === 'object' && body !== null && 'segments' in body ? body.segments : body;
			if (!Array.isArray(rows) || rows.length !== current.segments.length)
				throw new Error('The file must contain one translation for each source cue.');
			const byIndex: Record<number, string> = {};
			for (const value of rows as unknown[]) {
				if (
					typeof value !== 'object' ||
					value === null ||
					!('index' in value) ||
					!('text' in value) ||
					typeof value.index !== 'number' ||
					typeof value.text !== 'string' ||
					Object.hasOwn(byIndex, value.index)
				)
					throw new Error('Each cue needs a unique index and translation text.');
				const original = current.segments.find((cue) => cue.index === value.index);
				if (
					!original ||
					!('start_sec' in value) ||
					!('end_sec' in value) ||
					value.start_sec !== original.startSec ||
					value.end_sec !== original.endSec
				)
					throw new Error('Keep each source cue’s index, start time, and end time.');
				byIndex[value.index] = value.text;
			}
			translations = current.segments.map((cue) => byIndex[cue.index] ?? '');
		} catch (failure) {
			error = describeApiError(failure);
		}
	}

	async function monitor(id: string, projectId: string): Promise<void> {
		job = await waitForJob(id, { onUpdate: (updated) => (job = updated) });
		if (isTerminal(job)) {
			storedJob(projectId, '');
			observedJob = '';
		}
		if (job.status === 'failed') error = job.error;
		if (job.status === 'succeeded') {
			closePreview();
			project = await getDub(projectId);
		}
	}

	async function resume(): Promise<void> {
		if (!project || busy || !observedJob) return;
		const id = project.id;
		busy = true;
		error = null;
		try {
			await monitor(observedJob, id);
		} catch (failure) {
			error = describeApiError(failure);
			if (error.status === 404) {
				storedJob(id, '');
				observedJob = '';
				job = null;
			}
		} finally {
			busy = false;
		}
	}

	async function render() {
		if (
			working ||
			!project ||
			filled !== translations.length ||
			!translations.length ||
			!(await save())
		)
			return;
		const current = project;
		busy = true;
		error = null;
		job = null;
		try {
			const body: DubRequest = {
				dub_id: current.id,
				revision: current.revision,
				segments: sourcePayload(current),
				...(cloneSource ? {} : target),
				auto_clone_source: cloneSource,
				keep_original_bed: keepBed,
				burn_subtitles: burn,
				export_srt: true,
				quality: 'high',
				bed_duck_db: -18,
				max_atempo: 1.35
			};
			const started = await startDub(body);
			observedJob = started.jobId;
			storedJob(current.id, started.jobId);
			await monitor(started.jobId, current.id);
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			busy = false;
		}
	}

	async function cancel() {
		if (!job) return;
		try {
			job = await cancelJob(job.jobId);
		} catch (failure) {
			error = describeApiError(failure);
		}
	}

	async function seek(seconds: number, kind: 'source' | 'wav' = 'source', end?: number) {
		if (!project) return;
		const current = project;
		const id = `dub:${current.id}:${kind === 'source' ? 'source' : (current.result?.path ?? 'wav')}`;
		await player.play({
			id,
			url: dubMediaPath(current.id, kind),
			title: current.title,
			subtitle: kind === 'source' ? 'Source audio' : 'Dubbed audio',
			durationSec: current.duration,
			format: 'wav',
			engineId: '',
			modelAlias: '',
			cached: false,
			elapsedMs: 0,
			realtimeMultiple: null,
			createdAt: 0,
			voiceId: null,
			speaker: null,
			mode: 'clone'
		});
		if (player.clip?.id !== id || player.error) return;
		player.clearLoop();
		player.seekSeconds(seconds);
		if (end !== undefined) player.setLoopRange(seconds, end);
	}

	async function output(format: 'mp4' | 'srt' | 'vtt', play = false) {
		if (!project) return;
		const current = project;
		if (play) previewing = true;
		try {
			const [blob, captions] = await Promise.all([
				requestBlob(dubMediaPath(current.id, format)),
				play && current.result?.hasSubtitles ? requestBlob(dubMediaPath(current.id, 'vtt')) : null
			]);
			if (play) {
				if (project?.id !== current.id) return;
				closePreview();
				preview = URL.createObjectURL(blob);
				if (captions) previewCaptions = URL.createObjectURL(captions);
			} else {
				const base = current.title.replace(/\.[a-z\d]+$/i, '');
				downloadBlob(`${sanitizeFilename(base)}-dub.${format}`, blob);
			}
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			if (play) previewing = false;
		}
	}
</script>

<svelte:window onbeforeunload={beforeUnload} />

<div class="relative h-full overflow-y-auto">
	<div class="sheet max-w-[1400px]">
		<div class="sheet-heading">
			<div>
				<h2>Dub a video</h2>
				<p>Keep the original timing, translate the lines, and render a new voice track.</p>
			</div>
			{#if project}
				<button
					type="button"
					class="btn btn-danger"
					disabled={working}
					onclick={() => (deleting = true)}
				>
					<Trash2 class="size-4" aria-hidden="true" /> Delete project
				</button>
			{/if}
		</div>

		<div class="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(230px,18rem)_minmax(0,1fr)]">
			<aside class="card min-w-0 space-y-4 p-4" aria-label="Dub projects">
				<div class="space-y-2">
					<h2 class="section-heading">New project</h2>
					<label class="block space-y-1">
						<span class="field-label">Source language</span>
						<input
							class="input"
							bind:value={language}
							maxlength="80"
							placeholder="Auto-detect"
							disabled={working}
						/>
					</label>
					<Dropzone
						id="dub-video"
						label="Choose a video"
						hint="Use a video with an audio track."
						accept="video/*,.mov,.mkv,.webm"
						disabled={working}
						onfile={(file: File) => void prepare(file)}
						compact
					/>
					{#if uploading}
						<div class="space-y-1" role="status">
							<p class="text-[12px] font-medium">
								{uploadRatio >= 1
									? 'Preparing transcript…'
									: `Uploading ${Math.round(uploadRatio * 100)}%`}
							</p>
							<progress
								class="w-full accent-signal"
								aria-label="Upload progress"
								max="1"
								value={uploadRatio}
							></progress>
						</div>
					{/if}
				</div>
				<div class="border-t border-rule pt-3">
					<h2 class="section-heading mb-2">Saved projects</h2>
					{#if loading && !projects.length}<p class="text-ink-muted">Loading projects…</p>{/if}
					{#if !projects.length && !loading}<p class="text-ink-muted">No dub projects yet.</p>{/if}
					<ul class="space-y-1">
						{#each projects as item (item.id)}
							<li>
								<button
									type="button"
									class="btn h-auto min-h-9 w-full justify-between whitespace-normal"
									class:bg-highlight-soft={project?.id === item.id}
									aria-pressed={project?.id === item.id}
									disabled={working}
									onclick={() => void openProject(item.id)}
								>
									<span class="min-w-0 text-left break-all">{item.title}</span>
									<span class="metric shrink-0 text-[11px] text-ink-secondary"
										>{formatClock(item.duration)}</span
									>
								</button>
							</li>
						{/each}
					</ul>
				</div>
			</aside>

			<div class="min-w-0 space-y-3">
				{#if error}<ErrorNotice {error} />{/if}
				{#if project}
					<section class="card overflow-hidden" aria-label="Translate and render">
						<div class="work-heading">
							<div class="min-w-0">
								<h2 class="break-all">{project.title}</h2>
								<p class="mt-1 text-[12px] text-ink-secondary">
									{project.language || 'Source language unavailable'} · {formatClock(
										project.duration
									)}
								</p>
							</div>
							<span class="metric text-[12px] text-ink-muted"
								>{filled} / {translations.length} translated</span
							>
						</div>
						<div class="space-y-4 p-4 md:p-5">
							<div class="flex flex-wrap items-center gap-2">
								<button type="button" class="btn btn-sm" onclick={() => void seek(0)}>
									<AudioLines class="size-4" aria-hidden="true" /> Play source
								</button>
								<button type="button" class="btn btn-sm" onclick={exportTranslation}
									>Export cue JSON</button
								>
								<label
									class="btn btn-sm relative focus-within:outline-2 focus-within:outline-signal"
								>
									Import translations
									<input
										class="sr-only"
										type="file"
										accept=".json,application/json"
										disabled={working}
										onchange={(event) => {
											void importTranslation(event.currentTarget.files?.[0]);
											event.currentTarget.value = '';
										}}
									/>
								</label>
								<button
									type="button"
									class="btn btn-sm"
									disabled={!dirty || working}
									onclick={() => void save()}>Save translations</button
								>
								{#if dirty}<span class="text-[12px] text-warning">Unsaved translations</span>{/if}
							</div>
							<ol class="space-y-2">
								{#each cues as { cue, index, overrun } (cue.index)}
									<li class="rounded-panel border border-rule">
										<div
											class="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-panel px-3 py-2"
										>
											<div class="flex flex-wrap items-center gap-2">
												<span class="metric text-[11px] text-ink-muted"
													>{formatTimestamp(cue.startSec)}–{formatTimestamp(cue.endSec)}</span
												>
												<button
													type="button"
													class="btn btn-sm"
													aria-label={`Play source line ${index + 1}`}
													onclick={() => void seek(cue.startSec, 'source', cue.endSec)}
												>
													<Play class="size-3.5" aria-hidden="true" /> Source
												</button>
												{#if project.result?.reviewAudio}
													<button
														type="button"
														class="btn btn-sm"
														aria-label={`Play dubbed line ${index + 1}`}
														onclick={() => void seek(cue.startSec, 'wav', cue.endSec)}
													>
														<Play class="size-3.5" aria-hidden="true" /> Dub
													</button>
												{/if}
											</div>
											{#if overrun}
												<span class="chip chip-danger metric"
													>Overrun · {overrun.audio.toFixed(2)}s for {overrun.slot.toFixed(
														2
													)}s</span
												>
											{/if}
										</div>
										<div class="grid gap-3 p-3 md:grid-cols-2">
											<div>
												<p class="field-label">Source</p>
												<p class="mt-1 text-[13px] break-words">{cue.text}</p>
											</div>
											<label class="min-w-0 space-y-1">
												<span class="field-label">Translation {index + 1}</span>
												<textarea
													class="textarea min-h-16"
													bind:value={translations[index]}
													disabled={working}
													placeholder="Write the translated line"></textarea>
											</label>
										</div>
									</li>
								{/each}
							</ol>
							{#if translations.length > pageSize}
								<div class="flex flex-wrap items-center gap-2">
									<button
										type="button"
										class="btn btn-sm"
										disabled={first === 0}
										onclick={() => (first -= pageSize)}>Previous cues</button
									>
									<span class="metric text-[12px]"
										>{first + 1}–{first + cues.length} of {translations.length}</span
									>
									<button
										type="button"
										class="btn btn-sm"
										disabled={first + pageSize >= translations.length}
										onclick={() => (first += pageSize)}>Next cues</button
									>
								</div>
							{/if}
							<div class="space-y-3 rounded-panel border border-rule bg-panel p-4">
								<h3 class="section-heading">Render settings</h3>
								<VoiceChoice
									label="Dub voice"
									{target}
									inherit="Daemon default voice"
									onchange={(value: VoiceTarget) => {
										target = value;
									}}
									disabled={working || cloneSource}
								/>
								<div class="flex flex-wrap gap-x-4 gap-y-2">
									{#if project.canClone}
										<label class="flex items-center gap-2 text-[12px]">
											<input
												class="checkbox"
												type="checkbox"
												bind:checked={cloneSource}
												disabled={working}
											/>
											Clone the source speaker with permission
										</label>
									{/if}
									<label class="flex items-center gap-2 text-[12px]"
										><input
											class="checkbox"
											type="checkbox"
											bind:checked={keepBed}
											disabled={working}
										/> Keep background audio</label
									>
									<label class="flex items-center gap-2 text-[12px]"
										><input
											class="checkbox"
											type="checkbox"
											bind:checked={burn}
											disabled={working}
										/> Burn subtitles into video</label
									>
								</div>
								<div class="flex flex-wrap gap-2">
									<button
										type="button"
										class="btn btn-primary"
										disabled={working || !translations.length || filled !== translations.length}
										onclick={() => void render()}
										>{needsRepair ? 'Repair edited lines' : 'Render dub'}</button
									>
									{#if observedJob && !busy}<button
											type="button"
											class="btn"
											onclick={() => void resume()}>Refresh render status</button
										>{/if}
								</div>
							</div>
							<RenderJob {job} {busy} oncancel={() => void cancel()} />
						</div>
					</section>
					{#if project.result}
						<section class="card space-y-3 p-4" aria-label="Dub exports">
							<h2 class="section-heading">Latest render</h2>
							{#if project.result.overflows.length}
								<p class="text-warning">
									Shorten the lines marked “Line ran long” and render again to fit the original
									timing.
								</p>
							{/if}
							{#if project.result.cached}<p class="text-ink-secondary">
									{project.result.cached} lines reused from the audio cache.
								</p>{/if}
							<div class="flex flex-wrap gap-2">
								<button type="button" class="btn btn-primary" onclick={() => void output('mp4')}
									><Download class="size-4" aria-hidden="true" /> Download MP4</button
								>
								<button
									type="button"
									class="btn"
									disabled={previewing}
									onclick={() => void output('mp4', true)}
									>{previewing ? 'Loading preview…' : 'Preview video'}</button
								>
								{#if project.result.hasSubtitles}
									<button type="button" class="btn" onclick={() => void output('srt')}
										>Download SRT</button
									>
									<button type="button" class="btn" onclick={() => void output('vtt')}
										>Download VTT</button
									>
								{/if}
							</div>
							{#if preview}
								<video
									class="max-h-96 w-full rounded-control bg-player"
									src={preview}
									controls
									playsinline
								>
									<track kind="captions" label="Dub subtitles" src={previewCaptions ?? undefined} />
								</video>
							{/if}
						</section>
					{/if}
				{:else}
					<EmptyState
						title="No project open"
						description="Upload a video to prepare the timed transcript, or open a saved project."
					>
						{#snippet icon()}<Film class="size-5" aria-hidden="true" />{/snippet}
					</EmptyState>
				{/if}
			</div>
		</div>
	</div>
</div>

<ConfirmDialog
	bind:open={deleting}
	title="Delete dub project"
	message="Delete this source and its saved translations?"
	confirmLabel="Delete project"
	danger
	onconfirm={() => void remove()}
/>
