// Astra в окне героя: подсказывает по билду и сама его правит (просьбы владельца 10.11:
// «подсказывать по билдостроению», «Astra может сама перемещать билды»).
//
// Данные — сайт Astra: GET /api/astra/heroes/{id}/builds (HeroAdvisor::builds): по каждому ряду —
// какие таланты берут игроки с 8+ матчами и 52%+ побед на этом герое и доля (share, %). Номера
// талантов у сайта и лаунчера общие (id > 0 — обычный, id < 0 — классовый), тело билда — те же
// 36 клеток (ряд 0 = уровень VI).
//
// Astra стоит поверх окна и говорит сама, своим пузырём. Правит билд теми же методами редактора,
// что и игрок (place/remove/commit: проверка ряда и конфликтов, анимация, сохранение на сервер):
//   - один шаг сама: ставит недостающий талант «ядра» (берут 60%+) или меняет редкий (<10%) на
//     популярный в том же ряду; объявляет и ждёт 8 с «Отменить», после — «Вернуть как было»;
//   - не спорит с игроком: что он сам снял или чью правку отменил — на этом герое не трогает;
//     не больше 3 правок на героя за сессию и только когда игрок 6 с не трогал билд;
//   - «Собрать как у сильных» — весь билд разом, только по кнопке (и тоже можно вернуть).
// Разметка — только textContent (окно лаунчера имеет доступ к ПК игрока).

import { Lang } from '../lang.js';
import { Settings } from '../settings.js';
import { Stats } from '../stats.js';
import { CastleNAVBAR } from '../castleNavBar.js';

const CORE = 60; // «ядро»: берут 60%+ сильных игроков
const RARE = 10; // «редкий выбор»: меньше 10%
const GOOD = 40; // на что менять редкий: хотя бы 40%
const ROWS = 6;
const MAX_EDITS = 3;
const QUIET_MS = 6000; // игрок не трогал билд столько — можно говорить и править
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

const TEXT = {
  ru: {
    error: 'Не получилось достать статистику билдов. Попробую позже.',
    few: 'По этому герою в режиме «{m}» пока мало данных — подсказывать не буду, чтобы не ошибиться.',
    empty: 'Билд пустой. Сильные игроки начинают с «{list}». Собрать за тебя?',
    missing: 'Почти все сильные игроки берут «{t}» ({s}%, уровень {l}), а у тебя его нет.',
    rare: '«{t}» берут всего {s}% сильных игроков на этом герое.',
    rareNone: '«{t}» сильные игроки на этом герое почти не берут.',
    match: 'Твой билд совпадает с ядром сильных игроков. Отлично!',
    doAdd: 'Поставлю «{t}» ({s}%) в ряд {l}.',
    doSwap: 'Поменяю «{o}» на «{t}» ({s}%).',
    doRemove: 'Уберу «{o}».',
    cancelHint: 'Если против — «Отменить».',
    done: 'Готово! Если не понравится — верну как было.',
    doneAll: 'Собрала билд как у сильных игроков. Не нравится — верну.',
    doneSelf: 'Про сильных на этом герое данных мало — собрала сама: самые мощные таланты из твоей библиотеки под статы героя. Не нравится — верну.',
    askSelf: 'Данных о сильных на этом герое мало. Собрать самой — из твоих лучших талантов под статы героя?',
    undone: 'Вернула как было.',
    cancelled: 'Хорошо, этот талант не трогаю.',
    basis: '({n} сильных игроков, «{m}», {d} дн.)',
    cancel: 'Отменить',
    undo: 'Вернуть как было',
    compose: 'Собрать как у сильных',
    yes: 'Собери',
    no: 'Сам',
    ask: 'Собрать тебе билд как у сильных игроков на этом герое?',
    askWait: 'Секунду, смотрю билды сильных игроков…',
    tips: 'Подскажи',
    nope: 'Не надо',
    // билд по имени героя, без открытого окна (владелец 03.12: «чтобы могла билды сама собирать»)
    openHero: 'Открываю героя «{h}» — сейчас соберу билд!',
    whichHero: 'На какого героя собрать? Скажи, например: «собери билд на Крио».',
    openFail: 'Не получилось открыть героя «{h}». Открой его сам — и я соберу.',
  },
  en: {
    error: 'Could not load build statistics. I will try later.',
    few: 'Not enough data for this hero in “{m}” yet — I would rather not guess.',
    empty: 'The build is empty. Strong players start with “{list}”. Shall I build it for you?',
    missing: 'Almost all strong players take “{t}” ({s}%, level {l}), and you do not.',
    rare: 'Only {s}% of strong players take “{t}” on this hero.',
    rareNone: 'Strong players almost never take “{t}” on this hero.',
    match: 'Your build matches the core of strong players. Great!',
    doAdd: 'I will put “{t}” ({s}%) into row {l}.',
    doSwap: 'I will swap “{o}” for “{t}” ({s}%).',
    doRemove: 'I will remove “{o}”.',
    cancelHint: 'Press “Cancel” if you mind.',
    done: 'Done! If you do not like it, I will put it back.',
    doneAll: 'Built it like strong players do. Do not like it? I will put it back.',
    doneSelf: 'Little data on strong players here, so I built it myself: your strongest talents for this hero\'s stats. Do not like it? I will put it back.',
    askSelf: 'Little data on strong players for this hero. Shall I build it myself from your best talents?',
    undone: 'Put it back as it was.',
    cancelled: 'Okay, I will leave that talent alone.',
    basis: '({n} strong players, “{m}”, {d} days)',
    cancel: 'Cancel',
    undo: 'Put it back',
    compose: 'Build like the strong',
    yes: 'Build it',
    no: 'I will',
    ask: 'Shall I build this hero like strong players do?',
    askWait: 'One second, checking strong players builds…',
    tips: 'Give tips',
    nope: 'No thanks',
    openHero: 'Opening «{h}» — building now!',
    whichHero: 'Which hero? Say, for example: “build Krio”.',
    openFail: 'Could not open «{h}». Open the hero and I will build.',
  },
};

