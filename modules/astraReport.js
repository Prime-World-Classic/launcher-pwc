import { App } from './app.js';
import { DOM } from './dom.js';
import { NativeAPI } from './nativeApi.js';
import { Stats } from './stats.js';
import { AstraUi } from './astraUi.js';

/*
 * «Разбор матча от Astra» — небольшое окно после выхода из игры.
 * Данные — pw-audit: GET /api/astra/player/{id}/matches (последние матчи, первым — свежий)
 * и GET /api/astra/player/{id}/matches/{gameId}/review (Kernel.php, AstraPlayerController).
 * Итог матча сервер записывает не сразу — ждём, пока в списке появится новый матч.
 * Выключается в настройках («Astra» → «Разбор матча после игры»), хранится в localStorage.
 */
export class AstraReport {
  static ENABLED_KEY = 'pwc-astra-review-v1';
  static FIRST_DELAY_MS = 15 * 1000;
  static RETRY_MS = 20 * 1000;
  static TRIES = 5;
  static MIN_GAME_MS = 3 * 60 * 1000; // короче — вряд ли матч (вылет, выход из загрузки)

  static baselineId = null; // id последнего матча до игры; undefined — не узнали
  static pending = 0;

  static enabled() {
    try {
      return localStorage.getItem(AstraReport.ENABLED_KEY) !== '0';
    } catch {
      return true;
    }
  }

  static setEnabled(on) {
    try {
      localStorage.setItem(AstraReport.ENABLED_KEY, on ? '1' : '0');
    } catch {}
  }

  static base() {
    const id = Number(App?.storage?.data?.id || 0);
    return id > 0 ? `${Stats.origin}/stats/backend/api/astra/player/${id}` : '';
  }

  static async get(path) {
    const base = AstraReport.base();
    const token = Stats.currentToken();
    if (!base || !token) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: controller.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  static async latestMatchId() {
    const data = await AstraReport.get('/matches?limit=1');
    if (!data || !Array.isArray(data.matches)) return undefined;
    return data.matches.length ? Number(data.matches[0].id) || 0 : 0;
  }

  /** Игра запускается: запомнить последний матч, чтобы потом узнать новый. */
  static beforeGame() {
    AstraReport.baselineId = undefined;
    AstraReport.pending++; // ждущий разбор прошлой игры больше не показываем
    if (!NativeAPI.status || !AstraReport.enabled()) return;
    AstraReport.latestMatchId().then((id) => (AstraReport.baselineId = id));
  }

  /** Игра закрыта: дождаться итога матча и показать разбор. */
  static async afterGame(game) {
    if (!NativeAPI.status || !AstraReport.enabled()) return;
    const baseline = AstraReport.baselineId;
    // без «до» не отличить новый матч от старого; подхваченная игра — тоже не знаем, что было до
    if (baseline === undefined || !game || game.kind === 'attached') return;
    if (Date.now() - game.startedAt < AstraReport.MIN_GAME_MS) return;
    const ticket = ++AstraReport.pending;
    await new Promise((r) => setTimeout(r, AstraReport.FIRST_DELAY_MS));
    for (let i = 0; i < AstraReport.TRIES; i++) {
      if (ticket !== AstraReport.pending) return; // уже началась новая игра
      const id = await AstraReport.latestMatchId();
      if (id && id !== baseline) {
        const data = await AstraReport.get(`/matches/${id}/review`);
        if (data?.review && ticket === AstraReport.pending && !document.getElementById('astra-guard-block')) AstraReport.show(data.review);
        return;
      }
      await new Promise((r) => setTimeout(r, AstraReport.RETRY_MS));
    }
  }

  static show(review) {
    const m = review.match || {};
    const line = review.line || {};
    const stat = (label, value) => DOM({ style: 'astra-modal__stat' }, DOM({ tag: 'b' }, `${value ?? '—'}`), label);
    const section = (label, items) => (Array.isArray(items) && items.length ? AstraUi.item(AstraUi.label(label), AstraUi.list(items)) : '');
    const p = review.progress || {};
    const progress = [];
    if (p.heroMatches) progress.push(`На этом герое: ${p.heroMatches} матч(ей), KDA ${p.heroKda ?? '—'}, побед ${p.heroWinrate ?? '—'}%`);
    if (p.last10Matches) progress.push(`Последние ${p.last10Matches}: KDA ${p.last10Kda ?? '—'}, побед ${p.last10Winrate ?? '—'}%`);
    const head = [review.hero?.name, m.mode, m.minutes ? `${m.minutes} мин` : ''].filter(Boolean).join(' · ');

    AstraUi.modal({
      id: 'astra-match-review',
      badge: 'Разбор матча от Astra',
      title: review.verdict || (m.win ? 'Победа' : 'Поражение'),
      body: [
        head ? AstraUi.text(head, true) : '',
        DOM(
          { style: 'astra-modal__stats' },
          stat('Убийства', line.kills),
          stat('Смерти', line.deaths),
          stat('Помощь', line.assists),
          stat('KDA', line.kda),
          line.killParticipation != null ? stat('Участие', `${line.killParticipation}%`) : '',
        ),
        section('Что получилось', review.strengths),
        section('Что исправить', review.mistakes),
        section('Совет', review.tips),
        progress.length ? AstraUi.item(AstraUi.label('Динамика'), AstraUi.list(progress)) : '',
        Array.isArray(review.unavailable) && review.unavailable.length ? AstraUi.text(review.unavailable.join(' '), true) : '',
      ],
      buttons: [
        {
          text: 'Не показывать после матчей',
          plain: true,
          onClick: (ctx) => {
            AstraReport.setEnabled(false);
            App.notify('Разбор матча выключен. Включить: Настройки → Astra');
            ctx.close();
          },
        },
        { text: 'Закрыть', onClick: (ctx) => ctx.close() },
      ],
    });
  }
}
