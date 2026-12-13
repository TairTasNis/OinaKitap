/**
 * Renders all 4 spreads (8 vintage book pages) of the Hackathon Help Guide Book
 * directly onto 1024x1536 curved 3D page textures, returning exact hotspot rects
 * so visual elements and 3D-projected clicks never drift.
 */

export const HELP_SPREAD_COUNT = 5;

export const HELP_URLS = {
  github: "https://github.com/TairTasNis/OinaKitap",
  drive: "https://drive.google.com/drive/folders/1Hrb-n4ZjDw5T03tUryd-E2MCfvRxH1aO?usp=sharing",
  live: "https://kitap.ilve.dev",
};

const PAGE_W = 1024;
const PAGE_H = 1536;

const paperBaseCache = {};
const canvasSlots = {};

function getPaperBase(side) {
  if (paperBaseCache[side]) return paperBaseCache[side];
  if (window.BookTextures?.createBlankPageTexture) {
    paperBaseCache[side] = window.BookTextures.createBlankPageTexture({
      side,
      seed: side === "left" ? 731 : 732,
      drawBackArrow: side === "left",
    });
    return paperBaseCache[side];
  }
  const c = document.createElement("canvas");
  c.width = PAGE_W;
  c.height = PAGE_H;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f2ead9";
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  paperBaseCache[side] = c;
  return c;
}

function getSlotCanvas(key) {
  if (!canvasSlots[key]) {
    const c = document.createElement("canvas");
    c.width = PAGE_W;
    c.height = PAGE_H;
    canvasSlots[key] = c;
  }
  return canvasSlots[key];
}

function drawHatch(ctx, x, y, w, h, r, alpha = 0.08, step = 15) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = `rgba(34, 48, 34, ${(alpha * 0.6).toFixed(3)})`;
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = `rgba(38, 30, 22, ${alpha})`;
  ctx.lineWidth = 1.6;
  for (let i = -h; i < w + h; i += step) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + h + 4);
    ctx.lineTo(x + i + h * 0.72, y - 4);
    ctx.stroke();
  }
  ctx.restore();
}

function drawInkRule(ctx, x0, x1, y, dashed = false) {
  ctx.save();
  ctx.strokeStyle = "rgba(48, 38, 28, 0.34)";
  ctx.lineWidth = 2.0;
  ctx.lineCap = "round";
  if (dashed) ctx.setLineDash([10, 7]);
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.quadraticCurveTo((x0 + x1) * 0.5, y - 2, x1, y + 1);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawHeading(ctx, text, x, y, size = 46, align = "left") {
  ctx.save();
  ctx.font = `700 ${size}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(38, 30, 22, 0.14)";
  ctx.fillText(text, x + 2, y + 2);
  ctx.fillStyle = "rgba(24, 18, 13, 0.94)";
  ctx.fillText(text, x, y);
  ctx.restore();
}

function wrapLines(ctx, text, maxW) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  if (!words.length) return lines;
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${cur} ${words[i]}`;
    if (ctx.measureText(next).width <= maxW) {
      cur = next;
    } else {
      lines.push(cur);
      cur = words[i];
    }
  }
  lines.push(cur);
  return lines;
}

