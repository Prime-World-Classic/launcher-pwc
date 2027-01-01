import { App } from './app.js';
import { archiveDir } from './replayDownload.js';
import { TrainingBots } from './trainingBots.js';
import { replayTeams, replaySearch } from './replaySearch.js';
import { DOM } from './dom.js';
import { Lang } from './lang.js';
import { NativeAPI } from './nativeApi.js';
import { PWGame } from './pwgame.js';
import { ReplayUpload } from './replayUpload.js';
import { readExeVersion } from './gameExeVersion.js';
import { inspectReplay } from './replayFile.js';
import { loadReplayArt, replayRoster } from './replayPreview.js';
import { replayModeKey, lastOrderAt, readReplayPreview, ReplayFormatError } from './replayParser.js';
import { domAudioPresets } from './domAudioPresets.js';

const t = (key) => Lang.text(key);

async function listReplays(version, archive) {
  const fs = NativeAPI.fileSystem;
  const path = NativeAPI.path;
  const oldProfile = NativeAPI.getOldGameUserDir();
  const folders = archive ? [archiveDir()] : [
    ReplayUpload.replaysDir(), oldProfile && path.join(oldProfile, ...ReplayUpload.REPLAYS_SUBDIR),
  ];
  const dirs = new Set(folders.filter(Boolean));
  const files = [];
  let damaged = 0;
  let incompatible = 0;
  let unreadable = false;

  for (const dir of dirs) {
    let entries;
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (error.code !== 'ENOENT') unreadable = true;
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile() || !/\.pwrp$/i.test(entry.name)) continue;
      const file = path.resolve(dir, entry.name);
      const record = await inspectReplay(fs, file).catch(() => null);
      if (!record || record.damaged) damaged++;
      else if (record.version !== version) incompatible++;
      else files.push({ file, name: entry.name, time: record.mtimeMs });
    }
  }
  files.sort((a, b) => b.time - a.time || a.name.localeCompare(b.name));
  return { files, damaged, incompatible, unreadable };
}

function action(key, handler) {
  return DOM({
    tag: 'button', type: 'button', style: ['castle-menu-item-button', 'bs-button'],
    domaudio: domAudioPresets.bigButton, event: ['click', handler],
  }, t(key));
}

function note(key) {
  const element = DOM({ style: 'bs-replay-note' }, key ? t(key) : '');
  element.setAttribute('role', 'status');
  return element;
}

function teamColor(team) {
  return ['#72d8ff', '#ff9777'][team] || '#ffe2a7';
}

const MARKER_SIZE = 15;
const ORDER_LABELS = {
  move: 'bsReplayMove',
  combatMove: 'bsReplayCombatMove',
  stop: 'bsReplayStop',
  hold: 'bsReplayHold',
};

function hasTarget(order) {
  return order?.x !== undefined;
}

function fitMap(preview, map, radius) {
  let minX = 0;
  let minY = 0;
  let maxX = map?.width ?? 1;
  let maxY = map?.height ?? 1;
  if (!map) {
    // Without terrain, keep the same scale for all times on the coordinate diagram.
    for (const orders of preview.orders) {
      for (const order of orders) {
        if (!hasTarget(order)) continue;
        minX = Math.min(minX, order.x);
        minY = Math.min(minY, order.y);
        maxX = Math.max(maxX, order.x);
        maxY = Math.max(maxY, order.y);
      }
    }
  }
  const u = (x) => (x - minX) / (maxX - minX) - 0.5;
  const v = (y) => 0.5 - (y - minY) / (maxY - minY);
  let farthest = 0;
  for (const orders of preview.orders) {
    for (const order of orders) {
      if (!hasTarget(order) || order.x < minX || order.x > maxX || order.y < minY || order.y > maxY) continue;
      farthest = Math.max(farthest, u(order.x) ** 2 + v(order.y) ** 2);
    }
  }
  const size = farthest > 0 ? Math.min(2 * radius, (radius - MARKER_SIZE - 5) / Math.sqrt(farthest)) : 2 * radius;
  const project = (order) => {
    if (order.x < minX || order.x > maxX || order.y < minY || order.y > maxY) return null;
    return [radius + size * u(order.x), radius + size * v(order.y)];
  };
  return { size, project };
}

