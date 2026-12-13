// Мозг Astra: сама решает, чем заняться (решение владельца 10.11 — «чтобы она могла делать всё, что захочет»).
//
// Тело — AstraCompanion (картинка, эмоции, жесты, пузырь реплики). Здесь — только выбор занятия.
// Раз в 40–110 с, когда она свободна (не говорит, не спит, игрок не в окне), взвешиваются занятия;
// вес зависит от её состояния (любопытство, энергия, желание поговорить) и от того, что вокруг:
//   look   — разглядывает здание, которое сейчас видно на экране, и говорит о нём (у ферм — факты:
//            уровень, наполненность, хватает ли на улучшение);
//   show   — открывает окно здания, о котором говорила (как будто игрок кликнул по нему);
//   upgrade — сама улучшает ферму за ресурсы игрока (см. ограничители у spendPlan);
//   weather, time — замечает дождь/снег, ночь, утро;
//   muse   — рассказывает что-то от себя (заготовки; рассказы через ИИ сайта — AstraLife.storySource);
//   fidget — молча меняет позу, переводит взгляд.
// Молчит и ничего не открывает, пока игрок занят окном, идёт заставка или лаунчер свёрнут; тратить
// может и без игрока — тогда расскажет, когда он вернётся.
// Настройки: astraAutoSpend (тратить ресурсы самой), astraShowWindows (открывать окна самой).

import { Lang } from '../lang.js';
import { Settings } from '../settings.js';
import { AstraWalk } from './astraWalk.js';
import { AstraHouse } from './astraHouse.js';
import { Castle } from '../castle.js';
import { CastleFarm } from '../castleFarm.js';
import { CastleWeather } from '../castleWeather.js';
import { CastleBuildingsEvents } from '../castleBuildingEvents.js';

