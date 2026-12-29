// 임보 스튜디오 시작점 — 로그인 · 자료 듣기 · 탭과 화면 고르기 · 홈/입지/질문/생각/검색
//  다른 파일: core(공통 도구) · cards(카드·빠른 메모) · auto(입지 자동 자료) · hojae(호재·뉴스) · excelui(엑셀) · report/reportui/ppt(임보) · settings(설정·백업)
import { CONFIG_OK, OWNER, auth, db, A, F } from "./fb.js";
import { regionLabel } from "./regions.js";
import { parseQuery, matchCard, snippet, highlight, esc } from "./search.js";
import { $, S, UI, LS, LOCS, LOC, TYPES, isOwner, allCards, liveCards, byRecent, cardTitle, fmtDate, drafts,
  drawContent, drawPart, softDone, setKeep, toast, errText, askClose, modalOpen, modalDirty, hasUnsaved, netChip } from "./core.js";
import { autoHTML, bindAuto } from "./auto.js";
import { regionSelect, listHTML, searchText, whoOf, isOpenQ, isUntagged, regionOK, openCard, openQuick, bindHomeQuick, HOME_KEEP, critPanel, editCriteria } from "./cards.js";
import { viewHojae, bindHojae, openHojae, isDue, newNewsAll, leaveMap, mapDirty } from "./hojae.js";
import { viewNews, bindNews, openNewsOf } from "./news.js";
import { startYt, viewYt, bindYt, newVideos, openVideo } from "./yt.js";
import { viewExcel, bindExcel, excelSearchHTML, bindExcelSearch, openUpload } from "./excelui.js";
import { mergeRemote, flushAll, trashedReps, defaultSec } from "./report.js";
import { viewReport, bindReport, openBasket, viewGrades, bindGrades, reportSearchHTML, bindReportLinks } from "./reportui.js";
import { accessRef, maintenance, renderBanner, viewTrash, bindTrash, viewSettings, bindSettings } from "./settings.js";

const VIEWS = ["view-loading", "view-login", "view-denied", "view-app"];
function show(view) { VIEWS.forEach((v) => $(v).classList.toggle("hidden", v !== view)); }

// ───────── 로그인 ─────────
if (!CONFIG_OK) {
  show("view-login");
  $("btn-login").disabled = true;
  $("login-msg").textContent = "js/config.js 에 Firebase 설정값과 내 이메일을 먼저 넣어 주세요.";
  throw new Error("config.js 설정값이 비어 있음");
}

const provider = new A.GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });
async function login() {
  $("login-msg").textContent = "";
  try { await A.signInWithPopup(auth, provider); }
  catch (e) {
    if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") await A.signInWithRedirect(auth, provider);
    else if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") $("login-msg").textContent = "로그인 실패: " + e.code;
  }
}
$("btn-login").onclick = login;
$("btn-switch").onclick = async () => { await A.signOut(auth); login(); };
$("btn-logout").onclick = async () => {
  await flushAll();
  if ((S.unsent || modalDirty() || mapDirty()) && !confirm("아직 올리지 못했거나 저장하지 않은 내용이 있어요. 그래도 로그아웃할까요?")) return;
  leaving = true; await A.signOut(auth);
};

let leaving = false;
A.onAuthStateChanged(auth, async (user) => {
  // 로그아웃하거나 다른 계정으로 바뀌면 화면을 새로 열어 앞 사람의 자료가 남지 않게 함
  if (S.user) { if (!user || user.uid !== S.user.uid) { leaving = true; location.reload(); } return; }
  if (!user) { show("view-login"); return; }
  show("view-loading");
  const email = (user.email || "").toLowerCase();
  if (email === OWNER) { S.user = user; S.role = "owner"; start(); return; }   // 주인은 허용 목록을 기다리지 않고 바로 시작 (인터넷이 약해도 열리게)
  let snap;
  try { snap = await F.getDoc(accessRef()); }
  catch (e) {
    if (e.code === "permission-denied") return denied(email);
    show("view-login"); $("login-msg").textContent = "불러오지 못했어요: " + errText(e) + " — 새로고침해 주세요"; return;
  }
  if (!snap.exists() || !(snap.data().viewers || []).includes(email)) return denied(email);
  S.user = user; S.role = "viewer"; start();
});
function denied(email) { $("denied-email").textContent = email; show("view-denied"); }

