// Everything on the outside of a building: walls, tile patterns, windows, shutters, doors, balconies.
// White pieces are coloured by the game; the rest keep the colour given here.
import * as THREE from 'three';
import { AWNING_HEIGHT, bays, doorBay, FLOOR_HEIGHT, KINDS, type Kind } from '../../../src/town/view/shape.ts';
import { ball, block, clay, join, opening, plate, post, rope, sheet, toRight, type Clay, type Paint } from '../geo.ts';
import type { Part } from '../studio.ts';

export const WHITE = '#f4f1ea';
const STONE = '#eadfc8';
const FRAME = '#ece1cc';
const IRON = '#5a5a60';
const FH = FLOOR_HEIGHT;
const SMOOTH = { gloss: 0.6, dents: 0.02 };

/** Walls of `floors` floors with rounded corners, from y = 0 up, without a lid seam. */
export function body(kind: Kind, floors = 1, from = 0, paint: string | Paint = WHITE, grow = 0): Clay {
  const w = KINDS[kind].width / 2 + grow;
  const r = KINDS[kind].corner;
  const s = new THREE.Shape();
  s.moveTo(-w + r, -w).lineTo(w - r, -w).quadraticCurveTo(w, -w, w, -w + r).lineTo(w, w - r).quadraticCurveTo(w, w, w - r, w);
  s.lineTo(-w + r, w).quadraticCurveTo(-w, w, -w, w - r).lineTo(-w, -w + r).quadraticCurveTo(-w, -w, -w + r, -w);
  const g = new THREE.ExtrudeGeometry(s, { depth: floors * FH, bevelEnabled: false, steps: floors * 8, curveSegments: 8 });
  g.rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  // Round the corners in the light as well as in the outline.
  for (let i = 0; i < p.count; i += 1) {
    if (Math.abs(n.getY(i)) > 0.5) continue;
    const [x, z] = [p.getX(i), p.getZ(i)];
    const [cx, cz] = [THREE.MathUtils.clamp(x, r - w, w - r), THREE.MathUtils.clamp(z, r - w, w - r)];
    const v = new THREE.Vector2(x - cx, z - cz).normalize();
    n.setXYZ(i, v.x, 0, v.y);
  }
  return clay(g, paint, [0, from * FH, 0], { gloss: 0.4, dents: 0.045, pigment: 0.16 });
}

/** Two faces of a building from one piece made for the left face. */
const both = (kind: Kind, make: (wall: number) => Clay[]): Clay[] => {
  const pieces = make(KINDS[kind].width / 2);
  return [...pieces, ...pieces.map(toRight)];
};

function windowAt(u: number, wall: number, w: number, h: number, foot: number, arch: number): Clay[] {
  const ring = opening(w, h, arch, 0.021);
  ring.holes.push(opening(w, h, arch));
  const glass: Paint = (x, y) => new THREE.Color('#2c4257').lerp(new THREE.Color('#7fa3b5'), THREE.MathUtils.clamp(((y - foot) / h) * 0.55 + (x - u) / w * 0.5, 0, 1) * 0.75);
  return [
    clay(plate(ring, 0.028, 0.009), FRAME, [u, foot, wall - 0.002], SMOOTH),
    clay(plate(opening(w, h, arch), 0.006, 0.001), glass, [u, foot, wall - 0.002], { gloss: 1, dents: 0.01, pigment: 0.05 }),
    clay(block(0.012, h, 0.014, 0.005), FRAME, [u, foot, wall + 0.006], SMOOTH),
    ...(arch > 0.03 ? [clay(block(w, 0.012, 0.014, 0.005), FRAME, [u, foot + h * 0.56, wall + 0.006], SMOOTH)] : []),
    clay(block(w + 0.06, 0.024, 0.05, 0.011), STONE, [u, foot - 0.03, wall + 0.012], SMOOTH),
  ];
}

const WINDOW = { S: { w: 0.105, h: 0.165, foot: 0.09, arch: 0.05 }, M: { w: 0.09, h: 0.18, foot: 0.08, arch: 0.02 }, L: { w: 0.135, h: 0.16, foot: 0.09, arch: 0 } } as const;

const ledge = (kind: Kind, y: number, size = 0.036, out = 0.022): Clay =>
  clay(block(KINDS[kind].width + out * 2, size, KINDS[kind].width + out * 2, size * 0.45), STONE, [0, y - size / 2, 0], SMOOTH);

