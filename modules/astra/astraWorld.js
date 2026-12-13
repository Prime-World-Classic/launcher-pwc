// Астра и мир замка (владелец 11.11): замечает погоду и время суток и меняет их по просьбе.
//
// Дождь начался — бежит в домик (если он построен) и выходит, когда кончится; без домика — достаёт
// зонтик (значок над головой, пока нет арта). Снег и солнце — радуется.
// Голосом: «сделай день / вечер / ночь / утро», «включи дождь / снег», «сделай солнце», «верни как было» —
// время суток через Castle.dayTimeOverride, погода через CastleWeather.override (только у игрока на экране).
import { Lang } from '../lang.js';
import { Settings } from '../settings.js';
import { Castle } from '../castle.js';
import { CastleWeather } from '../castleWeather.js';
import { AstraHouse } from './astraHouse.js';
import { AstraWalk } from './astraWalk.js';
import { AstraOutfit } from './astraOutfit.js';

const PHRASES = {
  ru: {
    rain_hide: ['Ой, дождь! Бегу в домик!', 'Дождик начался — я под крышу!', 'Промокну же! Спрячусь дома.'],
    rain_out: ['Дождь кончился — выхожу!', 'Всё, сухо! Я снова здесь.', 'Солнышко! Можно гулять.'],
    umbrella: ['Дождь! Хорошо, что я взяла зонтик.', 'Раскрываю зонтик — мне не страшно!', 'Под зонтиком уютно. Слушаю, как капает.'],
    umbrella_off: ['Дождь прошёл — складываю зонтик.', 'Ура, закончился! Зонтик больше не нужен.'],
    snow_start: ['Снег пошёл! Красота какая!', 'Смотри, снежинки!'],
    w_day: ['Сделала день! Солнышко!', 'Пусть будет светло. Так лучше?', 'Да будет день!'],
    w_night: ['Включаю ночь… Смотри, как горят огоньки.', 'Ночь! Звёзды уже зажглись.', 'Стало темно и уютно.'],
    w_evening: ['Вечер… Закат сегодня красивый.', 'Сделала вечер. Самое тёплое время.'],
    w_morning: ['Доброе утро, замок! Солнце встаёт.', 'Сделала утро — всё просыпается.'],
    w_rain: ['Вызываю дождик!', 'Пусть польёт! Фермам полезно.'],
    w_snow: ['Пусть идёт снег!', 'Снег по заказу!'],
    w_sun: ['Разгоняю тучи — будет ясно!', 'Убрала дождь. Солнышко!'],
    w_auto: ['Вернула всё как было: время и погода — сами по себе.', 'Хорошо, пусть природа решает сама.'],
    w_weather_off: ['Погода выключена в настройках — включу её для тебя.'],
    w_nocastle: ['Это я умею только в замке.'],
    // сама замечает смену суток (не чаще раза в полчаса)
    t_evening: ['Смотри, закат! Небо всё розовое.', 'Вечереет… Люблю это время.', 'Солнце садится. Красиво сегодня.'],
    t_night: ['Стемнело. Огоньки в замке зажглись.', 'Уже ночь… Я немножко зеваю.', 'Звёзды вышли! Посмотри наверх.'],
    t_morning: ['Светает! Доброе утро, замок.', 'Утро! Птички проснулись, и я тоже.', 'Солнышко встаёт. Новый день!'],
  },
  en: {
    rain_hide: ['Oh, rain! Running home!'],
    rain_out: ['The rain stopped — coming out!'],
    umbrella: ['Rain! Good thing I took my umbrella.'],
    umbrella_off: ['The rain is over — folding my umbrella.'],
    snow_start: ['It is snowing! So pretty!'],
    w_day: ['Made it day! Sunshine!'],
    w_night: ['Turning on the night… look at the lights.'],
    w_evening: ['Evening… a pretty sunset today.'],
    w_morning: ['Good morning, castle!'],
    w_rain: ['Calling the rain!'],
    w_snow: ['Let it snow!'],
    w_sun: ['Chasing the clouds away!'],
    w_auto: ['Back to normal: time and weather on their own.'],
    w_weather_off: ['Weather is off in settings — turning it on for you.'],
    w_nocastle: ['I can only do that in the castle.'],
    t_evening: ['Look, a sunset!'],
    t_night: ['It got dark. The castle lights are on.'],
    t_morning: ['Dawn! Good morning, castle.'],
  },
};

export class AstraWorld {
  static A = null;
  static wx = ''; // погода, которую она уже заметила: '' | rain | snow
  static umbrella = null;
  static checkAt = 0;

