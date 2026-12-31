// Физика поверх анимации героя — как в клиенте игры (Render/SkeletonWrapper.cpp, Render/WhipRope.inl): волосы, крылья,
// хвосты и ткань на пружинах (springChains в данных героя), цепь Суккуба — верёвка, которая висит из руки и лежит
// на земле, её хвост и вращающиеся части (бур Б.У.Р.). Без этого видна голая поза клипа: цепь торчит в воздухе.
//
// Для героя, который стоит на месте и может крутиться (статуя в замке): движение и захват цепью не перенесены.
// Поворот: оси модели вращаются вместе с ней, поэтому всё, что в мире осталось на месте, поворачивается назад.
// Счёт — в осях модели в её игровом размере (scale), z вверх: в этих единицах заданы тяжесть и скорости.
import * as mat4 from '../glMatrix/mat4.js';
import * as quat from '../glMatrix/quat.js';

const MAX_DT = 0.1; // после паузы отрисовки не прыгаем
const SPRING_STEP = 1 / 60;
const SPRING_MAX_STEPS = 6;

const WHIP = {
  gravity: 24,
  damping: 0.35,
  calm: 3.5,
  freeSpeed: 6,
  ledSpeed: 14,
  sink: 9,
  longer: 0.22, // свободная цепь длиннее, чем в клипах: больше лежит на земле
  friction: 6,
  slack: 0.8,
  bend: 0.87,
  modelLength: 1.363, // длина цепи при росте героя 1: радиусы ниже — в тех же единицах
  linkRadius: 0.0165,
  step: 1 / 240,
  maxSteps: 40,
  iterations: 12,
};
const TAIL = { root: 15, tip: 6.5, modelLength: 0.63, carryTurn: 0.8 };
const LEGS = [
  ['Thigh.L', 'Shin.L', 0.052],
  ['Shin.L', 'Foot.L', 0.045],
  ['Foot.L', 'Toe.L', 0.04],
  ['Thigh.R', 'Shin.R', 0.052],
  ['Shin.R', 'Foot.R', 0.045],
  ['Foot.R', 'Toe.R', 0.04],
];
const BODY = [
  ['Pelvis', 'Spine', 0.09],
  ['Spine', 'Chest', 0.075],
  ['Chest', 'Neck', 0.078],
  ['Neck', 'Head', 0.05],
];

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const smooth = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a) => Math.sqrt(dot(a, a));
const head = (m) => [m[12], m[13], m[14]];
const column = (m, k) => [m[k * 4], m[k * 4 + 1], m[k * 4 + 2]];
const turnZ = (p, angle) => {
  const c = Math.cos(angle);
  const n = Math.sin(angle);
  return [p[0] * c - p[1] * n, p[0] * n + p[1] * c, p[2]];
};
const setHead = (m, p) => {
  m[12] = p[0];
  m[13] = p[1];
  m[14] = p[2];
};

// Ориентация матрицы поворачивается вокруг её начала: ось единичная
const _q = quat.create();
const _r = mat4.create();
function rotate(m, axis, angle) {
  const at = head(m);
  mat4.fromQuat(_r, quat.setAxisAngle(_q, axis, angle));
  mat4.multiply(m, _r, m);
  setHead(m, at);
}

// Повернуть так, чтобы направление from стало to
function aim(m, from, to) {
  const fl = length(from);
  const tl = length(to);
  if (fl < 1e-5 || tl < 1e-5) return;
  const a = mul(from, 1 / fl);
  const b = mul(to, 1 / tl);
  const axis = cross(a, b);
  const sin = length(axis);
  if (sin > 1e-5) rotate(m, mul(axis, 1 / sin), Math.atan2(sin, dot(a, b)));
}

