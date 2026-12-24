// What goes wrong at a building, and the people it happens to. Moving things come in two or three
// poses, shown in turn as in a film of clay figures: `-1`, `-2`, `-3` at the end of the name.
import * as THREE from 'three';
import { bays, FLOOR_HEIGHT, KINDS, type Kind } from '../../../src/town/view/shape.ts';
import { ball as lump, block, clay, opening, plate, post, rope, toRight, turned, type Clay, type Paint, type Vec } from '../geo.ts';
import type { Part } from '../studio.ts';
import { balcony, veranda } from './walls.ts';

const FH = FLOOR_HEIGHT;
const SHINY = { gloss: 1, dents: 0.02 };
const WET = { gloss: 1, dents: 0.04, pigment: 0.1 };
const WATER = '#5fb4d6';
const FOAM = '#d9f0f4';
const INK = '#33262a';
const STEEL = '#93a1a8';

/** Small balls get few faces: there are hundreds here, and nobody can count them. */
const ball = (radius: number, scale: Vec = [1, 1, 1], lumps = 0.05, seed = 0): THREE.BufferGeometry =>
  (radius < 0.04 ? new THREE.SphereGeometry(radius, 14, 10).scale(...scale) : lump(radius, scale, lumps, seed));

const move = (pieces: Clay[], [x, y, z]: Vec, angle = 0, lean = 0): Clay[] =>
  pieces.map((piece) => piece.clone().rotateZ(lean).rotateY(angle).translate(x, y, z));
/** Turns what faces z towards the player, who looks from between both walls. */
const TO_PLAYER = Math.PI / 4;

/** A part for a wall, once for each side. `make` works on the left wall, which is at z = 0. */
function onWall(name: string, make: (face: 'l' | 'r') => { draw: Clay[]; behind?: Clay[] }): Part[] {
  const wall = clay(block(0.5, 1.1, 0.05, 0.001, 1), '#fff', [0, -0.4, -0.025]);
  return (['l', 'r'] as const).map((face) => {
    const side = (list: Clay[]): Clay[] => (face === 'l' ? list : list.map(toRight));
    const { draw, behind = [] } = make(face);
    return { name: `${name}-${face}`, draw: side(draw), behind: side([wall, ...behind]), shadeOn: side([wall]) };
  });
}
/** The same on both walls in each pose, named `name-l-1` and so on, or just `name-l` when there is one. */
const posed = (name: string, poses: readonly (1 | 2 | 3)[], make: (pose: 1 | 2 | 3, face: 'l' | 'r') => Clay[], behind: Clay[] = []): Part[] =>
  poses.flatMap((pose) => onWall(name, (face) => ({ draw: make(pose, face), behind }))
    .map((part) => ({ ...part, name: poses.length > 1 ? `${part.name}-${pose}` : part.name })));
const free = (name: string, draw: Clay[], shadow = true): Part[] => {
  const floor = clay(block(0.8, 0.02, 0.8, 0.001, 1), '#fff', [0, -0.02, 0]);
  return [{ name, draw, behind: [floor], ...(shadow && { shadeOn: [floor], flat: true }) }];
};

// People

interface Outfit { skin: string; hair: string; top: string; legs: string; style: 'bun' | 'cap' | 'curls' | 'bald' }
const OUTFITS: readonly Outfit[] = [
  { skin: '#e8b48f', hair: '#c9c3bd', top: '#c9617a', legs: '#6b4a55', style: 'bun' },
  { skin: '#d99e78', hair: '#5b4636', top: '#5b83ad', legs: '#5a5148', style: 'cap' },
  { skin: '#a8704e', hair: '#2e2220', top: '#e3a93c', legs: '#4c627a', style: 'curls' },
  { skin: '#efbfa0', hair: '#8a5a3c', top: '#7fa04a', legs: '#7a5138', style: 'bald' },
];
export type Mood = 'cross' | 'shout' | 'rage';

const limb = (from: Vec, bend: Vec, to: Vec, colour: string, hand: string, r = 0.017): Clay[] => [
  clay(rope([from, bend, to], r), colour), clay(ball(r * 1.45, [1, 1, 1], 0), hand, to),
];

