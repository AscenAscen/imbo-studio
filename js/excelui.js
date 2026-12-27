// 📊 엑셀 자료 — 표 보기 · 찾기 · 올리기 창 · 정보 수정
import { db, F } from "./fb.js";
import { regionLabel, kinCodes } from "./regions.js";
import { parseQuery, highlight, esc, norm } from "./search.js";
import { downloadExcel } from "./backup.js";
import * as X from "./excel.js";
import { $, S, UI, LS, isOwner, liveCards, LOCS, openModal, closeModal, bindClose, toast, errText, busy, markDirty, drawPart, savedMsg } from "./core.js";
import { regionSelect, chips, saveCard, updateCard, inRegion } from "./cards.js";
import { defaultSec } from "./report.js";

const rowNormCache = new WeakMap();
function rowNorm(r) {
  let n = rowNormCache.get(r);
  if (n === undefined) { n = norm(r.slice(2).join(" ")); rowNormCache.set(r, n); }
  return n;
}
const rowMatch = (r, terms) => terms.every((vs) => vs.some((v) => rowNorm(r).includes(v)));
const numOf = (v) => { const n = parseFloat(String(v).replace(/[,%\s원명개]/g, "")); return Number.isFinite(n) && /\d/.test(String(v)) && !/^\d{4}[-.\/]\d/.test(String(v)) ? n : null; };

const xErr = new Map();   // 불러오기 실패한 자료 → 다시 받기 단추를 보여 줌 (끝없이 다시 부르지 않게)
function ensureRows(id) {
  const card = S.cards.get(id);
  if (!card || S.xdata.has(id) || S.xLoading.has(id) || xErr.has(id)) return;
  S.xLoading.add(id);
  X.loadRows(card, isOwner())
    .then((d) => { S.xdata.set(id, d); })
    .catch((e) => { xErr.set(id, errText(e)); })
    .finally(() => { S.xLoading.delete(id); UI.soft(); });
}
function loadAllX() {
  if (S.xAll) return;
  S.xAll = "loading";
  X.loadAllRows(isOwner(), (id) => S.cards.get(id))
    .then((m) => { m.forEach((v, k) => S.xdata.set(k, v)); S.xAll = true; })
    .catch((e) => { S.xAll = "err"; toast("엑셀 내용을 불러오지 못했어요: " + errText(e), true); })
    .finally(UI.soft);
}
const okRegion = (c) => (S.region ? inRegion({ regions: c.regions || [] }) : false);

function filteredRows(c) {
  const t = S.xt;
  let rows = (S.xdata.get(c.id) || [])[t.sheet] || [];
  if (t.regionOnly && S.region) { const kin = kinCodes(S.region); rows = rows.filter((r) => kin.includes(r[0])); }
  const terms = t.q.trim() ? parseQuery(t.q, S.synonyms) : null;
  if (terms) rows = rows.filter((r) => rowMatch(r, terms));
  if (t.sort >= 0) {
    const i = t.sort + 2;
    rows = [...rows].sort((a, b) => {
      const x = numOf(a[i]), y = numOf(b[i]);
      const d = x != null && y != null ? x - y : x != null ? -t.dir : y != null ? t.dir : String(a[i]).localeCompare(String(b[i]), "ko");
      return d * t.dir;
    });
  }
  return { rows, terms };
}

