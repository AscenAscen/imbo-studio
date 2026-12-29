// 입지 탭 자동 자료 — 인구 · 직장 · 교통 · 학군 · 환경 · 공급 그래프와 표, 임보에 담을 묶음
import { db, F } from "./fb.js";
import { REGIONS, SIDO_SHORT, regionLabel, regionFull, oldSchoolNames, schoolMix, isSplitGu } from "./regions.js";
import { esc } from "./search.js";
import { todayKST } from "./backup.js";
import { $, S, UI, LS, isOwner, toast, haversine, kmTxt, man, pct, sgn, sgnPct, ymDot, forget, busy } from "./core.js";
import { loadKakao, K, okStatus, findApt, regionAt, centerOn } from "./kakao.js";
import { putLocal, getLocal } from "./localdb.js";
import { readJobFile } from "./jobfile.js";

const ATLAS = "../apt-data/data/";      // 단지 아틀라스가 자료를 모아 두는 곳 (같은 GitHub Pages)
const GANGNAM = { lat: 37.497942, lng: 127.027621 };
const EXT = {
  pop: "data/population.json", hosp: "data/hospitals.json", dstat: "data/data_status.json", age: "data/age.json", jobs: "data/jobs.json",
  apop: ATLAS + "population.json", school: ATLAS + "mid_school.json", supply: ATLAS + "supply.json", mig: ATLAS + "migration.json"
};
S.ext = {}; S.extWhy = {};
S.popMode = "pop"; S.supRent = false; S.envOn = { mart: true, hosp: true, sb: true }; S.envBrands = null;
S.tr = null; S.sc = null; S.env = null;

// ───────── 자료 파일 불러오기 ─────────
const loading = new Map();
export function need(name) {
  if (S.ext[name] || S.extWhy[name] === "none") return Promise.resolve(S.ext[name] || null);
  if (!loading.has(name)) {
    loading.set(name, fetch(EXT[name], { cache: "no-cache" })
      .then((r) => { if (r.ok) return r.json(); throw Object.assign(new Error(String(r.status)), { none: r.status === 404 }); })
      .then((d) => { S.ext[name] = d; delete S.extWhy[name]; }, (e) => { S.ext[name] = null; S.extWhy[name] = e.none ? "none" : "net"; })
      .then(async () => {   // 직장 자료는 이 PC에 직접 넣은 것이 더 새것이면 그것을 씀
        if (name === "jobs") { const mine = await getLocal("jobs"); if (mine && mine.byCode && (!S.ext.jobs || mine.ym > S.ext.jobs.ym)) S.ext.jobs = mine; }
        loading.delete(name); UI.soft(); return S.ext[name];
      }));
  }
  return loading.get(name);
}
// 화면에서 쓸 때: undefined = 받는 중, null = 못 받음
export function ext(name) { if (name in S.ext) return S.ext[name]; need(name); return undefined; }
const failNote = (name, what) => `<div class="note">${S.extWhy[name] === "none" ? `${what} 자료 파일이 아직 없어요.` : `${what} 자료를 불러오지 못했어요.`} <button class="btn btn-small" data-extretry="${name}">↻ 다시 받기</button></div>`;

const regParts = (code) => { const r = REGIONS.find((x) => x[0] === code); return r ? { sido: r[1], sidoS: SIDO_SHORT[r[1]] || r[1], sgg: r[2] } : null; };
const needRegion = (what) => `<div class="empty small-empty">위쪽에서 <b>지역</b>을 고르면 ${what} 나와요.</div>`;
const narrow = () => window.innerWidth < 700;
const baskBtn = (k) => `<button class="btn btn-small" data-basket="${k}">🧺 담기</button>`;

