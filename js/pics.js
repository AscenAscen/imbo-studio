// 🖼 임보 그림 — 붙이기 · 줄이기 · 이 기기와 구글에 저장 · 불러오기 (화면은 reportui.js, PPT 배치는 ppt.js)
//  · 임보 문서에는 그림의 이름표만: pics.{자리} = [{ id, w, h, cap, n, at }]   n = 구글에 올라간 조각 수 (0 = 아직 이 기기에만)
//  · 그림 자체는 users/{내 계정}/imboPics/{그림id}_{조각번호} 에 나눠 담음 (본인만 읽고 쓰는 자리라 보안 규칙을 따로 고칠 필요 없음)
//  · 이 기기(IndexedDB)에도 두어서 다음부터는 바로 보임
import { db, F } from "./fb.js";
import { S, newId, sleep } from "./core.js";
import { setRep, picsAt, picField, picList, slotsOf, tocOf, allSlides } from "./report.js";
import { picsOf, getPic, setPic, delPic, delPics } from "./localdb.js";

const PART = 700000, MAXLEN = 1300000, NAME = (id) => "p:" + id;
const ref = (id, i) => F.doc(db, "users", S.user.uid, "imboPics", `${id}_${i}`);
const mem = new Map();                           // 그림id → { data, w, h }
const state = new Map();                         // 그림id → "up"(올리는 중) | "wait"(이 기기에만) | "deny"
const subs = new Set();
export const onPics = (fn) => { subs.add(fn); return () => subs.delete(fn); };
const tell = () => subs.forEach((f) => { try { f(); } catch (e) { console.warn(e); } });
export const picState = (m) => (m.n ? "ok" : state.get(m.id) || "wait");

// ───────── 그림 읽고 줄이기 ─────────
// 늘 새로 그려서 저장: 휴대폰 사진의 방향을 바로잡고, 사진 속 위치 정보(GPS)도 함께 지워짐
export async function readPic(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => bad(new Error(/hei[cf]/i.test(file.type + file.name) ? "아이폰 HEIC 사진은 열 수 없어요. JPG로 바꿔 넣어 주세요" : "그림을 읽지 못했어요 (PNG·JPG 그림인지 확인해 주세요)")); im.src = url; });
    const W = img.naturalWidth, H = img.naturalHeight; if (!W || !H) throw new Error("그림을 읽지 못했어요");
    const draw = (max, type, q) => {
      const k = Math.min(1, max / Math.max(W, H)), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k)), cv = document.createElement("canvas");
      cv.width = w; cv.height = h; const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, w, h); cx.drawImage(img, 0, 0, w, h);
      return { data: cv.toDataURL(type, q), w, h };
    };
    if (file.type === "image/png") { const p = draw(2000, "image/png"); if (p.data.length <= PART) return p; }     // 캡처한 지도·표는 글자가 또렷하게 PNG 그대로
    let out; for (const [max, q] of [[2000, .88], [2000, .78], [1600, .78], [1280, .72], [1000, .65]]) { out = draw(max, "image/jpeg", q); if (out.data.length <= MAXLEN) break; }
    return out;
  } finally { URL.revokeObjectURL(url); }
}

