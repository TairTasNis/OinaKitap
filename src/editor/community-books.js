import { ref, get, set, onValue } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-database.js";
import { db } from "../multiplayer/firebase-client.js";
import { registerCommunityBookInCache } from "../gameplay/books-repository.js";

const communityBooksMap = new Map();
const communityCoversMap = new Map();
const subscribers = new Set();
let rtdbListening = false;

export const COVER_THEMES = [
  { id: "emerald", name: "Изумруд", bgA: "#16382b", bgB: "#0f261d", accent: "#a9f2b8" },
  { id: "crimson", name: "Бордо", bgA: "#4a1b1d", bgB: "#2d0f11", accent: "#f6c992" },
  { id: "indigo", name: "Индиго", bgA: "#18244a", bgB: "#0e1530", accent: "#c5d8ff" },
  { id: "amber", name: "Янтарь", bgA: "#4a3316", bgB: "#2e1e0c", accent: "#fae086" },
  { id: "plum", name: "Слива", bgA: "#3a1e48", bgB: "#23112d", accent: "#e4c2ff" },
  { id: "slate", name: "Графит", bgA: "#243038", bgB: "#151d22", accent: "#d4e6ef" },
];

export function getCoverTheme(themeId) {
  return COVER_THEMES.find((t) => t.id === themeId) || COVER_THEMES[0];
}

export function createCommunityCoverCanvas(book) {
  const theme = getCoverTheme(book?.coverTheme);
  const c = document.createElement("canvas");
  c.width = 480;
  c.height = 640;
  const ctx = c.getContext("2d");

  const g = ctx.createLinearGradient(0, 0, 480, 640);
  g.addColorStop(0, theme.bgA);
  g.addColorStop(1, theme.bgB);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 480, 640);

  // Subtle chalk-hatched cover texture
  ctx.strokeStyle = "rgba(255,255,255,0.045)";
  ctx.lineWidth = 2;
  for (let i = -640; i < 1120; i += 14) {
    ctx.beginPath();
    ctx.moveTo(i, 640);
    ctx.lineTo(i + 480, 0);
    ctx.stroke();
  }

  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 432, 592);
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(34, 34, 412, 572);
  ctx.globalAlpha = 1;

  ctx.fillStyle = theme.accent;
  ctx.font = 'italic 22px Georgia, "Times New Roman", serif';
  ctx.textAlign = "center";
  ctx.fillText("УЧЕБНИК СООБЩЕСТВА", 240, 88);

  // Wrapped book title
  const words = String(book?.title || "Без названия").split(/\s+/);
  const lines = [];
  let cur = "";
  ctx.font = '700 40px Georgia, "Times New Roman", serif';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(cand).width > 370 && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = cand;
    }
  }
  if (cur) lines.push(cur);
  const shown = lines.slice(0, 4);
  ctx.fillStyle = "#faf6ea";
  const startY = 260 - (shown.length - 1) * 26;
  shown.forEach((ln, idx) => ctx.fillText(ln, 240, startY + idx * 52));

  // Decorative emblem
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(120, 446);
  ctx.lineTo(360, 446);
  ctx.stroke();

  ctx.fillStyle = "rgba(248, 244, 232, 0.85)";
  ctx.font = 'italic 24px Georgia, "Times New Roman", serif';
  ctx.fillText(`Автор: ${(book?.author || "Игрок").slice(0, 22)}`, 240, 496);

  const fCount = Array.isArray(book?.facts) ? book.facts.length : 0;
  ctx.fillStyle = theme.accent;
  ctx.font = '600 22px Georgia, "Times New Roman", serif';
  ctx.fillText(`${fCount} фактов`, 240, 542);

  return c;
}

