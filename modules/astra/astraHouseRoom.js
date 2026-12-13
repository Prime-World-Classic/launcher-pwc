// «В гостях у Астры» — интерьер домика и гардероб (владелец 10.11: «интерфейс домика на заднем плане, выбирать
// вещи, а она стоит и примеряет; пока тестовый вариант»).
//
// Окно поверх замка (клик по домику). Слева — комната «Звёздная обитель» (рисунок + живой свет, см. ROOM_ART), посередине Astra в полный рост (кадры content/img/astra/full), справа — гардероб:
//  - «Платье»: оттенок (пока перекраска фильтром — меняет и волосы, это тест);
//  - «Аксессуары»: корона, бант, цветок, шляпка, очки, ушки — значки поверх головы (заглушки до арта).
// Выбрала — «примеряет»: поворот, поза, реплика «Как тебе?». «Сохранить образ» — запоминается (localStorage
// игрока), «Снять всё» — обратно. Образ пока только в домике (в углу экрана — следующий шаг, когда будет арт).
import { Lang } from '../lang.js';
import { AstraOutfit, OUTFITS } from './astraOutfit.js';
import { AstraGift } from './astraGift.js';
import { AstraPuppet } from './astraPuppet.js';

const PHRASES = {
  ru: {
    w_enter: ['Добро пожаловать ко мне домой! Хочешь, примерю что-нибудь?', 'Заходи! У меня тут гардероб — поможешь выбрать?'],
    w_try: ['Как тебе? Мне идёт?', 'Ой, а это мило!', 'Покручусь перед зеркалом…', 'Хм, смело. Мне нравится!'],
    w_save: ['Запомню этот образ!', 'Решено — так и хожу!'],
    w_reset: ['Вернулась к любимому платью.'],
    w_outfit_autumn: ['Осенний образ! Берет, шарф — и тёплый чай.', 'Обожаю этот шарф. Он пахнет листьями.', 'Осень — моё время. Как тебе берет?'],
    w_outfit_default: ['Снова моё любимое платье.', 'Классика! В нём я колдую лучше всего.'],
    w_outfit_winter: ['Зимний образ! Шапка с помпоном — и никакой мороз не страшен.', 'Варежки тёплые-тёплые. Потрогай!', 'Снежинки на пуговицах — это я сама придумала.'],
    w_outfit_adornia: ['Принцесса Адорнии к вашим услугам!', 'Тиара не слишком? Ну, может, чуть-чуть.', 'В этом платье хочется танцевать на балу.'],
    w_outfit_summer: ['Летний сарафан! Сразу пахнет морем.', 'Шляпка от солнца — и можно гулять весь день.', 'В нём так легко, будто я сейчас взлечу.'],
    w_outfit_starlight: ['Звёздная волшебница! Видишь созвездия на платье?', 'В этом наряде моя магия сияет ярче.', 'Полумесяц в волосах — мой талисман.'],
    w_outfit_witch: ['Ведьмочка вышла на охоту… за конфетами!', 'Шляпка маленькая, зато колдовская.', 'Полосатые чулки — это обязательно. Таковы правила.'],
    w_outfit_sakura: ['Юката с сакурой! Пойдём на праздник фонариков?', 'Смотри, какой бант на спине.', 'Заколка с цветами звенит, когда я иду.'],
    w_outfit_pajama: ['Пижамка! Можно я сегодня никуда не пойду?', 'Тапочки-зайчики — самые мягкие на свете.', 'Маска для сна с ушками. Не смейся!'],
    w_outfit_evening: ['Вечернее платье. Я сегодня особенная.', 'Блёстки как звёзды. Красиво, правда?', 'В таком платье только на самый важный вечер.'],
    w_outfit_casual: ['Городской стиль! Худи — это очень удобно.', 'Наушники на шее — вдруг захочется музыки.', 'В рюкзаке у меня секреты. Не подглядывай!'],
    w_outfit_doct: ['Докт-механик к работе готова!', 'Очки на голове — вдруг что-то взорвётся.', 'Шестерёнки в ушах — это не странно, это стиль.'],
    w_outfit_wanderer: ['Наряд странницы! Дорога зовёт — пойдём?', 'Бусы из бирюзы — каждая из нового города.', 'Сапоги крепкие: в них хоть на край света.'],
    title: 'В гостях у Астры',
    outfit: 'Образ',
    dress: 'Оттенок',
    acc: 'Аксессуары',
    save: 'Сохранить образ',
    reset: 'Снять всё',
    close: 'Закрыть',
    note: 'Образ носится везде: в углу, на прогулке, в мини-игре. Оттенок — пока только дома.',
    locked: 'На ярмарке',
    lockedHint: '— подарок Астре с ярмарки',
    diary: 'Дневник Астры',
  },
  en: {
    w_enter: ['Welcome to my home! Want me to try something on?', 'Come in! I have a wardrobe here — help me choose?'],
    w_try: ['How do I look?', 'Oh, this is cute!', 'Let me twirl in front of the mirror…', 'Bold. I like it!'],
    w_save: ['I will remember this look!', 'Decided — I am wearing it!'],
    w_reset: ['Back to my favourite dress.'],
    w_outfit_autumn: ['Autumn look! A beret, a scarf — and warm tea.'],
    w_outfit_default: ['My favourite dress again.'],
    w_outfit_winter: ['Winter look! A pompom hat — and no frost can scare me.'],
    w_outfit_adornia: ['The Princess of Adornia at your service!'],
    w_outfit_summer: ['A summer sundress! I can almost smell the sea.'],
    w_outfit_starlight: ['The starlight sorceress! See the constellations on my dress?'],
    w_outfit_witch: ['A little witch is out hunting… for sweets!'],
    w_outfit_sakura: ['A sakura yukata! Shall we go to the lantern festival?'],
    w_outfit_pajama: ['Pajamas! Can I just stay home today?'],
    w_outfit_evening: ['An evening gown. I feel special tonight.'],
    w_outfit_casual: ['City casual! Hoodies are so comfy.'],
    w_outfit_doct: ['Doct mechanic, ready to work!'],
    w_outfit_wanderer: ['A wanderer’s dress! The road calls — shall we go?'],
    title: 'Visiting Astra',
    outfit: 'Look',
    dress: 'Tint',
    acc: 'Accessories',
    save: 'Save look',
    reset: 'Take off all',
    close: 'Close',
    note: 'The look is worn everywhere. Tint is home-only for now.',
    locked: 'At the fair',
    lockedHint: '— a gift for Astra from the fair',
    diary: 'Astra’s diary',
  },
};

