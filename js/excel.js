// 엑셀 업로드 — 원본 파일은 저장하지 않고, 표 내용만 조각내서 저장
import { db, F } from "./fb.js";
import { REGIONS, SIDO_SHORT, cityList, oldList } from "./regions.js";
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
  return { code, sidoS: SIDO_SHORT[sido] || sido, sgg: nz(sgg), last: parts.length > 1 ? parts[parts.length - 1] : "" };
});
const CITY_IDX = cityList().map(([code, sido, nm]) => ({ code, sidoS: SIDO_SHORT[sido] || sido, sgg: nz(nm) }));
const OLD_IDX = oldList().map(([code, sido, nm]) => ({ code, sidoS: SIDO_SHORT[sido] || sido, sgg: nz(nm) }));
const SEJONG = (REGIONS.find((r) => r[1].startsWith("세종")) || [""])[0];
const SIDO_RX = [[/^(전남광주|광주전남)/, ["광주", "전남"]], [/^서울/, ["서울"]], [/^부산/, ["부산"]], [/^대구/, ["대구"]], [/^인천/, ["인천"]], [/^광주(?!시)/, ["광주"]], [/^대전/, ["대전"]],
  [/^울산/, ["울산"]], [/^세종/, ["세종"]], [/^경기/, ["경기"]], [/^강원/, ["강원"]], [/^(충청북|충북)/, ["충북"]], [/^(충청남|충남)/, ["충남"]], [/^(전라북|전북)/, ["전북"]],
  [/^(전라남|전남)/, ["전남"]], [/^(경상북|경북)/, ["경북"]], [/^(경상남|경남)/, ["경남"]], [/^제주/, ["제주"]]];
const SIDO_ONLY = /^(전남광주통합|서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청?북|충청?남|전라?북|전라?남|경상?북|경상?남|제주)(특별자치시|특별자치도|통합특별시|특별시|광역시|시|도)?$/;
// 글자 앞부분의 시도 → ["부산"] (모르면 [])
function sidoKeys(v) { const t = nz(v); const m = SIDO_RX.find(([rx]) => rx.test(t)); return m ? m[1] : []; }
export const isSidoName = (v) => { const t = nz(v); return t !== "제주시" && t !== "광주시" && SIDO_ONLY.test(t); };

// 값 하나를 지역 코드로. hint = 같은 줄의 시도 칸이나 바로 위에 나온 시도 이름 (이름이 겹치는 중구·남구 등을 가를 때)
const memo = new Map();
export function matchRegion(value, hint = "") {
  const k = value + "|" + hint;
  let r = memo.get(k);
  if (r === undefined) { r = findRegion(value, hint); if (memo.size > 50000) memo.clear(); memo.set(k, r); }
  return r;
}
function findRegion(value, hint) {
  const v = nz(value);
  if (/^세종(특별자치)?시?$/.test(v)) return SEJONG;
  if (!v || v.length < 2 || isSidoName(v)) return "";
  const own = sidoKeys(v), hk = sidoKeys(hint), ks = own.length ? own : hk;
  const inSido = (list) => { for (const k of [own, hk]) if (k.length) { const x = list.filter((c) => k.includes(c.r.sidoS)); if (x.length) return x; } return null; };
  // 이름이 들어 있는 곳을 모두 찾고, 시도로 거른 뒤 가장 길게 맞은 곳을 고름 (강서구 > 서구, 일산동구 > 동구)
  let c = [];
  REG_IDX.forEach((r) => {
    if (v.includes(r.sgg)) c.push({ r, n: r.sgg.length });
    else if (r.last && v.endsWith(r.last)) c.push({ r, n: r.last.length });
  });
  if (c.length) {
    const same = inSido(c);
    if (same) c = same;
    else if (ks.length) {   // 인천 중구·동구·서구처럼 지금은 없어진 구
      const o = OLD_IDX.filter((r) => ks.includes(r.sidoS) && v.includes(r.sgg));
      if (o.length === 1) return o[0].code;
    }
    const max = Math.max(...c.map((x) => x.n));
    c = c.filter((x) => x.n === max);
    return c.length === 1 ? c[0].r.code : "";
  }
  // 구 이름이 없고 시까지만 적힌 줄 (안양시, 경기도 화성시 반송동 …)
  let t = CITY_IDX.filter((r) => v.includes(r.sgg)).map((r) => ({ r }));
  if (t.length > 1) t = inSido(t) || t;
  return t.length === 1 ? t[0].r.code : "";
}
// 이름이 겹쳐서 못 정했더라도 "지역 이름처럼 보이는지"
const looksRegion = (v) => { const t = nz(v); return t.length >= 2 && !isSidoName(t) && (REG_IDX.some((r) => t.includes(r.sgg) || (r.last && t.endsWith(r.last))) || CITY_IDX.some((r) => t.includes(r.sgg)) || /[가-힣]+(시|군|구)$/.test(t)); };

