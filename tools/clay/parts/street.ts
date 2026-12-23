// The ground: grass, roads with calcada pavements, plots and squares. Pieces are cut to the tile,
// with a small overlap so no gap shows between neighbours.
import * as THREE from 'three';
import { clay, plate, post, block, sheet, join, type Clay } from '../geo.ts';
import type { Part } from '../studio.ts';

const PAVING = '#e6d8bd';
const PAINT = '#efe7d2';
const KERB = 0.33;
const FAR = 0.9;
const OVERLAP = 0.507;

/** A flat outline on the ground (x, z), raised to `top`. */
function slab(points: readonly (readonly [number, number])[], top: number, round = 0.012, curve?: readonly [number, number]): THREE.BufferGeometry {
  const s = new THREE.Shape();
  points.forEach(([x, z], i) => {
    if (i === 0) s.moveTo(x, -z);
    else if (curve && i === points.length - 1) s.quadraticCurveTo(curve[0], -curve[1], x, -z);
    else s.lineTo(x, -z);
  });
  s.closePath();
  return plate(s, 0.06, round).rotateX(-Math.PI / 2).translate(0, top - 0.06, 0);
}
const rect = (x0: number, z0: number, x1: number, z1: number, top: number, round?: number): THREE.BufferGeometry =>
  slab([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], top, round);

const STONES = { gloss: 0.5, dents: 0.03, pattern: 1 };

/** Bits of a road's name: which neighbours are road. 1 north (-y), 2 east (+x), 4 south, 8 west. */
function road(mask: number): Clay[] {
  const open = [0, 1, 2, 3].map((side) => (mask & (1 << side)) !== 0);
  const pieces: Clay[] = [];
  const spin = (g: THREE.BufferGeometry, side: number): THREE.BufferGeometry => g.rotateY((-side * Math.PI) / 2);
  pieces.push(clay(sheet(2, 2, () => -0.012, 8), '#4c4e58', [0, 0, 0], { gloss: 0.55, dents: 0.035, pigment: 0.16 }));
  const crossing = open.filter(Boolean).length > 2;
  for (let side = 0; side < 4; side += 1) {
    const right = open[(side + 1) % 4]!;
    const left = open[(side + 3) % 4]!;
    if (open[side]) {
      if (right) {
        const c = 0.09;
        const corner = slab([[KERB, -KERB - c], [KERB, -FAR], [0.5, -FAR], [0.5, -0.5], [FAR, -0.5], [FAR, -KERB], [KERB + c, -KERB], [KERB, -KERB - c]], 0.022, 0.012, [KERB, -KERB]);
        pieces.push(clay(spin(corner, side), PAVING, [0, 0, 0], STONES));
      }
      const marks = crossing
        ? [-0.25, -0.125, 0, 0.125, 0.25].map((x) => rect(x - 0.036, -0.485, x + 0.036, -0.355, -0.007, 0.004))
        : [rect(-0.018, -0.37, 0.018, -0.13, -0.007, 0.004)];
      for (const mark of marks) pieces.push(clay(spin(mark, side), PAINT, [0, 0, 0], { pigment: 0.25 }));
    } else {
      pieces.push(clay(spin(rect(left ? -FAR : -0.5, -0.5, right ? FAR : 0.5, -KERB, 0.022), side), PAVING, [0, 0, 0], STONES));
    }
  }
  return pieces;
}

/** Soft lawn, wide enough that its repeat is hard to spot. */
const LAWN = 4;
const grass = (): Clay => clay(sheet(LAWN + 0.2, LAWN + 0.2, () => 0, 40), '#b3bd6c', [0, 0, 0], { gloss: 0.12, dents: 0.028, pigment: 0.2 });

const plot = (size: number, paint: string, finish = {}): Clay =>
  clay(rect(-size / 2, -size / 2, size / 2, size / 2, 0.022, 0.014), paint, [0, 0, 0], { gloss: 0.4, dents: 0.05, ...finish });

/** An unbuilt lot: raked earth, corner posts and a rope. */
function vacant(): Clay[] {
  const e = 0.36;
  const corners = [[-e, -e], [e, -e], [e, e], [-e, e]] as const;
  return [
    plot(0.88, '#d9bd8e', { pigment: 0.25 }),
    ...corners.map(([x, z]) => clay(post(0.017, 0.13), '#a8744b', [x, 0.02, z])),
    ...corners.map(([x, z], i) => {
      const [nx, nz] = corners[(i + 1) % 4]!;
      const [w, d] = [Math.abs(nx - x) || 0.012, Math.abs(nz - z) || 0.012];
      return clay(block(w, 0.012, d, 0.005), '#f3ead8', [(x + nx) / 2, 0.115, (z + nz) / 2]);
    }),
  ];
}

export function streetParts(): Part[] {
  const tile = { clip: OVERLAP, period: 1, warp: 0 };
  return [
    { name: 'grass', draw: [grass()], clip: LAWN / 2 + 0.02, period: LAWN, warp: 0, scale: 0.4 },
    ...Array.from({ length: 15 }, (_, i): Part => ({ name: `road-${i + 1}`, draw: road(i + 1), ...tile })),
    { name: 'plot', draw: [plot(0.94, PAVING, { pattern: 1 })] },
    { name: 'square', draw: [join(plot(1.0, '#ece1ca', { pattern: 2 }))], warp: 0 },
    { name: 'path', draw: [plot(0.3, '#dfcba6')] },
    { name: 'vacant', draw: vacant() },
  ];
}
