import { defineConfig, devices } from '@playwright/test';

const daemonPort = 8765;
const studioPort = 5176;
const daemonOrigin = `http://127.0.0.1:${daemonPort}`;

export default defineConfig({
	testDir: './e2e',
	fullyParallel: false,
	workers: 1,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 2 : 0,
	reporter: 'list',
	use: {
		baseURL: `http://127.0.0.1:${studioPort}`,
		trace: 'on-first-retry',
		launchOptions: {
			args: [
				'--autoplay-policy=no-user-gesture-required',
				'--use-fake-ui-for-media-stream',
				'--use-fake-device-for-media-stream'
			]
		}
	},
	webServer: [
		{
			command: `cd .. && rm -rf /tmp/agent-voice-qa-data && AGENT_VOICE_API_KEY= AGENT_VOICE_HOST=127.0.0.1 AGENT_VOICE_PORT=${daemonPort} AGENT_VOICE_DATA_DIR=/tmp/agent-voice-qa-data AGENT_VOICE_DEFAULT_ENGINE=mock AGENT_VOICE_DEFAULT_ASR_ENGINE=mock_asr AGENT_VOICE_UI=on uv run agent-voice serve`,
			url: `${daemonOrigin}/health`,
			reuseExistingServer: false,
			timeout: 120_000
		},
		{
			command: `bun run dev --port ${studioPort}`,
			env: { AGENT_VOICE_DEV_URL: daemonOrigin, AGENT_VOICE_DEV_API_KEY: '' },
			url: `http://127.0.0.1:${studioPort}/ui/`,
			reuseExistingServer: false,
			timeout: 120_000
		}
	],
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
});
