// Renders one part at a time to a transparent image: hundreds of soft lights, each with its own
// shadow map, added up. Fixed light list and no randomness, so the same code gives the same image.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TILE_WIDTH } from '../../src/town/view/iso.ts';
import type { Clay } from './geo.ts';
import { DEPTH_FRAGMENT, DEPTH_VERTEX, FRAGMENT, VERTEX } from './shaders.ts';

export interface Part {
  name: string;
  /** What the image shows. */
  draw?: Clay[];
  /** Hides what is behind it and casts shadow, but is not in the image: other parts draw it. */
  behind?: Clay[];
  /** Casts shadow only. */
  cast?: Clay[];
  /** Surfaces that catch the shadow of `draw` (or of `by`), kept in the image as see-through dark. */
  shadeOn?: Clay[];
  by?: Clay[];
  /** Cuts at this distance from the middle on both ground axes, and repeats noise per `period`. */
  clip?: number;
  period?: number;
  /** Fades out over this distance before the cut, to hide where big ground images meet. */
  feather?: number;
  /** Fraction of full resolution; shadows are soft enough for less. */
  scale?: number;
  /** `shadeOn` is open ground, which shades nothing itself. */
  flat?: boolean;
  warp?: number;
}
export interface Shot { name: string; image: ImageData; anchorX: number; anchorY: number; scale: number }

const PIXELS_PER_UNIT = TILE_WIDTH / Math.SQRT2;
const EYE = new THREE.Vector3(1, Math.SQRT2 * Math.tan(Math.PI / 6), 1).normalize();
/** Towards the sun: high, from the lower left of the screen. */
const SUN = new THREE.Vector3(0.16, 1.15, 0.86).normalize();
const SUN_COLOR = [1.0, 0.89, 0.74] as const;
const SKY_COLOR = [0.4, 0.42, 0.47] as const;
const BOUNCE_COLOR = [0.24, 0.21, 0.15] as const;
const SHADOW_MAP = 1024;

interface Light { dir: THREE.Vector3; color: THREE.Vector3; jitter: THREE.Vector2 }

const radical = (i: number, base: number): number => {
  let result = 0;
  for (let f = 1 / base, n = i; n > 0; n = Math.floor(n / base), f /= base) result += f * (n % base);
  return result;
};

