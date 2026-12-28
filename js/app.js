import * as P from './puzzle.js';
import * as db from './store.js';
import { empacota, desempacota, junta } from './backup.js';
import { canvasOf, sampleImage, tableTexture, MESAS } from './art.js';
import { Game } from './game.js';
import { setSound, unlock, passage, stopPassage } from './sound.js';

const $ = (id) => document.getElementById(id);
const { prefs } = db;
const COUNTS = [12, 24, 48, 96, 150, 300];
let game = null, current = null, sel = null, saveTimer = 0, clock = 0, urls = [], busy = false;

// Passagens: a foto cresce, vira peças e a câmera volta para o álbum.
const kit = window.Transicoes.cria('#palco', { cor: '#24483f', inicio: 'album' });
$('palco').addEventListener('passagem', (e) => passage({ pecas: 'montar', aproxima: 'abrir', camera: 'voltar' }[e.detail.passagem]));
$('palco').addEventListener('interrompida', stopPassage);
/** Uma ação por vez: toques durante a passagem são ignorados. */
async function once(fn) {
  if (busy || kit.ocupado) return;
  busy = true;
  try { await fn(); } catch (e) { console.error(e); } finally { busy = false; }
}
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  e.preventDefault(); // O caminho de volta é deste app, não da pilha do kit.
  if (kit.atual === 'preparo') once(closeSetup); else if (kit.atual === 'jogo') once(toAlbum);
}, { capture: true });

setSound(prefs.som);
document.addEventListener('pointerdown', unlock, { capture: true });
document.addEventListener('click', unlock, { capture: true });
for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => b.closest('dialog').close());
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault());

// ---------- fotos ----------
const jpeg = (c, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b.arrayBuffer()) : no(new Error('imagem'))), 'image/jpeg', q));
function shrink(src, w, h, max) {
  const k = Math.min(1, max / Math.max(w, h)), c = canvasOf(w * k, h * k), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
function loadImage(blob) {
  const url = URL.createObjectURL(blob), i = new Image();
  return new Promise((ok, no) => { i.onload = () => ok(i); i.onerror = () => no(new Error('formato')); i.src = url; }).finally(() => URL.revokeObjectURL(url));
}
async function addPhoto(src, w, h, extra = {}) {
  const full = shrink(src, w, h, 1800), th = shrink(full, full.width, full.height, 560);
  const rec = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), added: Date.now(), w: full.width, h: full.height, data: await jpeg(full, 0.9), thumb: await jpeg(th, 0.82), ...extra };
  full.width = th.width = 0;
  await db.put('fotos', rec);
}
$('file').addEventListener('change', async (e) => {
  const files = [...e.target.files]; e.target.value = '';
  if (!files.length) return;
  let bad = 0;
  for (const [i, f] of files.entries()) {
    $('msg').textContent = `Adicionando foto ${i + 1} de ${files.length}`;
    try { const im = await loadImage(f); await addPhoto(im, im.naturalWidth, im.naturalHeight); }
    catch (err) { console.error(err); bad++; }
  }
  $('msg').textContent = bad ? `${bad} ${bad === 1 ? 'foto não pôde ser adicionada' : 'fotos não puderam ser adicionadas'}. O arquivo pode não ser uma imagem ou falta espaço no aparelho.` : '';
  navigator.storage?.persist?.().catch(() => {});
  renderAlbum();
});

