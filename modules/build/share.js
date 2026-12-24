// Билд по коду: получить код своего билда, открыть чужой, код-ссылка в чате.

import { App } from '../app.js';
import { DOM } from '../dom.js';
import { Lang } from '../lang.js';
import { Window } from '../window.js';
import { splitBuildCodes } from './code.js';

export class BuildShare {
  static opening = false;

  // { code: 'PW-…', text: 'Герой, билд PW-…' } — text копируется целиком: в чате видно, чей это герой
  static async create(buildId) {
    const { code, heroId } = await App.api.request('build', 'share', { id: buildId });
    const full = `PW-${code}`;
    const hero = Lang.text(`hero_${heroId}_name`);
    return { code: full, text: Lang.text('buildCodeMessage').replace('{hero}', () => hero).replace('{code}', () => full) };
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

  static link(code) {
    const open = (event) => {
      event.preventDefault();
      event.stopPropagation();
      BuildShare.open(code);
    };
    return DOM({ tag: 'button', type: 'button', style: 'build-code-link', title: Lang.text('buildCodeOpenTip'), event: ['click', open] }, code);
  }

  // Узлы для сообщения чата: коды — кнопками, остальной текст — через plain
  static nodes(text, plain) {
    return splitBuildCodes(text).map((part) => (part.code ? BuildShare.link(part.code) : plain(part.text)));
  }
}
