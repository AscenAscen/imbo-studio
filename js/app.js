import { CONFIG_OK, OWNER, auth, db, A, F } from "./fb.js";
import { REGIONS, SIDOS, SIDO_SHORT, regionLabel, regionFull } from "./regions.js";
import { KAKAO_JS_KEY } from "./kakao-key.js";
import { parseQuery, matchCard, snippet, highlight, esc } from "./search.js";
import * as B from "./backup.js";
import * as X from "./excel.js";
import * as AT from "./atlas.js";
import { norm } from "./search.js";

const $ = (id) => document.getElementById(id);

// ───────── 고정 목록 ─────────
export const LOCS = [
  ["pop", "인구", "👥"], ["job", "직장", "🏢"], ["traffic", "교통", "🚇"], ["school", "학군", "🏫"],
  ["env", "환경", "🌳"], ["supply", "공급", "🏗"], ["hojae", "호재", "🚀"]
];
const LOC = Object.fromEntries(LOCS.map(([k, n, i]) => [k, { n, i }]));
const TYPES = {
  memo: ["⚡", "메모"], question: ["❓", "질문"], lecture: ["📖", "강의메모"],
  thought: ["💭", "생각"], excel: ["📊", "엑셀"], hojae: ["🚀", "호재"]
};
const EDITABLE_TYPES = ["memo", "question", "lecture", "thought"];
const TRASH_DAYS = 30;
const COURSES = ["기초반", "실전반", "지방투자기초반", "열반스쿨", "특강", "기타"];
const SOURCES = ["강의 Q&A", "카페", "조모임", "임장 중", "내가 찾음", "기타"];

// ───────── 상태 ─────────
const S = {
  user: null, role: null,
  cards: new Map(),
  synonyms: [], criteria: {},
  region: localStorage.getItem("imbo.region") || "",
  incAll: localStorage.getItem("imbo.incAll") !== "0",
  q: "", qType: "",
  qf: { type: "", status: "", loc: "", text: "", sort: "date", dir: -1 },
  xdata: new Map(), xAll: false, xLoading: new Set(),
  news: new Map(), hstages: null, newsKw: [], newsStatus: null, nf: "new",
  hv: { kind: "", view: "board", due: false, drawId: "" },
  xt: { id: "", sheet: 0, q: "", sort: -1, dir: 1, page: 0, regionOnly: true },
  maintained: false, warn: null, lastBackup: null,
  unsub: null
};
const isOwner = () => S.role === "owner";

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
$("btn-logout").onclick = () => { if (S.unsub) S.unsub(); A.signOut(auth); };

const ACCESS_REF = F.doc(db, "imbo_config", "access");

A.onAuthStateChanged(auth, async (user) => {
  if (S.unsub) { S.unsub(); S.unsub = null; }
  if (!user) { show("view-login"); return; }
  show("view-loading");
  const email = (user.email || "").toLowerCase();
  const owner = email === OWNER;
  let snap;
  try { snap = await F.getDoc(ACCESS_REF); }
  catch (e) {
    if (e.code === "permission-denied") return denied(email);
    alert("불러오기 오류: " + e.code); return;
  }
  if (!snap.exists()) {
    if (!owner) return denied(email);
    await F.setDoc(ACCESS_REF, { viewers: [], createdAt: Date.now() });
    snap = await F.getDoc(ACCESS_REF);
  }
  const viewers = snap.data().viewers || [];
  const role = owner ? "owner" : viewers.includes(email) ? "viewer" : null;
  if (!role) return denied(email);
  S.user = user; S.role = role;
  start();
});
function denied(email) { $("denied-email").textContent = email; show("view-denied"); }

// ───────── 시작 ─────────
async function start() {
  show("view-app");
  document.body.classList.toggle("is-viewer", !isOwner());
  $("who").textContent = S.user.email;
  $("role-badge").textContent = isOwner() ? "주인" : "보기만";
  buildTabs();
  buildRegionSelect($("region"), S.region, true);
  $("inc-all").checked = S.incAll;

  await loadSettings();

  const col = F.collection(db, "imbo_cards");
  const q = isOwner() ? col : F.query(col, F.where("private", "==", false));
  S.unsub = F.onSnapshot(q, { includeMetadataChanges: false }, (snap) => {
    snap.docChanges().forEach((ch) => {
      if (ch.type === "removed") S.cards.delete(ch.doc.id);
      else S.cards.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() });
    });
    render();
    if (isOwner() && !S.maintained && !snap.metadata.fromCache) { S.maintained = true; maintenance(); }
  }, (err) => toast("카드를 불러오지 못했어요: " + err.code, true));

  if (isOwner()) subscribeReports();
  if (isOwner()) {
    S.unsubNews = F.onSnapshot(F.collection(db, "imbo_news"), (snap) => {
      snap.docChanges().forEach((ch) => {
        if (ch.type === "removed") S.news.delete(ch.doc.id);
        else S.news.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() });
      });
      render();
    }, () => {});
  }
  window.onhashchange = render;
  if (!location.hash) location.hash = "#/home";
  render();
}

async function loadSettings() {
  try {
    const [syn, cri, hs, nw, ns] = await Promise.all(["synonyms", "criteria", "hojae_stages", "news", "news_status"]
      .map((d) => F.getDoc(F.doc(db, "imbo_settings", d)).catch(() => null)));
    S.synonyms = syn && syn.exists() ? JSON.parse(syn.data().json || "[]") : [];
    S.criteria = cri && cri.exists() ? cri.data() : {};
    S.hstages = hs && hs.exists() ? JSON.parse(hs.data().json || "null") : null;
    S.newsKw = nw && nw.exists() ? JSON.parse(nw.data().json || "[]") : [];
    S.newsStatus = ns && ns.exists() ? ns.data() : null;
  } catch (e) { /* 처음엔 없을 수 있음 */ }
}

// 주인 접속 시: 휴지통 30일 정리 + 하루 한 번 자동 백업 + 급감 경고
async function maintenance() {
  try {
    const limit = Date.now() - TRASH_DAYS * 86400000;
    const old = [...S.cards.values()].filter((c) => c.deleted && (c.deletedAt || 0) < limit);
    for (const c of old) {
      if (c.type === "excel") await X.deleteRows(c.id);
      await F.deleteDoc(F.doc(db, "imbo_cards", c.id));
    }
    const r = await B.autoDaily(allCards());
    if (r.warn) { S.warn = r.warn; render(); }
    const meta = await B.getMeta();
    S.lastBackup = meta.lastDate || null;
    if ((location.hash || "").startsWith("#/settings")) render();
  } catch (e) { console.warn("정리·백업 오류", e); }
}

const allCards = () => [...S.cards.values()];
const liveCards = () => allCards().filter((c) => !c.deleted);

// ───────── 탭 ─────────
function buildTabs() {
  const loc = LOCS.map(([k, n, i]) => `<a href="#/loc/${k}" data-v="loc/${k}">${i} ${n}</a>`).join("");
  $("tabs").innerHTML = `
    <a href="#/home" data-v="home">🏠 홈</a>
    <span class="sep"></span>${loc}<span class="sep"></span>
    <a href="#/type/question" data-v="type/question">❓ 질문·강의</a>
    <a href="#/type/thought" data-v="type/thought">💭 생각</a>
    <span class="sep"></span>
    <a href="#/report" data-v="report">📝 임보작성</a>
    <a href="#/settings" data-v="settings" class="owner-only">⚙ 설정</a>`;
}

function buildRegionSelect(sel, value, withAllOption) {
  const groups = SIDOS.map((sd) => {
    const opts = REGIONS.filter((r) => r[1] === sd).map((r) => `<option value="${r[0]}">${esc(r[2])}</option>`).join("");
    return `<optgroup label="${esc(sd)}">${opts}</optgroup>`;
  }).join("");
  sel.innerHTML = (withAllOption ? `<option value="">전체 지역</option>` : `<option value="">지역 미지정</option><option value="ALL">지역 무관</option>`) + groups;
  sel.value = value || "";
}
$("region").onchange = (e) => { S.region = e.target.value; localStorage.setItem("imbo.region", S.region); render(); };
$("inc-all").onchange = (e) => { S.incAll = e.target.checked; localStorage.setItem("imbo.incAll", S.incAll ? "1" : "0"); render(); };

// ───────── 화면 그리기 ─────────
function route() {
  const h = (location.hash || "#/home").slice(2).split("/");
  return { v: h[0] || "home", p: h[1] || "" };
}

function render() {
  if (!S.user) return;
  const { v, p } = route();
  const searching = S.q.trim().length > 0;
  // 호재 지도에서 그리는 중이면 화면을 다시 그리지 않음 (그리던 선이 사라지지 않게)
  if (!searching && v === "loc" && p === "hojae" && S.hv.view === "map" && HM && (HM.draft || HM.path.length) && $("hmap")) return;
  const key = searching ? "" : (p ? `${v}/${p}` : v);
  document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("on", a.dataset.v === key));
  $("regionbar").classList.toggle("hidden", searching || v !== "loc");
  renderBanner();

  let html;
  if (searching) html = viewSearch();
  else if (v === "loc" && p === "hojae") html = viewHojae();
  else if (v === "loc" && LOC[p]) html = viewLoc(p);
  else if (v === "news" && isOwner()) html = viewNews();
  else if (v === "type") html = viewType(p);
  else if (v === "untagged") html = viewUntagged();
  else if (v === "excel" && p) html = viewExcel(p);
  else if (v === "trash" && isOwner()) html = viewTrash();
  else if (v === "settings" && isOwner()) html = viewSettings();
  else if (v === "report") html = viewReport();
  else html = viewHome();
  $("content").innerHTML = html;
  bindContent();
}

function renderBanner() {
  const w = S.warn;
  $("banner").innerHTML = w && isOwner() ? `
    <div class="warn">⚠ 카드가 <b>${w.prev}개 → ${w.now}개</b>로 크게 줄었어요. 실수로 지워졌다면
      <a href="#/settings">설정 → 백업</a>에서 ${esc(w.date)} 보관본으로 복구할 수 있어요.
      (확인 전까지 자동 백업을 멈춰 두었어요)
      <button class="btn btn-small" id="warn-ok">괜찮아요, 정상이에요</button></div>` : "";
  const ok = $("warn-ok");
  if (ok) ok.onclick = async () => {
    S.warn = null;
    await B.snapshot(allCards());
    toast("오늘 상태로 백업했어요");
    render();
  };
}

// 카드 목록
function cardTitle(c) {
  if (c.type === "lecture") {
    const head = [c.course, c.round ? `${c.round}강` : ""].filter(Boolean).join(" ");
    const t = c.title || String(c.body || "").split("\n")[0].slice(0, 40) || "(강의명 없음)";
    return head ? `[${head}] ${t}` : t;
  }
  if (c.title) return c.title;
  const first = String(c.body || "").split("\n")[0].trim();
  return first.length > 40 ? first.slice(0, 40) + "…" : first || "(내용 없음)";
}
function fmtDate(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  const now = new Date();
  const md = `${d.getMonth() + 1}.${d.getDate()}`;
  return d.getFullYear() === now.getFullYear() ? md : `${String(d.getFullYear()).slice(2)}.${md}`;
}
// 검색에 함께 넣을 글 (답변, 강의 정보, 이전 생각, 입지·지역 이름)
function searchText(c) {
  return [
    (c.answers || []).map((a) => `${a.who || ""} ${a.source || ""} ${a.text || ""}`).join(" "),
    c.lecture || "", c.course || "", c.teacher || "", c.round ? `${c.round}강` : "",
    (c.history || []).map((h) => h.body).join(" "),
    (c.locs || []).map((k) => LOC[k]?.n).join(" "), regionLabel(c.region),
    c.type === "hojae" ? [c.stage, c.apts, c.newsKw, c.planNow, HKINDS[c.kind]?.[1], (c.regions || []).map(regionLabel).join(" "), (c.sources || []).map((x) => x.title).join(" ")].join(" ") : ""
  ].join(" ");
}
function whoOf(c) {
  if (c.type === "lecture") return [c.course, c.round ? `${c.round}강` : "", c.teacher].filter(Boolean).join(" · ");
  return [...new Set((c.answers || []).map((a) => a.who).filter(Boolean))].join(", ") || "—";
}
const isOpenQ = (c) => c.type === "question" && c.status !== "done";

// 비슷한 질문 찾기 (두 글자씩 쪼개서 겹치는 비율)
function bigrams(s) {
  const n = String(s || "").toLowerCase().replace(/[\s?.!,~]/g, "");
  const set = new Set();
  for (let i = 0; i < n.length - 1; i++) set.add(n.slice(i, i + 2));
  return set;
}
function similarity(a, b) {
  const A = bigrams(a), Bs = bigrams(b);
  if (!A.size || !Bs.size) return 0;
  let inter = 0;
  A.forEach((x) => Bs.has(x) && inter++);
  return inter / (A.size + Bs.size - inter);
}

function badges(c) {
  const out = [];
  if (c.type === "question") {
    out.push(c.status === "done" ? `<span class="chip ok">✅ 해결</span>` : `<span class="chip warnc">❓ 미해결</span>`);
    if ((c.answers || []).length) out.push(`<span class="chip">💬 답변 ${c.answers.length}</span>`);
  }
  if (c.star) out.push(`<span class="chip star">⭐</span>`);
  if ((c.history || []).length) out.push(`<span class="chip">↺ 이전 생각 ${c.history.length}</span>`);
  if ((c.links || []).length) out.push(`<span class="chip">🔗 질문 ${c.links.length}</span>`);
  return out.join("");
}

function baseInfo(c) {
  if (!c.baseDate) return "";
  const [y, m] = c.baseDate.split("-").map(Number);
  const months = (new Date().getFullYear() - y) * 12 + (new Date().getMonth() + 1 - (m || 12));
  const label = m ? `${y}.${String(m).padStart(2, "0")}` : `${y}`;
  return months > 12 ? `<span class="chip stale">🕰 기준 ${label} (1년 넘음)</span>` : `<span class="chip">기준 ${label}</span>`;
}
function chips(c) {
  if (c.type === "hojae") return hojaeChip(c);
  const out = [badges(c)];
  if (c.type === "excel") {
    out.push(`<span class="chip">📊 ${(c.rowCount || 0).toLocaleString()}줄</span>`, baseInfo(c));
    if ((c.regions || []).length) out.push(`<span class="chip chip-r">📍 지역 ${c.regions.length}곳</span>`);
  }
  (c.locs || []).forEach((k) => LOC[k] && out.push(`<span class="chip">${LOC[k].i} ${LOC[k].n}</span>`));
  if (c.region) out.push(`<span class="chip chip-r">📍 ${esc(regionLabel(c.region))}</span>`);
  (c.free || []).forEach((t) => out.push(`<span class="chip chip-f">#${esc(t)}</span>`));
  return out.join("");
}
function listHTML(cards, terms, emptyMsg) {
  if (!cards.length) return `<div class="empty">${emptyMsg || "아직 카드가 없어요."}</div>`;
  return `<div class="list">${cards.map((c) => {
    const t = TYPES[c.type] || TYPES.memo;
    const title = terms ? highlight(cardTitle(c), terms) : esc(cardTitle(c));
    const firstAns = (c.answers || []).find((a) => a.text);
    const base = c.body || (firstAns ? `💬 ${firstAns.text}` : "") || (c.type === "excel" ? `${c.fileName || ""} · 시트 ${(c.sheets || []).length}개` : "");
    const sn = terms ? snippet(base + " " + searchText(c), terms) : esc(String(base).slice(0, 120));
    return `<div class="item" data-id="${c.id}">
      <div class="ic" title="${t[1]}">${t[0]}</div>
      <div class="main">
        <div class="ttl">${title}</div>
        ${sn && (c.title || terms || c.type === "excel") ? `<div class="sn">${sn}</div>` : ""}
        <div class="meta">${chips(c)}</div>
      </div>
      <div class="side">${c.private ? "🔒 " : ""}${fmtDate(c.updatedAt || c.createdAt)}${isOwner() ? `<button class="bk" data-bask="${c.id}" title="임보에 담기">🧺</button>` : ""}</div>
    </div>`;
  }).join("")}</div>`;
}
const byRecent = (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);

function regionOK(c) {
  if (!S.region) return true;
  if (c.region === S.region) return true;
  if ((c.regions || []).includes(S.region)) return true;
  return S.incAll && c.region === "ALL";
}
const isUntagged = (c) => !(c.locs || []).length && !c.region && !(c.free || []).length;

// 홈
function viewHome() {
  const live = liveCards();
  const cnt = (f) => live.filter(f).length;
  const recent = live.sort(byRecent).slice(0, 15);
  const trash = allCards().filter((c) => c.deleted).length;
  return `
    <div class="tiles">
      <div class="tile"><b>${live.length}</b><span>전체 카드</span></div>
      <a class="tile" href="#/type/question"><b>${cnt((c) => c.type === "question" || c.type === "lecture")}</b><span>❓ 질문·강의</span></a>
      <a class="tile" href="#/type/question" data-qopen="1"><b>${cnt(isOpenQ)}</b><span>❓ 미해결 질문</span></a>
      <a class="tile" href="#/type/thought"><b>${cnt((c) => c.type === "thought")}</b><span>💭 생각</span></a>
      <a class="tile" href="#/untagged"><b>${cnt(isUntagged)}</b><span>🏷 꼬리표 없는 카드</span></a>
      <a class="tile" href="#/loc/hojae" data-hdue="1"><b>${cnt(isDue)}</b><span>🔔 확인할 호재</span></a>
      ${isOwner() ? `<a class="tile" href="#/news"><b>${newNewsAll()}</b><span>📰 새 기사</span></a>` : ""}
      ${isOwner() ? `<a class="tile" href="#/trash"><b>${trash}</b><span>🗑 휴지통</span></a>` : ""}
    </div>
    ${isOwner() ? `
    <div class="panel quick">
      <textarea id="home-quick" rows="2" placeholder="⚡ 떠오른 걸 바로 적어 두세요. 꼬리표는 나중에 붙여도 돼요. (Ctrl+Enter 저장)"></textarea>
      <button class="btn btn-gold-s" id="home-quick-save">저장</button>
    </div>` : ""}
    <h3 class="h">최근 카드</h3>
    ${listHTML(recent, null, isOwner() ? "아직 카드가 없어요. 위 칸에 첫 메모를 적어 보세요." : "아직 공개된 카드가 없어요.")}`;
}

// 입지 탭
function viewLoc(k) {
  const L = LOC[k];
  const cards = liveCards().filter((c) => (c.locs || []).includes(k) && regionOK(c)).sort(byRecent);
  const cri = S.criteria[k] || "";
  const xl = cards.filter((c) => c.type === "excel"), other = cards.filter((c) => c.type !== "excel");
  return `
    <div class="head"><h2>${L.i} ${L.n}</h2>
      ${isOwner() ? `<div class="btns"><button class="btn btn-small" data-upload="${k}">📤 엑셀 올리기</button><button class="btn btn-small" data-new="memo" data-loc="${k}">+ 카드 추가</button></div>` : ""}</div>
    <div class="panel crit">
      <div class="crit-h">📌 내 판단 기준 ${isOwner() ? `<button class="btn btn-small" id="crit-edit" data-k="${k}">✏ 수정</button>` : ""}</div>
      <div class="crit-b">${cri ? esc(cri).replace(/\n/g, "<br>") : `<span class="muted">강의에서 배운 ${L.n} 판단 기준을 적어 두세요. 임보 쓸 때 바로 보고 적용해요.</span>`}</div>
    </div>
    <div class="auto">${autoHTML(k)}</div>
    ${xl.length ? `<h3 class="h">📊 올린 엑셀 <span class="muted">${xl.length}개</span></h3>${listHTML(xl)}` : ""}
    <h3 class="h">${L.n} 카드 <span class="muted">${other.length}개${S.region ? " · " + esc(regionLabel(S.region)) : ""}</span></h3>
    ${listHTML(other, null, "이 탭에 붙은 카드가 없어요.")}`;
}
function autoNote(k) {
  return { pop: "인구 막대그래프", job: "주요 기업 지도", traffic: "강남역까지 시간", school: "중학교 학업성취도", env: "대형마트·종합병원·스타벅스 지도", supply: "공급 물량", hojae: "단계 보드·타임라인·지도·뉴스" }[k];
}

// 질문·강의 / 생각
function viewType(p) {
  return p === "thought" ? viewThoughts() : viewQuestions();
}

function viewQuestions() {
  const f = S.qf;
  const all = liveCards().filter((c) => c.type === "question" || c.type === "lecture");
  let rows = all;
  if (f.type) rows = rows.filter((c) => c.type === f.type);
  if (f.status === "open") rows = rows.filter(isOpenQ);
  if (f.status === "done") rows = rows.filter((c) => c.type === "question" && c.status === "done");
  if (f.loc) rows = rows.filter((c) => (c.locs || []).includes(f.loc));
  let terms = null;
  if (f.text.trim()) {
    terms = parseQuery(f.text, S.synonyms);
    rows = rows.filter((c) => matchCard(c, terms, searchText(c)) != null);
  }
  const keyOf = {
    date: (c) => c.updatedAt || c.createdAt || 0,
    title: (c) => cardTitle(c),
    who: (c) => whoOf(c),
    type: (c) => c.type,
    status: (c) => (c.type === "question" ? (c.status === "done" ? 1 : 0) : 2),
    star: (c) => (c.star ? 1 : 0)
  }[f.sort] || ((c) => c.updatedAt);
  rows = [...rows].sort((a, b) => {
    const x = keyOf(a), y = keyOf(b);
    return (x < y ? -1 : x > y ? 1 : 0) * f.dir || byRecent(a, b);
  });
  const openN = all.filter(isOpenQ).length;
  const th = (k, label) => `<th data-sort="${k}" class="${f.sort === k ? "on" : ""}">${label}${f.sort === k ? (f.dir < 0 ? " ▼" : " ▲") : ""}</th>`;
  const btns = isOwner() ? `<button class="btn btn-small" data-new="question">+ 질문</button><button class="btn btn-small" data-new="lecture">+ 강의메모</button>` : "";
  const body = rows.map((c) => {
    const t = TYPES[c.type];
    const st = c.type === "question" ? (c.status === "done" ? `<span class="ok">✅ 해결</span>` : `<span class="warnt">❓ 미해결</span>`) : `<span class="muted">—</span>`;
    const title = terms ? highlight(cardTitle(c), terms) : esc(cardTitle(c));
    const locs = (c.locs || []).map((k) => LOC[k]?.n).filter(Boolean).join(", ") || `<span class="muted">—</span>`;
    return `<tr class="qrow" data-id="${c.id}">
      <td class="c-type">${t[0]} ${t[1]}</td>
      <td class="c-title">${c.star ? "⭐ " : ""}${title}${c.private ? " 🔒" : ""}${(c.answers || []).length ? ` <span class="muted">💬${c.answers.length}</span>` : ""}</td>
      <td class="c-who">${esc(whoOf(c))}</td>
      <td class="c-loc">${locs}</td>
      <td class="c-st">${st}</td>
      <td class="c-date">${fmtDate(c.updatedAt || c.createdAt)}</td></tr>`;
  }).join("");
  return `
    <div class="head"><h2>❓ 질문·강의정리</h2><div class="btns">${btns}</div></div>
    <div class="filters">
      <select data-f="type"><option value="">전체 종류</option><option value="question" ${f.type === "question" ? "selected" : ""}>❓ 질문</option><option value="lecture" ${f.type === "lecture" ? "selected" : ""}>📖 강의메모</option></select>
      <select data-f="status"><option value="">전체 상태</option><option value="open" ${f.status === "open" ? "selected" : ""}>❓ 미해결만 (${openN})</option><option value="done" ${f.status === "done" ? "selected" : ""}>✅ 해결만</option></select>
      <select data-f="loc"><option value="">전체 입지</option>${LOCS.map(([k, n, i]) => `<option value="${k}" ${f.loc === k ? "selected" : ""}>${i} ${n}</option>`).join("")}</select>
      <input data-f="text" placeholder="목록 안에서 찾기" value="${esc(f.text)}">
      ${f.type || f.status || f.loc || f.text ? `<button class="btn btn-small" id="qf-reset">필터 지우기</button>` : ""}
      <span class="muted">${rows.length} / ${all.length}개</span>
    </div>
    ${rows.length ? `<div class="tablewrap"><table class="qt">
      <thead><tr>${th("type", "종류")}${th("title", "제목")}${th("who", "답변자 · 강의")}<th>입지</th>${th("status", "상태")}${th("date", "날짜")}</tr></thead>
      <tbody>${body}</tbody></table></div>`
      : `<div class="empty">${all.length ? "조건에 맞는 카드가 없어요." : "아직 질문이나 강의메모가 없어요.<br>궁금한 걸 바로 적어 두고, 답을 들으면 채워 넣으세요."}</div>`}`;
}

function viewThoughts() {
  const cards = liveCards().filter((c) => c.type === "thought").sort(byRecent);
  const btns = isOwner() ? `<button class="btn btn-small" data-new="thought">+ 생각</button>` : "";
  return `
    <div class="head"><h2>💭 생각정리</h2><div class="btns">${btns}</div></div>
    <div class="note">생각을 고치면 예전 생각이 자동으로 남아요. 카드를 열어 "이전 생각"에서 흐름을 볼 수 있어요.</div>
    ${listHTML(cards, null, "아직 생각 카드가 없어요.")}`;
}

function viewUntagged() {
  const cards = liveCards().filter(isUntagged).sort(byRecent);
  return `<div class="head"><h2>🏷 꼬리표 없는 카드</h2></div>
    <div class="note">빠른 메모로 적어 둔 카드예요. 눌러서 입지·지역 꼬리표를 붙여 주세요.</div>
    ${listHTML(cards, null, "모든 카드에 꼬리표가 붙어 있어요 👍")}`;
}


// 검색 결과
function viewSearch() {
  const terms = parseQuery(S.q, S.synonyms);
  const hits = liveCards()
    .map((c) => ({ c, s: matchCard(c, terms, searchText(c)) }))
    .filter((x) => x.s != null && (!S.qType || x.c.type === S.qType))
    .sort((a, b) => b.s - a.s || byRecent(a.c, b.c));
  const order = ["question", "lecture", "thought", "memo", "excel", "hojae"];
  const typeChips = [["", "전체"], ...order.map((t) => [t, TYPES[t][0] + " " + TYPES[t][1]])]
    .map(([t, n]) => `<button class="pill ${S.qType === t ? "on" : ""}" data-qt="${t}">${n}</button>`).join("");
  let body = "";
  const xhtml = !S.qType || S.qType === "excel" ? excelSearchHTML(terms) : "";
  if (!hits.length && !xhtml) body = `<div class="empty small-empty">카드에서는 "${esc(S.q)}"을(를) 찾지 못했어요.<br><span class="muted">설정 → 동의어 사전에 비슷한 말을 넣어 두면 더 잘 찾아요.</span></div>`;
  else for (const t of order) {
    const g = hits.filter((x) => x.c.type === t).map((x) => x.c);
    if (g.length) body += `<h3 class="h">${TYPES[t][0]} ${TYPES[t][1]} <span class="muted">${g.length}</span></h3>${listHTML(g, terms)}`;
  }
  body += xhtml;
  return `<div class="head"><h2>🔍 "${esc(S.q)}" <span class="muted">카드 ${hits.length}건</span></h2>
    <button class="btn btn-small" id="q-clear">✕ 검색 닫기</button></div>
    <div class="pills">${typeChips}</div>${body}`;
}

// 휴지통
function viewTrash() {
  const cards = allCards().filter((c) => c.deleted).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  const left = (c) => Math.max(0, TRASH_DAYS - Math.floor((Date.now() - (c.deletedAt || 0)) / 86400000));
  return `<div class="head"><h2>🗑 휴지통</h2></div>
    <div class="note">지운 카드는 ${TRASH_DAYS}일 동안 여기 보관돼요. 그 뒤엔 자동으로 완전히 지워져요.</div>
    ${cards.length ? `<div class="list">${cards.map((c) => `
      <div class="item trash">
        <div class="ic">${(TYPES[c.type] || TYPES.memo)[0]}</div>
        <div class="main"><div class="ttl">${esc(cardTitle(c))}</div><div class="meta muted">${left(c)}일 뒤 완전 삭제</div></div>
        <div class="side"><button class="btn btn-small" data-restore="${c.id}">되살리기</button>
          <button class="btn btn-small danger" data-purge="${c.id}">완전 삭제</button></div>
      </div>`).join("")}</div>` : `<div class="empty">휴지통이 비어 있어요.</div>`}`;
}

// 설정
function viewSettings() {
  const syn = S.synonyms.map((g) => g.join(" = ")).join("\n");
  return `
    <div class="head"><h2>⚙ 설정</h2></div>

    <div class="panel"><h3>👥 허용 목록</h3>
      <div id="viewer-list"><span class="muted">불러오는 중…</span></div>
      <div class="row"><input id="viewer-input" type="email" placeholder="허용할 구글 이메일 입력"><button id="btn-add" class="btn">+ 추가</button></div>
      <p class="muted">허용한 사람은 <b>보기만</b> 할 수 있고, 🔒 카드는 아예 보이지 않아요.</p>
    </div>

    <div class="panel"><h3>🔤 동의어 사전</h3>
      <p class="muted">한 줄에 한 묶음, 같은 뜻인 말을 <b>=</b> 로 이어 주세요. 하나로 검색해도 다 찾아요.</p>
      <textarea id="syn" rows="6" placeholder="GTX = 지티엑스&#10;구디 = 구로디지털단지&#10;초품아 = 초등학교 품은 아파트">${esc(syn)}</textarea>
      <div class="row"><button class="btn" id="syn-save">저장</button></div>
    </div>

    <div class="panel"><h3>🛡 백업</h3>
      <p>${S.lastBackup ? `🟢 마지막 자동 백업: <b>${esc(S.lastBackup)}</b>` : "🟡 아직 자동 백업 기록이 없어요"}
        <span class="muted"> · 하루 한 번 자동, 최근 7일 보관</span></p>
      <div class="row wrap">
        <button class="btn" id="bk-now">지금 백업</button>
        <button class="btn" id="bk-restore">보관본에서 복구</button>
        <button class="btn" id="bk-xlsx">📊 전체 엑셀 내보내기</button>
        <button class="btn" id="bk-json">💾 백업 파일 내려받기</button>
        <label class="btn">📂 백업 파일 불러오기<input type="file" id="bk-file" accept=".json" hidden></label>
      </div>
      <p class="muted">백업 파일(.json)은 PC나 구글 드라이브에 가끔 따로 보관해 두면 더 안전해요.</p>
    </div>

    <div class="panel"><h3>📰 뉴스 자동 수집</h3>
      <p>${S.newsStatus && S.newsStatus.lastRun ? `🟢 마지막 수집: <b>${new Date(S.newsStatus.lastRun).toLocaleString("ko-KR")}</b> · 새 기사 ${S.newsStatus.added}건${S.newsStatus.error ? ` <span class="bad">⚠ ${esc(S.newsStatus.error)}</span>` : ""}` : "🟡 아직 수집 기록이 없어요 (GitHub → Actions → 호재 뉴스 자동 수집 → Run workflow)"}</p>
      <p class="muted">호재 카드 이름(또는 카드의 뉴스 검색어)은 자동으로 찾아요. 그 밖에 찾고 싶은 말을 한 줄에 하나씩 적어 주세요.</p>
      <textarea id="news-kw" rows="4" class="inp wide" placeholder="안양 재건축&#10;평촌 리모델링">${esc(S.newsKw.join("\n"))}</textarea>
      <div class="row"><button class="btn" id="news-kw-save">저장</button><a class="btn" href="#/news">📰 기사 보기</a></div>
    </div>

    <div class="panel"><h3>🚀 호재 단계</h3>
      <p class="muted">한 줄에 <b>단계 이름 = 칸</b> 으로 적어요. 칸은 ${LEVELS.join(" · ")} 중 하나예요. (전체 보기 보드에서 그 칸에 놓여요)</p>
      <div class="grid3 eq">${[["traffic", "🚇 교통"], ["dev", "🏗 개발"], ["other", "🏢🌳🏫 일자리·환경·학군"]].map(([g, n]) => `<div><div class="lbl">${n}</div>
        <textarea class="inp wide hst" data-g="${g}" rows="8">${esc(stagesOf(g === "other" ? "job" : g).map(([a, lv]) => `${a} = ${LEVELS[lv]}`).join("\n"))}</textarea></div>`).join("")}</div>
      <div class="row"><button class="btn" id="hst-save">저장</button><button class="btn" id="hst-reset">처음 상태로</button></div>
    </div>

    <div class="panel"><h3>📥 입지 자료 자동 수집</h3>
      ${(() => { const d = ext("dstat"); if (d === undefined) return `<p class="muted">불러오는 중…</p>`; if (!d) return `<p>🟡 아직 수집 기록이 없어요 (GitHub → Actions → 입지 자료 자동 수집 → Run workflow)</p>`;
        const p = d.population || {}, h = d.hospitals || {};
        return `<p class="muted">마지막 실행: ${esc(d.at || "")}</p>${d.stop ? `<p class="bad">⚠ ${esc(d.stop)}</p>` : ""}
          <p>${p.ok ? `🟢 인구: ${esc(p.latest || "")} 기준${p.missing ? ` · 아직 ${p.missing}개 남음 (다음 실행 때 이어서 받아요)` : " · 다 받음"}` : `🔴 인구: ${esc(p.why || "아직 없음")}`}</p>
          <p>${h.ok ? `🟢 종합병원: ${h.count}곳` : `🔴 종합병원: ${esc(h.why || "아직 없음")}`}</p>`; })()}
      <p class="muted">한 달에 한 번(매달 3일 새벽) 자동으로 받아요. 단지 아틀라스의 학군·공급 자료는 따로 받을 필요 없이 바로 써요.</p>
    </div>

    <div class="panel"><h3>📊 엑셀 자료 관리</h3>
      ${(() => { const xs = liveCards().filter((c) => c.type === "excel").sort(byRecent);
        return xs.length ? `<div class="list">${xs.map((c) => `<div class="item" data-id="${c.id}"><div class="ic">📊</div><div class="main"><div class="ttl">${esc(c.title)}${c.private ? " 🔒" : ""}</div>
          <div class="meta">${chips(c)}</div></div><div class="side">${fmtDate(c.updatedAt)}</div></div>`).join("")}</div>
          <p class="muted">총 ${xs.reduce((a, c) => a + (c.rowCount || 0), 0).toLocaleString()}줄</p>` : `<p class="muted">아직 올린 엑셀이 없어요.</p>`; })()}
      <div class="row"><button class="btn" data-upload="">📤 엑셀 올리기</button></div>
      <p class="muted">엑셀 표 내용은 자동 백업(보관본)에 들어가지 않아요. 원본 파일은 PC나 구글 드라이브에 따로 보관해 두세요.</p>
    </div>

    <div class="panel"><h3>🗂 정리</h3>
      <div class="row wrap"><a class="btn" href="#/trash">🗑 휴지통 (${allCards().filter((c) => c.deleted).length})</a>
        <a class="btn" href="#/untagged">🏷 꼬리표 없는 카드 (${liveCards().filter(isUntagged).length})</a></div>
    </div>`;
}

