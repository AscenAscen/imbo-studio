import { CONFIG_OK, OWNER, auth, db, A, F } from "./fb.js";
import { REGIONS, SIDOS, regionLabel } from "./regions.js";
import { parseQuery, matchCard, snippet, highlight, esc } from "./search.js";
import * as B from "./backup.js";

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

  window.onhashchange = render;
  if (!location.hash) location.hash = "#/home";
  render();
}

async function loadSettings() {
  try {
    const [syn, cri] = await Promise.all([
      F.getDoc(F.doc(db, "imbo_settings", "synonyms")),
      F.getDoc(F.doc(db, "imbo_settings", "criteria"))
    ]);
    S.synonyms = syn.exists() ? JSON.parse(syn.data().json || "[]") : [];
    S.criteria = cri.exists() ? cri.data() : {};
  } catch (e) { /* 처음엔 없을 수 있음 */ }
}

// 주인 접속 시: 휴지통 30일 정리 + 하루 한 번 자동 백업 + 급감 경고
async function maintenance() {
  try {
    const limit = Date.now() - TRASH_DAYS * 86400000;
    const old = [...S.cards.values()].filter((c) => c.deleted && (c.deletedAt || 0) < limit);
    for (const c of old) await F.deleteDoc(F.doc(db, "imbo_cards", c.id));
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
  const key = searching ? "" : (p ? `${v}/${p}` : v);
  document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("on", a.dataset.v === key));
  $("regionbar").classList.toggle("hidden", searching || v !== "loc");
  renderBanner();

  let html;
  if (searching) html = viewSearch();
  else if (v === "loc" && LOC[p]) html = viewLoc(p);
  else if (v === "type") html = viewType(p);
  else if (v === "untagged") html = viewUntagged();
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
    (c.locs || []).map((k) => LOC[k]?.n).join(" "), regionLabel(c.region)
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

function chips(c) {
  const out = [badges(c)];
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
    const base = c.body || (firstAns ? `💬 ${firstAns.text}` : "");
    const sn = terms ? snippet(base + " " + searchText(c), terms) : esc(String(base).slice(0, 120));
    return `<div class="item" data-id="${c.id}">
      <div class="ic" title="${t[1]}">${t[0]}</div>
      <div class="main">
        <div class="ttl">${title}</div>
        ${sn && (c.title || terms) ? `<div class="sn">${sn}</div>` : ""}
        <div class="meta">${chips(c)}</div>
      </div>
      <div class="side">${c.private ? "🔒 " : ""}${fmtDate(c.updatedAt || c.createdAt)}</div>
    </div>`;
  }).join("")}</div>`;
}
const byRecent = (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);

function regionOK(c) {
  if (!S.region) return true;
  if (c.region === S.region) return true;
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
  return `
    <div class="head"><h2>${L.i} ${L.n}</h2>
      ${isOwner() ? `<button class="btn btn-small" data-new="memo" data-loc="${k}">+ 이 탭에 카드 추가</button>` : ""}</div>
    <div class="panel crit">
      <div class="crit-h">📌 내 판단 기준 ${isOwner() ? `<button class="btn btn-small" id="crit-edit" data-k="${k}">✏ 수정</button>` : ""}</div>
      <div class="crit-b">${cri ? esc(cri).replace(/\n/g, "<br>") : `<span class="muted">강의에서 배운 ${L.n} 판단 기준을 적어 두세요. 임보 쓸 때 바로 보고 적용해요.</span>`}</div>
    </div>
    <div class="note">🔗 ${L.n} 자동 자료(${autoNote(k)})는 다음 단계에서 이 자리에 들어와요.</div>
    <h3 class="h">${L.n} 카드 <span class="muted">${cards.length}개${S.region ? " · " + esc(regionLabel(S.region)) : ""}</span></h3>
    ${listHTML(cards, null, "이 탭에 붙은 카드가 없어요.")}`;
}
function autoNote(k) {
  return { pop: "인구 막대그래프", job: "엑셀 업로드·표 보기", traffic: "강남역까지 시간", school: "중학교 학업성취도", env: "대형마트·종합병원·스타벅스 지도", supply: "공급 물량", hojae: "단계 보드·타임라인·지도·뉴스" }[k];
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

function viewReport() {
  return `<div class="head"><h2>📝 임보작성</h2></div>
    <div class="empty">임보 작성 화면은 마지막 단계(6단계)에서 만들어요.<br>그때까지 카드를 차곡차곡 모아 주세요.</div>`;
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
  if (!hits.length) body = `<div class="empty">"${esc(S.q)}" 검색 결과가 없어요.<br><span class="muted">설정 → 동의어 사전에 비슷한 말을 넣어 두면 더 잘 찾아요.</span></div>`;
  else for (const t of order) {
    const g = hits.filter((x) => x.c.type === t).map((x) => x.c);
    if (g.length) body += `<h3 class="h">${TYPES[t][0]} ${TYPES[t][1]} <span class="muted">${g.length}</span></h3>${listHTML(g, terms)}`;
  }
  return `<div class="head"><h2>🔍 "${esc(S.q)}" <span class="muted">${hits.length}건</span></h2>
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

    <div class="panel"><h3>🗂 정리</h3>
      <div class="row wrap"><a class="btn" href="#/trash">🗑 휴지통 (${allCards().filter((c) => c.deleted).length})</a>
        <a class="btn" href="#/untagged">🏷 꼬리표 없는 카드 (${liveCards().filter(isUntagged).length})</a></div>
    </div>`;
}

// ───────── 이벤트 연결 ─────────
function bindContent() {
  const c = $("content");
  c.querySelectorAll(".item[data-id]").forEach((el) => el.onclick = () => openCard(S.cards.get(el.dataset.id)));
  c.querySelectorAll("[data-new]").forEach((b) => b.onclick = () => openCard(null, { type: b.dataset.new, locs: b.dataset.loc ? [b.dataset.loc] : [], region: b.dataset.loc && S.region ? S.region : "" }));
  c.querySelectorAll("[data-qt]").forEach((b) => b.onclick = () => { S.qType = b.dataset.qt; render(); });
  c.querySelectorAll("[data-restore]").forEach((b) => b.onclick = () => updateCard(b.dataset.restore, { deleted: false, deletedAt: null }, "되살렸어요"));
  c.querySelectorAll("[data-purge]").forEach((b) => b.onclick = async () => {
    if (!confirm("완전히 삭제할까요? 되돌릴 수 없어요.")) return;
    await F.deleteDoc(F.doc(db, "imbo_cards", b.dataset.purge)); toast("완전히 삭제했어요");
  });
  c.querySelectorAll("tr.qrow").forEach((el) => el.onclick = () => openCard(S.cards.get(el.dataset.id)));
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
      ${card ? `<button class="btn danger" id="c-del">🗑 휴지통으로</button>` : ""}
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
