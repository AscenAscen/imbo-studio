// 카드 — 목록 모양 · 새로 쓰기/고치기 · ⚡ 빠른 메모 · 📌 판단 기준
import { db, F } from "./fb.js";
import { REGIONS, SIDOS, regionLabel, kinCodes } from "./regions.js";
import { parseQuery, matchCard, snippet, highlight, esc } from "./search.js";
import { todayKST } from "./backup.js";
import { $, S, UI, LS, isOwner, liveCards, clone, LOCS, LOC, TYPES, EDITABLE_TYPES, COURSES, SOURCES, HKINDS, cardTitle, fmtDate, isStale,
  openModal, byRecent, ytBody, ytTimes, closeModal, askClose, toast, errText, commit, savedMsg, busy, markDirty, drafts, draftBar, onDiscard, forget } from "./core.js";
import { defaultSec, activeRep, LOC_OF_SLIDE } from "./report.js";
import { hojaeChip } from "./hojae.js";
import { whereAmI } from "./kakao.js";

export function regionSelect(sel, value, withAllOption) {
  const groups = SIDOS.map((sd) => {
    const opts = REGIONS.filter((r) => r[1] === sd).map((r) => `<option value="${r[0]}">${esc(r[2])}</option>`).join("");
    return `<optgroup label="${esc(sd)}">${opts}</optgroup>`;
  }).join("");
  const extra = value && value !== "ALL" && !REGIONS.some((r) => r[0] === value) ? `<option value="${esc(value)}">${esc(regionLabel(value))}</option>` : "";
  sel.innerHTML = (withAllOption ? `<option value="">전체 지역</option>` : `<option value="">지역 미지정</option><option value="ALL">지역 무관</option>`) + extra + groups;
  sel.value = value || "";
}

