// Cars and vans of the company, what they carry on the roof, and the town's own traffic.
import * as THREE from 'three';
import { ROOF_HEIGHT } from '../../../src/town/view/shape.ts';
import { ball, block, clay, post, rope, turned, type Clay } from '../geo.ts';
import type { Part } from '../studio.ts';
import { facing, windUpKey } from './people.ts';
import { ground } from './roofs.ts';

const TYRE = '#3a3540';
const GLASS = '#56717f';
const CREAM = '#f3e9d5';
const GOLD = '#efb83e';
const SHINE = { gloss: 0.85, dents: 0.03, pigment: 0.09 };
const PANE = { gloss: 1, dents: 0.01, pigment: 0.12 };

const wheels = (x: number, z: readonly [number, number], r: number): Clay[] => [-1, 1].flatMap((side) => z.flatMap((at) => [
  clay(post(r, 0.034, 20).rotateZ(Math.PI / 2), TYRE, [side * x + 0.017, r, at]),
  clay(ball(r * 0.52, [0.35, 1, 1], 0), CREAM, [side * (x + 0.013), r, at]),
]));
const lights = (x: number, y: number, front: number, back: number): Clay[] => [-1, 1].flatMap((side) => [
  clay(ball(0.021, [1, 1, 0.55], 0), '#fff2cc', [side * x, y, front], { gloss: 1 }),
  clay(ball(0.015, [1, 1.1, 0.5], 0), '#c33b34', [side * x * 1.08, y + 0.008, back], { gloss: 1 }),
]);

interface Paint { body: string; roof: string; trim: string }

/** A small round town car, 0.36 long. */
function car({ body, roof, trim }: Paint): Clay[] {
  return [
    ...wheels(0.079, [-0.105, 0.108], 0.035),
    clay(block(0.186, 0.076, 0.36, 0.036), body, [0, 0.026, 0], SHINE),
    clay(block(0.158, 0.05, 0.1, 0.03), body, [0, 0.068, 0.108], SHINE),
    clay(block(0.194, 0.016, 0.374, 0.008), trim, [0, 0.034, 0]),
    // Glass all round, then posts in the colour of the body.
    clay(block(0.164, 0.076, 0.206, 0.03), GLASS, [0, 0.094, -0.036], PANE),
    ...[-0.077, 0.077].map((x) => clay(block(0.016, 0.07, 0.018, 0.006), body, [x, 0.096, -0.03], SHINE)),
    clay(block(0.166, 0.028, 0.2, 0.014), roof, [0, ROOF_HEIGHT.car - 0.026, -0.038], SHINE),
    ...lights(0.062, 0.076, 0.178, -0.18),
    ...[-1, 1].map((side) => clay(ball(0.012, [0.8, 1, 1], 0), body, [side * 0.1, 0.108, 0.058])),
  ];
}

/** Taller and longer, for the second upgrade. */
function van({ body, roof, trim }: Paint): Clay[] {
  return [
    ...wheels(0.09, [-0.125, 0.13], 0.04),
    clay(block(0.21, 0.13, 0.43, 0.042), body, [0, 0.03, 0], SHINE),
    clay(block(0.202, 0.2, 0.31, 0.034), body, [0, 0.055, -0.056], SHINE),
    clay(block(0.216, 0.018, 0.442, 0.008), trim, [0, 0.04, 0]),
    // The cab: a slanted front and a window on each side.
    clay(block(0.184, 0.115, 0.1, 0.03).rotateX(-0.3), GLASS, [0, 0.13, 0.1], PANE),
    clay(block(0.21, 0.066, 0.084, 0.018), GLASS, [0, 0.15, 0.048], PANE),
    clay(block(0.206, 0.024, 0.33, 0.012), roof, [0, ROOF_HEIGHT.van - 0.022, -0.05], SHINE),
    clay(block(0.12, 0.06, 0.012, 0.005), GLASS, [0, 0.16, -0.212], PANE),
    ...[-1, 1].flatMap((side) => [
      // The key of the company on both sides.
      clay(new THREE.TorusGeometry(0.02, 0.009, 10, 20).rotateY(Math.PI / 2), GOLD, [side * 0.106, 0.142, -0.125], { gloss: 1 }),
      clay(block(0.012, 0.015, 0.075, 0.006), GOLD, [side * 0.106, 0.135, -0.07], { gloss: 1 }),
      clay(block(0.012, 0.03, 0.013, 0.005), GOLD, [side * 0.106, 0.116, -0.04], { gloss: 1 }),
    ]),
    ...lights(0.076, 0.092, 0.214, -0.214),
  ];
}

