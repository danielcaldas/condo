/** Plays the built game in a real browser. `npm run test:e2e` builds it first. */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const PORT = 4519;
const BUILD = '.e2e-dist';
/** The browser of our cloud machines. Elsewhere it is the one `npx playwright install chromium` brings. */
const CLOUD_BROWSER = '/opt/pw-browsers/chromium';
const root = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  testDir: '.',
  outputDir: '../test-results',
  forbidOnly: true,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    actionTimeout: 15_000,
    viewport: { width: 1280, height: 720 },
    locale: 'pt-PT',
    trace: 'off',
    launchOptions: {
      ...(existsSync(CLOUD_BROWSER) ? { executablePath: CLOUD_BROWSER } : {}),
      // Draws the town without a graphics card, the same everywhere.
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
  webServer: {
    // Its own folder and no lock, so that `npm run dev` or a preview can go on beside it.
    command: `npx vite build --bypass-lock --outDir ${BUILD} && npx vite preview --bypass-lock --outDir ${BUILD} --port ${PORT} --strictPort`,
    cwd: root,
    url: `http://localhost:${PORT}`,
    timeout: 120_000,
  },
});