// Вытолкнуть точку p из капсулы a–b радиуса r; → сдвинулась ли
export function pushOut(p, a, b, r) {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  const t = len2 > 1e-8 ? clamp(dot(sub(p, a), ab) / len2, 0, 1) : 0;
  const c = add(a, ab, t);
  let d = sub(p, c);
  let dist = length(d);
  if (dist >= r) return false;
  if (dist < 1e-5) {
    d = cross(ab, [0, 0, 1]); // ровно на оси — вбок
    dist = length(d);
    if (dist < 1e-5) [d, dist] = [[1, 0, 0], 1];
  }
  for (let k = 0; k < 3; k++) p[k] = c[k] + (d[k] * r) / dist;
  return true;
}

// Опора: ступени — соосные цилиндры { radius, z } от верхней к нижней (последняя — земля, radius Infinity).
// Точка внутри ступени выходит кратчайшим путём: наверх (→ true, лежит) или наружу через край.
export function touchGround(p, steps, margin) {
  let lying = false;
  for (const { radius, z } of steps) {
    const up = z + margin - p[2];
    if (up <= 0) continue;
    const from = Math.hypot(p[0], p[1]);
    const out = radius + margin - from;
    if (out <= 0) continue;
    if (up <= out) {
      p[2] += up;
      lying = true;
    } else {
      const k = (radius + margin) / Math.max(from, 1e-6);
      p[0] *= k;
      p[1] *= k;
    }
  }
  return lying;
}

// ---------------------------------------------------------------------------------------
// Пружины (SkeletonWrapper::ApplySpringBone): поза клипа — цель, кость тянется к ней с запаздыванием

class Springs {
  constructor(skeleton, order, chains) {
    const { names, parents } = skeleton;
    const find = (name) => names.indexOf(name);
    this.chains = chains.map((chain) => ({
      ...chain,
      colliders: chain.colliders.map((c) => ({ a: find(c.boneA), b: find(c.boneB), radius: c.radius })).filter((c) => c.a >= 0 && c.b >= 0),
    }));
    const chainOf = names.map((name, i) => (order[i] === 0 ? -1 : chains.findIndex((c) => c.bonePrefix && name.startsWith(c.bonePrefix))));
    const childOf = (bone) => {
      let best = -1;
      parents.forEach((parent, i) => {
        if (parent === bone && chainOf[i] >= 0 && (best < 0 || order[i] < order[best])) best = i;
      });
      return best;
    };
    this.byBone = new Map();
    chainOf.forEach((index, bone) => {
      if (index < 0) return;
      let depth = 0;
      let root = bone;
      for (let p = parents[bone]; p >= 0 && chainOf[p] >= 0; p = parents[p]) {
        depth++;
        root = p;
      }
      let below = 0;
      for (let c = childOf(bone); c >= 0; c = childOf(c)) below++;
      this.byBone.set(bone, {
        chain: this.chains[index],
        child: childOf(bone),
        along: depth + below ? depth / (depth + below) : 0, // 0 — корень цепочки, 1 — кончик
        phase: (order[root] % 17) * 0.12,
        tail: null,
        prev: null,
      });
    });
    this.time = 0;
    this.prevStep = 0;
  }

  begin(dt, turn) {
    this.time += dt;
    if (turn) {
      // carry — доля поворота, которую цепочка делает вместе с моделью
      for (const s of this.byBone.values()) {
        if (!s.tail) continue;
        const back = -turn * (1 - Math.max(s.chain.carry, 0));
        s.tail = turnZ(s.tail, back);
        s.prev = turnZ(s.prev, back);
      }
    }
    this.steps = clamp(Math.ceil(dt / SPRING_STEP - 0.01), 1, SPRING_MAX_STEPS);
    this.step = dt / this.steps;
  }

  end() {
    this.prevStep = this.step;
  }

