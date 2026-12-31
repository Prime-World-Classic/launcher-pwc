// Astra — живой компаньон на главном экране (замок).
//
// Что умеет:
//  - эмоции: neutral, happy, love, proud, surprised, thinking, sleepy, sad, worried, shy, wink.
//    Картинка эмоции — content/img/astra/astra-<эмоция>.webp (варианты -2, -3…, кадр моргания
//    -blink, кадр речи -talking или общий astra-talking.webp). Нет картинки — базовая astra-base.webp,
//    а эмоцию показывают свечение, анимация и частицы (сердечки, искры, Zzz, «!», капля, «?»);
//  - жесты — отдельные позы поверх эмоции (astra-<жест>.webp): машет при входе, ликует после сбора
//    и серии побед, показывает рукой на здание (вправо — зеркально), скучает перед сном, крепко
//    спит, дуется, если её предложения подряд пропускают. Нет кадра — жеста просто нет;
//  - симпатия к игроку (0–100, своя у каждого аккаунта): растёт от ежедневных заходов, разговоров
//    и помощи, медленно падает, если игрока долго нет. От неё зависят тон и эмоции;
//  - ведёт себя как человек: случайные паузы, «печатает…», не повторяет фразы подряд, молчит, пока
//    открыто окно, идёт заставка (AFK) или лаунчер свёрнут, засыпает без действий и просыпается от
//    движения мыши, смущается, если её часто трогать, не болтает чаще пары раз в несколько минут;
//  - помогает: предлагает собрать готовые ресурсы фермы (сбор — по одному зданию подряд, как
//    требует App.api), по настройке собирает сама, когда склад здания полон; подсказки по замку,
//    иногда указывает на нужное здание.
// Настройки (Настройки → Интерфейс): astra, astraHints, astraAutoCollect.
// Разметка — только textContent: окно лаунчера имеет доступ к ПК игрока, HTML из строк здесь нет.

import { App } from '../app.js';
import { Lang } from '../lang.js';
import { Settings } from '../settings.js';
import { Castle } from '../castle.js';
import { CastleFarm } from '../castleFarm.js';
import { CastleCinematic } from '../castleCinematic.js';
import { Stats } from '../stats.js';
import { AstraLife } from './astraLife.js';
import { AstraBuildTips } from './astraBuildTips.js';
import { AstraScene } from './astraScene.js';
import { AstraWalk } from './astraWalk.js';
import { AstraTalk } from './astraTalk.js';
import { AstraEars } from './astraEars.js';
import { AstraMatch3 } from './astraMatch3.js';
import { AstraHelper } from './astraHelper.js';
import { AstraHouse } from './astraHouse.js';
import { AstraHouseRoom } from './astraHouseRoom.js';
import { AstraOutfit } from './astraOutfit.js';
import { AstraWorld } from './astraWorld.js';
import { AstraNews } from './astraNews.js';
import { AstraVoice, INTERJECTIONS } from './astraVoice.js';
import { AstraGift } from './astraGift.js';
import { AstraDiary } from './astraDiary.js';

const IMG_DIR = 'content/img/astra/';
const EMOTIONS = {
  neutral: { glow: '#9b7bff', fx: '' },
  happy: { glow: '#ffd36b', fx: 'spark' },
  love: { glow: '#ff6fb1', fx: 'heart' },
  proud: { glow: '#ffb347', fx: 'spark' },
  surprised: { glow: '#7fd8ff', fx: 'bang' },
  thinking: { glow: '#8fa8ff', fx: 'dots' },
  sleepy: { glow: '#6c6aa8', fx: 'zzz' },
  sad: { glow: '#6f8fb8', fx: 'tear' },
  worried: { glow: '#ff9f6b', fx: 'drop' },
  shy: { glow: '#ff8fb8', fx: 'blush' },
  wink: { glow: '#c38bff', fx: 'spark' },
};
// Жесты: своя поза, свой цвет свечения. Рта и моргания у них нет — пока жест на экране, лицо не меняется.
const GESTURES = {
  wave: { glow: '#ffd36b', fx: 'spark' },
  cheer: { glow: '#ffd36b', fx: 'spark' },
  'point-left': { glow: '#ffd36b', fx: '' },
  'point-up': { glow: '#ffd36b', fx: '' },
  sleeping: { glow: '#5d5b96', fx: 'zzz' },
  bored: { glow: '#8a86b8', fx: '' },
  pout: { glow: '#ff8fb8', fx: '' },
  // мини-игра (astraMatch3.js; лист «Астра_эмоции_и_жесты», владелец 10.11)
  'm3-reach': { glow: '#b79bff', fx: '' },
  'm3-hold': { glow: '#b79bff', fx: '' },
  'm3-release': { glow: '#b79bff', fx: '' },
  'm3-think': { glow: '#8fb3ff', fx: '' },
  'm3-focus': { glow: '#8fb3ff', fx: '' },
  'm3-point': { glow: '#ffd36b', fx: '' },
  'm3-cheer': { glow: '#ffd36b', fx: 'spark' },
  'm3-shrug': { glow: '#8a86b8', fx: '' },
  'm3-story': { glow: '#ff9fd0', fx: '' },
  'm3-flag': { glow: '#ffd36b', fx: 'spark' },
};
const FX_TEXT = { heart: '♥', spark: '✦', bang: '!', dots: '…', zzz: 'z', tear: '💧', drop: '💧', blush: '♥', dizzy: '@', sick: '~', note: '♪', star: '★', flake: '❄', butterfly: '🦋', smoke: '💨' };
const IDLE_SLEEP_MS = 3 * 60 * 1000;
const REPEAT_MS = 45 * 60000; // одна и та же фраза сама по себе — не чаще раза в 45 минут
const IDLE_BORED_MS = 110 * 1000; // скучает перед сном
const DEEP_SLEEP_MS = 2 * 60 * 1000; // дремлет → крепко спит
const POUT_AFTER = 3; // столько предложений подряд пропущено — дуется
const POUT_EVERY_MS = 30 * 60 * 1000;
const STORE = 'astra.companion.';

