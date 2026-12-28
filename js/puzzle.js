// Regras do quebra-cabeça, sem nada de tela: corte, giro, encaixe e salvamento.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Escolhe colunas e linhas para n peças quase quadradas. */
export function gridFor(n, w, h) {
  let best = null;
  for (let cols = 2; cols <= n / 2; cols++) {
    for (const rows of [Math.floor(n / cols), Math.ceil(n / cols)]) {
      if (rows < 2) continue;
      const shape = Math.abs(Math.log((w / cols) / (h / rows)));
      const count = Math.abs(cols * rows - n) / n;
      const score = shape + count * 2;
      if (!best || score < best.score) best = { cols, rows, score };
    }
  }
  return { cols: best.cols, rows: best.rows };
}

/** Linhas de corte. Cada borda é [ponto, (controle, controle, ponto)...]; peças vizinhas usam a mesma. */
export function makeCuts(cols, rows, w, h, seed) {
  const rand = rng(seed);
  const cw = w / cols, ch = h / rows;
  const j = (k) => (rand() * 2 - 1) * k;
  const v = [];
  for (let r = 0; r <= rows; r++) {
    v.push([]);
    for (let c = 0; c <= cols; c++) {
      const jx = j(0.05) * cw, jy = j(0.05) * ch;
      v[r].push([c * cw + (c && c < cols ? jx : 0), r * ch + (r && r < rows ? jy : 0)]);
    }
  }
  const edge = (A, B, flat) => {
    if (flat) return [A, A, B, B];
    const s = rand() < 0.5 ? -1 : 1;
    const t = 0.1 + j(0.012), a = j(0.05), b = j(0.05), c = j(0.03), d = j(0.03), e = j(0.05);
    const dx = B[0] - A[0], dy = B[1] - A[1];
    return [
      [0, 0], [0.2, a], [0.5 + b + d, -t + c], [0.5 - t + b, t + c],
      [0.5 - 2 * t + b - d, 3 * t + c], [0.5 + 2 * t + b - d, 3 * t + c], [0.5 + t + b, t + c],
      [0.5 + b + d, -t + c], [0.8, e], [1, 0],
    ].map(([u, n]) => [A[0] + u * dx - n * s * dy, A[1] + u * dy + n * s * dx]);
  };
  const hor = [], ver = [];
  for (let r = 0; r <= rows; r++) {
    hor.push([]);
    for (let c = 0; c < cols; c++) hor[r].push(edge(v[r][c], v[r][c + 1], r === 0 || r === rows));
  }
  for (let r = 0; r < rows; r++) {
    ver.push([]);
    for (let c = 0; c <= cols; c++) ver[r].push(edge(v[r][c], v[r + 1][c], c === 0 || c === cols));
  }
  return { cols, rows, cw, ch, hor, ver };
}

/** Contorno fechado da peça, em relação ao seu centro. */
export function outline(cuts, r, c) {
  const cx = (c + 0.5) * cuts.cw, cy = (r + 0.5) * cuts.ch;
  const sides = [
    cuts.hor[r][c], cuts.ver[r][c + 1],
    [...cuts.hor[r + 1][c]].reverse(), [...cuts.ver[r][c]].reverse(),
  ];
  const pts = [sides[0][0]];
  for (const s of sides) pts.push(...s.slice(1));
  return pts.map(([x, y]) => [x - cx, y - cy]);
}

export function tracePath(path, pts) {
  path.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 3)
    path.bezierCurveTo(...pts[i], ...pts[i + 1], ...pts[i + 2]);
  path.closePath?.();
}

export function rotVec(x, y, rot) {
  switch (((rot % 4) + 4) % 4) {
    case 1: return [-y, x];
    case 2: return [-x, -y];
    case 3: return [y, -x];
    default: return [x, y];
  }
}

export function newGame({ n, w, h, rotate, seed }) {
  const { cols, rows } = gridFor(n, w, h);
  const rand = rng(seed ^ 0x9e3779b9);
  const pieces = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    pieces.push({
      id: pieces.length, r, c, x: 0, y: 0, g: pieces.length,
      rot: rotate ? Math.floor(rand() * 4) : 0, tray: true, locked: false,
    });
  }
  const tray = pieces.map((p) => p.id);
  for (let i = tray.length - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [tray[i], tray[k]] = [tray[k], tray[i]];
  }
  return { n, w, h, cols, rows, rotate, seed, pieces, tray, order: [], done: false, ms: 0 };
}

export const home = (s, p) => [(p.c + 0.5) * s.w / s.cols, (p.r + 0.5) * s.h / s.rows];
export const isEdge = (s, p) => p.r === 0 || p.c === 0 || p.r === s.rows - 1 || p.c === s.cols - 1;
export const groupOf = (s, g) => s.pieces.filter((p) => p.g === g && !p.tray);
export const lockedCount = (s) => s.pieces.reduce((k, p) => k + (p.locked ? 1 : 0), 0);

