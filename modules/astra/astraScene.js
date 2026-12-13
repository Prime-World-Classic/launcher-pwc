// Astra видит, что игрок делает в замке, и говорит в тему (владелец 10.11: «ОБЯЗ, чтобы она говорила
// в тему: в билде подсказывала, на ярмарке делала вид, что выбирает, приценивается, подмечает,
// богатый игрок или нет по кристаллам»).
//
// Какое окно открыто — по метке data-astra-scene, её ставит Window.show (имя метода окна: fair, top,
// quest…). Окно героя (build) ведёт astraBuildTips.js — здесь его не трогаем.
// Ярмарка: при входе оценивает кошелёк (кристаллы против цен на витрине), пока игрок ничего не
// трогает — сама подлетает к товарам и «приценивается», на выбор товара — отвечает, хватает ли, на
// покупку — радуется. Реплики без чисел, чтобы все были озвучены целиком.
// Настройка: astraScenes (вкладка «Astra» → «Комментирует, что ты делаешь»).

import { Lang } from '../lang.js';
import { Settings } from '../settings.js';
import { AstraMatch3 } from './astraMatch3.js';

const PHRASES = {
  ru: {
    fair_enter: ['О, ярмарка! Обожаю смотреть на обновки.', 'Пойдём по рядам? Я только посмотреть… честно.'],
    fair_rich: ['Ого, сколько у тебя кристаллов! Можно скупить пол-ярмарки.', 'Богатенький! Выбирай что хочешь.'],
    fair_mid: ['На что-нибудь приятное кристаллов хватит. Выберем с умом.'],
    fair_broke: ['Кристаллов почти ноль… Ну, смотреть-то бесплатно!', 'Карманы пустые, зато глаза горят.', 'Мы сегодня на экскурсии, а не за покупками, да?'],
    fair_look: ['Хм, а это миленько…', 'Так-так, что тут у нас…', 'Вот это мне бы пошло!', 'Ой, какие краски!', 'Интересная вещица.'],
    fair_pricey: ['Ой, дороговато…', 'Кусается цена!', 'За такие деньги пусть само ко мне приходит!'],
    fair_cheap: ['А вот это по карману!', 'Недорого, кстати!'],
    fair_owned: ['Это у тебя уже есть.', 'Такое у тебя уже есть, модник.'],
    fair_can: ['Хватает! Берём?', 'По карману — бери, если нравится.'],
    fair_cant: ['Не хватает кристаллов… Давай пока полюбуемся.', 'Эх, на это пока не хватает.'],
    fair_bought: ['Обновка! Тебе очень идёт.', 'Ура, покупка! Носи с удовольствием.'],
    top: ['Зал славы! Когда-нибудь ты тут будешь первым.', 'Смотрим, кто лучший? Скоро и ты тут будешь.', 'Тут собрались легенды. Место для ещё одной найдётся.'],
    history: ['Вспоминаем прошлые бои? Ошибки — лучший учитель.', 'История боёв — как дневник. Интересно почитать.'],
    inventory: ['Твои сокровища! Посмотрим, что тут у тебя.', 'Ого, сколько всего! Ничего не выбрасывай.'],
    quest: ['Задания! Проверим, что уже можно забрать.', 'Посмотрим задания — вдруг там герой в награду.'],
    farm: ['Мини-игра! Я болею за тебя.', 'Три в ряд! Кликни по мне — подскажу ход.'],
    settings: ['Настраиваешь меня? Только не делай совсем маленькой!', 'Тут можно настроить и меня. Будь нежнее.'],
    spectate: ['Смотрим чужой бой? Подмечай, как они играют.'],
  },
  en: {
    fair_enter: ['Oh, the fair! I love looking at new stuff.', 'Shall we browse? Just looking… honestly.'],
    fair_rich: ['Wow, so many crystals! You could buy half the fair.', 'Moneybags! Pick whatever you like.'],
    fair_mid: ['Enough crystals for something nice. Let us choose wisely.'],
    fair_broke: ['Almost no crystals… Well, looking is free!', 'Empty pockets, shining eyes.', 'We are sightseeing today, not shopping, right?'],
    fair_look: ['Hmm, this one is cute…', 'Let us see what we have here…', 'This would suit me!'],
    fair_pricey: ['Ouch, pricey…', 'That price bites!', 'For that money it should come to me itself!'],
    fair_cheap: ['This one is affordable!', 'Cheap, by the way!'],
    fair_owned: ['You already have this.', 'You already own this, fashionista.'],
    fair_can: ['You can afford it! Buy?', 'It fits your budget, take it if you like it.'],
    fair_cant: ['Not enough crystals… Let us just admire it.', 'Oh, not enough for this one yet.'],
    fair_bought: ['New look! It suits you.', 'Yay, a purchase! Enjoy it.'],
    top: ['The hall of fame! One day you will be first here.', 'Checking who is the best? Soon you will be here too.'],
    history: ['Remembering past battles? Mistakes are the best teacher.'],
    inventory: ['Your treasures! Let us see what you have.'],
    quest: ['Quests! Let us check what can be claimed.'],
    farm: ['A mini-game! I am cheering for you.'],
    settings: ['Tuning me? Just do not make me tiny!'],
    spectate: ['Watching someone else? Notice how they play.'],
  },
};

