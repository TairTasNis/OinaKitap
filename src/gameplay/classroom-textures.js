/**
 * Procedural Canvas 2D textures for the 3D OinaKitap Classroom:
 *  - Sage-green wooden school desktop
 *  - Warm oak wood (desk trim, chairs, floorboards)
 *  - Dark-green classroom chalkboard with chalk sketches & chemistry formulas
 *  - Warm plaster classroom wall + wainscoting
 *  - Open book pages & burgundy cloth cover
 */

import { stripVowelsFromText } from "./modifiers.js";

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

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function createDeskTopTexture() {
  const w = 512, h = 512;
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d");
  const rand = mulberry32(11);

  // Sage-green painted wooden desktop matching menu-bg.jpg
  const g = ctx.createRadialGradient(w * 0.68, h * 0.36, 30, w * 0.5, h * 0.5, w * 0.72);
  g.addColorStop(0, "#9ab590");
  g.addColorStop(0.55, "#83a17d");
  g.addColorStop(1, "#6f8d6a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal painted wood grain
  for (let y = 0; y < h; y += 2) {
    const wave = Math.sin(y * 0.08) * 0.5 + Math.sin(y * 0.21) * 0.35;
    ctx.fillStyle = wave > 0 ? "rgba(255,255,240,0.032)" : "rgba(24,42,24,0.042)";
    ctx.fillRect(0, y, w, 2);
  }
  for (let i = 0; i < 240; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 30 + rand() * 140;
    ctx.strokeStyle = rand() > 0.5 ? "rgba(25,44,24,0.05)" : "rgba(240,250,235,0.045)";
    ctx.lineWidth = 1 + rand();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (rand() - 0.5) * 3);
    ctx.stroke();
  }
  return c;
}

function createWoodTexture(baseHexA, baseHexB, seed = 22) {
  const w = 512, h = 512;
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d");
  const rand = mulberry32(seed);

  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, baseHexA);
  g.addColorStop(1, baseHexB);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  for (let y = 0; y < h; y += 3) {
    const v = Math.sin(y * 0.09) * 0.5 + Math.sin(y * 0.27) * 0.3;
    ctx.fillStyle = v > 0 ? "rgba(255,244,220,0.045)" : "rgba(56,34,16,0.065)";
    ctx.fillRect(0, y, w, 2.5);
  }
  for (let i = 0; i < 180; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 50 + rand() * 190;
    ctx.strokeStyle = rand() > 0.5 ? "rgba(62,36,16,0.075)" : "rgba(255,242,215,0.04)";
    ctx.lineWidth = 1 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + len * 0.4, y + (rand() - 0.5) * 6, x + len * 0.7, y + (rand() - 0.5) * 6, x + len, y);
    ctx.stroke();
  }
  return c;
}

function createFloorPlanksTexture() {
  const w = 512, h = 512;
  const c = createWoodTexture("#9e7952", "#86623e", 33);
  const ctx = c.getContext("2d");
  const rand = mulberry32(34);

  // Floorboard plank seams
  const plankH = 64;
  ctx.strokeStyle = "rgba(42, 24, 10, 0.36)";
  ctx.lineWidth = 2;
  for (let y = 0; y < h; y += plankH) {
    ctx.fillStyle = `rgba(38, 22, 8, ${(rand() * 0.08).toFixed(3)})`;
    ctx.fillRect(0, y, w, plankH);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();

    // Vertical plank butt joint
    const jx = Math.floor(rand() * w);
    ctx.beginPath();
    ctx.moveTo(jx, y);
    ctx.lineTo(jx, y + plankH);
    ctx.stroke();
  }
  return c;
}

let chalkboardBaseCache = null;

function getChalkboardBase() {
  if (chalkboardBaseCache) return chalkboardBaseCache;
  const w = 1024, h = 512;
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d");
  const rand = mulberry32(44);

  // Classic deep slate-green classroom blackboard
  const g = ctx.createRadialGradient(w * 0.5, h * 0.46, 50, w * 0.5, h * 0.5, w * 0.68);
  g.addColorStop(0, "#294438");
  g.addColorStop(0.65, "#1f372d");
  g.addColorStop(1, "#162a22");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Subtle wiped-chalk dust smudges
  for (let i = 0; i < 42; i++) {
    const x = 60 + rand() * (w - 120);
    const y = 50 + rand() * (h - 100);
    const r = 35 + rand() * 85;
    const cg = ctx.createRadialGradient(x, y, 4, x, y, r);
    cg.addColorStop(0, "rgba(235, 242, 232, 0.036)");
    cg.addColorStop(1, "rgba(235, 242, 232, 0)");
    ctx.fillStyle = cg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  chalkboardBaseCache = c;
  return c;
}

/**
 * Рисует на 3D-доске в классе текущий раунд (чтение факта -> тест)
 * и активные модификаторы (блок модификаторов НЕ рисуется, если их нет).
 */
export function renderChalkboardCanvas(canvas, { roundNumber = 1, stageLabel = "", modifiers = [] } = {}) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(getChalkboardBase(), 0, 0);

  const activeMods = Array.isArray(modifiers) ? modifiers.filter(Boolean) : [];
  const hasMods = activeMods.length > 0;

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineCap = "round";

  const titleY = hasMods ? 132 : 210;
  const titleText = `Раунд ${roundNumber}`;

  // White chalk heading "Раунд 1"
  ctx.fillStyle = "rgba(246, 244, 234, 0.92)";
  ctx.font = '700 84px Georgia, "Times New Roman", serif';
  ctx.fillText(titleText, w * 0.5, titleY);

  // Hand-drawn chalk underline
  const tw = ctx.measureText(titleText).width;
  ctx.strokeStyle = "rgba(244, 242, 230, 0.68)";
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(w * 0.5 - tw * 0.52, titleY + 50);
  ctx.quadraticCurveTo(w * 0.5, titleY + 44, w * 0.5 + tw * 0.52, titleY + 52);
  ctx.stroke();

  // Subtle stage label (e.g. "Чтение факта" / "Тест · Вопрос 1 / 3")
  if (stageLabel) {
    ctx.fillStyle = "rgba(232, 234, 220, 0.78)";
    ctx.font = 'italic 36px Georgia, "Times New Roman", serif';
    ctx.fillText(stageLabel, w * 0.5, titleY + 96);
  }

  // Модификаторы рисуются ТОЛЬКО если они есть!
  if (hasMods) {
    const modStartY = stageLabel ? 298 : 264;
    ctx.fillStyle = "rgba(244, 234, 196, 0.88)";
    ctx.font = '700 32px Georgia, "Times New Roman", serif';
    ctx.fillText("Модификаторы:", w * 0.5, modStartY);

    ctx.fillStyle = "rgba(240, 242, 232, 0.84)";
    ctx.font = '400 28px Georgia, "Times New Roman", serif';
    const maxShow = Math.min(4, activeMods.length);
    for (let i = 0; i < maxShow; i++) {
      const m = activeMods[i];
      const text = typeof m === "string" ? m : m.name || m.title || "";
      if (text) {
        ctx.fillText(`• ${text}`, w * 0.5, modStartY + 46 + i * 38);
      }
    }
  }

  ctx.restore();
}

