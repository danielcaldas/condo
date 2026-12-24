import { describe, expect, it } from 'vitest';
import { makeSample } from '../testing/samples.ts';
import { readOptions } from './dev.ts';

describe('options in the address', () => {
  it('are none by default', () => {
    expect(readOptions('')).toEqual({ seed: null, sample: null });
  });

  it('take a seed, 0 included', () => {
    expect(readOptions('?seed=42').seed).toBe(42);
    expect(readOptions('?seed=0').seed).toBe(0);
  });

  it.each(['?seed=', '?seed=-1', '?seed=1.5', '?seed=abc', '?seed=99999999999'])('ignore a seed the town cannot have: %s', (search) => {
    expect(readOptions(search).seed).toBeNull();
  });

  it.each(['early', 'busy', 'huge'] as const)('take a sample: %s', (name) => {
    expect(readOptions(`?sample=${name}`)).toEqual({ seed: null, sample: makeSample(name) });
  });

  it('ignore a sample that does not exist', () => {
    expect(readOptions('?sample=toString').sample).toBeNull();
  });
});
