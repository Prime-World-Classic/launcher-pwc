// Дневник Астры (владелец 11.11): раз в день она сама пишет пару строк о дне — нейросеть сайта
// (POST /api/astra/launcher/v1/diary) по фактам дня, которые собирает лаунчер: бои игрока, её
// занятия, погода, подарки, улучшения зданий. Читать — в домике («Дневник Астры»), вслух — по кнопке
// (живой голос сайта, кэшируется на сервере).
//
// Факты приходят событием window 'astra-diary-fact' ({ text } | { act, asked } | { match } | { weather })
// и копятся по дням в localStorage (astra_diary_<аккаунт>, 8 дней). Прошедший день отправляется
// сам при первом тике нового дня — и она скажет, что написала про вчера.

import { AstraEars } from './astraEars.js';
import { Lang } from '../lang.js';
import { Stats } from '../stats.js';
import { AstraOutfit } from './astraOutfit.js';
import { AstraVoice } from './astraVoice.js';
import { CastleFarm } from '../castleFarm.js';

const PHRASES = {
  ru: {
    title: 'Дневник Астры',
    empty: 'Тут пока пусто. Поиграй со мной сегодня — вечером я обязательно что-нибудь напишу.',
    writing: 'Пишу…',
    read: '🔊 Прочитать вслух',
    today: 'Сегодня',
    yesterday: 'Вчера',
    offline: 'Не получилось открыть дневник — нет связи с сайтом.',
    close: 'Закрыть',
    settings: 'Настройки Астры',
    go: 'Перейти',
    wrote: ['Я написала в дневнике про вчерашний день. Загляни ко мне в домик!', 'В дневнике новая запись! Про вчера. Почитаешь?'],
  },
  en: {
    title: 'Astra’s diary',
    empty: 'Nothing here yet. Play with me today — I will write something tonight.',
    writing: 'Writing…',
    read: '🔊 Read aloud',
    today: 'Today',
    yesterday: 'Yesterday',
    offline: 'Could not open the diary — no connection to the site.',
    close: 'Close',
    settings: 'Astra settings',
    go: 'Open',
    wrote: ['I wrote about yesterday in my diary. Come visit my house!'],
  },
};

const ACTS = {
  ru: {
    stroll: 'гуляла по замку', dance: 'танцевала', magic: 'пробовала колдовать', butterfly: 'гонялась за бабочкой',
    exercise: 'делала зарядку', stars: 'смотрела на звёзды', nap: 'вздремнула на травке', far_wave: 'махала игроку издалека',
    weather_walk: 'гуляла под дождём или снегом', tour: 'устроила игроку экскурсию по замку',
  },
  en: {
    stroll: 'walked around the castle', dance: 'danced', magic: 'tried some magic', butterfly: 'chased a butterfly',
    exercise: 'did morning exercises', stars: 'watched the stars', nap: 'napped on the grass', far_wave: 'waved to the player from afar',
    weather_walk: 'walked in the rain or snow', tour: 'gave the player a castle tour',
  },
};
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hash = (list) => { let h = 0; for (const c of list.join('|')) h = (h * 31 + c.charCodeAt(0)) | 0; return String(h); };

export class AstraDiary {
  static A = null;
  static checkAt = 0;
  static el = null;
  static audio = null;

  static t(key) {
    const lang = PHRASES[Lang.target] ? Lang.target : 'ru';
    return PHRASES[lang][key] ?? PHRASES.ru[key];
  }
  static attach(A) {
    AstraDiary.A = A;
    A.on(window, 'astra-diary-fact', (e) => AstraDiary.fact(e.detail || {}));
  }

