<script lang="ts">
	import { onMount } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { describeApiError, requestBlob } from '#lib/api/client.js';
	import { parseBatchResult } from '#lib/api/guards.js';
	import { getHistoryItem } from '#lib/api/history.js';
	import { cancelJob, getJob, isTerminal, waitForJob } from '#lib/api/jobs.js';
	import { getServerInfo } from '#lib/api/settings.js';
	import { synthesize } from '#lib/api/speak.js';
	import type { ApiErrorPayload, Job, VoiceTarget } from '#lib/api/types.js';
	import { startBatch, type BatchRequest, type Beat } from '#lib/api/workspace.js';
	import { clipFromHistory, clipFromSynthesis } from '#lib/clips.js';
	import ErrorNotice from '#lib/components/common/error-notice.svelte';
	import RenderJob from '#lib/components/common/render-job.svelte';
	import VoiceChoice from '#lib/components/common/voice-choice.svelte';
	import { downloadBlob, formatTimestamp, sanitizeFilename } from '#lib/format.js';
	import { buildSpeakRequest } from '#lib/speak.js';
	import { getPlayer } from '#lib/stores/player.svelte.js';
	import { scripts } from '#lib/stores/scripts.svelte.js';
	import { speak } from '#lib/stores/speak.svelte.js';
	import { library } from '#lib/stores/library.svelte.js';

	const player = getPlayer();
	let importOpen = $state(false);
	let importMarkdown = $state(false);
	let importText = $state('');
	let limit = $state(200);
	let textLimit = $state(20_000);
	let page = $state(0);
	let error = $state<ApiErrorPayload | null>(null);
	let job = $state<Job | null>(null);
	let busy = $state(false);
	let result = $state<ReturnType<typeof parseBatchResult> | null>(null);
	let rendered = $state('');
	let reviewIndex = $state<number | null>(null);
	let candidate = $state(1);
	let heard = $state<number | null>(null);
	let heardLine = $state('');
	let auditioning = $state(false);
	const rowsPerPage = 12;
	const lineCount = $derived(scripts.batch.beats.length);
	const firstLine = $derived(
		Math.min(page, Math.max(0, Math.ceil(lineCount / rowsPerPage) - 1)) * rowsPerPage
	);
	const visible = $derived(
		scripts.batch.beats
			.slice(firstLine, firstLine + rowsPerPage)
			.map((beat, offset) => ({ beat, index: firstLine + offset }))
	);

	onMount(() => {
		void getServerInfo()
			.then((info) => {
				limit = info.maxScriptBeats ?? limit;
				textLimit = info.maxTextChars ?? textLimit;
			})
			.catch(() => undefined);
	});

	function notice(message: string): void {
		error = { status: 0, code: 'VALIDATION', message, suggestion: '', correlationId: '' };
	}

	function newBeat(text: string): Beat {
		return {
			text,
			fit_mode: 'none',
			instruct: '',
			language: 'Auto',
			pause_after_sec: 0,
			speed: speak.config.speed
		};
	}

	function importLines(): void {
		const rows = importText
			.split(/\r?\n/)
			.map((text) => text.trim())
			.filter(Boolean);
		if (
			!rows.length ||
			rows.length + lineCount > limit ||
			rows.some((text) => text.length > textLimit)
		) {
			notice(
				`Add 1–${limit - lineCount} lines with up to ${textLimit.toLocaleString()} characters each.`
			);
			return;
		}
		scripts.batch.beats.push(...rows.map(newBeat));
		page = Math.floor(lineCount / rowsPerPage);
		importText = '';
		importOpen = false;
		error = null;
	}

	function importChapters(): void {
		const chapters: { title: string; lines: string[] }[] = [];
		let chapter = { title: 'Chapter 1', lines: [] as string[] };
		for (const line of importText.split(/\r?\n/)) {
			const heading = /^#{1,6}[ \t]+(.+)$/.exec(line);
			if (!heading) {
				chapter.lines.push(line);
				continue;
			}
			if (chapter.lines.join('\n').trim()) chapters.push(chapter);
			chapter = {
				title: (heading[1] ?? '')
					.replace(/[ \t]+#+\s*$/, '')
					.trim()
					.slice(0, 120),
				lines: []
			};
		}
		if (chapter.lines.join('\n').trim()) chapters.push(chapter);
		const beats = chapters.flatMap(({ title, lines }) => {
			let text = lines.join('\n').trim();
			const pieces: Beat[] = [];
			while (text.length > textLimit) {
				const window = text.slice(0, textLimit + 1);
				const boundary = window.search(/\s\S*$/);
				const cut = boundary > textLimit / 2 ? boundary : textLimit;
				pieces.push(newBeat(text.slice(0, cut).trim()));
				text = text.slice(cut).trimStart();
			}
			if (text) pieces.push(newBeat(text));
			if (pieces[0]) pieces[0].chapter_title = title || 'Chapter';
			return pieces;
		});
		if (!beats.length || beats.length + lineCount > limit) {
			notice(`Import a manuscript with room for up to ${limit - lineCount} more lines.`);
			return;
		}
		page = Math.floor(lineCount / rowsPerPage);
		scripts.batch.beats.push(...beats);
		scripts.batch.audiobook_title ??= scripts.title.trim() || 'Untitled audiobook';
		importText = '';
		importOpen = false;
		error = null;
	}

	function review(index: number, beat: Beat): void {
		reviewIndex = reviewIndex === index ? null : index;
		candidate = beat.take ?? 1;
		heard = null;
		heardLine = '';
	}

	async function audition(index: number): Promise<void> {
		const batch = request();
		const beat = batch.beats[index];
		if (!beat?.text || auditioning) return;
		auditioning = true;
		heard = null;
		error = null;
		const take = candidate;
		try {
			const result = await synthesize({
				...buildSpeakRequest(beat.text, speak.config),
				voice: beat.voice || batch.default_voice || null,
				speaker: beat.speaker ?? null,
				engine: beat.engine || batch.engine || null,
				model: beat.model ?? null,
				instruct: beat.instruct ?? '',
				language: beat.language ?? 'Auto',
				quality: beat.quality ?? batch.quality ?? 'high',
				speed: beat.speed ?? 1,
				markup: beat.markup ?? batch.markup ?? true,
				spell_identifiers: beat.spell_identifiers ?? batch.spell_identifiers ?? false,
				paragraph_gap_ms: beat.paragraph_gap_ms ?? batch.paragraph_gap_ms ?? 0,
				project: batch.project,
				pronunciations: batch.pronunciations ?? undefined,
				format: 'wav',
				seed: null,
				take
			});
			const clip = clipFromSynthesis(result, `Line ${index + 1} · Take ${take}`);
			if (player.clip?.id === clip.id) player.seekSeconds(0);
			await player.play(clip);
			if (player.error) throw new Error(player.error);
			heard = take;
			heardLine = JSON.stringify(beat);
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			auditioning = false;
		}
	}

	function approve(index: number): void {
		const current = scripts.batch.beats[index];
		const auditioned = request().beats[index];
		if (current && auditioned && heard === candidate && heardLine === JSON.stringify(auditioned)) {
			Object.assign(current, { ...auditioned, take: candidate });
			reviewIndex = null;
		}
	}

	async function readFile(file?: File): Promise<void> {
		if (!file) return;
		if (file.size > 2 * 1024 * 1024) {
			notice('Choose a text file under 2 MiB.');
			return;
		}
		try {
			importText = await file.text();
		} catch (failure) {
			error = describeApiError(failure);
		}
	}

	function addLine(): void {
		page = Math.floor(lineCount / rowsPerPage);
		scripts.batch.beats.push(newBeat(''));
	}

	function request(): BatchRequest {
		const voice = buildSpeakRequest(speak.text, speak.config);
		return {
			...scripts.batch,
			markup: voice.markup,
			spell_identifiers: voice.spell_identifiers,
			paragraph_gap_ms: voice.paragraph_gap_ms,
			project: voice.project,
			beats: scripts.batch.beats.map((beat): Beat => {
				const explicit = beat.voice || beat.speaker;
				return {
					...beat,
					text: beat.text.trim(),
					voice: explicit ? (beat.voice ?? null) : (voice.voice ?? null),
					speaker: explicit ? (beat.speaker ?? null) : (voice.speaker ?? null),
					model: explicit ? (beat.model ?? null) : beat.model || voice.model,
					engine: explicit ? (beat.engine ?? null) : beat.engine || voice.engine,
					instruct: explicit ? (beat.instruct ?? '') : beat.instruct || voice.instruct,
					speed: beat.speed ?? voice.speed,
					language: beat.language && beat.language !== 'Auto' ? beat.language : voice.language,
					take: beat.take ?? voice.take ?? null
				};
			})
		};
	}

	const matchingResult = $derived(result !== null && rendered === JSON.stringify(request()));

	async function monitor(id: string, requestKey: string): Promise<void> {
		const finished = await waitForJob(id, { onUpdate: (update) => (job = update) });
		job = finished;
		if (finished.status === 'failed') error = finished.error;
		if (finished.status === 'succeeded') {
			result = parseBatchResult(finished.result);
			rendered = requestKey;
			void library.refresh();
		}
	}

	async function render(retry?: number): Promise<void> {
		if (busy || (job && !isTerminal(job))) return;
		if (!lineCount || scripts.batch.beats.some((beat) => !beat.text.trim())) {
			notice('Write text for every line before rendering.');
			return;
		}
		if (retry !== undefined && scripts.batch.beats[retry]) {
			const beat = scripts.batch.beats[retry];
			beat.take = (beat.take ?? speak.config.take ?? 1) + 1;
		}
		busy = true;
		error = null;
		job = null;
		try {
			if (scripts.batch.audiobook_title !== null && scripts.batch.audiobook_title !== undefined) {
				if (!scripts.batch.audiobook_title.trim()) {
					notice('Enter an audiobook title.');
					return;
				}
				if (!scripts.active) await scripts.create();
				if (!scripts.active || !(await scripts.flush())) return;
			}
			const payload = request();
			rendered = JSON.stringify(payload);
			result = null;
			const book = payload.audiobook_title && scripts.active;
			const key = book ? `agent-voice-book:${book.id}:${book.revision}` : null;
			const previous = key && sessionStorage.getItem(key);
			if (previous) {
				const existing = await getJob(previous).catch(() => null);
				if (existing && (existing.status === 'succeeded' || !isTerminal(existing))) {
					await monitor(existing.jobId, rendered);
					return;
				}
			}
			const started = await startBatch(payload);
			if (key) sessionStorage.setItem(key, started.jobId);
			await monitor(started.jobId, rendered);
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			busy = false;
		}
	}

	async function refreshStatus(): Promise<void> {
		if (!job || busy) return;
		busy = true;
		error = null;
		try {
			await monitor(job.jobId, rendered);
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			busy = false;
		}
	}

	async function cancel(): Promise<void> {
		if (!job) return;
		try {
			job = await cancelJob(job.jobId);
		} catch (failure) {
			error = describeApiError(failure);
		}
	}

	async function play(seconds = 0): Promise<void> {
		if (!result) return;
		try {
			const clip = clipFromHistory(await getHistoryItem(result.historyId));
			if (!clip) throw new Error('The batch is no longer available in the Library.');
			await player.play(clip);
			player.seekSeconds(seconds);
		} catch (failure) {
			error = describeApiError(failure);
		}
	}

	async function subtitles(format: 'srt' | 'vtt'): Promise<void> {
		if (!result) return;
		try {
			const blob = await requestBlob(`/v1/history/${result.historyId}/subtitles/${format}`);
			downloadBlob(`${sanitizeFilename(scripts.title)}.${format}`, blob);
		} catch (failure) {
			error = describeApiError(failure);
		}
	}

	async function downloadBook(): Promise<void> {
		if (!result) return;
		try {
			const blob = await requestBlob(`/v1/history/${result.historyId}/audiobook`);
			downloadBlob(`${sanitizeFilename(scripts.batch.audiobook_title || scripts.title)}.m4b`, blob);
		} catch (failure) {
			error = describeApiError(failure);
		}
	}
</script>

<section aria-label="Batch narration" class="min-w-0">
	<div class="work-heading">
		<div>
			<h2>Batch narration</h2>
			<p class="mt-1 text-[12px] text-ink-secondary">
				Give each line a voice, then render them as one recording.
			</p>
		</div>
		<span class="metric text-[12px] text-ink-muted">{lineCount} / {limit} lines</span>
	</div>
	<div class="space-y-4 p-4 md:p-5">
		<div class="flex flex-wrap gap-2">
			<button
				type="button"
				class="btn"
				disabled={busy || scripts.busy || lineCount >= limit}
				onclick={addLine}
			>
				<Plus class="size-4" aria-hidden="true" /> Add line
			</button>
			<button
				type="button"
				class="btn"
				disabled={busy || scripts.busy || lineCount >= limit}
				aria-expanded={importOpen && !importMarkdown}
				onclick={() => {
					importOpen = !importOpen || importMarkdown;
					importMarkdown = false;
				}}>Import lines</button
			>
			<button
				type="button"
				class="btn"
				disabled={busy || scripts.busy || lineCount >= limit}
				aria-expanded={importOpen && importMarkdown}
				onclick={() => {
					importOpen = !importOpen || !importMarkdown;
					importMarkdown = true;
				}}>Import Markdown chapters</button
			>
		</div>
		{#if importOpen}
			<div class="card space-y-2 p-3">
				<label class="field-label" for="batch-import"
					>{importMarkdown ? 'Markdown manuscript' : 'One line per beat'}</label
				>
				<textarea
					class="textarea min-h-24"
					id="batch-import"
					bind:value={importText}
					placeholder={importMarkdown
						? '# Chapter 1\nPaste the manuscript here.'
						: 'Paste a script with one spoken line per row'}></textarea>
				<div class="flex flex-wrap items-center gap-2">
					<label class="btn relative focus-within:outline-2 focus-within:outline-signal">
						Choose text file
						<input
							class="sr-only"
							type="file"
							accept={importMarkdown
								? '.md,.markdown,.txt,text/markdown,text/plain'
								: '.txt,text/plain'}
							onchange={(event) => void readFile(event.currentTarget.files?.[0])}
						/>
					</label>
					<button
						type="button"
						class="btn btn-primary"
						onclick={importMarkdown ? importChapters : importLines}
						>{importMarkdown ? 'Append chapters' : 'Append lines'}</button
					>
				</div>
			</div>
		{/if}
		{#if scripts.batch.audiobook_title != null}
			<div class="card flex flex-wrap items-end gap-3 p-3">
				<label class="min-w-0 flex-1 space-y-1"
					><span class="field-label">Audiobook title</span>
					<input
						class="input"
						maxlength="120"
						bind:value={scripts.batch.audiobook_title}
						disabled={busy}
					/>
				</label>
				<span class="metric chip"
					>{scripts.batch.beats.filter((line) => line.chapter_title).length} chapter markers</span
				>
			</div>
		{/if}
		{#if !lineCount}
			<p class="card p-4 text-ink-secondary">Add a line or import a script to get started.</p>
		{:else}
			<ol class="space-y-2">
				{#each visible as { beat, index } (index)}
					<li class="card space-y-2 p-3">
						<div class="flex items-center justify-between gap-2">
							<div class="flex min-w-0 flex-wrap items-center gap-2">
								<label class="field-label metric" for={`batch-line-${index}`}
									>Line {index + 1}</label
								>
								{#if beat.chapter_title}<span class="chip chip-signal">{beat.chapter_title}</span
									>{/if}
								{#if beat.take != null}<span class="chip metric">Take {beat.take} selected</span
									>{/if}
							</div>
							<button
								type="button"
								class="btn btn-icon btn-ghost"
								aria-label={`Remove line ${index + 1}`}
								disabled={busy || scripts.busy || auditioning}
								onclick={() => {
									reviewIndex = null;
									scripts.batch.beats.splice(index, 1);
								}}
							>
								<Trash2 class="size-4" aria-hidden="true" />
							</button>
						</div>
						<textarea
							id={`batch-line-${index}`}
							class="textarea min-h-16"
							bind:value={beat.text}
							oninput={() => (beat.take = null)}
							maxlength={textLimit}
							disabled={busy || scripts.busy}></textarea>
						<div class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem]">
							<VoiceChoice
								label={`Voice for line ${index + 1}`}
								inherit="Current Speak voice"
								target={beat}
								disabled={busy || scripts.busy}
								onchange={(target: VoiceTarget) => {
									Object.assign(beat, target);
									beat.take = null;
								}}
							/>
							<label class="block space-y-1">
								<span class="field-label">Pause after (s)</span>
								<input
									class="input metric"
									type="number"
									min="0"
									max="10"
									step="0.1"
									value={beat.pause_after_sec ?? 0}
									disabled={busy || scripts.busy}
									onchange={(event) =>
										(beat.pause_after_sec = Math.max(
											0,
											Math.min(10, Number(event.currentTarget.value))
										))}
								/>
							</label>
						</div>
						<div class="flex flex-wrap items-center gap-2">
							<button
								type="button"
								class="btn btn-sm"
								aria-expanded={reviewIndex === index}
								disabled={!beat.text.trim() || busy || auditioning}
								onclick={() => review(index, beat)}
								>Compare takes<span class="sr-only"> for line {index + 1}</span></button
							>
							{#if reviewIndex === index}
								<button
									type="button"
									class="btn btn-sm"
									disabled={auditioning || busy}
									onclick={() => void audition(index)}
									>{auditioning ? 'Preparing take…' : `Listen to take ${candidate}`}</button
								>
								<button
									type="button"
									class="btn btn-sm btn-ghost"
									disabled={auditioning || busy || candidate <= 1}
									onclick={() => (candidate -= 1)}>Previous take</button
								>
								<button
									type="button"
									class="btn btn-sm btn-ghost"
									disabled={auditioning || busy}
									onclick={() => (candidate += 1)}>Next take</button
								>
								<button
									type="button"
									class="btn btn-sm btn-primary"
									disabled={auditioning ||
										busy ||
										heard !== candidate ||
										heardLine !== JSON.stringify(request().beats[index])}
									onclick={() => approve(index)}>Approve take {candidate}</button
								>
							{/if}
						</div>
						{#if matchingResult && result?.beats[index]}
							<div class="flex flex-wrap items-center gap-2">
								<button
									type="button"
									class="btn btn-sm"
									onclick={() => void play(result?.beats[index]?.startSec)}
								>
									Play at {formatTimestamp(result.beats[index].startSec)}
								</button>
								<button type="button" class="btn btn-sm" onclick={() => void render(index)}
									>Retry line {index + 1}</button
								>
								{#if result.beats[index].cached}<span class="chip">Reused audio</span>{/if}
							</div>
						{/if}
					</li>
				{/each}
			</ol>
			{#if lineCount > rowsPerPage}
				<div class="flex flex-wrap items-center gap-2">
					<button
						type="button"
						class="btn btn-sm"
						disabled={firstLine === 0}
						onclick={() => (page = firstLine / rowsPerPage - 1)}>Previous lines</button
					>
					<span class="metric text-[12px]"
						>{firstLine + 1}–{firstLine + visible.length} of {lineCount}</span
					>
					<button
						type="button"
						class="btn btn-sm"
						disabled={firstLine + visible.length >= lineCount}
						onclick={() => (page = firstLine / rowsPerPage + 1)}>Next lines</button
					>
				</div>
			{/if}
			<div class="flex flex-wrap items-end gap-2">
				<label class="space-y-1">
					<span class="field-label">Batch format</span>
					<select
						class="select"
						value={scripts.batch.format ?? 'wav'}
						disabled={busy || scripts.busy}
						onchange={(event) => {
							const format = event.currentTarget.value;
							if (format === 'wav' || format === 'mp3' || format === 'opus' || format === 'flac')
								scripts.batch.format = format;
						}}
					>
						<option value="wav">WAV</option><option value="mp3">MP3</option><option value="opus"
							>Opus</option
						><option value="flac">FLAC</option>
					</select>
				</label>
				<button
					type="button"
					class="btn btn-primary"
					disabled={busy || scripts.busy || (job !== null && !isTerminal(job))}
					onclick={() => void render()}
					>{scripts.batch.audiobook_title != null
						? 'Render or resume audiobook'
						: 'Render batch'}</button
				>
				{#if result}
					{#if result.hasAudiobook}<button
							type="button"
							class="btn"
							onclick={() => void downloadBook()}>Download M4B</button
						>{/if}
					<button type="button" class="btn" onclick={() => void play()}>Play batch</button>
					{#if result.hasSubtitles}
						<button type="button" class="btn" onclick={() => void subtitles('srt')}
							>Download SRT</button
						>
						<button type="button" class="btn" onclick={() => void subtitles('vtt')}
							>Download VTT</button
						>
					{/if}
				{/if}
				{#if job && !busy && !isTerminal(job)}
					<button type="button" class="btn" onclick={() => void refreshStatus()}
						>Refresh render status</button
					>
				{/if}
			</div>
		{/if}
		<RenderJob {job} {busy} oncancel={() => void cancel()} />
		{#if error}<ErrorNotice {error} compact />{/if}
	</div>
</section>
