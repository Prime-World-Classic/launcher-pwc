import { App } from '../app.js';
import { NativeAPI } from '../nativeApi.js';
import { Stats } from '../stats.js';
import { AstraTray } from './astraTray.js';
import { AstraReport } from './astraReport.js';
import { AstraUi } from './astraUi.js';
import { isTestManifest } from '../clientChannel.js';
import {
  normalizeRules,
  needsWindowTitles,
  needsDeepHash,
  findCandidates,
  signaturesByHash,
  classify,
  pickSigner,
  findingKey,
  integrityPlan,
  integrityCompare,
  integrityMassMismatch,
  makeEvent,
  GuardEventQueue,
  INTEGRITY_RULE_ID,
  baseName,
} from './astraGuardCore.js';

/*
 * Astra Guard — лаунчерная часть античита (контракт: pw-audit docs/astra/GUARD.md,
 * описание: docs/astra-guard-client.md).
 *
 * Это ОПРЕДЕЛИТЕЛЬ: список запущенных программ сравнивается со списком признаков с сервера
 * здесь, на компьютере игрока. На сервер уходит только совпадение (признак, уровень, имя exe,
 * sha256, издатель подписи) — список процессов, пути и заголовки окон наружу не уходят.
 * Работает только на Windows; на macOS/Linux все вызовы — пустые.
 *
 * Этапы:
 *  - перед боем (PWGame.start): процессы + целостность → «подтверждено» закрывает вход, если
 *    так велит policy; «похоже» — только событие модераторам; правил нет — бой не закрываем;
 *  - во время игры: перепроверка раз в policy.recheckSeconds, новая находка — событие и
 *    предупреждение игроку (игру не закрываем);
 *  - лаунчер перезапущен во время игры — находим PW_Game.exe по пути и продолжаем.
 */
export class AstraGuard {
  static RULES_URL = '/stats/backend/api/astra/launcher/v1/guard/rules';
  static EVENTS_URL = '/stats/backend/api/astra/launcher/v1/guard/events';

  static RULES_KEY = 'pwc-astra-guard-rules-v1';
  static QUEUE_KEY = 'pwc-astra-guard-queue-v1';
  static CACHE_FILE = 'astra-guard-cache.json';

  static GAME_DIR = '../Game';
  static GAME_EXE = '../Game/Bin/PW_Game.exe';

  // Сеть и время
  static FETCH_TIMEOUT_MS = 8000;
  static RULES_MIN_GAP_MS = 60 * 1000; // сервер: 40 запросов / 10 мин
  static RULES_FRESH_MS = 2 * 60 * 1000; // перед боем — не старше 2 мин
  static RULES_IN_GAME_MS = 10 * 60 * 1000; // во время игры — не старше 10 мин
  static RULES_CACHE_MAX_MS = 7 * 24 * 3600 * 1000; // последний удачный список — не старше недели
  static EVENTS_MIN_GAP_MS = 20 * 1000; // сервер: 30 запросов / 10 мин
  static REPEAT_MS = 30 * 60 * 1000; // одно и то же не шлём чаще (сервер всё равно склеит)

  // Нагрузка
  static PS_TIMEOUT_MS = 15000;
  static PS_MAX_BYTES = 4 * 1024 * 1024;
  static PREBATTLE_TIMEOUT_MS = 15000;
  static PREBATTLE_INTEGRITY_BUDGET_MS = 6000;
  static INGAME_INTEGRITY_BUDGET_MS = 3000;
  static WARMUP_INTEGRITY_BUDGET_MS = 10 * 60 * 1000;
  static WARMUP_DELAY_MS = 90 * 1000;
  static HASH_MAX_BYTES = 128 * 1024 * 1024; // exe больше — не хешируем
  static DEEP_HASH_PER_SCAN = 25; // «глубокий» проход: новых exe за проверку
  static DEEP_HASH_BUDGET_MS = 4000;
  static CANDIDATES_MAX = 12;
  static ATTACH_POLL_MS = 10 * 1000;

  static rules = null;
  static rulesAt = 0;
  static rulesFetchAt = 0;
  static rulesError = '';
  static rulesLoading = null;

  static queue = null;
  static noPid = [];
  static sending = false;
  static lastPostAt = 0;
  static flushTimer = 0;
  static batchLimit = GuardEventQueue.BATCH;
  static sentAt = new Map();

  static integrityCache = new Map();
  static integrityCacheLoaded = false;
  static integritySaveTimer = 0;
  static integrityRunning = null;
  static integrityWaiting = 0;
  static exeCache = new Map(); // путь → {size, mtimeMs, sha256}; только в памяти

  static game = null; // {kind: 'launched'|'attached'|'spectate', startedAt, pid?}
  static monitorTimer = 0;
  static monitorBusy = false;
  static seenInGame = new Set();
  static warnings = [];
  static attachTimer = 0;
  static attachWaiters = [];
  static attachReady = Promise.resolve(null);
  static guardErrorAt = 0;

