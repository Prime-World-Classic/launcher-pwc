// «Домик Астры» в замке: скелетная анимация модели и клипы по команде (дверь, ставни, сон).
//
// Модель готовит tools/pw-convert/build_astra_house.py (Blender): статичная часть — meshes/astra_house/body.bin,
// анимированная — meshes/astra_house/anim.bin (шейдер shader_pos_norm_uv_skin_ak, как у питомцев), свечения окон
// и фонарей — meshes/astra_house/glow.bin (аддитивные — из них замок сам делает ночные огни), скелет, клипы,
// границы и метки (дверь, окно, труба…) — content/astra_house/house.json + house.bin.
// Клипы: idle (по кругу), door_open / door_close, shutter_open / shutter_close, sleep. Открывающие клипы
// замирают на последнем кадре (дверь осталась открытой), закрывающие и sleep возвращаются к idle / держатся.
// Пока модели нет (в scenes.json заглушка "placeholder": true) — анимации нет, метки — запасные (по границам).
import { Skeleton, fetchOk } from '../easel/easelRenderer.js';
import { packRows, redrawShadowRect, skinShadowRects } from '../castleSkin.js';

const NAME = 'astra_house';
const MESH = 'astra_house/anim.bin';
const BASE = 'content/astra_house/';
const BLEND = 0.35; // переход между клипами, сек
const STEP = 1 / 30;
const HOLD = new Set(['door_open', 'shutter_open', 'sleep']); // замирают на последнем кадре

// Проигрыватель: idle по кругу; play(clip) — один раз с плавным переходом, потом держит или в idle.
export class HousePlayer {
  constructor(skel, anims) {
    this.skel = skel;
    this.anims = anims;
    this.pose = new Float32Array(skel.count * 16);
    this.bones = new Float32Array(skel.count * 12);
    this.cur = { anim: anims.includes('idle') ? 'idle' : anims[0], start: 0, loop: true };
    this.prev = null;
    this.queue = [];
  }
  play(anim, time) {
    if (!this.anims.includes(anim)) return false;
    this.prev = { anim: this.cur.anim, time: this.local(time) };
    this.cur = { anim, start: time, loop: false, hold: HOLD.has(anim) };
    return true;
  }
  local(time) {
    const dur = this.skel.duration(this.cur.anim) || 1;
    const t = time - this.cur.start;
    if (this.cur.loop) return t % dur;
    return Math.min(t, dur);
  }
  update(time) {
    const dur = this.skel.duration(this.cur.anim) || 1;
    if (!this.cur.loop && !this.cur.hold && time - this.cur.start >= dur && this.anims.includes('idle')) {
      this.prev = { anim: this.cur.anim, time: dur };
      this.cur = { anim: 'idle', start: time, loop: true };
    }
    const t = this.local(time);
    const since = time - this.cur.start;
    if (this.prev && since < BLEND) {
      this.skel.pose(this.pose, this.prev.anim, this.prev.time, false, { anim: this.cur.anim, time: t, loop: this.cur.loop, weight: since / BLEND });
    } else {
      this.prev = null;
      this.skel.pose(this.pose, this.cur.anim, t, this.cur.loop);
    }
    packRows(this.bones, this.pose, this.skel.count); // 3 строки аффинной матрицы на кость (как у питомцев)
  }
}

let desc = null; // Promise<house.json>
let state = null; // { ready, player, box, last, shadowDirty, obj }
let pending = []; // клипы, заказанные до загрузки

function animObject(Castle) {
  const b = Castle.sceneBuildings && Castle.sceneBuildings[NAME];
  const obj = b && b.objects.find((o) => o.meshName === MESH);
  return obj && obj.meshData && obj.meshData.vertices ? obj : null;
}

export class CastleAstraHouse {
  static Castle = null;
  static info = null; // house.json (метки, клипы) — и без скелета: метки нужны Astra

  // описание домика (метки) — грузится один раз; null, если модели ещё нет
  static load() {
    if (!desc) desc = fetchOk(BASE + 'house.json').then((d) => (CastleAstraHouse.info = d)).catch(() => (CastleAstraHouse.info = null));
    return desc;
  }

  // метки своей фракции: домик — «Дом» Доктов или Адорнийцев в цветах Астры (house.json → factions),
  // у прототипа — общие markers
  static markers() {
    const info = CastleAstraHouse.info;
    const scene = CastleAstraHouse.Castle?.currentSceneName;
    return info?.factions?.[scene]?.markers || info?.markers || null;
  }

