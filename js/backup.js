// 백업 — 매일 자동 보관(7일), 급감 경고, 복구, 파일 내보내기·불러오기
// 보관하는 것: 카드 · 임보(보고서) · 설정(판단 기준·동의어·내 목차 양식·호재 단계·뉴스 키워드). 엑셀 표 내용은 용량이 커서 빠짐
import { db, F } from "./fb.js";

const COL = "imbo_backups";
const META = () => F.doc(db, COL, "_meta");
const CHUNK = 250000; // 한 조각 글자 수 (Firestore 문서 1MB 제한 안쪽)
const KEEP_DAYS = 7;
export const SETTING_DOCS = ["criteria", "synonyms", "hojae_stages", "news", "report_tpl"];

export function todayKST() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

export async function getMeta() {
  const s = await F.getDoc(META());
  return s.exists() ? s.data() : { dates: [] };
}

// 설정 문서들을 그대로 읽어 { 이름: 내용 }
export async function readSettings() {
  const out = {};
  await Promise.all(SETTING_DOCS.map(async (id) => { const s = await F.getDoc(F.doc(db, "imbo_settings", id)); if (s.exists()) out[id] = s.data(); }));
  return out;
}

// pack = { cards, reports } → 오늘 날짜로 보관
export async function snapshot({ cards, reports }) {
  const date = todayKST();
  const settings = await readSettings();
  const json = JSON.stringify({ v: 2, cards, reports, settings });
  const parts = Math.max(1, Math.ceil(json.length / CHUNK));
  const meta = await getMeta();
  const old = (meta.dates || []).find((x) => x.date === date);

  for (let i = 0; i < parts; i += 8) {   // 한 번에 보낼 수 있는 크기(10MB)를 넘지 않게 나눔
    const batch = F.writeBatch(db);
    for (let j = i; j < Math.min(parts, i + 8); j++) batch.set(F.doc(db, COL, `${date}__${j}`), { date, part: j, parts, data: json.slice(j * CHUNK, (j + 1) * CHUNK) });
    await batch.commit();
  }
  const batch = F.writeBatch(db);
  if (old) for (let i = parts; i < old.parts; i++) batch.delete(F.doc(db, COL, `${date}__${i}`));
  const live = cards.filter((c) => !c.deleted).length, liveR = reports.filter((r) => !r.deleted).length;
  let dates = (meta.dates || []).filter((x) => x.date !== date);
  dates.push({ date, parts, count: live, reports: liveR, at: Date.now() });
  dates.sort((a, b) => (a.date < b.date ? 1 : -1));
  const drop = dates.slice(KEEP_DAYS);
  dates = dates.slice(0, KEEP_DAYS);
  for (const d of drop) for (let i = 0; i < d.parts; i++) batch.delete(F.doc(db, COL, `${d.date}__${i}`));
  batch.set(META(), { dates, lastDate: date, lastCount: live, lastReports: liveR, lastAt: Date.now() });
  await batch.commit();
  return { date, count: live, reports: liveR };
}

// 하루 한 번 자동 보관. 카드나 임보가 갑자기 많이 줄었으면 보관하지 않고 경고
export async function autoDaily(pack) {
  const meta = await getMeta();
  const live = pack.cards.filter((c) => !c.deleted).length, liveR = pack.reports.filter((r) => !r.deleted).length;
  const prev = meta.lastCount || 0, prevR = meta.lastReports || 0;
  if (prev >= 5 && live < prev * 0.8) return { warn: { what: "카드", prev, now: live, date: meta.lastDate }, meta };
  if (prevR >= 3 && liveR < prevR * 0.6) return { warn: { what: "임보", prev: prevR, now: liveR, date: meta.lastDate }, meta };
  if (meta.lastDate !== todayKST()) return { saved: await snapshot(pack), meta: await getMeta() };
  return { ok: true, meta };
}

// 예전 보관본(카드 목록만)도 같은 모양으로 맞춤
const shape = (d) => (Array.isArray(d) ? { cards: d, reports: [], settings: {} } : { cards: d.cards || [], reports: d.reports || [], settings: d.settings || {} });

export async function loadSnapshot(date) {
  const meta = await getMeta();
  const info = (meta.dates || []).find((x) => x.date === date);
  if (!info) throw new Error("보관본을 찾을 수 없어요");
  let json = "";
  for (let i = 0; i < info.parts; i++) {
    const s = await F.getDoc(F.doc(db, COL, `${date}__${i}`));
    if (!s.exists()) throw new Error("보관본 일부가 비어 있어요");
    json += s.data().data;
  }
  return shape(JSON.parse(json));
}

// 되살리기 (보관본에 없는 지금 자료는 그대로 둠). pick = { cards: true, reports: [id…], settings: true }
export async function restore(data, pick, onProgress) {
  const jobs = [];
  if (pick.cards) data.cards.forEach((c) => { if (c.id) { const { id, ...d } = c; jobs.push([F.doc(db, "imbo_cards", id), { ...d, private: !!d.private }]); } });
  const ids = new Set(pick.reports || []);
  data.reports.forEach((r) => { if (r.id && ids.has(r.id)) { const { id, ...d } = r; jobs.push([F.doc(db, "imbo_reports", id), d]); } });
  if (pick.settings) Object.entries(data.settings).forEach(([id, d]) => { if (SETTING_DOCS.includes(id)) jobs.push([F.doc(db, "imbo_settings", id), d]); });
  let done = 0;
  let batch = F.writeBatch(db), n = 0, size = 0;
  for (const [ref, d] of jobs) {
    const len = JSON.stringify(d).length;
    if (n && (n >= 300 || size + len > 2000000)) { await batch.commit(); done += n; onProgress && onProgress(done, jobs.length); batch = F.writeBatch(db); n = 0; size = 0; }
    batch.set(ref, d); n++; size += len;
  }
  if (n) { await batch.commit(); done += n; onProgress && onProgress(done, jobs.length); }
  return done;
}

export async function downloadJSON({ cards, reports }) {
  const settings = await readSettings();
  const blob = new Blob([JSON.stringify({ app: "imbo-studio", v: 2, at: Date.now(), cards, reports, settings }, null, 1)], { type: "application/json" });
  saveBlob(blob, `임보스튜디오_백업_${todayKST()}.json`);
}

export async function readJSONFile(file) {
  let d;
  try { d = JSON.parse(await file.text()); } catch (e) { throw new Error("파일을 읽지 못했어요. 임보 스튜디오 백업 파일(.json)인지 확인해 주세요"); }
  if (!Array.isArray(d) && !(d && Array.isArray(d.cards))) throw new Error("임보 스튜디오 백업 파일이 아니에요");
  return shape(d);
}

let xlsxReady = null;
export function loadXLSX() {
  if (window.XLSX) return Promise.resolve();
  if (!xlsxReady) {
    xlsxReady = new Promise((ok, bad) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
      s.onload = ok;
      s.onerror = () => { xlsxReady = null; bad(new Error("엑셀 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요")); };
      document.head.appendChild(s);
    });
  }
  return xlsxReady;
}

// rows: [{열이름: 값}, ...]
export async function downloadExcel(rows, sheetName = "카드", fileName = "") {
  await loadXLSX();
  const ws = window.XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = Object.keys(rows[0] || {}).map((k) => ({ wch: k === "내용" ? 60 : 14 }));
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, String(sheetName).replace(/[\\/?*[\]:]/g, " ").slice(0, 30) || "표");
  window.XLSX.writeFile(wb, `${fileName || "임보스튜디오"}_${todayKST()}.xlsx`);
}

function saveBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
