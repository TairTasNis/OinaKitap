/**
 * Pure WebGL2 3D Classroom & Desk Engine for OinaKitap Gameplay.
 *
 * Features:
 *  - Cozy 3D school classroom (wood plank floor, cream/sage walls, sunlit windows,
 *    ceiling lamps, framed green chalkboard with chalk art, teacher's desk, bookshelf)
 *  - 16 wooden student desks & chairs (4x4 grid), each with a unique seatIndex (0..15)
 *    so every player sits at their own personal desk in the same shared classroom
 *  - Local player's detailed 3D open hardcover book, warm desk lamp, pencil & eraser
 *    placed dynamically at the local player's assigned seat
 *  - Seated 3D classmate models using each player's chosen 3D head shape & color,
 *    expressive two-layer eyes (white sclera, dark pupils & catchlights), and live
 *    smooth head rotation synced to where each player is looking
 */

import {
  createClassroomTextures,
  renderNotebookSpread,
  renderCheatNoteCanvas,
  renderChalkboardCanvas,
  renderChalkboardEndStats,
} from "./classroom-textures.js";
import {
  ClassroomMeshBuilder,
  buildHeadGeometry,
  buildOpenBookBuilders,
} from "./classroom-meshes.js";
import { clamp, lerp, smootherstep } from "../shared/easing.js";

// ---- Minimal Column-Major Mat4 Helpers ----
function m4Identity() {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

function m4Mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    o[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
    o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
    o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return o;
}

function m4Translate(x, y, z) {
  const m = m4Identity();
  m[12] = x; m[13] = y; m[14] = z;
  return m;
}

function m4RotateY(rad) {
  const m = m4Identity();
  const c = Math.cos(rad), s = Math.sin(rad);
  m[0] = c;  m[8] = s;
  m[2] = -s; m[10] = c;
  return m;
}

function m4RotateX(rad) {
  const m = m4Identity();
  const c = Math.cos(rad), s = Math.sin(rad);
  m[5] = c; m[9] = -s;
  m[6] = s; m[10] = c;
  return m;
}

function m4RotateZ(rad) {
  const m = m4Identity();
  const c = Math.cos(rad), s = Math.sin(rad);
  m[0] = c; m[4] = -s;
  m[1] = s; m[5] = c;
  return m;
}

function m4Perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy * 0.5);
  const nf = 1 / (near - far);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) * nf;
  m[11] = -1;
  m[14] = 2 * far * near * nf;
  return m;
}

function m4Ortho(l, r, b, t, n, f) {
  const m = new Float32Array(16);
  m[0] = 2 / (r - l);
  m[5] = 2 / (t - b);
  m[10] = -2 / (f - n);
  m[12] = -(r + l) / (r - l);
  m[13] = -(t + b) / (t - b);
  m[14] = -(f + n) / (f - n);
  m[15] = 1;
  return m;
}

function m4LookAt(eye, tgt, up) {
  let zx = eye[0] - tgt[0], zy = eye[1] - tgt[1], zz = eye[2] - tgt[2];
  let rl = 1 / (Math.hypot(zx, zy, zz) || 1);
  zx *= rl; zy *= rl; zz *= rl;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  rl = 1 / (Math.hypot(xx, xy, xz) || 1);
  xx *= rl; xy *= rl; xz *= rl;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const m = new Float32Array(16);
  m[0] = xx; m[4] = xy; m[8]  = xz; m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  m[1] = yx; m[5] = yy; m[9]  = yz; m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  m[2] = zx; m[6] = zy; m[10] = zz; m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  m[15] = 1;
  return m;
}

function hexToRgbLinear(hex) {
  const clean = String(hex || "#c43e3a").replace("#", "");
  const n = parseInt(clean.length === 3
    ? clean.split("").map((c) => c + c).join("")
    : clean, 16);
  if (Number.isNaN(n)) return [0.75, 0.25, 0.22];
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return [Math.pow(r, 2.0), Math.pow(g, 2.0), Math.pow(b, 2.0)];
}

// ---- Shaders ----
const SHADOW_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uLightVP;
uniform mat4 uModel;
void main() {
  gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
}`;

const SHADOW_FS = `#version 300 es
precision highp float;
void main() {}`;

const MAIN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec2 aUV;
layout(location=3) in float aAO;

uniform mat4 uVP;
uniform mat4 uModel;
uniform mat4 uLightVP;

out vec3 vWorldPos;
out vec3 vNorm;
out vec2 vUV;
out float vAO;
out vec4 vLightPos;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNorm = normalize(mat3(uModel) * aNorm);
  vUV = aUV;
  vAO = aAO;
  vLightPos = uLightVP * wp;
  gl_Position = uVP * wp;
}`;

const MAIN_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNorm;
in vec2 vUV;
in float vAO;
in vec4 vLightPos;

uniform sampler2D uTex;
uniform sampler2D uShadowMap;
uniform sampler2D uNormalMap;
uniform sampler2D uArmMap;
uniform float uUseTex;
uniform float uUseNormalMap;
uniform float uUseArmMap;
uniform float uNormalStrength;
uniform vec3 uColor;
uniform vec2 uUVScale;
uniform float uRoughness;
uniform float uMetallic;
uniform float uEmissive;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uLampPos;

out vec4 fragColor;

const float PI = 3.14159265359;

// 16-tap Poisson disk for crisp soft sunlit window shadows
const vec2 POISSON[16] = vec2[16](
  vec2(-0.94201624, -0.39906216), vec2( 0.94558609, -0.76890725),
  vec2(-0.09418410, -0.92938870), vec2( 0.34495938,  0.29387760),
  vec2(-0.91588581,  0.45771432), vec2(-0.81544232, -0.87912464),
  vec2(-0.38277543,  0.27676845), vec2( 0.97484398,  0.75648379),
  vec2( 0.44323325, -0.97511554), vec2( 0.53742981, -0.47373420),
  vec2(-0.26496911, -0.41893023), vec2( 0.79197514,  0.19090188),
  vec2(-0.24188840,  0.99706507), vec2(-0.81409955,  0.91437590),
  vec2( 0.19984126,  0.78641367), vec2( 0.14383161, -0.14100790)
);

mat3 cotangentFrame(vec3 N, vec3 p, vec2 uv) {
  vec3 dp1 = dFdx(p);
  vec3 dp2 = dFdy(p);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N);
  vec3 dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-8);
  return mat3(T * invmax, B * invmax, N);
}

float computeShadow(vec4 lp, vec3 N, vec3 L) {
  vec3 proj = lp.xyz / lp.w * 0.5 + 0.5;
  if (proj.x < 0.008 || proj.x > 0.992 || proj.y < 0.008 || proj.y > 0.992 || proj.z > 0.996) {
    return 1.0;
  }
  float bias = max(0.0024 * (1.0 - max(dot(N, L), 0.0)), 0.00075);
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float angle = fract(sin(dot(vWorldPos.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.283185;
  float sa = sin(angle), ca = cos(angle);
  mat2 rot = mat2(ca, -sa, sa, ca);
  float vis = 0.0;
  for (int i = 0; i < 16; i++) {
    vec2 ofs = rot * POISSON[i] * texel * 1.9;
    float d = texture(uShadowMap, proj.xy + ofs).r;
    vis += (proj.z - bias <= d) ? 1.0 : 0.0;
  }
  return vis / 16.0;
}

float distributionGGX(vec3 N, vec3 H, float rough) {
  float a = rough * rough;
  float a2 = a * a;
  float ndh = max(dot(N, H), 0.0);
  float denom = (ndh * ndh) * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 0.0001);
}

float geometrySchlickGGX(float ndv, float rough) {
  float r = rough + 1.0;
  float k = (r * r) / 8.0;
  return ndv / max(ndv * (1.0 - k) + k, 0.0001);
}

float geometrySmith(vec3 N, vec3 V, vec3 L, float rough) {
  return geometrySchlickGGX(max(dot(N, V), 0.0), rough) * geometrySchlickGGX(max(dot(N, L), 0.0), rough);
}

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 evalPBRLight(vec3 N, vec3 V, vec3 L, vec3 radiance, vec3 albedo, float rough, float metal, vec3 F0) {
  float ndl = max(dot(N, L), 0.0);
  if (ndl <= 0.0) return vec3(0.0);
  vec3 H = normalize(V + L);
  float D = distributionGGX(N, H, rough);
  float G = geometrySmith(N, V, L, rough);
  vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);
  vec3 spec = (D * G * F) / max(4.0 * max(dot(N, V), 0.001) * ndl, 0.001);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metal);
  return (kD * albedo / PI + spec) * radiance * ndl;
}

void main() {
  vec2 uv = vUV * uUVScale;
  vec3 geomN = normalize(vNorm);
  vec3 V = normalize(uCamPos - vWorldPos);

  vec3 N = geomN;
  if (uUseNormalMap > 0.5) {
    vec3 mapN = texture(uNormalMap, uv).xyz * 2.0 - 1.0;
    mapN.xy *= uNormalStrength;
    mat3 TBN = cotangentFrame(geomN, -V, uv);
    N = normalize(TBN * mapN);
  }

  vec3 albedo = uColor;
  if (uUseTex > 0.5) {
    vec3 ts = texture(uTex, uv).rgb;
    albedo *= pow(ts, vec3(2.2));
  }

  float ao = vAO;
  float rough = uRoughness;
  float metal = uMetallic;
  if (uUseArmMap > 0.5) {
    vec3 arm = texture(uArmMap, uv).rgb;
    ao *= mix(0.45, 1.0, arm.r);
    rough = clamp(mix(uRoughness, arm.g, 0.82), 0.08, 0.98);
    metal = max(uMetallic, arm.b);
  }

  if (uEmissive > 0.01) {
    vec3 em = albedo * (0.42 + uEmissive * 1.45);
    em = (em * (2.51 * em + 0.03)) / (em * (2.43 * em + 0.59) + 0.14);
    em = pow(clamp(em, 0.0, 1.0), vec3(1.0 / 2.2));
    fragColor = vec4(em, 1.0);
    return;
  }

  vec3 F0 = mix(vec3(0.04), albedo, metal);

  // 1. Primary Direct Golden Sunlight streaming through the windows!
  vec3 Lsun = normalize(uSunDir);
  float sh = computeShadow(vLightPos, geomN, Lsun);
  vec3 sunRadiance = vec3(3.15, 2.52, 1.72) * sh;
  vec3 Lo = evalPBRLight(N, V, Lsun, sunRadiance, albedo, rough, metal, F0);

  // 2. Soft Sky Window Fill Light (cool sunlit sky entering from -X windows)
  vec3 winDir = normalize(vec3(-0.88, 0.34, -0.10));
  float winProx = clamp(1.0 - (vWorldPos.x + 5.2) / 11.5, 0.25, 1.0);
  vec3 skyFillRad = vec3(0.62, 0.74, 0.88) * 0.92 * winProx;
  Lo += evalPBRLight(N, V, winDir, skyFillRad, albedo, rough, metal, F0);

  // 3. Warm Sunlit Wood Floor Bounce GI (upward warm bounce light)
  vec3 bounceDir = normalize(vec3(0.25, -0.92, 0.18));
  vec3 bounceRad = vec3(0.55, 0.42, 0.25) * 0.46;
  Lo += evalPBRLight(N, V, bounceDir, bounceRad, albedo, rough, metal, F0);

  // 4. Local Desk Lamp PBR Point Light (warm golden glow onto your open book & desk)
  vec3 toLamp = uLampPos - vWorldPos;
  float dist = length(toLamp);
  vec3 lDir = toLamp / max(dist, 0.001);
  float att = 1.0 / (1.0 + 1.25 * dist * dist);
  vec3 lampRad = vec3(2.45, 1.85, 1.15) * att;
  Lo += evalPBRLight(N, V, lDir, lampRad, albedo, rough, metal, F0);

  // 5. Hemisphere IBL Ambient + Specular Environment Reflection (makes floor, wood & metal shine!)
  float hemi = N.y * 0.5 + 0.5;
  vec3 skyAmb = vec3(0.56, 0.60, 0.64) * 0.68;
  vec3 gndAmb = vec3(0.36, 0.28, 0.19) * 0.62;
  vec3 envDiff = mix(gndAmb, skyAmb, hemi);

  vec3 R = reflect(-V, N);
  float rHemi = R.y * 0.5 + 0.5;
  float windowRefl = pow(max(dot(R, normalize(vec3(-0.92, 0.28, 0.08))), 0.0), mix(18.0, 2.5, rough));
  vec3 envSpecCol = mix(vec3(0.24, 0.19, 0.14), vec3(0.75, 0.84, 0.95), rHemi)
                  + vec3(1.55, 1.28, 0.85) * windowRefl * (1.0 - rough * 0.72);
  vec3 Fenv = fresnelSchlick(max(dot(N, V), 0.0), F0);
  vec3 kDenv = (1.0 - Fenv) * (1.0 - metal);
  vec3 ambient = (kDenv * albedo * envDiff + Fenv * envSpecCol * (1.0 - rough * 0.65) * 0.48) * ao;

  vec3 col = ambient + Lo;

  // Subtle sunlit atmospheric haze across the room
  float camDist = length(uCamPos - vWorldPos);
  float fog = clamp((camDist - 5.6) / 17.5, 0.0, 0.18);
  col = mix(col, vec3(0.68, 0.62, 0.50), fog);

  // ACES Filmic Tone Mapping + Gamma
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}`;

// ---- Outdoor Sky, Bright Sun & Horizon Shader ----
const SKY_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=2) in vec2 aUV;
uniform mat4 uVP;
out vec3 vWorldPos;
out vec2 vUV;
void main() {
  vWorldPos = aPos;
  vUV = aUV;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec2 vUV;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime;
out vec4 fragColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vWorldPos - uCamPos);
  vec3 sunDir = normalize(uSunDir);

  float elev = clamp(dir.y, -0.25, 1.0);
  // Crisp sunny morning sky gradient
  vec3 zenithCol = vec3(0.18, 0.48, 0.86);
  vec3 midSkyCol = vec3(0.46, 0.74, 0.96);
  vec3 horizCol  = vec3(1.02, 0.88, 0.68);
  vec3 sky = mix(horizCol, midSkyCol, smoothstep(-0.02, 0.24, elev));
  sky = mix(sky, zenithCol, smoothstep(0.22, 0.72, elev));

  // Sun disc + layered atmospheric Mie scattering halo
  float sunCos = max(dot(dir, sunDir), 0.0);
  float mieWide = pow(sunCos, 6.0) * 0.55;
  float mieGlow = pow(sunCos, 42.0) * 1.15;
  float sunCorona = pow(sunCos, 240.0) * 2.8;
  float sunDisc = smoothstep(0.9968, 0.9986, sunCos) * 4.5;
  vec3 sunColor = vec3(1.0, 0.93, 0.74);
  sky += vec3(1.0, 0.82, 0.52) * mieWide + sunColor * (mieGlow + sunCorona) + vec3(1.0, 0.98, 0.92) * sunDisc;

  // Soft sunlit drifting clouds above horizon
  if (dir.y > 0.02) {
    vec2 cloudUV = dir.zy / (dir.y + 0.24) * 1.45 + vec2(uTime * 0.012, 0.0);
    float c = fbm(cloudUV * 2.2);
    float cloudMask = smoothstep(0.47, 0.74, c) * smoothstep(0.02, 0.16, dir.y) * smoothstep(0.78, 0.25, dir.y);
    vec3 cloudLit = mix(vec3(0.95, 0.94, 0.92), vec3(1.18, 1.06, 0.84), pow(sunCos, 3.0));
    sky = mix(sky, cloudLit, cloudMask * 0.72);
  }

  // Distant sunlit treeline & green schoolyard hills below horizon
  float hillLine = 0.015 + 0.032 * sin(dir.z * 7.5) + 0.018 * sin(dir.z * 19.0 + 1.4) + 0.012 * noise(vec2(dir.z * 28.0, 2.0));
  if (dir.y < hillLine) {
    float treeTex = noise(vec2(dir.z * 52.0, dir.y * 40.0));
    vec3 foliage = mix(vec3(0.16, 0.30, 0.15), vec3(0.32, 0.48, 0.22), treeTex);
    // Warm sunlit rim on treetops
    float rim = smoothstep(hillLine - 0.03, hillLine, dir.y);
    foliage += vec3(0.35, 0.28, 0.12) * rim * (0.4 + 0.6 * pow(sunCos, 2.0));
    // Atmospheric haze
    sky = mix(foliage, horizCol * 0.82, 0.32);
  }

  // ACES Tone Map
  sky = (sky * (2.51 * sky + 0.03)) / (sky * (2.43 * sky + 0.59) + 0.14);
  sky = pow(clamp(sky, 0.0, 1.0), vec3(1.0 / 2.2));
  fragColor = vec4(sky, 1.0);
}`;

