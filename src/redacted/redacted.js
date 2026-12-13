/**
 * OinaKitap «Замазано» (Redacted) — Jackbox Party-Style School Chalkboard Mode.
 *
 * Flow per round:
 *  1. intro   -> Host welcomes class & sets the vibe
 *  2. write   -> Random textbook fact appears with a pulsing chalk smudge [██████];
 *                every player writes their guess or funniest bluff onto the chalkboard
 *  3. reveal  -> All answers SLAM onto the board one-by-one with chalk bursts & expressive
 *                Host voice-over reactions ("Ого! Вот это необычно...", "Кто это написал?!")
 *  4. vote    -> Players vote for the best / funniest / most convincing answer (flying avatar stamps!)
 *  5. truth   -> Drumroll + animated chalkboard sponge sweeps the smudge to reveal the REAL word;
 *                cards reveal authors, votes & points (+100/vote, +150 class favorite, +200 spot-on!)
 *  6. scores  -> Animated chalk-bar leaderboard between rounds
 *  7. finale  -> Grand chalkboard podium, chalk confetti & Play Again / Exit
 */

import { t, getUiLang, onUiLangChange } from "../shared/i18n.js";
import { showToast } from "../shared/toast.js";
import { sound } from "../audio/sound-engine.js";
import { soundtrack } from "../audio/soundtrack.js";
import { voiceover } from "../audio/voiceover.js";
import { SKIN_COLORS, SKIN_SHAPES } from "../multiplayer/skins.js";
import {
  buildRedactedSchedule,
  isCloseToTruth,
  generateBotRedactedGuess,
} from "./redactor.js";

const WRITE_DURATION_SEC = 34;
const VOTE_DURATION_SEC = 20;
const TRUTH_DURATION_SEC = 6.5;
const SCORES_DURATION_SEC = 4.8;

const FILLER_BOT_NAMES_RU = ["Алиса", "Макс", "Кира", "Дима"];
const FILLER_BOT_NAMES_EN = ["Alice", "Max", "Kira", "Leo"];

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderAvatarSvg(shape = "circle", color = "#c43e3a", size = 26) {
  let path = `<circle cx="16" cy="16" r="12.5"/>`;
  let eyeY = 15;
  if (shape === "square") {
    path = `<rect x="4" y="4" width="24" height="24" rx="4"/>`;
  } else if (shape === "triangle") {
    path = `<polygon points="16,3 29,27 3,27"/>`;
    eyeY = 19;
  } else if (shape === "diamond") {
    path = `<polygon points="16,2 30,16 16,30 2,16"/>`;
  } else if (shape === "star") {
    path = `<polygon points="16,2 20,11 30,12 22,19 25,29 16,23 7,29 10,19 2,12 12,11"/>`;
  } else if (shape === "hexagon") {
    path = `<polygon points="16,2 28,9 28,23 16,30 4,23 4,9"/>`;
  }
  return `
    <svg class="red-avatar-svg" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">
      <g fill="${escapeHtml(color)}" stroke="#f8f6ea" stroke-width="2.2" stroke-linejoin="round">${path}</g>
      <ellipse cx="11.8" cy="${eyeY}" rx="2.7" ry="3.1" fill="#faf8f2"/>
      <ellipse cx="20.2" cy="${eyeY}" rx="2.7" ry="3.1" fill="#faf8f2"/>
      <circle cx="11.8" cy="${eyeY}" r="1.4" fill="#141210"/>
      <circle cx="20.2" cy="${eyeY}" r="1.4" fill="#141210"/>
    </svg>`;
}

