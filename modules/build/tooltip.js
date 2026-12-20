// Панель описания таланта и сета. Есть данные игры — подсказка как в клиенте (BuildClientTooltip),
// нет — прежняя из lang/talent_data с подстановкой чисел от статов героя. В обеих откат
// (<cd>) пересчитывается по снижению отката героя и бонусам сетов.

import { avatarText } from './avatar.js';
import { Lang } from '../lang.js';
import { BuildClientTooltip } from '../buildClientTooltip.js';
import { uiIcon } from '../uiIcon.js';
import { Sets } from './sets.js';
import { REFINE_BY_RARITY, refineBonus, statWithRefine, isConditionalStatKey } from './talents.js';
import { TALENT_COOLDOWN_PCT_MAX } from './stats.js';

const RARITY_RGB = { 1: '17,105,237', 2: '205,0,205', 3: '237,129,5', 4: '170,20,44' };

// составные «от статов» в params старых описаний
const PARAM_MAX = { sr_max: ['sila', 'razum'], sv_max: ['stoikost', 'volia'], ph_max: ['provorstvo', 'hitrost'], hr_max: ['hitrost', 'razum'], hpmp_max: ['hp', 'mp'] };
const PARAM_SUM = { sr_sum: ['sila', 'razum'], ph_sum: ['provorstvo', 'hitrost'], sv_sum: ['stoikost', 'volia'], hpmp_sum: ['hp', 'mp'] };
const STAT_ROWS = new Set(['hp', 'mp', 'speed', 'regenhp', 'regenmp', 'krajahp', 'krajamp', 'talentCdPct', 'sila', 'razum', 'provorstvo', 'hitrost', 'stoikost', 'volia', 'damage', 'critProb', 'attackSpeed', 'punching', 'protectionBody', 'protectionSpirit']);

const formatNumber = (value) => {
  const text = value.toFixed(1);
  return text.endsWith('.0') ? text.slice(0, -2) : text;
};

export class Tooltip {
  constructor(ed) {
    this.ed = ed;
    this.view = document.createElement('div');
    this.view.className = 'build-description';
    this.view.style.display = 'none';
    this.view.onmouseover = () => this.hide();
    this.token = 0;
    this.anchor = null; // талант, чья подсказка показана
    this.pinnedSet = null;
    this.shiftHeld = false;
    const setShift = (held) => {
      if (held === this.shiftHeld) return;
      this.shiftHeld = held;
      if (this.pinnedSet) this.refresh();
    };
    ed.listen(window, 'keydown', (event) => {
      if (event.key === 'Shift') setShift(true);
    });
    ed.listen(window, 'keyup', (event) => {
      if (event.key === 'Shift') setShift(event.shiftKey);
    });
    ed.listen(window, 'blur', () => setShift(false));
    ed.listen(window, 'mouseover', (event) => setShift(event.shiftKey));
    document.body.append(this.view);
  }

  get shown() {
    return this.view.style.display !== 'none';
  }

  hide() {
    this.token++;
    this.anchor = null;
    this.pinnedSet = null;
    this.consumableAnchor = null;
    this.view.style.display = 'none';
  }

  destroy() {
    this.hide();
    this.view.remove();
  }

  render(html, rect, { talent = null, client = false } = {}) {
    this.view.innerHTML = html || '';
    this.view.classList.toggle('build-description--client', client);
    this.view.style.display = 'block';
    if (talent && !client) this.applyParams(talent);
    this.applyCooldown(talent);
    this.place(rect);
    requestAnimationFrame(() => this.place(rect));
    for (const img of this.view.querySelectorAll('img')) {
      if (!img.complete) img.addEventListener('load', () => this.place(rect), { once: true });
    }
  }

  // Справа от иконки; не влезает — слева; узкое окно, не влезает и там — под иконкой (или над ней),
  // прижав к краю окна: подсказка не должна накрывать иконку (наведение на неё подсказку прячет)
  place(rect) {
    if (!this.view.isConnected || !rect) return;
    const gap = 8;
    // мерить с left 0: у fixed-элемента ширина ужимается до места справа от left
    Object.assign(this.view.style, { zIndex: 9999, position: 'fixed', left: '0px' });
    const width = this.view.offsetWidth;
    const height = this.view.offsetHeight;
    const fitTop = (top) => Math.max(0, Math.min(top, window.innerHeight - height));
    let left = rect.right + gap;
    let top = fitTop(rect.top);
    if (left + width > window.innerWidth) {
      const before = rect.left - gap - width;
      if (before >= 0) left = before;
      else {
        left = Math.max(0, Math.min(rect.left, window.innerWidth - width));
        const below = rect.bottom + gap;
        const above = rect.top - gap - height;
        top = below + height <= window.innerHeight ? below : above >= 0 ? above : fitTop(below);
      }
    }
    this.view.style.left = `${left}px`;
    this.view.style.top = `${top}px`;
  }

