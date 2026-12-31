// Модель героя прямо из данных клиента (Game/Packs/*.pile): основной облик, скелет, idle-клипы и
// текстуры с перекраской — для статуи в замке (castleHeroStatue.js). В content лаунчера моделей нет.
//
// Цепочка: Heroes/<X>/_.HROB → heroSkins (скин по persistentId) или heroSceneObjects[0] (сторона A —
// основной облик лаунчера, сторона B у него отдельный скин) → SOBJ → DBAnimatedSceneComponent: skins (.skin + материалы), skeletonFileName (.skel),
// animations (.anim), attached (оружие .stat на точках крепления LOLS).
// Форматы двоичных файлов — как в tools/pw-convert/pwmodel.py (H6GeometryFileHeader, SkeletonData,
// SkeletalAnimationData), перекраска — Render/OnlineShaders/RecolorTexture.psh.
//
// Меш выдаётся под шейдер замка shader_pos_norm_uv_skin(_ak): pos3 norm3 uv2 (float) + индексы костей 4×u8 +
// веса 4×u8 (сумма 255), 40 байт. Индексы — в палитре куска (palette → кость скелета): у скелета бывает до
// 127 костей, а в палитре куска их не больше 72 (Castle.SKIN_MAX_BONES).
import * as mat4 from '../glMatrix/mat4.js';
import * as quat from '../glMatrix/quat.js';
import { Skeleton } from '../easel/easelRenderer.js';
import { ClientData } from './clientData.js';
import { decodeDds } from './dds.js';
import { ropeBones } from './heroPhysics.js';
import { child, at, textAt, items } from './xdb.js';

export const VERTEX_BYTES = 40;
const SIG_STATIC = 0x54415458; // 'XTAT'
const SIG_SKIN = 0x4e494b58; // 'XKIN'
const USAGE_POSITION = 0;
const USAGE_WEIGHT = 1;
const USAGE_INDICES = 2;
const USAGE_NORMAL = 3;
const USAGE_UV = 5;
const TYPE_D3DCOLOR = 4;
const pause = () => new Promise((resolve) => setTimeout(resolve, 0)); // чтение длинное — не держим кадры замка
const TEXTURE_SIZE = 512; // герой в замке занимает 100–300 точек экрана, 1024 и 2048 не нужны

// ---------------------------------------------------------------------------------------
// Двоичные файлы

function reader(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (p) => view.getUint32(p, true);
  const i32 = (p) => view.getInt32(p, true);
  const f32 = (p) => view.getFloat32(p, true);
  const u16 = (p) => view.getUint16(p, true);
  // число элементов и смещение от начала поля (sv в pwmodel.py)
  const list = (p) => [u32(p), p + u32(p + 4)];
  return { view, u32, i32, f32, u16, list };
}

export function parseGeometry(bytes) {
  const r = reader(bytes);
  const signature = r.u32(0);
  if (signature !== SIG_STATIC && signature !== SIG_SKIN) throw new Error('не .stat/.skin');
  const vertexOffset = r.u32(20);
  const indexOffset = r.u32(24);
  const reindexOffset = r.u32(28);
  const [count, base] = r.list(36);
  const fragments = [];
  for (let i = 0; i < count; i++) {
    const p = base + i * 40;
    const elements = {};
    const [elementCount, elementBase] = r.list(p + 32);
    for (let e = 0; e < elementCount; e++) {
      const q = elementBase + e * 20;
      const usage = r.u32(q + 12);
      if (r.u32(q + 16) === 0 && !elements[usage]) elements[usage] = { offset: r.u32(q + 4), type: r.u32(q + 8) };
    }
    fragments.push({
      stride: r.u32(p),
      baseVertex: r.i32(p + 4),
      startIndex: r.u32(p + 16),
      triangles: r.u32(p + 20),
      material: r.u32(p + 24),
      stream: r.u32(p + 28),
      elements,
      palette: null,
    });
  }
  if (reindexOffset) {
    const [n, b] = r.list(reindexOffset);
    for (let i = 0; i < n && i < count; i++) {
      const [length, start] = r.list(b + i * 8);
      fragments[i].palette = Array.from({ length }, (_, k) => r.u16(start + k * 2));
    }
  }
  return { bytes, vertexOffset, indexOffset, fragments };
}

