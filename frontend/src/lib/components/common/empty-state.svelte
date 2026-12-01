<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		description = '',
		icon,
		children
	}: {
		title: string;
		description?: string;
		icon?: Snippet;
		children?: Snippet;
	} = $props();
</script>

<div class="flex flex-col items-start gap-3 rounded-panel border border-rule bg-surface p-6 md:p-7">
	{#if icon}
		<div
			class="flex size-10 items-center justify-center rounded-control border border-rule bg-panel text-ink-secondary"
		>
			{@render icon()}
		</div>
	{/if}
	<div class="max-w-[52ch]">
		<p class="text-[16px] font-semibold tracking-[-0.025em] text-ink">{title}</p>
		{#if description}
			<p class="mt-1 text-[13px] leading-5 text-ink-secondary">{description}</p>
		{/if}
	</div>
	{#if children}
		<div class="flex flex-wrap items-center gap-2">{@render children()}</div>
	{/if}
</div>
