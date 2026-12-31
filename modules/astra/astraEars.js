// «Уши» Astra (владелец 10.11: голосовое общение — зовёшь по имени, дальше диалог).
//
// Распознавание прямо на компьютере: Vosk (WASM, content/lib/vosk/vosk.js, Apache-2.0) и русская
// модель vosk-model-small-ru-0.22 (content/astra-ears/vosk-model-small-ru.tar.gz, ~46 МБ, не в git).
// Звук никуда не уходит, пока не позовёшь: «дежурный» распознаватель знает одно слово — «астра».
// Позвали — второй распознаватель слушает фразу целиком; одновременно пишется её звук, чтобы при
// нетипичной фразе отправить его на сайт (там точное распознавание ElevenLabs — astraTalk.js).
// Пока Astra говорит сама — не слушает (иначе услышит свой голос из колонок).
// Настройка: astraMicrophoneAllowed (по умолчанию выключено — микрофон включается только с согласия игрока).

import { Settings } from '../settings.js';

const MODEL_URL = 'content/astra-ears/vosk-model-small-ru.tar.gz';
const MODEL_SHA256 = '73a0f35b825961dfe13ca16874dea72608245ad378bda50e0cca725d59b8bcf9';
const WAKE = ['астра', 'астро', 'астру'];
// в словаре малой модели Vosk нет «астру» (предупреждение и пропуск) — в грамматику только известные ей
const WAKE_GRAMMAR = ['астра', 'астро'];
const WAKE_CONF = 0.9;
// имя первым словом («Астра, …») — так зовут почти всегда, а посреди чужой речи «астра» — чаще ошибка;
// первому слову хватает уверенности пониже: меньше пропусков в шумной комнате
const WAKE_CONF_FIRST = 0.85;
const PHRASE_MS = 8000; // сколько ждать фразу после «Астра»
const FOLLOW_MS = 10000; // после её ответа — ещё столько слушать без имени (диалог)
// пауза посреди фразы — не конец: ещё столько ждать продолжения (владелец 03.12: «не должна перебивать»)
const HOLD_MS = 1100;
const MORE_MS = 6000;
const MODEL_TIMEOUT_MS = 90000; // заговорил снова — дать договорить

export class AstraEars {
  static battle = false; // идёт бой — микрофон и модель распознавания выключены (astraCompanion.js)
  static state = 'off'; // off | loading | idle (ждёт имя) | listening (фраза) | nomic | nomodel | error
  static model = null;
  static wake = null;
  static cmd = null;
  static ctx = null;
  static stream = null;
  static node = null;
  static onWake = null; // (fromFollowUp) => void
  static onPhrase = null; // ({ text, conf, audio }) => void
  static onState = null;
  static speaking = () => false; // Astra сама говорит — не слушать
  static got = []; // куски фразы до пауз
  static holdTimer = 0;
  static until = 0;
  static rec = []; // звук фразы (Float32Array кусками) — для облачного распознавания
  static recRate = 16000;
  static lastWake = 0;
  static pre = []; // звук до «астра» и сразу после (дежурный режим)
  static preLen = 0;
  static wakeFed = 0; // сколько отсчётов отдано дежурному (время слов Vosk — от его начала)