const PHRASES = {
  ru: {
    look: ['Смотри, «{n}». Мне нравится, как оно смотрится отсюда.', 'Я тут разглядываю «{n}»… Красиво получилось.', 'Интересно, кто первым построил «{n}»?', '«{n}» сегодня как-то особенно сияет.', 'Обожаю здание «{n}» — у него характер.', 'Здание «{n}» вечером выглядит совсем иначе.', 'Если бы я жила в замке, я бы выбрала «{n}».', 'Здание «{n}» явно гордится собой.'],
    // без цифр и так, чтобы подходило к названию любого рода (владелец 10.11: «ей прям плохо, когда она говорит так»)
    look_fill_high: ['Склад здания «{n}» почти полон — скоро пора собирать!', 'У здания «{n}» уже всё до краёв. Пора бы собрать.'],
    look_fill_mid: ['Склад здания «{n}» понемногу наполняется, всё идёт по плану.', 'У здания «{n}» уже кое-что накопилось.', 'Здание «{n}» трудится на совесть.'],
    look_fill_low: ['Склад здания «{n}» пока почти пуст — работа только началась.', 'Заглянула в здание «{n}»: копить ещё долго.', 'Здание «{n}» только разогревается.'],
    look_farm_max: ['«{n}» уже на максимальном уровне. Горжусь!'],
    pet_cat: ['Котик! Кто тут самый пушистый?', 'Мур-мур… Ну иди сюда, хороший.', 'Кот опять спит на солнышке. Завидую.', 'Котик, ты сегодня охраняешь замок? Молодец.'],
    pet_dog: ['Кто хороший пёс? Ты хороший пёс!', 'Дай лапу! Ой, какой молодец.', 'Пёс принёс палочку. Кажется, это моя волшебная.', 'Хвостом виляет — значит, всё в порядке.'],
    pet_unicorn: ['Привет, единорог! Можно погладить гриву? Спасибо.', 'Какой ты сегодня блестящий!', 'Единорог опять загадочно молчит. Красиво молчит.', 'Говорят, единороги приносят удачу. Нам пригодится!'],
    look_farm_can: ['На улучшение «{n}» ресурсов уже хватает. Сделать?'],
    show: ['Сейчас покажу!', 'Смотри, открываю.', 'Давай загляну внутрь.', 'Пойдём посмотрим, что там.'],
    upgrade_offer: ['Хочу улучшить здание «{n}» — ресурсов хватает. Если против — жми «Отменить».'],
    upgrade_done: ['Готово! Улучшила здание «{n}» — будет приносить больше.', 'Улучшение здания «{n}» готово!'],
    upgrade_away: ['Пока тебя не было, я улучшила здание «{n}».'],
    upgrade_cancel: ['Хорошо, не трогаю.', 'Ладно, оставим как есть.', 'Как скажешь — решать тебе.'],
    rain: ['Дождь… Люблю, как пахнет мокрая трава.', 'Слышишь дождь? Можно сидеть и слушать вечно.', 'Дождик! Фермам полезно, а мне — уютно.'],
    snow: ['Снег пошёл! Хочу слепить снеговика у ворот.', 'Снежинки такие тихие…', 'Замок в снегу — как в сказке.', 'Снег! Давай потом поиграем в снежки?', 'Всё белое-белое… Даже кот удивился.'],
    night: ['Ночь. Огоньки в замке такие уютные.', 'Звёзды сегодня яркие.', 'Ночью замок шепчет. Прислушайся.', 'Уже поздно… Ещё один бой — и спать?', 'Ночью даже фермы работают тише.'],
    morning: ['Доброе утро, замок!', 'Утро — моё любимое время: всё начинается заново.', 'Доброе утро! Фермы уже проснулись.', 'Утро! Чай, зарядка — и в бой.', 'Проснулась раньше всех. Даже раньше петуха.'],
    muse: [
      'Иногда я просто смотрю, как работают здания. Успокаивает.',
      'Знаешь, мне нравится, что ты возвращаешься.',
      'Я посчитала облака. Сбилась на сорок втором.',
      'Если станет скучно — нажми на меня, я что-нибудь придумаю.',
      'Интересно, что сейчас делают твои союзники?',
      'Мне кажется, у нас получается отличный замок.',
      'Я сегодня поздоровалась с каждым зданием. Ответил только кот.',
      'Иногда мне кажется, что фонтан что-то напевает.',
      'Если прислушаться, слышно, как работают фермы. Как сердце замка.',
      'Я мечтаю однажды увидеть бой своими глазами. Расскажешь потом, как там?',
      'Ветер сегодня тёплый. Хорошая погода для побед.',
      'Я придумала замку девиз: «Тише едешь — больше ресурсов».',
      'Интересно, деревья в замке помнят всех, кто здесь бывал?',
      'Я люблю тишину перед боем. Она особенная.',
      'Если бы у замка было имя, какое бы ему подошло?',
      'Мне нравится, что здесь никогда не бывает одинаково.',
    ],
    // свободные занятия в полный рост (11.11)
    stroll: ['Пойду прогуляюсь, разомну ножки.', 'Какой сегодня хороший денёк для прогулки!', 'Люблю бродить по замку — каждый раз что-то новое.', 'Тут трава мягкая-мягкая. Посижу немножко.', 'Отсюда весь замок как на ладони.', 'Смотри, отсюда видно облака над башнями.'],
    dance: ['Ла-ла-ла! Не смотри, я танцую!', 'Музыка в голове заиграла — не могу устоять!', 'Раз-два-три, раз-два-три… Ой, я же правильно?', 'Танец победы! Ну, на всякий случай, заранее.', 'Иногда надо просто потанцевать.'],
    magic_try: ['Попробую новое заклинание. Отойди-ка чуть-чуть…', 'Так, сосредоточилась… Сейчас будет волшебство!', 'Тренируюсь колдовать. Только никому не говори.'],
    magic_fail: ['Ой! Это было не то заклинание.', 'Пф-ф… Кажется, я перепутала слова.', 'Упс. Ещё разочек!'],
    magic_ok: ['Получилось! Видел искры?', 'Ура! Я настоящая волшебница!', 'Вот это да — сработало с первого… ну, почти с первого раза!'],
    butterfly: ['Ой, бабочка! Стой, подожди меня!', 'Смотри, какая бабочка! Сейчас поймаю!', 'Бабочка! Фиолетовая, как я!'],
    butterfly_caught: ['Поймала! Ну всё, лети, красавица.', 'Ха! Села мне прямо на ладошку!'],
    butterfly_gone: ['Улетела… Ну и ладно, пусть летает.', 'Эх, не догнала. В следующий раз!'],
    exercise: ['Утренняя зарядка! Руки вверх, прыжок!', 'Раз-два, раз-два! Командиру тоже советую.', 'Надо размяться, а то засиделась у тебя в углу.'],
    stars: ['Загадала желание. Не скажу какое — не сбудется.', 'Вон та звезда — самая яркая. Пусть будет твоей.', 'Звёзды сегодня как рассыпанные кристаллы.', 'Знаешь, ночью замок кажется бесконечным.'],
    nap: ['Солнышко такое тёплое… Я на минуточку прилягу.', 'Посижу тут, погреюсь. Только не буди сразу.', 'Глазки сами закрываются…'],
    nap_wake: ['Ой, я задремала? Совсем чуть-чуть!', 'Ух, как хорошо поспала. Я снова полна сил!', 'Мне снилось, что мы выиграли все бои подряд.'],
    far_wave: ['Эй! Я тут! Видишь меня?', 'Помаши мне в ответ!', 'Отсюда ты кажешься таким далёким!'],
    rain_walk: ['Дождик! Ловлю капли ладошками!', 'Прыгаю по лужам — не ругай меня!', 'Тёплый дождь — самый лучший.'],
    snow_walk: ['Снежинки! Ловлю, ловлю!', 'Одна упала мне на нос!', 'Хочу поймать самую красивую снежинку.'],
    tour_start: ['Пойду проверю, как дела в замке.', 'Обход замка! Все ли на месте?', 'Сейчас пройдусь по хозяйству.'],
    tour_end: ['Обход закончен — всё в порядке!', 'Замок в надёжных руках. В моих!', 'Всё проверила. Можно отдыхать.'],
    tour_at: ['Тут всё хорошо.', 'Порядок!', 'Работает как надо.', 'Красота!', 'Здесь всё спокойно.', 'Так-так… всё на месте.'],
    // склад (11.11): замечает, что полон, и сама улучшает
    storage_full: ['Склад переполнен — новые ресурсы просто не влезают!', 'Ой, склад забит под крышу. Фермы работают впустую.', 'Склад полон. Надо его улучшать, иначе ресурсы пропадают.'],
    storage_near: ['Склад почти полон. Скоро будет некуда складывать.', 'На складе осталось совсем мало места.'],
    storage_cant: ['Склад полон, а на улучшение пока не хватает. Может, потратим что-нибудь?', 'Склад забит, но улучшить его пока не на что. Давай что-нибудь построим или улучшим?'],
    storage_max: ['Склад уже на максимуме и полон. Пора тратить ресурсы!'],
    storage_offer: ['Склад переполнен — улучшу его, чтобы ресурсы не пропадали. Если против, жми «Отменить».', 'Сейчас расширю склад, а то места нет. Не хочешь — «Отменить».'],
    storage_done: ['Готово! Склад улучшен — теперь влезет больше.', 'Расширила склад! Можно снова копить.'],
    storage_away: ['Пока тебя не было, склад переполнился — я его улучшила.'],
    storage_ok: ['На складе пока полно места. Можно копить!', 'Со складом всё хорошо, места хватает.'],
    // улучшение по просьбе игрока (дело upgrade): называл здание — его, нет — то, что выгоднее
    upgrade_poor: ['На улучшение «{n}» пока не хватает ресурсов.', 'Хочу улучшить «{n}», но ресурсов пока мало. Подкопим?'],
    upgrade_top: ['«{n}» уже на максимальном уровне — дальше некуда.'],
    upgrade_busy: ['«{n}» уже улучшается, подождём.'],
    upgrade_none: ['Сейчас ни на одно улучшение ресурсов не хватает. Давай подкопим.', 'Улучшить пока нечего: на всё не хватает ресурсов или уже максимум.'],
    upgrade_nofarm: ['В замке пока нет зданий, которые можно улучшать.'],
    storage_none: ['Склада ресурсов пока нет — его можно поставить в замке.'],
    cancel: 'Отменить',
    yes: 'Да',
    no: 'Не надо',
  },
  en: {
    look: ['Look, “{n}”. I like how it looks from here.', 'I am looking at “{n}”… it turned out pretty.', 'I wonder who built the first “{n}”?', '“{n}” is shining today.'],
    look_fill_low: ['“{n}” storage is almost empty — work has just begun.', 'Checked “{n}”: a long way to go, I will look later.'],
    look_fill_mid: ['“{n}” storage is slowly filling up, all according to plan.', '“{n}” has collected a bit already.'],
    look_fill_high: ['“{n}” storage is almost full — time to collect soon!'],
    look_farm_max: ['“{n}” is already at max level. I am proud!'],
    pet_cat: ['Kitty! Who is the fluffiest here?', 'Purr-purr… come here, sweetie.'],
    pet_dog: ['Who is a good dog? You are a good dog!', 'Give me a paw! Oh, well done.'],
    pet_unicorn: ['Hi, unicorn! May I pet your mane? Thank you.', 'You are so shiny today!'],
    look_farm_can: ['We have enough resources to upgrade “{n}”. Shall I?'],
    show: ['Let me show you!', 'Look, opening it.', 'Let me peek inside.'],
    upgrade_offer: ['I want to upgrade “{n}” — we can afford it. Press “Cancel” if you mind.'],
    upgrade_done: ['Done! Upgraded “{n}” — more resources ahead.', 'The “{n}” upgrade is ready!'],
    upgrade_away: ['While you were away, I upgraded “{n}”.'],
    upgrade_cancel: ['Okay, I will leave it.', 'Fine, let us keep it as is.'],
    rain: ['Rain… I love the smell of wet grass.', 'Hear the rain? I could listen forever.'],
    snow: ['It is snowing! I want to build a snowman by the gate.', 'Snowflakes are so quiet…'],
    night: ['Night. The castle lights are so cosy.', 'The stars are bright tonight.'],
    morning: ['Good morning, castle!', 'Morning is my favourite: everything starts anew.'],
    muse: [
      'Sometimes I just watch the buildings work. It is calming.',
      'You know, I like that you keep coming back.',
      'I counted the clouds. Lost track at forty-two.',
      'If you get bored — click me, I will think of something.',
      'I wonder what your allies are doing right now?',
      'I think we are building a great castle.',
    ],
    stroll: ['Going for a little walk.', 'Such a nice day for a stroll!', 'The grass here is so soft. I will sit for a bit.'],
    dance: ['La-la-la! Do not look, I am dancing!', 'The music in my head just started — I cannot resist!'],
    magic_try: ['Let me try a new spell. Step back a little…'],
    magic_fail: ['Oops! Wrong spell.', 'Pff… I mixed up the words.'],
    magic_ok: ['It worked! Did you see the sparks?', 'Yay! I am a real sorceress!'],
    butterfly: ['A butterfly! Wait for me!'],
    butterfly_caught: ['Caught it! Off you go, beauty.'],
    butterfly_gone: ['It flew away… That is fine.'],
    exercise: ['Morning exercise! Arms up, jump!'],
    stars: ['I made a wish. Not telling — or it will not come true.', 'That star is the brightest. Let it be yours.'],
    nap: ['The sun is so warm… Just a minute of rest.'],
    nap_wake: ['Oh, did I doze off? Just a little!'],
    far_wave: ['Hey! I am over here! Can you see me?'],
    rain_walk: ['Rain! Catching the drops!'],
    snow_walk: ['Snowflakes! Catching them!'],
    tour_start: ['Let me check on the castle.'],
    tour_end: ['Round done — all is well!'],
    tour_at: ['All good here.', 'In order!', 'Lovely!'],
    storage_full: ['The storage is full — new resources do not fit!'],
    storage_near: ['The storage is almost full.'],
    storage_cant: ['The storage is full, and we cannot afford the upgrade yet.'],
    storage_max: ['The storage is maxed out and full. Time to spend!'],
    storage_offer: ['The storage is full — I will upgrade it. Press “Cancel” if you mind.'],
    storage_done: ['Done! The storage is bigger now.'],
    storage_away: ['While you were away, the storage filled up — I upgraded it.'],
    storage_ok: ['Plenty of room in the storage.'],
    upgrade_poor: ['We cannot afford the “{n}” upgrade yet.'],
    upgrade_top: ['“{n}” is already at the maximum level.'],
    upgrade_busy: ['“{n}” is already being upgraded.'],
    upgrade_none: ['We cannot afford any upgrade right now. Let us save up.'],
    upgrade_nofarm: ['There are no buildings to upgrade yet.'],
    storage_none: ['There is no storage yet.'],
    cancel: 'Cancel',
    yes: 'Yes',
    no: 'No',
  },
};

