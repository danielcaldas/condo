import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { browserPath } from './browser.ts';

describe('the browser of the tools', () => {
  it('is the one asked for, then the one of the cloud machine, then the one Playwright finds', () => {
    expect(browserPath('/usr/bin/mine', () => true)).toBe('/usr/bin/mine');
    expect(browserPath('', (path) => path === '/opt/pw-browsers/chromium')).toBe('/opt/pw-browsers/chromium');
    expect(browserPath('', () => false)).toBeUndefined();
  });

  it('is looked for in one place only', () => {
    const files = globSync('{e2e,scripts,sim,src,tools}/**/*.{ts,tsx,mjs}').filter((file) => readFileSync(file, 'utf8').includes('/pw-browsers/'));
    expect(files.sort()).toEqual(['scripts/browser.test.ts', 'scripts/browser.ts']);
  });
});
