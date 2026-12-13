import { App } from './app.js';
import { DOM } from './dom.js';
import { NativeAPI } from './nativeApi.js';
import { Stats } from './stats.js';
import { AstraUi } from './astraUi.js';
import { AstraInsights } from './astraInsights.js';

/*
 * «Разбор матча от Astra» — небольшое окно после выхода из игры.
 * Данные — pw-audit: GET /api/astra/player/{id}/matches (последние матчи, первым — свежий)
 * и GET /api/astra/player/{id}/matches/{gameId}/review (Kernel.php, AstraPlayerController).
 * Итог матча сервер записывает не сразу — ждём, пока в списке появится новый матч.
 * Выключается в настройках («Astra» → «Разбор матча после игры»), хранится в localStorage.
 * Окно — «Итоги матча»: лидеры обеих команд, Вендетта, вкладки команд (расчёты — astraInsights.js);
 * «Матчи за период» (history) открывает итоги любого матча за 7/30/90 дней — и когда показ после игры выключен.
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
    // та же галочка на открытой странице настроек (battleSettings ставит data-setting, как для syncFullscreenUI)
    for (const box of document.querySelectorAll('[data-setting="astraReview"]')) box.checked = on;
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
        // показ могли выключить, пока ждали итог (настройки, «Матчи за период»)
        if (data?.review && ticket === AstraReport.pending && AstraReport.enabled() && !document.getElementById('astra-guard-block')) AstraReport.show(data.review);
        return;
      }
      await new Promise((r) => setTimeout(r, AstraReport.RETRY_MS));
    }
  }

  // ------------------------------------------------------------------ итоги матча

  /**
   * Окно итогов матча. opts.onBack — открыто из «Матчей за период»: вместо «не показывать» — «к списку».
   * Ники и тексты сервера — только текстом (DOM добавляет строки как текст, не HTML).
   */
  static show(review, { onBack = null } = {}) {
    AstraReport.injectStyle();
    const m = review.match || {};
    const head = [review.verdict ? '' : m.win ? 'Победа' : 'Поражение', m.mode, m.minutes ? `${m.minutes} мин` : '', AstraReport.when(m.added)].filter(Boolean).join(' · ');
    const buttons = [{ text: onBack ? '← К списку' : 'Матчи за период', plain: true, onClick: (ctx) => (ctx.close(), onBack ? onBack() : AstraReport.history()) }];
    if (!onBack) {
      buttons.push({
        text: 'Не показывать после матчей',
        plain: true,
        onClick: (ctx) => {
          AstraReport.setEnabled(false);
          App.notify('Итоги матча после игры выключены. Включить: Настройки → Astra');
          ctx.close();
        },
      });
    }
    buttons.push({ text: 'Закрыть', onClick: (ctx) => ctx.close() });

    AstraUi.modal({
      id: 'astra-match-review',
      badge: 'Итоги матча',
      variant: 'pw',
      title: [review.hero?.name, review.verdict].filter(Boolean).join(' — ') || (m.win ? 'Победа' : 'Поражение'),
      body: [
        AstraUi.text(head, true),
        AstraReport.cards(review),
        AstraReport.facts(review),
        AstraReport.teams(review),
        AstraReport.astraNotes(review),
        AstraReport.howCounted(),
      ],
      buttons,
    });
  }

  static cards(review) {
    const kills = AstraInsights.leader(review, 'kills');
    const assists = AstraInsights.leader(review, 'assists');
    const leaderCard = (title, r, word) => {
      if (r.state === 'zero' || r.state === 'empty') return AstraReport.card(title, '—', '', `0 · обе команды`, r.state === 'zero' ? 'В этом матче таких не было.' : 'Нет состава матча.');
      const notes = {
        ok: 'Больше всех среди обеих команд.',
        tie: 'Столько же у других — выше KDA.',
        shared: 'Равны и по числу, и по KDA — лидеров несколько.',
      };
      return AstraReport.card(title, AstraReport.names(r.leaders), r.leaders.length === 1 ? AstraReport.whoLine(r.leaders[0]) : '', `${r.value} ${word(r.value)} · обе команды`, notes[r.state], r.leaders.some((p) => p.side === 'you'));
    };
    return DOM(
      { style: 'pwi-cards' },
      leaderCard('Больше всех убийств', kills, (n) => AstraReport.plural(n, 'убийство', 'убийства', 'убийств')),
      leaderCard('Больше всех помощи', assists, (n) => AstraReport.plural(n, 'помощь', 'помощи', 'помощи')),
      AstraReport.vendettaCard(review),
    );
  }

  static vendettaCard(review) {
    const v = AstraInsights.vendetta(review);
    const title = 'Вендетта';
    if (v.state === 'noDeaths') return AstraReport.card(title, 'Без смертей', '', '0 смертей', 'Тебя ни разу не убили.');
    if (v.state === 'noData') return AstraReport.involvementCard(review);
    if (v.state === 'unknown') return AstraReport.card(title, 'Не определён', '', '', 'Смерти были, но убийцу-игрока сервер не записал.');
    const times = `${v.count} ${AstraReport.plural(v.count, 'раз', 'раза', 'раз')}`;
    if (v.state === 'shared') return AstraReport.card(title, AstraReport.names(v.leaders), '', `по ${times}`, 'Чаще всех тебя убивали эти игроки — поровну.');
    const r = AstraInsights.revenge(review);
    const back = r && r.gave > 0 ? `Ты ответил: ${r.gave} ${AstraReport.plural(r.gave, 'раз', 'раза', 'раз')}.` : 'Ответить ему не получилось.';
    return AstraReport.card(title, v.leaders[0].login, AstraReport.whoLine({ ...v.leaders[0], side: AstraInsights.sideOf(review, v.leaders[0]) }), `убил тебя ${times}`, `Чаще всех убивал тебя. ${back}`);
  }

  /** Вместо Вендетты, когда сервер не записал «кто кого убил»: больше всех участия в убийствах своей команды. */
  static involvementCard(review) {
    const r = AstraInsights.involvementLeader(review);
    const title = 'Больше всех участия';
    if (r.state === 'none') return AstraReport.card(title, '—', '', '', 'Убийств в матче не было. Вендетты нет: сервер не записал, кто кого убил.');
    const pct = `${(Math.round(r.share * 10) / 10).toLocaleString('ru-RU')}%`;
    const notes = { ok: '', tie: 'Столько же у других — выше KDA. ', shared: 'Равны и по доле, и по KDA. ' };
    return AstraReport.card(
      title,
      AstraReport.names(r.leaders),
      r.leaders.length === 1 ? AstraReport.whoLine(r.leaders[0]) : '',
      `${pct} убийств своей команды`,
      `${notes[r.state]}Вендетты нет: для этого матча сервер не записал, кто кого убил.`,
      r.leaders.some((p) => p.side === 'you'),
    );
  }

  static card(title, name, sub, amount, note, you = false) {
    return DOM(
      { style: 'pwi-card' },
      DOM({ tag: 'h3' }, title),
      DOM({ tag: 'p', style: you ? ['pwi-card__name', 'is-you'] : 'pwi-card__name', title: name }, name),
      DOM({ tag: 'p', style: 'pwi-card__sub', title: sub }, sub),
      DOM({ style: 'pwi-card__foot' }, amount ? DOM({ tag: 'b' }, amount) : '', note || ''),
    );
  }

  /** «Мими · Ты» — герой и сторона; без героя — только сторона, без висящей точки. */
  static whoLine(p) {
    const side = { you: 'Ты', ally: 'Союзник', enemy: 'Противник' }[p.side] || '';
    return [p.hero?.name, side].filter(Boolean).join(' · ');
  }

  static names(list) {
    return list.map((p) => p.login || '—').join(', ');
  }

  /** «Твой матч»: место по убийствам, участие, добыча, серия, сравнение с обычной игрой на герое. */
  static facts(review) {
    const out = [];
    const line = review.line || {};
    out.push(`K/D/A ${line.kills ?? '—'} / ${line.deaths ?? '—'} / ${line.assists ?? '—'} · KDA ${line.kda ?? '—'}`);
    if (line.killParticipation != null) out.push(`Участие в убийствах ${line.killParticipation}%`);
    const rank = AstraInsights.killRank(review);
    if (rank) out.push(`По убийствам: ${rank.place}-е место из ${rank.of}${rank.shared ? ' (поровну с другими)' : ''}`);
    const prey = AstraInsights.prey(review);
    if (prey.state === 'ok') out.push(`Чаще всех ты убивал ${prey.leaders[0].login} — ${prey.count} ${AstraReport.plural(prey.count, 'раз', 'раза', 'раз')}`);
    const me = AstraInsights.players(review).find((p) => p.side === 'you');
    const streak = me ? AstraInsights.bestStreak(review, me.userId) : null;
    if (streak != null && streak >= 2) out.push(`Лучшая серия: ${streak} ${AstraReport.plural(streak, 'убийство', 'убийства', 'убийств')} без смерти`);
    const vs = AstraInsights.versusUsual(review);
    if (vs) {
      const word = { up: 'выше обычного', down: 'ниже обычного', same: 'как обычно' }[vs.trend];
      out.push(`KDA ${vs.kda} — ${word} на ${review.hero?.name || 'этом герое'} (${vs.usual} за ${vs.matches} ${AstraReport.plural(vs.matches, 'матч', 'матча', 'матчей')})`);
    }
    return DOM({ tag: 'section', style: 'pwi-facts-box', ariaLabel: 'Твой матч' }, AstraUi.label('Твой матч'), DOM({ tag: 'ul', style: 'pwi-facts' }, ...out.map((t) => DOM({ tag: 'li' }, t))));
  }

  /** Вкладки «Твоя команда» / «Противники»: участие в убийствах своей команды и K/D/A. */
  static teams(review) {
    const box = DOM({ style: 'pwi-teams' });
    const panelId = `pwi-panel-${++AstraReport.panelSeq}`;
    const rows = DOM({ id: panelId, style: 'pwi-rows', role: 'tabpanel' });
    const tabs = [
      ['mine', 'Твоя команда'],
      ['enemy', 'Противники'],
    ].map(([side, text]) => {
      const tab = DOM({ tag: 'button', type: 'button', role: 'tab', style: 'pwi-tab', data: { side } }, text);
      tab.setAttribute('aria-controls', panelId);
      return tab;
    });
    const select = (side) => {
      for (const t of tabs) {
        const on = t.dataset.side === side;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
      }
      rows.replaceChildren(AstraReport.rowHead(), ...AstraReport.teamRows(review, side));
    };
    for (const t of tabs) {
      t.addEventListener('click', () => select(t.dataset.side));
      // стрелки переключают вкладки (как у роли tablist)
      t.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        const next = tabs[(tabs.indexOf(t) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        select(next.dataset.side);
        next.focus();
      });
    }
    box.append(DOM({ style: 'pwi-tabs', role: 'tablist', ariaLabel: 'Составы' }, ...tabs), rows);
    select('mine');
    return box;
  }

  static panelSeq = 0;

  static rowHead() {
    return DOM({ style: ['pwi-row', 'pwi-row--head'], ariaHidden: 'true' }, DOM({}, 'Игрок'), DOM({}, 'Участие в убийствах команды'), DOM({}, ''), DOM({ style: 'pwi-kda' }, 'K / D / A'));
  }

  static teamRows(review, side) {
    const list = AstraInsights.teamRows(review, side);
    const parties = new Map();
    for (const p of list) if (Number(p.party) > 0) parties.set(p.party, (parties.get(p.party) || 0) + 1);
    return list.map((p) => {
      const you = p.side === 'you';
      const marks = [p.afk ? 'AFK' : '', parties.get(p.party) > 1 ? 'пачка' : ''].filter(Boolean);
      const pct = p.share == null ? '—' : `${(Math.round(p.share * 10) / 10).toLocaleString('ru-RU')}%`;
      const who = DOM(
        { style: you ? ['pwi-who', 'is-you'] : 'pwi-who' },
        DOM({ tag: 'b', title: p.login || '' }, `${p.login || '—'}${you ? ' (ты)' : ''}`),
        DOM({ tag: 'small' }, p.hero?.name || '', ...marks.map((t) => DOM({ tag: 'span', style: 'pwi-mark' }, t))),
      );
      const fill = DOM({ tag: 'i' });
      if (p.share != null) fill.style.width = `${Math.min(100, p.share)}%`;
      const bar = p.share == null ? DOM({ style: 'pwi-nobar' }, 'у команды нет убийств') : DOM({ style: 'pwi-bar', ariaHidden: 'true' }, fill);
      const kda = DOM({ style: 'pwi-kda', ariaLabel: `${p.kills} убийств, ${p.deaths} смертей, ${p.assists} помощи` }, `${p.kills} / ${p.deaths} / ${p.assists}`);
      return DOM({ style: you ? ['pwi-row', 'is-you'] : 'pwi-row' }, who, bar, DOM({ style: 'pwi-pct' }, pct), kda);
    });
  }

  /** Разбор Astra (сильные стороны, ошибки, советы, динамика) — свёрнут, чтобы итоги читались сразу. */
  static astraNotes(review) {
    const section = (label, items) => (Array.isArray(items) && items.length ? AstraUi.item(AstraUi.label(label), AstraUi.list(items)) : '');
    const p = review.progress || {};
    const progress = [];
    if (p.heroMatches) progress.push(`На этом герое: ${p.heroMatches} матч(ей), KDA ${p.heroKda ?? '—'}, побед ${p.heroWinrate ?? '—'}%`);
    if (p.last10Matches) progress.push(`Последние ${p.last10Matches}: KDA ${p.last10Kda ?? '—'}, побед ${p.last10Winrate ?? '—'}%`);
    const count = ['strengths', 'mistakes', 'tips'].reduce((s, k) => s + (Array.isArray(review[k]) ? review[k].length : 0), 0);
    return DOM(
      { tag: 'details', style: 'pwi-more' },
      DOM({ tag: 'summary' }, count ? `Разбор от Astra (${count})` : 'Разбор от Astra'),
      section('Что получилось', review.strengths),
      section('Что исправить', review.mistakes),
      section('Совет', review.tips),
      progress.length ? AstraUi.item(AstraUi.label('Динамика'), AstraUi.list(progress)) : '',
      Array.isArray(review.unavailable) && review.unavailable.length ? AstraUi.text(review.unavailable.join(' '), true) : '',
    );
  }

  static howCounted() {
    return DOM(
      { tag: 'details', style: 'pwi-more' },
      DOM({ tag: 'summary' }, 'Как это считается'),
      AstraUi.list([
        'Лидеры по убийствам и помощи — среди обеих команд. При равенстве выше тот, у кого больше KDA = (убийства + помощь) / смерти (не меньше 1); если равны и по KDA — показаны все.',
        'Участие в убийствах = (убийства + помощь) / убийства своей команды. В одном убийстве участвуют несколько игроков, поэтому сумма по команде больше 100%.',
        'Вендетта — кто чаще всех убивал тебя в этом матче, по записи сервера «кто кого убил». Если записи нет, вместо неё — «Больше всех участия»: у кого выше доля в убийствах своей команды.',
        'Урон, лечение и захват целей сервер не присылает — их здесь нет.',
      ]),
    );
  }

  // ------------------------------------------------------------------ матчи за период

  static PERIODS = [
    [7, '7 дней'],
    [30, '30 дней'],
    [90, '90 дней'],
  ];
  static HISTORY_LIMIT = 50;
  static historyTicket = 0;

  /** «Матчи за период»: выбор периода, сводка и список — по нажатию итоги выбранного матча. */
  static history(days = 7) {
    AstraReport.injectStyle();
    const ticket = ++AstraReport.historyTicket;
    const ctx = AstraUi.modal({
      id: 'astra-match-history',
      badge: 'Итоги матчей',
      variant: 'pw',
      title: 'Матчи за период',
      body: [AstraUi.text('Загружаю…', true)],
      buttons: [{ text: 'Закрыть', onClick: (c) => c.close() }],
    });
    const periods = DOM(
      { style: 'pwi-periods', role: 'group', ariaLabel: 'Период' },
      ...AstraReport.PERIODS.map(([d, text]) => {
        const b = DOM({ tag: 'button', type: 'button', style: 'pwi-tab', event: ['click', () => (ctx.close(), AstraReport.history(d))] }, text);
        b.setAttribute('aria-pressed', d === days ? 'true' : 'false');
        return b;
      }),
    );
    const auto = DOM({ tag: 'input', type: 'checkbox', checked: AstraReport.enabled(), event: ['change', (e) => AstraReport.setEnabled(e.target.checked)] });
    const toggle = DOM({ tag: 'label', style: 'pwi-toggle' }, auto, 'Показывать итоги после каждого матча');

    AstraReport.get(`/matches?days=${days}&limit=${AstraReport.HISTORY_LIMIT}`).then((data) => {
      if (ticket !== AstraReport.historyTicket || !ctx.root.isConnected) return;
      if (!data || !Array.isArray(data.matches)) {
        ctx.setBody([periods, AstraUi.text('Не удалось загрузить матчи. Проверь вход в аккаунт и попробуй позже.', true), toggle]);
        return;
      }
      const list = data.matches;
      const sum = AstraInsights.periodSummary(list);
      const summary = sum
        ? AstraUi.text(
            `${list.length >= AstraReport.HISTORY_LIMIT ? `Последние ${sum.matches} матчей периода` : `${sum.matches} ${AstraReport.plural(sum.matches, 'матч', 'матча', 'матчей')}`} · побед ${sum.winrate}% · KDA ${sum.kda}`,
          )
        : AstraUi.text('За этот период матчей нет. Свежий матч появляется через несколько минут после конца игры.', true);
      const rows = list.map((m) =>
        DOM(
          {
            tag: 'button',
            type: 'button',
            style: ['pwi-match', m.win ? 'is-win' : 'is-loss'],
            event: ['click', () => AstraReport.open(Number(m.id), days, ctx)],
          },
          DOM({ tag: 'span', style: 'pwi-match__when' }, AstraReport.when(m.added)),
          DOM({ tag: 'b' }, m.hero?.name || '—'),
          DOM({ tag: 'span' }, [m.mode, m.minutes ? `${m.minutes} мин` : ''].filter(Boolean).join(' · ')),
          DOM({ tag: 'span', style: 'pwi-match__res' }, m.win ? 'Победа' : 'Поражение'),
          DOM({ tag: 'span', style: 'pwi-kda' }, `${m.kills} / ${m.deaths} / ${m.assists}`),
        ),
      );
      ctx.setBody([periods, summary, DOM({ style: 'pwi-list' }, ...rows), toggle]);
    });
  }

  static async open(gameId, days, ctx) {
    const rows = [...ctx.root.querySelectorAll('.pwi-match')];
    if (rows.some((b) => b.disabled)) return; // уже открываем другой матч
    for (const b of rows) b.disabled = true;
    ctx.setBusy(true);
    const data = await AstraReport.get(`/matches/${gameId}/review`);
    ctx.setBusy(false);
    for (const b of rows) b.disabled = false;
    if (!ctx.root.isConnected) return;
    if (!data?.review) {
      App.notify('Итоги этого матча пока недоступны.');
      return;
    }
    ctx.close();
    AstraReport.show(data.review, { onBack: () => AstraReport.history(days) });
  }

  // ------------------------------------------------------------------ мелочи

  static plural(n, one, few, many) {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b === 1) return one;
    if (b >= 2 && b <= 4) return few;
    return many;
  }

  /** «2026-12-12 21:40:05» → «12.12 21:40». */
  static when(added) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(added || ''));
    return m ? `${m[3]}.${m[2]} ${m[4]}:${m[5]}` : '';
  }

  static STYLE_ID = 'astra-insights-style';

  /* Стиль Prime World: тёмная бирюзовая эмаль, тонкая золотая рамка, слоновая кость; движение — только без reduced-motion. */
  static CSS = `
.astra-modal.astra-modal--pw{width:min(880px,calc(100vw - 32px));background:linear-gradient(180deg,#183039,#11232a);border:1px solid rgba(201,178,107,.5);border-radius:10px;color:#e9e2bd;font-family:Tahoma,"Segoe UI",Arial,sans-serif;font-size:14px}
.astra-modal.astra-modal--pw .astra-modal__badge{white-space:nowrap;background:rgba(201,178,107,.16);color:#e5d28a}
.astra-modal.astra-modal--pw .astra-modal__muted,.astra-modal.astra-modal--pw .astra-modal__label{color:#a9c0c4}
.astra-modal.astra-modal--pw .astra-modal__item{background:rgba(255,255,255,.04)}
.astra-modal.astra-modal--pw .astra-modal__btn{border-color:rgba(201,178,107,.5);background:rgba(201,178,107,.14);color:#f1df9d}
.astra-modal.astra-modal--pw .astra-modal__btn:hover{background:rgba(201,178,107,.26)}
.astra-modal.astra-modal--pw .astra-modal__btn--plain{background:transparent;border-color:rgba(233,226,189,.2);color:#e9e2bd}
.astra-modal.astra-modal--pw :focus-visible{outline:2px solid #f1df9d;outline-offset:2px}
.pwi-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:12px 0 14px;border:1px solid rgba(201,178,107,.32);border-radius:8px}
.pwi-card{min-width:0;padding:14px 16px}
.pwi-card+.pwi-card{border-left:1px solid rgba(201,178,107,.2)}
.pwi-card h3{margin:0 0 8px;font-size:13px;font-weight:700;color:#c9b26b}
.pwi-card__name{margin:0;font-size:22px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pwi-card__name.is-you{color:#f1df9d}
.pwi-card__sub{margin:4px 0 0;min-height:18px;font-size:12px;color:#a9c0c4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pwi-card__foot{margin-top:12px;padding-top:10px;border-top:1px solid rgba(201,178,107,.25);font-size:12px;color:#c8c2a4;line-height:1.45}
.pwi-card__foot b{display:block;margin-bottom:3px;font-size:13px;font-weight:600;color:#e9e2bd}
.pwi-facts{list-style:none;margin:6px 0 14px;padding:0;display:flex;flex-wrap:wrap;gap:6px}
.pwi-facts li{padding:5px 10px;border-radius:999px;background:rgba(255,255,255,.05);font-size:12.5px}
.pwi-tabs,.pwi-periods{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 6px}
.pwi-tab{cursor:pointer;padding:6px 12px;border-radius:6px;border:1px solid transparent;background:transparent;color:#a9c0c4;font:inherit;font-weight:600}
.pwi-tab[aria-selected="true"],.pwi-tab[aria-pressed="true"]{color:#f1df9d;border-color:rgba(201,178,107,.5);background:rgba(201,178,107,.1)}
.pwi-row{display:grid;grid-template-columns:minmax(90px,180px) minmax(40px,1fr) 56px 96px;gap:12px;align-items:center;padding:8px 0;border-bottom:1px solid rgba(96,116,108,.25)}
.pwi-row--head{padding:4px 0;font-size:11px;color:#a9c0c4}
.pwi-who{min-width:0}
.pwi-who b{display:block;font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pwi-who.is-you b{font-weight:700;color:#f1df9d}
.pwi-who small{display:block;font-size:11px;color:#a9c0c4}
.pwi-mark{margin-left:6px;padding:0 5px;border-radius:4px;background:rgba(255,255,255,.08);color:#c8c2a4;font-size:10px}
.pwi-bar{height:8px;border-radius:4px;background:#0c1a20;overflow:hidden}
.pwi-bar i{display:block;height:100%;border-radius:4px;background:#5d7378}
.pwi-row.is-you .pwi-bar i{background:#b5a56a}
.pwi-nobar{font-size:11px;color:#a9c0c4}
.pwi-pct,.pwi-kda{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;color:#f1df9d}
.pwi-more{margin:12px 0 0;padding-top:10px;border-top:1px solid rgba(201,178,107,.2)}
.pwi-more summary{cursor:pointer;color:#e5d28a;margin-bottom:8px}
.pwi-more .astra-modal__list li{margin:0 0 4px;font-size:13px}
.pwi-list{display:flex;flex-direction:column;gap:4px;margin:10px 0}
.pwi-match{display:grid;grid-template-columns:86px minmax(80px,1fr) minmax(90px,1.2fr) 84px 90px;gap:10px;align-items:center;width:100%;padding:8px 10px;border-radius:6px;border:1px solid transparent;border-left:3px solid #8a5050;background:rgba(255,255,255,.04);color:inherit;font:inherit;text-align:left;cursor:pointer}
.pwi-match.is-win{border-left-color:#6f9a6a}
.pwi-match:hover{background:rgba(201,178,107,.1)}
.pwi-match:disabled{opacity:.5;cursor:default}
.pwi-match__when,.pwi-match span{font-size:12.5px;color:#c8c2a4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pwi-match .pwi-kda{color:#f1df9d}
.pwi-match b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pwi-toggle{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px;color:#c8c2a4;cursor:pointer}
.pwi-toggle input{-webkit-appearance:none;appearance:none;flex:0 0 auto;position:relative;width:18px;height:18px;margin:0;border-radius:4px;border:1px solid #9e9b68;background:linear-gradient(180deg,#02181d,#0a3032);cursor:pointer}
.pwi-toggle input:checked::before{content:'';position:absolute;left:5px;top:1px;width:5px;height:10px;border:solid #ffc94a;border-width:0 3px 3px 0;transform:rotate(40deg)}
@media (max-width:640px){.pwi-cards{grid-template-columns:minmax(0,1fr)}.pwi-card+.pwi-card{border-left:0;border-top:1px solid rgba(201,178,107,.2)}.pwi-row{grid-template-columns:minmax(80px,1fr) 64px 50px 84px}.pwi-match{grid-template-columns:70px 1fr 70px}.pwi-match span:nth-of-type(2),.pwi-match .pwi-kda{display:none}}
@media (prefers-reduced-motion:no-preference){.pwi-cards,.pwi-teams{animation:pwi-in .22s ease-out}}
@keyframes pwi-in{from{opacity:0}to{opacity:1}}
`;

  static injectStyle() {
    if (document.getElementById(AstraReport.STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = AstraReport.STYLE_ID;
    style.textContent = AstraReport.CSS;
    document.head.append(style);
  }
}