  /** Windows и NW.js — иначе всё пустое. */
  static supported() {
    return Boolean(NativeAPI.status && NativeAPI.platform === 'win32' && NativeAPI.childProcess && NativeAPI.fileSystem);
  }

  static playerId() {
    return Number(App?.storage?.data?.id || 0) || 0;
  }

  static token() {
    const token = Stats.currentToken();
    // неподписанный launcher_dev_ сервер не пускает (401) — и не пробуем
    return token && token.indexOf('launcher_dev_') !== 0 ? token : '';
  }

  static abs(relative) {
    return NativeAPI.path.resolve(process.cwd(), relative);
  }

  static dataDir() {
    return NativeAPI.path.join(NativeAPI.os.homedir(), 'Prime World Classic');
  }

  // ---------- Запуск лаунчера ----------

  /** Из NativeAPI.init: подхват идущей игры, отложенная отправка очереди, прогрев кеша целостности. */
  static boot() {
    if (!AstraGuard.supported()) return;
    AstraGuard.getQueue();
    AstraGuard.attachReady = AstraGuard.detectRunningGame().catch((e) => {
      console.warn('astra: running game detection failed', e);
      return null;
    });
    setTimeout(() => AstraGuard.flush(), 30 * 1000);
    setTimeout(() => AstraGuard.warmUp(), AstraGuard.WARMUP_DELAY_MS);
  }

  /** Игра уже идёт (лаунчер перезапустили) — ищем PW_Game.exe именно этой установки. */
  static async detectRunningGame() {
    const list = await AstraGuard.processList(false);
    const exe = AstraGuard.abs(AstraGuard.GAME_EXE).toLowerCase();
    const proc = list.find((p) => p.path && p.path.toLowerCase() === exe);
    if (!proc || !(proc.pid > 0)) return null;
    AstraGuard.gameStarted({ kind: 'attached', pid: proc.pid });
    AstraGuard.attachTimer = setInterval(() => {
      if (!AstraGuard.pidAlive(proc.pid)) AstraGuard.attachedExited();
    }, AstraGuard.ATTACH_POLL_MS);
    return proc.pid;
  }

  static pidAlive(pid) {
    try {
      process.kill(pid, 0);
      return true;
    } catch (e) {
      return e && e.code === 'EPERM';
    }
  }

  /** Подхваченная игра ещё идёт (ждём проверку при запуске не дольше timeoutMs). */
  static async attachedGameAlive(timeoutMs = 5000) {
    if (!AstraGuard.supported()) return false;
    await Promise.race([AstraGuard.attachReady, new Promise((r) => setTimeout(r, timeoutMs))]);
    return Boolean(AstraGuard.game && AstraGuard.game.kind === 'attached' && AstraGuard.pidAlive(AstraGuard.game.pid));
  }

  /** PWGame.reconnect при уже идущей игре: не запускать вторую, а дождаться выхода этой. */
  static onAttachedExit(callback) {
    if (typeof callback === 'function') AstraGuard.attachWaiters.push(callback);
  }

  static attachedExited() {
    clearInterval(AstraGuard.attachTimer);
    AstraGuard.attachTimer = 0;
    AstraGuard.gameStopped();
    const waiters = AstraGuard.attachWaiters.splice(0);
    for (const cb of waiters) {
      try {
        cb();
      } catch (e) {
        console.error('astra: attached exit callback failed', e);
      }
    }
  }

  // ---------- Игра ----------

  /** Игра запущена (PWGame.start или подхват). kind: launched | attached | spectate. */
  static gameStarted({ kind = 'launched', pid = 0 } = {}) {
    if (!NativeAPI.status) return;
    AstraGuard.game = { kind, pid, startedAt: Date.now() };
    AstraGuard.seenInGame = new Set();
    AstraTray.enable();
    if (kind !== 'spectate') AstraReport.beforeGame();
    if (!AstraGuard.supported() || kind === 'spectate') return;
    AstraGuard.scheduleMonitor(5000);
  }

  /** Игра закрыта. */
  static gameStopped() {
    const game = AstraGuard.game;
    AstraGuard.game = null;
    clearTimeout(AstraGuard.monitorTimer);
    AstraGuard.monitorTimer = 0;
    AstraTray.disable();
    if (!game) return;
    AstraGuard.flush();
    const warnings = AstraGuard.warnings.splice(0);
    if (warnings.length) {
      setTimeout(() => AstraGuard.showWarnings(warnings), 800);
    }
    if (game.kind !== 'spectate') AstraReport.afterGame(game);
  }

  static isGameRunning() {
    return Boolean(AstraGuard.game);
  }

  static scheduleMonitor(delayMs) {
    clearTimeout(AstraGuard.monitorTimer);
    AstraGuard.monitorTimer = setTimeout(() => AstraGuard.monitorTick(), delayMs);
  }