// ───────── 그래프 ─────────
// 세로 막대. zoom: 변화가 잘 보이게 아래를 자름, ref: 기준선, marks: 막대마다 견줄 값(전국 등)
export function barChart(labels, values, o = {}) {
  const n = values.length; if (!n) return "";
  const sm = o.sm || narrow(), W = sm ? 400 : 680, H = sm ? 210 : 230, L = sm ? 36 : 46, R = 8, T = 22, Bt = 26, fs = sm && n > 7 ? 9.5 : 12;
  const nums = values.filter((v) => v != null), top = Math.max(...nums, o.ref || 0, ...(o.marks || [0])), min = Math.min(...nums), neg = min < 0;
  let y0 = neg ? min * 1.15 : 0;
  if (o.zoom && min > 0) {
    const span = top - min || top * 0.1;
    y0 = Math.max(0, min - span * 1.2);
    const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1, y0))));
    y0 = Math.floor(y0 / mag) * mag;
  }
  const max = Math.max(top, neg ? 0 : y0), y = (v) => T + (H - T - Bt) * (1 - (v - y0) / ((max - y0) * 1.08 || 1));
  const step = (W - L - R) / n, bw = Math.min(46, step * 0.62), x = (i) => L + step * (i + 0.5), zero = y(neg ? 0 : y0), fmt = o.fmt || man;
  const skip = Math.ceil(n / (sm ? 7 : 14));
  const bars = values.map((v, i) => {
    const lab = i % skip ? "" : `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="bl" style="font-size:${fs}px">${esc(labels[i])}</text>`;
    if (v == null) return lab;
    const a = Math.min(y(v), zero), b = Math.max(y(v), zero);
    return `<rect x="${x(i) - bw / 2}" y="${a}" width="${bw}" height="${Math.max(0, b - a)}" rx="3" fill="${(o.colors && o.colors[i]) || o.color || "#D9B56C"}"><title>${esc(labels[i])}: ${v.toLocaleString()}</title></rect>
    ${n <= 16 ? `<text x="${x(i)}" y="${v < 0 ? b + 12 : a - 5}" text-anchor="middle" class="bv" style="font-size:${fs}px">${fmt(v)}</text>` : ""}${lab}
    ${o.marks && o.marks[i] != null ? `<line x1="${x(i) - bw / 2 - 5}" x2="${x(i) + bw / 2 + 5}" y1="${y(o.marks[i])}" y2="${y(o.marks[i])}" stroke="#7FB3E0" stroke-width="2.5"/>` : ""}`;
  }).join("");
  const ref = o.ref ? `<line x1="${L}" x2="${W - R}" y1="${y(o.ref)}" y2="${y(o.ref)}" stroke="#E5484D" stroke-dasharray="5 4" stroke-width="1.5"/><text x="${W - R}" y="${y(o.ref) - 4}" text-anchor="end" class="bref">${esc(o.refLabel || "")}</text>` : "";
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img"><line x1="${L}" x2="${W - R}" y1="${zero}" y2="${zero}" stroke="#2c4a41"/>
    <text x="${L - 6}" y="${zero + 4}" text-anchor="end" class="bl">${!neg && y0 ? man(y0) : "0"}</text>${bars}${ref}</svg>
    ${!neg && y0 ? `<div class="muted small">세로축은 ${man(y0)}부터 시작해요 (변화가 잘 보이게)</div>` : ""}`;
}
// 가로 막대 (동별)
function hbarChart(rows) {
  const max = Math.max(...rows.map((r) => r[1]), 1);
  return `<div class="hbars" data-sk="hbars">${rows.map(([n, v, sub]) => `<div class="hb"><span class="hbn" title="${esc(n)}">${esc(n)}</span>
    <span class="hbt"><i style="width:${(v / max) * 100}%"></i></span><span class="hbv">${man(v)}${sub ? `<span class="muted"> · ${esc(sub)}</span>` : ""}</span></div>`).join("")}</div>`;
}

export function autoHTML(k) {
  try {
    if (k === "pop") return popAuto();
    if (k === "env") return envAuto();
    if (k === "traffic") return trafficAuto();
    if (k === "school") return schoolAuto();
    if (k === "supply") return supplyAuto();
    if (k === "job") return jobAuto();
  } catch (e) { console.warn(e); return `<div class="note bad">자동 자료를 그리는 중 문제가 생겼어요: ${esc(e.message)}</div>`; }
  return "";
}

// ───────── 👥 인구 ─────────
const ownPop = (code) => (S.ext.pop && S.ext.pop.byCode && S.ext.pop.byCode[code]) || null;
const seriesOf = (code, i) => { const e = ownPop(code); return e ? Object.entries(e.s || {}).filter(([, v]) => v && v[i] != null).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([ym, v]) => [ym, v[i]]) : []; };
const yl = (ym) => (ym.slice(4) === "12" ? ym.slice(0, 4) : `${ym.slice(2, 4)}.${ym.slice(4)}`);
const months = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(4) - +a.slice(4));
const popSrc = () => (S.ext.pop && S.ext.pop.source) || "행정안전부 주민등록 인구통계";
const base = (ym) => `${String(ym).slice(0, 4)}-${String(ym).slice(4, 6)}`;
const latestPop = (code) => { const s = seriesOf(code, 0); if (s.length) return s[s.length - 1][1]; const a = S.ext.apop && S.ext.apop.byCode && S.ext.apop.byCode[code]; return a ? a.pop : 0; };

function popText(code) {
  const p = seriesOf(code, 0), h = seriesOf(code, 1); if (p.length < 2) return "";
  const f = p[0], l = p[p.length - 1], yrs = Math.max(1, Math.round(months(f[0], l[0]) / 12));
  return `${regionLabel(code)} 인구 ${man(l[1])}명, ${yrs}년간 ${sgnPct(pct(f[1], l[1]))}${h.length > 1 ? ` · 세대수 ${man(h[h.length - 1][1])} (${sgnPct(pct(h[0][1], h[h.length - 1][1]))})` : ""}`;
}
function trendSnap(code, i) {
  const s = seriesOf(code, i); if (s.length < 2) return null;
  const last = s[s.length - 1][0];
  return { kind: "snap", auto: `${i ? "hh" : "pop"}:${code}`, title: `인구 — ${regionLabel(code)}${i ? " 세대수" : ""}`, text: popText(code), src: `${popSrc()} (${ymDot(last)} 기준)`, base: base(last),
    chart: { name: i ? "세대수" : "인구", labels: s.map((x) => yl(x[0])), values: s.map((x) => x[1]) } };
}
function dongSnap(code) {
  const e = ownPop(code), d = (e && e.dong) || []; if (!d.length) return null;
  const top = d.slice(0, 12), sum = d.reduce((a, x) => a + x[1], 0);
  return { kind: "snap", auto: `dong:${code}`, title: `인구 — ${regionLabel(code)} 동별 인구${d.length > 12 ? " (많은 순 12곳)" : ""}`, src: `${popSrc()} (${ymDot(e.dongYm)} 기준, 법정동)`, base: base(e.dongYm),
    text: `인구가 많은 동: ${top.slice(0, 3).map(([n, p]) => `${n} ${man(p)}명 (${((p / sum) * 100).toFixed(0)}%)`).join(" · ")}`, chart: { name: "인구", labels: top.map((x) => x[0]), values: top.map((x) => x[1]) } };
}
const share = (a) => { const t = a.reduce((x, y) => x + y, 0) || 1; return a.map((v) => Math.round((v / t) * 1000) / 10); };
function ageSnap(code) {
  const d = S.ext.age, a = d && d.byCode && d.byCode[code]; if (!a) return null;
  const s = share(a), n = share(d.nation), sum = (x, from, to) => x.slice(from, to).reduce((p, q) => p + q, 0).toFixed(1);
  return { kind: "snap", auto: `age:${code}`, title: `인구 — ${regionLabel(code)} 연령대 비중(%)`, src: `${d.source} (${ymDot(d.ym)} 기준)`, base: base(d.ym),
    text: `30·40대 ${sum(s, 3, 5)}% (전국 ${sum(n, 3, 5)}%) · 10대 이하 ${sum(s, 0, 2)}% (전국 ${sum(n, 0, 2)}%) · 60대 이상 ${sum(s, 6)}% (전국 ${sum(n, 6)}%)`,
    chart: { name: regionLabel(code), labels: d.groups, values: s, fmt: "0.0", cmp: { name: "전국", values: n } } };
}
function migOf(code) {
  const m = S.ext.mig; if (!m) return null;
  const key = m.sgg[code] ? code : m.alias[code], g = key && m.sgg[key]; if (!g) return null;
  const from = Math.max(0, m.months.length - 12), ix = m.months.map((ym, i) => [String(ym), i]).slice(from).filter(([, i]) => g.net[i] != null);
  if (!ix.length) return null;
  const sum = (k) => ix.reduce((a, [, i]) => a + (g[k][i] || 0), 0);
  const nm = key === code ? regionLabel(code) : `${m.names[key] ? m.names[key][1] : regionLabel(key)} 전체`;
  return { nm, whole: key !== code, ix, net: ix.map(([, i]) => g.net[i]), in: sum("in"), out: sum("out"), sum: sum("net"), src: m.source, last: ix[ix.length - 1][0] };
}
function migSnap(code) {
  const g = migOf(code); if (!g) return null;
  return { kind: "snap", auto: `mig:${code}`, title: `인구 — ${g.nm} 순이동 (전입−전출)`, src: `${g.src} (${ymDot(g.last)}까지)`, base: base(g.last),
    text: `${g.nm} 최근 ${g.ix.length}개월 순이동 ${sgn(g.sum)}명 (전입 ${man(g.in)} · 전출 ${man(g.out)})`, chart: { name: "순이동(명)", labels: g.ix.map(([ym]) => `${ym.slice(2, 4)}.${ym.slice(4)}`), values: g.net } };
}
// 시도 사이 순이동 (최근 12개월) — od 값은 "앞 → 뒤"로 옮겨 간 순인원
function sidoFlows(code) {
  const m = S.ext.mig, r = regParts(code); if (!m || !r) return "";
  const s2 = (x) => (SIDO_SHORT[x] || x).slice(0, 2), me = s2(r.sido), mine = (x) => s2(x) === me || (["광주", "전남"].includes(me) && /전남광주/.test(x));
  const by = new Map();
  m.months.slice(-12).forEach((ym) => (m.od[String(ym)] || []).forEach(([a, b, n]) => { if (mine(b) && !mine(a)) by.set(a, (by.get(a) || 0) + n); }));
  const l = [...by].sort((a, b) => b[1] - a[1]); if (!l.length) return "";
  const nm = (x) => (/전남광주/.test(x) ? "전남광주" : SIDO_SHORT[x] || x), txt = (x) => x.map(([k, v]) => `${esc(nm(k))} ${sgn(v)}`).join(" · ");
  return `<div class="muted small">${esc(SIDO_SHORT[r.sido] || r.sido)} 전체 시도 간 순이동 (최근 12개월) — 많이 들어온 곳: ${txt(l.filter((x) => x[1] > 0).slice(0, 3)) || "없음"} / 많이 나간 곳: ${txt(l.filter((x) => x[1] < 0).slice(-3).reverse()) || "없음"}</div>`;
}

function popAuto() {
  if (!S.region) return needRegion("인구 그래프가");
  const own = ext("pop"), atlas = ext("apop");
  if (own === undefined || atlas === undefined) return `<div class="muted">인구 자료 불러오는 중…</div>`;
  const code = S.region, e = ownPop(code), a = atlas && atlas.byCode && atlas.byCode[code];
  const modes = [["pop", "① 연도별 인구"], ["dong", "② 동별 인구"], ["hh", "③ 세대수"], ["age", "④ 연령대"], ["mig", "⑤ 인구 이동"]];
  const m = S.popMode; let body = "", snap = null;
  const tiles = a ? `<div class="tiles"><div class="tile"><b>${man(a.pop)}</b><span>인구 (${ymDot(atlas.ym)})</span></div><div class="tile"><b>${man(a.hh)}</b><span>세대수</span></div></div>` : "";
  if (m === "pop" || m === "hh") {
    snap = trendSnap(code, m === "hh" ? 1 : 0);
    if (snap) body = barChart(snap.chart.labels, snap.chart.values, { zoom: true, color: m === "hh" ? "#7FB3E0" : "" }) + `<div class="sumline">💬 ${esc(snap.text)}</div><div class="muted small">자료: ${esc(snap.src)} · 해마다 12월 값${e && e.from ? ` · ${esc(e.from)}` : ""}</div>`;
    else body = tiles + (own ? `<div class="note">📥 이 지역의 연도별 자료는 아직 모으는 중이에요. <b>입지 자료 자동 수집</b>(GitHub → Actions)이 돌고 나면 나와요.</div>` : failNote("pop", "연도별 인구"));
  } else if (m === "dong") {
    snap = dongSnap(code);
    if (snap) body = `<div class="muted small">${ymDot(e.dongYm)} 기준 · 법정동별 · 인구 많은 순</div>${hbarChart(e.dong.slice(0, 40).map(([n, p, h]) => [n, p, `${man(h)}세대`]))}<div class="muted small">자료: ${esc(popSrc())}${e.dong.length > 12 ? " · 담으면 많은 순 12곳이 그래프로 들어가요" : ""}</div>`;
    else body = own ? `<div class="empty small-empty">동별 자료가 아직 없어요. 다음 자동 수집 때 받아요.</div>` : failNote("pop", "동별 인구");
  } else if (m === "age") {
    const d = ext("age"); snap = d ? ageSnap(code) : null;
    if (d === undefined) body = `<div class="muted">연령대 자료 불러오는 중…</div>`;
    else if (snap) body = barChart(snap.chart.labels, snap.chart.values, { fmt: (v) => v.toFixed(1), marks: snap.chart.cmp.values }) + `<div class="muted small"><i class="swl"></i> 파란 선 = 전국 비중 · 단위 %</div><div class="sumline">💬 ${esc(snap.text)}</div><div class="muted small">자료: ${esc(snap.src)}</div>`;
    else body = `<div class="empty small-empty">연령대 자료가 아직 없어요.<br><span class="muted">공공데이터포털에서 <a class="lnk" target="_blank" rel="noopener" href="https://www.data.go.kr/data/15108074/openapi.do">행정안전부 성별·연령별 주민등록 인구수 ↗</a>를 활용신청(무료·자동 승인)한 뒤 자동 수집이 돌면 나와요.</span></div>`;
  } else {
    const d = ext("mig"); snap = d ? migSnap(code) : null;
    if (d === undefined) body = `<div class="muted">인구 이동 자료 불러오는 중…</div>`;
    else if (snap) { const g = migOf(code); body = barChart(snap.chart.labels, snap.chart.values, { fmt: (v) => sgn(v), colors: snap.chart.values.map((v) => (v < 0 ? "#E5484D" : "#3FB37F")) }) + `<div class="sumline">💬 ${esc(snap.text)}</div>${g.whole ? `<div class="muted small">인구 이동은 시 단위로만 발표돼서 <b>${esc(g.nm)}</b> 값이에요.</div>` : ""}${sidoFlows(code)}<div class="muted small">자료: ${esc(snap.src)} — 단지 아틀라스가 모은 자료</div>`; }
    else body = d ? `<div class="empty small-empty">이 지역의 인구 이동 자료가 없어요.</div>` : failNote("mig", "인구 이동");
  }
  S.snaps.popNow = snap;
  return `<div class="panel"><div class="pills">${modes.map(([k, n]) => `<button class="pill ${m === k ? "on" : ""}" data-popm="${k}">${n}</button>`).join("")}<span class="spacer"></span>${snap ? baskBtn("popNow") : ""}</div>${body}</div>`;
}
S.snaps = {};

// ───────── 🏫 학군 ─────────
// 자료가 2016년 이름으로 돼 있어서, 새로 생긴 구는 옛 구 이름으로 찾음
const guKey = (code) => "imbo.schoolgu." + code;
const guList = (code) => { try { return JSON.parse(LS.get(guKey(code)) || "null"); } catch (e) { return null; } };
function schoolRows(code) {
  const d = S.ext.school, rp = regParts(code); if (!d || !rp) return { rows: [], old: "" };
  const pick = (list) => d.s.filter((r) => list.some(([si, gu]) => r[0] === si && r[1] === gu)).sort((a, b) => b[3] - a[3]);
  const mix = schoolMix(code);
  let rows = mix ? [] : pick([[rp.sidoS, rp.sgg]]), old = "", cut = false;
  if (!rows.length) {
    const names = oldSchoolNames(code); rows = pick(names);
    if (rows.length) {
      old = mix || names.map(([si, gu]) => (gu.includes("흥적") ? "" : `${si} ${gu}`)).filter(Boolean).join("·");
      const mine = guList(code); if (mine) { rows = rows.filter((r) => mine.includes(r[2])); cut = true; }
    }
  }
  return { rows, old, cut, mix };
}
function schoolTable(code) {
  const { rows, old, cut, mix } = schoolRows(code); if (!rows.length) return null;
  const sc = S.sc && S.sc.region === code && S.sc.near ? S.sc : null;
  return { kind: "table", auto: `school:${code}`, title: `학군 — ${regionLabel(code)} 중학교 (학업성취도 순)${old && !cut ? (mix ? ` · ${mix} 함께` : ` · 옛 ${old} 전체`) : ""}`, headers: ["학교", "학업성취도", "특목고 진학률"],
    rows: [...(sc ? sc.near.filter((n) => n.row).map((n) => [`★ ${n.name} (${sc.apt.name} ${kmTxt(n.km)})`, n.row[3] + "%", n.row[4] + "%"]) : []), ...rows.slice(0, 10).map((r) => [r[2], r[3] + "%", r[4] + "%"])], src: "아실(2016), 정리: 바람숲" };
}
function schoolAuto() {
  if (!S.region) return needRegion("중학교 학업성취도가");
  const d = ext("school");
  if (d === undefined) return `<div class="muted">학군 자료 불러오는 중…</div>`;
  if (!d) return failNote("school", "단지 아틀라스의 학군");
  const code = S.region, { rows, old, cut, mix } = schoolRows(code), sc = S.sc && S.sc.region === code ? S.sc : null;
  S.snaps.school = schoolTable(code);
  return `<div class="panel"><div class="filters"><h3 class="nomb">🏫 ${esc(regionLabel(code))} 중학교 <span class="muted">${rows.length}곳 · 학업성취도 높은 순</span></h3><span class="spacer"></span>${rows.length ? baskBtn("school") : ""}</div>
    ${old ? `<div class="note">${mix ? `원래 자료에 사하구 학교가 사상구로 적혀 있어서 ${cut ? "이 구에 있는 곳만 골랐어요." : "<b>두 구 학교</b>가 함께 나와요."}` : `자료가 2016년 것이라 새 구 이름이 없어서 ${cut ? `<b>옛 ${esc(old)}</b> 학교 가운데 이 구에 있는 곳만 골랐어요.` : `<b>옛 ${esc(old)} 전체</b> 학교를 보여줘요.`}`}
      ${cut ? `<button class="btn btn-small" id="sc-gu-all">모두 보기</button>` : mix || isSplitGu(code) ? `<button class="btn btn-small" id="sc-gu">📍 이 구에 있는 학교만 고르기</button>` : ""}</div>` : ""}
    <div class="filters"><input id="sc-apt" data-keep="sc-apt" placeholder="🏢 단지 이름 → 가장 가까운 중학교 찾기" value="${esc(sc ? sc.q : "")}"><button class="btn btn-small" id="sc-find">찾기</button></div>
    <div id="sc-out">${sc ? scOutHTML(sc) : ""}</div>
    ${rows.length ? `<div class="tablewrap"><table class="qt plain"><thead><tr><th>학교</th><th>학업성취도</th><th>특목고 진학률</th><th>응시자수</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td class="c-title">${esc(r[2])}</td><td>${r[3]}%</td><td>${r[4]}%</td><td class="muted">${r[5]}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="muted">이 지역 중학교 자료가 없어요.</div>`}
    <div class="muted small">${esc(d.note)}. 2016년 이후 생긴 학교는 자료가 없어요.</div></div>`;
}
function scOutHTML(sc) {
  if (sc.msg) return `<div class="muted">${esc(sc.msg)}</div>`;
  return `<div class="panel inner"><b>🏢 ${esc(sc.apt.name)}</b> <span class="muted">${esc(sc.apt.addr)}</span>
    <div class="list mt">${sc.near.map((n) => `<div class="item flat"><div class="ic">🏫</div><div class="main"><div class="ttl">${esc(n.name)} ${n.row ? `<span class="muted">(${n.row[3]}%, ${n.row[4]}%)</span>` : `<span class="muted">(자료없음)</span>`}</div></div><div class="side"><b>${kmTxt(n.km)}</b></div></div>`).join("") || `<div class="muted">3km 안에 중학교가 없어요.</div>`}</div>
    <div class="muted small">표기: 학교(학업성취도, 특목고 진학률) · 직선거리 · 담으면 ★ 표시로 표 맨 위에 들어가요</div></div>`;
}
async function findSchools() {
  const q = $("sc-apt").value.trim(); if (!q) return;
  forget("sc-apt");
  const code = S.region; let sc;
  try {
    const a = await findApt(q);
    if (!a) sc = { q, region: code, msg: `"${q}"을(를) 찾지 못했어요.` };
    else {
      const list = await new Promise((ok) => new (K().services.Places)().categorySearch("SC4", (res, st) => ok(okStatus(st) ? res : []), { location: new (K().LatLng)(a.lat, a.lng), radius: 3000, sort: K().services.SortBy.DISTANCE }));
      const d = S.ext.school, si = Object.entries(SIDO_SHORT).find(([full, s]) => a.addr.startsWith(full) || a.addr.startsWith(s));
      const rowOf = (p) => {   // 같은 시도에서 이름이 같은 학교. 여럿이면 주소의 시군구 이름까지 맞는 곳
        const c = d ? d.s.filter((r) => r[2] === p.place_name && (!si || r[0] === si[1])) : [], ad = String(p.address_name || p.road_address_name || "");
        return c.length < 2 ? c[0] : c.find((r) => r[1].split(" ").every((x) => ad.includes(x)));
      };
      sc = { q, region: code, apt: a, near: list.filter((p) => /중학교$/.test(p.place_name)).slice(0, 3).map((p) => ({ name: p.place_name, km: +p.distance / 1000, row: rowOf(p) })) };
    }
  } catch (e) { sc = { q, region: code, msg: e.message }; }
  S.sc = sc; UI.render();
}
// 화성·인천의 새 구: 카카오 지도에서 학교 자리를 찾아 이 구에 있는 곳만 남김 (한 번 고르면 이 기기에 기억)
async function pickGu(btn) {
  const code = S.region, { rows } = schoolRows(code), mine = []; let miss = 0;
  btn.disabled = true;
  try {
    await loadKakao();
    for (let i = 0; i < rows.length; i++) {
      btn.textContent = `📍 찾는 중 ${i + 1}/${rows.length}`;
      const r = rows[i], p = await new Promise((ok) => new (K().services.Places)().keywordSearch(`${r[1]} ${r[2]}`, (res, st) => ok(okStatus(st) ? res.find((x) => x.place_name === r[2]) || null : null)));
      const at = p && (await regionAt(+p.y, +p.x));
      if (!at) miss++; else if (at.code === code) mine.push(r[2]);
    }
    if (!mine.length) { toast("이 구에 있는 학교를 찾지 못했어요", true); return; }
    LS.set(guKey(code), JSON.stringify(mine)); toast(`🏫 ${mine.length}곳을 골랐어요${miss ? ` (자리를 못 찾은 학교 ${miss}곳은 뺐어요)` : ""}`);
  } catch (e) { toast(e.message, true); }
  finally { UI.render(); }
}

// ───────── 🏗 공급 ─────────
const isRent = (i) => /임대|행복주택/.test(i.nm);
const supItems = (code) => (S.ext.supply ? S.ext.supply.items.filter((i) => i.c === code && (S.supRent || !isRent(i))) : []);
function supOf(code) {
  const Y = new Date().getFullYear(), ys = Array.from({ length: 7 }, (_, i) => Y - 3 + i), items = supItems(code);
  const sums = ys.map((y) => items.filter((i) => Math.floor(i.mv / 100) === y).reduce((a, i) => a + (i.hh || 0), 0));
  const p = latestPop(code), now = Y * 100 + new Date().getMonth() + 1;
  return { Y, ys, sums, need: p ? Math.round(p * 0.005) : 0, up: items.filter((i) => i.mv >= now).sort((a, b) => a.mv - b.mv) };
}
const supSrc = () => `청약홈 분양 정보 (단지 아틀라스, ${String(S.ext.supply.asOf || "").slice(0, 10)})`;
function supplySnap(code) {
  if (!S.ext.supply) return null;
  const { ys, sums, need: nd } = supOf(code);
  return { kind: "snap", auto: `supply:${code}`, title: `공급 — ${regionLabel(code)} 입주 물량`, src: supSrc(), base: String(S.ext.supply.asOf || "").slice(0, 7),
    text: `${regionLabel(code)} 입주 물량 ${ys.map((y, i) => `${y} ${sums[i].toLocaleString()}`).join(" · ")}세대${nd ? ` (적정 수요 약 ${nd.toLocaleString()}세대/년)` : ""}${S.supRent ? " · 임대 포함" : ""}`, chart: { name: "입주 세대수", labels: ys.map(String), values: sums, ref: nd } };
}
function upcomingTable(code) {
  if (!S.ext.supply) return null;
  const { up } = supOf(code); if (!up.length) return null;
  return { kind: "table", auto: `upcoming:${code}`, title: `공급 — ${regionLabel(code)} 앞으로 입주할 단지`, headers: ["단지", "입주", "세대수", "주소"], rows: up.slice(0, 40).map((i) => [i.nm, ymDot(i.mv), (i.hh || 0).toLocaleString(), i.ad || ""]), src: supSrc(), base: String(S.ext.supply.asOf || "").slice(0, 7) };
}
function supplyAuto() {
  if (!S.region) return needRegion("공급 물량이");
  const d = ext("supply"), own = ext("pop"), atlas = ext("apop");
  if (d === undefined || own === undefined || atlas === undefined) return `<div class="muted">공급 자료 불러오는 중… (조금 커서 몇 초 걸려요)</div>`;
  if (!d) return failNote("supply", "단지 아틀라스의 공급");
  const code = S.region, { Y, ys, sums, need: nd, up } = supOf(code);
  S.snaps.supply = supplySnap(code); S.snaps.upcoming = upcomingTable(code);
  return `<div class="panel"><div class="filters"><h3 class="nomb">🏗 ${esc(regionLabel(code))} 연도별 입주 물량</h3><span class="spacer"></span>
      <label class="chk small"><input type="checkbox" id="sup-rent" ${S.supRent ? "checked" : ""}> 임대 포함</label>${baskBtn("supply")}</div>
    ${barChart(ys.map(String), sums, { fmt: (v) => v.toLocaleString(), ref: nd, refLabel: nd ? `적정 수요 ${nd.toLocaleString()} (인구×0.5%)` : "", colors: ys.map((y) => (y < Y ? "#5f7f74" : y === Y ? "#D9B56C" : "#F0A04B")) })}
    <div class="sumline">💬 ${esc(S.snaps.supply.text)}</div>
    <div class="filters mt"><h3 class="nomb">앞으로 입주 <span class="muted">${up.length}곳</span></h3><span class="spacer"></span>${up.length ? baskBtn("upcoming") : ""}</div>
    ${up.length ? `<div class="tablewrap"><table class="qt plain"><thead><tr><th>단지</th><th>입주</th><th>세대수</th><th>주소</th></tr></thead><tbody>
      ${up.slice(0, 40).map((i) => `<tr><td class="c-title">${/^https?:/.test(i.url || "") ? `<a class="lnk" target="_blank" rel="noopener" href="${esc(i.url)}">${esc(i.nm)} ↗</a>` : esc(i.nm)}</td><td>${ymDot(i.mv)}</td><td>${(i.hh || 0).toLocaleString()}</td><td class="muted">${esc(i.ad || "")}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="muted">예정된 입주가 없어요.</div>`}
    <div class="muted small">자료: 청약홈 분양 정보 (단지 아틀라스 자동 수집, ${esc(d.asOf)}) · 분양 공고가 난 단지만 들어 있어요.</div></div>`;
}

