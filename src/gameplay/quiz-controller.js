export const QUIZ_QUESTION_SEC = 20;
export const QUIZ_MIN_POINTS = 50;
export const QUIZ_MAX_POINTS = 100;
export const FALSE_ALARM_PENALTY = 20;
export const MISTAKE_PENALTY = 40;
export const STREAK_BONUS_POINTS = 150;
export const BAIT_REWARD_POINTS = 50;

/**
 * Вычисляет очки за правильный ответ в зависимости от скорости и индивидуального веса вопроса:
 * по умолчанию 50..100 очков, или 50%..100% от questionMaxPoints (если автор задал свои баллы).
 */
export function computeQuizPoints(remainingSec, totalSec = QUIZ_QUESTION_SEC, questionMaxPoints = QUIZ_MAX_POINTS) {
  const maxPts = Math.max(10, Math.round(Number(questionMaxPoints) || QUIZ_MAX_POINTS));
  const minPts = Math.max(5, Math.round(maxPts * 0.5));
  const ratio = Math.max(0, Math.min(1, remainingSec / (totalSec || QUIZ_QUESTION_SEC)));
  return Math.max(minPts, Math.min(maxPts, Math.round(minPts + (maxPts - minPts) * ratio)));
}

/**
 * Определяет время на один вопрос с учётом кастомного времени вопроса, модификатора раунда и ×2 времени на ответ.
 */
export function getQuestionDurationForModifier(
  modifierId,
  { doubleAnswerTime = false, customTimeSec = null } = {}
) {
  const baseDefault =
    typeof customTimeSec === "number" && Number.isFinite(customTimeSec) && customTimeSec >= 5
      ? Math.round(customTimeSec)
      : QUIZ_QUESTION_SEC;
  let base = baseDefault;
  if (modifierId === "no_look_fast") base = Math.max(5, Math.round(baseDefault * 0.4));
  else if (modifierId === "fast_quiz") base = Math.max(5, Math.round(baseDefault * 0.5));
  return doubleAnswerTime ? base * 2 : base;
}

/**
 * Вычисляет множитель «Помощь отстающим»:
 *  - Последнее место (среди 2+ игроков) -> ×2
 *  - Лидер на 1-м месте (среди 2+ игроков, если очки > минимума) -> ×0.5
 *  - Остальные -> ×1
 */
export function computeUnderdogMultiplier(playersList = [], selfId = null, localVisibleScore = 0) {
  if (!Array.isArray(playersList) || playersList.length < 2 || !selfId) return 1;
  const scores = playersList.map((p) => ({
    id: p.id,
    score: p.id === selfId ? Math.round(localVisibleScore) : Math.round(Number(p.score) || 0),
  }));
  const maxScore = Math.max(...scores.map((s) => s.score));
  const minScore = Math.min(...scores.map((s) => s.score));
  if (maxScore === minScore) return 1; // все равны

  const selfEntry = scores.find((s) => s.id === selfId);
  if (!selfEntry) return 1;
  if (selfEntry.score === minScore) return 2;
  if (selfEntry.score === maxScore) return 0.5;
  return 1;
}

/**
 * Формирует отсортированный список лидерборда (максимум 6 участников для правой страницы тетради).
 */
export function buildLeaderboard(playersList = [], selfFallback = null, localScore = 0) {
  const list = Array.isArray(playersList) && playersList.length > 0
    ? playersList.map((p) => ({
        id: p.id,
        name: p.name || "Игрок",
        color: p.color || "#c43e3a",
        shape: p.shape || "circle",
        score:
          selfFallback && p.id === selfFallback.id
            ? Math.round(Number(localScore) || 0)
            : Math.round(Number(p.score) || 0),
        joinedAt: p.joinedAt || 0,
      }))
    : selfFallback
    ? [
        {
          id: selfFallback.id,
          name: selfFallback.name || "Вы",
          color: selfFallback.color || "#c43e3a",
          shape: selfFallback.shape || "circle",
          score: Math.round(Number(localScore) || 0),
          joinedAt: 0,
        },
      ]
    : [];

  return list
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.joinedAt || 0) - (b.joinedAt || 0);
    })
    .slice(0, 6);
}

/**
 * Возвращает статистику ответов по ключу вопроса (`r{round}_q{qIdx}`) среди всех участников.
 */