/** Waist up, facing z, its waist at y = 0. All heads and few details: on the map they are 20 pixels high. */
function person({ skin, hair, top, style }: Outfit, mood: Mood, pose: 1 | 2): Clay[] {
  const red = { cross: 0, shout: 0.28, rage: 0.7 }[mood];
  const face = `#${new THREE.Color(skin).lerp(new THREE.Color('#d8352a'), red).getHexString()}`;
  const up = pose === 1;
  const y = 0.155 + (mood === 'rage' && up ? 0.012 : 0);
  const eye = (x: number): Clay[] => [
    clay(ball(0.0155, [1, 1.15, 0.6], 0), '#fffaf0', [x, y + 0.012, 0.058], SHINY),
    clay(ball(0.0085, [1, 1, 0.6], 0), INK, [x * 0.85, y + 0.01, 0.068], SHINY),
    // Brows that meet low over the nose.
    clay(block(0.034, 0.011, 0.012, 0.005).rotateZ(Math.sign(x) * (mood === 'cross' ? 0.4 : 0.65)), hair === '#c9c3bd' ? '#8f8781' : INK, [x * 1.08, y + 0.027, 0.066]),
  ];
  const mouth = mood === 'cross'
    ? [clay(rope([[-0.018, y - 0.036, 0.057], [0, y - 0.027, 0.063], [0.018, y - 0.036, 0.057]], 0.005), INK)]
    : [
      clay(ball(0.022, [1, up ? 1.05 : 0.6, 0.5], 0), '#5a1f22', [0, y - 0.03, 0.056], SHINY),
      clay(block(0.026, 0.008, 0.01, 0.003), '#fffaf0', [0, y - 0.022 + (up ? 0.005 : 0), 0.064]),
    ];
  const hairdo = {
    bun: [clay(ball(0.071, [1.03, 0.85, 1], 0.05), hair, [0, y + 0.026, -0.013]), clay(ball(0.032), hair, [0, y + 0.086, -0.012])],
    cap: [
      clay(ball(0.07, [1.05, 0.62, 1.05], 0), '#6f7a4d', [0, y + 0.038, -0.004]), clay(ball(0.045, [1.1, 0.2, 0.8], 0), '#5f6a42', [0, y + 0.036, 0.056]),
      ...[-0.014, 0.014].map((x) => clay(ball(0.016, [1.25, 0.6, 0.6], 0), hair, [x, y - 0.011, 0.065])),
    ],
    curls: Array.from({ length: 11 }, (_, i) => {
      const a = (i / 11) * Math.PI * 2;
      return clay(ball(0.031, [1, 1, 1], 0.1, i), hair, [0.052 * Math.cos(a), y + 0.047 + 0.012 * (i % 2), -0.012 + 0.04 * Math.sin(a)]);
    }),
    bald: [-1, 1].map((x) => clay(ball(0.03, [0.7, 1, 1.2], 0.08), hair, [x * 0.058, y + 0.002, -0.018])),
  }[style];
  const [l, r]: [Vec, Vec] = [[-0.05, 0.075, 0], [0.05, 0.075, 0]];
  const arms = (): Clay[] => {
    if (mood === 'cross') {
      return [...limb(l, [-0.05, 0.03, 0.045], [0.03, 0.045, 0.062], top, face), ...limb(r, [0.05, 0.025, 0.05], [-0.028, 0.06, 0.066], top, face)];
    }
    if (mood === 'shout') {
      return [
        ...limb(l, [-0.07, 0.03, 0.02], [-0.045, 0.01, 0.05], top, face),
        ...(up ? limb(r, [0.1, 0.11, 0.015], [0.098, 0.2, 0.03], top, face) : limb(r, [0.105, 0.09, 0.03], [0.125, 0.145, 0.065], top, face)),
      ];
    }
    // A pan and a wooden spoon, as at any proper Portuguese protest.
    const pan: Vec = [-0.112, up ? 0.2 : 0.175, 0.035];
    const spoon: Vec = up ? [0.105, 0.225, 0.03] : [0.02, 0.268, 0.045];
    return [
      ...limb(l, [-0.1, 0.09, 0.02], [pan[0] + 0.012, pan[1] - 0.045, pan[2]], top, face),
      clay(post(0.048, 0.028).rotateX(Math.PI / 2 - 0.2), '#b8c2c6', pan, SHINY),
      clay(post(0.037, 0.006).rotateX(Math.PI / 2 - 0.2), '#77838a', [pan[0], pan[1] - 0.004, pan[2] + 0.027], SHINY),
      ...limb(r, [0.1, 0.12, 0.02], spoon, top, face),
      clay(rope([spoon, [spoon[0] - 0.035, spoon[1] + 0.014, spoon[2]], [spoon[0] - 0.075, spoon[1] + 0.01, spoon[2]]], 0.008), '#c08a54'),
      clay(ball(0.02, [1, 0.8, 0.6], 0), '#c08a54', [spoon[0] - 0.083, spoon[1] + 0.008, spoon[2]]),
    ];
  };
  return [
    clay(turned([[0, -0.03], [0.052, -0.03], [0.058, 0.03], [0.045, 0.085], [0.015, 0.1], [0, 0.1]], 20), top),
    clay(ball(0.068, [1, 0.98, 0.95], 0), face, [0, y, 0]),
    clay(ball(0.015, [1, 0.9, 1], 0), face, [0, y - 0.004, 0.068]),
    ...[-1, 1].map((x) => clay(ball(0.017, [0.6, 1, 0.8], 0), face, [x * 0.068, y - 0.002, 0])),
    ...eye(-0.025), ...eye(0.025), ...mouth, ...hairdo, ...arms(),
  ];
}

