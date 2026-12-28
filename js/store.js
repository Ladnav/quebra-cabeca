// Fotos e jogos ficam só neste aparelho (IndexedDB).
let dbp;
const open = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('quebra-cabeca', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('fotos', { keyPath: 'id' }); r.result.createObjectStore('jogos', { keyPath: 'id' }); };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; r.result.onclose = () => { dbp = null; }; ok(r.result); };
  r.onerror = () => { dbp = null; no(r.error); };
});
async function run(store, mode, fn) {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction(store, mode), q = fn(t.objectStore(store));
    t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error);
  });
}
export const all = (s) => run(s, 'readonly', (o) => o.getAll());
export const get = (s, id) => run(s, 'readonly', (o) => o.get(id));
export const put = (s, v) => run(s, 'readwrite', (o) => o.put(v));
export const del = (s, id) => run(s, 'readwrite', (o) => o.delete(id));
/** Grava a cópia recuperada de uma vez: ou entra tudo, ou nada muda. */
export async function importa({ fotos, jogos, apagar }) {
  const t = (await open()).transaction(['fotos', 'jogos'], 'readwrite');
  const fim = new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
  try {
    for (const id of apagar) t.objectStore('fotos').delete(id);
    for (const f of fotos) t.objectStore('fotos').put(f);
    for (const j of jogos) t.objectStore('jogos').put(j);
  } catch (e) { t.abort(); await fim.catch(() => {}); throw e; }
  return fim;
}
export const prefs = {
  som: true, guia: true, marcas: true, mesa: 'carvalho', girar: true, n: 24,
  ...(() => { try { return JSON.parse(localStorage.getItem('prefs')) || {}; } catch { return {}; } })(),
  save() { try { localStorage.setItem('prefs', JSON.stringify(this)); } catch { /* sem espaço */ } },
};
