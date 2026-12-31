// Дальность автоатаки и пробивание героя с пассивными эффектами талантов (в том числе сетов) — из данных игры.
// Эффекты разобраны ClientData.passiveEffects; здесь они применяются в том же порядке, что и в бою:
// постоянные — по одному при изучении таланта, остальные действуют, пока выполнено их условие.
// Ничего не знает о конкретных героях, талантах и сетах.

import { runFormula } from './formula.js';

const UNIT = {};

// talents — изученные таланты из ClientData, variantIndex — выбранный вариант таланта (стихия и т. п.),
// globals — общие константы, nativeTerrain — галочка «родная земля»
export function attackRange(hero, talents = [], options = {}) {
  return hero?.stats?.Range?.value?.src ? simulate(hero, talents, options).range : null;
}

// Прибавки к общему пробиванию (доли): отдельно для автоатак и для талантов. Какие переменные их хранят,
// сказано в формулах производных статов игры (globals.pierceVariables). null — в данных такого деления нет
export function pierceBonus(hero, talents = [], options = {}) {
  const names = options.globals?.pierceVariables;
  if (!names || !hero?.stats?.Range?.value?.src) return null;
  const { vars } = simulate(hero, talents, options);
  return { attack: vars.get(names.attack) ?? 0, talents: vars.get(names.talents) ?? 0 };
}

function simulate(hero, talents, { variantIndex = 0, globals = null, nativeTerrain = true } = {}) {
  const src = hero.stats.Range.value.src;
  const pids = new Set(talents.map((talent) => talent.pid));
  const permanent = new Map(); // счётчики, которые таланты пишут при изучении
  let vars = permanent;
  let base = 0;
  const context = (talent) => {
    const ctx = {
      unit: () => UNIT,
      misc: () => null, // условия «на герое висит эффект» в окне билда не выполнены
      object: () => null,
      call: (obj, name) => (name === 'BaseRange' ? base : 0),
      variable: (obj, name) => vars.get(name) ?? 0,
      constant: (name) => {
        const formula = talent?.consts?.[name] || globals?.consts?.[name];
        return formula ? runFormula(formula.src, ctx) : 0;
      },
      scale: () => 0,
      refineRate: () => 1,
      hasTalent: (pid) => pids.has(pid),
      talentRefineRate: () => null,
      talentConstant: () => 0,
      nativeTerrain: () => nativeTerrain,
    };
    return ctx;
  };
  base = runFormula(src, context(null));
  for (const talent of talents) {
    const { variable, count } = talent.variantBy || {};
    if (variable) permanent.set(variable, variantIndex % count);
  }

  const active = []; // действуют, пока выполнены все условия
  for (const talent of talents) {
    const ctx = context(talent);
    const holds = (formula) => !formula?.src || runFormula(formula.src, ctx, 'bool');
    const walk = (effects, conditions) => {
      for (const effect of effects) {
        if (effect.permanent) {
          if (!holds(effect.enabled)) continue;
          const add = runFormula(effect.add?.src || '0', ctx);
          if (effect.variable) permanent.set(effect.variable, (permanent.get(effect.variable) ?? 0) + add);
          else if (effect.stat === 'Range') base = base * runFormula(effect.mult?.src || '1', ctx) + add;
        } else if (effect.effects) {
          // программа, которую нельзя начать, не выполняется совсем
          if (!holds(effect.start) || (effect.program && !holds(effect.enabled))) continue;
          walk(effect.effects, effect.program ? conditions : [...conditions, effect.enabled]);
        } else if (holds(effect.start)) {
          active.push({ effect, ctx, conditions: [...conditions, effect.enabled] });
        }
      }
    };
    walk(talent.passiveEffects || [], []);
  }

  const works = ({ ctx, conditions }) => conditions.every((formula) => !formula?.src || runFormula(formula.src, ctx, 'bool'));
  // сначала переменные, которые выставляют действующие эффекты: на них смотрят условия остальных
  const current = new Map(permanent);
  for (const item of active) {
    const { variable, add } = item.effect;
    if (variable && works(item)) current.set(variable, (current.get(variable) ?? 0) + runFormula(add?.src || '0', item.ctx));
  }
  vars = current;
  let sum = 0;
  let mult = 1;
  for (const item of active) {
    if (item.effect.variable || item.effect.stat !== 'Range' || !works(item)) continue;
    sum += runFormula(item.effect.add?.src || '0', item.ctx);
    mult *= runFormula(item.effect.mult?.src || '1', item.ctx);
  }
  return { range: base * mult + sum, vars: current };
}
