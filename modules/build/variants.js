import { ClientData } from '../clientData/clientData.js';

// Варианты таланта из данных игры (Talent.variants): иконка, имя и описание по индексу варианта.
// В бою индекс задаёт формула variantIndex (например, текущая стихия героя), в замке его
// листают правой кнопкой мыши по любому таланту с вариантами. Индекс общий для всех талантов окна.
// Ничего не знает о конкретных героях: всё берётся из данных игры.

// /UI/Styles/Icons/Heroes/<Герой>/.../<Имя>.ITEX -> content/htalents/<герой>/<Имя>.webp
export function variantIcon(image) {
  const match = /\/Heroes\/([^/]+)\/(?:.*\/)?([^/]+)\.ITEX$/i.exec(image || '');
  return match ? `content/htalents/${match[1].toLowerCase()}/${match[2]}.webp` : null;
}

export function variantOf(ed, id) {
  const list = ed.variants?.get(Number(id));
  return list ? list[(ed.variantIndex || 0) % list.length] : null;
}

// Автоатака текущего варианта: { physical, statByType }. null — варианты её не меняют.
export function variantAttack(ed) {
  for (const list of ed.variants?.values() || []) {
    if (!list.some((variant) => variant.attack)) continue;
    return list[(ed.variantIndex || 0) % list.length].attack ?? ed.heroAttack ?? null;
  }
  return null;
}

// Прибавка текущего варианта к дальности автоатаки: { add, mult } или null.
export function variantRange(ed) {
  for (const list of ed.variants?.values() || []) {
    if (list.some((variant) => variant.range)) return list[(ed.variantIndex || 0) % list.length].range ?? null;
  }
  return null;
}

function updateIcon(ed, item) {
  const url = variantIcon(variantOf(ed, item?.dataset?.id)?.image);
  if (!url) return;
  item.dataset.url = url;
  Object.assign(item.style, { backgroundImage: `url("${url}")`, opacity: 1 });
}

export function applyVariantIcons(ed) {
  for (const node of ed.nodes.values()) updateIcon(ed, node);
  ed.activeBarView?.querySelectorAll('.build-talent-item').forEach((item) => updateIcon(ed, item));
}

// Таланты окна с вариантами (после загрузки данных игры для поля и библиотеки).
export async function loadVariants(ed) {
  if (!ClientData.ready) return;
  const found = new Map();
  await Promise.all([...ed.talents.keys()].map(async (id) => {
    if (!ClientData.hasTalent(id)) return;
    const talent = await ClientData.talent(id);
    if (talent?.variants?.length) found.set(Number(id), talent.variants);
  }));
  if (!ed.alive || !found.size) return;
  ed.heroAttack = (await ClientData.hero(ed.heroId))?.attack;
  if (!ed.alive) return;
  ed.variants = found;
  ed.heroPanel?.update();
  applyVariantIcons(ed);
}

// ПКМ по таланту с вариантами — следующий вариант у всех талантов окна.
export function cycleVariant(ed, node) {
  const id = Number(node?.dataset?.id);
  const list = ed.variants?.get(id);
  if (!list) return false;
  ed.variantIndex = ((ed.variantIndex || 0) + 1) % list.length;
  applyVariantIcons(ed);
  ed.heroPanel?.update();
  const talent = ed.talents.get(id);
  if (talent) ed.tooltip.showTalent(node, talent);
  return true;
}