  // Подсказка таланта под элементом
  showTalent(element, talent) {
    const rect = element.getBoundingClientRect();
    const token = ++this.token;
    this.anchor = element;
    this.pinnedSet = null;
    if (BuildClientTooltip.available(talent.id)) {
      const initToken = this.ed.token;
      BuildClientTooltip.render(this.ed.clientHost, talent, { element: this.ed.avatarElement })
        .catch((error) => {
          console.warn(`Подсказка таланта ${talent.id} из данных игры не построена`, error);
          return null;
        })
        .then((html) => {
          // пока строилась: увели курсор, сменили героя/билд или иконка ушла со страницы
          if (token !== this.token || initToken !== this.ed.token || !element.isConnected) return;
          if (html) this.render(html, rect, { talent: { id: talent.id }, client: true });
          else this.render(this.legacyTalentHtml(talent), rect, { talent });
        });
      return;
    }
    this.render(this.legacyTalentHtml(talent), rect, { talent });
  }

  // Подсказка расходника (имя из CONSUMABLES): из данных игры, как на панели боя (short) или в
  // магазине; без данных игры — название и описание из lang (consumable_<имя>_name/_description)
  showConsumable(element, name, { short = false } = {}) {
    const rect = element.getBoundingClientRect();
    const token = ++this.token;
    this.anchor = null;
    this.pinnedSet = null;
    this.consumableAnchor = element;
    const initToken = this.ed.token;
    const legacy = () => `<b>${Lang.text(`consumable_${name}_name`)}</b><div>${Lang.text(`consumable_${name}_description`)}</div>`;
    BuildClientTooltip.renderConsumable(this.ed.clientHost, name, { short })
      .catch((error) => {
        console.warn(`Подсказка расходника ${name} из данных игры не построена`, error);
        return null;
      })
      .then((html) => {
        if (token !== this.token || initToken !== this.ed.token || !element.isConnected) return;
        this.render(html || legacy(), rect, { client: !!html });
      });
  }

  // спрятать подсказку, если она — расходника
  hideConsumable() {
    if (this.consumableAnchor) {
      this.consumableAnchor = null;
      if (!this.anchor && !this.pinnedSet) this.hide();
    }
  }

  legacyTalentHtml(talent) {
    const prefix = talent.id < 0 ? 'htalent_' : 'talent_';
    const nameKey = `${prefix}${Math.abs(talent.id)}_name`;
    const descriptionKey = `${prefix}${Math.abs(talent.id)}_description`;
    const stance = this.ed.avatarElement && avatarText(talent.id, this.ed.avatarElement,
      BuildClientTooltip.lang(), BuildClientTooltip.heroModel(this.ed.clientHost), { damageScaleStatRight: 258 });
    const name = stance?.name || Lang.text(nameKey);
    let description = stance?.hint ? `<strong class="pw-tt-s-${stance.style}">${stance.label}</strong>${stance.hint}<br>` + Lang.text(descriptionKey)
      : stance?.commonDescription || Lang.text(descriptionKey);
    if (stance?.commonDescription) {
      description = description
        .replace(/\$\(TTline\)/g, '<hr class="avatar-state-rule">')
        .replace(/<style:TT_AvatarState>(.*)<\/style>$/s, '<strong class="avatar-state-legacy">$1</strong>')
        .replace(/<style:TT_MARK>/g, '<b>').replace(/<\/style>/g, '</b>')
        .replace(/<\/?atom>|<image:[^>]*>/g, '');
    } else if (Number(talent.id) === -881 && description !== descriptionKey) {
      description = '<strong class="avatar-state-legacy">' + description + '</strong>';
    }
    if (name === nameKey || description === descriptionKey) {
      return `<b>Талант #${talent.id}</b><div>Информация отсутствует. Сообщите пожалуйста об этом в отдельную тему Telegram сообщества Prime World Classic.</div><span>+1000 Уважение</span>`;
    }
    const rarity = [1, 2, 3, 4].includes(talent.rarity) ? talent.rarity : 0;
    let stats = '';
    for (const key in talent.stats || {}) {
      if (isConditionalStatKey(key)) continue;
      const value = Math.floor(statWithRefine(talent, key) * 10.0) / 10.0;
      if (key.startsWith('speedtal')) stats += Math.abs(value) < 1e-9 ? `0 ${Lang.text(key)}<br>` : `-${Math.abs(value)} ${Lang.text(key)}<br>`;
      else stats += `+${value} ${Lang.text(key)}<br>`;
    }
    // звёзды заточки: по пять, чередуя золотые и оранжевые
    const refine = REFINE_BY_RARITY[rarity || 4];
    const size = window.innerHeight * 0.015;
    const star = (i) => `<img src="content/icons/${Math.floor(i / 5) % 2 ? 'starOrange27' : 'starGold'}.webp" width=${size} height=${size}>`;
    const stars = refine > 15 ? `${refine}${star(5)}` : Array.from({ length: refine }, (_, i) => star(i)).join('');
    const classTalent = rarity ? '' : `${Lang.text('classTalent')}<br>`;
    return `<b style="color:rgb(${RARITY_RGB[rarity] || ''})">${name}</b><div><b>${classTalent}</b>${stars} <br><br> ${description} </div><span>${stats}</span>`;
  }

