// Всплывающий список действий с билдом под кнопкой «⋯» (content/modules/build/actions.js).

import { DOM } from '../dom.js';
import { domAudioPresets } from '../domAudioPresets.js';

export class BuildMenu {
  static current = null;

  // groups — [[{ icon, text, onClick, red, disabled, title }]]: группы разделены чертой
  static toggle(anchor, groups) {
    const same = BuildMenu.current?.anchor === anchor;
    BuildMenu.close();
    if (same) return;

    const items = [];
    const view = DOM({ style: 'build-menu' });
    view.setAttribute('role', 'menu');
    groups.filter((group) => group.length).forEach((group, index) => {
      if (index) view.append(DOM({ style: 'build-menu-line' }));
      for (const { icon, text, onClick, red = false, disabled = false, title = '' } of group) {
        const item = DOM(
          {
            tag: 'button', type: 'button', domaudio: domAudioPresets.smallButton, disabled, title,
            style: ['build-menu-item', ...(red ? ['build-menu-item--red'] : [])],
            event: ['click', () => {
              BuildMenu.close();
              onClick();
            }],
          },
          DOM({ tag: 'span', style: ['build-menu-icon', `build-menu-icon--${icon}`] }),
          DOM({ tag: 'span', style: 'build-menu-text' }, text),
        );
        item.setAttribute('role', 'menuitem');
        items.push(item);
        view.append(item);
      }
    });

    const place = () => {
      if (!anchor.isConnected) return BuildMenu.close();
      const rect = anchor.getBoundingClientRect();
      const gap = 8;
      const left = rect.left + rect.width / 2 - view.offsetWidth / 2;
      const below = rect.bottom + gap;
      const top = below + view.offsetHeight + gap <= window.innerHeight ? below : rect.top - gap - view.offsetHeight;
      view.style.left = `${Math.max(gap, Math.min(left, window.innerWidth - view.offsetWidth - gap))}px`;
      view.style.top = `${Math.max(gap, top)}px`;
    };
    const onPointer = (event) => {
      if (!view.contains(event.target) && !anchor.contains(event.target)) BuildMenu.close();
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        // только список: окно билда под ним остаётся
        event.preventDefault();
        event.stopImmediatePropagation();
        BuildMenu.close();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const enabled = items.filter((item) => !item.disabled);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const at = enabled.indexOf(document.activeElement);
      enabled[at < 0 ? (step > 0 ? 0 : enabled.length - 1) : (at + step + enabled.length) % enabled.length]?.focus();
    };

    BuildMenu.current = {
      anchor,
      close() {
        window.removeEventListener('resize', place);
        window.removeEventListener('pointerdown', onPointer, true);
        window.removeEventListener('keydown', onKey, true);
        anchor.classList.remove('build-action-item-active');
        anchor.setAttribute('aria-expanded', 'false');
        view.remove();
      },
    };
    window.addEventListener('resize', place);
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('keydown', onKey, true);
    anchor.classList.add('build-action-item-active');
    anchor.setAttribute('aria-expanded', 'true');
    document.body.append(view);
    place();
  }

  static close() {
    const menu = BuildMenu.current;
    BuildMenu.current = null;
    menu?.close();
  }
}
