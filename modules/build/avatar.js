import { abilityScale } from '../clientData/formula.js';
import { avatarTexts } from './avatarTexts.js';

// Как в AvatarProfiles.h и AvatarText23.h. Это только просмотр в замке.
// Состояние Аватара (-881) общее для всех стихий.
export const elements = ['Earth', 'Water', 'Air', 'Fire'];
const elementNames = { Earth: 'Земля', Water: 'Вода', Air: 'Воздух', Fire: 'Огонь' };
const elementLabel = (element, lang) => lang === 'en' ? element : elementNames[element];

export function colorElementHeadings(description, lang) {
  // Меняем только название в начале блока, сохраняя разметку и числа эффекта.
  return description.replace(/(\$\(TTline\)\s*)([^\s<]+)/gu, (match, line, word) => {
    const element = elements.find(key => elementLabel(key, lang) === word);
    return element ? `${line}<style:Avatar${element}>${word}</style>` : match;
  });
}

const slots = new Map([
  [-872, ['0']], [-873, ['1', '2']], [-874, ['2', '3']],
  [-875, ['1u', '_A1u']], [-876, ['2u', '_A2u']], [-877, ['3', '4']],
  [-878, ['4', '5']], [-879, ['3u', '_A3u']], [-880, ['4u', '_A4_2u']],
]);

export function avatarIcon(id, element) {
  const icon = slots.get(Number(id))?.[0];
  if (!element || !icon) return null;
  const suffix = element === 'Air' ? icon.replace('4', '4Alt') : icon;
  return 'content/htalents/avatar/' + element + suffix + '.webp';
}

export function cycleElement(ed, node) {
  if (ed.heroId !== 69 || Number(node?.dataset.id) !== -872) return false;
  ed.avatarElement = elements[(elements.indexOf(ed.avatarElement) + 1) % elements.length];
  const update = (item) => {
    const url = avatarIcon(item.dataset.id, ed.avatarElement);
    if (!url) return;
    item.dataset.url = url;
    item.style.backgroundImage = 'url("' + url + '")';
  };
  for (const id of slots.keys()) {
    const item = ed.nodes.get(id);
    if (item) update(item);
  }
  ed.activeBarView.querySelectorAll('.build-talent-item').forEach(update);
  ed.tooltip.showTalent(node, ed.talents.get(-872));
  return true;
}

// Коэффициенты из AvatarBalance23.h, в порядке умений 1–4.
const budgets = {
  Earth: [[64, 370], [105, 600], [100, 680], [124, 930]],
  Water: [[72, 480], [105, 798], [85, 590], [9, 59]],
  Air: [[51, 305], [64, 400], [78, 545], [3, 23]],
  Fire: [[8, 50], [50, 330], [75, 530], [12, 90]],
};

function values(element, key, hero, scaling) {
  const strength = hero.stat('Strength');
  const intellect = hero.stat('Intellect');
  const lashes = element === 'Water' && key === 3;
  const stat = lashes ? Math.max(strength, intellect) : ['Earth', 'Air'].includes(element) ? strength : intellect;
  const up = key >= 4 && hero.hasUpgrade(key === 4 ? 'Avatar_A3u' : 'Avatar_A4_2u');
  const scale = ([lo, hi]) => Math.round(abilityScale(scaling, true, 0, stat, lo, hi) * (up ? 1.2 : 1));
  const base = scale(budgets[element][key - 2]);
  // Кристальная призма увеличивает дальность рывка, фронта и борозды.
  // У валуна проверка цели использует фиксированную RockCastRange38.
  const prism = ['G787', 'G788', 'G789', 'G790', 'G791'].filter(pid => hero.hasUpgrade(pid)).length;
  const scaleRange = 1 + 0.05 * Math.min(prism, 3);
  const range = element === 'Air' ? (key === 2 ? 12 : 16) * scaleRange : key === 2 ? 14 * scaleRange : 14;
  const result = { AvValue: base, AvRange: range };
  if (lashes) Object.assign(result, { AvValue: base / 3, AvHeal: base / 2 });
  if (element === 'Earth' && key === 4) result.AvOther = base / 3;
  if (element === 'Earth' && key === 5) result.AvOther = Math.round(base * 0.4);
  if (element === 'Air' && key === 3) result.AvOther = base * 1.5;
  if (element === 'Air' && key === 5) result.AvOther = base * 0.3;
  if (element === 'Fire' && key === 4) result.AvOther = scale([70, 460]);
  if (element === 'Fire' && key === 5) result.AvValue = base * 0.7;
  return result;
}

export function avatarText(id, element, lang, hero, scaling, textref) {
  const slot = slots.get(Number(id));
  if (!slot || !element) return null;
  const en = lang === 'en';
  if (!slot[1]) {
    const label = elementLabel(element, lang);
    if (!elements.includes(element)) return null;
    const hint = en ? ' · Right-click to switch elements' : ' · ПКМ для смены стихии';
    return { label, hint, style: 'Avatar' + element };
  }
  const stem = element + slot[1] + (element === 'Air' && slot[1] === '5' ? 'Alt' : '');
  const [fallbackName, fallbackText] = avatarTexts[stem][en ? 1 : 0];
  const fallback = [fallbackName, fallbackText.replace(/<if=talent\.if\.(Avatar_\w+)>(.*?)<\/if>/gs, (_, pid, body) => {
    const [learned, base = ''] = body.split('<else>');
    return hero.hasUpgrade(pid) ? learned : base;
  })];
  const format = (name, text) => {
    const args = Number(slot[1]) ? values(element, Number(slot[1]), hero, scaling) : {};
    const commonDescription = text.replace(/\$\((Av\w+)\)/g, (_, key) => {
      const n = String(Math.round(args[key] * 10) / 10);
      return en ? n : n.replace('.', ',');
    });
    return { name, commonDescription };
  };
  if (!textref) return format(...fallback);
  const path = '/Items/Talents/Class/Avatar/Stances/' + stem + '.TALENT_';
  return Promise.all(['name', 'commonDescription'].map(async (key, i) =>
    (await textref(path + key + '.txt', lang).catch(() => null))?.trim() || fallback[i]
  )).then(([name, text]) => format(name, text));
}