// ───────── 시작 ─────────
const J = (d, no) => { try { return d ? JSON.parse(d.json || "null") ?? no : no; } catch (e) { return no; } };
const SETS = {
  synonyms: (d) => { S.synonyms = J(d, []); },
  criteria: (d) => { S.criteria = d || {}; },
  hojae_stages: (d) => { S.hstages = J(d, null); }
};
const OWNER_SETS = {
  news: (d) => { S.newsKw = J(d, []); S.newsEx = d && d.ex ? J({ json: d.ex }, []) : []; },
  news_status: (d) => { S.newsStatus = d; },
  report_tpl: (d) => { const t = J(d, null); S.reportTpl = Array.isArray(t) && t.length ? t : null; }
};
const META = { includeMetadataChanges: true };   // 기기에 저장된 자료를 먼저 보여 준 뒤, 서버 확인이 끝난 때를 알기 위해

function start() {
  show("view-app");
  document.body.classList.toggle("is-viewer", !isOwner());
  $("who").textContent = S.user.email;
  $("role-badge").textContent = isOwner() ? "주인" : "보기만";
  buildTabs();
  regionSelect($("region"), S.region, true);
  $("inc-all").checked = S.incAll;
  const hq = drafts.load(HOME_KEEP); if (hq) setKeep(HOME_KEEP, hq.data);
  netChip();

  Object.entries({ ...SETS, ...(isOwner() ? OWNER_SETS : {}) }).forEach(([id, use]) => {
    let last;
    F.onSnapshot(F.doc(db, "imbo_settings", id), META, (s) => {
      if (!s.exists() && s.metadata.fromCache) return;      // 아직 서버 답을 못 받음
      const d = s.exists() ? s.data() : null, t = JSON.stringify(d), first = !S.setOk[id];
      S.setOk[id] = true;
      if (!first && t === last) return;
      last = t; use(d); UI.soft();
    }, () => {});
  });

  const col = F.collection(db, "imbo_cards");
  const listen = (q, name, use, bad) => F.onSnapshot(q, META, (snap) => {
    const ch = snap.docChanges(), first = !S.loaded[name];
    ch.forEach(use);
    S.loaded[name] = snap.metadata.fromCache ? S.loaded[name] || "cache" : "server";
    if (ch.length || first) UI.soft();
    maintenance();
  }, bad);
  listen(isOwner() ? col : F.query(col, F.where("private", "==", false)), "cards", (ch) => {
    const id = ch.doc.id;
    if (ch.type === "removed") { S.cards.delete(id); S.xdata.delete(id); return; }
    const c = { id, ...ch.doc.data() }, old = S.cards.get(id);
    if (old && (old.xver || "") !== (c.xver || "")) S.xdata.delete(id);   // 다른 기기에서 새 버전을 올림
    S.cards.set(id, c);
  }, (err) => toast("카드를 불러오지 못했어요: " + errText(err), true));

  if (isOwner()) {
    listen(F.collection(db, "imbo_reports"), "reports", (ch) => { if (ch.type === "removed") S.reports.delete(ch.doc.id); else mergeRemote(ch.doc.id, ch.doc.data()); },
      (err) => { S.loaded.reports = "err"; toast("임보를 불러오지 못했어요: " + errText(err), true); });
    listen(F.query(F.collection(db, "imbo_news"), F.orderBy("pub", "desc"), F.limit(500)), "news", (ch) => { if (ch.type === "removed") S.news.delete(ch.doc.id); else S.news.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() }); }, () => {});
    startYt();
    F.onSnapshot(accessRef(), META, (s) => {
      if (!s.exists()) { if (!s.metadata.fromCache) F.setDoc(accessRef(), { viewers: [], createdAt: Date.now() }).catch(() => {}); return; }
      const v = s.data().viewers || []; if (JSON.stringify(v) !== JSON.stringify(S.viewers)) { S.viewers = v; UI.soft(); }
    }, () => {});
  }
  window.onhashchange = () => UI.render();
  if (!location.hash) history.replaceState(null, "", "#/home");
  UI.render();
}

// 닫거나 다른 앱으로 넘어갈 때: 아직 안 보낸 글을 바로 보냄
document.addEventListener("visibilitychange", () => { if (document.hidden) flushAll(); });
window.addEventListener("pagehide", () => flushAll());
window.addEventListener("beforeunload", (e) => {
  flushAll();
  if (!leaving && (modalDirty() || mapDirty() || hasUnsaved())) { e.preventDefault(); e.returnValue = ""; }
});

