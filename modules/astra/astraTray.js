import { NativeAPI } from '../nativeApi.js';

/*
 * Лаунчер в трее, пока идёт игра: Astra живёт в лаунчере,
 * поэтому закрытие окна во время игры прячет его в трей, а не завершает лаунчер.
 * Если окно закрыли во время игры, лаунчер завершится после выхода из игры.
 */
export class AstraTray {
  static ICON = 'content/img/astra-tray.png';
  static TOOLTIP = 'Prime World Classic — Astra следит за игрой';

  static tray = null;
  static active = false;
  static closeRequested = false;
  static unloadHooked = false;

  /** Игра запущена: значок в трее, закрытие окна → спрятать. */
  static enable() {
    if (!NativeAPI.status) return;
    AstraTray.active = true;
    if (AstraTray.tray) return;
    try {
      const tray = new nw.Tray({ title: 'Prime World Classic', tooltip: AstraTray.TOOLTIP, icon: AstraTray.ICON });
      const menu = new nw.Menu();
      menu.append(new nw.MenuItem({ label: 'Открыть', click: () => AstraTray.open() }));
      menu.append(new nw.MenuItem({ type: 'separator' }));
      menu.append(new nw.MenuItem({ label: 'Выйти', click: () => AstraTray.quit() }));
      tray.menu = menu;
      tray.on('click', () => AstraTray.open());
      AstraTray.tray = tray;
    } catch (e) {
      console.warn('astra: tray unavailable', e);
    }
    if (!AstraTray.unloadHooked) {
      AstraTray.unloadHooked = true;
      // перезагрузка страницы (обновление content) — значок не должен остаться висеть
      window.addEventListener('beforeunload', () => AstraTray.remove());
    }
  }

  /** Игра закрыта: выполнить отложенный запрос на выход, если он был. */
  static disable() {
    const closeRequested = AstraTray.closeRequested;
    AstraTray.active = false;
    AstraTray.closeRequested = false;
    AstraTray.remove();
    if (closeRequested) NativeAPI.exit();
  }

  static remove() {
    try {
      AstraTray.tray?.remove();
    } catch {}
    AstraTray.tray = null;
  }

  static setTooltip(text) {
    try {
      if (AstraTray.tray) AstraTray.tray.tooltip = text;
    } catch {}
  }

  /** Из обработчика 'close' окна: true — окно спрятано, завершать лаунчер не нужно. */
  static hideInsteadOfClose() {
    if (!AstraTray.active || !NativeAPI.status || NativeAPI.exitRequested) return false;
    AstraTray.closeRequested = true;
    try {
      NativeAPI.window.hide();
    } catch {}
    return true;
  }

  static open() {
    if (NativeAPI.exitRequested) return;
    try {
      document.body.style.display = 'block';
      NativeAPI.window.show();
      AstraTray.closeRequested = false;
      NativeAPI.window.focus();
    } catch {}
  }

  /** «Выйти» в трее: пока идёт игра — с подтверждением (Astra перестанет проверять). */
  static quit() {
    if (AstraTray.active) {
      AstraTray.open();
      // confirm показывается поверх окна — сначала показываем окно
      setTimeout(() => {
        const ok = window.confirm('Игра ещё идёт. Если выйти из лаунчера, Astra перестанет проверять игру, а войс отключится.\n\nВыйти из лаунчера?');
        if (ok) AstraTray.exit();
      }, 50);
      return;
    }
    AstraTray.exit();
  }

  static exit() {
    AstraTray.active = false;
    AstraTray.closeRequested = false;
    AstraTray.remove();
    NativeAPI.exit();
  }
}