  // каждый кадр из Castle: поза анимированной части, если домик стоит в замке или ставится
  static update(Castle, buildingsToDraw) {
    CastleAstraHouse.Castle = Castle;
    if (!buildingsToDraw.some((b) => b.name === NAME)) return;
    CastleAstraHouse.load();
    CastleAstraHouse.spin(Castle);
    const obj = animObject(Castle);
    if (!obj) return;
    if (!state || state.obj !== obj) {
      state = { ready: false, obj };
      Promise.all([CastleAstraHouse.load(), fetchOk(BASE + 'house.bin', 'buf')])
        .then(([d, buf]) => {
          if (!d?.skeleton) throw new Error('astra_house: в house.json нет скелета');
          const skel = new Skeleton(d.skeleton, new Float32Array(buf));
          if (skel.count > Castle.SKIN_MAX_BONES) throw new Error('astra_house: костей больше, чем Castle.SKIN_MAX_BONES');
          const player = new HousePlayer(skel, Object.keys(d.skeleton.anims));
          Object.assign(state, { ready: true, player, box: d.box, last: -1, shadowDirty: false });
          obj.meshData.bboxMin = d.box[0];
          obj.meshData.bboxMax = d.box[1];
          obj.bones = player.bones;
          for (const a of pending) player.play(a, Castle.currentTime);
          pending = [];
          player.update(Castle.currentTime);
        })
        .catch((e) => console.error(e));
      return;
    }
    if (!state.ready) return;
    const time = Castle.currentTime;
    state.player.update(time);
    if (state.last < 0 || time - state.last >= STEP) {
      state.last = time;
      state.shadowDirty = true;
    }
  }

  // армилла над крышей (astra_house_decor.py: меши astra_house/spin_*, glow_spin_* — вершины около её центра):
  // кольца и кристалл медленно поворачиваются вокруг вертикали — поворот в transform объекта, сдвиг не трогаем
  static spin(Castle) {
    const b = Castle.sceneBuildings && Castle.sceneBuildings[NAME];
    if (!b) return;
    const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const a = reduce ? 0 : ((Castle.currentTime || 0) * 0.35) % (Math.PI * 2);
    const c = Math.cos(a), s = Math.sin(a);
    for (const list of [b.objects, b.transparentObjects]) {
      for (const o of list || []) {
        const m = String(o.meshName || '');
        if (!m.startsWith('astra_house/spin_') && !m.startsWith('astra_house/glow_spin_')) continue;
        const t = o.transform;
        if (!t) continue;
        t[0] = c; t[1] = 0; t[2] = s;
        t[4] = 0; t[5] = 1; t[6] = 0;
        t[8] = -s; t[9] = 0; t[10] = c;
      }
    }
  }

  static updateShadow(Castle, buildingsToDraw) {
    if (!Castle.depthFramebuffer || !state?.ready || !state.shadowDirty) return;
    state.shadowDirty = false;
    const visible = buildingsToDraw.filter((b) => !b.outlined);
    const rects = skinShadowRects(Castle, visible, NAME, state.obj, state.box, []);
    for (const r of rects) redrawShadowRect(Castle, r, visible);
  }

  // свечения домика (окна, фонарь, гирлянда): во сне гаснут — через tintColor объекта (читается при отрисовке)
  static lights(on) {
    const objs = CastleAstraHouse.Castle?.sceneBuildings?.[NAME]?.transparentObjects || [];
    for (const o of objs) {
      if (!String(o.meshName || '').startsWith('astra_house/glow_')) continue;
      o.tintBase ||= o.tintColor ? o.tintColor.slice() : [1, 1, 1, 1];
      o.tintColor = on ? o.tintBase.slice() : [o.tintBase[0], o.tintBase[1], o.tintBase[2], 0];
    }
  }

  // клип по команде (Astra: открыть дверь, ставни, уснуть); true — клип есть
  static play(anim) {
    CastleAstraHouse.lights(anim !== 'sleep');
    const Castle = CastleAstraHouse.Castle;
    if (state?.ready && Castle) return state.player.play(anim, Castle.currentTime);
    if (!pending.includes(anim)) pending.push(anim);
    return Boolean(CastleAstraHouse.info?.skeleton?.anims?.[anim]);
  }
  static duration(anim) {
    return state?.ready ? state.player.skel.duration(anim) : 0;
  }
}
