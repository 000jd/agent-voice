<script lang="ts" module>
	export type Segment = { id: string; label: string; count?: number };
</script>

<script lang="ts">
	let {
		items,
		value,
		onchange,
		label
	}: {
		items: readonly Segment[];
		value: string;
		onchange: (id: string) => void;
		label: string;
	} = $props();
</script>

<div
	role="group"
	aria-label={label}
	class="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-control border border-rule-strong bg-panel p-1"
>
	{#each items as item (item.id)}
		<button
			type="button"
			aria-pressed={value === item.id}
			class={`h-8 shrink-0 rounded-control px-2.5 text-[12px] whitespace-nowrap transition-colors pointer-coarse:min-h-[44px] ${
				value === item.id
					? 'border border-rule-strong bg-highlight font-semibold text-on-highlight'
					: 'border border-transparent text-ink-secondary hover:bg-highlight-soft hover:text-ink'
			}`}
			onclick={() => onchange(item.id)}
		>
			{item.label}
			{#if item.count !== undefined}
				<span
					class={`metric ml-1 text-[10px] ${value === item.id ? 'text-on-highlight' : 'text-ink-muted'}`}
					>{item.count}</span
				>
			{/if}
		</button>
	{/each}
</div>
