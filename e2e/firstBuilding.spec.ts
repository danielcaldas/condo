/**
 * A new player does what the guide says, and nothing else, in the game as it is published.
 *
 * The page's clock is stopped and moved by hand, one frame at a time, so the game goes as fast as the
 * computer can draw it and always in the same way. The seed is fixed from outside, by answering the
 * page's request for a random number: the game itself has no way to choose one.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { t } from '../src/copy/index.ts';
import { tutorial } from '../src/copy/pt-PT/tutorial.ts';

/** A door gets stuck on the second day and somebody asks for a proposal on the fourth. */
const SEED = 7;
const FRAME_MS = 400;
/** Two weeks of game time: far more than any wait here needs. */
const MOST_FRAMES = (14 * 30_000) / FRAME_MS;

const guide = (page: Page) => page.getByRole('region', { name: t('tutorial.title') });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Money, reputation and date, as they are on the screen. */
const topBar = (page: Page) => page.locator('.top-bar').innerText();

/** Lets the game go on until this can be seen. */
async function playUntil(page: Page, wanted: Locator): Promise<void> {
  for (let frame = 0; frame < MOST_FRAMES && !(await wanted.isVisible()); frame += 1) await page.clock.fastForward(FRAME_MS);
  await expect(wanted).toBeVisible();
}

/** Waits until the guide says this, whatever the names and numbers in it. */
async function hear(page: Page, ...keys: (keyof typeof tutorial)[]): Promise<void> {
  const texts = keys.map((key) => tutorial[key].split(/\{\w+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+'));
  await playUntil(page, guide(page).getByText(new RegExp(`^(${texts.join('|')})$`)));
}

/** Clicks in the middle of what the guide points at, wherever that is. */
async function clickWhereSheShows(page: Page): Promise<void> {
  const ring = page.locator('.tutorial-pointer');
  // The map may still be on its way there.
  let before = '';
  for (let now = await ring.getAttribute('style'); now !== before; now = await ring.getAttribute('style')) {
    before = now!;
    await page.clock.fastForward(FRAME_MS);
  }
  const { x, y, width, height } = (await ring.boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2);
}

const learnt = (page: Page, done: number) => expect(guide(page).getByRole('img', { name: t('tutorial.progress', { done, total: 5 }) })).toBeVisible();

/** The page opens in its own time. Then the clock only moves when the test says so. */
async function opened(page: Page): Promise<void> {
  await expect(page.locator('.top-bar')).toBeVisible();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
}

test('a new player learns the job in the first building, and finds it all again after a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
  await page.addInitScript((seed) => {
    crypto.getRandomValues = (numbers) => {
      (numbers as unknown as Uint32Array).fill(seed);
      return numbers;
    };
  }, SEED);
  await page.clock.install();
  await page.goto('/');
  await opened(page);

  await test.step('chooses the shop', async () => {
    await hear(page, 'tutorial.shop');
    await learnt(page, 0);
    await button(page, `${t('ui.firstShop.lot', { number: 2 })}`).click();
  });

  await test.step('pays a bill', async () => {
    await hear(page, 'tutorial.bill.computer');
    await learnt(page, 1);
    await clickWhereSheShows(page);
    await hear(page, 'tutorial.bill.program');
    await clickWhereSheShows(page);
    await hear(page, 'tutorial.bill.row');
    await clickWhereSheShows(page);
    await hear(page, 'tutorial.doing.bill');
    await hear(page, 'tutorial.todo.bill');
    await learnt(page, 2);
  });

  await test.step('leaves in the middle, and finds everything as it was', async () => {
    await button(page, t('ui.pause')).click();
    await playUntil(page, button(page, t('ui.resume')));
    const before = await topBar(page);
    await page.clock.resume();
    await page.reload();
    await opened(page);
    expect(await topBar(page)).toBe(before);
    await learnt(page, 2);
    await button(page, t('ui.resume')).click();
  });

  await test.step('cleans the stairs, going there from the map', async () => {
    await hear(page, 'tutorial.cleaning.way');
    await clickWhereSheShows(page);
    await hear(page, 'tutorial.cleaning.row');
    await clickWhereSheShows(page);
    await hear(page, 'tutorial.doing.cleaning');
  });

  await test.step('fixes the door', async () => {
    await hear(page, 'tutorial.issue.row');
    await learnt(page, 3);
    await clickWhereSheShows(page);
    await hear(page, 'tutorial.doing.issue');
  });

  await test.step('sends a proposal', async () => {
    await hear(page, 'tutorial.proposal.computer', 'tutorial.proposal.program');
    await learnt(page, 4);
    if (!(await page.locator('#programs').isVisible())) await clickWhereSheShows(page);
    await hear(page, 'tutorial.proposal.program');
    await clickWhereSheShows(page);
    await hear(page, 'tutorial.proposal.row');
    await clickWhereSheShows(page);
    await hear(page, 'tutorial.doing.proposal');
    await hear(page, 'tutorial.end');
    await learnt(page, 5);
  });

  await test.step('needs no more advice, today or tomorrow', async () => {
    await button(page, t('tutorial.end.close')).click();
    await expect(guide(page)).toBeHidden();
    await button(page, t('ui.pause')).click();
    await playUntil(page, button(page, t('ui.resume')));
    const before = await topBar(page);
    await page.clock.resume();
    await page.reload();
    await opened(page);
    expect(await topBar(page)).toBe(before);
    await page.clock.fastForward(FRAME_MS);
    await expect(guide(page)).toBeHidden();
  });
  expect(errors).toEqual([]);
});
