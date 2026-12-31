// «Статуя героя» (вкладка «Для героев», 6×6, одна на замок): на постаменте стоит герой в скине, выбранном
// у него в билде, и играет свои idle-анимации. Герой — тот, на котором игрок держит статую: у каждого героя их три и
// достаются они лучшим по общему рейтингу (pw-api objects/heroStatue.js, mm.heroStatue, пересчёт раз в сутки).
//
// Построить её может любой: вне топа и после потери места в нём постамент стоит пустым.
//
// Моделей в content нет: меш, скелет, анимации и текстуры читаются из Game/Packs/*.pile
// (clientData/heroModel.js). Нет игры рядом — на постаменте пусто. Постамент и его текстура строятся здесь же.
//
// Для проверки: у кого бэкенд разрешил выбор (HeroStatue.TESTERS), над статуей висит пузырь, как у ферм,
// по нему — окно выбора любого героя.
// Стенд: ?previewCastle=1&previewStatue=<id героя>[&previewStatueSkin=<id скина в игре, напр. prince_S1_A>]
// (0 — статуя не досталась).
import { App } from './app.js';
import { Lang } from './lang.js';
import { DOM } from './dom.js';
import { MM } from './mm.js';
import { CastleFarm } from './castleFarm.js';
import { domAudioPresets } from './domAudioPresets.js';
import { Castle } from './castle.js';
import { CastleLighting } from './castleLighting.js';
import { SkinIdlePlayer, redrawShadowRect, skinShadowRects } from './castleSkin.js';
import { VERTEX_BYTES, loadHeroModel, partBones } from './clientData/heroModel.js';
import { HeroPhysics } from './clientData/heroPhysics.js';

const NAME = 'hero_statue';
const SIZE = 6; // клеток
const BLEND = 0.4; // переход между клипами, сек
const MAIN_IDLE_P = 3; // idle1 — основной, чаще остальных (по 1)
const SETTLE_SECONDS = 2.5; // герой появляется с уже улёгшейся цепью
const SHADOW_STEP = 1 / 30; // шаг перерисовки тени, сек (позы — каждый кадр)
const REFRESH_MS = 30 * 1000;

const GROUND = { doct: 26.8, ad: 27.6 }; // высота земли в координатах сцены
// Постамент: [радиус, высота] профиля снизу вверх, единицы замка (клетка — 7, участок 42×42)
const PROFILE = [
  [16.5, -1],
  [16.5, 1.6],
  [15.9, 2.2],
  [13.6, 2.2],
  [13.6, 5.6],
  [14.3, 6.1],
  [14.3, 7.1],
  [13.8, 7.6],
  [0, 7.6],
];
const BASE_PARTS = 3; // нижняя ступень — первые грани PROFILE: она стоит, крутится только круг с героем
const TOP = 7.6;
const SIDES = 32;
// Сияние постамента: полосы [r0, y0, v0, r1, y1, v1], v — поперёк свечения (0.5 — самое яркое).
// У верхнего края и у нижней ступени — кольцо и отсвет от него на горизонтальной плоскости.
const GLOW_BANDS = [
  [14.5, 4.6, 0, 14.5, 8.8, 1],
  [10.5, 7.7, 0, 14.5, 7.7, 0.45],
  [16.7, -0.4, 0, 16.7, 3.4, 1],
  [13.7, 2.3, 0.1, 16.2, 2.3, 0.45],
];
const GLOW_COLOR = { doct: [0.3, 0.68, 1], ad: [1, 0.66, 0.24] }; // в тон замку: голубой и золотой
const GLOW_PULSE = 5; // сек, медленное «дыхание»
// Герой: обычный масштаб, но не выше и не шире постамента с полями — у героев разный рост и размах
const HERO_SCALE = 7; // единиц замка на единицу игры
const HERO_MIN_HEIGHT = 22;
const HERO_MAX_HEIGHT = 33;
const HERO_MAX_RADIUS = 18; // размах от оси за все idle: не выходит за участок
// Лампа маяка Б.У.Р.: в бою она только нарисована на текстуре, у статуи горит (кость — в скелете героя)
const LAMP = { bone: 'BeaconLamp', offset: [0, 0, 0.02], color: [1, 0.16, 0.08], size: 4.2, radius: 24, intensity: 2.4, pulse: 2.4 };
const ROPE_REACH = 24; // докуда от оси может дотянуться цепь
const YAW = Math.PI;
const TURN_SECONDS = 45; // полный оборот постамента с героем
const TURN_SPEED = (Math.PI * 2) / TURN_SECONDS;
// Раскрутка курсором (ПКМ вне строительства): за сколько секунд скорость спадает в e раз и её предел, рад/с
const SPIN_SLOWDOWN = 1.6;
const SPIN_MAX = 14;
const SPIN_GRIP = 0.08; // сглаживание скорости руки, сек

