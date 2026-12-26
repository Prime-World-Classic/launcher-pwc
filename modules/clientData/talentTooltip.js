// Подсказка таланта как в игре: текст, формулы и условия из данных клиента (ClientData),
// числа — от героя лаунчера (статы билда, родная земля, таланты в билде).
//
// hero — адаптер героя лаунчера (см. Build.clientHeroModel):
//   stat(name)                 стат по имени аксессора игры без Get: Strength, MaxLife, BaseWill…
//   isRecommended(statIndex)   рекомендованный стат героя (EStat)
//   hasTalent(pid)             талант с таким persistentId стоит в билде
//   talentRefineRate(pid)      заточка таланта билда (null — нет в билде)
//   nativeTerrain()            «на родной земле» (переключатель лаунчера)
//   isMale()
//   talents()                  [{ id, refineRate }] талантов билда (переменные героя sender.vX)
//   levelNotes                 true — величины от уровня героя: число на 1 уровне и прибавка за следующий
//   cooldownHero               герой для формулы отката, если она видит больше талантов, чем текст
// state — { refineRate, level (ряд таланта, 0…5), bought, inBuild (талант стоит в билде — для наборов) }

import { ClientData, ABILITY_TYPES } from './clientData.js';
import { runFormula, abilityScale } from './formula.js';
import { precompileMarkup, renderUiMarkup, formatValue, escapeHtml, substituteMacros } from './tooltipMarkup.js';
import { ddsToDataUrl } from './dds.js';

const ABILITYFLAGS_SPENDLIFE = 16384;
const RARITY_INDEX = { Class: 0, class: 0, ordinary: 1, good: 2, excellent: 3, magnificent: 4, exclusive: 5, outstanding: 6 };
const EXTRA_REFS = /\b(?:talconst|talconstNoCheck|stalconst|tal|getTalentRefineRate)\s*\(\s*"([^"]+)"/g;
const MAX_DEPTH = 24;
const HERO_LEVEL = /\b[sr]NaftaLevel\b/;
// Значение константы вместе с тем, что стоит за ним до места прибавки: закрытие стиля, значок, существительное
const LEVEL_VALUE = new RegExp(
  '<value=talent\\.const\\.(\\w+)([^>]*)>(\\s*</style>(?:\\s*<image:[^>]*>)*(?:\\s*</atom>)?'
  + '(?:\\s*(?:регенерации Здоровья|Здоровья|урона|Health regeneration|Health|damage)(?![а-яёa-z]))?)', 'gi');
// такая пометка в текстах игры лишняя, когда прибавка за уровень написана числом
const LEVEL_NOTE = /\s*\((?:от уровня героя|based on hero level)\)/gi;

// Макросы UIRoot со значком «рекомендуемый стат» для статов с галочкой в лаунчере
const RECOMMEND_MACROS = {
  Strength: 'TTRecommendedStrength',
  Intellect: 'TTRecommendedIntellect',
  AttackSpeed: 'TTRecommendedAttackSpeed',
  Dexterity: 'TTRecommendedDexterity',
  Stamina: 'TTRecommendedStamina',
  Will: 'TTRecommendedWill',
};
// EStat этих статов — для IsRecommended(n)
const RECOMMEND_STAT_INDEX = { Strength: 15, Intellect: 16, AttackSpeed: 4, Dexterity: 17, Stamina: 19, Will: 20 };
// Условия выбора стата пары для макросов TTRecommendedStrOrInt и т. п., если у таланта их нет
// (формулы — Items/Talents/_commonData/conditionFormula_StrOrInt/StaOrWill/AspdOrDex)
const pairCondition = (a, b, baseA, baseB) => ({
  src: `(pFirst->IsRecommended(${a}) > pFirst->IsRecommended(${b}) ? 1 : pFirst->IsRecommended(${a}) < pFirst->IsRecommended(${b}) ? 0 : s${baseA}>=s${baseB})`,
  type: 'bool',
});
const FALLBACK_CONDS = {
  StrOrInt: pairCondition(15, 16, 'BaseStrength', 'BaseIntellect'),
  StaOrWill: pairCondition(19, 20, 'BaseStamina', 'BaseWill'),
  SpdOrDex: pairCondition(4, 17, 'BaseAttackSpeed', 'BaseDexterity'),
  StrengthGeqIntellect: { src: 'sStrength >= sIntellect', type: 'bool' },
  StaminaGeqWill: { src: 'sStamina >= sWill', type: 'bool' },
  AttackSpeedGeqDexterity: { src: 'sAttackSpeed >= sDexterity', type: 'bool' },
};
// Пары «наибольший из …»: условие выбора стата по рекомендациям (_commonData/conditionFormula_*)
const RECOMMEND_PAIRS = [
  { condition: /IsRecommended\(15\)>pFirst->IsRecommended\(16\)/, macro: 'TTRecommendedStrOrInt' },
  { condition: /IsRecommended\(19\)>pFirst->IsRecommended\(20\)/, macro: 'TTRecommendedStaOrWill' },
  { condition: /IsRecommended\(4\)>pFirst->IsRecommended\(17\)/, macro: 'TTRecommendedSpdOrDex' },
];