const DOOR = { w: 0.135, h: 0.225 };

function doorway(kind: Kind, wall: number): { frame: Clay[]; leaf: Clay[] } {
  const u = bays(kind)[doorBay(kind)]!;
  const arch = kind === 'L' ? 0.015 : 0.07;
  const wide = kind === 'L' ? 0.17 : DOOR.w;
  const ring = opening(wide, DOOR.h, arch, 0.024);
  ring.holes.push(opening(wide, DOOR.h, arch));
  const leaf = [clay(plate(opening(wide, DOOR.h, arch), 0.01, 0.002), WHITE, [u, 0.03, wall], SMOOTH)];
  for (const side of [-1, 1]) {
    leaf.push(clay(block(wide * 0.34, 0.06, 0.012, 0.006), WHITE, [u + side * wide * 0.23, 0.05, wall + 0.01], SMOOTH));
    leaf.push(clay(block(wide * 0.34, 0.07, 0.012, 0.006), WHITE, [u + side * wide * 0.23, 0.128, wall + 0.01], SMOOTH));
  }
  return {
    leaf,
    frame: [
      clay(plate(ring, 0.034, 0.01), STONE, [u, 0.03, wall - 0.002], SMOOTH),
      clay(block(wide + 0.09, 0.032, 0.09, 0.012), STONE, [u, 0, wall + 0.03], SMOOTH),
      clay(ball(0.011), '#d9a441', [u + 0.012, 0.125, wall + 0.02], { gloss: 1 }),
      clay(ball(0.02), '#ffe3a0', [u + wide / 2 + 0.05, 0.235, wall + 0.03], { gloss: 1 }),
      clay(block(0.012, 0.012, 0.04, 0.004), IRON, [u + wide / 2 + 0.05, 0.25, wall + 0.012]),
    ],
  };
}

function groundWindows(kind: Kind, wall: number, door: boolean): Clay[] {
  const { w, h, foot, arch } = WINDOW[kind];
  return bays(kind).filter((_, i) => !door || i !== doorBay(kind)).flatMap((u) => windowAt(u, wall, w, h * 0.92, foot + 0.01, arch));
}

/** Painted tile patterns: pale glaze shows through, the motif is drawn in one colour. */
function azulejo(kind: Kind, style: number): Clay[] {
  const wall = KINDS[kind].width / 2;
  const flat = 2 * (wall - KINDS[kind].corner * 0.75);
  const across = Math.round(flat / 0.068);
  const cell = flat / across;
  const rows = 5;
  const tall = FH / rows;
  const pieces: Clay[] = [];
  for (let i = 0; i < across; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      const at = [(i + 0.5) * cell - flat / 2, (j + 0.5) * tall, wall + 0.001] as const;
      const s = new THREE.Shape();
      const [a, b] = [cell * 0.46, tall * 0.46];
      if (style === 1) {
        s.moveTo(0, b);
        for (let k = 1; k <= 8; k += 1) {
          const angle = Math.PI / 2 - (k * Math.PI) / 4;
          const reach = k % 2 ? 0.42 : 1;
          s.lineTo(a * reach * Math.cos(angle), b * reach * Math.sin(angle));
        }
      } else if ((i + j) % 2 === 0) {
        s.moveTo(-a, 0).lineTo(0, -b).lineTo(a, 0).lineTo(0, b);
      } else {
        s.absellipse(0, 0, a * 0.35, b * 0.35, 0, 2 * Math.PI);
      }
      pieces.push(clay(plate(s, 0.004, 0.0015), WHITE, [...at], { gloss: 1, dents: 0.02, pigment: 0.22 }));
    }
  }
  return [...pieces, ...pieces.map(toRight)];
}

/** Small things fixed to any bay of any floor, made once for each face. */
function onWall(name: string, make: () => Clay[], extra: Partial<Part> = {}, below = FH): Part[] {
  const wall = [clay(block(0.5, FH * 2 + below, 0.1, 0.001), WHITE, [0, -below, -0.05])];
  const draw = make();
  return (['l', 'r'] as const).map((face) => {
    const side = (list: Clay[]): Clay[] => (face === 'l' ? list : list.map(toRight));
    return { name: `${name}-${face}`, draw: side(draw), behind: side(wall), shadeOn: side(wall), ...extra };
  });
}