// оттенок платья (hue-rotate от фиолетового) — тест
const DRESSES = [
  { id: 'violet', name: { ru: 'Фиолетовое', en: 'Violet' }, filter: '' },
  { id: 'azure', name: { ru: 'Лазурное', en: 'Azure' }, filter: 'hue-rotate(-60deg) saturate(1.1)' },
  { id: 'scarlet', name: { ru: 'Алое', en: 'Scarlet' }, filter: 'hue-rotate(70deg) saturate(1.2)' },
  { id: 'emerald', name: { ru: 'Изумрудное', en: 'Emerald' }, filter: 'hue-rotate(-150deg)' },
  { id: 'snow', name: { ru: 'Снежное', en: 'Snow' }, filter: 'saturate(0.15) brightness(1.25)' },
  { id: 'rose', name: { ru: 'Розовое', en: 'Rose' }, filter: 'hue-rotate(40deg) saturate(1.1) brightness(1.08)' },
  { id: 'gold', name: { ru: 'Золотое', en: 'Golden' }, filter: 'hue-rotate(120deg) saturate(1.3) brightness(1.1)' },
  { id: 'midnight', name: { ru: 'Полночное', en: 'Midnight' }, filter: 'hue-rotate(-25deg) brightness(0.78) saturate(1.2)' },
  { id: 'mint', name: { ru: 'Мятное', en: 'Mint' }, filter: 'hue-rotate(-120deg) saturate(0.8) brightness(1.15)' },
  { id: 'sunset', name: { ru: 'Закатное', en: 'Sunset' }, filter: 'hue-rotate(95deg) saturate(1.5)' },
];
// аксессуары — значки поверх головы (до арта): где сидят (доля ширины/высоты фигуры) и размер
const ACCESSORIES = [
  { id: 'crown', icon: '👑', name: { ru: 'Корона', en: 'Crown' }, x: 0.5, y: 0.05, s: 0.16 },
  { id: 'bow', icon: '🎀', name: { ru: 'Бант', en: 'Bow' }, x: 0.62, y: 0.08, s: 0.12 },
  { id: 'flower', icon: '🌸', name: { ru: 'Цветок', en: 'Flower' }, x: 0.4, y: 0.09, s: 0.1 },
  { id: 'hat', icon: '🎩', name: { ru: 'Шляпка', en: 'Hat' }, x: 0.5, y: 0.02, s: 0.17 },
  { id: 'glasses', icon: '🕶️', name: { ru: 'Очки', en: 'Glasses' }, x: 0.5, y: 0.135, s: 0.11 },
  { id: 'ears', icon: '🐱', name: { ru: 'Ушки', en: 'Cat ears' }, x: 0.5, y: 0.03, s: 0.15 },
  { id: 'leaf', icon: '🍁', name: { ru: 'Кленовый лист', en: 'Maple leaf' }, x: 0.38, y: 0.1, s: 0.09 },
  { id: 'snowflake', icon: '❄️', name: { ru: 'Снежинка', en: 'Snowflake' }, x: 0.62, y: 0.1, s: 0.09 },
  { id: 'star', icon: '⭐', name: { ru: 'Звёздочка', en: 'Star' }, x: 0.6, y: 0.06, s: 0.09 },
  { id: 'butterfly', icon: '🦋', name: { ru: 'Бабочка', en: 'Butterfly' }, x: 0.36, y: 0.07, s: 0.1 },
  { id: 'headphones', icon: '🎧', name: { ru: 'Наушники', en: 'Headphones' }, x: 0.5, y: 0.07, s: 0.17 },
  { id: 'halo', icon: '💫', name: { ru: 'Сияние', en: 'Halo' }, x: 0.5, y: -0.01, s: 0.14 },
  { id: 'mask', icon: '🎭', name: { ru: 'Маска', en: 'Mask' }, x: 0.5, y: 0.13, s: 0.11 },
  { id: 'heart', icon: '💜', name: { ru: 'Сердечко', en: 'Heart' }, x: 0.5, y: 0.3, s: 0.07 },
];
// аксессуары пока убраны (владелец 11.11) — вернуть: true
const SHOW_ACC = false;
const POSES = ['idle', 'love', 'wave', 'cheer', 'surprised', 'talk'];

