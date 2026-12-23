import type { Plugin } from 'vite';
import { t } from '../src/copy/index.ts';

const PLACEHOLDER = '%APP_TITLE%';

export function injectTitle(html: string): string {
  return html.replace(PLACEHOLDER, t('common.title'));
}

/** Fills the page title in index.html from the copy, so no Portuguese lives outside src/copy. */
export function titleFromCopy(): Plugin {
  return {
    name: 'title-from-copy',
    transformIndexHtml: { order: 'pre', handler: injectTitle },
  };
}
