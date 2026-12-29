// 임보(보고서) 자료 다루기 — 목차 · 슬라이드 상태 · 담은 자료 · 저장 (화면은 app.js, PPT는 ppt.js)
import { db, F } from "./fb.js";
import { S, LS, LOC, ytBody, clone, newId, cardTitle, levelOf, commit, HKINDS } from "./core.js";
import { todayKST } from "./backup.js";
import { regionLabel } from "./regions.js";
import { FORMS, ANY_LOC, formHas } from "./forms.js";

// ───────── 목차 (내 양식) ─────────
// 목차 = 대분류(장) → 슬라이드. 담은 자료·글은 슬라이드마다 sections[슬라이드id] 에 저장.
export const DEFAULT_TPL = [
  { id: "c_market", name: "시장상황 정리", num: false, slides: [{ id: "market", name: "시장상황" }] },
  { id: "c_tutor", name: "튜터님 말씀 정리", num: false, slides: [{ id: "tutor", name: "튜터님 말씀" }] },
  { id: "c_over", name: "지역개요", num: true, slides: [{ id: "onepan", name: "한판정리" }, { id: "zones", name: "생활권 나누기" }, { id: "pop", name: "인구" }] },
  { id: "c_loc", name: "입지분석", num: true, slides: [{ id: "job", name: "직장" }, { id: "traffic", name: "교통" }, { id: "hojae_tr", name: "교통호재" },
    { id: "school", name: "학군" }, { id: "env", name: "환경" }, { id: "hojae_env", name: "환경호재" }, { id: "supply", name: "공급" }, { id: "loc_onepan", name: "한판으로 정리하기" }] },
  { id: "c_price", name: "시세분석", num: true, slides: [{ id: "grade", name: "급지 비교" }, { id: "top10", name: "시세 TOP10 변화" }, { id: "sisemap", name: "시세지도" }, { id: "grouping", name: "시세그룹핑" }] },
  { id: "c_apt", name: "단지분석", num: true, slides: [{ id: "zone_anal", name: "생활권 분석" }] },
  { id: "c_money", name: "투자금", num: false, slides: [{ id: "money", name: "투자금", blank: true }] },
  { id: "c_concl", name: "임장지 결론", num: true, slides: [{ id: "zone_pref", name: "생활권×선호도" }, { id: "in_low", name: "단지 내 저평가" }, { id: "btw_low", name: "단지 간 저평가" },
    { id: "price_list", name: "가격순 나열" }, { id: "top3", name: "TOP3" }] },
  { id: "c_front", name: "앞마당", num: true, slides: [{ id: "front_onepage", name: "원페이지" }, { id: "front_list", name: "투자후보 리스트" }, { id: "front_top3", name: "앞마당 TOP3" }, { id: "jeohwan", name: "저환수원" }] },
  { id: "c_final", name: "투자결론 정리", num: true, slides: [{ id: "priority", name: "투자 우선순위" }, { id: "decision", name: "투자 의사결정", concl: true }] },
];
// 담기 기본 칸을 찾을 때 쓰는 이름 단서 (슬라이드 id가 없을 때)
const HINT_NAMES = { pop: "인구", job: "직장", traffic: "교통", hojae_tr: "교통호재", school: "학군", env: "환경", hojae_env: "환경호재", supply: "공급",
  decision: "의사결정", tutor: "튜터", market: "시장", price_list: "가격순", front_list: "투자후보", grade: "급지", front_onepage: "원페이지", grouping: "그룹핑", top10: "TOP10" };
export const LOC_OF_SLIDE = { hojae_tr: "hojae", hojae_env: "hojae" };

