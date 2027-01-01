// Расчёт статов героя по билду. Порядок как в игре на сервере лаунчера: таланты снизу вверх
// (с последнего места), «к наибольшему стату» выбирается по статам на момент таланта, мощь героя
// растёт по мере добавления; в конце — бонусы сетов. В боевом режиме — в порядке изучения.
// Есть данные игры (hero.growth) — прирост статов за таланты считается как в клиенте.

import { lineWeight, REFINE_BY_RARITY, talentPower, statWithRefine, isConditionalStatKey } from './talents.js';
import { Sets } from './sets.js';
import { LEVELS, SLOTS, levelOfSlot, num } from './grid.js';

export const TALENT_COOLDOWN_PCT_MAX = 30;
export const REGEN_HP_FROM_MAX_HP = 0.0015;
export const REGEN_MP_FROM_MAX_MP = 0.0036;

const PREVIEW_LEVEL = 36;

// статы, которые растут от мощи героя (прирост героя statModifiers)
const POWER_STATS = ['hp', 'mp', 'regenhp', 'regenmp', 'sila', 'razum', 'provorstvo', 'hitrost', 'stoikost', 'volia'];

// составные ключи: стат таланта уходит в наибольший (наименьший) из статов на момент таланта
export const COMPOSITE_STATS = {
  sr: [1, ['sila', 'razum']],
  ph: [1, ['provorstvo', 'hitrost']],
  sv: [1, ['stoikost', 'volia']],
  srsv: [1, ['sila', 'razum', 'stoikost', 'volia']],
  hpmp: [1, ['hp', 'mp']],
  srMin: [-1, ['sila', 'razum']],
  phMin: [-1, ['provorstvo', 'hitrost']],
  svMin: [-1, ['volia', 'stoikost']],
  srsvMin: [-1, ['sila', 'razum', 'stoikost', 'volia']],
  hpmpMin: [-1, ['hp', 'mp']],
};

// приоритет стата галочкой в панели героя перевешивает любое значение
const PROFILE_WEIGHT = 999;

export class StatEngine {
  // hero: { stats, statModifiers, overallModifier } из build.data (после данных игры)
  constructor(hero) {
    this.initial = {};
    this.calc = {};
    // постоянные прибавки талантов и сетов (без условий: стаки, родная земля, бафы…) — в игре
    // PermanentStatModApplicator пишет их в базовое значение стата (sBase…/rBase… формул)
    this.permanent = {};
    // строки панели, которые считаются формулами, и статы, которых у героя в базе нет
    const stats = {
      ...hero.stats,
      damage: 0, critProb: 0, attackSpeed: 0, punching: 0, protectionBody: 0, protectionSpirit: 0,
      regenhp: parseFloat(hero.stats?.regenhp) || 0,
      regenmp: parseFloat(hero.stats?.regenmp) || 0,
      krajahp: 0, krajamp: 0, speedtal: 0,
    };
    for (const [key, value] of Object.entries(stats)) {
      this.initial[key] = parseFloat(value);
      this.calc[key] = 0;
    }
    for (const key of ['speeda', 'crit']) {
      if (!(key in this.initial)) this.initial[key] = 0;
      if (!(key in this.calc)) this.calc[key] = 0;
    }
    this.initial.talentCdPct = 0;
    this.calc.talentCdPct = 0;
    this.statMods = hero.statModifiers || {};
    this.q = Number(hero.overallModifier);
    this.growth = hero.growth || null; // параметры прироста из данных игры (BuildClientTooltip.heroGrowth)
    this.fromPower = Object.fromEntries(POWER_STATS.map((key) => [key, 0]));
    this.heroPower = 0;
    this.profile = {}; // ключ стата -> 0/1 (галочки)
    this.flags = { rz: true, vz: false, stak: true, buffs: true };
    this.combat = null; // { order: [слоты], learned: Set, factor } — боевой режим
    // у героев без энергии (база mp = 0) энергия талантов не считается, её реген идёт в здоровье
    this.noEnergy = Number.isFinite(this.initial.mp) && Math.abs(this.initial.mp) < 1e-9;
  }

