// A small key-value store in the browser (IndexedDB) for recent files, unsaved work and signatures.
let base;
const open = () => (base ??= new Promise((ok, no) => {
  const r = indexedDB.open("quire", 1);
  r.onupgradeneeded = () => ["recent", "recovery", "signs"].forEach((s) => r.result.createObjectStore(s));
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
}));
const run = async (store, mode, fn) => {
  const s = (await open()).transaction(store, mode).objectStore(store), r = fn(s);
  return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
};
/** Everything here may fail in a private window; nothing in the app depends on it. */
const soft = (p, or) => p.catch((e) => { console.warn(e); return or; });
export const put = (store, key, value) => soft(run(store, "readwrite", (s) => s.put(value, key)));
export const drop = (store, key) => soft(run(store, "readwrite", (s) => s.delete(key)));
export async function all(store) {
  return soft((async () => {
    const [keys, values] = await Promise.all([run(store, "readonly", (s) => s.getAllKeys()), run(store, "readonly", (s) => s.getAll())]);
    return keys.map((k, n) => ({ key: k, ...values[n] }));
  })(), []);
}