// Комната (владелец 03.12, по его картинке «Звёздная обитель»): фон — его рисунок img/astra/room/room.webp (нарисованная
// Astra и заголовок стёрты и дорисованы по окружению; на её место встаёт наша фигура — .astra-room__fig стоит ровно там,
// где стояла нарисованная). Поверх — живой свет: огонь камина, свечи, фонари и кристаллы мерцают (glow — места в % от
// сцены), кошка сопит; вечером в окне ночь. При prefers-reduced-motion — без движения.
const GLOWS = [
  ['fire', 89, 54, 15], ['candle', 81.5, 27, 4], ['candle', 84, 28, 4], ['lamp', 5.5, 72, 6], ['lamp', 35.4, 20, 4.5],
  ['lamp', 65, 14, 4.5], ['lamp', 40.5, 31, 4], ['lamp', 65, 45, 4], ['crystal', 28, 45, 5], ['crystal', 46.6, 29, 4], ['crystal', 66.5, 19, 4.5],
];
// Куда Astra ходит по комнате, пока её не трогают (владелец 03.12: «пока её не трогают — чтобы передвигалась»):
// точка ступней в % рисунка (x, снизу), масштаб по глубине, что делает на месте и что говорит (не всегда).
const SPOTS = [
  { id: 'home', x: 51.06, b: 12.7, s: 1, poses: ['stretch', 'yawn', 'idle'], say: { ru: ['Хорошо дома…', 'Мур. То есть… я хотела сказать — уютно!'], en: ['It is nice to be home…', 'Purr. I mean… it is cosy!'] } },
  { id: 'window', x: 23.4, b: 22.6, s: 0.9, poses: ['look-up-back'], say: { ru: ['Какая сегодня долина красивая…', 'Отсюда видно Адорнийский замок.'], en: ['The valley is so beautiful today…', 'You can see the Adornian castle from here.'] } },
  { id: 'desk', x: 37.8, b: 28.5, s: 0.84, poses: ['cast', 'point-up'], say: { ru: ['Посмотрим, что покажет кристалл…', 'Записываю наши бои в звёздную книгу.'], en: ['Let us see what the crystal shows…', 'I am writing our battles into the star book.'] } },
  { id: 'cat', x: 60.5, b: 10.9, s: 1.02, sit: true, poses: ['love'], say: { ru: ['Тише, Звёздочка спит.', 'Посижу с тобой, пушистая.', 'Кто тут самая пушистая? Ты!'], en: ['Shh, Starlet is sleeping.', 'I will sit with you, fluffy.', 'Who is the fluffiest here? You are!'] } },
];
const IDLE_MS = 12000; // столько без действий игрока — и она идёт бродить
const STEP_PER_S = 9; // % ширины рисунка в секунду
const WALK_FPS = 10;

