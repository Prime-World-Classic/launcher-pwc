// «Живая» Astra (владелец 03.12: «третий уровень нравится — и подтянуть кодом»). Настоящий Live2D/Spine требует
// рисунок по слоям; пока его нет — кадр (цельная картинка 384×512) натягивается на сетку в WebGL, и сетка мягко
// гнётся по зонам кадра:
//   - дыхание: верх тела чуть поднимается, грудь шире на вдохе;
//   - голова: лёгкий наклон вокруг шеи;
//   - волосы: длинные пряди по бокам колышутся, при ходьбе отстают от движения (lag), при остановке догоняют;
//   - смена кадра — плавное перетекание (кроме моргания и шагов);
//   - свет комнаты: тёплый у камина, прохладный у окна (warm: −1…1).
// Зоны — по доле ширины/высоты кадра: у всех кадров Astra в центре, ступни внизу, голова сверху, волосы по бокам.
// Нет WebGL — остаётся обычная картинка. prefers-reduced-motion — без колыханий (только смена кадров).

const VS = `
attribute vec2 aUV;
uniform float uT, uBreath, uSway, uLag, uTilt, uHairK, uFlip;
uniform vec4 uRect; // где в кадре лежит рисуемый кусок (x, y, w, h в долях кадра); весь кадр — 0,0,1,1
varying vec2 vUV;
void main() {
  vec2 uv = uRect.xy + aUV * uRect.zw;
  vec2 p = uv;
  float side = abs(uv.x - 0.5);
  // дыхание: всё выше бёдер поднимается как целое, ноги чуть тянутся; грудь чуть шире
  float upper = 1.0 - smoothstep(0.55, 0.95, uv.y);
  p.y -= uBreath * 0.0065 * upper;
  float chest = smoothstep(0.24, 0.34, uv.y) * (1.0 - smoothstep(0.44, 0.58, uv.y)) * (1.0 - smoothstep(0.08, 0.22, side));
  p.x += (uv.x - 0.5) * 0.018 * uBreath * chest;
  // голова: наклон вокруг шеи (верхние 30 % кадра)
  float head = 1.0 - smoothstep(0.2, 0.34, uv.y);
  vec2 neck = vec2(0.5, 0.32);
  float a = uTilt * head;
  vec2 d = p - neck;
  p = neck + vec2(d.x * cos(a) - d.y * sin(a) * 0.75, d.x * sin(a) * 0.75 + d.y * cos(a));
  // волосы: боковые пряди, ниже — сильнее; волна бежит сверху вниз
  float hair = uHairK * smoothstep(0.15, 0.33, side) * smoothstep(0.2, 0.6, uv.y) * (1.0 - smoothstep(0.93, 1.0, uv.y));
  float wave = sin(uT * 1.6 - uv.y * 5.0 + (uv.x > 0.5 ? 0.0 : 1.3));
  p.x += hair * (uSway * 0.011 * wave + uLag * 0.035 * smoothstep(0.25, 0.95, uv.y));
  p.y += hair * uSway * 0.004 * cos(uT * 1.6 - uv.y * 5.0);
  vUV = aUV;
  if (uFlip > 0.5) p.x = 1.0 - p.x;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}`;
const FS = `
precision mediump float;
uniform sampler2D uCur, uPrev;
uniform float uMix, uWarm;
varying vec2 vUV;
void main() {
  vec4 c = mix(texture2D(uPrev, vUV), texture2D(uCur, vUV), uMix);
  vec3 warm = c.rgb * vec3(1.1, 0.99, 0.86);
  vec3 cool = c.rgb * vec3(0.93, 0.97, 1.08);
  c.rgb = uWarm >= 0.0 ? mix(c.rgb, warm, uWarm) : mix(c.rgb, cool, -uWarm);
  gl_FragColor = c;
}`;

const GX = 24, GY = 32; // сетка

export class AstraPuppet {
  // img — источник кадров (остаётся в DOM, прячется); canvas — куда рисуется живая Astra
  constructor(img, canvas) {
    this.img = img;
    this.canvas = canvas;
    this.lag = 0; // текущий «отстающий» сдвиг волос
    this.lagTarget = 0;
    this.warm = 0;
    this.mix = 1;
    this.fadeMs = 160;
    this.reduce = Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    this.ok = this.init();
    if (!this.ok) return;
    this.onLoad = () => this.upload();
    img.addEventListener('load', this.onLoad);
    if (img.complete && img.naturalWidth) this.upload();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.t0 = performance.now();
    const loop = (now) => { this.raf = requestAnimationFrame(loop); this.draw(now); };
    this.raf = requestAnimationFrame(loop);
  }