// ---------- чистая логика (тестируется без DOM) ----------

const rowSlots = (level) => { const s = (ROWS - level) * ROWS; return [s, s + 1, s + 2, s + 3, s + 4, s + 5]; };
const levelOf = (slot) => ROWS - Math.floor(slot / ROWS);

// Ответ сайта → Map id → { share, level, name }.
export function shareMap(data) {
  const m = new Map();
  for (const row of data?.rows || []) for (const t of row.talents || []) m.set(Number(t.id), { share: Number(t.share) || 0, level: Number(row.level) || 0, name: t.name || '' });
  return m;
}

// Конфликт таланта id с телом ids (кроме слота skip): info(id) → { conflict: [abs id…] }.
function conflicts(id, ids, info, skip = -1) {
  const c = info(id)?.conflict;
  if (!Array.isArray(c) || !c.length) return false;
  return ids.some((o, slot) => slot !== skip && o && (o > 0) === (id > 0) && c.some((x) => Math.abs(o) == x));
}

// Один следующий шаг правки: { kind: 'add'|'swap', id, slot, old? } или null.
// avoid — id, которые игрок не хочет (сам снял / отменил правку); main — слот главного таланта.
export function nextStep(data, ids, { main = -1, avoid = new Set(), info = () => ({}) } = {}) {
  if (data?.state !== 'ok') return null;
  const share = shareMap(data);
  const has = new Set(ids.filter(Boolean));
  const usable = (id) => !has.has(id) && !avoid.has(id) && info(id);
  // 1) нет таланта из ядра — ставим: в свободный слот ряда или вместо самого непопулярного
  const core = [...share.entries()].filter(([id, v]) => v.share >= CORE && usable(id)).sort((a, b) => b[1].share - a[1].share);
  for (const [id, v] of core) {
    const slots = rowSlots(v.level).filter((s) => s !== main);
    const free = slots.find((s) => !ids[s]);
    if (free !== undefined) { if (!conflicts(id, ids, info)) return { kind: 'add', id, slot: free }; continue; }
    const weakest = slots.filter((s) => !avoid.has(ids[s])).map((s) => [s, share.get(ids[s])?.share ?? 0]).sort((a, b) => a[1] - b[1])[0];
    if (weakest && weakest[1] < v.share - 20 && !conflicts(id, ids, info, weakest[0])) return { kind: 'swap', id, slot: weakest[0], old: ids[weakest[0]] };
  }
  // 2) редкий талант — меняем на популярный в том же ряду
  for (let slot = 0; slot < ids.length; slot++) {
    const old = ids[slot];
    if (!old || slot === main || avoid.has(old) || (share.get(old)?.share ?? 0) >= RARE) continue;
    const level = levelOf(slot);
    const best = [...share.entries()].filter(([id, v]) => v.level === level && v.share >= GOOD && usable(id) && !conflicts(id, ids, info, slot)).sort((a, b) => b[1].share - a[1].share)[0];
    if (best) return { kind: 'swap', id: best[0], slot, old };
  }
  return null;
}