// Реплики. {n} {d} — подстановки. Ключ — для «не повторять подряд».
// Тексты Astra. ru-блок читает tools/astra-voice/render.mjs (озвучка): массивы строк в одинарных кавычках.
const PHRASES = {
  ru: {
    compliment: ['У тебя отличный вкус — замок выглядит чудесно.', 'Ты так спокойно играешь — завидую.', 'С тобой даже поражения не страшные.', 'Мне нравится, как ты думаешь наперёд.'],
    smalltalk: ['А какой у тебя любимый герой? Я никому не скажу.', 'Как думаешь, кто сильнее — огонь или лёд?', 'Мне иногда интересно, о чём думают герои перед боем.', 'Если строить замок с нуля — какое здание ставить первым?', 'Ты больше любишь нападать или защищаться?', 'Я заметила, что ты всегда возвращаешься. Мне это нравится.', 'Как прошёл твой день? Я тут весь день смотрела на облака.', 'Давай после боя просто посидим и послушаем замок?', 'Знаешь, в замке ночью слышно, как поёт фонтан.'],
    hello_first: ['Привет! Я Астра. Буду рядом в замке — подскажу, напомню и помогу с хозяйством.'],
    hello_day: ['С возвращением!', 'Привет-привет! Рада тебя видеть.', 'О, ты здесь! Пойдём в бой?', 'Доброго дня, командир!', 'Привет! Замок без тебя скучал.', 'Ура, ты пришёл! То есть пришла… В общем, ура!', 'Привет! Я как раз навела порядок к твоему приходу.', 'Здравствуй! Чай не предлагаю, но могу собрать ресурсы.', 'Наконец-то! Я уже начала разговаривать с котом.'],
    hello_love: ['Ты здесь! Я ждала ♥', 'Мой любимый игрок снова в замке!', 'Привет! Без тебя в замке скучно.', 'Ура! Самый важный человек в замке вернулся.', 'Я так рада тебя видеть, что даже фонтан заблестел.'],
    hello_back: ['Тебя так долго не было… Я скучала.', 'Наконец-то! Без тебя тут было совсем тихо.', 'Ты здесь! Я каждый день смотрела на ворота.'],
    night: ['Уже поздно… Может, ещё один бой и спать?', 'Ночь на дворе, а мы всё в замке.', 'Луна уже высоко. Не засиживайся, хорошо?'],
    wake: ['Ой! Я задремала…', 'А? Я не сплю! Почти.', 'О, ты снова тут! Я чуть не уснула.', 'Ммм… Мне снилось, что мы выиграли турнир.', 'Я не спала, я медитировала. Честно!'],
    click: ['Да-да?', 'Я здесь!', 'Чем помочь?', 'Хи-хи.', 'Мы отличная команда.', 'Удачи в бою!', 'Слушаю внимательно!', 'Что будем делать?', 'Я вся внимание.', 'Ой, привет ещё раз!', 'Нужна помощь? Я рядом.', 'Тук-тук! Кто там? Это я.'],
    click_love: ['Ты лучше всех ♥', 'Я рада, что мы вместе.', 'С тобой спокойно.', 'Мне с тобой не бывает скучно.', 'Хорошо, что ты есть.'],
    shy: ['Ну хватит, щекотно!', 'Эй, я смущаюсь…', 'Ой… ты чего?', 'Я же сейчас покраснею!', 'Всё-всё, я поняла: меня заметили.'],
    collect_offer: ['Ферма наработала ресурсы. Собрать?', 'Здания ждут, когда их опустошат. Собрать всё?', 'Есть урожай! Заберём?', 'Склады потихоньку полнеют. Собрать?'],
    collect_full: ['Здание «{n}» заполнено — ресурсы пропадают! Собрать?', 'Скорее, «{n}» уже до краёв!'],
    collect_done: ['Собрала! Всё в казне.', 'Готово — ресурсы на складе.', 'Всё собрано, казна довольна.', 'Урожай в амбаре!'],
    collect_auto: ['Склад был полон — я сама всё собрала.', 'Пока тебя не было, собрала ресурсы, чтобы не пропали.', 'Я присмотрела за фермами: всё собрано.'],
    collect_none: ['Пока нечего собирать — здания ещё работают.', 'Фермы трудятся, урожай будет чуть позже.', 'Рано ещё, склады только наполняются.'],
    collect_auto_here: ['Собрала урожай — всё в казне!', 'Немного магии — и ресурсы на складе.', 'Готово, фермы опустели, казна полна.', 'Чирик-чирик, ресурсы — в казну!'],
    tips: [
      ['Чем выше уровень фермы, тем больше она приносит за час.', 'light_farm'],
      ['Склад ограничивает, сколько ресурсов влезет. Улучши его, если часто переполняется.', 'storage'],
      ['Собирай ресурсы почаще: полное здание перестаёт копить.', 'heavy_farm'],
      ['Задания слева дают награды — загляни, вдруг что-то уже выполнено.', ''],
      ['В библиотеке и таверне иногда появляется что-то интересное.', 'library'],
      ['Если долго ничего не делать, замок перейдёт в красивый режим. Мышь — и всё вернётся.', ''],
      ['Мои подсказки можно выключить: Настройки, вкладка Астры.', ''],
      ['Мои подсказки можно настроить: Настройки, вкладка Астры.', ''],
      ['Задания слева иногда дают целых героев. Загляни!', ''],
      ['Склад решает, сколько ресурсов поместится. Растёт склад — растёт и спокойствие.', 'storage'],
      ['Можно позвать меня голосом — просто скажи «Астра». Включается в настройках.', ''],
      ['В мини-игре я могу подсказать ход или сыграть за тебя. Кликни по мне там.', ''],
      ['На ярмарке иногда появляются редкие скины. Я слежу за витриной.', ''],
      ['Если открыть героя и кликнуть по мне, я соберу билд как у сильных игроков.', ''],
    ],
    love: ['Мне нравится играть с тобой.', 'Ты сегодня в форме!', 'Я в тебя верю.', 'Знаешь, ты делаешь этот замок теплее.', 'Я рада, что мы вместе в этом замке.'],
    joke: [
      'Если долго смотреть на ферму, ферма начинает смотреть на тебя.',
      'Я посчитала травинки в замке. Сто тысяч. Ну, плюс-минус.',
      'Мой план на день: поддержать тебя, посмотреть на облака и снова поддержать тебя.',
      'Говорят, лучший билд — тот, с которым побеждаешь. А я в нём ещё и красивая.',
      'Пошла бы с тобой в бой, но у меня рукава длинные. Запутаюсь.',
      'Кристаллы не растут на деревьях. Я проверяла. Все деревья.',
      'Я хотела научиться жонглировать, но ресурсы всё время падают в казну.',
      'Кот в замке думает, что замок принадлежит ему. Честно говоря, я не спорю.',
      'Говорят, у единорога есть секрет. Я думаю, секрет — в шампуне.',
      'Я пробовала колдовать погоду. Получился дождь. Я хотела радугу.',
      'Если долго не нажимать на кнопку «В бой», она начинает скучать. Я проверяла.',
      'Мой любимый спорт — бег до склада, пока ресурсы не пропали.',
      'Я написала стих: замок, фермы, тишина… Дальше не придумала.',
      'Знаешь, почему фонтан всегда в хорошем настроении? Он умеет отпускать.',
      'Почему волшебницы не играют в прятки? Их всегда выдаёт сияние.',
      'Я пыталась приручить дракона. Он приручил меня — теперь я ношу ему печенье.',
      'Мой любимый приём в бою — моральная поддержка. Урон нулевой, зато от души.',
      'Если союзник ушёл в лес и не вернулся — значит, он нашёл грибы.',
      'Говорят, магия требует жертв. Я пожертвовала утренним сном. Не помогло.',
      'Склад сказал, что он полный. Я сказала, что он просто не умеет делиться.',
      'Я хотела стать бронёй для твоего героя, но меня взяли только в талисманы.',
      'Кот снова спит на складе. Это не лень, это охрана ресурсов.',
      'Знаешь, как зовут самого быстрого героя? Тот, кто первым бежит к ферме.',
      'Я выучила новое заклинание: «вернись, пожалуйста». Работает только на тебя.',
      'Если проиграл — значит, враги просто очень старались. Давай дадим им шанс ещё раз.',
      'Однажды я наколдовала себе зонтик. Он улетел. Теперь у ворон модный зонтик.',
      'Единорог считает себя лошадью с рогом. Лошади считают его выпендрёжником.',
      'Я пробовала медитировать. Уснула. Это тоже считается?',
      'Говорят, ветер в замке шепчет секреты. Пока что он шепчет только «у-у-у».',
      'Хочешь секрет? Талант «Удача» — это я. Ну, иногда.',
      'Я поставила будильник на победу. Он зазвонит, когда нажмёшь «В бой».',
      'Решила вести дневник. Первая запись: «Сегодня снова было весело».',
      'Почему у башни нет друзей? Она слишком высоко себя ставит.',
      'Однажды я сварила зелье силы. Получился компот. Вкусный, кстати.',
    ],
    win: ['Победа на {h}! Красиво сыграно.', 'Ещё одна победа! {h} в твоих руках — сила.', 'Видела бой на {h}? Я — да. Молодец!', 'Победа! {h} сегодня на высоте.', 'Вот это да! С {h} у тебя всё получается.'],
    win_streak: ['Победа за победой! Ты в ударе!', 'Серия побед — не останавливайся!', 'Опять победа! Кажется, тебя уже не остановить.'],
    flawless: ['Ни одной смерти за бой! Как ты это делаешь?', 'Без единой смерти — я под впечатлением!', 'Ни разу не упасть — это высший класс!'],
    rating_up: ['Рейтинг растёт! Так держать.', 'Ещё ступенька вверх по рейтингу!'],
    loss: ['Не повезло на {h}. Следующий будет наш.', 'Поражение — тоже опыт. Отдохни минутку и снова в бой.', 'Ничего, на {h} у тебя ещё всё получится.', 'Бывает. Главное — мы разберёмся, что пошло не так.', 'Эх… Зато какой был бой!'],
    loss_streak: ['Несколько поражений подряд… Может, сменим героя или передохнём?', 'Чёрная полоса бывает у всех. Давай сделаем паузу и вернёмся сильнее.', 'Не сдаёмся! Но чай с перерывом не помешает.'],
    sleepy: ['Zzz…'],
    shake_dizzy: ['Ай-ай-ай, не тряси меня!', 'Голова кружится…', 'Эй! Я же не погремушка!'],
    shake_sick: ['Ой… меня сейчас стошнит…', 'Всё, хватит… мне плохо…', 'Перестань… я сейчас… ой…'],
    pet: ['Мурр… приятно.', 'Ой, щекотно! Ещё чуть-чуть.', 'Ты меня балуешь.', 'Хи-хи, ещё!', 'Мне так спокойно, когда ты рядом.'],
    pet_much: ['Всё-всё, причёску испортишь!'],
    praise: ['Спасибо! Я стараюсь ради тебя.', 'Правда? Мне очень приятно!', 'Хи-хи, ты меня смущаешь.', 'Ой, от таких слов я сейчас взлечу!', 'Запомню этот момент навсегда.'],
    shake_ok: ['Фух… Земля перестала крутиться.', 'Больше так не делай, ладно?', 'Уф. Кажется, я снова в порядке.'],
    pout: ['Хм. Меня сегодня совсем не слушают…', 'Я тут вообще-то стараюсь!', 'Обидеться, что ли? …Нет, на тебя не получается.', 'Ладно-ладно, молчу. Почти.'],
    collect: 'Собрать',
    m_mute: 'Без голоса',
    m_unmute: 'Включить голос',
    m_hide: 'Спрятать на час',
    m_home: 'Вернуть на место',
    m_settings: 'Параметры помощника Астры',
    m_off: 'Выключить Астру',
    m_build: 'Собери мне билд',
    m_pet: 'Погладить',
    m_room: 'В гости к Астре',
    m_quests: 'Что по заданиям?',
    m_m3hint: 'Подскажи ход',
    m_m3play: 'Сыграй за меня',
    m_m3stop: 'Хватит, я сам',
    m3_ask: 'Подсказать ход или сыграть за тебя?',
    m_talk: 'Послушай меня',
    m_praise: 'Похвалить',
    later: 'Позже',
    close: 'Закрыть',
    hide: 'Скрыть Астру',
    name: 'Астра',
  },
  en: {
    compliment: ['You have great taste — the castle looks wonderful.', 'You play so calmly — I envy you.', 'With you even defeats are not scary.', 'I like how you think ahead.'],
    smalltalk: ['Who is your favourite hero? I will not tell anyone.', 'What do you think is stronger — fire or ice?', 'I sometimes wonder what heroes think about before a battle.', 'If you built the castle from scratch, which building would you place first?', 'Do you prefer attacking or defending?', 'I noticed you always come back. I like that.', 'How was your day? I spent mine watching the clouds.', 'After the battle, shall we just sit and listen to the castle?', 'You know, at night you can hear the fountain singing in the castle.'],
    hello_first: ["Hi! I'm Astra. I'll stay in the castle with you — tips, reminders and help with the farm."],
    hello_day: ['Welcome back!', 'Hey there! Good to see you.', 'Oh, you are here! Ready for a battle?', 'Good day, commander!'],
    hello_love: ['You came! I was waiting ♥', 'My favourite player is back!', 'Hi! The castle is boring without you.'],
    hello_back: ['You were away for {d} days. I missed you…', 'Finally! {d} days without you is a lot.'],
    night: ["It's late… one more battle and to bed?", "It's night outside and we're still in the castle."],
    wake: ['Oh! I dozed off…', "Huh? I'm not asleep! Almost.", 'You are back! I nearly fell asleep.'],
    click: ['Yes?', "I'm here!", 'How can I help?', 'Hehe.', "We're a great team.", 'Good luck in battle!'],
    click_love: ["You're the best ♥", "I'm glad we're together.", 'I feel calm with you.'],
    shy: ["Stop it, that tickles!", "Hey, you're making me blush…", 'Oh… what was that for?'],
    collect_offer: ['The farm has produced resources. Collect?', 'The buildings are waiting to be emptied. Collect all?'],
    collect_full: ['“{n}” is full — resources are being lost! Collect?', 'Quick, “{n}” is overflowing!'],
    collect_done: ['Collected! Everything is in the treasury.', 'Done — resources are in storage.'],
    collect_auto: ['A building was full — I collected it myself.', 'While you were away I collected resources so they would not be lost.'],
    collect_none: ['Nothing to collect yet — the buildings are still working.'],
    collect_auto_here: ['Harvest collected — all in the treasury!', 'A little magic and the resources are in storage.', 'Done, farms emptied, treasury full.'],
    tips: [
      ['The higher the farm level, the more it produces per hour.', 'light_farm'],
      ['Storage limits how much fits. Upgrade it if it often overflows.', 'storage'],
      ['Collect often: a full building stops producing.', 'heavy_farm'],
      ['Quests on the left give rewards — maybe something is already done.', ''],
      ['Something interesting sometimes appears in the library and the tavern.', 'library'],
      ['If you stay idle, the castle switches to a cinematic view. Move the mouse to come back.', ''],
      ['My hints can be turned off: Settings → Interface.', ''],
    ],
    love: ['I like playing with you.', "You're in great shape today!", 'I believe in you.'],
    joke: [
      'If you stare at a farm long enough, the farm starts staring back.',
      'I counted the grass blades in the castle. A hundred thousand. Give or take.',
      'My plan for today: cheer for you, watch the clouds, cheer for you again.',
      'They say the best build is the one you win with. I just make it prettier.',
      'I would join you in battle, but my sleeves are too long. I would trip.',
      'Crystals do not grow on trees. I checked. Every tree.',
    ],
    win: ['Victory with {h}! {kda} — beautiful.', 'Another win! {h} suits you.', 'I watched that {h} game. Well done!'],
    win_streak: ['{n} wins in a row! You are on fire!', 'A {n}-win streak — keep going!'],
    flawless: ['Not a single death! How do you do that?', 'Zero deaths — I am impressed!'],
    rating_up: ['+{d} rating! We are growing.'],
    loss: ['Bad luck with {h}. The next one is ours.', 'A loss is experience too. Rest a minute and go again.', 'You will get it with {h} next time.'],
    loss_streak: ['{n} losses in a row… Maybe switch heroes or take a break?', 'Everyone has a bad streak. Let us pause and come back stronger.'],
    sleepy: ['Zzz…'],
    shake_dizzy: ['Hey, stop shaking me!', 'My head is spinning…', 'I am not a rattle!'],
    shake_sick: ['Oh… I think I am going to be sick…', 'Stop… I feel awful…', 'Please… stop… ugh…'],
    pet: ['Purr… that is nice.', 'Hehe, it tickles! A bit more.', 'You are spoiling me.', 'Hehe, more!'],
    pet_much: ['Okay, okay, you will ruin my hair!'],
    praise: ['Thank you! I do my best for you.', 'Really? That is so nice!', 'Hehe, you are making me blush.'],
    shake_ok: ['Phew… the world stopped spinning.', 'Do not do that again, okay?', 'Okay. I think I am fine now.'],
    pout: ['Hmph. Nobody listens to me today…', 'I am trying my best here, you know!', 'Should I be offended? …No, I can not stay mad at you.'],
    collect: 'Collect',
    m_mute: 'Mute voice',
    m_unmute: 'Unmute voice',
    m_hide: 'Hide for an hour',
    m_home: 'Back to her place',
    m_settings: 'Astra assistant settings',
    m_off: 'Turn Astra off',
    m_build: 'Build it for me',
    m_pet: 'Pet her',
    m_room: 'Visit Astra',
    m_quests: 'Any quest news?',
    m_m3hint: 'Hint a move',
    m_m3play: 'Play for me',
    m_m3stop: 'Stop, I will play',
    m3_ask: 'Shall I hint a move or play for you?',
    m_talk: 'Listen to me',
    m_praise: 'Praise her',
    later: 'Later',
    close: 'Close',
    hide: 'Hide Astra',
    name: 'Astra',
  },
};

const rnd = (a, b) => a + Math.random() * (b - a);
const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

export class AstraCompanion {
  static root = null;
  static parts = {};
  static emotion = 'neutral';
  static timers = new Set();
  static loop = 0;
  static inBattle = false; // идёт бой: молчит, не анимируется и не грузит ПК (pw:game-run/stop из mm.js)
  static lastInput = Date.now();
  static asleep = false;
  static nextTalk = 0;
  static recent = [];
  static clicks = [];
  static busy = false;
  static pointer = null;
  static images = new Map();
  static data = null;
  static pose = null; // жест на экране (wave, cheer, …) или null
  static poseId = 0;
  static picSeq = 0; // последний запрошенный кадр — старые асинхронные запросы не перебивают новый

  // ---------- settings ----------
  static enabled() {
    return Settings.settings?.astra !== false;
  }
  static hints() {
    return Settings.settings?.astraHints !== false;
  }
  // режим сбора: false | 'full' | 'auto' (см. settings.js astraCollectMode)
  static collectMode() {
    const m = Settings.settings?.astraCollectMode;
    if (m === false || Settings.settings?.astraAutoCollect === false && m === undefined) return false;
    return m === 'full' ? 'full' : 'auto';
  }
  static autoCollect() {
    return AstraCompanion.collectMode() !== false;
  }
  // 0 — сама не заговаривает (только ответы и предложения с кнопками), 0.5 редко, 1 обычно, 2 часто
  static chatter() {
    const v = Number(Settings.settings?.astraChatter ?? 1);
    return Number.isFinite(v) ? Math.max(0, Math.min(2, v)) : 1;
  }
  // интервал «сама заговорить» с учётом разговорчивости (мс)
  // ---------- сколько она болтает сама ----------
  // интервал болтовни по разговорчивости: «часто» — 2 мин, «обычно» — 4, «редко» — 8
  static chatterGapMs() {
    const c = AstraCompanion.chatter();
    return c >= 2 ? 2 * 60000 : c >= 1 ? 4 * 60000 : 8 * 60000;
  }
  static chatterReady(now = Date.now()) {
    return now - (AstraCompanion.lastChatter || 0) >= AstraCompanion.chatterGapMs();
  }
  static saidRecently(text, now = Date.now()) {
    const t = AstraCompanion.saidAt?.get(text);
    return !!t && now - t < REPEAT_MS;
  }
  // own — сказала сама (не в ответ игроку): от этого момента считается интервал болтовни
  static markSaid(text, own) {
    const now = Date.now();
    const m = (AstraCompanion.saidAt ||= new Map());
    m.delete(text);
    m.set(text, now);
    if (m.size > 300) for (const k of [...m.keys()].slice(0, 100)) m.delete(k);
    if (own) AstraCompanion.lastChatter = now;
  }
  static talkGap(minS, maxS) {
    return (rnd(minS, maxS) * 1000) / Math.max(0.5, AstraCompanion.chatter());
  }
  static lead() {
    const list = (INTERJECTIONS[Lang.target] || INTERJECTIONS.ru)?.lead || [];
    return Lang.target === 'ru' ? list[Math.floor(Math.random() * list.length)] || '' : '';
  }
  static opt(key) {
    return Settings.settings?.[key] !== false;
  }

