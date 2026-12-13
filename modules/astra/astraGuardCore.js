/*
 * Astra Guard — чистые функции определителя (без NW.js, Node и DOM).
 *
 * Здесь только логика: разбор правил с сервера, сравнение процессов с признаками,
 * уровни находок, разбор целостности и очередь событий. Ввод-вывод (PowerShell, файлы,
 * сеть) — в astraGuard.js. Смоук: node tools/astra_guard_smoke.js.
 *
 * Контракт с сервером — pw-audit docs/astra/GUARD.md. Наружу уходит только совпадение
 * с признаком: ruleId, уровень, имя exe (без папок), sha256, издатель подписи, путь файла
 * игры относительно её папки. Список процессов, пути и заголовки окон не уходят никогда.
 */

export const GUARD_EVENT_TYPES = ['tool.detected', 'battle.blocked', 'integrity.failed', 'guard.error'];
export const GUARD_LEVELS = ['confirmed', 'suspect', 'info'];

// ruleId для battle.blocked, когда бой закрыт из-за целостности (признака у неё нет)
export const INTEGRITY_RULE_ID = 'integrity';

export const DEFAULT_POLICY = {
  shadow: false,
  blockConfirmed: false,
  blockIntegrity: false,
  recheckSeconds: 60,
  autoSanction: false,
  autoBanHours: 0,
};

const SHA_RE = /^[0-9a-f]{64}$/;
const RULE_ID_RE = /^[a-z0-9_]{0,40}$/;

const lowerList = (value) =>
  (Array.isArray(value) ? value : value == null ? [] : [value])
    .map((x) => `${x ?? ''}`.trim().toLowerCase())
    .filter(Boolean);

/** Имя файла из пути (и с «\», и с «/»), в нижнем регистре. */
export function baseName(path) {
  const s = `${path || ''}`;
  const cut = Math.max(s.lastIndexOf('\\'), s.lastIndexOf('/'));
  return (cut >= 0 ? s.slice(cut + 1) : s).trim();
}

/** Путь файла игры из эталона: только относительный, без «..», с «/». null — отклонён. */
export function safeGamePath(path) {
  const s = `${path || ''}`.replace(/\\/g, '/').replace(/^\.\/+/, '').trim();
  if (!s || s.length > 200 || s.startsWith('/') || /^[a-z]:/i.test(s)) return null;
  if (s.split('/').some((part) => part === '..' || part === '')) return null;
  return s;
}

/** Ответ GET …/guard/rules → нормальный вид. null — ответ не годится. */
export function normalizeRules(raw) {
  if (!raw || typeof raw !== 'object' || raw.ok === false) return null;
  if (!Array.isArray(raw.signatures)) return null;
  const policyIn = raw.policy && typeof raw.policy === 'object' ? raw.policy : {};
  const policy = { ...DEFAULT_POLICY };
  for (const key of ['shadow', 'blockConfirmed', 'blockIntegrity', 'autoSanction']) {
    if (key in policyIn) policy[key] = policyIn[key] === true;
  }
  const recheck = Number(policyIn.recheckSeconds);
  // не чаще раза в 30 с и не реже раза в 10 мин — даже если сервер прислал иное
  policy.recheckSeconds = Number.isFinite(recheck) && recheck > 0 ? Math.min(600, Math.max(30, Math.round(recheck))) : DEFAULT_POLICY.recheckSeconds;
  policy.autoBanHours = Math.max(0, Number(policyIn.autoBanHours) || 0);
  // в тени сервер и так шлёт blockConfirmed/blockIntegrity = false; на случай расхождения — не блокируем
  if (policy.shadow) {
    policy.blockConfirmed = false;
    policy.blockIntegrity = false;
  }

  const signatures = [];
  for (const sig of raw.signatures) {
    if (!sig || typeof sig !== 'object') continue;
    const id = `${sig.id || ''}`.trim().toLowerCase();
    if (!id || !RULE_ID_RE.test(id)) continue;
    const match = sig.match && typeof sig.match === 'object' ? sig.match : {};
    const rule = {
      id,
      name: `${sig.name || id}`.slice(0, 120),
      level: sig.level === 'confirmed' ? 'confirmed' : 'suspect',
      exeName: lowerList(match.exeName).map(baseName),
      windowTitle: lowerList(match.windowTitle),
      sha256: lowerList(match.sha256).filter((x) => SHA_RE.test(x)),
      signer: lowerList(match.signer),
      message: `${sig.message || ''}`.slice(0, 500),
      howToFix: `${sig.howToFix || ''}`.slice(0, 500),
    };
    if (!rule.exeName.length && !rule.windowTitle.length && !rule.sha256.length && !rule.signer.length) continue;
    signatures.push(rule);
  }

  let integrity = null;
  if (raw.integrity && typeof raw.integrity === 'object' && Array.isArray(raw.integrity.files)) {
    const files = [];
    const seen = new Set();
    for (const file of raw.integrity.files) {
      const path = safeGamePath(file?.path);
      const sha = `${file?.sha256 || ''}`.toLowerCase();
      const size = Number(file?.size);
      if (!path || !SHA_RE.test(sha) || !Number.isFinite(size) || size < 0 || seen.has(path.toLowerCase())) continue;
      seen.add(path.toLowerCase());
      files.push({ path, sha256: sha, size });
    }
    if (files.length) integrity = { gameVersion: `${raw.integrity.gameVersion || ''}`, files };
  }

  return { version: Number(raw.version) || 0, policy, signatures, integrity };
}