export function normalizeCommunityBook(id, raw) {
  if (!raw || typeof raw !== "object") return null;
  const rawFacts = Array.isArray(raw.facts)
    ? raw.facts.filter(Boolean)
    : raw.facts && typeof raw.facts === "object"
    ? Object.values(raw.facts).filter(Boolean)
    : [];

  const facts = rawFacts.map((f, idx) => {
    const rawQs = Array.isArray(f.questions)
      ? f.questions.filter(Boolean)
      : f.questions && typeof f.questions === "object"
      ? Object.values(f.questions).filter(Boolean)
      : [];

    return {
      id: f.id || `${id}_f${idx + 1}`,
      number: typeof f.number === "number" ? f.number : idx + 1,
      title: String(f.title || `Факт №${idx + 1}`).trim(),
      text: String(f.text || "").trim(),
      questions: rawQs.map((q, qi) => {
        const optsRaw = Array.isArray(q.options)
          ? q.options
          : q.options && typeof q.options === "object"
          ? [q.options[0], q.options[1], q.options[2], q.options[3]]
          : ["", "", "", ""];
        return {
          id: q.id || `${id}_f${idx + 1}_q${qi + 1}`,
          prompt: String(q.prompt || "").trim(),
          options: [0, 1, 2, 3].map((k) => String(optsRaw[k] || "").trim()),
          correctIndex: Math.max(0, Math.min(3, Math.round(Number(q.correctIndex) || 0))),
          isTrap: Boolean(q.isTrap),
          points: Math.max(10, Math.min(1000, Math.round(Number(q.points) || 100))),
          timeSec: Math.max(5, Math.min(120, Math.round(Number(q.timeSec) || 20))),
        };
      }),
    };
  });

  return {
    id: raw.id || id,
    isCommunity: true,
    title: String(raw.title || "Учебник сообщества").trim().slice(0, 64),
    shortTitle: String(raw.title || "Учебник").trim().slice(0, 26),
    author: String(raw.author || "Автор").trim().slice(0, 28),
    description: String(raw.description || "").trim().slice(0, 280),
    readingSpeedWpm: Math.max(80, Math.min(500, Math.round(Number(raw.readingSpeedWpm) || 250))),
    coverTheme: raw.coverTheme || "emerald",
    createdAt: Number(raw.createdAt) || Date.now(),
    factCount: facts.length,
    facts,
  };
}

function notifySubscribers() {
  const list = getCommunityBooksList();
  for (const cb of subscribers) {
    try {
      cb(list, communityCoversMap);
    } catch (e) {
      console.error(e);
    }
  }
}

export function getCommunityBooksList() {
  return Array.from(communityBooksMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export function getCommunityBookById(id) {
  return communityBooksMap.get(id) || null;
}

export function getCommunityCover(id) {
  return communityCoversMap.get(id) || null;
}

function ingestBook(book) {
  if (!book || !book.id) return;
  communityBooksMap.set(book.id, book);
  communityCoversMap.set(book.id, createCommunityCoverCanvas(book));
  registerCommunityBookInCache(book);
}

export function subscribeCommunityBooks(cb) {
  if (typeof cb === "function") subscribers.add(cb);

  if (!rtdbListening) {
    rtdbListening = true;
    try {
      const booksRef = ref(db, "communityBooks");
      onValue(
        booksRef,
        (snap) => {
          communityBooksMap.clear();
          const val = snap.val();
          if (val && typeof val === "object") {
            for (const [id, raw] of Object.entries(val)) {
              const norm = normalizeCommunityBook(id, raw);
              if (norm && norm.facts.length > 0) {
                ingestBook(norm);
              }
            }
          }
          notifySubscribers();
        },
        (err) => {
          console.warn("Community books listener warning:", err);
        }
      );
    } catch (err) {
      console.warn("Community books init fallback:", err);
    }
  } else if (typeof cb === "function") {
    cb(getCommunityBooksList(), communityCoversMap);
  }

  return () => subscribers.delete(cb);
}

export async function fetchCommunityBookById(bookId) {
  if (communityBooksMap.has(bookId)) return communityBooksMap.get(bookId);
  try {
    const snap = await get(ref(db, `communityBooks/${bookId}`));
    if (snap.exists()) {
      const norm = normalizeCommunityBook(bookId, snap.val());
      if (norm) {
        ingestBook(norm);
        notifySubscribers();
        return norm;
      }
    }
  } catch (err) {
    console.warn("fetchCommunityBookById error:", err);
  }
  return null;
}

export async function publishCommunityBook(draft) {
  const rand = Math.random().toString(36).slice(2, 8);
  const id = `comm_${Date.now().toString(36)}_${rand}`;
  const normalized = normalizeCommunityBook(id, { ...draft, id, createdAt: Date.now() });
  if (!normalized || normalized.facts.length === 0) {
    return { ok: false, error: "Добавьте хотя бы один факт с вопросом" };
  }

  // Register locally immediately so UI feels instant even on slow connections
  ingestBook(normalized);
  notifySubscribers();

  try {
    await set(ref(db, `communityBooks/${id}`), normalized);
    return { ok: true, book: normalized };
  } catch (err) {
    console.error("Failed to publish community book:", err);
    return { ok: false, error: "Ошибка сохранения в Firebase, проверьте соединение" };
  }
}
