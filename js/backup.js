// Cópia de segurança: um arquivo só, com as fotos e os jogos.
// Formato: marca (8 bytes), tamanho do índice, soma de conferência, índice em JSON e os bytes das fotos.
const MARCA = 'QCFAMIL1', EXEMPLO = 'Paisagem de exemplo', INICIO = 16;
const tabela = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
function soma(bytes, c = 0xffffffff) { for (let i = 0; i < bytes.length; i++) c = tabela[(c ^ bytes[i]) & 255] ^ (c >>> 8); return c >>> 0; }

/** Devolve as partes do arquivo, prontas para um File. */
export function empacota(fotos, jogos, at = Date.now()) {
  const dados = fotos.flatMap((f) => [new Uint8Array(f.data), new Uint8Array(f.thumb)]);
  const indice = new TextEncoder().encode(JSON.stringify({
    at, jogos, fotos: fotos.map(({ data, thumb, ...f }) => ({ ...f, data: data.byteLength, thumb: thumb.byteLength })),
  }));
  const topo = new Uint8Array(INICIO), v = new DataView(topo.buffer);
  topo.set(new TextEncoder().encode(MARCA));
  v.setUint32(8, indice.length);
  v.setUint32(12, [indice, ...dados].reduce((c, b) => soma(b, c), 0xffffffff));
  return [topo, indice, ...dados];
}

const inteiro = (n, min = 0, max = 1e9) => Number.isInteger(n) && n >= min && n <= max;
const num = Number.isFinite;
function jogoValido(j) {
  const s = j?.state, n = s?.pieces?.length;
  return typeof j?.id === 'string' && num(j.at) && inteiro(s?.cols, 1, 100) && inteiro(s.rows, 1, 100) && n === s.cols * s.rows
    && num(s.w) && s.w > 0 && num(s.h) && s.h > 0 && num(s.seed) && num(s.ms)
    && s.pieces.every((p) => Array.isArray(p) && p.length === 6 && p.every(num) && inteiro(p[3], -1, n - 1)) // -1: presa no quadro
    && [s.tray, s.order].every((l) => Array.isArray(l) && new Set(l).size === l.length && l.every((i) => inteiro(i, 0, n - 1)))
    && s.tray.length === s.pieces.filter((p) => p[4]).length && s.tray.every((i) => s.pieces[i][4]);
}

/** Lê e confere o arquivo inteiro antes de devolver qualquer coisa. */
export function desempacota(buffer) {
  const erro = (m) => Object.assign(new Error(m), { copia: true });
  const b = new Uint8Array(buffer);
  if (b.length < INICIO || new TextDecoder().decode(b.subarray(0, 8)) !== MARCA) throw erro('Este arquivo não é uma cópia do quebra-cabeça.');
  const ruim = () => erro('A cópia está incompleta ou danificada. Nada foi alterado.');
  const v = new DataView(buffer), fim = INICIO + v.getUint32(8);
  if (fim > b.length || soma(b.subarray(INICIO)) !== v.getUint32(12)) throw ruim();
  let d;
  try { d = JSON.parse(new TextDecoder().decode(b.subarray(INICIO, fim))); } catch { throw ruim(); }
  if (!num(d?.at) || !Array.isArray(d.fotos) || !Array.isArray(d.jogos)) throw ruim();
  let p = fim;
  const corta = (n) => { if (!inteiro(n, 1, b.length - p)) throw ruim(); p += n; return buffer.slice(p - n, p); };
  const fotos = d.fotos.map((f) => {
    if (typeof f?.id !== 'string' || !num(f.added) || !inteiro(f.w, 1, 20000) || !inteiro(f.h, 1, 20000)) throw ruim();
    return { ...f, data: corta(f.data), thumb: corta(f.thumb) };
  });
  const ids = new Set(fotos.map((f) => f.id));
  if (p !== b.length || ids.size !== fotos.length || !d.jogos.every((j) => jogoValido(j) && ids.has(j.id))) throw ruim();
  return { at: d.at, fotos, jogos: d.jogos };
}

/**
 * Decide o que entra. Nunca apaga foto nem troca um jogo por outro mais antigo.
 * A única remoção é a paisagem de exemplo ainda sem jogo, para não aparecer repetida.
 */
export function junta(aqui, copia) {
  const temFoto = new Set(aqui.fotos.map((f) => f.id)), meus = new Map(aqui.jogos.map((j) => [j.id, j])), deles = new Set(copia.jogos.map((j) => j.id));
  let fotos = copia.fotos.filter((f) => !temFoto.has(f.id)), apagar = [];
  const novo = fotos.find((f) => f.nome === EXEMPLO), meu = aqui.fotos.find((f) => f.nome === EXEMPLO);
  if (novo && meu) {
    if (!deles.has(novo.id)) fotos = fotos.filter((f) => f !== novo);
    else if (!meus.has(meu.id)) apagar = [meu.id];
  }
  return { fotos, apagar, jogos: copia.jogos.filter((j) => !(meus.get(j.id)?.at >= j.at)) };
}