// Формулы таланта, которые подсказка может вычислить (для предзагрузки чужих талантов)
function formulaSources(talent) {
  const list = [talent.manaCost?.src, talent.cooldown?.src];
  for (const value of Object.values(talent.consts)) list.push(value?.src);
  for (const value of Object.values(talent.conds)) list.push(value?.src);
  return list.filter(Boolean);
}

export class TalentTooltip {
  static images = new Map(); // имя -> Promise<{ url, width, height } | null>
  static stylesInstalled = false;

  constructor(talent, hero, state = {}, lang = 'ru') {
    this.talent = talent;
    this.hero = hero;
    this.state = state;
    this.lang = lang;
    this.others = new Map(); // pid -> талант (talconst)
    this.unknown = new Set();
    this.stack = [];
  }

  static async create(webId, hero, state, lang) {
    const talent = await ClientData.talent(webId);
    if (!talent) return null;
    const tooltip = new TalentTooltip(talent, hero, state, lang);
    await tooltip.preload();
    return tooltip;
  }

  async preload() {
    const pids = new Set();
    for (const src of formulaSources(this.talent)) for (const m of src.matchAll(EXTRA_REFS)) pids.add(m[1]);
    pids.delete(this.talent.pid);
    await Promise.all(
      [...pids].map(async (pid) => {
        const other = await ClientData.talentByPid(pid).catch(() => null);
        if (other) this.others.set(pid, other);
      }),
    );
  }

  // --- Контекст формул ------------------------------------------------------------------

  context(talent = this.talent, refineRate = this.state.refineRate) {
    const self = this;
    const heroObj = { kind: 'hero' };
    const miscObj = { kind: 'misc' };
    const hasTalent = (pid) => pid === this.talent.pid || pid === talent.pid || !!(this.hero.hasUpgrade || this.hero.hasTalent)(pid);
    return {
      unknown: this.unknown,
      unit: () => heroObj,
      misc: () => miscObj,
      call(obj, name, args) {
        if (obj === heroObj && name === 'ObjectMaster') return heroObj;
        if (obj === heroObj && name === 'Talent') return hasTalent(args[0]);
        if (obj === heroObj) return self.heroCall(name, args);
        // у способности (PFAbilityData) GetObjectParent() — она сама
        if (obj === miscObj && name === 'ObjectParent') return miscObj;
        if (obj === miscObj) return self.miscCall(talent, refineRate, name, args);
        self.unknown.add(`?.${name}`);
        return 0;
      },
      variable(obj, name) {
        // переменная героя (sender.vX): её выставляют постоянные модификаторы талантов билда
        if (obj === heroObj) {
          const value = self.heroVariable(name);
          if (value !== null) return value;
        }
        self.unknown.add(`v${name}`);
        return 0;
      },
      constant: (name) => this.constant(talent, refineRate, name),
      object(obj, name) {
        if (name === 'Owner') return heroObj;
        self.unknown.add(`o${name}`);
        return null;
      },
      scale: (isDamage, mode, stat, left, right, round) => abilityScale(ClientData.globals?.scaling, isDamage, mode, stat, left, right, round),
      refineRate: () => refineRate,
      hasTalent,
      talentRefineRate: (pid) => this.hero.talentRefineRate(pid),
      talentConstant: (pid, name) => {
        const other = pid === talent.pid ? talent : pid === this.talent.pid ? this.talent : this.others.get(pid);
        if (!other) {
          this.unknown.add(`talconst(${pid})`);
          return 0;
        }
        return this.constant(other, this.hero.talentRefineRate(pid) ?? refineRate, name);
      },
      nativeTerrain: () => !!this.hero.nativeTerrain(),
    };
  }

