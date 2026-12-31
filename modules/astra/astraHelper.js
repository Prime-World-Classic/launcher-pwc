// Полезные подсказки Astra (владелец 10.11: «много вариантов полезных функций; подсказывать ещё что-то,
// например по заданиям»). Раз в секунду из AstraCompanion.tick, когда она свободна и замок на экране.
//
//  - Задания (quest list с сервера): выполнено — забрать награду (кнопка «Открыть»); новое, за которое
//    дают героя; почти готово; скоро сгорит. Одно и то же задание — не чаще раза в 3 часа.
//  - Советы по игре с сайта (insights: сильный герой, форма растёт/проседает, тяжело идёт на герое) —
//    живыми словами, без цифр. Раз в 3 часа, каждый вывод — один раз.
//  - Забота: играет давно — размяться и попить воды; глубокая ночь — пора спать.
//  - Поиск боя (MM.active): пожелать удачи; поиск затянулся — предложить шутку или историю.
// Настройка: astraHints («Подсказки Astra по замку») и разговорчивость (молчит — только по просьбе).

import { Lang } from '../lang.js';
import { App } from '../app.js';
import { Stats } from '../stats.js';
import { Settings } from '../settings.js';

const PHRASES = {
  ru: {
    q_ready: ['Задание «{t}» выполнено — не забудь забрать награду!', 'Награда за «{t}» ждёт тебя. Заберём?', 'Ура, «{t}» готово! Награду можно забрать.'],
    q_hero: ['Есть задание «{t}» — за него дают нового героя! Возьмёшь?', 'Смотри, «{t}»: в награду целый герой. Я бы взялась.'],
    q_new: ['Появилось новое задание «{t}». Глянешь?', 'Кстати, есть свежее задание «{t}».'],
    q_almost: ['По заданию «{t}» осталось совсем чуть-чуть. Дожмём?', '«{t}» почти выполнено — ещё немного!'],
    q_soon: ['Задание «{t}» скоро сгорит — успей закончить!', 'Поторопись с «{t}», время почти вышло.'],
    q_none: ['По заданиям пока всё спокойно: ничего не горит и наград не ждёт.', 'Задания в порядке — можно просто играть.'],
    q_active: ['Сейчас в работе «{t}». Вот что нужно: {g}', 'Делаем «{t}». Осталось вот что: {g}'],
    q_open: 'Открыть',
    i_strength: ['Знаешь, на {h} у тебя получается особенно здорово. Это твой герой!', 'Я заметила: с {h} ты побеждаешь чаще всего. Береги этот талант.'],
    i_weak: ['На {h} пока идёт тяжеловато. Может, глянем билд сильных игроков или попробуем другого героя?', 'С {h} последнее время не ладится. Хочешь, подскажу билд?'],
    i_up: ['Твоя форма растёт — последние бои всё лучше и лучше!', 'Ты в ударе последние игры. Так держать!'],
    i_down: ['Последние бои идут тяжелее обычного. Может, перерыв и чай?', 'Полоса не самая удачная — бывает у всех. Отдохнём немного?'],
    i_hero_up: ['На {h} ты стал играть заметно лучше. Видно, что тренируешься!'],
    i_hero_down: ['На {h} в последнее время сложнее. Может, сменим билд?'],
    care_long: ['Ты уже давно играешь. Может, разомнёмся и попьём воды?', 'Сделай паузу на пару минут — глаза скажут спасибо.', 'Давай короткий перерыв? Я никуда не денусь.'],
    care_night: ['Уже глубокая ночь… Может, ещё один бой — и спать?', 'Совы — тоже красивые птицы, но сон важнее. Отдохнёшь?'],
    mm_start: ['Удачи в поиске! Я подожду здесь.', 'Ищем бой — держу за тебя кулачки!', 'Вперёд! Пусть попадутся хорошие союзники.'],
    mm_long: ['Поиск затянулся… Хочешь, расскажу что-нибудь, пока ждём?', 'Долго ищем. Может, шутку, чтобы скоротать время?'],
    mm_more: 'Расскажи',
  },
  en: {
    q_ready: ['Quest “{t}” is done — do not forget your reward!', 'The reward for “{t}” is waiting. Shall we claim it?', 'Yay, “{t}” is complete! You can claim the reward.'],
    q_hero: ['There is a quest “{t}” that gives a new hero! Take it?', 'Look, “{t}”: a whole hero as a reward. I would go for it.'],
    q_new: ['A new quest “{t}” is available. Take a look?', 'By the way, there is a fresh quest “{t}”.'],
    q_almost: ['Just a little left for “{t}”. Let us finish it?', '“{t}” is almost done — a bit more!'],
    q_soon: ['Quest “{t}” expires soon — hurry up!', 'Hurry with “{t}”, time is almost out.'],
    q_none: ['Quests are calm: nothing expiring and no rewards waiting.', 'Quests are fine — just play.'],
    q_active: ['Now in progress: “{t}”. Here is what it needs: {g}', 'We are doing “{t}”. What is left: {g}'],
    q_open: 'Open',
    i_strength: ['You know, you are especially good with {h}. That is your hero!', 'I noticed you win most often with {h}. Keep it up.'],
    i_weak: ['{h} is a bit hard for you lately. Shall we check strong players builds or try another hero?', 'Things are not going well with {h}. Want a build tip?'],
    i_up: ['Your form is rising — every game better than the last!', 'You are on fire lately. Keep it up!'],
    i_down: ['The last games were harder than usual. A break and some tea?', 'Not the luckiest streak — happens to everyone. Rest a little?'],
    i_hero_up: ['You got noticeably better with {h}. Practice pays off!'],
    i_hero_down: ['{h} has been harder lately. Maybe change the build?'],
    care_long: ['You have been playing for a while. Stretch and drink some water?', 'Take a short break — your eyes will thank you.', 'A little pause? I am not going anywhere.'],
    care_night: ['It is deep night… one more game and bed?', 'Owls are pretty birds too, but sleep matters. Rest?'],
    mm_start: ['Good luck in the search! I will wait here.', 'Searching — fingers crossed for you!', 'Go! May you get good allies.'],
    mm_long: ['The search is taking a while… want a story while we wait?', 'Long search. Maybe a joke to pass the time?'],
    mm_more: 'Tell me',
  },
};

