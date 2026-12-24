// Roofs: puffy hipped tiles for the old houses, flat terraces for the modern blocks.
import * as THREE from 'three';
import { FLOOR_HEIGHT, KINDS, type Kind } from '../../../src/town/view/shape.ts';
import { ball, block, clay, post, rope, sheet, smoothMin, type Clay } from '../geo.ts';
import type { Part } from '../studio.ts';
import { body, WHITE } from './walls.ts';

const FH = FLOOR_HEIGHT;

/** Hipped roof with rounded ridges and rows of barrel tiles, standing on y = 0. */
export function hipped(w: number, d: number, rise: number, paint = WHITE, gable = false): Clay[] {
  const height = (x: number, z: number): number => {
    const gaps = [w / 2 - x, w / 2 + x, d / 2 - z, d / 2 + z];
    const ends = Math.min(gaps[0]!, gaps[1]!);
    const nearest = Math.max(0, (gable ? smoothMin(gaps.slice(2), 0.022) + 0.015 : smoothMin(gaps, 0.022) + 0.028));
    const slope = (rise * nearest) / (Math.min(w, d) / 2);
    const side = !gable && ends < Math.min(gaps[2]!, gaps[3]!);
    const barrel = Math.abs(Math.sin((Math.PI * (side ? z : x)) / 0.078));
    const row = ((nearest / 0.1) % 1) * 0.012;
    const edge = Math.min(1, (gable ? Math.min(nearest, ends) : nearest) / 0.05);
    return 0.035 * Math.sqrt(1 - (1 - edge) ** 2) + slope + (0.021 * barrel - row) * Math.min(1, nearest / 0.03);
  };
  return [
    clay(sheet(w, d, height, 150), paint, [0, 0.02, 0], { gloss: 0.6, dents: 0.05, pigment: 0.24 }),
    clay(block(w, 0.06, d, 0.028), paint, [0, -0.03, 0], { gloss: 0.6 }),
    ...(gable ? [] : [clay(ball(0.034, [1, 0.8, 1]), paint, [0, rise + 0.035, 0], { gloss: 0.6 })]),
  ];
}

export function chimney(x: number, z: number, foot: number, h = 0.17): Clay[] {
  return [
    clay(block(0.085, h, 0.07, 0.016), '#f2e8d6', [x, foot, z]),
    clay(block(0.11, 0.028, 0.095, 0.012), '#c8714d', [x, foot + h, z]),
    ...[-0.022, 0.022].map((dx) => clay(post(0.016, 0.04), '#b9603f', [x + dx, foot + h + 0.025, z])),
  ];
}

const cornice = (kind: Kind): Clay => {
  const w = KINDS[kind].width + 0.05;
  return clay(block(w, 0.045, w, 0.018), '#f0e6d2', [0, -0.03, 0]);
};

/** Greyer than the walls: roofs face the sun, and white would burn out and lose its relief. */
const ROOF_CLAY = '#cbc7bf';
const ROOF_RISE = { S: 0.28, M: 0.26 } as const;
export const tiledRoof = (kind: 'S' | 'M'): Clay[] => {
  const w = KINDS[kind].width + 0.13;
  return hipped(w, w, ROOF_RISE[kind], ROOF_CLAY).map((piece) => piece.translate(0, 0.02, 0));
};

/** The lift's machine room, sticking out of the roof. */
const liftHouse = (): Clay[] => [
  clay(block(0.2, 0.2, 0.2, 0.03), '#f0e6d2', [-0.1, 0.1, -0.1]),
  clay(block(0.235, 0.035, 0.235, 0.015), '#c8714d', [-0.1, 0.3, -0.1]),
  clay(block(0.06, 0.09, 0.02, 0.008), '#5c7f86', [-0.1, 0.17, 0.002]),
  clay(rope([[-0.15, 0.32, -0.12], [-0.15, 0.48, -0.12]], 0.005), '#55565c'),
  ...[0.4, 0.44].map((y) => clay(block(0.1 - (y - 0.4), 0.008, 0.008, 0.003), '#55565c', [-0.15, y, -0.12])),
];