// Весь билд «как у сильных»: в каждом ряду — самые частые таланты без конфликтов; главный — на месте.
export function compose(data, ids, { main = -1, info = () => ({}) } = {}) {
  if (data?.state !== 'ok') return null;
  const out = Array(ROWS * ROWS).fill(0);
  if (main >= 0) out[main] = ids[main];
  for (const row of data.rows || []) {
    const level = Number(row.level);
    const slots = rowSlots(level).filter((s) => s !== main);
    // классовые таланты героя, что уже стоят в этом ряду, остаются (их может не быть в статистике сайта)
    const own = slots.map((s) => Number(ids[s]) || 0).filter((id) => id < 0);
    const cands = [...own, ...(row.talents || []).map((t) => Number(t.id))].filter((id, i, all) => info(id) && !out.includes(id) && all.indexOf(id) === i);
    for (const id of cands) {
      const slot = slots.find((s) => !out[s]);
      if (slot === undefined) break;
      if (!conflicts(id, out, info)) out[slot] = id;
    }
  }
  return out;
}

// Данных о сильных игроках мало — собирает сама (владелец 03.12: «нужно, чтобы она сама принимала решение»):
// в каждом ряду — лучшие таланты из библиотеки игрока: по редкости (мощь таланта) и по статам героя
// (score — совпадение с галочками профиля), без конфликтов; что уже стоит — чуть в плюсе; главный — на месте.
// Классовые таланты героя (id < 0) — его собственные умения: ставятся первыми в свой ряд, библиотека
// добирает свободные клетки (иначе по «мощи» редкости их вытесняли оранжевые и билд оставался без умений героя).
const POWER = { 4: 53, 3: 47, 2: 43, 1: 36, 0: 45 }; // мощь первой заточки по редкости (build/talents.js)
const CLASS_FIRST = 1000;
export function composeSelf(pool, ids, { main = -1, info = () => ({}), score = () => 0 } = {}) {
  const out = Array(ROWS * ROWS).fill(0);
  if (main >= 0) out[main] = ids[main];
  for (let level = 1; level <= ROWS; level++) {
    const slots = rowSlots(level).filter((s) => s !== main);
    const cands = pool
      .filter((tal) => tal && Number(tal.level) === level && !out.includes(Number(tal.id)))
      .map((tal) => ({ id: Number(tal.id), v: (Number(tal.id) < 0 ? CLASS_FIRST : 0) + score(tal) * 3 + (POWER[Number(tal.rarity) || 0] ?? 40) + (ids.includes(Number(tal.id)) ? 2 : 0) }))
      .sort((a, b) => b.v - a.v || a.id - b.id);
    for (const c of cands) {
      const slot = slots.find((x) => !out[x]);
      if (slot === undefined) break;
      if (!conflicts(c.id, out, info)) out[slot] = c.id;
    }
  }
  return out.some((id, slot) => id && slot !== main) ? out : null;
}

// Что сказать (без правок): список советов и лицо.
export function advise(data, ids, { main = -1, name = () => '' } = {}) {
  if (!data || data.error) return { tips: [t('error')], face: 'sad', kind: 'error' };
  if (data.state !== 'ok') return { tips: [t('few', { m: data.modeName || '' })], face: 'thinking', kind: 'few' };
  const share = shareMap(data);
  const own = ids.filter((id, slot) => id && slot !== main);
  const core = [...share.entries()].filter(([, v]) => v.share >= CORE).sort((a, b) => b[1].share - a[1].share);
  if (!own.length) {
    const list = core.slice(0, 3).map(([, v]) => v.name).join('», «');
    return { tips: [list ? t('empty', { list }) : t('few', { m: data.modeName || '' })], face: 'thinking', kind: list ? 'empty' : 'few' };
  }
  const mine = new Set(ids.filter(Boolean));
  const tips = [];
  for (const [id, v] of core) if (!mine.has(id) && tips.length < 2) tips.push(t('missing', { t: v.name, s: Math.round(v.share), l: ROMAN[v.level] || v.level }));
  const rare = [];
  for (const [slot, id] of ids.entries()) {
    if (!id || slot === main) continue;
    const v = share.get(id);
    if (!v) { const n = name(id); if (n) rare.push([0, t('rareNone', { t: n })]); }
    else if (v.share < RARE) rare.push([v.share, t('rare', { t: v.name, s: Math.round(v.share) })]);
  }
  rare.sort((a, b) => a[0] - b[0]);
  for (const [, s] of rare.slice(0, 3 - tips.length)) tips.push(s);
  if (!tips.length) return { tips: [t('match')], face: 'proud', kind: 'match' };
  return { tips, face: tips.length > 1 ? 'worried' : 'thinking', kind: 'tips' };
}