export function createRedactedController({ mp, onExitToMenu }) {
  const root = document.getElementById("redacted-screen");
  if (!root) {
    return {
      start: () => {},
      stop: () => {},
      isActive: () => false,
      handleRemoteState: () => {},
      updatePlayers: () => {},
    };
  }

  let active = false;
  let isHost = true;
  let selfId = "local";
  let currentBook = null;
  let schedule = null;
  let humanPlayers = [];
  let botPlayers = [];
  let scoresMap = new Map(); // playerId -> number

  // Active phase state (synced via Firebase RTDB when in multiplayer, or driven locally)
  let phase = "idle"; // 'intro' | 'write' | 'reveal' | 'vote' | 'truth' | 'scores' | 'finale'
  let roundIndex = 0;
  let phaseEndsAtMs = 0;
  let revealCount = 0;
  let answersByPlayer = {}; // playerId -> { text, submittedAt }
  let votesByPlayer = {}; // voterId -> targetPlayerId
  let shuffledCardIds = [];
  let roundAwarded = false;
  let roundAwards = {}; // playerId -> { pts, votes, isBest, isExact }
  let localSubmitted = false;
  let localVotedTarget = null;
  let hurrySpokenThisRound = false;
  let bestQuoteHistory = [];

  // Timers & Animation
  let phaseToken = 0;
  let tickTimer = null;
  let phaseTimeout = null;
  let revealTimers = [];
  let botTimers = [];
  let fxCanvas = null;
  let fxCtx = null;
  let fxRaf = null;
  const particles = [];

  // Host speech state
  let hostText = "";
  let hostSpeaking = false;

  // DOM refs (created on start)
  let boardEl = null;
  let roundTagEl = null;
  let phasePillEl = null;
  let timerBoxEl = null;
  let hostAvatarEl = null;
  let hostTextEl = null;
  let hostEqEl = null;
  let stageEl = null;

  voiceover.onSpeakEvent((ev) => {
    if (!active) return;
    hostSpeaking = Boolean(ev.speaking);
    if (ev.text) hostText = ev.text;
    syncHostStrip();
  });

  onUiLangChange(() => {
    if (!active) return;
    renderCurrentPhase();
  });

  // ---- Particle System (Chalk Dust & Celebratory Confetti) ----
  function initFxCanvas() {
    if (!fxCanvas) return;
    const resize = () => {
      if (!fxCanvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      fxCanvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
      fxCanvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
      fxCtx = fxCanvas.getContext("2d");
      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    fxCanvas._cleanup = () => window.removeEventListener("resize", resize);

    // Seed gentle floating ambient chalk dust
    particles.length = 0;
    for (let i = 0; i < 36; i++) {
      particles.push({
        kind: "dust",
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        vx: (Math.random() - 0.5) * 14,
        vy: -6 - Math.random() * 14,
        r: 1.5 + Math.random() * 2.5,
        alpha: 0.16 + Math.random() * 0.25,
        color: "#f6f4e8",
        life: 9999,
      });
    }

    let last = performance.now();
    const step = (now) => {
      if (!active || !fxCtx) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const W = window.innerWidth;
      const H = window.innerHeight;
      fxCtx.clearRect(0, 0, W, H);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === "dust") {
          if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
          if (p.x < -10) p.x = W + 10;
          if (p.x > W + 10) p.x = -10;
          fxCtx.fillStyle = p.color;
          fxCtx.globalAlpha = p.alpha;
          fxCtx.beginPath();
          fxCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          fxCtx.fill();
        } else {
          p.vy += (p.gravity || 320) * dt;
          p.life -= dt;
          p.rot = (p.rot || 0) + (p.vrot || 0) * dt;
          if (p.life <= 0) {
            particles.splice(i, 1);
            continue;
          }
          fxCtx.save();
          fxCtx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
          fxCtx.translate(p.x, p.y);
          fxCtx.rotate(p.rot || 0);
          fxCtx.fillStyle = p.color;
          if (p.kind === "confetti") {
            fxCtx.fillRect(-p.r, -p.r * 0.55, p.r * 2, p.r * 1.1);
          } else {
            fxCtx.beginPath();
            fxCtx.arc(0, 0, p.r, 0, Math.PI * 2);
            fxCtx.fill();
          }
          fxCtx.restore();
        }
      }
      fxCtx.globalAlpha = 1;
      fxRaf = requestAnimationFrame(step);
    };
    fxRaf = requestAnimationFrame(step);
  }

  function spawnChalkBurst(cx, cy, count = 22, colors = ["#f8f6ea", "#fae086", "#a9f2b8"]) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 240;
      const life = 0.5 + Math.random() * 0.55;
      particles.push({
        kind: "puff",
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        gravity: 260,
        r: 2.5 + Math.random() * 4.5,
        color: colors[i % colors.length],
        life,
        maxLife: life,
      });
    }
  }

  function spawnConfettiRain(count = 70) {
    const colors = ["#fae086", "#a9f2b8", "#f6b2a6", "#9ad4f8", "#f8f6ea", "#e2b8ff"];
    const W = window.innerWidth;
    for (let i = 0; i < count; i++) {
      const life = 2.0 + Math.random() * 1.8;
      particles.push({
        kind: "confetti",
        x: Math.random() * W,
        y: -20 - Math.random() * 140,
        vx: (Math.random() - 0.5) * 90,
        vy: 110 + Math.random() * 160,
        gravity: 90,
        r: 5 + Math.random() * 5,
        rot: Math.random() * 6.28,
        vrot: (Math.random() - 0.5) * 8,
        color: colors[i % colors.length],
        life,
        maxLife: life,
      });
    }
  }

  function shakeBoard() {
    if (!boardEl) return;
    boardEl.classList.remove("red-board--shake");
    void boardEl.offsetWidth;
    boardEl.classList.add("red-board--shake");
  }

  function clearAllTimers() {
    phaseToken++;
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (phaseTimeout) { clearTimeout(phaseTimeout); phaseTimeout = null; }
    for (const id of revealTimers) clearTimeout(id);
    revealTimers = [];
    for (const id of botTimers) clearTimeout(id);
    botTimers = [];
  }

  function sleepWithToken(ms, tok) {
    return new Promise((resolve) => {
      const id = setTimeout(() => resolve(active && tok === phaseToken), ms);
      revealTimers.push(id);
    });
  }

  async function waitDelayAndVoice(minDelayMs, tok, graceMs = 260) {
    await Promise.all([
      sleepWithToken(minDelayMs, tok),
      voiceover.waitUntilFinished(graceMs),
    ]);
    return active && tok === phaseToken;
  }

  function getAllParticipants() {
    return [...humanPlayers, ...botPlayers];
  }

  function ensureFillerBots(requestedBotCount = null) {
    botPlayers = [];
    const need =
      typeof requestedBotCount === "number"
        ? Math.max(1, Math.min(15, requestedBotCount))
        : Math.max(0, 3 - humanPlayers.length);
    if (need <= 0) return;
    const usedSkins = new Set(humanPlayers.map((p) => `${p.color}|${p.shape}`));
    const names = getUiLang() === "en" ? FILLER_BOT_NAMES_EN : FILLER_BOT_NAMES_RU;
    for (let i = 0; i < need; i++) {
      let col = SKIN_COLORS[(i + 2) % SKIN_COLORS.length].hex;
      let shp = SKIN_SHAPES[(i + 1) % SKIN_SHAPES.length].id;
      for (const c of SKIN_COLORS) {
        for (const s of SKIN_SHAPES) {
          if (!usedSkins.has(`${c.hex}|${s.id}`)) {
            col = c.hex;
            shp = s.id;
            usedSkins.add(`${col}|${shp}`);
            break;
          }
        }
        if (usedSkins.has(`${col}|${shp}`)) break;
      }
      const botId = `red_bot_${i + 1}`;
      botPlayers.push({
        id: botId,
        isBot: true,
        name: names[i % names.length],
        color: col,
        shape: shp,
      });
      if (!scoresMap.has(botId)) scoresMap.set(botId, 0);
    }
  }

  function buildShell() {
    root.innerHTML = `
      <canvas class="redacted-fx-canvas" id="redacted-fx-canvas" aria-hidden="true"></canvas>
      <div class="red-board" id="red-board">
        <header class="red-top-bar">
          <div class="red-brand">
            <span class="red-logo-pill" id="red-logo-pill">${escapeHtml(t("red.title"))}</span>
            <span class="red-round-tag" id="red-round-tag"></span>
          </div>
          <div class="red-phase-pill" id="red-phase-pill"></div>
          <div class="red-top-right">
            <div class="red-timer-box" id="red-timer-box">⏱ <span id="red-timer-val">30</span></div>
            <button class="red-exit-btn" id="red-exit-btn" type="button">✕ ${escapeHtml(t("hud.exitMenu"))}</button>
          </div>
        </header>

        <div class="red-host-strip">
          <div class="red-host-avatar" id="red-host-avatar" aria-hidden="true">
            <div class="red-host-eyes">
              <span class="red-host-eye"></span>
              <span class="red-host-eye"></span>
            </div>
            <div class="red-host-mouth"></div>
          </div>
          <div class="red-host-bubble">
            <span id="red-host-text">${escapeHtml(t("red.subtitle"))}</span>
            <div class="red-host-eq" id="red-host-eq" aria-hidden="true">
              <span></span><span></span><span></span><span></span>
            </div>
          </div>
        </div>

        <div class="red-stage" id="red-stage"></div>

        <div class="red-chalk-tray" aria-hidden="true">
          <span class="red-chalk-stick"></span>
          <span class="red-chalk-stick red-chalk-stick--yellow"></span>
          <span class="red-chalk-stick"></span>
        </div>
      </div>
    `;

    fxCanvas = root.querySelector("#redacted-fx-canvas");
    boardEl = root.querySelector("#red-board");
    roundTagEl = root.querySelector("#red-round-tag");
    phasePillEl = root.querySelector("#red-phase-pill");
    timerBoxEl = root.querySelector("#red-timer-box");
    hostAvatarEl = root.querySelector("#red-host-avatar");
    hostTextEl = root.querySelector("#red-host-text");
    hostEqEl = root.querySelector("#red-host-eq");
    stageEl = root.querySelector("#red-stage");

    root.querySelector("#red-exit-btn")?.addEventListener("click", () => {
      sound.playUiBack();
      stop();
      onExitToMenu?.();
    });
  }

  function syncHostStrip() {
    if (!hostAvatarEl || !hostTextEl || !hostEqEl) return;
    hostAvatarEl.classList.toggle("red-host-avatar--speaking", hostSpeaking);
    hostEqEl.classList.toggle("red-host-eq--active", hostSpeaking);
    if (hostText) hostTextEl.textContent = hostText;
  }

  function syncHeader() {
    if (!schedule) return;
    const total = schedule.totalRounds || 5;
    const logo = root.querySelector("#red-logo-pill");
    if (logo) logo.textContent = t("red.title");
    if (roundTagEl) {
      roundTagEl.textContent = t("red.roundBadge", { n: Math.min(roundIndex + 1, total), total });
    }
    const phaseMap = {
      intro: t("red.title"),
      write: t("red.phaseWrite"),
      reveal: t("red.phaseReveal"),
      vote: t("red.phaseVote"),
      truth: t("red.phaseTruth"),
      scores: t("red.phaseScores"),
      finale: t("red.phaseFinale"),
    };
    if (phasePillEl) phasePillEl.textContent = phaseMap[phase] || "";
    const exitBtn = root.querySelector("#red-exit-btn");
    if (exitBtn) exitBtn.textContent = `✕ ${t("hud.exitMenu")}`;
  }

  function updateTimerDisplay() {
    if (!timerBoxEl) return;
    const showTimer = phase === "write" || phase === "vote";
    timerBoxEl.classList.toggle("hidden", !showTimer);
    if (!showTimer) return;
    const rem = Math.max(0, Math.ceil((phaseEndsAtMs - Date.now()) / 1000));
    const valEl = timerBoxEl.querySelector("#red-timer-val");
    if (valEl) valEl.textContent = String(rem);
    timerBoxEl.classList.toggle("red-timer-box--urgent", rem <= 6);

    if (phase === "write" && rem === 9 && !hurrySpokenThisRound) {
      hurrySpokenThisRound = true;
      voiceover.speak("hurry");
    }

    if (rem <= 0 && isHost && !phaseTimeout) {
      const tok = phaseToken;
      const expectedPhase = phase;
      phaseTimeout = setTimeout(async () => {
        if (!(await waitDelayAndVoice(0, tok, 220))) return;
        if (phase !== expectedPhase) return;
        if (phase === "write") {
          advanceToRevealPhase();
        } else if (phase === "vote") {
          advanceToTruthPhase();
        }
      }, 50);
    }
  }

  function syncRemoteHostPhase() {
    if (!isHost || !mp?.roomCode || !mp.updateRedactedState) return;
    mp.updateRedactedState({
      phase,
      roundIndex,
      phaseEndsAtMs,
      shuffledCardIds,
      scores: Object.fromEntries(scoresMap.entries()),
      botPlayers,
      roundAwards,
      schedule,
    });
  }

  // ---- Phase Transitions (Host-driven, synced to guests via Firebase RTDB) ----

  function startRound(idx) {
    clearAllTimers();
    roundIndex = idx;
    const round = schedule?.rounds?.[roundIndex];
    if (!round) {
      enterFinalePhase();
      return;
    }

    answersByPlayer = {};
    votesByPlayer = {};
    shuffledCardIds = [];
    roundAwarded = false;
    roundAwards = {};
    localSubmitted = false;
    localVotedTarget = null;
    hurrySpokenThisRound = false;

    phase = "write";
    phaseEndsAtMs = Date.now() + WRITE_DURATION_SEC * 1000;
    syncHeader();
    renderCurrentPhase();
    syncRemoteHostPhase();

    sound.playCountdownGo();
    voiceover.speak(idx === 0 ? "intro" : "round_start");
    spawnChalkBurst(window.innerWidth * 0.5, window.innerHeight * 0.34, 24);

    // Schedule AI filler bots to submit creative answers smoothly during write phase!
    if (isHost && botPlayers.length > 0) {
      const lang = getUiLang();
      botPlayers.forEach((bot, bi) => {
        const delayMs = 2400 + bi * 1600 + Math.random() * 2200;
        const tid = setTimeout(() => {
          if (!active || phase !== "write") return;
          const guess = generateBotRedactedGuess(round, bi + roundIndex * 5, lang);
          answersByPlayer[bot.id] = { text: guess, submittedAt: Date.now() };
          sound.playVoteStamp(bi);
          if (mp?.roomCode && mp.submitRedactedAnswer) {
            mp.submitRedactedAnswer(roundIndex, bot.id, guess);
          }
          renderWriteAvatarsOnly();
          checkAllSubmitted();
        }, delayMs);
        botTimers.push(tid);
      });
    }

    tickTimer = setInterval(updateTimerDisplay, 250);
    updateTimerDisplay();
  }

  function checkAllSubmitted() {
    if (!isHost || phase !== "write") return;
    const everyone = getAllParticipants();
    const allDone = everyone.every((p) => Boolean(answersByPlayer[p.id]?.text));
    if (allDone && everyone.length > 0 && !phaseTimeout) {
      const tok = phaseToken;
      phaseTimeout = setTimeout(async () => {
        if (!(await waitDelayAndVoice(0, tok, 240))) return;
        if (phase === "write") advanceToRevealPhase();
      }, 750);
    }
  }

  function advanceToRevealPhase() {
    if (phase !== "write") return;
    clearAllTimers();

    const round = schedule.rounds[roundIndex];
    const everyone = getAllParticipants();
    const lang = getUiLang();
    // Fill any missing answers (timed out players) with a playful fallback so cards never look empty
    everyone.forEach((p, idx) => {
      if (!answersByPlayer[p.id]?.text) {
        const fallback = p.isBot
          ? generateBotRedactedGuess(round, idx + 11, lang)
          : lang === "en"
          ? "…forgot to write!"
          : "…забыл дописать!";
        answersByPlayer[p.id] = { text: fallback, submittedAt: Date.now(), auto: true };
        if (isHost && mp?.roomCode && mp.submitRedactedAnswer) {
          mp.submitRedactedAnswer(roundIndex, p.id, fallback);
        }
      }
    });

    // Deterministic shuffle of cards
    shuffledCardIds = Object.keys(answersByPlayer).sort(() => Math.random() - 0.5);
    phase = "reveal";
    revealCount = 0;
    syncHeader();
    updateTimerDisplay();
    renderCurrentPhase();
    syncRemoteHostPhase();

    runRevealSequence();
  }

  async function runRevealSequence() {
    const tok = phaseToken;
    const total = shuffledCardIds.length;
    if (!(await sleepWithToken(450, tok))) return;

    for (let i = 0; i < total; i++) {
      if (!active || phase !== "reveal" || tok !== phaseToken) return;
      revealCount = i + 1;
      renderCardsGrid();
      sound.playCardSlam(i);
      shakeBoard();
      spawnChalkBurst(
        window.innerWidth * (0.28 + (i % 3) * 0.22),
        window.innerHeight * 0.56,
        18
      );
      // Host drops expressive reactions on key cards and finishes speaking before moving on!
      if (i === 0 || (i === Math.floor(total / 2) && total >= 3)) {
        await voiceover.speak("reveal_react");
        if (!(await waitDelayAndVoice(1050, tok, 240))) return;
      } else {
        if (!(await sleepWithToken(1050, tok))) return;
      }
    }

    if (isHost) {
      if (!(await waitDelayAndVoice(550, tok, 280))) return;
      if (active && phase === "reveal") advanceToVotePhase();
    }
  }

  function advanceToVotePhase() {
    clearAllTimers();
    phase = "vote";
    revealCount = shuffledCardIds.length;
    phaseEndsAtMs = Date.now() + VOTE_DURATION_SEC * 1000;
    localVotedTarget = null;
    votesByPlayer = {};
    syncHeader();
    renderCurrentPhase();
    syncRemoteHostPhase();

    voiceover.speak("vote_start");

    // Schedule AI bots to vote for non-self cards!
    if (isHost && botPlayers.length > 0) {
      botPlayers.forEach((bot, bi) => {
        const delayMs = 2000 + bi * 1300 + Math.random() * 1800;
        const tid = setTimeout(() => {
          if (!active || phase !== "vote") return;
          const choices = shuffledCardIds.filter((cid) => cid !== bot.id);
          if (!choices.length) return;
          // Prefer voting for human players slightly more often so players get exciting feedback!
          const humanChoices = choices.filter((cid) => !cid.startsWith("red_bot_"));
          const pool = humanChoices.length && Math.random() < 0.65 ? humanChoices : choices;
          const pick = pool[Math.floor(Math.random() * pool.length)];
          votesByPlayer[bot.id] = pick;
          sound.playVoteStamp(bi + 1);
          if (mp?.roomCode && mp.submitRedactedVote) {
            mp.submitRedactedVote(roundIndex, bot.id, pick);
          }
          renderCardsGrid();
          checkAllVoted();
        }, delayMs);
        botTimers.push(tid);
      });
    }

    tickTimer = setInterval(updateTimerDisplay, 250);
    updateTimerDisplay();
  }

  function checkAllVoted() {
    if (!isHost || phase !== "vote") return;
    const everyone = getAllParticipants();
    const allDone = everyone.every((p) => Boolean(votesByPlayer[p.id]));
    if (allDone && everyone.length > 0 && !phaseTimeout) {
      const tok = phaseToken;
      phaseTimeout = setTimeout(async () => {
        if (!(await waitDelayAndVoice(0, tok, 240))) return;
        if (phase === "vote") advanceToTruthPhase();
      }, 850);
    }
  }

  function computeRoundScoring() {
    if (roundAwarded) return;
    roundAwarded = true;
    const round = schedule.rounds[roundIndex];
    const voteCounts = {};
    for (const cid of shuffledCardIds) voteCounts[cid] = 0;
    for (const targetId of Object.values(votesByPlayer)) {
      if (voteCounts[targetId] !== undefined) voteCounts[targetId] += 1;
    }

    let maxVotes = 0;
    for (const v of Object.values(voteCounts)) {
      if (v > maxVotes) maxVotes = v;
    }

    roundAwards = {};
    for (const cid of shuffledCardIds) {
      const votes = voteCounts[cid] || 0;
      const isBest = maxVotes > 0 && votes === maxVotes;
      const text = answersByPlayer[cid]?.text || "";
      const isExact = isCloseToTruth(text, round.hiddenWord);
      let pts = votes * 100;
      if (isBest) pts += 150;
      if (isExact) pts += 200;
      roundAwards[cid] = { pts, votes, isBest, isExact };

      const prev = scoresMap.get(cid) || 0;
      scoresMap.set(cid, prev + pts);
      if (isBest && text) {
        const author = getAllParticipants().find((p) => p.id === cid);
        bestQuoteHistory.push({
          text,
          authorName: author?.name || "Игрок",
          votes,
        });
      }
    }

    // Sync self score to Firebase player record too
    if (mp?.roomCode && mp.updateScore) {
      mp.updateScore(scoresMap.get(selfId) || 0);
    }
  }

  async function advanceToTruthPhase() {
    clearAllTimers();
    const tok = phaseToken;
    phase = "truth";
    computeRoundScoring();
    syncHeader();
    updateTimerDisplay();
    renderCurrentPhase(false); // first render still smudged for dramatic drumroll!
    syncRemoteHostPhase();

    await voiceover.speak("drumroll");
    sound.playDrumroll(1.3);

    // Wait for drumroll voice-over to finish cleanly before wiping the smudge!
    if (!(await waitDelayAndVoice(1350, tok, 160))) return;

    const smudge = stageEl?.querySelector(".red-smudge");
    if (smudge) smudge.classList.add("red-smudge--wiping");
    sound.playChalkWipe();

    if (!(await sleepWithToken(700, tok))) return;

    // Boom! Real textbook word shines in gold + cards reveal authors & points!
    renderCurrentPhase(true);
    sound.playTruthFanfare();
    shakeBoard();
    spawnChalkBurst(window.innerWidth * 0.5, window.innerHeight * 0.34, 42, ["#fae086", "#a9f2b8", "#ffffff"]);
    await voiceover.speak("truth_reveal");

    if (isHost) {
      // Never cut off the truth-reveal voice-over — wait until it finishes + admiring time!
      if (!(await waitDelayAndVoice(TRUTH_DURATION_SEC * 1000 - 2000, tok, 450))) return;
      if (active && phase === "truth") advanceToScoresPhase();
    }
  }

  function advanceToScoresPhase() {
    clearAllTimers();
    const tok = phaseToken;
    const isLast = roundIndex + 1 >= (schedule?.totalRounds || 1);
    if (isLast) {
      enterFinalePhase();
      return;
    }
    phase = "scores";
    syncHeader();
    updateTimerDisplay();
    renderCurrentPhase();
    syncRemoteHostPhase();
    sound.playRevealChart();

    if (isHost) {
      phaseTimeout = setTimeout(async () => {
        if (!(await waitDelayAndVoice(0, tok, 240))) return;
        if (active && phase === "scores") startRound(roundIndex + 1);
      }, SCORES_DURATION_SEC * 1000);
    }
  }

  function enterFinalePhase() {
    clearAllTimers();
    phase = "finale";
    syncHeader();
    updateTimerDisplay();
    renderCurrentPhase();
    syncRemoteHostPhase();
    soundtrack.setMood("menu", { delaySec: 1.8 });
    sound.playRoundEnd();
    spawnConfettiRain(85);
    voiceover.speak("finale");
  }

  // ---- Local User Actions ----

  function submitLocalAnswer(rawText) {
    if (!active || phase !== "write" || localSubmitted) return;
    const clean = String(rawText || "").trim().slice(0, 64);
    if (!clean) {
      showToast(t("red.inputPlaceholder"), 1600);
      return;
    }
    localSubmitted = true;
    answersByPlayer[selfId] = { text: clean, submittedAt: Date.now() };
    sound.playCardSlam(0);
    shakeBoard();
    spawnChalkBurst(window.innerWidth * 0.5, window.innerHeight * 0.62, 26);

    if (mp?.roomCode && mp.submitRedactedAnswer) {
      mp.submitRedactedAnswer(roundIndex, selfId, clean);
    }
    renderCurrentPhase();
    checkAllSubmitted();
  }

  function castLocalVote(targetId, clickEvent) {
    if (!active || phase !== "vote" || localVotedTarget || targetId === selfId) return;
    localVotedTarget = targetId;
    votesByPlayer[selfId] = targetId;
    sound.playVoteStamp(3);
    if (clickEvent) {
      spawnChalkBurst(clickEvent.clientX, clickEvent.clientY, 22, ["#a9f2b8", "#fae086", "#ffffff"]);
    }
    if (mp?.roomCode && mp.submitRedactedVote) {
      mp.submitRedactedVote(roundIndex, selfId, targetId);
    }
    renderCardsGrid();
    checkAllVoted();
  }

  // ---- Rendering Each Phase onto the Chalkboard ----

  function buildFactBoxHtml(round, revealed = false) {
    const smudgeCls = revealed ? "red-smudge red-smudge--revealed" : "red-smudge";
    const meta = round.factTitle
      ? `${escapeHtml(schedule?.bookTitle || "")} · №${round.factNumber} — ${escapeHtml(round.factTitle)}`
      : `${escapeHtml(schedule?.bookTitle || "")} · №${round.factNumber}`;
    const maskWidth = Math.max(6, Math.min(16, String(round.hiddenWord || "").length));
    const displayInner = revealed ? escapeHtml(round.hiddenWord) : "&nbsp;".repeat(maskWidth);
    return `
      <div class="red-fact-box">
        <div class="red-fact-meta">${meta}</div>
        <div class="red-fact-sentence">
          ${escapeHtml(round.beforeText)}<span class="${smudgeCls}">${displayInner}</span>${escapeHtml(round.afterText)}
        </div>
      </div>
    `;
  }

  function buildStatusAvatarsHtml(doneMap) {
    const everyone = getAllParticipants();
    return `
      <div class="red-status-avatars" id="red-status-avatars">
        ${everyone
          .map((p) => {
            const done = Boolean(doneMap[p.id]);
            return `
              <div class="red-mini-player ${done ? "red-mini-player--done" : ""}">
                ${renderAvatarSvg(p.shape, p.color, 22)}
                <span>${escapeHtml(p.name)}</span>
                ${done ? "<span>✓</span>" : ""}
              </div>`;
          })
          .join("")}
      </div>
    `;
  }

  function renderWriteAvatarsOnly() {
    const host = stageEl?.querySelector("#red-status-avatars");
    if (!host) return;
    const tmp = document.createElement("div");
    tmp.innerHTML = buildStatusAvatarsHtml(answersByPlayer);
    host.replaceWith(tmp.firstElementChild);
  }

  function renderCardsGrid(truthRevealed = false) {
    const grid = stageEl?.querySelector("#red-cards-grid");
    if (!grid) return;

    const participants = getAllParticipants();
    const byId = new Map(participants.map((p) => [p.id, p]));
    const visibleIds = phase === "reveal" ? shuffledCardIds.slice(0, revealCount) : shuffledCardIds;

    // Build voter arrays per target card
    const votersFor = {};
    for (const [voterId, targetId] of Object.entries(votesByPlayer)) {
      if (!votersFor[targetId]) votersFor[targetId] = [];
      const vp = byId.get(voterId);
      if (vp) votersFor[targetId].push(vp);
    }

    grid.innerHTML = visibleIds
      .map((cid, idx) => {
        const ans = answersByPlayer[cid] || { text: "..." };
        const author = byId.get(cid) || { name: "?", color: "#c43e3a", shape: "circle" };
        const isOwn = cid === selfId;
        const canVote = phase === "vote" && !isOwn && !localVotedTarget;
        const isMyVote = localVotedTarget === cid;
        const award = truthRevealed ? roundAwards[cid] : null;
        const isWinner = Boolean(award?.isBest);
        const voters = votersFor[cid] || [];

        const cls = [
          "red-answer-card",
          canVote ? "red-answer-card--votable" : "",
          isMyVote ? "red-answer-card--voted" : "",
          isOwn && phase === "vote" ? "red-answer-card--own" : "",
          isWinner ? "red-answer-card--winner" : "",
        ]
          .filter(Boolean)
          .join(" ");

        return `
          <div class="${cls}" data-card-id="${escapeHtml(cid)}" style="animation-delay: ${phase === "reveal" ? "0ms" : `${idx * 45}ms`}">
            ${truthRevealed && award?.pts > 0 ? `<div class="red-points-burst">+${award.pts}</div>` : ""}
            <div class="red-card-quote">«${escapeHtml(ans.text)}»</div>
            <div class="red-card-footer">
              ${
                truthRevealed
                  ? `<div class="red-card-author">
                      ${renderAvatarSvg(author.shape, author.color, 24)}
                      <span>${escapeHtml(author.name)}</span>
                    </div>`
                  : isOwn && phase === "vote"
                  ? `<span class="red-card-tag">${escapeHtml(t("red.yourCard"))}</span>`
                  : canVote
                  ? `<span class="red-card-tag" style="color:#fae086">${escapeHtml(t("red.voteBtn"))}</span>`
                  : isMyVote
                  ? `<span class="red-card-tag" style="color:#a9f2b8">${escapeHtml(t("red.voted"))}</span>`
                  : `<span></span>`
              }
              <div class="red-card-voters">
                ${
                  truthRevealed && award?.isBest
                    ? `<span class="red-card-tag red-card-tag--best">${escapeHtml(t("red.bestAnswerBadge"))}</span>`
                    : ""
                }
                ${
                  truthRevealed && award?.isExact
                    ? `<span class="red-card-tag red-card-tag--exact">${escapeHtml(t("red.exactMatchBadge"))}</span>`
                    : ""
                }
                ${
                  (phase === "vote" || truthRevealed)
                    ? voters
                        .map(
                          (vp) => `
                          <span class="red-voter-stamp">
                            ${renderAvatarSvg(vp.shape, vp.color, 18)}
                            <span>${escapeHtml(vp.name.slice(0, 10))}</span>
                          </span>`
                        )
                        .join("")
                    : ""
                }
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    if (phase === "vote" && !localVotedTarget) {
      grid.querySelectorAll(".red-answer-card--votable").forEach((cardEl) => {
        cardEl.addEventListener("click", (e) => {
          castLocalVote(cardEl.dataset.cardId, e);
        });
      });
    }
  }

  function renderScoreboardHtml(isFinale = false) {
    const everyone = getAllParticipants()
      .map((p) => ({ ...p, score: scoresMap.get(p.id) || 0 }))
      .sort((a, b) => b.score - a.score);
    const topScore = Math.max(100, everyone[0]?.score || 100);

    return `
      <div class="red-scoreboard">
        ${everyone
          .map((p, i) => {
            const pct = Math.max(8, Math.round((p.score / topScore) * 100));
            const medal = i === 0 ? "👑" : i === 1 ? "🥈" : i === 2 ? "🥉" : `${i + 1}`;
            return `
              <div class="red-score-row ${i === 0 ? "red-score-row--first" : ""}" style="animation-delay: ${i * 90}ms">
                <span class="red-score-rank">${medal}</span>
                ${renderAvatarSvg(p.shape, p.color, 34)}
                <span class="red-score-name">${escapeHtml(p.name)}</span>
                <div class="red-score-bar-wrap">
                  <div class="red-score-bar" style="width:${pct}%"></div>
                </div>
                <span class="red-score-pts">${p.score}</span>
              </div>`;
          })
          .join("")}
      </div>
      ${
        isFinale
          ? `<div class="red-finale-actions">
              ${
                isHost
                  ? `<button id="red-play-again-btn" class="red-submit-btn" type="button">✦ ${escapeHtml(t("red.playAgain"))}</button>`
                  : ""
              }
              <button id="red-finale-exit-btn" class="red-exit-btn" style="padding:12px 24px;font-size:22px" type="button">${escapeHtml(t("red.backLobby"))}</button>
            </div>`
          : `<div class="red-round-tag">${escapeHtml(t("red.nextRoundSoon"))}</div>`
      }
    `;
  }

  function renderCurrentPhase(truthRevealed = false) {
    if (!stageEl || !schedule) return;
    syncHeader();
    const round = schedule.rounds[roundIndex] || schedule.rounds[0];

    if (phase === "write") {
      stageEl.innerHTML = `
        ${buildFactBoxHtml(round, false)}
        <div class="red-write-panel">
          ${
            localSubmitted
              ? `<div class="red-submitted-banner">${escapeHtml(t("red.submitted"))}</div>`
              : `<form id="red-write-form" class="red-input-wrap" autocomplete="off">
                  <input
                    id="red-answer-input"
                    class="red-text-input"
                    type="text"
                    maxlength="64"
                    placeholder="${escapeHtml(t("red.inputPlaceholder"))}"
                  />
                  <button class="red-submit-btn" type="submit">${escapeHtml(t("red.submitBtn"))}</button>
                </form>`
          }
          ${buildStatusAvatarsHtml(answersByPlayer)}
        </div>
      `;

      const form = stageEl.querySelector("#red-write-form");
      const inp = stageEl.querySelector("#red-answer-input");
      if (inp) {
        setTimeout(() => inp.focus(), 60);
        inp.addEventListener("input", () => {
          // Subtle chalk spark on typing!
          const r = inp.getBoundingClientRect();
          spawnChalkBurst(r.left + Math.min(r.width - 20, 40 + inp.value.length * 10), r.top + r.height * 0.5, 2, ["#f8f6ea"]);
        });
      }
      form?.addEventListener("submit", (e) => {
        e.preventDefault();
        submitLocalAnswer(inp?.value || "");
      });
      return;
    }

    if (phase === "reveal" || phase === "vote" || phase === "truth") {
      stageEl.innerHTML = `
        ${buildFactBoxHtml(round, phase === "truth" && truthRevealed)}
        <div class="red-cards-grid" id="red-cards-grid"></div>
      `;
      renderCardsGrid(phase === "truth" && truthRevealed);
      return;
    }

    if (phase === "scores" || phase === "finale") {
      stageEl.innerHTML = renderScoreboardHtml(phase === "finale");
      stageEl.querySelector("#red-play-again-btn")?.addEventListener("click", () => {
        sound.playUiClick();
        start({
          book: currentBook,
          players: humanPlayers,
          selfId,
          isHost: true,
          totalRounds: schedule?.totalRounds || 5,
        });
      });
      stageEl.querySelector("#red-finale-exit-btn")?.addEventListener("click", () => {
        sound.playUiBack();
        stop();
        onExitToMenu?.();
      });
    }
  }

  // ---- Remote Multiplayer Sync (Guest receives Host state + live answers/votes) ----

  function handleRemoteState(redactedData) {
    if (!active || !redactedData) return;

    // Sync live answers & votes for current round for BOTH host and guests!
    const rKey = `r${redactedData.roundIndex ?? roundIndex}`;
    const rBucket = redactedData[rKey];
    if (rBucket?.answers) {
      let added = false;
      for (const [pid, val] of Object.entries(rBucket.answers)) {
        if (!answersByPlayer[pid] && val?.text) {
          answersByPlayer[pid] = val;
          added = true;
        }
      }
      if (added && phase === "write") {
        renderWriteAvatarsOnly();
        if (isHost) checkAllSubmitted();
      }
    }
    if (rBucket?.votes) {
      let added = false;
      for (const [vid, tid] of Object.entries(rBucket.votes)) {
        if (!votesByPlayer[vid] && tid) {
          votesByPlayer[vid] = tid;
          added = true;
        }
      }
      if (added && phase === "vote") {
        renderCardsGrid();
        if (isHost) checkAllVoted();
      }
    }

    // Guests follow host's phase transitions & schedule
    if (!isHost) {
      if (redactedData.schedule) schedule = redactedData.schedule;
      if (Array.isArray(redactedData.botPlayers)) botPlayers = redactedData.botPlayers;
      if (redactedData.scores) {
        for (const [pid, sc] of Object.entries(redactedData.scores)) {
          scoresMap.set(pid, Number(sc) || 0);
        }
      }
      if (redactedData.roundAwards) roundAwards = redactedData.roundAwards;
      if (Array.isArray(redactedData.shuffledCardIds)) shuffledCardIds = redactedData.shuffledCardIds;
      if (typeof redactedData.phaseEndsAtMs === "number") phaseEndsAtMs = redactedData.phaseEndsAtMs;

      const phaseChanged =
        redactedData.phase !== phase || (redactedData.roundIndex ?? 0) !== roundIndex;
      if (phaseChanged && redactedData.phase) {
        roundIndex = redactedData.roundIndex ?? 0;
        phase = redactedData.phase;
        if (phase === "write") {
          localSubmitted = Boolean(answersByPlayer[selfId]);
          localVotedTarget = null;
          hurrySpokenThisRound = false;
          renderCurrentPhase();
          sound.playCountdownGo();
          voiceover.speak(roundIndex === 0 ? "intro" : "round_start");
        } else if (phase === "reveal") {
          revealCount = 0;
          renderCurrentPhase();
          runRevealSequence();
        } else if (phase === "vote") {
          localVotedTarget = votesByPlayer[selfId] || null;
          revealCount = shuffledCardIds.length;
          renderCurrentPhase();
          voiceover.speak("vote_start");
        } else if (phase === "truth") {
          const tok = phaseToken;
          renderCurrentPhase(false);
          (async () => {
            await voiceover.speak("drumroll");
            sound.playDrumroll(1.3);
            if (!(await waitDelayAndVoice(1350, tok, 160))) return;
            const sm = stageEl?.querySelector(".red-smudge");
            if (sm) sm.classList.add("red-smudge--wiping");
            sound.playChalkWipe();
            if (!(await sleepWithToken(700, tok))) return;
            renderCurrentPhase(true);
            sound.playTruthFanfare();
            shakeBoard();
            voiceover.speak("truth_reveal");
          })();
        } else if (phase === "scores") {
          renderCurrentPhase();
          sound.playRevealChart();
        } else if (phase === "finale") {
          renderCurrentPhase();
          soundtrack.setMood("menu", { delaySec: 1.8 });
          sound.playRoundEnd();
          spawnConfettiRain(85);
          voiceover.speak("finale");
        }
      }
    }
  }

  // ---- Lifecycle ----

  function start({
    book,
    players = [],
    selfId: myId = "local",
    isHost: hostFlag = true,
    totalRounds = 5,
    existingSchedule = null,
    botCount = null,
  } = {}) {
    stop();
    active = true;
    isHost = Boolean(hostFlag);
    selfId = myId || "local";
    currentBook = book;
    humanPlayers = Array.isArray(players) && players.length > 0
      ? players.map((p) => ({
          id: p.id,
          name: p.name || "Игрок",
          color: p.color || SKIN_COLORS[0].hex,
          shape: p.shape || SKIN_SHAPES[0].id,
        }))
      : [{ id: selfId, name: getUiLang() === "en" ? "You" : "Вы", color: SKIN_COLORS[0].hex, shape: SKIN_SHAPES[0].id }];

    scoresMap = new Map();
    for (const p of humanPlayers) scoresMap.set(p.id, 0);
    bestQuoteHistory = [];

    if (isHost) {
      ensureFillerBots(botCount);
      schedule = existingSchedule || buildRedactedSchedule(book, Math.min(totalRounds || 5, 10), Date.now());
    } else {
      schedule = existingSchedule || buildRedactedSchedule(book, Math.min(totalRounds || 5, 10), 42);
    }

    buildShell();
    root.classList.remove("hidden");
    initFxCanvas();
    soundtrack.setMood("redacted");

    if (isHost) {
      startRound(0);
    } else {
      phase = "write";
      phaseEndsAtMs = Date.now() + WRITE_DURATION_SEC * 1000;
      tickTimer = setInterval(updateTimerDisplay, 250);
      renderCurrentPhase();
    }
  }

  function stop() {
    active = false;
    clearAllTimers();
    voiceover.stop();
    if (fxRaf) { cancelAnimationFrame(fxRaf); fxRaf = null; }
    if (fxCanvas?._cleanup) fxCanvas._cleanup();
    fxCanvas = null;
    fxCtx = null;
    root.classList.add("hidden");
    root.innerHTML = "";
  }

  function updatePlayers(players = []) {
    if (!active || !Array.isArray(players) || !players.length) return;
    humanPlayers = players.map((p) => ({
      id: p.id,
      name: p.name || "Игрок",
      color: p.color || SKIN_COLORS[0].hex,
      shape: p.shape || SKIN_SHAPES[0].id,
    }));
    for (const p of humanPlayers) {
      if (!scoresMap.has(p.id)) scoresMap.set(p.id, 0);
    }
  }

  return {
    start,
    stop,
    isActive: () => active,
    handleRemoteState,
    updatePlayers,
    getState: () => ({
      active,
      phase,
      roundIndex,
      totalRounds: schedule?.totalRounds || 0,
      participants: getAllParticipants().length,
      submittedCount: Object.keys(answersByPlayer).length,
      votesCount: Object.keys(votesByPlayer).length,
    }),
  };
}