// ───────── 🏢 직장 ─────────
function jobTable(code, n = 15) {
  const d = S.ext.jobs, e = d && d.byCode && d.byCode[code]; if (!e || !e.top.length) return null;
  return { kind: "table", auto: `job:${code}`, title: `직장 — ${regionLabel(code)} 큰 사업장 TOP${Math.min(n, e.top.length)}`, headers: ["사업장", "직원 수", "추정 월급(만원)", "업종", "동네"], base: base(d.ym),
    rows: e.top.slice(0, n).map((t) => [t[0], t[1].toLocaleString(), t[2] ? String(t[2]) : "", t[3], t[4]]), src: `${d.source} (${ymDot(d.ym)} 기준)` };
}
function jobAuto() {
  const d = S.region ? ext("jobs") : null, e = d && d.byCode && d.byCode[S.region];
  const hand = isOwner() ? `<details class="hist" data-d="jobfile"><summary>📂 자동으로 안 받아질 때 — 파일을 직접 넣기</summary><div class="hitem">
      ① <a class="lnk" target="_blank" rel="noopener" href="https://www.data.go.kr/data/15083277/fileData.do">국민연금 가입 사업장 내역 받기 ↗</a> (로그인 없이 [다운로드])<br>
      ② 받은 <b>.csv</b> 파일을 그대로 넣기 <label class="btn btn-small">파일 고르기<input type="file" id="job-file" accept=".csv" hidden></label> <span id="job-msg" class="muted small"></span><br>
      <span class="muted small">파일은 어디에도 올리지 않고 이 PC에서 읽어서, 정리한 목록만 이 브라우저에 보관해요.</span></div></details>` : "";
  const up = `${hand}<div class="muted small">다른 직장 자료(전국사업체조사 등)는 📤 엑셀 올리기로 올려 쓰세요.</div>`;
  if (!S.region) return needRegion("큰 사업장 목록이");
  if (d === undefined) return `<div class="muted">직장 자료 불러오는 중…</div>`;
  if (!e) return `<div class="note">🏢 ${d ? "이 지역의 직장 자료가 없어요." : `큰 사업장 자료가 아직 없어요. GitHub → Actions → <b>입지 자료 자동 수집</b>을 한 번 실행하면 나와요.${S.extWhy.jobs === "net" ? ` <button class="btn btn-small" data-extretry="jobs">↻ 다시 받기</button>` : ""}`}</div>${up}`;
  S.snaps.job = jobTable(S.region);
  return `<div class="panel"><div class="filters"><h3 class="nomb">🏢 ${esc(regionLabel(S.region))} 큰 사업장 <span class="muted">직원 많은 순</span></h3><span class="spacer"></span>${baskBtn("job")}</div>
    <div class="tiles"><div class="tile"><b>${man(e.emp)}</b><span>국민연금 가입 직원</span></div><div class="tile"><b>${e.n.toLocaleString()}</b><span>사업장 (3인 이상)</span></div><div class="tile"><b>${e.inc ? e.inc.toLocaleString() : "-"}<small>만원</small></b><span>추정 평균 월급</span></div></div>
    <div class="xwrap" data-sk="job"><table class="xt"><thead><tr><th>순위</th><th>사업장</th><th>직원 수</th><th>추정 월급(만원)</th><th>업종</th><th>동네</th></tr></thead><tbody>
      ${e.top.map((t, i) => `<tr><td class="num">${i + 1}</td><td><b>${esc(t[0])}</b></td><td class="num">${t[1].toLocaleString()}</td><td class="num">${t[2] || ""}</td><td>${esc(t[3])}</td><td>${esc(t[4])}</td></tr>`).join("")}</tbody></table></div>
    <div class="muted small">자료: ${esc(d.source)} (${ymDot(d.ym)} 기준${d.mine ? " · 이 PC에 직접 넣은 파일" : ""}) · 담으면 앞의 15곳이 들어가요.<br>본사 주소로 신고한 회사는 전국 직원이 본사 한 곳에 잡혀요. 추정 월급은 낸 보험료로 거꾸로 계산한 값이라, 보험료 상한${d.cap ? `(월 ${esc(String(d.cap))}만원)` : ""}을 넘는 월급은 실제보다 낮게 나와요.</div>${up}</div>`;
}
async function putJobFile(file) {
  const say = (t) => { const m = $("job-msg"); if (m) m.textContent = t; };
  try {
    say("읽는 중…"); await need("pop");
    const d = await readJobFile(file, (c) => (ownPop(c) || {}).dong, (p) => say(`읽는 중… ${Math.round(p * 100)}%`));
    await putLocal("jobs", d); S.ext.jobs = d; delete S.extWhy.jobs;
    toast(`🏢 사업장 ${d.count.toLocaleString()}곳을 정리했어요 (${ymDot(d.ym)} 기준)`); UI.render();
  } catch (e) { say(""); toast(e.message, true); }
}

