import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { noticesFor } from './licences-plugin.ts';

const installed = (path: string) => fileURLToPath(new URL(`../node_modules/${path}`, import.meta.url));

describe('the notices of the build', () => {
  let folder: string;
  const module = (name: string, manifest: object, files: Record<string, string> = {}) => {
    const place = `${folder}/node_modules/${name}`;
    mkdirSync(`${place}/lib`, { recursive: true });
    writeFileSync(`${place}/package.json`, JSON.stringify({ name, version: '1.2.3', ...manifest }));
    for (const [file, text] of Object.entries(files)) writeFileSync(`${place}/${file}`, text);
    return `${place}/lib/index.js`;
  };
  beforeEach(() => { folder = mkdtempSync(`${tmpdir()}/licences-`); });
  afterEach(() => rmSync(folder, { recursive: true }));

  it('are the full texts of the font, the map and the interface', () => {
    const text = noticesFor([
      installed('@fontsource-variable/fredoka/index.css'), installed('pixi.js/lib/index.mjs'), installed('react/index.js'),
    ]);
    expect(text).toContain('Copyright 2016 The Fredoka Project Authors');
    expect(text).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(text).toMatch(/pixi\.js \d[^]*Copyright \(c\) .*Groves/);
    expect(text).toMatch(/\nreact \d[^]*Copyright \(c\) Meta Platforms/);
  });

  it('have each package once, with a package inside another as itself, and none of our own code', () => {
    const outer = module('outer', { license: 'MIT' }, { 'LICENSE.md': 'Outer text', 'NOTICE': 'Outer notice' });
    const inner = module('outer/node_modules/@some/inner', { license: 'ISC' }, { 'license': 'Inner text' });
    const text = noticesFor(['/home/me/src/app/main.tsx', '\0vite/preload-helper.js', outer, `${outer}?commonjs-module`, inner]);
    expect(text.split('='.repeat(80)).slice(1).map((notice) => notice.trim())).toEqual([
      'outer 1.2.3\n\nOuter text\n\nOuter notice', 'outer/node_modules/@some/inner 1.2.3\n\nInner text',
    ]);
  });

  it('say what the package says of itself when it has no text, and stop the build when it says nothing', () => {
    expect(noticesFor([module('short', { license: 'MIT', author: { name: 'Ana' }, homepage: 'https://example.org' })])).toContain('short 1.2.3\n\nMIT\nAna\nhttps://example.org\n');
    const silent = module('silent', {});
    expect(() => noticesFor([silent])).toThrow('silent');
  });
});