export class CastleHeroStatue {
  static NAME = NAME;

  static hero = undefined; // id героя; 0 — статуя не досталась; undefined — ещё не знаем

  static skin = 1; // номер скина в лаунчере

  static skinId = ''; // он же в данных игры; '' — основной облик

  static test = 0; // герой, выбранный для проверки

  static choose = false; // можно выбирать любого героя

  static bubble = null;

  static dialog = null;

  static loadedAt = 0;

  static request = 0; // номер последнего запроса: ответы на прежние не нужны

  static model = null; // { look, data } — последняя прочитанная модель (переживает смену фракции)

  static turn = { angle: 0, speed: TURN_SPEED, at: 0 }; // поворот постамента

  static grab = null; // держат ПКМ: { x, moved — рад, ещё не отданные сцене, perPixel }

  static states = new WeakMap(); // здание сцены → состояние

  // -------------------------------------------------------------------------------------
  // Чья статуя

  static async load(data) {
    const request = ++CastleHeroStatue.request;
    CastleHeroStatue.loadedAt = Date.now();
    const result = await App.api.request('mm', 'heroStatue', data);
    if (request === CastleHeroStatue.request) CastleHeroStatue.apply(result);
  }

  // При входе в замок и открытии Строительства. Старый бэкенд или нет связи: что знали, то и показываем
  static refresh() {
    App.api?.constructor.requestObservers?.add(CastleHeroStatue.onRequest);
    if (!App.api || Date.now() - CastleHeroStatue.loadedAt < REFRESH_MS) return;
    CastleHeroStatue.load().catch((error) => console.warn('mm.heroStatue', error));
  }

  // Скин меняют в билде, на вкладке «Герой», в ярмарке и в лобби — ловим сам запрос
  static onRequest(phase, object, method, data) {
    if (phase !== 'done' || object !== 'build' || method !== 'skinChange' || Number(data?.hero) !== CastleHeroStatue.hero) return;
    CastleHeroStatue.load().catch((error) => console.warn('mm.heroStatue', error));
  }

  static apply(result) {
    CastleHeroStatue.hero = Number(result?.hero) || 0;
    CastleHeroStatue.skin = Number(result?.skin) || 1;
    CastleHeroStatue.skinId = String(result?.skinId || '');
    CastleHeroStatue.test = Number(result?.test) || 0;
    CastleHeroStatue.choose = Boolean(result?.choose);
    Castle.updateBuildingItemsState();
  }

  static look() {
    return CastleHeroStatue.hero ? `${CastleHeroStatue.hero}:${CastleHeroStatue.skinId}` : '';
  }

  // -------------------------------------------------------------------------------------
  // Выбор героя для проверки: пузырь над статуей и окно

  // каждый кадр (Castle.UpdateBuildingBubbles)
  static updateBubble() {
    if (!Castle.buildingBubbles) return;
    const placed = CastleHeroStatue.choose && !Castle.buildMode && Castle.placedBuildings.find((b) => Castle.buildings[b.id] === NAME);
    const s = placed && CastleHeroStatue.states.get(Castle.sceneBuildings?.[NAME]);
    if (!s) {
      if (CastleHeroStatue.bubble) CastleHeroStatue.bubble.style.display = 'none';
      return;
    }
    if (!CastleHeroStatue.bubble) {
      CastleHeroStatue.bubble = DOM(
        { style: 'farm-anchor' },
        DOM(
          { style: ['farm-bubble', 'hero-statue-bubble'], domaudio: domAudioPresets.bigButton, event: ['click', () => CastleHeroStatue.openChoice()] },
          DOM({ tag: 'img', alt: '' }),
        ),
      );
    }
    const { bubble } = CastleHeroStatue;
    if (bubble.parentElement !== Castle.buildingBubbles) Castle.buildingBubbles.append(bubble);
    bubble.style.display = 'block';
    const image = bubble.querySelector('img');
    const icon = CastleHeroStatue.icon();
    if (image.getAttribute('src') !== icon) image.src = icon;
    CastleFarm.placeAt(bubble, Castle.buildingTopScreenPoint(placed, { min: [0, 0, 0], max: [0, s.top, 0] }));
  }

