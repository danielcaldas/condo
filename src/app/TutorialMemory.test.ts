import { describe, expect, it } from 'vitest';
import { fakeStorage } from './testing.ts';
import { createTutorialMemory, readLearnt, TUTORIAL_KEY } from './TutorialMemory.ts';

const keeping = (text: string) => {
  const storage = fakeStorage();
  storage.all.set(TUTORIAL_KEY, text);
  return createTutorialMemory(storage);
};

describe('the memory of the tutorial', () => {
  it('keeps what was learnt for the next visit, in its own place', () => {
    const storage = fakeStorage();
    expect(createTutorialMemory(storage).load()).toBeNull();
    createTutorialMemory(storage).save({ done: ['shop', 'bill'], over: false });
    expect([...storage.all.keys()]).toEqual(['condo.tutorial']);
    expect(createTutorialMemory(storage).load()).toEqual({ done: ['shop', 'bill'], over: false });
  });

  it('knows that it is over', () => {
    expect(keeping('{"done":["shop"],"over":true}').load()).toEqual({ done: ['shop'], over: true });
  });

  it.each(['{', 'null', '7', '{}', '{"done":"shop"}'])('starts afresh with something unreadable: %s', (text) => {
    expect(keeping(text).load()).toBeNull();
  });

  it('drops what it does not know', () => {
    expect(keeping('{"done":["dancing","bill"],"over":"no"}').load()).toEqual({ done: ['bill'], over: false });
  });

  it('forgets everything, as for someone who was never here', () => {
    const storage = fakeStorage();
    const memory = createTutorialMemory(storage);
    memory.save({ done: ['shop'], over: true });
    memory.save(null);
    expect([...storage.all]).toEqual([]);
    expect(memory.load()).toBeNull();
    expect(() => createTutorialMemory(null).save(null)).not.toThrow();
  });

  it('reads the same way what comes from elsewhere', () => {
    expect(readLearnt({ done: ['dancing', 'bill'], over: true, more: 1 })).toEqual({ done: ['bill'], over: true });
    for (const broken of [null, undefined, 7, 'shop', [], {}, { done: 'shop' }]) expect(readLearnt(broken)).toBeNull();
  });

  it('works without a storage, and with a full one', () => {
    const none = createTutorialMemory(null);
    expect(() => none.save({ done: [], over: true })).not.toThrow();
    expect(none.load()).toBeNull();
    expect(() => createTutorialMemory(fakeStorage(3)).save({ done: [], over: true })).not.toThrow();
  });
});
