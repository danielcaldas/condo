import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

describe('npm run build', () => {
  it('runs the typecheck and the copy check before building, so leaked text fails the build', () => {
    const steps = (scripts.build as string).split(' && ');
    expect(steps).toEqual(['npm run typecheck', 'npm run check:copy', 'vite build']);
  });
});