// ───────── 이벤트 연결 ─────────
function bindContent() {
  const c = $("content");
  c.querySelectorAll(".item[data-id]").forEach((el) => el.onclick = () => openCard(S.cards.get(el.dataset.id)));
  c.querySelectorAll("[data-bask]").forEach((b) => b.onclick = (e) => {
    e.stopPropagation();
    const cd = S.cards.get(b.dataset.bask);
    if (cd) openBasket({ kind: "card", id: cd.id, title: cardTitle(cd) }, defaultSec(cd));
  });
  c.querySelectorAll("[data-upload]").forEach((b) => b.onclick = () => openUpload({ locs: b.dataset.upload ? [b.dataset.upload] : [] }));
  c.querySelectorAll(".xhit").forEach((el) => el.onclick = () => {
    S.xt = { id: el.dataset.xid, sheet: +el.dataset.xs, q: S.q, sort: -1, dir: 1, page: 0, regionOnly: false };
    S.q = ""; S.qType = ""; $("q").value = ""; location.hash = "#/excel/" + el.dataset.xid;
  });
  bindExcel();
  bindHojae();
  bindNews();
  bindAuto();
  if (route().v === "report" && !S.q.trim()) bindReport();
  c.querySelectorAll("[data-new]").forEach((b) => b.onclick = () => openCard(null, { type: b.dataset.new, locs: b.dataset.loc ? [b.dataset.loc] : [], region: b.dataset.loc && S.region ? S.region : "" }));
  c.querySelectorAll("[data-qt]").forEach((b) => b.onclick = () => { S.qType = b.dataset.qt; render(); });
  c.querySelectorAll("[data-restore]").forEach((b) => b.onclick = () => updateCard(b.dataset.restore, { deleted: false, deletedAt: null }, "되살렸어요"));
  c.querySelectorAll("[data-purge]").forEach((b) => b.onclick = async () => {
    if (!confirm("완전히 삭제할까요? 되돌릴 수 없어요.")) return;
    const pc = S.cards.get(b.dataset.purge);
    if (pc && pc.type === "excel") await X.deleteRows(pc.id);
    await F.deleteDoc(F.doc(db, "imbo_cards", b.dataset.purge)); toast("완전히 삭제했어요");
  });
  c.querySelectorAll("tr.qrow").forEach((el) => el.onclick = () => openCard(S.cards.get(el.dataset.id)));
  c.querySelectorAll("[data-hdue]").forEach((a) => a.onclick = () => { S.hv.due = true; S.hv.view = "board"; });
  c.querySelectorAll("[data-qopen]").forEach((a) => a.onclick = () => { S.qf = { ...S.qf, type: "", status: "open", loc: "", text: "" }; });
  c.querySelectorAll("select[data-f]").forEach((s) => s.onchange = () => { S.qf[s.dataset.f] = s.value; render(); });
  c.querySelectorAll("th[data-sort]").forEach((th) => th.onclick = () => {
    const k = th.dataset.sort;
    S.qf.dir = S.qf.sort === k ? -S.qf.dir : (k === "date" || k === "star" ? -1 : 1);
    S.qf.sort = k; render();
  });
  const qft = c.querySelector("input[data-f=text]");
  if (qft) {
    let tm;
    qft.oninput = () => { clearTimeout(tm); tm = setTimeout(() => {
      S.qf.text = qft.value; render();
      const again = $("content").querySelector("input[data-f=text]");
      again.focus(); again.setSelectionRange(again.value.length, again.value.length);
    }, 250); };
  }
  const qfr = $("qf-reset"); if (qfr) qfr.onclick = () => { S.qf = { type: "", status: "", loc: "", text: "", sort: S.qf.sort, dir: S.qf.dir }; render(); };
  const clr = $("q-clear"); if (clr) clr.onclick = clearSearch;
  const crit = $("crit-edit"); if (crit) crit.onclick = () => editCriteria(crit.dataset.k);
  const hq = $("home-quick");
  if (hq) {
    const save = async () => { if (await quickSave(hq.value)) hq.value = ""; };
    $("home-quick-save").onclick = save;
    hq.onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save(); };
  }
  if ($("viewer-list")) bindSettings();
}

// ───────── 카드 저장 ─────────
async function quickSave(text, type = "memo") {
  const body = String(text || "").trim();
  if (!body) { toast("내용을 적어 주세요", true); return false; }
  await saveCard(null, { type, title: "", body, locs: [], region: "", free: [], private: false });
  toast("⚡ 저장했어요");
  return true;
}

async function saveCard(id, data) {
  const now = Date.now();
  try {
    if (id) await F.updateDoc(F.doc(db, "imbo_cards", id), { ...data, updatedAt: now });
    else {
      const ref = F.doc(F.collection(db, "imbo_cards"));
      await F.setDoc(ref, { ...data, private: !!data.private, deleted: false, deletedAt: null, createdAt: now, updatedAt: now });
    }
    return true;
  } catch (e) { toast("저장 실패: " + e.code, true); return false; }
}
async function updateCard(id, patch, msg) {
  try { await F.updateDoc(F.doc(db, "imbo_cards", id), patch); if (msg) toast(msg); }
  catch (e) { toast("실패: " + e.code, true); }
}

// 카드 열기 (주인 = 고치기 / 보기만 = 읽기)
function openCard(card, preset = {}) {
  if (card && card.type === "excel") { location.hash = "#/excel/" + card.id; return; }
  if ((card && card.type === "hojae") || (!card && preset.type === "hojae")) return openHojae(card);
  if (!card && !isOwner()) return;
  if (!isOwner()) return openRead(card);
  const c = card ? JSON.parse(JSON.stringify(card)) : {
    type: "memo", title: "", body: "", locs: [], region: "", free: [], private: false,
    answers: [], status: "open", star: false, lecture: "", course: "", teacher: "", round: "",
    links: [], history: [], ...preset
  };
  c.answers = c.answers || []; c.links = c.links || []; c.history = c.history || [];
  if (!card && c.type === "question" && !c.answers.length) c.answers.push({ who: "", source: SOURCES[0], text: "" });
  const typeOpts = EDITABLE_TYPES.includes(c.type) ? EDITABLE_TYPES : [c.type, ...EDITABLE_TYPES];
  const whos = [...new Set(["나", ...liveCards().flatMap((x) => (x.answers || []).map((a) => a.who)).filter(Boolean)])];
  const teachers = [...new Set(liveCards().map((x) => x.teacher).filter(Boolean))];
  const thoughtsFrom = card ? liveCards().filter((x) => x.type === "thought" && (x.links || []).includes(card.id)) : [];

  openModal(`
    <div class="sheet-h">${card ? "카드 고치기" : "새 카드"}<button class="x" data-close>✕</button></div>
    <div class="types">${typeOpts.map((t) => `<label class="pill ${c.type === t ? "on" : ""}"><input type="radio" name="ctype" value="${t}" ${c.type === t ? "checked" : ""} hidden>${TYPES[t][0]} ${TYPES[t][1]}</label>`).join("")}</div>

    <div class="sec" data-for="lecture"><div class="grid3">
      <div><div class="lbl">과정</div><select id="c-course" class="inp"><option value="">선택</option>${COURSES.map((x) => `<option ${c.course === x ? "selected" : ""}>${x}</option>`).join("")}</select></div>
      <div><div class="lbl">차수</div><input id="c-round" class="inp" inputmode="numeric" placeholder="예: 3" value="${esc(c.round)}"></div>
      <div><div class="lbl">강사(튜터)</div><input id="c-teacher" class="inp" list="teacher-list" value="${esc(c.teacher)}"><datalist id="teacher-list">${teachers.map((t) => `<option value="${esc(t)}">`).join("")}</datalist></div>
    </div></div>

    <div class="lbl" id="l-title">제목</div>
    <input id="c-title" class="inp" value="${esc(c.title)}">
    <div id="similar" class="similar hidden"></div>
    <div class="lbl" id="l-body">내용</div>
    <textarea id="c-body" class="inp" rows="6">${esc(c.body)}</textarea>

    <div class="sec" data-for="question">
      <div class="lbl">답변 <span class="muted">(튜터 답변, 조원 의견, 내가 찾은 답 — 여러 개 가능)</span></div>
      <div id="answers"></div>
      <button class="btn btn-small" id="ans-add">+ 답변 추가</button>
      <datalist id="who-list">${whos.map((w) => `<option value="${esc(w)}">`).join("")}</datalist>
      <div class="grid2 mt">
        <div><div class="lbl">관련 강의</div><input id="c-lecture" class="inp" placeholder="예: 실전반 3강" value="${esc(c.lecture)}"></div>
        <div><div class="lbl">상태</div><div class="stat">
          <label class="pill ${c.status !== "done" ? "on" : ""}"><input type="radio" name="cst" value="open" ${c.status !== "done" ? "checked" : ""} hidden>❓ 미해결</label>
          <label class="pill ${c.status === "done" ? "on" : ""}"><input type="radio" name="cst" value="done" ${c.status === "done" ? "checked" : ""} hidden>✅ 해결</label>
        </div></div>
      </div>
      ${thoughtsFrom.length ? `<div class="lbl mt">💭 이 질문에서 나온 생각</div><div class="linkchips">${thoughtsFrom.map((t) => `<span class="chip">${esc(cardTitle(t))}</span>`).join("")}</div>` : ""}
    </div>

    <div class="sec" data-for="thought">
      <div class="lbl">관련 질문 <span class="muted">(이 생각이 어떤 질문에서 나왔는지)</span></div>
      <div id="links" class="linkchips"></div>
      <input id="link-q" class="inp" placeholder="🔍 질문 찾아서 연결하기">
      <div id="link-sug" class="sug"></div>
      ${c.history.length ? `<details class="hist"><summary>↺ 이전 생각 ${c.history.length}개 보기</summary>${c.history.map((h) => `
        <div class="hitem"><div class="muted">${new Date(h.at).toLocaleString("ko-KR")}</div>${h.title ? `<b>${esc(h.title)}</b><br>` : ""}${esc(h.body).replace(/\n/g, "<br>")}</div>`).join("")}</details>` : ""}
    </div>

    <div class="lbl">입지</div>
    <div class="locs">${LOCS.map(([k, n, i]) => `<label class="pill ${(c.locs || []).includes(k) ? "on" : ""}"><input type="checkbox" value="${k}" ${(c.locs || []).includes(k) ? "checked" : ""} hidden>${i} ${n}</label>`).join("")}</div>
    <div class="grid2">
      <div><div class="lbl">지역</div><select id="c-region" class="inp"></select></div>
      <div><div class="lbl">자유 꼬리표 <span class="muted">(쉼표로 구분)</span></div><input id="c-free" class="inp" placeholder="예: 리모델링, 1기신도시" value="${esc((c.free || []).join(", "))}"></div>
    </div>
    <div class="row2">
      <label class="chk"><input type="checkbox" id="c-star" ${c.star ? "checked" : ""}> ⭐ 중요</label>
      <label class="chk"><input type="checkbox" id="c-private" ${c.private ? "checked" : ""}> 🔒 나만 보기 <span class="muted">(허용한 사람에게 안 보여요)</span></label>
    </div>
    <div class="sheet-f">
      ${card ? `<button class="btn danger" id="c-del">🗑</button><button class="btn" id="c-bask">🧺 담기</button>` : ""}
      <span class="spacer"></span>
      <button class="btn" data-close>취소</button>
      <button class="btn btn-gold-s" id="c-save">저장</button>
    </div>
    ${card ? `<p class="muted small">만든 날 ${new Date(c.createdAt).toLocaleString("ko-KR")} · 고친 날 ${new Date(c.updatedAt).toLocaleString("ko-KR")}</p>` : ""}`);

  buildRegionSelect($("c-region"), c.region, false);
  const sheet = $("sheet");
  const curType = () => sheet.querySelector(".types input:checked").value;

  // 종류에 따라 칸 보이기·이름 바꾸기
  const LABELS = {
    memo: ["제목", "제목 (비워 두면 내용 첫 줄)", "내용", "내용", 6],
    question: ["질문", "궁금한 점을 한 줄로", "질문 설명 (선택)", "상황이나 배경을 적어 두면 나중에 이해가 쉬워요", 3],
    lecture: ["강의명", "예: 입지 분석 — 직장과 교통", "강의 내용 정리", "배운 내용을 정리해 두세요", 12],
    thought: ["제목", "예: 평촌은 세대 분화가 핵심", "지금 생각", "지금 내 판단을 적어 두세요. 고치면 예전 생각은 자동으로 남아요", 8]
  };
  const applyType = () => {
    const t = curType();
    sheet.querySelectorAll(".types .pill").forEach((p) => p.classList.toggle("on", p.querySelector("input").checked));
    sheet.querySelectorAll(".sec").forEach((s) => s.classList.toggle("hidden", s.dataset.for !== t));
    const L = LABELS[t] || LABELS.memo;
    $("l-title").textContent = L[0]; $("c-title").placeholder = L[1];
    $("l-body").textContent = L[2]; $("c-body").placeholder = L[3]; $("c-body").rows = L[4];
    checkSimilar();
  };
  sheet.querySelectorAll(".types input").forEach((inp) => inp.onchange = applyType);
  sheet.querySelectorAll(".locs input").forEach((inp) => inp.onchange = () => inp.parentElement.classList.toggle("on", inp.checked));
  sheet.querySelectorAll(".stat input").forEach((inp) => inp.onchange = () =>
    sheet.querySelectorAll(".stat .pill").forEach((p) => p.classList.toggle("on", p.querySelector("input").checked)));

  // 답변 칸
  const ans = c.answers;
  const syncAns = () => sheet.querySelectorAll(".ans").forEach((el, i) => {
    ans[i].who = el.querySelector(".a-who").value.trim();
    ans[i].source = el.querySelector(".a-src").value;
    ans[i].text = el.querySelector(".a-text").value.trim();
  });
  const drawAns = () => {
    $("answers").innerHTML = ans.map((a, i) => `
      <div class="ans">
        <div class="ans-h">
          <input class="inp a-who" list="who-list" placeholder="답변자 (튜터·조원·나)" value="${esc(a.who)}">
          <select class="inp a-src">${SOURCES.map((s) => `<option ${a.source === s ? "selected" : ""}>${s}</option>`).join("")}</select>
          <button class="x a-del" data-i="${i}" title="이 답변 지우기">✕</button>
        </div>
        <textarea class="inp a-text" rows="3" placeholder="답변 내용">${esc(a.text)}</textarea>
      </div>`).join("") || `<div class="muted small">아직 답변이 없어요.</div>`;
    $("answers").querySelectorAll(".a-del").forEach((b) => b.onclick = () => { syncAns(); ans.splice(+b.dataset.i, 1); drawAns(); });
  };
  drawAns();
  $("ans-add").onclick = () => { syncAns(); ans.push({ who: "", source: SOURCES[0], text: "" }); drawAns(); sheet.querySelectorAll(".a-who")[ans.length - 1].focus(); };

  // 비슷한 질문 알림
  function checkSimilar() {
    const box = $("similar");
    const title = $("c-title").value.trim();
    if (curType() !== "question" || title.length < 4) { box.classList.add("hidden"); return; }
    const hits = liveCards()
      .filter((x) => x.type === "question" && (!card || x.id !== card.id))
      .map((x) => ({ x, s: similarity(title, x.title) }))
      .filter((h) => h.s >= 0.4).sort((a, b) => b.s - a.s).slice(0, 2);
    if (!hits.length) { box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    box.innerHTML = `⚠ 비슷한 질문이 있어요` + hits.map(({ x }) => {
      const a = (x.answers || []).find((y) => y.text);
      return `<div class="sim"><b>${esc(x.title)}</b> <span class="muted">${fmtDate(x.createdAt)} · ${x.status === "done" ? "✅ 해결" : "❓ 미해결"}</span>
        ${a ? `<div class="muted">💬 ${esc(a.who || "")}: ${esc(a.text.slice(0, 80))}${a.text.length > 80 ? "…" : ""}</div>` : ""}</div>`;
    }).join("");
  }
  let simT;
  $("c-title").oninput = () => { clearTimeout(simT); simT = setTimeout(checkSimilar, 250); };

  // 관련 질문 연결 (생각 카드)
  const links = c.links;
  const drawLinks = () => {
    $("links").innerHTML = links.map((id) => {
      const q = S.cards.get(id);
      return `<span class="chip">❓ ${esc(q ? cardTitle(q) : "(지워진 질문)")} <button class="x tiny" data-un="${id}">✕</button></span>`;
    }).join("") || `<span class="muted small">연결된 질문이 없어요.</span>`;
    $("links").querySelectorAll("[data-un]").forEach((b) => b.onclick = () => { links.splice(links.indexOf(b.dataset.un), 1); drawLinks(); });
  };
  drawLinks();
  $("link-q").oninput = () => {
    const v = $("link-q").value.trim();
    if (!v) { $("link-sug").innerHTML = ""; return; }
    const terms = parseQuery(v, S.synonyms);
    const qs = liveCards().filter((x) => x.type === "question" && !links.includes(x.id) && matchCard(x, terms, searchText(x)) != null).slice(0, 6);
    $("link-sug").innerHTML = qs.map((x) => `<button class="sug-i" data-link="${x.id}">❓ ${esc(cardTitle(x))}</button>`).join("") || `<div class="muted small">찾는 질문이 없어요.</div>`;
    $("link-sug").querySelectorAll("[data-link]").forEach((b) => b.onclick = () => { links.push(b.dataset.link); $("link-q").value = ""; $("link-sug").innerHTML = ""; drawLinks(); });
  };

  applyType();

  const doSave = async () => {
    const t = curType();
    syncAns();
    const data = {
      type: t,
      title: $("c-title").value.trim(),
      body: $("c-body").value.trim(),
      locs: [...sheet.querySelectorAll(".locs input:checked")].map((x) => x.value),
      region: $("c-region").value,
      free: $("c-free").value.split(",").map((x) => x.trim().replace(/^#/, "")).filter(Boolean),
      star: $("c-star").checked,
      private: $("c-private").checked
    };
    if (t === "question") {
      if (!data.title) { toast("질문을 적어 주세요", true); $("c-title").focus(); return; }
      data.answers = ans.filter((a) => a.text || a.who).map((a) => ({ who: a.who, source: a.source, text: a.text, at: a.at || Date.now() }));
      data.lecture = $("c-lecture").value.trim();
      data.status = sheet.querySelector(".stat input:checked").value;
    }
    if (t === "lecture") {
      data.course = $("c-course").value;
      data.round = $("c-round").value.trim();
      data.teacher = $("c-teacher").value.trim();
    }
    if (t === "thought") {
      data.links = [...links];
      if (card && card.type === "thought" && card.body && (card.body !== data.body || (card.title || "") !== data.title)) {
        data.history = [{ title: card.title || "", body: card.body, at: card.updatedAt || card.createdAt }, ...(card.history || [])].slice(0, 50);
      }
    }
    if (!data.title && !data.body) { toast("제목이나 내용을 적어 주세요", true); return; }
    if (await saveCard(card && card.id, data)) { closeModal(); toast(data.history && card && data.history.length > (card.history || []).length ? "저장했어요 (예전 생각도 남겨 뒀어요)" : "저장했어요"); }
  };
  $("c-save").onclick = doSave;
  sheet.querySelectorAll("textarea").forEach((ta) => ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) doSave(); }));
  const del = $("c-del");
  if (del) del.onclick = async () => { await updateCard(card.id, { deleted: true, deletedAt: Date.now() }, "휴지통으로 옮겼어요 (30일 보관)"); closeModal(); };
  const bk = $("c-bask");
  if (bk) bk.onclick = () => { closeModal(); openBasket({ kind: "card", id: card.id, title: cardTitle(card) }, defaultSec(card)); };
  setTimeout(() => (card ? $("c-body") : $("c-title")).focus(), 50);
}

// 보기만 계정용 읽기 화면
function openRead(card) {
  const t = TYPES[card.type] || TYPES.memo;
  const answers = (card.answers || []).filter((a) => a.text);
  const links = (card.links || []).map((id) => S.cards.get(id)).filter(Boolean);
  openModal(`<div class="sheet-h">${t[0]} ${t[1]}<button class="x" data-close>✕</button></div>
    <h3>${card.star ? "⭐ " : ""}${esc(cardTitle(card))}</h3>
    ${card.type === "lecture" && card.teacher ? `<p class="muted">강사: ${esc(card.teacher)}</p>` : ""}
    ${card.body ? `<div class="readbody">${esc(card.body).replace(/\n/g, "<br>")}</div>` : ""}
    ${card.type === "question" ? `<p>${card.status === "done" ? "✅ 해결" : "❓ 미해결"}${card.lecture ? ` · 관련 강의: ${esc(card.lecture)}` : ""}</p>
      ${answers.map((a) => `<div class="ans read"><div class="muted">💬 ${esc(a.who || "답변")} · ${esc(a.source || "")}</div>${esc(a.text).replace(/\n/g, "<br>")}</div>`).join("")}` : ""}
    ${links.length ? `<div class="lbl">관련 질문</div><div class="linkchips">${links.map((q) => `<span class="chip">❓ ${esc(cardTitle(q))}</span>`).join("")}</div>` : ""}
    ${(card.history || []).length ? `<details class="hist"><summary>↺ 이전 생각 ${card.history.length}개</summary>${card.history.map((h) => `<div class="hitem"><div class="muted">${new Date(h.at).toLocaleString("ko-KR")}</div>${esc(h.body).replace(/\n/g, "<br>")}</div>`).join("")}</details>` : ""}
    <div class="meta">${chips(card)}</div>
    <p class="muted">${new Date(card.updatedAt || card.createdAt).toLocaleString("ko-KR")}</p>`);
}

// 빠른 메모 창
function openQuick() {
  openModal(`
    <div class="sheet-h">⚡ 빠른 메모<button class="x" data-close>✕</button></div>
    <textarea id="qm-body" class="inp" rows="6" placeholder="강의 중이나 임장 중에 바로 적어 두세요"></textarea>
    <div class="types">${["memo", "question", "thought"].map((t, i) => `<label class="pill ${i ? "" : "on"}"><input type="radio" name="qmt" value="${t}" ${i ? "" : "checked"} hidden>${TYPES[t][0]} ${TYPES[t][1]}</label>`).join("")}</div>
    <p class="muted">꼬리표는 나중에 붙여도 돼요. (Ctrl+Enter 저장)</p>
    <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="qm-save">저장</button></div>`);
  const sheet = $("sheet");
  sheet.querySelectorAll(".types input").forEach((inp) => inp.onchange = () =>
    sheet.querySelectorAll(".types .pill").forEach((p) => p.classList.toggle("on", p.querySelector("input").checked)));
  const save = async () => {
    if (await quickSave($("qm-body").value, sheet.querySelector(".types input:checked").value)) closeModal();
  };
  $("qm-save").onclick = save;
  $("qm-body").onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save(); };
  setTimeout(() => $("qm-body").focus(), 50);
}
$("btn-quick").onclick = openQuick;
$("fab").onclick = openQuick;

function editCriteria(k) {
  openModal(`<div class="sheet-h">📌 ${LOC[k].i} ${LOC[k].n} — 내 판단 기준<button class="x" data-close>✕</button></div>
    <textarea id="cr-body" class="inp" rows="10" placeholder="예: 인구 50만 이상 도시 우선 / 세대수 증가도 같이 본다">${esc(S.criteria[k] || "")}</textarea>
    <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="cr-save">저장</button></div>`);
  $("cr-save").onclick = async () => {
    const val = $("cr-body").value.trim();
    try {
      await F.setDoc(F.doc(db, "imbo_settings", "criteria"), { [k]: val }, { merge: true });
      S.criteria[k] = val; closeModal(); render(); toast("저장했어요");
    } catch (e) { toast("저장 실패: " + e.code, true); }
  };
}

// ───────── 설정 화면 동작 ─────────
async function bindSettings() {
  const renderViewers = async () => {
    const snap = await F.getDoc(ACCESS_REF);
    const vs = snap.data().viewers || [];
    $("viewer-list").innerHTML = [`<div class="viewer"><span>${esc(OWNER)}</span><span class="role">주인</span></div>`]
      .concat(vs.map((v) => `<div class="viewer"><span>${esc(v)}</span><button class="btn btn-small" data-rm="${esc(v)}">삭제</button></div>`)).join("");
    $("viewer-list").querySelectorAll("[data-rm]").forEach((b) => b.onclick = async () => {
      if (!confirm(b.dataset.rm + " 을(를) 허용 목록에서 삭제할까요?")) return;
      await F.updateDoc(ACCESS_REF, { viewers: F.arrayRemove(b.dataset.rm) }); toast("삭제했어요"); renderViewers();
    });
  };
  renderViewers();
  $("btn-add").onclick = async () => {
    const v = $("viewer-input").value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return toast("이메일 형식을 확인해 주세요", true);
    if (v === OWNER) return toast("주인 이메일은 추가할 필요가 없어요", true);
    await F.updateDoc(ACCESS_REF, { viewers: F.arrayUnion(v) });
    $("viewer-input").value = ""; toast(v + " 추가했어요"); renderViewers();
  };

  $("news-kw-save").onclick = async () => {
    const kws = $("news-kw").value.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
    try { await F.setDoc(F.doc(db, "imbo_settings", "news"), { json: JSON.stringify(kws) }); S.newsKw = kws; toast(`추가 키워드 ${kws.length}개 저장했어요`); }
    catch (e) { toast("저장 실패: " + e.code, true); }
  };
  const saveStages = async (obj) => {
    try { await F.setDoc(F.doc(db, "imbo_settings", "hojae_stages"), { json: JSON.stringify(obj) }); S.hstages = obj; toast("호재 단계를 저장했어요"); render(); }
    catch (e) { toast("저장 실패: " + e.code, true); }
  };
  $("hst-save").onclick = () => {
    const obj = {};
    for (const ta of document.querySelectorAll(".hst")) {
      const rows = ta.value.split("\n").map((l) => l.split("=").map((x) => x.trim())).filter((r) => r[0]);
      const bad = rows.find((r) => !LEVELS.includes(r[1]));
      if (bad) return toast(`"${bad[0]}" 의 칸을 ${LEVELS.join("·")} 중에서 적어 주세요`, true);
      if (!rows.length) return toast("단계가 비어 있어요", true);
      obj[ta.dataset.g] = rows.map((r) => [r[0], LEVELS.indexOf(r[1])]);
    }
    saveStages(obj);
  };
  $("hst-reset").onclick = () => { if (confirm("호재 단계를 처음 상태로 되돌릴까요?")) saveStages(JSON.parse(JSON.stringify(DEFAULT_STAGES))); };
  $("syn-save").onclick = async () => {
    const groups = $("syn").value.split("\n").map((l) => l.split("=").map((x) => x.trim()).filter(Boolean)).filter((g) => g.length >= 2);
    try {
      await F.setDoc(F.doc(db, "imbo_settings", "synonyms"), { json: JSON.stringify(groups) });
      S.synonyms = groups; toast(`동의어 ${groups.length}묶음 저장했어요`);
    } catch (e) { toast("저장 실패: " + e.code, true); }
  };

  $("bk-now").onclick = async () => {
    try { const r = await B.snapshot(allCards()); S.lastBackup = r.date; S.warn = null; toast(`백업했어요 (카드 ${r.count}개)`); render(); }
    catch (e) { toast("백업 실패: " + (e.code || e.message), true); }
  };
  $("bk-json").onclick = () => B.downloadJSON(allCards());
  $("bk-xlsx").onclick = async () => {
    const rows = liveCards().sort(byRecent).map((c) => ({
      종류: (TYPES[c.type] || TYPES.memo)[1], 제목: cardTitle(c), 내용: c.body || "",
      답변: (c.answers || []).map((a) => `[${a.who || ""}/${a.source || ""}] ${a.text || ""}`).join("\n"),
      상태: c.type === "question" ? (c.status === "done" ? "해결" : "미해결") : "",
      강의: c.type === "lecture" ? whoOf(c) : (c.lecture || ""), 중요: c.star ? "⭐" : "",
      입지: (c.locs || []).map((k) => LOC[k]?.n).join(", "), 지역: regionLabel(c.region),
      꼬리표: (c.free || []).join(", "), 나만보기: c.private ? "예" : "",
      만든날: new Date(c.createdAt).toLocaleString("ko-KR"), 고친날: new Date(c.updatedAt).toLocaleString("ko-KR")
    }));
    if (!rows.length) return toast("내보낼 카드가 없어요", true);
    try { await B.downloadExcel(rows); } catch (e) { toast(e.message, true); }
  };
  $("bk-file").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const cards = await B.readJSONFile(f); confirmRestore(cards, `파일 "${f.name}"`); }
    catch (err) { toast(err.message, true); }
    e.target.value = "";
  };
  $("bk-restore").onclick = async () => {
    const meta = await B.getMeta();
    const ds = meta.dates || [];
    if (!ds.length) return toast("아직 보관본이 없어요", true);
    openModal(`<div class="sheet-h">보관본에서 복구<button class="x" data-close>✕</button></div>
      <p class="muted">고른 날짜의 카드를 되살려요. 그 뒤에 새로 만든 카드는 그대로 남아요.</p>
      <div class="list">${ds.map((d) => `<div class="item"><div class="main"><div class="ttl">${esc(d.date)}</div>
        <div class="meta muted">카드 ${d.count}개</div></div><div class="side"><button class="btn btn-small" data-day="${esc(d.date)}">이 날로 복구</button></div></div>`).join("")}</div>`);
    $("sheet").querySelectorAll("[data-day]").forEach((b) => b.onclick = async () => {
      try { const cards = await B.loadSnapshot(b.dataset.day); confirmRestore(cards, `${b.dataset.day} 보관본`); }
      catch (err) { toast(err.message, true); }
    });
  };
}