  // ---------- факты дня ----------
  static key() {
    return 'astra_diary_' + (AstraOutfit.key?.() || '0');
  }
  static load() {
    try { return JSON.parse(localStorage.getItem(AstraDiary.key()) || '{}') || {}; } catch { return {}; }
  }
  static store(s) {
    const days = Object.keys(s.days || {}).sort().slice(-8);
    s.days = Object.fromEntries(days.map((d) => [d, s.days[d]]));
    try { localStorage.setItem(AstraDiary.key(), JSON.stringify(s)); } catch {}
  }
  static text(d) {
    const ru = Lang.target !== 'en';
    const acts = ACTS[ru ? 'ru' : 'en'];
    if (d.text) return String(d.text);
    if (d.act && acts[d.act]) return acts[d.act] + (d.asked ? (ru ? ' (игрок попросил)' : ' (the player asked)') : '');
    if (d.weather) return ru ? (d.weather === 'snow' ? 'шёл снег' : 'шёл дождь') : d.weather === 'snow' ? 'it snowed' : 'it rained';
    if (d.match) {
      const m = d.match;
      const kda = [m.k, m.d, m.a].every((x) => Number.isFinite(Number(x))) ? `${m.k}/${m.d}/${m.a}` : '';
      if (ru) return `игрок ${m.won ? 'победил' : 'проиграл'} в бою${m.hero ? ' на герое ' + m.hero : ''}${kda ? ', у/с/п ' + kda : ''}`;
      return `the player ${m.won ? 'won' : 'lost'} a battle${m.hero ? ' as ' + m.hero : ''}${kda ? ', K/D/A ' + kda : ''}`;
    }
    return '';
  }
  // факт → в сегодняшний список; повтор — счётчик («гуляла по замку (3 раза)»)
  static fact(detail) {
    const t = AstraDiary.text(detail).trim().slice(0, 150);
    if (!t) return;
    const s = AstraDiary.load();
    s.days ||= {};
    const day = dayKey();
    const list = (s.days[day] ||= {});
    list[t] = (list[t] || 0) + 1;
    AstraDiary.store(s);
  }
  // факты сегодняшнего дня — для живого разговора (astraTalk.js шлёт их сайту как «что было сегодня»)
  static today() {
    try { return AstraDiary.factsOf(AstraDiary.load(), dayKey()); } catch { return []; }
  }
  static factsOf(s, day) {
    const ru = Lang.target !== 'en';
    const out = Object.entries(s.days?.[day] || {}).map(([t, n]) => (n > 1 ? `${t} (${n} ${ru ? 'раза' : 'times'})` : t));
    // её дела по журналу (улучшения, подарки) — из AstraLife, если есть
    const life = AstraDiary.A?.data?.life?.journal || [];
    const ups = {};
    for (const j of life) {
      if (dayKey(new Date(j.t)) !== day) continue;
      if (j.what === 'upgrade') ups[j.name] = Math.max(ups[j.name] || 0, Number(j.level) || 0);
    }
    // несколько улучшений одного здания за день — одним фактом, до последнего уровня; имя — как в игре
    for (const [name, level] of Object.entries(ups)) {
      let title = name;
      try { title = CastleFarm.buildingName(name) || name; } catch {}
      out.push(ru ? `сама улучшила здание «${title}» до уровня ${level}` : `upgraded the «${title}» building to level ${level}`);
    }
    if (day === dayKey()) out.push(ru ? `сегодня я в наряде «${AstraOutfit.name(AstraOutfit.id)}»` : `today I wear «${AstraOutfit.name(AstraOutfit.id)}»`);
    return out.slice(0, 40);
  }