// ───────── 탭 ─────────
function buildTabs() {
  $("tabs").innerHTML = `
    <a href="#/home" data-v="home">🏠 홈</a>
    <a href="#/report" data-v="report" class="owner-only">📝 임보작성</a>
    <a href="#/type/question" data-v="type/question">❓ 질문·강의</a>
    <a href="#/loc/${lastLoc()}" data-v="loc">📍 입지</a>
    <a href="#/news" data-v="news" class="owner-only">📰 뉴스</a>
    <a href="#/yt" data-v="yt" class="owner-only">▶ 유튜브</a>
    <a href="#/type/thought" data-v="type/thought">💭 생각</a>
    <a href="#/settings" data-v="settings" class="owner-only">⚙ 설정</a>`;
  $("subtabs").innerHTML = LOCS.map(([k, n, i]) => `<a href="#/loc/${k}" data-v="${k}">${i} ${n}</a>`).join("");
}
// 입지 안의 작은 탭: 마지막에 본 것을 기억해서 📍 입지를 누르면 바로 엶
const lastLoc = () => { const k = LS.get("imbo.loc"); return LOC[k] ? k : LOCS[0][0]; };
$("region").onchange = (e) => { S.region = e.target.value; LS.set("imbo.region", S.region); UI.render(); };
$("inc-all").onchange = (e) => { S.incAll = e.target.checked; LS.set("imbo.incAll", S.incAll ? "1" : "0"); UI.render(); };

// ───────── 화면 그리기 ─────────
UI.route = () => { const h = (location.hash || "#/home").slice(2).split("/"); return { v: h[0] || "home", p: h[1] || "" }; };
Object.assign(UI, { openCard, openHojae, openBasket, openVideo, clearSearch });
let lastKey = "", mapOn = false;
UI.render = () => {
  softDone();
  if (!S.user) return;
  if (UI.route().v === "loc" && !LOC[UI.route().p]) history.replaceState(null, "", "#/loc/" + lastLoc());
  const { v, p } = UI.route(), searching = S.q.trim().length > 0;
  const key = searching ? "?" : p ? `${v}/${p}` : v, same = key === lastKey;
  if (mapOn && !same) leaveMap();                       // 그리던 지도 그림이 있으면 먼저 물어봄
  mapOn = key === "loc/hojae" && S.hv.view === "map";
  document.querySelectorAll("#tabs a").forEach((a) => {
    const on = a.dataset.v === (searching ? "?" : v === "grades" ? "report" : ["report", "loc"].includes(v) ? v : key);
    if (on && !a.classList.contains("on")) setTimeout(() => a.scrollIntoView({ block: "nearest", inline: "center" }), 0);
    a.classList.toggle("on", on);
  });
  if (v === "loc") {
    LS.set("imbo.loc", p); document.querySelector('#tabs a[data-v="loc"]').href = "#/loc/" + p;
    document.querySelectorAll("#subtabs a").forEach((a) => {
      const on = a.dataset.v === p;
      if (on && !a.classList.contains("on")) setTimeout(() => a.scrollIntoView({ block: "nearest", inline: "center" }), 0);
      a.classList.toggle("on", on);
    });
  }
  if (v === "report") S.rpBack = "";
  $("regionbar").classList.toggle("hidden", searching || v !== "loc");
  if ($("region").value !== S.region) $("region").value = S.region;
  document.body.dataset.view = searching ? "search" : v;
  renderBanner();

  let html;
  if (searching) html = viewSearch();
  else if (v === "loc" && p === "hojae") html = viewHojae();
  else if (v === "loc" && LOC[p]) html = viewLoc(p);
  else if (v === "news" && isOwner()) html = viewNews();
  else if (v === "yt" && isOwner()) html = viewYt();
  else if (v === "type") html = p === "thought" ? viewThoughts() : viewQuestions();
  else if (v === "untagged") html = viewUntagged();
  else if (v === "excel" && p) html = viewExcel(p);
  else if (v === "trash" && isOwner()) html = viewTrash();
  else if (v === "settings" && isOwner()) html = viewSettings();
  else if (v === "report") html = viewReport();
  else if (v === "grades") html = viewGrades();
  else html = viewHome();
  if (v === "loc" && S.rpBack && !searching) html = `<div class="note backbar"><a class="btn btn-small btn-gold-s" href="#/report/w">← 임보로 돌아가기</a> <span>쓰던 장표: ${esc(S.rpBack)}</span></div>` + html;
  drawContent(html, same);
  if (!same) { if (lastKey) window.scrollTo(0, 0); lastKey = key; }
  bindContent(v, searching);
};

