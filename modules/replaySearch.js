import { App } from './app.js';
import { DOM } from './dom.js';
import { Lang } from './lang.js';
import { downloadReplay } from './replayDownload.js';

export function replayTeams(players, id) {
  const teams = [...new Set(players.map(p => p.team))].sort((a, b) => a - b).map(team => {
    const column = DOM({});
    for (const p of players.filter(p => p.team === team)) {
      const name = p.heroId && Lang.heroName(p.heroId);
      const hero = name && name !== 'hero_' + p.heroId + '_name' ? name : p.hero;
      const label = p.nickname ? p.nickname + ' · ' + hero : hero;
      column.append(DOM({ tag: id && p.id === id ? 'strong' : 'div' }, label));
    }
    return column;
  });
  return DOM({ style: 'bs-archive-teams' }, ...teams);
}

export function replaySearch(action, onSaved) {
  const t = key => Lang.text(key);
  const input = DOM({ tag: 'input', type: 'text', style: 'bs-replay-list', maxLength: 64,
    placeholder: t('bsReplayQuery'), ariaLabel: t('bsReplayQuery') });
  const search = action('bsReplaySearch', find);
  const results = DOM({ style: 'bs-archive' });
  const status = DOM({ style: 'bs-replay-note', role: 'status' });
  const close = action('bsReplayClear', () => {
    results.replaceChildren();
    status.textContent = '';
    close.hidden = true;
    input.value = '';
  });
  close.hidden = true;
  input.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Enter' && !event.isComposing) find();
  });

  function lock(value) {
    input.disabled = search.disabled = close.disabled = value;
    for (const button of results.querySelectorAll('button')) button.disabled = value;
  }

  function card(match, id) {
    const state = DOM({ style: 'bs-replay-note', role: 'status' });
    const save = action('bsReplayDownload', async () => {
      lock(true);
      state.textContent = t('bsReplayWorking');
      try {
        const record = await downloadReplay(match.key);
        const compatible = await onSaved(record);
        state.textContent = t('bsReplaySaved') + (compatible !== false ? '' : ' ' + t('bsReplayIncompatible'));
      } catch {
        state.textContent = t('bsReplayArchiveError');
      } finally {
        lock(false);
      }
    });
    const mode = match.mode === 6 ? t('gm8') : match.mode <= 5 ? t('gm' + (match.mode + 1)) : '#' + match.mode;
    return DOM({ style: 'bs-archive-match' },
      DOM({ style: 'bs-replay-actions' }, DOM({ tag: 'strong' }, match.date + ' · ' + mode + ' · ⏱ ' + match.duration),
        'v' + match.version + (match.line === 'mmtest' ? ' test' : ''), save),
      state, replayTeams(match.players, id));
  }

  async function find() {
    const query = input.value.trim();
    if (search.disabled || !query) return;
    lock(true);
    results.replaceChildren();
    status.textContent = t('bsReplayWorking');
    close.hidden = false;
    try {
      const { player, matches, missing, invalid } = await App.api.request('replay', 'search', { query });
      if (!player) {
        status.textContent = t(missing || invalid ? 'bsReplayNotFound' : 'bsReplayArchiveError');
        return;
      }
      results.append(...matches.map(match => card(match, player.id)));
      results.scrollTop = 0;
      status.textContent = player.nickname + ' #' + player.id + ' · ' + (matches.length || t('bsReplayNoArchive'));
    } catch {
      status.textContent = t('bsReplayArchiveError');
    } finally {
      lock(false);
    }
  }

  return DOM({ style: ['bs-page', 'bs-replays'] }, DOM({ style: 'bs-replay-actions' }, input, search, close), status, results);
}
