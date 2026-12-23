// Fails when a source file outside src/copy/ holds accented text, which means Portuguese
// leaked out of the copy files. Unaccented Portuguese is left to reviewers.
// Usage: node scripts/check-copy.mjs [project root]
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.html', '.css', '.json', '.svg']);
const SKIPPED = new Set(['node_modules', 'dist', 'coverage', 'docs', 'test-results', 'playwright-report']);
const COPY = 'src/copy/';
// Accented Latin letters (not the multiplication and division signs), ordinal marks, and their HTML entities.
const PORTUGUESE = /[\u00aa\u00ba\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u00ff]|&[a-z](acute|grave|circ|tilde|cedil|uml);/i;

const root = resolve(process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url)));

/** @param {string} dir @returns {Generator<string>} */
function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || SKIPPED.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (SOURCE.has(extname(entry.name))) yield path;
  }
}

let found = 0;
for (const path of sources(root)) {
  const name = relative(root, path).split(sep).join('/');
  if (name.startsWith(COPY)) continue;
  readFileSync(path, 'utf8').split('\n').forEach((line, index) => {
    if (!PORTUGUESE.test(line.normalize('NFC'))) return;
    console.error(`${name}:${index + 1}: ${line.trim()}`);
    found += 1;
  });
}

if (found > 0) {
  console.error(`${found} line(s) with Portuguese text outside ${COPY}. Move the text into the copy files.`);
  process.exitCode = 1;
}