  /** Перепроверка во время игры. Игру не закрываем: событие + предупреждение. */
  static async monitorTick() {
    if (!AstraGuard.game || AstraGuard.monitorBusy) return;
    AstraGuard.monitorBusy = true;
    let next = 60;
    try {
      const rules = await AstraGuard.getRules(AstraGuard.RULES_IN_GAME_MS);
      if (rules) {
        next = rules.policy.recheckSeconds;
        const scan = await AstraGuard.scan(rules);
        for (const f of scan.findings) {
          const key = findingKey(f);
          if (AstraGuard.seenInGame.has(key)) continue;
          AstraGuard.seenInGame.add(key);
          AstraGuard.reportFinding('tool.detected', f);
          if (f.level === 'confirmed') AstraGuard.warn(f);
        }
        const integ = await AstraGuard.checkIntegrity(rules, AstraGuard.INGAME_INTEGRITY_BUDGET_MS, true);
        if (integ.checked && !integ.mass) {
          for (const fail of integ.failures) {
            const key = `integrity|${fail.path}|${fail.reason}|${fail.sha256 || ''}`;
            if (AstraGuard.seenInGame.has(key)) continue;
            AstraGuard.seenInGame.add(key);
            AstraGuard.reportIntegrity(fail);
          }
        }
      } else {
        AstraGuard.reportGuardError();
      }
    } catch (e) {
      console.warn('astra: in-game check failed', e);
      AstraGuard.reportGuardError();
    } finally {
      AstraGuard.monitorBusy = false;
      AstraGuard.flush();
      if (AstraGuard.game) AstraGuard.scheduleMonitor(next * 1000);
    }
  }

  /** Предупреждение во время игры: уведомление Windows, а после игры — окно. */
  static warn(finding) {
    AstraGuard.warnings.push(finding);
    try {
      new Notification(`Astra: найдено «${finding.name}»`, {
        body: finding.message || 'Запрещённая программа запущена во время игры. Закройте её.',
        silent: false,
      });
    } catch {}
    AstraTray.setTooltip(`Astra: найдено «${finding.name}»`);
  }

  static showWarnings(findings) {
    AstraUi.modal({
      id: 'astra-guard-warning',
      title: 'Во время игры найдена запрещённая программа',
      danger: true,
      body: [
        ...findings.map((f) => AstraGuard.findingNode(f)),
        AstraUi.text('Сведения о находке переданы модераторам. Наказание назначает только модератор после проверки.', true),
      ],
      buttons: [{ text: 'Понятно', onClick: (ctx) => ctx.close() }],
    });
  }

  // ---------- Проверка перед боем ----------

  /**
   * Перед запуском игры (PWGame.start). → {ok: true} или {ok: false, findings, integrity}.
   * Не дольше PREBATTLE_TIMEOUT_MS: не успели — пускаем (и сообщаем об ошибке проверки).
   */
  static async preBattle() {
    if (!AstraGuard.supported()) return { ok: true };
    const timeout = new Promise((resolve) => setTimeout(() => resolve({ ok: true, timeout: true }), AstraGuard.PREBATTLE_TIMEOUT_MS));
    const result = await Promise.race([AstraGuard.runPreBattle(), timeout]).catch((e) => {
      console.warn('astra: pre-battle check failed', e);
      return { ok: true, error: true };
    });
    if (result.timeout || result.error) AstraGuard.reportGuardError();
    AstraGuard.flush();
    return result;
  }

  static async runPreBattle() {
    const rules = await AstraGuard.getRules(AstraGuard.RULES_FRESH_MS);
    if (!rules) {
      // правил нет и кеша нет — бой не закрываем (fail-open), ошибку отправим, когда будет связь
      AstraGuard.reportGuardError();
      return { ok: true, noRules: true };
    }
    const [scan, integrity] = await Promise.all([
      AstraGuard.scan(rules).catch((e) => {
        console.warn('astra: scan failed', e);
        AstraGuard.reportGuardError();
        return { findings: [], failed: true };
      }),
      AstraGuard.checkIntegrity(rules, AstraGuard.PREBATTLE_INTEGRITY_BUDGET_MS, false).catch((e) => {
        console.warn('astra: integrity failed', e);
        return { checked: false, failures: [] };
      }),
    ]);

    for (const f of scan.findings) AstraGuard.reportFinding('tool.detected', f);
    const integrityFailures = integrity.checked && !integrity.mass ? integrity.failures : [];
    for (const fail of integrityFailures.slice(0, 10)) AstraGuard.reportIntegrity(fail);
    if (integrity.checked && integrity.mass) AstraGuard.reportGuardError();

    const confirmed = scan.findings.filter((f) => f.level === 'confirmed');
    const blockTools = rules.policy.blockConfirmed && confirmed.length > 0;
    // Тестовая сборка (манифест Dev/Tests/Debug, как mmtest): расхождение файлов игры с эталоном —
    // только отчёт (integrity.failed выше), бой не закрываем, даже если сайт прислал
    // policy.blockIntegrity: эталон один на test и main, а тестеры получают новые exe/pile
    // раньше, чем его пересоберут. Основа — по policy.blockIntegrity с сайта.
    const blockIntegrity = !isTestManifest() && rules.policy.blockIntegrity && integrityFailures.length > 0;
    if (!blockTools && !blockIntegrity) return { ok: true, findings: scan.findings };

    if (blockTools) {
      for (const f of confirmed) AstraGuard.reportFinding('battle.blocked', f, true);
    }
    if (blockIntegrity) {
      AstraGuard.report({ type: 'battle.blocked', level: 'confirmed', ruleId: INTEGRITY_RULE_ID, details: { file: integrityFailures[0].path } }, true);
    }
    return { ok: false, findings: blockTools ? confirmed : [], integrity: blockIntegrity ? integrityFailures : [] };
  }