async function renderAlbum() {
  const [fotos, jogos] = await Promise.all([db.all('fotos'), db.all('jogos')]);
  const by = new Map(jogos.map((j) => [j.id, j]));
  urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
  fotos.sort((a, b) => (by.get(b.id)?.at || b.added) - (by.get(a.id)?.at || a.added));
  $('photos').replaceChildren(...fotos.map((f) => {
    const j = by.get(f.id), li = document.createElement('li'), b = document.createElement('button'), pr = document.createElement('div'), im = new Image(), s = document.createElement('div');
    const u = URL.createObjectURL(new Blob([f.thumb], { type: 'image/jpeg' })); urls.push(u);
    li.style.setProperty('--a', (f.w / f.h).toFixed(4)); li.dataset.id = f.id;
    im.src = u; im.alt = f.nome || 'Foto da família'; pr.className = 'print'; pr.append(im); s.className = 'cap';
    if (!j) s.textContent = 'Jogar'; else if (j.state.done) s.textContent = `Completo, ${j.state.pieces.length}`; else {
      const n = P.joinedCount(P.unpack(j.state)), bar = document.createElement('span'), i = document.createElement('i');
      bar.className = 'bar'; i.style.transform = `scaleX(${n / j.state.pieces.length})`; bar.append(i);
      s.append(`${n} de ${j.state.pieces.length}`, bar); s.setAttribute('aria-label', `Continuar, ${n} de ${j.state.pieces.length} peças`);
    }
    b.append(pr, s); b.onclick = () => once(() => openSetup(f, j, im)); li.append(b); return li;
  }));
  if (!fotos.length && !$('msg').textContent) $('msg').textContent = 'O álbum está vazio. Toque em “Adicionar fotos” para começar.';
}

// ---------- cópia de segurança ----------
const some = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const resumo = (c) => `${some(c.fotos.length, 'foto', 'fotos')} e ${some(c.jogos.length, 'jogo', 'jogos')}`;
const aviso = (t) => { $('msg').textContent = t; if (t) $('msg').scrollIntoView({ block: 'center' }); };
const album = async () => { const [fotos, jogos] = await Promise.all([db.all('fotos'), db.all('jogos')]); return { fotos, jogos }; };

