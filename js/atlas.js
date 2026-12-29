// 단지 아틀라스 자료 읽기 (읽기만 — 아틀라스 자료는 절대 고치지 않음)
//  누르면 바로 보이게 하는 순서 (13단계, 2026.12)
//   ① 이 PC의 아틀라스 저장소(같은 주소라 읽을 수 있음) 또는 지난번에 받아 둔 사본 → 인터넷을 기다리지 않고 바로 보여 줌
//   ② 뒤에서 구글(Firestore users/{내 계정}/autosync)의 목차만 읽어 "더 새 자료가 있나?" 확인 — 문서 1~2개만 읽음
//   ③ 바뀌었을 때만 받음. 새 방식(2026.12.24~): m2(목차) + d0, d1 …   예전 방식: meta(목차) + c0, c1 …
//  ※ 아틀라스의 저장 방식(js/fbsync.js)이나 맞춘 표시(js/autosync.js 의 cfg.seen)를 바꾸면 여기도 같이 맞춰야 해요.
import { db, F } from "./fb.js";
import { getLocal, putLocal } from "./localdb.js";

const KEYS = ["apt.tracking.v1", "apt.yardPicks.v1", "apt.yard.v1", "apt.land.v1", "apt.onepage.v1"];   // 임보에서 쓰는 것만
const GRP = "apt.grouping.v1", CFG = "autosync.cfg", QUIET = 15000, AGAIN = 300000;
const pick = (d) => Object.fromEntries(KEYS.filter((k) => d[k] != null).map((k) => [k, d[k]]));
const hasAny = (d) => KEYS.some((k) => d[k] && Object.keys(d[k]).length);

// 화면이 보는 상태. data = 지금 보여 주는 자료, next = 새로 받았지만 아직 안 바꾼 자료
//  st: "" | "check"(확인 중) | "load"(받는 중) | "ok" | "err"
export const AS = { uid: "", data: null, src: "", at: 0, v: 0, grouping: null, next: null, st: "", done: 0, total: 0, err: null, checked: 0 };
const subs = new Set();
export const onAtlas = (fn) => { subs.add(fn); return () => subs.delete(fn); };
const tell = () => subs.forEach((f) => { try { f(); } catch (e) { console.warn(e); } });

// ── ① 이 PC ──
// 아틀라스 저장소에서 여러 값을 한 번에 읽기. 저장소가 없으면 새로 만들지 않도록 먼저 확인함.
async function readKv(keys) {
  const ls = () => Object.fromEntries(keys.map((k) => { try { return [k, localStorage.getItem(k)]; } catch (e) { return [k, null]; } }));
  try {
    if (!indexedDB.databases || !(await indexedDB.databases()).some((d) => d.name === "apt-dashboard")) return ls();
    const got = await new Promise((ok) => {
      const r = indexedDB.open("apt-dashboard"), t = setTimeout(() => ok(null), 3000), end = (v) => { clearTimeout(t); ok(v); };
      r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (e) { /* 무시 */ } };
      r.onerror = r.onblocked = () => end(null);
      r.onsuccess = () => {
        const d = r.result;
        try {
          if (!d.objectStoreNames.contains("kv")) { d.close(); return end(null); }
          const tx = d.transaction("kv"), os = tx.objectStore("kv"), out = {};
          keys.forEach((k) => { const g = os.get(k); g.onsuccess = () => { out[k] = g.result ?? null; }; });
          tx.oncomplete = () => { d.close(); end(out); };
          tx.onerror = tx.onabort = () => { d.close(); end(null); };
        } catch (e) { d.close(); end(null); }
      };
    });
    if (!got) return ls();
    const old = ls(); keys.forEach((k) => { if (got[k] == null) got[k] = old[k]; });
    return got;
  } catch (e) { return ls(); }
}
const J = (t) => { try { return t ? JSON.parse(t) : null; } catch (e) { return null; } };
// 이 PC의 아틀라스가 마지막으로 구글과 맞춘 저장본: cfg.seen = "계정/…/…/2:버전|시각" (예전 방식은 "버전|시각")
function seenOf(cfg) {
  const m = /^([^/]+)\/.*\/(2:)?(\d+)\|(.*)$/.exec((cfg && cfg.seen) || "");
  return m ? { uid: m[1], kind: m[2] ? 2 : 1, ver: +m[3] } : null;
}
async function readHere(uid) {
  const kv = await readKv([...KEYS, GRP, CFG]), data = pick(Object.fromEntries(KEYS.map((k) => [k, J(kv[k])]))), cfg = J(kv[CFG]), seen = seenOf(cfg);
  const ok = hasAny(data) && (!seen || seen.uid === uid);       // 다른 계정으로 맞춘 자료면 쓰지 않음
  return { grouping: J(kv[GRP]), here: ok ? { data, src: "here", kind: seen ? seen.kind : 0, ver: seen ? seen.ver : 0, at: (cfg && cfg.last) || 0 } : null };
}
const cacheName = (uid) => "atlas|" + uid;
// 바로 보여 줄 자료 고르기: 이 PC의 아틀라스 ↔ 지난번에 받아 둔 사본 중 새것
let cur = null;                                                  // 지금 보여 주는 자료의 버전 정보
export async function peek(uid) {
  if (AS.uid !== uid) { Object.assign(AS, { uid, data: null, src: "", at: 0, next: null, st: "", err: null, checked: 0 }); cur = null; }
  const [{ grouping, here }, copy] = await Promise.all([readHere(uid), getLocal(cacheName(uid))]);
  AS.grouping = grouping;
  const have = cur && cur.src !== "here" ? cur : copy ? { ...copy, src: "copy" } : null;
  const newer = (a, b) => !b || (a.kind && (a.kind > b.kind || (a.kind === b.kind && a.ver >= b.dv)));
  const best = here && newer(here, have) ? here : have || here;
  if (best && !AS.next) show(best);
  return AS;
}
function show(x) { cur = x; AS.src = x.src; AS.at = x.at; if (AS.data && same(AS.data, x.data)) return; AS.data = x.data; AS.v++; }     // 내용이 같으면 화면을 다시 그리지 않게 v 를 그대로