// ───────── 임보 목록 ─────────
export const repList = () => [...S.reports.values()].filter((r) => !r.deleted).sort((a, b) => b.updatedAt - a.updatedAt);
export const trashedReps = () => [...S.reports.values()].filter((r) => r.deleted);
export const activeRep = () => { const r = S.reports.get(LS.get("imbo.report") || ""); return r && !r.deleted ? r : repList()[0] || null; };
export const setActive = (id) => LS.set("imbo.report", id);
export const repSec = (r, k) => ({ items: [], text: "", done: false, ...((r.sections && r.sections[k]) || {}) });
export const tocOf = (r) => (r && Array.isArray(r.toc) && r.toc.length ? r.toc : DEFAULT_TPL);
export const allSlides = (toc) => toc.flatMap((ch) => ch.slides.map((sl) => ({ ...sl, ch })));
// 번호 매기기: 번호 켠 장만 1, 2, 3…
export function chapNums(toc) {
  let n = 0; const m = {};
  toc.forEach((ch) => { m[ch.id] = ch.num ? ++n : null; });
  return m;
}
export const chapLabel = (ch, nums) => (nums[ch.id] ? `${nums[ch.id]}. ` : "") + ch.name;
// 표지는 목차에 없지만 그림 칸을 쓰므로 장표처럼 다룸
export const COVER = { id: "_cover", name: "표지", ch: { id: "_cover", name: "표지", num: false, slides: [{ id: "_cover", name: "표지" }] } };
export const slideById = (r, id) => (id === COVER.id ? COVER : allSlides(tocOf(r)).find((s) => s.id === id) || null);
// 빈 양식의 모양을 고를 때: 기본 장표 id, 없으면 이름으로 짐작
export const hintOf = (sl) => (DEFAULT_TPL.some((ch) => ch.slides.some((x) => x.id === sl.id)) ? sl.id : (Object.entries(HINT_NAMES).filter(([, nm]) => sl.name.replace(/\s/g, "").includes(nm)).sort((a, b) => b[1].length - a[1].length)[0] || [""])[0]);
const sameName = (a, b) => a.replace(/\s*정리$/, "") === b.replace(/\s*정리$/, "");
export const soloName = (ch, sl) => ch.slides.length === 1 && sameName(ch.name, sl.name);
export function slidePath(r, id) {
  const s = slideById(r, id); if (!s) return "";
  const nums = chapNums(tocOf(r));
  return soloName(s.ch, s) ? chapLabel(s.ch, nums) : `${chapLabel(s.ch, nums)} › ${s.name}`;
}
export const conclSlide = (r) => allSlides(tocOf(r)).find((s) => s.concl) || null;

// ───────── 등급·자동 표 ─────────
export const GRADE_IDS = new Set(["pop", "job", "traffic", "hojae_tr", "school", "env", "hojae_env", "supply"]);
const AUTO_BY_ID = { loc_onepan: "grades", top3: "top3", front_top3: "top3", priority: "priority",
  market: "market", zones: "zones", sisemap: "sisemap", zone_pref: "zonepref", zone_anal: "zoneanal", jeohwan: "jeohwan" };
export const AUTO_NAMES = { "": "없음", grades: "등급표 (한판정리)", top3: "TOP3 표", priority: "투자 우선순위 표",
  market: "시장상황 Fact·느낀 것", zones: "생활권 목록", sisemap: "시세지도 (생활권마다)", zonepref: "생활권×선호도 표", zoneanal: "단지분석 4칸 (생활권마다)", jeohwan: "저환수원 표" };
export const SPECIAL = new Set(["market", "zones", "sisemap", "zoneanal"]);   // 슬라이드 모양을 통째로 그리는 것
export const ZONE_FIELDS = [["pref", "선호요소"], ["leader", "생활권 대장"], ["invest", "투자생각"]];
export const LIKES = [["likeH", "상"], ["likeM", "중"], ["likeL", "하"]];
export const ANAL = [["mood", "현장 분위기"], ["locsum", "입지 정리"], ["prefer", "선호도"], ["demand", "수요"]];
export const GRADES = ["S", "A", "B", "C"], GRADE_SCORE = { S: 4, A: 3, B: 2, C: 1 };
const S_IDS = new Set(["job", "traffic", "school", "env", "supply"]);   // S 까지 고를 수 있는 입지 장표
export const gradesOf = (sl) => (S_IDS.has(sl.id) || S_IDS.has(hintOf(sl)) ? GRADES : GRADES.slice(1));
export const GRADE_FILL = { S: "FFC000", A: "FFFF00", B: "DDEBF7", C: "D9D9D9" };
export const RATES = ["", "◎", "○", "△", "×"];
export const T3_COLS = [["name", "단지"], ["size", "평형"], ["price", "매매/전세"], ["low", "저평가"], ["liquid", "환금성"], ["profit", "수익성"], ["principal", "원금보존"], ["risk", "리스크"], ["note", "한줄 판단"]];
export const T3_RATE = new Set(["low", "liquid", "profit", "principal"]);
export const JH_COLS = [["name", "단지"], ["low", "저평가"], ["liquid", "환금성"], ["profit", "수익성"], ["principal", "원금보존"], ["note", "종합 판단"]];
export const ROWDEFS = { top3: { field: "top3", cols: T3_COLS, prio: true, max: 5, add: "+ 후보 추가" }, jeohwan: { field: "jh", cols: JH_COLS, prio: false, max: 12, add: "+ 단지 추가" } };