// ---- High-Quality Volumetric Sunbeam (God Rays) Shader ----
const GODRAY_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec2 aUV;
layout(location=3) in float aIntensity;
uniform mat4 uVP;
out vec3 vWorldPos;
out vec3 vNorm;
out vec2 vUV;
out float vIntensity;
void main() {
  vWorldPos = aPos;
  vNorm = normalize(aNorm);
  vUV = aUV;
  vIntensity = aIntensity;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

const GODRAY_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNorm;
in vec2 vUV;
in float vIntensity;
uniform vec3 uCamPos;
uniform float uTime;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 N = normalize(vNorm);

  // Ultra-soft Fresnel edge fade so volumetric shafts never look like flat polygons
  float edgeFade = pow(abs(dot(N, V)), 1.35);

  // Soft fade along length (vUV.y = 0 at window, 1 at floor) & across width (vUV.x = 0..1)
  float lenFade = smoothstep(0.0, 0.09, vUV.y) * pow(1.0 - clamp(vUV.y, 0.0, 1.0), 1.42);
  float sideFade = sin(clamp(vUV.x, 0.0, 1.0) * 3.14159265);
  sideFade = pow(max(sideFade, 0.0), 0.72);

  // Shimmering streaming light striations & subtle floating air density
  float streaks = 0.72 + 0.28 * sin(vUV.x * 22.0 + vWorldPos.z * 3.1 + uTime * 0.22);
  float airNoise = 0.78 + 0.22 * vnoise(vec2(vUV.x * 5.0 + uTime * 0.06, vUV.y * 4.0 - uTime * 0.08));

  // Fade gently if camera is directly inside the beam plane
  float camDist = length(uCamPos - vWorldPos);
  float nearFade = smoothstep(0.32, 1.25, camDist);

  float alpha = edgeFade * lenFade * sideFade * streaks * airNoise * nearFade * vIntensity;
  vec3 rayCol = mix(vec3(1.0, 0.94, 0.76), vec3(1.0, 0.84, 0.56), vUV.y);
  fragColor = vec4(rayCol * alpha, alpha);
}`;

// ---- Floating Sunlit Dust Motes Shader ----
const DUST_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aBasePos;
layout(location=1) in vec3 aSeed;
uniform mat4 uVP;
uniform float uTime;
out float vAlpha;
void main() {
  vec3 p = aBasePos;
  p.x += sin(uTime * (0.28 + aSeed.x * 0.25) + aSeed.y * 6.28) * 0.18;
  p.y += cos(uTime * (0.22 + aSeed.y * 0.20) + aSeed.z * 6.28) * 0.14;
  p.z += sin(uTime * (0.25 + aSeed.z * 0.22) + aSeed.x * 6.28) * 0.16;
  vec4 clip = uVP * vec4(p, 1.0);
  gl_Position = clip;
  float dist = max(clip.w, 0.5);
  gl_PointSize = clamp((16.0 + aSeed.x * 16.0) / dist, 2.0, 9.5);
  float twinkle = 0.45 + 0.55 * sin(uTime * (1.2 + aSeed.y * 1.8) + aSeed.z * 12.0);
  vAlpha = twinkle * smoothstep(9.0, 1.8, dist) * 0.52;
}`;

const DUST_FS = `#version 300 es
precision highp float;
in float vAlpha;
out vec4 fragColor;
void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float r = length(c) * 2.0;
  float glow = pow(clamp(1.0 - r, 0.0, 1.0), 2.2);
  if (glow <= 0.01) discard;
  fragColor = vec4(vec3(1.0, 0.94, 0.74) * glow * vAlpha, glow * vAlpha);
}`;

// ---- Shared Classroom 16-Seat Grid (4 cols x 4 rows) ----
const SEAT_COLS = [-2.85, -0.95, 0.95, 2.85];
const SEAT_ROWS = [-2.9, -1.25, 0.40, 2.05];
const DESK_TOP_Y = 0.74;
const DESK_W = 1.38;
const DESK_D = 0.80;

// Shared seatIndex (0..15) -> (row, col) mapping so every player sits at their
// own unique desk and everyone sees the exact same classroom seating arrangement!
export const SEAT_LAYOUT = [
  { row: 2, col: 1 }, // 0: center-left (2nd row from back)
  { row: 2, col: 2 }, // 1: center-right (right next to seat 0!)
  { row: 1, col: 2 }, // 2: mid-front right
  { row: 1, col: 1 }, // 3: mid-front left
  { row: 2, col: 0 }, // 4: left aisle
  { row: 2, col: 3 }, // 5: right aisle
  { row: 1, col: 0 }, // 6: mid-front far left
  { row: 1, col: 3 }, // 7: mid-front far right
  { row: 3, col: 1 }, // 8: back center-left
  { row: 3, col: 2 }, // 9: back center-right
  { row: 0, col: 1 }, // 10: front row center-left
  { row: 0, col: 2 }, // 11: front row center-right
  { row: 3, col: 0 }, // 12: back left
  { row: 3, col: 3 }, // 13: back right
  { row: 0, col: 0 }, // 14: front left
  { row: 0, col: 3 }, // 15: front right
];

export function getSeatWorldPos(seatIndex) {
  const safe = ((Math.floor(seatIndex) % SEAT_LAYOUT.length) + SEAT_LAYOUT.length) % SEAT_LAYOUT.length;
  const rc = SEAT_LAYOUT[safe];
  return { x: SEAT_COLS[rc.col], z: SEAT_ROWS[rc.row], row: rc.row, col: rc.col };
}

export class ClassroomEngine {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", {
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    if (!gl) throw new Error("WebGL2 is not supported");
    this.gl = gl;

    // Local player's unique seat in the classroom (0..15)
    this.localSeatIndex = 0;
    this.localDeskPos = getSeatWorldPos(0);
    this.deskLampWorldPos = [this.localDeskPos.x + 0.40, DESK_TOP_Y + 0.22, this.localDeskPos.z - 0.12];

    // Camera state
    this.lookAroundTarget = 0; // 0 = Desk/Book only, 1 = Look around classroom
    this.lookAroundProgress = 0;
    this.endBoardTarget = 0; // 1 = Zoom directly onto front chalkboard for end-of-game chalk stats!
    this.endBoardProgress = 0;
    this.mobilePageTarget = 0; // 0 = Left page focus on portrait phone, 1 = Right page focus
    this.mobilePageProgress = 0;
    this.chalkboardHeadHotspots = [];
    this.lookYaw = this.getDefaultLookYaw();
    this.lookPitch = -0.05;
    this.targetYaw = this.lookYaw;
    this.targetPitch = -0.05;

    this._lastVP = m4Identity();
    this._time = 0;

    // 3D Page-Flip state for open notebook on your desk
    this.flipActive = false;
    this.flipProgress = 0;
    this._onFlipComplete = null;

    // 3D Cheat-sheet ("Списать") & Bait ("Байт") leaning & hand-with-note state
    this.cheatTarget = 0;
    this.cheatProgress = 0;
    this.baitTarget = 0;
    this.baitProgress = 0;

    // Remote seated classmates + persistent smooth head-pose interpolation cache
    this.seatedPlayers = [];
    this._poseCache = new Map();