// окно → реплика при входе (и эмоция); fair — отдельное поведение
const SCENES = {
  top: 'proud', history: 'thinking', inventory: 'happy', quest: 'happy', farm: 'happy',
  settings: 'shy', battleSettings: 'shy', spectate: 'thinking', fair: 'happy', shop: 'happy', collection: 'happy',
};
const FAIR = new Set(['fair', 'shop', 'collection']);
const ENTER_EVERY_MS = 4 * 60 * 1000; // одно и то же окно — не чаще раза в 4 минуты
const BROWSE_MAX = 3; // сама «приценивается» не больше трёх раз за заход

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)] || '';

export class AstraScene {
  static A = null;
  static scene = '';
  static since = 0;
  static said = {};
  static fair = null;

  static on() {
    return Settings.settings?.astraScenes !== false;
  }
  static t(key) {
    const lang = PHRASES[Lang.target] ? Lang.target : 'ru';
    return PHRASES[lang][key] ?? PHRASES.ru[key];
  }
  // фраза из группы, не та же, что звучала из неё в прошлый раз
  static phrase(group) {
    const list = AstraScene.t(group) || [];
    const last = (AstraScene.lastSaid ||= {})[group];
    const A = AstraScene.A;
    // общая память Astra (не звучавшее дольше всех), и не та же, что в прошлый раз из этой группы
    const pool = list.length > 1 ? list.filter((x) => x !== last) : list;
    const s = A?.freshest ? A.freshest(pool) : pick(pool);
    AstraScene.lastSaid[group] = s;
    A?.remember?.(s);
    return s;
  }

  static attach(A) {
    AstraScene.A = A;
    AstraScene.scene = '';
    AstraScene.fair = null;
    A.on(document, 'click', AstraScene.onClick, true);
  }

  // имя открытого окна (метод Window.show) или ''
  static current() {
    const all = document.querySelectorAll('[data-astra-scene]');
    const w = all[all.length - 1];
    return w?.isConnected ? w.dataset.astraScene : '';
  }

  // Каждую секунду из AstraCompanion.tick. true — сейчас окно, обычная болтовня ждёт.
  static tick(now) {
    const A = AstraScene.A;
    if (!A?.root) return false;
    const scene = AstraScene.current();
    if (scene !== AstraScene.scene) AstraScene.enter(scene, now);
    if (!scene || scene === 'build') return Boolean(scene);
    if (!AstraScene.on() || A.chatter() === 0) return true;
    if (FAIR.has(scene)) AstraScene.fairTick(now);
    if (scene === 'farm') AstraMatch3.tick(now); // мини-игра: смотрит, хвалит, подсказывает
    return true;
  }

  static enter(scene, now) {
    const A = AstraScene.A;
    const was = AstraScene.scene;
    AstraScene.scene = scene;
    AstraScene.since = now;
    if (FAIR.has(was) && AstraScene.fair?.away) A.flyHome?.();
    AstraScene.fair = FAIR.has(scene) ? { browses: 0, next: now + rnd(9000, 13000), balance: AstraScene.balance(), away: false, selAt: 0 } : null;
    if (!scene || !SCENES[scene] || !AstraScene.on() || A.chatter() === 0) return;
    const key = FAIR.has(scene) ? 'fair_enter' : scene === 'battleSettings' ? 'settings' : scene;
    if (now - (AstraScene.said[key] || 0) < ENTER_EVERY_MS) return;
    AstraScene.said[key] = now;
    A.later(() => {
      if (AstraScene.scene !== scene) return;
      A.say(AstraScene.phrase(key), SCENES[scene], [], 0, true);
      // на ярмарке следом — оценка кошелька (встанет в очередь, договорив приветствие)
      if (FAIR.has(scene)) A.later(() => AstraScene.wallet(), 600);
    }, 1400);
  }

