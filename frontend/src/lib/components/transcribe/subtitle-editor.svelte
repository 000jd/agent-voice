<script lang="ts">
	import Captions from '@lucide/svelte/icons/captions';
	import { patchCapture } from '#lib/api/captures.js';
	import { describeApiError } from '#lib/api/client.js';
	import type { components } from '#lib/api/schema.js';
	import type { ApiErrorPayload, CaptureDetail } from '#lib/api/types.js';
	import Dialog from '#lib/components/common/dialog.svelte';
	import ErrorNotice from '#lib/components/common/error-notice.svelte';
	import { formatTimestamp } from '#lib/format.js';
	import { transcribe } from '#lib/stores/transcribe.svelte.js';
	import { toasts } from '#lib/stores/toasts.svelte.js';

	let { capture, onseek }: { capture: CaptureDetail; onseek: (seconds: number) => void } = $props();
	type Cue = components['schemas']['SubtitleCue'];
	let cues = $state<Cue[]>([]);
	let revision = $state(0);
	let open = $state(false);
	let saving = $state(false);
	let error = $state<ApiErrorPayload | null>(null);
	let first = $state(0);
	const size = 15;
	const page = $derived(
		cues.slice(first, first + size).map((cue, offset) => ({ cue, index: first + offset }))
	);
	const invalid = $derived(
		cues.findIndex(
			(cue, index) =>
				!cue.text.trim() ||
				!Number.isFinite(cue.start_sec) ||
				!Number.isFinite(cue.end_sec) ||
				cue.start_sec < (cues[index - 1]?.start_sec ?? 0) ||
				cue.start_sec >= cue.end_sec ||
				cue.end_sec > capture.durationSec + 0.001
		)
	);

	function begin() {
		cues = capture.segments.map((segment) => ({
			start_sec: segment.startSec,
			end_sec: segment.endSec,
			text: segment.text
		}));
		revision = capture.subtitleRevision;
		first = 0;
		error = null;
		open = true;
	}

	function add() {
		const start = cues.at(-1)?.end_sec ?? 0;
		cues.push({ start_sec: start, end_sec: Math.min(capture.durationSec, start + 2), text: '' });
		first = Math.floor((cues.length - 1) / size) * size;
	}

	async function save() {
		if (saving || invalid !== -1) return;
		saving = true;
		error = null;
		try {
			const updated = await patchCapture(capture.id, {
				cues: $state.snapshot(cues),
				subtitle_revision: revision
			});
			if (transcribe.detail?.id === updated.id) transcribe.detail = updated;
			void transcribe.loadCaptures();
			toasts.success('Subtitles saved');
			open = false;
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			saving = false;
		}
	}
</script>

<button type="button" class="btn btn-sm" onclick={begin}>
	<Captions class="size-4" aria-hidden="true" /> Edit subtitles
</button>

<Dialog
	bind:open
	size="lg"
	title="Edit subtitles"
	description="Set cue times in seconds. Saved cues are used in SRT and VTT exports."
>
	<div class="space-y-3">
		{#if error}<ErrorNotice {error} />{/if}
		{#each page as { cue, index } (index)}
			<div class="card space-y-2 p-3">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<label class="field-label" for={`subtitle-${index}`}>Cue {index + 1}</label>
					<div class="flex gap-1">
						<button
							type="button"
							class="btn btn-sm metric"
							disabled={!Number.isFinite(cue.start_sec)}
							onclick={() => onseek(cue.start_sec)}
							>Play from {formatTimestamp(cue.start_sec || 0)}</button
						>
						<button
							type="button"
							class="btn btn-sm btn-danger"
							disabled={saving}
							aria-label={`Remove cue ${index + 1}`}
							onclick={() => {
								cues.splice(index, 1);
								if (!cues[first]) first = Math.max(0, first - size);
							}}>Remove</button
						>
					</div>
				</div>
				<div class="grid grid-cols-2 gap-2">
					<label class="space-y-1">
						<span class="field-label">Start (s)</span>
						<input
							class="input metric"
							type="number"
							min="0"
							step="0.001"
							value={cue.start_sec}
							disabled={saving}
							oninput={(event) => (cue.start_sec = event.currentTarget.valueAsNumber)}
						/>
					</label>
					<label class="space-y-1">
						<span class="field-label">End (s)</span>
						<input
							class="input metric"
							type="number"
							min="0"
							step="0.001"
							value={cue.end_sec}
							disabled={saving}
							oninput={(event) => (cue.end_sec = event.currentTarget.valueAsNumber)}
						/>
					</label>
				</div>
				<textarea
					id={`subtitle-${index}`}
					class="textarea"
					rows="2"
					maxlength="20000"
					bind:value={cue.text}
					disabled={saving}></textarea>
			</div>
		{/each}
		<div class="flex flex-wrap items-center gap-2">
			<button
				type="button"
				class="btn"
				disabled={saving || (cues.at(-1)?.end_sec ?? 0) >= capture.durationSec}
				onclick={add}>Add cue</button
			>
			{#if cues.length > size}
				<button
					type="button"
					class="btn btn-sm"
					disabled={first === 0}
					onclick={() => (first -= size)}>Previous cues</button
				>
				<span class="metric text-[12px]">{first + 1}–{first + page.length} of {cues.length}</span>
				<button
					type="button"
					class="btn btn-sm"
					disabled={first + size >= cues.length}
					onclick={() => (first += size)}>Next cues</button
				>
			{/if}
		</div>
		{#if invalid !== -1}
			<p class="text-warning">
				Cue {invalid + 1} needs text and chronological times within the recording.
			</p>
		{/if}
	</div>
	{#snippet footer()}
		<button type="button" class="btn" onclick={() => (open = false)}>Close</button>
		<button
			type="button"
			class="btn btn-primary"
			disabled={saving || invalid !== -1}
			onclick={() => void save()}
		>
			{saving ? 'Saving…' : 'Save subtitles'}
		</button>
	{/snippet}
</Dialog>
