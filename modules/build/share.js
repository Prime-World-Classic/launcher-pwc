// Билд по коду: получить код своего билда, открыть чужой, код-ссылка в чате.

import { App } from '../app.js';
import { DOM } from '../dom.js';
import { Lang } from '../lang.js';
import { Window } from '../window.js';
import { Chat } from '../chat.js';
import { MM } from '../mm.js';
import { buildCodeWithHero, sameHeroName, splitBuildCodes } from './code.js';

export class BuildShare {
  static opening = false;

  // 'PW-Герой-XXXXXXXX'
  static async create(buildId) {
    const { code, heroId } = await App.api.request('build', 'share', { id: buildId });
    return buildCodeWithHero(`PW-${code}`, Lang.text(`hero_${heroId}_name`));
  }

  // Куда уйдёт код: чат тамбура, а в замке — открытая вкладка чата
  static get chatTarget() {
    if (MM.isInTambur) return 'lobby';
    return Chat.tab === 'team' ? 'team' : 'all';
  }

  static async send(code, target) {
    if (target === 'lobby') return App.api.request(App.CURRENT_MM, 'chat', { id: MM.id, message: code });
    return Chat.sendText(code, target);
  }

  // true — окно билда открыто
  static async open(code) {
    if (BuildShare.opening) return false;
    BuildShare.opening = true;
    try {
      const shared = await App.api.request('build', 'shared', { code });
      await Window.show('playerBuild', 'sharedBuild', shared);
      return true;
    } catch (error) {
      App.error(error);
      return false;
    } finally {
      BuildShare.opening = false;
    }
  }

  // Имя из кода — на языке игрока. Не герой (вписали руками что угодно) — '': в чат мимо мат-фильтра не попадёт
  static heroName(name) {
    if (!name) return '';
    for (const { word } of Object.values(Lang.list)) {
      for (const key in word) {
        if (/^hero_\d+_name$/.test(key) && sameHeroName(word[key], name)) return Lang.text(key);
      }
    }
    return '';
  }

  static link(code, hero = '') {
    const open = (event) => {
      event.preventDefault();
      event.stopPropagation();
      BuildShare.open(code);
    };
    return DOM({ tag: 'button', type: 'button', style: 'build-code-link', title: Lang.text('buildCodeOpenTip'), event: ['click', open] },
      buildCodeWithHero(code, BuildShare.heroName(hero)));
  }

  // Узлы для сообщения чата: коды — кнопками, остальной текст — через plain
  static nodes(text, plain) {
    return splitBuildCodes(text).map((part) => (part.code ? BuildShare.link(part.code, part.hero) : plain(part.text)));
  }
}