// ───────── 🚇 교통 ─────────
function trafficAuto() {
  const t = S.tr;
  return `<div class="panel"><h3>🚇 단지 → 강남역</h3>
    <div class="filters"><input id="tr-apt" data-keep="tr-apt" placeholder="🏢 단지 이름 (예: 관악성원)" value="${esc(t ? t.q : "")}"><button class="btn btn-small" id="tr-find">찾기</button></div>
    <div id="tr-out">${t ? trOutHTML(t) : ""}</div>
    <div class="muted small">서울·경기·인천 단지는 대중교통 시간을 자동 계산해요 (카카오 무료 한도 하루 900건, 단지 아틀라스와 합산). 결과는 저장하지 않아요.</div></div>`;
}
function trOutHTML(t) {
  if (t.msg && !t.apt) return `<div class="muted">${esc(t.msg)}</div>`;
  if (!t.apt) return `<div class="muted">찾는 중…</div>`;
  const a = t.apt, km = haversine(a.lat, a.lng, GANGNAM.lat, GANGNAM.lng);
  const ok = /^(서울|경기|인천)/.test(a.addr);
  const link = `https://map.kakao.com/?sName=${encodeURIComponent(a.name)}&eName=${encodeURIComponent("강남역 2호선")}`;
  let res = "";
  if (t.res) res = `<div class="big">🚇 강남역 <b>${t.res.min}분</b> (환승 ${t.res.tr ?? "?"}회)</div><div class="muted">${esc(t.res.parts.join(" → "))}</div>`;
  else if (t.busy) res = `<div class="muted">계산 중…</div>`;
  else if (t.msg) res = `<div class="muted">${esc(t.msg)}</div>`;
  return `<div class="panel inner"><b>🏢 ${esc(a.name)}</b> <span class="muted">${esc(a.addr)}</span>
    <div class="row wrap"><span class="chip">📏 강남역까지 직선 ${kmTxt(km)}</span>
      ${ok && isOwner() && !t.res ? `<button class="btn btn-small" id="tr-calc" ${t.busy ? "disabled" : ""}>🚇 대중교통 시간 계산</button>` : ""}
      <a class="btn btn-small" target="_blank" rel="noopener" href="${link}">카카오맵 길찾기 ↗</a>
      ${t.res ? baskBtn("traffic") : ""}</div>
    ${res}${!ok ? `<div class="muted small">서울·경기·인천 밖 단지는 길찾기로 확인해 주세요.</div>` : ""}</div>`;
}
async function kakaoUsageReserve() {
  const ref = F.doc(db, "users", S.user.uid, "autosync", "kakaoUsage");
  const day = todayKST();
  return F.runTransaction(db, async (tx) => {
    const s = await tx.get(ref), d = s.exists() ? s.data() : {};
    const n = d.day === day ? (+d.n || 0) : 0;
    if (n >= 900) return { ok: false, n };
    tx.set(ref, { day, n: n + 1, at: new Date().toISOString() });
    return { ok: true, n: n + 1 };
  });
}
function parseRoute(j) {
  const P = (o) => (o && typeof o.properties === "object" && o.properties ? o.properties : o || {});
  const routes = j && Array.isArray(j.routes) ? j.routes : [];
  const list = routes.map((rt) => {
    const rp = P(rt), steps = Array.isArray(rt.steps) ? rt.steps : Array.isArray(rp.steps) ? rp.steps : [];
    const parts = [];
    steps.forEach((s) => {
      const sp = P(s), ty = sp.type;
      if (ty !== "SUBWAY" && ty !== "BUS") return;
      const vs = Array.isArray(sp.vehicles) ? sp.vehicles : Array.isArray(s.vehicles) ? s.vehicles : [];
      const names = [...new Set(vs.map((v) => (v && v.name ? String(v.name) : "")).filter(Boolean))];
      parts.push(ty === "SUBWAY" ? names.join("/") || "지하철" : `버스 ${names.join("/")}`.trim());
    });
    return { sec: +rp.totalTime || 0, min: Math.round((+rp.totalTime || 0) / 60), tr: typeof rp.transfers === "number" ? rp.transfers : null, parts };
  }).filter((s) => s.sec > 0).sort((a, b) => a.sec - b.sec || (a.tr ?? 99) - (b.tr ?? 99));
  return list[0] || null;
}
async function trCalc() {
  const t = S.tr; if (!t || !t.apt || t.busy) return;
  t.busy = true; t.msg = ""; UI.render();
  try {
    const rs = await kakaoUsageReserve().catch(() => ({ ok: true }));
    if (!rs.ok) { t.msg = "오늘 카카오 호출 한도(900건)에 도달했어요. 내일 다시 해 주세요."; return; }
    const r = await fetch(`https://kakao-route.lds1414.workers.dev/route?start_x=${t.apt.lng}&start_y=${t.apt.lat}&end_x=${GANGNAM.lng}&end_y=${GANGNAM.lat}`);
    const j = await r.json().catch(() => null);
    if (r.status === 403) t.msg = "이 주소에서는 계산할 수 없어요 (중계 서버 허용 주소 확인 필요).";
    else if (r.status !== 200 || !j) t.msg = `계산하지 못했어요 (응답 ${r.status}).`;
    else { t.res = parseRoute(j); if (!t.res) t.msg = "대중교통 경로를 찾지 못했어요."; }
  } catch (e) { t.msg = "중계 서버에 연결하지 못했어요."; }
  finally { t.busy = false; UI.soft(); }
}
async function trFind() {
  const q = $("tr-apt").value.trim(); if (!q) return;
  forget("tr-apt"); S.tr = { q, busy: false }; UI.render();
  try { const a = await findApt(q); S.tr = a ? { q, apt: a } : { q, msg: `"${q}"을(를) 찾지 못했어요.` }; } catch (e) { S.tr = { q, msg: e.message }; }
  UI.soft();
}
function trafficSnap() {
  const t = S.tr; if (!t || !t.res) return null;
  const a = t.apt, km = haversine(a.lat, a.lng, GANGNAM.lat, GANGNAM.lng);
  return { kind: "snap", auto: `traffic:${a.name}`, title: `교통 — ${a.name}`, text: `${a.name} → 강남역 대중교통 ${t.res.min}분 (환승 ${t.res.tr ?? "?"}회, ${t.res.parts.join("→")}) · 직선 ${kmTxt(km)}`, src: `카카오 대중교통 길찾기 (${todayKST()})`, base: todayKST().slice(0, 7) };
}

