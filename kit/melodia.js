/* Batidas em melodia: cada batida seguida toca a próxima nota da escala.
   A batida é uma gravação real, afinada. Sem dependências. */
(function () {
  'use strict';
  const CHAVE = 'tr-som'; // A mesma escolha de som do kit de transições.
  const ESCALAS = { festa: [0, 2, 4, 7, 9], baiao: [0, 2, 4, 6, 7, 9, 10], modinha: [0, 2, 3, 5, 7, 8, 10], maior: [0, 2, 4, 5, 7, 9, 11] };
  const NOTAS = ['Dó', 'Dó sustenido', 'Ré', 'Ré sustenido', 'Mi', 'Fá', 'Fá sustenido', 'Sol', 'Sol sustenido', 'Lá', 'Lá sustenido', 'Si'];
  const JUNTO = .055, FILA = .22, VOZES = 10; // Batidas quase juntas viram um arpejo curto, e não um borrão.
  const le = () => { try { return localStorage.getItem(CHAVE); } catch { return null; } };
  const bytes = uri => Uint8Array.from(atob(uri.split(',')[1]), c => c.charCodeAt(0)).buffer;
  let ctx = null;

  function cria(op) {
    let ligado = le() !== 'nao', material = op.material, tom = op.tom ?? 2, escala, passo = -1, ultima = -Infinity, livre = 0, anterior = -1, prontos = new Map(), saida = null;
    const pausa = op.pausa ?? 1.4, alcance = op.alcance ?? 17, volume = op.volume ?? .9, vivas = new Set(), som = () => op.contexto || ctx;
    const usa = e => { escala = Array.isArray(e) ? e : ESCALAS[e]; if (!escala) throw new Error(`Melodia: a escala "${e}" não existe.`); }; usa(op.escala || 'festa');
    if (!material?.sons?.length) throw new Error('Melodia: falta o material. Carregue um arquivo de materiais/ antes.');

    // O navegador só libera som depois de um toque. Chame dentro do primeiro clique ou tecla.
    async function prepara() {
      if (!op.contexto) { ctx ??= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}); }
      if (!saida) { saida = som().createGain(); saida.gain.value = volume; const teto = som().createDynamicsCompressor(); teto.threshold.value = -8; teto.ratio.value = 12; teto.attack.value = .002; saida.connect(teto).connect(som().destination); } // O teto evita estouro com várias batidas juntas.
      return decodifica(material);
    }
    function decodifica(m) {
      if (!prontos.has(m)) { const p = Promise.all(m.sons.map(u => som().decodeAudioData(bytes(u)))).then(L => { p.lista = L; return L; }); prontos.set(m, p); }
      return prontos.get(m);
    }
    // A primeira nota é o tom mais perto do começo indicado pelo material. A subida para em `alcance` semitons, antes de ficar estridente.
    const raiz = () => { const alvo = material.comeco ?? material.base; return alvo + ((tom - alvo) % 12 + 12 + 5) % 12 - 5; };
    const altura = n => raiz() + 12 * Math.floor(n / escala.length) + escala[n % escala.length];
    // Chegando ao topo, desce quatro notas e sobe de novo, em ondas.
    const total = () => { let n = 5; while (altura(n) - raiz() <= alcance) n++; return n; };
    const grau = (p, passos = total()) => p < passos ? p : passos - 1 - [1, 2, 3, 4, 3, 2, 1, 0][(p - passos) % 8];

    function toca(midi, quando, forca, lado) {
      const L = prontos.get(material)?.lista; if (!ligado || !L || !saida) return false;
      let i = Math.floor(Math.random() * L.length); if (L.length > 1 && i === anterior) i = (i + 1) % L.length; anterior = i;
      if (vivas.size >= VOZES) { const v = vivas.values().next().value; vivas.delete(v); v.stop(); }
      const c = som(), f = c.createBufferSource(), g = c.createGain(); f.buffer = L[i]; f.playbackRate.value = 2 ** ((midi - material.base) / 12); g.gain.value = forca * (.94 + Math.random() * .12);
      f.connect(g); if (lado && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, lado)) * .6; g.connect(p).connect(saida); } else g.connect(saida);
      vivas.add(f); f.onended = () => vivas.delete(f); f.start(quando); return true;
    }
    function bate({ forca = 1, lado = 0 } = {}) {
      const agora = op.agora ? op.agora() : performance.now() / 1000, comecou = agora - ultima > pausa; if (comecou) passo = -1; ultima = agora; passo++;
      const midi = altura(grau(passo)), t = som()?.currentTime ?? 0, quando = Math.max(t, livre); let soou = false;
      if (quando - t <= FILA) { soou = toca(midi, quando, Math.max(.15, Math.min(1, forca)), lado); if (soou) livre = quando + JUNTO; }
      return { passo, midi, nota: NOTAS[midi % 12], altura: grau(passo) / (total() - 1), comecou, soou };
    }
    // Fim da jogada: volta ao tom em três batidas. Só quem teve sequência ganha o fecho inteiro.
    function fecha() {
      const n = passo + 1, t = Math.max(som()?.currentTime ?? 0, livre); passo = -1; ultima = -Infinity; if (!n) return 0;
      (n >= 4 ? [altura(2), altura(escala.indexOf(7) < 0 ? 3 : escala.indexOf(7)), raiz() + 12] : [raiz()]).forEach((m, k) => toca(m, t + .04 + k * .11, .8 + k * .1, 0)); livre = t + .3; return n;
    }
    // Diz por que não há som: 'desligado' pela pessoa, 'bloqueado' pelo navegador ou 'ligado'.
    async function confere() {
      if (!ligado) return 'desligado'; // O aparelho de som pode demorar a acordar: só acusa bloqueio depois de 2 segundos.
      for (let i = 0; i < 20; i++) { const c = som(), t = c?.currentTime; await new Promise(r => setTimeout(r, 100)); if (!ligado) return 'desligado'; if (c?.state === 'running' && c.currentTime > t) return 'ligado'; }
      return 'bloqueado';
    }
    const cala = () => { for (const v of vivas) v.stop(); vivas.clear(); };
    const muda = v => { ligado = v; try { localStorage.setItem(CHAVE, v ? 'sim' : 'nao'); } catch { /* Sem armazenamento, vale só nesta visita. */ } if (!v) cala(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) cala(); });
    return {
      prepara, bate, fecha, zera() { passo = -1; ultima = -Infinity; }, confere, async liga() { muda(true); await prepara(); toca(raiz(), som().currentTime, 1, 0); /* Uma nota prova que voltou. */ }, desliga: () => muda(false), get ligado() { return ligado; }, get passo() { return passo; },
      material(m) { material = m; anterior = -1; if (saida) return decodifica(m); },
      harmonia(novoTom, novaEscala) { tom = novoTom ?? tom; if (novaEscala) usa(novaEscala); } // No meio da sequência, a próxima nota já sai no acorde novo.
    };
  }
  window.Melodia = { cria, escalas: Object.keys(ESCALAS) };
})();
