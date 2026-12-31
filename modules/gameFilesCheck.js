// Проверка и починка файлов игры (../Game). Апдейтер сравнивает только размер и время файлов, поэтому
// испорченный архив сам не находит, а игра с ним закрывается («Pile file … corrupted» в её логе).
//
// Когда: игра сообщила о битом архиве; в фоне после обновления (только новые и изменившиеся файлы);
// по кнопке «Проверить файлы игры» в настройках замка.
// Как чиним: битый файл убираем в сторону, апдейтер возвращает его из ../Game/.git; если его нет или он не
// справился — качаем этот файл с зеркала. Хэш сверяем до замены. Не вышло — прежний файл возвращаем на место.
import { App } from './app.js';
import { CrashReport } from './crashReport.js';
import { Lang } from './lang.js';
import { NativeAPI } from './nativeApi.js';
import { PWGame } from './pwgame.js';
import { isDebugManifest } from './clientChannel.js';
import { MANIFEST_FILE, CheckAborted, checkFile, checkPile, corruptedPiles, isSafePath, mirrorUrls, parseGitIndex, parseManifest } from './gameFiles.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class GameFilesCheck {
  static GAME_DIR = '../Game';
  static STEAM_VALIDATE = 'steam://validate/3684820';
  static VERIFIED_KEY = 'pwGameFilesVerified'; // путь → «sha:размер:mtime» проверенного файла
  static REPAIRS_KEY = 'pwGameFilesRepairs'; // путь → [время починки]
  static LOG_KEY = 'pwGameFilesLog'; // последняя разобранная папка логов игры
  static BACKGROUND_DELAY_MS = 60 * 1000;
  static BACKGROUND_RETRY_MS = 5 * 60 * 1000;
  static BACKGROUND_PAUSE_MS = 15; // после каждых 4 МБ: проверка не должна мешать замку и диску
  static LOG_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
  static REPAIR_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
  static REPAIR_LIMIT = 2; // столько раз за неделю чиним файл сами
  static UPDATER_WAIT_MS = 15 * 60 * 1000;
  static DOWNLOAD_IDLE_MS = 30 * 1000;
  static STOP_WAIT_MS = 30 * 1000;

  static current = null; // идущая проверка
  static cancelled = false;
  static repairing = false;
  static request = null;
  static timer = 0;

  static supported() {
    return !!NativeAPI.status && !!NativeAPI.fileSystem && NativeAPI.platform === 'win32';
  }

  static join(...parts) {
    return NativeAPI.path.join(GameFilesCheck.GAME_DIR, ...parts);
  }

  static log(stage, extra = '') {
    return NativeAPI.logUpdate(`game-files-${stage}`, extra);
  }

  static readStore(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || '{}') || {};
    } catch {
      return {};
    }
  }

  static writeStore(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  // ---- Когда проверять ----

  // Лаунчер запущен или игра обновилась
  static schedule() {
    if (!GameFilesCheck.supported() || GameFilesCheck.cancelled) return;
    GameFilesCheck.checkLog().catch((error) => GameFilesCheck.log('error', String(error?.message || error)));
    GameFilesCheck.planBackground(GameFilesCheck.BACKGROUND_DELAY_MS);
  }

  static planBackground(delay) {
    clearTimeout(GameFilesCheck.timer);
    if (GameFilesCheck.cancelled) return;
    GameFilesCheck.timer = setTimeout(async () => {
      if (GameFilesCheck.current || !GameFilesCheck.isIdle()) return GameFilesCheck.planBackground(GameFilesCheck.BACKGROUND_RETRY_MS);
      const result = await GameFilesCheck.run({ background: true });
      if (result.status === 'aborted') GameFilesCheck.planBackground(GameFilesCheck.BACKGROUND_RETRY_MS);
      else GameFilesCheck.report(result, { background: true });
    }, delay);
  }

  static isIdle() {
    return NativeAPI.isSafeToRestart() && !NativeAPI.updateInProgress;
  }

  static async waitIdle() {
    while (!GameFilesCheck.cancelled && (GameFilesCheck.current || !GameFilesCheck.isIdle())) await sleep(2000);
  }

  // Игра писала в лог о битом архиве? Смотрим самую новую папку логов, каждую — один раз.
  static async checkLog() {
    if (!GameFilesCheck.supported()) return;
    const run = await CrashReport.runFolder(Date.now() - GameFilesCheck.LOG_MAX_AGE_MS);
    if (!run || PWGame.isGameRunning) return;
    let seen = '';
    try {
      seen = localStorage.getItem(GameFilesCheck.LOG_KEY) || '';
    } catch {}
    if (seen === run.folder) return;
    const names = await NativeAPI.fileSystem.promises.readdir(run.folderPath);
    const output = names.find((name) => /-output\.txt$/.test(name));
    const text = output && (await CrashReport.readTail(NativeAPI.path.join(run.folderPath, output), CrashReport.OUTPUT_TAIL));
    try {
      localStorage.setItem(GameFilesCheck.LOG_KEY, run.folder);
    } catch {}
    const piles = text ? corruptedPiles(text.toString('latin1')) : [];
    if (!piles.length) return;
    GameFilesCheck.log('reported', piles.join(','));
    let result;
    do {
      await GameFilesCheck.waitIdle();
      if (GameFilesCheck.cancelled) return;
      result = await GameFilesCheck.run({ only: piles.map((name) => `Packs/${name}`) });
    } while (result.status === 'aborted' || result.status === 'busy');
    GameFilesCheck.report(result.status === 'ok' ? { status: 'reportedOk', files: piles } : result);
  }

  // Кнопка в настройках; onProgress(0..100)
  static async manual(onProgress) {
    if (!GameFilesCheck.supported()) return GameFilesCheck.answer(Lang.text('windowsLauncherRequired'));
    if (GameFilesCheck.current) return GameFilesCheck.answer(Lang.text('gameFilesBusy'));
    if (!GameFilesCheck.isIdle()) return GameFilesCheck.answer(Lang.text('gameFilesNotNow'));
    const result = await GameFilesCheck.run({ manual: true, onProgress });
    GameFilesCheck.report(result, { manual: true });
  }

  // Перед перезагрузкой окна: колбэк fs/https после неё роняет процесс NW
  static async stop() {
    GameFilesCheck.cancelled = true;
    clearTimeout(GameFilesCheck.timer);
    if (!GameFilesCheck.current) return;
    GameFilesCheck.request?.destroy(new CheckAborted());
    await Promise.race([GameFilesCheck.current, sleep(GameFilesCheck.STOP_WAIT_MS)]);
  }

  // ---- Проверка ----

  static run(options = {}) {
    if (GameFilesCheck.current) return Promise.resolve({ status: 'busy' });
    const job = GameFilesCheck.runJob(options)
      .catch((error) => {
        if (error instanceof CheckAborted) return { status: 'aborted' };
        GameFilesCheck.log('error', String(error?.stack || error).split('\n').slice(0, 3).join(' | '));
        return { status: 'error', message: String(error?.message || error) };
      })
      .finally(() => {
        GameFilesCheck.current = null;
      });
    GameFilesCheck.current = job;
    return job;
  }

  static context({ background = false } = {}) {
    return {
      fs: NativeAPI.fileSystem,
      crypto: NativeAPI.crypto,
      zlib: NativeAPI.zlib,
      path: NativeAPI.path,
      aborted: () => GameFilesCheck.cancelled || (!GameFilesCheck.repairing && (PWGame.isGameRunning || NativeAPI.updateInProgress || (background && !NativeAPI.isSafeToRestart()))),
      pause: background ? () => sleep(GameFilesCheck.BACKGROUND_PAUSE_MS) : null,
    };
  }

  // Эталон: {kind: 'git'|'manifest'|'crc', rev, files}
  static async loadExpected() {
    const fsp = NativeAPI.fileSystem.promises;
    const rev = await NativeAPI.readContentRevision(GameFilesCheck.GAME_DIR);
    if (rev) {
      const files = parseGitIndex(await fsp.readFile(GameFilesCheck.join('.git', 'index')).catch(() => null));
      if (files?.length) return { kind: 'git', rev, files: files.filter((f) => isSafePath(f.path)) };
    }
    const manifest = parseManifest(await fsp.readFile(GameFilesCheck.join(MANIFEST_FILE), 'utf8').catch(() => ''));
    if (manifest) return { kind: 'manifest', ...manifest };
    const names = (await fsp.readdir(GameFilesCheck.join('Packs'))).filter((name) => /\.pile$/i.test(name));
    return { kind: 'crc', rev: '', files: names.map((name) => ({ path: `Packs/${name}` })) };
  }

  static async stamp(item) {
    try {
      const { size, mtimeMs } = await NativeAPI.fileSystem.promises.stat(GameFilesCheck.join(item.path));
      return { size, mark: `${String(item.sha || 'crc').slice(0, 12)}:${size}:${Math.round(mtimeMs)}` };
    } catch {
      return { size: 0, mark: '' };
    }
  }

  static async scan(expected, { background = false, only = null, onProgress = null } = {}) {
    const ctx = GameFilesCheck.context({ background });
    const wanted = only && new Set(only.map((p) => p.toLowerCase()));
    const items = expected.files.filter((f) => !wanted || wanted.has(f.path.toLowerCase()));
    const before = GameFilesCheck.readStore(GameFilesCheck.VERIFIED_KEY);
    const verified = wanted ? before : {};
    const queue = [];
    let total = 0;
    for (const item of items) {
      const { size, mark } = await GameFilesCheck.stamp(item);
      if (background && mark && before[item.path] === mark) {
        verified[item.path] = mark;
        continue;
      }
      total += size;
      queue.push({ item, mark });
    }
    let done = 0;
    ctx.onBytes = (n) => {
      done += n;
      onProgress?.(Math.min(99, Math.floor((done / Math.max(total, 1)) * 100)));
    };
    const bad = [];
    try {
      for (const { item, mark } of queue) {
        if (ctx.aborted()) throw new CheckAborted();
        const state = await GameFilesCheck.checkItem(ctx, expected, item);
        if (state === 'ok') verified[item.path] = mark;
        else if (state !== 'unreadable') bad.push({ ...item, state });
        else GameFilesCheck.log('unreadable', item.path);
      }
    } finally {
      // прерванная фоновая проверка потом продолжит с этого места
      GameFilesCheck.writeStore(GameFilesCheck.VERIFIED_KEY, verified);
    }
    return { bad, checked: queue.length };
  }

  static checkItem(ctx, expected, item) {
    const file = GameFilesCheck.join(item.path);
    return expected.kind === 'crc' ? checkPile(ctx, file) : checkFile(ctx, file, item.sha);
  }

  // Список Steam-сборки устарел, если архив цел по собственным CRC, но отличается от списка:
  // «чинить» по такому списку значило бы откатить игру на старую версию.
  static async manifestStale(bad) {
    for (const item of bad) {
      if (item.state !== 'bad') continue;
      if (!/\.pile$/i.test(item.path)) return true;
      if ((await checkPile(GameFilesCheck.context(), GameFilesCheck.join(item.path))) === 'ok') return true;
    }
    return false;
  }

  static async runJob(options) {
    const started = Date.now();
    // Отладочная оболочка: файлы игры там меняют руками
    if (options.background && isDebugManifest()) return { status: 'skipped' };
    let expected = await GameFilesCheck.loadExpected();
    // Без списка фоном не читаем: Steam сам сверяет то, что записал
    if (options.background && expected.kind === 'crc') return { status: 'skipped' };
    let { bad, checked } = await GameFilesCheck.scan(expected, options);
    if (bad.length && expected.kind === 'manifest' && (await GameFilesCheck.manifestStale(bad))) {
      GameFilesCheck.log('manifest-stale', bad.map((f) => f.path).join(','));
      if (options.background) return { status: 'skipped' };
      expected = { ...expected, kind: 'crc', files: expected.files.filter((f) => /\.pile$/i.test(f.path)) };
      ({ bad, checked } = await GameFilesCheck.scan(expected, options));
    }
    const files = bad.map((f) => f.path);
    if (checked) GameFilesCheck.log('checked', `kind=${expected.kind} files=${checked} bad=${files.join(',') || 'none'} ms=${Date.now() - started}`);
    if (!bad.length) return { status: 'ok', checked };
    if (expected.kind === 'crc') return { status: 'steam', files };

    const repairs = GameFilesCheck.readStore(GameFilesCheck.REPAIRS_KEY);
    const recent = (path) => (repairs[path] || []).filter((at) => started - at < GameFilesCheck.REPAIR_WINDOW_MS);
    const again = files.some((path) => recent(path).length >= GameFilesCheck.REPAIR_LIMIT);
    if (again && !options.manual) return { status: 'again', files };

    const context = GameFilesCheck.context(options);
    if (context.aborted()) throw new CheckAborted();
    const result = await GameFilesCheck.repair(expected, bad);
    GameFilesCheck.log('repair', `status=${result.status} files=${files.join(',')}`);
    if (result.status !== 'repaired') return result;
    for (const path of files) repairs[path] = [...recent(path), started];
    GameFilesCheck.writeStore(GameFilesCheck.REPAIRS_KEY, repairs);
    return { ...result, again };
  }

  // ---- Починка ----

  static async repair(expected, bad) {
    const fsp = NativeAPI.fileSystem.promises;
    // .git не попадает под очистку апдейтера и лежит на том же томе: перенос файла мгновенный
    const store = expected.kind === 'git' ? GameFilesCheck.join('.git', 'pw-repair') : GameFilesCheck.join('pw-repair');
    const files = bad.map((f) => f.path);
    const moved = [];
    GameFilesCheck.repairing = true;
    try {
      try {
        await fsp.rm(store, { recursive: true, force: true });
        await fsp.mkdir(store, { recursive: true });
        const probe = GameFilesCheck.join('Packs', '.pw-write-test');
        await fsp.writeFile(probe, '');
        await fsp.rm(probe, { force: true });
      } catch (error) {
        GameFilesCheck.log('no-access', String(error?.code || error));
        return { status: error?.code === 'ENOSPC' ? 'noSpace' : 'noAccess', files };
      }
      for (const [i, item] of bad.entries()) {
        const backup = NativeAPI.path.join(store, `${i}.old`);
        try {
          await fsp.rename(GameFilesCheck.join(item.path), backup);
          moved.push({ item, backup });
        } catch (error) {
          if (error?.code === 'ENOENT') continue;
          GameFilesCheck.log('locked', `${item.path} ${error?.code || error}`);
          return { status: 'locked', files: [item.path] };
        }
      }
      const updateFailed = PWGame.isUpdateFailed;
      if (expected.kind === 'git') await GameFilesCheck.runUpdater();
      const left = await GameFilesCheck.stillBad(expected, bad);
      for (const item of left.items) await GameFilesCheck.download(left.expected, item, store);
      const failed = left.items.length ? (await GameFilesCheck.stillBad(expected, bad)).items : [];
      // сбой апдейтера был только из-за этого файла, а он уже на месте
      if (left.items.length && !failed.length) PWGame.isUpdateFailed = updateFailed;
      return failed.length ? { status: 'failed', files: failed.map((f) => f.path) } : { status: 'repaired', files };
    } finally {
      for (const { item, backup } of moved) {
        // замены нет — прежний файл на место: игра без архива не запустится вовсе
        const file = GameFilesCheck.join(item.path);
        try {
          await fsp.access(file);
        } catch {
          await fsp.rename(backup, file).catch((error) => GameFilesCheck.log('restore-failed', `${item.path} ${error?.code || error}`));
        }
      }
      // не вернувшийся на место файл не удаляем
      const kept = await Promise.all(moved.map(({ item }) => fsp.access(GameFilesCheck.join(item.path)).then(() => true, () => false)));
      if (kept.every(Boolean)) await fsp.rm(store, { recursive: true, force: true }).catch(() => {});
      GameFilesCheck.repairing = false;
    }
  }

  // Апдейтер мог заодно привезти новую версию — сверяем с тем списком, что на диске сейчас
  static async stillBad(expected, bad) {
    const now = expected.kind === 'git' ? await GameFilesCheck.loadExpected() : expected;
    const actual = now.kind === expected.kind ? now : expected;
    const ctx = GameFilesCheck.context();
    const items = [];
    for (const { path } of bad) {
      const item = actual.files.find((f) => f.path === path);
      if (item && (await GameFilesCheck.checkItem(ctx, actual, item)) !== 'ok') items.push(item);
    }
    return { expected: actual, items };
  }

  static async runUpdater() {
    if (isDebugManifest()) return;
    try {
      await NativeAPI.fileSystem.promises.access(PWGame.PATH_UPDATE);
    } catch {
      return;
    }
    await NativeAPI.update(null, { background: true });
    const until = Date.now() + GameFilesCheck.UPDATER_WAIT_MS;
    while (NativeAPI.updateInProgress && Date.now() < until) await sleep(200);
  }

  static async download(expected, item, store) {
    if (NativeAPI.updateInProgress) return false; // апдейтер ещё пишет — не мешаем
    const fsp = NativeAPI.fileSystem.promises;
    const part = NativeAPI.path.join(store, 'download.part');
    const branch = await NativeAPI.updateBranch();
    const show = (update, total) => {
      try {
        NativeAPI.updateCallback?.({ update, title: update ? Lang.text('gameFilesDownloading') : '', total });
      } catch {}
    };
    // как при обновлении: в бой нельзя, пока файла нет на месте
    NativeAPI.updateInProgress = true;
    show(true, null);
    try {
      for (const url of mirrorUrls(expected.rev, branch, item.path)) {
        if (GameFilesCheck.cancelled) throw new CheckAborted();
        try {
          await GameFilesCheck.fetchFile(url, part, (done) => show(true, item.size ? Math.min(100, Math.floor((done / item.size) * 100)) : null));
          if ((await checkFile(GameFilesCheck.context(), part, item.sha)) !== 'ok') throw new Error('hash mismatch');
          await fsp.rm(GameFilesCheck.join(item.path), { force: true });
          await fsp.mkdir(NativeAPI.path.dirname(GameFilesCheck.join(item.path)), { recursive: true });
          await fsp.rename(part, GameFilesCheck.join(item.path));
          GameFilesCheck.log('downloaded', `${item.path} ${url}`);
          return true;
        } catch (error) {
          if (error instanceof CheckAborted) throw error;
          GameFilesCheck.log('download-failed', `${url} ${error?.message || error}`);
        }
      }
      return false;
    } finally {
      NativeAPI.updateInProgress = false;
      show(false, 0);
      NativeAPI.progress(-1);
    }
  }

  static fetchFile(url, target, onProgress, redirects = 3) {
    return new Promise((resolve, reject) => {
      const lib = url.startsWith('https:') ? NativeAPI.https : NativeAPI.http;
      const req = lib.get(url, { headers: { 'User-Agent': 'pw-launcher' }, timeout: GameFilesCheck.DOWNLOAD_IDLE_MS }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
          res.resume();
          resolve(GameFilesCheck.fetchFile(new URL(res.headers.location, url).toString(), target, onProgress, redirects - 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        const out = NativeAPI.fileSystem.createWriteStream(target);
        let done = 0;
        let failure = null;
        const fail = (error) => {
          failure ??= error;
          out.destroy();
        };
        res.on('data', (chunk) => onProgress((done += chunk.length)));
        res.on('error', fail);
        res.on('aborted', () => fail(new Error('aborted')));
        out.on('error', (error) => {
          failure ??= error;
          req.destroy();
        });
        // только после закрытия файла: его сразу переименовывают или перезаписывают
        out.on('close', () => (failure ? reject(failure) : resolve()));
        res.pipe(out);
      });
      GameFilesCheck.request = req;
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', reject);
      req.on('close', () => {
        if (GameFilesCheck.request === req) GameFilesCheck.request = null;
      });
    });
  }

  // ---- Что сказать игроку ----

  static TEXT = {
    repaired: 'gameFilesRepaired',
    steam: 'gameFilesSteam',
    again: 'gameFilesAgain',
    noAccess: 'gameFilesNoAccess',
    noSpace: 'updateNoSpace',
    locked: 'gameFilesLocked',
    failed: 'gameFilesFailed',
    reportedOk: 'gameFilesReportedOk',
  };

  static report(result, { background = false, manual = false } = {}) {
    if (GameFilesCheck.cancelled || result.status === 'skipped' || result.status === 'busy') return;
    if (result.status === 'ok') {
      if (manual) GameFilesCheck.answer(Lang.text('gameFilesOk'));
      return;
    }
    if (result.status === 'aborted' || result.status === 'error') {
      if (manual) GameFilesCheck.answer(result.status === 'error' ? Lang.text('fileCheckFailed') + result.message : Lang.text('gameFilesAborted'));
      return;
    }
    const names = result.files.map((path) => path.split('/').pop());
    const list = names.slice(0, 5).join(', ') + (names.length > 5 ? ` (+${names.length - 5})` : '');
    if (background && result.status === 'repaired') return App.notify(Lang.text('gameFilesRepaired').replace('{files}', list));
    // игрок уже в поиске или лобби — окно поверх него не открываем
    if (!NativeAPI.isSafeToRestart()) return App.error(Lang.text(GameFilesCheck.TEXT[result.status]).replace('{files}', list), 15000);
    const lines = [Lang.text(GameFilesCheck.TEXT[result.status]).replace('{files}', list)];
    if (result.status === 'repaired' && result.again) lines.push(Lang.text('gameFilesAdvice'));
    GameFilesCheck.showModal(lines, result.status === 'steam').catch((error) => console.error('game files: modal', error));
  }

  // Ответ на кнопку — окном: уведомления скрыты под окном настроек. В бою и поиске окно не открываем.
  static answer(text) {
    if (!NativeAPI.status || NativeAPI.isSafeToRestart()) GameFilesCheck.showModal([text], false).catch((error) => console.error('game files: modal', error));
    else App.error(text, 10000);
  }

  static async showModal(lines, steam) {
    const [{ DOM }, { domAudioPresets }, { Splash }] = await Promise.all([import('./dom.js'), import('./domAudioPresets.js'), import('./splash.js')]);
    const button = (text, style, onClick) => DOM({ tag: 'button', style, domaudio: domAudioPresets.defaultButton, event: ['click', onClick] }, text);
    const fragment = document.createDocumentFragment();
    fragment.append(
      DOM({ style: 'title-modal' }, DOM({ style: 'title-modal-text' }, Lang.text('gameFilesTitle'))),
      ...lines.map((line) => DOM({ style: 'splash-text' }, line)),
    );
    if (steam) {
      fragment.append(
        button(Lang.text('gameFilesSteamButton'), 'splash-content-button', () => {
          Splash.hide();
          App.OpenExternalLink(GameFilesCheck.STEAM_VALIDATE);
        }),
      );
    }
    fragment.append(button(Lang.text('close'), 'splash-content-button', () => Splash.hide()));
    Splash.show(fragment);
    Splash.raise(); // проверку запускают из окна настроек
  }
}