const T = (v) => String(v || "").trim();
// 이 장표의 칸 모양 (forms.js). 모양이 따로 정해진 장표(시장상황·생활권·TOP3 …)와 빈 자리는 없음
export function formOf(sl) {
  const { auto, grade } = flagsOf(sl); if (auto || sl.blank) return null;
  const f = sl.concl ? FORMS.decision : FORMS[hintOf(sl)];
  return grade ? (f && f.loc ? f : ANY_LOC) : f && !f.loc ? f : null;
}
export const zonesOf = (r) => (r.zones || []).filter((z) => T(z.name));
export const zoneKey = (z) => z.id || z.name;
export const flagsOf = (sl) => ({ grade: sl.grade ?? GRADE_IDS.has(sl.id), auto: sl.auto ?? AUTO_BY_ID[sl.id] ?? "" });
export const kwOf = (s) => (s.kw || []).map(T).filter(Boolean);
export const hasGrade = (s) => !!(s.grade || kwOf(s).length || T(s.reason));
export const gradeRows = (r) => allSlides(tocOf(r)).filter((sl) => flagsOf(sl).grade).map((sl) => ({ sl, s: repSec(r, sl.id) })).filter((x) => hasGrade(x.s));
export function top3All(r) {
  return allSlides(tocOf(r)).filter((sl) => flagsOf(sl).auto === "top3")
    .flatMap((sl) => (repSec(r, sl.id).top3 || []).filter((t) => T(t.name)).map((t, i) => ({ ...t, prio: i + 1, from: sl.ch.name })));
}
export function autoHas(r, sl) {
  const a = flagsOf(sl).auto, s = repSec(r, sl.id);
  if (a === "grades") return gradeRows(r).length > 0;
  if (a === "top3") return (s.top3 || []).some((t) => T(t.name));
  if (a === "priority") return top3All(r).length > 0;
  if (a === "jeohwan") return (s.jh || []).some((t) => T(t.name));
  if (a === "market") return !!(T(s.fact) || T(s.feel));
  if (["zones", "sisemap", "zonepref", "zoneanal"].includes(a)) return zonesOf(r).length > 0;
  return false;
}
// ───────── 그림 자리 ─────────
// 자리 이름: "sl:슬라이드id"(여러 장) · "cover"(표지 1장) · "zmap"(생활권 지도 1장) · "sise:생활권"(시세지도 1장씩) · "anal:생활권"(단지분석 4장씩). 저장할 때는 점·콜론 없는 이름(picField)으로
export const picField = (key) => key.replace(/[^\w가-힣-]/g, "_");
export const picsAt = (r, key) => { const l = r && r.pics && r.pics[picField(key)]; return Array.isArray(l) ? l : []; };
export function slotsOf(r, sl) {
  if (sl.id === COVER.id) return [{ key: "cover", label: "📕 표지 사진 자리", max: 1 }];
  const a = flagsOf(sl).auto, out = [];
  if (a === "zones" && zonesOf(r).length) out.push({ key: "zmap", label: "🧭 생활권 지도 자리", max: 1 });
  if (a === "sisemap") zonesOf(r).forEach((z) => out.push({ key: "sise:" + zoneKey(z), label: `🗺 ${z.name} 시세지도 자리`, max: 1 }));
  if (a === "zoneanal") zonesOf(r).forEach((z) => out.push({ key: "anal:" + zoneKey(z), label: `📷 ${z.name} 사진 자리`, max: 4 }));
  out.push({ key: "sl:" + sl.id, label: out.length ? "➕ 다른 그림 (뒤에 장표가 더 생겨요)" : "", max: 12, blank: !!sl.blank });
  return out;
}
export const picList = (r) => [COVER, ...allSlides(tocOf(r))].flatMap((sl) => slotsOf(r, sl).flatMap(({ key }) => picsAt(r, key).map((m) => ({ key, m, sl }))));