  // копия для расчётов «что если» (подсветка по стату), без пересчёта
  clone() {
    const copy = Object.create(StatEngine.prototype);
    Object.assign(copy, this, { calc: { ...this.calc }, fromPower: { ...this.fromPower }, permanent: { ...this.permanent } });
    return copy;
  }

  // Базовое значение стата как в бою (GetUnmodifiedValue): база героя, прирост и постоянные
  // прибавки талантов и сетов, без бафов. От него считают формулы с sBase…/rBase…
  base(key) {
    return num(this.initial[key]) + (key in this.fromPower ? num(this.fromPower[key]) : 0) + num(this.permanent[key]);
  }

  // прибавка в базу: только безусловный ключ и только стат, который есть в расчёте
  addPermanent(rawKey, key, value) {
    if (!key || isConditionalStatKey(rawKey) || !(key in this.calc) || !Number.isFinite(value)) return;
    this.permanent[key] = num(this.permanent[key]) + value;
  }

  total(key, { uncapped = false } = {}) {
    let value = num(this.initial[key]) + num(this.calc[key]) + (key in this.fromPower ? num(this.fromPower[key]) : 0);
    if (key === 'speed') value += num(this.calc.speeda);
    if (key === 'speedtal' && !uncapped) value = Math.max(0, Math.min(TALENT_COOLDOWN_PCT_MAX, value));
    return value;
  }

  // наибольший (dir 1) или наименьший (dir -1) стат из списка; при равенстве — первый
  pick(keys, dir = 1) {
    const score = (key) => this.total(key) + (key in this.profile ? this.profile[key] * PROFILE_WEIGHT : 0);
    let best = keys[0];
    let bestValue = score(best);
    for (let i = 1; i < keys.length; i++) {
      const value = score(keys[i]);
      if (dir > 0 ? value > bestValue : value < bestValue) {
        best = keys[i];
        bestValue = value;
      }
    }
    return best;
  }

  composite(key) {
    const rule = COMPOSITE_STATS[key];
    return rule ? this.pick(rule[1], rule[0]) : key;
  }

  // ключ стата бонуса сета: составной -> стат героя, critProb -> прямой шанс крита
  alias(key) {
    return key === 'critProb' ? 'crit' : this.composite(key);
  }

  // ключ с условием (stak/rz/vz/dop/buff) -> обычный, если условие включено
  conditional(key) {
    const { stak, rz, vz, buffs } = this.flags;
    if (stak && key.includes('stak')) return key.replace('stak', '');
    if (rz && key.includes('rz')) return key.replace('rz', '');
    if (vz && key.includes('vz')) return key.replace('vz', '');
    if (key.includes('dop')) return key.replace('dop', '');
    if (buffs && key.includes('buff')) return key.replace('buff', '');
    return key;
  }

  resource(key) {
    if (!key || !this.noEnergy) return key;
    if (key === 'mp') return null;
    if (key === 'regenmp') return 'regenhp';
    if (key === 'regenmpvz') return 'regenhpvz';
    return key;
  }

  add(key, value) {
    key = this.resource(key);
    if (!key || !(key in this.calc)) return;
    if (key === 'speed') this.calc.speed = Math.max(this.calc.speed, value);
    else this.calc[key] += value;
  }

  // прямой вклад талантов и сетов в стат (без базы и мощи)
  direct(key) {
    return key === 'speed' ? num(this.calc.speed) + num(this.calc.speeda) : num(this.calc[key]);
  }

  setPower(weightSum) {
    const m = this.heroPower * weightSum;
    for (const key of POWER_STATS) this.fromPower[key] = num(this.statMods[key]) * (0.6 * this.q * (m / 10.0 - 16.0) + 36.0);
  }

  // --- Прирост как в клиенте ----------------------------------------------------------------