/** Sun disc, sky dome and light bounced off the ground, spread evenly by a Halton sequence. */
function lights(samples: number): Light[] {
  const list: Light[] = [];
  const counts = { sun: Math.round(samples * 0.36), sky: Math.round(samples * 0.52), bounce: Math.round(samples * 0.12) };
  const side = new THREE.Vector3().crossVectors(SUN, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(side, SUN);
  const add = (dir: THREE.Vector3, color: readonly [number, number, number], weight: number): void => {
    const i = list.length + 1;
    list.push({
      dir: dir.normalize(),
      color: new THREE.Vector3(...color).multiplyScalar(weight),
      jitter: new THREE.Vector2(radical(i, 5) - 0.5, radical(i, 7) - 0.5),
    });
  };
  for (let i = 1; i <= counts.sun; i += 1) {
    const r = 0.2 * Math.sqrt(radical(i, 2));
    const angle = 2 * Math.PI * radical(i, 3);
    add(SUN.clone().addScaledVector(side, r * Math.cos(angle)).addScaledVector(up, r * Math.sin(angle)), SUN_COLOR, 1 / counts.sun);
  }
  for (const [count, color, sign] of [[counts.sky, SKY_COLOR, 1], [counts.bounce, BOUNCE_COLOR, -1]] as const) {
    for (let i = 1; i <= count; i += 1) {
      const y = radical(i, 2);
      const r = Math.sqrt(1 - y * y);
      const angle = 2 * Math.PI * radical(i, 3);
      add(new THREE.Vector3(r * Math.cos(angle), sign * Math.max(0.03, y), r * Math.sin(angle)), color, 2 / count);
    }
  }
  return list;
}

const ADD = /* glsl */ `
in vec2 vUv; uniform sampler2D image; out vec4 result;
void main() { result = texture(image, vUv); }`;

export class Studio {
  private readonly renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
  private readonly shadow = new THREE.WebGLRenderTarget(SHADOW_MAP, SHADOW_MAP, {
    type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
  });
  private readonly lights: Light[];
  private readonly shared = {
    shadowMap: { value: this.shadow.texture }, lightMatrix: { value: new THREE.Matrix4() },
    lightDir: { value: new THREE.Vector3() }, lightColor: { value: new THREE.Vector3() },
    eye: { value: EYE }, jitter: { value: new THREE.Vector2() },
    clip: { value: 0 }, feather: { value: 0 }, period: { value: 0 }, warp: { value: 0 },
  };
  private readonly depth = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: DEPTH_VERTEX, fragmentShader: DEPTH_FRAGMENT,
    uniforms: { warp: this.shared.warp }, side: THREE.DoubleSide,
  });
  private readonly modes = [0, 1, 2].map((mode) => new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    uniforms: { ...this.shared, mode: { value: mode } }, side: THREE.DoubleSide,
  }));
  private readonly adder = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: ADD, uniforms: { image: { value: null } }, depthTest: false, depthWrite: false,
    transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  }));

  constructor(samples: number) {
    this.lights = lights(samples);
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0, 0);
    if (!this.renderer.extensions.has('EXT_color_buffer_float') || !this.renderer.extensions.has('EXT_float_blend')) {
      throw new Error('The clay studio needs a GPU that can add up float images');
    }
  }

  shoot(part: Part, resolution = 1): Shot {
    const scale = (part.scale ?? 1) * resolution;
    const { draw = [], behind = [], cast = [], shadeOn = [], by = draw } = part;
    const seen = [...draw, ...shadeOn];
    const bounds = screenBounds(seen, PIXELS_PER_UNIT * scale);
    this.shared.clip.value = part.clip ?? 0;
    this.shared.feather.value = part.feather ?? 0;
    this.shared.period.value = part.period ?? 0;
    this.shared.warp.value = part.warp ?? 0.0024;

    const clay = draw.length ? this.expose([[draw, 0], [behind, 2]], [...draw, ...behind, ...cast], bounds, scale) : null;
    let dark: [Float32Array, Float32Array] | null = null;
    if (shadeOn.length) {
      // The caught shadow must not include the ground itself: a wide ground would blur the shadow map.
      const base = [...behind, ...cast, ...(part.flat ? [] : shadeOn)];
      const layers: [Clay[], number][] = [[shadeOn, 1], [behind, 2]];
      dark = [this.expose(layers, [...base, ...by], bounds, scale), this.expose(layers, base, bounds, scale)];
    }
    return trim({ name: part.name, image: develop(bounds, clay, dark), anchorX: -bounds.left, anchorY: -bounds.top, scale: part.scale ?? 1 });
  }

  private expose(layers: [Clay[], number][], casters: Clay[], bounds: Bounds, scale: number): Float32Array {
    const { width, height } = bounds;
    const options = { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    const frame = new THREE.WebGLRenderTarget(width, height, options);
    const sum = new THREE.WebGLRenderTarget(width, height, { ...options, depthBuffer: false });
    const scene = new THREE.Scene();
    for (const [pieces, mode] of layers) if (pieces.length) scene.add(mesh(merge(pieces), this.modes[mode]!));
    const shadowShape = casters.length ? merge(casters) : new THREE.BoxGeometry(0.01, 0.01, 0.01).translate(0, -5, 0);
    const shadowScene = new THREE.Scene().add(mesh(shadowShape, this.depth));
    shadowShape.computeBoundingSphere();
    const { center, radius } = shadowShape.boundingSphere!;
    const reach = radius + 0.1;
    const unit = PIXELS_PER_UNIT * scale;
    const camera = new THREE.OrthographicCamera(0, 1, 0, 1, 0, 40);
    const sun = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 0, 2 * reach);
    const { renderer, shared } = this;
    renderer.setRenderTarget(sum);
    renderer.clear();
    this.adder.frustumCulled = false;
    (this.adder.material as THREE.ShaderMaterial).uniforms.image!.value = frame.texture;

    for (const light of this.lights) {
      sun.position.copy(center).addScaledVector(light.dir, reach);
      sun.up.set(0, Math.abs(light.dir.y) > 0.95 ? 0 : 1, Math.abs(light.dir.y) > 0.95 ? 1 : 0);
      sun.lookAt(center);
      sun.updateMatrixWorld();
      shared.lightMatrix.value.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse);
      shared.lightDir.value.copy(light.dir);
      shared.lightColor.value.copy(light.color);
      shared.jitter.value.copy(light.jitter).multiplyScalar(1 / SHADOW_MAP);
      renderer.setRenderTarget(this.shadow);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear();
      renderer.setClearColor(0, 0);
      renderer.render(shadowScene, sun);

      const dx = light.jitter.x;
      const dy = light.jitter.y;
      camera.left = (bounds.left + dx) / unit;
      camera.right = (bounds.left + width + dx) / unit;
      camera.top = -(bounds.top + dy) / unit;
      camera.bottom = -(bounds.top + height + dy) / unit;
      camera.position.copy(EYE).multiplyScalar(20);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      renderer.setRenderTarget(frame);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(sum);
      renderer.render(this.adder, camera);
    }
    const pixels = new Float32Array(width * height * 4);
    renderer.readRenderTargetPixels(sum, 0, 0, width, height, pixels);
    for (const target of [frame, sum]) target.dispose();
    for (const group of [scene, shadowScene]) group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    for (let i = 3; i < pixels.length; i += 4) pixels[i]! /= this.lights.length;
    return pixels;
  }
}

