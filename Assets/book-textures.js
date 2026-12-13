/**
 * Procedural 2D Canvas texture generator for the OinaKitap 3D hardcover book.
 * Performance-optimized: static paper grain/fiber base canvases are cached ONCE
 * so interactive redraws (hover, click, typing, scrolling, skin picker) take <2ms!
 */
(function (global) {
  "use strict";

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  // Reusable caches for <2ms interactive page updates
  const paperBaseCache = new Map();
  const workingCanvasCache = new Map();
  let cachedHatchPattern = null;

  function getWorkingCanvas(key, w = 1024, h = 1536) {
    let c = workingCanvasCache.get(key);
    if (!c) {
      c = createCanvas(w, h);
      workingCanvasCache.set(key, c);
    }
    return c;
  }

  function getPencilHatchPattern(ctx) {
    if (cachedHatchPattern) return cachedHatchPattern;
    const hatchCanvas = createCanvas(24, 24);
    const hctx = hatchCanvas.getContext("2d");
    hctx.fillStyle = "rgba(32, 26, 22, 0.78)";
    hctx.fillRect(0, 0, 24, 24);
    hctx.strokeStyle = "rgba(246, 238, 222, 0.24)";
    hctx.lineWidth = 1.6;
    for (let i = -24; i < 48; i += 6) {
      hctx.beginPath();
      hctx.moveTo(i, 24);
      hctx.lineTo(i + 24, 0);
      hctx.stroke();
    }
    hctx.strokeStyle = "rgba(18, 14, 11, 0.55)";
    hctx.lineWidth = 1.3;
    for (let i = -24; i < 48; i += 5) {
      hctx.beginPath();
      hctx.moveTo(i + 2, 24);
      hctx.lineTo(i + 26, 0);
      hctx.stroke();
    }
    cachedHatchPattern = ctx.createPattern(hatchCanvas, "repeat");
    return cachedHatchPattern;
  }

  function drawLinenCloth(ctx, w, h, baseRGB, seed) {
    const rand = mulberry32(seed);
    const [br, bg, bb] = baseRGB;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, `rgb(${br + 10}, ${bg + 7}, ${bb + 6})`);
    grad.addColorStop(0.5, `rgb(${br}, ${bg}, ${bb})`);
    grad.addColorStop(1, `rgb(${Math.max(0, br - 12)}, ${Math.max(0, bg - 9)}, ${Math.max(0, bb - 8)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      const wy = Math.sin(y * 1.45) * 3.8 + Math.sin(y * 0.37) * 1.6;
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const wx = Math.sin(x * 1.45) * 3.8 + Math.sin(x * 0.41) * 1.6;
        const weave = ((x + y) & 2) ? wx * 0.85 - wy * 0.45 : wy * 0.85 - wx * 0.45;
        const grain = (rand() - 0.5) * 9.5;
        const delta = weave + grain;
        d[idx] = Math.max(0, Math.min(255, d[idx] + delta));
        d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + delta * 0.88));
        d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + delta * 0.82));
      }
    }
    ctx.putImageData(img, 0, 0);

    ctx.save();
    for (let i = 0; i < 650; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const horiz = rand() > 0.5;
      const len = 10 + rand() * 38;
      ctx.strokeStyle = rand() > 0.5 ? "rgba(255,245,230,0.035)" : "rgba(15,5,5,0.045)";
      ctx.lineWidth = 0.8 + rand() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      if (horiz) ctx.lineTo(x + len, y);
      else ctx.lineTo(x, y + len);
      ctx.stroke();
    }
    ctx.restore();

    const edgeVig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.32,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.75
    );
    edgeVig.addColorStop(0, "rgba(0,0,0,0)");
    edgeVig.addColorStop(1, "rgba(18,6,6,0.26)");
    ctx.fillStyle = edgeVig;
    ctx.fillRect(0, 0, w, h);
  }

  function createFrontCoverTexture() {
    const w = 1024;
    const h = 1536;
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");

    drawLinenCloth(ctx, w, h, [112, 43, 41], 101);

    const hingeX = 68;
    const hingeGrad = ctx.createLinearGradient(hingeX - 18, 0, hingeX + 18, 0);
    hingeGrad.addColorStop(0, "rgba(0,0,0,0.0)");
    hingeGrad.addColorStop(0.35, "rgba(15,4,4,0.42)");
    hingeGrad.addColorStop(0.55, "rgba(15,4,4,0.28)");
    hingeGrad.addColorStop(0.75, "rgba(255,220,200,0.09)");
    hingeGrad.addColorStop(1, "rgba(0,0,0,0.0)");
    ctx.fillStyle = hingeGrad;
    ctx.fillRect(hingeX - 18, 0, 36, h);

    const spineShade = ctx.createLinearGradient(0, 0, 56, 0);
    spineShade.addColorStop(0, "rgba(12,4,4,0.34)");
    spineShade.addColorStop(1, "rgba(12,4,4,0.0)");
    ctx.fillStyle = spineShade;
    ctx.fillRect(0, 0, 56, h);

    ctx.strokeStyle = "rgba(255, 224, 200, 0.11)";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    const fx = 148;
    const fy = 118;
    const fw = w - fx - 92;
    const fh = h - fy * 2;

    ctx.save();
    ctx.strokeStyle = "rgba(20, 6, 6, 0.45)";
    ctx.lineWidth = 5;
    ctx.strokeRect(fx, fy, fw, fh);
    ctx.strokeStyle = "rgba(245, 210, 175, 0.14)";
    ctx.lineWidth = 2;
    ctx.strokeRect(fx + 3, fy + 3, fw, fh);

    const pad = 26;
    ctx.strokeStyle = "rgba(218, 185, 118, 0.72)";
    ctx.lineWidth = 2.6;
    ctx.strokeRect(fx + pad, fy + pad, fw - pad * 2, fh - pad * 2);

    const tick = 24;
    const x1 = fx + pad + 14;
    const y1 = fy + pad + 14;
    const x2 = fx + fw - pad - 14;
    const y2 = fy + fh - pad - 14;
    ctx.strokeStyle = "rgba(218, 185, 118, 0.52)";
    ctx.lineWidth = 2;
    const corners = [
      [x1, y1, 1, 1],
      [x2, y1, -1, 1],
      [x1, y2, 1, -1],
      [x2, y2, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * tick);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * tick, cy);
      ctx.stroke();
    }

    const centerX = fx + fw * 0.5;
    const centerY = fy + fh * 0.42;

    ctx.strokeStyle = "rgba(218, 185, 118, 0.58)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(centerX - 140, centerY);
    ctx.lineTo(centerX - 24, centerY);
    ctx.moveTo(centerX + 24, centerY);
    ctx.lineTo(centerX + 140, centerY);
    ctx.stroke();

    ctx.strokeStyle = "rgba(20, 6, 6, 0.42)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY - 22);
    ctx.lineTo(centerX + 22, centerY);
    ctx.lineTo(centerX, centerY + 22);
    ctx.lineTo(centerX - 22, centerY);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = "rgba(225, 194, 130, 0.78)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY - 19);
    ctx.lineTo(centerX + 19, centerY);
    ctx.lineTo(centerX, centerY + 19);
    ctx.lineTo(centerX - 19, centerY);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = "rgba(225, 194, 130, 0.72)";
    ctx.beginPath();
    ctx.moveTo(centerX, centerY - 7);
    ctx.lineTo(centerX + 7, centerY);
    ctx.lineTo(centerX, centerY + 7);
    ctx.lineTo(centerX - 7, centerY);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
    return c;
  }

  function createBackCoverTexture() {
    const w = 1024;
    const h = 1536;
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");

    drawLinenCloth(ctx, w, h, [106, 40, 38], 202);

    const hingeX = w - 68;
    const hingeGrad = ctx.createLinearGradient(hingeX - 18, 0, hingeX + 18, 0);
    hingeGrad.addColorStop(0, "rgba(0,0,0,0)");
    hingeGrad.addColorStop(0.35, "rgba(15,4,4,0.42)");
    hingeGrad.addColorStop(0.65, "rgba(255,220,200,0.08)");
    hingeGrad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = hingeGrad;
    ctx.fillRect(hingeX - 18, 0, 36, h);

    const fx = 92;
    const fy = 118;
    const fw = w - 148 - 92;
    const fh = h - fy * 2;
    ctx.strokeStyle = "rgba(20, 6, 6, 0.36)";
    ctx.lineWidth = 4;
    ctx.strokeRect(fx, fy, fw, fh);
    ctx.strokeStyle = "rgba(245, 210, 175, 0.1)";
    ctx.lineWidth = 2;
    ctx.strokeRect(fx + 3, fy + 3, fw, fh);

    return c;
  }

  function createSpineTexture() {
    const w = 384;
    const h = 1536;
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");

    drawLinenCloth(ctx, w, h, [102, 38, 36], 303);

    const cyl = ctx.createLinearGradient(0, 0, w, 0);
    cyl.addColorStop(0, "rgba(12,3,3,0.28)");
    cyl.addColorStop(0.18, "rgba(0,0,0,0)");
    cyl.addColorStop(0.5, "rgba(255,225,205,0.06)");
    cyl.addColorStop(0.82, "rgba(0,0,0,0)");
    cyl.addColorStop(1, "rgba(12,3,3,0.28)");
    ctx.fillStyle = cyl;
    ctx.fillRect(0, 0, w, h);

    const bands = [210, 470, 1060, 1320];
    for (const by of bands) {
      const bg = ctx.createLinearGradient(0, by - 16, 0, by + 18);
      bg.addColorStop(0, "rgba(15,4,4,0)");
      bg.addColorStop(0.28, "rgba(15,4,4,0.44)");
      bg.addColorStop(0.5, "rgba(255,220,195,0.14)");
      bg.addColorStop(0.75, "rgba(15,4,4,0.34)");
      bg.addColorStop(1, "rgba(15,4,4,0)");
      ctx.fillStyle = bg;
      ctx.fillRect(0, by - 16, w, 34);

      ctx.fillStyle = "rgba(218, 185, 118, 0.65)";
      ctx.fillRect(28, by - 19, w - 56, 3);
      ctx.fillRect(28, by + 18, w - 56, 3);
    }

    return c;
  }

  function createEndpaperTexture() {
    const w = 1024;
    const h = 1536;
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");
    const rand = mulberry32(404);

    drawLinenCloth(ctx, w, h, [104, 39, 37], 405);

    const m = 34;
    const grad = ctx.createLinearGradient(m, m, w - m, h - m);
    grad.addColorStop(0, "#ede4cf");
    grad.addColorStop(0.5, "#e8dec6");
    grad.addColorStop(1, "#e2d6bc");
    ctx.fillStyle = grad;
    ctx.fillRect(m, m, w - m * 2, h - m * 2);

    ctx.strokeStyle = "rgba(130, 112, 84, 0.06)";
    ctx.lineWidth = 1;
    for (let y = m; y < h - m; y += 5) {
      ctx.beginPath();
      ctx.moveTo(m, y);
      ctx.lineTo(w - m, y);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(130, 112, 84, 0.08)";
    for (let x = m + 30; x < w - m; x += 62) {
      ctx.beginPath();
      ctx.moveTo(x, m);
      ctx.lineTo(x, h - m);
      ctx.stroke();
    }

    for (let i = 0; i < 3500; i++) {
      const px = m + rand() * (w - m * 2);
      const py = m + rand() * (h - m * 2);
      ctx.fillStyle = rand() > 0.5 ? "rgba(120,96,65,0.05)" : "rgba(255,252,244,0.08)";
      ctx.fillRect(px, py, 2, 2);
    }

    ctx.strokeStyle = "rgba(45, 22, 16, 0.25)";
    ctx.lineWidth = 3;
    ctx.strokeRect(m, m, w - m * 2, h - m * 2);

    return c;
  }

  function createPageEdgeTexture() {
    const w = 512;
    const h = 512;
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");
    const rand = mulberry32(505);

    ctx.fillStyle = "#efe6d3";
    ctx.fillRect(0, 0, w, h);

    for (let y = 0; y < h; y += 2) {
      const tone = 222 + Math.floor((rand() - 0.5) * 24);
      const r = Math.min(250, tone + 14);
      const g = Math.min(244, tone + 6);
      const b = Math.max(175, tone - 14);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(0, y, w, 1.5);

      if (rand() > 0.25) {
        const a = 0.07 + rand() * 0.14;
        ctx.fillStyle = `rgba(92, 74, 52, ${a.toFixed(3)})`;
        ctx.fillRect(0, y + 1.2, w, 0.8);
      }
    }

    for (let s = 1; s < 10; s++) {
      const sy = Math.floor((s / 10) * h);
      ctx.fillStyle = "rgba(80, 62, 42, 0.16)";
      ctx.fillRect(0, sy, w, 2);
    }

    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(95,76,54,0.12)");
    g.addColorStop(0.15, "rgba(0,0,0,0)");
    g.addColorStop(0.85, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(95,76,54,0.12)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    return c;
  }

  function drawHandDrawnBackArrow(ctx) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const passes = [
      { color: "rgba(58, 46, 36, 0.30)", width: 9.5, ox: 1.5, oy: 1.5 },
      { color: "rgba(44, 35, 28, 0.84)", width: 5.5, ox: 0, oy: 0 },
      { color: "rgba(32, 25, 20, 0.55)", width: 2.6, ox: -0.8, oy: -0.6 },
    ];

    for (const p of passes) {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.width;

      ctx.beginPath();
      ctx.moveTo(212 + p.ox, 134 + p.oy);
      ctx.bezierCurveTo(
        186 + p.ox, 128 + p.oy,
        152 + p.ox, 131 + p.oy,
        118 + p.ox, 136 + p.oy
      );
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(154 + p.ox, 104 + p.oy);
      ctx.quadraticCurveTo(135 + p.ox, 121 + p.oy, 116 + p.ox, 136 + p.oy);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(116 + p.ox, 136 + p.oy);
      ctx.quadraticCurveTo(136 + p.ox, 151 + p.oy, 157 + p.ox, 166 + p.oy);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Builds (and caches!) a blank cream book paper canvas with grain, fibers, vignette,
   * and spine-gutter shading. Subsequent calls return a cached copy in ~0.3ms!
   */
  function getCachedBlankPaperBase(side, seed, drawBackArrow) {
    const cacheKey = `${side}_${seed}_${drawBackArrow ? 1 : 0}`;
    if (paperBaseCache.has(cacheKey)) {
      return paperBaseCache.get(cacheKey);
    }

    const w = 1024;
    const h = 1536;
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");
    const rand = mulberry32(seed || 700);

    const baseGrad = ctx.createLinearGradient(0, 0, w, h);
    baseGrad.addColorStop(0, "#f8f2e4");
    baseGrad.addColorStop(0.55, "#f4ecdc");
    baseGrad.addColorStop(1, "#eee4cf");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rand() - 0.5) * 9.0;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n * 0.95));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * 0.85));
    }
    ctx.putImageData(img, 0, 0);

    ctx.save();
    for (let i = 0; i < 420; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const len = 6 + rand() * 20;
      const ang = rand() * Math.PI * 2;
      ctx.strokeStyle = rand() > 0.5 ? "rgba(155, 132, 98, 0.045)" : "rgba(255, 253, 248, 0.065)";
      ctx.lineWidth = 0.7 + rand() * 0.7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
    ctx.restore();

    const edgeVig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.34, w * 0.5, h * 0.5, h * 0.68);
    edgeVig.addColorStop(0, "rgba(0,0,0,0)");
    edgeVig.addColorStop(1, "rgba(162, 135, 92, 0.12)");
    ctx.fillStyle = edgeVig;
    ctx.fillRect(0, 0, w, h);

    if (drawBackArrow && side === "left") {
      drawHandDrawnBackArrow(ctx);
    }

    const isLeft = side === "left";
    const gutterW = 148;
    const gutterX0 = isLeft ? w - gutterW : 0;
    const gutterX1 = isLeft ? w : gutterW;
    const gutterGrad = ctx.createLinearGradient(gutterX0, 0, gutterX1, 0);
    if (isLeft) {
      gutterGrad.addColorStop(0, "rgba(65, 48, 30, 0)");
      gutterGrad.addColorStop(0.6, "rgba(65, 48, 30, 0.06)");
      gutterGrad.addColorStop(1, "rgba(42, 30, 16, 0.24)");
    } else {
      gutterGrad.addColorStop(0, "rgba(42, 30, 16, 0.24)");
      gutterGrad.addColorStop(0.4, "rgba(65, 48, 30, 0.06)");
      gutterGrad.addColorStop(1, "rgba(65, 48, 30, 0)");
    }
    ctx.fillStyle = gutterGrad;
    ctx.fillRect(gutterX0, 0, gutterW, h);

    paperBaseCache.set(cacheKey, c);
    return c;
  }

  function createBlankPageTexture(opts) {
    const base = getCachedBlankPaperBase(opts.side || "left", opts.seed || 700, Boolean(opts.drawBackArrow));
    const c = createCanvas(base.width, base.height);
    c.getContext("2d").drawImage(base, 0, 0);
    return c;
  }

  function createLinedWrittenPageTexture(opts) {
    const c = createBlankPageTexture({ side: opts.side, seed: opts.seed, drawBackArrow: false });
    const ctx = c.getContext("2d");
    const rand = mulberry32((opts.seed || 800) + 77);
    const w = c.width;
    const h = c.height;
    const isLeft = opts.side === "left";

    const mLeft = isLeft ? 124 : 154;
    const mRight = isLeft ? 154 : 124;
    const textW = w - mLeft - mRight;

    ctx.save();
    ctx.strokeStyle = "rgba(115, 96, 74, 0.14)";
    ctx.lineWidth = 1.4;
    for (let y = 178; y <= h - 150; y += 46) {
      ctx.beginPath();
      ctx.moveTo(mLeft, y);
      ctx.lineTo(mLeft + textW, y);
      ctx.stroke();
    }

    ctx.strokeStyle = "rgba(86, 68, 50, 0.26)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(mLeft, 128);
    ctx.lineTo(mLeft + textW, 128);
    ctx.stroke();

    const paragraphs = opts.paragraphs || [];
    ctx.fillStyle = "rgba(46, 37, 29, 0.72)";
    ctx.font = '400 26px Georgia, "Times New Roman", serif';
    ctx.textBaseline = "alphabetic";

    let lineIdx = 0;
    const maxLines = 25;
    for (let p = 0; p < paragraphs.length && lineIdx < maxLines; p++) {
      const words = paragraphs[p].split(/\s+/);
      let line = "";
      let firstLine = true;
      for (const word of words) {
        const indent = firstLine ? 40 : 0;
        const test = line ? line + " " + word : word;
        if (ctx.measureText(test).width > textW - indent && line) {
          const y = 172 + lineIdx * 46;
          ctx.fillText(line, mLeft + indent, y);
          line = word;
          firstLine = false;
          lineIdx++;
          if (lineIdx >= maxLines) break;
        } else {
          line = test;
        }
      }
      if (line && lineIdx < maxLines) {
        const indent = firstLine ? 40 : 0;
        const y = 172 + lineIdx * 46;
        ctx.fillText(line, mLeft + indent, y);
        lineIdx += 2;
      }
    }

    ctx.strokeStyle = "rgba(88, 66, 48, 0.24)";
    ctx.lineWidth = 2.0;
    ctx.lineCap = "round";
    const markY = 172 + Math.floor(4 + rand() * 8) * 46;
    ctx.beginPath();
    ctx.moveTo(mLeft - 24, markY - 18);
    ctx.quadraticCurveTo(mLeft - 30, markY + 8, mLeft - 22, markY + 34);
    ctx.stroke();

    if (opts.pageNum) {
      ctx.fillStyle = "rgba(56, 45, 35, 0.62)";
      ctx.font = '400 22px Georgia, "Times New Roman", serif';
      ctx.textAlign = "center";
      ctx.fillText(String(opts.pageNum), mLeft + textW * 0.5, h - 86);
    }

    ctx.restore();
    return c;
  }

  // =========================================================================
  // Shared Hand-Drawn Pencil / Sketch Primitives (used on Spread 1 & Spread 2)
  // =========================================================================
  function drawPencilShadedText(ctx, text, x, y, fontSize, align = "left", seed = 123) {
    const rand = mulberry32(seed);
    ctx.save();
    ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";

    const tw = ctx.measureText(text).width;
    const x0 = align === "center" ? x - tw * 0.5 : align === "right" ? x - tw : x;
    const hatchPat = getPencilHatchPattern(ctx);

    ctx.fillStyle = "rgba(42, 34, 28, 0.14)";
    ctx.fillText(text, x + 2.2, y + 2.2);

    ctx.fillStyle = hatchPat;
    ctx.fillText(text, x, y);

    ctx.strokeStyle = "rgba(26, 20, 16, 0.85)";
    ctx.lineWidth = 1.8;
    ctx.strokeText(text, x - 0.5, y - 0.4);
    ctx.strokeStyle = "rgba(48, 38, 30, 0.42)";
    ctx.lineWidth = 1.2;
    ctx.strokeText(text, x + 0.9, y + 0.7);

    ctx.strokeStyle = "rgba(42, 34, 28, 0.26)";
    ctx.lineWidth = 1.4;
    ctx.lineCap = "round";
    for (let sx = x0 - 4; sx < x0 + tw + 4; sx += 9) {
      const jy = (rand() - 0.5) * 4;
      ctx.beginPath();
      ctx.moveTo(sx, y + fontSize * 0.48 + jy);
      ctx.lineTo(sx + 7, y + fontSize * 0.36 + jy);
      ctx.stroke();
    }

    ctx.strokeStyle = "rgba(38, 30, 24, 0.52)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x0 - 4, y + fontSize * 0.58);
    ctx.quadraticCurveTo(x0 + tw * 0.5, y + fontSize * 0.52, x0 + tw + 6, y + fontSize * 0.60);
    ctx.stroke();

    ctx.restore();
  }

  function drawHatchFill(ctx, x, y, w, h, radius, alphaBg, alphaLine, step) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.clip();
    ctx.fillStyle = `rgba(42, 34, 26, ${alphaBg})`;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = `rgba(40, 32, 24, ${alphaLine})`;
    ctx.lineWidth = 1.5;
    for (let i = -h; i < w + h; i += step) {
      ctx.beginPath();
      ctx.moveTo(x + i, y + h + 4);
      ctx.lineTo(x + i + h * 0.72, y - 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPencilFigure(ctx, shape, color, cx, cy, r) {
    ctx.save();
    ctx.fillStyle = color || "#4a4038";
    ctx.strokeStyle = "rgba(28, 22, 16, 0.85)";
    ctx.lineWidth = Math.max(2.6, r * 0.14);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    ctx.beginPath();
    if (shape === "square") {
      ctx.roundRect(cx - r * 0.88, cy - r * 0.88, r * 1.76, r * 1.76, r * 0.2);
    } else if (shape === "triangle") {
      ctx.moveTo(cx, cy - r * 1.02);
      ctx.lineTo(cx + r * 0.98, cy + r * 0.82);
      ctx.lineTo(cx - r * 0.98, cy + r * 0.82);
      ctx.closePath();
    } else if (shape === "diamond") {
      ctx.moveTo(cx, cy - r * 1.08);
      ctx.lineTo(cx + r * 1.02, cy);
      ctx.lineTo(cx, cy + r * 1.08);
      ctx.lineTo(cx - r * 1.02, cy);
      ctx.closePath();
    } else if (shape === "star") {
      for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? r * 1.08 : r * 0.48;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else if (shape === "hexagon") {
      for (let i = 0; i < 6; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 3;
        const px = cx + Math.cos(ang) * r * 1.02;
        const py = cy + Math.sin(ang) * r * 1.02;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else {
      ctx.arc(cx, cy, r * 0.94, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();

    // Subtle hand-sketched inner paper highlight
    ctx.strokeStyle = "rgba(255, 250, 238, 0.25)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  function drawHangerIcon(ctx, cx, cy, size) {
    const s = size / 36;
    ctx.save();
    ctx.translate(cx - 18 * s, cy - 18 * s);
    ctx.scale(s, s);
    ctx.strokeStyle = "rgba(32, 25, 20, 0.90)";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Hook
    ctx.beginPath();
    ctx.arc(21.5, 10.6, 3.2, Math.PI, Math.PI * 0.22, false);
    ctx.lineTo(18, 15.6);
    ctx.lineTo(18, 17.5);
    ctx.stroke();

    // Shoulders triangle
    ctx.beginPath();
    ctx.moveTo(18, 17.5);
    ctx.lineTo(6.2, 25.2);
    ctx.quadraticCurveTo(4.6, 26.2, 6.6, 27.4);
    ctx.lineTo(29.4, 27.4);
    ctx.quadraticCurveTo(31.4, 26.2, 29.8, 25.2);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function drawPencilOptionRow(ctx, opts) {
    const { label, x, y, w, h, selected, hovered } = opts;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (selected || hovered) {
      drawHatchFill(ctx, x, y, w, h, 18, selected ? 0.105 : 0.055, selected ? 0.14 : 0.075, selected ? 14 : 20);
    }

    if (selected) {
      ctx.strokeStyle = "rgba(32, 25, 20, 0.78)";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 16);
      ctx.stroke();

      ctx.strokeStyle = "rgba(32, 25, 20, 0.32)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(x + 6, y + 5, w - 10, h - 8, 15);
      ctx.stroke();
    } else if (hovered) {
      ctx.strokeStyle = "rgba(45, 36, 28, 0.36)";
      ctx.lineWidth = 2.0;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 16);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const cx = x + 46;
    const cy = y + h * 0.5;
    const r = 18;
    ctx.strokeStyle = selected ? "rgba(28, 22, 18, 0.90)" : "rgba(44, 35, 28, 0.65)";
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.94, -0.08, 0, Math.PI * 2);
    ctx.stroke();

    if (selected) {
      ctx.strokeStyle = "rgba(30, 23, 18, 0.85)";
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy + 1);
      ctx.lineTo(cx - 2, cy + 10);
      ctx.lineTo(cx + 15, cy - 11);
      ctx.stroke();
    }

    ctx.font = `${selected ? "700" : "600"} 46px Georgia, "Times New Roman", serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = selected ? "rgba(22, 17, 13, 0.94)" : "rgba(38, 30, 24, 0.84)";
    ctx.fillText(label, x + 88, cy + 1);

    const tw = ctx.measureText(label).width;
    ctx.strokeStyle = selected ? "rgba(28, 22, 18, 0.65)" : "rgba(45, 36, 28, 0.24)";
    ctx.lineWidth = selected ? 2.6 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 86, cy + 29);
    ctx.quadraticCurveTo(x + 86 + tw * 0.5, cy + 25, x + 90 + tw, cy + 30);
    ctx.stroke();

    ctx.restore();
  }

  function drawPencilSubOptionRow(ctx, opts) {
    const { label, x, y, w, h, selected, hovered } = opts;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (selected || hovered) {
      drawHatchFill(ctx, x, y, w, h, 14, selected ? 0.11 : 0.055, selected ? 0.14 : 0.075, selected ? 13 : 19);
    }

    if (selected) {
      ctx.strokeStyle = "rgba(32, 25, 20, 0.80)";
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 13);
      ctx.stroke();
    } else if (hovered) {
      ctx.strokeStyle = "rgba(45, 36, 28, 0.38)";
      ctx.lineWidth = 1.8;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 13);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const cx = x + 36;
    const cy = y + h * 0.5;
    ctx.strokeStyle = selected ? "rgba(26, 20, 16, 0.92)" : "rgba(44, 35, 28, 0.62)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.stroke();
    if (selected) {
      ctx.fillStyle = "rgba(30, 23, 18, 0.86)";
      ctx.beginPath();
      ctx.arc(cx, cy, 6.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.font = `${selected ? "700" : "600"} 37px Georgia, "Times New Roman", serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = selected ? "rgba(22, 17, 13, 0.95)" : "rgba(40, 32, 25, 0.84)";
    ctx.fillText(label, x + 68, cy + 1);
    ctx.restore();
  }

  function drawJoinCodeBoxes(ctx, state) {
    const code = (state.joinCode || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
    const x0 = 192;
    const yLabel = 875;
    const boxY = 918;
    const boxW = 104;
    const boxH = 114;
    const gap = 28;

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    ctx.font = '600 32px Georgia, "Times New Roman", serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(40, 32, 25, 0.82)";
    ctx.fillText(tr("setup.roomCode", "Код комнаты (4 англ. буквы):"), x0, yLabel);

    for (let i = 0; i < 4; i++) {
      const bx = x0 + i * (boxW + gap);
      const ch = code[i] || "";
      const isActiveSlot = Boolean(state.joinCodeFocused) && i === Math.min(code.length, 3);

      ctx.fillStyle = ch
        ? "rgba(42, 34, 24, 0.075)"
        : isActiveSlot
        ? "rgba(42, 34, 24, 0.055)"
        : "rgba(42, 34, 24, 0.025)";
      ctx.beginPath();
      ctx.roundRect(bx, boxY, boxW, boxH, 12);
      ctx.fill();

      ctx.strokeStyle = isActiveSlot
        ? "rgba(26, 20, 15, 0.90)"
        : ch
        ? "rgba(32, 25, 20, 0.78)"
        : "rgba(56, 45, 35, 0.48)";
      ctx.lineWidth = isActiveSlot ? 3.4 : 2.5;
      ctx.beginPath();
      ctx.roundRect(bx + 1, boxY + 1, boxW - 2, boxH - 2, 12);
      ctx.stroke();

      ctx.strokeStyle = "rgba(56, 45, 35, 0.30)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(bx + 18, boxY + boxH - 20);
      ctx.lineTo(bx + boxW - 18, boxY + boxH - 20);
      ctx.stroke();

      if (ch) {
        ctx.font = '700 62px Georgia, "Times New Roman", serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(24, 18, 14, 0.94)";
        ctx.fillText(ch, bx + boxW * 0.5, boxY + boxH * 0.48);
      }
    }

    if (state.joinError) {
      ctx.font = '600 28px Georgia, "Times New Roman", serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = "rgba(158, 36, 32, 0.92)";
      ctx.fillText(state.joinError, x0, boxY + boxH + 26);
    } else if (state.joining) {
      ctx.font = 'italic 28px Georgia, "Times New Roman", serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = "rgba(56, 45, 35, 0.72)";
      ctx.fillText(tr("setup.searchingRoom", "Поиск комнаты..."), x0, boxY + boxH + 26);
    }

    ctx.restore();
  }

  // =========================================================================
  // SPREAD 1: Mode & Book Selection (cached paper blit -> <2ms redraw!)
  // =========================================================================
  function tr(key, fallback, vars = null) {
    try {
      if (global.OinaKitapI18n && typeof global.OinaKitapI18n.t === "function") {
        const res = global.OinaKitapI18n.t(key, vars);
        if (res && res !== key) return res;
      }
    } catch {
      // ignore
    }
    if (vars && typeof vars === "object") {
      let out = fallback;
      for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
      return out;
    }
    return fallback;
  }

  function isUiEn() {
    return Boolean(global.OinaKitapI18n && global.OinaKitapI18n.getLang && global.OinaKitapI18n.getLang() === "en");
  }

  function createSetupLeftPageTexture(state = {}) {
    const base = getCachedBlankPaperBase("left", 711, true);
    const c = getWorkingCanvas("setupLeft");
    const ctx = c.getContext("2d");
    ctx.drawImage(base, 0, 0);

    drawPencilShadedText(ctx, tr("setup.modeTitle", "Режим игры"), 252, 134, 52, "left", 411);

    const isBots = state.selectedMode === "solo";
    const isMp = state.selectedMode === "multiplayer";
    const isJoin = isMp && state.mpAction === "join";
    const isRedacted = (state.gameMode || "classic") === "redacted";

    // Match Mode quick switcher directly on Spread 1: [📖 Классика] [🖍 Замазано]
    ctx.save();
    if (isJoin) ctx.globalAlpha = 0.42;
    const matchPills = [
      { id: "classic", label: `📖 ${tr("lobby.modeClassic", "Классика")}`, x: 132, w: 336, sel: !isRedacted, accent: false },
      { id: "redacted", label: `🖍 ${tr("lobby.modeRedacted", "Замазано")}`, x: 486, w: 336, sel: isRedacted, accent: true },
    ];
    for (const pill of matchPills) {
      const hov = !isJoin && state.hovered === `match-${pill.id}`;
      if (pill.sel || hov) {
        drawHatchFill(ctx, pill.x, 182, pill.w, 54, 13, pill.sel ? 0.13 : 0.06, pill.sel ? 0.17 : 0.09, pill.sel ? 13 : 18);
      } else {
        ctx.fillStyle = "rgba(42, 34, 24, 0.04)";
        ctx.beginPath();
        ctx.roundRect(pill.x, 182, pill.w, 54, 13);
        ctx.fill();
      }
      ctx.strokeStyle = pill.sel
        ? pill.accent
          ? "rgba(26, 92, 54, 0.96)"
          : "rgba(24, 18, 14, 0.92)"
        : hov
        ? "rgba(44, 34, 26, 0.72)"
        : "rgba(56, 45, 35, 0.40)";
      ctx.lineWidth = pill.sel ? 3.2 : 2.0;
      ctx.beginPath();
      ctx.roundRect(pill.x + 1, 183, pill.w - 2, 52, 13);
      ctx.stroke();

      ctx.font = `${pill.sel ? "700" : "600"} 27px Georgia, "Times New Roman", serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = pill.sel && pill.accent ? "#1a5c36" : "rgba(24, 18, 14, 0.94)";
      ctx.fillText(pill.label, pill.x + pill.w * 0.5, 210);
    }

    ctx.font = 'italic 21px Georgia, "Times New Roman", serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(74, 60, 46, 0.78)";
    ctx.fillText(
      isRedacted
        ? tr("lobby.modeRedactedHint", "Jackbox-шоу: угадай замазанное слово и голосуй!")
        : tr("lobby.modeClassicHint", "Чтение факта + тест A/B/C/D + списывание"),
      138,
      258
    );
    ctx.restore();

    drawPencilOptionRow(ctx, {
      label: tr("setup.bots", "Игра с ботами"),
      x: 132,
      y: 286,
      w: 690,
      h: 108,
      selected: isBots,
      hovered: state.hovered === "mode-solo",
    });

    if (isBots) {
      const botCount = Math.max(0, Math.min(15, Number(state.botCount ?? 3)));
      const botDiff = state.botDifficulty || "medium";

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Branch connector under "Игра с ботами"
      ctx.strokeStyle = "rgba(52, 42, 34, 0.36)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(166, 402);
      ctx.lineTo(166, 610);
      ctx.moveTo(166, 464);
      ctx.lineTo(188, 464);
      ctx.moveTo(166, 608);
      ctx.lineTo(188, 608);
      ctx.stroke();

      // Bot count stepper box
      const rx = 192, ry = 420, rw = 626, rh = 88;
      ctx.fillStyle = "rgba(42, 34, 24, 0.04)";
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, 14);
      ctx.fill();
      ctx.strokeStyle = "rgba(56, 45, 35, 0.36)";
      ctx.lineWidth = 2.0;
      ctx.stroke();

      ctx.font = '600 32px Georgia, "Times New Roman", serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(28, 22, 17, 0.92)";
      ctx.fillText(tr("setup.botCount", "Количество ботов"), rx + 22, ry + rh * 0.52);

      // [-] button
      const drawMiniStep = (bx, by, bw, bh, lbl, hov, dis) => {
        ctx.save();
        if (dis) ctx.globalAlpha = 0.32;
        if (hov && !dis) drawHatchFill(ctx, bx, by, bw, bh, 11, 0.12, 0.16, 12);
        else {
          ctx.fillStyle = "rgba(42, 34, 24, 0.07)";
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 11);
          ctx.fill();
        }
        ctx.strokeStyle = hov && !dis ? "rgba(24, 18, 14, 0.92)" : "rgba(46, 36, 28, 0.58)";
        ctx.lineWidth = hov && !dis ? 2.6 : 2.0;
        ctx.beginPath();
        ctx.roundRect(bx + 1, by + 1, bw - 2, bh - 2, 11);
        ctx.stroke();
        ctx.font = '700 34px Georgia, "Times New Roman", serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(24, 18, 14, 0.94)";
        ctx.fillText(lbl, bx + bw * 0.5, by + bh * 0.52);
        ctx.restore();
      };

      drawMiniStep(602, ry + 15, 56, 58, "−", state.hovered === "bot-dec", botCount <= 0);
      ctx.font = '700 36px Georgia, "Times New Roman", serif';
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(24, 18, 14, 0.96)";
      ctx.fillText(String(botCount), 696, ry + rh * 0.52);
      drawMiniStep(734, ry + 15, 56, 58, "+", state.hovered === "bot-inc", botCount >= 15);

      // Difficulty label & 3 selectable pills
      ctx.font = '600 28px Georgia, "Times New Roman", serif';
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(56, 45, 35, 0.80)";
      ctx.fillText(tr("setup.botDiff", "Сложность ботов:"), 192, 540);

      const diffs = [
        { id: "easy", label: tr("setup.diffEasy", "Лёгкая"), x: 192, w: 198 },
        { id: "medium", label: tr("setup.diffMedium", "Средняя"), x: 406, w: 198 },
        { id: "hard", label: tr("setup.diffHard", "Сложная"), x: 620, w: 198 },
      ];
      for (const df of diffs) {
        const sel = botDiff === df.id;
        const hov = state.hovered === `bot-diff-${df.id}`;
        if (sel || hov) {
          drawHatchFill(ctx, df.x, 568, df.w, 80, 14, sel ? 0.12 : 0.06, sel ? 0.16 : 0.09, sel ? 13 : 18);
        }
        ctx.strokeStyle = sel ? "rgba(26, 20, 15, 0.90)" : hov ? "rgba(44, 34, 26, 0.62)" : "rgba(56, 45, 35, 0.36)";
        ctx.lineWidth = sel ? 3.2 : 2.0;
        ctx.beginPath();
        ctx.roundRect(df.x + 1, 569, df.w - 2, 78, 14);
        ctx.stroke();

        ctx.font = `${sel ? "700" : "600"} 29px Georgia, "Times New Roman", serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = sel ? "rgba(20, 15, 11, 0.96)" : "rgba(42, 34, 26, 0.84)";
        ctx.fillText(df.label, df.x + df.w * 0.5, 609);
      }

      // Short hint describing current bot difficulty
      const diffHints = {
        easy: tr("setup.diffHintEasy", "Медленно отвечают, редко списывают и слабо палят"),
        medium: tr("setup.diffHintMedium", "Средняя скорость, списывают и следят за классом"),
        hard: tr("setup.diffHintHard", "Быстрые и точные, байтят и сразу ловят на списывании!"),
      };
      ctx.font = 'italic 23px Georgia, "Times New Roman", serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = "rgba(68, 56, 44, 0.78)";
      ctx.fillText(diffHints[botDiff] || diffHints.medium, 192, 666);
      ctx.restore();
    }

    const mpY = isBots ? 748 : 432;
    drawPencilOptionRow(ctx, {
      label: tr("setup.multiplayer", "Мультиплеер"),
      x: 132,
      y: mpY,
      w: 690,
      h: 108,
      selected: isMp,
      hovered: state.hovered === "mode-multiplayer",
    });

    if (isMp) {
      ctx.save();
      ctx.strokeStyle = "rgba(52, 42, 34, 0.36)";
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(166, 548);
      ctx.lineTo(166, 758);
      ctx.moveTo(166, 626);
      ctx.lineTo(188, 626);
      ctx.moveTo(166, 758);
      ctx.lineTo(188, 758);
      ctx.stroke();
      ctx.restore();

      drawPencilSubOptionRow(ctx, {
        label: tr("setup.createRoom", "Создать комнату"),
        x: 192,
        y: 576,
        w: 626,
        h: 96,
        selected: state.mpAction === "create",
        hovered: state.hovered === "mp-create",
      });

      drawPencilSubOptionRow(ctx, {
        label: tr("setup.joinRoom", "Зайти в комнату"),
        x: 192,
        y: 706,
        w: 626,
        h: 96,
        selected: state.mpAction === "join",
        hovered: state.hovered === "mp-join",
      });

      if (state.mpAction === "join") {
        drawJoinCodeBoxes(ctx, state);
      }
    }

    return c;
  }

  function drawCoverThumbnail(ctx, coverImg, bx, by, bw, bh, disabled = false) {
    ctx.save();
    ctx.shadowColor = disabled ? "rgba(45, 45, 45, 0.12)" : "rgba(25, 18, 12, 0.24)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetX = 3;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = disabled ? "#8e8c87" : "#16242f";
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 8);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 8);
    ctx.clip();
    if (disabled) {
      ctx.filter = "grayscale(100%) brightness(1.08) contrast(0.75)";
      ctx.globalAlpha = 0.48;
    }
    const iw = coverImg ? (coverImg.naturalWidth || coverImg.width || 0) : 0;
    const ih = coverImg ? (coverImg.naturalHeight || coverImg.height || 0) : 0;
    if (coverImg && iw > 0 && ih > 0 && (coverImg.complete === undefined || coverImg.complete)) {
      const scale = Math.max(bw / iw, bh / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(coverImg, bx + (bw - dw) * 0.5, by + (bh - dh) * 0.5, dw, dh);
    } else {
      ctx.fillStyle = "#142636";
      ctx.fillRect(bx, by, bw, bh);
    }
    ctx.filter = "none";
    ctx.globalAlpha = 1.0;
    if (disabled) {
      ctx.fillStyle = "rgba(186, 180, 168, 0.42)";
      ctx.fillRect(bx, by, bw, bh);
    } else {
      ctx.fillStyle = "rgba(246, 236, 214, 0.04)";
      ctx.fillRect(bx, by, bw, bh);
    }
    ctx.restore();
  }

  function drawEmptyCommunityBookDoodle(ctx, cx, cy) {
    ctx.save();
    ctx.strokeStyle = "rgba(56, 44, 34, 0.44)";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // Left open page
    ctx.beginPath();
    ctx.moveTo(cx, cy + 28);
    ctx.quadraticCurveTo(cx - 38, cy + 16, cx - 78, cy + 26);
    ctx.lineTo(cx - 72, cy - 30);
    ctx.quadraticCurveTo(cx - 34, cy - 40, cx, cy - 26);
    ctx.closePath();
    ctx.stroke();
    // Right open page
    ctx.beginPath();
    ctx.moveTo(cx, cy + 28);
    ctx.quadraticCurveTo(cx + 38, cy + 16, cx + 78, cy + 26);
    ctx.lineTo(cx + 72, cy - 30);
    ctx.quadraticCurveTo(cx + 34, cy - 40, cx, cy - 26);
    ctx.closePath();
    ctx.stroke();
    // Little sparkles/lines
    ctx.strokeStyle = "rgba(56, 44, 34, 0.28)";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(cx - 56, cy - 12);
    ctx.lineTo(cx - 18, cy - 15);
    ctx.moveTo(cx - 54, cy + 2);
    ctx.lineTo(cx - 22, cy - 1);
    ctx.moveTo(cx + 18, cy - 15);
    ctx.lineTo(cx + 56, cy - 12);
    ctx.moveTo(cx + 22, cy - 1);
    ctx.lineTo(cx + 54, cy + 2);
    ctx.stroke();
    ctx.restore();
  }

  function createSetupRightPageTexture(state = {}) {
    const base = getCachedBlankPaperBase("right", 712, false);
    const c = getWorkingCanvas("setupRight");
    const ctx = c.getContext("2d");
    ctx.drawImage(base, 0, 0);
    const w = c.width;

    const booksDisabled = state.selectedMode === "multiplayer" && state.mpAction === "join";
    const canContinue = Boolean(state.canContinue);
    const covers = state.bookCovers || {};
    const chemCover = covers.chemistry || state.bookCoverImage || null;
    const physCover = covers.physics || null;

    ctx.save();
    if (booksDisabled) ctx.globalAlpha = 0.38;
    drawPencilShadedText(ctx, tr("setup.bookTitle", "Выбор книги"), w * 0.5 + 14, 128, 50, "center", 422);
    ctx.restore();

    // Two built-in books side-by-side
    const cards = [
      { id: "chemistry", title: tr("setup.bookChem", "Химия"), sub: tr("setup.factsN", "{n} фактов", { n: 25 }), x: 178, y: 214, w: 304, h: 404, img: chemCover },
      { id: "physics", title: tr("setup.bookPhys", "Физика и Космос"), sub: tr("setup.factsN", "{n} фактов", { n: 10 }), x: 546, y: 214, w: 304, h: 404, img: physCover },
    ];

    for (const card of cards) {
      const isSelected = !booksDisabled && state.selectedBook === card.id;
      const isHovered = !booksDisabled && state.hovered === `book-${card.id}`;

      ctx.save();
      if (isSelected || isHovered) {
        const pad = 16;
        drawHatchFill(
          ctx,
          card.x - pad,
          card.y - pad,
          card.w + pad * 2,
          card.h + pad * 2,
          14,
          isSelected ? 0.11 : 0.055,
          isSelected ? 0.16 : 0.08,
          isSelected ? 14 : 20
        );
        ctx.strokeStyle = isSelected ? "rgba(28, 22, 17, 0.88)" : "rgba(42, 34, 26, 0.44)";
        ctx.lineWidth = isSelected ? 3.8 : 2.2;
        ctx.beginPath();
        ctx.roundRect(card.x - pad + 2, card.y - pad + 2, card.w + pad * 2 - 4, card.h + pad * 2 - 4, 14);
        ctx.stroke();
      }

      drawCoverThumbnail(ctx, card.img, card.x, card.y, card.w, card.h, booksDisabled);

      if (isSelected) {
        const mx = card.x + card.w - 8;
        const my = card.y + 8;
        ctx.fillStyle = "#f4ecdc";
        ctx.strokeStyle = "rgba(28, 22, 17, 0.90)";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(mx, my, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = "rgba(24, 18, 14, 0.95)";
        ctx.lineWidth = 4.4;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(mx - 10, my + 1);
        ctx.lineTo(mx - 2, my + 9);
        ctx.lineTo(mx + 12, my - 9);
        ctx.stroke();
      }

      ctx.fillStyle = booksDisabled ? "rgba(92, 86, 78, 0.62)" : "rgba(30, 23, 18, 0.92)";
      ctx.font = `${isSelected ? "700" : "600"} 28px Georgia, "Times New Roman", serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(card.title, card.x + card.w * 0.5, card.y + card.h + 18);

      ctx.fillStyle = booksDisabled ? "rgba(92, 86, 78, 0.46)" : "rgba(74, 60, 46, 0.72)";
      ctx.font = 'italic 22px Georgia, "Times New Roman", serif';
      ctx.fillText(card.sub, card.x + card.w * 0.5, card.y + card.h + 52);
      ctx.restore();
    }

    if (booksDisabled) {
      ctx.save();
      ctx.font = 'italic 28px Georgia, "Times New Roman", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "rgba(92, 86, 78, 0.76)";
      ctx.fillText(tr("setup.hostPicksBook", "Книгу выбирает создатель комнаты"), w * 0.5 + 14, 718);
      ctx.restore();
    } else {
      // Subtle RMB hint right below the built-in books
      ctx.save();
      ctx.font = 'italic 21px Georgia, "Times New Roman", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(86, 72, 56, 0.68)";
      ctx.fillText(tr("setup.rightClickHint", "ПКМ (или долгое нажатие) по книге — сведения, факты и вопросы"), w * 0.5 + 14, 710);
      ctx.restore();

      // Collapsible section: «Учебники сообщества»
      const commX = 160;
      const commY = 736;
      const commW = 720;
      const commH = 78;
      const expanded = Boolean(state.communityExpanded);
      const commHover = state.hovered === "community-toggle";
      const commBooks = Array.isArray(state.communityBooks) ? state.communityBooks : [];
      const commOffset = Math.max(0, Math.min(state.communityScrollOffset || 0, Math.max(0, commBooks.length - 3)));

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (commHover || expanded) {
        drawHatchFill(ctx, commX, commY, commW, commH, 14, expanded ? 0.08 : 0.055, expanded ? 0.11 : 0.08, 16);
      }
      ctx.strokeStyle = commHover || expanded ? "rgba(30, 23, 18, 0.82)" : "rgba(48, 38, 28, 0.52)";
      ctx.lineWidth = commHover || expanded ? 2.8 : 2.2;
      ctx.beginPath();
      ctx.roundRect(commX + 1, commY + 1, commW - 2, commH - 2, 14);
      ctx.stroke();

      ctx.font = '700 32px Georgia, "Times New Roman", serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(26, 20, 15, 0.92)";
      ctx.fillText(`${expanded ? "▾" : "▸"}  ${tr("setup.communityBooks", "Учебники сообщества")}`, commX + 26, commY + commH * 0.52);

      ctx.font = 'italic 24px Georgia, "Times New Roman", serif';
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(74, 60, 46, 0.74)";
      ctx.fillText(tr("setup.booksN", "{n} книг", { n: commBooks.length }), commX + commW - 26, commY + commH * 0.52);

      if (expanded) {
        const panelY = 828;
        const panelH = 444;
        ctx.fillStyle = "rgba(42, 34, 24, 0.03)";
        ctx.beginPath();
        ctx.roundRect(commX, panelY, commW, panelH, 14);
        ctx.fill();

        ctx.strokeStyle = "rgba(56, 45, 35, 0.36)";
        ctx.lineWidth = 2.0;
        ctx.setLineDash([10, 7]);
        ctx.beginPath();
        ctx.roundRect(commX + 2, panelY + 2, commW - 4, panelH - 4, 14);
        ctx.stroke();
        ctx.setLineDash([]);

        if (commBooks.length === 0) {
          drawEmptyCommunityBookDoodle(ctx, commX + commW * 0.5, panelY + 114);

          ctx.font = '700 30px Georgia, "Times New Roman", serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "rgba(38, 30, 22, 0.86)";
          ctx.fillText(tr("setup.noCommBooks", "Пока нет учебников сообщества"), commX + commW * 0.5, panelY + 206);

          ctx.font = 'italic 24px Georgia, "Times New Roman", serif';
          ctx.fillStyle = "rgba(74, 60, 46, 0.74)";
          ctx.fillText(tr("setup.noCommSub1", "Создайте свой учебник с фактами и тестами —"), commX + commW * 0.5, panelY + 250);
          ctx.fillText(tr("setup.noCommSub2", "и он сразу появится здесь для всех игроков!"), commX + commW * 0.5, panelY + 282);
        } else {
          const rowX = commX + 18;
          const rowW = commW - 36;
          const rowStartY = panelY + 18;
          const rowH = 90;
          const rowGap = 12;
          const commCovers = state.communityCovers || {};

          for (let slot = 0; slot < 3; slot++) {
            const idx = commOffset + slot;
            if (idx >= commBooks.length) break;
            const bk = commBooks[idx];
            const ry = rowStartY + slot * (rowH + rowGap);
            const isSel = state.selectedBook === bk.id;
            const isHov = state.hovered === `comm-book-${slot}`;

            if (isSel || isHov) {
              drawHatchFill(ctx, rowX, ry, rowW, rowH, 12, isSel ? 0.11 : 0.06, isSel ? 0.15 : 0.08, 15);
            }
            ctx.strokeStyle = isSel ? "rgba(26, 20, 15, 0.90)" : isHov ? "rgba(44, 34, 26, 0.68)" : "rgba(56, 45, 35, 0.34)";
            ctx.lineWidth = isSel ? 3.0 : 2.0;
            ctx.beginPath();
            ctx.roundRect(rowX + 1, ry + 1, rowW - 2, rowH - 2, 12);
            ctx.stroke();

            const thumb = commCovers instanceof Map ? commCovers.get(bk.id) : commCovers[bk.id];
            drawCoverThumbnail(ctx, thumb || null, rowX + 12, ry + 9, 54, 72, false);

            ctx.save();
            ctx.beginPath();
            ctx.rect(rowX + 80, ry, rowW - 134, rowH);
            ctx.clip();
            ctx.font = `${isSel ? "700" : "600"} 26px Georgia, "Times New Roman", serif`;
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "rgba(26, 20, 15, 0.94)";
            ctx.fillText(bk.title, rowX + 82, ry + 32);

            ctx.font = 'italic 20px Georgia, "Times New Roman", serif';
            ctx.fillStyle = "rgba(74, 60, 46, 0.78)";
            ctx.fillText(
              tr("setup.authorPrefix", "Автор: {author} · {n} фактов", {
                author: bk.author || tr("lobby.playerDefault", "Игрок"),
                n: bk.factCount || bk.facts?.length || 0,
              }),
              rowX + 82,
              ry + 64
            );
            ctx.restore();

            if (isSel) {
              ctx.font = '700 30px Georgia, serif';
              ctx.textAlign = "right";
              ctx.textBaseline = "middle";
              ctx.fillStyle = "#226838";
              ctx.fillText("✓", rowX + rowW - 18, ry + rowH * 0.52);
            }
          }

          if (commBooks.length > 3) {
            ctx.font = 'italic 19px Georgia, "Times New Roman", serif';
            ctx.textAlign = "right";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "rgba(74, 60, 46, 0.66)";
            ctx.fillText(
              tr("setup.rangeOf", "↕ {from}–{to} из {total}", {
                from: commOffset + 1,
                to: Math.min(commBooks.length, commOffset + 3),
                total: commBooks.length,
              }),
              commX + commW - 20,
              panelY + 326
            );
          }
        }

        // Button "+ Создать учебник"
        const cbX = 290;
        const cbY = 1152;
        const cbW = 460;
        const cbH = 88;
        const cbHover = state.hovered === "community-create";

        drawHatchFill(ctx, cbX, cbY, cbW, cbH, 14, cbHover ? 0.12 : 0.055, cbHover ? 0.16 : 0.09, cbHover ? 13 : 18);
        ctx.strokeStyle = cbHover ? "rgba(22, 17, 13, 0.92)" : "rgba(38, 30, 24, 0.68)";
        ctx.lineWidth = cbHover ? 3.2 : 2.4;
        ctx.beginPath();
        ctx.roundRect(cbX + 2, cbY + 2, cbW - 4, cbH - 4, 14);
        ctx.stroke();

        ctx.font = '700 32px Georgia, "Times New Roman", serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = cbHover ? "rgba(18, 14, 10, 0.98)" : "rgba(28, 22, 17, 0.90)";
        ctx.fillText(tr("setup.createBook", "+ Создать учебник"), cbX + cbW * 0.5, cbY + cbH * 0.52);
      }
      ctx.restore();
    }

    const contX = 536;
    const contY = 1316;
    const contW = 382;
    const contH = 98;
    const contHover = canContinue && state.hovered === "continue";

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (!canContinue) ctx.globalAlpha = 0.34;

    if (contHover) {
      drawHatchFill(ctx, contX, contY, contW, contH, 16, 0.085, 0.11, 16);
    }

    ctx.strokeStyle = contHover ? "rgba(26, 20, 15, 0.88)" : "rgba(38, 30, 24, 0.62)";
    ctx.lineWidth = contHover ? 3.2 : 2.4;
    ctx.beginPath();
    ctx.roundRect(contX + 2, contY + 2, contW - 4, contH - 4, 15);
    ctx.stroke();

    ctx.font = '700 40px Georgia, "Times New Roman", serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = contHover ? "rgba(20, 15, 11, 0.96)" : "rgba(34, 27, 21, 0.88)";
    ctx.fillText(tr("setup.continue", "Продолжить").replace(/\s*→$/, ""), contX + 28, contY + contH * 0.51);

    const ax0 = contX + 312;
    const ax1 = contX + 354;
    const ay = contY + contH * 0.51;
    ctx.strokeStyle = contHover ? "rgba(20, 15, 11, 0.96)" : "rgba(34, 27, 21, 0.88)";
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(ax0, ay + 1);
    ctx.quadraticCurveTo((ax0 + ax1) * 0.5, ay - 2, ax1, ay);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ax1 - 14, ay - 12);
    ctx.lineTo(ax1, ay);
    ctx.lineTo(ax1 - 14, ay + 12);
    ctx.stroke();

    ctx.restore();
    return c;
  }

  // =========================================================================
  // SPREAD 2: Hand-Drawn 3D On-Book Multiplayer Lobby Textures (<2ms redraw!)
  // Scrollable left page with Book Switcher + Full Game Settings!
  // =========================================================================
  const LOBBY_LEFT_CLIP = { x: 102, y: 278, w: 744, h: 1176 };

  function computeLobbyLeftLayout(state = {}) {
    const items = [];
    const x0 = 118;
    const wFull = 710;
    let y = LOBBY_LEFT_CLIP.y + 14;

    const isRedacted = (state.roomSettings?.gameMode || "classic") === "redacted";
    const canEditTop = Boolean(state.isHost);

    // 0. Match Mode Selector: «Классика» vs «Замазано» (Jackbox Party!)
    items.push({
      id: "mode-section",
      kind: "mode-selector-bg",
      label: tr("lobby.gameMode", "Режим матча"),
      hint: isRedacted
        ? tr("lobby.modeRedactedHint", "Jackbox-шоу: угадай замазанное слово и голосуй!")
        : tr("lobby.modeClassicHint", "Чтение факта + тест A/B/C/D + списывание"),
      x: x0,
      y,
      w: wFull,
      h: 132,
      interactive: false,
    });
    const modeBtnW = Math.floor((wFull - 36) / 2);
    items.push({
      id: "mode-classic",
      kind: "mode-pill",
      label: `📖 ${tr("lobby.modeClassic", "Классика")}`,
      selected: !isRedacted,
      x: x0 + 12,
      y: y + 44,
      w: modeBtnW,
      h: 54,
      disabled: !canEditTop,
      interactive: canEditTop,
    });
    items.push({
      id: "mode-redacted",
      kind: "mode-pill",
      label: `🖍 ${tr("lobby.modeRedacted", "Замазано")}`,
      selected: isRedacted,
      accent: true,
      x: x0 + 24 + modeBtnW,
      y: y + 44,
      w: modeBtnW,
      h: 54,
      disabled: !canEditTop,
      interactive: canEditTop,
    });
    y += 146;

    // 1. Selected Book Card + Change Book button
    items.push({
      id: "book-card",
      kind: "book-card",
      x: x0,
      y,
      w: wFull,
      h: 190,
      interactive: false,
    });
    if (state.isHost) {
      items.push({
        id: "toggle-book-picker",
        kind: "btn",
        label: state.bookPickerOpen
          ? tr("lobby.hideBooks", "✕ Скрыть книги")
          : tr("lobby.changeBookBtn", "✎ Сменить книгу"),
        x: x0 + 162,
        y: y + 128,
        w: 288,
        h: 54,
        interactive: true,
      });
    }
    y += 206;

    // Inline Book Switcher when open
    if (state.bookPickerOpen) {
      const books = state.availableBooks || [];
      for (const bk of books) {
        items.push({
          id: `pick-book:${bk.id}`,
          kind: "book-pick-row",
          book: bk,
          selected: (state.selectedBookId || "chemistry") === bk.id,
          x: x0,
          y,
          w: wFull,
          h: 82,
          interactive: Boolean(state.isHost),
        });
        y += 92;
      }
      // Community textbooks collapsible inside lobby book switcher too!
      items.push({
        id: "lobby-community-create",
        kind: "community-mini",
        x: x0,
        y,
        w: wFull,
        h: 88,
        interactive: true,
      });
      y += 104;
    }

    // Divider + Heading "Настройки игры"
    items.push({
      id: "settings-heading",
      kind: "section-heading",
      label: tr("lobby.settingsTitle", "Настройки игры"),
      sub: state.isHost
        ? tr("lobby.hostEdits", "настраивает хост")
        : tr("lobby.guestViews", "просмотр (меняет хост)"),
      x: x0,
      y,
      w: wFull,
      h: 58,
      interactive: false,
    });
    y += 68;

    const settings = state.roomSettings || {};
    const totalRounds = Math.max(1, Math.min(15, Number(settings.totalRounds) || 7));
    const canEdit = Boolean(state.isHost);

    // 2. Rounds count stepper: [-] 7 [+]
    items.push({
      id: "rounds-row",
      kind: "stepper-row",
      label: tr("lobby.roundsCount", "Количество раундов"),
      valueText: `${totalRounds}`,
      x: x0,
      y,
      w: wFull,
      h: 72,
      interactive: false,
    });
    items.push({
      id: "rounds-dec",
      kind: "mini-btn",
      label: "−",
      x: x0 + wFull - 196,
      y: y + 10,
      w: 54,
      h: 52,
      disabled: !canEdit || totalRounds <= 1,
      interactive: canEdit,
    });
    items.push({
      id: "rounds-inc",
      kind: "mini-btn",
      label: "+",
      x: x0 + wFull - 58,
      y: y + 10,
      w: 54,
      h: 52,
      disabled: !canEdit || totalRounds >= 15,
      interactive: canEdit,
    });
    y += 82;

    // 3. Collapsible: Per-round modifier chance
    items.push({
      id: "toggle-round-chances",
      kind: "accordion",
      label: tr("lobby.roundChances", "Шанс модификатора по раундам"),
      expanded: Boolean(state.roundChancesExpanded),
      badge: tr("lobby.roundShort", "{n} р.", { n: totalRounds }),
      x: x0,
      y,
      w: wFull,
      h: 64,
      interactive: true,
    });
    y += 74;

    if (state.roundChancesExpanded) {
      const chances = settings.roundModifierChances || [];
      for (let r = 0; r < totalRounds; r++) {
        const pct = typeof chances[r] === "number" ? chances[r] : 100;
        items.push({
          id: `round-chance-row-${r}`,
          kind: "chance-row",
          roundIndex: r,
          label: tr("lobby.roundN", "Раунд {n}", { n: r + 1 }),
          pct,
          x: x0 + 18,
          y,
          w: wFull - 18,
          h: 58,
          interactive: false,
        });
        items.push({
          id: `round-chance-dec:${r}`,
          kind: "mini-btn",
          label: "−",
          x: x0 + wFull - 204,
          y: y + 6,
          w: 48,
          h: 46,
          disabled: !canEdit || pct <= 0,
          interactive: canEdit,
        });
        items.push({
          id: `round-chance-inc:${r}`,
          kind: "mini-btn",
          label: "+",
          x: x0 + wFull - 52,
          y: y + 6,
          w: 48,
          h: 46,
          disabled: !canEdit || pct >= 100,
          interactive: canEdit,
        });
        y += 64;
      }
      y += 8;
    }

    // 4. Checkboxes: Double reading time, Double answer time, Allow cheating
    const checks = [
      { id: "toggle-double-read", label: tr("lobby.doubleRead", "Двойное время на чтение (×2)"), checked: Boolean(settings.doubleReadingTime) },
      { id: "toggle-double-answer", label: tr("lobby.doubleAnswer", "Двойное время на ответ (×2)"), checked: Boolean(settings.doubleAnswerTime) },
      { id: "toggle-allow-cheat", label: tr("lobby.allowCheating", "Разрешить списывание и байт"), checked: settings.allowCheating !== false },
    ];
    for (const chk of checks) {
      items.push({
        id: chk.id,
        kind: "checkbox-row",
        label: chk.label,
        checked: chk.checked,
        disabled: !canEdit,
        x: x0,
        y,
        w: wFull,
        h: 64,
        interactive: canEdit,
      });
      y += 72;
    }

    // 5. Collapsible: Modifiers list (toggle on/off + custom chance weight!)
    const modList = state.modifierList || [];
    const modEnabled = settings.modifierEnabled || {};
    const modWeights = settings.modifierWeights || {};
    let enabledCount = 0;
    for (const m of modList) {
      if (modEnabled[m.id] !== false && (modWeights[m.id] ?? 100) > 0) enabledCount++;
    }

    items.push({
      id: "toggle-modifiers-list",
      kind: "accordion",
      label: tr("lobby.modifiers", "Модификаторы раундов"),
      expanded: Boolean(state.modifiersExpanded),
      badge: `${enabledCount} / ${modList.length}`,
      x: x0,
      y,
      w: wFull,
      h: 64,
      interactive: true,
    });
    y += 74;

    if (state.modifiersExpanded) {
      if (canEdit) {
        const bw = 222;
        items.push({ id: "mods-all-on", kind: "chip-btn", label: tr("lobby.modsAllOn", "Включить все"), x: x0, y, w: bw, h: 48, interactive: true });
        items.push({ id: "mods-all-off", kind: "chip-btn", label: tr("lobby.modsAllOff", "Выключить все"), x: x0 + bw + 20, y, w: bw, h: 48, interactive: true });
        items.push({ id: "mods-reset", kind: "chip-btn", label: tr("lobby.modsReset", "Сброс весов"), x: x0 + (bw + 20) * 2, y, w: bw, h: 48, interactive: true });
        y += 60;
      }

      for (const m of modList) {
        const isOn = modEnabled[m.id] !== false;
        const weight = modWeights[m.id] ?? 100;
        items.push({
          id: `mod-toggle:${m.id}`,
          kind: "mod-row",
          mod: m,
          enabled: isOn,
          weight,
          disabled: !canEdit,
          x: x0,
          y,
          w: wFull - 208,
          h: 78,
          fullW: wFull,
          interactive: canEdit,
        });
        items.push({
          id: `mod-weight-dec:${m.id}`,
          kind: "mini-btn",
          label: "−",
          x: x0 + wFull - 196,
          y: y + 15,
          w: 46,
          h: 46,
          disabled: !canEdit || !isOn || weight <= 0,
          interactive: canEdit && isOn,
        });
        items.push({
          id: `mod-weight-inc:${m.id}`,
          kind: "mini-btn",
          label: "+",
          x: x0 + wFull - 48,
          y: y + 15,
          w: 46,
          h: 46,
          disabled: !canEdit || !isOn || weight >= 200,
          interactive: canEdit && isOn,
        });
        y += 86;
      }
      y += 6;
    }

    // 6. Your character summary card at bottom of left scroll
    items.push({
      id: "self-character-card",
      kind: "self-card",
      x: x0,
      y: y + 8,
      w: wFull,
      h: 158,
      interactive: false,
    });
    y += 186;

    const totalHeight = Math.max(LOBBY_LEFT_CLIP.h, y - LOBBY_LEFT_CLIP.y);
    return { totalHeight, maxScroll: Math.max(0, totalHeight - LOBBY_LEFT_CLIP.h), items };
  }

  function createLobbyLeftPageTexture(state = {}) {
    const base = getCachedBlankPaperBase("left", 751, true);
    const c = getWorkingCanvas("lobbyLeft");
    const ctx = c.getContext("2d");
    ctx.drawImage(base, 0, 0);

    if (state.mode !== "multiplayer") {
      return c;
    }

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Fixed Header: Room Code + Copy Chip
    const rawCode = state.roomCode ? state.roomCode.toUpperCase() : "";
    const displayCode = rawCode ? rawCode.split("").join(" ") : "· · · ·";
    drawPencilShadedText(ctx, tr("lobby.codePrefix", "Код: {code}", { code: displayCode }), 248, 134, 52, "left", 601);

    const cpX = 248;
    const cpY = 194;
    const cpW = 242;
    const cpH = 56;
    const cpHover = state.hovered === "copy-code";
    if (rawCode) {
      if (cpHover || state.copiedCode) {
        drawHatchFill(ctx, cpX, cpY, cpW, cpH, 12, 0.08, 0.11, 14);
      }
      ctx.strokeStyle = cpHover ? "rgba(26, 20, 15, 0.86)" : "rgba(44, 35, 28, 0.54)";
      ctx.lineWidth = cpHover ? 2.6 : 2.0;
      ctx.beginPath();
      ctx.roundRect(cpX + 1, cpY + 1, cpW - 2, cpH - 2, 11);
      ctx.stroke();

      ctx.font = '600 26px Georgia, "Times New Roman", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(32, 25, 20, 0.88)";
      ctx.fillText(
        state.copiedCode ? tr("lobby.copiedShort", "Скопировано ✓") : tr("lobby.copyShort", "Копировать"),
        cpX + cpW * 0.5,
        cpY + cpH * 0.52
      );
    } else {
      ctx.font = 'italic 28px Georgia, "Times New Roman", serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(68, 56, 44, 0.72)";
      ctx.fillText(state.connectingText || tr("lobby.creatingRoom", "Создание комнаты..."), cpX, cpY + 28);
    }

    // Scroll hint on top-right of header
    ctx.font = 'italic 22px Georgia, "Times New Roman", serif';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(74, 62, 50, 0.62)";
    ctx.fillText(tr("lobby.scrollHint", "↕ колёсико мыши"), 856, 224);

    // Top rule
    ctx.strokeStyle = "rgba(46, 36, 28, 0.34)";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(114, 272);
    ctx.quadraticCurveTo(470, 267, 848, 274);
    ctx.stroke();

    // Compute scrollable layout
    const layout = computeLobbyLeftLayout(state);
    const scrollY = Math.max(0, Math.min(state.leftScrollY || 0, layout.maxScroll));
    const clip = LOBBY_LEFT_CLIP;

    // Clipped scrollable region
    ctx.save();
    ctx.beginPath();
    ctx.rect(clip.x, clip.y, clip.w, clip.h);
    ctx.clip();

    const covers = state.bookCovers || {};
    const selectedBookId = state.selectedBookId || "chemistry";
    const activeBookMeta = (state.availableBooks || []).find((b) => b.id === selectedBookId) || {
      id: "chemistry",
      title: "Интересные факты: Химия",
      shortTitle: "Химия",
    };
    const activeCover = covers[selectedBookId] || state.bookCoverImage || null;

    for (const item of layout.items) {
      const sy = item.y - scrollY;
      if (sy + item.h < clip.y - 20 || sy > clip.y + clip.h + 20) continue;
      const isHover = state.hovered === item.id;

      if (item.kind === "mode-selector-bg") {
        ctx.fillStyle = "rgba(42, 34, 24, 0.045)";
        ctx.beginPath();
        ctx.roundRect(item.x, sy, item.w, item.h, 14);
        ctx.fill();
        ctx.strokeStyle = "rgba(56, 45, 35, 0.34)";
        ctx.lineWidth = 2.0;
        ctx.stroke();

        ctx.font = '700 25px Georgia, "Times New Roman", serif';
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(28, 22, 16, 0.90)";
        ctx.fillText(item.label, item.x + 16, sy + 24);

        ctx.font = 'italic 20px Georgia, "Times New Roman", serif';
        ctx.fillStyle = "rgba(74, 60, 46, 0.78)";
        ctx.fillText(item.hint, item.x + 16, sy + 114);
      } else if (item.kind === "mode-pill") {
        ctx.save();
        if (item.disabled && !item.selected) ctx.globalAlpha = 0.55;
        if (item.selected || isHover) {
          drawHatchFill(
            ctx,
            item.x,
            sy,
            item.w,
            item.h,
            12,
            item.selected ? 0.13 : 0.06,
            item.selected ? 0.18 : 0.09,
            item.selected ? 13 : 18
          );
        } else {
          ctx.fillStyle = "rgba(42, 34, 24, 0.04)";
          ctx.beginPath();
          ctx.roundRect(item.x, sy, item.w, item.h, 12);
          ctx.fill();
        }
        ctx.strokeStyle = item.selected
          ? item.accent
            ? "rgba(26, 92, 54, 0.96)"
            : "rgba(24, 18, 14, 0.92)"
          : isHover
          ? "rgba(44, 34, 26, 0.72)"
          : "rgba(56, 45, 35, 0.38)";
        ctx.lineWidth = item.selected ? 3.2 : 2.0;
        ctx.beginPath();
        ctx.roundRect(item.x + 1, sy + 1, item.w - 2, item.h - 2, 12);
        ctx.stroke();

        ctx.font = `${item.selected ? "700" : "600"} 26px Georgia, "Times New Roman", serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = item.selected && item.accent ? "#1a5c36" : "rgba(24, 18, 14, 0.94)";
        ctx.fillText(item.label, item.x + item.w * 0.5, sy + item.h * 0.52);
        ctx.restore();
      } else if (item.kind === "book-card") {
        drawCoverThumbnail(ctx, activeCover, item.x + 4, sy + 6, 134, 178, false);
        const tx = item.x + 162;
        ctx.font = '600 21px Georgia, "Times New Roman", serif';
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = "rgba(74, 60, 46, 0.68)";
        ctx.fillText(tr("lobby.selectedBookCaps", "ВЫБРАННАЯ КНИГА"), tx, sy + 8);

        ctx.font = '700 31px Georgia, "Times New Roman", serif';
        ctx.fillStyle = "rgba(26, 20, 15, 0.94)";
        const dispTitle =
          activeBookMeta.id === "chemistry" && isUiEn()
            ? "Fun Facts: Chemistry"
            : activeBookMeta.id === "physics" && isUiEn()
            ? "Fun Facts: Physics & Space"
            : activeBookMeta.title;
        const tParts = dispTitle.split(":");
        if (tParts.length >= 2) {
          ctx.fillText(`${tParts[0]}:`, tx, sy + 38);
          ctx.fillText(tParts.slice(1).join(":").trim(), tx, sy + 74);
        } else {
          ctx.fillText(dispTitle, tx, sy + 44);
        }

        if (!state.isHost) {
          ctx.font = 'italic 23px Georgia, "Times New Roman", serif';
          ctx.fillStyle = "rgba(68, 56, 44, 0.78)";
          ctx.fillText(tr("lobby.memberRole", "Участник комнаты"), tx, sy + 132);
        }
      } else if (item.kind === "btn") {
        drawHatchFill(ctx, item.x, sy, item.w, item.h, 11, isHover ? 0.12 : 0.055, isHover ? 0.15 : 0.08, isHover ? 13 : 18);
        ctx.strokeStyle = isHover ? "rgba(22, 17, 13, 0.92)" : "rgba(42, 34, 26, 0.64)";
        ctx.lineWidth = isHover ? 2.8 : 2.1;
        ctx.beginPath();
        ctx.roundRect(item.x + 1, sy + 1, item.w - 2, item.h - 2, 11);
        ctx.stroke();

        ctx.font = '700 25px Georgia, "Times New Roman", serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(26, 20, 15, 0.92)";
        ctx.fillText(item.label, item.x + item.w * 0.5, sy + item.h * 0.52);
      } else if (item.kind === "book-pick-row") {
        if (item.selected || isHover) {
          drawHatchFill(ctx, item.x, sy, item.w, item.h, 12, item.selected ? 0.11 : 0.06, item.selected ? 0.15 : 0.08, 15);
        }
        ctx.strokeStyle = item.selected ? "rgba(26, 20, 15, 0.88)" : isHover ? "rgba(44, 34, 26, 0.65)" : "rgba(56, 45, 35, 0.34)";
        ctx.lineWidth = item.selected ? 3.0 : 2.0;
        ctx.beginPath();
        ctx.roundRect(item.x + 1, sy + 1, item.w - 2, item.h - 2, 12);
        ctx.stroke();

        const thumb = covers[item.book.id] || null;
        drawCoverThumbnail(ctx, thumb, item.x + 14, sy + 9, 48, 64, false);

        ctx.font = `${item.selected ? "700" : "600"} 26px Georgia, "Times New Roman", serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(26, 20, 15, 0.94)";
        const rowTitle =
          item.book.id === "chemistry" && isUiEn()
            ? "Fun Facts: Chemistry"
            : item.book.id === "physics" && isUiEn()
            ? "Fun Facts: Physics & Space"
            : item.book.title;
        ctx.fillText(rowTitle, item.x + 78, sy + 32);

        ctx.font = 'italic 21px Georgia, "Times New Roman", serif';
        ctx.fillStyle = "rgba(74, 60, 46, 0.74)";
        ctx.fillText(tr("setup.factsN", "{n} фактов", { n: item.book.factCount || 25 }), item.x + 78, sy + 60);

        if (item.selected) {
          ctx.font = '700 28px Georgia, serif';
          ctx.textAlign = "right";
          ctx.fillStyle = "#226838";
          ctx.fillText("✓", item.x + item.w - 22, sy + item.h * 0.52);
        }
      } else if (item.kind === "community-mini") {
        ctx.save();
        if (isHover) drawHatchFill(ctx, item.x, sy, item.w, item.h, 12, 0.06, 0.08, 18);
        ctx.strokeStyle = "rgba(56, 45, 35, 0.40)";
        ctx.lineWidth = 2.0;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.roundRect(item.x + 1, sy + 1, item.w - 2, item.h - 2, 12);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = '700 24px Georgia, "Times New Roman", serif';
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(42, 34, 26, 0.86)";
        ctx.fillText(tr("lobby.createCommTitle", "Создать свой учебник сообщества"), item.x + 18, sy + 30);

        ctx.font = 'italic 20px Georgia, "Times New Roman", serif';
        ctx.fillStyle = "rgba(74, 60, 46, 0.74)";
        ctx.fillText(tr("lobby.createCommRmbHint", "ПКМ по любой книге — просмотр фактов и вопросов"), item.x + 18, sy + 60);

        ctx.font = '700 24px Georgia, "Times New Roman", serif';
        ctx.textAlign = "right";
        ctx.fillStyle = "rgba(32, 24, 18, 0.88)";
        ctx.fillText(tr("lobby.createBtnShort", "+ Создать"), item.x + item.w - 18, sy + item.h * 0.5);
        ctx.restore();
      } else if (item.kind === "section-heading") {
        ctx.strokeStyle = "rgba(46, 36, 28, 0.28)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(item.x, sy + 2);
        ctx.quadraticCurveTo(item.x + item.w * 0.5, sy - 2, item.x + item.w, sy + 3);
        ctx.stroke();

        drawPencilShadedText(ctx, item.label, item.x, sy + 34, 34, "left", 619);

        if (item.sub) {
          ctx.font = 'italic 21px Georgia, "Times New Roman", serif';
          ctx.textAlign = "right";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "rgba(74, 60, 46, 0.68)";
          ctx.fillText(item.sub, item.x + item.w, sy + 36);
        }
      } else if (item.kind === "stepper-row") {
        ctx.fillStyle = "rgba(42, 34, 24, 0.035)";
        ctx.beginPath();
        ctx.roundRect(item.x, sy, item.w, item.h, 12);
        ctx.fill();
        ctx.strokeStyle = "rgba(56, 45, 35, 0.28)";
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.font = '600 28px Georgia, "Times New Roman", serif';
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(26, 20, 15, 0.92)";
        ctx.fillText(item.label, item.x + 20, sy + item.h * 0.52);

        ctx.font = '700 32px Georgia, "Times New Roman", serif';
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(26, 20, 15, 0.96)";
        ctx.fillText(item.valueText, item.x + item.w - 100, sy + item.h * 0.52);
      } else if (item.kind === "mini-btn") {
        ctx.save();
        if (item.disabled) ctx.globalAlpha = 0.34;
        if (isHover && !item.disabled) {
          drawHatchFill(ctx, item.x, sy, item.w, item.h, 10, 0.12, 0.16, 12);
        } else {
          ctx.fillStyle = "rgba(42, 34, 24, 0.06)";
          ctx.beginPath();
          ctx.roundRect(item.x, sy, item.w, item.h, 10);
          ctx.fill();
        }
        ctx.strokeStyle = isHover && !item.disabled ? "rgba(24, 18, 14, 0.92)" : "rgba(46, 36, 28, 0.56)";
        ctx.lineWidth = isHover && !item.disabled ? 2.6 : 1.9;
        ctx.beginPath();
        ctx.roundRect(item.x + 1, sy + 1, item.w - 2, item.h - 2, 10);
        ctx.stroke();

        ctx.font = '700 30px Georgia, "Times New Roman", serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(24, 18, 14, 0.94)";
        ctx.fillText(item.label, item.x + item.w * 0.5, sy + item.h * 0.52);
        ctx.restore();
      } else if (item.kind === "accordion") {
        if (item.expanded || isHover) {
          drawHatchFill(ctx, item.x, sy, item.w, item.h, 12, item.expanded ? 0.08 : 0.055, item.expanded ? 0.11 : 0.08, 16);
        }
        ctx.strokeStyle = item.expanded || isHover ? "rgba(30, 23, 18, 0.78)" : "rgba(52, 42, 32, 0.44)";
        ctx.lineWidth = item.expanded || isHover ? 2.4 : 1.9;
        ctx.beginPath();
        ctx.roundRect(item.x + 1, sy + 1, item.w - 2, item.h - 2, 12);
        ctx.stroke();

        ctx.font = '700 26px Georgia, "Times New Roman", serif';
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(26, 20, 15, 0.92)";
        ctx.fillText(`${item.expanded ? "▾" : "▸"}  ${item.label}`, item.x + 18, sy + item.h * 0.52);

        if (item.badge) {
          ctx.font = 'italic 22px Georgia, "Times New Roman", serif';
          ctx.textAlign = "right";
          ctx.fillStyle = "rgba(74, 60, 46, 0.74)";
          ctx.fillText(item.badge, item.x + item.w - 18, sy + item.h * 0.52);
        }
      } else if (item.kind === "chance-row") {
        ctx.strokeStyle = "rgba(56, 45, 35, 0.18)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(item.x, sy + item.h);
        ctx.lineTo(item.x + item.w, sy + item.h);
        ctx.stroke();

        ctx.font = '600 24px Georgia, "Times New Roman", serif';
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(32, 24, 18, 0.90)";
        ctx.fillText(item.label, item.x + 8, sy + item.h * 0.52);

        // Mini pencil progress bar
        const barX = item.x + 148;
        const barW = 290;
        const barY = sy + item.h * 0.5 - 7;
        const barH = 14;
        ctx.fillStyle = "rgba(42, 34, 24, 0.09)";
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW, barH, 7);
        ctx.fill();
        if (item.pct > 0) {
          ctx.fillStyle = "rgba(62, 108, 66, 0.74)";
          ctx.beginPath();
          ctx.roundRect(barX, barY, Math.max(8, (barW * item.pct) / 100), barH, 7);
          ctx.fill();
        }
        ctx.strokeStyle = "rgba(42, 34, 24, 0.34)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW, barH, 7);
        ctx.stroke();

        ctx.font = '700 24px Georgia, "Times New Roman", serif';
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(26, 20, 15, 0.94)";
        ctx.fillText(`${item.pct}%`, item.x + item.w - 104, sy + item.h * 0.52);
      } else if (item.kind === "checkbox-row") {
        ctx.save();
        if (item.disabled) ctx.globalAlpha = 0.72;
        if (isHover && !item.disabled) {
          drawHatchFill(ctx, item.x, sy, item.w, item.h, 12, 0.06, 0.08, 18);
        }
        ctx.strokeStyle = isHover && !item.disabled ? "rgba(30, 23, 18, 0.65)" : "rgba(56, 45, 35, 0.24)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(item.x + 1, sy + 1, item.w - 2, item.h - 2, 12);
        ctx.stroke();

        // Hand-drawn square checkbox
        const bx = item.x + 18;
        const by = sy + item.h * 0.5 - 16;
        const bs = 32;
        ctx.fillStyle = item.checked ? "rgba(46, 98, 54, 0.16)" : "rgba(42, 34, 24, 0.03)";
        ctx.beginPath();
        ctx.roundRect(bx, by, bs, bs, 7);
        ctx.fill();
        ctx.strokeStyle = item.checked ? "rgba(30, 82, 40, 0.90)" : "rgba(48, 38, 28, 0.62)";
        ctx.lineWidth = 2.6;
        ctx.stroke();

        if (item.checked) {
          ctx.strokeStyle = "rgba(24, 78, 36, 0.96)";
          ctx.lineWidth = 4.2;
          ctx.beginPath();
          ctx.moveTo(bx + 6, by + 16);
          ctx.lineTo(bx + 13, by + 24);
          ctx.lineTo(bx + 26, by + 7);
          ctx.stroke();
        }

        ctx.font = `${item.checked ? "700" : "600"} 26px Georgia, "Times New Roman", serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(26, 20, 15, 0.92)";
        ctx.fillText(item.label, item.x + 66, sy + item.h * 0.52);
        ctx.restore();
      } else if (item.kind === "chip-btn") {
        drawHatchFill(ctx, item.x, sy, item.w, item.h, 10, isHover ? 0.11 : 0.05, isHover ? 0.14 : 0.075, 16);
        ctx.strokeStyle = isHover ? "rgba(24, 18, 14, 0.88)" : "rgba(48, 38, 28, 0.50)";
        ctx.lineWidth = isHover ? 2.4 : 1.8;
        ctx.beginPath();
        ctx.roundRect(item.x + 1, sy + 1, item.w - 2, item.h - 2, 10);
        ctx.stroke();

        ctx.font = '600 22px Georgia, "Times New Roman", serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(26, 20, 15, 0.90)";
        ctx.fillText(item.label, item.x + item.w * 0.5, sy + item.h * 0.52);
      } else if (item.kind === "mod-row") {
        ctx.save();
        const fw = item.fullW || item.w;
        if (!item.enabled) ctx.globalAlpha = 0.52;
        if (isHover && !item.disabled) {
          drawHatchFill(ctx, item.x, sy, fw, item.h, 11, 0.06, 0.08, 18);
        }
        ctx.strokeStyle = item.enabled ? "rgba(48, 38, 28, 0.28)" : "rgba(56, 45, 35, 0.16)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(item.x + 1, sy + 1, fw - 2, item.h - 2, 11);
        ctx.stroke();

        // Checkbox
        const bx = item.x + 14;
        const by = sy + 23;
        const bs = 30;
        ctx.fillStyle = item.enabled ? "rgba(46, 98, 54, 0.15)" : "transparent";
        ctx.beginPath();
        ctx.roundRect(bx, by, bs, bs, 6);
        ctx.fill();
        ctx.strokeStyle = item.enabled ? "rgba(30, 82, 40, 0.88)" : "rgba(56, 45, 35, 0.55)";
        ctx.lineWidth = 2.4;
        ctx.stroke();
        if (item.enabled) {
          ctx.strokeStyle = "rgba(24, 78, 36, 0.95)";
          ctx.lineWidth = 3.8;
          ctx.beginPath();
          ctx.moveTo(bx + 5, by + 15);
          ctx.lineTo(bx + 12, by + 22);
          ctx.lineTo(bx + 24, by + 7);
          ctx.stroke();
        }

        // Mod Name + shortDesc clipped before weight stepper
        ctx.save();
        ctx.beginPath();
        ctx.rect(item.x + 56, sy, fw - 262, item.h);
        ctx.clip();
        ctx.font = '700 24px Georgia, "Times New Roman", serif';
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = "rgba(26, 20, 15, 0.94)";
        ctx.fillText(item.mod.name, item.x + 58, sy + 12);

        ctx.font = 'italic 19px Georgia, "Times New Roman", serif';
        ctx.fillStyle = "rgba(74, 60, 46, 0.76)";
        ctx.fillText(item.mod.shortDesc, item.x + 58, sy + 44);
        ctx.restore();

        // Weight label between - and +
        ctx.font = '700 22px Georgia, "Times New Roman", serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = item.enabled ? "rgba(26, 20, 15, 0.92)" : "rgba(86, 74, 62, 0.55)";
        ctx.fillText(`${item.weight}%`, item.x + fw - 99, sy + item.h * 0.5);
        ctx.restore();
      } else if (item.kind === "self-card") {
        ctx.strokeStyle = "rgba(46, 36, 28, 0.24)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(item.x, sy + 4);
        ctx.quadraticCurveTo(item.x + item.w * 0.5, sy, item.x + item.w, sy + 5);
        ctx.stroke();

        ctx.font = '600 22px Georgia, "Times New Roman", serif';
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = "rgba(68, 56, 44, 0.66)";
        ctx.fillText(tr("lobby.yourCharCaps", "ВАШ ПЕРСОНАЖ"), item.x + 6, sy + 20);

        const self = state.selfPlayer;
        const selfColor = self?.color || "#c43e3a";
        const selfShape = self?.shape || "circle";
        const selfName = self?.name || state.localName || tr("lobby.playerDefault", "Игрок");

        drawPencilFigure(ctx, selfShape, selfColor, item.x + 48, sy + 104, 34);

        ctx.font = '700 36px Georgia, "Times New Roman", serif';
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(26, 20, 15, 0.94)";
        ctx.fillText(selfName.slice(0, 18), item.x + 106, sy + 90);

        ctx.font = 'italic 24px Georgia, "Times New Roman", serif';
        ctx.fillStyle = "rgba(64, 52, 42, 0.78)";
        ctx.fillText(`${state.selfShapeName || "Круг"} · ${state.selfColorName || "Алый"}`, item.x + 106, sy + 132);
      }
    }

    ctx.restore();

    // Subtle top/bottom fade masks when scrolled
    if (scrollY > 4) {
      const topFade = ctx.createLinearGradient(0, clip.y, 0, clip.y + 28);
      topFade.addColorStop(0, "rgba(244, 236, 220, 0.92)");
      topFade.addColorStop(1, "rgba(244, 236, 220, 0)");
      ctx.fillStyle = topFade;
      ctx.fillRect(clip.x, clip.y, clip.w, 28);
    }
    if (scrollY < layout.maxScroll - 4) {
      const botFade = ctx.createLinearGradient(0, clip.y + clip.h - 32, 0, clip.y + clip.h);
      botFade.addColorStop(0, "rgba(244, 236, 220, 0)");
      botFade.addColorStop(1, "rgba(244, 236, 220, 0.92)");
      ctx.fillStyle = botFade;
      ctx.fillRect(clip.x, clip.y + clip.h - 32, clip.w, 32);
    }

    // Sketched scrollbar on the right edge of left page
    if (layout.maxScroll > 2) {
      const sbX = 860;
      const trackTop = clip.y + 18;
      const trackBot = clip.y + clip.h - 18;
      const trackH = trackBot - trackTop;

      ctx.strokeStyle = "rgba(56, 45, 35, 0.20)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sbX, trackTop);
      ctx.lineTo(sbX, trackBot);
      ctx.stroke();

      const ratio = clip.h / layout.totalHeight;
      const thumbH = Math.max(58, trackH * ratio);
      const thumbY = trackTop + (trackH - thumbH) * (scrollY / layout.maxScroll);
      ctx.strokeStyle = "rgba(42, 34, 26, 0.65)";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(sbX, thumbY);
      ctx.lineTo(sbX, thumbY + thumbH);
      ctx.stroke();
    }

    ctx.restore();
    return c;
  }

  function createLobbyRightPageTexture(state = {}) {
    const base = getCachedBlankPaperBase("right", 752, false);
    const c = getWorkingCanvas("lobbyRight");
    const ctx = c.getContext("2d");
    ctx.drawImage(base, 0, 0);

    if (state.mode !== "multiplayer") {
      return c;
    }

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Top-left of right page: "Ваше имя" + hand-underlined editable ink text
    const nameX = 148;
    const nameLabelY = 104;
    const nameLineY = 186;
    const nameW = 550;

    ctx.font = '600 26px Georgia, "Times New Roman", serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(68, 56, 44, 0.72)";
    ctx.fillText(tr("lobby.yourName", "Ваше имя"), nameX, nameLabelY);

    if (state.nameFocused) {
      drawHatchFill(ctx, nameX - 10, 126, nameW + 16, 66, 10, 0.055, 0.07, 18);
    }

    const displayName = state.nameDraft !== undefined ? state.nameDraft : (state.selfPlayer?.name || "");
    ctx.font = '700 42px Georgia, "Times New Roman", serif';
    ctx.fillStyle = displayName ? "rgba(24, 18, 14, 0.94)" : "rgba(86, 74, 62, 0.45)";
    const textShown = displayName || tr("lobby.enterName", "Введите имя...");
    ctx.fillText(textShown.slice(0, 20), nameX + 4, 158);

    // Caret bar when typing in name field
    if (state.nameFocused) {
      const tw = displayName ? ctx.measureText(displayName.slice(0, 20)).width : 0;
      ctx.strokeStyle = "rgba(28, 22, 16, 0.82)";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(nameX + 8 + tw, 134);
      ctx.lineTo(nameX + 8 + tw, 178);
      ctx.stroke();
    }

    // Hand-drawn underline under Ваше имя
    ctx.strokeStyle = state.nameFocused ? "rgba(24, 18, 14, 0.90)" : "rgba(44, 35, 28, 0.56)";
    ctx.lineWidth = state.nameFocused ? 3.2 : 2.2;
    ctx.beginPath();
    ctx.moveTo(nameX - 4, nameLineY);
    ctx.quadraticCurveTo(nameX + nameW * 0.5, nameLineY - 3, nameX + nameW, nameLineY + 2);
    ctx.stroke();

    // Top-right: Circular Hanger button (вешалка) drawn directly on paper!
    const hgCx = 824;
    const hgCy = 148;
    const hgR = 54;
    const hgHover = state.hovered === "hanger";
    const hgOpen = Boolean(state.skinPickerOpen);

    if (hgHover || hgOpen) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(hgCx, hgCy, hgR, 0, Math.PI * 2);
      ctx.clip();
      drawHatchFill(ctx, hgCx - hgR, hgCy - hgR, hgR * 2, hgR * 2, 0, hgOpen ? 0.12 : 0.075, 0.14, 13);
      ctx.restore();
    }
    ctx.strokeStyle = hgHover || hgOpen ? "rgba(24, 18, 14, 0.92)" : "rgba(38, 30, 24, 0.72)";
    ctx.lineWidth = hgHover || hgOpen ? 3.6 : 2.8;
    ctx.beginPath();
    ctx.arc(hgCx, hgCy, hgR, 0, Math.PI * 2);
    ctx.stroke();

    drawHangerIcon(ctx, hgCx, hgCy, 66);

    // Small colored watercolor dot on hanger circle showing current skin color
    const curColor = state.selfPlayer?.color || "#c43e3a";
    ctx.fillStyle = curColor;
    ctx.strokeStyle = "#f4ecdc";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(hgCx + 36, hgCy + 36, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(32, 25, 20, 0.65)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Either draw the On-Paper Hanger Skin Picker OR the Scrollable Players List!
    if (hgOpen) {
      drawOnPaperSkinPicker(ctx, state);
    } else {
      drawOnPaperPlayersList(ctx, state);
    }

    ctx.restore();
    return c;
  }

  function drawOnPaperPlayersList(ctx, state) {
    const players = state.players || [];
    const maxPlayers = state.maxPlayers || 16;
    const visibleCount = 8;
    const scrollOffset = Math.max(0, Math.min(state.scrollOffset || 0, Math.max(0, players.length - visibleCount)));

    // Section heading "Участники" + counter
    drawPencilShadedText(ctx, tr("lobby.players", "Участники"), 148, 266, 42, "left", 612);

    ctx.font = '700 32px Georgia, "Times New Roman", serif';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(56, 45, 35, 0.76)";
    ctx.fillText(`${players.length} / ${maxPlayers}`, 884, 266);

    const listX = 148;
    const listY = 322;
    const rowW = players.length > visibleCount ? 684 : 736;
    const rowH = 102;
    const rowGap = 12;

    if (players.length === 0) {
      ctx.font = 'italic 32px Georgia, "Times New Roman", serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(86, 74, 62, 0.68)";
      ctx.fillText(tr("lobby.connectingRoom", "Подключение к комнате..."), listX, listY + 60);
    } else {
      for (let slot = 0; slot < visibleCount; slot++) {
        const idx = scrollOffset + slot;
        if (idx >= players.length) break;
        const p = players[idx];
        const ry = listY + slot * (rowH + rowGap);
        const isSelf = p.id === state.selfId;
        const isHostRow = p.id === state.hostId;

        if (isSelf) {
          drawHatchFill(ctx, listX, ry, rowW, rowH, 14, 0.065, 0.08, 18);
          ctx.strokeStyle = "rgba(38, 30, 24, 0.52)";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.roundRect(listX + 1, ry + 1, rowW - 2, rowH - 2, 14);
          ctx.stroke();
        } else {
          ctx.strokeStyle = "rgba(56, 45, 35, 0.22)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(listX + 8, ry + rowH);
          ctx.quadraticCurveTo(listX + rowW * 0.5, ry + rowH - 2, listX + rowW - 8, ry + rowH + 1);
          ctx.stroke();
        }

        // Colored geometric avatar figure
        drawPencilFigure(ctx, p.shape, p.color, listX + 42, ry + rowH * 0.5, 23);

        // Right-side elements laid out from right edge inward: [Кик?] [Пинг] [(вы)?] [♛?]
        let rightCursor = listX + rowW - 16;

        if (!isSelf && state.isHost) {
          const kbW = 86;
          const kbH = 48;
          const kbX = rightCursor - kbW;
          const kbY = ry + (rowH - kbH) * 0.5;
          const kbHover = state.hovered === `kick-${slot}`;

          if (kbHover) {
            ctx.fillStyle = "rgba(154, 42, 38, 0.88)";
            ctx.beginPath();
            ctx.roundRect(kbX, kbY, kbW, kbH, 10);
            ctx.fill();
          }
          ctx.strokeStyle = "rgba(154, 42, 38, 0.72)";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.roundRect(kbX, kbY, kbW, kbH, 10);
          ctx.stroke();

          ctx.font = '700 24px Georgia, "Times New Roman", serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = kbHover ? "#f7f0e2" : "#93231f";
          ctx.fillText(tr("lobby.kick", "Кик"), kbX + kbW * 0.5, kbY + kbH * 0.52);
          rightCursor = kbX - 16;
        }

        // Player live ping (ms) on the right side of the row
        const hasPing = typeof p.pingMs === "number" && isFinite(p.pingMs);
        const msLbl = tr("lobby.ms", "мс");
        const pingText = hasPing ? `${Math.round(p.pingMs)} ${msLbl}` : `— ${msLbl}`;
        const pingColor = !hasPing
          ? "rgba(86, 74, 62, 0.56)"
          : p.pingMs < 90
          ? "#296b3e"
          : p.pingMs < 180
          ? "#9e6616"
          : "#982722";
        ctx.font = '600 24px Georgia, "Times New Roman", serif';
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = pingColor;
        ctx.fillText(pingText, rightCursor, ry + rowH * 0.52);
        rightCursor -= ctx.measureText(pingText).width + 16;

        if (isSelf) {
          ctx.font = 'italic 23px Georgia, "Times New Roman", serif';
          ctx.textAlign = "right";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "rgba(74, 62, 50, 0.70)";
          const youLbl = tr("lobby.youTag", "(вы)");
          ctx.fillText(youLbl, rightCursor, ry + rowH * 0.52);
          rightCursor -= ctx.measureText(youLbl).width + 14;
        }

        if (isHostRow) {
          ctx.font = '600 28px Georgia, serif';
          ctx.textAlign = "right";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#a6751e";
          ctx.fillText("♛", rightCursor, ry + rowH * 0.5);
          rightCursor -= 34;
        }

        // Player nickname (clipped cleanly before right badges/ping)
        const nameX = listX + 86;
        const maxNameW = Math.max(120, rightCursor - nameX - 10);
        ctx.save();
        ctx.beginPath();
        ctx.rect(nameX, ry, maxNameW, rowH);
        ctx.clip();
        ctx.font = `${isSelf ? "700" : "600"} 32px Georgia, "Times New Roman", serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(26, 20, 15, 0.92)";
        ctx.fillText((p.name || tr("lobby.playerDefault", "Игрок")).slice(0, 20), nameX, ry + rowH * 0.51);
        ctx.restore();
      }

      // Sketched scrollbar + up/down arrows when > 8 players
      if (players.length > visibleCount) {
        const sbX = 862;
        const trackTop = listY + 58;
        const trackBot = listY + visibleCount * (rowH + rowGap) - 70;
        const trackH = trackBot - trackTop;

        const canUp = scrollOffset > 0;
        ctx.font = '700 28px Georgia, serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = canUp ? "rgba(32, 25, 20, 0.84)" : "rgba(32, 25, 20, 0.24)";
        ctx.fillText("▲", sbX, listY + 24);

        const canDown = scrollOffset < players.length - visibleCount;
        ctx.fillStyle = canDown ? "rgba(32, 25, 20, 0.84)" : "rgba(32, 25, 20, 0.24)";
        ctx.fillText("▼", sbX, trackBot + 38);

        ctx.strokeStyle = "rgba(56, 45, 35, 0.22)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(sbX, trackTop);
        ctx.lineTo(sbX, trackBot);
        ctx.stroke();

        const maxScroll = Math.max(1, players.length - visibleCount);
        const thumbH = Math.max(54, trackH * (visibleCount / players.length));
        const thumbY = trackTop + (trackH - thumbH) * (scrollOffset / maxScroll);
        ctx.strokeStyle = "rgba(42, 34, 26, 0.65)";
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(sbX, thumbY);
        ctx.lineTo(sbX, thumbY + thumbH);
        ctx.stroke();
      }
    }

    // Bottom-center hand-drawn "Начать игру" button ONLY for the room host (admin)
    if (state.isHost) {
      const sgW = 420;
      const sgH = 100;
      const sgX = 516 - sgW * 0.5; // centered horizontally on right page safe area (148..884)
      const sgY = 1314;
      const sgHover = state.hovered === "start-game";

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      drawHatchFill(
        ctx,
        sgX,
        sgY,
        sgW,
        sgH,
        16,
        sgHover ? 0.12 : 0.055,
        sgHover ? 0.16 : 0.085,
        sgHover ? 13 : 18
      );

      ctx.strokeStyle = sgHover ? "rgba(22, 17, 13, 0.94)" : "rgba(34, 27, 21, 0.76)";
      ctx.lineWidth = sgHover ? 3.6 : 2.8;
      ctx.beginPath();
      ctx.roundRect(sgX + 2, sgY + 2, sgW - 4, sgH - 4, 15);
      ctx.stroke();

      ctx.strokeStyle = sgHover ? "rgba(22, 17, 13, 0.36)" : "rgba(34, 27, 21, 0.24)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(sgX + 7, sgY + 6, sgW - 14, sgH - 12, 12);
      ctx.stroke();

      ctx.font = '700 42px Georgia, "Times New Roman", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = sgHover ? "rgba(18, 14, 10, 0.98)" : "rgba(28, 22, 17, 0.90)";
      ctx.fillText(tr("lobby.startGame", "Начать игру"), sgX + sgW * 0.5, sgY + sgH * 0.52);

      ctx.restore();
    } else {
      ctx.save();
      ctx.font = 'italic 30px Georgia, "Times New Roman", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(68, 56, 44, 0.68)";
      ctx.fillText(tr("lobby.waitHost", "Ожидание начала игры от хоста..."), 516, 1364);
      ctx.restore();
    }
  }

  function drawOnPaperSkinPicker(ctx, state) {
    const self = state.selfPlayer;
    const curColor = self?.color || "#c43e3a";
    const curShape = self?.shape || "circle";
    const colors = state.skinColors || [];
    const shapes = state.skinShapes || [];
    const takenCheck = state.isSkinTakenFn || (() => false);

    // Heading "Скин персонажа" + sketched close X on right
    drawPencilShadedText(ctx, tr("lobby.skinTitle", "Скин персонажа"), 148, 272, 42, "left", 633);

    const clCx = 856;
    const clCy = 272;
    const clHover = state.hovered === "close-skin";
    if (clHover) {
      ctx.fillStyle = "rgba(46, 36, 28, 0.11)";
      ctx.beginPath();
      ctx.arc(clCx, clCy, 32, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(36, 28, 22, 0.82)";
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(clCx - 14, clCy - 14);
    ctx.lineTo(clCx + 14, clCy + 14);
    ctx.moveTo(clCx + 14, clCy - 14);
    ctx.lineTo(clCx - 14, clCy + 14);
    ctx.stroke();

    // Live big sketched preview of your figure right on the paper
    drawHatchFill(ctx, 148, 332, 736, 134, 16, 0.045, 0.06, 20);
    ctx.strokeStyle = "rgba(46, 36, 28, 0.34)";
    ctx.lineWidth = 2.0;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.roundRect(148, 332, 736, 134, 16);
    ctx.stroke();
    ctx.setLineDash([]);

    drawPencilFigure(ctx, curShape, curColor, 355, 399, 44);
    ctx.font = '700 38px Georgia, "Times New Roman", serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(26, 20, 15, 0.92)";
    ctx.fillText(`${state.selfShapeName || "Круг"} · ${state.selfColorName || "Алый"}`, 430, 401);

    // 8 Watercolor Color Swatches (4x2 grid)
    ctx.font = '600 26px Georgia, "Times New Roman", serif';
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(68, 56, 44, 0.74)";
    ctx.fillText(tr("lobby.skinColorCaps", "ЦВЕТ СКИНА"), 148, 524);

    const cStartX = 148;
    const cStartY = 558;
    const cW = 166;
    const cH = 92;
    const cGapX = 24;
    const cGapY = 22;

    for (let i = 0; i < colors.length; i++) {
      const col = colors[i];
      const gx = cStartX + (i % 4) * (cW + cGapX);
      const gy = cStartY + Math.floor(i / 4) * (cH + cGapY);
      const taken = takenCheck(col.hex, curShape);
      const selected = curColor === col.hex;
      const hovered = !taken && state.hovered === `skin-color-${i}`;

      ctx.save();
      if (taken) ctx.globalAlpha = 0.25;
      ctx.fillStyle = col.hex;
      ctx.beginPath();
      ctx.roundRect(gx, gy, cW, cH, 16);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = selected
        ? "rgba(22, 16, 12, 0.96)"
        : hovered
        ? "rgba(28, 22, 16, 0.82)"
        : "rgba(38, 30, 24, 0.42)";
      ctx.lineWidth = selected ? 5.0 : hovered ? 3.2 : 2.2;
      ctx.beginPath();
      ctx.roundRect(gx, gy, cW, cH, 16);
      ctx.stroke();

      if (selected) {
        ctx.strokeStyle = "#f4ecdc";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.roundRect(gx + 6, gy + 6, cW - 12, cH - 12, 11);
        ctx.stroke();
      } else if (taken) {
        ctx.strokeStyle = "rgba(34, 24, 20, 0.85)";
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(gx + 28, gy + 22);
        ctx.lineTo(gx + cW - 28, gy + cH - 22);
        ctx.moveTo(gx + cW - 28, gy + 22);
        ctx.lineTo(gx + 28, gy + cH - 22);
        ctx.stroke();
      }
    }

    // 6 Hand-Sketched Shape Figures (3x2 grid)
    ctx.font = '600 26px Georgia, "Times New Roman", serif';
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(68, 56, 44, 0.74)";
    ctx.fillText(tr("lobby.skinShapeCaps", "ФОРМА ФИГУРЫ"), 148, 836);

    const sStartX = 148;
    const sStartY = 870;
    const sW = 228;
    const sH = 176;
    const sGapX = 26;
    const sGapY = 24;

    for (let i = 0; i < shapes.length; i++) {
      const shp = shapes[i];
      const gx = sStartX + (i % 3) * (sW + sGapX);
      const gy = sStartY + Math.floor(i / 3) * (sH + sGapY);
      const taken = takenCheck(curColor, shp.id);
      const selected = curShape === shp.id;
      const hovered = !taken && state.hovered === `skin-shape-${i}`;

      if (selected || hovered) {
        drawHatchFill(ctx, gx, gy, sW, sH, 16, selected ? 0.11 : 0.06, selected ? 0.14 : 0.08, selected ? 14 : 20);
      }

      ctx.save();
      if (taken) ctx.globalAlpha = 0.30;
      ctx.strokeStyle = selected
        ? "rgba(24, 18, 14, 0.90)"
        : hovered
        ? "rgba(38, 30, 24, 0.65)"
        : "rgba(46, 36, 28, 0.32)";
      ctx.lineWidth = selected ? 3.8 : 2.2;
      ctx.beginPath();
      ctx.roundRect(gx + 1, gy + 1, sW - 2, sH - 2, 16);
      ctx.stroke();

      drawPencilFigure(ctx, shp.id, curColor, gx + sW * 0.5, gy + 72, 34);

      ctx.font = `${selected ? "700" : "600"} 26px Georgia, "Times New Roman", serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(28, 22, 17, 0.90)";
      ctx.fillText(isUiEn() ? (shp.nameEn || shp.name) : shp.name, gx + sW * 0.5, gy + 142);
      ctx.restore();

      if (taken) {
        ctx.font = '700 22px Georgia, "Times New Roman", serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#93231f";
        ctx.fillText(tr("lobby.taken", "Занято"), gx + sW * 0.5, gy + 142);
      }
    }

    if (state.skinError) {
      ctx.font = '600 26px Georgia, "Times New Roman", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#93231f";
      ctx.fillText(state.skinError, 516, 1286);
    }
  }

  function createDeskTexture() {
    const w = 1024;
    const h = 1024;
    const c = createCanvas(w, h);
    const ctx = c.getContext("2d");
    const rand = mulberry32(909);

    const g = ctx.createRadialGradient(w * 0.54, h * 0.44, 60, w * 0.5, h * 0.5, w * 0.74);
    g.addColorStop(0, "#dfd4c1");
    g.addColorStop(0.55, "#cbbba2");
    g.addColorStop(1, "#ad9b80");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (let y = 0; y < h; y += 2) {
      const wave = Math.sin(y * 0.045) * 0.5 + Math.sin(y * 0.13) * 0.3;
      const alpha = 0.025 + Math.abs(wave) * 0.032;
      ctx.fillStyle = wave > 0 ? `rgba(98, 76, 52, ${alpha.toFixed(3)})` : `rgba(255, 248, 236, ${alpha.toFixed(3)})`;
      ctx.fillRect(0, y, w, 2);
    }

    for (let i = 0; i < 420; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const len = 60 + rand() * 240;
      ctx.strokeStyle = rand() > 0.5 ? "rgba(110, 86, 60, 0.032)" : "rgba(255, 250, 240, 0.035)";
      ctx.lineWidth = 1 + rand() * 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + len * 0.33, y + (rand() - 0.5) * 4, x + len * 0.66, y + (rand() - 0.5) * 4, x + len, y);
      ctx.stroke();
    }
    ctx.restore();
    return c;
  }

  function createAllTextures(options = {}) {
    const drawBackArrow = Boolean(options.drawBackArrow);

    const fillerFrontParagraphs = [
      "Записи на первых страницах хранят короткие заметки о дороге, тихих вечерах за деревянной партой и тёплом свете настольной лампы.",
      "Линии ложатся ровно одна за другой, оставляя место для новых глав, рисунков на полях и неожиданных открытий.",
      "Когда ветер трогает занавески у окна, бумага отвечает лёгким шелестом, будто приглашая перелистнуть дальше — к самой середине книги.",
      "На следующих листах ещё много пустого пространства, где каждая новая история только ждёт своего начала."
    ];

    const fillerBackParagraphs = [
      "Утренние заметки и наброски: несколько строчек о старом саде, узкой тропинке у реки и спокойных летних днях.",
      "Аккуратно прочерченные строки помогают сохранить порядок мыслей, а тонкие пометки карандашом напоминают о важных мелочах.",
      "Листы пролистываются один за другим, открывая чистый разворот в самой середине тома — готовый к новой игре и новым записям."
    ];

    return {
      frontCover: createFrontCoverTexture(),
      backCover: createBackCoverTexture(),
      spine: createSpineTexture(),
      endpaper: createEndpaperTexture(),
      pageEdge: createPageEdgeTexture(),
      desk: createDeskTexture(),
      pageLeftMiddle: createBlankPageTexture({ side: "left", seed: 711, drawBackArrow }),
      pageRightMiddle: createBlankPageTexture({ side: "right", seed: 712, drawBackArrow: false }),
      pageFanFront: createLinedWrittenPageTexture({
        side: "right",
        seed: 713,
        pageNum: 87,
        paragraphs: fillerFrontParagraphs,
      }),
      pageFanBack: createLinedWrittenPageTexture({
        side: "left",
        seed: 714,
        pageNum: 88,
        paragraphs: fillerBackParagraphs,
      }),
    };
  }

  global.BookTextures = {
    createAllTextures,
    createBlankPageTexture,
    createSetupLeftPageTexture,
    createSetupRightPageTexture,
    createLobbyLeftPageTexture,
    createLobbyRightPageTexture,
    computeLobbyLeftLayout,
    LOBBY_LEFT_CLIP,
  };
})(window);
