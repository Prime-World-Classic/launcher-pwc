// Astra ходит по замку в полный рост (владелец 10.11, вариант «А»: в углу — портрет по пояс со всеми
// эмоциями, по замку — фигура в полный рост; кадры — pw-audit/Astra/astra-movement, выровнены по росту
// стойки и уменьшены до 384×512: content/img/astra/full/).
//
// Ходьба: 6 кадров к зрителю (walk-front, идёт вправо-вниз) и 6 от зрителя (walk-back, вправо-вверх),
// 8 кадров в секунду; влево — те же кадры зеркально. Чем выше на экране (дальше от камеры), тем мельче.
// Цель — точка на экране, пересчитывается каждый кадр: камеру двигают — здание «уезжает», она идёт за ним.
// Двигается весь .astra-c (transform, как полёт flyTo) — пузырь реплики идёт вместе с ней.
// Настройка: astraWalk (вкладка «Astra» → «Ходит по замку»).

import { Settings } from '../settings.js';
import { Castle } from '../castle.js';
import { AstraOutfit } from './astraOutfit.js';

const FPS = 8;
const FEET = 40 / 1024; // ступни — в 40 px от низа кадра 1024
export const FULL_POSES = ['idle', 'blink', 'talk', 'wave', 'look-up-back', 'point-up', 'cheer', 'surprised', 'love', 'bored', 'sit', 'sleep', 'pet', 'cast',
  // второй лист (владелец 10.11, pw-audit/Astra/Аниме_спрайтшит…): гладит, садится/спит, прыжок, показывает
  'pet-1', 'pet-2', 'pet-3', 'pet-4', 'pet-bye', 'pet-end', 'sit-down', 'yawn', 'doze', 'sleep-a', 'sleep-b',
  'jump-1', 'jump-2', 'jump-3', 'point-talk', 'point-back', 'stretch'];