function standing(outfit: Outfit, mood: Mood, pose: 1 | 2): Clay[] {
  return [
    ...[-0.026, 0.026].flatMap((x) => [
      clay(post(0.024, 0.085), outfit.legs, [x, 0.008, 0]), clay(ball(0.028, [1, 0.6, 1.4], 0), '#4a332c', [x, 0.014, 0.012]),
    ]),
    ...move(person(outfit, mood, pose), [0, 0.11 + (mood !== 'cross' && pose === 1 ? 0.012 : 0), 0]),
  ];
}

const POSES: Record<Mood, readonly (1 | 2)[]> = { cross: [1], shout: [1, 2], rage: [1, 2] };
/** Where a neighbour can appear, and the railing that hides the legs. */
const STANDS = {
  balcony: { z: 0.046, y: 0.075, front: balcony },
  veranda: { z: 0.05, y: 0.055, front: veranda },
  window: { z: 0.035, y: 0.1, front: (): Clay[] => [clay(block(0.2, 0.1, 0.05, 0.01), '#fff', [0, 0, 0.012])] },
} as const;

function neighbours(): Part[] {
  return (Object.keys(STANDS) as (keyof typeof STANDS)[]).flatMap((stand) => {
    const { z, y, front } = STANDS[stand];
    return OUTFITS.slice(0, 3).flatMap((outfit, i) => (Object.keys(POSES) as Mood[]).flatMap((mood) => posed(
      `${stand}-${mood}-${i + 1}`, POSES[mood],
      (pose, face) => move(person(outfit, mood, pose as 1 | 2), [0, y, z], (face === 'l' ? 0.8 : -0.8) * TO_PLAYER), front(),
    )));
  });
}

const crowd = (): Part[] => OUTFITS.flatMap((outfit, i) => ([1, 2] as const).flatMap((pose) =>
  free(`crowd-${i + 1}-${pose}`, move(standing(outfit, i % 2 ? 'shout' : 'rage', pose), [0, 0, 0], TO_PLAYER))));

/** A bed sheet with a furious face painted on it. */
const banner = (pose: 1 | 2): Clay[] => {
  const [w, h] = [0.3, 0.2];
  const wave = (x: number, y: number): number => 0.02 + 0.014 * Math.sin(x * 24 + (pose - 1) * 1.6) * (1 - y / h) + 0.01;
  const cloth = block(w, h, 0.01, 0.005, 0.016);
  const p = cloth.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) p.setZ(i, p.getZ(i) + wave(p.getX(i), p.getY(i)));
  cloth.computeVertexNormals();
  const paint = (points: [number, number][], r: number): Clay => clay(rope(points.map(([x, y]) => [x, y, wave(x, y) + 0.005]), r), '#c02f2a');
  return [
    clay(cloth, '#f6efe0'),
    ...[-1, 1].map((x) => clay(ball(0.014), '#d9c39a', [x * 0.14, h, 0.03])),
    paint([[-0.085, 0.155], [-0.05, 0.145], [-0.022, 0.12]], 0.0095), paint([[0.085, 0.155], [0.05, 0.145], [0.022, 0.12]], 0.0095),
    paint([[-0.055, 0.115], [-0.05, 0.108], [-0.048, 0.1]], 0.012), paint([[0.055, 0.115], [0.05, 0.108], [0.048, 0.1]], 0.012),
    paint([[-0.06, 0.035], [-0.035, 0.062], [0, 0.072], [0.035, 0.062], [0.06, 0.035]], 0.0105),
  ];
};

// Fire

