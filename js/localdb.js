// 이 PC(브라우저)에만 두는 것 — 임보에 붙인 그림, 직접 넣은 직장 자료. 인터넷 저장소에는 올리지 않음 (무료 유지)
const DB = "imbo-studio", STORE = "pics";
let opening = null;
function open() {
  if (!opening) opening = new Promise((ok, bad) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null; }; ok(r.result); };
    r.onerror = () => { opening = null; bad(r.error); };
  });
  return opening;
}
async function run(mode, fn) {
  const d = await open();
  return new Promise((ok, bad) => {
    const t = d.transaction(STORE, mode), out = fn(t.objectStore(STORE));
    t.oncomplete = () => ok(out && "result" in out ? out.result : undefined);
    t.onabort = t.onerror = () => bad(t.error || new Error("이 PC에 저장할 자리가 부족해요"));
  });
}
const range = (rid) => IDBKeyRange.bound(rid + "|", rid + "|\uffff");
// 임보 하나의 그림 → { 칸: {data, w, h} }
export async function picsOf(rid) {
  try {
    const d = await open();
    return await new Promise((ok) => {
      const out = {}, c = d.transaction(STORE).objectStore(STORE).openCursor(range(rid));
      c.onsuccess = () => { const x = c.result; if (!x) return ok(out); out[String(x.key).slice(rid.length + 1)] = x.value; x.continue(); };
      c.onerror = () => ok(out);
    });
  } catch (e) { return {}; }
}
export async function setPic(rid, slot, pic) {
  await run("readwrite", (s) => s.put({ ...pic, at: Date.now() }, rid + "|" + slot));
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
export const getPic = (rid, slot) => run("readonly", (s) => s.get(rid + "|" + slot)).catch(() => null);
export const delPic = (rid, slot) => run("readwrite", (s) => s.delete(rid + "|" + slot)).catch(() => {});
export const delPics = (rid) => run("readwrite", (s) => s.delete(range(rid))).catch(() => {});
// 그림 말고 다른 자료 하나 (직접 넣은 직장 자료 등)
export const putLocal = (name, data) => run("readwrite", (s) => s.put(data, "_file|" + name));
export const getLocal = (name) => run("readonly", (s) => s.get("_file|" + name)).catch(() => null);