function terrace(): { rim: Clay[]; things: Clay[] } {
  const w = KINDS.L.width + 0.04;
  const bar = (x: number, z: number, a: number, b: number): Clay => clay(block(a, 0.1, b, 0.022), WHITE, [x, -0.03, z]);
  const e = w / 2 - 0.025;
  const panel = (z: number): Clay[] => {
    const g = block(0.24, 0.014, 0.13, 0.006).rotateX(0.45);
    return [clay(g, '#36507a', [0.12, 0.09, z], { gloss: 1, dents: 0.01 }), clay(block(0.2, 0.06, 0.03, 0.008), '#c9c4b8', [0.12, 0.02, z - 0.03])];
  };
  return {
    rim: [bar(0, e, w, 0.05), bar(e, 0, 0.05, w), bar(0, -e, w, 0.05), bar(-e, 0, 0.05, w)],
    things: [
      clay(block(w - 0.06, 0.03, w - 0.06, 0.008), '#c98d68', [0, -0.01, 0]),
      clay(block(0.27, 0.23, 0.25, 0.04), '#f0e6d2', [-0.16, 0.01, -0.17]),
      clay(block(0.31, 0.035, 0.29, 0.015), '#dccfb4', [-0.16, 0.235, -0.17]),
      clay(block(0.07, 0.13, 0.02, 0.008), '#5c7f86', [-0.16, 0.02, -0.042]),
      clay(post(0.065, 0.13), '#e9e6dd', [0.18, 0.03, -0.22]),
      clay(ball(0.066, [1, 0.35, 1], 0), '#e9e6dd', [0.18, 0.16, -0.22]),
      ...panel(0.04), ...panel(0.22),
      clay(post(0.055, 0.07), '#c06a48', [-0.24, 0.02, 0.2]),
      clay(ball(0.085, [1, 1, 1], 0.1, 2), '#5f8f4e', [-0.24, 0.14, 0.2]),
      clay(post(0.045, 0.06), '#c06a48', [-0.09, 0.02, 0.25]),
      clay(ball(0.06, [1, 0.9, 1], 0.1, 5), '#7ba657', [-0.09, 0.11, 0.25]),
      clay(rope([[-0.22, 0.26, -0.22], [-0.22, 0.52, -0.22]], 0.006), '#55565c'),
      ...[0.42, 0.47].map((y) => clay(block(0.13, 0.008, 0.008, 0.003), '#55565c', [-0.22, y, -0.22])),
    ],
  };
}

/** A whole plain building, for the shadow it throws. */
export function massing(kind: Kind, floors: number): Clay[] {
  const top = floors * FH;
  const roof = kind === 'L' ? [...terrace().rim, ...terrace().things] : tiledRoof(kind);
  return [body(kind, floors), ...roof.map((piece) => piece.clone().translate(0, top, 0))];
}

export function roofParts(): Part[] {
  const under = (kind: Kind): Clay[] => [body(kind, 1, -1)];
  const old = (['S', 'M'] as const).flatMap((kind): Part[] => {
    const roof = tiledRoof(kind);
    const extras = kind === 'S' ? chimney(0.14, -0.08, 0.17) : [...liftHouse().map((piece) => piece.translate(0, 0.1, 0)), ...chimney(0.19, -0.12, 0.14)];
    return [
      { name: `${kind}-cornice`, draw: [cornice(kind)], behind: under(kind), cast: roof },
      { name: `${kind}-roof`, draw: roof, behind: under(kind), cast: [cornice(kind)] },
      { name: `${kind}-roof-extras`, draw: extras, behind: roof, shadeOn: roof },
      { name: `${kind}-eaves`, shadeOn: [body(kind, 1, -1)], by: [...roof, cornice(kind)], cast: [body(kind, 1, -2)] },
    ];
  });
  const { rim, things } = terrace();
  return [
    ...old,
    { name: 'L-roof', draw: rim, behind: [...under('L'), ...things] },
    { name: 'L-roof-extras', draw: things, behind: [...rim, ...under('L')] },
    { name: 'L-eaves', shadeOn: under('L'), by: rim, cast: [body('L', 1, -2)] },
    ...(['S', 'M', 'L'] as const).flatMap((kind) => KINDS[kind].floors.map((floors): Part => ({
      name: `${kind}-shadow-${floors}`, shadeOn: [ground(9)], flat: true, by: massing(kind, floors), scale: 0.25,
    }))),
  ];
}

export const ground = (size: number): Clay => clay(new THREE.PlaneGeometry(size, size, 1, 1).rotateX(-Math.PI / 2), '#ffffff');
