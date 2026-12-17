// Astra и её домик в замке (владелец 10.11: «купить и поставить домик; там она меняет наряды, дурачится,
// прячется»). Пока в замке нет домика — всё как раньше (сидит на траве, спит там же).
//
//  - Заходит / выходит: идёт к двери (метка door), дверь открывается (клип door_open), она исчезает внутри,
//    дверь закрывается. Выходит так же, машет с крыльца и идёт в свой угол.
//  - Спит дома: устала ждать — уходит в домик, свет гаснет (клип sleep); разбудили — выходит, потягиваясь.
//  - Выглядывает из окна: иногда заходит, открывает ставни (shutter_open), машет из окна (метка window).
//  - Прятки: «Давай в прятки?» — прячется в домике, игрок находит — кликает по домику.
//  - Встречает на крыльце: при входе в замок выходит из домика и здоровается.
//  - Клик по домику — «Заглянуть к Астре»: вышла / спряталась / позвала.
//  - Дым из трубы (метка chimney) — частицы поверх замка, пока домик на экране.
// Метки — в content/astra_house/house.json (tools/pw-convert/build_astra_house.py); без модели — запасные по
// границам здания (дверь — у подножия, окно и труба — у крыши).
import { Lang } from '../lang.js';
import { Castle } from '../castle.js';
import { CastleAstraHouse } from './castleAstraHouse.js';
import { AstraWalk } from './astraWalk.js';
import { AstraHouseRoom } from './astraHouseRoom.js';

const NAME = 'astra_house';
const PHRASES = {
  ru: {
    h_enter: ['Загляну домой на минутку.', 'Пойду проверю, всё ли в порядке дома.'],
    h_exit: ['А вот и я!', 'Я дома прибралась — можно продолжать!'],
    h_peek: ['Ку-ку!', 'А я здесь! Машу из окошка.', 'Смотри, у меня новые занавески!'],
    h_sleep: ['Пойду домой, посплю немножко. Разбуди, если что.'],
    h_wake: ['Доброе утро! Ну, или день. Я выспалась!'],
    h_hide_ask: ['Давай в прятки? Я спрячусь, а ты найди!'],
    h_hidden: ['Раз, два, три — ищи меня!'],
    h_found: ['Ой, нашёл! Ты слишком хорошо меня знаешь.', 'Нашёл! Ну ладно, моя очередь водить… шучу.'],
    h_found_late: ['Долго ищешь — я уже сама вышла!'],
    h_porch: ['Привет! Я вышла встречать тебя на крыльцо.'],
    h_click_out: ['Заходи в гости! Только тапочки не забудь.'],
    h_click_in: ['Я дома! Сейчас выйду.'],
    yes: 'Давай',
    no: 'Не сейчас',
  },
  en: {
    h_enter: ['I will pop home for a minute.', 'Let me check that everything is fine at home.'],
    h_exit: ['Here I am!', 'Home is tidy — let us continue!'],
    h_peek: ['Peekaboo!', 'Here I am! Waving from the window.', 'Look, I have new curtains!'],
    h_sleep: ['I will go home and nap a little. Wake me if needed.'],
    h_wake: ['Good morning! Or afternoon. I slept well!'],
    h_hide_ask: ['Hide and seek? I hide, you find me!'],
    h_hidden: ['One, two, three — find me!'],
    h_found: ['Oh, you found me! You know me too well.', 'Found! Okay, my turn… just kidding.'],
    h_found_late: ['You took so long — I came out myself!'],
    h_porch: ['Hi! I came out to the porch to meet you.'],
    h_click_out: ['Come visit! Just do not forget your slippers.'],
    h_click_in: ['I am home! Coming out.'],
    yes: 'Let us play',
    no: 'Not now',
  },
};

const SMOKE_EVERY_MS = 1100;

export class AstraHouse {
  static A = null;
  static inside = false;
  static why = ''; // зачем внутри: sleep | peek | hide | visit
  static hideAt = 0;
  static smokeAt = 0;
  static peekEl = null;

