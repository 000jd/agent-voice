<script lang="ts">
	import { clamp, formatClock } from '#lib/format.js';
	import type { PlaybackRange } from '#lib/stores/player.svelte.js';

	let {
		peaks,
		progress,
		playing = false,
		currentTime = 0,
		duration = 0,
		onSeek,
		loop = null,
		onSelect,
		label = 'Seek audio',
		height = 'md',
		markers = []
	}: {
		peaks: number[];
		progress: number;
		playing?: boolean;
		currentTime?: number;
		duration?: number;
		onSeek: (ratio: number) => void;
		loop?: PlaybackRange | null;
		onSelect?: (start: number, end: number) => void;
		label?: string;
		height?: 'sm' | 'md';
		markers?: readonly number[];
	} = $props();

	let pointerId = $state<number | null>(null);
	let draft = $state<{ from: number; to: number } | null>(null);

	const bars = $derived(peaks.map((peak) => clamp(peak, 0.06, 1)));
	const activeBar = $derived(Math.min(bars.length - 1, Math.floor(progress * bars.length)));
	const selection = $derived(
		draft
			? { start: Math.min(draft.from, draft.to), end: Math.max(draft.from, draft.to) }
			: loop && duration > 0
				? { start: loop.start / duration, end: loop.end / duration }
				: null
	);

	function pointerRatio(event: PointerEvent): number {
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		return rect.width > 0 ? clamp((event.clientX - rect.left) / rect.width, 0, 1) : 0;
	}

	function onPointerDown(event: PointerEvent): void {
		if (event.button !== 0 || pointerId !== null) return;
		pointerId = event.pointerId;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		const ratio = pointerRatio(event);
		if (onSelect) draft = { from: ratio, to: ratio };
		else onSeek(ratio);
	}

	function onPointerMove(event: PointerEvent): void {
		if (pointerId !== event.pointerId) return;
		const ratio = pointerRatio(event);
		if (draft) draft.to = ratio;
		else onSeek(ratio);
	}

	function onPointerUp(event: PointerEvent): void {
		if (pointerId !== event.pointerId) return;
		const target = event.currentTarget as HTMLElement;
		if (draft && onSelect && event.type === 'pointerup') {
			const to = pointerRatio(event);
			if (Math.abs(draft.from - to) * target.getBoundingClientRect().width >= 4) {
				onSelect(Math.min(draft.from, to) * duration, Math.max(draft.from, to) * duration);
			} else {
				onSeek(to);
			}
		}
		pointerId = null;
		draft = null;
	}

	function onKeyDown(event: KeyboardEvent): void {
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			event.preventDefault();
			const step = (event.key === 'ArrowLeft' ? -1 : 1) * 5;
			if (duration > 0) onSeek((currentTime + step) / duration);
			else onSeek(clamp(progress + step / 100, 0, 1));
		}
		if (event.key === 'Home') {
			event.preventDefault();
			onSeek(0);
		}
		if (event.key === 'End') {
			event.preventDefault();
			onSeek(1);
		}
	}
</script>

<div
	class={`relative w-full touch-none select-none ${onSelect ? 'cursor-crosshair' : 'cursor-pointer'} ${height === 'sm' ? 'h-6' : 'h-8'}`}
	role="slider"
	tabindex="0"
	aria-label={label}
	aria-valuemin={0}
	aria-valuemax={duration > 0 ? Math.round(duration * 100) : 100}
	aria-valuenow={duration > 0 ? Math.round(currentTime * 100) : Math.round(progress * 100)}
	aria-valuetext={duration > 0 ? formatClock(currentTime) : `${Math.round(progress * 100)}%`}
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={onPointerUp}
	onlostpointercapture={onPointerUp}
	onkeydown={onKeyDown}
>
	{#if peaks.length === 0}
		<div class="absolute top-1/2 right-0 left-0 h-px bg-wave-idle"></div>
	{:else}
		<svg
			class="h-full w-full"
			viewBox={`0 0 ${bars.length * 10} 32`}
			preserveAspectRatio="none"
			aria-hidden="true"
		>
			{#each bars as value, index (index)}
				<rect
					x={index * 10 + 1}
					y={16 - Math.max(2, value * 30) / 2}
					width="6"
					height={Math.max(2, value * 30)}
					rx="1"
					class={index <= activeBar ? 'fill-signal' : 'fill-wave-idle'}
					class:playback-beat={playing && pointerId === null && Math.abs(index - activeBar) < 3}
				/>
			{/each}
		</svg>
	{/if}
	{#if selection}
		<div
			class="pointer-events-none absolute inset-y-0 border-x border-highlight bg-highlight/15"
			style:left={`${selection.start * 100}%`}
			style:width={`${(selection.end - selection.start) * 100}%`}
			aria-hidden="true"
		></div>
	{/if}
	{#if duration > 0}
		{#each markers as seconds, index (index)}
			<span
				class="pointer-events-none absolute top-0 h-2 w-[2px] bg-highlight"
				style:left={`${clamp(seconds / duration, 0, 1) * 100}%`}
				aria-hidden="true"
			></span>
		{/each}
	{/if}
	<div
		class="pointer-events-none absolute top-0 bottom-0 w-px bg-signal"
		style={`left: ${clamp(progress, 0, 1) * 100}%`}
	></div>
</div>

<style>
	@media (prefers-reduced-motion: no-preference) {
		.playback-beat {
			transform-box: fill-box;
			transform-origin: center;
			animation: waveform-beat 820ms ease-in-out infinite;
		}

		.playback-beat:nth-child(2n) {
			animation-delay: -260ms;
		}

		.playback-beat:nth-child(3n) {
			animation-delay: -540ms;
		}
	}

	@keyframes waveform-beat {
		0%,
		100% {
			transform: scaleY(1);
		}
		50% {
			transform: scaleY(0.62);
		}
	}
</style>
