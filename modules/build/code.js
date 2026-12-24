// Код билда PW-Герой-XXXXXXXX: поиск в тексте. Без зависимостей.
// Имя героя — только подсказка для людей, серверу уходит PW-XXXXXXXX (pw-api objects/buildShare.js);
// код без имени тоже годится.
// Знаки — без гласных и похожих (0/O, 1/I/L).
const CHARS = '2-9BCDFGHJKMNPQRSTVWXZ';
const IN_TEXT = new RegExp(`(?<![\\p{L}\\p{N}_-])PW-(?:([\\p{L}\\p{N}._'’]{1,40})-)?([${CHARS}]{8})(?![\\p{L}\\p{N}_-])`, 'giu');
const BARE = new RegExp(`^[${CHARS}]{8}$`, 'i');

// Имя героя внутри кода: без пробелов и дефисов, иначе код порвётся
const nameInCode = (name) => String(name ?? '').trim().replace(/[^\p{L}\p{N}.'’]+/gu, '_').slice(0, 40);

export function buildCodeWithHero(code, heroName) {
  const name = nameInCode(heroName);
  return name ? code.replace(/^PW-/, () => `PW-${name}-`) : code;
}

export const sameHeroName = (a, b) => nameInCode(a).toLowerCase() === nameInCode(b).toLowerCase();

// Текст по частям: [{ text } | { code: 'PW-XXXXXXXX', hero: имя из кода или '' }]
export function splitBuildCodes(text) {
  const source = String(text ?? '');
  const parts = [];
  let at = 0;
  for (const match of source.matchAll(IN_TEXT)) {
    if (match.index > at) parts.push({ text: source.slice(at, match.index) });
    parts.push({ code: `PW-${match[2].toUpperCase()}`, hero: match[1] || '' });
    at = match.index + match[0].length;
  }
  if (at < source.length || !parts.length) parts.push({ text: source.slice(at) });
  return parts;
}

// Сообщение, в котором только код билда (кнопка «Отправить в чат»), иначе ''
export function onlyBuildCode(text) {
  const parts = splitBuildCodes(String(text ?? '').trim());
  return parts.length === 1 ? parts[0].code || '' : '';
}

// Код из того, что вставил игрок: сам код, код без «PW-» или всё сообщение из чата. Нет кода — ''
export function findBuildCode(text) {
  const source = String(text ?? '').trim();
  if (BARE.test(source)) return `PW-${source.toUpperCase()}`;
  return splitBuildCodes(source).find((part) => part.code)?.code || '';
}