  // Мощь таланта (Force::TalentsForceCalculator, PFTalent::CalcBudget); row — ряд с 0, снизу
  talentForce(talent, row) {
    const g = this.growth;
    const info = g.talent?.(talent) || fallbackForceInfo(talent);
    const isClass = info.rarity === 0;
    const mt = num((isClass ? g.classTalentLevelForceModifiers : g.talentLevelForceModifiers)[row]) * 0.01;
    let budget = info.budget;
    if (!(budget >= 0)) {
      const refine = REFINE_BY_RARITY[talent.rarity || 4] ?? 5; // как в подсказках билда, классовые — как красные
      const perStar = (isClass ? g.classTalentForceBonusPerStar : g.talentForceBonusPerStar) * 0.01;
      const rarity = num(g.talentRarityForceModifiers[info.rarity]) * 0.01;
      budget = (g.talentBaseStatBudget * (1 + mt) * rarity * (1 + (refine - 1) * perStar) / 220) * g.talentForceModifier;
    }
    return budget / (1 + mt) + num(g.talentRarityForceSummand[info.rarity]);
  }

  // Мощь всего билда и очки развития рядов: в игре мощь считается по всем талантам набора
  // сразу, изучены они или нет (PFTalentsSet::PreloadTalentsSetAndCalcForce)
  prepareGrowth(installed) {
    const g = this.growth;
    let force = g.baseHeroForce;
    const rowDevPoints = new Array(LEVELS).fill(0);
    installed.forEach((talent, slot) => {
      if (!talent) return;
      const row = levelOfSlot(slot) - 1;
      force += this.talentForce(talent, row);
      rowDevPoints[row] += this.devPoints(talent);
    });
    // Force::CalcStatsTotalBonusBudget
    let bonusBudget = g.defaultStatBonus;
    if (force > g.defaultBaseForce) bonusBudget += (force - g.defaultBaseForce) * g.statBonusByForce;
    this.force = force;
    this.bonusBudget = bonusBudget;
    this.rowDevPoints = rowDevPoints;
    this.devPointsLearned = 0;
    this.upgradedBudget = 0;
    this.upgradeCount = 0;
    for (const key of POWER_STATS) this.fromPower[key] = 0;
  }

  devPoints(talent) {
    const info = this.growth.talent?.(talent);
    return info ? info.devPoints : 1;
  }

  // уровень героя по очкам развития (PFBaseHero::CountLevelups); таблица уровней — не потолок:
  // выше неё каждый уровень стоит столько же, сколько последний (PFAIWorld::GetHeroDevPoints4Level)
  heroLevel(devPoints) {
    const table = this.growth.devPointsForLevel;
    let level = 0;
    for (let i = 1; i < table.length && table[i] <= devPoints; i++) level = i;
    const last = table.length - 1;
    if (last < 1 || level < last) return level;
    return last + Math.floor((devPoints - table[last]) / Math.max(1, table[last] - table[last - 1]));
  }

  // Уровень героя после изученных талантов последнего расчёта (весь билд или боевой режим) —
  // тот же, при котором верны показанные статы; для формул подсказок с sNaftaLevel
  get level() {
    return this.growth ? this.heroLevel(num(this.devPointsLearned)) : 0;
  }

  // Изучение таланта в слоте: доля ряда talentLevelBonusPercent на очки развития ряда,
  // прирост героя за полученные уровни и бонус бюджета от мощи (PFStatContainer::Upgrade)
  learn(talent, slot) {
    const g = this.growth;
    const row = levelOfSlot(slot) - 1;
    const devPoints = this.devPoints(talent);
    const before = this.heroLevel(this.devPointsLearned);
    this.devPointsLearned += devPoints;
    const maxLevel = g.devPointsForLevel.length - 1;
    const count = this.heroLevel(this.devPointsLearned) - before;
    if (count < 1 || !this.rowDevPoints[row]) return;
    const fraction = (num(g.talentLevelBonusPercent[row]) / this.rowDevPoints[row]) * 0.01;
    // PFStatContainer::Upgrade учитывает бюджет один раз за вызов, даже если получено несколько уровней.
    if (this.combat || before < PREVIEW_LEVEL) {
      this.upgradedBudget += this.bonusBudget * fraction;
      this.upgradeCount++;
    }
    for (const key of POWER_STATS) {
      const increment = num(this.statMods[key]);
      if (!increment) continue;
      let gain = increment * maxLevel * fraction * count;
      if (g.withForce[key] && this.bonusBudget > 0) gain += (increment * count * this.bonusBudget * fraction) / g.totalIncrementBudget;
      this.fromPower[key] += gain;
    }
  }