  /**
   * Окно «Astra: найдено …»: что найдено, почему закрыт вход, как исправить, «Проверить снова».
   * onClear — проверка прошла (запустить игру).
   */
  static showBlock(result, onClear) {
    const body = (res) => {
      const nodes = [];
      for (const f of res.findings || []) nodes.push(AstraGuard.findingNode(f));
      if (res.integrity?.length) {
        nodes.push(
          AstraUi.item(
            AstraUi.label('Что найдено'),
            AstraUi.text('Файлы игры отличаются от эталона текущей версии:'),
            AstraUi.list(res.integrity.slice(0, 8).map((x) => `${x.path} — ${x.reason === 'missing' ? 'нет файла' : x.reason === 'size' ? 'другой размер' : 'другое содержимое'}`)),
            AstraUi.label('Как исправить'),
            AstraUi.text('Закройте лаунчер и запустите его снова — обновление восстановит файлы. Если не поможет, переустановите игру.'),
          ),
        );
      }
      nodes.push(
        AstraUi.text(
          'Почему закрыт вход: подтверждённое нарушение (точное совпадение файла или подписи программы со списком запрещённых). Сведения переданы модераторам; наказание — только после их проверки.',
          true,
        ),
      );
      return nodes;
    };
    const title = (res) => {
      const first = res.findings?.[0];
      return first ? `Astra: найдено «${first.name}»` : 'Astra: файлы игры изменены';
    };
    const modal = AstraUi.modal({
      id: 'astra-guard-block',
      title: title(result),
      badge: 'Вход в бой закрыт',
      danger: true,
      body: body(result),
      buttons: [
        { text: 'Закрыть', plain: true, onClick: (ctx) => ctx.close() },
        {
          text: 'Проверить снова',
          onClick: async (ctx) => {
            ctx.setBusy(true);
            ctx.setBody([AstraUi.text('Astra проверяет…')]);
            const again = await AstraGuard.preBattle();
            ctx.setBusy(false);
            if (again.ok) {
              ctx.close();
              App.notify('Astra: проверка пройдена');
              onClear?.();
            } else {
              ctx.setBody(body(again));
              ctx.root.querySelector('.astra-modal__title span').textContent = title(again);
            }
          },
        },
      ],
    });
    return modal;
  }

  static findingNode(f) {
    return AstraUi.item(
      AstraUi.label('Что найдено'),
      AstraUi.text(`${f.name}${f.exe ? ` (${f.exe})` : ''}`),
      f.message ? AstraUi.text(f.message) : '',
      AstraUi.label('Как исправить'),
      AstraUi.text(f.howToFix || 'Закройте программу и нажмите «Проверить снова».'),
    );
  }

  // ---------- Правила ----------

  /** Правила не старше maxAgeMs; сеть недоступна — последний удачный список (не старше недели). */
  static async getRules(maxAgeMs = AstraGuard.RULES_FRESH_MS) {
    const now = Date.now();
    if (AstraGuard.rules && now - AstraGuard.rulesAt < maxAgeMs) return AstraGuard.rules;
    if (now - AstraGuard.rulesFetchAt >= AstraGuard.RULES_MIN_GAP_MS) {
      if (!AstraGuard.rulesLoading) {
        AstraGuard.rulesLoading = AstraGuard.fetchRules().finally(() => (AstraGuard.rulesLoading = null));
      }
      await AstraGuard.rulesLoading;
      if (AstraGuard.rules && Date.now() - AstraGuard.rulesAt < AstraGuard.RULES_CACHE_MAX_MS) return AstraGuard.rules;
    }
    if (AstraGuard.rules && now - AstraGuard.rulesAt < AstraGuard.RULES_CACHE_MAX_MS) return AstraGuard.rules;
    const cached = AstraGuard.loadCachedRules();
    if (cached) {
      AstraGuard.rules = cached.rules;
      AstraGuard.rulesAt = cached.at;
      return cached.rules;
    }
    return null;
  }