const FIRE: Paint = (_x, y) => new THREE.Color('#ffd75a').lerp(new THREE.Color('#e8501f'), THREE.MathUtils.clamp(y * 5.5 - 0.1, 0, 1));
const tongue = (x: number, z: number, h: number, r: number, sway: number): Clay => {
  const g = turned([[0, 0], [r * 0.8, h * 0.04], [r, h * 0.24], [r * 0.62, h * 0.55], [r * 0.25, h * 0.82], [0, h]], 14);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) p.setX(i, p.getX(i) + sway * (p.getY(i) / h) ** 2 * h);
  g.computeVertexNormals();
  return clay(g, FIRE, [x, 0, z], { gloss: 0.9, dents: 0.02, pigment: 0.08 });
};
const flames = (pose: number, size: number, z: number): Clay[] => [[-0.05, 0.6], [0, 1], [0.052, 0.7], [0.022, 0.5], [-0.028, 0.45]].map(([x, tall], i) =>
  tongue(x! * size, z + (i > 2 ? 0.026 * size : 0), size * 0.24 * tall! * (0.8 + 0.3 * Math.abs(Math.sin(pose * 2.1 + i * 1.7))), size * 0.034, 0.3 * Math.sin(pose * 2.1 + i * 2)));

const puff = (seed: number): Clay[] => [[0, 0, 0, 0.1], [-0.07, 0.03, 0.02, 0.07], [0.075, 0.02, 0.03, 0.075], [0.015, 0.075, 0.02, 0.075], [-0.02, -0.045, 0.05, 0.065]]
  .map(([x, y, z, r], i) => clay(ball(r! * (1 + 0.12 * Math.sin(seed * 3 + i * 2)), [1, 0.92, 1], 0.06, seed + i), '#f0ece4', [x!, y!, z!], { gloss: 0.15, dents: 0.05 }));

// Water

/** A pipe on the first floor has had enough. It falls all the way to the pavement. */
const leak = (pose: number): Clay[] => {
  const top = 0.13;
  const drop = FH + top;
  const stream = (x: number, r: number, reach: number, phase: number): Clay => clay(rope(Array.from({ length: 9 }, (_, i) => {
    const s = i / 8;
    return [x + 0.009 * Math.sin(s * 11 + pose * 2.1 + phase) * s, top - drop * s ** 1.6, 0.045 + reach * Math.sqrt(s)] as const;
  }), r), WATER, [0, 0, 0], WET);
  return [
    clay(rope([[-0.15, top + 0.012, 0.026], [0, top + 0.012, 0.03], [0.15, top + 0.012, 0.026]], 0.022), STEEL, [0, 0, 0], SHINY),
    ...[-0.13, 0.13, -0.035, 0.035].map((x) => clay(post(0.029, 0.022).rotateZ(Math.PI / 2), '#a8683f', [x, top + 0.012, 0.028])),
    stream(0, 0.02, 0.05, 0), stream(-0.022, 0.011, 0.065, 2), stream(0.024, 0.011, 0.045, 4),
    ...Array.from({ length: 7 }, (_, i) => {
      const s = ((i * 0.37 + pose / 3) % 1);
      return clay(ball(0.011, [1, 1.4, 1], 0), FOAM, [(i % 2 ? 1 : -1) * (0.03 + 0.03 * s), top - drop * s, 0.06 + 0.05 * s], WET);
    }),
    ...Array.from({ length: 6 }, (_, i) => clay(ball(0.02 + 0.006 * Math.sin(pose * 2 + i), [1, 0.7, 1], 0.1, i + pose), FOAM, [0.036 * Math.cos(i), top - drop + 0.012, 0.09 + 0.03 * Math.sin(i)], WET)),
  ];
};

const puddle = (seed: number): Clay[] => [
  clay(ball(0.2, [1, 0.05, 0.75], 0.16, seed), '#6fb6cf', [0, 0.002, 0], WET), clay(ball(0.1, [1.1, 0.06, 0.8], 0.14, seed + 2), '#6fb6cf', [0.15, 0.002, 0.07], WET),
  clay(ball(0.11, [1, 0.066, 0.6], 0.16, seed + 1), '#b5e0ea', [-0.035, 0.004, 0.005], WET),
];

