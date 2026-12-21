/*
 * Итоги матча: расчёты для окна разбора (astraReport.js). Без DOM и запросов — только
 * разбор ответа pw-audit GET /api/astra/player/{id}/matches/{gameId}/review
 * (PlayerAnalyst::review: teams.mine/enemy, kills.killed/killedBy/timeline, line, progress).
 *
 * Правила — по описанию «Extra post-match insights» (Fay, review-build-19):
 *  - лидер по убийствам/помощи — среди обеих команд; равенство решает KDA = (K+A)/max(1,D),
 *    сравнение точное, без округления; полное равенство — показываем всех, не выбираем;
 *  - участие в убийствах = (K+A)/смерти врагов (не меньше убийств своей команды), не больше 100%:
 *    врага, добитого башней или крипами, игра никому не пишет в убийства, а помощь за него даёт —
 *    от убийств команды выходило «120%» (21.12.2026, как в pw-audit PlayerAnalyst::review); без смертей врагов — не определено;
 *  - «Вендетта» — кто чаще всех убивал игрока в этом матче, а не у кого больше убийств вообще.
 */
export class AstraInsights {
  static players(review) {
    const t = review?.teams || {};
    const mine = (Array.isArray(t.mine) ? t.mine : []).map((p) => ({ ...p, side: p.me ? 'you' : 'ally' }));
    const enemy = (Array.isArray(t.enemy) ? t.enemy : []).map((p) => ({ ...p, side: 'enemy' }));
    return [...mine, ...enemy].map((p) => ({ ...p, kills: num(p.kills), deaths: num(p.deaths), assists: num(p.assists) }));
  }

  /** a лучше b по KDA: (Ka+Aa)/max(1,Da) > (Kb+Ab)/max(1,Db), перекрёстным умножением. */
  static kdaCompare(a, b) {
    const left = (a.kills + a.assists) * Math.max(1, b.deaths);
    const right = (b.kills + b.assists) * Math.max(1, a.deaths);
    return left === right ? 0 : left > right ? 1 : -1;
  }

  /** Лидер по kills|assists. → {state: 'ok'|'tie'|'shared'|'zero'|'empty', value, leaders} */
  static leader(review, metric) {
    const all = AstraInsights.players(review);
    if (!all.length) return { state: 'empty', value: 0, leaders: [] };
    const top = Math.max(...all.map((p) => p[metric]));
    if (top <= 0) return { state: 'zero', value: 0, leaders: [] };
    const byMetric = all.filter((p) => p[metric] === top);
    if (byMetric.length === 1) return { state: 'ok', value: top, leaders: byMetric };
    let best = byMetric[0];
    for (const p of byMetric) if (AstraInsights.kdaCompare(p, best) > 0) best = p;
    const leaders = byMetric.filter((p) => AstraInsights.kdaCompare(p, best) === 0);
    return { state: leaders.length === 1 ? 'tie' : 'shared', value: top, leaders };
  }

  /**
   * Вендетта. → {state: 'ok'|'shared'|'noDeaths'|'unknown'|'noData', count, leaders}
   * noData — сервер не прислал «кто кого убил» (kills === null); unknown — смерти были,
   * но убийцу-игрока не определить (башня, крипы или игрок вне состава).
   */
  static vendetta(review) {
    const me = AstraInsights.players(review).find((p) => p.side === 'you');
    if (me && me.deaths === 0) return { state: 'noDeaths', count: 0, leaders: [] };
    const list = review?.kills?.killedBy;
    if (!Array.isArray(list)) return { state: 'noData', count: 0, leaders: [] };
    return AstraInsights.topOf(list, 'unknown');
  }

  /** Кого игрок убивал чаще всех. → как vendetta; state 'none', если игроков не убивал. */
  static prey(review) {
    const list = review?.kills?.killed;
    if (!Array.isArray(list)) return { state: 'noData', count: 0, leaders: [] };
    return AstraInsights.topOf(list, 'none');
  }

  /** Сторона игрока относительно «тебя»: по номеру команды, если он есть. */
  static sideOf(review, p) {
    const me = AstraInsights.players(review).find((x) => x.side === 'you');
    const team = (review?.teams?.mine || []).find((x) => x.me)?.team;
    if (me && p.userId === me.userId) return 'you';
    if (team == null || p.team == null || !p.team) return 'enemy';
    return p.team === team ? 'ally' : 'enemy';
  }

  static topOf(list, emptyState) {
    const known = list.filter((x) => x && x.login && num(x.count) > 0);
    if (!known.length) return { state: emptyState, count: 0, leaders: [] };
    const count = Math.max(...known.map((x) => num(x.count)));
    const leaders = known.filter((x) => num(x.count) === count);
    return { state: leaders.length === 1 ? 'ok' : 'shared', count, leaders };
  }

  /** Сколько раз игрок убил своего главного обидчика (для «отомстил или нет»). */
  static revenge(review) {
    const v = AstraInsights.vendetta(review);
    if (v.state !== 'ok') return null;
    const killed = Array.isArray(review?.kills?.killed) ? review.kills.killed : [];
    const back = killed.find((x) => x.userId === v.leaders[0].userId);
    return { login: v.leaders[0].login, hero: v.leaders[0].hero || null, got: v.count, gave: back ? num(back.count) : 0 };
  }

