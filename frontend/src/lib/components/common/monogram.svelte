<script lang="ts">
	import { initials } from '#lib/voices.js';

	let {
		name,
		size = 'md',
		kind = 'voice'
	}: {
		name: string;
		size?: 'sm' | 'md' | 'lg';
		kind?: 'voice' | 'preset';
	} = $props();

	const dimensions = $derived(
		size === 'lg'
			? 'size-12 text-[15px]'
			: size === 'sm'
				? 'size-7 text-[10px]'
				: 'size-9 text-[12px]'
	);
	const tones = ['var(--highlight)', 'var(--signal)', '#cbd8c1', '#e8c5b2'];
	const tone = $derived(
		kind === 'preset'
			? 'var(--surface-hover)'
			: (tones[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % tones.length] ??
					tones[0])
	);
	const toneInk = $derived(kind === 'preset' ? 'var(--text)' : 'var(--on-highlight)');
</script>

<span
	class={`monogram shrink-0 ${dimensions} ${kind === 'preset' ? 'border-dashed' : ''}`}
	style={`background:${tone};color:${toneInk}`}
	aria-hidden="true">{initials(name)}</span
>
