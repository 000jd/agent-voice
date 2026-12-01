<script lang="ts">
	import Mic from '@lucide/svelte/icons/mic';
	import AudioRecorder from '#lib/components/common/audio-recorder.svelte';
	import Dropzone from '#lib/components/common/dropzone.svelte';
	import ErrorNotice from '#lib/components/common/error-notice.svelte';
	import { transcribe } from '#lib/stores/transcribe.svelte.js';

	let showRecorder = $state(false);

	function onFile(file: File): void {
		void transcribe.transcribe(file);
	}

	function onRecorded(blob: Blob): void {
		const type = blob.type || 'audio/webm';
		const extension = type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : 'webm';
		const file = new File([blob], `recording-${Date.now()}.${extension}`, { type });
		showRecorder = false;
		void transcribe.transcribe(file);
	}
</script>

<div class="shrink-0 space-y-2 border-b border-rule bg-panel px-4 py-3 md:px-5">
	<Dropzone
		id="transcribe-file"
		compact
		label={transcribe.uploading ? 'Transcribing…' : 'Drop audio or video, or choose a file'}
		hint="WAV, FLAC, Ogg, MP3, M4A, MP4, WebM"
		accept="audio/*,video/*,.wav,.mp3,.flac,.ogg,.opus,.m4a,.aac,.mp4,.webm,.mkv,.mov"
		disabled={transcribe.uploading}
		onfile={onFile}
	/>

	{#if transcribe.uploading}
		<div class="space-y-1">
			<div class="progress-track">
				<div
					class="progress-fill"
					style={`width: ${Math.round(transcribe.uploadRatio * 100)}%`}
				></div>
			</div>
			<p class="metric text-[11px] text-ink-secondary" aria-live="polite">
				{transcribe.uploadRatio >= 1
					? 'Transcribing audio…'
					: `Uploading ${Math.round(transcribe.uploadRatio * 100)}%`}
			</p>
		</div>
	{/if}

	<div class="flex items-center gap-2">
		<button
			type="button"
			class="btn btn-sm"
			disabled={transcribe.uploading}
			aria-expanded={showRecorder}
			onclick={() => (showRecorder = !showRecorder)}
		>
			<Mic class="size-3.5" aria-hidden="true" />
			{showRecorder ? 'Hide recorder' : 'Record'}
		</button>
		<span class="metric min-w-0 truncate text-[11px] text-ink-muted">
			{transcribe.engineId || 'no ASR engine'} · {transcribe.modelAlias || '—'}
		</span>
	</div>

	{#if showRecorder}
		<div class="rounded-control border border-rule bg-surface p-2">
			<AudioRecorder disabled={transcribe.uploading} onrecorded={onRecorded} />
		</div>
	{/if}

	{#if transcribe.uploadError}
		<ErrorNotice error={transcribe.uploadError} compact />
	{/if}
</div>