  // stat.inc в боевой подсказке (PFStatContainer::GetIncrementForUI).
  // Усредняется только бонус от мощи. Базовый прирост не зависит от ряда таланта.
  uiIncrement(key) {
    if (!this.growth) return this.fromPower[key] / (this.combat?.order.length || PREVIEW_LEVEL);
    let averageBudget;
    if (!this.combat && this.level < PREVIEW_LEVEL) {
      // Для незаполненного билда показываем прогноз на 36 уровней с текущей мощью.
      averageBudget = this.bonusBudget / PREVIEW_LEVEL;
    } else if (this.upgradeCount) {
      averageBudget = this.upgradedBudget / this.upgradeCount;
    } else {
      // До первого повышения PFBaseMaleHero использует бюджет таланта I ряда.
      averageBudget = this.bonusBudget * num(this.growth.talentLevelBonusPercent[0]) * 0.01 / (this.rowDevPoints[0] || 1);
    }
    return num(this.statMods[key]) * (1 + averageBudget / this.growth.totalIncrementBudget);
  }

  applyTalent(talent) {
    this.heroPower += talentPower(talent);
    // ключ стата героя -> прибавка; составные ключи выбирают стат сейчас
    const add = {};
    for (const key in talent.stats) {
      let value = statWithRefine(talent, key);
      if (this.combat && key.includes('stak')) value *= this.combat.factor;
      // «Проворство» и «к наибольшему из Проворства и Хитрости» могут попасть в один стат —
      // в игре это два модификатора, прибавки складываются
      const target = this.composite(key);
      add[target] = target in add ? parseFloat(add[target]) + parseFloat(value) : value;
    }
    let speed = null;
    let speedBonus = 0;
    for (const key in add) {
      const value = parseFloat(add[key]);
      const resolved = this.resource(this.conditional(key));
      if (!resolved) continue;
      if (resolved === 'speed') speed = Math.max(speed ?? -Infinity, Number.isFinite(value) ? value : -Infinity);
      else if (resolved === 'speedd') {
        speed ??= -Infinity;
        if (Number.isFinite(value)) speedBonus += value;
      } else if (resolved in this.calc) {
        this.calc[resolved] += value;
        this.addPermanent(key, resolved, value);
      }
    }
    // скорость не суммируется: наибольшая из талантов (+ надбавка speedd этого таланта)
    if (speed !== null) {
      const value = (Number.isFinite(speed) ? speed : 0) + speedBonus;
      if ('speed' in this.calc) this.calc.speed = Math.max(this.calc.speed, value);
    }
  }

  // скорость таланта по его ключам (наибольшая) — для надбавки сета к главному таланту
  talentSpeed(talent) {
    let best = -Infinity;
    for (const key in talent.stats || {}) {
      if (this.conditional(key) !== 'speed') continue;
      let value = parseFloat(talent.stats[key]);
      if (!Number.isFinite(value)) continue;
      if ('statsRefine' in talent && 'rarity' in talent) {
        const refine = parseFloat(talent.statsRefine[key]);
        if (Number.isFinite(refine)) value = statWithRefine(talent, key);
      }
      best = Math.max(best, value);
    }
    return Number.isFinite(best) ? best : 0;
  }

