// Som de peça de verdade (gravações) e batidas de madeira em melodia.
const NOMES = ['montar', 'abrir', 'voltar', 'peca-0', 'peca-1', 'peca-2', 'peca-3', 'peca-4'];
const PECAS = ['peca-0', 'peca-1', 'peca-2', 'peca-3', 'peca-4'];
let ac, on = true, last = -1, melodia, op, passagem;
const buf = new Map();

export function setSound(v) {
  on = v;
  // O kit guarda a mesma escolha para a melodia.
  try { localStorage.setItem('tr-som', v ? 'sim' : 'nao'); } catch { /* vale só nesta visita */ }
  if (melodia && melodia.ligado !== v) { if (v) melodia.liga(); else melodia.desliga(); }
  if (!v) stopPassage();
}

export function unlock() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      // Sem pausa curta: a melodia continua mesmo se a pessoa pensar bastante entre uma peça e outra.
      op = { material: window.Materiais.madeira, escala: 'festa', pausa: 3600, volume: 0.8, contexto: ac };
      melodia = window.Melodia.cria(op);
      melodia.prepara().catch(console.error);
      for (const n of NOMES) fetch(`sons/${n}.wav`).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((b) => buf.set(n, b)).catch(console.error);
    }
    if (ac.state !== 'running') ac.resume().catch(() => {});
  } catch (e) { console.error(e); }
}

function sample(name, vol, rate = 1) {
  if (!on || !ac || ac.state !== 'running' || !buf.has(name)) return null;
  const s = ac.createBufferSource(), g = ac.createGain();
  s.buffer = buf.get(name); s.playbackRate.value = rate; g.gain.value = vol;
  s.connect(g).connect(ac.destination); s.start();
  return s;
}
// Nunca a mesma gravação duas vezes seguidas.
function click(vol, rate) {
  let i = Math.floor(Math.random() * PECAS.length);
  if (i === last) i = (i + 1) % PECAS.length;
  last = i;
  sample(PECAS[i], vol, rate * (0.95 + Math.random() * 0.1));
}

export function play(name, lado = 0) {
  if (name === 'pega') click(0.22, 1.25);
  if (name === 'solta') { click(0.4, 0.78); melodia?.zera(); }
  if (name === 'gira') click(0.28, 1.45);
  if (name === 'encaixa') { click(0.8, 1); melodia?.bate({ forca: 0.75, lado }); }
  if (name === 'fim') setTimeout(() => melodia?.fecha(), 260);
}
export function passage(name) { stopPassage(); passagem = sample(name, 0.6); }
export function stopPassage() { try { passagem?.stop(); } catch { /* já terminou */ } passagem = null; }
