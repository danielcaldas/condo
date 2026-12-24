/** Which Chromium our tools start, so that they agree on it: the browser test, the art and the measurements. */
import { existsSync } from 'node:fs';

/** The browser of our cloud machines. */
const CLOUD_BROWSER = '/opt/pw-browsers/chromium';

/**
 * The browser that CHROMIUM names, or the one of the cloud machine. Undefined elsewhere: Playwright then looks for its
 * own, which `npx playwright install chromium` brings.
 */
export function browserPath(named = process.env.CHROMIUM, exists: (path: string) => boolean = existsSync): string | undefined {
  return named || (exists(CLOUD_BROWSER) ? CLOUD_BROWSER : undefined);
}
