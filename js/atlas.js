// 11단계: 단지 아틀라스 자료 읽기 (읽기만 — 아틀라스 자료는 절대 고치지 않음)
//  ① Firestore users/{내 계정}/autosync  (meta + 조각 c0, c1…)  → 시세트래킹·1등뽑기·랜드마크·원페이지 글
//  ② 이 PC의 아틀라스 저장소 (같은 주소라 읽을 수 있음)          → 시세그룹핑 (동기화 안 되는 값)
import { db, F } from "./fb.js";

export async function loadCloud(uid) {
  const base = (id) => F.doc(db, "users", uid, "autosync", id);
  const m = await F.getDoc(base("meta"));
  if (!m.exists()) return null;
  const { ver, n } = m.data();
  const snaps = await Promise.all(Array.from({ length: n }, (_, i) => F.getDoc(base("c" + i))));
  if (snaps.some((s) => !s.exists() || s.data().v !== ver)) throw new Error("아틀라스가 지금 올리는 중이에요. 잠시 뒤 다시 눌러 주세요.");
  const doc = JSON.parse(snaps.map((s) => s.data().t).join(""));
  if (!doc || doc.type !== "apt-autosync" || !doc.data) throw new Error("아틀라스 동기화 기록 형식이 달라요.");
  return { data: doc.data, savedAt: doc.savedAt || "", device: doc.device || "" };
}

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