    this._initShaders();
    this._initShadowMap();
    this._initTextures();
    this._initStaticMeshes();
    this._initAtmosphereMeshes();
    this._initDynamicMeshes();
    this.setLocalSeat(0);
  }

  getDefaultLookYaw() {
    const pos = this.localDeskPos;
    const dx = 0 - pos.x;
    const dz = -6.1 - (pos.z + 0.36);
    return clamp(Math.atan2(dx, -dz), -0.65, 0.65);
  }

  setLocalSeat(seatIndex) {
    const safe = typeof seatIndex === "number" && Number.isFinite(seatIndex)
      ? ((Math.floor(seatIndex) % SEAT_LAYOUT.length) + SEAT_LAYOUT.length) % SEAT_LAYOUT.length
      : 0;
    this.localSeatIndex = safe;
    this.localDeskPos = getSeatWorldPos(safe);
    this.deskLampWorldPos = [
      this.localDeskPos.x + 0.40,
      DESK_TOP_Y + 0.22,
      this.localDeskPos.z - 0.12,
    ];
    // Сбрасываем yaw по умолчанию только когда камера полностью опущена в книгу,
    // чтобы обновления Firebase во время возврата из осмотра никогда не сбивали угол головы!
    if (this.lookAroundTarget < 0.5 && this.lookAroundProgress < 0.01) {
      const defYaw = this.getDefaultLookYaw();
      this.lookYaw = defYaw;
      this.targetYaw = defYaw;
    }
  }

  _compile(type, src) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error("Classroom shader error: " + gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  _link(vs, fs) {
    const gl = this.gl;
    const p = gl.createProgram();
    gl.attachShader(p, this._compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, this._compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error("Classroom link error: " + gl.getProgramInfoLog(p));
    }
    return p;
  }

  _initShaders() {
    const gl = this.gl;
    this.shadowProg = this._link(SHADOW_VS, SHADOW_FS);
    this.shadowLoc = {
      uLightVP: gl.getUniformLocation(this.shadowProg, "uLightVP"),
      uModel: gl.getUniformLocation(this.shadowProg, "uModel"),
    };

    this.mainProg = this._link(MAIN_VS, MAIN_FS);
    this.loc = {
      uVP: gl.getUniformLocation(this.mainProg, "uVP"),
      uModel: gl.getUniformLocation(this.mainProg, "uModel"),
      uLightVP: gl.getUniformLocation(this.mainProg, "uLightVP"),
      uTex: gl.getUniformLocation(this.mainProg, "uTex"),
      uShadowMap: gl.getUniformLocation(this.mainProg, "uShadowMap"),
      uNormalMap: gl.getUniformLocation(this.mainProg, "uNormalMap"),
      uArmMap: gl.getUniformLocation(this.mainProg, "uArmMap"),
      uUseTex: gl.getUniformLocation(this.mainProg, "uUseTex"),
      uUseNormalMap: gl.getUniformLocation(this.mainProg, "uUseNormalMap"),
      uUseArmMap: gl.getUniformLocation(this.mainProg, "uUseArmMap"),
      uNormalStrength: gl.getUniformLocation(this.mainProg, "uNormalStrength"),
      uColor: gl.getUniformLocation(this.mainProg, "uColor"),
      uUVScale: gl.getUniformLocation(this.mainProg, "uUVScale"),
      uRoughness: gl.getUniformLocation(this.mainProg, "uRoughness"),
      uMetallic: gl.getUniformLocation(this.mainProg, "uMetallic"),
      uEmissive: gl.getUniformLocation(this.mainProg, "uEmissive"),
      uCamPos: gl.getUniformLocation(this.mainProg, "uCamPos"),
      uSunDir: gl.getUniformLocation(this.mainProg, "uSunDir"),
      uLampPos: gl.getUniformLocation(this.mainProg, "uLampPos"),
    };

    this.skyProg = this._link(SKY_VS, SKY_FS);
    this.skyLoc = {
      uVP: gl.getUniformLocation(this.skyProg, "uVP"),
      uCamPos: gl.getUniformLocation(this.skyProg, "uCamPos"),
      uSunDir: gl.getUniformLocation(this.skyProg, "uSunDir"),
      uTime: gl.getUniformLocation(this.skyProg, "uTime"),
    };

    this.godrayProg = this._link(GODRAY_VS, GODRAY_FS);
    this.godrayLoc = {
      uVP: gl.getUniformLocation(this.godrayProg, "uVP"),
      uCamPos: gl.getUniformLocation(this.godrayProg, "uCamPos"),
      uTime: gl.getUniformLocation(this.godrayProg, "uTime"),
    };

    this.dustProg = this._link(DUST_VS, DUST_FS);
    this.dustLoc = {
      uVP: gl.getUniformLocation(this.dustProg, "uVP"),
      uTime: gl.getUniformLocation(this.dustProg, "uTime"),
    };
  }

  _initShadowMap() {
    const gl = this.gl;
    const isMobile =
      typeof window !== "undefined" &&
      (window.innerWidth <= 820 || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches));
    this.isMobile = isMobile;
    this.shadowSize = isMobile ? 1024 : 2048;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24,
      this.shadowSize, this.shadowSize, 0,
      gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Golden-hour / bright morning sun positioned directly visible through the upper classroom windows!
    this.sunDir = [-0.89, 0.32, -0.32];
    const sl = Math.hypot(...this.sunDir);
    this.sunDir = this.sunDir.map((v) => v / sl);
    const lightEye = [this.sunDir[0] * 12.5, this.sunDir[1] * 12.5 + 1.5, this.sunDir[2] * 12.5 - 0.6];
    const lv = m4LookAt(lightEye, [0, 0.9, -0.6], [0, 1, 0]);
    const lp = m4Ortho(-8.2, 8.2, -6.8, 6.8, 1.0, 26.0);
    this.lightVP = m4Mul(lp, lv);
  }

  _uploadTexture(canvas, repeat = false) {
    const gl = this.gl;
    if (this._anisoExt === undefined) {
      this._anisoExt =
        gl.getExtension("EXT_texture_filter_anisotropic") ||
        gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic") ||
        gl.getExtension("MOZ_EXT_texture_filter_anisotropic") ||
        null;
      this._maxAniso = this._anisoExt
        ? Math.min(16, gl.getParameter(this._anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4)
        : 1;
    }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    if (this._anisoExt) {
      gl.texParameterf(gl.TEXTURE_2D, this._anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, this._maxAniso);
    }
    return t;
  }

  _initTextures() {
    const raw = createClassroomTextures();
    this.chalkboardCanvas = raw.chalkboard;
    this.pageLeftCanvas = raw.pageLeft;
    this.pageRightCanvas = raw.pageRight;
    this.cheatNoteCanvas = raw.cheatNote;

    // Extra offscreen canvases for seamless 3D page-flip front/back faces
    this.flipFrontCanvas = document.createElement("canvas");
    this.flipFrontCanvas.width = raw.pageRight.width;
    this.flipFrontCanvas.height = raw.pageRight.height;
    this.flipFrontCanvas.getContext("2d").drawImage(raw.pageRight, 0, 0);

    this.flipBackCanvas = document.createElement("canvas");
    this.flipBackCanvas.width = raw.pageLeft.width;
    this.flipBackCanvas.height = raw.pageLeft.height;
    this.flipBackCanvas.getContext("2d").drawImage(raw.pageLeft, 0, 0);

    this.tex = {
      deskTop: this._uploadTexture(raw.deskTop, false),
      oak: this._uploadTexture(raw.oak, true),
      floor: this._uploadTexture(raw.floor, true),
      chalkboard: this._uploadTexture(raw.chalkboard, false),
      wall: this._uploadTexture(raw.wall, true),
      pageLeft: this._uploadTexture(raw.pageLeft, false),
      pageRight: this._uploadTexture(raw.pageRight, false),
      flipFront: this._uploadTexture(this.flipFrontCanvas, false),
      flipBack: this._uploadTexture(this.flipBackCanvas, false),
      cheatNote: this._uploadTexture(this.cheatNoteCanvas, false),
      // Procedural PBR Normal + ARM (AO/Roughness/Metallic) maps
      floorNormal: this._uploadTexture(raw.pbr.floor.normal, true),
      floorArm: this._uploadTexture(raw.pbr.floor.arm, true),
      deskTopNormal: this._uploadTexture(raw.pbr.deskTop.normal, false),
      deskTopArm: this._uploadTexture(raw.pbr.deskTop.arm, false),
      oakNormal: this._uploadTexture(raw.pbr.oak.normal, true),
      oakArm: this._uploadTexture(raw.pbr.oak.arm, true),
      wallNormal: this._uploadTexture(raw.pbr.wall.normal, true),
      wallArm: this._uploadTexture(raw.pbr.wall.arm, true),
      chalkboardNormal: this._uploadTexture(raw.pbr.chalkboard.normal, false),
      chalkboardArm: this._uploadTexture(raw.pbr.chalkboard.arm, false),
    };
  }

  _uploadCanvasToTex(texObj, canvas) {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.bindTexture(gl.TEXTURE_2D, texObj);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /**
   * Мгновенно обновляет обе страницы 3D-тетради через texSubImage2D (<3 мс).
   * Если в этот момент идёт 3D-перелистывание, обновляет будущую левую (flipBack) и новую правую.
   */
  updateNotebookPages(opts) {
    if (this.flipActive) {
      renderNotebookSpread(this.flipBackCanvas, this.pageRightCanvas, opts);
      this._uploadCanvasToTex(this.tex.flipBack, this.flipBackCanvas);
      this._uploadCanvasToTex(this.tex.pageRight, this.pageRightCanvas);
      return;
    }
    renderNotebookSpread(this.pageLeftCanvas, this.pageRightCanvas, opts);
    this._uploadCanvasToTex(this.tex.pageLeft, this.pageLeftCanvas);
    this._uploadCanvasToTex(this.tex.pageRight, this.pageRightCanvas);
  }

  /**
   * Запускает плавное 3D-перелистывание страницы справа налево к новому развороту.
   */
  triggerPageFlip(nextSpreadOpts, onComplete = null) {
    // 1. Текущая правая страница становится лицевой стороной переворачиваемого листа
    this.flipFrontCanvas.getContext("2d").drawImage(this.pageRightCanvas, 0, 0);
    this._uploadCanvasToTex(this.tex.flipFront, this.flipFrontCanvas);

    // 2. Новый разворот: левая страница рисуется на оборот листа (flipBack),
    //    а правая сразу ложится под лист (pageRight), открываясь по мере переворота!
    renderNotebookSpread(this.flipBackCanvas, this.pageRightCanvas, nextSpreadOpts);
    this._uploadCanvasToTex(this.tex.flipBack, this.flipBackCanvas);
    this._uploadCanvasToTex(this.tex.pageRight, this.pageRightCanvas);

    this.flipActive = true;
    this.flipProgress = 0;
    this._onFlipComplete = onComplete;
  }

  /**
   * Обновляет текст бумажной шпаргалки, которую игрок держит в 3D-руке.
   */
  updateCheatNote(opts) {
    renderCheatNoteCanvas(this.cheatNoteCanvas, opts);
    this._uploadCanvasToTex(this.tex.cheatNote, this.cheatNoteCanvas);
  }

  /**
   * Обновляет надписи мелом на 3D-доске в классе (текущий раунд и активные модификаторы).
   */
  updateChalkboard(opts) {
    this.chalkboardHeadHotspots = [];
    renderChalkboardCanvas(this.chalkboardCanvas, opts);
    this._uploadCanvasToTex(this.tex.chalkboard, this.chalkboardCanvas);
  }

  /**
   * Рисует финальную меловую статистику прямо на 3D-доске (2048x1024)
   * и сохраняет UV-хитбоксы всех голов для наведения мышкой!
   */
  updateChalkboardEndStats(statsPayload) {
    this.chalkboardHeadHotspots = renderChalkboardEndStats(this.chalkboardCanvas, statsPayload) || [];
    this._uploadCanvasToTex(this.tex.chalkboard, this.chalkboardCanvas);
  }

  setEndBoardFocus(enabled) {
    this.endBoardTarget = enabled ? 1 : 0;
  }

  setMobilePageFocus(side, instant = false) {
    this.mobilePageTarget = side === "right" ? 1 : 0;
    if (instant) {
      this.mobilePageProgress = this.mobilePageTarget;
    }
  }

  projectChalkboardUV(u, v) {
    const bw = 4.9, bh = 1.68, by = 1.78, bz = -6.2 + 0.06;
    const wx = -bw * 0.5 + u * bw;
    const wy = by + bh * 0.5 - v * bh;
    return this.projectWorldPoint(wx, wy, bz);
  }

  pickChalkboardHeadAtScreenPoint(clientX, clientY) {
    if (this.endBoardProgress < 0.65 || !this.chalkboardHeadHotspots.length) return null;
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;

    let best = null;
    let bestDist = Infinity;
    for (const hs of this.chalkboardHeadHotspots) {
      const center = this.projectChalkboardUV(hs.u, hs.v);
      if (!center.visible) continue;
      const edge = this.projectChalkboardUV(hs.u + hs.rU, hs.v);
      const radiusPx = Math.max(12, Math.abs(edge.x - center.x) + 4);
      const d = Math.hypot(px - center.x, py - center.y);
      if (d <= radiusPx && d < bestDist) {
        bestDist = d;
        best = {
          ...hs,
          screenX: rect.left + center.x,
          screenY: rect.top + center.y - radiusPx * 0.85,
        };
      }
    }
    return best;
  }

  setCheating(flag) {
    this.cheatTarget = flag ? 1 : 0;
    if (flag) this.baitTarget = 0;
  }

  setBaiting(flag) {
    this.baitTarget = flag ? 1 : 0;
    if (flag) this.cheatTarget = 0;
  }

  _uploadMesh(builder) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(builder.verts), gl.STATIC_DRAW);

    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    const idxArr = builder.vCount > 65535
      ? new Uint32Array(builder.indices)
      : new Uint16Array(builder.indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxArr, gl.STATIC_DRAW);

    const stride = 9 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 6 * 4);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 8 * 4);

    gl.bindVertexArray(null);
    return {
      vao,
      count: builder.indices.length,
      indexType: builder.vCount > 65535 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    };
  }

  _initStaticMeshes() {
    const drawList = [];
    const push = (builder, opts) => {
      if (builder.indices.length === 0) return;
      drawList.push({
        mesh: this._uploadMesh(builder),
        model: opts.model || m4Identity(),
        tex: opts.tex || null,
        normalMap: opts.normalMap || null,
        armMap: opts.armMap || null,
        normalStrength: opts.normalStrength ?? 1.0,
        color: opts.color || [1, 1, 1],
        uvScale: opts.uvScale || [1, 1],
        roughness: opts.roughness ?? 0.78,
        metallic: opts.metallic ?? 0.0,
        emissive: opts.emissive ?? 0,
        castShadow: opts.castShadow !== false,
      });
    };

    const W = 5.2;
    const Z0 = -6.2;
    const Z1 = 5.0;
    const H = 3.65;

    // 1. Floor (PBR varnished wood planks with normal relief & specular sheen)
    const floorB = new ClassroomMeshBuilder();
    floorB.addFlatQuad([-W, 0, Z0], [W, 0, Z0], [W, 0, Z1], [-W, 0, Z1], [0, 0], [1, 0], [1, 1], [0, 1], 1.0);
    push(floorB, {
      tex: this.tex.floor,
      normalMap: this.tex.floorNormal,
      armMap: this.tex.floorArm,
      normalStrength: 1.35,
      uvScale: [6, 6],
      roughness: 0.42,
      castShadow: false,
    });

    // 2. Ceiling
    const ceilB = new ClassroomMeshBuilder();
    ceilB.addFlatQuad([-W, H, Z1], [W, H, Z1], [W, H, Z0], [-W, H, Z0], [0, 0], [1, 0], [1, 1], [0, 1], 0.96);
    push(ceilB, { color: [0.90, 0.87, 0.80], roughness: 0.92, castShadow: false });

    // 3. Front, Back & Right Walls (solid)
    const wallsB = new ClassroomMeshBuilder();
    wallsB.addFlatQuad([-W, H, Z0], [W, H, Z0], [W, 0, Z0], [-W, 0, Z0], [0, 0], [3, 0], [3, 1], [0, 1], 0.98);
    wallsB.addFlatQuad([W, H, Z1], [-W, H, Z1], [-W, 0, Z1], [W, 0, Z1], [0, 0], [3, 0], [3, 1], [0, 1], 0.95);
    wallsB.addFlatQuad([W, H, Z0], [W, H, Z1], [W, 0, Z1], [W, 0, Z0], [0, 0], [3.5, 0], [3.5, 1], [0, 1], 0.96);
    push(wallsB, {
      tex: this.tex.wall,
      normalMap: this.tex.wallNormal,
      armMap: this.tex.wallArm,
      normalStrength: 1.05,
      uvScale: [1, 1],
      roughness: 0.84,
      castShadow: false,
    });

    // 4. Left Wall (-X) WITH REAL ARCHITECTURAL WINDOW CUTOUTS so outdoor Sun & Sky shine directly through!
    const winCenters = [-3.9, -0.9, 2.1];
    const winHalfW = 0.95;
    const winBotY = 1.08;
    const winTopY = 2.86;
    const wallT = 0.24; // deep recessed window thickness
    const leftWallB = new ClassroomMeshBuilder();

    const addLeftWallSeg = (za, zb, ya, yb) => {
      if (zb - za < 0.01 || yb - ya < 0.01) return;
      const u0 = (za - Z0) / (Z1 - Z0) * 3.5;
      const u1 = (zb - Z0) / (Z1 - Z0) * 3.5;
      const v0 = 1 - yb / H;
      const v1 = 1 - ya / H;
      // Inner classroom face (+X normal)
      leftWallB.addFlatQuad(
        [-W, yb, zb], [-W, yb, za], [-W, ya, za], [-W, ya, zb],
        [u1, v0], [u0, v0], [u0, v1], [u1, v1], 0.96
      );
      // Outer shadow-casting blocker slab (-X face so sun shadow map cleanly carves window light patches!)
      leftWallB.addBox(-W - wallT * 0.52, (ya + yb) * 0.5, (za + zb) * 0.5, wallT, yb - ya, zb - za, 0.92);
    };

    // Full bottom apron below windows & top header above windows
    addLeftWallSeg(Z0, Z1, 0, winBotY);
    addLeftWallSeg(Z0, Z1, winTopY, H);
    // Vertical pillars between & around windows
    let zCursor = Z0;
    for (const wz of winCenters) {
      addLeftWallSeg(zCursor, wz - winHalfW, winBotY, winTopY);
      zCursor = wz + winHalfW;
    }
    addLeftWallSeg(zCursor, Z1, winBotY, winTopY);

    push(leftWallB, {
      tex: this.tex.wall,
      normalMap: this.tex.wallNormal,
      armMap: this.tex.wallArm,
      normalStrength: 1.05,
      uvScale: [1, 1],
      roughness: 0.82,
      castShadow: true,
    });

    // Recessed Window Frames, Deep Sills & Shadow-Casting Mullions
    const winFrameB = new ClassroomMeshBuilder();
    for (const wz of winCenters) {
      // Deep painted wooden sill & recessed jamb surround
      winFrameB.addBox(-W - 0.06, winTopY + 0.03, wz, wallT + 0.14, 0.09, winHalfW * 2 + 0.18);
      winFrameB.addBox(-W - 0.02, winBotY - 0.03, wz, wallT + 0.24, 0.09, winHalfW * 2 + 0.26);
      winFrameB.addBox(-W - 0.06, (winBotY + winTopY) * 0.5, wz - winHalfW - 0.03, wallT + 0.12, winTopY - winBotY + 0.06, 0.09);
      winFrameB.addBox(-W - 0.06, (winBotY + winTopY) * 0.5, wz + winHalfW + 0.03, wallT + 0.12, winTopY - winBotY + 0.06, 0.09);
      // Center vertical & horizontal mullions (cast authentic window cross shadows!)
      winFrameB.addBox(-W - 0.08, (winBotY + winTopY) * 0.5, wz, 0.07, winTopY - winBotY, 0.055);
      winFrameB.addBox(-W - 0.08, 2.22, wz, 0.07, 0.055, winHalfW * 2);
    }
    push(winFrameB, { color: [0.92, 0.89, 0.82], roughness: 0.42, castShadow: true });

    // 5. Front Chalkboard (HD 2048x1024 + Slate PBR Normal/ARM) + Oak Frame + Chalk Tray + Teacher Desk + Bookshelf + Clock
    const boardSurfB = new ClassroomMeshBuilder();
    const bw = 4.9, bh = 1.68, by = 1.78, bz = Z0 + 0.06;
    boardSurfB.addFlatQuad(
      [-bw * 0.5, by + bh * 0.5, bz],
      [bw * 0.5, by + bh * 0.5, bz],
      [bw * 0.5, by - bh * 0.5, bz],
      [-bw * 0.5, by - bh * 0.5, bz],
      [0, 0], [1, 0], [1, 1], [0, 1], 1.0
    );
    push(boardSurfB, {
      tex: this.tex.chalkboard,
      normalMap: this.tex.chalkboardNormal,
      armMap: this.tex.chalkboardArm,
      normalStrength: 0.45,
      roughness: 0.82,
      castShadow: false,
    });

    const oakPropsB = new ClassroomMeshBuilder();
    oakPropsB.addBox(0, by + bh * 0.5 + 0.045, bz - 0.01, bw + 0.18, 0.09, 0.08);
    oakPropsB.addBox(0, by - bh * 0.5 - 0.045, bz + 0.04, bw + 0.22, 0.09, 0.18);
    oakPropsB.addBox(-bw * 0.5 - 0.045, by, bz - 0.01, 0.09, bh, 0.08);
    oakPropsB.addBox(bw * 0.5 + 0.045, by, bz - 0.01, 0.09, bh, 0.08);

    // Baseboards
    oakPropsB.addBox(0, 0.06, Z0 + 0.02, W * 2, 0.12, 0.04);
    oakPropsB.addBox(0, 0.06, Z1 - 0.02, W * 2, 0.12, 0.04);
    oakPropsB.addBox(W - 0.02, 0.06, (Z0 + Z1) * 0.5, 0.04, 0.12, Z1 - Z0);
    oakPropsB.addBox(-W + 0.02, 0.06, (Z0 + Z1) * 0.5, 0.04, 0.12, Z1 - Z0);

    // Teacher's Desk
    const tx = 2.65, tz = -4.65;
    oakPropsB.addBox(tx, 0.77, tz, 1.55, 0.06, 0.80);
    oakPropsB.addBox(tx - 0.68, 0.37, tz, 0.08, 0.74, 0.72);
    oakPropsB.addBox(tx + 0.52, 0.37, tz, 0.42, 0.74, 0.72);
    oakPropsB.addBox(tx - 0.08, 0.46, tz - 0.34, 1.15, 0.52, 0.04);

    // Bookshelf against right wall (+X) with colorful books
    const bx = W - 0.24, bz2 = -1.6;
    oakPropsB.addBox(bx + 0.14, 0.95, bz2, 0.08, 1.90, 1.55);
    oakPropsB.addBox(bx, 0.95, bz2 - 0.74, 0.36, 1.90, 0.07);
    oakPropsB.addBox(bx, 0.95, bz2 + 0.74, 0.36, 1.90, 0.07);
    for (const sy of [0.06, 0.54, 1.00, 1.46, 1.88]) {
      oakPropsB.addBox(bx, sy, bz2, 0.36, 0.05, 1.52);
    }
    const shelfBooksA = new ClassroomMeshBuilder();
    const shelfBooksB = new ClassroomMeshBuilder();
    for (const sy of [0.565, 1.025, 1.485]) {
      for (let k = 0; k < 7; k++) {
        const bHeight = 0.24 + ((k * 37) % 10) * 0.008;
        const zOff = bz2 - 0.56 + k * 0.17;
        (k % 2 === 0 ? shelfBooksA : shelfBooksB).addBox(bx - 0.02, sy + bHeight * 0.5, zOff, 0.22, bHeight, 0.09);
      }
    }
    push(shelfBooksA, { color: [0.22, 0.07, 0.07], roughness: 0.78 });
    push(shelfBooksB, { color: [0.09, 0.19, 0.28], roughness: 0.78 });

    // Chalk sticks & sponge
    const chalkB = new ClassroomMeshBuilder();
    chalkB.addBox(-0.65, by - bh * 0.5 + 0.015, bz + 0.08, 0.11, 0.022, 0.022);
    chalkB.addBox(-0.48, by - bh * 0.5 + 0.015, bz + 0.09, 0.09, 0.022, 0.022);
    push(chalkB, { color: [0.92, 0.92, 0.88], roughness: 0.9 });

    const spongeB = new ClassroomMeshBuilder();
    spongeB.addBox(0.55, by - bh * 0.5 + 0.028, bz + 0.08, 0.16, 0.055, 0.075);
    push(spongeB, { color: [0.22, 0.20, 0.19], roughness: 0.92 });

    // Wall Clock + hands
    const clockRimB = new ClassroomMeshBuilder();
    clockRimB.addCylinder(0, 0, 0.05, 0, 0.25, 0.25, 20);
    const clockMat = m4Mul(m4Translate(0, 3.04, Z0 + 0.03), m4RotateX(Math.PI * 0.5));
    push(clockRimB, { model: clockMat, color: [0.28, 0.18, 0.10], roughness: 0.65, castShadow: false });
    const clockFaceB = new ClassroomMeshBuilder();
    clockFaceB.addCylinder(0, 0.051, 0.056, 0, 0.21, 0.21, 20);
    push(clockFaceB, { model: clockMat, color: [0.95, 0.93, 0.86], roughness: 0.85, castShadow: false });
    const clockHandsB = new ClassroomMeshBuilder();
    clockHandsB.addBox(0, 3.095, Z0 + 0.092, 0.016, 0.13, 0.008);
    clockHandsB.addBox(0.052, 3.04, Z0 + 0.092, 0.10, 0.016, 0.008);
    push(clockHandsB, { color: [0.08, 0.07, 0.06], roughness: 0.5, castShadow: false });

    // Ceiling Lamps (2x3)
    const lampFixtureB = new ClassroomMeshBuilder();
    const lampGlowB = new ClassroomMeshBuilder();
    for (const lx of [-2.1, 2.1]) {
      for (const lz of [-3.6, -0.8, 2.0]) {
        lampFixtureB.addBox(lx, H - 0.08, lz, 0.14, 0.16, 0.98);
        lampGlowB.addBox(lx, H - 0.17, lz, 0.12, 0.03, 0.92);
      }
    }
    push(lampFixtureB, { color: [0.28, 0.27, 0.25], roughness: 0.55, castShadow: false });
    push(lampGlowB, { color: [1.0, 0.96, 0.84], emissive: 0.95, castShadow: false });

    // 6. All 16 Uniform Student Desks + Chair Bases (so ANY seatIndex can be local player's desk!)
    const deskTopsB = new ClassroomMeshBuilder();
    const deskMetalB = new ClassroomMeshBuilder();

    for (let i = 0; i < SEAT_LAYOUT.length; i++) {
      const { x, z } = getSeatWorldPos(i);
      deskTopsB.addBox(x, DESK_TOP_Y - 0.02, z, DESK_W, 0.04, DESK_D, 1.0);
      oakPropsB.addBox(x, DESK_TOP_Y - 0.095, z - 0.04, DESK_W - 0.12, 0.11, DESK_D - 0.16, 0.9);

      const lx0 = x - DESK_W * 0.44, lx1 = x + DESK_W * 0.44;
      const lz0 = z - DESK_D * 0.38, lz1 = z + DESK_D * 0.38;
      deskMetalB.addBox(lx0, 0.36, lz0, 0.045, 0.72, 0.045);
      deskMetalB.addBox(lx1, 0.36, lz0, 0.045, 0.72, 0.045);
      deskMetalB.addBox(lx0, 0.36, lz1, 0.045, 0.72, 0.045);
      deskMetalB.addBox(lx1, 0.36, lz1, 0.045, 0.72, 0.045);
      deskMetalB.addBox(x, 0.18, lz0, DESK_W * 0.86, 0.032, 0.032);

      // Chair seat + lower legs (backrest rendered dynamically for non-local seats)
      const cz = z + 0.44;
      oakPropsB.addBox(x, 0.44, cz, 0.44, 0.035, 0.42);
      deskMetalB.addBox(x - 0.19, 0.22, cz - 0.18, 0.032, 0.44, 0.032);
      deskMetalB.addBox(x + 0.19, 0.22, cz - 0.18, 0.032, 0.44, 0.032);
      deskMetalB.addBox(x - 0.19, 0.22, cz + 0.18, 0.032, 0.44, 0.032);
      deskMetalB.addBox(x + 0.19, 0.22, cz + 0.18, 0.032, 0.44, 0.032);
    }

    push(deskTopsB, {
      tex: this.tex.deskTop,
      normalMap: this.tex.deskTopNormal,
      armMap: this.tex.deskTopArm,
      normalStrength: 1.0,
      roughness: 0.44,
    });
    push(oakPropsB, {
      tex: this.tex.oak,
      normalMap: this.tex.oakNormal,
      armMap: this.tex.oakArm,
      normalStrength: 1.15,
      uvScale: [1, 1],
      roughness: 0.48,
    });
    push(deskMetalB, { color: [0.16, 0.17, 0.20], roughness: 0.30, metallic: 0.82 });

    this.staticDrawList = drawList;
  }

  _initAtmosphereMeshes() {
    const gl = this.gl;

    // 1. Outdoor Panoramic Sky & Bright Sun Backdrop outside the left (-X) windows
    const skyB = new ClassroomMeshBuilder();
    skyB.addFlatQuad(
      [-22, 19, 26], [-22, 19, -26], [-22, -6, -26], [-22, -6, 26],
      [0, 0], [1, 0], [1, 1], [0, 1], 1.0
    );
    // Side return panels so wide angles through windows never see void
    skyB.addFlatQuad(
      [-22, 19, -26], [-5.2, 19, -26], [-5.2, -6, -26], [-22, -6, -26],
      [0, 0], [1, 0], [1, 1], [0, 1], 1.0
    );
    skyB.addFlatQuad(
      [-5.2, 19, 26], [-22, 19, 26], [-22, -6, 26], [-5.2, -6, 26],
      [0, 0], [1, 0], [1, 1], [0, 1], 1.0
    );
    this.skyMesh = this._uploadMesh(skyB);

    // 2. High-Quality Volumetric Sunbeam (God Ray) Light Shafts streaming from each window pane!
    // Direction of incoming light ray = -sunDir
    const rayDir = [-this.sunDir[0], -this.sunDir[1], -this.sunDir[2]];
    const godrayB = new ClassroomMeshBuilder();
    const W = 5.2;
    const winCenters = [-3.9, -0.9, 2.1];

    const addBeamQuad = (p0, p1, p2, p3, intensity) => {
      // Computes normal perpendicular to beam sheet so Fresnel fade works smoothly from all angles
      const e1x = p3[0] - p0[0], e1y = p3[1] - p0[1], e1z = p3[2] - p0[2];
      const e2x = p1[0] - p0[0], e2y = p1[1] - p0[1], e2z = p1[2] - p0[2];
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const i0 = godrayB.addVertex(p0[0], p0[1], p0[2], nx, ny, nz, 0, 0, intensity);
      const i1 = godrayB.addVertex(p1[0], p1[1], p1[2], nx, ny, nz, 1, 0, intensity);
      const i2 = godrayB.addVertex(p2[0], p2[1], p2[2], nx, ny, nz, 1, 1, intensity);
      const i3 = godrayB.addVertex(p3[0], p3[1], p3[2], nx, ny, nz, 0, 1, intensity);
      godrayB.addQuad(i0, i1, i2, i3);
    };

    const projectAlongRay = (p, len) => [
      p[0] + rayDir[0] * len,
      Math.max(0.02, p[1] + rayDir[1] * len),
      p[2] + rayDir[2] * len,
    ];

    for (const wz of winCenters) {
      const len = 6.2;
      const xStart = -W + 0.04;
      // Layered criss-cross volumetric light sheets inside each window beam for rich 3D volume from every angle
      const slices = [
        { y0: 2.82, y1: 1.15, z0: wz - 0.88, z1: wz + 0.88, mode: "horiz", inten: 0.145 },
        { y0: 2.75, y1: 2.25, z0: wz - 0.86, z1: wz + 0.86, mode: "horiz", inten: 0.165 },
        { y0: 2.15, y1: 1.20, z0: wz - 0.86, z1: wz + 0.86, mode: "horiz", inten: 0.125 },
        // Diagonal interior cross-sheets so beam looks solid even when looking straight down its axis
        { y0: 2.80, y1: 1.18, z0: wz - 0.82, z1: wz - 0.12, mode: "vert", inten: 0.125 },
        { y0: 2.80, y1: 1.18, z0: wz + 0.12, z1: wz + 0.82, mode: "vert", inten: 0.125 },
        { y0: 2.80, y1: 1.18, z0: wz - 0.55, z1: wz + 0.55, mode: "vert", inten: 0.145 },
      ];

      for (const sl of slices) {
        if (sl.mode === "horiz") {
          const ym = (sl.y0 + sl.y1) * 0.5;
          const a = [xStart, ym, sl.z0];
          const b = [xStart, ym, sl.z1];
          const bFar = projectAlongRay([xStart, ym, sl.z1 + 0.24], len);
          const aFar = projectAlongRay([xStart, ym, sl.z0 - 0.24], len);
          addBeamQuad(a, b, bFar, aFar, sl.inten);
        } else {
          const zm = (sl.z0 + sl.z1) * 0.5;
          const top = [xStart, sl.y0, zm];
          const bot = [xStart, sl.y1, zm];
          const botFar = projectAlongRay([xStart, sl.y1, zm], len * 0.78);
          const topFar = projectAlongRay([xStart, sl.y0, zm], len * 1.05);
          addBeamQuad(top, bot, botFar, topFar, sl.inten);
        }
      }
    }
    this.godrayMesh = this._uploadMesh(godrayB);

    // 3. 180 Sunlit Floating Dust Motes inside the 3 window light shafts!
    const dustCount = 180;
    const dustData = new Float32Array(dustCount * 6);
    let seed = 4242;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < dustCount; i++) {
      const wz = winCenters[i % winCenters.length];
      const tLen = 0.25 + rnd() * 4.8;
      const wy = 1.12 + rnd() * 1.70;
      const wzLocal = wz + (rnd() - 0.5) * 1.85;
      const px = -W + 0.15 + rayDir[0] * tLen + (rnd() - 0.5) * 0.45;
      const py = Math.max(0.25, wy + rayDir[1] * tLen + (rnd() - 0.5) * 0.35);
      const pz = wzLocal + rayDir[2] * tLen + (rnd() - 0.5) * 0.45;
      const o = i * 6;
      dustData[o] = px;
      dustData[o + 1] = py;
      dustData[o + 2] = pz;
      dustData[o + 3] = rnd();
      dustData[o + 4] = rnd();
      dustData[o + 5] = rnd();
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, dustData, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 6 * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 6 * 4, 3 * 4);
    gl.bindVertexArray(null);
    this.dustVao = vao;
    this.dustCount = dustCount;
  }

  _initDynamicMeshes() {
    // 1. Local Desk Props (built around local origin (0, DESK_TOP_Y, 0), translated to localSeat!)
    const openBook = buildOpenBookBuilders(1.14);
    this.localDeskItems = [
      { mesh: this._uploadMesh(openBook.cover), offset: [0, DESK_TOP_Y, 0.02], color: [0.16, 0.022, 0.020], roughness: 0.76 },
      { mesh: this._uploadMesh(openBook.pageEdges), offset: [0, DESK_TOP_Y, 0.02], color: [0.80, 0.72, 0.58], roughness: 0.88 },
      { mesh: this._uploadMesh(openBook.leftPage), offset: [0, DESK_TOP_Y, 0.02], tex: this.tex.pageLeft, roughness: 0.90 },
      { mesh: this._uploadMesh(openBook.rightPage), offset: [0, DESK_TOP_Y, 0.02], tex: this.tex.pageRight, roughness: 0.90 },
      { mesh: this._uploadMesh(openBook.ribbon), offset: [0, DESK_TOP_Y, 0.02], color: [0.24, 0.016, 0.022], roughness: 0.72 },
    ];

    const lampX = 0.44, lampZ = -0.16;
    const lampBaseB = new ClassroomMeshBuilder();
    lampBaseB.addCylinder(lampX, DESK_TOP_Y, DESK_TOP_Y + 0.022, lampZ, 0.075, 0.065, 20);
    lampBaseB.addCylinder(lampX + 0.015, DESK_TOP_Y + 0.02, DESK_TOP_Y + 0.25, lampZ - 0.01, 0.010, 0.009, 12);
    lampBaseB.addCylinder(lampX - 0.02, DESK_TOP_Y + 0.23, DESK_TOP_Y + 0.31, lampZ + 0.015, 0.090, 0.040, 20);
    this.localDeskItems.push({ mesh: this._uploadMesh(lampBaseB), color: [0.84, 0.77, 0.64], roughness: 0.44 });

    const lampBulbB = new ClassroomMeshBuilder();
    lampBulbB.addSphere(lampX - 0.02, DESK_TOP_Y + 0.245, lampZ + 0.015, 0.026, 10, 14);
    this.localDeskItems.push({ mesh: this._uploadMesh(lampBulbB), color: [1.0, 0.92, 0.70], emissive: 1.0, castShadow: false });

    const px = -0.35, pz = 0.01;
    const pencilLocal = m4Mul(m4Translate(px, DESK_TOP_Y + 0.009, pz), m4RotateY(0.18));
    const pencilBodyB = new ClassroomMeshBuilder();
    pencilBodyB.addBox(0, 0, 0, 0.015, 0.015, 0.21);
    const pencilTipB = new ClassroomMeshBuilder();
    pencilTipB.addBox(0, 0, -0.118, 0.010, 0.010, 0.026);
    const pencilLeadB = new ClassroomMeshBuilder();
    pencilLeadB.addBox(0, 0, -0.135, 0.005, 0.005, 0.012);
    this.localDeskItems.push(
      { mesh: this._uploadMesh(pencilBodyB), localMat: pencilLocal, color: [0.86, 0.62, 0.12], roughness: 0.52 },
      { mesh: this._uploadMesh(pencilTipB), localMat: pencilLocal, color: [0.76, 0.58, 0.38], roughness: 0.78 },
      { mesh: this._uploadMesh(pencilLeadB), localMat: pencilLocal, color: [0.10, 0.10, 0.12], roughness: 0.5 }
    );

    const eraserLocal = m4Mul(m4Translate(px - 0.03, DESK_TOP_Y + 0.012, pz + 0.135), m4RotateY(-0.28));
    const eraserB = new ClassroomMeshBuilder();
    eraserB.addBox(0, 0, 0, 0.056, 0.022, 0.036);
    this.localDeskItems.push({ mesh: this._uploadMesh(eraserB), localMat: eraserLocal, color: [0.82, 0.42, 0.46], roughness: 0.85 });

    // 2. Per-other-seat reusable Chair Backrest & Closed Textbook (local to seat x, z)
    const backWoodB = new ClassroomMeshBuilder();
    backWoodB.addBox(0, 0.75, 0.44 + 0.19, 0.44, 0.22, 0.032);
    this.chairBackWoodMesh = this._uploadMesh(backWoodB);

    const backMetalB = new ClassroomMeshBuilder();
    backMetalB.addBox(-0.19, 0.64, 0.44 + 0.18, 0.032, 0.44, 0.032);
    backMetalB.addBox(0.19, 0.64, 0.44 + 0.18, 0.032, 0.44, 0.032);
    this.chairBackMetalMesh = this._uploadMesh(backMetalB);

    const otherCoverB = new ClassroomMeshBuilder();
    otherCoverB.addBox(-0.04, DESK_TOP_Y + 0.008, 0.02, 0.38, 0.016, 0.26);
    this.otherBookCoverMesh = this._uploadMesh(otherCoverB);

    const otherPagesB = new ClassroomMeshBuilder();
    otherPagesB.addBox(-0.04, DESK_TOP_Y + 0.017, 0.02, 0.36, 0.006, 0.24);
    this.otherBookPagesMesh = this._uploadMesh(otherPagesB);

    // 3. All 6 selectable 3D player head shapes + Expressive Eyes (White Sclera + Dark Pupils + Glint!)
    this.headMeshes = {};
    this.eyeScleraMeshes = {};
    this.eyePupilMeshes = {};
    this.eyeGlintMeshes = {};

    const eyeSpec = {
      circle:   { x: 0.056, y: 0.020, z: -0.158 },
      square:   { x: 0.056, y: 0.020, z: -0.146 },
      triangle: { x: 0.047, y: -0.026, z: -0.118 },
      diamond:  { x: 0.042, y: 0.010, z: -0.115 },
      star:     { x: 0.040, y: 0.010, z: -0.092 },
      hexagon:  { x: 0.052, y: 0.014, z: -0.118 },
    };

    for (const shapeId of ["circle", "square", "triangle", "diamond", "star", "hexagon"]) {
      this.headMeshes[shapeId] = this._uploadMesh(buildHeadGeometry(shapeId));

      const ep = eyeSpec[shapeId];
      const scleraB = new ClassroomMeshBuilder();
      scleraB.addEllipsoid(-ep.x, ep.y, ep.z, 0.033, 0.039, 0.018, 10, 14, 1.0);
      scleraB.addEllipsoid(ep.x, ep.y, ep.z, 0.033, 0.039, 0.018, 10, 14, 1.0);
      this.eyeScleraMeshes[shapeId] = this._uploadMesh(scleraB);

      const pupilB = new ClassroomMeshBuilder();
      pupilB.addEllipsoid(-ep.x, ep.y, ep.z - 0.013, 0.018, 0.022, 0.012, 10, 14, 1.0);
      pupilB.addEllipsoid(ep.x, ep.y, ep.z - 0.013, 0.018, 0.022, 0.012, 10, 14, 1.0);
      this.eyePupilMeshes[shapeId] = this._uploadMesh(pupilB);

      const glintB = new ClassroomMeshBuilder();
      glintB.addEllipsoid(-ep.x + 0.007, ep.y + 0.009, ep.z - 0.022, 0.006, 0.007, 0.005, 6, 8, 1.0);
      glintB.addEllipsoid(ep.x + 0.007, ep.y + 0.009, ep.z - 0.022, 0.006, 0.007, 0.005, 6, 8, 1.0);
      this.eyeGlintMeshes[shapeId] = this._uploadMesh(glintB);
    }

    // 4. Seated student body (sweater + white collar + forearms + seated legs)
    const torsoB = new ClassroomMeshBuilder();
    torsoB.addBox(0, 0.78, 0.01, 0.38, 0.42, 0.22, 0.96);
    torsoB.addBox(0, 0.95, 0.01, 0.44, 0.12, 0.22, 1.0);
    torsoB.addBox(-0.22, 0.85, -0.06, 0.10, 0.10, 0.26, 0.92);
    torsoB.addBox(0.22, 0.85, -0.06, 0.10, 0.10, 0.26, 0.92);
    torsoB.addBox(-0.18, 0.82, -0.22, 0.10, 0.08, 0.24, 0.94);
    torsoB.addBox(0.18, 0.82, -0.22, 0.10, 0.08, 0.24, 0.94);
    this.studentTorsoMesh = this._uploadMesh(torsoB);

    const collarB = new ClassroomMeshBuilder();
    collarB.addCylinder(0, 0.99, 1.09, 0.0, 0.075, 0.062, 14, 0.98);
    collarB.addBox(0, 1.00, 0.0, 0.20, 0.045, 0.16, 1.0);
    this.studentCollarMesh = this._uploadMesh(collarB);

    const legsB = new ClassroomMeshBuilder();
    legsB.addBox(-0.10, 0.51, -0.10, 0.13, 0.12, 0.34, 0.82);
    legsB.addBox(0.10, 0.51, -0.10, 0.13, 0.12, 0.34, 0.82);
    legsB.addBox(-0.10, 0.24, -0.24, 0.11, 0.46, 0.12, 0.78);
    legsB.addBox(0.10, 0.24, -0.24, 0.11, 0.46, 0.12, 0.78);
    this.studentLegsMesh = this._uploadMesh(legsB);

    // Листок-шпаргалка (лежит ровно НА парте впереди-справа от учебника — виден со всех сторон и не проваливается под стол!)
    // (При байте игрок точно так же наклоняется к этому месту, но листка на парте нет)
    const tpSlipB = new ClassroomMeshBuilder();
    tpSlipB.addBox(0, 0, 0, 0.26, 0.012, 0.19, 1.0);
    this.tpCheatSlipMesh = this._uploadMesh(tpSlipB);

    // 5. Dynamic 3D Turning Page Mesh (front & back VAOs updated cleanly during page flips)
    this._initTurningPageBuffers();

    // 6. First-Person 3D Hand, Sleeve & Creased Pocket Cheat-Sheet Slip ("Списать")
    this._initFirstPersonCheatMeshes();
  }

  _initTurningPageBuffers() {
    const gl = this.gl;
    this._flipSegs = 16;
    const vCount = (this._flipSegs + 1) * 2;
    const idxFront = [];
    const idxBack = [];
    for (let i = 0; i < this._flipSegs; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // Front (+normal facing up when angle=0)
      idxFront.push(a, b, c, c, b, d);
      // Back (-normal facing up when angle=PI)
      idxBack.push(a, c, b, b, c, d);
    }

    const createDynVao = (indices) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, vCount * 9 * 4, gl.DYNAMIC_DRAW);
      const ebo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
      const stride = 9 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 6 * 4);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 8 * 4);
      gl.bindVertexArray(null);
      return { vao, vbo, count: indices.length, indexType: gl.UNSIGNED_SHORT };
    };

    this.flipFrontMesh = createDynVao(idxFront);
    this.flipBackMesh = createDynVao(idxBack);
    this._flipFrontData = new Float32Array(vCount * 9);
    this._flipBackData = new Float32Array(vCount * 9);
  }

  _updateTurningPageGeometry(progress) {
    const gl = this.gl;
    const scale = 1.14;
    const PW = 0.21 * scale;
    const PH = 0.295 * scale;
    const HT = 0.018 * scale;
    const CT = 0.005 * scale;
    const S = 0.036 * scale;
    const phz = PH * 0.5;
    const span = PW + S * 0.45;

    const u = smootherstep(clamp(progress, 0, 1));
    const baseAngle = u * Math.PI;
    const sinU = Math.sin(u * Math.PI);
    const N = this._flipSegs;

    const xs = new Float32Array(N + 1);
    const ys = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const r = i / N;
      const dist = 0.002 + r * span;
      // Natural flexible page lag along outer half of the turning sheet
      const lag = sinU * 0.42 * r * r;
      const ang = clamp(baseAngle - lag, 0, Math.PI);
      const lift = 0.004 + 0.010 * Math.sin(r * Math.PI) * (1 - 0.35 * sinU);
      xs[i] = Math.cos(ang) * dist;
      ys[i] = CT + HT + lift + Math.sin(ang) * dist;
    }

    const fArr = this._flipFrontData;
    const bArr = this._flipBackData;
    for (let i = 0; i <= N; i++) {
      const r = i / N;
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(N, i + 1);
      const tx = xs[iNext] - xs[iPrev];
      const ty = ys[iNext] - ys[iPrev];
      let nx = -ty;
      let ny = tx;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl;
      ny /= nl;
      const ao = 0.72 + 0.28 * Math.min(1, r / 0.25);

      const baseIdx = i * 2 * 9;
      // Front face (top vertex z=-phz, bottom vertex z=+phz)
      fArr[baseIdx]     = xs[i]; fArr[baseIdx + 1] = ys[i]; fArr[baseIdx + 2] = -phz;
      fArr[baseIdx + 3] = nx;    fArr[baseIdx + 4] = ny;    fArr[baseIdx + 5] = 0;
      fArr[baseIdx + 6] = r;     fArr[baseIdx + 7] = 0;     fArr[baseIdx + 8] = ao;

      fArr[baseIdx + 9]  = xs[i]; fArr[baseIdx + 10] = ys[i]; fArr[baseIdx + 11] = phz;
      fArr[baseIdx + 12] = nx;    fArr[baseIdx + 13] = ny;    fArr[baseIdx + 14] = 0;
      fArr[baseIdx + 15] = r;     fArr[baseIdx + 16] = 1;     fArr[baseIdx + 17] = ao;

      // Back face (opposite normal, mirrored U so text reads left-to-right on landing!)
      const uBack = 1 - r;
      bArr[baseIdx]     = xs[i]; bArr[baseIdx + 1] = ys[i] - 0.0005; bArr[baseIdx + 2] = -phz;
      bArr[baseIdx + 3] = -nx;   bArr[baseIdx + 4] = -ny;            bArr[baseIdx + 5] = 0;
      bArr[baseIdx + 6] = uBack; bArr[baseIdx + 7] = 0;              bArr[baseIdx + 8] = ao;

      bArr[baseIdx + 9]  = xs[i]; bArr[baseIdx + 10] = ys[i] - 0.0005; bArr[baseIdx + 11] = phz;
      bArr[baseIdx + 12] = -nx;   bArr[baseIdx + 13] = -ny;            bArr[baseIdx + 14] = 0;
      bArr[baseIdx + 15] = uBack; bArr[baseIdx + 16] = 1;              bArr[baseIdx + 17] = ao;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.flipFrontMesh.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, fArr);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flipBackMesh.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, bArr);
  }

  _initFirstPersonCheatMeshes() {
    // Stylized 3D forearm sleeve + white shirt cuff + warm hand cradling the paper slip!
    // Built in hand-local space where (0, 0, 0) is the center of the palm facing +Y.
    const sleeveB = new ClassroomMeshBuilder();
    sleeveB.addBox(0.06, -0.022, 0.21, 0.095, 0.056, 0.22, 0.94);
    this.fpSleeveMesh = this._uploadMesh(sleeveB);

    const cuffB = new ClassroomMeshBuilder();
    cuffB.addBox(0.035, -0.018, 0.095, 0.098, 0.052, 0.036, 0.98);
    this.fpCuffMesh = this._uploadMesh(cuffB);

    const handB = new ClassroomMeshBuilder();
    // Palm sitting cleanly underneath the paper slip
    handB.addBox(0.010, -0.018, 0.025, 0.140, 0.026, 0.145, 1.0);
    // 4 fingers supporting the upper edge of the paper slip (visible above top edge!)
    for (let f = 0; f < 4; f++) {
      const fx = -0.045 + f * 0.030;
      const flen = f === 1 || f === 2 ? 0.068 : 0.056;
      handB.addBox(fx, -0.015, -0.075 - flen * 0.22, 0.023, 0.018, flen, 0.96);
    }
    // Thumb gripping strictly the far outer-right margin (never covers any text!)
    handB.addBox(0.132, 0.004, 0.022, 0.024, 0.018, 0.042, 1.0);
    this.fpHandMesh = this._uploadMesh(handB);

    // 3D Creased Paper Cheat Sheet resting right on the palm (slight V-fold across center!)
    const noteB = new ClassroomMeshBuilder();
    const nw = 0.255;
    const nh = 0.170;
    const hw = nw * 0.5;
    const hh = nh * 0.5;
    const creaseDip = 0.005;
    const ny = 0.004;
    // Left half of unfolded paper slip
    noteB.addFlatQuad(
      [-hw, ny + creaseDip, -hh],
      [0, ny, -hh],
      [0, ny, hh],
      [-hw, ny + creaseDip, hh],
      [0, 0], [0.5, 0], [0.5, 1], [0, 1], 1.0
    );
    // Right half of unfolded paper slip
    noteB.addFlatQuad(
      [0, ny, -hh],
      [hw, ny + creaseDip, -hh],
      [hw, ny + creaseDip, hh],
      [0, ny, hh],
      [0.5, 0], [1, 0], [1, 1], [0.5, 1], 0.98
    );
    this.fpCheatNoteMesh = this._uploadMesh(noteB);
  }

  /**
   * Проецирует прямоугольную область (u0,v0)-(u1,v1) на левой или правой странице
   * 3D-тетради на вашей парте в CSS-координаты экрана для точных хитбоксов ответов.
   */
  getNotebookRegionRect(side, u0, v0, u1, v1) {
    const scale = 1.14;
    const PW = 0.21 * scale;
    const PH = 0.295 * scale;
    const HT = 0.018 * scale;
    const CT = 0.005 * scale;
    const S = 0.036 * scale;
    const phz = PH * 0.5;
    const dx = this.localDeskPos.x;
    const dz = this.localDeskPos.z + 0.02;

    const samplePoint = (u, v) => {
      const r = side === "left" ? 1 - u : u;
      const xMag = 0.002 + r * (PW + S * 0.45);
      const x = dx + (side === "left" ? -xMag : xMag);
      const rise = 1 - Math.pow(1 - r, 4.0);
      const arch = 0.009 * scale * Math.sin(Math.pow(r, 0.75) * Math.PI) * (1 - 0.3 * r);
      const y = DESK_TOP_Y + CT + 0.005 * scale + (HT - 0.005 * scale) * rise + arch;
      const z = dz - phz + v * PH;
      return this.projectWorldPoint(x, y, z);
    };

    const pts = [
      samplePoint(u0, v0),
      samplePoint(u1, v0),
      samplePoint(u1, v1),
      samplePoint(u0, v1),
    ];
    if (pts.some((p) => !p.visible)) {
      return { left: 0, top: 0, width: 0, height: 0, visible: false };
    }
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    return {
      left: minX,
      top: minY,
      width: Math.max(0, maxX - minX),
      height: Math.max(0, maxY - minY),
      visible: true,
    };
  }

  /**
   * Syncs all room players: places local player at their assigned unique seatIndex
   * and seats every other player at their own unique seatIndex with live head look pose!
   */
  setRoomPlayers(allPlayers = [], selfId = null) {
    const usedSeats = new Set();
    let selfSeat = 0;

    // 1. Find local player's seat first
    const selfPlayer = allPlayers.find((p) => p && p.id === selfId);
    if (selfPlayer && typeof selfPlayer.seatIndex === "number") {
      selfSeat = selfPlayer.seatIndex;
    } else if (selfId) {
      const idx = allPlayers.findIndex((p) => p && p.id === selfId);
      selfSeat = idx >= 0 ? idx : 0;
    }
    this.setLocalSeat(selfSeat);
    usedSeats.add(this.localSeatIndex);

    // 2. Seat all other players at their assigned unique seatIndex
    const sweaters = [
      [0.16, 0.20, 0.29],
      [0.18, 0.25, 0.22],
      [0.26, 0.20, 0.22],
      [0.22, 0.22, 0.24],
      [0.24, 0.21, 0.16],
    ];

    const others = allPlayers.filter((p) => p && p.id !== selfId);
    const activeIds = new Set();

    this.seatedPlayers = others.map((p, idx) => {
      activeIds.add(p.id);
      let seatIdx = typeof p.seatIndex === "number" ? p.seatIndex : -1;
      if (seatIdx < 0 || seatIdx >= SEAT_LAYOUT.length || usedSeats.has(seatIdx)) {
        for (let s = 0; s < SEAT_LAYOUT.length; s++) {
          if (!usedSeats.has(s)) {
            seatIdx = s;
            break;
          }
        }
      }
      usedSeats.add(seatIdx);
      const pos = getSeatWorldPos(seatIdx);

      // Live head orientation target from Firebase!
      // When lookingAround=false -> head bows down looking at their open book (-0.62 rad pitch).
      // When lookingAround=true  -> head matches their exact live camera (yaw, pitch)!
      const look = p.look || {};
      const isLooking = Boolean(look.lookingAround);
      const isCheating = Boolean(look.cheating) && !isLooking;
      const isBaiting = Boolean(look.baiting) && !isLooking && !isCheating;
      const isDucking = isCheating || isBaiting;
      const targetYaw = isLooking ? clamp(Number(look.yaw) || 0, -2.5, 2.5) : isDucking ? 0.34 : 0;
      const targetPitch = isLooking ? clamp(Number(look.pitch) || 0, -0.75, 0.55) : isDucking ? -0.96 : -0.62;

      let pose = this._poseCache.get(p.id);
      if (!pose) {
        pose = {
          renderYaw: targetYaw,
          renderPitch: targetPitch,
          renderCheat: isCheating ? 1 : 0,
          renderBait: isBaiting ? 1 : 0,
        };
        this._poseCache.set(p.id, pose);
      }

      return {
        id: p.id,
        name: p.name || "Игрок",
        color: p.color || "#c43e3a",
        shape: p.shape || "circle",
        rgb: hexToRgbLinear(p.color || "#c43e3a"),
        sweater: sweaters[seatIdx % sweaters.length],
        seatIndex: seatIdx,
        deskX: pos.x,
        deskZ: pos.z,
        seatX: pos.x,
        seatZ: pos.z + 0.44,
        phase: seatIdx * 1.13 + 0.4,
        targetYaw,
        targetPitch,
        targetCheat: isCheating ? 1 : 0,
        targetBait: isBaiting ? 1 : 0,
        pose,
      };
    });

    for (const id of this._poseCache.keys()) {
      if (!activeIds.has(id)) this._poseCache.delete(id);
    }
  }

  setLookAround(enabled) {
    this.lookAroundTarget = enabled ? 1 : 0;
    if (enabled) {
      if (this.lookAroundProgress < 0.05) {
        const defYaw = this.getDefaultLookYaw();
        this.lookYaw = defYaw;
        this.targetYaw = defYaw;
        this.lookPitch = -0.05;
        this.targetPitch = -0.05;
      }
    } else {
      // Фиксируем текущий угол головы именно там, где игрок её оставил,
      // чтобы обратная анимация к учебнику начиналась ровно с этой точки без рывка
      this.targetYaw = this.lookYaw;
      this.targetPitch = this.lookPitch;
    }
  }

  addLookDelta(dYaw, dPitch) {
    if (this.lookAroundTarget < 0.5) return;
    // Allow wide ±140° head turn so players can see neighbors beside & behind them!
    this.targetYaw = clamp(this.targetYaw + dYaw, -2.45, 2.45);
    this.targetPitch = clamp(this.targetPitch + dPitch, -0.52, 0.42);
  }

  getHeadLookState() {
    if (this.lookAroundTarget < 0.5) {
      const ducking = this.cheatTarget > 0.5 || this.baitTarget > 0.5;
      return {
        yaw: ducking ? 0.42 : 0,
        pitch: ducking ? -0.92 : -0.62,
        lookingAround: false,
        cheating: this.cheatTarget > 0.5,
        baiting: this.baitTarget > 0.5 && this.cheatTarget <= 0.5,
      };
    }
    return {
      yaw: this.targetYaw,
      pitch: this.targetPitch,
      lookingAround: true,
      cheating: false,
      baiting: false,
    };
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 2.5 : 2);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(2, Math.round((rect.width || window.innerWidth) * dpr));
    const h = Math.max(2, Math.round((rect.height || window.innerHeight) * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  _drawMeshShadow(mesh, model) {
    const gl = this.gl;
    gl.uniformMatrix4fv(this.shadowLoc.uModel, false, model);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, mesh.indexType, 0);
  }

  _drawMeshMain(
    mesh,
    model,
    {
      tex = null,
      normalMap = null,
      armMap = null,
      normalStrength = 1.0,
      color = [1, 1, 1],
      uvScale = [1, 1],
      roughness = 0.75,
      metallic = 0.0,
      emissive = 0,
    }
  ) {
    const gl = this.gl;
    gl.uniformMatrix4fv(this.loc.uModel, false, model);
    gl.uniform3fv(this.loc.uColor, color);
    gl.uniform2fv(this.loc.uUVScale, uvScale);
    gl.uniform1f(this.loc.uRoughness, roughness);
    gl.uniform1f(this.loc.uMetallic, metallic);
    gl.uniform1f(this.loc.uEmissive, emissive);
    gl.uniform1f(this.loc.uNormalStrength, normalStrength);
    if (tex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1f(this.loc.uUseTex, 1.0);
    } else {
      gl.uniform1f(this.loc.uUseTex, 0.0);
    }
    if (normalMap) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, normalMap);
      gl.uniform1f(this.loc.uUseNormalMap, 1.0);
    } else {
      gl.uniform1f(this.loc.uUseNormalMap, 0.0);
    }
    if (armMap) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, armMap);
      gl.uniform1f(this.loc.uUseArmMap, 1.0);
    } else {
      gl.uniform1f(this.loc.uUseArmMap, 0.0);
    }
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, mesh.indexType, 0);
  }

  _computeStudentTransforms(sp, t) {
    const bob = Math.sin(t * 1.9 + sp.phase) * 0.006;
    const rc = sp.pose.renderCheat || 0;
    const rb = sp.pose.renderBait || 0;
    const lean = Math.max(rc, rb);

    const legsModel = m4Translate(sp.seatX, bob * 0.25, sp.seatZ);

    // Заметный, но естественный наклон вперёд и чуть вправо к шпаргалке на столе (руки не проваливаются в парту!)
    const furtiveWobble = lean > 0.05 ? Math.sin(t * 4.4 + sp.phase) * 0.045 * lean : 0;
    const hipY = 0.58;
    const upperLeanMat = lean > 0.005
      ? m4Mul(
          m4Translate(0.015 * lean, hipY + 0.018 * lean, -0.025 * lean),
          m4Mul(
            m4RotateZ(-0.08 * lean),
            m4Mul(m4RotateX(-0.24 * lean), m4Translate(0, -hipY, 0))
          )
        )
      : m4Identity();
    const bodyModel = m4Mul(m4Translate(sp.seatX, bob * 0.45, sp.seatZ), upperLeanMat);

    // Точное мировое положение вершины шеи (0, 1.275, 0) после наклона торса — голова остаётся ровно на шее
    const ny = 1.275;
    const hx = bodyModel[4] * ny + bodyModel[12];
    const hy = bodyModel[5] * ny + bodyModel[13] + bob * 0.55;
    const hz = bodyModel[6] * ny + bodyModel[14];

    const headRot = m4Mul(
      m4RotateZ(-0.06 * lean),
      m4Mul(
        m4RotateY(-(sp.pose.renderYaw + furtiveWobble)),
        m4RotateX(sp.pose.renderPitch - 0.16 * lean)
      )
    );
    const headModel = m4Mul(m4Translate(hx, hy, hz), headRot);

    // Шпаргалка лежит строго НА поверхности парты (DESK_TOP_Y + 0.007) впереди-справа от учебника,
    // чтобы она была отлично видна и слева, и справа, и сзади и никогда не уходила под стол!
    const slipX = (sp.deskX ?? sp.seatX) + 0.26;
    const slipY = DESK_TOP_Y + 0.007;
    const slipZ = (sp.deskZ ?? (sp.seatZ - 0.44)) + lerp(-0.04, -0.20, rc);
    const slipModel = m4Mul(m4Translate(slipX, slipY, slipZ), m4RotateY(-0.24));

    return { legsModel, bodyModel, headModel, slipModel, renderCheat: rc, renderBait: rb };
  }

  projectWorldPoint(x, y, z) {
    const m = this._lastVP;
    const cx = m[0] * x + m[4] * y + m[8]  * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9]  * z + m[13];
    const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.05) return { x: -999, y: -999, visible: false };
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    const ndcZ = cz / cw;
    const visible = ndcX >= -1.05 && ndcX <= 1.05 && ndcY >= -1.05 && ndcY <= 1.05 && ndcZ >= -1 && ndcZ <= 1;
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (ndcX * 0.5 + 0.5) * rect.width,
      y: (1 - (ndcY * 0.5 + 0.5)) * rect.height,
      visible,
    };
  }

  getPlayerLabelAnchors() {
    return this.seatedPlayers.map((sp) => {
      const pt = this.projectWorldPoint(sp.seatX, 1.56, sp.seatZ);
      return {
        id: sp.id,
        name: sp.name,
        color: sp.color,
        x: pt.x,
        y: pt.y,
        visible: pt.visible,
      };
    });
  }

  /**
   * Определяет 3D-одноклассника, по которому кликнули на экране в режиме «Осмотреться»
   * (для механики «Спалить на списывании»). Выбирает ближайшего к камере.
   */
  pickClassmateAtScreenPoint(clientX, clientY) {
    if (this.lookAroundProgress < 0.45 || !this.seatedPlayers.length) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const camX = this.localDeskPos.x;
    const camY = 1.36;
    const camZ = this.localDeskPos.z + 0.38;

    let best = null;
    let bestDist = Infinity;
    const pad = 12;

    for (const sp of this.seatedPlayers) {
      const lean = Math.max(sp.pose?.renderCheat || 0, sp.pose?.renderBait || 0);
      const sx = sp.seatX + 0.14 * lean;
      const sz = sp.seatZ - 0.08 * lean;
      const corners = [
        [sx - 0.30, 0.54, sz - 0.30],
        [sx + 0.34, 0.54, sz - 0.30],
        [sx - 0.30, 0.54, sz + 0.30],
        [sx + 0.34, 0.54, sz + 0.30],
        [sx - 0.30, 1.52, sz - 0.30],
        [sx + 0.34, 1.52, sz - 0.30],
        [sx - 0.30, 1.52, sz + 0.30],
        [sx + 0.34, 1.52, sz + 0.30],
      ];
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      let anyVisible = false;
      for (const [wx, wy, wz] of corners) {
        const p = this.projectWorldPoint(wx, wy, wz);
        if (p.visible) anyVisible = true;
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      if (!anyVisible) continue;
      if (x >= minX - pad && x <= maxX + pad && y >= minY - pad && y <= maxY + pad) {
        const d = Math.hypot(sx - camX, 1.12 - camY, sz - camZ);
        if (d < bestDist) {
          bestDist = d;
          best = {
            id: sp.id,
            name: sp.name,
            color: sp.color,
            shape: sp.shape,
            isCheating: sp.targetCheat > 0.5 || (sp.pose?.renderCheat || 0) > 0.35,
            isBaiting: sp.targetBait > 0.5 || (sp.pose?.renderBait || 0) > 0.35,
          };
        }
      }
    }
    return best;
  }

  update(dt) {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    this._time += safeDt;

    const speed = 1.45;
    if (this.lookAroundProgress < this.lookAroundTarget) {
      this.lookAroundProgress = Math.min(1, this.lookAroundProgress + safeDt * speed);
    } else if (this.lookAroundProgress > this.lookAroundTarget) {
      this.lookAroundProgress = Math.max(0, this.lookAroundProgress - safeDt * speed);
    }

    // Smooth cinematic zoom onto front chalkboard at the end of the game
    const boardSpeed = 0.85;
    if (this.endBoardProgress < this.endBoardTarget) {
      this.endBoardProgress = Math.min(1, this.endBoardProgress + safeDt * boardSpeed);
    } else if (this.endBoardProgress > this.endBoardTarget) {
      this.endBoardProgress = Math.max(0, this.endBoardProgress - safeDt * boardSpeed);
    }

    const camK = 1 - Math.exp(-12 * safeDt);
    this.lookYaw = lerp(this.lookYaw, this.targetYaw, camK);
    this.lookPitch = lerp(this.lookPitch, this.targetPitch, camK);
    const pageK = 1 - Math.exp(-14 * safeDt);
    this.mobilePageProgress = lerp(this.mobilePageProgress, this.mobilePageTarget, pageK);

    // Smoothly animate 3D cheat-sheet pocket pull & bait lean
    const cheatSpeed = 2.05;
    if (this.cheatProgress < this.cheatTarget) {
      this.cheatProgress = Math.min(1, this.cheatProgress + safeDt * cheatSpeed);
    } else if (this.cheatProgress > this.cheatTarget) {
      this.cheatProgress = Math.max(0, this.cheatProgress - safeDt * cheatSpeed);
    }
    if (this.baitProgress < this.baitTarget) {
      this.baitProgress = Math.min(1, this.baitProgress + safeDt * 2.4);
    } else if (this.baitProgress > this.baitTarget) {
      this.baitProgress = Math.max(0, this.baitProgress - safeDt * 2.4);
    }

    // Advance 3D notebook page flip smoothly (0 -> 1 over ~0.60s)
    if (this.flipActive) {
      this.flipProgress = Math.min(1, this.flipProgress + safeDt / 0.60);
      this._updateTurningPageGeometry(this.flipProgress);
      if (this.flipProgress >= 1) {
        this.flipActive = false;
        this.pageLeftCanvas.getContext("2d").drawImage(this.flipBackCanvas, 0, 0);
        this._uploadCanvasToTex(this.tex.pageLeft, this.pageLeftCanvas);
        const cb = this._onFlipComplete;
        this._onFlipComplete = null;
        cb?.();
      }
    }

    // Smoothly interpolate every remote classmate's head orientation & cheating lean!
    const headK = 1 - Math.exp(-10 * safeDt);
    for (const sp of this.seatedPlayers) {
      sp.pose.renderYaw = lerp(sp.pose.renderYaw, sp.targetYaw, headK);
      sp.pose.renderPitch = lerp(sp.pose.renderPitch, sp.targetPitch, headK);
      sp.pose.renderCheat = lerp(sp.pose.renderCheat || 0, sp.targetCheat || 0, headK);
      sp.pose.renderBait = lerp(sp.pose.renderBait || 0, sp.targetBait || 0, headK);
    }
  }

  render() {
    const gl = this.gl;
    this.resize();

    const w = this.canvas.width;
    const h = this.canvas.height;
    const aspect = w / h;

    const u = smootherstep(this.lookAroundProgress);
    const eb = smootherstep(this.endBoardProgress);
    const c = smootherstep(this.cheatProgress) * (1 - u) * (1 - eb);
    const b = smootherstep(this.baitProgress) * (1 - u) * (1 - eb);
    const leanCam = Math.max(c, b * 0.78);
    const dx = this.localDeskPos.x;
    const dz = this.localDeskPos.z;

    const isPortraitSinglePage = aspect < 0.92 && window.innerWidth <= 720;
    let deskEye;
    let baseDeskPitch;
    let portraitDeskFov;

    if (isPortraitSinglePage) {
      // Portrait phone mode: frame ONE full page (~90% width) almost top-down so chalk text is HUGE & razor-sharp!
      const pageShiftX = lerp(-0.131, 0.131, smootherstep(this.mobilePageProgress)) * (1 - leanCam);
      const singleFovDeg = 44.0;
      const halfTanSingle = Math.tan(((singleFovDeg * 0.5) * Math.PI) / 180);
      const needDistW = 0.144 / (halfTanSingle * Math.max(0.36, aspect));
      const needDistH = 0.215 / halfTanSingle;
      const dist = Math.max(needDistW, needDistH);
      const camH = dist * 0.96;
      const camZOff = dist * 0.23;
      deskEye = [
        dx + pageShiftX + 0.048 * leanCam,
        DESK_TOP_Y + 0.024 + camH - 0.14 * leanCam,
        dz + 0.02 + camZOff + 0.05 * leanCam,
      ];
      baseDeskPitch = Math.atan2(-camH, camZOff);
      portraitDeskFov = singleFovDeg;
    } else {
      const portraitPull = aspect < 1.25 ? Math.min(0.46, (1.25 - aspect) * 0.58) : 0;
      deskEye = [
        dx + 0.055 * leanCam,
        DESK_TOP_Y + 0.61 + portraitPull - 0.075 * leanCam,
        dz + 0.24 + portraitPull * 0.36 + 0.065 * leanCam,
      ];
      baseDeskPitch = Math.atan2(-(0.61 + portraitPull), 0.22 + portraitPull * 0.36);
      portraitDeskFov = aspect < 1.25 ? clamp(37 + (1.25 - aspect) * 44, 37, 74) : 37;
    }

    const deskPitch = lerp(baseDeskPitch, -1.04, leanCam);
    const deskYaw = 0.07 * leanCam;

    const roomEye = [dx, 1.36, dz + 0.38];

    const baseEye = [
      lerp(deskEye[0], roomEye[0], u),
      lerp(deskEye[1], roomEye[1], u),
      lerp(deskEye[2], roomEye[2], u),
    ];

    const curYaw = lerp(deskYaw, this.lookYaw, u);
    const curPitch = lerp(deskPitch, this.lookPitch, u);
    const cy = Math.cos(curPitch);
    const dirX = Math.sin(curYaw) * cy;
    const dirY = Math.sin(curPitch);
    const dirZ = -Math.cos(curYaw) * cy;
    const baseTgt = [baseEye[0] + dirX * 2.8, baseEye[1] + dirY * 2.8, baseEye[2] + dirZ * 2.8];

    // End-of-game zoomed-in blackboard framing: fits 100% of the 4.9m x 1.68m board + oak frame with margin!
    const boardFovDeg = 38.0;
    const halfTan = Math.tan(((boardFovDeg * 0.5) * Math.PI) / 180);
    const needDistW = 2.76 / (halfTan * Math.max(0.46, aspect));
    const needDistH = 1.24 / halfTan;
    const boardDist = Math.max(needDistW, needDistH);
    const boardEye = [0.0, 1.72, -6.14 + boardDist];
    const boardTgt = [0.0, 1.67, -6.14];

    const eye = [
      lerp(baseEye[0], boardEye[0], eb),
      lerp(baseEye[1], boardEye[1], eb),
      lerp(baseEye[2], boardEye[2], eb),
    ];
    const tgt = [
      lerp(baseTgt[0], boardTgt[0], eb),
      lerp(baseTgt[1], boardTgt[1], eb),
      lerp(baseTgt[2], boardTgt[2], eb),
    ];

    const baseFov = lerp(portraitDeskFov, aspect < 1.0 ? 64 : 54, u);
    const fovDeg = lerp(baseFov, boardFovDeg, eb);
    const proj = m4Perspective((fovDeg * Math.PI) / 180, aspect, 0.08, 48.0);
    const view = m4LookAt(eye, tgt, [0, 1, 0]);
    const vp = m4Mul(proj, view);
    this._lastVP = vp;

    const t = this._time;
    const localBaseMat = m4Translate(dx, 0, dz);
    const studentTransforms = this.seatedPlayers.map((sp) => ({
      sp,
      ...this._computeStudentTransforms(sp, t),
    }));

    // Precompute non-local seat transforms
    const otherSeatMats = [];
    for (let i = 0; i < SEAT_LAYOUT.length; i++) {
      if (i === this.localSeatIndex) continue;
      const p = getSeatWorldPos(i);
      otherSeatMats.push(m4Translate(p.x, 0, p.z));
    }

    // ---- Pass 1: Shadow Map ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shadowProg);
    gl.uniformMatrix4fv(this.shadowLoc.uLightVP, false, this.lightVP);

    for (const item of this.staticDrawList) {
      if (!item.castShadow) continue;
      this._drawMeshShadow(item.mesh, item.model);
    }
    for (const mat of otherSeatMats) {
      this._drawMeshShadow(this.chairBackWoodMesh, mat);
      this._drawMeshShadow(this.chairBackMetalMesh, mat);
      this._drawMeshShadow(this.otherBookCoverMesh, mat);
    }
    for (const item of this.localDeskItems) {
      if (item.castShadow === false) continue;
      const m = item.offset
        ? m4Translate(dx + item.offset[0], item.offset[1], dz + item.offset[2])
        : item.localMat
        ? m4Mul(localBaseMat, item.localMat)
        : localBaseMat;
      this._drawMeshShadow(item.mesh, m);
    }
    for (const st of studentTransforms) {
      this._drawMeshShadow(this.studentTorsoMesh, st.bodyModel);
      this._drawMeshShadow(this.studentLegsMesh, st.legsModel);
      if (st.renderCheat > 0.12) {
        this._drawMeshShadow(this.tpCheatSlipMesh, st.slipModel);
      }
      const headMesh = this.headMeshes[st.sp.shape] || this.headMeshes.circle;
      this._drawMeshShadow(headMesh, st.headModel);
    }

    // ---- Pass 2: Outdoor Sky & Bright Sun Backdrop ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.54, 0.74, 0.92, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    gl.useProgram(this.skyProg);
    gl.uniformMatrix4fv(this.skyLoc.uVP, false, vp);
    gl.uniform3fv(this.skyLoc.uCamPos, eye);
    gl.uniform3fv(this.skyLoc.uSunDir, this.sunDir);
    gl.uniform1f(this.skyLoc.uTime, t);
    gl.bindVertexArray(this.skyMesh.vao);
    gl.drawElements(gl.TRIANGLES, this.skyMesh.count, this.skyMesh.indexType, 0);

    // ---- Pass 3: Main Classroom PBR Scene ----
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    gl.useProgram(this.mainProg);
    gl.uniformMatrix4fv(this.loc.uVP, false, vp);
    gl.uniformMatrix4fv(this.loc.uLightVP, false, this.lightVP);
    gl.uniform3fv(this.loc.uCamPos, eye);
    gl.uniform3fv(this.loc.uSunDir, this.sunDir);
    gl.uniform3fv(this.loc.uLampPos, this.deskLampWorldPos);
    gl.uniform1i(this.loc.uTex, 0);
    gl.uniform1i(this.loc.uNormalMap, 2);
    gl.uniform1i(this.loc.uArmMap, 3);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(this.loc.uShadowMap, 1);

    for (const item of this.staticDrawList) {
      this._drawMeshMain(item.mesh, item.model, item);
    }

    // Other seats' chair backrests & closed books (with Oak PBR + metallic steel frames!)
    for (const mat of otherSeatMats) {
      this._drawMeshMain(this.chairBackWoodMesh, mat, {
        tex: this.tex.oak,
        normalMap: this.tex.oakNormal,
        armMap: this.tex.oakArm,
        normalStrength: 1.1,
        roughness: 0.48,
      });
      this._drawMeshMain(this.chairBackMetalMesh, mat, { color: [0.16, 0.17, 0.20], roughness: 0.30, metallic: 0.82 });
      this._drawMeshMain(this.otherBookCoverMesh, mat, { color: [0.18, 0.028, 0.025], roughness: 0.72 });
      this._drawMeshMain(this.otherBookPagesMesh, mat, { color: [0.90, 0.85, 0.75], roughness: 0.88 });
    }

    // Local player's open 3D book, desk lamp, pencil & eraser at YOUR seat!
    for (const item of this.localDeskItems) {
      const m = item.offset
        ? m4Translate(dx + item.offset[0], item.offset[1], dz + item.offset[2])
        : item.localMat
        ? m4Mul(localBaseMat, item.localMat)
        : localBaseMat;
      this._drawMeshMain(item.mesh, m, item);
    }

    // Dynamic 3D Turning Page Sheet during notebook page flip!
    if (this.flipActive) {
      const flipModel = m4Translate(dx, DESK_TOP_Y, dz + 0.02);
      this._drawMeshMain(this.flipFrontMesh, flipModel, { tex: this.tex.flipFront, roughness: 0.90 });
      this._drawMeshMain(this.flipBackMesh, flipModel, { tex: this.tex.flipBack, roughness: 0.90 });
    }

    // First-Person 3D Hand + Sleeve + Folded Paper Cheat Sheet ("Списать")!
    if (c > 0.005) {
      const handX = dx + lerp(0.24, 0.048, c);
      const handY = DESK_TOP_Y + lerp(-0.14, 0.205, c);
      const handZ = dz + lerp(0.38, 0.155, c);
      const handRotX = lerp(0.75, 0.44, c);
      const handRotY = lerp(-0.32, -0.05, c);
      const handRotZ = lerp(-0.22, -0.03, c);
      let handMat = m4Translate(handX, handY, handZ);
      handMat = m4Mul(handMat, m4RotateY(handRotY));
      handMat = m4Mul(handMat, m4RotateX(handRotX));
      handMat = m4Mul(handMat, m4RotateZ(handRotZ));

      this._drawMeshMain(this.fpSleeveMesh, handMat, { color: [0.16, 0.20, 0.29], roughness: 0.86 });
      this._drawMeshMain(this.fpCuffMesh, handMat, { color: [0.90, 0.88, 0.82], roughness: 0.84 });
      this._drawMeshMain(this.fpHandMesh, handMat, { color: [0.80, 0.56, 0.40], roughness: 0.68 });
      this._drawMeshMain(this.fpCheatNoteMesh, handMat, { tex: this.tex.cheatNote, roughness: 0.92 });
    }

    // Seated 3D classmates with their exact head shape, color, expressive eyes & live gaze direction!
    for (const st of studentTransforms) {
      const shape = st.sp.shape || "circle";
      this._drawMeshMain(this.studentTorsoMesh, st.bodyModel, {
        color: st.sp.sweater,
        roughness: 0.86,
      });
      this._drawMeshMain(this.studentCollarMesh, st.bodyModel, {
        color: [0.88, 0.86, 0.80],
        roughness: 0.85,
      });
      this._drawMeshMain(this.studentLegsMesh, st.legsModel, {
        color: [0.14, 0.15, 0.18],
        roughness: 0.88,
      });
      if (st.renderCheat > 0.12) {
        // Шпаргалка ровно на поверхности парты впереди-справа от учебника (отсутствует при байте!)
        this._drawMeshMain(this.tpCheatSlipMesh, st.slipModel, {
          tex: this.tex.cheatNote,
          color: [1.0, 0.99, 0.95],
          roughness: 0.86,
          emissive: 0.22,
        });
      }
      this._drawMeshMain(this.headMeshes[shape] || this.headMeshes.circle, st.headModel, {
        color: st.sp.rgb,
        roughness: 0.42,
      });
      // Expressive two-layer eyes: bright white sclera + dark glossy pupils + eye glint!
      this._drawMeshMain(this.eyeScleraMeshes[shape] || this.eyeScleraMeshes.circle, st.headModel, {
        color: [0.96, 0.96, 0.94],
        roughness: 0.34,
      });
      this._drawMeshMain(this.eyePupilMeshes[shape] || this.eyePupilMeshes.circle, st.headModel, {
        color: [0.03, 0.03, 0.04],
        roughness: 0.14,
      });
      this._drawMeshMain(this.eyeGlintMeshes[shape] || this.eyeGlintMeshes.circle, st.headModel, {
        color: [1.0, 1.0, 1.0],
        emissive: 0.95,
      });
    }

    // ---- Pass 4: Volumetric Sunbeams (God Rays) & Floating Sunlit Dust Motes ----
    if (eb < 0.94) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE); // clean additive light scattering
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);

      gl.useProgram(this.godrayProg);
      gl.uniformMatrix4fv(this.godrayLoc.uVP, false, vp);
      gl.uniform3fv(this.godrayLoc.uCamPos, eye);
      gl.uniform1f(this.godrayLoc.uTime, t);
      gl.bindVertexArray(this.godrayMesh.vao);
      gl.drawElements(gl.TRIANGLES, this.godrayMesh.count, this.godrayMesh.indexType, 0);

      gl.useProgram(this.dustProg);
      gl.uniformMatrix4fv(this.dustLoc.uVP, false, vp);
      gl.uniform1f(this.dustLoc.uTime, t);
      gl.bindVertexArray(this.dustVao);
      gl.drawArrays(gl.POINTS, 0, this.dustCount);

      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
    }

    gl.bindVertexArray(null);
  }
}
