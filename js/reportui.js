// 📝 임보작성 화면 — 목차 · 글쓰기 · 담기 · 아틀라스 가져오기 · 그림 붙이고 PPT · 등급 비교
import { db, F } from "./fb.js";
import { regionLabel, kinCodes } from "./regions.js";
import { esc, matchCard, snippet, highlight } from "./search.js";
import { todayKST, downloadExcel } from "./backup.js";
import * as AT from "./atlas.js";
import * as OP from "./atlas-op.js";
import { ytBody, $, S, UI, LS, isOwner, liveCards, byRecent, clone, newId, LOC, TYPES, cardTitle, isStale, KIND_LOC,
  openModal, closeModal, toast, errText, commit, savedMsg, busy, markDirty, modalOpen, man, forget, fmtDate } from "./core.js";
import * as R from "./report.js";
import { repSec, tocOf, allSlides, chapNums, chapLabel, slidePath, slideById, flagsOf, zonesOf, gradeRows, top3All, kwOf, setSec, setRep, flush, itemRows, itemText, itemSrc, itemTitle, itemType,
  soloName, activeRep, setActive, repList, resolveSlide, addItem, isWeak, stripMarks, ROWDEFS, T3_RATE, RATES, ZONE_FIELDS, LIKES, ANAL, AUTO_NAMES, DEFAULT_TPL } from "./report.js";
import { buildPPT, planPPT, loadPPT, savePPT, willExport } from "./ppt.js";
import { regionSelect, saveCard, inRegion, openCard } from "./cards.js";
import { gather, GATHER, barChart } from "./auto.js";
import * as PX from "./pics.js";
import { guideHTML, tableHTML, boxesHTML, bindForm, tbAt, keepOld, keepTyping, openHist, pastHTML, bindPast, pastOf, openFront } from "./repform.js";
import { newsPool } from "./news.js";
import { scraps, scrapOf, scrapYm, doScrap, gistInput, bindGist } from "./scrap.js";
import { newsKws } from "./hojae.js";
const localTime = (t) => { const d = new Date(t); return isNaN(d) ? String(t) : d.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }); };   // 저장된 시각(세계 표준시) → 우리 시각

const markHTML = (t) => esc(t).replace(/==([^=\n]+?)==/g, "<mark>$1</mark>").replace(/!!([^!\n]+?)!!/g, '<b class="redm">$1</b>').replace(/\n/g, "<br>");
const gradeChip = (g, tip = "") => (g ? `<b class="gchip g${g}"${tip ? ` title="${esc(tip)}"` : ""}>${g}</b>` : `<span class="muted">-</span>`);
const repName = (r) => `${r.closed ? "🔒 " : ""}${r.title} (${r.ym || ""})`;

