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
  ])('fails on %s containing Portuguese text, naming file and line', (path, line) => {
    put(path, `first\n${line}\n`);
    const result = check();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`${path}:2:`);
  });
});