function createChalkboardTexture() {
  const c = makeCanvas(1024, 512);
  renderChalkboardCanvas(c, { roundNumber: 1, stageLabel: "", modifiers: [] });
  return c;
}

function createWallTexture() {
  const w = 512, h = 512;
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d");
  const rand = mulberry32(55);

  // Warm cream upper classroom wall + muted sage-olive lower wainscoting!
  const splitY = Math.floor(h * 0.62);
  const upG = ctx.createLinearGradient(0, 0, 0, splitY);
  upG.addColorStop(0, "#ede4d0");
  upG.addColorStop(1, "#e2d6be");
  ctx.fillStyle = upG;
  ctx.fillRect(0, 0, w, splitY);

  const lowG = ctx.createLinearGradient(0, splitY, 0, h);
  lowG.addColorStop(0, "#9eb092");
  lowG.addColorStop(1, "#85997b");
  ctx.fillStyle = lowG;
  ctx.fillRect(0, splitY, w, h - splitY);

  // Wooden dado rail between upper & lower wall
  ctx.fillStyle = "#b0895c";
  ctx.fillRect(0, splitY - 6, w, 14);
  ctx.fillStyle = "rgba(42, 24, 10, 0.25)";
  ctx.fillRect(0, splitY + 8, w, 4);

  // Subtle plaster grain
  for (let i = 0; i < 1600; i++) {
    const x = rand() * w;
    const y = rand() * h;
    ctx.fillStyle = rand() > 0.5 ? "rgba(95,80,58,0.035)" : "rgba(255,252,244,0.045)";
    ctx.fillRect(x, y, 2, 2);
  }
  return c;
}

const PAGE_W = 768;
const PAGE_H = 1152;
const CHEAT_W = 768;
const CHEAT_H = 512;
const notebookBaseCache = {};

export const QUIZ_OPTION_UV = [0, 1, 2, 3].map((i) => {
  const y0 = 368 + i * (152 + 16);
  return {
    u0: 64 / PAGE_W,
    v0: y0 / PAGE_H,
    u1: (64 + 602) / PAGE_W,
    v1: (y0 + 152) / PAGE_H,
  };
});

function getNotebookPaperBase(side) {
  if (notebookBaseCache[side]) return notebookBaseCache[side];
  const w = PAGE_W;
  const h = PAGE_H;
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d");
  const rand = mulberry32(side === "left" ? 66 : 67);

  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#f9f3e6");
  g.addColorStop(1, "#efe5d1");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Subtle paper fiber grain (cached once!)
  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(140,118,86,0.04)" : "rgba(255,253,248,0.06)";
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }

  // Spine gutter shadow
  const isLeft = side === "left";
  const gw = 104;
  const gx0 = isLeft ? w - gw : 0;
  const gx1 = isLeft ? w : gw;
  const gg = ctx.createLinearGradient(gx0, 0, gx1, 0);
  if (isLeft) {
    gg.addColorStop(0, "rgba(45,32,18,0)");
    gg.addColorStop(1, "rgba(42,30,16,0.24)");
  } else {
    gg.addColorStop(0, "rgba(42,30,16,0.24)");
    gg.addColorStop(1, "rgba(45,32,18,0)");
  }
  ctx.fillStyle = gg;
  ctx.fillRect(gx0, 0, gw, h);

  notebookBaseCache[side] = c;
  return c;
}

function wrapTextLines(ctx, text, maxWidth) {
  const paragraphs = String(text || "").split(/\n+/);
  const lines = [];
  for (let p = 0; p < paragraphs.length; p++) {
    const words = paragraphs[p].trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let cur = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${cur} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        cur = candidate;
      } else {
        lines.push(cur);
        cur = words[i];
      }
    }
    lines.push(cur);
    if (p < paragraphs.length - 1) {
      lines.push(""); // paragraph gap
    }
  }
  return lines;
}

/**
 * Автоматически подбирает оптимальный размер шрифта и межстрочный интервал,
 * чтобы факт любой длины красиво и полностью помещался на 2 страницы тетради.
 */
function fitFactAcrossTwoPages(ctx, text, maxWidth, leftBodyH, rightBodyH) {
  let chosen = null;
  for (let fontSize = 36; fontSize >= 18; fontSize -= 1) {
    ctx.font = `400 ${fontSize}px Georgia, "Times New Roman", serif`;
    const lineH = Math.round(fontSize * 1.48);
    const lines = wrapTextLines(ctx, text, maxWidth);
    const leftCap = Math.max(1, Math.floor(leftBodyH / lineH));
    const rightCap = Math.max(1, Math.floor(rightBodyH / lineH));

    if (lines.length <= leftCap + rightCap) {
      chosen = { fontSize, lineH, lines, leftCap, rightCap };
      break;
    }
  }

  if (!chosen) {
    const fontSize = 18;
    ctx.font = `400 ${fontSize}px Georgia, "Times New Roman", serif`;
    const lineH = Math.round(fontSize * 1.42);
    const lines = wrapTextLines(ctx, text, maxWidth);
    const leftCap = Math.max(1, Math.floor(leftBodyH / lineH));
    const rightCap = Math.max(1, Math.floor(rightBodyH / lineH));
    chosen = { fontSize, lineH, lines: lines.slice(0, leftCap + rightCap), leftCap, rightCap };
  }

  const { lines, leftCap, rightCap } = chosen;
  let splitIdx;
  if (lines.length <= 5) {
    splitIdx = lines.length;
  } else {
    // Равномерно распределяем строки между левой и правой страницей,
    // чтобы обе страницы выглядели гармонично заполненными
    const minLeft = Math.max(1, lines.length - rightCap);
    const balanced = Math.ceil(lines.length * 0.48);
    splitIdx = Math.min(leftCap, Math.max(minLeft, balanced));
  }

  return {
    fontSize: chosen.fontSize,
    lineH: chosen.lineH,
    leftLines: lines.slice(0, splitIdx),
    rightLines: lines.slice(splitIdx),
  };
}

