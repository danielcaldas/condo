// Street furniture, gardens, the player's shop and the small background houses.
import { FLOOR_HEIGHT } from '../../../src/town/view/shape.ts';
import { ball, block, clay, opening, plate, post, rope, toRight, turn, turned, type Clay } from '../geo.ts';
import type { Part } from '../studio.ts';
import { standing } from './nature.ts';
import { hipped } from './roofs.ts';
import { awning } from './walls.ts';
import * as THREE from 'three';

const WOOD = '#a8744b';
const CREAM = '#f0e6d2';
const IRON = '#4b5a55';
const WATER = { gloss: 1, dents: 0.05, pigment: 0.35 };

const lamp = (): Clay[] => [
  clay(post(0.036, 0.05), IRON),
  clay(post(0.015, 0.48), IRON),
  clay(block(0.13, 0.013, 0.013, 0.005), IRON, [0, 0.455, 0]),
  ...[-0.06, 0.06].flatMap((x) => [
    clay(ball(0.031, [1, 1.1, 1], 0), '#fff0c4', [x, 0.42, 0], { gloss: 1 }),
    clay(turned([[0.036, 0], [0.022, 0.022], [0, 0.032]], 14), IRON, [x, 0.437, 0]),
  ]),
];

const bench = (): Clay[] => [
  ...[-0.035, 0, 0.035].map((z) => clay(block(0.24, 0.015, 0.027, 0.006), WOOD, [0, 0.06, z])),
  ...[0.095, 0.13].map((y) => clay(block(0.24, 0.025, 0.014, 0.006), WOOD, [0, y, -0.055])),
  ...[-0.09, 0.09].flatMap((x) => [
    clay(block(0.018, 0.06, 0.09, 0.006), IRON, [x, 0, 0]),
    clay(block(0.018, 0.15, 0.016, 0.006), IRON, [x, 0, -0.064]),
  ]),
];

const fountain = (): Clay[] => [
  clay(turned([[0, 0], [0.33, 0], [0.34, 0.09], [0.31, 0.11], [0.28, 0.09], [0.275, 0.05], [0, 0.05]], 40), CREAM),
  clay(post(0.28, 0.02, 40), '#58aeb0', [0, 0.055, 0], WATER),
  clay(turned([[0, 0], [0.05, 0.05], [0.032, 0.16], [0.05, 0.22], [0.14, 0.26], [0.145, 0.28], [0.1, 0.27], [0, 0.27]], 28), CREAM),
  clay(post(0.11, 0.015, 28), '#6cbdbc', [0, 0.265, 0], WATER),
  clay(turned([[0, 0.27], [0.025, 0.28], [0.02, 0.34], [0.035, 0.37], [0, 0.4]], 18), CREAM),
  ...Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4 + 0.2;
    const at = (r: number, y: number) => [r * Math.cos(a), y, r * Math.sin(a)] as const;
    return clay(rope([at(0.13, 0.27), at(0.17, 0.23), at(0.185, 0.07)], 0.007), '#bfe3df', [0, 0, 0], { gloss: 1 });
  }),
];

/** A Lisbon kiosk: eight-sided, green, with a frilled roof and a serving hatch. */
const kiosk = (): Clay[] => [
  clay(turned([[0, 0], [0.19, 0], [0.19, 0.03], [0.175, 0.04], [0.175, 0.3], [0, 0.31]], 8), '#5f8f7c'),
  clay(post(0.185, 0.02, 8), CREAM, [0, 0.13, 0]),
  clay(turned([[0.27, 0.27], [0.28, 0.29], [0.2, 0.35], [0.1, 0.4], [0.06, 0.45], [0, 0.47]], 24), '#c96a50'),
  clay(ball(0.03), '#e3b04b', [0, 0.485, 0], { gloss: 1 }),
  ...Array.from({ length: 24 }, (_, i) => clay(ball(0.021), CREAM, [0.268 * Math.cos(i * Math.PI / 12), 0.272, 0.268 * Math.sin(i * Math.PI / 12)])),
  ...[0, Math.PI / 2].map((angle) => turn(clay(block(0.13, 0.1, 0.02, 0.008), '#3b4a55', [0, 0.155, 0.158], { gloss: 0.9 }), angle)),
  ...[0, Math.PI / 2].map((angle) => turn(clay(block(0.17, 0.018, 0.07, 0.008), WOOD, [0, 0.14, 0.18]), angle)),
];