  static async openChoice() {
    if (!CastleHeroStatue.dialog) {
      const close = () => CastleHeroStatue.dialog.close();
      const dialog = DOM(
        { tag: 'dialog', style: ['farm-dialog', 'hero-statue-dialog'] },
        DOM(
          { style: 'farm-dialog-header' },
          DOM({ style: 'farm-dialog-identity' }, DOM({ tag: 'h2', style: 'farm-dialog-title' }, Lang.text('heroStatueChoose'))),
          DOM({ tag: 'button', style: 'farm-dialog-close', domaudio: domAudioPresets.closeButton, data: { farmTip: Lang.text('farmClose') }, event: ['click', close] }),
        ),
        DOM({ style: 'hero-statue-heroes' }),
      );
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) close(); // клик по фону
      });
      CastleFarm.bindTips(dialog);
      CastleHeroStatue.dialog = dialog;
    }
    const { dialog } = CastleHeroStatue;
    if (!dialog.isConnected) document.body.append(dialog);
    if (!dialog.open) dialog.showModal();
    CastleHeroStatue.renderChoice();
    if (Array.isArray(MM.hero) || !App.api) return;
    try {
      const heroes = await App.api.request('build', 'heroAll');
      if (!Array.isArray(MM.hero)) MM.hero = heroes;
      CastleHeroStatue.renderChoice();
    } catch (error) {
      App.error(error);
    }
  }

  // Портреты — в скинах, выбранных в билде: в таком и встанет статуя
  static renderChoice() {
    const heroes = (Array.isArray(MM.hero) ? MM.hero : [])
      .map((item) => ({ id: Number(item.id), skin: Number(item.skin) || 1, name: Lang.text(`hero_${item.id}_name`) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const button = (id, name, ...content) =>
      DOM(
        {
          tag: 'button',
          style: ['hero-statue-hero', ...(id ? [] : ['hero-statue-rating']), ...(id === CastleHeroStatue.test ? ['hero-statue-hero--active'] : [])],
          domaudio: domAudioPresets.defaultButton,
          event: ['click', () => CastleHeroStatue.chooseHero(id)],
          ...(id ? { data: { farmTip: name } } : {}),
        },
        ...content,
      );
    CastleHeroStatue.dialog.querySelector('.hero-statue-heroes').replaceChildren(
      button(0, '', Lang.text('heroStatueByRating')),
      ...heroes.map(({ id, skin, name }) => button(id, name, DOM({ tag: 'img', src: `content/hero/${id}/${skin}.webp`, alt: name }))),
    );
  }

  static async chooseHero(id) {
    try {
      if (App.api) await CastleHeroStatue.load({ test: id });
      else CastleHeroStatue.apply({ hero: id, test: id, choose: true }); // стенд
      CastleHeroStatue.dialog.close();
    } catch (error) {
      App.error(error);
    }
  }

  static heroName() {
    return Lang.heroName(CastleHeroStatue.hero, CastleHeroStatue.skin);
  }

  // -------------------------------------------------------------------------------------
  // Панель Строительства

  static decoratePanelItem(element, name) {
    if (name !== NAME) return;
    element.querySelector('.farm-panel-price')?.remove();
    CastleHeroStatue.showIcon(element);
    if (element.classList.contains('castle-building-item-taken')) return;
    element.dataset.tooltip = !CastleHeroStatue.hero
      ? Lang.text('heroStatueEmpty')
      : CastleHeroStatue.test
        ? ''
        : Lang.text('heroStatueTooltip').replace('{hero}', CastleHeroStatue.heroName());
    if (CastleHeroStatue.hero) element.append(DOM({ style: ['farm-panel-price', 'farm-panel-owned'] }, CastleHeroStatue.heroName()));
  }

  // Своей картинки у карточки нет: портрет героя статуи, без неё — силуэт пустого героя
  static icon() {
    return CastleHeroStatue.hero ? `content/hero/${CastleHeroStatue.hero}/${CastleHeroStatue.skin}.webp` : 'content/hero/empty.webp';
  }

  static showIcon(element) {
    element.dataset.url = CastleHeroStatue.icon();
    const background = element.style.backgroundImage; // пусто, пока картинку грузит PreloadImages
    if (background) element.style.backgroundImage = background.replace(/url\([^)]*\)/, `url("${element.dataset.url}")`);
  }

  // -------------------------------------------------------------------------------------
  // Раскрутка: зажать ПКМ на статуе и повести в сторону; отпущенная замедляется до обычного вращения

  static onMouseDown(event) {
    if (event.button !== 2 || Castle.buildMode || Castle.phantomBuilding.id > 0) return;
    const placed = Castle.placedBuildings.find((b) => Castle.buildings[b.id] === NAME);
    const s = placed && CastleHeroStatue.states.get(Castle.sceneBuildings?.[NAME]);
    const area = s && CastleHeroStatue.screenArea(placed, s.top);
    if (!area || event.offsetX < area.left || event.offsetX > area.right || event.offsetY < area.top || event.offsetY > area.bottom) return;
    event.preventDefault();
    // край постамента идёт вровень с курсором
    CastleHeroStatue.grab = { x: event.clientX, moved: 0, perPixel: 2 / Math.max(area.right - area.left, 1) };
    window.addEventListener('mousemove', CastleHeroStatue.onMouseMove);
    window.addEventListener('mouseup', CastleHeroStatue.onMouseUp);
    window.addEventListener('blur', CastleHeroStatue.release);
  }

  static onMouseMove(event) {
    const { grab } = CastleHeroStatue;
    if (!grab) return;
    if (!(event.buttons & 2) || Castle.buildMode) {
      CastleHeroStatue.release(); // отпустили за пределами окна или открыли Строительство
      return;
    }
    grab.moved -= (event.clientX - grab.x) * grab.perPixel; // ближний край едет за курсором
    grab.x = event.clientX;
  }

  static onMouseUp(event) {
    if (event.button === 2) CastleHeroStatue.release();
  }

  static release() {
    // последнее движение, которое ещё не попало в кадр, не теряется
    CastleHeroStatue.turn.angle += CastleHeroStatue.grab?.moved || 0;
    CastleHeroStatue.grab = null;
    window.removeEventListener('mousemove', CastleHeroStatue.onMouseMove);
    window.removeEventListener('mouseup', CastleHeroStatue.onMouseUp);
    window.removeEventListener('blur', CastleHeroStatue.release);
  }

  // Прямоугольник статуи на экране: постамент по нижней ступени и герой до макушки
  static screenArea(placed, top) {
    const ground = GROUND[Castle.currentSceneName];
    const r = PROFILE[0][0];
    const point = (x, y, z) => Castle.buildingTopScreenPoint(placed, { min: [x, 0, z], max: [x, y, z] });
    const points = [point(r, ground, 0), point(-r, ground, 0), point(0, ground, r), point(0, ground, -r), point(0, top, 0)];
    const [x, y] = [0, 1].map((k) => points.map((p) => p[k]));
    return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) };
  }

  // Поворот на момент time → на сколько повернулись с прошлого кадра
  static updateTurn(time) {
    const { turn, grab } = CastleHeroStatue;
    const dt = Math.min(Math.max(time - turn.at, 0), 0.1);
    turn.at = time;
    if (!dt) return 0;
    const before = turn.angle;
    if (grab) {
      const speed = Math.max(-SPIN_MAX, Math.min(SPIN_MAX, grab.moved / dt));
      turn.speed += (speed - turn.speed) * (1 - Math.exp(-dt / SPIN_GRIP));
      turn.angle += grab.moved;
      grab.moved = 0;
    } else {
      turn.speed = TURN_SPEED + (turn.speed - TURN_SPEED) * Math.exp(-dt / SPIN_SLOWDOWN);
      turn.angle += turn.speed * dt;
    }
    const step = turn.angle - before;
    turn.angle %= Math.PI * 2;
    return step;
  }

  // -------------------------------------------------------------------------------------
  // Сцена

  // Здание без объектов: Castle.buildScene кладёт его в сцену рядом со зданиями из scenes.json
  static building() {
    return { size: [SIZE, SIZE], objects: [], transparentObjects: [] };
  }

  // каждый кадр; здание стоит в замке или едет за курсором
  static update(buildingsToDraw) {
    if (!buildingsToDraw.some((b) => b.name === NAME)) return;
    const building = Castle.sceneBuildings?.[NAME];
    if (!building) return;
    let s = CastleHeroStatue.states.get(building);
    if (!s) {
      s = { look: '', pending: '', pedestal: createPedestal(), glow: createGlow(), lamp: null, solid: [], blended: [], textures: [], player: null, last: -1, shadowDirty: false, shown: '', top: pedestalTop() };
      CastleHeroStatue.states.set(building, s);
    }
    const look = CastleHeroStatue.look();
    if (s.look !== look && s.pending !== look) CastleHeroStatue.changeLook(building, s, look);

    const shown = s.player ? s.look : 'empty';
    if (s.shown !== shown) {
      s.shown = shown;
      building.objects = [...s.pedestal, ...s.solid];
      building.transparentObjects = [...s.glow, ...s.blended, ...(s.lamp ? [s.lamp] : [])];
      Castle.isStaticSMCached = false;
    }
    if (CastleLighting.templates) CastleLighting.templates[NAME] = glowLights();
    const breath = 0.85 + 0.15 * Math.sin((Castle.currentTime / GLOW_PULSE) * Math.PI * 2);
    const pulse = breath * (0.85 + 0.75 * CastleLighting.nightLevel); // ночью сцена темнее — сияние ярче
    for (const obj of s.glow) obj.tintColor = [pulse, pulse, pulse, 1];
    if (!s.player) return;
    const time = Castle.currentTime;
    const turned = CastleHeroStatue.updateTurn(time);
    s.player.update(time);
    if (s.physics) {
      if (time !== s.physicsAt) s.physics.update(s.player.pose, time - s.physicsAt, turned);
      s.physicsAt = time;
    }
    const { angle } = CastleHeroStatue.turn;
    for (const obj of [s.pedestal[1], ...s.glow, ...s.solid, ...s.blended]) spin(obj, angle);
    for (const obj of [...s.solid, ...s.blended]) partBones(obj.part, s.player.skel, s.player.pose, obj.bones);
    if (s.lamp) CastleHeroStatue.updateLamp(s, buildingsToDraw.find((b) => b.name === NAME), time);
    if (s.last < 0 || time < s.last || time - s.last >= SHADOW_STEP) {
      s.last = time;
      s.shadowDirty = true;
    }
  }

  // Лампа едет за костью, пятно света развёрнуто к камере; ночью она освещает героя (CastleLighting)
  static updateLamp(s, building, time) {
    const { lamp } = s;
    const light = 0.7 + 0.3 * Math.sin((time / LAMP.pulse) * Math.PI * 2);
    const at = lampPosition(s.player.skel._world[lamp.bone], s.solid[0].transform);
    lamp.transform = facing(at, building, Castle.viewMatrix2, Castle.camWorld);
    lamp.tintColor = [light, light, light, 1];
    CastleLighting.templates?.[NAME]?.push({ pos: at, color: LAMP.color, radius: LAMP.radius, intensity: LAMP.intensity * light, flicker: 0 });
  }

  // прежний облик стоит, пока читается новый
  static changeLook(building, s, look) {
    s.pending = look;
    if (!look) {
      clearHero(s);
      s.look = '';
      return;
    }
    CastleHeroStatue.loadModel(look)
      .catch((error) => {
        console.error('castle hero statue', error);
        return null; // на постаменте пусто; не перечитывать каждый кадр
      })
      .then((model) => {
        // пока читали, сменилась фракция, герой или скин либо восстановили контекст
        if (s.pending !== look || Castle.sceneBuildings?.[NAME] !== building) return;
        clearHero(s);
        if (model) attachHero(s, model);
        s.look = look;
      });
  }

  static loadModel(look) {
    if (CastleHeroStatue.model?.look !== look) {
      const [hero, skinId] = look.split(':');
      const entry = { look, data: loadHeroModel(hero, skinId) };
      CastleHeroStatue.model = entry;
      entry.data.catch(() => {
        if (CastleHeroStatue.model === entry) CastleHeroStatue.model = null;
      });
    }
    return CastleHeroStatue.model.data;
  }

  // Карта теней замка статична: под статуей перерисовываем только её участок — как у питомцев
  static updateShadow(buildingsToDraw) {
    const building = Castle.sceneBuildings?.[NAME];
    const s = building && CastleHeroStatue.states.get(building);
    if (!s?.player || !s.shadowDirty || !s.solid.length || !Castle.depthFramebuffer) return;
    s.shadowDirty = false;
    const visible = buildingsToDraw.filter((b) => !b.outlined);
    const rects = skinShadowRects(Castle, visible, NAME, s.solid[0], s.box);
    for (const rect of rects) redrawShadowRect(Castle, rect, visible);
  }
}