export function balcony(): Clay[] {
  const [w, d, h] = [0.2, 0.085, 0.105];
  const bars = [];
  for (let i = 0; i <= 5; i += 1) bars.push(clay(post(0.0075, h, 6), IRON, [(i / 5 - 0.5) * (w - 0.02), 0.03, d - 0.01]));
  for (const x of [-0.5, 0.5]) for (const z of [0.4]) bars.push(clay(post(0.0075, h, 6), IRON, [x * (w - 0.02), 0.03, z * d]));
  return [
    clay(block(w + 0.02, 0.03, d + 0.01, 0.012), STONE, [0, 0.005, d / 2], SMOOTH),
    ...[-0.06, 0.06].map((x) => clay(block(0.025, 0.035, 0.05, 0.012), STONE, [x, -0.025, 0.024], SMOOTH)),
    clay(block(w, 0.018, 0.018, 0.008), IRON, [0, h + 0.03, d - 0.01]),
    ...[-0.5, 0.5].map((x) => clay(block(0.018, 0.018, d, 0.008), IRON, [x * (w - 0.02), h + 0.03, d / 2 - 0.005])),
    ...bars,
  ];
}

/** Modern balcony with a solid front, coloured by the game. */
export function veranda(): Clay[] {
  const [w, d] = [0.235, 0.1];
  return [
    clay(block(w, 0.03, d, 0.012), '#f4f1ea', [0, -0.012, d / 2], SMOOTH),
    clay(block(w, 0.085, 0.022, 0.01), WHITE, [0, 0.018, d - 0.012], SMOOTH),
    ...[-1, 1].map((x) => clay(block(0.022, 0.085, d, 0.01), WHITE, [x * (w / 2 - 0.011), 0.018, d / 2], SMOOTH)),
  ];
}

const flowers = (hue: string): Clay[] => [
  clay(block(0.14, 0.045, 0.045, 0.014), '#c06a48', [0, 0.03, 0.045]),
  ...[-0.05, -0.018, 0.018, 0.05].map((x, i) => clay(ball(0.025, [1, 0.9, 1], 0.12, i), '#5f8a48', [x, 0.085, 0.045])),
  ...[-0.055, -0.03, -0.005, 0.022, 0.05].map((x, i) => clay(ball(0.0135, [1, 1, 1], 0.1, i), hue, [x, 0.098 + (i % 2) * 0.012, 0.062 - (i % 2) * 0.008])),
];

function laundry(colors: readonly string[]): Clay[] {
  const wide = 0.24;
  const items = colors.map((hue, i) => {
    const w = [0.05, 0.036, 0.055, 0.032][i % 4]!;
    const h = [0.085, 0.065, 0.1, 0.055][i % 4]!;
    const u = ((i + 0.5) / colors.length - 0.5) * (wide - 0.02);
    const cloth = block(w, h, 0.009, 0.004, 0.015);
    const p = cloth.getAttribute('position');
    for (let k = 0; k < p.count; k += 1) {
      const down = 1 - p.getY(k) / h;
      p.setZ(k, p.getZ(k) + 0.009 * down * Math.sin(p.getX(k) * 130 + i * 2));
      p.setX(k, p.getX(k) * (1 + 0.12 * down));
    }
    cloth.computeVertexNormals();
    return clay(cloth, hue, [u, -h - 0.004, 0.07]);
  });
  return [
    clay(rope([[-wide / 2, 0, 0.07], [0, -0.008, 0.07], [wide / 2, 0, 0.07]], 0.003), '#e8e2d4'),
    ...[-1, 1].map((s) => clay(block(0.011, 0.011, 0.08, 0.004), IRON, [(s * wide) / 2, -0.004, 0.038])),
    ...items,
  ];
}

/** Striped cloth over a door or shop window: white here, coloured stripes in a second piece. */
export function awning(w: number, stripes: boolean, reach = 0.15): Clay {
  const count = Math.max(5, Math.round(w / 0.045) | 1);
  const strip = w / count;
  const pieces = [];
  for (let i = 0; i < count; i += 1) {
    if ((i % 2 === 0) !== stripes) continue;
    const g = sheet(strip, reach, (x, z) => 0.012 * Math.cos((x / strip) * Math.PI) - 0.09 * Math.max(0, z / reach + 0.5) ** 1.4, 8);
    const at = [(i + 0.5) * strip - w / 2, 0.09, reach / 2] as const;
    pieces.push(clay(g, WHITE, at, SMOOTH));
    pieces.push(clay(ball(strip * 0.52, [1, 1.1, 0.28], 0), WHITE, [at[0], 0.0, reach], SMOOTH));
  }
  return join(...pieces);
}