// Кусок меша → вершины без индексов (VERTEX_BYTES на вершину). Без костей (.stat) — всё на кость 0 палитры.
export function fragmentVertices(geometry, fragment) {
  const { bytes, vertexOffset, indexOffset } = geometry;
  const r = reader(bytes);
  const { elements, stride } = fragment;
  const position = elements[USAGE_POSITION].offset;
  const normal = elements[USAGE_NORMAL]?.offset;
  const uv = elements[USAGE_UV]?.offset;
  const weight = elements[USAGE_WEIGHT]?.offset;
  const indices = elements[USAGE_INDICES];
  const skinned = fragment.palette && weight !== undefined && indices;
  const count = fragment.triangles * 3;
  const out = new ArrayBuffer(count * VERTEX_BYTES);
  const floats = new Float32Array(out);
  const raw = new Uint8Array(out);
  for (let i = 0; i < count; i++) {
    const index = r.u32(indexOffset + (fragment.startIndex + i) * 4) + fragment.baseVertex;
    const v = vertexOffset + fragment.stream + index * stride;
    const f = i * (VERTEX_BYTES / 4);
    for (let k = 0; k < 3; k++) {
      floats[f + k] = r.f32(v + position + k * 4);
      floats[f + 3 + k] = normal === undefined ? (k === 2 ? 1 : 0) : r.f32(v + normal + k * 4);
    }
    if (uv !== undefined) {
      floats[f + 6] = r.f32(v + uv);
      floats[f + 7] = 1 + r.f32(v + uv + 4); // как в pwmodel.py: V хранится в -1..0, текстура с повтором
    }
    const b = i * VERTEX_BYTES + 32;
    if (!skinned) {
      raw[b + 4] = 255;
      continue;
    }
    const q = v + indices.offset;
    // D3DCOLOR в шейдер приходит как BGRA, UBYTE4 — как есть
    const order = indices.type === TYPE_D3DCOLOR ? [2, 1, 0, 3] : [0, 1, 2, 3];
    let rest = 255;
    let heaviest = 0;
    let best = -1;
    for (let k = 0; k < 4; k++) {
      const w = r.f32(v + weight + k * 4);
      const byte = Math.max(0, Math.min(255, Math.round(w * 255)));
      const bone = bytes[q + order[k]];
      raw[b + k] = byte && bone < fragment.palette.length ? bone : 0;
      raw[b + 4 + k] = byte;
      rest -= byte;
      if (w > best) {
        best = w;
        heaviest = k;
      }
    }
    raw[b + 4 + heaviest] += rest; // остаток округления — самой тяжёлой кости
  }
  return out;
}

export function parseSkeleton(bytes) {
  const r = reader(bytes);
  const count = r.u32(0);
  const [bindCount, bindBase] = r.list(4);
  const invBind = Array.from({ length: bindCount }, (_, i) => Array.from({ length: 12 }, (_, k) => r.f32(bindBase + i * 48 + k * 4)));
  const [parentCount, parentBase] = r.list(12);
  const parents = Array.from({ length: parentCount }, (_, i) => r.i32(parentBase + i * 4));
  const [nameCount, nameBase] = r.list(20);
  const decoder = new TextDecoder();
  const sorted = Array.from({ length: nameCount }, (_, i) => {
    const p = nameBase + i * 8;
    const start = p + r.u32(p);
    return decoder.decode(bytes.subarray(start, start + r.u32(p + 4))).split('\0')[0];
  });
  const [orderCount, orderBase] = r.list(28);
  const names = new Array(count).fill('');
  for (let i = 0; i < orderCount; i++) names[r.u32(orderBase + i * 4)] = sorted[i];
  return { names, parents, invBind };
}