  static t(key) {
    const lang = PHRASES[Lang.target] ? Lang.target : 'ru';
    return PHRASES[lang][key] ?? PHRASES.ru[key];
  }
  static phrase(group) {
    const A = AstraHouse.A;
    const list = AstraHouse.t(group) || [];
    const s = (A?.freshest ? A.freshest(list) : list[0]) || '';
    A?.remember?.(s);
    return s;
  }
  static attach(A) {
    AstraHouse.A = A;
    AstraHouse.inside = false;
    CastleAstraHouse.load();
  }

  // ---------- где домик ----------
  static building() {
    return (Castle.placedBuildings || []).find((b) => Castle.buildings?.[b.id] === NAME) || null;
  }
  static placed() {
    return Boolean(AstraHouse.building()) && AstraWalk.on();
  }
  // метка домика → точка на экране; нет модели — запасная по границам здания
  static mark(name) {
    const b = AstraHouse.building();
    if (!b) return null;
    const m = CastleAstraHouse.markers()?.[name];
    try {
      if (m) return Castle.buildingPointScreen(b, m);
      if (name === 'door' || name === 'porch') return Castle.buildingBaseScreenPoint(b);
      const [x, y] = Castle.buildingTopScreenPoint(b);
      return name === 'window' ? [x, y + 40] : [x + 18, y];
    } catch { return null; }
  }
  static doorTarget() {
    const p = AstraHouse.mark('porch') || AstraHouse.mark('door');
    if (!p) return null;
    return [Math.max(innerWidth * 0.06, Math.min(innerWidth * 0.94, p[0])), Math.max(innerHeight * 0.2, Math.min(innerHeight * 0.86, p[1]))];
  }

  // ---------- зайти и выйти ----------
  static async goInside(why) {
    const A = AstraHouse.A;
    if (!AstraHouse.placed() || AstraHouse.inside || AstraWalk.walking()) return false;
    const arrived = await AstraWalk.walkTo(() => AstraHouse.doorTarget());
    if (!arrived) { AstraWalk.reset(); return false; }
    // шла спать, а её разбудили по дороге — не заходит (иначе оставалась внутри бодрой и не выходила)
    if (why === 'sleep' && !A.asleep) { if (A.root?.classList.contains('is-full')) AstraWalk.home().catch(() => {}); return false; }
    CastleAstraHouse.play('door_open');
    AstraWalk.pose('walk-back-3');
    await A.wait(450);
    A.root?.classList.add('is-inside'); // её не видно — она в домике
    AstraHouse.inside = true;
    AstraHouse.why = why;
    await A.wait(450);
    CastleAstraHouse.play('door_close');
    if (why === 'sleep') A.later(() => { if (AstraHouse.inside && AstraHouse.why === 'sleep') CastleAstraHouse.play('sleep'); }, 900);
    return true;
  }
  static async comeOut(say = '') {
    const A = AstraHouse.A;
    if (!AstraHouse.inside || !A?.root) return false;
    AstraHouse.closePeek();
    CastleAstraHouse.play('door_open');
    await A.wait(350);
    AstraHouse.inside = false;
    AstraHouse.why = '';
    A.root.classList.remove('is-inside');
    AstraWalk.pose('wave');
    if (say) A.say(say, 'happy', [], 0, true);
    await A.wait(1100);
    CastleAstraHouse.play('door_close');
    if (A.root?.classList.contains('is-full') && !AstraWalk.walking()) await AstraWalk.home();
    return true;
  }
  // мгновенно наружу (открылось окно, выключили): без прогулки
  static reset() {
    AstraHouse.closePeek();
    if (!AstraHouse.inside) return;
    AstraHouse.inside = false;
    AstraHouse.why = '';
    AstraHouse.A?.root?.classList.remove('is-inside');
    CastleAstraHouse.play('door_close');
  }

