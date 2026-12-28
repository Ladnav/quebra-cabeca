/* Kit de transições: um objeto da tela leva à próxima. Sem dependências.
   Uso e exemplos em GUIA.md. */
(function () {
  'use strict';
  const calmo = matchMedia('(prefers-reduced-motion: reduce)');
  const TAU = Math.PI * 2, prende = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
  const sorteio = s => () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const curvas = { reta: t => t, suave: t => t * t * (3 - 2 * t), sai: t => 1 - (1 - t) ** 3, entra: t => t * t * t, passa: t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2 };

  // ---------- Tempo ----------
  let anims = [], rodando = false;
  function anda(dur, fn, curva = curvas.suave, atraso = 0) {
    if (calmo.matches || document.hidden) { fn(1); return Promise.resolve(); }
    return new Promise(fim => { anims.push({ ini: performance.now() + atraso * 1000, dur: dur * 1000, fn, curva, fim }); if (!rodando) { rodando = true; requestAnimationFrame(laco); } });
  }
  function laco() {
    const n = performance.now(), vivos = anims; anims = [];
    for (const a of vivos) { const p = prende((n - a.ini) / a.dur); if (n >= a.ini) a.fn(p >= 1 ? 1 : a.curva(p)); if (p >= 1) a.fim(); else anims.push(a); }
    if (anims.length) requestAnimationFrame(laco); else rodando = false;
  }
  const espera = s => anda(s, () => {});
  function termina() { anims.splice(0).forEach(a => { a.fn(1); a.fim(); }); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) termina(); }); // Aba escondida para o relógio e prenderia a pessoa no meio da passagem.

  // ---------- Letras ----------
  // Cada letra vira uma peça. O leitor de tela recebe o texto inteiro, uma vez só.
  class Letras {
    constructor(el) {
      this.el = el; this.texto = el.textContent.trim(); el.textContent = '';
      const lido = document.createElement('span'), visto = document.createElement('span'); lido.className = 'tr-lido'; lido.textContent = this.texto; visto.setAttribute('aria-hidden', 'true'); this.pecas = [];
      this.texto.split(/\s+/).forEach((palavra, i) => {
        if (i) visto.append(' '); const p = document.createElement('span'); p.className = 'tr-palavra';
        for (const letra of palavra) { const s = document.createElement('span'); s.className = 'tr-letra'; s.textContent = letra; p.append(s); this.pecas.push(s); }
        visto.append(p);
      });
      el.append(lido, visto);
    }
    // As letras são cortadas uma depois da outra, da esquerda para a direita.
    monta(dur = .55) {
      const n = this.pecas.length, passo = dur * .6 / n, cada = dur - passo * (n - 1); if (calmo.matches) return Promise.resolve();
      return Promise.all(this.pecas.map((s, i) => { s.style.clipPath = 'inset(-20% 110% -20% -10%)'; return anda(cada, t => { s.style.clipPath = t >= 1 ? '' : `inset(-20% ${110 - 120 * t}% -20% -10%)`; }, curvas.sai, i * passo); }));
    }
    // A pancada passa de letra em letra a partir do ponto x da janela.
    bate(x) {
      const caixa = this.el.getBoundingClientRect(), px = x ?? caixa.left + caixa.width / 2, larg = caixa.width || 1;
      const medidas = this.pecas.map(s => { const r = s.getBoundingClientRect(); return [Math.abs(r.left + r.width / 2 - px), r.height]; });
      return Promise.all(this.pecas.map((s, i) => { const [d, h] = medidas[i], lado = i % 2 ? 1 : -1; return anda(.42, t => { const k = Math.sin(t * Math.PI); s.style.transform = t >= 1 ? '' : `translateY(${-k * h * .32 * Math.exp(-d / larg)}px) rotate(${k * 12 * lado}deg)`; }, curvas.sai, d / larg * .16); }));
    }
  }

  // ---------- Desenho das passagens ----------
  function talho(c, x, y, ang, comp, larg, cor) { // Marca de goiva: fina na entrada, larga no meio, fina na saída.
    const cs = Math.cos(ang), sn = Math.sin(ang), p = (a, b) => [x + cs * a - sn * b, y + sn * a + cs * b];
    c.fillStyle = cor; c.beginPath(); c.moveTo(...p(-comp / 2, 0)); c.quadraticCurveTo(...p(comp * .1, -larg), ...p(comp / 2, larg * .1)); c.quadraticCurveTo(...p(comp * .05, larg * .7), ...p(-comp / 2, 0)); c.fill();
  }
  function desenhaCortes(c, W, H, cores, p) {
    if (cores.length > 1) { // Duas cores ou mais: faixas retas em pé, que descem desencontradas.
      const n = Math.max(6, Math.round(W / 110)), l = W / n, r = sorteio(91);
      for (let i = 0; i < n; i++) { const h = H * 1.02 * curvas.suave(prende(p * 1.5 - r() * .5)); if (h > 0) { c.fillStyle = cores[i % cores.length]; c.fillRect(i * l - .5, 0, l + 1, h); } }
      return;
    }
    if (p >= 1) { c.fillStyle = cores[0]; c.fillRect(0, 0, W, H); return; }
    const u = Math.max(30, H / 20), n = Math.ceil(H / u), r = sorteio(91);
    for (let i = 0; i <= n; i++) for (let k = 0; k < 2; k++) { const q = prende(p * 1.7 - r() * .7), l = W * 1.35 * q, dy = (r() - .5) * u * .4, a = (r() - .5) * .03; if (l > 4) talho(c, k ? W * 1.17 - l / 2 : -W * .17 + l / 2, i * u + dy, a + (k ? Math.PI : 0), l, u * 1.4 * Math.min(1, q * 2), cores[0]); }
  }
  function cacos(W, H, x, y) { // Pedaços em volta do ponto da pancada. A rachadura é torta: linha reta viraria um leque de raios.
    const r = sorteio(63), n = 7, fora = Math.hypot(W, H) * 1.15, veias = Array.from({ length: n }, (_, i) => {
      const a = (i + (r() - .5) * .5) / n * TAU, meio = fora * (.15 + r() * .15), em = (d, giro) => [x + Math.cos(a + giro) * d, y + Math.sin(a + giro) * d]; let lado = r() < .5 ? -1 : 1;
      const torta = (de, ate, passos, largo) => Array.from({ length: passos }, (_, k) => { lado = -lado; return em(mix(de, ate, (k + .6 + r() * .4) / (passos + .4)), lado * largo * (.6 + r() * .6)); });
      return { dentro: [[x, y], ...torta(0, meio, 3, .24), em(meio, 0)], fora: [em(meio, 0), ...torta(meio, fora * .75, 5, .11), em(fora, 0)] };
    });
    const L = []; veias.forEach((v, i) => { const w = veias[(i + 1) % n], p = v.fora[0], q = w.fora[0], k = .82 + r() * .3, m = [x + ((p[0] + q[0]) / 2 - x) * k, y + ((p[1] + q[1]) / 2 - y) * k]; L.push([...v.dentro, m, ...w.dentro.slice(1).reverse()], [...v.fora, ...w.fora.slice().reverse(), m]); });
    const pecas = L.map(pts => { const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length, d = Math.hypot(cx - x, cy - y) || 1; return { pts: pts.map(p => [p[0] - cx, p[1] - cy]), cx, cy, vx: (cx - x) / d * W * (.35 + r() * .3), vy: (cy - y) / d * H * .3 - H * (.25 + r() * .25), giro: (r() - .5) * 2.4 }; });
    pecas.veias = veias.map(v => [...v.dentro, ...v.fora.slice(1)]); return pecas;
  }
  function desenhaVeias(c, veias, p) { // Cada rachadura corre do ponto da pancada para fora.
    for (const v of veias) { const n = (v.length - 1) * p; c.beginPath(); c.moveTo(...v[0]); for (let i = 1; i <= Math.ceil(n); i++) { const k = Math.min(1, n - i + 1); c.lineTo(mix(v[i - 1][0], v[i][0], k), mix(v[i - 1][1], v[i][1], k)); } c.stroke(); }
  }
  function desenhaCacos(c, H, L, t, cor, borda) {
    for (const k of L) { c.save(); c.translate(k.cx + k.vx * t, k.cy + k.vy * t + H * 2.6 * t * t); c.rotate(k.giro * t); c.beginPath(); k.pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.fillStyle = cor; c.strokeStyle = t > 0 && borda || cor; c.lineWidth = t > 0 && borda ? 6 : 1.5; c.lineJoin = 'round'; c.fill(); c.stroke(); c.restore(); }
  }

  // Fita: um caminho só, em idas e vindas, que pinta a tela inteira.
  function caminhoDaFita(W, H, aoContrario) {
    const n = Math.max(3, Math.round(H / (Math.min(W, H) * .17))), h = H / n, L = [], passos = 26;
    for (let i = 0; i < n; i++) for (let k = 0; k <= passos; k++) { const q = k / passos, u = i % 2 ? 1 - q : q; L.push([mix(-h * .9, W + h * .9, u), (i + .5) * h + Math.sin(q * Math.PI * 2 + i) * h * .13]); }
    return { pts: aoContrario ? L.map(p => [W - p[0], H - p[1]]) : L, larg: h * 1.5, passos };
  }
  function desenhaFita(c, f, a, b, cor, borda) {
    const n = f.pts.length - 1, i0 = a * n, i1 = b * n; if (i1 - i0 < .01) return;
    const em = i => { const j = Math.min(n - 1, Math.floor(i)), k = i - j; return [mix(f.pts[j][0], f.pts[j + 1][0], k), mix(f.pts[j][1], f.pts[j + 1][1], k)]; };
    // Faixa inteira vira imagem na primeira vez. Só a que está em movimento é desenhada por curva: muitas curvas por quadro engasgam.
    const faixa = (g, L) => { for (const [r, tom] of [[f.larg / 2, borda], [f.larg * .45, cor]]) { g.fillStyle = tom; g.beginPath(); L.forEach((p, i) => i ? g.lineTo(p[0], p[1] - r) : g.moveTo(p[0], p[1] - r)); for (let i = L.length - 1; i >= 0; i--) g.lineTo(L[i][0], L[i][1] + r); g.fill(); for (const p of [L[0], L[L.length - 1]]) { g.beginPath(); g.arc(p[0], p[1], r, 0, TAU); g.fill(); } } };
    f.prontas ??= {}; const d = c.getTransform().a, W = c.canvas.width / d;
    for (let k = 0; k <= n; k += f.passos + 1) {
      const x = Math.max(i0, k), y = Math.min(i1, k + f.passos); if (y <= x) continue; const L = [em(x)]; for (let i = Math.floor(x) + 1; i < y; i++) L.push(f.pts[i]); L.push(em(y));
      if (x > k || y < k + f.passos) { faixa(c, L); continue; }
      const topo = Math.min(...L.map(p => p[1])) - f.larg / 2 - 2, alt = Math.max(...L.map(p => p[1])) + f.larg / 2 + 2 - topo; let v = f.prontas[k];
      if (!v) { v = f.prontas[k] = document.createElement('canvas'); v.width = c.canvas.width; v.height = Math.ceil(alt * d); const g = v.getContext('2d'); g.scale(d, d); g.translate(0, -topo); faixa(g, L); }
      c.drawImage(v, 0, topo, W, v.height / d);
    }
  }
  // Líquido: duas cristas desencontradas. O nível vai de 0 a 1 e a tela fica toda coberta em 1.
  function desenhaLiquido(c, W, H, nivel, tempo, cores, deCima) {
    c.save(); if (deCima) { c.translate(0, H); c.scale(1, -1); } const amp = Math.min(W, H) * .045;
    cores.forEach((cor, i) => { const y = mix(H + amp * 2.2, -amp * 2.2, prende(nivel * (1 + (cores.length - 1) * .12) - i * .12)), f = tempo * 7 + i * 2; c.fillStyle = cor; c.beginPath(); c.moveTo(0, H + 2); for (let x = 0; x <= W + 12; x += 12) c.lineTo(x, y + Math.sin(x / W * 7 + f) * amp + Math.sin(x / W * 13 - f * 1.4) * amp * .45); c.lineTo(W + 12, H + 2); c.fill(); }); c.restore();
  }
  // Quebra-cabeça: peças de encaixe que cobrem a tela.
  function fazPecas(W, H, foco) {
    const lado = Math.max(92, Math.sqrt(W * H / 38)), nx = Math.ceil(W / lado), ny = Math.ceil(H / lado), w = W / nx, h = H / ny, r = sorteio(417), sinal = (i, j, k) => (Math.imul(i * 7 + j * 13 + k * 5, 2654435761) >>> 9) & 1 ? 1 : -1, L = [], longe = Math.hypot(W, H);
    const borda = (q, x0, y0, x1, y1, s) => { // Lado com um dente no meio. Os vizinhos usam o mesmo sinal e por isso encaixam.
      const dx = x1 - x0, dy = y1 - y0, nxv = dy, nyv = -dx, p = (u, v) => [x0 + dx * u + nxv * v * s, y0 + dy * u + nyv * v * s]; if (!s) { q.lineTo(x1, y1); return; }
      q.lineTo(...p(.38, 0)); q.bezierCurveTo(...p(.44, .05), ...p(.3, .2), ...p(.5, .21)); q.bezierCurveTo(...p(.7, .2), ...p(.56, .05), ...p(.62, 0)); q.lineTo(x1, y1);
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const q = new Path2D(), x = -w / 2, y = -h / 2; q.moveTo(x, y); borda(q, x, y, x + w, y, j ? -sinal(i, j - 1, 1) : 0); borda(q, x + w, y, x + w, y + h, i < nx - 1 ? sinal(i, j, 0) : 0); borda(q, x + w, y + h, x, y + h, j < ny - 1 ? sinal(i, j, 1) : 0); borda(q, x, y + h, x, y, i ? -sinal(i - 1, j, 0) : 0); q.closePath();
      const cx = (i + .5) * w, cy = (j + .5) * h, a = Math.atan2(cy - H / 2, cx - W / 2) + (r() - .5) * .9; L.push({ q, cx, cy, lado: Math.max(w, h), fx: cx + Math.cos(a) * longe * .75, fy: cy + Math.sin(a) * longe * .75, giro: (r() - .5) * 5, ordem: Math.hypot(cx - foco[0], cy - foco[1]) / longe, tom: i + j });
    }
    return L;
  }
  function preparaPecas(L, W, H, d, cores, linha, imagem) { // Recortar a cada quadro engasga. Cada peça é recortada uma vez só.
    for (const k of L) {
      const m = k.lado * .85, v = k.v = document.createElement('canvas'); v.width = v.height = Math.ceil(m * 2 * d); const g = v.getContext('2d'); g.scale(d, d); g.translate(m, m);
      if (imagem) { g.save(); g.clip(k.q); g.drawImage(imagem, -k.cx, -k.cy, W, H); g.restore(); } else { g.fillStyle = cores[k.tom % cores.length]; g.fill(k.q); } g.strokeStyle = linha; g.lineWidth = 2; g.stroke(k.q); k.m = m;
    }
  }
  function desenhaPecas(c, L, t) {
    for (const k of L) { const p = curvas.sai(prende(t * 1.6 - k.ordem * .6)); if (p <= 0) continue; c.save(); c.translate(mix(k.fx, k.cx, p), mix(k.fy, k.cy, p)); c.rotate(k.giro * (1 - p)); c.drawImage(k.v, -k.m, -k.m, k.m * 2, k.m * 2); c.restore(); }
  }

  // Enxame: o texto e as figuras marcadas viram pontos, lidos de um desenho feito fora da tela.
  const rgb = v => (v.match(/[\d.]+/g) || []).map(Number), opaca = v => { const n = rgb(v); return n.length >= 3 && n[3] !== 0 ? n.slice(0, 3) : null; };
  function lePontos(tela, W, H, x0, y0) {
    const cv = document.createElement('canvas'), L = []; cv.width = Math.ceil(W); cv.height = Math.ceil(H); const g = cv.getContext('2d', { willReadFrequently: true }); let area = 0;
    const colhe = (tom, fino) => { L.push({ fino, d: g.getImageData(0, 0, cv.width, cv.height).data, tom }); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); };
    tela.querySelectorAll('[data-letras]').forEach(e => {
      const st = getComputedStyle(e); g.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`; g.textBaseline = 'alphabetic';
      e.querySelectorAll('.tr-letra').forEach(l => { const r = l.getBoundingClientRect(), m = g.measureText(l.textContent), a = m.fontBoundingBoxAscent, d = m.fontBoundingBoxDescent; g.fillText(l.textContent, r.left - x0, r.top - y0 + (r.height - a - d) / 2 + a); });
      colhe(rgb(st.color).slice(0, 3), parseFloat(st.fontSize) * .085); // Palavra pequena pede ponto menor para continuar legível.
    });
    tela.querySelectorAll('path[data-pontos]').forEach(e => { // O traço do SVG vai para o lugar em que aparece na página.
      const st = getComputedStyle(e), m = e.getScreenCTM(), q = new Path2D(e.getAttribute('d')); if (!m) return; g.setTransform(m.a, m.b, m.c, m.d, m.e - x0, m.f - y0);
      if (st.fill !== 'none') g.fill(q); if (st.stroke !== 'none') { g.lineWidth = parseFloat(st.strokeWidth); g.lineCap = st.strokeLinecap; g.lineJoin = st.strokeLinejoin; g.stroke(q); } colhe(opaca(st.fill !== 'none' ? st.fill : st.stroke) || [255, 255, 255]);
    });
    for (const { d } of L) for (let i = 3; i < d.length; i += 16) if (d[i] > 128) area += 4;
    const passo = Math.max(3.2, Math.sqrt(area / 1500)), P = [];
    for (const { d, tom, fino = passo } of L) { const u = Math.max(2.4, Math.min(passo, fino)); for (let y = u / 2; y < cv.height; y += u) for (let x = u / 2; x < cv.width; x += u) if (d[(Math.floor(y) * cv.width + Math.floor(x)) * 4 + 3] > 128) P.push([x, y, tom, u * .42]); }
    return P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }

  // Trilhas de placa: linhas paralelas com desvios a 45 graus, que nascem na coluna do botão.
  function fazTrilhas(W, H, foco) {
    const h = Math.max(22, H / 24), r = sorteio(733), lado = s => { const L = [[0, 0]]; let x = 0, y = 0; const fim = W + h * 6; while (x < fim) { x += h * (2 + r() * 4); L.push([x, y]); const novo = y > h ? -h : y < -h ? h : (r() < .5 ? -1 : 1) * h * (1 + Math.floor(r() * 2)); x += Math.abs(novo - y); y = novo; L.push([x, y]); } return L.map(p => [p[0] * s, p[1]]); };
    const D = [lado(1), lado(-1)], L = []; for (let i = -4; i * h < H + h * 4; i++) for (const pts of D) L.push({ pts: pts.map(p => [foco[0] + p[0], i * h + p[1]]), atraso: Math.abs(i * h - foco[1]) / H * .45, curta: r() * .12 }); return { L, h, fim: W + h * 6 };
  }
  function desenhaTrilhas(c, T, de, ate, larg, cores) { // de e ate vão de 0 a 1 ao longo de cada linha.
    const pontas = [], anda = (k, v) => prende(v * 1.57 - k.atraso - k.curta) * T.fim, linha = (k, a, b) => { let ini = false, dentro = null; for (let i = 1; i < k.pts.length; i++) { const p = k.pts[i - 1], q = k.pts[i], x = k.pts[0][0], u = Math.abs(p[0] - x), v = Math.abs(q[0] - x); if (v <= a || u >= b || u === v) continue; const e = n => { const f = (n - u) / (v - u); return [mix(p[0], q[0], f), mix(p[1], q[1], f)]; }; if (!ini) { c.moveTo(...e(Math.max(a, u))); ini = true; } dentro = e(Math.min(b, v)); c.lineTo(...dentro); } return dentro; };
    // Todas as linhas em um traço só por cor. Um traço por linha engasga em celular.
    c.lineCap = 'butt'; c.lineJoin = 'miter';
    c.strokeStyle = cores[0]; c.lineWidth = T.h * larg; c.beginPath(); for (const k of T.L) { const a = anda(k, de), b = anda(k, ate); if (b > a) { const p = linha(k, a, b); if (p && b < T.fim) pontas.push(p); } } c.stroke();
    c.strokeStyle = cores[1]; c.lineWidth = T.h * .16; c.stroke();
    for (const [r, tom] of [[.3, cores[1]], [.13, cores[0]]]) { c.fillStyle = tom; c.beginPath(); for (const p of pontas) { c.moveTo(p[0] + T.h * r, p[1]); c.arc(...p, T.h * r, 0, TAU); } c.fill(); }
  }

  // Módulos: a tela vira um código quadriculado, com os três marcadores nos cantos.
  function fazModulos(W, H, foco) {
    const l = Math.max(13, Math.min(W, H) / 29), nx = Math.ceil(W / l), ny = Math.ceil(H / l), r = sorteio(2207), L = [], longe = Math.hypot(W, H);
    const marca = (i, j) => { for (const [a, b] of [[1, 1], [nx - 9, 1], [1, ny - 9]]) { const x = i - a, y = j - b; if (x >= 0 && y >= 0 && x < 8 && y < 8) { if (x > 6 || y > 6) return 0; const k = Math.max(Math.abs(x - 3), Math.abs(y - 3)); return k === 2 ? 0 : 1; } } return null; };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) L.push({ x: i * l, y: j * l, cheio: marca(i, j) ?? (r() < .5 ? 1 : 0), ordem: Math.hypot((i + .5) * l - foco[0], (j + .5) * l - foco[1]) / longe * .72 + r() * .28 }); return { L, l };
  }

  // ---------- Kit ----------
  function cria(palco, op = {}) {
    if (typeof palco === 'string') palco = document.querySelector(palco);
    if (!palco) throw new Error('Kit de transições: o palco não existe na página.');
    const cor = op.cor || getComputedStyle(palco).color, telas = {}, letras = new WeakMap(), pilha = [], objetos = {};
    const cv = document.createElement('canvas'), c = cv.getContext('2d'); cv.className = 'tr-camada'; cv.setAttribute('aria-hidden', 'true'); palco.classList.add('tr-palco'); palco.append(cv);
    let atual = null, ocupado = false, W = 0, H = 0;
    palco.querySelectorAll('[data-tela]').forEach(t => { telas[t.dataset.tela] = t; t.classList.add('tr-tela'); t.hidden = true; });
    palco.querySelectorAll('[data-letras]').forEach(e => letras.set(e, new Letras(e)));

    const acha = (tela, alvo) => !alvo ? null : typeof alvo === 'string' ? telas[tela].querySelector(alvo) : alvo;
    function caixa(el) { const p = palco.getBoundingClientRect(); if (!el) return { x: W / 2 - 40, y: H / 2 - 40, w: 80, h: 80 }; const r = el.getBoundingClientRect(); return { x: r.left - p.left, y: r.top - p.top, w: r.width || 1, h: r.height || 1 }; }
    function limpa() { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); const d = cv.width / (W || 1); c.scale(d, d); }
    function mede() { W = palco.clientWidth; H = palco.clientHeight; const d = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * d); cv.height = Math.round(H * d); limpa(); }
    function mostra(nome) { for (const n in telas) { telas[n].hidden = n !== nome; for (const k of ['transform', 'transformOrigin', 'opacity', 'zIndex', 'clipPath', 'filter', 'backfaceVisibility']) telas[n].style[k] = ''; } atual = nome; objetos[nome]?.volta(); }
    const toda = () => ({ x: -W * .06, y: -H * .06, w: W * 1.12, h: H * 1.12 });
    const entre = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t) });
    const titulos = nome => [...telas[nome].querySelectorAll('[data-letras][data-monta]')].map(e => letras.get(e));

    const passagens = {
      // A câmera anda: x 1 vai para a direita, y 1 desce, y -1 sobe.
      async camera(de, para, o) {
        const x = Number(o.x) || 0, y = Number(o.y) || (x ? 0 : 1), A = telas[de], B = telas[para]; B.hidden = false;
        await anda(.65, t => { A.style.transform = `translate(${-x * t * 100}%,${-y * t * 100}%)`; B.style.transform = `translate(${x * (1 - t) * 100}%,${y * (1 - t) * 100}%)`; }); mostra(para);
      },
      // Cortes cobrem a tela e recuam. Mais de uma cor vira faixa reta.
      async cortes(de, para, o) {
        const cores = [].concat(o.cor || cor), pinta = p => { limpa(); desenhaCortes(c, W, H, cores, p); };
        await anda(.5, pinta, curvas.reta); mostra(para); await anda(.45, t => pinta(1 - t), curvas.reta);
      },
      // O objeto clicado cresce até cobrir tudo e pousa em outro elemento.
      async objeto(de, para, o) {
        const a = caixa(acha(de, o.de)), pinta = (q, t) => { limpa(); c.save(); c.translate(q.x + q.w / 2, q.y + q.h / 2); c.rotate((o.giro || 0) * Math.sin(t * Math.PI)); if (o.desenha) o.desenha(c, q.w, q.h); else { c.fillStyle = [].concat(o.cor || cor)[0]; c.fillRect(-q.w / 2, -q.h / 2, q.w, q.h); } c.restore(); };
        await anda(.45, t => pinta(entre(a, toda(), t), t), curvas.entra); mostra(para);
        const b = caixa(acha(para, o.para)); await anda(.5, t => pinta(entre(toda(), b, t), t), curvas.sai);
      },
      // A câmera chega perto de um elemento, que já é o da próxima tela.
      async aproxima(de, para, o) {
        const A = telas[de], B = telas[para]; B.style.opacity = 0; B.hidden = false; const a = caixa(acha(de, o.de)), b = caixa(acha(para, o.para)), ca = [a.x + a.w / 2, a.y + a.h / 2], cb = [b.x + b.w / 2, b.y + b.h / 2]; B.style.zIndex = 1;
        await anda(.95, t => { const x = mix(ca[0], cb[0], t), y = mix(ca[1], cb[1], t), larg = mix(a.w, b.w, t), s = larg / a.w, z = larg / b.w; A.style.transform = `translate(${x - ca[0] * s}px,${y - ca[1] * s}px) scale(${s})`; B.style.transform = `translate(${x - cb[0] * z}px,${y - cb[1] * z}px) scale(${z})`; B.style.opacity = prende(t * 2 - .5); }); mostra(para);
      },
      // O objeto cobre a tela, racha e cai em pedaços. Na volta, os pedaços se juntam.
      async quebra(de, para, o) {
        const cheia = [].concat(o.cor || cor)[0], alvo = q => { limpa(); c.save(); c.translate(q.x + q.w / 2, q.y + q.h / 2); if (o.desenha) o.desenha(c, q.w, q.h); else { c.fillStyle = cheia; c.beginPath(); c.ellipse(0, 0, q.w / 2, q.h / 2, 0, 0, TAU); c.fill(); } c.restore(); };
        const redonda = q => { const d = Math.min(Math.max(q.w, q.h), Math.min(q.w, q.h) * 1.6); return { x: q.x + (q.w - d) / 2, y: q.y + (q.h - d) / 2, w: d, h: d }; }, cobre = q => { const d = Math.hypot(W, H) * 2.3; return { x: q.x + q.w / 2 - d / 2, y: q.y + q.h / 2 - d / 2, w: d, h: d }; }, cai = (L, t) => { limpa(); desenhaCacos(c, H, L, t, cheia, o.borda); };
        const racha = (L, p) => { limpa(); c.fillStyle = cheia; c.fillRect(0, 0, W, H); c.strokeStyle = o.borda || 'rgba(0,0,0,.45)'; c.lineWidth = 5; c.lineJoin = 'miter'; desenhaVeias(c, L.veias, p); };
        if (o.volta) {
          telas[para].style.visibility = 'hidden'; telas[para].hidden = false; const b = redonda(caixa(acha(para, o.para))); telas[para].hidden = true; telas[para].style.visibility = ''; const L = cacos(W, H, b.x + b.w / 2, b.y + b.h / 2);
          await anda(.6, t => cai(L, 1 - t), curvas.sai); mostra(para); await anda(.45, t => alvo(entre(cobre(b), b, t)), curvas.sai); return;
        }
        const a = redonda(caixa(acha(de, o.de))), L = cacos(W, H, a.x + a.w / 2, a.y + a.h / 2);
        await anda(.45, t => alvo(entre(a, cobre(a), t)), curvas.entra); await anda(.24, t => racha(L, t), curvas.reta); await espera(.08); mostra(para); await anda(.85, t => cai(L, t), curvas.reta);
      },
      // Uma fita atravessa a tela em idas e vindas, cobre tudo e segue viagem.
      async fita(de, para, o) {
        const [a, b = 'rgba(0,0,0,.28)'] = [].concat(o.cor || cor), f = caminhoDaFita(W, H, o.volta), pinta = (i, j) => { limpa(); desenhaFita(c, f, i, j, a, b); };
        await anda(.8, t => pinta(0, t), curvas.suave); mostra(para); await anda(.7, t => pinta(t, 1), curvas.suave);
      },
      // Um líquido sobe, cobre a tela e escoa. Na volta, vem de cima.
      async enche(de, para, o) {
        const cores = [].concat(o.cor || cor), pinta = (n, t) => { limpa(); desenhaLiquido(c, W, H, n, t, cores, o.volta); };
        await anda(.8, t => pinta(curvas.suave(t), t), curvas.reta); mostra(para); await anda(.8, t => pinta(1 - curvas.suave(t), 1 + t), curvas.reta);
      },
      // Peças de encaixe chegam de fora, montam uma imagem e vão embora.
      async pecas(de, para, o) {
        const q = caixa(acha(de, o.de)), L = fazPecas(W, H, [q.x + q.w / 2, q.y + q.h / 2]), cores = [].concat(o.cor || cor), linha = o.borda || 'rgba(0,0,0,.35)'; let imagem = null;
        if (o.desenha) { imagem = document.createElement('canvas'); imagem.width = cv.width; imagem.height = cv.height; const g = imagem.getContext('2d'), d = cv.width / W; g.scale(d, d); g.translate(W / 2, H / 2); o.desenha(g, W, H); }
        const pinta = t => { limpa(); if (t >= 1) { c.fillStyle = cores[0]; c.fillRect(0, 0, W, H); } desenhaPecas(c, L, t); }; preparaPecas(L, W, H, cv.width / W, cores, linha, imagem);
        await anda(.95, pinta, curvas.reta); await espera(.16); mostra(para); await anda(.75, t => pinta((1 - t) * .999), curvas.suave);
      },
      // O texto se desfaz em pontos, que voam em bando e escrevem a próxima tela.
      async pontos(de, para, o) {
        const A = telas[de], B = telas[para], p0 = palco.getBoundingClientRect(); B.style.visibility = 'hidden'; B.hidden = false; const a = lePontos(A, W, H, p0.left, p0.top), b = lePontos(B, W, H, p0.left, p0.top); B.hidden = true; B.style.visibility = '';
        const ceu = t => opaca(getComputedStyle(t).backgroundColor) || opaca(getComputedStyle(palco).backgroundColor) || [255, 255, 255], ca = ceu(A), cb = ceu(B), n = Math.max(a.length, b.length), r = sorteio(311), meio = [[W / 2, H / 2, cb, 1.2]], escolhe = (P, i) => (P.length ? P : meio)[Math.floor(i * (P.length || 1) / n)];
        const L = Array.from({ length: n }, (_, i) => ({ a: escolhe(a, i), b: escolhe(b, i), k: r() })), tom = (x, y, t) => `rgb(${x.map((v, i) => Math.round(mix(v, y[i], t))).join(',')})`, amp = Math.min(W, H) * .2;
        const pinta = (t, fundo) => {
          limpa(); const e = curvas.suave(prende((t - .15) / .7)); c.globalAlpha = fundo; c.fillStyle = tom(ca, cb, e); c.fillRect(0, 0, W, H); c.globalAlpha = 1;
          for (const k of L) { const q = curvas.suave(prende(t * 1.5 - k.a[0] / W * .38 - k.k * .12)), v = Math.sin(q * Math.PI), f = k.a[0] / W * 5 + k.a[1] / H * 3, x = mix(k.a[0], k.b[0], q) + Math.sin(f + q * 4) * amp * v * (.5 + k.k * .6), y = mix(k.a[1], k.b[1], q) + Math.cos(f * 1.3 + q * 3) * amp * v * (.5 + k.k * .6), z = mix(k.a[3], k.b[3], q) * (1 - v * .3); c.fillStyle = tom(k.a[2], k.b[2], q); c.beginPath(); c.arc(x, y, Math.max(1, z), 0, TAU); c.fill(); }
        };
        await anda(.16, t => pinta(0, t), curvas.reta); await anda(1.5, t => pinta(t, 1), curvas.reta); mostra(para); await anda(.2, t => { pinta(1, 1 - t); cv.style.opacity = 1 - t; }, curvas.reta); cv.style.opacity = '';
      },
      // Um código quadriculado se espalha a partir do toque, cobre tudo e se apaga.
      async modulos(de, para, o) {
        const q = caixa(acha(de, o.de)), [a, b = '#fff'] = [].concat(o.cor || cor), M = fazModulos(W, H, [q.x + q.w / 2, q.y + q.h / 2]), pinta = (i, j) => { limpa(); for (const k of M.L) if (k.ordem < i && k.ordem >= j) { c.fillStyle = k.cheio ? a : b; c.fillRect(k.x, k.y, M.l + .6, M.l + .6); } };
        await anda(.6, t => pinta(t * 1.01, 0), curvas.reta); await espera(.18); mostra(para); await anda(.6, t => pinta(2, t * 1.01), curvas.reta);
      },
      // Trilhas correm pela tela, a placa se fecha por baixo delas e depois tudo segue até a borda.
      async trilhas(de, para, o) {
        const q = caixa(acha(de, o.de)), [a, b = '#fff'] = [].concat(o.cor || cor), T = fazTrilhas(W, H, [q.x + q.w / 2, q.y + q.h / 2]), pinta = (i, j, l) => { limpa(); if (l >= 1.6) { c.fillStyle = a; c.fillRect(0, 0, W, H); } desenhaTrilhas(c, T, i, j, l, [a, b]); };
        await anda(.75, t => pinta(0, t, .5), curvas.suave); await anda(.22, t => pinta(0, 1, mix(.5, 1.6, t))); mostra(para); await anda(.22, t => pinta(0, 1, mix(1.59, .5, t))); await anda(.6, t => pinta(t, 1, .5), curvas.suave);
      },
      // A próxima tela é impressa em camadas, de baixo para cima, por um bico que vai e volta.
      async camadas(de, para, o) {
        const [, B] = dupla(de, para, o), n = Math.max(8, Math.round(H / 62)), h = H / n, [tom, bico = '#2b2f33'] = [].concat(o.cor || cor); B.style.zIndex = 1;
        await vaivem(o, 1.5, t => {
          const v = Math.min(n - .0001, curvas.suave(t) * n), i = Math.floor(v), f = t >= 1 ? 1 : v - i, ida = i % 2 === 0, x = ida ? f * W : (1 - f) * W, base = H - i * h, topo = base - h; limpa();
          B.style.clipPath = t >= 1 ? 'none' : `polygon(0 ${H}px,0 ${ida ? topo : base}px,${x}px ${ida ? topo : base}px,${x}px ${ida ? base : topo}px,${W}px ${ida ? base : topo}px,${W}px ${H}px)`; if (t <= 0 || t >= 1) return;
          c.strokeStyle = tom; c.lineCap = 'round'; const g = h * .3; c.lineWidth = g; c.beginPath(); c.moveTo(ida ? 0 : W, topo + g / 2); c.lineTo(x, topo + g / 2); c.stroke(); if (i) { c.beginPath(); c.moveTo(x, base + g / 2); c.lineTo(ida ? W : 0, base + g / 2); c.stroke(); }
          c.save(); c.translate(x, topo); if (o.desenha) o.desenha(c, h, h); else { const u = Math.max(30, h * .8); c.fillStyle = bico; c.beginPath(); c.moveTo(-u * .12, 0); c.lineTo(u * .12, 0); c.lineTo(u * .42, -u * .5); c.lineTo(u * .42, -u * .8); c.lineTo(-u * .42, -u * .8); c.lineTo(-u * .42, -u * .5); c.fill(); c.fillRect(-u * .7, -u * 1.9, u * 1.4, u * .95); c.fillStyle = tom; c.fillRect(-u * .1, -u * 2.6, u * .2, u * .7); } c.restore();
        }); mostra(para);
      },
      // Uma barra varre a tela. Logo atrás dela, a próxima aparece como leitura do aparelho e só depois ao natural.
      async varre(de, para, o) {
        const [, B] = dupla(de, para, o), K = copia(B), faixa = Math.max(110, W * .3), barra = Math.max(8, W * .012), tom = [].concat(o.cor || cor)[0]; B.style.zIndex = K.style.zIndex = 1; K.style.filter = o.filtro || 'invert(1)';
        try { await vaivem(o, 1.25, t => { const x = curvas.suave(t) * (W + faixa + barra), corta = (a, b) => `polygon(${a}px 0,${b}px 0,${b}px 100%,${a}px 100%)`; B.style.clipPath = corta(0, Math.max(0, x - faixa)); K.style.clipPath = corta(Math.max(0, x - faixa), Math.max(0, x)); limpa(); if (t > 0 && t < 1) { c.fillStyle = tom; c.fillRect(x - barra, 0, barra, H); } }); } finally { K.remove(); } mostra(para);
      },
      // A próxima tela aparece por um recorte que cresce a partir do elemento.
      async janela(de, para, o) {
        const [, B, a] = dupla(de, para, o), m = [a.x + a.w / 2, a.y + a.h / 2], lado = Math.min(a.w, a.h) / 2, F = recorte(o.forma, 1, 1), fim = longe(...m) / F.dentro * 1.03; B.style.zIndex = 1;
        await vaivem(o, .75, t => { const r = lado * (fim / lado) ** curvas.suave(t) * prende(t * 6); B.style.clipPath = F.corta(m[0], m[1], r, r); }); mostra(para);
      },
      // A câmera entra por um buraco da cena: porta, escotilha, letra O.
      async atravessa(de, para, o) {
        const [A, B, a] = dupla(de, para, o), m = [a.x + a.w / 2, a.y + a.h / 2], rx = a.w / 2, ry = a.h / 2, F = recorte(o.forma, rx, ry), S = Math.hypot(W, H) / 2 / F.dentro * 1.06; B.style.zIndex = 1;
        await vaivem(o, 1, t => {
          const e = curvas.suave(t), s = S ** e, x = mix(m[0], W / 2, e), y = mix(m[1], H / 2, e), chega = prende(t * 5), precisa = Math.max((Math.abs(x - W / 2) + rx * s) / (W / 2), (Math.abs(y - H / 2) + ry * s) / (H / 2)), z = prende(Math.max(mix(.72, 1, e), precisa));
          A.style.transform = `translate(${x - m[0] * s}px,${y - m[1] * s}px) scale(${s})`; const px = W / 2 * (1 - z), py = H / 2 * (1 - z); B.style.transform = `translate(${px}px,${py}px) scale(${z})`; B.style.clipPath = F.corta((x - px) / z, (y - py) / z, rx * s / z * chega, ry * s / z * chega);
        }); mostra(para);
      },
      // A tela gira na dobradiça: x para página de livro, y para folhinha de parede.
      async vira(de, para, o) {
        const [A, B] = dupla(de, para, o), v = o.volta ? -1 : 1, y = (Number(o.y) || 0) * v, x = Number(o.x) * v || (y ? 0 : 1); A.style.zIndex = 1; A.style.backfaceVisibility = 'hidden'; A.style.transformOrigin = y ? (y > 0 ? '50% 0' : '50% 100%') : x > 0 ? '0 50%' : '100% 50%';
        await vaivem(o, .8, t => { const e = curvas.suave(t); A.style.transform = `perspective(${Math.max(W, H) * 1.6}px) ${y ? `rotateX(${(y > 0 ? 1 : -1) * 90 * e}deg)` : `rotateY(${(x > 0 ? -1 : 1) * 90 * e}deg)`}`; A.style.filter = `brightness(${1 - e * .35})`; B.style.filter = `brightness(${mix(.55, 1, e)})`; }); mostra(para);
      },
      // A tela se parte em duas. O corte pode ser rasgado ou reto, como porta de elevador.
      async rasga(de, para, o) {
        const [A] = dupla(de, para, o), reto = o.corte === 'reto', K = copia(A), r = sorteio(57), n = reto ? 1 : 26, L = Array.from({ length: n + 1 }, (_, i) => [W / 2 + (reto ? 0 : Math.sin(i * .5) * W * .025 + (r() - .5) * 26), H * i / n]); L[0][1] = -4; L[n][1] = H + 4; A.style.zIndex = K.style.zIndex = 1;
        const poli = (lado, desl) => `polygon(${[[lado < 0 ? -4 : W + 4, -4], ...L.map(p => [p[0] + desl, p[1]]), [lado < 0 ? -4 : W + 4, H + 4]].map(p => `${p[0]}px ${p[1]}px`).join(',')})`;
        A.style.clipPath = poli(-1, reto ? .5 : 0); K.style.clipPath = poli(1, 0); A.style.transformOrigin = K.style.transformOrigin = '0 0'; const tom = [].concat(o.cor || '#fffdf8')[0];
        try {
          await vaivem(o, reto ? .75 : 1, t => {
            limpa(); const gira = reto ? 0 : curvas.suave(prende(t * 1.7)) * .16, e = reto ? curvas.suave(t) : curvas.entra(prende(t * 1.45 - .45)), some = reto ? W / 2 + 4 : W * .5 + H * .3;
            for (const [el, lado] of [[A, -1], [K, 1]]) { // O giro nasce embaixo, então o rasgo abre de cima para baixo.
              const g = gira * lado, cs = Math.cos(g), sn = Math.sin(g), px = W / 2, py = H, tx = px - cs * px + sn * py + lado * some * e, ty = py - sn * px - cs * py; el.style.transform = `matrix(${cs},${sn},${-sn},${cs},${tx},${ty})`;
              if (!reto && t > 0) { c.save(); c.transform(cs, sn, -sn, cs, tx, ty); const q = sorteio(lado + 9); c.fillStyle = tom; c.beginPath(); L.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1])); L.slice().reverse().forEach(p => c.lineTo(p[0] + lado * (5 + q() * 11), p[1])); c.fill(); c.restore(); }
            }
          });
        } finally { K.remove(); } mostra(para);
      },
    };
    const inteiras = ['pontos', 'camadas', 'varre']; // Aqui o título faz parte do movimento e não se monta de novo no fim.
    // Passagens com as duas telas visíveis têm um desenho só. A volta usa o mesmo desenho, do fim para o começo.
    function dupla(de, para, o) { const [fora, dentro, sel] = o.volta ? [para, de, o.para] : [de, para, o.de]; telas[para].hidden = false; return [telas[fora], telas[dentro], caixa(acha(fora, sel))]; }
    const vaivem = (o, dur, desenha) => { desenha(o.volta ? 1 : 0); return anda(dur, t => desenha(o.volta ? 1 - t : t), curvas.reta); };
    const longe = (x, y) => Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
    // Recorte em círculo, retângulo ou nos pontos do projeto, de -1 a 1. "dentro" é a folga do centro até a borda mais próxima.
    function recorte(forma, rx, ry) {
      if (!forma || forma === 'circulo') return { dentro: Math.min(rx, ry), corta: (x, y, a, b) => `ellipse(${a}px ${b}px at ${x}px ${y}px)` };
      const P = forma === 'retangulo' ? [[-1, -1], [1, -1], [1, 1], [-1, 1]] : forma; if (!Array.isArray(P) || P.length < 3) throw new Error('Kit de transições: a forma precisa ser circulo, retangulo ou uma lista de pontos.');
      const dentro = Math.min(...P.map((p, i) => { const q = P[(i + 1) % P.length], ax = p[0] * rx, ay = p[1] * ry, dx = q[0] * rx - ax, dy = q[1] * ry - ay, k = prende(-(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)); return Math.hypot(ax + dx * k, ay + dy * k); }));
      return { dentro, corta: (x, y, a, b) => `polygon(${P.map(p => `${x + p[0] * a}px ${y + p[1] * b}px`).join(',')})` };
    }
    // Cópia só para os olhos: sem foco, sem leitor de tela e sem nome de campo, que desmarcaria o original.
    function copia(tela) {
      const k = tela.cloneNode(true); k.removeAttribute('data-tela'); k.inert = true; k.setAttribute('aria-hidden', 'true'); const de = tela.querySelectorAll('input,select,textarea,canvas');
      k.querySelectorAll('input,select,textarea,canvas').forEach((e, i) => { const v = de[i]; e.removeAttribute('name'); if (e.tagName === 'CANVAS') { if (v.width && v.height) e.getContext('2d').drawImage(v, 0, 0); } else if (e.type !== 'file') { e.value = v.value; if ('checked' in e) e.checked = v.checked; } });
      cv.before(k); k.scrollTop = tela.scrollTop; return k;
    }
    const contrario = o => ({ ...o, de: o.para, para: o.de, x: -(o.x || 0), y: -(o.y || (o.passagem === 'camera' && !Number(o.x) ? 1 : 0)), volta: !o.volta });

    const avisa = (nome, detail) => palco.dispatchEvent(new CustomEvent(nome, { detail }));
    async function passa(destino, o, foco) {
      const de = atual, direto = calmo.matches || o.passagem === 'direta';
      ocupado = true; const teclado = !!document.activeElement?.matches?.(':focus-visible'); palco.setAttribute('aria-busy', 'true'); mede();
      try {
        if (!direto && o.toque) await o.toque();
        if (!direto) avisa('passagem', { de, para: destino, passagem: o.passagem, volta: !!o.volta });
        for (const n of [de, destino]) telas[n].inert = true;
        const nomes = direto || inteiras.includes(o.passagem) ? [] : titulos(destino); nomes.forEach(l => { l.el.style.visibility = 'hidden'; });
        try { if (direto) mostra(destino); else await passagens[o.passagem](de, destino, o); } finally { nomes.forEach(l => { l.el.style.visibility = ''; }); }
        limpa(); await Promise.all(nomes.map(l => l.monta()));
      } finally {
        mostra(destino); limpa(); for (const n in telas) telas[n].inert = false; cv.style.opacity = ''; palco.removeAttribute('aria-busy'); ocupado = false;
      }
      const alvo = foco || telas[destino].querySelector('[data-foco]') || telas[destino].querySelector('h1,h2') || telas[destino]; if (!alvo.matches('a,button,input,select,textarea,[tabindex]')) alvo.tabIndex = -1;
      alvo.focus({ preventScroll: true, focusVisible: teclado });
      avisa('tela', { de, para: destino });
    }
    async function vai(destino, o = {}) {
      if (!telas[destino]) throw new Error(`Kit de transições: a tela "${destino}" não existe.`);
      if (ocupado || destino === atual) return false; o = { passagem: 'camera', ...o };
      if (o.passagem !== 'direta' && !passagens[o.passagem]) throw new Error(`Kit de transições: a passagem "${o.passagem}" não existe. Use ${Object.keys(passagens).join(', ')} ou direta.`);
      pilha.push({ tela: atual, o, foco: o.origem }); await passa(destino, o); return true;
    }
    async function volta() { if (ocupado || !pilha.length) return false; const p = pilha.pop(); await passa(p.tela, { ...contrario(p.o), toque: null }, p.foco); return true; }

    // Botões declarados no HTML: data-vai, data-passagem, data-x, data-y, data-de, data-para, data-cor, data-forma, data-corte, data-volta.
    async function clique(b, x) {
      if (ocupado) return false; if (b.hasAttribute('data-volta')) { avisa('toque'); return volta(); } if (calmo.matches) avisa('toque'); // Sem movimento não há batida, mas o toque ainda responde.
      const d = b.dataset, l = letras.get(b.matches('[data-letras]') ? b : b.querySelector('[data-letras]')), obj = objetos[atual];
      const o = { passagem: d.passagem || 'camera', x: d.x, y: d.y, de: d.de || b, para: d.para, forma: d.forma, corte: d.corte, origem: b, ...(d.cor && { cor: d.cor.split(' ') }), ...(op.passagens || {})[d.vai] };
      o.toque = async () => { if (obj && !obj.chegou) x = await obj.ate(b); avisa('toque'); if (l) { l.bate(x); await espera(.14); } }; return vai(d.vai, o);
    }
    palco.addEventListener('click', e => { const b = e.target.closest('[data-vai],[data-volta]'); if (b && palco.contains(b)) { e.preventDefault(); clique(b, e.detail ? e.clientX : undefined); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]') && !ocupado && pilha.length) { e.preventDefault(); volta(); } });
    addEventListener('resize', () => { if (ocupado) { avisa('interrompida'); termina(); } else mede(); });

    // Peteleco: puxar o objeto para trás e soltar na direção de uma palavra. O clique na palavra continua valendo.
    function peteleco(el, cfg = {}) {
      if (typeof el === 'string') el = palco.querySelector(el); const nome = el.closest('[data-tela]').dataset.tela; let x = 0, y = 0, a = 0, vx = 0, vy = 0, puxa = null, ini = null, solto = false;
      const poe = () => { el.style.transform = x || y || a ? `translate(${x}px,${y}px) rotate(${a}rad)` : ''; }, raio = () => (el.clientWidth || 80) / 2, // SVG não tem offsetWidth.
        centro = () => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
      const obj = { chegou: false, volta() { x = y = a = vx = vy = 0; solto = false; obj.chegou = false; poe(); },
        async ate(b) { const r = b.getBoundingClientRect(), [cx, cy] = centro(), dx = r.left + r.width * .42 - cx, dy = r.top + r.height * .6 - cy, d = Math.hypot(dx, dy), x0 = x, y0 = y, a0 = a; await anda(.5, t => { x = x0 + dx * t; y = y0 + dy * t; a = a0 + (dx < 0 ? -1 : 1) * d * t / raio(); poe(); }, t => 1 - (1 - t) ** 2); return r.left + r.width * .42; } };
      objetos[nome] = obj; el.style.touchAction = 'none'; el.classList.add('tr-objeto');
      const linha = () => { limpa(); if (!puxa) return; const [cx, cy] = centro(), p = palco.getBoundingClientRect(); for (let i = 1; i <= 7; i++) talho(c, cx - p.left + puxa[0] * i * .42, cy - p.top + puxa[1] * i * .42, Math.atan2(puxa[1], puxa[0]), 22 * (1 - i / 10), 7 * (1 - i / 10), cfg.mira || cor); };
      const retorna = async () => { const x0 = x, y0 = y, a0 = a % TAU; await anda(.45, t => { x = mix(x0, 0, t); y = mix(y0, 0, t); a = mix(a0, 0, t); poe(); }, curvas.sai); obj.volta(); };
      el.addEventListener('pointerdown', e => { if (ocupado || solto || calmo.matches || e.button) return; mede(); ini = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); el.classList.add('tr-puxa'); });
      el.addEventListener('pointermove', e => { if (!ini) return; const dx = ini[0] - e.clientX, dy = ini[1] - e.clientY, d = Math.hypot(dx, dy), k = Math.min(1, 160 / (d || 1)); puxa = d > 10 ? [dx * k, dy * k] : null; linha(); });
      const larga = vale => { if (!ini) return; ini = null; el.classList.remove('tr-puxa'); const p = puxa; puxa = null; limpa(); if (!vale || !p || Math.hypot(...p) < 34) return; vx = p[0] * 9; vy = p[1] * 9; solto = true; let antes = performance.now();
        const passo = n => {
          if (!solto) return; if (ocupado || atual !== nome) { solto = false; return; } const dt = Math.min(.033, Math.max(0, n - antes) / 1000); antes = n; const q = palco.getBoundingClientRect(), r = raio();
          for (let i = 0; i < 4; i++) { const h = dt / 4; x += vx * h; y += vy * h; a += vx * h / r; const f = Math.exp(-1.05 * h); vx *= f; vy *= f; poe(); const [cx, cy] = centro(); if (cx - r < q.left && vx < 0 || cx + r > q.right && vx > 0) vx *= -.7; if (cy - r < q.top && vy < 0 || cy + r > q.bottom && vy > 0) vy *= -.7;
            for (const b of telas[nome].querySelectorAll('[data-vai]')) { const w = b.getBoundingClientRect(); if (cx > w.left - r * .5 && cx < w.right + r * .5 && cy > w.top - r * .5 && cy < w.bottom + r * .5) { solto = false; obj.chegou = true; clique(b, cx); return; } } }
          if (Math.hypot(vx, vy) < 40) { retorna(); return; } requestAnimationFrame(passo);
        }; requestAnimationFrame(passo); };
      el.addEventListener('pointerup', () => larga(true)); el.addEventListener('pointercancel', () => larga(false)); return obj;
    }

    mede(); const primeira = op.inicio || Object.keys(telas)[0]; if (!telas[primeira]) throw new Error('Kit de transições: marque ao menos uma tela com data-tela.'); mostra(primeira);
    return { vai, volta, peteleco, termina, letras: e => letras.get(typeof e === 'string' ? palco.querySelector(e) : e), abre: () => Promise.all(titulos(atual).map(l => l.monta(.8))), get atual() { return atual; }, get ocupado() { return ocupado; } };
  }
  window.Transicoes = { cria, Letras, anda, espera, curvas, talho };
})();
