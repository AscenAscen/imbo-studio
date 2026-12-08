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

// ───────── 상태 ─────────
const S = {
  user: null, role: null,
  cards: new Map(),
  synonyms: [], criteria: {},
  region: localStorage.getItem("imbo.region") || "",
  incAll: localStorage.getItem("imbo.incAll") !== "0",
  q: "", qType: "",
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
function chips(c) {
  const out = [];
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
    const sn = terms ? snippet(c.body, terms) : esc(String(c.body || "").slice(0, 120));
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
  const isQ = p === "question";
  const types = isQ ? ["question", "lecture"] : ["thought"];
  const cards = liveCards().filter((c) => types.includes(c.type)).sort(byRecent);
  const btns = isOwner() ? (isQ
    ? `<button class="btn btn-small" data-new="question">+ 질문</button><button class="btn btn-small" data-new="lecture">+ 강의메모</button>`
    : `<button class="btn btn-small" data-new="thought">+ 생각</button>`) : "";
  return `
    <div class="head"><h2>${isQ ? "❓ 질문·강의정리" : "💭 생각정리"}</h2><div class="btns">${btns}</div></div>
    <div class="note">답변 여러 개·미해결 보기·생각 바뀜 기록 같은 전용 칸은 2단계에서 추가돼요.</div>
    ${listHTML(cards, null, isQ ? "아직 질문이나 강의메모가 없어요." : "아직 생각 카드가 없어요.")}`;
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
    .map((c) => ({ c, s: matchCard(c, terms, [(c.locs || []).map((k) => LOC[k]?.n).join(" "), regionLabel(c.region)].join(" ")) }))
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
  if (!isOwner()) {
    if (!card) return;
    const t = TYPES[card.type] || TYPES.memo;
    openModal(`<div class="sheet-h">${t[0]} ${t[1]}<button class="x" data-close>✕</button></div>
      <h3>${esc(cardTitle(card))}</h3>
      <div class="readbody">${esc(card.body || "").replace(/\n/g, "<br>")}</div>
      <div class="meta">${chips(card)}</div>
      <p class="muted">${new Date(card.updatedAt || card.createdAt).toLocaleString("ko-KR")}</p>`);
    return;
  }
  const c = card || { type: "memo", title: "", body: "", locs: [], region: "", free: [], private: false, ...preset };
  const typeOpts = EDITABLE_TYPES.includes(c.type) ? EDITABLE_TYPES : [c.type, ...EDITABLE_TYPES];
  openModal(`
    <div class="sheet-h">${card ? "카드 고치기" : "새 카드"}<button class="x" data-close>✕</button></div>
    <div class="types">${typeOpts.map((t) => `<label class="pill ${c.type === t ? "on" : ""}"><input type="radio" name="ctype" value="${t}" ${c.type === t ? "checked" : ""} hidden>${TYPES[t][0]} ${TYPES[t][1]}</label>`).join("")}</div>
    <input id="c-title" class="inp" placeholder="제목 (비워 두면 내용 첫 줄)" value="${esc(c.title)}">
    <textarea id="c-body" class="inp" rows="8" placeholder="내용">${esc(c.body)}</textarea>
    <div class="lbl">입지</div>
    <div class="locs">${LOCS.map(([k, n, i]) => `<label class="pill ${(c.locs || []).includes(k) ? "on" : ""}"><input type="checkbox" value="${k}" ${(c.locs || []).includes(k) ? "checked" : ""} hidden>${i} ${n}</label>`).join("")}</div>
    <div class="grid2">
      <div><div class="lbl">지역</div><select id="c-region" class="inp"></select></div>
      <div><div class="lbl">자유 꼬리표 <span class="muted">(쉼표로 구분)</span></div><input id="c-free" class="inp" placeholder="예: 리모델링, 1기신도시" value="${esc((c.free || []).join(", "))}"></div>
    </div>
    <label class="chk lockrow"><input type="checkbox" id="c-private" ${c.private ? "checked" : ""}> 🔒 나만 보기 <span class="muted">(허용한 사람에게 안 보여요)</span></label>
    <div class="sheet-f">
      ${card ? `<button class="btn danger" id="c-del">🗑 휴지통으로</button>` : ""}
      <span class="spacer"></span>
      <button class="btn" data-close>취소</button>
      <button class="btn btn-gold-s" id="c-save">저장</button>
    </div>
    ${card ? `<p class="muted small">만든 날 ${new Date(c.createdAt).toLocaleString("ko-KR")} · 고친 날 ${new Date(c.updatedAt).toLocaleString("ko-KR")}</p>` : ""}`);
  buildRegionSelect($("c-region"), c.region, false);
  const sheet = $("sheet");
  sheet.querySelectorAll(".types input, .locs input").forEach((inp) => inp.onchange = () => {
    if (inp.type === "radio") sheet.querySelectorAll(".types .pill").forEach((p) => p.classList.toggle("on", p.querySelector("input").checked));
    else inp.parentElement.classList.toggle("on", inp.checked);
  });
  const doSave = async () => {
    const data = {
      type: sheet.querySelector(".types input:checked").value,
      title: $("c-title").value.trim(),
      body: $("c-body").value.trim(),
      locs: [...sheet.querySelectorAll(".locs input:checked")].map((x) => x.value),
      region: $("c-region").value,
      free: $("c-free").value.split(",").map((x) => x.trim().replace(/^#/, "")).filter(Boolean),
      private: $("c-private").checked
    };
    if (!data.title && !data.body) { toast("제목이나 내용을 적어 주세요", true); return; }
    if (await saveCard(card && card.id, data)) { closeModal(); toast("저장했어요"); }
  };
  $("c-save").onclick = doSave;
  $("c-body").onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) doSave(); };
  const del = $("c-del");
  if (del) del.onclick = async () => { await updateCard(card.id, { deleted: true, deletedAt: Date.now() }, "휴지통으로 옮겼어요 (30일 보관)"); closeModal(); };
  setTimeout(() => (card ? $("c-body") : $("c-title")).focus(), 50);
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
