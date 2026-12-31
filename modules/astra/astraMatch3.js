// Astra играет в «Фарм талантов» — три в ряд (владелец 10.11: «научить видеть и играть в мини-игру,
// чтобы понимала, что и куда, и анимации, как будто играет»).
//
// Видит поле прямо из игры (game.js): фишка — элемент с id «x:y» и картинкой таланта, редкость —
// Game.rarity, разбиваемый фон — Game.background. Перебирает все обмены соседей и считает очки хода:
// сколько фишек соберётся, их редкость, длина ряда (4 и 5 — бонус), разбитый фон под ними.
// Каскады после падения не считает — это лучший ход «на глаз», как у человека.
// Ход делает тем же Game.move, что и перетаскивание игрока: подлетает, «берёт» фишку в ладони,
// переносит к соседней клетке. «Сыграй за меня» — ход за ходом, пока не скажут «хватит» или игрок
// сам не возьмётся за поле. В дуэли (живой соперник) не играет и не подсказывает — только болеет.

import { Lang } from '../lang.js';
import { Settings } from '../settings.js';
import { Game } from '../game.js';

const PHRASES = {
  ru: {
    m3_hint: ['Смотри сюда — вот хороший ход!', 'Я бы походила вот так.', 'Вот, попробуй эти две.'],
    m3_play: ['Смотри, как я умею!', 'Сейчас покажу класс!', 'Доверься мне!'],
    m3_stop: ['Всё, передаю поле тебе.', 'Хорошо, дальше сам!'],
    m3_good: ['Ого, вот это ход!', 'Красиво собрал!', 'Вот это комбинация!'],
    m3_mine: ['Ха, а вот так!', 'Ловко вышло!', 'Неплохо, правда?'],
    m3_nomove: ['Хм, хороших ходов не вижу…'],
    m3_duel: ['В дуэли играешь сам — я болею за тебя!'],
    // пока играет — рассказывает (владелец 10.11: «пока играет, пусть рассказывает истории и шутит»)
    m3_story: [
      'Знаешь, однажды я пыталась сосчитать все звёзды над замком. Сбилась на третьей сотне и уснула.',
      'Говорят, библиотекарь в замке когда-то спрятал в книгах талант. С тех пор я листаю каждую, которую вижу.',
      'Когда я только появилась в замке, я путала таверну с кузницей. Кузнец до сих пор смеётся.',
      'Однажды Крио заморозила фонтан, чтобы покататься. Кататься мы так и не научились, но было весело.',
      'Ночью замок совсем другой: огни зданий, тишина и только ветер шуршит в деревьях. Я люблю это время.',
      'Мне кажется, у каждого таланта есть характер. Вот этот, например, явно задира.',
      'Я как-то спросила у единорога, откуда он взялся. Он фыркнул и ушёл. Загадочный.',
      'Если бы я могла выйти в бой, я бы взяла самый яркий посох. Ну и плащ, конечно, чтобы красиво развевался.',
    ],
  },
  en: {
    m3_hint: ['Look here — a good move!', 'I would play it like this.', 'Try these two.'],
    m3_play: ['Watch what I can do!', 'Let me show you!', 'Trust me!'],
    m3_stop: ['Okay, the board is yours.', 'Fine, your turn now!'],
    m3_good: ['Wow, what a move!', 'Nicely done!', 'What a combo!'],
    m3_mine: ['Ha, like that!', 'Smooth!', 'Not bad, right?'],
    m3_nomove: ['Hmm, I do not see a good move…'],
    m3_duel: ['In a duel you play yourself — I am cheering for you!'],
    m3_story: [
      'Once I tried to count all the stars above the castle. I lost count somewhere past three hundred and fell asleep.',
      'They say the castle librarian once hid a talent in a book. Since then I flip through every one I see.',
      'When I first came to the castle, I mixed up the tavern and the forge. The smith still laughs about it.',
      'Once Cryo froze the fountain to go skating. We never learned to skate, but it was fun.',
      'At night the castle is different: building lights, silence, and only the wind in the trees. I love that time.',
      'I think every talent has a character. This one, for example, is clearly a troublemaker.',
      'I once asked the unicorn where it came from. It snorted and walked away. Mysterious.',
      'If I could go into battle, I would take the brightest staff. And a cloak, of course, to flutter nicely.',
    ],
  },
};