/** Нужны ли заголовки окон (есть ли признаки по окну). */
export function needsWindowTitles(rules) {
  return Boolean(rules?.signatures?.some((s) => s.windowTitle.length));
}

/** Есть ли признаки по хешу (тогда имеет смысл «глубокий» проход по хешам exe). */
export function needsDeepHash(rules) {
  return Boolean(rules?.signatures?.some((s) => s.sha256.length));
}

/**
 * Кандидаты по имени exe и заголовку окна. processes: [{pid, name, path, title}].
 * Возвращает [{proc, sig, by}] — по одному на пару «процесс + признак».
 */
export function findCandidates(processes, rules) {
  const out = [];
  if (!rules?.signatures?.length || !Array.isArray(processes)) return out;
  for (const proc of processes) {
    const names = new Set([`${proc?.name || ''}`.trim().toLowerCase(), baseName(proc?.path).toLowerCase()].filter(Boolean));
    const title = `${proc?.title || ''}`.toLowerCase();
    for (const sig of rules.signatures) {
      let by = '';
      if (sig.exeName.some((n) => names.has(n))) by = 'exeName';
      else if (title && sig.windowTitle.some((t) => title.includes(t))) by = 'windowTitle';
      if (by) out.push({ proc, sig, by });
    }
  }
  return out;
}

/** Признаки, у которых в match.sha256 есть этот хеш. */
export function signaturesByHash(sha256, rules) {
  const sha = `${sha256 || ''}`.toLowerCase();
  if (!SHA_RE.test(sha)) return [];
  return (rules?.signatures || []).filter((s) => s.sha256.includes(sha));
}

/** Совпадает ли издатель подписи с признаком (без учёта регистра; CN или вся строка Subject). */
export function signerMatches(sig, signer) {
  const values = lowerList(Array.isArray(signer) ? signer : [signer]);
  return values.some((v) => sig.signer.includes(v));
}

/**
 * Уровень находки (GUARD.md): признак «confirmed» и совпал sha256 или signer → confirmed;
 * иначе → suspect. facts: {sha256, signer: [строки издателя]}.
 */
export function classify(sig, facts = {}) {
  const sha = `${facts.sha256 || ''}`.toLowerCase();
  const byHash = Boolean(sha) && sig.sha256.includes(sha);
  const bySigner = signerMatches(sig, facts.signer || []);
  return {
    level: sig.level === 'confirmed' && (byHash || bySigner) ? 'confirmed' : 'suspect',
    byHash,
    bySigner,
  };
}

