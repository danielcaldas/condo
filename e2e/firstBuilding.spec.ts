/**
 * A new player does what the guide says, and nothing else, in the game as it is published.
 *
 * The page's clock is stopped and moved by hand, one frame at a time, so the game goes as fast as the
 * computer can draw it. A few frames more or less before a click change what happens afterwards, so the
 * pointer waits for the page to be at rest. The seed is fixed from outside, by answering the page's
 * request for a random number: the game itself has no way to choose one.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { browserPath } from '../scripts/browser.ts';
import { t } from '../src/copy/index.ts';
import { buildingNames } from '../src/copy/names.ts';
import { tutorial } from '../src/copy/pt-PT/tutorial.ts';

/** A door gets stuck on the second day and somebody asks for a proposal on the fourth. */
const SEED = 7;
/** The longest frame the game makes up for. */
const FRAME_MS = 500;
/** Two weeks of game time: far more than any wait here needs. */
const MOST_FRAMES = (14 * 30_000) / FRAME_MS;

// The town is drawn again on nearly every one of the hundreds of frames below, and without a graphics card
// each drawing outlasts the step that asked for it, so clicks wait behind them for many seconds. This test
// looks at no pixel: it takes the card when there is one, and still draws in software when there is none.
test.use({ launchOptions: { executablePath: browserPath(), args: ['--enable-unsafe-swiftshader'] } });

const guide = (page: Page) => page.getByRole('region', { name: t('tutorial.title') });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Opens a window of the computer, or brings it to the front. */
async function openWindow(page: Page, id: string): Promise<Locator> {
  if (!(await page.locator('#programs').isVisible())) await page.locator('#computer-button').click();
  const window = page.locator(`#window-${id}`);
  await page.locator(`[data-program="${id}"]`).click();
  await expect(window).toBeVisible();
  // The guide steps aside.
  await page.clock.fastForward(FRAME_MS);
  return window;
}

/** The money without the sum that floats up when it changes. */
const plaques = async (page: Page) => ({
  money: await page.locator('.cash .clay-money').innerText(),
  reputation: await page.locator('.reputation strong').innerText(),
  date: await page.locator('.calendar-text').innerText(),
});

/** Everything the player has, read from the screen: money, reputation, time, buildings, and all there is to do with its countdown. */
async function belongings(page: Page) {
  // The browser leaves rows out of `innerText` until they were on the screen once.
  const rows = (window: Locator, css: string) => window.locator(css).allTextContents();
  // A row without its button is a task that is done: it only waits for the pointer to leave.
  const open = '.clay-row:has([data-task])';
  const day = page.getByRole('progressbar', { name: t('ui.dayProgress') });
  const buildings = await openWindow(page, 'buildings');
  const owned = await rows(buildings, '.clay-row');
  await buildings.getByRole('button').filter({ hasText: buildingNames[0]! }).click();
  const home = page.locator('#window-building');
  await expect(home).toBeVisible();
  await page.clock.fastForward(FRAME_MS);
  return {
    ...(await plaques(page)),
    time: await day.getAttribute('aria-valuenow'),
    buildings: owned,
    atHome: await rows(home, open),
    inbox: await rows(await openWindow(page, 'inbox'), open),
  };
}

/** Stops the game, leaves the page, comes back and has all of it still. */
async function leaveAndReturn(page: Page): Promise<Awaited<ReturnType<typeof belongings>>> {
  await button(page, t('ui.pause')).click();
  await playUntil(page, button(page, t('ui.resume')));
  const before = await belongings(page);
  await page.clock.resume();
  await page.reload();
  await opened(page);
  expect(await belongings(page)).toEqual(before);
  // The last one opened is on top.
  for (const id of ['inbox', 'building', 'buildings']) await page.locator(`#window-${id} .window-knob:not(.grip)`).click();
  await button(page, t('ui.resume')).click();
  return before;
}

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

/**
 * Draws a frame once windows and buttons have finished coming in or lifting. Those move in real time, whatever the
 * page's stopped clock says, and the guide's pointer follows them: without this wait the number of frames a click
 * takes, and with it the game, would depend on how fast the computer is.
 */
async function frameAtRest(page: Page): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations()
    // The nod of the pointer never ends, and a bar that fills or a sum that floats up moves nothing one can click.
    .filter((animation) => animation.effect?.getTiming().iterations !== Infinity
      && !(animation.effect as KeyframeEffect).target?.closest('[role=progressbar], .cash-change'))
    .map((animation) => animation.finished.catch(() => undefined))));
  await page.clock.fastForward(FRAME_MS);
}

/**
 * Clicks in the middle of what the guide points at, wherever that is. Like a hand, the pointer goes there first: under
 * it a list keeps still, while a click out of nowhere can meet the row that new work has just put in that place.
 */
async function clickWhereSheShows(page: Page): Promise<void> {
  const ring = page.locator('.tutorial-pointer');
  // The ring may still be on a window that was coming in.
  await frameAtRest(page);
  // The map may still be on its way there.
  let before = '';
  for (let now = await ring.getAttribute('style'); now !== before; now = await ring.getAttribute('style')) {
    before = now!;
    const { x, y, width, height } = (await ring.boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    await frameAtRest(page);
  }
  await page.mouse.down();
  await page.mouse.up();
}

const learnt = (page: Page, done: number) => expect(guide(page).getByRole('img', { name: t('tutorial.progress', { done, total: 5 }) })).toBeVisible();

/** The page opens in its own time. Then the clock only moves when the test says so. */
async function opened(page: Page): Promise<void> {
  await expect(page.locator('.top-bar')).toBeVisible();
  // Well ahead: on a busy machine the page's own time runs on while the test asks for it, and it cannot be stopped in the past.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60_000));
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
  await page.goto('./');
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
    const { inbox, buildings } = await leaveAndReturn(page);
    expect([inbox.length, buildings.length]).toEqual([1, 1]);
    await learnt(page, 2);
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
    // Nearly for free, so that they say yes: a second calm building is what moves the reputation on Sunday.
    await page.locator('#window-proposals').getByRole('textbox', { name: t('ui.proposals.line.management') }).fill('0');
    await hear(page, 'tutorial.proposal.save');
    await clickWhereSheShows(page);
    await hear(page, 'tutorial.proposal.row');
    await clickWhereSheShows(page);
    await hear(page, 'tutorial.doing.proposal');
    await hear(page, 'tutorial.end');
    await learnt(page, 5);
  });

  await test.step('needs no more advice, and still has the pay of the first week after another reload', async () => {
    await button(page, t('tutorial.end.close')).click();
    await expect(guide(page)).toBeHidden();
    const { money, reputation } = await plaques(page);
    // Days of waiting: a town that keeps still is much quicker to draw.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await playUntil(page, page.locator('.calendar').getByText(t('common.day', { day: 8 }), { exact: true }));
    const week = await leaveAndReturn(page);
    // Otherwise a save that lost them would look the same as a new game.
    expect(week.money).not.toBe(money);
    expect(week.reputation).not.toBe(reputation);
    expect(week.atHome.length).toBeGreaterThan(0);
    expect(week.inbox.length).toBeGreaterThan(1);
    await expect(guide(page)).toBeHidden();
  });
  expect(errors).toEqual([]);
});