// ───────── 자동 표 미리보기 ─────────
function gradesHTML(r) {
  const rows = gradeRows(r);
  if (!rows.length) return `<div class="muted small">아직 등급을 매긴 슬라이드가 없어요. 인구·직장·교통·학군·환경·공급 슬라이드에서 등급을 골라 주세요.</div>`;
  return `<div class="xwrap"><table class="xt gtab"><thead><tr><th>구분</th><th>등급</th><th>핵심 키워드</th><th>근거</th></tr></thead><tbody>${rows.map(({ sl, s }) =>
    `<tr><td>${esc(sl.name)}</td><td>${gradeChip(s.grade)}</td><td>${kwOf(s).map((k) => `#${esc(k)}`).join(" ")}</td><td>${esc(s.reason || "")}</td></tr>`).join("")}</tbody></table></div>`;
}
function priorityHTML(r) {
  const all = top3All(r);
  if (!all.length) return `<div class="muted small">임장지 결론·앞마당의 TOP3 표를 채우면 여기에 모여요.</div>`;
  return `<div class="xwrap"><table class="xt"><thead><tr><th>구분</th><th>순위</th><th>단지</th><th>매매/전세</th><th>한줄 판단</th></tr></thead><tbody>${all.map((t) =>
    `<tr><td>${esc(t.from)}</td><td class="prio">${t.prio}</td><td>${esc(t.name)}${t.size ? ` (${esc(t.size)})` : ""}</td><td>${esc(t.price || "")}</td><td>${esc(t.note || "")}</td></tr>`).join("")}</tbody></table></div>`;
}
function rowsEditHTML(s, def) {
  const rows = s[def.field] || [];
  return `<div class="xwrap" data-sk="t3"><table class="xt t3"><thead><tr>${def.prio ? "<th>순위</th>" : ""}${def.cols.map(([, n]) => `<th>${n}</th>`).join("")}<th></th></tr></thead><tbody>${rows.map((t, i) => `<tr>
    ${def.prio ? `<td class="prio">${i + 1}</td>` : ""}${def.cols.map(([k]) => T3_RATE.has(k)
      ? `<td><select class="mini" data-t3="${i}.${k}">${RATES.map((v) => `<option ${t[k] === v ? "selected" : ""}>${v}</option>`).join("")}</select></td>`
      : `<td><input class="inp t3in t3-${k}" data-t3="${i}.${k}" value="${esc(t[k] || "")}"></td>`).join("")}
    <td class="nowrap"><button class="btn btn-small" data-t3up="${i}" ${i ? "" : "disabled"}>↑</button><button class="btn btn-small danger" data-t3rm="${i}">✕</button></td></tr>`).join("")}</tbody></table></div>
    ${rows.length < def.max ? `<button class="btn btn-small" id="t3-add">${def.add}</button>` : ""} <span class="muted small">◎ 아주 좋음 · ○ 좋음 · △ 보통 · × 약함${def.prio ? " · 위에 있을수록 우선순위가 높아요" : ""}</span>`;
}
// 생활권 편집 (생활권 나누기) / 단지분석 4칸
function zonesEditHTML(r, mode) {
  const zs = r.zones || [];
  const card = (z, i) => mode === "edit" ? `<div class="zcard">
      <div class="row"><b class="zprio">${i + 1}</b><input class="inp" data-z="${i}.name" placeholder="생활권 이름 (예: 은평뉴타운)" value="${esc(z.name || "")}">
        <button class="btn btn-small" data-zup="${i}" ${i ? "" : "disabled"}>↑</button><button class="btn btn-small danger" data-zrm="${i}">🗑</button></div>
      ${ZONE_FIELDS.map(([f, n]) => `<div class="zf"><span class="lbl0">${n}</span><textarea class="inp" rows="${f === "leader" ? 1 : 2}" data-mkable data-z="${i}.${f}">${esc(z[f] || "")}</textarea></div>`).join("")}
      <div class="zf"><span class="lbl0">단지 선호도</span><div class="zlikes">${LIKES.map(([f, n]) => `<label><b>${n}</b><input class="inp" data-z="${i}.${f}" placeholder="단지 이름, 쉼표로" value="${esc(z[f] || "")}"></label>`).join("")}</div></div>
    </div>` : `<div class="zcard"><div class="row"><b class="zprio">${i + 1}</b><b>${esc(z.name || "(이름 없음)")}</b></div>
      <div class="zgrid">${ANAL.map(([f, n]) => `<div><span class="lbl0">${n}</span><textarea class="inp" rows="3" data-mkable data-z="${i}.${f}">${esc(z[f] || "")}</textarea></div>`).join("")}</div></div>`;
  if (mode !== "edit" && !zs.length) return `<div class="muted small">먼저 <b>지역개요 › 생활권 나누기</b>에서 생활권을 만들어 주세요.</div>`;
  return zs.map(card).join("") + (mode === "edit" ? `<div><button class="btn btn-small" id="z-add">+ 생활권 추가</button> <span class="muted small">위에 있을수록 우선순위가 높아요 · 시세지도·단지분석 슬라이드가 생활권 수만큼 생겨요</span></div>` : "");
}
function sisemapHTML(r) {
  const zs = zonesOf(r);
  if (!zs.length) return `<div class="muted small">먼저 <b>생활권 나누기</b>에서 생활권을 만들어 주세요. 생활권마다 시세지도 슬라이드가 1장씩 생겨요.</div>`;
  return `<div class="muted small">생활권마다 1장씩: 왼쪽은 시세지도 그림 자리(점선), 오른쪽은 검정 패널이에요. 내용은 <b>생활권 나누기</b>에서 고쳐요.</div>
    <div class="sm-list">${zs.map((z, i) => `<div class="sm-prev"><div class="sm-map">🗺 ${esc(z.name)}</div><div class="sm-panel">
      <div><i>우선순위</i> ${i + 1}</div>${ZONE_FIELDS.map(([f, n]) => (z[f] ? `<div><i>${n}</i> ${markHTML(z[f])}</div>` : "")).join("")}
      ${LIKES.some(([f]) => z[f]) ? `<div><i>단지 선호도</i>${LIKES.map(([f, n]) => (z[f] ? `<br>${n}: ${esc(z[f])}` : "")).join("")}</div>` : ""}</div></div>`).join("")}</div>`;
}
function zoneprefHTML(r) {
  const zs = zonesOf(r);
  if (!zs.length) return `<div class="muted small">먼저 <b>생활권 나누기</b>에서 생활권과 단지 선호도(상·중·하)를 적어 주세요.</div>`;
  return `<div class="xwrap"><table class="xt"><thead><tr><th>순위</th><th>생활권</th><th>상</th><th>중</th><th>하</th></tr></thead><tbody>${zs.map((z, i) =>
    `<tr><td class="prio">${i + 1}</td><td>${esc(z.name)}</td>${LIKES.map(([f]) => `<td>${esc(z[f] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function slideOptions(r, sel, state = false) {
  const toc = tocOf(r), nums = chapNums(toc);
  return toc.map((ch) => `<optgroup label="${esc(chapLabel(ch, nums))}">${ch.slides.map((sl) => `<option value="${sl.id}" ${sel === sl.id ? "selected" : ""}>${state ? R.slideState(r, sl) + " " : ""}${esc(sl.name)}${!state && sl.blank ? " ⬜" : ""}</option>`).join("")}</optgroup>`).join("");
}

// ───────── 화면 ─────────
const SAVE_TXT = { saving: "저장 중…", saved: "✓ 저장됨", local: "📴 이 기기에 저장됨 (연결되면 올라가요)" };
let saveState = "";
R.onSaveState((st, e) => { saveState = st === "fail" ? "저장 실패: " + errText(e) : SAVE_TXT[st]; const el = $("rp-saved"); if (el) { el.textContent = saveState; el.classList.toggle("bad", st === "fail"); } });

export function viewReport() {
  if (!isOwner()) return `<div class="head"><h2>📝 임보작성</h2></div><div class="empty">임보는 주인만 볼 수 있어요.</div>`;
  const reps = repList();
  if (!reps.length) return `<div class="head"><h2>📝 임보작성</h2></div>
    ${S.loaded.reports ? `<div class="empty">아직 임보가 없어요.<br><button class="btn btn-gold-s mt" id="rp-new">+ 새 임보 만들기</button>
    <p class="muted">카드나 그래프의 🧺 담기를 누르면 목차별로 자료가 모여요.</p></div>` : `<div class="empty">임보를 불러오는 중…</div>`}`;
  const r = activeRep();
  if (!Array.isArray(r.toc) || !r.toc.length) {
    if (S.loaded.cards) R.migrateReport(r).then(() => UI.render());
    return `<div class="empty">임보를 새 목차로 옮기는 중…</div>`;
  }
  const toc = tocOf(r), slides = allSlides(toc);
  if (S.rpAt !== r.id) { S.rpAt = r.id; const [rid, id] = (LS.get(SEC) || "").split("|"); if (rid === r.id) S.rpSec = id; else S.rpSec = ""; }   // 마지막에 쓰던 장표
  if (S.rpSec && !slides.find((s) => s.id === S.rpSec)) S.rpSec = "";
  return UI.route().p === "w" ? writeHTML(r, toc, slides) : boardHTML(r, toc, reps);
}
const SEC = "imbo.sec";                          // 마지막에 쓰던 장표 (임보id|장표id)
// 장표 하나를 작성 화면으로 열기
export function openSec(id) { S.rpSec = id; const r = activeRep(); if (r) { S.rpAt = r.id; LS.set(SEC, `${r.id}|${id}`); } if (location.hash === "#/report/w") UI.render(); else location.hash = "#/report/w"; }
// 이어서 쓸 장표: 마지막에 쓰던 것, 그것을 완료했으면 아직 안 끝난 첫 장표
export const nextSec = (r) => { const last = S.rpSec && slideById(r, S.rpSec), nx = R.progressOf(r).next; return last && (!nx || !repSec(r, last.id).done) ? last : slideById(r, nx) || allSlides(tocOf(r))[0]; };
const shutNote = (r) => (r.closed ? `<div class="note">🔒 ${new Date(r.closedAt).toLocaleDateString("ko-KR")}에 마감한 임보예요. 담은 자료가 그때 내용으로 굳어 있어서, 카드를 나중에 고쳐도 이 임보는 바뀌지 않아요. PPT는 그대로 만들 수 있어요.</div>` : "");

// ───────── ① 진도표 (첫 화면) ─────────
function boardHTML(r, toc, reps) {
  const nums = chapNums(toc), pg = R.progressOf(r), pick = pickOf(r), shut = !!r.closed, last = S.rpSec && slideById(r, S.rpSec), go = nextSec(r);
  const row = (sl) => {
    const s = repSec(r, sl.id), k = R.stateKey(r, sl), nm = esc(sl.name), n = s.items.length, g = R.slotsOf(r, sl).reduce((a, x) => a + R.picsAt(r, x.key).length, 0);
    const info = `${s.grade ? gradeChip(s.grade) : ""}${n ? `<span class="muted" title="담은 자료">🧺${n}</span>` : ""}${g ? `<span class="muted" title="붙인 그림">🖼${g}</span>` : ""}<span class="bst t-${k}">${ST_NAME(k)}</span>`;
    return pick ? `<label class="brow pk ${pick.has(sl.id) ? "on" : ""}"><input type="checkbox" data-pk1="${esc(sl.id)}" ${pick.has(sl.id) ? "checked" : ""} aria-label="${nm} 고르기"><span class="nm">${nm}</span>${info}</label>`
      : `<div class="brow ${k === "done" ? "done" : ""}"><input type="checkbox" class="dn" data-dn="${esc(sl.id)}" ${s.done ? "checked" : ""} ${shut ? "disabled" : ""} aria-label="${nm} 완료" title="완료했으면 눌러 주세요"><button class="nmb" data-sec="${esc(sl.id)}"><span class="nm">${nm}</span>${info}<span class="ar" aria-hidden="true">›</span></button></div>`;
  };
  const cv = R.picsAt(r, "cover").length;
  return `
    <div class="head rp-head"><h2>📝 임보작성</h2><select id="rp-sel" class="sel" aria-label="임보 고르기">${reps.map((x) => `<option value="${x.id}" ${x.id === r.id ? "selected" : ""}>${esc(repName(x))}</option>`).join("")}</select>
      <button class="btn btn-small ${pick ? "on" : ""}" id="rp-pick" title="고른 장표만 PPT로 받기 (안 쓴 장표는 빈 양식으로)">☑ 장표 골라 받기</button>
      <button class="btn btn-small btn-gold-s" id="rp-ppt">⬇ PPT로 내보내기</button>
      <div class="btns wrap"><button class="btn btn-small" id="rp-new">+ 새 임보</button><button class="btn btn-small" id="rp-edit">✏ 정보</button>
        ${shut ? "" : `<button class="btn btn-small" id="rp-gather" title="인구·공급·학군·호재 등을 각 슬라이드에 한 번에">⚡ 이 지역 자료 한 번에 담기</button>
        <button class="btn btn-small" id="rp-atlas" title="단지 아틀라스 자료 가져오기 (읽기만)">🔗 아틀라스</button><button class="btn btn-small" id="rp-toced">🗂 목차 편집</button>`}
        <a class="btn btn-small" href="#/grades">📊 등급 비교</a>
        <button class="btn btn-small" id="rp-close">${shut ? "🔓 마감 풀기" : "🔒 마감"}</button><button class="btn btn-small danger" id="rp-del" title="임보를 휴지통으로" aria-label="임보를 휴지통으로">🗑</button></div></div>
    ${shutNote(r)}
    ${progressHTML(r, pg)}
    ${pick ? pickBar(r, pick) : `<div class="bgo"><button class="btn btn-gold-s" id="rp-go">▶ ${last ? (go.id === last.id ? "이어서 쓰기" : "다음 장표 쓰기") : "쓰기 시작"}: ${esc(soloName(go.ch, go) ? go.ch.name : go.name)}</button><span class="muted small">장표 이름을 누르면 작성 화면이 열려요${shut ? "" : " · 다 했으면 앞의 네모를 눌러 완료 표시 (PPT에서 직접 쓴 장표도 눌러 두세요)"}</span></div>`}
    <div class="rpboard">${toc.map((ch, ci) => {
      const p = pg.chs[ci], ids = ch.slides.map((x) => x.id), on = pick ? ids.filter((x) => pick.has(x)).length : 0, nm = esc(chapLabel(ch, nums));
      return `<section class="bch ${p.n && p.done === p.n ? "full" : ""}"><div class="bch-h">${pick ? `<label><input type="checkbox" data-pkch="${ch.id}" ${on && on === ids.length ? "checked" : ""} ${on && on < ids.length ? "data-half" : ""} aria-label="${esc(ch.name)} 장 전체 고르기"> ${nm}</label>` : `<b>${nm}</b>`}<span class="cnt">${p.n && p.done === p.n ? "✓ " : ""}${p.done}/${p.n}</span></div>${ch.slides.map(row).join("")}</section>`;
    }).join("")}</div>
    ${pick ? "" : `<div class="bcv"><button class="btn btn-small ${S.cvOpen ? "on" : ""}" id="cv-tg" aria-expanded="${!!S.cvOpen}">📕 표지 사진 ${cv ? "✓" : "(선택)"} ${S.cvOpen ? "▴" : "▾"}</button> <span class="muted small">PPT 첫 장에 들어갈 대표 사진이에요</span>
      ${S.cvOpen ? `<div id="pbox">${picsHTML(r, R.COVER, shut)}</div>` : ""}</div>`}`;
}

// ───────── ② 작성 화면 (장표 하나) ─────────
function writeHTML(r, toc, slides) {
  if (!S.rpSec) S.rpSec = R.progressOf(r).next || (slides[0] || {}).id || "";
  const nums = chapNums(toc), k = S.rpSec, i0 = slides.findIndex((s) => s.id === k), cur = slides[i0], fl = cur ? flagsOf(cur) : { grade: false, auto: "" };
  const pg = R.progressOf(r);
  const s = repSec(r, k), items = s.items, locKey = R.LOC_OF_SLIDE[k] || k, crit = LOC[locKey] ? S.criteria[locKey] : "", shut = !!r.closed;
  return `
    <div class="head rp-head wr"><a class="btn btn-small btn-gold-s" id="rp-back" href="#/report">← 진도표</a><b class="rp-nm">${esc(repName(r))}</b>
      <span class="muted small">완료 ${pg.all.done}/${pg.n}</span>${shut ? `<span class="muted small">📍 ${esc(regionLabel(r.region) || "지역 없음")}</span>` : `<button class="rgchip" id="rp-reg" title="임보 지역 바꾸기">📍 ${esc(regionLabel(r.region) || "지역 고르기")} ▾</button>`}
      <span class="spacer"></span><button class="btn btn-small" id="rp-ppt">⬇ 전체 PPT</button></div>
    ${shutNote(r)}
    <div class="rp-nav"><button class="btn" id="rp-prev" ${i0 > 0 ? "" : "disabled"} aria-label="앞 슬라이드">◀</button><select id="rp-slide" class="inp">${slideOptions(r, k, true)}</select><button class="btn" id="rp-next" ${i0 < slides.length - 1 ? "" : "disabled"} aria-label="다음 슬라이드">▶</button></div>
    <div class="rp ${fl.grade || fl.auto ? "wide" : ""} ${shut ? "shut" : ""} ${boxOn(r, cur) ? "" : "solo"}">
      <div class="rp-toc" data-sk="toc">${toc.map((ch, ci) => {
        const p = pg.chs[ci];
        return `<div class="toc-ch"><span>${esc(chapLabel(ch, nums))}</span><span class="muted">${p.n ? `${p.done}/${p.n}` : ""}</span></div>
          ${ch.slides.map((sl) => `<div class="toc-r"><button class="toc ${sl.id === k ? "on" : ""}" data-sec="${sl.id}">${stDot(r, sl)}<span class="nm">${esc(sl.name)}</span>${repSec(r, sl.id).items.length ? `<span class="muted" title="담은 자료">🧺${repSec(r, sl.id).items.length}</span>` : ""}</button></div>`).join("")}`;
      }).join("")}</div>
      ${boxOn(r, cur) ? `<div class="rp-items" id="bx">${boxHTML(r, cur, items, shut)}</div>` : ""}
      <div class="rp-write">
      ${boxOn(r, cur) ? "" : `<div class="noitem">${cur.blank ? `⬜ <b>빈 자리</b> 장표예요. 아래에 그림을 붙이거나, PPT에서 점선 틀에 직접 채워 주세요.` : `🧺 담은 자료 ${items.length}개 <button class="btn btn-small" id="bx-open">📚 자료함 열기</button>`}</div>`}
      <fieldset class="rp-fs" ${shut ? "disabled" : ""}>
        <h3 class="h0">✍ ${esc(slidePath(r, k))}</h3>
        ${crit ? `<details class="hist" data-d="crit"><summary>📌 내 판단 기준 보기</summary><div class="hitem">${esc(crit).replace(/\n/g, "<br>")}</div></details>` : ""}
        ${shut ? "" : guideHTML(cur)}
        <div class="row wrap mk-bar"><button class="btn btn-small" id="mk-hl" title="고른 글자를 노란 형광으로">🖍 형광</button><button class="btn btn-small" id="mk-red" title="고른 글자를 빨간 굵은 글씨로">🔴 빨강</button><button class="btn btn-small" id="mk-undo" title="이 장표의 이전 글을 골라 되돌려요">↶ 되돌리기</button>
          <span class="muted small">글자를 고르고 누르세요 · <code>==형광==</code> <code>!!빨강!!</code></span></div>
        ${fl.grade ? `<div class="gbox">
          <div class="row wrap"><span class="lbl0">등급</span>${R.gradesOf(cur).map((g) => `<button class="gbtn ${s.grade === g ? "on g" + g : ""}" data-grade="${g}">${g}</button>`).join("")}<span class="muted small">${R.gradesOf(cur).includes("S") ? "S 최고 · " : ""}A 강점 · B 보통 · C 약점</span></div>
          <div class="row wrap"><span class="lbl0">핵심 키워드</span>${[0, 1, 2].map((i) => `<input class="inp kw" data-kw="${i}" maxlength="20" placeholder="키워드 ${i + 1}" value="${esc((s.kw || [])[i] || "")}">`).join("")}</div>
          <div class="row"><span class="lbl0">근거</span><input class="inp" id="g-reason" data-f="reason" maxlength="80" placeholder="한 줄 근거 (예: 강남역 35분 · 신분당 환승)" value="${esc(s.reason || "")}"></div></div>` : ""}
        ${autoBox(r, s, fl.auto, cur)}
        ${tableHTML(r, cur, s, shut)}
        ${textBox(r, cur, s, fl)}
        ${boxesHTML(cur, s)}
        ${shut ? "" : `<div id="pbox">${picsHTML(r, cur, false)}</div>`}
        <div class="row wrap"><label class="chk"><input type="checkbox" id="rp-done" ${s.done ? "checked" : ""}> ✅ 작성 완료</label>
          <span class="muted small" id="rp-saved">${esc(saveState)}</span>
          ${cur && cur.concl ? `<span class="spacer"></span><button class="btn btn-small" id="rp-thought">💭 생각정리로 저장</button>` : ""}
          <span class="spacer"></span>${i0 > 0 ? `<button class="btn btn-small" id="rp-pv">◀ 이전</button>` : ""}<button class="btn btn-small" id="rp-nx">${i0 < slides.length - 1 ? "다음 ▶" : "진도표로"}</button><button class="btn btn-gold-s" id="rp-fin">✅ 완료하고 ${i0 < slides.length - 1 ? "다음 ▶" : "끝내기"}</button></div>
      </fieldset>
      ${shut ? `<div id="pbox">${picsHTML(r, cur, true)}</div>` : ""}
      <div class="rp-one"><button class="btn btn-small" id="rp-one">⬇ 이 장표만 PPT로</button><button class="btn btn-small" id="rp-form" title="쓴 내용 없이 칸만 있는 PPT">⬇ 빈 양식</button><span class="muted small">표지·목차 없이 이 장표만 받아요 · 적은 내용이 없으면 빈 양식으로 나와요</span></div>
      </div>
    </div>`;
}
// 글칸. 모양이 정해진 장표(시장상황·생활권 …)에서는 "추가 메모"로 접어 둠 — 여기 적으면 PPT에 장표가 한 장 더 생김
function textBox(r, cur, s, fl) {
  const extra = R.SPECIAL.has(fl.auto), has = String(s.text || "").trim(), fm = R.formOf(cur);
  const ph = cur.concl ? "결론: 이 지역을 어떻게 보는지, 투자 판단과 리스크를 적어 주세요" : "담은 자료를 보며 이 슬라이드 내용을 정리해 주세요\n· 로 시작하면 PPT에서 글머리표가 붙어요";
  const box = `<textarea id="rp-text" data-f="text" data-mkable class="inp" rows="${extra ? 5 : fm && fm.t ? 6 : fm && fm.boxes ? 5 : fl.grade || fl.auto ? 8 : 14}" placeholder="${ph}">${esc(s.text)}</textarea>
        <div class="mk-prev ${/==|!!/.test(s.text) ? "" : "hidden"}" id="rp-prev-text">${markHTML(s.text)}</div>`;
  if (extra) return `<details class="memo" data-d="memo-${esc(cur.id)}" ${has ? "open" : ""}><summary>➕ 추가 메모 <span class="muted small">— 적으면 PPT에 장표가 한 장 더 생겨요</span></summary>${box}</details>`;
  if (fm) return `<div class="lbl0 tlbl">${fm.main[0]}${fm.main[1] ? ` <span class="muted small">— ${esc(fm.main[1])}</span>` : ""}</div>${box}`;
  return `<div class="lbl0 tlbl">${fl.auto ? "✍ 내 글 <span class=\"muted small\">— 표 아래에 들어가요</span>" : "✍ 내 글"}</div>${box}`;
}

// ───────── 진도판 ─────────
const ST_NAME = (k) => (k === "blank" ? "PPT에서 직접" : R.STATES.find((x) => x[0] === k)[1]);
const stDot = (r, sl) => { const k = R.stateKey(r, sl), n = ST_NAME(k); return `<i class="st st-${k}" role="img" aria-label="${n}" title="${n}"></i>`; };
export const dueChip = (r) => { const d = R.dueInfo(r); return `<button class="rgchip due ${d && d.left && d.d <= 3 ? "hot" : ""}" data-due>${d ? `📅 ${d.txt}` : "📅 마감일 정하기"}</button>`; };
function progressHTML(r, pg) {
  const pct = pg.n ? Math.round((pg.all.done / pg.n) * 100) : 0;
  return `<div class="pgb"><div class="pgb-top"><b>완료 ${pg.all.done}/${pg.n}</b><span class="pgb-pct">${pct}%</span>
      <div class="pgb-bar" role="img" aria-label="완료 ${pct}%">${R.STATES.map(([s]) => (pg.all[s] ? `<i class="st-${s}" style="flex:${pg.all[s]}"></i>` : "")).join("")}</div>
      <span class="pgb-lg">${R.STATES.map(([s, n]) => `<span><i class="st st-${s}"></i>${n} ${pg.all[s]}</span>`).join("")}</span>
      <span class="muted">${r.closed ? "" : `<button class="rgchip" id="rp-reg" title="임보 지역 바꾸기">📍 ${esc(regionLabel(r.region) || "지역 고르기")} ▾</button>`}${r.closed ? esc(regionLabel(r.region) || "지역 없음") : ""} · ${esc(r.ym || "")} ${r.closed ? "" : dueChip(r)} <span class="small" id="rp-saved">${esc(saveState)}</span></span></div></div>`;
}

// ───────── 📚 자료함 (다른 탭에 가지 않고 담기) ─────────
// 담은 자료 · 자동 자료(인구·직장·학군·공급) · 내 카드(호재·질문·생각 …) · 아틀라스. 늘 이 임보의 지역으로 보여 줌
const BOX = "imbo.box", AT_OF = { grade: "land", top10: "op", price_list: "op", in_low: "op", btw_low: "op", top3: "trk", front_top3: "trk", jeohwan: "trk", front_list: "yard", front_onepage: "one", grouping: "grp" };
let BX = { rid: "", k: "", tab: "" }, AV = null, boxOff = null;
const autoKeys = (r, k) => GATHER.filter((g) => resolveSlide(r, g[2], true) === k).map((g) => g[0]);
const boxOn = (r, cur) => LS.get(BOX) !== "0" && !!cur && (!cur.blank || repSec(r, cur.id).items.length > 0);
function boxTab(r, cur, items) {
  if (BX.rid !== r.id || BX.k !== cur.id) {      // 장표를 옮기면 맞는 메뉴를 새로 고름
    const tab = items.length || r.closed ? "got" : AT_OF[cur.id] ? "atlas" : autoKeys(r, cur.id).length ? "auto" : NEWS_OF.has(cur.id) && (scrapsFor(r, cur.id).length || newsFor(cur.id).length) ? "news" : cardList(r, cur.id, true).fit ? "card" : pastOf(r, cur).length ? "past" : "card";
    BX = { rid: r.id, k: cur.id, tab, all: false, q: "", allAuto: false }; AV = null;
  }
  return r.closed ? "got" : BX.tab;
}
function boxHTML(r, cur, items, shut) {
  const tab = boxTab(r, cur, items), T = [["got", `🧺 담은 자료 ${items.length}`], ...(shut ? [] : [["auto", "📊 자동 자료"], ["card", "🗂 내 카드"], ["atlas", "🔗 아틀라스"], ...(NEWS_OF.has(cur.id) ? [["news", "📰 뉴스"]] : []), ["past", "📁 지난 임보"]])];
  return `<div class="bx-h"><h3 class="h0">📚 자료함 <span class="muted small">${esc(regionLabel(r.region) || "지역 없음")}</span></h3><button class="btn btn-small" id="bx-close" title="자료함을 접고 글칸을 넓혀요">접기 ✕</button></div>
    <div class="pills nomb bx-tabs" role="tablist">${T.map(([k, n]) => `<button class="pill sm ${k === tab ? "on" : ""}" role="tab" aria-selected="${k === tab}" data-bxt="${k}">${n}</button>`).join("")}</div>
    <div id="bx-body">${tab === "got" ? (items.length ? `<div class="list">${items.map((it, idx) => itemHTML(r, it, idx, shut)).join("")}</div>` : `<div class="empty small-empty">아직 담은 자료가 없어요.${shut ? "" : `<br><span class="muted">위의 메뉴에서 골라 담아 주세요.</span>`}</div>`) : tab === "atlas" ? atlasShell((AV && AV.tab) || AT_OF[cur.id] || "trk", true) : tab === "card" ? cardBoxHTML(r, cur) : tab === "past" ? pastHTML(r, cur, BX.past) : tab === "news" ? newsBoxHTML(r, cur) : `<div class="muted">자료를 모으는 중…</div>`}</div>`;
}
// 뉴스: 시장상황은 모든 기사, 호재 장표는 호재에 걸린 기사
const NEWS_OF = new Set(["market", "hojae_tr", "hojae_env"]);
const newsFor = (k) => newsPool().filter((n) => (k === "market" ? true : (n.cards || []).some((id) => { const c = S.cards.get(id); return c && (KIND_LOC[c.kind] === "traffic") === (k === "hojae_tr"); })));
// 스크랩: 시장상황은 전부(임보의 달을 먼저), 호재 장표는 호재 꼬리표가 붙은 것 중 이 지역이거나 지역이 없는 것
const scrapsFor = (r, k) => scraps().filter((c) => (k === "market" ? true : (c.locs || []).includes("hojae") && (k === "hojae_tr") === (c.locs || []).includes("traffic") && (!r.region || !c.region || inRegion(c, r.region))));
function newsBoxHTML(r, cur) {
  const sc = scrapsFor(r, cur.id), all = newsFor(cur.id), on = BX.ns || (sc.length ? "scrap" : "new"), items = repSec(r, cur.id).items, ids = new Set(items.filter((x) => x.kind === "card").map((x) => x.id)), have = new Set(items.map((x) => x.title));
  const tabs = `<div class="pills nomb"><button class="pill sm ${on === "scrap" ? "on" : ""}" data-nst="scrap">⭐ 스크랩 ${sc.length}</button><button class="pill sm ${on === "new" ? "on" : ""}" data-nst="new">📰 모인 기사 ${all.length}</button></div>`, lk = (u, t) => (/^https?:/i.test(u || "") ? `<a class="ttl lnk" target="_blank" rel="noopener" href="${esc(u)}">${esc(t)} ↗</a>` : `<div class="ttl">${esc(t)}</div>`);
  if (on === "scrap") {
    const ym = r.ym || "", mine = sc.filter((c) => scrapYm(c) === ym), rest = sc.filter((c) => scrapYm(c) !== ym).slice(0, 30), row = (c) => `<div class="item rpi"><div class="main">${lk(c.url, c.title)}<div class="muted small">${esc(c.press || "")} · ${fmtDate(c.pub || c.createdAt)}</div>${gistInput(c)}<div class="row">${ids.has(c.id) ? `<span class="chip okc">✓ 담음</span>` : `<button class="btn btn-small btn-gold-s" data-sbk="${c.id}">🧺 담기</button>`}<button class="btn btn-small" data-sop="${c.id}">열기</button></div></div></div>`;
    return `${tabs}${sc.length ? `${mine.length ? `<b class="small">${+ym.slice(5)}월 스크랩 ${mine.length}</b><div class="list">${mine.map(row).join("")}</div>` : `<div class="muted small">${ym ? `${+ym.slice(5)}월에 스크랩한 기사는 없어요.` : ""}</div>`}${rest.length ? `<b class="small">다른 달 스크랩</b><div class="list">${rest.map(row).join("")}</div>` : ""}<div class="muted small">담으면 PPT에 핵심 한 줄과 출처가 들어가요. 안 적었으면 기사 제목이 들어가요.</div>` : `<div class="empty small-empty">이 장표에 맞는 스크랩이 없어요.<br><span class="muted">📰 모인 기사에서 ⭐을 누르면 여기에 모여요.</span></div>`}`;
  }
  const list = all.filter((n) => !BX.nk || newsKws(n).includes(BX.nk)).slice(0, 30);
  return `${tabs}${cur.id === "market" && S.newsKw.length ? `<select class="inp" id="nb-kw" aria-label="키워드">${["", ...S.newsKw].map((w) => `<option value="${esc(w)}" ${BX.nk === w ? "selected" : ""}>${w ? esc(w) : "모든 키워드"}</option>`).join("")}</select>` : ""}
    ${list.length ? `<div class="list">${list.map((n) => { const s1 = scrapOf(n); return `<div class="item rpi"><div class="main">${lk(n.link, n.title)}<div class="muted small">${esc(n.source || "")} · ${fmtDate(n.pub)}</div>${s1 ? gistInput(s1) : ""}<div class="row">${have.has("📰 " + n.title) || (s1 && ids.has(s1.id)) ? `<span class="chip okc">✓ 담음</span>` : `<button class="btn btn-small btn-gold-s" data-nbk="${esc(n.id)}">🧺 담기</button>`}${s1 ? `<span class="chip">⭐ 스크랩함</span>` : `<button class="btn btn-small" data-nsc="${esc(n.id)}">⭐ 스크랩</button>`}</div></div></div>`; }).join("")}</div>`
      : `<div class="empty small-empty">모인 기사가 없어요.<br><span class="muted">📰 뉴스 탭에서 키워드를 등록하면 여기에 나와요.</span></div>`}`;
}
// 자동 자료
const AU = { key: "", list: null };
async function drawAuto(rid, cur) {
  const el = $("bx-body"), r = S.reports.get(rid), k = cur.id, mine = autoKeys(r, k), loc = R.LOC_OF_SLIDE[k] || k;
  if (!r.region) { el.innerHTML = `<div class="empty small-empty">임보의 지역을 먼저 골라 주세요.<br><button class="btn btn-small mt" id="bx-reg">📍 지역 고르기</button></div>`; $("bx-reg").onclick = () => openRegion(rid); return; }
  const keys = BX.allAuto || !mine.length ? (BX.allAuto ? null : []) : mine;
  const map = ["traffic", "env"].includes(loc) ? `<div class="note small">🗺 ${esc(LOC[loc].n)} 지도 자료는 넓은 화면이 필요해서 <button class="lnk" data-goloc="${loc}">${LOC[loc].i} ${esc(LOC[loc].n)} 탭</button>에서 담아요. 다 담으면 맨 위의 <b>← 임보로 돌아가기</b>를 눌러 이 장표로 와요.</div>` : "";
  const foot = BX.allAuto ? "" : `<button class="btn btn-small" id="bx-all">${mine.length ? "다른 자동 자료도 보기" : "이 지역의 자동 자료 모두 보기"}</button>`;
  const paint = (list) => {
    const has = (it) => repSec(S.reports.get(rid), k).items.some((x) => x.auto === it.auto);
    const order = list.filter((g) => mine.includes(g.key)).concat(list.filter((g) => !mine.includes(g.key)));
    el.innerHTML = `${map}${!list.length && !map ? `<div class="empty small-empty">이 장표에 맞는 자동 자료는 없어요.<br><span class="muted">🗂 내 카드나 🔗 아틀라스에서 골라 보세요.</span></div>` : ""}<div class="list">${order.map((g, i) => g.item ? `<div class="item rpi"><div class="main"><div class="ttl">${esc(g.label)}</div>
        ${g.item.chart ? barChart(g.item.chart.labels, g.item.chart.values, { sm: true, zoom: ["pop", "hh"].includes(g.key), ref: g.item.chart.ref, refLabel: "적정 수요", fmt: g.item.chart.fmt ? (v) => v.toFixed(1) : man, marks: g.item.chart.cmp && g.item.chart.cmp.values }) + (g.item.chart.cmp ? `<div class="muted small">파란 선 = ${esc(g.item.chart.cmp.name)}</div>` : "") + `<div class="sn">${esc((g.item.text || "").slice(0, 160))}</div>`
          : `<div class="xwrap small"><table class="xt"><thead><tr>${g.item.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${g.item.rows.slice(0, 5).map((row) => `<tr>${row.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${g.item.rows.length > 5 ? `<div class="muted small">모두 ${g.item.rows.length}줄</div>` : ""}`}
        <div class="muted small">출처: ${esc(g.item.src || "")}</div><div class="row">${has(g.item) ? `<span class="chip okc">✓ 담음</span><button class="btn btn-small" data-ga1="${i}">↻ 새 값으로</button>` : `<button class="btn btn-small btn-gold-s" data-ga1="${i}">🧺 이 장표에 담기</button>`}</div></div></div>`
        : `<div class="item rpi off"><div class="main"><div class="ttl">${esc(g.label)}</div><div class="muted small">이 지역 자료가 아직 없어요. 자동 수집이 끝나면 여기에 나와요.</div></div></div>`).join("")}</div>${foot}`;
    el.querySelectorAll("[data-ga1]").forEach((b) => b.onclick = () => take(rid, k, order[+b.dataset.ga1].item));
    el.querySelectorAll("[data-goloc]").forEach((b) => b.onclick = () => goLoc(rid, b.dataset.goloc));
    const al = $("bx-all"); if (al) al.onclick = () => { BX.allAuto = true; drawAuto(rid, cur); };
  };
  if (keys && !keys.length) return paint([]);
  const id = `${r.region}|${keys ? keys.join() : "*"}`;
  if (AU.key === id && AU.list) paint(AU.list); else el.innerHTML = `<div class="muted">자료를 모으는 중… (처음엔 몇 초 걸려요)</div>`;
  const list = await gather(r.region, keys); AU.key = id; const first = !AU.list || JSON.stringify(AU.list) !== JSON.stringify(list); AU.list = list;
  if (first && el.isConnected && BX.k === k && BX.tab === "auto") paint(list); else if (el.isConnected && !el.querySelector(".list")) paint(list);
}
const goLoc = (rid, loc) => { const r = S.reports.get(rid); if (r.region) { S.region = r.region; LS.set("imbo.region", r.region); } S.rpBack = slidePath(r, S.rpSec); location.hash = "#/loc/" + loc; };
// 담기 하나 (자동 자료 · 카드)
function take(rid, k, item) {
  const res = addItem(rid, k, item, 0);
  if (res === "full") return toast("이 임보에 담은 자료가 너무 많아요. 큰 표를 빼거나 새 임보에 담아 주세요", true);
  toast(res === "dup" ? "이미 담겨 있어요" : res === "updated" ? "↻ 새 값으로 바꿨어요" : `🧺 ${slidePath(S.reports.get(rid), k)} 에 담았어요`); UI.render();
}
// 내 카드
const fitCard = (r, c, k) => { const loc = R.LOC_OF_SLIDE[k] || k; return resolveSlide(r, R.defaultSec(c), true) === k || (c.type !== "hojae" && (c.locs || []).includes(loc)); };
function cardList(r, k, fresh = false) {
  const near = (c) => !r.region || inRegion(c, r.region) || c.region === "ALL" || (!c.region && !(c.regions || []).length);
  const q = (fresh ? "" : BX.q || "").trim().split(/\s+/).filter(Boolean), all = liveCards().filter((c) => c.type !== "excel" && near(c)).sort(byRecent);
  const fit = all.filter((c) => fitCard(r, c, k)), base = BX.all || q.length ? all : fit;
  return { fit: fit.length, all: all.length, list: q.length ? base.filter((c) => { const t = `${cardTitle(c)} ${c.body || ""} ${(c.answers || []).map((a) => a.text).join(" ")}`.toLowerCase(); return q.every((w) => t.includes(w.toLowerCase())); }) : base };
}
const cardRows = (r, k) => {
  const { list, fit, all } = cardList(r, k), have = new Set(repSec(r, k).items.filter((x) => x.kind === "card").map((x) => x.id));
  return `${list.length ? `<div class="list">${list.slice(0, 40).map((c) => `<div class="item rpi"><div class="ic">${(TYPES[c.type] || TYPES.memo)[0]}</div><div class="main"><div class="ttl">${isWeak(c) ? `<span class="chip warnc">참고</span> ` : ""}${esc(cardTitle(c))}</div>
      <div class="sn">${esc(String(c.type === "scrap" ? c.gist || c.press : c.type === "hojae" ? `${c.stage || ""}${c.planNow ? ` · 예정 ${c.planNow}` : ""}${c.body ? " · " + c.body : ""}` : (ytBody(c) && c.body !== cardTitle(c) ? ytBody(c) : ((c.answers || []).find((a) => a.text) || {}).text) || "").slice(0, 120))}</div>
      <div class="row wrap">${have.has(c.id) ? `<span class="chip okc">✓ 담음</span>` : `<button class="btn btn-small btn-gold-s" data-ct="${c.id}">🧺 담기</button>`}<button class="btn btn-small" data-copen="${c.id}">열기</button><span class="muted small">${esc(fmtDate(c.updatedAt || c.createdAt || 0))}</span></div></div></div>`).join("")}</div>${list.length > 40 ? `<div class="muted small">앞의 40개만 보여요. 찾기를 써 보세요.</div>` : ""}`
    : `<div class="empty small-empty">${BX.q.trim() ? "찾는 카드가 없어요." : "이 장표에 맞는 카드가 없어요."}${!BX.all && !BX.q.trim() && all > fit ? `<br><span class="muted">“이 지역 전체”를 누르면 ${all}개를 볼 수 있어요.</span>` : ""}</div>`}`;
};
const NEWT = ["memo", "question", "lecture", "thought"];
function newType(k) { return k === "tutor" ? "question" : k === "decision" ? "thought" : "memo"; }
function cardBoxHTML(r, cur) {
  const k = cur.id, { fit, all } = cardList(r, k), ho = /^hojae/.test(k), nk = `bx:new:${r.id}:${k}`, on = BX.type || newType(k);
  return `<details class="memo" data-d="bxnew-${esc(k)}"><summary>＋ 새로 써서 바로 담기</summary>
      <div class="pills nomb">${NEWT.map((t) => `<button type="button" class="pill sm ${t === on ? "on" : ""}" data-nt="${t}">${TYPES[t].join(" ")}</button>`).join("")}</div>
      <textarea id="bx-new" class="inp" rows="4" data-keep="${esc(nk)}" placeholder="첫 줄이 제목이 돼요"></textarea>
      <div class="row"><button class="btn btn-small btn-gold-s" id="bx-save">저장하고 담기</button><span class="muted small">다른 탭의 내 카드에도 함께 남아요</span></div></details>
    ${ho ? `<button class="btn btn-small" id="bx-ho">🚀 호재 새로 쓰기</button>` : ""}
    <div class="row wrap bx-f"><button class="pill sm ${BX.all ? "" : "on"}" data-cs="0">이 장표에 맞는 것 ${fit}</button><button class="pill sm ${BX.all ? "on" : ""}" data-cs="1">이 지역 전체 ${all}</button>
      <input class="inp bx-q" id="bx-q" type="search" placeholder="카드 찾기" value="${esc(BX.q)}"></div>
    <div id="bx-cards">${cardRows(r, k)}</div>`;
}
async function newCard(rid, k) {
  const text = $("bx-new").value.trim(), type = BX.type || newType(k), r = S.reports.get(rid), loc = R.LOC_OF_SLIDE[k] || k;
  if (!text) return toast("내용을 적어 주세요", true);
  const [a, ...rest] = text.split("\n"), body = rest.join("\n").trim(), now = Date.now(), ref = F.doc(F.collection(db, "imbo_cards"));
  const c = { type, title: a.trim().slice(0, 120), body: a.trim().length > 120 ? text : body, locs: LOC[loc] ? [loc] : [], region: r.region || "", free: [], private: false, ...(type === "question" ? { answers: [], status: "open" } : {}), deleted: false, deletedAt: null, createdAt: now, updatedAt: now };
  try {
    const how = await commit(() => F.setDoc(ref, c)); S.cards.set(ref.id, { id: ref.id, ...c });
    addItem(rid, k, { kind: "card", id: ref.id, title: cardTitle(c) }, 0); forget(`bx:new:${rid}:${k}`); if ($("bx-new")) $("bx-new").value = "";
    toast(savedMsg(how, "🧺 카드로 저장하고 담았어요")); UI.render();
  } catch (e) { toast("저장 실패: " + errText(e), true); }
}
function bindBox(rid, cur) {
  if (boxOff) { boxOff(); boxOff = null; }
  const op = $("bx-open"); if (op) op.onclick = () => { LS.set(BOX, "1"); UI.render(); };
  if (!$("bx")) return;
  const k = cur.id, r = S.reports.get(rid);
  $("bx-close").onclick = () => { LS.set(BOX, "0"); UI.render(); };
  $("bx").querySelectorAll("[data-bxt]").forEach((b) => b.onclick = () => { BX.tab = b.dataset.bxt; UI.render(); });
  if (r.closed || BX.tab === "got") return;
  if (BX.tab === "auto") drawAuto(rid, cur).catch((e) => { console.warn(e); const el = $("bx-body"); if (el) el.innerHTML = `<div class="empty small-empty">자료를 모으지 못했어요: ${esc(errText(e))}</div>`; });
  if (BX.tab === "atlas") { if (!AV) { const t = AT_OF[k] || "trk"; AV = { tab: t, here: t !== "yard", sel: null, picked: null }; } boxOff = mountAtlas($("bx"), rid, AV, k); }
  const nk = $("nb-kw"); if (nk) nk.onchange = () => { BX.nk = nk.value; nk.blur(); UI.render(); };
  $("bx").querySelectorAll("[data-nbk]").forEach((b) => b.onclick = () => { const n = S.news.get(b.dataset.nbk), s1 = n && scrapOf(n); if (s1) return take(rid, k, { kind: "card", id: s1.id, title: s1.title }); if (n) take(rid, k, { kind: "snap", title: `📰 ${n.title}`, text: n.title, src: `${n.source || "뉴스"} ${new Date(n.pub).toLocaleDateString("ko-KR")}` }); });
  if (BX.tab === "news") {
    const bx = $("bx"), on = (q, f) => bx.querySelectorAll(q).forEach((b) => b.onclick = () => f(b)); bindGist(bx);
    on("[data-nst]", (b) => { BX.ns = b.dataset.nst; UI.render(); }); on("[data-sop]", (b) => openCard(S.cards.get(b.dataset.sop)));
    on("[data-sbk]", (b) => { const c = S.cards.get(b.dataset.sbk); if (c) take(rid, k, { kind: "card", id: c.id, title: c.title }); });
    on("[data-nsc]", (b) => busy(b, "", async () => { const n = S.news.get(b.dataset.nsc); if (!n) return; if (!BX.ns) BX.ns = "new"; if (await doScrap(n)) setTimeout(() => UI.soft(), 120); }));
  }
  if (BX.tab === "card") {
    const rows = () => { const el = $("bx-cards"); el.innerHTML = cardRows(S.reports.get(rid), k); act(); };
    const act = () => {
      $("bx-cards").querySelectorAll("[data-ct]").forEach((b) => b.onclick = () => { const c = S.cards.get(b.dataset.ct); take(rid, k, { kind: "card", id: c.id, title: cardTitle(c), ...(isWeak(c) ? { ref: true } : {}) }); });
      $("bx-cards").querySelectorAll("[data-copen]").forEach((b) => b.onclick = () => openCard(S.cards.get(b.dataset.copen)));
    };
    act();
    $("bx-q").oninput = (e) => { BX.q = e.target.value; rows(); };
    $("bx").querySelectorAll("[data-cs]").forEach((b) => b.onclick = () => { BX.all = b.dataset.cs === "1"; UI.render(); });
    $("bx").querySelectorAll("[data-nt]").forEach((b) => b.onclick = () => { BX.type = b.dataset.nt; $("bx").querySelectorAll("[data-nt]").forEach((x) => x.classList.toggle("on", x === b)); });
    $("bx-save").onclick = () => busy($("bx-save"), "저장 중…", () => newCard(rid, k));
    const ho = $("bx-ho"); if (ho) ho.onclick = () => UI.openHojae(null, { regions: r.region ? [r.region] : [], kind: k === "hojae_env" ? "env" : "traffic" });
  }
}

// ───────── ☑ 장표 골라 받기 ─────────
let PK = null;                                    // { rid, ids: Set, form: 빈 양식으로만 } — 고르는 중일 때만
const pickOf = (r) => (PK && PK.rid === r.id ? PK.ids : null);
function pickBar(r, ids) {
  const sel = allSlides(tocOf(r)).filter((s) => ids.has(s.id)), n = sel.length, w = sel.filter((sl) => R.isWritten(r, sl)).length;
  return `<div class="pkbar"><span><b>${n}개</b> 고름 <span class="muted small">${!n ? "— 아래에서 받을 장표를 눌러 고르세요" : PK.form ? "— 모두 빈 양식으로 받아요" : `— 쓴 장표 ${w}개는 내용대로${n - w ? `, 안 쓴 ${n - w}개는 빈 양식으로` : ""}`}</span></span>
    <button class="btn btn-small" data-pkset="done">✅ 완료한 것</button><button class="btn btn-small" data-pkset="todo">☐ 안 쓴 것</button><button class="btn btn-small" data-pkset="all">모두</button><button class="btn btn-small" data-pkset="none">모두 풀기</button>
    <span class="spacer"></span><label class="chk small" title="쓴 내용 없이 칸만 있는 PPT로 받아요"><input type="checkbox" id="pk-form" ${PK.form ? "checked" : ""}> 빈 양식으로만</label><button class="btn btn-small" id="pk-x">닫기</button><button class="btn btn-small btn-gold-s" id="pk-go" ${n ? "" : "disabled"}>⬇ 고른 장표 받기</button></div>`;
}
function autoBox(r, s, a, cur) {
  const box = (title, body) => `<div class="abox"><div class="lbl0">${title}</div>${body}</div>`;
  if (a === "grades") return box(`📋 자동 등급표 <span class="muted small">— 각 슬라이드의 등급이 모여요</span>`, gradesHTML(r));
  if (ROWDEFS[a]) return (cur.id === "front_top3" && !r.closed ? `<div class="mt"><button class="btn btn-small" id="t3-get">📥 지난 임보 TOP3 모으기</button></div>` : "") + box(a === "top3" ? "🏆 TOP3 표" : "🔎 저환수원 (저평가·환금성·수익성·원금보존)", rowsEditHTML(s, ROWDEFS[a]));
  if (a === "market") return `<div class="abox"><div class="lbl0">👀 본 것 (Fact &amp; Summary)</div><textarea class="inp" data-f="fact" rows="6" data-mkable placeholder="· 서울 1~10월 누적: 강남 -1.6%, 외곽 +10% 이상\n· 거래량, 전세가 흐름…">${esc(s.fact || "")}</textarea>
      <div class="lbl0">💡 느낀 것</div><textarea class="inp" data-f="feel" rows="4" data-mkable placeholder="그래서 지금 시장을 어떻게 보는지">${esc(s.feel || "")}</textarea></div>`;
  if (a === "zones") return box("🧭 생활권 (우선순위 순)", zonesEditHTML(r, "edit"));
  if (a === "zoneanal") return box("🏘 생활권별 단지분석 4칸", zonesEditHTML(r, "anal"));
  if (a === "sisemap") return box("🗺 시세지도 미리보기", sisemapHTML(r));
  if (a === "zonepref") return box("📊 생활권 × 단지 선호도", zoneprefHTML(r));
  if (a === "priority") return box(`🥇 투자 우선순위 <span class="muted small">— TOP3 표에서 자동으로 모여요</span>`, priorityHTML(r));
  return "";
}
const autoKind = (it) => (it.auto ? GATHER.find((g) => g[0] === it.auto.split(":")[0]) : null);
function itemHTML(r, it, idx, shut) {
  const c = it.kind === "card" ? S.cards.get(it.id) : null, ty = itemType(it), src = itemSrc(it), rows = it.kind === "table" ? itemRows(it) : null;
  const icon = it.kind === "card" ? (TYPES[ty] ? TYPES[ty][0] : "🗑") : it.kind === "table" ? "📋" : "📊", old = isStale(it.base);
  return `<div class="item rpi">
    <div class="ic">${icon}</div>
    <div class="main"><div class="ttl">${it.ref ? `<span class="chip warnc">참고</span> ` : ""}${esc(itemTitle(it))}</div>
      ${it.kind === "table" ? "" : `<div class="sn">${esc(itemText(it).slice(0, 160))}</div>`}
      ${rows ? `<div class="xwrap small"><table class="xt"><thead><tr>${it.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.slice(0, 5).map((row) => `<tr>${row.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${rows.length > 5 ? `<div class="muted small">모두 ${rows.length}줄 — PPT에는 다 나가요</div>` : ""}` : ""}
      ${src ? `<div class="muted small">출처: ${esc(src)}</div>` : ""}${old ? `<span class="chip stale">🕰 1년 넘은 자료</span>` : ""}
      ${shut ? "" : `<div class="row wrap">
        <button class="btn btn-small" data-ins="${idx}">↘ 글에 넣기</button>
        ${c ? `<button class="btn btn-small" data-open="${c.id}">열기</button>` : ""}
        ${autoKind(it) ? `<button class="btn btn-small" data-fresh="${idx}" title="이 자료를 지금 값으로 바꿔요">↻ 최신으로</button>` : ""}
        <select class="mini" data-mv="${idx}"><option value="">칸 옮기기</option>${slideOptions(r, "")}</select>
        <button class="btn btn-small danger" data-rm="${idx}">빼기</button>
      </div>`}</div></div>`;
}

// 진도표와 작성 화면에 함께 있는 것
function bindBoth(rid) {
  $("rp-ppt").onclick = () => openExport(rid);
  const rg = $("rp-reg"); if (rg) rg.onclick = () => openRegion(rid);
  $("content").querySelectorAll("[data-due]").forEach((b) => b.onclick = () => openRepInfo(rid));
  preparePics(rid);
  OP.warmOp(S.user.uid, S.reports.get(rid).region, () => !atlasOpen()).catch(() => {});
  AT.warm(S.user.uid, () => !atlasOpen()).catch(() => {});      // 🔗 아틀라스를 누르기 전에 미리 준비
}
function bindBoard(rid) {
  const c = $("content"), now = () => S.reports.get(rid);
  $("rp-sel").onchange = (e) => { flush(rid).catch(() => {}); setActive(e.target.value); UI.render(); };
  $("rp-edit").onclick = () => openRepInfo(rid);
  c.querySelectorAll("[data-sec]").forEach((b) => b.onclick = () => openSec(b.dataset.sec));
  const g = $("rp-go"); if (g) g.onclick = () => openSec(nextSec(now()).id);
  c.querySelectorAll("[data-dn]").forEach((b) => b.onchange = () => { setSec(rid, b.dataset.dn, { done: b.checked }, 0).catch((e) => toast("저장 실패: " + errText(e), true)); UI.render(); const el = c.querySelector(`[data-dn="${CSS.escape(b.dataset.dn)}"]`); if (el) el.focus({ preventScroll: true }); });
  const cv = $("cv-tg"); if (cv) cv.onclick = () => { S.cvOpen = !S.cvOpen; UI.render(); };
  if ($("pbox")) bindPics(rid, R.COVER);
  $("rp-pick").onclick = () => { PK = pickOf(now()) ? null : { rid, ids: new Set(), form: false }; UI.render(); };
  const ids0 = pickOf(now());
  if (ids0) {
    const flip = (list, on) => { list.forEach((x) => (on ? ids0.add(x) : ids0.delete(x))); UI.render(); };
    c.querySelectorAll("[data-pk1]").forEach((b) => b.onchange = () => flip([b.dataset.pk1], b.checked));
    c.querySelectorAll("[data-pkch]").forEach((b) => { b.indeterminate = b.dataset.half !== undefined; b.onchange = () => flip(tocOf(now()).find((x) => x.id === b.dataset.pkch).slides.map((x) => x.id), b.checked); });
    c.querySelectorAll("[data-pkset]").forEach((b) => b.onclick = () => {
      ids0.clear(); const w = b.dataset.pkset, all = allSlides(tocOf(now()));
      flip((w === "none" ? [] : w === "all" ? all : all.filter((x) => (w === "done" ? repSec(now(), x.id).done : ["none", "blank"].includes(R.stateKey(now(), x))))).map((x) => x.id), true);
      if (!ids0.size && w !== "none") toast(w === "done" ? "아직 완료한 장표가 없어요" : "안 쓴 장표가 없어요", true); });
    $("pk-form").onchange = (e) => { PK.form = e.target.checked; UI.render(); };
    $("pk-x").onclick = () => { PK = null; UI.render(); };
    $("pk-go").onclick = () => exportSome(rid, new Set(ids0), $("pk-go"), PK.form ? "only" : "fill");
  }
  bindBoth(rid);
  $("rp-close").onclick = () => toggleClose(rid);
  $("rp-del").onclick = async () => {
    const r = now();
    if (!confirm(`"${r.title}" 임보를 휴지통으로 옮길까요? (30일 보관)\n담은 카드 자체는 지워지지 않아요.`)) return;
    try { const how = await setRep(rid, { deleted: true, deletedAt: Date.now() }, 0); LS.del("imbo.report"); toast(savedMsg(how, "휴지통으로 옮겼어요 (30일 보관)")); UI.render(); } catch (e) { toast("실패: " + errText(e), true); }
  };
  if (now().closed) return;
  $("rp-toced").onclick = () => openTocEditor(rid);
  $("rp-atlas").onclick = () => openAtlas(rid);
  $("rp-gather").onclick = () => openGather(rid);
}

export function bindReport() {
  const c = $("content");
  const nb = $("rp-new"); if (nb) nb.onclick = () => openNewReport();
  if ($("rp-pick")) return bindBoard(activeRep().id);
  if (!$("rp-text")) return;
  const rid = activeRep().id, k = S.rpSec, now = () => S.reports.get(rid), sec = () => repSec(now(), k), cur = slideById(now(), k);
  const ask = (p) => p.catch((e) => toast("저장 실패: " + errText(e), true));
  const go = (id, top) => { flush(rid).catch(() => {}); openSec(id); const el = document.querySelector(".rp-nav"); if (window.innerWidth > 1000) window.scrollTo(0, 0); else if (top && el) el.scrollIntoView({ block: "start" }); };
  c.querySelectorAll("[data-sec]").forEach((b) => b.onclick = () => go(b.dataset.sec));
  const ids = allSlides(tocOf(now())).map((s) => s.id), at = ids.indexOf(k);
  $("rp-slide").onchange = (e) => { const v = e.target.value; e.target.blur(); go(v, true); };
  $("rp-prev").onclick = () => go(ids[at - 1], true); $("rp-next").onclick = () => go(ids[at + 1], true);
  bindBox(rid, cur); bindPics(rid, cur);
  $("rp-one").onclick = () => exportSome(rid, new Set([k]), $("rp-one"));
  const rf0 = $("rp-form"); if (rf0) rf0.onclick = () => exportSome(rid, new Set([k]), rf0, "only");
  bindBoth(rid);
  c.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => openCard(S.cards.get(b.dataset.open)));
  const pv0 = $("rp-pv"), nx0 = $("rp-nx"), next = () => { if (at < ids.length - 1) go(ids[at + 1], true); else { flush(rid).catch(() => {}); location.hash = "#/report"; } };
  if (pv0) pv0.onclick = () => go(ids[at - 1], true); nx0.onclick = next;
  if (now().closed) return;
  $("rp-fin").onclick = () => { ask(setSec(rid, k, { done: true }, 0)); const pg = R.progressOf(now()); toast(pg.all.done === pg.n ? "🎉 모든 장표를 완료했어요!" : `✅ ${cur.name} 완료 (${pg.all.done}/${pg.n})`); next(); };
  $("mk-undo").onclick = () => { flush(rid).catch(() => {}); openHist(rid, k); };

  // 글을 적으면: 화면의 값을 바로 고치고, 바뀐 칸만 0.6초 뒤에 저장 (칸을 떠나면 바로)
  const pane = c.querySelector(".rp-write"), ta = $("rp-text"), pv = $("rp-prev-text");
  const rdef = cur && ROWDEFS[flagsOf(cur).auto], rf = rdef ? rdef.field : "top3";
  const list = () => clone(sec()[rf] || []), zs = () => clone(now().zones || []);
  const edit = (el, done) => {
    const d = el.dataset;
    if (d.f || d.t3 || d.z || d.tb || d.kw !== undefined) { if (el.matches("select")) keepOld(rid, k); else keepTyping(rid, k, el); }
    if (d.tb) { const [i, f] = tbAt(el), l = clone(sec().tb || []); while (l.length <= i) l.push({}); l[i] = { ...l[i], [f]: el.value }; setSec(rid, k, { tb: l }); }
    else if (d.f) setSec(rid, k, { [d.f]: el.value });
    else if (d.kw !== undefined) { const kw = [0, 1, 2].map((i) => (sec().kw || [])[i] || ""); kw[+d.kw] = el.value; setSec(rid, k, { kw }); }
    else if (d.t3) { const [i, f] = d.t3.split("."), rows = list(); rows[+i] = { ...rows[+i], [f]: el.value }; setSec(rid, k, { [rf]: rows }); }
    else if (d.z) { const [i, f] = d.z.split("."), z = zs(); z[+i] = { ...z[+i], [f]: el.value }; setRep(rid, { zones: z }); }
    else return;
    if (el === ta) { pv.innerHTML = markHTML(ta.value); pv.classList.toggle("hidden", !/==|!!/.test(ta.value)); }
    if (done) flush(rid).catch(() => {});
  };
  pane.addEventListener("input", (e) => edit(e.target, false));
  pane.addEventListener("change", (e) => { if (e.target.matches("select")) edit(e.target, false); });
  pane.addEventListener("focusout", () => flush(rid).catch(() => {}));

  const put = (patch, sure = false) => { if (!("items" in patch) && !("done" in patch)) keepOld(rid, k, sure); ask(setSec(rid, k, patch, 0)); UI.render(); };
  const ctx = { rid, k, cur, now, sec, put, r0: now(), setPast: (v) => { BX.past = v; UI.render(); } };
  bindForm(ctx); if (BX.tab === "past" && $("bx")) bindPast(ctx, BX.past);
  const t3g = $("t3-get"); if (t3g) t3g.onclick = () => openFront(ctx);
  c.querySelectorAll("[data-grade]").forEach((b) => b.onclick = () => put({ grade: sec().grade === b.dataset.grade ? "" : b.dataset.grade }));
  const t3add = $("t3-add"); if (t3add) t3add.onclick = () => put({ [rf]: [...list(), {}] });
  c.querySelectorAll("[data-t3rm]").forEach((b) => b.onclick = () => { const rows = list(), i = +b.dataset.t3rm; if (Object.values(rows[i] || {}).some((v) => String(v).trim()) && !confirm(`"${rows[i].name || "이 줄"}"을(를) 표에서 뺄까요?`)) return; rows.splice(i, 1); put({ [rf]: rows }, true); });
  c.querySelectorAll("[data-t3up]").forEach((b) => b.onclick = () => { const rows = list(), i = +b.dataset.t3up; [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; put({ [rf]: rows }); });
  const zput = (zones) => { keepOld(rid, k, true); ask(setRep(rid, { zones }, 0)); UI.render(); };
  const zadd = $("z-add"); if (zadd) zadd.onclick = () => { zput([...zs(), { id: newId("z"), name: "" }]); const l = $("content").querySelectorAll("[data-z$='.name']"); if (l.length) l[l.length - 1].focus(); };
  c.querySelectorAll("[data-zrm]").forEach((b) => b.onclick = () => { const z = zs(), i = +b.dataset.zrm;
    if ((z[i].name || "").trim() && !confirm(`"${z[i].name}" 생활권을 지울까요? 시세지도·단지분석 내용도 함께 지워져요.`)) return;
    z.splice(i, 1); zput(z); });
  c.querySelectorAll("[data-zup]").forEach((b) => b.onclick = () => { const z = zs(), i = +b.dataset.zup; [z[i - 1], z[i]] = [z[i], z[i - 1]]; zput(z); });

  let lastTA = ta;
  c.querySelectorAll("textarea[data-mkable]").forEach((t) => t.addEventListener("focus", () => { lastTA = t; }));
  const fire = (el) => el.dispatchEvent(new Event("input", { bubbles: true }));
  const wrap = (mk) => {
    const t = lastTA, a = t.selectionStart, b = t.selectionEnd;
    if (a === b) return toast("먼저 꾸밀 글자를 골라 주세요", true);
    const sel = t.value.slice(a, b), un = sel.startsWith(mk) && sel.endsWith(mk) && sel.length > 4;
    if (!un && sel.includes("\n")) return toast("한 줄 안에서 골라 주세요 (줄마다 따로 꾸며요)", true);
    t.setRangeText(un ? sel.slice(2, -2) : mk + sel.replace(/==|!!/g, "") + mk, a, b, "select"); t.focus(); fire(t);
  };
  ["mk-hl", "mk-red"].forEach((id) => $(id).onmousedown = (e) => e.preventDefault());   // 버튼을 눌러도 글자 선택이 풀리지 않게
  $("mk-hl").onclick = () => wrap("==");
  $("mk-red").onclick = () => wrap("!!");
  $("rp-done").onchange = (e) => put({ done: e.target.checked });
  c.querySelectorAll("[data-ins]").forEach((b) => b.onclick = () => {
    const it = sec().items[+b.dataset.ins], add = "· " + itemText(it).replace(/\s*\n\s*/g, " / ") + (itemSrc(it) ? ` (출처: ${itemSrc(it)})` : "");
    // 시장상황은 본 것·느낀 것 칸에 (마지막에 쓰던 칸), 나머지는 내 글에
    const to = cur && flagsOf(cur).auto === "market" ? (lastTA !== ta ? lastTA : c.querySelector('[data-f="fact"]')) : ta, box = to.closest("details"); if (box) box.open = true;
    to.value = to.value ? to.value.replace(/\s*$/, "") + "\n" + add : add; fire(to); to.focus();
  });
  c.querySelectorAll("[data-rm]").forEach((b) => b.onclick = () => { const items = [...sec().items]; items.splice(+b.dataset.rm, 1); put({ items }); });
  c.querySelectorAll("[data-mv]").forEach((sel) => sel.onchange = () => {
    const to = sel.value; sel.blur(); if (!to || to === k) { sel.value = ""; return; }
    const items = [...sec().items], [it] = items.splice(+sel.dataset.mv, 1);
    ask(setRep(rid, { [`sections.${k}.items`]: items, [`sections.${to}.items`]: [...repSec(now(), to).items, it] }, 0));
    toast(`${slidePath(now(), to)} 로 옮겼어요`); UI.render();
  });
  c.querySelectorAll("[data-fresh]").forEach((b) => b.onclick = () => busy(b, "받는 중…", async () => {
    const it = sec().items[+b.dataset.fresh], [key, code] = it.auto.split(":");
    const g = (await gather(code)).find((x) => x.key === key);
    if (!g || !g.item) return toast("지금은 새 자료를 만들 수 없어요", true);
    addItem(rid, k, g.item); toast("↻ 최신 자료로 바꿨어요"); UI.render();
  }));
  const th = $("rp-thought"); if (th) th.onclick = () => conclusionToThought(rid, ta.value, true);
}

// ───────── 새 임보 · 정보 · 마감 ─────────
function reportForm(r) {
  return `<div class="lbl">임보 이름</div><input id="rf-title" class="inp" value="${esc(r ? r.title : (S.region ? regionLabel(S.region) + " 임장보고서" : "임장보고서"))}">
    <div class="grid2"><div><div class="lbl">지역</div><select id="rf-region" class="inp"></select></div>
    <div><div class="lbl">월</div><input id="rf-ym" class="inp" type="month" value="${esc(r ? r.ym : todayKST().slice(0, 7))}"></div></div>
    <div class="lbl">📅 마감일 <span class="muted">(정하면 남은 날과 하루에 쓸 장 수가 보여요 · 비워도 돼요)</span></div><input id="rf-due" class="inp" type="date" value="${esc((r && r.due) || "")}">`;
}
function openNewReport(after) {
  const reps = repList();
  openModal(`<div class="sheet-h">📝 새 임보<button class="x" data-close>✕</button></div>${reportForm(null)}
    <div class="lbl">시작하는 방법</div>
    <select id="rf-from" class="inp"><option value="">빈 임보 (${S.reportTpl ? "내 목차 양식" : "기본 목차 양식"})</option>${reps.map((r) => `<option value="${r.id}">복사: ${esc(repName(r))} · ${esc(R.regionOfRep(r))}</option>`).join("")}</select>
    <div id="rf-opt" class="gbox hidden"><div class="muted small" id="rf-hint"></div>
      ${[["zones", "🧭 생활권 (이름·대장·선호도·단지분석)"], ["grades", "🅰 등급·핵심 키워드·근거"], ["text", "✍ 적은 글과 TOP3·저환수원 표"], ["items", "🧺 담은 자료"]].map(([v, n]) => `<label class="chk"><input type="checkbox" data-cp="${v}"> ${n}</label>`).join("")}</div>
    <p class="muted small">목차는 나중에 🗂 목차 편집에서 바꿀 수 있어요.</p>
    <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="rf-go">만들기</button></div>`, { guard: true });
  regionSelect($("rf-region"), S.region, true);
  $("rf-region").options[0].textContent = "지역 고르기";
  let named = false; $("rf-title").oninput = () => { named = true; };
  const sheet = $("sheet"), opt = (v) => sheet.querySelector(`[data-cp="${v}"]`);
  const sync = () => {
    const f = S.reports.get($("rf-from").value), same = f && f.region && f.region === $("rf-region").value;
    $("rf-opt").classList.toggle("hidden", !f); if (!f) return;
    $("rf-hint").innerHTML = same ? "같은 지역이라 <b>생활권과 등급</b>까지 가져와요. 필요한 것만 골라 주세요." : "다른 지역이라 <b>목차만</b> 가져와요. 더 필요하면 골라 주세요.";
    opt("zones").checked = opt("grades").checked = !!same; opt("text").checked = opt("items").checked = false;
  };
  const same = reps.find((r) => r.region && r.region === S.region); if (same) $("rf-from").value = same.id;
  $("rf-from").onchange = sync; sync();
  $("rf-region").onchange = () => { const l = regionLabel($("rf-region").value); if (!named) $("rf-title").value = (l ? l + " " : "") + "임장보고서"; const m = reps.find((r) => r.region && r.region === $("rf-region").value); if (m) $("rf-from").value = m.id; sync(); };
  $("rf-go").onclick = () => busy($("rf-go"), "만드는 중…", async () => {
    const title = $("rf-title").value.trim();
    if (!title) return toast("임보 이름을 적어 주세요", true);
    const opts = Object.fromEntries([...sheet.querySelectorAll("[data-cp]")].map((x) => [x.dataset.cp, x.checked]));
    try {
      const { id, how } = await R.createReport({ title, region: $("rf-region").value, ym: $("rf-ym").value || todayKST().slice(0, 7), due: $("rf-due").value }, S.reports.get($("rf-from").value) || null, opts);
      closeModal(); toast(savedMsg(how, "새 임보를 만들었어요"));
      if (after) after(id); else { if (location.hash !== "#/report") location.hash = "#/report"; UI.render(); }
    } catch (e) { toast("만들기 실패: " + errText(e), true); }
  });
}
// ───────── 📍 임보 지역 바꾸기 ─────────
const regBtn = (r) => `<div class="regrow">📍 <b>${esc(regionLabel(r.region) || "지역 없음")}</b> 자료를 보여 주고 있어요 <button class="btn btn-small" data-reg>지역 바꾸기</button></div>`;
// 옛 지역 이름으로 담은 자동 자료 (인구 그래프 · 시세 TOP10 …)
const oldAuto = (r, code) => (code ? allSlides(tocOf(r)).flatMap((sl) => repSec(r, sl.id).items.filter((it) => String(it.auto || "").endsWith(":" + code)).map((it) => ({ sl, it }))) : []);
async function setRegion(rid, code, drop) {
  const r = S.reports.get(rid), was = r.region, a = regionLabel(was), b = regionLabel(code), patch = { region: code };
  if (a && b && r.title.includes(a)) patch.title = r.title.replace(a, b);
  if (drop) new Set(oldAuto(r, was).map((x) => x.sl.id)).forEach((k) => { patch[`sections.${k}.items`] = repSec(r, k).items.filter((it) => !String(it.auto || "").endsWith(":" + was)); });
  const how = await setRep(rid, patch, 0); BX = { rid: "", k: "", tab: "" }; AV = null; return how;
}
function openRegion(rid, after) {
  const r = S.reports.get(rid), n = oldAuto(r, r.region).length, a = regionLabel(r.region), filled = allSlides(tocOf(r)).some((sl) => String(repSec(r, sl.id).text || "").trim());
  openModal(`<div class="sheet-h">📍 임보 지역 ${a ? "바꾸기" : "고르기"}<button class="x" data-close>✕</button></div>
    <div class="lbl">${esc(r.title)} (${esc(r.ym || "")})</div><select id="rg-sel" class="inp"></select>
    ${n ? `<label class="chk mt"><input type="checkbox" id="rg-drop" checked> 전에 담은 ${esc(a)} 자동 자료 ${n}개도 빼기</label>` : ""}
    ${a ? `<p class="muted small">적어 둔 글, 생활권, 직접 담은 카드·표, 그림은 그대로 남아요.${filled ? ` 이미 ${esc(a)} 내용을 많이 적었다면 <b>+ 새 임보</b>로 따로 만드는 편이 안전해요.` : ""}</p>` : ""}
    <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="rg-go">${a ? "바꾸기" : "정하기"}</button></div>`);
  regionSelect($("rg-sel"), r.region, true); $("rg-sel").options[0].textContent = "지역 고르기";
  $("rg-go").onclick = () => busy($("rg-go"), "바꾸는 중…", async () => {
    const code = $("rg-sel").value, same = code === r.region; if (!code) return toast("지역을 골라 주세요", true);
    try { if (!same) { const how = await setRegion(rid, code, !!($("rg-drop") && $("rg-drop").checked)); toast(savedMsg(how, `📍 ${regionLabel(code)}(으)로 바꿨어요`)); } closeModal(); UI.render(); if (after) after(); }
    catch (e) { toast("저장 실패: " + errText(e), true); }
  });
}
export function openRepInfo(rid) {
  const r = S.reports.get(rid);
  openModal(`<div class="sheet-h">✏ 임보 정보<button class="x" data-close>✕</button></div>${reportForm(r)}
    <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="rf-go">저장</button></div>`, { guard: true });
  regionSelect($("rf-region"), r.region, true); $("rf-region").options[0].textContent = "지역 고르기";
  $("rf-go").onclick = () => busy($("rf-go"), "저장 중…", async () => {
    try { const moved = $("rf-region").value !== r.region, how = await setRep(rid, { title: $("rf-title").value.trim() || r.title, region: $("rf-region").value, ym: $("rf-ym").value, due: $("rf-due").value }, 0); if (moved) { BX = { rid: "", k: "", tab: "" }; AV = null; } closeModal(); toast(savedMsg(how)); UI.render(); }
    catch (e) { toast("저장 실패: " + errText(e), true); }
  });
}
async function toggleClose(rid) {
  const r = S.reports.get(rid);
  if (r.closed ? !confirm("마감을 풀까요?\n담은 카드가 다시 지금 내용을 따라가요 (굳혀 둔 내용은 사라져요).") : !confirm(`"${r.title}" 임보를 마감할까요?\n\n· 담은 카드의 지금 내용을 이 임보에 굳혀 둬요. 나중에 카드를 고쳐도 이 임보는 그대로예요.\n· 마감한 임보는 고칠 수 없고, 다음 임보를 만들 때 복사할 수 있어요.\n· 언제든 마감을 풀 수 있어요.`)) return;
  try { await flush(rid); const how = await (r.closed ? R.reopenReport(rid) : R.closeReport(rid)); toast(savedMsg(how, r.closed ? "마감을 풀었어요" : "🔒 마감했어요")); UI.render(); }
  catch (e) { toast("실패: " + errText(e), true); }
}

// ───────── 🧺 담기 창 — item: {kind:'card', id} | {kind:'snap', …} | {kind:'table', …} ─────────
export function openBasket(item, hint) {
  if (!isOwner()) return;
  const reps = repList().filter((r) => !r.closed);
  if (!reps.length) { openNewReport(() => openBasket(item, hint)); return; }
  const cur = activeRep(), act = reps.find((r) => cur && r.id === cur.id) || reps[0], card = item.kind === "card" ? S.cards.get(item.id) : null, weak = isWeak(card);
  const n = item.kind === "table" ? item.rows.length : 0, cuts = [15, 30, 60].filter((x) => x < n);
  openModal(`<div class="sheet-h">🧺 임보에 담기<button class="x" data-close>✕</button></div>
    <p><b>${esc(card ? cardTitle(card) : item.title)}</b></p>
    ${weak ? `<div class="similar">⚠ 착공 전 호재라 <b>참고</b> 표시를 붙여 담아요.</div>` : ""}
    <div class="grid2"><div><div class="lbl">어느 임보에</div><select id="bk-rep" class="inp">${reps.map((r) => `<option value="${r.id}" ${act.id === r.id ? "selected" : ""}>${esc(repName(r))}</option>`).join("")}</select></div>
      <div><div class="lbl">목차 (대분류 › 슬라이드)</div><select id="bk-sec" class="inp"></select></div></div>
    ${cuts.length ? `<div class="lbl">몇 줄까지 담을까요? <span class="muted">(지금 화면 순서대로 · PPT는 넘치면 다음 장으로 나눠요)</span></div><select id="bk-n" class="inp">${cuts.map((x) => `<option value="${x}">앞의 ${x}줄</option>`).join("")}<option value="${n}">${(item.total || n) > n ? `앞의 ${n}줄 (전체 ${item.total.toLocaleString()}줄)` : `전부 ${n}줄`}</option></select>` : ""}
    <div class="sheet-f"><button class="btn" id="bk-new">+ 새 임보</button><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="bk-go">담기</button></div>`);
  const fill = () => { const r = S.reports.get($("bk-rep").value); $("bk-sec").innerHTML = slideOptions(r, resolveSlide(r, hint)); };
  fill(); $("bk-rep").onchange = fill;
  $("bk-new").onclick = () => openNewReport(() => openBasket(item, hint));
  $("bk-go").onclick = () => busy($("bk-go"), "담는 중…", async () => {
    const rid = $("bk-rep").value, k = $("bk-sec").value;
    await R.migrateReport(S.reports.get(rid));
    const it = { ...item, ...(weak ? { ref: true } : {}), ...(cuts.length ? { rows: item.rows.slice(0, +$("bk-n").value) } : {}) };
    const res = addItem(rid, k, it, 600);
    if (res === "dup") return toast("이미 담겨 있어요", true);
    if (res === "full") return toast("이 임보에 담은 자료가 너무 많아요. 큰 표를 빼거나 새 임보에 담아 주세요", true);
    try { const how = await flush(rid); setActive(rid); closeModal(); toast(savedMsg(how, `🧺 ${slidePath(S.reports.get(rid), k)} ${res === "updated" ? "의 자료를 최신으로 바꿨어요" : "에 담았어요"}`)); UI.soft(); }
    catch (e) { toast("담기 실패: " + errText(e), true); }
  });
}

// ───────── ⚡ 이 지역 자료 한 번에 담기 ─────────
async function openGather(rid) {
  const r = S.reports.get(rid);
  if (!r.region) return openRegion(rid, () => openGather(rid));
  openModal(`<div class="sheet-h">⚡ ${esc(regionLabel(r.region))} 자료 한 번에 담기<button class="x" data-close>✕</button></div>
    ${regBtn(r)}
    <p class="muted small">고른 자료를 알맞은 슬라이드에 넣어요. 전에 이 방법으로 담은 자료는 새 값으로 바뀌고, 직접 적은 글은 건드리지 않아요.</p>
    <div id="ga-body" data-r="${esc(r.region)}"><div class="empty small-empty">자료를 모으는 중…</div></div>
    <div class="sheet-f"><span class="muted small" id="ga-n"></span><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="ga-go" disabled>🧺 담기</button></div>`);
  $("sheet").querySelector("[data-reg]").onclick = () => openRegion(rid, () => openGather(rid));
  const uid = S.user.uid, [autos, op] = await Promise.all([gather(r.region), OP.peekOp(uid, r.region).then((x) => (x.data ? x : OP.checkOp(uid, r.region))).then((x) => (x.region === r.region ? x.data : null)).catch(() => null)]);
  if (!$("ga-body") || $("ga-body").dataset.r !== r.region) return;
  const list = autos.map((g) => ({ ...g, why: g.item ? "" : "아직 자료가 없어요" }));
  const top = op ? opTop10(r, op) : null;
  list.push({ key: "top10", label: `📈 시세 TOP10 표 (한판정리 호가${top && top.list.length && top.opt.py ? " · 84㎡" : ""})`, hint: "top10", on: true, item: top && top.rows.length ? opItem(top, r, top.rows, "top10") : null, why: op ? "한판정리에 이 지역 호가가 없어요" : "아틀라스 기록을 읽지 못했어요" });
  liveCards().filter((c) => c.type === "hojae" && inRegion(c, r.region)).sort(byRecent).forEach((c) => {
    const k = KIND_LOC[c.kind] === "traffic" ? "hojae_tr" : "hojae_env";
    list.push({ key: "h" + c.id, label: `🚀 ${c.title}${isWeak(c) ? " (착공 전 → 참고)" : ""}`, hint: k, on: true, item: { kind: "card", id: c.id, title: c.title, ...(isWeak(c) ? { ref: true } : {}) } });
  });
  const has = (x) => allSlides(tocOf(r)).some((sl) => repSec(r, sl.id).items.some((it) => (x.item.auto ? it.auto === x.item.auto : it.kind === "card" && it.id === x.item.id)));
  $("ga-body").innerHTML = `<div class="ga">${list.map((x, i) => {
    const old = x.item && has(x), to = x.item ? resolveSlide(r, x.hint, true) : "";
    return `<div class="ga-r ${x.item ? "" : "off"}"><label class="chk"><input type="checkbox" data-ga="${i}" ${x.item && x.on && !(old && x.item.kind === "card") ? "checked" : ""} ${x.item ? "" : "disabled"}> ${esc(x.label)}</label>
      ${x.item ? `${old ? `<span class="chip">${x.item.kind === "card" ? "담겨 있음" : "새 값으로 바꿈"}</span>` : ""}<select class="mini" data-gt="${i}"><option value="">(담을 칸 고르기)</option>${slideOptions(r, to)}</select>` : `<span class="muted small">${esc(x.why)}</span>`}</div>`;
  }).join("")}</div>`;
  const sheet = $("sheet"), on = () => [...sheet.querySelectorAll("[data-ga]")].filter((b) => b.checked).map((b) => +b.dataset.ga);
  const count = () => { $("ga-n").textContent = `${on().length}개 고름`; $("ga-go").disabled = !on().length; };
  sheet.querySelectorAll("[data-ga]").forEach((b) => b.onchange = count); count();
  $("ga-go").onclick = () => busy($("ga-go"), "담는 중…", async () => {
    let add = 0, up = 0, skip = 0, full = 0;
    on().forEach((i) => {
      const k = sheet.querySelector(`[data-gt="${i}"]`).value; if (!k) { skip++; return; }
      const it = list[i].item;
      if (it.auto) allSlides(tocOf(S.reports.get(rid))).forEach((sl) => {   // 다른 칸에 있던 같은 자료는 옮겨 담음
        const its = repSec(S.reports.get(rid), sl.id).items; if (sl.id !== k && its.some((x) => x.auto === it.auto)) setSec(rid, sl.id, { items: its.filter((x) => x.auto !== it.auto) });
      });
      const res = addItem(rid, k, it, 600); if (res === "added") add++; else if (res === "updated") up++; else if (res === "full") full++; else skip++;
    });
    try { const how = await flush(rid); closeModal(); toast(savedMsg(how, `🧺 ${[add && `새로 ${add}개`, up && `최신으로 바꿈 ${up}개`, skip && `건너뜀 ${skip}개`, full && `자리가 없어 못 담음 ${full}개`].filter(Boolean).join(" · ")}`)); UI.render(); }
    catch (e) { toast("담기 실패: " + errText(e), true); }
  });
}

// ───────── 🗂 목차 편집 ─────────
function openTocEditor(rid) {
  const r = S.reports.get(rid);
  let draft = clone(tocOf(r));
  const has = (id) => { const s = repSec(r, id); return s.items.length || R.hasContent(r, slideById(r, id) || { id, ch: { name: "" }, name: "" }); };
  const draw = () => {
    const nums = chapNums(draft);
    $("toc-ed").innerHTML = draft.map((ch, ci) => `
      <div class="te-ch">
        <div class="te-row">
          <span class="te-num">${nums[ch.id] ? nums[ch.id] + "." : "·"}</span>
          <input class="inp te-in" data-ch="${ci}" value="${esc(ch.name)}">
          <label class="chk small" title="끄면 번호 없이 나가요 (표지·시장상황·투자금처럼)"><input type="checkbox" data-num="${ci}" ${ch.num ? "checked" : ""}> 번호</label>
          <button class="btn btn-small" data-cup="${ci}" ${ci ? "" : "disabled"}>↑</button><button class="btn btn-small" data-cdn="${ci}" ${ci < draft.length - 1 ? "" : "disabled"}>↓</button>
          <button class="btn btn-small danger" data-cdel="${ci}">🗑</button>
        </div>
        ${ch.slides.map((sl, si) => `<div class="te-row te-sl">
          <span class="te-num">└</span>
          <input class="inp te-in" data-sl="${ci}.${si}" value="${esc(sl.name)}">
          <label class="chk small" title="PPT에서 직접 채울 자리 (점선 틀)"><input type="checkbox" data-blank="${ci}.${si}" ${sl.blank ? "checked" : ""}> 빈 자리</label>
          <label class="chk small" title="등급·핵심 키워드 칸"><input type="checkbox" data-gr="${ci}.${si}" ${flagsOf(sl).grade ? "checked" : ""}> 등급</label>
          <select class="mini" data-auto="${ci}.${si}" title="자동으로 만들 표">${Object.entries(AUTO_NAMES).map(([v, n]) => `<option value="${v}" ${flagsOf(sl).auto === v ? "selected" : ""}>${v ? n : "자동 표 없음"}</option>`).join("")}</select>
          ${has(sl.id) ? `<span class="chip">자료 있음</span>` : ""}
          <button class="btn btn-small" data-sup="${ci}.${si}">↑</button><button class="btn btn-small" data-sdn="${ci}.${si}">↓</button>
          <button class="btn btn-small danger" data-sdel="${ci}.${si}">🗑</button>
        </div>`).join("")}
        <button class="btn btn-small te-add" data-sadd="${ci}">+ 슬라이드</button>
      </div>`).join("") + `<button class="btn btn-small" id="te-chadd">+ 장 (대분류)</button>`;
    const ed = $("toc-ed"), P2 = (v) => v.split(".").map(Number), change = () => { markDirty(); draw(); };
    ed.querySelectorAll("[data-ch]").forEach((i) => i.oninput = () => { draft[+i.dataset.ch].name = i.value; });
    ed.querySelectorAll("[data-sl]").forEach((i) => i.oninput = () => { const [a, b] = P2(i.dataset.sl); draft[a].slides[b].name = i.value; });
    ed.querySelectorAll("[data-num]").forEach((i) => i.onchange = () => { draft[+i.dataset.num].num = i.checked; change(); });
    ed.querySelectorAll("[data-blank]").forEach((i) => i.onchange = () => { const [a, b] = P2(i.dataset.blank); draft[a].slides[b].blank = i.checked; });
    ed.querySelectorAll("[data-gr]").forEach((i) => i.onchange = () => { const [a, b] = P2(i.dataset.gr); draft[a].slides[b].grade = i.checked; });
    ed.querySelectorAll("[data-auto]").forEach((i) => i.onchange = () => { const [a, b] = P2(i.dataset.auto); draft[a].slides[b].auto = i.value; });
    const swap = (arr, i, j) => { if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
    ed.querySelectorAll("[data-cup]").forEach((b) => b.onclick = () => { swap(draft, +b.dataset.cup, +b.dataset.cup - 1); change(); });
    ed.querySelectorAll("[data-cdn]").forEach((b) => b.onclick = () => { swap(draft, +b.dataset.cdn, +b.dataset.cdn + 1); change(); });
    // 슬라이드 ↑↓ — 장 끝에서 누르면 옆 장으로 넘어감
    const moveSl = (a, b, d) => {
      const arr = draft[a].slides, j = b + d;
      if (j >= 0 && j < arr.length) return swap(arr, b, j);
      const na = a + d; if (na < 0 || na >= draft.length) return;
      const [sl] = arr.splice(b, 1);
      d < 0 ? draft[na].slides.push(sl) : draft[na].slides.unshift(sl);
    };
    ed.querySelectorAll("[data-sup]").forEach((b) => b.onclick = () => { const [a, i] = P2(b.dataset.sup); moveSl(a, i, -1); change(); });
    ed.querySelectorAll("[data-sdn]").forEach((b) => b.onclick = () => { const [a, i] = P2(b.dataset.sdn); moveSl(a, i, 1); change(); });
    ed.querySelectorAll("[data-sdel]").forEach((b) => b.onclick = () => {
      const [a, i] = P2(b.dataset.sdel), sl = draft[a].slides[i];
      if (has(sl.id) && !confirm(`"${sl.name}"에 담은 자료·글이 있어요. 목차에서 뺄까요? (적용 전엔 되돌릴 수 있어요)`)) return;
      draft[a].slides.splice(i, 1); change();
    });
    ed.querySelectorAll("[data-cdel]").forEach((b) => b.onclick = () => {
      const ch = draft[+b.dataset.cdel];
      if (ch.slides.some((x) => has(x.id)) && !confirm(`"${ch.name}" 장에 자료·글이 있는 슬라이드가 있어요. 장 전체를 뺄까요?`)) return;
      draft.splice(+b.dataset.cdel, 1); change();
    });
    ed.querySelectorAll("[data-sadd]").forEach((b) => b.onclick = () => { draft[+b.dataset.sadd].slides.push({ id: newId("s"), name: "새 슬라이드" }); change(); });
    $("te-chadd").onclick = () => { draft.push({ id: newId("c"), name: "새 장", num: true, slides: [{ id: newId("s"), name: "새 슬라이드" }] }); change(); };
  };
  // 기본/내 양식으로 바꿀 때: 지금 자료가 든 슬라이드는 "예전 칸" 장에 남겨 둠
  const keepOld = (base) => {
    const ids = new Set(allSlides(base).map((s) => s.id));
    const left = allSlides(draft).filter((s) => !ids.has(s.id) && has(s.id)).map(({ ch, ...s }) => s);
    if (left.length) base.push({ id: newId("c"), name: "예전 칸", num: false, slides: left });
    return base;
  };
  openModal(`<div class="sheet-h">🗂 목차 편집<button class="x" data-close>✕</button></div>
    <p class="muted small">이름을 고치고 ↑↓ 로 순서를 바꿔요. 번호는 "번호"를 켠 장만 1, 2, 3… 자동으로 붙어요.</p>
    <div id="toc-ed" class="toc-ed"></div>
    <div class="sheet-f wrap">
      <button class="btn btn-small" id="te-save">💾 내 양식으로 저장</button>
      ${S.reportTpl ? `<button class="btn btn-small" id="te-mine">내 양식 불러오기</button>` : ""}
      <button class="btn btn-small" id="te-reset">처음 양식으로</button>
      <span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="te-go">적용</button></div>`, { guard: true });
  draw();
  const clean = () => draft.map((ch) => ({ ...ch, name: ch.name.trim() || "이름 없음", slides: ch.slides.map((s) => ({ ...s, name: s.name.trim() || "이름 없음" })) }));
  $("te-save").onclick = () => busy($("te-save"), "저장 중…", async () => {
    const tpl = clean();
    try { const how = await commit(() => F.setDoc(F.doc(db, "imbo_settings", "report_tpl"), { json: JSON.stringify(tpl) })); S.reportTpl = tpl; toast(savedMsg(how, "💾 내 양식으로 저장했어요 · 새 임보부터 이 목차로 만들어져요")); }
    catch (e) { toast("저장 실패: " + errText(e), true); }
  });
  const mine = $("te-mine"); if (mine) mine.onclick = () => { draft = keepOld(clone(S.reportTpl)); markDirty(); draw(); toast("내 양식을 불러왔어요 · 적용을 눌러야 반영돼요"); };
  $("te-reset").onclick = () => {
    if (!confirm("기본 목차로 되돌릴까요? 자료가 든 슬라이드 중 기본 목차에 없는 것은 '예전 칸'에 남겨 둬요.")) return;
    draft = keepOld(clone(DEFAULT_TPL)); markDirty(); draw();
  };
  $("te-go").onclick = () => busy($("te-go"), "저장 중…", async () => {
    const toc = clean();
    if (!allSlides(toc).length) return toast("슬라이드가 하나는 있어야 해요", true);
    try { const how = await setRep(rid, { toc }, 0); closeModal(); toast(savedMsg(how, "목차를 바꿨어요")); UI.render(); }
    catch (e) { toast("저장 실패: " + errText(e), true); }
  });
}

// 결론 → 💭 생각정리 카드 (이미 있으면 고치고, 예전 생각은 남김)
async function conclusionToThought(rid, text, announce) {
  const r = S.reports.get(rid), body = stripMarks(String(text || "").trim());
  if (!body) { if (announce) toast("결론을 먼저 적어 주세요", true); return; }
  const title = `${r.title} 결론`, prev = r.thoughtId && S.cards.get(r.thoughtId);
  let how = "server";
  if (prev && !prev.deleted) {
    if (prev.body === body) { if (announce) toast("이미 같은 내용으로 저장돼 있어요"); return; }
    const history = [{ title: prev.title || "", body: prev.body, at: prev.updatedAt || prev.createdAt }, ...(prev.history || [])].slice(0, 50);
    how = await saveCard(prev, { title, body, history, region: r.region || prev.region || "" });
  } else {
    const ref = F.doc(F.collection(db, "imbo_cards")), now = Date.now();
    how = await commit(() => F.setDoc(ref, { type: "thought", title, body, locs: [], region: r.region || "", free: ["임보결론"], links: [], history: [], star: false, private: true, deleted: false, deletedAt: null, createdAt: now, updatedAt: now }));
    await setRep(rid, { thoughtId: ref.id }, 0);
  }
  if (announce && how) toast(savedMsg(how, "💭 생각정리에 저장했어요 (🔒 나만 보기)"));
}

// ───────── 🔗 단지 아틀라스에서 가져오기 (읽기만) ─────────
const AT_TABS = [["op", "🧩 한판정리"], ["trk", "📈 시세트래킹"], ["yard", "🥇 1등뽑기"], ["land", "🏛 랜드마크"], ["one", "📄 원페이지 글"], ["grp", "🧮 시세그룹핑"]];
const AT_HINT = { trk: "top3", op: "price_list", yard: "front_list", land: "grade", one: "front_onepage", grp: "grouping" };
// 지금 가진 자료 (이 PC의 것 또는 받아 둔 것). 새 자료 확인은 atlas.js 의 check 가 뒤에서 함
const atNow = () => ({ cloud: AT.AS.data ? { data: AT.AS.data } : null, grouping: AT.AS.grouping });
const atlasOpen = () => !!$("at-body");
const pyOf = (it) => (it.pyeong ? String(it.pyeong).replace(/평$/, "") : AT.toPyeong(it.g));
// 고른 단지 → 장표의 표 줄 (가격순 나열 · 단지 내/간 저평가 · 투자후보 리스트)
const AT_TB = new Set(["price_list", "in_low", "btw_low", "front_list"]);
const atRow = (x, op) => { const s = op ? x.s : x.q && x.q.s, r = op ? x.r : x.q && x.q.r; return { name: (op ? x.it.nm : x.it.name) || "", zone: x.it.zone || x.it.dn || "", size: String(op ? x.py : pyOf(x.it)), sale: AT.eok(s), rent: AT.eok(r), gap: s != null && r != null ? AT.eok(s - r) : "", rate: s && r ? Math.round((r / s) * 100) + "%" : "", s }; };
function toRows(kind, list, old, max, area) {
  let l;
  if (kind === "btw_low") { l = []; const nm = (x) => `${x.name} ${x.size}평 ${x.sale}억`; for (let i = 0; i < list.length; i += 2) { const a = list[i], b = list[i + 1]; l.push({ name: nm(a), ...(b ? { b: nm(b), ...(a.s && b.s ? { gap: AT.eok(Math.abs(a.s - b.s)) + "억" } : {}) } : {}) }); } }
  else l = list.map((x) => (kind === "in_low" ? { name: x.name, size: x.size, sale: x.sale, rent: x.rent, rate: x.rate } : { ...(kind === "front_list" ? { area } : { zone: x.zone }), name: x.name, size: x.size, sale: x.sale, rent: x.rent, gap: x.gap }));
  const key = (x) => [x.name, x.b, x.size].join("|"), have = new Set(old.map(key)), add = l.filter((x) => !have.has(key(x))), rows = [...old, ...add].slice(0, max);
  return { rows, add: rows.length - old.length, left: old.length + add.length - rows.length };
}
// ── 한판정리 호가 목록 (임보 지역만) ── o = { py: 평형, hh: 세대수, lo·hi: 가격대(억), by: 순서, n: 몇 곳 }
const OP_BY = { top: "비싼 순", low: "싼 순", gap: "갭 작은 순", up: "많이 오른 순", down: "많이 내린 순" }, OP_PY = [["", "모든 평형"], ["59", "59㎡"], ["74", "74㎡"], ["84", "84㎡"], ["big", "대형(37평~)"]];
const opDef = (k = "") => (k === "top10" ? { py: "84", hh: 0, lo: "", hi: "", by: "top", n: 10 } : { py: "", hh: 0, lo: "", hi: "", by: "top", n: 30 });
function opTable(r, data, o0) {
  const o = { ...opDef(), ...(o0 || {}) }, { list: all, none } = OP.opRows(data), hasD = all.some((x) => x.d != null); if (!hasD && ["up", "down"].includes(o.by)) o.by = "top";
  const inPy = (x) => !o.py || (o.py === "big" ? x.py >= 37 : x.bin === o.py), lo = parseFloat(o.lo) * 10000, hi = parseFloat(o.hi) * 10000;
  let l = all.filter((x) => inPy(x) && (!+o.hh || (x.it.hh || 0) >= +o.hh) && !(x.s < lo) && !(x.s > hi));
  if (o.by === "up") l = l.filter((x) => x.d > 0); if (o.by === "down") l = l.filter((x) => x.d < 0); if (o.by === "gap") l = l.filter((x) => x.gap != null);
  l.sort({ top: (a, b) => b.s - a.s, low: (a, b) => a.s - b.s, gap: (a, b) => a.gap - b.gap, up: (a, b) => b.pct - a.pct, down: (a, b) => a.pct - b.pct }[o.by]);
  const total = l.length; if (+o.n) l = l.slice(0, +o.n);
  const yms = [...new Set(l.map((x) => x.ym))].sort(), when = yms.length ? (yms.length > 1 ? `${AT.ymDot(yms[0])}~${AT.ymDot(yms[yms.length - 1])}` : AT.ymDot(yms[0])) : "", chg = l.some((x) => x.d != null), sg = (v) => (v > 0 ? "+" : ""), top = yms[yms.length - 1] || "";
  return { op: true, hasCol: chg, opt: o, list: l, all: all.length, total, none, hasD, ym: top, pyN: Object.fromEntries(OP_PY.map(([k]) => [k, all.filter((x) => !k || (k === "big" ? x.py >= 37 : x.bin === k)).length])),
    title: `한판정리 호가 — ${regionLabel(r.region)} ${o.py === "big" ? "대형 " : o.py ? o.py + "㎡ " : ""}${OP_BY[o.by]} (${when})`,
    headers: ["단지", "동", "평형", "매매(억)", "전세(억)", "갭(억)", ...(chg ? ["변화(억)", "변화율"] : []), "연식", "세대수"],
    rows: l.map((x) => [x.it.nm || "", x.it.dn || "", `${x.py}평`, AT.eok(x.s), AT.eok(x.r) + (x.rym ? ` (${AT.ymDot(x.rym).slice(2)})` : ""), AT.eok(x.gap), ...(chg ? [x.d == null ? "" : sg(x.d) + (AT.eok(x.d) || "0"), x.pct == null ? "" : `${sg(x.pct)}${x.pct.toFixed(1)}%`] : []), x.it.yr || "", x.it.hh || ""].map(String)),
    src: `단지 아틀라스 한판정리 (네이버 호가 수집, ${when})` };
}
const opItem = (T, r, rows, k) => ({ kind: "table", ...(k === "top10" ? { auto: `top10:${r.region}` } : {}), title: `아틀라스 — ${T.title}`, headers: T.headers, rows, src: T.src, base: T.ym ? `${String(T.ym).slice(0, 4)}-${String(T.ym).slice(4)}` : "" });
// ⚡ 한 번에 담기용 시세 TOP10: 84㎡ 비싼 순 (84가 3곳보다 적으면 모든 평형)
function opTop10(r, data) { let T = opTable(r, data, opDef("top10")); if (T.list.length < 3) T = opTable(r, data, { ...opDef("top10"), py: "" }); return T; }
// 탭별 표 만들기 → { title, headers, rows, src, … }
function atlasTable(tab, d, r, onlyHere, sel) {
  const data = (d.cloud && d.cloud.data) || {}, kin = kinCodes(r.region);
  const here = (code) => !onlyHere || !r.region || kin.includes(String(code || "").slice(0, 5));
  const tracked = () => (data["apt.tracking.v1"] || []).filter((it) => here(it.code || it.id) && it.status !== "hide");
  if (tab === "trk") {
    const list = tracked().map((it) => {
      const q = AT.lastQuote(it.quotes);
      return { it, q, row: [it.name, `${pyOf(it)}평`, it.buildYear || "", it.households || "", it.zone || "", q ? AT.eok(q.s) : "", q ? AT.eok(q.r) : "", q && q.s != null && q.r != null ? AT.eok(q.s - q.r) : "", q ? AT.ymDot(q.ym) : ""] };
    }).sort((a, b) => ((b.q && b.q.s) || 0) - ((a.q && a.q.s) || 0));
    return { title: "시세트래킹 단지 (매매 높은 순)", headers: ["단지", "평형", "연식", "세대수", "생활권", "매매(억)", "전세(억)", "갭(억)", "기준월"], rows: list.map((x) => x.row), list, src: "단지 아틀라스 시세트래킹 (내 호가 기록)" };
  }
  if (tab === "yard") {
    const picks = data["apt.yardPicks.v1"] || {}, cx = data["apt.yard.v1"] || {};
    const yms = Object.keys(picks).map(Number).sort((a, b) => b - a);
    const ym = sel && yms.includes(+sel) ? +sel : yms[0];
    const rows = [];
    Object.entries((ym && picks[ym]) || {}).sort((a, b) => +a[0] - +b[0]).forEach(([grp, g]) => Object.entries(g).sort((a, b) => +b[0] - +a[0]).forEach(([lo, p]) => {
      const c = cx[p.id] || cx[String(p.id).split("#")[0]] || Object.values(cx).find((x) => x.name === p.name) || {};
      if (!here(c.code || p.id)) return;
      rows.push([`${grp}형`, `${AT.eok(+lo)}~${AT.eok(p.hi)}억`, p.name || "", [c.sgg, c.dong].filter(Boolean).join(" ")]);
    }));
    return { title: `1등뽑기 ${ym ? AT.ymDot(ym) : ""}`, headers: ["평형", "가격대", "🥇 1등 단지", "지역"], rows, src: "단지 아틀라스 1등뽑기", yms, ym };
  }
  if (tab === "land") {
    const map = data["apt.land.v1"] || {}, ord = { S: 0, A: 1, B: 2 };
    const rows = Object.entries(map).filter(([id]) => here(id)).map(([id, l]) => {
      const q = AT.lastQuote(l.quotes), g = AT.parseId(id).g;
      return [l.grade || "", l.name || "", [l.sgg, l.dong].filter(Boolean).join(" "), g ? `${AT.toPyeong(g)}평` : "", q ? AT.eok(q.s) : "", q ? AT.eok(q.r) : "", q ? AT.ymDot(q.ym) : ""];
    }).sort((a, b) => (ord[a[0]] ?? 9) - (ord[b[0]] ?? 9) || (+b[4] || 0) - (+a[4] || 0));
    return { title: "랜드마크 단지", headers: ["등급", "단지", "지역", "평형", "매매(억)", "전세(억)", "기준월"], rows, src: "단지 아틀라스 랜드마크" };
  }
  if (tab === "one") {
    const pages = data["apt.onepage.v1"] || {};
    const keys = Object.keys(pages).filter((k) => here(k.split("|")[0])).sort((a, b) => +b.split("|")[1] - +a.split("|")[1]);
    const key = sel && keys.includes(sel) ? sel : keys[0];
    const t = (key && pages[key].t) || {};
    const parts = [["sum", "지역정리"], ["risk", "리스크"], ["mine", "내 생각"]].filter(([k]) => (t[k] || "").trim());
    return { title: "원페이지 글", rows: [], keys, key, text: parts.map(([k, n]) => `[${n}]\n${t[k].trim()}`).join("\n\n"), src: `단지 아틀라스 원페이지${key ? " (" + AT.ymDot(key.split("|")[1]) + ")" : ""}` };
  }
  const st = d.grouping; if (!st || !(st.boards || []).length) return { title: "시세그룹핑", rows: [], headers: [], none: true };
  const bi = sel != null && st.boards[+sel] ? +sel : (st.cur || 0), b = st.boards[bi];
  const rows = (b.bands || []).map((band) => [`${band.lo}~${band.hi}억`, ...(b.zones || []).map((z) => String((b.cells || {})[`${band.lo}|${z.id}`] || "").replace(/\n/g, ", "))])
    .filter((row) => row.slice(1).some((v) => v.trim()));
  return { title: `시세그룹핑 — ${b.name}`, headers: ["가격대", ...(b.zones || []).map((z) => z.name)], rows, src: "단지 아틀라스 시세그룹핑 (이 PC)", boards: st.boards.map((x) => x.name), bi };
}
// 창 위쪽 한 줄: 연결 상태 · 어느 자료를 보고 있는지 · 새 자료
function atlasStat(A = AT.AS) {
  const from = { here: "이 기기의 아틀라스", copy: "지난번에 받은 자료", cloud: "구글에서 받은 자료" }[A.src] || "", when = A.at ? ` · 마지막 동기화 ${localTime(A.at)}` : "";
  const line = (cls, t, btn = "") => `<div class="at-stat ${cls}"><span>${t}</span>${btn}</div>`;
  if (A.next) return line("new", "🔔 <b>더 새로운 자료가 있어요.</b> 지금 보는 표는 그대로 두었어요.", `<button class="btn btn-small btn-gold-s" id="at-swap">새 자료로 바꾸기</button>`);
  if (A.st === "load") return line("", `⏳ ${A.data ? "새 자료를 뒤에서 받는 중" : "처음 한 번 자료를 받는 중"} ${A.done}/${A.total}${A.data ? ` <span class="muted">— 아래 표는 ${from}예요</span>` : ""}`) + `<div class="at-bar"><i style="width:${A.total ? (A.done / A.total) * 100 : 0}%"></i></div>`;
  if (A.st === "check") return line("", `${A.data ? `${from}${when} <span class="muted">— 새 자료가 있는지 확인하는 중</span>` : "⏳ 아틀라스에 연결하는 중"}`);
  if (A.st === "err") return line("bad", `⚠ ${esc(AT.whyText(A.err))}${A.data ? `<br><span class="muted">아래 표는 ${from}${when}</span>` : ""}`);
  return A.st === "ok" ? line("ok", `✅ 최신이에요 <span class="muted">${from}${when}</span>`) : line("", `${from}${when}`);
}
const opHead = (T) => { const o = T.opt, sel = (k, l) => `<select class="mini" data-opo="${k}">${l.map(([v, n]) => `<option value="${v}" ${String(o[k]) === String(v) ? "selected" : ""}>${n}</option>`).join("")}</select>`;
  return T.all ? `<div class="row wrap op-f">${sel("py", OP_PY.map(([k, n]) => [k, `${n} ${T.pyN[k]}`]))}${sel("hh", [[0, "세대수 전체"], [100, "100세대 이상"], [300, "300세대 이상"], [500, "500세대 이상"], [1000, "1,000세대 이상"]])}
    <span class="op-r"><input class="inp" type="number" min="0" step="0.5" data-opo="lo" value="${esc(o.lo)}" placeholder="최저" aria-label="최저 매매가(억)">~<input class="inp" type="number" min="0" step="0.5" data-opo="hi" value="${esc(o.hi)}" placeholder="최고" aria-label="최고 매매가(억)">억</span>
    ${sel("by", Object.entries(OP_BY).filter(([k]) => T.hasD || !["up", "down"].includes(k)))}${sel("n", [[10, "10곳"], [20, "20곳"], [30, "30곳"], [50, "50곳"], [100, "100곳"], [0, "모두"]])}</div>` : ""; };
const atlasShell = (tab, box) => `<div id="at-stat"></div>
    <div class="pills nomb" id="at-tabs">${AT_TABS.map(([k, n]) => `<button class="pill ${box ? "sm" : ""} ${k === tab ? "on" : ""}" data-attab="${k}">${n}</button>`).join("")}</div>
    <div id="at-body" class="at-body"><div class="empty small-empty">불러오는 중…</div></div>
    <div class="${box ? "row wrap" : "sheet-f wrap"}"><button class="btn btn-small" id="at-reload">↻ 다시 읽기</button><span class="spacer"></span>
      <select id="at-to" class="inp at-to"></select><button class="btn btn-gold-s ${box ? "btn-small" : ""}" id="at-go" disabled>🧺 담기</button></div>`;
function openAtlas(rid) {
  const V = { tab: S.atTab || "op", sel: null, picked: null }; V.here = V.tab !== "yard";
  let off = null;
  openModal(`<div class="sheet-h">🔗 단지 아틀라스에서 가져오기<button class="x" data-close>✕</button></div>
    <p class="muted small">아틀라스 자료는 <b>읽기만</b> 해요 (아틀라스 쪽은 바뀌지 않아요). 가져온 표·글은 이 임보에 복사돼요.</p>${atlasShell(V.tab)}`, { onClose: () => { if (off) off(); } });
  off = mountAtlas($("sheet"), rid, V);
}
// root 안에 아틀라스 화면을 붙임. V = { tab, here, sel, picked } 는 다시 그려도 이어짐. slide: 자료함이면 지금 장표
function mountAtlas(root, rid, V, slide = "") {
  const r = S.reports.get(rid), uid = S.user.uid, $ = (id) => root.querySelector("#" + id);
  const st = () => (V.tab === "op" ? OP.OS : AT.AS), ver = () => `${V.tab === "op" ? "op" : "at"}${st().v}`;     // 지금 탭이 보는 자료 (한판정리는 따로 읽음)
  let drawn = "", ready = !!AT.AS.data, opReady = OP.OS.region === r.region && !!OP.OS.data, off = null;
  const opts = (l, cur, f = AT.ymDot) => l.map((y) => `<option value="${y}" ${y === cur ? "selected" : ""}>${f(y)}</option>`).join("");
  const stat = () => {
    if (!$("at-stat")) return;
    const op = V.tab === "op", A = st();
    $("at-stat").innerHTML = op && !r.region ? "" : atlasStat(A);
    const w = $("at-swap"); if (w) w.onclick = () => (op ? OP.takeOp() : AT.takeNext());
    $("at-reload").disabled = ["check", "load"].includes(A.st);
  };
  const draw = () => {
    if (!$("at-body")) return;
    const d = atNow(), op = V.tab === "op"; drawn = ver();
    const T = op ? opTable(r, r.region && OP.OS.region === r.region ? OP.OS.data : null, V.op || (V.op = opDef(slide))) : atlasTable(V.tab, d, r, V.here, V.sel);
    const tgt = $("at-to"), keep = tgt.dataset.tab === V.tab ? tgt.value : "";
    tgt.innerHTML = slideOptions(r, keep || slide || resolveSlide(r, AT_HINT[V.tab])); tgt.dataset.tab = V.tab;
    const head = op ? opHead(T) : `<div class="row wrap">${V.tab !== "grp" ? `<label class="chk small"><input type="checkbox" id="at-here" ${V.here ? "checked" : ""}> 이 임보 지역(${esc(regionLabel(r.region) || "지역 없음")})만</label>` : ""}
      ${V.tab === "yard" && T.yms.length ? `<select id="at-sel" class="mini">${opts(T.yms, T.ym)}</select>` : ""}
      ${T.keys && T.keys.length ? `<select id="at-sel" class="mini">${T.keys.map((k) => `<option value="${esc(k)}" ${k === T.key ? "selected" : ""}>${esc(regionLabel(k.split("|")[0]))} ${AT.ymDot(k.split("|")[1])}</option>`).join("")}</select>` : ""}
      ${T.boards ? `<select id="at-sel" class="mini">${T.boards.map((n, i) => `<option value="${i}" ${i === T.bi ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>` : ""}</div>`;
    let body, ok = true;
    const empty = (t, m = "") => { ok = false; return `<div class="empty small-empty">${t}${m ? `<br><span class="muted">${m}</span>` : ""}</div>`; };
    const busyNow = !(op ? opReady : ready) || ["check", "load"].includes(st().st), place = regionLabel(r.region) || "이 지역";
    if (op && !r.region) body = empty("임보의 지역을 먼저 골라 주세요.", `<button class="btn btn-small mt" data-reg>📍 지역 고르기</button>`);
    else if (op && !(OP.OS.region === r.region && OP.OS.data)) body = busyNow ? empty("한판정리 호가를 읽는 중이에요…", `${esc(place)} 자료만 골라서 읽어요.`) : empty("보여 줄 자료가 없어요.", "위의 안내를 확인한 뒤 ↻ 다시 읽기를 눌러 주세요.");
    else if (op && !T.all) body = empty(`한판정리에 ${esc(place)} 호가가 아직 없어요.`, `단지 아틀라스 › 한판정리에서 ${esc(place)}를 먼저 수집해 주세요. 수집한 뒤 ↻ 다시 읽기를 누르면 나와요.<br><a class="btn btn-small mt" href="../apt-dashboard-pro/" target="_blank" rel="noopener">🏙 단지 아틀라스 열기 ↗</a>`);
    else if (op && !T.rows.length) body = empty("조건에 맞는 단지가 없어요.", `모두 ${T.all}개 중에서 골라요. 평형·세대수·가격대를 넓혀 보세요.`);
    else if (V.tab !== "grp" && !op && !d.cloud) body = busyNow ? empty("자료를 받는 중이에요…", "이 기기에서 처음 한 번만 기다리면, 다음부터는 바로 보여요.") : empty("보여 줄 자료가 없어요.", "위의 안내를 확인한 뒤 ↻ 다시 읽기를 눌러 주세요.");
    else if (!op && T.none) body = empty("이 PC에 시세그룹핑 표가 없어요.", "시세그룹핑은 동기화가 안 돼서, 그룹핑을 만든 <b>그 PC·그 브라우저</b>에서만 가져올 수 있어요.");
    else if (V.tab === "one") { ok = !!(T.text || "").trim(); body = T.keys.length ? `<pre class="at-pre">${esc(T.text || "(이 달은 적은 글이 없어요)")}</pre><p class="muted small">담기를 누르면 고른 슬라이드의 <b>내 글</b> 끝에 붙어요.</p>` : empty(`연결은 됐어요. 다만 ${V.here ? esc(place) + "에 " : ""}적어 둔 원페이지 글이 없어요.`, V.here ? `"이 임보 지역만"을 끄면 다른 지역도 보여요.` : ""); }
    else if (!T.rows.length) body = empty(`연결은 됐어요. 다만 ${V.here && V.tab !== "grp" ? esc(place) + "에 " : ""}기록해 둔 단지가 없어요.`, V.here && V.tab !== "grp" ? `"이 임보 지역만"을 끄면 다른 지역도 보여요.` : "");
    else {
      const ck = op || V.tab === "trk";
      if (V.tab === "trk" && (!V.picked || V.picked.length !== T.rows.length)) V.picked = T.rows.map(() => true);
      if (op) { V.off = V.off || new Set(); V.picked = T.list.map((x) => !V.off.has(x.id)); }      // 거르기를 바꿔도 뺀 단지는 기억함
      const col = (v) => (/^\+/.test(v) ? "up" : /^-/.test(v) ? "down" : ""), nOn = ck ? V.picked.filter(Boolean).length : 0;
      body = `<div class="xwrap at-tbl"><table class="xt"><thead><tr>${ck ? `<th><input type="checkbox" id="at-all" aria-label="모두 고르기" ${V.picked.every(Boolean) ? "checked" : ""}></th>` : ""}${T.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
        <tbody>${T.rows.map((row, i) => `<tr>${ck ? `<td><input type="checkbox" data-atp="${i}" ${V.picked[i] ? "checked" : ""}></td>` : ""}${row.map((v, j) => `<td class="${op && T.hasCol && (j === 6 || j === 7) ? col(v) : ""}">${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <p class="muted small">${op ? `<b id="at-n">${nOn}</b>곳 고름 · 조건에 맞는 ${T.total}곳 중 ${T.rows.length}곳 표시${T.none ? ` · 매매 호가가 없는 ${T.none}개는 뺐어요` : ""}${T.hasD ? "" : " · 다음 달에 한 번 더 수집하면 변화 칸이 저절로 생겨요"} · ` : `${T.rows.length}줄 · `}${ck ? "TOP3·저환수원·가격순·저평가·투자후보 장표를 고르면 표 대신 후보 줄로 들어가요 · " : ""}PPT에서는 넘치면 다음 장으로 나눠 나가요.</p>
        ${V.tab === "trk" && T.list.some((x) => x.it.zone) ? `<button class="btn btn-small" id="at-zones">🧭 생활권 목록 가져오기</button>` : ""}`;
    }
    $("at-body").innerHTML = head + body;
    $("at-body").querySelectorAll("[data-atp]").forEach((cb) => cb.onchange = () => { const i = +cb.dataset.atp; V.picked[i] = cb.checked; if (op) { cb.checked ? V.off.delete(T.list[i].id) : V.off.add(T.list[i].id); $("at-n").textContent = V.picked.filter(Boolean).length; } });
    const all = $("at-all"); if (all) all.onchange = () => { V.picked = V.picked.map(() => all.checked); if (op) T.list.forEach((x) => (all.checked ? V.off.delete(x.id) : V.off.add(x.id))); draw(); };
    const hc = $("at-here"); if (hc) hc.onchange = () => { V.here = hc.checked; V.picked = null; V.sel = null; draw(); };
    const sc = $("at-sel"); if (sc) sc.onchange = () => { V.sel = sc.value; draw(); };
    $("at-body").querySelectorAll("[data-opo]").forEach((x) => x.onchange = () => { V.op = { ...V.op, [x.dataset.opo]: x.value }; draw(); });
    root.querySelectorAll("[data-reg]").forEach((b) => b.onclick = () => openRegion(rid, slide ? null : () => openAtlas(rid)));
    const zb = $("at-zones"); if (zb) zb.onclick = async () => {
      const have = new Set((S.reports.get(rid).zones || []).map((z) => (z.name || "").trim())), by = new Map();
      T.list.forEach(({ it, q }) => { const z = (it.zone || "").trim(); if (!z) return; const cur = by.get(z); if (!cur || ((q && q.s) || 0) > ((cur.q && cur.q.s) || 0)) by.set(z, { it, q }); });
      const add = [...by].filter(([z]) => !have.has(z)).map(([z, x]) => ({ id: newId("z"), name: z, leader: x.it.name }));
      if (!add.length) return toast("새로 가져올 생활권이 없어요");
      try { const how = await setRep(rid, { zones: [...(S.reports.get(rid).zones || []), ...add] }, 0); toast(savedMsg(how, `🧭 생활권 ${add.length}개를 가져왔어요 (대장 = 매매 호가 가장 높은 단지)`)); } catch (e) { toast("실패: " + errText(e), true); }
    };
    $("at-go").disabled = !ok;
    $("at-go").onclick = () => busy($("at-go"), "담는 중…", async () => {
      const k = $("at-to").value; if (!k) return;
      const cur = S.reports.get(rid), s = repSec(cur, k), sl = slideById(cur, k), auto = sl ? flagsOf(sl).auto : "";
      let how, note = "";
      try {
        if (V.tab === "one") how = await setSec(rid, k, { text: (s.text ? s.text.replace(/\s*$/, "") + "\n\n" : "") + T.text + `\n(출처: ${T.src})` }, 0);
        else if ((op || V.tab === "trk") && ROWDEFS[auto]) {
          const f = ROWDEFS[auto].field, rows = [...(s[f] || [])], want = T.list.filter((_, i) => V.picked[i]); let left = 0;
          want.map((x) => (op ? { name: x.it.nm || "", size: String(x.py), price: `${AT.eok(x.s)}/${AT.eok(x.r)}` } : { name: x.it.name, size: String(pyOf(x.it)), price: x.q ? `${AT.eok(x.q.s)}/${AT.eok(x.q.r)}` : "" })).forEach((t) => {
            if (rows.some((x) => x.name === t.name && (!op || String(x.size) === t.size))) return;
            if (rows.length >= ROWDEFS[auto].max) { left++; return; }
            rows.push(t);
          });
          if (left) note = ` (자리가 ${ROWDEFS[auto].max}개라 ${left}곳은 뺐어요)`;
          keepOld(rid, k, true); how = await setSec(rid, k, { [f]: rows }, 0);
        } else if ((op || V.tab === "trk") && sl && AT_TB.has(R.hintOf(sl)) && R.formOf(sl)) {
          const want = T.list.filter((_, i) => V.picked[i]); if (!want.length) return toast("고른 단지가 없어요", true);
          const res = toRows(R.hintOf(sl), want.map((x) => atRow(x, op)), (s.tb || []).filter((q) => Object.values(q || {}).some((v) => String(v).trim())), R.formOf(sl).t.max, regionLabel(cur.region));
          note = ` · 표에 ${res.add}줄${res.left ? ` (자리가 모자라 ${res.left}줄은 뺐어요)` : ""}`; if (!res.add) return toast("이미 표에 있는 단지예요", true);
          keepOld(rid, k, true); how = await setSec(rid, k, { tb: res.rows, tbSrc: T.src }, 0);
        } else {
          const rows = op || V.tab === "trk" ? T.rows.filter((_, i) => V.picked[i]) : T.rows;
          if (!rows.length) return toast("고른 줄이 없어요", true);
          const res = addItem(rid, k, op ? opItem(T, r, rows, k) : { kind: "table", title: `아틀라스 — ${T.title}`, headers: T.headers, rows, src: T.src }, 600);
          if (res === "full") return toast("이 임보에 담은 자료가 너무 많아요. 큰 표를 빼거나 새 임보에 담아 주세요", true);
          how = await flush(rid);
        }
        if (!slide) { S.atTab = V.tab; setActive(rid); closeModal(); } toast(savedMsg(how, `🧺 ${slidePath(S.reports.get(rid), k)} 에 담았어요${note}`)); if (slide) UI.render(); else openSec(k);
      } catch (e) { toast("담기 실패: " + errText(e), true); }
    });
  };
  const run = () => { try { draw(); } catch (e) { console.warn(e); if ($("at-body")) $("at-body").innerHTML = `<div class="empty small-empty">읽기 실패: ${esc(e.message)}</div>`; } };
  root.querySelectorAll("[data-attab]").forEach((b) => b.onclick = () => {
    V.tab = b.dataset.attab; if (!slide) S.atTab = V.tab; V.sel = null; V.picked = null; V.here = V.tab !== "yard";
    root.querySelectorAll("[data-attab]").forEach((x) => x.classList.toggle("on", x === b)); stat(); run(); if (V.tab === "op") startOp();
  });
  // 상태가 바뀔 때마다: 위 한 줄만 고치고, 자료가 정말 바뀌었을 때만 표를 다시 그림 (고르던 것이 풀리지 않게)
  off = AT.onAtlas(() => { if (!root.isConnected) return off(); stat(); if (ver() !== drawn) { V.picked = null; run(); } else if (!st().data) run(); });
  const swap = () => !atlasOpen();
  const startOp = (force) => { if (!r.region) return; OP.peekOp(uid, r.region).then(() => { opReady = true; if (!root.isConnected) return; const p = OP.checkOp(uid, r.region, force ? { force: true } : { swap }); stat(); if (ver() !== drawn || !st().data) run(); return p; }); };
  $("at-reload").onclick = async () => { if (V.tab === "op") return startOp(true); await AT.peek(uid); AT.check(uid, { force: true }); };
  stat(); if (V.tab === "op") { run(); startOp(); } else if (ready) run();
  AT.peek(uid).then(() => { ready = true; const p = AT.check(uid, { swap }); stat(); if (ver() !== drawn || !st().data) run(); return p; });
  return () => off();
}

// ───────── 🖼 그림 칸 (글 아래) ─────────
let PS = { k: "", key: "" };                     // 그림을 넣을 자리 (장표마다)
function slotNow(r, cur) {
  const l = R.slotsOf(r, cur);
  if (PS.k !== cur.id || !l.find((x) => x.key === PS.key)) PS = { k: cur.id, key: (l.find((x) => x.max <= 4 && !R.picsAt(r, x.key).length) || l[l.length - 1]).key };
  return PS.key;
}
const PST = { up: "⏫ 올리는 중", wait: "📱 이 기기에만 있어요", deny: "⚠ 구글에 저장하지 못했어요 (이 기기에만)" };
function picsHTML(r, cur, shut) {
  const slots = R.slotsOf(r, cur), on = slotNow(r, cur), total = R.picList(r).length, many = slots.length > 1;
  return `<div class="pb-h"><span class="lbl0">🖼 그림</span><span class="muted small">${shut ? "" : `캡처한 뒤 <b>Ctrl+V</b> · 끌어놓기 · 파일 고르기${many ? " · 네모 칸을 눌러 넣을 자리를 고르세요" : ""}`}</span>
      <span class="spacer"></span>${total ? `<button class="btn btn-small" type="button" data-pzip title="이 임보에 붙인 그림을 모두 내려받아요">⬇ 임보 그림 모두 받기 (${total})</button>` : ""}</div>
    ${slots.map((x) => { const l = R.picsAt(r, x.key); return `<div class="pslot2 ${!shut && many && x.key === on ? "on" : ""}" data-ps="${esc(x.key)}">
      ${x.label ? `<div class="pl2">${esc(x.label)}${many && !shut && x.key === on ? ` <span class="chip">여기에 넣어요</span>` : ""}</div>` : ""}
      <div class="pgrid2">${l.map((m, i) => { const st = PX.picState(m), p = PX.picNow(m.id); return `<figure class="pfig" data-pid="${m.id}">
          <button type="button" class="pimg" data-pv="${m.id}" aria-label="크게 보기">${p ? `<img src="${p.data}" alt="${esc(m.cap || "붙인 그림")}">` : `<span class="muted small">불러오는 중…</span>`}</button>
          ${st === "ok" ? "" : `<div class="pst ${st}">${PST[st]}</div>`}
          ${shut ? (m.cap ? `<figcaption>${esc(m.cap)}</figcaption>` : "") : `<input class="inp" data-pcap="${m.id}" maxlength="60" placeholder="그림 설명 (선택)" value="${esc(m.cap || "")}">
          <div class="row pbt">${l.length > 1 ? `<button type="button" class="btn btn-small" data-pmv="${m.id}|-1" ${i ? "" : "disabled"} aria-label="앞으로">◀</button><button type="button" class="btn btn-small" data-pmv="${m.id}|1" ${i < l.length - 1 ? "" : "disabled"} aria-label="뒤로">▶</button>` : ""}<span class="spacer"></span><button type="button" class="btn btn-small danger" data-prm="${m.id}">빼기</button></div>`}</figure>`; }).join("")}
        ${shut || l.length >= x.max ? "" : `<button type="button" class="padd" data-padd="${esc(x.key)}">＋ 그림 넣기</button>`}</div></div>`; }).join("")}
    <input type="file" id="pic-file" accept="image/*" ${many ? "" : "multiple"} hidden>`;
}
const PX2 = { rid: "", k: "" };                  // 지금 화면의 그림 칸 (붙여넣기가 어디로 갈지)
function drawPics() {
  const el = $("pbox"), r = S.reports.get(PX2.rid), cur = r && slideById(r, PX2.k); if (!el || !cur) return;
  const a = document.activeElement; if (a && a.dataset && a.dataset.pcap && el.contains(a)) { a.addEventListener("blur", () => setTimeout(drawPics, 0), { once: true }); return; }   // 설명을 적는 중이면 나중에
  el.innerHTML = picsHTML(r, cur, !!r.closed); bindPics(PX2.rid, cur);
}
PX.onPics(drawPics);
function bindPics(rid, cur) {
  PX2.rid = rid; PX2.k = cur.id;
  const el = $("pbox"), r = S.reports.get(rid), $$ = (q, f) => el.querySelectorAll(q).forEach(f); if (!el) return;
  const slots = R.slotsOf(r, cur), keyOf = (id) => slots.find((x) => R.picsAt(r, x.key).some((m) => m.id === id)).key;
  slots.forEach((x) => R.picsAt(r, x.key).forEach((m) => { if (!PX.picNow(m.id)) PX.loadPic(rid, m).then((p) => {
    const f = el.querySelector(`[data-pv="${m.id}"]`); if (f) f.innerHTML = p ? `<img src="${p.data}" alt="${esc(m.cap || "붙인 그림")}">` : `<span class="muted small">${m.n ? "그림을 불러오지 못했어요" : "다른 기기에 있는 그림이에요. 그 기기에서 임보를 열면 올라와요"}</span>`; }); }));
  $$("[data-pzip]", (b) => b.onclick = () => savePics(rid, b));
  $$("[data-pv]", (b) => b.onclick = () => { const p = PX.picNow(b.dataset.pv); if (p) openModal(`<div class="sheet-h">🖼 그림 보기<button class="x" data-close>✕</button></div><img class="pbig" src="${p.data}" alt="">`, { wide: true }); });
  if (r.closed) return;
  $$("[data-ps]", (d) => d.addEventListener("click", (e) => { if (slots.length > 1 && !e.target.closest("button, input") && PS.key !== d.dataset.ps) { PS.key = d.dataset.ps; drawPics(); } }));
  $$("[data-padd]", (b) => b.onclick = () => { PS.key = b.dataset.padd; $("pic-file").click(); });
  $("pic-file").onchange = (e) => { const f = [...e.target.files]; e.target.value = ""; addPics(f); };
  $$("[data-pcap]", (i) => { i.oninput = () => PX.capPic(rid, keyOf(i.dataset.pcap), i.dataset.pcap, i.value, 600); });
  $$("[data-pmv]", (b) => b.onclick = () => { const [id, d] = b.dataset.pmv.split("|"); PX.movePic(rid, keyOf(id), id, +d); });
  $$("[data-prm]", (b) => b.onclick = () => { if (!confirm("이 그림을 임보에서 뺄까요? (되돌릴 수 없어요)")) return; PX.dropPic(rid, keyOf(b.dataset.prm), b.dataset.prm).catch((e) => toast("저장 실패: " + errText(e), true)); UI.soft(); });
}
async function addPics(files) {
  const { rid, k } = PX2, r = S.reports.get(rid), cur = r && slideById(r, k), list = files.filter((f) => f.type.startsWith("image/") || /\.(hei[cf]|jpe?g|png|webp|gif|bmp)$/i.test(f.name || ""));
  if (!cur || r.closed) return;
  if (!list.length) return toast("그림 파일(PNG·JPG)만 넣을 수 있어요", true);
  const slots = R.slotsOf(r, cur), more = slots[slots.length - 1]; let n = 0, local = 0, over = 0, sl = slots.find((x) => x.key === slotNow(r, cur));
  for (const f of list) {
    if (sl.max === 1 && R.picsAt(r, sl.key).length) {
      if (n || !confirm(`"${sl.label.replace(/^\S+ /, "").replace(/ 자리$/, "")}"에 이미 그림이 있어요. 새 그림으로 바꿀까요?`)) { if (!n) return; sl = more; }
      else PX.dropPic(rid, sl.key, R.picsAt(r, sl.key)[0].id).catch(() => {});
    }
    if (R.picsAt(r, sl.key).length >= sl.max) { over++; continue; }
    try { const { kept } = await PX.addPic(rid, sl.key, f); n++; if (!kept) local++; } catch (e) { toast(e.message, true); if (list.length === 1) return; }
  }
  PS.key = ""; drawPics(); UI.soft();
  if (n) toast(`🖼 그림 ${n}장을 넣었어요${local ? " · 이 기기에 자리가 부족해요. 올리기가 끝날 때까지 창을 닫지 마세요" : ""}`);
  if (over) toast(`한 자리에 ${sl.max}장까지 넣을 수 있어서 ${over}장은 뺐어요`, true);
}
const onWrite = () => document.body.dataset.view === "report" && !modalOpen() && !!$("pbox");
document.addEventListener("paste", (e) => {
  if (!onWrite()) return;
  const f = [...(e.clipboardData ? e.clipboardData.items : [])].filter((x) => x.kind === "file" && x.type.startsWith("image/")).map((x) => x.getAsFile()).filter(Boolean);
  if (!f.length) return;
  const t = e.target, box = t && t.matches && t.matches("textarea, input");
  if (box && (!$("content").contains(t) || (e.clipboardData.getData("text/plain") || "").trim())) return;     // 엑셀 칸처럼 글자도 함께 복사된 것은 글로 붙임
  e.preventDefault(); addPics(f);
});
["dragover", "drop"].forEach((ev) => document.addEventListener(ev, (e) => {
  if (!onWrite() || ![...((e.dataTransfer && e.dataTransfer.types) || [])].includes("Files")) return;
  e.preventDefault();                             // 그림을 잘못 놓아도 화면이 그림으로 바뀌지 않게
  if (ev === "drop") { const s = e.target.closest && e.target.closest("[data-ps]"); if (s) PS.key = s.dataset.ps; addPics([...e.dataTransfer.files]); }
}));
// 임보를 열 때 한 번: 예전 그림 옮기기 · 못 올린 그림 다시 올리기
const readied = new Set();
function preparePics(rid) {
  if (readied.has(rid)) return; readied.add(rid);
  PX.moveOld(rid).then((n) => { if (n) { toast(`🖼 예전에 붙인 그림 ${n}장을 새 그림 칸으로 옮겼어요`); UI.soft(); } return PX.pushLeft(rid); }).catch((e) => console.warn(e));
}
window.addEventListener("online", () => { if (PX2.rid) PX.pushLeft(PX2.rid).catch(() => {}); });
async function savePics(rid, btn) {
  await busy(btn, "모으는 중…", async () => {
    try {
      const r = S.reports.get(rid), { pics, miss } = await PX.loadAll(r); await loadPPT();
      const zip = new window.JSZip(), nums = chapNums(tocOf(r)); let i = 0;
      [R.COVER, ...allSlides(tocOf(r))].forEach((sl) => R.slotsOf(r, sl).forEach((x) => (pics[x.key] || []).forEach((p) => {
        const nm = pptName(`${String(++i).padStart(2, "0")}_${chapLabel(sl.ch, nums)}${soloName(sl.ch, sl) ? "" : "_" + sl.name}${x.max <= 4 ? "_" + x.label.replace(/^\S+ /, "").replace(/ 자리$/, "") : ""}${p.cap ? "_" + p.cap : ""}`);
        zip.file(`${nm}.${/^data:image\/png/.test(p.data) ? "png" : "jpg"}`, p.data.split(",")[1], { base64: true }); })));
      if (!i) return toast("받을 수 있는 그림이 없어요", true);
      const a = document.createElement("a"); a.href = URL.createObjectURL(await zip.generateAsync({ type: "blob" })); a.download = `${pptName(`${regionLabel(r.region) || r.title}_${(r.ym || "").replace("-", "")}_그림`)}.zip`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      toast(`⬇ 그림 ${i}장을 받았어요${miss ? ` · ${miss}장은 불러오지 못했어요` : ""}`, !!miss);
    } catch (e) { toast("그림 받기 실패: " + errText(e), true); }
  });
}

// ───────── ⬇ 내보내기 전 점검 ─────────
const staleItem = (it) => { const c = it.kind === "card" ? S.cards.get(it.id) : null; return isStale(it.base || (c && c.type === "excel" ? c.baseDate : "")); };
async function openExport(rid, form = "") {
  await flush(rid).catch(() => {});
  const r = S.reports.get(rid), metas = {}; R.picList(r).forEach(({ key, m }) => { (metas[key] = metas[key] || []).push(m); });
  let plan; try { plan = planPPT(r, metas, form); } catch (e) { console.warn(e); plan = { slides: 0, more: {} }; }
  const cs = R.checkReport(r, plan, staleItem, form), n = R.picList(r).length, empty = allSlides(tocOf(r)).filter((sl) => !willExport(r, sl)).length;
  openModal(`<div class="sheet-h">⬇ PPT로 내보내기<button class="x" data-close>✕</button></div>
    <div class="abox"><div class="lbl0">🔎 내보내기 전 점검 <span class="muted small">— 모두 ${plan.slides}장 · 그림 ${n}장${cs.length ? "" : " · 빠진 것이 없어요 👍"}</span></div>
      ${cs.map((x) => `<details class="ck ck-${x.level}"><summary>${x.level === "warn" ? "⚠" : "ⓘ"} ${esc(x.title)} <b>${x.list.length}</b>${x.why ? ` <span class="muted small">— ${esc(x.why)}</span>` : ""}</summary><div class="linkchips">${x.list.map((y) => `<button class="chip lnkc" data-ckgo="${esc(y.id)}">${esc(y.name)}</button>`).join("")}</div></details>`).join("")}
      ${cs.length ? `<div class="muted small">그대로 내보내도 괜찮아요. 이름을 누르면 그 장표로 가요.</div>` : ""}</div>
    ${empty ? `<label class="chk"><input type="checkbox" id="ex-form" ${form ? "checked" : ""}> 안 쓴 장표 ${empty}개도 빈 양식으로 넣기 <span class="muted small">— PPT에서 이어서 쓸 때</span></label>` : ""}
    <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>닫기</button><button class="btn btn-gold-s" id="pic-go">⬇ PPT 만들기</button></div>`);
  const ef = $("ex-form"); if (ef) ef.onchange = () => openExport(rid, ef.checked ? "fill" : "");
  $("sheet").querySelectorAll("[data-ckgo]").forEach((b) => b.onclick = () => { closeModal(); openSec(b.dataset.ckgo); });
  $("pic-go").onclick = () => { closeModal(); exportPPT(rid, form); };
}
const missText = (miss) => (miss ? ` · 그림 ${miss}장은 불러오지 못해 빠졌어요` : "");
// 고른 장표만 (표지·목차 없이, 장 번호는 화면 그대로). 임보에 붙여 둔 그림도 들어감
// form: "fill" 안 쓴 장표는 빈 양식으로 · "only" 모두 빈 양식으로
async function exportSome(rid, ids, btn, form = "fill") {
  await busy(btn, "만드는 중…", async () => {
    try {
      await flush(rid).catch(() => {});
      const r = S.reports.get(rid), out = allSlides(tocOf(r)).filter((sl) => ids.has(sl.id)), only = form === "only", blank = only ? out.length : out.filter((sl) => !R.isWritten(r, sl)).length;
      const { pics, miss } = only ? { pics: {}, miss: 0 } : await PX.loadAll(r, new Set(out.flatMap((sl) => R.slotsOf(r, sl).map((x) => x.key))));
      await loadPPT();
      const P = new window.PptxGenJS(), { region, slides } = buildPPT(r, P, pics, ids, form);
      const what = (out.length === 1 ? (soloName(out[0].ch, out[0]) ? out[0].ch.name : out[0].name) : `장표_${out.length}개`) + (blank === out.length ? "_양식" : "");
      const name = pptName(`${region || r.title}_${(r.ym || "").replace("-", "")}_${what}`);
      await savePPT(P, name);
      toast(`⬇ ${name}.pptx 만들었어요 (${slides}장)${blank ? (blank === out.length ? " · 빈 양식이에요" : ` · 안 쓴 ${blank}개는 빈 양식으로 넣었어요`) : ""}${missText(miss)}`, !!miss);
    } catch (e) { console.warn(e); toast("PPT 만들기 실패: " + errText(e), true); }
  });
}
const pptName = (t) => t.replace(/[^\w가-힣 _.-]/g, "").replace(/\s+/g, "_");
async function exportPPT(rid, form = "") {
  await busy($("rp-ppt"), "만드는 중…", async () => {
    try {
      await flush(rid).catch(() => {});
      const { pics, miss } = await PX.loadAll(S.reports.get(rid));
      await loadPPT();
      const r = S.reports.get(rid), P = new window.PptxGenJS(), { region, slides } = buildPPT(r, P, pics, null, form);
      const name = pptName(`${region || r.title}_${(r.ym || "").replace("-", "")}`);
      await savePPT(P, name);
      const cs = R.conclSlide(r), concl = cs && !r.closed ? repSec(r, cs.id).text : "";
      if (concl.trim()) await conclusionToThought(rid, concl, false);
      toast(`⬇ ${name}.pptx 만들었어요 (${slides}장)${concl.trim() ? " · 결론은 생각정리에도 저장" : ""}${missText(miss)}`, !!miss);
    } catch (e) { console.warn(e); toast("PPT 만들기 실패: " + errText(e), true); }
  });
}

// ───────── 📊 지역 등급 비교 ─────────
const SCORE = R.GRADE_SCORE;
S.gv = { last: true, sort: "score", dir: -1 };
function gradeTable() {
  let reps = repList().filter((r) => gradeRows(r).some((x) => x.s.grade));
  if (S.gv.last) { const by = new Map(); reps.forEach((r) => { const k = r.region || r.id, b = by.get(k); if (!b || (r.ym || "") > (b.ym || "")) by.set(k, r); }); reps = [...by.values()]; }   // 지역마다 가장 최근 달
  const cols = [], seen = new Map();
  reps.forEach((r) => gradeRows(r).forEach(({ sl }) => { const key = R.GRADE_IDS.has(sl.id) ? sl.id : "n:" + sl.name; if (!seen.has(key)) { seen.set(key, sl.name); cols.push(key); } }));
  const order = [...R.GRADE_IDS]; cols.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  const rows = reps.map((r) => {
    const g = {}; gradeRows(r).forEach(({ sl, s }) => { g[R.GRADE_IDS.has(sl.id) ? sl.id : "n:" + sl.name] = s; });
    const v = Object.values(g).map((s) => SCORE[s.grade]).filter(Boolean);
    return { r, g, score: v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0, n: R.GRADES.map((x) => Object.values(g).filter((s) => s.grade === x).length) };
  });
  const key = S.gv.sort, val = (x) => (key === "score" ? x.score : key === "region" ? R.regionOfRep(x.r) : key === "ym" ? x.r.ym || "" : SCORE[(x.g[key] || {}).grade] || 0);
  rows.sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * S.gv.dir || b.score - a.score; });
  return { cols, name: (k) => seen.get(k), rows };
}
export function viewGrades() {
  if (!isOwner()) return `<div class="empty">임보는 주인만 볼 수 있어요.</div>`;
  const { cols, name, rows } = gradeTable();
  const th = (k, n) => `<th data-gs="${esc(k)}" class="${S.gv.sort === k ? "on" : ""}">${esc(n)}${S.gv.sort === k ? (S.gv.dir < 0 ? " ▼" : " ▲") : ""}</th>`;
  return `<div class="head"><h2>📊 지역 등급 비교</h2><div class="btns wrap"><a class="btn btn-small" href="#/report">← 임보작성</a>${rows.length ? `<button class="btn btn-small" id="gr-x">⬇ 엑셀</button><button class="btn btn-small" id="gr-b">🧺 이 표 담기</button>` : ""}</div></div>
    <div class="note">임보마다 매긴 S·A·B·C를 지역별로 모아 견줘요. 등급에 마우스를 올리면 키워드와 근거가 보이고, 지역을 누르면 그 임보가 열려요. 평균은 S=4, A=3, B=2, C=1로 계산해요.</div>
    <div class="filters"><label class="chk small"><input type="checkbox" id="gr-last" ${S.gv.last ? "checked" : ""}> 지역마다 가장 최근 임보만</label><span class="muted">${rows.length}곳</span></div>
    ${rows.length ? `<div class="xwrap" data-sk="gr"><table class="xt gtab"><thead><tr>${th("region", "지역")}${th("ym", "월")}${cols.map((k) => th(k, name(k))).join("")}${th("score", "평균")}<th>S·A·B·C</th></tr></thead><tbody>
      ${rows.map((x) => `<tr class="click" data-rpgo="${x.r.id}"><td><b>${esc(R.regionOfRep(x.r))}</b> <span class="muted small">${esc(x.r.title)}</span></td><td>${esc(x.r.ym || "")}</td>${cols.map((k) => { const s = x.g[k]; return `<td class="gc" ${s && s.grade ? `data-rpgo="${x.r.id}|${esc((gradeRows(x.r).find((y) => (R.GRADE_IDS.has(y.sl.id) ? y.sl.id : "n:" + y.sl.name) === k) || { sl: {} }).sl.id || "")}"` : ""}>${s ? gradeChip(s.grade, [kwOf(s).map((w) => "#" + w).join(" "), s.reason].filter(Boolean).join("\n")) : `<span class="muted">-</span>`}</td>`; }).join("")}<td><b>${x.score.toFixed(1)}</b></td><td class="muted">${x.n.join(" · ")}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="empty">아직 등급을 매긴 임보가 없어요.<br><span class="muted">임보의 인구·직장·교통·학군 같은 슬라이드에서 등급을 골라 주세요.</span></div>`}`;
}
export function bindGrades() {
  const c = $("content");
  const l = $("gr-last"); if (!l) return;
  l.onchange = () => { S.gv.last = l.checked; UI.render(); };
  c.querySelectorAll("[data-gs]").forEach((th) => th.onclick = () => { const k = th.dataset.gs; S.gv.dir = S.gv.sort === k ? -S.gv.dir : k === "region" ? 1 : -1; S.gv.sort = k; UI.render(); });
  const flat = () => { const { cols, name, rows } = gradeTable(); return { headers: ["지역", "월", ...cols.map(name), "평균"], rows: rows.map((x) => [R.regionOfRep(x.r), x.r.ym || "", ...cols.map((k) => (x.g[k] || {}).grade || "-"), x.score.toFixed(1)]) }; };
  const x = $("gr-x"); if (x) x.onclick = () => busy(x, "", async () => { const t = flat(); try { await downloadExcel(t.rows.map((r) => Object.fromEntries(t.headers.map((h, i) => [h, r[i]]))), "등급 비교", "지역등급비교"); } catch (e) { toast(e.message, true); } });
  const b = $("gr-b"); if (b) b.onclick = () => { const t = flat(); openBasket({ kind: "table", auto: "grades:all", title: "지역 등급 비교", headers: t.headers, rows: t.rows, src: `내 임보 등급 (${todayKST()})` }, "grade"); };
}

// ───────── 통합 검색: 임보에 쓴 글 ─────────
function reportTexts(r) {
  const out = [], T = (v) => String(v || "").trim();
  allSlides(tocOf(r)).forEach((sl) => {
    const s = repSec(r, sl.id), a = flagsOf(sl).auto;
    const parts = [s.text, s.fact, s.feel, kwOf(s).map((k) => "#" + k).join(" "), s.reason, ...(s.top3 || []).map((t) => [t.name, t.size, t.price, t.risk, t.note].filter(Boolean).join(" ")), ...(s.jh || []).map((t) => [t.name, t.note].filter(Boolean).join(" ")), ...Object.values(s.bx || {}), ...(s.tb || []).map((t) => Object.values(t || {}).filter(Boolean).join(" ")),
      ...(a === "zones" ? (r.zones || []).map((z) => [z.name, z.pref, z.leader, z.invest, z.likeH, z.likeM, z.likeL].filter(Boolean).join(" ")) : []), ...(a === "zoneanal" ? (r.zones || []).map((z) => [z.name, ...ANAL.map(([f]) => z[f])].filter(Boolean).join(" ")) : []),
      ...s.items.filter((it) => it.kind !== "card" || it.fz).map((it) => `${itemTitle(it)} ${it.kind === "table" ? itemRows(it).slice(0, 60).map((x) => x.join(" ")).join(" ") : itemText(it)}`)].map(T).filter(Boolean);
    if (parts.length) out.push({ sl, text: stripMarks(parts.join(" · ")) });
  });
  return out;
}
export function reportSearchHTML(terms) {
  const hits = [];
  repList().forEach((r) => {
    if (matchCard({ title: r.title, body: R.regionOfRep(r) }, terms, "") != null) hits.push({ r, sl: null, text: "" });
    reportTexts(r).forEach((x) => { if (matchCard({ title: x.sl.name, body: x.text }, terms, r.title) != null && matchCard({ title: "", body: x.text }, terms, "") != null) hits.push({ r, ...x }); });
  });
  if (!hits.length) return { n: 0, html: "" };
  return { n: hits.length, html: `<h3 class="h">📝 임보에 쓴 글 <span class="muted">${hits.length}${hits.length > 60 ? " (앞의 60개만 보여요)" : ""}</span></h3><div class="list">${hits.slice(0, 60).map(({ r, sl, text }) => `<div class="item" data-rpgo="${r.id}${sl ? "|" + esc(sl.id) : ""}">
    <div class="ic">📝</div><div class="main"><div class="ttl">${sl ? `${highlight(r.title, terms)} <span class="muted">› ${esc(slidePath(r, sl.id))}</span>` : highlight(r.title, terms)}</div>
      ${text ? `<div class="sn">${snippet(text, terms, 110)}</div>` : ""}</div><div class="side">${esc(r.ym || "")}</div></div>`).join("")}</div>` };
}
export function bindReportLinks() {
  $("content").querySelectorAll("[data-rpgo]").forEach((el) => el.onclick = (e) => {
    e.stopPropagation(); const [rid, sl] = el.dataset.rpgo.split("|");
    setActive(rid); UI.clearSearch(); if (sl) return openSec(sl);
    if (location.hash !== "#/report") location.hash = "#/report"; else UI.render();
  });
}