// ---------------------------------------------------------------------------------------
// Объекты сцены

// Номер уже собранной программы шейдера: он стоит у любого здания сцены с тем же шейдером
function shaderId(name) {
  for (const building of Object.values(Castle.sceneBuildings)) {
    for (const obj of [...building.objects, ...building.transparentObjects]) if (obj.shader === name) return obj.shaderId;
  }
  throw new Error(`castle hero statue: в сцене нет шейдера ${name}`);
}

export function createTexture({ width, height, data }) {
  const gl = Castle.gl;
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  const pot = !(width & (width - 1)) && !(height & (height - 1));
  const wrap = pot ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, pot ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (pot) gl.generateMipmap(gl.TEXTURE_2D);
  // в общий список сцены: оттуда берёт текстуры отрисовка и там же их освобождает Castle.freeScene
  return Castle.sceneTextures.push(texture) - 1;
}

export function createObject(meshName, shader, textureId, transform, vertices, stride, box, extra = {}) {
  const gl = Castle.gl;
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  return {
    meshName,
    shader,
    shaderId: shaderId(shader),
    textureId,
    texture2Id: -1,
    texture3Id: -1,
    texture4Id: -1,
    transform,
    meshData: { vertices: buffer, vertStride: stride, indexCount: vertices.byteLength / stride, bboxMin: box[0], bboxMax: box[1], avgColor: null },
    ...extra,
  };
}

