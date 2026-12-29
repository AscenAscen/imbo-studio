// ⬇ 임보 → PPT — 에버그로우 양식 (16:9 · 남색 제목띠 · 이사만루체)
// 글이 길면 먼저 글씨를 조금 줄이고, 그래도 넘치면 "(계속)" 장으로 나눔 (슬라이드 밖으로 잘리지 않게 줄 수를 미리 잼)
import { todayKST } from "./backup.js";
import { regionLabel } from "./regions.js";
import { colsOf, tbRows, bxHas } from "./forms.js";
import { tocOf, allSlides, chapNums, formOf, zoneWork, picsAt, repSec, flagsOf, zonesOf, zoneKey, gradeRows, top3All, autoHas, hasGrade, hasContent, kwOf, soloName, SPECIAL, ZONE_FIELDS, LIKES, ANAL, GRADE_FILL,
  T3_COLS, T3_RATE, JH_COLS, itemText, itemSrc, itemRows, MARK_RE, stripMarks } from "./report.js";

const NAVY = "002060", INK = "111111", MUTE = "7F7F7F", PINK = "FFCCCC";
const FONT = "이사만루체 Light", FONTB = "이사만루체 Medium", FCOVER = "더잠실 4 Medium";
const W = 13.33, TOP = 0.85, BOTTOM = 6.95;       // 글이 들어갈 수 있는 위·아래 끝 (인치)

// ───────── 도구 불러오기 ─────────
let pptReady = null;
export function loadPPT() {
  if (window.PptxGenJS) return Promise.resolve();
  if (!pptReady) pptReady = new Promise((ok, bad) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js";
    s.onload = ok; s.onerror = () => { pptReady = null; bad(new Error("PPT 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요")); };
    document.head.appendChild(s);
  });
  return pptReady;
}

// ───────── 글 크기 재기 ─────────
const LINE = 1.35;                                 // 줄 간격 (글씨 크기의 배수) — PPT에도 같은 값으로 넣어서 글꼴이 달라도 높이가 같음
let cx = null; const emMemo = new Map();
function em(ch) {                                  // 글자 하나의 너비 (글씨 크기 = 1)
  let w = emMemo.get(ch);
  if (w === undefined) {
    if (!cx) { cx = document.createElement("canvas").getContext("2d"); cx.font = `100px "${FONT}","Pretendard","Malgun Gothic",sans-serif`; }
    w = cx.measureText(ch).width / 100;
    if (/[ㄱ-ㅎ가-힣一-龥]/.test(ch)) w = Math.max(w, 0.93);   // 다른 글꼴로 열려도 넘치지 않게 넉넉히
    emMemo.set(ch, w);
  }
  return w;
}
const strW = (t, pt) => { let w = 0; for (const ch of t) w += em(ch); return (w * pt) / 72 * 1.02; };
// 너비 w(인치) 안에서 몇 줄이 되는지 (어절 단위로 넘김)
export function countLines(text, pt, w) {
  let lines = 0;
  String(text).split("\n").forEach((ln) => {
    let x = 0; lines++;
    const sp = strW(" ", pt);
    ln.split(" ").forEach((word, i) => {
      const ww = strW(word, pt);
      if (x && x + sp + ww > w) { lines++; x = 0; } else if (i) x += sp;
      if (ww > w) { let y = x; for (const ch of word) { const c = strW(ch, pt); if (y + c > w) { lines++; y = 0; } y += c; } x = y; } else x += ww;
    });
  });
  return Math.max(1, lines);
}
const BUL = /^\s*[·•\-▪]\s*/, INDENT = 0.375;      // 글머리표 들여쓰기 (인치)
const paras = (txt) => String(txt || "").replace(/\s+$/, "").replace(/^\n+/, "").split("\n").map((t) => ({ t: t.replace(BUL, ""), bul: BUL.test(t) }));
const lineH = (pt) => (pt * LINE) / 72;
const paraH = (p, pt, w, after) => countLines(stripMarks(p.t) || " ", pt, w - (p.bul ? INDENT : 0)) * lineH(pt) + after / 72;
const allH = (ps, pt, w, after) => ps.reduce((a, p) => a + paraH(p, pt, w, after), 0);
// 높이 h 안에 들어가는 만큼 떼어 냄 → [들어간 것, 남은 것]
function take(ps, pt, w, h, after) {
  let used = 0;
  for (let i = 0; i < ps.length; i++) {
    const ph = paraH(ps[i], pt, w, after);
    if (used + ph - after / 72 <= h + 0.01) { used += ph; continue; }
    const room = Math.floor((h - used) / lineH(pt));
    if (i > 0 && (room < 3 || countLines(ps[i].t, pt, w) < 6)) return [ps.slice(0, i), ps.slice(i)];
    if (room < 1) return [ps.slice(0, Math.max(1, i)), ps.slice(Math.max(1, i))];
    // 한 문단이 아주 길면 글자를 나눔
    const p = ps[i], src = stripMarks(p.t); let n = src.length;
    while (n > 10 && countLines(src.slice(0, n), pt, w - (p.bul ? INDENT : 0)) > room) n = Math.floor(n * 0.92);
    const cut = src.lastIndexOf(" ", n) > n * 0.6 ? src.lastIndexOf(" ", n) : n;
    return [[...ps.slice(0, i), { ...p, t: src.slice(0, cut) }], [{ t: src.slice(cut).trim(), bul: false }, ...ps.slice(i + 1)].filter((x) => x.t || x.bul)];
  }
  return [ps, []];
}
const bestPt = (sizes, ok) => sizes.find(ok) || sizes[sizes.length - 1];

// 글 → PPT 글조각 (==형광== !!빨강!! · 글머리표)
function markRuns(line, base) {
  const out = line.split(MARK_RE).filter((p) => p !== "").map((p) => {
    if (/^==.+==$/.test(p)) return { text: p.slice(2, -2), options: { ...base, highlight: "FFFF00", ...(base.color === "FFFFFF" ? { color: "111111" } : {}) } };
    if (/^!!.+!!$/.test(p)) return { text: p.slice(2, -2), options: { ...base, color: base.color === "FFFFFF" ? "FF6B6B" : "FF0000", bold: true } };
    return { text: p, options: { ...base } };
  });
  return out.length ? out : [{ text: " ", options: { ...base } }];
}
function runsOf(ps, pt, after, o = {}) {
  const out = [];
  ps.forEach((p) => {
    const rs = markRuns(p.t || " ", { fontSize: pt, color: o.color || INK, fontFace: o.font || FONT, lineSpacing: Math.round(pt * LINE * 10) / 10, paraSpaceAfter: after, ...(o.before ? { paraSpaceBefore: o.before } : {}) });
    if (p.bul) rs[0].options = { ...rs[0].options, bullet: { code: "25AA" } };
    rs[rs.length - 1].options = { ...rs[rs.length - 1].options, breakLine: true };
    out.push(...rs);
  });
  return out;
}

// ───────── 표 ─────────
const CPAD = 0.2;                                   // 칸 안쪽 좌우 여백 합
const cell = (t, o = {}) => ({ text: String(t ?? ""), options: { align: "center", valign: "middle", ...o } });
const rowHOf = (row, colW, pt, min) => Math.max(min, Math.max(...row.map((c, j) => countLines(stripMarks(typeof c === "string" ? c : c.text), (c.options && c.options.fontSize) || pt, colW[j] - CPAD) * ((c.options && c.options.fontSize) || pt) * 1.38 / 72)) + 0.12);
// 내용 길이에 맞춰 열 너비 나누기
function fitCols(headers, rows, total, pt) {
  const need = headers.map((h, j) => {
    const vals = rows.slice(0, 60).map((r) => strW(String(r[j] ?? ""), pt)).sort((a, b) => b - a);
    const typical = vals.length ? vals[Math.floor(vals.length * 0.1)] : 0;
    return Math.min(4.2, Math.max(strW(String(h), pt), typical, 0.35) + CPAD + 0.08);
  });
  const sum = need.reduce((a, b) => a + b, 0);
  return need.map((n) => (n / sum) * total);
}