  collide(s, from, tail, size, world, scale) {
    for (let pass = 0; pass < 2; pass++) {
      let moved = false;
      for (const c of s.chain.colliders) {
        const a = head(world[c.a]);
        const b = head(world[c.b]);
        const r = c.radius * scale;
        moved = pushOut(tail, a, b, r) || moved;
        // середина кости тоже: кончик сдвигается на удвоенный сдвиг середины
        const middle = mix(from, tail, 0.5);
        const was = [...middle];
        if (pushOut(middle, a, b, r)) {
          for (let k = 0; k < 3; k++) tail[k] += (middle[k] - was[k]) * 2;
          moved = true;
        }
      }
      if (!moved) return;
      const d = sub(tail, from);
      const len = length(d);
      if (len > 1e-4) for (let k = 0; k < 3; k++) tail[k] = from[k] + (d[k] * size) / len;
    }
  }

  apply(bone, world, local, parent, scale) {
    const s = this.byBone.get(bone);
    if (!s) return;
    const m = world[bone];
    const from = head(m);
    const { chain } = s;
    let target;
    if (s.child >= 0) target = head(mat4.multiply(mat4.create(), m, local[s.child]));
    else target = add(from, sub(from, parent ? head(parent) : [0, 0, 0]));
    const animated = sub(target, from);
    const size = length(animated);
    if (size < 1e-4) return;
    if (!s.tail) {
      s.tail = target;
      s.prev = [...target];
      return;
    }
    const dir = mul(animated, 1 / size);
    const carried = chain.carry > 0;
    if (carried) {
      // волна от корня к кончику
      const phase = 2 * Math.PI * chain.waveFrequency * this.time - chain.waveShift * s.along + s.phase;
      const amplitude = ((chain.waveIdle * Math.PI) / 180) * (0.45 + 0.55 * s.along);
      let e1 = add([0, 0, 1], dir, -dir[2]);
      if (length(e1) < 0.2) e1 = add([1, 0, 0], dir, -dir[0]);
      e1 = mul(e1, 1 / length(e1));
      const e2 = cross(dir, e1);
      const tilted = add(add(dir, e1, amplitude * Math.sin(phase)), e2, amplitude * 0.8 * Math.sin(phase * 0.73 + 1.3));
      target = add(from, tilted, size / length(tilted));
    }

    // коэффициенты подобраны для шага 1/60 с
    const ratio = this.step / SPRING_STEP;
    const stiffness = 1 - (1 - clamp(chain.stiffness + (chain.stiffnessTip - chain.stiffness) * s.along, 0, 1)) ** ratio;
    const keep = (1 - clamp(chain.damping, 0, 1)) ** ratio;
    const rescale = this.prevStep > 0 ? clamp(this.step / this.prevStep, 0.5, 2) : 1;
    for (let k = 0; k < this.steps; k++) {
      const velocity = mul(sub(s.tail, s.prev), keep * (k ? 1 : rescale));
      s.prev = s.tail;
      s.tail = add(add(s.tail, velocity), sub(target, s.tail), stiffness);
      s.tail[2] -= chain.gravity * this.step * this.step;
      const d = sub(s.tail, from);
      const len = length(d);
      s.tail = len > 1e-4 ? add(from, d, size / len) : [...target];
      this.collide(s, from, s.tail, size, world, scale);
    }

    // не дальше предельного угла от позы
    const to = sub(s.tail, from);
    const axis = cross(dir, to);
    const sin = length(axis);
    let shown = s.tail;
    if (sin >= 1e-5 * size) {
      const side = cross(mul(axis, 1 / sin), dir);
      const angle = Math.atan2(sin, dot(dir, to));
      const max = (chain.maxAngle * Math.PI) / 180;
      const turned = (a) => add(add(from, dir, Math.cos(a) * size), side, Math.sin(a) * size);
      if (carried) {
        if (angle > max * 2.2) s.tail = turned(max * 2.2);
        shown = turned(max * Math.tanh(angle / max)); // мягкий предел
        this.collide(s, from, shown, size, world, scale);
      } else if (angle > max) s.tail = turned(max);
    }
    if (!carried) {
      this.collide(s, from, s.tail, size, world, scale);
      shown = s.tail;
    }
    aim(m, dir, sub(shown, from));
  }
}

