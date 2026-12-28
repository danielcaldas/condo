// Development only: measures the map on the 200-building sample in Chromium and prints a table.
//   node src/town/view/dev/measure.ts                    about a minute
//   node src/town/view/dev/measure.ts --minutes 5        also watches the memory for that long
//   node src/town/view/dev/measure.ts --gpu              a visible browser on the real graphics card
//   node src/town/view/dev/measure.ts --select           with the first building selected, in view from the street
// Without --gpu WebGL runs in software, so script time and draw calls count and frame time does not.
// CHROMIUM names the browser to use; otherwise it is the installed Chrome.
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { browserPath } from '../../../../scripts/browser.ts';
import type { Measured, Place } from './speed.ts';

const { values } = parseArgs({ options: { minutes: { type: 'string', default: '0' }, gpu: { type: 'boolean', default: false }, select: { type: 'boolean', default: false } } });
const executablePath = browserPath();

const server = await createServer({ root: fileURLToPath(new URL('../../../..', import.meta.url)), logLevel: 'error', server: { port: 0, hmr: false } });
await server.listen();
const address = server.httpServer!.address() as { port: number };
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : { channel: 'chrome' }),
  headless: !values.gpu,
  args: ['--no-sandbox', '--enable-precise-memory-info', '--js-flags=--expose-gc', ...(values.gpu ? [] : ['--use-gl=angle', '--use-angle=swiftshader'])],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (error) => console.error(error));
  await page.goto(`http://localhost:${address.port}/src/town/view/dev/speed.html`);
  await page.waitForFunction(() => 'speed' in window, undefined, { timeout: 60_000 });
  if (values.select) await page.evaluate(() => window.speed.view.select(window.speed.state.buildings[0]!.id));
  const start = await page.evaluate(() => window.speed.start);
  console.log(`Art and WebGL ready in ${start.load.toFixed(0)} ms, first picture in ${start.firstPicture.toFixed(0)} ms\n`);
  console.log('| Zoom | Camera moves | Script ms: median | p95 | max | Draw calls | Frame ms |\n|---|---|---|---|---|---|---|');
  for (const place of ['town', 'district', 'street'] satisfies Place[]) {
    for (const moving of [false, true]) {
      const { script, drawCalls, frameMs }: Measured = await page.evaluate(([to, move]) => window.speed.run(to, { moving: move }), [place, moving] as const);
      const cells = [place, moving ? 'yes' : 'no', ...[script.median, script.p95, script.max].map((ms) => ms.toFixed(2)), drawCalls, frameMs.toFixed(1)];
      console.log(`| ${cells.join(' | ')} |`);
    }
  }
  const heap = (): Promise<number> => page.evaluate(() => {
    (window as unknown as { gc(): void }).gc();
    return (performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1e6;
  });
  const minutes = Number(values.minutes);
  if (minutes > 0) {
    console.log(`\nHeap after collecting garbage: ${(await heap()).toFixed(1)} MB`);
    for (let minute = 1; minute <= minutes; minute += 1) {
      const until = Date.now() + 60_000;
      while (Date.now() < until) await page.evaluate((to) => window.speed.run(to, { moving: true, frames: 120 }), minute % 2 ? 'street' as const : 'town' as const);
      console.log(`after ${minute} min: ${(await heap()).toFixed(1)} MB`);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
