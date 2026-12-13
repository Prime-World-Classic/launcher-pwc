// Голос Astra (решение владельца 10.11: голос Jessica, ElevenLabs, модель v3 — заранее озвученные заготовки).
//
// Заготовки озвучены один раз и лежат файлами: content/sound/astra/<id>.ogg, сопоставление текст → файл —
// content/sound/astra/voice.json (собирает tools/astra-voice/render.mjs). Фраза с подстановками ({h}, {n}…)
// целиком не озвучена — тогда звучит короткое междометие её эмоции («Ура!», «Хм…», «Эх…»), а цифры и имена
// остаются в пузыре. Озвучка только русская; на других языках Astra молчит.
// Настройки: astraVoice (вкл/выкл), astraVoiceVolume (0..1, ползунок в настройках Astra) × общая громкость лаунчера.

import { Lang } from '../lang.js';
import { Settings } from '../settings.js';

const DIR = 'content/sound/astra/';

// Междометия по эмоции — озвучены вместе с заготовками (ключ в voice.json: «ij:<эмоция>:<n>»).
export const INTERJECTIONS = {
  ru: {
    happy: ['Ура!', 'Йей!', 'Хи-хи!'],
    proud: ['Так держать!', 'Вот это да!'],
    love: ['Ми-ми-ми!', 'Ой, как приятно!'],
    surprised: ['Ого!', 'Ничего себе!'],
    thinking: ['Хм…', 'Так-так…'],
    sad: ['Эх…', 'Ну вот…'],
    worried: ['Ой-ой!', 'Ай!'],
    shy: ['Ой…', 'Хи…'],
    wink: ['Хе-хе!'],
    neutral: ['Слушай!', 'Кстати!'],
    sleepy: ['Ммм…'],
    // разговорные вставки перед репликой («Кстати! Склад ограничивает…») — звучат отдельным файлом
    lead: ['Кстати!', 'Слушай!', 'Ой, чуть не забыла!', 'А знаешь что?'],
  },
};

export class AstraVoice {
  static map = null; // текст → файл
  static loading = null;
  static audio = null;

  static on() {
    return Settings.settings?.astra !== false && Settings.settings?.astraVoice !== false && Lang.target === 'ru';
  }
  static volume() {
    const own = Number(Settings.settings?.astraVoiceVolume ?? 0.55);
    const global = Number(Settings.settings?.globalVolume ?? 1);
    return Math.max(0, Math.min(1, own * global));
  }

  static load() {
    if (AstraVoice.map || AstraVoice.loading) return AstraVoice.loading;
    AstraVoice.loading = fetch(DIR + 'voice.json')
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((m) => { AstraVoice.map = m && typeof m === 'object' ? m : {}; });
    return AstraVoice.loading;
  }

  // Файл для реплики: сама фраза или междометие её эмоции.
  static fileFor(text, emotion) {
    const m = AstraVoice.map || {};
    if (m[text]) return m[text];
    const pool = INTERJECTIONS.ru[emotion] || INTERJECTIONS.ru.neutral;
    for (let tries = 0; tries < pool.length; tries++) {
      const i = Math.floor(Math.random() * pool.length);
      const f = m[`ij:${emotion in INTERJECTIONS.ru ? emotion : 'neutral'}:${i}`];
      if (f) return f;
    }
    return '';
  }

