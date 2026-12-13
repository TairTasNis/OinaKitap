import { SKIN_COLORS, SKIN_SHAPES } from "../multiplayer/skins.js";
import { computeQuizPoints, BAIT_REWARD_POINTS, FALSE_ALARM_PENALTY, MISTAKE_PENALTY } from "./quiz-controller.js";

const BOT_NAMES = [
  "Алиса",
  "Тимур",
  "Максим",
  "Даша",
  "Артём",
  "София",
  "Егор",
  "Полина",
  "Никита",
  "Милана",
  "Кирилл",
  "Вика",
  "Данил",
  "Амина",
  "Рома",
];

export const BOT_DIFFICULTIES = {
  easy: {
    id: "easy",
    label: "Лёгкая",
    accuracy: 0.48,
    timeoutChance: 0.10,
    speedMinFrac: 0.46, // answers slower (46%..88% of question duration)
    speedMaxFrac: 0.88,
    cheatChance: 0.14,
    baitChance: 0.0,
    cheatDurationMin: 4.0,
    cheatDurationMax: 6.5,
    lookChance: 0.16,
    lookDurationMin: 2.2,
    lookDurationMax: 3.6,
    catchPlayerChance: 0.20, // low vigilance
    fallForBaitChance: 0.18,
  },
  medium: {
    id: "medium",
    label: "Средняя",
    accuracy: 0.72,
    timeoutChance: 0.03,
    speedMinFrac: 0.28,
    speedMaxFrac: 0.66,
    cheatChance: 0.30,
    baitChance: 0.12,
    cheatDurationMin: 2.6,
    cheatDurationMax: 4.8,
    lookChance: 0.38,
    lookDurationMin: 2.0,
    lookDurationMax: 3.5,
    catchPlayerChance: 0.52,
    fallForBaitChance: 0.42,
  },
  hard: {
    id: "hard",
    label: "Сложная",
    accuracy: 0.91,
    timeoutChance: 0.0,
    speedMinFrac: 0.14,
    speedMaxFrac: 0.44,
    cheatChance: 0.26, // quick sneaky peeks
    baitChance: 0.28, // actively tries to bait the player!
    cheatDurationMin: 1.6,
    cheatDurationMax: 3.1,
    lookChance: 0.64, // scans classroom frequently
    lookDurationMin: 1.8,
    lookDurationMax: 3.2,
    catchPlayerChance: 0.84, // catches careless player cheating very fast!
    fallForBaitChance: 0.55,
  },
};

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * Создаёт контроллер ботов для одиночной игры («Игра с ботами»).
 * Управляет поведением 1..15 ботов: скорость и точность ответов, списывание, байты,
 * осмотр класса и ловля игрока (и других ботов) на списывании.
 */