/** The pump's water, going the wrong way. */
const geyser = (pose: number): Clay[] => {
  const high = 0.56 + 0.05 * Math.sin(pose * 2.1);
  return [
    clay(post(0.06, 0.05), STEEL, [0, 0, 0], SHINY), clay(post(0.072, 0.02), '#a8683f', [0, 0.035, 0]),
    clay(turned([[0, 0.05], [0.036, 0.05], [0.028, high * 0.5], [0.045, high * 0.9], [0.03, high], [0, high + 0.012]], 18), WATER, [0, 0, 0], WET),
    ...Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2 + pose * 0.23;
      const out = 0.16 + 0.03 * Math.sin(pose * 2 + i * 1.9);
      const at = (r: number, y: number): Vec => [r * Math.cos(a), y, r * Math.sin(a)];
      return clay(rope([at(0.012, high - 0.05), at(out * 0.45, high + 0.045), at(out * 0.85, high - 0.03), at(out, high - 0.17)], 0.0165), i % 2 ? WATER : '#8fcde2', [0, 0, 0], WET);
    }),
    ...Array.from({ length: 12 }, (_, i) => {
      const a = i * 2.4 + pose;
      const s = (i * 0.29 + pose / 3) % 1;
      return clay(ball(0.014, [1, 1.3, 1], 0), FOAM, [0.2 * Math.cos(a) * (0.8 + 0.3 * s), (high - 0.12) * (1 - s) + 0.02, 0.2 * Math.sin(a) * (0.8 + 0.3 * s)], WET);
    }),
    ...Array.from({ length: 7 }, (_, i) => clay(ball(0.035, [1, 0.6, 1], 0.1, i + pose), FOAM, [0.09 * Math.cos(i * 0.9), 0.02, 0.09 * Math.sin(i * 0.9)], WET)),
  ];
};

const bucket = (hue: string): Clay[] => [
  clay(turned([[0, 0], [0.034, 0], [0.046, 0.066], [0.05, 0.072], [0.043, 0.072], [0.036, 0.02], [0, 0.015]], 20), hue, [0, 0, 0], SHINY),
  clay(rope([[-0.045, 0.068, 0], [-0.03, 0.105, 0.012], [0.03, 0.105, 0.012], [0.045, 0.068, 0]], 0.0045), INK),
];
const flagon = (): Clay[] => [clay(turned([[0, 0], [0.036, 0], [0.04, 0.02], [0.04, 0.09], [0.018, 0.115], [0.016, 0.13], [0, 0.13]], 18), '#a9dbe8', [0, 0, 0], SHINY), clay(post(0.018, 0.016), '#3f6f9f', [0, 0.126, 0])];

/** Not a drop: someone shakes an empty bucket over a queue of flagons. */
const thirsty = (pose: 1 | 2): Clay[] => {
  const outfit = OUTFITS[1]!;
  const tilt = pose === 1 ? 2.75 : 2.35;
  return [
    ...move(standing(outfit, 'cross', 1), [-0.02, 0, -0.02], TO_PLAYER),
    ...move(bucket('#d9574a'), [0.045, 0.43, 0.045], TO_PLAYER, tilt),
    ...move(bucket('#e3a93c'), [0.17, 0, 0.02]), ...move(flagon(), [0.09, 0, 0.14]), ...move(flagon(), [-0.02, 0, 0.17]), ...move(bucket('#5b83ad'), [-0.13, 0, 0.13]),
  ];
};

// Lifts

const cabin = (w: number, h: number, d: number): Clay[] => [
  clay(block(w, h, 0.02, 0.008), '#7d6a58', [0, 0, -d / 2]), clay(block(w, 0.022, d, 0.008), STEEL), clay(block(w, 0.026, d, 0.01), STEEL, [0, h - 0.02, 0]),
  ...[-1, 1].flatMap((x) => [clay(block(0.018, h, d, 0.007), STEEL, [(x * w) / 2, 0, 0], SHINY)]),
];

const SHAFT = { w: 0.23, h: FH * 1.75 };
const shaft = (): Clay[] => {
  const { w, h } = SHAFT;
  return [
    clay(block(w, h, 0.012, 0.004), '#4a4f58', [0, 0, 0.004]),
    ...[-1, 1].map((x) => clay(block(0.022, h, 0.1, 0.008), '#c9553a', [(x * w) / 2, 0, 0.05])),
    clay(block(w + 0.04, 0.03, 0.12, 0.012), '#c9553a', [0, h, 0.055]), clay(block(w + 0.04, 0.03, 0.12, 0.012), '#c9553a', [0, -0.03, 0.055]),
  ];
};
/** What the cabin left behind. */
const snapped = (): Clay[] => [
  ...shaft(),
  ...[-0.03, 0.03].map((x, i) => clay(rope([[x, SHAFT.h, 0.05], [x * 1.3, SHAFT.h - 0.12 - i * 0.05, 0.055], [x * 1.3 + 0.03, SHAFT.h - 0.17 - i * 0.05, 0.06], [x + 0.045, SHAFT.h - 0.14 - i * 0.05, 0.06]], 0.0075), '#d9d3c4')),
  ...[0.09, 0.2, 0.31].map((y, i) => clay(block(0.05, 0.012, 0.012, 0.004).rotateZ(i - 1), '#ffd75a', [0.05 * (i - 1), y, 0.02], SHINY)),
];

