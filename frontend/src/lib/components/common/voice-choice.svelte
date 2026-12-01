<script lang="ts">
	import type { VoiceTarget } from '#lib/api/types.js';
	import { studio } from '#lib/stores/studio.svelte.js';
	import { presetAvailability, presetId, uniquePresets } from '#lib/voices.js';

	let {
		label,
		inherit,
		target,
		onchange,
		disabled = false
	}: {
		label: string;
		inherit: string;
		target: VoiceTarget;
		onchange: (target: VoiceTarget) => void;
		disabled?: boolean;
	} = $props();

	const voices = $derived(studio.voices);
	const presets = $derived(
		uniquePresets(studio.presets).filter(
			(item) => presetAvailability(studio.engines, item) === 'ready'
		)
	);
	const value = $derived(
		target.voice
			? `voice:${target.voice}`
			: target.speaker
				? `preset:${target.engine}:${target.model}:${target.speaker}`
				: ''
	);

	function change(key: string) {
		const preset = presets.find((item) => `preset:${presetId(item)}` === key);
		onchange({
			voice: key.startsWith('voice:') ? key.slice(6) : null,
			speaker: preset?.speaker ?? null,
			engine: preset?.engineId ?? null,
			model: preset?.modelAlias ?? null
		});
	}
</script>

<label class="block min-w-0 space-y-1">
	<span class="field-label">{label}</span>
	<select class="select" {disabled} {value} onchange={(event) => change(event.currentTarget.value)}>
		<option value="">{inherit}</option>
		{#if target.voice && !voices.some((voice) => voice.id === target.voice)}
			<option {value}>Saved voice unavailable</option>
		{:else if target.speaker && !presets.some((preset) => `preset:${presetId(preset)}` === value)}
			<option {value}>Saved preset unavailable</option>
		{/if}
		{#if voices.length}
			<optgroup label="Your voices">
				{#each voices as voice (voice.id)}<option value={`voice:${voice.id}`}>{voice.name}</option
					>{/each}
			</optgroup>
		{/if}
		{#if presets.length}
			<optgroup label="Presets">
				{#each presets as preset (presetId(preset))}
					<option value={`preset:${presetId(preset)}`}
						>{preset.displayName} ({preset.engineId})</option
					>
				{/each}
			</optgroup>
		{/if}
	</select>
</label>
