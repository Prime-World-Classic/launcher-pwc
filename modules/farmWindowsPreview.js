// Use the real TEST launcher with its existing local-only castle fixture.
import { App } from './app.js';
import { CastleFarm } from './castleFarm.js';
import { Castle } from './castle.js';
import { View } from './view.js';
import { Window } from './window.js';

const url = new URL(window.location.href);
if (url.searchParams.get('previewTambur') !== '1') url.searchParams.set('previewCastle', '1');
history.replaceState(null, '', url);

if (url.searchParams.get('previewConstruction') === 'unowned') {
  const startPreview = CastleFarm.startPreview.bind(CastleFarm);
  CastleFarm.startPreview = () => {
    startPreview();
    CastleFarm.previewBought = new Set();
    CastleFarm.previewBuildings = {};
    CastleFarm.apply(CastleFarm.previewState());
  };
  const showCastle = App.showCastlePreview.bind(App);
  App.showCastlePreview = async () => {
    await showCastle();
    Castle.placedBuildings = Castle.placedBuildings.filter((building) => Castle.getBuildingCategory(Castle.buildings[building.id]) !== 'production');
    Castle.UpdateAllowedToBuildGrid();
    View.castleBuildingCategory = 'production';
    View.bodyCastleBuildings();
    Castle.buildMode = true;
  };
}

if (url.searchParams.get('previewWindow') === 'quest') {
  const showCastle = App.showCastlePreview.bind(App);
  App.showCastlePreview = async () => {
    await showCastle();
    // Квест на героя без срока ждёт «Начать»: new — не принят (status 0, «!»), active — принят и открыт, ready — выполнен
    const state = url.searchParams.get('previewQuestState') || 'new';
    const status = { new: 0, active: 1, ready: 2 }[state] ?? 0;
    const seen = state === 'new' ? 0 : 1;
    const selectedHero = url.searchParams.get('previewQuest') === 'laguna' ? 66 : 67;
    const heroes = structuredClone(View.castleHeroAll);
    const quests = [
      ...[67, 66].map((heroId) => ({
        id: -heroId, heroId, day: 0, status: heroId === selectedHero ? status : 0, seen: heroId === selectedHero ? seen : 0, timer: 0,
        reward: { crystal: 20, hero: heroId }, rewardHeroId: heroId,
        title: `Зов ${heroId === 67 ? 'Тауруса' : 'Лагуны'}`,
        description: heroId === 67
          ? 'Мой лорд! Из Пограничья доносится топот — земля дрожит, будто стадо быков рвётся в бой. Я, Таурус, не служу тем, кто прячется за чужими спинами. Сила уважает только силу. Ступай в Пограничье, ломай вражеский строй, стой плечом к плечу с союзниками и побеждай. Покажи, что твой напор крепче моих рогов, — и я пойду за тобой.'
          : 'Выполните условия квеста, чтобы герой появился на панели Героев. Это локальный пример окна; реальные квесты и покупки не меняются.',
        target: 'В режиме Пограничье (любым героем): победить 1 раз, сыграть 4 боя, совершить 20 убийств и оказать 20 поддержек. Условия засчитываются одновременно и суммируются за все бои.',
        total: 45, score: heroId === selectedHero ? [0, 24, 45][status] : 0,
        goals: heroId === 67 ? { mode: 0, win: 1, games: 4, kills: 20, assists: 20 } : { mode: 0, win: 1, games: 4, kills: 15, assists: 25 },
        // active — часть условий уже выполнена
        progress: heroId === selectedHero && status === 1 ? { win: 1, games: 2, kills: 15, assists: 6 } : {},
      })),
      { id: -101, heroId: 20, day: 1, status: 1, seen: 0, timer: 86355000, reward: { crystal: 20 },
        title: 'Ежедневное задание', description: 'Помогите союзникам в Пограничье.', target: 'Сыграйте четыре боя.', total: 4, score: 2 },
      { id: -102, heroId: 1, day: 7, status: 0, seen: 0, timer: 0, reward: { crystal: 40 },
        title: 'Недельное задание', description: 'Проверьте свои силы в бою.', target: 'Сыграйте десять боёв.', total: 10, score: 4 },
      { id: -103, heroId: 5, day: 30, status: 1, seen: 1, timer: 12 * 86400000, reward: { crystal: 500 }, crystal: 500,
        title: 'Месячное задание', description: 'Проверьте свои силы в бою.', target: 'Сыграйте 60 боёв.', total: 60, score: 47 },
    ];
    // Isolated fixture: all actions stay in memory, including the simulated server grant.
    const request = async (module, method, data) => {
      if (module === 'quest' && method === 'list') return structuredClone({ crystal: 126, quests: quests.filter((quest) => quest.status !== 4) });
      if (module === 'quest') {
        const quest = quests.find((item) => item.id === Number(data?.id));
        if (!quest) throw new Error('Preview quest not found');
        if (method === 'get') { const opened = structuredClone({ ...quest, status: String(quest.status) }); quest.seen = 1; return opened; }
        if (method === 'start' && quest.status === 0) { Object.assign(quest, { status: 1, seen: 1, timer: quest.day * 86400000 }); return {}; }
        if (method === 'finish' && quest.status === 2) { quest.status = 4; return {}; }
      }
      if (module === 'build' && method === 'heroAll') {
        const unlocked = quests.filter((quest) => quest.rewardHeroId && [2, 4].includes(quest.status));
        return structuredClone([...heroes, ...unlocked.map((quest) => ({ id: quest.rewardHeroId, skin: 1, rating: 1000, favourite: 0 }))]);
      }
      throw new Error(`Preview API is not enabled: ${module}/${method}`);
    };
    App.api = { request, silent: async (callback, ...args) => callback(await request(...args)) };
    View.active.append(View.castleQuestBody);
    await View.castleQuestUpdate();
    const selected = url.searchParams.get('previewQuest') === 'ordinary' ? quests[2]
      : url.searchParams.get('previewQuest') === 'weekly' ? quests[3]
      : url.searchParams.get('previewQuest') === 'monthly' ? quests[4] : quests.find((quest) => quest.heroId === selectedHero);
    await Window.show('main', 'quest', structuredClone(selected)); // как из ответа list, а не сам объект фикстуры
  };
}

