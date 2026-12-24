/** What only a real browser can say about the page: whether everything fits, and what is drawn around the focus. */
import { expect, type Page, test } from '@playwright/test';
import { t } from '../src/copy/index.ts';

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

test('a notice of the page leaves the guide of the first screen in sight', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  });
  await page.goto('./');
  await expect(page.locator('.app-notice')).toBeVisible();
  await expect(page.locator('.tutorial-card')).toBeVisible();
  for (const [width, height] of [[1280, 720], [1024, 576], [853, 480]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => {
      const [[notice], [card]] = [await boxes(page, '.app-notice'), await boxes(page, '.tutorial-card')];
      return notice!.left >= card!.right || card!.top >= notice!.bottom || card!.left >= notice!.right;
    }).toBe(true);
  }
});