// ── ② 확인 · ③ 받기 ──
const fail = (code, msg) => Object.assign(new Error(msg), { why: code });
const WHY = {
  offline: "인터넷이 연결되어 있지 않아요.",
  slow: "15초 동안 응답이 없어서 멈췄어요. 인터넷이 느린 것 같아요.",
  denied: "구글 저장소를 읽을 권한이 없어요. 아틀라스와 같은 구글 계정인지 확인해 주세요.",
  none: "구글에 올라간 아틀라스 기록이 아직 없어요. 아틀라스 설정에서 자동 동기화를 구글 로그인 방식으로 켜 주세요.",
  quota: "오늘 무료 사용량을 다 썼어요. 내일 다시 해 주세요.",
  busy: "다른 기기가 아틀라스 자료를 올리는 중이에요. 잠시 뒤 다시 읽기를 눌러 주세요.",
  changed: "아틀라스의 저장 방식이 바뀐 것 같아요. 임보 스튜디오도 새 방식에 맞춰야 해요 (js/atlas.js)."
};
export const whyText = (e) => WHY[e.why] || "아틀라스 자료를 읽지 못했어요: " + (e.message || e);
function sort(e) {
  if (e.why) return e;
  if (e.code === "permission-denied") return fail("denied", e.message);
  if (e.code === "resource-exhausted") return fail("quota", e.message);
  if (e.code === "unavailable" || navigator.onLine === false) return fail("offline", e.message);
  return e;
}
const within = (p, ms = QUIET) => { let t; return Promise.race([p, new Promise((_, bad) => { t = setTimeout(() => bad(fail("slow", "시간 초과")), ms); })]).finally(() => clearTimeout(t)); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let parts = { key: "", got: [] };                                // 받다가 끊기면 받은 조각은 남겨 두고 이어 받음

async function head(uid) {
  const get = (id) => within(F.getDocFromServer(F.doc(db, "users", uid, "autosync", id)));
  const a = await get("m2"), m2 = a.exists() ? a.data() : null;
  if (m2 && !m2.off) { if (!m2.dn) throw fail("changed", ""); return { kind: 2, ver: m2.ver, dv: m2.dv, n: m2.dn, pre: "d", at: Date.parse(m2.savedAt) || 0 }; }
  const b = await get("meta"); if (!b.exists()) throw fail("none", "");
  const m = b.data().prev || b.data();
  if (typeof m.ver !== "number" || !m.n) throw fail("changed", "");
  return { kind: 1, ver: m.ver, dv: m.ver, n: m.n, pre: "c", at: Date.parse(m.savedAt) || 0 };
}
async function load(uid, h) {
  const key = `${uid}|${h.kind}|${h.dv}`;
  if (parts.key !== key) parts = { key, got: [] };
  const got = parts.got;
  Object.assign(AS, { st: "load", total: h.n, done: got.filter((x) => x != null).length }); tell();
  let quiet, stop; const still = new Promise((_, bad) => { stop = () => { clearTimeout(quiet); quiet = setTimeout(() => bad(fail("slow", "시간 초과")), QUIET); }; stop(); });   // 조각이 하나라도 오면 다시 15초
  try {
    await Promise.race([still, Promise.all(Array.from({ length: h.n }, async (_, i) => {
      if (got[i] != null) return;
      const s = await F.getDocFromServer(F.doc(db, "users", uid, "autosync", h.pre + i));
      if (!s.exists() || s.data().v !== h.dv) throw fail("busy", "");
      got[i] = s.data().t; AS.done = got.filter((x) => x != null).length; stop(); tell();
    }))]);
  } finally { clearTimeout(quiet); }
  const doc = J(got.join("")); parts = { key: "", got: [] };
  if (!doc || doc.type !== "apt-autosync" || !doc.data) throw fail("changed", "");
  return { data: pick(doc.data), kind: h.kind, ver: h.ver, dv: h.dv, at: h.at };
}
// 지금 보여 주는 자료가 구글의 것만큼 새것인가 (한판정리만 바뀐 저장이면 다시 받지 않음)
const upToDate = (h) => cur && cur.kind === h.kind && (cur.src === "here" ? cur.ver >= h.dv && cur.ver <= h.ver : cur.dv === h.dv);
function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => same(a[k], b[k]));
}
let job = null;
// 새 자료가 있는지 확인하고, 있으면 받음. swap: 받은 것을 묻지 않고 바로 바꿀지 (창이 닫혀 있을 때 · 다시 읽기)
export function check(uid, { force = false, swap = () => true } = {}) {
  if (job) return job;
  if (!force && AS.checked && Date.now() - AS.checked < AGAIN && AS.st === "ok") return Promise.resolve(AS);
  Object.assign(AS, { st: "check", err: null, done: 0, total: 0 }); tell();
  job = (async () => {
    if (navigator.onLine === false) throw fail("offline", "");
    for (let i = 0; ; i++) {
      try {
        const h = await head(uid);
        if (upToDate(h)) { AS.next = null; break; }
        if (AS.next && AS.next.kind === h.kind && AS.next.dv === h.dv) break;
        const x = await load(uid, h);
        putLocal(cacheName(uid), x).catch(() => {});             // 다음에는 바로 보여 주려고 이 PC에 사본을 둠
        const y = { ...x, src: "cloud" };
        if (!AS.data || same(AS.data, x.data) || swap()) { AS.next = null; show(y); } else AS.next = y;
        break;
      } catch (e) { if (e.why !== "busy" || i >= 2) throw e; parts = { key: "", got: [] }; await wait(1500); }
    }
    AS.st = "ok"; AS.checked = Date.now();
  })().catch((e) => { AS.st = "err"; AS.err = sort(e); }).then(() => { job = null; tell(); return AS; });
  return job;
}
export function takeNext() { if (AS.next) { show(AS.next); AS.next = null; tell(); } }
// 임보작성에 들어오면 미리 준비 (누르기 전에 확인을 끝내 둠)
export async function warm(uid, swap) { if (!AS.data || AS.uid !== uid) await peek(uid); return check(uid, { swap }); }