// Днём теневая сторона героя не темнее этой доли цвета текстуры (у зданий 0.6, на солнце 1.6)
const MIN_LIGHT = 0.95;

const pedestalTop = () => GROUND[Castle.currentSceneName] + TOP;

function clearHero(s) {
  const gl = Castle.gl;
  for (const obj of [...s.solid, ...s.blended, ...(s.lamp ? [s.lamp] : [])]) gl.deleteBuffer(obj.meshData.vertices);
  for (const id of s.textures) {
    gl.deleteTexture(Castle.sceneTextures[id]);
    Castle.sceneTextures[id] = null;
  }
  Object.assign(s, { lamp: null, solid: [], blended: [], textures: [], player: null, physics: null, last: -1, shadowDirty: false, top: pedestalTop() });
}

// Поворот объекта вокруг оси постамента; матрица построчная, исходная хранится в rest
export function spin(obj, angle) {
  const rest = (obj.rest ||= [...obj.transform]);
  const c = Math.cos(angle);
  const n = Math.sin(angle);
  for (let k = 0; k < 4; k++) {
    obj.transform[k] = c * rest[k] + n * rest[8 + k];
    obj.transform[8 + k] = c * rest[8 + k] - n * rest[k];
  }
}

// Насколько опустить летающего (единицы модели): низ — не выше 15% роста над постаментом
export function statueDrop(box) {
  return Math.max(0, box[0][2] - (box[1][2] - box[0][2]) * 0.15);
}