  // Переменная героя, как её выставил бы бой: сумма PermanentStatModApplicator с <variable>
  // у талантов билда (счётчики наборов и флаги улучшений).
  // null — такую переменную ни один талант билда не задаёт. Сам талант считается изученным.
  heroVariable(name) {
    if (!this._heroVariables) {
      this._heroVariables = new Map();
      const talents = this.hero.talents?.() || [];
      const selfId = Number(this.talent.webId);
      if (this.hero.talents && Number.isFinite(selfId) && !talents.some((item) => Number(item.id) === selfId)) {
        talents.push({ id: selfId, refineRate: this.state.refineRate });
      }
      for (const { id, refineRate } of talents) {
        const talent = ClientData.loaded.get(Number(id));
        for (const mod of talent?.statMods || []) {
          if (!mod.variable || !mod.add) continue;
          if (mod.enabled && !this.evaluate(talent, refineRate, mod.enabled, 'bool')) continue;
          const value = this.evaluate(talent, refineRate, mod.add);
          this._heroVariables.set(mod.variable, (this._heroVariables.get(mod.variable) || 0) + value);
        }
      }
    }
    return this._heroVariables.has(name) ? this._heroVariables.get(name) : this.hero.talents ? 0 : null;
  }

  heroCall(name, args) {
    if (name === 'NaftaLevel' && this.levelOverride !== undefined) return this.levelOverride;
    switch (name) {
      case 'IsRecommended':
        return !!this.hero.isRecommended(args[0]);
      case 'UnitCheck':
        return args[0] === 0; // UNITCHECKID_ISHERO
      case 'IsHero':
        return true;
      case 'IsMale':
        return !!this.hero.isMale?.();
      default: {
        const value = this.hero.stat(name);
        if (value === undefined || value === null) {
          this.unknown.add(`s${name}`);
          return 0;
        }
        return value;
      }
    }
  }

  miscCall(talent, refineRate, name) {
    switch (name) {
      case 'RefineRate':
        return refineRate;
      case 'TalentLevel':
        return this.state.level ?? 0;
      case 'Rank':
        return (this.state.level ?? 0) + 1;
      case 'AbilityType':
        return ABILITY_TYPES[talent.type] ?? 3;
      case 'ManaCost':
        return this.evaluate(talent, refineRate, talent.manaCost);
      case 'Cooldown':
        return this.cooldown(talent, refineRate);
      case 'TalentDevPoints':
        return talent.devPoints;
      case 'NaftaCost':
        return Math.max(0, talent.naftaCost);
      case 'IsTalentBought':
        return true;
      case 'IsAbilityOn':
        return false;
      case 'ActivatedWithinKit':
        return talent === this.talent ? this.activatedInKit() : 0;
      case 'TalentsWithinKit':
        return talent === this.talent ? this.kit()?.talents.length ?? 0 : 0;
      case 'ScrollLevel':
        return 0;
      case 'IsNight':
        return false;
      case 'Scale':
        return 1; // PFAbilityData::GetScale без модификаторов масштаба
      default:
        this.unknown.add(`m${name}`);
        return 0;
    }
  }

  // <cd>9</cd>; если улучшение из билда меняет откат, а текст показан без улучшений — <cd:12>9</cd>
  cooldownMarkup(format) {
    const { talent, state } = this;
    const value = formatValue(this.cooldown(talent, state.refineRate), format);
    const base = formatValue(this.evaluate(talent, state.refineRate, talent.cooldown), format);
    return base === value ? `<cd>${value}</cd>` : `<cd:${base}>${value}</cd>`;
  }

  // Откат: формула видит таланты hero.cooldownHero, даже когда остальной текст — без улучшений
  cooldown(talent, refineRate) {
    if (!this.hero.cooldownHero) return this.evaluate(talent, refineRate, talent.cooldown);
    if (!this.cooldownTooltip) {
      this.cooldownTooltip = new TalentTooltip(this.talent, this.hero.cooldownHero, this.state, this.lang);
      this.cooldownTooltip.others = this.others;
      this.cooldownTooltip.unknown = this.unknown;
    }
    return this.cooldownTooltip.evaluate(talent, refineRate, talent.cooldown);
  }

  evaluate(talent, refineRate, formula, type) {
    if (!formula) return 0;
    if (this.stack.length > MAX_DEPTH) {
      this.unknown.add('рекурсия');
      return 0;
    }
    this.stack.push(formula);
    try {
      return runFormula(formula.src, this.context(talent, refineRate), type || formula.type || 'float');
    } finally {
      this.stack.pop();
    }
  }

  constant(talent, refineRate, name) {
    const formula = talent.consts[name] || ClientData.globals?.consts?.[name];
    if (!formula) {
      this.unknown.add(`c${name}`);
      return 0;
    }
    return this.evaluate(talent, refineRate, formula);
  }