const rnd = (a, b) => a + Math.random() * (b - a);
const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export class AstraWalk {
  static A = null;
  static img = null;
  static run = null; // текущая прогулка: { token, raf }
  static token = 0;

  static on() {
    return Settings.settings?.astraWalk !== false && !reduced();
  }
  static attach(A) {
    AstraWalk.A = A;
    AstraWalk.run = null;
    // два слоя фигуры: следующий кадр проявляется поверх текущего (frame), без рывка подменой src
    const mk = () => {
      const i = document.createElement('img');
      i.className = 'astra-c__full';
      i.alt = '';
      i.draggable = false;
      A.parts.body.append(i);
      return i;
    };
    AstraWalk.back = mk();
    const img = mk();
    img.classList.add('is-on');
    AstraWalk.img = img;
    // кадры заранее, чтобы шаг не мигал
    for (const n of [...[1, 2, 3, 4, 5, 6].flatMap((i) => [`walk-front-${i}`, `walk-back-${i}`]), ...FULL_POSES]) new Image().src = AstraOutfit.src('full/' + n);
  }
  static back = null; // задний слой фигуры (frame)
  static frameSeq = 0;
  static walking() {
    return Boolean(AstraWalk.run);
  }

  // ---------- вид ----------
  // blend — мс проявления нового кадра: шаг — коротко (кадр всего 125 мс), позы и медленные циклы — дольше
  static frame(name, mirror = false, blend = 160) {
    const img = AstraWalk.img;
    if (!img) return;
    AstraWalk.cur = name;
    const body = AstraWalk.A?.parts.body;
    body?.style.setProperty('--astra-mirror', mirror ? '-1' : '1'); // на теле: зонт за ней берёт те же значения
    const src = AstraOutfit.src('full/' + name);
    if (img.src.endsWith(src)) return;
    const back = AstraWalk.back;
    if (!back || reduced() || !img.src) {
      img.src = src;
      return;
    }
    body?.style.setProperty('--astra-blend', Math.max(0, blend) + 'ms');
    const seq = (AstraWalk.frameSeq = (AstraWalk.frameSeq || 0) + 1);
    back.src = src;
    const swap = () => {
      if (AstraWalk.frameSeq !== seq) return; // уже просили другой кадр
      back.classList.add('is-on');
      img.classList.remove('is-on');
      AstraWalk.img = back;
      AstraWalk.back = img;
    };
    // кадры загружены заранее (attach), decode почти мгновенный; не дождались — меняем как есть
    (back.decode ? back.decode() : Promise.resolve()).then(swap, swap);
  }
  static refresh() {
    if (!AstraWalk.img || !AstraWalk.cur) return;
    AstraWalk.img.src = AstraOutfit.src('full/' + AstraWalk.cur);
    if (AstraWalk.back) AstraWalk.back.removeAttribute('src');
  }
  // в полный рост (true) или обратно портрет по пояс
  static full(on) {
    const root = AstraWalk.A?.root;
    if (!root) return;
    root.classList.toggle('is-full', on);
  }
  // перспектива: у верхнего края экрана — 70%, у нижнего — 100%
  static depth(y) {
    const t = Math.max(0, Math.min(1, y / innerHeight));
    return 0.7 + 0.3 * t;
  }
  static setDepth(y) {
    AstraWalk.A?.parts.body.style.setProperty('--astra-depth', AstraWalk.depth(y).toFixed(3));
  }

  // где сейчас ступни (CSS px) и сдвиг .astra-c
  static feet() {
    const r = AstraWalk.A.parts.body.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.bottom - r.height * FEET };
  }
  static place(dx, dy) {
    const A = AstraWalk.A;
    const f = (A.fly ||= { x: 0, y: 0 });
    f.x += dx;
    f.y += dy;
    A.root.classList.add('is-flying');
    A.root.style.transition = 'none';
    A.root.style.transform = `translate(${Math.round(f.x)}px, ${Math.round(f.y)}px)`;
  }

  // ---------- прогулка ----------
  // Дойти до точки target() → [x, y] (CSS px). true — дошла; false — прервали.
  static walkTo(target, fast = 1) {
    const A = AstraWalk.A;
    if (!A?.root || !AstraWalk.img) return Promise.resolve(false);
    AstraWalk.stop();
    AstraWalk.unloop();
    const token = ++AstraWalk.token;
    A.dropGesture?.();
    AstraWalk.full(true);
    return new Promise((done) => {
      const run = (AstraWalk.run = { token, raf: 0, done });
      let last = performance.now();
      let t = 0;
      const step = (now) => {
        if (AstraWalk.run !== run || !A.root) { done(false); return; }
        // rAF может дать отметку раньше performance.now() на старте — без отрицательного шага (был кадр walk-*-0)
        const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
        last = now;
        t += dt;
        let to;
        try { to = target(); } catch { to = null; }
        if (!to || !Number.isFinite(to[0]) || !Number.isFinite(to[1])) { AstraWalk.run = null; done(false); return; }
        const p = AstraWalk.feet();
        const dx = to[0] - p.x, dy = to[1] - p.y;
        const dist = Math.hypot(dx, dy);
        // скорость — примерно её рост за секунду (цикл из 6 кадров при 8 к/с ≈ один шаг левой и правой),
        // вдали — меньше, как и она сама
        const speed = A.parts.body.getBoundingClientRect().height * 0.85 * AstraWalk.depth(p.y) * fast;
        if (dist < 4) {
          AstraWalk.run = null;
          AstraWalk.frame('idle', dx < 0);
          done(true);
          return;
        }
        const k = Math.min(1, (speed * dt) / dist);
        AstraWalk.place(dx * k, dy * k);
        AstraWalk.setDepth(p.y + dy * k);
        // от зрителя (вверх) — кадры со спины; влево — зеркально
        const side = dy < -Math.abs(dx) * 0.25 ? 'back' : 'front';
        const c = t * FPS * Math.sqrt(fast); // фаза цикла в кадрах: 6 кадров = шаг левой и правой
        const n = (Math.floor(c) % 6) + 1;
        AstraWalk.frame(`walk-${side}-${n}`, dx < 0, 70);
        // покачивание плавное, каждый кадр экрана: выше всего в середине «проходящих» кадров (2 и 5)
        const bob = -1.2 * Math.sin((Math.PI * c) / 3) ** 2;
        AstraWalk.A?.parts.body.style.setProperty('--astra-bob', bob.toFixed(3) + '%');
        run.raf = requestAnimationFrame(step);
      };
      run.raf = requestAnimationFrame(step);
    });
  }

  // Домой, в свой угол: дойти до точки, где стоят ступни без сдвига, и снова стать портретом.
  static async home() {
    const A = AstraWalk.A;
    if (!A?.root) return;
    const home = () => {
      const p = AstraWalk.feet();
      return [p.x - (A.fly?.x || 0), p.y - (A.fly?.y || 0)];
    };
    const ok = await AstraWalk.walkTo(home);
    if (ok) AstraWalk.reset();
  }
  // мгновенно в угол и в портрет (прервали: окно, перетаскивание, выключили)
  static reset() {
    const A = AstraWalk.A;
    AstraWalk.release(false);
    AstraWalk.stop();
    AstraWalk.unloop();
    AstraWalk.sitting = false;
    A?.root?.classList.remove('is-hop');
    if (!A?.root) return;
    A.fly = { x: 0, y: 0 };
    A.root.style.transition = '';
    A.root.style.transform = '';
    A.root.classList.remove('is-flying');
    AstraWalk.A?.parts.body.style.removeProperty('--astra-depth');
    AstraWalk.A?.parts.body.style.removeProperty('--astra-bob');
    AstraWalk.full(false);
  }
  static stop() {
    const run = AstraWalk.run;
    if (!run) return;
    AstraWalk.run = null;
    cancelAnimationFrame(run.raf);
    run.done?.(false);
  }

  // поза на месте (в полный рост); новая поза останавливает кадровую анимацию
  static pose(name, mirror = false) {
    AstraWalk.unloop();
    AstraWalk.A?.parts.body.style.setProperty('--astra-bob', '0%');
    AstraWalk.frame(name, mirror);
  }
  // кадровая анимация на месте: frames по кругу, ms на кадр (гладит, дышит во сне)
  static loop(frames, ms) {
    AstraWalk.pose(frames[0]);
    let i = 0;
    AstraWalk.loopTimer = setInterval(() => {
      if (!AstraWalk.still()) { AstraWalk.unloop(); return; }
      // медленный цикл (гладит, дышит во сне) — кадры перетекают дольше, но не дольше половины кадра
      AstraWalk.frame(frames[++i % frames.length], false, Math.min(260, ms * 0.5));
    }, ms);
  }
  static unloop() {
    clearInterval(AstraWalk.loopTimer);
    AstraWalk.loopTimer = 0;
  }
  // последовательность кадров один раз: [[кадр, мс], …]
  static async play(seq) {
    const A = AstraWalk.A;
    for (const [name, ms] of seq) {
      if (!A?.root || !AstraWalk.still()) return false;
      AstraWalk.pose(name);
      await A.wait(ms);
    }
    return true;
  }

  // ---------- сценарии ----------
  // Эмоция в полный рост прямо в углу (прыжок радости после победы): фигура вместо портрета на ms.
  static async emote(pose, ms = 2600, hop = false) {
    const A = AstraWalk.A;
    if (!AstraWalk.on() || !A?.root || AstraWalk.walking() || A.root.classList.contains('is-full')) return false;
    AstraWalk.full(true);
    if (pose === 'jump') {
      // прыжок радости: присела → в воздухе → приземлилась, дважды; потом руки вверх
      await AstraWalk.play([['jump-1', 220], ['jump-2', 420], ['jump-3', 280], ['jump-1', 160], ['jump-2', 420], ['jump-3', 300], ['cheer', Math.max(400, ms - 1800)]]);
    } else {
      AstraWalk.pose(pose);
      if (hop) A.root.classList.add('is-hop');
      await A.wait(ms);
      A.root?.classList.remove('is-hop');
    }
    if (AstraWalk.still() && !AstraWalk.walking()) AstraWalk.reset();
    return true;
  }

  // Устала ждать: отходит в сторону, садится; потом засыпает сидя. Будят — встаёт и идёт в угол.
  static async sitDown() {
    const A = AstraWalk.A;
    if (!AstraWalk.on() || !A?.root || AstraWalk.walking() || A.root.classList.contains('is-full')) return false;
    // место: на траве левее чата замка (не на нём) и выше нижней панели героев
    const spot = () => {
      const chat = document.querySelector('#castle-body .chat')?.getBoundingClientRect();
      const w = A.parts.body.getBoundingClientRect().width;
      const left = chat && chat.width ? chat.left : innerWidth * 0.62;
      return [Math.max(innerWidth * 0.15, left - w * 0.9), innerHeight * 0.74];
    };
    const arrived = await AstraWalk.walkTo(spot);
    if (!arrived) { AstraWalk.reset(); return false; }
    AstraWalk.sitting = true;
    // садится, оглядывается, зевает
    await AstraWalk.play([['sit-down', 450], ['sit', 2600], ['yawn', 1500], ['sit', 10]]);
    return true;
  }
  static async fallAsleep() {
    if (!AstraWalk.sitting || !AstraWalk.still() || AstraWalk.loopTimer) return;
    // задремала — и спит, медленно «дыша»
    if (await AstraWalk.play([['doze', 1800]]) && AstraWalk.sitting) AstraWalk.loop(['sleep-a', 'sleep-b'], 1400);
  }
  static async wakeUp() {
    const A = AstraWalk.A;
    if (!AstraWalk.sitting) return;
    AstraWalk.sitting = false;
    if (!AstraWalk.still()) return;
    // проснулась — потягивается, встаёт и идёт в угол
    await AstraWalk.play([['stretch', 1100], ['sit-down', 350]]);
    if (AstraWalk.still() && !AstraWalk.walking()) await AstraWalk.home();
  }

  // Сходить к зданию и сделать там дело: колдует (поза cast), пока идёт fn(), радуется, возвращается.
  // false — пешком нельзя (выключено, уже гуляет, здание не на экране): тогда дело делают без прогулки.
  static async work(b, fn) {
    const A = AstraWalk.A;
    if (!AstraWalk.on() || !A?.root || AstraWalk.walking() || A.root.classList.contains('is-full')) return false;
    const target = () => {
      const [x, y] = Castle.buildingBaseScreenPoint(b);
      return [Math.max(innerWidth * 0.08, Math.min(innerWidth * 0.9, x)), Math.max(innerHeight * 0.25, Math.min(innerHeight * 0.82, y + innerHeight * 0.03))];
    };
    const [tx] = target();
    if (!Number.isFinite(tx) || tx < 0 || tx > innerWidth) return false;
    const arrived = await AstraWalk.walkTo(target);
    if (!arrived) { AstraWalk.reset(); await fn(); return true; }
    AstraWalk.pose('cast');
    A.burst?.('spark');
    await Promise.all([fn(), A.wait(1400)]);
    if (!AstraWalk.still()) return true;
    AstraWalk.pose('cheer');
    await A.wait(1300);
    // после реплики (её скажет вызывающий) — домой
    A.later(async () => {
      for (let i = 0; i < 30 && AstraWalk.still() && (A.speaking() || !A.parts.bubble.hidden); i++) {
        AstraWalk.pose(A.speaking() ? 'talk' : 'idle');
        await A.wait(500);
      }
      if (AstraWalk.still() && !AstraWalk.walking()) await AstraWalk.home();
    }, 300);
    AstraWalk.pose('talk');
    return true;
  }

  // Подойти к зданию, посмотреть на него, сказать say() (вызывает AstraLife), постоять, вернуться.
  // true — сходила; false — не вышло (тогда AstraLife показывает здание стрелкой, как раньше).
  // opts.look — поза у здания до реплики (по умолчанию смотрит на него со спины), opts.lookMs — сколько,
  // opts.talk — поза во время реплики ('talk'; 'pet' — гладит, 'point-up' — показывает на здание),
  // opts.fx — частицы у здания ('heart'…)
  static async visit(b, say, opts = {}) {
    const A = AstraWalk.A;
    if (!AstraWalk.on() || !A?.root || AstraWalk.walking() || A.root.classList.contains('is-full')) return false;
    const look = opts.look || 'look-up-back';
    const talkPose = opts.talk || 'talk';
    const target = () => {
      const [x, y] = Castle.buildingBaseScreenPoint(b);
      // чуть перед зданием и в пределах экрана, чтобы не уйти за край и под панели
      return [Math.max(innerWidth * 0.08, Math.min(innerWidth * 0.9, x)), Math.max(innerHeight * 0.25, Math.min(innerHeight * 0.82, y + innerHeight * 0.03))];
    };
    const [tx] = target();
    if (!Number.isFinite(tx) || tx < -500) return false;
    const arrived = await AstraWalk.walkTo(target);
    if (!arrived || !A.root) { AstraWalk.reset(); return true; }
    // у здания: сначала поза look (смотрит со спины / тянется к питомцу), потом говорит
    AstraWalk.pose(look, look === 'look-up-back' && Math.random() < 0.5);
    if (opts.fx) A.burst?.(opts.fx);
    await A.wait(opts.lookMs || 1600);
    if (!AstraWalk.still()) return true;
    // гладит — кадры по кругу; остальное — одна поза
    if (talkPose === 'pet') AstraWalk.loop(['pet-2', 'pet-3', 'pet-4', 'pet-3'], 420);
    else AstraWalk.pose(talkPose);
    say();
    // договорит (и облачко закроется), постоит ещё чуть-чуть, иногда помашет — и домой
    const until = Date.now() + 25000;
    let n = 0;
    while (A.root && AstraWalk.still() && Date.now() < until && (A.speaking() || !A.parts.bubble.hidden)) {
      // гладит — так и сидит у питомца, сердечки; показывает — держит руку; иначе говорит/стоит
      if (talkPose === 'pet') { if (++n % 3 === 0) A.burst?.('heart'); }
      else if (talkPose === 'point-talk') { if (!A.speaking()) AstraWalk.pose('point-back'); }
      else if (talkPose !== 'point-up') AstraWalk.pose(A.speaking() ? 'talk' : 'idle');
      await A.wait(500);
    }
    if (!AstraWalk.still()) return true;
    // от питомца — встаёт, машет ему; иначе иногда машет игроку
    if (talkPose === 'pet') { await AstraWalk.play([['pet-bye', 1100], ['pet-end', 700]]); }
    else if (talkPose === 'point-talk') { await AstraWalk.play([['point-back', 1400]]); } // оглядывается на игрока
    else { AstraWalk.pose(Math.random() < 0.4 ? 'wave' : 'idle'); await A.wait(1200); }
    if (AstraWalk.still()) await AstraWalk.home();
    return true;
  }

  // ---------- свободные занятия (владелец 11.11: «больше разнообразных движений») ----------
  // Каждое — сценка из уже нарисованных кадров; say(группа) — реплика (её подбирает и озвучивает
  // AstraLife). false — сейчас нельзя (выключено, уже гуляет, в окне): тогда AstraLife выберет другое.
  static free() {
    const A = AstraWalk.A;
    return AstraWalk.on() && A?.root && !AstraWalk.walking() && !A.root.classList.contains('is-full');
  }
  // «на сцене»: в полный рост и не отвлеклась на игрока — сценарии проверяют это между шагами
  static still() {
    return Boolean(AstraWalk.A?.root?.classList.contains('is-full')) && !AstraWalk.held;
  }

  // Внимание (владелец 11.11, «живость»): позвали голосом или кликнули посреди сценки — бросает
  // своё дело, разворачивается к игроку и слушает на месте. Сценка видит still() === false и
  // заканчивается сама; когда разговор кончился (молчит, облачко закрыто, уши не слушают
  // ~4 с) — идёт домой. Возвращает true, если было что прерывать.
  static held = false;
  static attend(isBusy = () => false) {
    const A = AstraWalk.A;
    if (!A?.root?.classList.contains('is-full')) return false;
    AstraWalk.stop();
    AstraWalk.unloop();
    AstraWalk.sitting = false;
    A.root.classList.remove('is-hop');
    AstraWalk.held = true;
    AstraWalk.pose('surprised');
    clearInterval(AstraWalk.holdTimer);
    let quietSince = 0;
    let n = 0;
    AstraWalk.holdTimer = setInterval(() => {
      if (!AstraWalk.held || !A.root?.classList.contains('is-full')) { AstraWalk.release(false); return; }
      const talking = A.speaking();
      const busy = talking || !A.parts.bubble.hidden || isBusy();
      if (++n > 2) AstraWalk.frame(talking ? 'talk' : 'idle'); // первые ~0.8 с — «ой?»
      if (busy) { quietSince = 0; return; }
      quietSince ||= Date.now();
      if (Date.now() - quietSince > 4000) AstraWalk.release(true);
    }, 400);
    return true;
  }
  static release(goHome = true) {
    clearInterval(AstraWalk.holdTimer);
    AstraWalk.holdTimer = 0;
    if (!AstraWalk.held) return;
    AstraWalk.held = false;
    if (goHome && AstraWalk.A?.root?.classList.contains('is-full') && !AstraWalk.walking()) AstraWalk.home();
  }
  // случайное место на траве: доли экрана, не под чатом замка и не под нижней панелью
  static spot(x0 = 0.15, x1 = 0.8, y0 = 0.42, y1 = 0.8) {
    const chat = document.querySelector('#castle-body .chat')?.getBoundingClientRect();
    let x = innerWidth * rnd(x0, x1);
    const y = innerHeight * rnd(y0, y1);
    if (chat && chat.width && x > chat.left - 60 && y > chat.top - 40) x = Math.max(innerWidth * 0.1, chat.left - rnd(80, 220));
    return [x, y];
  }
  // договорить (облачко закрылось) в позе talk/idle — и домой
  static async finish(talk = 'talk', rest = 'idle') {
    const A = AstraWalk.A;
    for (let i = 0; i < 50 && AstraWalk.still() && (A.speaking() || !A.parts.bubble.hidden); i++) {
      if (talk) AstraWalk.pose(A.speaking() ? talk : rest);
      await A.wait(500);
    }
    if (AstraWalk.still() && !AstraWalk.walking()) await AstraWalk.home();
  }
  static async go(to, fast = 1) {
    const ok = await AstraWalk.walkTo(() => to, fast);
    if (!ok) { if (AstraWalk.still() && !AstraWalk.walking()) AstraWalk.reset(); return false; }
    return true;
  }

  // Прогулка: идёт куда-то на траву, оглядывается по сторонам, иногда присаживается, говорит, домой.
  static async stroll(say) {
    if (!AstraWalk.free()) return false;
    if (!(await AstraWalk.go(AstraWalk.spot()))) return true;
    const A = AstraWalk.A;
    const left = Math.random() < 0.5;
    if (!(await AstraWalk.play([['idle', 700], ['look-up-back', 1300]]))) return true;
    AstraWalk.pose('look-up-back', true);
    await A.wait(1100);
    if (!AstraWalk.still()) return true;
    AstraWalk.pose(left ? 'point-back' : 'blink');
    await A.wait(500);
    say();
    if (Math.random() < 0.35) {
      await AstraWalk.play([['sit-down', 450], ['sit', 3200]]);
      if (AstraWalk.still()) await AstraWalk.play([['stretch', 900], ['sit-down', 300]]);
    }
    await AstraWalk.finish();
    return true;
  }

  // Танцует прямо в углу: прыжки, руки вверх, машет, кружится (кадры зеркалом), ноты.
  static async dance(say) {
    if (!AstraWalk.free()) return false;
    const A = AstraWalk.A;
    AstraWalk.full(true);
    say();
    const steps = [['cheer', 0], ['wave', 0], ['jump-1', 1], ['jump-2', 1], ['jump-3', 1], ['wave', 1], ['cheer', 1], ['love', 0],
      ['jump-1', 0], ['jump-2', 0], ['jump-3', 0], ['point-up', 0], ['point-up', 1], ['cheer', 0], ['love', 1], ['wave', 0]];
    A.root.classList.add('is-hop');
    for (let i = 0; i < steps.length && AstraWalk.still(); i++) {
      const [name, mirror] = steps[i];
      AstraWalk.pose(name, Boolean(mirror));
      if (i % 3 === 0) A.burst?.('note');
      await A.wait(name.startsWith('jump') ? 260 : 420);
    }
    A.root?.classList.remove('is-hop');
    if (AstraWalk.still()) { AstraWalk.pose('love'); A.burst?.('heart'); await A.wait(900); }
    if (AstraWalk.still() && !AstraWalk.walking()) AstraWalk.reset();
    return true;
  }

  // Тренирует магию: отходит, колдует — не выходит (удивилась), ещё раз — получилось, радуется.
  static async magic(sayTry, sayFail, sayOk) {
    if (!AstraWalk.free()) return false;
    if (!(await AstraWalk.go(AstraWalk.spot(0.2, 0.7, 0.45, 0.75)))) return true;
    const A = AstraWalk.A;
    AstraWalk.pose('cast');
    sayTry();
    A.burst?.('spark');
    await A.wait(1600);
    const fails = Math.random() < 0.6;
    if (fails && AstraWalk.still()) {
      AstraWalk.pose('surprised');
      A.burst?.('smoke');
      await A.wait(500);
      sayFail();
      await A.wait(1500);
      if (!AstraWalk.still()) return true;
      AstraWalk.pose('cast', true);
      A.burst?.('spark');
      await A.wait(1500);
    }
    if (!AstraWalk.still()) return true;
    A.burst?.('star');
    A.root.classList.add('is-hop');
    await AstraWalk.play([['jump-1', 200], ['jump-2', 380], ['jump-3', 260], ['cheer', 500]]);
    A.root?.classList.remove('is-hop');
    sayOk();
    await AstraWalk.finish('cheer', 'love');
    return true;
  }

  // Ловит бабочку: быстро перебегает с места на место, тянется вверх, в конце — «улетела» или «поймала».
  static async butterfly(say, sayEnd) {
    if (!AstraWalk.free()) return false;
    const A = AstraWalk.A;
    A.burst?.('butterfly');
    AstraWalk.full(true);
    AstraWalk.pose('surprised');
    say();
    await A.wait(900);
    for (let i = 0; i < 3 && AstraWalk.still(); i++) {
      if (!(await AstraWalk.go(AstraWalk.spot(0.15, 0.85, 0.4, 0.8), 1.8))) return true;
      A.burst?.('butterfly');
      if (!(await AstraWalk.play([['point-up', 450], ['jump-2', 300], ['jump-3', 200]]))) return true;
    }
    if (!AstraWalk.still()) return true;
    const caught = Math.random() < 0.4;
    AstraWalk.pose(caught ? 'love' : 'look-up-back');
    if (caught) A.burst?.('heart');
    sayEnd(caught);
    await A.wait(1600);
    if (!caught && AstraWalk.still()) AstraWalk.pose('wave');
    await AstraWalk.finish();
    return true;
  }

  // Зарядка (утром, когда бодрая): потягивается, прыгает, ещё раз потягивается.
  static async exercise(say) {
    if (!AstraWalk.free()) return false;
    if (!(await AstraWalk.go(AstraWalk.spot(0.3, 0.7, 0.55, 0.78)))) return true;
    const A = AstraWalk.A;
    say();
    const ok = await AstraWalk.play([['stretch', 1100], ['idle', 300], ['jump-1', 220], ['jump-2', 380], ['jump-3', 240], ['jump-1', 220], ['jump-2', 380],
      ['jump-3', 240], ['stretch', 1000], ['point-up', 500], ['cheer', 700]]);
    if (ok) { AstraWalk.pose('cheer'); A.burst?.('spark'); await A.wait(900); }
    await AstraWalk.finish();
    return true;
  }

  // Ночью — выходит, смотрит на звёзды (спиной к нам), загадывает желание, садится полюбоваться.
  static async stargaze(say) {
    if (!AstraWalk.free()) return false;
    if (!(await AstraWalk.go(AstraWalk.spot(0.25, 0.75, 0.42, 0.62)))) return true;
    const A = AstraWalk.A;
    AstraWalk.pose('look-up-back');
    for (let i = 0; i < 3 && AstraWalk.still(); i++) { A.burst?.('star'); await A.wait(1300); }
    if (!AstraWalk.still()) return true;
    AstraWalk.pose('point-up');
    await A.wait(900);
    say();
    if (AstraWalk.still()) { AstraWalk.pose('love'); A.burst?.('heart'); await A.wait(1400); }
    if (AstraWalk.still()) await AstraWalk.play([['sit-down', 450], ['sit', 3500], ['yawn', 1200], ['sit-down', 350]]);
    await AstraWalk.finish('talk', 'idle');
    return true;
  }

  // Днём, если устала — дремлет на солнышке: садится, зевает, спит, потягивается, домой.
  static async nap(say, sayWake) {
    if (!AstraWalk.free()) return false;
    if (!(await AstraWalk.go(AstraWalk.spot(0.15, 0.6, 0.6, 0.8)))) return true;
    const A = AstraWalk.A;
    say();
    if (!(await AstraWalk.play([['sit-down', 450], ['sit', 1800], ['yawn', 1400], ['doze', 1600]]))) return true;
    AstraWalk.loop(['sleep-a', 'sleep-b'], 1300);
    for (let i = 0; i < 8 && AstraWalk.still(); i++) { if (i % 2 === 0) A.burst?.('zzz'); await A.wait(1000); }
    if (!AstraWalk.still()) return true;
    await AstraWalk.play([['stretch', 1200], ['sit-down', 350]]);
    if (!AstraWalk.still()) return true;
    sayWake();
    await AstraWalk.finish();
    return true;
  }

  // Машет издалека: отходит в глубину (мелкая — далеко), оборачивается и машет.
  static async farWave(say) {
    if (!AstraWalk.free()) return false;
    if (!(await AstraWalk.go(AstraWalk.spot(0.25, 0.75, 0.3, 0.42)))) return true;
    const A = AstraWalk.A;
    AstraWalk.pose('point-back');
    await A.wait(700);
    say();
    for (let i = 0; i < 4 && AstraWalk.still(); i++) { AstraWalk.pose(i % 2 ? 'idle' : 'wave'); await A.wait(500); }
    if (AstraWalk.still()) { AstraWalk.pose('love'); A.burst?.('heart'); await A.wait(800); }
    await AstraWalk.finish('wave', 'idle');
    return true;
  }

  // Дождь или снег: выбегает, ловит капли/снежинки, прыгает.
  static async weather(kind, say) {
    if (!AstraWalk.free()) return false;
    if (!(await AstraWalk.go(AstraWalk.spot(0.25, 0.75, 0.5, 0.75)))) return true;
    const A = AstraWalk.A;
    const fx = kind === 'snow' ? 'flake' : 'drop';
    AstraWalk.pose('look-up-back');
    A.burst?.(fx);
    await A.wait(1200);
    if (!AstraWalk.still()) return true;
    say();
    A.root.classList.add('is-hop');
    await AstraWalk.play([['point-up', 500], ['jump-2', 360], ['jump-3', 240], ['cheer', 700], ['point-up', 500]]);
    A.root?.classList.remove('is-hop');
    A.burst?.(fx);
    await AstraWalk.finish();
    return true;
  }

  // Обход замка: по очереди подходит к 2–3 зданиям, у каждого — короткая реплика, потом домой.
  static async tour(list, sayAt, sayEnd) {
    if (!AstraWalk.free() || !list.length) return false;
    const A = AstraWalk.A;
    for (let i = 0; i < list.length; i++) {
      const b = list[i].b;
      const to = () => {
        const [x, y] = Castle.buildingBaseScreenPoint(b);
        return [Math.max(innerWidth * 0.08, Math.min(innerWidth * 0.9, x)), Math.max(innerHeight * 0.25, Math.min(innerHeight * 0.82, y + innerHeight * 0.03))];
      };
      const ok = await AstraWalk.walkTo(to);
      if (!ok) { if (AstraWalk.still() && !AstraWalk.walking()) AstraWalk.reset(); return true; }
      AstraWalk.pose('look-up-back', Math.random() < 0.5);
      await A.wait(1100);
      if (!AstraWalk.still()) return true;
      AstraWalk.pose(i === list.length - 1 ? 'point-talk' : 'talk');
      sayAt(list[i]);
      for (let k = 0; k < 24 && AstraWalk.still() && (A.speaking() || !A.parts.bubble.hidden); k++) await A.wait(500);
      if (!AstraWalk.still()) return true;
    }
    AstraWalk.pose('cheer');
    sayEnd();
    await AstraWalk.finish();
    return true;
  }
}
