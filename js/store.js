// Where the teacher's device keeps the classes (IndexedDB). Nothing is kept anywhere else, so the backup file matters.
const DB = 'xiaobaiban';
let opened = null;
const open = () => {
  opened = opened || new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('rooms', { keyPath: 'id' }); r.result.createObjectStore('ink'); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); r.result.onclose = () => { opened = null; }; ok(r.result); };
    r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
  }).catch((e) => { opened = null; throw e; });
  return opened;
};
const answer = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function change(names, f) {
  const t = (await open()).transaction(names, 'readwrite'), done = new Promise((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error('not saved')); });
  f(...[].concat(names).map((n) => t.objectStore(n)));
  if (t.commit) t.commit();                                                    // goes through even if the page is closed right now
  return done;
}
/** Ink is filed under [class, word, owner]. An array sorts after every text, so this covers everything below the given start. */
const below = (...start) => IDBKeyRange.bound(start, [...start, []]);

export const rooms = async () => answer((await open()).transaction('rooms').objectStore('rooms').getAll());
export const room = async (id) => answer((await open()).transaction('rooms').objectStore('rooms').get(id));

/** [[owner, strokes], …] of one page, or [[word, owner, strokes], …] of a whole class when no word is given. */
export async function ink(id, word) {
  const s = (await open()).transaction('ink').objectStore('ink'), range = word ? below(id, word) : below(id), [keys, pages] = await Promise.all([answer(s.getAllKeys(range)), answer(s.getAll(range))]);
  return keys.map((k, i) => [...k.slice(word ? 2 : 1), pages[i]]);
}

/** Everything that changed, in one step: all of it is saved or none. pages: [[word, owner, strokes or null to delete], …], words: pages to delete altogether */
export const save = (id, record, pages = [], words = []) => change(['rooms', 'ink'], (r, s) => {
  if (record) r.put(record);
  for (const w of words) s.delete(below(id, w));
  for (const [w, owner, items] of pages) if (items) s.put(items, [id, w, owner]); else s.delete([id, w, owner]);
});
export const remove = (id) => change(['rooms', 'ink'], (r, s) => { r.delete(id); s.delete(below(id)); });
/** Put back a whole class from a backup, over whatever has the same id. */
export const restore = (record, pages) => change(['rooms', 'ink'], (r, s) => { s.delete(below(record.id)); r.put(record); for (const [w, owner, items] of pages) s.put(items, [record.id, w, owner]); });

/** Ask the browser not to clear this away by itself. true, false, or null where it cannot be asked. */
export async function settle() {
  const s = navigator.storage;
  if (!s || !s.persist) return null;
  try { return (await s.persisted()) || (await s.persist()); } catch (e) { return null; }
}
