/**
 * Renders the post-question answer breakdown as a hand-drawn white chalk X/Y graph
 * on a dark-green school chalkboard:
 *  - Y-axis: number of players (Игроки)
 *  - X-axis: 4 answer columns A, B, C, D with vertical chalk lines
 *  - Players' colored head shapes (with eyes) stacked right on the chalk lines!
 */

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

/**
 * Draws a hand-sketched white chalk stroke with subtle organic jitter & double-pass texture.
 */
function drawChalkLine(ctx, x0, y0, x1, y1, { width = 3.2, alpha = 0.88, color = "246, 245, 236", dashed = false } = {}) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (dashed) ctx.setLineDash([10, 8]);

  // Main chalk stroke
  ctx.strokeStyle = `rgba(${color}, ${alpha})`;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  const mx = (x0 + x1) * 0.5 + (y1 - y0) * 0.004;
  const my = (y0 + y1) * 0.5 - (x1 - x0) * 0.004;
  ctx.quadraticCurveTo(mx, my, x1, y1);
  ctx.stroke();

  // Soft powdery chalk halo pass
  ctx.strokeStyle = `rgba(${color}, ${(alpha * 0.34).toFixed(2)})`;
  ctx.lineWidth = width + 2.4;
  ctx.beginPath();
  ctx.moveTo(x0 + 0.8, y0 - 0.6);
  ctx.lineTo(x1 - 0.6, y1 + 0.8);
  ctx.stroke();
  ctx.restore();
}

