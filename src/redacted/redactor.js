/**
 * Smart Fact Redactor for OinaKitap's Jackbox Party mode («Замазано» / Redacted).
 * Takes any textbook fact (Chemistry, Physics, or Community Textbook), trims to a punchy
 * chalkboard excerpt, and deterministically smears 1 key word or short 2-word phrase
 * so players can guess or bluff what was erased!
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

const STOP_WORDS = new Set([
  // RU common function words
  "это", "этот", "эта", "эти", "этого", "этой", "этом", "быть", "было", "были", "была", "будет",
  "может", "могут", "очень", "даже", "также", "чтобы", "когда", "только", "если", "после",
  "перед", "между", "через", "более", "менее", "около", "почти", "всего", "всех", "своей",
  "своих", "своего", "который", "которая", "которое", "которые", "которых", "поэтому", "однако",
  "просто", "нужно", "можно", "нельзя", "такой", "такая", "такие", "таким", "наших", "нашем",
  "самый", "самая", "самое", "самых", "самым", "буквально", "обычно", "именно", "примерно",
  "внутри", "снаружи", "вместо", "словно", "будто", "причём", "причем", "время", "место",
  // EN common function words
  "about", "after", "again", "against", "because", "before", "being", "between", "could",
  "during", "every", "first", "found", "great", "however", "never", "other", "should",
  "since", "still", "their", "there", "these", "thing", "think", "those", "through", "under",
  "where", "which", "while", "would", "without",
]);

/**
 * Deterministically extracts a punchy 1–2 sentence excerpt from `fact.text`
 * and chooses the juiciest key word/phrase to redact (`[██████]`).
 */
export function buildRedactedPrompt(fact, seed = 101) {
  const rand = mulberry32(seed);
  const rawText = String(fact?.text || "").replace(/\s+/g, " ").trim();
  if (!rawText) {
    return {
      factNumber: fact?.number || 1,
      factTitle: fact?.title || "Факт",
      beforeText: "В этом учебнике написано, что ",
      hiddenWord: "мел",
      afterText: " помогает решать задачи!",
      fullText: "В этом учебнике написано, что мел помогает решать задачи!",
      blanksCount: 1,
    };
  }

  // Split into sentences and pick a crisp 1–2 sentence excerpt (~90..220 chars)
  const sentences = rawText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 24);

  let excerpt = rawText;
  if (sentences.length > 0) {
    // Score sentences by having interesting nouns/numbers
    const pickedIdx = Math.floor(rand() * Math.min(sentences.length, 3));
    excerpt = sentences[pickedIdx];
    if (excerpt.length < 115 && pickedIdx + 1 < sentences.length) {
      const combined = `${excerpt} ${sentences[pickedIdx + 1]}`;
      if (combined.length <= 245) excerpt = combined;
    }
    if (excerpt.length > 245) {
      excerpt = `${excerpt.slice(0, 238).replace(/\s+\S*$/, "")}…`;
    }
  } else if (excerpt.length > 245) {
    excerpt = `${excerpt.slice(0, 238).replace(/\s+\S*$/, "")}…`;
  }

  // Find candidate words (length >= 4, or interesting numeric tokens like "78%" or "-183 °C")
  const tokenRe = /([−–-]?\d+(?:[.,]\d+)?(?:\s?(?:%|°C|°F|км\/с|раз|лет|млн|млрд))?|[А-Яа-яЁёA-Za-z][А-Яа-яЁёA-Za-z-]{3,})/g;
  const candidates = [];
  let m;
  while ((m = tokenRe.exec(excerpt)) !== null) {
    const word = m[0];
    const start = m.index;
    const end = start + word.length;
    const lower = word.toLowerCase();
    // Skip very start of sentence (too obvious or awkward) and stop words
    if (start < 6 || STOP_WORDS.has(lower)) continue;

    let score = 1;
    if (/\d/.test(word)) score += 3.2; // numbers / percentages are super fun to guess!
    if (word.length >= 6 && word.length <= 13) score += 2.2;
    if (word.length >= 9) score += 0.9;
    // Slight preference for words in the second half of the sentence (better punchline!)
    if (start > excerpt.length * 0.35) score += 1.4;
    if (start > excerpt.length * 0.62) score += 0.8;
    candidates.push({ word, start, end, score });
  }

  let chosen = null;
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    const topK = candidates.slice(0, Math.min(5, candidates.length));
    chosen = topK[Math.floor(rand() * topK.length)];
  }

  if (!chosen) {
    const words = excerpt.split(" ");
    const idx = Math.max(1, Math.min(words.length - 1, Math.floor(words.length * 0.65)));
    const w = words[idx].replace(/[.,!?;:«»"()]+$/g, "");
    const pos = excerpt.indexOf(w);
    chosen = { word: w, start: pos, end: pos + w.length };
  }

  // Optionally expand to a 2-word phrase (~35% chance) if preceded by a juicy adjective
  let start = chosen.start;
  let end = chosen.end;
  let hiddenWord = chosen.word;

  if (rand() < 0.32 && !/\d/.test(hiddenWord)) {
    const beforeSlice = excerpt.slice(0, start);
    const prevMatch = beforeSlice.match(/([А-Яа-яЁёA-Za-z]{4,12})\s+$/);
    if (prevMatch && !STOP_WORDS.has(prevMatch[1].toLowerCase()) && start - prevMatch[0].length > 5) {
      start = start - prevMatch[0].length;
      hiddenWord = excerpt.slice(start, end);
    }
  }

  return {
    factNumber: fact?.number || 1,
    factTitle: fact?.title || "",
    beforeText: excerpt.slice(0, start),
    hiddenWord,
    afterText: excerpt.slice(end),
    fullText: excerpt,
    blanksCount: hiddenWord.split(/\s+/).length,
  };
}

/**
 * Generates an array of deterministic Redacted rounds from a textbook.
 */
export function buildRedactedSchedule(book, totalRounds = 5, seed = Date.now()) {
  const facts = Array.isArray(book?.facts) ? book.facts : [];
  const count = Math.max(1, Math.min(12, Number(totalRounds) || 5, facts.length || 1));
  const rand = mulberry32(seed);
  const indices = facts.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const picked = indices.slice(0, count);
  return {
    bookId: book?.id || "chemistry",
    bookTitle: book?.title || "Учебник",
    totalRounds: picked.length,
    rounds: picked.map((fIdx, rIdx) => {
      const fact = facts[fIdx];
      const rSeed = ((seed + (rIdx + 1) * 7919) >>> 0);
      return {
        roundNumber: rIdx + 1,
        seed: rSeed,
        ...buildRedactedPrompt(fact, rSeed),
      };
    }),
  };
}

/**
 * Normalizes text for fuzzy comparison against the true redacted word/phrase.
 */
function normalizeAnswer(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^а-яa-z0-9]+/g, " ")
    .trim();
}

