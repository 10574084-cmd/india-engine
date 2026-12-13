import type { Engine } from './engine';

/** Almacén persistente (IndexedDB) de los mods que el jugador instaló desde el menú "Mods". */
const DB = 'india-mods', STORE = 'packs';
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode), q = fn(t.objectStore(STORE));
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    t.oncomplete = () => db.close();
  });
}
const get = (id: string) => tx<Blob | undefined>('readonly', s => s.get(id));
const put = (id: string, b: Blob) => tx('readwrite', s => s.put(b, id));
const del = (id: string) => tx('readwrite', s => s.delete(id));
const keys = () => tx<IDBValidKey[]>('readonly', s => s.getAllKeys());

/** Vuelve a montar los mods instalados en sesiones anteriores. */
export async function restoreInstalledMods(e: Engine) {
  try {
    for (const k of await keys()) {
      const b = await get(String(k)); if (!b) continue;
      await e.vfs.addZip(b, String(k));
    }
  } catch (err) { console.warn('[mods] no se pudieron restaurar los mods instalados', err); }
}

/** Descarga un pack (.zip del sitio), lo monta y lo guarda para la próxima vez. */
export async function installPack(e: Engine, id: string, url: string, onProgress?: (frac: number) => void) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo descargar (${res.status})`);
  const total = +(res.headers.get('content-length') ?? 0);
  const chunks: Uint8Array[] = []; let got = 0;
  const reader = res.body?.getReader();
  if (reader) {
    for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; if (total) onProgress?.(Math.min(1, got / total)); }
  } else chunks.push(new Uint8Array(await res.arrayBuffer()));
  const blob = new Blob(chunks as BlobPart[], { type: 'application/zip' });
  await e.vfs.addZip(blob, id);
  try { await put(id, blob); } catch (err) { console.warn('[mods] no se pudo guardar para la próxima vez', err); }
  await e.vfs.scanPacks();
}

export async function uninstallPack(e: Engine, id: string) {
  e.vfs.removeMod(id);
  try { await del(id); } catch { /* */ }
  await e.vfs.scanPacks();
}
