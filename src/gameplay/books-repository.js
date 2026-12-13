import { ref, get, set } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-database.js";
import { db } from "../multiplayer/firebase-client.js";
import { CHEMISTRY_FACTS } from "./chemistry-facts.js";
import { PHYSICS_FACTS } from "./physics-facts.js";
import {
  TOTAL_ROUNDS,
  MODIFIER_CHANCE_BY_ROUND,
  MODIFIER_LIST,
  getModifierById,
  deduplicateRoundModifiers,
} from "./modifiers.js";
import { normalizeRoomSettings } from "../multiplayer/room-settings.js";

// Обновлённая скорость чтения: 250 слов в минуту!
export const READING_SPEED_WPM = 250;
export const BOOKS_SCHEMA_VERSION = 3;

export const DEFAULT_BOOKS = {
  chemistry: {
    id: "chemistry",
    schemaVersion: BOOKS_SCHEMA_VERSION,
    title: "Интересные факты: Химия",
    readingSpeedWpm: READING_SPEED_WPM,
    facts: CHEMISTRY_FACTS,
  },
  physics: {
    id: "physics",
    schemaVersion: BOOKS_SCHEMA_VERSION,
    title: "Интересные факты: Физика и Космос",
    readingSpeedWpm: READING_SPEED_WPM,
    facts: PHYSICS_FACTS,
  },
};

const bookCache = new Map();

/**
 * Автоматически вычисляет количество слов в тексте факта
 * (учитываются слова и числа; одиночные тире и знаки препинания не считаются словами).
 */
export function countWords(text) {
  if (!text) return 0;
  return String(text)
    .trim()
    .split(/\s+/)
    .filter((token) => /[A-Za-zА-Яа-яЁё0-9]/.test(token)).length;
}

/**
 * Вычисляет время на чтение в секундах по формуле:
 * (кол-во слов / 250 сл/мин) * 60.
 */
export function computeReadingTimeSec(text, wpm = READING_SPEED_WPM) {
  const words = countWords(text);
  const safeWpm = wpm > 0 ? wpm : READING_SPEED_WPM;
  return Math.max(4, Math.ceil((words / safeWpm) * 60));
}

export function registerCommunityBookInCache(book) {
  if (!book || !book.id) return;
  bookCache.set(book.id, normalizeBook(book.id, book));
}

function normalizeBook(bookId, raw) {
  const fallback = DEFAULT_BOOKS[bookId] || DEFAULT_BOOKS.chemistry;
  const src = raw && typeof raw === "object" ? raw : fallback;
  const rawFacts = src.facts
    ? Array.isArray(src.facts)
      ? src.facts.filter(Boolean)
      : Object.values(src.facts).filter(Boolean)
    : fallback.facts;

  const facts = rawFacts.length ? rawFacts : fallback.facts;
  return {
    id: src.id || bookId || "chemistry",
    isCommunity: Boolean(src.isCommunity),
    author: src.author || "OinaKitap",
    description: src.description || "",
    title: src.title || fallback.title,
    readingSpeedWpm: Math.max(80, Math.min(500, Number(src.readingSpeedWpm) || READING_SPEED_WPM)),
    facts: facts.map((f, idx) => ({
      id: f.id || `${bookId}_${idx + 1}`,
      number: typeof f.number === "number" ? f.number : idx + 1,
      title: f.title || "",
      text: f.text || "",
      questions: Array.isArray(f.questions)
        ? f.questions.filter(Boolean)
        : f.questions
        ? Object.values(f.questions).filter(Boolean)
        : [],
    })),
  };
}

/**
 * Загружает книгу с фактами и тестовыми вопросами из Firebase Realtime Database
 * (`books/{bookId}` для встроенных и `communityBooks/{bookId}` для пользовательских).
 */
