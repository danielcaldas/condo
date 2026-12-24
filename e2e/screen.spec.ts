/** What only a real browser can say about the page: whether everything fits, and what is drawn around the focus. */
import { expect, type Page, test } from '@playwright/test';
import { SAVE_KEY } from '../src/app/saves.ts';
import type { GameState } from '../src/contracts/types.ts';
import { t } from '../src/copy/index.ts';
import { makeMeeting, makeSample } from '../src/testing/samples.ts';

/** Boxes of what is on the screen, by a CSS selector. */
const boxes = (page: Page, css: string) => page.locator(css).evaluateAll((all) =>
  all.map((element) => element.getBoundingClientRect()).map(({ left, top, right, bottom }) => ({ left, top, right, bottom })));

/** 1280 by 720 in full, and as a browser shows it at 125 and 150 %. */
for (const [width, height] of [[1280, 720], [1024, 576], [853, 480]] as const) {
  test(`the first screen and the bars fit in ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    /** Every part whole on the screen, with nothing of it cut off, and none on top of another. */
    const fits = async (css: string, count: number) => {
      await expect(page.locator(css)).toHaveCount(count);
      const parts = await boxes(page, css);
      for (const [i, { left, top, right, bottom }] of parts.entries()) {
        expect([left >= 0, top >= 0, right <= width, bottom <= height], `${css} ${i}`).toEqual([true, true, true, true]);
        for (const other of parts.slice(i + 1)) {
          expect(left < other.right && other.left < right && top < other.bottom && other.top < bottom, `${css} ${i} is free`).toBe(false);
        }
      }
      const cut = await page.locator(css).evaluateAll((all) => all.filter(({ scrollWidth, clientWidth }) => scrollWidth > clientWidth).length);
      expect(cut, `${css} cut`).toBe(0);
    };
    const topBar = '.top-bar :is(.plaque, .pace > button, .pause-sign, .pause > button)';
    await page.goto('./');
    await fits(topBar, 5);
    await fits('.first-shop .lot', 3);
    await fits('.top-bar .plaque, .first-shop', 4);

    await page.locator('.first-shop .lot').first().click();
    await page.locator('#computer-button').click();
    await page.locator('[data-program="finances"]').click();
    await fits('#computer-button, #programs, .player-status', 3);
    await page.getByRole('button', { name: t('ui.pause'), exact: true }).click();
    await expect(page.locator('.pause-sign')).toBeVisible();
    await fits(topBar, 5);
    // One frame around a window that has the focus from the keyboard.
    await page.locator('#window-finances').press('Shift');
    await expect(page.locator('#window-finances')).toBeFocused();
    expect(await page.locator('#window-finances').evaluate((window) => {
      const [box, body] = [getComputedStyle(window), getComputedStyle(window.querySelector('.window-body')!)];
      return { box: [box.outlineStyle, box.boxShadow], body: body.outlineStyle };
    })).toEqual({ box: ['none', 'none'], body: 'solid' });
  });
}

/** The sizes that a notice of the page is looked at in. */
const SIZES = [[1920, 1080], [1280, 720], [1024, 576], [853, 480]] as const;

/** Plays a saved game, with a notice of the page: another tab has saved one of its own. */
async function playWithNotice(page: Page, state: GameState) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(([key, text]) => localStorage.setItem(key!, text!), [SAVE_KEY, JSON.stringify(state)]);
  await page.goto('./');
  await expect(page.locator('.top-bar')).toBeVisible();
  await page.evaluate((key) => dispatchEvent(new StorageEvent('storage', { key, newValue: '{}' })), SAVE_KEY);
  await expect(page.locator('.app-notice')).toBeAttached();
}

/** Whether all of it can be seen and clicked: nothing else is on top of its middle or its sides, or cuts them off. */
const inFull = (page: Page, css: string) => page.locator(css).evaluateAll((all) => all.length > 0 && all.every((element) => {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  const [x, y] = [(left + right) / 2, (top + bottom) / 2];
  return ([[x, y], [left + 4, y], [right - 4, y], [x, top + 4], [x, bottom - 4]] as const).every((point) => {
    const front = document.elementFromPoint(...point);
    return front !== null && (element.contains(front) || front.contains(element));
  });
}));

test('a notice of the page covers no window, no question and none of the notices of the game', async ({ page }) => {
  await playWithNotice(page, makeSample('busy'));
  await page.locator('#computer-button').click();
  await page.locator('[data-program="finances"]').click();
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    // As far to the right as it goes, and then as far down.
    const grip = (await page.locator('.finances-window .grip').boundingBox())!;
    await page.mouse.move(grip.x + 8, grip.y + 8);
    await page.mouse.down();
    await page.mouse.move(width - 1, grip.y + 8);
    await expect.poll(async () => (await boxes(page, '.finances-window'))[0]!.right, `${width} right`).toBe(width);
    for (const y of [grip.y + 8, height - 1]) {
      await page.mouse.move(width - 1, y);
      await expect.poll(() => inFull(page, '.finances-window :is(.grip, .window-knob, h2)'), `${width} title bar`).toBe(true);
      expect(await inFull(page, '.app-notice, .app-notice button'), `${width} notice`).toBe(true);
    }
    await page.mouse.up();
    const [[notice], alerts] = [await boxes(page, '.app-notice'), await boxes(page, '.alerts .alert')];
    expect(alerts.length).toBeGreaterThan(0);
    const [window] = await boxes(page, '.finances-window');
    for (const alert of alerts) {
      expect(alert.bottom, `${width} alert`).toBeLessThanOrEqual(notice!.top);
      expect(window!.bottom, `${width} window`).toBeLessThanOrEqual(alert.top);
    }
    expect(notice!.bottom, `${width} bars`).toBeLessThanOrEqual((await boxes(page, '#computer-button'))[0]!.top);

    await page.locator('.finances-again button').click();
    expect(await inFull(page, '[role=alertdialog] :is(h2, p, button, .start-again-losses > *)'), `${width} question`).toBe(true);
    await page.keyboard.press('Escape');
  }
});

test('a meeting can be read and answered at any size, whatever the page has to say', async ({ page }) => {
  await playWithNotice(page, makeMeeting());
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    for (const part of ['.meeting-head > *', '#meeting-who', '#meeting-words', '#meeting-status', '.meeting-clock', '.meeting-answer', '.meeting-plate']) {
      expect(await inFull(page, part), `${part} in ${width} by ${height}`).toBe(true);
    }
  }
});

test('every window and the end of a company fit at any size', async ({ page }) => {
  await playWithNotice(page, makeSample('busy'));
  await page.locator('#computer-button').click();
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    for (const id of ['buildings', 'inbox', 'workers', 'jobs', 'proposals', 'finances', 'shops']) {
      await page.locator(`[data-program="${id}"]`).click();
      const place = `${id} in ${width} by ${height}`;
      expect(await inFull(page, '.window.front :is(.grip, .window-knob)'), place).toBe(true);
      const body = page.locator('.window.front .window-body');
      expect(await body.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth), place).toBe(0);
      await page.locator('.window.front .window-knob:not(.grip)').click();
    }
  }
  const over = await page.context().newPage();
  await playWithNotice(over, { ...makeSample('busy'), phase: 'gameOver' });
  for (const [width, height] of SIZES) {
    await over.setViewportSize({ width, height });
    expect(await inFull(over, '.ending-card :is(h2, p, dd, button)'), `the end in ${width} by ${height}`).toBe(true);
  }
});

test('a notice of the page leaves the guide of the first screen in sight', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  });
  await page.goto('./');
  await expect(page.locator('.app-notice')).toBeVisible();
  await expect(page.locator('.tutorial-card')).toBeVisible();
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => {
      const [[notice], [card]] = [await boxes(page, '.app-notice'), await boxes(page, '.tutorial-card')];
      return notice!.left >= card!.right || card!.top >= notice!.bottom || card!.left >= notice!.right || card!.bottom <= notice!.top;
    }, `${width}`).toBe(true);
    expect(await inFull(page, '.app-notice, .app-notice button, .first-shop h2, .first-shop .lot'), `${width} notice`).toBe(true);
  }
});
