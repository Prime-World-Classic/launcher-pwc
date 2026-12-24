// Вкладки билдов героя (ЛКМ — открыть, ПКМ — переименовать или удалить) и кнопки над полем: боевой режим,
// случайный билд, раскладка сетов по колонкам (ПКМ — зеркало), «⋯» — список остальных действий.

import { App } from '../app.js';
import { DOM } from '../dom.js';
import { Lang } from '../lang.js';
import { Splash } from '../splash.js';
import { domAudioPresets } from '../domAudioPresets.js';
import { setTooltip } from './heroPanel.js';
import { BuildMenu } from './menu.js';
import { BuildShare } from './share.js';
import { findBuildCode } from './code.js';
import { Chat } from '../chat.js';

const MAX_BUILDS = 6;

function closeButton() {
  const close = DOM({ tag: 'div', domaudio: domAudioPresets.closeButton, style: 'close-button', event: ['click', () => Splash.hide()] });
  close.style.backgroundImage = 'url(content/icons/close-cropped.svg)';
  return close;
}

const modalTitle = () => DOM({ style: 'title-modal' }, DOM({ style: 'title-modal-text' }, Lang.text('assembly')));

// Кнопка окна — как в меню друга (View): все одной ширины и шрифта; red — необратимое действие
function modalButton(text, onClick, { red = false, audio = domAudioPresets.bigButton } = {}) {
  return DOM({
    tag: 'button', domaudio: audio,
    style: ['splash-content-button', ...(red ? ['splash-content-button-red'] : []), 'splash-nickname-sized-button', 'friend-action-button'],
    event: ['click', onClick],
  }, text);
}

export class BuildActions {
  constructor(ed) {
    this.ed = ed;
    this.listView = DOM({ style: 'build-list' });
    this.view = DOM({ style: 'build-actions-view' });
  }

  build(builds) {
    this.builds = builds;
    this.buildTabs(builds);
    this.buildButtons(builds);
  }

  // --- Вкладки ------------------------------------------------------------------------------

