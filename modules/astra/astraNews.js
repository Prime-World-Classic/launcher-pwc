// Астра и новости игры (владелец 11.11: «научи её реагировать на новости в игре»).
//
// Новости лаунчера — App.notificationsNews (сайт + Steam, App.loadNotificationNews). Появилась непрочитанная,
// о которой она ещё не говорила, — замечает, по заголовку понимает, что это (обновление, событие, новый
// герой, техработы), реагирует и предлагает открыть (App.openNotificationNewsReader). Голосом: «что нового»,
// «какие новости» — рассказывает о свежей; «открой новости» — открывает панель.
// Сказанное помнит по аккаунту (A.data.newsSaid, последние 60 id), чтобы не повторяться.
import { Lang } from '../lang.js';
import { App } from '../app.js';

const PHRASES = {
  ru: {
    news_update: ['Смотри, вышло обновление: «{t}». Открыть?', 'Ура, обновление! «{t}». Почитаем?'],
    news_event: ['Ого, событие: «{t}». Глянем?', 'Смотри, что затевается: «{t}». Открыть?'],
    news_hero: ['Новый герой?! «{t}». Открыть скорее?', 'Смотри, про героев: «{t}». Почитаем?'],
    news_maint: ['Внимание, техработы: «{t}». Лучше прочитать.', 'Тут про работы на серверах: «{t}». Открыть?'],
    news_general: ['Свежая новость: «{t}». Открыть?', 'Кстати, есть новость: «{t}». Почитаем?'],
    news_none: ['Новых новостей нет — всё прочитано.', 'Пока ничего нового. Я слежу!'],
    news_opened: ['Открываю новости!', 'Вот, смотри.'],
    news_react_update: ['Интересно, что поменяли…', 'Обожаю обновления!'],
    news_react_maint: ['Надеюсь, ненадолго.'],
    open: 'Открыть',
    later: 'Потом',
  },
  en: {
    news_update: ['Look, an update is out: “{t}”. Open it?'],
    news_event: ['Wow, an event: “{t}”. Take a look?'],
    news_hero: ['A new hero?! “{t}”. Open it?'],
    news_maint: ['Heads up, maintenance: “{t}”.'],
    news_general: ['Fresh news: “{t}”. Open it?'],
    news_none: ['No new news — all read.'],
    news_opened: ['Opening the news!'],
    news_react_update: ['I wonder what changed…'],
    news_react_maint: ['Hope it will not take long.'],
    open: 'Open',
    later: 'Later',
  },
};

// заголовок + текст → вид новости
export function newsKind(item) {
  const t = `${item?.title || ''} ${item?.message || ''}`.toLowerCase();
  if (/техработ|технически|профилактик|сервер\w* (недоступ|выключ|перезагруз)|maintenance|downtime/.test(t)) return 'maint';
  if (/нов\w* геро|геро\w* в игр|new hero/.test(t)) return 'hero';
  if (/обновлен|патч|верси[ия] \d|update|patch/.test(t)) return 'update';
  if (/событи|ивент|турнир|акци|скидк|праздник|конкурс|розыгрыш|event|tournament|sale/.test(t)) return 'event';
  return 'general';
}

export class AstraNews {
  static A = null;
  static checkAt = 0;

  static t(key) {
    const lang = PHRASES[Lang.target] ? Lang.target : 'ru';
    return PHRASES[lang][key] ?? PHRASES.ru[key];
  }
  static phrase(group, vars = {}) {
    const A = AstraNews.A;
    const list = AstraNews.t(group) || [];
    const s = (A?.freshest ? A.freshest(list) : list[0]) || '';
    A?.remember?.(s);
    return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  }
  static attach(A) {
    AstraNews.A = A;
    AstraNews.checkAt = Date.now() + 25000; // сначала поздоровается
    if (!Array.isArray(A.data.newsSaid)) {
      // первый запуск: старые прочитанные — не новость
      A.data.newsSaid = (App.notificationsNews || []).filter((x) => x.is_read).map((x) => x.id).slice(0, 60);
    }
  }
  static list() {
    return Array.isArray(App.notificationsNews) ? App.notificationsNews : [];
  }
  static fresh() {
    const said = new Set(AstraNews.A.data.newsSaid || []);
    const week = Date.now() - 7 * 24 * 3600 * 1000;
    return AstraNews.list().filter((x) => !x.is_read && !said.has(x.id) && !(new Date(x.created_at).getTime() < week));
  }
  static mark(item) {
    const A = AstraNews.A;
    A.data.newsSaid = [item.id, ...(A.data.newsSaid || []).filter((x) => x !== item.id)].slice(0, 60);
    A.save();
  }
  static title(item) {
    return String(item.title || '').replace(/\s+/g, ' ').trim().slice(0, 90) || Lang.text?.('news') || 'новость';
  }

  // Сказать про новость (кнопки «Открыть» / «Потом»); asked — игрок спросил сам
  static tell(item, asked = false) {
    const A = AstraNews.A;
    const kind = newsKind(item);
    AstraNews.mark(item);
    const emo = { update: 'surprised', event: 'happy', hero: 'surprised', maint: 'worried', general: 'happy' }[kind];
    if (kind === 'update' || kind === 'hero') A.gesture?.('cheer', 2200);
    else if (kind === 'event') A.gesture?.('point-up', 2200);
    A.say(AstraNews.phrase('news_' + kind, { t: AstraNews.title(item) }), emo, [
      { label: AstraNews.t('open'), primary: true, run: () => { App.openNotificationNewsReader(item); AstraNews.react(kind); } },
      { label: AstraNews.t('later'), run: () => {} },
    ], 20000, asked);
  }
  static react(kind) {
    const g = kind === 'maint' ? 'news_react_maint' : kind === 'update' || kind === 'hero' ? 'news_react_update' : '';
    if (g) AstraNews.A.later(() => AstraNews.A.say(AstraNews.phrase(g), kind === 'maint' ? 'worried' : 'happy', [], 0, true), 1800);
  }

  // Каждый тик: раз в 20 с — нет ли новой новости (пока свободна и игрок не занят окном)
  static tick(now) {
    const A = AstraNews.A;
    if (!A?.root || now < AstraNews.checkAt) return false;
    AstraNews.checkAt = now + 20000;
    if (A.quiet() || A.asleep || A.busy || A.speaking() || !A.parts.bubble.hidden || A.root.classList.contains('is-full')) return false;
    const f = AstraNews.fresh();
    if (!f.length) return false;
    AstraNews.tell(f[0]);
    return true;
  }

  // голосом: «что нового?»
  static ask() {
    const A = AstraNews.A;
    const f = AstraNews.fresh();
    const unread = AstraNews.list().filter((x) => !x.is_read);
    const item = f[0] || unread[0];
    if (item) { AstraNews.tell(item, true); return; }
    A.say(AstraNews.phrase('news_none'), 'happy', [], 0, true);
    try { App.loadNotificationNews({ render: false }); } catch {}
  }
  static open() {
    AstraNews.A.say(AstraNews.phrase('news_opened'), 'happy', [], 0, true);
    App.notificationsActiveTab = 'news';
    App.openNotificationsPanel();
  }
}
