// Сетка билда: места подряд сверху вниз, верхний ряд — старший уровень, нижний — I. Место 0 — левое верхнее.
// Размер сетки задаёт бэкенд (build/wire.js), до его ответа — 6 рядов по 6. Панель активных — 24 слота: в ней
// номер места поля + 1, со знаком минус — включён смарткаст.

const BASE = 6;
const MAX = 8;

export let COLUMNS = BASE;
export let LEVELS = BASE;
export let SLOTS = BASE * BASE;
export const ACTIVE_SLOTS = 24;

const gridSide = (value) => Math.max(BASE, Math.min(MAX, Math.trunc(Number(value)) || BASE));

export function setGridSize(columns = BASE, levels = BASE) {
  COLUMNS = gridSide(columns);
  LEVELS = gridSide(levels);
  SLOTS = COLUMNS * LEVELS;
  // стили поля и картинки билда (main.css)
  const style = globalThis.document?.documentElement?.style;
  style?.setProperty('--build-columns', COLUMNS);
  style?.setProperty('--build-rows', LEVELS);
}

// номер уровня римскими цифрами, как на кнопках рядов
export const roman = (level) => ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][level] ?? String(level);

export const emptyBody = () => new Array(SLOTS).fill(null);
export const emptyActive = () => new Array(ACTIVE_SLOTS).fill(0);

// уровень ряда места: нижний ряд — 1
export const levelOfSlot = (slot) => LEVELS - Math.floor(Number(slot) / COLUMNS);

// место есть в сетке любого размера: первые шесть столбцов (больше — пропадут, если сетку уменьшат)
export const inBaseColumns = (slot) => Number(slot) % COLUMNS < BASE;

// места ряда уровня слева направо
export function rowSlots(level) {
  const start = (LEVELS - Number(level)) * COLUMNS;
  return Array.from({ length: COLUMNS }, (_, column) => start + column);
}

// Первый пустой слот ряда таланта: справа налево (сеты) или слева направо (клик, превью таланта)
export function firstEmptySlot(body, level, fromLeft = false) {
  const lvl = Number(level);
  if (!(lvl >= 1 && lvl <= LEVELS)) return -1;
  const slots = rowSlots(lvl);
  if (!fromLeft) slots.reverse();
  return slots.find((slot) => !body[slot]) ?? -1;
}

// номер слота поля, на который ссылается элемент панели активных (-1 — пусто)
export const activeTarget = (item) => Math.abs(Number(item) || 0) - 1;

// элемент панели, ссылающийся на слот поля, или -1
export const activeIndexOf = (active, slot) => active.findIndex((item) => activeTarget(item) === slot);

export const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
