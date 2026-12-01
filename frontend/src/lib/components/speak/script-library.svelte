<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Copy from '@lucide/svelte/icons/copy';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import ConfirmDialog from '#lib/components/common/confirm-dialog.svelte';
	import ErrorNotice from '#lib/components/common/error-notice.svelte';
	import { scripts } from '#lib/stores/scripts.svelte.js';

	let deleting = $state(false);

	onMount(() => {
		void scripts.refresh();
		return () => {
			void scripts.flush();
		};
	});

	$effect(() => {
		if (
			!scripts.pendingChanges ||
			!scripts.active ||
			scripts.busy ||
			scripts.saving ||
			scripts.error
		)
			return;
		const timer = window.setTimeout(() => void scripts.flush(), 600);
		return () => window.clearTimeout(timer);
	});

	function beforeUnload(event: BeforeUnloadEvent) {
		if (!untrack(() => scripts.pendingChanges)) return;
		event.preventDefault();
		event.returnValue = '';
	}
</script>

<svelte:window onbeforeunload={beforeUnload} />

<div
	class="relative space-y-2 border-b border-rule bg-panel px-4 py-3 md:px-5"
	aria-label="Saved scripts"
>
	<div class="flex flex-wrap items-center gap-2">
		<div class="min-w-[120px] flex-1">
			<select
				class="select"
				aria-label="Saved script"
				value={scripts.active?.id ?? ''}
				disabled={scripts.busy || scripts.saving}
				onchange={(event) => void scripts.open(event.currentTarget.value)}
			>
				<option value="" disabled>Unsaved script</option>
				{#each scripts.items as item (item.id)}
					<option value={item.id}>{item.title}</option>
				{/each}
			</select>
		</div>
		<button
			type="button"
			class="btn btn-sm"
			disabled={scripts.busy || scripts.saving}
			onclick={() => void scripts.create()}
		>
			<Plus class="size-3.5" aria-hidden="true" />
			{scripts.active ? 'New script' : 'Save script'}
		</button>
		{#if scripts.active}
			<button
				type="button"
				class="btn btn-icon btn-ghost"
				title="Duplicate script"
				aria-label="Duplicate script"
				disabled={scripts.busy || scripts.saving}
				onclick={() => void scripts.create(true)}
			>
				<Copy class="size-4" aria-hidden="true" />
			</button>
			<button
				type="button"
				class="btn btn-icon btn-ghost"
				title="Delete script"
				aria-label="Delete script"
				disabled={scripts.busy || scripts.saving}
				onclick={() => (deleting = true)}
			>
				<Trash2 class="size-4" aria-hidden="true" />
			</button>
		{/if}
	</div>
	{#if scripts.active}
		<div class="flex flex-wrap items-center gap-2">
			<input
				class="input min-w-[140px] flex-1"
				aria-label="Script name"
				maxlength="120"
				bind:value={scripts.title}
				disabled={scripts.busy}
			/>
			<span class="text-[12px] text-ink-secondary" role="status">
				{scripts.saving
					? 'Saving…'
					: scripts.error
						? 'Save needs attention'
						: scripts.pendingChanges
							? 'Unsaved edits'
							: 'Saved'}
			</span>
		</div>
	{/if}
	{#if scripts.error}
		<ErrorNotice
			error={scripts.error}
			compact
			onRetry={scripts.error.code === 'EDIT_CONFLICT'
				? null
				: scripts.active
					? () => void scripts.flush()
					: () => void scripts.refresh()}
		/>
		{#if scripts.error.code === 'EDIT_CONFLICT' && scripts.active}
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					class="btn btn-sm btn-primary"
					onclick={() => void scripts.create(true)}>Save edits as a copy</button
				>
				<button
					type="button"
					class="btn btn-sm"
					onclick={() => {
						if (scripts.active) void scripts.open(scripts.active.id, true);
					}}>Discard edits and reopen</button
				>
			</div>
		{/if}
	{/if}
</div>

<ConfirmDialog
	bind:open={deleting}
	title="Delete saved script"
	message="Delete this draft from the daemon?"
	confirmLabel="Delete script"
	danger
	onconfirm={() => void scripts.remove()}
/>
