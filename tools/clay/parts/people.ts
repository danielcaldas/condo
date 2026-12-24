// Who moves through the town: the player, the three trades of the company and people passing by.
// Everything is modelled facing z (down-left on screen) and turned from there.
import * as THREE from 'three';
import { ball, block, clay, post, rope, turned, turn, type Clay, type Vec } from '../geo.ts';
import type { Part } from '../studio.ts';
import { ground } from './roofs.ts';

/** Eight ways to face, in steps of 45 degrees: 0 is down-left on screen (+z), 2 is down-right (+x). */
export const facing = (draw: Clay[], way: number): Clay[] => draw.map((piece) => turn(piece, (way * Math.PI) / 4));

const GOLD = '#efb83e';
const SKIN = ['#efbd97', '#c98d63', '#8a5a3c', '#f2c9a8'] as const;
const DARK = '#3b2f33';

interface Look {
  skin: string;
  top: string;
  legs: string;
  shoes?: string;
  /** Worn on the head, around y = 0.228. */
  head: Clay[];
  /** On the back or in front of the body. */
  extras?: Clay[];
  skirt?: string;
}
interface Pose {
  /** How far the right foot is ahead of the left. */
  stride?: number;
  hands: readonly [left: Vec, right: Vec];
  extras?: Clay[];
}

const dome = (radius: number, hue: string, at: Vec, squash = 1): Clay =>
  clay(turned([[radius * 0.98, 0], [radius, radius * 0.25], [radius * 0.78, radius * 0.7 * squash], [radius * 0.4, radius * 0.96 * squash], [0, radius * 1.02 * squash]], 24), hue, at, { gloss: 0.7 });
const hair = (hue: string, size = 0.062): Clay => clay(ball(size, [1, 0.98, 1], 0.05, 3), hue, [0, 0.242, -0.013], { gloss: 0.5, dents: 0.08 });

function person({ skin, top, legs, shoes = DARK, head, extras = [], skirt }: Look, { stride = 0, hands, extras: held = [] }: Pose): Clay[] {
  const foot = (side: number): Vec => [side * 0.022, stride * side > 0 ? 0.004 : stride === 0 ? 0 : 0.016, (stride * side) / 2 + 0.006];
  const sides = [-1, 1] as const;
  return [
    ...sides.flatMap((side) => {
      const [x, y, z] = foot(side);
      return [
        clay(rope([[side * 0.02, 0.09, 0], [side * 0.022, 0.05, z * 0.6], [x, y + 0.014, z - 0.006]], 0.018), legs),
        clay(ball(0.02, [1, 0.72, 1.5], 0), shoes, [x, y + 0.013, z + 0.004], { gloss: 0.7 }),
      ];
    }),
    clay(turned([[0, 0.068], [0.042, 0.072], [0.053, 0.1], [0.049, 0.14], [0.034, 0.172], [0, 0.182]], 24).scale(1, 1, 0.84), top),
    ...(skirt ? [clay(turned([[0, 0.045], [0.066, 0.048], [0.052, 0.09], [0.046, 0.12], [0, 0.125]], 24).scale(1, 1, 0.92), skirt)] : []),
    ...sides.flatMap((side, i) => {
      const [x, y, z] = hands[i]!;
      return [
        clay(rope([[side * 0.038, 0.157, 0], [(side * 0.062 + x) / 2 + side * 0.014, (0.157 + y) / 2, z * 0.4], [x, y, z]], 0.0145), top),
        clay(ball(0.0165, [1, 1, 1], 0), skin, [x, y, z]),
      ];
    }),
    clay(ball(0.0585, [1, 0.98, 0.96], 0), skin, [0, 0.229, 0], { gloss: 0.4, dents: 0.02 }),
    ...sides.flatMap((side) => [
      clay(ball(0.0125, [0.6, 1, 1], 0), skin, [side * 0.059, 0.226, 0]),
      clay(ball(0.0082, [1, 1.2, 0.6], 0), DARK, [side * 0.021, 0.234, 0.0535], { gloss: 1 }),
    ]),
    clay(ball(0.0105, [1, 0.9, 1], 0), skin, [0, 0.223, 0.058]),
    ...head, ...extras, ...held,
  ];
}