/** Ключ находки — чтобы не слать одно и то же каждую перепроверку. */
export function findingKey(finding) {
  return [finding.ruleId, finding.level, (finding.exe || '').toLowerCase(), finding.sha256 || '', (finding.signer || '').toLowerCase()].join('|');
}

/** Издатель для отправки: из найденных строк — та, что совпала с признаком, иначе первая (≤128). */
export function pickSigner(sig, signers) {
  const list = (signers || []).map((s) => `${s || ''}`.trim()).filter(Boolean);
  const hit = list.find((s) => sig.signer.includes(s.toLowerCase()));
  return (hit || list[0] || '').slice(0, 128);
}

/**
 * Разбор целостности без чтения файлов.
 * files — эталон [{path, sha256, size}]; stats — Map(path → {size, mtimeMs} | null — нет файла);
 * cache — Map(path → {size, mtimeMs, sha256}) от прошлых проверок.
 * → {failures: [{path, reason, sha256?}], toHash: [{path, size, mtimeMs}], ok: число}
 */
export function integrityPlan(files, stats, cache) {
  const failures = [];
  const toHash = [];
  let ok = 0;
  for (const file of files || []) {
    const st = stats.get(file.path);
    if (!st) {
      failures.push({ path: file.path, reason: 'missing' });
      continue;
    }
    if (st.size !== file.size) {
      failures.push({ path: file.path, reason: 'size' });
      continue;
    }
    const cached = cache.get(file.path);
    if (cached && cached.size === st.size && cached.mtimeMs === st.mtimeMs && SHA_RE.test(cached.sha256 || '')) {
      if (cached.sha256 === file.sha256) ok++;
      else failures.push({ path: file.path, reason: 'hash', sha256: cached.sha256 });
      continue;
    }
    toHash.push({ path: file.path, size: st.size, mtimeMs: st.mtimeMs });
  }
  return { failures, toHash, ok };
}

/** Сверить посчитанный хеш с эталоном. → null (совпал) или находка. */
export function integrityCompare(file, sha256) {
  const sha = `${sha256 || ''}`.toLowerCase();
  return sha === file.sha256 ? null : { path: file.path, reason: 'hash', sha256: SHA_RE.test(sha) ? sha : undefined };
}

/**
 * Массовое расхождение — почти наверняка эталон от другой версии игры (обновление не
 * докачалось или эталон не пересобран), а не подмена. Тогда бой не закрываем.
 */
export function integrityMassMismatch(failures, total) {
  return failures.length > Math.max(20, Math.ceil(total * 0.3));
}

