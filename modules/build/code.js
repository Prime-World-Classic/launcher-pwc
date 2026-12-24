// Код билда PW-XXXXXXXX (pw-api objects/buildShare.js): поиск в тексте. Без зависимостей.
// Знаки — без гласных и похожих (0/O, 1/I/L).
const CHARS = '2-9BCDFGHJKMNPQRSTVWXZ';
const IN_TEXT = new RegExp(`(?<![\\p{L}\\p{N}_-])PW-[${CHARS}]{8}(?![\\p{L}\\p{N}_-])`, 'giu');
const BARE = new RegExp(`^[${CHARS}]{8}$`, 'i');

// Текст по частям: [{ text } | { code }]
export function splitBuildCodes(text) {
  const source = String(text ?? '');
  const parts = [];
  let at = 0;
  for (const match of source.matchAll(IN_TEXT)) {
    if (match.index > at) parts.push({ text: source.slice(at, match.index) });
    parts.push({ code: match[0].toUpperCase() });
    at = match.index + match[0].length;
  }
  if (at < source.length || !parts.length) parts.push({ text: source.slice(at) });
  return parts;
}

// Код из того, что вставил игрок: сам код, код без «PW-» или всё сообщение из чата. Нет кода — ''
export function findBuildCode(text) {
  const source = String(text ?? '').trim();
  if (BARE.test(source)) return `PW-${source.toUpperCase()}`;
  return splitBuildCodes(source).find((part) => part.code)?.code || '';
}
