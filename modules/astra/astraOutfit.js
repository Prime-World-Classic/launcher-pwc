// Образы Астры (владелец 10.11: осень, зима, принцесса Адорнии; 11.11 — ещё 9, всего 11; выбираются в гардеробе домика).
//
// Кадры образа — content/img/astra/outfits/<образ>/ (нарезка tools/astra-outfit/cut.py), список —
// frames.json там же. Все модули берут адрес кадра отсюда: есть в образе — из образа, нет — похожий
// кадр образа (ALIAS), иначе обычное платье. Выбор хранится по аккаунту (localStorage astra_outfit_<id>).

import { Lang } from '../lang.js';
import { isTestManifest } from '../clientChannel.js';

const ROOT = 'content/img/astra/';
export const OUTFITS = [
  { id: 'default', ru: 'Обычное платье', en: 'Usual dress' },
  { id: 'autumn', n: 1, ru: 'Осенний образ', en: 'Autumn look' },
  { id: 'winter', n: 2, ru: 'Зимний образ', en: 'Winter look' },
  { id: 'adornia', n: 3, ru: 'Принцесса Адорнии', en: 'Princess of Adornia' },
  { id: 'summer', n: 4, ru: 'Летний сарафан', en: 'Summer sundress' },
  { id: 'starlight', n: 5, ru: 'Звёздная волшебница', en: 'Starlight sorceress' },
  { id: 'witch', n: 6, ru: 'Ведьмочка', en: 'Little witch' },
  { id: 'sakura', n: 7, ru: 'Юката «Сакура»', en: 'Sakura yukata' },
  { id: 'pajama', n: 8, ru: 'Пижамка', en: 'Cozy pajamas' },
  { id: 'evening', n: 9, ru: 'Вечернее платье', en: 'Evening gown' },
  { id: 'casual', n: 10, ru: 'Городской стиль', en: 'City casual' },
  { id: 'doct', n: 11, ru: 'Докт-механик', en: 'Doct mechanic' },
  { id: 'wanderer', n: 12, ru: 'Странница', en: 'Wanderer' },
];
// кадра нет в образе — взять похожий из того же образа (не мешать одежду)
const ALIAS = {
  'astra-base': 'astra-neutral', 'astra-talking': 'astra-neutral-talking', 'astra-neutral-blink': 'astra-neutral',
  'full/cheer': 'full/stretch', 'full/love': 'full/pet-end', 'full/point-up': 'full/point-talk', 'full/surprised': 'full/talk',
  'full/bored': 'full/idle', 'full/look-up-back': 'full/walk-back-3', 'full/pet': 'full/pet-2', 'full/cast': 'full/point-talk',
};

// под зонтом (лист W1): эмоция → кадр с зонтом. Моргание есть только у спокойной, речь — у спокойной и радостной.
const UMB = {
  base: 'u-neutral', neutral: 'u-neutral', talking: 'u-neutral-talking', happy: 'u-happy', proud: 'u-happy', love: 'u-listen',
  thinking: 'u-listen', shy: 'u-listen', sad: 'u-worried', worried: 'u-worried', surprised: 'u-drop', sleepy: 'u-sleepy', sleeping: 'u-sleepy',
  wink: 'u-wink', cheer: 'u-twirl', wave: 'u-catch', 'point-left': 'u-catch', 'point-up': 'u-catch', bored: 'u-listen', pout: 'u-worried',
};
const UMB_TALK = { happy: 'u-happy-talking', proud: 'u-happy-talking', love: 'u-happy-talking', wink: 'u-happy-talking' };

export class AstraOutfit {
  static umbrella = ''; // '' — без зонта; on — под зонтом; open / close / shake / u-<кадр> — короткая сценка
  static want = false; // зонт нужен (идёт дождь), даже если у образа нет кадров с ним
  static umbFrames = new Set(); // кадры с зонтом у обычного платья (content/img/astra/umbrella.json)
  static id = 'default';
  static frames = new Set();
  static key = () => '0';
  static listeners = new Set();

