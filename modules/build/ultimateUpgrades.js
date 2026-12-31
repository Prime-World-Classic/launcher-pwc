// Зависимости улучшений ульт берутся из TALENT.xdb уже прочитанного клиентом.
import { ClientData } from '../clientData/clientData.js';
import { levelOfSlot } from './grid.js';
import { conflictSlots, isMainTalent } from './talents.js';

const classData = (talent) => Number(talent?.id) < 0 ? ClientData.loaded.get(Number(talent.id)) : null;
const ultimateKey = (talent) => {
  const data = classData(talent);
  return data?.isUltimate ? data.key : null;
};
function upgradeParent(talent) {
  const data = classData(talent);
  return data && !data.isUltimate && data.prerequisiteKeys?.length === 1 ? data.prerequisiteKeys[0] : null;
}

// Меняем только переданную копию поля. Снятие улучшения не влечёт снятие его ульты.
export function detachUltimateUpgrades(body, removed, heroId) {
  const ultimates = new Set(removed.map(ultimateKey).filter(Boolean));
  const detached = [];
  if (!ultimates.size) return detached;
  body.forEach((talent, slot) => {
    if (ultimates.has(upgradeParent(talent)) && !isMainTalent(heroId, talent)) {
      detached.push({ slot, talent });
      body[slot] = null;
    }
  });
  return detached;
}

function conflicts(a, b) {
  return conflictSlots(a, [b]).length > 0 || conflictSlots(b, [a]).length > 0;
}

// Возвращаем соответствующее улучшение в тот же слот, только если его можно
// однозначно определить по ряду. Ничего не добавляем в другие свободные слоты.
export function replaceUltimateUpgrades(body, detached, ultimate, catalog, heroId) {
  const key = ultimateKey(ultimate);
  if (!detached.length || !key) return [];
  const installed = new Set(body.filter(Boolean).map((talent) => Number(talent.id)));
  const upgrades = [...catalog.values()].filter((talent) => upgradeParent(talent) === key &&
    !installed.has(Number(talent.id)) && !isMainTalent(heroId, talent) &&
    !body.some((other) => other && conflicts(talent, other)));
  const choices = [];
  for (const removed of detached) {
    const row = levelOfSlot(removed.slot);
    if (detached.some((other) => other !== removed && levelOfSlot(other.slot) === row)) continue;
    const matches = upgrades.filter((talent) => Number(talent.level) === row);
    if (matches.length === 1) choices.push({ slot: removed.slot, talent: matches[0] });
  }
  // Две подходящие замены могут конфликтовать друг с другом. Не выбираем одну
  // из них произвольно: оставляем такие слоты пустыми.
  const safe = choices.filter((choice) => !choices.some((other) => other !== choice && conflicts(other.talent, choice.talent)));
  for (const { slot, talent } of safe) body[slot] = talent;
  return safe;
}

// Талант в слот вместе с апом ульты: снятая ульта уводит свой ап, новая приводит свой в тот же
// слот. Общее для окна билда и тамбура. Ответ — новое поле, снятые и поставленные апы;
// null — талант конфликтует с тем, что осталось на поле.
export function placeWithUpgrades(current, talent, slot, catalog, heroId) {
  const replaced = current[slot];
  const body = current.slice();
  body[slot] = talent;
  const detached = replaced && Number(replaced.id) !== Number(talent.id)
    ? detachUltimateUpgrades(body, [replaced], heroId)
    : [];
  // Проверяем будущее поле. Ап старой ульты уже снят, но чужие
  // конфликтующие таланты остаются и по-прежнему блокируют установку.
  const blocked = conflictSlots(talent, body).some((other) => other !== slot) ||
    (detached.length > 0 && body.some((other, index) => other && index !== slot && conflictSlots(other, [talent]).length));
  if (blocked) return null;
  const upgrades = replaceUltimateUpgrades(body, detached, talent, catalog, heroId);
  return { body, detached, upgrades };
}