/** A glass lift on the outside wall, halted between two floors with somebody in it. */
const liftStuck = (pose: 1 | 2, face: 'l' | 'r'): Clay[] => {
  const { w, h } = SHAFT;
  const car = 0.15 + (pose === 1 ? 0 : 0.006);
  return [
    ...shaft(),
    ...[-0.03, 0.03].map((x) => clay(post(0.005, h - car - 0.25), INK, [x, car + 0.25, 0.05])),
    ...move(cabin(w - 0.045, 0.27, 0.075), [0, car, 0.05]),
    ...move(person(OUTFITS[2]!, 'shout', pose), [-0.012, car + 0.035, 0.052], face === 'l' ? 0.55 : -0.55),
  ];
};

/** The same lift, having arrived at the ground floor without stopping at the others. */
const liftCrash = (pose: 1 | 2): Clay[] => {
  const star = (i: number): Clay => {
    const a = (i / 5) * Math.PI * 2 + pose * 0.6;
    const s = new THREE.Shape(Array.from({ length: 10 }, (_, k) => {
      const [r, t] = [k % 2 ? 0.012 : 0.028, (k * Math.PI) / 5];
      return new THREE.Vector2(r * Math.sin(t), r * Math.cos(t));
    }));
    return clay(plate(s, 0.012, 0.004).rotateY(TO_PLAYER), '#f3c13f', [0.12 * Math.cos(a) + 0.02, 0.42 + 0.015 * Math.sin(a * 2), 0.12 * Math.sin(a) + 0.02], SHINY);
  };
  return [
    ...move([...cabin(0.23, 0.3, 0.13), ...move(person(OUTFITS[3]!, 'cross', 1), [0, 0.05, 0.02], 0)], [0, -0.012, 0], TO_PLAYER, 0.17),
    clay(rope([[0.02, 0.28, 0], [0.07, 0.36, 0.02], [0.14, 0.33, 0.05], [0.17, 0.38, 0.06]], 0.0085), INK),
    ...Array.from({ length: 9 }, (_, i) => clay(ball(0.03 + 0.012 * (i % 3), [1, 0.7, 1], 0.16, i), '#cbb79a', [0.21 * Math.cos(i * 0.72), 0.012, 0.21 * Math.sin(i * 0.72)])),
    ...Array.from({ length: 5 }, (_, i) => star(i)),
  ];
};

// Doors, lamps, glass and bells

const siren = (pose: 1 | 2): Clay[] => {
  const lean = pose === 1 ? 0.13 : -0.13;
  const lit = pose === 1;
  return [
    ...move([
      clay(block(0.12, 0.05, 0.06, 0.014), '#f1e8d6', [0, -0.025, 0.034]),
      clay(ball(0.052, [1, 1.05, 0.9], 0), lit ? '#ff4a35' : '#a62f2a', [0, 0.05, 0.04], SHINY), clay(post(0.055, 0.016), INK, [0, 0.022, 0.04]),
    ], [0, 0, 0], 0, lean),
    ...[-1, 1].flatMap((x) => [0.085, ...(lit ? [0.125] : [])].map((r) => clay(rope([-0.5, 0, 0.5].map((a) => [x * r * Math.cos(a), 0.05 + r * Math.sin(a) * 1.1, 0.045] as const), 0.0095), '#ffb03a', [0, 0, 0], SHINY))),
  ];
};

/** Nobody can see a thing on the stairs. Somebody is there all the same. */
const darkDoor = (kind: Kind, pose: 1 | 2): Clay[] => {
  const [w, arch] = kind === 'L' ? [0.17, 0.015] : [0.135, 0.07];
  const eyes = pose === 1 ? [-0.022, 0.022].flatMap((x) => [
    clay(ball(0.0165, [1, 1.1, 0.4], 0), '#fff8e0', [x, 0.165, 0.014], SHINY), clay(ball(0.0085, [1, 1, 0.4], 0), INK, [x + 0.004, 0.163, 0.02], SHINY),
  ]) : [-0.022, 0.022].map((x) => clay(block(0.026, 0.005, 0.006, 0.002), '#8d8478', [x, 0.163, 0.014]));
  // The lamp hangs by its wire.
  const lamp = (w / 2) + 0.05;
  return [
    clay(plate(opening(w, 0.225, arch, 0.004), 0.012, 0.003), '#1d1a26', [0, 0.03, 0.002], { gloss: 0.2, dents: 0.01, pigment: 0 }), ...eyes,
    clay(rope([[lamp, 0.262, 0.03], [lamp + 0.012, 0.225, 0.035], [lamp - 0.006 + pose * 0.008, 0.19, 0.035]], 0.0045), INK),
    clay(ball(0.03, [1, 1.1, 1], 0), '#77737c', [lamp - 0.006 + pose * 0.008, 0.162, 0.036], SHINY),
    ...(pose === 2 ? [-0.6, 0.5, 1.6].map((a) => clay(block(0.034, 0.008, 0.008, 0.003).rotateZ(a), '#ffd75a', [lamp + 0.01 + 0.052 * Math.cos(a), 0.162 + 0.052 * Math.sin(a), 0.045], SHINY)) : []),
  ];
};

