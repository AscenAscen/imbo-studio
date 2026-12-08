// 백업 — 매일 자동 보관(7일), 급감 경고, 복구, 파일 내보내기·불러오기
import { db, F } from "./fb.js";

const COL = "imbo_backups";
const META = () => F.doc(db, COL, "_meta");
const CHUNK = 250000; // 한 조각 글자 수 (Firestore 문서 1MB 제한 안쪽)
const KEEP_DAYS = 7;

export function todayKST() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

export async function getMeta() {
  const s = await F.getDoc(META());
  return s.exists() ? s.data() : { dates: [] };
}

// 지금 카드 전체를 오늘 날짜로 보관
export async function snapshot(cards) {
  const date = todayKST();
  const json = JSON.stringify(cards); // 엑셀 표 내용(imbo_xrows)은 용량이 커서 보관본에 넣지 않음 — 원본 파일로 다시 올리면 돼요
  const parts = Math.max(1, Math.ceil(json.length / CHUNK));
  const meta = await getMeta();
  const old = (meta.dates || []).find((x) => x.date === date);

  const batch = F.writeBatch(db);
  for (let i = 0; i < parts; i++) {
    batch.set(F.doc(db, COL, `${date}__${i}`), { date, part: i, parts, data: json.slice(i * CHUNK, (i + 1) * CHUNK) });
  }
  if (old) for (let i = parts; i < old.parts; i++) batch.delete(F.doc(db, COL, `${date}__${i}`));

  const live = cards.filter((c) => !c.deleted).length;
  let dates = (meta.dates || []).filter((x) => x.date !== date);
  dates.push({ date, parts, count: live, at: Date.now() });
  dates.sort((a, b) => (a.date < b.date ? 1 : -1));
  const drop = dates.slice(KEEP_DAYS);
  dates = dates.slice(0, KEEP_DAYS);
  for (const d of drop) for (let i = 0; i < d.parts; i++) batch.delete(F.doc(db, COL, `${d.date}__${i}`));

  batch.set(META(), { dates, lastDate: date, lastCount: live, lastAt: Date.now() });
  await batch.commit();
  return { date, count: live };
}

// 하루 한 번 자동 보관. 카드가 갑자기 많이 줄었으면 보관하지 않고 경고
export async function autoDaily(cards) {
  const meta = await getMeta();
  const live = cards.filter((c) => !c.deleted).length;
  const prev = meta.lastCount || 0;
  if (prev >= 5 && live < prev * 0.8) {
    return { warn: { prev, now: live, date: meta.lastDate } };
  }
  if (meta.lastDate !== todayKST()) {
    const r = await snapshot(cards);
    return { saved: r };
  }
  return { ok: true, meta };
}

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
  return JSON.parse(json);
}

// 보관본의 카드를 되살림 (보관본에 없는 지금 카드는 그대로 둠)
export async function restoreCards(cards, onProgress) {
  let done = 0;
  for (let i = 0; i < cards.length; i += 400) {
    const batch = F.writeBatch(db);
    for (const c of cards.slice(i, i + 400)) {
      if (!c.id) continue;
      const { id, ...data } = c;
      batch.set(F.doc(db, "imbo_cards", id), { ...data, private: !!data.private });
      done++;
    }
    await batch.commit();
    onProgress && onProgress(done, cards.length);
  }
  return done;
}

export function downloadJSON(cards) {
  const blob = new Blob([JSON.stringify({ app: "imbo-studio", v: 1, at: Date.now(), cards }, null, 1)], { type: "application/json" });
  saveBlob(blob, `임보스튜디오_백업_${todayKST()}.json`);
}

export async function readJSONFile(file) {
  const text = await file.text();
  const d = JSON.parse(text);
  const cards = Array.isArray(d) ? d : d.cards;
  if (!Array.isArray(cards)) throw new Error("임보 스튜디오 백업 파일이 아니에요");
  return cards;
}

let xlsxReady = null;
export function loadXLSX() {
  if (window.XLSX) return Promise.resolve();
  if (!xlsxReady) {
    xlsxReady = new Promise((ok, bad) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
      s.onload = ok;
      s.onerror = () => bad(new Error("엑셀 도구를 불러오지 못했어요"));
      document.head.appendChild(s);
    });
  }
  return xlsxReady;
}

// rows: [{열이름: 값}, ...]
export async function downloadExcel(rows, sheetName = "카드") {
  await loadXLSX();
  const ws = window.XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = Object.keys(rows[0] || {}).map((k) => ({ wch: k === "내용" ? 60 : 14 }));
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, sheetName);
  window.XLSX.writeFile(wb, `임보스튜디오_${todayKST()}.xlsx`);
}

function saveBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
