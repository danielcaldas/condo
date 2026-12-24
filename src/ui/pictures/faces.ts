/** What people look like. A face comes from the name index alone, so it stays the same once hired. */
import type { OwnerId } from '../../contracts/types.ts';
import { peopleNames } from '../../copy/names.ts';
import { pick, randomForText } from '../../town/view/hash.ts';

export type Mood = 'calm' | 'pleased' | 'grumpy' | 'cross';
export type Hair = 'crop' | 'parted' | 'curls' | 'bald' | 'long' | 'bob' | 'bun' | 'ponytail' | 'bigCurls';
export type Headwear = 'flatCap' | 'cap' | 'headscarf';

export interface Look {
  skin: string;
  hair: Hair;
  hairColour: string;
  /** Lines around the eyes and mouth. */
  old: boolean;
  headwear: Headwear | null;
  headwearColour: string;
  beard: 'moustache' | 'full' | null;
  glasses: boolean;
  earrings: boolean;
  clothes: string;
  outfit: 'plain' | 'collar' | 'tie' | 'cardigan' | 'blazer' | 'checked';
}

/** One letter for each name in `peopleNames`: a man or a woman, in capitals when older. */
const PEOPLE = 'fmfmfmfmfmfmfmfmfmfmfmFmfmFmFMFMFMFMfMFM';

const SKINS = ['#f6cfae', '#efbd97', '#dfa57a', '#c1835a', '#94603f', '#70462f'] as const;
/** Dark hair is the most common. */
const HAIRS = ['#3b2b28', '#3b2b28', '#5d3c2b', '#5d3c2b', '#8b5a37', '#8b5a37', '#c9954f', '#a94c2e'] as const;
const GREYS = ['#cfc8bf', '#efe8dc', '#9a918a'] as const;
const CLOTHES = ['#b9573a', '#4f77a3', '#3d8a85', '#76944a', '#d99e3a', '#8e6ba5', '#c97f6d'] as const;

const kindOf = (nameIndex: number): string => PEOPLE[nameIndex % peopleNames.length]!;
/** For the words that change with it. */
export const isWoman = (nameIndex: number): boolean => kindOf(nameIndex).toLowerCase() === 'f';

export function lookOf(nameIndex: number): Look {
  // The word before the index was chosen for a good mix among the 40 names. Changing it changes every face.
  const random = randomForText(`mug-${nameIndex}`);
  const old = kindOf(nameIndex) < 'a';
  const woman = isWoman(nameIndex);
  const clothes = pick(random, CLOTHES);
  const roll = random();
  const headwear = woman ? (roll < (old ? 0.5 : 0.12) ? 'headscarf' : null)
    : roll < 0.35 ? (old ? 'flatCap' : 'cap') : null;
  const beardRoll = random();
  return {
    skin: pick(random, SKINS),
    hair: pick(random, woman
      ? (old ? ['bun', 'bob', 'bigCurls'] as const : ['long', 'bob', 'bun', 'ponytail', 'bigCurls'] as const)
      : (old ? ['bald', 'parted', 'crop'] as const : ['crop', 'parted', 'curls'] as const)),
    hairColour: pick(random, old ? GREYS : HAIRS),
    old,
    headwear,
    headwearColour: pick(random, CLOTHES.filter((colour) => colour !== clothes)),
    beard: woman || beardRoll > 0.6 ? null : beardRoll < 0.33 ? 'moustache' : 'full',
    glasses: random() < (old ? 0.5 : 0.25),
    earrings: woman && random() < 0.6,
    clothes,
    outfit: pick(random, ['plain', 'collar', 'cardigan'] as const),
  };
}

export const OWNER_LOOKS: Record<OwnerId, Look> = {
  /** Wants to be heard: neat bun, pearls and her good cardigan. */
  amelia: {
    skin: '#f3c6a4', hair: 'bun', hairColour: '#e4ddd3', old: true, headwear: null, headwearColour: '', beard: null,
    glasses: false, earrings: true, clothes: '#9a72b0', outfit: 'cardigan',
  },
  /** Wants proof: glasses, a well kept moustache and a tie, even on Sundays. */
  fonseca: {
    skin: '#ecb78f', hair: 'bald', hairColour: '#8d847d', old: true, headwear: null, headwearColour: '', beard: 'moustache',
    glasses: true, earrings: false, clothes: '#4a6b91', outfit: 'tie',
  },
  /** Wants a plan: sharp bob, blazer, pencil ready behind the ear. */
  vasconcelos: {
    skin: '#b97a52', hair: 'bob', hairColour: '#35262a', old: false, headwear: null, headwearColour: '', beard: null,
    glasses: false, earrings: true, clothes: '#2f7f7b', outfit: 'blazer',
  },
  /** Trusts no contractor: flat cap, checked shirt, and a beard from before the last renovation. */
  cardoso: {
    skin: '#dea079', hair: 'crop', hairColour: '#b9b0a6', old: true, headwear: 'flatCap', headwearColour: '#7a6350', beard: 'full',
    glasses: false, earrings: false, clothes: '#b5503a', outfit: 'checked',
  },
};