if (url.searchParams.get('previewWindow') === 'news') {
  const showCastle = App.showCastlePreview.bind(App);
  App.showCastlePreview = async () => {
    await showCastle();
    App.notificationsNews = [
      { id: -301, title: '3.0.0. Большое обновление уже в Prime World Classic!', message: 'Новое в замке и подготовке к бою.',
        content_html: App.processSteamNewsMarkup('<p><b>Жирный текст</b> и <i>курсив</i>.</p>[carousel]<img src="content/hero/66/1.webp"><img src="content/hero/67/1.webp">[/carousel]') },
      { id: -302, title: 'Обновление 2.16.2', message: 'Исправления и улучшения интерфейса.', is_read: true },
      { id: -303, title: 'Обновление 4.0.0', message: 'Следующее крупное обновление.', is_read: true },
    ].map((item) => App.normalizeNotificationNews({ ...item, is_external: true }));
    App.notificationsNewsSelectedId = -301;
    App.notificationsNewsUnreadCount = 1;
    App.notificationsActiveTab = 'news';
    // Only this isolated fixture replaces network/persistent read actions.
    App.loadNotificationNews = async () => App.renderNotificationsPanel();
    App.refreshNotifications = async () => App.renderNotificationsPanel();
    App.markNotificationNewsRead = async (id) => {
      const item = App.notificationsNews.find((current) => current.id === id);
      if (item) item.is_read = true;
      App.notificationsNewsUnreadCount = App.notificationsNews.filter((current) => !current.is_read).length;
    };
    App.markAllNotificationNewsRead = async () => {
      for (const item of App.notificationsNews) await App.markNotificationNewsRead(item.id);
      App.renderNotificationsPanel();
    };
    App.openNotificationsPanel();
    App.notificationsTabs.notifications.style.display = 'none';
  };
}

if (url.searchParams.get('previewWindow') === 'top') {
  const showCastle = App.showCastlePreview.bind(App);
  App.showCastlePreview = async () => {
    await showCastle();
    const request = async (module, method, data) => {
      if (module === 'build' && method === 'heroAll') return [65, 66, 67].map((id) => ({ id, skin: 1, rating: 1000, favourite: 0 }));
      if (module === App.CURRENT_MM && ['top', 'topActive'].includes(method)) {
        const hero = url.searchParams.get('previewTopResponse') === 'mismatch' ? 65 : Number(data?.hero) || 65;
        return Array.from({ length: 5 }, (_, index) => ({ id: index + 1, nickname: `Игрок ${index + 1}`, hero, skin: 1, rating: 1500 - index * 100 }));
      }
      if (module === App.CURRENT_MM && method === 'topHeroStats') return { week: [], month: [], allTime: [] };
      if (module === 'user' && method === 'stars') return [];
      throw new Error(`Preview API is not enabled: ${module}/${method}`);
    };
    App.api = { request, silent: async (callback, ...args) => callback(await request(...args)) };
    await Window.show('main', 'top', Number(url.searchParams.get('previewHero')) || 66, 0);
  };
}

import('./_modules.js');