/** Feet against the wall, both hands on a rope tied to the handle. */
const doorPull = (pose: 1 | 2): Clay[] => {
  const back = pose === 1 ? 0.5 : 0.36;
  const outfit = OUTFITS[2]!;
  const grip: Vec = [0.015, 0.155, 0.155 + (pose === 1 ? 0.03 : 0)];
  const bodyAt: Vec = [0.055, 0.085, 0.17];
  const lean = (list: Clay[]): Clay[] => list.map((piece) => piece.clone().rotateY(0.9).rotateX(back).translate(...bodyAt));
  return [
    clay(ball(0.017), '#d9a441', [0.012, 0.13, 0.018], SHINY),
    clay(rope([[0.012, 0.13, 0.02], [0.014, 0.145, 0.09], grip], 0.0085), '#d8bd8b'),
    ...[-0.02, 0.02].flatMap((x) => [clay(rope([[0.055 + x, 0.08, 0.17], [0.045 + x, 0.045, 0.12], [0.04 + x, 0.02, 0.06]], 0.021), outfit.legs), clay(ball(0.026, [1, 1.2, 0.7], 0), '#4a332c', [0.04 + x, 0.03, 0.045])]),
    ...lean(person(outfit, 'shout', 2).slice(0, -4)),
    ...[-0.03, 0.045].flatMap((x) => limb([0.055 + x, 0.155, 0.185], [0.03 + x, 0.135, 0.17], grip, outfit.top, outfit.skin, 0.015)),
    // Sweat.
    ...[[-0.06, 0.34], [-0.03, 0.375], [0.13, 0.36]].map(([x, y]) => clay(ball(0.011, [0.8, 1.4, 0.8], 0), WATER, [x! + pose * 0.008, y! - 0.02, 0.27], WET)),
  ];
};

const PANES = { S: { w: 0.105, h: 0.165, foot: 0.09 }, M: { w: 0.09, h: 0.18, foot: 0.08 }, L: { w: 0.135, h: 0.16, foot: 0.09 } } as const;

/** A black star with a rim of splinters, where a football went in. */
const broken = (kind: Kind): Clay[] => {
  const { h, foot } = PANES[kind];
  const y = foot + h * 0.52;
  const star = (size: number): THREE.Shape => new THREE.Shape(Array.from({ length: 18 }, (_, i) => {
    const [r, a] = [size * (i % 2 ? 0.05 : 0.088 + 0.016 * Math.sin(i * 5)), (i * Math.PI) / 9];
    return new THREE.Vector2(r * Math.cos(a), r * Math.sin(a) * 1.1);
  }));
  return [
    clay(plate(star(1), 0.03, 0.004), '#dff1f5', [0, y, 0], SHINY),
    clay(plate(star(0.8), 0.036, 0.002), '#15171f', [0, y, 0.001], { gloss: 0.1, dents: 0.01, pigment: 0 }),
  ];
};
/** The football itself, among the pieces. */
const football = (at: Vec): Clay => clay(lump(0.042, [1, 1, 1], 0, 0), (x, y, z) => (
  Math.sin((x - at[0]) * 85) * Math.sin((y - at[1]) * 85 + 1) * Math.sin((z - at[2]) * 85 + 2) > 0.2 ? '#2b2b33' : '#fbf7ee'), at, SHINY);