// → { minTime, maxTime, frames, tracks } — на кость поток «n, p…, n, r…, n, s…», как ждёт Skeleton
export function parseAnimation(bytes) {
  const r = reader(bytes);
  if (r.u32(0) !== 0x4d494e41) throw new Error('не .anim'); // 'ANIM'
  const [bones, base] = r.list(12);
  let frames = 1;
  const tracks = Array.from({ length: bones }, (_, i) => {
    const track = [];
    [3, 4, 3].forEach((size, k) => {
      const [n, start] = r.list(base + i * 24 + k * 8);
      frames = Math.max(frames, n);
      track.push(n);
      for (let j = 0; j < n * size; j++) track.push(r.f32(start + j * 4));
    });
    return track;
  });
  return { minTime: r.f32(4), maxTime: r.f32(8), frames, tracks };
}

// Skeleton считает кости подряд, поэтому родитель должен идти раньше ребёнка; у Лагуны и Тауруса это не так.
// → порядок костей: order[новый номер] = номер в файле
export function boneOrder(parents) {
  const order = [];
  const placed = new Set();
  const place = (bone) => {
    if (bone < 0 || placed.has(bone)) return;
    placed.add(bone);
    place(parents[bone]);
    order.push(bone);
  };
  parents.forEach((_, bone) => place(bone));
  return order;
}

// → { skeleton, index }: index[номер кости в файле] = номер в skeleton
export function buildSkeleton(desc, animations) {
  const order = boneOrder(desc.parents);
  const index = [];
  order.forEach((bone, i) => (index[bone] = i));
  const anims = {};
  const floats = [];
  for (const [name, a] of Object.entries(animations)) {
    if (a.tracks.length !== order.length) continue; // клип от другого скелета
    anims[name] = { minTime: a.minTime, maxTime: a.maxTime, bones: order.length, frames: a.frames, offset: floats.length };
    for (const bone of order) for (const value of a.tracks[bone]) floats.push(value);
  }
  const sorted = {
    names: order.map((bone) => desc.names[bone]),
    parents: order.map((bone) => (desc.parents[bone] < 0 ? -1 : index[desc.parents[bone]])),
    invBind: order.map((bone) => desc.invBind[bone]),
    anims,
  };
  return { skeleton: new Skeleton(sorted, new Float32Array(floats)), index, order };
}

// ---------------------------------------------------------------------------------------
// Текстуры

// Кусок уровня DDS (строки пикселей from … from + rows) отдельным DDS с одним уровнем
function sliceDds(bytes, offset, size, width, height) {
  const out = new Uint8Array(128 + size);
  out.set(bytes.subarray(0, 128));
  out.set(bytes.subarray(offset, offset + size), 128);
  const view = new DataView(out.buffer);
  view.setUint32(12, height, true);
  view.setUint32(16, width, true);
  view.setUint32(28, 1, true);
  return out;
}