  // TT_Castle_X — «подпорка» старого замка: та же величина, но сумма статов обрезана до 300.
  // Статы билда в лаунчере боевые, поэтому берём константу, которую показывает бой: X_TT или X.
  battleConstant(name) {
    if (!name.startsWith('TT_Castle_')) return name;
    const battle = name.slice('TT_Castle_'.length);
    const known = (id) => !!(this.talent.consts[id] || ClientData.globals?.consts?.[id]);
    return [`${battle}_TT`, battle].find(known) || name;
  }

  // --- Величины от уровня героя ---------------------------------------------------------

  atLevel(level, formula) {
    const previous = this.levelOverride;
    this.levelOverride = level;
    try {
      return this.evaluate(this.talent, this.state.refineRate, formula);
    } finally {
      this.levelOverride = previous;
    }
  }

  // Прибавка за каждый следующий уровень героя, если сама формула растёт с уровнем ровно; иначе 0
  levelStep(formula) {
    if (!this.hero.levelNotes || !formula || !HERO_LEVEL.test(formula.src)) return 0;
    const first = this.atLevel(1, formula);
    const step = this.atLevel(2, formula) - first;
    const average = (this.atLevel(36, formula) - first) / 35;
    return step > 0 && Math.abs(step - average) < 0.01 ? step : 0;
  }

  // «311 Здоровья (+11.1 за каждый следующий уровень героя)»: в замке уровень героя неизвестен,
  // а бой начинается с 1-го. Обработанное значение — talent.level1.X, второй проход его не тронет.
  markLevels(text) {
    if (!text || !this.hero.levelNotes) return text;
    const marked = text.replace(LEVEL_VALUE, (match, name, params, tail) => {
      const step = this.levelStep(this.talent.consts[name]);
      if (!step) return match;
      const plus = `<style:TT_MARK>+${formatValue(step, '1.1')}</style>`;
      const note = this.lang === 'ru' ? `${plus} за каждый следующий уровень героя` : `${plus} for each subsequent hero level`;
      return `<value=talent.level1.${name}${params}>${tail} (${note})`;
    });
    return marked === text ? text : marked.replace(LEVEL_NOTE, '');
  }

  // цена применения стоит в шапке — прибавку пишем строкой в описании
  manaLevelNote() {
    const step = this.levelStep(this.talent.manaCost);
    if (!step) return '';
    const plus = `<style:TT_MARK>${formatValue(step, '1.1')}</style>`;
    return this.lang === 'ru'
      ? `<br>Расход Энергии увеличивается на ${plus} за каждый следующий уровень героя.`
      : `<br>Energy cost increases by ${plus} for each subsequent hero level.`;
  }

  condition(name) {
    const formula = this.talent.conds[name] || ClientData.globals?.conds?.[name] || FALLBACK_CONDS[name];
    if (!formula) return null;
    return !!this.evaluate(this.talent, this.state.refineRate, formula, 'bool');
  }

  // --- Набор талантов (talentKits) ------------------------------------------------------

  kit() {
    return ClientData.globals?.kitByTalent?.get(this.talent.key) || null;
  }

  // сколько талантов набора стоит в билде (в замке игра пишет «собрано N»)
  activatedInKit() {
    const kit = this.kit();
    if (!kit) return 0;
    return kit.talents.filter((key) => {
      const pid = ClientData.pidByKey(key);
      return pid && (pid === this.talent.pid ? this.state.inBuild ?? true : this.hero.hasTalent(pid));
    }).length;
  }

  // --- Значения разметки ----------------------------------------------------------------

  rarityIndex() {
    return RARITY_INDEX[this.talent.rarity] ?? 0;
  }