function confirmRestore(cards, label) {
  const live = cards.filter((c) => !c.deleted).length;
  openModal(`<div class="sheet-h">복구 미리보기<button class="x" data-close>✕</button></div>
    <p>${esc(label)}: 카드 <b>${live}개</b> (지금 ${liveCards().length}개)</p>
    <p class="muted">보관본에 있는 카드는 보관본 내용으로 덮어써요. 보관본에 없는 지금 카드는 지우지 않아요.</p>
    <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="rs-go">복구하기</button></div>`);
  $("rs-go").onclick = async () => {
    $("rs-go").disabled = true;
    try {
      const n = await B.restoreCards(cards, (d, t) => { $("rs-go").textContent = `${d}/${t}`; });
      closeModal(); S.warn = null; toast(`${n}개 카드를 복구했어요`); render();
    } catch (e) { toast("복구 실패: " + (e.code || e.message), true); $("rs-go").disabled = false; }
  };
}

// ───────── 📊 엑셀: 표 보기 ─────────
const rowNormCache = new WeakMap();
function rowNorm(r) {
  let n = rowNormCache.get(r);
  if (n === undefined) { n = norm(r.slice(2).join(" ")); rowNormCache.set(r, n); }
  return n;
}
const rowMatch = (r, terms) => terms.every((vs) => vs.some((v) => rowNorm(r).includes(v)));
const numOf = (v) => { const n = parseFloat(String(v).replace(/[,%\s원명개]/g, "")); return Number.isFinite(n) && /\d/.test(String(v)) ? n : null; };

function ensureRows(id) {
  if (S.xdata.has(id) || S.xLoading.has(id)) return;
  S.xLoading.add(id);
  X.loadRows(id, isOwner())
    .then((d) => { S.xdata.set(id, d); })
    .catch((e) => toast("표를 불러오지 못했어요: " + (e.code || e.message), true))
    .finally(() => { S.xLoading.delete(id); render(); });
}
function loadAllX() {
  if (S.xAll) return;
  S.xAll = "loading";
  X.loadAllRows(isOwner())
    .then((m) => { m.forEach((v, k) => S.xdata.set(k, v)); S.xAll = true; })
    .catch((e) => { S.xAll = false; toast("엑셀 내용을 불러오지 못했어요: " + (e.code || e.message), true); })
    .finally(render);
}

function filteredRows(c) {
  const t = S.xt;
  const data = S.xdata.get(c.id) || [];
  let rows = data[t.sheet] || [];
  if (t.regionOnly && S.region) rows = rows.filter((r) => r[0] === S.region);
  const terms = t.q.trim() ? parseQuery(t.q, S.synonyms) : null;
  if (terms) rows = rows.filter((r) => rowMatch(r, terms));
  if (t.sort >= 0) {
    const i = t.sort + 2;
    rows = [...rows].sort((a, b) => {
      const x = numOf(a[i]), y = numOf(b[i]);
      const d = x != null && y != null ? x - y : String(a[i]).localeCompare(String(b[i]), "ko");
      return d * t.dir;
    });
  }
  return { rows, terms };
}

function viewExcel(id) {
  const c = S.cards.get(id);
  if (!c) return `<div class="empty">자료를 찾을 수 없어요.</div>`;
  if (S.xt.id !== id) S.xt = { id, sheet: 0, q: "", sort: -1, dir: 1, page: 0, regionOnly: !!S.region && (c.regions || []).includes(S.region) };
  const t = S.xt;
  const sheets = c.sheets || [];
  const sh = sheets[t.sheet] || sheets[0] || { headers: [], rowCount: 0 };
  const head = `
    <div class="head"><h2>📊 ${esc(c.title)}${c.private ? " 🔒" : ""}</h2>
      <div class="btns">
        <button class="btn btn-small" onclick="history.back()">← 뒤로</button>
        ${isOwner() ? `<button class="btn btn-small" id="x-meta">✏ 정보 수정</button><button class="btn btn-small" id="x-replace">🔄 새 버전 올리기</button>${c.deleted ? "" : `<button class="btn btn-small danger" id="x-del">🗑</button>`}` : ""}
      </div></div>
    ${c.deleted ? `<div class="warn">🗑 휴지통에 있는 자료예요.</div>` : ""}
    <div class="meta xmeta">${chips(c)}<span class="chip chip-f">📄 ${esc(c.fileName || "")}</span></div>
    ${c.body ? `<p class="muted">${esc(c.body)}</p>` : ""}`;
  const data = S.xdata.get(id);
  if (!data) { ensureRows(id); return head + `<div class="empty">표를 불러오는 중…</div>`; }
  if (!(data[t.sheet] || []).length && sh.rowCount) {
    return head + `<div class="empty">표 내용이 비어 있어요.<br><span class="muted">백업에서 되살린 자료라면 원본 엑셀을 🔄 새 버전 올리기로 다시 올려 주세요.</span></div>`;
  }
  const { rows, terms } = filteredRows(c);
  const PAGE = 100;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  if (t.page >= pages) t.page = pages - 1;
  const view = rows.slice(t.page * PAGE, t.page * PAGE + PAGE);
  const hasReg = (c.regions || []).length > 0;
  const cell = (v, j) => {
    const s = String(v ?? "");
    const html = terms ? highlight(s, terms) : esc(s);
    return `<td class="${numOf(s) != null ? "num" : ""}${sh.regionCol === j ? " rcol" : ""}">${html}</td>`;
  };
  return head + `
    ${sheets.length > 1 ? `<div class="pills">${sheets.map((x, i) => `<button class="pill ${i === t.sheet ? "on" : ""}" data-xsheet="${i}">${esc(x.name)} <span class="muted">${x.rowCount.toLocaleString()}</span></button>`).join("")}</div>` : ""}
    <div class="filters">
      <input data-x="q" placeholder="🔍 표 안에서 찾기" value="${esc(t.q)}">
      ${hasReg ? `<select id="x-region"></select>
        <label class="chk small"><input type="checkbox" id="x-ronly" ${t.regionOnly ? "checked" : ""} ${S.region ? "" : "disabled"}> 고른 지역만</label>` : ""}
      ${t.q || t.sort >= 0 ? `<button class="btn btn-small" id="x-reset">초기화</button>` : ""}
      <span class="muted">${rows.length.toLocaleString()} / ${sh.rowCount.toLocaleString()}줄</span>
      <button class="btn btn-small" id="x-down">⬇ 엑셀로 내려받기</button>
      ${isOwner() ? `<button class="btn btn-small" id="x-bask">🧺 이 표 담기</button>` : ""}
    </div>
    <div class="xwrap"><table class="xt">
      <thead><tr><th class="rn">줄</th>${sh.headers.map((h, j) => `<th data-xsort="${j}" class="${t.sort === j ? "on" : ""}">${esc(h)}${t.sort === j ? (t.dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead>
      <tbody>${view.map((r) => `<tr><td class="rn">${r[1]}</td>${r.slice(2).map(cell).join("")}</tr>`).join("") || `<tr><td colspan="${sh.headers.length + 1}" class="muted">맞는 줄이 없어요.</td></tr>`}</tbody>
    </table></div>
    ${pages > 1 ? `<div class="pager"><button class="btn btn-small" data-xpage="${t.page - 1}" ${t.page ? "" : "disabled"}>◀</button>
      <span class="muted">${t.page + 1} / ${pages} 쪽</span>
      <button class="btn btn-small" data-xpage="${t.page + 1}" ${t.page < pages - 1 ? "" : "disabled"}>▶</button></div>` : ""}
    <p class="muted small">열 제목을 누르면 정렬돼요 (숫자는 크기순). 엑셀 원본에서의 줄 번호를 왼쪽에 보여줘요.</p>`;
}

function bindExcel() {
  const c = $("content");
  const id = S.xt.id, card = S.cards.get(id);
  c.querySelectorAll("[data-xsheet]").forEach((b) => b.onclick = () => { S.xt.sheet = +b.dataset.xsheet; S.xt.page = 0; S.xt.sort = -1; render(); });
  c.querySelectorAll("[data-xsort]").forEach((th) => th.onclick = () => {
    const j = +th.dataset.xsort;
    if (S.xt.sort === j) S.xt.dir = -S.xt.dir; else { S.xt.sort = j; S.xt.dir = numOf(((S.xdata.get(id) || [])[S.xt.sheet] || [])[0]?.[j + 2]) != null ? -1 : 1; }
    S.xt.page = 0; render();
  });
  c.querySelectorAll("[data-xpage]").forEach((b) => b.onclick = () => { S.xt.page = +b.dataset.xpage; render(); window.scrollTo(0, 0); });
  const q = c.querySelector("input[data-x=q]");
  if (q) {
    let tm;
    q.oninput = () => { clearTimeout(tm); tm = setTimeout(() => {
      S.xt.q = q.value; S.xt.page = 0; render();
      const again = $("content").querySelector("input[data-x=q]"); again.focus(); again.setSelectionRange(again.value.length, again.value.length);
    }, 250); };
  }
  const xr = $("x-region");
  if (xr) {
    buildRegionSelect(xr, S.region, true);
    [...xr.options].forEach((o) => { if (o.value && !(card.regions || []).includes(o.value)) o.remove(); });
    xr.querySelectorAll("optgroup").forEach((g) => { if (!g.children.length) g.remove(); });
    xr.onchange = () => { S.region = xr.value; localStorage.setItem("imbo.region", S.region); S.xt.regionOnly = !!S.region; S.xt.page = 0; render(); };
  }
  const ro = $("x-ronly"); if (ro) ro.onchange = () => { S.xt.regionOnly = ro.checked; S.xt.page = 0; render(); };
  const rs = $("x-reset"); if (rs) rs.onclick = () => { S.xt.q = ""; S.xt.sort = -1; S.xt.page = 0; render(); };
  const dn = $("x-down");
  if (dn) dn.onclick = async () => {
    const sh = card.sheets[S.xt.sheet];
    const { rows } = filteredRows(card);
    const out = rows.map((r) => Object.fromEntries(sh.headers.map((h, j) => [h, r[j + 2]])));
    if (!out.length) return toast("내려받을 줄이 없어요", true);
    try { await B.downloadExcel(out, sh.name.slice(0, 30)); } catch (e) { toast(e.message, true); }
  };
  const xb = $("x-bask");
  if (xb) xb.onclick = () => {
    const sh = card.sheets[S.xt.sheet];
    const { rows } = filteredRows(card);
    if (!rows.length) return toast("담을 줄이 없어요", true);
    openBasket({ kind: "table", title: `${card.title}${card.sheets.length > 1 ? " › " + sh.name : ""}${S.xt.q ? ` ("${S.xt.q}")` : ""}`,
      headers: sh.headers.slice(0, 10), rows: rows.slice(0, 15).map((r) => r.slice(2, 12).map((v) => String(v ?? ""))),
      src: `${card.title}${card.baseDate ? ` (기준 ${card.baseDate})` : ""}` }, defaultSec(card));
  };
  const meta = $("x-meta"); if (meta) meta.onclick = () => openExcelMeta(card);
  const repl = $("x-replace"); if (repl) repl.onclick = () => openUpload({}, card);
  const del = $("x-del");
  if (del) del.onclick = async () => {
    if (!confirm(`"${card.title}"을(를) 휴지통으로 옮길까요? (30일 보관)`)) return;
    await updateCard(card.id, { deleted: true, deletedAt: Date.now() }, "휴지통으로 옮겼어요");
    history.back();
  };
}

// 통합 검색 결과 안의 엑셀 줄
function excelSearchHTML(terms) {
  const xs = liveCards().filter((c) => c.type === "excel");
  if (!xs.length) return "";
  if (S.xAll !== true) { loadAllX(); return `<h3 class="h">📊 엑셀 표</h3><div class="muted">엑셀 내용을 불러오는 중…</div>`; }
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
      const sh = c.sheets[si] || { headers: [], name: "" };
      const cells = r.slice(2).map((v, j) => ({ h: sh.headers[j], v: String(v ?? "") })).filter((x) => x.v);
      const hitFirst = [...cells.filter((x) => terms.some((vs) => vs.some((v) => norm(x.v).includes(v)))), ...cells].filter((x, i, a) => a.indexOf(x) === i).slice(0, 7);
      return `<div class="item xhit" data-xid="${c.id}" data-xs="${si}">
        <div class="ic">📊</div>
        <div class="main"><div class="ttl">${esc(c.title)} <span class="muted">› ${esc(sh.name)} › ${r[1]}행</span></div>
          <div class="sn">${hitFirst.map((x) => `<span class="kv"><span class="muted">${esc(x.h)}</span> ${highlight(x.v, terms)}</span>`).join("")}</div></div>
        <div class="side">${r[0] ? esc(regionLabel(r[0])) : ""}</div></div>`;
    }).join("")}</div>`;
}

// ───────── 📊 엑셀: 올리기 창 ─────────
function openUpload(preset = {}, replace = null) {
  let parsed = null, fileName = "", pv = 0;
  const thisYear = new Date().getFullYear();
  openModal(`
    <div class="sheet-h">📤 ${replace ? "새 버전 올리기 — " + esc(replace.title) : "엑셀 올리기"}<button class="x" data-close>✕</button></div>
    <label class="drop" id="up-drop"><input type="file" id="up-file" accept=".xlsx,.xls,.csv" hidden>
      <b>📂 엑셀 파일 고르기</b><span class="muted">.xlsx · .xls · .csv — 여기로 끌어다 놓아도 돼요</span></label>
    <div id="up-body"></div>`);
  const handle = async (file) => {
    if (!file) return;
    fileName = file.name;
    $("up-body").innerHTML = `<div class="muted">"${esc(fileName)}" 읽는 중…</div>`;
    try {
      const sheets = await X.parseFile(file);
      if (!sheets.length) throw new Error("내용이 있는 시트가 없어요");
      parsed = sheets.map((s) => {
        const hr = X.detectHeader(s.aoa);
        const built = X.buildSheet(s.aoa, hr);
        return { name: s.name, aoa: s.aoa, headerRow: hr, built, include: built.rows.length > 0, regionCol: X.detectRegionCol(built.headers, built.rows) };
      });
      pv = Math.max(0, parsed.findIndex((s) => s.include));
      drawForm();
    } catch (e) { $("up-body").innerHTML = `<p class="bad">파일을 읽지 못했어요: ${esc(e.message)}</p>`; }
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
    const rows = s.built.rows.slice(0, 5);
    $("up-pv").innerHTML = `<div class="lbl">미리보기 — ${esc(s.name)} <span class="muted">(앞 5줄)</span></div>
      <div class="xwrap small"><table class="xt"><thead><tr>${s.built.headers.map((h, j) => `<th class="${s.regionCol === j ? "rcol" : ""}">${esc(h)}</th>`).join("")}${s.regionCol >= 0 ? `<th class="rcol">→ 지역</th>` : ""}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((v, j) => `<td class="${s.regionCol === j ? "rcol" : ""}">${esc(v)}</td>`).join("")}${s.regionCol >= 0 ? `<td class="rcol">${esc(regionLabel(X.matchRegion(r[s.regionCol])) || "—")}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
  }

  function drawForm() {
    const total = parsed.reduce((a, s) => a + s.built.rows.length, 0);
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
      <div class="lbl">시트 <span class="muted">(머리글 줄과 지역 열은 자동으로 찾았어요. 틀리면 고쳐 주세요)</span></div>
      <div class="sheets">${parsed.map((s, i) => `
        <div class="shrow ${i === pv ? "on" : ""}">
          <label class="chk"><input type="checkbox" data-inc="${i}" ${s.include ? "checked" : ""}> <b>${esc(s.name)}</b> <span class="muted">${s.built.rows.length.toLocaleString()}줄</span></label>
          <label class="muted">머리글 줄 <input type="number" min="1" class="num" data-hr="${i}" value="${s.headerRow + 1}"></label>
          <label class="muted">지역 열 <select data-rc="${i}"><option value="-1">없음</option>${s.built.headers.map((h, j) => `<option value="${j}" ${s.regionCol === j ? "selected" : ""}>${esc(h)}</option>`).join("")}</select></label>
          <button class="btn btn-small" data-pv="${i}">미리보기</button>
        </div>`).join("")}</div>
      <div id="up-pv" class="mt"></div>
      <label class="chk mt"><input type="checkbox" id="up-private" ${(form.priv ?? (replace && replace.private)) ? "checked" : ""}> 🔒 나만 보기</label>
      <div class="note mt">ⓘ 원본 파일은 저장하지 않고 표 내용만 저장해요. 원본은 PC나 구글 드라이브에 보관해 두세요.</div>
      <div id="up-dup"></div>
      <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="up-go">${replace ? "교체해서 올리기" : "올리기"}</button></div>`;
    const sheet = $("sheet");
    sheet.querySelectorAll("[data-close]").forEach((b) => b.onclick = closeModal);
    sheet.querySelectorAll(".locs input").forEach((inp) => inp.onchange = () => inp.parentElement.classList.toggle("on", inp.checked));
    sheet.querySelectorAll("[data-inc]").forEach((cb) => cb.onchange = () => { parsed[+cb.dataset.inc].include = cb.checked; });
    sheet.querySelectorAll("[data-hr]").forEach((inp) => inp.onchange = () => {
      const s = parsed[+inp.dataset.hr];
      s.headerRow = Math.max(0, Math.min(s.aoa.length - 1, (+inp.value || 1) - 1));
      s.built = X.buildSheet(s.aoa, s.headerRow);
      s.regionCol = X.detectRegionCol(s.built.headers, s.built.rows);
      pv = +inp.dataset.hr; keepForm(); drawForm();
    });
    sheet.querySelectorAll("[data-rc]").forEach((sel) => sel.onchange = () => { parsed[+sel.dataset.rc].regionCol = +sel.value; pv = +sel.dataset.rc; drawPreview(); });
    sheet.querySelectorAll("[data-pv]").forEach((b) => b.onclick = () => { pv = +b.dataset.pv; sheet.querySelectorAll(".shrow").forEach((r, i) => r.classList.toggle("on", i === pv)); drawPreview(); });
    $("up-go").onclick = () => go(false);
    drawPreview();
  }
  // 머리글 줄을 바꿔 다시 그릴 때 입력값 유지
  const form = {};
  function keepForm() {
    form.title = $("up-title").value; form.desc = $("up-desc").value;
    form.y = $("up-y").value; form.m = $("up-m").value; form.priv = $("up-private").checked;
    form.locs = [...$("sheet").querySelectorAll(".locs input:checked")].map((x) => x.value);
  }

  async function go(decided, target) {
    const title = $("up-title").value.trim();
    const incl = parsed.filter((s) => s.include && s.built.rows.length);
    if (!title) return toast("자료 이름을 적어 주세요", true);
    if (!incl.length) return toast("올릴 시트를 하나 이상 골라 주세요", true);
    const total = incl.reduce((a, s) => a + s.built.rows.length, 0);
    if (total > X.MAX_ROWS) return toast(`한 번에 ${X.MAX_ROWS.toLocaleString()}줄까지 올릴 수 있어요 (지금 ${total.toLocaleString()}줄). 시트를 나눠 올려 주세요.`, true);
    if (!replace && !decided) {
      const dup = liveCards().find((c) => c.type === "excel" && (c.title === title || c.fileName === fileName));
      if (dup) {
        $("up-dup").innerHTML = `<div class="similar">⚠ 같은 이름의 자료가 이미 있어요: <b>${esc(dup.title)}</b> <span class="muted">${(dup.rowCount || 0).toLocaleString()}줄 · ${esc(dup.baseDate || "")}</span>
          <div class="row"><button class="btn btn-small" id="dup-replace">기존 자료를 이걸로 교체</button><button class="btn btn-small" id="dup-keep">둘 다 두기</button></div></div>`;
        $("dup-replace").onclick = () => go(true, dup);
        $("dup-keep").onclick = () => go(true, null);
        return;
      }
    }
    const tgt = replace || target || null;
    const btn = $("up-go"); btn.disabled = true;
    const sheetPrivate = $("up-private").checked;
    const y = $("up-y").value, m = $("up-m").value;
    const locs = [...$("sheet").querySelectorAll(".locs input:checked")].map((x) => x.value);
    const desc = $("up-desc").value.trim();
    try {
      const id = tgt ? tgt.id : F.doc(F.collection(db, "imbo_cards")).id;
      if (tgt) { btn.textContent = "기존 표 지우는 중…"; await X.deleteRows(id); }
      const res = await X.saveRows(id, incl.map((s) => ({ name: s.name, headers: s.built.headers, rows: s.built.rows, rowNo: s.built.rowNo, headerRow: s.headerRow, regionCol: s.regionCol })),
        sheetPrivate, (d, t) => { btn.textContent = `저장 중 ${d}/${t}`; });
      const now = Date.now();
      const data = {
        type: "excel", title, body: desc, fileName, baseDate: m ? `${y}-${String(m).padStart(2, "0")}` : y,
        locs, region: "", regions: res.regions.slice(0, 400), sheets: res.sheets, rowCount: res.rowCount,
        private: sheetPrivate, updatedAt: now
      };
      if (tgt) await F.updateDoc(F.doc(db, "imbo_cards", id), data);
      else await F.setDoc(F.doc(db, "imbo_cards", id), { ...data, free: [], star: false, deleted: false, deletedAt: null, createdAt: now });
      S.xdata.delete(id);
      closeModal();
      toast(`📊 ${res.rowCount.toLocaleString()}줄 올렸어요${res.regions.length ? ` (지역 ${res.regions.length}곳 연결)` : ""}`);
      S.xt.id = ""; location.hash = "#/excel/" + id;
    } catch (e) {
      toast("올리기 실패: " + (e.code || e.message), true);
      btn.disabled = false; btn.textContent = "다시 올리기";
    }
  }
}

function openExcelMeta(c) {
  const [y, m] = (c.baseDate || "").split("-");
  const thisYear = new Date().getFullYear();
  openModal(`<div class="sheet-h">📊 자료 정보 수정<button class="x" data-close>✕</button></div>
    <div class="lbl">자료 이름</div><input id="xm-title" class="inp" value="${esc(c.title)}">
    <div class="grid2">
      <div><div class="lbl">자료 기준일</div><div class="row0">
        <select id="xm-y" class="inp">${Array.from({ length: 20 }, (_, i) => thisYear + 1 - i).map((v) => `<option ${String(v) === y ? "selected" : ""}>${v}</option>`).join("")}</select>
        <select id="xm-m" class="inp"><option value="">월 없음</option>${Array.from({ length: 12 }, (_, i) => i + 1).map((v) => `<option value="${v}" ${v === +m ? "selected" : ""}>${v}월</option>`).join("")}</select></div></div>
      <div><div class="lbl">설명</div><input id="xm-desc" class="inp" value="${esc(c.body || "")}"></div>
    </div>
    <div class="lbl">입지</div>
    <div class="locs">${LOCS.map(([k, n, i]) => `<label class="pill ${(c.locs || []).includes(k) ? "on" : ""}"><input type="checkbox" value="${k}" ${(c.locs || []).includes(k) ? "checked" : ""} hidden>${i} ${n}</label>`).join("")}</div>
    <div class="lbl">자유 꼬리표 <span class="muted">(쉼표로 구분)</span></div><input id="xm-free" class="inp" value="${esc((c.free || []).join(", "))}">
    <div class="row2"><label class="chk"><input type="checkbox" id="xm-star" ${c.star ? "checked" : ""}> ⭐ 중요</label>
      <label class="chk"><input type="checkbox" id="xm-private" ${c.private ? "checked" : ""}> 🔒 나만 보기</label></div>
    <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="xm-save">저장</button></div>`);
  const sheet = $("sheet");
  sheet.querySelectorAll(".locs input").forEach((inp) => inp.onchange = () => inp.parentElement.classList.toggle("on", inp.checked));
  $("xm-save").onclick = async () => {
    const priv = $("xm-private").checked;
    const mm = $("xm-m").value;
    const data = {
      title: $("xm-title").value.trim() || c.title, body: $("xm-desc").value.trim(),
      baseDate: mm ? `${$("xm-y").value}-${String(mm).padStart(2, "0")}` : $("xm-y").value,
      locs: [...sheet.querySelectorAll(".locs input:checked")].map((x) => x.value),
      free: $("xm-free").value.split(",").map((x) => x.trim().replace(/^#/, "")).filter(Boolean),
      star: $("xm-star").checked, private: priv
    };
    $("xm-save").disabled = true;
    try {
      if (priv !== !!c.private) await X.setRowsPrivate(c.id, priv);
      if (await saveCard(c.id, data)) { closeModal(); toast("저장했어요"); }
    } catch (e) { toast("저장 실패: " + (e.code || e.message), true); $("xm-save").disabled = false; }
  };
}

// ───────── 🚀 호재 ─────────
const HKINDS = { traffic: ["🚇", "교통"], job: ["🏢", "일자리"], dev: ["🏗", "개발"], env: ["🌳", "환경"], school: ["🏫", "학군"] };
const KIND_LOC = { traffic: "traffic", job: "job", env: "env", school: "school" };
const LEVELS = ["구상", "계획", "확정", "인허가", "착공", "완료", "무산"];
const LEVEL_COLOR = ["#8A949B", "#7FB3E0", "#3D8BD9", "#3FB37F", "#F0A04B", "#E5484D", "#5E5E5E"];
const DEFAULT_STAGES = {
  traffic: [["구상·공약", 0], ["계획 반영", 1], ["예타 통과", 2], ["기본·실시계획", 3], ["착공", 4], ["개통", 5], ["무산·보류", 6]],
  dev: [["정비구역 지정", 1], ["조합설립", 2], ["사업시행인가", 3], ["관리처분", 3], ["착공", 4], ["준공", 5], ["무산·보류", 6]],
  other: [["구상·발표", 0], ["계획 확정", 2], ["인허가", 3], ["착공", 4], ["완공", 5], ["무산·보류", 6]]
};
const stageGroup = (kind) => (kind === "traffic" ? "traffic" : kind === "dev" ? "dev" : "other");
const stagesOf = (kind) => (S.hstages && S.hstages[stageGroup(kind)]) || DEFAULT_STAGES[stageGroup(kind)];
function levelOf(c) {
  const st = stagesOf(c.kind).find((s) => s[0] === c.stage);
  return st ? st[1] : 0;
}
const hColor = (c) => LEVEL_COLOR[levelOf(c)];
const todayISO = () => B.todayKST();
const thisMonth = () => B.todayKST().slice(0, 7);
const isDue = (c) => c.type === "hojae" && c.nextCheck && c.nextCheck <= thisMonth();
function ynum(s) {
  if (!s) return null;
  const m = String(s).match(/^(\d{4})(?:-(\d{1,2}))?/);
  if (!m) return null;
  return +m[1] + (m[2] ? (+m[2] - 1) / 12 : 0.5);
}
function delayText(c) {
  const a = ynum(c.planFirst), b = ynum(c.planNow);
  if (a == null || b == null) return c.planNow ? `예정 ${esc(c.planNow)}` : "";
  const d = Math.round((b - a) * 10) / 10;
  const base = `처음 ${esc(c.planFirst)} → 지금 ${esc(c.planNow)}`;
  return d > 0 ? `${base} <b class="late">(${d % 1 ? d : Math.round(d)}년 지연)</b>` : d < 0 ? `${base} (앞당겨짐)` : base;
}
const newsOf = (id) => [...S.news.values()].filter((n) => (n.cards || []).includes(id));
const newNewsOf = (id) => newsOf(id).filter((n) => n.status === "new").length;
const newNewsAll = () => [...S.news.values()].filter((n) => n.status === "new").length;
function hojaeChip(c) {
  const out = [`<span class="chip hstage" style="--hc:${hColor(c)}">${esc(c.stage || "단계 없음")}</span>`];
  const regs = c.regions || [];
  if (regs.length) out.push(`<span class="chip chip-r">📍 ${regs.slice(0, 3).map((r) => esc(regionLabel(r))).join(", ")}${regs.length > 3 ? ` 외 ${regs.length - 3}` : ""}</span>`);
  if (c.planNow) out.push(`<span class="chip">예정 ${esc(c.planNow)}</span>`);
  const n = isOwner() ? newNewsOf(c.id) : 0;
  if (n) out.push(`<span class="chip newsc">📰 새 기사 ${n}</span>`);
  if (isDue(c)) out.push(`<span class="chip warnc">🔔 확인할 때</span>`);
  return out.join("");
}
function hojaeCards() {
  const hv = S.hv;
  return liveCards().filter((c) => c.type === "hojae")
    .filter((c) => !hv.kind || c.kind === hv.kind)
    .filter((c) => !S.region || (c.regions || []).includes(S.region))
    .filter((c) => !hv.due || isDue(c));
}

function viewHojae() {
  const hv = S.hv;
  const all = liveCards().filter((c) => c.type === "hojae");
  const cards = hojaeCards().sort(byRecent);
  const due = all.filter(isDue).length;
  const nn = isOwner() ? newNewsAll() : 0;
  const cri = S.criteria.hojae || "";
  let body;
  if (!all.length) body = `<div class="empty">아직 호재 카드가 없어요.${isOwner() ? "<br>+ 호재 추가로 첫 호재를 등록해 보세요." : ""}</div>`;
  else if (hv.view === "timeline") body = hojaeTimeline(cards);
  else if (hv.view === "map") body = hojaeMapHTML(cards);
  else body = hojaeBoard(cards);
  return `
    <div class="head"><h2>🚀 호재</h2><div class="btns">
      ${isOwner() ? `<a class="btn btn-small" href="#/news">📰 새 기사 ${nn}</a><button class="btn btn-small" data-new="hojae">+ 호재 추가</button>` : ""}</div></div>
    <div class="panel crit">
      <div class="crit-h">📌 내 판단 기준 ${isOwner() ? `<button class="btn btn-small" id="crit-edit" data-k="hojae">✏ 수정</button>` : ""}</div>
      <div class="crit-b">${cri ? esc(cri).replace(/\n/g, "<br>") : `<span class="muted">예: 착공 이상만 임보에 반영 / 가격 선반영 여부를 꼭 본다</span>`}</div>
    </div>
    <div class="filters">
      <div class="pills nomb">${[["", "전체"], ...Object.entries(HKINDS).map(([k, v]) => [k, v[0] + " " + v[1]])].map(([k, n]) => `<button class="pill ${hv.kind === k ? "on" : ""}" data-hkind="${k}">${n}</button>`).join("")}</div>
      <span class="spacer"></span>
      <div class="pills nomb">${[["board", "▦ 단계 보드"], ["timeline", "▬ 타임라인"], ["map", "🗺 지도"]].map(([k, n]) => `<button class="pill ${hv.view === k ? "on" : ""}" data-hview="${k}">${n}</button>`).join("")}</div>
    </div>
    <div class="filters">
      <label class="chk small"><input type="checkbox" id="h-due" ${hv.due ? "checked" : ""}> 🔔 확인할 호재만 (${due})</label>
      <span class="muted">${cards.length} / ${all.length}개${S.region ? " · " + esc(regionLabel(S.region)) : ""}</span>
    </div>
    ${body}`;
}

function hojaeBoard(cards) {
  const kind = S.hv.kind;
  const cols = kind ? stagesOf(kind).map(([name, lv]) => ({ key: name, label: name, lv, items: cards.filter((c) => c.stage === name) }))
    : LEVELS.map((name, lv) => ({ key: lv, label: name, lv, items: cards.filter((c) => levelOf(c) === lv) }));
  const mini = (c) => `<div class="hcard" draggable="${isOwner()}" data-hid="${c.id}" style="--hc:${hColor(c)}">
      <div class="hct">${c.star ? "⭐ " : ""}${HKINDS[c.kind] ? HKINDS[c.kind][0] : ""} ${esc(c.title)}${c.private ? " 🔒" : ""}</div>
      <div class="hcm">${kind ? "" : `<span>${esc(c.stage || "")}</span>`}${(c.regions || []).slice(0, 2).map((r) => `<span>${esc(regionLabel(r))}</span>`).join("")}${c.planNow ? `<span>예정 ${esc(c.planNow)}</span>` : ""}</div>
      <div class="hcb">${isOwner() && newNewsOf(c.id) ? `<span class="chip newsc">📰 ${newNewsOf(c.id)}</span>` : ""}${isDue(c) ? `<span class="chip warnc">🔔</span>` : ""}</div>
    </div>`;
  return `<div class="board">${cols.map((col) => `
      <div class="bcol" data-drop="${esc(String(col.key))}" data-lv="${col.lv}">
        <div class="bhead" style="--hc:${LEVEL_COLOR[col.lv]}">${esc(col.label)} <span class="muted">${col.items.length}</span></div>
        ${col.items.map(mini).join("")}
      </div>`).join("")}</div>
    <p class="muted small">${isOwner() ? "PC에서는 카드를 끌어서 다른 칸에 놓으면 단계가 바뀌고 날짜가 기록돼요. 휴대폰에서는 카드를 열어 단계를 바꿔 주세요." : ""}</p>`;
}

function hojaeTimeline(cards) {
  const rows = cards.filter((c) => c.planNow || c.planFirst || (c.stageLog || []).length);
  if (!rows.length) return `<div class="empty">예정 시기(처음 예정·지금 예정)를 적은 호재가 없어요.<br>호재 카드를 열어 예정 시기를 적으면 타임라인에 나와요.</div>`;
  const startOf = (c) => {
    const ds = (c.stageLog || []).map((l) => ynum(l.date)).filter((x) => x != null);
    return ds.length ? Math.min(...ds) : new Date(c.createdAt || Date.now()).getFullYear();
  };
  const nowY = new Date().getFullYear() + new Date().getMonth() / 12;
  const ys = rows.flatMap((c) => [startOf(c), ynum(c.planFirst), ynum(c.planNow)]).filter((x) => x != null).concat([nowY]);
  let y0 = Math.floor(Math.min(...ys)) - 1, y1 = Math.ceil(Math.max(...ys)) + 1;
  if (y1 - y0 < 6) y1 = y0 + 6;
  const pct = (y) => ((y - y0) / (y1 - y0)) * 100;
  const years = Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i);
  const sorted = [...rows].sort((a, b) => (ynum(a.planNow) || 9999) - (ynum(b.planNow) || 9999));
  return `<div class="tl">
    <div class="tl-row tl-axis"><div class="tl-l"></div><div class="tl-t">${years.map((y) => `<span style="left:${pct(y)}%">${y}</span>`).join("")}<i class="tl-now" style="left:${pct(nowY)}%"></i></div></div>
    ${sorted.map((c) => {
      const s = startOf(c), f = ynum(c.planFirst), n = ynum(c.planNow);
      const end1 = f ?? n ?? s + 0.5;
      const bar1 = `<b class="tl-bar" style="left:${pct(s)}%;width:${Math.max(0.6, pct(end1) - pct(s))}%;--hc:${hColor(c)}"></b>`;
      const bar2 = f != null && n != null && n > f ? `<b class="tl-bar late" style="left:${pct(f)}%;width:${pct(n) - pct(f)}%;--hc:${hColor(c)}"></b>` : "";
      return `<div class="tl-row" data-hid="${c.id}">
        <div class="tl-l"><span class="dot" style="background:${hColor(c)}"></span>${esc(c.title)}<div class="muted small">${esc(c.stage || "")}</div></div>
        <div class="tl-t">${years.map((y) => `<i class="tl-grid" style="left:${pct(y)}%"></i>`).join("")}<i class="tl-now" style="left:${pct(nowY)}%"></i>${bar1}${bar2}
          <span class="tl-txt">${delayText(c)}</span></div></div>`;
    }).join("")}
    <div class="tl-legend muted small"><b class="tl-bar sw"></b> 처음 예정까지 <b class="tl-bar late sw"></b> 늘어난 기간 <i class="tl-now sw"></i> 오늘</div>
  </div>`;
}

// ── 지도 ──
let kakaoReady = null;
function loadKakao() {
  if (window.kakao && window.kakao.maps && window.kakao.maps.LatLng) return Promise.resolve();
  if (!kakaoReady) {
    kakaoReady = new Promise((ok, bad) => {
      const s = document.createElement("script");
      s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(KAKAO_JS_KEY)}&libraries=services&autoload=false`;
      s.onload = () => window.kakao.maps.load(ok);
      s.onerror = () => { kakaoReady = null; bad(new Error("카카오 지도를 불러오지 못했어요")); };
      document.head.appendChild(s);
    });
  }
  return kakaoReady;
}
const geoOf = (c) => { try { return JSON.parse(c.geo || "{}"); } catch (e) { return {}; } };
function hojaeMapHTML(cards) {
  const drawable = liveCards().filter((c) => c.type === "hojae");
  return `
    ${isOwner() ? `<div class="filters maptools">
      <select id="hm-card"><option value="">✏ 그릴 호재 고르기</option>${drawable.map((c) => `<option value="${c.id}" ${S.hv.drawId === c.id ? "selected" : ""}>${esc(c.title)}</option>`).join("")}</select>
      <button class="btn btn-small" data-tool="line">✏ 선</button>
      <button class="btn btn-small" data-tool="area">▨ 영역</button>
      <button class="btn btn-small" data-tool="point">● 역</button>
      <button class="btn btn-small" id="hm-done">✓ 그리기 끝</button>
      <button class="btn btn-small" id="hm-undo">↩ 되돌리기</button>
      <button class="btn btn-small danger" id="hm-clear">🗑 그림 지우기</button>
      <button class="btn btn-small btn-gold-s" id="hm-save">💾 저장</button>
      <span class="muted small" id="hm-msg"></span>
    </div>` : ""}
    <div id="hmap" class="hmap"><div class="muted" style="padding:20px">지도 불러오는 중…</div></div>
    <div class="filters">
      <input id="hm-apt" placeholder="🏢 단지 이름으로 가까운 예정 역 찾기 (예: 관악성원)">
      <button class="btn btn-small" id="hm-find">찾기</button>
    </div>
    <div id="hm-near"></div>
    <p class="muted small">노선은 선, 개발 구역은 영역, 역은 점으로 그려요. 색은 단계 색이에요 (점선 = 착공 전). 그림을 누르면 그 호재 카드가 열려요.</p>`;
}