// DDS → RGBA не больше limit: берём подходящий мип-уровень, а если их в файле нет — усредняем
// (полосами с передышкой: 4096×4096 целиком — секунда работы и 64 МБ)
export async function decodeSmall(bytes, limit = TEXTURE_SIZE) {
  const r = reader(bytes);
  let height = r.u32(12);
  let width = r.u32(16);
  const compressed = Boolean(r.u32(80) & 4);
  const block = String.fromCharCode(...bytes.subarray(84, 88)) === 'DXT1' ? 8 : 16;
  const pixel = r.u32(88) / 8;
  const rowBytes = (w) => (compressed ? Math.ceil(w / 4) * block : w * pixel); // строка блоков или пикселей
  const levelBytes = (w, h) => rowBytes(w) * (compressed ? Math.ceil(h / 4) : h);
  let offset = 128;
  for (let mips = r.u32(28); mips > 1 && Math.max(width, height) > limit; mips--) {
    const next = offset + levelBytes(width, height);
    const w = Math.max(1, width >> 1);
    const h = Math.max(1, height >> 1);
    if (next + levelBytes(w, h) > bytes.length) break; // уровней меньше, чем обещано
    [offset, width, height] = [next, w, h];
  }
  const factor = Math.ceil(Math.max(width, height) / limit);
  if (factor <= 1) return decodeDds(sliceDds(bytes, offset, levelBytes(width, height), width, height));

  const out = { width: Math.floor(width / factor), height: Math.floor(height / factor), data: null };
  out.data = new Uint8ClampedArray(out.width * out.height * 4);
  const rows = factor * 4; // кратно и блоку DXT, и шагу усреднения
  for (let from = 0; from + factor <= height; from += rows) {
    const count = Math.min(rows, height - from);
    const start = offset + rowBytes(width) * (compressed ? from / 4 : from);
    const strip = decodeDds(sliceDds(bytes, start, levelBytes(width, count), width, count));
    for (let y = 0; y + factor <= count; y += factor) {
      for (let x = 0; x < out.width; x++) {
        const sum = [0, 0, 0, 0];
        for (let dy = 0; dy < factor; dy++) {
          for (let dx = 0; dx < factor; dx++) {
            const i = ((y + dy) * width + x * factor + dx) * 4;
            for (let k = 0; k < 4; k++) sum[k] += strip.data[i + k];
          }
        }
        const o = (((from + y) / factor) * out.width + x) * 4;
        for (let k = 0; k < 4; k++) out.data[o + k] = sum[k] / (factor * factor);
      }
    }
    if ((from / rows) % 8 === 7) await pause();
  }
  return out;
}

const GAMMA = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);

// RecolorTexture.psh: lerp(base, luminance(base) * color, mask.r)
export function recolor(image, mask, color) {
  const { data, width, height } = image;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const m = mask ? mask.data[(Math.floor((y * mask.height) / height) * mask.width + Math.floor((x * mask.width) / width)) * 4] / 255 : 1;
      if (!m) continue;
      const i = (y * width + x) * 4;
      const gray = (GAMMA[data[i]] * 0.2126 + GAMMA[data[i + 1]] * 0.7152 + GAMMA[data[i + 2]] * 0.0722) ** (1 / 2.2) * 255;
      for (let k = 0; k < 3; k++) data[i + k] = data[i + k] * (1 - m) + gray * color[k] * m;
    }
  }
  return image;
}

// Почти чёрные места текстур: в бою их вытягивают блики и подсветка героя, в замке этого нет,
// и броня с шерстью сливались в чёрное пятно. Светлое не меняется, порядок яркостей сохраняется.
const DARK_LIMIT = 120;
const DARK_FLOOR = 44;

export function liftDark(image) {
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const top = Math.max(data[i], data[i + 1], data[i + 2]);
    if (top >= DARK_LIMIT) continue;
    const add = DARK_FLOOR * (1 - top / DARK_LIMIT) ** 2;
    // половина прибавки — в тон пикселю, половина — серым: чёрный тоже светлеет, а цвет не блекнет
    for (let k = 0; k < 3; k++) data[i + k] += add * (top ? 0.5 + (0.5 * data[i + k]) / top : 1);
  }
  return image;
}

async function readFile(name) {
  const bytes = await ClientData.fs.read(name);
  if (!bytes) throw new Error(`нет файла ${name}`);
  return bytes;
}

async function readDds(node) {
  const file = textAt(node, 'textureFileName');
  return file ? decodeSmall(await readFile(file)) : null;
}

async function loadTexture(material) {
  const image = await readTexture(material);
  return image && liftDark(image);
}