  // ---------- ярмарка ----------
  static balance() {
    const n = Number(String(document.querySelector('#wfair .fair-balance')?.textContent || '').replace(/\D/g, ''));
    return Number.isFinite(n) ? n : 0;
  }
  // товары на витрине: цена, своё ли, карточка
  static cards() {
    // видны целиком: между панелью поиска и подвалом с таймером (список прокручивается)
    const top = document.querySelector('#wfair .fair-toolbar')?.getBoundingClientRect().bottom ?? 0;
    const bottom = document.querySelector('#wfair .fair-footer')?.getBoundingClientRect().top ?? innerHeight;
    const box = { top, bottom };
    return [...document.querySelectorAll('#wfair .fair-card')].map((el) => ({
      el,
      price: Number(el.fairItem?.price) || 0,
      owned: !el.querySelector('.fair-price--crystals'),
      r: el.getBoundingClientRect(),
    })).filter((c) => c.r.width && (!box || (c.r.top >= box.top - 2 && c.r.bottom <= box.bottom + 2)));
  }
  // богатый / средний / «на экскурсии»: кристаллы против цен того, чего у игрока ещё нет
  static tier(balance, prices) {
    const list = prices.filter((p) => p > 0);
    if (!list.length) return balance >= 2000 ? 'rich' : balance < 50 ? 'broke' : 'mid';
    const min = Math.min(...list), max = Math.max(...list);
    if (balance < min) return 'broke';
    if (balance >= max) return 'rich';
    return 'mid';
  }
  static wallet() {
    const f = AstraScene.fair;
    if (!f) return;
    f.balance = AstraScene.balance();
    const tier = AstraScene.tier(f.balance, AstraScene.cards().filter((c) => !c.owned).map((c) => c.price));
    const emo = { rich: 'surprised', mid: 'happy', broke: 'wink' }[tier];
    AstraScene.A.say(AstraScene.phrase('fair_' + tier), emo, [], 0, true);
  }

  static fairTick(now) {
    const A = AstraScene.A;
    const f = AstraScene.fair;
    if (!f) return;
    // кристаллов стало меньше — купил
    const bal = AstraScene.balance();
    // подарок ей самой (astraGift.js) — благодарит там, «обновка тебе идёт» тут не к месту
    if (bal < f.balance && Date.now() - (AstraScene.giftAt || 0) > 15000) {
      A.gesture?.('cheer', 2400);
      A.say(AstraScene.phrase('fair_bought'), 'love', [], 0, true);
    }
    f.balance = bal;
    // сама приценивается: игрок пару секунд ничего не трогает, она молчит, не больше трёх раз
    if (f.away || f.browses >= BROWSE_MAX || now < f.next || A.speaking() || A.busy || now - A.lastInput < 2000) return;
    const cards = AstraScene.cards().filter((c) => !c.owned);
    if (!cards.length) return;
    const c = pick(cards);
    f.browses++;
    f.next = now + rnd(14000, 22000);
    AstraScene.browse(c);
  }
  static async browse(c) {
    const A = AstraScene.A;
    const f = AstraScene.fair;
    f.away = true;
    A.hideBubble();
    A.setEmotion('thinking');
    // встаёт сбоку от товара (не закрывая его), «разглядывает» — рука у подбородка, поза «думает»,
    // потом говорит о цене. Справа нет места — встаёт слева.
    const w = A.parts.body.getBoundingClientRect().width;
    const right = c.r.right + w * 0.45 < innerWidth;
    await A.flyTo(right ? c.r.right + w * 0.38 : c.r.left - w * 0.38, c.r.top + c.r.height * 0.6, 700);
    c.el.classList.add('astra-looking');
    A.later(() => {
      if (AstraScene.fair !== f) return;
      const say = Math.random() < 0.4 ? 'fair_look' : c.price > f.balance ? 'fair_pricey' : 'fair_cheap';
      A.say(AstraScene.phrase(say), say === 'fair_pricey' ? 'surprised' : say === 'fair_cheap' ? 'happy' : 'thinking', [], 2500, true);
    }, 900);
    A.later(async () => {
      c.el.classList.remove('astra-looking');
      if (AstraScene.fair !== f || !f.away) return;
      f.away = false;
      await A.flyHome();
    }, 5200);
  }
  // игрок выбрал товар — хватает ли кристаллов (если она уже говорит — молчит, не копит очередь)
  static onClick(e) {
    const f = AstraScene.fair;
    const A = AstraScene.A;
    if (!f || !AstraScene.on() || !A?.root || A.chatter() === 0) return;
    const card = e.target?.closest?.('#wfair .fair-card');
    if (!card || e.target.closest('.fair-price')) return; // кнопка цены — это покупка, о ней скажет fairTick
    const now = Date.now();
    if (now - f.selAt < 1500) return;
    f.selAt = now;
    f.next = Math.max(f.next, now + 15000); // игрок выбирает сам — она пока не уходит «прицениваться»
    const owned = !card.querySelector('.fair-price--crystals');
    const price = Number(card.fairItem?.price) || 0;
    const key = owned ? 'fair_owned' : price <= AstraScene.balance() ? 'fair_can' : 'fair_cant';
    const reply = { text: AstraScene.phrase(key), emotion: key === 'fair_cant' ? 'sad' : key === 'fair_can' ? 'happy' : 'wink', actions: [], stay: 0, force: true, sel: true };
    // она говорит — ответ на выбор встаёт первым в очередь, прошлый ответ о другом товаре выкидывается
    if (A.speaking()) { A.queue = [reply, ...(A.queue || []).filter((q) => !q.sel)]; return; }
    A.later(() => A.say(reply.text, reply.emotion, [], 0, true), 350);
  }
}
