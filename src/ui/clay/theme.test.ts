import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync('src/ui/clay/theme.css', 'utf8');
const colour = (name: string) => css.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))![1]!;

/** WCAG relative luminance. */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [dark = 0, light = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

it.each([
  ...['cream', 'cream-light', 'cream-deep'].flatMap((wall) => [['ink', wall], ['ink-soft', wall]]),
  ['ink', 'ochre'],
  ...['terracotta', 'blue', 'teal', 'green', 'plum', 'danger', 'ink'].map((roof) => ['on-colour', roof]),
])('%s is easy to read on %s', (text, surface) => {
  expect(contrast(colour(text!), colour(surface!))).toBeGreaterThanOrEqual(4.5);
});
