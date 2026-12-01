<script lang="ts">
	import AudioLines from '@lucide/svelte/icons/audio-lines';
	import ErrorNotice from '#lib/components/common/error-notice.svelte';
	import { auth } from '#lib/stores/auth.svelte.js';

	let key = $state('');
	let inputError = $state('');

	async function submit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		inputError = '';
		const ok = await auth.submit(key);
		if (ok) key = '';
		else if (auth.state === 'required') inputError = 'That key does not match this daemon.';
	}
</script>

<svelte:head>
	<title>Connect · agent-voice</title>
</svelte:head>

<div class="flex min-h-dvh items-center justify-center bg-canvas p-4">
	<div class="w-full max-w-[440px]">
		<div class="mb-5 flex items-center gap-2.5">
			<span
				class="flex size-[42px] items-center justify-center rounded-control border border-rule-strong bg-signal text-on-signal"
				aria-hidden="true"><AudioLines class="size-5" /></span
			>
			<span class="text-[17px] font-semibold tracking-[-0.04em] text-ink">agent-voice Studio</span>
		</div>

		<div class="rounded-panel border border-rule-strong bg-surface p-5 md:p-7">
			<h1 class="text-[24px] leading-tight font-semibold tracking-[-0.04em] text-ink">
				Connect to agent-voice
			</h1>
			{#if auth.state === 'checking'}
				<p class="mt-3 text-[13px] text-ink-secondary" role="status">Checking the connection…</p>
			{:else if auth.state === 'offline'}
				<div class="mt-4">
					<ErrorNotice
						error={{
							status: 0,
							code: 'OFFLINE',
							message: auth.error || 'The daemon did not answer.',
							suggestion: 'Start `agent-voice serve`, check the host and port, then retry.',
							correlationId: ''
						}}
						onRetry={() => void auth.verify()}
					/>
				</div>
			{:else}
				<p class="mt-2 text-[13px] leading-5 text-ink-secondary">
					Enter the daemon’s <code class="metric">AGENT_VOICE_API_KEY</code>. Studio remembers it
					for this tab.
				</p>
				<form class="mt-4 space-y-3" onsubmit={(event) => void submit(event)}>
					<div class="space-y-1">
						<label class="field-label" for="auth-key">API key</label>
						<input
							id="auth-key"
							class="input h-9"
							type="password"
							name="agent-voice-key"
							autocomplete="off"
							spellcheck="false"
							placeholder="Paste the key set for this daemon"
							bind:value={key}
							aria-invalid={inputError ? 'true' : undefined}
							aria-describedby={inputError ? 'auth-key-error' : undefined}
						/>
						{#if inputError}
							<p id="auth-key-error" class="text-[11px] text-danger" role="alert">{inputError}</p>
						{/if}
						{#if auth.error && !inputError}
							<p class="text-[11px] text-danger" role="alert">{auth.error}</p>
						{/if}
					</div>
					<button type="submit" class="btn btn-primary w-full" disabled={auth.pending}>
						{auth.pending ? 'Checking…' : 'Connect'}
					</button>
				</form>
			{/if}
		</div>
	</div>
</div>