const shards = (): Clay[] => [football([0.03, 0.042, 0.03]), ...Array.from({ length: 13 }, (_, i) => {
  const s = new THREE.Shape([[0, 0], [0.034, 0.008], [0.013, 0.04]].map(([x, y]) => new THREE.Vector2(x!, y!)));
  return clay(plate(s, 0.008, 0.002).rotateX(-1.1).rotateY(i * 1.9), i % 3 ? '#bfe6ee' : '#f2fbfc', [0.12 * Math.cos(i * 2.4) * (0.4 + (i % 4) * 0.2), 0.008, 0.075 * Math.sin(i * 2.4) * (0.4 + (i % 3) * 0.3)], SHINY);
})];

/** The only light in a building without power. */
const candle = (kind: Kind, pose: 1 | 2): Clay[] => {
  const { w, h, foot } = PANES[kind];
  const glow: Paint = (x, y) => new THREE.Color('#ffe08a').lerp(new THREE.Color('#d9853a'), THREE.MathUtils.clamp(Math.hypot(x, y - foot - h * 0.42) * (pose === 1 ? 11 : 13), 0, 1));
  return [
    clay(block(w, h, 0.008, 0.003, 0.012), glow, [0, foot, 0.002], { gloss: 0.1, dents: 0, pigment: 0 }),
    clay(post(0.013, h * 0.36), '#fff6dd', [0, foot, 0.022]),
    clay(turned([[0, 0], [0.011, 0.008], [0.013, 0.02], [0.005, 0.042], [0, 0.052]], 12), '#fff3b0', [pose === 1 ? 0.002 : -0.002, foot + h * 0.38, 0.022], SHINY),
  ];
};

const rubbish = (): Clay[] => [
  ...[[0, 0, 0.066], [0.11, 0.03, 0.055], [0.045, 0.085, 0.058]].flatMap(([x, z, r], i) => [
    clay(ball(r!, [1, 0.95, 1], 0.1, i * 2), ['#39424c', '#4c7a5e', '#2f3a44'][i]!, [x!, r! * 0.85, z!], SHINY),
    clay(turned([[0.008, 0], [0.012, 0.01], [0.026, 0.03], [0, 0.026]], 10), ['#39424c', '#4c7a5e', '#2f3a44'][i]!, [x!, r! * 1.72, z!], SHINY),
  ]),
  clay(rope([[-0.09, 0.012, 0.05], [-0.075, 0.03, 0.06], [-0.05, 0.014, 0.075]], 0.011), '#f0cc4a'),
  clay(ball(0.02, [1, 0.8, 1], 0.1), '#d9574a', [0.12, 0.016, 0.12], SHINY),
];

const threePoses = (make: (pose: number) => Part[]): Part[] => [1, 2, 3].flatMap(make);
export function troubleParts(): Part[] {
  const kinds = Object.keys(KINDS) as Kind[];
  // All windows of a kind are alike, so one pane fits every bay.
  if (kinds.some((kind) => bays(kind).length < 2)) throw new Error('Every wall needs a window beside the door');
  return [
    ...neighbours(), ...crowd(), ...posed('banner', [1, 2], (pose) => banner(pose as 1 | 2)),
    ...posed('fire', [1, 2, 3], (pose) => move(flames(pose, 1.15, 0.03), [0, 0.1, 0])),
    ...threePoses((pose) => free(`blaze-${pose}`, move([...flames(pose, 1.9, 0), ...move(flames(pose + 1, 1.5, 0), [0.03, 0, 0.09])], [0, 0, 0], TO_PLAYER), false)),
    ...[1, 2].flatMap((seed) => free(`puff-${seed}`, puff(seed), false)),
    ...posed('leak', [1, 2, 3], (pose) => leak(pose)),
    ...free('puddle', puddle(1), false),
    ...threePoses((pose) => free(`geyser-${pose}`, geyser(pose))),
    ...([1, 2] as const).flatMap((pose) => free(`thirsty-${pose}`, thirsty(pose))),
    ...posed('lift', [1, 2], (pose, face) => liftStuck(pose as 1 | 2, face)),
    ...posed('shaft', [1], snapped),
    ...([1, 2] as const).flatMap((pose) => free(`crash-${pose}`, liftCrash(pose))),
    ...posed('siren', [1, 2], (pose) => siren(pose as 1 | 2)),
    ...posed('pull', [1, 2], (pose) => doorPull(pose as 1 | 2)),
    ...kinds.flatMap((kind) => [
      ...posed(`${kind}-candle`, [1, 2], (pose) => candle(kind, pose as 1 | 2)),
      ...posed(`${kind}-dark`, [1, 2], (pose) => darkDoor(kind, pose as 1 | 2)),
      ...onWall(`${kind}-broken`, () => ({ draw: broken(kind) })),
    ]),
    ...free('shards', shards()), ...free('rubbish', rubbish()),
  ];
}