// 이 슬라이드에 내보낼 내용이 있는지
export const hasContent = (r, sl) => { const s = repSec(r, sl.id); return !!(s.items.length || picsAt(r, "sl:" + sl.id).length || T(s.text) || hasGrade(s) || formHas(s) || autoHas(r, sl)); };
// 생활권마다 만드는 장표는 생활권 이름만 있다고 쓴 것이 아님 → 그 장표에서 직접 적거나 붙인 것이 있는지
const ZF = { sisemap: ZONE_FIELDS.concat(LIKES), zonepref: LIKES, zoneanal: ANAL }, ZP = { sisemap: "sise:", zoneanal: "anal:" };
export const zoneWork = (r, a, z) => ZF[a].some(([f]) => T(z[f])) || !!(ZP[a] && picsAt(r, ZP[a] + zoneKey(z)).length);
export const isWritten = (r, sl) => { const a = flagsOf(sl).auto, s = repSec(r, sl.id); return hasContent(r, sl) && !(ZP[a] && !s.items.length && !T(s.text) && !formHas(s) && !picsAt(r, "sl:" + sl.id).length && !zonesOf(r).some((z) => zoneWork(r, a, z))); };
// 진도: done 완료 · write 쓰는 중 · items 자료만 담음 · none 안 씀 · blank 빈 자리(PPT에서 직접)
export const STATES = [["done", "완료"], ["write", "쓰는 중"], ["items", "자료만"], ["none", "안 씀"]];
const STATE_OF = { "✅": "done", "✍": "write", "🧺": "items", "☐": "none", "⬜": "blank" };
export const stateKey = (r, sl) => STATE_OF[slideState(r, sl)];
// 장별·전체 진도 → { all: {done, write, items, none}, n, chs: [{ ch, n, done }], next } — 완료 체크가 기준 (PPT에서 직접 쓴 장표도 셀 수 있게 ⬜ 빈 자리도 셈)
export function progressOf(r) {
  const all = { done: 0, write: 0, items: 0, none: 0 }; let n = 0, next = "";
  const chs = tocOf(r).map((ch) => {
    const sl = ch.slides.map((x) => ({ x, k: stateKey(r, x) === "blank" ? "none" : stateKey(r, x) }));
    sl.forEach(({ k }) => { all[k]++; n++; });
    if (!next) next = (sl.find((y) => y.k !== "done") || { x: {} }).x.id || "";
    return { ch, n: sl.length, done: sl.filter((y) => y.k === "done").length };
  });
  return { all, n, chs, next };
}
export function slideState(r, sl) {
  const s = repSec(r, sl.id), a = flagsOf(sl).auto;
  if (s.done) return "✅";
  if (T(s.text) || s.grade || formHas(s) || (s.top3 || []).length || (s.jh || []).length || T(s.fact) || T(s.feel) || (a && !["grades", "priority"].includes(a) && (ZF[a] ? zonesOf(r).some((z) => (a === "sisemap" ? picsAt(r, "sise:" + zoneKey(z)).length > 0 : zoneWork(r, a, z))) : autoHas(r, sl)))) return "✍";
  return s.items.length || slotsOf(r, sl).some((x) => picsAt(r, x.key).length) ? "🧺" : sl.blank ? "⬜" : "☐";
}

