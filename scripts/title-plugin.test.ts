import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { describe, expect, it } from 'vitest';
import { t } from '../src/copy/index.ts';
import { injectTitle } from './title-plugin.ts';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

describe('index.html', () => {
  it('is marked as European Portuguese', () => {
    expect(html).toContain('<html lang="pt-PT">');
  });

  it('has its title filled in by the project\'s Vite config', async () => {
    const server = await createServer({
      configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
      appType: 'custom',
      logLevel: 'silent',
      optimizeDeps: { noDiscovery: true },
      server: { middlewareMode: true, ws: false, watch: null },
    });
    try {
      const served = await server.transformIndexHtml('/', html);
      expect(served).toContain(`<title>${t('common.title')}</title>`);
    } finally {
      await server.close();
    }
  });

  it('gets its title from the copy', () => {
    expect(injectTitle(html)).toContain(`<title>${t('common.title')}</title>`);
  });
});