// ---------------------------------------------------------------------------------------
// Цепь (WhipRope): верёвка из звеньев ScWhipNN, конец — в руке (WhipH)

const capsulesOf = (names, list) => list.map(([a, b, radius]) => ({ a: names.indexOf(a), b: names.indexOf(b), radius })).filter((c) => c.a >= 0 && c.b >= 0);

// кости prefix + номер подряд с нуля
function numbered(names, prefix, digits) {
  const bones = [];
  for (let i = 0, bone; (bone = names.indexOf(prefix + String(i).padStart(digits, '0'))) >= 0; i++) bones.push(bone);
  return bones;
}

function lineOf(bones, world) {
  const nodes = bones.map((bone) => head(world[bone]));
  const n = nodes.length;
  nodes.push(add(nodes[n - 1], sub(nodes[n - 1], nodes[n - 2])));
  return nodes;
}

class Whip {
  static find(names) {
    const links = numbered(names, 'ScWhip', 2);
    return names.includes('WhipH') && links.length >= 3 ? links : [];
  }

  constructor(names, links) {
    this.links = links;
    this.handle = names.indexOf('WhipH');
    this.guide = names.indexOf('WhipGuide');
    this.capsules = capsulesOf(names, [...LEGS, ...BODY]);
    this.pos = null;
    this.extra = 0;
    this.spin = 0; // скорость поворота модели, рад/с
    this.frames = [];
    this.lying = [];
    this.opened = [];
  }