/** Progresso: peças já unidas a outra ou presas no quadro. */
export function joinedCount(s) {
  const size = new Map();
  for (const p of s.pieces) if (!p.tray) size.set(p.g, (size.get(p.g) || 0) + 1);
  return s.pieces.filter((p) => !p.tray && (p.locked || size.get(p.g) > 1)).length;
}

export function takeFromTray(s, id) {
  const p = s.pieces[id];
  s.tray = s.tray.filter((i) => i !== id);
  p.tray = false; p.g = id;
  raise(s, p.g);
  return p;
}

export function returnToTray(s, id, index = s.tray.length) {
  const p = s.pieces[id];
  if (p.locked || p.tray || groupOf(s, p.g).length > 1) return false;
  s.order = s.order.filter((g) => g !== p.g);
  p.tray = true;
  s.tray.splice(index, 0, id);
  return true;
}

export function raise(s, g) {
  s.order = s.order.filter((i) => i !== g);
  s.order.push(g);
}

export function moveGroup(s, g, dx, dy) {
  for (const p of groupOf(s, g)) { p.x += dx; p.y += dy; }
}

export function rotateGroup(s, g, k, px, py) {
  for (const p of groupOf(s, g)) {
    const [dx, dy] = rotVec(p.x - px, p.y - py, k);
    p.x = px + dx; p.y = py + dy;
    p.rot = (((p.rot + k) % 4) + 4) % 4;
  }
}

const LOCK = -1;

function lock(s, g) {
  for (const p of groupOf(s, g)) {
    [p.x, p.y] = home(s, p);
    p.rot = 0; p.locked = true; p.g = LOCK;
  }
  s.order = s.order.filter((i) => i !== g);
}

/** Encaixe certo mais próximo do grupo dentro do raio, ou null. Só enxerga lugares corretos. */
export function magnet(s, g, radius) {
  const mine = groupOf(s, g);
  if (!mine.length || mine[0].locked) return null;
  let best = null;
  const test = (dx, dy) => { const d = Math.hypot(dx, dy); if (d < radius && (!best || d < best.d)) best = { dx, dy, d }; };
  if (mine[0].rot === 0) { const [hx, hy] = home(s, mine[0]); test(hx - mine[0].x, hy - mine[0].y); }
  for (const p of mine) for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const r = p.r + dr, c = p.c + dc;
    if (r < 0 || c < 0 || r >= s.rows || c >= s.cols) continue;
    const q = s.pieces[r * s.cols + c];
    if (q.tray || q.locked || q.g === g || q.rot !== p.rot) continue;
    const [ox, oy] = rotVec(dc * s.w / s.cols, dr * s.h / s.rows, p.rot);
    test(q.x - p.x - ox, q.y - p.y - oy);
  }
  return best;
}

/** Tenta encaixar o grupo nos vizinhos e no quadro. Devolve as peças que se uniram, ou null. */
export function snap(s, g, tol) {
  const start = groupOf(s, g);
  if (!start.length || start[0].locked) return null;
  const hit = new Set();
  let again = true;
  while (again) {
    again = false;
    const mine = groupOf(s, g);
    if (mine[0].rot === 0) {
      const [hx, hy] = home(s, mine[0]);
      if (Math.hypot(hx - mine[0].x, hy - mine[0].y) < tol) {
        mine.forEach((p) => hit.add(p.id));
        lock(s, g);
        break;
      }
    }
    outer: for (const p of mine) {
      for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        const r = p.r + dr, c = p.c + dc;
        if (r < 0 || c < 0 || r >= s.rows || c >= s.cols) continue;
        const q = s.pieces[r * s.cols + c];
        // Peça presa já está no lugar exato: o teste do quadro acima cobre esse caso.
        if (q.tray || q.locked || q.g === g || q.rot !== p.rot) continue;
        const [ox, oy] = rotVec(dc * s.w / s.cols, dr * s.h / s.rows, p.rot);
        const ex = q.x - (p.x + ox), ey = q.y - (p.y + oy);
        if (Math.hypot(ex, ey) >= tol) continue;
        const other = q.g;
        if (hit.size) moveGroup(s, other, -ex, -ey); else moveGroup(s, g, ex, ey);
        mine.forEach((m) => hit.add(m.id));
        for (const m of groupOf(s, other)) { hit.add(m.id); m.g = g; }
        s.order = s.order.filter((i) => i !== other);
        again = true;
        break outer;
      }
    }
  }
  if (!hit.size) return null;
  const g0 = s.pieces[0].g;
  if (s.pieces.every((p) => !p.tray && p.g === g0)) {
    if (g0 !== LOCK) lock(s, g0);
    s.done = true;
  }
  return [...hit];
}

export function pack(s) {
  return { ...s, pieces: s.pieces.map((p) => [p.x, p.y, p.rot, p.g, p.tray ? 1 : 0, p.locked ? 1 : 0]), tray: [...s.tray], order: [...s.order] };
}

export function unpack(d) {
  return { ...d, tray: [...d.tray], order: [...d.order], pieces: d.pieces.map(([x, y, rot, g, t, l], id) => ({
    id, r: Math.floor(id / d.cols), c: id % d.cols, x, y, rot, g, tray: !!t, locked: !!l,
  })) };
}