  static t(key) {
    const lang = PHRASES[Lang.target] ? Lang.target : 'ru';
    return PHRASES[lang][key] ?? PHRASES.ru[key];
  }
  static phrase(group) {
    const A = AstraWorld.A;
    const list = AstraWorld.t(group) || [];
    const s = (A?.freshest ? A.freshest(list) : list[0]) || '';
    A?.remember?.(s);
    return s;
  }
  static attach(A) {
    AstraWorld.A = A;
    AstraWorld.wx = AstraWorld.now();
    AstraWorld.setUmbrella(false);
  }
  static now() {
    if (!CastleWeather.enabled || !(CastleWeather.fade > 0.5)) return '';
    return CastleWeather.mode === 'rain' || CastleWeather.mode === 'snow' ? CastleWeather.mode : '';
  }

  // Время суток замка (как Castle считает солнце): morning | day | evening | night; '' — цикл выключен
  static phase() {
    if (Settings.settings && Settings.settings.dayNight === false) return '';
    const cycle = Number(Castle.dayCycleSeconds) || 0;
    const day = Number(Castle.dayShare) > 0 && Number(Castle.dayShare) < 1 ? Number(Castle.dayShare) : 0;
    if (!cycle || !day) return '';
    const p = Castle.dayTimeOverride !== null && Castle.dayTimeOverride !== undefined ? Number(Castle.dayTimeOverride)
      : Castle.dayMode && Castle.dayMode !== 'cycle' ? Number(Castle.dayModeTime?.[Castle.dayMode] ?? 0.4)
        : ((Date.now() / 1000) % cycle) / cycle;
    if (p < day * 0.1) return 'morning';
    if (p < day * 0.85) return 'day';
    if (p < day) return 'evening';
    return 'night';
  }
  // Сама замечает закат, ночь и рассвет — если свободна, болтает и давно об этом не говорила.
  // Время, выставленное по просьбе игрока (dayTimeOverride), не комментирует — уже ответила.
  static noticeTime(now) {
    const A = AstraWorld.A;
    const ph = AstraWorld.phase();
    const was = AstraWorld.ph;
    AstraWorld.ph = ph;
    if (!was || !ph || ph === was || ph === 'day' || Castle.dayTimeOverride !== null) return false;
    if (now < (AstraWorld.timeTalkAt || 0) || A.quiet() || A.asleep || A.busy || A.speaking() || !A.parts.bubble.hidden) return false;
    if (A.chatter?.() === 0 || Math.random() > 0.6) return false;
    AstraWorld.timeTalkAt = now + 30 * 60 * 1000;
    const emo = { evening: 'love', night: 'sleepy', morning: 'happy' }[ph];
    A.say(AstraWorld.phrase('t_' + ph), emo);
    if (ph === 'night') A.burst?.('star');
    return true;
  }

  // ---------- зонтик ----------
  // Зонт: в углу — кадры с зонтом (лист W1: раскрывает → под зонтом → складывает и стряхивает);
  // на прогулке в полный рост — картинка зонта над головой (umbrella-open.webp).
  static setUmbrella(on) {
    const A = AstraWorld.A;
    if (!A?.root) return;
    clearTimeout(AstraWorld.umbTimer);
    if (on && !AstraWorld.umbrella) {
      // зонт ЗА ней: купол над головой, ручка спрятана за спиной (рамка — как у фигуры, тот же масштаб глубины)
      const u = document.createElement('span');
      u.className = 'astra-c__umbrella';
      u.setAttribute('aria-hidden', 'true');
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.src = 'content/img/astra/umbrella-open.webp';
      u.append(img);
      A.parts.body.prepend(u);
      AstraWorld.umbrella = u;
      if (AstraOutfit.setUmbrella('open')) AstraWorld.umbTimer = setTimeout(() => AstraOutfit.setUmbrella('on'), 700);
    } else if (!on && AstraWorld.umbrella) {
      AstraWorld.umbrella.remove();
      AstraWorld.umbrella = null;
      if (AstraOutfit.umbrella && AstraOutfit.setUmbrella('close')) {
        AstraWorld.umbTimer = setTimeout(() => { AstraOutfit.setUmbrella('shake'); AstraWorld.umbTimer = setTimeout(() => AstraOutfit.setUmbrella(''), 900); }, 650);
      } else AstraOutfit.setUmbrella('');
    }
  }
  // под зонтом иногда сама по себе: ловит каплю, крутит зонт, слушает дождь
  static umbrellaIdle(now) {
    const A = AstraWorld.A;
    if (AstraOutfit.umbrella !== 'on' || now < (AstraWorld.idleAt || 0) || A.speaking() || A.pose || A.root.classList.contains('is-full')) return;
    AstraWorld.idleAt = now + 18000 + Math.random() * 20000;
    const seqs = [[['u-catch', 1300], ['u-drop', 1400]], [['u-twirl', 1600]], [['u-listen', 2500]], [['u-wink', 1200]]];
    const seq = seqs[Math.floor(Math.random() * seqs.length)];
    let t = 0;
    for (const [f, ms] of seq) { setTimeout(() => { if (AstraOutfit.umbrella) AstraOutfit.setUmbrella(f); }, t); t += ms; }
    setTimeout(() => { if (AstraOutfit.umbrella) AstraOutfit.setUmbrella('on'); }, t);
  }