/** Roof loads that tell the trades apart, standing on y = 0: the map puts them on ROOF_HEIGHT. */
const LOADS: Record<'office' | 'cleaning' | 'maintenance', Clay[]> = {
  office: [
    ...[0, 1, 2].map((i) => clay(block(0.1, 0.02, 0.135, 0.006).rotateY(i * 0.16 - 0.14), i % 2 ? '#e7d9ba' : '#fbf4e3', [0, i * 0.021, -0.035])),
    clay(block(0.022, 0.07, 0.15, 0.007).rotateY(0.02), '#cf5b49', [0, 0.0, -0.035]),
  ],
  cleaning: [
    clay(turned([[0, 0], [0.034, 0], [0.043, 0.055], [0.036, 0.058], [0.034, 0.045], [0, 0.045]], 22), '#e58aa0', [-0.03, 0, -0.06], { gloss: 0.8 }),
    clay(rope([[0.045, 0.012, -0.125], [0.045, 0.02, 0.0], [0.045, 0.024, 0.075]], 0.008), '#c08a55'),
    clay(ball(0.036, [1, 0.7, 1.15], 0.22, 5), '#f8f2e4', [0.045, 0.024, 0.075], { dents: 0.14 }),
  ],
  maintenance: [
    ...[-0.034, 0.034].map((x) => clay(block(0.014, 0.018, 0.33, 0.006), '#ef8a2c', [x, 0.018, -0.005])),
    ...[-0.13, -0.08, -0.03, 0.02, 0.07, 0.12].map((z) => clay(block(0.07, 0.011, 0.014, 0.005), '#f7b25c', [0, 0.022, z])),
    ...[-0.1, 0.06].map((z) => clay(block(0.12, 0.019, 0.013, 0.005), '#4b5a55', [0, 0, z])),
  ],
};

const TEAL: Paint = { body: '#2f9490', roof: CREAM, trim: '#256f70' };
const YELLOW: Paint = { body: '#f2b632', roof: '#fbe6ad', trim: '#d6483a' };

export function vehicleParts(): Part[] {
  const key = (y: number, z: number): Clay[] => windUpKey([0, y, z], 1.5);
  const whole: Record<string, Clay[]> = {
    'team-car': car(TEAL),
    'player-car': [...car(YELLOW), ...key(0.1, -0.172)],
    'team-van': van(TEAL),
    'player-van': [...van(YELLOW), ...key(0.15, -0.205)],
    // Left pale, so that the map can paint it.
    'town-car': car({ body: '#f4efe6', roof: '#fffaf0', trim: '#cfc7ba' }),
    // The old taxis of Lisbon, black with a green roof.
    'town-taxi': [
      ...car({ body: '#37383f', roof: '#6fae8a', trim: '#6fae8a' }),
      clay(block(0.07, 0.026, 0.028, 0.009), '#fff0c4', [0, ROOF_HEIGHT.car, -0.02], { gloss: 1 }),
    ],
  };
  const parts: Part[] = [];
  const shades = { car: car(TEAL), van: van(TEAL) };
  for (let way = 0; way < 8; way += 1) {
    for (const [name, draw] of Object.entries(whole)) parts.push({ name: `${name}-${way}`, draw: facing(draw, way) });
    for (const [name, by] of Object.entries(shades)) {
      parts.push({ name: `${name}-shadow-${way}`, shadeOn: [ground(1.6)], flat: true, by: facing(by, way), scale: 0.4 });
    }
    for (const [name, draw] of Object.entries(LOADS)) {
      parts.push({ name: `${name}-load-${way}`, draw: facing(draw.map((piece) => piece.clone().translate(0, 0, -0.035)), way) });
    }
  }
  return parts;
}
