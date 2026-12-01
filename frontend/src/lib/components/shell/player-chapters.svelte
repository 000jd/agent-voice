<script lang="ts">
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { getCapture } from '#lib/api/captures.js';
	import { describeApiError } from '#lib/api/client.js';
	import { getHistoryItem } from '#lib/api/history.js';
	import type { ApiErrorPayload, Chapter, ChapterTarget } from '#lib/api/types.js';
	import { saveChapters } from '#lib/api/workspace.js';
	import Dialog from '#lib/components/common/dialog.svelte';
	import ErrorNotice from '#lib/components/common/error-notice.svelte';
	import { formatTimestamp } from '#lib/format.js';
	import { getPlayer } from '#lib/stores/player.svelte.js';

	let { target }: { target: ChapterTarget } = $props();
	const player = getPlayer();
	let open = $state(false);
	let busy = $state(false);
	let loaded = $state(false);
	let error = $state<ApiErrorPayload | null>(null);
	let chapterAt = $state(0);
	let revision = $state(0);
	let items = $state<Chapter[]>([]);
	const valid = $derived(
		items.length <= 200 &&
			items.every(
				(item) =>
					item.title.trim() &&
					Number.isFinite(item.time_sec) &&
					item.time_sec >= 0 &&
					item.time_sec < (player.clip?.durationSec || player.duration)
			)
	);

	async function load() {
		chapterAt = Math.max(
			0,
			Math.min(player.currentTime, (player.clip?.durationSec || player.duration) - 0.001)
		);
		open = true;
		loaded = false;
		busy = true;
		error = null;
		try {
			const owner =
				target.kind === 'history' ? await getHistoryItem(target.id) : await getCapture(target.id);
			items = owner.chapters?.chapters.map((chapter) => ({ ...chapter })) ?? [];
			revision = owner.chapters?.revision ?? 0;
			loaded = true;
			if (player.clip?.chapterTarget?.id === target.id) player.clip.chapters = owner.chapters;
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			busy = false;
		}
	}

	async function save() {
		if (!valid || busy) return;
		busy = true;
		error = null;
		try {
			const saved = await saveChapters(target.kind, target.id, {
				revision,
				chapters: items.map((item) => ({ ...item, title: item.title.trim() }))
			});
			if (player.clip?.chapterTarget?.id === target.id) player.clip.chapters = saved;
			open = false;
		} catch (failure) {
			error = describeApiError(failure);
		} finally {
			busy = false;
		}
	}
</script>

<button
	type="button"
	class="btn btn-ghost btn-icon"
	title="Chapters"
	aria-label="Chapters"
	onclick={() => void load()}
>
	<Bookmark class="size-4" aria-hidden="true" />
</button>

<Dialog
	bind:open
	title="Chapters"
	description="Name positions in this recording and jump to them from the player."
>
	{#if error}<ErrorNotice {error} onRetry={!loaded ? () => void load() : null} />{/if}
	{#if busy && !loaded}
		<p role="status" class="text-ink-muted">Loading chapters…</p>
	{:else if loaded}
		<div class="space-y-3">
			{#if items.length === 0}<p class="text-ink-secondary">
					No chapters saved for this recording.
				</p>{/if}
			{#each items as item, index (index)}
				<div
					class="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 rounded-panel border border-rule bg-panel p-3"
				>
					<label class="space-y-1">
						<span class="field-label">Chapter {index + 1} name</span>
						<input class="input" maxlength="120" bind:value={item.title} disabled={busy} />
					</label>
					<button
						type="button"
						class="btn btn-icon btn-ghost"
						aria-label={`Remove chapter ${index + 1}`}
						disabled={busy}
						onclick={() => items.splice(index, 1)}
					>
						<Trash2 class="size-4" aria-hidden="true" />
					</button>
					<label class="space-y-1">
						<span class="field-label">Position (seconds)</span>
						<input
							class="input metric"
							type="number"
							step="0.001"
							min="0"
							value={item.time_sec}
							disabled={busy}
							onchange={(event) => (item.time_sec = event.currentTarget.valueAsNumber)}
						/>
					</label>
					<button
						type="button"
						class="btn btn-sm metric"
						disabled={!Number.isFinite(item.time_sec)}
						onclick={() => player.seekSeconds(item.time_sec)}
						>Jump to {formatTimestamp(item.time_sec || 0)}</button
					>
				</div>
			{/each}
			<button
				type="button"
				class="btn"
				disabled={busy || items.length >= 200 || player.duration <= 0}
				onclick={() =>
					items.push({
						title: `Chapter ${items.length + 1}`,
						time_sec: Math.floor(chapterAt * 1000) / 1000
					})}
			>
				Add at {formatTimestamp(chapterAt)}
			</button>
			{#if !valid && items.length}<p class="text-warning">
					Name each chapter and use a time within the recording.
				</p>{/if}
		</div>
	{/if}
	{#snippet footer()}
		<button type="button" class="btn" onclick={() => (open = false)}>Close</button>
		<button
			type="button"
			class="btn btn-primary"
			disabled={!loaded || busy || !valid}
			onclick={() => void save()}>Save chapters</button
		>
	{/snippet}
</Dialog>