export function collectQuestionAnswers(playersList = [], answerKey = "r1_q0", selfFallback = null, localChoice = null) {
  const participants =
    Array.isArray(playersList) && playersList.length > 0
      ? playersList
      : selfFallback
      ? [selfFallback]
      : [];

  const choicesByOption = [[], [], [], []];
  const timedOut = [];
  let answeredCount = 0;

  for (const p of participants) {
    if (!p) continue;
    const isSelf = Boolean(selfFallback && p.id === selfFallback.id);
    const remoteAns = p.answers ? p.answers[answerKey] : null;
    let opt = null;

    if (isSelf && localChoice !== null && localChoice !== undefined) {
      opt = localChoice;
    } else if (remoteAns && typeof remoteAns.optionIndex === "number") {
      opt = remoteAns.optionIndex;
    }

    if (opt !== null) {
      answeredCount++;
      const entry = {
        id: p.id,
        name: p.name || "Игрок",
        color: p.color || "#c43e3a",
        shape: p.shape || "circle",
      };
      if (opt >= 0 && opt < 4) {
        choicesByOption[opt].push(entry);
      } else {
        timedOut.push(entry);
      }
    }
  }

  const totalPlayers = participants.length;
  return {
    answeredCount,
    totalPlayers,
    allAnswered: totalPlayers > 0 && answeredCount >= totalPlayers,
    choicesByOption,
    timedOut,
  };
}

/**
 * Контроллер одного раунда тестовых вопросов с полной поддержкой всех 14 модификаторов,
 * накопительных очков между раундами и скрытых очков «Кот в мешке».
 */