async function readTexture(material) {
  const node = await ClientData.resolve(at(material, 'DiffuseMap/texture'));
  if (!node) return null;
  if (node.tag === 'Texture') return readDds(node);
  if (node.tag !== 'TextureRecolorable') return null;
  const image = await readDds(await ClientData.resolve(child(node, 'main')));
  const alpha = Number(textAt(node, 'baseRGB/A', '0'));
  if (!image || !(alpha > 0)) return image; // A = 0 — игра берёт исходную текстуру
  const maskNode = await ClientData.resolve(child(node, 'mask'));
  const mask = maskNode ? await readDds(maskNode) : null;
  return recolor(image, mask, ['R', 'G', 'B'].map((c) => Number(textAt(node, `baseRGB/${c}`, '1'))));
}

// Материал → { image, alphaTest, blend } | null, если его не рисуем (эффекты с аддитивным смешиванием)
async function loadMaterial(material) {
  if (!material) return null;
  const mode = textAt(material, 'renderState/blendMode', 'Off');
  if (mode !== 'Off' && mode !== 'LerpByAlpha') return null;
  const image = await loadTexture(material);
  if (!image) return null;
  const blend = mode === 'LerpByAlpha';
  const alphaTest = !blend && textAt(material, 'renderState/alphaTest') === 'On';
  if (!blend) {
    // порог прозрачности у материалов свой, а у шейдера замка общий (0.9): приводим альфу к 0/255
    const limit = alphaTest ? Number(textAt(material, 'renderState/alphaTestRef', '127')) : -1;
    const { data } = image;
    for (let i = 3; i < data.length; i += 4) data[i] = data[i] > limit ? 255 : 0;
  }
  return { image, alphaTest, blend };
}

// ---------------------------------------------------------------------------------------
// Сборка

const number = (node, path, fallback) => Number(textAt(node, path, String(fallback)));

function placementMatrix(node) {
  const v = (path, d) => ['x', 'y', 'z'].map((k) => number(node, `${path}/${k}`, d));
  const q = quat.fromValues(number(node, 'rot/x', 0), number(node, 'rot/y', 0), number(node, 'rot/z', 0), number(node, 'rot/w', 1));
  return mat4.fromRotationTranslationScale(mat4.create(), q, v('pos', 0), v('scale', 1));
}

// Точка крепления: повороты в градусах, порядок Z · Y · X (PlacementConverter.cpp, FromEulerAngles)
function locatorMatrix(node) {
  const v = (name, d) => ['X', 'Y', 'Z'].map((k) => number(node, `offset2/${name}${k}`, d));
  const [x, y, z] = v('rotation', 0).map((a) => (a * Math.PI) / 180);
  const q = quat.create();
  quat.rotateZ(q, q, z);
  quat.rotateY(q, q, y);
  quat.rotateX(q, q, x);
  return mat4.fromRotationTranslationScale(mat4.create(), q, v('translate', 0), v('scale', 1));
}

// Пружины и вращающиеся части из данных героя (heroPhysics.js); значения без поля — как в DBScene.cpp
const SPRING_DEFAULTS = {
  stiffness: 0.12,
  stiffnessTip: 0.25,
  damping: 0.8,
  gravity: 1,
  maxAngle: 20,
  carry: 0,
  waveIdle: 0,
  waveFrequency: 0,
  waveShift: 0,
};

export function readPhysics(component, order) {
  return {
    order,
    springChains: items(component, 'springChains').map((item) => ({
      bonePrefix: textAt(item, 'bonePrefix'),
      ...Object.fromEntries(Object.entries(SPRING_DEFAULTS).map(([name, value]) => [name, number(item, name, value)])),
      colliders: items(item, 'colliders').map((c) => ({ boneA: textAt(c, 'boneA'), boneB: textAt(c, 'boneB'), radius: number(c, 'radius', 0) })),
    })),
    rollingBones: items(component, 'rollingBones').map((item) => ({
      boneName: textAt(item, 'boneName'),
      axis: ['x', 'y', 'z'].map((k) => number(item, `axis/${k}`, 0)),
      spinSpeed: number(item, 'spinSpeed', 0),
    })),
  };
}