// ───────── 넣기 · 빼기 · 순서 · 설명 ─────────
const put = (rid, key, list, wait = 0) => setRep(rid, { [`pics.${picField(key)}`]: list }, wait);
const live = (rid, key) => picsAt(S.reports.get(rid), key);
export async function addPic(rid, key, file) {
  const p = await readPic(file);
  let kept = true;
  const m = { id: newId("g") + Date.now().toString(36), w: p.w, h: p.h, cap: "", n: 0, at: Date.now() };
  mem.set(m.id, p);
  try { await setPic(rid, NAME(m.id), p); } catch (e) { kept = false; }
  put(rid, key, [...live(rid, key), m]).catch(() => {});
  tell(); push(rid, key, m.id);
  return { m, kept };
}
export function dropPic(rid, key, id) {
  const m = live(rid, key).find((x) => x.id === id);
  const p = put(rid, key, live(rid, key).filter((x) => x.id !== id));
  mem.delete(id); state.delete(id); delPic(rid, NAME(id)); if (m) wipe(m);
  tell(); return p;
}
export const movePic = (rid, key, id, d) => { const l = [...live(rid, key)], i = l.findIndex((x) => x.id === id), j = i + d; if (i < 0 || j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; put(rid, key, l).catch(() => {}); tell(); };
export const capPic = (rid, key, id, cap, wait) => put(rid, key, live(rid, key).map((x) => (x.id === id ? { ...x, cap } : x)), wait).catch(() => {});
const wipe = (m) => { for (let i = 0; i < Math.max(m.n || 0, 2); i++) F.deleteDoc(ref(m.id, i)).catch(() => {}); };
// 임보를 완전히 지울 때
export function wipeReport(r) { if (r) picList(r).forEach(({ m }) => { mem.delete(m.id); if (m.n) wipe(m); }); if (r) delPics(r.id); }

// ───────── 구글에 올리기 (하나씩 차례로) ─────────
let line = Promise.resolve();
function push(rid, key, id) {
  if (state.get(id) === "up") return;
  state.set(id, "up"); tell();
  line = line.then(async () => {
    const has = () => live(rid, key).some((x) => x.id === id);
    if (!S.reports.get(rid) || !has()) { state.delete(id); return; }
    try {
      if (navigator.onLine === false) throw new Error("offline");
      const p = mem.get(id) || (await getPic(rid, NAME(id))); if (!p) { state.delete(id); return; }
      const n = Math.ceil(p.data.length / PART);
      for (let i = 0; i < n; i++) await Promise.race([F.setDoc(ref(id, i), { rid, i, n, w: p.w, h: p.h, t: p.data.slice(i * PART, (i + 1) * PART), at: Date.now() }), sleep(60000).then(() => { throw new Error("slow"); })]);
      if (!has()) { wipe({ id, n }); state.delete(id); return; }        // 올리는 사이에 뺐음
      await put(rid, key, live(rid, key).map((x) => (x.id === id ? { ...x, n } : x))); state.delete(id);
    } catch (e) { console.warn("그림 올리기", e); state.set(id, e && e.code === "permission-denied" ? "deny" : "wait"); }
  }).then(tell);
}
// 아직 이 기기에만 있는 그림을 다시 올림 (임보에 들어올 때 · 인터넷이 다시 될 때)
export async function pushLeft(rid) {
  const r = S.reports.get(rid); if (!r) return;
  for (const { key, m } of picList(r)) if (!m.n && state.get(m.id) !== "up" && (mem.has(m.id) || (await getPic(rid, NAME(m.id))))) push(rid, key, m.id);
}

// 예전 방식(자리마다 1장 · 이 PC에만)으로 붙여 둔 그림 → 새 방식으로 옮김. 옮긴 장 수를 돌려줌
export async function moveOld(rid) {
  const r = S.reports.get(rid); if (!r) return 0;
  const all = await picsOf(rid), keys = new Set(allSlides(tocOf(r)).flatMap((sl) => slotsOf(r, sl).map((x) => x.key)));
  let n = 0;
  for (const [k, p] of Object.entries(all)) {
    if (k.startsWith("p:") || !keys.has(k) || !p || !p.data) continue;
    try {
      const f = await readPic(await (await fetch(p.data)).blob()), m = { id: newId("g") + Date.now().toString(36), w: f.w, h: f.h, cap: "", n: 0, at: p.at || Date.now() };
      await setPic(rid, NAME(m.id), f); await put(rid, k, [...live(rid, k), m]); await delPic(rid, k); push(rid, k, m.id); n++;
    } catch (e) { console.warn("예전 그림 옮기기", k, e); }
  }
  if (n) tell(); return n;
}

// ───────── 불러오기: 메모리 → 이 기기 → 구글 ─────────
const asking = new Map();
export const picNow = (id) => mem.get(id) || null;
export function loadPic(rid, m) {
  if (mem.has(m.id)) return Promise.resolve(mem.get(m.id));
  if (!asking.has(m.id)) asking.set(m.id, (async () => {
    let p = await getPic(rid, NAME(m.id));
    if (!p && m.n) {
      const s = await Promise.race([Promise.all(Array.from({ length: m.n }, (_, i) => F.getDoc(ref(m.id, i)))), sleep(30000).then(() => { throw new Error("slow"); })]);
      if (s.every((x) => x.exists())) { p = { data: s.map((x) => x.data().t).join(""), w: m.w, h: m.h }; setPic(rid, NAME(m.id), p).catch(() => {}); }
    }
    if (p) mem.set(m.id, p); return p || null;
  })().catch((e) => { console.warn("그림 불러오기", e); return null; }).finally(() => asking.delete(m.id)));
  return asking.get(m.id);
}
// PPT·내려받기용: 고른 자리의 그림을 모두 불러옴 → { pics: { 자리: [{ data, w, h, cap }] }, miss }
export async function loadAll(r, only = null) {
  const list = picList(r).filter((x) => !only || only.has(x.key)), pics = {}; let miss = 0;
  for (let i = 0; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(({ m }) => loadPic(r.id, m)));
  list.forEach(({ key, m }) => { const p = mem.get(m.id); if (!p) { miss++; return; } (pics[key] = pics[key] || []).push({ ...p, cap: m.cap || "" }); });
  return { pics, miss, n: list.length };
}
