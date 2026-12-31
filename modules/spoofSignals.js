// Включать только при подтверждённом контракте /env и после проверки аудита.
// Это константа сборки: серверный nonce, конфигурация и настройки её не включают.
export const EXTENDED_DEVICE_REPORT_VERIFIED = false;

import { SPOOF_NAMES, SPOOF_NAMES_MAX } from './spoofNames.js';

// Поля отпечатка для поиска спуферов железа (контракт — docs/dev/SPOOFERS.md
// в pw-audit, раздел «Лаунчер»): sm, ds, ts, dr, wi, it, ma. Здесь только
// чистые функции без NW.js и DOM, чтобы их проверял tools/spoof_signals_smoke.js;
// сбор — Stats.winHardware / Stats.collectFingerprint (stats.js).
// Любое поле, которое не удалось прочитать, просто не попадает в отчёт.

const MAX_LIST = 16;
const MAX_LEN = 64;

const arr = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);

// Значения шлём как есть (только trim и обрезка длины): заглушки и нули —
// тоже сигнал (junk_values), их отбрасывает сервер, а не лаунчер.
const raw = (v) => (v == null ? '' : `${v}`.trim().slice(0, MAX_LEN));
const rawList = (v) => arr(v).map(raw).filter(Boolean).slice(0, MAX_LIST);

/** Имена для подстановки в PowerShell: только [a-z0-9_.-], иначе имя пропускается. */
export function spoofNamesForPs(names = SPOOF_NAMES) {
  return names.map((n) => `${n}`.toLowerCase()).filter((n) => /^[a-z0-9_.-]+$/.test(n));
}

/**
 * Разбор новых полей ответа PowerShell (см. Stats.winHardware): smr, pd, ts, dr, wi.
 * o.disks (Win32_DiskDrive) и o.biosUuid (Win32_ComputerSystemProduct) — те же,
 * что идут в d/u, но без отбрасывания заглушек.
 *
 * @returns {{sm?:{w?:string,r?:string}, ds?:{w:string[],s?:string[]}, ts?:0|1, dr?:string[], wi?:number}}
 */
export function parseSpoofPs(o) {
  const out = {};
  if (!o || typeof o !== 'object') return out;

  const sm = {};
  const w = raw(o.biosUuid);
  const r = raw(o.smr).replace(/[{}]/g, '');
  if (w) sm.w = w;
  if (r) sm.r = r;
  if (sm.w || sm.r) out.sm = sm;

  // ds.s — только если Storage ответил (null — запрос упал, [] — дисков нет).
  const ds = { w: rawList(o.disks) };
  if (o.pd != null) ds.s = rawList(o.pd);
  if (ds.w.length || ds.s) out.ds = ds;

  if (o.ts === 0 || o.ts === 1 || o.ts === true || o.ts === false) out.ts = o.ts ? 1 : 0;

  if (o.dr != null) {
    const allowed = new Set(spoofNamesForPs());
    out.dr = [...new Set(arr(o.dr).map((n) => raw(n).toLowerCase()))].filter((n) => allowed.has(n)).slice(0, SPOOF_NAMES_MAX);
  }

  const wi = Math.round(Number(o.wi) || 0);
  // До 1995 и из будущего — мусор, не шлём.
  if (wi > 788918400 && wi < Date.now() / 1000 + 86400) out.wi = wi;

  return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Метка установки в трёх местах (как хранит cacheIndex: реестр HKCU, файл в
 * %LOCALAPPDATA%, localStorage) → {n: сколько копий годные, same: все годные
 * совпадают}. Сами значения наружу не уходят.
 */
export function installState(values) {
  const found = arr(values)
    .map((v) => `${v == null ? '' : v}`.trim().toLowerCase())
    .filter((v) => UUID.test(v));
  return { n: found.length, same: new Set(found).size <= 1 };
}

/**
 * Каноничный JSON для подписи отчёта — та же запись, что ReportNonce::canonicalJson
 * в pw-audit: ключи по возрастанию байтов UTF-8, без пробелов, строки как в
 * JSON.stringify (он, как и PHP с JSON_UNESCAPED_UNICODE|SLASHES|LINE_TERMINATORS,
 * не экранирует юникод и «/»). Пустой объект пишется как [] — PHP после
 * json_decode не отличает его от пустого массива. Вызывать над
 * JSON.parse(JSON.stringify(body)): так undefined и функции уже отброшены.
 */
export function canonicalJson(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort((a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8')));
    if (!keys.length) return '[]';
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return 'null';
}

/**
 * Подпись отчёта /api/launcher/env (ReportNonce::sign в pw-audit):
 * HMAC-SHA256 с ключом hex(sha256(token)) над `${nonce}.${hex(sha256(canonical(body)))}`.
 * body — тело без nonce и sig. crypto — модуль Node.
 */
export function signReport(crypto, token, nonce, body) {
  const key = crypto.createHash('sha256').update(`${token}`, 'utf8').digest('hex');
  const bodyHash = crypto.createHash('sha256').update(canonicalJson(JSON.parse(JSON.stringify(body))), 'utf8').digest('hex');
  return crypto.createHmac('sha256', key).update(`${nonce}.${bodyHash}`, 'utf8').digest('hex');
}

/** nonce из ответа GET /api/launcher/nonce ({ok, nonce, exp}); '' — нет или не тот формат. */
export function pickNonce(json) {
  const nonce = json && (json.nonce ?? json.data?.nonce);
  return typeof nonce === 'string' && /^[0-9a-f]{32}$/.test(nonce) ? nonce : '';
}
