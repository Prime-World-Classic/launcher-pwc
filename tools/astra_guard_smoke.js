// Смоук Astra Guard (чистые функции modules/astra/astraGuardCore.js): разбор правил, сравнение
// процессов, уровни, целостность, события и очередь. Запуск: node tools/astra_guard_smoke.js
// Ничего не запускает и в сеть не ходит. Модуль — ES, а папка без package.json, поэтому
// копируем его во временный .mjs.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { pathToFileURL } = require('url');

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);
const SHA_C = 'c'.repeat(64);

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-guard-smoke-'));
  const copy = path.join(dir, 'astraGuardCore.mjs');
  fs.copyFileSync(path.join(__dirname, '..', 'modules', 'astra', 'astraGuardCore.js'), copy);
  const G = await import(pathToFileURL(copy).href);

  const raw = {
    ok: true,
    version: 7,
    policy: { blockConfirmed: true, blockIntegrity: true, recheckSeconds: 5, shadow: false, autoSanction: true, autoBanHours: 24 },
    signatures: [
      { id: 'seed_cheatengine', name: 'Cheat Engine', level: 'suspect', match: { exeName: ['CheatEngine.exe', 'cheatengine-x86_64.exe'], windowTitle: ['Cheat Engine'] } },
      { id: 'sig_ce_hash', name: 'Cheat Engine 7.5', level: 'confirmed', match: { exeName: ['cheatengine-x86_64.exe'], sha256: [SHA_A.toUpperCase()], signer: ['Cheat Engine'] }, message: 'msg', howToFix: 'fix' },
      { id: 'sig_hash_only', name: 'Speed', level: 'confirmed', match: { sha256: [SHA_B] } },
      { id: 'BAD ID!', name: 'x', match: { exeName: ['x.exe'] } },
      { id: 'empty_rule', name: 'nothing', match: {} },
    ],
    integrity: {
      gameVersion: '1.2.3',
      files: [
        { path: 'Bin/PW_Game.exe', sha256: SHA_A, size: 100 },
        { path: 'Bin\\data.dll', sha256: SHA_B, size: 50 },
        { path: '../evil.dll', sha256: SHA_C, size: 1 },
        { path: 'C:/abs.dll', sha256: SHA_C, size: 1 },
        { path: 'Bin/bad.sha', sha256: 'zz', size: 1 },
        { path: 'Packs/a.pak', sha256: SHA_C, size: 10 },
        { path: 'Packs/b.pak', sha256: SHA_C, size: 10 },
      ],
    },
  };

  const rules = G.normalizeRules(raw);

  check('rules: normalize', () => {
    assert.ok(rules);
    assert.strictEqual(rules.version, 7);
    assert.strictEqual(rules.policy.recheckSeconds, 30, 'recheck clamped to >= 30');
    assert.deepStrictEqual(rules.signatures.map((s) => s.id), ['seed_cheatengine', 'sig_ce_hash', 'sig_hash_only']);
    assert.deepStrictEqual(rules.signatures[0].exeName, ['cheatengine.exe', 'cheatengine-x86_64.exe']);
    assert.strictEqual(rules.signatures[1].sha256[0], SHA_A, 'sha lowercased');
    assert.deepStrictEqual(rules.integrity.files.map((f) => f.path), ['Bin/PW_Game.exe', 'Bin/data.dll', 'Packs/a.pak', 'Packs/b.pak']);
    assert.strictEqual(G.normalizeRules({ ok: false }), null);
    assert.strictEqual(G.normalizeRules({ ok: true }), null);
    assert.strictEqual(G.normalizeRules({ ok: true, signatures: [], integrity: null }).integrity, null);
  });

  check('rules: shadow never blocks', () => {
    const r = G.normalizeRules({ ...raw, policy: { ...raw.policy, shadow: true } });
    assert.strictEqual(r.policy.blockConfirmed, false);
    assert.strictEqual(r.policy.blockIntegrity, false);
    assert.strictEqual(G.normalizeRules({ ...raw, policy: { recheckSeconds: 99999 } }).policy.recheckSeconds, 600);
    assert.strictEqual(G.normalizeRules({ ...raw, policy: {} }).policy.blockConfirmed, false);
  });

  check('match: candidates by name and window title', () => {
    const procs = [
      { pid: 1, name: 'explorer.exe', path: 'C:\\Windows\\explorer.exe', title: '' },
      { pid: 2, name: 'CheatEngine-x86_64.exe', path: 'C:\\Users\\me\\CE\\cheatengine-x86_64.exe', title: '' },
      { pid: 3, name: 'renamed.exe', path: 'D:\\x\\renamed.exe', title: 'My CHEAT ENGINE 7.5' },
    ];
    const c = G.findCandidates(procs, rules);
    assert.deepStrictEqual(c.map((x) => [x.proc.pid, x.sig.id, x.by]), [
      [2, 'seed_cheatengine', 'exeName'],
      [2, 'sig_ce_hash', 'exeName'],
      [3, 'seed_cheatengine', 'windowTitle'],
    ]);
    assert.strictEqual(G.needsWindowTitles(rules), true);
    assert.strictEqual(G.needsDeepHash(rules), true);
    assert.deepStrictEqual(G.signaturesByHash(SHA_B.toUpperCase(), rules).map((s) => s.id), ['sig_hash_only']);
    assert.deepStrictEqual(G.signaturesByHash('nope', rules), []);
  });

  check('levels: confirmed only by hash/signer of a confirmed rule', () => {
    const [suspectRule, confirmedRule] = rules.signatures;
    assert.strictEqual(G.classify(confirmedRule, {}).level, 'suspect', 'name only');
    assert.strictEqual(G.classify(confirmedRule, { sha256: SHA_A }).level, 'confirmed', 'hash');
    assert.strictEqual(G.classify(confirmedRule, { sha256: SHA_C, signer: ['CHEAT ENGINE'] }).level, 'confirmed', 'signer, case-insensitive');
    assert.strictEqual(G.classify(confirmedRule, { sha256: SHA_C, signer: ['Other Ltd'] }).level, 'suspect');
    assert.strictEqual(G.classify(suspectRule, { sha256: SHA_A, signer: ['Cheat Engine'] }).level, 'suspect', 'suspect rule never confirms');
    assert.strictEqual(G.pickSigner(confirmedRule, ['CN=Cheat Engine, O=X', 'Cheat Engine']), 'Cheat Engine');
    assert.strictEqual(G.pickSigner(confirmedRule, ['Other']), 'Other');
  });

  check('integrity: plan and compare', () => {
    const files = rules.integrity.files;
    const stats = new Map([
      ['Bin/PW_Game.exe', { size: 100, mtimeMs: 1 }],
      ['Bin/data.dll', { size: 51, mtimeMs: 1 }],
      ['Packs/a.pak', { size: 10, mtimeMs: 5 }],
      ['Packs/b.pak', { size: 10, mtimeMs: 6 }],
    ]);
    const cache = new Map([
      ['Bin/PW_Game.exe', { size: 100, mtimeMs: 1, sha256: SHA_A }], // не изменился, совпадает
      ['Packs/a.pak', { size: 10, mtimeMs: 5, sha256: SHA_A }], // не изменился, но не тот
      ['Packs/b.pak', { size: 10, mtimeMs: 1, sha256: SHA_C }], // изменился с прошлой проверки → хешировать
    ]);
    const plan = G.integrityPlan(files, stats, cache);
    assert.strictEqual(plan.ok, 1);
    assert.deepStrictEqual(plan.failures.map((f) => [f.path, f.reason]), [
      ['Bin/data.dll', 'size'],
      ['Packs/a.pak', 'hash'],
    ]);
    assert.deepStrictEqual(plan.toHash.map((f) => f.path), ['Packs/b.pak']);
    const missing = G.integrityPlan(files, new Map(), new Map());
    assert.strictEqual(missing.failures.length, 4);
    assert.ok(missing.failures.every((f) => f.reason === 'missing'));
    assert.strictEqual(G.integrityCompare(files[0], SHA_A.toUpperCase()), null);
    assert.deepStrictEqual(G.integrityCompare(files[0], SHA_B), { path: 'Bin/PW_Game.exe', reason: 'hash', sha256: SHA_B });
    assert.strictEqual(G.integrityMassMismatch(new Array(20), 30), false);
    assert.strictEqual(G.integrityMassMismatch(new Array(21), 30), true);
    assert.strictEqual(G.integrityMassMismatch(new Array(300), 1000), false);
    assert.strictEqual(G.integrityMassMismatch(new Array(301), 1000), true);
  });

  check('paths: safe game path, base name', () => {
    assert.strictEqual(G.safeGamePath('Bin\\x.dll'), 'Bin/x.dll');
    assert.strictEqual(G.safeGamePath('./Bin/x.dll'), 'Bin/x.dll');
    assert.strictEqual(G.safeGamePath('../x'), null);
    assert.strictEqual(G.safeGamePath('/etc/x'), null);
    assert.strictEqual(G.safeGamePath('c:\\x'), null);
    assert.strictEqual(G.safeGamePath('Bin//x'), null);
    assert.strictEqual(G.baseName('C:\\Users\\Иван\\ce.exe'), 'ce.exe');
    assert.strictEqual(G.baseName('a/b/c.exe'), 'c.exe');
  });

  check('events: contract (no extra fields, no paths)', () => {
    const at = new Date('2026-11-28T13:00:00Z');
    const ev = G.makeEvent({ type: 'tool.detected', level: 'confirmed', ruleId: 'sig_ce_hash', at, details: { exe: 'C:\\Users\\Иван\\CE\\cheatengine-x86_64.exe', sha256: SHA_A.toUpperCase(), signer: 'Cheat Engine', path: 'x', title: 'y' } });
    assert.deepStrictEqual(Object.keys(ev).sort(), ['at', 'details', 'level', 'ruleId', 'type']);
    assert.deepStrictEqual(ev.details, { exe: 'cheatengine-x86_64.exe', sha256: SHA_A, signer: 'Cheat Engine' });
    assert.match(ev.at, /^2026-11-28T\d\d:00:00[+-]\d\d:\d\d$/);
    assert.strictEqual(Date.parse(ev.at), at.getTime(), 'ISO with local offset = same instant');
    assert.strictEqual(G.makeEvent({ type: 'tool.detected', level: 'suspect' }), null, 'ruleId required');
    assert.strictEqual(G.makeEvent({ type: 'battle.blocked', level: 'confirmed' }), null, 'ruleId required');
    assert.strictEqual(G.makeEvent({ type: 'foo', level: 'info' }), null);
    assert.strictEqual(G.makeEvent({ type: 'tool.detected', ruleId: 'Bad-Id', level: 'suspect' }), null);
    assert.strictEqual(G.makeEvent({ type: 'integrity.failed', level: 'suspect' }), null, 'file required');
    assert.strictEqual(G.makeEvent({ type: 'integrity.failed', level: 'suspect', details: { file: '../x' } }), null);
    const integ = G.makeEvent({ type: 'integrity.failed', level: 'suspect', details: { file: 'Bin\\PW_Game.exe', sha256: 'zz' } });
    assert.deepStrictEqual(integ.details, { file: 'Bin/PW_Game.exe' });
    const err = G.makeEvent({ type: 'guard.error', level: 'whatever' });
    assert.deepStrictEqual(Object.keys(err).sort(), ['at', 'level', 'type']);
    assert.strictEqual(err.level, 'info');
    assert.strictEqual(G.makeEvent({ type: 'battle.blocked', level: 'confirmed', ruleId: G.INTEGRITY_RULE_ID, gameId: 134835 }).gameId, 134835);
    assert.strictEqual(G.makeEvent({ type: 'guard.error', level: 'info', gameId: 'abc' }).gameId, undefined);
    assert.strictEqual(G.makeEvent({ type: 'tool.detected', level: 'suspect', ruleId: 'r', details: { exe: 'x'.repeat(100) + '.exe', signer: 's'.repeat(200) } }).details.exe.length, 64);
  });

  check('queue: per player, batch <= 20, cap, backoff, prune', () => {
    let saved = null;
    const storage = { load: () => saved, save: (x) => (saved = JSON.parse(JSON.stringify(x))) };
    const q = new G.GuardEventQueue(storage);
    const ev = (i) => G.makeEvent({ type: 'tool.detected', level: 'suspect', ruleId: `r${i}`, at: new Date() });
    assert.strictEqual(q.push(0, ev(0)), false, 'no player — not queued');
    for (let i = 0; i < 25; i++) q.push(7, ev(i));
    q.push(8, ev(99));
    const b = q.batch(7);
    assert.strictEqual(b.length, 20);
    assert.ok(b.every((x) => x.pid === 7));
    assert.deepStrictEqual(Object.keys(b[0].ev).sort(), ['at', 'level', 'ruleId', 'type'], 'pid stays outside the event');
    q.ack(b);
    assert.strictEqual(q.size, 6);
    assert.strictEqual(q.batch(7).length, 5);
    // восстановление из хранилища
    const q2 = new G.GuardEventQueue(storage);
    assert.strictEqual(q2.size, 6);
    // переполнение
    for (let i = 0; i < 300; i++) q2.push(7, ev(i));
    assert.strictEqual(q2.size, G.GuardEventQueue.MAX);
    // пауза: 30 с, 60 с, 120 с … ≤ 30 мин; Retry-After больше — берём его
    const now = 1000000;
    assert.strictEqual(q2.fail(now), 30000);
    assert.strictEqual(q2.ready(now + 29999), false);
    assert.strictEqual(q2.ready(now + 30000), true);
    assert.strictEqual(q2.fail(now), 60000);
    assert.strictEqual(q2.fail(now, 300000), 300000);
    for (let i = 0; i < 20; i++) q2.fail(now);
    assert.strictEqual(q2.fail(now), 30 * 60 * 1000);
    q2.ack([]);
    assert.strictEqual(q2.ready(now), true, 'success resets backoff');
    // устаревшие (старше ~7 суток) выбрасываются
    const old = G.makeEvent({ type: 'guard.error', level: 'info', at: new Date(Date.now() - 8 * 24 * 3600 * 1000) });
    q2.push(7, old);
    const before = q2.size;
    q2.prune();
    assert.strictEqual(q2.size, before - 1);
    // ограничение тела
    const q3 = new G.GuardEventQueue(null);
    const big = G.makeEvent({ type: 'tool.detected', level: 'suspect', ruleId: 'big', details: { signer: 's'.repeat(128), exe: 'e'.repeat(60), sha256: SHA_A } });
    for (let i = 0; i < 20; i++) q3.push(1, big);
    assert.ok(JSON.stringify({ events: q3.batch(1).map((x) => x.ev) }).length <= 32 * 1024);
    // повреждённое хранилище
    assert.strictEqual(new G.GuardEventQueue({ load: () => { throw new Error('x'); } }).size, 0);
    assert.strictEqual(new G.GuardEventQueue({ load: () => [{ bad: 1 }, null] }).size, 0);
  });

  check('finding key', () => {
    assert.strictEqual(G.findingKey({ ruleId: 'r', level: 'suspect', exe: 'A.exe', sha256: '', signer: 'X' }), 'r|suspect|a.exe||x');
  });

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(process.exitCode ? `astra guard smoke: FAILED (${passed} passed)` : `astra guard smoke: OK (${passed} checks)`);
})();