// 지역 열 찾기: 이름에 시군구·지역이 있거나, 값이 지역 이름과 잘 맞는 열
export function detectRegionCol(headers, rows) {
  const sample = rows.slice(0, 80);
  let best = -1, bestScore = 0;
  headers.forEach((h, i) => {
    const vals = sample.map((r) => r[i]).filter(Boolean);
    if (!vals.length) return;
    const hit = vals.filter(looksRegion).length / vals.length;
    const named = /시군구|지역|행정구역|구군|시·군·구|소재지|주소/.test(h) ? 0.3 : 0;
    const score = hit + named;
    if (hit >= 0.4 && score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}
// 시도 열 찾기: 값이 거의 다 시도 이름인 열 (빈칸은 위 칸과 같다고 봄)
export function detectSidoCol(headers, rows, regionCol) {
  const sample = rows.slice(0, 200);
  for (let i = 0; i < headers.length; i++) {
    if (i === regionCol) continue;
    const vals = sample.map((r) => r[i]).filter(Boolean);
    if (vals.length && vals.filter(isSidoName).length / vals.length >= 0.8) return i;
  }
  return -1;
}
// 줄마다 지역 코드 정하기 (위에서부터 차례로 불러야 함: 시도 칸이 비어 있으면 위 줄의 시도를 이어 씀)
export function regionReader(regionCol, sidoCol = -1) {
  let last = "";
  return (row) => {
    if (regionCol < 0) return "";
    const v = row[regionCol], sd = sidoCol >= 0 ? row[sidoCol] : "";
    if (sd && isSidoName(sd)) last = sd;
    if (isSidoName(v)) { last = v; return ""; }
    return matchRegion(v, last);
  };
}

// ───────── 저장·불러오기 ─────────
// sheets: [{ name, headers, rows, rowNo, headerRow, regionCol, sidoCol }]
// ver: 새 버전 표시. 새 조각을 다 올린 뒤에 카드가 새 버전을 가리키게 하고, 옛 조각은 그다음에 지움
export async function saveRows(cardId, sheets, isPrivate, onProgress, ver = "") {
  const docs = [];
  const regions = new Set();
  const meta = sheets.map((s, si) => {
    const read = regionReader(s.regionCol, s.sidoCol ?? -1);
    const packed = s.rows.map((r, i) => {
      const rc = read(r);
      if (rc) regions.add(rc);
      return [rc, s.rowNo[i], ...r];
    });
    let chunk = [], size = 0, ci = 0;
    const flush = () => {
      if (!chunk.length) return;
      docs.push({ id: `${cardId}__${ver ? ver + "__" : ""}${si}__${ci}`, data: { card: cardId, sheet: si, chunk: ci, private: !!isPrivate, rows: JSON.stringify(chunk), ...(ver ? { ver } : {}) } });
      chunk = []; size = 0; ci++;
    };
    for (const row of packed) {
      const len = JSON.stringify(row).length;
      if (size + len > CHUNK) flush();
      chunk.push(row); size += len;
    }
    flush();
    return { name: s.name, headers: s.headers, rowCount: s.rows.length, headerRow: s.headerRow, regionCol: s.regionCol, sidoCol: s.sidoCol ?? -1, chunks: ci };
  });
  try {
    for (let i = 0; i < docs.length; i += 8) {
      const batch = F.writeBatch(db);
      docs.slice(i, i + 8).forEach((d) => batch.set(F.doc(db, COL, d.id), d.data));
      await batch.commit();
      onProgress && onProgress(Math.min(i + 8, docs.length), docs.length);
    }
  } catch (e) {
    if (ver) deleteRows(cardId, (v) => v === ver).catch(() => {});   // 올리다 만 조각만 치움 (예전 표는 그대로)
    throw e;
  }
  return { sheets: meta, regions: [...regions], rowCount: meta.reduce((a, s) => a + s.rowCount, 0) };
}

// 카드의 표 조각 지우기. pick(ver) 가 참인 조각만 (없으면 전부)
export async function deleteRows(cardId, pick) {
  const snap = await F.getDocs(F.query(F.collection(db, COL), F.where("card", "==", cardId)));
  const docs = snap.docs.filter((d) => !pick || pick(d.data().ver || ""));
  for (let i = 0; i < docs.length; i += 400) {
    const batch = F.writeBatch(db);
    docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  return docs.length;
}

export async function setRowsPrivate(cardId, val) {
  const snap = await F.getDocs(F.query(F.collection(db, COL), F.where("card", "==", cardId)));
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = F.writeBatch(db);
    snap.docs.slice(i, i + 400).forEach((d) => batch.update(d.ref, { private: !!val }));
    await batch.commit();
  }
}

// 결과: Map(cardId → [시트별 줄들]). cards 에 적힌 버전의 조각만 씀
function unpack(docs, cardOf) {
  const out = new Map();
  docs.forEach((d) => {
    const x = d.data(), c = cardOf(x.card);
    if ((x.ver || "") !== ((c && c.xver) || "")) return;
    if (!out.has(x.card)) out.set(x.card, []);
    const sheets = out.get(x.card);
    (sheets[x.sheet] = sheets[x.sheet] || []).push({ chunk: x.chunk, rows: JSON.parse(x.rows) });
  });
  out.forEach((sheets, id) => {
    const card = cardOf(id);
    out.set(id, Array.from(sheets, (parts, si) => {
      const rows = (parts || []).sort((a, b) => a.chunk - b.chunk).flatMap((p) => p.rows);
      return refill(card && card.sheets && card.sheets[si], rows);
    }));
  });
  return out;
}
// 예전에 올려서 지역이 비어 있는 줄도 지금 방식으로 다시 맞춤 (시도 칸은 없으면 찾아봄)
function refill(sheet, rows) {
  if (!sheet || !(sheet.regionCol >= 0) || !rows.length || !rows.some((r) => !r[0])) return rows;
  let sc = sheet.sidoCol;
  if (sc === undefined) sc = detectSidoCol(sheet.headers || [], rows.slice(0, 200).map((r) => r.slice(2)), sheet.regionCol);
  const read = regionReader(sheet.regionCol, sc);
  rows.forEach((r) => { const c = read(r.slice(2, 2 + Math.max(sheet.regionCol, sc) + 1)); if (!r[0]) r[0] = c; });
  return rows;
}

export async function loadRows(card, owner) {
  const col = F.collection(db, COL);
  const q = owner ? F.query(col, F.where("card", "==", card.id)) : F.query(col, F.where("card", "==", card.id), F.where("private", "==", false));
  const snap = await F.getDocs(q);
  return unpack(snap.docs, () => card).get(card.id) || [];
}

export async function loadAllRows(owner, cardOf) {
  const col = F.collection(db, COL);
  const snap = await F.getDocs(owner ? col : F.query(col, F.where("private", "==", false)));
  return unpack(snap.docs, cardOf);
}
