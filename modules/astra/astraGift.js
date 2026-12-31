// Подарки и желания Астры (владелец 11.11).
//
// «Отдел Астры» на ярмарке (fair.js, shop_item.categoryId 7): купить наряд = подарить его ей.
// Подарок — радость, «сейчас примерю!», симпатия, запись в журнал и дневник; носит только подаренное
// (astraOutfit.js owned).
//
// Желание: наряд из отдела, которого у неё нет. Просит по-разному — намёком, прямо, игриво или
// заигрывая (заигрывает, только если вы уже близки: симпатия ≥ 50). Не попрошайка: не чаще раза в
// сутки и не в первые 10 минут сессии; «Не сейчас» — может чуть надуться, потом молчит 3 дня,
// после трёх отказов подряд — неделю. На ярмарке у своего отдела и в гардеробе может напомнить
// (не чаще раза в 6 ч).

import { Lang } from '../lang.js';
import { AstraOutfit } from './astraOutfit.js';

const PHRASES = {
  ru: {
    g_thanks: ['Это мне?! Ты лучший! Спасибо-спасибо-спасибо!', 'Ой… Это правда мне? Я сейчас расплачусь от счастья!', 'Подарок! Мне! Я тебя обожаю!', 'Ты запомнил, что мне понравилось… Спасибо. Это очень много для меня значит.'],
    g_wear: ['Сейчас же примерю! Ну как я тебе?', 'Покручусь… Ну? Красиво же?', 'Всё, теперь это мой любимый наряд!'],
    wish_hint: ['Ой, на ярмарке в моём отделе висит такой наряд… Я просто так говорю.', 'Мне сегодня снилось, что я в новом наряде. Красивый был сон…', 'Видел мой уголок на ярмарке? Там кое-что очень красивое. Ну, это я так, к слову.'],
    wish_direct: ['Можно я попрошу? Подари мне наряд из моего отдела на ярмарке. Он мне очень-очень нравится!', 'Я давно на него смотрю… Подаришь мне тот наряд с ярмарки?', 'Скажу прямо: я очень хочу новый наряд. Он в моём отделе на ярмарке.'],
    wish_play: ['Спорим, в новом наряде я буду ещё милее? Давай проверим!', 'Я тут подумала: новый наряд — это почти как новый уровень. Только для меня!', 'Если подаришь мне наряд, я станцую. Честно-честно!'],
    wish_flirt: ['А если я очень-очень попрошу… и посмотрю вот так? Ну пожа-алуйста!', 'Хочешь увидеть меня в новом наряде? Я бы покрутилась перед тобой…', 'Ты же у меня самый щедрый, правда? Там на ярмарке один наряд… Он так и просится ко мне.'],
    wish_fair: ['Ой, мой отдел! Смотри, вот он — тот самый наряд!', 'Вот он, вот он! Правда же красивый?', 'Я тут просто постою… рядом с этим нарядом. Совершенно случайно.'],
    wish_wardrobe: ['Тут в гардеробе ещё столько места… Намёк понял?', 'Красиво тут. Только одного наряда не хватает… того, с ярмарки.'],
    wish_no: ['Ладно… Но я всё равно буду о нём мечтать.', 'Хорошо-хорошо. Не очень-то и хотелось… Хотелось.', 'Эх. Ну ничего, может быть, потом.'],
    wish_ok: ['Правда?! Пойдём, я покажу!', 'Ура! Смотри, вот он!'],
    btn_look: 'Посмотреть',
    btn_later: 'Не сейчас',
  },
  en: {
    g_thanks: ['For me?! You are the best! Thank you!'],
    g_wear: ['Trying it on right now! How do I look?'],
    wish_hint: ['There is such a pretty outfit in my corner of the fair… Just saying.'],
    wish_direct: ['Can I ask? Please give me the outfit from my corner of the fair. I love it so much!'],
    wish_play: ['I bet I would be even cuter in a new outfit. Shall we check?'],
    wish_flirt: ['And if I ask very, very nicely… and look at you like this? Pleeease!'],
    wish_fair: ['Oh, my corner! Look, that is the outfit!'],
    wish_wardrobe: ['There is so much room in this wardrobe… Get the hint?'],
    wish_no: ['Okay… I will still dream about it.'],
    wish_ok: ['Really?! Come, I will show you!'],
    btn_look: 'Look',
    btn_later: 'Not now',
  },
};