function drawMap(canvas, map, heroes, orders, selected, framing) {
  const ctx = canvas.getContext('2d');
  const radius = canvas.width / 2;
  const { size, project } = framing;
  const left = radius - size / 2;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.beginPath();
  ctx.arc(radius, radius, size / 2, 0, Math.PI * 2);
  ctx.clip();
  if (map?.map) {
    ctx.drawImage(map.map, left, left, size, size);
  } else {
    ctx.fillStyle = '#103538';
    ctx.fillRect(left, left, size, size);
    ctx.strokeStyle = '#31595c';
    ctx.beginPath();
    for (let i = 1; i < 8; i++) {
      const line = left + size * i / 8;
      ctx.moveTo(line, left);
      ctx.lineTo(line, left + size);
      ctx.moveTo(left, line);
      ctx.lineTo(left + size, line);
    }
    ctx.stroke();
  }
  ctx.restore();

  function drawTarget(index) {
    const order = orders[index];
    if (!hasTarget(order)) return;
    const point = project(order);
    if (!point) return;
    const [x, y] = point;
    const color = teamColor(heroes[index].team);
    const size = selected === index ? MARKER_SIZE : MARKER_SIZE - 3;
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size, y);
    ctx.closePath();
    ctx.fillStyle = '#07171b';
    ctx.fill();
    ctx.strokeStyle = selected === index ? '#fff' : color;
    ctx.lineWidth = selected === index ? 3 : 2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(index + 1), x, y);
  }

  orders.forEach((_, index) => { if (index !== selected) drawTarget(index); });
  drawTarget(selected);
}

function formatTime(ms) {
  const tenths = Math.floor(ms / 100);
  return [
    String(Math.floor(tenths / 600)).padStart(2, '0'),
    String(Math.floor(tenths / 10) % 60).padStart(2, '0'),
  ].join(':') + '.' + (tenths % 10);
}

function timeline(preview) {
  const heroes = replayRoster(preview);
  const canvas = DOM({ tag: 'canvas', style: 'bs-replay-map', width: 512, height: 512 });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t('bsReplayDiagram'));
  let map;
  let framing = fitMap(preview, map, canvas.width / 2);
  const time = DOM({ tag: 'output', style: 'bs-replay-time' });
  const lastStep = preview.stepCount - 1;
  const slider = DOM({
    tag: 'input', type: 'range', style: ['castle-menu-slider', 'bs-slider'],
    min: 0, max: lastStep, value: 0, step: 1,
  });
  slider.setAttribute('aria-label', t('bsReplayTimeline'));
  const previous = action('bsReplayPrevious', () => advance(-1));
  const next = action('bsReplayNext', () => advance(1));
  const selectedOrder = DOM({ style: 'bs-replay-note' });
  const legend = DOM({ style: 'bs-replay-note' }, t('bsReplayOrderLegend'));
  const number = new Intl.NumberFormat(Lang.target, { maximumFractionDigits: 1 });
  let selectedHero = Math.max(0, heroes.findIndex((hero) => hero.clientId != null));

  // LobbyPvx::ETeam assigns Team1 to Dokts and Team2 to Adornians.
  const teamColumns = ['dokts', 'adorians'].map((key) => {
    const label = t(key);
    return DOM({ style: 'bs-replay-team', role: 'group', ariaLabel: label },
      DOM({ tag: 'strong', style: 'bs-replay-team-name', ariaHidden: 'true' }, label));
  });
  const unassigned = DOM({ style: ['bs-replay-team', 'bs-replay-team-unassigned'] });
  const roster = DOM({ style: ['bs-replay-roster', 'wtop-list-scroll'] }, ...teamColumns);

  const heroButtons = heroes.map((hero, index) => {
    const detail = DOM({ tag: 'span', style: 'bs-replay-hero-status' });
    const badge = DOM({ tag: 'span', style: 'bs-replay-hero-badge', ariaHidden: 'true' }, String(index + 1));
    const name = DOM({ tag: 'span', style: 'bs-replay-hero-name' }, hero.player || hero.hero || t('bsReplayHero'));
    name.title = name.textContent;
    const button = DOM({
      tag: 'button', type: 'button', style: 'bs-replay-hero',
      event: ['click', () => { selectedHero = index; render(); }],
    }, badge, name, detail);
    button.style.setProperty('--replay-team', teamColor(hero.team));
    (teamColumns[hero.team] ?? unassigned).append(button);
    return { button, detail, badge, name };
  });
  if (unassigned.childElementCount) roster.append(unassigned);

  function advance(delta) {
    slider.value = Number(slider.value) + delta;
    render();
  }

  function render() {
    const step = Number(slider.value);
    const orders = preview.orders.map((events) => lastOrderAt(events, step));
    time.value = formatTime(step * preview.stepMs) + ' / ' + formatTime(lastStep * preview.stepMs);
    slider.setAttribute('aria-valuetext', time.value);
    slider.style.setProperty('--fill-percentage', 100 * step / lastStep + '%');
    previous.disabled = step === 0;
    next.disabled = step === lastStep;
    drawMap(canvas, map, heroes, orders, selectedHero, framing);

    heroButtons.forEach(({ button, detail }, i) => {
      const order = orders[i];
      button.setAttribute('aria-pressed', String(i === selectedHero));
      detail.textContent = order
        ? String(i + 1) + ' · ' + t(ORDER_LABELS[order.kind]) + ' · ' + formatTime(order.step * preview.stepMs)
        : t(heroes[i].bot ? 'bsReplayBot' : 'bsReplayNoOrders');
    });

    const order = orders[selectedHero];
    selectedOrder.textContent = hasTarget(order)
      ? t('bsReplayOrderTarget').replace('{id}', order.objectId).replace('{x}', number.format(order.x)).replace('{y}', number.format(order.y))
      : '';
  }

  slider.addEventListener('input', render);
  render();
  const element = DOM({ style: 'bs-replay-timeline' },
    preview.name ? DOM({ tag: 'strong', style: 'bs-replay-match' }, preview.name) : '',
    DOM({ style: 'bs-replay-world' }, canvas,
      DOM({ style: 'bs-replay-info' }, roster, selectedOrder),
    ),
    legend,
    DOM({ style: 'bs-replay-scrubber' }, previous, slider, next, time),
    preview.finished ? '' : note('bsReplayNoFinish'),
  );
  function setMap(value) {
    map = value;
    framing = fitMap(preview, map, canvas.width / 2);
    canvas.setAttribute('aria-label', t(map?.map ? 'bsReplayMap' : 'bsReplayDiagram'));
    render();
  }
  function setHero({ index, art }) {
    if (!art) return;
    const { name, badge } = heroButtons[index];
    const { name: heroName, icon } = art;
    if (heroName) {
      name.title = heroes[index].player ? heroes[index].player + ' · ' + heroName : heroName;
      name.textContent = heroes[index].player || heroName;
    }
    if (icon) badge.replaceChildren(DOM({ tag: 'img', style: 'bs-replay-hero-icon', alt: '', src: icon.toDataURL() }));
  }
  return { element, heroes, setMap, setHero };
}