  // Фраза с подстановками («Смотри, «Кошкин дом». Мне нравится…») — собрать из кусков:
  // куски шаблона озвучены отдельно, значения — словами (здания, герои, режимы) и числами 0–100.
  // Возвращает список файлов или null, если ни один шаблон не подошёл.
  static pieces(text) {
    const m = AstraVoice.map || {};
    for (const tpl of m.tpl || []) {
      const re = AstraVoice.regex(tpl);
      const hit = re.exec(text);
      if (!hit) continue;
      // числа вслух не произносит (владелец 10.11: «цифры на русском она плохо произносит»):
      // фраза звучит до первого числа, дальше — только текстом в облачке. До числа почти ничего
      // (одно слово) — тогда междометие эмоции.
      const files = [];
      let i = 1;
      let cut = false;
      for (const part of tpl.parts) {
        // кусок фразы ещё не озвучен — не произносить обрывки: пусть звучит междометие
        if (!part.v) { if (part.p) { if (!m[part.p]) return null; files.push(m[part.p]); } continue; }
        const value = String(hit[i++] || '');
        if (AstraVoice.numeric(value)) { cut = true; break; }
        files.push(...AstraVoice.valueFiles(value));
      }
      if (cut && files.length < 2) return null;
      return files.length ? files : null;
    }
    return null;
  }
  static numeric(v) {
    const clean = v.replace(/[«»%]/g, '').trim();
    return /^[\d/+\-.,\s]+$/.test(clean) || /^(I|II|III|IV|V|VI)$/.test(clean);
  }
  static regex(tpl) {
    if (!tpl.re) {
      const src = tpl.parts.map((p) => (p.v ? '(.+?)' : String(p.raw || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
      tpl.re = new RegExp('^' + src + '$', 's');
    }
    return tpl.re;
  }
  // Значение подстановки → файлы: имя целиком, число, «7/2/9», римский уровень; прочее (таланты) — молча.
  static valueFiles(v) {
    const m = AstraVoice.map || {};
    const clean = v.replace(/[«»]/g, '').trim();
    if (m['name:' + clean]) return [m['name:' + clean]];
    const roman = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 }[clean];
    const nums = roman ? [roman] : /^[\d/+-]+$/.test(clean) ? clean.split('/').map((x) => Math.abs(Number(x))) : [];
    return nums.filter((n) => Number.isInteger(n) && m['num:' + n]).map((n) => m['num:' + n]);
  }

  // Сказать вслух. Возвращает «звук» (ended / paused / событие ended), чтобы рот двигался, пока он
  // звучит, или null. Порядок: озвученная фраза целиком → из кусков → междометие эмоции.
  // Файлы реплики: «вставка» в начале (lead) — своим файлом, дальше фраза целиком, из кусков или междометие.
  static filesFor(text, emotion) {
    const m = AstraVoice.map || {};
    const leads = INTERJECTIONS.ru.lead;
    for (let i = 0; i < leads.length; i++) {
      if (!text.startsWith(leads[i] + ' ') || !m[`ij:lead:${i}`]) continue;
      return [m[`ij:lead:${i}`], ...AstraVoice.filesFor(text.slice(leads[i].length + 1), emotion)];
    }
    if (m[text]) return [m[text]];
    return AstraVoice.pieces(text) || [AstraVoice.fileFor(text, emotion)].filter(Boolean);
  }

  static play(text, emotion = 'neutral') {
    if (!AstraVoice.on()) return null;
    if (!AstraVoice.map) { AstraVoice.load(); return null; }
    // готовый звук для этой реплики (живой голос ответа с сайта) — один раз
    const url = AstraVoice.nextUrl;
    AstraVoice.nextUrl = null;
    // Живой голос приходит в ответе как audio data URL. Не открываем произвольные внешние ссылки.
    const files = /^data:audio\/(?:mpeg|ogg|wav);base64,/i.test(url || '') ? [url] : AstraVoice.filesFor(text, emotion);
    if (!files.length) return null;
    AstraVoice.stop();
    const seq = new EventTarget();
    seq.ended = false;
    seq.paused = false;
    const vol = AstraVoice.volume();
    let i = 0;
    const next = () => {
      if (seq.paused) return;
      if (i >= files.length) { seq.ended = true; seq.dispatchEvent(new Event('ended')); return; }
      const f = files[i++];
      const a = new Audio(/^(data:|blob:|https?:)/.test(f) ? f : DIR + f);
      a.volume = vol;
      let gone = false; // ended / error / отказ play() — дальше ровно один раз
      let guard = 0;
      const go = () => { if (!gone) { gone = true; clearTimeout(guard); next(); } };
      a.addEventListener('ended', go, { once: true });
      a.addEventListener('error', go, { once: true });
      // звук остановил не seq.stop, а браузер/система (смена аудиоустройства и т.п.): ended не придёт,
      // и она «говорила» бы вечно — реплики копились в очереди, облачко и голос пропадали
      a.addEventListener('pause', () => { if (!seq.paused && !a.ended) go(); });
      // запасной сторож: файл завис и не играет — не дольше длины файла + 3 с (или 15 с, пока длина не известна)
      const arm = (ms) => { clearTimeout(guard); guard = setTimeout(() => { if (!seq.paused) go(); }, ms); };
      a.addEventListener('loadedmetadata', () => { if (Number.isFinite(a.duration)) arm(a.duration * 1000 + 3000); }, { once: true });
      arm(15000);
      seq.current = a;
      a.play().catch(go);
    };
    seq.stop = () => { seq.paused = true; try { seq.current?.pause(); } catch {} };
    seq.files = files;
    next();
    AstraVoice.audio = seq;
    return seq;
  }

  static stop() {
    try { AstraVoice.audio?.stop?.(); } catch {}
    AstraVoice.audio = null;
  }
}
