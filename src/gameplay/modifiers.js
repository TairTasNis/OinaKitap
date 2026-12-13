/**
 * Все 14 модификаторов раундов OinaKitap и точные шансы выпадения по раундам 1..7.
 */

export const TOTAL_ROUNDS = 7;

// Шанс появления модификатора по номеру раунда (1..7):
// Раунд 1: 0%, Раунд 2: 20%, Раунд 3: 40%, Раунд 4: 60%, Раунд 5: 80%, Раунд 6: 100%, Раунд 7: 100%
export const MODIFIER_CHANCE_BY_ROUND = {
  1: 0.0,
  2: 0.2,
  3: 0.4,
  4: 0.6,
  5: 0.8,
  6: 1.0,
  7: 1.0,
};

export const MODIFIERS = {
  fast_reading: {
    id: "fast_reading",
    name: "Быстрое чтение",
    shortDesc: "Время на чтение сокращается вдвое",
  },
  double_points: {
    id: "double_points",
    name: "Двойные баллы",
    shortDesc: "Двойные баллы за правильный ответ",
  },
  fast_quiz: {
    id: "fast_quiz",
    name: "Блиц-тест",
    shortDesc: "Время на тест сокращается вдвое",
  },
  no_cheat: {
    id: "no_cheat",
    name: "Без списывания",
    shortDesc: "Списать в этом раунде нельзя",
  },
  double_snitch: {
    id: "double_snitch",
    name: "Двойной донос",
    shortDesc: "Донос за списывание даёт вдвое больше (×4)",
  },
  double_penalty: {
    id: "double_penalty",
    name: "Жёсткий штраф",
    shortDesc: "Штраф за ложный донос увеличен вдвое (−40)",
  },
  no_look_fast: {
    id: "no_look_fast",
    name: "Безнаказанность",
    shortDesc: "«Осмотреться» отключено, но время на ответы сильно урезано",
  },
  coffee_stain: {
    id: "coffee_stain",
    name: "Пролитый кофе",
    shortDesc: "Клякса на странице закрывает пару слов (в шпаргалке чисто!)",
  },
  lights_out: {
    id: "lights_out",
    name: "Выключили свет",
    shortDesc: "Страница тёмная — текст видно лишь в круге фонарика",
  },
  no_vowels: {
    id: "no_vowels",
    name: "Пропали гласные",
    shortDesc: "Текст факта без гласных букв",
  },
  mistake_penalty: {
    id: "mistake_penalty",
    name: "Цена ошибки",
    shortDesc: "За неверный ответ очки списываются в минус (−40)",
  },
  underdog_help: {
    id: "underdog_help",
    name: "Помощь отстающим",
    shortDesc: "Последнее место получает ×2 очков, а лидер — половину",
  },
  streak_bonus: {
    id: "streak_bonus",
    name: "Серия",
    shortDesc: "Все ответы верны без списывания → +150 очков сверху!",
  },
  mystery_bag: {
    id: "mystery_bag",
    name: "Кот в мешке",
    shortDesc: "Очки за этот раунд скрыты до конца игры",
  },
};

export const MODIFIER_LIST = Object.values(MODIFIERS);

export function getModifierById(id) {
  return id && MODIFIERS[id] ? MODIFIERS[id] : null;
}

/**
 * Выбирает случайный модификатор для указанного номера раунда (1..7)
 * с учётом точных шансов (0%, 20%, 40%, 60%, 80%, 100%, 100%).
 * Гарантирует, что один и тот же модификатор не выпадет повторно за игру:
 * если все уникальные модификаторы уже использованы, возвращает null.
 */
export function rollModifierForRound(roundNumber, usedModifierIds = []) {
  const chance = MODIFIER_CHANCE_BY_ROUND[roundNumber] ?? 1.0;
  if (chance <= 0 || Math.random() >= chance) return null;

  const usedSet = usedModifierIds instanceof Set ? usedModifierIds : new Set(usedModifierIds);
  const unused = MODIFIER_LIST.filter((m) => !usedSet.has(m.id));
  if (unused.length === 0) return null;

  const pick = unused[Math.floor(Math.random() * unused.length)];
  return pick ? pick.id : null;
}

/**
 * Детерминированно гарантирует, что в расписании раундов нет повторяющихся модификаторов.
 */
export function deduplicateRoundModifiers(rounds) {
  if (!Array.isArray(rounds)) return [];
  const seen = new Set();
  return rounds.map((round) => {
    if (!round || typeof round !== "object") return round;
    const modId = round.modifierId && MODIFIERS[round.modifierId] ? round.modifierId : null;
    if (!modId || seen.has(modId)) {
      return { ...round, modifierId: null };
    }
    seen.add(modId);
    return { ...round, modifierId: modId };
  });
}

/**
 * Преобразует текст факта для модификатора «Пропали гласные»:
 * убирает русские и латинские гласные внутри длинных слов (оставляя короткие предлоги читаемыми).
 */
export function stripVowelsFromText(text) {
  return String(text || "").replace(/[А-Яа-яЁё]+/g, (word) => {
    if (word.length <= 1) return word;
    const stripped = word.replace(/[аеёиоуыэюяАЕЁИОУЫЭЮЯ]/g, "");
    return stripped.length > 0 ? stripped : word[0];
  });
}