let HM = null; // 지도 상태
async function initHojaeMap(cards) {
  const el = $("hmap");
  if (!el) return;
  try { await loadKakao(); } catch (e) { el.innerHTML = `<div class="bad" style="padding:20px">${esc(e.message)}</div>`; return; }
  if (!$("hmap")) return;
  const K = window.kakao.maps;
  el.innerHTML = "";
  const map = new K.Map(el, { center: new K.LatLng(37.5665, 126.978), level: 8 });
  HM = { map, K, shapes: [], temp: [], tool: "", path: [], draft: null, cards };
  const bounds = new K.LatLngBounds();
  let any = false;
  const add = (o) => { HM.shapes.push(o); return o; };
  const drawCard = (c, editable) => {
    const g = editable && HM.draft ? HM.draft : geoOf(c);
    const color = hColor(c), dashed = levelOf(c) < 4 ? "shortdash" : "solid";
    (g.lines || []).forEach((line) => {
      const path = line.map(([a, b]) => new K.LatLng(a, b)); path.forEach((p) => bounds.extend(p)); any = any || path.length > 0;
      const pl = add(new K.Polyline({ map, path, strokeWeight: editable ? 7 : 5, strokeColor: color, strokeOpacity: 0.95, strokeStyle: dashed }));
      K.event.addListener(pl, "click", () => !HM.tool && openHojae(c));
    });
    (g.areas || []).forEach((area) => {
      const path = area.map(([a, b]) => new K.LatLng(a, b)); path.forEach((p) => bounds.extend(p)); any = any || path.length > 0;
      const pg = add(new K.Polygon({ map, path, strokeWeight: 2, strokeColor: color, strokeOpacity: 0.9, strokeStyle: dashed, fillColor: color, fillOpacity: 0.22 }));
      K.event.addListener(pg, "click", () => !HM.tool && openHojae(c));
    });
    (g.points || []).forEach((p) => {
      const pos = new K.LatLng(p.lat, p.lng); bounds.extend(pos); any = true;
      const div = document.createElement("div");
      div.className = "hpt"; div.style.setProperty("--hc", color);
      div.innerHTML = `<i></i><span>${esc(p.name || "")}</span>`;
      div.onclick = () => !HM.tool && openHojae(c);
      add(new K.CustomOverlay({ map, position: pos, content: div, yAnchor: 0.5, xAnchor: 0.1 }));
    });
  };
  const redraw = () => {
    HM.shapes.forEach((s) => s.setMap(null)); HM.shapes = [];
    cards.forEach((c) => drawCard(c, c.id === S.hv.drawId));
    if (S.hv.drawId && !cards.find((c) => c.id === S.hv.drawId)) {
      const dc = S.cards.get(S.hv.drawId); if (dc) drawCard(dc, true);
    }
  };
  HM.redraw = redraw;
  redraw();
  if (any) map.setBounds(bounds);
  else if (S.region) {
    new K.services.Geocoder().addressSearch(regionFull(S.region).replace(/^\S+ /, ""), (r, st) => {
      if (st === K.services.Status.OK && r[0]) map.setCenter(new K.LatLng(r[0].y, r[0].x));
    });
  }
  if (isOwner()) bindMapTools();
  K.event.addListener(map, "click", (e) => {
    if (!HM.tool || !HM.draft) return;
    const ll = e.latLng;
    if (HM.tool === "point") {
      const name = prompt("역(지점) 이름을 적어 주세요", "");
      if (name === null) return;
      HM.draft.points.push({ lat: ll.getLat(), lng: ll.getLng(), name: name.trim() });
      redraw(); return;
    }
    HM.path.push([ll.getLat(), ll.getLng()]);
    drawTemp();
  });
}
function drawTemp() {
  const { K, map } = HM;
  HM.temp.forEach((s) => s.setMap(null)); HM.temp = [];
  if (!HM.path.length) return;
  const path = HM.path.map(([a, b]) => new K.LatLng(a, b));
  HM.temp.push(new K.Polyline({ map, path, strokeWeight: 4, strokeColor: "#D9B56C", strokeOpacity: 1, strokeStyle: "solid" }));
  path.forEach((p) => HM.temp.push(new K.Circle({ map, center: p, radius: 25, strokeWeight: 1, strokeColor: "#D9B56C", fillColor: "#D9B56C", fillOpacity: 1 })));
}
function bindMapTools() {
  const msg = (t) => { const m = $("hm-msg"); if (m) m.textContent = t; };
  const startDraft = () => {
    const c = S.cards.get(S.hv.drawId);
    if (!c) { toast("먼저 그릴 호재를 골라 주세요", true); return false; }
    if (!HM.draft) { const g = geoOf(c); HM.draft = { lines: g.lines || [], areas: g.areas || [], points: g.points || [] }; }
    return true;
  };
  $("hm-card").onchange = (e) => { S.hv.drawId = e.target.value; HM.draft = null; HM.tool = ""; HM.path = []; drawTemp(); HM.redraw(); msg(""); };
  document.querySelectorAll("[data-tool]").forEach((b) => b.onclick = () => {
    if (!startDraft()) return;
    finishPath();
    HM.tool = b.dataset.tool;
    document.querySelectorAll("[data-tool]").forEach((x) => x.classList.toggle("on", x === b));
    msg(HM.tool === "point" ? "지도에서 역 자리를 누르세요" : "지도를 눌러 점을 찍고, 끝나면 ✓ 그리기 끝");
  });
  const finishPath = () => {
    if (!HM.draft || HM.path.length < 2) { HM.path = []; drawTemp(); return; }
    if (HM.tool === "line") HM.draft.lines.push(HM.path);
    if (HM.tool === "area" && HM.path.length >= 3) HM.draft.areas.push(HM.path);
    HM.path = []; drawTemp(); HM.redraw();
  };
  $("hm-done").onclick = () => { finishPath(); HM.tool = ""; document.querySelectorAll("[data-tool]").forEach((x) => x.classList.remove("on")); msg("💾 저장을 눌러야 저장돼요"); };
  $("hm-undo").onclick = () => {
    if (HM.path.length) { HM.path.pop(); drawTemp(); return; }
    if (!HM.draft) return;
    if (HM.tool === "point" && HM.draft.points.length) HM.draft.points.pop();
    else if (HM.tool === "area" && HM.draft.areas.length) HM.draft.areas.pop();
    else if (HM.draft.lines.length) HM.draft.lines.pop();
    else if (HM.draft.areas.length) HM.draft.areas.pop();
    else HM.draft.points.pop();
    HM.redraw();
  };
  $("hm-clear").onclick = () => {
    if (!startDraft() || !confirm("이 호재의 그림을 모두 지울까요? (💾 저장해야 반영돼요)")) return;
    HM.draft = { lines: [], areas: [], points: [] }; HM.path = []; drawTemp(); HM.redraw();
  };
  $("hm-save").onclick = async () => {
    if (!HM.draft) return toast("바뀐 그림이 없어요", true);
    finishPath();
    await updateCard(S.hv.drawId, { geo: JSON.stringify(HM.draft), updatedAt: Date.now() }, "지도 그림을 저장했어요");
    HM.draft = null; HM.tool = ""; msg("");
  };
}
function haversine(a, b, c, d) {
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function findNearStation() {
  const q = $("hm-apt").value.trim();
  if (!q || !HM) return;
  const { K, map } = HM;
  new K.services.Places().keywordSearch(q, (res, st) => {
    if (st !== K.services.Status.OK || !res.length) { $("hm-near").innerHTML = `<div class="muted">"${esc(q)}"을(를) 찾지 못했어요.</div>`; return; }
    const p = res.find((x) => /아파트/.test(x.category_name)) || res[0];
    const lat = +p.y, lng = +p.x, pos = new K.LatLng(lat, lng);
    if (HM.aptMarker) HM.aptMarker.setMap(null);
    HM.aptMarker = new K.CustomOverlay({ map, position: pos, content: `<div class="aptpin">🏢 ${esc(p.place_name)}</div>`, yAnchor: 1.2 });
    map.setCenter(pos);
    const list = [];
    liveCards().filter((c) => c.type === "hojae").forEach((c) => (geoOf(c).points || []).forEach((pt) => list.push({ c, pt, km: haversine(lat, lng, pt.lat, pt.lng) })));
    list.sort((a, b) => a.km - b.km);
    $("hm-near").innerHTML = list.length ? `<div class="panel"><b>🏢 ${esc(p.place_name)}</b> <span class="muted">${esc(p.road_address_name || p.address_name)}</span>
      <div class="list mt">${list.slice(0, 3).map(({ c, pt, km }) => `<div class="item" data-hid="${c.id}"><div class="ic"><span class="dot" style="background:${hColor(c)}"></span></div>
        <div class="main"><div class="ttl">${esc(pt.name || "(이름 없음)")} <span class="muted">· ${esc(c.title)} · ${esc(c.stage || "")}</span></div></div>
        <div class="side"><b>${km < 1 ? Math.round(km * 1000) + "m" : km.toFixed(1) + "km"}</b></div></div>`).join("")}</div>
      <p class="muted small">직선거리예요. 🗺 지도에 역(● 점)을 찍어 둔 호재만 계산돼요.</p></div>`
      : `<div class="muted">아직 지도에 역(● 점)을 찍은 호재가 없어요.</div>`;
    $("hm-near").querySelectorAll("[data-hid]").forEach((el) => el.onclick = () => openHojae(S.cards.get(el.dataset.hid)));
  });
}

function bindHojae() {
  const c = $("content");
  c.querySelectorAll("[data-hkind]").forEach((b) => b.onclick = () => { S.hv.kind = b.dataset.hkind; render(); });
  c.querySelectorAll("[data-hview]").forEach((b) => b.onclick = () => { S.hv.view = b.dataset.hview; render(); });
  const due = $("h-due"); if (due) due.onchange = () => { S.hv.due = due.checked; render(); };
  c.querySelectorAll(".hcard[data-hid], .tl-row[data-hid]").forEach((el) => el.onclick = () => openHojae(S.cards.get(el.dataset.hid)));
  if (isOwner()) {
    c.querySelectorAll(".hcard").forEach((el) => el.ondragstart = (e) => { e.dataTransfer.setData("text/plain", el.dataset.hid); el.classList.add("drag"); });
    c.querySelectorAll(".bcol").forEach((col) => {
      col.ondragover = (e) => { e.preventDefault(); col.classList.add("over"); };
      col.ondragleave = () => col.classList.remove("over");
      col.ondrop = async (e) => {
        e.preventDefault(); col.classList.remove("over");
        const card = S.cards.get(e.dataTransfer.getData("text/plain"));
        if (!card) return;
        let stage = col.dataset.drop;
        if (!S.hv.kind) {
          const st = stagesOf(card.kind).find((s) => s[1] === +col.dataset.lv);
          if (!st) return toast(`${HKINDS[card.kind]?.[1] || ""} 호재에는 "${LEVELS[+col.dataset.lv]}" 단계가 없어요`, true);
          stage = st[0];
        }
        if (stage === card.stage) return;
        await updateCard(card.id, { stage, stageLog: [...(card.stageLog || []), { stage, date: todayISO() }], updatedAt: Date.now() }, `"${card.title}" → ${stage}`);
      };
    });
  }
  if ($("hmap")) {
    initHojaeMap(hojaeCards());
    const f = $("hm-find"); if (f) f.onclick = findNearStation;
    const a = $("hm-apt"); if (a) a.onkeydown = (e) => { if (e.key === "Enter") findNearStation(); };
  }
}

// ── 호재 카드 열기 ──
function openHojae(card, preset = {}) {
  if (!card && !isOwner()) return;
  const c = card ? JSON.parse(JSON.stringify(card)) : {
    type: "hojae", title: "", kind: "traffic", regions: S.region ? [S.region] : [], stage: "", stageLog: [],
    planFirst: "", planNow: "", sources: [], impact: "중", priced: "none", nextCheck: "", apts: "", newsKw: "",
    body: "", star: false, private: false, free: [], ...preset
  };
  c.regions = c.regions || []; c.sources = c.sources || []; c.stageLog = c.stageLog || [];
  if (!c.stage) c.stage = stagesOf(c.kind)[0][0];
  const ro = !isOwner();
  const news = card && isOwner() ? newsOf(card.id).filter((n) => n.status !== "hidden").sort((a, b) => b.pub - a.pub) : [];
  const dis = ro ? "disabled" : "";
  openModal(`
    <div class="sheet-h">🚀 ${card ? (ro ? "호재" : "호재 고치기") : "새 호재"}<button class="x" data-close>✕</button></div>
    <div class="lbl">호재 이름</div><input id="h-title" class="inp" placeholder="예: 신안산선" value="${esc(c.title)}" ${dis}>
    <div class="lbl">종류</div>
    <div class="types" id="h-kinds">${Object.entries(HKINDS).map(([k, v]) => `<label class="pill ${c.kind === k ? "on" : ""}"><input type="radio" name="hkind" value="${k}" ${c.kind === k ? "checked" : ""} hidden ${dis}>${v[0]} ${v[1]}</label>`).join("")}</div>
    <div class="lbl">영향 지역</div>
    <div class="linkchips" id="h-regs"></div>
    ${ro ? "" : `<div class="row0"><select id="h-reg" class="inp"></select><button class="btn btn-small" id="h-reg-add">+ 추가</button></div>`}
    <div class="grid2">
      <div><div class="lbl">현재 단계</div><select id="h-stage" class="inp" ${dis}></select></div>
      <div><div class="lbl">이 단계가 된 날</div><input id="h-sdate" class="inp" type="date" value="${todayISO()}" ${dis}></div>
    </div>
    <div class="lbl">단계 기록</div><div id="h-log" class="hlog"></div>
    <div class="grid3">
      <div><div class="lbl">처음 예정 완료</div><input id="h-pf" class="inp" placeholder="예: 2024 또는 2024-06" value="${esc(c.planFirst)}" ${dis}></div>
      <div><div class="lbl">지금 예정 완료</div><input id="h-pn" class="inp" placeholder="예: 2027" value="${esc(c.planNow)}" ${dis}></div>
      <div><div class="lbl">다음 확인일</div><input id="h-next" class="inp" type="month" value="${esc(c.nextCheck)}" ${dis}></div>
    </div>
    <div class="grid2">
      <div><div class="lbl">영향도</div><div class="types" id="h-imp">${["상", "중", "하"].map((v) => `<label class="pill ${c.impact === v ? "on" : ""}"><input type="radio" name="himp" value="${v}" ${c.impact === v ? "checked" : ""} hidden ${dis}>${v}</label>`).join("")}</div></div>
      <div><div class="lbl">가격 선반영</div><div class="types" id="h-pri">${[["none", "○ 아직"], ["part", "◐ 일부"], ["full", "● 많이"]].map(([k, v]) => `<label class="pill ${c.priced === k ? "on" : ""}"><input type="radio" name="hpri" value="${k}" ${c.priced === k ? "checked" : ""} hidden ${dis}>${v}</label>`).join("")}</div></div>
    </div>
    <div class="lbl">출처</div><div id="h-srcs"></div>
    ${ro ? "" : `<button class="btn btn-small" id="h-src-add">+ 출처 추가</button>`}
    <div class="grid2 mt">
      <div><div class="lbl">영향 단지 <span class="muted">(쉼표로 구분)</span></div><input id="h-apts" class="inp" placeholder="예: 평촌더샵센트럴시티, 관악성원" value="${esc(c.apts)}" ${dis}></div>
      <div><div class="lbl">📰 뉴스 검색어 <span class="muted">(비우면 호재 이름)</span></div><input id="h-kw" class="inp" placeholder="예: 신안산선 개통, 신안산선 공사" value="${esc(c.newsKw)}" ${dis}></div>
    </div>
    ${(card ? c.apts : "") ? `<div class="linkchips">${c.apts.split(",").map((a) => a.trim()).filter(Boolean).map((a) => `<a class="chip" target="_blank" rel="noopener" href="https://fin.land.naver.com/search?q=${encodeURIComponent(a)}">🏢 ${esc(a)} ↗</a>`).join("")}</div>` : ""}
    <div class="lbl">메모</div><textarea id="h-body" class="inp" rows="3" ${dis}>${esc(c.body)}</textarea>
    ${news.length ? `<div class="lbl">📰 관련 기사 <span class="muted">${news.length}건</span></div><div class="list newslist">${news.map(newsItemHTML).join("")}</div>` : ""}
    ${ro ? "" : `<div class="row2"><label class="chk"><input type="checkbox" id="h-star" ${c.star ? "checked" : ""}> ⭐ 중요</label>
      <label class="chk"><input type="checkbox" id="h-private" ${c.private ? "checked" : ""}> 🔒 나만 보기</label></div>`}
    <div class="sheet-f">
      ${card && !ro ? `<button class="btn danger" id="h-del">🗑</button><button class="btn" id="h-map">🗺 지도에 그리기</button><button class="btn" id="h-bask">🧺 담기</button>` : ""}
      <span class="spacer"></span>
      <button class="btn" data-close>${ro ? "닫기" : "취소"}</button>
      ${ro ? "" : `<button class="btn btn-gold-s" id="h-save">저장</button>`}
    </div>`);
  const sheet = $("sheet");
  const kindNow = () => (sheet.querySelector("#h-kinds input:checked") || {}).value || c.kind;
  const fillStages = () => {
    const sel = $("h-stage"), st = stagesOf(kindNow());
    const cur = st.some((s) => s[0] === c.stage) ? c.stage : st[0][0];
    sel.innerHTML = st.map(([n, lv]) => `<option ${n === cur ? "selected" : ""}>${esc(n)}</option>`).join("");
  };
  fillStages();
  const pillGroup = (id) => sheet.querySelectorAll(`#${id} input`).forEach((inp) => inp.onchange = () => {
    sheet.querySelectorAll(`#${id} .pill`).forEach((p) => p.classList.toggle("on", p.querySelector("input").checked));
    if (id === "h-kinds") fillStages();
  });
  ["h-kinds", "h-imp", "h-pri"].forEach(pillGroup);
  const regs = c.regions;
  const drawRegs = () => {
    $("h-regs").innerHTML = regs.map((r, i) => `<span class="chip chip-r">📍 ${esc(regionLabel(r))}${ro ? "" : ` <button class="x tiny" data-rr="${i}">✕</button>`}</span>`).join("") || `<span class="muted small">지역을 추가해 주세요.</span>`;
    $("h-regs").querySelectorAll("[data-rr]").forEach((b) => b.onclick = () => { regs.splice(+b.dataset.rr, 1); drawRegs(); });
  };
  drawRegs();
  if (!ro) {
    buildRegionSelect($("h-reg"), "", true);
    $("h-reg").options[0].textContent = "지역 고르기";
    $("h-reg-add").onclick = () => { const v = $("h-reg").value; if (v && !regs.includes(v)) { regs.push(v); drawRegs(); } };
  }
  const log = c.stageLog;
  const drawLog = () => {
    $("h-log").innerHTML = log.length ? log.map((l, i) => `<div class="hl"><span class="muted">${esc(l.date || "")}</span> <b>${esc(l.stage)}</b>${ro ? "" : ` <button class="x tiny" data-dl="${i}">✕</button>`}</div>`).join(`<span class="arrow">→</span>`)
      : `<span class="muted small">저장하면 지금 단계가 첫 기록으로 남아요.</span>`;
    $("h-log").querySelectorAll("[data-dl]").forEach((b) => b.onclick = () => { log.splice(+b.dataset.dl, 1); drawLog(); });
  };
  drawLog();
  const srcs = c.sources;
  const syncSrc = () => sheet.querySelectorAll(".srow").forEach((el, i) => { srcs[i] = { title: el.querySelector(".s-t").value.trim(), url: el.querySelector(".s-u").value.trim() }; });
  const drawSrc = () => {
    $("h-srcs").innerHTML = ro
      ? (srcs.map((s) => `<div><a class="lnk" target="_blank" rel="noopener" href="${esc(s.url)}">🔗 ${esc(s.title || s.url)}</a></div>`).join("") || `<span class="muted small">없음</span>`)
      : srcs.map((s, i) => `<div class="srow"><input class="inp s-t" placeholder="제목 (예: 국토부 보도자료 2019.09)" value="${esc(s.title)}"><input class="inp s-u" placeholder="https://..." value="${esc(s.url)}">
          ${s.url ? `<a class="btn btn-small" target="_blank" rel="noopener" href="${esc(s.url)}">↗</a>` : ""}<button class="x" data-ds="${i}">✕</button></div>`).join("");
    $("h-srcs").querySelectorAll("[data-ds]").forEach((b) => b.onclick = () => { syncSrc(); srcs.splice(+b.dataset.ds, 1); drawSrc(); });
  };
  drawSrc();
  if (!ro) $("h-src-add").onclick = () => { syncSrc(); srcs.push({ title: "", url: "" }); drawSrc(); };
  bindNewsButtons(sheet, () => { closeModal(); openHojae(S.cards.get(card.id)); });
  if (ro) return;

  $("h-save").onclick = async () => {
    syncSrc();
    const title = $("h-title").value.trim();
    if (!title) { toast("호재 이름을 적어 주세요", true); return; }
    const kind = kindNow(), stage = $("h-stage").value;
    const stageLog = [...log];
    if (!card || stage !== card.stage || !stageLog.length) stageLog.push({ stage, date: $("h-sdate").value || todayISO() });
    const data = {
      type: "hojae", title, kind, stage, stageLog,
      regions: [...regs], region: regs[0] || "",
      locs: ["hojae", KIND_LOC[kind]].filter(Boolean),
      planFirst: $("h-pf").value.trim(), planNow: $("h-pn").value.trim(), nextCheck: $("h-next").value,
      impact: sheet.querySelector("#h-imp input:checked")?.value || "중",
      priced: sheet.querySelector("#h-pri input:checked")?.value || "none",
      sources: srcs.filter((s) => s.title || s.url),
      apts: $("h-apts").value.trim(), newsKw: $("h-kw").value.trim(), body: $("h-body").value.trim(),
      star: $("h-star").checked, private: $("h-private").checked, free: c.free || []
    };
    if (await saveCard(card && card.id, data)) { closeModal(); toast("저장했어요"); }
  };
  const del = $("h-del");
  if (del) del.onclick = async () => { await updateCard(card.id, { deleted: true, deletedAt: Date.now() }, "휴지통으로 옮겼어요 (30일 보관)"); closeModal(); };
  const hb = $("h-bask");
  if (hb) hb.onclick = () => { closeModal(); openBasket({ kind: "card", id: card.id, title: card.title }, defaultSec(card)); };
  const mp = $("h-map");
  if (mp) mp.onclick = () => { closeModal(); S.hv.view = "map"; S.hv.drawId = card.id; S.hv.kind = ""; if (location.hash !== "#/loc/hojae") location.hash = "#/loc/hojae"; else render(); };
  setTimeout(() => (card ? null : $("h-title").focus()), 50);
}

// ── 📰 뉴스 ──
function newsItemHTML(n) {
  const cards = (n.cards || []).map((id) => S.cards.get(id)).filter(Boolean);
  return `<div class="item news ${n.status}" data-nid="${n.id}">
    <div class="ic">${n.status === "new" ? "🆕" : n.status === "used" ? "🔗" : "📰"}</div>
    <div class="main">
      <a class="ttl lnk" target="_blank" rel="noopener" href="${esc(n.link)}" data-read="${n.id}">${esc(n.title)} ↗</a>
      <div class="meta muted small">${esc(n.source || "")} · ${new Date(n.pub).toLocaleDateString("ko-KR")} · 검색어 "${esc(n.kw || "")}"
        ${cards.map((c) => `<span class="chip">🚀 ${esc(c.title)}</span>`).join("")}</div>
    </div>
    <div class="side col">
      ${n.status === "used" ? `<span class="ok small">출처로 씀</span>` : `<button class="btn btn-small" data-use="${n.id}">출처로 추가</button>`}
      ${n.status !== "used" ? `<button class="btn btn-small" data-hide="${n.id}">관련 없음</button>` : ""}
    </div></div>`;
}
function bindNewsButtons(root, after) {
  root.querySelectorAll("[data-read]").forEach((a) => a.addEventListener("click", () => {
    const n = S.news.get(a.dataset.read);
    if (n && n.status === "new") F.updateDoc(F.doc(db, "imbo_news", n.id), { status: "read" });
  }));
  root.querySelectorAll("[data-hide]").forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    await F.updateDoc(F.doc(db, "imbo_news", b.dataset.hide), { status: "hidden" });
    toast("숨겼어요"); after && after();
  });
  root.querySelectorAll("[data-use]").forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    const n = S.news.get(b.dataset.use);
    let targets = (n.cards || []).map((id) => S.cards.get(id)).filter(Boolean);
    if (!targets.length) {
      const hs = liveCards().filter((c) => c.type === "hojae");
      if (!hs.length) return toast("먼저 호재 카드를 만들어 주세요", true);
      const pick = prompt("어느 호재의 출처로 넣을까요? 번호를 적어 주세요.\n" + hs.map((c, i) => `${i + 1}. ${c.title}`).join("\n"), "1");
      const t = hs[(+pick || 0) - 1];
      if (!t) return;
      targets = [t];
    }
    const label = `${n.source || ""} ${new Date(n.pub).toLocaleDateString("ko-KR")} — ${n.title}`.trim();
    for (const t of targets) {
      const srcs = [...(t.sources || [])];
      if (!srcs.some((s) => s.url === n.link)) srcs.push({ title: label, url: n.link });
      await F.updateDoc(F.doc(db, "imbo_cards", t.id), { sources: srcs, updatedAt: Date.now() });
    }
    await F.updateDoc(F.doc(db, "imbo_news", n.id), { status: "used" });
    toast(`출처로 추가했어요 (${targets.map((t) => t.title).join(", ")})`); after && after();
  });
}
function viewNews() {
  const f = S.nf || "new";
  const all = [...S.news.values()].sort((a, b) => b.pub - a.pub);
  const list = all.filter((n) => f === "all" ? n.status !== "hidden" : f === "used" ? n.status === "used" : n.status === "new");
  const st = S.newsStatus;
  return `<div class="head"><h2>📰 호재 뉴스</h2><a class="btn btn-small" href="#/loc/hojae">← 호재</a></div>
    <div class="note">${st && st.lastRun ? `마지막 자동 수집 (${st.via === "naver" ? "네이버" : "구글 뉴스"}): ${new Date(st.lastRun).toLocaleString("ko-KR")} · 검색어 ${st.kwCount}개 · 새 기사 ${st.added}건${st.error ? ` · ⚠ ${esc(st.error)}` : ""}` : "아직 자동 수집 기록이 없어요. GitHub → Actions → 호재 뉴스 자동 수집 → Run workflow 로 한 번 실행해 보세요."}
      <br>매일 새벽 5시 30분에 호재 이름(또는 뉴스 검색어)과 설정의 추가 키워드로 찾아요. 제목·링크·날짜·언론사만 저장해요.</div>
    <div class="pills">${[["new", `🆕 새 기사 ${all.filter((n) => n.status === "new").length}`], ["all", "전체"], ["used", "🔗 출처로 쓴 기사"]].map(([k, n]) => `<button class="pill ${f === k ? "on" : ""}" data-nf="${k}">${n}</button>`).join("")}
      ${f === "new" && list.length ? `<button class="btn btn-small" id="news-allread">모두 읽음</button>` : ""}</div>
    ${list.length ? `<div class="list newslist">${list.map(newsItemHTML).join("")}</div>` : `<div class="empty">기사가 없어요.</div>`}`;
}
function bindNews() {
  const c = $("content");
  c.querySelectorAll("[data-nf]").forEach((b) => b.onclick = () => { S.nf = b.dataset.nf; render(); });
  if (c.querySelector(".newslist")) bindNewsButtons(c);
  const ar = $("news-allread");
  if (ar) ar.onclick = async () => {
    const ids = [...S.news.values()].filter((n) => n.status === "new").map((n) => n.id);
    for (let i = 0; i < ids.length; i += 400) {
      const b = F.writeBatch(db); ids.slice(i, i + 400).forEach((id) => b.update(F.doc(db, "imbo_news", id), { status: "read" })); await b.commit();
    }
    toast("모두 읽음으로 바꿨어요");
  };
}

