// 단지 아틀라스 › 한판정리 호가 읽기 (읽기만) — 임보 지역 것만 골라서 읽음 (15단계, 2026.12)
//  한판정리 기록은 수 MB 라서 통째로 풀지 않음:
//   ① 이 기기: 아틀라스 저장소의 apt.onepan.v1 을 화면과 따로(Worker) 풀어 그 지역만 꺼내고, 꺼낸 것은 사본으로 둠.
//      아틀라스가 적을 때마다 찍는 도장(v:apt.onepan.v1)이 그대로면 사본을 바로 씀 → 누르면 바로 보임
//   ② 구글: m2(목차) → opx(조각 목록) → 그 지역 조각만. 조각 이름 "i|지역"(단지) · "h|지역|달"(그 달 호가), 문서 이름 {id}c{번호}
//  단지 = { nm, dn, yr, hh, ps: { 평형: { sup } }, sel: [판에 놓은 평형], h: { 평형: { 202612: { s, r, … } } } }   (만원)
//  ※ 아틀라스의 js/autosync.js(partsCore) · js/fbsync.js(putParts2)를 바꾸면 여기도 같이 맞춰야 해요.
import { db, F } from "./fb.js";
import { getLocal, putLocal } from "./localdb.js";
import { kinCodes } from "./regions.js";
import { readKv, seenOf, J, head, within, fail, sortErr, same, tell, wait } from "./atlas.js";

const KEY = "apt.onepan.v1", CFG = "autosync.cfg", AGAIN = 300000;
export const OS = { uid: "", region: "", data: null, src: "", at: 0, v: 0, next: null, st: "", done: 0, total: 0, err: null, checked: 0 };
let cur = null, job = null;
const mine = (uid, region) => OS.uid === uid && OS.region === region;
function show(x) { cur = x; OS.src = x.src; OS.at = x.at; if (OS.data && same(OS.data, x.data)) return; OS.data = x.data; OS.v++; }

// ── ① 이 기기 ──
// 화면이 멈추지 않게 따로 풀기. 못 쓰는 브라우저면 여기서 품
const PICK = `function pick(op, codes) { const o = {}; for (const id in op) { const x = op[id]; if (x && codes.includes(String(x.code || "").slice(0, 5))) o[id] = { nm: x.nm, dn: x.dn, yr: x.yr, hh: x.hh, code: x.code, ps: x.ps, sel: x.sel, h: x.h, q: x.h ? undefined : x.q }; } return o; }`;
const pickHere = new Function(`${PICK}; return pick;`)();
function extract(codes) {
  return new Promise((ok, bad) => {
    const src = `${PICK}
      onmessage = (e) => { const r = indexedDB.open("apt-dashboard"); r.onupgradeneeded = () => r.transaction.abort(); r.onerror = () => postMessage({ err: 1 });
        r.onsuccess = () => { const d = r.result, g = d.transaction("kv").objectStore("kv").get("${KEY}"); g.onerror = () => postMessage({ err: 1 }); g.onsuccess = () => { d.close(); try { postMessage({ o: pick(JSON.parse(g.result || "{}"), e.data) }); } catch (x) { postMessage({ err: 1 }); } }; }; };`;
    let w, url; const end = (f, v) => { clearTimeout(t); if (w) w.terminate(); if (url) URL.revokeObjectURL(url); f(v); }, t = setTimeout(() => end(bad, new Error("slow")), 15000);
    try { url = URL.createObjectURL(new Blob([src], { type: "text/javascript" })); w = new Worker(url); } catch (e) { return end(bad, e); }
    w.onmessage = (e) => (e.data.err ? end(bad, new Error("read")) : end(ok, e.data.o)); w.onerror = (e) => end(bad, e); w.postMessage(codes);
  }).catch(async () => { const kv = await readKv([KEY]); return pickHere(J(kv[KEY]) || {}, codes); });
}
const hereName = (uid, region) => `op|${uid}|${region}`, copyName = (uid, region) => `opc|${uid}|${region}`;
async function readHere(uid, region) {
  const kv = await readKv(["v:" + KEY, CFG]), cfg = J(kv[CFG]), seen = seenOf(cfg), stamp = kv["v:" + KEY];
  if (seen && seen.uid !== uid) return null;                       // 다른 계정으로 맞춘 자료
  const ver = { kind: seen ? seen.kind : 0, ver: seen ? seen.ver : 0, at: (cfg && cfg.last) || 0, src: "here" };
  const old = stamp ? await getLocal(hereName(uid, region)) : null;
  if (old && old.stamp === stamp) return { ...ver, data: old.data };
  if (!stamp && !seen && (await readKv([KEY]))[KEY] == null) return null;      // 이 기기에서는 아틀라스를 쓴 적이 없음
  const data = await extract(kinCodes(region));
  if (stamp) putLocal(hereName(uid, region), { stamp, data }).catch(() => {});
  return { ...ver, data };
}
export async function peekOp(uid, region) {
  if (!mine(uid, region)) { Object.assign(OS, { uid, region, data: null, src: "", at: 0, next: null, st: "", err: null, checked: 0, v: OS.v + 1 }); cur = null; job = null; }
  const [here, copy] = await Promise.all([readHere(uid, region).catch((e) => { console.warn(e); return null; }), getLocal(copyName(uid, region))]);
  if (!mine(uid, region)) return OS;
  const have = cur && cur.src !== "here" ? cur : copy ? { ...copy, src: "copy" } : null;
  const best = here && (!have || (here.kind === 2 && here.ver >= have.ov)) ? here : have || here;
  if (best && !OS.next) show(best);
  return OS;
}

