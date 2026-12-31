import { App } from './app.js';
import { NetAdapters } from './netAdapters.js';
import { parseSpoofPs, installState, spoofNamesForPs, signReport, pickNonce, EXTENDED_DEVICE_REPORT_VERIFIED } from './spoofSignals.js';

/*
 * Статистика игрока (аудит) внутри лаунчера.
 *
 * Код аудита — сборка сайта stats (npm run build:launcher в репозитории stats),
 * лежит в content/stats: audit.js (минифицированный, работает на любой NW.js)
 * и, как дополнение, audit.bin (nwjc) с audit.bin.json — версией NW.js, под
 * которую он собран. .bin запускается только на ровно этой версии.
 * Монтируется прямо в экран лаунчера, в своём shadow root: стили сайта и
 * лаунчера друг друга не видят. Данные и картинки берёт с сервера сайта,
 * игрока узнаёт по токену лаунчера — входить отдельно не нужно.
 *
 * Один экземпляр на всё время работы лаунчера: при уходе с экрана он просто
 * отцепляется от DOM и при возвращении показывается в том же состоянии.
 *
 * ОБНОВЛЕНИЕ С САЙТА. Аудит обновляется вместе с сайтом, без нового лаунчера:
 * при открытии экрана лаунчер читает /stats/launcher/audit/manifest.json и,
 * если там другая сборка, скачивает её в папку данных лаунчера: .bin под нашу
 * версию NW.js, если он есть, иначе универсальный JS. Запускается только
 * сборка, чья подпись сходится с ключом ниже (подписывает её машина сборки,
 * ключа на сервере нет) и чей SHA-256 совпал. Нет сети или что-то не
 * сошлось — последняя проверенная скачанная сборка, а без неё — встроенная.
 *
 * СИНХРОННОСТЬ С САЙТОМ. Сайт и аудит выкладываются одной командой (npm run
 * publish в stats), поэтому новая версия сайта = новый манифест. Лаунчер
 * открыт часами, так что манифест сверяется не только при старте: при каждом
 * открытии экрана, если с прошлой проверки прошло REFRESH_MS. Новая сборка
 * скачивается и запускается в фоне, а при следующем открытии экрана аудит
 * перемонтируется уже на ней (на глазах у игрока ничего не пропадает).
 */
// Сборка для отладки не должна пересылать токен и отчёт хосту из localStorage.
const REPORT_ORIGIN = "https://pw.zone-play.com";
// Тот же сайт через наш резервный вход: часть сетей и VPN до основного адреса не достаёт.
// Отчёт об устройстве туда не шлём — только на REPORT_ORIGIN.
const BACKUP_ORIGIN = "https://pw-classic-backup.ru";

export class Stats {
  // Сервер сайта. Для отладки на стенде: localStorage.pw_stats_origin = 'http://localhost:8080'.
  static origin = (() => {
    try {
      return localStorage.getItem('pw_stats_origin') || 'https://pw.zone-play.com';
    } catch {
      return 'https://pw.zone-play.com';
    }
  })();

  // Открытый ключ подписи сборок аудита (frontend/scripts/build-launcher.mjs --publish).
  // Новый ключ с 28.11.2026: старый закрытый ключ утерян вместе с машиной сборки.
  // Закрытый ключ хранится отдельно: не в git и не на сервере.
  static AUDIT_PUBLIC_KEY = [
    '-----BEGIN PUBLIC KEY-----',
    'MCowBQYDK2VwAyEARjtVT6uD5vnZa2aPdJjpuAieiuI9Z6GjkA1vjL9WbTI=',
    '-----END PUBLIC KEY-----',
  ].join('\n');

  static element = null;
  static handle = null;
  static token = '';
  static loading = null;
  // Как часто сверяться с сайтом, пока лаунчер открыт.
  static REFRESH_MS = 5 * 60 * 1000;
  // SHA-256 запущенной сборки ('' — неизвестна) и время последней сверки с сайтом.
  static runningSha = '';
  static checkedAt = 0;
  static refreshing = null;
  // Новая сборка уже запущена в фоне: при следующем open() перемонтировать аудит.
  static stale = false;
  // The last token we sent a device fingerprint for — once per account per run.
  static fpSentToken = '';

  /** Какая сборка аудита запущена ({kind, path, nw?}): её же берёт окно модератора (modWindow.js). */
  static runningBuild = null;

