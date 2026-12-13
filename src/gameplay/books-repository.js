import { ref, get, set } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-database.js";
import { db } from "../multiplayer/firebase-client.js";
import { CHEMISTRY_FACTS } from "./chemistry-facts.js";
import {
  TOTAL_ROUNDS,
  MODIFIER_CHANCE_BY_ROUND,
  MODIFIER_LIST,
  getModifierById,
  deduplicateRoundModifiers,
} from "./modifiers.js";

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
    title: src.title || fallback.title,
    readingSpeedWpm: READING_SPEED_WPM,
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
 * Загружает книгу с фактами и тестовыми вопросами из Firebase Realtime Database (`books/{bookId}`).
 * Автоматически обновляет структуру в Firebase при повышении `BOOKS_SCHEMA_VERSION`.
 */
export async function fetchBookContent(bookId = "chemistry") {
  const key = bookId || "chemistry";
  if (bookCache.has(key)) return bookCache.get(key);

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

/**
 * Генерирует план матча из 7 раундов:
 *  - 7 уникальных случайных фактов (один и тот же факт второй раз за игру не выпадет!)
 *  - В каждом раунде 3 вопроса (включая «вопрос-ловушку» на точные цифры и детали!)
 *  - Модификаторы выпадают по точным шансам: 0%, 20%, 40%, 60%, 80%, 100%, 100%
 *  - Одинаковые модификаторы за игру никогда не повторяются (колода без возвращения)
 */
export function buildMatchSchedule(book, totalRounds = TOTAL_ROUNDS) {
  const facts = book?.facts?.length ? book.facts : DEFAULT_BOOKS.chemistry.facts;
  const count = Math.min(totalRounds, facts.length);
  const shuffledFactIds = shuffleIndices(facts.length).slice(0, count);

  // Тасуем колоду из всех 14 модификаторов и тянем без возвращения — повтор за игру невозможен
  const modifierDeck = shuffleIndices(MODIFIER_LIST.length).map((idx) => MODIFIER_LIST[idx].id);
  const rounds = [];

  for (let r = 0; r < count; r++) {
    const roundNumber = r + 1;
    const factIndex = shuffledFactIds[r];
    const fact = facts[factIndex];
    const modChance = MODIFIER_CHANCE_BY_ROUND[roundNumber] ?? 1.0;
    const shouldHaveModifier = modChance > 0 && Math.random() < modChance && modifierDeck.length > 0;
    const modifierId = shouldHaveModifier ? modifierDeck.pop() : null;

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
      // Перемешиваем порядок 3 вопросов, чтобы ловушка могла попасться в любом месте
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
    rounds: deduplicateRoundModifiers(rounds),
  };
}

/**
 * Разворачивает элемент расписания раунда в полные данные факта, вопросов, модификатора и времени чтения.
 */
export function resolveRoundFromPlan(book, roundPlan) {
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
