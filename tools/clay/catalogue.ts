import { effectParts } from './parts/effects.ts';
import { natureParts } from './parts/nature.ts';
import { peopleParts } from './parts/people.ts';
import { propParts } from './parts/props.ts';
import { roofParts } from './parts/roofs.ts';
import { streetParts } from './parts/street.ts';
import { troubleParts } from './parts/trouble.ts';
import { vehicleParts } from './parts/vehicles.ts';
import { wallParts } from './parts/walls.ts';
import { signShots } from './signs.ts';
import type { Part, Shot } from './studio.ts';

/** The images of the map by the atlas page they are in, one file each. */
export const PAGES: Record<string, () => Part[]> = {
  clay: () => [...wallParts(), ...roofParts(), ...streetParts(), ...natureParts(), ...propParts()],
  people: () => [...peopleParts(), ...vehicleParts(), ...effectParts()],
  trouble: troubleParts,
};

/** Images on a page that are not modelled: drawn, and ready as they are. */
export const DRAWN: Record<string, () => Promise<Shot[]>> = { trouble: signShots };
