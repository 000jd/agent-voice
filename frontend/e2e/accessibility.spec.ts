import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const routes = [
	['Speak', '/ui/speak'],
	['Voices', '/ui/voices'],
	['Transcribe', '/ui/transcribe'],
	['Dubbing', '/ui/dubbing'],
	['Library', '/ui/library'],
	['Models', '/ui/models'],
	['Settings', '/ui/settings']
] as const;

test.beforeAll(() => {
	execFileSync('uv', ['run', 'python', 'scripts/seed_demo.py'], {
		cwd: '..',
		env: { ...process.env, AGENT_VOICE_DEMO_URL: 'http://127.0.0.1:8765' },
		stdio: 'inherit'
	});
});

test('Player has no serious accessibility violations', async ({ page }) => {
	await page.goto('/ui/speak');
	const take = page.getByRole('button', { name: /^Play take/ }).first();
	await expect(take).toBeVisible({ timeout: 5_000 });
	await take.click();
	await expect(page.getByTestId('player-bar')).toBeVisible();
	const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
	const blocking = result.violations.filter(
		(violation) => violation.impact === 'serious' || violation.impact === 'critical'
	);
	expect(blocking.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
});

for (const [name, path] of routes) {
	test(`${name} has no serious accessibility violations`, async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		const violations: string[] = [];
		for (const theme of ['dark', 'light'] as const) {
			await page.goto(path);
			await page.evaluate((mode) => localStorage.setItem('agent-voice-theme', mode), theme);
			await page.reload();
			await expect(page.getByTestId('top-bar')).toBeVisible();
			await page.waitForTimeout(200);
			const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
			for (const violation of result.violations) {
				if (violation.impact !== 'serious' && violation.impact !== 'critical') continue;
				for (const node of violation.nodes) {
					const data = node.any[0]?.data as Record<string, unknown> | undefined;
					const fg = typeof data?.fgColor === 'string' ? data.fgColor : '';
					const bg = typeof data?.bgColor === 'string' ? data.bgColor : '';
					const ratio = typeof data?.contrastRatio === 'number' ? String(data.contrastRatio) : '';
					violations.push(
						`${theme}: ${violation.id} — ${node.target.join(' ')} — ${fg} on ${bg} (${ratio})`
					);
				}
			}
		}
		expect(violations).toEqual([]);
	});
}