const HINT_IDLE_MS = 12000; // игрок задумался — подсказать самой (не чаще раза в 30 с)
const MOVE_GAP_MS = 900; // пауза между своими ходами

// ---------- чистая логика (тестируется без DOM) ----------
// grid[x][y] = id таланта (0/'' — пусто); rarity[id] = 1..4; bg[x][y] = слоёв фона (0 — нет)
export function matchesAfterSwap(grid, a, b) {
  const g = grid.map((row) => row.slice());
  [g[a[0]][a[1]], g[b[0]][b[1]]] = [g[b[0]][b[1]], g[a[0]][a[1]]];
  const X = g.length, Y = g[0]?.length || 0;
  const hit = new Set();
  const runs = [];
  for (let x = 0; x < X; x++) {
    for (let y = 0; y < Y; ) {
      let e = y + 1;
      while (e < Y && g[x][e] && g[x][e] === g[x][y]) e++;
      if (g[x][y] && e - y >= 3) { runs.push(e - y); for (let k = y; k < e; k++) hit.add(x + ':' + k); }
      y = e;
    }
  }
  for (let y = 0; y < Y; y++) {
    for (let x = 0; x < X; ) {
      let e = x + 1;
      while (e < X && g[e][y] && g[e][y] === g[x][y]) e++;
      if (g[x][y] && e - x >= 3) { runs.push(e - x); for (let k = x; k < e; k++) hit.add(k + ':' + y); }
      x = e;
    }
  }
  return { hit, runs, grid: g };
}
export function scoreMove(grid, a, b, rarity = {}, bg = null) {
  const { hit, runs, grid: g } = matchesAfterSwap(grid, a, b);
  if (!hit.size) return 0;
  let s = 0;
  for (const key of hit) {
    const [x, y] = key.split(':').map(Number);
    s += Number(rarity[g[x][y]]) || 1;
    if (bg?.[x]?.[y]) s += 1.5; // разбить фон — осколки
  }
  for (const r of runs) s += r >= 5 ? 6 : r === 4 ? 3 : 0;
  return s;
}
export function bestMove(grid, rarity = {}, bg = null) {
  let best = null;
  const X = grid.length, Y = grid[0]?.length || 0;
  for (let x = 0; x < X; x++) {
    for (let y = 0; y < Y; y++) {
      if (!grid[x][y]) continue;
      for (const [dx, dy] of [[0, 1], [1, 0]]) {
        const x2 = x + dx, y2 = y + dy;
        if (x2 >= X || y2 >= Y || !grid[x2][y2] || grid[x2][y2] === grid[x][y]) continue;
        const s = scoreMove(grid, [x, y], [x2, y2], rarity, bg);
        if (s > 0 && (!best || s > best.score)) best = { a: [x, y], b: [x2, y2], score: s };
      }
    }
  }
  return best;
}

export class AstraMatch3 {
  static A = null;
  static auto = null; // { token } — играет сама
  static token = 0;
  static lastHint = 0;
  static lastScore = 0;
  static lastPraise = 0;
  static marked = [];

  static t(key) {
    const lang = PHRASES[Lang.target] ? Lang.target : 'ru';
    return PHRASES[lang][key] ?? PHRASES.ru[key];
  }
  static phrase(group) {
    const A = AstraMatch3.A;
    const list = AstraMatch3.t(group) || [];
    const s = (A?.freshest ? A.freshest(list) : list[0]) || '';
    A?.remember?.(s);
    return s;
  }
  static attach(A) {
    AstraMatch3.A = A;
  }

  // поле «Фарма» на экране
  static active() {
    return Boolean(Game.field?.isConnected && Game.mode === 'farm');
  }
  static duel() {
    return Boolean(Game.field?.isConnected && Game.mode === 'duel');
  }
  static cell(x, y) {
    return document.getElementById(`${x}:${y}`);
  }
  // поле глазами Astra: id таланта в каждой клетке (по картинке фишки)
  static board() {
    const grid = [];
    for (let x = 0; x < Game.sizeX; x++) {
      grid.push([]);
      for (let y = 0; y < Game.sizeY; y++) {
        const el = AstraMatch3.cell(x, y);
        const m = /talents\/(-?\d+)\.webp/.exec(el?.style.backgroundImage || '');
        grid[x].push(m ? m[1] : '');
      }
    }
    return grid;
  }
  static best() {
    if (!AstraMatch3.active()) return null;
    return bestMove(AstraMatch3.board(), Game.rarity || {}, Game.background || null);
  }
  static movesLeft() {
    const m = /(\d+)\s*\((\d+)\)/.exec(Game.viewMoves?.innerText || '');
    return m ? Number(m[2]) - Number(m[1]) : 1;
  }