const merge = (pieces: Clay[]): THREE.BufferGeometry => mergeGeometries(pieces);
function mesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const result = new THREE.Mesh(geometry, material);
  result.frustumCulled = false;
  return result;
}

interface Bounds { left: number; top: number; width: number; height: number }

function screenBounds(pieces: Clay[], unit: number): Bounds {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const piece of pieces) {
    const p = piece.getAttribute('position');
    for (let i = 0; i < p.count; i += 1) {
      const sx = (p.getX(i) - p.getZ(i)) * Math.SQRT1_2 * unit;
      const sy = ((p.getX(i) + p.getZ(i)) * Math.SQRT1_2 * 0.5 - p.getY(i) * Math.cos(Math.PI / 6)) * unit;
      left = Math.min(left, sx); right = Math.max(right, sx);
      top = Math.min(top, sy); bottom = Math.max(bottom, sy);
    }
  }
  left = Math.floor(left) - 4;
  top = Math.floor(top) - 4;
  return { left, top, width: Math.ceil(right) + 4 - left, height: Math.ceil(bottom) + 4 - top };
}

const SHADOW_TINT = [38, 34, 58] as const;
const encode = (v: number): number => {
  // Straight up to 0.8, then a soft shoulder, so bright clay never burns out.
  const c = v < 0.8 ? v : 0.8 + 0.2 * (1 - Math.exp((0.8 - v) / 0.2));
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
};

/** Turns summed light into an image: clay over see-through shadow. */
function develop(bounds: Bounds, clay: Float32Array | null, dark: [Float32Array, Float32Array] | null): ImageData {
  const { width, height } = bounds;
  const image = new ImageData(width, height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = ((height - 1 - y) * width + x) * 4;
      const to = (y * width + x) * 4;
      const alpha = clay ? clay[from + 3]! : 0;
      let shade = 0;
      if (dark) {
        const [withIt, without] = dark;
        const sum = (list: Float32Array): number => list[from]! + list[from + 1]! + list[from + 2]!;
        const cover = without[from + 3]!;
        if (cover > 0) shade = cover * Math.max(0, 0.98 - Math.max(0, sum(withIt) / Math.max(1e-4, sum(without))) ** 0.62);
      }
      const total = alpha + shade * (1 - alpha);
      image.data[to + 3] = 255 * total;
      if (total <= 0) continue;
      for (let c = 0; c < 3; c += 1) {
        const color = clay && alpha > 0 ? encode(clay[from + c]! / alpha) : 0;
        image.data[to + c] = (color * alpha + SHADOW_TINT[c]! * shade * (1 - alpha)) / total;
      }
    }
  }
  return image;
}

/** Cuts away fully transparent borders. */
function trim(shot: Shot): Shot {
  const { width, height, data } = shot.image;
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3]! < 2) continue;
      left = Math.min(left, x); right = Math.max(right, x + 1);
      top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
    }
  }
  if (right <= left) throw new Error(`Part "${shot.name}" rendered empty`);
  const image = new ImageData(right - left, bottom - top);
  for (let y = top; y < bottom; y += 1) {
    image.data.set(data.subarray((y * width + left) * 4, (y * width + right) * 4), (y - top) * image.width * 4);
  }
  return { ...shot, image, anchorX: shot.anchorX - left, anchorY: shot.anchorY - top };
}