  /** Токен игровой сессии (launcher_s1) — им сервер пускает в консоль модерации; '' — нет. */
  static sessionToken() {
    const data = App?.storage?.data || {};
    const id = Number(data.id || 0);
    const session = `${data.token || ''}`.trim();
    return id > 0 && /^[0-9a-f]{16,128}$/i.test(session) ? `launcher_s1_${id}_${session}` : '';
  }

  static currentToken() {
    const data = App?.storage?.data || {};
    const id = Number(data.id || 0);
    if (id <= 0) return '';
    const signed = `${data.launcherToken || data.auditToken || ''}`.trim();
    if (signed) return signed;
    // The game session token from sign-in: the site checks it against
    // user_session, so no game server change is needed.
    const session = `${data.token || ''}`.trim();
    return /^[0-9a-f]{16,128}$/i.test(session) ? `launcher_s1_${id}_${session}` : `launcher_dev_${id}`;
  }

  static route({ id = 0, login = '' } = {}) {
    const targetId = Number(id) || 0;
    const targetLogin = String(login || '').trim();
    if (targetId > 0) return `/profile/${targetId}`;
    if (targetLogin) return `/p/${encodeURIComponent(targetLogin)}`;
    const ownId = Number(App?.storage?.data?.id) || 0;
    return ownId > 0 ? `/profile/${ownId}` : '/';
  }

  /** Версия NW.js этого лаунчера ('' в браузере). */
  static nwVersion() {
    return (typeof process !== 'undefined' && process.versions && process.versions.nw) || '';
  }

  /**
   * Сборка из манифеста подписана нашим ключом и годится для этого лаунчера.
   *  - kind 'bin': байткод nwjc, только для той же версии NW.js, что у нас
   *    (evalNWBin с чужой версией не бросает исключение, а роняет лаунчер);
   *  - kind 'js':  обычный (минифицированный) скрипт, работает на любой версии.
   */
  static trustedBuild(build) {
    if (!build || typeof build !== 'object') return false;
    const { kind, nw: nwVersion, sha256, file, signature } = build;
    if (!/^[0-9a-f]{64}$/.test(`${sha256}`)) return false;
    let text;
    if (kind === 'bin') {
      if (!nwVersion || nwVersion !== Stats.nwVersion() || !/^audit-[0-9a-f]{16}\.bin$/.test(`${file}`)) return false;
      text = ['pw-audit', nwVersion, sha256];
    } else if (kind === 'js') {
      if (!/^audit-[0-9a-f]{16}\.js$/.test(`${file}`)) return false;
      text = ['pw-audit-js', sha256];
    } else {
      return false;
    }
    try {
      const crypto = require('crypto');
      return crypto.verify(null, Buffer.from(text.join('\n')), Stats.AUDIT_PUBLIC_KEY, Buffer.from(`${signature}`, 'base64'));
    } catch {
      return false;
    }
  }

  /**
   * Что брать из манифеста сайта: .bin строго под нашу версию NW.js, иначе
   * универсальный JS. Манифест:
   *   { js: {file, sha256, signature}, bins: {"0.118.0": {file, sha256, signature}, …},
   *     nw, file, sha256, signature }   ← последние — одна сборка для старых лаунчеров
   */
  static pickBuild(manifest) {
    if (!manifest || typeof manifest !== 'object') return null;
    const version = Stats.nwVersion();
    const bins = manifest.bins && typeof manifest.bins === 'object' ? manifest.bins : {};
    const candidates = [
      version && Object.hasOwn(bins, version) ? { ...bins[version], kind: 'bin', nw: version } : null,
      version && manifest.nw === version
        ? { kind: 'bin', nw: manifest.nw, file: manifest.file, sha256: manifest.sha256, signature: manifest.signature }
        : null,
      manifest.js ? { ...manifest.js, kind: 'js' } : null,
    ];
    return candidates.find((build) => build && Stats.trustedBuild(build)) ?? null;
  }

  static sha256(data) {
    return require('crypto').createHash('sha256').update(data).digest('hex');
  }

  /** Файл сборки в папке данных лаунчера. */
  static cacheFile(dir, build) {
    return require('path').join(dir, build.kind === 'bin' ? 'audit.bin' : 'audit.js');
  }

  /** Скачанная сборка из папки данных лаунчера, если она цела, подписана и годится под нашу NW.js. */
  static cachedBuild(dir) {
    const fs = require('fs');
    const path = require('path');
    try {
      const build = JSON.parse(fs.readFileSync(path.join(dir, 'build.json'), 'utf8'));
      const file = Stats.cacheFile(dir, build);
      if (Stats.trustedBuild(build) && Stats.sha256(fs.readFileSync(file)) === build.sha256) {
        return { ...build, path: file };
      }
    } catch {}
    return null;
  }