const DAY = 24 * 3600 * 1000;
const MIN = 60 * 1000;

export class AstraGift {
  static A = null;
  static shop = []; // наряды на продаже: [{ id, externalId, price, enabled }]
  static shopAt = 0;
  static nextTry = 0;
  static startedAt = Date.now();
  static fetchShop = null; // async () => shop.available категории 7 (подставляет astraCompanion)

  static t(key) {
    const lang = PHRASES[Lang.target] ? Lang.target : 'ru';
    return PHRASES[lang][key] ?? PHRASES.ru[key];
  }
  static phrase(group) {
    const A = AstraGift.A;
    const list = AstraGift.t(group) || [];
    const s = (A?.freshest ? A.freshest(list) : list[0]) || '';
    A?.remember?.(s);
    return s;
  }
  static attach(A) {
    AstraGift.A = A;
    AstraGift.startedAt = Date.now();
    AstraGift.nextTry = Date.now() + 10 * MIN;
    window.addEventListener('astra-gift', (e) => AstraGift.onGift(String(e.detail?.id || '')));
    window.addEventListener('astra-fair-tab', () => AstraGift.atShop('fair'));
  }

  // ---------- состояние желания (по аккаунту) ----------
  static key() {
    return 'astra_wish_' + (AstraOutfit.key?.() || '0');
  }
  static load() {
    try { return JSON.parse(localStorage.getItem(AstraGift.key()) || '{}') || {}; } catch { return {}; }
  }
  static store(s) {
    try { localStorage.setItem(AstraGift.key(), JSON.stringify(s)); } catch {}
  }

  // наряды на продаже, которых у неё нет (раз в час обновляет витрину)
  static async refreshShop(force = false) {
    if (!AstraGift.fetchShop || (!force && Date.now() - AstraGift.shopAt < 60 * MIN)) return AstraGift.shop;
    AstraGift.shopAt = Date.now();
    try {
      const list = await AstraGift.fetchShop();
      AstraGift.shop = (list || []).filter((x) => Number(x.categoryId) === 7).map((x) => ({ ...x, externalId: AstraOutfit.fromExternal(x.externalId) })).filter((x) => x.externalId);
    } catch (e) { console.warn('astra gift shop', e); }
    return AstraGift.shop;
  }
  static wish() {
    const s = AstraGift.load();
    const want = AstraGift.shop.filter((x) => x.enabled !== false && !AstraOutfit.isOwned(x.externalId));
    if (!want.length) return null;
    // желание постоянное, пока его не подарят: та же вещь, а не каждый раз новая
    const keep = want.find((x) => x.externalId === s.item);
    const item = keep || want[Math.floor(Math.random() * want.length)];
    if (!keep) AstraGift.store({ ...s, item: item.externalId, step: 0 });
    return item;
  }
  static cooled(now) {
    const s = AstraGift.load();
    if (now - (s.lastAsk || 0) < DAY) return false;
    if (s.refused >= 3 && now - (s.refusedAt || 0) < 7 * DAY) return false;
    if (s.refused && now - (s.refusedAt || 0) < 3 * DAY) return false;
    return true;
  }

