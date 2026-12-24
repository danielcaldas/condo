/** What the published game brings along, wherever it is put. */
import { expect, test } from '@playwright/test';

test('finds all its files in a folder of a site, and carries the licences of what is in it', async ({ page, request }) => {
  const missing: string[] = [];
  const loaded: string[] = [];
  page.on('response', (response) => { (response.ok() ? loaded : missing).push(response.url()); });
  page.on('requestfailed', (failed) => missing.push(failed.url()));
  await page.goto('./');
  await expect(page.locator('.top-bar')).toBeVisible();
  // The map comes in a file of its own, and its pictures after it.
  await expect(page.locator('.app-map canvas')).toBeVisible();
  expect(missing).toEqual([]);
  for (const kind of [/\.css$/, /\.woff2$/, /clay-.*\.webp$/, /people-.*\.webp$/, /trouble-.*\.webp$/, /view-.*\.js$/]) {
    expect(loaded.filter((url) => kind.test(url)).length, String(kind)).toBeGreaterThan(0);
  }
  expect(loaded.filter((url) => !url.includes('/condo/'))).toEqual([]);

  const licences = await (await request.get('licences.txt')).text();
  for (const owner of ['The Fredoka Project Authors', 'Groves', 'Meta Platforms']) expect(licences).toContain(owner);
});
