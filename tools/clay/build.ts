// Renders the clay atlas in headless Chrome.
//   npm run art                              the full atlas, written to src/town/view/atlas/
//   npm run art -- --only tree,S-roof --out /tmp/sheet.webp [--samples 48] [--resolution 1]
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import type { Job } from './page.ts';

const { values } = parseArgs({
  options: {
    only: { type: 'string', default: '' }, out: { type: 'string' },
    samples: { type: 'string' }, resolution: { type: 'string', default: '1' },
  },
});
const root = fileURLToPath(new URL('../..', import.meta.url));
const preview = values.out !== undefined;
const job: Job = {
  samples: Number(values.samples ?? (preview ? 60 : 420)),
  only: values.only.split(',').filter(Boolean),
  resolution: Number(values.resolution),
  background: preview ? '#9db86a' : null,
  quality: 0.92,
};
if (job.only.length && !preview) throw new Error('--only needs --out: the atlas must hold every part');

const server = await createServer({ root, configFile: false, logLevel: 'error', server: { port: 0, hmr: false, forwardConsole: false } });
await server.listen();
const address = server.httpServer?.address();
if (!address || typeof address === 'string') throw new Error('The art server has no port');
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--force-color-profile=srgb'] });
try {
  const page = await browser.newPage();
  page.on('console', (message) => { if (message.type() === 'error') console.error(message.text()); });
  page.on('pageerror', (error) => console.error(error));
  await page.goto(`http://localhost:${address.port}/tools/clay/index.html`);
  await page.waitForFunction(() => 'bake' in window);
  const started = performance.now();
  const { image, json } = await page.evaluate((j) => window.bake(j), job);
  const bytes = Buffer.from(image, 'base64');
  if (values.out) {
    writeFileSync(values.out, bytes);
  } else {
    const folder = new URL('../../src/town/view/atlas/', import.meta.url);
    mkdirSync(folder, { recursive: true });
    writeFileSync(new URL('clay.webp', folder), bytes);
    writeFileSync(new URL('clay.json', folder), `${json.replaceAll('],', '],\n').replace('{', '{\n').replace(/}$/, '\n}')}\n`);
  }
  const count = Object.keys(JSON.parse(json) as object).length;
  console.log(`${count} parts, ${(bytes.length / 1024).toFixed(0)} KB, ${((performance.now() - started) / 1000).toFixed(1)} s`);
} finally {
  await browser.close();
  await server.close();
}