const table = (hue: string): Clay[] => [
  clay(post(0.012, 0.3), CREAM),
  clay(post(0.075, 0.016), CREAM, [0, 0.1, 0]),
  ...Array.from({ length: 8 }, (_, i) => {
    const g = new THREE.SphereGeometry(0.2, 5, 10, (i * Math.PI) / 4, Math.PI / 4, 0, Math.PI / 2.1).scale(1, 0.55, 1);
    return clay(g, i % 2 ? hue : CREAM, [0, 0.24, 0]);
  }),
  clay(ball(0.014), CREAM, [0, 0.355, 0]),
  ...[[0.12, 0.05], [-0.1, 0.1], [0.02, -0.13]].map(([x, z]) => clay(post(0.032, 0.065), WOOD, [x!, 0, z!])),
];

/** Recycling banks, green, blue and yellow, as on every Portuguese street. */
const recycling = (): Clay[] => ['#5f9a63', '#4f82b0', '#e2b13f'].flatMap((hue, i) => [
  clay(block(0.1, 0.16, 0.1, 0.03), hue, [(i - 1) * 0.115, 0, 0]),
  clay(ball(0.018, [1.4, 1, 0.4]), '#3b3f48', [(i - 1) * 0.115, 0.12, 0.05]),
]);

const postbox = (): Clay[] => [
  clay(post(0.042, 0.17), '#cc4a40'), clay(ball(0.047, [1, 0.5, 1], 0), '#cc4a40', [0, 0.17, 0]),
  clay(block(0.04, 0.01, 0.01, 0.003), '#3b2b2b', [0, 0.14, 0.04]),
];

const fence = (): Clay[] => [
  ...[0.045, 0.085].map((y) => clay(block(0.94, 0.014, 0.012, 0.005), CREAM, [0, y, 0])),
  ...Array.from({ length: 11 }, (_, i) => clay(block(0.032, 0.125, 0.018, 0.008), CREAM, [(i - 5) * 0.088, 0, 0])),
];

/** Vegetable rows in a wooden frame. */
const allotment = (hue: string, top: string): Clay[] => [
  clay(block(0.82, 0.04, 0.82, 0.018), '#b98a5c'),
  clay(block(0.76, 0.05, 0.76, 0.02), '#7c5a42', [0, 0, 0], { dents: 0.14, pigment: 0.35 }),
  ...Array.from({ length: 20 }, (_, i) => {
    const at = [((i % 5) - 2) * 0.145, 0.07, (Math.floor(i / 5) - 1.5) * 0.18] as const;
    return [clay(ball(0.052, [1, 0.75, 1], 0.14, i), hue, [...at]), clay(ball(0.026, [1, 0.9, 1], 0.1, i), top, [at[0], 0.11, at[2]], { gloss: 0.7 })];
  }).flat(),
];

const pond = (): Clay[] => [
  clay(ball(0.36, [1, 0.09, 0.8], 0.06, 2), '#d8c39b'), clay(ball(0.31, [1, 0.1, 0.8], 0.06, 2), '#58aeb0', [0, 0.012, 0], WATER),
  ...[[-0.12, 0.05], [0.1, -0.08], [0.06, 0.1]].map(([x, z], i) => clay(ball(0.045, [1, 0.14, 1], 0.1, i), '#7f9f58', [x!, 0.042, z!])),
];

/** One low cottage. Pale walls and small dark openings keep it in the background. */
function cottage(wall: string, roof: string, band: string, w = 0.5, d = 0.42, gable = false, h = FLOOR_HEIGHT * 0.72): Clay[] {
  const hole = (x: number, front: number, wide: number, high: number, foot: number): Clay =>
    clay(plate(opening(wide, high, wide * 0.4), 0.008, 0.003), '#5b5f66', [x, foot, front], { gloss: 0.8 });
  const front = [hole(-0.1, d / 2, 0.075, 0.15, 0.015), hole(0.1, d / 2, 0.07, 0.085, 0.09)];
  const flank = [hole(-0.08, w / 2, 0.065, 0.085, 0.09), hole(0.09, w / 2, 0.065, 0.085, 0.09)];
  const pediment = new THREE.Shape([[-d / 2 - 0.035, -0.01], [d / 2 + 0.035, -0.01], [0, 0.2]].map(([x, y]) => new THREE.Vector2(x, y)));
  return [
    ...(gable ? [toRight(clay(plate(pediment, w - 0.02), wall, [0, h, -w / 2 + 0.01]))] : []),
    clay(block(w, h, d, 0.03), wall, [0, 0, 0], { dents: 0.05 }),
    clay(block(w + 0.012, 0.05, d + 0.012, 0.012), band),
    ...front, ...flank.map(toRight),
    ...hipped(w + 0.09, d + 0.09, 0.17, roof, gable).map((g) => g.translate(0, h, 0)),
    clay(block(0.06, 0.12, 0.055, 0.014), wall, [0.12, h + 0.08, -0.05]),
    clay(block(0.078, 0.02, 0.072, 0.008), roof, [0.12, h + 0.2, -0.05]),
  ];
}