function drawHeadOnChalk(ctx, shape, color, cx, cy, r) {
  ctx.save();
  // Soft white chalk halo around head so dark colors pop clearly on the dark green board
  ctx.shadowColor = "rgba(10, 20, 14, 0.55)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;

  ctx.fillStyle = color || "#c43e3a";
  ctx.strokeStyle = "rgba(248, 246, 238, 0.92)";
  ctx.lineWidth = 2.6;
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
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.stroke();

  // Crisp inner ink rim + expressive cartoon eyes
  ctx.strokeStyle = "rgba(24, 18, 14, 0.72)";
  ctx.lineWidth = 1.4;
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

export function renderChalkResultsChart(canvas, { question, questionIndex = 0, totalQuestions = 3, stats }) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = 780;
  const H = 470;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }

  const ctx = canvas.getContext("2d");
  ctx.save();
  ctx.scale(dpr, dpr);

  // 1. Dark slate-green blackboard surface + subtle erased chalk smudges
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.45, 40, W * 0.5, H * 0.5, W * 0.65);
  bg.addColorStop(0, "#294639");
  bg.addColorStop(0.65, "#1f372d");
  bg.addColorStop(1, "#162921");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const rand = mulberry32(901 + questionIndex * 31);
  for (let i = 0; i < 32; i++) {
    const sx = 30 + rand() * (W - 60);
    const sy = 30 + rand() * (H - 60);
    const sr = 28 + rand() * 68;
    const cg = ctx.createRadialGradient(sx, sy, 3, sx, sy, sr);
    cg.addColorStop(0, "rgba(238, 244, 234, 0.04)");
    cg.addColorStop(1, "rgba(238, 244, 234, 0)");
    ctx.fillStyle = cg;
    ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  }

  // 2. Chalk header
  ctx.fillStyle = "rgba(246, 245, 234, 0.94)";
  ctx.font = '700 26px Georgia, "Times New Roman", serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Кто как ответил", 34, 34);
  drawChalkLine(ctx, 32, 52, 260, 53, { width: 2.2, alpha: 0.65 });

  ctx.fillStyle = "rgba(236, 236, 224, 0.74)";
  ctx.font = 'italic 18px Georgia, "Times New Roman", serif';
  ctx.textAlign = "right";
  ctx.fillText(`Вопрос ${questionIndex + 1} / ${totalQuestions}`, W - 34, 34);

  // 3. Coordinate axes (X & Y in white hand-drawn chalk!)
  const originX = 96;
  const originY = 356;
  const axisTopY = 82;
  const axisRightX = W - 46;

  // Y-axis line + arrowhead
  drawChalkLine(ctx, originX, originY + 6, originX, axisTopY, { width: 3.4, alpha: 0.92 });
  drawChalkLine(ctx, originX, axisTopY, originX - 8, axisTopY + 14, { width: 3.0, alpha: 0.90 });
  drawChalkLine(ctx, originX, axisTopY, originX + 8, axisTopY + 14, { width: 3.0, alpha: 0.90 });

  // X-axis line + arrowhead
  drawChalkLine(ctx, originX - 6, originY, axisRightX, originY, { width: 3.4, alpha: 0.92 });
  drawChalkLine(ctx, axisRightX, originY, axisRightX - 14, originY - 8, { width: 3.0, alpha: 0.90 });
  drawChalkLine(ctx, axisRightX, originY, axisRightX - 14, originY + 8, { width: 3.0, alpha: 0.90 });

  // Axis labels
  ctx.fillStyle = "rgba(240, 240, 228, 0.76)";
  ctx.font = 'italic 16px Georgia, "Times New Roman", serif';
  ctx.textAlign = "center";
  ctx.fillText("Игроки", originX - 42, axisTopY + 10);

  const choices = stats?.choicesByOption || [[], [], [], []];
  const maxCount = Math.max(3, ...choices.map((arr) => arr.length));
  const chartH = originY - (axisTopY + 26); // usable vertical span
  const yStep = chartH / maxCount;

  // Y-axis chalk tick marks + faint horizontal grid ticks
  ctx.font = '600 15px Georgia, "Times New Roman", serif';
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let tick = 1; tick <= maxCount; tick++) {
    const ty = originY - tick * yStep;
    drawChalkLine(ctx, originX - 7, ty, originX + 5, ty, { width: 2.0, alpha: 0.75 });
    drawChalkLine(ctx, originX + 8, ty, axisRightX - 18, ty, {
      width: 1.2,
      alpha: 0.14,
      dashed: true,
    });
    ctx.fillStyle = "rgba(238, 238, 226, 0.72)";
    ctx.fillText(String(tick), originX - 14, ty);
  }
  ctx.fillStyle = "rgba(238, 238, 226, 0.64)";
  ctx.fillText("0", originX - 14, originY);

  // 4. Four X-axis columns: A, B, C, D with vertical chalk lines & stacked player heads!
  const letters = ["A", "B", "C", "D"];
  const usableW = axisRightX - originX - 40;
  const colSpan = usableW / 4;
  const correctIdx = question?.correctIndex ?? -1;

  for (let i = 0; i < 4; i++) {
    const cx = originX + colSpan * (i + 0.5) + 10;
    const pickers = choices[i] || [];
    const isCorrect = i === correctIdx;

    // Vertical chalk guide line rising from A / B / C / D up the graph!
    const lineColor = isCorrect ? "162, 240, 178" : "244, 242, 230";
    drawChalkLine(ctx, cx, originY - 2, cx, axisTopY + 22, {
      width: isCorrect ? 3.0 : 2.2,
      alpha: isCorrect ? 0.78 : 0.42,
      color: lineColor,
      dashed: !isCorrect,
    });

    // Small chalk tick on X-axis
    drawChalkLine(ctx, cx, originY - 5, cx, originY + 6, { width: 2.4, alpha: 0.85, color: lineColor });

    // Letter label (A / B / C / D) under X-axis
    const ly = originY + 30;
    if (isCorrect) {
      // Hand-drawn green chalk circle around the correct letter!
      ctx.save();
      ctx.strokeStyle = "rgba(150, 238, 170, 0.92)";
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(cx, ly, 22, 19, -0.08, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = isCorrect ? "#a9f2b8" : "rgba(246, 245, 234, 0.94)";
    ctx.font = '700 28px Georgia, "Times New Roman", serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(letters[i], cx, ly + 1);

    if (isCorrect) {
      ctx.fillStyle = "#a9f2b8";
      ctx.font = '700 20px Georgia, serif';
      ctx.fillText("✓", cx + 28, ly - 10);
    }

    // Stack every player's colored head shape right ON this vertical chalk line!
    if (pickers.length > 0) {
      const headRadius = Math.max(13, Math.min(23, yStep * 0.40));
      let topHeadY = originY;
      for (let k = 0; k < pickers.length; k++) {
        const p = pickers[k];
        const hy = originY - (k + 0.56) * yStep;
        topHeadY = hy - headRadius;
        drawHeadOnChalk(ctx, p.shape || "circle", p.color || "#c43e3a", cx, hy, headRadius);
      }

      // Chalk tally count right above the stack of heads
      ctx.fillStyle = isCorrect ? "#b6f7c2" : "rgba(246, 245, 234, 0.88)";
      ctx.font = '700 18px Georgia, "Times New Roman", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(String(pickers.length), cx, Math.max(axisTopY + 18, topHeadY - 6));
    }
  }

  // 5. Bottom chalk summary of the correct answer + optional timed-out heads
  const correctLetter = correctIdx >= 0 && correctIdx < 4 ? letters[correctIdx] : "";
  const correctOpt = correctIdx >= 0 ? question?.options?.[correctIdx] || "" : "";
  if (correctLetter && correctOpt) {
    ctx.save();
    ctx.fillStyle = "rgba(182, 244, 194, 0.92)";
    ctx.font = 'italic 17px Georgia, "Times New Roman", serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const summary = `✓ ${correctLetter}: ${correctOpt}`;
    const trimmed = summary.length > 76 ? `${summary.slice(0, 74)}…` : summary;
    ctx.fillText(trimmed, 34, H - 30);
    ctx.restore();
  }

  const timedOut = stats?.timedOut || [];
  if (timedOut.length > 0) {
    ctx.save();
    ctx.fillStyle = "rgba(242, 186, 178, 0.84)";
    ctx.font = 'italic 15px Georgia, "Times New Roman", serif';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const startX = W - 34;
    for (let k = 0; k < timedOut.length; k++) {
      const p = timedOut[k];
      drawHeadOnChalk(ctx, p.shape, p.color, startX - 16 - k * 34, H - 30, 12);
    }
    ctx.fillText("Не успели:", startX - 12 - timedOut.length * 34, H - 30);
    ctx.restore();
  }

  ctx.restore();
}