export function createBotMatchController({
  botCount = 3,
  difficulty = "medium",
  selfPlayer = null,
  onSyncPlayers,
  onBotCaughtPlayer,
  onBotFellForPlayerBait,
}) {
  const cfg = BOT_DIFFICULTIES[difficulty] || BOT_DIFFICULTIES.medium;
  const count = Math.max(0, Math.min(15, Math.round(Number(botCount) || 0)));

  const selfEntry = {
    id: selfPlayer?.id || "local_self",
    name: selfPlayer?.name || (localStorage.getItem("oinakitap_nickname") || "").trim() || "Вы",
    color: selfPlayer?.color || SKIN_COLORS[0].hex,
    shape: selfPlayer?.shape || SKIN_SHAPES[0].id,
    seatIndex: 0,
    score: 0,
    answers: {},
    stats: { cheats: 0, snitches: 0, falseAlarms: 0, caught: 0, baits: 0 },
    look: { yaw: 0, pitch: -0.62, lookingAround: false, cheating: false, baiting: false },
    joinedAt: 0,
  };

  // Pick distinct bot names & skins (skipping self's skin combination)
  const usedSkins = new Set([`${selfEntry.color}|${selfEntry.shape}`]);
  const shuffledNames = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  const bots = [];

  for (let i = 0; i < count; i++) {
    let chosenColor = SKIN_COLORS[(i + 1) % SKIN_COLORS.length].hex;
    let chosenShape = SKIN_SHAPES[(i + 1) % SKIN_SHAPES.length].id;
    outer: for (let ci = 0; ci < SKIN_COLORS.length; ci++) {
      for (let si = 0; si < SKIN_SHAPES.length; si++) {
        const c = SKIN_COLORS[(i + 1 + ci) % SKIN_COLORS.length].hex;
        const s = SKIN_SHAPES[(i + si) % SKIN_SHAPES.length].id;
        if (!usedSkins.has(`${c}|${s}`)) {
          chosenColor = c;
          chosenShape = s;
          usedSkins.add(`${c}|${s}`);
          break outer;
        }
      }
    }

    bots.push({
      id: `bot_${i + 1}`,
      isBot: true,
      name: shuffledNames[i % shuffledNames.length],
      color: chosenColor,
      shape: chosenShape,
      seatIndex: i + 1,
      score: 0,
      hiddenScore: 0,
      answers: {},
      stats: { cheats: 0, snitches: 0, falseAlarms: 0, caught: 0, baits: 0 },
      look: { yaw: 0, pitch: -0.62, lookingAround: false, cheating: false, baiting: false },
      joinedAt: i + 1,
      // Per-question AI plan
      _qPlan: null,
      _caughtBySelfThisQ: false,
      _baitedSelfThisQ: false,
      _snitchMult: 1,
      _roundCorrect: 0,
      _cheatedThisRound: false,
    });
  }

  let currentPhase = "idle";
  let activeModifierId = null;
  let allowCheatingGlobal = true;
  let currentQuestion = null;
  let currentAnswerKey = "";
  let questionStartedAtMs = 0;
  let questionElapsedSec = 0;
  let questionTotalSec = 20;
  let playerCheatingNow = false;
  let playerBaitingNow = false;
  let playerCatchCooldown = 0;
  let playerBaitCooldown = 0;
  let dirtySyncTimer = 0;

  function getPlayersList() {
    return [selfEntry, ...bots];
  }

  function emitSync() {
    onSyncPlayers?.(getPlayersList(), selfEntry.id);
  }

  function setSelfState({ score, look, stats, answerKey, optionIndex, earnedPoints } = {}) {
    if (typeof score === "number") selfEntry.score = Math.round(score);
    if (look) selfEntry.look = { ...selfEntry.look, ...look };
    if (stats) selfEntry.stats = { ...stats };
    if (answerKey && optionIndex !== undefined) {
      selfEntry.answers[answerKey] = {
        optionIndex,
        earnedPoints: Math.round(Number(earnedPoints) || 0),
        answeredAt: Date.now(),
      };
    }
    playerCheatingNow = Boolean(selfEntry.look?.cheating);
    playerBaitingNow = Boolean(selfEntry.look?.baiting);
  }

  function resetBotLooks() {
    for (const b of bots) {
      b.look = { yaw: 0, pitch: -0.62, lookingAround: false, cheating: false, baiting: false };
      b._qPlan = null;
    }
  }

  function startRound({ modifierId = null, allowCheating = true } = {}) {
    activeModifierId = modifierId;
    allowCheatingGlobal = allowCheating;
    currentPhase = "reading";
    for (const b of bots) {
      b._roundCorrect = 0;
      b._cheatedThisRound = false;
    }
    resetBotLooks();
    emitSync();
  }

  function startQuestion({ question, answerKey, durationSec, modifierId = null, allowCheating = true } = {}) {
    currentPhase = "quiz";
    currentQuestion = question;
    currentAnswerKey = answerKey;
    questionStartedAtMs = performance.now();
    questionElapsedSec = 0;
    questionTotalSec = Math.max(5, Number(durationSec) || 20);
    activeModifierId = modifierId;
    allowCheatingGlobal = allowCheating;
    playerCatchCooldown = 0;
    playerBaitCooldown = 0;

    const canCheat = allowCheatingGlobal && activeModifierId !== "no_cheat";
    const canLook = activeModifierId !== "no_look_fast";

    for (const b of bots) {
      b.look = { yaw: 0, pitch: -0.62, lookingAround: false, cheating: false, baiting: false };
      b._caughtBySelfThisQ = false;
      b._baitedSelfThisQ = false;
      b._snitchMult = 1;

      const willTimeout = Math.random() < cfg.timeoutChance;
      const answerAt = willTimeout
        ? questionTotalSec + 5
        : Math.min(
            questionTotalSec - 0.6,
            Math.max(1.1, randRange(cfg.speedMinFrac, cfg.speedMaxFrac) * questionTotalSec)
          );

      // Trap questions slightly reduce bot accuracy on easy/medium
      const trapPenalty = question?.isTrap ? (cfg.id === "easy" ? 0.14 : cfg.id === "medium" ? 0.09 : 0.04) : 0;
      const effAcc = Math.max(0.15, Math.min(0.98, cfg.accuracy - trapPenalty));
      let willBeCorrect = Math.random() < effAcc;

      // Decide if bot will cheat, bait, or look around during this question
      let action = "none"; // 'cheat' | 'bait' | 'look' | 'none'
      let actionStart = 999;
      let actionEnd = 999;

      const roll = Math.random();
      if (canCheat && roll < cfg.cheatChance) {
        action = "cheat";
        actionStart = randRange(0.9, Math.max(1.4, Math.min(answerAt - 1.2, questionTotalSec * 0.45)));
        actionEnd = Math.min(answerAt - 0.2, actionStart + randRange(cfg.cheatDurationMin, cfg.cheatDurationMax));
        // Cheating boosts bot accuracy if it finishes peeking without getting caught!
        if (!willBeCorrect && Math.random() < 0.72) willBeCorrect = true;
      } else if (canCheat && canLook && roll < cfg.cheatChance + cfg.baitChance) {
        action = "bait";
        actionStart = randRange(1.0, Math.max(1.6, Math.min(answerAt - 1.0, questionTotalSec * 0.45)));
        actionEnd = Math.min(questionTotalSec - 1.0, actionStart + randRange(2.4, 4.4));
      } else if (canLook && Math.random() < cfg.lookChance) {
        action = "look";
        actionStart = randRange(1.2, Math.max(1.8, questionTotalSec * 0.55));
        actionEnd = Math.min(questionTotalSec - 0.8, actionStart + randRange(cfg.lookDurationMin, cfg.lookDurationMax));
      }

      const correctIdx = question?.correctIndex ?? 0;
      let chosenOpt = correctIdx;
      if (!willBeCorrect) {
        const wrongs = [0, 1, 2, 3].filter((idx) => idx !== correctIdx);
        chosenOpt = wrongs[Math.floor(Math.random() * wrongs.length)];
      }

      b._qPlan = {
        answered: false,
        answerAt,
        willTimeout,
        chosenOpt,
        isCorrect: willBeCorrect,
        action,
        actionStart,
        actionEnd,
        cheatCounted: false,
        scanYaw: randRange(-1.15, 1.15),
        scanDir: Math.random() > 0.5 ? 1 : -1,
        nextVigilanceCheckAt: actionStart + randRange(0.55, 1.15),
      };
    }

    emitSync();
  }

  function applyBotScoreDelta(bot, delta) {
    if (activeModifierId === "mystery_bag") {
      bot.hiddenScore += delta;
    } else {
      bot.score = Math.round(bot.score + delta);
    }
  }

  function handlePlayerCaughtBot(botId) {
    const bot = bots.find((b) => b.id === botId);
    if (!bot || bot._caughtBySelfThisQ) return;
    bot._caughtBySelfThisQ = true;
    bot.stats.caught += 1;
    if (bot._qPlan) {
      bot._qPlan.action = "none";
      bot._qPlan.actionEnd = 0;
    }
    bot.look = { yaw: 0, pitch: -0.62, lookingAround: false, cheating: false, baiting: false };
    emitSync();
  }

  function handlePlayerBaitedByBot(botId) {
    const bot = bots.find((b) => b.id === botId);
    if (!bot || bot._baitedSelfThisQ) return;
    bot._baitedSelfThisQ = true;
    bot.stats.baits += 1;
    applyBotScoreDelta(bot, BAIT_REWARD_POINTS);
    if (bot._qPlan) {
      bot._qPlan.action = "none";
      bot._qPlan.actionEnd = 0;
    }
    bot.look = { yaw: 0, pitch: -0.62, lookingAround: false, cheating: false, baiting: false };
    emitSync();
  }

  function finishQuestionReveal() {
    currentPhase = "reveal";
    for (const b of bots) {
      if (b._qPlan && !b._qPlan.answered) {
        b._qPlan.answered = true;
        b.answers[currentAnswerKey] = {
          optionIndex: -1,
          earnedPoints: activeModifierId === "mistake_penalty" ? -MISTAKE_PENALTY : 0,
          answeredAt: Date.now(),
        };
        if (activeModifierId === "mistake_penalty") {
          applyBotScoreDelta(b, -MISTAKE_PENALTY);
        }
      }
      b.look = { yaw: 0, pitch: -0.62, lookingAround: false, cheating: false, baiting: false };
    }
    emitSync();
  }

  function finishRound(questionsInRound = 3) {
    currentPhase = "round_complete";
    if (activeModifierId === "streak_bonus") {
      for (const b of bots) {
        if (!b._cheatedThisRound && b._roundCorrect >= questionsInRound) {
          applyBotScoreDelta(b, 150);
        }
      }
    }
    resetBotLooks();
    emitSync();
  }

  function revealMysteryScoresAtEnd() {
    for (const b of bots) {
      if (b.hiddenScore !== 0) {
        b.score = Math.round(b.score + b.hiddenScore);
        b.hiddenScore = 0;
      }
    }
    resetBotLooks();
    emitSync();
  }

  function update(dt) {
    if (!bots.length || currentPhase !== "quiz" || !currentQuestion) return;
    const safeDt = Math.min(Math.max(dt, 0.001), 0.25);
    const wallElapsed = (performance.now() - questionStartedAtMs) / 1000;
    const realDelta = Math.max(0.001, wallElapsed - questionElapsedSec);
    questionElapsedSec = wallElapsed;
    if (playerCatchCooldown > 0) playerCatchCooldown = Math.max(0, playerCatchCooldown - realDelta);
    if (playerBaitCooldown > 0) playerBaitCooldown = Math.max(0, playerBaitCooldown - realDelta);

    let changed = false;

    for (const b of bots) {
      const p = b._qPlan;
      if (!p) continue;

      // 1. Update bot pose (cheating / baiting / looking around)
      const inWindow = questionElapsedSec >= p.actionStart && questionElapsedSec <= p.actionEnd;
      const wantCheat = p.action === "cheat" && inWindow;
      const wantBait = p.action === "bait" && inWindow;
      const wantLook = p.action === "look" && inWindow;

      if (wantCheat && !p.cheatCounted) {
        p.cheatCounted = true;
        b.stats.cheats += 1;
        b._cheatedThisRound = true;
      }

      if (b.look.cheating !== wantCheat || b.look.baiting !== wantBait || b.look.lookingAround !== wantLook) {
        b.look.cheating = wantCheat;
        b.look.baiting = wantBait;
        b.look.lookingAround = wantLook;
        if (!wantLook) {
          b.look.yaw = wantCheat || wantBait ? 0.34 : 0;
          b.look.pitch = wantCheat || wantBait ? -0.96 : -0.62;
        }
        changed = true;
      }

      if (wantLook) {
        p.scanYaw += p.scanDir * safeDt * 0.9;
        if (p.scanYaw > 1.35) { p.scanYaw = 1.35; p.scanDir = -1; }
        if (p.scanYaw < -1.35) { p.scanYaw = -1.35; p.scanDir = 1; }
        b.look.yaw = p.scanYaw;
        b.look.pitch = -0.06;

        // Vigilance check: can this scanning bot catch the local player cheating OR fall for player's bait?
        if (questionElapsedSec >= p.nextVigilanceCheckAt) {
          p.nextVigilanceCheckAt = questionElapsedSec + randRange(0.9, 1.5);

          if (playerCheatingNow && playerCatchCooldown <= 0 && Math.random() < cfg.catchPlayerChance) {
            playerCatchCooldown = 4.0;
            b.stats.snitches += 1;
            b._snitchMult = activeModifierId === "double_snitch" ? 4 : 2;
            onBotCaughtPlayer?.(b);
            changed = true;
          } else if (playerBaitingNow && playerBaitCooldown <= 0 && Math.random() < cfg.fallForBaitChance) {
            playerBaitCooldown = 4.0;
            b.stats.falseAlarms += 1;
            const pen = activeModifierId === "double_penalty" ? FALSE_ALARM_PENALTY * 2 : FALSE_ALARM_PENALTY;
            applyBotScoreDelta(b, -pen);
            onBotFellForPlayerBait?.(b);
            changed = true;
          }
        }
      }

      // 2. Submit bot answer at scheduled time
      if (!p.answered && !p.willTimeout && questionElapsedSec >= p.answerAt) {
        p.answered = true;
        const remSec = Math.max(0, questionTotalSec - questionElapsedSec);
        let pts = 0;
        if (p.isCorrect) {
          pts = computeQuizPoints(remSec, questionTotalSec, currentQuestion.points);
          if (activeModifierId === "double_points") pts *= 2;
          pts = Math.round(pts * b._snitchMult);
          b._roundCorrect += 1;
        } else if (activeModifierId === "mistake_penalty") {
          pts = -MISTAKE_PENALTY;
        }

        if (pts !== 0) applyBotScoreDelta(b, pts);
        b.answers[currentAnswerKey] = {
          optionIndex: p.chosenOpt,
          earnedPoints: pts,
          answeredAt: Date.now(),
        };
        // Stop cheating once answered
        if (p.action === "cheat") {
          p.action = "none";
          b.look.cheating = false;
          b.look.yaw = 0;
          b.look.pitch = -0.62;
        }
        changed = true;
      }
    }

    dirtySyncTimer += safeDt;
    if (changed || dirtySyncTimer >= 0.22) {
      dirtySyncTimer = 0;
      emitSync();
    }
  }

  return {
    getPlayersList,
    setSelfState,
    startRound,
    startQuestion,
    handlePlayerCaughtBot,
    handlePlayerBaitedByBot,
    finishQuestionReveal,
    finishRound,
    revealMysteryScoresAtEnd,
    update,
  };
}