function drawParagraph(ctx, text, x, y, maxW, fontSize = 25, lineH = 35, color = "rgba(38, 29, 21, 0.90)", weight = "400") {
  ctx.save();
  ctx.font = `${weight} ${fontSize}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = color;
  const lines = wrapLines(ctx, text, maxW);
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], x, y + i * lineH);
  }
  ctx.restore();
  return y + lines.length * lineH;
}

function drawPageNum(ctx, num, side) {
  const cx = side === "left" ? 482 : 534;
  ctx.save();
  ctx.font = 'italic 24px Georgia, "Times New Roman", serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(72, 58, 44, 0.65)";
  ctx.fillText(`— ${num} —`, cx, 1466);
  ctx.restore();
}

function drawNavPill(ctx, { x, y, w, h, label, hovered, accent = false }) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (hovered || accent) {
    drawHatch(ctx, x, y, w, h, 14, hovered ? 0.13 : 0.065, hovered ? 12 : 16);
  } else {
    ctx.fillStyle = "rgba(42, 34, 24, 0.04)";
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
  }
  ctx.strokeStyle = hovered
    ? accent
      ? "#165432"
      : "rgba(22, 16, 12, 0.94)"
    : accent
    ? "rgba(24, 92, 54, 0.82)"
    : "rgba(46, 36, 26, 0.56)";
  ctx.lineWidth = hovered ? 3.2 : 2.3;
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, w - 2, h - 2, 14);
  ctx.stroke();

  ctx.font = '700 28px Georgia, "Times New Roman", serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = accent ? "#165432" : "rgba(24, 18, 13, 0.94)";
  ctx.fillText(label, x + w * 0.5, y + h * 0.52);
  ctx.restore();
}

function drawLangSwitchOnRight(ctx, lang, hovered, hotspots) {
  const x = 758;
  const y = 104;
  const w = 154;
  const h = 50;
  const isRu = lang !== "en";

  ctx.save();
  ctx.fillStyle = "rgba(42, 34, 24, 0.05)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 25);
  ctx.fill();
  ctx.strokeStyle = "rgba(46, 36, 26, 0.45)";
  ctx.lineWidth = 2.0;
  ctx.stroke();

  const halfW = w * 0.5;
  // RU half
  if (isRu || hovered === "lang-ru") {
    ctx.fillStyle = isRu ? "rgba(26, 90, 52, 0.88)" : "rgba(46, 36, 26, 0.12)";
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 3, halfW - 4, h - 6, 22);
    ctx.fill();
  }
  // EN half
  if (!isRu || hovered === "lang-en") {
    ctx.fillStyle = !isRu ? "rgba(26, 90, 52, 0.88)" : "rgba(46, 36, 26, 0.12)";
    ctx.beginPath();
    ctx.roundRect(x + halfW + 1, y + 3, halfW - 4, h - 6, 22);
    ctx.fill();
  }

  ctx.font = '700 23px Georgia, "Times New Roman", serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = isRu ? "#faf6ea" : "rgba(42, 32, 24, 0.82)";
  ctx.fillText("RU", x + halfW * 0.5, y + h * 0.52);
  ctx.fillStyle = !isRu ? "#faf6ea" : "rgba(42, 32, 24, 0.82)";
  ctx.fillText("EN", x + halfW * 1.5, y + h * 0.52);
  ctx.restore();

  hotspots.push({
    id: "lang-ru",
    kind: "lang",
    lang: "ru",
    side: "right",
    x,
    y,
    w: halfW,
    h,
    label: "Русский",
  });
  hotspots.push({
    id: "lang-en",
    kind: "lang",
    lang: "en",
    side: "right",
    x: x + halfW,
    y,
    w: halfW,
    h,
    label: "English",
  });
}

function drawStepBox(ctx, { num, title, body, x, y, w }) {
  ctx.save();
  ctx.font = '400 24px Georgia, "Times New Roman", serif';
  const bodyLines = wrapLines(ctx, body, w - 82);
  const h = Math.max(96, 52 + bodyLines.length * 32 + 16);

  ctx.fillStyle = "rgba(42, 34, 24, 0.04)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = "rgba(56, 44, 32, 0.28)";
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Circle badge with step number
  const cx = x + 36;
  const cy = y + 40;
  ctx.fillStyle = "#1d5636";
  ctx.beginPath();
  ctx.arc(cx, cy, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '700 24px Georgia, "Times New Roman", serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#faf6ea";
  ctx.fillText(String(num), cx, cy + 1);

  // Title
  ctx.font = '700 26px Georgia, "Times New Roman", serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(22, 16, 12, 0.96)";
  ctx.fillText(title, x + 70, y + 18);

  // Body lines
  ctx.font = '400 24px Georgia, "Times New Roman", serif';
  ctx.fillStyle = "rgba(44, 34, 25, 0.90)";
  for (let i = 0; i < bodyLines.length; i++) {
    ctx.fillText(bodyLines[i], x + 70, y + 54 + i * 32);
  }
  ctx.restore();
  return y + h + 16;
}

function drawExternalCard(ctx, { id, side, x, y, w, h, title, desc, urlText, url, hovered }, hotspots) {
  const isHov = hovered === id;
  ctx.save();
  if (isHov) {
    drawHatch(ctx, x, y, w, h, 14, 0.11, 13);
  } else {
    ctx.fillStyle = "rgba(255, 252, 244, 0.42)";
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
  }
  ctx.strokeStyle = isHov ? "#165432" : "rgba(44, 34, 24, 0.50)";
  ctx.lineWidth = isHov ? 3.2 : 2.2;
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, w - 2, h - 2, 14);
  ctx.stroke();

  ctx.font = '700 28px Georgia, "Times New Roman", serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#165432";
  ctx.fillText(title, x + 22, y + 18);

  ctx.textAlign = "right";
  ctx.fillText("↗", x + w - 20, y + 16);

  drawParagraph(ctx, desc, x + 22, y + 58, w - 44, 23, 30, "rgba(44, 34, 25, 0.88)");

  ctx.font = '600 21px Consolas, "Courier New", monospace';
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillStyle = "#22557a";
  ctx.fillText(urlText, x + 22, y + h - 16);
  ctx.restore();

  hotspots.push({ id, kind: "external", side, x, y, w, h, url, label: title });
}

// =========================================================================
// SPREAD 0: Contents (Left, p.1) + About OinaKitap & Platforms (Right, p.2)
// =========================================================================
function drawSpread0(lCtx, rCtx, lang, hovered, hotspots) {
  const en = lang === "en";

  // --- LEFT PAGE (p. 1): Table of Contents ---
  drawHeading(lCtx, en ? "Guide Book" : "Справочник", 244, 134, 50, "left");
  lCtx.save();
  lCtx.font = 'italic 25px Georgia, "Times New Roman", serif';
  lCtx.textAlign = "left";
  lCtx.textBaseline = "middle";
  lCtx.fillStyle = "#1d5636";
  lCtx.fillText(en ? "✦ For Hackathon Jury · OinaKitap" : "✦ Для жюри хакатона · OinaKitap", 110, 206);
  lCtx.restore();
  drawInkRule(lCtx, 110, 854, 236, true);

  lCtx.save();
  lCtx.font = '700 24px Georgia, "Times New Roman", serif';
  lCtx.fillStyle = "rgba(68, 54, 40, 0.78)";
  lCtx.textAlign = "left";
  lCtx.textBaseline = "middle";
  lCtx.fillText(en ? "CONTENTS (CLICK TO FLIP)" : "ОГЛАВЛЕНИЕ (НАЖМИТЕ ДЛЯ ПЕРЕХОДА)", 110, 274);
  lCtx.restore();

  const tocItems = en
    ? [
        { id: "toc-0", num: "01", title: "About OinaKitap & Platforms", page: "p. 2", target: 0 },
        { id: "toc-1", num: "02", title: "Project Links: GitHub & Assets", page: "p. 3", target: 1 },
        { id: "toc-2", num: "03", title: "UI & Controls Guide", page: "p. 4", target: 1 },
        { id: "toc-3", num: "04", title: "Tutorial: Classic Mode", page: "p. 5–6", target: 2 },
        { id: "toc-4", num: "05", title: "All 14 Round Modifiers", page: "p. 7–8", target: 3 },
        { id: "toc-5", num: "06", title: "Tutorial: Redacted Mode", page: "p. 9–10", target: 4 },
      ]
    : [
        { id: "toc-0", num: "01", title: "О проекте и платформах", page: "стр. 2", target: 0 },
        { id: "toc-1", num: "02", title: "Ссылки: GitHub и Ассеты", page: "стр. 3", target: 1 },
        { id: "toc-2", num: "03", title: "Гид по интерфейсу (UI)", page: "стр. 4", target: 1 },
        { id: "toc-3", num: "04", title: "Обучение: Режим «Классика»", page: "стр. 5–6", target: 2 },
        { id: "toc-4", num: "05", title: "Все 14 модификаторов раундов", page: "стр. 7–8", target: 3 },
        { id: "toc-5", num: "06", title: "Обучение: Режим «Замазано»", page: "стр. 9–10", target: 4 },
      ];

  let ty = 304;
  const rowX = 110;
  const rowW = 744;
  const rowH = 88;
  for (const item of tocItems) {
    const isHov = hovered === item.id;
    const isHere = item.target === 0;
    lCtx.save();
    if (isHov || isHere) {
      drawHatch(lCtx, rowX, ty, rowW, rowH, 13, isHov ? 0.12 : 0.06, isHov ? 12 : 17);
    } else {
      lCtx.fillStyle = "rgba(42, 34, 24, 0.035)";
      lCtx.beginPath();
      lCtx.roundRect(rowX, ty, rowW, rowH, 13);
      lCtx.fill();
    }
    lCtx.strokeStyle = isHov
      ? "#165432"
      : isHere
      ? "rgba(26, 86, 52, 0.72)"
      : "rgba(52, 40, 28, 0.34)";
    lCtx.lineWidth = isHov ? 3.2 : isHere ? 2.6 : 1.9;
    lCtx.beginPath();
    lCtx.roundRect(rowX + 1, ty + 1, rowW - 2, rowH - 2, 13);
    lCtx.stroke();

    // Chapter badge
    lCtx.fillStyle = isHere || isHov ? "#185432" : "rgba(56, 44, 32, 0.80)";
    lCtx.beginPath();
    lCtx.roundRect(rowX + 16, ty + 19, 50, 50, 11);
    lCtx.fill();
    lCtx.font = '700 24px Georgia, "Times New Roman", serif';
    lCtx.textAlign = "center";
    lCtx.textBaseline = "middle";
    lCtx.fillStyle = "#faf6ea";
    lCtx.fillText(item.num, rowX + 41, ty + 45);

    lCtx.font = '700 26px Georgia, "Times New Roman", serif';
    lCtx.textAlign = "left";
    lCtx.fillStyle = isHov ? "#144b2c" : "rgba(24, 18, 13, 0.94)";
    lCtx.fillText(item.title, rowX + 82, ty + 45);

    lCtx.font = 'italic 22px Georgia, "Times New Roman", serif';
    lCtx.textAlign = "right";
    lCtx.fillStyle = "rgba(74, 60, 46, 0.76)";
    lCtx.fillText(`${item.page} →`, rowX + rowW - 20, ty + 45);
    lCtx.restore();

    if (item.target > 0) {
      hotspots.push({
        id: item.id,
        kind: "flip",
        targetSpread: item.target,
        side: "left",
        x: rowX,
        y: ty,
        w: rowW,
        h: rowH,
        label: item.title,
      });
    }
    ty += rowH + 12;
  }

  // Quick Direct External Links Box at bottom of Page 1
  drawInkRule(lCtx, 110, 854, 926, true);
  lCtx.save();
  lCtx.font = '700 23px Georgia, "Times New Roman", serif';
  lCtx.fillStyle = "rgba(68, 54, 40, 0.78)";
  lCtx.textAlign = "left";
  lCtx.textBaseline = "middle";
  lCtx.fillText(en ? "QUICK LINKS (OPEN IN NEW TAB)" : "БЫСТРЫЕ ССЫЛКИ (В НОВОЙ ВКЛАДКЕ)", 110, 962);
  lCtx.restore();

  drawExternalCard(
    lCtx,
    {
      id: "quick-github",
      side: "left",
      x: 110,
      y: 994,
      w: 744,
      h: 156,
      title: en ? "💻 GitHub Repository" : "💻 GitHub репозиторий проекта",
      desc: en
        ? "Full source code: WebGL2 3D engine, Firebase multiplayer & Tauri client"
        : "Исходный код: 3D WebGL2-движок, Firebase мультиплеер и Tauri .exe",
      urlText: "github.com/TairTasNis/OinaKitap",
      url: HELP_URLS.github,
      hovered,
    },
    hotspots
  );

  drawExternalCard(
    lCtx,
    {
      id: "quick-drive",
      side: "left",
      x: 110,
      y: 1170,
      w: 744,
      h: 156,
      title: en ? "📁 Project Assets (Google Drive)" : "📁 Папка с ассетами (Google Drive)",
      desc: en
        ? "Covers, 3D renders, SFX samples & bilingual Gemini TTS voice-overs"
        : "Обложки книг, рендеры, звуковые эффекты и озвучка RU / EN",
      urlText: "drive.google.com/drive/folders/1Hrb-n4Z…",
      url: HELP_URLS.drive,
      hovered,
    },
    hotspots
  );

  drawPageNum(lCtx, 1, "left");

  // --- RIGHT PAGE (p. 2): About OinaKitap & Cross-Platform Highlights ---
  drawLangSwitchOnRight(rCtx, lang, hovered, hotspots);

  rCtx.save();
  rCtx.font = '700 22px Georgia, "Times New Roman", serif';
  rCtx.fillStyle = "#1d5636";
  rCtx.textAlign = "left";
  rCtx.textBaseline = "middle";
  rCtx.fillText(en ? "01 · ABOUT THE PROJECT" : "01 · О ПРОЕКТЕ", 156, 128);
  rCtx.restore();

  drawHeading(rCtx, "OinaKitap", 156, 184, 54, "left");
  drawInkRule(rCtx, 156, 912, 224, false);

  let ry = drawParagraph(
    rCtx,
    en
      ? "OinaKitap turns textbook memorization into a tense, social, and hilarious 3D classroom game. Players read real facts at 250 WPM on a 3D desk, answer tricky quizzes & traps, sneak paper cheat sheets, catch cheaters, bluff with fake cheats, or play a Jackbox-style party mode with AI voice-over."
      : "OinaKitap превращает изучение фактов из учебников в азартную и весёлую 3D-игру в школьном классе. Игроки читают реальные факты со скоростью 250 сл/мин за 3D-партой, проходят тесты с ловушками, достают шпаргалки, палят списывающих, разводят байтом или играют в Jackbox-шоу «Замазано»!",
    156,
    248,
    754,
    25,
    35
  );

  // Cross-platform OS badges
  ry += 20;
  rCtx.save();
  rCtx.font = '700 23px Georgia, "Times New Roman", serif';
  rCtx.fillStyle = "#1a5233";
  rCtx.textAlign = "left";
  rCtx.textBaseline = "top";
  rCtx.fillText(en ? "WORKS ON ANY DEVICE:" : "РАБОТАЕТ НА ЛЮБЫХ УСТРОЙСТВАХ:", 156, ry);
  rCtx.restore();
  ry += 38;

  const pills = en
    ? ["📱 Android", "📱 iOS", "💻 Windows (.exe)", "🍎 macOS", "🐧 Linux", "🌐 Web Browser"]
    : ["📱 Android", "📱 iOS", "💻 Windows (.exe)", "🍎 macOS", "🐧 Linux", "🌐 Браузер"];
  let px = 156;
  let py = ry;
  rCtx.save();
  rCtx.font = '700 22px Georgia, "Times New Roman", serif';
  for (const pl of pills) {
    const pw = rCtx.measureText(pl).width + 30;
    if (px + pw > 912) {
      px = 156;
      py += 50;
    }
    rCtx.fillStyle = "rgba(26, 90, 52, 0.11)";
    rCtx.beginPath();
    rCtx.roundRect(px, py, pw, 40, 20);
    rCtx.fill();
    rCtx.strokeStyle = "rgba(26, 90, 52, 0.48)";
    rCtx.lineWidth = 1.8;
    rCtx.stroke();
    rCtx.fillStyle = "#15462a";
    rCtx.textAlign = "center";
    rCtx.textBaseline = "middle";
    rCtx.fillText(pl, px + pw * 0.5, py + 21);
    px += pw + 12;
  }
  rCtx.restore();
  ry = py + 62;

  // 4 Key Project Feature Boxes
  const feats = en
    ? [
        {
          t: "🌍 Cross-Platform by Design",
          b: "Mobile phones get automatic landscape fullscreen, tap-to-zoom facts & long-press inspect. Desktops run in browser or lightweight Tauri .exe.",
        },
        {
          t: "🎨 Custom Zero-Bundler WebGL2 PBR",
          b: "Hand-crafted 3D book physics, volumetric classroom sunbeams, procedural PBR wood/slate textures & chalk UI with zero heavy frameworks.",
        },
        {
          t: "👥 16-Player Realtime + Smart AI Bots",
          b: "Firebase RTDB rooms with shareable /room/XXXX links, unique 3D skins, Community Textbook Editor, plus 0–15 bots with 3 difficulties.",
        },
        {
          t: "🎙 Bilingual Gemini 3.8 Flash TTS Host",
          b: "58 expressive studio voice lines (RU & EN), 20 crisp SFX, and an adaptive 4-mood cozy classroom soundtrack.",
        },
      ]
    : [
        {
          t: "🌍 Настоящая кроссплатформенность",
          b: "На Android и iOS — авто-фулскрин в горизонте, зум факта по тапу и долгое нажатие. На Windows, macOS и Linux — браузер или клиент .exe (Tauri).",
        },
        {
          t: "🎨 Собственный WebGL2 PBR-движок",
          b: "Физика 3D-книги, солнечные лучи из окна, процедурные PBR-текстуры дерева и доски, штриховатый меловой UI — без сборщиков.",
        },
        {
          t: "👥 Мультиплеер до 16 игроков и боты",
          b: "Firebase RTDB, прямые ссылки /room/XXXX, уникальные 3D-скины, редактор учебников сообщества и 0–15 умных ботов (3 сложности).",
        },
        {
          t: "🎙 Двуязычная озвучка Gemini 3.8 Flash TTS",
          b: "58 выразительных реплик ведущего (RU и EN), 20 звуков интерфейса и адаптивный 4-настроенческий школьный саундтрек.",
        },
      ];

  for (const f of feats) {
    rCtx.save();
    rCtx.font = '400 22px Georgia, "Times New Roman", serif';
    const lines = wrapLines(rCtx, f.b, 718);
    const bh = 44 + lines.length * 29 + 14;
    rCtx.fillStyle = "rgba(42, 34, 24, 0.04)";
    rCtx.beginPath();
    rCtx.roundRect(156, ry, 756, bh, 12);
    rCtx.fill();
    rCtx.strokeStyle = "rgba(56, 44, 32, 0.25)";
    rCtx.lineWidth = 1.6;
    rCtx.stroke();

    rCtx.font = '700 25px Georgia, "Times New Roman", serif';
    rCtx.fillStyle = "#16502f";
    rCtx.textAlign = "left";
    rCtx.textBaseline = "top";
    rCtx.fillText(f.t, 174, ry + 12);

    rCtx.font = '400 22px Georgia, "Times New Roman", serif';
    rCtx.fillStyle = "rgba(42, 33, 24, 0.90)";
    for (let i = 0; i < lines.length; i++) {
      rCtx.fillText(lines[i], 174, ry + 45 + i * 29);
    }
    rCtx.restore();
    ry += bh + 12;
  }

  // Bottom-right Next button
  const nextRect = { x: 540, y: 1338, w: 372, h: 78 };
  drawNavPill(rCtx, {
    ...nextRect,
    label: en ? "Links & UI Guide →" : "Ссылки и UI-гид →",
    hovered: hovered === "nav-next",
    accent: true,
  });
  hotspots.push({
    id: "nav-next",
    kind: "flip",
    targetSpread: 1,
    side: "right",
    ...nextRect,
    label: en ? "Links & UI Guide" : "Ссылки и UI-гид",
  });

  drawPageNum(rCtx, 2, "right");
}

// =========================================================================
// SPREAD 1: Project Links & Assets (Left, p.3) + UI Guide (Right, p.4)
// =========================================================================
function drawSpread1(lCtx, rCtx, lang, hovered, hotspots) {
  const en = lang === "en";

  // --- LEFT PAGE (p. 3): Project Links & Assets ---
  drawHeading(lCtx, en ? "Project Links" : "Ссылки и ассеты", 244, 134, 48, "left");
  lCtx.save();
  lCtx.font = 'italic 24px Georgia, "Times New Roman", serif';
  lCtx.fillStyle = "#1d5636";
  lCtx.textAlign = "left";
  lCtx.textBaseline = "middle";
  lCtx.fillText(en ? "02 · Repository, Media & Live App" : "02 · Репозиторий, материалы и демо", 110, 206);
  lCtx.restore();
  drawInkRule(lCtx, 110, 854, 236, true);

  drawParagraph(
    lCtx,
    en
      ? "Click any card below to open the project source code, raw 3D/audio assets folder, or live web deployment in a new tab:"
      : "Нажмите на любую карточку ниже, чтобы открыть исходный код, исходные 3D/аудио ассеты или живую веб-версию в новой вкладке:",
    110,
    258,
    744,
    24,
    34
  );

  drawExternalCard(
    lCtx,
    {
      id: "ext-github",
      side: "left",
      x: 110,
      y: 356,
      w: 744,
      h: 196,
      title: en ? "💻 GitHub Repository" : "💻 GitHub репозиторий",
      desc: en
        ? "Complete frontend modules, custom WebGL2 book & classroom engine, Tauri desktop .exe wrapper, Firebase RTDB multiplayer & architecture docs."
        : "Полный исходный код фронтенда, WebGL2-движок книги и класса, desktop-клиент Tauri (.exe), мультиплеер Firebase RTDB и документация.",
      urlText: "https://github.com/TairTasNis/OinaKitap",
      url: HELP_URLS.github,
      hovered,
    },
    hotspots
  );

  drawExternalCard(
    lCtx,
    {
      id: "ext-drive",
      side: "left",
      x: 110,
      y: 576,
      w: 744,
      h: 196,
      title: en ? "📁 Project Assets (Google Drive)" : "📁 Папка с ассетами (Google Drive)",
      desc: en
        ? "Original book covers, desk art, 3D book renders, Kenney CC0 sound effects, and all 58 Russian & English Gemini 3.8 Flash TTS clips."
        : "Исходные обложки учебников, текстуры парты, рендеры, звуковые эффекты CC0 и все 58 клипов русской и английской озвучки Gemini TTS.",
      urlText: "drive.google.com/drive/folders/1Hrb-n4ZjDw5T03tUryd…",
      url: HELP_URLS.drive,
      hovered,
    },
    hotspots
  );

  drawExternalCard(
    lCtx,
    {
      id: "ext-live",
      side: "left",
      x: 110,
      y: 796,
      w: 744,
      h: 184,
      title: en ? "🌐 Live Web Version (kitap.ilve.dev)" : "🌐 Онлайн-версия (kitap.ilve.dev)",
      desc: en
        ? "Zero-install cross-platform web app deployed on Vercel + Cloudflare with direct shareable room URLs (/room/XXXX)."
        : "Работает мгновенно без установки на телефонах и ПК (Vercel + Cloudflare) с прямыми ссылками на комнаты (/room/КОД).",
      urlText: "https://kitap.ilve.dev",
      url: HELP_URLS.live,
      hovered,
    },
    hotspots
  );

  // Tech stack summary card
  lCtx.save();
  lCtx.fillStyle = "rgba(26, 62, 42, 0.08)";
  lCtx.beginPath();
  lCtx.roundRect(110, 1008, 744, 280, 14);
  lCtx.fill();
  lCtx.strokeStyle = "rgba(26, 86, 52, 0.42)";
  lCtx.lineWidth = 2.0;
  lCtx.setLineDash([10, 7]);
  lCtx.stroke();
  lCtx.setLineDash([]);
  lCtx.font = '700 25px Georgia, "Times New Roman", serif';
  lCtx.fillStyle = "#16502f";
  lCtx.textAlign = "left";
  lCtx.textBaseline = "top";
  lCtx.fillText(en ? "⚙ Architecture & Tech Stack" : "⚙ Архитектура и технологии", 134, 1028);
  drawParagraph(
    lCtx,
    en
      ? "• WebGL2 PBR Engine — 0 frameworks, pure native ES modules\n• Cross-Platform — Android / iOS Web + Windows Tauri .exe + macOS/Linux\n• Realtime Sync — Firebase RTDB (europe-west1), atomic skin transactions\n• AI Audio — Gemini 3.8 Flash TTS (58 RU/EN lines) + Web Audio Synth"
      : "• WebGL2 PBR-движок — без фреймворков и сборщиков, чистые ES-модули\n• Кроссплатформенность — Android / iOS + Windows Tauri .exe + macOS/Linux\n• Мультиплеер — Firebase RTDB (europe-west1), атомарные транзакции\n• Озвучка и звук — Gemini 3.8 Flash TTS (58 клипов RU/EN) + Web Audio",
    134,
    1070,
    696,
    22,
    33
  );
  lCtx.restore();

  const prevRect = { x: 110, y: 1338, w: 320, h: 78 };
  drawNavPill(lCtx, {
    ...prevRect,
    label: en ? "← Contents" : "← Оглавление",
    hovered: hovered === "nav-prev",
  });
  hotspots.push({ id: "nav-prev", kind: "flip", targetSpread: 0, side: "left", ...prevRect, label: "Contents" });
  drawPageNum(lCtx, 3, "left");

  // --- RIGHT PAGE (p. 4): UI Interface Guide ---
  drawLangSwitchOnRight(rCtx, lang, hovered, hotspots);
  rCtx.save();
  rCtx.font = '700 22px Georgia, "Times New Roman", serif';
  rCtx.fillStyle = "#1d5636";
  rCtx.textAlign = "left";
  rCtx.textBaseline = "middle";
  rCtx.fillText(en ? "03 · NAVIGATION & CONTROLS" : "03 · НАВИГАЦИЯ И УПРАВЛЕНИЕ", 156, 128);
  rCtx.restore();
  drawHeading(rCtx, en ? "UI Interface Guide" : "Гид по интерфейсу (UI)", 156, 182, 46, "left");
  drawInkRule(rCtx, 156, 912, 222, false);

  const uiSteps = en
    ? [
        {
          num: 1,
          title: "3D Setup Book (Spread 1)",
          body: "Pick Match Mode (Classic or Redacted) at the top, then choose Play with Bots (0–15 bots, 3 difficulties) or Multiplayer (Create Room / Join 4-letter code).",
        },
        {
          num: 2,
          title: "Book Inspector (Right-Click / Long Press)",
          body: "Right-click any textbook on PC — or press & hold on mobile — to view all facts, quiz questions, trap flags, reading speed & answers.",
        },
        {
          num: 3,
          title: "Community Textbooks Editor",
          body: "Expand Community Textbooks -> + Create Textbook. Add facts on the left, click + next to a fact for A/B/C/D questions with custom points & timers, then Publish live.",
        },
        {
          num: 4,
          title: "Multiplayer Lobby (Spread 2)",
          body: "Scroll the left page with mouse wheel to switch mode, book, rounds, modifier chances & weights. Right page: nickname, 16-player list & hanger skin picker.",
        },
        {
          num: 5,
          title: "Settings & Dual Languages",
          body: "Control SFX volume, soundtrack volume, Interface Language (RU/EN), Voice-Over Language (RU/EN) & Fullscreen from Menu or Pause (Esc).",
        },
      ]
    : [
        {
          num: 1,
          title: "3D-книга выбора режима (1-й разворот)",
          body: "Сверху слева выберите режим матча («Классика» или «Замазано»), затем «Игра с ботами» (0–15 ботов, 3 сложности) или «Мультиплеер» (создать / 4-буквенный код).",
        },
        {
          num: 2,
          title: "Инспектор учебника (ПКМ / долгое нажатие)",
          body: "Нажмите ПКМ по любой книге (или зажмите палец на телефоне), чтобы посмотреть все факты, тестовые вопросы, ловушки и настройки книги.",
        },
        {
          num: 3,
          title: "Редактор учебников сообщества",
          body: "Раскройте «Учебники сообщества» → «+ Создать учебник». Слева добавляйте факты, кнопкой «+» — вопросы A/B/C/D с баллами и временем, затем «Опубликовать».",
        },
        {
          num: 4,
          title: "Лобби комнаты (2-й разворот)",
          body: "Левая страница листается колёсиком: смена режима, книги, числа раундов, шансов и весов 14 модификаторов. Справа — ник, список до 16 игроков и вешалка скинов.",
        },
        {
          num: 5,
          title: "Настройки и языки (RU / EN)",
          body: "Регулируйте громкость эффектов и музыки, отдельно выбирайте язык интерфейса и язык озвучки ведущего, а также полный экран.",
        },
      ];

  let uy = 248;
  for (const st of uiSteps) {
    uy = drawStepBox(rCtx, { ...st, x: 156, y: uy, w: 756 });
  }

  const nextRect = { x: 540, y: 1338, w: 372, h: 78 };
  drawNavPill(rCtx, {
    ...nextRect,
    label: en ? "Classic Mode →" : "Режим «Классика» →",
    hovered: hovered === "nav-next",
    accent: true,
  });
  hotspots.push({ id: "nav-next", kind: "flip", targetSpread: 2, side: "right", ...nextRect, label: "Classic Mode" });
  drawPageNum(rCtx, 4, "right");
}

// =========================================================================
// SPREAD 2: Classic Mode Tutorial (Left p.5 + Right p.6)
// =========================================================================
function drawSpread2(lCtx, rCtx, lang, hovered, hotspots) {
  const en = lang === "en";

  // --- LEFT PAGE (p. 5): Classic Basics ---
  drawHeading(lCtx, en ? "Classic Mode" : "Режим «Классика»", 244, 134, 48, "left");
  lCtx.save();
  lCtx.font = 'italic 24px Georgia, "Times New Roman", serif';
  lCtx.fillStyle = "#1d5636";
  lCtx.textAlign = "left";
  lCtx.textBaseline = "middle";
  lCtx.fillText(en ? "04 · Tutorial · Reading, Quiz & Modifiers" : "04 · Обучение · Чтение, тест и модификаторы", 110, 206);
  lCtx.restore();
  drawInkRule(lCtx, 110, 854, 236, true);

  let ly = drawParagraph(
    lCtx,
    en
      ? "A 7-round battle of memory, speed, nerve, and classroom mind-games inside a sunlit 3D classroom:"
      : "7 напряжённых раундов в солнечном 3D-классе: проверьте память, реакцию и умение ловить списывающих!",
    110,
    256,
    744,
    25,
    35
  );
  ly += 18;

  const leftSteps = en
    ? [
        {
          num: 1,
          title: "Fact Reading Phase (250 WPM)",
          body: "Read the fact in your 3D book and memorize exact numbers & details. Tip: click or tap the open fact to zoom it full-screen with the live countdown timer!",
        },
        {
          num: 2,
          title: "A/B/C/D Quiz & Trap Questions",
          body: "Answer 3 main questions plus 1 tricky Trap Question per fact. Faster correct answers earn 50–100 points, followed by a chalk distribution chart of the whole class.",
        },
        {
          num: 3,
          title: "14 Chaotic Round Modifiers",
          body: "As rounds progress, wild classroom twists activate: Lights Out (cursor flashlight), Coffee Stain, No Vowels, Mystery Bag (hidden scores), Double Snitch, Blitz & more!",
        },
      ]
    : [
        {
          num: 1,
          title: "Этап чтения факта (250 слов/мин)",
          body: "Внимательно запоминайте числа и детали факта в 3D-тетради. Совет: нажмите на факт на парте, чтобы приблизить его крупно вместе с таймером!",
        },
        {
          num: 2,
          title: "Тест A/B/C/D и вопросы-ловушки",
          body: "По каждому факту — 3 основных вопроса и 1 коварная ловушка на мелкие детали. За скорость начисляется 50–100 очков, затем рисуется меловой график ответов класса.",
        },
        {
          num: 3,
          title: "14 модификаторов раундов",
          body: "С каждым раундом растёт шанс необычных событий: «Выключили свет» (фонарик), «Пятно от кофе», «Без гласных», «Кот в мешке», «Двойной донос», «Блиц» и др.",
        },
      ];

  for (const st of leftSteps) {
    ly = drawStepBox(lCtx, { ...st, x: 110, y: ly, w: 744 });
  }

  const prevRect = { x: 110, y: 1338, w: 340, h: 78 };
  drawNavPill(lCtx, {
    ...prevRect,
    label: en ? "← Links & UI" : "← Ссылки и UI",
    hovered: hovered === "nav-prev",
  });
  hotspots.push({ id: "nav-prev", kind: "flip", targetSpread: 1, side: "left", ...prevRect, label: "Links & UI" });
  drawPageNum(lCtx, 5, "left");

  // --- RIGHT PAGE (p. 6): Social Deduction & End Chalkboard ---
  drawLangSwitchOnRight(rCtx, lang, hovered, hotspots);
  rCtx.save();
  rCtx.font = '700 22px Georgia, "Times New Roman", serif';
  rCtx.fillStyle = "#1d5636";
  rCtx.textAlign = "left";
  rCtx.textBaseline = "middle";
  rCtx.fillText(en ? "04 · CLASSIC MODE (CONT.)" : "04 · КЛАССИКА (ПРОДОЛЖЕНИЕ)", 156, 128);
  rCtx.restore();
  drawHeading(rCtx, en ? "Cheating, Bait & Finale" : "Хитрость и доска итогов", 156, 182, 46, "left");
  drawInkRule(rCtx, 156, 912, 222, false);

  const rightSteps = en
    ? [
        {
          num: 4,
          title: "📝 Cheat Sheet (Hold 0.5s)",
          body: "Pull a crumpled paper cheat sheet with the full fact from under your desk! Careful — your 3D character visibly peeks down so classmates can spot you.",
        },
        {
          num: 5,
          title: "👁 Look Around & Snitch (Space / Button)",
          body: "Hold Look Around and pan the camera (mouse / touch / A–D). Click a classmate who is really cheating to earn ×2 (or ×4!) points. False alarms cost −20 pts!",
        },
        {
          num: 6,
          title: "🎭 Bait Mind-Game (+50 pts)",
          body: "Tap Bait to pretend you're cheating! If a rival tries to snitch on you, they suffer a false alarm penalty while you score a +50 pts bonus!",
        },
        {
          num: 7,
          title: "📋 3D Chalkboard Stats Finale",
          body: "After Round 7, the camera zooms onto the blackboard showing every round's winners by avatar head (hover for nickname), accuracy %, cheats, snitches & full book reader.",
        },
      ]
    : [
        {
          num: 4,
          title: "📝 Шпаргалка (удержание 0.5с)",
          body: "Достаёт из-под парты листок с полным текстом факта! Осторожно: ваш 3D-персонаж заметно наклоняется вниз, и одноклассники могут вас спалить.",
        },
        {
          num: 5,
          title: "👁 Осмотреться и спалить (Пробел / кнопка)",
          body: "Зажмите «Осмотреться» и поверните камеру (мышь / палец / A–D). Клик по реально списывающему даёт ×2 (или ×4!) очков. Ложная тревога: штраф −20.",
        },
        {
          num: 6,
          title: "🎭 Байт (+50 очков)",
          body: "Нажмите «Байт», чтобы притвориться списывающим! Если соперник клюнет и сделает донос — он получит штраф, а вы заработаете +50 очков!",
        },
        {
          num: 7,
          title: "📋 Финальная доска статистики",
          body: "После финала камера приближается к меловой доске: все раунды с головами победителей (наведите для ника), точность %, списывания, доносы и читалка книги.",
        },
      ];

  let ry = 250;
  for (const st of rightSteps) {
    ry = drawStepBox(rCtx, { ...st, x: 156, y: ry, w: 756 });
  }

  const nextRect = { x: 512, y: 1338, w: 400, h: 78 };
  drawNavPill(rCtx, {
    ...nextRect,
    label: en ? "14 Modifiers →" : "Все 14 модификаторов →",
    hovered: hovered === "nav-next",
    accent: true,
  });
  hotspots.push({ id: "nav-next", kind: "flip", targetSpread: 3, side: "right", ...nextRect, label: "14 Modifiers" });
  drawPageNum(rCtx, 6, "right");
}

// =========================================================================
// SPREAD 3: All 14 Round Modifiers (Left p.7: 1–7, Right p.8: 8–14)
// =========================================================================
function drawModifierCard(ctx, { icon, name, desc, x, y, w }) {
  ctx.save();
  ctx.font = '400 22px Georgia, "Times New Roman", serif';
  const lines = wrapLines(ctx, desc, w - 80);
  const h = Math.max(88, 44 + lines.length * 28 + 14);

  ctx.fillStyle = "rgba(42, 34, 24, 0.04)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = "rgba(56, 44, 32, 0.28)";
  ctx.lineWidth = 1.7;
  ctx.stroke();

  ctx.font = '700 30px Georgia, "Times New Roman", serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#16502f";
  ctx.fillText(icon, x + 36, y + h * 0.5);

  ctx.font = '700 25px Georgia, "Times New Roman", serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(22, 16, 12, 0.96)";
  ctx.fillText(name, x + 68, y + 12);

  ctx.font = '400 22px Georgia, "Times New Roman", serif';
  ctx.fillStyle = "rgba(44, 34, 25, 0.90)";
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], x + 68, y + 45 + i * 28);
  }
  ctx.restore();
  return y + h + 11;
}

function drawSpread3Modifiers(lCtx, rCtx, lang, hovered, hotspots) {
  const en = lang === "en";

  // --- LEFT PAGE (p. 7): Modifiers 1–7 + Escalating Chance Rule ---
  drawHeading(lCtx, en ? "14 Modifiers" : "Модификаторы", 244, 134, 48, "left");
  lCtx.save();
  lCtx.font = 'italic 23px Georgia, "Times New Roman", serif';
  lCtx.fillStyle = "#1d5636";
  lCtx.textAlign = "left";
  lCtx.textBaseline = "middle";
  lCtx.fillText(
    en
      ? "05 · Round chance: 0% → 20% → 40% → 60% → 80% → 100% (unique each match)"
      : "05 · Шанс по раундам: 0% → 20% → 40% → 60% → 80% → 100% (не повторяются)",
    110,
    206
  );
  lCtx.restore();
  drawInkRule(lCtx, 110, 854, 234, true);

  const modsLeft = en
    ? [
        { icon: "⚡", name: "Speed Reading", desc: "Reading time for the textbook fact is cut in half." },
        { icon: "✨", name: "Double Points", desc: "Every correct quiz answer awards ×2 points." },
        { icon: "⏱", name: "Blitz Quiz", desc: "Time to answer each quiz question is cut in half." },
        { icon: "🚫", name: "No Cheating", desc: "The Cheat Sheet is completely disabled this round." },
        { icon: "👁", name: "Double Snitch", desc: "Catching a real cheater grants ×4 points instead of ×2!" },
        { icon: "⚖", name: "Harsh Penalty", desc: "False alarm snitch penalty is doubled (−40 pts)." },
        { icon: "😈", name: "Impunity", desc: "Look Around is disabled, but quiz answer time is slashed." },
      ]
    : [
        { icon: "⚡", name: "Быстрое чтение", desc: "Время на чтение факта сокращается вдвое." },
        { icon: "✨", name: "Двойные баллы", desc: "Двойные очки (×2) за каждый правильный ответ." },
        { icon: "⏱", name: "Блиц-тест", desc: "Время на ответы в тесте сокращается вдвое." },
        { icon: "🚫", name: "Без списывания", desc: "Шпаргалку в этом раунде достать нельзя." },
        { icon: "👁", name: "Двойной донос", desc: "Успешный донос на списывающего даёт ×4 очки!" },
        { icon: "⚖", name: "Жёсткий штраф", desc: "Штраф за ложный донос увеличен вдвое (−40 очков)." },
        { icon: "😈", name: "Безнаказанность", desc: "«Осмотреться» отключено, но время на ответы сильно урезано." },
      ];

  let ly = 252;
  for (const m of modsLeft) {
    ly = drawModifierCard(lCtx, { ...m, x: 110, y: ly, w: 744 });
  }

  const prevRect = { x: 110, y: 1338, w: 320, h: 78 };
  drawNavPill(lCtx, {
    ...prevRect,
    label: en ? "← Classic" : "← Классика",
    hovered: hovered === "nav-prev",
  });
  hotspots.push({ id: "nav-prev", kind: "flip", targetSpread: 2, side: "left", ...prevRect, label: "Classic" });
  drawPageNum(lCtx, 7, "left");

  // --- RIGHT PAGE (p. 8): Modifiers 8–14 + Lobby Customization Note ---
  drawLangSwitchOnRight(rCtx, lang, hovered, hotspots);
  rCtx.save();
  rCtx.font = '700 22px Georgia, "Times New Roman", serif';
  rCtx.fillStyle = "#1d5636";
  rCtx.textAlign = "left";
  rCtx.textBaseline = "middle";
  rCtx.fillText(en ? "05 · ROUND MODIFIERS (8–14)" : "05 · МОДИФИКАТОРЫ (8–14)", 156, 128);
  rCtx.restore();
  drawHeading(rCtx, en ? "Chaos & Mind-Games" : "События и интриги", 156, 182, 46, "left");
  drawInkRule(rCtx, 156, 912, 222, false);

  const modsRight = en
    ? [
        { icon: "☕", name: "Coffee Stain", desc: "An espresso blotch covers words on the page (cheat sheet is clean!)." },
        { icon: "🔦", name: "Lights Out", desc: "Classroom goes dark — read the text using a cursor/finger flashlight." },
        { icon: "🔤", name: "No Vowels", desc: "All vowels vanish from the fact text while reading!" },
        { icon: "💥", name: "Mistake Penalty", desc: "Wrong quiz answers deduct −40 points from your score." },
        { icon: "🤝", name: "Underdog Boost", desc: "Last place earns ×2 points while the leader earns half." },
        { icon: "🔥", name: "Honest Streak", desc: "Answer every question right without cheating → +150 bonus pts!" },
        { icon: "🎁", name: "Mystery Bag", desc: "This round's points stay hidden until the grand finale!" },
      ]
    : [
        { icon: "☕", name: "Пролитый кофе", desc: "Клякса закрывает часть слов в книге (в шпаргалке всё чисто!)." },
        { icon: "🔦", name: "Выключили свет", desc: "Страница тёмная — текст виден только в круге фонарика." },
        { icon: "🔤", name: "Пропали гласные", desc: "Из текста факта пропадают все гласные буквы!" },
        { icon: "💥", name: "Цена ошибки", desc: "За неверный ответ в тесте очки уходят в минус (−40)." },
        { icon: "🤝", name: "Помощь отстающим", desc: "Последнее место получает ×2 очков, а лидер — половину." },
        { icon: "🔥", name: "Серия", desc: "Все ответы верны без списывания → +150 очков сверху!" },
        { icon: "🎁", name: "Кот в мешке", desc: "Очки за этот раунд скрыты до самого финала игры!" },
      ];

  let ry = 242;
  for (const m of modsRight) {
    ry = drawModifierCard(rCtx, { ...m, x: 156, y: ry, w: 756 });
  }

  // Subtle host customization note right above Next button
  rCtx.save();
  rCtx.font = 'italic 22px Georgia, "Times New Roman", serif';
  rCtx.fillStyle = "#1a5233";
  rCtx.textAlign = "left";
  rCtx.textBaseline = "middle";
  rCtx.fillText(
    en
      ? "⚙ Tip: In the Multiplayer Lobby, the host can toggle & set custom weights for every modifier!"
      : "⚙ Совет: в лобби хост может включать/отключать модификаторы и задавать им веса!",
    156,
    1306
  );
  rCtx.restore();

  const nextRect = { x: 526, y: 1338, w: 386, h: 78 };
  drawNavPill(rCtx, {
    ...nextRect,
    label: en ? "Redacted Mode →" : "Режим «Замазано» →",
    hovered: hovered === "nav-next",
    accent: true,
  });
  hotspots.push({ id: "nav-next", kind: "flip", targetSpread: 4, side: "right", ...nextRect, label: "Redacted Mode" });
  drawPageNum(rCtx, 8, "right");
}

// =========================================================================
// SPREAD 4: Redacted Mode Tutorial (Left p.9 + Right p.10)
// =========================================================================
function drawSpread4(lCtx, rCtx, lang, hovered, hotspots) {
  const en = lang === "en";

  // --- LEFT PAGE (p. 9): Redacted How To Play ---
  drawHeading(lCtx, en ? "Redacted Mode" : "Режим «Замазано»", 244, 134, 48, "left");
  lCtx.save();
  lCtx.font = 'italic 24px Georgia, "Times New Roman", serif';
  lCtx.fillStyle = "#1d5636";
  lCtx.textAlign = "left";
  lCtx.textBaseline = "middle";
  lCtx.fillText(en ? "06 · Jackbox-Style Classroom Party Show" : "06 · Школьное пати-шоу в стиле Jackbox", 110, 206);
  lCtx.restore();
  drawInkRule(lCtx, 110, 854, 236, true);

  let ly = drawParagraph(
    lCtx,
    en
      ? "Fast, expressive, and chaotic — available both in Play with Bots and in Multiplayer! Pick Redacted directly on Spread 1 or inside the Lobby:"
      : "Динамичное и весёлое шоу на меловой доске — работает и в игре с ботами, и в мультиплеере! Выбирается на 1-м развороте или в лобби:",
    110,
    256,
    744,
    25,
    35
  );
  ly += 18;

  const leftSteps = en
    ? [
        {
          num: 1,
          title: "The Smudged Textbook Fact",
          body: "A real fact from your chosen textbook appears on the blackboard with one or more key words wiped away by a chalk smudge.",
        },
        {
          num: 2,
          title: "Write the Truth — or Your Best Fake!",
          body: "Before time runs out, type what was erased: either nail the real scientific word for a huge bonus, or invent the funniest fake to win the class vote!",
        },
        {
          num: 3,
          title: "Animated Reveal & Avatar Voting",
          body: "All answers fly onto the board with expressive commentary from the host. Vote for the best answer (not your own!) and watch avatar stamps land on the cards.",
        },
      ]
    : [
        {
          num: 1,
          title: "Замазанный факт из учебника",
          body: "На школьной доске появляется случайный факт из выбранного учебника, в котором одно или несколько ключевых слов затёрты меловой замазкой.",
        },
        {
          num: 2,
          title: "Угадай правду — или рассмеши класс!",
          body: "Пока идёт таймер, впишите свою версию: можно блеснуть эрудицией и угадать оригинал ради бонуса, а можно придумать самую смешную выдумку!",
        },
        {
          num: 3,
          title: "Вылет карточек и голосование",
          body: "Все ответы эффектно вылетают на доску под живые реакции ведущего. Голосуйте штампами-аватарами за лучший ответ (за свой голосовать нельзя!).",
        },
      ];

  for (const st of leftSteps) {
    ly = drawStepBox(lCtx, { ...st, x: 110, y: ly, w: 744 });
  }

  const prevRect = { x: 110, y: 1338, w: 344, h: 78 };
  drawNavPill(lCtx, {
    ...prevRect,
    label: en ? "← 14 Modifiers" : "← Модификаторы",
    hovered: hovered === "nav-prev",
  });
  hotspots.push({ id: "nav-prev", kind: "flip", targetSpread: 3, side: "left", ...prevRect, label: "14 Modifiers" });
  drawPageNum(lCtx, 9, "left");

  // --- RIGHT PAGE (p. 10): Sponge Wipe, Scoring & Gemini TTS ---
  drawLangSwitchOnRight(rCtx, lang, hovered, hotspots);
  rCtx.save();
  rCtx.font = '700 22px Georgia, "Times New Roman", serif';
  rCtx.fillStyle = "#1d5636";
  rCtx.textAlign = "left";
  rCtx.textBaseline = "middle";
  rCtx.fillText(en ? "06 · REDACTED (CONT.)" : "06 · ЗАМАЗАНО (ПРОДОЛЖЕНИЕ)", 156, 128);
  rCtx.restore();
  drawHeading(rCtx, en ? "Truth, Scoring & Voice" : "Правда, очки и озвучка", 156, 182, 46, "left");
  drawInkRule(rCtx, 156, 912, 222, false);

  let ry = drawStepBox(rCtx, {
    num: 4,
    title: en ? "Sponge Wipe Truth Reveal!" : "Стираем замазку губкой!",
    body: en
      ? "With a dramatic drumroll, the classroom sponge wipes the smudge away and reveals the real textbook word beneath — complete with confetti & chalkboard scores!"
      : "Под барабанную дробь школьная губка стирает замазку и открывает правду из учебника — с конфетти, реакцией ведущего и доской почёта!",
    x: 156,
    y: 252,
    w: 756,
  });

  // Scoring table box
  ry += 8;
  rCtx.save();
  rCtx.fillStyle = "rgba(42, 34, 24, 0.045)";
  rCtx.beginPath();
  rCtx.roundRect(156, ry, 756, 266, 14);
  rCtx.fill();
  rCtx.strokeStyle = "rgba(48, 38, 28, 0.42)";
  rCtx.lineWidth = 2.0;
  rCtx.stroke();

  rCtx.font = '700 27px Georgia, "Times New Roman", serif';
  rCtx.fillStyle = "rgba(22, 16, 12, 0.94)";
  rCtx.textAlign = "left";
  rCtx.textBaseline = "top";
  rCtx.fillText(en ? "🏆 Scoring Breakdown" : "🏆 Начисление очков", 180, ry + 18);
  drawInkRule(rCtx, 180, 888, ry + 58, true);

  const scoreRows = en
    ? [
        { pts: "+100", desc: "for every classmate's vote on your answer" },
        { pts: "+150", desc: "★ Class Favorite (most votes in the round)" },
        { pts: "+200", desc: "🎯 Spot On! (matching the real textbook word)" },
      ]
    : [
        { pts: "+100", desc: "за каждый голос одноклассника за ваш ответ" },
        { pts: "+150", desc: "★ Лучший ответ класса в раунде" },
        { pts: "+200", desc: "🎯 В точку! За точное угадывание слова" },
      ];

  let sy = ry + 78;
  for (const row of scoreRows) {
    rCtx.fillStyle = "#165432";
    rCtx.font = '700 30px Georgia, "Times New Roman", serif';
    rCtx.textAlign = "left";
    rCtx.fillText(row.pts, 182, sy);

    rCtx.fillStyle = "rgba(38, 29, 21, 0.92)";
    rCtx.font = '400 24px Georgia, "Times New Roman", serif';
    rCtx.fillText(row.desc, 286, sy + 4);
    sy += 58;
  }
  rCtx.restore();
  ry += 292;

  // Chalkboard-style Jury Tip callout on paper!
  rCtx.save();
  rCtx.fillStyle = "#1d372b";
  rCtx.beginPath();
  rCtx.roundRect(156, ry, 756, 284, 16);
  rCtx.fill();
  rCtx.strokeStyle = "rgba(250, 224, 134, 0.72)";
  rCtx.lineWidth = 2.6;
  rCtx.setLineDash([12, 8]);
  rCtx.beginPath();
  rCtx.roundRect(164, ry + 8, 740, 268, 12);
  rCtx.stroke();
  rCtx.setLineDash([]);

  rCtx.font = '700 27px Georgia, "Times New Roman", serif';
  rCtx.fillStyle = "#fae086";
  rCtx.textAlign = "left";
  rCtx.textBaseline = "top";
  rCtx.fillText(
    en ? "🎙 Bilingual Gemini 3.8 Flash TTS Voice-Over" : "🎙 Двуязычная озвучка Gemini 3.8 Flash TTS",
    186,
    ry + 24
  );

  drawParagraph(
    rCtx,
    en
      ? "58 expressive host voice lines (29 Russian + 29 English) play throughout both Redacted and Classic modes! Round transitions automatically wait until the host finishes speaking — toggle RU/EN in Settings or at the top-right of this book."
      : "58 выразительных реплик ведущего (29 на русском и 29 на английском) озвучивают и «Замазано», и ключевые моменты «Классики»! Переходы раундов автоматически ждут окончания реплики — язык переключается в Настройках или вверху справа.",
    186,
    ry + 68,
    696,
    24,
    34,
    "rgba(246, 244, 232, 0.95)"
  );
  rCtx.restore();

  // Bottom buttons: [⌂ Contents] + [Play →]
  const tocRect = { x: 156, y: 1338, w: 344, h: 78 };
  drawNavPill(rCtx, {
    ...tocRect,
    label: en ? "⌂ Contents" : "⌂ Оглавление",
    hovered: hovered === "nav-toc",
  });
  hotspots.push({ id: "nav-toc", kind: "flip", targetSpread: 0, side: "right", ...tocRect, label: "Contents" });

  const playRect = { x: 526, y: 1338, w: 386, h: 78 };
  drawNavPill(rCtx, {
    ...playRect,
    label: en ? "Start Playing →" : "Перейти к игре →",
    hovered: hovered === "nav-play",
    accent: true,
  });
  hotspots.push({ id: "nav-play", kind: "play", side: "right", ...playRect, label: "Start Playing" });

  drawPageNum(rCtx, 10, "right");
}

export function renderHelpSpread(spreadIndex, { lang = "ru", hovered = null, slot = "A" } = {}) {
  const idx = Math.max(0, Math.min(HELP_SPREAD_COUNT - 1, spreadIndex));
  const leftCanvas = getSlotCanvas(`helpLeft_${slot}`);
  const rightCanvas = getSlotCanvas(`helpRight_${slot}`);

  const lCtx = leftCanvas.getContext("2d");
  const rCtx = rightCanvas.getContext("2d");
  lCtx.drawImage(getPaperBase("left"), 0, 0);
  rCtx.drawImage(getPaperBase("right"), 0, 0);

  const hotspots = [];
  if (idx === 0) drawSpread0(lCtx, rCtx, lang, hovered, hotspots);
  else if (idx === 1) drawSpread1(lCtx, rCtx, lang, hovered, hotspots);
  else if (idx === 2) drawSpread2(lCtx, rCtx, lang, hovered, hotspots);
  else if (idx === 3) drawSpread3Modifiers(lCtx, rCtx, lang, hovered, hotspots);
  else drawSpread4(lCtx, rCtx, lang, hovered, hotspots);

  return {
    leftCanvas,
    rightCanvas,
    hotspots: hotspots.map((h) => ({
      ...h,
      u0: h.x / PAGE_W,
      v0: h.y / PAGE_H,
      u1: (h.x + h.w) / PAGE_W,
      v1: (h.y + h.h) / PAGE_H,
      padX: 3,
      padY: 3,
    })),
  };
}