// 홈
const waiting = () => (S.loaded.cards ? "" : `<div class="empty">카드를 불러오는 중…</div>`);
function viewHome() {
  const live = liveCards();
  const cnt = (f) => live.filter(f).length;
  const recent = [...live].sort(byRecent).slice(0, 15);
  const trash = allCards().filter((c) => c.deleted).length + trashedReps().length;
  return `
    <div class="tiles">
      <div class="tile"><b>${live.length}</b><span>전체 카드</span></div>
      <a class="tile" href="#/type/question" data-qopen=""><b>${cnt((c) => c.type === "question" || c.type === "lecture")}</b><span>❓ 질문·강의</span></a>
      <a class="tile" href="#/type/question" data-qopen="open"><b>${cnt(isOpenQ)}</b><span>❓ 미해결 질문</span></a>
      <a class="tile" href="#/type/thought"><b>${cnt((c) => c.type === "thought")}</b><span>💭 생각</span></a>
      <a class="tile" href="#/untagged"><b>${cnt(isUntagged)}</b><span>🏷 꼬리표 없는 카드</span></a>
      <a class="tile" href="#/loc/hojae" data-hdue="1"><b>${cnt(isDue)}</b><span>🔔 확인할 호재</span></a>
      ${isOwner() ? `<a class="tile" href="#/news"><b>${newNewsAll()}</b><span>📰 새 기사</span></a><a class="tile" href="#/yt"><b>${newVideos()}</b><span>▶ 새 영상</span></a>` : ""}
      ${isOwner() ? `<a class="tile" href="#/trash"><b>${trash}</b><span>🗑 휴지통</span></a>` : ""}
    </div>
    ${isOwner() ? `
    <div class="panel">
      <div class="quick"><textarea id="home-quick" data-keep="${HOME_KEEP}" rows="2" placeholder="⚡ 떠오른 걸 바로 적어 두세요. 꼬리표는 나중에 붙여도 돼요. (Ctrl+Enter 저장)"></textarea>
      <button class="btn btn-gold-s" id="home-quick-save">저장</button></div>
      <div class="qtags" id="home-tags"></div>
    </div>` : ""}
    <h3 class="h">최근 카드</h3>
    ${waiting() || listHTML(recent, null, isOwner() ? "아직 카드가 없어요. 위 칸에 첫 메모를 적어 보세요." : "아직 공개된 카드가 없어요.")}`;
}

// 입지 탭
function viewLoc(k) {
  const L = LOC[k];
  const cards = liveCards().filter((c) => (c.locs || []).includes(k) && regionOK(c)).sort(byRecent);
  const xl = cards.filter((c) => c.type === "excel"), other = cards.filter((c) => c.type !== "excel");
  return `
    <div class="head"><h2>${L.i} ${L.n}</h2>
      ${isOwner() ? `<div class="btns"><button class="btn btn-small" data-upload="${k}">📤 엑셀 올리기</button><button class="btn btn-small" data-new="memo" data-loc="${k}">+ 카드 추가</button></div>` : ""}</div>
    ${critPanel(k, `강의에서 배운 ${L.n} 판단 기준을 적어 두세요. 임보 쓸 때 바로 보고 적용해요.`)}
    <div class="auto">${autoHTML(k)}</div>
    ${xl.length ? `<h3 class="h">📊 올린 엑셀 <span class="muted">${xl.length}개</span></h3>${listHTML(xl)}` : ""}
    <h3 class="h">${L.n} 카드 <span class="muted">${other.length}개${S.region ? " · " + esc(regionLabel(S.region)) : ""}</span></h3>
    ${waiting() || listHTML(other, null, "이 탭에 붙은 카드가 없어요.")}`;
}

