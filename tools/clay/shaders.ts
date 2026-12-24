// The clay surface: soft matte colour, a broad sheen, small dents and slightly uneven pigment.
// One light per pass; the studio adds up hundreds of passes.

const NOISE = /* glsl */ `
uniform float period;
float hash(vec3 p) {
  uvec3 q = uvec3(ivec3(p) + 4096);
  uint h = q.x * 1597334677u ^ q.y * 3812015801u ^ q.z * 2798796415u;
  h = (h ^ (h >> 15)) * 2246822519u;
  h = (h ^ (h >> 13)) * 3266489917u;
  return float((h ^ (h >> 16)) & 0xffffffu) / 16777215.0;
}
// Repeats every "period" units on the ground, so ground tiles join without a seam.
float noise(vec3 p, float f) {
  p *= f;
  vec3 i = floor(p), u = fract(p);
  u = u * u * u * (u * (u * 6.0 - 15.0) + 10.0);
  float n = max(1.0, period * f), r = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 o = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    vec3 c = i + o;
    if (period > 0.0) c.xz = mod(c.xz, n);
    vec3 w = mix(1.0 - u, u, o);
    r += hash(c) * w.x * w.y * w.z;
  }
  return r;
}`;

/** Moves whole neighbourhoods together, so touching pieces stay touching. Repeats per floor. */
const WARP = /* glsl */ `
uniform float warp;
vec3 wobble(vec3 p) {
  float a = 6.28318 / 0.34 * p.y;
  return p + warp * vec3(
    sin(a + p.z * 7.0) + sin(p.z * 13.0 + 1.0),
    0.6 * sin(p.x * 11.0 + 2.0) + 0.6 * sin(p.z * 9.0),
    sin(a + p.x * 8.0 + 2.0) + sin(p.x * 12.0));
}`;

export const VERTEX = /* glsl */ `
in vec3 tone;
in vec4 surface;
out vec3 vPos;
out vec3 vNormal;
out vec3 vTone;
out vec4 vSurface;
${WARP}
void main() {
  vPos = position;
  vNormal = normal;
  vTone = tone;
  vSurface = surface;
  gl_Position = projectionMatrix * viewMatrix * vec4(wobble(position), 1.0);
}`;

export const DEPTH_VERTEX = /* glsl */ `
out float vDepth;
${WARP}
void main() {
  gl_Position = projectionMatrix * viewMatrix * vec4(wobble(position), 1.0);
  vDepth = gl_Position.z;
}`;

export const DEPTH_FRAGMENT = /* glsl */ `
in float vDepth;
out vec4 result;
void main() { result = vec4(vDepth, 0.0, 0.0, 1.0); }`;

export const FRAGMENT = /* glsl */ `
in vec3 vPos;
in vec3 vNormal;
in vec3 vTone;
in vec4 vSurface; // gloss, dent strength, pigment variation, pattern
uniform int mode; // 0 clay, 1 light only (for shadows), 2 hides what is behind it
uniform sampler2D shadowMap;
uniform mat4 lightMatrix;
uniform vec3 lightDir;
uniform vec3 lightColor;
uniform vec3 eye;
uniform vec2 jitter;
uniform float clip;
uniform float feather;
out vec4 result;
${NOISE}
${WARP}
float relief(vec3 p) {
  return noise(p + 7.3, 5.0) * 0.6 + noise(p + 3.1, 11.0) * 0.26 + noise(p, 32.0) * 0.035;
}
// Cut stones on the ground: 1 pavement with a wavy dark line and a kerb, 2 square with broad waves.
vec3 pattern(vec3 tone, vec3 p) {
  if (vSurface.w < 0.5) return tone;
  vec2 cell = floor(p.xz / 0.03125) + 0.5;
  vec2 inside = abs(fract(p.xz / 0.03125) - 0.5);
  float joint = smoothstep(0.36, 0.5, max(inside.x, inside.y));
  float speck = hash(vec3(mod(cell, 32.0), 5.0));
  float dark;
  if (vSurface.w < 1.5) {
    bool alongX = abs(p.z) > abs(p.x);
    float rim = 0.5 - max(abs(p.x), abs(p.z));
    float along = alongX ? p.x : p.z;
    dark = 0.75 * smoothstep(0.016, 0.01, abs(rim - 0.07 - 0.02 * sin(along * 25.1327)));
    if (0.5 - max(abs(p.x), abs(p.z)) > 0.142) {
      float slab = abs(fract((abs(p.z) > abs(p.x) ? p.x : p.z) * 8.0) - 0.5);
      return tone * vec3(1.04) * (1.0 - 0.3 * smoothstep(0.45, 0.5, slab));
    }
  } else {
    dark = 0.85 * smoothstep(0.2, 0.32, sin((p.z + 0.055 * sin(p.x * 12.5664)) * 25.1327));
  }
  vec3 stone = mix(tone * (0.9 + 0.16 * speck), vec3(0.2, 0.21, 0.24) * (0.85 + 0.5 * speck), dark * 0.8);
  return stone * (1.0 - 0.28 * joint);
}
void main() {
  if (clip > 0.0 && max(abs(vPos.x), abs(vPos.z)) > clip) discard;
  if (mode == 2) { result = vec4(0.0); return; }
  float edge = feather > 0.0 ? 1.0 - smoothstep(clip - feather, clip, max(abs(vPos.x), abs(vPos.z))) : 1.0;
  vec3 n = normalize(vNormal);
  vec3 smoothN = n;
  float e = 0.012;
  float h = relief(vPos);
  vec3 g = vec3(relief(vPos + vec3(e, 0, 0)), relief(vPos + vec3(0, e, 0)), relief(vPos + vec3(0, 0, e))) - h;
  g /= e;
  n = normalize(n - vSurface.y * (g - dot(g, n) * n));

  vec3 p = wobble(vPos) + smoothN * 0.009;
  vec3 s = (lightMatrix * vec4(p, 1.0)).xyz;
  bool outside = max(max(abs(s.x), abs(s.y)), abs(s.z)) > 1.0;
  float seen = outside || s.z - 0.0015 < texture(shadowMap, s.xy * 0.5 + 0.5 + jitter).r ? 1.0 : 0.0;
  float facing = max(0.0, dot(n, lightDir));
  float lit = seen * max(0.0, (dot(n, lightDir) + 0.12) / 1.12);
  if (mode == 1) { result = vec4(lightColor * lit, 1.0); return; }

  float pigment = noise(vPos + 1.7, 3.0) * 0.65 + noise(vPos + 9.0, 11.0) * 0.35 - 0.5;
  vec3 albedo = pattern(vTone, vPos) * (1.0 + vSurface.z * pigment);
  float rough = mix(0.62, 0.3, vSurface.x);
  float a2 = rough * rough * rough * rough;
  vec3 half_ = normalize(lightDir + eye);
  float nh = max(0.0, dot(n, half_));
  float nv = max(0.05, dot(n, eye));
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float k = rough * rough * 0.5;
  float shape = 1.0 / ((facing * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  float fresnel = 0.045 + 0.955 * pow(1.0 - max(0.0, dot(half_, eye)), 5.0);
  float sheen = a2 / (3.14159 * d * d) * shape * fresnel * 0.25 * 3.14159 * mix(0.6, 1.5, vSurface.x);
  result = vec4(lightColor * (albedo * lit + sheen * facing * seen), 1.0) * edge;
}`;