const ROOM_ART = `<div class="astra-room__stage"><div class="astra-room__bg"></div><div class="astra-room__night"></div>${GLOWS.map(([k, x, y, r], i) => `<i class="astra-room__glow astra-room__glow--${k}" style="left:${x}%;top:${y}%;--r:${r}cqh;animation-delay:${(-i * 0.37).toFixed(2)}s"></i>`).join('')}<span class="astra-room__zzz" style="left:72%;top:73%">z</span></div>`;

export class AstraHouseRoom {
  static A = null;
  static el = null;
  static look = { dress: 'violet', acc: [] };

  static t(key) {
    const lang = PHRASES[Lang.target] ? Lang.target : 'ru';
    return PHRASES[lang][key] ?? PHRASES.ru[key];
  }
  static phrase(group) {
    const A = AstraHouseRoom.A;
    const list = AstraHouseRoom.t(group) || [];
    const s = (A?.freshest ? A.freshest(list) : list[0]) || '';
    A?.remember?.(s);
    return s;
  }
  static nm(o) {
    return o.name[Lang.target] || o.name.ru;
  }
  static key() {
    return 'astra_look_' + (AstraHouseRoom.A?.key?.() || '0');
  }
  static load() {
    try { const v = JSON.parse(localStorage.getItem(AstraHouseRoom.key()) || 'null'); if (v && typeof v === 'object') return { dress: v.dress || 'violet', acc: Array.isArray(v.acc) ? v.acc : [] }; } catch {}
    return { dress: 'violet', acc: [] };
  }
  static save() {
    try { localStorage.setItem(AstraHouseRoom.key(), JSON.stringify(AstraHouseRoom.look)); } catch {}
  }

