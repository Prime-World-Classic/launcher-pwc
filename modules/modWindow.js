import { DOM } from './dom.js';
import { domAudioPresets } from './domAudioPresets.js';
import { Stats } from './stats.js';

/*
 * Окно модератора: консоль модерации сайта (/mod — очередь жалоб,
 * игроки, апелляции, история, журнал, твинки, Astra) в отдельном окне лаунчера.
 *
 *  - Кнопку «Модерация» в замке видит только тот, кого сервер аудита считает модератором
 *    (GET /api/mod/session → isModerator): список модераторов ведётся на сайте.
 *  - Вход — токеном игровой сессии (launcher_s1_<id>_<токен>): сервер пускает в консоль
 *    только по нему, проверяет список модераторов на каждом запросе, а выход из аккаунта
 *    (user.logout) гасит сессию — и доступ вместе с ней.
 *  - Окно — своё nw.Window со своим экземпляром аудита (та же проверенная сборка, что у
 *    экрана «Статистика»: Stats.runningBuild), чтобы не мешать статистике в главном окне.
 */
export class ModWindow {
  static button = null;
  static win = null;
  static checkedFor = '';
  static isModerator = false;

  /** Токен для консоли: только игровая сессия, подписанный бессрочный токен сервер не примет. */
  static token() {
    return Stats.sessionToken();
  }

  /** Спросить сервер, модератор ли вошедший игрок; показать или убрать кнопку. */
  static async refresh() {
    const token = ModWindow.token();
    if (!token) return ModWindow.hide();
    if (ModWindow.checkedFor === token) return ModWindow.isModerator ? ModWindow.show() : ModWindow.hide();
    ModWindow.checkedFor = token;
    ModWindow.isModerator = false;
    try {
      const response = await fetch(`${Stats.origin}/stats/backend/api/mod/session`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
        credentials: 'omit',
        signal: AbortSignal.timeout(8000),
      });
      const data = await response.json();
      ModWindow.isModerator = !!(response.ok && data && data.isModerator);
    } catch {
      ModWindow.checkedFor = ''; // нет сети — спросим при следующем входе в замок
    }
    return ModWindow.isModerator ? ModWindow.show() : ModWindow.hide();
  }

  static show() {
    if (ModWindow.button?.isConnected) return;
    const title = 'Модерация';
    ModWindow.button = DOM({
      domaudio: domAudioPresets.defaultButton,
      tag: 'button',
      type: 'button',
      style: 'launcher-moderation-quick-tab',
      data: { tooltip: title },
      event: ['click', () => ModWindow.open()],
    });
    ModWindow.button.setAttribute('aria-label', title);
    document.body.append(ModWindow.button);
  }

  static hide() {
    ModWindow.button?.remove();
    ModWindow.button = null;
  }

  /** Выход из аккаунта: кнопку убрать, окно закрыть. */
  static reset() {
    ModWindow.hide();
    ModWindow.checkedFor = '';
    ModWindow.isModerator = false;
    try {
      ModWindow.win?.close(true);
    } catch {}
    ModWindow.win = null;
  }

  static async open() {
    if (typeof nw === 'undefined') return;
    if (ModWindow.win) {
      try {
        ModWindow.win.show();
        ModWindow.win.focus();
        return;
      } catch {
        ModWindow.win = null;
      }
    }
    await Stats.load(); // та же проверенная сборка аудита, что у «Статистики»
    const setup = { origin: Stats.origin, token: ModWindow.token(), build: Stats.runningBuild };
    nw.Window.open('content/modwindow.html', { title: 'Модерация — Prime World Classic', width: 1440, height: 900, min_width: 1000, min_height: 640, focus: true }, (win) => {
      ModWindow.win = win;
      win.on('loaded', () => {
        try {
          // Сборку грузит главное окно (у окна модерации нет Node.js): .bin — в контекст окна,
          // JS — текстом прямо в его глобальную область.
          const build = setup.build;
          if (build && build.kind === 'bin') {
            win.evalNWBin(null, build.path);
          } else {
            const file = build && build.path ? build.path : require('path').join(nw.__dirname, 'content', 'stats', 'audit.js');
            win.window.eval(require('fs').readFileSync(file, 'utf8'));
          }
          win.window.startModeration(setup);
        } catch (error) {
          console.warn('[mod] окно модерации не запустилось', error);
          try {
            win.window.startModeration({ ...setup, error: String(error?.message || error) });
          } catch {}
        }
      });
      win.on('closed', () => {
        ModWindow.win = null;
      });
    });
  }
}