// Как в игре при появлении: часть с событиями включения и порядком EnableThenDisable сначала скрыта
// (AnimatedSceneComponent.cpp) — вторые формы, крылья ульты, снаряды в руке
async function visibleAtStart(item) {
  const events = await ClientData.resolve(child(item, 'events'));
  if (!events) return true;
  return !(items(events, 'enableEvents').length && textAt(events, 'order', 'EnableThenDisable') === 'EnableThenDisable');
}

// Модель сцены: скин по его id в данных игры, без id или без своей модели — основной облик
async function sceneObject(hero, skinId) {
  if (skinId) {
    for (const item of items(hero, 'heroSkins')) {
      const skin = await ClientData.resolve(item);
      if (textAt(skin, 'persistentId').toLowerCase() !== skinId.toLowerCase()) continue;
      const scene = await ClientData.resolve(child(skin, 'sceneObject'));
      if (scene) return scene;
    }
  }
  return ClientData.resolve(items(hero, 'heroSceneObjects')[0]);
}

export async function loadHeroModel(webId, skinId = '') {
  if (!(await ClientData.init())) return null;
  const key = ClientData.heroIndex.get(ClientData.ids.hero[Number(webId) - 1]);
  if (!key) return null;
  const hero = await ClientData.inherit(await ClientData.xdb(key));
  const scene = await sceneObject(hero, skinId);
  let root = null;
  let component = null;
  for (const item of items(scene, 'attached')) {
    const node = await ClientData.resolve(child(item, 'component'));
    if (node?.tag !== 'DBAnimatedSceneComponent') continue;
    root = item;
    component = node;
    break;
  }
  if (!component) throw new Error(`герой ${webId}: нет модели`);

  const animations = {};
  for (const item of items(component, 'animations')) {
    const name = textAt(item, 'name').toLowerCase();
    if (/^idle\d*$/.test(name)) animations[name] = parseAnimation(await readFile(textAt(item, 'animationFileName')));
  }
  const { skeleton, index, order } = buildSkeleton(parseSkeleton(await readFile(textAt(component, 'skeletonFileName'))), animations);
  const idles = Object.keys(skeleton.anims).sort();
  if (!idles.length) throw new Error(`герой ${webId}: нет idle`);
  await pause();

  const materials = new Map(); // href материала → Promise: у частей одного героя текстура общая
  const material = (field) => {
    const id = `${field?.attrs?.href}#${field?.attrs?.id || ''}`;
    if (!materials.has(id)) materials.set(id, ClientData.resolve(field).then(loadMaterial));
    return materials.get(id);
  };

  const parts = [];
  const addGeometry = async (node, rigid) => {
    const geometry = parseGeometry(await readFile(textAt(node, 'geometryFileName')));
    const fields = items(node, 'materialsReferences');
    for (const fragment of geometry.fragments) {
      // материалов меньше, чем кусков (Лагуна) — берём последний
      const surface = await material(fields[Math.min(fragment.material, fields.length - 1)]);
      if (!surface) continue;
      parts.push({
        vertices: fragmentVertices(geometry, fragment),
        palette: rigid ? null : fragment.palette?.map((bone) => index[bone]) || [0],
        rigid,
        ...surface,
      });
      await pause();
    }
  };

  for (const skin of items(component, 'skins')) {
    if (await visibleAtStart(skin)) await addGeometry(skin, null);
  }

  const locators = items(await ClientData.resolve(child(component, 'locatorList')), 'locators');
  for (const item of items(component, 'attached')) {
    // только предметы (меч, пушка): эффекты, следы и звуки статуе не нужны
    const field = child(item, 'component');
    if (!/\.STSC$/i.test(field?.attrs?.href || '') && !field?.children.some((n) => n.tag === 'DBStaticSceneComponent')) continue;
    if (!(await visibleAtStart(item))) continue;
    const locator = locators.find((l) => textAt(l, 'name') === textAt(item, 'locatorName'));
    const joint = locator ? skeleton.names.indexOf(textAt(locator, 'jointName')) : -1;
    const matrix = placementMatrix(child(item, 'placement'));
    if (locator) mat4.multiply(matrix, locatorMatrix(locator), matrix);
    await addGeometry(await ClientData.resolve(field), { joint, matrix });
  }
  if (!parts.length) throw new Error(`герой ${webId}: пустая модель`);

  const physics = readPhysics(component, order);
  const model = { webId: Number(webId), skeleton, physics, idles, parts, placement: placementMatrix(child(root, 'placement')) };
  model.box = idleBox(model); // все клипы — для карты теней
  // размер статуи — по основному клипу: в остальных герой может подпрыгнуть (Луна) или раскинуть крылья
  model.standBox = idleBox(model, [idles[0]]);
  return model;
}