  update(world, local, dt, ground, turn) {
    const n = this.links.length;
    const anim = lineOf(this.links, world);
    const rest = this.links.map((_, i) => Math.max(length(sub(anim[i + 1], anim[i])), 1e-4));
    const unit = rest.reduce((sum, v) => sum + v, 0) / WHIP.modelLength;
    const radius = WHIP.linkRadius * unit;
    if (!this.pos) {
      this.pos = anim.map((p) => [...p]);
      this.vel = anim.map(() => [0, 0, 0]);
      this.animPrev = anim;
    }
    const { pos, vel, lying, opened } = this;
    const { animPrev } = this;
    // Постамент крутится вместе с героем, и цепь на нём тоже: она не скользит. Висящую часть относит назад
    // только при разгоне (вперёд — при торможении) и на быстрой раскрутке — наружу. Земля и ступени без turns
    // стоят: то, что лежит на них, остаётся на месте, пока его не потянет остальная цепь.
    const spin = this.spin + (turn / Math.max(dt, 1e-4) - this.spin) * (1 - Math.exp(-dt / 0.08));
    const jerk = spin - this.spin;
    this.spin = spin;
    for (let i = 1; i <= n; i++) {
      if (lying[i]) continue;
      const [x, y] = pos[i];
      const fling = Math.min(spin * spin, (WHIP.gravity * 0.6) / Math.max(Math.hypot(x, y), 1e-3)) * dt;
      vel[i][0] += y * jerk + x * fling;
      vel[i][1] += -x * jerk + y * fling;
    }

    // насколько цепью управляет клип: по расстоянию WhipGuide от корня
    const lead = this.guide >= 0 ? clamp(length(head(local[this.guide])) / 0.42, 0, 0.985) : 0;
    const led = smooth(lead * 1.5);
    this.extra += (WHIP.longer * (1 - led) - this.extra) * (1 - Math.exp(-9 * dt));
    const stretch = 1 + this.extra;

    const steps = clamp(Math.ceil(dt / WHIP.step), 1, WHIP.maxSteps);
    const h = dt / steps;
    const air = Math.exp(-WHIP.damping * h);
    const calm = 1 - Math.exp(-WHIP.calm * (1 - lead) * h);
    const limit = (WHIP.freeSpeed + (WHIP.ledSpeed - WHIP.freeSpeed) * led) * unit;
    const sink = Math.exp(-WHIP.sink * (1 - led) * h);
    const grip = (WHIP.friction * WHIP.gravity * h * h * (1 - led)) / WHIP.iterations;
    const touch = radius * 0.4;
    const pull = 1 - (1 - lead) ** (h * 100);
    const capsules = this.capsules.map((c) => ({ a: head(world[c.a]), b: head(world[c.b]), radius: c.radius * unit + radius }));
    // лежит и то, что чуть выше опоры
    const rests = (p) => touchGround(p, ground, radius) || touchGround([p[0], p[1], p[2] - touch], ground, radius);

    const still = Math.max(...ground.map((s) => (s.turns ? -Infinity : s.z))) + radius + touch;

    for (let step = 1; step <= steps; step++) {
      const f = step / steps;
      for (let i = 1; turn && i <= n; i++) {
        if (!lying[i] || pos[i][2] > still) continue;
        pos[i] = turnZ(pos[i], -turn / steps);
        vel[i] = turnZ(vel[i], -turn / steps);
      }
      const old = pos.map((p) => [...p]);
      for (let i = 1; i <= n; i++) {
        const v = vel[i];
        v[2] -= WHIP.gravity * h;
        for (let k = 0; k < 3; k++) v[k] *= air;
        if (v[2] > 0) v[2] *= sink;
        const slower = lying[i] ? 0 : calm * (1 - (0.6 * i) / n);
        v[0] -= v[0] * slower;
        v[1] -= v[1] * slower;
        for (let k = 0; k < 3; k++) pos[i][k] += v[k] * h;
      }
      pos[0] = mix(animPrev[0], anim[0], f);
      if (pull > 0) for (let i = 1; i <= n; i++) pos[i] = mix(pos[i], mix(animPrev[i], anim[i], f), pull);

      for (let it = 0; it < WHIP.iterations; it++) {
        // длина звеньев: чётные и нечётные по очереди
        for (let odd = 0; odd < 2; odd++) {
          for (let i = odd; i < n; i += 2) {
            const d = sub(pos[i + 1], pos[i]);
            const len = Math.max(length(d), 1e-6);
            const longest = rest[i] * stretch;
            const shortest = longest * (WHIP.slack + (1 - WHIP.slack) * led);
            if (len <= longest && len >= shortest) continue;
            const k = (len - (len > longest ? longest : shortest)) / len;
            for (let c = 0; c < 3; c++) {
              if (i) pos[i][c] += d[c] * k * 0.5;
              pos[i + 1][c] -= d[c] * k * (i ? 0.5 : 1);
            }
          }
        }
        // кольца не складываются: соседние гнутся не больше чем градусов на 60
        for (let i = 1; it % 3 === 0 && i + 1 < n; i++) {
          const d = sub(pos[i + 2], pos[i]);
          const len = length(d);
          const closest = (rest[i] + rest[i + 1]) * stretch * WHIP.bend;
          if (len >= closest) opened[i] = true;
          else if (len < closest * 0.93 || !lying[i] || !lying[i + 1] || !lying[i + 2]) opened[i] = false;
          if (opened[i] || len < 1e-5) continue;
          for (let c = 0; c < 3; c++) {
            const spread = (d[c] * 0.25 * (closest - len)) / len;
            const m = ((pos[i][c] + pos[i + 2][c]) * 0.5 - pos[i + 1][c]) * 0.1;
            // правка — не движение: old сдвигается вместе, скорости цепь не получает
            [-spread - m * 0.5, m, spread - m * 0.5].forEach((shift, j) => {
              pos[i + j][c] += shift;
              old[i + j][c] += shift;
            });
          }
        }
        if (it % 4 === 0) for (const c of capsules) for (let i = 2; i <= n; i++) pushOut(pos[i], c.a, c.b, c.radius);
        for (let i = 1; i <= n; i++) {
          if (!rests(pos[i])) continue;
          // сухое трение
          const dx = pos[i][0] - old[i][0];
          const dy = pos[i][1] - old[i][1];
          const way = Math.hypot(dx, dy);
          const keep = way > grip ? grip / way : 1;
          pos[i][0] -= dx * keep;
          pos[i][1] -= dy * keep;
        }
      }
      // цепь не длиннее своих звеньев
      for (let i = 0; i < n; i++) {
        const d = sub(pos[i + 1], pos[i]);
        const len = length(d);
        const longest = rest[i] * stretch;
        if (len > longest) pos[i + 1] = add(pos[i], d, longest / len);
      }
      for (let i = 1; i <= n; i++) lying[i] = rests(pos[i]);
      for (let i = 1; i < n; i++) if (!lying[i]) pos[i] = mix(pos[i], mix(pos[i - 1], pos[i + 1], 0.5), 0.004);
      for (let i = 1; i <= n; i++) {
        vel[i] = mul(sub(pos[i], old[i]), 1 / h);
        if (lying[i]) vel[i][2] = Math.min(vel[i][2], 0);
        const speed = length(vel[i]);
        if (speed > limit) vel[i] = mul(vel[i], limit / speed);
      }
    }
    this.animPrev = anim;
    this.write(world, local, dt, led);
  }

