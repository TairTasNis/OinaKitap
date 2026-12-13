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
uniform float uUseTex;
uniform vec3 uColor;
uniform vec2 uUVScale;
uniform float uRoughness;
uniform float uEmissive;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uLampPos;

out vec4 fragColor;

float computeShadow(vec4 lp, vec3 N, vec3 L) {
  vec3 proj = lp.xyz / lp.w * 0.5 + 0.5;
  if (proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99 || proj.z > 0.995) {
    return 1.0;
  }
  float bias = max(0.0022 * (1.0 - max(dot(N, L), 0.0)), 0.0007);
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float vis = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float d = texture(uShadowMap, proj.xy + vec2(x, y) * texel * 1.4).r;
      vis += (proj.z - bias <= d) ? 1.0 : 0.0;
    }
  }
  return mix(0.36, 1.0, vis / 9.0);
}

void main() {
  vec3 N = normalize(vNorm);
  vec3 V = normalize(uCamPos - vWorldPos);

  vec3 base = uColor;
  if (uUseTex > 0.5) {
    vec3 ts = texture(uTex, vUV * uUVScale).rgb;
    base *= pow(ts, vec3(2.1));
  }

  if (uEmissive > 0.01) {
    vec3 em = base * (0.35 + uEmissive * 1.25);
    em = pow(clamp(em, 0.0, 1.0), vec3(1.0 / 2.2));
    fragColor = vec4(em, 1.0);
    return;
  }

  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float sh = computeShadow(vLightPos, N, L);

  float hemi = N.y * 0.5 + 0.5;
  vec3 skyAmb = vec3(0.56, 0.54, 0.48);
  vec3 gndAmb = vec3(0.28, 0.24, 0.19);
  vec3 ambient = mix(gndAmb, skyAmb, hemi) * 0.72 * vAO;

  vec3 sunCol = vec3(1.06, 0.98, 0.86) * 0.92;
  vec3 direct = sunCol * ndl * sh;

  vec3 fillDir = normalize(vec3(0.55, 0.45, -0.5));
  float fillNdl = max(dot(N, fillDir), 0.0);
  vec3 fill = vec3(0.32, 0.34, 0.36) * fillNdl * 0.32;

  vec3 toLamp = uLampPos - vWorldPos;
  float dist = length(toLamp);
  vec3 lDir = toLamp / max(dist, 0.001);
  float att = 1.0 / (1.0 + 1.35 * dist * dist);
  float lNdl = max(dot(N, lDir), 0.0);
  vec3 lampLight = vec3(1.15, 0.92, 0.62) * lNdl * att * 0.85;

  vec3 H = normalize(L + V);
  float specPow = mix(48.0, 8.0, uRoughness);
  float spec = pow(max(dot(N, H), 0.0), specPow) * (1.0 - uRoughness) * 0.22 * sh;

  vec3 H2 = normalize(lDir + V);
  float spec2 = pow(max(dot(N, H2), 0.0), specPow) * (1.0 - uRoughness) * 0.18 * att;

  vec3 col = base * (ambient + direct + fill + lampLight) + vec3(spec + spec2);

  float camDist = length(uCamPos - vWorldPos);
  float fog = clamp((camDist - 5.2) / 14.0, 0.0, 0.22);
  col = mix(col, vec3(0.46, 0.44, 0.38), fog);

  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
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
      uUseTex: gl.getUniformLocation(this.mainProg, "uUseTex"),
      uColor: gl.getUniformLocation(this.mainProg, "uColor"),
      uUVScale: gl.getUniformLocation(this.mainProg, "uUVScale"),
      uRoughness: gl.getUniformLocation(this.mainProg, "uRoughness"),
      uEmissive: gl.getUniformLocation(this.mainProg, "uEmissive"),
      uCamPos: gl.getUniformLocation(this.mainProg, "uCamPos"),
      uSunDir: gl.getUniformLocation(this.mainProg, "uSunDir"),
      uLampPos: gl.getUniformLocation(this.mainProg, "uLampPos"),
    };
  }

  _initShadowMap() {
    const gl = this.gl;
    this.shadowSize = 2048;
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

    this.sunDir = [-0.56, 0.78, 0.28];
    const sl = Math.hypot(...this.sunDir);
    this.sunDir = this.sunDir.map((v) => v / sl);
    const lightEye = [this.sunDir[0] * 11, this.sunDir[1] * 11 + 1.2, this.sunDir[2] * 11 - 0.8];
    const lv = m4LookAt(lightEye, [0, 0.8, -0.8], [0, 1, 0]);
    const lp = m4Ortho(-7.2, 7.2, -6.5, 6.5, 1.0, 24.0);
    this.lightVP = m4Mul(lp, lv);
  }

  _uploadTexture(canvas, repeat = false) {
    const gl = this.gl;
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
    renderChalkboardCanvas(this.chalkboardCanvas, opts);
    this._uploadCanvasToTex(this.tex.chalkboard, this.chalkboardCanvas);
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
        color: opts.color || [1, 1, 1],
        uvScale: opts.uvScale || [1, 1],
        roughness: opts.roughness ?? 0.78,
        emissive: opts.emissive ?? 0,
        castShadow: opts.castShadow !== false,
      });
    };

    const W = 5.2;
    const Z0 = -6.2;
    const Z1 = 5.0;
    const H = 3.65;

    // 1. Floor
    const floorB = new ClassroomMeshBuilder();
    floorB.addFlatQuad([-W, 0, Z0], [W, 0, Z0], [W, 0, Z1], [-W, 0, Z1], [0, 0], [1, 0], [1, 1], [0, 1], 1.0);
    push(floorB, { tex: this.tex.floor, uvScale: [6, 6], roughness: 0.72, castShadow: false });

    // 2. Ceiling
    const ceilB = new ClassroomMeshBuilder();
    ceilB.addFlatQuad([-W, H, Z1], [W, H, Z1], [W, H, Z0], [-W, H, Z0], [0, 0], [1, 0], [1, 1], [0, 1], 0.96);
    push(ceilB, { color: [0.88, 0.85, 0.78], roughness: 0.92, castShadow: false });

    // 3. Walls
    const wallsB = new ClassroomMeshBuilder();
    wallsB.addFlatQuad([-W, H, Z0], [W, H, Z0], [W, 0, Z0], [-W, 0, Z0], [0, 0], [3, 0], [3, 1], [0, 1], 0.98);
    wallsB.addFlatQuad([W, H, Z1], [-W, H, Z1], [-W, 0, Z1], [W, 0, Z1], [0, 0], [3, 0], [3, 1], [0, 1], 0.95);
    wallsB.addFlatQuad([W, H, Z0], [W, H, Z1], [W, 0, Z1], [W, 0, Z0], [0, 0], [3.5, 0], [3.5, 1], [0, 1], 0.96);
    wallsB.addFlatQuad([-W, H, Z1], [-W, H, Z0], [-W, 0, Z0], [-W, 0, Z1], [0, 0], [3.5, 0], [3.5, 1], [0, 1], 0.96);
    push(wallsB, { tex: this.tex.wall, uvScale: [1, 1], roughness: 0.88, castShadow: false });

    // 4. Sunlit Windows on Left Wall (-X)
    const winFrameB = new ClassroomMeshBuilder();
    const winGlassB = new ClassroomMeshBuilder();
    for (const wz of [-3.9, -0.9, 2.1]) {
      winGlassB.addFlatQuad(
        [-W + 0.03, 2.86, wz + 0.95],
        [-W + 0.03, 2.86, wz - 0.95],
        [-W + 0.03, 1.08, wz - 0.95],
        [-W + 0.03, 1.08, wz + 0.95],
        [0, 0], [1, 0], [1, 1], [0, 1], 1.0
      );
      winFrameB.addBox(-W + 0.05, 2.91, wz, 0.10, 0.10, 2.08);
      winFrameB.addBox(-W + 0.09, 1.03, wz, 0.20, 0.10, 2.16);
      winFrameB.addBox(-W + 0.05, 1.97, wz - 0.99, 0.10, 1.88, 0.10);
      winFrameB.addBox(-W + 0.05, 1.97, wz + 0.99, 0.10, 1.88, 0.10);
      winFrameB.addBox(-W + 0.05, 1.97, wz, 0.08, 1.80, 0.06);
      winFrameB.addBox(-W + 0.05, 2.22, wz, 0.08, 0.06, 1.92);
    }
    push(winGlassB, { color: [0.98, 0.96, 0.88], emissive: 0.92, castShadow: false });
    push(winFrameB, { color: [0.82, 0.78, 0.70], roughness: 0.65, castShadow: false });

    // 5. Front Chalkboard + Oak Frame + Chalk Tray + Teacher Desk + Bookshelf + Clock
    const boardSurfB = new ClassroomMeshBuilder();
    const bw = 4.9, bh = 1.68, by = 1.78, bz = Z0 + 0.06;
    boardSurfB.addFlatQuad(
      [-bw * 0.5, by + bh * 0.5, bz],
      [bw * 0.5, by + bh * 0.5, bz],
      [bw * 0.5, by - bh * 0.5, bz],
      [-bw * 0.5, by - bh * 0.5, bz],
      [0, 0], [1, 0], [1, 1], [0, 1], 1.0
    );
    push(boardSurfB, { tex: this.tex.chalkboard, roughness: 0.86, castShadow: false });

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

    push(deskTopsB, { tex: this.tex.deskTop, roughness: 0.68 });
    push(oakPropsB, { tex: this.tex.oak, uvScale: [1, 1], roughness: 0.72 });
    push(deskMetalB, { color: [0.16, 0.17, 0.19], roughness: 0.45 });

    this.staticDrawList = drawList;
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
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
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

  _drawMeshMain(mesh, model, { tex = null, color = [1, 1, 1], uvScale = [1, 1], roughness = 0.75, emissive = 0 }) {
    const gl = this.gl;
    gl.uniformMatrix4fv(this.loc.uModel, false, model);
    gl.uniform3fv(this.loc.uColor, color);
    gl.uniform2fv(this.loc.uUVScale, uvScale);
    gl.uniform1f(this.loc.uRoughness, roughness);
    gl.uniform1f(this.loc.uEmissive, emissive);
    if (tex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1f(this.loc.uUseTex, 1.0);
    } else {
      gl.uniform1f(this.loc.uUseTex, 0.0);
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

    const camK = 1 - Math.exp(-12 * safeDt);
    this.lookYaw = lerp(this.lookYaw, this.targetYaw, camK);
    this.lookPitch = lerp(this.lookPitch, this.targetPitch, camK);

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
    const c = smootherstep(this.cheatProgress) * (1 - u);
    const b = smootherstep(this.baitProgress) * (1 - u);
    const leanCam = Math.max(c, b * 0.78);
    const dx = this.localDeskPos.x;
    const dz = this.localDeskPos.z;

    // Desk View (u = 0): framed strictly onto YOUR assigned 3D desk & open 3D book
    // When cheating OR baiting, player visibly leans down & slightly right toward desk edge!
    const deskEye = [
      dx + 0.055 * leanCam,
      DESK_TOP_Y + 0.61 - 0.075 * leanCam,
      dz + 0.24 + 0.065 * leanCam,
    ];
    const baseDeskPitch = Math.atan2(-0.61, 0.22); // exact pitch toward [dx, DESK_TOP_Y, dz + 0.02]
    const deskPitch = lerp(baseDeskPitch, -1.04, leanCam);
    const deskYaw = 0.07 * leanCam;

    // Look-Around View (u = 1): seated eye-level at YOUR assigned seat
    const roomEye = [dx, 1.36, dz + 0.38];

    const eye = [
      lerp(deskEye[0], roomEye[0], u),
      lerp(deskEye[1], roomEye[1], u),
      lerp(deskEye[2], roomEye[2], u),
    ];

    // Интерполируем углы (yaw, pitch), а не 3D-точку цели:
    // при возврате в учебник камера плавно поворачивается и опускается ровно с того
    // угла головы, где её оставил игрок (даже при повороте на ±140°), без скачка!
    const curYaw = lerp(deskYaw, this.lookYaw, u);
    const curPitch = lerp(deskPitch, this.lookPitch, u);
    const cy = Math.cos(curPitch);
    const dirX = Math.sin(curYaw) * cy;
    const dirY = Math.sin(curPitch);
    const dirZ = -Math.cos(curYaw) * cy;
    const tgt = [eye[0] + dirX, eye[1] + dirY, eye[2] + dirZ];

    const fovDeg = lerp(37, 54, u);
    const proj = m4Perspective((fovDeg * Math.PI) / 180, aspect, 0.08, 35.0);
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

    // ---- Pass 2: Main Classroom Scene ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.32, 0.36, 0.30, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    gl.useProgram(this.mainProg);
    gl.uniformMatrix4fv(this.loc.uVP, false, vp);
    gl.uniformMatrix4fv(this.loc.uLightVP, false, this.lightVP);
    gl.uniform3fv(this.loc.uCamPos, eye);
    gl.uniform3fv(this.loc.uSunDir, this.sunDir);
    gl.uniform3fv(this.loc.uLampPos, this.deskLampWorldPos);
    gl.uniform1i(this.loc.uTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(this.loc.uShadowMap, 1);

    for (const item of this.staticDrawList) {
      this._drawMeshMain(item.mesh, item.model, item);
    }

    // Other seats' chair backrests & closed books
    for (const mat of otherSeatMats) {
      this._drawMeshMain(this.chairBackWoodMesh, mat, { tex: this.tex.oak, roughness: 0.72 });
      this._drawMeshMain(this.chairBackMetalMesh, mat, { color: [0.16, 0.17, 0.19], roughness: 0.45 });
      this._drawMeshMain(this.otherBookCoverMesh, mat, { color: [0.18, 0.028, 0.025], roughness: 0.75 });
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

    gl.bindVertexArray(null);
  }
}