  static async fetchRules() {
    AstraGuard.rulesFetchAt = Date.now();
    const token = AstraGuard.token();
    if (!token) {
      AstraGuard.rulesError = 'no_token';
      return;
    }
    try {
      const res = await AstraGuard.fetchWithTimeout(`${Stats.origin}${AstraGuard.RULES_URL}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      });
      if (!res.ok) {
        AstraGuard.rulesError = `http_${res.status}`;
        return;
      }
      const rules = normalizeRules(await res.json());
      if (!rules) {
        AstraGuard.rulesError = 'bad_rules';
        return;
      }
      AstraGuard.rules = rules;
      AstraGuard.rulesAt = Date.now();
      AstraGuard.rulesError = '';
      try {
        localStorage.setItem(AstraGuard.RULES_KEY, JSON.stringify({ at: AstraGuard.rulesAt, rules }));
      } catch {}
    } catch (e) {
      AstraGuard.rulesError = e?.name === 'AbortError' ? 'timeout' : 'network';
    }
  }

  static loadCachedRules() {
    try {
      const data = JSON.parse(localStorage.getItem(AstraGuard.RULES_KEY) || 'null');
      if (!data || !data.rules || !(Date.now() - Number(data.at) < AstraGuard.RULES_CACHE_MAX_MS)) return null;
      // уже нормализованный вид: прогоняем ещё раз как «сырой» — чинит повреждённый кеш
      const rules = normalizeRules({
        ok: true,
        version: data.rules.version,
        policy: data.rules.policy,
        signatures: (data.rules.signatures || []).map((s) => ({ ...s, match: { exeName: s.exeName, windowTitle: s.windowTitle, sha256: s.sha256, signer: s.signer } })),
        integrity: data.rules.integrity,
      });
      return rules ? { at: Number(data.at), rules } : null;
    } catch {
      return null;
    }
  }

  static async fetchWithTimeout(url, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AstraGuard.FETCH_TIMEOUT_MS);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------- Процессы ----------

  /** PowerShell с пониженным приоритетом и таймаутом. '' — не вышло. */
  static runPowerShell(lines, timeoutMs = AstraGuard.PS_TIMEOUT_MS) {
    return new Promise((resolve) => {
      if (!AstraGuard.supported()) {
        resolve('');
        return;
      }
      const script = ['[Console]::OutputEncoding = [Text.Encoding]::UTF8', "$ErrorActionPreference = 'SilentlyContinue'", ...lines].join('\n');
      const encoded = Buffer.from(script, 'utf16le').toString('base64');
      let child;
      try {
        child = NativeAPI.childProcess.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
          windowsHide: true,
        });
      } catch {
        resolve('');
        return;
      }
      try {
        NativeAPI.os.setPriority(child.pid, NativeAPI.os.constants.priority.PRIORITY_BELOW_NORMAL);
      } catch {}
      NativeAPI.trackChildBeforeReload?.(child);
      const chunks = [];
      let total = 0;
      let done = false;
      const finish = (out) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(out);
      };
      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {}
        finish('');
      }, timeoutMs);
      child.stdout.on('data', (data) => {
        total += data.length;
        if (total <= AstraGuard.PS_MAX_BYTES) chunks.push(data);
      });
      child.stderr?.on('data', () => {});
      child.on('error', () => finish(''));
      child.on('close', () => finish(Buffer.concat(chunks).toString('utf8')));
    });
  }

  /** Запущенные программы: [{pid, name, path, title}] — только для сравнения здесь, наружу не уходят. */
  static async processList(withTitles) {
    const out = await AstraGuard.runPowerShell([
      '$t = @{}',
      withTitles ? 'Get-Process | Where-Object { $_.MainWindowTitle } | ForEach-Object { $t[[int]$_.Id] = $_.MainWindowTitle }' : '',
      'Get-CimInstance Win32_Process | ForEach-Object { "{0}`t{1}`t{2}`t{3}" -f $_.ProcessId, $_.Name, $_.ExecutablePath, ("" + $t[[int]$_.ProcessId] -replace "[`t`r`n]", " ") }',
    ]);
    if (!out || !/\t/.test(out)) throw new Error('process list unavailable');
    return out
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [pid, name, path, title] = line.split('\t');
        return { pid: Number(pid) || 0, name: (name || '').trim(), path: (path || '').trim(), title: (title || '').trim() };
      })
      .filter((p) => p.name);
  }

  /** Подписи файлов (Authenticode): Map(путь → {status, signers: [CN, Subject]}). */
  static async signatures(paths) {
    const map = new Map();
    if (!paths.length) return map;
    const quoted = paths.map((p) => `'${p.replace(/'/g, "''")}'`).join(',');
    const out = await AstraGuard.runPowerShell([
      `$paths = @(${quoted})`,
      'foreach ($p in $paths) { $s = Get-AuthenticodeSignature -LiteralPath $p; if ($s) { $c = $s.SignerCertificate; $subj = ""; if ($c) { $subj = $c.Subject }; "{0}`t{1}`t{2}" -f $p, $s.Status, $subj } }',
    ]);
    for (const line of (out || '').split(/\r?\n/)) {
      const [path, status, subject] = line.split('\t');
      if (!path) continue;
      const signers = [];
      const cn = /(?:^|,\s*)CN=(?:"([^"]+)"|([^,]+))/.exec(subject || '');
      if (cn) signers.push((cn[1] || cn[2]).trim());
      if (subject) signers.push(subject.trim());
      map.set(path.trim().toLowerCase(), { status: (status || '').trim(), signers });
    }
    return map;
  }