  // Настройки → «Astra»: показать/скрыть и вид — сразу, без перезапуска.
  static applySetting() {
    if (!AstraLife.spendOn()) AstraLife.cancelUpgrade();
    if (AstraCompanion.enabled()) {
      const host = document.getElementById('castle-body');
      if (host && !AstraCompanion.root?.isConnected) AstraCompanion.mount(host);
      AstraCompanion.applyLook();
    } else {
      AstraCompanion.unmount();
    }
  }
  // размер (50–160%), непрозрачность фигуры (30–100%) и «поверх окон»
  static applyLook() {
    const root = AstraCompanion.root;
    if (!root) return;
    const num = (key, def, lo, hi) => { const v = Number(Settings.settings?.[key]); return Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : def)); };
    root.style.setProperty('--astra-scale', String(num('astraScale', 80, 50, 160) / 100));
    root.style.setProperty('--astra-opacity', String(num('astraOpacity', 90, 30, 100) / 100));
    root.style.setProperty('--astra-text', String(num('astraTextSize', 85, 80, 160) / 100));
    root.classList.toggle('is-under', !AstraCompanion.opt('astraOnTop'));
    if (Settings.settings?.astraVoice === false) AstraVoice.stop();
  }
  // пробная фраза голосом (ползунок громкости голоса отпустили)
  static voiceTest() {
    Promise.resolve(AstraVoice.load()).then(() => AstraVoice.play(AstraCompanion.t('click')[1] || AstraCompanion.t('click')[0], 'happy'));
  }
  // вернуть на место по умолчанию (её место после перетаскивания забывается)
  static resetPlace() {
    if (AstraCompanion.data) { AstraCompanion.data.pos = null; AstraCompanion.save(); }
    const root = AstraCompanion.root;
    if (!root) return;
    root.style.right = '';
    root.style.bottom = '';
    AstraCompanion.place();
  }
  // «Место на экране» в настройках — выбор из списка (тестер 17.12: кнопка «Вернуть на место» была непонятной).
  // Места — те же доли, что при перетаскивании (right/bottom в %); «слева» — как у moveAside.
  static PLACES = { left: { r: 68, b: 14 }, center: { r: 38, b: 6 } };
  static placeChoice() {
    const p = AstraCompanion.data?.pos;
    if (!p) return 'default';
    const hit = Object.entries(AstraCompanion.PLACES).find(([, v]) => Math.abs(v.r - p.r) < 0.5 && Math.abs(v.b - p.b) < 0.5);
    return hit ? hit[0] : 'custom';
  }
  static placeAt(where) {
    if (where === 'default') return AstraCompanion.resetPlace();
    const p = AstraCompanion.PLACES[where];
    if (!p || !AstraCompanion.data) return; // 'custom' — своё место перетаскиванием, менять нечего
    if (AstraCompanion.root?.classList.contains('is-full')) AstraWalk.reset();
    AstraCompanion.data.pos = { ...p };
    AstraCompanion.save();
    if (AstraCompanion.root) {
      AstraCompanion.root.style.right = p.r + '%';
      AstraCompanion.root.style.bottom = p.b + '%';
    }
  }
  static hideFor(ms) {
    if (!AstraCompanion.data) return;
    AstraCompanion.data.hiddenUntil = Date.now() + ms;
    AstraCompanion.data.hiddenFor = Math.round(ms / 60000);
    AstraCompanion.save();
    AstraCompanion.hideBubble();
    if (AstraCompanion.root) AstraCompanion.root.hidden = true;
    AstraEars.stop();
    AstraDiary.revoke();
  }
  // «Спрятать» в настройках: на сколько минут спрятана сейчас (0 — не спрятана)
  static hiddenChoice() {
    const d = AstraCompanion.data;
    return d && Date.now() < (Number(d.hiddenUntil) || 0) ? Number(d.hiddenFor) || 60 : 0;
  }
  static showNow() {
    if (!AstraCompanion.data) return;
    AstraCompanion.data.hiddenUntil = 0;
    AstraCompanion.save();
    if (AstraCompanion.root && document.getElementById('castle-body')) AstraCompanion.root.hidden = false;
  }
  // все настройки Astra — как по умолчанию, место — по умолчанию, «спрятана на час» снимается
  static revokeOnline() {
    AstraEars.revokePhrase();
    AstraTalk.revoke();
    AstraTalk.offlineUntil = 0;
    AstraDiary.revoke();
  }
  static resetSettings() {
    AstraLife.cancelUpgrade();
    for (const [k, v] of Object.entries(Settings.defaultSettings)) if (k.startsWith('astra')) Settings.settings[k] = v;
    Settings.WriteSettings();
    if (AstraCompanion.data) AstraCompanion.data.hiddenUntil = 0;
    AstraCompanion.resetPlace();
    AstraEars.stop();
    AstraDiary.revoke();
    AstraCompanion.applySetting();
  }

  static t(key) {
    const lang = PHRASES[Lang.target] ? Lang.target : 'ru';
    return PHRASES[lang][key] ?? PHRASES.ru[key];
  }

  // ---------- per-player memory (симпатия) ----------
  static key() {
    return STORE + (Number(App.storage?.data?.id) || 0);
  }
  static load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(AstraCompanion.key()) || 'null'); } catch {}
    return d && typeof d === 'object' ? d : { affinity: 20, lastSeen: 0, lastDay: '', first: true, pos: null, lastAuto: 0 };
  }
  // память «что уже говорила» (последние 80 фраз) хранится вместе с симпатией — и между запусками
  // (владелец 10.11: «чтобы она не повторялась»)
  static save() {
    if (AstraCompanion.data) AstraCompanion.data.recent = (AstraCompanion.recent || []).slice(0, 80);
    try { localStorage.setItem(AstraCompanion.key(), JSON.stringify(AstraCompanion.data)); } catch {}
  }
  // запомнить сказанное (общая память для всех модулей Astra)
  static remember(s) {
    if (!s) return;
    AstraCompanion.recent = [s, ...(AstraCompanion.recent || []).filter((x) => x !== s)].slice(0, 80);
  }
  // из списка — не звучавшее дольше всех; без повторов, пока есть из чего выбирать
  static freshest(list) {
    const recent = AstraCompanion.recent || [];
    const fresh = list.filter((x) => !recent.includes(x));
    if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)];
    return list.reduce((best, x) => (recent.indexOf(x) > recent.indexOf(best) ? x : best), list[0]);
  }
  static affinity(delta) {
    const d = AstraCompanion.data;
    d.affinity = Math.max(0, Math.min(100, (Number(d.affinity) || 0) + delta));
    AstraCompanion.save();
  }

  // ---------- mount ----------
  static mount(host) {
    if (!AstraCompanion.enabled() || !host) return;
    AstraCompanion.unmount();
    AstraCompanion.data = AstraCompanion.load();
    AstraCompanion.recent = Array.isArray(AstraCompanion.data.recent) ? AstraCompanion.data.recent.slice(0, 80) : [];
    const root = el('div', 'astra-c');
    root.dataset.emotion = 'neutral';
    const aura = el('span', 'astra-c__aura');
    const fx = el('span', 'astra-c__fx');
    fx.setAttribute('aria-hidden', 'true');
    // два слоя картинки: новая эмоция проявляется поверх старой (crossfade ~150 мс)
    const mk = () => { const i = el('img', 'astra-c__pic'); i.alt = ''; i.draggable = false; return i; };
    const pic = mk();
    const pic2 = mk();
    pic.classList.add('is-on');
    pic.src = AstraOutfit.src('astra-base');
    const body = el('button', 'astra-c__body');
    body.type = 'button';
    body.setAttribute('aria-label', AstraCompanion.t('name'));
    body.append(aura, pic2, pic, fx);
    const bubble = el('div', 'astra-c__bubble');
    bubble.setAttribute('role', 'status');
    bubble.setAttribute('aria-live', 'polite');
    bubble.hidden = true;
    const text = el('p', 'astra-c__text');
    const acts = el('div', 'astra-c__acts');
    const ear = el('span', 'astra-c__ear', '🎙');
    ear.setAttribute('aria-hidden', 'true');
    body.append(ear);
    const x = el('button', 'astra-c__x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', AstraCompanion.t('close'));
    x.addEventListener('click', () => AstraCompanion.hideBubble(true));
    bubble.append(x, text, acts);
    root.append(bubble, body);
    // поверх всего (окна, оверлеи, быстрые вкладки — решение владельца 10.11): живёт в <body>,
    // а не в сцене замка; пока замка нет на экране — спрятана (tick)
    document.body.append(root);
    AstraCompanion.root = root;
    AstraCompanion.parts = { body, pic, pic2, fx, bubble, text, acts, aura };
    AstraCompanion.frame = '';
    AstraCompanion.pose = null;
    AstraCompanion.bored = false;
    AstraCompanion.preload();

    // запомненное место (её можно перетащить)
    const pos = AstraCompanion.data.pos;
    if (pos && Number.isFinite(pos.r) && Number.isFinite(pos.b)) {
      root.style.right = pos.r + '%';
      root.style.bottom = pos.b + '%';
    }
    AstraCompanion.dragging(body);
    body.addEventListener('contextmenu', (e) => AstraCompanion.menu(e));
    AstraVoice.load();
    AstraCompanion.applyLook();
    AstraCompanion.place();
    body.addEventListener('click', (e) => { if (!AstraCompanion.dragMoved) AstraCompanion.onClick(e); });

    AstraCompanion.lastInput = Date.now();
    AstraCompanion.mountedAt = Date.now();
    AstraCompanion.asleep = false;
    AstraCompanion.on(document, 'pointermove', AstraCompanion.onInput, { passive: true });
    body.addEventListener('pointermove', (e) => AstraCompanion.petTrack(e), { passive: true });
    AstraCompanion.on(document, 'keydown', AstraCompanion.onInput);
    AstraCompanion.loop = setInterval(AstraCompanion.tick, 1000);
    clearInterval(AstraCompanion.collectTimer);
    AstraCompanion.collectTimer = setInterval(AstraCompanion.collectTimerTick, 20000);
    AstraCompanion.blinking();
    AstraCompanion.setEmotion('neutral');
    // домик стоит — сначала выходит из двери на крыльцо, потом здоровается (astraHouse.js)
    AstraCompanion.later(() => {
      if (AstraHouse.placed() && !AstraCompanion.data.first) AstraHouse.porch().catch(() => {}).finally(() => AstraCompanion.greet());
      else AstraCompanion.greet();
    }, rnd(1200, 2600));
    AstraCompanion.nextTalk = Date.now() + AstraCompanion.talkGap(60, 120);
    AstraLife.attach(AstraCompanion);
    AstraScene.attach(AstraCompanion);
    AstraWalk.attach(AstraCompanion);
    AstraTalk.attach(AstraCompanion);
    AstraCompanion.on(document, 'visibilitychange', () => AstraEars.apply());
    AstraCompanion.on(window, 'pw:game-run', () => AstraCompanion.battleSuspend());
    AstraCompanion.on(window, 'pw:game-stop', () => AstraCompanion.battleResume());
    AstraMatch3.attach(AstraCompanion);
    AstraHelper.attach(AstraCompanion);
    AstraHouse.attach(AstraCompanion);
    AstraWorld.attach(AstraCompanion);
    AstraNews.attach(AstraCompanion);
    AstraGift.attach(AstraCompanion);
    AstraDiary.attach(AstraCompanion);
    AstraCompanion.wardrobe().then(() => AstraCompanion.redraw());
    AstraOutfit.listeners.add(AstraCompanion.redraw);
  }
  // гардероб: чей он и какие образы подарены. Нужен и без Астры на экране — домик открывается,
  // даже когда её выключили (тестер 17.12: «ПКМ → Выключить», потом клик по домику ничего не делал)
  static wardrobe() {
    // подаренные образы — покупки «Отдела Астры» (shop_item.categoryId 7)
    AstraOutfit.fetchOwned = () => App.api.request('shop', 'purchase', { allCategories: true, categories: [7] });
    AstraGift.fetchShop = () => App.api.request('shop', 'available', { allCategories: true, categories: [7] });
    return AstraOutfit.attach(() => String(Number(App.storage?.data?.id) || 0));
  }
  // она задала вопрос («видишь меня?») — запомнить о чём и послушать ответ без имени
  static storageAsk() {
    AstraLife.storageTalk();
  }
  static expectReply(ctx) {
    AstraCompanion.asked = { ctx, at: Date.now() };
    AstraTalk.follow();
  }
  // «подвинься»: в другой нижний угол; back — на своё место
  static moveAside(back = false) {
    const root = AstraCompanion.root;
    if (!root) return;
    if (root.classList.contains('is-full')) AstraWalk.reset();
    if (back) {
      AstraCompanion.data.pos = null;
      root.style.right = '';
      root.style.bottom = '';
    } else {
      const r = Number(AstraCompanion.data.pos?.r);
      const b = Number.isFinite(Number(AstraCompanion.data.pos?.b)) ? Number(AstraCompanion.data.pos.b) : 14;
      const nr = Number.isFinite(r) && r > 40 ? 2 : 68; // была справа — налево, и обратно
      root.style.right = nr + '%';
      root.style.bottom = b + '%';
      AstraCompanion.data.pos = { r: nr, b };
    }
    AstraCompanion.save();
    AstraCompanion.place?.();
  }
  static redraw() {
    const A = AstraCompanion;
    if (!A.root) return;
    A.root.classList.toggle('is-umb', Boolean(AstraOutfit.umbrella));
    for (const p of [A.parts.pic, A.parts.pic2]) if (p) p.src = AstraOutfit.src(A.frame || 'astra-base');
    AstraWalk.refresh?.();
  }

  static unmount() {
    AstraLife.cancelUpgrade();
    clearInterval(AstraCompanion.loop);
    clearInterval(AstraCompanion.collectTimer);
    clearTimeout(AstraCompanion.calmTimer);
    clearTimeout(AstraCompanion.mouthTimer);
    AstraCompanion.talking = false;
    AstraCompanion.typing = false;
    AstraCompanion.queue = [];
    AstraCompanion.timers.forEach((t) => clearTimeout(t));
    AstraCompanion.timers.clear();
    (AstraCompanion.listeners || []).forEach(([t, ev, fn, o]) => t.removeEventListener(ev, fn, o));
    AstraCompanion.listeners = [];
    AstraCompanion.pointerOff();
    AstraCompanion.menuOff();
    AstraWalk.stop();
    AstraEars.stop();
    AstraDiary.revoke();
    AstraMatch3.auto = null;
    AstraVoice.stop();
    AstraCompanion.root?.remove();
    AstraCompanion.root = null;
  }

  static on(target, ev, fn, opts) {
    target.addEventListener(ev, fn, opts);
    (AstraCompanion.listeners ||= []).push([target, ev, fn, opts]);
  }
  // история (из тех, что рассказывает во время мини-игры)
  static story() {
    return AstraMatch3.phrase('m3_story');
  }
  static get buildTips() {
    return AstraBuildTips;
  }
  // Реплика с готовым звуком (живой голос ответа нейросети с сайта, data:audio/…).
  static sayVoiced(text, emotion, audioUrl) {
    AstraVoice.nextUrl = audioUrl;
    AstraCompanion.say(text, emotion, [], Math.min(20000, 4000 + text.length * 40), true);
  }
  // только голос (облачко своё — например, в комнате домика)
  static voice(text, emotion = 'happy') {
    return AstraVoice.play(text, emotion);
  }
  static wait(ms) {
    return new Promise((done) => AstraCompanion.later(done, ms));
  }
  static later(fn, ms) {
    const t = setTimeout(() => { AstraCompanion.timers.delete(t); if (AstraCompanion.root) fn(); }, ms);
    AstraCompanion.timers.add(t);
  }

  // ---------- emotions & picture ----------
  static setEmotion(name, hold = 0) {
    if (!EMOTIONS[name] || !AstraCompanion.root) return;
    // спит — лицо не меняется, пока её не разбудят (отложенные реплики не «будят» её сами)
    if (AstraCompanion.asleep && name !== 'sleepy') return;
    // удивление и гордость — ненадолго (3–5 с), потом прежнее состояние
    if ((name === 'surprised' || name === 'proud') && hold === 0) {
      const back = AstraCompanion.emotion === name ? 'neutral' : AstraCompanion.emotion;
      AstraCompanion.later(() => { if (AstraCompanion.emotion === name) AstraCompanion.setEmotion(back === 'thinking' ? AstraCompanion.mood() : back); }, rnd(3000, 5000));
    }
    AstraCompanion.emotion = name;
    const root = AstraCompanion.root;
    root.dataset.emotion = name;
    // идёт жест — лицо эмоции покажется, когда он закончится
    if (!AstraCompanion.pose) {
      root.style.setProperty('--astra-glow', EMOTIONS[name].glow);
      AstraCompanion.picture(name);
    }
    AstraCompanion.burst(EMOTIONS[name].fx);
    if (hold > 0) AstraCompanion.later(() => { if (AstraCompanion.emotion === name) AstraCompanion.setEmotion(AstraCompanion.mood()); }, hold);
  }

  // Эмоция «по умолчанию» из симпатии и времени суток.
  static mood() {
    if (AstraCompanion.asleep) return 'sleepy';
    const a = Number(AstraCompanion.data?.affinity) || 0;
    if (a >= 75 && Math.random() < 0.35) return 'love';
    return 'neutral';
  }

  // Картинка эмоции, если она есть (варианты -2, -3 — случайно); иначе базовая. Смена — crossfade.
  // Пока она говорит — только основная поза: кадры речи и моргания нарисованы от неё.
  static picture(name, frame = '') {
    const seq = ++AstraCompanion.picSeq;
    const variants = AstraCompanion.talking ? [name] : [name, name + '-2', name + '-3'];
    const pick = async () => {
      const ok = [];
      for (const v of variants) if (await AstraCompanion.exists(v + frame)) ok.push(v + frame);
      return ok.length ? ok[Math.floor(Math.random() * ok.length)] : null;
    };
    pick().then((file) => {
      if (!AstraCompanion.root || seq !== AstraCompanion.picSeq || AstraCompanion.pose) return;
      AstraCompanion.root.classList.toggle('astra-c--art', !!file);
      AstraCompanion.fade(file ? `astra-${file}.webp` : 'astra-base.webp');
    });
  }

  // Есть ли кадр. В лаунчере (NW.js) — файл на диске: без запросов и 404 в консоли.
  static exists(file) {
    if (AstraOutfit.has('astra-' + file)) return Promise.resolve(true); // есть в выбранном образе
    if (AstraCompanion.images.has(file)) return Promise.resolve(AstraCompanion.images.get(file));
    if (typeof nw !== 'undefined' && typeof require === 'function') {
      let has = false;
      try { has = require('fs').existsSync(require('path').join(nw.__dirname, IMG_DIR, `astra-${file}.webp`)); } catch {}
      AstraCompanion.images.set(file, has);
      return Promise.resolve(has);
    }
    const p = new Promise((done) => {
      const img = new Image();
      img.onload = () => done(true);
      img.onerror = () => done(false);
      img.src = IMG_DIR + `astra-${file}.webp`;
    }).then((v) => { AstraCompanion.images.set(file, v); return v; });
    AstraCompanion.images.set(file, p);
    return p;
  }

  // Плавная смена: новый кадр загружается в задний слой и проявляется поверх.
  static fade(file, mirror = false) {
    const { pic, pic2 } = AstraCompanion.parts;
    if (!pic || (AstraCompanion.frame === file && !!AstraCompanion.mirror === mirror)) return;
    AstraCompanion.frame = file;
    AstraCompanion.mirror = mirror;
    const src = AstraOutfit.src(file);
    pic2.src = src;
    pic2.classList.toggle('is-mirror', mirror);
    const swap = () => {
      if (AstraCompanion.frame !== file || !!AstraCompanion.mirror !== mirror) return;
      pic2.classList.add('is-on');
      pic.classList.remove('is-on');
      AstraCompanion.parts.pic = pic2;
      AstraCompanion.parts.pic2 = pic;
    };
    (pic2.decode ? pic2.decode() : Promise.resolve()).then(swap, swap);
  }

  // Мгновенный кадр поверх текущего (моргание, рот при речи) — без crossfade.
  static flash(file) {
    const pic = AstraCompanion.parts.pic;
    if (pic) pic.src = AstraOutfit.src(file || AstraCompanion.frame);
  }

  // Жест на ms мс (0 — пока его не снимут: сон, скука). Кадра нет — ничего не делает.
  static gesture(name, ms = 2500, mirror = false) {
    if (!GESTURES[name] || !AstraCompanion.root) return Promise.resolve(false);
    if (AstraCompanion.asleep !== (name === 'sleeping')) return Promise.resolve(false);
    // поза занята сразу: следующая за жестом реплика (say → setEmotion) не перебьёт его кадр
    const id = ++AstraCompanion.poseId;
    const seq = ++AstraCompanion.picSeq;
    AstraCompanion.pose = name;
    AstraCompanion.root.dataset.gesture = name;
    return AstraCompanion.exists(name).then((has) => {
      if (AstraCompanion.poseId !== id || !AstraCompanion.root) return false;
      if (!has) { AstraCompanion.endGesture(); return false; }
      const root = AstraCompanion.root;
      root.classList.add('astra-c--art');
      root.style.setProperty('--astra-glow', GESTURES[name].glow);
      if (seq === AstraCompanion.picSeq) AstraCompanion.fade(`astra-${name}.webp`, mirror);
      AstraCompanion.burst(GESTURES[name].fx);
      if (ms > 0) AstraCompanion.later(() => { if (AstraCompanion.poseId === id) AstraCompanion.endGesture(); }, ms);
      return true;
    });
  }
  // Снять жест и вернуть лицо текущей эмоции.
  static endGesture() {
    if (!AstraCompanion.dropGesture()) return;
    AstraCompanion.root.style.setProperty('--astra-glow', EMOTIONS[AstraCompanion.emotion]?.glow || EMOTIONS.neutral.glow);
    AstraCompanion.picture(AstraCompanion.emotion);
  }
  // Снять без смены кадра — следом сразу ставят новую эмоцию.
  static dropGesture() {
    if (!AstraCompanion.pose) return false;
    AstraCompanion.pose = null;
    AstraCompanion.poseId++;
    if (AstraCompanion.root) delete AstraCompanion.root.dataset.gesture;
    return !!AstraCompanion.root;
  }

  // Основные состояния — заранее, чтобы первая смена эмоции не мигала пустотой.
  static preload() {
    const main = ['neutral', 'happy', 'love', 'thinking', 'talking', 'neutral-blink', 'happy-blink', 'happy-talking', 'wave'];
    const rest = ['proud', 'surprised', 'sleepy', 'sad', 'worried', 'shy', 'wink', 'cheer', 'point-left', 'point-up', 'bored', 'sleeping', 'pout'];
    const load = (list) => list.forEach((f) => AstraCompanion.exists(f).then((has) => { if (has) { const i = new Image(); i.src = AstraOutfit.src(`astra-${f}`); } }));
    load(main);
    AstraCompanion.later(() => load(rest), 4000);
  }

  // Моргание раз в 4–8 с, глаза закрыты 90–130 мс; кадр -blink, если нарисован, иначе анимацией.
  static blinking() {
    AstraCompanion.later(async () => {
      const name = AstraCompanion.emotion;
      if (!AstraCompanion.asleep && !document.hidden && !AstraCompanion.inBattle && !AstraCompanion.talking) {
        if (AstraCompanion.frame === `astra-${name}.webp` && await AstraCompanion.exists(name + '-blink')) {
          AstraCompanion.flash(`astra-${name}-blink.webp`);
          AstraCompanion.later(() => { if (!AstraCompanion.talking) AstraCompanion.flash(); }, rnd(90, 130));
        } else if (!reduced() && !AstraCompanion.root.classList.contains('astra-c--art')) {
          AstraCompanion.root.classList.add('is-blink');
          AstraCompanion.later(() => AstraCompanion.root?.classList.remove('is-blink'), 140);
        }
      }
      AstraCompanion.blinking();
    }, rnd(4000, 8000));
  }

  // Речь: рот открыт/закрыт с неровным шагом 140–220 мс, только пока идёт реплика.
  static mouth(on) {
    clearTimeout(AstraCompanion.mouthTimer);
    AstraCompanion.talking = on;
    if (!on || reduced()) { AstraCompanion.flash(); return; }
    // кадр речи под эмоцию (astra-happy-talking.webp), иначе общий astra-talking.webp
    const own = AstraCompanion.emotion + '-talking';
    Promise.all([AstraCompanion.exists(own), AstraCompanion.exists('talking')]).then(([mine, common]) => {
      if (!(mine || common) || !AstraCompanion.talking) return;
      const frame = `astra-${mine ? own : 'talking'}.webp`;
      // вариант позы (-2, -3) — сперва основная, к ней нарисован кадр речи
      const base = `astra-${AstraCompanion.emotion}.webp`;
      if (!AstraCompanion.pose && AstraCompanion.frame !== base && AstraCompanion.images.get(AstraCompanion.emotion) === true) AstraCompanion.fade(base);
      let open = false;
      const step = () => {
        if (!AstraCompanion.talking || !AstraCompanion.root) return;
        // жест (машет, показывает) — рот не рисуем, речь продолжится его окончанием
        if (!AstraCompanion.pose) {
          open = !open;
          AstraCompanion.flash(open ? frame : '');
        }
        AstraCompanion.mouthTimer = setTimeout(step, rnd(140, 220));
      };
      step();
    });
  }

  static burst(kind) {
    if (!kind || reduced() || !AstraCompanion.parts.fx) return;
    const fx = AstraCompanion.parts.fx;
    const n = kind === 'heart' || kind === 'spark' || kind === 'star' || kind === 'flake' ? 5 : kind === 'zzz' || kind === 'note' || kind === 'drop' ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const p = el('span', 'astra-c__p astra-c__p--' + kind, FX_TEXT[kind] || '');
      p.style.setProperty('--dx', rnd(-38, 38).toFixed(0) + 'px');
      p.style.setProperty('--delay', (i * rnd(90, 180)).toFixed(0) + 'ms');
      fx.append(p);
      AstraCompanion.later(() => p.remove(), 2600);
    }
  }

  // ---------- talking ----------
  // Можно ли сейчас говорить: игрок не занят окном, не AFK-заставка, лаунчер не свёрнут.
  // открыто окно или диалог поверх замка
  static windowOpen() {
    return Boolean(document.querySelector('dialog[open], .window__overlay, .astra-room') || document.querySelector('#castle-body > [id^="w"]'));
  }
  // Бой начался: замолчать, убрать облачко и жесты, погасить стрелку-указатель и микрофон.
  // Цикл tick и моргание сами проверяют inBattle, так что ресурсы ПК на Астру не тратятся.
  static battleSuspend() {
    AstraCompanion.inBattle = true;
    AstraEars.battle = true;
    try { AstraCompanion.hideBubble(true); } catch {}
    try { AstraCompanion.dropGesture(); } catch {}
    if (AstraCompanion.pointer) {
      cancelAnimationFrame(AstraCompanion.pointer.raf);
      AstraCompanion.pointer.arrow?.remove?.();
      AstraCompanion.pointer = null;
    }
    AstraEars.apply(); // выключит распознавание (mayListen теперь ложь)
  }

  // Бой закончился: вернуться к обычной жизни.
  static battleResume() {
    AstraCompanion.inBattle = false;
    AstraEars.battle = false;
    AstraCompanion.lastInput = Date.now(); // не засыпать сразу после боя
    AstraEars.apply();
  }

  static quiet() {
    if (AstraCompanion.inBattle) return true;
    if (document.hidden || CastleCinematic.active) return true;
    if (document.querySelector('dialog[open], .window__overlay')) return true;
    if (document.querySelector('#castle-body > [id^="w"]')) return true;
    return false;
  }

  // Фраза из группы, не повторяя последние; {n}/{d} — подстановки.
  static phrase(group, vars = {}) {
    const list = AstraCompanion.t(group) || [];
    // не звучавшая из последних 80; все звучали — та, что звучала давнее всех
    const s = (list.length ? AstraCompanion.freshest(list) : '') || '';
    AstraCompanion.remember(s);
    return s.replace('{n}', vars.n ?? '').replace('{d}', vars.d ?? '').replace('{h}', vars.h ?? '').replace('{kda}', vars.kda ?? '');
  }

  // Говорит ли она сейчас: печатает реплику или ещё звучит голос.
  static speaking() {
    const v = AstraVoice.audio;
    return Boolean(AstraCompanion.typing || (v && !v.ended && !v.paused));
  }

  // Сказать: «думает…», потом печатает по буквам; кнопки — после текста.
  // force — ответ на действие игрока (клик, кнопка); сама она молчит, пока игрок занят окном.
  // Не перебивает себя (владелец 10.11: «не обрывала свои слова»): пока она печатает или звучит
  // голос, новая реплика ждёт в очереди и говорится через паузу после конца текущей.
  // interrupt — оборвать себя (только сильная реакция: её трясут).
  // important — сама, но по делу (приветствие, бой, разговор, который она начала): без общего интервала болтовни.
  // Болтовня сама по себе (не ответ, не важное, без кнопок) — не чаще раза в chatterGapMs и без повтора той же
  // фразы REPEAT_MS (владелец 01.12: «постоянно говорит, причём одно и то же»): прогулки, задания, новости и
  // подсказки говорили каждый по своему таймеру. Кнопки («Отменить» её трату) не глушатся никогда.
  static say(text, emotion = 'neutral', actions = [], stay = 0, force = false, interrupt = false, important = false) {
    if (AstraCompanion.inBattle) return; // во время боя не говорит ни по своей воле, ни на действие
    if (!AstraCompanion.root || !text) return;
    if (!force && (AstraCompanion.quiet() || AstraCompanion.asleep)) return;
    // «Молчит, пока не позовёшь»: сама не болтает, но предложения с кнопками («Отменить») остаются
    if (!force && !actions.length && AstraCompanion.chatter() === 0) return;
    const idle = !force && !important && !actions.length;
    if (idle && AstraCompanion.saidRecently(text)) return;
    if (interrupt) { AstraVoice.stop(); AstraCompanion.typing = false; }
    if (AstraCompanion.speaking()) {
      const q = (AstraCompanion.queue ||= []);
      if (q.some((x) => x.text === text) || AstraCompanion.parts.text?.textContent === text) return;
      const item = { text, emotion, actions, stay, force, important };
      // ответ игроку — вперёд очереди; своя болтовня — в конец, и не больше трёх в ожидании
      if (force || actions.length) q.unshift(item);
      else if (q.length < 3) q.push(item);
      return;
    }
    // очередь дошла — интервал болтовни проверяется сейчас, когда фраза действительно прозвучит
    if (idle && !AstraCompanion.chatterReady()) return;
    AstraCompanion.markSaid(text, !force);
    const { bubble, text: box, acts } = AstraCompanion.parts;
    let answered = false;
    const id = (AstraCompanion.sayId = (AstraCompanion.sayId || 0) + 1); // старая печать не пишет в новую реплику
    const mine = () => AstraCompanion.sayId === id;
    AstraCompanion.busy = true;
    AstraCompanion.typing = true;
    acts.replaceChildren();
    box.textContent = '…';
    bubble.hidden = false;
    AstraCompanion.fitBubble();
    AstraCompanion.root.classList.add('is-talking');
    AstraCompanion.setEmotion('thinking');
    AstraCompanion.later(() => {
      if (!mine()) return;
      AstraCompanion.talking = true;
      AstraCompanion.setEmotion(emotion);
      AstraCompanion.mouth(true);
      const voice = AstraVoice.play(text, emotion);
      // голос кончился (или его нет) — рот закрыт, через паузу следующая реплика из очереди
      const voiced = (fn) => {
        if (voice && !voice.ended && !voice.paused) voice.addEventListener('ended', fn, { once: true });
        else fn();
      };
      const done = () => {
        if (!mine()) return;
        AstraCompanion.typing = false;
        voiced(() => { if (AstraCompanion.parts.text?.textContent === text) AstraCompanion.mouth(false); });
        AstraCompanion.root?.classList.remove('is-talking');
        for (const a of actions) {
          const b = el('button', 'astra-c__act' + (a.primary ? ' is-primary' : ''), a.label);
          b.type = 'button';
          b.addEventListener('click', () => { answered = true; AstraCompanion.hideBubble(true); a.run?.(); });
          acts.append(b);
          a.onShown?.(b);
        }
        AstraCompanion.busy = false;
        // предложение с кнопками — можно ответить голосом («давай», «не сейчас»)
        if (actions.length) voiced(() => { if (mine()) AstraTalk.follow(); });
        // облачко висит «stay» мс после того, как она договорила, а не после печати
        voiced(() => {
          const ms = stay || (actions.length ? 20000 : Math.max(rnd(4500, 7000), voice ? 0 : text.length * 60)); // без голоса — успеть прочитать
          AstraCompanion.later(() => {
            if (!mine() || box.textContent !== text || AstraCompanion.parts.bubble.hidden) return;
            AstraCompanion.hideBubble();
            // предложение с кнопками так и провисело без ответа — пропущено
            if (actions.length && !answered && !force) AstraCompanion.ignored();
          }, ms);
          if (mine()) AstraCompanion.later(() => AstraCompanion.nextInQueue(), 900);
        });
      };
      if (reduced()) { box.textContent = text; done(); return; }
      box.textContent = '';
      let i = 0;
      const step = () => {
        if (!AstraCompanion.root || !mine()) return;
        box.textContent = text.slice(0, ++i);
        if (i < text.length) AstraCompanion.later(step, /[.,!?…]/.test(text[i - 1]) ? 120 : rnd(18, 38));
        else done();
      };
      step();
    }, rnd(500, 1300));
  }
  // Сторож речи (11.11: голос встал на паузу снаружи — она «говорила» вечно, реплики копились,
  // облачко и голос пропали). Самая длинная реплика с печатью и голосом — ~25 с; дольше — зависла.
  static STUCK_MS = 45000;
  static watchdog(now) {
    const C = AstraCompanion;
    const stuck = C.speaking() || C.busy;
    if (!stuck) {
      C.stuckSince = 0;
      // очередь есть, а она молчит и облачко закрыто — ничто её не продолжит (таймер потерялся)
      if (C.queue?.length && C.parts.bubble?.hidden && now - (C.idleQueueAt ||= now) > 5000) { C.idleQueueAt = 0; C.nextInQueue(); }
      else if (!C.queue?.length) C.idleQueueAt = 0;
      return;
    }
    C.idleQueueAt = 0;
    if (!C.stuckSince) { C.stuckSince = now; return; }
    if (now - C.stuckSince < C.STUCK_MS) return;
    const a = AstraVoice.audio?.current;
    console.warn('Astra: зависла речь, сброс', { typing: C.typing, busy: C.busy, queue: C.queue?.length || 0, audio: a ? { src: a.src, paused: a.paused, t: a.currentTime } : null });
    C.stuckSince = 0;
    AstraVoice.stop();
    C.typing = false;
    C.busy = false;
    C.talking = false;
    C.sayId = (C.sayId || 0) + 1; // старая печать и таймеры не трогают облачко
    C.hideBubble();
    C.later(() => C.nextInQueue(), 900);
  }
  static nextInQueue() {
    const q = AstraCompanion.queue || [];
    if (!q.length || AstraCompanion.speaking()) return;
    // реплика с кнопками ещё ждёт ответа — болтовня подождёт, пока облачко не закроется
    if (AstraCompanion.parts.acts?.children.length && !AstraCompanion.parts.bubble.hidden) { AstraCompanion.later(() => AstraCompanion.nextInQueue(), 1500); return; }
    const r = q.shift();
    AstraCompanion.say(r.text, r.emotion, r.actions, r.stay, r.force, false, r.important);
  }

  // ---------- полёт по экрану (переносит таланты «руками») ----------
  // Точка ладоней на текущем кадре: в позе love/shy руки сложены у груди — ~60% высоты фигуры.
  static hands() {
    const r = AstraCompanion.parts.body.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height * 0.6 };
  }
  // Подлететь так, чтобы ладони оказались в (x, y). Сдвиг — transform поверх обычного места.
  static flyTo(x, y, ms = 650) {
    const root = AstraCompanion.root;
    if (!root) return Promise.resolve();
    if (root.classList.contains('is-full')) AstraWalk.reset(); // гуляла — сначала снова портрет
    const h = AstraCompanion.hands();
    const f = (AstraCompanion.fly ||= { x: 0, y: 0 });
    const r = AstraCompanion.parts.body.getBoundingClientRect();
    // не улетать за край окна
    f.x = Math.max(-r.left + f.x, Math.min(innerWidth - r.right + f.x, f.x + x - h.x));
    f.y = Math.max(-r.top + f.y, Math.min(innerHeight - r.bottom + f.y, f.y + y - h.y));
    root.classList.add('is-flying');
    root.style.transition = `transform ${ms}ms cubic-bezier(.45,.05,.3,1)`;
    root.style.transform = `translate(${Math.round(f.x)}px, ${Math.round(f.y)}px)`;
    return new Promise((done) => setTimeout(done, ms));
  }
  static flyHome(ms = 700) {
    const root = AstraCompanion.root;
    AstraCompanion.fly = { x: 0, y: 0 };
    if (!root) return Promise.resolve();
    root.style.transition = `transform ${ms}ms cubic-bezier(.45,.05,.3,1)`;
    root.style.transform = '';
    return new Promise((done) => setTimeout(() => { root.classList.remove('is-flying'); root.style.transition = ''; done(); }, ms));
  }

  // stop — оборвать и голос (крестик, кнопка в облачке, «Без голоса»): игрок сам этого хочет.
  // Иначе облачко прячется, а фразу она договаривает.
  static hideBubble(stop = false) {
    const p = AstraCompanion.parts;
    if (!p.bubble) return;
    p.bubble.hidden = true;
    p.acts.replaceChildren();
    if (stop) { AstraVoice.stop(); AstraCompanion.typing = false; AstraCompanion.busy = false; AstraCompanion.queue = []; AstraCompanion.sayId = (AstraCompanion.sayId || 0) + 1; }
    AstraCompanion.root?.classList.remove('is-talking');
    AstraCompanion.mouth(false);
    AstraCompanion.pointerOff();
    if (AstraCompanion.pose?.startsWith('point-')) AstraCompanion.endGesture();
    // реплика ушла — через пару секунд лицо снова спокойное (а не «думает» до следующей)
    clearTimeout(AstraCompanion.calmTimer);
    AstraCompanion.calmTimer = setTimeout(() => {
      if (!AstraCompanion.root || AstraCompanion.busy || AstraCompanion.asleep || !AstraCompanion.parts.bubble.hidden) return;
      if (AstraCompanion.emotion !== 'neutral' && AstraCompanion.emotion !== 'love') AstraCompanion.setEmotion(AstraCompanion.mood());
    }, 2500);
  }

  // Место по умолчанию (пока её не перетащили): правый нижний угол, но не поверх чата замка —
  // иначе она закрывает поле ввода, вкладки и кнопку «Отправить» и клики по ним не проходят.
  static viewport() {
    return { left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight };
  }

  static place() {
    const root = AstraCompanion.root;
    if (!root || AstraCompanion.data?.pos) return;
    root.style.bottom = '';
    root.style.right = '';
    const chat = document.querySelector('#castle-body .chat');
    const c = chat?.getBoundingClientRect();
    if (!c || !c.width || !c.height) return;
    const b = AstraCompanion.parts.body.getBoundingClientRect();
    if (c.right <= b.left || c.left >= b.right || c.bottom <= b.top || c.top >= b.bottom) return;
    const h = AstraCompanion.viewport();
    // Над чатом — только если там помещается она целиком и пузырь реплики (~12% высоты).
    // Раскрытый чат занимает почти всю правую половину: сверху она уехала бы за край окна
    // (проверено в NW.js 0.118 на 1920×1200), поэтому тогда встаёт слева от чата.
    if (c.top - h.top >= b.height + h.height * 0.12) {
      root.style.bottom = (((h.bottom - c.top) / h.height) * 100 + 0.8).toFixed(2) + '%';
    } else {
      root.style.right = (((h.right - c.left) / h.width) * 100 + 0.8).toFixed(2) + '%';
    }
  }

  // Пузырь реплики не заходит под колонку быстрых вкладок справа (уведомления, зал славы, мини-игры):
  // они выше по слою и закрыли бы текст и крестик.
  static fitBubble() {
    const bubble = AstraCompanion.parts.bubble;
    if (!bubble || bubble.hidden) return;
    bubble.style.marginRight = '';
    const r = bubble.getBoundingClientRect();
    let edge = r.right;
    for (const e of document.querySelectorAll('[class*="quick-tab"], [class*="-quick "], [class$="-quick"]')) {
      if (AstraCompanion.root.contains(e)) continue;
      const q = e.getBoundingClientRect();
      if (q.width && q.height && q.left < edge && q.right > r.left && q.bottom > r.top && q.top < r.bottom) edge = Math.min(edge, q.left);
    }
    if (edge < r.right) bubble.style.marginRight = Math.ceil(r.right - edge + 6) + 'px';
  }

  // ---------- погладить и похвалить (владелец 10.11: «чтобы её можно было погладить, похвалить») ----------
  // Гладить мышкой: медленно водить влево-вправо над головой, не нажимая кнопку (с нажатой — это тряска).
  static petTrack(e) {
    // в полёте она сама проезжает под курсором — браузер шлёт движения мыши, это не поглаживание
    if (e.buttons || !AstraCompanion.root || AstraCompanion.root.classList.contains('is-flying')) return;
    const r = AstraCompanion.parts.body.getBoundingClientRect();
    if (e.clientY > r.top + r.height * 0.4) return; // только голова
    const now = performance.now();
    const p = (AstraCompanion.petting ||= { x: e.clientX, dir: 0, flips: [] });
    const dx = e.clientX - p.x;
    if (Math.abs(dx) < 6) return;
    const dir = Math.sign(dx);
    if (p.dir && dir !== p.dir) p.flips.push(now);
    p.dir = dir;
    p.x = e.clientX;
    p.flips = p.flips.filter((t) => now - t < 2500);
    if (p.flips.length >= 4) { p.flips = []; AstraCompanion.pet(); }
  }
  static pet() {
    const now = Date.now();
    if (now - (AstraCompanion.pettedAt || 0) < 6000) return;
    AstraCompanion.pettedAt = now;
    AstraCompanion.pets = [...(AstraCompanion.pets || []).filter((t) => now - t < 60000), now];
    if (AstraCompanion.asleep) AstraCompanion.onInput();
    AstraCompanion.burst('heart');
    AstraCompanion.affinityCapped(2);
    const much = AstraCompanion.pets.length >= 4;
    if (AstraCompanion.root?.classList.contains('is-full')) AstraWalk.pose('love');
    else AstraCompanion.setEmotion('love', 3000);
    AstraCompanion.say(AstraCompanion.phrase(much ? 'pet_much' : 'pet'), much ? 'shy' : 'love', [], 0, true);
  }
  static praise() {
    const now = Date.now();
    if (now - (AstraCompanion.praisedAt || 0) < 4000) return;
    AstraCompanion.praisedAt = now;
    AstraCompanion.burst('spark');
    AstraCompanion.affinityCapped(3);
    if (AstraCompanion.root?.classList.contains('is-full')) AstraWalk.pose('cheer');
    else AstraCompanion.gesture('cheer', 2200);
    AstraCompanion.say(AstraCompanion.phrase('praise'), Math.random() < 0.5 ? 'shy' : 'proud', [], 0, true);
  }
  // симпатия от ласки и похвалы — не больше 10 в час
  static affinityCapped(n) {
    const d = AstraCompanion.data;
    const hour = Math.floor(Date.now() / 3600000);
    if (d.kindHour !== hour) { d.kindHour = hour; d.kindGain = 0; }
    const add = Math.max(0, Math.min(n, 10 - (d.kindGain || 0)));
    d.kindGain = (d.kindGain || 0) + add;
    if (add) AstraCompanion.affinity(add);
    else AstraCompanion.save();
  }

  // ---------- reactions ----------
  static greet() {
    const d = AstraCompanion.data;
    const today = new Date().toISOString().slice(0, 10);
    const days = d.lastSeen ? Math.floor((Date.now() - d.lastSeen) / 86400000) : 0;
    if (d.lastDay !== today) {
      // ежедневный заход — симпатия растёт; долгое отсутствие — немного падает
      AstraCompanion.affinity(days > 7 ? -Math.min(10, Math.floor(days / 7) * 2) : 3);
    }
    let text, emo;
    const hour = new Date().getHours();
    const first = !!d.first;
    const awayMin = d.lastSeen ? Math.round((Date.now() - d.lastSeen) / 60000) : 0;
    if (d.first) { text = AstraCompanion.phrase('hello_first'); emo = 'happy'; d.first = false; }
    else if (days >= 3) { text = AstraCompanion.phrase('hello_back', { d: days }); emo = 'sad'; AstraCompanion.later(() => AstraCompanion.setEmotion('happy', 4000), 5000); }
    else if (d.lastDay === today) { text = ''; emo = 'happy'; }
    else if (hour < 6) { text = AstraCompanion.phrase('night'); emo = 'sleepy'; }
    else if ((d.affinity || 0) >= 70) { text = AstraCompanion.phrase('hello_love'); emo = 'love'; }
    else { text = AstraCompanion.phrase('hello_day'); emo = 'happy'; }
    d.lastSeen = Date.now();
    d.lastDay = today;
    AstraCompanion.save();
    // радостное приветствие — сначала машет рукой
    const wave = emo === 'happy' || emo === 'love';
    if (wave) AstraCompanion.gesture('wave', text ? 2800 : 2200);
    // знакомство и ночь — заготовкой; остальное — живой фразой персонажа (заготовка — запасная, astraTalk.js)
    const event = first || hour < 6 ? '' : days >= 1 ? 'return' : hour < 12 ? 'morning' : hour >= 18 ? 'evening' : 'return';
    if (text && event) AstraTalk.initiate(event, { away: awayMin }, () => AstraCompanion.say(text, emo, [], 0, false, false, true));
    else if (text) AstraCompanion.say(text, emo, [], 0, false, false, true);
    else AstraCompanion.setEmotion(emo, 2500);
  }

  // Пропущено предложение (молча или «Позже»). Несколько подряд — шутливо дуется (не чаще раза в 30 мин).
  static ignored() {
    const d = AstraCompanion.data;
    AstraCompanion.skipped = (AstraCompanion.skipped || 0) + 1;
    if (AstraCompanion.skipped < POUT_AFTER || Date.now() - (d.lastPout || 0) < POUT_EVERY_MS) return;
    AstraCompanion.skipped = 0;
    d.lastPout = Date.now();
    AstraCompanion.save();
    AstraCompanion.pending ||= { text: AstraCompanion.phrase('pout'), emotion: 'shy', gesture: 'pout', ms: 3500 };
  }

  static onInput() {
    AstraCompanion.lastInput = Date.now();
    AstraCompanion.bored = false;
    if (AstraCompanion.pose === 'bored') AstraCompanion.endGesture();
    if (AstraCompanion.asleep) {
      AstraCompanion.dropGesture();
      AstraCompanion.asleep = false;
      if (AstraHouse.inside && AstraHouse.why === 'sleep') AstraHouse.wake().catch(() => {});
      else AstraWalk.wakeUp().catch(() => {});
      AstraCompanion.setEmotion('surprised', 1400);
      if (!AstraCompanion.quiet() && Math.random() < 0.6) AstraCompanion.later(() => AstraCompanion.say(AstraCompanion.phrase('wake'), 'happy'), 900);
    }
  }

  // гуляла / занята сценкой — бросить и повернуться к игроку (astraWalk.js attend)
  static attend() {
    return AstraWalk.attend(() => AstraTalk.busy || AstraEars.state === 'listening');
  }
  static onClick() {
    if (AstraCompanion.asleep) AstraCompanion.onInput();
    AstraCompanion.attend();
    // в мини-игре «Фарм талантов» клик по ней — подсказать ход или сыграть (astraMatch3.js)
    if (AstraMatch3.active() && !AstraCompanion.speaking()) {
      const t = AstraCompanion.t.bind(AstraCompanion);
      if (AstraMatch3.playing()) { AstraMatch3.stop(); return; }
      AstraCompanion.say(t('m3_ask'), 'happy', [
        { label: t('m_m3hint'), primary: true, run: () => AstraMatch3.hint() },
        { label: t('m_m3play'), run: () => AstraMatch3.play() },
      ], 15000, true);
      return;
    }
    // в окне героя клик по ней — «собрать тебе билд?» (astraBuildTips.js)
    if (AstraBuildTips.active() && !AstraCompanion.speaking() && AstraBuildTips.ask(AstraCompanion)) return;
    const now = Date.now();
    AstraCompanion.lastInput = now;
    AstraCompanion.clicks = [...AstraCompanion.clicks.filter((t) => now - t < 10000), now];
    AstraCompanion.skipped = 0;
    AstraCompanion.dropGesture();
    if (AstraCompanion.clicks.length >= 4) {
      AstraCompanion.clicks = [];
      AstraCompanion.say(AstraCompanion.phrase('shy'), 'shy', [], 0, true);
      return;
    }
    // симпатия от общения — не больше 5 в час
    const hour = Math.floor(now / 3600000);
    const d = AstraCompanion.data;
    if (d.clickHour !== hour) { d.clickHour = hour; d.clickGain = 0; }
    if ((d.clickGain || 0) < 5) { d.clickGain = (d.clickGain || 0) + 1; AstraCompanion.affinity(1); }
    // готовые ресурсы — первым делом о них
    if (AstraCompanion.offerCollect(true)) return;
    const love = (d.affinity || 0) >= 70 && Math.random() < 0.5;
    AstraCompanion.say(AstraCompanion.phrase(love ? 'click_love' : 'click'), love ? 'love' : (Math.random() < 0.15 ? 'wink' : 'happy'), [], 0, true);
  }

  // ---------- the loop ----------
  static tick() {
    // замок вынут из страницы (экран «Статистика» держит его в запасе) — пауза, не удаление
    if (!AstraCompanion.root) { clearInterval(AstraCompanion.loop); return; }
    if (AstraCompanion.inBattle) return; // бой — никакой работы в цикле
    AstraCompanion.watchdog(Date.now());
    // замка нет на экране (другой вид: статистика, полноэкранный билд…) — спрятана, но не выгружена
    const castle = document.getElementById('castle-body');
    const away = Date.now() < (Number(AstraCompanion.data?.hiddenUntil) || 0); // «Спрятать на час»
    const hidden = !castle || away;
    if (AstraCompanion.root.hidden !== hidden) { AstraCompanion.root.hidden = hidden; AstraEars.apply(); }
    // гуляла по замку, а открылось окно или замка нет — сразу в свой угол портретом
    // (кинематографический режим не мешает — гулять в нём даже красивее)
    if (AstraCompanion.root.classList.contains('is-full') && (!castle || away || AstraCompanion.windowOpen() || !AstraWalk.on())) { AstraHouse.reset(); AstraWalk.reset(); }
    if (castle && !away) AstraHouse.tick(Date.now()); // дым из трубы домика
    if (!castle || away) return;
    try { AstraWorld.tick(Date.now()); } catch (e) { console.error('astra world', e); } // дождь — в домик или зонтик
    // окно героя открыто — она поверх него и говорит о билде (modules/astra/astraBuildTips.js)
    try { AstraBuildTips.tick(AstraCompanion); } catch (e) { console.error('astra build tips', e); }
    // «Поверх окон» выключено — под окнами её не видно; окно героя с подсказками по билду — исключение
    AstraCompanion.root.classList.toggle('is-covered', !AstraCompanion.opt('astraOnTop') && !AstraBuildTips.active() && AstraCompanion.quiet() && !document.hidden && !CastleCinematic.active);
    if (AstraBuildTips.active()) return;
    const now = Date.now();
    // открыто окно (ярмарка, задания, зал славы…) — говорит о нём (modules/astra/astraScene.js)
    try { if (AstraScene.tick(now)) return; } catch (e) { console.error('astra scene', e); }
    // на прогулке и в полёте место в углу не трогаем — иначе её дёрнет посреди пути
    if (!AstraCompanion.root.classList.contains('is-flying') && now - (AstraCompanion.placedAt || 0) > 2000) { AstraCompanion.placedAt = now; AstraCompanion.place(); AstraCompanion.fitBubble(); }
    if (!AstraCompanion.asleep && AstraCompanion.opt('astraSleep') && now - AstraCompanion.lastInput > IDLE_SLEEP_MS) {
      AstraCompanion.dropGesture();
      AstraCompanion.asleep = true;
      AstraCompanion.hideBubble();
      AstraCompanion.setEmotion('sleepy');
      // домик есть — спит дома; иначе ходит пешком — отходит в сторону и садится; иначе дремлет в углу
      if (AstraHouse.placed()) AstraHouse.sleep().catch(() => {});
      else AstraWalk.sitDown().catch(() => {});
      return;
    }
    if (AstraCompanion.asleep && !AstraCompanion.opt('astraSleep')) AstraCompanion.onInput(); // сон выключили — проснулась
    // страховка: в домике «спит», а сама уже не спит — выйти (иначе там и оставалась)
    if (!AstraCompanion.asleep && AstraHouse.inside && AstraHouse.why === 'sleep') AstraHouse.wake().catch(() => {});
    if (AstraCompanion.asleep) {
      // задремала → через пару минут спит крепко
      if (!AstraCompanion.pose && now - AstraCompanion.lastInput > IDLE_SLEEP_MS + DEEP_SLEEP_MS) { AstraCompanion.gesture('sleeping', 0); AstraWalk.fallAsleep(); }
      if (Math.random() < 0.08) AstraCompanion.burst('zzz');
      return;
    }
    // долго ничего не происходит — подпирает щёку и скучает (до первого движения или сна)
    if (!AstraCompanion.bored && !AstraCompanion.pose && now - AstraCompanion.lastInput > IDLE_BORED_MS && !AstraCompanion.busy && AstraCompanion.parts.bubble.hidden && !AstraCompanion.quiet()) {
      AstraCompanion.bored = true;
      AstraCompanion.gesture('bored', 0);
    }
    AstraCompanion.autoCollectTick(now);
    AstraCompanion.matchTick(now);
    // реакция на бой ждала, пока игрок освободится
    if (AstraCompanion.pending && !AstraCompanion.busy && AstraCompanion.parts.bubble.hidden && !AstraCompanion.quiet()) {
      const r = AstraCompanion.pending;
      AstraCompanion.pending = null;
      if (r.jump && !AstraCompanion.windowOpen()) AstraWalk.emote('jump', 2800).then((ok) => { if (!ok && r.gesture) AstraCompanion.gesture(r.gesture, r.ms || 2500); });
      else if (r.gesture) AstraCompanion.gesture(r.gesture, r.ms || 2500);
      // бой — живой фразой персонажа (заготовка — если сайт не ответил)
      if (r.live) AstraTalk.initiate(r.live.event, { battle: r.live.battle }, () => AstraCompanion.say(r.text, r.emotion, [], 0, false, false, true));
      else AstraCompanion.say(r.text, r.emotion, [], 0, false, false, true);
      AstraCompanion.nextTalk = now + AstraCompanion.talkGap(90, 180);
      return;
    }
    // своя воля: сама выбирает занятие (modules/astra/astraLife.js)
    if (AstraCompanion.root.classList.contains('is-full') || AstraCompanion.collecting) return; // гуляет или собирает — не отвлекается
    // полезное: задания, советы по игре с сайта, забота, поиск боя (modules/astra/astraHelper.js)
    // задания и новости — чистая болтовня: ждут общего интервала, чтобы не говорить поверх прогулок и подсказок
    if (AstraCompanion.chatterReady(now)) {
      try { if (AstraHelper.tick(now)) return; } catch (e) { console.error('astra helper', e); }
      try { if (AstraNews.tick(now)) return; } catch (e) { console.error('astra news', e); }
    }
    if (!AstraCompanion.busy && AstraCompanion.parts.bubble.hidden && AstraLife.think(now)) return;
    if (AstraGift.think(now)) return; // попросить подарок (редко, astraGift.js)
    AstraDiary.tick(now); // новый день — записать вчерашний в дневник
    if (now < AstraCompanion.nextTalk || AstraCompanion.busy || !AstraCompanion.parts.bubble.hidden || AstraCompanion.quiet()) return;
    // не чаще раза в 2–5 минут, и только сама — подсказки можно выключить
    AstraCompanion.nextTalk = now + AstraCompanion.talkGap(120, 300);
    if (AstraCompanion.offerCollect(false)) return;
    if (!AstraCompanion.hints()) return;
    const d = AstraCompanion.data;
    if ((d.affinity || 0) >= 60 && Math.random() < 0.25) { AstraCompanion.say(AstraCompanion.phrase('love'), 'love'); return; }
    // вопрос игроку или наблюдение — примерно каждый четвёртый раз; комплимент — когда уже дружим
    const roll = Math.random();
    if (roll < 0.22) { AstraCompanion.say(AstraCompanion.phrase('smalltalk'), Math.random() < 0.5 ? 'happy' : 'thinking'); return; }
    if (roll < 0.32 && (d.affinity || 0) >= 40) { AstraCompanion.say(AstraCompanion.phrase('compliment'), 'love'); return; }
    // шутка вместо подсказки — примерно каждый третий раз (настройка «Шутит»)
    if (AstraCompanion.opt('astraJokes') && Math.random() < 0.35) {
      AstraCompanion.gesture(Math.random() < 0.5 ? 'wave' : 'cheer', 2200);
      AstraCompanion.say(AstraCompanion.phrase('joke'), Math.random() < 0.5 ? 'wink' : 'happy');
      return;
    }
    const tips = AstraCompanion.t('tips');
    const fresh = tips.filter((tp) => !AstraCompanion.recent.includes(tp[0]));
    const [tip, building] = (fresh.length ? fresh : tips)[Math.floor(Math.random() * (fresh.length || tips.length))];
    AstraCompanion.remember(tip); // (раньше здесь память урезалась до 8 — отсюда повторы)
    // разговорная вставка перед подсказкой: «Кстати! …», «Ой, чуть не забыла! …» (озвучена отдельно)
    const lead = Math.random() < 0.5 ? AstraCompanion.lead() : '';
    AstraCompanion.say(lead ? lead + ' ' + tip : tip, 'thinking', [], 6000);
    if (building) AstraCompanion.later(() => AstraCompanion.pointAt(building), 1500);
  }

  // ---------- battles ----------
  // Новые бои игрока из статистики сайта (решение владельца 09.11: Astra видит результаты сама).
  // Раз в 90 с; при первом запуске только запоминает последний бой — на старые не реагирует.
  static matchTick(now) {
    if (!AstraCompanion.opt('astraBattles') || AstraCompanion.matchBusy || now - (AstraCompanion.matchAt || 0) < 90000 || document.hidden) return;
    AstraCompanion.matchAt = now;
    const id = Number(App.storage?.data?.id) || 0;
    if (!id || typeof fetch !== 'function') return;
    AstraCompanion.matchBusy = true;
    const headers = { Accept: 'application/json' };
    try { const t = Stats.currentToken?.(); if (t) headers.Authorization = 'Bearer ' + t; } catch {}
    fetch(`${Stats.origin}/stats/backend/api/profile/${id}/matches?range=week`, { headers, credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => AstraCompanion.onMatches(Array.isArray(d?.items) ? d.items : []))
      .catch(() => {})
      .finally(() => { AstraCompanion.matchBusy = false; });
  }

  static onMatches(items) {
    if (!AstraCompanion.root || !items.length) return;
    const d = AstraCompanion.data;
    const newest = Number(items[0].matchId) || 0;
    if (!d.lastMatch) { d.lastMatch = newest; AstraCompanion.save(); return; }
    const fresh = items.filter((m) => Number(m.matchId) > d.lastMatch);
    if (!fresh.length) return;
    d.lastMatch = newest;
    // симпатия за игру — не больше +3 в день
    const today = new Date().toISOString().slice(0, 10);
    if (d.matchDay !== today) { d.matchDay = today; d.matchGain = 0; }
    const gain = Math.min(fresh.length, 3 - (d.matchGain || 0));
    if (gain > 0) { d.matchGain = (d.matchGain || 0) + gain; AstraCompanion.affinity(gain); } else AstraCompanion.save();
    for (const x of fresh.slice(0, 5)) window.dispatchEvent(new CustomEvent('astra-diary-fact', { detail: { match: { won: !!x.won, hero: x.heroName || '', k: x.kills, d: x.deaths, a: x.assists } } }));
    const m = fresh[0];
    let streak = 0;
    for (const x of items) { if (!!x.won === !!m.won) streak++; else break; }
    const vars = { h: m.heroName || '', kda: `${m.kills}/${m.deaths}/${m.assists}`, n: streak, d: m.delta };
    let text, emotion;
    if (m.won) {
      if (streak >= 3) { text = AstraCompanion.phrase('win_streak', vars); emotion = 'proud'; }
      else if (Number(m.deaths) === 0 && Number(m.kills) + Number(m.assists) >= 5) { text = AstraCompanion.phrase('flawless', vars); emotion = 'surprised'; }
      else if (Number(m.delta) >= 20) { text = AstraCompanion.phrase('rating_up', vars); emotion = 'happy'; }
      else { text = AstraCompanion.phrase('win', vars); emotion = 'proud'; }
    } else if (streak >= 3) { text = AstraCompanion.phrase('loss_streak', vars); emotion = 'sad'; }
    else { text = AstraCompanion.phrase('loss', vars); emotion = 'sad'; }
    // победа — прыжок радости в полный рост (если ходит пешком), иначе серия побед — вскидывает руки
    AstraCompanion.pending = { text, emotion, gesture: m.won && streak >= 3 ? 'cheer' : '', ms: 2600, jump: !!m.won,
      live: { event: 'battle', battle: { won: !!m.won, hero: m.heroName || '', k: Number(m.kills) || 0, d: Number(m.deaths) || 0, a: Number(m.assists) || 0, streak } } };
  }

  // ---------- farm help ----------
  static ready() {
    const out = [];
    for (const name of Object.keys(CastleFarm.BUILDINGS || {})) {
      if (!CastleFarm.isBuilt?.(name)) continue;
      const v = CastleFarm.stored?.(name);
      // склад этого ресурса полон — собирать некуда (сервер ответит «Склад полон»): про это скажет AstraLife
      if (AstraLife.resourceCapped?.(CastleFarm.BUILDINGS[name])) continue;
      if (v?.collectable) out.push({ name, full: !!v.full, high: !!v.full || Number(v.percent) >= 80 });
    }
    return out;
  }

  // Предложить собрать (asked — игрок сам кликнул по Astra: говорим и тогда, когда нечего).
  static offerCollect(asked) {
    // уже собирает или гуляет — не предлагать то, что она и так делает (владелец 10.11)
    if (AstraCompanion.collecting || AstraWalk.walking() || AstraCompanion.root?.classList.contains('is-full')) return false;
    // «Автоматически» — не спрашивает «Собрать?»: соберёт сама по расписанию; позвали кликом — сразу
    if (AstraCompanion.collectMode() === 'auto') {
      if (!asked || !AstraCompanion.ready().length) return false;
      AstraCompanion.data.lastAuto = Date.now();
      AstraCompanion.save();
      AstraCompanion.collectAll(false, true);
      return true;
    }
    const ready = AstraCompanion.ready();
    if (!ready.length) {
      if (asked && CastleFarm.state && Math.random() < 0.3) { AstraCompanion.say(AstraCompanion.phrase('collect_none'), 'neutral', [], 0, true); return true; }
      return false;
    }
    const full = ready.find((r) => r.full);
    const t = AstraCompanion.t.bind(AstraCompanion);
    const actions = [
      { label: t('collect'), primary: true, run: () => { AstraCompanion.skipped = 0; AstraCompanion.collectAll(false); } },
      { label: t('later'), run: () => AstraCompanion.ignored() },
    ];
    if (full) {
      AstraCompanion.say(AstraCompanion.phrase('collect_full', { n: CastleFarm.buildingName?.(full.name) || '' }), 'worried', actions, 0, asked);
      AstraCompanion.later(() => AstraCompanion.pointAt(full.name), 1500);
    } else {
      AstraCompanion.say(AstraCompanion.phrase('collect_offer'), 'happy', actions, 0, asked);
    }
    return true;
  }

  // Сбор: по одному зданию подряд (App.api не пускает два одинаковых запроса сразу).
  static async collectAll(auto, present = true) {
    const ready = AstraCompanion.ready();
    if (!ready.length || AstraCompanion.collecting) return;
    AstraCompanion.collecting = true;
    let collected = 0;
    const all = async () => {
      for (const r of ready) {
        try { if (await CastleFarm.collect(r.name) > 0) collected++; } catch {}
      }
    };
    try {
      // в замке — идёт к самой полной ферме, колдует, собирает и радуется (astraWalk.js)
      const target = [...ready].sort((a, b) => (CastleFarm.stored(b.name)?.percent || 0) - (CastleFarm.stored(a.name)?.percent || 0))[0];
      const b = present && (Castle.placedBuildings || []).find((x) => Castle.buildings?.[x.id] === target.name);
      if (b && await AstraWalk.work(b, all)) {
        if (!collected) return;
        AstraCompanion.affinity(2);
        AstraCompanion.say(AstraCompanion.phrase(auto ? 'collect_auto_here' : 'collect_done'), 'proud', [], 0, true);
        return;
      }
      if (present) AstraCompanion.setEmotion('thinking');
      await all();
      if (!collected) return;
      AstraCompanion.affinity(2);
      if (!present) {
        // собрала без игрока — расскажет, когда он вернётся в замок
        AstraCompanion.pending ||= { text: AstraCompanion.phrase('collect_auto'), emotion: 'proud', gesture: 'cheer', ms: 2400 };
        return;
      }
      AstraCompanion.gesture('cheer', 2400);
      AstraCompanion.say(AstraCompanion.phrase(auto ? 'collect_auto_here' : 'collect_done'), 'proud', [], 0, !auto);
    } finally {
      AstraCompanion.collecting = false;
    }
  }

  // Сама собирает (решение владельца 09.11: по умолчанию включено).
  // «Почти полные» — когда здание заполнено на 80%+, не чаще раза в 10 минут, только пока игрок в замке.
  // «Автоматически» (владелец 10.11) — всё, что можно собрать, раз в astraCollectEvery минут, в том числе
  // в фоне (бой, окна, свёрнутый лаунчер): таймер свой, не tick замка. В замке и свободна — идёт к ферме
  // пешком и колдует; иначе собирает молча и расскажет, когда игрок вернётся.
  static autoCollectTick(now) {
    const mode = AstraCompanion.collectMode();
    if (!mode || AstraCompanion.collecting) return;
    if (now - (AstraCompanion.mountedAt || 0) < 20000) return; // сначала поздороваться
    const every = mode === 'auto' ? Math.max(5, Number(Settings.settings?.astraCollectEvery) || 15) * 60000 : 10 * 60000;
    if (now - (AstraCompanion.data.lastAuto || 0) < every) return;
    const ready = AstraCompanion.ready();
    if (!(mode === 'auto' ? ready.length : ready.some((r) => r.high))) return;
    const present = AstraCompanion.root && !AstraCompanion.root.hidden && !AstraCompanion.quiet() && !document.hidden;
    if (mode === 'full' && !present) return; // «почти полные» — как раньше, только при игроке
    // при игроке — не перебивать: пока говорит или чем-то занята, подождать
    if (present && (AstraCompanion.busy || AstraCompanion.speaking() || !AstraCompanion.parts.bubble.hidden || AstraWalk.walking())) return;
    AstraCompanion.data.lastAuto = now;
    AstraCompanion.save();
    AstraCompanion.collectAll(true, present);
  }
  // свой таймер для фона (tick замка не идёт, пока замка нет на экране)
  static collectTimerTick() {
    try { AstraCompanion.autoCollectTick(Date.now()); } catch (e) { console.error('astra collect', e); }
  }

  // Указать на здание в замке: стрелка над ним на несколько секунд.
  static pointAt(name) {
    AstraCompanion.pointerOff();
    // реплику уже закрыли («Позже», ×) — не показываем молча
    if (AstraCompanion.parts.bubble?.hidden) return;
    const b = (Castle.placedBuildings || []).find((x) => Castle.buildings?.[x.id] === name);
    if (!b || !AstraCompanion.root) return;
    const arrow = el('span', 'astra-c__pointer', '▼');
    arrow.setAttribute('aria-hidden', 'true');
    (document.getElementById('castle-body') || document.body).append(arrow);
    const until = Date.now() + 5000;
    const frame = () => {
      if (!arrow.isConnected || Date.now() > until) { AstraCompanion.pointerOff(); return; }
      const [x, y] = Castle.buildingTopScreenPoint(b);
      arrow.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y - 30)}px, 0)`;
      arrow.style.opacity = x < -500 ? '0' : '1';
      AstraCompanion.pointer.raf = requestAnimationFrame(frame);
    };
    AstraCompanion.pointer = { arrow, raf: requestAnimationFrame(frame) };
    AstraCompanion.pointGesture(b);
  }

  // Показать рукой в сторону здания: влево или вверх-влево; здание правее неё — тот же кадр зеркально.
  static pointGesture(b) {
    const body = AstraCompanion.parts.body;
    if (!body || !AstraCompanion.root || AstraCompanion.pose) return;
    let x, y;
    try { [x, y] = Castle.buildingTopScreenPoint(b); } catch { return; }
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < -500) return;
    const r = body.getBoundingClientRect();
    const h = AstraCompanion.viewport();
    const dx = x - (r.left - h.left + r.width / 2);
    const dy = y - (r.top - h.top + r.height * 0.3); // от лица
    const up = dy < -Math.abs(dx) * 0.6;
    AstraCompanion.gesture(up ? 'point-up' : 'point-left', 3500, dx > 0);
  }
  static pointerOff() {
    if (!AstraCompanion.pointer) return;
    cancelAnimationFrame(AstraCompanion.pointer.raf);
    AstraCompanion.pointer.arrow.remove();
    AstraCompanion.pointer = null;
  }

  // ---------- «потрясти» ----------
  // Перетаскивая, быстро трясут туда-сюда (5+ разворотов за 1,2 с): сначала кружится голова, ещё —
  // тошнит (зеленеет, шатается, симпатия −1). 6 с покоя — приходит в себя.
  static shakeTrack(x, y) {
    if (!AstraCompanion.opt('astraShake')) return;
    const now = performance.now();
    const s = (AstraCompanion.shake ||= { x, y, dx: 0, dy: 0, flips: [], level: 0, saidAt: 0, timer: 0 });
    const mx = x - s.x, my = y - s.y;
    if (Math.abs(mx) < 5 && Math.abs(my) < 5) return;
    for (const [d, k] of [[Math.sign(mx), 'dx'], [Math.sign(my), 'dy']]) {
      if (!d || Math.abs(k === 'dx' ? mx : my) < 5) continue;
      if (s[k] && d !== s[k]) s.flips.push(now);
      s[k] = d;
    }
    s.x = x; s.y = y;
    s.flips = s.flips.filter((t) => now - t < 1200);
    if (s.flips.length >= 5) { s.flips = []; AstraCompanion.shaken(); }
  }
  static shaken() {
    const s = AstraCompanion.shake;
    const root = AstraCompanion.root;
    if (!root) return;
    // тошнить начинает, только если трясут дальше — хотя бы 1,5 с после головокружения
    const next = s.level === 1 && Date.now() - s.levelAt < 1500 ? 1 : Math.min(2, s.level + 1);
    const up = next > s.level;
    if (up) s.levelAt = Date.now();
    s.level = next;
    root.classList.add('is-dizzy');
    root.classList.toggle('is-sick', s.level >= 2);
    AstraCompanion.dropGesture();
    AstraCompanion.setEmotion(s.level >= 2 ? 'worried' : 'surprised');
    AstraCompanion.burst(s.level >= 2 ? 'sick' : 'dizzy');
    // говорит, когда становится хуже, и не чаще раза в 2,5 с
    if (up || Date.now() - s.saidAt > 2500) {
      s.saidAt = Date.now();
      AstraCompanion.say(AstraCompanion.phrase(s.level >= 2 ? 'shake_sick' : 'shake_dizzy'), s.level >= 2 ? 'worried' : 'surprised', [], 4000, true, true);
      if (s.level >= 2 && up) AstraCompanion.affinity(-1);
    }
    clearTimeout(s.timer);
    s.timer = setTimeout(() => AstraCompanion.unshaken(), 6000);
  }
  static unshaken() {
    const s = AstraCompanion.shake;
    const root = AstraCompanion.root;
    if (!s || !root) return;
    const was = s.level;
    s.level = 0;
    root.classList.remove('is-dizzy', 'is-sick');
    if (was) AstraCompanion.say(AstraCompanion.phrase('shake_ok'), was >= 2 ? 'sad' : 'shy', [], 0, true);
  }

  // ---------- меню по правому клику ----------
  static menu(e) {
    e.preventDefault();
    AstraCompanion.menuOff();
    const t = AstraCompanion.t.bind(AstraCompanion);
    const m = el('div', 'astra-menu');
    m.setAttribute('role', 'menu');
    const voiceOn = Settings.settings?.astraVoice !== false;
    const items = [
      [voiceOn ? t('m_mute') : t('m_unmute'), () => { Settings.settings.astraVoice = !voiceOn; if (voiceOn) AstraVoice.stop(); Settings.WriteSettings(); }],
      [t('m_hide'), () => AstraCompanion.hideFor(3600 * 1000)],
    ];
    if (AstraCompanion.data?.pos) items.push([t('m_home'), () => AstraCompanion.resetPlace()]);
    if (AstraHouse.building()) items.unshift([t('m_room'), () => AstraHouseRoom.open(AstraCompanion)]);
    items.unshift([t('m_pet'), () => AstraCompanion.pet()], [t('m_praise'), () => AstraCompanion.praise()], [t('m_quests'), () => AstraHelper.questTip(true)]);
    if (AstraEars.state === 'idle') items.unshift([t('m_talk'), () => { AstraTalk.wake(); AstraEars.listen(8000); }]);
    if (AstraBuildTips.active()) items.unshift([t('m_build'), () => AstraBuildTips.ask(AstraCompanion, true)]);
    if (AstraMatch3.active()) {
      if (AstraMatch3.playing()) items.unshift([t('m_m3stop'), () => AstraMatch3.stop()]);
      else items.unshift([t('m_m3hint'), () => AstraMatch3.hint()], [t('m_m3play'), () => AstraMatch3.play()]);
    }
    items.push([t('m_settings'), () => import('../battleSettings.js').then((m) => m.setCastleSettingsCategory?.('astra')).then(() => import('../window.js')).then(({ Window }) => Window.show('main', 'settings')).catch(() => {})]);
    items.push([t('m_off'), () => { Settings.settings.astra = false; Settings.WriteSettings(); AstraCompanion.unmount(); }]);
    for (const [label, run] of items) {
      const b = el('button', 'astra-menu__item', label);
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.addEventListener('click', () => { AstraCompanion.menuOff(); run(); });
      m.append(b);
    }
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(e.clientX, innerWidth - r.width - 8) + 'px';
    m.style.top = Math.min(e.clientY, innerHeight - r.height - 8) + 'px';
    AstraCompanion.menuEl = m;
    const off = (ev) => { if (ev.type === 'keydown' && ev.key !== 'Escape') return; if (ev.type === 'pointerdown' && m.contains(ev.target)) return; AstraCompanion.menuOff(); };
    setTimeout(() => { document.addEventListener('pointerdown', off, true); document.addEventListener('keydown', off, true); }, 0);
    AstraCompanion.menuOffFns = () => { document.removeEventListener('pointerdown', off, true); document.removeEventListener('keydown', off, true); };
  }
  static menuOff() {
    AstraCompanion.menuOffFns?.();
    AstraCompanion.menuOffFns = null;
    AstraCompanion.menuEl?.remove();
    AstraCompanion.menuEl = null;
  }

  // Перетаскивание: место запоминается для этого аккаунта.
  static dragging(handle) {
    let start = null;
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (AstraCompanion.root.classList.contains('is-full')) AstraWalk.reset(); // схватили на прогулке — в угол
      const r = AstraCompanion.root.getBoundingClientRect();
      const host = AstraCompanion.viewport();
      start = { x: e.clientX, y: e.clientY, right: host.right - r.right, bottom: host.bottom - r.bottom, w: host.width, h: host.height };
      AstraCompanion.dragMoved = false;
      handle.setPointerCapture(e.pointerId);
    });
    // Конец перетаскивания: отпустили кнопку, браузер отменил жест или забрал захват указателя
    // (например, во время нажатия открылось окно). Без этого «прилипала» к курсору и
    // запоминала случайное место (найдено в NW.js 0.118, 10.11).
    const end = () => {
      if (start && AstraCompanion.dragMoved) AstraCompanion.save();
      start = null;
      setTimeout(() => { AstraCompanion.dragMoved = false; }, 0);
    };
    handle.addEventListener('pointermove', (e) => {
      if (!start) return;
      if (!(e.buttons & 1)) { end(); return; } // кнопку уже не держат — отпускание потерялось
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      AstraCompanion.shakeTrack(e.clientX, e.clientY);
      if (!AstraCompanion.dragMoved && Math.hypot(dx, dy) < 6) return;
      AstraCompanion.dragMoved = true;
      const r = Math.max(0, Math.min(85, ((start.right - dx) / start.w) * 100));
      const b = Math.max(0, Math.min(80, ((start.bottom - dy) / start.h) * 100));
      AstraCompanion.root.style.right = r + '%';
      AstraCompanion.root.style.bottom = b + '%';
      AstraCompanion.data.pos = { r, b };
    });
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('lostpointercapture', end);
  }
}