export function createQuizSession(questions = [], opts = {}) {
  const safeQuestions = Array.isArray(questions) ? questions.filter(Boolean) : [];
  const roundNumber = opts.roundNumber || 1;
  const modifierId = opts.modifierId || null;
  const doubleAnswerTime = Boolean(opts.doubleAnswerTime);
  const getDurationForQuestion = (q) =>
    getQuestionDurationForModifier(modifierId, {
      doubleAnswerTime,
      customTimeSec: typeof q?.timeSec === "number" ? q.timeSec : null,
    });
  let questionDurationSec = getDurationForQuestion(safeQuestions[0]);
  const isMysteryBag = modifierId === "mystery_bag";
  const isDoublePoints = modifierId === "double_points";
  const isDoubleSnitch = modifierId === "double_snitch";
  const isDoublePenalty = modifierId === "double_penalty";
  const isMistakePenalty = modifierId === "mistake_penalty";
  const isUnderdogHelp = modifierId === "underdog_help";
  const isStreakBonus = modifierId === "streak_bonus";

  let index = 0;
  let visibleScore = Math.round(Number(opts.initialVisibleScore) || 0);
  let hiddenScoreDelta = 0;
  let roundCorrectCount = 0;
  let usedCheatThisRound = false;
  let hoveredOption = -1;
  let selectedOption = null;
  let pendingPoints = 0;
  let pendingCorrect = false;
  let snitchMultiplier = 1; // 1 | 2 | 4
  let revealAnswer = false;
  let lastEarnedPoints = 0;
  let questionEndsAtMs = 0;
  let finished = safeQuestions.length === 0;

  function startQuestion(idx, nowMs = performance.now()) {
    index = idx;
    hoveredOption = -1;
    selectedOption = null;
    pendingPoints = 0;
    pendingCorrect = false;
    snitchMultiplier = 1;
    revealAnswer = false;
    lastEarnedPoints = 0;
    questionDurationSec = getDurationForQuestion(safeQuestions[idx]);
    questionEndsAtMs = nowMs + questionDurationSec * 1000;
    finished = idx >= safeQuestions.length;
  }

  if (!finished) {
    startQuestion(0);
  }

  function addDelta(delta) {
    if (isMysteryBag) {
      hiddenScoreDelta += delta;
    } else {
      visibleScore += delta;
    }
  }

  return {
    getRoundNumber: () => roundNumber,
    getModifierId: () => modifierId,
    getQuestionDurationSec: () => questionDurationSec,
    getAnswerKey: () => `r${roundNumber}_q${index}`,
    getTotal: () => safeQuestions.length,
    getIndex: () => index,
    getQuestion: () => safeQuestions[index] || null,
    getVisibleScore: () => visibleScore,
    getHiddenScoreDelta: () => hiddenScoreDelta,
    getRoundCorrectCount: () => roundCorrectCount,
    getHoveredOption: () => hoveredOption,
    getSelectedOption: () => selectedOption,
    getMultiplier: () => snitchMultiplier,
    getFalseAlarmPenalty: () => (isDoublePenalty ? FALSE_ALARM_PENALTY * 2 : FALSE_ALARM_PENALTY),
    markCheated() {
      usedCheatThisRound = true;
    },
    hasUsedCheat: () => usedCheatThisRound,
    grantSnitchBonus() {
      if (finished || revealAnswer) return { granted: false, mult: snitchMultiplier };
      const targetMult = isDoubleSnitch ? 4 : 2;
      if (snitchMultiplier >= targetMult) return { granted: false, mult: snitchMultiplier };
      const ratio = targetMult / snitchMultiplier;
      snitchMultiplier = targetMult;
      if (selectedOption !== null && pendingCorrect && pendingPoints > 0) {
        pendingPoints = Math.round(pendingPoints * ratio);
      }
      return { granted: true, mult: snitchMultiplier };
    },
    applyFalseAlarmPenalty() {
      const pen = isDoublePenalty ? FALSE_ALARM_PENALTY * 2 : FALSE_ALARM_PENALTY;
      addDelta(-pen);
      return { penalty: pen, visibleScore, hiddenScoreDelta };
    },
    applyBaitReward() {
      addDelta(BAIT_REWARD_POINTS);
      return { reward: BAIT_REWARD_POINTS, visibleScore, hiddenScoreDelta };
    },
    setHoveredOption(optIdx) {
      if (selectedOption !== null || revealAnswer || finished) return false;
      if (hoveredOption === optIdx) return false;
      hoveredOption = optIdx;
      return true;
    },
    hasLocalAnswered: () => selectedOption !== null,
    isRevealed: () => revealAnswer,
    isFinished: () => finished,
    getRemainingSec(nowMs = performance.now()) {
      if (finished || revealAnswer) return 0;
      return Math.max(0, (questionEndsAtMs - nowMs) / 1000);
    },
    lockAnswer(optIdx, { nowMs = performance.now(), playersList = [], selfId = null } = {}) {
      if (finished || revealAnswer || selectedOption !== null) return null;
      const q = safeQuestions[index];
      if (!q) return null;
      const remSec = Math.max(0, (questionEndsAtMs - nowMs) / 1000);
      selectedOption = optIdx;
      hoveredOption = -1;
      pendingCorrect = optIdx === q.correctIndex;

      if (pendingCorrect) {
        let pts = computeQuizPoints(remSec, questionDurationSec, q.points);
        if (isDoublePoints) pts *= 2;
        if (isUnderdogHelp) {
          pts = Math.round(pts * computeUnderdogMultiplier(playersList, selfId, visibleScore));
        }
        pts = Math.round(pts * snitchMultiplier);
        pendingPoints = pts;
      } else {
        pendingPoints = isMistakePenalty ? -MISTAKE_PENALTY : 0;
      }

      return {
        answerKey: `r${roundNumber}_q${index}`,
        questionIndex: index,
        optionIndex: optIdx,
        isCorrect: pendingCorrect,
        earnedPoints: pendingPoints,
        remainingSec: remSec,
      };
    },
    revealResults() {
      if (finished || revealAnswer) return null;
      if (selectedOption === null) {
        selectedOption = -1; // timed out
        pendingCorrect = false;
        pendingPoints = isMistakePenalty ? -MISTAKE_PENALTY : 0;
      }
      revealAnswer = true;
      hoveredOption = -1;
      lastEarnedPoints = pendingPoints;
      if (pendingCorrect) {
        roundCorrectCount += 1;
      }
      if (pendingPoints !== 0) {
        addDelta(pendingPoints);
      }
      return {
        isCorrect: pendingCorrect,
        earnedPoints: lastEarnedPoints,
        visibleScore,
        hiddenScoreDelta,
      };
    },
    /**
     * Вычисляет и начисляет бонус «Серия» (+150), если все ответы в раунде верны без списывания.
     */
    evaluateEndOfRoundStreak() {
      if (!isStreakBonus || usedCheatThisRound) return 0;
      if (safeQuestions.length > 0 && roundCorrectCount >= safeQuestions.length) {
        addDelta(STREAK_BONUS_POINTS);
        return STREAK_BONUS_POINTS;
      }
      return 0;
    },
    advance(nowMs = performance.now()) {
      if (index + 1 >= safeQuestions.length) {
        finished = true;
        return { done: true };
      }
      startQuestion(index + 1, nowMs);
      return { done: false, index };
    },
    getRenderState() {
      return {
        questionIndex: index,
        totalQuestions: safeQuestions.length,
        question: safeQuestions[index] || null,
        hoveredOption,
        selectedOption,
        revealAnswer,
        lastEarnedPoints,
        answerMultiplier: snitchMultiplier,
        hideScores: isMysteryBag,
        selfScore: visibleScore,
        roundCorrectCount,
      };
    },
  };
}
