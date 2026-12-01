<script lang="ts">
	import { onMount } from 'svelte';
	import { describeApiError } from '#lib/api/client.js';
	import { getLexicon, putLexicon } from '#lib/api/settings.js';
	import { synthesize } from '#lib/api/speak.js';
	import type { ApiErrorPayload, LexiconSnapshot } from '#lib/api/types.js';
	import { clipFromSynthesis } from '#lib/clips.js';
	import Dialog from '#lib/components/common/dialog.svelte';
	import ErrorNotice from '#lib/components/common/error-notice.svelte';
	import { buildSpeakRequest, validateLexiconProject, validateSpeak } from '#lib/speak.js';
	import { getPlayer } from '#lib/stores/player.svelte.js';
	import { speak } from '#lib/stores/speak.svelte.js';
	import { toasts } from '#lib/stores/toasts.svelte.js';

	type Scope = 'global' | 'project' | 'voice';
	const LIMIT = 200;
	const player = getPlayer();
	let {
		open = $bindable(false),
		initialTerm,
		onclose
	}: {
		open?: boolean;
		initialTerm: string;
		onclose: () => void;
	} = $props();

	let term = $state('');
	let replacement = $state('');
	let scope = $state<Scope>('global');
	let lexicon = $state<LexiconSnapshot | null>(null);
	let loading = $state(true);
	let busy = $state<'audition' | 'save' | null>(null);
	let error = $state<ApiErrorPayload | null>(null);
	let auditionId = $state<string | null>(null);
	const project = $derived(speak.config.project.trim() || null);
	const projectError = $derived(validateLexiconProject(speak.config.project));
	const voiceId = $derived(speak.config.mode === 'clone' ? speak.config.voiceId || null : null);
	const word = $derived(term.trim());
	const spelling = $derived(replacement.trim());
	const validTerm = $derived(word.length > 0 && word.length <= LIMIT);
	const key = $derived(word.normalize('NFC').toLowerCase().normalize('NFC'));
	const saved = $derived(
		lexicon && Object.hasOwn(lexicon.effective, key) ? lexicon.effective[key] : undefined
	);
	const auditionError = $derived(
		projectError ?? (validTerm ? validateSpeak(word, speak.config) : null)
	);
	const playingAudition = $derived(
		auditionId !== null && player.clip?.id === auditionId && player.playing
	);

	onMount(() => {
		term = initialTerm;
		scope = voiceId ? 'voice' : project && !projectError ? 'project' : 'global';
		if (projectError) loading = false;
		else void loadLexicon();
	});

	async function loadLexicon(): Promise<void> {
		try {
			lexicon = await getLexicon({ project, voiceId });
		} catch (caught) {
			error = describeApiError(caught);
		} finally {
			loading = false;
		}
	}

	async function audition(): Promise<void> {
		if (!validTerm || auditionError || busy) return;
		busy = 'audition';
		error = null;
		try {
			const result = await synthesize({
				...buildSpeakRequest(word, speak.config),
				format: 'wav',
				...(spelling ? { pronunciations: { [word]: spelling } } : {})
			});
			void speak.loadTakes();
			if (!open) return;
			const clip = clipFromSynthesis(result, `Pronunciation · ${word}`);
			auditionId = clip.id;
			if (player.clip?.id === clip.id) player.seekSeconds(0);
			await player.play(clip);
			if (player.clip?.id === clip.id && player.error) throw new Error(player.error);
		} catch (caught) {
			error = describeApiError(caught);
		} finally {
			busy = null;
		}
	}

	async function save(): Promise<void> {
		if (!validTerm || !spelling || busy) return;
		busy = 'save';
		error = null;
		try {
			await putLexicon({ word, replacement: spelling, scope, project, voiceId });
			toasts.success('Pronunciation saved', word);
			open = false;
			onclose();
		} catch (caught) {
			error = describeApiError(caught);
		} finally {
			busy = null;
		}
	}
</script>

<Dialog
	bind:open
	title="Pronunciation preview"
	description="Audition a word or phrase with the selected voice, then save a spelling to use again. Auditions appear in Takes."
	size="sm"
	{onclose}
>
	<div class="space-y-3">
		<div class="space-y-1">
			<label class="field-label" for="pronunciation-term">Script term</label>
			<input
				id="pronunciation-term"
				class="input"
				maxlength={LIMIT}
				bind:value={term}
				disabled={busy !== null}
			/>
			{#if word.length > LIMIT}
				<p class="text-[12px] text-warning">Choose a term of up to {LIMIT} characters.</p>
			{/if}
		</div>
		<div class="space-y-1">
			<label class="field-label" for="pronunciation-spelling">Say instead</label>
			<input
				id="pronunciation-spelling"
				class="input"
				maxlength={LIMIT}
				placeholder="Use current pronunciation"
				bind:value={replacement}
				disabled={busy !== null}
			/>
			{#if loading}
				<p class="text-[12px] text-ink-muted">Checking saved spelling…</p>
			{:else if saved !== undefined}
				<p class="text-[12px] break-words text-ink-secondary">
					Saved spelling: {saved || '(silence)'}
				</p>
			{:else if lexicon && validTerm}
				<p class="text-[12px] text-ink-muted">No saved spelling for this term.</p>
			{/if}
		</div>
		<div class="space-y-1">
			<label class="field-label" for="pronunciation-scope">Save rule for</label>
			<select id="pronunciation-scope" class="select" bind:value={scope} disabled={busy !== null}>
				{#if voiceId}<option value="voice">Selected voice</option>{/if}
				{#if project && !projectError}<option value="project">Project · {project}</option>{/if}
				<option value="global">All renders</option>
			</select>
		</div>
		{#if auditionError}<p class="text-[12px] text-warning">{auditionError}</p>{/if}
		{#if error}<ErrorNotice {error} compact />{/if}
	</div>
	{#snippet footer()}
		{#if playingAudition}
			<button type="button" class="btn" onclick={() => player.toggle()}>Pause audition</button>
		{/if}
		<button
			type="button"
			class="btn"
			disabled={!validTerm || !!auditionError || busy !== null}
			onclick={() => void audition()}
		>
			{busy === 'audition' ? 'Preparing…' : 'Audition'}
		</button>
		<button
			type="button"
			class="btn btn-primary"
			disabled={!validTerm || !spelling || busy !== null}
			onclick={() => void save()}
		>
			{busy === 'save' ? 'Saving…' : 'Save rule'}
		</button>
	{/snippet}
</Dialog>