  applySets(installed) {
    const ids = new Set();
    for (const talent of installed) if (talent && Number(talent.id)) ids.add(Number(talent.id));
    if (!ids.size) return;
    const speedByMain = new Map();
    for (const { set, count } of Sets.active(ids)) {
      for (const rule of set.addRules) {
        if (count < rule.need) continue;
        const resolved = {};
        for (const [rawKey, rawValue] of Object.entries(rule.stats)) {
          // speedd сета — надбавка к скорости главного таланта сета
          if (this.conditional(rawKey) === 'speedd') {
            const value = Number(rawValue);
            const mainId = set.mainNeed > 0 ? set.mainNeed : Number(set.mainId);
            if (value && mainId && ids.has(mainId)) speedByMain.set(mainId, (speedByMain.get(mainId) || 0) + value);
            continue;
          }
          const value = Number(rawValue);
          if (!Number.isFinite(value)) continue;
          const key = this.alias(rawKey);
          resolved[key] = (resolved[key] || 0) + value;
        }
        for (const [key, value] of Object.entries(resolved)) {
          this.add(this.conditional(key), value);
          this.addPermanent(key, this.resource(this.conditional(key)), value);
        }
      }
    }
    for (const [mainId, bonus] of speedByMain) {
      const main = installed.find((talent) => talent && Math.abs(Number(talent.id)) === Math.abs(mainId));
      if (main) this.add('speed', this.talentSpeed(main) + bonus);
    }
  }

  reset() {
    this.heroPower = 0;
    for (const key in this.calc) this.calc[key] = 0;
    this.permanent = {};
  }

  // Полный расчёт. installed — места поля (null — пусто).
  compute(installed) {
    this.reset();
    if (this.combat) return this.computeCombat(installed);
    if (this.growth) {
      this.prepareGrowth(installed);
      for (let slot = SLOTS - 1; slot >= 0; slot--) {
        const talent = installed[slot];
        if (!talent) continue;
        this.learn(talent, slot);
        this.applyTalent(talent);
      }
      this.applySets(installed);
      return this;
    }
    let weightSum = 0;
    for (let slot = SLOTS - 1; slot >= 0; slot--) {
      const talent = installed[slot];
      if (!talent) continue;
      weightSum += lineWeight(levelOfSlot(slot));
      this.setPower(weightSum);
      this.applyTalent(talent);
    }
    this.setPower(weightSum);
    this.applySets(installed);
    return this;
  }

  // Боевой режим: изучены не все таланты. Мощь — доля полного билда по рядам изученных,
  // таланты — в порядке изучения, стаки — по уровню героя.
  computeCombat(installed) {
    const { order, learned } = this.combat;
    if (this.growth) {
      this.prepareGrowth(installed);
      for (const slot of order) if (installed[slot]) this.learn(installed[slot], slot);
      const effective = installed.map((talent, slot) => (learned.has(slot) ? talent : null));
      for (const slot of order) if (effective[slot]) this.applyTalent(effective[slot]);
      this.applySets(effective);
      return this;
    }
    let power = 0;
    let weightFull = 0;
    installed.forEach((talent, slot) => {
      if (!talent) return;
      power += talentPower(talent);
      weightFull += lineWeight(levelOfSlot(slot));
    });
    let weightLearned = 0;
    for (const slot of learned) {
      const talent = installed[slot];
      if (talent) weightLearned += lineWeight(Number(talent.level) || 1);
    }
    const m = power * weightFull;
    for (const key of POWER_STATS) {
      this.fromPower[key] = num(this.statMods[key]) * (0.6 * this.q * (m / 10.0 - 16.0) + 36.0) * weightLearned;
    }
    const effective = installed.map((talent, slot) => (learned.has(slot) ? talent : null));
    for (const slot of order) if (effective[slot]) this.applyTalent(effective[slot]);
    this.applySets(effective);
    return this;
  }

  // Статы до таланта в слоте (таланты ниже него и их сеты) — куда ушёл бы составной стат
  computeBefore(installed, slot) {
    this.reset();
    const partial = installed.map((talent, i) => (i > slot ? talent : null));
    if (this.growth) {
      this.prepareGrowth(installed); // мощь — по всему билду, как в игре
      for (let i = SLOTS - 1; i > slot; i--) {
        if (!partial[i]) continue;
        this.learn(partial[i], i);
        this.applyTalent(partial[i]);
      }
      this.applySets(partial);
      return this;
    }
    let weightSum = 0;
    for (let i = SLOTS - 1; i > slot; i--) {
      if (!partial[i]) continue;
      weightSum += lineWeight(levelOfSlot(i));
      this.setPower(weightSum);
      this.applyTalent(partial[i]);
    }
    this.applySets(partial);
    return this;
  }

