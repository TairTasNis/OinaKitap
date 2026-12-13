import { showToast } from "../shared/toast.js";
import { sound } from "../audio/sound-engine.js";
import { ClassroomEngine } from "./classroom-engine.js";
import { QUIZ_OPTION_UV } from "./classroom-textures.js";
import { renderChalkResultsChart } from "./chalk-chart.js";
import { createBookReaderController } from "./book-reader.js";
import { TOTAL_ROUNDS, getModifierById, deduplicateRoundModifiers } from "./modifiers.js";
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
  const btnOpenMatchReview = document.getElementById("btn-open-match-review");
  const btnOpenFullBook = document.getElementById("btn-open-full-book");
  const btnEndExit = document.getElementById("btn-end-exit");

  const bonusBadgeEl = document.getElementById("gameplay-bonus-badge");
  const lookHintEl = document.getElementById("gameplay-look-hint");
  const nameTagsHost = document.getElementById("gameplay-name-tags");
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
  let revealVisible = false;
  let rafId = 0;
  let lastTs = 0;
  let sessionSeq = 0;

  let latestPlayersList = [];
  let currentSelfId = null;

  // 7-round match state
  let currentBook = null;
  let matchSchedule = null; // { bookId, totalRounds: 7, rounds: [...] }
  let playedRoundsHistory = []; // resolved round objects for end-of-match review
  let currentRoundIdx = 0; // 0 .. totalRounds - 1
  let cumulativeVisibleScore = 0;
  let cumulativeHiddenScore = 0;
  let totalCorrectAnswers = 0;
  let totalQuestionsAsked = 0;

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
    return activeModifier?.id === "no_cheat";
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
      name: savedNick || "Вы",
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
    let stageLabel = "";
    if (roundPhase === "countdown") {
      stageLabel = "Подготовка к чтению";
    } else if (roundPhase === "reading") {
      stageLabel = "Чтение факта";
    } else if (roundPhase === "quiz" && quizSession) {
      stageLabel = `Тест · Вопрос ${quizSession.getIndex() + 1} / ${quizSession.getTotal()}`;
    } else if (roundPhase === "round_complete") {
      stageLabel = "Раунд завершён";
    } else if (roundPhase === "quiz_results") {
      stageLabel = "Финал игры";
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
          ? `Итоги (${totalRounds} раундов)`
          : `Раунд ${roundNumber} / ${totalRounds}`;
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
        bonusBadgeEl.textContent = `⚡ ×${mult} очки за ответ`;
      }
    }
  }

  function syncLookHint() {
    if (!lookHintEl) return;
    const pen = quizSession ? quizSession.getFalseAlarmPenalty() : 20;
    const multLbl = activeModifier?.id === "double_snitch" ? "×4" : "×2";
    lookHintEl.textContent =
      roundPhase === "quiz"
        ? `Зажмите мышь или A/D · Клик по списывающему: ${multLbl} / ложная тревога: −${pen}`
        : "Зажмите мышь или клавиши A/D, чтобы осмотреть класс";
    lookHintEl.classList.toggle("gameplay-look-hint--visible", lookingAround);
  }

  function emitLook(force = false) {
    if (!active || !engine || !onLookChange) return;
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
    onLookChange(state);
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

    const cheatBlocked = isCheatDisabled();
    btnCheat.classList.toggle("gameplay-btn--disabled", cheatBlocked);
    btnCheat.classList.toggle("gameplay-btn--cheat-active", cheating);
    btnCheat.setAttribute("aria-pressed", cheating ? "true" : "false");
    const label = cheatBlocked
      ? "🚫 Списать нельзя"
      : cheating
      ? "↓ Убрать шпаргалку"
      : "📝 Списать (зажмите)";
    if (btnCheatLabel) btnCheatLabel.textContent = label;
    else btnCheat.textContent = label;

    // Кнопка «Байт» (фейковое списывание — доступна в тесте, когда не открыта реальная шпаргалка и не запрещено списывание/осмотр)
    const showBait = showBar && !cheating && !cheatBlocked && !isLookDisabled();
    btnBait.classList.toggle("hidden", !showBait);
    btnBait.classList.toggle("gameplay-btn--bait-active", baiting);
    btnBait.setAttribute("aria-pressed", baiting ? "true" : "false");
    btnBait.textContent = baiting ? "🎭 Отменить байт" : "🎭 Байт";
  }

  function syncEndActions() {
    const showEnd = active && roundPhase === "quiz_results";
    endActionsEl.classList.toggle("hidden", !showEnd);
    if (showEnd) {
      btnOpenMatchReview.textContent = `📚 Факты этой игры (${playedRoundsHistory.length})`;
      btnOpenFullBook.textContent = `📖 Открыть всю книгу (${currentBook?.facts?.length || 25})`;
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
    if (cheating && quizSession) {
      quizSession.markCheated();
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
      showToast("Вы притворяетесь, что списываете! Если соперник клюнет — получите +50 очков", 2600);
    }
    syncBottomQuizActions();
    emitLook(true);
  }

  function syncLookButton() {
    cancelLookHold();
    const disabled = isLookDisabled();
    btnLookAround.classList.toggle("gameplay-btn--disabled", disabled && !lookingAround);
    const labelText = disabled
      ? "🚫 Осмотр отключён"
      : lookingAround
      ? "↓ К книге (Пробел)"
      : "👁 Осмотреться (зажмите / Пробел)";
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
        ? `Раунд ${roundNumber}/${totalRounds} · ✦ ${activeModifier.name}`
        : `Раунд ${roundNumber}/${totalRounds} · Приготовьтесь читать…`;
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
    const resolved = resolveRoundFromPlan(currentBook, plan);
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
    hideAnswersReveal();

    roundPhase = "countdown";
    timerEl.classList.add("hidden");
    phaseBannerEl.classList.add("hidden");

    const eng = ensureEngine();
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
    hideAnswersReveal();
    syncBonusBadge();

    const eng = ensureEngine();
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

    timerEl.classList.remove("hidden", "gameplay-timer--urgent");
    if (timerLabelEl) timerLabelEl.textContent = "Чтение";
    timerValueEl.textContent = formatTimer(readingTotalSec);
    timerBarEl.style.width = "100%";

    syncChalkboard();
    syncRoundAndModifierHud();
    syncLookHint();
    syncBottomQuizActions();
    syncFlashlightOverlay();
    syncQuizHotspots();
  }

  function beginQuizPhase() {
    if (!active || roundPhase === "quiz") return;
    const questions = currentRound?.questions || [];
    quizSession = createQuizSession(questions, {
      roundNumber,
      modifierId: activeModifier?.id || null,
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
    hideAnswersReveal();
    lastDisplayedSec = -1;

    const qSec = quizSession.getQuestionDurationSec();
    timerEl.classList.remove("hidden", "gameplay-timer--urgent");
    if (timerLabelEl) timerLabelEl.textContent = `Вопрос 1/${quizSession.getTotal()}`;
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
      const { granted, mult } = quizSession.grantSnitchBonus();
      onReportCaught?.(hit.id);
      sound.playCatchSuccess();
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
    cumulativeVisibleScore = visibleScore;
    if (activeModifier?.id !== "mystery_bag") {
      onScoreChange?.(visibleScore);
    }
    sound.playFalseAlarm();
    refreshQuizNotebook();

    if (hit.isBaiting) {
      // Соперник развёл нас на байт — начисляем ему бонус через Firebase!
      onReportBait?.(hit.id);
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
    quizAdvanceTimerId = setTimeout(() => {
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
      if (activeModifier?.id !== "mystery_bag") {
        onScoreChange?.(res.visibleScore);
      }
    }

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
    if (res?.isCorrect) sound.playCorrectAnswer();
    else sound.playWrongAnswer();

    const stats = getCurrentAnswerStats();
    refreshQuizNotebook();
    showChalkAnswersReveal(question, qIdx, totalQ, stats);
    syncBonusBadge();
    syncBottomQuizActions();
    syncQuizHotspots();

    const seq = sessionSeq;
    if (quizAdvanceTimerId) clearTimeout(quizAdvanceTimerId);
    quizAdvanceTimerId = setTimeout(() => {
      if (seq !== sessionSeq || !active || !quizSession) return;
      hideAnswersReveal();
      caughtThisQuestion.clear();
      falseAlarmCooldown.clear();

      const next = quizSession.advance(performance.now());
      if (next.done) {
        finishCurrentRound(seq);
        return;
      }

      lastDisplayedSec = -1;
      const qSec = quizSession.getQuestionDurationSec();
      if (timerLabelEl) {
        timerLabelEl.textContent = `Вопрос ${quizSession.getIndex() + 1}/${quizSession.getTotal()}`;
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
    hideAnswersReveal();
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
    quizSession = null;

    timerEl.classList.add("hidden");
    phaseBannerEl.classList.add("hidden");
    syncChalkboard();
    syncRoundAndModifierHud();
    syncBonusBadge();
    syncLookButton();
    syncBottomQuizActions();
    syncEndActions();
    syncFlashlightOverlay();
    syncQuizHotspots();

    sound.playRoundEnd();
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
      ensureEngine().triggerPageFlip(opts);
    } else {
      ensureEngine().updateNotebookPages(opts);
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
      }
      const pct = Math.max(0, Math.min(100, (remSec / readingTotalSec) * 100));
      timerBarEl.style.width = `${pct.toFixed(1)}%`;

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
    } else if (active && (roundPhase === "round_complete" || roundPhase === "quiz_results")) {
      refreshQuizNotebook();
    }
  }

  function start({
    players = [],
    selfId = null,
    bookId = "chemistry",
    gameConfig = null,
  } = {}) {
    const seq = ++sessionSeq;
    clearRoundTimers();
    bookReader.close();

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
    caughtThisQuestion.clear();
    falseAlarmCooldown.clear();
    lastCaughtNoticeAt = Date.now();
    lastBaitNoticeAt = Date.now();
    hideAnswersReveal();
    pauseModalEl.classList.add("hidden");

    lastLookSentAt = 0;
    lastSentYaw = null;
    lastSentPitch = null;
    lastSentLooking = null;
    lastSentCheating = null;
    lastSentBaiting = null;

    eng.lookAroundTarget = 0;
    eng.lookAroundProgress = 0;
    eng.cheatTarget = 0;
    eng.cheatProgress = 0;
    eng.baitTarget = 0;
    eng.baitProgress = 0;
    eng.flipActive = false;

    updatePlayers(players, selfId);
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
    roundPhase = "idle";
    cheating = false;
    baiting = false;
    quizSession = null;
    hideAnswersReveal();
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

  // Кнопки после всех 7 раундов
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

  canvas.addEventListener("pointerdown", (e) => {
    if (!active || !lookingAround || pauseMenuOpen || bookReader.isOpen()) return;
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
    if (!active || !lookingAround || pauseMenuOpen || bookReader.isOpen() || !engine) return;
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
      syncQuizHotspots();
    }
  });

  return {
    start,
    stop,
    updatePlayers,
    setLookAround,
    setCheating,
    setBaiting,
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
      // Populate all 7 rounds into history for instant end-of-match testing
      playedRoundsHistory = matchSchedule.rounds.map((plan) => resolveRoundFromPlan(currentBook, plan));
      totalQuestionsAsked = playedRoundsHistory.reduce((acc, r) => acc + r.questions.length, 0);
      enterMatchFinishedPhase(false);
    },
    isBookReaderOpen: () => bookReader.isOpen(),
    closeBookReader: () => bookReader.close(),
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