// ───────── 만들기 ─────────
// PPT에 나갈 것이 있는 슬라이드인지 (⬜ 빈 자리는 점선 틀로 나감)
export const willExport = (r, sl) => !!(sl.blank || hasContent(r, sl));
// pics: { 자리: [{data, w, h, cap}] } · 돌려주는 값: { region, slides, more: {슬라이드id: 장 수} }
// only: 고른 슬라이드 id 모음(Set). 있으면 그 슬라이드만 — 표지·목차 없이, 장 번호는 임보 화면의 번호 그대로
// form: "" 안 쓴 장표는 뺌 · "fill" 안 쓴 장표는 빈 양식으로 · "only" 모두 빈 양식으로 (쓴 내용 없이)
export function buildPPT(r, P, pics = {}, only = null, form = "") {
  P.layout = "LAYOUT_WIDE"; P.author = "에버그로우"; P.title = r.title || "임장보고서";
  let made = 0; const more = {};
  const newSlide = () => { made++; return P.addSlide(); };
  const region = regionLabel(r.region) || "";
  const [yy, mm] = (r.ym || todayKST().slice(0, 7)).split("-");
  // 내보낼 슬라이드 고르기: 자료·글이 있거나 ⬜ 빈 자리
  const plan = tocOf(r).map((ch) => ({ ch, slides: ch.slides.filter((sl) => (!only || only.has(sl.id)) && (form || willExport(r, sl))) })).filter((x) => x.slides.length);
  // 붙인 그림: 상자 안에 비율 유지해서 가운데 놓기
  const CAP = 0.34;                                 // 그림 설명 한 줄 높이
  const putOne = (sl, pc, x, y, w, h) => {
    const cap = String(pc.cap || "").trim(), hh = h - (cap ? CAP : 0), k = Math.min(w / pc.w, hh / pc.h), iw = pc.w * k, ih = pc.h * k, ix = x + (w - iw) / 2, iy = y + (hh - ih) / 2;
    sl.addImage({ data: pc.data, x: ix, y: iy, w: iw, h: ih, ...(cap ? { altText: cap } : {}) });
    if (cap) sl.addText(cap, { x, y: iy + ih + 0.02, w, h: CAP - 0.04, align: "center", valign: "middle", margin: 0, fontFace: FONT, color: "404040", fontSize: bestPt([13, 12, 11, 10, 9], (t) => strW(cap, t) <= w), fit: "shrink" });
  };
  const putPic = (sl, key, x, y, w, h) => { const l = pics[key]; if (!l || !l.length) return false; putOne(sl, l[0], x, y, w, h); return true; };
  // 여러 장(1~4장)을 가장 크게 보이는 줄·칸으로 나눠 놓기 (1장 크게 · 2장 나란히 · 3~4장 바둑판)
  const putGrid = (sl, l, x, y, w, h) => {
    const G = 0.2, size = (c, rw) => { const cw = (w - G * (c - 1)) / c, ch = (h - G * (rw - 1)) / rw; return l.reduce((a, p) => { const hh = ch - (p.cap ? CAP : 0), k = Math.min(cw / p.w, hh / p.h); return a + p.w * p.h * k * k; }, 0); };
    const c = Array.from({ length: l.length }, (_, i) => i + 1).sort((p, q) => size(q, Math.ceil(l.length / q)) - size(p, Math.ceil(l.length / p)))[0], rw = Math.ceil(l.length / c), cw = (w - G * (c - 1)) / c, ch = (h - G * (rw - 1)) / rw;
    l.forEach((p, i) => { const ro = Math.floor(i / c), inRow = Math.min(c, l.length - ro * c), x0 = x + (w - inRow * cw - (inRow - 1) * G) / 2; putOne(sl, p, x0 + (i % c) * (cw + G), y + ro * (ch + G), cw, ch); });
  };
  // 4장이 넘으면 장표를 나눔 (5장 → 3+2 처럼 고르게)
  const packs = (l) => { const n = Math.ceil(l.length / 4), out = []; let i = 0; for (let p = 0; p < n; p++) { const k = Math.ceil((l.length - i) / (n - p)); out.push(l.slice(i, i + k)); i += k; } return out; };
  let n = 0; const num = only ? chapNums(tocOf(r)) : {}; if (!only) plan.forEach(({ ch }) => { num[ch.id] = ch.num ? ++n : null; });
  const chName = (ch) => (num[ch.id] ? `${num[ch.id]}. ` : "") + ch.name;
  const barTitle = (ch, sl) => (soloName(ch, sl) ? chName(ch) : `${chName(ch)}  │  ${sl.name}`);
  const page = (title) => {
    const sl = newSlide();
    sl.background = { color: "FFFFFF" };
    sl.addShape(P.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.55, fill: { color: NAVY }, line: { color: NAVY } });
    const pt = bestPt([20, 18, 16, 14], (x) => strW(title, x) <= W - 0.7);
    sl.addText(title, { x: 0.3, y: 0, w: W - 0.6, h: 0.55, fontSize: pt, color: "FFFFFF", fontFace: FONTB, valign: "middle", margin: 0 });
    return sl;
  };
  const cont = (id, title) => { more[id] = (more[id] || 1) + 1; return page(title + " (계속)"); };
  const foot = (sl, srcs) => {
    const u = [...new Set(srcs.filter(Boolean))]; if (!u.length) return;
    let t = "출처: " + u.join(" · ");
    if (countLines(t, 9, W - 0.6) > 2) { while (t.length > 20 && countLines(t + "…", 9, W - 0.6) > 2) t = t.slice(0, Math.floor(t.length * 0.95)); t += "…"; }
    const two = countLines(t, 9, W - 0.6) > 1;
    sl.addText(t, { x: 0.3, y: two ? 7.0 : 7.08, w: W - 0.6, h: two ? 0.42 : 0.32, fontSize: 9, color: MUTE, fontFace: FONT, margin: 0, valign: "top" });
  };
  const put = (sl, ps, pt, after, x, y, w, h, o = {}) => sl.addText(runsOf(ps, pt, after, o), { x, y, w, h, valign: "top", margin: 0 });
  const dashed = (sl, x, y, w, h, msg) => {
    sl.addShape(P.ShapeType.rect, { x, y, w, h, fill: { color: "FFFFFF" }, line: { color: "A6A6A6", width: 1.25, dashType: "dash" } });
    sl.addText(msg, { x, y, w, h, align: "center", valign: "middle", fontSize: 16, color: "A6A6A6", fontFace: FONT });
  };
  const GRID = { border: { type: "solid", pt: 0.75, color: "7F7F7F" }, autoPage: false, fontFace: FONT, color: INK, valign: "middle" };

  if (!only) coverAndToc();
  function coverAndToc() {
  // 표지 — 로고 없이, 분홍 띠
  const cv = newSlide();
  cv.background = { color: "FFFFFF" };
  const cp = (pics.cover || [])[0], by = cp ? 4.35 : 2.31, bh = cp ? 2.3 : 2.63;      // 사진이 있으면 위쪽에 넓게, 띠는 아래로
  if (cp) {
    const k = Math.max(W / cp.w, by / cp.h), iw = cp.w * k, ih = cp.h * k;
    if ((W * by) / (iw * ih) >= 0.5) cv.addImage({ data: cp.data, x: 0, y: 0, w: iw, h: ih, sizing: { type: "crop", x: (iw - W) / 2, y: (ih - by) / 2, w: W, h: by } });
    else { cv.addShape(P.ShapeType.rect, { x: 0, y: 0, w: W, h: by, fill: { color: "F2F2F2" }, line: { color: "F2F2F2" } }); putOne(cv, { ...cp, cap: "" }, 0.5, 0.2, W - 1, by - 0.4); }   // 세로 사진은 잘리지 않게 통째로
  }
  cv.addShape(P.ShapeType.rect, { x: 0, y: by, w: W, h: bh, fill: { color: PINK }, line: { color: PINK } });
  cv.addText([{ text: `${yy.slice(2)}년 ${+mm}월 임장보고서`, options: { fontSize: cp ? 50 : 60, breakLine: true } }, { text: "에버그로우", options: { fontSize: cp ? 30 : 36 } }],
    { x: 0, y: by, w: W, h: bh, align: "center", valign: "middle", color: INK, fontFace: FCOVER, paraSpaceAfter: 6 });
  if (region) cv.addText(region, { x: 0, y: cp ? 6.78 : 5.2, w: W, h: 0.5, align: "center", fontSize: 20, color: "595959", fontFace: FONT });

  // 목차 — 장(굵게) + 슬라이드(회색), 두 칸
  const tc = page("목차");
  const half = Math.ceil(plan.reduce((a, x) => a + 1 + x.slides.length * 0.6, 0) / 2);
  let acc = 0; const cols = [[], []];
  plan.forEach((x) => { cols[acc < half ? 0 : 1].push(x); acc += 1 + x.slides.length * 0.6; });
  cols.forEach((col, ci) => {
    if (!col.length) return;
    const runs = [];
    col.forEach(({ ch, slides }) => {
      runs.push({ text: chName(ch), options: { fontSize: 20, fontFace: FONTB, color: NAVY, breakLine: true, paraSpaceBefore: 8 } });
      if (!(slides.length === 1 && soloName({ ...ch, slides }, slides[0]))) runs.push({ text: slides.map((s) => s.name).join(" · "), options: { fontSize: 13, fontFace: FONT, color: MUTE, breakLine: true, indentLevel: 1 } });
    });
    tc.addText(runs, { x: 0.8 + ci * 6.1, y: 0.95, w: 5.8, h: 6.0, valign: "top", margin: 0 });
  });
  }

  // 등급 머리: [등급 A] #키워드 #키워드 #키워드 / 근거
  function gradeHead(sl, s) {
    if (s.grade) {
      sl.addShape(P.ShapeType.roundRect, { x: 0.5, y: 0.75, w: 1.25, h: 0.55, rectRadius: 0.08, fill: { color: GRADE_FILL[s.grade] }, line: { color: "000000", width: 1 } });
      sl.addText(`등급 ${s.grade}`, { x: 0.5, y: 0.75, w: 1.25, h: 0.55, align: "center", valign: "middle", fontSize: 18, fontFace: FONTB, color: "000000", margin: 0 });
    }
    const x = s.grade ? 1.95 : 0.5, kws = kwOf(s), why = String(s.reason || "").trim();
    if (kws.length) sl.addText(kws.map((v) => `#${v}`).join("   "), { x, y: 0.72, w: W - x - 0.5, h: 0.36, fontSize: 16, fontFace: FONTB, color: NAVY, margin: 0, valign: "middle" });
    if (why) sl.addText(markRuns(why, { fontSize: 12, fontFace: FONT, color: "404040" }), { x, y: kws.length ? 1.08 : 0.75, w: W - x - 0.5, h: 0.32, margin: 0, valign: "middle" });
    return 1.55;
  }
  // 장표의 표 (forms.js 모양) → { head, rows, colW }
  const GAP = 0.2, zc = () => zonesOf(r).map((z) => ({ key: zoneKey(z), name: z.name }));
  const formCols = (fm, s, w) => { const cs = [...(fm.t.rank ? [["_n", "순위", 0.7]] : []), ...colsOf(fm, zc(), s.tb || [])], sum = cs.reduce((a, c) => a + c[2], 0); return { cs, colW: cs.map((c) => (c[2] / sum) * w) }; };
  function formTable(fm, s, w) {
    const { cs, colW } = formCols(fm, s, w), BLK = { bold: true, color: "FFFFFF", fill: { color: "000000" }, fontFace: FONTB };
    return { colW, w, head: cs.map((c) => cell(c[1], BLK)), rows: tbRows(s).map((q, i) => cs.map(([k]) => (k === "_n" ? cell(i + 1, { bold: true, fill: { color: "FFFF00" } }) : cell(q[k] ?? "", k === "note" || k === "loc" ? { align: "left" } : k === "name" ? { fontFace: FONTB } : {})))) };
  }
  // 글 상자 하나 (남색 제목 줄 + 테두리 칸)
  const HDH = 0.42;
  const headBox = (sl, x, y, w, h, head, hint = "") => {
    sl.addShape(P.ShapeType.rect, { x, y, w, h, fill: { color: "FFFFFF" }, line: { color: "7F7F7F", width: 1 } });
    sl.addShape(P.ShapeType.rect, { x, y, w, h: HDH, fill: { color: NAVY }, line: { color: NAVY } });
    sl.addText([{ text: head, options: { fontSize: 14, fontFace: FONTB, color: "FFFFFF" } }, ...(hint ? [{ text: "   " + hint, options: { fontSize: 10, fontFace: FONT, color: "BFC8DA" } }] : [])], { x: x + 0.15, y, w: w - 0.3, h: HDH, valign: "middle", margin: 0 });
  };
  // 글 상자 여러 개를 grid 모양으로. 넘치면 다음 장으로. side: 왼쪽에 놓을 그림 묶음 → 놓았으면 true
  function boxPages(id, title, grid, list, side, srcs) {
    let X = 0.5, FW = W - 1, left = list.map((b) => b.ps), put1 = false, area = BOTTOM - TOP - GAP * (grid.length - 1);
    const cw = (row) => (FW - GAP * (row.length - 1)) / row.length, need = (ps, pt, w) => HDH + 0.2 + (ps.length ? allH(ps, pt, w - 0.3, 4) : 0.4), rowsH = (pt) => grid.map((row) => Math.max(...row.map((j) => need(left[j], pt, cw(row))))), sum = (l) => l.reduce((a, b) => a + b, 0), fits = (pt) => sum(rowsH(pt)) <= area;
    if (side) { X = 5.9; FW = W - 6.4; put1 = [14, 13, 12, 11].some(fits); if (!put1) { X = 0.5; FW = W - 1; } }
    const pt = bestPt([14, 13, 12, 11, 10.5], fits); let first = true;
    do {
      if (!first) { grid = grid.map((row) => row.filter((j) => left[j].length)).filter((row) => row.length); area = BOTTOM - TOP - GAP * (grid.length - 1); X = 0.5; FW = W - 1; }      // 다음 장에는 글이 남은 상자만
      const sl = first ? page(title) : cont(id, title); if (first && put1) putGrid(sl, side, 0.5, TOP, 5.2, BOTTOM - TOP); first = false;
      const n = rowsH(pt), t = sum(n), even = area / grid.length; let hs;
      if (t <= area) hs = n.map((h) => h + ((area - t) * h) / t); else { const small = n.filter((h) => h <= even), big = n.length - small.length; hs = n.map((h) => (h <= even ? h : (area - sum(small)) / big)); }
      let y = TOP;
      grid.forEach((row, ri) => { const w = cw(row); row.forEach((j, ci) => {
        const x = X + ci * (w + GAP), h = hs[ri]; headBox(sl, x, y, w, h, list[j].head);
        if (!left[j].length) return; const [a1, rest] = take(left[j], pt, w - 0.3, h - HDH - 0.15, 4); put(sl, a1, pt, 4, x + 0.15, y + HDH + 0.08, w - 0.3, h - HDH - 0.12); left[j] = rest;
      }); y += hs[ri] + GAP; });
      foot(sl, srcs);
    } while (left.some((ps) => ps.length));
    return put1;
  }
  // 입지 장표: 왼쪽 그림 · 오른쪽 표와 정리 글이 한 장에 들어가면 그 모양으로 (빈 양식과 같은 모양) → 그렸으면 true
  function locPage(title, fm, s, txt, l, gHas, srcs) {
    const y0 = gHas ? 1.55 : TOP, lw = 6.3, x = 0.5 + lw + GAP, w = W - 1 - lw - GAP, t = formTable(fm, s, w), hOf = (p) => [t.head, ...t.rows].reduce((a, row) => a + rowHOf(row, t.colW, p, 0.36), 0), tp = [12, 11, 10].find((p) => hOf(p) <= (BOTTOM - y0) * (txt ? 0.62 : 1)); if (!tp) return false;
    const y1 = y0 + hOf(tp) + GAP, ps = txt ? paras(txt) : [], pt = [14, 13, 12, 11].find((p) => !ps.length || allH(ps, p, w - 0.3, 4) + HDH + 0.2 <= BOTTOM - y1); if (!pt) return false;
    const sl = page(title); if (gHas) gradeHead(sl, s); putGrid(sl, l, 0.5, y0, lw, BOTTOM - y0); drawTable(sl, { ...t, x }, y0, tp, 0.36);
    if (ps.length) { headBox(sl, x, y1, w, BOTTOM - y1, fm.main[0]); put(sl, ps, pt, 4, x + 0.15, y1 + HDH + 0.08, w - 0.3, BOTTOM - y1 - HDH - 0.12); }
    foot(sl, srcs); return true;
  }
  // 자동 표 → { head, rows, colW }
  function autoRows(slDef, s) {
    const a = flagsOf(slDef).auto, BLK = { bold: true, color: "FFFFFF", fill: { color: "000000" } }, YEL = { bold: true, color: "000000", fill: { color: "FFF2CC" } }, B = { fontFace: FONTB };
    const has = (t) => String(t.name || "").trim();
    if (a === "grades") return { colW: [1.9, 1.1, 4.0, W - 8], head: ["구분", "등급", "핵심 키워드", "근거"].map((t) => cell(t, BLK)),
      rows: gradeRows(r).map(({ sl: g, s: gs }) => [cell(g.name, B), cell(gs.grade || "-", { bold: true, fontSize: 16, fill: { color: GRADE_FILL[gs.grade] || "FFFFFF" } }), cell(kwOf(gs).map((v) => "#" + v).join("  ")), cell(stripMarks(gs.reason || ""), { align: "left" })]) };
    if (a === "top3") return { colW: [0.9, 1.75, 0.7, 1.3, 0.72, 0.72, 0.72, 0.82, 2.3, W - 1 - 9.93], head: ["우선순위", ...T3_COLS.map(([, nm]) => nm)].map((t) => cell(t, YEL)),
      rows: (s.top3 || []).filter(has).map((t, i) => [cell(i + 1, { bold: true, fontSize: 16, fill: { color: "FFFF00" } }), ...T3_COLS.map(([k]) => cell(t[k] || "", k === "note" || k === "risk" ? { align: "left" } : k === "name" ? B : T3_RATE.has(k) ? { fontSize: 14 } : {}))]) };
    if (a === "jeohwan") return { colW: [2.4, 1.1, 1.1, 1.1, 1.1, W - 7.8], head: JH_COLS.map(([, nm]) => cell(nm, YEL)),
      rows: (s.jh || []).filter(has).map((t) => JH_COLS.map(([k]) => cell(t[k] || "", k === "note" ? { align: "left" } : k === "name" ? B : T3_RATE.has(k) ? { fontSize: 14 } : {}))) };
    if (a === "zonepref") return { colW: [1.0, 2.0, (W - 4) / 3, (W - 4) / 3, (W - 4) / 3], head: ["우선순위", "생활권", "상", "중", "하"].map((t) => cell(t, BLK)),
      rows: zonesOf(r).map((z, i) => [cell(i + 1, { bold: true, fill: { color: "FFFF00" } }), cell(z.name, B), ...LIKES.map(([f]) => cell(z[f] || ""))]) };
    if (a === "priority") return { colW: [1.8, 0.8, 2.6, 2.0, W - 8.2], head: ["구분", "순위", "단지", "매매/전세", "한줄 판단"].map((t) => cell(t, YEL)),
      rows: top3All(r).map((t) => [cell(t.from), cell(t.prio, { bold: true, fill: { color: "FFFF00" } }), cell(t.name + (t.size ? ` (${t.size})` : ""), B), cell(t.price || ""), cell(t.note || "", { align: "left" })]) };
    return null;
  }
  // 표를 그리고 [표 아래 y, 남은 줄] 을 돌려줌
  function drawTable(sl, t, y0, pt = 12, min = 0.42) {
    const hh = rowHOf(t.head, t.colW, pt, min); let y = y0 + hh, i = 0; const hs = [hh];
    while (i < t.rows.length) { const h = rowHOf(t.rows[i], t.colW, pt, min); if (i && y + h > BOTTOM + 0.05) break; hs.push(h); y += h; i++; }
    sl.addTable([t.head, ...t.rows.slice(0, i)], { x: t.x ?? 0.5, y: y0, w: t.w ?? W - 1, colW: t.colW, rowH: hs, fontSize: pt, ...GRID });
    return [y, t.rows.slice(i)];
  }

  // ── 슬라이드 통째로 그리는 자동 양식 (시장상황 · 생활권 · 시세지도 · 단지분석) ──
  function special(a, slDef, s, title) {
    const zs = zonesOf(r), id = slDef.id;
    if (a === "market") {
      const t = `${yy.slice(2)}년 ${+mm}월 ${slDef.ch.name.includes("시장") ? slDef.ch.name : "시장상황 정리"}`;
      const HEAD = 0.55, PAD = 0.1, GAP = 0.15, area = BOTTOM - 0.8, iw = W - 1.4;
      const box = (sl, y, h, head, ps, pt) => {
        sl.addShape(P.ShapeType.rect, { x: 0.5, y, w: W - 1, h, fill: { color: "FFFFFF" }, line: { color: NAVY, width: 1.25 } });
        sl.addText(head, { x: 0.7, y: y + 0.08, w: iw, h: 0.42, fontSize: 16, fontFace: FONTB, color: NAVY, margin: 0 });
        if (ps.length) put(sl, ps, pt, 4, 0.7, y + HEAD, iw, h - HEAD - PAD);
      };
      const H1 = "👀 본 것 (Fact & Summary)", H2 = "💡 느낀 것";
      let f = String(s.fact || "").trim() ? paras(s.fact) : [], g = String(s.feel || "").trim() ? paras(s.feel) : [];
      const need = (ps, pt) => HEAD + PAD + (ps.length ? allH(ps, pt, iw, 4) : 0.3);
      const pt = bestPt([13, 12, 11, 10.5], (x) => need(f, x) + need(g, x) + GAP <= area);
      let first = true;
      do {
        const sl = first ? page(t) : cont(id, t); first = false;
        const nf = need(f, pt), ng = need(g, pt);
        if (more[id] && !f.length && ng <= area) { box(sl, 0.8, Math.max(ng, 1.4), H2, g, pt); g = []; }   // 뒷장에 '느낀 것'만 남았을 때
        else if (nf + ng + GAP <= area) {              // 둘 다 들어감: 남는 자리는 '본 것' 에 더 줌
          const extra = area - GAP - nf - ng, h2 = Math.max(ng + extra * 0.35, Math.min(1.4, area - GAP - nf));
          box(sl, 0.8, area - GAP - h2, H1, f, pt); box(sl, 0.8 + area - h2, h2, H2, g, pt);
          f = []; g = [];
        } else if (f.length) { const [a1, rest] = take(f, pt, iw, area - HEAD - PAD, 4); box(sl, 0.8, area, H1, a1, pt); f = rest; }
        else { const [a1, rest] = take(g, pt, iw, area - HEAD - PAD, 4); box(sl, 0.8, area, H2, a1, pt); g = rest; }
        foot(sl, s.items.map(itemSrc));
      } while (f.length || g.length);
      return;
    }
    if (a === "zones") {
      const sl = page(title);
      if (!putPic(sl, "zmap", 0.5, TOP, 6.6, 6.1)) dashed(sl, 0.5, TOP, 6.6, 6.1, "생활권 지도를 붙여 주세요");
      const H = { bold: true, color: "FFFFFF", fill: { color: "000000" } }, tw = W - 7.85;
      const t = { x: 7.35, w: tw, colW: [0.7, 2.0, tw - 2.7], head: ["순위", "생활권", "생활권 대장"].map((x) => cell(x, H)),
        rows: zs.map((z, i) => [cell(i + 1, { bold: true, fill: { color: "FFFF00" } }), cell(z.name, { fontFace: FONTB }), cell(z.leader || "")]) };
      const [, rest] = drawTable(sl, t, TOP, zs.length > 13 ? 10 : 12, zs.length > 13 ? 0.32 : 0.42);
      if (rest.length) drawTable(cont(id, title), { ...t, x: 0.5, w: W - 1, colW: [1, 4, W - 6], rows: rest }, TOP);
      return;
    }
    if (a === "sisemap") zs.forEach((z, i) => {
      if (form && !zoneWork(r, a, z)) return formSlide(slDef, title, z);
      const t = `${title}  —  ${z.name}`, sl = page(t);
      if (!putPic(sl, "sise:" + zoneKey(z), 0.5, TOP, 7.9, 6.1)) dashed(sl, 0.5, TOP, 7.9, 6.1, `${z.name} 시세지도를 붙여 주세요`);
      const px = 8.6, pw = W - px - 0.5, iw = pw - 0.3;
      sl.addShape(P.ShapeType.rect, { x: px, y: TOP, w: pw, h: 6.1, fill: { color: "000000" }, line: { color: "000000" } });
      const ls = [{ t: `우선순위 ${i + 1}`, bul: false, hd: true }];
      const add = (head, body) => { ls.push({ t: head, bul: false, hd: true }); ls.push(...paras(body).map((x) => ({ ...x, bul: false, t: (x.bul ? "· " : "") + x.t }))); };
      ZONE_FIELDS.forEach(([f, nm]) => { if (String(z[f] || "").trim()) add(nm, z[f]); });
      const lk = LIKES.filter(([f]) => String(z[f] || "").trim()).map(([f, nm]) => `${nm}: ${z[f]}`); if (lk.length) add("단지 선호도", lk.join("\n"));
      const H = (x) => allH(ls, x, iw, 3) + ls.filter((l) => l.hd).length * 0.09;
      const pt = bestPt([12, 11, 10, 9.5], (x) => H(x) <= 5.9);
      const draw = (s2, part, x, w, h) => {
        const runs = []; part.forEach((l) => runs.push(...runsOf([l], l.hd ? pt + 1 : pt, 3, l.hd ? { color: "FFFF00", font: FONTB, before: 6 } : { color: "FFFFFF" })));
        s2.addText(runs, { x, y: TOP + 0.1, w, h, valign: "top", margin: 0 });
      };
      const [p1, rest] = take(ls, pt, iw, 5.6, 5);
      draw(sl, p1, px + 0.15, iw, 5.9);
      if (rest.length) { const s2 = cont(id, t); s2.addShape(P.ShapeType.rect, { x: 0.5, y: TOP, w: W - 1, h: 6.1, fill: { color: "000000" }, line: { color: "000000" } }); draw(s2, rest, 0.7, W - 1.4, 5.9); }
    });
    if (a === "zoneanal") zs.forEach((z) => {
      if (form && !zoneWork(r, a, z)) return formSlide(slDef, title, z);
      const t = `${title}  —  ${z.name}`, HD = 0.42, area = BOTTOM - TOP - 0.2, zp = pics["anal:" + zoneKey(z)] || [], PW = 4.1;
      let bw = (W - 1.2) / 2, iw = bw - 0.3;
      let left = ANAL.map(([f]) => (String(z[f] || "").trim() ? paras(z[f]) : []));
      const need = (ps, pt) => HD + 0.2 + (ps.length ? allH(ps, pt, iw, 4) : 0.4);
      const rowsNeed = (pt) => [Math.max(need(left[0], pt), need(left[1], pt)), Math.max(need(left[2], pt), need(left[3], pt))];
      const fits = (x) => { const [p, q] = rowsNeed(x); return p + q <= area; };
      let side = false;                              // 글이 짧으면 오른쪽에 사진, 길면 사진은 뒷장에
      if (zp.length) { const b0 = bw; bw = (W - 1.4 - PW) / 2; iw = bw - 0.3; side = [13, 12, 11].some(fits); if (!side) { bw = b0; iw = bw - 0.3; } }
      const pt = bestPt([13, 12, 11, 10], fits);
      let first = true;
      do {
        const sl = first ? page(t) : cont(id, t);
        if (first && side) putGrid(sl, zp, W - 0.5 - PW, TOP, PW, area + 0.2);
        first = false;
        const [n1, n2] = rowsNeed(pt);
        const h1 = n1 + n2 <= area ? Math.min(area - 1.3, Math.max(1.3, n1 + ((area - n1 - n2) * n1) / (n1 + n2))) : Math.min(area - 1.3, Math.max(1.3, n1 <= area / 2 ? n1 : n2 <= area / 2 ? area - n2 : area / 2));
        const hs = [h1, area - h1];
        left = left.map((ps, j) => {
          const x = 0.5 + (j % 2) * (bw + 0.2), row = Math.floor(j / 2), y = TOP + (row ? h1 + 0.2 : 0), h = hs[row];
          sl.addShape(P.ShapeType.rect, { x, y, w: bw, h, fill: { color: "FFFFFF" }, line: { color: "7F7F7F", width: 1 } });
          sl.addShape(P.ShapeType.rect, { x, y, w: bw, h: HD, fill: { color: NAVY }, line: { color: NAVY } });
          sl.addText(ANAL[j][1], { x: x + 0.15, y, w: iw, h: HD, fontSize: 14, fontFace: FONTB, color: "FFFFFF", valign: "middle", margin: 0 });
          if (!ps.length) return [];
          const [a1, rest] = take(ps, pt, iw, h - HD - 0.15, 4);
          put(sl, a1, pt, 4, x + 0.15, y + HD + 0.08, iw, h - HD - 0.12);
          return rest;
        });
      } while (left.some((ps) => ps.length));
      if (zp.length && !side) putGrid(cont(id, t), zp, 0.5, TOP, W - 1, 6.1);
    });
  }

  // ── 빈 양식: 쓴 내용 없이 칸만 (PPT에서 바로 이어 쓰는 용도) ──
  // 안내 글은 칸의 제목 줄에만 두고, 글 칸은 글머리표만 있는 빈 칸 — 누르고 바로 쓰면 임보와 같은 글꼴로 적힘
  function formSlide(slDef, title, one = null) {
    const a = flagsOf(slDef).auto, fm = formOf(slDef), H = BOTTOM - TOP, FW = W - 1, G = 0.2;
    const BLK = { bold: true, color: "FFFFFF", fill: { color: "000000" }, fontFace: FONTB }, YEL = { bold: true, color: "000000", fill: { color: "FFF2CC" }, fontFace: FONTB };
    const fbox = (sl, x, y, w, h, head, hint = "", pt = 14) => {
      const HD = 0.42;
      sl.addShape(P.ShapeType.rect, { x, y, w, h: HD, fill: { color: NAVY }, line: { color: NAVY } });
      sl.addText([{ text: head, options: { fontSize: 14, fontFace: FONTB, color: "FFFFFF" } }, ...(hint ? [{ text: "   " + hint, options: { fontSize: 10, fontFace: FONT, color: "BFC8DA" } }] : [])], { x: x + 0.15, y, w: w - 0.3, h: HD, valign: "middle", margin: 0 });
      sl.addText(runsOf([{ t: " ", bul: true }], pt, 6), { shape: P.ShapeType.rect, x, y: y + HD, w, h: h - HD, valign: "top", margin: 8, fill: { color: "FFFFFF" }, line: { color: "7F7F7F", width: 1 } });
    };
    const pbox = (sl, x, y, w, h, msg) => dashed(sl, x, y, w, h, "📷 " + msg);
    const ftable = (sl, x, y, w, h, heads, cols, n, o = {}) => {        // cols = 열 너비 비율, 줄 높이는 h 를 고르게
      const sum = cols.reduce((p, q) => p + q, 0), hh = 0.42, rh = Math.min(o.max || 0.62, (h - hh) / n);
      const rows = Array.from({ length: n }, (_, i) => heads.map((_, j) => (o.fix && o.fix(i, j)) || cell("")));
      sl.addTable([heads.map((t) => cell(t, o.yel ? YEL : BLK)), ...rows], { x, y, w, colW: cols.map((c) => (c / sum) * w), rowH: [hh, ...Array(n).fill(rh)], fontSize: 12, ...GRID });
      return y + hh + rh * n;
    };
    const rank = (i, j) => (j ? null : cell(i + 1, { bold: true, fill: { color: "FFFF00" } }));
    const zs = one ? [one] : zonesOf(r).length ? zonesOf(r) : [{ id: "", name: "생활권 이름" }];

    if (a === "sisemap" || a === "zoneanal") return zs.forEach((z) => {
      const sl = page(`${title}  —  ${z.name}`);
      if (a === "zoneanal") {
        const PW = 4.1, bw = (W - 1.4 - PW) / 2, bh = (H - G) / 2;
        ANAL.forEach(([, nm], j) => fbox(sl, 0.5 + (j % 2) * (bw + G), TOP + Math.floor(j / 2) * (bh + G), bw, bh, nm, "", 13));
        const x = W - 0.5 - PW; pbox(sl, x, TOP, PW, bh, "거리·단지 사진"); pbox(sl, x, TOP + bh + G, PW, bh, "상권·학교 사진");
        return;
      }
      pbox(sl, 0.5, TOP, 7.9, 6.1, `${z.name} 시세지도`);
      const px = 8.6, pw = W - px - 0.5, heads = [[`우선순위 ${zonesOf(r).indexOf(z) + 1 || ""}`, 0], ...ZONE_FIELDS.map(([, nm]) => [nm, 2]), ["단지 선호도", LIKES.map(([, nm]) => `${nm}: `)]], ls = [];
      heads.forEach(([t, n]) => { ls.push({ t, hd: true }); (Array.isArray(n) ? n : Array(n).fill("· ")).forEach((x) => ls.push({ t: x })); });
      sl.addText(ls.flatMap((l) => runsOf([{ t: l.t, bul: false }], l.hd ? 14 : 13, 3, l.hd ? { color: "FFFF00", font: FONTB, before: 9 } : { color: "FFFFFF" })), { shape: P.ShapeType.rect, x: px, y: TOP, w: pw, h: 6.1, valign: "top", margin: 10, fill: { color: "000000" }, line: { color: "000000" } });
    });

    const sl = page(a === "market" ? `${yy.slice(2)}년 ${+mm}월 ${slDef.ch.name.includes("시장") ? slDef.ch.name : "시장상황 정리"}` : title);
    if (slDef.blank) return dashed(sl, 0.5, 0.9, W - 1, 6.0, "이 자리는 PPT에서 직접 채워 주세요");
    if (a === "market") { fbox(sl, 0.5, TOP, FW, 3.7, "👀 본 것 (Fact & Summary)", "숫자와 사실만"); return fbox(sl, 0.5, TOP + 3.7 + G, FW, H - 3.7 - G, "💡 느낀 것", "그래서 나는 어떻게 생각하는지"); }
    if (a === "zones") { pbox(sl, 0.5, TOP, 6.6, 6.1, "생활권 지도"); const w = W - 7.85; return ftable(sl, 7.35, TOP, w, 6.1, ["순위", "생활권", "생활권 대장"], [0.7, 2, w - 2.7], 9, { fix: rank }); }
    if (a === "grades") {
      const gs = allSlides(tocOf(r)).filter((x) => flagsOf(x).grade).map((x) => x.name), n = gs.length || 6;
      const y = ftable(sl, 0.5, TOP, FW, 4.2, ["구분", "등급", "핵심 키워드", "근거"], [1.9, 1.1, 4, W - 8], n, { max: 0.46, fix: (i, j) => (j ? null : cell(gs[i] || "", { fontFace: FONTB })) });
      return fbox(sl, 0.5, y + G, FW, BOTTOM - y - G, "✍ 한 줄 정리", "이 지역 입지의 강점과 약점");
    }
    if (a === "top3") {
      const y = ftable(sl, 0.5, TOP, FW, 2.9, ["우선순위", ...T3_COLS.map(([, nm]) => nm)], [0.9, 1.75, 0.7, 1.3, 0.72, 0.72, 0.72, 0.82, 2.3, W - 10.93], 3, { yel: true, max: 0.72, fix: rank }), pw = (FW - 2 * G) / 3;
      [1, 2, 3].forEach((n, i) => pbox(sl, 0.5 + i * (pw + G), y + G, pw, BOTTOM - y - G, `${n}순위 단지 사진·위치`)); return;
    }
    if (a === "jeohwan") { const y = ftable(sl, 0.5, TOP, FW, 4.1, JH_COLS.map(([, nm]) => nm), [2.4, 1.1, 1.1, 1.1, 1.1, W - 7.8], 6, { yel: true }); return fbox(sl, 0.5, y + G, FW, BOTTOM - y - G, "✍ 종합 정리", "◎ 아주 좋음 · ○ 좋음 · △ 보통 · × 약함"); }
    if (a === "zonepref") return ftable(sl, 0.5, TOP, FW, H, ["우선순위", "생활권", "상", "중", "하"], [1, 2, 3.11, 3.11, 3.11], Math.min(10, Math.max(6, zonesOf(r).length)), { max: 0.9, fix: rank });
    if (a === "priority") { const y = ftable(sl, 0.5, TOP, FW, 4.1, ["구분", "순위", "단지", "매매/전세", "한줄 판단"], [1.8, 0.8, 2.6, 2, W - 8.2], 6, { yel: true, fix: (i, j) => (j === 1 ? cell(i + 1, { bold: true, fill: { color: "FFFF00" } }) : null) }); return fbox(sl, 0.5, y + G, FW, BOTTOM - y - G, "✍ 우선순위를 정한 이유"); }
    const main = (fm && fm.main) || ["✍ 정리", ""];
    if (fm && fm.loc) {                             // 입지 장표: 등급 줄 + 그림 + 표 + 글
      sl.addText("등급", { shape: P.ShapeType.roundRect, x: 0.5, y: 0.75, w: 1.25, h: 0.55, rectRadius: 0.08, align: "center", valign: "middle", fontSize: 18, fontFace: FONTB, color: "7F7F7F", margin: 0, fill: { color: "FFFFFF" }, line: { color: "000000", width: 1 } });
      sl.addText("#키워드   #키워드   #키워드", { x: 1.95, y: 0.72, w: W - 2.45, h: 0.36, fontSize: 16, fontFace: FONTB, color: NAVY, margin: 0, valign: "middle" });
      sl.addText("근거: ", { x: 1.95, y: 1.08, w: W - 2.45, h: 0.32, fontSize: 12, fontFace: FONT, color: "404040", margin: 0, valign: "middle" });
      const y0 = 1.55, h = BOTTOM - y0, lw = 6.3, x = 0.5 + lw + G, w = FW - lw - G;
      pbox(sl, 0.5, y0, lw, h, fm.pic);
      const y = ftable(sl, x, y0, w, 2.75, fm.t.cols.map((c) => c[1]), fm.t.cols.map((c) => c[2]), fm.t.n, { max: 0.45 });
      return fbox(sl, x, y + G, w, BOTTOM - y - G, main[0], main[1]);
    }
    if (fm && fm.t) {                               // 표가 가득한 장표
      const { cs } = formCols(fm, {}, FW), y = ftable(sl, 0.5, TOP, FW, fm.full ? H : 4.3, cs.map((c) => c[1]), cs.map((c) => c[2]), fm.t.n, { max: fm.t.zones ? 0.72 : 0.62, fix: fm.t.rank ? rank : null });
      return fm.full ? undefined : fbox(sl, 0.5, y + G, FW, BOTTOM - y - G, main[0], main[1]);
    }
    if (fm && fm.grid) {                            // 글 상자 여러 개
      const all = [main, ...fm.boxes.map((b) => [b[1], b[2]])], X = fm.side ? 5.9 : 0.5, w0 = W - 0.5 - X; if (fm.side) pbox(sl, 0.5, TOP, 5.2, H, fm.side);
      const hs = fm.grid.length === 2 ? (fm.side ? [(H - G) / 2, (H - G) / 2] : [(H - G) * 0.6, (H - G) * 0.4]) : [H]; let y = TOP;
      return fm.grid.forEach((row, ri) => { const w = (w0 - G * (row.length - 1)) / row.length; row.forEach((j, ci) => fbox(sl, X + ci * (w + G), y, w, hs[ri], all[j][0], all[j][1], 13)); y += hs[ri] + G; });
    }
    pbox(sl, 0.5, TOP, 7.4, H, (fm && fm.side) || "그림·지도·표"); fbox(sl, 7.9 + G, TOP, W - 8.4 - G, H, main[0], main[1]);
  }

  // ── 보통 슬라이드 ──
  plan.forEach(({ ch, slides }) => slides.forEach((sl0) => {
    const slDef = { ...sl0, ch }, id = slDef.id, s = repSec(r, id), title = barTitle(ch, slDef);
    if (form === "only" || (form && !willExport(r, slDef))) return formSlide(slDef, title);
    const charts = s.items.filter((it) => it.kind === "snap" && it.chart);
    const tables = s.items.filter((it) => it.kind === "table");
    const others = s.items.filter((it) => !(it.kind === "snap" && it.chart) && it.kind !== "table");
    const srcs = (s.items.length === others.length ? s.items : others).map(itemSrc); let txt = String(s.text || "").trim(), again = false;
    const fl = flagsOf(slDef), gHas = fl.grade && hasGrade(s), fm = formOf(slDef), tHas = !!(fm && fm.t && tbRows(s).length); if (tHas && s.tbSrc) srcs.push(s.tbSrc);
    let aHas = autoHas(r, slDef) || tHas, skipMain = false, lead = false;
    const headY = (sl) => { if (!lead) return TOP; lead = false; return gradeHead(sl, s); };
    const picKey = "sl:" + id, pl = packs(pics[picKey] || []), pic = pl.length > 0, lost = !pic && picsAt(r, picKey).length > 0; let picUsed = 0;   // pl = 장표마다 놓을 그림 묶음, picUsed = 이미 놓은 묶음 수
    if (aHas && SPECIAL.has(fl.auto)) { special(fl.auto, slDef, s, title); aHas = false; skipMain = !txt && !others.length && !gHas; }
    if (fm && fm.grid && bxHas(s)) {
      const list = [{ head: fm.main[0], ps: txt ? paras(txt) : [] }, ...fm.boxes.map(([b, h]) => ({ head: h, ps: String((s.bx || {})[b] || "").trim() ? paras(s.bx[b]) : [] }))];
      if (boxPages(id, title, fm.grid, list, fm.side && pic ? pl[0] : null, srcs)) picUsed = 1; txt = ""; again = true; skipMain = !others.length;
    } else if (fm && fm.loc && tHas && pic && !others.length && locPage(title, fm, s, txt, pl[0], gHas, srcs)) { picUsed = 1; again = true; skipMain = true; }

    if (!skipMain && slDef.blank) {                 // ⬜ 빈 자리 (그림을 붙였으면 그림)
      const sl = page(title), ps = txt ? paras(txt) : [];
      const pt = ps.length ? bestPt([13, 12, 11, 10], (x) => allH(ps, x, W - 1.4, 4) <= 2.2) : 12, th = ps.length ? Math.min(2.4, allH(ps, pt, W - 1.4, 4)) : 0;
      if (pic) { if (ps.length) put(sl, ps, pt, 4, 0.5, 0.8, W - 1, th); const y = ps.length ? 0.95 + th : TOP; putGrid(sl, pl[0], 0.5, y, W - 1, BOTTOM - y); picUsed = 1; }
      else { dashed(sl, 0.5, 0.9, W - 1, 6.0, "이 자리는 PPT에서 직접 채워 주세요"); if (ps.length) put(sl, ps, pt, 4, 0.8, 1.05, W - 1.6, th); }
      foot(sl, srcs);
    } else if (!skipMain && gHas && !txt && !others.length && !aHas && !pic && (charts.length || tables.length)) lead = true;
    else if (!skipMain && (txt || others.length || gHas || aHas || pic || (!charts.length && !tables.length))) {
      let sl = again ? cont(id, title) : page(title), y = TOP;
      if (gHas) y = gradeHead(sl, s);
      if (aHas) {
        const t = tHas ? formTable(fm, s, W - 1) : autoRows(slDef, s);
        if (t && t.rows.length) { let rest; [y, rest] = drawTable(sl, t, y); while (rest.length) { foot(sl, srcs); sl = cont(id, title); [y, rest] = drawTable(sl, { ...t, rows: rest }, TOP); } y += 0.25; }
      }
      let ps = txt ? paras(txt) : [];
      let its = others.map((it) => { const t = stripMarks(itemText(it)).replace(/\s*\n\s*/g, " / "); return { t: (it.ref ? "[참고] " : "") + (t.length > 170 ? t.slice(0, 170) + "…" : t), bul: true, ref: !!it.ref }; });
      if (!ps.length && !its.length && pic && BOTTOM - y > 3.6) { putGrid(sl, pl[0], 0.5, y, W - 1, BOTTOM - y); picUsed = 1; }
      else if (!ps.length && !its.length && lost && !gHas && !aHas) dashed(sl, 0.5, y, W - 1, BOTTOM - y, "그림을 불러오지 못했어요. 그림을 넣은 기기에서 다시 받아 주세요");
      if ((ps.length || its.length) && BOTTOM - y < 1.1) { foot(sl, srcs); sl = cont(id, title); y = TOP; }
      // 글이 짧고 그림이 있으면 한 장에: 왼쪽 글 · 오른쪽 그림
      if (pic && !picUsed && ps.length && !its.length && !aHas) {
        const tw = 4.6, pt = [15, 14, 13, 12].find((x) => allH(ps, x, tw, 6) <= BOTTOM - y);
        if (pt) { put(sl, ps, pt, 6, 0.5, y, tw, BOTTOM - y); putGrid(sl, pl[0], 5.4, y, W - 5.9, BOTTOM - y); ps = []; picUsed = 1; }
      }
      const LW = 6.6, IX = 7.35, IW = W - 7.85;
      const pages = (x) => { let a = ps, b = its, top = y, n = 1; for (;;) { const hh = BOTTOM - top, both = a.length && b.length; if (a.length) a = take(a, x, both ? LW : W - 1, hh, 6)[1]; if (b.length) b = take(b, 12, (both ? IW : W - 1) - 0.3, hh - 0.25, 6)[1]; if ((!a.length && !b.length) || n > 30) return n; n++; top = TOP; } };
      let pt = bestPt([15, 14, 13, 12], (x) => !ps.length || allH(ps, x, its.length ? LW : W - 1, 6) <= BOTTOM - y);
      if (ps.length && pt === 12 && pages(12) > 1) pt = [12, 11.5, 11].reduce((best, x) => (pages(x) < pages(best) ? x : best), 12);
      while (ps.length || its.length) {
        const hh = BOTTOM - y, both = ps.length && its.length;
        if (ps.length) { const [a1, rest] = take(ps, pt, both ? LW : W - 1, hh, 6); put(sl, a1, pt, 6, 0.5, y, both ? LW : W - 1, hh); ps = rest; }
        if (its.length) {
          const x0 = both ? IX : 0.5, w0 = both ? IW : W - 1, ip = 12;
          const [a1, rest] = take(its, ip, w0 - 0.3, hh - 0.25, 6), bh = Math.min(hh, allH(a1, ip, w0 - 0.3, 6) + 0.25);
          sl.addShape(P.ShapeType.rect, { x: x0, y, w: w0, h: bh, fill: { color: "F2F2F2" }, line: { color: "F2F2F2" } });
          const runs = []; a1.forEach((p) => runs.push(...runsOf([p], ip, 6, p.ref ? { color: MUTE } : {})));
          sl.addText(runs, { x: x0 + 0.15, y: y + 0.12, w: w0 - 0.3, h: bh - 0.2, valign: "top", margin: 0 });
          its = rest;
        }
        if (ps.length || its.length) { foot(sl, srcs); sl = cont(id, title); y = TOP; }
      }
      foot(sl, srcs);
    }
    charts.forEach((it) => {
      const sl = page(`${title}  —  ${it.title.replace(/^\S+ — /, "")}`), neg = it.chart.values.some((v) => v < 0), y0 = headY(sl);
      const cmp = it.chart.cmp, fc = it.chart.fmt || "#,##0";
      sl.addChart(P.ChartType.bar, [{ name: it.chart.name || it.title, labels: it.chart.labels, values: it.chart.values }, ...(cmp ? [{ name: cmp.name, labels: it.chart.labels, values: cmp.values }] : [])], { x: 0.5, y: y0, w: W - 1, h: TOP + 5.1 - y0, barDir: "col", chartColors: cmp ? [NAVY, "BFBFBF"] : [NAVY], showValue: true, dataLabelFontSize: 10, dataLabelFontFace: FONT,
        dataLabelFormatCode: fc, valAxisLabelFormatCode: fc, catAxisLabelFontSize: it.chart.labels.length > 14 ? 9 : 11, catAxisLabelFontFace: FONT, valAxisLabelFontSize: 10, valAxisLabelFontFace: FONT, showLegend: !!cmp, legendPos: "t", legendFontFace: FONT, legendFontSize: 12,
        ...(neg ? { catAxisLabelPos: "low", invertedColors: ["C00000"] } : {}), valGridLine: { color: "E7E6E6", size: 0.5 } });
      const cap = (it.text || "") + (it.chart.ref && !/적정 수요/.test(it.text || "") ? ` · 적정 수요 ${it.chart.ref.toLocaleString()}` : "");
      if (cap) { const ps = paras(cap), pt = bestPt([14, 13, 12, 11, 10], (x) => allH(ps, x, W - 1, 0) <= 0.85); put(sl, ps, pt, 0, 0.5, 6.05, W - 1, 0.9); }
      foot(sl, [it.src]);
    });
    tables.forEach((it) => {
      const headers = it.headers.slice(0, 10), rows0 = itemRows(it).slice(0, 140).map((row) => headers.map((_, j) => String(row[j] ?? "")));
      const t2 = `${title}  —  ${it.title.replace(/^\S+ — /, "")}`, colW = fitCols(headers, rows0, W - 1, 11);
      const t = { colW, head: headers.map((h) => ({ text: String(h), options: { bold: true, color: "FFFFFF", fill: { color: "000000" }, fontFace: FONTB, align: "center" } })), rows: rows0.map((row) => row.map((v) => cell(v))) };
      let rest = t.rows, first = true;
      do { const sl = page(t2 + (first ? "" : " (계속)")); [, rest] = drawTable(sl, { ...t, rows: rest }, headY(sl), 11, 0.38); foot(sl, [it.src]); first = false; } while (rest.length);
    });
    // 남은 그림은 바로 뒤 장표에
    pl.slice(picUsed).forEach((l, i) => putGrid(i || picUsed || again ? cont(id, title) : page(title), l, 0.5, TOP, W - 1, 6.1));
  }));
  return { region, slides: made, more };
}