// ───────── 목록 ─────────
// 검색에 함께 넣을 글 (답변, 강의 정보, 이전 생각, 입지·지역 이름)
export function searchText(c) {
  return [
    (c.answers || []).map((a) => `${a.who || ""} ${a.source || ""} ${a.text || ""}`).join(" "),
    c.gist || "", c.press || "", (c.kws || []).join(" "), c.lecture || "", c.course || "", c.teacher || "", c.round ? `${c.round}강` : "",
    (c.history || []).map((h) => h.body).join(" "),
    (c.locs || []).map((k) => LOC[k]?.n).join(" "), regionLabel(c.region),
    c.type === "hojae" ? [c.stage, c.apts, c.newsKw, c.planNow, HKINDS[c.kind]?.[1], (c.regions || []).map(regionLabel).join(" "), (c.sources || []).map((x) => x.title).join(" ")].join(" ") : ""
  ].join(" ");
}
export function whoOf(c) {
  if (c.type === "lecture") return [c.course, c.round ? `${c.round}강` : "", c.teacher].filter(Boolean).join(" · ");
  return [...new Set((c.answers || []).map((a) => a.who).filter(Boolean))].join(", ") || "—";
}
export const isOpenQ = (c) => c.type === "question" && c.status !== "done";
// 강의노트에서 나온 질문: 이어 둔 것 · 같은 영상에서 적은 것 · 관련 강의 이름이 같은 것
export const questionsOf = (c) => liveCards().filter((q) => q.type === "question" && (q.lec ? q.lec === c.id : (c.yt && q.yt === c.yt) || (q.lecture && [cardTitle(c), c.title].includes(q.lecture.trim())))).sort(byRecent);
const lecs = () => liveCards().filter((c) => c.type === "lecture").sort(byRecent);
export const isUntagged = (c) => !(c.locs || []).length && !c.region && !(c.free || []).length && c.type !== "scrap";
// 고른 지역에 걸리는 카드인지 (시 전체·옛 구로 적힌 것도 포함)
export function inRegion(c, code = S.region) {
  const kin = kinCodes(code);
  return kin.includes(c.region) || (c.regions || []).some((r) => kin.includes(r));
}
UI.inRegion = inRegion;
export const regionOK = (c) => !S.region || inRegion(c) || (S.incAll && c.region === "ALL");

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
  const label = esc(c.baseDate.replace("-", "."));
  return isStale(c.baseDate) ? `<span class="chip stale">🕰 기준 ${label} (1년 넘음)</span>` : `<span class="chip">기준 ${label}</span>`;
}
export function chips(c) {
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
export function listHTML(cards, terms, emptyMsg) {
  if (!cards.length) return `<div class="empty">${emptyMsg || "아직 카드가 없어요."}</div>`;
  return `<div class="list">${cards.map((c) => {
    const t = TYPES[c.type] || TYPES.memo;
    const title = terms ? highlight(cardTitle(c), terms) : esc(cardTitle(c));
    const firstAns = (c.answers || []).find((a) => a.text);
    const base = (c.type === "scrap" ? [c.gist, c.body].filter(Boolean).join(" · ") || c.press : ytBody(c)) || (firstAns ? `💬 ${firstAns.text}` : "") || (c.type === "excel" ? `${c.fileName || ""} · 시트 ${(c.sheets || []).length}개` : "");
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

// ───────── 저장 ─────────
const cardRef = (id) => F.doc(db, "imbo_cards", id);
// card: 고칠 카드(새 카드는 null), seen: 이 카드를 읽은 시각 — 그 뒤 다른 기기에서 고쳤으면 물어봄
// 돌려주는 값: "server" | "local"(인터넷이 끊겨 기기에만 저장) | false(저장 안 함)
export async function saveCard(card, data, seen = card ? card.updatedAt : 0) {
  const now = Date.now();
  try {
    if (!card) {
      const ref = F.doc(F.collection(db, "imbo_cards"));
      return await commit(() => F.setDoc(ref, { ...data, private: !!data.private, deleted: false, deletedAt: null, createdAt: now, updatedAt: now }));
    }
    const cur = S.cards.get(card.id);
    if (cur && (cur.updatedAt || 0) > (seen || 0) && !confirm("이 카드를 연 뒤에 다른 기기나 창에서 고친 내용이 있어요.\n지금 적은 내용으로 덮어쓸까요?")) return false;
    return await commit(() => F.updateDoc(cardRef(card.id), { ...data, updatedAt: now }));
  } catch (e) { toast("저장 실패: " + errText(e), true); return false; }
}
export async function updateCard(id, patch, msg) {
  try { const how = await commit(() => F.updateDoc(cardRef(id), patch)); if (msg) toast(savedMsg(how, msg)); return how; }
  catch (e) { toast("실패: " + errText(e), true); return false; }
}

// ───────── 카드 열기 (주인 = 고치기 / 보기만 = 읽기) ─────────
export function openCard(card, preset = {}, draft = null) {
  if (card && card.type === "excel") { location.hash = "#/excel/" + card.id; return; }
  if ((card && card.type === "hojae") || (!card && preset.type === "hojae")) return UI.openHojae(card, preset);
  if (!isOwner()) { if (card) openRead(card); return; }
  if ((card && card.type === "scrap") || (!card && preset.type === "scrap")) return UI.openScrap(card, preset);
  const c = card ? clone(card) : {
    type: "memo", title: "", body: "", locs: [], region: "", free: [], private: false,
    answers: [], status: "open", star: false, lecture: "", course: "", teacher: "", round: "",
    links: [], history: [], ...preset
  };
  // 빠른 메모로 적은 질문은 제목이 비어 있음 → 첫 줄을 질문으로 올려서 답을 바로 저장할 수 있게
  if (c.type === "question" && !c.title && c.body) { const [a, ...b] = c.body.split("\n"); c.title = a.trim(); c.body = b.join("\n").trim(); }
  Object.assign(c, draft || {});
  c.answers = c.answers || []; c.links = c.links || []; c.history = c.history || [];
  if (!card && c.type === "question" && !c.answers.length) c.answers.push({ who: "", source: SOURCES[0], text: "" });
  const DKEY = "card:" + (card ? card.id : "new-" + c.type);
  const typeOpts = EDITABLE_TYPES.includes(c.type) ? EDITABLE_TYPES : [c.type, ...EDITABLE_TYPES];
  const whos = [...new Set(["나", ...liveCards().flatMap((x) => (x.answers || []).map((a) => a.who)).filter(Boolean)])];
  const teachers = [...new Set(liveCards().map((x) => x.teacher).filter(Boolean))];
  const thoughtsFrom = card ? liveCards().filter((x) => x.type === "thought" && (x.links || []).includes(card.id)) : [];

  openModal(`
    <div class="sheet-h">${card ? "카드 고치기" : "새 카드"}<button class="x" data-close>✕</button></div>
    <div id="c-draft"></div>
    <div class="types">${typeOpts.map((t) => `<label class="pill ${c.type === t ? "on" : ""}"><input type="radio" name="ctype" value="${t}" ${c.type === t ? "checked" : ""} hidden>${(TYPES[t] || TYPES.memo).join(" ")}</label>`).join("")}</div>

    <div class="sec" data-for="lecture"><div class="grid3">
      <div><div class="lbl">과정</div><select id="c-course" class="inp"><option value="">선택</option>${[...new Set([...COURSES, c.course].filter(Boolean))].map((x) => `<option ${c.course === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></div>
      <div><div class="lbl">차수</div><input id="c-round" class="inp" inputmode="numeric" placeholder="예: 3" value="${esc(c.round)}"></div>
      <div><div class="lbl">강사(튜터)</div><input id="c-teacher" class="inp" list="teacher-list" value="${esc(c.teacher)}"><datalist id="teacher-list">${teachers.map((t) => `<option value="${esc(t)}">`).join("")}</datalist></div>
    </div></div>

    <div class="lbl" id="l-title">제목</div>
    <input id="c-title" class="inp" value="${esc(c.title)}">
    <div id="similar" class="similar hidden"></div>
    <div class="lbl" id="l-body">내용</div>
    <textarea id="c-body" class="inp" rows="6">${esc(c.body)}</textarea>
    ${card && card.yt ? `<div class="linkchips" id="c-times"></div>` : ""}
    ${card ? `<div class="sec" data-for="lecture"><div class="lbl">❓ 이 강의에서 나온 질문</div><div class="linkchips">${questionsOf(card).map((q) => `<button class="chip lnkc" data-goq="${q.id}">${isOpenQ(q) ? "❓" : "✅"} ${esc(cardTitle(q))}</button>`).join("") || `<span class="muted small">아직 없어요.</span>`}</div><button class="btn btn-small mt" id="c-newq">＋ 이 강의에서 질문 추가</button></div>` : ""}

    <div class="sec" data-for="question">
      <div class="lbl">답변 <span class="muted">(튜터 답변, 조원 의견, 내가 찾은 답 — 여러 개 가능)</span></div>
      <div id="answers"></div>
      <button class="btn btn-small" id="ans-add">+ 답변 추가</button>
      <datalist id="who-list">${whos.map((w) => `<option value="${esc(w)}">`).join("")}</datalist>
      <div class="grid2 mt">
        <div><div class="lbl">관련 강의</div><input id="c-lecture" class="inp" list="lec-list" placeholder="강의노트 고르기 또는 직접 적기" value="${esc(c.lecture)}"><datalist id="lec-list">${lecs().slice(0, 200).map((x) => `<option value="${esc(cardTitle(x))}">`).join("")}</datalist><div id="lec-go"></div></div>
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
      ${card ? `<button class="btn danger" id="c-del">🗑</button><button class="btn" id="c-bask">🧺 담기</button>${card.yt ? `<button class="btn" id="c-yt">▶ 영상</button>` : ""}` : ""}
      <span class="spacer"></span>
      <button class="btn" data-close>취소</button>
      <button class="btn btn-gold-s" id="c-save">저장</button>
    </div>
    ${card ? `<p class="muted small">만든 날 ${new Date(c.createdAt).toLocaleString("ko-KR")} · 고친 날 ${new Date(c.updatedAt).toLocaleString("ko-KR")}</p>` : ""}`, { guard: true });

  regionSelect($("c-region"), c.region, false);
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
          <select class="inp a-src">${[...new Set([...SOURCES, a.source].filter(Boolean))].map((s) => `<option ${a.source === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>
          <button class="x a-del" data-i="${i}" title="이 답변 지우기">✕</button>
        </div>
        <textarea class="inp a-text" rows="3" placeholder="답변 내용">${esc(a.text)}</textarea>
      </div>`).join("") || `<div class="muted small">아직 답변이 없어요.</div>`;
    $("answers").querySelectorAll(".a-del").forEach((b) => b.onclick = () => {
      syncAns(); const i = +b.dataset.i;
      if (ans[i].text && !confirm("이 답변을 지울까요?")) return;
      ans.splice(i, 1); drawAns(); keep();
    });
  };
  drawAns();
  $("ans-add").onclick = () => { syncAns(); ans.push({ who: "", source: SOURCES[0], text: "" }); drawAns(); sheet.querySelectorAll(".a-who")[ans.length - 1].focus(); };

  // 비슷한 질문 알림
  function checkSimilar() {
    const box = $("similar"); if (!box) return;
    const title = $("c-title").value.trim();
    if (curType() !== "question" || title.length < 4) { box.classList.add("hidden"); return; }
    const hits = liveCards()
      .filter((x) => x.type === "question" && (!card || x.id !== card.id))
      .map((x) => ({ x, s: similarity(title, x.title || cardTitle(x)) }))
      .filter((h) => h.s >= 0.4).sort((a, b) => b.s - a.s).slice(0, 2);
    if (!hits.length) { box.classList.add("hidden"); return; }
    box.classList.remove("hidden");
    box.innerHTML = `⚠ 비슷한 질문이 있어요` + hits.map(({ x }) => {
      const a = (x.answers || []).find((y) => y.text);
      return `<div class="sim"><b>${esc(cardTitle(x))}</b> <span class="muted">${fmtDate(x.createdAt)} · ${x.status === "done" ? "✅ 해결" : "❓ 미해결"}</span>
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
    $("links").querySelectorAll("[data-un]").forEach((b) => b.onclick = () => { links.splice(links.indexOf(b.dataset.un), 1); drawLinks(); keep(); });
  };
  drawLinks();
  $("link-q").oninput = () => {
    const v = $("link-q").value.trim();
    if (!v) { $("link-sug").innerHTML = ""; return; }
    const terms = parseQuery(v, S.synonyms);
    const qs = liveCards().filter((x) => x.type === "question" && !links.includes(x.id) && matchCard(x, terms, searchText(x)) != null).slice(0, 6);
    $("link-sug").innerHTML = qs.map((x) => `<button class="sug-i" data-link="${x.id}">❓ ${esc(cardTitle(x))}</button>`).join("") || `<div class="muted small">찾는 질문이 없어요.</div>`;
    $("link-sug").querySelectorAll("[data-link]").forEach((b) => b.onclick = () => { links.push(b.dataset.link); $("link-q").value = ""; $("link-sug").innerHTML = ""; drawLinks(); keep(); });
  };

  // 관련 강의 ↔ 강의노트 잇기
  const lecId = () => { const t = $("c-lecture").value.trim(); if (!t) return ""; if (c.lec && t === String(c.lecture || "").trim() && S.cards.has(c.lec)) return c.lec; const m = lecs().find((x) => cardTitle(x) === t || x.title === t) || (card && card.yt && t === c.lecture ? lecs().find((x) => x.yt === card.yt) : null); return m ? m.id : ""; };
  const drawLec = () => { const id = lecId(); $("lec-go").innerHTML = id ? `<button class="chip lnkc" type="button">📖 강의노트 열기</button>` : ""; if (id) $("lec-go").firstChild.onclick = () => { const x = S.cards.get(id); if (askClose()) openCard(x); }; };
  drawLec(); $("c-lecture").addEventListener("input", drawLec);
  sheet.querySelectorAll("[data-goq]").forEach((b) => b.onclick = () => { const x = S.cards.get(b.dataset.goq); if (askClose()) openCard(x); });
  const nq = $("c-newq"); if (nq) nq.onclick = () => { if (askClose()) openCard(null, { type: "question", lecture: cardTitle(card), lec: card.id, locs: [...(card.locs || [])], region: card.region || "" }); };
  const drawTimes = () => { const el = $("c-times"); if (!el) return; el.innerHTML = ytTimes($("c-body").value).map((t) => `<button class="chip lnkc" type="button" data-at="${t.s}">⏱ ${t.at}${t.t ? " " + esc(t.t.slice(0, 18)) : ""}</button>`).join(""); el.querySelectorAll("[data-at]").forEach((b) => b.onclick = () => goVideo(+b.dataset.at)); };
  const goVideo = (sec) => { if (askClose()) UI.openVideo(card.yt, { id: card.yt, t: (card.type === "lecture" ? card.title : card.lecture) || card.title || "유튜브 영상", ch: "", p: 0, d: 0 }, sec); };
  drawTimes(); $("c-body").addEventListener("input", drawTimes);

  applyType();

  // 쓰던 글 보관: 저장하기 전에 창이 꺼져도 다시 열면 이어 쓸 수 있음
  const form = () => {
    syncAns();
    return { type: curType(), title: $("c-title").value.trim(), body: $("c-body").value.trim(),
      locs: [...sheet.querySelectorAll(".locs input:checked")].map((x) => x.value), region: $("c-region").value,
      free: $("c-free").value.split(",").map((x) => x.trim().replace(/^#/, "")).filter(Boolean), star: $("c-star").checked, private: $("c-private").checked,
      answers: clone(ans), lecture: $("c-lecture").value.trim(), lec: lecId(), status: sheet.querySelector(".stat input:checked").value,
      course: $("c-course").value, round: $("c-round").value.trim(), teacher: $("c-teacher").value.trim(), links: [...links] };
  };
  let dt; const keep = () => { markDirty(); clearTimeout(dt); dt = setTimeout(() => { if ($("c-save")) drafts.save(DKEY, form()); }, 500); };
  sheet.oninput = sheet.onchange = keep;
  const quit = () => { clearTimeout(dt); drafts.clear(DKEY); };
  onDiscard(quit);
  if (!draft) { const bar = draftBar(DKEY, (d) => { closeModal(); openCard(card, preset, d); markDirty(); }); if (bar) $("c-draft").append(bar); }

  const doSave = () => busy($("c-save"), "저장 중…", async () => {
    const f = form(), t = f.type;
    const data = { type: t, title: f.title, body: f.body, locs: f.locs, region: f.region, free: f.free, star: f.star, private: f.private };
    if (t === "question") {
      if (!data.title && data.body) { const [a, ...b] = data.body.split("\n"); data.title = a.trim(); data.body = b.join("\n").trim(); }
      if (!data.title) { toast("질문을 적어 주세요", true); $("c-title").focus(); return; }
      data.answers = f.answers.filter((a) => a.text || a.who).map((a) => ({ who: a.who, source: a.source, text: a.text, at: a.at || Date.now() }));
      data.lecture = f.lecture; data.lec = f.lec; data.status = f.status;
    }
    if (t === "lecture") { data.course = f.course; data.round = f.round; data.teacher = f.teacher; }
    if (t === "thought") {
      data.links = f.links;
      if (card && card.type === "thought" && card.body && (card.body !== data.body || (card.title || "") !== data.title)) {
        data.history = [{ title: card.title || "", body: card.body, at: card.updatedAt || card.createdAt }, ...(card.history || [])].slice(0, 50);
      }
    }
    if (!data.title && !data.body) { toast("제목이나 내용을 적어 주세요", true); return; }
    const how = await saveCard(card, data);
    if (how) { quit(); closeModal(); toast(savedMsg(how, data.history ? "저장했어요 (예전 생각도 남겨 뒀어요)" : "저장했어요")); }
  });
  $("c-save").onclick = doSave;
  sheet.querySelectorAll("textarea").forEach((ta) => ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) doSave(); }));
  const del = $("c-del");
  if (del) del.onclick = async () => { if (await updateCard(card.id, { deleted: true, deletedAt: Date.now() }, "휴지통으로 옮겼어요 (30일 보관)")) { quit(); closeModal(); } };
  const yb = $("c-yt"); if (yb) yb.onclick = () => goVideo();
  const bk = $("c-bask");
  if (bk) bk.onclick = () => { closeModal(); UI.openBasket({ kind: "card", id: card.id, title: cardTitle(card) }, defaultSec(card)); };
  setTimeout(() => { const el = card ? $("c-body") : $("c-title"); if (el) el.focus(); }, 50);
}

// 보기만 계정용 읽기 화면
function openRead(card) {
  const t = TYPES[card.type] || TYPES.memo;
  const answers = (card.answers || []).filter((a) => a.text);
  const links = (card.links || []).map((id) => S.cards.get(id)).filter(Boolean);
  openModal(`<div class="sheet-h">${t[0]} ${t[1]}<button class="x" data-close>✕</button></div>
    <h3>${card.star ? "⭐ " : ""}${esc(cardTitle(card))}</h3>
    ${card.type === "lecture" && card.teacher ? `<p class="muted">강사: ${esc(card.teacher)}</p>` : ""}
    ${card.type === "scrap" ? `<p><b>${esc(card.gist || "")}</b></p><p class="muted">${esc(card.press || "")}${/^https?:/i.test(card.url || "") ? ` · <a class="lnk" target="_blank" rel="noopener" href="${esc(card.url)}">기사 보기 ↗</a>` : ""}</p>` : ""}
    ${card.body ? `<div class="readbody">${esc(card.body).replace(/\n/g, "<br>")}</div>` : ""}
    ${card.type === "question" ? `<p>${card.status === "done" ? "✅ 해결" : "❓ 미해결"}${card.lecture ? ` · 관련 강의: ${esc(card.lecture)}` : ""}</p>
      ${answers.map((a) => `<div class="ans read"><div class="muted">💬 ${esc(a.who || "답변")} · ${esc(a.source || "")}</div>${esc(a.text).replace(/\n/g, "<br>")}</div>`).join("")}` : ""}
    ${links.length ? `<div class="lbl">관련 질문</div><div class="linkchips">${links.map((q) => `<span class="chip">❓ ${esc(cardTitle(q))}</span>`).join("")}</div>` : ""}
    ${(card.history || []).length ? `<details class="hist"><summary>↺ 이전 생각 ${card.history.length}개</summary>${card.history.map((h) => `<div class="hitem"><div class="muted">${new Date(h.at).toLocaleString("ko-KR")}</div>${esc(h.body).replace(/\n/g, "<br>")}</div>`).join("")}</details>` : ""}
    <div class="meta">${chips(card)}</div>
    <p class="muted">${new Date(card.updatedAt || card.createdAt).toLocaleString("ko-KR")}</p>`);
}

// ───────── ⚡ 빠른 메모 ─────────
// 보고 있던 탭·지역(임보 화면이면 그 임보의 지역·슬라이드)을 꼬리표로 미리 골라 둠
function here() {
  const { v, p } = UI.route();
  if (S.q.trim()) return { locs: [], region: "" };
  if (v === "loc" && LOC[p]) return { locs: [p], region: S.region };
  if (v === "report") { const r = activeRep(), k = p === "w" ? LOC_OF_SLIDE[S.rpSec] || S.rpSec : ""; return { locs: LOC[k] ? [k] : [], region: (r && r.region) || "" }; }
  return { locs: [], region: "" };
}
// 꼬리표 고르기. st = { locs, region, dong, off } 를 그대로 바꿈. 📍 현재 위치는 한 번 켜면 그날 하루 자동
const GEO = "imbo.here";
let geoMemo = null;
export function tagPicker(box, st) {
  const draw = (msg = "") => {
    const alt = st.region || S.region;
    box.innerHTML = `${LOCS.map(([k, n, i]) => `<button type="button" class="pill sm ${st.locs.includes(k) ? "on" : ""}" data-tl="${k}">${i} ${n}</button>`).join("")}
      ${alt ? `<button type="button" class="pill sm ${st.region ? "on" : ""}" data-tr="${alt}">📍 ${esc(regionLabel(alt))}${st.dong ? " " + esc(st.dong) : ""}</button>` : ""}
      <button type="button" class="pill sm geo ${LS.get(GEO) === todayKST() ? "on2" : ""}" data-tg="1" title="한 번 누르면 오늘 하루는 현재 위치의 구가 자동으로 붙어요">${msg || (LS.get(GEO) === todayKST() ? "🧭 임장 중 (끄기)" : "🧭 현재 위치 붙이기")}</button>`;
    box.querySelectorAll("[data-tl]").forEach((b) => b.onclick = () => { const k = b.dataset.tl; st.locs = st.locs.includes(k) ? st.locs.filter((x) => x !== k) : [...st.locs, k]; draw(); });
    const tr = box.querySelector("[data-tr]"); if (tr) tr.onclick = () => { if (st.region) { st.region = ""; st.dong = ""; } else st.region = tr.dataset.tr; draw(); };
    box.querySelector("[data-tg]").onclick = () => { if (LS.get(GEO) === todayKST()) { LS.del(GEO); if (st.geo) { st.region = ""; st.dong = ""; st.geo = false; } draw(); } else locate(true); };
  };
  const locate = async (byHand) => {
    draw("🧭 위치 찾는 중…");
    try {
      const at = geoMemo && Date.now() - geoMemo.t < 120000 ? geoMemo.at : await whereAmI();
      geoMemo = { t: Date.now(), at }; st.region = at.code; st.dong = at.dong; st.geo = true;
      if (byHand) LS.set(GEO, todayKST());
    } catch (e) { if (byHand) toast(e.message, true); }
    if (box.isConnected) draw();
  };
  if (LS.get(GEO) === todayKST() && !st.geo) locate(false); else draw();
}
export const newTags = () => ({ ...here(), dong: "", geo: false });
const tagText = (st) => [...st.locs.map((k) => LOC[k].n), st.region ? regionLabel(st.region) + (st.dong ? " " + st.dong : "") : ""].filter(Boolean).join(" · ");
export async function quickSave(text, type, st) {
  const body = String(text || "").trim();
  if (!body) { toast("내용을 적어 주세요", true); return false; }
  const data = { type, title: "", body, locs: [...st.locs], region: st.region || "", free: st.dong ? [st.dong] : [], private: false };
  if (type === "question") {   // 첫 줄은 질문, 나머지는 설명
    const [a, ...b] = body.split("\n"); data.title = a.trim(); data.body = b.join("\n").trim();
    data.answers = []; data.status = "open";
  }
  const how = await saveCard(null, data);
  if (how) toast(savedMsg(how, `⚡ 저장했어요${tagText(st) ? " · " + tagText(st) : ""}`));
  return how;
}
export function openQuick() {
  if (!isOwner()) return;
  const DKEY = "quick", old = drafts.load(DKEY), st = newTags();
  openModal(`
    <div class="sheet-h">⚡ 빠른 메모<button class="x" data-close>✕</button></div>
    <textarea id="qm-body" class="inp" rows="6" placeholder="강의 중이나 임장 중에 바로 적어 두세요">${esc(old ? old.data : "")}</textarea>
    ${old ? `<p class="muted small">🕘 지난번에 적다 만 글을 불러왔어요.</p>` : ""}
    <div class="types">${["memo", "question", "thought"].map((t, i) => `<label class="pill ${i ? "" : "on"}"><input type="radio" name="qmt" value="${t}" ${i ? "" : "checked"} hidden>${TYPES[t][0]} ${TYPES[t][1]}</label>`).join("")}</div>
    <div class="lbl">꼬리표 <span class="muted">(눌러서 켜고 꺼요 · 나중에 붙여도 돼요)</span></div>
    <div class="qtags" id="qm-tags"></div>
    <div class="sheet-f"><span class="muted small">Ctrl+Enter 저장</span><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="qm-save">저장</button></div>`, { guard: true });
  const sheet = $("sheet");
  tagPicker($("qm-tags"), st);
  if (old) markDirty();
  onDiscard(() => drafts.clear(DKEY));
  sheet.querySelectorAll(".types input").forEach((inp) => inp.onchange = () =>
    sheet.querySelectorAll(".types .pill").forEach((p) => p.classList.toggle("on", p.querySelector("input").checked)));
  $("qm-body").oninput = () => { const v = $("qm-body").value; if (v.trim()) drafts.save(DKEY, v); else drafts.clear(DKEY); };
  const save = () => busy($("qm-save"), "저장 중…", async () => {
    if (await quickSave($("qm-body").value, sheet.querySelector(".types input:checked").value, st)) { drafts.clear(DKEY); closeModal(); }
  });
  $("qm-save").onclick = save;
  $("qm-body").onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save(); };
  setTimeout(() => { if ($("qm-body")) $("qm-body").focus(); }, 50);
}
// 홈의 빠른 메모 칸
let homeTags = null;
export const HOME_KEEP = "home-quick";
export function bindHomeQuick() {
  const ta = $("home-quick"); if (!ta) return;
  homeTags = homeTags || newTags();
  tagPicker($("home-tags"), homeTags);
  const save = () => busy($("home-quick-save"), "저장 중…", async () => {
    if (await quickSave(ta.value, "memo", homeTags)) { forget(HOME_KEEP); drafts.clear(HOME_KEEP); homeTags = null; const now = $("home-quick"); if (now) now.value = ""; UI.render(); }
  });
  ta.addEventListener("input", () => { if (ta.value.trim()) drafts.save(HOME_KEEP, ta.value); else drafts.clear(HOME_KEEP); });
  $("home-quick-save").onclick = save;
  ta.onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save(); };
}

// ───────── 📌 판단 기준 ─────────
export function critPanel(k, hint) {
  const cri = S.criteria[k] || "";
  return `<div class="panel crit">
      <div class="crit-h">📌 내 판단 기준 ${isOwner() ? `<button class="btn btn-small" id="crit-edit" data-k="${k}">✏ 수정</button>` : ""}</div>
      <div class="crit-b">${cri ? esc(cri).replace(/\n/g, "<br>") : `<span class="muted">${hint}</span>`}</div>
    </div>`;
}
export function editCriteria(k) {
  if (!S.setOk.criteria) return toast("설정을 아직 불러오지 못했어요. 잠시 뒤 다시 해 주세요", true);
  openModal(`<div class="sheet-h">📌 ${LOC[k].i} ${LOC[k].n} — 내 판단 기준<button class="x" data-close>✕</button></div>
    <textarea id="cr-body" class="inp" rows="10" placeholder="예: 인구 50만 이상 도시 우선 / 세대수 증가도 같이 본다">${esc(S.criteria[k] || "")}</textarea>
    <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="cr-save">저장</button></div>`, { guard: true });
  $("cr-save").onclick = () => busy($("cr-save"), "저장 중…", async () => {
    const val = $("cr-body").value.trim();
    try {
      const how = await commit(() => F.setDoc(F.doc(db, "imbo_settings", "criteria"), { [k]: val }, { merge: true }));
      S.criteria = { ...S.criteria, [k]: val }; closeModal(); UI.render(); toast(savedMsg(how));
    } catch (e) { toast("저장 실패: " + errText(e), true); }
  });
}
