// Билд на границе лаунчера и бэкенда. Внутри лаунчера билд — места подряд сверху вниз (grid.js), а бэкенд
// отдаёт его рядами: body — ряды, ряд 0 — уровень I; active — 0 или [ряд, столбец, смарткаст 0|1].
// Отсюда же лаунчер узнаёт размер сетки. Бэкенд без рядов отдаёт прежние 36 мест — тогда и правки идут так.

import { COLUMNS, LEVELS, setGridSize } from './grid.js';

let serverRows = false;

const isRows = (body) => Array.isArray(body) && body.length > 0 && body.every(Array.isArray);

const toFlat = (rows) => rows.slice().reverse().flat();
const toRows = (body) => Array.from({ length: LEVELS }, (_, row) => body.slice((LEVELS - 1 - row) * COLUMNS, (LEVELS - row) * COLUMNS));

const toPosition = (cell) => (Array.isArray(cell) ? ((LEVELS - 1 - cell[0]) * COLUMNS + cell[1] + 1) * (cell[2] ? -1 : 1) : cell);
const toCell = (position) => {
  const place = Math.abs(position) - 1;
  return position ? [LEVELS - 1 - Math.floor(place / COLUMNS), place % COLUMNS, position < 0 ? 1 : 0] : 0;
};

export function encodeBuild(method, data) {
  const request = { ...(data || {}), grid: 1 };
  if (method === 'optimisticLayout' && serverRows) {
    request.body = toRows(request.body);
    request.active = request.active.map(toCell);
  }
  return request;
}

// билд ответа: тело рядами -> места, вместе с панелью
function decode(build) {
  if (!isRows(build?.body)) return build;
  return { ...build, body: toFlat(build.body), ...(Array.isArray(build.active) && { active: build.active.map(toPosition) }) };
}

export function decodeBuild(method, response) {
  if (!response || typeof response !== 'object') return response;
  // тренировка: ответ уходит в игру как есть (voiceGameBridge.js)
  if (method === 'trainingBuild') return response;
  const body = method === 'get' ? response : response.body;
  if (isRows(body)) {
    serverRows = true;
    setGridSize(body[0].length, body.length);
  } else if (method === 'data' && Array.isArray(body)) {
    serverRows = false;
    setGridSize();
  }
  if (method === 'get') return isRows(body) ? toFlat(body) : response;
  if (method === 'my' && Array.isArray(response)) return response.map(decode);
  const result = decode(response);
  return result.rollback ? { ...result, rollback: decode(result.rollback) } : result;
}