const rnd = (a, b) => a + Math.random() * (b - a);
// питомцы замка (здания-животные): к ним подходит погладить
const PETS = ['cat', 'dog', 'unicorn'];
const HOUR = 3600 * 1000;

export class AstraLife {
  static A = null; // тело — AstraCompanion
  static nextThink = 0;
  static mind = { curiosity: 0.6, energy: 1, chat: 0.5 };
  static last = {}; // занятие → когда было
  static lastBuilding = '';
  static plan = null; // объявленная трата, ждёт «Отменить»

  static proposal = null;
  static cancelUpgrade() {
    AstraLife.plan = null;
    AstraLife.proposal = null;
  }
  static cancelReachable(button) {
    if (!button.isConnected || button.disabled || !button.getClientRects().length ||
        button.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false) return false;
    const doc = button.ownerDocument;
    if (!doc) return true;
    const r = button.getBoundingClientRect();
    return !doc.hidden && button.contains(doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }
  static spendOn() {
    return Settings.settings?.astra !== false && Settings.settings?.astraResourceSpendAllowed === true;
  }
  static ordinaryPrice(price) {
    return !!price && Object.keys(price).length > 0 && Object.entries(price).every(([key, amount]) =>
      CastleFarm.RESOURCES.includes(key) && (typeof amount === 'number' || (typeof amount === 'string' && /^\d+$/.test(amount))) &&
      Number.isSafeInteger(Number(amount)) && Number(amount) >= 0);
  }
  static canUpgrade(plan) {
    if (!plan || !AstraLife.spendOn() || !AstraLife.ordinaryPrice(plan.price)) return false;
    const actual = AstraLife.upgradeTargets().find(t => t.name === plan.name);
    return !!actual && actual.can && !actual.busy && actual.level + 1 === plan.level
      && AstraLife.ordinaryPrice(actual.price) && CastleFarm.RESOURCES.every(r => Number(actual.price[r] || 0) === Number(plan.price[r] || 0));
  }
  static windowsOn() {
    return Settings.settings?.astraShowWindows !== false;
  }

  static t(key) {
    const lang = PHRASES[Lang.target] ? Lang.target : 'ru';
    return PHRASES[lang][key] ?? PHRASES.ru[key];
  }
  static phrase(group, vars = {}) {
    const list = AstraLife.t(group) || [];
    // без повторов: общая память Astra (последние 80 фраз, хранится между запусками)
    const A = AstraLife.A;
    const s = (A?.freshest ? A.freshest(list) : list[Math.floor(Math.random() * list.length)]) || '';
    if (A?.remember) A.remember(s);
    return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  }

  static attach(A) {
    AstraLife.A = A;
    AstraLife.nextThink = Date.now() + rnd(40, 70) * 1000;
    AstraLife.cancelUpgrade();
    if (!A.data.life) A.data.life = { spendDay: '', spendCount: 0, spendAt: 0, journal: [], away: null };
  }

  // Состояние меняется само: энергия тает к ночи и при долгом безделье, любопытство и желание
  // поговорить копятся, пока она молчит, и сбрасываются, когда занятие выполнено.
  static drift(now) {
    const m = AstraLife.mind;
    const h = new Date().getHours();
    const idle = (now - (AstraLife.A?.lastInput || now)) / 60000;
    m.energy = Math.max(0.15, Math.min(1, (h >= 1 && h < 7 ? 0.4 : 1) - idle * 0.05));
    m.curiosity = Math.min(1, m.curiosity + 0.08);
    m.chat = Math.min(1, m.chat + 0.06);
  }

  // Вызывается из AstraCompanion.tick, когда она свободна.
  static think(now) {
    const A = AstraLife.A;
    if (!A?.root || now < AstraLife.nextThink || AstraLife.plan) return false;
    // разговорчивость: «часто» — думает вдвое чаще, «редко» — вдвое реже (A.talkGap)
    AstraLife.nextThink = now + (A.talkGap ? A.talkGap(40, 110) : rnd(40, 110) * 1000);
    AstraLife.drift(now);
    // вернулся игрок, а она тратила без него — первым делом рассказать
    const away = A.data.life.away;
    if (away && !A.quiet()) {
      A.data.life.away = null;
      A.save();
      A.say(AstraLife.phrase(away.storage ? 'storage_away' : 'upgrade_away', away), 'proud');
      return true;
    }
    const options = AstraLife.options(now).filter((o) => o.w > 0);
    if (!options.length) return false;
    let r = Math.random() * options.reduce((s, o) => s + o.w, 0);
    const pick = options.find((o) => (r -= o.w) <= 0) || options[options.length - 1];
    AstraLife.last[pick.id] = now;
    pick.run();
    return true;
  }

  static options(now) {
    const A = AstraLife.A;
    const m = AstraLife.mind;
    const quiet = A.quiet();
    const hints = A.hints();
    const since = (id) => now - (AstraLife.last[id] || 0);
    const out = [];
    const spend = AstraLife.spendPlan(now);
    if (spend) out.push({ id: 'upgrade', w: 5, run: () => AstraLife.upgrade(spend, quiet) });
    // склад полон, а улучшить нельзя (не по карману, максимум, траты выключены) — сказать и показать на склад
    const st = AstraLife.storageInfo();
    if (!spend && !quiet && st && (st.capped.length || st.fill >= 0.9) && since('storage') > (st.capped.length ? 20 : 45) * 60000) {
      out.push({ id: 'storage', w: st.capped.length ? 6 : 2, run: () => AstraLife.storageNotice(st) });
    }
    if (!quiet && hints) {
      const seen = AstraLife.visibleBuildings();
      // домик: выглянуть из окна, позвать в прятки (не чаще раза в 20 минут)
      if (AstraHouse.placed() && !AstraHouse.inside && since('house') > 20 * 60000) {
        out.push({ id: 'house', w: 1.8, run: () => (Math.random() < 0.6 ? AstraHouse.peek() : AstraHouse.offerHide()) });
      }
      // питомцы замка: подойти, присесть и погладить (не чаще раза в 15 минут)
      const pets = seen.filter((s) => PETS.includes(s.name));
      if (pets.length && since('pet') > 15 * 60000) out.push({ id: 'pet', w: 2.2, run: () => AstraLife.pet(pets) });
      if (seen.length) out.push({ id: 'look', w: 2.5 * m.curiosity * (since('look') > 5 * 60000 ? 1 : 0.3), run: () => AstraLife.look(seen) });
      if (AstraLife.weather() && since('weather') > 20 * 60000) out.push({ id: 'weather', w: 2, run: () => A.say(AstraLife.phrase(AstraLife.weather()), 'happy') });
      const h = new Date().getHours();
      const part = h >= 22 || h < 5 ? 'night' : h >= 6 && h < 10 ? 'morning' : '';
      if (part && since('time') > 2 * HOUR) out.push({ id: 'time', w: 1.2, run: () => A.say(AstraLife.phrase(part), part === 'night' ? 'sleepy' : 'happy') });
      // в полный рост — свободные занятия (11.11): чем бодрее, тем подвижнее
      if (AstraWalk.on()) {
        const e = m.energy;
        const day = h >= 9 && h < 21;
        const free = (id, w, gap, fn) => { if (since(id) > gap * 60000) out.push({ id, w, run: () => fn().then((went) => { if (!went) AstraLife.fidget(); else window.dispatchEvent(new CustomEvent('astra-diary-fact', { detail: { act: id } })); }).catch(() => {}) }); };
        const act = AstraLife.acts(seen);
        free('stroll', 1.6 * e, 6, act.stroll);
        free('dance', 1.1 * e * e, 15, act.dance);
        free('magic', 1.2 * e, 15, act.magic);
        if (day && !AstraLife.weather()) free('butterfly', 1 * e, 20, act.butterfly);
        if (h >= 6 && h < 12 && e > 0.6) free('exercise', 1.5, 60, act.exercise);
        if (h >= 21 || h < 5) free('stars', 1.6, 30, act.stars);
        if (e < 0.6) free('nap', 1.8 * (1 - e), 30, act.nap);
        free('far_wave', 0.8, 15, act.far_wave);
        if (AstraLife.weather()) free('weather_walk', 1.6, 20, act.weather_walk);
        if (seen.length >= 2) free('tour', 1.2 * m.curiosity, 25, act.tour);
      }
      out.push({ id: 'muse', w: 1.2 * m.chat * (since('muse') > 10 * 60000 ? 1 : 0.2), run: () => AstraLife.muse() });
    }
    out.push({ id: 'fidget', w: 1, run: () => AstraLife.fidget() });
    return out;
  }

  // Занятия в полный рост: имя → () => Promise<сходила ли> (их же зовут голосом, astraTalk.js)
  static acts(seen = AstraLife.visibleBuildings()) {
    const A = AstraLife.A;
    const P = (g) => AstraLife.phrase(g);
    return {
      stroll: () => AstraWalk.stroll(() => A.say(P('stroll'), 'happy')),
      dance: () => AstraWalk.dance(() => A.say(P('dance'), 'happy')),
      magic: () => AstraWalk.magic(() => A.say(P('magic_try'), 'thinking'), () => A.say(P('magic_fail'), 'surprised'), () => A.say(P('magic_ok'), 'proud')),
      butterfly: () => AstraWalk.butterfly(() => A.say(P('butterfly'), 'surprised'), (c) => A.say(P(c ? 'butterfly_caught' : 'butterfly_gone'), c ? 'love' : 'happy')),
      exercise: () => AstraWalk.exercise(() => A.say(P('exercise'), 'happy')),
      stars: () => AstraWalk.stargaze(() => A.say(P('stars'), 'love')),
      nap: () => AstraWalk.nap(() => A.say(P('nap'), 'sleepy'), () => A.say(P('nap_wake'), 'happy')),
      far_wave: () => AstraWalk.farWave(() => { A.say(P('far_wave'), 'happy'); A.expectReply?.('see'); }),
      weather_walk: () => {
        const wx = AstraLife.weather();
        return wx ? AstraWalk.weather(wx, () => A.say(P(wx + '_walk'), 'happy')) : Promise.resolve(false);
      },
      tour: () => {
        if (seen.length < 2) return Promise.resolve(false);
        const pool = [...seen].sort(() => Math.random() - 0.5).slice(0, Math.min(3, seen.length));
        A.say(P('tour_start'), 'happy');
        return AstraWalk.tour(pool, () => A.say(P('tour_at'), 'happy'), () => A.say(P('tour_end'), 'proud'));
      },
    };
  }
  // по просьбе игрока (голосом или из меню): false — сейчас не может
  static doAct(id) {
    const fn = AstraLife.acts()[id];
    if (!fn || !AstraWalk.free()) return Promise.resolve(false);
    AstraLife.last[id] = Date.now();
    return fn().then((went) => { if (went) window.dispatchEvent(new CustomEvent('astra-diary-fact', { detail: { act: id, asked: true } })); return went; }).catch(() => false);
  }

  // ---------- что видно ----------
  static visibleBuildings() {
    const w = Castle.canvasWidth || innerWidth, h = Castle.canvasHeight || innerHeight;
    const out = [];
    for (const b of Castle.placedBuildings || []) {
      const name = Castle.buildings?.[b.id];
      if (!name || name === 'astra_house') continue; // домиком занимается astraHouse.js
      let x, y;
      try { [x, y] = Castle.buildingTopScreenPoint(b); } catch { continue; }
      if (x > w * 0.05 && x < w * 0.95 && y > h * 0.1 && y < h * 0.85) out.push({ b, name });
    }
    return out;
  }
  static weather() {
    if (!CastleWeather.enabled || !(CastleWeather.fade > 0.5)) return '';
    return CastleWeather.mode === 'rain' || CastleWeather.mode === 'snow' ? CastleWeather.mode : '';
  }
  static buildingName(name) {
    try { return CastleFarm.buildingName(name) || name; } catch { return name; }
  }

  // ---------- занятия ----------
  // Погладить питомца: подходит, присаживается (поза pet), сердечки, говорит с ним — и домой.
  static pet(pets) {
    const A = AstraLife.A;
    const { b, name } = pets[Math.floor(Math.random() * pets.length)];
    const text = AstraLife.phrase('pet_' + name);
    AstraWalk.visit(b, () => A.say(text, 'love'), { look: 'pet-1', lookMs: 1200, talk: 'pet', fx: 'heart' })
      .then((went) => { if (!went) { A.say(text, 'love'); A.later(() => A.pointAt(name), 1500); } })
      .catch(() => {});
  }

  static look(seen) {
    const A = AstraLife.A;
    // не то же здание, что в прошлый раз
    const pool = seen.filter((s) => s.name !== AstraLife.lastBuilding);
    const { name } = (pool.length ? pool : seen)[Math.floor(Math.random() * (pool.length || seen.length))];
    AstraLife.lastBuilding = name;
    AstraLife.mind.curiosity = 0.2;
    const n = AstraLife.buildingName(name);
    let text, emotion = 'happy';
    const farm = CastleFarm.isFarm(name) && CastleFarm.isBuilt(name) ? CastleFarm.building(name) : null;
    if (farm) {
      const level = Number(farm.level), max = Number(farm.maxLevel);
      if (level >= max) { text = AstraLife.phrase('look_farm_max', { n }); emotion = 'proud'; }
      else {
        const v = CastleFarm.stored(name) || {};
        const p = Number(v.percent) || 0;
        text = AstraLife.phrase(p >= 80 ? 'look_fill_high' : p >= 30 ? 'look_fill_mid' : 'look_fill_low', { n });
        emotion = Number(v.percent) >= 80 ? 'worried' : 'thinking';
      }
    } else {
      text = AstraLife.phrase('look', { n });
    }
    // ходит пешком: подходит к зданию и говорит у него (astraWalk.js); нельзя — показывает стрелкой
    const chosen = seen.find((x) => x.name === name);
    const pointed = () => { A.say(text, emotion); A.later(() => A.pointAt(name), 1500); };
    if (!chosen) pointed();
    else AstraWalk.visit(chosen.b, () => A.say(text, emotion)).then((went) => { if (!went) pointed(); }).catch(pointed);
    // иногда сама открывает это здание, чтобы показать
    if (AstraLife.windowsOn() && typeof CastleBuildingsEvents[name] === 'function' && Date.now() - (AstraLife.last.show || 0) > 20 * 60000 && Math.random() < 0.35 && !actions.length) {
      AstraLife.last.show = Date.now();
      A.later(() => AstraLife.show(name), 9000);
    }
  }

  // Открыть окно здания — только если игрок рядом (двигал мышью за последнюю минуту), но не прямо
  // сейчас что-то делает (5 с без ввода) и никакое окно не открыто.
  static show(name) {
    const A = AstraLife.A;
    const idle = Date.now() - A.lastInput;
    if (A.quiet() || idle < 5000 || idle > 60000 || typeof CastleBuildingsEvents[name] !== 'function') return;
    A.hideBubble();
    A.say(AstraLife.phrase('show'), 'happy', [], 2500);
    A.later(() => {
      if (A.quiet() || Date.now() - A.lastInput < 2500) return; // игрок успел заняться своим
      AstraLife.journal('open', name);
      try { CastleBuildingsEvents[name](); } catch (e) { console.error('astra show', e); }
    }, 2600);
  }

  static muse() {
    const A = AstraLife.A;
    AstraLife.mind.chat = 0.1;
    const fromAi = AstraLife.storySource?.();
    if (fromAi && typeof fromAi.then === 'function') {
      fromAi.then((s) => A.say(s?.text || AstraLife.phrase('muse'), s?.emotion || 'happy')).catch(() => A.say(AstraLife.phrase('muse'), 'happy'));
      return;
    }
    A.say(AstraLife.phrase('muse'), Math.random() < 0.3 ? 'wink' : 'happy');
  }

  static fidget() {
    const A = AstraLife.A;
    if (A.pose || A.asleep) return;
    const e = AstraLife.mind.energy < 0.4 ? 'sleepy' : ['neutral', 'neutral', 'happy', 'thinking'][Math.floor(Math.random() * 4)];
    A.setEmotion(e);
  }

  // ---------- траты ----------
  // Что улучшить: построенная ферма ниже максимума, цена ≤ половины каждого ресурса в кошельке
  // (игроку остаётся запас), не чаще раза в 3 часа и не больше 2 раз в сутки. Сначала — самая отстающая.
  // Склад: лимит каждого ресурса (state.storage.limit). fill — самая полная доля, capped — ресурсы на пределе.
  static storageInfo() {
    const st = CastleFarm.state?.storage;
    if (!st || !(Number(st.level) > 0) || !(Number(st.limit) > 0)) return null;
    const wallet = CastleFarm.state.wallet || {};
    const res = CastleFarm.RESOURCES || ['resource1', 'resource2', 'resource3'];
    const fill = Math.max(...res.map((r) => (Number(wallet[r]) || 0) / Number(st.limit)));
    const capped = res.filter((r) => (Number(wallet[r]) || 0) >= Number(st.limit));
    const max = Number(st.level) >= Number(st.maxLevel);
    // склад важнее ферм: можно потратить до 90% каждого ресурса (лишнее всё равно не влезает)
    const can = !max && AstraLife.ordinaryPrice(st.price) && Object.entries(st.price).every(([r, a]) => Number(a) <= 0.9 * (Number(wallet[r]) || 0));
    return { level: Number(st.level), fill, capped, max, can, price: st.price };
  }
  static resourceCapped(r) {
    return Boolean(AstraLife.storageInfo()?.capped.includes(r));
  }
  static levelOf(name) {
    return name === (CastleFarm.STORAGE || 'storage') ? Number(CastleFarm.state?.storage?.level) || 0 : Number(CastleFarm.building(name)?.level) || 0;
  }

  static spendPlan(now) {
    if (!AstraLife.spendOn() || !CastleFarm.state) return null;
    const life = AstraLife.A.data.life;
    const day = new Date().toISOString().slice(0, 10);
    if (life.spendDay !== day) { life.spendDay = day; life.spendCount = 0; }
    // склад почти полон и улучшение по карману — первым делом он (не ждёт 3 часа, но не больше 3 трат в день)
    const st = AstraLife.storageInfo();
    if (st && st.fill >= 0.9 && st.can && life.spendCount < 3 && now - (life.storageNo || 0) > HOUR && !CastleFarm.busy?.has(CastleFarm.STORAGE || 'storage')) {
      return { name: CastleFarm.STORAGE || 'storage', kind: 'storage', level: st.level + 1, price: st.price };
    }
    if (life.spendCount >= 2 || now - (life.spendAt || 0) < 3 * HOUR) return null;
    const wallet = CastleFarm.state.wallet || {};
    const cands = [];
    for (const name of Object.keys(CastleFarm.BUILDINGS)) {
      if (!CastleFarm.isBuilt(name) || CastleFarm.busy?.has(name)) continue;
      const b = CastleFarm.building(name);
      if (!b || !AstraLife.ordinaryPrice(b.price) || Number(b.level) >= Number(b.maxLevel)) continue;
      const ok = Object.entries(b.price).every(([r, a]) => Number(a) <= 0.5 * (Number(wallet[r]) || 0));
      if (ok) cands.push({ name, level: Number(b.level) + 1, price: b.price });
    }
    cands.sort((a, b) => a.level - b.level);
    return cands[0] || null;
  }

  static upgrade(plan, away) {
    const A = AstraLife.A;
    if (away || AstraLife.plan || A.quiet() || A.asleep || A.root?.hidden || !AstraLife.canUpgrade(plan)) return;
    plan = { ...plan, price: { ...plan.price } };
    const vars = { n: AstraLife.buildingName(plan.name), l: plan.level };
    const go = async () => {
      AstraLife.cancelUpgrade();
      if (!AstraLife.canUpgrade(plan)) return;
      const before = AstraLife.levelOf(plan.name);
      A.setEmotion('thinking');
      await CastleFarm.upgrade(plan.name);
      const after = AstraLife.levelOf(plan.name);
      if (after <= before) return; // не вышло — ошибку уже показал CastleFarm
      const life = A.data.life;
      life.spendAt = Date.now();
      life.spendCount = (life.spendCount || 0) + 1;
      AstraLife.journal('upgrade', plan.name, { level: after, price: plan.price });
      const store = plan.kind === 'storage';
      if (A.quiet()) { life.away = store ? { storage: true } : vars; A.save(); return; }
      A.save();
      A.gesture('cheer', 2400);
      A.say(AstraLife.phrase(store ? 'storage_done' : 'upgrade_done', vars), 'proud', [], 0, true);
    };
    // объявить и дать 15 с на «Отменить»
    AstraLife.proposal = plan;
    A.say(AstraLife.phrase(plan.kind === 'storage' ? 'storage_offer' : 'upgrade_offer', vars), 'happy', [{ label: AstraLife.t('cancel'), run: () => {
      AstraLife.cancelUpgrade();
      A.data.life.spendAt = Date.now(); // отказ — не предлагать снова ещё 3 часа
      if (plan.kind === 'storage') A.data.life.storageNo = Date.now(); // склад — не раньше чем через час
      A.save();
      A.say(AstraLife.phrase('upgrade_cancel'), 'shy', [], 0, true);
    }, onShown: (button) => {
      if (AstraLife.proposal !== plan) return;
      AstraLife.plan = plan;
      A.later(() => {
        if (AstraLife.plan !== plan) return;
        if (!AstraLife.cancelReachable(button) || A.quiet() || A.asleep || A.root?.hidden) {
          AstraLife.cancelUpgrade();
          return;
        }
        return go();
      }, 15500);
    } }], 17000);
    // показывает рукой на здание: подходит к нему (поза point-up); нельзя пешком — стрелкой, как раньше
    const pb = (Castle.placedBuildings || []).find((x) => Castle.buildings?.[x.id] === plan.name);
    if (pb && AstraWalk.on()) {
      // реплику с «Отменить» уже сказала — у здания только показывает
      AstraWalk.visit(pb, () => {}, { look: 'point-talk', lookMs: 2400, talk: 'point-talk' }).then((went) => { if (!went) A.pointAt(plan.name); }).catch(() => {});
    } else A.later(() => A.pointAt(plan.name), 1800);
  }

  // ---------- улучшение по просьбе игрока («улучши ферму», дело upgrade от сайта) ----------
  // Голосовая команда не отменяет разрешения на траты и не оплачивает улучшение сама.
  static upgradeTargets() {
    if (!CastleFarm.state) return [];
    const out = [];
    const st = CastleFarm.state.storage;
    if (st && Number(st.level) > 0) out.push({ name: CastleFarm.STORAGE || 'storage', kind: 'storage', level: Number(st.level), max: Number(st.maxLevel), price: st.price });
    for (const name of Object.keys(CastleFarm.BUILDINGS || {})) {
      const b = CastleFarm.building(name);
      if (b && Number(b.level) > 0) out.push({ name, kind: 'farm', level: Number(b.level), max: Number(b.maxLevel), price: b.price });
    }
    return out.map((t) => {
      const top = !(t.level < t.max) || !t.price;
      return { ...t, top, busy: Boolean(CastleFarm.busy?.has(t.name)), can: !top && CastleFarm.affordable(t.price) };
    });
  }
  // какое здание имел в виду игрок: склад — по слову, ферма — по основе слов её названия
  static upgradeNamed(targets, text) {
    const q = String(text || '').toLowerCase().replace(/ё/g, 'е');
    if (!q) return [];
    const stems = (s) => String(s).toLowerCase().replace(/ё/g, 'е').split(/[^a-zа-я0-9]+/).filter((w) => w.length >= 4).map((w) => w.slice(0, Math.max(4, w.length - 2)));
    return targets.filter((t) => (t.kind === 'storage' ? /склад|storage/.test(q) : stems(AstraLife.buildingName(t.name)).some((w) => q.includes(w))));
  }
  // выбор: названное игроком, иначе склад (если почти полон) или ферма с самым низким уровнем, что по карману
  static upgradeChoice(text) {
    const all = AstraLife.upgradeTargets();
    if (!all.length) return { why: 'upgrade_nofarm' };
    const named = AstraLife.upgradeNamed(all, text);
    if (named.length) {
      const t = named.find((x) => x.can && !x.busy) || named[0];
      if (t.busy) return { why: 'upgrade_busy', t };
      if (t.top) return { why: 'upgrade_top', t };
      if (!t.can) return { why: 'upgrade_poor', t };
      return { t };
    }
    const ok = all.filter((t) => t.can && !t.busy);
    if (!ok.length) return { why: 'upgrade_none' };
    const st = AstraLife.storageInfo();
    ok.sort((a, b) => (st && st.fill >= 0.9 ? (b.kind === 'storage') - (a.kind === 'storage') : 0) || a.level - b.level);
    return { t: ok[0] };
  }
  static upgradeAsked(text) {
    const A = AstraLife.A;
    const c = AstraLife.upgradeChoice(text);
    if (!c.t || c.why) {
      A.say(AstraLife.phrase(c.why, c.t ? { n: AstraLife.buildingName(c.t.name) } : {}), c.why === 'upgrade_top' ? 'proud' : 'thinking', [], 0, true);
      return false;
    }
    const plan = { name: c.t.name, kind: c.t.kind, level: c.t.level + 1, price: c.t.price };
    if (!AstraLife.canUpgrade(plan)) {
      A.say(Lang.target === 'en' ? 'Use the building window to confirm an upgrade.' : 'Подтверди улучшение в окне здания.', 'thinking', [], 0, true);
      return false;
    }
    AstraLife.upgrade(plan, false);
    return true;
  }
  // что она знает о замке — для живого ответа (scene.castle; сайт пропускает только эти поля, VoiceScene)
  static castleScene() {
    const S = CastleFarm.state;
    if (!S) return null;
    const out = {};
    const wallet = S.wallet || {};
    const res = [...(CastleFarm.RESOURCES || []), 'gold', 'silver'].filter((r) => Number.isFinite(Number(wallet[r])));
    if (res.length) out.res = res.slice(0, 6).map((r) => ({ n: CastleFarm.resourceName(r), v: Math.floor(Number(wallet[r])) }));
    const st = AstraLife.storageInfo();
    if (st) out.storage = { l: st.level, fill: Math.round(st.fill * 100), max: st.max, can: Boolean(st.can) || (!st.max && CastleFarm.affordable(st.price)) };
    const b = AstraLife.upgradeTargets().filter((t) => t.kind === 'farm');
    if (b.length) out.b = b.slice(0, 12).map((t) => ({ n: AstraLife.buildingName(t.name), l: t.level, m: t.max, can: t.can, busy: t.busy }));
    return out;
  }

  // голосом «что со складом» / «улучши склад»
  static storageTalk() {
    const A = AstraLife.A;
    const st = AstraLife.storageInfo();
    if (!st) { A.say(AstraLife.phrase('storage_none'), 'thinking', [], 0, true); return; }
    if (/улучш|расшир|прокача/.test(String(A.lastHeard || '').toLowerCase()) && st.can && !st.max) {
      AstraLife.upgradeAsked('storage');
      return;
    }
    if (st.capped.length || st.fill >= 0.9) { AstraLife.storageNotice(st); return; }
    A.say(AstraLife.phrase('storage_ok'), 'happy', [], 0, true);
  }
  static storageNotice(st) {
    const A = AstraLife.A;
    const name = CastleFarm.STORAGE || 'storage';
    const group = !st.capped.length ? 'storage_near' : st.max ? 'storage_max' : st.can ? 'storage_full' : 'storage_cant';
    // траты выключены, но улучшить можно — спросить кнопкой
    // Предупреждение о складе не обходит проверку цены и разрешение на расходы.
    const pb = (Castle.placedBuildings || []).find((x) => Castle.buildings?.[x.id] === name);
    const say = () => A.say(AstraLife.phrase(group), st.capped.length ? 'worried' : 'thinking');
    if (pb) AstraWalk.visit(pb, say, { look: 'point-talk', lookMs: 1500, talk: 'point-talk' }).then((went) => { if (!went) { say(); A.later(() => A.pointAt(name), 1500); } }).catch(say);
    else { say(); A.later(() => A.pointAt(name), 1500); }
  }

  // Журнал её самостоятельных действий (последние 50) — для игрока и разбора.
  static journal(what, name, extra = {}) {
    const life = AstraLife.A.data.life;
    life.journal = [{ t: Date.now(), what, name, ...extra }, ...(life.journal || [])].slice(0, 50);
    AstraLife.A.save();
  }
}

// Рассказы через языковую модель сайта (этап 4). Пока null — только заготовки.
AstraLife.storySource = null;
