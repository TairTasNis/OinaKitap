export const SKIN_COLORS = [
  { id: "crimson", name: "Алый", hex: "#c43e3a" },
  { id: "cobalt", name: "Синий", hex: "#2e6fa8" },
  { id: "emerald", name: "Изумрудный", hex: "#2e8555" },
  { id: "amber", name: "Янтарный", hex: "#d48c28" },
  { id: "violet", name: "Фиолетовый", hex: "#7a449e" },
  { id: "teal", name: "Бирюзовый", hex: "#2b8c8c" },
  { id: "rose", name: "Розовый", hex: "#c45a8a" },
  { id: "charcoal", name: "Графит", hex: "#4a4038" },
];

export const SKIN_SHAPES = [
  { id: "circle", name: "Круг" },
  { id: "square", name: "Квадрат" },
  { id: "triangle", name: "Треугольник" },
  { id: "diamond", name: "Ромб" },
  { id: "star", name: "Звезда" },
  { id: "hexagon", name: "Шестиугольник" },
];

export function getColorName(hex) {
  return SKIN_COLORS.find((c) => c.hex === hex)?.name || "Алый";
}

export function getShapeName(id) {
  return SKIN_SHAPES.find((s) => s.id === id)?.name || "Круг";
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