  buildTabs(builds) {
    const ed = this.ed;
    const tabs = [];
    for (const build of builds) {
      const tab = DOM(
        {
          tag: 'button',
          domaudio: domAudioPresets.defaultButton,
          style: ['build-tab-item', 'btn-hover', build.target ? 'list-highlight' : 'list-not-highlight'],
          // последняя вкладка побеждает: устаревшее открытие окно не подменит
          event: ['click', () => ed.reopen(build.id)],
        },
        DOM({ style: 'build-tab-label' }, DOM({ tag: 'span' }, `${build.name}`)),
      );
      tab.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.nameModal('rename', Lang.text('renameBuild'), { id: build.id }, { value: build.name, extra: this.deleteButton(build) });
      });
      tabs.push(tab);
      this.listView.append(DOM({ tag: 'div', style: 'button-build--wrapper' }, tab));
    }
    // длинное название бежит строкой
    const measure = (tab) => {
      const label = tab.querySelector('.build-tab-label');
      const text = label?.firstElementChild;
      if (!text || !label.clientWidth) return;
      const overflow = Math.max(0, text.scrollWidth - label.clientWidth);
      tab.style.setProperty('--tab-scroll-distance', `${overflow}px`);
      tab.classList.toggle('build-tab--overflowing', overflow > 1);
      tab.title = text.textContent;
    };
    const observer = new ResizeObserver((entries) => entries.forEach((entry) => measure(entry.target)));
    tabs.forEach((tab) => observer.observe(tab));
    ed.cleanups.push(() => observer.disconnect());
    requestAnimationFrame(() => tabs.forEach(measure));
    this.listView.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.listView.scrollLeft += e.deltaY;
    });
  }

  // --- Кнопки -------------------------------------------------------------------------------

  button(className, tooltip, onClick, background = null, extra = []) {
    const button = DOM({ tag: 'button', domaudio: domAudioPresets.defaultButton, style: ['build-action-item', 'btn-hover', 'color-1', ...extra], event: ['click', onClick] });
    setTooltip(button, tooltip);
    const inner = DOM({ style: className });
    if (background) inner.style.backgroundImage = `url('content/img/${background}')`;
    button.append(inner);
    this.view.append(button);
    return { button, inner };
  }

  buildButtons(builds) {
    const ed = this.ed;

    // боевой режим: прокачка билда по шагам; в кружке — уровень героя
    const combat = this.button(['btn-combat-mode', 'build-action-item-background'], '', () => ed.setCombat(!ed.combat), null, ['build-action-item-combat-mode']);
    this.combatCount = DOM({ tag: 'span', style: 'btn-combat-mode-count' });
    combat.inner.append(this.combatCount, DOM({ tag: 'span', style: 'btn-combat-mode-glass' }));
    this.combatButton = combat.button;

    this.button(['btn-random', 'build-action-item-background'], Lang.text('titleGenerateARandomBuild'), async () => {
      await App.api.request('build', 'random', { id: ed.buildId });
      ed.reopen(0);
    }, 'random.png');

    // ЛКМ — таланты сетов по колонкам, ПКМ — зеркало
    const sort = this.button(['btn-combat-mode', 'build-action-item-background'], '', () => ed.sortSets(), null, ['build-action-item-multiline-tooltip']);
    sort.inner.append(DOM({ tag: 'span', style: 'btn-sort-sets-icon' }), DOM({ tag: 'span', style: 'btn-combat-mode-glass' }));
    sort.button.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      ed.mirror();
    });
    this.sortButton = sort.button;

    const menu = this.button(['btn-build-menu', 'build-action-item-background'], Lang.text('buildMenuTitle'), () => BuildMenu.toggle(menu.button, this.menuGroups()), 'build-menu.svg');
    menu.button.setAttribute('aria-haspopup', 'menu');
    menu.button.setAttribute('aria-expanded', 'false');
    ed.cleanups.push(() => BuildMenu.close());
    this.sync();
  }

  menuGroups() {
    const ed = this.ed;
    const current = this.builds.find((build) => build.id === ed.buildId);
    const full = this.builds.length >= MAX_BUILDS;
    const single = this.builds.length < 2;
    return [
      [
        { icon: 'plus', text: Lang.text('buildMenuCreate'), disabled: full, title: full ? Lang.text('buildMenuLimit') : '',
          onClick: () => this.nameModal('create', Lang.text('createBuild'), { heroId: ed.heroId }) },
        { icon: 'copy', text: Lang.text('buildMenuDuplicate'), onClick: () => this.duplicateModal() },
        ...(current ? [{ icon: 'pencil', text: Lang.text('renameBuild'),
          onClick: () => this.nameModal('rename', Lang.text('renameBuild'), { id: current.id }, { value: current.name }) }] : []),
      ],
      [
        { icon: 'share', text: Lang.text('buildMenuShare'), onClick: () => this.shareModal() },
        { icon: 'download', text: Lang.text('buildMenuOpenCode'), onClick: () => this.codeModal() },
      ],
      [
        { icon: 'reset', text: Lang.text('buildMenuReset'), onClick: () => this.resetModal() },
        ...(current ? [{ icon: 'trash', text: Lang.text('deleteBuild'), red: true, disabled: single,
          title: single ? Lang.text('buildMenuSingle') : '', onClick: () => this.deleteModal(current) }] : []),
      ],
    ];
  }

  // состояние кнопок боевого режима и сортировки
  sync() {
    const ed = this.ed;
    if (!this.combatButton) return;
    const can = ed.canCombat();
    this.combatButton.classList.toggle('build-action-item-active', !!ed.combat);
    this.combatButton.classList.toggle('build-action-item-disabled', !can);
    setTooltip(this.combatButton, can ? Lang.text('combatModeName') : `${Lang.text('combatModeName')}\n${Lang.text('combatModeBuildNotComplete')}`);
    this.combatCount.classList.toggle('btn-combat-mode-count-raw', !ed.combat);
    this.combatCount.textContent = ed.combat ? String(ed.combat.level) : '';
    this.sortButton.classList.toggle('build-action-item-disabled', !!ed.combat);
    this.sortButton.disabled = !!ed.combat;
    setTooltip(this.sortButton, ed.combat ? Lang.text('sortSetsIntoColumnDisabledCombat') : `${Lang.text('titleSortSetsIntoColumn')}\n${Lang.text('sortSetsRmbMirrorBuild')}`);
  }

  // --- Окна ---------------------------------------------------------------------------------

  // Название билда: новый (create) или переименование (rename)
  nameModal(method, buttonText, data, { value = '', after = null, extra = null } = {}) {
    const name = DOM({ id: 'build-create-input', domaudio: domAudioPresets.defaultInput, tag: 'input', placeholder: Lang.text('buildNamePlaceholder'), value });
    const button = modalButton(buttonText, async () => {
      if (!name.value || name.value === value) return Splash.hide();
      const result = await App.api.request('build', method, { ...data, name: name.value });
      if (after) await after(result);
      Splash.hide();
      this.ed.reopen(0);
    });
    const template = document.createDocumentFragment();
    template.append(DOM({ style: 'splash-modal-scope-build-action' }), modalTitle(), name, button, ...(extra ? [extra] : []), closeButton());
    Splash.show(template);
  }

  // Код билда для чата: снимок, поэтому сначала дожидаемся сохранения последних правок
  async shareModal() {
    const ed = this.ed;
    try {
      await ed.sync?.idle();
      const code = await BuildShare.create(ed.buildId);
      if (!ed.alive) return;
      const copy = modalButton(Lang.text('buildCodeCopy'), async () => {
        await Chat.copyText(code);
        copy.textContent = Lang.text('buildCodeCopied');
      });
      const target = BuildShare.chatTarget;
      const send = modalButton(Lang.text({ all: 'buildCodeSendAll', team: 'buildCodeSendTeam', lobby: 'buildCodeSendLobby' }[target]), async () => {
        if (send.disabled) return;
        send.disabled = true;
        try {
          await BuildShare.send(code, target);
          if (send.isConnected) Splash.hide();
          App.notify(Lang.text('buildCodeSent'), 1500);
        } catch (error) {
          App.error(error);
        } finally {
          send.disabled = false;
        }
      });
      const fragment = document.createDocumentFragment();
      fragment.append(
        DOM({ style: 'splash-modal-scope-build-action' }),
        modalTitle(),
        DOM({ style: 'splash-text' }, Lang.text('buildCodeHint')),
        DOM({ style: 'build-code-value' }, code),
        send,
        copy,
        closeButton(),
      );
      Splash.show(fragment);
    } catch (error) {
      App.error(error);
    }
  }

  // Открыть билд по коду: годится и всё сообщение из чата целиком
  codeModal() {
    const input = DOM({ id: 'build-create-input', domaudio: domAudioPresets.defaultInput, tag: 'input', placeholder: 'PW-…' });
    const open = async () => {
      const code = findBuildCode(input.value);
      if (!code) return App.error(Lang.text('buildCodeInvalid'));
      if (await BuildShare.open(code)) Splash.hide();
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') open();
    });
    const fragment = document.createDocumentFragment();
    fragment.append(
      DOM({ style: 'splash-modal-scope-build-action' }),
      modalTitle(),
      DOM({ style: 'splash-text' }, Lang.text('buildCodeEnter')),
      input,
      modalButton(Lang.text('buildCodeOpen'), open),
      closeButton(),
    );
    Splash.show(fragment);
    input.focus();
  }

  // «Удалить билд» — в окне вкладки (ПКМ) и в списке «⋯»; единственный билд удалить нельзя (null)
  deleteButton(build) {
    if (!build || this.builds.length < 2) return null;
    return modalButton(Lang.text('deleteBuild'), () => {
      Splash.hide();
      this.deleteModal(build);
    }, { red: true });
  }

  // Сервер билд скрывает, а не стирает: его займёт следующий новый билд героя (pw-api build.hide)
  deleteModal(build) {
    const ed = this.ed;
    const fragment = document.createDocumentFragment();
    fragment.append(
      DOM({ style: 'splash-modal-scope-build-action' }),
      DOM({ style: 'splash-text' }, Lang.text('deleteBuildTitle').replace('{name}', () => build.name)),
      modalTitle(),
      modalButton(Lang.text('deleteBuildConfirm'), async () => {
        await ed.sync?.idle();
        await App.api.request('build', 'hide', { id: build.id });
        Splash.hide();
        ed.reopen(0);
      }, { red: true }),
      modalButton(Lang.text('windowShopCancel'), () => Splash.hide(), { audio: domAudioPresets.closeButton }),
      closeButton(),
    );
    Splash.show(fragment);
  }

  // Копия билда: поверх другого билда героя или в новый
  duplicateModal() {
    const ed = this.ed;
    const current = ed.buildId;
    const full = this.builds.length >= MAX_BUILDS;
    const fragment = document.createDocumentFragment();
    fragment.append(
      DOM({ style: 'splash-modal-scope-build-action' }),
      DOM({ style: 'splash-text', id: 'duplicateBuildModal' }, Lang.text(full ? 'buildLimitReached' : 'selectBuildToReplace').replace(/:\s*$/, '')),
    );
    for (const build of this.builds.filter((b) => b.id !== current)) {
      fragment.append(DOM({
        tag: 'button', domaudio: domAudioPresets.defaultButton, style: ['build-replace-btn', 'btn-hover'],
        event: ['click', async () => {
          await App.api.request('build', 'duplicate', { id: current, target: build.id });
          Splash.hide();
          ed.reopen(0);
        }],
      }, build.name));
    }
    if (!full) {
      fragment.append(DOM({
        tag: 'button', domaudio: domAudioPresets.defaultButton, style: ['build-replace-btn', 'btn-hover', 'color-1'],
        event: ['click', () => {
          Splash.hide();
          this.nameModal('create', Lang.text('createAndDuplicate'), { heroId: ed.heroId }, {
            after: (created) => App.api.request('build', 'duplicate', { id: current, target: created }),
          });
        }],
      }, Lang.text('duplicateToNewBuild')));
    }
    fragment.append(modalTitle(), closeButton());
    Splash.show(fragment);
  }

  resetModal() {
    const ed = this.ed;
    const fragment = document.createDocumentFragment();
    fragment.append(
      DOM({ style: 'splash-modal-scope-build-action' }),
      DOM({ style: 'splash-text', id: 'resetBuildText' }, Lang.text('resetTalentsTitle')),
      modalTitle(),
      modalButton(Lang.text('reset'), async () => {
        await App.api.request('build', 'clear', { id: ed.buildId });
        Splash.hide();
        ed.reopen(0);
      }, { red: true }),
      closeButton(),
    );
    Splash.show(fragment);
  }
}
