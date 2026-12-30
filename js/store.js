// localStorage for small settings, IndexedDB for cached daily data.
// Both fail soft: private windows or sandboxed frames fall back to memory.

const P = 'serpdeck:';
const memLS = new Map();

export const LS = {
  get(k, d) {
    try { const v = localStorage.getItem(P + k); return v == null ? d : JSON.parse(v); }
    catch { return memLS.has(k) ? memLS.get(k) : d; }
  },
  set(k, v) {
    try { localStorage.setItem(P + k, JSON.stringify(v)); } catch { memLS.set(k, v); }
  },
};

const mem = { series: new Map() };
let dbp;
function db() {
  if (dbp) return dbp;
  dbp = new Promise(res => {
    try {
      const r = indexedDB.open('serpdeck', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('series');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
  return dbp;
}

export async function idbGet(store, key) {
  const d = await db();
  if (!d) return mem[store].get(key);
  return new Promise(res => {
    try {
      const rq = d.transaction(store).objectStore(store).get(key);
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => res(undefined);
    } catch { res(mem[store].get(key)); }
  });
}

export async function idbSet(store, key, val) {
  const d = await db();
  if (!d) { mem[store].set(key, val); return; }
  return new Promise(res => {
    try {
      const tx = d.transaction(store, 'readwrite');
      tx.objectStore(store).put(val, key);
      tx.oncomplete = tx.onerror = () => res();
    } catch { mem[store].set(key, val); res(); }
  });
}

export async function idbClear(store) {
  mem[store].clear();
  const d = await db();
  if (!d) return;
  return new Promise(res => {
    try {
      const tx = d.transaction(store, 'readwrite');
      tx.objectStore(store).clear();
      tx.oncomplete = tx.onerror = () => res();
    } catch { res(); }
  });
}

export async function idbDel(store, key) {
  mem[store].delete(key);
  const d = await db();
  if (!d) return;
  return new Promise(res => {
    try {
      const tx = d.transaction(store, 'readwrite');
      tx.objectStore(store).delete(key);
      tx.oncomplete = tx.onerror = () => res();
    } catch { res(); }
  });
}
