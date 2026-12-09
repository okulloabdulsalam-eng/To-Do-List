// Data layer: a small promise wrapper around IndexedDB. No UI code here.
const DB_NAME = 'planner';
const DB_VERSION = 1;

// store name -> primary key. All stores are created now so later steps need no migration.
const STORES = {
  meta: 'key',        // lastDate, settings, PIN hash
  days: 'date',       // one Deen record per date (YYYY-MM-DD)
  tasks: 'id',
  templates: 'id',    // repeating task rules
  periods: 'key',     // weekly / monthly trackers
  goals: 'id', notes: 'id', habits: 'id', deenItems: 'id'
};

let dbPromise;
function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!r.result.objectStoreNames.contains(name)) r.result.createObjectStore(name, { keyPath });
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbPromise;
}

export const req = r => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

// Runs work(stores) atomically. Inside work, await only req() calls.
export async function tx(names, mode, work) {
  const t = (await open()).transaction(names, mode);
  const done = new Promise((resolve, reject) => {
    t.oncomplete = resolve;
    t.onabort = () => reject(t.error ?? new Error('Saving was cancelled'));
  });
  const stores = Object.fromEntries(names.map(n => [n, t.objectStore(n)]));
  let result;
  try { result = await work(stores); }
  catch (e) { done.catch(() => {}); t.abort(); throw e; }
  await done;
  return result;
}

export const get = (store, key) => tx([store], 'readonly', s => req(s[store].get(key)));
export const getAll = store => tx([store], 'readonly', s => req(s[store].getAll()));
export const put = (store, value) => tx([store], 'readwrite', s => req(s[store].put(value)));
export const remove = (store, key) => tx([store], 'readwrite', s => req(s[store].delete(key)));
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