  /**
   * Проверка процессов по признакам. → {findings: [{ruleId, name, level, exe, sha256, signer, message, howToFix}]}.
   * Хеш и подпись считаем только для кандидатов (имя/окно) и, если в признаках есть хеши, для
   * ограниченного числа «несистемных» exe за проход (кеш по пути + размеру + времени изменения).
   */
  static async scan(rules) {
    if (!AstraGuard.supported() || !rules.signatures.length) return { findings: [] };
    const started = Date.now();
    const list = await AstraGuard.processList(needsWindowTitles(rules));
    const candidates = findCandidates(list, rules);

    if (needsDeepHash(rules)) {
      const windir = `${process.env.SystemRoot || process.env.windir || 'C:\\Windows'}`.toLowerCase();
      const seen = new Set(candidates.map((c) => c.proc.path.toLowerCase()));
      let fresh = 0;
      for (const proc of list) {
        if (Date.now() - started > AstraGuard.DEEP_HASH_BUDGET_MS) break;
        const key = proc.path.toLowerCase();
        if (!key || seen.has(key) || key.startsWith(windir)) continue;
        seen.add(key);
        const cachedBefore = AstraGuard.exeCache.has(key);
        if (!cachedBefore && fresh >= AstraGuard.DEEP_HASH_PER_SCAN) continue;
        const sha = await AstraGuard.exeHash(proc.path);
        if (!cachedBefore) fresh++;
        for (const sig of signaturesByHash(sha, rules)) candidates.push({ proc, sig, by: 'sha256' });
      }
    }

    const picked = candidates.slice(0, AstraGuard.CANDIDATES_MAX);
    const paths = [...new Set(picked.map((c) => c.proc.path).filter(Boolean))];
    const hashes = new Map();
    for (const p of paths) hashes.set(p.toLowerCase(), await AstraGuard.exeHash(p));
    const signs = await AstraGuard.signatures(paths).catch(() => new Map());

    const findings = [];
    const keys = new Set();
    for (const c of picked) {
      const key = c.proc.path.toLowerCase();
      const sha = hashes.get(key) || '';
      const sign = signs.get(key);
      // издатель засчитывается только при действительной подписи
      const signers = sign && sign.status === 'Valid' ? sign.signers : [];
      const verdict = classify(c.sig, { sha256: sha, signer: signers });
      const finding = {
        ruleId: c.sig.id,
        name: c.sig.name,
        level: verdict.level,
        exe: baseName(c.proc.path) || c.proc.name,
        sha256: sha,
        signer: pickSigner(c.sig, signers),
        message: c.sig.message,
        howToFix: c.sig.howToFix,
      };
      const fk = `${finding.ruleId}|${finding.exe.toLowerCase()}|${finding.sha256}`;
      if (keys.has(fk)) continue;
      keys.add(fk);
      findings.push(finding);
    }
    // подтверждённые — первыми (их показываем в окне)
    findings.sort((a, b) => (a.level === b.level ? 0 : a.level === 'confirmed' ? -1 : 1));
    return { findings };
  }

  /** sha256 exe с кешем по пути, размеру и времени изменения. '' — не вышло или файл слишком большой. */
  static async exeHash(path) {
    if (!path) return '';
    const key = path.toLowerCase();
    try {
      const st = await NativeAPI.fileSystem.promises.stat(path);
      const cached = AstraGuard.exeCache.get(key);
      if (cached && cached.size === st.size && cached.mtimeMs === st.mtimeMs) return cached.sha256;
      if (st.size > AstraGuard.HASH_MAX_BYTES) return '';
      const sha = await AstraGuard.hashFile(path, false);
      AstraGuard.exeCache.set(key, { size: st.size, mtimeMs: st.mtimeMs, sha256: sha });
      if (AstraGuard.exeCache.size > 2000) AstraGuard.exeCache.delete(AstraGuard.exeCache.keys().next().value);
      return sha;
    } catch {
      return '';
    }
  }

  /** sha256 файла потоком; gentle — с паузами (фоновая проверка не мешает игре). */
  static hashFile(path, gentle) {
    return new Promise((resolve) => {
      let stream;
      try {
        stream = NativeAPI.fileSystem.createReadStream(path, { highWaterMark: 1024 * 1024 });
      } catch {
        resolve('');
        return;
      }
      const hash = NativeAPI.crypto.createHash('sha256');
      let sincePause = 0;
      stream.on('data', (chunk) => {
        hash.update(chunk);
        if (!gentle) return;
        sincePause += chunk.length;
        if (sincePause >= 8 * 1024 * 1024) {
          sincePause = 0;
          stream.pause();
          setTimeout(() => stream.resume(), 25);
        }
      });
      stream.on('error', () => resolve(''));
      stream.on('end', () => resolve(hash.digest('hex')));
    });
  }