  cond(path) {
    const t = this.talent;
    if (path.startsWith('talent.if.')) return this.condition(path.slice(10));
    // лаунчер: отмечен ли любой из статов (talent.recommendedAny.15_16_17)
    if (path.startsWith('talent.recommendedAny.')) return path.slice(22).split('_').some((index) => this.hero.isRecommended(Number(index)));
    // сравнение значения из NameMap с числом или другим значением:
    // talent.activatedInKit.greaterOrEqual.2, talent.activatedInKitWithoutSelf.greater.talent.kitCapacity
    const compare = /^(.+?)\.(greaterOrEqual|greater|lessOrEqual|less|equal|notEqual)\.(.+)$/.exec(path);
    if (compare) {
      const value = this.value(compare[1]);
      const limit = /^-?\d+(?:\.\d+)?$/.test(compare[3]) ? Number(compare[3]) : this.value(compare[3]);
      if (typeof value !== 'number' || typeof limit !== 'number') return null;
      return { greaterOrEqual: value >= limit, greater: value > limit, lessOrEqual: value <= limit, less: value < limit, equal: value === limit, notEqual: value !== limit }[compare[2]];
    }
    switch (path) {
      case 'talent.isBought':
        return this.state.bought ?? true;
      case 'talent.spendsLife':
        return !!(t.flags & ABILITYFLAGS_SPENDLIFE);
      case 'talent.isClass':
        return this.rarityIndex() === 0;
      case 'talent.isOrdinary':
        return this.rarityIndex() === 1;
      case 'talent.isGood':
        return this.rarityIndex() === 2;
      case 'talent.isExcellent':
        return this.rarityIndex() === 3;
      case 'talent.isMagnificent':
        return this.rarityIndex() === 4;
      case 'talent.isExclusive':
        return this.rarityIndex() === 5;
      case 'talent.isInKit':
        return !!this.kit();
      case 'talent.isSpecialInKit':
        return !!this.kit() && this.kit().special === t.key;
      case 'talent.isInPack':
      case 'talent.isInGroup':
      case 'talent.mConsumptionBonusPercent':
        return false;
      default:
        return null;
    }
  }

  value(path, params) {
    const t = this.talent;
    if (path.startsWith('talent.const.')) return this.constant(t, this.state.refineRate, this.battleConstant(path.slice(13)));
    if (path.startsWith('talent.level1.')) return this.atLevel(1, t.consts[path.slice(14)]);
    if (path.startsWith('unit.')) return this.heroCall(path.slice(5), []);
    switch (path) {
      case 'talent.cooldown':
        // <cd> — лаунчер пересчитывает откат с бонусами билда
        return this.cooldownMarkup(params?.format);
      case 'talent.manaCost':
        return this.levelStep(t.manaCost) ? this.atLevel(1, t.manaCost) : this.evaluate(t, this.state.refineRate, t.manaCost);
      case 'talent.refineRate':
        return this.state.refineRate;
      case 'talent.rank':
        return (this.state.level ?? 0) + 1;
      case 'talent.devPoints':
        return t.devPoints;
      case 'talent.minLevel':
        return t.minLevel;
      case 'talent.abilityName':
      case 'talent.name':
        return this.name();
      case 'talent.rarityName':
        return ClientData.ui?.rarityNames?.[this.lang]?.[this.rarityIndex()] ?? '';
      case 'talent.kitName':
        return this.kitName();
      case 'talent.activatedInKit':
        return this.kit() ? this.activatedInKit() : null;
      case 'talent.totalInKit':
        return this.kit()?.talents.length ?? null;
      case 'talent.activatedInKitWithoutSelf':
        return this.kit() ? this.activatedInKit() - (this.state.inBuild ?? true ? 1 : 0) : null;
      case 'talent.kitCapacity':
        return this.kit()?.capacity ?? null;
      default:
        return null;
    }
  }

  name() {
    return (this.talent.texts[this.lang]?.name || this.talent.texts.ru?.name || '').trim();
  }

  macros() {
    const texts = this.talent.texts[this.lang] || this.talent.texts.ru;
    return { ...(ClientData.ui?.macros?.[this.lang] || {}), commonDescription: this.markLevels(this.markRecommended(texts.commonDescription || '')) + this.manaLevelNote() };
  }

  // Строка стата без значка рекомендации ($(TTNone) +<значение константы> Хитрости): если константа —
  // бонус к одному из статов с галочкой в лаунчере (Сила, Разум, Проворство, Хитрость, Стойкость,
  // Воля или пара «наибольший из …»), ставим макрос рекомендации этого стата, чтобы галочка
  // показывалась по галочкам статов билда, как у остальных талантов
  markRecommended(text) {
    if (!text || text.indexOf('$(TTNone)') === -1) return text;
    return text.replace(/\$\(TTNone\)(\s*<style:TT_MARK>\s*\+?\s*<value=talent\.const\.(\w+))/g, (match, rest, name) => {
      const mark = this.recommendMarkup(name);
      return mark ? `${mark}${rest}` : match;
    });
  }