$('backup').onclick = () => once(async () => {
  let file, tudo;
  try {
    tudo = await album();
    if (!tudo.fotos.length) { aviso('Ainda não há fotos para salvar.'); return; }
    const d = new Date(), dia = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    file = new File(empacota(tudo.fotos, tudo.jogos), `Quebra-cabeça ${dia}.quebracabeca`, { type: 'application/octet-stream' });
    desempacota(await file.arrayBuffer()); // Só oferece uma cópia que se deixa ler de volta.
  } catch (e) { console.error(e); aviso('Não foi possível criar a cópia.'); return; }
  // O iPhone e o iPad só abrem a tela de compartilhar logo depois de um toque; por isso o segundo botão.
  const toque = navigator.maxTouchPoints > 1 && navigator.canShare?.({ files: [file] });
  const mb = Math.max(0.1, file.size / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  let envio;
  const sim = await ask('A cópia está pronta', 'Salvar arquivo', { kind: 'primary',
    note: `${resumo(tudo)}, ${mb} MB.${toque ? ' Na próxima tela, escolha “Salvar em Arquivos”.' : ''} O arquivo contém as fotos: guarde num lugar só seu.`,
    go: () => { envio = toque ? navigator.share({ files: [file] }) : baixa(file); envio?.catch(() => {}); } });
  if (!sim) return;
  try { await envio; aviso(toque ? 'Cópia enviada para o lugar que você escolheu.' : 'O arquivo da cópia foi para a pasta de downloads.'); }
  catch (e) {
    if (e.name === 'AbortError') { aviso('A cópia não foi salva.'); return; }
    console.error(e); baixa(file); aviso('O arquivo da cópia foi para a pasta de downloads.');
  }
});
function baixa(file) {
  const a = document.createElement('a'), u = URL.createObjectURL(file);
  a.href = u; a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
$('restore').addEventListener('change', (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (file) once(async () => {
    try {
      const copia = desempacota(await file.arrayBuffer());
      const quando = new Date(copia.at).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
      if (!(await ask(`Recuperar a cópia de ${quando}?`, 'Recuperar', { kind: 'primary', note: `Ela tem ${resumo(copia)}. As fotos que já estão aqui continuam. Se uma foto tiver dois jogos, fica o mais recente.` }))) return;
      const entra = junta(await album(), copia);
      await db.importa(entra);
      navigator.storage?.persist?.().catch(() => {});
      aviso(entra.fotos.length || entra.jogos.length ? `Recuperado: ${resumo(entra)}.` : 'Tudo que está na cópia já estava aqui.');
      await renderAlbum();
    } catch (err) {
      console.error(err);
      aviso(err.copia ? err.message : 'Não foi possível recuperar a cópia. Confira o espaço livre no aparelho. Nada foi alterado.');
    }
  });
});

// ---------- escolha das peças ----------
async function openSetup(foto, jogo, from) {
  let img;
  try { img = await loadImage(new Blob([foto.data], { type: 'image/jpeg' })); } catch (e) { console.error(e); $('msg').textContent = 'Não foi possível abrir esta foto.'; return; }
  setupFor(foto, jogo, img);
  await kit.vai('preparo', { passagem: 'aproxima', de: from, para: '#cutPreview' });
}
function setupFor(foto, jogo, img) {
  sel = { foto, jogo, img, n: prefs.n };
  const going = jogo && !jogo.state.done;
  $('resume').hidden = $('restartNote').hidden = !going;
  if (going) $('resume').textContent = `Continuar com ${jogo.state.pieces.length} peças`;
  $('setupTitle').textContent = going ? 'Jogo em andamento' : 'Quantas peças?';
  $('start').firstElementChild.textContent = going ? 'Começar de novo' : 'Começar';
  $('start').classList.toggle('primary', !going);
  $('optRotate').checked = prefs.girar; $('optMarks').checked = prefs.marcas;
  $('preparo').style.setProperty('--a', (foto.w / foto.h).toFixed(4));
  drawCounts();
}
async function closeSetup() {
  await kit.vai('album', { passagem: 'aproxima', de: '#cutPreview', para: $('photos').querySelector(`[data-id="${sel.foto.id}"] img`) });
}
$('pBack').onclick = () => once(closeSetup);
function drawCounts() {
  $('counts').replaceChildren(...COUNTS.map((n) => {
    const g = P.gridFor(n, sel.foto.w, sel.foto.h), b = document.createElement('button');
    b.textContent = g.cols * g.rows; b.setAttribute('aria-pressed', n === sel.n); b.setAttribute('aria-label', `${g.cols * g.rows} peças`);
    b.onclick = () => { sel.n = n; for (const o of $('counts').children) o.setAttribute('aria-pressed', o === b); preview(); };
    return b;
  }));
  preview();
}
function preview() {
  const { w, h } = sel.foto, c = $('cutPreview'), k = 900 / Math.max(w, h), x = c.getContext('2d');
  c.width = w * k; c.height = h * k;
  x.drawImage(sel.img, 0, 0, c.width, c.height);
  const g = P.gridFor(sel.n, w, h), cuts = P.makeCuts(g.cols, g.rows, c.width, c.height, 1), path = new Path2D();
  for (const e of [...cuts.hor.flat(), ...cuts.ver.flat()]) {
    path.moveTo(...e[0]);
    for (let i = 1; i < e.length; i += 3) path.bezierCurveTo(...e[i], ...e[i + 1], ...e[i + 2]);
  }
  x.lineWidth = 3; x.strokeStyle = 'rgba(255,255,255,.55)'; x.stroke(path);
  x.lineWidth = 1.4; x.strokeStyle = 'rgba(30,18,8,.8)'; x.stroke(path);
}
$('optRotate').onchange = (e) => { prefs.girar = e.target.checked; prefs.save(); };
$('optMarks').onchange = (e) => { prefs.marcas = e.target.checked; prefs.save(); };
$('resume').onclick = () => once(() => play(sel.foto, sel.img, P.unpack(sel.jogo.state), $('resume')));
$('start').onclick = () => once(async () => {
  if (sel.jogo && !sel.jogo.state.done && !(await ask('Apagar o jogo em andamento desta foto?', 'Apagar'))) return;
  const { foto, img, n } = sel;
  prefs.n = n; prefs.save();
  await play(foto, img, P.newGame({ n, w: foto.w, h: foto.h, rotate: prefs.girar, seed: (Math.random() * 2 ** 32) >>> 0 }), $('start'));
});
$('remove').onclick = () => once(async () => {
  if (!(await ask('Remover esta foto do álbum? Ela continua no app Fotos.', 'Remover'))) return;
  await db.del('jogos', sel.foto.id); await db.del('fotos', sel.foto.id);
  await renderAlbum();
  await kit.vai('album', { passagem: 'camera', x: -1 });
});
function ask(text, yes, { note = '', kind = 'danger', go } = {}) {
  $('askText').textContent = text; $('askYes').textContent = yes; $('askYes').className = `btn ${kind}`;
  $('askNote').textContent = note; $('askNote').hidden = !note;
  return new Promise((ok) => {
    const d = $('ask'); let r = false;
    $('askYes').onclick = () => { r = true; go?.(); d.close(); };
    d.addEventListener('close', () => ok(r), { once: true });
    d.showModal();
  });
}

// ---------- jogo ----------
const probe = document.createElement('div');
probe.style.cssText = 'position:fixed;visibility:hidden;padding:var(--t) var(--r) var(--b) var(--l)';
document.body.append(probe);
const insets = () => {
  const s = getComputedStyle(probe), v = (k) => parseFloat(s[`padding${k}`]) || 0;
  return { top: v('Top'), right: v('Right'), bottom: v('Bottom'), left: v('Left') };
};
/** A foto inteira cobre a tela enquanto as peças da passagem se montam. */
const cover = (img) => (c, w, h) => { const k = Math.max(w / img.naturalWidth, h / img.naturalHeight); c.drawImage(img, -img.naturalWidth * k / 2, -img.naturalHeight * k / 2, img.naturalWidth * k, img.naturalHeight * k); };

async function play(foto, img, state, button) {
  game?.destroy();
  current = { foto, img }; clock = 0;
  $('tip').hidden = $('won').hidden = true;
  $('gEdges').setAttribute('aria-pressed', 'false');
  const g = game = new Game($('table'), {
    state, img, prefs, insets,
    onChange: () => { count(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); },
    onDone: won,
  });
  if (['localhost', '127.0.0.1'].includes(location.hostname)) window.__game = g;
  const ok = await g.prepare((v) => button.style.setProperty('--p', v));
  button.style.removeProperty('--p');
  if (!ok) return;
  count();
  await kit.vai('jogo', { passagem: 'pecas', de: button, borda: 'rgba(30,18,8,.55)', desenha: cover(img) });
  clock = performance.now(); save();
  if (!state.order.length && state.tray.length === state.pieces.length) tip(state.rotate ? 'Arraste a peça para a mesa. Toque nela para girar.' : 'Arraste a peça para a mesa.');
}
function tip(t) { $('tip').textContent = t; $('tip').hidden = false; clearTimeout(tip.t); tip.t = setTimeout(() => { $('tip').hidden = true; }, 6000); }
function count() {
  const s = game.s, n = P.joinedCount(s), t = `${n} de ${s.pieces.length}`;
  if (game.shown0 !== undefined && n > game.shown0) $('count').animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }, { transform: 'scale(1)' }], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320, easing: 'ease-out' });
  game.shown0 = n;
  $('countText').textContent = t; $('countBar').style.transform = `scaleX(${n / s.pieces.length})`;
  if (!$('tip').hidden && s.tray.length < s.pieces.length) $('tip').hidden = true; }
