<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import ErrorNotice from '#lib/components/common/error-notice.svelte';
	import { formatClock, relativeTime, shortText } from '#lib/format.js';
	import { transcribe } from '#lib/stores/transcribe.svelte.js';

	let { onselect, ondelete }: { onselect: (id: string) => void; ondelete: (id: string) => void } =
		$props();
</script>

<div class="flex h-full min-h-0 flex-col">
	<div class="work-heading shrink-0">
		<h2>
			Captures <span class="metric text-[11px] text-ink-muted">{transcribe.captures.length}</span>
		</h2>
		<button
			type="button"
			class="btn btn-sm btn-ghost"
			onclick={() => void transcribe.loadCaptures()}
		>
			Refresh
		</button>
	</div>
	<div class="min-h-0 flex-1 overflow-y-auto">
		{#if transcribe.listError}
			<div class="p-3">
				<ErrorNotice
					error={transcribe.listError}
					compact
					onRetry={() => void transcribe.loadCaptures()}
				/>
			</div>
		{:else if transcribe.listLoading && transcribe.captures.length === 0}
			<div class="space-y-1 px-3">
				{#each Array.from({ length: 4 }, (_, index) => index) as index (index)}
					<div class="skeleton h-9 w-full"></div>
				{/each}
			</div>
		{:else if transcribe.captures.length === 0}
			<p class="px-3 py-3 text-[12px] leading-5 text-ink-secondary">
				Your transcriptions will appear here.
			</p>
		{:else}
			<ul class="divide-y divide-rule">
				{#each transcribe.captures as capture (capture.id)}
					<li class="group flex items-center gap-1 pl-1">
						<button
							type="button"
							class="btn btn-ghost btn-icon shrink-0"
							aria-label={`Play ${capture.title || 'capture'}`}
							onclick={() => transcribe.playCapture(capture)}
						>
							<Play class="size-3.5" aria-hidden="true" />
						</button>
						<button
							type="button"
							class={`min-w-0 flex-1 rounded-control px-1.5 py-1.5 text-left ${
								transcribe.selectedId === capture.id
									? 'bg-highlight-soft ring-1 ring-rule-strong ring-inset'
									: 'hover:bg-surface-hover'
							}`}
							aria-pressed={transcribe.selectedId === capture.id}
							onclick={() => onselect(capture.id)}
						>
							<span class="block truncate text-[12px] text-ink">
								{shortText(capture.title || capture.transcript || 'Untitled capture', 48)}
							</span>
							<span class="metric block truncate text-[11px] text-ink-muted">
								{formatClock(capture.durationSec)} · {capture.segmentsCount} seg · {relativeTime(
									capture.createdAt
								)}
							</span>
						</button>
						<button
							type="button"
							class="btn btn-ghost btn-icon shrink-0 text-ink-muted hover:text-danger"
							aria-label={`Delete ${capture.title || 'capture'}`}
							onclick={() => ondelete(capture.id)}
						>
							<Trash2 class="size-3.5" aria-hidden="true" />
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>
