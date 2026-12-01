import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { wavBuffer } from './fixtures.js';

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
	const video = execFileSync('ffmpeg', [
		'-loglevel',
		'error',
		'-f',
		'lavfi',
		'-i',
		'color=size=160x120:rate=12:duration=5',
		'-f',
		'lavfi',
		'-i',
		'sine=frequency=440:sample_rate=16000:duration=5',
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
		await field.fill(`Dub line ${index + 1}.`);
	}
	await page.getByLabel('Dub voice').selectOption({ label: 'Ryan (mock)' });
	await page.getByRole('button', { name: 'Render dub', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Latest render' })).toBeVisible({
		timeout: 40_000
	});
	await page.reload();
	await expect(first).toHaveValue('Dub line 1.');
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download MP4' }).click();
	expect((await download).suggestedFilename()).toBe('studio-test-dub.mp4');
});