  static isOpen() {
    return Boolean(AstraHouseRoom.el?.isConnected);
  }
  static open(A) {
    AstraHouseRoom.A = A;
    if (AstraHouseRoom.isOpen()) return;
    AstraHouseRoom.look = AstraHouseRoom.load();
    const t = AstraHouseRoom.t.bind(AstraHouseRoom);
    const el = document.createElement('div');
    el.className = 'astra-room';
    // ночью за окном темно и видна луна, днём — долина Prime World
    const hour = new Date().getHours();
    if (hour >= 20 || hour < 7) el.classList.add('is-night');
    el.innerHTML = `
      <div class="astra-room__win" role="dialog" aria-modal="true" aria-label="${t('title')}">
        <div class="astra-room__title">${t('title')}</div>
        <button type="button" class="astra-room__x" aria-label="${t('close')}">×</button>
        <div class="astra-room__scene">
          ${ROOM_ART}
          <div class="astra-room__fig"><div class="astra-room__shadow"></div><img alt="" draggable="false"><canvas class="astra-room__puppet" aria-hidden="true"></canvas><div class="astra-room__acc"></div></div>
          <div class="astra-room__bubble" hidden></div>
        </div>
        <div class="astra-room__side">
          <div class="astra-room__head">
            <div class="astra-room__hdr astra-room__hdr--first">${t('outfit')}</div>
            <div class="astra-room__hint">🔒 ${t('lockedHint')}</div>
          </div>
          <div class="astra-room__list">
            <div class="astra-room__grid astra-room__grid--outfit"></div>
            <div class="astra-room__hdr">${t('dress')}</div>
            <div class="astra-room__grid astra-room__grid--dress"></div>
            ${SHOW_ACC ? `<div class="astra-room__hdr">${t('acc')}</div>
            <div class="astra-room__grid astra-room__grid--acc"></div>` : ''}
            <div class="astra-room__note">${t('note')}</div>
          </div>
          <div class="astra-room__foot">
            <div class="astra-room__btns">
              <button type="button" class="astra-room__btn is-primary" data-act="save">${t('save')}</button>
              <button type="button" class="astra-room__btn" data-act="reset">${t('reset')}</button>
            </div>
            <button type="button" class="astra-room__btn astra-room__btn--diary" data-act="diary">📖 ${t('diary')}</button>
          </div>
        </div>
      </div>`;
    el.addEventListener('pointerdown', (e) => { if (e.target === el) AstraHouseRoom.close(); });
    el.querySelector('.astra-room__x').addEventListener('click', () => AstraHouseRoom.close());
    const dressGrid = el.querySelector('.astra-room__grid--dress');
    for (const d of DRESSES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'astra-room__item astra-room__item--dress';
      b.dataset.id = d.id;
      b.innerHTML = `<span class="astra-room__swatch" style="filter:${d.filter || 'none'}"></span><span>${AstraHouseRoom.nm(d)}</span>`;
      b.addEventListener('click', () => AstraHouseRoom.tryDress(d.id));
      dressGrid.append(b);
    }
    const outfitGrid = el.querySelector('.astra-room__grid--outfit');
    for (const o of OUTFITS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'astra-room__item astra-room__item--outfit';
      b.dataset.id = o.id;
      const own = AstraOutfit.isOwned(o.id);
      if (!own) b.classList.add('is-locked');
      // не подарен — под замком; клик ведёт в её отдел на ярмарке (подарить)
      const name = o[Lang.target] || o.ru;
      // портрет на вешалке; не подарен — золотой замок на портрете, подсказка — во всплывашке и под заголовком
      b.innerHTML = `<span class="astra-room__ophoto"><img class="astra-room__oicon" alt="" draggable="false" src="${AstraOutfit.icon(o.id)}">${own ? '' : '<span class="astra-room__lock" aria-hidden="true">🔒</span>'}</span><span class="astra-room__oname">${name}</span>`;
      b.title = own ? name : `${name} — ${t('locked')}`;
      if (!own) b.setAttribute('aria-label', `${name}, ${t('locked')}`);
      b.addEventListener('click', () => {
        if (AstraOutfit.isOwned(o.id)) { AstraHouseRoom.tryOutfit(o.id); return; }
        AstraHouseRoom.close();
        AstraGift.openShop();
      });
      outfitGrid.append(b);
    }
    // все образы подарены — подсказка про замки не нужна
    el.querySelector('.astra-room__hint').hidden = OUTFITS.every((o) => AstraOutfit.isOwned(o.id));
    const accGrid = el.querySelector('.astra-room__grid--acc');
    for (const a of SHOW_ACC ? ACCESSORIES : []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'astra-room__item';
      b.dataset.id = a.id;
      b.innerHTML = `<span class="astra-room__icon">${a.icon}</span><span>${AstraHouseRoom.nm(a)}</span>`;
      b.addEventListener('click', () => AstraHouseRoom.toggleAcc(a.id));
      accGrid.append(b);
    }
    // дневник грузится по клику: он тянет «Статистику» (stats.js), домику она не нужна
    el.querySelector('[data-act="diary"]').addEventListener('click', () => import('./astraDiary.js').then(({ AstraDiary }) => AstraDiary.open()).catch(() => {}));
    el.querySelector('[data-act="save"]').addEventListener('click', () => { AstraHouseRoom.save(); AstraHouseRoom.pose('love'); AstraHouseRoom.say(AstraHouseRoom.phrase('w_save'), 'love'); });
    el.querySelector('[data-act="reset"]').addEventListener('click', () => { AstraHouseRoom.look = { dress: 'violet', acc: [] }; AstraOutfit.set('default').then(() => AstraHouseRoom.render()); AstraHouseRoom.render(); AstraHouseRoom.pose('idle'); AstraHouseRoom.say(AstraHouseRoom.phrase('w_reset'), 'happy'); });
    AstraHouseRoom.onKey = (e) => { if (e.key === 'Escape') AstraHouseRoom.close(); };
    document.addEventListener('keydown', AstraHouseRoom.onKey);
    document.body.append(el);
    AstraHouseRoom.el = el;
    el.querySelector('.astra-room__x').focus();
    AstraHouseRoom.render();
    const fig = el.querySelector('.astra-room__fig');
    AstraHouseRoom.puppet = new AstraPuppet(fig.querySelector('img'), fig.querySelector('canvas'));
    fig.classList.toggle('has-puppet', AstraHouseRoom.puppet.ok);
    AstraHouseRoom.pose('wave');
    AstraHouseRoom.say(AstraHouseRoom.phrase('w_enter'), 'happy');
    AstraHouseRoom.blink();
    AstraHouseRoom.at = SPOTS[0];
    AstraHouseRoom.pos = null;
    for (const side of ['front', 'back']) for (let i = 1; i <= 6; i++) new Image().src = AstraOutfit.src(`full/walk-${side}-${i}`);
    AstraHouseRoom.touch(false);
    // любое действие игрока в комнате — она возвращается в середину и ждёт; без действий — снова бродит
    el.addEventListener('pointerdown', (e) => { if (e.target.closest('.astra-room__side, .astra-room__x')) AstraHouseRoom.touch(true); }, true);
    // мечтает о наряде — намекнёт и тут (не чаще раза в 6 ч)
    setTimeout(() => { if (AstraHouseRoom.isOpen()) AstraGift.atShop('wardrobe', (text) => AstraHouseRoom.say(text, 'shy')).catch(() => {}); }, 4500);
  }
  static close() {
    AstraHouseRoom.stopWalk();
    clearTimeout(AstraHouseRoom.wanderTimer);
    clearTimeout(AstraHouseRoom.poseTimer);
    clearTimeout(AstraHouseRoom.blinkTimer);
    document.removeEventListener('keydown', AstraHouseRoom.onKey);
    AstraHouseRoom.puppet?.destroy?.();
    AstraHouseRoom.puppet = null;
    AstraHouseRoom.el?.remove();
    AstraHouseRoom.el = null;
  }