const HOUR = 3600 * 1000;
const QUEST_EVERY_MS = 10 * 60 * 1000; // перечитывать задания
const QUEST_SAY_MS = 3 * HOUR; // одно и то же задание — не чаще
const INSIGHT_EVERY_MS = 3 * HOUR;
const CARE_AFTER_MS = 2 * HOUR; // играет без перерыва — напомнить
const MM_LONG_MS = 3 * 60 * 1000;

export class AstraHelper {
  static A = null;
  static quests = null;
  static questsAt = 0;
  static insights = null;
  static insightsAt = 0;
  static sessionAt = Date.now();
  static careAt = 0;
  static mmSince = 0;
  static mmSaid = false;
  static MM = null;

  static t(key) {
    const lang = PHRASES[Lang.target] ? Lang.target : 'ru';
    return PHRASES[lang][key] ?? PHRASES.ru[key];
  }
  static phrase(group, vars = {}) {
    const A = AstraHelper.A;
    const list = AstraHelper.t(group) || [];
    const s = (A?.freshest ? A.freshest(list) : list[0]) || '';
    A?.remember?.(s);
    return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  }
  static on() {
    return Settings.settings?.astraHints !== false;
  }
  static attach(A) {
    AstraHelper.A = A;
    AstraHelper.sessionAt = Date.now();
    import('../mm.js').then((m) => { AstraHelper.MM = m.MM; }).catch(() => {});
  }
  static memo() {
    const d = AstraHelper.A.data;
    return (d.helper ||= { quests: {}, insights: {} });
  }