export function viewExcel(id) {
  const c = S.cards.get(id);
  if (!c) return `<div class="empty">${S.loaded.cards ? "자료를 찾을 수 없어요." : "불러오는 중…"}</div>`;
  if (S.xt.id !== id) S.xt = { id, sheet: 0, q: "", sort: -1, dir: 1, page: 0, regionOnly: okRegion(c) };
  const t = S.xt;
  const sheets = c.sheets || [];
  const sh = sheets[t.sheet] || sheets[0] || { headers: [], rowCount: 0 };
  const head = `
    <div class="head"><h2>📊 ${esc(c.title)}${c.private ? " 🔒" : ""}</h2>
      <div class="btns">
        <button class="btn btn-small" id="x-back">← 뒤로</button>
        ${isOwner() ? `<button class="btn btn-small" id="x-meta">✏ 정보 수정</button><button class="btn btn-small" id="x-replace">🔄 새 버전 올리기</button>${c.deleted ? "" : `<button class="btn btn-small danger" id="x-del">🗑</button>`}` : ""}
      </div></div>
    ${c.deleted ? `<div class="warn">🗑 휴지통에 있는 자료예요.</div>` : ""}
    <div class="meta xmeta">${chips(c)}<span class="chip chip-f">📄 ${esc(c.fileName || "")}</span></div>
    ${c.body ? `<p class="muted">${esc(c.body)}</p>` : ""}`;
  const data = S.xdata.get(id);
  if (!data) {
    ensureRows(id);
    return head + (xErr.has(id) ? `<div class="empty">표를 불러오지 못했어요: ${esc(xErr.get(id))}<br><button class="btn btn-small mt" id="x-retry">↻ 다시 받기</button></div>` : `<div class="empty">표를 불러오는 중…</div>`);
  }
  if (!(data[t.sheet] || []).length && sh.rowCount) {
    return head + `<div class="empty">표 내용이 비어 있어요.<br><span class="muted">백업에서 되살린 자료라면 원본 엑셀을 🔄 새 버전 올리기로 다시 올려 주세요.</span></div>`;
  }
  const hasReg = (c.regions || []).length > 0;
  return head + `
    ${sheets.length > 1 ? `<div class="pills">${sheets.map((x, i) => `<button class="pill ${i === t.sheet ? "on" : ""}" data-xsheet="${i}">${esc(x.name)} <span class="muted">${x.rowCount.toLocaleString()}</span></button>`).join("")}</div>` : ""}
    <div class="filters">
      <input data-x="q" placeholder="🔍 표 안에서 찾기" value="${esc(t.q)}">
      ${hasReg ? `<select id="x-region"></select>
        <label class="chk small"><input type="checkbox" id="x-ronly" ${t.regionOnly ? "checked" : ""} ${S.region ? "" : "disabled"}> 고른 지역만</label>` : ""}
      <button class="btn btn-small" id="x-down">⬇ 엑셀로 내려받기</button>
      ${isOwner() ? `<button class="btn btn-small" id="x-bask">🧺 이 표 담기</button>` : ""}
    </div>
    ${rowsPart(c, sh)}
    <p class="muted small">열 제목을 누르면 정렬돼요 (숫자는 크기순). 엑셀 원본에서의 줄 번호를 왼쪽에 보여줘요.</p>`;
}
// 찾는 말을 적는 동안 이 부분만 바뀜
function rowsPart(c, sh) {
  const t = S.xt, { rows, terms } = filteredRows(c), PAGE = 100;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  if (t.page >= pages) t.page = pages - 1;
  const view = rows.slice(t.page * PAGE, t.page * PAGE + PAGE);
  const cell = (v, j) => {
    const s = String(v ?? "");
    return `<td class="${numOf(s) != null ? "num" : ""}${sh.regionCol === j ? " rcol" : ""}">${terms ? highlight(s, terms) : esc(s)}</td>`;
  };
  return `<div data-part="rows">
    <div class="filters"><span class="muted">${rows.length.toLocaleString()} / ${sh.rowCount.toLocaleString()}줄${t.regionOnly && S.region ? ` · ${esc(regionLabel(S.region))}` : ""}</span>
      ${t.q || t.sort >= 0 ? `<button class="btn btn-small" id="x-reset">초기화</button>` : ""}</div>
    <div class="xwrap" data-sk="xt"><table class="xt">
      <thead><tr><th class="rn">줄</th>${sh.headers.map((h, j) => `<th data-xsort="${j}" class="${t.sort === j ? "on" : ""}">${esc(h)}${t.sort === j ? (t.dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead>
      <tbody>${view.map((r) => `<tr><td class="rn">${r[1]}</td>${r.slice(2).map(cell).join("")}</tr>`).join("") || `<tr><td colspan="${sh.headers.length + 1}" class="muted">맞는 줄이 없어요.</td></tr>`}</tbody>
    </table></div>
    ${pages > 1 ? `<div class="pager"><button class="btn btn-small" data-xpage="${t.page - 1}" ${t.page ? "" : "disabled"}>◀</button>
      <span class="muted">${t.page + 1} / ${pages} 쪽</span>
      <button class="btn btn-small" data-xpage="${t.page + 1}" ${t.page < pages - 1 ? "" : "disabled"}>▶</button></div>` : ""}</div>`;
}
function bindRows(id) {
  const c = $("content");
  c.querySelectorAll("[data-xsort]").forEach((th) => th.onclick = () => {
    const j = +th.dataset.xsort;
    if (S.xt.sort === j) S.xt.dir = -S.xt.dir;
    else { const col = ((S.xdata.get(id) || [])[S.xt.sheet] || []).slice(0, 30).map((r) => r[j + 2]).filter((v) => v !== ""); S.xt.sort = j; S.xt.dir = col.length && col.filter((v) => numOf(v) != null).length > col.length / 2 ? -1 : 1; }
    S.xt.page = 0; UI.render();
  });
  c.querySelectorAll("[data-xpage]").forEach((b) => b.onclick = () => { S.xt.page = +b.dataset.xpage; UI.render(); window.scrollTo(0, 0); });
  const rs = $("x-reset"); if (rs) rs.onclick = () => { S.xt.q = ""; S.xt.sort = -1; S.xt.page = 0; UI.render(); };
}

export function bindExcel() {
  const c = $("content"), id = S.xt.id, card = S.cards.get(id);
  const bk = $("x-back"); if (bk) bk.onclick = () => { if (history.length > 1) history.back(); else location.hash = "#/home"; };
  const rt = $("x-retry"); if (rt) rt.onclick = () => { xErr.delete(id); UI.render(); };
  c.querySelectorAll("[data-xsheet]").forEach((b) => b.onclick = () => { S.xt.sheet = +b.dataset.xsheet; S.xt.page = 0; S.xt.sort = -1; UI.render(); });
  bindRows(id);
  const q = c.querySelector("input[data-x=q]");
  if (q) {
    let tm;
    q.oninput = () => { clearTimeout(tm); tm = setTimeout(() => {
      if (!q.isConnected) return;
      S.xt.q = q.value; S.xt.page = 0;
      const sheets = card.sheets || []; drawPart(rowsPart(card, sheets[S.xt.sheet] || sheets[0] || { headers: [], rowCount: 0 })); bindRows(id);
    }, 200); };
  }
  const xr = $("x-region");
  if (xr) {
    regionSelect(xr, S.region, true);
    [...xr.options].forEach((o) => { if (o.value && o.value !== S.region && !inRegion({ regions: card.regions || [] }, o.value)) o.remove(); });
    xr.querySelectorAll("optgroup").forEach((g) => { if (!g.children.length) g.remove(); });
    xr.onchange = () => { S.region = xr.value; LS.set("imbo.region", S.region); S.xt.regionOnly = !!S.region; S.xt.page = 0; UI.render(); };
  }
  const ro = $("x-ronly"); if (ro) ro.onchange = () => { S.xt.regionOnly = ro.checked; S.xt.page = 0; UI.render(); };
  const dn = $("x-down");
  if (dn) dn.onclick = () => busy(dn, "만드는 중…", async () => {
    const sh = card.sheets[S.xt.sheet];
    const out = filteredRows(card).rows.map((r) => Object.fromEntries(sh.headers.map((h, j) => [h, r[j + 2]])));
    if (!out.length) return toast("내려받을 줄이 없어요", true);
    try { await downloadExcel(out, sh.name, card.title.replace(/[\\/:*?"<>|]/g, " ")); } catch (e) { toast(e.message, true); }
  });
  const xb = $("x-bask");
  if (xb) xb.onclick = () => {
    const sh = card.sheets[S.xt.sheet], { rows } = filteredRows(card);
    if (!rows.length) return toast("담을 줄이 없어요", true);
    UI.openBasket({ kind: "table", title: `${card.title}${card.sheets.length > 1 ? " › " + sh.name : ""}${S.xt.q ? ` ("${S.xt.q}")` : ""}`,
      headers: sh.headers.slice(0, 10), rows: rows.slice(0, 140).map((r) => r.slice(2, 12).map((v) => String(v ?? ""))), total: rows.length,
      src: `${card.title}${card.baseDate ? ` (기준 ${card.baseDate})` : ""}`, base: card.baseDate || "" }, defaultSec(card));
  };
  const meta = $("x-meta"); if (meta) meta.onclick = () => openExcelMeta(card);
  const repl = $("x-replace"); if (repl) repl.onclick = () => openUpload({}, card);
  const del = $("x-del");
  if (del) del.onclick = async () => {
    if (!confirm(`"${card.title}"을(를) 휴지통으로 옮길까요? (30일 보관)`)) return;
    if (await updateCard(card.id, { deleted: true, deletedAt: Date.now() }, "휴지통으로 옮겼어요")) history.back();
  };
}

// 통합 검색 결과 안의 엑셀 줄
export function excelSearchHTML(terms) {
  const xs = liveCards().filter((c) => c.type === "excel");
  if (!xs.length) return "";
  if (S.xAll === "err") return `<h3 class="h">📊 엑셀 표</h3><div class="muted">엑셀 내용을 불러오지 못했어요. <button class="btn btn-small" id="xall-retry">↻ 다시 받기</button></div>`;
  if (S.xAll !== true) { loadAllX(); return `<h3 class="h">📊 엑셀 표</h3><div class="muted">엑셀 내용을 불러오는 중…</div>`; }
  xs.forEach((c) => ensureRows(c.id));   // 방금 올린 자료나 새 버전
  const hits = [];
  let total = 0;
  for (const c of xs) {
    const data = S.xdata.get(c.id) || [];
    data.forEach((rows, si) => rows.forEach((r) => {
      if (rowMatch(r, terms)) { total++; if (hits.length < 40) hits.push({ c, si, r }); }
    }));
  }
  if (!total) return "";
  return `<h3 class="h">📊 엑셀 표 <span class="muted">${total.toLocaleString()}줄${total > hits.length ? ` (앞의 ${hits.length}줄만 보여요 — 눌러서 표에서 전부 보기)` : ""}</span></h3>
    <div class="list">${hits.map(({ c, si, r }) => {
      const sh = (c.sheets || [])[si] || { headers: [], name: "" };
      const cells = r.slice(2).map((v, j) => ({ h: sh.headers[j], v: String(v ?? "") })).filter((x) => x.v);
      const hitFirst = [...cells.filter((x) => terms.some((vs) => vs.some((v) => norm(x.v).includes(v)))), ...cells].filter((x, i, a) => a.indexOf(x) === i).slice(0, 7);
      return `<div class="item xhit" data-xid="${c.id}" data-xs="${si}">
        <div class="ic">📊</div>
        <div class="main"><div class="ttl">${esc(c.title)} <span class="muted">› ${esc(sh.name)} › ${r[1]}행</span></div>
          <div class="sn">${hitFirst.map((x) => `<span class="kv"><span class="muted">${esc(x.h)}</span> ${highlight(x.v, terms)}</span>`).join("")}</div></div>
        <div class="side">${r[0] ? esc(regionLabel(r[0])) : ""}</div></div>`;
    }).join("")}</div>`;
}
export function bindExcelSearch() { const b = $("xall-retry"); if (b) b.onclick = () => { S.xAll = false; UI.render(); }; }

// ───────── 올리기 창 ─────────
const needNet = () => { if (navigator.onLine === false) { toast("인터넷이 연결된 뒤에 해 주세요", true); return true; } return false; };
export function openUpload(preset = {}, replace = null) {
  let parsed = null, fileName = "", pv = 0;
  const thisYear = new Date().getFullYear();
  openModal(`
    <div class="sheet-h">📤 ${replace ? "새 버전 올리기 — " + esc(replace.title) : "엑셀 올리기"}<button class="x" data-close>✕</button></div>
    <label class="drop" id="up-drop"><input type="file" id="up-file" accept=".xlsx,.xls,.csv" hidden>
      <b>📂 엑셀 파일 고르기</b><span class="muted">.xlsx · .xls · .csv — 여기로 끌어다 놓아도 돼요</span></label>
    <div id="up-body"></div>`, { guard: true });
  const guess = (s) => { s.regionCol = X.detectRegionCol(s.built.headers, s.built.rows); s.sidoCol = s.regionCol >= 0 ? X.detectSidoCol(s.built.headers, s.built.rows, s.regionCol) : -1; return s; };
  const handle = async (file) => {
    if (!file) return;
    fileName = file.name;
    $("up-body").innerHTML = `<div class="muted">"${esc(fileName)}" 읽는 중…</div>`;
    try {
      const sheets = await X.parseFile(file);
      if (!sheets.length) throw new Error("내용이 있는 시트가 없어요");
      parsed = sheets.map((s) => {
        const hr = X.detectHeader(s.aoa), built = X.buildSheet(s.aoa, hr);
        return guess({ name: s.name, aoa: s.aoa, headerRow: hr, built, include: built.rows.length > 0 });
      });
      pv = Math.max(0, parsed.findIndex((s) => s.include));
      markDirty(); drawForm();
    } catch (e) { if ($("up-body")) $("up-body").innerHTML = `<p class="bad">파일을 읽지 못했어요: ${esc(e.message)}</p>`; }
  };
  $("up-file").onchange = (e) => handle(e.target.files[0]);
  const drop = $("up-drop");
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); handle(e.dataTransfer.files[0]); };

  const locsInit = replace ? replace.locs || [] : preset.locs || [];
  const [by, bm] = replace && replace.baseDate ? replace.baseDate.split("-") : [String(thisYear), ""];

  function drawPreview() {
    const s = parsed[pv];
    if (!s) { $("up-pv").innerHTML = ""; return; }
    const read = X.regionReader(s.regionCol, s.sidoCol), codes = s.built.rows.map(read), hit = codes.filter(Boolean).length, on = s.regionCol >= 0;
    const cls = (j) => (s.regionCol === j || s.sidoCol === j ? "rcol" : "");
    $("up-pv").innerHTML = `<div class="lbl">미리보기 — ${esc(s.name)} <span class="muted">(앞 5줄)</span>${on ? ` · 지역을 알아본 줄 <b>${hit.toLocaleString()} / ${codes.length.toLocaleString()}</b>${hit < codes.length ? ` <span class="muted">(합계 줄이나 이름이 겹치는 곳은 비어 있을 수 있어요${s.sidoCol < 0 ? " — 시도 열이 따로 있으면 골라 주세요" : ""})</span>` : ""}` : ""}</div>
      <div class="xwrap small"><table class="xt"><thead><tr>${s.built.headers.map((h, j) => `<th class="${cls(j)}">${esc(h)}</th>`).join("")}${on ? `<th class="rcol">→ 지역</th>` : ""}</tr></thead>
      <tbody>${s.built.rows.slice(0, 5).map((r, i) => `<tr>${r.map((v, j) => `<td class="${cls(j)}">${esc(v)}</td>`).join("")}${on ? `<td class="rcol">${esc(regionLabel(codes[i]) || "—")}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
  }

  // 머리글 줄을 바꿔 다시 그릴 때 입력값 유지
  const form = {};
  function keepForm() {
    form.title = $("up-title").value; form.desc = $("up-desc").value;
    form.y = $("up-y").value; form.m = $("up-m").value; form.priv = $("up-private").checked;
    form.locs = [...$("sheet").querySelectorAll(".locs input:checked")].map((x) => x.value);
  }
  function drawForm() {
    const total = parsed.reduce((a, s) => a + s.built.rows.length, 0);
    const colSel = (attr, i, s, cur) => `<select ${attr}="${i}"><option value="-1">없음</option>${s.built.headers.map((h, j) => `<option value="${j}" ${cur === j ? "selected" : ""}>${esc(h)}</option>`).join("")}</select>`;
    $("up-body").innerHTML = `
      <p>📄 <b>${esc(fileName)}</b> <span class="muted">— 시트 ${parsed.length}개, 총 ${total.toLocaleString()}줄</span></p>
      <div class="lbl">자료 이름</div>
      <input id="up-title" class="inp" value="${esc(form.title ?? (replace ? replace.title : fileName.replace(/\.[^.]+$/, "")))}">
      <div class="grid2">
        <div><div class="lbl">자료 기준일</div><div class="row0">
          <select id="up-y" class="inp">${Array.from({ length: 20 }, (_, i) => thisYear + 1 - i).map((y) => `<option ${String(y) === (form.y ?? by) ? "selected" : ""}>${y}</option>`).join("")}</select>
          <select id="up-m" class="inp"><option value="">월 없음</option>${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => `<option value="${m}" ${String(m) === String(form.m ?? (+bm || "")) ? "selected" : ""}>${m}월</option>`).join("")}</select>
        </div></div>
        <div><div class="lbl">설명 (선택)</div><input id="up-desc" class="inp" placeholder="예: 통계청 전국사업체조사" value="${esc(form.desc ?? (replace ? replace.body || "" : ""))}"></div>
      </div>
      <div class="lbl">입지</div>
      <div class="locs">${LOCS.map(([k, n, i]) => { const on = (form.locs || locsInit).includes(k); return `<label class="pill ${on ? "on" : ""}"><input type="checkbox" value="${k}" ${on ? "checked" : ""} hidden>${i} ${n}</label>`; }).join("")}</div>
      <div class="lbl">시트 <span class="muted">(머리글 줄과 지역·시도 열은 자동으로 찾았어요. 틀리면 고쳐 주세요)</span></div>
      <div class="sheets">${parsed.map((s, i) => `
        <div class="shrow ${i === pv ? "on" : ""}">
          <label class="chk"><input type="checkbox" data-inc="${i}" ${s.include ? "checked" : ""}> <b>${esc(s.name)}</b> <span class="muted">${s.built.rows.length.toLocaleString()}줄</span></label>
          <label class="muted">머리글 줄 <input type="number" min="1" class="num" data-hr="${i}" value="${s.headerRow + 1}"></label>
          <label class="muted">지역 열 ${colSel("data-rc", i, s, s.regionCol)}</label>
          <label class="muted" title="시도와 시군구가 두 칸으로 나뉜 표에서 골라요">시도 열 ${colSel("data-sc", i, s, s.sidoCol)}</label>
          <button class="btn btn-small" data-pv="${i}">미리보기</button>
        </div>`).join("")}</div>
      <div id="up-pv" class="mt"></div>
      <label class="chk mt"><input type="checkbox" id="up-private" ${(form.priv ?? (replace && replace.private)) ? "checked" : ""}> 🔒 나만 보기</label>
      <div class="note mt">ⓘ 원본 파일은 저장하지 않고 표 내용만 저장해요. 원본은 PC나 구글 드라이브에 보관해 두세요.</div>
      <div id="up-dup"></div>
      <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="up-go">${replace ? "교체해서 올리기" : "올리기"}</button></div>`;
    const sheet = $("sheet");
    bindClose(sheet);
    sheet.querySelectorAll(".locs input").forEach((inp) => inp.onchange = () => inp.parentElement.classList.toggle("on", inp.checked));
    sheet.querySelectorAll("[data-inc]").forEach((cb) => cb.onchange = () => { parsed[+cb.dataset.inc].include = cb.checked; });
    sheet.querySelectorAll("[data-hr]").forEach((inp) => inp.onchange = () => {
      const s = parsed[+inp.dataset.hr];
      s.headerRow = Math.max(0, Math.min(s.aoa.length - 1, (+inp.value || 1) - 1));
      s.built = X.buildSheet(s.aoa, s.headerRow); guess(s);
      pv = +inp.dataset.hr; keepForm(); drawForm();
    });
    const mark = (i) => { pv = i; sheet.querySelectorAll(".shrow").forEach((r, j) => r.classList.toggle("on", j === pv)); drawPreview(); };
    sheet.querySelectorAll("[data-rc]").forEach((sel) => sel.onchange = () => { parsed[+sel.dataset.rc].regionCol = +sel.value; mark(+sel.dataset.rc); });
    sheet.querySelectorAll("[data-sc]").forEach((sel) => sel.onchange = () => { parsed[+sel.dataset.sc].sidoCol = +sel.value; mark(+sel.dataset.sc); });
    sheet.querySelectorAll("[data-pv]").forEach((b) => b.onclick = () => mark(+b.dataset.pv));
    $("up-go").onclick = () => go(false);
    drawPreview();
  }

  async function go(decided, target) {
    const title = $("up-title").value.trim();
    const incl = parsed.filter((s) => s.include && s.built.rows.length);
    if (!title) return toast("자료 이름을 적어 주세요", true);
    if (!incl.length) return toast("올릴 시트를 하나 이상 골라 주세요", true);
    const total = incl.reduce((a, s) => a + s.built.rows.length, 0);
    if (total > X.MAX_ROWS) return toast(`한 번에 ${X.MAX_ROWS.toLocaleString()}줄까지 올릴 수 있어요 (지금 ${total.toLocaleString()}줄). 시트를 나눠 올려 주세요.`, true);
    if (needNet()) return;
    if (!replace && !decided) {
      const dup = liveCards().find((c) => c.type === "excel" && (c.title === title || c.fileName === fileName));
      if (dup) {
        $("up-dup").innerHTML = `<div class="similar">⚠ 같은 이름의 자료가 이미 있어요: <b>${esc(dup.title)}</b> <span class="muted">${(dup.rowCount || 0).toLocaleString()}줄 · ${esc(dup.baseDate || "")}</span>
          <div class="row"><button class="btn btn-small" id="dup-replace">기존 자료를 이걸로 교체</button><button class="btn btn-small" id="dup-keep">둘 다 두기</button></div></div>`;
        $("dup-replace").onclick = () => go(true, dup);
        $("dup-keep").onclick = () => go(true, null);
        $("up-dup").scrollIntoView({ block: "nearest" });
        return;
      }
    }
    const tgt = replace || target || null;
    const btn = $("up-go"); if (btn.disabled) return; btn.disabled = true;
    const priv = $("up-private").checked, y = $("up-y").value, m = $("up-m").value;
    const locs = [...$("sheet").querySelectorAll(".locs input:checked")].map((x) => x.value), desc = $("up-desc").value.trim();
    const say = (t) => { if (btn.isConnected) btn.textContent = t; };
    const id = tgt ? tgt.id : F.doc(F.collection(db, "imbo_cards")).id, ver = Date.now().toString(36);
    let saved = false;
    try {
      // ① 새 표를 먼저 다 올리고 ② 카드가 새 표를 가리키게 한 뒤 ③ 옛 표를 지움 → 중간에 끊겨도 옛 표가 남음
      const res = await X.saveRows(id, incl.map((s) => ({ name: s.name, headers: s.built.headers, rows: s.built.rows, rowNo: s.built.rowNo, headerRow: s.headerRow, regionCol: s.regionCol, sidoCol: s.sidoCol })),
        priv, (d, t) => say(`저장 중 ${d}/${t}`), ver);
      saved = true;
      const now = Date.now();
      const data = { type: "excel", title, body: desc, fileName, baseDate: m ? `${y}-${String(m).padStart(2, "0")}` : y, locs, region: "", regions: res.regions.slice(0, 400), sheets: res.sheets, rowCount: res.rowCount, private: priv, xver: ver, updatedAt: now };
      if (tgt) await F.updateDoc(F.doc(db, "imbo_cards", id), data);
      else await F.setDoc(F.doc(db, "imbo_cards", id), { ...data, free: [], star: false, deleted: false, deletedAt: null, createdAt: now });
      saved = false;
      S.xdata.delete(id); xErr.delete(id);
      if (tgt) X.deleteRows(id, (v) => v !== ver).catch((e) => console.warn("옛 표 지우기 실패 (다음에 올릴 때 다시 지워요)", e));
      closeModal();
      toast(`📊 ${res.rowCount.toLocaleString()}줄 올렸어요${res.regions.length ? ` (지역 ${res.regions.length}곳 연결)` : ""}`);
      S.xt.id = ""; if (location.hash === "#/excel/" + id) UI.render(); else location.hash = "#/excel/" + id;
    } catch (e) {
      if (saved) X.deleteRows(id, (v) => v === ver).catch(() => {});
      toast(`올리기 실패: ${errText(e)}${tgt ? " — 예전 표는 그대로 있어요" : ""}`, true);
      btn.disabled = false; say("다시 올리기");
    }
  }
}

function openExcelMeta(c) {
  const [y, m] = (c.baseDate || "").split("-");
  const thisYear = new Date().getFullYear(), years = Array.from({ length: 20 }, (_, i) => String(thisYear + 1 - i));
  if (y && !years.includes(y)) years.push(y);
  openModal(`<div class="sheet-h">📊 자료 정보 수정<button class="x" data-close>✕</button></div>
    <div class="lbl">자료 이름</div><input id="xm-title" class="inp" value="${esc(c.title)}">
    <div class="grid2">
      <div><div class="lbl">자료 기준일</div><div class="row0">
        <select id="xm-y" class="inp">${y ? "" : `<option value="">모름</option>`}${years.map((v) => `<option ${v === y ? "selected" : ""}>${v}</option>`).join("")}</select>
        <select id="xm-m" class="inp"><option value="">월 없음</option>${Array.from({ length: 12 }, (_, i) => i + 1).map((v) => `<option value="${v}" ${v === +m ? "selected" : ""}>${v}월</option>`).join("")}</select></div></div>
      <div><div class="lbl">설명</div><input id="xm-desc" class="inp" value="${esc(c.body || "")}"></div>
    </div>
    <div class="lbl">입지</div>
    <div class="locs">${LOCS.map(([k, n, i]) => `<label class="pill ${(c.locs || []).includes(k) ? "on" : ""}"><input type="checkbox" value="${k}" ${(c.locs || []).includes(k) ? "checked" : ""} hidden>${i} ${n}</label>`).join("")}</div>
    <div class="lbl">자유 꼬리표 <span class="muted">(쉼표로 구분)</span></div><input id="xm-free" class="inp" value="${esc((c.free || []).join(", "))}">
    <div class="row2"><label class="chk"><input type="checkbox" id="xm-star" ${c.star ? "checked" : ""}> ⭐ 중요</label>
      <label class="chk"><input type="checkbox" id="xm-private" ${c.private ? "checked" : ""}> 🔒 나만 보기</label></div>
    <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="xm-save">저장</button></div>`, { guard: true });
  const sheet = $("sheet");
  sheet.querySelectorAll(".locs input").forEach((inp) => inp.onchange = () => inp.parentElement.classList.toggle("on", inp.checked));
  $("xm-save").onclick = () => busy($("xm-save"), "저장 중…", async () => {
    const priv = $("xm-private").checked, yy = $("xm-y").value, mm = $("xm-m").value;
    const data = {
      title: $("xm-title").value.trim() || c.title, body: $("xm-desc").value.trim(),
      baseDate: yy ? (mm ? `${yy}-${String(mm).padStart(2, "0")}` : yy) : "",
      locs: [...sheet.querySelectorAll(".locs input:checked")].map((x) => x.value),
      free: $("xm-free").value.split(",").map((x) => x.trim().replace(/^#/, "")).filter(Boolean),
      star: $("xm-star").checked, private: priv
    };
    try {
      const flip = priv !== !!c.private;
      if (flip && needNet()) return;
      if (flip) await X.setRowsPrivate(c.id, priv);
      const how = await saveCard(c, data);
      if (how) { closeModal(); toast(savedMsg(how)); }
      else if (flip) await X.setRowsPrivate(c.id, !priv);
    } catch (e) { toast("저장 실패: " + errText(e), true); }
  });
}
