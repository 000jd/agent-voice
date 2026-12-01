import { expect, test } from '@playwright/test';

import { wavBuffer } from './fixtures.js';

test('a waveform selection loops between editable time boundaries', async ({ page }) => {
	await page.goto('/ui/speak');
	await page.getByRole('button', { name: /^Ryan/ }).first().click();
	await page.locator('#script-text').fill('Listen to the rhythm of the line. '.repeat(8));
	await page.getByRole('button', { name: 'Generate speech' }).click();
	const player = page.getByRole('region', { name: 'Player' });
	await player.getByRole('button', { name: 'Pause audio' }).click();
	const loop = player.getByRole('button', { name: 'Loop selection' });
	await loop.click();
	const waveform = player.getByRole('slider', { name: 'Seek audio' });
	const bounds = await waveform.boundingBox();
	if (!bounds) throw new Error('The waveform is not visible.');
	const y = bounds.y + bounds.height / 2;
	await page.mouse.move(bounds.x + bounds.width * 0.6, y);
	await page.mouse.down();
	await page.mouse.move(bounds.x + bounds.width * 0.2, y, { steps: 4 });
	await page.mouse.up();
	const start = player.getByRole('spinbutton', { name: /Loop start/ });
	const end = player.getByRole('spinbutton', { name: /Loop end/ });
	expect(Number(await start.inputValue())).toBeGreaterThan(2);
	await start.fill('1.25');
	await start.press('Tab');
	await end.fill('2.25');
	await end.press('Tab');
	await expect(waveform).toHaveAttribute('aria-valuenow', '125');
	await player.getByRole('button', { name: 'Play audio' }).click();
	const position = async () => Number(await waveform.getAttribute('aria-valuenow'));
	await expect.poll(position, { intervals: [50, 50, 75] }).toBeGreaterThan(190);
	await expect.poll(position, { intervals: [50, 50, 75] }).toBeLessThan(190);
	await loop.click();
	await expect(loop).toHaveAttribute('aria-pressed', 'false');
	await expect(start).toBeHidden();
});

test('auditions selected text and saves its spelling to the current project', async ({ page }) => {
	await page.goto('/ui/speak');
	await page.getByRole('button', { name: /^Ryan/ }).first().click();
	await page.getByText('Advanced', { exact: true }).click();
	const project = `qa_pronunciation_${Date.now()}`;
	await page.getByLabel('Lexicon project').fill(project);
	const script = page.getByRole('textbox', { name: 'Speech text' });
	await script.fill('Kubectl is installed.');
	await script.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(0, 7));
	const preview = page.getByRole('button', { name: 'Pronunciation', exact: true });
	await preview.click();
	const dialog = page.getByRole('dialog', { name: 'Pronunciation preview' });
	await expect(dialog.getByLabel('Script term')).toHaveValue('Kubectl');
	await expect(dialog.getByLabel('Save rule for')).toHaveValue('project');
	const spelling = 'cube control from the command line';
	await dialog.getByLabel('Say instead').fill(spelling);
	const audition = page.waitForResponse(
		(response) => new URL(response.url()).pathname === '/v1/agent/speak'
	);
	await dialog.getByRole('button', { name: 'Audition', exact: true }).click();
	const response = await audition;
	expect(response.ok()).toBe(true);
	expect(response.request().postDataJSON()).toMatchObject({
		text: 'Kubectl',
		project,
		pronunciations: { Kubectl: spelling }
	});
	await expect(page.getByTestId('player-title')).toContainText('Pronunciation · Kubectl');
	await dialog.getByRole('button', { name: 'Save rule' }).click();
	await expect(dialog).toBeHidden();
	await expect(preview).toBeFocused();
	await preview.click();
	await expect(dialog.getByText(`Saved spelling: ${spelling}`)).toBeVisible();
});

test('speech and playback motion follow active work and reduced motion', async ({ page }) => {
	// Hold the first running status even when mock synthesis completes quickly.
	let holdRender = true;
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await page.route('**/v1/events', (route) => route.abort());
	await page.route(/\/v1\/jobs\/[^/]+$/, async (route) => {
		if (!holdRender) {
			await route.continue();
			return;
		}
		await route.fulfill({
			json: {
				job_id: new URL(route.request().url()).pathname.split('/').at(-1),
				status: 'running',
				progress: 0.01,
				message: 'generating speech'
			}
		});
	});
	await page.goto('/ui/speak');
	await page.getByRole('button', { name: /^Ryan/ }).first().click();
	await page.locator('#script-text').fill('The meter moves as the last take plays. '.repeat(8));
	await page.getByRole('button', { name: 'Generate speech' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'generating speech' })).toBeVisible();
	const progress = page.getByRole('progressbar', { name: 'Speech render progress' });
	const sweep = () =>
		progress.evaluate((element) => getComputedStyle(element, '::after').animationName);
	await expect.poll(sweep).toBe('barber');
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await expect.poll(sweep).toBe('none');
	await page.emulateMedia({ reducedMotion: 'no-preference' });

	holdRender = false;
	await expect(progress).toBeHidden();
	const player = page.getByRole('region', { name: 'Player' });
	const waveform = player.getByRole('slider', { name: 'Seek audio' });
	const barsAreMoving = () =>
		waveform
			.locator('rect')
			.evaluateAll((bars) =>
				bars.some((bar) => getComputedStyle(bar).animationName.includes('waveform-beat'))
			);
	await expect.poll(barsAreMoving).toBe(true);
	await player.getByRole('button', { name: 'Pause audio' }).click();
	await expect.poll(barsAreMoving).toBe(false);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await player.getByRole('button', { name: 'Play audio' }).click();
	await expect(player.getByRole('button', { name: 'Pause audio' })).toBeVisible();
	await expect.poll(barsAreMoving).toBe(false);
});