  // ---------- задания ----------
  static async loadQuests(force = false) {
    if (!force && Date.now() - AstraHelper.questsAt < QUEST_EVERY_MS) return AstraHelper.quests;
    AstraHelper.questsAt = Date.now();
    try {
      const r = await App.api.request('quest', 'list');
      if (Array.isArray(r?.quests)) {
        // в списке только статус и таймер — название, прогресс и цель приходят отдельным запросом
        const en = Lang.target === 'en';
        AstraHelper.quests = await Promise.all(r.quests.slice(0, 12).map(async (q) => {
          try {
            const g = await App.api.request('quest', 'get', { id: q.id });
            // reward из quest.get — текст («+1 кристалл прайма»), набор наград есть только в списке
            return { ...q, ...g, reward: q.reward, status: q.status, timer: q.timer, title: (en && g.title_en) || g.title, target: (en && g.target_en) || g.target };
          } catch { return q; }
        }));
      }
    } catch {}
    return AstraHelper.quests;
  }
  // Самое важное по заданиям сейчас: { key, group, quest } или null. Чистая логика — тестируется.
  static pickQuest(quests, now = Date.now(), said = {}) {
    const fresh = (q, kind) => now - (said[q.id + ':' + kind] || 0) > QUEST_SAY_MS;
    const list = (quests || []).filter((q) => q && q.title);
    const by = (kind, test) => { const q = list.find((x) => test(x) && fresh(x, kind)); return q ? { key: q.id + ':' + kind, group: 'q_' + kind, quest: q } : null; };
    return by('ready', (q) => Number(q.status) === 2)
      || by('soon', (q) => Number(q.status) === 1 && Number(q.day) !== 0 && Number(q.timer) > 0 && Number(q.timer) < 3 * HOUR)
      || by('almost', (q) => Number(q.status) === 1 && Number(q.total) > 0 && Number(q.score) / Number(q.total) >= 0.75 && Number(q.score) < Number(q.total))
      || by('hero', (q) => Number(q.status) === 0 && (q.rewardHeroId || q.reward?.hero))
      || by('new', (q) => Number(q.status) === 0);
  }
  // asked — игрок сам спросил («что по заданиям?»): ответить и тогда, когда сказать нечего
  static async questTip(asked = false) {
    const A = AstraHelper.A;
    const quests = await AstraHelper.loadQuests(asked);
    const memo = AstraHelper.memo();
    const pick = AstraHelper.pickQuest(quests, Date.now(), asked ? {} : memo.quests);
    if (!pick) {
      if (!asked) return false;
      // спросили, а ничего не горит — рассказать, что сейчас в работе и что для него нужно
      const active = (quests || []).find((q) => Number(q.status) === 1 && q.title && q.target);
      if (active) {
        const open = { label: AstraHelper.t('q_open'), primary: true, run: () => import('../window.js').then(({ Window }) => Window.show('main', 'quest', active)).catch(() => {}) };
        A.say(AstraHelper.phrase('q_active', { t: active.title, g: String(active.target).replace(/\s*Условия засчитываются.*$/s, '') }), 'thinking', [open], 20000, true);
      } else A.say(AstraHelper.phrase('q_none'), 'happy', [], 0, true);
      return false;
    }
    memo.quests[pick.key] = Date.now();
    A.save();
    const q = pick.quest;
    const open = { label: AstraHelper.t('q_open'), primary: true, run: () => import('../window.js').then(({ Window }) => Window.show('main', 'quest', q)).catch(() => {}) };
    const emo = { q_ready: 'proud', q_hero: 'surprised', q_soon: 'worried', q_almost: 'happy', q_new: 'happy' }[pick.group] || 'happy';
    A.say(AstraHelper.phrase(pick.group, { t: q.title }), emo, [open], 15000, asked);
    return true;
  }