  // ---------- сон дома ----------
  static async sleep() {
    if (!AstraHouse.placed()) return false;
    AstraHouse.A.say(AstraHouse.phrase('h_sleep'), 'sleepy', [], 0, true);
    return AstraHouse.goInside('sleep');
  }
  static waking = false;
  static async wake() {
    if (!AstraHouse.inside || AstraHouse.why !== 'sleep' || AstraHouse.waking) return false;
    AstraHouse.waking = true;
    try { return await AstraHouse.wakeNow(); } finally { AstraHouse.waking = false; }
  }
  static async wakeNow() {
    CastleAstraHouse.play('idle');
    await AstraHouse.A.wait(500);
    // выходит, потягиваясь
    const A = AstraHouse.A;
    CastleAstraHouse.play('door_open');
    await A.wait(350);
    AstraHouse.inside = false;
    AstraHouse.why = '';
    A.root.classList.remove('is-inside');
    await AstraWalk.play([['stretch', 1100]]);
    A.say(AstraHouse.phrase('h_wake'), 'happy', [], 0, true);
    CastleAstraHouse.play('door_close');
    if (A.root?.classList.contains('is-full') && !AstraWalk.walking()) await AstraWalk.home();
    return true;
  }

  // ---------- выглядывает из окна ----------
  static async peek() {
    const A = AstraHouse.A;
    if (!(await AstraHouse.goInside('peek'))) return false;
    await A.wait(2500);
    if (!AstraHouse.inside) return true;
    CastleAstraHouse.play('shutter_open');
    await A.wait(500);
    AstraHouse.openPeek();
    A.say(AstraHouse.phrase('h_peek'), 'happy', [], 0, true);
    await A.wait(5000);
    AstraHouse.closePeek();
    CastleAstraHouse.play('shutter_close');
    await A.wait(1200);
    if (AstraHouse.inside && AstraHouse.why === 'peek') await AstraHouse.comeOut(AstraHouse.phrase('h_exit'));
    return true;
  }
  // портрет в окне: маленькая Astra, машет (поверх замка, у метки window)
  static openPeek() {
    AstraHouse.closePeek();
    const el = document.createElement('div');
    el.className = 'astra-peek';
    el.style.backgroundImage = 'url(content/img/astra/astra-wave.webp)';
    document.body.append(el);
    AstraHouse.peekEl = el;
    const follow = () => {
      if (AstraHouse.peekEl !== el) return;
      const p = AstraHouse.mark('window');
      if (p) el.style.transform = `translate(${Math.round(p[0])}px, ${Math.round(p[1])}px) translate(-50%, -78%)`;
      requestAnimationFrame(follow);
    };
    follow();
  }
  static closePeek() {
    AstraHouse.peekEl?.remove();
    AstraHouse.peekEl = null;
  }

  // ---------- прятки ----------
  static offerHide() {
    const A = AstraHouse.A;
    if (!AstraHouse.placed()) return false;
    A.say(AstraHouse.phrase('h_hide_ask'), 'wink', [
      { label: AstraHouse.t('yes'), primary: true, run: () => AstraHouse.hide() },
      { label: AstraHouse.t('no'), run: () => {} },
    ], 15000, true);
    return true;
  }
  static async hide() {
    const A = AstraHouse.A;
    A.say(AstraHouse.phrase('h_hidden'), 'wink', [], 2500, true);
    if (!(await AstraHouse.goInside('hide'))) return;
    AstraHouse.hideAt = Date.now();
    // не нашли за 90 с — выходит сама
    A.later(() => { if (AstraHouse.inside && AstraHouse.why === 'hide' && Date.now() - AstraHouse.hideAt >= 89000) AstraHouse.comeOut(AstraHouse.phrase('h_found_late')); }, 90000);
  }