// 질문·강의
function questionRows() {
  const f = S.qf, all = liveCards().filter((c) => c.type === "question" || c.type === "lecture");
  let rows = all;
  if (f.type) rows = rows.filter((c) => c.type === f.type);
  if (f.status === "open") rows = rows.filter(isOpenQ);
  if (f.status === "done") rows = rows.filter((c) => c.type === "question" && c.status === "done");
  if (f.loc) rows = rows.filter((c) => (c.locs || []).includes(f.loc));
  let terms = null;
  if (f.text.trim()) { terms = parseQuery(f.text, S.synonyms); rows = rows.filter((c) => matchCard(c, terms, searchText(c)) != null); }
  const keyOf = { date: (c) => c.updatedAt || c.createdAt || 0, title: cardTitle, who: whoOf, type: (c) => c.type, status: (c) => (c.type === "question" ? (c.status === "done" ? 1 : 0) : 2) }[f.sort] || ((c) => c.updatedAt);
  rows = [...rows].sort((a, b) => { const x = keyOf(a), y = keyOf(b); return (typeof x === "string" ? x.localeCompare(y, "ko") : x - y) * f.dir || byRecent(a, b); });
  const th = (k, label) => `<th data-sort="${k}" class="${f.sort === k ? "on" : ""}">${label}${f.sort === k ? (f.dir < 0 ? " ▼" : " ▲") : ""}</th>`;
  const body = rows.map((c) => {
    const t = TYPES[c.type];
    const st = c.type === "question" ? (c.status === "done" ? `<span class="ok">✅ 해결</span>` : `<span class="warnt">❓ 미해결</span>`) : `<span class="muted">—</span>`;
    return `<tr class="qrow" data-id="${c.id}">
      <td class="c-type">${t[0]} ${t[1]}</td>
      <td class="c-title">${c.star ? "⭐ " : ""}${terms ? highlight(cardTitle(c), terms) : esc(cardTitle(c))}${c.private ? " 🔒" : ""}${(c.answers || []).length ? ` <span class="muted">💬${c.answers.length}</span>` : ""}</td>
      <td class="c-who">${esc(whoOf(c))}</td>
      <td class="c-loc">${(c.locs || []).map((k) => LOC[k]?.n).filter(Boolean).join(", ") || `<span class="muted">—</span>`}</td>
      <td class="c-st">${st}</td>
      <td class="c-date">${fmtDate(c.updatedAt || c.createdAt)}</td></tr>`;
  }).join("");
  return `<div data-part="qrows">
    <div class="filters"><span class="muted">${rows.length} / ${all.length}개</span>${f.type || f.status || f.loc || f.text ? `<button class="btn btn-small" id="qf-reset">필터 지우기</button>` : ""}</div>
    ${rows.length ? `<div class="tablewrap"><table class="qt">
      <thead><tr>${th("type", "종류")}${th("title", "제목")}${th("who", "답변자 · 강의")}<th>입지</th>${th("status", "상태")}${th("date", "날짜")}</tr></thead>
      <tbody>${body}</tbody></table></div>`
      : waiting() || `<div class="empty">${all.length ? "조건에 맞는 카드가 없어요." : "아직 질문이나 강의메모가 없어요.<br>궁금한 걸 바로 적어 두고, 답을 들으면 채워 넣으세요."}</div>`}</div>`;
}
function viewQuestions() {
  const f = S.qf, openN = liveCards().filter(isOpenQ).length;
  return `
    <div class="head"><h2>❓ 질문·강의정리</h2><div class="btns">${isOwner() ? `<button class="btn btn-small" data-new="question">+ 질문</button><button class="btn btn-small" data-new="lecture">+ 강의메모</button>` : ""}</div></div>
    <div class="filters">
      <select data-f="type"><option value="">전체 종류</option><option value="question" ${f.type === "question" ? "selected" : ""}>❓ 질문</option><option value="lecture" ${f.type === "lecture" ? "selected" : ""}>📖 강의메모</option></select>
      <select data-f="status"><option value="">전체 상태</option><option value="open" ${f.status === "open" ? "selected" : ""}>❓ 미해결만 (${openN})</option><option value="done" ${f.status === "done" ? "selected" : ""}>✅ 해결만</option></select>
      <select data-f="loc"><option value="">전체 입지</option>${LOCS.map(([k, n, i]) => `<option value="${k}" ${f.loc === k ? "selected" : ""}>${i} ${n}</option>`).join("")}</select>
      <input data-f="text" placeholder="목록 안에서 찾기" value="${esc(f.text)}">
    </div>
    ${questionRows()}`;
}
function viewThoughts() {
  const cards = liveCards().filter((c) => c.type === "thought").sort(byRecent);
  return `
    <div class="head"><h2>💭 생각정리</h2><div class="btns">${isOwner() ? `<button class="btn btn-small" data-new="thought">+ 생각</button>` : ""}</div></div>
    <div class="note">생각을 고치면 예전 생각이 자동으로 남아요. 카드를 열어 "이전 생각"에서 흐름을 볼 수 있어요.</div>
    ${waiting() || listHTML(cards, null, "아직 생각 카드가 없어요.")}`;
}
function viewUntagged() {
  const cards = liveCards().filter(isUntagged).sort(byRecent);
  return `<div class="head"><h2>🏷 꼬리표 없는 카드</h2></div>
    <div class="note">꼬리표 없이 적어 둔 카드예요. 눌러서 입지·지역 꼬리표를 붙여 주세요.</div>
    ${waiting() || listHTML(cards, null, "모든 카드에 꼬리표가 붙어 있어요 👍")}`;
}