  // ---------- подсказка ----------
  static unmark() {
    for (const el of AstraMatch3.marked) el.classList.remove('astra-m3-hint');
    AstraMatch3.marked = [];
  }
  static hint(say = true) {
    const A = AstraMatch3.A;
    if (AstraMatch3.duel()) { A.gesture?.('m3-flag', 3000); A.say(AstraMatch3.phrase('m3_duel'), 'happy', [], 0, true); return true; }
    if (!AstraMatch3.active()) return false;
    const m = AstraMatch3.best();
    AstraMatch3.lastHint = Date.now();
    if (!m) { A.gesture?.('m3-shrug', 2500); if (say) A.say(AstraMatch3.phrase('m3_nomove'), 'thinking', [], 0, true); return true; }
    A.gesture?.('m3-point', 2600);
    AstraMatch3.unmark();
    AstraMatch3.marked = [AstraMatch3.cell(...m.a), AstraMatch3.cell(...m.b)].filter(Boolean);
    for (const el of AstraMatch3.marked) el.classList.add('astra-m3-hint');
    A.later(() => AstraMatch3.unmark(), 6000);
    if (say) A.say(AstraMatch3.phrase('m3_hint'), 'happy', [], 0, true);
    return true;
  }

  // ---------- играет сама ----------
  static playing() {
    return Boolean(AstraMatch3.auto);
  }
  static async play() {
    const A = AstraMatch3.A;
    if (AstraMatch3.duel()) { A.gesture?.('m3-flag', 3000); A.say(AstraMatch3.phrase('m3_duel'), 'happy', [], 0, true); return true; }
    if (!AstraMatch3.active() || AstraMatch3.auto) return AstraMatch3.active();
    const run = (AstraMatch3.auto = { token: ++AstraMatch3.token });
    A.say(AstraMatch3.phrase('m3_play'), 'proud', [], 2500, true);
    // игрок сам взялся за поле — она отдаёт ход
    const stopOnTouch = (e) => { if (e.isTrusted && Game.field?.contains(e.target)) AstraMatch3.stop(true); };
    document.addEventListener('pointerdown', stopOnTouch, true);
    await A.wait(1600);
    let made = 0;
    let next = 2; // первая история — после второго хода
    try {
      while (AstraMatch3.auto === run && AstraMatch3.active() && AstraMatch3.movesLeft() > 0) {
        // поле ещё сыплется после прошлого хода
        for (let i = 0; i < 40 && Game.blocked && AstraMatch3.auto === run; i++) await A.wait(150);
        if (AstraMatch3.auto !== run || Game.blocked) break;
        const m = AstraMatch3.best();
        if (!m) { A.gesture?.('m3-shrug', 2500); A.say(AstraMatch3.phrase('m3_nomove'), 'thinking', [], 0, true); break; }
        const before = Game.totalScore || 0;
        await AstraMatch3.carry(m, run);
        made++;
        if (AstraMatch3.auto !== run) break; // остановили, пока ходила — не хвалить себя после «передаю поле»
        if ((Game.totalScore || 0) - before >= 6 && Math.random() < 0.6) { A.gesture?.('m3-cheer', 1800); A.say(AstraMatch3.phrase('m3_mine'), 'proud', [], 2200, true); }
        // каждые 3–4 хода — история или шутка; пока рассказывает, играет медленнее, чтобы не тараторить
        else if (made >= next && !A.speaking()) {
          next = made + 3 + Math.floor(Math.random() * 2);
          const story = Math.random() < 0.6 || !A.t('joke')?.length;
          A.gesture?.('m3-story', 4000);
          A.say(story ? AstraMatch3.phrase('m3_story') : A.phrase('joke'), story ? 'happy' : 'wink', [], 0, true);
        }
        await A.wait(A.speaking() ? MOVE_GAP_MS * 2.5 : MOVE_GAP_MS);
      }
    } finally {
      document.removeEventListener('pointerdown', stopOnTouch, true);
      if (AstraMatch3.auto === run) AstraMatch3.auto = null;
      if (String(A.pose || '').startsWith('m3-')) A.endGesture?.(); // игровая поза — снять
      await A.flyHome?.(600);
    }
    return made > 0;
  }
  static stop(byPlayer = false) {
    if (!AstraMatch3.auto) return false;
    AstraMatch3.auto = null;
    AstraMatch3.A?.say(AstraMatch3.phrase('m3_stop'), 'happy', [], 0, true);
    return byPlayer || true;
  }