  // ---------- советы по игре с сайта ----------
  static async loadInsights() {
    if (Date.now() - AstraHelper.insightsAt < INSIGHT_EVERY_MS && AstraHelper.insights) return AstraHelper.insights;
    AstraHelper.insightsAt = Date.now();
    const id = Number(App.storage?.data?.id) || 0;
    if (!id || typeof fetch !== 'function') return null;
    try {
      const headers = { Accept: 'application/json' };
      try { const tk = Stats.currentToken?.(); if (tk) headers.Authorization = 'Bearer ' + tk; } catch {}
      const r = await fetch(`${Stats.origin}/stats/backend/api/astra/player/${id}/insights?days=30`, { headers, credentials: 'omit' });
      const d = r.ok ? await r.json() : null;
      AstraHelper.insights = Array.isArray(d?.insights?.insights) ? d.insights.insights : [];
    } catch { AstraHelper.insights = []; }
    return AstraHelper.insights;
  }
  // вывод сайта → фраза: { key, group, vars } (чистая логика)
  static insightPhrase(it) {
    const title = String(it?.title || '');
    const hero = title.includes(':') ? title.split(':').slice(1).join(':').trim() : '';
    const heroFirst = title.includes(':') ? title.split(':')[0].trim() : '';
    switch (it?.kind) {
      case 'strength': return hero ? { group: 'i_strength', vars: { h: hero } } : null;
      case 'weakness': return hero ? { group: 'i_weak', vars: { h: hero } } : null;
      case 'trend_up': return /рост/i.test(title) && heroFirst && heroFirst !== 'Форма растёт' ? { group: 'i_hero_up', vars: { h: heroFirst } } : { group: 'i_up', vars: {} };
      case 'trend_down': return /спад/i.test(title) && heroFirst && heroFirst !== 'Форма просела' ? { group: 'i_hero_down', vars: { h: heroFirst } } : { group: 'i_down', vars: {} };
      default: return null;
    }
  }
  static async insightTip(asked = false) {
    const A = AstraHelper.A;
    const list = await AstraHelper.loadInsights();
    const memo = AstraHelper.memo();
    for (const it of list || []) {
      const p = AstraHelper.insightPhrase(it);
      if (!p) continue;
      const key = it.kind + ':' + it.title;
      if (!asked && memo.insights[key]) continue;
      memo.insights[key] = Date.now();
      A.save();
      const emo = { i_strength: 'proud', i_up: 'proud', i_hero_up: 'proud', i_weak: 'thinking', i_down: 'sad', i_hero_down: 'thinking' }[p.group] || 'happy';
      A.say(AstraHelper.phrase(p.group, p.vars), emo, [], 0, asked);
      return true;
    }
    return false;
  }

  // ---------- забота и поиск боя ----------
  static careTick(now) {
    const A = AstraHelper.A;
    // «долго играет» — сеанс без перерывов дольше 2 часов (перерыв — 20 минут без ввода)
    if (now - A.lastInput > 20 * 60000) AstraHelper.sessionAt = now;
    if (now - AstraHelper.sessionAt > CARE_AFTER_MS && now - AstraHelper.careAt > CARE_AFTER_MS) {
      AstraHelper.careAt = now;
      A.say(AstraHelper.phrase('care_long'), 'worried');
      return true;
    }
    const h = new Date(now).getHours();
    const memo = AstraHelper.memo();
    const day = new Date(now).toDateString();
    if (h >= 1 && h < 5 && memo.nightSaid !== day) {
      memo.nightSaid = day;
      A.save();
      A.say(AstraHelper.phrase('care_night'), 'sleepy');
      return true;
    }
    return false;
  }
  static mmTick(now) {
    const A = AstraHelper.A;
    const active = Boolean(AstraHelper.MM?.active);
    if (!active) { AstraHelper.mmSince = 0; AstraHelper.mmSaid = false; return false; }
    if (!AstraHelper.mmSince) {
      AstraHelper.mmSince = now;
      if (Math.random() < 0.7) A.say(AstraHelper.phrase('mm_start'), 'happy', [], 0, true);
      return true;
    }
    if (!AstraHelper.mmSaid && now - AstraHelper.mmSince > MM_LONG_MS) {
      AstraHelper.mmSaid = true;
      A.say(AstraHelper.phrase('mm_long'), 'thinking', [{ label: AstraHelper.t('mm_more'), primary: true, run: () => A.say(Math.random() < 0.5 ? A.phrase('joke') : A.story?.() || A.phrase('joke'), 'happy', [], 0, true) }], 15000, true);
      return true;
    }
    return false;
  }

  // Раз в секунду; true — сказала что-то (обычная болтовня в этот раз молчит).
  static tick(now) {
    const A = AstraHelper.A;
    if (!A?.root || A.busy || A.speaking() || !A.parts.bubble.hidden) return false;
    if (AstraHelper.mmTick(now)) return true;
    if (A.chatter() === 0 || !AstraHelper.on()) return false;
    if (AstraHelper.careTick(now)) return true;
    // задания — раз в 10 минут проверить, сказать только если есть что-то новое
    if (now - (AstraHelper.lastQuestTry || 0) > QUEST_EVERY_MS) {
      AstraHelper.lastQuestTry = now;
      AstraHelper.questTip(false).catch(() => {});
      return false;
    }
    if (now - (AstraHelper.lastInsightTry || 0) > INSIGHT_EVERY_MS && now - (A.mountedAt || 0) > 5 * 60000) {
      AstraHelper.lastInsightTry = now;
      AstraHelper.insightTip(false).catch(() => {});
    }
    return false;
  }
}
