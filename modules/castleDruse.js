// «Кристальная друза» — украшение 7×7 с 500 уровнями (pw-api Farm.DECORS): ничего не производит, с каждым
// уровнем растёт вверх и вширь, густеет и меняет цвет. Мешей и текстур в content нет: всё строится здесь по
// номеру уровня. Вверх растёт быстрее всего в начале (HEIGHT_POWER), ширина упирается в свой участок.
//
// Малые кристаллы (KINDS, 1×1, 2×2, 3×3) — та же модель поменьше: 200 уровней с теми же цветами, ставят сколько
// угодно, уровень общий на размер.
//
// Стенд: ?previewCastle=1&previewDruse=<уровень>
import { Castle } from './castle.js';
import { CastleFarm } from './castleFarm.js';
import { CastleLighting } from './castleLighting.js';
import { Settings } from './settings.js';
import { createObject, createTexture } from './castleHeroStatue.js';

const NAME = 'druse';
const GROUND = { doct: 26.8, ad: 27.6 }; // высота земли в координатах сцены

// size — клеток (клетка — 7 единиц замка). Пары — на 1 уровне и сколько добавится к последнему:
// height — главный кристалл, spread — радиус основания куста, thickness — толщина кристаллов,
// rocks — камней вокруг и rock — их величина. crystals — сколько кристаллов добавится к главному.
export const KINDS = {
  druse: { size: 7, maxLevel: 500, height: [9, 56], spread: [2.5, 12], thickness: [2, 3.6], crystals: 24, rocks: [9, 13], rock: 1 },
  druse_shard: { size: 1, maxLevel: 200, height: [3.5, 11], spread: [0.3, 1], thickness: [0.7, 0.45], crystals: 4, rocks: [4, 1], rock: 0.3 },
  druse_small: { size: 2, maxLevel: 200, height: [5, 19], spread: [0.7, 2.6], thickness: [1, 1], crystals: 8, rocks: [5, 3], rock: 0.5 },
  druse_medium: { size: 3, maxLevel: 200, height: [6, 27], spread: [1.1, 3.6], thickness: [1.3, 1.5], crystals: 13, rocks: [7, 5], rock: 0.65 },
};
const HEIGHT_POWER = 0.42;
const SIDES = 6;

// Цвет по уровням большой друзы, между точками — плавно; малые проходят те же цвета за свои 200
const COLORS = [
  [1, [70, 140, 225]],
  [100, [40, 215, 220]],
  [200, [60, 215, 150]],
  [250, [50, 160, 240]],
  [300, [140, 95, 240]],
  [400, [235, 75, 165]],
  [500, [255, 185, 55]],
];

// Атлас: столбцы — оттенок × освещённость грани, последние — камни. Верхняя половина — бок, нижняя — остриё
const TINTS = 4;
const SHADES = [0.72, 0.9, 1.08];
const ROCKS = [
  [84, 88, 112],
  [66, 68, 94],
  [104, 104, 120],
  [74, 80, 116],
];
const COLUMNS = TINTS * SHADES.length + ROCKS.length;
const TILE = 32;
const ATLAS_HEIGHT = 256;

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
// одинаковая друза у всех и при каждой перестройке
const noise = (n) => {
  const x = Math.sin(n * 127.1 + 3.7) * 43758.5453;
  return x - Math.floor(x);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
};
const progress = (level, kind) => (clamp(level, 1, KINDS[kind].maxLevel) - 1) / (KINDS[kind].maxLevel - 1);

export function druseHeight(level, kind = NAME) {
  const { height } = KINDS[kind];
  return height[0] + height[1] * progress(level, kind) ** HEIGHT_POWER;
}

export function druseColor(level, kind = NAME) {
  const point = 1 + progress(level, kind) * (KINDS.druse.maxLevel - 1);
  const i = Math.max(1, COLORS.findIndex(([at]) => point <= at + 1e-6));
  const [from, a] = COLORS[i - 1];
  const [to, b] = COLORS[i];
  const t = clamp((point - from) / (to - from));
  return a.map((v, k) => v + (b[k] - v) * t);
}

