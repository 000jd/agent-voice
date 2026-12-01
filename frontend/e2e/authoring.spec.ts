import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { wavBuffer } from './fixtures.js';

async function demo(page: Page, name: string): Promise<void> {
	if (process.env.AGENT_VOICE_CAPTURE_DEMO === '1') {
		await page.screenshot({
			path: `/tmp/agent-voice-qa/readme/${name}.png`,
			animations: 'disabled'
		});
	}
}

test('approves a take and resumes a chaptered audiobook', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 1080 });
	await page.goto('/ui/speak');
	await page.getByRole('button', { name: /^Ryan mock/ }).click();
	await page
		.getByRole('group', { name: 'Narration workflow' })
		.getByRole('button', { name: 'Batch' })
		.click();
	await page.getByRole('button', { name: 'Import Markdown chapters' }).click();
	await page
		.getByLabel('Markdown manuscript')
		.fill(
			'# The listening room\nThe lamps came on as the first guests arrived.\n\n# The last train\nBeyond the windows, the last train moved quietly across town.'
		);
	await page.getByRole('button', { name: 'Append chapters' }).click();
	await page.getByLabel('Audiobook title').fill('After hours');
	await page.getByLabel('Voice for line 2').selectOption({ label: 'Serena (mock)' });
	await page.getByRole('button', { name: 'Compare takes for line 1' }).click();
	await page.getByRole('button', { name: 'Next take' }).click();
	await page.getByRole('button', { name: 'Listen to take 2' }).click();
	await page.getByRole('button', { name: 'Approve take 2' }).click();
	await expect(page.getByText('Take 2 selected')).toBeVisible();
	const render = page.getByRole('button', { name: 'Render or resume audiobook' });
	await render.click();
	await expect(page.getByText('Render complete')).toBeVisible({ timeout: 30_000 });
	await page.getByRole('button', { name: 'Play batch' }).click();
	await expect(page.getByTestId('player-title')).toContainText('After hours');
	await page
		.getByRole('heading', { name: 'Batch narration', exact: true })
		.scrollIntoViewIfNeeded();
	await demo(page, 'audiobook');
	await page.reload();
	await page.getByLabel('Saved script', { exact: true }).selectOption({ label: 'Untitled script' });
	await page
		.getByRole('group', { name: 'Narration workflow' })
		.getByRole('button', { name: 'Batch' })
		.click();
	await expect(page.getByText('Take 2 selected')).toBeVisible();
	await page.route('**/v1/agent/script?*', (route) => route.abort());
	await render.click();
	await expect(page.getByText('Render complete')).toBeVisible({ timeout: 30_000 });
	const response = page.waitForResponse((item) => item.url().endsWith('/audiobook'));
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download M4B' }).click();
	expect((await download).suggestedFilename()).toBe('After-hours.m4b');
	const bytes = await (await response).body();
	const chapters = execFileSync(
		'ffprobe',
		['-v', 'error', '-show_chapters', '-of', 'json', '-i', 'pipe:0'],
		{ input: bytes, encoding: 'utf8' }
	);
	expect(chapters).toContain('The listening room');
	expect(chapters).toContain('The last train');
});

