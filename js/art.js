// Desenho: mesa, peças de papelão e a imagem de exemplo.
import { outline, tracePath, rng, home } from './puzzle.js';

export function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

function noise(size, seed) {
  const rand = rng(seed), g = Float32Array.from({ length: size * size }, rand);
  const f = (t) => t * t * (3 - 2 * t);
  return (x, y, period = size) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = f(x - xi), v = f(y - yi);
    const at = (a, b) => g[(((b % size) + size) % size) * size + (((a % period) + period) % period)];
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
}

export const MESAS = {
  carvalho: { nome: 'Madeira clara', cor: [178, 134, 88] },
  nogueira: { nome: 'Madeira escura', cor: [92, 62, 44] },
  feltro: { nome: 'Feltro verde', cor: [52, 92, 78], feltro: true },
};

/** Textura que se repete sem emenda. */
export function tableTexture(key) {
  const N = 768, m = MESAS[key] || MESAS.carvalho;
  const c = canvasOf(N, N), x = c.getContext('2d'), im = x.createImageData(N, N), d = im.data;
  const n = noise(64, 11), rand = rng(5);
  const planks = [0, 1, 2, 3].map(() => ({ tone: 0.9 + rand() * 0.18, off: Math.floor(rand() * 64) }));
  const ph = N / 4;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let k;
    if (m.feltro) {
      k = 0.9 + (rand() - 0.5) * 0.16 + (n(i / 12, j / 12) - 0.5) * 0.1;
    } else {
      const p = planks[Math.floor(j / ph)], y = j % ph;
      const warp = n(i / 192, y / 64 + p.off, 4) * 7 + n(i / 48, y / 40 + p.off, 16) * 0.9;
      const ring = 0.5 + 0.5 * Math.sin((y / 13 + warp) * 1.7);
      const fiber = n(i / 48, y / 1.5 + p.off, 16);
      k = p.tone * (0.86 + ring * 0.08 + (fiber - 0.5) * 0.15 + (rand() - 0.5) * 0.03);
      const gap = Math.min(y, ph - y);
      if (gap < 2.2) k *= 0.5 + gap * 0.2;
    }
    const o = (j * N + i) * 4;
    d[o] = m.cor[0] * k; d[o + 1] = m.cor[1] * k; d[o + 2] = m.cor[2] * k; d[o + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  return c;
}

let paper;
function paperTexture() {
  if (paper) return paper;
  paper = canvasOf(128, 128);
  const x = paper.getContext('2d'), im = x.createImageData(128, 128), rand = rng(9);
  for (let i = 0; i < 128 * 128; i++) {
    const linen = ((i % 128) % 4 === 0 ? 1 : 0) + ((i >> 7) % 4 === 0 ? 1 : 0);
    const v = rand() - 0.5 + linen * 0.22;
    im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v > 0 ? 255 : 0;
    im.data[i * 4 + 3] = Math.abs(v) * 26;
  }
  x.putImageData(im, 0, 0);
  return paper;
}

/** Prepara formas e telas de cada peça. */
export function buildPiece(state, cuts, p) {
  const pts = outline(cuts, p.r, p.c);
  const path = new Path2D(); tracePath(path, pts);
  const inverse = new Path2D();
  let ext = 0;
  for (const [x, y] of pts) ext = Math.max(ext, Math.abs(x), Math.abs(y));
  ext = Math.ceil(ext + 3);
  inverse.rect(-ext * 2, -ext * 2, ext * 4, ext * 4);
  tracePath(inverse, pts);
  const q = Math.min(1, 56 / ext), pad = 14;
  const shadow = canvasOf(ext * 2 * q + pad * 2, ext * 2 * q + pad * 2);
  const s = shadow.getContext('2d');
  s.shadowColor = '#000'; s.shadowBlur = 7; s.shadowOffsetX = 2000;
  s.translate(shadow.width / 2 - 2000, shadow.height / 2); s.scale(q, q);
  s.fill(path);
  const [hx, hy] = home(state, p);
  return { path, inverse, ext, hx, hy, face: canvasOf(ext * 2, ext * 2), shadow, sq: q, baked: null };
}

/** Pinta a face da peça. A luz vem sempre do alto à esquerda, seja qual for o giro. */
export function bakePiece(a, img, rot, cell) {
  const x = a.face.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = 1;
  x.clearRect(0, 0, a.face.width, a.face.height);
  x.setTransform(1, 0, 0, 1, a.ext, a.ext);
  x.save();
  x.clip(a.path);
  x.drawImage(img, -a.hx, -a.hy);
  x.fillStyle = x.createPattern(paperTexture(), 'repeat');
  x.fillRect(-a.ext, -a.ext, a.ext * 2, a.ext * 2);
  const ang = Math.PI / 4 - rot * Math.PI / 2, lx = Math.cos(ang), ly = Math.sin(ang);
  const b = Math.max(1.6, cell * 0.034), steps = 4;
  for (let i = 1; i <= steps; i++) {
    const k = b * i / steps;
    x.save(); x.translate(lx * k, ly * k);
    x.fillStyle = 'rgba(255,255,255,.17)'; x.fill(a.inverse, 'evenodd'); x.restore();
    x.save(); x.translate(-lx * k, -ly * k);
    x.fillStyle = 'rgba(20,10,0,.17)'; x.fill(a.inverse, 'evenodd'); x.restore();
  }
  x.restore();
  x.strokeStyle = 'rgba(30,18,8,.5)';
  x.lineWidth = Math.max(0.8, cell * 0.007);
  x.stroke(a.path);
  a.baked = rot;
}

/** Estrela de quatro pontas com halo, usada no brilho do acerto. */
export function starSprite() {
  const c = canvasOf(64, 64), x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,236,170,.9)'); g.addColorStop(0.25, 'rgba(255,205,96,.4)'); g.addColorStop(1, 'rgba(255,190,70,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#fffbea'; x.beginPath();
  for (let i = 0; i < 8; i++) { const r = i % 2 ? 4 : 28, a = i * Math.PI / 4; x.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); }
  x.fill();
  return c;
}