  /**
   * Лучшая серия: убийства подряд без смерти, по порядку ленты убийств.
   * null — ленты нет, она обрезана сервером (timeline ≤ 300 из total) или в ней не все смерти игрока
   * (смерть от башни или крипов в ленту «кто кого убил» может не попасть — тогда серию не считаем).
   */
  static bestStreak(review, userId) {
    const k = review?.kills;
    if (!k || !Array.isArray(k.timeline) || num(k.total) > k.timeline.length) return null;
    const me = AstraInsights.players(review).find((p) => p.userId === userId);
    if (!me || k.timeline.filter((e) => e?.victim?.userId === userId).length < me.deaths) return null;
    let run = 0;
    let best = 0;
    for (const e of k.timeline) {
      if (e?.victim?.userId === userId) run = 0;
      else if (e?.killer?.userId === userId) best = Math.max(best, ++run);
    }
    return best;
  }

  /** Место по убийствам среди всех игроков матча: 1 + сколько игроков убили больше. */
  static killRank(review) {
    const all = AstraInsights.players(review);
    const me = all.find((p) => p.side === 'you');
    if (!me) return null;
    return { place: 1 + all.filter((p) => p.kills > me.kills).length, of: all.length, shared: all.filter((p) => p.kills === me.kills).length > 1 };
  }

  /** KDA в этом матче против обычного на этом герое (progress — матчи на герое кроме этого). */
  static versusUsual(review) {
    const p = review?.progress || {};
    const kda = Number(review?.line?.kda);
    const usual = Number(p.heroKda);
    if (!num(p.heroMatches) || !Number.isFinite(kda) || !Number.isFinite(usual)) return null;
    const diff = kda - usual;
    return { kda, usual, matches: num(p.heroMatches), trend: Math.abs(diff) < 0.3 ? 'same' : diff > 0 ? 'up' : 'down' };
  }

  /** Строки вкладки команды: участие — от смертей врагов (не меньше убийств команды), не больше 100%; сортировка по K+A. */
  static teamRows(review, side) {
    const all = AstraInsights.players(review);
    const isEnemy = (p) => p.side === 'enemy';
    const list = all.filter((p) => (side === 'enemy' ? isEnemy(p) : !isEnemy(p)));
    const rivals = all.filter((p) => (side === 'enemy' ? !isEnemy(p) : isEnemy(p)));
    // teamKills — знаменатель участия: смерти врагов, но не меньше убийств своей команды
    const teamKills = Math.max(list.reduce((s, p) => s + p.kills, 0), rivals.reduce((s, p) => s + p.deaths, 0));
    return list
      .map((p, i) => ({ ...p, order: i, teamKills, share: teamKills > 0 ? Math.min(100, (100 * (p.kills + p.assists)) / teamKills) : null }))
      .sort((a, b) => b.kills + b.assists - (a.kills + a.assists) || a.order - b.order);
  }

  /**
   * Больше всех участия (раздел 6.2 описания Fay): доля (K+A) от смертей врагов (teamRows), среди обеих команд.
   * Для матчей без записи «кто кого убил» — вместо пустой Вендетты. Равенство — точным KDA, полное — все.
   * → {state: 'ok'|'tie'|'shared'|'none', share, leaders}
   */
  static involvementLeader(review) {
    const all = [...AstraInsights.teamRows(review, 'mine'), ...AstraInsights.teamRows(review, 'enemy')].filter((p) => p.share != null && p.share > 0);
    if (!all.length) return { state: 'none', share: null, leaders: [] };
    // доли сравниваем без деления: (K+A)·убийства другой команды — точно, без округления
    const cmp = (a, b) => (a.kills + a.assists) * b.teamKills - (b.kills + b.assists) * a.teamKills;
    const top = all.reduce((best, p) => (cmp(p, best) > 0 ? p : best), all[0]);
    const byShare = all.filter((p) => cmp(p, top) === 0);
    let best = byShare[0];
    for (const p of byShare) if (AstraInsights.kdaCompare(p, best) > 0) best = p;
    const leaders = byShare.filter((p) => AstraInsights.kdaCompare(p, best) === 0);
    return { state: byShare.length === 1 ? 'ok' : leaders.length === 1 ? 'tie' : 'shared', share: top.share, leaders };
  }

  /**
   * Ограничиваем и список, и сводку одним окном дат, даже если сервер игнорирует days.
   * game_session.added — SQL DATETIME в UTC; если задан часовой пояс ISO, учитываем его.
   * Не приписываем записи без корректной даты выбранному периоду.
   */
  static periodMatches(matches, days, now = Date.now()) {
    if (!Array.isArray(matches) || ![7, 30, 90].includes(days)) return [];
    const start = now - days * 86400000;
    return matches.filter((m) => {
      const parsed = /^(\d{4}-\d\d-\d\d)[ T]([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d(?:\.\d{1,6})?)?(Z|[+-]\d\d:\d\d)?$/.exec(m?.added ?? '');
      if (!parsed) return false;
      const [, date, hour, minute, seconds, offset] = parsed;
      const midnight = Date.parse(date + 'T00:00:00Z');
      if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date) return false;
      const at = Date.parse(date + 'T' + hour + ':' + minute + (seconds || ':00') + (offset || 'Z'));
      return at >= start && at <= now;
    });
  }

  /** Сводка по списку матчей периода (GET …/matches?days=N). */
  static periodSummary(matches) {
    const list = Array.isArray(matches) ? matches : [];
    if (!list.length) return null;
    const sum = (k) => list.reduce((s, m) => s + num(m[k]), 0);
    const wins = list.filter((m) => m.win).length;
    return { matches: list.length, wins, winrate: Math.round((100 * wins) / list.length), kda: Math.round(((sum('kills') + sum('assists')) / Math.max(1, sum('deaths'))) * 100) / 100 };
  }
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