  init() {
    const gl = this.canvas.getContext('webgl', { premultipliedAlpha: false, alpha: true, antialias: true });
    if (!gl) return false;
    this.gl = gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    try {
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      this.prog = p;
    } catch (e) {
      console.warn('astraPuppet:', e);
      return false;
    }
    gl.useProgram(this.prog);
    // сетка треугольников по uv 0..1
    const v = [];
    for (let y = 0; y < GY; y++) {
      for (let x = 0; x < GX; x++) {
        const u0 = x / GX, u1 = (x + 1) / GX, v0 = y / GY, v1 = (y + 1) / GY;
        v.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      }
    }
    this.count = v.length / 2;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog, 'aUV');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (const n of ['uT', 'uBreath', 'uSway', 'uLag', 'uTilt', 'uHairK', 'uRect', 'uCur', 'uPrev', 'uMix', 'uWarm', 'uFlip']) this.u[n] = gl.getUniformLocation(this.prog, n);
    const tex = (this.newTex = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      return t;
    });
    this.cur = tex();
    this.prev = tex();
    gl.enable(gl.BLEND);
    // прозрачность — отдельно: часть лица поверх кадра не должна делать саму Astra полупрозрачной по своему краю
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const k = Math.min(2, devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * k)), h = Math.max(1, Math.round(r.height * k));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      // новый размер очищает буфер WebGL, а кадр этого шага уже нарисован. В домике размер меняется
      // каждый шаг ходьбы (--fs, глубина комнаты) — без перерисовки здесь фигура мигала (тестер 17.12).
      // ResizeObserver срабатывает до отрисовки страницы, так что пустой кадр не показывается.
      if (this.t0) this.draw(performance.now());
    }
  }

  // новый кадр загружен: прошлый — во второй текстуре, перетекание fadeMs (моргание и шаги — сразу)
  upload() {
    const gl = this.gl;
    const name = (this.img.src.split('/').pop() || '').replace(/\.webp.*$/, '');
    const instant = /^(blink|walk-)/.test(name) || /^(blink|walk-)/.test(this.lastName || '');
    [this.cur, this.prev] = [this.prev, this.cur];
    gl.bindTexture(gl.TEXTURE_2D, this.cur);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.img);
    this.mix = instant || this.reduce || !this.lastName ? 1 : 0;
    this.fadeStart = performance.now();
    this.lastName = name;
    const m = this.img.src.match(/\/outfits\/([^/]+)\/full\//);
    this.loadRig(m ? m[1] : 'default');
  }

  // ---------- риг: части из правок генератором (tools/pw-convert/astra_face_parts.py → img/astra/rig/<образ>) ----------
  // Есть риг у образа — кадр idle рисуется по частям: подложка без боковых прядей, пряди отдельно (колышутся сильнее),
  // глаза (моргание) и рот (говорит) — поверх, с теми же наклоном головы и дыханием.
  loadRig(id) {
    if (this.rigId === id) return;
    this.rigId = id;
    this.rig = null;
    const base = new URL(`../../img/astra/rig/${id}/`, import.meta.url);
    fetch(new URL('parts.json', base)).then((r) => (r.ok ? r.json() : null)).then((meta) => {
      if (!meta || this.rigId !== id) return;
      const gl = this.gl;
      const rig = { meta, tex: {}, ready: 0, need: 0 };
      const load = (name, rect) => {
        rig.need++;
        const im = new Image();
        im.onload = () => {
          const t = this.newTex();
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
          rig.tex[name] = { t, rect };
          if (++rig.ready === rig.need && this.rigId === id) this.rig = rig;
        };
        im.src = new URL(name + '.webp', base).href;
      };
      const [W, H] = meta.size;
      if (meta.hair) { load('base', [0, 0, 1, 1]); load('hair', [0, 0, 1, 1]); }
      for (const [n, p] of Object.entries(meta.parts || {})) load(n, [p.x / W, p.y / H, p.w / W, p.h / H]);
    }).catch(() => {});
  }
  rigOn() {
    return Boolean(this.rig) && /^(idle|blink)$/.test(this.lastName || '');
  }
  // говорит: рот перебирает формы, пока идёт реплика
  talk(ms) {
    this.talkUntil = performance.now() + ms;
  }

  // ходьба: dir −1 влево, 1 вправо, 0 — стоит (волосы догоняют)
  walking(dir) {
    this.lagTarget = -dir;
  }

  draw(now) {
    const gl = this.gl;
    if (!this.canvas.isConnected) return this.destroy();
    const t = (now - this.t0) / 1000;
    const dt = Math.min(0.05, (now - (this.prevNow || now)) / 1000);
    this.prevNow = now;
    if (this.mix < 1) this.mix = Math.min(1, (now - this.fadeStart) / this.fadeMs);
    // волосы: пружинка к цели — при остановке перелетают и успокаиваются
    this.lagV = (this.lagV || 0) + ((this.lagTarget - this.lag) * 40 - (this.lagV || 0) * 7) * dt;
    this.lag += this.lagV * dt;
    const still = this.reduce ? 0 : 1;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(this.u.uT, t);
    gl.uniform1f(this.u.uBreath, still * (0.5 + 0.5 * Math.sin(t * 1.9)));
    gl.uniform1f(this.u.uSway, still);
    gl.uniform1f(this.u.uLag, still * this.lag);
    gl.uniform1f(this.u.uTilt, still * 0.014 * Math.sin(t * 0.55));
    gl.uniform1f(this.u.uWarm, this.warm);
    gl.uniform1f(this.u.uFlip, this.img.classList.contains('is-left') ? 1 : 0);
    gl.uniform1i(this.u.uCur, 0);
    gl.uniform1i(this.u.uPrev, 1);
    const piece = (tex, rect, hairK, prev = tex, mix = 1) => {
      gl.uniform4f(this.u.uRect, rect[0], rect[1], rect[2], rect[3]);
      gl.uniform1f(this.u.uHairK, hairK);
      gl.uniform1f(this.u.uMix, mix);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, prev);
      gl.drawArrays(gl.TRIANGLES, 0, this.count);
    };
    if (this.rigOn()) {
      const R = this.rig.tex;
      if (R.base) {
        piece(R.base.t, R.base.rect, 0.25);
        piece(R.hair.t, R.hair.rect, 1.8);
      } else piece(this.cur, [0, 0, 1, 1], 1);
      const eyes = this.eyesNow(now);
      if (eyes && R['eyes_' + eyes]) piece(R['eyes_' + eyes].t, R['eyes_' + eyes].rect, 0);
      const mouth = this.mouthNow(now);
      if (mouth && R['mouth_' + mouth]) piece(R['mouth_' + mouth].t, R['mouth_' + mouth].rect, 0);
    } else piece(this.cur, [0, 0, 1, 1], 1, this.prev, this.mix);
    // фильтр платья (перекраска) — тот же, что у картинки
    const f = this.img.style.filter || '';
    if (this.canvas.dataset.filter !== f) { this.canvas.dataset.filter = f; this.canvas.style.filter = f ? `${f} drop-shadow(0 1.5cqh 1.5cqh rgba(0, 0, 0, .45))` : ''; }
  }

  // моргание: полузакрыты → закрыты → полузакрыты, раз в 2,5–6 с
  eyesNow(now) {
    if (this.reduce) return null;
    if (!this.blinkAt || now > this.blinkAt + 220) this.blinkAt = now + 2500 + Math.random() * 3500;
    const k = now - this.blinkAt;
    if (k < 0) return null;
    return k < 50 ? 'half' : k < 150 ? 'closed' : 'half';
  }
  // рот: пока говорит — формы по очереди (как слоги), иначе закрыт; изредка улыбается
  mouthNow(now) {
    if ((this.talkUntil || 0) > now) {
      if (!this.syl || now > this.sylEnd) {
        const forms = ['a', 'o', 'i', null, 'a', 'i'];
        this.syl = forms[Math.floor(Math.random() * forms.length)] || 'closed';
        this.sylEnd = now + 80 + Math.random() * 70;
      }
      return this.syl === 'closed' ? null : this.syl;
    }
    if (!this.smileAt || now > this.smileAt + 2500) this.smileAt = now + 8000 + Math.random() * 10000;
    return now > this.smileAt ? 'smile' : null;
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.img.removeEventListener('load', this.onLoad);
  }
}
