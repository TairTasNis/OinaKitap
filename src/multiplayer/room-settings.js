import { MODIFIER_LIST, MODIFIER_CHANCE_BY_ROUND, TOTAL_ROUNDS } from "../gameplay/modifiers.js";

export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 15;

export function getDefaultRoundChances() {
  const out = [];
  for (let r = 1; r <= MAX_ROUNDS; r++) {
    const base = MODIFIER_CHANCE_BY_ROUND[r];
    out.push(Math.round((base !== undefined ? base : 1.0) * 100));
  }
  return out;
}

export function createDefaultRoomSettings() {
  const modifierEnabled = {};
  const modifierWeights = {};
  for (const m of MODIFIER_LIST) {
    modifierEnabled[m.id] = true;
    modifierWeights[m.id] = 100; // относительный вес (10..200%, шаг 25 или 10)
  }
  return {
    gameMode: "classic", // 'classic' | 'redacted'
    totalRounds: TOTAL_ROUNDS,
    doubleReadingTime: false,
    doubleAnswerTime: false,
    allowCheating: true,
    roundModifierChances: getDefaultRoundChances(),
    modifierEnabled,
    modifierWeights,
  };
}

export function normalizeRoomSettings(raw) {
  const def = createDefaultRoomSettings();
  if (!raw || typeof raw !== "object") return def;

  const totalRounds = Math.max(
    MIN_ROUNDS,
    Math.min(MAX_ROUNDS, Math.round(Number(raw.totalRounds) || def.totalRounds))
  );

  const rawChances = Array.isArray(raw.roundModifierChances)
    ? raw.roundModifierChances
    : raw.roundModifierChances && typeof raw.roundModifierChances === "object"
    ? Object.keys(raw.roundModifierChances)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => raw.roundModifierChances[k])
    : [];

  const roundModifierChances = def.roundModifierChances.map((fallbackVal, idx) => {
    const v = rawChances[idx];
    if (v === undefined || v === null || Number.isNaN(Number(v))) return fallbackVal;
    return Math.max(0, Math.min(100, Math.round(Number(v))));
  });

  const modifierEnabled = {};
  const modifierWeights = {};
  for (const m of MODIFIER_LIST) {
    const enRaw = raw.modifierEnabled?.[m.id];
    modifierEnabled[m.id] = enRaw === undefined ? true : Boolean(enRaw);
    const wRaw = raw.modifierWeights?.[m.id];
    modifierWeights[m.id] =
      wRaw === undefined || wRaw === null || Number.isNaN(Number(wRaw))
        ? 100
        : Math.max(0, Math.min(200, Math.round(Number(wRaw))));
  }

  return {
    gameMode: raw.gameMode === "redacted" ? "redacted" : "classic",
    totalRounds,
    doubleReadingTime: Boolean(raw.doubleReadingTime),
    doubleAnswerTime: Boolean(raw.doubleAnswerTime),
    allowCheating: raw.allowCheating === undefined ? true : Boolean(raw.allowCheating),
    roundModifierChances,
    modifierEnabled,
    modifierWeights,
  };
}

export function countEnabledModifiers(settings) {
  const norm = normalizeRoomSettings(settings);
  let count = 0;
  for (const m of MODIFIER_LIST) {
    if (norm.modifierEnabled[m.id] && (norm.modifierWeights[m.id] ?? 100) > 0) {
      count++;
    }
  }
  return count;
}