// Размер героя на постаменте по границам модели в основном idle
export function statueScale(box) {
  const height = Math.max(0.1, box[1][2] - statueDrop(box));
  const radius = Math.max(0.1, ...[0, 1].flatMap((k) => [-box[0][k], box[1][k]]));
  const natural = Math.min(HERO_MAX_HEIGHT, Math.max(HERO_MIN_HEIGHT, height * HERO_SCALE)) / height;
  return Math.min(natural, HERO_MAX_RADIUS / radius);
}

function attachHero(s, model) {
  const { box, standBox, placement } = model;
  // размещение из данных игры (масштаб героя, подъём над землёй) — до подбора размера
  const own = placement[0];
  const scaled = standBox.map((v) => v.map((x) => x * own));
  const k = statueScale(scaled) * own;
  const c = Math.cos(YAW) * k;
  const n = Math.sin(YAW) * k;
  const y = pedestalTop() + placement[14] * (k / own) - statueDrop(standBox) * k;
  s.top = y + standBox[1][2] * k; // над головой — пузырь выбора героя
  // оси игры (Z вверх) → оси замка (Y вверх), построчно: как у капель «Мастерской свитков» + поворот
  const transform = [-c, n, 0, 0, 0, 0, k, y, n, c, 0, 0, 0, 0, 0, 1];
  const textures = new Map();
  for (const part of model.parts) {
    if (!textures.has(part.image)) {
      const id = createTexture(part.image);
      textures.set(part.image, id);
      s.textures.push(id);
    }
    const shader = part.alphaTest ? 'shader_pos_norm_uv_skin_ak' : 'shader_pos_norm_uv_skin';
    const obj = createObject('hero_statue/hero', shader, textures.get(part.image), transform, part.vertices, VERTEX_BYTES, box, {
      part,
      minLight: MIN_LIGHT,
      bones: new Float32Array((part.palette?.length || 1) * 12),
      ...(part.blend ? { blend: ['SRC_ALPHA', 'ONE_MINUS_SRC_ALPHA'] } : {}),
    });
    (part.blend ? s.blended : s.solid).push(obj);
  }
  // тень стирается и рисуется заново в одном участке: он вмещает героя при любом повороте
  let reach = Math.hypot(...[0, 1].map((axis) => Math.max(-box[0][axis], box[1][axis])));
  let low = box[0][2];
  const ground = pedestalSteps(k, own, y);
  s.physics = HeroPhysics.create(model.skeleton, model.physics, own, ground);
  if (s.physics?.whip) {
    // цепь может свеситься с постамента до земли
    reach = Math.max(reach, ROPE_REACH / k);
    low = Math.min(low, ground[ground.length - 1].z / own);
  }
  s.box = [
    [-reach, -reach, low],
    [reach, reach, box[1][2]],
  ];
  s.lamp = createLamp(s, model.skeleton.names.indexOf(LAMP.bone));
  const nodes = model.idles.map((anim, i) => ({ anim, p: i === 0 ? MAIN_IDLE_P : 1 }));
  s.player = new SkinIdlePlayer(model.skeleton, nodes, BLEND);
  s.physicsAt = Castle.currentTime;
  if (s.physics) {
    s.player.update(s.physicsAt);
    for (let t = 0; t < SETTLE_SECONDS; t += 1 / 60) {
      s.player.apply(s.physicsAt);
      s.physics.update(s.player.pose, 1 / 60);
    }
  }
}