  // ---------- вид ----------
  static render() {
    const el = AstraHouseRoom.el;
    if (!el) return;
    const look = AstraHouseRoom.look;
    const d = DRESSES.find((x) => x.id === look.dress) || DRESSES[0];
    el.querySelector('.astra-room__fig img').style.filter = d.filter || '';
    el.querySelector('.astra-room__mirror-glass')?.style.setProperty('--dress', d.filter || 'none');
    const acc = el.querySelector('.astra-room__acc');
    acc.replaceChildren();
    for (const id of SHOW_ACC ? look.acc : []) {
      const a = ACCESSORIES.find((x) => x.id === id);
      if (!a) continue;
      const s = document.createElement('span');
      s.className = 'astra-room__acc-item';
      s.textContent = a.icon;
      s.style.left = a.x * 100 + '%';
      s.style.top = a.y * 100 + '%';
      s.style.fontSize = `calc(var(--fig-h) * ${a.s})`;
      acc.append(s);
    }
    for (const b of el.querySelectorAll('.astra-room__item--dress')) b.classList.toggle('is-on', b.dataset.id === look.dress);
    for (const b of el.querySelectorAll('.astra-room__item--outfit')) b.classList.toggle('is-on', b.dataset.id === AstraOutfit.id);
    const img = el.querySelector('.astra-room__fig img');
    if (AstraHouseRoom.cur) img.src = AstraOutfit.src('full/' + AstraHouseRoom.cur);
    for (const b of el.querySelectorAll('.astra-room__grid--acc .astra-room__item')) b.classList.toggle('is-on', look.acc.includes(b.dataset.id));
  }
  static pose(name, back = 2600) {
    const img = AstraHouseRoom.el?.querySelector('.astra-room__fig img');
    if (!img) return;
    AstraHouseRoom.cur = name;
    img.src = AstraOutfit.src('full/' + name);
    clearTimeout(AstraHouseRoom.poseTimer);
    if (name !== 'idle' && back) AstraHouseRoom.poseTimer = setTimeout(() => AstraHouseRoom.pose('idle', 0), back);
  }
  static blink() {
    clearTimeout(AstraHouseRoom.blinkTimer);
    AstraHouseRoom.blinkTimer = setTimeout(() => {
      const img = AstraHouseRoom.el?.querySelector('.astra-room__fig img');
      if (!img) return;
      // живая Astra с ригом моргает сама (astraPuppet.js eyesNow) — кадр blink не нужен
      if (img.src.endsWith('/idle.webp') && !AstraHouseRoom.puppet?.rigOn?.()) { img.src = AstraOutfit.src('full/blink'); setTimeout(() => { if (img.src.endsWith('/blink.webp')) img.src = AstraOutfit.src('full/idle'); }, 160); }
      AstraHouseRoom.blink();
    }, 2500 + Math.random() * 3000);
  }
  // ---------- бродит по комнате ----------
  static reduced() {
    return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }
  // игрок что-то сделал: home — вернуться в середину; бродить снова — через IDLE_MS тишины
  static touch(home) {
    clearTimeout(AstraHouseRoom.wanderTimer);
    if (home && AstraHouseRoom.at?.id !== 'home') AstraHouseRoom.walkTo(SPOTS[0], 1.8);
    if (!AstraHouseRoom.reduced()) AstraHouseRoom.wanderTimer = setTimeout(() => AstraHouseRoom.wander(), IDLE_MS);
  }
  static async wander() {
    if (!AstraHouseRoom.isOpen()) return;
    const from = AstraHouseRoom.at || SPOTS[0];
    const next = SPOTS.filter((x) => x !== from);
    const to = next[Math.floor(Math.random() * next.length)];
    const ok = await AstraHouseRoom.walkTo(to, 1);
    if (!ok || !AstraHouseRoom.isOpen()) return;
    if (to.sit) {
      // садится на ковёр рядом с кошкой и сидит до следующей прогулки
      AstraHouseRoom.pose('sit-down', 0);
      setTimeout(() => { if (AstraHouseRoom.at === to) { AstraHouseRoom.pose('sit', 0); AstraHouseRoom.sitting = true; } }, 450);
    } else AstraHouseRoom.pose(to.poses[Math.floor(Math.random() * to.poses.length)], 3200);
    const lines = to.say[Lang.target] || to.say.ru;
    if (Math.random() < 0.5) AstraHouseRoom.say(lines[Math.floor(Math.random() * lines.length)], 'happy');
    clearTimeout(AstraHouseRoom.wanderTimer);
    AstraHouseRoom.wanderTimer = setTimeout(() => AstraHouseRoom.wander(), 6000 + Math.random() * 6000);
  }
  static stopWalk() {
    if (AstraHouseRoom.walkRun) {
      cancelAnimationFrame(AstraHouseRoom.walkRun.raf);
      AstraHouseRoom.walkRun.done(false);
      AstraHouseRoom.walkRun = null;
      AstraHouseRoom.puppet?.walking?.(0);
      AstraHouseRoom.el?.querySelector('.astra-room__fig')?.style.setProperty('--bob', '0%');
    }
  }
  // идёт к месту: кадры ходьбы (к зрителю / от зрителя, влево — зеркально), глубина — масштаб; → true, если дошла
  static walkTo(spot, fast = 1) {
    AstraHouseRoom.stopWalk();
    const fig = AstraHouseRoom.el?.querySelector('.astra-room__fig');
    const img = fig?.querySelector('img');
    if (!fig || !img) return Promise.resolve(false);
    clearTimeout(AstraHouseRoom.poseTimer);
    const cur = AstraHouseRoom.pos || { x: SPOTS[0].x, b: SPOTS[0].b, s: SPOTS[0].s };
    const set = (p) => {
      AstraHouseRoom.pos = p;
      fig.style.setProperty('--fx', p.x.toFixed(2));
      fig.style.setProperty('--fb', p.b.toFixed(2));
      fig.style.setProperty('--fs', p.s.toFixed(3));
    };
    if (AstraHouseRoom.reduced()) {
      set({ x: spot.x, b: spot.b, s: spot.s });
      AstraHouseRoom.at = spot;
      return Promise.resolve(true);
    }
    const dx = spot.x - cur.x, db = spot.b - cur.b;
    const dist = Math.hypot(dx, db * 1.6);
    const side = db > Math.abs(dx) * 0.25 ? 'back' : 'front'; // дальше вглубь — со спины
    const left = dx < 0;
    const P = AstraHouseRoom.puppet;
    AstraHouseRoom.at = null;
    return new Promise((done) => {
      const run = { done, raf: 0 };
      AstraHouseRoom.walkRun = run;
      // встать (если сидела), повернуться (если смотрела в другую сторону) — и только потом идти
      let delay = 0;
      if (AstraHouseRoom.sitting) { AstraHouseRoom.sitting = false; AstraHouseRoom.pose('sit-down', 0); delay += 380; }
      if (img.classList.contains('is-left') !== left) {
        setTimeout(() => { if (AstraHouseRoom.walkRun === run) { img.classList.toggle('is-left', left); AstraHouseRoom.pose('idle', 0); } }, delay);
        delay += 160;
      }
      // скорость: разгон и торможение (smoothstep по пути); кадр шага — по пройденному пути, а не по времени,
      // поэтому ноги не скользят: 6 кадров = STRIDE % ширины рисунка (на масштабе 1)
      const STRIDE = 6.2;
      const dur = Math.max(0.35, dist / (STEP_PER_S * fast)) * 1.25;
      const startWalk = () => {
        if (AstraHouseRoom.walkRun !== run) return;
        run.t0 = performance.now();
        P?.walking?.(left ? -1 : 1);
        const step = (now) => {
          const tl = Math.min(1, Math.max(0, (now - run.t0) / 1000 / dur));
          const e = tl * tl * (3 - 2 * tl);
          const p = { x: cur.x + dx * e, b: cur.b + db * e, s: cur.s + (spot.s - cur.s) * e };
          set(p);
          if (P) P.warm = AstraHouseRoom.warmAt(p.x);
          const travelled = dist * e;
          const phase = travelled / (STRIDE * p.s) * 6;
          fig.style.setProperty('--bob', (-0.9 * Math.sin((Math.PI * phase) / 3) ** 2).toFixed(3) + '%');
          if (tl >= 1) {
            AstraHouseRoom.walkRun = null;
            AstraHouseRoom.at = spot;
            fig.style.setProperty('--bob', '0%');
            P?.walking?.(0);
            img.classList.toggle('is-left', spot.x < 45); // у окна и стола — лицом к ним
            AstraHouseRoom.pose('idle', 0);
            done(true);
            return;
          }
          const name = `walk-${side}-${(Math.floor(phase) % 6) + 1}`;
          if (run.last !== name) { run.last = name; AstraHouseRoom.cur = name; img.src = AstraOutfit.src('full/' + name); }
          run.raf = requestAnimationFrame(step);
        };
        run.raf = requestAnimationFrame(step);
      };
      if (delay) setTimeout(startWalk, delay); else startWalk();
    });
  }
  // свет комнаты по месту: у камина (справа) — тёплый, у окна (слева) — прохладный
  static warmAt(x) {
    const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    return 0.35 * ss(55, 78, x) - 0.25 * (1 - ss(18, 40, x));
  }
  // реплика: в облачке комнаты; голос — как обычно (AstraVoice через say не идём: облачко своё)
  static say(text, emotion) {
    const bub = AstraHouseRoom.el?.querySelector('.astra-room__bubble');
    if (!bub) return;
    bub.textContent = text;
    // рот двигается, пока идёт реплика (примерно по длине текста)
    AstraHouseRoom.puppet?.talk?.(Math.min(5000, Math.max(1200, String(text).length * 60)));
    bub.hidden = false;
    clearTimeout(AstraHouseRoom.bubbleTimer);
    AstraHouseRoom.bubbleTimer = setTimeout(() => { bub.hidden = true; }, 4500);
    AstraHouseRoom.A?.voice?.(text, emotion);
  }
  // примерка: крутится (кадр спиной), поза, «как тебе?»
  static async spin(after) {
    const fig = AstraHouseRoom.el?.querySelector('.astra-room__fig');
    if (!fig) return;
    fig.classList.remove('is-spin');
    void fig.offsetWidth;
    fig.classList.add('is-spin');
    AstraHouseRoom.pose('look-up-back', 0);
    setTimeout(() => { after(); AstraHouseRoom.pose(POSES[1 + Math.floor(Math.random() * (POSES.length - 1))]); AstraHouseRoom.say(AstraHouseRoom.phrase('w_try'), 'happy'); }, 450);
  }
  // образ: крутится, переодевается (сразу везде — AstraOutfit), говорит про него
  static tryOutfit(id) {
    const fig = AstraHouseRoom.el?.querySelector('.astra-room__fig');
    if (!fig) return;
    fig.classList.remove('is-spin');
    void fig.offsetWidth;
    fig.classList.add('is-spin');
    AstraHouseRoom.pose('look-up-back', 0);
    AstraOutfit.set(id).then((got) => {
      setTimeout(() => {
        AstraHouseRoom.render();
        AstraHouseRoom.pose(got === 'default' ? 'love' : 'wave');
        const g = 'w_outfit_' + got;
        AstraHouseRoom.say(AstraHouseRoom.t(g) ? AstraHouseRoom.phrase(g) : AstraHouseRoom.phrase('w_try'), 'love');
      }, 450);
    });
  }
  static tryDress(id) {
    AstraHouseRoom.spin(() => { AstraHouseRoom.look.dress = id; AstraHouseRoom.render(); });
  }
  static toggleAcc(id) {
    AstraHouseRoom.spin(() => {
      const acc = AstraHouseRoom.look.acc;
      AstraHouseRoom.look.acc = acc.includes(id) ? acc.filter((x) => x !== id) : [...acc, id].slice(-3);
      AstraHouseRoom.render();
    });
  }
}