export function shutters(kind: Kind): Clay[] {
  const { w, h, foot } = WINDOW[kind];
  return both(kind, (wall) => bays(kind).flatMap((u) => [-1, 1].flatMap((side) => {
    const x = u + side * (w * 0.75 + 0.022);
    const slats = Array.from({ length: 5 }, (_, i) => clay(block(w * 0.38, 0.015, 0.01, 0.005), WHITE, [x, foot + 0.018 + i * h * 0.18, wall + 0.012], SMOOTH));
    return [clay(block(w * 0.5, h, 0.016, 0.006), '#d9d5cc', [x, foot, wall + 0.006], SMOOTH), ...slats];
  })));
}

export const floorTrim = (kind: Kind): Clay[] => {
  const { w, h, foot, arch } = WINDOW[kind];
  return [ledge(kind, 0), ...both(kind, (wall) => bays(kind).flatMap((u) => windowAt(u, wall, w, h, foot, arch)))];
};
export function groundTrim(kind: Kind, face: 'l' | 'r'): { trim: Clay[]; leaf: Clay[] } {
  const wall = KINDS[kind].width / 2;
  const door = doorway(kind, wall);
  const side = (list: Clay[], right: boolean): Clay[] => (right ? list.map(toRight) : list);
  const plinth = clay(block(KINDS[kind].width + 0.03, 0.05, KINDS[kind].width + 0.03, 0.014), '#cfc2ab', [0, 0, 0]);
  return {
    trim: [plinth, ...side(groundWindows(kind, wall, true), face === 'r'), ...side(groundWindows(kind, wall, false), face === 'l'), ...side(door.frame, face === 'r')],
    leaf: side(door.leaf, face === 'r'),
  };
}

export function wallParts(): Part[] {
  const perKind = (['S', 'M', 'L'] as const).flatMap((kind): Part[] => {
    const wall = [body(kind)];
    const around = [body(kind, 1, -1), body(kind, 1, 1)];
    const dressing = { behind: wall, shadeOn: wall, cast: around };
    return [
      { name: `${kind}-wall`, draw: wall, cast: around },
      ...[1, 2].map((style) => ({ name: `${kind}-tiles-${style}`, draw: azulejo(kind, style), behind: wall, cast: around })),
      { name: `${kind}-trim`, draw: floorTrim(kind), ...dressing },
      { name: `${kind}-shutters`, draw: shutters(kind), behind: [...wall, ...floorTrim(kind)], shadeOn: wall, cast: around },
      ...(['l', 'r'] as const).flatMap((face): Part[] => {
        const { trim, leaf } = groundTrim(kind, face);
        return [
          { name: `${kind}-ground-${face}`, draw: trim, behind: [...wall, ...leaf], shadeOn: wall, cast: [body(kind, 1, 1)] },
          { name: `${kind}-door-${face}`, draw: leaf, behind: [...wall, ...trim], cast: [body(kind, 1, 1)] },
        ];
      }),
    ];
  });
  return [
    ...perKind,
    ...onWall('balcony', balcony),
    ...onWall('veranda', veranda),
    ...onWall('flowers-1', () => flowers('#e2647c')),
    ...onWall('flowers-2', () => flowers('#f0b43c')),
    ...onWall('laundry-1', () => laundry(['#f3efe6', '#7fa6c9', '#e8b04a', '#f3efe6'])),
    ...onWall('laundry-2', () => laundry(['#d9695a', '#f3efe6', '#8fb79b'])),
    ...onWall('laundry-3', () => laundry(['#f3efe6', '#f3efe6', '#e6a3ad', '#5d7fae'])),
    ...onWall('cooler', () => [
      clay(block(0.085, 0.06, 0.045, 0.012), '#eceae4', [0, 0, 0.028], SMOOTH),
      clay(post(0.02, 0.006).rotateX(Math.PI / 2), '#a9adb0', [-0.012, 0.03, 0.049]),
    ]),
    ...onWall('awning-a', () => [awning(0.24, false)], {}, AWNING_HEIGHT - 0.05),
    ...onWall('awning-b', () => [awning(0.24, true)], { shadeOn: [] }),
  ];
}
