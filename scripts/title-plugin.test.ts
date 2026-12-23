import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { t } from '../src/copy/index.ts';
import { injectTitle } from './title-plugin.ts';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

describe('index.html', () => {
  it('is marked as European Portuguese', () => {
    expect(html).toContain('<html lang="pt-PT">');
  });

  it('gets its title from the copy', () => {
    expect(injectTitle(html)).toContain(`<title>${t('common.title')}</title>`);
  });
});