  static storageKey() {
    return 'astra_outfit_' + AstraOutfit.key();
  }
  // Подарки (владелец 11.11): образы, кроме обычного платья, продаются в «Отделе Астры» на ярмарке
  // (shop_item.categoryId 7, externalId = id образа). Носит только подаренные — список с сервера
  // (shop.purchase), обычное платье есть всегда.
  static owned = new Set(['default']);
  static ownedLoaded = false;
  static fetchOwned = null; // async () => [{ categoryId, externalId }] — подставляет astraCompanion (App.api)
  static async loadOwned() {
    if (!AstraOutfit.fetchOwned) return AstraOutfit.owned;
    try {
      const list = await AstraOutfit.fetchOwned();
      const next = new Set(['default']);
      for (const it of list || []) if (Number(it.categoryId) === 7) { const id = AstraOutfit.fromExternal(it.externalId); if (id) next.add(id); }
      AstraOutfit.owned = next;
      AstraOutfit.ownedLoaded = true;
    } catch (e) { console.warn('astra outfits', e); }
    return AstraOutfit.owned;
  }
  // Тестовая сборка (манифест с Dev / Tests / Debug, clientChannel.js) — открыта только часть образов, остальные
  // под замком и ведут в магазин, как у игрока (владелец 01.12: «не должно быть всё куплено, а только часть»).
  // Открыть всё для проверки: localStorage.astra_all_outfits = '1'. Публичная — только подаренные (с сервера).
  static testBuild = isTestManifest();
  static TEST_OWNED = new Set(['autumn', 'winter', 'summer', 'casual', 'pajama']);
  static testAll() {
    try { return localStorage.getItem('astra_all_outfits') === '1'; } catch { return false; }
  }
  static isOwned(id) {
    if (id === 'default' || AstraOutfit.owned.has(id)) return true;
    return AstraOutfit.testBuild && (AstraOutfit.TEST_OWNED.has(id) || AstraOutfit.testAll() || AstraOutfit.previewGifts().includes(id));
  }