  // ---------- просьба (из тика Астры, когда она свободна) ----------
  static think(now) {
    const A = AstraGift.A;
    if (!A?.root || now < AstraGift.nextTry) return false;
    AstraGift.nextTry = now + (5 + Math.random() * 10) * MIN;
    if (now - AstraGift.startedAt < 10 * MIN || !AstraGift.cooled(now)) return false;
    if (A.quiet() || A.asleep || A.busy || A.speaking() || !A.parts.bubble.hidden || A.chatter?.() === 0) return false;
    AstraGift.refreshShop();
    const item = AstraGift.wish();
    if (!item || Math.random() > 0.35) return false;
    AstraGift.ask(item);
    return true;
  }
  // манера: сначала намёк, потом игриво или прямо; заигрывает, только если вы близки
  static style() {
    const s = AstraGift.load();
    const close = (Number(AstraGift.A?.data?.affinity) || 0) >= 50;
    if (!s.step) return 'hint';
    const pool = ['hint', 'play', 'direct', 'direct', 'play'];
    if (close) pool.push('flirt', 'flirt');
    return pool[Math.floor(Math.random() * pool.length)];
  }
  static ask(item, style = AstraGift.style()) {
    const A = AstraGift.A;
    const s = AstraGift.load();
    AstraGift.store({ ...s, item: item.externalId, step: (s.step || 0) + 1, lastAsk: Date.now() });
    const emo = { hint: 'shy', play: 'wink', direct: 'love', flirt: 'shy' }[style];
    const text = AstraGift.phrase('wish_' + style);
    // тишину проверил think(); сюда — только когда можно говорить
    if (style === 'hint') { A.say(text, emo, [], 0, true); return; }
    if (style === 'flirt') A.burst?.('heart');
    A.say(text, emo, [
      { label: AstraGift.t('btn_look'), primary: true, run: () => AstraGift.look() },
      { label: AstraGift.t('btn_later'), run: () => AstraGift.refuse() },
    ], 20000, true);
  }
  static look() {
    const A = AstraGift.A;
    A.say(AstraGift.phrase('wish_ok'), 'happy', [], 2500, true);
    A.affinity?.(1);
    AstraGift.openShop();
  }
  static refuse() {
    const A = AstraGift.A;
    const s = AstraGift.load();
    AstraGift.store({ ...s, refused: (s.refused || 0) + 1, refusedAt: Date.now() });
    // иногда чуть дуется (жест pout), но без упрёков
    if (Math.random() < 0.5) A.gesture?.('pout', 2500);
    A.say(AstraGift.phrase('wish_no'), 'sad', [], 0, true);
  }

  // На ярмарке у своего отдела / в гардеробе: напомнить о желании (не чаще раза в 6 ч)
  // say(text, emotion) — свой способ сказать (в комнате домика — её облачко там)
  static async atShop(where, say = null) {
    const A = AstraGift.A;
    if (!A?.root) return;
    await AstraGift.refreshShop(true);
    const item = AstraGift.wish();
    const s = AstraGift.load();
    if (!item || Date.now() - (s.shopAt || 0) < 6 * 3600 * 1000 || (!say && (A.speaking() || A.busy))) return;
    AstraGift.store({ ...s, shopAt: Date.now() });
    const text = AstraGift.phrase(where === 'fair' ? 'wish_fair' : 'wish_wardrobe');
    const emo = where === 'fair' ? 'surprised' : 'shy';
    if (say) say(text, emo);
    else A.say(text, emo, [], 0, true);
  }
  static openShop() {
    import('../window.js').then(({ Window }) => Window.show('main', 'shop', 'astra')).catch(() => {});
  }

  // ---------- подарок ----------
  static onGift(id) {
    const A = AstraGift.A;
    if (!A?.root || !id || !AstraOutfit.isOwned(id)) return;
    const owner = AstraOutfit.key();
    import('./astraScene.js').then(({ AstraScene }) => { AstraScene.giftAt = Date.now(); }).catch(() => {});
    const s = AstraGift.load();
    AstraGift.store({ item: s.item === id ? '' : s.item, step: 0, refused: 0, lastAsk: Date.now() });
    A.affinity?.(s.item === id ? 15 : 10); // то самое, о чём мечтала — радости больше
    try { import('./astraLife.js').then(({ AstraLife }) => AstraLife.journal('gift', id)).catch(() => {}); } catch {}
    window.dispatchEvent(new CustomEvent('astra-diary-fact', { detail: { text: `игрок подарил мне наряд «${AstraOutfit.name(id)}»${s.item === id ? ' — тот самый, о котором я мечтала' : ''}` } }));
    A.hideBubble?.(true);
    A.burst?.('heart');
    A.say(AstraGift.phrase('g_thanks'), 'love', [], 0, true, true);
    // примерить — когда договорит «спасибо»
    const wear = () => {
      if (!A.root || owner !== AstraOutfit.key() || !AstraOutfit.isOwned(id)) return;
      if (A.speaking() || A.busy) { A.later(wear, 500); return; }
      AstraOutfit.set(id).then(() => { A.burst?.('spark'); A.say(AstraGift.phrase('g_wear'), 'happy', [], 0, true); });
    };
    A.later(wear, 1500);
  }
}