test('live Studio flow: speak, clone, transcription and library', async ({ page }) => {
	await page.goto('/ui/speak');
	await expect(page.getByText('Connected').first()).toBeVisible();

	// Voice-first preset selection and a real background job.
	await page.getByRole('button', { name: /^Ryan/ }).first().click();
	await page.locator('#script-text').fill('The studio is quiet and the first take is ready.');
	const audioResponse = page.waitForResponse(
		(response) => response.url().includes('/audio/') && response.status() === 200
	);
	await page.getByRole('button', { name: 'Generate speech' }).click();
	await audioResponse;
	await expect(page.getByTestId('player-bar')).toBeVisible();
	await expect(page.getByTestId('player-title')).toContainText('The studio is quiet');

	await page.getByTestId('rail').getByRole('link', { name: 'Settings', exact: true }).click();
	const settingsLinks = page.getByRole('navigation', { name: 'Settings sections' });
	await settingsLinks.getByRole('link', { name: 'Cache' }).click();
	await expect(page.getByRole('heading', { name: 'Synthesis cache' })).toBeInViewport();
	await expect(page.getByTestId('player-bar')).toBeInViewport({ ratio: 1 });
	expect(
		await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
	).toBe(0);

	// A real upload → trim → save flow. No path is typed anywhere.
	await page.getByTestId('rail').getByRole('link', { name: 'Voices', exact: true }).click();
	await page.getByRole('button', { name: 'Clone voice', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Clone a voice' });
	await expect(dialog).toBeVisible();
	await dialog.locator('#clone-file').setInputFiles({
		name: 'studio-clone.wav',
		mimeType: 'audio/wav',
		buffer: wavBuffer()
	});
	await dialog.getByRole('button', { name: 'Check and trim', exact: true }).click();
	await expect(dialog.locator('#clone-transcript')).toBeVisible({ timeout: 20_000 });
	await dialog.getByRole('button', { name: 'Continue', exact: true }).click();
	const voiceName = `QA voice ${Date.now()}`;
	await dialog.locator('#clone-name').fill(voiceName);
	await dialog.getByRole('checkbox').last().check();
	const draftDeleted = page.waitForResponse(
		(response) =>
			new URL(response.url()).pathname.startsWith('/v1/voice-drafts/') &&
			response.request().method() === 'DELETE'
	);
	await dialog.getByRole('button', { name: 'Save voice', exact: true }).click();
	await expect(dialog.getByText('Voice saved')).toBeVisible({ timeout: 20_000 });
	expect((await draftDeleted).ok()).toBe(true);
	await dialog.getByRole('button', { name: 'Done', exact: true }).last().click();
	await expect(page.getByRole('heading', { name: voiceName, exact: true })).toBeVisible();

	// Upload is available from the first Transcribe pane, including at phone widths.
	await page.setViewportSize({ width: 390, height: 844 });
	await page
		.getByRole('navigation', { name: 'Studio sections' })
		.getByRole('link', { name: 'Transcribe', exact: true })
		.click();
	await expect(page.getByText('Drop audio or video, or choose a file')).toBeVisible();
	await expect(page.getByText('mock_asr · mock-asr-parity', { exact: true })).toBeVisible();
	await expect(page.locator('#transcribe-file')).toBeEnabled();
	await page.locator('#transcribe-file').setInputFiles({
		name: 'studio-transcribe.wav',
		mimeType: 'audio/wav',
		buffer: wavBuffer()
	});
	await expect(page.getByText('Transcription ready', { exact: true })).toBeVisible({
		timeout: 30_000
	});
	await expect(page.locator('#transcript-text')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Timed segments' })).toBeVisible();
	const transcript = page.getByRole('textbox', { name: 'Transcript', exact: true });
	await transcript.fill('Edited transcript for the Studio audit.');
	await page.getByRole('button', { name: 'Save transcript' }).click();
	await expect(page.getByText('Transcript saved')).toBeVisible();
	await page.getByRole('button', { name: 'Settings & export', exact: true }).click();
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'SRT', exact: true }).click();
	expect((await download).suggestedFilename()).toMatch(/\.srt$/);

	// A capture appears once, and search updates while typing.
	await page
		.getByRole('navigation', { name: 'Studio sections' })
		.getByRole('link', { name: 'Library', exact: true })
		.click();
	await page.getByRole('button', { name: 'Transcriptions', exact: true }).click();
	const captures = (await (await page.request.get('/v1/captures')).json()) as { items: unknown[] };
	await expect(page.getByRole('link', { name: 'Open capture in Transcribe' })).toHaveCount(
		captures.items.length
	);
	await expect(page.getByRole('main').locator('li')).toHaveCount(captures.items.length);
	const search = page.getByRole('searchbox', { name: 'Search the library' });
	await search.fill('phrase with no matches');
	await expect(page.getByText('No matching entries')).toBeVisible();
	await page.getByRole('button', { name: 'Clear search' }).click();
	await page.getByRole('button', { name: 'Speech', exact: true }).click();
	const take = page
		.getByRole('listitem')
		.filter({ hasText: 'The studio is quiet and the first take is ready.' });
	await take.getByRole('button', { name: 'Favourite', exact: true }).click();
	await expect(take.getByRole('button', { name: 'Remove favourite' })).toBeVisible();
	await page.getByRole('button', { name: 'Favourites', exact: true }).click();
	await take.getByRole('button', { name: 'Remove favourite' }).click();
	await expect(take).toBeHidden();
});

test('long upload opens with a saveable ten-second trim', async ({ page }) => {
	await page.goto('/ui/voices');
	await page.getByRole('button', { name: 'Clone voice', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Clone a voice' });
	const sample = { name: 'long-reference.wav', mimeType: 'audio/wav', buffer: wavBuffer(31.44) };
	const trim = dialog.getByRole('button', { name: 'Check and trim', exact: true });
	await dialog.locator('#clone-file').setInputFiles(sample);
	await expect(trim).toBeEnabled({ timeout: 20_000 });
	const released = page.waitForResponse(
		(response) =>
			new URL(response.url()).pathname.startsWith('/v1/voice-drafts/') &&
			response.request().method() === 'DELETE'
	);
	await dialog.getByRole('button', { name: 'Replace the sample' }).click();
	expect((await released).ok()).toBe(true);
	await dialog.locator('#clone-file').setInputFiles(sample);
	await expect(trim).toBeEnabled({ timeout: 20_000 });
	await trim.click();
	await expect(dialog.locator('#trim-end')).toHaveValue('10.00');
	await dialog.getByRole('button', { name: 'Continue', exact: true }).click();
	await dialog.locator('#clone-name').fill(`QA long ${Date.now()}`);
	await dialog.getByRole('checkbox').last().check();
	await dialog.getByRole('button', { name: 'Save voice', exact: true }).click();
	await expect(dialog.getByText('Voice saved')).toBeVisible({ timeout: 20_000 });
	await dialog.getByRole('button', { name: 'Done', exact: true }).last().click();
});

test('design dialog prefers an installed Qwen checkpoint and has explicit take buttons', async ({
	page
}) => {
	// CI has the real manifests but only runs the mock engine. Exercise the catalog
	// state shown when Qwen is installed, without loading weights on the runner.
	await page.route('**/v1/engines', async (route) => {
		const response = await route.fetch();
		const catalog = (await response.json()) as {
			engines: { engine_id: string; installed: boolean }[];
		};
		for (const engine of catalog.engines) {
			if (engine.engine_id === 'qwen3_tts') engine.installed = true;
		}
		await route.fulfill({ response, json: catalog });
	});
	await page.goto('/ui/voices');
	await page.getByRole('button', { name: 'Design', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Design a voice' });
	await expect(dialog.getByText(/Qwen3-TTS.*1\.7b-design/)).toBeVisible();
	await expect(dialog.locator('select')).toHaveCount(0);
	await dialog.getByRole('button', { name: '2 takes', exact: true }).click();
	await expect(dialog.getByText(/Auditions are not saved automatically/)).toBeVisible();
	await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
});

test('records a microphone clip with Chromium fake media', async ({ page }) => {
	await page.goto('/ui/voices');
	await page.getByRole('button', { name: 'Clone voice', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Clone a voice' });
	await dialog.getByRole('button', { name: 'Record with microphone', exact: true }).click();
	await dialog.getByRole('button', { name: 'Record', exact: true }).click();
	const stop = dialog.getByRole('button', { name: 'Stop', exact: true });
	await expect(stop).toBeVisible({ timeout: 10_000 });
	await page.waitForTimeout(4_000);
	await stop.click();
	await expect(dialog.getByRole('button', { name: 'Use recording', exact: true })).toBeVisible({
		timeout: 10_000
	});
	await dialog.getByRole('button', { name: 'Use recording', exact: true }).click();
	await dialog.getByRole('button', { name: 'Check and trim', exact: true }).click();
	await expect(dialog.locator('#clone-transcript')).toBeVisible({ timeout: 20_000 });
	await dialog.getByRole('button', { name: 'Close dialog' }).click();
	await expect(dialog).toBeHidden();
});
