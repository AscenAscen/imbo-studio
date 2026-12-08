// 엑셀 업로드 — 원본 파일은 저장하지 않고, 표 내용만 조각내서 저장
import { db, F } from "./fb.js";
import { REGIONS, SIDO_SHORT } from "./regions.js";
import { loadXLSX } from "./backup.js";

const COL = "imbo_xrows";
const CHUNK = 250000;          // 한 조각 글자 수 (문서 1MB 제한 안쪽)
export const MAX_ROWS = 200000; // 한 번에 올릴 수 있는 줄 수

// ───────── 파일 읽기 ─────────
export async function parseFile(file) {
  await loadXLSX();
  const buf = await file.arrayBuffer();
  const wb = window.XLSX.read(buf, { type: "array" });
  return wb.SheetNames.map((name) => {
    const aoa = window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: "", blankrows: false });
    return { name, aoa: aoa.map((r) => r.map((v) => String(v ?? "").trim())) };
  }).filter((s) => s.aoa.length);
}

// 머리글 줄 찾기: 위쪽 제목 줄을 건너뛰고, 칸이 충분히 채워진 첫 줄
export function detectHeader(aoa) {
  const filled = (r) => r.filter((v) => v !== "").length;
  const max = Math.max(...aoa.slice(0, 30).map(filled), 1);
  const need = Math.max(2, Math.ceil(max * 0.6));
  const i = aoa.slice(0, 30).findIndex((r) => filled(r) >= need);
  return i < 0 ? 0 : i;
}

// 머리글 아래 줄들을 표로 정리
export function buildSheet(aoa, headerRow) {
  const raw = aoa[headerRow] || [];
  let width = raw.length;
  for (const r of aoa.slice(headerRow + 1, headerRow + 200)) width = Math.max(width, r.length);
  const seen = {};
  const headers = Array.from({ length: width }, (_, i) => {
    let h = raw[i] || `열${i + 1}`;
    if (seen[h]) h = `${h}(${++seen[h]})`; else seen[h] = 1;
    return h;
  });
  const rows = [];
  const rowNo = [];
  aoa.slice(headerRow + 1).forEach((r, i) => {
    if (!r.some((v) => v !== "")) return;
    const row = Array.from({ length: width }, (_, j) => r[j] ?? "");
    rows.push(row);
    rowNo.push(headerRow + 2 + i); // 엑셀에서의 실제 줄 번호
  });
  return { headers, rows, rowNo };
}

// ───────── 지역 맞추기 ─────────
const nz = (s) => String(s || "").replace(/\s+/g, "");
const REG_IDX = REGIONS.map(([code, sido, sgg]) => {
  const parts = sgg.split(" ");
  return { code, sido: nz(sido), sidoS: SIDO_SHORT[sido] || sido, sgg: nz(sgg), last: parts.length > 1 ? parts[parts.length - 1] : "" };
});

export function matchRegion(value) {
  const v = nz(value);
  if (!v || v.length < 2) return "";
  let c = REG_IDX.filter((r) => v.includes(r.sgg));
  if (!c.length) c = REG_IDX.filter((r) => r.last && (v === r.last || v.endsWith(r.last)));
  if (c.length > 1) {
    const withSido = c.filter((r) => v.includes(r.sido) || v.startsWith(r.sidoS));
    if (withSido.length) c = withSido;
  }
  if (c.length > 1) {
    const longest = Math.max(...c.map((r) => r.sgg.length));
    c = c.filter((r) => r.sgg.length === longest);
  }
  return c.length === 1 ? c[0].code : "";
}

// 지역 열 찾기: 이름에 시군구·지역이 있거나, 값이 지역 이름과 잘 맞는 열
export function detectRegionCol(headers, rows) {
  const sample = rows.slice(0, 60);
  let best = -1, bestScore = 0;
  headers.forEach((h, i) => {
    const vals = sample.map((r) => r[i]).filter(Boolean);
    if (!vals.length) return;
    const hit = vals.filter((v) => matchRegion(v)).length / vals.length;
    const named = /시군구|지역|행정구역|시도|구군|시·군·구|소재지|주소/.test(h) ? 0.3 : 0;
    const score = hit + named;
    if (hit >= 0.4 && score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}

// ───────── 저장·불러오기 ─────────
// sheets: [{ name, headers, rows, rowNo, headerRow, regionCol }]
export async function saveRows(cardId, sheets, isPrivate, onProgress) {
  const docs = [];
  const regions = new Set();
  const meta = sheets.map((s, si) => {
    const packed = s.rows.map((r, i) => {
      const rc = s.regionCol >= 0 ? matchRegion(r[s.regionCol]) : "";
      if (rc) regions.add(rc);
      return [rc, s.rowNo[i], ...r];
    });
    let chunk = [], size = 0, ci = 0;
    const flush = () => {
      if (!chunk.length) return;
      docs.push({ id: `${cardId}__${si}__${ci}`, data: { card: cardId, sheet: si, chunk: ci, private: !!isPrivate, rows: JSON.stringify(chunk) } });
      chunk = []; size = 0; ci++;
    };
    for (const row of packed) {
      const len = JSON.stringify(row).length;
      if (size + len > CHUNK) flush();
      chunk.push(row); size += len;
    }
    flush();
    return { name: s.name, headers: s.headers, rowCount: s.rows.length, headerRow: s.headerRow, regionCol: s.regionCol, chunks: ci };
  });
  for (let i = 0; i < docs.length; i += 8) {
    const batch = F.writeBatch(db);
    docs.slice(i, i + 8).forEach((d) => batch.set(F.doc(db, COL, d.id), d.data));
    await batch.commit();
    onProgress && onProgress(Math.min(i + 8, docs.length), docs.length);
  }
  return { sheets: meta, regions: [...regions], rowCount: meta.reduce((a, s) => a + s.rowCount, 0) };
}

export async function deleteRows(cardId) {
  const snap = await F.getDocs(F.query(F.collection(db, COL), F.where("card", "==", cardId)));
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = F.writeBatch(db);
    snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  return snap.size;
}

export async function setRowsPrivate(cardId, val) {
  const snap = await F.getDocs(F.query(F.collection(db, COL), F.where("card", "==", cardId)));
  const batch = F.writeBatch(db);
  snap.docs.forEach((d) => batch.update(d.ref, { private: !!val }));
  await batch.commit();
}

// 결과: Map(cardId → [{ rows: [[rc, rowNo, ...cells]] } 시트별])
function unpack(docs) {
  const out = new Map();
  docs.forEach((d) => {
    const x = d.data();
    if (!out.has(x.card)) out.set(x.card, []);
    const sheets = out.get(x.card);
    (sheets[x.sheet] = sheets[x.sheet] || []).push({ chunk: x.chunk, rows: JSON.parse(x.rows) });
  });
  out.forEach((sheets, id) => out.set(id, sheets.map((parts) => (parts || []).sort((a, b) => a.chunk - b.chunk).flatMap((p) => p.rows))));
  return out;
}

export async function loadRows(cardId, owner) {
  const col = F.collection(db, COL);
  const q = owner ? F.query(col, F.where("card", "==", cardId)) : F.query(col, F.where("card", "==", cardId), F.where("private", "==", false));
  const snap = await F.getDocs(q);
  return unpack(snap.docs).get(cardId) || [];
}

export async function loadAllRows(owner) {
  const col = F.collection(db, COL);
  const snap = await F.getDocs(owner ? col : F.query(col, F.where("private", "==", false)));
  return unpack(snap.docs);
}
