import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/**
 * Reduced motion is one rule in clay.css that beats every other, however specific. Only another
 * `!important` could escape it, so that is allowed for one thing: a fade in place of a movement.
 */
const STILL = '.clay-root[data-motion=reduced] ';
const MOTION = /(?:^|[\s;])(?:-webkit-)?((?:animation|transition)[\w-]*)\s*:\s*([^;]+)/g;

interface Motion { selectors: string[]; property: string; value: string }

const bare = (css: string) => css.replaceAll(/\/\*[\s\S]*?\*\//g, '');

/** Every animation and transition, with what it applies to. */
function motionsIn(css: string): Motion[] {
  return [...bare(css).matchAll(/([^{};]+)\{([^{}]*)\}/g)].flatMap(([, selector = '', body = '']) =>
    [...body.matchAll(MOTION)].map(([, property = '', value = '']) => ({
      // Good enough for a list of selectors without commas inside brackets.
      selectors: selector.split(',').map((each) => each.trim()), property, value: value.trim(),
    })));
}

/** Whether the named steps change anything but how see-through something is. */
function moves(css: string, name: string): boolean {
  const steps = bare(css).match(new RegExp(`@keyframes ${name}\\s*\\{((?:[^{}]*\\{[^{}]*\\})*)`))?.[1];
  if (steps === undefined) return true;
  return [...steps.matchAll(/([\w-]+)\s*:/g)].some(([, property]) => property !== 'opacity');
}

function escapesIn(css: string): string[] {
  return motionsIn(css).filter(({ selectors, property, value }) => {
    const forStill = selectors.some((each) => each.includes('data-motion=reduced'));
    const important = /!\s*important$/.test(value);
    // Without it, a rule for reduced motion does nothing.
    if (!important) return forStill;
    if (/^none\s*!/.test(value)) return false;
    return !selectors.every((each) => each.startsWith(STILL)) || property !== 'animation' || moves(css, value.split(/\s/)[0]!);
  }).map(({ selectors, property, value }) => `${selectors.join(', ')} { ${property}: ${value} }`);
}

it('stops every movement for whoever asks for less of it, pseudo-elements included', () => {
  const rule = motionsIn(readFileSync('src/ui/clay/clay.css', 'utf8')).filter(({ selectors }) => selectors[0] === `${STILL}*`);
  for (const property of ['animation', 'transition']) {
    expect(rule).toContainEqual({ selectors: ['*', '*::before', '*::after'].map((each) => STILL + each), property, value: 'none !important' });
  }
});

const files = globSync('src/**/*.css');
it('covers the style sheets of the project', () => {
  expect(files.length).toBeGreaterThan(10);
});
it.each(files)('is escaped by nothing in %s', (file) => {
  expect(escapesIn(readFileSync(file, 'utf8'))).toEqual([]);
});

it.each([
  ['an important movement', '.a { color: red; animation: hop 1s !important; }', 1],
  ['an important part of one', '@media (width > 1px) { .a .b { transition-duration: .2s!important } }', 1],
  ['one for reduced motion that still moves', `${STILL}.a { animation: hop 1s !important } @keyframes hop { to { opacity: 0; translate: 0 4px } }`, 1],
  ['one that is not only for reduced motion', `${STILL}.a, .b { animation: fade 1s !important } @keyframes fade { to { opacity: 0 } }`, 1],
  ['one for reduced motion that would lose', `${STILL}.a { animation: fade 1s } @keyframes fade { to { opacity: 0 } }`, 1],
  ['a fade for reduced motion', `${STILL}.a { animation: fade 1s !important } @keyframes fade { 0%, 9% { opacity: 1 } to { opacity: 0 } }`, 0],
  ['any other movement', '.clay-root .a.b.c { animation: hop 1s; transition: translate .1s } /* animation: x !important */', 0],
])('notices %s', (_, css, count) => {
  expect(escapesIn(css)).toHaveLength(count);
});