export async function fetchBookContent(bookId = "chemistry") {
  const key = bookId || "chemistry";
  if (bookCache.has(key)) return bookCache.get(key);

  if (key.startsWith("comm_")) {
    try {
      const snap = await get(ref(db, `communityBooks/${key}`));
      if (snap.exists()) {
        const normalized = normalizeBook(key, snap.val());
        bookCache.set(key, normalized);
        return normalized;
      }
    } catch (err) {
      console.warn("Firebase community book fetch error:", err);
    }
  }

  try {
    const bookRef = ref(db, `books/${key}`);
    const snap = await get(bookRef);
    const seed = DEFAULT_BOOKS[key] || DEFAULT_BOOKS.chemistry;
    if (snap.exists()) {
      const val = snap.val();
      const remoteVer = Number(val?.schemaVersion) || 0;
      if (remoteVer >= BOOKS_SCHEMA_VERSION) {
        const normalized = normalizeBook(key, val);
        bookCache.set(key, normalized);
        return normalized;
      }
      await set(ref(db, `books/${seed.id}`), seed).catch(() => {});
      const normalized = normalizeBook(seed.id, seed);
      bookCache.set(key, normalized);
      return normalized;
    }

    await set(ref(db, `books/${seed.id}`), seed).catch(() => {});
    const normalized = normalizeBook(seed.id, seed);
    bookCache.set(key, normalized);
    return normalized;
  } catch (err) {
    console.warn("Firebase books fetch fallback:", err);
    const normalized = normalizeBook(key, DEFAULT_BOOKS[key]);
    bookCache.set(key, normalized);
    return normalized;
  }
}

export function getCachedOrDefaultBook(bookId = "chemistry") {
  const key = bookId || "chemistry";
  if (bookCache.has(key)) return bookCache.get(key);
  return normalizeBook(key, DEFAULT_BOOKS[key]);
}

