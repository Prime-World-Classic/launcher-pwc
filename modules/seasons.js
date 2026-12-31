import { DOM } from './dom.js';
import { Lang } from './lang.js';
import { App } from './app.js';
import { Shop } from './shop.js';
import { domAudioPresets } from './domAudioPresets.js';

// Сезоны рейтинга аккаунта (pw-api objects/season.js, WS-объект season).
// - Зал славы → «Сезоны» (renderSeasonsTab): как определяются сезоны, ступени текущего сезона
//   с наградами и снижением, свой рейтинг и бои за сезон, итоги прошлых сезонов.
// - Админ-панель → «Сезоны» (adminSeasons): ступени, награды (любые товары shop_item, обычно
//   снятые с продажи), «Предпросмотр» (сколько аккаунтов в ступенях) и «Сезонное снижение».

const CAT_LABEL = { 1: 'fairItemFlag', 2: 'fairItemFrame', 3: 'fairItemSkin', 4: 'fairItemLoadscreen', 5: 'fairItemPraise' };
const CRYSTAL_ICON = 'url("content/img/queue/DiamondBlue.png")';

function formatDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(Lang.target === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

// 'YYYY-MM-DD' (день по Москве) → «3 ноября 2026 г.»
function formatDay(day) {
  return day ? formatDate(`${day}T12:00:00+03:00`) : '';
}

function fill(text, values) {
  return String(text).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
}

export function seasonItemName(item) {
  const categoryId = Number(item.categoryId);
  if (categoryId === 4) return Lang.text(`loadscreen_${item.externalId}_name`);
  if (categoryId === 5) return Lang.text(`praise_${item.externalId}_name`);
  const names = Shop.getName(categoryId, String(item.externalId));
  if (categoryId === 3) return `${Lang.text(names[1])}: ${Lang.text(names[0])}`;
  return Lang.text(names[0]);
}

function itemImage(item) {
  const externalId = String(item.externalId);
  switch (Number(item.categoryId)) {
    case 1:
      return Shop.getFlagIcon(externalId)[0];
    case 2:
      // externalId рамки — тип; показываем вариант за 100 побед
      return Shop.getFrameIcon(`${externalId}/4`)[3];
    case 3:
      return Shop.getSkinIcon(externalId)[0];
    case 4:
      return `url("content/img/fair/loadscreens/${externalId}.webp")`;
    default:
      return '';
  }
}

function rewardIcon(item, extra = []) {
  const icon = DOM({ style: ['wseason-reward-icon', `wseason-reward-icon--c${Number(item.categoryId)}`, ...extra] });
  const image = itemImage(item);
  if (image) icon.style.backgroundImage = image;
  else icon.textContent = '“”';
  return icon;
}

export function seasonRewardChip(item, { compact = false } = {}) {
  const name = seasonItemName(item);
  const kind = Lang.text(CAT_LABEL[Number(item.categoryId)] || 'fairItemFlag');
  const chip = DOM(
    { style: ['wseason-reward', compact ? 'wseason-reward--compact' : null].filter(Boolean), data: { tooltip: `${kind}: ${name}` } },
    rewardIcon(item),
  );
  if (!compact) chip.append(DOM({ style: 'wseason-reward-name' }, name));
  return chip;
}

function crystalChip(amount, compact = false) {
  const icon = DOM({ style: ['wseason-reward-icon', 'wseason-reward-icon--crystal'] });
  icon.style.backgroundImage = CRYSTAL_ICON;
  const chip = DOM({ style: ['wseason-reward', compact ? 'wseason-reward--compact' : null].filter(Boolean), data: { tooltip: `${Lang.text('seasonCrystals')}: ${amount}` } }, icon);
  chip.append(DOM({ style: 'wseason-reward-name' }, `${amount}`));
  return chip;
}

function tierRewards(tier, compact = false) {
  const box = DOM({ style: 'wseason-rewards' });
  for (const item of tier.items || []) box.append(seasonRewardChip(item, { compact }));
  if (Number(tier.crystal) > 0) box.append(crystalChip(Number(tier.crystal), compact));
  if (!box.childElementCount) box.append(DOM({ style: 'wseason-muted' }, Lang.text('seasonRewardsSoon')));
  return box;
}

function tierRange(tiers, index) {
  const next = tiers[index + 1];
  return next ? `${tiers[index].from}–${next.from - 1}` : `${tiers[index].from}+`;
}

function tierCut(tier) {
  return tier.mode === 'cap' ? fill(Lang.text('seasonCutTo'), { n: tier.value }) : `−${tier.value}`;
}

// ---------------------------------------------------------------- Зал славы

export async function renderSeasonsTab(container, isAlive = () => true) {
  const info = await App.api.request('season', 'info');
  if (!isAlive()) return;
  const current = info?.current;
  if (!current || !Array.isArray(current.tiers)) throw new Error('seasonInfo');

  const root = DOM({ style: 'wseason' });

  // как определяются сезоны
  const about = DOM(
    { style: 'wseason-about' },
    DOM({ style: 'wseason-title' }, Lang.text('seasonAboutTitle')),
    DOM({ style: 'wseason-text' }, Lang.text('seasonAbout1')),
    DOM({ style: 'wseason-text' }, fill(Lang.text('seasonAbout2'), { n: current.minGames })),
  );
  if (current.capHeroes) about.append(DOM({ style: 'wseason-text' }, Lang.text('seasonAbout3')));
  about.append(DOM({ style: 'wseason-text' }, Lang.text('seasonAbout4')));
  root.append(about);

  // текущий сезон
  const dates = [fill(Lang.text('seasonStarted'), { date: formatDate(current.startedAt) })];
  if (current.plannedEnd) dates.push(fill(Lang.text('seasonPlannedEnd'), { date: formatDate(current.plannedEnd) }));
  const head = DOM(
    { style: 'wseason-current' },
    DOM({ style: 'wseason-title' }, fill(Lang.text('seasonCurrentTitle'), { n: current.id })),
    DOM({ style: 'wseason-text' }, dates.join(' · ')),
  );
  if (current.applying) head.append(DOM({ style: ['wseason-text', 'wseason-warn'] }, Lang.text('seasonApplying')));
  const me = info.me;
  if (me) {
    const tierText = me.tier >= 0 ? fill(Lang.text('seasonMyTier'), { range: tierRange(current.tiers, me.tier) }) : Lang.text('seasonMyNoTier');
    const gamesOk = me.games >= current.minGames;
    head.append(
      DOM(
        { style: 'wseason-me' },
        DOM({ tag: 'span' }, fill(Lang.text('seasonMyRating'), { n: me.rating })),
        DOM({ tag: 'span' }, tierText),
        DOM({ tag: 'span', style: gamesOk ? 'wseason-ok' : 'wseason-warn' }, fill(Lang.text('seasonMyGames'), { n: me.games, min: current.minGames })),
      ),
    );
  }
  root.append(head);

  const table = DOM(
    { style: 'wseason-tiers' },
    DOM(
      { style: ['wseason-tier', 'wseason-tier--head'] },
      DOM({ style: 'wtop-cell' }, Lang.text('seasonColTier')),
      DOM({ style: 'wtop-cell' }, Lang.text('seasonColCut')),
      DOM({ style: 'wtop-cell' }, Lang.text('seasonColRewards')),
    ),
  );
  for (let index = current.tiers.length - 1; index >= 0; index--) {
    const tier = current.tiers[index];
    const row = DOM(
      { style: ['wseason-tier', me && me.tier === index ? 'is-mine' : null].filter(Boolean) },
      DOM({ style: 'wtop-cell' }, tierRange(current.tiers, index)),
      DOM({ style: 'wtop-cell' }, tierCut(tier)),
      DOM({ style: ['wtop-cell', 'wseason-cell-rewards'] }, tierRewards(tier)),
    );
    table.append(row);
  }
  root.append(table);

  // прошлые сезоны
  const history = Array.isArray(info.history) ? info.history : [];
  const past = DOM({ style: 'wseason-past' }, DOM({ style: 'wseason-title' }, Lang.text('seasonPastTitle')));
  if (!history.length) {
    past.append(DOM({ style: 'wseason-muted' }, Lang.text('seasonPastEmpty')));
  } else {
    const tabs = DOM({ style: 'wseason-past-tabs' });
    const results = DOM({ style: 'wseason-results' });
    const buttons = [];
    const open = (season, button) => {
      for (const other of buttons) other.classList.toggle('is-active', other === button);
      renderResults(results, season.id, isAlive);
    };
    for (const season of history) {
      const button = DOM(
        {
          tag: 'button',
          type: 'button',
          domaudio: domAudioPresets.defaultButton,
          style: 'wtop-period-tab',
          data: { tooltip: `${formatDate(season.startedAt)} — ${formatDate(season.endedAt)}` },
          event: ['click', () => open(season, button)],
        },
        fill(Lang.text('seasonN'), { n: season.id }),
      );
      buttons.push(button);
      tabs.append(button);
    }
    past.append(tabs, results);
    open(history[0], buttons[0]);
  }
  root.append(past);

  container.replaceChildren(root);
}

async function renderResults(box, seasonId, isAlive) {
  box.replaceChildren(DOM({ style: 'wseason-muted' }, Lang.text('topLoading')));
  let page = 0;
  let data;
  try {
    data = await App.api.request('season', 'results', { season: seasonId, page });
  } catch (error) {
    if (isAlive()) box.replaceChildren(DOM({ style: 'wseason-muted' }, Lang.text('topLoadError')));
    return;
  }
  if (!isAlive()) return;
  const tiers = data.season.tiers;
  const head = DOM(
    { style: 'wseason-text' },
    `${formatDate(data.season.startedAt)} — ${formatDate(data.season.endedAt)}`,
  );
  const header = DOM(
    { style: ['wseason-result', 'wseason-result--head'] },
    DOM({ style: 'wtop-cell' }, Lang.text('topColPlace')),
    DOM({ style: 'wtop-cell' }, Lang.text('topColPlayer')),
    DOM({ style: 'wtop-cell' }, Lang.text('seasonColRating')),
    DOM({ style: 'wtop-cell' }, Lang.text('seasonColRewards')),
  );
  const rowOf = (row, mine = false) => DOM(
    { style: ['wseason-result', mine ? 'is-mine' : null].filter(Boolean) },
    DOM({ style: 'wtop-cell' }, row.place ? String(row.place) : '—'),
    DOM({ style: 'wtop-cell' }, row.nickname || '—'),
    DOM({ style: 'wtop-cell' }, row.after < row.before ? `${row.before} → ${row.after}` : String(row.before)),
    DOM(
      { style: ['wtop-cell', 'wseason-cell-rewards'] },
      row.rewarded && tiers[row.tier]
        ? tierRewards(tiers[row.tier], true)
        : row.excluded
        ? DOM({ style: 'wseason-muted' }, Lang.text('seasonNoReward'))
        : DOM({ style: 'wseason-muted', data: { tooltip: fill(Lang.text('seasonFewGamesTooltip'), { n: row.games, min: data.season.minGames }) } }, Lang.text('seasonFewGames')),
    ),
  );
  const list = DOM({ style: 'wseason-result-list' });
  const more = DOM(
    { tag: 'button', type: 'button', domaudio: domAudioPresets.defaultButton, style: 'wtop-period-tab' },
    Lang.text('seasonMore'),
  );
  const append = (rows) => {
    for (const row of rows) list.append(rowOf(row, data.mine && data.mine.id === row.id));
  };
  append(data.rows);
  more.addEventListener('click', async () => {
    more.disabled = true;
    try {
      const next = await App.api.request('season', 'results', { season: seasonId, page: page + 1 });
      page++;
      append(next.rows);
      if (!next.more) more.remove();
    } catch (error) {
      App.error(error);
    }
    more.disabled = false;
  });
  const parts = [head];
  if (data.mine) parts.push(DOM({ style: 'wseason-text' }, Lang.text('seasonMine')), rowOf(data.mine, true));
  parts.push(header, list);
  if (!data.rows.length) parts.push(DOM({ style: 'wseason-muted' }, Lang.text('topEmpty')));
  if (data.more) parts.push(more);
  box.replaceChildren(...parts);
}

// ---------------------------------------------------------------- админ-панель

const PRESETS = {
  // Павел: «самый простой вариант» — снимать за каждые 100 рейтинга от 1500
  pavel: [
    [1500, 'cut', 50], [1600, 'cut', 60], [1700, 'cut', 70], [1800, 'cut', 80],
    [1900, 'cut', 100], [2000, 'cut', 120], [2100, 'cut', 150], [2200, 'cut', 200],
  ],
  // Лисья морда: 1800+ снимать больше, с 1900 — опустить до 1800
  fox: [
    [1500, 'cut', 60], [1600, 'cut', 70], [1700, 'cut', 80], [1800, 'cut', 100],
    [1900, 'cap', 1800], [2000, 'cap', 1800], [2100, 'cap', 1800], [2200, 'cap', 1800],
  ],
};

const STAGES = { start: 'Запуск', snapshot: 'Слепок рейтинга', accounts: 'Награды и снижение', heroes: 'Рейтинг героев', finish: 'Закрытие сезона', done: 'Готово' };

function dateInputValue(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const itemCache = new Map();

async function loadItems(categoryId) {
  if (!itemCache.has(categoryId)) itemCache.set(categoryId, await App.api.request('season', 'items', { categoryId }));
  return itemCache.get(categoryId);
}

// Выбор награды открывается своим слоем, а не через Splash: окно «Сезоны» (#wcastle-menu) стоит
// на максимальном z-index, и Splash (9999) оказывался под ним. Слой добавляется в конец body
// с тем же максимальным z-index — при равных z-index выше тот, кто позже в DOM.
function pickItem(onPick) {
  const layer = DOM({ style: 'wseason-pick-layer' });
  // Esc закрывает только выбор, окно «Сезоны» под ним остаётся
  const onKey = (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  };
  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    layer.remove();
  };
  document.addEventListener('keydown', onKey, true);
  const grid = DOM({ style: 'wseason-pick-grid' });
  const search = DOM({ tag: 'input', type: 'text', style: 'admin-match3-input', placeholder: 'Поиск по названию или id' });
  const onlyBlocked = DOM({ tag: 'input', type: 'checkbox', checked: true });
  const tabs = DOM({ style: 'wseason-pick-tabs' });
  let items = [];
  const draw = () => {
    const query = search.value.trim().toLowerCase();
    grid.replaceChildren();
    for (const item of items) {
      if (onlyBlocked.checked && !item.blocked) continue;
      const name = seasonItemName(item);
      if (query && !name.toLowerCase().includes(query) && !String(item.id).includes(query) && !String(item.externalId).toLowerCase().includes(query)) continue;
      grid.append(
        DOM(
          {
            style: 'wseason-pick-item',
            title: `id ${item.id} · ${item.externalId}${item.blocked ? ' · не в продаже' : ' · В ПРОДАЖЕ'}`,
            event: ['click', () => {
              close();
              onPick(item);
            }],
          },
          rewardIcon(item),
          DOM({ style: 'wseason-pick-name' }, name),
          DOM({ style: item.blocked ? 'wseason-muted' : 'wseason-warn' }, item.blocked ? `id ${item.id}` : `id ${item.id}, в продаже`),
        ),
      );
    }
    if (!grid.childElementCount) grid.append(DOM({ style: 'wseason-muted' }, 'Ничего не найдено'));
  };
  const open = async (categoryId, button) => {
    for (const other of tabs.children) other.classList.toggle('is-active', other === button);
    grid.replaceChildren(DOM({ style: 'wseason-muted' }, 'Загрузка…'));
    try {
      items = await loadItems(categoryId);
    } catch (error) {
      App.error(error);
      items = [];
    }
    draw();
  };
  for (const categoryId of [1, 2, 3, 4, 5]) {
    const button = DOM({ tag: 'button', type: 'button', style: 'wtop-period-tab' }, Lang.text(CAT_LABEL[categoryId]));
    button.addEventListener('click', () => open(categoryId, button));
    tabs.append(button);
  }
  search.addEventListener('input', draw);
  onlyBlocked.addEventListener('change', draw);
  const body = DOM(
    { id: 'wcastle-menu', style: ['wcastle-menu--quest-bg', 'admin-match3', 'wseason-pick'] },
    DOM({ style: 'title-modal' }, DOM({ style: 'title-modal-text' }, 'Награда')),
    tabs,
    DOM({ style: 'wseason-pick-filter' }, search, DOM({ tag: 'label' }, onlyBlocked, ' только снятые с продажи')),
    grid,
    DOM({ domaudio: domAudioPresets.bigButton, style: 'castle-menu-item-button', event: ['click', close] }, 'Отмена'),
  );
  layer.addEventListener('click', (event) => {
    if (event.target === layer) close();
  });
  layer.append(body);
  document.body.append(layer);
  open(1, tabs.firstChild);
}

export async function adminSeasons(back) {
  let state = await App.api.request('season', 'admin', {});
  let season = state.season;
  // ступени в окне: товары — объекты {id, categoryId, externalId, blocked}
  let tiers = season.config.tiers.map((tier) => ({ ...tier, items: [...tier.items] }));
  let preview = null;

  const status = DOM({ style: 'admin-match3-status' });
  const tiersBox = DOM({ style: 'wseason-admin-tiers' });
  const started = DOM({ tag: 'input', type: 'date', style: 'admin-match3-input', value: dateInputValue(season.startedAt) });
  const plannedEnd = DOM({ tag: 'input', type: 'date', style: 'admin-match3-input', value: season.config.plannedEnd || '' });
  const minGames = DOM({ tag: 'input', type: 'number', min: 0, max: 10000, step: 1, style: 'admin-match3-input', value: season.config.minGames });
  const capHeroes = DOM({ tag: 'input', type: 'checkbox', id: 'admin-season-cap', checked: season.config.capHeroes !== false });
  // бои, где были два аккаунта одной группы (основной и твинк), ищутся с этой даты до снижения
  const twinFrom = DOM({ tag: 'input', type: 'date', style: 'admin-match3-input', value: season.config.twinFrom || '' });
  const excludedBox = DOM({ style: 'wseason-excluded' });

  const number = (value, onChange, attrs = {}) => {
    const input = DOM({ tag: 'input', type: 'number', step: 1, style: 'admin-match3-input', value, ...attrs });
    input.addEventListener('input', () => onChange(Number(input.value)));
    return input;
  };

  const drawTiers = () => {
    tiersBox.replaceChildren(
      DOM(
        { style: ['wseason-admin-tier', 'wseason-admin-tier--head'] },
        DOM('От'),
        DOM('Снижение'),
        DOM('Кристаллы'),
        DOM('Награды'),
        DOM(''),
      ),
    );
    tiers.forEach((tier, index) => {
      const mode = DOM(
        { tag: 'select', style: 'admin-match3-input' },
        DOM({ tag: 'option', value: 'cut' }, 'снять'),
        DOM({ tag: 'option', value: 'cap' }, 'опустить до'),
      );
      mode.value = tier.mode;
      mode.addEventListener('change', () => (tier.mode = mode.value));
      const rewards = DOM({ style: 'wseason-rewards' });
      for (const item of tier.items) {
        const chip = seasonRewardChip(item, { compact: true });
        chip.classList.add('wseason-reward--removable');
        chip.title = `${seasonItemName(item)} (id ${item.id}) — нажмите, чтобы убрать`;
        chip.addEventListener('click', () => {
          tier.items = tier.items.filter((other) => other.id !== item.id);
          drawTiers();
        });
        rewards.append(chip);
      }
      // «+» первым: выбранные награды встают справа от него, кнопка не уезжает
      if (tier.items.length < 8) {
        rewards.prepend(
          DOM(
            { tag: 'button', type: 'button', style: 'wseason-add', event: ['click', () => pickItem((item) => {
              if (!tier.items.some((other) => other.id === item.id)) tier.items.push(item);
              drawTiers();
            })] },
            '+',
          ),
        );
      }
      const count = preview?.tiers?.[index];
      const row = DOM(
        { style: 'wseason-admin-tier' },
        DOM(
          { style: 'wseason-admin-from' },
          number(tier.from, (value) => (tier.from = value), { min: 1000, max: 2799 }),
          count ? DOM({ style: 'wseason-muted' }, `${count.accounts} акк., наград ${count.rewarded}${count.excluded ? `, без награды ${count.excluded}` : ''}`) : DOM(),
        ),
        DOM({ style: 'wseason-admin-cut' }, mode, number(tier.value, (value) => (tier.value = value), { min: 0, max: 2799 })),
        number(tier.crystal || 0, (value) => (tier.crystal = value), { min: 0, max: 100000 }),
        rewards,
        DOM(
          { tag: 'button', type: 'button', style: 'wseason-add', title: 'Убрать ступень', event: ['click', () => {
            tiers.splice(index, 1);
            drawTiers();
          }] },
          '×',
        ),
      );
      tiersBox.append(row);
    });
  };

  const config = () => ({
    minGames: Number(minGames.value),
    capHeroes: capHeroes.checked,
    plannedEnd: plannedEnd.value || '',
    twinFrom: twinFrom.value || '',
    tiers: tiers.map((tier) => ({
      from: Number(tier.from),
      mode: tier.mode,
      value: Number(tier.value),
      crystal: Number(tier.crystal) || 0,
      items: tier.items.map((item) => item.id),
    })),
  });

  const adopt = (result) => {
    state = result;
    season = result.season;
    tiers = season.config.tiers.map((tier) => ({ ...tier, items: [...tier.items] }));
    started.value = dateInputValue(season.startedAt);
    plannedEnd.value = season.config.plannedEnd || '';
    minGames.value = season.config.minGames;
    capHeroes.checked = season.config.capHeroes !== false;
    twinFrom.value = season.config.twinFrom || '';
    if (result.preview) preview = result.preview;
    drawExcluded();
    drawTiers();
  };

  // кто остаётся без награды и места из-за боёв своих аккаунтов (по последнему предпросмотру)
  const drawExcluded = () => {
    excludedBox.replaceChildren();
    const list = preview?.excludedList || [];
    if (!list.length) return;
    excludedBox.append(
      DOM({ style: 'admin-match3-group' }, `Без награды и места: ${preview.excluded} (свои аккаунты в одном бою с ${formatDay(season.config.twinFrom)})`),
      ...list.map((row) => DOM({ style: 'wseason-excluded-row' }, `${row.nickname || '—'} (id ${row.id}) — рейтинг ${row.rating}, таких боёв: ${row.battles}`)),
    );
  };

  const save = async () => {
    status.innerText = 'Сохраняю…';
    try {
      const startedAt = started.value ? new Date(`${started.value}T00:00:00`).toISOString() : '';
      adopt(await App.api.request('season', 'save', { config: config(), startedAt }));
      status.innerText = 'Сохранено. Игроки видят ступени и награды в Зале славы → «Сезоны»';
      return true;
    } catch (error) {
      status.innerText = `Не сохранено: ${error}`;
      App.error(error);
      return false;
    }
  };

  const runPreview = async () => {
    if (!(await save())) return;
    status.innerText = 'Считаю аккаунты по ступеням…';
    try {
      adopt(await App.api.request('season', 'admin', { preview: true }));
      status.innerText = `Предпросмотр: ${preview.accounts} аккаунтов в ступенях, награду получат ${preview.rewarded} (не меньше ${season.config.minGames} боёв с ${formatDate(season.startedAt)})`
        + (season.config.twinFrom ? `, без награды и места из-за своих аккаунтов в одном бою: ${preview.excluded || 0}` : '');
    } catch (error) {
      status.innerText = `Ошибка: ${error}`;
      App.error(error);
    }
  };

  const watch = () => {
    const timer = setInterval(async () => {
      if (!status.isConnected) {
        clearInterval(timer);
        return;
      }
      let job;
      try {
        job = (await App.api.request('season', 'status'))?.job;
      } catch (error) {
        return;
      }
      if (!job) return;
      const progress = job.stage === 'accounts' ? ` ${job.done}/${job.total}` : job.stage === 'heroes' ? ` ${job.heroRows || 0}` : '';
      status.innerText = `${STAGES[job.stage] || job.stage}${progress}${job.error ? ` — ОШИБКА: ${job.error}. Нажмите «Сезонное снижение» ещё раз, чтобы продолжить` : ''}`;
      if (!job.running) {
        clearInterval(timer);
        applyButton.classList.remove('wseason-busy');
        if (job.stage === 'done') {
          const summary = job.summary || {};
          adopt(await App.api.request('season', 'admin', {}));
          status.innerText = `Сезон ${job.seasonId} закрыт: ${summary.accounts} аккаунтов снижено, наград выдано ${summary.rewarded}, без награды за свои аккаунты в бою ${summary.excluded || 0}, рейтинг героев ограничен у ${summary.heroRows} записей. Открыт сезон ${season.id} — выберите для него награды`;
        }
      }
    }, 1500);
  };

  const apply = async () => {
    if (state.job?.running) {
      watch();
      return;
    }
    // прерванное применение продолжается с того же слепка: ступени уже не меняются
    if (season.status === 'applying') {
      if (!window.confirm(`Продолжить сезонное снижение сезона ${season.id}?`)) return;
      try {
        state.job = (await App.api.request('season', 'apply', { confirm: season.id })).job;
        applyButton.classList.add('wseason-busy');
        watch();
      } catch (error) {
        status.innerText = `Не запущено: ${error}`;
        App.error(error);
      }
      return;
    }
    if (!(await save())) return;
    let counts;
    try {
      counts = (await App.api.request('season', 'admin', { preview: true })).preview;
    } catch (error) {
      App.error(error);
      return;
    }
    const empty = tiers.filter((tier) => !tier.items.length && !Number(tier.crystal)).length;
    const text = [
      `Закрыть сезон ${season.id} (с ${formatDate(season.startedAt)}) СЕЙЧАС?`,
      '',
      `Рейтинг аккаунта будет снижен у ${counts.accounts} аккаунтов, награды получат ${counts.rewarded}.`,
      season.config.twinFrom
        ? `Без награды и места (основной и твинк в одном бою с ${formatDay(season.config.twinFrom)}): ${counts.excluded || 0}.`
        : 'Бои своих аккаунтов в одном бою не проверяются.',
      capHeroes.checked ? 'Рейтинг героев будет ограничен рейтингом аккаунта.' : 'Рейтинг героев не меняется.',
      empty ? `Внимание: у ${empty} ступеней нет наград.` : '',
      '',
      'Отменить это нельзя.',
    ].filter((line, index, all) => line || all[index - 1]).join('\n');
    if (!window.confirm(text)) return;
    try {
      const result = await App.api.request('season', 'apply', { confirm: season.id });
      state.job = result.job;
      applyButton.classList.add('wseason-busy');
      status.innerText = 'Запущено…';
      watch();
    } catch (error) {
      status.innerText = `Не запущено: ${error}`;
      App.error(error);
    }
  };

  const preset = (name) => {
    const old = tiers;
    tiers = PRESETS[name].map(([from, mode, value], index) => ({
      from,
      mode,
      value,
      crystal: old[index]?.crystal || 0,
      items: old[index]?.items ? [...old[index].items] : [],
    }));
    preview = null;
    drawTiers();
    status.innerText = 'Ступени заменены (награды остались по порядку) — нажмите «Сохранить»';
  };

  const button = (text, onClick, extra) =>
    DOM({ domaudio: domAudioPresets.bigButton, style: ['castle-menu-item-button', extra].filter(Boolean), event: ['click', onClick] }, text);

  const applyButton = button('Сезонное снижение', apply, 'wseason-danger');

  drawTiers();
  if (season.status === 'applying' || state.job?.running) {
    status.innerText = 'Сезонное снижение не закончено — нажмите «Сезонное снижение», чтобы продолжить';
  } else {
    status.innerText = `Сезон ${season.id} идёт с ${formatDate(season.startedAt)}`;
  }
  if (state.job?.running) watch();

  return DOM(
    { id: 'wcastle-menu', style: ['wcastle-menu--quest-bg', 'wcastle-menu--settings-shade', 'admin-match3', 'wseason-admin'] },
    DOM({ style: 'title-modal' }, DOM({ style: 'title-modal-text' }, 'Сезоны')),
    DOM(
      { style: ['castle-menu-items', 'admin-match3-scroll'] },
      DOM(
        { style: 'admin-match3-section' },
        DOM({ style: 'admin-match3-title' }, `Сезон ${season.id}`),
        DOM(
          { style: 'admin-match3-fields' },
          DOM({ tag: 'label', style: 'admin-match3-field' }, DOM({ tag: 'span', style: 'admin-match3-label' }, 'Начало сезона (бои считаются с этого дня)'), started),
          DOM({ tag: 'label', style: 'admin-match3-field' }, DOM({ tag: 'span', style: 'admin-match3-label' }, 'Примерный конец (для игроков, можно пусто)'), plannedEnd),
          DOM({ tag: 'label', style: 'admin-match3-field' }, DOM({ tag: 'span', style: 'admin-match3-label' }, 'Боёв за сезон для награды'), minGames),
          DOM(
            { tag: 'label', style: 'admin-match3-field' },
            DOM({ tag: 'span', style: 'admin-match3-label' }, 'Без награды и места, если основной и твинк были в одном бою — с даты (пусто — не проверять)'),
            twinFrom,
          ),
        ),
        DOM(
          { style: 'castle-menu-item-checkbox' },
          capHeroes,
          DOM({ tag: 'label', for: 'admin-season-cap' }, 'Рейтинг героев не выше рейтинга аккаунта после снижения'),
        ),
        DOM({ style: 'admin-match3-group' }, 'Ступени по рейтингу аккаунта (ступень — от «От» до следующей)'),
        tiersBox,
        DOM(
          { style: 'wseason-admin-row' },
          DOM({ tag: 'button', type: 'button', style: 'wtop-period-tab', event: ['click', () => {
            const last = tiers[tiers.length - 1];
            tiers.push({ from: last ? last.from + 100 : 1500, mode: 'cut', value: 50, crystal: 0, items: [] });
            drawTiers();
          }] }, '+ ступень'),
          DOM({ tag: 'button', type: 'button', style: 'wtop-period-tab', event: ['click', () => preset('pavel')] }, 'Вариант Павла'),
          DOM({ tag: 'button', type: 'button', style: 'wtop-period-tab', event: ['click', () => preset('fox')] }, 'Вариант Лисьей морды'),
        ),
        DOM(
          { style: 'admin-match3-hint' },
          'Награды — товары ярмарки (обычно снятые с продажи) и кристаллы; выдаются один раз и попадают в «Коллекцию». '
            + 'Рейтинг — визуальный, как у игроков. «Сезонное снижение»: слепок рейтинга, выдача наград, снижение, '
            + 'потолок рейтинга героев, затем открывается следующий сезон с теми же ступенями (товары-награды очищаются).',
        ),
      ),
      status,
      excludedBox,
      button('Сохранить', save),
      button('Предпросмотр', runPreview),
      applyButton,
      button(Lang.text('back'), back),
    ),
  );
}