test('compares and saves a voice finishing preset', async ({ page }) => {
	const draft = await page.request.post('/v1/voice-drafts', {
		multipart: { file: { name: 'finishing.wav', mimeType: 'audio/wav', buffer: wavBuffer(5) } }
	});
	expect(draft.ok()).toBe(true);
	const { draft_id } = (await draft.json()) as { draft_id: string };
	const voice = await page.request.post('/v1/voices', {
		data: { name: 'Demo narrator', draft_id, x_vector_only: true, consent: true }
	});
	expect(voice.ok()).toBe(true);
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto('/ui/voices');
	const menu = page.getByLabel('More actions for Demo narrator');
	await menu.click();
	await page.getByRole('menuitem', { name: 'Voice finishing' }).click();
	const editing = page.getByRole('dialog', { name: 'Voice finishing' });
	await editing.getByRole('slider', { name: 'Bass' }).press('ArrowRight');
	await editing.getByRole('slider', { name: 'Treble' }).press('ArrowRight');
	await editing.getByLabel('Smooth loud peaks').check();
	await editing.getByRole('button', { name: 'Listen to original' }).click();
	await expect(page.getByTestId('player-title')).toContainText('Original');
	await editing.getByRole('button', { name: 'Listen with finishing' }).click();
	await expect(page.getByTestId('player-title')).toContainText('Finished');
	await demo(page, 'voice-finishing');
	await editing.getByRole('button', { name: 'Save finishing' }).click();
	await expect(editing).toBeHidden();
	await page.reload();
	await menu.click();
	await page.getByRole('menuitem', { name: 'Voice finishing' }).click();
	await expect(editing.getByLabel('Smooth loud peaks')).toBeChecked();
	await expect(editing.getByRole('slider', { name: 'Bass' })).toHaveValue('1');
});

test('saved scripts reopen, batch retries one line, and chapters remain on the render', async ({
	page
}) => {
	await page.goto('/ui/speak');
	await page.getByRole('button', { name: /^Ryan mock/ }).click();
	await page
		.getByRole('textbox', { name: 'Speech text' })
		.fill('Opening narration saved in Studio.');
	await page.getByRole('button', { name: 'Save script', exact: true }).click();
	await page.getByRole('textbox', { name: 'Script name' }).fill('Evening documentary');
	await expect(page.getByText('Saved', { exact: true })).toBeVisible();

	const workflow = page.getByRole('group', { name: 'Narration workflow' });
	await workflow.getByRole('button', { name: 'Batch', exact: true }).click();
	await page.getByRole('button', { name: 'Import lines' }).click();
	await page.getByLabel('One line per beat').fill('The evening begins.\nThe last guest arrives.');
	await page.getByRole('button', { name: 'Append lines' }).click();
	await expect(page.getByText('Saved', { exact: true })).toBeVisible();

	await page.reload();
	await page
		.getByLabel('Saved script', { exact: true })
		.selectOption({ label: 'Evening documentary' });
	await expect(page.getByRole('textbox', { name: 'Speech text' })).toHaveValue(
		'Opening narration saved in Studio.'
	);
	await workflow.getByRole('button', { name: 'Batch', exact: true }).click();
	await expect(page.getByRole('textbox', { name: 'Line 2', exact: true })).toHaveValue(
		'The last guest arrives.'
	);

	const voice = page.getByLabel('Voice for line 2');
	await voice.selectOption({ label: 'Serena (mock)' });
	await page.getByRole('button', { name: 'Render batch', exact: true }).click();
	await expect(page.getByText('Render complete')).toBeVisible({ timeout: 30_000 });
	await page.getByRole('button', { name: 'Retry line 2' }).click();
	await expect(page.getByText('Render complete')).toBeVisible({ timeout: 30_000 });
	await expect(page.getByText('Reused audio', { exact: true })).toHaveCount(1);
	await page.getByRole('button', { name: 'Play batch', exact: true }).click();

	await page.getByRole('button', { name: 'Chapters', exact: true }).click();
	const chapters = page.getByRole('dialog', { name: 'Chapters' });
	await chapters.getByRole('button', { name: /^Add at/ }).click();
	await chapters.getByRole('textbox', { name: 'Chapter 1 name' }).fill('Intro');
	await chapters.getByLabel('Position (seconds)').fill('0.5');
	await chapters.getByRole('button', { name: 'Save chapters' }).click();
	await expect(chapters).toBeHidden();
	await page.getByRole('button', { name: 'Chapters', exact: true }).click();
	await expect(chapters.getByRole('textbox', { name: 'Chapter 1 name' })).toHaveValue('Intro');
	await chapters.getByRole('button', { name: /^Jump to/ }).click();
	await expect(page.locator('[aria-label="Seek audio"]')).toHaveAttribute(
		'aria-valuenow',
		/[5-9]\d|\d{3,}/
	);
});