  write(world, local, dt, led) {
    const { links, pos, frames, lying } = this;
    const grow = 1 + this.extra;
    let parent = world[this.handle];
    links.forEach((bone, i) => {
      const m = mat4.multiply(mat4.create(), parent, local[bone]);
      const to = sub(pos[i + 1], pos[i]);
      const from = i + 1 < links.length ? sub(head(mat4.multiply(mat4.create(), m, local[links[i + 1]])), head(m)) : to;
      aim(m, from, to);
      const size = length(to);
      if (size > 1e-5) {
        // поворот вокруг своей оси звено помнит: рука не крутит всю цепь
        const b = mul(to, 1 / size);
        if (frames[i] && i > 0) {
          const was = frames[i].m;
          aim(was, frames[i].dir, b);
          const now = [column(m, 0), column(m, 1)];
          const k = Math.abs(dot(now[0], b)) * length(now[1]) < Math.abs(dot(now[1], b)) * length(now[0]) ? 0 : 1;
          const old = column(was, k);
          const p = add(now[k], b, -dot(now[k], b));
          const q = add(old, b, -dot(old, b));
          let roll = Math.atan2(dot(b, cross(p, q)), dot(p, q));
          const loose = lying[i] ? 0.6 * (1 - led) : 0;
          const back = Math.exp(-((lying[i] ? 6 : 12) + 60 * led) * dt);
          roll -= Math.sign(roll) * Math.max(Math.abs(roll) - loose, 0) * (1 - back);
          rotate(m, b, roll);
        }
        frames[i] = { m: mat4.clone(m), dir: b };
      }
      setHead(m, pos[i]);
      parent = m;
      mat4.copy(world[bone], m);
      for (let k = 0; k < 12; k++) world[bone][k] *= grow;
    });
  }
}

// ---------------------------------------------------------------------------------------
// Хвост (TailRope): плавная линия поверх позы — запаздывает, обходит ноги, не уходит под землю

class Tail {
  static find(names) {
    const joints = numbered(names, 'ScTail', 1);
    return names.includes('Pelvis') && joints.length >= 4 ? joints : [];
  }

  constructor(names, joints) {
    this.joints = joints;
    this.root = names.indexOf('Pelvis');
    this.legs = capsulesOf(names, LEGS);
    this.animPrev = null;
  }