// ───────── 담은 자료 ─────────
// {kind:'card', id, title} · {kind:'snap', title, text, src, chart} · {kind:'table', title, headers, rows, src}
// Firestore 는 "표 안의 표(목록 속 목록)"를 저장하지 못해서, 표 줄은 글자로 바꿔 rowsJ 에 넣음
export function packItem(it) {
  const { rows, total, ...x } = clone(it);
  return rows ? { ...x, rowsJ: JSON.stringify(rows) } : x;
}
const rowMemo = new WeakMap();
export function itemRows(it) {
  if (it.rows) return it.rows;
  if (!rowMemo.has(it)) { let v = []; try { v = JSON.parse(it.rowsJ || "[]"); } catch (e) { /* 빈 표로 */ } rowMemo.set(it, v); }
  return rowMemo.get(it);
}
const liveCard = (it) => (it.kind === "card" && !it.fz ? S.cards.get(it.id) : null);
export function itemTitle(it) {
  if (it.kind !== "card") return it.title;
  const c = liveCard(it);
  return c ? cardTitle(c) : (it.fz && it.fz.n) || it.title || "(지워진 카드)";
}
export const itemType = (it) => (it.kind === "card" ? (it.fz ? it.fz.ty : (S.cards.get(it.id) || {}).type || "") : it.kind);
export function itemText(it) {
  if (it.kind === "card") {
    if (it.fz) return it.fz.t || it.fz.n || "";
    const c = S.cards.get(it.id);
    if (!c) return it.title || "(지워진 카드)";
    if (c.type === "hojae") return `${c.title} — ${c.stage || ""}${c.planNow ? `, 예정 ${c.planNow}` : ""}${c.body ? ". " + c.body : ""}`;
    if (c.type === "scrap") return T(c.gist) || c.title;      // 내가 적은 핵심 한 줄, 없으면 기사 제목
    const ans = (c.answers || []).find((a) => a.text);
    const body = c.yt ? ytBody(c).replace(/\[(?:\d{1,2}:)?\d{1,2}:\d{2}\][ \t]*/g, "") : c.body;      // 유튜브 노트의 시각·주소는 PPT에 넣지 않음
    return `${cardTitle(c)}${body && body !== c.title ? " — " + body : ans ? " — " + ans.text : ""}`;
  }
  if (it.kind === "table") return `${it.title}: ${itemRows(it).slice(0, 5).map((r) => r.join(" ")).join(" / ")}`;
  return it.text || it.title;
}
export function itemSrc(it) {
  if (it.kind !== "card") return it.src || "";
  if (it.fz) return it.fz.s || "";
  const c = S.cards.get(it.id);
  if (!c) return "";
  if (c.type === "scrap") return `${c.press || "기사"} ${new Date(c.pub || c.createdAt).toLocaleDateString("ko-KR")}`;
  if (c.type === "hojae") return (c.sources || []).map((s) => s.title || s.url).join(", ");
  if (c.type === "excel") return `${c.title}${c.baseDate ? ` (기준 ${c.baseDate})` : ""}`;
  if (c.yt) return `유튜브 ${c.teacher ? c.teacher + " " : ""}— ${(c.type === "lecture" ? c.title : c.lecture) || "영상"}`;
  if (c.type === "lecture") return cardTitle(c);
  if (c.type === "question") return c.lecture || (c.answers || []).map((a) => a.who).filter(Boolean).join(", ");
  return "";
}
// 착공 전 호재는 "참고" 로 담음
export const isWeak = (c) => !!(c && c.type === "hojae" && levelOf(c) < 4);

// 카드·자료가 들어갈 기본 칸 (힌트) — 실제 칸은 resolveSlide 가 임보 목차에서 찾음
export function defaultSec(c) {
  if (c.type === "hojae") return c.kind === "traffic" ? "hojae_tr" : "hojae_env";
  const k = (c.locs || []).find((x) => ["pop", "job", "traffic", "school", "env", "supply"].includes(x));
  if (k) return k;
  if ((c.locs || []).includes("hojae")) return "hojae_env";
  if (c.type === "thought") return "decision";
  if (c.type === "scrap") return "market";
  if (c.yt) return "";                              // 유튜브 노트는 튜터님 말씀이 아님 → 입지를 붙인 것만 그 장표에
  if (c.type === "question" || c.type === "lecture") return "tutor";
  return "";
}
// strict: 목차에 맞는 슬라이드가 없으면 "" (자동으로 담을 때 엉뚱한 칸에 넣지 않게)
export function resolveSlide(r, hint, strict = false) {
  const sl = allSlides(tocOf(r));
  if (hint) {
    const byId = sl.find((s) => s.id === hint);
    if (byId) return byId.id;
    const nm = HINT_NAMES[hint];
    if (nm) { const byName = sl.find((s) => s.name.replace(/\s/g, "").includes(nm)); if (byName) return byName.id; }
  }
  if (strict) return "";
  if (sl.find((s) => s.id === S.rpSec)) return S.rpSec;
  return (sl.find((s) => !s.blank) || sl[0] || {}).id || "";
}