// 파일로 저장. PPT 도구는 꾸민 글자(형광·빨강)마다 문단 설정을 되풀이해 적어서 글머리표가 사라짐 → 문단마다 맨 앞 하나만 남김
// 덤으로 한국어 표시를 넣고(맞춤법 빨간 줄 방지), 줄이 바뀔 때 낱말이 잘리지 않게 함
const tidy = (xml) => xml.replace(/<a:p>([\s\S]*?)<\/a:p>/g, (m, body) => {
  let first = true;
  return "<a:p>" + body.replace(/<a:pPr\b[^>]*?(?:\/>|>[\s\S]*?<\/a:pPr>)/g, (x) => { if (!first) return ""; first = false; return x.replace(/^<a:pPr\b/, '<a:pPr eaLnBrk="0"'); }) + "</a:p>";
}).replace(/ lang="en-US"/g, ' lang="ko-KR" altLang="en-US"');
export async function savePPT(P, name) {
  let blob = await P.write({ outputType: "blob" });
  if (window.JSZip) {
    const zip = await window.JSZip.loadAsync(blob);
    for (const n of Object.keys(zip.files).filter((x) => /^ppt\/slides\/slide\d+\.xml$/.test(x))) zip.file(n, tidy(await zip.file(n).async("string")));
    blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `${name}.pptx`; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

// 만들지 않고 장 수만 미리 계산 (내보내기 전 점검용)
export function planPPT(r, pics = {}, form = "") {
  const none = () => {}, P = { ShapeType: { rect: "rect", roundRect: "roundRect" }, ChartType: { bar: "bar" }, addSlide: () => ({ addText: none, addShape: none, addTable: none, addChart: none, addImage: none }) };
  return buildPPT(r, P, pics, null, form);
}