  // ---------- клик по домику ----------
  static onClick() {
    const A = AstraHouse.A;
    // Астру выключили (или она не была включена при входе) — в домик всё равно можно зайти:
    // она дома, гардероб открыт. Модуль помощницы — динамически, без цикла импортов
    if (!A?.root) {
      import('./astraCompanion.js')
        .then(({ AstraCompanion }) => AstraCompanion.wardrobe().catch(() => {}).then(() => AstraHouseRoom.open(AstraCompanion)))
        .catch((e) => console.error('astra house', e));
      return;
    }
    if (AstraHouse.inside) {
      if (AstraHouse.why === 'hide') { A.affinityCapped?.(3); AstraHouse.comeOut(AstraHouse.phrase('h_found')); return; }
      // спит — разбудить; уже не спит (разбудили, пока шла к двери) — просто выйти
      if (AstraHouse.why === 'sleep') { if (A.asleep) A.onInput?.(); else AstraHouse.wake().catch(() => {}); return; }
      AstraHouse.comeOut(AstraHouse.phrase('h_click_in'));
      return;
    }
    // в гости: интерьер домика и гардероб (astraHouseRoom.js)
    AstraHouseRoom.open(A);
  }

  // ---------- встреча на крыльце ----------
  // при входе в замок: если домик стоит — появляется из двери и идёт в угол (вместо появления из ниоткуда)
  static async porch() {
    const A = AstraHouse.A;
    if (!AstraHouse.placed()) return false;
    A.root.classList.add('is-inside');
    AstraHouse.inside = true;
    AstraHouse.why = 'visit';
    // встать к двери «изнутри»: переход сразу, без прогулки
    AstraWalk.full(true);
    const t = AstraHouse.doorTarget();
    if (t) { const p = AstraWalk.feet(); AstraWalk.place(t[0] - p.x, t[1] - p.y); }
    await A.wait(600);
    await AstraHouse.comeOut(''); // здоровается потом сама (AstraCompanion.greet)
    return true;
  }

  // ---------- табличка над заглушкой ----------
  // Пока своей модели нет (нет content/astra_house/house.json), домик — корпус домика единорожка: над ним
  // табличка «Домик Астры», чтобы его было видно и отличить. С настоящей моделью таблички нет.
  static badge() {
    const b = AstraHouse.building();
    const show = b && CastleAstraHouse.info === null && !document.hidden && !document.querySelector('#castle-body > [id^="w"]');
    if (!show) { AstraHouse.badgeEl?.remove(); AstraHouse.badgeEl = null; return; }
    if (!AstraHouse.badgeEl?.isConnected) {
      const el = document.createElement('div');
      el.className = 'astra-house-badge';
      const img = document.createElement('span');
      img.className = 'astra-house-badge__pic';
      const txt = document.createElement('span');
      txt.textContent = Lang.text('astra_house_doct');
      el.append(img, txt);
      (document.getElementById('castle-body') || document.body).append(el);
      AstraHouse.badgeEl = el;
      const follow = () => {
        if (AstraHouse.badgeEl !== el) return;
        const bb = AstraHouse.building();
        let p = null;
        try { p = bb && Castle.buildingTopScreenPoint(bb); } catch {}
        if (p) el.style.transform = `translate(${Math.round(p[0])}px, ${Math.round(p[1])}px) translate(-50%, -110%)`;
        requestAnimationFrame(follow);
      };
      follow();
    }
  }

  // ---------- дым из трубы ----------
  static tick(now) {
    AstraHouse.badge();
    if (!AstraHouse.building() || document.hidden) return;
    if (now - AstraHouse.smokeAt < SMOKE_EVERY_MS) return;
    AstraHouse.smokeAt = now;
    if (!CastleAstraHouse.markers()?.chimney) return; // у заглушки и дома-ракушки трубы нет
    const p = AstraHouse.mark('chimney');
    if (!p || p[0] < 0 || p[0] > innerWidth || p[1] < 0 || p[1] > innerHeight) return;
    const s = document.createElement('span');
    s.className = 'astra-smoke';
    s.style.left = Math.round(p[0]) + 'px';
    s.style.top = Math.round(p[1]) + 'px';
    s.style.setProperty('--dx', (Math.random() * 30 - 10).toFixed(0) + 'px');
    (document.getElementById('castle-body') || document.body).append(s);
    setTimeout(() => s.remove(), 4200);
  }
}