// ───────── 🌳 환경 ─────────
const BRANDS = ["이마트", "홈플러스", "롯데마트", "코스트코", "트레이더스", "하나로마트"];
const NOT_BIG = /이마트24|에브리데이|익스프레스|노브랜드/;
const ENV_KINDS = { mart: ["🛒", "대형마트"], hosp: ["🏥", "종합병원"], sb: ["☕", "스타벅스"] };
const isMart = (name) => BRANDS.some((b) => name.includes(b)) && !NOT_BIG.test(name);
const brandOn = (name) => BRANDS.some((b) => S.envBrands[b] && name.includes(b));
function envAuto() {
  if (!S.envBrands) S.envBrands = Object.fromEntries(BRANDS.map((b) => [b, true]));
  const on = S.envOn, ev = S.env; ext("hosp");
  const chk = (k) => `<label class="chk"><input type="checkbox" data-envon="${k}" ${on[k] ? "checked" : ""}> ${ENV_KINDS[k].join(" ")}</label>`;
  return `<div class="panel"><div class="filters">${chk("mart")}
      <details class="brands" data-d="brands"><summary>브랜드 ▾</summary>${BRANDS.map((b) => `<label class="chk small"><input type="checkbox" data-brand="${b}" ${S.envBrands[b] ? "checked" : ""}> ${b}</label>`).join("")}</details>
      ${chk("hosp")}${chk("sb")}<span class="muted small" id="env-msg"></span></div>
    <div id="emap" class="hmap"><div class="muted" style="padding:20px">지도 불러오는 중…</div></div>
    <div class="filters"><input id="env-apt" data-keep="env-apt" placeholder="🏢 단지 이름 → 주변 개수·거리" value="${esc(ev ? ev.q : "")}">
      <select id="env-r" data-keep="env-r">${[500, 1000, 2000].map((r) => `<option value="${r}" ${(ev ? ev.r : 1000) === r ? "selected" : ""}>반경 ${r >= 1000 ? r / 1000 + "km" : r + "m"}</option>`).join("")}</select>
      <button class="btn btn-small" id="env-find">찾기</button></div>
    <div id="env-out">${ev && ev.out ? ev.out : ""}</div>
    <div class="muted small">🏥 상급종합(빨강)·종합병원(주황)은 건강보험심사평가원 자료${S.ext.hosp ? "" : " (자료 수집 전이라 지금은 카카오 검색으로 대신)"} · 🛒☕는 카카오 장소 검색. 지도를 확대하면(동 단위) 보여요. 아이콘을 누르면 이름이 보여요.</div></div>`;
}
function kSearch(kind, opt) {
  const ps = new (K().services.Places)();
  return new Promise((ok) => {
    const all = [];
    const cb = (res, st, pg) => {
      if (okStatus(st)) all.push(...res);
      if (okStatus(st) && pg && pg.hasNextPage && pg.current < 3) pg.nextPage(); else ok(all);
    };
    if (kind === "mart") ps.categorySearch("MT1", cb, opt);
    else if (kind === "hosp") ps.categorySearch("HP8", cb, opt);
    else ps.keywordSearch("스타벅스", cb, opt);
  });
}
const pickKind = (kind, list) => (kind === "mart" ? list.filter((p) => isMart(p.place_name))
  : kind === "sb" ? list.filter((p) => p.place_name.startsWith("스타벅스"))
    : list.filter((p) => /종합병원|대학병원/.test(p.category_name)).map((p) => ({ ...p, hk: /대학병원/.test(p.category_name) ? "상급" : "종합" })));