  // ---------- Целостность ----------

  /**
   * Сверка файлов игры с эталоном: размер — у всех, хеш — только у изменившихся с прошлой
   * проверки (кеш по размеру и времени изменения), в пределах budgetMs.
   * → {checked, failures, pending, total, mass}
   */
  static async checkIntegrity(rules, budgetMs, gentle) {
    if (!AstraGuard.supported() || !rules?.integrity) return { checked: false, failures: [] };
    if (NativeAPI.updateInProgress) return { checked: false, failures: [], reason: 'update' };
    // одна проверка за раз: фоновый прогрев и проверка перед боем делят кеш
    // фоновый прогрев уступает: проверка перед боем/в игре не ждёт его до конца
    AstraGuard.integrityWaiting++;
    try {
      while (AstraGuard.integrityRunning) await AstraGuard.integrityRunning.catch(() => {});
    } finally {
      AstraGuard.integrityWaiting--;
    }
    const yieldable = budgetMs >= AstraGuard.WARMUP_INTEGRITY_BUDGET_MS;
    let release;
    AstraGuard.integrityRunning = new Promise((r) => (release = r));
    try {
      AstraGuard.loadIntegrityCache();
      const files = rules.integrity.files;
      const root = AstraGuard.abs(AstraGuard.GAME_DIR);
      const stats = new Map();
      for (let i = 0; i < files.length; i += 32) {
        await Promise.all(
          files.slice(i, i + 32).map(async (f) => {
            try {
              const st = await NativeAPI.fileSystem.promises.stat(NativeAPI.path.join(root, f.path));
              stats.set(f.path, st.isFile() ? { size: st.size, mtimeMs: Math.trunc(st.mtimeMs) } : null);
            } catch {
              stats.set(f.path, null);
            }
          }),
        );
      }
      const plan = integrityPlan(files, stats, AstraGuard.integrityCache);
      const byPath = new Map(files.map((f) => [f.path, f]));
      const started = Date.now();
      let pending = 0;
      for (const item of plan.toHash) {
        if (Date.now() - started > budgetMs || (yieldable && (AstraGuard.integrityWaiting > 0 || AstraGuard.game))) {
          pending++;
          continue;
        }
        const sha = await AstraGuard.hashFile(NativeAPI.path.join(root, item.path), gentle);
        if (!sha) {
          pending++;
          continue;
        }
        AstraGuard.integrityCache.set(item.path, { size: item.size, mtimeMs: item.mtimeMs, sha256: sha });
        const fail = integrityCompare(byPath.get(item.path), sha);
        if (fail) plan.failures.push(fail);
      }
      AstraGuard.saveIntegrityCache();
      return { checked: true, failures: plan.failures, pending, total: files.length, mass: integrityMassMismatch(plan.failures, files.length) };
    } finally {
      AstraGuard.integrityRunning = null;
      release();
    }
  }

  /** Фоновый прогрев кеша целостности после запуска лаунчера — чтобы проверка перед боем была быстрой. */
  static async warmUp() {
    if (!AstraGuard.supported() || AstraGuard.game) return;
    try {
      const rules = await AstraGuard.getRules(AstraGuard.RULES_IN_GAME_MS);
      if (rules?.integrity) await AstraGuard.checkIntegrity(rules, AstraGuard.WARMUP_INTEGRITY_BUDGET_MS, true);
    } catch (e) {
      console.warn('astra: integrity warm-up failed', e);
    }
  }

  static cachePath() {
    return NativeAPI.path.join(AstraGuard.dataDir(), AstraGuard.CACHE_FILE);
  }

  static loadIntegrityCache() {
    if (AstraGuard.integrityCacheLoaded) return;
    AstraGuard.integrityCacheLoaded = true;
    try {
      const data = JSON.parse(NativeAPI.fileSystem.readFileSync(AstraGuard.cachePath(), 'utf8'));
      // кеш другой установки игры не годится
      if (data?.v !== 1 || data.root !== AstraGuard.abs(AstraGuard.GAME_DIR)) return;
      for (const [path, v] of Object.entries(data.files || {})) {
        if (v && typeof v.sha256 === 'string') AstraGuard.integrityCache.set(path, { size: Number(v.size), mtimeMs: Number(v.mtimeMs), sha256: v.sha256 });
      }
    } catch {}
  }

