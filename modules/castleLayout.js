// Расстановка замка на аккаунте (pw-api objects/castleLayout.js): какие здания стоят, где и как повёрнуты.
//
// Главная копия — сервер, файлы castle-*.cfg остаются запасной: замок сразу рисуется по ним, а когда сервер
// ответил (sync при входе в замок), переставляется. Правка игрока уходит на сервер целиком, через SAVE_DELAY
// после последней. Пока сервер её не принял, она лежит в localStorage по аккаунту: переживает перезапуск
// и не затирается ответом сервера.
//
// Сервер ничего не знает о замке → переносим расстановку с диска. Стандартную не переносим: иначе вход
// с чужого компьютера занял бы место раньше, чем игрок зайдёт со своего.
import { App } from './app.js';
import { Castle } from './castle.js';
import { CastleFarm } from './castleFarm.js';

export class CastleLayout {
  static SAVE_DELAY = 1500;

  static RETRY_DELAY = 60000;

  static STORAGE_KEY = 'pwCastleLayoutPending';

  static last = null; // расстановка в замке, какой мы её видели последний раз (строка encode)

  static unknown = {}; // здания с сервера, которых нет в этом лаунчере: хранить и отдавать обратно

  static unknownInFile = []; // то же для castle-farm.cfg: номера зданий, которых здесь ещё нет

  static timer = null;

  static syncing = null;

  static saving = null;

  static userId() {
    return Number(App.storage?.data?.id) || 0;
  }

  static enabled() {
    return Boolean(CastleLayout.userId() && Castle.isBuildingsLoaded && !CastleFarm.preview);
  }

  // [{id, posX, posY, rot}] → {имя: [x,y,поворот, ...]}; порядок постановки не важен
  static encode(placed) {
    const layout = {};
    const sorted = [...placed].sort((a, b) => a.id - b.id || a.posX - b.posX || a.posY - b.posY);
    for (const b of sorted) {
      const name = Castle.buildings[b.id];
      if (name) (layout[name] ??= []).push(b.posX, b.posY, (((Number(b.rot) || 0) % 4) + 4) % 4);
    }
    return layout;
  }

  static current() {
    return JSON.stringify(CastleLayout.encode(Castle.placedBuildings));
  }

  // Незнакомые здания остаются на своих клетках, если их не застроили
  static withUnknown(layout) {
    const taken = new Set();
    for (const list of Object.values(layout)) for (let i = 0; i < list.length; i += 3) taken.add(`${list[i]}/${list[i + 1]}`);
    const result = { ...layout };
    for (const [name, list] of Object.entries(CastleLayout.unknown)) {
      const free = [];
      for (let i = 0; i < list.length; i += 3) if (!taken.has(`${list[i]}/${list[i + 1]}`)) free.push(...list.slice(i, i + 3));
      if (free.length && !result[name]) result[name] = free;
    }
    return result;
  }

  // ---------------------------------------------------------------- общий файл castle-farm.cfg

  // Файл общий для теста и основы: здание, которого в этом лаунчере нет, пропускаем (рисовать его нечем),
  // но помним и при записи возвращаем в файл
  static fromFile(placed) {
    const isKnown = (b) => Boolean(b && Number(b.id) > 0 && Castle.sceneBuildings[Castle.buildings[b.id]]);
    const known = placed.filter(isKnown);
    CastleLayout.unknownInFile = placed.filter((b) => b && !isKnown(b));
    return known;
  }

  static forFile(placed) {
    const taken = new Set(Castle.placedBuildings.map((b) => `${b.posX}/${b.posY}`));
    return [...placed, ...CastleLayout.unknownInFile.filter((b) => !taken.has(`${b.posX}/${b.posY}`))];
  }

  // ---------------------------------------------------------------- неотправленное

  static readPending(userId) {
    try {
      return JSON.parse(localStorage.getItem(CastleLayout.STORAGE_KEY) || '{}')[userId] || null;
    } catch {
      return null;
    }
  }

  static writePending(userId, layout) {
    try {
      const all = JSON.parse(localStorage.getItem(CastleLayout.STORAGE_KEY) || '{}');
      if (layout) all[userId] = layout;
      else delete all[userId];
      localStorage.setItem(CastleLayout.STORAGE_KEY, JSON.stringify(all));
    } catch {}
  }

  // ---------------------------------------------------------------- правки

  // Из Castle.WriteBuildings. byPlayer = false — замок поправил сам лаунчер (убрал некупленное, закрывается).
  static changed(byPlayer = true) {
    if (!CastleLayout.enabled()) return;
    const text = CastleLayout.current();
    if (text === CastleLayout.last) return;
    CastleLayout.last = text;
    if (!byPlayer) return;
    CastleLayout.writePending(CastleLayout.userId(), CastleLayout.withUnknown(JSON.parse(text)));
    CastleLayout.schedule(CastleLayout.SAVE_DELAY);
  }