// ---------------------------------------------------------------------------------------
// Поза

const _m = mat4.create();

// Матрицы костей части для uniform bones (3 строки на кость) из позы скелета (Skeleton.pose → pose)
export function partBones(part, skeleton, pose, out) {
  if (part.rigid) {
    const { joint, matrix } = part.rigid;
    if (joint >= 0) mat4.multiply(_m, skeleton._world[joint], matrix);
    else mat4.copy(_m, matrix);
    writeRows(out, 0, _m, 0);
    return out;
  }
  part.palette.forEach((bone, i) => writeRows(out, i * 12, pose, bone * 16));
  return out;
}

function writeRows(out, o, m, a) {
  for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) out[o + row * 4 + col] = m[a + row + col * 4];
}

// Границы модели за все idle (в осях модели): по ним подбираются размер статуи и участок карты теней.
// Хватает части вершин и кадров — позы idle меняются плавно.
// Что спрятано глубоко под землёй (вторая сабля Фанатика) и цепь Суккуба (она лежит по физике), не считается.
export function idleBox({ skeleton, parts, idles }, clips = idles, samples = 10, perPart = 700) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const pose = new Float32Array(skeleton.count * 16);
  const ropes = ropeBones(skeleton.names);
  const views = parts.map((part) => {
    const count = part.vertices.byteLength / VERTEX_BYTES;
    return {
      part,
      count,
      step: Math.max(1, Math.floor(count / perPart)),
      floats: new Float32Array(part.vertices),
      raw: new Uint8Array(part.vertices),
      bones: new Float32Array((part.palette?.length || 1) * 12),
      rope: (part.palette || []).map((bone) => ropes.has(bone)),
    };
  });
  for (const idle of clips) {
    for (let s = 0; s < samples; s++) {
      skeleton.pose(pose, idle, (skeleton.duration(idle) * s) / samples, false);
      for (const { part, count, step, floats, raw, bones, rope } of views) {
        partBones(part, skeleton, pose, bones);
        for (let i = 0; i < count; i += step) {
          const f = i * (VERTEX_BYTES / 4);
          const b = i * VERTEX_BYTES + 32;
          if ([0, 1, 2, 3].some((k) => raw[b + 4 + k] && rope[raw[b + k]])) continue;
          const point = [0, 1, 2].map((row) => {
            let value = 0;
            for (let k = 0; k < 4; k++) {
              const w = raw[b + 4 + k] / 255;
              if (!w) continue;
              const o = raw[b + k] * 12 + row * 4;
              value += w * (bones[o] * floats[f] + bones[o + 1] * floats[f + 1] + bones[o + 2] * floats[f + 2] + bones[o + 3]);
            }
            return value;
          });
          if (point[2] < -1) continue;
          for (let row = 0; row < 3; row++) {
            min[row] = Math.min(min[row], point[row]);
            max[row] = Math.max(max[row], point[row]);
          }
        }
      }
    }
  }
  return [min, max];
}