  static saveIntegrityCache() {
    clearTimeout(AstraGuard.integritySaveTimer);
    AstraGuard.integritySaveTimer = setTimeout(async () => {
      try {
        await NativeAPI.fileSystem.promises.mkdir(AstraGuard.dataDir(), { recursive: true });
        const files = Object.fromEntries(AstraGuard.integrityCache);
        await NativeAPI.fileSystem.promises.writeFile(AstraGuard.cachePath(), JSON.stringify({ v: 1, root: AstraGuard.abs(AstraGuard.GAME_DIR), files }));
      } catch (e) {
        console.warn('astra: integrity cache save failed', e);
      }
    }, 2000);
  }

  // ---------- События ----------

  static getQueue() {
    if (!AstraGuard.queue) {
      AstraGuard.queue = new GuardEventQueue({
        load: () => JSON.parse(localStorage.getItem(AstraGuard.QUEUE_KEY) || '[]'),
        save: (items) => localStorage.setItem(AstraGuard.QUEUE_KEY, JSON.stringify(items)),
      });
    }
    return AstraGuard.queue;
  }

  /** В очередь. force — даже если такое же уже было за последние 30 мин. */
  static report(fields, force = false) {
    const ev = makeEvent(fields);
    if (!ev) return false;
    const key = JSON.stringify([ev.type, ev.ruleId || '', ev.details || {}]);
    const now = Date.now();
    if (!force && now - (AstraGuard.sentAt.get(key) || 0) < AstraGuard.REPEAT_MS) return false;
    AstraGuard.sentAt.set(key, now);
    const pid = AstraGuard.playerId();
    if (pid > 0) {
      AstraGuard.getQueue().push(pid, ev);
    } else {
      // ещё не вошли в аккаунт (игру подхватили до входа) — допишем к первому вошедшему
      AstraGuard.noPid.push(ev);
      if (AstraGuard.noPid.length > 50) AstraGuard.noPid.shift();
    }
    return true;
  }

  static reportFinding(type, f, force = false) {
    return AstraGuard.report({ type, level: f.level, ruleId: f.ruleId, details: { exe: f.exe, sha256: f.sha256, signer: f.signer } }, force);
  }

  static reportIntegrity(fail) {
    return AstraGuard.report({ type: 'integrity.failed', level: 'suspect', details: { file: fail.path, sha256: fail.sha256 } });
  }

  /** «Проверка не удалась» — не чаще раза в 30 мин (подробностей сервер не принимает). */
  static reportGuardError() {
    const now = Date.now();
    if (now - AstraGuard.guardErrorAt < AstraGuard.REPEAT_MS) return;
    AstraGuard.guardErrorAt = now;
    AstraGuard.report({ type: 'guard.error', level: 'info' }, true);
  }

  /** Отправить очередь пачками ≤ 20. Ошибка — пауза растёт (30 с … 30 мин). */
  static async flush() {
    if (!NativeAPI.status || AstraGuard.sending) return;
    const queue = AstraGuard.getQueue();
    const pid = AstraGuard.playerId();
    if (pid > 0 && AstraGuard.noPid.length) {
      for (const ev of AstraGuard.noPid.splice(0)) queue.push(pid, ev);
    }
    queue.prune();
    const token = AstraGuard.token();
    if (!(pid > 0) || !token || !queue.size) return;
    const now = Date.now();
    const wait = Math.max(queue.nextAt - now, AstraGuard.lastPostAt + AstraGuard.EVENTS_MIN_GAP_MS - now);
    if (wait > 0) {
      AstraGuard.scheduleFlush(wait);
      return;
    }
    const picked = queue.batch(pid, AstraGuard.batchLimit);
    if (!picked.length) return;
    AstraGuard.sending = true;
    AstraGuard.lastPostAt = now;
    try {
      const res = await AstraGuard.fetchWithTimeout(`${Stats.origin}${AstraGuard.EVENTS_URL}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ events: picked.map((x) => x.ev) }),
      });
      if (res.ok) {
        queue.ack(picked);
        AstraGuard.batchLimit = GuardEventQueue.BATCH;
      } else if (res.status === 413) {
        // тело велико — делим пачку; одно событие не влезло — выбрасываем
        if (picked.length > 1) AstraGuard.batchLimit = Math.max(1, Math.floor(picked.length / 2));
        else queue.ack(picked);
      } else if (res.status === 400 || res.status === 422) {
        // сервер не принял пачку целиком — повтор ничего не даст
        queue.ack(picked);
      } else {
        const retryAfter = Number(res.headers.get('Retry-After')) * 1000 || 0;
        queue.fail(Date.now(), retryAfter);
      }
    } catch {
      queue.fail(Date.now());
    } finally {
      AstraGuard.sending = false;
    }
    if (queue.batch(pid, 1).length) AstraGuard.scheduleFlush(Math.max(AstraGuard.EVENTS_MIN_GAP_MS, queue.nextAt - Date.now()));
  }

  static scheduleFlush(delayMs) {
    if (AstraGuard.flushTimer) return;
    AstraGuard.flushTimer = setTimeout(() => {
      AstraGuard.flushTimer = 0;
      AstraGuard.flush();
    }, Math.max(1000, delayMs));
  }
}