// ── ② 구글 ──
async function load(uid, region, h) {
  const get = (id) => within(F.getDocFromServer(F.doc(db, "users", uid, "autosync", id)));
  const x = await get("opx"); if (!x.exists() || x.data().v !== h.ov) throw fail("busy", "");
  const ix = J(x.data().t) || {}, codes = kinCodes(region), names = Object.keys(ix.p || {}).filter((n) => codes.includes(n.split("|")[1]));
  OS.st = "load"; OS.done = 0; OS.total = names.reduce((a, n) => a + ix.p[n][1], 0); tell();
  const got = {};
  await Promise.all(names.map(async (n) => {
    const [id, k] = ix.p[n];
    const s = await Promise.all(Array.from({ length: k }, async (_, j) => { const d = await get(`${id}c${j}`); if (!d.exists()) throw fail("busy", ""); if (mine(uid, region)) { OS.done++; tell(); } return d.data().t; }));
    got[n] = JSON.parse(s.join(""));
  }));
  const op = {};
  names.filter((n) => n.startsWith("i|")).forEach((n) => Object.assign(op, got[n]));
  names.filter((n) => n.startsWith("h|")).forEach((n) => { const ym = n.split("|")[2]; Object.entries(got[n]).forEach(([id, ex]) => { const it = op[id]; if (it && it.h) Object.entries(ex).forEach(([g, rec]) => { if (it.h[g] && typeof it.h[g] === "object") it.h[g][ym] = rec; }); }); });
  return { data: pickHere(op, codes), kind: 2, ov: h.ov, at: h.at };
}
const upToDate = (h) => cur && (cur.src === "here" ? cur.kind === 2 && cur.ver >= h.ov && cur.ver <= h.ver : cur.ov === h.ov);
export function checkOp(uid, region, { force = false, swap = () => true } = {}) {
  if (job && job.region === region) return job.p;
  if (!force && mine(uid, region) && OS.checked && Date.now() - OS.checked < AGAIN && OS.st === "ok") return Promise.resolve(OS);
  Object.assign(OS, { st: "check", err: null, done: 0, total: 0 }); tell();
  const me = { region };
  me.p = (async () => {
    if (navigator.onLine === false) throw fail("offline", "");
    for (let i = 0; ; i++) {
      try {
        const h = await head(uid, force || i > 0); if (!mine(uid, region)) return;
        if (h.kind !== 2) { if (OS.data) break; throw fail("oldop", ""); }
        if (upToDate(h)) { OS.next = null; break; }
        if (OS.next && OS.next.ov === h.ov) break;
        const x = await load(uid, region, h); putLocal(copyName(uid, region), x).catch(() => {});
        if (!mine(uid, region)) return;
        const y = { ...x, src: "cloud" };
        if (!OS.data || same(OS.data, x.data) || swap()) { OS.next = null; show(y); } else OS.next = y;
        break;
      } catch (e) { if (e.why !== "busy" || i >= 2) throw e; await wait(1500); }
    }
    if (mine(uid, region)) { OS.st = "ok"; OS.checked = Date.now(); }
  })().catch((e) => { if (mine(uid, region)) { OS.st = "err"; OS.err = sortErr(e); } }).then(() => { if (job === me) job = null; tell(); return OS; });
  job = me; return me.p;
}
export function takeOp() { if (OS.next) { show(OS.next); OS.next = null; tell(); } }
export async function warmOp(uid, region, swap) { if (!region) return OS; if (!mine(uid, region) || !OS.data) await peekOp(uid, region); return checkOp(uid, region, { swap }); }

// ── 목록 만들기 ──
export const binOf = (a) => { a = +a; return a >= 58 && a < 61 ? "59" : a >= 72 && a < 77 ? "74" : a >= 83 && a < 86 ? "84" : ""; };      // 한판정리와 같은 평형 묶음 (전용㎡)
export const pyOf = (it, g) => { const p = (it.ps && it.ps[g]) || {}; return Math.round((+p.sup || (+p.exc || +g) * 1.33) / 3.3058); };
export function opRows(data) {
  const out = []; let none = 0;
  Object.entries(data || {}).forEach(([id, it]) => {
    const H = it.h || Object.fromEntries(Object.entries(it.q || {}).map(([g, q]) => { const m = /(\d{4})\D{1,3}(\d{1,2})/.exec((q && q.at) || ""); return [g, m ? { [+m[1] * 100 + +m[2]]: q } : {}]; }));
    (Array.isArray(it.sel) ? it.sel : Object.keys(H)).forEach((g) => {
      const q = H[g] || {}, ys = Object.keys(q).map(Number).filter((y) => y && q[y]).sort((a, b) => b - a), ym = ys[0];
      if (!ym || q[ym].s == null) { none++; return; }
      const s = q[ym].s, py = ys.find((y) => y < ym && q[y].s != null), ry = q[ym].r != null ? ym : ys.find((y) => y < ym && y >= ym - (ym % 100 > 3 ? 3 : 91) && q[y].r != null);      // 전세 호가가 없으면 3달 안의 지난 전세
      const r = ry ? q[ry].r : null;
      out.push({ id: `${id}#${g}`, it, g, bin: binOf(g), py: pyOf(it, g), ym, s, r, rym: ry && ry !== ym ? ry : 0, gap: r != null ? s - r : null, was: py ? q[py].s : null, wym: py || 0, d: py ? s - q[py].s : null, pct: py && q[py].s ? ((s - q[py].s) / q[py].s) * 100 : null });
    });
  });
  return { list: out, none };
}
