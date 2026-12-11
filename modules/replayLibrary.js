import { DOM } from './dom.js';
import { Lang } from './lang.js';
import { NativeAPI } from './nativeApi.js';
import { PWGame } from './pwgame.js';
import { ReplayUpload } from './replayUpload.js';
import { readExeVersion } from './gameExeVersion.js';
import { inspectReplay } from './replayFile.js';
import { loadReplayArt, loadReplayPreview, previewToolMatches } from './replayPreview.js';
import { domAudioPresets } from './domAudioPresets.js';

const t = (key) => Lang.text(key);

async function listReplays(version) {
  const fs = NativeAPI.fileSystem;
  const path = NativeAPI.path;
  const oldProfile = NativeAPI.getOldGameUserDir();
  const dirs = new Set([ReplayUpload.replaysDir(), oldProfile && path.join(oldProfile, ...ReplayUpload.REPLAYS_SUBDIR)].filter(Boolean));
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

const SELECTED_MARKER_RADIUS = 17;

function fitMap(preview, hasArt, radius) {
  const [ox, oy, rx, ry, bx, by] = hasArt ? preview.corners : [0, 0, preview.width, 0, 0, preview.height];
  const ax = rx - ox;
  const ay = ry - oy;
  const cx = bx - ox;
  const cy = by - oy;
  const longestSide = Math.max(Math.hypot(ax, ay), Math.hypot(cx, cy));
  const edgeDistance = longestSide ? Math.abs(ax * cy - ay * cx) / (2 * longestSide) : 0;

  let farthestSquared = 0;
  preview.forEachHeroPosition((x, y) => {
    const u = x / preview.width - 0.5;
    const v = 0.5 - y / preview.height;
    const dx = ax * u + cx * v;
    const dy = ay * u + cy * v;
    farthestSquared = Math.max(farthestSquared, dx * dx + dy * dy);
  });

  // Cover the circle where possible. Use one scale for the whole replay and reserve room for the selection ring.
  const markerRoom = radius - SELECTED_MARKER_RADIUS - 5;
  const coverScale = edgeDistance > 0 ? radius / edgeDistance : 1;
  const markerScale = farthestSquared > 0 ? markerRoom / Math.sqrt(farthestSquared) : coverScale;
  const scale = Math.min(coverScale, markerScale);
  return {
    artRadius: Math.min(radius, edgeDistance * scale),
    transform: [ax * scale, ay * scale, cx * scale, cy * scale,
      radius - (ax + cx) * scale / 2, radius - (ay + cy) * scale / 2],
  };
}

function drawMap(canvas, preview, art, heroes, selected, framing) {
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  const { artRadius, transform } = framing;
  const [ax, ay, cx, cy, left, top] = transform;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, artRadius, 0, Math.PI * 2);
  ctx.clip();
  if (art.map) {
    ctx.setTransform(...transform);
    ctx.drawImage(art.map, 0, 0, 1, 1);
  } else {
    const w = ax;
    const h = cy;
    ctx.fillStyle = '#103538';
    ctx.fillRect(left, top, w, h);
    ctx.strokeStyle = '#31595c';
    ctx.lineWidth = 1;
    ctx.strokeRect(left, top, w, h);
    ctx.beginPath();
    for (let i = 1; i < 8; i++) {
      ctx.moveTo(left + w * i / 8, top);
      ctx.lineTo(left + w * i / 8, top + h);
      ctx.moveTo(left, top + h * i / 8);
      ctx.lineTo(left + w, top + h * i / 8);
    }
    ctx.stroke();
  }
  ctx.restore();

  const drawHero = (hero, index) => {
    if (!hero || !Number.isFinite(hero.x) || !Number.isFinite(hero.y)) return;
    const u = hero.x / preview.width;
    const v = 1 - hero.y / preview.height;
    const x = left + ax * u + cx * v;
    const y = top + ay * u + cy * v;
    const icon = art.icons[index];
    const color = teamColor(preview.heroes[index].team);
    const radius = selected === index ? SELECTED_MARKER_RADIUS : 14;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = !icon && hero.alive ? color : '#16282a';
    ctx.fill();
    if (icon) {
      ctx.save();
      ctx.clip();
      if (!hero.alive) {
        ctx.globalAlpha = 0.65;
        ctx.filter = 'grayscale(100%)';
      }
      ctx.drawImage(icon, x - radius, y - radius, radius * 2, radius * 2);
      ctx.restore();
    } else {
      ctx.fillStyle = hero.alive ? '#07171b' : '#fff';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(index + 1), x, y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
    if (selected === index) {
      ctx.beginPath();
      ctx.arc(x, y, radius + 3, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
  };
  heroes.forEach((hero, index) => { if (index !== selected) drawHero(hero, index); });
  drawHero(heroes[selected], selected);
}

function formatTime(ms) {
  const tenths = Math.floor(ms / 100);
  return [
    String(Math.floor(tenths / 6000)).padStart(2, '0'),
    String(Math.floor(tenths / 10) % 60).padStart(2, '0'),
  ].join(':') + '.' + (tenths % 10);
}

function timeline(preview, art) {
  const canvas = DOM({ tag: 'canvas', style: 'bs-replay-map', width: 512, height: 512 });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t('bsReplayMap'));
  const framing = fitMap(preview, Boolean(art.map), canvas.width / 2);
  const time = DOM({ tag: 'output', style: 'bs-replay-time' });
  const slider = DOM({
    tag: 'input', type: 'range', style: ['castle-menu-slider', 'bs-slider'],
    min: 0, max: preview.frameCount - 1, value: 0, step: 1,
  });
  slider.setAttribute('aria-label', t('bsReplayTimeline'));
  const previous = action('bsReplayPrevious', () => advance(-1));
  const next = action('bsReplayNext', () => advance(1));
  const cooldowns = DOM({ style: ['bs-replay-cooldowns', 'wtop-list-scroll'] });
  const seconds = new Intl.NumberFormat(Lang.target, { maximumFractionDigits: 2 });
  let selectedHero = 0;

  // GetTeamID() in replay previews uses Team1 (Dokts), then Team2 (Adornians).
  const teamColumns = ['dokts', 'adorians'].map((key) => {
    const label = t(key);
    return DOM({ style: 'bs-replay-team', role: 'group', ariaLabel: label },
      DOM({ tag: 'strong', style: 'bs-replay-team-name', ariaHidden: 'true' }, label));
  });
  const unassigned = DOM({ style: ['bs-replay-team', 'bs-replay-team-unassigned'] });
  const roster = DOM({ style: ['bs-replay-roster', 'wtop-list-scroll'] }, ...teamColumns);

  const heroButtons = preview.heroes.map((hero, index) => {
    const detail = DOM({ tag: 'span', style: 'bs-replay-hero-status' });
    const button = DOM({
      tag: 'button', type: 'button', style: 'bs-replay-hero',
      event: ['click', () => { selectedHero = index; render(); }],
    },
    DOM({ tag: 'span', style: 'bs-replay-hero-badge' }, art.icons[index]
      ? DOM({ tag: 'img', style: 'bs-replay-hero-icon', alt: '', src: art.icons[index].toDataURL() })
      : String(index + 1)),
    DOM({ tag: 'span', style: 'bs-replay-hero-name', title: hero.hero }, hero.player || hero.hero || t('bsReplayHero')),
    detail);
    button.style.setProperty('--replay-team', teamColor(hero.team));
    (teamColumns[hero.team] ?? unassigned).append(button);
    return { button, detail };
  });
  if (unassigned.childElementCount) roster.append(unassigned);

  function advance(delta) {
    slider.value = Number(slider.value) + delta;
    render();
  }

  function render() {
    const index = Number(slider.value);
    const frame = preview.frame(index);
    time.value = formatTime(frame.ms) + ' / ' + formatTime(preview.duration);
    slider.setAttribute('aria-valuetext', time.value);
    slider.style.setProperty('--fill-percentage', `${100 * index / (preview.frameCount - 1)}%`);
    previous.disabled = index === 0;
    next.disabled = index === preview.frameCount - 1;
    drawMap(canvas, preview, art, frame.heroes, selectedHero, framing);

    heroButtons.forEach(({ button, detail }, i) => {
      const hero = frame.heroes[i];
      button.setAttribute('aria-pressed', String(i === selectedHero));
      detail.textContent = !hero ? t('bsReplayNoData') : hero.alive ? t('bsReplayAlive') :
        hero.respawn == null ? t('bsReplayDead') :
          t('bsReplayRespawn').replace('{seconds}', seconds.format(hero.respawn));
      button.classList.toggle('is-dead', hero != null && !hero.alive);
    });

    const values = frame.heroes[selectedHero]?.cooldowns ?? [];
    const labels = values.flatMap((value, slot) => value > 0
      ? [DOM({ tag: 'li' }, t('bsReplayCooldown').replace('{level}', Math.floor(slot / preview.slots) + 1)
        .replace('{slot}', slot % preview.slots + 1).replace('{seconds}', seconds.format(value)))]
      : []);
    cooldowns.replaceChildren(
      DOM({ tag: 'strong' }, t('bsReplayCooldowns')),
      labels.length ? DOM({ tag: 'ul' }, ...labels) :
        note(values.some((value) => value != null) ? 'bsReplayReady' : 'bsReplayNoData'),
    );
  }

  slider.addEventListener('input', render);
  render();
  return DOM({ style: 'bs-replay-timeline' },
    DOM({ style: 'bs-replay-world' }, canvas,
      DOM({ style: 'bs-replay-info' },
        roster, cooldowns,
      ),
    ),
    DOM({ style: 'bs-replay-scrubber' }, previous, slider, next, time),
  );
}

export function buildReplayLibrary(play) {
  const page = DOM({ style: ['bs-page', 'bs-replays'] });
  if (!NativeAPI.status || NativeAPI.platform !== 'win32') {
    page.append(note('bsReplayWindows'));
    return page;
  }

  let replays = [];
  let canPreview = false;
  let busy = false;
  let controller;
  const summary = note();
  const status = note();
  const skipped = note();
  const details = DOM({ style: 'bs-replay-details' });
  const list = DOM({ tag: 'select', style: 'bs-replay-list', size: 4 });
  list.setAttribute('aria-label', t('bsCatReplays'));
  list.addEventListener('change', () => {
    details.replaceChildren();
    status.textContent = !canPreview ? t('bsReplayNoPreview') : '';
    updateActions();
  });

  const refresh = action('bsReplayRefresh', reload);
  const watch = action('bsReplayWatch', () => perform(async (record) => {
    await play(record.file);
  }));
  const preview = action('bsReplayPreview', () => perform(async (record) => {
    controller = new AbortController();
    details.replaceChildren();
    status.textContent = t('bsReplayGenerating');
    const result = await loadReplayPreview(record.file, controller.signal);
    const art = await loadReplayArt(result);
    if (!page.isConnected || controller.signal.aborted) return;
    details.replaceChildren(timeline(result, art));
    status.textContent = art.map ? '' : t('bsReplayMapFallback');
  }));
  const cancel = action('bsReplayCancel', () => {
    controller?.abort();
    updateActions();
  });
  const picked = () => replays[list.selectedIndex];

  function updateActions() {
    refresh.disabled = busy;
    watch.disabled = busy || !picked();
    preview.disabled = busy || !picked() || !canPreview;
    list.disabled = busy || !replays.length;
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

  async function reload() {
    if (busy) return;
    const selected = picked()?.file;
    busy = true;
    updateActions();
    status.textContent = '';
    summary.textContent = t('bsReplayLoading');
    try {
      const version = await readExeVersion(NativeAPI.fileSystem, PWGame.PATH, true);
      const found = version ? await listReplays(version) : { files: [], damaged: 0, incompatible: 0 };
      canPreview = await previewToolMatches(version);
      replays = found.files;
      list.replaceChildren(...replays.map(({ name, time, file }) =>
        DOM({ tag: 'option', title: file }, new Date(time).toLocaleString(Lang.target) + ' · ' + name),
      ));
      list.selectedIndex = replays.length ? Math.max(0, replays.findIndex(({ file }) => file === selected)) : -1;
      list.hidden = !replays.length;
      summary.textContent = version
        ? t(replays.length ? 'bsReplayVersion' : 'bsReplayEmpty').replace('{version}', version)
        : t('bsReplayClientMissing');
      skipped.textContent = [
        found.incompatible && t('bsReplaySkippedVersions').replace('{count}', found.incompatible),
        found.damaged && t('bsReplaySkippedDamaged').replace('{count}', found.damaged),
        found.unreadable && t('bsReplayReadFailed'),
      ].filter(Boolean).join(' · ');
      details.replaceChildren();
      status.textContent = replays.length && !canPreview ? t('bsReplayNoPreview') : '';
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

  page.cancelPreview = () => controller?.abort();
  page.append(summary, list, skipped, DOM({ style: 'bs-replay-actions' }, refresh, watch, preview, cancel), status, details);
  reload();
  return page;
}