/** Paisagem pintada por código, para jogar antes de adicionar fotos. */
export function sampleImage() {
  const W = 1600, H = 1200, c = canvasOf(W, H), x = c.getContext('2d'), rand = rng(21), n = noise(64, 4);
  const grad = (y0, y1, ...cs) => { const g = x.createLinearGradient(0, y0, 0, y1); cs.forEach((k, i) => g.addColorStop(i / (cs.length - 1), k)); return g; };
  x.fillStyle = grad(0, 700, '#3f6fa3', '#8fb6cc', '#f6d3a2', '#f0a878'); x.fillRect(0, 0, W, 720);
  const sun = x.createRadialGradient(1080, 500, 10, 1080, 500, 420);
  sun.addColorStop(0, '#fff6d8'); sun.addColorStop(0.12, '#ffe9b0'); sun.addColorStop(1, 'rgba(255,220,150,0)');
  x.fillStyle = sun; x.fillRect(0, 0, W, 720);
  for (let i = 0; i < 260; i++) {
    const b = i % 6, cx = 130 + b * 270 + (rand() - 0.5) * 260, cy = 110 + (b * 83) % 240 + (rand() - 0.5) * 46;
    x.fillStyle = `rgba(255,${238 + rand() * 14 | 0},${222 + rand() * 22 | 0},.13)`;
    x.beginPath(); x.ellipse(cx, cy, 26 + rand() * 56, 12 + rand() * 20, 0, 0, 7); x.fill();
  }
  const ridge = (base, amp, f, seed, fill) => {
    x.beginPath(); x.moveTo(0, 760);
    for (let i = 0; i <= W; i += 4) x.lineTo(i, base - n(i / f + seed, seed) * amp - n(i / (f / 4) + seed, seed + 3) * amp * 0.25);
    x.lineTo(W, 760); x.fillStyle = fill; x.fill();
  };
  ridge(600, 330, 230, 3, grad(270, 720, '#8a8fb0', '#c3a9b0'));
  ridge(660, 250, 190, 9, grad(400, 740, '#5b6f8e', '#8b93a2'));
  ridge(730, 180, 150, 17, grad(520, 760, '#3f6157', '#557a63'));
  x.fillStyle = grad(720, 1010, '#d9a888', '#7fa3b4', '#35617c'); x.fillRect(0, 718, W, 300);
  for (let i = 0; i < 900; i++) {
    const y = 724 + rand() ** 1.4 * 280, near = Math.abs(n(y / 9, 2) - 0.5) * 200;
    const mid = rand() < 0.35, px = mid ? 1080 + (rand() - 0.5) * (120 + near) : rand() * W;
    x.fillStyle = mid ? 'rgba(255,238,190,.5)' : rand() < 0.5 ? 'rgba(255,255,255,.12)' : 'rgba(20,50,80,.14)';
    x.fillRect(px, y, 14 + rand() * 70, 1.5 + (y - 720) / 90);
  }
  // casas na margem
  [['#d8574a', 150], ['#f2ead8', 262], ['#e0b04c', 372], ['#5f90a8', 500]].forEach(([cor, hx], i) => {
    const w = 84 + (i % 2) * 14, h = 62 + i % 3 * 8, y = 738 - h;
    x.fillStyle = cor; x.fillRect(hx, y, w, h);
    x.fillStyle = 'rgba(40,20,10,.16)'; x.fillRect(hx + w * 0.72, y, w * 0.28, h);
    x.fillStyle = '#7b3f31'; x.beginPath(); x.moveTo(hx - 10, y); x.lineTo(hx + w / 2, y - 42); x.lineTo(hx + w + 10, y); x.fill();
    x.fillStyle = '#ffe7a0'; x.fillRect(hx + 13, y + 16, 16, 20); x.fillRect(hx + w - 32, y + 16, 16, 20);
    x.fillStyle = '#4b2f25'; x.fillRect(hx + w / 2 - 8, y + h - 32, 16, 32);
  });
  // barco
  x.fillStyle = '#7a3a2c'; x.beginPath(); x.moveTo(760, 850); x.quadraticCurveTo(850, 908, 948, 848); x.fill();
  x.fillStyle = '#5a4030'; x.fillRect(848, 690, 6, 166);
  x.fillStyle = '#fbf3e2'; x.beginPath(); x.moveTo(860, 696); x.quadraticCurveTo(948, 780, 934, 836); x.lineTo(860, 836); x.fill();
  x.fillStyle = '#d8574a'; x.beginPath(); x.moveTo(842, 716); x.quadraticCurveTo(786, 784, 784, 832); x.lineTo(842, 832); x.fill();
  // campo florido
  x.beginPath(); x.moveTo(0, H);
  for (let i = 0; i <= W; i += 8) x.lineTo(i, 960 + Math.sin(i / 260) * 34 - n(i / 60, 8) * 26);
  x.lineTo(W, H); x.fillStyle = grad(930, H, '#6f9a4c', '#2f5a34'); x.fill();
  for (let i = 0; i < 5200; i++) {
    const px = rand() * W, y = 975 + Math.sin(px / 260) * 34 + rand() * 240;
    x.strokeStyle = `hsl(${88 + rand() * 40},${38 + rand() * 20}%,${24 + rand() * 26}%)`; x.lineWidth = 2;
    x.beginPath(); x.moveTo(px, y); x.lineTo(px + (rand() - 0.5) * 12, y - 12 - rand() * 18); x.stroke();
  }
  const cores = ['#e8505b', '#f9d56e', '#fdf6ee', '#b56bb0', '#f28f3b'];
  for (let i = 0; i < 420; i++) {
    const px = rand() * W, t = rand(), y = 985 + Math.sin(px / 260) * 34 + t * 210, r = 3.5 + t * 6;
    x.fillStyle = cores[(rand() * 5) | 0];
    for (let k = 0; k < 5; k++) { x.beginPath(); x.arc(px + Math.cos(k * 1.257) * r, y + Math.sin(k * 1.257) * r, r * 0.68, 0, 7); x.fill(); }
    x.fillStyle = '#6b4a1c'; x.beginPath(); x.arc(px, y, r * 0.5, 0, 7); x.fill();
  }
  return c;
}
