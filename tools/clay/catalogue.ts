import { natureParts } from './parts/nature.ts';
import { propParts } from './parts/props.ts';
import { roofParts } from './parts/roofs.ts';
import { streetParts } from './parts/street.ts';
import { wallParts } from './parts/walls.ts';
import type { Part } from './studio.ts';

/** Every image in the atlas. */
export const catalogue = (): Part[] => [...wallParts(), ...roofParts(), ...streetParts(), ...natureParts(), ...propParts()];
