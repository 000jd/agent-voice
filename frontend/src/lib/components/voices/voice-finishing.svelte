<script lang="ts">
	import { onMount } from 'svelte';
	import { describeApiError } from '#lib/api/client.js';
	import type { ApiErrorPayload, VoiceFinishing, VoiceSummary } from '#lib/api/types.js';
	import { patchVoice, previewVoice } from '#lib/api/voices.js';
	import { clipFromPreview } from '#lib/clips.js';
	import Dialog from '#lib/components/common/dialog.svelte';
	import ErrorNotice from '#lib/components/common/error-notice.svelte';
	import { getPlayer } from '#lib/stores/player.svelte.js';
	import { studio } from '#lib/stores/studio.svelte.js';
	import { toasts } from '#lib/stores/toasts.svelte.js';

	let { open = $bindable(false), voice }: { open?: boolean; voice: VoiceSummary } = $props();
	const neutral: VoiceFinishing = { bass_db: 0, treble_db: 0, compression: false };
	const bands = [
		{ key: 'bass_db', label: 'Bass' },
		{ key: 'treble_db', label: 'Treble' }
	] as const;
	const player = getPlayer();
	let preset = $state<VoiceFinishing>({ ...neutral });
	let error = $state<ApiErrorPayload | null>(null);
	let busy = $state(false);
	let auditionId = $state('');
	onMount(() => {
		preset = { ...(voice.finishing ?? neutral) };
	});

	async function audition(finished: boolean): Promise<void> {
		busy = true;
		error = null;
		try {
			const result = await previewVoice(
				voice.id,
				'A little more clarity makes every word easier to hear.',
				undefined,
				undefined,
				finished ? preset : neutral
			);
			if (!open) return;
			const clip = clipFromPreview(result, `${voice.name} · ${finished ? 'Finished' : 'Original'}`);
			auditionId = clip.id;
			if (player.clip?.id === clip.id) player.seekSeconds(0);
			await player.play(clip);
			if (player.error) throw new Error(player.error);
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			busy = false;
		}
	}

	async function save(): Promise<void> {
		busy = true;
		error = null;
		try {
			await patchVoice(voice.id, { finishing: preset });
			await studio.refreshVoices();
			toasts.success('Voice finishing saved', voice.name);
			open = false;
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			busy = false;
		}
	}
</script>

<Dialog
	bind:open
	title="Voice finishing"
	description={`Adjust the tone and dynamics of ${voice.name}.`}
	size="sm"
>
	<div class="space-y-3" aria-busy={busy}>
		{#each bands as band (band.key)}
			<label
				class="grid grid-cols-[5rem_minmax(0,1fr)_4rem] items-center gap-2 border-b border-rule pb-3"
			>
				<span class="field-label">{band.label}</span>
				<input
					class="w-full accent-signal"
					type="range"
					min="-9"
					max="9"
					step="1"
					bind:value={preset[band.key]}
					disabled={busy}
				/>
				<span class="metric text-right text-[12px] text-ink-secondary" aria-hidden="true"
					>{preset[band.key] > 0 ? '+' : ''}{preset[band.key]} dB</span
				>
			</label>
		{/each}
		<label class="flex items-center gap-2"
			><input type="checkbox" class="checkbox" bind:checked={preset.compression} disabled={busy} /> Smooth
			loud peaks</label
		>
		<div class="flex flex-wrap gap-2">
			<button type="button" class="btn btn-sm" disabled={busy} onclick={() => void audition(false)}
				>Listen to original</button
			>
			<button type="button" class="btn btn-sm" disabled={busy} onclick={() => void audition(true)}
				>Listen with finishing</button
			>
			{#if player.clip?.id === auditionId && player.playing}
				<button type="button" class="btn btn-sm" onclick={() => player.toggle()}
					>Pause preview</button
				>
			{/if}
		</div>
		{#if error}<ErrorNotice {error} compact />{/if}
	</div>
	{#snippet footer()}
		<button type="button" class="btn" disabled={busy} onclick={() => (preset = { ...neutral })}
			>Reset</button
		>
		<button type="button" class="btn btn-primary" disabled={busy} onclick={() => void save()}
			>Save finishing</button
		>
	{/snippet}
</Dialog>