  // Подписи панели статов: ключ строки -> текст
  display({ showGrowth = false } = {}) {
    const t = (key) => this.total(key);
    const rows = {};
    for (const key of ['hp', 'mp', 'speed', 'krajahp', 'krajamp', 'sila', 'razum', 'provorstvo', 'hitrost', 'stoikost', 'volia']) {
      rows[key] = String(Math.round(t(key)));
      if (showGrowth && key in this.fromPower && !(key === 'mp' && this.noEnergy)) {
        const gain = this.uiIncrement(key);
        const formatted = gain.toFixed(key === 'hp' || key === 'mp' ? 0 : 1);
        if (Number.isFinite(gain) && Number(formatted) !== 0) rows[key] = `(${gain > 0 ? '+' : ''}${formatted}) ${rows[key]}`;
      }
    }
    rows.regenhp = formatRegen(t('regenhp') + t('hp') * REGEN_HP_FROM_MAX_HP);
    rows.regenmp = formatRegen(t('regenmp') + t('mp') * REGEN_MP_FROM_MAX_MP);
    return rows;
  }

  // Урон, пробивание, защита, крит, скорость атаки — формулы игры от итоговых статов
  // (GameLogic/DerivateStats.DSTCN: Проворство = sAttackSpeed, Хитрость = sDexterity)
  derived(mainAttackParam, attackModifier) {
    const agility = this.total('provorstvo');
    const cunning = this.total('hitrost');
    const stamina = this.total('stoikost');
    const will = this.total('volia');
    const damage = mainAttackParam == 1 ? this.total('sila') : this.total('razum');
    const attacksPerSecond = Math.min(agility * 0.00409 + 0.49, 2.0);
    const crit = clampPct(critFromCunning(cunning) + this.direct('crit'));
    // sPenetrationFromAttackSpeed + sPenetrationFromDexterity
    const fromAgility = 0.00536 * softCap(agility) - 0.2 - (1.0 - 0.6667 / Math.min(Math.max(agility * 0.00365 + 0.49, 0.702), 2.0));
    const critBase = clampPct(critFromCunning(cunning));
    const fromCunning = 0.00536 * softCap(cunning) - 0.2 - critBase / (100 + critBase);
    const penetration = Math.max(fromAgility + fromCunning, 0) * 100;
    return {
      damage: [Math.round(damage * attackModifier * 0.9), Math.round(damage * attackModifier * 1.1)],
      physical: mainAttackParam == 1,
      penetration,
      punching: `${Math.round(penetration)}%`,
      protectionBody: `${Math.round((0.00536 * (stamina + will * 0.25) - 0.2) * 100)}%`,
      protectionSpirit: `${Math.round((0.00536 * (will + stamina * 0.25) - 0.2) * 100)}%`,
      critProb: `${Math.round(crit)}%`,
      attackSpeed: String(Math.round(Math.max(attacksPerSecond, 0.01) * 100.0) / 100.0),
    };
  }
}

// стат сверх 500 считается с весом 0.75
const softCap = (v) => v - Math.max(0, v - 500) * 0.25;
// шанс крита от Хитрости до бонусов и ограничения 0..100
const critFromCunning = (v) => (90.9 * softCap(v)) / (softCap(v) + 128.0) - 28;
const clampPct = (v) => Math.min(Math.max(v, 0), 100);

// мощь таланта без данных игры: редкость лаунчера -> ETalentRarity (1 — «отличный»)
const LAUNCHER_TO_GAME_RARITY = { 0: 0, 1: 3, 2: 4, 3: 5, 4: 6 };
const fallbackForceInfo = (talent) => ({
  rarity: Number(talent?.id) < 0 ? 0 : (LAUNCHER_TO_GAME_RARITY[Number(talent?.rarity) || 4] ?? 6),
  budget: -1,
  devPoints: 1,
});

// реген: одна десятичная, без «.0» у целых
export function formatRegen(value) {
  const rounded = Math.round(Number(value) * 10) / 10;
  const text = rounded.toFixed(1);
  return text.endsWith('.0') ? String(Math.round(rounded)) : text;
}