/** The golden key of the company's sign, as on a wind-up toy. */
export const windUpKey = (at: Vec, size = 1): Clay[] => [
  clay(post(0.011 * size, 0.055 * size).rotateX(-Math.PI / 2), GOLD, at, { gloss: 1 }),
  ...[-1, 1].map((side) => clay(new THREE.TorusGeometry(0.033 * size, 0.0135 * size, 12, 24), GOLD, [at[0] + side * 0.036 * size, at[1], at[2] - 0.055 * size], { gloss: 1 })),
];

export type Trade = 'player' | 'office' | 'cleaning' | 'maintenance';
const TEAL = '#2f9490';
const LOOKS: Record<Trade, Look> = {
  player: {
    skin: SKIN[0], top: '#f2b632', legs: '#3f5373', shoes: '#b4452f',
    head: [hair('#6b3f28', 0.064), clay(ball(0.03, [1.5, 0.8, 0.9], 0.1, 2), '#6b3f28', [0.012, 0.29, 0.018])],
    extras: [clay(new THREE.TorusGeometry(0.036, 0.0155, 10, 24).rotateX(Math.PI / 2), '#d6483a', [0, 0.178, 0]), ...windUpKey([0, 0.128, -0.036], 1.12)],
  },
  // Papers under a rubber band, larger than life.
  office: {
    skin: SKIN[1], top: TEAL, legs: '#4d5468',
    head: [hair('#35262a')],
    extras: [
      clay(block(0.02, 0.055, 0.012, 0.005), '#f4ecd9', [0, 0.118, 0.041]),
      clay(block(0.105, 0.125, 0.03, 0.008), '#f7efdc', [0, 0.085, -0.066]),
      clay(block(0.11, 0.018, 0.036, 0.006), '#cf5b49', [0, 0.14, -0.066]),
    ],
  },
  cleaning: {
    skin: SKIN[2], top: TEAL, legs: '#e8dcc6',
    head: [hair('#e58aa0', 0.064), clay(ball(0.02, [1.6, 0.8, 0.8], 0.1), '#e58aa0', [0, 0.262, -0.068])],
    extras: [
      clay(rope([[0.055, 0.06, -0.05], [0.0, 0.2, -0.062], [-0.05, 0.325, -0.066]], 0.0085), '#c08a55'),
      clay(ball(0.036, [1.15, 0.8, 0.9], 0.22, 5), '#f6f0e2', [-0.056, 0.338, -0.066], { dents: 0.14 }),
    ],
  },
  maintenance: {
    skin: SKIN[3], top: TEAL, legs: '#4a5f86',
    head: [
      hair('#7a4b30', 0.0595), dome(0.066, '#ef8a2c', [0, 0.24, -0.004]),
      clay(post(0.082, 0.012, 24), '#ef8a2c', [0, 0.238, 0.006], { gloss: 0.8 }), clay(block(0.018, 0.02, 0.11, 0.008), '#f7b25c', [0, 0.297, -0.004]),
    ],
    extras: [clay(post(0.0565, 0.015, 24).scale(1, 1, 0.86), '#b97c42', [0, 0.092, 0])],
  },
};
const toolbox = (at: Vec): Clay[] => [
  clay(block(0.08, 0.045, 0.045, 0.01), '#cf4a3c', at),
  clay(rope([[at[0] - 0.024, at[1] + 0.042, at[2]], [at[0], at[1] + 0.07, at[2]], [at[0] + 0.024, at[1] + 0.042, at[2]]], 0.006), DARK),
];

const RIDE = 0.04;
function onScooter(trade: Trade): Clay[] {
  const wheel = (z: number): Clay => clay(post(0.027, 0.018, 18).rotateZ(Math.PI / 2), DARK, [0.009, 0.027, z]);
  const frame = trade === 'player' ? '#d6483a' : '#f0e6d2';
  const rider = person(LOOKS[trade], { stride: 0.05, hands: [[-0.05, 0.135, 0.075], [0.05, 0.135, 0.075]], extras: trade === 'maintenance' ? toolbox([0, 0.09, -0.075]) : [] });
  return [
    ...rider.map((piece) => piece.clone().translate(0, RIDE, 0)),
    wheel(-0.095), wheel(0.105),
    clay(block(0.05, 0.016, 0.19, 0.007), frame, [0, 0.03, 0]),
    clay(rope([[0, 0.034, 0.1], [0, 0.1, 0.092], [0, 0.182, 0.08]], 0.0095), frame),
    clay(rope([[-0.062, 0.178, 0.076], [0, 0.186, 0.08], [0.062, 0.178, 0.076]], 0.009), DARK),
    clay(ball(0.014, [1, 1, 0.7], 0), '#fff0c4', [0, 0.158, 0.096], { gloss: 1 }),
  ];
}