  // сдвиги отдельных узлов → плавный бугор вокруг них
  static spread(need) {
    const n = need.length;
    for (let i = 1; i < n; i++) need[i] = Math.max(need[i], need[i - 1] * 0.72);
    for (let i = n - 2; i >= 0; i--) need[i] = Math.max(need[i], need[i + 1] * 0.72);
    for (let pass = 0; pass < 2; pass++) {
      const was = [...need];
      for (let i = 0; i < n; i++) need[i] = 0.25 * was[Math.max(i - 1, 0)] + 0.5 * was[i] + 0.25 * was[Math.min(i + 1, n - 1)];
    }
    for (let i = 0; i < n; i++) need[i] *= 1.12 * Math.min(i / 2, 1);
  }

  static approach(shift, i, target, w, dt) {
    const x = shift.value[i] - target;
    const k = (shift.speed[i] + x * w) * dt;
    const e = Math.exp(-w * dt);
    shift.value[i] = Math.max(target + (x + k) * e, 0);
    shift.speed[i] = (shift.speed[i] - k * w) * e;
  }

  update(world, dt, ground, turn) {
    const { joints } = this;
    const n = joints.length;
    const anim = lineOf(joints, world);
    const way = [0];
    for (let i = 1; i <= n; i++) way[i] = way[i - 1] + length(sub(anim[i], anim[i - 1]));
    const unit = way[n] / TAIL.modelLength;
    if (unit < 1e-4) return;
    if (!this.animPrev) {
      const zeros = () => new Array(n + 1).fill(0);
      this.animPrev = anim;
      this.lag = anim.map(() => [0, 0, 0]);
      this.vel = anim.map(() => [0, 0, 0]);
      this.aside = { value: zeros(), speed: zeros() };
      this.lift = { value: zeros(), speed: zeros() };
    }
    const { lag, vel, aside, lift } = this;
    const nodes = [anim[0]];
    for (let i = 1; i <= n; i++) {
      const back = -turn * (1 - TAIL.carryTurn);
      const x = sub(turnZ(add(this.animPrev[i], lag[i]), back), anim[i]);
      vel[i] = turnZ(vel[i], back);
      const w = TAIL.root + ((TAIL.tip - TAIL.root) * way[i]) / way[n];
      const e = Math.exp(-w * dt);
      const k = mul(add(vel[i], x, w), dt);
      lag[i] = mul(add(x, k), e);
      vel[i] = mul(add(vel[i], k, -w), e);
      const most = way[i] * 0.45;
      const len = length(lag[i]);
      nodes[i] = len > 1e-5 ? add(anim[i], lag[i], (most * Math.tanh(len / most)) / len) : anim[i];
    }
    this.animPrev = anim;

    // в сторону от ног — всегда наружу
    let out = sub(anim[Math.floor((n * 2) / 3)], head(world[this.root]));
    out[2] = 0;
    const far = length(out);
    out = far > 1e-4 ? mul(out, 1 / far) : [0, 0, 0];
    const legs = this.legs.map((c) => ({ a: head(world[c.a]), ab: sub(head(world[c.b]), head(world[c.a])), radius: c.radius }));
    let need = new Array(n + 1).fill(0);
    for (let i = 2; i <= n && far > 1e-4; i++) {
      const thick = 0.037 - (0.008 * way[i]) / way[n] + (i >= n - 1 ? 0.022 : 0);
      for (const p of [nodes[i], mix(nodes[i], nodes[i - 1], 0.5)]) {
        let go = 0;
        for (let step = 0; step < 14; step++) {
          let inside = 0;
          const q = add(p, out, go);
          for (const { a, ab, radius } of legs) {
            const s = clamp(dot(sub(q, a), ab) / Math.max(dot(ab, ab), 1e-8), 0, 1);
            inside = Math.max(inside, (radius + thick) * unit - length(sub(q, add(a, ab, s))));
          }
          if (inside <= 0) break;
          go += Math.max(inside, 0.01 * unit);
        }
        need[i] = Math.max(need[i], go);
      }
    }
    Tail.spread(need);
    need = need.map((value, i) => {
      Tail.approach(aside, i, value, value > aside.value[i] ? 16 : 6, dt);
      nodes[i] = add(nodes[i], out, aside.value[i]);
      const [x, y, z] = nodes[i];
      const floor = ground.find((step) => Math.hypot(x, y) < step.radius).z;
      return Math.max(floor + (i >= n - 1 ? 0.04 : 0.022) * unit - z, 0);
    });
    Tail.spread(need);
    need.forEach((value, i) => {
      Tail.approach(lift, i, value, value > lift.value[i] ? 20 : 6, dt);
      nodes[i] = add(nodes[i], [0, 0, lift.value[i]]);
    });

    let at = anim[0];
    joints.forEach((bone, i) => {
      const from = sub(anim[i + 1], anim[i]);
      const to = sub(nodes[i + 1], nodes[i]);
      aim(world[bone], from, to);
      setHead(world[bone], at);
      at = add(at, length(to) > 1e-5 ? to : from, length(from) / Math.max(length(to) > 1e-5 ? length(to) : length(from), 1e-5));
    });
  }
}