// 검색 결과: 카드 · 임보에 쓴 글 · 판단 기준 · 엑셀 표
function viewSearch() {
  const terms = parseQuery(S.q, S.synonyms), T = S.qType;
  const hits = liveCards()
    .map((c) => ({ c, s: matchCard(c, terms, searchText(c)) }))
    .filter((x) => x.s != null && (!T || x.c.type === T))
    .sort((a, b) => b.s - a.s || byRecent(a.c, b.c));
  const order = ["question", "lecture", "thought", "memo", "excel", "hojae"];
  const rep = isOwner() && (!T || T === "report") ? reportSearchHTML(terms) : { n: 0, html: "" };
  const crit = !T || T === "crit" ? LOCS.filter(([k]) => S.criteria[k] && matchCard({ title: "", body: S.criteria[k] }, terms, "") != null) : [];
  const typeChips = [["", "전체"], ...order.map((t) => [t, TYPES[t].join(" ")]), ...(isOwner() ? [["report", "📝 임보"]] : []), ["crit", "📌 판단 기준"]]
    .map(([t, n]) => `<button class="pill ${T === t ? "on" : ""}" data-qt="${t}">${n}</button>`).join("");
  const xhtml = !T || T === "excel" ? excelSearchHTML(terms) : "";
  let body = "";
  for (const t of order) {
    const g = hits.filter((x) => x.c.type === t).map((x) => x.c);
    if (g.length) body += `<h3 class="h">${TYPES[t][0]} ${TYPES[t][1]} <span class="muted">${g.length}</span></h3>${listHTML(g, terms)}`;
  }
  if (crit.length) body += `<h3 class="h">📌 내 판단 기준 <span class="muted">${crit.length}</span></h3><div class="list">${crit.map(([k, n, i]) => `<div class="item" data-goloc="${k}"><div class="ic">${i}</div><div class="main"><div class="ttl">${n} 판단 기준</div><div class="sn">${snippet(S.criteria[k], terms)}</div></div></div>`).join("")}</div>`;
  body += rep.html + xhtml;
  if (!body) body = `<div class="empty small-empty">"${esc(S.q)}"을(를) 찾지 못했어요.<br><span class="muted">설정 → 동의어 사전에 비슷한 말을 넣어 두면 더 잘 찾아요.</span></div>`;
  return `<div class="head"><h2>🔍 "${esc(S.q)}" <span class="muted">카드 ${hits.length}건${rep.n ? ` · 임보 ${rep.n}건` : ""}</span></h2>
    <button class="btn btn-small" id="q-clear">✕ 검색 닫기</button></div>
    <div class="pills">${typeChips}</div>${body}`;
}