function drawRuledLines(ctx, x0, x1, startY, endY, stepY) {
  ctx.save();
  ctx.strokeStyle = "rgba(116, 98, 76, 0.16)";
  ctx.lineWidth = 1.4;
  for (let y = startY; y <= endY; y += stepY) {
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAvatarShapeWithEyes(ctx, shape, color, cx, cy, r) {
  ctx.save();
  ctx.fillStyle = color || "#c43e3a";
  ctx.strokeStyle = "rgba(28, 22, 16, 0.85)";
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  ctx.beginPath();
  if (shape === "square") {
    ctx.roundRect(cx - r * 0.86, cy - r * 0.86, r * 1.72, r * 1.72, r * 0.18);
  } else if (shape === "triangle") {
    ctx.moveTo(cx, cy - r * 1.02);
    ctx.lineTo(cx + r * 0.98, cy + r * 0.84);
    ctx.lineTo(cx - r * 0.98, cy + r * 0.84);
    ctx.closePath();
  } else if (shape === "diamond") {
    ctx.moveTo(cx, cy - r * 1.06);
    ctx.lineTo(cx + r * 0.98, cy);
    ctx.lineTo(cx, cy + r * 1.06);
    ctx.lineTo(cx - r * 0.98, cy);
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
      const px = cx + Math.cos(ang) * r * 1.0;
      const py = cy + Math.sin(ang) * r * 1.0;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else {
    ctx.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  // Mini expressive eyes matching the 3D characters
  const eyeY = shape === "triangle" ? cy + r * 0.16 : cy - r * 0.06;
  const eyeDX = r * 0.30;
  for (const dir of [-1, 1]) {
    ctx.fillStyle = "#faf8f2";
    ctx.beginPath();
    ctx.ellipse(cx + dir * eyeDX, eyeY, r * 0.20, r * 0.23, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#171412";
    ctx.beginPath();
    ctx.arc(cx + dir * eyeDX, eyeY, r * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function fitTextInBox(ctx, text, maxW, maxH, maxFont, minFont, weight = "400") {
  for (let fs = maxFont; fs >= minFont; fs -= 1) {
    ctx.font = `${weight} ${fs}px Georgia, "Times New Roman", serif`;
    const lh = Math.round(fs * 1.34);
    const lines = wrapTextLines(ctx, text, maxW);
    if (lines.length * lh <= maxH) {
      return { fontSize: fs, lineH: lh, lines };
    }
  }
  ctx.font = `${weight} ${minFont}px Georgia, "Times New Roman", serif`;
  const lh = Math.round(minFont * 1.28);
  const maxLines = Math.max(1, Math.floor(maxH / lh));
  return { fontSize: minFont, lineH: lh, lines: wrapTextLines(ctx, text, maxW).slice(0, maxLines) };
}

function drawCoffeeStain(ctx, cx, cy, rx, ry, seed = 1) {
  const rand = mulberry32(seed);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rand() - 0.5) * 0.7);

  // Irregular dark espresso blotch opaque enough to obscure 1–2 words beneath!
  const pts = 18;
  ctx.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const wobble = 0.84 + rand() * 0.30;
    const px = Math.cos(a) * rx * wobble;
    const py = Math.sin(a) * ry * wobble;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  const grad = ctx.createRadialGradient(-rx * 0.15, -ry * 0.12, rx * 0.08, 0, 0, Math.max(rx, ry) * 1.1);
  grad.addColorStop(0, "rgba(72, 41, 20, 0.94)");
  grad.addColorStop(0.68, "rgba(86, 48, 22, 0.90)");
  grad.addColorStop(0.92, "rgba(58, 30, 12, 0.96)");
  grad.addColorStop(1, "rgba(110, 68, 34, 0.45)");
  ctx.fillStyle = grad;
  ctx.fill();

  // Dried coffee rim ring
  ctx.strokeStyle = "rgba(52, 26, 10, 0.75)";
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Tiny nearby coffee droplets
  for (let d = 0; d < 6; d++) {
    const da = rand() * Math.PI * 2;
    const dist = Math.max(rx, ry) * (1.1 + rand() * 0.55);
    const dr = 3 + rand() * 7;
    ctx.fillStyle = `rgba(76, 42, 18, ${(0.55 + rand() * 0.35).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(Math.cos(da) * dist, Math.sin(da) * dist, dr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawLeaderboardOnRightPage(rCtx, leaderboard = [], selfId = null, hideScores = false) {
  const rMarginL = 102;
  const rMarginR = 64;
  const textW = PAGE_W - rMarginL - rMarginR;

  // Running top header
  rCtx.save();
  rCtx.fillStyle = "rgba(72, 58, 44, 0.64)";
  rCtx.font = 'italic 22px Georgia, "Times New Roman", serif';
  rCtx.textAlign = "right";
  rCtx.textBaseline = "middle";
  rCtx.fillText("Топ-6 участников", PAGE_W - rMarginR, 64);
  rCtx.strokeStyle = "rgba(72, 58, 44, 0.22)";
  rCtx.lineWidth = 1.6;
  rCtx.beginPath();
  rCtx.moveTo(rMarginL, 92);
  rCtx.lineTo(PAGE_W - rMarginR, 92);
  rCtx.stroke();

  // Main heading "Лидерборд"
  rCtx.fillStyle = "rgba(28, 21, 16, 0.94)";
  rCtx.font = '700 44px Georgia, "Times New Roman", serif';
  rCtx.textAlign = "left";
  rCtx.fillText("Лидерборд", rMarginL, 144);
  const hw = rCtx.measureText("Лидерборд").width;
  rCtx.strokeStyle = "rgba(136, 44, 34, 0.72)";
  rCtx.lineWidth = 3.0;
  rCtx.lineCap = "round";
  rCtx.beginPath();
  rCtx.moveTo(rMarginL - 2, 172);
  rCtx.quadraticCurveTo(rMarginL + hw * 0.5, 167, rMarginL + hw + 6, 173);
  rCtx.stroke();

  const topSix = (leaderboard || []).slice(0, 6);
  const rowX = rMarginL;
  const rowW = textW;
  const rowStartY = 208;
  const rowH = 118;
  const rowGap = 16;

  if (topSix.length === 0) {
    rCtx.fillStyle = "rgba(72, 58, 44, 0.62)";
    rCtx.font = 'italic 26px Georgia, "Times New Roman", serif';
    rCtx.textAlign = "center";
    rCtx.fillText("Нет участников", rowX + rowW * 0.5, 420);
    rCtx.restore();
    return;
  }

  for (let i = 0; i < topSix.length; i++) {
    const p = topSix[i];
    const ry = rowStartY + i * (rowH + rowGap);
    const isSelf = Boolean(selfId && p.id === selfId);
    const isFirst = i === 0 && (p.score || 0) > 0;

    // Row card background
    rCtx.fillStyle = isFirst
      ? "rgba(202, 152, 46, 0.13)"
      : isSelf
      ? "rgba(56, 94, 58, 0.10)"
      : "rgba(42, 34, 24, 0.04)";
    rCtx.beginPath();
    rCtx.roundRect(rowX, ry, rowW, rowH, 14);
    rCtx.fill();

    rCtx.strokeStyle = isSelf
      ? "rgba(44, 82, 48, 0.62)"
      : isFirst
      ? "rgba(176, 126, 30, 0.58)"
      : "rgba(56, 45, 35, 0.28)";
    rCtx.lineWidth = isSelf || isFirst ? 2.6 : 1.8;
    rCtx.beginPath();
    rCtx.roundRect(rowX + 1, ry + 1, rowW - 2, rowH - 2, 14);
    rCtx.stroke();

    const cy = ry + rowH * 0.5;

    // Rank number (leftmost)
    rCtx.fillStyle = isFirst ? "#9b6c14" : "rgba(56, 45, 35, 0.72)";
    rCtx.font = '700 28px Georgia, "Times New Roman", serif';
    rCtx.textAlign = "center";
    rCtx.textBaseline = "middle";
    rCtx.fillText(`${i + 1}`, rowX + 26, cy);

    // Player Avatar (left: shape + color + eyes!)
    drawAvatarShapeWithEyes(rCtx, p.shape || "circle", p.color || "#c43e3a", rowX + 84, cy, 27);

    // Score on the right (masked with "???" during "Кот в мешке" modifier!)
    const scoreStr = hideScores ? "???" : String(Math.round(p.score || 0));
    rCtx.fillStyle = hideScores ? "rgba(116, 76, 26, 0.90)" : "rgba(28, 21, 16, 0.94)";
    rCtx.font = '700 34px Georgia, "Times New Roman", serif';
    rCtx.textAlign = "right";
    rCtx.textBaseline = "middle";
    rCtx.fillText(scoreStr, rowX + rowW - 22, cy - 10);

    rCtx.fillStyle = "rgba(74, 60, 46, 0.64)";
    rCtx.font = 'italic 18px Georgia, "Times New Roman", serif';
    rCtx.fillText(hideScores ? "скрыто" : "очков", rowX + rowW - 22, cy + 20);

    // Nickname in the middle (clipped cleanly before score column)
    const nameX = rowX + 128;
    const scoreColW = Math.max(96, rCtx.measureText(scoreStr).width + 46);
    const maxNameW = Math.max(120, rowW - 128 - scoreColW);

    rCtx.save();
    rCtx.beginPath();
    rCtx.rect(nameX, ry, maxNameW, rowH);
    rCtx.clip();
    rCtx.fillStyle = "rgba(26, 20, 15, 0.94)";
    rCtx.font = `${isSelf ? "700" : "600"} 28px Georgia, "Times New Roman", serif`;
    rCtx.textAlign = "left";
    rCtx.textBaseline = "middle";
    const displayName = (p.name || "Игрок").slice(0, 18);
    rCtx.fillText(displayName, nameX, isSelf ? cy - 11 : cy);
    if (isSelf) {
      rCtx.fillStyle = "rgba(44, 86, 48, 0.80)";
      rCtx.font = 'italic 20px Georgia, "Times New Roman", serif';
      rCtx.fillText("(вы)", nameX, cy + 19);
    }
    rCtx.restore();
  }

  rCtx.restore();
}

function drawQuizQuestionOnLeftPage(lCtx, opts) {
  const lMarginL = 64;
  const lMarginR = 102;
  const textW = PAGE_W - lMarginL - lMarginR; // 602
  const qIndex = opts.questionIndex ?? 0;
  const totalQ = opts.totalQuestions ?? 3;
  const question = opts.question || { prompt: "", options: [], correctIndex: 0 };
  const hovered = opts.hoveredOption ?? -1;
  const selected = opts.selectedOption ?? null;
  const reveal = Boolean(opts.revealAnswer);
  const locked = selected !== null && !reveal;
  const earned = opts.lastEarnedPoints ?? 0;
  const hideScores = Boolean(opts.hideScores);
  const answeredCount = opts.answeredCount ?? 0;
  const totalPlayers = opts.totalPlayers ?? 1;

  // Top question counter (+ subtle Trap Question tag if isTrap!)
  lCtx.save();
  lCtx.fillStyle = "rgba(136, 44, 34, 0.88)";
  lCtx.font = '700 24px Georgia, "Times New Roman", serif';
  lCtx.textAlign = "right";
  lCtx.textBaseline = "middle";
  const qHdr = question.isTrap
    ? `⚠ Ловушка · Вопрос ${qIndex + 1} / ${totalQ}`
    : `Вопрос ${qIndex + 1} / ${totalQ}`;
  lCtx.fillText(qHdr, PAGE_W - lMarginR, 64);

  // Auto-fitted Question Prompt inside y = 114 .. 346 (height 232)
  const promptFit = fitTextInBox(lCtx, question.prompt || "", textW, 224, 29, 20, "700");
  const totalPromptH = promptFit.lines.length * promptFit.lineH;
  const promptStartY = 122 + Math.max(0, (220 - totalPromptH) * 0.42);

  lCtx.fillStyle = "rgba(24, 18, 14, 0.95)";
  lCtx.font = `700 ${promptFit.fontSize}px Georgia, "Times New Roman", serif`;
  lCtx.textAlign = "left";
  lCtx.textBaseline = "top";
  for (let i = 0; i < promptFit.lines.length; i++) {
    lCtx.fillText(promptFit.lines[i], lMarginL, promptStartY + i * promptFit.lineH);
  }

  // 4 Answer Option Cards (A, B, C, D) matching QUIZ_OPTION_UV!
  const letters = ["A", "B", "C", "D"];
  const optX = 64;
  const optW = 602;
  const optStartY = 368;
  const optH = 152;
  const optGap = 16;

  for (let i = 0; i < 4; i++) {
    const oy = optStartY + i * (optH + optGap);
    const optText = question.options?.[i] || "";
    const isCorrect = i === question.correctIndex;
    const isSelected = selected === i;
    const isHover = !reveal && !locked && hovered === i;

    let bg = "rgba(42, 34, 24, 0.035)";
    let border = "rgba(56, 45, 35, 0.36)";
    let lw = 2.0;
    let badgeBg = "rgba(42, 34, 24, 0.08)";
    let badgeCol = "rgba(32, 24, 18, 0.90)";

    if (reveal) {
      if (isCorrect) {
        bg = "rgba(42, 128, 68, 0.17)";
        border = "rgba(34, 112, 58, 0.92)";
        lw = 3.2;
        badgeBg = "#277440";
        badgeCol = "#faf6ec";
      } else if (isSelected) {
        bg = "rgba(166, 44, 38, 0.17)";
        border = "rgba(154, 36, 32, 0.92)";
        lw = 3.2;
        badgeBg = "#9e2620";
        badgeCol = "#faf6ec";
      }
    } else if (locked && isSelected) {
      bg = "rgba(176, 128, 42, 0.15)";
      border = "rgba(146, 98, 22, 0.88)";
      lw = 3.2;
      badgeBg = "#9c6a18";
      badgeCol = "#faf6ec";
    } else if (isHover) {
      bg = "rgba(48, 38, 28, 0.10)";
      border = "rgba(30, 22, 16, 0.82)";
      lw = 2.8;
      badgeBg = "rgba(36, 28, 22, 0.85)";
      badgeCol = "#faf4e6";
    }

    lCtx.fillStyle = bg;
    lCtx.beginPath();
    lCtx.roundRect(optX, oy, optW, optH, 14);
    lCtx.fill();

    lCtx.strokeStyle = border;
    lCtx.lineWidth = lw;
    lCtx.beginPath();
    lCtx.roundRect(optX + 1, oy + 1, optW - 2, optH - 2, 14);
    lCtx.stroke();

    // Letter Circle Badge (A/B/C/D)
    const bcx = optX + 36;
    const bcy = oy + optH * 0.5;
    lCtx.fillStyle = badgeBg;
    lCtx.beginPath();
    lCtx.arc(bcx, bcy, 22, 0, Math.PI * 2);
    lCtx.fill();
    lCtx.strokeStyle = border;
    lCtx.lineWidth = 2.0;
    lCtx.stroke();

    lCtx.fillStyle = badgeCol;
    lCtx.font = '700 24px Georgia, "Times New Roman", serif';
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillText(letters[i], bcx, bcy + 1);

    // Option text auto-fitted inside the card
    const optTextX = optX + 74;
    const optTextW = optW - 92 - (reveal && isSelected && isCorrect && earned > 0 ? 78 : 0);
    const fit = fitTextInBox(lCtx, optText, optTextW, optH - 22, 23, 17, "400");
    const blockH = fit.lines.length * fit.lineH;
    const ty0 = oy + (optH - blockH) * 0.5;

    lCtx.fillStyle = "rgba(26, 20, 15, 0.92)";
    lCtx.font = `400 ${fit.fontSize}px Georgia, "Times New Roman", serif`;
    lCtx.textAlign = "left";
    lCtx.textBaseline = "top";
    for (let li = 0; li < fit.lines.length; li++) {
      lCtx.fillText(fit.lines[li], optTextX, ty0 + li * fit.lineH);
    }

    // Earned points pill (+88 or "+?" in Кот в мешке) when player answered correctly and results are revealed!
    if (reveal && isSelected && isCorrect && (earned > 0 || hideScores)) {
      const px = optX + optW - 88;
      const py = oy + optH * 0.5 - 20;
      lCtx.fillStyle = hideScores ? "#8c5c18" : "#277440";
      lCtx.beginPath();
      lCtx.roundRect(px, py, 76, 40, 12);
      lCtx.fill();
      lCtx.fillStyle = "#faf6ec";
      lCtx.font = '700 22px Georgia, "Times New Roman", serif';
      lCtx.textAlign = "center";
      lCtx.textBaseline = "middle";
      lCtx.fillText(hideScores ? "+???" : `+${earned}`, px + 38, py + 21);
    }
  }

  // Bottom status line: waiting for other players vs revealed feedback
  if (locked) {
    lCtx.fillStyle = "rgba(128, 86, 22, 0.92)";
    lCtx.font = 'italic 23px Georgia, "Times New Roman", serif';
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillText(
      `Ответ принят · ждём остальных (${answeredCount}/${totalPlayers})…`,
      optX + optW * 0.5,
      1054
    );
  } else if (reveal) {
    const isRight = selected === question.correctIndex;
    lCtx.fillStyle = isRight ? "#226838" : "#982420";
    lCtx.font = 'italic 24px Georgia, "Times New Roman", serif';
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    const statusText = isRight
      ? hideScores
        ? "Верно! Очки скрыты до финала (Кот в мешке)"
        : `Верно! +${earned} очков`
      : earned < 0
      ? `Неверно! ${earned} очков`
      : selected === null || selected < 0
      ? "Время на вопрос вышло (0 очков)"
      : "Неверно (0 очков)";
    lCtx.fillText(statusText, optX + optW * 0.5, 1054);
  }

  lCtx.restore();
}

/**
 * Рендерит сложенную бумажную шпаргалку с текстом факта,
 * которую игрок достаёт из кармана и держит на руке.
 */
export function renderCheatNoteCanvas(canvas, { factNumber = 1, factTitle = "", factText = "" } = {}) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d");
  const rand = mulberry32(808);

  // Slightly crumpled warm notebook paper slip
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#fdf9ee");
  g.addColorStop(0.5, "#f5edd9");
  g.addColorStop(1, "#ece1c8");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Faint squared/lined paper grid (like torn notebook sheet!)
  ctx.strokeStyle = "rgba(86, 128, 178, 0.18)";
  ctx.lineWidth = 1.2;
  for (let y = 36; y < h - 18; y += 28) {
    ctx.beginPath();
    ctx.moveTo(18, y);
    ctx.lineTo(w - 18, y);
    ctx.stroke();
  }
  for (let x = 28; x < w - 18; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 18);
    ctx.lineTo(x, h - 18);
    ctx.stroke();
  }

  // Subtle pocket crease fold shadows across center
  const fg = ctx.createLinearGradient(w * 0.46, 0, w * 0.54, 0);
  fg.addColorStop(0, "rgba(48, 36, 24, 0)");
  fg.addColorStop(0.48, "rgba(48, 36, 24, 0.11)");
  fg.addColorStop(0.52, "rgba(255, 255, 255, 0.22)");
  fg.addColorStop(1, "rgba(48, 36, 24, 0)");
  ctx.fillStyle = fg;
  ctx.fillRect(w * 0.45, 0, w * 0.10, h);

  // Subtle paper dust
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(110,90,65,0.045)" : "rgba(255,253,245,0.06)";
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }

  // Soft ink border near torn edges
  ctx.strokeStyle = "rgba(82, 66, 48, 0.26)";
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Handwritten cheat-sheet header
  ctx.fillStyle = "rgba(148, 38, 32, 0.90)";
  ctx.font = '700 28px Georgia, "Times New Roman", serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const hdr = factTitle ? `Шпаргалка · Факт №${factNumber} (${factTitle})` : `Шпаргалка · Факт №${factNumber}`;
  ctx.fillText(hdr, 34, 42);

  // Auto-fitted full fact text across the cheat sheet!
  const fit = fitTextInBox(ctx, factText || "", w - 68, h - 92, 25, 16, "400");
  ctx.fillStyle = "rgba(24, 28, 52, 0.92)"; // blue-black ballpoint pen ink!
  ctx.font = `400 ${fit.fontSize}px Georgia, "Times New Roman", serif`;
  ctx.textBaseline = "top";
  for (let i = 0; i < fit.lines.length; i++) {
    ctx.fillText(fit.lines[i], 34, 74 + i * fit.lineH);
  }
}

/**
 * Рендерит содержимое 2-страничной 3D-тетради для текущей фазы раунда:
 *  - phase: 'countdown' | 'reading' | 'quiz_ready'
 */
export function renderNotebookSpread(leftCanvas, rightCanvas, opts = {}) {
  const phase = opts.phase || "countdown";
  const bookTitle = opts.bookTitle || "Интересные факты: Химия";
  const factNumber = opts.factNumber ?? 1;
  const factTitle = opts.factTitle || "";
  const factText = opts.factText || "";
  const wordCount = opts.wordCount || 0;

  const lCtx = leftCanvas.getContext("2d");
  const rCtx = rightCanvas.getContext("2d");

  lCtx.drawImage(getNotebookPaperBase("left"), 0, 0);
  rCtx.drawImage(getNotebookPaperBase("right"), 0, 0);

  const lMarginL = 68;
  const lMarginR = 104; // gutter side
  const rMarginL = 104; // gutter side
  const rMarginR = 68;
  const textW = PAGE_W - lMarginL - lMarginR; // 596px

  // Top book header on left page
  lCtx.save();
  lCtx.fillStyle = "rgba(72, 58, 44, 0.68)";
  lCtx.font = 'italic 24px Georgia, "Times New Roman", serif';
  lCtx.textAlign = "left";
  lCtx.textBaseline = "middle";
  lCtx.fillText(bookTitle, lMarginL, 64);

  lCtx.strokeStyle = "rgba(72, 58, 44, 0.22)";
  lCtx.lineWidth = 1.6;
  lCtx.beginPath();
  lCtx.moveTo(lMarginL, 92);
  lCtx.lineTo(PAGE_W - lMarginR, 92);
  lCtx.stroke();
  lCtx.restore();

  // Page numbers at bottom
  lCtx.save();
  lCtx.fillStyle = "rgba(72, 58, 44, 0.56)";
  lCtx.font = '400 22px Georgia, "Times New Roman", serif';
  lCtx.textAlign = "center";
  lCtx.fillText("1", lMarginL + textW * 0.5, PAGE_H - 52);
  lCtx.restore();

  rCtx.save();
  rCtx.fillStyle = "rgba(72, 58, 44, 0.56)";
  rCtx.font = '400 22px Georgia, "Times New Roman", serif';
  rCtx.textAlign = "center";
  rCtx.fillText("2", rMarginL + textW * 0.5, PAGE_H - 52);
  rCtx.restore();

  if (phase === "countdown") {
    drawRuledLines(lCtx, lMarginL, PAGE_W - lMarginR, 152, PAGE_H - 108, 44);
    drawRuledLines(rCtx, rMarginL, PAGE_W - rMarginR, 152, PAGE_H - 108, 44);

    lCtx.save();
    lCtx.fillStyle = "rgba(44, 34, 25, 0.78)";
    lCtx.font = '700 42px Georgia, "Times New Roman", serif';
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillText("Приготовьтесь...", lMarginL + textW * 0.5, PAGE_H * 0.46);
    lCtx.restore();

    rCtx.save();
    rCtx.fillStyle = "rgba(64, 52, 40, 0.62)";
    rCtx.font = 'italic 28px Georgia, "Times New Roman", serif';
    rCtx.textAlign = "center";
    rCtx.textBaseline = "middle";
    rCtx.fillText("Факт появится после отсчёта", rMarginL + textW * 0.5, PAGE_H * 0.46);
    rCtx.restore();
    return;
  }

  if (phase === "quiz") {
    drawQuizQuestionOnLeftPage(lCtx, opts);
    drawLeaderboardOnRightPage(rCtx, opts.leaderboard || [], opts.selfId || null, Boolean(opts.hideScores));
    return;
  }

  if (phase === "round_complete") {
    drawRuledLines(lCtx, lMarginL, PAGE_W - lMarginR, 152, PAGE_H - 108, 44);
    lCtx.save();
    lCtx.fillStyle = "rgba(28, 21, 16, 0.94)";
    lCtx.font = '700 44px Georgia, "Times New Roman", serif';
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillText(`Раунд ${opts.roundNumber || 1} завершён!`, lMarginL + textW * 0.5, 340);

    lCtx.fillStyle = "rgba(56, 44, 32, 0.82)";
    lCtx.font = 'italic 28px Georgia, "Times New Roman", serif';
    lCtx.fillText(
      `Следующий раунд (${(opts.roundNumber || 1) + 1} / ${opts.totalRounds || 7}) начинается…`,
      lMarginL + textW * 0.5,
      430
    );

    if (opts.streakBonusAwarded > 0) {
      lCtx.fillStyle = "#226838";
      lCtx.font = '700 32px Georgia, "Times New Roman", serif';
      lCtx.fillText(`Серия без списывания: +${opts.streakBonusAwarded} очков!`, lMarginL + textW * 0.5, 535);
    } else if (opts.hideScores) {
      lCtx.fillStyle = "#8c5c18";
      lCtx.font = 'italic 26px Georgia, "Times New Roman", serif';
      lCtx.fillText("Очки этого раунда спрятаны в «Коте в мешке»!", lMarginL + textW * 0.5, 535);
    }
    lCtx.restore();

    drawLeaderboardOnRightPage(rCtx, opts.leaderboard || [], opts.selfId || null, Boolean(opts.hideScores));
    return;
  }

  if (phase === "quiz_results") {
    drawRuledLines(lCtx, lMarginL, PAGE_W - lMarginR, 152, PAGE_H - 108, 44);
    lCtx.save();
    lCtx.fillStyle = "rgba(28, 21, 16, 0.94)";
    lCtx.font = '700 44px Georgia, "Times New Roman", serif';
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillText("Игра завершена!", lMarginL + textW * 0.5, 290);

    lCtx.fillStyle = "#256d3d";
    lCtx.font = '700 72px Georgia, "Times New Roman", serif';
    lCtx.fillText(`${Math.round(opts.selfScore || 0)}`, lMarginL + textW * 0.5, 410);
    lCtx.fillStyle = "rgba(74, 58, 44, 0.78)";
    lCtx.font = 'italic 28px Georgia, "Times New Roman", serif';
    lCtx.fillText("ваши итоговые очки", lMarginL + textW * 0.5, 470);

    if (opts.revealedMysteryBonus > 0) {
      lCtx.fillStyle = "#8c5c18";
      lCtx.font = '700 26px Georgia, "Times New Roman", serif';
      lCtx.fillText(`Из них «Кот в мешке»: +${opts.revealedMysteryBonus}`, lMarginL + textW * 0.5, 530);
    }

    lCtx.fillStyle = "rgba(38, 30, 22, 0.88)";
    lCtx.font = '600 30px Georgia, "Times New Roman", serif';
    lCtx.fillText(
      `Верных ответов: ${opts.correctCount || 0} из ${opts.totalQuestions || 21}`,
      lMarginL + textW * 0.5,
      610
    );

    lCtx.fillStyle = "rgba(74, 58, 44, 0.68)";
    lCtx.font = 'italic 22px Georgia, "Times New Roman", serif';
    lCtx.fillText("Откройте итоги раундов или всю книгу ниже", lMarginL + textW * 0.5, 720);
    lCtx.restore();

    drawLeaderboardOnRightPage(rCtx, opts.leaderboard || [], opts.selfId || null, false);
    return;
  }

  if (phase === "quiz_ready") {
    drawRuledLines(lCtx, lMarginL, PAGE_W - lMarginR, 152, PAGE_H - 108, 44);
    drawRuledLines(rCtx, rMarginL, PAGE_W - rMarginR, 152, PAGE_H - 108, 44);

    lCtx.save();
    lCtx.fillStyle = "rgba(38, 29, 22, 0.86)";
    lCtx.font = '700 46px Georgia, "Times New Roman", serif';
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillText(`Факт №${factNumber}`, lMarginL + textW * 0.5, PAGE_H * 0.41);
    lCtx.font = 'italic 30px Georgia, "Times New Roman", serif';
    lCtx.fillStyle = "rgba(74, 58, 44, 0.76)";
    lCtx.fillText("Время чтения закончилось", lMarginL + textW * 0.5, PAGE_H * 0.50);
    lCtx.restore();

    rCtx.save();
    rCtx.fillStyle = "rgba(38, 29, 22, 0.86)";
    rCtx.font = '700 38px Georgia, "Times New Roman", serif';
    rCtx.textAlign = "center";
    rCtx.textBaseline = "middle";
    rCtx.fillText("Тестовые вопросы", rMarginL + textW * 0.5, PAGE_H * 0.43);
    rCtx.font = 'italic 26px Georgia, "Times New Roman", serif';
    rCtx.fillStyle = "rgba(74, 58, 44, 0.70)";
    rCtx.fillText("Скоро появятся здесь...", rMarginL + textW * 0.5, PAGE_H * 0.51);
    rCtx.restore();
    return;
  }

  // ---- Phase: "reading" — Fact Number + Auto-Fitted Two-Page Fact Text ----
  // Left page fact heading: "Факт №1" + optional subtitle
  lCtx.save();
  lCtx.fillStyle = "rgba(28, 21, 16, 0.94)";
  lCtx.font = '700 48px Georgia, "Times New Roman", serif';
  lCtx.textAlign = "left";
  lCtx.textBaseline = "middle";
  const factHeading = `Факт №${factNumber}`;
  lCtx.fillText(factHeading, lMarginL, 144);

  // Hand-drawn ink underline under "Факт №1"
  const hw = lCtx.measureText(factHeading).width;
  lCtx.strokeStyle = "rgba(136, 44, 34, 0.72)";
  lCtx.lineWidth = 3.2;
  lCtx.lineCap = "round";
  lCtx.beginPath();
  lCtx.moveTo(lMarginL - 2, 174);
  lCtx.quadraticCurveTo(lMarginL + hw * 0.5, 169, lMarginL + hw + 6, 175);
  lCtx.stroke();

  if (factTitle) {
    lCtx.fillStyle = "rgba(64, 50, 38, 0.78)";
    lCtx.font = 'italic 28px Georgia, "Times New Roman", serif';
    lCtx.fillText(factTitle, lMarginL, 214);
  }
  lCtx.restore();

  // Right page subtle running header
  rCtx.save();
  rCtx.fillStyle = "rgba(72, 58, 44, 0.64)";
  rCtx.font = 'italic 24px Georgia, "Times New Roman", serif';
  rCtx.textAlign = "right";
  rCtx.textBaseline = "middle";
  rCtx.fillText(`Факт №${factNumber}`, PAGE_W - rMarginR, 64);

  rCtx.strokeStyle = "rgba(72, 58, 44, 0.22)";
  rCtx.lineWidth = 1.6;
  rCtx.beginPath();
  rCtx.moveTo(rMarginL, 92);
  rCtx.lineTo(PAGE_W - rMarginR, 92);
  rCtx.stroke();
  rCtx.restore();

  const leftStartY = factTitle ? 270 : 232;
  const rightStartY = 152;
  const bottomLimitY = PAGE_H - 110;
  const leftBodyH = bottomLimitY - leftStartY;
  const rightBodyH = bottomLimitY - rightStartY;

  const displayFactText = opts.modifierId === "no_vowels" ? stripVowelsFromText(factText) : factText;
  const layout = fitFactAcrossTwoPages(lCtx, displayFactText, textW, leftBodyH, rightBodyH);

  // Draw notebook lines aligned to exact auto-fitted lineHeight
  drawRuledLines(lCtx, lMarginL, PAGE_W - lMarginR, leftStartY + 10, bottomLimitY, layout.lineH);
  drawRuledLines(rCtx, rMarginL, PAGE_W - rMarginR, rightStartY + 10, bottomLimitY, layout.lineH);

  // Render Left Page lines
  lCtx.save();
  lCtx.fillStyle = "rgba(28, 22, 17, 0.92)";
  lCtx.font = `400 ${layout.fontSize}px Georgia, "Times New Roman", serif`;
  lCtx.textAlign = "left";
  lCtx.textBaseline = "alphabetic";
  for (let i = 0; i < layout.leftLines.length; i++) {
    const line = layout.leftLines[i];
    if (line) {
      lCtx.fillText(line, lMarginL, leftStartY + i * layout.lineH);
    }
  }
  lCtx.restore();

  // Render Right Page lines
  rCtx.save();
  rCtx.fillStyle = "rgba(28, 22, 17, 0.92)";
  rCtx.font = `400 ${layout.fontSize}px Georgia, "Times New Roman", serif`;
  rCtx.textAlign = "left";
  rCtx.textBaseline = "alphabetic";
  for (let i = 0; i < layout.rightLines.length; i++) {
    const line = layout.rightLines[i];
    if (line) {
      rCtx.fillText(line, rMarginL, rightStartY + i * layout.lineH);
    }
  }

  // Модификатор «Пролитый кофе»: клякса закрывает 2–3 случайных слова на страницах учебника
  // (а в шпаргалке под партой текст остаётся чистым!)
  if (opts.modifierId === "coffee_stain") {
    const cSeed = Number(opts.coffeeSeed) || 42;
    const rand = mulberry32(cSeed);
    if (layout.leftLines.length > 2) {
      const li = 1 + Math.floor(rand() * Math.max(1, layout.leftLines.length - 2));
      const sx = lMarginL + 110 + rand() * (textW - 220);
      const sy = leftStartY + li * layout.lineH - layout.fontSize * 0.3;
      drawCoffeeStain(lCtx, sx, sy, 92 + rand() * 32, 46 + rand() * 20, cSeed + 1);
    }
    if (layout.rightLines.length > 2) {
      const ri = 1 + Math.floor(rand() * Math.max(1, layout.rightLines.length - 2));
      const sx = rMarginL + 110 + rand() * (textW - 220);
      const sy = rightStartY + ri * layout.lineH - layout.fontSize * 0.3;
      drawCoffeeStain(rCtx, sx, sy, 90 + rand() * 34, 44 + rand() * 20, cSeed + 7);
    }
  }

  // Subtle footer word-count / reading-speed metadata on right page
  const wpm = opts.readingSpeedWpm || 250;
  if (wordCount > 0) {
    rCtx.fillStyle = "rgba(82, 66, 50, 0.56)";
    rCtx.font = 'italic 20px Georgia, "Times New Roman", serif';
    rCtx.textAlign = "right";
    rCtx.fillText(`${wordCount} сл. · ${wpm} сл/мин`, PAGE_W - rMarginR, PAGE_H - 52);
  }
  rCtx.restore();
}

function createOpenBookPageTexture(side) {
  const c = makeCanvas(PAGE_W, PAGE_H);
  c.getContext("2d").drawImage(getNotebookPaperBase(side), 0, 0);
  return c;
}

export function createClassroomTextures() {
  const pageLeft = createOpenBookPageTexture("left");
  const pageRight = createOpenBookPageTexture("right");
  const cheatNote = makeCanvas(CHEAT_W, CHEAT_H);
  renderNotebookSpread(pageLeft, pageRight, { phase: "countdown" });
  renderCheatNoteCanvas(cheatNote, { factNumber: 1, factText: "" });
  return {
    deskTop: createDeskTopTexture(),
    oak: createWoodTexture("#c69d6d", "#a87e4f", 22),
    floor: createFloorPlanksTexture(),
    chalkboard: createChalkboardTexture(),
    wall: createWallTexture(),
    pageLeft,
    pageRight,
    cheatNote,
  };
}
