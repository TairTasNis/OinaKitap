import { getUiLang } from "../shared/i18n.js";

export const SKIN_COLORS = [
  { id: "crimson", name: "Алый", nameEn: "Crimson", hex: "#c43e3a" },
  { id: "cobalt", name: "Синий", nameEn: "Cobalt", hex: "#2e6fa8" },
  { id: "emerald", name: "Изумрудный", nameEn: "Emerald", hex: "#2e8555" },
  { id: "amber", name: "Янтарный", nameEn: "Amber", hex: "#d48c28" },
  { id: "violet", name: "Фиолетовый", nameEn: "Violet", hex: "#7a449e" },
  { id: "teal", name: "Бирюзовый", nameEn: "Teal", hex: "#2b8c8c" },
  { id: "rose", name: "Розовый", nameEn: "Rose", hex: "#c45a8a" },
  { id: "charcoal", name: "Графит", nameEn: "Charcoal", hex: "#4a4038" },
];

export const SKIN_SHAPES = [
  { id: "circle", name: "Круг", nameEn: "Circle" },
  { id: "square", name: "Квадрат", nameEn: "Square" },
  { id: "triangle", name: "Треугольник", nameEn: "Triangle" },
  { id: "diamond", name: "Ромб", nameEn: "Diamond" },
  { id: "star", name: "Звезда", nameEn: "Star" },
  { id: "hexagon", name: "Шестиугольник", nameEn: "Hexagon" },
];

export function getColorName(hex) {
  const c = SKIN_COLORS.find((item) => item.hex === hex) || SKIN_COLORS[0];
  return getUiLang() === "en" ? c.nameEn : c.name;
}

export function getShapeName(id) {
  const s = SKIN_SHAPES.find((item) => item.id === id) || SKIN_SHAPES[0];
  return getUiLang() === "en" ? s.nameEn : s.name;
}

export function isSkinTaken(playersMap, selfId, color, shape) {
  if (!playersMap) return false;
  for (const [pid, p] of Object.entries(playersMap)) {
    if (!p || pid === selfId) continue;
    if (p.color === color && p.shape === shape) return true;
  }
  return false;
}

export function findFirstFreeSkin(playersMap, selfId) {
  for (const s of SKIN_SHAPES) {
    for (const c of SKIN_COLORS) {
      if (!isSkinTaken(playersMap, selfId, c.hex, s.id)) {
        return { color: c.hex, shape: s.id };
      }
    }
  }
  return { color: SKIN_COLORS[0].hex, shape: SKIN_SHAPES[0].id };
}