  static generation = 0;
  static mayListen = () => !document.hidden && !AstraEars.battle;
  static onRevoke = null;
  static on() {
    return Settings.settings?.astra !== false && Settings.settings?.astraMicrophoneAllowed === true;
  }
  static online() {
    return Settings.settings?.astra !== false && Settings.settings?.astraOnlineDialogue === true;
  }
  static allowUpload() {
    return AstraEars.online() && AstraEars.on() && Settings.settings?.astraVoiceConsent === true;
  }
  static revokePhrase() {
    clearTimeout(AstraEars.holdTimer);
    AstraEars.pre = [];
    AstraEars.preLen = AstraEars.until = AstraEars.conversationUntil = 0;
    AstraEars.got = [];
    AstraEars.rec = [];
    AstraEars.partial = '';
    if (AstraEars.state === 'listening') AstraEars.set('idle');
    AstraEars.onRevoke?.();
  }
  static async loadModel() {
    // Только локальный пакет обновления. При ошибке целостности не просим микрофон.
    const url = new URL(MODEL_URL, location.href);
    // Vosk индексирует кэш по адресу, поэтому версия входит в ключ.
    url.searchParams.set('v', MODEL_SHA256);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), MODEL_TIMEOUT_MS);
    let data;
    try {
      const res = await fetch(url, { cache: 'no-store', redirect: 'error', signal: controller.signal });
      if (!res.ok) return null;
      data = await res.arrayBuffer();
    } catch {
      return null;
    } finally { clearTimeout(timeout); }
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (x) => x.toString(16).padStart(2, '0')).join('');
    if (hash !== MODEL_SHA256) throw new Error('Vosk model checksum mismatch');
    // createModel из vosk-browser 0.0.8 не завершает Promise при ошибке распаковки.
    const Vosk = await AstraEars.lib();
    const model = new Vosk.Model(url.href, -1);
    return new Promise((resolve, reject) => {
      const done = (ok) => {
        clearTimeout(timer);
        model.removeEventListener('load', onLoad);
        model.removeEventListener('error', fail);
        model.worker?.removeEventListener('error', fail);
        if (ok) resolve(model);
        else {
          model.worker?.terminate();
          reject(new Error('Cannot initialize Vosk'));
        }
      };
      const onLoad = (event) => done(event.detail?.result === true);
      const fail = () => done(false);
      const timer = setTimeout(fail, MODEL_TIMEOUT_MS);
      model.addEventListener('load', onLoad);
      model.addEventListener('error', fail);
      model.worker?.addEventListener('error', fail);
    });
  }
  static set(state) {
    AstraEars.state = state;
    try { AstraEars.onState?.(state); } catch {}
  }

  // vosk.js — UMD без модулей: подключаем тегом один раз
  static lib() {
    if (window.Vosk) return Promise.resolve(window.Vosk);
    return (AstraEars.libLoading ||= new Promise((done, fail) => {
      const s = document.createElement('script');
      s.src = 'content/lib/vosk/vosk.js';
      s.onload = () => (window.Vosk ? done(window.Vosk) : fail(new Error('vosk.js без Vosk')));
      s.onerror = () => fail(new Error('нет content/lib/vosk/vosk.js'));
      document.head.append(s);
    }));
  }

  static async start() {
    if (AstraEars.battle) return; // идёт бой — не включаем распознавание
    if (!AstraEars.on() || !AstraEars.mayListen() || !['off', 'error', 'nomic', 'nomodel'].includes(AstraEars.state)) return;
    const generation = ++AstraEars.generation;
    const current = () => generation === AstraEars.generation && AstraEars.on() && AstraEars.mayListen();
    AstraEars.set('loading');
    try {
      if (!AstraEars.model) {
        AstraEars.pendingModel ||= AstraEars.loadModel().finally(() => { AstraEars.pendingModel = null; });
        const model = await AstraEars.pendingModel;
        AstraEars.model = model;
        if (!current()) return;
        if (!model) { AstraEars.set('nomodel'); return; }
      }
      AstraEars.ctx = new AudioContext();
      const rate = AstraEars.ctx.sampleRate;
      AstraEars.recRate = rate;
      AstraEars.wakeFed = 0;
      AstraEars.wake = new AstraEars.model.KaldiRecognizer(rate, JSON.stringify([...WAKE_GRAMMAR, '[unk]']));
      // будит только окончательный результат с уверенностью: распознаватель с одним словом в словаре
      // склонен «слышать» его в любом шуме (проверено на настоящем микрофоне — ложные пробуждения)
      AstraEars.wake.setWords(true);
      AstraEars.wake.on('result', (m) => { if (current()) AstraEars.heardWake(m.result); });
      AstraEars.newCmd(rate);
      // При отказе освобождаем поток и распознаватели до повторного включения.
      const mic = Settings.settings?.voiceMicDevice;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: false,
          audio: { deviceId: mic ? { exact: mic } : undefined, echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        });
        if (!current()) { stream.getTracks().forEach((track) => track.stop()); return; }
        AstraEars.stream = stream;
        for (const track of stream.getTracks()) track.addEventListener?.('ended', () => {
          if (current()) { AstraEars.stop(); AstraEars.set('nomic'); }
        }, { once: true });
      } catch (e) {
        if (!current()) return;
        AstraEars.stop();
        console.warn('astra ears: нет микрофона', e);
        AstraEars.set('nomic');
        return;
      }
      if (!AstraEars.on()) { AstraEars.stop(); return; }
      const src = AstraEars.ctx.createMediaStreamSource(AstraEars.stream);
      AstraEars.node = AstraEars.ctx.createScriptProcessor(4096, 1, 1);
      AstraEars.node.onaudioprocess = (e) => AstraEars.feed(e.inputBuffer.getChannelData(0), rate);
      src.connect(AstraEars.node);
      AstraEars.node.connect(AstraEars.ctx.destination);
      AstraEars.set('idle');
    } catch (e) {
      if (!current()) return;
      AstraEars.libLoading = null;
      console.error('astra ears', e);
      AstraEars.stop();
      AstraEars.set('error');
    }
  }
  static newCmd(rate) {
    try { AstraEars.cmd?.remove(); } catch {}
    AstraEars.cmd = new AstraEars.model.KaldiRecognizer(rate);
    AstraEars.cmd.setWords(true);
    const cmd = AstraEars.cmd;
    cmd.on('result', (m) => { if (AstraEars.cmd === cmd) AstraEars.heardPhrase(m.result); });
    // начал говорить фразу (не только имя) — Astra не перебивает своим «Да?»
    cmd.on('partialresult', (m) => {
      if (AstraEars.cmd !== cmd || AstraEars.state !== 'listening') return;
      const p = String(m.result?.partial || '').split(/\s+/).filter((w) => w && !WAKE.includes(w));
      if (!p.length) return;
      AstraEars.partial = p.join(' ');
      // после паузы снова говорит — это продолжение той же фразы
      if (AstraEars.got.length) {
        clearTimeout(AstraEars.holdTimer);
        AstraEars.until = Math.max(AstraEars.until, Date.now() + MORE_MS);
      }
    });
  }

  static stop() {
    ++AstraEars.generation;
    AstraEars.revokePhrase();
    try { AstraEars.node?.disconnect(); } catch {}
    try { AstraEars.stream?.getTracks().forEach((t) => t.stop()); } catch {}
    try { AstraEars.ctx?.close(); } catch {}
    try { AstraEars.wake?.remove(); AstraEars.cmd?.remove(); } catch {}
    AstraEars.node = AstraEars.stream = AstraEars.ctx = AstraEars.wake = AstraEars.cmd = null;
    AstraEars.rec = [];
    if (AstraEars.state !== 'error') AstraEars.set('off');
  }
  static apply() {
    if (AstraEars.on() && AstraEars.mayListen()) AstraEars.start();
    else if (AstraEars.state !== 'off') { AstraEars.stop(); AstraEars.set('off'); }
  }

  // Звук с микрофона (или тестовый — feedTest). Пока она говорит или вкладка скрыта — мимо.
  static feed(samples, rate) {
    if (AstraEars.battle) return; // бой — звук с микрофона не обрабатываем
    if (!AstraEars.wake || !AstraEars.on() || !AstraEars.mayListen()) return;
    if (document.hidden || AstraEars.speaking()) { AstraEars.quietSince = Date.now(); return; }
    const copy = new Float32Array(samples);
    if (AstraEars.state === 'listening') {
      if (Date.now() > AstraEars.until) { AstraEars.timeout(); return; }
      if (AstraEars.allowUpload()) AstraEars.rec.push(copy);
      AstraEars.cmd.acceptWaveformFloat(copy, rate);
    } else if (AstraEars.state === 'idle') {
      // последние ~6 с — чтобы «Астра, покажи магию» на одном дыхании не потеряло конец фразы:
      // дежурный распознаватель отдаёт «астра» только после паузы, когда команда уже прозвучала
      AstraEars.wakeFed += copy.length;
      AstraEars.pre.push(copy);
      AstraEars.preLen += copy.length;
      while (AstraEars.preLen > rate * 6 && AstraEars.pre.length > 1) AstraEars.preLen -= AstraEars.pre.shift().length;
      AstraEars.wake.acceptWaveformFloat(copy, rate);
    }
  }

  static heardWake(r) {
    if (AstraEars.state !== 'idle' || !r?.text) return;
    const pre = AstraEars.pre;
    const preStart = AstraEars.wakeFed - AstraEars.preLen;
    AstraEars.pre = [];
    AstraEars.preLen = 0;
    const words = Array.isArray(r.result) ? r.result : [];
    const at = words.findIndex((w) => WAKE.includes(w.word));
    const hit = words[at];
    if (!hit || Number(hit.conf) < (at === 0 ? WAKE_CONF_FIRST : WAKE_CONF)) return;
    // только что говорила сама — это может быть эхо её голоса из колонок
    if (Date.now() - AstraEars.lastWake < 1500 || Date.now() - AstraEars.quietSince < 1500) return;
    AstraEars.lastWake = Date.now();
    AstraEars.listen(PHRASE_MS);
    // после имени в той же фразе были слова — прогнать записанный звук через полный распознаватель
    // Узкая грамматика выделяет только имя, даже если за ним без паузы идёт команда.
    // Локальному распознавателю нужен и уже произнесённый хвост, не только новые сэмплы.
    if (pre.length && Number.isFinite(Number(hit.end)) && Number(hit.end) > 0) {
      const rate = AstraEars.recRate;
      // с имени (оно потом срежется); время не сходится с буфером — весь буфер
      let from = Math.floor((Number(hit.start) || 0) * rate) - preStart;
      if (!(from >= 0 && from < rate * 6)) from = 0;
      from = Math.max(0, from - Math.round(0.15 * rate));
      let skip = 0;
      for (const c of pre) {
        if (skip + c.length <= from) { skip += c.length; continue; }
        const part = skip < from ? c.subarray(from - skip) : c;
        skip += c.length;
        // Буфер дежурного режима нужен Vosk, но звук до конца имени не передаём.
        const end = Math.ceil(Number(hit.end) * rate) - preStart;
        if (AstraEars.allowUpload() && end >= from && end >= 0 && end < skip) {
          AstraEars.rec.push(part.subarray(Math.max(0, end - (skip - part.length))));
        }
        AstraEars.cmd.acceptWaveformFloat(part, rate);
      }
      AstraEars.partial = 'pre';
    }
    try { AstraEars.onWake?.(false); } catch (e) { console.error(e); }
  }
  // слушать фразу ms мс (после имени или после её ответа — продолжение диалога)
  static listen(ms) {
    if (!AstraEars.cmd) return;
    AstraEars.newCmd(AstraEars.recRate);
    AstraEars.rec = [];
    AstraEars.partial = '';
    AstraEars.got = [];
    clearTimeout(AstraEars.holdTimer);
    AstraEars.until = Date.now() + ms;
    AstraEars.conversationUntil = Date.now() + ms + 45000;
    AstraEars.set('listening');
  }
  static followUp() {
    if (AstraEars.on() && AstraEars.cmd && AstraEars.state === 'idle' && Date.now() < AstraEars.conversationUntil) AstraEars.listen(FOLLOW_MS);
  }
  static heardPhrase(r) {
    if (AstraEars.state !== 'listening') return;
    const text = String(r?.text || '').trim();
    // имя в начале фразы («Астра, собери ресурсы») — убрать (только в первом куске)
    const ws = text.split(/\s+/).filter(Boolean);
    const wi = AstraEars.got.length ? -1 : ws.findIndex((w) => WAKE.includes(w));
    const clean = (wi >= 0 && wi < 3 ? ws.slice(wi + 1) : ws).join(' ');
    if (!clean) return; // тишина или одно имя — ждём дальше до таймаута
    // кусок до паузы — копим; если за HOLD_MS не заговорил снова, фраза закончена
    AstraEars.got.push({ text: clean, words: Array.isArray(r?.result) ? r.result : [] });
    AstraEars.partial = '';
    AstraEars.until = Math.max(AstraEars.until, Date.now() + HOLD_MS + 500);
    clearTimeout(AstraEars.holdTimer);
    AstraEars.holdTimer = setTimeout(() => AstraEars.deliver(), HOLD_MS);
  }
  static deliver() {
    clearTimeout(AstraEars.holdTimer);
    const got = AstraEars.got;
    AstraEars.got = [];
    if (AstraEars.state !== 'listening' || !got.length) return;
    const words = got.flatMap((g) => g.words);
    const conf = words.length ? words.reduce((s, w) => s + (Number(w.conf) || 0), 0) / words.length : 0;
    const audio = AstraEars.allowUpload() ? AstraEars.wav() : null;
    AstraEars.rec = [];
    AstraEars.set('idle');
    try { AstraEars.onPhrase?.({ text: got.map((g) => g.text).join(' '), conf, audio }); } catch (e) { console.error(e); }
  }
  static timeout() {
    if (AstraEars.got?.length) { AstraEars.deliver(); return; } // договорил, но тишина — отдать сказанное
    AstraEars.rec = [];
    AstraEars.set('idle');
    AstraEars.conversationUntil = 0;
    try { AstraEars.onPhrase?.({ text: '', conf: 0, audio: null, timeout: true }); } catch {}
  }

  // записанная фраза → WAV 16 кГц моно (для облачного распознавания на сайте)
  static wav() {
    const chunks = AstraEars.rec;
    if (!chunks.length) return null;
    const total = chunks.reduce((s, c) => s + c.length, 0);
    const src = new Float32Array(total);
    let o = 0;
    for (const c of chunks) { src.set(c, o); o += c.length; }
    const ratio = AstraEars.recRate / 16000;
    const n = Math.floor(total / ratio);
    const pcm = new Int16Array(n);
    for (let i = 0; i < n; i++) pcm[i] = Math.max(-1, Math.min(1, src[Math.floor(i * ratio)])) * 0x7fff;
    const buf = new ArrayBuffer(44 + pcm.byteLength);
    const v = new DataView(buf);
    const w = (p, s) => { for (let i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + pcm.byteLength, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true);
    v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.byteLength, true);
    new Int16Array(buf, 44).set(pcm);
    return new Blob([buf], { type: 'audio/wav' });
  }

  // Проверка без микрофона: прогнать звуковой файл через те же распознаватели.
  static async feedTest(url) {
    if (!AstraEars.wake) throw new Error('уши не запущены');
    if (AstraEars.state === 'nomic') AstraEars.set('idle');
    const data = await (await fetch(url)).arrayBuffer();
    // в частоте распознавателей (частота звуковой карты), иначе фраза превращается в кашу
    const audio = await new OfflineAudioContext(1, 1, AstraEars.recRate || 48000).decodeAudioData(data);
    const ch = audio.getChannelData(0);
    for (let i = 0; i < ch.length; i += 4096) {
      AstraEars.feed(ch.subarray(i, i + 4096), audio.sampleRate);
      await new Promise((r) => setTimeout(r, 30));
    }
    // немного тишины, чтобы распознаватель закончил фразу
    const silence = new Float32Array(4096);
    for (let i = 0; i < 12; i++) { AstraEars.feed(silence, audio.sampleRate); await new Promise((r) => setTimeout(r, 30)); }
    if (AstraEars.state === 'listening') AstraEars.cmd?.retrieveFinalResult();
  }
}
