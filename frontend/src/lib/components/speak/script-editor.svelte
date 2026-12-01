<script lang="ts">
	import { tick } from 'svelte';
	import GenerationStatus from '#lib/components/speak/generation-status.svelte';
	import MarkupToolbar from '#lib/components/speak/markup-toolbar.svelte';
	import PronunciationDialog from '#lib/components/speak/pronunciation-dialog.svelte';
	import { insertMarkup, type MarkupAction } from '#lib/markup.js';
	import { modeSummary } from '#lib/speak.js';
	import { speak } from '#lib/stores/speak.svelte.js';
	import { studio } from '#lib/stores/studio.svelte.js';

	let textarea = $state<HTMLTextAreaElement | null>(null);
	let pronunciationOpen = $state(false);
	let selectedTerm = $state('');
	let pronunciationButton = $state<HTMLButtonElement | null>(null);

	function openPronunciation(): void {
		const element = textarea;
		selectedTerm = element
			? element.value.slice(element.selectionStart, element.selectionEnd).trim()
			: '';
		pronunciationOpen = true;
	}

	async function restorePronunciationFocus(): Promise<void> {
		await tick();
		pronunciationButton?.focus();
	}

	async function insert(action: MarkupAction): Promise<void> {
		const element = textarea;
		if (!element) return;
		const result = insertMarkup(speak.text, element.selectionStart, element.selectionEnd, action);
		speak.text = result.text;
		await tick();
		element.focus();
		element.setSelectionRange(result.selectionStart, result.selectionEnd);
	}

	function onInsert(action: MarkupAction): void {
		void insert(action);
	}

	function onKeyDown(event: KeyboardEvent): void {
		if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
			event.preventDefault();
			void speak.generate();
		}
	}
</script>

<div class="flex min-h-[260px] flex-1 flex-col">
	<div class="work-heading shrink-0">
		<h2>Script</h2>
		<p class="metric text-[12px] text-ink-muted">
			{speak.characterCount} / 20,000 chars · {speak.wordCount} words
		</p>
	</div>

	<div class="flex min-h-[120px] flex-1 p-4 md:p-5">
		<label class="sr-only" for="script-text">Speech text</label>
		<textarea
			id="script-text"
			class="min-h-0 w-full resize-none rounded-control border-0 bg-transparent p-1 text-[19px] leading-[1.6] text-ink placeholder:text-ink-muted md:text-[23px]"
			bind:this={textarea}
			bind:value={speak.text}
			onkeydown={onKeyDown}
			spellcheck="true"
			placeholder="Write or paste the words you want to hear."
			aria-describedby="script-hint"
			data-testid="script-text"></textarea>
	</div>

	<div class="work-controls shrink-0">
		<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
			<MarkupToolbar disabled={!speak.config.markup} oninsert={onInsert} />
			<button
				type="button"
				class="btn btn-sm"
				bind:this={pronunciationButton}
				onclick={openPronunciation}
			>
				Pronunciation
			</button>
		</div>

		<div class="mt-3 flex flex-wrap items-center gap-2.5">
			<button
				type="button"
				class="btn btn-lg btn-primary"
				disabled={speak.busy || speak.validationError !== null}
				onclick={() => void speak.generate()}
			>
				{speak.busy ? 'Rendering…' : 'Generate speech'}
			</button>
			<span class="metric hidden text-[11px] text-ink-muted sm:inline">Ctrl/⌘ + Enter</span>
			<span
				id="script-hint"
				class="min-w-0 flex-1 text-right text-[12px] break-words text-ink-secondary"
			>
				{modeSummary(speak.config, studio.engines)}
			</span>
		</div>

		{#if !speak.config.markup}
			<p class="mt-1 text-[11px] text-ink-muted">
				Markup is off: bracketed tags are spoken literally for this take.
			</p>
		{/if}
		{#if speak.validationError}
			<p class="mt-1 text-[12px] text-warning" role="status">{speak.validationError}</p>
		{/if}

		<GenerationStatus />
	</div>
</div>

{#if pronunciationOpen}
	<PronunciationDialog
		bind:open={pronunciationOpen}
		initialTerm={selectedTerm}
		onclose={restorePronunciationFocus}
	/>
{/if}