// ── 계산 도우미 ──
export const toPyeong = (m2) => Math.round((+m2 || 0) * 1.33 / 3.3058);
export const eok = (man) => (man == null || man === "" || isNaN(+man) ? "" : (Math.round(+man / 100) / 100).toString());   // 만원 → 억 (소수 둘째)
export const ymDot = (ym) => { const s = String(ym); return s.length >= 6 ? `${s.slice(0, 4)}.${s.slice(4, 6)}` : s; };
export function lastQuote(quotes) {
  const ms = Object.keys(quotes || {}).map(Number).sort((a, b) => b - a).filter((m) => { const q = quotes[m]; return q && (q.s != null || q.r != null); });
  if (!ms.length) return null;
  const q = quotes[ms[0]];
  return { ym: ms[0], s: q.s ?? null, r: q.r ?? null };
}
export const parseId = (id) => { const rest = String(id).slice(6), h = rest.lastIndexOf("#"); return { code: String(id).slice(0, 5), g: h >= 0 ? +rest.slice(h + 1) : null }; };
// 숫자로 된 달만 (매매 호가가 있는 달), 최근 달부터
export const quoteMonths = (items) => [...new Set((items || []).flatMap((it) => Object.entries(it.quotes || {}).filter(([, q]) => q && q.s != null).map(([m]) => +m)))].sort((a, b) => b - a);
// 달마다 쌓인 호가로 변화 계산. ym = 보는 달, prev = 견줄 달 (0이면 그 단지의 바로 앞 기록)
export function moves(items, ym, prev = 0) {
  return (items || []).map((it) => {
    const q = it.quotes || {}, now = q[ym];
    if (!now || now.s == null) return null;
    const before = Object.keys(q).map(Number).filter((m) => m < ym && q[m] && q[m].s != null && (!prev || m <= prev)).sort((a, b) => b - a)[0];
    const was = before ? q[before] : null;
    const ds = was ? now.s - was.s : null;
    return { it, s: now.s, r: now.r ?? null, was: was ? { ym: before, s: was.s, r: was.r ?? null } : null, ds, pct: was && was.s ? (ds / was.s) * 100 : null, dr: was && was.r != null && now.r != null ? now.r - was.r : null };
  }).filter(Boolean);
}
