<script lang="ts">
	import type { Job } from '#lib/api/types.js';
	let { job, busy, oncancel }: { job: Job | null; busy: boolean; oncancel: () => void } = $props();
</script>

{#if busy || job}
	<div class="space-y-2 rounded-panel border border-rule bg-panel p-3">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<p role="status" class="text-[13px] font-medium">
				{job?.status === 'succeeded'
					? 'Render complete'
					: job?.status === 'cancelled'
						? 'Render cancelled'
						: job?.status === 'failed'
							? 'Render failed'
							: job?.message || 'Starting render…'}
			</p>
			{#if busy && job}
				<button type="button" class="btn btn-sm" onclick={oncancel}>Cancel render</button>
			{/if}
		</div>
		{#if busy}
			<progress
				class="h-2 w-full accent-signal"
				aria-label="Render progress"
				value={job?.progress ?? 0}
				max="1"
			></progress>
		{/if}
	</div>
{/if}
