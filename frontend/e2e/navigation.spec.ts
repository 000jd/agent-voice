import { expect, test } from '@playwright/test';

const routes = [
	{ label: 'Speak', heading: 'Speak' },
	{ label: 'Voices', heading: 'Voices' },
	{ label: 'Transcribe', heading: 'Transcribe' },
	{ label: 'Dubbing', heading: 'Dubbing' },
	{ label: 'Library', heading: 'Library' },
	{ label: 'Models', heading: 'Models' },
	{ label: 'Settings', heading: 'Settings' }
];

test('one rail navigates every Studio screen', async ({ page }) => {
	await page.goto('/ui/');
	await expect(page).toHaveURL(/\/ui\/speak$/);
	await expect(page.getByTestId('top-bar').getByRole('heading', { name: 'Speak' })).toBeVisible();

	for (const route of routes) {
		await page.getByTestId('rail').getByRole('link', { name: route.label, exact: true }).click();
		await expect(
			page.getByTestId('top-bar').getByRole('heading', { name: route.heading })
		).toBeVisible();
	}
});

test('theme defaults to warm paper and remembers dark', async ({ page }) => {
	await page.goto('/ui/speak');
	const html = page.locator('html');
	await expect(html).not.toHaveClass(/dark/);
	await page.getByRole('button', { name: 'Switch to dark theme' }).click();
	await expect(html).toHaveClass(/dark/);
	await page.reload();
	await expect(html).toHaveClass(/dark/);
});

test('command palette navigates with the keyboard', async ({ page }) => {
	await page.goto('/ui/speak');
	await expect(page.getByTestId('top-bar')).toBeVisible();
	await page.keyboard.press('Control+K');
	const palette = page.getByRole('dialog', { name: 'Command palette' });
	await expect(palette).toBeVisible();
	await palette.getByRole('combobox', { name: 'Search commands and voices' }).fill('Go to Voices');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/ui\/voices$/);
});

test('help is available without leaving the Studio', async ({ page }) => {
	await page.goto('/ui/speak');
	await page.getByRole('button', { name: 'Keyboard shortcuts and privacy' }).click();
	await expect(page.getByRole('dialog', { name: 'Shortcuts and privacy' })).toBeVisible();
});

test('tablet workspace switches to the requested pane', async ({ page }) => {
	await page.setViewportSize({ width: 1100, height: 720 });
	await page.goto('/ui/speak');
	const panes = page.getByRole('group', { name: 'Speak pane' });
	await panes.getByRole('button', { name: 'Voice settings' }).click();
	await expect(page.getByRole('complementary', { name: 'Generation inspector' })).toBeVisible();
	await expect(page.getByRole('textbox', { name: 'Speech text' })).toBeHidden();

	await panes.getByRole('button', { name: 'Voice', exact: true }).click();
	await page.getByRole('button', { name: /Ryan mock/ }).click();
	await expect(page.getByRole('textbox', { name: 'Speech text' })).toBeVisible();
});

test('all pages fit a narrow viewport', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 680 });
	for (const route of routes) {
		await page.goto(`/ui/${route.label.toLowerCase()}`);
		await expect(
			page.getByTestId('top-bar').getByRole('heading', { name: route.heading })
		).toBeVisible();
		const overflow = await page.locator('#main').evaluate((main) => {
			const scrollArea = main.firstElementChild;
			return (
				main.scrollWidth > main.clientWidth ||
				(scrollArea !== null && scrollArea.scrollWidth > scrollArea.clientWidth)
			);
		});
		expect(overflow, route.label).toBe(false);
	}
});