// ───────── 저장 (칸 하나씩만 보냄) ─────────
// 화면에서 고치면: ① S.reports 의 값을 바로 바꾸고 ② 바뀐 칸만 모아 두었다가 ③ 0.6초 뒤(또는 칸을 떠날 때) 보냄.
// 슬라이드 전체가 아니라 "sections.pop.text" 처럼 칸 하나씩 보내서, 여러 칸을 이어 고쳐도 서로 덮어쓰지 않아요.
const Q = new Map();                    // 임보id → { patch, timer }
let onState = () => {};
export const onSaveState = (fn) => { onState = fn; };
export const repRef = (id) => F.doc(db, "imbo_reports", id);
function applyLocal(o, path, v) {
  const ks = path.split(".");
  let cur = o;
  ks.slice(0, -1).forEach((k) => { cur[k] = cur[k] && typeof cur[k] === "object" && !Array.isArray(cur[k]) ? { ...cur[k] } : {}; cur = cur[k]; });
  cur[ks[ks.length - 1]] = v;
}
export function setRep(rid, patch, wait = 600) {
  const r = S.reports.get(rid); if (!r) return Promise.resolve("none");
  const q = Q.get(rid) || { patch: {}, timer: 0 };
  Object.entries(patch).forEach(([path, v]) => { const c = v === undefined ? null : clone(v); applyLocal(r, path, c); q.patch[path] = c; });
  Q.set(rid, q); clearTimeout(q.timer);
  onState("saving");
  if (!wait) return flush(rid);
  q.timer = setTimeout(() => flush(rid).catch(() => {}), wait);
  return Promise.resolve("queued");
}
export const setSec = (rid, k, patch, wait = 600) => setRep(rid, Object.fromEntries(Object.entries(patch).map(([f, v]) => [`sections.${k}.${f}`, v])), wait);
export function flush(rid) {
  const q = Q.get(rid); if (!q) return Promise.resolve("server");
  clearTimeout(q.timer); Q.delete(rid);
  return commit(() => F.updateDoc(repRef(rid), { ...q.patch, updatedAt: Date.now() }))
    .then((r) => { if (!Q.has(rid)) onState(r === "local" ? "local" : "saved"); return r; },
      (e) => {
        if (e && e.code !== "invalid-argument" && e.code !== "not-found") { const cur = Q.get(rid) || { patch: {}, timer: 0 }; cur.patch = { ...q.patch, ...cur.patch }; Q.set(rid, cur); }   // 다음 저장 때 다시 보냄
        onState("fail", e); throw e;
      });
}
export const flushAll = () => Promise.all([...Q.keys()].map((id) => flush(id).catch(() => {})));
// 서버에서 온 값 + 아직 안 보낸 내 글
export function mergeRemote(id, data) {
  const r = { id, ...data }, q = Q.get(id);
  if (q) Object.entries(q.patch).forEach(([p, v]) => applyLocal(r, p, v));
  S.reports.set(id, r);
}

// 담기: 같은 자동 자료(auto)는 새 값으로 바꾸고, 같은 카드는 한 번만
// 돌려주는 값: "added" | "updated" | "dup"(이미 있음) | "full"(임보 하나에 담을 수 있는 크기를 넘음)
const bytes = (x) => new Blob([JSON.stringify(x)]).size;
export function addItem(rid, k, item, wait = 0) {
  const r = S.reports.get(rid), s = repSec(r, k), it = { ...packItem(item), at: Date.now() };
  if (it.kind === "card" && s.items.some((x) => x.kind === "card" && x.id === it.id)) return "dup";
  if (bytes(r) + bytes(it) > 900000) return "full";
  const i = it.auto ? s.items.findIndex((x) => x.auto === it.auto) : -1;
  const items = i >= 0 ? s.items.map((x, j) => (j === i ? it : x)) : [...s.items, it];
  setSec(rid, k, { items }, wait).catch(() => {});
  return i >= 0 ? "updated" : "added";
}