/** Время для события: ISO-8601 с местным смещением (как в GUARD.md). */
export function isoLocal(date = new Date()) {
  const pad = (n) => `${Math.abs(Math.trunc(n))}`.padStart(2, '0');
  const off = -date.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(off / 60)}:${pad(off % 60)}`
  );
}

/**
 * Событие по контракту сервера. Лишних полей нет (сервер отклоняет событие с любым другим полем).
 * null — событие не годится (отправлять нельзя).
 */
export function makeEvent({ type, level, ruleId = '', gameId, details = {}, at = new Date() }) {
  if (!GUARD_EVENT_TYPES.includes(type)) return null;
  const event = { type, level: GUARD_LEVELS.includes(level) ? level : 'info', at: typeof at === 'string' ? at : isoLocal(at) };
  const rid = `${ruleId || ''}`.toLowerCase();
  if (rid) {
    if (!RULE_ID_RE.test(rid)) return null;
    event.ruleId = rid;
  } else if (type === 'tool.detected' || type === 'battle.blocked') {
    return null;
  }
  const gid = Number(gameId);
  if (Number.isInteger(gid) && gid >= 0 && gameId !== undefined && gameId !== null && gameId !== '') event.gameId = gid;

  const d = {};
  const exe = baseName(details.exe).slice(0, 64);
  if (exe) d.exe = exe;
  const sha = `${details.sha256 || ''}`.toLowerCase();
  if (SHA_RE.test(sha)) d.sha256 = sha;
  const signer = `${details.signer || ''}`.trim().slice(0, 128);
  if (signer) d.signer = signer;
  if (details.file) {
    const file = safeGamePath(details.file);
    if (!file) return null;
    d.file = file;
  }
  if (type === 'integrity.failed' && !d.file) return null;
  if (Object.keys(d).length) event.details = d;
  return event;
}

/**
 * Очередь событий: копится локально (без сети тоже), уходит пачками ≤ 20, повтор с растущей паузой.
 * storage — {load() → массив | null, save(массив)}; каждый элемент — {pid, ev}.
 * pid — чей аккаунт: событие уходит только с токеном того же игрока и наружу не попадает.
 */
export class GuardEventQueue {
  static MAX = 200;
  static BATCH = 20;
  static MAX_BODY = 30 * 1024;
  static MAX_AGE_MS = 7 * 24 * 3600 * 1000 - 3600 * 1000; // сервер берёт не старше 7 суток — с запасом час
  static BACKOFF_MIN_MS = 30 * 1000;
  static BACKOFF_MAX_MS = 30 * 60 * 1000;

  constructor(storage) {
    this.storage = storage;
    this.items = [];
    this.failures = 0;
    this.nextAt = 0;
    try {
      const list = storage?.load?.();
      if (Array.isArray(list)) this.items = list.filter((x) => x && x.ev && typeof x.ev.type === 'string').slice(-GuardEventQueue.MAX);
    } catch {}
  }

  save() {
    try {
      this.storage?.save?.(this.items);
    } catch {}
  }

  get size() {
    return this.items.length;
  }

  /** Добавить событие игрока pid; переполнение — выбрасываются самые старые. */
  push(pid, ev) {
    if (!ev || !(Number(pid) > 0)) return false;
    this.items.push({ pid: Number(pid), ev });
    if (this.items.length > GuardEventQueue.MAX) this.items.splice(0, this.items.length - GuardEventQueue.MAX);
    this.save();
    return true;
  }

  /** Выбросить устаревшие (сервер их всё равно отклонит). */
  prune(now = Date.now()) {
    const before = this.items.length;
    this.items = this.items.filter((x) => {
      const t = Date.parse(x.ev.at);
      return Number.isFinite(t) && now - t < GuardEventQueue.MAX_AGE_MS;
    });
    if (this.items.length !== before) this.save();
  }

  /** Можно ли слать сейчас (пауза после ошибки). */
  ready(now = Date.now()) {
    return now >= this.nextAt;
  }

  /** Следующая пачка игрока pid: ≤ BATCH событий и ≤ MAX_BODY байт тела. */
  batch(pid, limit = GuardEventQueue.BATCH) {
    const picked = [];
    let bytes = 16;
    for (const item of this.items) {
      if (item.pid !== Number(pid)) continue;
      const size = JSON.stringify(item.ev).length + 1;
      if (picked.length && bytes + size > GuardEventQueue.MAX_BODY) break;
      picked.push(item);
      bytes += size;
      if (picked.length >= limit) break;
    }
    return picked;
  }

  /** Пачка принята сервером (и принятые, и отклонённые — повторять их бессмысленно). */
  ack(picked) {
    const set = new Set(picked);
    this.items = this.items.filter((x) => !set.has(x));
    this.failures = 0;
    this.nextAt = 0;
    this.save();
  }

  /** Не вышло — пауза растёт вдвое: 30 с, 1 мин, 2 мин … 30 мин. retryAfterMs — подсказка сервера (429). */
  fail(now = Date.now(), retryAfterMs = 0) {
    this.failures++;
    const backoff = Math.min(GuardEventQueue.BACKOFF_MAX_MS, GuardEventQueue.BACKOFF_MIN_MS * 2 ** (this.failures - 1));
    this.nextAt = now + Math.max(backoff, Math.min(GuardEventQueue.BACKOFF_MAX_MS, retryAfterMs || 0));
    return this.nextAt - now;
  }
}
