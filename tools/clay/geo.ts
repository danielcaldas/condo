// Clay shapes. Three.js axes: x runs down-right on screen, z down-left, y up. One unit is one tile.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

export type Clay = THREE.BufferGeometry;
export type Vec = readonly [number, number, number];
export interface Finish { gloss?: number; dents?: number; pigment?: number; pattern?: number }
export type Paint = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => THREE.ColorRepresentation;

const color = new THREE.Color();

/** Gives a shape its colour and surface, and moves it into place. */
export function clay(shape: THREE.BufferGeometry, paint: string | Paint, at: Vec = [0, 0, 0], finish: Finish = {}): Clay {
  const flat = shape.index ? shape.toNonIndexed() : shape;
  for (const name of Object.keys(flat.attributes)) if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
  flat.translate(...at);
  const p = flat.getAttribute('position');
  const n = flat.getAttribute('normal');
  const tone = new Float32Array(p.count * 3);
  const surface = new Float32Array(p.count * 4);
  const { gloss = 0.45, dents = 0.05, pigment = 0.13, pattern = 0 } = finish;
  for (let i = 0; i < p.count; i += 1) {
    color.set(typeof paint === 'string' ? paint : paint(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)));
    color.toArray(tone, i * 3);
    surface.set([gloss, dents, pigment, pattern], i * 4);
  }
  flat.setAttribute('tone', new THREE.BufferAttribute(tone, 3));
  flat.setAttribute('surface', new THREE.BufferAttribute(surface, 4));
  return flat;
}

/** A block with rounded edges, centred on x and z, standing on y = 0. */
export function block(w: number, h: number, d: number, r = 0.02, step = 0.06): THREE.BufferGeometry {
  const radius = Math.min(r, w / 2, h / 2, d / 2);
  // Grid lines: dense over the rounded edge, sparse in between.
  const lines = (size: number): number[] => {
    const edge = [0, 0.15, 0.32, 0.5, 0.7, 1].map((t) => t * radius);
    const inner = size - 2 * radius;
    const count = Math.max(1, Math.round(inner / step));
    const middle = Array.from({ length: count - 1 }, (_, i) => radius + (inner * (i + 1)) / count);
    return [...edge, ...middle, ...edge.map((e) => size - e).reverse()].map((v) => v - size / 2);
  };
  const half = new THREE.Vector3(w / 2, h / 2, d / 2);
  const core = half.clone().subScalar(radius);
  const sizes = [w, h, d];
  const position: number[] = [];
  const normal: number[] = [];
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const put = (axis: number, sign: number, a: number, b: number): void => {
    p.setComponent(axis, sign * half.getComponent(axis));
    p.setComponent((axis + 1) % 3, a);
    p.setComponent((axis + 2) % 3, b);
    q.copy(p).clamp(core.clone().negate(), core);
    p.sub(q);
    if (p.lengthSq() < 1e-12) p.setComponent(axis, sign);
    p.normalize();
    normal.push(p.x, p.y, p.z);
    q.addScaledVector(p, radius);
    position.push(q.x, q.y + h / 2, q.z);
  };
  for (let axis = 0; axis < 3; axis += 1) {
    const us = lines(sizes[(axis + 1) % 3]!);
    const vs = lines(sizes[(axis + 2) % 3]!);
    for (const sign of [-1, 1]) {
      for (let i = 0; i + 1 < us.length; i += 1) {
        for (let j = 0; j + 1 < vs.length; j += 1) {
          for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]] as const) put(axis, sign, us[a]!, vs[b]!);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}

/** Spins an outline of [radius, height] points; corners are rounded by the curve through them. */
export function turned(outline: readonly (readonly [number, number])[], sides = 28): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(outline.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'chordal');
  return new THREE.LatheGeometry(curve.getPoints(outline.length * 5).map((v) => new THREE.Vector2(Math.max(0, v.x), v.y)), sides);
}

/** A round post with softened rims. */
export function post(radius: number, height: number, sides = 16): THREE.BufferGeometry {
  const e = Math.min(radius, height / 2) * 0.35;
  return turned([[0, 0], [radius - e, 0], [radius, e], [radius, height / 2], [radius, height - e], [radius - e, height], [0, height]], sides);
}

/** A lumpy ball, squashed by `scale`. */
export function ball(radius: number, scale: Vec = [1, 1, 1], lumps = 0.05, seed = 0): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(radius, 9);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) {
    const [x, y, z] = [p.getX(i) / radius, p.getY(i) / radius, p.getZ(i) / radius];
    const k = 1 + lumps * (Math.sin(3.1 * x + seed) * Math.sin(2.7 * y + seed * 2) + 0.6 * Math.sin(4.3 * z + seed * 3 + x));
    p.setXYZ(i, p.getX(i) * k * scale[0], p.getY(i) * k * scale[1], p.getZ(i) * k * scale[2]);
  }
  g.computeVertexNormals();
  return g;
}

/** A flat outline (x, y) pushed out along z, from 0 to `depth`, with a rounded front edge. */
export function plate(shape: THREE.Shape, depth: number, round = 0.008): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - round), bevelThickness: round, bevelSize: round, bevelOffset: -round, bevelSegments: 3, curveSegments: 10,
  });
  g.deleteAttribute('uv');
  return toCreasedNormals(g, 0.9);
}

/** Outline of an opening `w` wide and `h` high with its foot at y = 0; `arch` rounds the top. */
export function opening(w: number, h: number, arch: number, grow = 0): THREE.Shape {
  const s = new THREE.Shape();
  const x = w / 2 + grow;
  const top = h - arch;
  s.moveTo(-x, -grow);
  s.lineTo(x, -grow);
  s.lineTo(x, top);
  if (arch > 0) s.bezierCurveTo(x, top + (arch + grow) * 0.75, x * 0.6, h + grow, 0, h + grow).bezierCurveTo(-x * 0.6, h + grow, -x, top + (arch + grow) * 0.75, -x, top);
  else s.lineTo(x, h + grow).lineTo(-x, h + grow);
  s.closePath();
  return s;
}

/** A surface over the ground: height at each point of a w × d rectangle. */
export function sheet(w: number, d: number, height: (x: number, z: number) => number, steps: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, d, steps, Math.round((steps * d) / w));
  g.deleteAttribute('uv');
  g.rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 1) p.setY(i, height(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  return g;
}

/** A tube through points. */
export function rope(points: readonly Vec[], radius: number): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), points.length * 5, radius, 8);
}

export const join = (...pieces: Clay[]): Clay => mergeGeometries(pieces);
export const move = (piece: Clay, ...by: Vec): Clay => piece.clone().translate(...by);
/** Turns a piece made for the left wall (facing z) into the same piece on the right wall (facing x). */
export const toRight = (piece: Clay): Clay => piece.clone().rotateY(Math.PI / 2);
export const turn = (piece: Clay, angle: number): Clay => piece.clone().rotateY(angle);
export const smoothMin = (values: number[], k: number): number => -k * Math.log(values.reduce((sum, v) => sum + Math.exp(-v / k), 0));