function tickClock() { const n = performance.now(); if (game && clock && !document.hidden && !game.s.done) game.s.ms += n - clock; clock = n; }
async function save() {
  clearTimeout(saveTimer);
  if (!game || !current || !clock) return;
  tickClock();
  try { await db.put('jogos', { id: current.foto.id, at: Date.now(), state: P.pack(game.s) }); }
  catch (e) { console.error(e); tip('Não foi possível salvar. Confira o espaço livre no aparelho.'); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (game && clock && !game.s.done) game.s.ms += performance.now() - clock; clock = performance.now(); save(); } else clock = performance.now(); });
addEventListener('pagehide', save);

async function toAlbum() {
  await save();
  await renderAlbum();
  await kit.vai('album', { passagem: 'camera', x: -1 });
  leave();
}
function leave() { clearTimeout(saveTimer); game?.destroy(); game = null; current = null; clock = 0; }
function won() {
  save();
  const m = Math.max(1, Math.round(game.s.ms / 60000)), h = Math.floor(m / 60);
  $('wonText').textContent = `${game.s.pieces.length} peças em ${h ? `${h} h ` : ''}${m % 60} min`;
  $('tip').hidden = true; $('won').hidden = false;
}
$('gBack').onclick = $('wonAlbum').onclick = () => once(toAlbum);
$('gFit').onclick = () => game?.fit(true);
$('gEdges').onclick = (e) => { const b = e.currentTarget, v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', v); game?.setEdges(v); };
$('gPhoto').onclick = () => { const i = $('photo').querySelector('img'); const u = URL.createObjectURL(new Blob([current.foto.data], { type: 'image/jpeg' })); i.src = u; $('photo').showModal(); $('photo').addEventListener('close', () => URL.revokeObjectURL(u), { once: true }); };
$('photo').onclick = () => $('photo').close();
$('gMenu').onclick = () => { $('mSound').checked = prefs.som; $('mGuide').checked = prefs.guia; $('mMarks').checked = prefs.marcas; mesas(); $('menu').showModal(); };
$('mSound').onchange = (e) => { prefs.som = e.target.checked; setSound(prefs.som); prefs.save(); };
$('mGuide').onchange = (e) => { prefs.guia = e.target.checked; prefs.save(); game?.dirty(); };
$('mMarks').onchange = (e) => { prefs.marcas = e.target.checked; prefs.save(); game?.dirty(); };
$('mCollect').onclick = () => { game?.collect(); $('menu').close(); };
const amostra = {};
function mesas() {
  $('mesas').replaceChildren(...Object.entries(MESAS).map(([k, m]) => {
    const b = document.createElement('button'); b.textContent = m.nome; b.setAttribute('aria-pressed', prefs.mesa === k);
    if (!amostra[k]) { const c = canvasOf(240, 150); c.getContext('2d').drawImage(tableTexture(k), 0, 100, 480, 300, 0, 0, 240, 150); amostra[k] = `url(${c.toDataURL('image/jpeg', 0.8)})`; }
    b.style.backgroundImage = amostra[k];
    b.onclick = () => { prefs.mesa = k; prefs.save(); game?.setTable(); for (const o of $('mesas').children) o.setAttribute('aria-pressed', o === b); }; return b;
  }));
}
$('wonAgain').onclick = () => once(async () => {
  const { foto, img } = current;
  await save(); await renderAlbum();
  setupFor(foto, await db.get('jogos', foto.id), img);
  await kit.vai('preparo', { passagem: 'camera', x: -1 });
  leave();
});

// ---------- início ----------
{ // Grão da cartolina
  const c = canvasOf(140, 140), x = c.getContext('2d'), im = x.createImageData(140, 140);
  for (let i = 0; i < im.data.length; i += 4) { const v = Math.random(); im.data[i] = im.data[i + 1] = im.data[i + 2] = v > 0.5 ? 255 : 0; im.data[i + 3] = Math.abs(v - 0.5) * 13; }
  x.putImageData(im, 0, 0); document.documentElement.style.setProperty('--grao', `url(${c.toDataURL()})`);
}
(async () => {
  try {
    if (!prefs.exemplo) {
      const c = sampleImage(); await addPhoto(c, c.width, c.height, { nome: 'Paisagem de exemplo' });
      prefs.exemplo = true; prefs.save();
    }
    await renderAlbum(); kit.abre();
  } catch (e) { console.error(e); $('msg').textContent = 'Este navegador está bloqueando o armazenamento. Saia da navegação privada e abra de novo.'; }
  const app = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  $('install').hidden = !!app;
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(console.error);
})();
