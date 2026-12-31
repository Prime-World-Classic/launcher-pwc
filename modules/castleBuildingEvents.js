import { App } from './app.js';
import { Lang } from './lang.js';
import { Window } from './window.js';
import { CastleFarm } from './castleFarm.js';

export class CastleBuildingsEvents {
  // ресурсные здания фермы: окно здания (уровень, улучшение, сбор)
  static light_farm() {
    CastleFarm.openInfo('light_farm');
  }
  static heavy_farm() {
    CastleFarm.openInfo('heavy_farm');
  }
  static food_farm() {
    CastleFarm.openInfo('food_farm');
  }
  // «Ёлочка»: копит кристаллы прайма
  static pine_tree() {
    CastleFarm.openInfo('pine_tree');
  }
  // склад ресурсов: лимит и его улучшение
  static storage() {
    CastleFarm.openInfo('storage');
  }
  // «Кристальная друза»: уровень и улучшение
  static druse() {
    CastleFarm.openInfo('druse');
  }
  static druse_shard() {
    CastleFarm.openInfo('druse_shard');
  }
  static druse_small() {
    CastleFarm.openInfo('druse_small');
  }
  static druse_medium() {
    CastleFarm.openInfo('druse_medium');
  }
  static library() {
    Window.show('main', 'inventory');
  }
  static talent_farm() {
    Window.show('main', 'farm');
  }
  static fair() {
    Window.show('main', 'shop');
  }
  // «Мастерская свитков»: мини-игра Easel (модуль грузится по требованию)
  // Домик Астры: клик — выйти / найти в прятках / разбудить (astraHouse.js; динамически — без цикла импортов)
  static astra_house() {
    import('./astra/astraHouse.js').then(({ AstraHouse }) => AstraHouse.onClick()).catch(() => {});
  }

  static easel() {
    return App.openEasel();
  }
}
