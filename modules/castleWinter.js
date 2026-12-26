// Времена года в замке: свои текстуры земли, деревьев и кустов у замков Адорнии и Доктов.
//
// Весна, лето и осень — сами по календарю игрока (CastleWeather.season). Зима (снег на земле, крышах,
// деревьях) — по флагу админа и важнее календаря: пока флаг включён, в замке зима; в декабре–феврале
// без флага — обычный замок.
//
// Зиму включает админ отдельно для основы и теста — флаги castle_settings.winter / winterTest в pw-api
// (админ-панель лаунчера → «Замок», Window.adminCastle → build.castleWinter). Бэкенд шлёт оба при
// подключении (пуш CastleWinter {main, test}) и тем же пушем всем онлайн, когда админ их меняет;
// Events.CastleWinter берёт флаг своего канала (App.CURRENT_MM). Игрок может выключить все сезоны у себя — галочка
// «Времена года в замке» (Settings.settings.castleWinter, по умолчанию вкл).
//
// Текстуры — пары <имя>.webp (обычная) и <имя>_winter.webp (зимняя, korobkad3v, 2025-12);
// в scenes.json всегда обычные имена, зимой при загрузке берётся файл _winter. Смена на лету
// (флаг пришёл, галочку переключили) перегружает только эти текстуры текущей сцены.
//
// Весна, лето, осень — так же: <имя>_spring.webp, _summer.webp, _autumn.webp и имя в SEASON_TEXTURES.
//
// Стенд: ?previewCastle=1&previewWinter=1 (или =0), ?previewSeason=spring|summer|autumn|winter|off — без бэкенда.
import { Settings } from './settings.js';
import { PreloadImages } from './preloadImages.js';
import { CastleWeather } from './castleWeather.js';

export class CastleWinter {
  // имена текстур (как в scenes.json), у которых есть файл <имя>_winter.webp
  static TEXTURES = new Set([
    // Адорния
    'building01_02',
    'building01_03',
    'building02',
    'bushes',
    'terrain_02',
    'terrain_03',
    'terrain_04',
    'terrain_05',
    'trees',
    'water',
    'water02',
    'water03',
    'build/a598440',
    'build/a650384',
    // Докты
    'doct3697',
    'doct3702',
    'doct3756',
    'doct4050',
    'doct4179',
    'doct4238',
    'build/d334960',
    'build/d65387',
  ]);

  // то же для остальных сезонов: у чего есть файл <имя>_<сезон>.webp
  static GREENERY = new Set([
    // Адорния
    'terrain_02',
    'terrain_03',
    'trees',
    'bushes',
    'build/a193661',
    'build/a193666',
    // Докты
    'doct4050',
    'doct4219',
    'doct4238',
    'deco/1637462',
    'deco/1644823',
    'build/d334960',
  ]);

  static SEASON_TEXTURES = {
    winter: CastleWinter.TEXTURES,
    spring: CastleWinter.GREENERY,
    summer: CastleWinter.GREENERY,
    autumn: CastleWinter.GREENERY,
  };

  // флаг админа (пуш CastleWinter); до первого пуша — выкл
  static server = false;

  // просмотр (админ-панель → «Замок», стенд ?previewSeason / ?previewWinter): сезон ('' — обычный
  // замок) поверх галочки игрока, флага админа и календаря; null — нет, живёт до перезапуска
  static override = null;

  static reloading = false;

  // сезон замка: 'winter' | 'spring' | 'summer' | 'autumn' | '' (обычные текстуры)
  static season(date = new Date()) {
    if (CastleWinter.override !== null) return CastleWinter.override;
    if (Settings.settings.castleWinter === false) return '';
    if (CastleWinter.server) return 'winter';
    const season = CastleWeather.season(date);
    return season === 'winter' ? '' : season;
  }

  // файл текстуры с учётом сезона
  static file(name, season = CastleWinter.season()) {
    return CastleWinter.SEASON_TEXTURES[season]?.has(name) ? `${name}_${season}` : name;
  }

  static url(name, season) {
    return `content/textures/${CastleWinter.file(name, season)}.webp`;
  }

  static setServer(on) {
    CastleWinter.server = Boolean(on);
    CastleWinter.sync();
  }

  // Просмотр сезона только у себя: 'auto' — как у игроков, 'off' — обычный замок, иначе имя сезона.
  static setPreview(value) {
    CastleWinter.override = value === 'auto' ? null : value === 'off' ? '' : value;
    return CastleWinter.sync();
  }

  static preview() {
    return CastleWinter.override === null ? 'auto' : CastleWinter.override || 'off';
  }

  // Привести текстуры текущей сцены к нужному виду (после пуша, галочки или стенда).
  // Castle подтягивается лениво: castle.js сам импортирует этот модуль.
  static async sync() {
    const { Castle } = await import('./castle.js');
    if (!Castle.gl || !Castle.sceneTextureNames || Castle.sceneLoading || CastleWinter.reloading) return;
    const want = CastleWinter.season();
    const have = Castle.sceneSeason;
    if (have === want) return;
    CastleWinter.reloading = true;
    try {
      const names = Castle.sceneTextureNames;
      const textures = Castle.sceneTextures;
      const gl = Castle.gl;
      await Promise.all(
        names.map(async (name, i) => {
          if (CastleWinter.file(name, have) === CastleWinter.file(name, want)) return;
          let image = await PreloadImages.loadAsync(CastleWinter.url(name, want));
          try {
            image = await createImageBitmap(image, { premultiplyAlpha: 'none', colorSpaceConversion: 'default' });
          } catch (e) {}
          // за время загрузки могли сменить фракцию — тогда текстуры уже чужие
          if (Castle.sceneTextures !== textures) return;
          const texture = Castle.loadTexture(image, gl.REPEAT);
          image.close?.();
          if (textures[i]) gl.deleteTexture(textures[i]);
          textures[i] = texture;
        }),
      );
      if (Castle.sceneTextures === textures) Castle.sceneSeason = want;
    } finally {
      CastleWinter.reloading = false;
    }
    // пока грузили, могли переключить ещё раз
    if (Castle.sceneTextures && Castle.sceneSeason !== CastleWinter.season()) CastleWinter.sync();
  }
}