// 지도는 한 번만 만들고, 화면을 다시 그려도 그대로 옮겨 붙임 (끄고 켤 때 다시 찾지 않게)
let EM = null;
async function initEnvMap() {
  let el = $("emap"); if (!el) return;
  if (EM) {
    const c = EM.map.getCenter();
    el.replaceWith(EM.el); EM.map.relayout(); EM.map.setCenter(c); syncEnv(); return;
  }
  try { await loadKakao(); } catch (e) { if ($("emap")) $("emap").innerHTML = `<div class="bad" style="padding:20px">${esc(e.message)}</div>`; return; }
  el = $("emap"); if (!el || EM) return;
  el.innerHTML = "";
  const map = new (K().Map)(el, { center: new (K().LatLng)(37.3943, 126.9568), level: 5 });
  EM = { el, map, pins: new Map(), tiles: new Set(), marks: [], region: null, apt: null };
  K().event.addListener(map, "idle", drawEnv);
  syncEnv(); drawEnv();
}
function syncEnv() {
  const { map } = EM;
  EM.pins.forEach((p) => { const on = S.envOn[p.kind] && (p.kind !== "mart" || brandOn(p.name)); if (on !== p.on) { p.on = on; p.ov.setMap(on ? map : null); } });
  const a = S.env && S.env.apt, key = a ? `${a.lat},${a.lng},${S.env.r}` : "";
  if (key !== EM.apt) {
    EM.apt = key; EM.marks.forEach((m) => m.setMap(null)); EM.marks = [];
    if (a) {
      const pos = new (K().LatLng)(a.lat, a.lng);
      EM.marks.push(new (K().CustomOverlay)({ map, position: pos, content: `<div class="aptpin">🏢 ${esc(a.name)}</div>`, yAnchor: 1.4 }),
        new (K().Circle)({ map, center: pos, radius: S.env.r, strokeWeight: 1.5, strokeColor: "#D9B56C", strokeOpacity: .9, fillColor: "#D9B56C", fillOpacity: .07 }));
      map.setCenter(pos); EM.region = S.region; return;
    }
  }
  if (S.region !== EM.region) { EM.region = S.region; if (S.region) centerOn(map, regionFull(S.region).replace(/^\S+ /, "")); }
  else drawEnv();
}
function addPin(kind, id, name, lat, lng, sub) {
  const key = kind + "|" + id; if (EM.pins.has(key)) return;
  const d = document.createElement("div");
  d.className = `epin ${kind}${sub === "상급" ? " top" : ""}`;
  d.innerHTML = `<b>${ENV_KINDS[kind][0]}</b><span>${esc(name)}${sub ? ` <i>${esc(sub)}</i>` : ""}</span>`;
  d.onclick = (e) => { e.stopPropagation(); d.classList.toggle("open"); };
  const on = S.envOn[kind] && (kind !== "mart" || brandOn(name));
  const ov = new (K().CustomOverlay)({ position: new (K().LatLng)(lat, lng), content: d, yAnchor: 0.5, zIndex: kind === "hosp" ? 3 : 2 });
  if (on) ov.setMap(EM.map);
  EM.pins.set(key, { kind, name, ov, on });
}
async function drawEnv() {
  if (!EM || !document.body.contains(EM.el)) return;
  const map = EM.map, lv = map.getLevel(), b = map.getBounds(), msg = $("env-msg"), LL = K().LatLng;
  const hosp = S.ext.hosp && S.ext.hosp.items;
  if (hosp) hosp.forEach(([n, k, la, ln]) => { if (b.contain(new LL(la, ln))) addPin("hosp", n, n, la, ln, k); });   // 넓게 봐도 표시
  if (lv > 6) { if (msg) msg.textContent = "🔎 더 확대하면 대형마트·스타벅스가 보여요"; return; }
  if (msg) msg.textContent = "";
  const sw = b.getSouthWest(), ne = b.getNorthEast(), T = 0.02;
  for (let la = Math.floor(sw.getLat() / T) * T; la < ne.getLat(); la += T) for (let ln = Math.floor(sw.getLng() / T) * T; ln < ne.getLng(); ln += T) {
    for (const kind of ["mart", "sb", ...(hosp ? [] : ["hosp"])]) {
      const tk = `${kind}|${la.toFixed(2)},${ln.toFixed(2)}`;
      if (!S.envOn[kind] || EM.tiles.has(tk)) continue;
      EM.tiles.add(tk);
      const res = pickKind(kind, await kSearch(kind, { bounds: new (K().LatLngBounds)(new LL(la, ln), new LL(la + T, ln + T)) }));
      res.forEach((p) => addPin(kind, p.id, p.place_name, +p.y, +p.x, p.hk));
    }
  }
}
async function envFind() {
  const q = $("env-apt").value.trim(); if (!q) return;
  const r = +$("env-r").value;
  forget("env-apt", "env-r");
  S.env = { q, r, out: `<div class="muted">찾는 중…</div>` }; S.snaps.env = null; UI.render();
  try {
    const a = await findApt(q);
    if (!a) { S.env.out = `<div class="muted">"${esc(q)}"을(를) 찾지 못했어요.</div>`; UI.soft(); return; }
    const loc = { location: new (K().LatLng)(a.lat, a.lng), radius: Math.max(5000, r), sort: K().services.SortBy.DISTANCE };
    const hosp = await need("hosp"), rows = [];
    for (const kind of ["mart", "hosp", "sb"]) {
      let list;
      if (kind === "hosp" && hosp && hosp.items) {
        list = hosp.items.map(([n, k, la, ln]) => ({ place_name: n, hk: k, distance: haversine(a.lat, a.lng, la, ln) * 1000 })).sort((x, y) => x.distance - y.distance);
      } else list = pickKind(kind, await kSearch(kind, loc)).filter((p) => kind !== "mart" || brandOn(p.place_name)).map((p) => ({ ...p, distance: +p.distance }));
      const inR = list.filter((p) => p.distance <= r);
      rows.push({ kind, n: inR.length, more: kind !== "hosp" && list.length >= 15 && inR.length === list.length, near: list[0] });
    }
    const rl = r >= 1000 ? r / 1000 + "km" : r + "m";
    const text = rows.map((x) => `${ENV_KINDS[x.kind][1]} ${x.n}${x.more ? "+" : ""}곳${x.near ? ` (가장 가까운 곳 ${kmTxt(x.near.distance / 1000)})` : ""}`).join(" · ");
    S.snaps.env = { kind: "snap", auto: `env:${a.name}`, title: `환경 — ${a.name}`, text: `${a.name} 반경 ${rl}: ${text}`, src: `카카오 장소 검색 · 건강보험심사평가원 (${todayKST()})`, base: todayKST().slice(0, 7) };
    S.env = { q, r, apt: a, out: `<div class="panel inner"><b>🏢 ${esc(a.name)}</b> <span class="muted">${esc(a.addr)} · 반경 ${rl}</span>
      <div class="list mt">${rows.map((x) => `<div class="item flat"><div class="ic">${ENV_KINDS[x.kind][0]}</div><div class="main"><div class="ttl">${ENV_KINDS[x.kind][1]} <b>${x.n}${x.more ? "+" : ""}곳</b></div>
        ${x.near ? `<div class="sn">가장 가까운 곳: ${esc(x.near.place_name)}${x.near.hk ? ` (${esc(x.near.hk)})` : ""}</div>` : `<div class="sn">5km 안에 없음</div>`}</div>
        <div class="side">${x.near ? `<b>${kmTxt(x.near.distance / 1000)}</b>` : ""}</div></div>`).join("")}</div>
      <div class="row">${baskBtn("env")}</div></div>` };
  } catch (e) { S.env.out = `<div class="bad">${esc(e.message)}</div>`; }
  UI.soft();
}