export function buildReplayLibrary(play) {
  const page = DOM({ style: ['bs-page', 'bs-replays'] });
  if (!NativeAPI.status || NativeAPI.platform !== 'win32') {
    page.append(note('bsReplayWindows'));
    return page;
  }

  let archive = false;
  let replays = [];
  let busy = false;
  let controller;
  const summary = note();
  const status = note();
  const skipped = note();
  const details = DOM({ style: 'bs-replay-details' });
  const list = DOM({ style: ['bs-archive', 'bs-local-replays'], role: 'group', ariaLabel: t('bsCatReplays') });
  let selectedIndex = -1;
  let reader;
  let observer;

  function select(index) {
    list.children[selectedIndex]?.setAttribute('aria-pressed', 'false');
    selectedIndex = index;
    list.children[index]?.setAttribute('aria-pressed', 'true');
    details.replaceChildren();
    status.textContent = '';
    updateActions();
  }

  function renderRecords(version, selected) {
    observer?.disconnect();
    reader?.abort();
    reader = new AbortController();
    const { signal } = reader;
    // Читаем только видимые записи, по одной. При прокрутке не держим файлы в памяти.
    let pending = Promise.resolve();
    const names = TrainingBots.loadPersistentIds().catch(() => []);
    async function describe(button) {
      if (signal.aborted || !button.isConnected) return;
      const record = replays[Number(button.dataset.index)];
      try {
        const info = await readReplayPreview(NativeAPI.fileSystem, record.file, version, signal, true);
        const ids = await names;
        if (signal.aborted) return;
        const players = replayRoster(info).map(h => ({
          nickname: h.player || (h.bot ? t('bsReplayBot') : ''), team: h.team,
          heroId: ids.indexOf(h.hero) + 1, hero: h.hero || t('bsReplayHero'),
        }));
        const mode = replayModeKey(info);
        const duration = formatTime((info.stepCount - 1) * info.stepMs).split('.')[0];
        button.firstChild.append(' · ' + (mode ? t(mode) : info.name || '—') + ' · ⏱ ' + duration);
        button.lastChild.replaceWith(replayTeams(players));
        if (!info.finished) button.append(note('bsReplayPartial'));
      } catch {
        if (!signal.aborted) button.lastChild.textContent = t('bsReplayReadFailed');
      }
    }
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting || signal.aborted) continue;
        observer.unobserve(entry.target);
        pending = pending.then(() => describe(entry.target));
      }
    }, { root: list, rootMargin: '150px' });
    list.replaceChildren(...replays.map(({ file, time }, index) => {
      const button = DOM({
        tag: 'button', type: 'button', title: file, style: 'bs-archive-match', data: { index },
        event: ['click', () => select(index)],
      }, DOM({ tag: 'strong' }, new Date(time).toLocaleString(Lang.target)), note('bsReplayReading'));
      button.setAttribute('aria-pressed', 'false');
      observer.observe(button);
      return button;
    }));
    select(replays.length ? Math.max(0, replays.findIndex(r => r.file === selected)) : -1);
    list.hidden = !replays.length;
    list.scrollTop = list.children[selectedIndex]?.offsetTop || 0;
  }

  const local = action('bsReplayLocal', () => switchLibrary(false));
  const downloaded = action('bsReplayDownloaded', () => switchLibrary(true));
  const sources = DOM({ style: 'bs-replay-actions' }, local, downloaded);
  sources.hidden = true;

  function switchLibrary(value, record) {
    archive = value;
    local.setAttribute('aria-pressed', String(!value));
    downloaded.setAttribute('aria-pressed', String(value));
    return reload(record);
  }

  const refresh = action('bsReplayRefresh', () => reload());
  const watch = action('bsReplayWatch', () => perform(async (record) => {
    await play(record.file);
  }));
  const preview = action('bsReplayPreview', () => perform(async (record) => {
    controller = new AbortController();
    const { signal } = controller;
    details.replaceChildren();
    status.textContent = t('bsReplayReading');
    const fs = NativeAPI.fileSystem;
    const version = await readExeVersion(fs, PWGame.PATH, true);
    if (!version) throw new Error(t('bsReplayClientMissing'));

    let result;
    try {
      result = await readReplayPreview(fs, record.file, version, signal);
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof ReplayFormatError && error.code === 'version') throw new Error(t('bsReplayIncompatible'));
      console.warn('replay preview:', error);
      throw new Error(t('bsReplayDamaged'));
    }
    if (!page.isConnected || signal.aborted) return;
    const { element, heroes, setMap, setHero } = timeline(result);
    details.replaceChildren(element);
    status.textContent = '';

    // Show the parsed recording immediately, then add optional assets when they are ready.
    const connected = (apply) => (value) => { if (element.isConnected) apply(value); };
    loadReplayArt(result, heroes, connected(setMap), connected(setHero)).catch((error) => {
      console.warn('replay preview assets:', error);
    });
  }));
  const cancel = action('bsReplayCancel', () => {
    controller?.abort();
    updateActions();
  });
  const picked = () => replays[selectedIndex];

  function updateActions() {
    local.disabled = downloaded.disabled = refresh.disabled = busy;
    watch.disabled = busy || !picked();
    preview.disabled = busy || !picked();
    list.inert = busy;
    cancel.hidden = !controller;
    cancel.disabled = controller?.signal.aborted ?? true;
  }

  async function perform(run) {
    const record = picked();
    if (busy || !record) return;
    busy = true;
    status.textContent = '';
    const process = run(record);
    updateActions();
    try {
      await process;
    } catch (error) {
      status.textContent = error.name === 'AbortError' ? '' : error.message || t('bsReplayOpenFailed');
    } finally {
      controller = undefined;
      busy = false;
      updateActions();
    }
  }

  async function reload(saved) {
    if (busy) return false;
    const selected = saved?.file || picked()?.file;
    busy = true;
    updateActions();
    status.textContent = '';
    summary.textContent = t('bsReplayLoading');
    try {
      const version = await readExeVersion(NativeAPI.fileSystem, PWGame.PATH, true);
      const found = version ? await listReplays(version, archive) : { files: [], damaged: 0, incompatible: 0 };
      replays = found.files;
      renderRecords(version, selected);
      summary.textContent = version
        ? t(replays.length ? 'bsReplayVersion' : 'bsReplayEmpty').replace('{version}', version)
        : t('bsReplayClientMissing');
      skipped.textContent = [
        found.incompatible && t('bsReplaySkippedVersions').replace('{count}', found.incompatible),
        found.damaged && t('bsReplaySkippedDamaged').replace('{count}', found.damaged),
        found.unreadable && t('bsReplayReadFailed'),
      ].filter(Boolean).join(' · ');
      details.replaceChildren();
      return saved && version ? saved.version === version : null;
    } catch (error) {
      console.warn('replay library:', error);
      replays = [];
      list.replaceChildren();
      list.hidden = true;
      details.replaceChildren();
      skipped.textContent = '';
      summary.textContent = t('bsReplayReadFailed');
    } finally {
      busy = false;
      updateActions();
    }
  }

  page.cancelPreview = () => {
    controller?.abort();
    reader?.abort();
    observer?.disconnect();
  };
  page.append(sources, summary, list, skipped, DOM({ style: 'bs-replay-actions' }, refresh, watch, preview, cancel), status, details);
  const loading = switchLibrary(false);
  App.api?.request('replay', 'access', {}).then(async rights => {
    if (!rights?.allowed) return;
    await loading;
    sources.hidden = false;
    page.prepend(replaySearch(action, async record => {
      if (busy) return null;
      return switchLibrary(true, record);
    }));
  }).catch(() => {}); // Старый сервер поддерживает только локальную библиотеку.
  return page;
}