  // Значок для бонуса константы: один стат — макрос его рекомендации, пара — макрос пары,
  // несколько статов («ко всем характеристикам») — галочка, если отмечен любой из них
  recommendMarkup(constName) {
    const stats = new Set();
    for (const mod of this.talent.statMods || []) {
      if (mod.variable || String(mod.add?.src || '').replace(/\s+/g, '') !== `c${constName}`) continue;
      const enabled = String(mod.enabled?.src || 'true').replace(/\s+/g, '');
      if (enabled !== 'true') {
        const pair = RECOMMEND_PAIRS.find((item) => item.condition.test(enabled));
        if (pair) return `$(${pair.macro})`;
        continue;
      }
      if (RECOMMEND_MACROS[mod.stat]) stats.add(mod.stat);
    }
    if (!stats.size) return null;
    if (stats.size === 1) return `$(${RECOMMEND_MACROS[[...stats][0]]})`;
    const indices = [...stats].map((stat) => RECOMMEND_STAT_INDEX[stat]).join('_');
    return `<if=talent.recommendedAny.${indices}><image:recommended><else><image:recommendedempty></if>`;
  }

  // Полная подсказка как в игре ($(TThead) … $(TTbottom)) или только описание без шапки
  async html({ withHead = true } = {}) {
    const texts = this.talent.texts[this.lang] || this.talent.texts.ru;
    const macros = this.macros();
    if (!withHead) {
      for (const id of Object.keys(macros)) if (/^TThead|^TTbottom/.test(id)) macros[id] = '';
    }
    const env = this.env();
    const source = substituteMacros(this.markRecommended(texts.description || texts.commonDescription || ''), macros);
    const ui = precompileMarkup(this.castleKitMarkup(source), env, macros);
    await TalentTooltip.preloadImages(ui);
    return renderUiMarkup(ui, env);
  }

  // Из шапки игры берём только строку типа, стоимости и отката, без имени и звёзд.
  kitEffectHeader(head) {
    const row = head?.match(/<if=talent\.if\.TalentActive>[\s\S]*?(?=<if=talent\.isInKit>)/)?.[0];
    return row ? row.trim() + '<br><br:50>' : '';
  }

  // У наборов с порогами эффект основного таланта идёт перед первой линией,
  // личные статы — отдельным блоком. Сам набор бывает макросом или частью описания.
  withMainEffect(block, description, macros) {
    const line = block.indexOf('$(TTlineSpecial)');
    if (line < 0) {
      // У некоторых наборов эффект следует сразу за счётчиком без строки типа.
      return block.replace(/(<value=talent\.totalInKit>\)<br><br:5>)/, '$1' + this.kitEffectHeader(macros.TThead));
    }
    const first = description.split('$(TTline)', 1)[0].replace(/\$\(TThead\w*\)/g, '').trim();
    if (!first || /\$\(TT(?:Recommended\w*|None)\)/.test(first)) return block;
    const effect = first.replace(/\$\(commonDescription\)/g, () => macros.commonDescription || '');
    if (/\$\(TT(?:Kit|RedSet)|talent\.kitName/.test(effect)) return block;
    const header = this.kitEffectHeader(macros.TThead);
    const title = block.slice(0, line).trim();
    const prefix = header ? title.split('<br>', 1)[0] : title;
    return prefix + '<br>' + header + effect + block.slice(line);
  }