  // ---------- витрина-превью (только тестовая сборка) ----------
  // Игровой сервер ещё не продаёт наряды (нет товаров категории 7) — «Отдел Астры» показывает их из лаунчера,
  // чтобы посмотреть, как всё выглядит. Покупка — понарошку: на сервер ничего не уходит, кристаллы не тратятся,
  // подаренное помнится в localStorage astra_preview_gifts. Цены — как в pw-api/tools/astra_shop.sql.
  static PRICE_RARE = new Set(['adornia', 'starlight', 'witch', 'sakura', 'evening', 'doct', 'wanderer']);
  static previewGifts() {
    try { return JSON.parse(localStorage.getItem('astra_preview_gifts') || '[]'); } catch { return []; }
  }
  static addPreviewGift(id) {
    const list = AstraOutfit.previewGifts();
    if (!list.includes(id)) list.push(id);
    try { localStorage.setItem('astra_preview_gifts', JSON.stringify(list)); } catch {}
  }
  static previewItems() {
    return OUTFITS.filter((o) => o.n).map((o) => ({
      id: -o.n, externalId: o.n, categoryId: 7, price: AstraOutfit.PRICE_RARE.has(o.id) ? 250 : 100,
      enabled: !AstraOutfit.isOwned(o.id), preview: true,
    }));
  }
  // Товар её отдела на ярмарке (shop_item, категория 7): externalId — целое число в базе, номер образа (n в OUTFITS).
  // Строка с id образа тоже понимается. Неизвестный — '' (такой товар не показывается).
  static fromExternal(x) {
    const s = String(x ?? '').trim();
    const o = /^\d+$/.test(s) ? OUTFITS.find((it) => it.n === Number(s)) : OUTFITS.find((it) => it.id === s);
    return o ? o.id : '';
  }
  static name(id) {
    const o = OUTFITS.find((x) => x.id === id);
    return o ? o[Lang.target] || o.ru : id;
  }
  static attach(keyFn) {
    if (keyFn) AstraOutfit.key = keyFn;
    AstraOutfit.loadList(ROOT + 'umbrella.json').then((f) => { AstraOutfit.umbFrames = f; });
    let id = 'default';
    try { id = localStorage.getItem(AstraOutfit.storageKey()) || 'default'; } catch {}
    // пока список подарков грузится — в выбранном (если он не подарен, set() вернёт платье после загрузки)
    return AstraOutfit.loadOwned().then(() => AstraOutfit.set(id, false));
  }
  static async load(id) {
    if (id === 'default') return new Set();
    return AstraOutfit.loadList(`${ROOT}outfits/${id}/frames.json`);
  }
  static async loadList(url) {
    try {
      if (typeof nw !== 'undefined' && typeof require === 'function') {
        return new Set(JSON.parse(require('fs').readFileSync(require('path').join(nw.__dirname, url), 'utf8')));
      }
      const r = await fetch(url);
      return r.ok ? new Set(await r.json()) : new Set();
    } catch {
      return new Set();
    }
  }
  static async set(id, save = true) {
    if (!OUTFITS.some((o) => o.id === id)) id = 'default';
    // не подарен — не носит (список ещё не загрузился — не трогаем, чтобы не мигнуть платьем)
    if (AstraOutfit.ownedLoaded && !AstraOutfit.isOwned(id)) id = 'default';
    const frames = await AstraOutfit.load(id);
    AstraOutfit.id = frames.size ? id : 'default';
    AstraOutfit.frames = frames;
    // сменила образ под дождём: свои кадры с зонтом есть — под зонтом, нет — зонт картинкой за спиной
    AstraOutfit.umbrella = AstraOutfit.want && AstraOutfit.umbOk() ? 'on' : '';
    if (save) try { localStorage.setItem(AstraOutfit.storageKey(), AstraOutfit.id); } catch {}
    for (const fn of AstraOutfit.listeners) try { fn(AstraOutfit.id); } catch {}
    return AstraOutfit.id;
  }
  static has(rel) {
    return AstraOutfit.frames.has(rel) || AstraOutfit.frames.has(ALIAS[rel]);
  }
  // портрет под зонтом: 'astra-happy-talking' → 'astra-u-happy-talking' (или null — без зонта)
  static umbRel(rel) {
    const u = AstraOutfit.umbrella;
    if (!u || !rel.startsWith('astra-') || rel.startsWith('astra-m3-')) return null;
    if (u !== 'on') return 'astra-' + (u.startsWith('u-') ? u : 'u-' + u);
    const m = /^astra-(.+?)(-2|-3)?(-blink|-talking)?$/.exec(rel);
    if (!m) return null;
    const emo = m[1], tail = m[3] || '';
    if (tail === '-talking' || emo === 'talking') return 'astra-' + (UMB_TALK[emo] || 'u-neutral-talking');
    const f = UMB[emo] || 'u-neutral';
    return 'astra-' + (tail === '-blink' && f === 'u-neutral' ? 'u-neutral-blink' : f);
  }
  // кадры с зонтом — только нарисованные для этого же образа (одежду не менять, владелец 11.11);
  // нет таких — в своём образе, а зонт картинкой за спиной (astraWorld.js)
  static umbOk() {
    return AstraOutfit.id === 'default' ? AstraOutfit.umbFrames.has('astra-u-neutral') : AstraOutfit.frames.has('astra-u-neutral');
  }
  static setUmbrella(state) {
    AstraOutfit.want = Boolean(state);
    AstraOutfit.umbrella = state && AstraOutfit.umbOk() ? state : '';
    for (const fn of AstraOutfit.listeners) try { fn(AstraOutfit.id); } catch {}
    return Boolean(AstraOutfit.umbrella);
  }
  // rel — 'astra-happy' или 'full/idle' (без .webp) → адрес картинки
  static src(rel) {
    rel = String(rel).replace(/\.webp$/, '');
    const u = AstraOutfit.umbRel(rel);
    if (u && AstraOutfit.umbOk()) {
      if (AstraOutfit.id !== 'default' && AstraOutfit.frames.has(u)) return `${ROOT}outfits/${AstraOutfit.id}/${u}.webp`;
      if (AstraOutfit.id === 'default' && AstraOutfit.umbFrames.has(u)) return ROOT + u + '.webp';
    }
    const f = AstraOutfit.frames;
    if (f.size) {
      if (f.has(rel)) return `${ROOT}outfits/${AstraOutfit.id}/${rel}.webp`;
      if (ALIAS[rel] && f.has(ALIAS[rel])) return `${ROOT}outfits/${AstraOutfit.id}/${ALIAS[rel]}.webp`;
    }
    return ROOT + rel + '.webp';
  }
  static icon(id) {
    return id === 'default' ? ROOT + 'astra-neutral.webp' : `${ROOT}outfits/${id}/icon.webp`;
  }
}