// ───────── 이벤트 · 담기 ─────────
export function snapFor(kind) { return kind === "traffic" ? trafficSnap() : S.snaps[kind] || null; }
const HINT = { popNow: "pop", upcoming: "supply" };
export function bindAuto() {
  const c = $("content");
  c.querySelectorAll("[data-extretry]").forEach((b) => b.onclick = () => { const n = b.dataset.extretry; delete S.ext[n]; delete S.extWhy[n]; UI.render(); });
  c.querySelectorAll("[data-popm]").forEach((b) => b.onclick = () => { S.popMode = b.dataset.popm; UI.render(); });
  const sr = $("sup-rent"); if (sr) sr.onchange = () => { S.supRent = sr.checked; UI.render(); };
  const find = (btn, input, fn) => { const b = $(btn), i = $(input); if (!b) return; b.onclick = () => busy(b, "찾는 중…", fn); i.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { i.blur(); b.click(); } }; };
  find("tr-find", "tr-apt", trFind); find("sc-find", "sc-apt", findSchools); find("env-find", "env-apt", envFind);
  const tc = $("tr-calc"); if (tc) tc.onclick = trCalc;
  const jf = $("job-file"); if (jf) jf.onchange = () => { const f = jf.files[0]; jf.value = ""; if (f) putJobFile(f); };
  const gu = $("sc-gu"); if (gu) gu.onclick = () => pickGu(gu);
  const ga = $("sc-gu-all"); if (ga) ga.onclick = () => { LS.del(guKey(S.region)); UI.render(); };
  if ($("emap")) {
    c.querySelectorAll("[data-envon]").forEach((cb) => cb.onchange = () => { S.envOn[cb.dataset.envon] = cb.checked; if (EM) syncEnv(); });
    c.querySelectorAll("[data-brand]").forEach((cb) => cb.onchange = () => { S.envBrands[cb.dataset.brand] = cb.checked; if (EM) syncEnv(); });
    initEnvMap();
  }
  c.querySelectorAll("[data-basket]").forEach((b) => b.onclick = () => {
    const it = snapFor(b.dataset.basket);
    if (!it) return toast("먼저 자료를 화면에 띄워 주세요", true);
    UI.openBasket(it, HINT[b.dataset.basket] || b.dataset.basket);
  });
}