// ---------------------------------------------------------------------------------------

// Кости цепи: её место задаёт физика, а не клип — в размер статуи поза цепи не идёт
export function ropeBones(names) {
  return new Set(Whip.find(names));
}

export class HeroPhysics {
  // physics — { springChains, rollingBones, order } из heroModel.js; ground — ступени опоры (touchGround)
  static create(skeleton, physics, scale, ground) {
    const p = new HeroPhysics(skeleton, physics, scale, ground);
    return p.springs || p.whip || p.tail || p.rolling.length ? p : null;
  }

  constructor(skeleton, { springChains, rollingBones, order }, scale, ground) {
    const { names } = skeleton;
    this.skeleton = skeleton;
    this.scale = scale;
    this.ground = ground;
    this.root = mat4.fromScaling(mat4.create(), [scale, scale, scale]);
    this.back = mat4.fromScaling(mat4.create(), [1 / scale, 1 / scale, 1 / scale]);
    const springs = new Springs(skeleton, order, springChains);
    this.springs = springs.byBone.size ? springs : null;
    this.rolling = rollingBones.map((r) => ({ ...r, bone: names.indexOf(r.boneName), angle: 0 })).filter((r) => r.bone >= 0 && r.spinSpeed && length(r.axis) > 1e-4);
    const links = Whip.find(names);
    this.whip = links.length ? new Whip(names, links) : null;
    const joints = Tail.find(names);
    this.tail = joints.length ? new Tail(names, joints) : null;
  }

  // После Skeleton.pose: правит позу костей (_world и pose) на dt секунд вперёд; turn — на сколько за это
  // время повернулась модель вокруг вертикали (рад, против часовой в её осях)
  update(pose, dt, turn = 0) {
    const { skeleton, root, scale, ground } = this;
    const { _world: world, _local: local, parents, count, invBind } = skeleton;
    dt = clamp(dt, 1e-4, MAX_DT);
    this.springs?.begin(dt, turn);
    for (let i = 0; i < count; i++) {
      const parent = parents[i] < 0 ? null : world[parents[i]];
      mat4.multiply(world[i], parent || root, local[i]);
      for (const r of this.rolling) {
        if (r.bone !== i) continue;
        const m = world[i];
        const axle = add(add(mul(column(m, 0), r.axis[0]), column(m, 1), r.axis[1]), column(m, 2), r.axis[2]);
        r.angle = (r.angle + ((r.spinSpeed * Math.PI) / 180) * dt) % (2 * Math.PI);
        rotate(m, mul(axle, 1 / length(axle)), r.angle);
      }
      this.springs?.apply(i, world, local, parent, scale);
    }
    this.springs?.end();
    this.whip?.update(world, local, dt, ground, turn);
    this.tail?.update(world, dt, ground, turn);
    for (let i = 0; i < count; i++) {
      mat4.multiply(world[i], this.back, world[i]);
      mat4.multiply(pose.subarray(i * 16, i * 16 + 16), world[i], invBind[i]);
    }
  }
}
