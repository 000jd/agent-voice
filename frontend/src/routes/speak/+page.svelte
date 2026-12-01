<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import BatchEditor from '#lib/components/speak/batch-editor.svelte';
	import ScriptLibrary from '#lib/components/speak/script-library.svelte';
	import Segmented from '#lib/components/common/segmented.svelte';
	import CloneDialog from '#lib/components/voices/clone-dialog.svelte';
	import ScriptEditor from '#lib/components/speak/script-editor.svelte';
	import SpeakInspector from '#lib/components/speak/speak-inspector.svelte';
	import TakeList from '#lib/components/speak/take-list.svelte';
	import VoicePicker from '#lib/components/speak/voice-picker.svelte';
	import { speak } from '#lib/stores/speak.svelte.js';
	import { studio } from '#lib/stores/studio.svelte.js';

	let view = $state<'voice' | 'script' | 'inspector'>('script');

	let editor = $state<'script' | 'batch'>('script');
	const editors = [
		{ id: 'script', label: 'Script' },
		{ id: 'batch', label: 'Batch' }
	];

	const views = [
		{ id: 'voice', label: 'Voice' },
		{ id: 'script', label: 'Script' },
		{ id: 'inspector', label: 'Voice settings' }
	];

	onMount(() => {
		if (studio.engines.length === 0) void studio.refreshCatalog();
	});

	$effect(() => {
		if (studio.catalogLoading) return;
		const engines = studio.engines;
		const voices = studio.voices;
		const presets = studio.presets;
		if (engines.length === 0 && voices.length === 0 && presets.length === 0) return;
		speak.init();
		speak.syncCatalog();
	});

	onDestroy(() => {
		speak.dispose();
	});
</script>

<div class="flex h-full min-h-0 flex-col">
	<div class="work-tabs">
		<Segmented
			items={views}
			value={view}
			label="Speak pane"
			onchange={(id) => (view = id as typeof view)}
		/>
	</div>

	<div class="work-layout">
		<aside
			id="speak-pane-voice"
			class={`${view === 'voice' ? 'flex' : 'hidden'} work-pane w-full shrink-0 xl:flex xl:w-[clamp(210px,17vw,260px)]`}
			aria-label="Voice picker"
		>
			<VoicePicker onselect={() => (view = 'script')} />
		</aside>

		<section
			id="speak-pane-script"
			class={`${view === 'script' ? 'flex' : 'hidden'} work-editor xl:flex`}
			aria-label="Script editor"
		>
			<div class="px-4 pt-3 md:px-5">
				<Segmented
					items={editors}
					value={editor}
					label="Narration workflow"
					onchange={(id) => (editor = id === 'batch' ? 'batch' : 'script')}
				/>
			</div>
			<ScriptLibrary />
			<div class={editor === 'script' ? 'flex flex-1 flex-col' : 'hidden'}>
				<ScriptEditor />
				<TakeList />
			</div>
			<div class={editor === 'batch' ? '' : 'hidden'}>
				<BatchEditor />
			</div>
		</section>

		<aside
			id="speak-pane-inspector"
			class={`${view === 'inspector' ? 'flex' : 'hidden'} work-pane w-full shrink-0 xl:flex xl:w-[clamp(225px,19vw,290px)]`}
			aria-label="Generation inspector"
		>
			<SpeakInspector />
		</aside>
	</div>
</div>

<CloneDialog />