  // Каждый тик Астры: заметить смену погоды (раз в 2 с).
  static tick(now) {
    const A = AstraWorld.A;
    if (!A?.root) return false;
    if (AstraWorld.umbrella) AstraWorld.umbrellaIdle(now);
    if (now < AstraWorld.checkAt) return false;
    AstraWorld.checkAt = now + 2000;
    const wx = AstraWorld.now();
    if (wx === AstraWorld.wx) return AstraWorld.noticeTime(now);
    if (wx) window.dispatchEvent(new CustomEvent('astra-diary-fact', { detail: { weather: wx } }));
    const was = AstraWorld.wx;
    AstraWorld.wx = wx;
    const quiet = A.quiet() || A.asleep;
    if (wx === 'rain') {
      // в домик — если он есть и она свободна; иначе зонтик
      if (!quiet && AstraHouse.placed() && !AstraHouse.inside && AstraWalk.free()) {
        A.say(AstraWorld.phrase('rain_hide'), 'surprised', [], 0, true);
        A.later(() => AstraHouse.goInside('rain').then((ok) => { if (!ok) { AstraWorld.setUmbrella(true); } }).catch(() => AstraWorld.setUmbrella(true)), 1200);
      } else {
        AstraWorld.setUmbrella(true);
        if (!quiet) A.say(AstraWorld.phrase('umbrella'), 'happy');
      }
      return true;
    }
    if (was === 'rain') {
      if (AstraHouse.inside && AstraHouse.why === 'rain') AstraHouse.comeOut(AstraWorld.phrase('rain_out')).catch(() => {});
      else if (AstraWorld.umbrella) { AstraWorld.setUmbrella(false); if (!quiet) A.say(AstraWorld.phrase('umbrella_off'), 'happy'); }
      AstraWorld.setUmbrella(false);
    }
    if (wx === 'snow' && !quiet) A.say(AstraWorld.phrase('snow_start'), 'surprised');
    return true;
  }

  // ---------- по просьбе ----------
  static inCastle() {
    return Boolean(document.querySelector('#castle-body'));
  }
  // время суток: day | night | evening | morning | auto
  static setTime(kind) {
    const A = AstraWorld.A;
    if (!AstraWorld.inCastle()) { A.say(AstraWorld.phrase('w_nocastle'), 'shy', [], 0, true); return; }
    const day = Number(Castle.dayShare) > 0 && Number(Castle.dayShare) < 1 ? Number(Castle.dayShare) : 0.6;
    const at = { morning: day * 0.08, day: day * 0.4, evening: day * 0.93, night: day + (1 - day) / 2 }[kind];
    if (Settings.settings && Settings.settings.dayNight === false) { Settings.settings.dayNight = true; Settings.WriteSettings?.()?.catch?.(() => {}); }
    Castle.dayTimeOverride = kind === 'auto' ? null : at;
    A.setEmotion(kind === 'night' ? 'love' : 'happy');
    A.burst?.(kind === 'night' ? 'star' : 'spark');
    A.say(AstraWorld.phrase('w_' + kind), kind === 'night' ? 'love' : 'happy', [], 0, true);
  }
  // погода: rain | snow | sun | auto
  static setWeather(kind) {
    const A = AstraWorld.A;
    if (!AstraWorld.inCastle()) { A.say(AstraWorld.phrase('w_nocastle'), 'shy', [], 0, true); return; }
    let pre = '';
    if (kind !== 'sun' && kind !== 'auto' && Settings.settings && Settings.settings.weather === false) {
      Settings.settings.weather = true;
      Settings.WriteSettings?.()?.catch?.(() => {});
      pre = AstraWorld.phrase('w_weather_off');
    }
    try { CastleWeather.override = kind === 'auto' ? null : kind === 'sun' ? 'off' : kind; } catch {}
    A.burst?.(kind === 'snow' ? 'flake' : kind === 'rain' ? 'drop' : 'spark');
    if (pre) A.say(pre, 'thinking', [], 0, true);
    A.say(AstraWorld.phrase('w_' + kind), 'happy', [], 0, true);
  }
  static auto() {
    Castle.dayTimeOverride = null;
    try { CastleWeather.override = null; } catch {}
    AstraWorld.A.say(AstraWorld.phrase('w_auto'), 'happy', [], 0, true);
  }
}