// ───────── 5단계: 입지 탭 자동 자료 ─────────
const ATLAS = "../apt-dashboard-pro/data/";
const GANGNAM = { lat: 37.497942, lng: 127.027621 };
const EXT = {
  pop: "data/population.json", hosp: "data/hospitals.json", dstat: "data/data_status.json",
  apop: ATLAS + "population.json", school: ATLAS + "mid_school.json", supply: ATLAS + "supply.json"
};
S.ext = {}; S.extLoading = new Set();
S.popMode = "pop"; S.supRent = false; S.envOn = { mart: true, hosp: true, sb: true }; S.envBrands = null;
S.tr = null; S.sc = null; S.env = null; S.emView = null;
function ext(name) {
  if (name in S.ext) return S.ext[name];
  if (!S.extLoading.has(name)) {
    S.extLoading.add(name);
    fetch(EXT[name] + "?t=" + Math.floor(Date.now() / 3600000), { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { S.ext[name] = d; S.extLoading.delete(name); render(); });
  }
  return undefined;
}
const regParts = (code) => { const r = REGIONS.find((x) => x[0] === code); return r ? { sido: r[1], sidoS: SIDO_SHORT[r[1]] || r[1], sgg: r[2] } : null; };
const man = (n) => (n >= 10000 ? (Math.round(n / 1000) / 10).toLocaleString() + "만" : Math.round(n).toLocaleString());
const pct = (a, b) => (a ? ((b - a) / a) * 100 : 0);
const sgnPct = (p) => `${p > 0 ? "+" : ""}${p.toFixed(1)}%`;
const kmTxt = (km) => (km < 1 ? Math.round(km * 1000) + "m" : km.toFixed(1) + "km");
const needRegion = (what) => `<div class="empty small-empty">위쪽에서 <b>지역</b>을 고르면 ${what}이(가) 나와요.</div>`;

// 세로 막대 그래프 (SVG)
function barChart(labels, values, o = {}) {
  const W = 680, H = 230, L = 46, R = 10, T = 22, Bt = 26;
  const n = values.length;
  if (!n) return "";
  const max = Math.max(...values, o.ref || 0), min = Math.min(...values);
  let y0 = 0;
  if (o.zoom && min > 0) {
    const span = max - min || max * 0.1;
    y0 = Math.max(0, min - span * 1.2);
    const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1, y0))));
    y0 = Math.floor(y0 / mag) * mag;
  }
  const y = (v) => T + (H - T - Bt) * (1 - (v - y0) / ((max - y0) * 1.08 || 1));
  const bw = Math.min(46, ((W - L - R) / n) * 0.62);
  const x = (i) => L + ((W - L - R) / n) * (i + 0.5);
  const bars = values.map((v, i) => `
    <rect x="${x(i) - bw / 2}" y="${y(v)}" width="${bw}" height="${Math.max(0, H - Bt - y(v))}" rx="3" fill="${(o.colors && o.colors[i]) || o.color || "#D9B56C"}" opacity="${o.dim && o.dim[i] ? 0.45 : 1}"><title>${esc(labels[i])}: ${v.toLocaleString()}</title></rect>
    <text x="${x(i)}" y="${y(v) - 5}" text-anchor="middle" class="bv">${o.fmt ? o.fmt(v) : man(v)}</text>
    <text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="bl">${esc(labels[i])}</text>`).join("");
  const ref = o.ref ? `<line x1="${L}" x2="${W - R}" y1="${y(o.ref)}" y2="${y(o.ref)}" stroke="#E5484D" stroke-dasharray="5 4" stroke-width="1.5"/><text x="${W - R}" y="${y(o.ref) - 4}" text-anchor="end" class="bref">${esc(o.refLabel || "")}</text>` : "";
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img"><line x1="${L}" x2="${W - R}" y1="${H - Bt}" y2="${H - Bt}" stroke="#2c4a41"/>
    <text x="${L - 6}" y="${H - Bt}" text-anchor="end" class="bl">${y0 ? man(y0) : "0"}</text>${bars}${ref}</svg>
    ${y0 ? `<div class="muted small">세로축은 ${man(y0)}부터 시작해요 (변화가 잘 보이게)</div>` : ""}`;
}
// 가로 막대 (동별)
function hbarChart(rows) {
  const max = Math.max(...rows.map((r) => r[1]), 1);
  return `<div class="hbars">${rows.map(([n, v, sub]) => `<div class="hb"><span class="hbn">${esc(n)}</span>
    <span class="hbt"><i style="width:${(v / max) * 100}%"></i></span><span class="hbv">${man(v)}${sub ? `<span class="muted"> · ${esc(sub)}</span>` : ""}</span></div>`).join("")}</div>`;
}

function autoHTML(k) {
  try {
    if (k === "pop") return popAuto();
    if (k === "env") return envAuto();
    if (k === "traffic") return trafficAuto();
    if (k === "school") return schoolAuto();
    if (k === "supply") return supplyAuto();
    if (k === "job") return `<div class="note">🏢 직장 자료는 <b>📤 엑셀 올리기</b>로 사업체 통계 등을 올려 쓰세요. 지역을 고르면 그 지역 줄만 볼 수 있어요.</div>`;
  } catch (e) { console.warn(e); return `<div class="note bad">자동 자료를 그리는 중 문제가 생겼어요: ${esc(e.message)}</div>`; }
  return "";
}

// ── 👥 인구 ──
function popAuto() {
  if (!S.region) return needRegion("인구 그래프");
  const own = ext("pop"), atlas = ext("apop");
  if (own === undefined || atlas === undefined) return `<div class="muted">인구 자료 불러오는 중…</div>`;
  const label = regionLabel(S.region);
  const e = own && own.byCode && own.byCode[S.region];
  const series = e ? Object.entries(e.s || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1)) : [];
  const modes = [["pop", "① 연도별 인구"], ["hh", "③ 세대수"], ["dong", "② 동별 인구"], ["age", "④ 연령대"]];
  const tabs = `<div class="pills">${modes.map(([m, n]) => `<button class="pill ${S.popMode === m ? "on" : ""}" data-popm="${m}">${n}</button>`).join("")}<span class="spacer"></span><button class="btn btn-small" data-basket="pop">🧺 담기</button></div>`;
  if (series.length < 2) {
    const a = atlas && atlas.byCode && atlas.byCode[S.region];
    return `<div class="panel">${tabs}
      ${a ? `<div class="tiles"><div class="tile"><b>${man(a.pop)}</b><span>인구 (${esc(atlas.ym.slice(0, 4))}.${esc(atlas.ym.slice(4))})</span></div><div class="tile"><b>${man(a.hh)}</b><span>세대수</span></div></div>` : ""}
      <div class="note">📥 연도별·동별 그래프는 <b>입지 자료 자동 수집</b>(GitHub Actions)이 돌고 나면 나와요. 처음엔 받을 게 많아 2~3번에 나눠 받아요.</div></div>`;
  }
  const yl = (ym) => (ym.slice(4) === "12" ? ym.slice(0, 4) : `${ym.slice(2, 4)}.${ym.slice(4)}`);
  const first = series[0], last = series[series.length - 1];
  const pP = pct(first[1][0], last[1][0]), pH = pct(first[1][1], last[1][1]);
  const yrs = Math.round((+last[0].slice(0, 4) + (+last[0].slice(4) / 12)) - (+first[0].slice(0, 4) + 1));
  const summary = `${label} 인구 ${man(last[1][0])}명, ${yrs}년간 ${sgnPct(pP)} · 세대수 ${man(last[1][1])} (${sgnPct(pH)})`;
  S.popSummary = { region: S.region, text: summary, ym: last[0], src: own.source };
  const useHH = S.popMode === "hh";
  S.popSnap = { title: `인구 — ${label}${useHH ? " 세대수" : ""}`, text: summary, src: `${own.source} (${last[0].slice(0, 4)}.${last[0].slice(4)} 기준)`,
    chart: { name: useHH ? "세대수" : "인구", labels: series.map((x) => yl(x[0])), values: series.map((x) => x[1][useHH ? 1 : 0]) } };
  let chart;
  if (S.popMode === "hh") chart = barChart(series.map((s) => yl(s[0])), series.map((s) => s[1][1]), { zoom: true, color: "#7FB3E0" });
  else if (S.popMode === "dong") {
    const d = (e.dong || []).slice(0, 40);
    chart = d.length ? `<div class="muted small">${esc(e.dongYm.slice(0, 4))}.${esc(e.dongYm.slice(4))} 기준 · 법정동별 · 인구 많은 순</div>${hbarChart(d.map(([n, p, h]) => [n, p, `${man(h)}세대`]))}`
      : `<div class="empty small-empty">동별 자료가 아직 없어요. 다음 자동 수집 때 받아요.</div>`;
  } else if (S.popMode === "age") chart = `<div class="empty small-empty">연령대별 인구는 별도 API(행정안전부 연령별 인구현황) 신청이 필요해서 다음에 추가할게요.</div>`;
  else chart = barChart(series.map((s) => yl(s[0])), series.map((s) => s[1][0]), { zoom: true });
  return `<div class="panel">${tabs}${chart}
    <div class="sumline">💬 ${esc(summary)}</div>
    <div class="muted small">자료: ${esc(own.source)} (${esc(last[0].slice(0, 4))}.${esc(last[0].slice(4))} 기준, 매년 12월 값)</div></div>`;
}

// ── 🏫 학군 ──
function schoolAuto() {
  if (!S.region) return needRegion("중학교 학업성취도");
  const d = ext("school");
  if (d === undefined) return `<div class="muted">학군 자료 불러오는 중…</div>`;
  if (!d) return `<div class="note">단지 아틀라스의 학군 자료를 불러오지 못했어요.</div>`;
  const rp = regParts(S.region);
  const rows = d.s.filter((r) => r[0] === rp.sidoS && r[1] === rp.sgg).sort((a, b) => b[3] - a[3]);
  const sc = S.sc && S.sc.region === S.region ? S.sc : null;
  S.schoolSnap = rows.length ? { title: `학군 — ${regionLabel(S.region)} 중학교 (학업성취도 순)`, headers: ["학교", "학업성취도", "특목고 진학률"],
    rows: [...(sc && sc.near ? sc.near.filter((n) => n.row).map((n) => [`★ ${n.name} (${sc.apt.name} ${kmTxt(n.km)})`, n.row[3] + "%", n.row[4] + "%"]) : []), ...rows.slice(0, 10).map((r) => [r[2], r[3] + "%", r[4] + "%"])],
    src: "아실(2016), 정리: 바람숲" } : null;
  return `<div class="panel"><div class="filters"><h3 class="nomb">🏫 ${esc(regionLabel(S.region))} 중학교 <span class="muted">${rows.length}곳 · 학업성취도 높은 순</span></h3><span class="spacer"></span>${rows.length && isOwner() ? `<button class="btn btn-small" data-basket="school">🧺 담기</button>` : ""}</div>
    <div class="filters"><input id="sc-apt" placeholder="🏢 단지 이름 → 가장 가까운 중학교 찾기" value="${esc(sc ? sc.q : "")}"><button class="btn btn-small" id="sc-find">찾기</button></div>
    <div id="sc-out">${sc ? scOutHTML(sc, d) : ""}</div>
    ${rows.length ? `<div class="tablewrap"><table class="qt"><thead><tr><th>학교</th><th>학업성취도</th><th>특목고 진학률</th><th>응시자수</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td class="c-title">${esc(r[2])}</td><td>${r[3]}%</td><td>${r[4]}%</td><td class="muted">${r[5]}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="muted">이 지역 중학교 자료가 없어요.</div>`}
    <div class="muted small">${esc(d.note)}. 2016년 이후 생긴 학교는 자료가 없어요.</div></div>`;
}
function scOutHTML(sc, d) {
  if (sc.msg) return `<div class="muted">${esc(sc.msg)}</div>`;
  return `<div class="panel inner"><b>🏢 ${esc(sc.apt.name)}</b> <span class="muted">${esc(sc.apt.addr)}</span>
    <div class="list mt">${sc.near.map((n) => `<div class="item"><div class="ic">🏫</div><div class="main"><div class="ttl">${esc(n.name)} ${n.row ? `<span class="muted">(${n.row[3]}%, ${n.row[4]}%)</span>` : `<span class="muted">(자료없음)</span>`}</div></div><div class="side"><b>${kmTxt(n.km)}</b></div></div>`).join("") || `<div class="muted">3km 안에 중학교가 없어요.</div>`}</div>
    <div class="muted small">표기: 학교(학업성취도, 특목고 진학률) · 직선거리</div></div>`;
}

// ── 🏗 공급 ──
function supplyAuto() {
  if (!S.region) return needRegion("공급 물량");
  const d = ext("supply"), own = ext("pop"), atlas = ext("apop");
  if (d === undefined || own === undefined || atlas === undefined) return `<div class="muted">공급 자료 불러오는 중… (조금 커서 몇 초 걸려요)</div>`;
  if (!d) return `<div class="note">단지 아틀라스의 공급 자료를 불러오지 못했어요.</div>`;
  const isRent = (i) => /임대|행복주택/.test(i.nm);
  const items = d.items.filter((i) => i.c === S.region && (S.supRent || !isRent(i)));
  const Y = new Date().getFullYear(), ys = Array.from({ length: 7 }, (_, i) => Y - 3 + i);
  const sums = ys.map((y) => items.filter((i) => Math.floor(i.mv / 100) === y).reduce((a, i) => a + (i.hh || 0), 0));
  const popV = (own && own.byCode && own.byCode[S.region] && Object.values(own.byCode[S.region].s || {}).slice(-1)[0]?.[0]) || (atlas && atlas.byCode && atlas.byCode[S.region] && atlas.byCode[S.region].pop) || 0;
  const need = popV ? Math.round(popV * 0.005) : 0;
  const ymNow = Y * 100 + new Date().getMonth() + 1;
  const up = items.filter((i) => i.mv >= ymNow).sort((a, b) => a.mv - b.mv);
  S.supSnap = null;
  S.supSummary = { region: S.region, text: `${regionLabel(S.region)} 입주 물량 ${ys.map((y, i) => `${y} ${sums[i].toLocaleString()}`).join(" · ")}세대${need ? ` (적정 수요 약 ${need.toLocaleString()}세대/년)` : ""}` };
  S.supSnap = { title: `공급 — ${regionLabel(S.region)} 입주 물량`, text: S.supSummary.text, src: `청약홈 분양 정보 (단지 아틀라스, ${d.asOf})`,
    chart: { name: "입주 세대수", labels: ys.map(String), values: sums, ref: need } };
  return `<div class="panel"><div class="filters"><h3 class="nomb">🏗 ${esc(regionLabel(S.region))} 연도별 입주 물량</h3><span class="spacer"></span>
      <label class="chk small"><input type="checkbox" id="sup-rent" ${S.supRent ? "checked" : ""}> 임대 포함</label><button class="btn btn-small" data-basket="supply">🧺 담기</button></div>
    ${barChart(ys.map(String), sums, { fmt: (v) => v.toLocaleString(), ref: need, refLabel: need ? `적정 수요 ${need.toLocaleString()} (인구×0.5%)` : "", colors: ys.map((y) => (y < Y ? "#5f7f74" : y === Y ? "#D9B56C" : "#F0A04B")) })}
    <div class="sumline">💬 ${esc(S.supSummary.text)}</div>
    <h3 class="h">앞으로 입주 <span class="muted">${up.length}곳</span></h3>
    ${up.length ? `<div class="tablewrap"><table class="qt"><thead><tr><th>단지</th><th>입주</th><th>세대수</th><th>주소</th></tr></thead><tbody>
      ${up.slice(0, 40).map((i) => `<tr><td class="c-title">${i.url ? `<a class="lnk" target="_blank" rel="noopener" href="${esc(i.url)}">${esc(i.nm)} ↗</a>` : esc(i.nm)}</td><td>${String(i.mv).slice(0, 4)}.${String(i.mv).slice(4)}</td><td>${(i.hh || 0).toLocaleString()}</td><td class="muted">${esc(i.ad || "")}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="muted">예정된 입주가 없어요.</div>`}
    <div class="muted small">자료: 청약홈 분양 정보 (단지 아틀라스 자동 수집, ${esc(d.asOf)}) · 분양 공고가 난 단지만 들어 있어요.</div></div>`;
}

// ── 🚇 교통 ──
function trafficAuto() {
  const t = S.tr;
  return `<div class="panel"><h3>🚇 단지 → 강남역</h3>
    <div class="filters"><input id="tr-apt" placeholder="🏢 단지 이름 (예: 관악성원)" value="${esc(t ? t.q : "")}"><button class="btn btn-small" id="tr-find">찾기</button></div>
    <div id="tr-out">${t ? trOutHTML(t) : ""}</div>
    <div class="muted small">서울·경기·인천 단지는 대중교통 시간을 자동 계산해요 (카카오 무료 한도 하루 900건, 단지 아틀라스와 합산). 결과는 저장하지 않아요.</div></div>`;
}
function trOutHTML(t) {
  if (t.msg && !t.apt) return `<div class="muted">${esc(t.msg)}</div>`;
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
      ${t.res ? `<button class="btn btn-small" data-basket="traffic">🧺 담기</button>` : ""}</div>
    ${res}${!ok ? `<div class="muted small">서울·경기·인천 밖 단지는 길찾기로 확인해 주세요.</div>` : ""}</div>`;
}
async function kakaoUsageReserve() {
  const ref = F.doc(db, "users", S.user.uid, "autosync", "kakaoUsage");
  const day = B.todayKST();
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
  t.busy = true; t.msg = ""; render();
  try {
    const rs = await kakaoUsageReserve().catch(() => ({ ok: true }));
    if (!rs.ok) { t.msg = "오늘 카카오 호출 한도(900건)에 도달했어요. 내일 다시 해 주세요."; return; }
    const r = await fetch(`https://kakao-route.lds1414.workers.dev/route?start_x=${t.apt.lng}&start_y=${t.apt.lat}&end_x=${GANGNAM.lng}&end_y=${GANGNAM.lat}`);
    const j = await r.json().catch(() => null);
    if (r.status === 403) t.msg = "이 주소에서는 계산할 수 없어요 (중계 서버 허용 주소 확인 필요).";
    else if (r.status !== 200 || !j) t.msg = `계산하지 못했어요 (응답 ${r.status}).`;
    else { t.res = parseRoute(j); if (!t.res) t.msg = "대중교통 경로를 찾지 못했어요."; }
  } catch (e) { t.msg = "중계 서버에 연결하지 못했어요."; }
  finally { t.busy = false; render(); }
}
// 카카오 장소 검색으로 단지 찾기
async function findApt(q) {
  await loadKakao();
  const K = window.kakao.maps;
  return new Promise((ok) => new K.services.Places().keywordSearch(q, (res, st) => {
    if (st !== K.services.Status.OK || !res.length) return ok(null);
    const p = res.find((x) => /아파트/.test(x.category_name)) || res[0];
    ok({ name: p.place_name, addr: p.road_address_name || p.address_name, lat: +p.y, lng: +p.x });
  }));
}

// ── 🌳 환경 ──
const BRANDS = ["이마트", "홈플러스", "롯데마트", "코스트코", "트레이더스", "하나로마트"];
function envAuto() {
  if (!S.envBrands) S.envBrands = Object.fromEntries(BRANDS.map((b) => [b, true]));
  const on = S.envOn;
  const ev = S.env;
  return `<div class="panel"><div class="filters">
      <label class="chk"><input type="checkbox" data-envon="mart" ${on.mart ? "checked" : ""}> 🛒 대형마트</label>
      <details class="brands"><summary>브랜드 ▾</summary>${BRANDS.map((b) => `<label class="chk small"><input type="checkbox" data-brand="${b}" ${S.envBrands[b] ? "checked" : ""}> ${b}</label>`).join("")}</details>
      <label class="chk"><input type="checkbox" data-envon="hosp" ${on.hosp ? "checked" : ""}> 🏥 종합병원</label>
      <label class="chk"><input type="checkbox" data-envon="sb" ${on.sb ? "checked" : ""}> ☕ 스타벅스</label>
      <span class="muted small" id="env-msg"></span></div>
    <div id="emap" class="hmap"><div class="muted" style="padding:20px">지도 불러오는 중…</div></div>
    <div class="filters"><input id="env-apt" placeholder="🏢 단지 이름 → 주변 개수·거리" value="${esc(ev ? ev.q : "")}">
      <select id="env-r">${[500, 1000, 2000].map((r) => `<option value="${r}" ${(ev ? ev.r : 1000) === r ? "selected" : ""}>반경 ${r >= 1000 ? r / 1000 + "km" : r + "m"}</option>`).join("")}</select>
      <button class="btn btn-small" id="env-find">찾기</button></div>
    <div id="env-out">${ev && ev.out ? ev.out : ""}</div>
    <div class="muted small">🏥 상급종합(빨강)·종합병원(주황)은 건강보험심사평가원 자료${S.ext.hosp ? "" : " (자료 수집 전이라 지금은 카카오 검색으로 대신)"} · 🛒☕는 카카오 장소 검색. 지도를 확대하면(동 단위) 보여요. 아이콘을 누르면 이름이 보여요.</div></div>`;
}
const isBrandMart = (name) => BRANDS.some((b) => S.envBrands[b] && name.includes(b)) && !/이마트24|에브리데이|익스프레스|노브랜드/.test(name);
function kSearch(kind, opt) {
  const K = window.kakao.maps, ps = new K.services.Places();
  return new Promise((ok) => {
    const all = [];
    const cb = (res, st, pg) => {
      if (st === K.services.Status.OK) all.push(...res);
      if (st === K.services.Status.OK && pg && pg.hasNextPage && pg.current < 3) pg.nextPage(); else ok(all);
    };
    if (kind === "mart") ps.categorySearch("MT1", cb, opt);
    else if (kind === "hosp") ps.categorySearch("HP8", cb, opt);
    else ps.keywordSearch("스타벅스", cb, opt);
  });
}
const pickKind = (kind, list) => kind === "mart" ? list.filter((p) => isBrandMart(p.place_name))
  : kind === "sb" ? list.filter((p) => p.place_name.startsWith("스타벅스"))
  : list.filter((p) => /종합병원|대학병원/.test(p.category_name)).map((p) => ({ ...p, hk: /대학병원/.test(p.category_name) ? "상급" : "종합" }));
async function initEnvMap() {
  const el = $("emap"); if (!el) return;
  try { await loadKakao(); } catch (e) { el.innerHTML = `<div class="bad" style="padding:20px">${esc(e.message)}</div>`; return; }
  if (!$("emap")) return;
  const K = window.kakao.maps;
  el.innerHTML = "";
  const v = S.emView;
  const map = new K.Map(el, { center: v ? new K.LatLng(v.lat, v.lng) : new K.LatLng(37.3943, 126.9568), level: v ? v.level : 5 });
  const EM = { map, K, ovs: [], tiles: new Map() };
  if (!v && S.region) new K.services.Geocoder().addressSearch(regionFull(S.region).replace(/^\S+ /, ""), (r, st) => { if (st === K.services.Status.OK && r[0]) map.setCenter(new K.LatLng(r[0].y, r[0].x)); });
  if (S.env && S.env.apt) {
    const a = S.env.apt, pos = new K.LatLng(a.lat, a.lng);
    new K.CustomOverlay({ map, position: pos, content: `<div class="aptpin">🏢 ${esc(a.name)}</div>`, yAnchor: 1.4 });
    new K.Circle({ map, center: pos, radius: S.env.r, strokeWeight: 1.5, strokeColor: "#D9B56C", strokeOpacity: .9, fillColor: "#D9B56C", fillOpacity: .07 });
    if (!v) map.setCenter(pos);
  }
  const icon = { mart: "🛒", hosp: "🏥", sb: "☕" };
  const addPin = (kind, name, lat, lng, sub) => {
    const d = document.createElement("div");
    d.className = `epin ${kind}${sub === "상급" ? " top" : ""}`;
    d.innerHTML = `<b>${icon[kind]}</b><span>${esc(name)}${sub ? ` <i>${esc(sub)}</i>` : ""}</span>`;
    d.onclick = (e) => { e.stopPropagation(); d.classList.toggle("open"); };
    EM.ovs.push(new K.CustomOverlay({ map, position: new K.LatLng(lat, lng), content: d, yAnchor: 0.5, zIndex: kind === "hosp" ? 3 : 2 }));
  };
  const seen = new Set();
  const draw = async () => {
    const lv = map.getLevel(), b = map.getBounds();
    S.emView = { lat: map.getCenter().getLat(), lng: map.getCenter().getLng(), level: lv };
    const msg = $("env-msg");
    // 종합병원: 자료 파일이 있으면 그걸로 (넓게 봐도 표시)
    const hosp = S.ext.hosp;
    if (S.envOn.hosp && hosp && hosp.items) {
      hosp.items.forEach(([n, k, la, ln]) => {
        const key = `h|${n}`; if (seen.has(key)) return;
        if (b.contain(new K.LatLng(la, ln))) { seen.add(key); addPin("hosp", n, la, ln, k); }
      });
    }
    if (lv > 6) { if (msg) msg.textContent = "🔎 더 확대하면 대형마트·스타벅스가 보여요"; return; }
    if (msg) msg.textContent = "";
    const sw = b.getSouthWest(), ne = b.getNorthEast(), T = 0.02;
    for (let la = Math.floor(sw.getLat() / T) * T; la < ne.getLat(); la += T) {
      for (let ln = Math.floor(sw.getLng() / T) * T; ln < ne.getLng(); ln += T) {
        const tk = `${la.toFixed(2)},${ln.toFixed(2)}`;
        if (EM.tiles.has(tk)) continue;
        EM.tiles.set(tk, true);
        const tb = new K.LatLngBounds(new K.LatLng(la, ln), new K.LatLng(la + T, ln + T));
        for (const kind of ["mart", "sb", ...(hosp && hosp.items ? [] : ["hosp"])]) {
          if (!S.envOn[kind]) continue;
          const res = pickKind(kind, await kSearch(kind, { bounds: tb }));
          res.forEach((p) => { const key = `${kind}|${p.id}`; if (seen.has(key)) return; seen.add(key); addPin(kind, p.place_name, +p.y, +p.x, p.hk); });
        }
      }
    }
  };
  K.event.addListener(map, "idle", draw);
  draw();
}
async function envFind() {
  const q = $("env-apt").value.trim(); if (!q) return;
  const r = +$("env-r").value;
  S.env = { q, r, out: `<div class="muted">찾는 중…</div>` }; render();
  const a = await findApt(q).catch(() => null);
  if (!a) { S.env.out = `<div class="muted">"${esc(q)}"을(를) 찾지 못했어요.</div>`; render(); return; }
  const K = window.kakao.maps;
  const loc = { location: new K.LatLng(a.lat, a.lng), radius: Math.max(5000, r), sort: K.services.SortBy.DISTANCE };
  const rows = [];
  for (const kind of ["mart", "hosp", "sb"]) {
    let list;
    if (kind === "hosp" && S.ext.hosp && S.ext.hosp.items) {
      list = S.ext.hosp.items.map(([n, k, la, ln]) => ({ place_name: n, hk: k, distance: haversine(a.lat, a.lng, la, ln) * 1000 })).sort((x, y) => x.distance - y.distance);
    } else list = pickKind(kind, await kSearch(kind, loc)).map((p) => ({ ...p, distance: +p.distance }));
    const inR = list.filter((p) => p.distance <= r);
    rows.push({ kind, n: inR.length, more: kind !== "hosp" && list.length >= 15 && inR.length === list.length, near: list[0] });
  }
  const label = { mart: "🛒 대형마트", hosp: "🏥 종합병원", sb: "☕ 스타벅스" };
  const rl = r >= 1000 ? r / 1000 + "km" : r + "m";
  const text = rows.map((x) => `${label[x.kind].slice(2)} ${x.n}${x.more ? "+" : ""}곳${x.near ? ` (가장 가까운 곳 ${kmTxt(x.near.distance / 1000)})` : ""}`).join(" · ");
  S.envSummary = { apt: a.name, text: `${a.name} 반경 ${rl}: ${text}` };
  S.env = { q, r, apt: a, out: `<div class="panel inner"><b>🏢 ${esc(a.name)}</b> <span class="muted">${esc(a.addr)} · 반경 ${rl}</span>
    <div class="list mt">${rows.map((x) => `<div class="item"><div class="ic">${label[x.kind].slice(0, 2)}</div><div class="main"><div class="ttl">${label[x.kind].slice(2)} <b>${x.n}${x.more ? "+" : ""}곳</b></div>
      ${x.near ? `<div class="sn">가장 가까운 곳: ${esc(x.near.place_name)}${x.near.hk ? ` (${esc(x.near.hk)})` : ""}</div>` : `<div class="sn">5km 안에 없음</div>`}</div>
      <div class="side">${x.near ? `<b>${kmTxt(x.near.distance / 1000)}</b>` : ""}</div></div>`).join("")}</div>
    <div class="row"><button class="btn btn-small" data-basket="env">🧺 담기</button></div></div>` };
  S.emView = null; render();
}

