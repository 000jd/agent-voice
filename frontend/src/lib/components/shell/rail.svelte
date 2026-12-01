<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import AudioLines from '@lucide/svelte/icons/audio-lines';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { NAV_ITEMS } from '#lib/nav.js';

	let { collapsed = $bindable(false) }: { collapsed?: boolean } = $props();

	const currentPath = $derived(page.url.pathname.replace(/\/+$/, '') || '/');

	function hrefFor(href: (typeof NAV_ITEMS)[number]['href']): string {
		return resolve(href).replace(/\/+$/, '') || '/';
	}

	const items = $derived(
		NAV_ITEMS.map((item) => {
			const href = hrefFor(item.href);
			return { ...item, href, active: currentPath === href };
		})
	);
</script>

<nav
	aria-label="Studio sections"
	class="shrink-0 border-rule-strong bg-panel max-md:order-last max-md:border-t max-md:pb-[env(safe-area-inset-bottom)] md:h-dvh md:border-r"
>
	<!-- Desktop rail: 224px expanded, 64px collapsed. -->
	<div
		class={`hidden h-full flex-col md:flex ${collapsed ? 'w-[64px]' : 'w-[224px]'}`}
		data-testid="rail"
	>
		<a
			href={hrefFor('speak')}
			class="flex h-[64px] shrink-0 items-center gap-3 border-b border-rule-strong px-[14px] focus-visible:outline-offset-[-2px]"
			aria-label="agent-voice Studio"
		>
			<span
				class="flex size-8 shrink-0 items-center justify-center rounded-control border border-rule-strong bg-signal text-on-signal"
				aria-hidden="true"
			>
				<AudioLines class="size-4" />
			</span>
			{#if !collapsed}
				<span class="min-w-0">
					<span class="block truncate text-[16px] leading-5 font-semibold tracking-[-0.045em]"
						>agent-voice</span
					>
					<span class="metric block text-[10px] leading-3 text-ink-muted">Studio</span>
				</span>
			{/if}
		</a>

		<ul class="flex flex-1 flex-col gap-1.5 overflow-y-auto p-3">
			{#each items as item (item.href)}
				<li>
					<a
						href={item.href}
						aria-current={item.active ? 'page' : undefined}
						title={collapsed ? item.label : undefined}
						class={`flex h-11 items-center gap-3 rounded-control border px-3 text-[14px] transition-colors ${
							item.active
								? 'border-rule-strong bg-highlight font-semibold text-on-highlight shadow-[2px_2px_0_var(--rule-strong)]'
								: 'border-transparent text-ink-secondary hover:border-rule hover:bg-surface-hover hover:text-ink'
						} ${collapsed ? 'justify-center px-0' : ''}`}
					>
						<item.icon class="size-4 shrink-0" aria-hidden="true" />
						<span class={collapsed ? 'sr-only' : 'truncate'}>{item.label}</span>
					</a>
				</li>
			{/each}
		</ul>

		<div class="shrink-0 border-t border-rule p-2">
			<button
				type="button"
				class="btn btn-ghost btn-sm w-full gap-2 {collapsed ? 'justify-center' : 'justify-start'}"
				aria-label={collapsed ? 'Expand navigation rail' : 'Collapse navigation rail'}
				onclick={() => (collapsed = !collapsed)}
			>
				{#if collapsed}
					<ChevronRight class="size-4" aria-hidden="true" />
				{:else}
					<ChevronLeft class="size-4" aria-hidden="true" />
					<span>Collapse</span>
				{/if}
			</button>
		</div>
	</div>

	<ul class="grid grid-cols-4 sm:grid-cols-7 md:hidden">
		{#each items as item (item.href)}
			<li class="min-w-0 border-r border-b border-rule last:border-r-0">
				<a
					href={item.href}
					aria-current={item.active ? 'page' : undefined}
					class={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 text-[12px] ${
						item.active ? 'bg-highlight font-semibold text-on-highlight' : 'text-ink-secondary'
					}`}
				>
					<item.icon class="size-4" aria-hidden="true" />
					<span class="truncate">{item.label}</span>
				</a>
			</li>
		{/each}
	</ul>
</nav>
