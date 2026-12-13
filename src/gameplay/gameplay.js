import { showToast } from "../shared/toast.js";
import { t, getUiLang, onUiLangChange } from "../shared/i18n.js";
import { sound } from "../audio/sound-engine.js";
import { soundtrack } from "../audio/soundtrack.js";
import { voiceover } from "../audio/voiceover.js";
import { ClassroomEngine } from "./classroom-engine.js";
import { QUIZ_OPTION_UV } from "./classroom-textures.js";
import { renderChalkResultsChart } from "./chalk-chart.js";
import { createBookReaderController } from "./book-reader.js";
import { TOTAL_ROUNDS, getModifierById, deduplicateRoundModifiers, stripVowelsFromText } from "./modifiers.js";
import {
  fetchBookContent,
  getCachedOrDefaultBook,
  buildMatchSchedule,
  resolveRoundFromPlan,
} from "./books-repository.js";
import {
  BAIT_REWARD_POINTS,
  buildLeaderboard,
  collectQuestionAnswers,
  createQuizSession,
} from "./quiz-controller.js";
import { createBotMatchController } from "./bot-ai.js";

function formatTimer(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem < 10 ? "0" : ""}${rem}`;
}

/**
 * Controls the 3D Gameplay Classroom scene & complete 7-round match loop:
 *  - 7 unique non-repeating random facts from 25 chemistry facts (250 WPM)
 *  - 14 round modifiers with exact round chances (0%, 20%, 40%, 60%, 80%, 100%, 100%)
 *  - Trap questions on exact numbers & details
 *  - Hold 0.5s «Осмотреться» & «Списать», plus «🎭 Байт» mindgames
 *  - White-chalk X/Y graph reveal after each question
 *  - End-of-match review (all 7 played facts + full 25-fact book reader with answers)
 */
export function createGameplayController({
  onExit,
  onLookChange,
  onScoreChange,
  onSubmitAnswer,
  onReportCaught,
  onReportBait,
  onResetQuiz,
  onStatsChange,
  onOpenSettings,
}) {
  const screenEl = document.getElementById("gameplay-screen");
  const canvas = document.getElementById("gameplay-canvas");
  const roundPillEl = document.getElementById("gameplay-round-pill");
  const modifierPillEl = document.getElementById("gameplay-modifier-pill");
  const btnLookAround = document.getElementById("btn-look-around");
  const btnLookFill = document.getElementById("btn-look-fill");
  const btnLookLabel = document.getElementById("btn-look-label");

  const bottomActionsEl = document.getElementById("gameplay-bottom-actions");
  const btnCheat = document.getElementById("btn-cheat");
  const btnCheatFill = document.getElementById("btn-cheat-fill");
  const btnCheatLabel = document.getElementById("btn-cheat-label");
  const btnBait = document.getElementById("btn-bait");

  const endActionsEl = document.getElementById("gameplay-end-actions");
  const btnToggleEndCamera = document.getElementById("btn-toggle-end-camera");
  const btnOpenMatchReview = document.getElementById("btn-open-match-review");
  const btnOpenFullBook = document.getElementById("btn-open-full-book");
  const btnEndExit = document.getElementById("btn-end-exit");

  const bonusBadgeEl = document.getElementById("gameplay-bonus-badge");
  const btnMobilePage = document.getElementById("btn-mobile-page");
  const factTapHintEl = document.getElementById("gameplay-fact-tap-hint");
  const factZoomEl = document.getElementById("gameplay-fact-zoom");
  const factZoomBackdrop = document.getElementById("fact-zoom-backdrop");
  const btnFactZoomClose = document.getElementById("btn-fact-zoom-close");
  const factZoomBookEl = document.getElementById("fact-zoom-book");
  const factZoomTitleEl = document.getElementById("fact-zoom-title");
  const factZoomSubtitleEl = document.getElementById("fact-zoom-subtitle");
  const factZoomTextEl = document.getElementById("fact-zoom-text");
  const factZoomCoffeeEl = document.getElementById("fact-zoom-coffee");
  const factZoomTimerEl = document.getElementById("fact-zoom-timer");
  const factZoomTimerValEl = document.getElementById("fact-zoom-timer-val");
  const factZoomTimerBarEl = document.getElementById("fact-zoom-timer-bar");
  const lookHintEl = document.getElementById("gameplay-look-hint");
  const nameTagsHost = document.getElementById("gameplay-name-tags");
  const chalkTooltipEl = document.getElementById("chalk-head-tooltip");
  const flashlightEl = document.getElementById("gameplay-flashlight");

  const quizOptButtons = [0, 1, 2, 3].map((i) => document.getElementById(`btn-quiz-opt-${i}`));

  const revealEl = document.getElementById("gameplay-answers-reveal");
  const revealChartCanvas = document.getElementById("reveal-chart-canvas");

  const pauseModalEl = document.getElementById("gameplay-pause-modal");
  const pauseBackdropEl = document.getElementById("gameplay-pause-backdrop");
  const btnPauseResume = document.getElementById("btn-pause-resume");
  const btnPauseSettings = document.getElementById("btn-pause-settings");
  const btnPauseExit = document.getElementById("btn-pause-exit");

  const countdownEl = document.getElementById("gameplay-countdown");
  const countdownNumEl = document.getElementById("gameplay-countdown-num");
  const countdownSubEl = document.getElementById("gameplay-countdown-sub");
  const timerEl = document.getElementById("gameplay-timer");
  const timerLabelEl = document.getElementById("gameplay-timer-label");
  const timerValueEl = document.getElementById("gameplay-timer-value");
  const timerBarEl = document.getElementById("gameplay-timer-bar");
  const phaseBannerEl = document.getElementById("gameplay-phase-banner");

  const bookReader = createBookReaderController();

  let engine = null;
  let active = false;
  let lookingAround = false;
  let cheating = false;
  let baiting = false;
  let pauseMenuOpen = false;
  let factZoomOpen = false;
  let revealVisible = false;
  let rafId = 0;
  let lastTs = 0;
  let sessionSeq = 0;

  let latestPlayersList = [];
  let currentSelfId = null;
  let botController = null;
  let mobilePageSide = "left"; // 'left' | 'right' for portrait phone focus!

  // 7-round match state
  let currentBook = null;
  let matchSchedule = null; // { bookId, totalRounds: 7, rounds: [...] }
  let playedRoundsHistory = []; // resolved round objects for end-of-match review
  let currentRoundIdx = 0; // 0 .. totalRounds - 1
  let cumulativeVisibleScore = 0;
  let cumulativeHiddenScore = 0;
  let totalCorrectAnswers = 0;
  let totalQuestionsAsked = 0;
  let endBoardFocused = false;
  let localMatchStats = { cheats: 0, snitches: 0, falseAlarms: 0, caught: 0, baits: 0 };
  let lastClassicVoAt = 0;
  let hurryVoSpokenRound = -1;

  function maybeSpeakClassicCue(clipId, force = false) {
    const now = performance.now();
    if (!force && now - lastClassicVoAt < 4800) return;
    lastClassicVoAt = now;
    voiceover.speakClip(clipId);
  }
  let localAnswersMap = {};

  // Catch-cheater & bait tracking
  const caughtThisQuestion = new Set();
  const falseAlarmCooldown = new Map();
  let lastCaughtNoticeAt = 0;
  let lastBaitNoticeAt = 0;

  // Round phase state: 'idle' | 'countdown' | 'reading' | 'quiz' | 'round_complete' | 'quiz_results'
  let roundPhase = "idle";
  let roundNumber = 1;
  let activeModifier = null; // modifier object or null
  let currentRound = null;
  let quizSession = null;
  let countdownValue = 3;
  let countdownTimerId = null;
  let quizAdvanceTimerId = null;
  let readingEndsAtMs = 0;
  let readingTotalSec = 20;
  let lastDisplayedSec = -1;

  // Hold-to-look (0.5s) & Hold-to-cheat (0.5s) state
  const LOOK_HOLD_MS = 500;
  const CHEAT_HOLD_MS = 500;
  const REVEAL_DURATION_MS = 3200;

  let lookHoldActive = false;
  let lookHoldSource = null;
  let lookHoldStartMs = 0;

  let cheatHoldActive = false;
  let cheatHoldStartMs = 0;

  let dragging = false;
  let dragLastX = 0;
  let dragLastY = 0;
  let dragTotalMoved = 0;

  let lastLookSentAt = 0;
  let lastSentYaw = null;
  let lastSentPitch = null;
  let lastSentLooking = null;
  let lastSentCheating = null;
  let lastSentBaiting = null;

  const keysDown = new Set();
  const tagMap = new Map();

  function ensureEngine() {
    if (!engine) {
      engine = new ClassroomEngine(canvas);
    }
    return engine;
  }

  function clearRoundTimers() {
    if (countdownTimerId) {
      clearTimeout(countdownTimerId);
      countdownTimerId = null;
    }
    if (quizAdvanceTimerId) {
      clearTimeout(quizAdvanceTimerId);
      quizAdvanceTimerId = null;
    }
  }

  function isLookDisabled() {
    return activeModifier?.id === "no_look_fast";
  }

  function isCheatDisabled() {
    if (matchSchedule?.settings?.allowCheating === false) return true;
    return activeModifier?.id === "no_cheat";
  }

  function hideChalkTooltip() {
    if (!chalkTooltipEl) return;
    chalkTooltipEl.classList.add("hidden");
  }

  function showChalkTooltip(hit) {
    if (!chalkTooltipEl || !hit) {
      hideChalkTooltip();
      return;
    }
    const col = hit.player?.color || "#f4f2e6";
    chalkTooltipEl.innerHTML = "";
    const row = document.createElement("div");
    row.className = "chalk-tooltip-head";
    const dot = document.createElement("span");
    dot.className = "chalk-tooltip-dot";
    dot.style.backgroundColor = col;
    const title = document.createElement("span");
    title.className = "chalk-tooltip-title";
    title.textContent = hit.title || hit.player?.name || "Игрок";
    row.appendChild(dot);
    row.appendChild(title);
    chalkTooltipEl.appendChild(row);

    if (hit.subtitle) {
      const sub = document.createElement("div");
      sub.className = "chalk-tooltip-sub";
      sub.textContent = hit.subtitle;
      chalkTooltipEl.appendChild(sub);
    }
    if (hit.detail) {
      const det = document.createElement("div");
      det.className = "chalk-tooltip-detail";
      det.textContent = hit.detail;
      chalkTooltipEl.appendChild(det);
    }

    const clampedX = Math.max(110, Math.min(window.innerWidth - 110, hit.screenX));
    const clampedY = Math.max(76, Math.min(window.innerHeight - 90, hit.screenY - 10));
    chalkTooltipEl.style.left = `${clampedX.toFixed(1)}px`;
    chalkTooltipEl.style.top = `${clampedY.toFixed(1)}px`;
    chalkTooltipEl.classList.remove("hidden");
  }

  function buildEndMatchBoardStats() {
    const selfFallback = getSelfFallbackInfo();
    const participants =
      Array.isArray(latestPlayersList) && latestPlayersList.length > 0
        ? latestPlayersList.filter(Boolean)
        : [selfFallback];

    let totalCorrect = 0;
    let totalPossible = 0;
    let totalCheats = 0;
    let totalSnitches = 0;
    let totalFalseAlarms = 0;
    let totalBaits = 0;
    let totalCaught = 0;

    const playerTotals = new Map();
    for (const p of participants) {
      const isSelf = p.id === selfFallback.id;
      const pStats = isSelf ? localMatchStats : p.stats || {};
      totalCheats += Number(pStats.cheats) || 0;
      totalSnitches += Number(pStats.snitches) || 0;
      totalFalseAlarms += Number(pStats.falseAlarms) || 0;
      totalBaits += Number(pStats.baits) || 0;
      totalCaught += Number(pStats.caught) || 0;
      playerTotals.set(p.id, {
        id: p.id,
        name: p.name || "Игрок",
        color: p.color || "#c43e3a",
        shape: p.shape || "circle",
        score: isSelf ? Math.round(cumulativeVisibleScore) : Math.round(Number(p.score) || 0),
        cheats: Number(pStats.cheats) || 0,
        snitches: Number(pStats.snitches) || 0,
        correct: 0,
        possible: 0,
      });
    }

    const roundsData = playedRoundsHistory.map((r) => {
      const qs = Array.isArray(r.questions) ? r.questions : [];
      const correctPlayers = [];
      let roundCorrectTotal = 0;
      let roundPossibleTotal = 0;

      for (const p of participants) {
        const isSelf = p.id === selfFallback.id;
        let pCorrect = 0;
        for (let qi = 0; qi < qs.length; qi++) {
          const key = `r${r.roundNumber}_q${qi}`;
          const remoteAns = p.answers?.[key];
          let optIdx = null;
          if (isSelf && localAnswersMap[key] !== undefined) {
            optIdx = localAnswersMap[key];
          } else if (remoteAns && typeof remoteAns.optionIndex === "number") {
            optIdx = remoteAns.optionIndex;
          }
          roundPossibleTotal += 1;
          const pt = playerTotals.get(p.id);
          if (pt) pt.possible += 1;
          if (optIdx === qs[qi].correctIndex) {
            pCorrect += 1;
            roundCorrectTotal += 1;
            if (pt) pt.correct += 1;
          }
        }
        if (pCorrect > 0) {
          correctPlayers.push({
            id: p.id,
            name: p.name || "Игрок",
            color: p.color || "#c43e3a",
            shape: p.shape || "circle",
            correctCount: pCorrect,
            totalCount: qs.length,
          });
        }
      }

      totalCorrect += roundCorrectTotal;
      totalPossible += roundPossibleTotal;
      const accuracyPct = roundPossibleTotal > 0 ? Math.round((roundCorrectTotal / roundPossibleTotal) * 100) : 0;

      return {
        roundNumber: r.roundNumber,
        factNumber: r.factNumber,
        factTitle: r.factTitle || `Факт №${r.factNumber}`,
        modifierName: r.modifier?.name || null,
        correctPlayers,
        accuracyPct,
      };
    });

    const leaderboard = Array.from(playerTotals.values())
      .map((p) => ({
        ...p,
        accuracy: p.possible > 0 ? Math.round((p.correct / p.possible) * 100) : 0,
      }))
      .sort((a, b) => b.score - a.score);

    const avgAccuracy = totalPossible > 0 ? Math.round((totalCorrect / totalPossible) * 100) : 0;

    return {
      bookTitle: currentBook?.title || "Интересные факты: Химия",
      rounds: roundsData,
      leaderboard,
      avgAccuracy,
      totalCorrect,
      totalPossible,
      totalCheats,
      totalSnitches,
      totalFalseAlarms,
      totalBaits,
      totalCaught,
    };
  }

  function isLightsOutActive() {
    return (
      active &&
      activeModifier?.id === "lights_out" &&
      (roundPhase === "reading" || roundPhase === "quiz") &&
      !lookingAround &&
      !revealVisible &&
      !pauseMenuOpen &&
      !bookReader.isOpen()
    );
  }

  function syncFlashlightOverlay() {
    if (!flashlightEl) return;
    flashlightEl.classList.toggle("hidden", !isLightsOutActive());
  }

  function getSelfFallbackInfo() {
    const savedNick = (localStorage.getItem("oinakitap_nickname") || "").trim();
    const remoteSelf = latestPlayersList.find((p) => p && p.id === currentSelfId);
    if (remoteSelf) return remoteSelf;
    return {
      id: currentSelfId || "local_self",
      name: savedNick || (getUiLang() === "en" ? "You" : "Вы"),
      color: "#c43e3a",
      shape: "circle",
    };
  }

  function getCurrentVisibleScore() {
    return quizSession ? quizSession.getVisibleScore() : cumulativeVisibleScore;
  }

  function getCurrentLeaderboard() {
    return buildLeaderboard(latestPlayersList, getSelfFallbackInfo(), getCurrentVisibleScore());
  }

  function getCurrentAnswerStats() {
    if (!quizSession) {
      return { answeredCount: 0, totalPlayers: 1, allAnswered: false, choicesByOption: [[], [], [], []], timedOut: [] };
    }
    return collectQuestionAnswers(
      latestPlayersList,
      quizSession.getAnswerKey(),
      getSelfFallbackInfo(),
      quizSession.getSelectedOption()
    );
  }

  function buildQuizSpreadOpts(extra = {}) {
    const qState = quizSession ? quizSession.getRenderState() : {};
    const stats = getCurrentAnswerStats();
    const totalRounds = matchSchedule?.totalRounds || TOTAL_ROUNDS;
    return {
      phase: roundPhase === "quiz_results" ? "quiz_results" : roundPhase === "round_complete" ? "round_complete" : "quiz",
      bookTitle: currentRound?.bookTitle || currentBook?.title || "Интересные факты: Химия",
      factNumber: currentRound?.factNumber ?? 1,
      roundNumber,
      totalRounds,
      selfId: currentSelfId || "local_self",
      leaderboard: getCurrentLeaderboard(),
      answeredCount: stats.answeredCount,
      totalPlayers: stats.totalPlayers,
      ...qState,
      ...extra,
    };
  }

  function refreshQuizNotebook(extra = {}) {
    if (!active || !engine) return;
    if (roundPhase !== "quiz" && roundPhase !== "round_complete" && roundPhase !== "quiz_results") return;
    engine.updateNotebookPages(buildQuizSpreadOpts(extra));
  }

  function syncChalkboard() {
    if (!engine) return;
    const en = getUiLang() === "en";
    let stageLabel = "";
    if (roundPhase === "countdown") {
      stageLabel = en ? "Get ready to read" : "Подготовка к чтению";
    } else if (roundPhase === "reading") {
      stageLabel = en ? "Reading the fact" : "Чтение факта";
    } else if (roundPhase === "quiz" && quizSession) {
      stageLabel = en
        ? `Quiz · Q ${quizSession.getIndex() + 1} / ${quizSession.getTotal()}`
        : `Тест · Вопрос ${quizSession.getIndex() + 1} / ${quizSession.getTotal()}`;
    } else if (roundPhase === "round_complete") {
      stageLabel = en ? "Round complete" : "Раунд завершён";
    } else if (roundPhase === "quiz_results") {
      stageLabel = en ? "Match Finale" : "Финал игры";
    }
    const modNames = activeModifier ? [activeModifier.name] : [];
    engine.updateChalkboard({
      roundNumber,
      stageLabel,
      modifiers: modNames,
    });
  }

  function syncRoundAndModifierHud() {
    const totalRounds = matchSchedule?.totalRounds || TOTAL_ROUNDS;
    if (roundPillEl) {
      roundPillEl.classList.toggle("hidden", !active);
      roundPillEl.textContent =
        roundPhase === "quiz_results"
          ? t("hud.results", { total: totalRounds })
          : t("hud.round", { n: roundNumber, total: totalRounds });
    }
    if (modifierPillEl) {
      const showMod = Boolean(active && activeModifier && roundPhase !== "quiz_results");
      modifierPillEl.classList.toggle("hidden", !showMod);
      if (showMod) {
        modifierPillEl.textContent = `✦ ${activeModifier.name}: ${activeModifier.shortDesc}`;
      }
    }
  }

  function syncBonusBadge() {
    const mult = quizSession ? quizSession.getMultiplier() : 1;
    const hasBonus = Boolean(active && roundPhase === "quiz" && mult >= 2);
    if (bonusBadgeEl) {
      bonusBadgeEl.classList.toggle("hidden", !hasBonus);
      if (hasBonus) {
        bonusBadgeEl.textContent = t("hud.bonusPts", { mult });
      }
    }
  }

  function isCompactMobile() {
    return (
      document.body.classList.contains("is-mobile-device") ||
      window.innerWidth <= 960 ||
      window.innerHeight <= 560 ||
      Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches)
    );
  }

  function syncFactTapHint() {
    if (!factTapHintEl) return;
    factTapHintEl.textContent = t("hud.tapFactZoom");
    const show =
      active &&
      roundPhase === "reading" &&
      !lookingAround &&
      !factZoomOpen &&
      !pauseMenuOpen &&
      !isPortraitPhone();
    factTapHintEl.classList.toggle("hidden", !show);
  }

  function openFactZoom() {
    if (!active || roundPhase !== "reading" || !currentRound || lookingAround || pauseMenuOpen) return;
    if (!factZoomEl) return;
    factZoomOpen = true;
    if (factZoomBookEl) factZoomBookEl.textContent = currentRound.bookTitle || "";
    if (factZoomTitleEl) factZoomTitleEl.textContent = t("hud.factTitle", { n: currentRound.factNumber });
    const fzTimerLbl = factZoomEl.querySelector(".fact-zoom-timer-label");
    if (fzTimerLbl) fzTimerLbl.textContent = t("hud.reading");
    const fzFooter = factZoomEl.querySelector(".fact-zoom-footer");
    if (fzFooter) fzFooter.textContent = t("hud.factZoomCloseHint");
    if (factZoomSubtitleEl) {
      factZoomSubtitleEl.textContent = currentRound.factTitle || "";
      factZoomSubtitleEl.classList.toggle("hidden", !currentRound.factTitle);
    }
    if (factZoomTextEl) {
      const txt =
        currentRound.modifierId === "no_vowels"
          ? stripVowelsFromText(currentRound.factText || "")
          : currentRound.factText || "";
      factZoomTextEl.textContent = txt;
    }
    if (factZoomCoffeeEl) {
      factZoomCoffeeEl.classList.toggle("hidden", currentRound.modifierId !== "coffee_stain");
    }
    const remSec = Math.max(0, (readingEndsAtMs - performance.now()) / 1000);
    if (factZoomTimerValEl) factZoomTimerValEl.textContent = formatTimer(Math.ceil(remSec));
    if (factZoomTimerBarEl) {
      const pct = Math.max(0, Math.min(100, (remSec / readingTotalSec) * 100));
      factZoomTimerBarEl.style.width = `${pct.toFixed(1)}%`;
    }
    if (factZoomTimerEl) factZoomTimerEl.classList.toggle("fact-zoom-timer--urgent", Math.ceil(remSec) <= 5);
    factZoomEl.classList.remove("hidden");
    syncFactTapHint();
    sound.playUiClick();
  }

  function closeFactZoom(silent = false) {
    if (!factZoomOpen) return;
    factZoomOpen = false;
    factZoomEl?.classList.add("hidden");
    syncFactTapHint();
    if (!silent) sound.playUiBack();
  }

  function syncLookHint() {
    if (!lookHintEl) return;
    const pen = quizSession ? quizSession.getFalseAlarmPenalty() : 20;
    const multLbl = activeModifier?.id === "double_snitch" ? "×4" : "×2";
    const compact = isCompactMobile();
    lookHintEl.textContent =
      roundPhase === "quiz"
        ? compact
          ? t("hud.lookHintQuizMobile", { mult: multLbl, pen })
          : t("hud.lookHintQuiz", { mult: multLbl, pen })
        : compact
        ? t("hud.lookHintReadMobile")
        : t("hud.lookHintRead");
    lookHintEl.classList.toggle("gameplay-look-hint--visible", lookingAround);
  }

  function emitLook(force = false) {
    if (!active || !engine) return;
    const now = performance.now();
    const state = engine.getHeadLookState();
    const changed =
      lastSentLooking !== state.lookingAround ||
      lastSentCheating !== state.cheating ||
      lastSentBaiting !== state.baiting ||
      lastSentYaw === null ||
      Math.abs(state.yaw - lastSentYaw) > 0.025 ||
      Math.abs(state.pitch - lastSentPitch) > 0.025;

    if (!changed) return;
    if (!force && now - lastLookSentAt < 85) return;

    lastLookSentAt = now;
    lastSentYaw = state.yaw;
    lastSentPitch = state.pitch;
    lastSentLooking = state.lookingAround;
    lastSentCheating = state.cheating;
    lastSentBaiting = state.baiting;
    if (active && engine && onLookChange) {
      onLookChange(state);
    }
    if (botController) {
      botController.setSelfState({ look: state });
    }
  }

  function cancelLookHold() {
    lookHoldActive = false;
    lookHoldSource = null;
    lookHoldStartMs = 0;
    if (btnLookFill) btnLookFill.style.width = "0%";
    btnLookAround.classList.remove("gameplay-btn--holding");
  }

  function startLookHold(source) {
    if (lookHoldActive || lookingAround || isLookDisabled()) return;
    lookHoldActive = true;
    lookHoldSource = source;
    lookHoldStartMs = performance.now();
    btnLookAround.classList.add("gameplay-btn--holding");
  }

  function cancelCheatHold() {
    cheatHoldActive = false;
    cheatHoldStartMs = 0;
    if (btnCheatFill) btnCheatFill.style.width = "0%";
    btnCheat.classList.remove("gameplay-btn--holding-cheat");
  }

  function startCheatHold() {
    if (cheatHoldActive || cheating || isCheatDisabled()) return;
    cheatHoldActive = true;
    cheatHoldStartMs = performance.now();
    btnCheat.classList.add("gameplay-btn--holding-cheat");
  }

  function syncBottomQuizActions() {
    cancelCheatHold();
    const showBar = active && roundPhase === "quiz" && !lookingAround && !revealVisible;
    bottomActionsEl.classList.toggle("hidden", !showBar);
    syncMobilePageButton();

    const cheatBlocked = isCheatDisabled();
    btnCheat.classList.toggle("gameplay-btn--disabled", cheatBlocked);
    btnCheat.classList.toggle("gameplay-btn--cheat-active", cheating);
    btnCheat.setAttribute("aria-pressed", cheating ? "true" : "false");
    const compact = isCompactMobile();
    const label = cheatBlocked
      ? compact
        ? t("hud.cheatDisabledCompact")
        : t("hud.cheatDisabled")
      : cheating
      ? compact
        ? t("hud.cheatCloseCompact")
        : t("hud.cheatClose")
      : compact
      ? t("hud.cheatCompact")
      : t("hud.cheat");
    if (btnCheatLabel) btnCheatLabel.textContent = label;
    else btnCheat.textContent = label;

    // Кнопка «Байт» (фейковое списывание — доступна в тесте, когда не открыта реальная шпаргалка и не запрещено списывание/осмотр)
    const showBait = showBar && !cheating && !cheatBlocked && !isLookDisabled();
    btnBait.classList.toggle("hidden", !showBait);
    btnBait.classList.toggle("gameplay-btn--bait-active", baiting);
    btnBait.setAttribute("aria-pressed", baiting ? "true" : "false");
    btnBait.textContent = baiting ? (compact ? t("hud.baitStopCompact") : t("hud.baitStop")) : t("hud.bait");
  }

  function isPortraitPhone() {
    return window.innerWidth <= 720 && window.innerWidth / Math.max(1, window.innerHeight) < 0.92;
  }

  function setMobilePageSide(side, instant = false) {
    mobilePageSide = side === "right" ? "right" : "left";
    if (engine) engine.setMobilePageFocus(mobilePageSide, instant);
    syncMobilePageButton();
    syncQuizHotspots();
  }

  function syncMobilePageButton() {
    if (!btnMobilePage) return;
    const show =
      active &&
      isPortraitPhone() &&
      !lookingAround &&
      !endBoardFocused &&
      !revealVisible &&
      (roundPhase === "reading" || roundPhase === "quiz" || roundPhase === "quiz_results");
    btnMobilePage.classList.toggle("hidden", !show);
    if (show) {
      if (roundPhase === "quiz") {
        btnMobilePage.textContent = mobilePageSide === "left" ? t("hud.leaderboard") : t("hud.toQuestion");
      } else {
        btnMobilePage.textContent = mobilePageSide === "left" ? t("hud.page2") : t("hud.page1");
      }
    }
  }

  function syncEndActions() {
    const showEnd = active && roundPhase === "quiz_results";
    endActionsEl.classList.toggle("hidden", !showEnd);
    btnLookAround.classList.toggle("hidden", showEnd && endBoardFocused);
    if (showEnd) {
      if (btnToggleEndCamera) {
        btnToggleEndCamera.textContent = endBoardFocused ? t("hud.endBook") : t("hud.endBoard");
      }
      btnOpenMatchReview.textContent = t("hud.matchFacts", { n: playedRoundsHistory.length });
      btnOpenFullBook.textContent = t("hud.openFullBook", { n: currentBook?.facts?.length || 25 });
    }
  }

  function setCheating(flag, playSfx = true) {
    const next = Boolean(flag) && active && roundPhase === "quiz" && !lookingAround && !revealVisible && !isCheatDisabled();
    if (cheating === next) {
      syncBottomQuizActions();
      return;
    }
    if (next && baiting) {
      baiting = false;
      ensureEngine().setBaiting(false);
    }
    cheating = next;
    if (cheating) {
      localMatchStats.cheats += 1;
      onStatsChange?.(localMatchStats);
      botController?.setSelfState({ stats: localMatchStats });
      if (quizSession) quizSession.markCheated();
    }
    ensureEngine().setCheating(cheating);
    if (playSfx) {
      if (cheating) sound.playCheatOpen();
      else sound.playCheatClose();
    }
    syncBottomQuizActions();
    syncQuizHotspots();
    emitLook(true);
  }

  function setBaiting(flag) {
    const next =
      Boolean(flag) &&
      active &&
      roundPhase === "quiz" &&
      !lookingAround &&
      !cheating &&
      !revealVisible &&
      !isCheatDisabled() &&
      !isLookDisabled();
    if (baiting === next) {
      syncBottomQuizActions();
      return;
    }
    baiting = next;
    ensureEngine().setBaiting(baiting);
    sound.playUiClick();
    if (baiting) {
      showToast(t("hud.baitToast"), 2600);
    }
    syncBottomQuizActions();
    emitLook(true);
  }

  function syncLookButton() {
    cancelLookHold();
    const disabled = isLookDisabled();
    btnLookAround.classList.toggle("gameplay-btn--disabled", disabled && !lookingAround);
    const compact = isCompactMobile();
    const labelText = disabled
      ? compact
        ? t("hud.lookDisabledCompact")
        : t("hud.lookDisabled")
      : lookingAround
      ? compact
        ? t("hud.backToBookCompact")
        : t("hud.backToBook")
      : compact
      ? t("hud.lookCompact")
      : t("hud.look");
    if (btnLookLabel) btnLookLabel.textContent = labelText;
    else btnLookAround.textContent = labelText;

    btnLookAround.setAttribute("aria-pressed", lookingAround ? "true" : "false");
    canvas.classList.toggle("gameplay-canvas--look", lookingAround);
    if (!lookingAround) {
      dragging = false;
      canvas.classList.remove("gameplay-canvas--dragging", "gameplay-canvas--target");
    }
    syncLookHint();
    syncBottomQuizActions();
    syncFlashlightOverlay();
  }

  function setPauseMenuOpen(open) {
    pauseMenuOpen = Boolean(open) && active;
    pauseModalEl.classList.toggle("hidden", !pauseMenuOpen);
    if (pauseMenuOpen) {
      cancelLookHold();
      cancelCheatHold();
      dragging = false;
      canvas.classList.remove("gameplay-canvas--dragging", "gameplay-canvas--target");
      keysDown.clear();
    }
    syncFlashlightOverlay();
    syncQuizHotspots();
  }

  function setLookAround(flag) {
    const next = Boolean(flag) && !isLookDisabled();
    lookingAround = next;
    if (lookingAround) {
      closeFactZoom(true);
      if (cheating) {
        cheating = false;
        ensureEngine().setCheating(false);
      }
      if (baiting) {
        baiting = false;
        ensureEngine().setBaiting(false);
      }
    }
    ensureEngine().setLookAround(lookingAround);
    syncLookButton();
    syncQuizHotspots();
    emitLook(true);
  }

  function hideAnswersReveal() {
    revealVisible = false;
    revealEl.classList.add("hidden");
    syncFlashlightOverlay();
  }

  function showChalkAnswersReveal(question, qIndex, totalQ, stats) {
    revealVisible = true;
    renderChalkResultsChart(revealChartCanvas, {
      question,
      questionIndex: qIndex,
      totalQuestions: totalQ,
      stats,
    });
    revealEl.classList.remove("hidden");
    syncFlashlightOverlay();
  }

  function showCountdownStep(num) {
    countdownValue = num;
    sound.playCountdownTick(num);
    countdownEl.classList.remove("hidden");
    countdownNumEl.textContent = String(num);
    if (countdownSubEl) {
      const totalRounds = matchSchedule?.totalRounds || TOTAL_ROUNDS;
      countdownSubEl.textContent = activeModifier
        ? `${t("hud.round", { n: roundNumber, total: totalRounds })} · ✦ ${activeModifier.name}`
        : t("hud.countdownPrepare", { n: roundNumber, total: totalRounds });
    }
    countdownNumEl.classList.remove("gameplay-countdown-num--pop");
    void countdownNumEl.offsetWidth;
    countdownNumEl.classList.add("gameplay-countdown-num--pop");
  }

  function startRoundByIndex(idx, seq) {
    if (seq !== sessionSeq || !active || !matchSchedule) return;
    clearRoundTimers();

    const plan = matchSchedule.rounds[idx];
    if (!plan) {
      enterMatchFinishedPhase(true);
      return;
    }

    currentRoundIdx = idx;
    const resolved = resolveRoundFromPlan(currentBook, plan, matchSchedule?.settings || null);
    currentRound = resolved;
    roundNumber = resolved.roundNumber;
    activeModifier = resolved.modifier || null;
    quizSession = null;
    caughtThisQuestion.clear();
    falseAlarmCooldown.clear();

    // Сохраняем в историю сыгранных раундов для финального обзора
    if (!playedRoundsHistory.some((r) => r.roundNumber === resolved.roundNumber)) {
      playedRoundsHistory.push(resolved);
    }

    if (lookingAround) setLookAround(false);
    if (cheating) setCheating(false, false);
    if (baiting) setBaiting(false);
    closeFactZoom(true);
    endBoardFocused = false;
    if (engine) {
      engine.endBoardTarget = 0;
      engine.endBoardProgress = 0;
    }
    closeFactZoom(true);
    hideChalkTooltip();
    btnLookAround.classList.remove("hidden");
    hideAnswersReveal();
    if (factTapHintEl) factTapHintEl.classList.add("hidden");
    soundtrack.setMood("menu", { delaySec: 1.7 });

    roundPhase = "countdown";
    timerEl.classList.add("hidden");
    phaseBannerEl.classList.add("hidden");

    const eng = ensureEngine();
    setMobilePageSide("left", true);
    botController?.startRound({
      modifierId: activeModifier?.id || null,
      allowCheating: matchSchedule?.settings?.allowCheating !== false,
    });
    eng.updateNotebookPages({
      phase: "countdown",
      bookTitle: resolved.bookTitle,
    });
    // Шпаргалка под партой всегда с чистым, полным текстом факта (без кофе и с гласными!)
    eng.updateCheatNote({
      factNumber: resolved.factNumber,
      factTitle: resolved.factTitle,
      factText: resolved.factText,
    });

    syncChalkboard();
    syncRoundAndModifierHud();
    syncBonusBadge();
    syncLookButton();
    syncBottomQuizActions();
    syncEndActions();
    syncFlashlightOverlay();
    syncQuizHotspots();

    const runCountdownStep = (step) => {
      if (seq !== sessionSeq || !active) return;
      if (step <= 0) {
        beginReadingPhase(resolved);
        return;
      }
      showCountdownStep(step);
      countdownTimerId = setTimeout(() => runCountdownStep(step - 1), 1000);
    };
    runCountdownStep(idx === 0 ? matchSchedule.countdownSec || 3 : 3);
  }

  function beginReadingPhase(round) {
    if (!active) return;
    roundPhase = "reading";
    currentRound = round;
    sound.playCountdownGo();
    countdownEl.classList.add("hidden");
    phaseBannerEl.classList.add("hidden");
    endBoardFocused = false;
    if (engine) {
      engine.endBoardTarget = 0;
      engine.endBoardProgress = 0;
    }
    closeFactZoom(true);
    hideChalkTooltip();
    btnLookAround.classList.remove("hidden");
    hideAnswersReveal();
    if (factTapHintEl) factTapHintEl.classList.add("hidden");
    soundtrack.setMood("menu", { delaySec: 1.7 });
    syncBonusBadge();

    const eng = ensureEngine();
    setMobilePageSide("left", true);
    botController?.startRound({
      modifierId: activeModifier?.id || null,
      allowCheating: matchSchedule?.settings?.allowCheating !== false,
    });
    eng.updateNotebookPages({
      phase: "reading",
      bookTitle: round.bookTitle,
      factNumber: round.factNumber,
      factTitle: round.factTitle,
      factText: round.factText,
      wordCount: round.wordCount,
      readingSpeedWpm: round.readingSpeedWpm,
      modifierId: round.modifierId,
      coffeeSeed: round.coffeeSeed,
    });

    readingTotalSec = Math.max(3, round.readingDurationSec || 18);
    readingEndsAtMs = performance.now() + readingTotalSec * 1000;
    lastDisplayedSec = -1;
    soundtrack.setMood("reading");

    timerEl.classList.remove("hidden", "gameplay-timer--urgent");
    if (timerLabelEl) timerLabelEl.textContent = t("hud.reading");
    timerValueEl.textContent = formatTimer(readingTotalSec);
    timerBarEl.style.width = "100%";

    syncChalkboard();
    syncRoundAndModifierHud();
    syncLookHint();
    syncBottomQuizActions();
    syncFlashlightOverlay();
    syncQuizHotspots();
    syncFactTapHint();
  }

  function beginQuizPhase() {
    if (!active || roundPhase === "quiz") return;
    closeFactZoom(true);
    const questions = currentRound?.questions || [];
    quizSession = createQuizSession(questions, {
      roundNumber,
      modifierId: activeModifier?.id || null,
      doubleAnswerTime: Boolean(matchSchedule?.settings?.doubleAnswerTime),
      initialVisibleScore: cumulativeVisibleScore,
    });
    caughtThisQuestion.clear();
    falseAlarmCooldown.clear();

    if (quizSession.isFinished()) {
      finishCurrentRound(sessionSeq);
      return;
    }

    roundPhase = "quiz";
    countdownEl.classList.add("hidden");
    phaseBannerEl.classList.add("hidden");
    endBoardFocused = false;
    if (engine) {
      engine.endBoardTarget = 0;
      engine.endBoardProgress = 0;
    }
    closeFactZoom(true);
    hideChalkTooltip();
    btnLookAround.classList.remove("hidden");
    hideAnswersReveal();
    if (factTapHintEl) factTapHintEl.classList.add("hidden");
    lastDisplayedSec = -1;

    const qSec = quizSession.getQuestionDurationSec();
    setMobilePageSide("left", true);
    soundtrack.setMood("quiz");
    if (quizSession.getQuestion()?.isTrap) {
      maybeSpeakClassicCue("react_07");
    }
    botController?.startQuestion({
      question: quizSession.getQuestion(),
      answerKey: quizSession.getAnswerKey(),
      durationSec: qSec,
      modifierId: activeModifier?.id || null,
      allowCheating: matchSchedule?.settings?.allowCheating !== false,
    });
    timerEl.classList.remove("hidden", "gameplay-timer--urgent");
    if (timerLabelEl) timerLabelEl.textContent = t("hud.question", { n: 1, total: quizSession.getTotal() });
    timerValueEl.textContent = formatTimer(qSec);
    timerBarEl.style.width = "100%";

    syncChalkboard();
    syncBonusBadge();
    syncLookHint();
    syncBottomQuizActions();
    syncFlashlightOverlay();
    sound.playPageFlip();
    ensureEngine().triggerPageFlip(buildQuizSpreadOpts(), () => {
      syncQuizHotspots();
    });
    syncQuizHotspots();
  }

  /**
   * Попытка «Спалить» одноклассника кликом по нему во время осмотра класса:
   *  - Реально списывает -> ×2 (или ×4 с модификатором) очки за ответ!
   *  - БАЙТИТ -> ложная тревога (-20 / -40) + соперник-байтер получает +50 очков!
   *  - Не списывает -> ложная тревога (-20 / -40)!
   */
  function handleClassmateClick(clientX, clientY) {
    if (!active || roundPhase !== "quiz" || !quizSession || quizSession.isRevealed()) return;
    if (!lookingAround || revealVisible || pauseMenuOpen || !engine) return;

    const hit = engine.pickClassmateAtScreenPoint(clientX, clientY);
    if (!hit) return;

    if (hit.isCheating) {
      if (caughtThisQuestion.has(hit.id)) {
        showToast(`Вы уже спалили ${hit.name} в этом вопросе`, 1800);
        return;
      }
      caughtThisQuestion.add(hit.id);
      localMatchStats.snitches += 1;
      onStatsChange?.(localMatchStats);
      botController?.setSelfState({ stats: localMatchStats });
      const { granted, mult } = quizSession.grantSnitchBonus();
      if (botController) botController.handlePlayerCaughtBot(hit.id);
      else onReportCaught?.(hit.id);
      sound.playCatchSuccess();
      maybeSpeakClassicCue("react_01");
      syncBonusBadge();
      if (granted) {
        showToast(`Спалили ${hit.name} на списывании! ×${mult} очки за ответ!`, 3200);
      } else {
        showToast(`Спалили ${hit.name}! Бонус ×${mult} уже активен`, 2400);
      }
      return;
    }

    // Анти-даблклик на 1.2 сек
    const now = performance.now();
    const lastTsForTarget = falseAlarmCooldown.get(hit.id) || 0;
    if (now - lastTsForTarget < 1200) return;
    falseAlarmCooldown.set(hit.id, now);

    const { penalty, visibleScore } = quizSession.applyFalseAlarmPenalty();
    localMatchStats.falseAlarms += 1;
    onStatsChange?.(localMatchStats);
    botController?.setSelfState({ stats: localMatchStats, score: visibleScore });
    cumulativeVisibleScore = visibleScore;
    if (activeModifier?.id !== "mystery_bag") {
      onScoreChange?.(visibleScore);
    }
    sound.playFalseAlarm();
    refreshQuizNotebook();

    if (hit.isBaiting) {
      // Соперник развёл нас на байт — начисляем ему бонус!
      if (botController) botController.handlePlayerBaitedByBot(hit.id);
      else onReportBait?.(hit.id);
      showToast(`Попались на байт ${hit.name}! −${penalty} очков`, 3000);
    } else {
      showToast(`Ложная тревога (${hit.name} не списывал)! −${penalty} очков`, 2800);
    }
  }

  function finishCurrentRound(seq) {
    if (seq !== sessionSeq || !active) return;
    const streakBonus = quizSession ? quizSession.evaluateEndOfRoundStreak() : 0;
    if (quizSession) {
      cumulativeVisibleScore = quizSession.getVisibleScore();
      cumulativeHiddenScore += quizSession.getHiddenScoreDelta();
      totalCorrectAnswers += quizSession.getRoundCorrectCount();
      totalQuestionsAsked += quizSession.getTotal();
    }

    if (activeModifier?.id !== "mystery_bag") {
      onScoreChange?.(cumulativeVisibleScore);
    }
    botController?.setSelfState({ score: cumulativeVisibleScore });
    botController?.finishRound(quizSession ? quizSession.getTotal() : 3);
    if (streakBonus > 0) {
      sound.playCatchSuccess();
      showToast(`Модификатор «Серия»: все ответы верны без списывания! +${streakBonus} очков!`, 3200);
    }

    const totalRounds = matchSchedule?.totalRounds || TOTAL_ROUNDS;
    if (currentRoundIdx + 1 >= totalRounds) {
      enterMatchFinishedPhase(true);
      return;
    }

    // Короткая пауза между раундами (2.4 сек) на странице «Раунд N завершён» -> следующий раунд!
    roundPhase = "round_complete";
    timerEl.classList.add("hidden");
    if (cheating) setCheating(false, false);
    if (baiting) setBaiting(false);
    syncChalkboard();
    syncBonusBadge();
    syncBottomQuizActions();
    syncFlashlightOverlay();
    syncQuizHotspots();

    sound.playPageFlip();
    ensureEngine().triggerPageFlip(
      buildQuizSpreadOpts({
        phase: "round_complete",
        streakBonusAwarded: streakBonus,
      })
    );

    if (quizAdvanceTimerId) clearTimeout(quizAdvanceTimerId);
    quizAdvanceTimerId = setTimeout(async () => {
      await voiceover.waitUntilFinished(220);
      if (seq !== sessionSeq || !active) return;
      startRoundByIndex(currentRoundIdx + 1, seq);
    }, 2400);
  }

  function triggerRevealStage(forceTimeout = false) {
    if (!active || roundPhase !== "quiz" || !quizSession || quizSession.isRevealed()) return;

    const qIdx = quizSession.getIndex();
    const answerKey = quizSession.getAnswerKey();
    const question = quizSession.getQuestion();
    const totalQ = quizSession.getTotal();

    if (forceTimeout && !quizSession.hasLocalAnswered()) {
      onSubmitAnswer?.(answerKey, -1, 0);
    }

    const res = quizSession.revealResults();
    if (res) {
      cumulativeVisibleScore = res.visibleScore;
      botController?.setSelfState({ score: res.visibleScore });
      if (activeModifier?.id !== "mystery_bag") {
        onScoreChange?.(res.visibleScore);
      }
    }
    botController?.finishQuestionReveal();

    if (cheating) {
      cheating = false;
      ensureEngine().setCheating(false);
      emitLook(true);
    }
    if (baiting) {
      baiting = false;
      ensureEngine().setBaiting(false);
      emitLook(true);
    }

    sound.playRevealChart();
    if (res?.isCorrect) {
      sound.playCorrectAnswer();
      if (Math.random() < 0.48) maybeSpeakClassicCue("truth_02");
    } else {
      sound.playWrongAnswer();
      if (Math.random() < 0.35) maybeSpeakClassicCue("truth_05");
    }

    const stats = getCurrentAnswerStats();
    refreshQuizNotebook();
    showChalkAnswersReveal(question, qIdx, totalQ, stats);
    syncBonusBadge();
    syncBottomQuizActions();
    syncQuizHotspots();

    const seq = sessionSeq;
    if (quizAdvanceTimerId) clearTimeout(quizAdvanceTimerId);
    quizAdvanceTimerId = setTimeout(async () => {
      await voiceover.waitUntilFinished(220);
      if (seq !== sessionSeq || !active || !quizSession) return;
      endBoardFocused = false;
    if (engine) {
      engine.endBoardTarget = 0;
      engine.endBoardProgress = 0;
    }
    closeFactZoom(true);
    hideChalkTooltip();
    btnLookAround.classList.remove("hidden");
    hideAnswersReveal();
    if (factTapHintEl) factTapHintEl.classList.add("hidden");
      caughtThisQuestion.clear();
      falseAlarmCooldown.clear();

      const next = quizSession.advance(performance.now());
      if (next.done) {
        finishCurrentRound(seq);
        return;
      }

      lastDisplayedSec = -1;
      const qSec = quizSession.getQuestionDurationSec();
      setMobilePageSide("left");
      if (quizSession.getQuestion()?.isTrap) {
        maybeSpeakClassicCue("react_07");
      }
      botController?.startQuestion({
        question: quizSession.getQuestion(),
        answerKey: quizSession.getAnswerKey(),
        durationSec: qSec,
        modifierId: activeModifier?.id || null,
        allowCheating: matchSchedule?.settings?.allowCheating !== false,
      });
      if (timerLabelEl) {
        timerLabelEl.textContent = t("hud.question", { n: quizSession.getIndex() + 1, total: quizSession.getTotal() });
      }
      timerEl.classList.remove("hidden", "gameplay-timer--urgent");
      timerValueEl.textContent = formatTimer(qSec);
      timerBarEl.style.width = "100%";
      syncChalkboard();
      syncBonusBadge();
      syncBottomQuizActions();
      syncFlashlightOverlay();
      sound.playPageFlip();
      ensureEngine().triggerPageFlip(buildQuizSpreadOpts(), () => {
        syncQuizHotspots();
      });
      syncQuizHotspots();
    }, REVEAL_DURATION_MS);
  }

  function checkAllAnsweredAndReveal() {
    if (!active || roundPhase !== "quiz" || !quizSession || quizSession.isRevealed()) return;
    const stats = getCurrentAnswerStats();
    if (stats.allAnswered) {
      triggerRevealStage(false);
    } else if (quizSession.hasLocalAnswered()) {
      refreshQuizNotebook();
    }
  }

  function enterMatchFinishedPhase(withFlip = true) {
    if (!active) return;
    roundPhase = "quiz_results";
    endBoardFocused = false;
    if (engine) {
      engine.endBoardTarget = 0;
      engine.endBoardProgress = 0;
    }
    closeFactZoom(true);
    hideChalkTooltip();
    btnLookAround.classList.remove("hidden");
    hideAnswersReveal();
    if (factTapHintEl) factTapHintEl.classList.add("hidden");
    soundtrack.setMood("menu", { delaySec: 1.7 });
    if (cheating) {
      cheating = false;
      ensureEngine().setCheating(false);
    }
    if (baiting) {
      baiting = false;
      ensureEngine().setBaiting(false);
    }
    if (lookingAround) {
      lookingAround = false;
      ensureEngine().setLookAround(false);
    }

    // Раскрываем скрытые очки «Кота в мешке» в самом конце игры!
    const revealedMysteryBonus = cumulativeHiddenScore;
    if (revealedMysteryBonus !== 0) {
      cumulativeVisibleScore += revealedMysteryBonus;
      cumulativeHiddenScore = 0;
      onScoreChange?.(cumulativeVisibleScore);
      showToast(`Раскрыт «Кот в мешке»: ${revealedMysteryBonus > 0 ? "+" : ""}${revealedMysteryBonus} очков!`, 3600);
    }
    botController?.setSelfState({ score: cumulativeVisibleScore });
    botController?.revealMysteryScoresAtEnd();
    quizSession = null;

    const eng = ensureEngine();
    endBoardFocused = true;
    eng.updateChalkboardEndStats(buildEndMatchBoardStats());
    eng.setEndBoardFocus(true);

    timerEl.classList.add("hidden");
    phaseBannerEl.classList.add("hidden");
    syncRoundAndModifierHud();
    syncBonusBadge();
    syncLookButton();
    syncBottomQuizActions();
    syncEndActions();
    syncFlashlightOverlay();
    syncQuizHotspots();

    sound.playRoundEnd();
    maybeSpeakClassicCue(Math.random() < 0.5 ? "finale_01" : "finale_02", true);
    const opts = buildQuizSpreadOpts({
      phase: "quiz_results",
      selfScore: cumulativeVisibleScore,
      correctCount: totalCorrectAnswers,
      totalQuestions: totalQuestionsAsked,
      revealedMysteryBonus,
      hideScores: false,
    });
    if (withFlip) {
      sound.playPageFlip();
      eng.triggerPageFlip(opts);
    } else {
      eng.updateNotebookPages(opts);
    }
  }

  function handleQuizAnswer(optIdx) {
    if (!active || roundPhase !== "quiz" || !quizSession) return;
    if (quizSession.hasLocalAnswered() || quizSession.isRevealed()) return;
    if (cheating || lookingAround || pauseMenuOpen || engine?.flipActive) return;

    const locked = quizSession.lockAnswer(optIdx, {
      nowMs: performance.now(),
      playersList: latestPlayersList,
      selfId: currentSelfId || "local_self",
    });
    if (!locked) return;

    sound.playOptionSelect();
    localAnswersMap[locked.answerKey] = locked.optionIndex;
    botController?.setSelfState({
      answerKey: locked.answerKey,
      optionIndex: locked.optionIndex,
      earnedPoints: locked.earnedPoints,
    });
    onSubmitAnswer?.(locked.answerKey, locked.optionIndex, locked.earnedPoints);
    refreshQuizNotebook();
    syncQuizHotspots();
    checkAllAnsweredAndReveal();
  }

  function updatePhaseTimer() {
    if (roundPhase === "reading") {
      const remMs = Math.max(0, readingEndsAtMs - performance.now());
      const remSec = remMs / 1000;
      const ceilSec = Math.ceil(remSec);
      if (ceilSec !== lastDisplayedSec) {
        lastDisplayedSec = ceilSec;
        timerValueEl.textContent = formatTimer(ceilSec);
        timerEl.classList.toggle("gameplay-timer--urgent", ceilSec <= 5);
        if (factZoomOpen && factZoomTimerValEl) {
          factZoomTimerValEl.textContent = formatTimer(ceilSec);
          factZoomTimerEl?.classList.toggle("fact-zoom-timer--urgent", ceilSec <= 5);
        }
      }
      const pct = Math.max(0, Math.min(100, (remSec / readingTotalSec) * 100));
      timerBarEl.style.width = `${pct.toFixed(1)}%`;
      if (factZoomOpen && factZoomTimerBarEl) {
        factZoomTimerBarEl.style.width = `${pct.toFixed(1)}%`;
      }

      if (remMs <= 0) {
        beginQuizPhase();
      }
      return;
    }

    if (roundPhase === "quiz" && quizSession && !quizSession.isRevealed()) {
      const qTotal = quizSession.getQuestionDurationSec();
      const remSec = quizSession.getRemainingSec(performance.now());
      const ceilSec = Math.ceil(remSec);
      if (ceilSec !== lastDisplayedSec) {
        lastDisplayedSec = ceilSec;
        timerValueEl.textContent = formatTimer(ceilSec);
        if (ceilSec === 5 && !quizSession.hasLocalAnswered() && hurryVoSpokenRound !== roundNumber) {
          hurryVoSpokenRound = roundNumber;
          maybeSpeakClassicCue("hurry_02");
        }
        timerEl.classList.toggle("gameplay-timer--urgent", ceilSec <= 4);
      }
      const pct = Math.max(0, Math.min(100, (remSec / qTotal) * 100));
      timerBarEl.style.width = `${pct.toFixed(1)}%`;

      if (remSec <= 0) {
        triggerRevealStage(true);
      }
    }
  }

  function syncQuizHotspots() {
    const interactive =
      active &&
      engine &&
      roundPhase === "quiz" &&
      quizSession &&
      !quizSession.hasLocalAnswered() &&
      !quizSession.isRevealed() &&
      !revealVisible &&
      !lookingAround &&
      !cheating &&
      !pauseMenuOpen &&
      !bookReader.isOpen() &&
      !engine.flipActive &&
      (!isPortraitPhone() || mobilePageSide === "left") &&
      engine.lookAroundProgress < 0.05 &&
      engine.cheatProgress < 0.08;

    for (let i = 0; i < 4; i++) {
      const btn = quizOptButtons[i];
      if (!btn) continue;
      if (!interactive) {
        btn.classList.add("quiz-hotspot--hidden");
        continue;
      }
      const uv = QUIZ_OPTION_UV[i];
      const rect = engine.getNotebookRegionRect("left", uv.u0, uv.v0, uv.u1, uv.v1);
      if (!rect.visible || rect.width < 12 || rect.height < 12) {
        btn.classList.add("quiz-hotspot--hidden");
        continue;
      }
      btn.classList.remove("quiz-hotspot--hidden");
      btn.style.left = `${rect.left.toFixed(1)}px`;
      btn.style.top = `${rect.top.toFixed(1)}px`;
      btn.style.width = `${rect.width.toFixed(1)}px`;
      btn.style.height = `${rect.height.toFixed(1)}px`;
    }
  }

  function syncNameTags() {
    if (!engine) return;
    const showTags = engine.lookAroundProgress > 0.52;
    const anchors = engine.getPlayerLabelAnchors();
    const activeIds = new Set();

    for (const a of anchors) {
      activeIds.add(a.id);
      let el = tagMap.get(a.id);
      if (!el) {
        el = document.createElement("div");
        el.className = "gameplay-name-tag";
        const dot = document.createElement("span");
        dot.className = "gameplay-name-dot";
        const text = document.createElement("span");
        text.className = "gameplay-name-text";
        el.appendChild(dot);
        el.appendChild(text);
        nameTagsHost.appendChild(el);
        tagMap.set(a.id, el);
      }
      el.querySelector(".gameplay-name-dot").style.backgroundColor = a.color;
      el.querySelector(".gameplay-name-text").textContent = a.name;

      if (showTags && a.visible) {
        el.style.opacity = String(Math.min(1, (engine.lookAroundProgress - 0.52) / 0.35));
        el.style.transform = `translate(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px) translate(-50%, -100%)`;
      } else {
        el.style.opacity = "0";
      }
    }

    for (const [id, el] of tagMap.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        tagMap.delete(id);
      }
    }
  }

  function loop(ts) {
    if (!active) return;
    const dt = lastTs ? (ts - lastTs) / 1000 : 0.016;
    lastTs = ts;

    if (lookingAround && !pauseMenuOpen && !bookReader.isOpen() && engine) {
      const turnSpeed = 1.8 * Math.min(dt, 0.05);
      let moved = false;
      if (keysDown.has("ArrowLeft") || keysDown.has("KeyA")) {
        engine.addLookDelta(-turnSpeed, 0);
        moved = true;
      }
      if (keysDown.has("ArrowRight") || keysDown.has("KeyD")) {
        engine.addLookDelta(turnSpeed, 0);
        moved = true;
      }
      if (keysDown.has("ArrowUp") || keysDown.has("KeyW")) {
        engine.addLookDelta(0, turnSpeed * 0.65);
        moved = true;
      }
      if (keysDown.has("ArrowDown") || keysDown.has("KeyS")) {
        engine.addLookDelta(0, -turnSpeed * 0.65);
        moved = true;
      }
      if (moved) emitLook(false);
    }

    if (lookHoldActive && !lookingAround && !pauseMenuOpen && !isLookDisabled()) {
      const elapsed = performance.now() - lookHoldStartMs;
      const progress = Math.min(1, Math.max(0, elapsed / LOOK_HOLD_MS));
      if (btnLookFill) btnLookFill.style.width = `${(progress * 100).toFixed(1)}%`;
      if (progress >= 1) {
        cancelLookHold();
        setLookAround(true);
      }
    }

    if (cheatHoldActive && !cheating && !lookingAround && !pauseMenuOpen && !revealVisible && !isCheatDisabled()) {
      const elapsed = performance.now() - cheatHoldStartMs;
      const progress = Math.min(1, Math.max(0, elapsed / CHEAT_HOLD_MS));
      if (btnCheatFill) btnCheatFill.style.width = `${(progress * 100).toFixed(1)}%`;
      if (progress >= 1) {
        cancelCheatHold();
        setCheating(true);
      }
    }

    updatePhaseTimer();
    if (botController && !pauseMenuOpen) {
      botController.update(dt);
    }
    engine.update(dt);
    engine.render();
    syncNameTags();
    syncQuizHotspots();
    rafId = requestAnimationFrame(loop);
  }

  function updatePlayers(playersList = [], selfId = null) {
    latestPlayersList = Array.isArray(playersList) ? playersList : [];
    if (selfId) currentSelfId = selfId;
    ensureEngine().setRoomPlayers(latestPlayersList, currentSelfId);

    const remoteSelf = latestPlayersList.find((p) => p && p.id === currentSelfId);
    // 1. Нас спалили на настоящем списывании
    const caughtNotice = remoteSelf?.caughtNotice;
    if (active && caughtNotice && typeof caughtNotice.at === "number" && caughtNotice.at > lastCaughtNoticeAt) {
      lastCaughtNoticeAt = caughtNotice.at;
      if (cheating) {
        localMatchStats.caught += 1;
        onStatsChange?.(localMatchStats);
        setCheating(false, false);
        sound.playFalseAlarm();
        showToast(`Вас спалил ${caughtNotice.byName || "одноклассник"} на списывании!`, 3000);
      }
    }

    // 2. Соперник клюнул на наш БАЙТ -> начисляем нам +50 бонусных очков!
    const baitNotice = remoteSelf?.baitNotice;
    if (active && baitNotice && typeof baitNotice.at === "number" && baitNotice.at > lastBaitNoticeAt) {
      lastBaitNoticeAt = baitNotice.at;
      if (roundPhase === "quiz" && quizSession) {
        localMatchStats.baits += 1;
        onStatsChange?.(localMatchStats);
        const { reward, visibleScore } = quizSession.applyBaitReward();
        cumulativeVisibleScore = visibleScore;
        if (activeModifier?.id !== "mystery_bag") {
          onScoreChange?.(visibleScore);
        }
        if (baiting) setBaiting(false);
        sound.playCatchSuccess();
        refreshQuizNotebook();
        showToast(`${baitNotice.byName || "Соперник"} клюнул на ваш байт! +${reward} очков!`, 3400);
      }
    }

    if (active && roundPhase === "quiz") {
      refreshQuizNotebook();
      checkAllAnsweredAndReveal();
    } else if (active && roundPhase === "round_complete") {
      refreshQuizNotebook();
    } else if (active && roundPhase === "quiz_results") {
      refreshQuizNotebook();
      ensureEngine().updateChalkboardEndStats(buildEndMatchBoardStats());
    }
  }

  function start({
    players = [],
    selfId = null,
    bookId = "chemistry",
    gameConfig = null,
    botsConfig = null,
  } = {}) {
    const seq = ++sessionSeq;
    clearRoundTimers();
    bookReader.close();
    botController = null;
    mobilePageSide = "left";

    const eng = ensureEngine();
    lookingAround = false;
    cheating = false;
    baiting = false;
    pauseMenuOpen = false;
    quizSession = null;
    playedRoundsHistory = [];
    currentRoundIdx = 0;
    cumulativeVisibleScore = 0;
    cumulativeHiddenScore = 0;
    totalCorrectAnswers = 0;
    totalQuestionsAsked = 0;
    endBoardFocused = false;
    localMatchStats = { cheats: 0, snitches: 0, falseAlarms: 0, caught: 0, baits: 0 };
    localAnswersMap = {};
    hideChalkTooltip();
    caughtThisQuestion.clear();
    falseAlarmCooldown.clear();
    lastCaughtNoticeAt = Date.now();
    lastBaitNoticeAt = Date.now();
    endBoardFocused = false;
    if (engine) {
      engine.endBoardTarget = 0;
      engine.endBoardProgress = 0;
    }
    closeFactZoom(true);
    hideChalkTooltip();
    btnLookAround.classList.remove("hidden");
    hideAnswersReveal();
    if (factTapHintEl) factTapHintEl.classList.add("hidden");
    soundtrack.setMood("menu", { delaySec: 1.7 });
    pauseModalEl.classList.add("hidden");

    lastLookSentAt = 0;
    lastSentYaw = null;
    lastSentPitch = null;
    lastSentLooking = null;
    lastSentCheating = null;
    lastSentBaiting = null;

    eng.lookAroundTarget = 0;
    eng.lookAroundProgress = 0;
    eng.endBoardTarget = 0;
    eng.endBoardProgress = 0;
    eng.cheatTarget = 0;
    eng.cheatProgress = 0;
    eng.baitTarget = 0;
    eng.baitProgress = 0;
    eng.flipActive = false;
    eng.setMobilePageFocus("left");

    // If playing "Игра с ботами", spin up the Bot AI controller!
    if (botsConfig && (!Array.isArray(players) || players.length === 0)) {
      const bCount = Math.max(0, Math.min(15, Number(botsConfig.count ?? 3)));
      const bDiff = botsConfig.difficulty || "medium";
      if (bCount > 0) {
        botController = createBotMatchController({
          botCount: bCount,
          difficulty: bDiff,
          selfPlayer: { id: selfId || "local_self" },
          onSyncPlayers: (list, sId) => {
            updatePlayers(list, sId);
          },
          onBotCaughtPlayer: (bot) => {
            if (!active || !cheating) return;
            localMatchStats.caught += 1;
            botController?.setSelfState({ stats: localMatchStats });
            setCheating(false, false);
            sound.playFalseAlarm();
            showToast(
              getUiLang() === "en"
                ? `${bot.name} caught you cheating!`
                : `Вас спалил ${bot.name} на списывании!`,
              3000
            );
          },
          onBotFellForPlayerBait: (bot) => {
            if (!active || roundPhase !== "quiz" || !quizSession) return;
            localMatchStats.baits += 1;
            const { reward, visibleScore } = quizSession.applyBaitReward();
            cumulativeVisibleScore = visibleScore;
            botController?.setSelfState({ stats: localMatchStats, score: visibleScore });
            if (baiting) setBaiting(false);
            sound.playCatchSuccess();
            refreshQuizNotebook();
            showToast(
              getUiLang() === "en"
                ? `${bot.name} fell for your bait! +${reward} pts!`
                : `${bot.name} клюнул на ваш байт! +${reward} очков!`,
              3400
            );
          },
        });
        updatePlayers(botController.getPlayersList(), selfId || "local_self");
      } else {
        updatePlayers(players, selfId);
      }
    } else {
      updatePlayers(players, selfId);
    }
    const defYaw = eng.getDefaultLookYaw();
    eng.lookYaw = defYaw;
    eng.targetYaw = defYaw;
    eng.lookPitch = -0.05;
    eng.targetPitch = -0.05;

    const effectiveBookId = gameConfig?.bookId || bookId || "chemistry";
    currentBook = getCachedOrDefaultBook(effectiveBookId);
    const rawSchedule =
      gameConfig && Array.isArray(gameConfig.rounds) && gameConfig.rounds.length > 0
        ? gameConfig
        : buildMatchSchedule(currentBook, TOTAL_ROUNDS);
    matchSchedule = {
      ...rawSchedule,
      rounds: deduplicateRoundModifiers(rawSchedule.rounds),
    };

    onResetQuiz?.();

    // Подгружаем свежую книгу из Firebase в фоне (если ещё не в кэше)
    fetchBookContent(effectiveBookId)
      .then((freshBook) => {
        if (seq !== sessionSeq || !active) return;
        currentBook = freshBook;
      })
      .catch(() => {});

    screenEl.classList.remove("hidden");
    eng.render();
    requestAnimationFrame(() => {
      screenEl.classList.add("gameplay-screen--active");
    });

    if (!active) {
      active = true;
      lastTs = 0;
      rafId = requestAnimationFrame(loop);
    }
    emitLook(true);

    startRoundByIndex(0, seq);
  }

  function stop() {
    sessionSeq++;
    clearRoundTimers();
    bookReader.close();
    active = false;
    botController = null;
    roundPhase = "idle";
    cheating = false;
    baiting = false;
    quizSession = null;
    endBoardFocused = false;
    if (engine) {
      engine.endBoardTarget = 0;
      engine.endBoardProgress = 0;
    }
    closeFactZoom(true);
    hideChalkTooltip();
    btnLookAround.classList.remove("hidden");
    hideAnswersReveal();
    if (factTapHintEl) factTapHintEl.classList.add("hidden");
    voiceover.stop();
    soundtrack.setMood("menu");
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    dragging = false;
    pauseMenuOpen = false;
    pauseModalEl.classList.add("hidden");
    cancelLookHold();
    cancelCheatHold();
    keysDown.clear();
    countdownEl.classList.add("hidden");
    timerEl.classList.add("hidden");
    bottomActionsEl.classList.add("hidden");
    endActionsEl.classList.add("hidden");
    if (roundPillEl) roundPillEl.classList.add("hidden");
    if (modifierPillEl) modifierPillEl.classList.add("hidden");
    if (bonusBadgeEl) bonusBadgeEl.classList.add("hidden");
    if (btnMobilePage) btnMobilePage.classList.add("hidden");
    if (flashlightEl) flashlightEl.classList.add("hidden");
    phaseBannerEl.classList.add("hidden");
    syncQuizHotspots();
    screenEl.classList.remove("gameplay-screen--active");
    setTimeout(() => {
      if (!active) screenEl.classList.add("hidden");
    }, 430);
  }

  // ---- Input bindings ----
  // Движение фонарика за курсором / пальцем при модификаторе «Выключили свет»
  const moveFlashlight = (clientX, clientY) => {
    if (!flashlightEl || flashlightEl.classList.contains("hidden")) return;
    flashlightEl.style.setProperty("--fl-x", `${clientX}px`);
    flashlightEl.style.setProperty("--fl-y", `${clientY}px`);
  };
  screenEl.addEventListener("pointermove", (e) => moveFlashlight(e.clientX, e.clientY));
  screenEl.addEventListener("pointerdown", (e) => moveFlashlight(e.clientX, e.clientY));

  btnLookAround.addEventListener("pointerdown", (e) => {
    if (!active || pauseMenuOpen || bookReader.isOpen()) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (isLookDisabled()) {
      showToast("В этом раунде кнопка «Осмотреться» отключена!", 2200);
      return;
    }
    if (lookingAround) {
      sound.playUiClick();
      setLookAround(false);
      return;
    }
    startLookHold("pointer");
    try {
      btnLookAround.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  });
  btnLookAround.addEventListener("pointerup", () => {
    if (lookHoldActive && lookHoldSource === "pointer") cancelLookHold();
  });
  btnLookAround.addEventListener("pointercancel", () => {
    if (lookHoldActive && lookHoldSource === "pointer") cancelLookHold();
  });
  btnLookAround.addEventListener("lostpointercapture", () => {
    if (lookHoldActive && lookHoldSource === "pointer") cancelLookHold();
  });

  // «Списать» — удержание 0.5 сек
  btnCheat.addEventListener("pointerdown", (e) => {
    if (!active || pauseMenuOpen || bookReader.isOpen() || roundPhase !== "quiz" || lookingAround || revealVisible) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (isCheatDisabled()) {
      showToast("В этом раунде списывать запрещено!", 2200);
      return;
    }
    if (cheating) {
      setCheating(false);
      return;
    }
    startCheatHold();
    try {
      btnCheat.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  });
  btnCheat.addEventListener("pointerup", () => {
    if (cheatHoldActive) cancelCheatHold();
  });
  btnCheat.addEventListener("pointercancel", () => {
    if (cheatHoldActive) cancelCheatHold();
  });
  btnCheat.addEventListener("lostpointercapture", () => {
    if (cheatHoldActive) cancelCheatHold();
  });

  // «🎭 Байт» — фейковое списывание
  btnBait.addEventListener("click", () => {
    if (!active || pauseMenuOpen || bookReader.isOpen() || roundPhase !== "quiz" || lookingAround || revealVisible) return;
    setBaiting(!baiting);
  });

  btnMobilePage?.addEventListener("click", () => {
    if (!active) return;
    sound.playUiClick();
    setMobilePageSide(mobilePageSide === "left" ? "right" : "left");
  });

  // Кнопки после всех раундов
  btnToggleEndCamera?.addEventListener("click", () => {
    if (!active || roundPhase !== "quiz_results" || !engine) return;
    sound.playUiClick();
    endBoardFocused = !endBoardFocused;
    engine.setEndBoardFocus(endBoardFocused);
    if (!endBoardFocused) hideChalkTooltip();
    syncEndActions();
  });
  btnOpenMatchReview.addEventListener("click", () => {
    if (!active) return;
    bookReader.open({
      title: currentBook?.title || "Интересные факты: Химия",
      matchRounds: playedRoundsHistory,
      allFacts: currentBook?.facts || [],
      initialMode: "match",
    });
  });
  btnOpenFullBook.addEventListener("click", () => {
    if (!active) return;
    bookReader.open({
      title: currentBook?.title || "Интересные факты: Химия",
      matchRounds: playedRoundsHistory,
      allFacts: currentBook?.facts || [],
      initialMode: "full",
    });
  });
  btnEndExit.addEventListener("click", () => {
    if (!active) return;
    sound.playUiClick();
    stop();
    onExit?.();
  });

  // Хитбоксы вариантов A / B / C / D на левой странице 3D-тетради
  for (let i = 0; i < 4; i++) {
    const btn = quizOptButtons[i];
    if (!btn) continue;
    btn.addEventListener("pointerenter", () => {
      if (!active || roundPhase !== "quiz" || !quizSession) return;
      if (quizSession.setHoveredOption(i)) {
        refreshQuizNotebook();
      }
    });
    btn.addEventListener("pointerleave", () => {
      if (!active || roundPhase !== "quiz" || !quizSession) return;
      if (quizSession.getHoveredOption() === i && quizSession.setHoveredOption(-1)) {
        refreshQuizNotebook();
      }
    });
    btn.addEventListener("click", () => handleQuizAnswer(i));
  }

  btnPauseResume.addEventListener("click", () => {
    sound.playUiClick();
    setPauseMenuOpen(false);
  });
  pauseBackdropEl.addEventListener("click", () => setPauseMenuOpen(false));
  btnPauseSettings.addEventListener("click", () => {
    sound.playUiClick();
    onOpenSettings?.();
  });
  btnPauseExit.addEventListener("click", () => {
    if (!active) return;
    sound.playUiClick();
    stop();
    onExit?.();
  });

  btnFactZoomClose?.addEventListener("click", () => closeFactZoom(false));
  factZoomBackdrop?.addEventListener("click", () => closeFactZoom(false));

  canvas.addEventListener("pointerdown", (e) => {
    if (!active || pauseMenuOpen || bookReader.isOpen() || factZoomOpen || !engine) return;
    if (roundPhase === "reading" && !lookingAround) {
      if (e.button === undefined || e.button === 0) {
        openFactZoom();
      }
      return;
    }
    if (roundPhase === "quiz_results" && endBoardFocused) {
      const headHit = engine.pickChalkboardHeadAtScreenPoint(e.clientX, e.clientY);
      if (headHit) showChalkTooltip(headHit);
      else hideChalkTooltip();
      return;
    }
    if (!lookingAround) return;
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    dragTotalMoved = 0;
    canvas.classList.add("gameplay-canvas--dragging");
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!active || pauseMenuOpen || bookReader.isOpen() || !engine) return;

    // Hovering over player heads drawn in chalk on the zoomed-in 3D end-of-game chalkboard!
    if (roundPhase === "quiz_results" && endBoardFocused) {
      const headHit = engine.pickChalkboardHeadAtScreenPoint(e.clientX, e.clientY);
      canvas.classList.toggle("gameplay-canvas--target", Boolean(headHit));
      if (headHit) showChalkTooltip(headHit);
      else hideChalkTooltip();
      return;
    }
    hideChalkTooltip();

    if (!lookingAround) return;
    if (dragging) {
      const dx = e.clientX - dragLastX;
      const dy = e.clientY - dragLastY;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
      dragTotalMoved += Math.hypot(dx, dy);
      engine.addLookDelta(-dx * 0.0046, dy * 0.0034);
      emitLook(false);
      return;
    }
    if (roundPhase === "quiz" && !revealVisible) {
      const hit = engine.pickClassmateAtScreenPoint(e.clientX, e.clientY);
      canvas.classList.toggle("gameplay-canvas--target", Boolean(hit));
    } else {
      canvas.classList.remove("gameplay-canvas--target");
    }
  });
  canvas.addEventListener("pointerleave", () => {
    hideChalkTooltip();
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!dragging) return;
    const wasClick = dragTotalMoved < 9;
    dragging = false;
    canvas.classList.remove("gameplay-canvas--dragging");
    if (wasClick) {
      handleClassmateClick(e.clientX, e.clientY);
    } else {
      emitLook(true);
    }
  });
  canvas.addEventListener("pointercancel", () => {
    dragging = false;
    canvas.classList.remove("gameplay-canvas--dragging");
  });

  window.addEventListener("keydown", (e) => {
    if (!active || pauseMenuOpen || bookReader.isOpen()) return;
    if (e.code === "Space") {
      e.preventDefault();
      if (e.repeat) return;
      if (isLookDisabled()) {
        showToast("В этом раунде кнопка «Осмотреться» отключена!", 2200);
        return;
      }
      if (lookingAround) {
        setLookAround(false);
      } else {
        startLookHold("space");
      }
      return;
    }
    keysDown.add(e.code);
  });
  window.addEventListener("keyup", (e) => {
    if (!active) return;
    if (e.code === "Space") {
      e.preventDefault();
      if (lookHoldActive && lookHoldSource === "space") cancelLookHold();
      return;
    }
    keysDown.delete(e.code);
  });
  window.addEventListener("blur", () => {
    if (lookHoldActive) cancelLookHold();
    if (cheatHoldActive) cancelCheatHold();
    keysDown.clear();
  });

  window.addEventListener("resize", () => {
    if (active && engine) {
      engine.resize();
      engine.render();
      syncLookButton();
      syncMobilePageButton();
      syncFactTapHint();
      syncQuizHotspots();
    }
  });

  onUiLangChange(() => {
    if (!active) return;
    syncRoundAndModifierHud();
    syncBonusBadge();
    syncLookButton();
    syncBottomQuizActions();
    syncMobilePageButton();
    syncEndActions();
    syncFactTapHint();
    syncChalkboard();
    if (roundPhase === "reading" && currentRound && engine) {
      engine.updateNotebookPages({
        phase: "reading",
        bookTitle: currentRound.bookTitle,
        factNumber: currentRound.factNumber,
        factTitle: currentRound.factTitle,
        factText: currentRound.factText,
        wordCount: currentRound.wordCount,
        readingSpeedWpm: currentRound.readingSpeedWpm,
        modifierId: currentRound.modifierId,
        coffeeSeed: currentRound.coffeeSeed,
      });
    } else if (roundPhase === "quiz" || roundPhase === "round_complete" || roundPhase === "quiz_results") {
      refreshQuizNotebook();
    }
  });

  return {
    setCheating,
    start,
    stop,
    updatePlayers,
    setLookAround,
    setCheating,
    setBaiting,
    setMobilePageSide,
    panCamera(yaw, pitch) {
      if (!engine) return;
      engine.targetYaw = yaw;
      engine.lookYaw = yaw;
      engine.targetPitch = pitch;
      engine.lookPitch = pitch;
      engine.render();
      syncNameTags();
      emitLook(true);
    },
    getClassmateScreenCenter(playerId) {
      if (!engine) return null;
      const sp = engine.seatedPlayers.find((p) => p.id === playerId);
      if (!sp) return null;
      const lean = Math.max(sp.pose?.renderCheat || 0, sp.pose?.renderBait || 0);
      const pt = engine.projectWorldPoint(sp.seatX + 0.14 * lean, 1.10, sp.seatZ - 0.08 * lean);
      if (!pt.visible) return null;
      const rect = canvas.getBoundingClientRect();
      return { x: rect.left + pt.x, y: rect.top + pt.y };
    },
    finishReadingNow() {
      if (active && roundPhase === "reading") {
        readingEndsAtMs = performance.now();
        updatePhaseTimer();
      }
    },
    forceModifierForTest(modifierId) {
      if (!active || !currentRound) return;
      activeModifier = getModifierById(modifierId);
      currentRound.modifierId = activeModifier ? activeModifier.id : null;
      currentRound.modifier = activeModifier;
      syncChalkboard();
      syncRoundAndModifierHud();
      syncLookButton();
      syncBottomQuizActions();
      syncFlashlightOverlay();
      if (roundPhase === "reading") {
        ensureEngine().updateNotebookPages({
          phase: "reading",
          bookTitle: currentRound.bookTitle,
          factNumber: currentRound.factNumber,
          factTitle: currentRound.factTitle,
          factText: currentRound.factText,
          wordCount: currentRound.wordCount,
          readingSpeedWpm: currentRound.readingSpeedWpm,
          modifierId: currentRound.modifierId,
          coffeeSeed: currentRound.coffeeSeed,
        });
      }
    },
    jumpToEndForTest() {
      if (!active || !matchSchedule) return;
      // Populate all rounds & sample stats for instant end-of-match testing
      const settings = matchSchedule?.settings || null;
      playedRoundsHistory = matchSchedule.rounds.map((plan) => resolveRoundFromPlan(currentBook, plan, settings));
      totalQuestionsAsked = playedRoundsHistory.reduce((acc, r) => acc + r.questions.length, 0);
      // Seed realistic local answers if none answered yet so heads appear on the chalkboard immediately
      if (Object.keys(localAnswersMap).length === 0) {
        for (const r of playedRoundsHistory) {
          for (let qi = 0; qi < r.questions.length; qi++) {
            const key = `r${r.roundNumber}_q${qi}`;
            const hit = (r.roundNumber + qi) % 3 !== 0;
            localAnswersMap[key] = hit ? r.questions[qi].correctIndex : (r.questions[qi].correctIndex + 1) % 4;
            if (hit) {
              totalCorrectAnswers += 1;
              cumulativeVisibleScore += 80;
            }
          }
        }
        localMatchStats.cheats = 2;
        localMatchStats.snitches = 1;
        localMatchStats.falseAlarms = 1;
        localMatchStats.baits = 1;
      }
      enterMatchFinishedPhase(false);
    },
    isBookReaderOpen: () => bookReader.isOpen(),
    closeBookReader: () => bookReader.close(),
    isFactZoomOpen: () => factZoomOpen,
    openFactZoom,
    closeFactZoom,
    getRoundState: () => ({
      phase: roundPhase,
      roundNumber,
      totalRounds: matchSchedule?.totalRounds || TOTAL_ROUNDS,
      modifierId: activeModifier?.id || null,
      modifierName: activeModifier?.name || null,
      countdownValue,
      factNumber: currentRound?.factNumber ?? null,
      wordCount: currentRound?.wordCount ?? 0,
      readingSpeedWpm: currentRound?.readingSpeedWpm ?? 250,
      readingDurationSec: currentRound?.readingDurationSec ?? 0,
      remainingSec:
        roundPhase === "reading"
          ? Math.max(0, (readingEndsAtMs - performance.now()) / 1000)
          : roundPhase === "quiz" && quizSession
          ? quizSession.getRemainingSec(performance.now())
          : 0,
      cheating,
      baiting,
      revealVisible,
      flipActive: Boolean(engine?.flipActive),
      visibleScore: getCurrentVisibleScore(),
      hiddenScore: cumulativeHiddenScore,
      matchFactNumbers: (matchSchedule?.rounds || []).map((r) => r.factIndex),
      answerStats: getCurrentAnswerStats(),
      quiz: quizSession ? quizSession.getRenderState() : null,
      reader: bookReader.getState(),
    }),
    getLocalSeatIndex: () => (engine ? engine.localSeatIndex : 0),
    isActive: () => active,
    isLookingAround: () => lookingAround,
    isPauseMenuOpen: () => pauseMenuOpen,
    setPauseMenuOpen,
  };
}
