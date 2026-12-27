// 단지 아틀라스 자료 읽기 (읽기만 — 아틀라스 자료는 절대 고치지 않음)
//  ① Firestore users/{내 계정}/autosync  → 시세트래킹·1등뽑기·랜드마크·원페이지 글
//     · 새 방식(2026.12.24~): m2(목차) + d0, d1 …      · 예전 방식: meta(목차) + c0, c1 …
//  ② 이 PC의 아틀라스 저장소 (같은 주소라 읽을 수 있음)  → 시세그룹핑 (동기화 안 되는 값)
//  ※ 아틀라스의 저장 방식(js/fbsync.js)을 바꾸면 여기 loadCloud 도 같이 맞춰야 해요.
import { db, F } from "./fb.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function loadCloud(uid) {
  for (let i = 0; ; i++) {
    try { return await readCloud(uid); }
    catch (e) { if (!e.busy || i >= 2) throw e; await wait(1500); }   // 다른 기기가 올리는 중이면 잠깐 기다렸다 다시
  }
}
async function readCloud(uid) {
  const ref = (id) => F.doc(db, "users", uid, "autosync", id);
  const read = async (head, n, ver) => {
    const snaps = await Promise.all(Array.from({ length: n }, (_, i) => F.getDoc(ref(head + i))));
    if (snaps.some((s) => !s.exists() || s.data().v !== ver)) throw Object.assign(new Error("아틀라스가 지금 올리는 중이에요. 잠시 뒤 다시 눌러 주세요."), { busy: true });
    return JSON.parse(snaps.map((s) => s.data().t).join(""));
  };
  const [a, b] = await Promise.all([F.getDoc(ref("m2")), F.getDoc(ref("meta"))]);
  const m2 = a.exists() ? a.data() : null, old = b.exists() ? b.data() : null;
  let doc = null;
  if (m2 && !m2.off) {
    if (!m2.dn) throw changed();
    doc = await read("d", m2.dn, m2.dv);
  } else if (old) {
    const m = old.prev || old;
    if (typeof m.ver !== "number" || !m.n) throw changed();
    doc = await read("c", m.n, m.ver);
  } else return null;
  if (!doc || doc.type !== "apt-autosync" || !doc.data) throw changed();
  return { data: doc.data, savedAt: (m2 && !m2.off && m2.savedAt) || doc.savedAt || "", device: doc.device || "" };
}
const changed = () => new Error("아틀라스의 저장 방식이 바뀐 것 같아요. 임보 스튜디오도 새 방식에 맞춰야 읽을 수 있어요 (js/atlas.js).");

// 이 PC의 아틀라스 값 하나 읽기. 아틀라스 저장소(IndexedDB)가 없으면 새로 만들지 않도록 먼저 확인함.
export async function loadLocal(key) {
  try {
    if (indexedDB.databases) {
      const list = await indexedDB.databases();
      if (list.some((d) => d.name === "apt-dashboard")) {
        const v = await new Promise((ok) => {
          const r = indexedDB.open("apt-dashboard");
          r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (e) { /* 무시 */ } ok(null); };
          r.onerror = () => ok(null);
          r.onsuccess = () => {
            const d = r.result;
            try {
              if (!d.objectStoreNames.contains("kv")) { d.close(); return ok(null); }
              const g = d.transaction("kv").objectStore("kv").get(key);
              g.onsuccess = () => { d.close(); ok(g.result ?? null); };
              g.onerror = () => { d.close(); ok(null); };
            } catch (e) { d.close(); ok(null); }
          };
        });
        if (v) return JSON.parse(v);
      }
    }
  } catch (e) { /* 무시하고 예전 저장소로 */ }
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
}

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