// Постамент как опора для физики: ступени в осях модели и её игровом размере. k — единиц замка на единицу
// модели, own — игровой размер, y — высота начала координат модели в сцене. turns — ступень крутится с героем
export function pedestalSteps(k, own, y) {
  const toGame = own / k;
  const ground = GROUND[Castle.currentSceneName];
  return [
    [14.3, TOP, true],
    [16.5, 2.2],
    [Infinity, 0],
  ].map(([radius, height, turns = false]) => ({ radius: radius * toGame, z: (ground + height - y) * toGame, turns }));
}

// Круглый постамент: тело вращения по PROFILE, грани — с жёсткими рёбрами по высоте
export function pedestalMesh(from = 0, to = PROFILE.length - 1) {
  const out = [];
  let v = 0;
  for (let i = 0; i + 1 < PROFILE.length; i++) {
    const [r0, y0] = PROFILE[i];
    const [r1, y1] = PROFILE[i + 1];
    const length = Math.hypot(r1 - r0, y1 - y0);
    const ny = (r0 - r1) / length;
    const nr = (y1 - y0) / length;
    const cap = r1 === 0;
    if (i < from || i >= to) {
      v += length / 28;
      continue;
    }
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * Math.PI * 2;
      const b = ((j + 1) / SIDES) * Math.PI * 2;
      const point = (r, y, t, u, w) => [Math.cos(t) * r, y, Math.sin(t) * r, Math.cos(t) * nr, ny, Math.sin(t) * nr, ...(cap ? [(Math.cos(t) * r) / 28, (Math.sin(t) * r) / 28] : [u, w])];
      const p00 = point(r0, y0, a, (j / SIDES) * 4, v);
      const p10 = point(r0, y0, b, ((j + 1) / SIDES) * 4, v);
      const p01 = point(r1, y1, a, (j / SIDES) * 4, v + length / 28);
      const p11 = point(r1, y1, b, ((j + 1) / SIDES) * 4, v + length / 28);
      // обход — как у мешей замка (cullFace FRONT); у верхней плиты p01 и p11 — одна точка
      out.push(...p00, ...p11, ...p10);
      if (!cap) out.push(...p00, ...p01, ...p11);
    }
    v += length / 28;
  }
  return new Float32Array(out);
}

