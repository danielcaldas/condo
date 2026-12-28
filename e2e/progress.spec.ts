/** A game goes from one browser to another and back, in the game as it is published. */
import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { SAVE_KEY } from '../src/app/saves.ts';
import { formatMoney, t } from '../src/copy/index.ts';
import { makeSample } from '../src/testing/samples.ts';

const finances = (page: Page) => page.locator('#window-finances');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** A row of the dialog, with the game being played on the left. */
const row = (page: Page, name: string) =>
  page.getByRole('alertdialog').getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) }).getByRole('cell');

/**
 * Goes to the page and, once it is there, stops its clock: nothing asks for a picture of the town any more, which on a
 * busy machine without a graphics card leaves no time for the clicks.
 */
async function opened(page: Page, go: () => Promise<unknown>): Promise<void> {
  await page.clock.resume();
  await go();
  await expect(page.locator('.top-bar')).toBeVisible();
  // Well ahead: on a busy machine the page's own time runs on while the test asks for it.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60_000));
}

async function openFinances(page: Page): Promise<void> {
  await page.locator('#computer-button').click();
  await page.locator('[data-program="finances"]').click();
  await expect(finances(page)).toBeVisible();
}

/** What the player has, as the screen says it. */
async function belongings(page: Page) {
  const counts: number[] = [];
  for (const id of ['buildings', 'workers']) {
    await page.locator(`[data-program="${id}"]`).click();
    const window = page.locator(`#window-${id}`);
    await expect(window).toBeVisible();
    counts.push(await window.locator('.clay-row').count());
    // The window just opened is the one in front.
    await page.keyboard.press('Escape');
    await expect(window).toBeHidden();
  }
  return {
    week: await finances(page).getByRole('heading', { level: 3 }).first().innerText(),
    cash: await page.locator('.cash .clay-money').innerText(),
    buildings: counts[0],
    employees: counts[1],
  };
}

/** What the busy sample holds: a change in it that makes these wrong is worth a look. */
const BUSY = { week: t('ui.finances.week', { week: 6 }), cash: formatMoney(305_000), buildings: 8, employees: 6 };

// A click waits for two pictures of the page, which take seconds each when the machine is shared and busy.
test.use({ actionTimeout: 60_000 });

test('a game is saved to a file in one browser and opened in another', async ({ browser }) => {
  // The town is drawn without a graphics card four times over.
  test.slow();
  const errors: string[] = [];
  async function newPage(): Promise<Page> {
    const page = await (await browser.newContext()).newPage();
    page.on('pageerror', ({ message }) => errors.push(message));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    return page;
  }

  const first = await newPage();
  // Stopped, so that what is read on the screen is what the file holds.
  await first.addInitScript(([key, text]) => localStorage.setItem(key!, text!),
    [SAVE_KEY, JSON.stringify({ ...makeSample('busy'), paused: true })]);
  await opened(first, () => first.goto('./'));
  await openFinances(first);
  const kept = await belongings(first);
  expect(kept).toEqual(BUSY);
  const [download] = await Promise.all([
    first.waitForEvent('download'), button(first, t('player.progress.export')).click(),
  ]);
  expect(download.suggestedFilename()).toBe('condo-semana-6.json');
  const file = { name: download.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(await download.path()) };
  await first.context().close();

  const second = await newPage();
  await opened(second, () => second.goto('./'));
  await second.locator('.first-shop .lot').first().click();
  await openFinances(second);
  const [chooser] = await Promise.all([
    second.waitForEvent('filechooser'), button(second, t('player.progress.open')).click(),
  ]);
  await chooser.setFiles(file);
  await expect(row(second, t('player.progress.week'))).toHaveText(['1', '6']);
  await expect(row(second, t('ui.buildings.title'))).toHaveText(['1', '8']);
  await expect(row(second, t('ui.workers.title'))).toHaveText(['0', '6']);
  await expect(row(second, t('ui.cash')).last()).toHaveText(formatMoney(305_000));
  await button(second, t('player.progress.confirmFile')).click();
  // The windows of the other game start anew, so the page is what says it.
  await expect(second.locator('.page-notice')).toContainText(t('player.progress.opened'));
  await expect(second.locator('#computer-button')).toBeFocused();
  await openFinances(second);
  expect(await belongings(second)).toEqual(kept);

  // It is the game of this browser now, and the one it replaced can still be had.
  await opened(second, () => second.reload());
  await openFinances(second);
  expect(await belongings(second)).toEqual(kept);
  await button(second, t('player.progress.back')).click();
  await expect(row(second, t('player.progress.week'))).toHaveText(['6', '1']);
  await button(second, t('player.progress.confirmBack')).click();
  await expect(second.locator('.page-notice')).toContainText(t('player.progress.opened'));
  await openFinances(second);
  await expect(finances(second).getByRole('heading', { level: 3 }).first()).toHaveText(t('ui.finances.week', { week: 1 }));
  await second.context().close();
  expect(errors).toEqual([]);
});
