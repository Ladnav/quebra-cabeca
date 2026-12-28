// Mesa de jogo: desenho em canvas e gestos de toque.
import * as P from './puzzle.js';
import { buildPiece, bakePiece, tableTexture, canvasOf, starSprite } from './art.js';
import { play } from './sound.js';

const Q = Math.PI / 2;
const ease = (t) => 1 - (1 - t) ** 3;
// Passa um pouco do ponto e volta, como peça que entra justa.
const settleEase = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Game {
  constructor(canvas, { state, img, prefs, onChange, onDone, insets }) {
    Object.assign(this, { canvas, s: state, img, prefs, onChange, onDone, insets });
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.layer = canvasOf(1, 1);
    this.probe = canvasOf(1, 1).getContext('2d');
    this.cw = state.w / state.cols; this.ch = state.h / state.rows;
    this.cell = Math.min(this.cw, this.ch); this.big = Math.max(this.cw, this.ch);
    this.cuts = P.makeCuts(state.cols, state.rows, state.w, state.h, state.seed);
    // Linhas internas do corte, para marcar no quadro o lugar de cada peça.
    this.marks = new Path2D();
    for (const e of [...this.cuts.hor.slice(1, -1).flat(), ...this.cuts.ver.flatMap((r) => r.slice(1, -1))]) {
      this.marks.moveTo(...e[0]);
      for (let i = 1; i < e.length; i += 3) this.marks.bezierCurveTo(...e[i], ...e[i + 1], ...e[i + 2]);
    }
    this.art = [];
    this.view = { x: 0, y: 0, s: 1 };
    this.scroll = 0; this.vel = 0; this.edges = false;
    this.ptr = new Map(); this.act = null; this.anims = new Map(); this.glow = null; this.shine = null;
    this.boardSet = new Set(); this.slotPos = new Map(); this.viewAnim = null; this.moving = false;
    this.settle = null; this.sparks = []; this.star = starSprite();
    this.setTable();
    this.off = new AbortController();
    const o = { signal: this.off.signal };
    canvas.addEventListener('pointerdown', (e) => this.down(e), o);
    canvas.addEventListener('pointermove', (e) => this.move(e), o);
    canvas.addEventListener('pointerup', (e) => this.up(e), o);
    canvas.addEventListener('pointercancel', (e) => this.up(e, true), o);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), o);
    canvas.addEventListener('wheel', (e) => this.wheel(e), { ...o, passive: false });
    // Também cobre o momento em que a tela aparece na passagem.
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    addEventListener('keydown', (e) => { if (e.key === 'r' && this.act?.type === 'drag') this.turn(this.act.g, 1, this.act.wx, this.act.wy); }, o);
  }

  async prepare(progress) {
    let t = performance.now();
    for (const p of this.s.pieces) {
      const a = this.art[p.id] = buildPiece(this.s, this.cuts, p);
      bakePiece(a, this.img, p.rot, this.cell);
      if (performance.now() - t > 24) {
        progress((p.id + 1) / this.s.pieces.length);
        await new Promise((r) => setTimeout(r));
        if (this.dead) return false;
        t = performance.now();
      }
    }
    this.resize();
    return true;
  }

  destroy() {
    this.dead = true; this.off.abort(); this.ro.disconnect(); cancelAnimationFrame(this.raf);
    // O Safari demora a devolver memória de canvas; zerar o tamanho libera na hora.
    for (const a of this.art) if (a) a.face.width = a.shadow.width = 0;
    this.layer.width = this.canvas.width = 0; if (this.board) this.board.c.width = 0; this.art = [];
  }

  setTable() { this.wood = this.ctx.createPattern(tableTexture(this.prefs.mesa), 'repeat'); this.dirty(); }

  resize() {
    if (this.dead || this.art.length < this.s.pieces.length) return;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    if (!W || !H) return;
    const first = !this.W, cx = (this.W / 2 - this.view.x) / this.view.s, cy = (this.H / 2 - this.view.y) / this.view.s;
    this.W = W; this.H = H; this.viewAnim = null;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    for (const c of [this.canvas, this.layer]) { c.width = Math.round(W * this.dpr); c.height = Math.round(H * this.dpr); }
    this.layout();
    if (first || this.fitted) this.fit(); else {
      this.fitScale = this.fitView().s;
      this.view.x = W / 2 - cx * this.view.s; this.view.y = H / 2 - cy * this.view.s;
    }
    this.dirty();
    // Mudar o tamanho apaga o canvas: desenha já, sem um quadro vazio.
    cancelAnimationFrame(this.raf); this.frame(performance.now());
  }

  /** Bandeja embaixo; em celular deitado, na lateral, para o quadro usar a altura toda. */
  layout() {
    this.in = this.insets();
    const { W, H } = this;
    this.side = W > H && H < 500;
    this.slot = this.side ? Math.max(62, Math.min(92, H * 0.215)) : Math.max(72, Math.min(124, H * 0.135, W * 0.215));
    const edge = this.side ? this.in.right : this.in.bottom;
    let size = this.slot + 14 + edge;
    if (this.s.done) size = Math.max(size, (this.side ? 220 : W < 700 ? 142 : 104) + edge);
    this.trayAt = (this.side ? W : H) - size;
    this.along = this.side ? H : W;
    this.tscale = (this.slot - 6) / (this.big * 1.5);
    this.slotPos.clear();
    this.clampScroll();
  }

  fitView() {
    const i = this.in, wide = this.W >= 700 && !this.side, m = this.side ? 12 : Math.min(28, this.W * 0.035);
    const x0 = this.side ? i.left + 74 : i.left + m, x1 = this.side ? this.trayAt - m : this.W - i.right - m;
    const y0 = this.side ? i.top + m : i.top + (wide ? 84 : 76), y1 = this.side ? this.H - i.bottom - m : this.trayAt - m;
    const s = Math.min((x1 - x0) / this.s.w, (y1 - y0) / this.s.h) * (wide ? 0.88 : 0.98);
    return { s, x: (x0 + x1 - this.s.w * s) / 2, y: (y0 + y1 - this.s.h * s) / 2 };
  }

  fit(smooth) {
    const to = this.fitView();
    this.fitScale = to.s; this.fitted = true;
    if (smooth && !calm.matches) this.viewAnim = { from: { ...this.view }, to, t0: performance.now(), dur: 420 };
    else { this.viewAnim = null; this.view = to; }
    this.dirty();
  }

  // ---------- quadros ----------
  dirty() { this.layerOk = false; this.tick(); }
  tick() { if (!this.raf && !this.dead) this.raf = requestAnimationFrame((t) => this.frame(t)); }

  frame(now) {
    this.raf = 0;
    if (this.dead || !this.W) return;
    this.more = false;
    const start = performance.now();
    for (const p of this.s.pieces) {
      if (this.art[p.id].baked === p.rot) continue;
      if (performance.now() - start > 7) { this.more = true; break; }
      bakePiece(this.art[p.id], this.img, p.rot, this.cell);
      if (!p.tray && !(this.act?.type === 'drag' && this.act.g === p.g)) this.layerOk = false;
    }
    let live = this.moving; this.moving = false;
    for (const [g, a] of this.anims) {
      a.k = 1 - ease(Math.min(1, (now - a.t0) / a.dur));
      if (now - a.t0 >= a.dur) { this.anims.delete(g); this.trySnap(g); }
      live = this.more = true;
    }
    if (this.viewAnim) {
      const { from, to, t0, dur } = this.viewAnim, t = Math.max(0, Math.min(1, (now - t0) / dur)), e = t * t * (3 - 2 * t);
      const z = from.s * (to.s / from.s) ** e, k = Math.abs(to.s - from.s) > 1e-6 ? (z - from.s) / (to.s - from.s) : e;
      this.view = t >= 1 ? { ...to } : { s: z, x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
      if (t >= 1) this.viewAnim = null;
      live = this.more = true;
    }
    if (!this.act && Math.abs(this.vel) > 0.2) { this.scroll += this.vel; this.vel *= 0.94; this.clampScroll(); this.more = true; }
    if (this.settle) {
      const t = (now - this.settle.t0) / this.settle.dur;
      if (t >= 1) this.settle = null; else this.settle.k = 1 - settleEase(Math.max(0, t));
      live = this.more = true;
    }
    const x = this.ctx, d = this.act?.type === 'drag' ? this.act : null;
    // Mesa em movimento é desenhada direto; parada, vem pronta de uma cópia.
    if (live) { this.layerOk = false; this.scene(x, d?.g); } else {
      if (!this.layerOk) { this.scene(this.layer.getContext('2d', { alpha: false }), d?.g); this.layerOk = true; }
      x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(this.layer, 0, 0);
    }
    this.tray(x);
    if (d) {
      const grow = Math.min(1, (now - d.t0) / 130);
      if (grow < 1) this.more = true;
      const m = d.pull, k = m ? m.f : 0;
      d.mx += ((m ? m.dx * k : 0) - d.mx) * 0.38; d.my += ((m ? m.dy * k : 0) - d.my) * 0.38;
      d.hot += (k - d.hot) * 0.3;
      const lean = calm.matches || d.many ? 0 : Math.max(-0.09, Math.min(0.09, d.vx * 0.006)) * (1 - k);
      d.tilt += (lean - d.tilt) * 0.22; d.vx *= 0.8;
      if (Math.abs(d.tilt) > 0.002 || Math.abs(d.hot - k) > 0.01) this.more = true;
      this.world(x);
      if (m && k > 0.02 && this.prefs.marcas) {
        // Lugar certo aceso, embaixo da peça.
        x.fillStyle = `rgba(255,208,92,${0.2 + k * 0.4})`; x.strokeStyle = `rgba(214,140,20,${0.45 + k * 0.55})`; x.lineWidth = 3.5 / this.view.s;
        for (const p of P.groupOf(this.s, d.g)) { x.save(); x.translate(p.x + m.dx, p.y + m.dy); x.rotate(p.rot * Q); x.fill(this.art[p.id].path); x.stroke(this.art[p.id].path); x.restore(); }
      }
      this.group(x, P.groupOf(this.s, d.g), { lift: ease(grow) * (1 - d.hot * 0.55), twist: d.twist + d.tilt, px: d.wx, py: d.wy, scale: d.from + (1 - d.from) * ease(grow), ox: d.mx, oy: d.my, hot: d.hot });
    }
    if (this.glow) {
      const k = 1 - (now - this.glow.t0) / 750;
      if (k <= 0) this.glow = null; else {
        this.more = true;
        this.world(x);
        x.strokeStyle = `rgba(255,226,140,${k * 0.95})`; x.fillStyle = `rgba(255,205,90,${k * k * 0.62})`; x.lineWidth = 3.5 / this.view.s;
        for (const id of this.glow.ids) {
          const p = this.s.pieces[id]; if (p.tray) continue;
          const [ox, oy] = this.shift(id);
          x.save(); x.translate(p.x + ox, p.y + oy); x.rotate(p.rot * Q);
          if (this.glow.mine.has(id)) { x.fill(this.art[id].path); x.stroke(this.art[id].path); }
          else { x.globalAlpha = 0.35; x.stroke(this.art[id].path); }
          x.restore();
        }
      }
    }
    if (this.sparks.length) { this.drawSparks(x, now); this.more = true; }
    if (this.shine) {
      const k = (now - this.shine) / 1500;
      if (k >= 1) { this.shine = null; this.onDone(); } else {
        this.more = true;
        this.world(x); x.save(); x.beginPath(); x.rect(0, 0, this.s.w, this.s.h); x.clip();
        const w = this.s.w * 0.35, c = -w + (this.s.w + this.s.h * 0.4 + w * 2) * k;
        const g = x.createLinearGradient(c - w, 0, c + w, w * 0.5);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,250,230,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.fillRect(0, 0, this.s.w, this.s.h); x.restore();
      }
    }
    if (this.more) this.tick();
  }

  /** Quanto falta para a peça chegar ao lugar, enquanto o ímã a puxa. */
  shift(id) {
    const o = this.settle?.off.get(id), k = this.settle?.k ?? 1;
    return o ? [o[0] * k, o[1] * k] : [0, 0];
  }

  /** Solta estrelas a partir do contorno das peças. Medidas em pontos de tela. */
  burst(ids, total) {
    if (calm.matches) return;
    const now = performance.now();
    for (let i = 0; i < total && this.sparks.length < 170; i++) {
      const p = this.s.pieces[ids[Math.floor(Math.random() * ids.length)]];
      const a = Math.random() * Math.PI * 2, r = this.cell * (0.35 + Math.random() * 0.25), v = 25 + Math.random() * 95;
      this.sparks.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 35,
        size: 9 + Math.random() * 19, spin: Math.random() * 2 - 1, t0: now + Math.random() * 130, life: 500 + Math.random() * 550 });
    }
    this.tick();
  }

  drawSparks(x, now) {
    this.sparks = this.sparks.filter((p) => now - p.t0 < p.life);
    this.world(x); x.save();
    const u = 1 / this.view.s;
    for (const p of this.sparks) {
      const t = (now - p.t0) / 1000, k = (now - p.t0) / p.life;
      if (t < 0) continue;
      const slow = (1 - Math.exp(-3 * t)) / 3, z = p.size * u * Math.max(0.6, Math.min(1, this.cell * this.view.s / 60)) * Math.min(1, k * 7) * (1 - k * 0.6);
      x.save();
      x.translate(p.x + p.vx * slow * u * 1.8, p.y + (p.vy * slow * 1.8 + 70 * t * t) * u);
      x.rotate(p.spin * t * 2);
      x.globalAlpha = Math.min(1, (1 - k) * 1.7) * (0.75 + 0.25 * Math.sin(now / 45 + p.size * 9));
      x.drawImage(this.star, -z, -z, z * 2, z * 2);
      x.restore();
    }
    x.restore();
  }

  world(x) { const { s, x: a, y: b } = this.view, d = this.dpr; x.setTransform(d * s, 0, 0, d * s, d * a, d * b); }

  /** Fundo do quadro com a foto clara e os recortes, pintado uma vez por nível de zoom. */
  boardImage() {
    const { w, h } = this.s, { guia, marcas } = this.prefs, s = this.view.s, b = this.board;
    const key = [guia, marcas, marcas ? Math.round(Math.log2(s) * 2) : 0].join();
    const same = b && b.guia === guia && b.marcas === marcas;
    const e = Math.min(w, h) * 0.016;
    // Durante a pinça usa a imagem que já existe; refaz quando os dedos saem.
    if (b && (b.key === key || (same && this.act?.type === 'pinch'))) { this.addLocked(b.c); return b.c; }
    this.boardSet.clear();
    const c = b?.c || canvasOf(w, h), x = c.getContext('2d', { alpha: false });
    this.board = { c, key, guia, marcas };
    x.fillStyle = '#d9cfbd'; x.fillRect(0, 0, w, h);
    if (guia) { x.globalAlpha = 0.2; x.drawImage(this.img, 0, 0); x.globalAlpha = 1; }
    if (marcas) {
      // Sulco: linha escura com um fio claro do lado oposto à luz.
      const lw = Math.max(1.1 / s, Math.min(2.4 / s, this.cell * 0.014));
      x.lineWidth = lw;
      x.save(); x.translate(lw * 0.8, lw * 0.8); x.strokeStyle = 'rgba(255,252,240,.6)'; x.stroke(this.marks); x.restore();
      x.strokeStyle = 'rgba(62,42,24,.5)'; x.stroke(this.marks);
    }
    for (const [i, a] of [[0.4, 0.16], [0.8, 0.1], [1.4, 0.07]]) {
      x.fillStyle = `rgba(30,16,6,${a})`; x.fillRect(0, 0, w, e * i); x.fillRect(0, 0, e * i, h);
    }
    this.addLocked(c);
    return c;
  }

  /** Peça presa vira parte da imagem do quadro: não pesa mais a cada quadro. */
  addLocked(c) {
    let x;
    for (const p of this.s.pieces) {
      const a = this.art[p.id];
      if (!p.locked || this.boardSet.has(p.id) || a.baked !== 0 || this.settle?.off.has(p.id)) continue;
      x ||= c.getContext('2d', { alpha: false });
      x.drawImage(a.face, p.x - a.ext, p.y - a.ext);
      this.boardSet.add(p.id);
    }
  }

  scene(x, skip) {
    const { s, view } = this, { w, h } = s;
    this.world(x);
    x.save();
    const ts = Math.max(w, h) / 1500;
    x.scale(ts, ts); x.fillStyle = this.wood;
    x.fillRect(-view.x / view.s / ts, -view.y / view.s / ts, this.W / view.s / ts, this.H / view.s / ts);
    x.restore();
    // quadro rebaixado
    const e = Math.min(w, h) * 0.016;
    x.fillStyle = 'rgba(40,22,10,.34)'; x.fillRect(-e, -e, w + e * 2, h + e * 2);
    x.drawImage(this.boardImage(), 0, 0);
    x.fillStyle = 'rgba(255,240,215,.4)'; x.fillRect(-e, h + e, w + e * 2, e * 0.25); x.fillRect(w + e, -e, e * 0.25, h + e * 2);
    this.group(x, P.groupOf(s, -1).filter((p) => !this.boardSet.has(p.id)), { flat: true });
    for (const g of s.order) if (g !== skip) {
      const a = this.anims.get(g), ps = P.groupOf(s, g);
      this.group(x, ps, a ? { twist: a.a0 * a.k, px: a.px, py: a.py } : {});
    }
  }

  group(x, ps, { flat, lift = 0, twist = 0, px = 0, py = 0, scale = 1, ox = 0, oy = 0, hot = 0 }) {
    if (!ps.length) return;
    const { view, cell } = this;
    const x0 = -view.x / view.s - this.big, y0 = -view.y / view.s - this.big, x1 = x0 + this.W / view.s + this.big * 2, y1 = y0 + this.H / view.s + this.big * 2;
    const vis = twist || scale !== 1 ? ps : ps.filter((p) => p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1);
    const each = (dx, dy, fn) => {
      x.save(); x.translate(dx + ox, dy + oy);
      if (twist) { x.translate(px, py); x.rotate(twist); x.translate(-px, -py); }
      for (const p of vis) {
        const [sx, sy] = this.settle ? this.shift(p.id) : [0, 0];
        x.save(); x.translate(p.x + sx, p.y + sy); x.rotate(p.rot * Q); if (scale !== 1) x.scale(scale, scale);
        fn(this.art[p.id]); x.restore();
      }
      x.restore();
    };
    if (!flat) {
      const so = cell * (0.035 + lift * 0.13);
      x.globalAlpha = 0.5 - lift * 0.14;
      each(so * 0.8, so, (a) => { const k = (1 + lift * 0.05) / a.sq; x.drawImage(a.shadow, -a.shadow.width / 2 * k, -a.shadow.height / 2 * k, a.shadow.width * k, a.shadow.height * k); });
      x.globalAlpha = 1;
      const th = cell * 0.028;
      x.fillStyle = '#8d7355'; each(th * 0.7, th, (a) => x.fill(a.path));
      x.fillStyle = '#b89b77'; each(th * 0.35, th * 0.5, (a) => x.fill(a.path));
    }
    each(0, 0, (a) => x.drawImage(a.face, -a.ext, -a.ext));
    if (hot > 0.03) {
      x.strokeStyle = `rgba(255,214,110,${hot * 0.9})`; x.lineWidth = 3 / view.s;
      each(0, 0, (a) => x.stroke(a.path));
    }
  }

  // ---------- bandeja ----------
  shown() { return this.edges ? this.s.tray.filter((i) => P.isEdge(this.s, this.s.pieces[i])) : this.s.tray; }
  trayPad() { return Math.max(12, (this.along - this.shown().length * this.slot) / 2); }
  clampScroll() {
    const max = Math.max(0, this.shown().length * this.slot + 24 - this.along);
    this.scroll = Math.max(0, Math.min(max, this.scroll));
  }
  slotCenter(i) {
    const a = this.trayPad() + (i + 0.5) * this.slot - this.scroll, b = this.trayAt + 8 + this.slot / 2;
    return this.side ? [b, a] : [a, b];
  }
  inTray(q, m = 0) { return (this.side ? q.x : q.y) >= this.trayAt + m; }

  tray(x) {
    const d = this.dpr, T = this.trayAt, side = this.side, L = this.along, deep = (side ? this.W : this.H) - T;
    // Retângulo ao longo da bandeja: a = posição no comprimento, b = profundidade a partir da borda.
    const bar = (a, b, la, lb) => (side ? x.fillRect(T + b, a, lb, la) : x.fillRect(a, T + b, la, lb));
    x.setTransform(d, 0, 0, d, 0, 0);
    const g = side ? x.createLinearGradient(T, 0, this.W, 0) : x.createLinearGradient(0, T, 0, this.H);
    g.addColorStop(0, '#3a2c22'); g.addColorStop(0.16, '#4a392c'); g.addColorStop(1, '#54422f');
    x.fillStyle = 'rgba(20,10,4,.22)'; bar(0, -5, L, 5);
    x.fillStyle = g; bar(0, 0, L, deep);
    x.fillStyle = '#c9a878'; bar(0, 0, L, 2.5);
    const list = this.shown(), k = this.tscale, pad = this.trayPad();
    if (this.trayAnim && performance.now() - this.trayAnim.t0 >= this.trayAnim.dur) this.trayAnim = null;
    for (let i = 0; i < list.length; i++) {
      // Ao tirar ou devolver uma peça, as outras deslizam para fechar ou abrir espaço.
      const id = list[i], goal = pad + (i + 0.5) * this.slot;
      let at = this.slotPos.get(id) ?? goal;
      at = calm.matches || Math.abs(goal - at) < 0.5 ? goal : at + (goal - at) * 0.24;
      if (at !== goal) this.more = true;
      this.slotPos.set(id, at);
      const a0 = at - this.scroll, b0 = T + 8 + this.slot / 2;
      if (a0 < -this.slot || a0 > L + this.slot) continue;
      const [cx, cy] = side ? [b0, a0] : [a0, b0], p = this.s.pieces[id], a = this.art[id];
      let extra = 0;
      if (this.trayAnim?.id === id) { extra = -Q * (1 - ease((performance.now() - this.trayAnim.t0) / this.trayAnim.dur)); this.more = true; }
      const put = (dx, dy) => { x.setTransform(d, 0, 0, d, 0, 0); x.translate(cx + dx, cy + dy); x.scale(k, k); x.rotate(p.rot * Q + extra); };
      put(2, 4); x.globalAlpha = 0.6;
      const q = 1 / a.sq; x.drawImage(a.shadow, -a.shadow.width / 2 * q, -a.shadow.height / 2 * q, a.shadow.width * q, a.shadow.height * q);
      x.globalAlpha = 1; put(1.2, 1.8); x.fillStyle = '#a5896a'; x.fill(a.path);
      put(0, 0); x.drawImage(a.face, -a.ext, -a.ext);
    }
    x.setTransform(d, 0, 0, d, 0, 0);
    if (!list.length && !this.s.done) {
      x.fillStyle = '#e9d9be'; x.font = '600 18px ui-rounded, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.save(); const b = T + 8 + this.slot / 2; x.translate(side ? b : L / 2, side ? L / 2 : b); if (side) x.rotate(-Q);
      x.fillText(this.s.tray.length ? 'As bordas já estão na mesa' : 'Todas as peças estão na mesa', 0, 0); x.restore();
    }
    const total = list.length * this.slot + 24;
    if (total > L) {
      const w = Math.max(36, L * L / total);
      x.fillStyle = 'rgba(233,217,190,.55)'; bar((L - w) * this.scroll / (total - L), 5, w, 3);
    }
  }

  // ---------- gestos ----------
  toWorld(x, y) { return [(x - this.view.x) / this.view.s, (y - this.view.y) / this.view.s]; }

  pick(wx, wy) {
    const near = 16 / this.view.s;
    let best = null, bd = this.cell / 2 + near;
    for (const g of [...this.s.order].reverse()) for (const p of P.groupOf(this.s, g)) {
      const dx = wx - p.x, dy = wy - p.y;
      if (Math.abs(dx) > this.big * 1.2 || Math.abs(dy) > this.big * 1.2) continue;
      const [lx, ly] = P.rotVec(dx, dy, -p.rot);
      if (this.probe.isPointInPath(this.art[p.id].path, lx, ly)) return p;
      // Peça pequena na tela: aceita toque um pouco fora dela.
      const dist = Math.hypot(dx, dy);
      if (this.cell * this.view.s < 60 && dist < bd) { bd = dist; best = p; }
    }
    return best;
  }

  pos(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  down(e) {
    if (this.s.done || !this.W || (e.button && e.pointerType === 'mouse')) return;
    const q = this.pos(e);
    if (this.ptr.size >= 2) return;
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* toque já terminou */ }
    this.ptr.set(e.pointerId, q);
    this.vel = 0; this.viewAnim = null;
    const a = this.act;
    if (this.ptr.size === 2) {
      if (a?.type === 'drag') {
        if (this.s.rotate) { const o = this.ptr.get(a.id); a.second = e.pointerId; a.ang = Math.atan2(q.y - o.y, q.x - o.x); a.base = a.twist; }
      } else if (a?.type !== 'tray') {
        const [m, n] = [...this.ptr.values()];
        this.act = { type: 'pinch', d: Math.hypot(m.x - n.x, m.y - n.y), mx: (m.x + n.x) / 2, my: (m.y + n.y) / 2 };
      }
      return;
    }
    const base = { id: e.pointerId, x0: q.x, y0: q.y, lx: q.x, ly: q.y, touch: e.pointerType !== 'mouse' };
    if (this.inTray(q)) {
      const i = Math.floor(((this.side ? q.y : q.x) + this.scroll - this.trayPad()) / this.slot), id = this.shown()[i];
      this.act = { ...base, type: 'tray', piece: i >= 0 ? id : undefined };
      return;
    }
    const [wx, wy] = this.toWorld(q.x, q.y), p = this.pick(wx, wy);
    this.act = p ? { ...base, type: 'press', g: p.g, piece: p.id } : { ...base, type: 'pan' };
  }

  move(e) {
    if (!this.ptr.has(e.pointerId)) return;
    const q = this.pos(e), a = this.act;
    this.ptr.set(e.pointerId, q);
    if (!a) return;
    if (a.type === 'pinch') {
      if (this.ptr.size < 2) return;
      const [m, n] = [...this.ptr.values()], d = Math.hypot(m.x - n.x, m.y - n.y), mx = (m.x + n.x) / 2, my = (m.y + n.y) / 2;
      this.zoom(d / (a.d || 1), a.mx, a.my, mx - a.mx, my - a.my);
      Object.assign(a, { d, mx, my });
      return;
    }
    if (a.type === 'drag' && e.pointerId === a.second) {
      const o = this.ptr.get(a.id); let t = Math.atan2(q.y - o.y, q.x - o.x) - a.ang;
      t = Math.atan2(Math.sin(t), Math.cos(t));
      a.twist = a.base + t; a.base = a.twist; a.ang += t; this.tick();
      return;
    }
    if (e.pointerId !== a.id) return;
    const dx = q.x - a.lx, dy = q.y - a.ly, far = Math.hypot(q.x - a.x0, q.y - a.y0);
    if (a.type === 'pan') {
      if (!a.go && far < 5) return;
      a.go = true; this.zoom(1, 0, 0, dx, dy);
    } else if (a.type === 'press' && far > 7) {
      this.startDrag(a, a.g, 1); this.dragTo(q);
    } else if (a.type === 'drag') this.dragTo(q);
    else if (a.type === 'tray') {
      if (!a.go && far < 8) return;
      const out = this.side ? a.x0 - q.x : a.y0 - q.y, slide = Math.abs(this.side ? q.y - a.y0 : q.x - a.x0);
      if (a.piece !== undefined && ((!a.go && out > slide * 0.8) || !this.inTray(q, -12))) {
        this.vel = 0;
        const p = P.takeFromTray(this.s, a.piece), [wx, wy] = this.toWorld(q.x, q.y);
        // No toque, a peça fica um pouco acima do dedo para não ser coberta.
        p.x = wx; p.y = wy - (a.touch ? this.cell * 0.25 + 14 / this.view.s : 0);
        this.clampScroll();
        this.startDrag(a, p.g, Math.min(3, this.tscale / this.view.s)); a.wx = wx; a.wy = wy;
        play('pega'); this.dirty(); return;
      }
      const v = this.side ? dy : dx;
      a.go = true; this.scroll -= v; this.vel = -v; this.clampScroll(); this.tick();
    }
    a.lx = q.x; a.ly = q.y;
  }

  /** Alcance do ímã. Pode ser grande: só vale para o lugar certo da peça. */
  reach() { return Math.min(this.cell * 0.6, Math.max(this.cell * 0.5, 30 / this.view.s)); }

  startDrag(a, g, from) {
    this.anims.delete(g);
    P.raise(this.s, g);
    this.settle = null;
    const [wx, wy] = this.toWorld(a.lx, a.ly);
    Object.assign(a, { type: 'drag', g, from, wx, wy, twist: 0, t0: performance.now(),
      mx: 0, my: 0, hot: 0, pull: null, tilt: 0, vx: 0, many: P.groupOf(this.s, g).length > 1 });
    if (from === 1) play('pega');
    this.dirty();
  }

  dragTo(q) {
    const a = this.act;
    const [wx, wy] = this.toWorld(Math.max(0, Math.min(this.W, q.x)), Math.max(0, Math.min(this.H, q.y)));
    P.moveGroup(this.s, a.g, wx - a.wx, wy - a.wy);
    a.vx += (wx - a.wx) * this.view.s;
    a.wx = wx; a.wy = wy;
    const R = this.reach(), m = !this.inTray(q) && Math.abs(a.twist) < 0.02 ? P.magnet(this.s, a.g, R) : null;
    // Puxa na borda do alcance e, da metade para dentro, segura a peça no lugar.
    if (m) { const t = Math.min(1, (1 - m.d / R) * 2.2); m.f = t * t * (3 - 2 * t); }
    a.pull = m;
    this.tick();
  }

  up(e, cancelled) {
    if (!this.ptr.delete(e.pointerId)) return;
    const a = this.act;
    if (!a) return;
    if (a.type === 'pinch') {
      const [rest] = this.ptr;
      this.act = rest ? { type: 'pan', go: true, id: rest[0], x0: rest[1].x, y0: rest[1].y, lx: rest[1].x, ly: rest[1].y } : null;
      this.dirty(); return;
    }
    if (a.type === 'drag' && e.pointerId === a.second) { a.second = null; return; }
    if (e.pointerId !== a.id) return;
    this.act = null;
    if (a.type === 'press' && !cancelled && this.s.rotate) {
      const ps = P.groupOf(this.s, a.g), xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
      P.raise(this.s, a.g);
      this.turn(a.g, 1, (Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
    } else if (a.type === 'tray' && !a.go && !cancelled && a.piece !== undefined && this.s.rotate) {
      const p = this.s.pieces[a.piece];
      p.rot = (p.rot + 1) % 4; this.trayAnim = { id: p.id, t0: performance.now(), dur: calm.matches ? 1 : 170 };
      play('gira'); this.tick(); this.onChange();
    } else if (a.type === 'drag') this.drop(a);
    else this.tick();
  }

  drop(a) {
    const ps = P.groupOf(this.s, a.g);
    if (this.inTray({ x: a.lx, y: a.ly }) && ps.length === 1) {
      const k = Math.round(a.twist / Q);
      ps[0].rot = (((ps[0].rot + k) % 4) + 4) % 4;
      const list = this.shown(), i = Math.max(0, Math.round(((this.side ? a.ly : a.lx) + this.scroll - this.trayPad()) / this.slot));
      const at = i < list.length ? this.s.tray.indexOf(list[i]) : this.s.tray.length;
      P.returnToTray(this.s, ps[0].id, at);
      this.slotPos.set(ps[0].id, (this.side ? a.ly : a.lx) + this.scroll);
      play('solta'); this.dirty(); this.onChange(); return;
    }
    if (Math.abs(a.twist) > 0.02) {
      const k = Math.round(a.twist / Q);
      P.rotateGroup(this.s, a.g, k, a.wx, a.wy);
      this.animate(a.g, a.twist - k * Q, a.wx, a.wy);
      this.dirty(); this.onChange(); return;
    }
    if (!this.trySnap(a.g, a.mx, a.my)) { play('solta'); this.dirty(); this.onChange(); }
  }

  turn(g, k, px, py) {
    const old = this.anims.get(g);
    P.rotateGroup(this.s, g, k, px, py);
    if (this.act?.type !== 'drag') this.animate(g, (old ? old.a0 * (old.k ?? 1) : 0) - k * Q, px, py);
    play('gira'); this.dirty(); this.onChange();
  }

  animate(g, a0, px, py) { this.anims.set(g, { a0, k: 1, px, py, t0: performance.now(), dur: calm.matches ? 1 : 170 }); this.tick(); }

  trySnap(g, mx = 0, my = 0) {
    if (this.act?.type === 'drag' && this.act.g === g) return false;
    const mine = new Set(P.groupOf(this.s, g).map((p) => p.id)), before = this.s.pieces.map((p) => [p.x, p.y]);
    const ids = P.snap(this.s, g, this.reach());
    if (!ids) return false;
    const off = new Map();
    for (const id of ids) {
      const p = this.s.pieces[id], ox = before[id][0] - p.x + (mine.has(id) ? mx : 0), oy = before[id][1] - p.y + (mine.has(id) ? my : 0);
      off.set(id, [ox, oy]);
    }
    this.settle = { off, k: 1, t0: performance.now(), dur: calm.matches ? 1 : 190 };
    // O grupo sob o dedo pode ter sido unido a este.
    if ((this.act?.type === 'drag' || this.act?.type === 'press') && !P.groupOf(this.s, this.act.g).length) this.act = null;
    this.glow = { ids, mine, t0: performance.now() };
    this.burst([...mine], Math.min(60, 20 + mine.size * 4));
    { const p = this.s.pieces[[...mine][0]]; play('encaixa', ((p.x * this.view.s + this.view.x) / this.W) * 2 - 1); } this.dirty(); this.onChange();
    if (this.s.done) this.finish();
    return true;
  }

  finish() { this.act = null; this.layout(); this.fit(true); this.shine = performance.now() + 250; this.burst(this.s.pieces.map((p) => p.id), 110); play('fim'); }

  zoom(f, cx, cy, dx, dy) {
    const v = this.view, s = Math.max(this.fitScale * 0.45, Math.min(this.fitScale * 9, v.s * f)), k = s / v.s;
    v.x = cx - (cx - v.x) * k + dx; v.y = cy - (cy - v.y) * k + dy; v.s = s;
    const w = this.s.w * s, h = this.s.h * s;
    v.x = Math.max(-w - this.W * 0.2, Math.min(this.W * 1.2, v.x)); v.y = Math.max(-h - this.H * 0.1, Math.min(this.H * 1.1, v.y));
    this.fitted = false; this.viewAnim = null; this.moving = true; this.dirty();
  }

  wheel(e) {
    e.preventDefault();
    const q = this.pos(e);
    if (this.inTray(q)) { this.scroll += e.deltaY + e.deltaX; this.clampScroll(); this.tick(); }
    else if (this.act?.type !== 'drag') this.zoom(Math.exp(-e.deltaY * 0.0015), q.x, q.y, 0, 0);
  }

  /** Devolve à bandeja as peças soltas que ainda não se uniram. */
  collect() {
    for (const g of [...this.s.order]) { const ps = P.groupOf(this.s, g); if (ps.length === 1) { this.anims.delete(g); P.returnToTray(this.s, ps[0].id); } }
    this.dirty(); this.onChange();
  }

  setEdges(v) { this.edges = v; this.scroll = 0; this.slotPos.clear(); this.tick(); }
}