// Камень постамента: пятна и зерно, бесшовно; у фракций свой оттенок
function stoneTexture([r, g, b]) {
  const size = 128;
  const data = new Uint8ClampedArray(size * size * 4);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const grids = [4, 8, 16, 32].map((n) => ({ n, v: Array.from({ length: n * n }, random) }));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let value = 0;
      grids.forEach(({ n, v }, i) => {
        const fx = (x / size) * n;
        const fy = (y / size) * n;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const at = (cx, cy) => v[(cy % n) * n + (cx % n)];
        const tx = fx - x0;
        const ty = fy - y0;
        const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
        const low = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
        value += (top * (1 - ty) + low * ty - 0.5) / (i + 1.5);
      });
      const k = 1 + value * 0.38 + (random() - 0.5) * 0.07;
      data.set([r * k, g * k, b * k, 255], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}

function createPedestal() {
  const box = [
    [-16.5, -1, -16.5],
    [16.5, TOP, 16.5],
  ];
  const texture = createTexture(stoneTexture(Castle.currentSceneName === 'ad' ? [158, 132, 100] : [128, 132, 138]));
  const transform = [1, 0, 0, 0, 0, 1, 0, GROUND[Castle.currentSceneName], 0, 0, 1, 0, 0, 0, 0, 1];
  const part = (name, ...range) => createObject(`hero_statue/${name}`, 'shader_pos_norm_uv', texture, [...transform], pedestalMesh(...range), 32, box);
  return [part('base', 0, BASE_PARTS), part('pedestal', BASE_PARTS)];
}

// Полосы сияния вокруг постамента
export function glowMesh() {
  const out = [];
  for (const [r0, y0, v0, r1, y1, v1] of GLOW_BANDS) {
    for (let j = 0; j < SIDES; j++) {
      const point = (r, y, v, k) => {
        const t = (k / SIDES) * Math.PI * 2;
        return [Math.cos(t) * r, y, Math.sin(t) * r, 0, 1, 0, (k / SIDES) * 2, v];
      };
      const [p00, p10, p01, p11] = [point(r0, y0, v0, j), point(r0, y0, v0, j + 1), point(r1, y1, v1, j), point(r1, y1, v1, j + 1)];
      out.push(...p00, ...p11, ...p10, ...p00, ...p01, ...p11);
    }
  }
  return new Float32Array(out);
}

// Поперёк — яркая жилка и мягкий ореол, к краям ноль; вдоль — лёгкие переливы
export function glowTexture(color) {
  const size = 64;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    const d = Math.abs((y + 0.5) / size - 0.5) * 2;
    const halo = (1 - d) ** 2 * 0.45;
    const core = Math.exp(-((d / 0.16) ** 2)) * 0.6;
    for (let x = 0; x < size; x++) {
      const wave = 0.88 + 0.12 * Math.sin((x / size) * Math.PI * 4);
      const edge = y === 0 || y === size - 1 ? 0 : 1; // текстура повторяется: край не должен светиться
      data.set([...color.map((c) => 255 * edge * wave * (halo * c + core * (c * 0.75 + 0.25))), 255], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}

function createGlow() {
  const box = [
    [-16.7, -0.4, -16.7],
    [16.7, 8.8, 16.7],
  ];
  const texture = createTexture(glowTexture(GLOW_COLOR[Castle.currentSceneName]));
  const transform = [1, 0, 0, 0, 0, 1, 0, GROUND[Castle.currentSceneName], 0, 0, 1, 0, 0, 0, 0, 1];
  // свет солнца и тени на сияние не влияют: нижняя граница равна самому яркому свету
  return [createObject('hero_statue/glow', 'shader_pos_norm_uv', texture, transform, glowMesh(), 32, box, { blend: ['ONE', 'ONE'], minLight: 1.6 })];
}

// Пятно света лампы: белёсая середина и ореол, к краям ноль
export function lampTexture(color) {
  const size = 64;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.min(1, Math.hypot(x - 31.5, y - 31.5) / 31);
      const halo = (1 - d) ** 2.4 * 0.6;
      const core = Math.exp(-((d / 0.13) ** 2)) * 0.75;
      data.set([...color.map((c) => 255 * (halo * c + core * (c * 0.55 + 0.45))), 255], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}

function createLamp(s, bone) {
  if (bone < 0) return null;
  const r = LAMP.size;
  const point = (x, y) => [x * r, y * r, 0, 0, 1, 0, (x + 1) / 2, (y + 1) / 2];
  const [a, b, c, d] = [point(-1, -1), point(1, -1), point(1, 1), point(-1, 1)];
  const mesh = new Float32Array([a, b, c, a, c, d, a, c, b, a, d, c].flat()); // обе стороны: видна одна
  const texture = createTexture(lampTexture(LAMP.color));
  s.textures.push(texture);
  const box = [
    [-r, -r, -r],
    [r, r, r],
  ];
  return createObject('hero_statue/lamp', 'shader_pos_norm_uv', texture, null, mesh, 32, box, { blend: ['ONE', 'ONE'], minLight: 1.6, bone });
}

// Место лампы в осях здания: bone — матрица кости (по столбцам), model — матрица модели (построчно)
export function lampPosition(bone, model) {
  const [x, y, z] = LAMP.offset;
  const p = [0, 1, 2].map((k) => bone[k] * x + bone[4 + k] * y + bone[8 + k] * z + bone[12 + k]);
  return [0, 4, 8].map((row) => model[row] * p[0] + model[row + 1] * p[1] + model[row + 2] * p[2] + model[row + 3]);
}

// Матрица (построчно, в осях здания) плоскости лицом к камере, чуть ближе к ней, чем сама лампа
export function facing(at, { rotation, translation }, view, camera) {
  const c = Math.cos(rotation);
  const n = Math.sin(rotation);
  const inside = ([x, y, z]) => [c * x - n * z, y, n * x + c * z]; // поворот здания — назад
  const right = inside([view[0], view[4], view[8]]);
  const up = inside([view[1], view[5], view[9]]);
  const forward = inside([view[2], view[6], view[10]]);
  const eye = inside([0, 1, 2].map((k) => (camera?.[k] ?? 0) - translation[k]));
  const to = eye.map((v, k) => v - at[k]);
  const length = Math.hypot(...to) || 1;
  return [...[0, 1, 2].flatMap((k) => [right[k], up[k], forward[k], at[k] + (to[k] / length) * 1.2]), 0, 0, 0, 1];
}

// Ночью сияние освещает героя и землю вокруг (огни зданий, CastleLighting)
function glowLights() {
  const y = GROUND[Castle.currentSceneName] + 11;
  const color = GLOW_COLOR[Castle.currentSceneName];
  return [0, 1, 2, 3].map((i) => {
    const t = (i + 0.5) * (Math.PI / 2);
    return { pos: [Math.cos(t) * 17, y, Math.sin(t) * 17], color, radius: 36, intensity: 2.6, flicker: 0 };
  });
}