test('subtitle edits change the timings and exported subtitle text', async ({ page }) => {
	await page.goto('/ui/transcribe');
	await expect(page.getByText('mock_asr · mock-asr-parity', { exact: true })).toBeVisible();
	await page.locator('#transcribe-file').setInputFiles({
		name: 'authoring.wav',
		mimeType: 'audio/wav',
		buffer: wavBuffer(5)
	});
	await expect(page.getByText('Transcription ready')).toBeVisible({ timeout: 30_000 });
	await page.getByRole('button', { name: 'Edit subtitles', exact: true }).click();
	const editor = page.getByRole('dialog', { name: 'Edit subtitles' });
	await editor.getByLabel('Start (s)', { exact: true }).first().fill('0.25');
	await editor.getByRole('textbox', { name: 'Cue 1', exact: true }).fill('A corrected cue.');
	await editor.getByRole('button', { name: 'Save subtitles' }).click();
	await expect(editor).toBeHidden();

	const download = page.waitForEvent('download');
	const response = page.waitForResponse((item) => item.url().includes('/export?format=srt'));
	await page.getByRole('button', { name: 'SRT', exact: true }).click();
	expect((await download).suggestedFilename()).toMatch(/\.srt$/);
	const exported = await (await response).text();
	expect(exported).toContain('A corrected cue.');
	expect(exported).toContain('00:00:00,250');
});

test('upload, render, and reopen a dub project', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 1080 });
	const video = execFileSync('ffmpeg', [
		'-loglevel',
		'error',
		'-f',
		'lavfi',
		'-i',
		'color=size=160x120:rate=12:duration=10',
		'-f',
		'lavfi',
		'-i',
		'sine=frequency=440:sample_rate=16000:duration=10',
		'-c:v',
		'libx264',
		'-threads',
		'1',
		'-c:a',
		'aac',
		'-movflags',
		'frag_keyframe+empty_moov',
		'-f',
		'mp4',
		'pipe:1'
	]);
	await page.goto('/ui/dubbing');
	await expect(page.getByRole('heading', { name: 'Dub a video' })).toBeVisible();
	await page
		.locator('#dub-video')
		.setInputFiles({ name: 'studio-test.mp4', mimeType: 'video/mp4', buffer: video });
	const first = page.getByRole('textbox', { name: 'Translation 1', exact: true });
	await expect(first).toBeVisible({ timeout: 30_000 });
	const translations = page.getByRole('textbox', { name: /^Translation \d/ });
	for (const [index, field] of (await translations.all()).entries()) {
		const long =
			'Listen to the room tone before speaking. Leave a beat after the last line. Then bring the narrator back in when the credits begin to roll.';
		await field.fill(index === 0 ? long : `Dub line ${index + 1}.`);
	}
	await page.getByLabel('Dub voice').selectOption({ label: 'Ryan (mock)' });
	await page.getByRole('button', { name: 'Render dub', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Latest render' })).toBeVisible({
		timeout: 40_000
	});
	await page.reload();
	await expect(first).toHaveValue(/^Listen to the room tone/);
	await expect(page.getByText(/^Overrun/)).toBeVisible();
	await expect(page.getByLabel('Dub voice').locator('option:checked')).toHaveText('Ryan (mock)');
	await page.getByRole('button', { name: 'Play source line 1' }).click();
	await expect(page.getByText('Source audio', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Play dubbed line 1' }).click();
	await expect(page.getByText('Dubbed audio', { exact: true })).toBeVisible();
	await page.getByRole('heading', { name: 'Dub a video' }).scrollIntoViewIfNeeded();
	await demo(page, 'dubbing');
	await first.fill('A shorter replacement line.');
	await page.getByRole('button', { name: 'Repair edited lines' }).click();
	await expect(page.getByText('2 lines reused from the audio cache.')).toBeVisible({
		timeout: 40_000
	});
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download MP4' }).click();
	expect((await download).suggestedFilename()).toBe('studio-test-dub.mp4');
});
