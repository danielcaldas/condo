// Fails when a source file outside src/copy/ holds accented text, which means Portuguese
// leaked out of the copy files. Unaccented Portuguese is left to reviewers.
// Usage: node scripts/check-copy.mjs [project root]
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = new Set([
  '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs',
  '.html', '.css', '.json', '.svg', '.txt', '.webmanifest',
]);
/** Skipped at the project root only, as are hidden entries: src/ui/docs is source like any other. */
const SKIPPED_AT_ROOT = new Set(['docs', 'dist', 'coverage', 'test-results', 'playwright-report']);
const COPY = 'src/copy/';
/** Its fixtures are Portuguese written as entities and escapes. */
const EXEMPT = 'scripts/check-copy.test.ts';
const CSS_ESCAPED = new Set(['.css', '.html', '.svg']);

// An accented letter written as a named HTML entity, or an ordinal mark.
const NAMED_ENTITY = /&([a-z](acute|grave|circ|tilde|cedil|uml|ring|slash)|ord[fm]);/i;
const NUMERIC_ENTITY = /&#(?:x([0-9a-f]+)|([0-9]+));/gi;
const JS_ESCAPE = /\\(?:u\{([0-9a-f]+)\}|u([0-9a-f]{4})|x([0-9a-f]{2}))/gi;
const CSS_ESCAPE = /\\([0-9a-f]{1,6})/gi;

/**
 * Ordinal marks and accented Latin-1 letters (not the multiplication and division signs).
 * Code points are compared as numbers so that this file passes its own check.
 * @param {number} code
 */
function isPortuguese(code) {
  return code === 0xaa || code === 0xba || (code >= 0xc0 && code <= 0xff && code !== 0xd7 && code !== 0xf7);
}

/**
 * Every code point the line spells, whether typed, escaped or written as a numeric entity.
 * @param {string} line @param {string} extension @returns {Generator<number>}
 */
function* codePoints(line, extension) {
  for (const character of line.normalize('NFC')) yield character.codePointAt(0) ?? 0;
  for (const [, hex, decimal] of line.matchAll(NUMERIC_ENTITY)) {
    yield hex ? parseInt(hex, 16) : Number(decimal);
  }
  for (const [, braced, four, two] of line.matchAll(JS_ESCAPE)) yield parseInt(braced ?? four ?? two ?? '', 16);
  if (!CSS_ESCAPED.has(extension)) return;
  for (const [, hex = ''] of line.matchAll(CSS_ESCAPE)) yield parseInt(hex, 16);
}

const root = resolve(process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url)));

/** @param {string} dir @returns {Generator<string>} */
function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    if (dir === root && (entry.name.startsWith('.') || SKIPPED_AT_ROOT.has(entry.name))) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (SOURCE.has(extname(entry.name))) yield path;
  }
}

let found = 0;
for (const path of sources(root)) {
  const name = relative(root, path).split(sep).join('/');
  if (name.startsWith(COPY) || name === EXEMPT) continue;
  readFileSync(path, 'utf8').split('\n').forEach((line, index) => {
    const extension = extname(path);
    if (!NAMED_ENTITY.test(line) && ![...codePoints(line, extension)].some(isPortuguese)) return;
    console.error(`${name}:${index + 1}: ${line.trim()}`);
    found += 1;
  });
}

if (found > 0) {
  console.error(`${found} line(s) with Portuguese text outside ${COPY}. Move the text into the copy files.`);
  process.exitCode = 1;
}