function shop(): Clay[] {
  const w = 0.78;
  const h = 0.4;
  const pane = (x: number, wide: number, foot: number, high: number, front = w / 2): Clay[] => {
    const ring = opening(wide, high, 0.03, 0.02);
    ring.holes.push(opening(wide, high, 0.03));
    return [clay(plate(ring, 0.026, 0.008), CREAM, [x, foot, front]), clay(plate(opening(wide, high, 0.03), 0.008, 0.002), '#f6d79a', [x, foot, front], { gloss: 1, dents: 0.01 })];
  };
  const face = (stripe: string, awn: number): Clay[] => {
    const at = [0, h - 0.1, w / 2] as const;
    const stripes = awning(awn, true).translate(...at);
    const tone = stripes.getAttribute('tone');
    const c = new THREE.Color(stripe);
    for (let i = 0; i < tone.count; i += 1) tone.setXYZ(i, c.r, c.g, c.b);
    return [awning(awn, false).translate(...at), stripes];
  };
  return [
    clay(block(w, h, w, 0.05), '#6fa39b', [0, 0, 0], { dents: 0.03 }),
    clay(block(w + 0.02, 0.05, w + 0.02, 0.015), '#cfc2ab'),
    ...pane(-0.16, 0.28, 0.08, 0.17), ...pane(0.18, 0.15, 0.03, 0.22),
    ...[...pane(-0.17, 0.25, 0.08, 0.17), ...pane(0.17, 0.25, 0.08, 0.17)].map(toRight),
    ...face('#d9705a', 0.68), ...face('#d9705a', 0.68).map(toRight),
    clay(block(w + 0.06, 0.06, w + 0.06, 0.025), CREAM, [0, h - 0.01, 0]),
    clay(block(w - 0.06, 0.03, w - 0.06, 0.01), '#d3a27c', [0, h + 0.035, 0]),
    // The company's sign: a big golden key.
    ...[0.02, 0.3].map((x) => clay(post(0.014, 0.13), IRON, [x - 0.16, h + 0.05, 0.12])),
    clay(turn(new THREE.TorusGeometry(0.075, 0.03, 14, 28), 0), '#e7b448', [-0.17, h + 0.24, 0.12], { gloss: 1 }),
    clay(block(0.3, 0.05, 0.05, 0.022), '#e7b448', [0.05, h + 0.215, 0.12], { gloss: 1 }),
    clay(block(0.045, 0.075, 0.045, 0.018), '#e7b448', [0.16, h + 0.155, 0.12], { gloss: 1 }),
    clay(block(0.045, 0.06, 0.045, 0.018), '#e7b448', [0.085, h + 0.17, 0.12], { gloss: 1 }),
    clay(block(0.3, 0.05, 0.09, 0.016), '#c06a48', [0.12, h + 0.05, -0.24]),
    ...[-0.1, -0.03, 0.04, 0.1].map((x, i) => clay(ball(0.055, [1, 1, 1], 0.1, i), i % 2 ? '#7f9a55' : '#6b8f57', [0.12 + x, h + 0.13, -0.24])),
  ];
}

const facings = (name: string, draw: Clay[]): Part[] => [...standing(`${name}-l`, draw), ...standing(`${name}-r`, draw.map(toRight))];

export function propParts(): Part[] {
  const whole: Record<string, Clay[]> = {
    lamp: lamp(), fountain: fountain(), kiosk: kiosk(), 'table-red': table('#d9705a'), 'table-blue': table('#6d93b8'),
    postbox: postbox(), pond: pond(), shop: shop(),
    'allotment-cabbage': allotment('#7fa05a', '#a9bd74'), 'allotment-tomato': allotment('#6b8f57', '#d9604a'), 'allotment-flower': allotment('#7a9a58', '#eab54c'),
  };
  return [
    ...Object.entries(whole).flatMap(([name, draw]) => standing(name, draw)),
    ...facings('bench', bench()), ...facings('fence', fence()), ...facings('recycling', recycling()),
    ...facings('house-white', cottage('#efe6d3', '#c08062', '#8fa3b5')),
    ...facings('house-sand', cottage('#e8d6b4', '#b9775c', '#cda565', 0.56, 0.44, true)),
    ...facings('house-rose', cottage('#e6c9b8', '#a8705c', '#cbb08e', 0.46, 0.46)),
    ...facings('house-long', cottage('#efe8da', '#b5694f', '#b5a78c', 0.62, 0.36, true, 0.21)),
    ...facings('house-tall', cottage('#d5dccf', '#bd7658', '#a9a58e', 0.44, 0.44, false, 0.34)),
    ...facings('house-slate', cottage('#e9e0cd', '#8895a6', '#b5a78c', 0.56, 0.42, true, 0.28)),
  ];
}