function t(key, vars = {}) {
  const lang = TEXT[Lang.target] ? Lang.target : 'ru';
  return String(TEXT[lang][key] ?? TEXT.ru[key]).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

// ---------- в лаунчере ----------

export class AstraBuildTips {
  static A = null; // тело — AstraCompanion
  static cache = new Map(); // hero:mode → ответ сайта (или { error }) на время сессии
  static Editor = null; // класс BuildEditor (лениво)
  static heroId = 0;
  static sig = '';
  static said = ''; // о чём уже сказала для этого состояния
  static changedAt = 0;
  static edits = new Map(); // heroId → сколько правок сделала
  static avoid = new Map(); // heroId → Set id, которые игрок не хочет
  static pending = null; // объявленная правка, ждёт «Отменить»
  static undoState = null;

  static on() {
    return Settings.settings?.astra !== false && Settings.settings?.astraBuildTips !== false;
  }
  static editOn() {
    return AstraBuildTips.on() && Settings.settings?.astraBuildChangesAllowed === true;
  }
  static mode() {
    const m = Number(CastleNAVBAR.mode);
    return m >= 0 && m <= 5 ? m : 0; // 99 — тренировка: советуем по Пограничью
  }
  static avoidSet(heroId) {
    if (!AstraBuildTips.avoid.has(heroId)) AstraBuildTips.avoid.set(heroId, new Set());
    return AstraBuildTips.avoid.get(heroId);
  }

  // Открыто ли окно билда (тогда AstraCompanion молчит о своём — говорим мы).
  static active() {
    return !!document.querySelector('#wbuild[data-build-hero]');
  }

  // Раз в секунду из AstraCompanion.tick.
  static tick(A) {
    AstraBuildTips.A = A;
    const win = document.querySelector('#wbuild[data-build-hero]');
    const heroId = Number(win?.dataset.buildHero) || 0;
    if (!win || !heroId || !AstraBuildTips.on()) { AstraBuildTips.leave(); return; }
    if (!AstraBuildTips.Editor) {
      AstraBuildTips.Editor = 'loading';
      import('../build/editor.js').then((m) => { AstraBuildTips.Editor = m.BuildEditor; }).catch(() => { AstraBuildTips.Editor = null; });
      return;
    }
    if (typeof AstraBuildTips.Editor !== 'function') return;
    const ed = AstraBuildTips.Editor.shown;
    if (!ed || Number(ed.heroId) !== heroId) return; // билд ещё грузится
    if (AstraBuildTips.heroId !== heroId) { AstraBuildTips.leave(); AstraBuildTips.heroId = heroId; AstraBuildTips.changedAt = Date.now(); }
    const key = heroId + ':' + AstraBuildTips.mode();
    const data = AstraBuildTips.cache.get(key);
    if (data === undefined) { AstraBuildTips.fetch(heroId, key); return; }
    if (data === 'pending') return;
    const ids = AstraBuildTips.ids(ed);
    const sig = key + '|' + ids.join(',');
    if (sig !== AstraBuildTips.sig) {
      // игрок сам снял талант — запомнить, что его он не хочет
      const before = AstraBuildTips.sig.split('|')[1]?.split(',').map(Number) || [];
      if (AstraBuildTips.sig.startsWith(key + '|') && !AstraBuildTips.mine) {
        for (const id of before) if (id && !ids.includes(id)) AstraBuildTips.avoidSet(heroId).add(id);
      }
      AstraBuildTips.mine = false;
      AstraBuildTips.sig = sig;
      AstraBuildTips.changedAt = Date.now();
      return;
    }
    // она говорит или ждёт ответа на кнопки (например, «Собрать тебе билд?») — свои советы не в очередь:
    // к моменту, когда до них дойдёт, билд уже другой и совет устарел
    const waiting = A.parts?.bubble && !A.parts.bubble.hidden && A.parts.acts?.children.length;
    if (A.busy || A.speaking?.() || waiting || AstraBuildTips.pending || Date.now() - AstraBuildTips.changedAt < QUIET_MS || AstraBuildTips.said === sig) return;
    AstraBuildTips.said = sig;
    AstraBuildTips.speak(ed, data, ids);
  }

  static ids(ed) {
    return (ed.body || []).map((x) => (x ? Number(x.id) : 0));
  }
  static mainSlot(ed) {
    try { return ed.mainSlot; } catch { return -1; }
  }
  static info(ed) {
    return (id) => ed.talents?.get(Number(id)) || null;
  }
  static name(ed, id) {
    const key = id > 0 ? `talent_${id}_name` : `htalent_${Math.abs(id)}_name`;
    try { const s = Lang.text(key); if (s && s !== key) return s; } catch {}
    return '';
  }

  static speak(ed, data, ids) {
    const A = AstraBuildTips.A;
    const heroId = AstraBuildTips.heroId;
    const main = AstraBuildTips.mainSlot(ed);
    const r = advise(data, ids, { main, name: (id) => AstraBuildTips.name(ed, id) });
    const basis = data.state === 'ok' ? ' ' + t('basis', { n: data.players ?? '', m: data.modeName || '', d: data.days ?? 90 }) : '';
    const composeAct = { label: t('compose'), run: () => AstraBuildTips.composeAll(ed, data) };
    if (r.kind === 'empty') {
      A.say(r.tips[0], 'thinking', [{ label: t('yes'), primary: true, run: () => AstraBuildTips.composeAll(ed, data) }, { label: t('no'), run: () => {} }], 20000, true);
      return;
    }
    const step = AstraBuildTips.editOn() && (AstraBuildTips.edits.get(heroId) || 0) < MAX_EDITS
      ? nextStep(data, ids, { main, avoid: AstraBuildTips.avoidSet(heroId), info: AstraBuildTips.info(ed) })
      : null;
    if (!step) {
      const acts = r.kind === 'tips' ? [composeAct] : [];
      A.say(r.tips.join(' ') + (r.kind === 'tips' ? basis : ''), r.face, acts, acts.length ? 15000 : 0, true);
      return;
    }
    // объявить свою правку и дать 8 с на «Отменить»
    const share = shareMap(data);
    const v = share.get(step.id) || {};
    const vars = { t: v.name || AstraBuildTips.name(ed, step.id), s: Math.round(v.share || 0), l: ROMAN[v.level] || v.level, o: share.get(step.old)?.name || AstraBuildTips.name(ed, step.old) || '' };
    const what = t(step.kind === 'add' ? 'doAdd' : 'doSwap', vars);
    const why = step.kind === 'add' ? '' : (r.tips.find((s) => s.includes('«' + vars.o + '»')) || '') + ' ';
    AstraBuildTips.pending = step;
    A.say(why + what + ' ' + t('cancelHint'), 'happy', [{ label: t('cancel'), run: () => {
      AstraBuildTips.pending = null;
      AstraBuildTips.avoidSet(heroId).add(step.id);
      A.say(t('cancelled'), 'shy', [], 0, true);
    } }], 9000, true);
    A.later(() => { if (AstraBuildTips.pending === step) AstraBuildTips.apply(ed, step); }, 9500);
  }

  // Применить шаг через редактор (те же проверки и анимация, что у игрока).
  static apply(ed, step) {
    const A = AstraBuildTips.A;
    AstraBuildTips.pending = null;
    if (!AstraBuildTips.editOn()) return;
    if (ed !== AstraBuildTips.Editor?.shown) return; // окно закрыли / сменили героя
    const talent = ed.talents.get(step.id);
    if (!talent) return;
    const snap = { body: ed.body.slice(), active: ed.active.slice() };
    AstraBuildTips.carry(ed, talent, step.slot).then((ok) => {
      if (!ok) { AstraBuildTips.avoidSet(AstraBuildTips.heroId).add(step.id); return; }
      AstraBuildTips.edits.set(AstraBuildTips.heroId, (AstraBuildTips.edits.get(AstraBuildTips.heroId) || 0) + 1);
      AstraBuildTips.offerUndo(ed, snap, t('done'));
    });
  }

  // ---------- «руками» ----------
  // Иконка таланта, которую она держит: фиксированный блок поверх всего (и поверх неё — в ладонях).
  static icon(id, rect) {
    const n = document.createElement('div');
    n.className = 'astra-carry';
    const node = AstraBuildTips.Editor?.shown?.nodes?.get(Number(id));
    const bg = node && getComputedStyle(node).backgroundImage;
    n.style.backgroundImage = bg && bg !== 'none' ? bg : `url("${id > 0 ? 'content/talents/' + id : 'content/htalents/' + Math.abs(id)}.webp")`;
    AstraBuildTips.at(n, rect);
    document.body.append(n);
    return n;
  }
  static at(n, r) {
    n.style.width = r.width + 'px';
    n.style.height = r.height + 'px';
    n.style.transform = `translate(${Math.round(r.left)}px, ${Math.round(r.top)}px)`;
  }
  static reduced() {
    return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }
  static visible(el) {
    if (!el?.isConnected) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return null;
    // в библиотеке талант может быть прокручен за край своего списка
    const box = el.closest('.build-right, .build-library, [class*="library"]')?.getBoundingClientRect();
    if (box && (r.top < box.top || r.bottom > box.bottom)) return null;
    return r;
  }

  // Подлететь к таланту в библиотеке, взять, отнести в клетку slot, опустить, вернуться.
  // Опускает через ed.place(..., { drop }) — дальше летит уже анимация самого редактора.
  static async carry(ed, talent, slot) {
    if (!AstraBuildTips.editOn()) return false;
    const A = AstraBuildTips.A;
    const id = Number(talent.id);
    const cell = ed.cells?.[slot];
    if (AstraBuildTips.reduced() || !cell || !A?.flyTo) {
      AstraBuildTips.mine = true;
      const ok = ed.place(talent, slot);
      if (!ok) AstraBuildTips.mine = false;
      return ok;
    }
    A.hideBubble();
    A.busy = true;
    let held = null;
    let raf = 0;
    try {
      const node = ed.nodes?.get(id);
      const src = node && !ed.inBuild(id) ? AstraBuildTips.visible(node) : null;
      const size = src?.width || cell.getBoundingClientRect().width || 56;
      if (src) {
        A.setEmotion('happy');
        await A.flyTo(src.left + src.width / 2, src.top + src.height / 2 + size * 0.3, 650);
        held = AstraBuildTips.icon(id, src);
      } else {
        // не видно в библиотеке — достаёт «из кармана»
        const h = A.hands();
        held = AstraBuildTips.icon(id, { left: h.x - size / 2, top: h.y - size / 2, width: size, height: size });
        A.burst('spark');
      }
      A.setEmotion('love'); // руки сложены у груди — держит
      held.classList.add('is-held');
      const follow = () => {
        const h = A.hands();
        AstraBuildTips.at(held, { left: h.x - size / 2, top: h.y - size * 0.62, width: size, height: size });
        raf = requestAnimationFrame(follow);
      };
      follow();
      await new Promise((r) => setTimeout(r, 250));
      if (!AstraBuildTips.editOn() || ed !== AstraBuildTips.Editor?.shown) return false;
      const c = cell.getBoundingClientRect();
      await A.flyTo(c.left + c.width / 2, c.top + c.height / 2 + size * 0.12, 800);
      cancelAnimationFrame(raf);
      raf = 0;
      if (!AstraBuildTips.editOn() || ed !== AstraBuildTips.Editor?.shown) return false;
      const rect = held.getBoundingClientRect();
      AstraBuildTips.mine = true;
      const ok = ed.place(talent, slot, { drop: { key: 't' + id, rect } });
      if (!ok) AstraBuildTips.mine = false;
      A.setEmotion(ok ? 'proud' : 'sad');
      return ok;
    } finally {
      if (raf) cancelAnimationFrame(raf);
      held?.remove();
      await A.flyHome(700);
      A.busy = false;
    }
  }

  // Игрок сам просит (клик по Astra в окне героя или «Собери мне билд» в меню): предложить собрать
  // билд как у сильных, дать советы или отстать. true — окно героя открыто и она занялась этим.
  static ask(A, direct = false) {
    AstraBuildTips.A = A;
    if (!AstraBuildTips.active() || !AstraBuildTips.on() || typeof AstraBuildTips.Editor !== 'function') return false;
    const ed = AstraBuildTips.Editor.shown;
    const heroId = Number(document.querySelector('#wbuild[data-build-hero]')?.dataset.buildHero) || 0;
    if (!ed || Number(ed.heroId) !== heroId) return false;
    const key = heroId + ':' + AstraBuildTips.mode();
    const data = AstraBuildTips.cache.get(key);
    if (data === undefined || data === 'pending') {
      if (data === undefined) AstraBuildTips.fetch(heroId, key);
      A.say(t('askWait'), 'thinking', [], 2500, true);
      // данные пришли — спросить ещё раз (не дольше 10 с)
      let tries = 0;
      const again = () => { const d = AstraBuildTips.cache.get(key); if (d && d !== 'pending') AstraBuildTips.ask(A, direct); else if (++tries < 20) A.later(again, 500); };
      A.later(again, 500);
      return true;
    }
    if (!data || data.state !== 'ok') {
      // сайт не подсказал — решает сама по библиотеке и статам героя
      if (AstraBuildTips.selfIds(ed)) {
        AstraBuildTips.said = heroId + ':' + AstraBuildTips.mode() + '|' + AstraBuildTips.ids(ed).join(',');
        if (direct) { AstraBuildTips.composeAll(ed, null); return true; }
        A.say(t('askSelf'), 'thinking', [{ label: t('yes'), primary: true, run: () => AstraBuildTips.composeAll(ed, null) }, { label: t('nope'), run: () => {} }], 20000, true);
        return true;
      }
      A.say(data?.state === 'not_enough' ? t('few', { m: data.modeName || '' }) : t('error'), 'sad', [], 0, true);
      return true;
    }
    // её собственный совет по этому билду не нужен — игрок сам спросил
    AstraBuildTips.said = heroId + ':' + AstraBuildTips.mode() + '|' + AstraBuildTips.ids(ed).join(',');
    if (direct) { AstraBuildTips.composeAll(ed, data); return true; }
    A.say(t('ask'), 'happy', [
      { label: t('yes'), primary: true, run: () => AstraBuildTips.composeAll(ed, data) },
      { label: t('tips'), run: () => { AstraBuildTips.said = ''; AstraBuildTips.speak(ed, data, AstraBuildTips.ids(ed)); } },
      { label: t('nope'), run: () => {} },
    ], 20000, true);
    return true;
  }

  // ---------- билд по имени героя: сама открывает окно героя и собирает ----------
  // Имена — из словаря лаунчера (hero_<id>_name); совпадение по основе слова («на крио», «для дуэлянта»)
  static heroByName(text) {
    const q = String(text || '').toLowerCase().replace(/ё/g, 'е');
    const dict = (Lang.list?.[Lang.target] || Lang.list?.ru || {}).word || {};
    let best = null;
    for (const [k, v] of Object.entries(dict)) {
      const m = /^hero_(\d+)_name$/.exec(k);
      if (!m || typeof v !== 'string') continue;
      const name = v.toLowerCase().replace(/ё/g, 'е');
      const stem = name.length > 5 ? name.slice(0, name.length - 2) : name;
      if (stem.length >= 3 && q.includes(stem) && (!best || stem.length > best.stem.length)) best = { id: Number(m[1]), name: v, stem };
    }
    return best;
  }
  // Игрок сам попросил собрать билд — это согласие на эту правку; галочка «Разрешить Астре менять билд»
  // нужна только для правок по её собственной инициативе (nextStep). Иначе с умолчанием false (13.12)
  // она обещала собрать и молча ничего не делала.
  static async buildFor(A, text) {
    if (!AstraBuildTips.on()) return false;
    AstraBuildTips.A = A;
    const hero = AstraBuildTips.heroByName(text);
    const shownId = Number(document.querySelector('#wbuild[data-build-hero]')?.dataset.buildHero) || 0;
    if (!hero || hero.id === shownId) {
      if (AstraBuildTips.ask(A, true)) return true;
      A.say(t('whichHero'), 'thinking', [], 0, true);
      return false;
    }
    A.say(t('openHero', { h: hero.name }), 'happy', [], 2500, true);
    try { const { Window } = await import('../window.js'); await Window.show('main', 'build', hero.id, 0, true); } catch (e) { console.warn('astra build open', e); }
    // окно и редактор появляются не сразу — до 8 с
    for (let i = 0; i < 40; i++) {
      const ed = AstraBuildTips.Editor?.shown;
      if (ed && Number(ed.heroId) === hero.id && AstraBuildTips.active() && ed.library?.loaded) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const ed = AstraBuildTips.Editor?.shown;
    if (!ed || Number(ed.heroId) !== hero.id || !AstraBuildTips.ask(A, true)) { A.say(t('openFail', { h: hero.name }), 'shy', [], 0, true); return false; }
    return true;
  }

  // свой билд (composeSelf): библиотека игрока должна быть загружена; статы — галочки профиля героя,
  // без галочек — больший из Силы и Разума
  static selfIds(ed) {
    try {
      if (!ed?.library?.loaded) return null;
      const hl = ed.highlight;
      let bases = hl?.checkedBases?.() || new Set();
      if (!bases.size && ed.engine?.pick) bases = new Set([ed.engine.pick(['sila', 'razum'])]);
      const both = bases.has('sila') && bases.has('razum');
      const dom = both ? ed.engine.pick(['sila', 'razum']) : null;
      const score = (tal) => { try { return Number(hl?.score?.(tal, bases, dom)) || 0; } catch { return 0; } };
      return composeSelf([...ed.talents.values()], AstraBuildTips.ids(ed), { main: AstraBuildTips.mainSlot(ed), info: AstraBuildTips.info(ed), score });
    } catch (e) { console.warn('astra self build', e); return null; }
  }

  // Только по просьбе игрока (кнопка «Собери», меню, голос) — поэтому on(), а не editOn().
  static composeAll(ed, data) {
    if (!AstraBuildTips.on()) return;
    if (ed !== AstraBuildTips.Editor?.shown) return;
    const main = AstraBuildTips.mainSlot(ed);
    const own = !data || data.state !== 'ok';
    const ids = own ? AstraBuildTips.selfIds(ed) : compose(data, AstraBuildTips.ids(ed), { main, info: AstraBuildTips.info(ed) });
    if (!ids) return;
    const snap = { body: ed.body.slice(), active: ed.active.slice() };
    const body = ids.map((id) => (id ? ed.talents.get(id) || null : null));
    let active = ed.followActive(body);
    for (const talent of body) if (talent?.active) active = ed.withAutoActive(body, active, talent);
    const finish = () => {
      if (!AstraBuildTips.on() || ed !== AstraBuildTips.Editor?.shown) return;
      AstraBuildTips.mine = true;
      ed.commit(body, active);
      AstraBuildTips.offerUndo(ed, snap, t(own ? 'doneSelf' : 'doneAll'));
    };
    const A = AstraBuildTips.A;
    A.hideBubble();
    A.gesture('cheer', 2600);
    if (AstraBuildTips.reduced() || !ed.cells) { finish(); return; }
    // вскидывает руки — таланты по очереди разлетаются из ладоней по клеткам
    const h = A.hands();
    const fresh = ids.map((id, slot) => (id && id !== snap.body[slot]?.id ? [id, slot] : null)).filter(Boolean);
    const flights = fresh.map(([id, slot], i) => new Promise((done) => {
      setTimeout(() => {
        const c = ed.cells[slot].getBoundingClientRect();
        const n = AstraBuildTips.icon(id, { left: h.x - c.width / 2, top: h.y - c.height, width: c.width, height: c.height });
        n.classList.add('is-thrown');
        requestAnimationFrame(() => requestAnimationFrame(() => AstraBuildTips.at(n, c)));
        setTimeout(() => { n.remove(); done(); }, 520);
      }, 300 + i * 55);
    }));
    Promise.all(flights).then(finish);
  }

  static offerUndo(ed, snap, text) {
    const A = AstraBuildTips.A;
    A.say(text, 'proud', [{ label: t('undo'), run: () => {
      if (ed !== AstraBuildTips.Editor?.shown) return;
      AstraBuildTips.mine = true;
      ed.commit(snap.body, snap.active);
      A.say(t('undone'), 'shy', [], 0, true);
    } }], 12000, true);
  }

  static fetch(heroId, key) {
    AstraBuildTips.cache.set(key, 'pending');
    const headers = { Accept: 'application/json' };
    try { const tk = Stats.currentToken?.(); if (tk) headers.Authorization = 'Bearer ' + tk; } catch {}
    const url = `${Stats.origin}/stats/backend/api/astra/heroes/${heroId}/builds?mode=${AstraBuildTips.mode()}&days=90`;
    fetch(url, { headers, credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((d) => AstraBuildTips.cache.set(key, d?.builds && typeof d.builds === 'object' ? d.builds : { error: true }))
      .catch(() => AstraBuildTips.cache.set(key, { error: true }))
      .finally(() => { AstraBuildTips.changedAt = Date.now() - QUIET_MS + 1200; AstraBuildTips.said = ''; });
  }

  static leave() {
    if (!AstraBuildTips.heroId) return;
    AstraBuildTips.heroId = 0;
    AstraBuildTips.sig = '';
    AstraBuildTips.said = '';
    AstraBuildTips.pending = null;
  }
}