  // Подсказка сета у его иконки: набор игры с главным талантом или описание главного таланта
  showSet(set, element, mode) {
    const token = ++this.token;
    this.anchor = null;
    this.pinnedSet = { set, element, mode };
    const rect = element.getBoundingClientRect();
    const icons = set.ids
      .map((id) => `<img class="build-set-desc-icon${this.ed.inBuild(id) ? ' is-in-build' : ''}" src="content/talents/${id}.webp">`)
      .join('');
    const lmb = Lang.text(mode === 2 ? 'setHintLmbMode2' : mode === 3 ? 'setHintLmbMode3' : 'setHintLmb');
    const rmb = Lang.text(mode === 3 ? 'setHintRmbMode3' : 'setHintRmb');
    const footer = (withShift = false) => {
      const shift = withShift ? `<div>${Lang.text('setHintShift')}</div>` : '';
      return `<div class="build-set-desc-icons">${icons}</div><div class="build-set-desc-hints"><div>${lmb}</div><div>${rmb}</div>${shift}</div>`;
    };
    const main = set.mainId != null ? this.ed.talents.get(Number(set.mainId)) || { id: set.mainId } : null;
    const legacy = () => {
      const absId = Math.abs(set.mainId);
      const desc = set.mainId != null
        ? `<div class="build-set-main-desc"><b>${Lang.text(`talent_${absId}_name`)}</b><br><br>${Lang.text(`talent_${absId}_description`)}</div>`
        : '';
      this.render(desc + footer(), rect, { talent: this.ed.talents.get(Number(set.mainId)) || null });
    };
    if (!main || !BuildClientTooltip.available(main.id)) return legacy();
    const initToken = this.ed.token;
    BuildClientTooltip.renderSet(this.ed.clientHost, main, { previewUpgrades: this.shiftHeld })
      .then(async (setHtml) => ({
        html: setHtml || await BuildClientTooltip.render(this.ed.clientHost, main, { frame: false }),
        withShift: Boolean(setHtml),
      }))
      .catch(() => ({}))
      .then(({ html, withShift }) => {
        if (token !== this.token || initToken !== this.ed.token || !element.isConnected) return;
        if (!html) return legacy();
        this.render(`<div class="pw-tt pw-tt-frame pw-tt-set">${html}${BuildClientTooltip.separatorHtml()}${footer(withShift)}</div>`, rect, {
          talent: { id: main.id },
          client: true,
        });
      });
  }

  // Обновляем и ожидающую ответа подсказку сета, чтобы не показать устаревший текст.
  refresh() {
    if (this.pinnedSet) {
      const { set, element, mode } = this.pinnedSet;
      if (element.isConnected) this.showSet(set, element, mode);
      else this.hide();
      return;
    }
    const element = this.anchor;
    if (!this.shown || !element?.isConnected) return;
    const talent = this.ed.talents.get(Number(element.dataset.id));
    if (talent) this.showTalent(element, talent);
  }