// ───────── 만들기 · 복사 · 마감 ─────────
export async function createReport(data, from = null, opts = {}) {
  const ref = F.doc(F.collection(db, "imbo_reports"));
  const now = Date.now();
  const doc = { title: data.title, region: data.region || "", ym: data.ym, due: data.due || "", toc: clone(from ? tocOf(from) : S.reportTpl || DEFAULT_TPL), sections: {}, thoughtId: "", createdAt: now, updatedAt: now };
  if (from) {
    doc.copiedFrom = from.id;
    if (opts.zones && from.zones) doc.zones = clone(from.zones);
    Object.entries(from.sections || {}).forEach(([k, s]) => {
      const o = {};
      if (opts.grades) ["grade", "kw", "reason"].forEach((f) => { if (s[f] !== undefined) o[f] = clone(s[f]); });
      if (opts.text) ["text", "fact", "feel", "top3", "jh", "bx", "tb", "tbSrc"].forEach((f) => { if (s[f] !== undefined) o[f] = clone(s[f]); });
      if (opts.items && (s.items || []).length) o.items = clone(s.items).map(({ fz, ...it }) => it);
      if (Object.keys(o).length) doc.sections[k] = o;
    });
  }
  S.reports.set(ref.id, { id: ref.id, ...doc });
  setActive(ref.id);
  const how = await commit(() => F.setDoc(ref, doc));
  return { id: ref.id, how };
}
// 마감: 담은 카드의 지금 내용을 함께 적어 두어, 나중에 카드를 고쳐도 이 임보는 그대로 남게 함
export function closeReport(rid) {
  const r = S.reports.get(rid), patch = { closed: true, closedAt: Date.now() };
  Object.entries(r.sections || {}).forEach(([k, s]) => {
    if (!(s.items || []).some((it) => it.kind === "card" && !it.fz)) return;
    patch[`sections.${k}.items`] = s.items.map((it) => (it.kind === "card" && !it.fz ? { ...it, fz: { n: itemTitle(it), t: itemText(it), s: itemSrc(it), ty: itemType(it) } } : it));
  });
  return setRep(rid, patch, 0);
}
export function reopenReport(rid) {
  const r = S.reports.get(rid), patch = { closed: false, closedAt: null };
  Object.entries(r.sections || {}).forEach(([k, s]) => { if ((s.items || []).some((it) => it.fz)) patch[`sections.${k}.items`] = s.items.map(({ fz, ...it }) => it); });
  return setRep(rid, patch, 0);
}

// 예전(6단계) 9칸 임보 → 새 목차로 옮기기
export async function migrateReport(r) {
  if (Array.isArray(r.toc) && r.toc.length) return;
  const toc = clone(DEFAULT_TPL), old = r.sections || {}, ns = {};
  const put = (id, s) => { const p = ns[id] || { items: [], text: "", done: false }; ns[id] = { ...s, items: [...p.items, ...(s.items || [])], text: [p.text, s.text || ""].filter((t) => t.trim()).join("\n"), done: p.done || !!s.done }; };
  ["pop", "job", "traffic", "school", "env", "supply"].forEach((k) => { if (old[k]) put(k, old[k]); });
  if (old.hojae) {
    const tr = [], en = [];
    (old.hojae.items || []).forEach((it) => { const c = it.kind === "card" ? S.cards.get(it.id) : null; (c && c.kind !== "traffic" ? en : tr).push(it); });
    put("hojae_tr", { items: tr, text: old.hojae.text, done: old.hojae.done });
    if (en.length) put("hojae_env", { items: en });
  }
  if (old.conclusion) put("decision", old.conclusion);
  if (old.etc && ((old.etc.items || []).length || (old.etc.text || "").trim())) {
    toc[toc.length - 1].slides.push({ id: "etc", name: "기타" }); put("etc", old.etc);
  }
  const known = new Set(["pop", "job", "traffic", "school", "env", "supply", "hojae", "conclusion", "etc"]);
  Object.entries(old).forEach(([k, s]) => { if (!known.has(k)) put(k, s); });   // 새 목차의 칸이 이미 있으면 그대로 둠
  r.toc = toc; r.sections = ns;
  try { await commit(() => F.updateDoc(repRef(r.id), clone({ toc, sections: ns, updatedAt: Date.now() }))); } catch (e) { console.warn("임보 옮기기 실패", e); }
}