function shuffleIndices(n) {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickWeightedModifierId(availableIds, weightsMap) {
  if (!availableIds.length) return null;
  let totalW = 0;
  for (const id of availableIds) {
    const w = Math.max(0, Number(weightsMap?.[id] ?? 100));
    totalW += w;
  }
  if (totalW <= 0) return null;
  let roll = Math.random() * totalW;
  for (let i = 0; i < availableIds.length; i++) {
    const id = availableIds[i];
    const w = Math.max(0, Number(weightsMap?.[id] ?? 100));
    roll -= w;
    if (roll <= 0) {
      availableIds.splice(i, 1);
      return id;
    }
  }
  return availableIds.pop();
}

/**
 * Генерирует план матча с учётом настроек комнаты (кол-во раундов, шансы модификаторов по раундам,
 * включённые модификаторы с индивидуальными весами, двойное время на чтение/ответ и разрешение списывания).
 * Второй аргумент может быть числом (totalRounds) или объектом roomSettings.
 */
export function buildMatchSchedule(book, totalRoundsOrSettings = TOTAL_ROUNDS) {
  const settings =
    typeof totalRoundsOrSettings === "object" && totalRoundsOrSettings !== null
      ? normalizeRoomSettings(totalRoundsOrSettings)
      : normalizeRoomSettings({ totalRounds: Number(totalRoundsOrSettings) || TOTAL_ROUNDS });

  const facts = book?.facts?.length ? book.facts : DEFAULT_BOOKS.chemistry.facts;
  const count = Math.max(1, Math.min(settings.totalRounds, facts.length));
  const shuffledFactIds = shuffleIndices(facts.length).slice(0, count);

  // Пул включённых модификаторов с весом > 0 (без повторений за матч)
  const availableModifiers = MODIFIER_LIST.filter((m) => {
    if (!settings.modifierEnabled[m.id]) return false;
    if (!settings.allowCheating && (m.id === "no_cheat" || m.id === "double_snitch" || m.id === "double_penalty")) {
      return false;
    }
    return (settings.modifierWeights[m.id] ?? 100) > 0;
  }).map((m) => m.id);

  const rounds = [];

  for (let r = 0; r < count; r++) {
    const roundNumber = r + 1;
    const factIndex = shuffledFactIds[r];
    const fact = facts[factIndex];
    const customChancePct = settings.roundModifierChances[r];
    const modChance =
      typeof customChancePct === "number"
        ? customChancePct / 100
        : MODIFIER_CHANCE_BY_ROUND[roundNumber] ?? 1.0;
    const shouldHaveModifier = modChance > 0 && Math.random() < modChance && availableModifiers.length > 0;
    const modifierId = shouldHaveModifier
      ? pickWeightedModifierId(availableModifiers, settings.modifierWeights)
      : null;

    // Выбираем 3 вопроса для раунда, гарантированно включая «вопрос-ловушку» (если есть)
    const qs = fact.questions || [];
    let qIndices;
    if (qs.length <= 3) {
      qIndices = qs.map((_, i) => i);
    } else {
      const trapIdx = qs.findIndex((q) => q && q.isTrap);
      const normalIndices = qs.map((_, i) => i).filter((i) => i !== trapIdx);
      const pickedNormals = shuffleIndices(normalIndices.length)
        .slice(0, trapIdx >= 0 ? 2 : 3)
        .map((k) => normalIndices[k]);
      qIndices = trapIdx >= 0 ? [...pickedNormals, trapIdx] : pickedNormals;
      qIndices = shuffleIndices(qIndices.length).map((k) => qIndices[k]);
    }

    rounds.push({
      roundNumber,
      factIndex,
      factId: fact.id,
      modifierId: modifierId || null,
      questionIndices: qIndices,
      coffeeSeed: Math.floor(Math.random() * 100000),
    });
  }

  return {
    bookId: book?.id || "chemistry",
    totalRounds: count,
    countdownSec: 3,
    settings: {
      totalRounds: count,
      doubleReadingTime: settings.doubleReadingTime,
      doubleAnswerTime: settings.doubleAnswerTime,
      allowCheating: settings.allowCheating,
    },
    rounds: deduplicateRoundModifiers(rounds),
  };
}

/**
 * Разворачивает элемент расписания раунда в полные данные факта, вопросов, модификатора и времени чтения.
 */
export function resolveRoundFromPlan(book, roundPlan, matchSettings = null) {
  const facts = book?.facts?.length ? book.facts : DEFAULT_BOOKS.chemistry.facts;
  const idx =
    roundPlan && typeof roundPlan.factIndex === "number" && roundPlan.factIndex >= 0 && roundPlan.factIndex < facts.length
      ? roundPlan.factIndex
      : 0;
  const fact = facts[idx];
  const wpm = book?.readingSpeedWpm || READING_SPEED_WPM;
  const wordCount = countWords(fact.text);
  const modifier = getModifierById(roundPlan?.modifierId || null);

  let readingDurationSec = computeReadingTimeSec(fact.text, wpm);
  if (matchSettings?.doubleReadingTime) {
    readingDurationSec *= 2;
  }
  if (modifier?.id === "fast_reading") {
    readingDurationSec = Math.max(3, Math.ceil(readingDurationSec / 2));
  }

  const allQuestions = fact.questions || [];
  const rawQIdx = Array.isArray(roundPlan?.questionIndices)
    ? roundPlan.questionIndices
    : allQuestions.slice(0, 3).map((_, i) => i);
  const questions = rawQIdx
    .map((qi) => allQuestions[qi])
    .filter(Boolean);

  return {
    roundNumber: roundPlan?.roundNumber || 1,
    bookId: book?.id || "chemistry",
    bookTitle: book?.title || DEFAULT_BOOKS.chemistry.title,
    factIndex: idx,
    factId: fact.id,
    factNumber: fact.number,
    factTitle: fact.title,
    factText: fact.text,
    allQuestions,
    questions: questions.length ? questions : allQuestions.slice(0, 3),
    wordCount,
    readingSpeedWpm: wpm,
    readingDurationSec,
    modifierId: modifier ? modifier.id : null,
    modifier,
    coffeeSeed: roundPlan?.coffeeSeed ?? 42,
  };
}

/**
 * Обратная совместимость для одиночного выбора факта.
 */
export function pickRandomFact(book, forcedIndex = null) {
  const plan = buildMatchSchedule(book, 1);
  if (typeof forcedIndex === "number") {
    plan.rounds[0].factIndex = forcedIndex;
  }
  return resolveRoundFromPlan(book, plan.rounds[0]);
}
