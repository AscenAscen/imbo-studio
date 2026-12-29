// ❓ 질문·강의 탭 — 작은 탭 두 개: 질문(답을 받아 해결하는 것) · 강의노트(쌓아 두고 다시 읽는 것)
import { regionLabel } from "./regions.js";
import { parseQuery, matchCard, highlight, esc } from "./search.js";
import { $, S, UI, LS, LOCS, LOC, isOwner, liveCards, byRecent, cardTitle, fmtDate, drawPart, ytBody, ytTimes } from "./core.js";
import { searchText, whoOf, isOpenQ, openCard, questionsOf } from "./cards.js";

export const lastQA = () => (LS.get("imbo.qa") === "lecture" ? "lecture" : "question");
const wait = (t) => (S.loaded.cards ? t : `<div class="empty">카드를 불러오는 중…</div>`);
const locOpts = (v) => `<option value="">전체 입지</option>${LOCS.map(([k, n, i]) => `<option value="${k}" ${v === k ? "selected" : ""}>${i} ${n}</option>`).join("")}`;
const find = (rows, text) => { if (!text.trim()) return [rows, null]; const terms = parseQuery(text, S.synonyms); return [rows.filter((c) => matchCard(c, terms, searchText(c)) != null), terms]; };
function head(on) {
  const all = liveCards(), openN = all.filter(isOpenQ).length, lecN = all.filter((c) => c.type === "lecture").length;
  return `<div class="head"><h2>❓ 질문·강의</h2><div class="btns">${isOwner() ? `<button class="btn btn-small btn-gold-s" data-new="${on}">${on === "question" ? "+ 질문" : "+ 강의노트"}</button>` : ""}</div></div>
    <nav class="subtabs qatabs" aria-label="질문·강의 안의 메뉴"><a href="#/type/question" class="${on === "question" ? "on" : ""}">❓ 질문${openN ? ` <b>${openN}</b>` : ""}</a><a href="#/type/lecture" class="${on === "lecture" ? "on" : ""}">📖 강의노트 <b>${lecN}</b></a></nav>`;
}

// ───────── ❓ 질문 ─────────
function questionPart() {
  const f = S.qf, all = liveCards().filter((c) => c.type === "question"), base = f.loc ? all.filter((c) => (c.locs || []).includes(f.loc)) : all;
  let [rows, terms] = find(base.filter((c) => (f.status === "open" ? isOpenQ(c) : f.status === "done" ? !isOpenQ(c) : true)), f.text);
  const keyOf = { date: (c) => c.updatedAt || c.createdAt || 0, title: cardTitle, who: whoOf, status: (c) => (isOpenQ(c) ? 0 : 1) }[f.sort] || ((c) => c.updatedAt);
  rows = [...rows].sort((a, b) => { const x = keyOf(a), y = keyOf(b); return (typeof x === "string" ? x.localeCompare(y, "ko") : x - y) * f.dir || byRecent(a, b); });
  const th = (k, label) => `<th data-sort="${k}" class="${f.sort === k ? "on" : ""}">${label}${f.sort === k ? (f.dir < 0 ? " ▼" : " ▲") : ""}</th>`;
  const n = base.filter(isOpenQ).length, pill = (k, t) => `<button class="pill sm ${f.status === k ? "on" : ""}" data-qs="${k}">${t}</button>`;
  const body = rows.map((c) => `<tr class="qrow" data-id="${c.id}">
      <td class="c-st">${isOpenQ(c) ? `<span class="warnt">❓ 미해결</span>` : `<span class="ok">✅ 해결</span>`}</td>
      <td class="c-title">${c.star ? "⭐ " : ""}${terms ? highlight(cardTitle(c), terms) : esc(cardTitle(c))}${c.private ? " 🔒" : ""}${(c.answers || []).length ? ` <span class="muted">💬${c.answers.length}</span>` : ""}${c.lecture ? `<div class="muted small qlec">${c.yt ? "▶" : "📖"} ${esc(c.lecture)}</div>` : ""}</td>
      <td class="c-who ${whoOf(c) === "—" ? "nil" : ""}">${esc(whoOf(c))}</td>
      <td class="c-loc ${(c.locs || []).length ? "" : "nil"}">${(c.locs || []).map((k) => LOC[k]?.n).filter(Boolean).join(", ") || `<span class="muted">—</span>`}</td>
      <td class="c-date">${fmtDate(c.updatedAt || c.createdAt)}</td></tr>`).join("");
  return `<div data-part="qrows">
    <div class="pills">${pill("", `전체 ${base.length}`)}${pill("open", `❓ 미해결 ${n}`)}${pill("done", `✅ 해결 ${base.length - n}`)}${f.text.trim() ? `<span class="muted">찾은 것 ${rows.length}개</span>` : ""}</div>
    ${rows.length ? `<div class="tablewrap"><table class="qt"><thead><tr>${th("status", "상태")}${th("title", "질문")}${th("who", "답변자")}<th>입지</th>${th("date", "날짜")}</tr></thead><tbody>${body}</tbody></table></div>`
      : wait(`<div class="empty">${f.status === "open" && base.length && !f.text.trim() ? "미해결 질문이 없어요 👍" : all.length ? "조건에 맞는 질문이 없어요." : "아직 질문이 없어요.<br>궁금한 걸 바로 적어 두고, 답을 들으면 채워 넣으세요."}</div>`)}</div>`;
}

