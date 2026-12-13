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

/**
 * Generates procedural Tangent-Space Normal Map and ARM (R=AO, G=Roughness, B=Metallic)
 * canvases from a 2D heightfield + per-pixel material callback.
 */
function buildPBRNormalAndArm(w, h, heightFn, armFn, normalStrength = 2.4, tileable = true) {
  const heights = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      heights[y * w + x] = heightFn(x, y, w, h);
    }
  }

  const normCanvas = makeCanvas(w, h);
  const normCtx = normCanvas.getContext("2d");
  const normImg = normCtx.createImageData(w, h);
  const nd = normImg.data;

  const armCanvas = makeCanvas(w, h);
  const armCtx = armCanvas.getContext("2d");
  const armImg = armCtx.createImageData(w, h);
  const ad = armImg.data;

  const sampleH = (x, y) => {
    const sx = tileable ? ((x % w) + w) % w : Math.max(0, Math.min(w - 1, x));
    const sy = tileable ? ((y % h) + h) % h : Math.max(0, Math.min(h - 1, y));
    return heights[sy * w + sx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // 3x3 Sobel derivative for crisp normal relief
      const tl = sampleH(x - 1, y - 1);
      const t  = sampleH(x,     y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l  = sampleH(x - 1, y);
      const r  = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b  = sampleH(x,     y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -dX * normalStrength;
      let ny = -dY * normalStrength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      nd[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      nd[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nd[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nd[idx + 3] = 255;

      const curH = heights[y * w + x];
      const [ao, rough, metal] = armFn(x, y, curH, w, h);
      ad[idx]     = Math.max(0, Math.min(255, Math.round(ao * 255)));
      ad[idx + 1] = Math.max(0, Math.min(255, Math.round(rough * 255)));
      ad[idx + 2] = Math.max(0, Math.min(255, Math.round(metal * 255)));
      ad[idx + 3] = 255;
    }
  }

  normCtx.putImageData(normImg, 0, 0);
  armCtx.putImageData(armImg, 0, 0);
  return { normal: normCanvas, arm: armCanvas };
}

function hash2D(x, y, seed = 1) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function createFloorPBRMaps() {
  const w = 256, h = 256;
  const plankH = 32;
  const joints = [64, 178, 112, 224, 48, 152, 92, 206];
  return buildPBRNormalAndArm(
    w,
    h,
    (x, y) => {
      const plankIdx = Math.floor(y / plankH);
      const ly = y % plankH;
      const seamY = ly === 0 || ly === plankH - 1 ? -0.45 : ly === 1 || ly === plankH - 2 ? -0.18 : 0;
      const jx = joints[plankIdx % joints.length];
      const dx = Math.abs(x - jx);
      const seamX = dx === 0 ? -0.42 : dx === 1 ? -0.16 : 0;
      const grain = Math.sin(y * 0.65 + Math.sin(x * 0.08 + plankIdx * 1.7) * 2.2) * 0.055;
      const micro = (hash2D(x, y, 33) - 0.5) * 0.04;
      return 0.55 + seamY + seamX + grain + micro;
    },
    (x, y, curH) => {
      const plankIdx = Math.floor(y / plankH);
      const ly = y % plankH;
      const jx = joints[plankIdx % joints.length];
      const inSeam = ly <= 1 || ly >= plankH - 2 || Math.abs(x - jx) <= 1;
      if (inSeam) return [0.42, 0.88, 0.0];
      const plankVar = ((plankIdx * 37) % 10) * 0.014;
      const rough = 0.28 + plankVar + Math.abs(curH - 0.55) * 0.9;
      return [0.96, Math.min(0.62, rough), 0.0];
    },
    3.2,
    true
  );
}

function createDeskTopPBRMaps() {
  const w = 256, h = 256;
  return buildPBRNormalAndArm(
    w,
    h,
    (x, y) => {
      const grain = Math.sin(y * 0.42 + Math.sin(x * 0.06) * 1.6) * 0.06 + Math.sin(y * 1.1) * 0.025;
      const micro = (hash2D(x, y, 11) - 0.5) * 0.035;
      return 0.5 + grain + micro;
    },
    (x, y, curH) => {
      const wear = Math.sin(x * 0.035) * Math.sin(y * 0.045) * 0.06;
      const rough = 0.36 + wear + (curH - 0.5) * 0.55;
      return [0.96, Math.max(0.24, Math.min(0.65, rough)), 0.0];
    },
    1.8,
    false
  );
}

function createOakPBRMaps() {
  const w = 256, h = 256;
  return buildPBRNormalAndArm(
    w,
    h,
    (x, y) => {
      const grain = Math.sin(y * 0.58 + Math.sin(x * 0.09) * 2.4) * 0.09;
      const pores = (hash2D(x, y, 22) - 0.5) * 0.05;
      return 0.5 + grain + pores;
    },
    (x, y, curH) => [0.92 + (curH - 0.5) * 0.4, 0.42 + Math.abs(curH - 0.5) * 0.7, 0.0],
    2.5,
    true
  );
}

function createWallPBRMaps() {
  const w = 256, h = 256;
  const splitY = Math.floor(h * 0.62);
  return buildPBRNormalAndArm(
    w,
    h,
    (x, y) => {
      if (y >= splitY - 4 && y <= splitY + 4) {
        return 0.85 - Math.abs(y - splitY) * 0.07; // wooden dado rail relief!
      }
      const plaster =
        Math.sin(x * 0.24) * Math.cos(y * 0.27) * 0.035 +
        (hash2D(x, y, 55) - 0.5) * 0.075;
      return (y > splitY ? 0.52 : 0.48) + plaster;
    },
    (x, y) => {
      if (y >= splitY - 4 && y <= splitY + 4) return [0.92, 0.42, 0.0];
      if (y > splitY + 4 && y <= splitY + 8) return [0.62, 0.72, 0.0];
      if (y > splitY) return [0.96, 0.58, 0.0]; // painted lower wainscoting
      return [0.98, 0.88, 0.0]; // matte upper plaster
    },
    2.0,
    true
  );
}

function createChalkboardPBRMaps() {
  const w = 256, h = 128;
  return buildPBRNormalAndArm(
    w,
    h,
    (x, y) => {
      const slate = (hash2D(x, y, 44) - 0.5) * 0.045 + Math.sin(x * 0.14 + y * 0.11) * 0.02;
      return 0.5 + slate;
    },
    (x, y) => {
      const smudge = Math.sin(x * 0.06) * Math.cos(y * 0.08) * 0.07;
      return [0.95, 0.78 + smudge, 0.0];
    },
    1.2,
    false
  );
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
  const w = 2048, h = 1024;
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d");
  const rand = mulberry32(44);

  // Classic deep slate-green classroom blackboard (HD 2048x1024)
  const g = ctx.createRadialGradient(w * 0.5, h * 0.46, 90, w * 0.5, h * 0.5, w * 0.68);
  g.addColorStop(0, "#294538");
  g.addColorStop(0.65, "#1f372d");
  g.addColorStop(1, "#152820");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Subtle wiped-chalk dust smudges & faint sponge arcs
  for (let i = 0; i < 68; i++) {
    const x = 90 + rand() * (w - 180);
    const y = 80 + rand() * (h - 160);
    const r = 65 + rand() * 170;
    const cg = ctx.createRadialGradient(x, y, 8, x, y, r);
    cg.addColorStop(0, "rgba(235, 242, 232, 0.036)");
    cg.addColorStop(1, "rgba(235, 242, 232, 0)");
    ctx.fillStyle = cg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine chalk dust speckles
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(242,245,235,0.035)" : "rgba(12,24,18,0.05)";
    ctx.fillRect(rand() * w, rand() * h, 3, 3);
  }

  chalkboardBaseCache = c;
  return c;
}

function drawChalkStroke(ctx, x0, y0, x1, y1, { width = 4, alpha = 0.86, color = "246, 245, 236", dashed = false } = {}) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (dashed) ctx.setLineDash([14, 10]);
  ctx.strokeStyle = `rgba(${color}, ${alpha})`;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo((x0 + x1) * 0.5, (y0 + y1) * 0.5 - 2, x1, y1);
  ctx.stroke();

  ctx.strokeStyle = `rgba(${color}, ${(alpha * 0.30).toFixed(2)})`;
  ctx.lineWidth = width + 3.2;
  ctx.beginPath();
  ctx.moveTo(x0 + 1.2, y0 - 1.0);
  ctx.lineTo(x1 - 1.0, y1 + 1.2);
  ctx.stroke();
  ctx.restore();
}

function drawChalkAvatarHead(ctx, shape, color, cx, cy, r, ringColor = null) {
  ctx.save();
  if (ringColor) {
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = color || "#c43e3a";
  ctx.strokeStyle = "rgba(248, 246, 238, 0.94)";
  ctx.lineWidth = 3.2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  ctx.beginPath();
  if (shape === "square") {
    ctx.roundRect(cx - r * 0.86, cy - r * 0.86, r * 1.72, r * 1.72, r * 0.18);
  } else if (shape === "triangle") {
    ctx.moveTo(cx, cy - r * 1.04);
    ctx.lineTo(cx + r * 0.98, cy + r * 0.84);
    ctx.lineTo(cx - r * 0.98, cy + r * 0.84);
    ctx.closePath();
  } else if (shape === "diamond") {
    ctx.moveTo(cx, cy - r * 1.08);
    ctx.lineTo(cx + r * 0.98, cy);
    ctx.lineTo(cx, cy + r * 1.08);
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

  const eyeY = shape === "triangle" ? cy + r * 0.16 : cy - r * 0.06;
  const eyeDX = r * 0.30;
  for (const dir of [-1, 1]) {
    ctx.fillStyle = "#faf8f2";
    ctx.beginPath();
    ctx.ellipse(cx + dir * eyeDX, eyeY, r * 0.21, r * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#161311";
    ctx.beginPath();
    ctx.arc(cx + dir * eyeDX, eyeY, r * 0.115, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Рисует на 3D-доске в классе текущий раунд (чтение факта -> тест)
 * и активные модификаторы (блок модификаторов НЕ рисуется, если их нет).
 */
export function renderChalkboardCanvas(canvas, { roundNumber = 1, stageLabel = "", modifiers = [] } = {}) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(getChalkboardBase(), 0, 0, w, h);

  const sx = w / 1024;
  const sy = h / 512;
  const activeMods = Array.isArray(modifiers) ? modifiers.filter(Boolean) : [];
  const hasMods = activeMods.length > 0;

  ctx.save();
  ctx.scale(sx, sy);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineCap = "round";

  const titleY = hasMods ? 132 : 210;
  const titleText = isEn() ? `Round ${roundNumber}` : `Раунд ${roundNumber}`;

  ctx.fillStyle = "rgba(246, 244, 234, 0.92)";
  ctx.font = '700 84px Georgia, "Times New Roman", serif';
  ctx.fillText(titleText, 512, titleY);

  const tw = ctx.measureText(titleText).width;
  ctx.strokeStyle = "rgba(244, 242, 230, 0.68)";
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(512 - tw * 0.52, titleY + 50);
  ctx.quadraticCurveTo(512, titleY + 44, 512 + tw * 0.52, titleY + 52);
  ctx.stroke();

  if (stageLabel) {
    ctx.fillStyle = "rgba(232, 234, 220, 0.78)";
    ctx.font = 'italic 36px Georgia, "Times New Roman", serif';
    ctx.fillText(stageLabel, 512, titleY + 96);
  }

  if (hasMods) {
    const modStartY = stageLabel ? 298 : 264;
    ctx.fillStyle = "rgba(244, 234, 196, 0.88)";
    ctx.font = '700 32px Georgia, "Times New Roman", serif';
    ctx.fillText(isEn() ? "Modifiers:" : "Модификаторы:", 512, modStartY);

    ctx.fillStyle = "rgba(240, 242, 232, 0.84)";
    ctx.font = '400 28px Georgia, "Times New Roman", serif';
    const maxShow = Math.min(4, activeMods.length);
    for (let i = 0; i < maxShow; i++) {
      const m = activeMods[i];
      const text = typeof m === "string" ? m : m.name || m.title || "";
      if (text) {
        ctx.fillText(`• ${text}`, 512, modStartY + 46 + i * 38);
      }
    }
  }

  ctx.restore();
}

/**
 * Рендерит подробную финальную статистику матча мелом на 3D-доске (2048x1024):
 *  - Слева: все раунды (1..N) с головами тех, кто ответил верно (возвращает UV-хитбоксы для тултипа при наведении!)
 *  - Справа: средний % точности, кол-во списываний, доносов, ложных тревог, байтов и Топ-3 пьедестал.
 */
export function renderChalkboardEndStats(canvas, stats = {}) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(getChalkboardBase(), 0, 0, w, h);

  const hotspots = [];
  const rounds = Array.isArray(stats.rounds) ? stats.rounds : [];
  const leaderboard = Array.isArray(stats.leaderboard) ? stats.leaderboard : [];
  const avgAccuracy = Math.max(0, Math.min(100, Math.round(Number(stats.avgAccuracy) || 0)));
  const totalCorrect = Number(stats.totalCorrect) || 0;
  const totalPossible = Math.max(1, Number(stats.totalPossible) || 1);
  const totalCheats = Number(stats.totalCheats) || 0;
  const totalSnitches = Number(stats.totalSnitches) || 0;
  const totalFalseAlarms = Number(stats.totalFalseAlarms) || 0;
  const totalBaits = Number(stats.totalBaits) || 0;
  const totalCaught = Number(stats.totalCaught) || 0;
  const bookTitle = stats.bookTitle || "Интересные факты: Химия";

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Subtle inner chalk border frame
  ctx.strokeStyle = "rgba(244, 242, 232, 0.22)";
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 24, w - 56, h - 48);

  // Header left: "ИТОГИ ИГРЫ"
  ctx.fillStyle = "rgba(248, 246, 236, 0.96)";
  ctx.font = '700 64px Georgia, "Times New Roman", serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(isEn() ? "MATCH SUMMARY" : "ИТОГИ ИГРЫ", 64, 80);
  drawChalkStroke(ctx, 62, 118, 520, 120, { width: 4.0, alpha: 0.72 });

  ctx.fillStyle = "rgba(222, 232, 218, 0.76)";
  ctx.font = 'italic 30px Georgia, "Times New Roman", serif';
  ctx.fillText(bookTitle, 555, 84);

  // Header right: Winner banner
  const winner = leaderboard[0] || null;
  if (winner) {
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(250, 224, 134, 0.96)";
    ctx.font = '700 34px Georgia, "Times New Roman", serif';
    ctx.fillText(
      `♛ ${winner.name} — ${Math.round(winner.score || 0)} ${isEn() ? "pts" : "очк."}`,
      w - 122,
      82
    );
    drawChalkAvatarHead(ctx, winner.shape, winner.color, w - 82, 82, 26, "rgba(250, 224, 134, 0.85)");
    hotspots.push({
      u: (w - 82) / w,
      v: 82 / h,
      rU: 34 / w,
      rV: 34 / h,
      player: winner,
      title: `♛ ${winner.name}`,
      subtitle: isEn()
        ? `Winner · ${Math.round(winner.score || 0)} pts`
        : `Победитель · ${Math.round(winner.score || 0)} очков`,
      detail: isEn()
        ? `Accuracy: ${winner.accuracy ?? avgAccuracy}%`
        : `Точность: ${winner.accuracy ?? avgAccuracy}%`,
    });
  }

  // Main horizontal + vertical chalk dividers
  drawChalkStroke(ctx, 48, 146, w - 48, 148, { width: 3.2, alpha: 0.56 });
  const splitX = 1326;
  drawChalkStroke(ctx, splitX, 160, splitX, h - 42, { width: 3.0, alpha: 0.48, dashed: true });

  // =========================================================================
  // LEFT COLUMN: All Rounds (1..N) with player heads who answered correctly!
  // =========================================================================
  ctx.fillStyle = "rgba(244, 242, 228, 0.90)";
  ctx.font = '700 34px Georgia, "Times New Roman", serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(
    isEn() ? `Answers by Round (${rounds.length})` : `Ответы по раундам (${rounds.length})`,
    66,
    192
  );

  ctx.fillStyle = "rgba(218, 232, 218, 0.68)";
  ctx.font = 'italic 24px Georgia, "Times New Roman", serif';
  ctx.textAlign = "right";
  ctx.fillText(
    isEn() ? "hover a head to see nickname" : "наведите на голову, чтобы увидеть ник",
    splitX - 36,
    192
  );

  const listTop = 232;
  const listBot = h - 54;
  const listH = listBot - listTop;
  const rowCount = Math.max(1, rounds.length);
  const rowH = Math.min(108, Math.floor(listH / rowCount));
  const headR = Math.max(15, Math.min(26, Math.floor(rowH * 0.31)));

  for (let i = 0; i < rounds.length; i++) {
    const r = rounds[i];
    const ry = listTop + i * rowH;
    const cy = ry + rowH * 0.5;

    // Alternating subtle chalk shading + bottom rule
    if (i % 2 === 0) {
      ctx.fillStyle = "rgba(244, 246, 238, 0.035)";
      ctx.fillRect(58, ry + 2, splitX - 94, rowH - 4);
    }
    drawChalkStroke(ctx, 62, ry + rowH - 2, splitX - 36, ry + rowH - 2, {
      width: 1.6,
      alpha: 0.22,
      dashed: true,
    });

    // Round badge "Р1" / "R1"
    ctx.fillStyle = "rgba(250, 236, 184, 0.95)";
    ctx.font = `700 ${Math.min(34, Math.max(22, Math.floor(rowH * 0.38)))}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`${isEn() ? "R" : "Р"}${r.roundNumber || i + 1}`, 72, cy);

    // Fact title (clipped cleanly)
    const titleX = 148;
    const titleMaxW = 360;
    ctx.save();
    ctx.beginPath();
    ctx.rect(titleX, ry, titleMaxW, rowH);
    ctx.clip();
    ctx.fillStyle = "rgba(242, 244, 234, 0.90)";
    ctx.font = `600 ${Math.min(26, Math.max(18, Math.floor(rowH * 0.28)))}px Georgia, "Times New Roman", serif`;
    ctx.fillText(r.factTitle || `Факт №${r.factNumber || i + 1}`, titleX, r.modifierName && rowH >= 64 ? cy - 13 : cy);
    if (r.modifierName && rowH >= 64) {
      ctx.fillStyle = "rgba(246, 212, 134, 0.78)";
      ctx.font = 'italic 20px Georgia, "Times New Roman", serif';
      ctx.fillText(`✦ ${r.modifierName}`, titleX, cy + 16);
    }
    ctx.restore();

    // Heads of players who answered correctly in this round!
    const headsStartX = 548;
    const headsEndX = splitX - 146;
    const correctPlayers = Array.isArray(r.correctPlayers) ? r.correctPlayers : [];

    if (correctPlayers.length === 0) {
      ctx.fillStyle = "rgba(232, 188, 178, 0.56)";
      ctx.font = 'italic 23px Georgia, "Times New Roman", serif';
      ctx.textAlign = "left";
      ctx.fillText(isEn() ? "— no correct answers —" : "— без верных ответов —", headsStartX, cy);
    } else {
      const maxSpan = Math.max(60, headsEndX - headsStartX);
      const step = Math.min(headR * 2.45, maxSpan / Math.max(1, correctPlayers.length));
      for (let k = 0; k < correctPlayers.length; k++) {
        const entry = correctPlayers[k];
        const hx = headsStartX + headR + k * step;
        if (hx > headsEndX + 10) break;
        const isPerfect = entry.correctCount >= entry.totalCount && entry.totalCount > 0;
        const ringCol = isPerfect ? "rgba(154, 242, 174, 0.90)" : "rgba(246, 224, 148, 0.65)";
        drawChalkAvatarHead(ctx, entry.shape, entry.color, hx, cy, headR, ringCol);
        hotspots.push({
          u: hx / w,
          v: cy / h,
          rU: (headR + 8) / w,
          rV: (headR + 8) / h,
          player: entry,
          title: entry.name || (isEn() ? "Player" : "Игрок"),
          subtitle: isEn()
            ? `Round ${r.roundNumber || i + 1}: ${entry.correctCount}/${entry.totalCount} correct`
            : `Раунд ${r.roundNumber || i + 1}: ${entry.correctCount}/${entry.totalCount} верно`,
          detail: isPerfect
            ? isEn()
              ? "Perfect round ✓"
              : "Идеальный раунд ✓"
            : isEn()
            ? "Partially correct"
            : "Частично верно",
        });
      }
    }

    // Round accuracy % on right of row
    const rPct = Math.max(0, Math.min(100, Math.round(Number(r.accuracyPct) || 0)));
    ctx.fillStyle = rPct >= 70 ? "#a9f2b8" : rPct >= 40 ? "#f6e09e" : "#f2aba0";
    ctx.font = `700 ${Math.min(32, Math.max(22, Math.floor(rowH * 0.35)))}px Georgia, "Times New Roman", serif`;
    ctx.textAlign = "right";
    ctx.fillText(`${rPct}%`, splitX - 42, cy);
  }

  // =========================================================================
  // RIGHT COLUMN: Overall Accuracy, Cheats, Snitches, Baits & Top-3 Podium
  // =========================================================================
  const rx = splitX + 40;
  const rw = w - rx - 58;

  ctx.fillStyle = "rgba(244, 242, 228, 0.92)";
  ctx.font = '700 34px Georgia, "Times New Roman", serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(isEn() ? "Class Statistics" : "Статистика класса", rx, 192);

  // Accuracy highlight card (hand-sketched chalk box)
  ctx.strokeStyle = "rgba(244, 242, 230, 0.45)";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(rx, 228, rw, 150, 18);
  ctx.stroke();

  ctx.fillStyle = "rgba(224, 236, 222, 0.78)";
  ctx.font = 'italic 26px Georgia, "Times New Roman", serif';
  ctx.fillText(isEn() ? "Average Answer Accuracy" : "Средняя точность ответов", rx + 24, 266);

  ctx.fillStyle = avgAccuracy >= 70 ? "#a9f2b8" : avgAccuracy >= 45 ? "#f6e09e" : "#f2aba0";
  ctx.font = '700 68px Georgia, "Times New Roman", serif';
  ctx.fillText(`${avgAccuracy}%`, rx + 24, 330);

  ctx.fillStyle = "rgba(232, 236, 224, 0.76)";
  ctx.font = '600 26px Georgia, "Times New Roman", serif';
  ctx.textAlign = "right";
  ctx.fillText(
    isEn() ? `${totalCorrect} of ${totalPossible} right` : `${totalCorrect} из ${totalPossible} верно`,
    rx + rw - 24,
    316
  );

  // Chalk progress bar inside accuracy box
  const pbX = rx + 218;
  const pbY = 342;
  const pbW = rw - 242;
  const pbH = 18;
  ctx.strokeStyle = "rgba(244, 242, 230, 0.42)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pbX, pbY, pbW, pbH, 9);
  ctx.stroke();
  if (avgAccuracy > 0) {
    ctx.fillStyle = "rgba(162, 240, 178, 0.84)";
    ctx.beginPath();
    ctx.roundRect(pbX + 2, pbY + 2, Math.max(10, ((pbW - 4) * avgAccuracy) / 100), pbH - 4, 7);
    ctx.fill();
  }

  // Detailed stat rows
  const statRows = isEn()
    ? [
        { label: "Cheat sheets used:", val: String(totalCheats), col: "#f6d89c" },
        { label: "Successful snitches:", val: String(totalSnitches), col: "#a9f2b8" },
        { label: "False alarms:", val: String(totalFalseAlarms), col: "#f2aba0" },
        { label: "Successful baits:", val: String(totalBaits), col: "#d5bef8" },
        { label: "Caught red-handed:", val: String(totalCaught), col: "#f6c28b" },
      ]
    : [
        { label: "Списываний (шпаргалка):", val: String(totalCheats), col: "#f6d89c" },
        { label: "Успешных доносов:", val: String(totalSnitches), col: "#a9f2b8" },
        { label: "Ложных доносов:", val: String(totalFalseAlarms), col: "#f2aba0" },
        { label: "Удачных байтов:", val: String(totalBaits), col: "#d5bef8" },
        { label: "Поймано с поличным:", val: String(totalCaught), col: "#f6c28b" },
      ];

  let sy = 424;
  for (const row of statRows) {
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(238, 240, 228, 0.86)";
    ctx.font = '600 28px Georgia, "Times New Roman", serif';
    ctx.fillText(row.label, rx + 8, sy);

    ctx.textAlign = "right";
    ctx.fillStyle = row.col;
    ctx.font = '700 34px Georgia, "Times New Roman", serif';
    ctx.fillText(row.val, rx + rw - 8, sy);

    drawChalkStroke(ctx, rx + 6, sy + 24, rx + rw - 6, sy + 24, { width: 1.4, alpha: 0.18, dashed: true });
    sy += 52;
  }

  // Bottom-right: Top-3 Leaderboard with hoverable heads!
  const podTop = 700;
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(250, 236, 184, 0.94)";
  ctx.font = '700 30px Georgia, "Times New Roman", serif';
  ctx.fillText(isEn() ? "Top Players" : "Топ игроков", rx, podTop);
  drawChalkStroke(ctx, rx, podTop + 22, rx + rw, podTop + 23, { width: 2.2, alpha: 0.42 });

  const top3 = leaderboard.slice(0, 3);
  for (let i = 0; i < top3.length; i++) {
    const p = top3[i];
    const py = podTop + 68 + i * 82;
    const medal = i === 0 ? "1." : i === 1 ? "2." : "3.";
    ctx.textAlign = "left";
    ctx.fillStyle = i === 0 ? "#fae086" : "rgba(236, 238, 228, 0.82)";
    ctx.font = '700 30px Georgia, "Times New Roman", serif';
    ctx.fillText(medal, rx + 6, py);

    const hx = rx + 80;
    drawChalkAvatarHead(ctx, p.shape, p.color, hx, py, 26, i === 0 ? "rgba(250, 224, 134, 0.85)" : null);
    hotspots.push({
      u: hx / w,
      v: py / h,
      rU: 34 / w,
      rV: 34 / h,
      player: p,
      title: `${medal} ${p.name}`,
      subtitle: isEn()
        ? `${Math.round(p.score || 0)} pts · Accuracy ${p.accuracy ?? 0}%`
        : `${Math.round(p.score || 0)} очков · Точность ${p.accuracy ?? 0}%`,
      detail: isEn()
        ? `Cheats: ${p.cheats || 0} · Snitches: ${p.snitches || 0}`
        : `Списываний: ${p.cheats || 0} · Доносов: ${p.snitches || 0}`,
    });

    ctx.save();
    ctx.beginPath();
    ctx.rect(rx + 124, py - 34, rw - 270, 68);
    ctx.clip();
    ctx.fillStyle = "rgba(246, 245, 236, 0.95)";
    ctx.font = '700 28px Georgia, "Times New Roman", serif';
    ctx.fillText((p.name || (isEn() ? "Player" : "Игрок")).slice(0, 18), rx + 126, py - 10);
    ctx.fillStyle = "rgba(218, 230, 218, 0.72)";
    ctx.font = 'italic 21px Georgia, "Times New Roman", serif';
    ctx.fillText(isEn() ? `accuracy ${p.accuracy ?? 0}%` : `точность ${p.accuracy ?? 0}%`, rx + 126, py + 19);
    ctx.restore();

    ctx.textAlign = "right";
    ctx.fillStyle = i === 0 ? "#fae086" : "rgba(246, 245, 236, 0.92)";
    ctx.font = '700 32px Georgia, "Times New Roman", serif';
    ctx.fillText(`${Math.round(p.score || 0)}`, rx + rw - 8, py);
  }

  ctx.restore();
  return hotspots;
}

function createChalkboardTexture() {
  const c = makeCanvas(2048, 1024);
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
const PAGE_TEX_SCALE = 1.5; // HD 1152x1728 physical canvas -> ultra-crisp chalk text on phones & retina!
const PAGE_TEX_W = Math.round(PAGE_W * PAGE_TEX_SCALE);
const PAGE_TEX_H = Math.round(PAGE_H * PAGE_TEX_SCALE);
const CHEAT_W = 1024;
const CHEAT_H = 682;
const notebookBaseCache = {};

export const QUIZ_OPTION_UV = [0, 1, 2, 3].map((i) => {
  const y0 = 360 + i * (156 + 14);
  return {
    u0: 44 / PAGE_W,
    v0: y0 / PAGE_H,
    u1: (44 + 652) / PAGE_W,
    v1: (y0 + 156) / PAGE_H,
  };
});

function getNotebookPaperBase(side) {
  if (notebookBaseCache[side]) return notebookBaseCache[side];
  const w = PAGE_W;
  const h = PAGE_H;
  const c = makeCanvas(PAGE_TEX_W, PAGE_TEX_H);
  const ctx = c.getContext("2d");
  ctx.scale(PAGE_TEX_SCALE, PAGE_TEX_SCALE);
  const rand = mulberry32(side === "left" ? 66 : 67);

  // Dark slate-green chalkboard page surface so facts & quiz look written in chalk!
  const g = ctx.createRadialGradient(w * 0.5, h * 0.45, 45, w * 0.5, h * 0.5, h * 0.72);
  g.addColorStop(0, "#264034");
  g.addColorStop(0.62, "#1d342a");
  g.addColorStop(1, "#14261e");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Soft wiped-chalk smudges
  for (let i = 0; i < 28; i++) {
    const sx = 45 + rand() * (w - 90);
    const sy = 55 + rand() * (h - 110);
    const sr = 35 + rand() * 90;
    const cg = ctx.createRadialGradient(sx, sy, 4, sx, sy, sr);
    cg.addColorStop(0, "rgba(240, 246, 236, 0.042)");
    cg.addColorStop(1, "rgba(240, 246, 236, 0)");
    ctx.fillStyle = cg;
    ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  }

  // Fine slate & chalk dust grain (cached once!)
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(244, 246, 236, 0.042)" : "rgba(8, 16, 12, 0.065)";
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }

  // Subtle hand-sketched inner chalk margin frame
  ctx.strokeStyle = "rgba(244, 242, 232, 0.14)";
  ctx.lineWidth = 2.0;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(24, 24, w - 48, h - 48);
  ctx.setLineDash([]);

  // Spine gutter shadow
  const isLeft = side === "left";
  const gw = 108;
  const gx0 = isLeft ? w - gw : 0;
  const gx1 = isLeft ? w : gw;
  const gg = ctx.createLinearGradient(gx0, 0, gx1, 0);
  if (isLeft) {
    gg.addColorStop(0, "rgba(8, 16, 12, 0)");
    gg.addColorStop(1, "rgba(6, 12, 9, 0.48)");
  } else {
    gg.addColorStop(0, "rgba(6, 12, 9, 0.48)");
    gg.addColorStop(1, "rgba(8, 16, 12, 0)");
  }
  ctx.fillStyle = gg;
  ctx.fillRect(gx0, 0, gw, h);

  notebookBaseCache[side] = c;
  return c;
}

const CHALK_FONT_FAMILY = '"Neucha", "Caveat", "Segoe Print", Georgia, serif';

function isEn() {
  return typeof window !== "undefined" && window.OinaKitapI18n?.getLang?.() === "en";
}

function drawChalkHatchBox(ctx, x, y, w, h, r, fillRgba, strokeRgba, lw = 2.4, hatchAlpha = 0.08) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fillRgba;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.strokeStyle = `rgba(246, 244, 232, ${hatchAlpha})`;
  ctx.lineWidth = 1.6;
  for (let i = -h; i < w + h; i += 14) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + h + 4);
    ctx.lineTo(x + i + h * 0.75, y - 4);
    ctx.stroke();
  }
  ctx.restore();

  ctx.strokeStyle = strokeRgba;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, w - 2, h - 2, r);
  ctx.stroke();

  // Secondary faint powdery chalk pass
  ctx.strokeStyle = strokeRgba;
  ctx.globalAlpha = 0.34;
  ctx.lineWidth = lw + 1.8;
  ctx.beginPath();
  ctx.roundRect(x + 2.5, y + 2, w - 5, h - 4, r);
  ctx.stroke();
  ctx.restore();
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
  for (let fontSize = 50; fontSize >= 28; fontSize -= 1) {
    ctx.font = `700 ${fontSize}px ${CHALK_FONT_FAMILY}`;
    const lineH = Math.round(fontSize * 1.34);
    const lines = wrapTextLines(ctx, text, maxWidth);
    const leftCap = Math.max(1, Math.floor(leftBodyH / lineH));
    const rightCap = Math.max(1, Math.floor(rightBodyH / lineH));

    if (lines.length <= leftCap + rightCap) {
      chosen = { fontSize, lineH, lines, leftCap, rightCap };
      break;
    }
  }

  if (!chosen) {
    const fontSize = 27;
    ctx.font = `700 ${fontSize}px ${CHALK_FONT_FAMILY}`;
    const lineH = Math.round(fontSize * 1.30);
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
  ctx.strokeStyle = "rgba(244, 242, 232, 0.11)";
  ctx.lineWidth = 1.4;
  ctx.setLineDash([8, 9]);
  for (let y = startY; y <= endY; y += stepY) {
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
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

function fitTextInBox(ctx, text, maxW, maxH, maxFont, minFont, weight = "400", fontFamily = CHALK_FONT_FAMILY) {
  for (let fs = maxFont; fs >= minFont; fs -= 1) {
    ctx.font = `${weight} ${fs}px ${fontFamily}`;
    const lh = Math.round(fs * 1.32);
    const lines = wrapTextLines(ctx, text, maxW);
    if (lines.length * lh <= maxH) {
      return { fontSize: fs, lineH: lh, lines };
    }
  }
  ctx.font = `${weight} ${minFont}px ${fontFamily}`;
  const lh = Math.round(minFont * 1.24);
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
  const rMarginL = 72;
  const rMarginR = 44;
  const textW = PAGE_W - rMarginL - rMarginR;

  rCtx.save();
  rCtx.fillStyle = "rgba(226, 234, 222, 0.72)";
  rCtx.font = `400 24px ${CHALK_FONT_FAMILY}`;
  rCtx.textAlign = "right";
  rCtx.textBaseline = "middle";
  rCtx.fillText(isEn() ? "Top 6 Players" : "Топ-6 участников", PAGE_W - rMarginR, 64);
  drawChalkStroke(rCtx, rMarginL, 92, PAGE_W - rMarginR, 92, { width: 2.0, alpha: 0.34, dashed: true });

  // Main chalk heading "Лидерборд"
  const lbTitle = isEn() ? "Leaderboard" : "Лидерборд";
  rCtx.fillStyle = "rgba(248, 246, 236, 0.96)";
  rCtx.font = `700 48px ${CHALK_FONT_FAMILY}`;
  rCtx.textAlign = "left";
  rCtx.fillText(lbTitle, rMarginL, 144);
  const hw = rCtx.measureText(lbTitle).width;
  drawChalkStroke(rCtx, rMarginL - 2, 174, rMarginL + hw + 8, 175, {
    width: 3.2,
    alpha: 0.78,
    color: "250, 224, 134",
  });

  const topSix = (leaderboard || []).slice(0, 6);
  const rowX = rMarginL;
  const rowW = textW;
  const rowStartY = 208;
  const rowH = 118;
  const rowGap = 16;

  if (topSix.length === 0) {
    rCtx.fillStyle = "rgba(228, 234, 224, 0.65)";
    rCtx.font = `400 28px ${CHALK_FONT_FAMILY}`;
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

    drawChalkHatchBox(
      rCtx,
      rowX,
      ry,
      rowW,
      rowH,
      14,
      isFirst
        ? "rgba(250, 224, 134, 0.13)"
        : isSelf
        ? "rgba(162, 240, 178, 0.13)"
        : "rgba(244, 246, 238, 0.04)",
      isSelf
        ? "rgba(162, 240, 178, 0.85)"
        : isFirst
        ? "rgba(250, 224, 134, 0.85)"
        : "rgba(244, 242, 232, 0.42)",
      isSelf || isFirst ? 2.8 : 2.0,
      isSelf || isFirst ? 0.11 : 0.05
    );

    const cy = ry + rowH * 0.5;

    rCtx.fillStyle = isFirst ? "#fae086" : "rgba(234, 238, 228, 0.82)";
    rCtx.font = `700 30px ${CHALK_FONT_FAMILY}`;
    rCtx.textAlign = "center";
    rCtx.textBaseline = "middle";
    rCtx.fillText(`${i + 1}`, rowX + 26, cy);

    drawChalkAvatarHead(rCtx, p.shape || "circle", p.color || "#c43e3a", rowX + 84, cy, 27);

    const scoreStr = hideScores ? "???" : String(Math.round(p.score || 0));
    rCtx.fillStyle = hideScores ? "#fae086" : "#f8f6ea";
    rCtx.font = `700 36px ${CHALK_FONT_FAMILY}`;
    rCtx.textAlign = "right";
    rCtx.textBaseline = "middle";
    rCtx.fillText(scoreStr, rowX + rowW - 22, cy - 10);

    rCtx.fillStyle = "rgba(222, 232, 218, 0.70)";
    rCtx.font = `400 20px ${CHALK_FONT_FAMILY}`;
    rCtx.fillText(hideScores ? (isEn() ? "hidden" : "скрыто") : (isEn() ? "pts" : "очков"), rowX + rowW - 22, cy + 20);

    const nameX = rowX + 128;
    const scoreColW = Math.max(96, rCtx.measureText(scoreStr).width + 46);
    const maxNameW = Math.max(120, rowW - 128 - scoreColW);

    rCtx.save();
    rCtx.beginPath();
    rCtx.rect(nameX, ry, maxNameW, rowH);
    rCtx.clip();
    rCtx.fillStyle = "#f8f6ea";
    rCtx.font = `700 30px ${CHALK_FONT_FAMILY}`;
    rCtx.textAlign = "left";
    rCtx.textBaseline = "middle";
    const displayName = (p.name || "Игрок").slice(0, 18);
    rCtx.fillText(displayName, nameX, isSelf ? cy - 11 : cy);
    if (isSelf) {
      rCtx.fillStyle = "#a9f2b8";
      rCtx.font = `400 22px ${CHALK_FONT_FAMILY}`;
      rCtx.fillText(isEn() ? "(you)" : "(вы)", nameX, cy + 19);
    }
    rCtx.restore();
  }

  rCtx.restore();
}

function drawQuizQuestionOnLeftPage(lCtx, opts) {
  const lMarginL = 44;
  const lMarginR = 72;
  const textW = PAGE_W - lMarginL - lMarginR; // 652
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

  lCtx.save();
  lCtx.fillStyle = question.isTrap ? "#f6b2a6" : "#fae086";
  lCtx.font = `700 30px ${CHALK_FONT_FAMILY}`;
  lCtx.textAlign = "right";
  lCtx.textBaseline = "middle";
  const qHdr = question.isTrap
    ? isEn()
      ? `⚠ Trap · Q ${qIndex + 1} / ${totalQ}`
      : `⚠ Ловушка · Вопрос ${qIndex + 1} / ${totalQ}`
    : isEn()
    ? `Question ${qIndex + 1} / ${totalQ}`
    : `Вопрос ${qIndex + 1} / ${totalQ}`;
  lCtx.fillText(qHdr, PAGE_W - lMarginR, 64);

  const promptFit = fitTextInBox(lCtx, question.prompt || "", textW, 236, 40, 27, "700");
  const totalPromptH = promptFit.lines.length * promptFit.lineH;
  const promptStartY = 110 + Math.max(0, (236 - totalPromptH) * 0.42);

  lCtx.fillStyle = "rgba(250, 248, 238, 0.98)";
  lCtx.font = `700 ${promptFit.fontSize}px ${CHALK_FONT_FAMILY}`;
  lCtx.textAlign = "left";
  lCtx.textBaseline = "top";
  for (let i = 0; i < promptFit.lines.length; i++) {
    lCtx.fillText(promptFit.lines[i], lMarginL, promptStartY + i * promptFit.lineH);
  }

  // 4 Chalk-Sketched Answer Option Cards (A, B, C, D) matching QUIZ_OPTION_UV!
  const letters = ["A", "B", "C", "D"];
  const optX = 44;
  const optW = 652;
  const optStartY = 360;
  const optH = 156;
  const optGap = 14;

  for (let i = 0; i < 4; i++) {
    const oy = optStartY + i * (optH + optGap);
    const optText = question.options?.[i] || "";
    const isCorrect = i === question.correctIndex;
    const isSelected = selected === i;
    const isHover = !reveal && !locked && hovered === i;

    let bg = "rgba(244, 246, 238, 0.045)";
    let border = "rgba(244, 242, 232, 0.52)";
    let lw = 2.2;
    let hatchA = 0.05;
    let badgeBg = "rgba(244, 246, 238, 0.12)";
    let badgeCol = "#f8f6ea";

    if (reveal) {
      if (isCorrect) {
        bg = "rgba(116, 224, 142, 0.22)";
        border = "rgba(154, 242, 174, 0.95)";
        lw = 3.4;
        hatchA = 0.14;
        badgeBg = "#2c8a48";
        badgeCol = "#f8fff9";
      } else if (isSelected) {
        bg = "rgba(232, 108, 98, 0.22)";
        border = "rgba(246, 152, 142, 0.95)";
        lw = 3.4;
        hatchA = 0.14;
        badgeBg = "#a6302a";
        badgeCol = "#fff4f2";
      }
    } else if (locked && isSelected) {
      bg = "rgba(250, 220, 122, 0.20)";
      border = "rgba(250, 224, 134, 0.94)";
      lw = 3.2;
      hatchA = 0.13;
      badgeBg = "#a4741a";
      badgeCol = "#fffaf0";
    } else if (isHover) {
      bg = "rgba(246, 244, 232, 0.13)";
      border = "rgba(255, 254, 246, 0.94)";
      lw = 3.0;
      hatchA = 0.14;
      badgeBg = "rgba(246, 244, 232, 0.92)";
      badgeCol = "#1a3026";
    }

    drawChalkHatchBox(lCtx, optX, oy, optW, optH, 14, bg, border, lw, hatchA);

    const bcx = optX + 38;
    const bcy = oy + optH * 0.5;
    lCtx.fillStyle = badgeBg;
    lCtx.beginPath();
    lCtx.arc(bcx, bcy, 25, 0, Math.PI * 2);
    lCtx.fill();
    lCtx.strokeStyle = border;
    lCtx.lineWidth = 2.6;
    lCtx.stroke();

    lCtx.fillStyle = badgeCol;
    lCtx.font = `700 31px ${CHALK_FONT_FAMILY}`;
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillText(letters[i], bcx, bcy + 1);

    const optTextX = optX + 78;
    const optTextW = optW - 96 - (reveal && isSelected && isCorrect && earned > 0 ? 84 : 0);
    const fit = fitTextInBox(lCtx, optText, optTextW, optH - 20, 34, 24, "700");
    const blockH = fit.lines.length * fit.lineH;
    const ty0 = oy + (optH - blockH) * 0.5;

    lCtx.fillStyle = "rgba(250, 248, 238, 0.98)";
    lCtx.font = `700 ${fit.fontSize}px ${CHALK_FONT_FAMILY}`;
    lCtx.textAlign = "left";
    lCtx.textBaseline = "top";
    for (let li = 0; li < fit.lines.length; li++) {
      lCtx.fillText(fit.lines[li], optTextX, ty0 + li * fit.lineH);
    }

    if (reveal && isSelected && isCorrect && (earned > 0 || hideScores)) {
      const px = optX + optW - 92;
      const py = oy + optH * 0.5 - 20;
      drawChalkHatchBox(
        lCtx,
        px,
        py,
        82,
        40,
        12,
        hideScores ? "rgba(182, 128, 34, 0.72)" : "rgba(44, 138, 72, 0.80)",
        "#f8f6ea",
        2.0,
        0.10
      );
      lCtx.fillStyle = "#ffffff";
      lCtx.font = `700 24px ${CHALK_FONT_FAMILY}`;
      lCtx.textAlign = "center";
      lCtx.textBaseline = "middle";
      lCtx.fillText(hideScores ? "+???" : `+${earned}`, px + 41, py + 21);
    }
  }

  if (locked) {
    lCtx.fillStyle = "#fae086";
    lCtx.font = `400 26px ${CHALK_FONT_FAMILY}`;
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillText(
      isEn()
        ? `Answer locked · waiting for others (${answeredCount}/${totalPlayers})…`
        : `Ответ принят · ждём остальных (${answeredCount}/${totalPlayers})…`,
      optX + optW * 0.5,
      1054
    );
  } else if (reveal) {
    const isRight = selected === question.correctIndex;
    lCtx.fillStyle = isRight ? "#a9f2b8" : "#f6aba0";
    lCtx.font = `700 26px ${CHALK_FONT_FAMILY}`;
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    const statusText = isRight
      ? hideScores
        ? isEn()
          ? "Correct! Scores hidden until finale"
          : "Верно! Очки скрыты до финала (Кот в мешке)"
        : isEn()
        ? `Correct! +${earned} pts`
        : `Верно! +${earned} очков`
      : earned < 0
      ? isEn()
        ? `Wrong! ${earned} pts`
        : `Неверно! ${earned} очков`
      : selected === null || selected < 0
      ? isEn()
        ? "Time's up! (0 pts)"
        : "Время на вопрос вышло (0 очков)"
      : isEn()
      ? "Wrong (0 pts)"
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

  // Handwritten cheat-sheet header (measured in exact Georgia font + safe margin for thumb on right!)
  const cheatFont = 'Georgia, "Times New Roman", serif';
  const padL = 40;
  const padR = 96; // keeps text clear of right edge & 3D thumb!
  const textMaxW = w - padL - padR;

  ctx.save();
  ctx.beginPath();
  ctx.rect(padL - 4, 16, textMaxW + 8, h - 32);
  ctx.clip();

  const hdrPrefix = isEn() ? `Cheat Sheet · Fact #${factNumber}` : `Шпаргалка · Факт №${factNumber}`;
  const hdr = factTitle ? `${hdrPrefix} (${factTitle})` : hdrPrefix;
  ctx.fillStyle = "rgba(148, 38, 32, 0.92)";
  let hdrSize = 30;
  while (hdrSize > 19) {
    ctx.font = `700 ${hdrSize}px ${cheatFont}`;
    if (ctx.measureText(hdr).width <= textMaxW) break;
    hdrSize -= 1;
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(hdr, padL, 46);

  // Auto-fitted full fact text measured in EXACT Georgia font so zero right-edge clipping!
  const fit = fitTextInBox(ctx, factText || "", textMaxW, h - 102, 29, 15, "700", cheatFont);
  ctx.fillStyle = "rgba(24, 28, 52, 0.94)"; // blue-black ballpoint pen ink!
  ctx.font = `700 ${fit.fontSize}px ${cheatFont}`;
  ctx.textBaseline = "top";
  for (let i = 0; i < fit.lines.length; i++) {
    ctx.fillText(fit.lines[i], padL, 78 + i * fit.lineH);
  }
  ctx.restore();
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

  lCtx.setTransform(1, 0, 0, 1, 0, 0);
  rCtx.setTransform(1, 0, 0, 1, 0, 0);
  lCtx.drawImage(getNotebookPaperBase("left"), 0, 0, leftCanvas.width, leftCanvas.height);
  rCtx.drawImage(getNotebookPaperBase("right"), 0, 0, rightCanvas.width, rightCanvas.height);

  lCtx.save();
  rCtx.save();
  try {
  lCtx.scale(leftCanvas.width / PAGE_W, leftCanvas.height / PAGE_H);
  rCtx.scale(rightCanvas.width / PAGE_W, rightCanvas.height / PAGE_H);

  const lMarginL = 44;
  const lMarginR = 72; // gutter side
  const rMarginL = 72; // gutter side
  const rMarginR = 44;
  const textW = PAGE_W - lMarginL - lMarginR; // 652px

  // Top book header on left page (chalk style)
  lCtx.save();
  lCtx.fillStyle = "rgba(226, 234, 222, 0.76)";
  lCtx.font = `400 26px ${CHALK_FONT_FAMILY}`;
  lCtx.textAlign = "left";
  lCtx.textBaseline = "middle";
  lCtx.fillText(bookTitle, lMarginL, 64);

  drawChalkStroke(lCtx, lMarginL, 92, PAGE_W - lMarginR, 92, { width: 2.0, alpha: 0.34, dashed: true });
  lCtx.restore();

  // Page numbers at bottom in chalk
  lCtx.save();
  lCtx.fillStyle = "rgba(226, 234, 222, 0.62)";
  lCtx.font = `400 24px ${CHALK_FONT_FAMILY}`;
  lCtx.textAlign = "center";
  lCtx.fillText("1", lMarginL + textW * 0.5, PAGE_H - 52);
  lCtx.restore();

  rCtx.save();
  rCtx.fillStyle = "rgba(226, 234, 222, 0.62)";
  rCtx.font = `400 24px ${CHALK_FONT_FAMILY}`;
  rCtx.textAlign = "center";
  rCtx.fillText("2", rMarginL + textW * 0.5, PAGE_H - 52);
  rCtx.restore();

  if (phase === "countdown") {
    drawRuledLines(lCtx, lMarginL, PAGE_W - lMarginR, 152, PAGE_H - 108, 44);
    drawRuledLines(rCtx, rMarginL, PAGE_W - rMarginR, 152, PAGE_H - 108, 44);

    lCtx.save();
    lCtx.fillStyle = "rgba(248, 246, 236, 0.94)";
    lCtx.font = `700 48px ${CHALK_FONT_FAMILY}`;
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillText(isEn() ? "Get ready..." : "Приготовьтесь...", lMarginL + textW * 0.5, PAGE_H * 0.46);
    lCtx.restore();

    rCtx.save();
    rCtx.fillStyle = "rgba(226, 236, 222, 0.78)";
    rCtx.font = `400 30px ${CHALK_FONT_FAMILY}`;
    rCtx.textAlign = "center";
    rCtx.textBaseline = "middle";
    rCtx.fillText(isEn() ? "The fact appears after countdown" : "Факт появится после отсчёта", rMarginL + textW * 0.5, PAGE_H * 0.46);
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
    lCtx.fillStyle = "#f8f6ea";
    lCtx.font = `700 48px ${CHALK_FONT_FAMILY}`;
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillText(
      isEn() ? `Round ${opts.roundNumber || 1} complete!` : `Раунд ${opts.roundNumber || 1} завершён!`,
      lMarginL + textW * 0.5,
      340
    );

    lCtx.fillStyle = "rgba(228, 238, 224, 0.85)";
    lCtx.font = `400 30px ${CHALK_FONT_FAMILY}`;
    lCtx.fillText(
      isEn()
        ? `Next round (${(opts.roundNumber || 1) + 1} / ${opts.totalRounds || 7}) starting…`
        : `Следующий раунд (${(opts.roundNumber || 1) + 1} / ${opts.totalRounds || 7}) начинается…`,
      lMarginL + textW * 0.5,
      430
    );

    if (opts.streakBonusAwarded > 0) {
      lCtx.fillStyle = "#a9f2b8";
      lCtx.font = `700 34px ${CHALK_FONT_FAMILY}`;
      lCtx.fillText(
        isEn()
          ? `Honest streak bonus: +${opts.streakBonusAwarded} pts!`
          : `Серия без списывания: +${opts.streakBonusAwarded} очков!`,
        lMarginL + textW * 0.5,
        535
      );
    } else if (opts.hideScores) {
      lCtx.fillStyle = "#fae086";
      lCtx.font = `400 28px ${CHALK_FONT_FAMILY}`;
      lCtx.fillText(
        isEn() ? "This round's points are hidden until the end!" : "Очки этого раунда спрятаны в «Коте в мешке»!",
        lMarginL + textW * 0.5,
        535
      );
    }
    lCtx.restore();

    drawLeaderboardOnRightPage(rCtx, opts.leaderboard || [], opts.selfId || null, Boolean(opts.hideScores));
    return;
  }

  if (phase === "quiz_results") {
    drawRuledLines(lCtx, lMarginL, PAGE_W - lMarginR, 152, PAGE_H - 108, 44);
    lCtx.save();
    lCtx.fillStyle = "#f8f6ea";
    lCtx.font = `700 48px ${CHALK_FONT_FAMILY}`;
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillText(isEn() ? "Match Complete!" : "Игра завершена!", lMarginL + textW * 0.5, 290);

    lCtx.fillStyle = "#a9f2b8";
    lCtx.font = `700 78px ${CHALK_FONT_FAMILY}`;
    lCtx.fillText(`${Math.round(opts.selfScore || 0)}`, lMarginL + textW * 0.5, 410);
    lCtx.fillStyle = "rgba(228, 238, 224, 0.82)";
    lCtx.font = `400 30px ${CHALK_FONT_FAMILY}`;
    lCtx.fillText(isEn() ? "your final score" : "ваши итоговые очки", lMarginL + textW * 0.5, 474);

    if (opts.revealedMysteryBonus > 0) {
      lCtx.fillStyle = "#fae086";
      lCtx.font = `700 28px ${CHALK_FONT_FAMILY}`;
      lCtx.fillText(
        isEn()
          ? `Mystery Box bonus: +${opts.revealedMysteryBonus}`
          : `Из них «Кот в мешке»: +${opts.revealedMysteryBonus}`,
        lMarginL + textW * 0.5,
        534
      );
    }

    lCtx.fillStyle = "#f8f6ea";
    lCtx.font = `700 32px ${CHALK_FONT_FAMILY}`;
    lCtx.fillText(
      isEn()
        ? `Correct answers: ${opts.correctCount || 0} of ${opts.totalQuestions || 21}`
        : `Верных ответов: ${opts.correctCount || 0} из ${opts.totalQuestions || 21}`,
      lMarginL + textW * 0.5,
      610
    );

    lCtx.fillStyle = "rgba(224, 236, 220, 0.72)";
    lCtx.font = `400 24px ${CHALK_FONT_FAMILY}`;
    lCtx.fillText(
      isEn() ? "Open the Stats Board or Book below" : "Откройте доску итогов или книгу ниже",
      lMarginL + textW * 0.5,
      720
    );
    lCtx.restore();

    drawLeaderboardOnRightPage(rCtx, opts.leaderboard || [], opts.selfId || null, false);
    return;
  }

  if (phase === "quiz_ready") {
    drawRuledLines(lCtx, lMarginL, PAGE_W - lMarginR, 152, PAGE_H - 108, 44);
    drawRuledLines(rCtx, rMarginL, PAGE_W - rMarginR, 152, PAGE_H - 108, 44);

    lCtx.save();
    lCtx.fillStyle = "#f8f6ea";
    lCtx.font = `700 50px ${CHALK_FONT_FAMILY}`;
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillText(isEn() ? `Fact #${factNumber}` : `Факт №${factNumber}`, lMarginL + textW * 0.5, PAGE_H * 0.41);
    lCtx.font = `400 32px ${CHALK_FONT_FAMILY}`;
    lCtx.fillStyle = "rgba(228, 238, 224, 0.80)";
    lCtx.fillText(isEn() ? "Reading time is over" : "Время чтения закончилось", lMarginL + textW * 0.5, PAGE_H * 0.50);
    lCtx.restore();

    rCtx.save();
    rCtx.fillStyle = "#f8f6ea";
    rCtx.font = `700 42px ${CHALK_FONT_FAMILY}`;
    rCtx.textAlign = "center";
    rCtx.textBaseline = "middle";
    rCtx.fillText(isEn() ? "Quiz Questions" : "Тестовые вопросы", rMarginL + textW * 0.5, PAGE_H * 0.43);
    rCtx.font = `400 28px ${CHALK_FONT_FAMILY}`;
    rCtx.fillStyle = "rgba(228, 238, 224, 0.76)";
    rCtx.fillText(isEn() ? "Coming up next..." : "Скоро появятся здесь...", rMarginL + textW * 0.5, PAGE_H * 0.51);
    rCtx.restore();
    return;
  }

  // ---- Phase: "reading" — Fact Number + Auto-Fitted Two-Page Chalk Fact Text ----
  lCtx.save();
  lCtx.fillStyle = "#f8f6ea";
  lCtx.font = `700 52px ${CHALK_FONT_FAMILY}`;
  lCtx.textAlign = "left";
  lCtx.textBaseline = "middle";
  const factHeading = isEn() ? `Fact #${factNumber}` : `Факт №${factNumber}`;
  lCtx.fillText(factHeading, lMarginL, 144);

  const hw = lCtx.measureText(factHeading).width;
  drawChalkStroke(lCtx, lMarginL - 2, 174, lMarginL + hw + 8, 175, {
    width: 3.4,
    alpha: 0.82,
    color: "250, 224, 134",
  });

  if (factTitle) {
    lCtx.fillStyle = "#fae086";
    lCtx.font = `400 32px ${CHALK_FONT_FAMILY}`;
    lCtx.fillText(factTitle, lMarginL, 214);
  }
  lCtx.restore();

  rCtx.save();
  rCtx.fillStyle = "rgba(226, 234, 222, 0.76)";
  rCtx.font = `400 26px ${CHALK_FONT_FAMILY}`;
  rCtx.textAlign = "right";
  rCtx.textBaseline = "middle";
  rCtx.fillText(isEn() ? `Fact #${factNumber}` : `Факт №${factNumber}`, PAGE_W - rMarginR, 64);

  drawChalkStroke(rCtx, rMarginL, 92, PAGE_W - rMarginR, 92, { width: 2.0, alpha: 0.34, dashed: true });
  rCtx.restore();

  const leftStartY = factTitle ? 270 : 232;
  const rightStartY = 152;
  const bottomLimitY = PAGE_H - 110;
  const leftBodyH = bottomLimitY - leftStartY;
  const rightBodyH = bottomLimitY - rightStartY;

  const displayFactText = opts.modifierId === "no_vowels" ? stripVowelsFromText(factText) : factText;
  const layout = fitFactAcrossTwoPages(lCtx, displayFactText, textW, leftBodyH, rightBodyH);

  drawRuledLines(lCtx, lMarginL, PAGE_W - lMarginR, leftStartY + 10, bottomLimitY, layout.lineH);
  drawRuledLines(rCtx, rMarginL, PAGE_W - rMarginR, rightStartY + 10, bottomLimitY, layout.lineH);

  // Render Left Page lines in bold, crisp white chalk
  lCtx.save();
  lCtx.fillStyle = "rgba(250, 248, 238, 0.97)";
  lCtx.font = `700 ${layout.fontSize}px ${CHALK_FONT_FAMILY}`;
  lCtx.textAlign = "left";
  lCtx.textBaseline = "alphabetic";
  for (let i = 0; i < layout.leftLines.length; i++) {
    const line = layout.leftLines[i];
    if (line) {
      lCtx.fillText(line, lMarginL, leftStartY + i * layout.lineH);
    }
  }
  lCtx.restore();

  // Render Right Page lines in bold, crisp white chalk
  rCtx.save();
  rCtx.fillStyle = "rgba(250, 248, 238, 0.97)";
  rCtx.font = `700 ${layout.fontSize}px ${CHALK_FONT_FAMILY}`;
  rCtx.textAlign = "left";
  rCtx.textBaseline = "alphabetic";
  for (let i = 0; i < layout.rightLines.length; i++) {
    const line = layout.rightLines[i];
    if (line) {
      rCtx.fillText(line, rMarginL, rightStartY + i * layout.lineH);
    }
  }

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

  const wpm = opts.readingSpeedWpm || 250;
  if (wordCount > 0) {
    rCtx.fillStyle = "rgba(226, 236, 220, 0.64)";
    rCtx.font = `400 22px ${CHALK_FONT_FAMILY}`;
    rCtx.textAlign = "right";
    rCtx.fillText(
      isEn() ? `${wordCount} words · ${wpm} wpm` : `${wordCount} сл. · ${wpm} сл/мин`,
      PAGE_W - rMarginR,
      PAGE_H - 52
    );
  }
  rCtx.restore();
  } finally {
    lCtx.restore();
    rCtx.restore();
  }
}

function createOpenBookPageTexture(side) {
  const c = makeCanvas(PAGE_TEX_W, PAGE_TEX_H);
  c.getContext("2d").drawImage(getNotebookPaperBase(side), 0, 0);
  return c;
}

export function createClassroomTextures() {
  const pageLeft = createOpenBookPageTexture("left");
  const pageRight = createOpenBookPageTexture("right");
  const cheatNote = makeCanvas(CHEAT_W, CHEAT_H);
  renderNotebookSpread(pageLeft, pageRight, { phase: "countdown" });
  renderCheatNoteCanvas(cheatNote, { factNumber: 1, factText: "" });
  const floorPbr = createFloorPBRMaps();
  const deskPbr = createDeskTopPBRMaps();
  const oakPbr = createOakPBRMaps();
  const wallPbr = createWallPBRMaps();
  const boardPbr = createChalkboardPBRMaps();
  return {
    deskTop: createDeskTopTexture(),
    oak: createWoodTexture("#c69d6d", "#a87e4f", 22),
    floor: createFloorPlanksTexture(),
    chalkboard: createChalkboardTexture(),
    wall: createWallTexture(),
    pageLeft,
    pageRight,
    cheatNote,
    pbr: {
      floor: floorPbr,
      deskTop: deskPbr,
      oak: oakPbr,
      wall: wallPbr,
      chalkboard: boardPbr,
    },
  };
}