function bindAuto() {
  const c = $("content");
  c.querySelectorAll("[data-popm]").forEach((b) => b.onclick = () => { S.popMode = b.dataset.popm; render(); });
  const sr = $("sup-rent"); if (sr) sr.onchange = () => { S.supRent = sr.checked; render(); };
  const enter = (id, fn) => { const el = $(id); if (el) el.onkeydown = (e) => { if (e.key === "Enter") fn(); }; };
  const tf = $("tr-find");
  if (tf) {
    const go = async () => {
      const q = $("tr-apt").value.trim(); if (!q) return;
      S.tr = { q, busy: false }; render();
      const a = await findApt(q).catch(() => null);
      S.tr = a ? { q, apt: a } : { q, msg: `"${q}"을(를) 찾지 못했어요.` }; render();
    };
    tf.onclick = go; enter("tr-apt", go);
  }
  const tc = $("tr-calc"); if (tc) tc.onclick = trCalc;
  const sf = $("sc-find");
  if (sf) {
    const go = async () => {
      const q = $("sc-apt").value.trim(); if (!q) return;
      const a = await findApt(q).catch(() => null);
      if (!a) { S.sc = { q, region: S.region, msg: `"${q}"을(를) 찾지 못했어요.` }; render(); return; }
      const K = window.kakao.maps, d = S.ext.school;
      const list = await new Promise((ok) => new K.services.Places().categorySearch("SC4", (res, st) => ok(st === K.services.Status.OK ? res : []),
        { location: new K.LatLng(a.lat, a.lng), radius: 3000, sort: K.services.SortBy.DISTANCE }));
      const sidoS = a.addr.split(" ")[0].replace(/특별시|광역시|특별자치시|특별자치도|도$/g, "").slice(0, 2);
      const near = list.filter((p) => /중학교$/.test(p.place_name)).slice(0, 3).map((p) => ({
        name: p.place_name, km: +p.distance / 1000,
        row: d && d.s.find((r) => r[2] === p.place_name && (!sidoS || r[0].startsWith(sidoS.slice(0, 1))))
      }));
      S.sc = { q, region: S.region, apt: a, near }; render();
    };
    sf.onclick = go; enter("sc-apt", go);
  }
  if ($("emap")) {
    c.querySelectorAll("[data-envon]").forEach((cb) => cb.onchange = () => { S.envOn[cb.dataset.envon] = cb.checked; render(); });
    c.querySelectorAll("[data-brand]").forEach((cb) => cb.onchange = () => { S.envBrands[cb.dataset.brand] = cb.checked; render(); });
    $("env-find").onclick = envFind; enter("env-apt", envFind);
    ext("hosp");
    initEnvMap();
  }
  c.querySelectorAll("[data-basket]").forEach((b) => b.onclick = () => {
    const it = snapFor(b.dataset.basket);
    if (!it) return toast("먼저 자료를 화면에 띄워 주세요", true);
    openBasket(it, b.dataset.basket);
  });
}