// ───────── 글 꾸미기 ==형광== !!빨강!! ─────────
export const MARK_RE = /(==[^=\n]+?==|!![^!\n]+?!!)/g;
export const stripMarks = (t) => String(t || "").replace(/==([^=\n]+?)==/g, "$1").replace(/!!([^!\n]+?)!!/g, "$1");

// ───────── 내보내기 전 점검 ─────────
// pages: { 슬라이드id: 장 수 } (ppt.js 의 미리 계산 결과)
export function checkReport(r, pages, stale, form = "") {
  const slides = allSlides(tocOf(r)), out = [];
  const add = (level, title, list, why) => { if (list.length) out.push({ level, title, list, why }); };
  const nm = (sl) => ({ id: sl.id, name: soloName(sl.ch, sl) ? sl.ch.name : sl.name });
  add("warn", "내용이 없는 슬라이드", slides.filter((sl) => !sl.blank && !hasContent(r, sl)).map(nm), form ? "빈 양식으로 나가요" : "PPT에 나가지 않아요");
  add("info", "작성 완료를 안 누른 슬라이드", slides.filter((sl) => !sl.blank && hasContent(r, sl) && !repSec(r, sl.id).done).map(nm), "");
  add("warn", "등급을 안 매긴 입지", slides.filter((sl) => flagsOf(sl).grade && !repSec(r, sl.id).grade && hasContent(r, sl)).map(nm), "한판정리 표에서 등급이 비어요");
  add("warn", "출처가 없는 자료", slides.flatMap((sl) => repSec(r, sl.id).items.filter((it) => !itemSrc(it) && !["memo", "thought"].includes(itemType(it))).map((it) => ({ id: sl.id, name: `${sl.name} · ${itemTitle(it)}` }))), "출처 줄이 비어서 나가요");
  add("warn", "1년 넘은 자료", slides.flatMap((sl) => repSec(r, sl.id).items.filter(stale).map((it) => ({ id: sl.id, name: `${sl.name} · ${itemTitle(it)}` }))), "최신 자료가 있는지 확인해 보세요");
  add("info", "그림이 비어 있는 자리", slides.flatMap((sl) => slotsOf(r, sl).filter((x) => (x.max === 1 || x.blank) && !picsAt(r, x.key).length).map((x) => ({ id: sl.id, name: x.max === 1 ? x.label.replace(/ 자리$/, "") : nm(sl).name }))), "점선 틀로 나가요");
  add("info", "여러 장으로 나뉘는 슬라이드", slides.filter((sl) => pages.more[sl.id]).map((sl) => ({ id: sl.id, name: `${nm(sl).name} (${pages.more[sl.id]}장)` })), "넘치지 않게 (계속) 장으로 나눠요");
  return out;
}
export const regionOfRep = (r) => regionLabel(r.region) || "지역 없음";
export const kindName = (k) => (HKINDS[k] || ["", ""])[1];
export const critKey = (k) => (LOC[LOC_OF_SLIDE[k] || k] ? LOC_OF_SLIDE[k] || k : "");
export const newRepId = newId;
// 📅 마감일까지 남은 날과 하루 분량 → { d, left, per, txt } (정하지 않았거나 마감한 임보는 null)
export function dueInfo(r) {
  if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(r.due || "") || r.closed) return null;
  const pg = progressOf(r), left = pg.n - pg.all.done, d = Math.round((Date.parse(r.due) - Date.parse(todayKST())) / 86400000), per = left ? Math.ceil(left / Math.max(1, d)) : 0;
  return { d, left, per, txt: `${d > 0 ? `D-${d}` : d === 0 ? "오늘 마감" : `마감 ${-d}일 지남`}${!left ? " · 모두 완료 👍" : d > 0 ? ` · 하루 ${per}장씩` : ` · ${left}장 남음`}` };
}
export const thisYm = () => todayKST().slice(0, 7);