// Огранённый столбик: SIDES боков и остриё; у каждой грани своя плоская нормаль и свой столбец атласа
function addShard(out, { at, height, radius, lean, direction, turn, sides = SIDES, cap = 0.28, column }) {
  const axis = [Math.cos(direction) * Math.sin(lean), Math.cos(lean), Math.sin(direction) * Math.sin(lean)];
  const u = normalize(cross(axis, Math.abs(axis[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
  const v = cross(axis, u);
  const ring = (t, k) =>
    Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2 + turn;
      return at.map((c, q) => c + axis[q] * height * t + (u[q] * Math.cos(a) + v[q] * Math.sin(a)) * radius * k);
    });
  const low = ring(0, 0.8);
  const high = ring(1 - cap, 1);
  const tip = at.map((c, q) => c + axis[q] * height);
  const middle = at.map((c, q) => c + axis[q] * height * 0.5);
  const face = (points, uvs, i, tipFace) => {
    let normal = normalize(cross(points[1].map((x, q) => x - points[0][q]), points[2].map((x, q) => x - points[0][q])));
    const outward = points[0].reduce((sum, x, q) => sum + (x - middle[q]) * normal[q], 0) > 0;
    if (!outward) normal = normal.map((x) => -x);
    const c = column(i);
    const vertex = (k) => [...points[k], ...normal, (c + 0.04 + uvs[k][0] * 0.92) / COLUMNS, (tipFace ? 0.5 : 0) + 0.01 + uvs[k][1] * 0.48];
    // обход — как у мешей замка: векторное произведение сторон смотрит наружу
    for (let k = 1; k + 1 < points.length; k++) {
      const order = outward ? [0, k, k + 1] : [0, k + 1, k];
      for (const p of order) out.push(...vertex(p));
    }
  };
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    face([low[i], low[j], high[j], high[i]], [[0, 0], [1, 0], [1, 1], [0, 1]], i, false);
    face([high[i], high[j], tip], [[0, 0], [1, 0], [0.5, 1]], i, true);
  }
}

// Вершины друзы: позиция, нормаль, uv (Y вверх, начало — середина участка на земле)
export function druseMesh(level, kind = NAME) {
  const out = [];
  const { spread: around, thickness, crystals, rocks: stones, rock } = KINDS[kind];
  const t = progress(level, kind);
  const grown = t ** 0.6;
  const spread = around[0] + around[1] * grown;
  const height = druseHeight(level, kind);

  const rocks = stones[0] + Math.round(grown * stones[1]);
  for (let i = 0; i < rocks; i++) {
    const a = (i / rocks) * Math.PI * 2 + noise(i);
    const r = (spread + 2.2 * rock) * (0.8 + noise(i + 50) * 0.35);
    addShard(out, {
      at: [Math.cos(a) * r, -0.4 * rock, Math.sin(a) * r],
      height: (1.8 + noise(i + 9) * 2.4) * rock,
      radius: (1.7 + noise(i + 20) * 1.6) * rock,
      lean: 0.35,
      direction: a,
      turn: i,
      sides: 5,
      cap: 0.45,
      column: (side) => TINTS * SHADES.length + ((i + side) % ROCKS.length),
    });
  }

  // новый кристалл не выскакивает сразу, а подрастает с уровнем (part)
  const count = 1 + crystals * t ** 0.75;
  for (let i = 0; i < Math.ceil(count); i++) {
    const part = clamp(count - i);
    const away = i ? Math.sqrt(i / (crystals + 1)) : 0; // от середины к краю
    const size = (i ? 0.78 - 0.45 * away + noise(i) * 0.15 : 1) * (0.3 + 0.7 * part);
    const a = i * 2.4; // золотой угол: кристаллы не ложатся рядами
    addShard(out, {
      at: [Math.cos(a) * away * spread, -0.5, Math.sin(a) * away * spread],
      height: height * size,
      radius: (thickness[0] + thickness[1] * grown) * (0.55 + 0.45 * size),
      lean: i ? 0.08 + 0.26 * away * grown : 0.06,
      direction: a,
      turn: i,
      column: (side) => (i % TINTS) * SHADES.length + ((side * 2 + i) % SHADES.length),
    });
  }
  return new Float32Array(out);
}

// Грани с яркими рёбрами: низ темнее, к острию светлее
export function druseTexture(level, kind = NAME) {
  const width = COLUMNS * TILE;
  const data = new Uint8ClampedArray(width * ATLAS_HEIGHT * 4);
  const base = druseColor(level, kind);
  const half = ATLAS_HEIGHT / 2;
  for (let column = 0; column < COLUMNS; column++) {
    const rock = column - TINTS * SHADES.length;
    const tint = Math.floor(column / SHADES.length) / (TINTS - 1) - 0.5;
    const shade = SHADES[column % SHADES.length];
    const color = rock >= 0 ? ROCKS[rock] : [base[0] + tint * 34, base[1] - tint * 40, base[2] + tint * 20].map((v) => v * shade);
    const edgeColor = rock >= 0 ? color.map((v) => v * 0.45) : color.map((v) => v * 0.3 + 178);
    for (let y = 0; y < ATLAS_HEIGHT; y++) {
      const tip = y >= half;
      const up = ((y % half) + 0.5) / half;
      for (let x = 0; x < TILE; x++) {
        const side = (x + 0.5) / TILE;
        const reach = tip ? ((1 - up) / 2 - Math.abs(side - 0.5)) * TILE : Math.min(side, 1 - side) * TILE;
        const across = tip ? up * half * 0.35 : (1 - up) * half * 0.35; // ребро между боком и остриём
        const edge = clamp(1.25 - Math.min(reach, across) / 2.2);
        const light = rock >= 0 ? 0.85 + 0.25 * up : tip ? 1.12 + 0.12 * up : 0.62 + 0.45 * up + (side + up * 0.7 > 1.05 ? 0.09 : 0);
        const k = ((y * width) + column * TILE + x) * 4;
        for (let c = 0; c < 3; c++) {
          const body = color[c] * light;
          data[k + c] = body + (edgeColor[c] - body) * edge * (rock >= 0 ? 0.6 : 0.75);
        }
        data[k + 3] = 255;
      }
    }
  }
  return { width, height: ATLAS_HEIGHT, data };
}

function haloTexture() {
  const size = 64;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.min(1, Math.hypot(x - 31.5, y - 31.5) / 31);
      const v = 255 * (1 - d) ** 1.8;
      data.set([v, v, v, 255], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}

function bounds(mesh) {
  const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < mesh.length; i += 8) {
    for (let k = 0; k < 3; k++) {
      box[0][k] = Math.min(box[0][k], mesh[i + k]);
      box[1][k] = Math.max(box[1][k], mesh[i + k]);
    }
  }
  return box;
}

export class CastleDruse {
  static NAME = NAME;

  static previewLevel = 0;

  static states = new WeakMap(); // здание сцены → что построено (сцена новая — строим заново)

  // Здание без объектов: Castle.buildScene кладёт его в сцену рядом со зданиями из scenes.json
  static building(kind = NAME) {
    const { size } = KINDS[kind];
    return { size: [size, size], objects: [], transparentObjects: [] };
  }

  static level(kind = NAME) {
    return clamp(CastleDruse.previewLevel || Number(CastleFarm.state?.decors?.[kind]?.level) || 1, 1, KINDS[kind].maxLevel);
  }

  // каждый кадр; друза стоит в замке или едет за курсором. Одинаковые делят одну модель
  static update(buildingsToDraw) {
    for (const kind of Object.keys(KINDS)) if (buildingsToDraw.some((b) => b.name === kind)) CastleDruse.updateKind(kind);
  }

  static updateKind(kind) {
    const building = Castle.sceneBuildings?.[kind];
    if (!building) return;
    const level = CastleDruse.level(kind);
    let s = CastleDruse.states.get(building);
    if (!s) CastleDruse.states.set(building, (s = { level: 0, crystal: null, halo: null }));
    if (s.level !== level) CastleDruse.rebuild(kind, building, s, level);

    // свет изнутри: ночью друза не темнеет вместе с замком и подсвечивает землю
    const shines = Settings.settings?.buildingLights !== false;
    const night = shines ? CastleLighting.nightLevel : 0;
    const breath = 0.9 + 0.1 * Math.sin((Castle.currentTime / 6) * Math.PI * 2);
    s.crystal.selfLit = shines;
    s.crystal.minLight = 0.95 + 0.25 * night * breath;
    const glow = (0.1 + 0.4 * night) * breath;
    s.halo.tintColor = [...s.color.map((c) => c * glow), 1];
    if (CastleLighting.templates) {
      const y = GROUND[Castle.currentSceneName] + Math.min(14, s.height * 0.4);
      CastleLighting.templates[kind] = [{ pos: [0, y, 0], color: s.color, radius: 2 + KINDS[kind].size * 3 + s.height * 0.4, intensity: 1.5 * breath, flicker: 0 }];
    }
  }

  static rebuild(kind, building, s, level) {
    const gl = Castle.gl;
    const old = s.crystal;
    const ground = GROUND[Castle.currentSceneName];
    const transform = [1, 0, 0, 0, 0, 1, 0, ground, 0, 0, 1, 0, 0, 0, 0, 1];
    const mesh = druseMesh(level, kind);
    let texture = createTexture(druseTexture(level, kind));
    if (old) {
      // текстура прежнего уровня освобождает своё место в списке сцены
      gl.deleteTexture(Castle.sceneTextures[old.textureId]);
      Castle.sceneTextures[old.textureId] = Castle.sceneTextures.pop();
      texture = old.textureId;
    }
    s.crystal = createObject(`${kind}/crystals`, 'shader_pos_norm_uv', texture, transform, mesh, 32, bounds(mesh));
    if (old) gl.deleteBuffer(old.meshData.vertices);
    if (!s.halo) {
      const r = (KINDS[kind].size * 7) / 2;
      const p = (x, z) => [x * r, 0.5, z * r, 0, 1, 0, (x + 1) / 2, (z + 1) / 2];
      const quad = new Float32Array([p(-1, -1), p(1, 1), p(1, -1), p(-1, -1), p(-1, 1), p(1, 1)].flat());
      s.halo = createObject(`${kind}/halo`, 'shader_pos_norm_uv', createTexture(haloTexture()), [...transform], quad, 32, [[-r, 0.5, -r], [r, 0.5, r]], { blend: ['ONE', 'ONE'], minLight: 1.6, selfLit: true });
    }
    s.level = level;
    s.height = druseHeight(level, kind);
    s.color = druseColor(level, kind).map((c) => c / 255);
    building.objects = [s.crystal];
    building.transparentObjects = [s.halo];
    delete Castle.buildingBoundsCache[kind]; // подсказка и метки — над новой верхушкой
    Castle.isStaticSMCached = false;
  }
}
