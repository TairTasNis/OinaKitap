/**
 * WebGL2 3D Ordinary Hardcover Book Engine & Middle-Page Opening Animation.
 * Pure web technologies (zero external dependencies).
 * Features:
 *  - Physically articulated hardcover binding (back cover, flexible rounded spine, front cover, endbands)
 *  - Dynamic 50/50 page-block splitting when opening to the blank middle spread
 *  - 18 arc-length-preserving curved paper sheets with strict mathematical cover & stack non-penetration guards
 *  - Silk bookmark ribbon (ляссе) nestled in the center middle gutter
 *  - 2048x2048 PCF soft directional shadow mapping + transparent shadow-catcher mode for game integration
 */
(function (global) {
  "use strict";

  // =========================================================================
  // Minimal Mat4 math utilities
  // =========================================================================
  const Mat4 = {
    create() {
      const m = new Float32Array(16);
      m[0] = m[5] = m[10] = m[15] = 1;
      return m;
    },
    multiply(a, b) {
      const out = new Float32Array(16);
      for (let col = 0; col < 4; col++) {
        const b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3];
        out[col * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
        out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
        out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
      }
      return out;
    },
    perspective(fovy, aspect, near, far) {
      const f = 1.0 / Math.tan(fovy / 2);
      const nf = 1 / (near - far);
      const m = new Float32Array(16);
      m[0] = f / aspect;
      m[5] = f;
      m[10] = (far + near) * nf;
      m[11] = -1;
      m[14] = 2 * far * near * nf;
      return m;
    },
    ortho(left, right, bottom, top, near, far) {
      const m = new Float32Array(16);
      const lr = 1 / (left - right);
      const bt = 1 / (bottom - top);
      const nf = 1 / (near - far);
      m[0] = -2 * lr;
      m[5] = -2 * bt;
      m[10] = 2 * nf;
      m[12] = (left + right) * lr;
      m[13] = (top + bottom) * bt;
      m[14] = (far + near) * nf;
      m[15] = 1;
      return m;
    },
    lookAt(eye, target, up) {
      let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
      let len = Math.hypot(zx, zy, zz) || 1;
      zx /= len; zy /= len; zz /= len;

      let xx = up[1] * zz - up[2] * zy;
      let xy = up[2] * zx - up[0] * zz;
      let xz = up[0] * zy - up[1] * zx;
      len = Math.hypot(xx, xy, xz) || 1;
      xx /= len; xy /= len; xz /= len;

      const yx = zy * xz - zz * xy;
      const yy = zz * xx - zx * xz;
      const yz = zx * xy - zy * xx;

      const m = new Float32Array(16);
      m[0] = xx; m[1] = yx; m[2] = zx; m[3] = 0;
      m[4] = xy; m[5] = yy; m[6] = zy; m[7] = 0;
      m[8] = xz; m[9] = yz; m[10] = zz; m[11] = 0;
      m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
      m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
      m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
      m[15] = 1;
      return m;
    },
    translate(tx, ty, tz) {
      const m = Mat4.create();
      m[12] = tx; m[13] = ty; m[14] = tz;
      return m;
    },
    rotateY(rad) {
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      const m = Mat4.create();
      m[0] = c; m[2] = -s;
      m[8] = s; m[10] = c;
      return m;
    },
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function smootherstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  }
  function easeInOutQuad(t) {
    t = clamp(t, 0, 1);
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
  function easeInOutCubic(t) {
    t = clamp(t, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  // =========================================================================
  // Shaders (Shadow Map Pass + Main PBR-Inspired Lighting / Shadow-Catcher Pass)
  // =========================================================================
  const SHADOW_VS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  uniform mat4 uLightMVP;
  void main() {
    gl_Position = uLightMVP * vec4(aPos, 1.0);
  }`;

  const SHADOW_FS = `#version 300 es
  precision highp float;
  out vec4 fragColor;
  void main() {
    fragColor = vec4(1.0);
  }`;

  const MAIN_VS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNormal;
  layout(location = 2) in vec2 aUV;
  layout(location = 3) in float aAO;

  uniform mat4 uMVP;
  uniform mat4 uModel;
  uniform mat4 uLightVP;
  uniform float uFlipU;

  out vec3 vWorldPos;
  out vec3 vNormal;
  out vec2 vUV;
  out float vAO;
  out vec4 vLightSpacePos;

  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vNormal = mat3(uModel) * aNormal;
    vUV = vec2(uFlipU > 0.5 ? (1.0 - aUV.x) : aUV.x, aUV.y);
    vAO = aAO;
    vLightSpacePos = uLightVP * wp;
    gl_Position = uMVP * vec4(aPos, 1.0);
  }`;

  const MAIN_FS = `#version 300 es
  precision highp float;

  in vec3 vWorldPos;
  in vec3 vNormal;
  in vec2 vUV;
  in float vAO;
  in vec4 vLightSpacePos;

  uniform sampler2D uTex;
  uniform sampler2D uShadowMap;
  uniform vec3 uCamPos;
  uniform vec3 uLightDir;
  uniform vec3 uTint;
  uniform float uRoughness;
  uniform float uSpecStrength;
  uniform float uSubsurface;
  uniform float uClothSheen;
  uniform float uNormalSign;
  uniform float uUseTex;
  uniform float uShadowReceive;
  uniform float uIsDesk;
  uniform float uShadowCatcher;

  out vec4 fragColor;

  float computeShadow(vec4 lightSpacePos, vec3 N, vec3 L) {
    vec3 proj = lightSpacePos.xyz / lightSpacePos.w;
    proj = proj * 0.5 + 0.5;
    if (proj.x < 0.002 || proj.x > 0.998 || proj.y < 0.002 || proj.y > 0.998 || proj.z > 1.0) {
      return 1.0;
    }
    float ndl = max(dot(N, L), 0.0);
    float bias = max(0.00055, 0.0022 * (1.0 - ndl));
    vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));

    float vis = 0.0;
    float totalW = 0.0;
    for (int x = -2; x <= 2; x++) {
      for (int y = -2; y <= 2; y++) {
        float w = 1.0 / (1.0 + float(x * x + y * y) * 0.35);
        float d = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel * 1.6).r;
        vis += (proj.z - bias <= d ? 1.0 : 0.0) * w;
        totalW += w;
      }
    }
    return vis / totalW;
  }

  vec3 acesFilm(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec3 N = normalize(vNormal) * uNormalSign;
    vec3 L = normalize(uLightDir);

    // Transparent shadow-catcher mode for compositing cleanly onto the game's wooden desk!
    if (uShadowCatcher > 0.5) {
      float shadow = computeShadow(vLightSpacePos, N, L);
      float a = clamp((1.0 - shadow) * 0.48, 0.0, 0.52);
      if (a < 0.004) discard;
      fragColor = vec4(0.05, 0.08, 0.05, a);
      return;
    }

    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 L2 = normalize(vec3(-0.72, 0.52, -0.35));

    vec3 albedo = uUseTex > 0.5 ? texture(uTex, vUV).rgb : vec3(1.0);
    albedo *= uTint;
    albedo = pow(max(albedo, vec3(0.0001)), vec3(2.2));

    float shadow = uShadowReceive > 0.5 ? computeShadow(vLightSpacePos, N, L) : 1.0;
    float shadowFactor = mix(0.16, 1.0, shadow);

    vec3 keyColor = vec3(1.24, 1.15, 1.02);
    float ndl = max(dot(N, L), 0.0);
    float wrapNdl = max((dot(N, L) + uSubsurface) / (1.0 + uSubsurface), 0.0);
    vec3 diffKey = albedo * keyColor * mix(ndl, wrapNdl, 0.55) * shadowFactor;

    float backLit = max(dot(-N, L), 0.0) * uSubsurface * 0.34 * shadowFactor;
    vec3 sss = albedo * vec3(1.08, 0.92, 0.72) * backLit;

    float ndl2 = max(dot(N, L2), 0.0);
    vec3 diffFill = albedo * vec3(0.20, 0.23, 0.28) * ndl2 * vAO;

    float hemi = N.y * 0.5 + 0.5;
    vec3 ambColor = mix(vec3(0.18, 0.14, 0.10), vec3(0.30, 0.28, 0.25), hemi);
    vec3 ambient = albedo * ambColor * vAO;

    vec3 H = normalize(L + V);
    float ndh = max(dot(N, H), 0.0);
    float shininess = mix(96.0, 12.0, clamp(uRoughness, 0.0, 1.0));
    float spec = pow(ndh, shininess) * uSpecStrength * shadow * (0.25 + 0.75 * ndl);
    vec3 specCol = keyColor * spec;

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
    vec3 sheen = albedo * vec3(1.15, 0.95, 0.88) * fresnel * uClothSheen * (0.35 + 0.65 * shadowFactor);

    vec3 color = ambient + diffKey + sss + diffFill + specCol + sheen;

    if (uIsDesk > 0.5) {
      float dist = length(vWorldPos.xz * vec2(0.22, 0.28));
      float vig = clamp(1.0 - dist * dist * 0.24, 0.64, 1.0);
      color *= vig;
    }

    color = acesFilm(color * 0.96);
    color = pow(color, vec3(1.0 / 2.2));
    fragColor = vec4(color, 1.0);
  }`;

  // =========================================================================
  // Dynamic Geometry Builder (pos3 + normal3 + uv2 + ao1 = 9 floats/vertex)
  // =========================================================================
  class MeshBuilder {
    constructor() {
      this.verts = [];
      this.indices = [];
      this.vCount = 0;
    }
    reset() {
      this.verts.length = 0;
      this.indices.length = 0;
      this.vCount = 0;
    }
    addVertex(x, y, z, nx, ny, nz, u, v, ao = 1.0) {
      this.verts.push(x, y, z, nx, ny, nz, u, v, ao);
      return this.vCount++;
    }
    addTri(a, b, c) {
      this.indices.push(a, b, c);
    }
    addQuad(a, b, c, d) {
      this.indices.push(a, d, b, b, d, c);
    }
    addFlatQuad(p00, p10, p11, p01, uv00, uv10, uv11, uv01, ao00 = 1, ao10 = 1, ao11 = 1, ao01 = 1) {
      const e1x = p01[0] - p00[0], e1y = p01[1] - p00[1], e1z = p01[2] - p00[2];
      const e2x = p10[0] - p00[0], e2y = p10[1] - p00[1], e2z = p10[2] - p00[2];
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;

      const i0 = this.addVertex(p00[0], p00[1], p00[2], nx, ny, nz, uv00[0], uv00[1], ao00);
      const i1 = this.addVertex(p10[0], p10[1], p10[2], nx, ny, nz, uv10[0], uv10[1], ao10);
      const i2 = this.addVertex(p11[0], p11[1], p11[2], nx, ny, nz, uv11[0], uv11[1], ao11);
      const i3 = this.addVertex(p01[0], p01[1], p01[2], nx, ny, nz, uv01[0], uv01[1], ao01);
      this.addQuad(i0, i1, i2, i3);
    }
  }

  class GPUMesh {
    constructor(gl) {
      this.gl = gl;
      this.vao = gl.createVertexArray();
      this.vbo = gl.createBuffer();
      this.ibo = gl.createBuffer();
      this.indexCount = 0;

      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);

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
    }
    upload(builder) {
      const gl = this.gl;
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(builder.verts), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(builder.indices), gl.DYNAMIC_DRAW);
      this.indexCount = builder.indices.length;
      gl.bindVertexArray(null);
    }
    draw() {
      if (this.indexCount === 0) return;
      const gl = this.gl;
      gl.bindVertexArray(this.vao);
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);
    }
  }

  // =========================================================================
  // Book Dimensions (1 unit = 10 cm)
  // =========================================================================
  const BOOK = {
    PW: 1.50,
    PH: 2.15,
    BT: 0.28,
    HT: 0.14,
    CT: 0.032,
    OV_X: 0.048,
    OV_Z: 0.046,
  };
  BOOK.CW = BOOK.PW + BOOK.OV_X;
  BOOK.CH = BOOK.PH + 2 * BOOK.OV_Z;
  BOOK.S = BOOK.BT + BOOK.CT;
  BOOK.X_MID = -BOOK.S * 0.5;

  const NUM_TURNING_SHEETS = 18;

  // =========================================================================
  // Main BookEngine Class
  // =========================================================================
  class BookEngine {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.transparentBg = Boolean(options.transparentBg);
      this.drawBackArrow = Boolean(options.drawBackArrow);

      const gl = canvas.getContext("webgl2", {
        antialias: true,
        alpha: this.transparentBg,
        premultipliedAlpha: false,
        depth: true,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
      if (!gl) {
        throw new Error("WebGL2 is not supported in this browser.");
      }
      this.gl = gl;

      this.orbitYaw = 0;
      this.orbitPitch = 0;
      this.progress = 0;
      this.cameraPreset = "auto";
      this.cameraOverride = null; // optional { eye, target, fov }
      this.bookTransform = { slideX: 0, slideZ: 0, rotY: 0 };
      this.singlePageTurn = 0; // 0 = spread 1, (0..1) = flipping single page forward/back, 1 = spread 2
      this.spreadIndex = 0; // 0 = setup spread, 1 = next blank spread

      this._initShaders();
      this._initShadowMap();
      this._initTextures();
      this._initMeshes();
      this._buildStaticMeshes();
      this.setProgress(0);
    }

    _compileShader(type, src) {
      const gl = this.gl;
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error("Shader error: " + gl.getShaderInfoLog(s));
      }
      return s;
    }

    _linkProgram(vsSrc, fsSrc) {
      const gl = this.gl;
      const p = gl.createProgram();
      gl.attachShader(p, this._compileShader(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(p, this._compileShader(gl.FRAGMENT_SHADER, fsSrc));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error("Program link error: " + gl.getProgramInfoLog(p));
      }
      return p;
    }

    _initShaders() {
      const gl = this.gl;
      this.shadowProg = this._linkProgram(SHADOW_VS, SHADOW_FS);
      this.shadowLoc = {
        uLightMVP: gl.getUniformLocation(this.shadowProg, "uLightMVP"),
      };

      this.mainProg = this._linkProgram(MAIN_VS, MAIN_FS);
      const names = [
        "uMVP", "uModel", "uLightVP", "uFlipU", "uTex", "uShadowMap",
        "uCamPos", "uLightDir", "uTint", "uRoughness", "uSpecStrength",
        "uSubsurface", "uClothSheen", "uNormalSign", "uUseTex",
        "uShadowReceive", "uIsDesk", "uShadowCatcher",
      ];
      this.mainLoc = {};
      for (const n of names) {
        this.mainLoc[n] = gl.getUniformLocation(this.mainProg, n);
      }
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

      this.shadowFBO = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    _uploadCanvasTexture(canvas) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const aniso = gl.getExtension("EXT_texture_filter_anisotropic") ||
        gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
      if (aniso) {
        const maxAniso = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
        gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
      }
      return tex;
    }

    _initTextures() {
      const canvases = global.BookTextures.createAllTextures({
        drawBackArrow: this.drawBackArrow,
      });
      this.textures = {};
      for (const [k, c] of Object.entries(canvases)) {
        this.textures[k] = this._uploadCanvasTexture(c);
      }
      // Dedicated blank next-spread textures (Spread 2: empty pages with top-left back arrow)
      this.textures.pageNextLeft = this._uploadCanvasTexture(
        global.BookTextures.createBlankPageTexture({
          side: "left",
          seed: 751,
          drawBackArrow: this.drawBackArrow,
        })
      );
      this.textures.pageNextRight = this._uploadCanvasTexture(
        global.BookTextures.createBlankPageTexture({
          side: "right",
          seed: 752,
          drawBackArrow: false,
        })
      );
    }

    /**
     * Dynamically updates an existing WebGL texture in-place via texSubImage2D (<1ms GPU upload!).
     */
    updateTextureFromCanvas(name, canvas) {
      const gl = this.gl;
      const tex = this.textures[name];
      if (!tex || !canvas) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
    }

    _initMeshes() {
      const gl = this.gl;
      this.builder = new MeshBuilder();
      this.meshes = {
        desk: new GPUMesh(gl),
        backCoverOuter: new GPUMesh(gl),
        backCoverInner: new GPUMesh(gl),
        backCoverEdges: new GPUMesh(gl),
        frontCoverOuter: new GPUMesh(gl),
        frontCoverInner: new GPUMesh(gl),
        frontCoverEdges: new GPUMesh(gl),
        spineOuter: new GPUMesh(gl),
        spineInner: new GPUMesh(gl),
        endbands: new GPUMesh(gl),
        rightBlockTop: new GPUMesh(gl),
        rightBlockSides: new GPUMesh(gl),
        leftBlockTop: new GPUMesh(gl),
        leftBlockSides: new GPUMesh(gl),
        ribbon: new GPUMesh(gl),
        singleTurnSheet: new GPUMesh(gl),
        sheets: [],
      };
      for (let i = 0; i < NUM_TURNING_SHEETS; i++) {
        this.meshes.sheets.push(new GPUMesh(gl));
      }
    }

    _buildStaticMeshes() {
      const b = this.builder;
      // 1. Studio desk / shadow-catcher plane at Y = 0
      b.reset();
      const D = 10.0;
      b.addFlatQuad(
        [-D, 0, -D], [D, 0, -D], [D, 0, D], [-D, 0, D],
        [0, 0], [1, 0], [1, 1], [0, 1]
      );
      this.meshes.desk.upload(b);

      // 2. Back cover (flat on desk: X in [0, CW], Y in [0, CT], Z in [-CH/2, CH/2])
      const { CW, CH, CT } = BOOK;
      const hz = CH * 0.5;

      b.reset();
      b.addFlatQuad(
        [0, CT, -hz], [CW, CT, -hz], [CW, CT, hz], [0, CT, hz],
        [0, 0], [1, 0], [1, 1], [0, 1],
        0.72, 1.0, 1.0, 0.72
      );
      this.meshes.backCoverInner.upload(b);

      b.reset();
      b.addFlatQuad(
        [CW, 0.001, -hz], [0, 0.001, -hz], [0, 0.001, hz], [CW, 0.001, hz],
        [0, 0], [1, 0], [1, 1], [0, 1]
      );
      this.meshes.backCoverOuter.upload(b);

      b.reset();
      b.addFlatQuad(
        [CW, CT, -hz], [CW, 0, -hz], [CW, 0, hz], [CW, CT, hz],
        [0, 0], [1, 0], [1, 1], [0, 1]
      );
      b.addFlatQuad(
        [0, CT, -hz], [0, 0, -hz], [CW, 0, -hz], [CW, CT, -hz],
        [0, 0], [1, 0], [1, 1], [0, 1]
      );
      b.addFlatQuad(
        [CW, CT, hz], [CW, 0, hz], [0, 0, hz], [0, CT, hz],
        [0, 0], [1, 0], [1, 1], [0, 1]
      );
      this.meshes.backCoverEdges.upload(b);
    }

    /**
     * Evaluates the kinematic state of the book for normalized timeline progress t in [0, 1].
     * Front cover leads cleanly BEFORE any turning sheets lift so pages never bleed through the cover!
     */
    _computeKinematics(t) {
      t = clamp(t, 0, 1);
      const u = clamp((t - 0.08) / 0.80, 0, 1);

      // Front cover lifts briskly first (reaches ~22 deg before the first sheet peels!)
      const coverProg = smootherstep(0.0, 0.72, u);
      const psi = Math.PI * coverProg;

      // Spine follows smoothly behind the front cover
      const spineProg = smootherstep(0.18, 0.82, u);
      const phi = (Math.PI * 0.5) + (Math.PI * 0.5) * spineProg;

      const Fx = BOOK.S * Math.cos(phi);
      const Fy = BOOK.CT * 0.5 + BOOK.S * Math.sin(phi);

      // Page transfer from right stack to left stack (splitting 50/50 to the middle page)
      const rightDeplete = smootherstep(0.14, 0.80, u);
      const leftAccum = smootherstep(0.30, 0.92, u);

      // Arch formation starts smoothly as pages fan off
      const rightArch = smootherstep(0.18, 0.90, u);
      const leftArch = smootherstep(0.34, 0.96, u);

      // Smoothly shift book X so closed book AND open spread stay centered
      const centerShiftProg = smootherstep(0.06, 0.82, u);
      const bookOffsetX = lerp(-BOOK.CW * 0.5, -BOOK.X_MID, centerShiftProg);

      return {
        t,
        u,
        coverProg,
        psi,
        spineProg,
        phi,
        Fx,
        Fy,
        rightDeplete,
        leftAccum,
        rightArch,
        leftArch,
        bookOffsetX,
      };
    }

    /**
     * Enforces that a point (x, y) stays strictly on the interior side of the Front Cover's
     * inner face plane (preventing ANY page from ever bleeding or clipping through the cover!).
     */
    _clampInsideFrontCover(x, y, k, margin) {
      const cosP = Math.cos(k.psi);
      const sinP = Math.sin(k.psi);
      // Interior normal pointing away from outer cover into the pages:
      // at psi=0: (0, -1) down; at psi=pi/2: (+1, 0) right; at psi=pi: (0, +1) up
      const nInX = sinP;
      const nInY = -cosP;
      const offset = BOOK.CT * 0.5 + margin;
      const pInX = k.Fx + nInX * offset;
      const pInY = k.Fy + nInY * offset;

      const dist = (x - pInX) * nInX + (y - pInY) * nInY;
      if (dist < 0) {
        x += (-dist) * nInX;
        y += (-dist) * nInY;
      }
      return [x, y];
    }

    _rightTopProfile(r, thickness, archAmt, k) {
      const xStart = lerp(0.014, BOOK.X_MID + 0.008, archAmt);
      const xEnd = 0.014 + BOOK.PW - 0.032 * archAmt;
      const x = lerp(xStart, xEnd, r);

      // Slightly inset by 0.004 when closed so the closed text block sits cleanly INSIDE the cover!
      const flatY = BOOK.CT + thickness - 0.004 * (1.0 - archAmt);
      const gutterDip = BOOK.CT + 0.036;
      const rise = 1.0 - Math.pow(1.0 - r, 4.2);
      const archCrown = 0.056 * Math.sin(Math.pow(r, 0.72) * Math.PI) * (1.0 - 0.35 * r);
      const openY = lerp(gutterDip, flatY, rise) + archCrown;

      let y = lerp(flatY, openY, archAmt);
      // Keep the top of the right block strictly inside the front cover when cover is nearly closed
      if (k.psi < 1.1) {
        const c = this._clampInsideFrontCover(x, y, k, 0.004);
        y = Math.max(BOOK.CT + 0.01, Math.min(y, c[1]));
      }
      return [x, y];
    }

    _leftTopProfile(r, thickness, archAmt, k) {
      const cosP = Math.cos(k.psi);
      const sinP = Math.sin(k.psi);
      const inX = sinP;
      const inY = -cosP;

      // Only pull r=0 toward center gutter once front cover is nearly flat (avoids spine pinch!)
      const flatOpen = smoothstep(2.1, Math.PI, k.psi);
      const gutterPull = (BOOK.S * 0.5 - 0.008) * archAmt * flatOpen;
      const wStart = 0.014 - gutterPull;
      const wEnd = 0.014 + BOOK.PW - 0.032 * archAmt;
      const w = lerp(wStart, wEnd, r);

      const flatH = BOOK.CT * 0.5 + thickness;
      const gutterH = BOOK.CT * 0.5 + 0.036;
      const rise = 1.0 - Math.pow(1.0 - r, 4.2);
      const archCrown = 0.056 * Math.sin(Math.pow(r, 0.72) * Math.PI) * (1.0 - 0.35 * r);
      const openH = lerp(gutterH, flatH, rise) + archCrown;
      const h = lerp(flatH, openH, archAmt * flatOpen);

      const x = k.Fx + cosP * w + inX * h;
      const y = k.Fy + sinP * w + inY * h;
      return [x, y];
    }

    _updateFrontCoverMesh(k) {
      const b = this.builder;
      const { CW, CH, CT } = BOOK;
      const hz = CH * 0.5;
      const cosP = Math.cos(k.psi);
      const sinP = Math.sin(k.psi);
      const upX = -sinP;
      const upY = cosP;

      const pt = (w, h, z) => [
        k.Fx + cosP * w + upX * h,
        k.Fy + sinP * w + upY * h,
        z,
      ];
      const halfT = CT * 0.5;

      b.reset();
      b.addFlatQuad(
        pt(0, halfT, -hz), pt(CW, halfT, -hz), pt(CW, halfT, hz), pt(0, halfT, hz),
        [0, 0], [1, 0], [1, 1], [0, 1]
      );
      this.meshes.frontCoverOuter.upload(b);

      b.reset();
      b.addFlatQuad(
        pt(CW, -halfT, -hz), pt(0, -halfT, -hz), pt(0, -halfT, hz), pt(CW, -halfT, hz),
        [0, 0], [1, 0], [1, 1], [0, 1],
        1.0, 0.72, 0.72, 1.0
      );
      this.meshes.frontCoverInner.upload(b);

      b.reset();
      b.addFlatQuad(
        pt(CW, halfT, -hz), pt(CW, -halfT, -hz), pt(CW, -halfT, hz), pt(CW, halfT, hz),
        [0, 0], [1, 0], [1, 1], [0, 1]
      );
      b.addFlatQuad(
        pt(0, halfT, -hz), pt(0, -halfT, -hz), pt(CW, -halfT, -hz), pt(CW, halfT, -hz),
        [0, 0], [1, 0], [1, 1], [0, 1]
      );
      b.addFlatQuad(
        pt(CW, halfT, hz), pt(CW, -halfT, hz), pt(0, -halfT, hz), pt(0, halfT, hz),
        [0, 0], [1, 0], [1, 1], [0, 1]
      );
      this.meshes.frontCoverEdges.upload(b);
    }

    _updateSpineMesh(k) {
      const b = this.builder;
      const { CH, CT, PH } = BOOK;
      const hz = CH * 0.5;
      const N = 16;
      const halfT = CT * 0.5;

      const dx = k.Fx;
      const dy = k.Fy - CT * 0.5;
      const outX = -Math.sin(k.phi);
      const outY = Math.cos(k.phi);
      const bulge = 0.050 * (1.0 - k.spineProg);

      const ptsOut = [];
      const ptsIn = [];
      for (let i = 0; i <= N; i++) {
        const s = i / N;
        const arch = Math.sin(s * Math.PI) * bulge;
        const cx = dx * s + outX * arch;
        const cy = CT * 0.5 + dy * s + outY * arch;

        const tX = dx + outX * (Math.PI * Math.cos(s * Math.PI) * bulge);
        const tY = dy + outY * (Math.PI * Math.cos(s * Math.PI) * bulge);
        const tLen = Math.hypot(tX, tY) || 1;
        const nX = -tY / tLen;
        const nY = tX / tLen;

        const ox = cx + nX * halfT;
        const oy = Math.max(0.001, cy + nY * halfT);
        const ix = cx - nX * halfT;
        const iy = Math.max(0.003, cy - nY * halfT);
        ptsOut.push({ x: ox, y: oy, nx: nX, ny: nY, s });
        ptsIn.push({ x: ix, y: iy, nx: -nX, ny: -nY, s });
      }

      b.reset();
      for (let i = 0; i < N; i++) {
        const p0 = ptsOut[i];
        const p1 = ptsOut[i + 1];
        const i0 = b.addVertex(p0.x, p0.y, -hz, p0.nx, p0.ny, 0, p0.s, 0, 1.0);
        const i1 = b.addVertex(p1.x, p1.y, -hz, p1.nx, p1.ny, 0, p1.s, 0, 1.0);
        const i2 = b.addVertex(p1.x, p1.y, hz, p1.nx, p1.ny, 0, p1.s, 1, 1.0);
        const i3 = b.addVertex(p0.x, p0.y, hz, p0.nx, p0.ny, 0, p0.s, 1, 1.0);
        b.addQuad(i0, i1, i2, i3);
      }
      for (let i = 0; i < N; i++) {
        const o0 = ptsOut[i], o1 = ptsOut[i + 1];
        const n0 = ptsIn[i], n1 = ptsIn[i + 1];
        b.addFlatQuad(
          [o0.x, o0.y, -hz], [n0.x, n0.y, -hz], [n1.x, n1.y, -hz], [o1.x, o1.y, -hz],
          [0, 0], [1, 0], [1, 1], [0, 1], 0.85, 0.75, 0.75, 0.85
        );
        b.addFlatQuad(
          [o1.x, o1.y, hz], [n1.x, n1.y, hz], [n0.x, n0.y, hz], [o0.x, o0.y, hz],
          [0, 0], [1, 0], [1, 1], [0, 1], 0.85, 0.75, 0.75, 0.85
        );
      }
      this.meshes.spineOuter.upload(b);

      b.reset();
      for (let i = 0; i < N; i++) {
        const p0 = ptsIn[i];
        const p1 = ptsIn[i + 1];
        const i0 = b.addVertex(p1.x, p1.y, -hz, p1.nx, p1.ny, 0, p1.s, 0, 0.45);
        const i1 = b.addVertex(p0.x, p0.y, -hz, p0.nx, p0.ny, 0, p0.s, 0, 0.45);
        const i2 = b.addVertex(p0.x, p0.y, hz, p0.nx, p0.ny, 0, p0.s, 1, 0.45);
        const i3 = b.addVertex(p1.x, p1.y, hz, p1.nx, p1.ny, 0, p1.s, 1, 0.45);
        b.addQuad(i0, i1, i2, i3);
      }
      this.meshes.spineInner.upload(b);

      // Clean tucked headband & tailband (каптал)
      b.reset();
      const phz = PH * 0.5;
      const ebW = 0.014;
      for (const zSign of [-1, 1]) {
        const z0 = zSign * (phz - 0.004);
        const z1 = zSign * (phz + ebW);
        for (let i = 2; i < N - 2; i++) {
          const p0 = ptsIn[i], p1 = ptsIn[i + 1];
          const q0 = [p0.x + p0.nx * 0.008, p0.y + p0.ny * 0.008];
          const q1 = [p1.x + p1.nx * 0.008, p1.y + p1.ny * 0.008];
          if (zSign < 0) {
            b.addFlatQuad(
              [p0.x, p0.y, z0], [q0[0], q0[1], z1], [q1[0], q1[1], z1], [p1.x, p1.y, z0],
              [0, 0], [1, 0], [1, 1], [0, 1], 0.82, 0.92, 0.92, 0.82
            );
          } else {
            b.addFlatQuad(
              [p1.x, p1.y, z0], [q1[0], q1[1], z1], [q0[0], q0[1], z1], [p0.x, p0.y, z0],
              [0, 0], [1, 0], [1, 1], [0, 1], 0.82, 0.92, 0.92, 0.82
            );
          }
        }
      }
      this.meshes.endbands.upload(b);
    }

    _updateRightBlockMesh(k) {
      const b = this.builder;
      const { PW, PH, BT, HT, CT } = BOOK;
      const phz = PH * 0.5;
      const thickness = lerp(BT, HT, k.rightDeplete);
      const N = 28;

      const topPts = [];
      const botPts = [];
      for (let i = 0; i <= N; i++) {
        const r = i / N;
        const tp = this._rightTopProfile(r, thickness, k.rightArch, k);
        const bx = 0.014 + r * PW;
        const by = CT + 0.001;
        topPts.push(tp);
        botPts.push([bx, by]);
      }

      const topNormals = [];
      for (let i = 0; i <= N; i++) {
        const pPrev = topPts[Math.max(0, i - 1)];
        const pNext = topPts[Math.min(N, i + 1)];
        const tx = pNext[0] - pPrev[0];
        const ty = pNext[1] - pPrev[1];
        const len = Math.hypot(tx, ty) || 1;
        topNormals.push([-ty / len, tx / len]);
      }

      b.reset();
      for (let i = 0; i < N; i++) {
        const r0 = i / N, r1 = (i + 1) / N;
        const p0 = topPts[i], p1 = topPts[i + 1];
        const n0 = topNormals[i], n1 = topNormals[i + 1];
        const ao0 = lerp(1.0, 0.46 + 0.54 * smoothstep(0.0, 0.22, r0), k.rightArch);
        const ao1 = lerp(1.0, 0.46 + 0.54 * smoothstep(0.0, 0.22, r1), k.rightArch);

        const i0 = b.addVertex(p0[0], p0[1], -phz, n0[0], n0[1], 0, r0, 0, ao0);
        const i1 = b.addVertex(p1[0], p1[1], -phz, n1[0], n1[1], 0, r1, 0, ao1);
        const i2 = b.addVertex(p1[0], p1[1], phz, n1[0], n1[1], 0, r1, 1, ao1);
        const i3 = b.addVertex(p0[0], p0[1], phz, n0[0], n0[1], 0, r0, 1, ao0);
        b.addQuad(i0, i1, i2, i3);
      }
      this.meshes.rightBlockTop.upload(b);

      b.reset();
      const vScale = thickness / BT;
      const ptTopR = topPts[N];
      const ptBotR = botPts[N];
      b.addFlatQuad(
        [ptTopR[0], ptTopR[1], -phz],
        [ptBotR[0], ptBotR[1], -phz],
        [ptBotR[0], ptBotR[1], phz],
        [ptTopR[0], ptTopR[1], phz],
        [0, 0], [0, vScale], [1, vScale], [1, 0],
        0.96, 0.84, 0.84, 0.96
      );

      for (let i = 0; i < N; i++) {
        const r0 = i / N, r1 = (i + 1) / N;
        const t0 = topPts[i], t1 = topPts[i + 1];
        const bt0 = botPts[i], bt1 = botPts[i + 1];
        const ao0 = 0.65 + 0.35 * smoothstep(0.0, 0.18, r0);
        const ao1 = 0.65 + 0.35 * smoothstep(0.0, 0.18, r1);

        b.addFlatQuad(
          [t0[0], t0[1], -phz], [bt0[0], bt0[1], -phz], [bt1[0], bt1[1], -phz], [t1[0], t1[1], -phz],
          [r0, 0], [r0, vScale], [r1, vScale], [r1, 0],
          ao0, ao0 * 0.86, ao1 * 0.86, ao1
        );
        b.addFlatQuad(
          [t1[0], t1[1], phz], [bt1[0], bt1[1], phz], [bt0[0], bt0[1], phz], [t0[0], t0[1], phz],
          [r1, 0], [r1, vScale], [r0, vScale], [r0, 0],
          ao1, ao1 * 0.86, ao0 * 0.86, ao0
        );
      }
      this.meshes.rightBlockSides.upload(b);
    }

    _updateLeftBlockMesh(k) {
      const b = this.builder;
      const { PW, PH, BT, HT, CT } = BOOK;
      const phz = PH * 0.5;
      const thickness = HT * k.leftAccum;

      if (thickness < 0.002) {
        b.reset();
        this.meshes.leftBlockTop.upload(b);
        this.meshes.leftBlockSides.upload(b);
        return;
      }

      const cosP = Math.cos(k.psi);
      const sinP = Math.sin(k.psi);
      const inX = sinP;
      const inY = -cosP;
      const N = 28;

      const topPts = [];
      const botPts = [];
      for (let i = 0; i <= N; i++) {
        const r = i / N;
        const tp = this._leftTopProfile(r, thickness, k.leftArch, k);
        const wBot = 0.014 + r * PW;
        const hBot = CT * 0.5 + 0.001;
        const bx = k.Fx + cosP * wBot + inX * hBot;
        const by = k.Fy + sinP * wBot + inY * hBot;
        topPts.push(tp);
        botPts.push([bx, by]);
      }

      const topNormals = [];
      for (let i = 0; i <= N; i++) {
        const pPrev = topPts[Math.max(0, i - 1)];
        const pNext = topPts[Math.min(N, i + 1)];
        const tx = pNext[0] - pPrev[0];
        const ty = pNext[1] - pPrev[1];
        const len = Math.hypot(tx, ty) || 1;
        topNormals.push([ty / len, -tx / len]);
      }

      b.reset();
      for (let i = 0; i < N; i++) {
        const r0 = i / N, r1 = (i + 1) / N;
        const u0 = 1.0 - r0, u1 = 1.0 - r1;
        const p0 = topPts[i], p1 = topPts[i + 1];
        const n0 = topNormals[i], n1 = topNormals[i + 1];
        const ao0 = lerp(1.0, 0.46 + 0.54 * smoothstep(0.0, 0.22, r0), k.leftArch);
        const ao1 = lerp(1.0, 0.46 + 0.54 * smoothstep(0.0, 0.22, r1), k.leftArch);

        const i0 = b.addVertex(p1[0], p1[1], -phz, n1[0], n1[1], 0, u1, 0, ao1);
        const i1 = b.addVertex(p0[0], p0[1], -phz, n0[0], n0[1], 0, u0, 0, ao0);
        const i2 = b.addVertex(p0[0], p0[1], phz, n0[0], n0[1], 0, u0, 1, ao0);
        const i3 = b.addVertex(p1[0], p1[1], phz, n1[0], n1[1], 0, u1, 1, ao1);
        b.addQuad(i0, i1, i2, i3);
      }
      this.meshes.leftBlockTop.upload(b);

      b.reset();
      const vScale = thickness / BT;
      const ptTopL = topPts[N];
      const ptBotL = botPts[N];
      b.addFlatQuad(
        [ptBotL[0], ptBotL[1], -phz],
        [ptTopL[0], ptTopL[1], -phz],
        [ptTopL[0], ptTopL[1], phz],
        [ptBotL[0], ptBotL[1], phz],
        [0, vScale], [0, 0], [1, 0], [1, vScale],
        0.84, 0.96, 0.96, 0.84
      );

      for (let i = 0; i < N; i++) {
        const r0 = i / N, r1 = (i + 1) / N;
        const t0 = topPts[i], t1 = topPts[i + 1];
        const bt0 = botPts[i], bt1 = botPts[i + 1];
        const ao0 = 0.65 + 0.35 * smoothstep(0.0, 0.18, r0);
        const ao1 = 0.65 + 0.35 * smoothstep(0.0, 0.18, r1);

        b.addFlatQuad(
          [t1[0], t1[1], -phz], [bt1[0], bt1[1], -phz], [bt0[0], bt0[1], -phz], [t0[0], t0[1], -phz],
          [r1, 0], [r1, vScale], [r0, vScale], [r0, 0],
          ao1, ao1 * 0.86, ao0 * 0.86, ao0
        );
        b.addFlatQuad(
          [t0[0], t0[1], phz], [bt0[0], bt0[1], phz], [bt1[0], bt1[1], phz], [t1[0], t1[1], phz],
          [r0, 0], [r0, vScale], [r1, vScale], [r1, 0],
          ao0, ao0 * 0.86, ao1 * 0.86, ao1
        );
      }
      this.meshes.leftBlockSides.upload(b);
    }

    /**
     * Computes exact arc length of a 2D profile curve so turning sheets
     * ALWAYS match the exact width of the resting right/left page stacks
     * with zero shrinking, zero edge-clipping, and zero double-motion!
     */
    _profileArcLength(profileFn, steps = 20) {
      let total = 0;
      let prev = profileFn(0);
      for (let i = 1; i <= steps; i++) {
        const cur = profileFn(i / steps);
        total += Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
        prev = cur;
      }
      return total;
    }

    /**
     * Builds all active curved turning pages fanning across to the middle spread.
     * Uses exact profile-matched arc length + angle-locked lift/land blending
     * and strict mathematical cover & stack non-penetration guards.
     */
    _updateTurningSheets(k) {
      const b = this.builder;
      const { PH, BT, HT } = BOOK;
      const phz = PH * 0.5;
      const NX = 22;
      const NZ = 6;

      this.sheetActive = new Array(NUM_TURNING_SHEETS).fill(false);

      // Don't launch any turning sheet until the front cover has clearly lifted off the text block!
      if (k.psi < 0.14) return;

      const rightThick = lerp(BT, HT, k.rightDeplete);
      const leftThick = Math.max(0.004, HT * k.leftAccum);
      const rightArcLen = this._profileArcLength((r) => this._rightTopProfile(r, rightThick, k.rightArch, k));
      const leftArcLen = this._profileArcLength((r) => this._leftTopProfile(r, leftThick, k.leftArch, k));

      for (let sIdx = 0; sIdx < NUM_TURNING_SHEETS; sIdx++) {
        const frac = sIdx / (NUM_TURNING_SHEETS - 1);
        const tStart = lerp(0.12, 0.54, Math.pow(frac, 0.92));
        const tEnd = sIdx === NUM_TURNING_SHEETS - 1
          ? 0.985
          : lerp(0.46, 0.91, Math.pow(sIdx / (NUM_TURNING_SHEETS - 2), 0.95));

        const rawP = (k.u - tStart) / (tEnd - tStart);
        if (rawP <= 0.001 || rawP >= 0.999) {
          this.sheetActive[sIdx] = false;
          continue;
        }
        this.sheetActive[sIdx] = true;

        // Smooth single-arc ease (no dead pause at start/end!)
        const p = easeInOutQuad(rawP);
        // Keep base angle safely behind the opening front cover at all times
        const maxCoverAngle = Math.max(0.03, k.psi - 0.11);
        const baseAlpha = Math.min(Math.PI * p, maxCoverAngle);

        // Angle-locked blending: dissolves cleanly in lockstep with actual lift & landing (zero double-step!)
        const blendStart = Math.pow(1.0 - p, 4.0);
        const blendEnd = Math.pow(p, 4.0);
        const sheetLen = lerp(rightArcLen, leftArcLen, p);
        const ds = sheetLen / NX;

        // Realistic micro paper clearances (strictly smaller than CT = 0.032!)
        const startClearance = 0.0015 + (NUM_TURNING_SHEETS - sIdx) * 0.00045;
        const endClearance = 0.0018 + (sIdx + 1) * 0.0006;

        const startRoot = this._rightTopProfile(0, rightThick, k.rightArch, k);
        const endRoot = this._leftTopProfile(0, leftThick, k.leftArch, k);
        let rootX = lerp(startRoot[0], endRoot[0], p);
        let rootY = lerp(startRoot[1] + startClearance, endRoot[1] + endClearance, p);
        const clampedRoot = this._clampInsideFrontCover(rootX, rootY, k, 0.008);
        rootX = clampedRoot[0];
        rootY = clampedRoot[1];

        const grid = [];
        for (let iz = 0; iz <= NZ; iz++) {
          const vz = iz / NZ;
          const z = lerp(-phz, phz, vz);
          const zNorm = (vz - 0.5) * 2.0;

          const row = [];
          let curX = rootX;
          let curY = rootY;

          const airEnv = Math.sin(p * Math.PI);
          const cornerLead = 0.070 * airEnv * zNorm;

          for (let ix = 0; ix <= NX; ix++) {
            const r = ix / NX;

            let px, py;
            if (ix === 0) {
              px = curX;
              py = curY;
            } else {
              const lag = -0.46 * airEnv * Math.pow(r, 1.25);
              const rawTheta = baseAlpha + lag + cornerLead * r;
              const theta = clamp(rawTheta, -0.14, Math.min(Math.PI + 0.12, maxCoverAngle + 0.02));
              curX += ds * Math.cos(theta);
              curY += ds * Math.sin(theta);
              px = curX;
              py = curY;
            }

            const rp = this._rightTopProfile(r, rightThick, k.rightArch, k);
            const lp = this._leftTopProfile(r, leftThick, k.leftArch, k);
            const settleClear = sIdx === NUM_TURNING_SHEETS - 1
              ? lerp(0.008, 0.003, smoothstep(0.75, 1.0, p))
              : endClearance;

            if (blendStart > 0.0005) {
              px = lerp(px, rp[0], blendStart);
              py = lerp(py, rp[1] + startClearance, blendStart);
            }
            if (blendEnd > 0.0005) {
              px = lerp(px, lp[0], blendEnd);
              py = lerp(py, lp[1] + settleClear, blendEnd);
            }

            // Guarantee sheet stays strictly ABOVE right stack on launch & left arch on landing
            if (p < 0.35) {
              const guardR = 1.0 - smoothstep(0.16, 0.35, p);
              py = Math.max(py, lerp(BOOK.CT + 0.008, rp[1] + startClearance, guardR));
            }
            if (p > 0.65) {
              const guardL = smoothstep(0.65, 0.84, p);
              py = Math.max(py, lerp(BOOK.CT + 0.008, lp[1] + settleClear, guardL));
            }

            // Hard analytical non-penetration guard against the Front Cover!
            const clamped = this._clampInsideFrontCover(px, py, k, 0.010);
            px = clamped[0];
            py = Math.max(BOOK.CT + 0.008, clamped[1]);

            row.push([px, py, z]);
          }
          grid.push(row);
        }

        b.reset();
        const cols = NX + 1;
        for (let iz = 0; iz <= NZ; iz++) {
          const vz = iz / NZ;
          for (let ix = 0; ix <= NX; ix++) {
            const r = ix / NX;
            const pC = grid[iz][ix];
            const pL = grid[iz][Math.max(0, ix - 1)];
            const pR = grid[iz][Math.min(NX, ix + 1)];
            const pU = grid[Math.max(0, iz - 1)][ix];
            const pD = grid[Math.min(NZ, iz + 1)][ix];

            const tRx = pR[0] - pL[0], tRy = pR[1] - pL[1], tRz = pR[2] - pL[2];
            const tZx = pD[0] - pU[0], tZy = pD[1] - pU[1], tZz = pD[2] - pU[2];
            let nx = tZy * tRz - tZz * tRy;
            let ny = tZz * tRx - tZx * tRz;
            let nz = tZx * tRy - tZy * tRx;
            const len = Math.hypot(nx, ny, nz) || 1;
            nx /= len; ny /= len; nz /= len;

            const ao = 0.56 + 0.44 * smoothstep(0.0, 0.22, r);
            b.addVertex(pC[0], pC[1], pC[2], nx, ny, nz, r, vz, ao);
          }
        }
        for (let iz = 0; iz < NZ; iz++) {
          for (let ix = 0; ix < NX; ix++) {
            const a = iz * cols + ix;
            const c1 = a + 1;
            const d = a + cols;
            const c2 = d + 1;
            b.addQuad(a, c1, c2, d);
          }
        }
        this.meshes.sheets[sIdx].upload(b);
      }
    }

    _updateRibbonMesh(k) {
      const b = this.builder;
      b.reset();

      const { PH, CT, HT } = BOOK;
      const phz = PH * 0.5;
      const rw = 0.017;
      const openAmt = k.rightArch;

      const xGutter = lerp(0.11, BOOK.X_MID, openAmt);
      const yGutter = lerp(CT + HT, CT + 0.043, openAmt);

      const segs = 18;
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const s = i / segs;
        let x, y, z;
        if (s < 0.72) {
          const f = s / 0.72;
          z = lerp(-phz + 0.04, phz, f);
          x = xGutter + Math.sin(f * Math.PI) * 0.006 * openAmt;
          y = yGutter + 0.002;
        } else {
          const f = (s - 0.72) / 0.28;
          z = phz + f * 0.25;
          x = xGutter + Math.sin(f * 2.2) * 0.032 + f * 0.025;
          y = lerp(yGutter + 0.002, 0.005, smoothstep(0.0, 0.72, f));
        }
        pts.push([x, y, z]);
      }

      for (let i = 0; i < segs; i++) {
        const p0 = pts[i], p1 = pts[i + 1];
        const s0 = i / segs, s1 = (i + 1) / segs;
        const ao0 = s0 < 0.72 ? 0.56 : 0.90;
        const ao1 = s1 < 0.72 ? 0.56 : 0.90;
        b.addFlatQuad(
          [p0[0] - rw, p0[1], p0[2]],
          [p0[0] + rw, p0[1], p0[2]],
          [p1[0] + rw, p1[1], p1[2]],
          [p1[0] - rw, p1[1], p1[2]],
          [0, s0], [1, s0], [1, s1], [0, s1],
          ao0, ao0, ao1, ao1
        );
      }

      const pEnd = pts[segs];
      const tipLen = 0.038;
      const v0 = b.addVertex(pEnd[0] - rw, pEnd[1], pEnd[2], 0, 1, 0, 0, 1, 0.95);
      const vMid = b.addVertex(pEnd[0], pEnd[1], pEnd[2] + tipLen * 0.35, 0, 1, 0, 0.5, 1, 0.95);
      const vL = b.addVertex(pEnd[0] - rw, 0.005, pEnd[2] + tipLen, 0, 1, 0, 0, 1, 0.95);
      const v1 = b.addVertex(pEnd[0] + rw, pEnd[1], pEnd[2], 0, 1, 0, 1, 1, 0.95);
      const vR = b.addVertex(pEnd[0] + rw, 0.005, pEnd[2] + tipLen, 0, 1, 0, 1, 1, 0.95);
      b.addTri(v0, vL, vMid);
      b.addTri(vMid, vR, v1);

      this.meshes.ribbon.upload(b);
    }

    /**
     * Builds the interactive single turning sheet when flipping between Spread 1 and Spread 2.
     * Matches exact arc length of the open right/left gull-wing arches with angle-locked blending
     * for ONE single, silky, artifact-free page turn!
     */
    _updateSingleTurnSheetMesh(k) {
      const b = this.builder;
      const rawP = this.singlePageTurn;
      if (rawP <= 0.001 || rawP >= 0.999 || k.u < 0.99) {
        b.reset();
        this.meshes.singleTurnSheet.upload(b);
        return;
      }

      const { PH, HT } = BOOK;
      const phz = PH * 0.5;
      const NX = 24;
      const NZ = 8;

      // Exact arc length of the open right/left page surface (eliminates any width shrink or edge clipping!)
      const pageArcLen = this._profileArcLength((r) => this._rightTopProfile(r, HT, 1.0, k));
      const ds = pageArcLen / NX;

      // Single crisp continuous swing ease
      const p = easeInOutQuad(rawP);
      const baseAlpha = Math.PI * p;
      // Angle-locked smooth transitions into the resting gull-wing profiles at p=0 and p=1
      const blendStart = Math.pow(1.0 - p, 4.0);
      const blendEnd = Math.pow(p, 4.0);
      const airEnv = Math.sin(p * Math.PI);

      const startRoot = this._rightTopProfile(0, HT, 1.0, k);
      const endRoot = this._leftTopProfile(0, HT, 1.0, k);
      const rootX = lerp(startRoot[0], endRoot[0], p);
      const rootY = lerp(startRoot[1], endRoot[1], p) + 0.005;

      const grid = [];
      for (let iz = 0; iz <= NZ; iz++) {
        const vz = iz / NZ;
        const z = lerp(-phz, phz, vz);
        const zNorm = (vz - 0.5) * 2.0; // bottom-right corner lifts slightly first
        const cornerLead = 0.085 * airEnv * zNorm;

        const row = [];
        let curX = rootX;
        let curY = rootY;

        for (let ix = 0; ix <= NX; ix++) {
          const r = ix / NX;
          let px, py;
          if (ix === 0) {
            px = curX;
            py = curY;
          } else {
            const lag = -0.46 * airEnv * Math.pow(r, 1.25);
            const theta = clamp(baseAlpha + lag + cornerLead * r, -0.14, Math.PI + 0.14);
            curX += ds * Math.cos(theta);
            curY += ds * Math.sin(theta);
            px = curX;
            py = curY;
          }

          const rp = this._rightTopProfile(r, HT, 1.0, k);
          const lp = this._leftTopProfile(r, HT, 1.0, k);
          if (blendStart > 0.0005) {
            px = lerp(px, rp[0], blendStart);
            py = lerp(py, rp[1] + 0.005, blendStart);
          }
          if (blendEnd > 0.0005) {
            px = lerp(px, lp[0], blendEnd);
            py = lerp(py, lp[1] + 0.005, blendEnd);
          }

          // Strict clearance above both page stacks (zero Z-fighting!)
          if (p < 0.35) {
            const gR = 1.0 - smoothstep(0.16, 0.35, p);
            py = Math.max(py, lerp(BOOK.CT + 0.008, rp[1] + 0.005, gR));
          }
          if (p > 0.65) {
            const gL = smoothstep(0.65, 0.84, p);
            py = Math.max(py, lerp(BOOK.CT + 0.008, lp[1] + 0.005, gL));
          }
          py = Math.max(BOOK.CT + 0.008, py);
          row.push([px, py, z]);
        }
        grid.push(row);
      }

      b.reset();
      const cols = NX + 1;
      for (let iz = 0; iz <= NZ; iz++) {
        const vz = iz / NZ;
        for (let ix = 0; ix <= NX; ix++) {
          const r = ix / NX;
          const pC = grid[iz][ix];
          const pL = grid[iz][Math.max(0, ix - 1)];
          const pR = grid[iz][Math.min(NX, ix + 1)];
          const pU = grid[Math.max(0, iz - 1)][ix];
          const pD = grid[Math.min(NZ, iz + 1)][ix];

          const tRx = pR[0] - pL[0], tRy = pR[1] - pL[1], tRz = pR[2] - pL[2];
          const tZx = pD[0] - pU[0], tZy = pD[1] - pU[1], tZz = pD[2] - pU[2];
          let nx = tZy * tRz - tZz * tRy;
          let ny = tZz * tRx - tZx * tRz;
          let nz = tZx * tRy - tZy * tRx;
          const len = Math.hypot(nx, ny, nz) || 1;
          nx /= len; ny /= len; nz /= len;

          const ao = 0.56 + 0.44 * smoothstep(0.0, 0.22, r);
          b.addVertex(pC[0], pC[1], pC[2], nx, ny, nz, r, vz, ao);
        }
      }
      for (let iz = 0; iz < NZ; iz++) {
        for (let ix = 0; ix < NX; ix++) {
          const a = iz * cols + ix;
          b.addQuad(a, a + 1, a + cols + 1, a + cols);
        }
      }
      this.meshes.singleTurnSheet.upload(b);
    }

    setSinglePageTurn(turn) {
      this.singlePageTurn = clamp(turn, 0, 1);
      if (this.kinematics) {
        this._updateSingleTurnSheetMesh(this.kinematics);
      }
    }

    setProgress(t) {
      this.progress = clamp(t, 0, 1);
      this.kinematics = this._computeKinematics(this.progress);
      this._updateFrontCoverMesh(this.kinematics);
      this._updateSpineMesh(this.kinematics);
      this._updateRightBlockMesh(this.kinematics);
      this._updateLeftBlockMesh(this.kinematics);
      this._updateTurningSheets(this.kinematics);
      this._updateSingleTurnSheetMesh(this.kinematics);
      this._updateRibbonMesh(this.kinematics);
    }

    setCameraPreset(preset) {
      this.cameraPreset = preset;
    }

    setCameraOverride(cam) {
      this.cameraOverride = cam;
    }

    setBookTransform(tf) {
      this.bookTransform = {
        slideX: tf.slideX || 0,
        slideZ: tf.slideZ || 0,
        rotY: tf.rotY || 0,
      };
    }

    _getCamera() {
      if (this.cameraOverride) {
        return {
          eye: this.cameraOverride.eye,
          target: this.cameraOverride.target,
          fov: this.cameraOverride.fov || 35,
        };
      }

      const k = this.kinematics;
      let camT = smootherstep(0.06, 0.88, k.t);
      if (this.cameraPreset === "closed-hero") camT = 0.0;
      else if (this.cameraPreset === "open-hero") camT = 1.0;

      const drift = Math.sin(k.t * Math.PI) * 0.04;
      // Generous pullback during vertical sweep so tall rising cover/pages never clip the top edge!
      const midPullback = Math.sin(camT * Math.PI);

      const closedEye = [0.84, 2.95, 2.98];
      const closedTarget = [0.02, 0.10, 0.08];

      const openEye = [0.0, 3.88, 2.68];
      const openTarget = [0.0, 0.06, 0.10];

      let ex = lerp(closedEye[0], openEye[0], camT) + drift;
      let ey = lerp(closedEye[1], openEye[1], camT) + midPullback * 0.98;
      let ez = lerp(closedEye[2], openEye[2], camT) + midPullback * 0.96;
      const tx = lerp(closedTarget[0], openTarget[0], camT);
      const ty = lerp(closedTarget[1], openTarget[1], camT) + midPullback * 0.34;
      const tz = lerp(closedTarget[2], openTarget[2], camT);

      if (this.orbitYaw !== 0 || this.orbitPitch !== 0) {
        const rx = ex - tx, ry = ey - ty, rz = ez - tz;
        const r = Math.hypot(rx, ry, rz);
        const yaw = Math.atan2(rx, rz) + this.orbitYaw;
        const pitch = clamp(Math.asin(ry / r) + this.orbitPitch, 0.25, 1.48);
        ex = tx + r * Math.cos(pitch) * Math.sin(yaw);
        ey = ty + r * Math.sin(pitch);
        ez = tz + r * Math.cos(pitch) * Math.cos(yaw);
      }

      return { eye: [ex, ey, ez], target: [tx, ty, tz], fov: 35 };
    }

    _drawList(pass, projView, lightVP, bookModel) {
      const gl = this.gl;
      const k = this.kinematics;
      const isShadow = pass === "shadow";

      const drawMesh = (mesh, opts) => {
        if (!mesh || mesh.indexCount === 0) return;
        const model = opts.world ? Mat4.create() : bookModel;
        if (isShadow) {
          if (opts.castShadow === false) return;
          const mvp = Mat4.multiply(lightVP, model);
          gl.uniformMatrix4fv(this.shadowLoc.uLightMVP, false, mvp);
          if (opts.doubleSided) {
            gl.disable(gl.CULL_FACE);
          } else {
            gl.enable(gl.CULL_FACE);
            gl.cullFace(gl.BACK);
          }
          mesh.draw();
          return;
        }

        const mvp = Mat4.multiply(projView, model);
        gl.uniformMatrix4fv(this.mainLoc.uMVP, false, mvp);
        gl.uniformMatrix4fv(this.mainLoc.uModel, false, model);
        gl.uniform3fv(this.mainLoc.uTint, opts.tint || [1, 1, 1]);
        gl.uniform1f(this.mainLoc.uRoughness, opts.roughness ?? 0.75);
        gl.uniform1f(this.mainLoc.uSpecStrength, opts.spec ?? 0.08);
        gl.uniform1f(this.mainLoc.uSubsurface, opts.sss ?? 0.0);
        gl.uniform1f(this.mainLoc.uClothSheen, opts.sheen ?? 0.0);
        gl.uniform1f(this.mainLoc.uShadowReceive, opts.receiveShadow === false ? 0.0 : 1.0);
        gl.uniform1f(this.mainLoc.uIsDesk, opts.isDesk ? 1.0 : 0.0);
        gl.uniform1f(this.mainLoc.uShadowCatcher, opts.shadowCatcher ? 1.0 : 0.0);

        if (opts.tex) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, opts.tex);
          gl.uniform1i(this.mainLoc.uTex, 0);
          gl.uniform1f(this.mainLoc.uUseTex, 1.0);
        } else {
          gl.uniform1f(this.mainLoc.uUseTex, 0.0);
        }

        if (opts.shadowCatcher) {
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
        } else {
          gl.disable(gl.BLEND);
          gl.depthMask(true);
        }

        if (opts.twoSidedTex) {
          gl.enable(gl.CULL_FACE);
          gl.cullFace(gl.BACK);
          gl.uniform1f(this.mainLoc.uFlipU, 0.0);
          gl.uniform1f(this.mainLoc.uNormalSign, 1.0);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, opts.frontTex);
          gl.uniform1f(this.mainLoc.uUseTex, 1.0);
          mesh.draw();

          gl.cullFace(gl.FRONT);
          gl.uniform1f(this.mainLoc.uFlipU, 1.0);
          gl.uniform1f(this.mainLoc.uNormalSign, -1.0);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, opts.backTex);
          mesh.draw();
        } else {
          if (opts.doubleSided) {
            gl.disable(gl.CULL_FACE);
          } else {
            gl.enable(gl.CULL_FACE);
            gl.cullFace(gl.BACK);
          }
          gl.uniform1f(this.mainLoc.uFlipU, 0.0);
          gl.uniform1f(this.mainLoc.uNormalSign, 1.0);
          mesh.draw();
        }

        if (opts.shadowCatcher) {
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
      };

      const clothEdgeTint = [0.36, 0.13, 0.12];

      // 1. Studio desk (opaque in standalone mode, transparent shadow-catcher in game mode)
      if (this.transparentBg) {
        drawMesh(this.meshes.desk, {
          world: true,
          castShadow: false,
          shadowCatcher: true,
        });
      } else {
        drawMesh(this.meshes.desk, {
          world: true,
          tex: this.textures.desk,
          roughness: 0.88,
          spec: 0.04,
          castShadow: false,
          isDesk: true,
        });
      }

      // 2. Back cover
      drawMesh(this.meshes.backCoverOuter, {
        tex: this.textures.backCover,
        roughness: 0.78,
        spec: 0.09,
        sheen: 0.14,
      });
      drawMesh(this.meshes.backCoverInner, {
        tex: this.textures.endpaper,
        roughness: 0.86,
        spec: 0.04,
      });
      drawMesh(this.meshes.backCoverEdges, {
        tint: clothEdgeTint,
        roughness: 0.82,
        spec: 0.06,
      });

      // 3. Spine & Endbands
      drawMesh(this.meshes.spineOuter, {
        tex: this.textures.spine,
        roughness: 0.74,
        spec: 0.12,
        sheen: 0.18,
      });
      drawMesh(this.meshes.spineInner, {
        tint: [0.24, 0.11, 0.10],
        roughness: 0.92,
        spec: 0.02,
      });
      drawMesh(this.meshes.endbands, {
        tint: [0.85, 0.77, 0.58],
        roughness: 0.85,
        spec: 0.05,
        doubleSided: true,
      });

      // 4. Front cover
      drawMesh(this.meshes.frontCoverOuter, {
        tex: this.textures.frontCover,
        roughness: 0.72,
        spec: 0.14,
        sheen: 0.18,
      });
      drawMesh(this.meshes.frontCoverInner, {
        tex: this.textures.endpaper,
        roughness: 0.86,
        spec: 0.04,
      });
      drawMesh(this.meshes.frontCoverEdges, {
        tint: clothEdgeTint,
        roughness: 0.82,
        spec: 0.06,
      });

      // 5. Right Page Block
      // When flipping forward (singlePageTurn > 0.001) or resting on Spread 2 (singlePageTurn >= 0.999),
      // rightBlockTop shows the next blank page (pageNextRight)!
      const rightSpreadTex =
        k.u >= 0.54
          ? this.singlePageTurn > 0.001
            ? this.textures.pageNextRight
            : this.textures.pageRightMiddle
          : this.textures.pageFanFront;
      drawMesh(this.meshes.rightBlockTop, {
        tex: rightSpreadTex,
        roughness: 0.90,
        spec: 0.03,
        sss: 0.14,
      });
      drawMesh(this.meshes.rightBlockSides, {
        tex: this.textures.pageEdge,
        roughness: 0.92,
        spec: 0.02,
      });

      // 6. Left Page Block
      // Switches to pageNextLeft once singlePageTurn reaches 1.0 (Spread 2)
      const leftSpreadTex =
        k.u >= 0.984
          ? this.singlePageTurn >= 0.999
            ? this.textures.pageNextLeft
            : this.textures.pageLeftMiddle
          : this.textures.pageFanBack;
      drawMesh(this.meshes.leftBlockTop, {
        tex: leftSpreadTex,
        roughness: 0.90,
        spec: 0.03,
        sss: 0.14,
      });
      drawMesh(this.meshes.leftBlockSides, {
        tex: this.textures.pageEdge,
        roughness: 0.92,
        spec: 0.02,
      });

      // 7. Turning flexible sheets (18 leaves during book opening)
      for (let i = 0; i < NUM_TURNING_SHEETS; i++) {
        if (!this.sheetActive[i]) continue;
        const isLastMiddleSheet = i === NUM_TURNING_SHEETS - 1;
        drawMesh(this.meshes.sheets[i], {
          twoSidedTex: true,
          doubleSided: true,
          frontTex: this.textures.pageFanFront,
          backTex: isLastMiddleSheet ? this.textures.pageLeftMiddle : this.textures.pageFanBack,
          roughness: 0.88,
          spec: 0.04,
          sss: 0.28,
        });
      }

      // 7b. Interactive single-page turn sheet (Spread 1 Right -> Spread 2 Left)
      if (this.singlePageTurn > 0.001 && this.singlePageTurn < 0.999) {
        drawMesh(this.meshes.singleTurnSheet, {
          twoSidedTex: true,
          doubleSided: true,
          frontTex: this.textures.pageRightMiddle,
          backTex: this.textures.pageNextLeft,
          roughness: 0.88,
          spec: 0.04,
          sss: 0.28,
        });
      }

      // 8. Deep wine-burgundy satin bookmark ribbon (ляссе)
      drawMesh(this.meshes.ribbon, {
        tint: [0.34, 0.055, 0.07],
        roughness: 0.48,
        spec: 0.18,
        sheen: 0.24,
        doubleSided: true,
      });
    }

    render() {
      const gl = this.gl;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const k = this.kinematics;

      // Key light from upper-right-front (matches the desk lamp on the right of menu-bg.jpg!)
      const lightDir = [0.68, 0.82, 0.44];
      const lLen = Math.hypot(lightDir[0], lightDir[1], lightDir[2]);
      const lNorm = [lightDir[0] / lLen, lightDir[1] / lLen, lightDir[2] / lLen];

      const { slideX, slideZ, rotY } = this.bookTransform;
      const shiftLocal = Mat4.translate(k.bookOffsetX, 0, 0);
      const rotMat = rotY !== 0 ? Mat4.rotateY(rotY) : Mat4.create();
      const slideMat = Mat4.translate(slideX, 0, slideZ);
      const bookModel = Mat4.multiply(slideMat, Mat4.multiply(rotMat, shiftLocal));

      // Keep shadow frustum centered around the sliding book so cast shadows never clip while entering!
      const lightTarget = [slideX, 0.1, slideZ];
      const lightPos = [
        lightTarget[0] + lNorm[0] * 6.5,
        lightTarget[1] + lNorm[1] * 6.5,
        lightTarget[2] + lNorm[2] * 6.5,
      ];
      const lightView = Mat4.lookAt(lightPos, lightTarget, [0, 1, 0]);
      const lightProj = Mat4.ortho(-3.2, 3.2, -2.8, 2.8, 1.0, 14.0);
      const lightVP = Mat4.multiply(lightProj, lightView);

      // ----- PASS 1: Directional Shadow Map -----
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
      gl.viewport(0, 0, this.shadowSize, this.shadowSize);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.4, 2.4);

      gl.useProgram(this.shadowProg);
      this._drawList("shadow", null, lightVP, bookModel);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      // ----- PASS 2: Main Lit Scene -----
      gl.viewport(0, 0, w, h);
      if (this.transparentBg) {
        gl.clearColor(0, 0, 0, 0);
      } else {
        gl.clearColor(0.84, 0.79, 0.70, 1.0);
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);

      const { eye, target, fov } = this._getCamera();
      const view = Mat4.lookAt(eye, target, [0, 1, 0]);
      const proj = Mat4.perspective((fov * Math.PI) / 180, w / h, 0.1, 45.0);
      const projView = Mat4.multiply(proj, view);

      this._lastProjView = projView;
      this._lastBookModel = bookModel;

      gl.useProgram(this.mainProg);
      gl.uniformMatrix4fv(this.mainLoc.uLightVP, false, lightVP);
      gl.uniform3fv(this.mainLoc.uCamPos, eye);
      gl.uniform3fv(this.mainLoc.uLightDir, lNorm);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.uniform1i(this.mainLoc.uShadowMap, 1);

      this._drawList("main", projView, lightVP, bookModel);
    }

    /**
     * Projects a UV rectangle [u0..u1, v0..v1] on the opened left middle page
     * into CSS pixel coordinates relative to the viewport (for exact on-page interactive hotspots).
     */
    getLeftPageRegionRect(u0, v0, u1, v1) {
      if (!this._lastProjView || !this._lastBookModel || !this.kinematics) return null;
      const k = this.kinematics;
      const thickness = BOOK.HT * k.leftAccum;
      if (thickness < 0.002) return null;

      const mvp = Mat4.multiply(this._lastProjView, this._lastBookModel);
      const rect = this.canvas.getBoundingClientRect();
      const phz = BOOK.PH * 0.5;
      const corners = [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ];

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [u, v] of corners) {
        const r = 1.0 - u;
        const [lx, ly] = this._leftTopProfile(r, thickness, k.leftArch, k);
        const lz = lerp(-phz, phz, v);

        const cx = mvp[0] * lx + mvp[4] * ly + mvp[8] * lz + mvp[12];
        const cy = mvp[1] * lx + mvp[5] * ly + mvp[9] * lz + mvp[13];
        const cw = mvp[3] * lx + mvp[7] * ly + mvp[11] * lz + mvp[15];
        if (Math.abs(cw) < 1e-5) continue;

        const sx = (cx / cw * 0.5 + 0.5) * rect.width + rect.left;
        const sy = (0.5 - cy / cw * 0.5) * rect.height + rect.top;
        if (sx < minX) minX = sx;
        if (sy < minY) minY = sy;
        if (sx > maxX) maxX = sx;
        if (sy > maxY) maxY = sy;
      }

      if (!isFinite(minX)) return null;
      return {
        left: minX,
        top: minY,
        width: Math.max(24, maxX - minX),
        height: Math.max(24, maxY - minY),
      };
    }

    /**
     * Projects a UV rectangle [u0..u1, v0..v1] on the opened right middle page
     * into CSS pixel coordinates relative to the viewport.
     */
    getRightPageRegionRect(u0, v0, u1, v1) {
      if (!this._lastProjView || !this._lastBookModel || !this.kinematics) return null;
      const k = this.kinematics;
      const mvp = Mat4.multiply(this._lastProjView, this._lastBookModel);
      const rect = this.canvas.getBoundingClientRect();
      const phz = BOOK.PH * 0.5;
      const corners = [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ];

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [u, v] of corners) {
        const [rx, ry] = this._rightTopProfile(u, BOOK.HT, k.rightArch, k);
        const rz = lerp(-phz, phz, v);

        const cx = mvp[0] * rx + mvp[4] * ry + mvp[8] * rz + mvp[12];
        const cy = mvp[1] * rx + mvp[5] * ry + mvp[9] * rz + mvp[13];
        const cw = mvp[3] * rx + mvp[7] * ry + mvp[11] * rz + mvp[15];
        if (Math.abs(cw) < 1e-5) continue;

        const sx = (cx / cw * 0.5 + 0.5) * rect.width + rect.left;
        const sy = (0.5 - cy / cw * 0.5) * rect.height + rect.top;
        if (sx < minX) minX = sx;
        if (sy < minY) minY = sy;
        if (sx > maxX) maxX = sx;
        if (sy > maxY) maxY = sy;
      }

      if (!isFinite(minX)) return null;
      return {
        left: minX,
        top: minY,
        width: Math.max(24, maxX - minX),
        height: Math.max(24, maxY - minY),
      };
    }
  }

  global.BookEngine = BookEngine;
})(window);