// ───────── 📖 강의노트 ─────────
const srcOf = (c) => (c.yt ? "yt" : "class");
function lecturePart() {
  const f = S.lf, all = liveCards().filter((c) => c.type === "lecture"), base = f.loc ? all.filter((c) => (c.locs || []).includes(f.loc)) : all, cnt = (k) => base.filter((c) => !k || srcOf(c) === k).length;
  const [rows, terms] = find(base.filter((c) => !f.src || srcOf(c) === f.src).sort(byRecent), f.text);
  const pill = (k, t) => `<button class="pill sm ${f.src === k ? "on" : ""}" data-ls="${k}">${t} ${cnt(k)}</button>`;
  return `<div data-part="lrows">
    <div class="pills">${pill("", "전체")}${pill("class", "📖 수업")}${pill("yt", "▶ 유튜브")}${f.text.trim() ? `<span class="muted">찾은 것 ${rows.length}개</span>` : ""}</div>
    ${rows.length ? `<div class="list lecs">${rows.slice(0, f.n).map((c) => {
      const b = ytBody(c), qs = questionsOf(c), open = qs.filter(isOpenQ).length, t = c.yt ? ytTimes(b) : [];
      return `<div class="item lec" data-id="${c.id}"><div class="ic">${c.yt ? "▶" : "📖"}</div><div class="main"><div class="ttl">${c.star ? "⭐ " : ""}${terms ? highlight(cardTitle(c), terms) : esc(cardTitle(c))}${c.private ? " 🔒" : ""}</div>
        ${b ? `<div class="sn lsn">${terms ? highlight(b.slice(0, 400), terms) : esc(b.slice(0, 400))}</div>` : ""}
        <div class="meta">${c.teacher ? `<span class="muted">${esc(c.teacher)}</span>` : ""}${(c.locs || []).map((k) => LOC[k] && `<span class="chip">${LOC[k].i} ${LOC[k].n}</span>`).filter(Boolean).join("")}${c.region ? `<span class="chip chip-r">📍 ${esc(regionLabel(c.region))}</span>` : ""}${qs.length ? `<span class="chip ${open ? "warnc" : "ok"}">❓ 질문 ${qs.length}${open ? ` · 미해결 ${open}` : ""}</span>` : ""}${c.yt ? `<button class="chip lnkc" data-yv="${c.id}">▶ 영상${t.length ? ` · ⏱ ${t.length}` : ""}</button>` : ""}</div></div>
        <div class="side">${fmtDate(c.updatedAt || c.createdAt)}${isOwner() ? `<button class="bk" data-bask="${c.id}" title="임보에 담기">🧺</button>` : ""}</div></div>`; }).join("")}</div>${rows.length > f.n ? `<button class="btn mt" id="l-more">더 보기 (${rows.length - f.n}개)</button>` : ""}`
      : wait(`<div class="empty">${all.length ? "조건에 맞는 강의노트가 없어요." : "아직 강의노트가 없어요.<br>수업에서 배운 것을 적거나, ▶ 유튜브에서 영상을 보며 적어 보세요."}</div>`)}</div>`;
}
export function viewQA(p) {
  LS.set("imbo.qa", p);
  const q = p === "question", f = q ? S.qf : S.lf;
  return `${head(p)}<div class="filters"><input data-qf="text" placeholder="${q ? "🔍 질문·답변에서 찾기" : "🔍 강의 제목·내용에서 찾기"}" value="${esc(f.text)}" autocomplete="off"><select data-qf="loc" aria-label="입지">${locOpts(f.loc)}</select></div>${q ? questionPart() : lecturePart()}`;
}
export function bindQA(p, bindCards) {
  const c = $("content"), q = p === "question", f = q ? S.qf : S.lf, on = (s, fn) => c.querySelectorAll(s).forEach((b) => b.onclick = (e) => fn(b, e)); let tm;
  const rows = () => {
    on("tr.qrow", (el) => openCard(S.cards.get(el.dataset.id)));
    on("th[data-sort]", (th) => { const k = th.dataset.sort; f.dir = f.sort === k ? -f.dir : k === "date" ? -1 : 1; f.sort = k; UI.render(); });
    on("[data-qs]", (b) => { f.status = b.dataset.qs; UI.render(); }); on("[data-ls]", (b) => { f.src = b.dataset.ls; f.n = 30; UI.render(); });
    on("[data-yv]", (b, e) => { e.stopPropagation(); const x = S.cards.get(b.dataset.yv); UI.openVideo(x.yt, { id: x.yt, t: x.title || "유튜브 영상", ch: "", p: 0, d: 0 }); });
    on("#l-more", () => { f.n += 30; redraw(); });
  };
  const redraw = () => { drawPart(q ? questionPart() : lecturePart()); bindCards(); rows(); };
  rows();
  c.querySelector("select[data-qf]").onchange = (e) => { f.loc = e.target.value; e.target.blur(); UI.render(); };
  const t = c.querySelector("input[data-qf]"); t.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { if (!t.isConnected) return; f.text = t.value; redraw(); }, 180); };
}