// ───────── 6·7단계: 📝 임보 작성 (내 양식 목차) ─────────
// 목차 = 대분류(장) → 슬라이드. 담은 자료·글은 슬라이드마다 sections[슬라이드id] 에 저장.
const DEFAULT_TPL = [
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
const LOC_OF_SLIDE = { hojae_tr: "hojae", hojae_env: "hojae" };
const clone = (x) => JSON.parse(JSON.stringify(x));
const newId = (p) => p + Math.random().toString(36).slice(2, 8);

S.reports = new Map(); S.rpSec = "pop"; S.reportTpl = null;
const activeRep = () => S.reports.get(localStorage.getItem("imbo.report") || "") || [...S.reports.values()].sort((a, b) => b.updatedAt - a.updatedAt)[0] || null;
const setActive = (id) => localStorage.setItem("imbo.report", id);
const repSec = (r, k) => (r.sections && r.sections[k]) || { items: [], text: "", done: false };
const tocOf = (r) => (r && Array.isArray(r.toc) && r.toc.length ? r.toc : DEFAULT_TPL);
const allSlides = (toc) => toc.flatMap((ch) => ch.slides.map((sl) => ({ ...sl, ch })));
// 번호 매기기: 번호 켠 장만 1, 2, 3…
function chapNums(toc) {
  let n = 0; const m = {};
  toc.forEach((ch) => { m[ch.id] = ch.num ? ++n : null; });
  return m;
}
const chapLabel = (ch, nums) => (nums[ch.id] ? `${nums[ch.id]}. ` : "") + ch.name;
function slideById(r, id) { return allSlides(tocOf(r)).find((s) => s.id === id) || null; }
function slidePath(r, id) {
  const s = slideById(r, id); if (!s) return "";
  const nums = chapNums(tocOf(r));
  return s.ch.slides.length === 1 && s.ch.name.replace(/\s*정리$/, "") === s.name.replace(/\s*정리$/, "") ? chapLabel(s.ch, nums) : `${chapLabel(s.ch, nums)} › ${s.name}`;
}
// 8단계: 등급·핵심 키워드·자동 표
const GRADE_IDS = new Set(["pop", "job", "traffic", "hojae_tr", "school", "env", "hojae_env", "supply"]);
const AUTO_BY_ID = { loc_onepan: "grades", top3: "top3", front_top3: "top3", priority: "priority",
  market: "market", zones: "zones", sisemap: "sisemap", zone_pref: "zonepref", zone_anal: "zoneanal", jeohwan: "jeohwan" };
const AUTO_NAMES = { "": "없음", grades: "등급표 (한판정리)", top3: "TOP3 표", priority: "투자 우선순위 표",
  market: "시장상황 Fact·느낀 것", zones: "생활권 목록", sisemap: "시세지도 (생활권마다)", zonepref: "생활권×선호도 표", zoneanal: "단지분석 4칸 (생활권마다)", jeohwan: "저환수원 표" };
const SPECIAL = new Set(["market", "zones", "sisemap", "zoneanal"]);   // 슬라이드 모양을 통째로 그리는 것
const PER_ZONE = new Set(["sisemap", "zoneanal"]);                    // 생활권 수만큼 늘어나는 것
const ZONE_FIELDS = [["pref", "선호요소"], ["leader", "생활권 대장"], ["invest", "투자생각"]];
const LIKES = [["likeH", "상"], ["likeM", "중"], ["likeL", "하"]];
const ANAL = [["mood", "현장 분위기"], ["locsum", "입지 정리"], ["prefer", "선호도"], ["demand", "수요"]];
const zonesOf = (r) => (r.zones || []).filter((z) => (z.name || "").trim());
const flagsOf = (sl) => ({ grade: sl.grade ?? GRADE_IDS.has(sl.id), auto: sl.auto ?? AUTO_BY_ID[sl.id] ?? "" });
const GRADE_FILL = { A: "FFFF00", B: "DDEBF7", C: "D9D9D9" };
const RATES = ["", "◎", "○", "△", "×"];
const T3_COLS = [["name", "단지"], ["size", "평형"], ["price", "매매/전세"], ["low", "저평가"], ["liquid", "환금성"], ["profit", "수익성"], ["principal", "원금보존"], ["risk", "리스크"], ["note", "한줄 판단"]];
const T3_RATE = new Set(["low", "liquid", "profit", "principal"]);
const JH_COLS = [["name", "단지"], ["low", "저평가"], ["liquid", "환금성"], ["profit", "수익성"], ["principal", "원금보존"], ["note", "종합 판단"]];
const ROWDEFS = { top3: { field: "top3", cols: T3_COLS, prio: true, max: 5, add: "+ 후보 추가" }, jeohwan: { field: "jh", cols: JH_COLS, prio: false, max: 12, add: "+ 단지 추가" } };
const hasGrade = (s) => !!(s.grade || (s.kw || []).some((x) => x && x.trim()) || (s.reason || "").trim());
function gradeRows(r) {
  return allSlides(tocOf(r)).filter((sl) => flagsOf(sl).grade).map((sl) => ({ sl, s: repSec(r, sl.id) })).filter((x) => hasGrade(x.s));
}
function top3All(r) {
  const nums = chapNums(tocOf(r));
  return allSlides(tocOf(r)).filter((sl) => flagsOf(sl).auto === "top3")
    .flatMap((sl) => (repSec(r, sl.id).top3 || []).filter((t) => (t.name || "").trim()).map((t, i) => ({ ...t, prio: i + 1, from: sl.ch.name })));
}
function autoHas(r, sl) {
  const a = flagsOf(sl).auto;
  if (a === "grades") return gradeRows(r).length > 0;
  if (a === "top3") return (repSec(r, sl.id).top3 || []).some((t) => (t.name || "").trim());
  if (a === "priority") return top3All(r).length > 0;
  if (a === "jeohwan") return (repSec(r, sl.id).jh || []).some((t) => (t.name || "").trim());
  if (a === "market") { const s = repSec(r, sl.id); return !!((s.fact || "").trim() || (s.feel || "").trim()); }
  if (["zones", "sisemap", "zonepref", "zoneanal"].includes(a)) return zonesOf(r).length > 0;
  return false;
}
const slideState = (r, sl) => { const s = repSec(r, sl.id); return s.done ? "✅" : (s.text.trim() || s.grade || (s.top3 || []).length || (s.jh || []).length || (s.fact || "").trim() || (s.feel || "").trim() || (flagsOf(sl).auto && !["grades", "priority"].includes(flagsOf(sl).auto) && autoHas(r, sl))) ? "✍" : s.items.length ? "🧺" : sl.blank ? "⬜" : "☐"; };
const gradeChip = (g) => g ? `<b class="gchip g${g}">${g}</b>` : `<span class="muted">-</span>`;
function gradesHTML(r) {
  const rows = gradeRows(r);
  if (!rows.length) return `<div class="muted small">아직 등급을 매긴 슬라이드가 없어요. 인구·직장·교통·학군·환경·공급 슬라이드에서 A/B/C를 골라 주세요.</div>`;
  return `<div class="xwrap"><table class="xt gtab"><thead><tr><th>구분</th><th>등급</th><th>핵심 키워드</th><th>근거</th></tr></thead><tbody>${rows.map(({ sl, s }) =>
    `<tr><td>${esc(sl.name)}</td><td>${gradeChip(s.grade)}</td><td>${(s.kw || []).filter((x) => x && x.trim()).map((k) => `#${esc(k)}`).join(" ")}</td><td>${esc(s.reason || "")}</td></tr>`).join("")}</tbody></table></div>`;
}
function priorityHTML(r) {
  const all = top3All(r);
  if (!all.length) return `<div class="muted small">임장지 결론·앞마당의 TOP3 표를 채우면 여기에 모여요.</div>`;
  return `<div class="xwrap"><table class="xt"><thead><tr><th>구분</th><th>순위</th><th>단지</th><th>매매/전세</th><th>한줄 판단</th></tr></thead><tbody>${all.map((t) =>
    `<tr><td>${esc(t.from)}</td><td class="prio">${t.prio}</td><td>${esc(t.name)}${t.size ? ` (${esc(t.size)})` : ""}</td><td>${esc(t.price || "")}</td><td>${esc(t.note || "")}</td></tr>`).join("")}</tbody></table></div>`;
}
function rowsEditHTML(s, def) {
  const rows = s[def.field] || [];
  return `<div class="xwrap"><table class="xt t3"><thead><tr>${def.prio ? "<th>순위</th>" : ""}${def.cols.map(([, n]) => `<th>${n}</th>`).join("")}<th></th></tr></thead><tbody>${rows.map((t, i) => `<tr>
    ${def.prio ? `<td class="prio">${i + 1}</td>` : ""}${def.cols.map(([k]) => T3_RATE.has(k)
      ? `<td><select class="mini" data-t3="${i}.${k}">${RATES.map((v) => `<option ${t[k] === v ? "selected" : ""}>${v}</option>`).join("")}</select></td>`
      : `<td><input class="inp t3in t3-${k}" data-t3="${i}.${k}" value="${esc(t[k] || "")}"></td>`).join("")}
    <td class="nowrap"><button class="btn btn-small" data-t3up="${i}" ${i ? "" : "disabled"}>↑</button><button class="btn btn-small danger" data-t3rm="${i}">✕</button></td></tr>`).join("")}</tbody></table></div>
    ${rows.length < def.max ? `<button class="btn btn-small" id="t3-add">${def.add}</button>` : ""} <span class="muted small">◎ 아주 좋음 · ○ 좋음 · △ 보통 · × 약함${def.prio ? " · 위에 있을수록 우선순위가 높아요" : ""}</span>`;
}
// 생활권 편집 (생활권 나누기) / 단지분석 4칸 / 미리보기
function zonesEditHTML(r, mode) {
  const zs = r.zones || [];
  const card = (z, i) => mode === "edit" ? `<div class="zcard">
      <div class="row"><b class="zprio">${i + 1}</b><input class="inp" data-z="${i}.name" placeholder="생활권 이름 (예: 은평뉴타운)" value="${esc(z.name || "")}">
        <button class="btn btn-small" data-zup="${i}" ${i ? "" : "disabled"}>↑</button><button class="btn btn-small danger" data-zrm="${i}">🗑</button></div>
      ${ZONE_FIELDS.map(([f, n]) => `<div class="zf"><span class="lbl0">${n}</span><textarea class="inp" rows="${f === "leader" ? 1 : 2}" data-mkable data-z="${i}.${f}">${esc(z[f] || "")}</textarea></div>`).join("")}
      <div class="zf"><span class="lbl0">단지 선호도</span><div class="zlikes">${LIKES.map(([f, n]) => `<label><b>${n}</b><input class="inp" data-z="${i}.${f}" placeholder="단지 이름, 쉼표로" value="${esc(z[f] || "")}"></label>`).join("")}</div></div>
    </div>` : `<div class="zcard"><div class="row"><b class="zprio">${i + 1}</b><b>${esc(z.name || "(이름 없음)")}</b></div>
      <div class="zgrid">${ANAL.map(([f, n]) => `<div><span class="lbl0">${n}</span><textarea class="inp" rows="3" data-mkable data-z="${i}.${f}">${esc(z[f] || "")}</textarea></div>`).join("")}</div></div>`;
  if (mode !== "edit" && !zs.length) return `<div class="muted small">먼저 <b>1. 지역개요 › 생활권 나누기</b>에서 생활권을 만들어 주세요.</div>`;
  return zs.map(card).join("") + (mode === "edit" ? `<button class="btn btn-small" id="z-add">+ 생활권 추가</button> <span class="muted small">위에 있을수록 우선순위가 높아요 · 시세지도·단지분석 슬라이드가 생활권 수만큼 생겨요</span>` : "");
}
function sisemapHTML(r) {
  const zs = zonesOf(r);
  if (!zs.length) return `<div class="muted small">먼저 <b>생활권 나누기</b>에서 생활권을 만들어 주세요. 생활권마다 시세지도 슬라이드가 1장씩 생겨요.</div>`;
  return `<div class="muted small">생활권마다 1장씩: 왼쪽은 시세지도 그림 자리(점선), 오른쪽은 검정 패널이에요. 내용은 <b>생활권 나누기</b>에서 고쳐요.</div>
    <div class="sm-list">${zs.map((z, i) => `<div class="sm-prev"><div class="sm-map">🗺 ${esc(z.name)}</div><div class="sm-panel">
      <div><i>우선순위</i> ${i + 1}</div>${ZONE_FIELDS.map(([f, n]) => z[f] ? `<div><i>${n}</i> ${markHTML(z[f])}</div>` : "").join("")}
      ${LIKES.some(([f]) => z[f]) ? `<div><i>단지 선호도</i>${LIKES.map(([f, n]) => z[f] ? `<br>${n}: ${esc(z[f])}` : "").join("")}</div>` : ""}</div></div>`).join("")}</div>`;
}
function zoneprefHTML(r) {
  const zs = zonesOf(r);
  if (!zs.length) return `<div class="muted small">먼저 <b>생활권 나누기</b>에서 생활권과 단지 선호도(상·중·하)를 적어 주세요.</div>`;
  return `<div class="xwrap"><table class="xt"><thead><tr><th>순위</th><th>생활권</th><th>상</th><th>중</th><th>하</th></tr></thead><tbody>${zs.map((z, i) =>
    `<tr><td class="prio">${i + 1}</td><td>${esc(z.name)}</td>${LIKES.map(([f]) => `<td>${esc(z[f] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function slideOptions(r, sel) {
  const toc = tocOf(r), nums = chapNums(toc);
  return toc.map((ch) => `<optgroup label="${esc(chapLabel(ch, nums))}">${ch.slides.map((sl) => `<option value="${sl.id}" ${sel === sl.id ? "selected" : ""}>${esc(sl.name)}${sl.blank ? " ⬜" : ""}</option>`).join("")}</optgroup>`).join("");
}
function conclSlide(r) { return allSlides(tocOf(r)).find((s) => s.concl) || null; }

function subscribeReports() {
  if (!isOwner() || S.unsubRep) return;
  S.unsubRep = F.onSnapshot(F.collection(db, "imbo_reports"), (snap) => {
    snap.docChanges().forEach((ch) => {
      if (ch.type === "removed") S.reports.delete(ch.doc.id);
      else S.reports.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() });
    });
    if (route().v === "report" && !document.activeElement?.closest?.(".rp-write")) render();
  }, () => {});
  F.getDoc(F.doc(db, "imbo_settings", "report_tpl")).then((d) => {
    if (d.exists()) { try { S.reportTpl = JSON.parse(d.data().json || "null"); } catch (e) { /* 무시 */ } }
  }).catch(() => {});
}

// 카드·자료가 들어갈 기본 칸 (힌트) — 실제 칸은 resolveSlide 가 임보 목차에서 찾음
function defaultSec(c) {
  if (c.type === "hojae") return c.kind === "traffic" ? "hojae_tr" : "hojae_env";
  const k = (c.locs || []).find((x) => ["pop", "job", "traffic", "school", "env", "supply"].includes(x));
  if (k) return k;
  if ((c.locs || []).includes("hojae")) return "hojae_env";
  if (c.type === "thought") return "decision";
  if (c.type === "question" || c.type === "lecture") return "tutor";
  return "";
}
function resolveSlide(r, hint) {
  const sl = allSlides(tocOf(r));
  if (hint) {
    const byId = sl.find((s) => s.id === hint);
    if (byId) return byId.id;
    const nm = HINT_NAMES[hint];
    if (nm) { const byName = sl.find((s) => s.name.replace(/\s/g, "").includes(nm)); if (byName) return byName.id; }
  }
  if (sl.find((s) => s.id === S.rpSec)) return S.rpSec;
  return (sl.find((s) => !s.blank) || sl[0] || {}).id || "";
}

// 예전(6단계) 9칸 임보 → 새 목차로 옮기기
async function migrateReport(r) {
  if (Array.isArray(r.toc) && r.toc.length) return;
  const toc = clone(DEFAULT_TPL), old = r.sections || {}, ns = {};
  const put = (id, s) => { const p = ns[id] || { items: [], text: "", done: false }; ns[id] = { items: [...p.items, ...(s.items || [])], text: [p.text, s.text || ""].filter((t) => t.trim()).join("\n"), done: p.done || !!s.done }; };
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
  r.toc = toc; r.sections = ns;
  try { await F.updateDoc(F.doc(db, "imbo_reports", r.id), { toc, sections: ns, updatedAt: Date.now() }); } catch (e) { console.warn("임보 옮기기 실패", e); }
}

async function createReport(data) {
  const ref = F.doc(F.collection(db, "imbo_reports"));
  const now = Date.now();
  const toc = clone(S.reportTpl || DEFAULT_TPL);
  const doc = { title: data.title, region: data.region || "", ym: data.ym, toc, sections: {}, thoughtId: "", createdAt: now, updatedAt: now };
  await F.setDoc(ref, doc);
  setActive(ref.id);
  S.reports.set(ref.id, { id: ref.id, ...doc });
  return ref.id;
}
function reportForm(r) {
  return `<div class="lbl">임보 이름</div><input id="rf-title" class="inp" value="${esc(r ? r.title : (S.region ? regionLabel(S.region) + " 임장보고서" : "임장보고서"))}">
    <div class="grid2"><div><div class="lbl">지역</div><select id="rf-region" class="inp"></select></div>
    <div><div class="lbl">월</div><input id="rf-ym" class="inp" type="month" value="${esc(r ? r.ym : B.todayKST().slice(0, 7))}"></div></div>`;
}
function openNewReport(after) {
  openModal(`<div class="sheet-h">📝 새 임보<button class="x" data-close>✕</button></div>${reportForm(null)}
    <p class="muted small">목차는 ${S.reportTpl ? "<b>내 양식</b>" : "기본 양식"}으로 만들어져요. 나중에 🗂 목차 편집에서 바꿀 수 있어요.</p>
    <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="rf-go">만들기</button></div>`);
  buildRegionSelect($("rf-region"), S.region, true);
  $("rf-region").options[0].textContent = "지역 고르기";
  $("rf-go").onclick = async () => {
    const title = $("rf-title").value.trim();
    if (!title) return toast("임보 이름을 적어 주세요", true);
    const id = await createReport({ title, region: $("rf-region").value, ym: $("rf-ym").value || B.todayKST().slice(0, 7) });
    closeModal(); toast("새 임보를 만들었어요");
    after ? after(id) : render();
  };
}

// 🧺 담기 창 — item: {kind:'card', id} | {kind:'snap', ...} | {kind:'table', ...}
function openBasket(item, hint) {
  if (!isOwner()) return;
  const reps = [...S.reports.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  if (!reps.length) { openNewReport(() => openBasket(item, hint)); return; }
  const act = activeRep() || reps[0];
  const name = item.kind === "card" ? cardTitle(S.cards.get(item.id) || { title: item.title }) : item.title;
  const card = item.kind === "card" ? S.cards.get(item.id) : null;
  const weak = card && card.type === "hojae" && levelOf(card) < 4;
  openModal(`<div class="sheet-h">🧺 임보에 담기<button class="x" data-close>✕</button></div>
    <p><b>${esc(name)}</b></p>
    ${weak ? `<div class="similar">⚠ 착공 전 호재라 <b>참고</b> 표시를 붙여 담아요.</div>` : ""}
    <div class="grid2"><div><div class="lbl">어느 임보에</div><select id="bk-rep" class="inp">${reps.map((r) => `<option value="${r.id}" ${act.id === r.id ? "selected" : ""}>${esc(r.title)} (${esc(r.ym || "")})</option>`).join("")}</select></div>
      <div><div class="lbl">목차 (대분류 › 슬라이드)</div><select id="bk-sec" class="inp"></select></div></div>
    <div class="sheet-f"><button class="btn" id="bk-new">+ 새 임보</button><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="bk-go">담기</button></div>`);
  const fill = () => { const r = S.reports.get($("bk-rep").value); $("bk-sec").innerHTML = slideOptions(r, resolveSlide(r, hint)); };
  fill(); $("bk-rep").onchange = fill;
  $("bk-new").onclick = () => openNewReport(() => openBasket(item, hint));
  $("bk-go").onclick = async () => {
    const rid = $("bk-rep").value, k = $("bk-sec").value;
    const r = S.reports.get(rid);
    await migrateReport(r);
    const s = repSec(r, k);
    if (item.kind === "card" && s.items.some((x) => x.kind === "card" && x.id === item.id)) { toast("이미 담겨 있어요", true); return; }
    const it = { ...item, at: Date.now(), ...(weak ? { ref: true } : {}) };
    try {
      await F.updateDoc(F.doc(db, "imbo_reports", rid), { [`sections.${k}`]: { ...s, items: [...s.items, it] }, updatedAt: Date.now() });
      setActive(rid); closeModal(); toast(`🧺 ${slidePath(r, k)} 에 담았어요`);
    } catch (e) { toast("담기 실패: " + e.code, true); }
  };
}

// 🖍 형광 ==글자== · 🔴 빨강 !!글자!!
const MARK_RE = /(==[^=\n]+?==|!![^!\n]+?!!)/g;
function markHTML(text) {
  return esc(text).replace(/==([^=\n]+?)==/g, "<mark>$1</mark>").replace(/!!([^!\n]+?)!!/g, '<b class="redm">$1</b>').replace(/\n/g, "<br>");
}
function markRuns(line, base) {
  return line.split(MARK_RE).filter((p) => p !== "").map((p) => {
    if (/^==.+==$/.test(p)) return { text: p.slice(2, -2), options: { ...base, highlight: "FFFF00" } };
    if (/^!!.+!!$/.test(p)) return { text: p.slice(2, -2), options: { ...base, color: "FF0000", bold: true } };
    return { text: p, options: { ...base } };
  });
}
const stripMarks = (t) => String(t || "").replace(/==([^=\n]+?)==/g, "$1").replace(/!!([^!\n]+?)!!/g, "$1");

// 화면
function itemText(it) {
  if (it.kind === "card") {
    const c = S.cards.get(it.id);
    if (!c) return it.title || "(지워진 카드)";
    if (c.type === "hojae") return `${c.title} — ${c.stage || ""}${c.planNow ? `, 예정 ${c.planNow}` : ""}${c.body ? ". " + c.body : ""}`;
    const ans = (c.answers || []).find((a) => a.text);
    return `${cardTitle(c)}${c.body ? " — " + c.body : ans ? " — " + ans.text : ""}`;
  }
  if (it.kind === "table") return `${it.title}: ${it.rows.slice(0, 5).map((r) => r.join(" ")).join(" / ")}`;
  return it.text || it.title;
}
function itemSrc(it) {
  if (it.kind === "card") {
    const c = S.cards.get(it.id);
    if (!c) return "";
    if (c.type === "hojae") return (c.sources || []).map((s) => s.title || s.url).join(", ");
    if (c.type === "excel") return `${c.title}${c.baseDate ? ` (기준 ${c.baseDate})` : ""}`;
    if (c.type === "lecture") return cardTitle(c);
    if (c.type === "question") return c.lecture || (c.answers || []).map((a) => a.who).filter(Boolean).join(", ");
    return "";
  }
  return it.src || "";
}
function viewReport() {
  if (!isOwner()) return `<div class="head"><h2>📝 임보작성</h2></div><div class="empty">임보는 주인만 볼 수 있어요.</div>`;
  const reps = [...S.reports.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  if (!reps.length) return `<div class="head"><h2>📝 임보작성</h2></div>
    <div class="empty">아직 임보가 없어요.<br><button class="btn btn-gold-s mt" id="rp-new">+ 새 임보 만들기</button>
    <p class="muted">카드나 그래프의 🧺 담기를 누르면 목차별로 자료가 모여요.</p></div>`;
  const r = activeRep();
  if (!Array.isArray(r.toc) || !r.toc.length) { migrateReport(r).then(render); return `<div class="empty">임보를 새 목차로 옮기는 중…</div>`; }
  const toc = tocOf(r), nums = chapNums(toc), slides = allSlides(toc);
  if (!slides.find((s) => s.id === S.rpSec)) S.rpSec = (slides[0] || {}).id || "";
  const k = S.rpSec, cur = slides.find((s) => s.id === k);
  const counted = slides.filter((s) => !s.blank);
  const doneN = counted.filter((s) => repSec(r, s.id).done).length;
  const s = repSec(r, k);
  const items = s.items;
  const locKey = LOC_OF_SLIDE[k] || k;
  const crit = LOC[locKey] ? S.criteria[locKey] : "";
  return `
    <div class="head"><h2>📝 임보작성</h2><div class="btns">
      <select id="rp-sel" class="sel">${reps.map((x) => `<option value="${x.id}" ${x.id === r.id ? "selected" : ""}>${esc(x.title)} (${esc(x.ym || "")})</option>`).join("")}</select>
      <button class="btn btn-small" id="rp-new">+ 새 임보</button><button class="btn btn-small" id="rp-edit">✏</button>
      <button class="btn btn-small" id="rp-toced">🗂 목차 편집</button><button class="btn btn-small" id="rp-atlas" title="단지 아틀라스 자료 가져오기 (읽기만)">🔗 아틀라스</button><button class="btn btn-small danger" id="rp-del">🗑</button>
      <button class="btn btn-small btn-gold-s" id="rp-ppt">⬇ PPT로 내보내기</button></div></div>
    <div class="prog"><div class="bar"><i style="width:${counted.length ? (doneN / counted.length) * 100 : 0}%"></i></div><span class="muted">슬라이드 완료 ${doneN}/${counted.length} · ${esc(regionLabel(r.region) || "지역 없음")} · ${esc(r.ym || "")}</span></div>
    <div class="rp ${cur && (flagsOf(cur).grade || flagsOf(cur).auto) ? "wide" : ""}">
      <div class="rp-toc">${toc.map((ch) => {
        const cs = ch.slides.filter((x) => !x.blank), cd = cs.filter((x) => repSec(r, x.id).done).length;
        return `<div class="toc-ch"><span>${esc(chapLabel(ch, nums))}</span><span class="muted">${cs.length ? `${cd}/${cs.length}` : ""}</span></div>
          ${ch.slides.map((sl) => `<button class="toc ${sl.id === k ? "on" : ""}" data-sec="${sl.id}"><span>${slideState(r, sl)}</span> ${esc(sl.name)} <span class="muted">${repSec(r, sl.id).items.length || ""}</span></button>`).join("")}`;
      }).join("")}</div>
      <div class="rp-items">
        <h3 class="h0">🧺 담은 자료 <span class="muted">${items.length}</span></h3>
        ${items.length ? `<div class="list">${items.map((it, idx) => {
          const c = it.kind === "card" ? S.cards.get(it.id) : null;
          const icon = it.kind === "card" ? (c ? (TYPES[c.type] || TYPES.memo)[0] : "🗑") : it.kind === "table" ? "📋" : "📊";
          return `<div class="item rpi">
            <div class="ic">${icon}</div>
            <div class="main"><div class="ttl">${it.ref ? `<span class="chip warnc">참고</span> ` : ""}${esc(it.kind === "card" ? (c ? cardTitle(c) : it.title || "(지워진 카드)") : it.title)}</div>
              <div class="sn">${esc(itemText(it).slice(0, 160))}</div>
              ${it.kind === "table" ? `<div class="xwrap small"><table class="xt"><thead><tr>${it.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${it.rows.slice(0, 5).map((row) => `<tr>${row.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : ""}
              ${itemSrc(it) ? `<div class="muted small">출처: ${esc(itemSrc(it))}</div>` : ""}
              <div class="row wrap">
                <button class="btn btn-small" data-ins="${idx}">↘ 글에 넣기</button>
                ${c ? `<button class="btn btn-small" data-open="${c.id}">열기</button>` : ""}
                <select class="mini" data-mv="${idx}"><option value="">칸 옮기기</option>${slideOptions(r, "")}</select>
                <button class="btn btn-small danger" data-rm="${idx}">빼기</button>
              </div></div></div>`;
        }).join("")}</div>` : `<div class="empty small-empty">${cur && cur.blank ? "⬜ <b>빈 자리</b> 슬라이드예요.<br><span class=\"muted\">PPT에 점선 틀로 나가요. 사진·표는 PPT에서 직접 채워 주세요.</span>" : `아직 담은 자료가 없어요.<br><span class="muted">${LOC[locKey] ? `<a class="lnk" href="#/loc/${locKey}">${LOC[locKey].i} ${esc(LOC[locKey].n)} 탭</a>에서 카드나 그래프의 🧺 담기를 눌러 주세요.` : "카드의 🧺 담기로 모아 주세요."}</span>`}</div>`}
      </div>
      <div class="rp-write">
        <h3 class="h0">✍ ${esc(slidePath(r, k))}</h3>
        ${crit ? `<details class="hist"><summary>📌 내 판단 기준 보기</summary><div class="hitem">${esc(crit).replace(/\n/g, "<br>")}</div></details>` : ""}
        <div class="row wrap mk-bar"><button class="btn btn-small" id="mk-hl" title="고른 글자를 노란 형광으로">🖍 형광</button><button class="btn btn-small" id="mk-red" title="고른 글자를 빨간 굵은 글씨로">🔴 빨강</button>
          <span class="muted small">글자를 고르고 누르세요 · <code>==형광==</code> <code>!!빨강!!</code></span></div>
        ${cur && flagsOf(cur).grade ? `<div class="gbox">
          <div class="row wrap"><span class="lbl0">등급</span>${["A", "B", "C"].map((g) => `<button class="gbtn ${s.grade === g ? "on g" + g : ""}" data-grade="${g}">${g}</button>`).join("")}<span class="muted small">A 강점 · B 보통 · C 약점</span></div>
          <div class="row wrap"><span class="lbl0">핵심 키워드</span>${[0, 1, 2].map((i) => `<input class="inp kw" data-kw="${i}" maxlength="20" placeholder="키워드 ${i + 1}" value="${esc((s.kw || [])[i] || "")}">`).join("")}</div>
          <div class="row"><span class="lbl0">근거</span><input class="inp" id="g-reason" maxlength="80" placeholder="한 줄 근거 (예: 강남역 35분 · 신분당 환승)" value="${esc(s.reason || "")}"></div></div>` : ""}
        ${cur && flagsOf(cur).auto === "grades" ? `<div class="abox"><div class="lbl0">📋 자동 등급표 <span class="muted small">— 각 슬라이드의 등급이 모여요</span></div>${gradesHTML(r)}</div>` : ""}
        ${cur && ROWDEFS[flagsOf(cur).auto] ? `<div class="abox"><div class="lbl0">${flagsOf(cur).auto === "top3" ? "🏆 TOP3 표" : "🔎 저환수원 (저평가·환금성·수익성·원금보존)"}</div>${rowsEditHTML(s, ROWDEFS[flagsOf(cur).auto])}</div>` : ""}
        ${cur && flagsOf(cur).auto === "market" ? `<div class="abox"><div class="lbl0">👀 본 것 (Fact &amp; Summary)</div><textarea class="inp" id="mk-fact" rows="6" data-mkable placeholder="· 서울 1~10월 누적: 강남 -1.6%, 외곽 +10% 이상\n· 거래량, 전세가 흐름…">${esc(s.fact || "")}</textarea>
          <div class="lbl0">💡 느낀 것</div><textarea class="inp" id="mk-feel" rows="4" data-mkable placeholder="그래서 지금 시장을 어떻게 보는지">${esc(s.feel || "")}</textarea></div>` : ""}
        ${cur && flagsOf(cur).auto === "zones" ? `<div class="abox"><div class="lbl0">🧭 생활권 (우선순위 순)</div>${zonesEditHTML(r, "edit")}</div>` : ""}
        ${cur && flagsOf(cur).auto === "zoneanal" ? `<div class="abox"><div class="lbl0">🏘 생활권별 단지분석 4칸</div>${zonesEditHTML(r, "anal")}</div>` : ""}
        ${cur && flagsOf(cur).auto === "sisemap" ? `<div class="abox"><div class="lbl0">🗺 시세지도 미리보기</div>${sisemapHTML(r)}</div>` : ""}
        ${cur && flagsOf(cur).auto === "zonepref" ? `<div class="abox"><div class="lbl0">📊 생활권 × 단지 선호도</div>${zoneprefHTML(r)}</div>` : ""}
        ${cur && flagsOf(cur).auto === "priority" ? `<div class="abox"><div class="lbl0">🥇 투자 우선순위 <span class="muted small">— TOP3 표에서 자동으로 모여요</span></div>${priorityHTML(r)}</div>` : ""}
        <textarea id="rp-text" data-mkable class="inp" rows="${cur && (flagsOf(cur).grade || flagsOf(cur).auto) ? 8 : 14}" placeholder="${cur && cur.concl ? "결론: 이 지역을 어떻게 보는지, 투자 판단과 리스크를 적어 주세요" : "담은 자료를 보며 이 슬라이드 내용을 정리해 주세요\n· 로 시작하면 PPT에서 글머리표가 붙어요"}">${esc(s.text)}</textarea>
        <div class="mk-prev ${/==|!!/.test(s.text) ? "" : "hidden"}" id="rp-prev">${markHTML(s.text)}</div>
        <div class="row wrap"><label class="chk"><input type="checkbox" id="rp-done" ${s.done ? "checked" : ""}> ✅ 작성 완료</label>
          <span class="muted small" id="rp-saved"></span>
          ${cur && cur.concl ? `<span class="spacer"></span><button class="btn btn-small" id="rp-thought">💭 생각정리로 저장</button>` : ""}</div>
      </div>
    </div>`;
}

async function saveSec(r, k, patch) {
  const s = { ...repSec(r, k), ...patch };
  await F.updateDoc(F.doc(db, "imbo_reports", r.id), { [`sections.${k}`]: s, updatedAt: Date.now() });
  r.sections = { ...(r.sections || {}), [k]: s };
}
function bindReport() {
  const c = $("content");
  const nb = $("rp-new"); if (nb) nb.onclick = () => openNewReport();
  if (!$("rp-sel") || !$("rp-text")) return;
  const r = activeRep(), k = S.rpSec, cur = slideById(r, k);
  $("rp-sel").onchange = (e) => { setActive(e.target.value); render(); };
  c.querySelectorAll("[data-sec]").forEach((b) => b.onclick = () => { S.rpSec = b.dataset.sec; render(); });
  $("rp-edit").onclick = () => {
    openModal(`<div class="sheet-h">✏ 임보 정보<button class="x" data-close>✕</button></div>${reportForm(r)}
      <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="rf-go">저장</button></div>`);
    buildRegionSelect($("rf-region"), r.region, true);
    $("rf-go").onclick = async () => {
      await F.updateDoc(F.doc(db, "imbo_reports", r.id), { title: $("rf-title").value.trim() || r.title, region: $("rf-region").value, ym: $("rf-ym").value, updatedAt: Date.now() });
      closeModal(); toast("저장했어요");
    };
  };
  $("rp-toced").onclick = () => openTocEditor(r);
  $("rp-atlas").onclick = () => openAtlas(r);
  $("rp-del").onclick = async () => {
    if (!confirm(`"${r.title}" 임보를 지울까요? 담은 카드 자체는 지워지지 않아요.`)) return;
    await F.deleteDoc(F.doc(db, "imbo_reports", r.id)); S.reports.delete(r.id); localStorage.removeItem("imbo.report"); toast("지웠어요"); render();
  };
  const ta = $("rp-text"), pv = $("rp-prev");
  // 등급·키워드·근거
  c.querySelectorAll("[data-grade]").forEach((b) => b.onclick = () => saveSec(r, k, { grade: repSec(r, k).grade === b.dataset.grade ? "" : b.dataset.grade, text: ta.value }).then(render));
  let gt;
  const gSave = () => { clearTimeout(gt); gt = setTimeout(() => saveSec(r, k, { kw: [0, 1, 2].map((i) => c.querySelector(`[data-kw="${i}"]`).value.trim()), reason: $("g-reason").value.trim() })
    .then(() => { $("rp-saved") && ($("rp-saved").textContent = "✓ 저장됨"); }), 600); };
  c.querySelectorAll("[data-kw]").forEach((i) => i.oninput = gSave);
  if ($("g-reason")) $("g-reason").oninput = gSave;
  // TOP3·저환수원 표
  const rdef = cur && ROWDEFS[flagsOf(cur).auto], rf = rdef ? rdef.field : "top3";
  const t3 = () => clone(repSec(r, k)[rf] || []);
  let tt;
  c.querySelectorAll("[data-t3]").forEach((el) => {
    const go = () => {
      const [i, f] = el.dataset.t3.split("."); const rows = t3(); rows[+i] = { ...rows[+i], [f]: el.value };
      r.sections = { ...(r.sections || {}), [k]: { ...repSec(r, k), [rf]: rows } };
      clearTimeout(tt); tt = setTimeout(() => saveSec(r, k, { [rf]: rows }).then(() => { $("rp-saved") && ($("rp-saved").textContent = "✓ 저장됨"); }), 600);
    };
    el.oninput = go; el.onchange = go;
  });
  const t3add = $("t3-add"); if (t3add) t3add.onclick = () => saveSec(r, k, { [rf]: [...t3(), {}], text: ta.value }).then(render);
  c.querySelectorAll("[data-t3rm]").forEach((b) => b.onclick = () => { const rows = t3(); rows.splice(+b.dataset.t3rm, 1); saveSec(r, k, { [rf]: rows, text: ta.value }).then(render); });
  c.querySelectorAll("[data-t3up]").forEach((b) => b.onclick = () => { const rows = t3(), i = +b.dataset.t3up; [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; saveSec(r, k, { [rf]: rows, text: ta.value }).then(render); });
  // 시장상황 Fact·느낀 것
  let ft;
  ["mk-fact", "mk-feel"].forEach((id) => { if ($(id)) $(id).oninput = () => { clearTimeout(ft); ft = setTimeout(() => saveSec(r, k, { fact: $("mk-fact").value, feel: $("mk-feel").value })
    .then(() => { $("rp-saved") && ($("rp-saved").textContent = "✓ 저장됨"); }), 600); }; });
  // 생활권 (보고서 전체에 하나)
  const zs = () => clone(r.zones || []);
  const zSave = (zones, re) => F.updateDoc(F.doc(db, "imbo_reports", r.id), { zones, updatedAt: Date.now() }).then(() => { r.zones = zones; re ? render() : ($("rp-saved") && ($("rp-saved").textContent = "✓ 저장됨")); });
  let zt;
  c.querySelectorAll("[data-z]").forEach((el) => el.oninput = () => {
    const [i, f] = el.dataset.z.split("."); const zones = zs(); zones[+i] = { ...zones[+i], [f]: el.value }; r.zones = zones;
    clearTimeout(zt); zt = setTimeout(() => zSave(zones, false), 600);
  });
  const zadd = $("z-add"); if (zadd) zadd.onclick = () => zSave([...zs(), { id: newId("z"), name: "" }], true);
  c.querySelectorAll("[data-zrm]").forEach((b) => b.onclick = () => { const zones = zs(), z = zones[+b.dataset.zrm];
    if ((z.name || "").trim() && !confirm(`"${z.name}" 생활권을 지울까요? 시세지도·단지분석 내용도 함께 지워져요.`)) return;
    zones.splice(+b.dataset.zrm, 1); zSave(zones, true); });
  c.querySelectorAll("[data-zup]").forEach((b) => b.onclick = () => { const zones = zs(), i = +b.dataset.zup; [zones[i - 1], zones[i]] = [zones[i], zones[i - 1]]; zSave(zones, true); });
  let tm;
  ta.oninput = () => {
    $("rp-saved").textContent = "저장 중…";
    pv.innerHTML = markHTML(ta.value); pv.classList.toggle("hidden", !/==|!!/.test(ta.value));
    clearTimeout(tm);
    tm = setTimeout(async () => { try { await saveSec(r, k, { text: ta.value }); $("rp-saved").textContent = "✓ 저장됨"; } catch (e) { $("rp-saved").textContent = "저장 실패: " + e.code; } }, 700);
  };
  ta.onblur = () => { clearTimeout(tm); if (ta.value !== repSec(r, k).text) saveSec(r, k, { text: ta.value }).then(() => { $("rp-saved") && ($("rp-saved").textContent = "✓ 저장됨"); }); };
  let lastTA = ta;
  c.querySelectorAll("textarea[data-mkable]").forEach((t) => t.addEventListener("focus", () => { lastTA = t; }));
  const wrap = (mk) => {
    const ta = lastTA;
    const a = ta.selectionStart, b = ta.selectionEnd;
    if (a === b) return toast("먼저 꾸밀 글자를 마우스로 골라 주세요", true);
    const sel = ta.value.slice(a, b);
    const un = sel.startsWith(mk) && sel.endsWith(mk) && sel.length > 4;
    const rep = un ? sel.slice(2, -2) : mk + sel.replace(/==|!!/g, "") + mk;
    ta.setRangeText(rep, a, b, "select"); ta.focus(); ta.dispatchEvent(new Event("input"));
  };
  // 버튼을 눌러도 글자 선택이 풀리지 않게
  ["mk-hl", "mk-red"].forEach((id) => $(id).onmousedown = (e) => e.preventDefault());
  $("mk-hl").onclick = () => wrap("==");
  $("mk-red").onclick = () => wrap("!!");
  $("rp-done").onchange = (e) => saveSec(r, k, { done: e.target.checked, text: ta.value }).then(render);
  c.querySelectorAll("[data-ins]").forEach((b) => b.onclick = () => {
    const it = repSec(r, k).items[+b.dataset.ins];
    const add = "· " + itemText(it) + (itemSrc(it) ? ` (출처: ${itemSrc(it)})` : "");
    ta.value = ta.value ? ta.value.replace(/\s*$/, "") + "\n" + add : add;
    ta.dispatchEvent(new Event("input")); ta.focus();
  });
  c.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => openCard(S.cards.get(b.dataset.open)));
  c.querySelectorAll("[data-rm]").forEach((b) => b.onclick = async () => {
    const items = [...repSec(r, k).items]; items.splice(+b.dataset.rm, 1);
    await saveSec(r, k, { items, text: ta.value }); render();
  });
  c.querySelectorAll("[data-mv]").forEach((sel) => sel.onchange = async () => {
    const to = sel.value; if (!to) return;
    if (to === k) { sel.value = ""; return; }
    const items = [...repSec(r, k).items]; const [it] = items.splice(+sel.dataset.mv, 1);
    await saveSec(r, k, { items, text: ta.value });
    await saveSec(r, to, { items: [...repSec(r, to).items, it] });
    toast(`${slidePath(r, to)} 로 옮겼어요`); render();
  });
  const th = $("rp-thought"); if (th) th.onclick = () => conclusionToThought(r, ta.value, true);
  $("rp-ppt").onclick = () => openPicPicker(r);
}

// 🗂 목차 편집
function openTocEditor(r) {
  let draft = clone(tocOf(r));
  const has = (id) => { const s = repSec(r, id); return s.items.length || s.text.trim(); };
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
          <label class="chk small" title="A/B/C 등급·핵심 키워드 칸"><input type="checkbox" data-gr="${ci}.${si}" ${flagsOf(sl).grade ? "checked" : ""}> 등급</label>
          <select class="mini" data-auto="${ci}.${si}" title="자동으로 만들 표">${Object.entries(AUTO_NAMES).map(([v, n]) => `<option value="${v}" ${flagsOf(sl).auto === v ? "selected" : ""}>${v ? n : "자동 표 없음"}</option>`).join("")}</select>
          ${has(sl.id) ? `<span class="chip">자료 있음</span>` : ""}
          <button class="btn btn-small" data-sup="${ci}.${si}">↑</button><button class="btn btn-small" data-sdn="${ci}.${si}">↓</button>
          <button class="btn btn-small danger" data-sdel="${ci}.${si}">🗑</button>
        </div>`).join("")}
        <button class="btn btn-small te-add" data-sadd="${ci}">+ 슬라이드</button>
      </div>`).join("") + `<button class="btn btn-small" id="te-chadd">+ 장 (대분류)</button>`;
    const ed = $("toc-ed");
    const P2 = (v) => v.split(".").map(Number);
    ed.querySelectorAll("[data-ch]").forEach((i) => i.oninput = () => { draft[+i.dataset.ch].name = i.value; });
    ed.querySelectorAll("[data-sl]").forEach((i) => i.oninput = () => { const [a, b] = P2(i.dataset.sl); draft[a].slides[b].name = i.value; });
    ed.querySelectorAll("[data-num]").forEach((i) => i.onchange = () => { draft[+i.dataset.num].num = i.checked; draw(); });
    ed.querySelectorAll("[data-blank]").forEach((i) => i.onchange = () => { const [a, b] = P2(i.dataset.blank); draft[a].slides[b].blank = i.checked; });
    ed.querySelectorAll("[data-gr]").forEach((i) => i.onchange = () => { const [a, b] = P2(i.dataset.gr); draft[a].slides[b].grade = i.checked; });
    ed.querySelectorAll("[data-auto]").forEach((i) => i.onchange = () => { const [a, b] = P2(i.dataset.auto); draft[a].slides[b].auto = i.value; });
    const swap = (arr, i, j) => { if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
    ed.querySelectorAll("[data-cup]").forEach((b) => b.onclick = () => { swap(draft, +b.dataset.cup, +b.dataset.cup - 1); draw(); });
    ed.querySelectorAll("[data-cdn]").forEach((b) => b.onclick = () => { swap(draft, +b.dataset.cdn, +b.dataset.cdn + 1); draw(); });
    // 슬라이드 ↑↓ — 장 끝에서 누르면 옆 장으로 넘어감
    const moveSl = (a, b, d) => {
      const arr = draft[a].slides, j = b + d;
      if (j >= 0 && j < arr.length) return swap(arr, b, j);
      const na = a + d; if (na < 0 || na >= draft.length) return;
      const [sl] = arr.splice(b, 1);
      d < 0 ? draft[na].slides.push(sl) : draft[na].slides.unshift(sl);
    };
    ed.querySelectorAll("[data-sup]").forEach((b) => b.onclick = () => { const [a, i] = P2(b.dataset.sup); moveSl(a, i, -1); draw(); });
    ed.querySelectorAll("[data-sdn]").forEach((b) => b.onclick = () => { const [a, i] = P2(b.dataset.sdn); moveSl(a, i, 1); draw(); });
    ed.querySelectorAll("[data-sdel]").forEach((b) => b.onclick = () => {
      const [a, i] = P2(b.dataset.sdel), sl = draft[a].slides[i];
      if (has(sl.id) && !confirm(`"${sl.name}"에 담은 자료·글이 있어요. 목차에서 뺄까요? (적용 전엔 되돌릴 수 있어요)`)) return;
      draft[a].slides.splice(i, 1); draw();
    });
    ed.querySelectorAll("[data-cdel]").forEach((b) => b.onclick = () => {
      const ch = draft[+b.dataset.cdel];
      if (ch.slides.some((x) => has(x.id)) && !confirm(`"${ch.name}" 장에 자료·글이 있는 슬라이드가 있어요. 장 전체를 뺄까요?`)) return;
      draft.splice(+b.dataset.cdel, 1); draw();
    });
    ed.querySelectorAll("[data-sadd]").forEach((b) => b.onclick = () => { draft[+b.dataset.sadd].slides.push({ id: newId("s"), name: "새 슬라이드" }); draw(); });
    $("te-chadd").onclick = () => { draft.push({ id: newId("c"), name: "새 장", num: true, slides: [{ id: newId("s"), name: "새 슬라이드" }] }); draw(); };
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
      <span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="te-go">적용</button></div>`);
  draw();
  const clean = () => draft.map((ch) => ({ ...ch, name: ch.name.trim() || "이름 없음", slides: ch.slides.map((s) => ({ ...s, name: s.name.trim() || "이름 없음" })) })).filter((ch) => ch.slides.length || true);
  $("te-save").onclick = async () => {
    const tpl = clean();
    try { await F.setDoc(F.doc(db, "imbo_settings", "report_tpl"), { json: JSON.stringify(tpl) }); S.reportTpl = tpl; toast("💾 내 양식으로 저장했어요 · 새 임보부터 이 목차로 만들어져요"); }
    catch (e) { toast("저장 실패: " + e.code, true); }
  };
  const mine = $("te-mine"); if (mine) mine.onclick = () => { draft = keepOld(clone(S.reportTpl)); draw(); toast("내 양식을 불러왔어요 · 적용을 눌러야 반영돼요"); };
  $("te-reset").onclick = () => {
    if (!confirm("기본 목차로 되돌릴까요? 자료가 든 슬라이드 중 기본 목차에 없는 것은 '예전 칸'에 남겨 둬요.")) return;
    draft = keepOld(clone(DEFAULT_TPL)); draw();
  };
  $("te-go").onclick = async () => {
    const toc = clean();
    if (!allSlides(toc).length) return toast("슬라이드가 하나는 있어야 해요", true);
    try { await F.updateDoc(F.doc(db, "imbo_reports", r.id), { toc, updatedAt: Date.now() }); r.toc = toc; closeModal(); toast("목차를 바꿨어요"); render(); }
    catch (e) { toast("저장 실패: " + e.code, true); }
  };
}

// 결론 → 💭 생각정리 카드 (이미 있으면 고치고, 예전 생각은 남김)
async function conclusionToThought(r, text, announce) {
  const body = stripMarks(String(text || "").trim());
  if (!body) { if (announce) toast("결론을 먼저 적어 주세요", true); return; }
  const title = `${r.title} 결론`;
  const prev = r.thoughtId && S.cards.get(r.thoughtId);
  if (prev && !prev.deleted) {
    if (prev.body === body) { if (announce) toast("이미 같은 내용으로 저장돼 있어요"); return; }
    const history = [{ title: prev.title || "", body: prev.body, at: prev.updatedAt || prev.createdAt }, ...(prev.history || [])].slice(0, 50);
    await saveCard(prev.id, { title, body, history, region: r.region || prev.region || "" });
  } else {
    const ref = F.doc(F.collection(db, "imbo_cards"));
    const now = Date.now();
    await F.setDoc(ref, { type: "thought", title, body, locs: [], region: r.region || "", free: ["임보결론"], links: [], history: [], star: false, private: true, deleted: false, deletedAt: null, createdAt: now, updatedAt: now });
    await F.updateDoc(F.doc(db, "imbo_reports", r.id), { thoughtId: ref.id });
  }
  if (announce) toast("💭 생각정리에 저장했어요 (🔒 나만 보기)");
}

// ⬇ PPT — 에버그로우 양식 (16:9 · 남색 제목띠 · 이사만루체)
let pptReady = null;
function loadPPT() {
  if (window.PptxGenJS) return Promise.resolve();
  if (!pptReady) pptReady = new Promise((ok, bad) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js";
    s.onload = ok; s.onerror = () => { pptReady = null; bad(new Error("PPT 도구를 불러오지 못했어요")); };
    document.head.appendChild(s);
  });
  return pptReady;
}
function buildPPT(r, P, pics = {}) {
  P.layout = "LAYOUT_WIDE";
  const NAVY = "002060", INK = "111111", MUTE = "7F7F7F", PINK = "FFCCCC";
  const FONT = "이사만루체 Light", FONTB = "이사만루체 Medium", FCOVER = "더잠실 4 Medium";
  const W = 13.33;
  const region = regionLabel(r.region) || "";
  const [yy, mm] = (r.ym || B.todayKST().slice(0, 7)).split("-");
  // 내보낼 슬라이드 고르기: 자료·글이 있거나 ⬜ 빈 자리
  const toc = tocOf(r);
  const plan = toc.map((ch) => ({ ch, slides: ch.slides.filter((sl) => { const s = repSec(r, sl.id); return sl.blank || s.items.length || s.text.trim() || hasGrade(s) || autoHas(r, sl) || pics["sl:" + sl.id]; }) })).filter((x) => x.slides.length);
  // 붙인 그림: 상자 안에 비율 유지해서 가운데 놓기
  const putPic = (sl, key, x, y, w, h) => {
    const pc = pics[key]; if (!pc) return false;
    const k = Math.min(w / pc.w, h / pc.h), iw = pc.w * k, ih = pc.h * k;
    sl.addImage({ data: pc.data, x: x + (w - iw) / 2, y: y + (h - ih) / 2, w: iw, h: ih });
    return true;
  };
  let n = 0; const num = {}; plan.forEach(({ ch }) => { num[ch.id] = ch.num ? ++n : null; });
  const chName = (ch) => (num[ch.id] ? `${num[ch.id]}. ` : "") + ch.name;
  const barTitle = (ch, sl) => (ch.slides.length === 1 && ch.name.replace(/\s*정리$/, "") === sl.name.replace(/\s*정리$/, "")) ? chName(ch) : `${chName(ch)}  │  ${sl.name}`;
  const bar = (sl, title) => {
    sl.background = { color: "FFFFFF" };
    sl.addShape(P.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.55, fill: { color: NAVY }, line: { color: NAVY } });
    sl.addText(title, { x: 0.3, y: 0, w: W - 0.6, h: 0.55, fontSize: 20, color: "FFFFFF", fontFace: FONTB, valign: "middle", margin: 0 });
  };
  const foot = (sl, srcs) => { const u = [...new Set(srcs.filter(Boolean))]; if (u.length) sl.addText("출처: " + u.join(" · ").slice(0, 380), { x: 0.3, y: 7.08, w: W - 0.6, h: 0.32, fontSize: 9, color: MUTE, fontFace: FONT, margin: 0 }); };
  const textRuns = (txt, size) => {
    const out = [];
    String(txt).trim().split("\n").forEach((line) => {
      const bul = /^\s*[·•\-▪]\s*/.test(line);
      const clean = line.replace(/^\s*[·•\-▪]\s*/, "");
      const runs = markRuns(clean || " ", { fontSize: size, color: INK, fontFace: FONT });
      if (bul) runs[0].options = { ...runs[0].options, bullet: { code: "25AA" } };
      runs[runs.length - 1].options = { ...runs[runs.length - 1].options, breakLine: true };
      out.push(...runs);
    });
    return out;
  };

  // 표지 — 로고 없이, 분홍 띠
  const cv = P.addSlide();
  cv.background = { color: "FFFFFF" };
  cv.addShape(P.ShapeType.rect, { x: 0, y: 2.31, w: W, h: 2.63, fill: { color: PINK }, line: { color: PINK } });
  cv.addText([{ text: `${yy.slice(2)}년 ${+mm}월 임장보고서`, options: { fontSize: 60, breakLine: true } }, { text: "에버그로우", options: { fontSize: 36 } }],
    { x: 0, y: 2.31, w: W, h: 2.63, align: "center", valign: "middle", color: INK, fontFace: FCOVER, paraSpaceAfter: 6 });
  if (region) cv.addText(region, { x: 0, y: 5.2, w: W, h: 0.5, align: "center", fontSize: 20, color: "595959", fontFace: FONT });

  // 목차 — 장(굵게) + 슬라이드(회색), 두 칸
  const tc = P.addSlide(); bar(tc, "목차");
  const lines = plan.map(({ ch, slides }) => ({ ch, slides }));
  const half = Math.ceil(lines.reduce((a, x) => a + 1 + x.slides.length * 0.6, 0) / 2);
  let acc = 0; const cols = [[], []];
  lines.forEach((x) => { cols[acc < half ? 0 : 1].push(x); acc += 1 + x.slides.length * 0.6; });
  cols.forEach((col, ci) => {
    if (!col.length) return;
    const runs = [];
    col.forEach(({ ch, slides }) => {
      runs.push({ text: chName(ch), options: { fontSize: 20, fontFace: FONTB, color: NAVY, breakLine: true, paraSpaceBefore: 8 } });
      const sub = slides.map((s) => s.name).join(" · ");
      if (!(slides.length === 1 && ch.name.replace(/\s*정리$/, "") === slides[0].name.replace(/\s*정리$/, ""))) runs.push({ text: sub, options: { fontSize: 13, fontFace: FONT, color: MUTE, breakLine: true, indentLevel: 1 } });
    });
    tc.addText(runs, { x: 0.8 + ci * 6.1, y: 0.95, w: 5.8, h: 6.0, valign: "top", margin: 0 });
  });

  // 등급 머리: [등급 A] #키워드 #키워드 #키워드 / 근거
  function gradeHead(sl, s) {
    if (s.grade) {
      sl.addShape(P.ShapeType.roundRect, { x: 0.5, y: 0.75, w: 1.25, h: 0.55, rectRadius: 0.08, fill: { color: GRADE_FILL[s.grade] }, line: { color: "000000", width: 1 } });
      sl.addText(`등급 ${s.grade}`, { x: 0.5, y: 0.75, w: 1.25, h: 0.55, align: "center", valign: "middle", fontSize: 18, fontFace: FONTB, color: "000000", margin: 0 });
    }
    const x = s.grade ? 1.95 : 0.5;
    const kws = (s.kw || []).filter((v) => v && v.trim());
    if (kws.length) sl.addText(kws.map((v) => `#${v.trim()}`).join("   "), { x, y: 0.72, w: W - x - 0.5, h: 0.36, fontSize: 16, fontFace: FONTB, color: NAVY, margin: 0, valign: "middle" });
    if ((s.reason || "").trim()) sl.addText(markRuns(s.reason.trim(), { fontSize: 12, fontFace: FONT, color: "404040" }), { x, y: kws.length ? 1.08 : 0.75, w: W - x - 0.5, h: 0.32, margin: 0, valign: "middle" });
    return 1.55;
  }
  const cell = (t, o = {}) => ({ text: String(t ?? ""), options: { align: "center", valign: "middle", ...o } });
  function autoTable(sl, slDef, s, y0) {
    const a = flagsOf(slDef).auto;
    let rows = [], colW;
    if (a === "grades") {
      rows = [[cell("구분", { bold: true, color: "FFFFFF", fill: { color: "000000" } }), cell("등급", { bold: true, color: "FFFFFF", fill: { color: "000000" } }),
        cell("핵심 키워드", { bold: true, color: "FFFFFF", fill: { color: "000000" } }), cell("근거", { bold: true, color: "FFFFFF", fill: { color: "000000" } })],
        ...gradeRows(r).map(({ sl: g, s: gs }) => [cell(g.name, { fontFace: FONTB }), cell(gs.grade || "-", { bold: true, fontSize: 16, fill: { color: GRADE_FILL[gs.grade] || "FFFFFF" } }),
          cell((gs.kw || []).filter((v) => v && v.trim()).map((v) => "#" + v.trim()).join("  ")), cell(stripMarks(gs.reason || ""), { align: "left" })])];
      colW = [1.9, 1.1, 4.0, W - 1 - 7.0];
    } else if (a === "top3") {
      const H = { bold: true, fill: { color: "FFF2CC" }, color: "000000" };
      rows = [[cell("우선순위", H), ...T3_COLS.map(([, n]) => cell(n, H))],
        ...(s.top3 || []).filter((t) => (t.name || "").trim()).map((t, i) => [cell(i + 1, { bold: true, fontSize: 16, fill: { color: "FFFF00" } }),
          ...T3_COLS.map(([k]) => cell(t[k] || "", k === "note" || k === "risk" ? { align: "left" } : k === "name" ? { fontFace: FONTB } : {}))])];
      colW = [0.9, 1.7, 0.75, 1.35, 0.75, 0.75, 0.75, 0.85, 1.6, W - 1 - 9.4];
    } else if (a === "jeohwan") {
      const H = { bold: true, fill: { color: "FFF2CC" }, color: "000000" };
      rows = [JH_COLS.map(([, n]) => cell(n, H)), ...(s.jh || []).filter((t) => (t.name || "").trim()).map((t) => JH_COLS.map(([k]) =>
        cell(t[k] || "", k === "note" ? { align: "left" } : k === "name" ? { fontFace: FONTB } : T3_RATE.has(k) ? { fontSize: 14 } : {})))];
      colW = [2.4, 1.1, 1.1, 1.1, 1.1, W - 1 - 6.8];
    } else if (a === "zonepref") {
      const H = { bold: true, color: "FFFFFF", fill: { color: "000000" } };
      rows = [[cell("우선순위", H), cell("생활권", H), cell("상", H), cell("중", H), cell("하", H)],
        ...zonesOf(r).map((z, i) => [cell(i + 1, { bold: true, fill: { color: "FFFF00" } }), cell(z.name, { fontFace: FONTB }), ...LIKES.map(([f]) => cell(z[f] || ""))])];
      colW = [1.0, 2.0, (W - 4) / 3, (W - 4) / 3, (W - 4) / 3];
    } else if (a === "priority") {
      const H = { bold: true, fill: { color: "FFF2CC" }, color: "000000" };
      rows = [[cell("구분", H), cell("순위", H), cell("단지", H), cell("매매/전세", H), cell("한줄 판단", H)],
        ...top3All(r).map((t) => [cell(t.from), cell(t.prio, { bold: true, fill: { color: "FFFF00" } }), cell(t.name + (t.size ? ` (${t.size})` : ""), { fontFace: FONTB }), cell(t.price || ""), cell(t.note || "", { align: "left" })])];
      colW = [1.8, 0.8, 2.6, 2.0, W - 1 - 7.2];
    }
    if (rows.length < 2) return y0;
    const rh = 0.42;
    sl.addTable(rows, { x: 0.5, y: y0, w: W - 1, colW, rowH: rh, fontSize: 12, fontFace: FONT, color: INK, border: { type: "solid", pt: 0.75, color: "7F7F7F" }, autoPage: false });
    return y0 + rh * rows.length + 0.3;
  }

  const dashed = (sl, x, y, w, h, msg) => {
    sl.addShape(P.ShapeType.rect, { x, y, w, h, fill: { color: "FFFFFF" }, line: { color: "A6A6A6", width: 1.25, dashType: "dash" } });
    sl.addText(msg, { x, y, w, h, align: "center", valign: "middle", fontSize: 16, color: "A6A6A6", fontFace: FONT });
  };
  // 슬라이드 통째로 그리는 자동 양식 (시장상황 · 생활권 · 시세지도 · 단지분석)
  function special(a, slDef, s, title) {
    const zs = zonesOf(r);
    if (a === "market") {
      const sl = P.addSlide(); bar(sl, `${yy.slice(2)}년 ${+mm}월 ${slDef.ch.name.includes("시장") ? slDef.ch.name : "시장상황 정리"}`);
      const box = (y, h, head, body) => {
        sl.addShape(P.ShapeType.rect, { x: 0.5, y, w: W - 1, h, fill: { color: "FFFFFF" }, line: { color: NAVY, width: 1.25 } });
        sl.addText(head, { x: 0.7, y: y + 0.08, w: W - 1.4, h: 0.42, fontSize: 16, fontFace: FONTB, color: NAVY, margin: 0 });
        sl.addText(textRuns(body || " ", 12), { x: 0.7, y: y + 0.55, w: W - 1.4, h: h - 0.65, valign: "top", paraSpaceAfter: 4 });
      };
      box(0.8, 3.6, "👀 본 것 (Fact & Summary)", s.fact);
      box(4.55, 2.4, "💡 느낀 것", s.feel);
      foot(sl, s.items.map(itemSrc));
      return;
    }
    if (a === "zones") {
      const sl = P.addSlide(); bar(sl, title);
      if (!putPic(sl, "zmap", 0.5, 0.85, 6.6, 6.1)) dashed(sl, 0.5, 0.85, 6.6, 6.1, "생활권 지도를 붙여 주세요");
      const H = { bold: true, color: "FFFFFF", fill: { color: "000000" } };
      sl.addTable([[cell("순위", H), cell("생활권", H), cell("생활권 대장", H)],
        ...zs.map((z, i) => [cell(i + 1, { bold: true, fill: { color: "FFFF00" } }), cell(z.name, { fontFace: FONTB }), cell(z.leader || "")])],
        { x: 7.35, y: 0.85, w: W - 7.85, colW: [0.7, 2.0, W - 7.85 - 2.7], rowH: 0.42, fontSize: 12, fontFace: FONT, color: INK, border: { type: "solid", pt: 0.75, color: "7F7F7F" }, autoPage: false });
      return;
    }
    if (a === "sisemap") zs.forEach((z, i) => {
      const sl = P.addSlide(); bar(sl, `${title}  —  ${z.name}`);
      if (!putPic(sl, "sise:" + zoneKey(z), 0.5, 0.85, 7.9, 6.1)) dashed(sl, 0.5, 0.85, 7.9, 6.1, `${z.name} 시세지도를 붙여 주세요`);
      const px = 8.6, pw = W - px - 0.5;
      sl.addShape(P.ShapeType.rect, { x: px, y: 0.85, w: pw, h: 6.1, fill: { color: "000000" }, line: { color: "000000" } });
      const runs = [];
      const head = (t) => runs.push({ text: t, options: { fontSize: 13, fontFace: FONTB, color: "FFFF00", breakLine: true, paraSpaceBefore: 6 } });
      const body = (t) => String(t).trim().split("\n").forEach((ln) => { const rr = markRuns(ln || " ", { fontSize: 11.5, fontFace: FONT, color: "FFFFFF" }); rr[rr.length - 1].options.breakLine = true; runs.push(...rr); });
      head(`우선순위 ${i + 1}`);
      ZONE_FIELDS.forEach(([f, n]) => { if ((z[f] || "").trim()) { head(n); body(z[f]); } });
      if (LIKES.some(([f]) => z[f])) { head("단지 선호도"); LIKES.forEach(([f, n]) => { if (z[f]) body(`${n}: ${z[f]}`); }); }
      sl.addText(runs, { x: px + 0.15, y: 0.95, w: pw - 0.3, h: 5.9, valign: "top", margin: 0 });
    });
    if (a === "zoneanal") zs.forEach((z) => {
      const sl = P.addSlide(); bar(sl, `${title}  —  ${z.name}`);
      const bw = (W - 1.2) / 2, bh = 2.95;
      ANAL.forEach(([f, n], j) => {
        const x = 0.5 + (j % 2) * (bw + 0.2), y = 0.85 + Math.floor(j / 2) * (bh + 0.2);
        sl.addShape(P.ShapeType.rect, { x, y, w: bw, h: bh, fill: { color: "FFFFFF" }, line: { color: "7F7F7F", width: 1 } });
        sl.addShape(P.ShapeType.rect, { x, y, w: bw, h: 0.42, fill: { color: NAVY }, line: { color: NAVY } });
        sl.addText(n, { x: x + 0.15, y, w: bw - 0.3, h: 0.42, fontSize: 14, fontFace: FONTB, color: "FFFFFF", valign: "middle", margin: 0 });
        sl.addText(textRuns(z[f] || " ", 12), { x: x + 0.15, y: y + 0.5, w: bw - 0.3, h: bh - 0.6, valign: "top", paraSpaceAfter: 4 });
      });
    });
  }

  plan.forEach(({ ch, slides }) => slides.forEach((slDef) => {
    const s = repSec(r, slDef.id);
    const title = barTitle(ch, slDef);
    const charts = s.items.filter((it) => it.kind === "snap" && it.chart);
    const tables = s.items.filter((it) => it.kind === "table");
    const others = s.items.filter((it) => !(it.kind === "snap" && it.chart) && it.kind !== "table");
    const srcs = s.items.map(itemSrc);
    const txt = s.text.trim();
    const chunk = (arr, k) => arr.length ? Array.from({ length: Math.ceil(arr.length / k) }, (_, i) => arr.slice(i * k, i * k + k)) : [[]];
    // 글 + 담은 자료 (글 왼쪽, 자료 오른쪽)
    const fl = flagsOf(slDef), gHas = fl.grade && hasGrade(s);
    let aHas = autoHas(r, slDef);
    let skipMain = false;
    const picKey = "sl:" + slDef.id, pic = pics[picKey];
    let picUsed = false;
    if (aHas && SPECIAL.has(fl.auto)) { special(fl.auto, { ...slDef, ch }, s, title); aHas = false; skipMain = !txt && !others.length && !gHas; }
    if (!skipMain && (txt || others.length || slDef.blank || gHas || aHas || (!charts.length && !tables.length))) chunk(others, 7).forEach((part, pi) => {
      const sl = P.addSlide();
      bar(sl, title + (pi ? " (계속)" : ""));
      const showTxt = pi === 0 && txt;
      let y0 = 0.85;
      if (pi === 0 && gHas) y0 = gradeHead(sl, s);
      if (pi === 0 && aHas) y0 = autoTable(sl, slDef, s, y0);
      const bodyEmpty = !showTxt && !part.length && !gHas && !aHas;
      if (slDef.blank && pi === 0) {
        if (pic) {
          if (showTxt) sl.addText(textRuns(txt, 13), { x: 0.5, y: 0.8, w: W - 1, h: 1.0, valign: "top", paraSpaceAfter: 4 });
          putPic(sl, picKey, 0.5, showTxt ? 1.9 : 0.85, W - 1, showTxt ? 5.05 : 6.1); picUsed = true;
        } else {
          sl.addShape(P.ShapeType.rect, { x: 0.5, y: 0.9, w: W - 1, h: 6.0, fill: { color: "FFFFFF" }, line: { color: "A6A6A6", width: 1.25, dashType: "dash" } });
          sl.addText("이 자리는 PPT에서 직접 채워 주세요", { x: 0.5, y: 0.9, w: W - 1, h: 6.0, align: "center", valign: "middle", fontSize: 18, color: "A6A6A6", fontFace: FONT });
          if (showTxt) sl.addText(textRuns(txt, 13), { x: 0.8, y: 1.1, w: W - 1.6, h: 1.6, valign: "top", paraSpaceAfter: 4 });
        }
      } else if (pi === 0 && pic && bodyEmpty) {
        putPic(sl, picKey, 0.5, y0, W - 1, 6.95 - y0); picUsed = true;
      } else {
        const hh = Math.max(0.8, 6.95 - y0);
        if (showTxt) sl.addText(textRuns(txt, aHas ? 13 : 15), { x: 0.5, y: y0, w: part.length ? 6.6 : W - 1, h: hh, valign: "top", paraSpaceAfter: 6 });
        if (part.length) {
          const x0 = showTxt ? 7.35 : 0.5, w0 = showTxt ? W - 7.85 : W - 1;
          const bh = Math.min(hh, 0.35 + part.length * (showTxt ? 0.8 : 0.55));
          sl.addShape(P.ShapeType.rect, { x: x0, y: y0, w: w0, h: bh, fill: { color: "F2F2F2" }, line: { color: "F2F2F2" } });
          sl.addText(part.map((it) => ({ text: (it.ref ? "[참고] " : "") + stripMarks(itemText(it)).slice(0, 170), options: { bullet: { code: "25AA" }, breakLine: true, color: it.ref ? MUTE : INK } })),
            { x: x0 + 0.15, y: y0 + 0.1, w: w0 - 0.3, h: bh - 0.2, fontSize: 12, fontFace: FONT, valign: "top", paraSpaceAfter: 6 });
        }
      }
      foot(sl, srcs);
    });
    charts.forEach((it) => {
      const sl = P.addSlide(); bar(sl, `${title}  —  ${it.title.replace(/^\S+ — /, "")}`);
      const data = [{ name: it.chart.name || it.title, labels: it.chart.labels, values: it.chart.values }];
      sl.addChart(P.ChartType.bar, data, { x: 0.5, y: 0.85, w: W - 1, h: 5.1, barDir: "col", chartColors: [NAVY], showValue: true, dataLabelFontSize: 10, dataLabelFontFace: FONT,
        catAxisLabelFontSize: 11, catAxisLabelFontFace: FONT, valAxisLabelFontSize: 10, valAxisLabelFontFace: FONT, showLegend: false, valAxisMinVal: it.chart.min || undefined, valGridLine: { color: "E7E6E6", size: 0.5 } });
      const cap = (it.text || "") + (it.chart.ref ? ` · 적정 수요 ${it.chart.ref.toLocaleString()}` : "");
      if (cap) sl.addText(markRuns(cap, { fontSize: 14, color: INK, fontFace: FONT }), { x: 0.5, y: 6.1, w: W - 1, h: 0.8, valign: "top" });
      foot(sl, [it.src]);
    });
    tables.forEach((it) => {
      const hdr = it.headers.slice(0, 10).map((h) => ({ text: String(h), options: { bold: true, color: "FFFFFF", fill: { color: "000000" }, fontFace: FONTB, align: "center" } }));
      const all = it.rows.slice(0, 140), PER = 14;   // 14줄씩 나눠서 여러 장 (최대 10장)
      for (let i = 0; i < Math.max(1, all.length); i += PER) {
        const sl = P.addSlide(); bar(sl, `${title}  —  ${it.title.replace(/^\S+ — /, "")}${i ? " (계속)" : ""}`);
        const rows = all.slice(i, i + PER).map((row) => row.slice(0, 10).map((v) => ({ text: String(v ?? ""), options: { align: "center" } })));
        sl.addTable([hdr, ...rows], { x: 0.5, y: 0.85, w: W - 1, fontSize: 11, fontFace: FONT, color: INK, border: { type: "solid", pt: 0.5, color: "BFBFBF" }, autoPage: false, valign: "middle" });
        foot(sl, [it.src]);
      }
    });
    // 내용이 있는 슬라이드에 붙인 그림은 바로 뒤에 한 장 더
    if (pic && !picUsed) { const sl = P.addSlide(); bar(sl, title); putPic(sl, picKey, 0.5, 0.85, W - 1, 6.1); }
  }));
  return { region, slides: P.slides ? P.slides.length : 0 };
}
// 🔗 11단계: 단지 아틀라스에서 가져오기 (읽기만)
S.atlas = null;
const AT_TABS = [["trk", "📈 시세트래킹"], ["yard", "🥇 1등뽑기"], ["land", "🏛 랜드마크"], ["one", "📄 원페이지 글"], ["grp", "🧮 시세그룹핑"]];
const AT_HINT = { trk: "price_list", yard: "front_list", land: "grade", one: "front_onepage", grp: "grouping" };
async function atlasData(force) {
  if (S.atlas && !force) return S.atlas;
  const cloud = await AT.loadCloud(S.user.uid).catch((e) => ({ err: e.message || String(e) }));
  const grouping = await AT.loadLocal("apt.grouping.v1");
  S.atlas = { cloud: cloud && !cloud.err ? cloud : null, err: cloud && cloud.err ? cloud.err : (!cloud ? "아틀라스 자동 동기화(구글) 기록이 아직 없어요." : ""), grouping, at: Date.now() };
  return S.atlas;
}
// 탭별 표 만들기 → { title, headers, rows, src, extra }
function atlasTable(tab, d, r, onlyHere, sel) {
  const data = (d.cloud && d.cloud.data) || {};
  const here = (code) => !onlyHere || !r.region || String(code || "").slice(0, 5) === r.region;
  if (tab === "trk") {
    const items = (data["apt.tracking.v1"] || []).filter((it) => here(it.code || it.id) && it.status !== "hide");
    const list = items.map((it) => {
      const q = AT.lastQuote(it.quotes);
      const py = it.pyeong ? String(it.pyeong).replace(/평$/, "") : AT.toPyeong(it.g);
      return { it, q, row: [it.name, `${py}평`, it.buildYear || "", it.households || "", it.zone || "", q ? AT.eok(q.s) : "", q ? AT.eok(q.r) : "", q && q.s != null && q.r != null ? AT.eok(q.s - q.r) : "", q ? AT.ymDot(q.ym) : ""] };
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
    return { title: "원페이지 글", keys, key, text: parts.map(([k, n]) => `[${n}]\n${t[k].trim()}`).join("\n\n"), src: `단지 아틀라스 원페이지${key ? " (" + AT.ymDot(key.split("|")[1]) + ")" : ""}` };
  }
  if (tab === "grp") {
    const st = d.grouping; if (!st || !(st.boards || []).length) return { title: "시세그룹핑", rows: [], headers: [], none: true };
    const bi = sel != null && st.boards[+sel] ? +sel : (st.cur || 0), b = st.boards[bi];
    const rows = (b.bands || []).map((band) => [`${band.lo}~${band.hi}억`, ...(b.zones || []).map((z) => String((b.cells || {})[`${band.lo}|${z.id}`] || "").replace(/\n/g, ", "))])
      .filter((row) => row.slice(1).some((v) => v.trim()));
    return { title: `시세그룹핑 — ${b.name}`, headers: ["가격대", ...(b.zones || []).map((z) => z.name)], rows, src: "단지 아틀라스 시세그룹핑 (이 PC)", boards: st.boards.map((x) => x.name), bi };
  }
  return { rows: [] };
}
function openAtlas(r) {
  let tab = S.atTab || "trk", onlyHere = true, sel = null, picked = null;
  openModal(`<div class="sheet-h">🔗 단지 아틀라스에서 가져오기<button class="x" data-close>✕</button></div>
    <p class="muted small">아틀라스 자료는 <b>읽기만</b> 해요 (아틀라스 쪽은 바뀌지 않아요). 가져온 표·글은 이 임보에 복사돼요.</p>
    <div class="pills nomb" id="at-tabs">${AT_TABS.map(([k, n]) => `<button class="pill ${k === tab ? "on" : ""}" data-attab="${k}">${n}</button>`).join("")}</div>
    <div id="at-body" class="at-body"><div class="empty small-empty">불러오는 중…</div></div>
    <div class="sheet-f wrap"><button class="btn btn-small" id="at-reload">↻ 다시 읽기</button><span class="muted small" id="at-info"></span><span class="spacer"></span>
      <select id="at-to" class="inp at-to"></select><button class="btn btn-gold-s" id="at-go">🧺 담기</button></div>`);
  const draw = async () => {
    const d = await atlasData(false);
    const T = atlasTable(tab, d, r, onlyHere, sel);
    const tgt = $("at-to"), keep = tgt.dataset.tab === tab ? tgt.value : "";
    tgt.innerHTML = slideOptions(r, keep || resolveSlide(r, AT_HINT[tab])); tgt.dataset.tab = tab;
    $("at-info").textContent = d.cloud ? `동기화 ${d.cloud.savedAt ? d.cloud.savedAt.slice(0, 16).replace("T", " ") : ""}` : "";
    const head = `<div class="row wrap">${tab !== "grp" ? `<label class="chk small"><input type="checkbox" id="at-here" ${onlyHere ? "checked" : ""}> 이 임보 지역(${esc(regionLabel(r.region) || "지역 없음")})만</label>` : ""}
      ${T.yms && T.yms.length ? `<select id="at-sel" class="mini">${T.yms.map((y) => `<option value="${y}" ${y === T.ym ? "selected" : ""}>${AT.ymDot(y)}</option>`).join("")}</select>` : ""}
      ${T.keys && T.keys.length ? `<select id="at-sel" class="mini">${T.keys.map((k) => `<option value="${esc(k)}" ${k === T.key ? "selected" : ""}>${esc(regionLabel(k.split("|")[0]))} ${AT.ymDot(k.split("|")[1])}</option>`).join("")}</select>` : ""}
      ${T.boards ? `<select id="at-sel" class="mini">${T.boards.map((n, i) => `<option value="${i}" ${i === T.bi ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>` : ""}</div>`;
    let body;
    if (tab !== "grp" && !d.cloud) body = `<div class="empty small-empty">${esc(d.err || "아틀라스 기록을 읽지 못했어요.")}<br><span class="muted">아틀라스 설정에서 자동 동기화를 <b>구글 로그인</b> 방식으로 켜 두면 여기서 읽을 수 있어요.</span></div>`;
    else if (tab === "grp" && T.none) body = `<div class="empty small-empty">이 PC에 시세그룹핑 표가 없어요.<br><span class="muted">시세그룹핑은 동기화가 안 돼서, 그룹핑을 만든 <b>그 PC·그 브라우저</b>에서만 가져올 수 있어요.</span></div>`;
    else if (tab === "one") body = T.keys.length ? `<pre class="at-pre">${esc(T.text || "(이 달은 적은 글이 없어요)")}</pre><p class="muted small">담기를 누르면 고른 슬라이드의 <b>내 글</b> 끝에 붙어요.</p>` : `<div class="empty small-empty">이 지역의 원페이지 글이 없어요.</div>`;
    else if (!T.rows.length) body = `<div class="empty small-empty">가져올 자료가 없어요.${onlyHere && tab !== "grp" ? `<br><span class="muted">"이 임보 지역만"을 끄면 다른 지역도 보여요.</span>` : ""}</div>`;
    else {
      if (tab === "trk" && (!picked || picked.length !== T.rows.length)) picked = T.rows.map(() => true);
      body = `<div class="xwrap at-tbl"><table class="xt"><thead><tr>${tab === "trk" ? `<th><input type="checkbox" id="at-all" ${picked.every(Boolean) ? "checked" : ""}></th>` : ""}${T.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
        <tbody>${T.rows.map((row, i) => `<tr>${tab === "trk" ? `<td><input type="checkbox" data-atp="${i}" ${picked[i] ? "checked" : ""}></td>` : ""}${row.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <p class="muted small">${T.rows.length}줄 · ${tab === "trk" ? "TOP3·저환수원 슬라이드를 고르면 표 대신 후보 줄로 들어가요 · " : ""}PPT에서는 14줄씩 나눠 나가요.</p>
        ${tab === "trk" && T.list.some((x) => x.it.zone) ? `<button class="btn btn-small" id="at-zones">🧭 생활권 목록 가져오기</button>` : ""}`;
    }
    $("at-body").innerHTML = head + body;
    $("at-body").querySelectorAll("[data-atp]").forEach((cb) => cb.onchange = () => { picked[+cb.dataset.atp] = cb.checked; });
    const all = $("at-all"); if (all) all.onchange = () => { picked = picked.map(() => all.checked); draw(); };
    const hc = $("at-here"); if (hc) hc.onchange = () => { onlyHere = hc.checked; picked = null; sel = null; draw(); };
    const sc = $("at-sel"); if (sc) sc.onchange = () => { sel = sc.value; draw(); };
    const zb = $("at-zones"); if (zb) zb.onclick = async () => {
      const have = new Set((r.zones || []).map((z) => (z.name || "").trim()));
      const by = new Map();
      T.list.forEach(({ it, q }) => { const z = (it.zone || "").trim(); if (!z) return; const cur = by.get(z); if (!cur || ((q && q.s) || 0) > ((cur.q && cur.q.s) || 0)) by.set(z, { it, q }); });
      const add = [...by].filter(([z]) => !have.has(z)).map(([z, x]) => ({ id: newId("z"), name: z, leader: x.it.name }));
      if (!add.length) return toast("새로 가져올 생활권이 없어요");
      const zones = [...(r.zones || []), ...add];
      await F.updateDoc(F.doc(db, "imbo_reports", r.id), { zones, updatedAt: Date.now() }); r.zones = zones;
      toast(`🧭 생활권 ${add.length}개를 가져왔어요 (대장 = 매매 호가 가장 높은 단지)`);
    };
    $("at-go").disabled = !!body.includes("empty small-empty") && tab !== "one" || (tab === "one" && !(T.text || "").trim());
    $("at-go").onclick = async () => {
      const k = $("at-to").value; if (!k) return;
      await migrateReport(r);
      const s = repSec(r, k), sl = slideById(r, k), auto = sl ? flagsOf(sl).auto : "";
      try {
        if (tab === "one") {
          const text = (s.text ? s.text.replace(/\s*$/, "") + "\n\n" : "") + T.text + `\n(출처: ${T.src})`;
          await saveSec(r, k, { text });
        } else if (tab === "trk" && ROWDEFS[auto]) {
          const f = ROWDEFS[auto].field, rows = [...(s[f] || [])];
          T.list.filter((_, i) => picked[i]).forEach(({ it, q }) => {
            if (rows.length >= ROWDEFS[auto].max || rows.some((x) => x.name === it.name)) return;
            rows.push({ name: it.name, size: `${it.pyeong ? String(it.pyeong).replace(/평$/, "") : AT.toPyeong(it.g)}`, price: q ? `${AT.eok(q.s)}/${AT.eok(q.r)}` : "" });
          });
          await saveSec(r, k, { [f]: rows });
        } else {
          const rows = tab === "trk" ? T.rows.filter((_, i) => picked[i]) : T.rows;
          if (!rows.length) return toast("고른 줄이 없어요", true);
          const it = { kind: "table", title: `아틀라스 — ${T.title}`, headers: T.headers, rows, src: T.src, at: Date.now() };
          await saveSec(r, k, { items: [...s.items, it] });
        }
        S.atTab = tab; setActive(r.id); S.rpSec = k; closeModal(); toast(`🧺 ${slidePath(r, k)} 에 담았어요`); render();
      } catch (e) { toast("담기 실패: " + (e.code || e.message), true); }
    };
  };
  $("sheet").querySelectorAll("[data-attab]").forEach((b) => b.onclick = () => {
    tab = b.dataset.attab; sel = null; picked = null; onlyHere = tab !== "yard";
    $("sheet").querySelectorAll("[data-attab]").forEach((x) => x.classList.toggle("on", x === b)); draw();
  });
  $("at-reload").onclick = async () => { $("at-body").innerHTML = `<div class="empty small-empty">다시 읽는 중…</div>`; await atlasData(true); draw(); };
  onlyHere = tab !== "yard";
  draw().catch((e) => { $("at-body").innerHTML = `<div class="empty small-empty">읽기 실패: ${esc(e.message)}</div>`; });
}

// 📷 내보내기 전 그림 붙이기 — 그림은 저장하지 않고 이 창을 닫거나 새로고침하면 사라져요
S.pics = {};
const zoneKey = (z) => z.id || z.name;
function picSlots(r) {
  const toc = tocOf(r), nums = chapNums(toc), need = [], opt = [];
  toc.forEach((ch) => ch.slides.forEach((sl) => {
    const path = slidePath(r, sl.id), a = flagsOf(sl).auto;
    if (sl.blank) need.push({ key: "sl:" + sl.id, label: `⬜ ${path}` });
    else if (a === "zones") { if (zonesOf(r).length) need.push({ key: "zmap", label: `🧭 ${path} — 생활권 지도` }); }
    else if (a === "sisemap") zonesOf(r).forEach((z) => need.push({ key: "sise:" + zoneKey(z), label: `🗺 ${path} — ${z.name}` }));
    else opt.push({ key: "sl:" + sl.id, label: path, ch: chapLabel(ch, nums) });
  }));
  return { need, opt };
}
async function readPic(file) {
  const url = await new Promise((ok, bad) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = bad; fr.readAsDataURL(file); });
  const img = await new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => bad(new Error("그림을 읽지 못했어요")); im.src = url; });
  let w = img.naturalWidth, h = img.naturalHeight, data = url;
  const MAX = 2400;
  if (w > MAX || h > MAX || url.length > 3e6) {   // 너무 크면 줄여서 PPT를 가볍게
    const k = Math.min(1, MAX / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, w, h); cx.drawImage(img, 0, 0, w, h);
    data = cv.toDataURL("image/jpeg", 0.88);
  }
  return { data, w, h };
}
function openPicPicker(r) {
  const pics = (S.pics[r.id] = S.pics[r.id] || {});
  const { need, opt } = picSlots(r);
  let active = (need[0] || opt[0] || {}).key;
  const slot = (x) => `<div class="pslot ${pics[x.key] ? "has" : ""} ${x.key === active ? "on" : ""}" tabindex="0" data-pk="${esc(x.key)}">
      <div class="pl">${esc(x.label)}</div>
      ${pics[x.key] ? `<img src="${pics[x.key].data}" alt=""><button class="btn btn-small danger" data-prm="${esc(x.key)}">✕</button>` : `<div class="ph"><span>누르고 <b>Ctrl+V</b> · 끌어놓기<br>또는 <u data-pf="${esc(x.key)}">파일 고르기</u></span></div>`}</div>`;
  const draw = () => {
    const n = Object.keys(pics).length;
    $("pic-body").innerHTML = `${need.length ? `<div class="lbl0">📍 그림 자리 (비워 두면 점선 틀로 나가요)</div><div class="pgrid">${need.map(slot).join("")}</div>` : ""}
      <details ${opt.some((x) => pics[x.key]) ? "open" : ""}><summary class="lbl0">➕ 다른 슬라이드에도 그림 넣기 (선택)</summary>
        <p class="muted small">비어 있는 슬라이드는 그림으로 채우고, 글이 있는 슬라이드는 바로 뒤에 그림 한 장이 더 붙어요.</p>
        <div class="pgrid">${opt.map(slot).join("")}</div></details>`;
    $("pic-n").textContent = n ? `그림 ${n}장` : "그림 없음";
    const body = $("pic-body");
    body.querySelectorAll("[data-pk]").forEach((el) => {
      el.onclick = (e) => { if (e.target.closest("[data-prm],[data-pf]")) return; active = el.dataset.pk; body.querySelectorAll(".pslot").forEach((x) => x.classList.toggle("on", x === el)); el.focus(); };
      el.ondragover = (e) => { e.preventDefault(); el.classList.add("drag"); };
      el.ondragleave = () => el.classList.remove("drag");
      el.ondrop = (e) => { e.preventDefault(); el.classList.remove("drag"); const f = [...(e.dataTransfer.files || [])].find((x) => x.type.startsWith("image/")); if (f) put(el.dataset.pk, f); };
    });
    body.querySelectorAll("[data-prm]").forEach((b) => b.onclick = () => { delete pics[b.dataset.prm]; draw(); });
    body.querySelectorAll("[data-pf]").forEach((u) => u.onclick = () => { active = u.dataset.pf; $("pic-file").click(); });
  };
  const put = async (key, file) => {
    try { pics[key] = await readPic(file); active = key; draw(); toast("📷 그림을 넣었어요"); }
    catch (e) { toast(e.message, true); }
  };
  openModal(`<div class="sheet-h">📷 그림 붙이고 PPT 만들기<button class="x" data-close>✕</button></div>
    <p class="muted small">시세지도·생활권 지도 캡처를 붙이면 PPT 점선 자리에 바로 들어가요. 그림은 <b>저장되지 않아요</b> (무료 유지). 새로고침하면 사라져요.</p>
    <div id="pic-body" class="pic-body"></div>
    <input type="file" id="pic-file" accept="image/*" hidden>
    <div class="sheet-f"><span class="muted small" id="pic-n"></span><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="pic-go">⬇ PPT 만들기</button></div>`);
  draw();
  $("pic-file").onchange = (e) => { const f = e.target.files[0]; if (f && active) put(active, f); e.target.value = ""; };
  const onPaste = (e) => {
    if ($("modal").classList.contains("hidden") || !$("pic-body")) { document.removeEventListener("paste", onPaste); return; }
    const f = [...(e.clipboardData?.items || [])].find((it) => it.type.startsWith("image/"))?.getAsFile();
    if (!f) return toast("복사된 그림이 없어요. 캡처(Win+Shift+S) 후 다시 붙여 주세요", true);
    if (!active) return toast("먼저 그림 넣을 칸을 눌러 주세요", true);
    e.preventDefault(); put(active, f);
  };
  document.addEventListener("paste", onPaste);
  $("pic-go").onclick = async () => { document.removeEventListener("paste", onPaste); closeModal(); await exportPPT(r, pics); };
}
async function exportPPT(r, pics = {}) {
  const btn = $("rp-ppt"); if (btn) { btn.disabled = true; btn.textContent = "만드는 중…"; }
  try {
    const ta = $("rp-text");
    if (ta && ta.value !== repSec(r, S.rpSec).text) await saveSec(r, S.rpSec, { text: ta.value });
    await loadPPT();
    const P = new window.PptxGenJS();
    const { region } = buildPPT(r, P, pics);
    const name = `${region || r.title}_${(r.ym || "").replace("-", "")}`.replace(/[^\w가-힣 _.-]/g, "").replace(/\s+/g, "_");
    await P.writeFile({ fileName: `${name}.pptx` });
    const cs = conclSlide(r), concl = cs ? repSec(r, cs.id).text : "";
    if (concl.trim()) await conclusionToThought(r, concl, false);
    toast(`⬇ ${name}.pptx 만들었어요${concl.trim() ? " (결론은 생각정리에도 저장)" : ""}`);
  } catch (e) { toast("PPT 만들기 실패: " + e.message, true); }
  finally { if (btn) { btn.disabled = false; btn.textContent = "⬇ PPT로 내보내기"; } }
}

// 자동 자료 → 🧺 담기용 묶음
function snapFor(kind) {
  if (kind === "pop" && S.popSnap) return { kind: "snap", ...S.popSnap };
  if (kind === "supply" && S.supSnap) return { kind: "snap", ...S.supSnap };
  if (kind === "env" && S.envSummary) return { kind: "snap", title: `환경 — ${S.envSummary.apt}`, text: S.envSummary.text, src: "카카오 장소 검색 · 건강보험심사평가원" };
  if (kind === "traffic" && S.tr && S.tr.res) {
    const a = S.tr.apt, km = haversine(a.lat, a.lng, GANGNAM.lat, GANGNAM.lng);
    return { kind: "snap", title: `교통 — ${a.name}`, text: `${a.name} → 강남역 대중교통 ${S.tr.res.min}분 (환승 ${S.tr.res.tr ?? "?"}회, ${S.tr.res.parts.join("→")}) · 직선 ${kmTxt(km)}`, src: "카카오 대중교통 길찾기" };
  }
  if (kind === "school" && S.schoolSnap) return { kind: "table", ...S.schoolSnap };
  return null;
}

// ───────── 검색 입력 ─────────
let qTimer;
$("q").addEventListener("input", (e) => {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => { S.q = e.target.value; render(); window.scrollTo(0, 0); }, 180);
});
$("q").addEventListener("keydown", (e) => { if (e.key === "Escape") clearSearch(); });
function clearSearch() { S.q = ""; S.qType = ""; $("q").value = ""; render(); }
document.addEventListener("keydown", (e) => {
  const tag = (e.target.tagName || "").toLowerCase();
  if (e.key === "/" && !["input", "textarea", "select"].includes(tag) && $("modal").classList.contains("hidden")) { e.preventDefault(); $("q").focus(); }
  if (e.key === "Escape" && !$("modal").classList.contains("hidden")) closeModal();
});

// ───────── 창·알림 ─────────
function openModal(html) {
  $("sheet").innerHTML = html;
  $("modal").classList.remove("hidden");
  $("sheet").querySelectorAll("[data-close]").forEach((b) => b.onclick = closeModal);
}
function closeModal() { $("modal").classList.add("hidden"); $("sheet").innerHTML = ""; }
$("modal").addEventListener("mousedown", (e) => { if (e.target === $("modal")) closeModal(); });

$("btn-user").onclick = (e) => { e.stopPropagation(); $("user-pop").classList.toggle("hidden"); };
document.addEventListener("click", () => $("user-pop").classList.add("hidden"));

let tTimer;
function toast(msg, bad) {
  const t = $("toast");
  t.textContent = msg; t.className = "toast" + (bad ? " bad" : "");
  clearTimeout(tTimer); tTimer = setTimeout(() => t.classList.add("hidden"), 2600);
}
