// 📰 뉴스 탭 — 등록한 키워드의 부동산 기사 모아 보기 · 찾기 · 키워드와 제외 단어 관리 · 임보에 담기 · ⭐ 스크랩(scrap.js)
// 기사 모으기는 scripts/news.py (GitHub Actions). 여기서는 모아 둔 제목·링크·날짜·언론사만 보여 줌
import { db, F } from "./fb.js";
import { esc } from "./search.js";
import { $, S, UI, commit, savedMsg, toast, errText, busy, drawPart } from "./core.js";
import { newsItemHTML, bindNewsButtons, newsRef, newsOK, newsKws } from "./hojae.js";
import { scraps, scrapOf, doScrap, gistInput, bindGist, openScrap, viewScraps, bindScraps } from "./scrap.js";
import { defaultSec } from "./report.js";

export const NEWS_RUN = "https://github.com/AscenAscen/imbo-studio/actions/workflows/news.yml";
const GN = (q) => `https://news.google.com/search?q=${encodeURIComponent(q)}&hl=ko&gl=KR&ceid=KR:ko`;
const IDEAS = ["부동산 정책", "아파트 매매", "아파트 전세", "주택담보대출 금리", "재건축", "입주 물량"];
const V = { kw: "", q: "", st: "new", n: 50, man: false, keep: new Set() };     // keep = 방금 읽거나 스크랩한 기사(목록을 바꾸기 전까지 그대로 보임) · 고른 키워드("" 전체 · "#hojae" 호재) · 찾는 말 · 상태 · 보이는 수 · 관리 칸
export const openNewsOf = (kw) => { V.kw = kw; V.st = "new"; V.q = ""; V.keep.clear(); };

const saveKw = async (kws, ex, msg) => {
  const old = [S.newsKw, S.newsEx]; S.newsKw = kws; S.newsEx = ex;
  if (V.kw && V.kw !== "#hojae" && !kws.includes(V.kw)) V.kw = "";
  try { const how = await commit(() => F.setDoc(F.doc(db, "imbo_settings", "news"), { json: JSON.stringify(kws), ex: JSON.stringify(ex) })); toast(savedMsg(how, msg)); }
  catch (e) { [S.newsKw, S.newsEx] = old; toast("저장 실패: " + errText(e), true); }
  UI.render();
};
const inKw = (n, kw) => !kw || (kw === "#hojae" ? (n.cards || []).some((id) => S.cards.has(id)) : newsKws(n).includes(kw));
const words = (q) => q.toLowerCase().split(/\s+/).filter(Boolean);
const inQ = (n, q) => { const t = `${n.title} ${n.source || ""}`.toLowerCase(); return words(q).every((w) => t.includes(w)); };
const inSt = (n, st, keep = false) => (st === "new" ? n.status === "new" || (keep && V.keep.has(n.id)) : st === "used" ? n.status === "used" : true);
export const newsPool = () => [...S.news.values()].filter((n) => n.status !== "hidden" && newsOK(n)).sort((a, b) => b.pub - a.pub);
const picked = () => newsPool().filter((n) => inKw(n, V.kw) && inSt(n, V.q.trim() ? "all" : V.st, true) && inQ(n, V.q));