  /**
   * Манифест аудита. Основной адрес не ответил (сеть или VPN до него не достаёт) — берём
   * резервный вход и дальше, до перезапуска лаунчера, работаем через него: Stats.origin
   * читают и аудит, и уведомления, и окно модератора. Ответ с ошибкой — не повод переходить.
   */
  static async fetchManifest() {
    const load = (origin, ms) =>
      fetch(`${origin}/stats/launcher/audit/manifest.json`, { cache: 'no-store', signal: AbortSignal.timeout(ms) });
    try {
      return await load(Stats.origin, 5000);
    } catch (error) {
      if (Stats.origin !== REPORT_ORIGIN) throw error;
      const response = await load(BACKUP_ORIGIN, 8000);
      if (!response.ok) throw error;
      Stats.origin = BACKUP_ORIGIN;
      // открытый аудит привязан к прежнему адресу — при следующем открытии смонтировать заново
      if (Stats.handle) Stats.stale = true;
      console.info('[stats] основной адрес статистики не отвечает, работаем через резервный');
      return response;
    }
  }

  /** Свежая сборка с сайта (или проверенная из кэша); null — брать встроенную. */
  static async updatedBuild() {
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(nw.App.dataPath, 'stats-audit');
    const cached = Stats.cachedBuild(dir);

    let build;
    try {
      const response = await Stats.fetchManifest();
      if (!response.ok) return cached;
      build = Stats.pickBuild(await response.json());
    } catch {
      return cached; // нет сети — последняя проверенная
    }
    if (!build) {
      console.warn(`[stats] в манифесте аудита нет подписанной сборки для NW.js ${Stats.nwVersion()}`);
      return cached;
    }
    if (cached?.kind === build.kind && cached.sha256 === build.sha256) return cached;

    try {
      const response = await fetch(`${Stats.origin}/stats/launcher/audit/${build.file}`, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = Buffer.from(await response.arrayBuffer());
      if (Stats.sha256(data) !== build.sha256) throw new Error('SHA-256 не совпал');
      const file = Stats.cacheFile(dir, build);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(`${file}.tmp`, data);
      fs.renameSync(`${file}.tmp`, file);
      fs.writeFileSync(path.join(dir, 'build.json'), JSON.stringify(build));
      return { ...build, path: file };
    } catch (error) {
      console.warn('[stats] новая сборка аудита не скачалась', error);
      return cached;
    }
  }

  /** Байткод — только если он собран ровно под нашу NW.js, иначе даже не пробуем. */
  static evalBin(bin, builtFor) {
    if (!builtFor || builtFor !== Stats.nwVersion()) return false;
    try {
      nw.Window.get().evalNWBin(null, bin);
    } catch (error) {
      console.warn('[stats] не загрузился', bin, error);
    }
    return !!window.PwAudit;
  }

  /** Универсальная сборка: обычный скрипт, работает на любой версии NW.js. */
  static evalJs(file) {
    try {
      (0, eval)(require('fs').readFileSync(file, 'utf8'));
    } catch (error) {
      console.warn('[stats] не загрузился', file, error);
    }
    return !!window.PwAudit;
  }

  static run(build) {
    return build.kind === 'bin' ? Stats.evalBin(build.path, build.nw) : Stats.evalJs(build.path);
  }

  /** Встроенный .bin, если рядом audit.bin.json с нашей версией NW.js. */
  static bundledBin() {
    const fs = require('fs');
    const path = require('path');
    const dir = path.join(nw.__dirname, 'content', 'stats');
    try {
      const { nw: builtFor } = JSON.parse(fs.readFileSync(path.join(dir, 'audit.bin.json'), 'utf8'));
      const bin = path.join(dir, 'audit.bin');
      if (builtFor && builtFor === Stats.nwVersion() && fs.existsSync(bin)) return { kind: 'bin', nw: builtFor, path: bin };
    } catch {}
    return null;
  }

  /**
   * Порядок: сборка с сайта (подписанная) → встроенный .bin, если он под нашу
   * NW.js → встроенный audit.js (любая версия) → «Статистика недоступна».
   */
  static load() {
    if (window.PwAudit) return Promise.resolve();
    Stats.loading ??= (async () => {
      if (typeof nw !== 'undefined') {
        Stats.checkedAt = Date.now();
        const updated = await Stats.updatedBuild().catch(() => null);
        if (updated && Stats.run(updated)) {
          Stats.runningSha = updated.sha256;
          Stats.runningBuild = { kind: updated.kind, path: updated.path, nw: updated.nw };
          return;
        }
        const bundled = Stats.bundledBin();
        if (bundled && Stats.run(bundled)) {
          Stats.runningSha = Stats.fileSha(bundled.path);
          Stats.runningBuild = { kind: 'bin', path: bundled.path, nw: bundled.nw };
          return;
        }
        Stats.runningSha = Stats.fileSha(require('path').join(nw.__dirname, 'content', 'stats', 'audit.js'));
        Stats.runningBuild = { kind: 'js', path: require('path').join(nw.__dirname, 'content', 'stats', 'audit.js') };
      }
      // Универсальная встроенная сборка (и разработка в браузере).
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'content/stats/audit.js';
        script.onload = () => (window.PwAudit ? resolve() : reject(new Error('Статистика не загрузилась')));
        script.onerror = () => reject(new Error('Статистика недоступна. Попробуйте позже.'));
        document.head.append(script);
      });
    })().catch((error) => {
      Stats.loading = null;
      throw error;
    });
    return Stats.loading;
  }

  static fileSha(file) {
    try {
      return Stats.sha256(require('fs').readFileSync(file));
    } catch {
      return '';
    }
  }

  /**
   * Сверка с сайтом, пока лаунчер открыт (не чаще REFRESH_MS). Если на сайте
   * другая сборка — скачать, проверить и запустить в фоне: window.PwAudit
   * становится новым, а смонтированный аудит работает на старом до следующего
   * open(). Не запустилась — остаётся прежняя.
   */
  static refresh() {
    if (typeof nw === 'undefined' || !window.PwAudit) return Promise.resolve(false);
    if (Stats.refreshing) return Stats.refreshing;
    if (Date.now() - Stats.checkedAt < Stats.REFRESH_MS) return Promise.resolve(false);
    Stats.checkedAt = Date.now();
    Stats.refreshing = (async () => {
      const build = await Stats.updatedBuild();
      if (!build || build.sha256 === Stats.runningSha) return false;
      const previous = window.PwAudit;
      window.PwAudit = undefined;
      if (Stats.run(build)) {
        Stats.runningSha = build.sha256;
        Stats.runningBuild = { kind: build.kind, path: build.path, nw: build.nw };
        Stats.stale = true;
        console.info(`[stats] аудит обновлён с сайта (${build.kind}, ${build.sha256.slice(0, 16)})`);
        return true;
      }
      window.PwAudit = previous;
      return false;
    })()
      .catch(() => false)
      .finally(() => {
        Stats.refreshing = null;
      });
    return Stats.refreshing;
  }

  /** Контейнер аудита для экрана «Статистика», открытый на нужном игроке. */
  static async open(target = {}) {
    await Stats.load();
    // С сайта пришла новая сборка: старый аудит снимаем, ниже смонтируется новый.
    if (Stats.stale && Stats.handle) {
      try {
        Stats.handle.unmount();
      } catch {}
      Stats.element?.remove();
      Stats.handle = null;
      Stats.element = null;
    }
    Stats.stale = false;
    const route = Stats.route(target);
    const token = Stats.currentToken();
    // Защита проекта от смурфов/читеров: при открытии аудита отправляем на
    // сервер отпечаток устройства (железо, MAC; IP берёт сам сервер). Без
    // ожидания — экран открывается сразу, сбор идёт в фоне.
    Stats.sendFingerprint(token);
    // Не вышла ли новая версия сайта, пока лаунчер открыт (в фоне).
    Stats.refresh();

    if (!Stats.handle) {
      Stats.element = document.createElement('div');
      Stats.element.className = 'stats-audit';
      Stats.token = token;
      Stats.handle = window.PwAudit.mount(Stats.element, { origin: Stats.origin, token, route });
      return Stats.element;
    }

    if (token !== Stats.token) {
      Stats.token = token;
      Stats.handle.setToken(token);
    }
    Stats.handle.open(route);
    return Stats.element;
  }

  /**
   * Снять отпечаток при входе игрока, не открывая экран статистики. Вызывается,
   * как только у лаунчера появляется игровой аккаунт (первый запуск с
   * сохранённым аккаунтом или вход в сессии), чтобы данные считались сразу,
   * даже если игрок ни разу не открыл аудит. Без окна и без ожидания; один раз
   * на аккаунт за запуск (дальше срабатывает защита fpSentToken).
   */
  static captureOnLogin() {
    Stats.sendFingerprint(Stats.currentToken());
    Stats.preload();
  }

  /**
   * Заранее, в простое, подтянуть сборку аудита (манифест с сайта до 5 с,
   * скачивание, проверка подписи, eval), чтобы первое открытие «Статистики»
   * не ждало сеть. Ошибка не страшна: open() попробует ещё раз.
   */
  static preload() {
    if (window.PwAudit || Stats.loading) return;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 2000));
    idle(() => Stats.load().catch(() => {}), { timeout: 10000 });
  }

  /** Открыто ли окно внутри аудита (его закрывает Esc самого аудита). */
  static hasOpenWindow() {
    const root = Stats.element?.shadowRoot;
    if (!root) return false;
    const windows = '.modal-overlay,.report-modal,.pw-notifications-modal,.social-drawer,.pw-settings-window,.audit-image-viewer,.pw-level-window,.audit-charisma-history-modal';
    return [...root.querySelectorAll(windows)].some((node) => node.matches('.show,.is-open') && node.getClientRects().length > 0);
  }

  /** Вход или выход в лаунчере: аудит должен узнать нового игрока. */
  static authChanged() {
    if (Stats.reportPending && !Stats.reportCurrent(Stats.reportPending)) Stats.cancelReport();
    if (!Stats.handle) return;
    const token = Stats.currentToken();
    if (token === Stats.token) return;
    Stats.token = token;
    Stats.handle.setToken(token);
  }

  static reportPending = null;

  // Разрешение действует на этом устройстве и только для текущей учётной записи.
  static reportKey() {
    const id = Number(App?.storage?.data?.id);
    return Number.isSafeInteger(id) && id > 0 ? 'pwc.device-check.v1.' + id : '';
  }

  static extendedReportAvailable() {
    return EXTENDED_DEVICE_REPORT_VERIFIED && Stats.origin === REPORT_ORIGIN;
  }

  static extendedReportAllowed() {
    if (!Stats.extendedReportAvailable()) return false;
    const key = Stats.reportKey();
    try {
      return !!key && localStorage.getItem(key) === 'allowed';
    } catch {
      return false;
    }
  }

  static setExtendedReportAllowed(value) {
    const key = Stats.reportKey();
    if (!key || (value && !Stats.extendedReportAvailable())) return false;
    if (!value && Stats.reportPending?.extended) Stats.cancelReport();
    try {
      if (value === true) localStorage.setItem(key, 'allowed');
      else localStorage.removeItem(key);
    } catch {
      return false;
    }
    return Stats.extendedReportAllowed() === value;
  }

  static cancelReport() {
    const report = Stats.reportPending;
    Stats.reportPending = null;
    report?.controller.abort();
  }

  static reportCurrent(report) {
    return !!report && report === Stats.reportPending && !report.controller.signal.aborted &&
      Stats.origin === REPORT_ORIGIN && report.account === Stats.reportKey() && report.token === Stats.currentToken() &&
      (!report.extended || Stats.extendedReportAllowed());
  }

  /** Отпечаток устройства: прежний набор полей по умолчанию. Вход не ждёт. */
  static async sendFingerprint(token) {
    if (typeof nw === 'undefined' || typeof token !== 'string' || !token.startsWith('launcher_') || !Stats.reportKey()) return;
    if (Stats.origin !== REPORT_ORIGIN || token !== Stats.currentToken() || Stats.fpSentToken === token) return;
    Stats.cancelReport();
    // Не расширяем отчёт с тестовым токеном или сессией другого аккаунта.
    const extended = EXTENDED_DEVICE_REPORT_VERIFIED && Stats.extendedReportAllowed() && !token.startsWith('launcher_dev_') &&
      (!token.startsWith('launcher_s1_') || token === Stats.sessionToken());
    const report = { account: Stats.reportKey(), token, extended, controller: new AbortController() };
    Stats.reportPending = report;
    Stats.fpSentToken = token;
    try {
      const fp = await Stats.collectFingerprint(report);
      if (!fp || !Stats.reportCurrent(report)) return;
      // Short opaque wire keys so the request body gives nothing away.
      const sp = fp.specs || {};
      const body = {
        m: fp.machineId, u: fp.biosUuid, b: fp.baseboard, c: fp.cpuId,
        n: fp.macs, d: fp.disks, s: fp.monitors,
        h: fp.hostname, o: fp.os, p: fp.cpu,
        x: { nw: Stats.nwVersion(), pn: sp.cpuName, pc: sp.cpuCores, pt: sp.cpuThreads, g: sp.gpus, rm: sp.ramMb, rl: sp.ramModules, bd: sp.board, dk: sp.disks, mo: sp.monitors },
        // l — линия лаунчера
        l: App.CURRENT_MM === 'mmtest' ? 'mmtest' : 'mm',
      };
      // Сбой запроса nonce/подписи: только прежнее тело, без расширенных полей.
      const candidate = EXTENDED_DEVICE_REPORT_VERIFIED && report.extended ? { ...body, ...fp.spoof } : body;
      const signature = await Stats.reportSignature(report, candidate);
      if (!Stats.reportCurrent(report)) return;
      await fetch(REPORT_ORIGIN + '/stats/backend/api/launcher/env', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        credentials: 'omit', redirect: 'error', signal: report.controller.signal,
        body: JSON.stringify(signature ? { ...candidate, ...signature } : body),
      });
    } catch {
      if (Stats.reportPending === report) Stats.fpSentToken = '';
    } finally {
      if (Stats.reportPending === report) Stats.reportPending = null;
    }
  }

  static async reportSignature(report, body) {
    if (!Stats.reportCurrent(report)) return null;
    const ctrl = new AbortController();
    const stop = () => ctrl.abort();
    const timer = setTimeout(stop, 3000);
    report.controller.signal.addEventListener('abort', stop, { once: true });
    try {
      const res = await fetch(REPORT_ORIGIN + '/stats/backend/api/launcher/nonce', {
        headers: { Authorization: 'Bearer ' + report.token },
        cache: 'no-store', credentials: 'omit', redirect: 'error', signal: ctrl.signal,
      });
      if (!res.ok || res.redirected) return null;
      const data = await res.json();
      const nonce = pickNonce(data);
      if (!nonce || data.ok !== true || ctrl.signal.aborted || !Stats.reportCurrent(report)) return null;
      const expiry = data.exp ?? data.data?.exp;
      if (expiry != null && (!Number.isSafeInteger(expiry) || (expiry < 1e12 ? expiry * 1000 : expiry) <= Date.now())) return null;
      return { nonce, sig: signReport(require('crypto'), report.token, nonce, body) };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      report.controller.signal.removeEventListener('abort', stop);
    }
  }

  /** Сбор идентификаторов устройства средствами Node/NW.js (без сторонних модулей). */
  static async collectFingerprint(report) {
    const os = require('os');
    // Только встроенные карты, как для игры (netAdapters.js): VPN, USB и
    // виртуальные адаптеры переходят между ПК и склеивали разных игроков.
    await NetAdapters.load(require('child_process'), process.platform);
    if (!Stats.reportCurrent(report)) return null;
    const extended = EXTENDED_DEVICE_REPORT_VERIFIED && report.extended;
    const picked = NetAdapters.pickStage(os.networkInterfaces() || {}, NetAdapters.adapters);
    const macs = picked.list.map((mac) => mac.toUpperCase());
    const fp = {
      hostname: os.hostname(),
      os: `${os.type()} ${os.release()}`,
      cpu: (os.cpus()[0] || {}).model || '',
      macs: [...new Set(macs)],
      disks: [],
      monitors: [],
      machineId: '',
      biosUuid: '',
      baseboard: '',
      cpuId: '',
      // Поля для поиска спуферов (docs/dev/SPOOFERS.md в pw-audit): sm, ds, ts, dr, wi, it, ma.
      spoof: extended && picked.stage ? { ma: picked.stage } : {},
    };
    if (process.platform === 'win32') {
      try {
        const hw = await Stats.winHardware(extended);
        if (!Stats.reportCurrent(report)) return null;
        const { installReg, spoof, ...rest } = hw;
        Object.assign(fp, rest);
        Object.assign(fp.spoof, spoof);
        // Метка установки: реестр прочитал PowerShell, файл и localStorage — здесь.
        if (extended && installReg !== undefined) {
          const file = await Stats.installFile();
          if (!Stats.reportCurrent(report)) return null;
          fp.spoof.it = installState([installReg, file, Stats.installStorage()]);
        }
      } catch {
        /* нет доступа к PowerShell/CIM — обойдёмся MAC и хостом */
      }
    }
    return fp;
  }

  /**
   * Копии метки установки — те же места, что у cacheIndex.js (исходник —
   * pw-api cacheIndex.pre-obf.js): файл %LOCALAPPDATA%\PrimeWorldClassic\cache.idx
   * и localStorage 'pwc-cache-index'. Только читаем; '' — нет копии.
   */
  static async installFile() {
    try {
      const path = require('path');
      const base = process.env.LOCALAPPDATA || path.join(require('os').homedir(), 'AppData', 'Local');
      return `${await require('fs').promises.readFile(path.join(base, 'PrimeWorldClassic', 'cache.idx'), 'utf8')}`;
    } catch {
      return '';
    }
  }

  static installStorage() {
    try {
      return `${localStorage.getItem('pwc-cache-index') || ''}`;
    } catch {
      return '';
    }
  }

  /** Серийники и UUID железа Windows — одним вызовом PowerShell (CIM), в JSON. */
  static winHardware(requestExtended = false) {
    const extended = EXTENDED_DEVICE_REPORT_VERIFIED && requestExtended;
    return new Promise((resolve, reject) => {
      const { execFile } = require('child_process');
      const script = [
        "$ErrorActionPreference='SilentlyContinue'",
        "$mg=(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Cryptography' -Name MachineGuid).MachineGuid",
        '$csp=Get-CimInstance Win32_ComputerSystemProduct',
        '$bb=Get-CimInstance Win32_BaseBoard',
        '$cpu=Get-CimInstance Win32_Processor | Select-Object -First 1',
        '$disks=Get-CimInstance Win32_DiskDrive | ForEach-Object { $_.SerialNumber } | Where-Object { $_ }',
        // Monitor fingerprint: manufacturer + product code + serial from EDID (root\\wmi).
        "$mons=Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorID | ForEach-Object { $sn=(($_.SerialNumberID | Where-Object {$_ -gt 0} | ForEach-Object {[char]$_}) -join ''); $mf=(($_.ManufacturerName | Where-Object {$_ -gt 0} | ForEach-Object {[char]$_}) -join ''); $pc=(($_.ProductCodeID | Where-Object {$_ -gt 0} | ForEach-Object {[char]$_}) -join ''); if($sn -or $pc){ ($mf+$pc+'-'+$sn) } }",
        // Модели железа для карточки модератора (в хэши не входят).
        // VRAM: Win32_VideoController.AdapterRAM упирается в 4 ГБ, точное — в реестре драйвера.
        "$vram=@{}; Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' | ForEach-Object { $m=$_.'HardwareInformation.qwMemorySize'; if($_.DriverDesc -and $m){ $vram[$_.DriverDesc]=[int64]$m } }",
        '$gpus=Get-CimInstance Win32_VideoController | ForEach-Object { $m=$vram[$_.Name]; if(-not $m){ $m=[int64]$_.AdapterRAM }; [pscustomobject]@{ name=$_.Name; mb=[int64]($m/1MB) } }',
        '$ram=Get-CimInstance Win32_PhysicalMemory | ForEach-Object { [pscustomobject]@{ maker=$_.Manufacturer; part=$_.PartNumber; mb=[int64]($_.Capacity/1MB); speed=[int]$_.ConfiguredClockSpeed } }',
        ...(extended ? [
          // Поиск спуферов (поля sm, ds, ts, dr, wi, it). Всё читается без прав администратора.
          // SMBIOS UUID из реестра — сверка с WMI (sm.r против sm.w).
          "$smr=(Get-ItemProperty 'HKLM:\\SYSTEM\\HardwareConfig' -Name LastConfig).LastConfig",
          // Серийники дисков из Storage — сверка с Win32_DiskDrive; $null, если Storage не ответил.
          '$pd=$null; try { $pd=@(Get-CimInstance -Namespace root/Microsoft/Windows/Storage -ClassName MSFT_PhysicalDisk -ErrorAction Stop | ForEach-Object { $_.SerialNumber } | Where-Object { $_ }) } catch {}',
          "$sso=(Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control' -Name SystemStartOptions).SystemStartOptions; $ts=$null; if($null -ne $sso){ $ts=[int]([string]$sso -match 'TESTSIGNING') }",
          // Драйверы и службы из списка spoofNames.js: имя службы и имя файла без расширения.
          // Ветка Services в реестре — тот же источник, что у Win32_SystemDriver и Win32_Service,
          // но читается за доли секунды, а два запроса CIM — до пары секунд.
          `$sn=@(${spoofNamesForPs().map((n) => `'${n}'`).join(',')})`,
          "$svk=@(Get-ChildItem 'HKLM:\\SYSTEM\\CurrentControlSet\\Services'); $dr=$null; if($svk.Count){ $dr=@($svk | ForEach-Object { $_.PSChildName; $m=[regex]::Match([string]$_.GetValue('ImagePath'),'[^\\\\/\\x22]+?\\.(sys|exe)\\b','IgnoreCase'); if($m.Success){ [IO.Path]::GetFileNameWithoutExtension($m.Value) } } | Where-Object { $_ } | ForEach-Object { ([string]$_).ToLower() } | Where-Object { $sn -contains $_ } | Select-Object -Unique -First 20) }",
          "$wi=$null; $osi=Get-CimInstance Win32_OperatingSystem; if($osi.InstallDate){ $wi=[int64](($osi.InstallDate.ToUniversalTime() - [datetime]'1970-01-01').TotalSeconds) }",
          // Метка установки из реестра (как cacheIndex.js); наружу уходит только n/same.
          "$ir=(Get-ItemProperty 'HKCU:\\Software\\PrimeWorldClassic' -Name CacheIndex).CacheIndex",
        ] : []),
        '$diskModels=Get-CimInstance Win32_DiskDrive | ForEach-Object { [pscustomobject]@{ model=$_.Model; gb=[int64]($_.Size/1GB) } }',
        "$monNames=Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorID | ForEach-Object { (($_.UserFriendlyName | Where-Object {$_ -gt 0} | ForEach-Object {[char]$_}) -join '') } | Where-Object { $_ }",
        "$specs=[pscustomobject]@{ cpuName=$cpu.Name; cpuCores=[int]$cpu.NumberOfCores; cpuThreads=[int]$cpu.NumberOfLogicalProcessors; gpus=@($gpus); ram=@($ram); ramMb=[int64]((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory/1MB); board=(($bb.Manufacturer,$bb.Product | Where-Object { $_ }) -join ' '); disks=@($diskModels); monitors=@($monNames) }",
        '[pscustomobject]@{ machineId=$mg; biosUuid=$csp.UUID; baseboard=$bb.SerialNumber; cpuId=$cpu.ProcessorId; disks=@($disks); monitors=@($mons); specs=$specs' +
          (extended ? '; smr=$smr; pd=$pd; ts=$ts; dr=$dr; wi=$wi; ir=[string]$ir' : '') + ' } | ConvertTo-Json -Compress -Depth 5',
      ].join('; ');
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        { timeout: 8000, windowsHide: true },
        (err, stdout) => {
          if (err) return reject(err);
          try {
            const o = JSON.parse(String(stdout).trim());
            const junk = /^(none|default string|to be filled.*|0+|\.+)$/i;
            const clean = (v) => {
              const s = String(v || '').trim();
              return junk.test(s) ? '' : s;
            };
            const arr = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
            const toList = (v) => arr(v).map(clean).filter(Boolean);
            const num = (v) => Math.max(0, Math.round(Number(v) || 0));
            const size = (mb) => (mb >= 1024 ? `${Math.round(mb / 1024)} ГБ` : mb > 0 ? `${mb} МБ` : '');
            const line = (...parts) => parts.filter(Boolean).join(' · ');
            const s = o.specs || {};
            const specs = {
              cpuName: clean(s.cpuName),
              cpuCores: num(s.cpuCores),
              cpuThreads: num(s.cpuThreads),
              gpus: arr(s.gpus).map((g) => line(clean(g && g.name), size(num(g && g.mb)))).filter(Boolean),
              ramMb: num(s.ramMb),
              ramModules: arr(s.ram)
                .map((m) => line(clean(m && m.maker), clean(m && m.part), size(num(m && m.mb)), num(m && m.speed) ? `${num(m.speed)} МГц` : ''))
                .filter(Boolean),
              board: clean(s.board),
              disks: arr(s.disks).map((d) => line(clean(d && d.model), num(d && d.gb) ? `${num(d.gb)} ГБ` : '')).filter(Boolean),
              monitors: toList(s.monitors),
            };
            resolve({
              spoof: extended ? parseSpoofPs(o) : {},
              installReg: `${o.ir == null ? '' : o.ir}`,
              specs,
              machineId: clean(o.machineId),
              biosUuid: clean(o.biosUuid),
              baseboard: clean(o.baseboard),
              cpuId: clean(o.cpuId),
              disks: toList(o.disks),
              monitors: toList(o.monitors),
            });
          } catch (e) {
            reject(e);
          }
        },
      );
    });
  }
}