  // Блок набора, как в подсказке игры: название набора, «собрано N», бонусы за 2/3/4 таланта.
  // В макросах TTKit название бывает задано прямо в тексте вместо talent.kitName.
  async kitHtml({ previewUpgrades = false } = {}) {
    if (!this.kit()) return null;
    const texts = this.talent.texts[this.lang] || this.talent.texts.ru;
    const macros = this.macros();
    const source = `${texts.description || ''}\n${texts.commonDescription || ''}`;
    // шапка $(TThead) тоже упоминает kitName (особый талант набора), а commonDescription —
    // собственный текст таланта: блоком набора их не считаем
    const id = [...source.matchAll(/\$\(([A-Za-z0-9_]+)\)/g)]
      .map((m) => m[1])
      .find((name) => name !== 'commonDescription' && !/^TT(head|bottom|line)/i.test(name)
        && macros[name] && (name.startsWith('TTKit') || /talent\.kitName/.test(macros[name])));
    const env = this.env();
    // блок набора; нет его — описание таланта без шапки
    const head = macros.TThead;
    let description = texts.description || texts.commonDescription || '';
    // В бою у улучшаемых сетов другой текст эффекта. Счётчик оставляем из замка.
    if (previewUpgrades && !id && description.includes('talent.activatedInKitWithoutSelf') && macros.commonDescription?.includes('<session>')) {
      macros.commonDescription = macros.commonDescription.replace(/<castle>[\s\S]*?<\/castle>/g, '').replace(/<\/?session>/g, '');
    }
    // У «Истощающего касания» заголовок и бонусы набора записаны прямо после личных статов.
    const inlineKit = description.match(/\$\(TTline\)\s*(<style:TT_MARK><value=talent\.kitName>[\s\S]*?\$\(TTlineSpecial\)[\s\S]*)/);
    const block = id ? macros[id] : inlineKit?.[1];
    if (block) description = this.withMainEffect(block, description, macros);
    for (const name of Object.keys(macros)) if (/^TThead|^TTbottom/.test(name)) macros[name] = '';
    // Личные статы могут занимать несколько строк между разделителями или идти в конце.
    if (!block) {
      description = description.replace(/\$\(TTline\)([\s\S]*?)(?=\$\(TTline(?:Special)?\)|$)/g, (section, body) =>
        /\$\(TT(?:Recommended\w*|None)\)/.test(body) ? '' : section);
    }
    const kitSource = substituteMacros(this.markRecommended(description), macros);
    let ui = precompileMarkup(this.castleKitMarkup(kitSource), env, macros);
    // название набора сверху; «N/M» в билде — если текст сам не пишет «Название (собрано N)».
    // Блок набора с названием (красные наборы) заголовка не требует; у части наборов название
    // в блоке только для боя (<session>) — тогда заголовок нужен
    const hasTiers = block?.includes('$(TTlineSpecial)');
    const hasCounter = hasTiers && block.includes('<value=talent.activatedInKit>');
    const shown = hasCounter || (block && ui.replace(/<[^>]*>/g, ' ').includes(this.kitName()));
    if (!block || !shown) {
      const count = shown ? '' : '<space:2>(<value=talent.activatedInKit>/<value=talent.totalInKit>)';
      const typeRow = hasTiers ? '' : this.kitEffectHeader(head);
      ui = precompileMarkup(`<atom><style:TT_MARK><value=talent.kitName></style>${count}</atom><br><br:50>${typeRow}`, env, macros) + ui;
    }
    await TalentTooltip.preloadImages(ui);
    return renderUiMarkup(ui, env);
  }

