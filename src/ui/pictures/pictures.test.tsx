import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type { OwnerId } from '../../contracts/types.ts';
import { ownerNames, peopleNames } from '../../copy/names.ts';
import { buildingPieces } from '../../town/view/recipe.ts';
import { pictureOf } from './BuildingPicture.tsx';
import { lookOf, type Mood } from './faces.ts';
import { OwnerPortrait, Portrait } from './Portrait.tsx';

const drawingOf = (picture: ReactNode) => render(picture).container.innerHTML;
const everyone = peopleNames.map((_, i) => lookOf(i));

describe('faces', () => {
  it('gives each name its own face, always the same', () => {
    expect(new Set(everyone.map((look) => JSON.stringify(look))).size).toBe(peopleNames.length);
    expect(lookOf(5)).toEqual(lookOf(5));
    // The second Ana is someone else.
    expect(lookOf(peopleNames.length)).not.toEqual(lookOf(0));
  });

  it.each([[0, false, false], [1, true, false], [31, true, true], [34, false, true], [39, true, true]])(
    'fits the name at %i: a man %s, older %s', (index, man, old) => {
      // Ana, Rui, Ze Manel, Lurdes and Alvaro, and whoever shares their name later on.
      const looks = [0, 1, 2, 3, 4, 5].map((round) => lookOf(index + round * peopleNames.length));
      expect(looks.every((look) => look.old === old)).toBe(true);
      if (man) expect(looks.some(({ earrings, headwear }) => earrings || headwear === 'headscarf')).toBe(false);
      else expect(looks.some(({ beard }) => beard)).toBe(false);
    },
  );

  it('are a mixed crowd', () => {
    const count = (test: (look: (typeof everyone)[number]) => boolean) => everyone.filter(test).length;
    expect(new Set(everyone.map(({ skin }) => skin)).size).toBe(6);
    for (const kind of ['headscarf', 'flatCap', 'cap'] as const) expect(count(({ headwear }) => headwear === kind)).toBeGreaterThan(1);
    expect(count(({ beard }) => beard === 'moustache')).toBeGreaterThan(1);
    expect(count(({ glasses }) => glasses)).toBeGreaterThan(5);
  });
});

it('draws the four owners apart, each in three moods', () => {
  const drawings = (Object.keys(ownerNames) as OwnerId[]).flatMap((owner) =>
    (['calm', 'pleased', 'cross'] as const).map((mood) => drawingOf(<OwnerPortrait owner={owner} mood={mood} />)));
  expect(new Set(drawings).size).toBe(12);
  // The mood is in the eyebrows as well as the mouth.
  const lines = (mood: Mood) => [...render(<Portrait nameIndex={3} mood={mood} />).container.querySelectorAll('path')].map((path) => path.getAttribute('d'));
  const calm = new Set(lines('calm'));
  for (const mood of ['pleased', 'cross'] as const) expect(lines(mood).filter((line) => !calm.has(line))).toHaveLength(2);
});

describe('building pictures', () => {
  it.each(['S', 'M', 'L'] as const)('uses the pieces and colours of the map for size %s, all inside its box', (size) => {
    const { pieces, box } = pictureOf('building-9', size);
    expect(pieces.slice(1)).toEqual(buildingPieces('building-9', size, 'l'));
    for (const { x, y } of pieces) {
      expect(x).toBeGreaterThanOrEqual(box.left);
      expect(x).toBeLessThanOrEqual(box.right);
      expect(y).toBeGreaterThanOrEqual(box.top - 1);
      expect(y).toBeLessThanOrEqual(box.bottom);
    }
    expect(box.right - box.left).toBeGreaterThan(150);
  });
});