  // ---------- сайт ----------
  static base() {
    return `${Stats.origin}/stats/backend/api/astra/launcher/v1/diary`;
  }
  static headers(json = false) {
    const h = { Accept: 'application/json' };
    if (json) h['Content-Type'] = 'application/json';
    try { const tk = Stats.currentToken?.(); if (tk) h.Authorization = 'Bearer ' + tk; } catch {}
    return h;
  }
  static unwrap(d, key) {
    return d?.[key] ?? d?.data?.[key] ?? null;
  }
  // отправить факты дня → запись (или null: мало фактов / не вышло)
  static requests = new Set();
  static revoke() {
    for (const request of AstraDiary.requests) request.abort();
    AstraDiary.requests.clear();
    AstraDiary.stopAudio();
    if (AstraDiary.isOpen()) AstraDiary.render(null);
  }
  static async request(suffix, field, body) {
    if (!AstraEars.online()) throw new Error('Astra offline');
    const request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 15000);
    AstraDiary.requests.add(request);
    try {
      const res = await fetch(AstraDiary.base() + suffix, {
        method: body ? 'POST' : 'GET', headers: AstraDiary.headers(!!body),
        credentials: 'omit', redirect: 'error', signal: request.signal,
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      if (!res.ok) throw new Error('diary ' + res.status);
      const result = await res.json();
      if (request.signal.aborted || !AstraEars.online()) throw new Error('Astra offline');
      return AstraDiary.unwrap(result, field);
    } finally {
      clearTimeout(timeout);
      AstraDiary.requests.delete(request);
    }
  }
  static async send(day, facts) {
    return AstraDiary.request('', 'entry', { day, facts, lang: Lang.target === 'en' ? 'en' : 'ru' });
  }
  static async list() {
    const entries = await AstraDiary.request('', 'entries');
    return Array.isArray(entries) ? entries : [];
  }
  static async readAloud(day) {
    const audio = await AstraDiary.request('/read', 'audio', { day });
    return /^data:audio\/(?:mpeg|ogg|wav);base64,/i.test(audio || '') ? audio : null;
  }

  static async sync(today = false) {
    if (!AstraEars.online()) return null;
    const s = AstraDiary.load();
    s.sent ||= {};
    const now = dayKey();
    let wrote = null;
    const days = Object.keys(s.days || {}).filter((d) => d < now || (today && d === now)).sort().slice(-3);
    for (const day of days) {
      const facts = AstraDiary.factsOf(s, day);
      const h = hash(facts);
      if (facts.length < 2 || s.sent[day] === h) continue;
      try {
        const entry = await AstraDiary.send(day, facts);
        s.sent[day] = h;
        if (entry && day < now) wrote = entry;
      } catch (e) { console.warn('astra diary', e); break; }
    }
    AstraDiary.store(s);
    return wrote;
  }
  // из тика Астры: раз в 10 минут — не наступил ли новый день (тогда написать про вчера)
  static tick(now) {
    if (!AstraEars.online()) return;
    if (now < AstraDiary.checkAt) return;
    AstraDiary.checkAt = now + 10 * 60 * 1000;
    AstraDiary.sync(false).then((entry) => {
      const A = AstraDiary.A;
      if (!entry || !A?.root || A.quiet()) return;
      const list = AstraDiary.t('wrote');
      A.later(() => A.say(list[Math.floor(Math.random() * list.length)], 'shy'), 4000);
    }).catch(() => {});
  }

  // ---------- окно ----------
  static isOpen() {
    return Boolean(AstraDiary.el?.isConnected);
  }
  static async open() {
    if (AstraDiary.isOpen()) return;
    const t = AstraDiary.t.bind(AstraDiary);
    const el = document.createElement('div');
    el.className = 'astra-diary';
    el.innerHTML = `
      <div class="astra-diary__book" role="dialog" aria-modal="true" aria-label="${t('title')}">
        <div class="astra-diary__title">📖 ${t('title')}</div>
        <button type="button" class="astra-diary__x" aria-label="${t('close')}">×</button>
        <div class="astra-diary__pages"><p class="astra-diary__note">${t('writing')}</p></div>
        <div class="astra-diary__foot"><span>${t('settings')}</span><button type="button" class="astra-diary__go">${t('go')}</button></div>
      </div>`;
    el.addEventListener('pointerdown', (e) => { if (e.target === el) AstraDiary.close(); });
    el.querySelector('.astra-diary__x').addEventListener('click', () => AstraDiary.close());
    el.querySelector('.astra-diary__go').addEventListener('click', () => AstraDiary.openSettings());
    AstraDiary.onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); AstraDiary.close(); } };
    document.addEventListener('keydown', AstraDiary.onKey, true);
    document.body.append(el);
    AstraDiary.el = el;
    el.querySelector('.astra-diary__x').focus();
    if (!AstraEars.online()) { AstraDiary.render(null); return; }
    let entries = null;
    try {
      await AstraDiary.sync(true);
      entries = await AstraDiary.list();
    } catch (e) { console.warn('astra diary', e); }
    if (!AstraDiary.isOpen()) return;
    AstraDiary.render(entries);
  }
  static render(entries) {
    const t = AstraDiary.t.bind(AstraDiary);
    const pages = AstraDiary.el.querySelector('.astra-diary__pages');
    pages.replaceChildren();
    if (!AstraEars.online()) {
      const note = document.createElement('p');
      note.className = 'astra-diary__note';
      note.textContent = Lang.text('astraDiaryLocal');
      pages.append(note);
      return;
    }
    if (entries === null) { pages.innerHTML = `<p class="astra-diary__note">${t('offline')}</p>`; return; }
    if (!entries.length) { pages.innerHTML = `<p class="astra-diary__note">${t('empty')}</p>`; return; }
    const today = dayKey();
    const y = new Date(); y.setDate(y.getDate() - 1);
    const fmt = (day) => {
      if (day === today) return t('today');
      if (day === dayKey(y)) return t('yesterday');
      const [yy, mm, dd] = day.split('-').map(Number);
      return new Date(yy, mm - 1, dd).toLocaleDateString(Lang.target === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long' });
    };
    for (const e of entries) {
      const page = document.createElement('article');
      page.className = 'astra-diary__entry';
      page.dataset.emotion = e.emotion || 'happy';
      const h = document.createElement('div');
      h.className = 'astra-diary__day';
      h.textContent = fmt(e.day);
      const p = document.createElement('p');
      p.className = 'astra-diary__text';
      p.textContent = e.text || '';
      const read = document.createElement('button');
      read.type = 'button';
      read.className = 'astra-diary__read';
      read.textContent = t('read');
      read.addEventListener('click', () => AstraDiary.play(e.day, read));
      page.append(h, p, read);
      pages.append(page);
    }
  }
  static async play(day, btn) {
    AstraDiary.stopAudio();
    btn.disabled = true;
    try {
      const url = await AstraDiary.readAloud(day);
      if (!url || !AstraDiary.isOpen()) return;
      const a = new Audio(url);
      a.volume = AstraVoice.volume?.() ?? 0.8;
      AstraDiary.audio = a;
      AstraDiary.A?.setEmotion?.('love');
      await a.play().catch(() => {});
    } catch (e) {
      AstraDiary.stopAudio();
    } finally {
      btn.disabled = false;
    }
  }
  static stopAudio() {
    try { AstraDiary.audio?.pause(); } catch {}
    AstraDiary.audio = null;
  }
  // «Перейти» (тестер 17.12): дневник и домик закрываются, открываются настройки замка на вкладке Астры —
  // так же, как пункт «Параметры» в меню по правой кнопке (astraCompanion.js)
  static openSettings() {
    AstraDiary.close();
    import('./astraHouseRoom.js').then(({ AstraHouseRoom }) => AstraHouseRoom.close()).catch(() => {});
    import('../battleSettings.js')
      .then((m) => m.setCastleSettingsCategory?.('astra'))
      .then(() => import('../window.js'))
      .then(({ Window }) => Window.show('main', 'settings'))
      .catch(() => {});
  }
  static close() {
    AstraDiary.stopAudio();
    document.removeEventListener('keydown', AstraDiary.onKey, true);
    AstraDiary.el?.remove();
    AstraDiary.el = null;
  }
}
