<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import LibraryIcon from '@lucide/svelte/icons/library';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Search from '@lucide/svelte/icons/search';
	import EmptyState from '#lib/components/common/empty-state.svelte';
	import ErrorNotice from '#lib/components/common/error-notice.svelte';
	import Segmented from '#lib/components/common/segmented.svelte';
	import CaptureRow from '#lib/components/library/capture-row.svelte';
	import HistoryRow from '#lib/components/library/history-row.svelte';
	import { LIBRARY_FILTERS, library, type LibraryFilter } from '#lib/stores/library.svelte.js';

	const filters = LIBRARY_FILTERS.map((filter) => ({ id: filter.id, label: filter.label }));

	let query = $state('');
	let searchTimer: ReturnType<typeof setTimeout> | undefined;

	function updateSearch(value: string): void {
		query = value;
		clearTimeout(searchTimer);
		searchTimer = setTimeout(() => void library.search(query), 200);
	}

	function refresh(): void {
		clearTimeout(searchTimer);
		void library.search(query);
	}

	onMount(() => {
		query = library.query;
		void library.refresh();
	});

	onDestroy(() => clearTimeout(searchTimer));
</script>

{#snippet libraryIcon()}
	<LibraryIcon class="size-5" aria-hidden="true" />
{/snippet}

<div class="h-full overflow-y-auto">
	<div class="sheet max-w-[1200px]">
		<div class="sheet-heading">
			<div>
				<h2>Audio & transcripts</h2>
				<p>Find recordings, generated takes and transcripts saved by this daemon.</p>
			</div>
			<button type="button" class="btn" onclick={refresh}>
				<RefreshCw class="size-4" aria-hidden="true" />
				Refresh library
			</button>
		</div>
		<div class="mt-4 flex flex-wrap items-center gap-2">
			<div class="relative min-w-[180px] flex-1">
				<Search
					class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted"
					aria-hidden="true"
				/>
				<label class="sr-only" for="library-search">Search the library</label>
				<input
					id="library-search"
					class="input h-9 pl-8"
					type="search"
					placeholder="Search scripts and transcripts"
					value={query}
					oninput={(event) => updateSearch(event.currentTarget.value)}
				/>
			</div>
			<Segmented
				items={filters}
				value={library.filter}
				label="Filter library"
				onchange={(id) => library.setFilter(id as LibraryFilter)}
			/>
		</div>

		{#if library.error}
			<div class="mt-3">
				<ErrorNotice error={library.error} onRetry={() => void library.refresh()} />
			</div>
		{/if}

		{#if library.loading}
			<div class="card mt-4 space-y-2 p-3" aria-busy="true" aria-label="Loading library">
				{#each Array.from({ length: 4 }, (_, index) => index) as index (index)}
					<div class="skeleton h-10 w-full"></div>
				{/each}
			</div>
		{:else if library.rows.length === 0 && !library.hasMore && !library.error}
			<div class="mt-4">
				<EmptyState
					title={library.query.trim()
						? 'No matching entries'
						: library.filter === 'all'
							? 'The library is empty'
							: `No ${filters.find((filter) => filter.id === library.filter)?.label.toLowerCase()} yet`}
					description={library.query.trim()
						? 'Try a different phrase or clear the search.'
						: library.filter === 'favorite'
							? 'Star a take in Speak or the Library to keep it here.'
							: 'Generate speech or transcribe a recording to add to the Library.'}
					icon={libraryIcon}
				>
					{#if library.query.trim()}
						<button
							type="button"
							class="btn"
							onclick={() => {
								query = '';
								refresh();
							}}>Clear search</button
						>
					{:else if library.filter === 'transcribe'}
						<a class="btn btn-primary" href={resolve('transcribe')}>Open Transcribe</a>
					{:else}
						<a class="btn btn-primary" href={resolve('speak')}>Open Speak</a>
						{#if library.filter === 'all'}
							<a class="btn" href={resolve('transcribe')}>Open Transcribe</a>
						{/if}
					{/if}
				</EmptyState>
			</div>
		{:else if library.rows.length > 0 || library.hasMore}
			<div class="card mt-4">
				<ul class="divide-y divide-rule">
					{#each library.rows as row (row.id)}
						{#if row.kind === 'history'}
							<HistoryRow item={row.item} />
						{:else}
							<CaptureRow
								capture={row.capture}
								href={`${resolve('transcribe')}?capture=${encodeURIComponent(row.capture.id)}`}
							/>
						{/if}
					{/each}
				</ul>
				{#if library.hasMore}
					<div class="border-t border-rule p-2">
						<button
							type="button"
							class="btn w-full"
							disabled={library.loadingMore}
							onclick={() => void library.loadMore()}
						>
							{library.loadingMore ? 'Loading…' : 'Load more'}
						</button>
					</div>
				{/if}
			</div>
		{/if}
	</div>
</div>