// ⚡ 이 지역 자료 한 번에 담기 — 만들 수 있는 것을 모두 만들어 봄
export const GATHER = [
  ["pop", "👥 연도별 인구 그래프", "pop", ["pop"], (c) => trendSnap(c, 0), true],
  ["hh", "🏠 세대수 그래프", "pop", ["pop"], (c) => trendSnap(c, 1), false],
  ["dong", "🏘 동별 인구 그래프", "pop", ["pop"], dongSnap, true],
  ["age", "🎂 연령대 비중 그래프", "pop", ["age"], ageSnap, true],
  ["mig", "🚚 인구 이동 그래프", "pop", ["mig"], migSnap, true],
  ["job", "🏢 큰 사업장 TOP15 표", "job", ["jobs"], (c) => jobTable(c), true],
  ["school", "🏫 중학교 학업성취도 표", "school", ["school"], schoolTable, true],
  ["supply", "🏗 연도별 입주 물량 그래프", "supply", ["pop", "apop", "supply"], supplySnap, true],
  ["upcoming", "📋 앞으로 입주할 단지 표", "supply", ["supply"], upcomingTable, true]
];
// keys: 그 자료만 만들 때 (필요한 파일만 받아서 빠름)
export async function gather(code, keys = null) {
  const list = GATHER.filter((g) => !keys || keys.includes(g[0]));
  await Promise.all([...new Set(list.flatMap((g) => g[3]))].map(need));
  return list.map(([key, label, hint, , make, on]) => { let item = null; try { item = make(code); } catch (e) { console.warn(e); } return { key, label, hint, item, on }; });
}