  // Бонусы набора «N талантов» в замке. Часть наборов (Опытный воин и др.) подсвечивает их в
  // <castle> по числу собранных: заголовок TT_MARK или TT_BodyLight, текст бонуса гаснет
  // (TT_Body_Disable), между уровнями пустая строка. У остальных (Горячее время, Божественный
  // потенциал, V1–V6 …) подсветка есть только для боя — <session><if=talent.if.BonusNActive>, —
  // и лаунчер её прячет: заголовки белые, всё вплотную. Для них условие боя заменяем на
  // «собрано ≥ N» (в бою BonusNActive — то же самое), и вид тот же, что у Опытного воина.
  castleKitMarkup(text) {
    if (!text) return text;
    text = this.markLevels(text);
    // В счётчике улучшений пробелы по обе стороны дроби, в заголовке набора — без пробелов.
    text = text.replace(/(<value=talent\.activatedInKitWithoutSelf>)\s*\/\s*(?=<value=)/g, '$1 / ');
    if (/<castle>\s*<if=talent\.activatedInKit/.test(text) || !/talent\.if\.Bonus/i.test(text)) return text;
    const bonus = /<if=talent\.if\.Bonus(?:(\d+)Active|Active(\d+))>/i;
    let out = text
      // пустая строка между уровнями, как <br><br:5><castle><br></castle> у Опытного воина
      .replace(/<br><br:5>(?=\s*<session>\s*<if=talent\.if\.Bonus)/gi, '<br><br:5><br>')
      .replace(/<session>(\s*<if=talent\.if\.Bonus[^>]*>[\s\S]*?<\/if>\s*)<\/session>/gi, (match, body) => {
        const m = bonus.exec(body);
        return m ? body.replace(bonus, `<if=talent.activatedInKit.greaterOrEqual.${m[1] || m[2]}>`) : match;
      });
    // «(активировано N)» только для боя — в замке «(собрано N)», как у остальных наборов
    if (!/<castle>\s*\(/.test(out)) {
      const collected = this.lang === 'ru' ? 'собрано' : 'collected';
      out = out.replace(/(<session>\s*\([^<]*<\/session>)/, `$1<castle>(${collected}</castle>`);
    }
    return out;
  }

  // название набора; у наборов с заглушкой вместо названия — имя таланта
  kitName() {
    const kit = this.kit();
    if (!kit) return null;
    return kit.named ? kit.name[this.lang] || kit.name.ru : this.name();
  }

  env() {
    return {
      cond: (path) => this.cond(path),
      value: (path, params) => this.value(path, params),
      styleClass: (name) => `pw-tt-s pw-tt-s-${String(name).replace(/[^\w-]/g, '_')}`,
      image: (name) => TalentTooltip.imageHtml(name),
    };
  }

  // --- Картинки и стили -----------------------------------------------------------------

  static async preloadImages(markup) {
    const names = new Set();
    for (const m of markup.matchAll(/<image:([^\s>]+)/g)) names.add(m[1]);
    await Promise.all([...names].map((name) => TalentTooltip.image(name)));
  }

  static image(name) {
    if (!TalentTooltip.images.has(name)) {
      const promise = (async () => {
        const source = await ClientData.imageSource(name);
        if (!source) return null;
        const bytes = await ClientData.fs.read(source.key);
        if (!bytes) return null;
        return { url: ddsToDataUrl(bytes, source.crop), width: source.width, height: source.height, slice: source.slice };
      })().catch((error) => {
        console.warn(`TalentTooltip: картинка ${name}`, error);
        return null;
      });
      promise.then((result) => (promise.result = result));
      TalentTooltip.images.set(name, promise);
    }
    return TalentTooltip.images.get(name);
  }

  static imageHtml(name) {
    const result = TalentTooltip.images.get(name)?.result;
    if (!result) return '';
    // звёзды заточки — все одной высоты и на 30% меньше остальных картинок
    const scale = /^TTstar/i.test(name) ? 0.7 : 1;
    const height = result.height ? `${((result.height / 16) * scale).toFixed(3)}em` : '1.2em';
    return `<img class="pw-tt-img" alt="" src="${result.url}" style="height:${height}">`;
  }

  // Прогрев при старте лаунчера: стили, шрифт, рамка, картинки макросов подсказок, все таланты
  static async warmUp() {
    if (!ClientData.ready) return;
    await TalentTooltip.installStyles();
    const macros = Object.values(ClientData.ui?.macros || {}).flatMap((list) => Object.values(list));
    await TalentTooltip.preloadImages(macros.join('\n'));
    await ClientData.warmUp();
  }

  // CSS стилей шрифтов игры (UIRoot fontStyles), шрифт и фон подсказки — один раз
  static async installStyles() {
    if (TalentTooltip.stylesInstalled || typeof document === 'undefined') return;
    TalentTooltip.stylesInstalled = true;
    const rgba = (c) => `rgba(${c[0]},${c[1]},${c[2]},${c[3]})`;
    let css = '';
    for (const [name, style] of Object.entries(ClientData.ui?.fonts || {})) {
      const rules = [];
      if (style.color) rules.push(`color:${rgba(style.color)}`);
      if (style.outline) {
        const o = rgba(style.outline);
        rules.push(`text-shadow:1px 0 ${o},-1px 0 ${o},0 1px ${o},0 -1px ${o},1px 1px ${o},-1px -1px ${o}`);
      }
      if (style.size && style.size !== 10) rules.push(`font-size:${(style.size / 10).toFixed(2)}em`);
      if (style.bold) rules.push('font-weight:bold');
      if (style.italic) rules.push('font-style:italic');
      // специфичность выше общих правил панели описания (.build-description … span)
      const cls = `pw-tt-s-${name.replace(/[^\w-]/g, '_')}`;
      css += `.pw-tt span.pw-tt-s.${cls},.build-description .pw-tt span.pw-tt-s.${cls}{${rules.join(';')}}\n`;
    }
    try {
      const font = await ClientData.fs.read('UI/Fonts/DejaVu_book/DejaVuLGCSans.ttf');
      if (font && typeof FontFace !== 'undefined') {
        const face = new FontFace('PW Tooltip', font.buffer.slice(font.byteOffset, font.byteOffset + font.byteLength));
        await face.load();
        document.fonts.add(face);
      }
    } catch (error) {
      console.warn('TalentTooltip: шрифт подсказок игры не загружен', error);
    }
    try {
      // рамка подсказок боя (материал tooltip_base, Screens/Tooltips/Simple): сине-серый фон 83%, края 5 px.
      // Tooltip_Back.dds — рамка лобби (чёрный фон), в лаунчере выходило слишком темно
      const bytes = await ClientData.fs.read('UI/Styles/ASSETS_UI/tooltip/Tooltip_frame.dds');
      if (bytes) {
        const url = ddsToDataUrl(bytes);
        css += `:root{--pw-tt-frame:url(${url})}\n:root .pw-tt.pw-tt-frame{background:none}\n`;
      }
    } catch (error) {
      console.warn('TalentTooltip: фон подсказки игры не загружен', error);
    }
    const element = document.createElement('style');
    element.id = 'pw-client-tooltip-styles';
    element.textContent = css;
    document.head.append(element);
  }

  static escape(text) {
    return escapeHtml(text);
  }
}