  static schedule(delay) {
    clearTimeout(CastleLayout.timer);
    CastleLayout.timer = setTimeout(() => CastleLayout.save(), delay);
  }

  static save() {
    CastleLayout.saving ??= CastleLayout.sendPending().finally(() => {
      CastleLayout.saving = null;
    });
    return CastleLayout.saving;
  }

  static async sendPending() {
    clearTimeout(CastleLayout.timer);
    const userId = CastleLayout.userId();
    const layout = CastleLayout.readPending(userId);
    if (!layout) return true;
    try {
      await App.api.request('farm', 'layoutSave', { layout });
    } catch (error) {
      // нет связи или старый бэкенд: правка ждёт в localStorage
      console.error('farm.layoutSave', error);
      CastleLayout.schedule(CastleLayout.RETRY_DELAY);
      return false;
    }
    // пока шёл запрос, игрок мог переставить ещё что-то — отправим и это
    if (JSON.stringify(CastleLayout.readPending(userId)) === JSON.stringify(layout)) CastleLayout.writePending(userId, null);
    else CastleLayout.schedule(CastleLayout.SAVE_DELAY);
    return true;
  }

  // ---------------------------------------------------------------- вход в замок

  static sync() {
    if (!CastleLayout.enabled()) return Promise.resolve();
    CastleLayout.syncing ??= CastleLayout.pull()
      .catch((error) => console.error('farm.layout', error))
      .finally(() => {
        CastleLayout.syncing = null;
      });
    return CastleLayout.syncing;
  }

  static async pull() {
    const userId = CastleLayout.userId();
    const pending = CastleLayout.readPending(userId);
    if (pending) {
      // своя правка новее копии на сервере; файл на диске мог переписать другой аккаунт
      CastleLayout.apply(pending);
      await CastleLayout.save();
      return;
    }
    const { layout } = await App.api.request('farm', 'layout');
    // пока ждали ответ, сменили аккаунт или игрок начал переставлять здания
    if (userId !== CastleLayout.userId() || CastleLayout.readPending(userId)) return;
    if (layout) {
      CastleLayout.apply(layout);
      return;
    }
    if (CastleLayout.isDefault()) return;
    const saved = await App.api.request('farm', 'layoutSave', { layout: CastleLayout.encode(Castle.placedBuildings), first: 1 });
    // соседний лаунчер успел раньше
    if (saved?.layout && userId === CastleLayout.userId() && !CastleLayout.readPending(userId)) CastleLayout.apply(saved.layout);
  }

  // Игрок ничего не переставлял: все здания — на стандартных местах (некупленные лаунчер убирает сам)
  static isDefault() {
    const key = (b) => `${Number(b.id)}/${b.posX}/${b.posY}/${b.rot}`;
    const standard = new Set(Castle.defaultPlacedBuildings.map(key));
    return Castle.placedBuildings.every((b) => standard.has(key(b)));
  }

  // Здание на курсоре или в панели ожидания: переставлять замок под рукой нельзя
  static isPlayerBuilding() {
    return Boolean(Castle.draggedBuilding || Castle.pendingBuildings.length || Castle.phantomBuilding.id > 0);
  }

  static apply(layout) {
    if (CastleLayout.isPlayerBuilding()) return;
    const known = {};
    CastleLayout.unknown = {};
    for (const [name, list] of Object.entries(layout)) {
      const drawable = Castle.buildings.indexOf(name) > 0 && Castle.sceneBuildings[name];
      (drawable ? known : CastleLayout.unknown)[name] = list;
    }
    const before = Castle.placedBuildings;
    Castle.placedBuildings = [];
    for (const [name, list] of Object.entries(known)) {
      const id = Castle.buildings.indexOf(name);
      for (let i = 0; i + 2 < list.length; i += 3) {
        const [posX, posY, rot] = list.slice(i, i + 3);
        if (Castle.isUniqueBuilding(id) && i > 0) break;
        if (Castle.isAreaFreeFor(posX, posY, Castle.getBuildingSize(id))) Castle.placedBuildings.push({ id, posX, posY, rot });
      }
    }
    const text = CastleLayout.current();
    if (text === JSON.stringify(CastleLayout.encode(before))) {
      Castle.placedBuildings = before;
      CastleLayout.last = text;
      return;
    }
    Castle.undoStack = []; // отменять правки прежней расстановки больше нельзя
    Castle.isStaticSMCached = false;
    Castle.WriteBuildings(false);
    CastleFarm.reconcile();
    CastleFarm.refreshPanel();
  }
}