  // подлететь к фишке, взять её в ладони, перенести к соседней клетке и сделать ход
  static async carry(m, run) {
    const A = AstraMatch3.A;
    const e1 = AstraMatch3.cell(...m.a), e2 = AstraMatch3.cell(...m.b);
    if (!e1 || !e2) return;
    const r1 = e1.getBoundingClientRect(), r2 = e2.getBoundingClientRect();
    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!reduced && A.flyTo) {
      // присматривается, тянется к фишке, берёт в ладони, переносит, отпускает
      A.gesture?.(Math.random() < 0.5 ? 'm3-think' : 'm3-focus', 0);
      await A.wait(250);
      A.gesture?.('m3-reach', 0);
      await A.flyTo(r1.left + r1.width / 2, r1.top + r1.height / 2, 420);
      A.gesture?.('m3-hold', 0);
      // «берёт» фишку: копия иконки в ладонях, сама фишка слегка тускнеет
      const held = document.createElement('div');
      held.className = 'astra-m3-held';
      held.style.backgroundImage = e1.style.backgroundImage;
      held.style.width = held.style.height = Math.round(r1.width) + 'px';
      document.body.append(held);
      const place = () => { const h = A.hands(); held.style.transform = `translate(${Math.round(h.x - r1.width / 2)}px, ${Math.round(h.y - r1.height / 2)}px)`; };
      place();
      e1.style.opacity = '0.35';
      let raf = 0;
      const follow = () => { place(); raf = requestAnimationFrame(follow); };
      raf = requestAnimationFrame(follow);
      await A.flyTo(r2.left + r2.width / 2, r2.top + r2.height / 2, 380);
      cancelAnimationFrame(raf);
      held.remove();
      e1.style.opacity = '';
      A.gesture?.('m3-release', 700);
    }
    if (!AstraMatch3.active() || AstraMatch3.auto !== run || Game.blocked ||
        !Game.field.contains(e1) || !Game.field.contains(e2) || AstraMatch3.movesLeft() <= 0) return;
    try { await Game.move(e1, e2); } catch (e) { console.error('astra m3 move', e); }
  }

  // ---------- смотрит, как играешь (раз в секунду из AstraScene, пока открыта мини-игра) ----------
  static tick(now) {
    const A = AstraMatch3.A;
    if (!A) return;
    if (AstraMatch3.duel()) return;
    if (!AstraMatch3.active()) { AstraMatch3.unmark(); AstraMatch3.stop(); AstraMatch3.lastScore = 0; AstraMatch3.seen = false; return; }
    const score = Game.totalScore || 0;
    // только что открыли игру — запомнить счёт, а не принять его за ход игрока
    if (!AstraMatch3.seen) { AstraMatch3.seen = true; AstraMatch3.lastScore = score; return; }
    // хороший ход игрока (не её) — похвалить, не чаще раза в 20 с
    if (!AstraMatch3.auto && score - AstraMatch3.lastScore >= 8 && now - AstraMatch3.lastPraise > 20000 && !A.speaking()) {
      AstraMatch3.lastPraise = now;
      A.gesture?.('m3-cheer', 2000);
      A.say(AstraMatch3.phrase('m3_good'), 'surprised', [], 2500, true);
    }
    AstraMatch3.lastScore = score;
    // задумался — подсказать самой (настройка «Подсказки Astra по замку»)
    if (!AstraMatch3.auto && Settings.settings?.astraHints !== false && now - A.lastInput > HINT_IDLE_MS && now - AstraMatch3.lastHint > 30000 && !Game.blocked && !A.speaking()) {
      AstraMatch3.hint(true);
    }
  }
}