function listPart() {
  const q = V.q.trim(), all = newsPool().filter((n) => inKw(n, V.kw)), list = picked(), cnt = (st) => all.filter((n) => inSt(n, st)).length;
  const what = q || (V.kw && V.kw !== "#hojae" ? V.kw : ""), known = S.newsKw.includes(q);
  return `<div data-part="nlist">
    <div class="pills nst">${q ? `<span class="muted">“${esc(q)}” ${list.length}건 (모아 둔 기사 안에서)</span>` : [["new", `🆕 새 기사 ${cnt("new")}`], ["all", `전체 ${all.length}`], ["used", "🔗 출처로 쓴 기사"]].map(([k, n]) => `<button class="pill sm ${V.st === k ? "on" : ""}" data-nf="${k}">${n}</button>`).join("")}
      ${what ? `<a class="btn btn-small" target="_blank" rel="noopener" href="${esc(GN(what))}">🔎 구글 뉴스에서 “${esc(what)}” 보기 ↗</a>` : ""}
      ${q && !known ? `<button class="btn btn-small btn-gold-s" id="nq-add">＋ “${esc(q)}” 키워드로 등록</button>` : ""}
      ${!q && V.st === "new" && list.length ? `<button class="btn btn-small" id="news-allread">✓ ${V.kw ? "이 목록 " : ""}모두 읽음</button>` : ""}</div>
    ${list.length ? `<div class="list newslist">${list.slice(0, V.n).map((n) => { const c = scrapOf(n); return newsItemHTML(n, true, c && { html: gistInput(c) }); }).join("")}</div>${list.length > V.n ? `<button class="btn mt" id="n-more">더 보기 (${list.length - V.n}건 남음)</button>` : ""}`
      : `<div class="empty">${!S.loaded.news ? "기사를 불러오는 중…" : q ? "모아 둔 기사에는 없어요. 위의 구글 뉴스 단추로 찾아보거나 키워드로 등록해 주세요." : V.st === "new" && all.length ? "새 기사를 모두 봤어요 👍" : V.kw && V.kw !== "#hojae" ? `“${esc(V.kw)}” 기사가 아직 없어요.<br><span class="muted">새로 등록한 키워드는 다음 자동 수집 때부터 모여요. 급하면 위의 구글 뉴스 단추를 눌러 주세요.</span>` : "아직 모인 기사가 없어요."}</div>`}</div>`;
}
function manHTML() {
  const chip = (w, k) => `<span class="chip kwc">${esc(w)}<button class="x tiny" data-${k}="${esc(w)}" aria-label="${esc(w)} 지우기">✕</button></span>`;
  const idea = IDEAS.filter((w) => !S.newsKw.includes(w));
  return `<div class="panel nman">
    <div class="lbl0">🔖 모을 키워드 <span class="muted small">— 등록하면 자동으로 기사를 모아요 · 두 낱말을 함께 적으면(예: 안양 재건축) 둘 다 나온 기사만</span></div>
    <div class="kwl">${S.newsKw.map((w) => chip(w, "kx")).join("") || `<span class="muted small">아직 없어요</span>`}</div>
    <div class="row"><input id="kw-in" class="inp" maxlength="40" placeholder="예: 안양 재건축" enterkeyhint="done"><button class="btn btn-gold-s" id="kw-add">＋ 등록</button></div>
    ${idea.length ? `<div class="kwl idea"><span class="muted small">눌러서 바로 등록:</span>${idea.map((w) => `<button class="pill sm" data-ki="${esc(w)}">＋ ${esc(w)}</button>`).join("")}</div>` : ""}
    <div class="lbl0 mt">🚫 제외 단어 <span class="muted small">— 제목에 이 말이 있으면 보이지 않고, 모으지도 않아요 (예: 분양 광고, 연예)</span></div>
    <div class="kwl">${S.newsEx.map((w) => chip(w, "ex")).join("") || `<span class="muted small">아직 없어요</span>`}</div>
    <div class="row"><input id="ex-in" class="inp" maxlength="40" placeholder="예: 모델하우스" enterkeyhint="done"><button class="btn" id="ex-add">＋ 제외</button></div></div>`;
}
export function viewNews(p) {
  const nS = scraps().length, nN = newsPool().filter((n) => n.status === "new").length, sc = p === "scrap";
  const nav = `<nav class="subtabs qatabs" aria-label="뉴스 안의 메뉴"><a href="#/news" class="${sc ? "" : "on"}">🆕 새 기사${nN ? ` <b>${nN}</b>` : ""}</a><a href="#/news/scrap" class="${sc ? "on" : ""}">⭐ 스크랩 <b>${nS}</b></a></nav>`;
  if (sc) return `<div class="head"><h2>📰 부동산 뉴스</h2><div class="btns"><button class="btn btn-small btn-gold-s" id="s-new">＋ 기사 직접 넣기</button></div></div>${nav}${viewScraps()}`;
  const st = S.newsStatus, all = newsPool(), fresh = (kw) => all.filter((n) => n.status === "new" && inKw(n, kw)).length;
  const old = st && st.lastRun && Date.now() - st.lastRun > 36 * 3600000, man = S.setOk.news && (V.man || !S.newsKw.length);
  const pill = (k, nm) => { const n = fresh(k); return `<button class="pill ${V.kw === k ? "on" : ""}" data-nk="${esc(k)}">${nm}${n ? ` <b>${n}</b>` : ""}</button>`; };
  return `<div class="head"><h2>📰 부동산 뉴스</h2><div class="btns"><button class="btn btn-small ${man ? "on" : ""}" id="n-man" aria-expanded="${!!man}">🔖 키워드 관리</button></div></div>
    ${nav}
    <div class="note ${st && st.error || old ? "nbad" : ""}">${st && st.lastRun ? `마지막 수집 <b>${new Date(st.lastRun).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })}</b> · 새 기사 ${st.added}건${st.error ? ` · ⚠ ${esc(st.error)}` : ""}${old ? " · ⚠ 하루 넘게 수집되지 않았어요" : ""}` : "아직 수집 기록이 없어요."}
      · <a class="lnk" target="_blank" rel="noopener" href="${NEWS_RUN}">지금 바로 모으기 ↗</a> <span class="muted small">(열린 화면에서 Run workflow를 두 번 누르고 2분쯤 기다리면 돼요)</span></div>
    ${man ? manHTML() : ""}
    <div class="pills nkw">${pill("", "전체")}${pill("#hojae", "🚀 내 호재")}${S.newsKw.map((w) => pill(w, esc(w))).join("")}</div>
    <div class="filters"><input id="n-q" placeholder="🔍 기사 제목에서 찾기 (예: 안양 재건축)" value="${esc(V.q)}" autocomplete="off"></div>
    ${listPart()}`;
}
const clean = (v) => v.replace(/[,\n]/g, " ").replace(/\s+/g, " ").trim();
function addKw(v) {
  const w = clean(v); if (!w) return toast("키워드를 적어 주세요", true);
  if (S.newsKw.includes(w)) return toast("이미 등록한 키워드예요", true);
  if (S.newsKw.length >= 40) return toast("키워드는 40개까지 등록할 수 있어요", true);
  V.q = ""; V.man = true; return saveKw([...S.newsKw, w], S.newsEx, `🔖 “${w}” 등록 — 다음 자동 수집 때부터 모아요`);
}
const seenNow = (n) => { if (n.status === "new") F.updateDoc(newsRef(n.id), { status: "read" }).catch(() => {}); };
function bindList() {
  const c = $("content"), one = (id, f) => { const b = $(id); if (b) b.onclick = f; };
  if (c.querySelector(".newslist")) bindNewsButtons(c);
  c.querySelectorAll("[data-nf]").forEach((b) => b.onclick = () => { V.st = b.dataset.nf; V.n = 50; V.keep.clear(); UI.render(); });
  c.querySelectorAll("[data-read]").forEach((x) => x.addEventListener("click", () => V.keep.add(x.dataset.read)));
  bindGist(c);
  c.querySelectorAll("[data-nb]").forEach((b) => b.onclick = () => {
    const n = S.news.get(b.dataset.nb); if (!n) return; V.keep.add(n.id); const sc = scrapOf(n);
    if (sc) return UI.openBasket({ kind: "card", id: sc.id, title: sc.title }, defaultSec(sc));      // 스크랩한 기사는 핵심 한 줄이 들어가게 카드로 담음
    const h = (n.cards || []).map((id) => S.cards.get(id)).find((x) => x && !x.deleted);
    seenNow(n); UI.openBasket({ kind: "snap", title: `📰 ${n.title}`, text: n.title, src: `${n.source || "뉴스"} ${new Date(n.pub).toLocaleDateString("ko-KR")}` }, h ? defaultSec(h) : "market");
  });
  c.querySelectorAll("[data-ns]").forEach((b) => b.onclick = () => busy(b, "", async () => { const n = S.news.get(b.dataset.ns); if (!n) return; V.keep.add(n.id); if (await doScrap(n)) setTimeout(() => { UI.render(); const i = document.querySelector(`[data-nid="${CSS.escape(n.id)}"] [data-sg]`); if (i && window.innerWidth > 700) i.focus({ preventScroll: true }); }, 120); }));
  one("n-more", () => { V.n += 50; drawPart(listPart()); bindList(); });
  one("nq-add", () => addKw(V.q));
  const ar = $("news-allread");
  if (ar) ar.onclick = () => busy(ar, "", async () => {
    V.keep.clear(); const ids = picked().filter((n) => n.status === "new").map((n) => n.id);
    try {
      let how; for (let i = 0; i < ids.length; i += 400) how = await commit(() => { const b = F.writeBatch(db); ids.slice(i, i + 400).forEach((id) => b.update(newsRef(id), { status: "read" })); return b.commit(); });
      toast(savedMsg(how, `${ids.length}건을 읽음으로 바꿨어요`));
    } catch (e) { toast("실패: " + errText(e), true); }
  });
}
export function bindNews(p, cardClicks) {
  if (p === "scrap") { $("s-new").onclick = () => openScrap(null); return bindScraps(cardClicks); }
  const c = $("content"), q = $("n-q"); let tm;
  bindList();
  c.querySelectorAll("[data-nk]").forEach((b) => b.onclick = () => { V.kw = b.dataset.nk; V.n = 50; V.keep.clear(); UI.render(); });
  q.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { if (!q.isConnected) return; V.q = q.value; V.n = 50; drawPart(listPart()); bindList(); }, 180); };
  $("n-man").onclick = () => { V.man = !V.man; if (!V.man && !S.newsKw.length) toast("키워드를 하나 등록하면 이 칸을 접을 수 있어요"); UI.render(); };
  if (!$("kw-add")) return;
  const add = () => { const v = $("kw-in").value; $("kw-in").blur(); addKw(v); }, addEx = () => {
    const w = clean($("ex-in").value); $("ex-in").blur(); if (!w) return toast("제외할 말을 적어 주세요", true); if (S.newsEx.includes(w)) return toast("이미 있는 말이에요", true);
    if (w.length < 2) return toast("두 글자 이상 적어 주세요 (한 글자는 너무 많이 걸려요)", true);
    V.man = true; saveKw(S.newsKw, [...S.newsEx, w], `🚫 “${w}”가 든 기사는 숨겨요`);
  };
  $("kw-add").onclick = add; $("ex-add").onclick = addEx;
  $("kw-in").onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) add(); }; $("ex-in").onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) addEx(); };
  c.querySelectorAll("[data-ki]").forEach((b) => b.onclick = () => addKw(b.dataset.ki));
  c.querySelectorAll("[data-kx]").forEach((b) => b.onclick = () => { const w = b.dataset.kx; if (!confirm(`“${w}” 키워드를 지울까요?\n이 키워드로만 모인 기사는 목록에서 사라져요. (다시 등록하면 돌아와요)`)) return; V.man = true; saveKw(S.newsKw.filter((x) => x !== w), S.newsEx, "키워드를 지웠어요"); });
  c.querySelectorAll("[data-ex]").forEach((b) => b.onclick = () => { V.man = true; saveKw(S.newsKw, S.newsEx.filter((x) => x !== b.dataset.ex), "제외 단어를 지웠어요"); });
}