export function isCloseToTruth(guess, truth) {
  const g = normalizeAnswer(guess);
  const t = normalizeAnswer(truth);
  if (!g || !t) return false;
  if (g === t) return true;
  // Prefix / stem match for Russian inflections (e.g. "кислорода" vs "кислород")
  if (g.length >= 4 && t.length >= 4) {
    const minLen = Math.min(g.length, t.length);
    const stemLen = Math.max(4, Math.floor(minLen * 0.78));
    if (g.slice(0, stemLen) === t.slice(0, stemLen)) return true;
  }
  // Exact numeric core match (e.g. "78" matches "78%")
  const gNum = g.match(/-?\d+(?:[.,]\d+)?/);
  const tNum = t.match(/-?\d+(?:[.,]\d+)?/);
  if (gNum && tNum && gNum[0] === tNum[0]) return true;
  return false;
}

// Hilarious school-themed AI classmate fakes for solo / small-room play!
const BOT_FAKES_RU = [
  "бутерброд с колбасой",
  "домашка по химии",
  "школьный мел",
  "компот из столовой",
  "кот директора",
  "понедельник утром",
  "магнитный бублик",
  "энергия перемены",
  "сосед по парте",
  "спрятанная шпаргалка",
  "космический пельмень",
  "банка варенья",
  "сломанный циркуль",
  "таинственный троечник",
  "42 процента удачи",
  "жидкий оптимизм",
  "забытая сменка",
  "горячий чай",
  "невидимый ластик",
  "пять минут до звонка",
];

const BOT_FAKES_EN = [
  "cafeteria mystery soup",
  "homework excuses",
  "lucky classroom chalk",
  "Monday morning naps",
  "the principal's cat",
  "cosmic potato",
  "secret cheat sheet",
  "recess energy",
  "42% pure chaos",
  "liquid caffeine",
  "forgotten gym shoes",
  "invisible eraser",
  "pop quiz panic",
  "a runaway hamster",
  "extra credit points",
  "squeaky chalkboard",
];

export function generateBotRedactedGuess(round, botIndex, lang = "ru") {
  const truth = String(round?.hiddenWord || "");
  // If hidden word is numeric, sometimes bots guess a funny plausible number!
  const numMatch = truth.match(/(\d+)/);
  if (numMatch && Math.random() < 0.55) {
    const base = Number(numMatch[1]);
    const offsets = [-15, -7, -3, 4, 11, 25, 99];
    const delta = offsets[(botIndex + Math.floor(Math.random() * offsets.length)) % offsets.length];
    const fakeNum = Math.max(1, base + delta);
    return truth.replace(numMatch[1], String(fakeNum));
  }
  // Occasionally (~20%) a clever bot actually nails the real word!
  if (Math.random() < 0.20) {
    return truth;
  }
  const pool = lang === "en" ? BOT_FAKES_EN : BOT_FAKES_RU;
  return pool[(botIndex * 3 + Math.floor(Math.random() * pool.length)) % pool.length];
}