/** Tools held by someone at work; `up` is the other half of the movement. */
function atWork(trade: Trade, up: boolean): Clay[] {
  const look = LOOKS[trade];
  const lift = up ? 0.055 : 0;
  if (trade === 'cleaning') {
    // The mop comes off the back and sweeps the ground.
    const swing = up ? 0.05 : -0.05;
    return person({ ...look, extras: [] }, {
      hands: [[-0.03, 0.12, 0.06], [0.03, 0.15, 0.06]],
      extras: [
        clay(rope([[0.028, 0.22, 0.045], [0, 0.12, 0.07], [swing * 1.2, 0.03, 0.105]], 0.0085), '#c08a55'),
        clay(ball(0.036, [1.3, 0.62, 1], 0.22, 5), '#f6f0e2', [swing * 1.4, 0.022, 0.112], { dents: 0.14 }),
      ],
    });
  }
  if (trade === 'maintenance') {
    return person(look, {
      hands: [[-0.066, 0.092, 0.02], [0.055, 0.13 + lift, 0.055]],
      extras: [
        ...toolbox([-0.085, 0, 0.055]),
        clay(rope([[0.055, 0.13 + lift, 0.045], [0.058, 0.185 + lift * 1.2, 0.07]], 0.0095), '#c08a55'),
        clay(block(0.026, 0.028, 0.062, 0.008), '#8a93a3', [0.058, 0.18 + lift * 1.2, 0.072], { gloss: 1 }),
      ],
    });
  }
  // A clipboard, or the player's list: writing.
  return person(look, {
    hands: [[-0.034, 0.125, 0.062], [0.03 + lift * 0.3, 0.142 + lift * 0.3, 0.07]],
    extras: [
      clay(block(0.066, 0.085, 0.01, 0.004).rotateX(-0.9), '#fbf5e6', [-0.012, 0.115, 0.075]),
      clay(rope([[0.03 + lift * 0.3, 0.14 + lift * 0.3, 0.075], [0.04 + lift * 0.3, 0.185 + lift * 0.3, 0.07]], 0.006), '#cf5b49'),
    ],
  });
}

const PASSERS: readonly Look[] = [
  // Off to the market.
  {
    skin: SKIN[0], top: '#a891b8', legs: '#e3c0a4', skirt: '#927aa6',
    head: [hair('#ddd6ce'), clay(ball(0.026, [1, 0.9, 1], 0.08), '#ddd6ce', [0, 0.295, -0.03])],
    extras: [clay(block(0.05, 0.055, 0.034, 0.01), '#c79a63', [0.085, 0.04, 0.0]), clay(ball(0.017), '#7f9a55', [0.08, 0.102, 0]), clay(ball(0.015), '#d9604a', [0.095, 0.1, 0])],
  },
  {
    skin: SKIN[3], top: '#8b7a66', legs: '#6b6259',
    head: [hair('#b9b0a6', 0.059), clay(ball(0.063, [1.08, 0.42, 1.2], 0.03), '#6f5f50', [0, 0.279, 0.008])],
    extras: [clay(rope([[0.07, 0.105, 0.03], [0.074, 0.05, 0.036], [0.078, 0, 0.042]], 0.007), '#7c5a42')],
  },
  { skin: SKIN[2], top: '#c9705c', legs: '#8a5a3c', skirt: '#c9705c', head: [hair('#2f2326', 0.07), clay(ball(0.034, [1, 1, 1], 0.14), '#2f2326', [0, 0.29, -0.03])] },
  // A visitor, straw hat and rucksack.
  {
    skin: SKIN[0], top: '#e9e2d4', legs: '#b09a76',
    head: [hair('#c9954f', 0.0595), clay(post(0.094, 0.012, 26), '#e6cf9d', [0, 0.258, 0]), dome(0.056, '#e6cf9d', [0, 0.262, 0], 0.85), clay(post(0.0585, 0.014, 24), '#a4604e', [0, 0.268, 0])],
    extras: [clay(block(0.085, 0.1, 0.05, 0.022), '#8d6b52', [0, 0.085, -0.066])],
  },
  { skin: SKIN[1], top: '#7d8fae', legs: '#5a5563', head: [hair('#4a3128', 0.06)] },
];

