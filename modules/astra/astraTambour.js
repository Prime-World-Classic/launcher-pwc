// Astra в тамбуре: смотрит, кого подтвердили соперники, и подсказывает, от какого урона защищаться
// (идея Алисы 21.12: «у них три мага — возьми вкладку с волей»).
//
// Сервер в тамбуре отдаёт соперника только с подтверждённым героем (MMSyncHeroes / MMHero,
// pw-api objects/lobbySnapshot.js), ника и прочего не видно — Astra судит только по героям.
// Тип урона героя (сила — физический, разум — магический) — справочник сайта:
// GET /api/astra/heroes/damage (без данных игроков), один раз за сессию.
// Порог как у разбора матча на сайте (PlayerAnalyst::enemyDamage): 2+ героя одного типа и 60%+ выбравших.
// Разметка — только textContent.

import { DOM } from '../dom.js';
import { Lang } from '../lang.js';
import { Settings } from '../settings.js';
import { Stats } from '../stats.js';

const TEXT = {
  ru: {
    razum: 'У соперников магический урон: {c} из {n} бьют разумом. Возьми вкладку, где больше талантов на волю.',
    sila: 'У соперников физический урон: {c} из {n} бьют силой. Возьми вкладку, где больше талантов на стойкость.',
  },
  en: {
    razum: 'The enemy deals magic damage: {c} of {n} heroes use Intellect. Pick the build tab with more Will talents.',
    sila: 'The enemy deals physical damage: {c} of {n} heroes use Strength. Pick the build tab with more Stamina talents.',
  },
};

export class AstraTambour {
  static damage = null; // heroId → 'sila' | 'razum'; 'pending' пока грузится; {} если сайт не ответил
  static el = null;

  static on() {
    return Settings.settings?.astra !== false && Settings.settings?.astraBuildTips !== false;
  }

  // Узел подсказки в колонке билда тамбура; пустой — скрыт.
  static node() {
    AstraTambour.el = DOM({ style: 'mm-lobby-astra-tip', role: 'status', hidden: true });
    return AstraTambour.el;
  }

  // Состав соперников: подтверждённые герои чужой команды.
  static enemies(users, myId) {
    const list = Object.entries(users || {});
    const own = Number(users?.[myId]?.team);
    return list.filter(([, u]) => Number(u.team) !== own && u.select && Number(u.hero) > 0).map(([, u]) => Number(u.hero));
  }

  // 'razum' | 'sila' | null — тот же порог, что у разбора матча на сайте.
  static kind(heroes, damage) {
    const n = heroes.length;
    if (n < 2) return null;
    const count = { razum: 0, sila: 0 };
    for (const h of heroes) if (damage[h]) count[damage[h]]++;
    for (const k of ['razum', 'sila']) if (count[k] >= 2 && count[k] / n >= 0.6) return { kind: k, c: count[k], n };
    return null;
  }

  static update(users, myId) {
    const el = AstraTambour.el;
    if (!el || !el.isConnected) return;
    if (!AstraTambour.on()) { el.hidden = true; return; }
    if (AstraTambour.damage === null) { AstraTambour.load(() => AstraTambour.update(users, myId)); return; }
    if (AstraTambour.damage === 'pending') return;
    const r = AstraTambour.kind(AstraTambour.enemies(users, myId), AstraTambour.damage);
    if (!r) { el.hidden = true; return; }
    const dict = TEXT[Lang.target] || TEXT.ru;
    el.textContent = dict[r.kind].replace('{c}', r.c).replace('{n}', r.n);
    el.dataset.kind = r.kind;
    el.hidden = false;
  }

  static load(done) {
    AstraTambour.damage = 'pending';
    fetch(`${Stats.origin}/stats/backend/api/astra/heroes/damage`, { headers: { Accept: 'application/json' }, credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((d) => { AstraTambour.damage = d?.damage && typeof d.damage === 'object' ? d.damage : {}; })
      .catch(() => { AstraTambour.damage = {}; })
      .finally(() => { try { done(); } catch (e) { console.error('astra tambour', e); } });
  }
}
