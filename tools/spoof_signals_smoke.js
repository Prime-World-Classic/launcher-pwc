// Смоук полей поиска спуферов (modules/spoofSignals.js, spoofNames.js) и стадии
// фильтра MAC (modules/netAdapters.js): разбор ответа PowerShell, сверка метки
// установки, каноничный JSON и подпись отчёта. Запуск: node tools/spoof_signals_smoke.js
// Ничего не запускает и в сеть не ходит. Модули — ES, а папка без package.json,
// поэтому копируем их во временную папку с {"type":"module"}.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');
const { pathToFileURL } = require('url');

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
  } catch (e) {
    console.error(`FAIL ${name}\n`, e);
    process.exitCode = 1;
  }
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spoof-signals-smoke-'));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  for (const f of ['spoofSignals.js', 'spoofNames.js', 'netAdapters.js']) {
    fs.copyFileSync(path.join(__dirname, '..', 'modules', f), path.join(dir, f));
  }
  const S = await import(pathToFileURL(path.join(dir, 'spoofSignals.js')).href);
  const { NetAdapters } = await import(pathToFileURL(path.join(dir, 'netAdapters.js')).href);

  // ---------- Ответ PowerShell ----------

  check('все поля из ответа PowerShell', () => {
    const o = JSON.parse(
      '{"biosUuid":"4C4C4544-0042-3510-8051-B4C04F4E4B32","smr":"{4c4c4544-0042-3510-8051-b4c04f4e4b32}","disks":["  WD-123 ","S3Z"],"pd":["WD-123","S3Z"],"ts":1,"dr":["iqvw64e","NAL","iqvw64e"],"wi":1700000000,"ir":"x"}',
    );
    assert.deepStrictEqual(S.parseSpoofPs(o), {
      sm: { w: '4C4C4544-0042-3510-8051-B4C04F4E4B32', r: '4c4c4544-0042-3510-8051-b4c04f4e4b32' },
      ds: { w: ['WD-123', 'S3Z'], s: ['WD-123', 'S3Z'] },
      ts: 1,
      dr: ['iqvw64e', 'nal'],
      wi: 1700000000,
    });
  });

  check('упавшие части не попадают в отчёт', () => {
    // pd/dr/ts/wi = null — запрос не удался; одиночное значение вместо массива — как у ConvertTo-Json.
    const out = S.parseSpoofPs({ biosUuid: null, smr: null, disks: 'ONE', pd: null, ts: null, dr: null, wi: null });
    assert.deepStrictEqual(out, { ds: { w: ['ONE'] } });
    assert.deepStrictEqual(S.parseSpoofPs(null), {});
    assert.deepStrictEqual(S.parseSpoofPs({}), {});
  });

  check('пустые списки и нули — сигнал, а не ошибка', () => {
    const out = S.parseSpoofPs({ biosUuid: '00000000-0000-0000-0000-000000000000', disks: [], pd: [], ts: 0, dr: [] });
    assert.deepStrictEqual(out, { sm: { w: '00000000-0000-0000-0000-000000000000' }, ds: { w: [], s: [] }, ts: 0, dr: [] });
  });

  check('dr: только имена из списка, не больше 20', () => {
    const out = S.parseSpoofPs({ dr: ['svchost', 'capcom', ...Array(30).fill('dbk64')] });
    assert.deepStrictEqual(out.dr, ['capcom', 'dbk64']);
  });

  check('wi: мусорная дата не уходит', () => {
    assert.strictEqual(S.parseSpoofPs({ wi: 0 }).wi, undefined);
    assert.strictEqual(S.parseSpoofPs({ wi: 4102444800 }).wi, undefined); // 2100 год
    assert.strictEqual(S.parseSpoofPs({ wi: '1600000000' }).wi, 1600000000);
  });

  check('обрезка длинных значений и списков', () => {
    const out = S.parseSpoofPs({ disks: Array.from({ length: 40 }, (_, i) => `D${i}`.padEnd(100, 'x')) });
    assert.strictEqual(out.ds.w.length, 16);
    assert.strictEqual(out.ds.w[0].length, 64);
  });

  check('имена для PowerShell безопасны для подстановки в кавычки', () => {
    const names = S.spoofNamesForPs(['ok_1', "bad'name", 'x;y', 'UP.sys-2']);
    assert.deepStrictEqual(names, ['ok_1', 'up.sys-2']);
    for (const n of S.spoofNamesForPs()) assert.match(n, /^[a-z0-9_.-]+$/);
  });

  // ---------- Метка установки ----------

  const A = 'aaaaaaaa-0000-4000-8000-000000000001';
  const B = 'bbbbbbbb-0000-4000-8000-000000000002';
  check('метка установки: три одинаковые копии', () => {
    assert.deepStrictEqual(S.installState([A, ` ${A.toUpperCase()}\r\n`, A]), { n: 3, same: true });
  });
  check('метка установки: копии разошлись', () => {
    assert.deepStrictEqual(S.installState([A, B, A]), { n: 3, same: false });
  });
  check('метка установки: негодные и пустые не считаются', () => {
    assert.deepStrictEqual(S.installState(['', 'not-a-uuid', A]), { n: 1, same: true });
    assert.deepStrictEqual(S.installState(['', null, undefined]), { n: 0, same: true });
  });

  // ---------- Каноничный JSON и подпись ----------

  check('каноничный JSON: порядок ключей, юникод и «/» без экранирования, {} как []', () => {
    const body = { n: [1, 2], m: 'путь/x', a: {}, ds: { w: ['S1'], s: ['S2'] }, it: { n: 3, same: true }, z: undefined };
    assert.strictEqual(S.canonicalJson(JSON.parse(JSON.stringify(body))), '{"a":[],"ds":{"s":["S2"],"w":["S1"]},"it":{"n":3,"same":true},"m":"путь/x","n":[1,2]}');
    assert.strictEqual(S.canonicalJson({ B: 1, a: 2, _: 3 }), '{"B":1,"_":3,"a":2}'); // по байтам: «B» < «_» < «a»
    assert.strictEqual(S.canonicalJson(['a"b\\c\n\u0001']), '["a\\"b\\\\c\\n\\u0001"]');
    assert.strictEqual(S.canonicalJson(null), 'null');
    assert.strictEqual(S.canonicalJson([]), '[]');
  });

  check('подпись совпадает с вектором, посчитанным openssl', () => {
    // printf '%s' "$CANON" | openssl dgst -sha256 → BH; key = sha256(token) hex;
    // printf '%s' "$NONCE.$BH" | openssl dgst -sha256 -hmac "$KEY"
    const body = { n: [1, 2], m: 'путь/x', a: {}, ds: { w: ['S1'], s: ['S2'] }, it: { n: 3, same: true } };
    const sig = S.signReport(crypto, 'launcher_test_token', '0123456789abcdef0123456789abcdef', body);
    assert.strictEqual(sig, 'c147da22b375c386021eb3ee1da7dccdddf90653d18504c192df16088e4f52c1');
  });

  check('подпись зависит от тела, nonce и токена', () => {
    const body = { m: 'x' };
    const base = S.signReport(crypto, 't', '0'.repeat(32), body);
    assert.match(base, /^[0-9a-f]{64}$/);
    assert.notStrictEqual(S.signReport(crypto, 't', '0'.repeat(32), { m: 'y' }), base);
    assert.notStrictEqual(S.signReport(crypto, 't', '1'.repeat(32), body), base);
    assert.notStrictEqual(S.signReport(crypto, 'u', '0'.repeat(32), body), base);
  });

  check('nonce из ответа сервера', () => {
    const n = 'ab'.repeat(16);
    assert.strictEqual(S.pickNonce({ ok: true, nonce: n, exp: 1 }), n);
    assert.strictEqual(S.pickNonce({ ok: true, data: { nonce: n } }), n);
    assert.strictEqual(S.pickNonce({ ok: true, nonce: 'short' }), '');
    assert.strictEqual(S.pickNonce({ ok: false }), '');
    assert.strictEqual(S.pickNonce(null), '');
  });

  // ---------- Стадия фильтра MAC ----------

  const ifaces = {
    Ethernet: [{ mac: 'a4:bb:6d:00:00:01' }],
    'Radmin VPN': [{ mac: '02:50:00:00:00:02' }],
    'Wi-Fi': [{ mac: '02:aa:00:00:00:03' }],
    lo: [{ mac: '00:00:00:00:00:00', internal: true }],
  };
  check('MAC: стадия strict по данным Windows', () => {
    const adapters = new Map([['a4:bb:6d:00:00:01', { pnp: 'PCI\\VEN_8086', physical: true, name: 'Intel' }]]);
    assert.deepStrictEqual(NetAdapters.pickStage(ifaces, adapters), { list: ['a4:bb:6d:00:00:01'], stage: 'strict' });
  });
  check('MAC: без данных Windows — clean, тот же список', () => {
    assert.deepStrictEqual(NetAdapters.pickStage(ifaces, null), { list: ['a4:bb:6d:00:00:01'], stage: 'clean' });
    assert.deepStrictEqual(NetAdapters.pick(ifaces, null), ['a4:bb:6d:00:00:01']);
  });
  check('MAC: только локально назначенные — named; только VPN — all; пусто — ""', () => {
    assert.deepStrictEqual(NetAdapters.pickStage({ 'Wi-Fi': [{ mac: '02:aa:00:00:00:03' }] }).stage, 'named');
    assert.deepStrictEqual(NetAdapters.pickStage({ 'Radmin VPN': [{ mac: '02:50:00:00:00:02' }] }), { list: ['02:50:00:00:00:02'], stage: 'all' });
    assert.deepStrictEqual(NetAdapters.pickStage({}), { list: [], stage: '' });
  });
  check('MAC: pick отдаёт тот же список, что и до правки (strict пуст → clean)', () => {
    const adapters = new Map([['a4:bb:6d:00:00:01', { pnp: 'USB\\VID_0BDA', physical: true, name: 'Realtek USB' }]]);
    assert.deepStrictEqual(NetAdapters.pickStage(ifaces, adapters), { list: ['a4:bb:6d:00:00:01'], stage: 'clean' });
    assert.deepStrictEqual(NetAdapters.pick(ifaces, adapters), ['a4:bb:6d:00:00:01']);
  });

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(process.exitCode ? `Есть ошибки (прошло ${passed})` : `Все проверки пройдены: ${passed}`);
})();
