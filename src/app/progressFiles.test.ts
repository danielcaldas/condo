import { describe, expect, it, vi } from 'vitest';
import { createProgressFiles } from './progressFiles.ts';
import { createGameStore, newCompany } from './store.ts';

describe('the files of a game, before there are any', () => {
  it('does nothing, and says that it could not', async () => {
    const save = vi.fn();
    const load = vi.fn();
    const files = createProgressFiles({ store: createGameStore(newCompany(1)), saves: null, tutorial: null, save, load });
    files.exportGame();
    expect(await files.read(new File(['{}'], 'game.json'))).toEqual({ status: 'broken', problem: 'corrupt' });
    expect(files.open({ state: newCompany(2), learnt: null })).toBe(false);
    expect(files.previous()).toBeNull();
    expect(save).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
  });
});