// ───────── 이벤트 연결 ─────────
function bindContent(v, searching) {
  const c = $("content");
  c.querySelectorAll(".item[data-id]").forEach((el) => el.onclick = () => openCard(S.cards.get(el.dataset.id)));
  c.querySelectorAll("[data-bask]").forEach((b) => b.onclick = (e) => {
    e.stopPropagation();
    const cd = S.cards.get(b.dataset.bask);
    if (cd) openBasket({ kind: "card", id: cd.id, title: cardTitle(cd) }, defaultSec(cd));
  });
  c.querySelectorAll("[data-upload]").forEach((b) => b.onclick = () => openUpload({ locs: b.dataset.upload ? [b.dataset.upload] : [] }));
  c.querySelectorAll("[data-new]").forEach((b) => b.onclick = () => openCard(null, { type: b.dataset.new, locs: b.dataset.loc ? [b.dataset.loc] : [], region: b.dataset.loc && S.region ? S.region : "" }));
  const crit = $("crit-edit"); if (crit) crit.onclick = () => editCriteria(crit.dataset.k);
  if (searching) {
    bindExcelSearch(); bindReportLinks();
    c.querySelectorAll("[data-qt]").forEach((b) => b.onclick = () => { S.qType = b.dataset.qt; UI.render(); });
    c.querySelectorAll("[data-goloc]").forEach((b) => b.onclick = () => { clearSearch(); location.hash = "#/loc/" + b.dataset.goloc; });
    c.querySelectorAll(".xhit").forEach((el) => el.onclick = () => {
      S.xt = { id: el.dataset.xid, sheet: +el.dataset.xs, q: S.q, sort: -1, dir: 1, page: 0, regionOnly: false };
      S.q = ""; S.qType = ""; $("q").value = "";
      if (location.hash === "#/excel/" + el.dataset.xid) UI.render(); else location.hash = "#/excel/" + el.dataset.xid;
    });
    $("q-clear").onclick = clearSearch;
    return;
  }
  c.querySelectorAll("[data-hdue]").forEach((a) => a.onclick = () => { S.hv.due = true; S.hv.view = "board"; });
  c.querySelectorAll("[data-qopen]").forEach((a) => a.onclick = () => { S.qf = { ...S.qf, type: "", status: a.dataset.qopen, loc: "", text: "" }; });
  if ($("home-quick")) bindHomeQuick();                  // 모르는 주소로 들어와 홈이 보일 때도
  if (v === "loc") { bindHojae(); bindAuto(); }
  c.querySelectorAll("[data-nhojae]").forEach((a) => a.onclick = () => openNewsOf("#hojae"));
  if (v === "news" && isOwner()) bindNews();
  if (v === "yt" && isOwner()) bindYt();
  if (v === "excel") bindExcel();
  if (v === "report") bindReport();
  if (v === "grades") { bindGrades(); bindReportLinks(); }
  if (v === "trash") bindTrash();
  if (v === "settings") bindSettings();
  if (v === "type") {
    bindQ();
    c.querySelectorAll("select[data-f]").forEach((s) => s.onchange = () => { S.qf[s.dataset.f] = s.value; UI.render(); });
    const qft = c.querySelector("input[data-f=text]"); let tm;
    if (qft) qft.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { if (!qft.isConnected) return; S.qf.text = qft.value; drawPart(questionRows()); bindQ(); }, 180); };
  }
}
function bindQ() {
  const c = $("content");
  c.querySelectorAll("tr.qrow").forEach((el) => el.onclick = () => openCard(S.cards.get(el.dataset.id)));
  c.querySelectorAll("th[data-sort]").forEach((th) => th.onclick = () => {
    const k = th.dataset.sort;
    S.qf.dir = S.qf.sort === k ? -S.qf.dir : k === "date" ? -1 : 1;
    S.qf.sort = k; UI.render();
  });
  const r = $("qf-reset"); if (r) r.onclick = () => { S.qf = { type: "", status: "", loc: "", text: "", sort: S.qf.sort, dir: S.qf.dir }; UI.render(); };
}

// ───────── 위쪽 줄 ─────────
$("btn-quick").onclick = openQuick;
$("fab").onclick = openQuick;
let qTimer;
$("q").addEventListener("input", (e) => {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => { S.q = e.target.value; UI.render(); window.scrollTo(0, 0); }, 180);
});
$("q").addEventListener("keydown", (e) => { if (e.key === "Escape") clearSearch(); });
function clearSearch() { clearTimeout(qTimer); const had = S.q; S.q = ""; S.qType = ""; $("q").value = ""; if (had) UI.render(); }
document.addEventListener("keydown", (e) => {
  const tag = (e.target.tagName || "").toLowerCase();
  if (e.key === "/" && !["input", "textarea", "select"].includes(tag) && !modalOpen()) { e.preventDefault(); $("q").focus(); }
  if (e.key === "Escape" && !e.isComposing && modalOpen()) askClose();
});
$("btn-user").onclick = (e) => { e.stopPropagation(); $("user-pop").classList.toggle("hidden"); };
document.addEventListener("click", () => $("user-pop").classList.add("hidden"));
