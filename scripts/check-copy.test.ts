import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./check-copy.mjs', import.meta.url));
// Written with escapes so this file passes the check itself.
const accented = 'Condom\u00ednio';

let root = '';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'check-copy-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function put(path: string, text: string) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}
const check = () => spawnSync(process.execPath, [script, root], { encoding: 'utf8' });

describe('check-copy', () => {
  it('passes a clean tree, with accents allowed in the copy folder, docs and packages', () => {
    put('index.html', '<title>%APP_TITLE%</title>\n');
    put('src/engine/clock.ts', 'export const size = 2 \u00d7 3; // 1.8 \u00f7 2 \u2265 \u20ac\n');
    put('src/copy/pt-PT/common.ts', `export const title = '${accented}';\n`);
    put('docs/notes.md', accented);
    put('node_modules/x/index.js', accented);
    const result = check();
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('does not trigger on ordinary code, escapes and entities', () => {
    put('src/a.ts', String.raw`const re = /\d+\s\x41\u0041\u{1F600}\u00a0\u00d7\xf7/; const path = 'C:\\ed';` + '\n');
    put('src/b.tsx', '<p>&amp; &nbsp; &lt; &times; &#215; &#x20AC; &#8364; item #237</p>\n');
    put('src/c.css', String.raw`a::after { content: '\201C\a0\f101'; }` + '\n');
    put('src/d.ts', 'const big = "&#99999999;";\n');
    const result = check();
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('skips build output and docs at the root, and packages at any depth', () => {
    for (const dir of ['docs', 'dist', 'coverage', 'test-results', 'playwright-report', '.cache']) {
      put(`${dir}/page.html`, accented);
    }
    put('src/ui/node_modules/x/index.js', accented);
    const result = check();
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('exempts its own fixtures by exact path only', () => {
    put('scripts/check-copy.test.ts', accented);
    expect(check().status).toBe(0);
  });

  it.each([
    ['index.html', `<title>${accented}</title>`],
    ['index.html', '<title>Condom\u0026iacute;nio</title>'],
    ['src/ui/Top.tsx', `<p>${accented}</p>`],
    ['src/ui/decomposed.ts', accented.normalize('NFD')],
    ['src/engine/owner.ts', "const owner = 'Eng.\u00aa';"],
    ['sim/bot.ts', accented],
    ['scripts/tool.mjs', accented],
    ['src/copycat/x.ts', accented],
    ['src/ui/style.css', `a::after { content: '${accented}'; }`],
    ['vite.config.ts', accented],
    ['src/ui/docs/Help.tsx', accented],
    ['src/ui/dist/a.ts', accented],
    ['src/ui/coverage/a.ts', accented],
    ['src/a.mts', accented],
    ['src/a.cts', accented],
    ['public/robots.txt', accented],
    ['public/app.webmanifest', accented],
    ['src/ui/A.tsx', '<p>1&ordf;</p>'],
    ['src/ui/B.tsx', '<p>1&ordm;</p>'],
    ['src/ui/C.tsx', '<p>&Aring; &ccedil;</p>'],
    ['src/ui/D.tsx', '<p>Condom&#237;nio</p>'],
    ['src/ui/E.tsx', '<p>Condom&#xED;nio</p>'],
    ['src/a.ts', String.raw`const a = 'Condom\u00ednio';`],
    ['src/b.ts', String.raw`const a = 'Condom\u{ed}nio';`],
    ['src/c.js', String.raw`const a = 'Condom\xEDnio';`],
    ['src/d.json', String.raw`{ "a": "Condom\u00EDnio" }`],
    ['src/e.css', String.raw`a::after { content: 'Condom\ed nio'; }`],
    ['src/f.css', String.raw`a::after { content: '\0000ED'; }`],
    ['src/scripts/check-copy.test.ts', accented],
  ])('fails on %s containing Portuguese text, naming file and line', (path, line) => {
    put(path, `first\n${line}\n`);
    const result = check();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${path}:2:`);
  });
});