  // Старые описания: «%s» по очереди заменяются числами из params таланта —
  // «min,max,стат» (заточка) или «?,min,max,?,стат» (от стата героя)
  applyParams(talent) {
    const params = String(talent.params || '').split(';').filter(Boolean);
    if (!params.length) return;
    const engine = this.ed.engine;
    let index = 0;
    for (const outer of this.view.querySelectorAll('*')) {
      for (const node of outer.childNodes) {
        const source = node.innerHTML ? node.innerHTML : node.data;
        if (!source || !source.includes('%s')) continue;
        if (index >= params.length) return;
        const values = params[index].split(',').map((value) => value.trim());
        let min;
        let max;
        let stat;
        let byStat = false;
        let options = [];
        if (values.length >= 5) {
          [, min, max, , stat, ...options] = values;
          byStat = true;
        } else if (values.length >= 3) [min, max, stat, ...options] = values;
        else continue;
        min = parseFloat(min);
        max = parseFloat(max);
        index++;
        if (!Number.isFinite(min) || !Number.isFinite(max) || !stat) continue;
        let value;
        const lerp = (total, hpLike) => min + ((total - (hpLike ? 600 : 50)) / (hpLike ? 6250 : 250)) * (max - min);
        if (PARAM_SUM[stat]) {
          const [a, b] = PARAM_SUM[stat];
          value = lerp(engine.total(a) + engine.total(b), ['hp', 'mp'].includes(a) || ['hp', 'mp'].includes(b));
        } else {
          const resolved = PARAM_MAX[stat] ? engine.pick(PARAM_MAX[stat]) : stat;
          value = STAT_ROWS.has(resolved) && byStat ? lerp(engine.total(resolved), resolved === 'hp' || resolved === 'mp') : min + max * refineBonus(talent.rarity);
        }
        if (!Number.isFinite(value)) continue;
        // min:/max: в params — ограничения (так сложилось: min — сверху, max — снизу)
        const limit = (name) => {
          const m = options.map((option) => new RegExp(`^${name}\\s*:\\s*(-?\\d+(?:\\.\\d+)?)$`, 'i').exec(option)).filter(Boolean).pop();
          return m ? Number(m[1]) : null;
        };
        if (limit('min') !== null) value = Math.min(value, limit('min'));
        if (limit('max') !== null) value = Math.max(value, limit('max'));
        if (node.innerHTML) node.innerHTML = source.replace('%s', formatNumber(value));
        else outer.innerHTML = source.replace('%s', formatNumber(value));
      }
    }
  }

  // <cd>N</cd> -> «N ⟶ M», M — с учётом снижения отката героя и бонусов сетов (в скобках — без сетов).
  // Считается всегда: вне боевого режима — по всему билду, в боевом — по изученным талантам
  applyCooldown(talent) {
    const nodes = this.view.querySelectorAll('cd');
    if (!nodes.length) return;
    const delta = Number.isFinite(Number(talent?.id)) ? Sets.cooldownDelta(talent.id, this.ed.effectiveBody()) : 0;
    // cdProtected (sets.list.js): «−% КД талантов» на откат не действует, как в игре (флаг способности CooldownProtected)
    const pct = Number.isFinite(Number(talent?.id)) && Sets.isCooldownProtected(talent.id) ? 0
      : Math.max(0, Math.min(TALENT_COOLDOWN_PCT_MAX, Number(this.ed.engine.total('speedtal')) || 0));
    if (pct <= 0 && delta === 0) return;
    const format = (value) => {
      const rounded = Math.round(Number(value) * 10) / 10;
      return Number.isFinite(rounded) ? String(rounded) : null;
    };
    for (const node of nodes) {
      const text = String(node.textContent || '').trim();
      let base = NaN;
      if (/^\d+(?:[.,]\d+)?$/.test(text)) base = Number(text.replace(',', '.'));
      else if (!text && node.parentElement) {
        // число стоит рядом с пустым <cd>
        const siblings = [...node.parentElement.childNodes].filter((n) => n !== node && n.nodeType === 3);
        const near = siblings.map((n) => n.textContent).join('').trim();
        if (/^\d+(?:[.,]\d+)?$/.test(near)) {
          base = Number(near.replace(',', '.'));
          for (const n of siblings) n.textContent = '';
        }
      }
      if (!(base > 0)) continue;
      const plain = format(base * (1 - pct / 100));
      const withSets = format(Math.max(0, base + delta) * (1 - pct / 100));
      const baseText = format(base);
      if (!plain || !withSets || !baseText) continue;
      const right = withSets !== plain && plain !== baseText ? `${withSets}(${plain})` : withSets;
      node.replaceChildren(`${baseText} `, uiIcon('send'), ` ${right}`);
    }
  }
}