const dog = (stride: number): Clay[] => {
  const hue = '#c48a55';
  return [
    clay(ball(0.03, [0.85, 0.85, 1.45], 0.04), hue, [0.09, 0.052, 0.075]), clay(ball(0.024, [1, 1, 1.1], 0), hue, [0.09, 0.08, 0.122]),
    clay(ball(0.0105, [1, 0.8, 1.3], 0), '#e9d3b4', [0.09, 0.074, 0.145]), clay(ball(0.006), DARK, [0.09, 0.077, 0.158]),
    ...[-1, 1].flatMap((side) => [
      clay(ball(0.011, [0.7, 1.4, 0.8], 0), '#8d5c38', [0.09 + side * 0.021, 0.085, 0.112]),
      clay(rope([[0.09 + side * 0.015, 0.045, 0.1], [0.09 + side * 0.015, 0.006, 0.1 + side * stride * 0.4]], 0.0075), hue),
      clay(rope([[0.09 + side * 0.015, 0.045, 0.045], [0.09 + side * 0.015, 0.006, 0.045 - side * stride * 0.4]], 0.0075), hue),
    ]),
    clay(rope([[0.09, 0.06, 0.035], [0.09, 0.085, 0.018], [0.09, 0.1, 0.022]], 0.006), hue),
    clay(rope([[0.066, 0.1, 0.03], [0.078, 0.082, 0.07], [0.088, 0.08, 0.105]], 0.0035), '#a4604e'),
  ];
};

const swing = (stride: number): Pose => ({ stride, hands: [[-0.068, 0.092, stride * 0.7], [0.068, 0.092, -stride * 0.7]] });
const REST: Pose = { hands: [[-0.066, 0.09, 0.012], [0.066, 0.09, 0.012]] };

/** The four ways along a road, and those that show a face. */
const ALONG = [0, 2, 4, 6] as const;
const FRONT = [0, 2] as const;
const LOW = 0.86;

export function peopleParts(): Part[] {
  const parts: Part[] = [];
  const add = (name: string, draw: Clay[], size: number): void => {
    parts.push({ name, draw: draw.map((piece) => piece.scale(size, size, size)) });
  };
  for (const trade of Object.keys(LOOKS) as Trade[]) {
    const size = trade === 'player' ? 1.24 : 1.06;
    for (let way = 0; way < 8; way += 1) add(`${trade}-ride-${way}`, facing(onScooter(trade), way), size);
    for (const way of FRONT) {
      add(`${trade}-stand-${way}`, facing(person(LOOKS[trade], { ...REST, extras: trade === 'maintenance' ? toolbox([0.095, 0.02, 0.01]) : [] }), way), size);
      add(`${trade}-work-a-${way}`, facing(atWork(trade, false), way), size);
      add(`${trade}-work-b-${way}`, facing(atWork(trade, true), way), size);
    }
  }
  PASSERS.forEach((look, i) => {
    for (const way of ALONG) {
      for (const [step, stride] of [['a', 0.062], ['b', -0.062]] as const) {
        const walker = person(look, swing(stride));
        add(`passer-${i}-${step}-${way}`, facing(i === 4 ? [...walker, ...dog(stride)] : walker, way), LOW);
      }
    }
  });
  parts.push({ name: 'person-shadow', shadeOn: [ground(1.6)], flat: true, by: [clay(turned([[0, 0], [0.055, 0.01], [0.06, 0.15], [0.05, 0.26], [0, 0.28]], 20), DARK)], scale: 0.4 });
  return parts;
}
