// ⭐ 스크랩 — 기사를 카드로 남김 (제목·언론사·날짜·링크 + 핵심 한 줄·내 생각·입지·지역). 기사 본문은 저장하지 않음
// 카드라서 검색·매일 백업·휴지통·임보에 담기를 다른 카드와 똑같이 씀. 자동으로 모은 기사가 90일 뒤 지워져도 스크랩은 남음
import { esc, parseQuery, matchCard, highlight } from "./search.js";
import { regionLabel } from "./regions.js";
import { $, S, UI, LOCS, LOC, liveCards, clone, savedMsg, toast, busy, openModal, closeModal, askClose, markDirty, onDiscard, drafts, draftBar, drawPart } from "./core.js";
import { saveCard, updateCard, regionSelect, searchText } from "./cards.js";
import { newsRef } from "./hojae.js";
import { F } from "./fb.js";
import { defaultSec } from "./report.js";

const T = (v) => String(v ?? "").trim(), okUrl = (u) => /^https?:\/\//i.test(u || "");
export const scraps = () => liveCards().filter((c) => c.type === "scrap").sort((a, b) => (b.pub || b.createdAt || 0) - (a.pub || a.createdAt || 0));
export const scrapOf = (n) => scraps().find((c) => (n.id && c.nid === n.id) || (T(n.link) && c.url === T(n.link))) || null;
export const noGist = () => scraps().filter((c) => !T(c.gist));
const kst = (ms) => new Date((ms || Date.now()) + 9 * 3600000).toISOString().slice(0, 10), dot = (ms) => kst(ms).replace(/-/g, ".");
export const scrapYm = (c) => kst(c.pub || c.createdAt).slice(0, 7);

// 기사 목록에서 한 번 누르면 바로 저장 (호재에 걸린 기사는 그 호재의 입지·지역을 붙임)
export async function doScrap(n) {
  const old = scrapOf(n); if (old) { openScrap(old); return null; }
  const h = (n.cards || []).map((id) => S.cards.get(id)).find((x) => x && !x.deleted);
  const how = await saveCard(null, { type: "scrap", title: n.title, body: "", gist: "", url: n.link || "", press: n.source || "", pub: n.pub || Date.now(), nid: n.id, kws: (n.kws || [n.kw]).filter(Boolean).slice(0, 6), locs: h ? [...new Set(["hojae", ...(h.locs || [])])].filter((k) => LOC[k]) : [], region: h ? h.region || "" : "", free: [], star: false, private: false });
  if (!how) return null;
  if (n.status === "new") F.updateDoc(newsRef(n.id), { status: "read" }).catch(() => {});
  toast(savedMsg(how, "⭐ 스크랩했어요 — 핵심 한 줄을 적어 두면 임보에 그 글이 들어가요")); return how;
}
export const saveGist = (id, v) => { const c = S.cards.get(id), g = T(v).slice(0, 200); if (!c || T(c.gist) === g) return Promise.resolve(false); return updateCard(id, { gist: g, updatedAt: Date.now() }, g ? "✓ 핵심 한 줄을 저장했어요" : "핵심 한 줄을 지웠어요"); };
// 목록 안의 한 줄 칸 (칸을 떠나거나 Enter 를 누르면 저장)
export const gistInput = (c) => `<input class="inp gist" data-sg="${c.id}" maxlength="200" value="${esc(c.gist || "")}" placeholder="✍ 핵심 한 줄 (예: 분당 선도지구 확정, 평촌은 내년 발표)" aria-label="핵심 한 줄" enterkeyhint="done">`;
export const bindGist = (root) => root.querySelectorAll("[data-sg]").forEach((i) => { i.onclick = (e) => e.stopPropagation(); i.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) i.blur(); }; i.onblur = () => saveGist(i.dataset.sg, i.value); });

// ───────── 붙여넣은 글 · 휴대폰 공유 → 제목과 주소 ─────────
const PRESS = { "yna.co.kr": "연합뉴스", "hankyung.com": "한국경제", "mk.co.kr": "매일경제", "chosun.com": "조선일보", "biz.chosun.com": "조선비즈", "joongang.co.kr": "중앙일보", "donga.com": "동아일보", "hani.co.kr": "한겨레", "khan.co.kr": "경향신문", "sedaily.com": "서울경제", "mt.co.kr": "머니투데이", "edaily.co.kr": "이데일리", "newsis.com": "뉴시스", "news1.kr": "뉴스1", "asiae.co.kr": "아시아경제", "fnnews.com": "파이낸셜뉴스", "heraldcorp.com": "헤럴드경제", "kbs.co.kr": "KBS", "imbc.com": "MBC", "sbs.co.kr": "SBS", "ytn.co.kr": "YTN", "kmib.co.kr": "국민일보", "seoul.co.kr": "서울신문", "hankookilbo.com": "한국일보" };
const pressOf = (u) => { try { const h = new URL(u).hostname.replace(/^www\./, ""); const k = Object.keys(PRESS).filter((d) => h === d || h.endsWith("." + d)).sort((a, b) => b.length - a.length)[0]; return k ? PRESS[k] : ""; } catch (e) { return ""; } };
export function parseShared(text) {
  const t = T(text), url = (/https?:\/\/[^\s"'<>]+/i.exec(t) || [""])[0].replace(/[)\].,]+$/, "");
  let title = t.replace(url, " ").split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean)[0] || "", press = pressOf(url); title = title.replace(/\s*[:|\-–]\s*(네이버|다음)\s*(뉴스|부동산)?$/, "");
  const m = /^(.{8,}?)\s*(?:\||:|-|–)\s*([가-힣A-Za-z0-9]{2,12})$/.exec(title); if (m && Object.values(PRESS).includes(m[2])) { title = m[1].trim(); press = press || m[2]; }
  const b = /^\[([가-힣A-Za-z0-9]{2,10})\]\s*(.+)$/.exec(title); if (b && Object.values(PRESS).includes(b[1])) { press = press || b[1]; title = b[2]; }
  return { url, title: title.slice(0, 200), press };
}

// ───────── 스크랩 창 (새로 넣기 · 고치기) ─────────
export function openScrap(card, preset = {}, draft = null) {
  const c = { title: "", url: "", press: "", pub: 0, gist: "", body: "", locs: [], region: "", star: false, private: false, ...(card ? clone(card) : {}), ...preset, ...(draft || {}) }, DKEY = "scrap:" + (card ? card.id : "new"), d0 = kst(c.pub);
  let locs = [...(c.locs || [])];
  openModal(`<div class="sheet-h">⭐ ${card ? "스크랩" : "기사 스크랩하기"}<button class="x" data-close>✕</button></div><div id="s-draft"></div>
    ${card || preset.shared ? "" : `<div class="lbl">기사 주소 <span class="muted">(네이버·카카오톡에서 복사한 글을 통째로 붙여넣어도 제목과 주소를 나눠 줘요)</span></div><textarea id="s-paste" class="inp" rows="2" placeholder="여기에 붙여넣기"></textarea>`}
    <div class="lbl">제목</div><input id="s-title" class="inp" maxlength="200" value="${esc(c.title)}">
    <div class="grid2"><div><div class="lbl">언론사</div><input id="s-press" class="inp" maxlength="30" value="${esc(c.press)}"></div><div><div class="lbl">날짜</div><input id="s-date" class="inp" type="date" value="${d0}"></div></div>
    <div class="lbl">링크</div><div class="row slink"><input id="s-url" class="inp" value="${esc(c.url)}" placeholder="https://"><a class="btn btn-small" id="s-go" target="_blank" rel="noopener">열기 ↗</a></div>
    <div class="lbl">✍ 핵심 한 줄 <span class="muted">(임보에 담으면 PPT에 이 글과 출처가 들어가요)</span></div><input id="s-gist" class="inp" maxlength="200" value="${esc(c.gist || "")}" placeholder="예: 분당 선도지구 확정, 평촌은 내년 발표">
    <div class="lbl">💭 내 생각 <span class="muted">(선택)</span></div><textarea id="s-body" class="inp" rows="4" placeholder="내 투자에 어떤 뜻이 있는지">${esc(c.body || "")}</textarea>
    <div class="lbl">입지</div><div class="locs">${LOCS.map(([k, n, i]) => `<button type="button" class="pill ${locs.includes(k) ? "on" : ""}" data-sk1="${k}">${i} ${n}</button>`).join("")}</div>
    <div class="lbl">지역</div><select id="s-region" class="inp"></select>
    <div class="row2"><label class="chk"><input type="checkbox" id="s-star" ${c.star ? "checked" : ""}> ⭐ 중요</label><label class="chk"><input type="checkbox" id="s-private" ${c.private ? "checked" : ""}> 🔒 나만 보기</label></div>
    ${(c.kws || []).length ? `<p class="muted small">걸린 키워드: ${esc(c.kws.join(", "))}</p>` : ""}
    <div class="sheet-f">${card ? `<button class="btn danger" id="s-del" aria-label="휴지통으로">🗑</button><button class="btn" id="s-bask">🧺 임보에 담기</button>` : ""}<span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="s-save">저장</button></div>`, { guard: true });
  const sheet = $("sheet"), link = () => { const u = T($("s-url").value); $("s-go").classList.toggle("hidden", !okUrl(u)); if (okUrl(u)) $("s-go").href = u; };
  regionSelect($("s-region"), c.region, false); link(); $("s-url").addEventListener("input", link);
  const form = () => { const d = $("s-date").value, u = T($("s-url").value); return { title: T($("s-title").value), press: T($("s-press").value), url: u, gist: T($("s-gist").value), body: T($("s-body").value), locs, region: $("s-region").value, star: $("s-star").checked, private: $("s-private").checked, pub: d && d !== d0 ? Date.parse(d + "T12:00:00+09:00") : c.pub || (d ? Date.parse(d + "T12:00:00+09:00") : Date.now()) }; };
  let dt; const keep = () => { markDirty(); clearTimeout(dt); dt = setTimeout(() => { if ($("s-save")) drafts.save(DKEY, form()); }, 500); }, quit = () => { clearTimeout(dt); drafts.clear(DKEY); };
  sheet.oninput = sheet.onchange = keep; onDiscard(quit);
  if (!draft && !preset.shared) { const bar = draftBar(DKEY, (d) => { closeModal(); openScrap(card, preset, d); markDirty(); }); if (bar) $("s-draft").append(bar); }
  sheet.querySelectorAll("[data-sk1]").forEach((b) => b.onclick = () => { const k = b.dataset.sk1; locs = locs.includes(k) ? locs.filter((x) => x !== k) : [...locs, k]; b.classList.toggle("on"); keep(); });
  const ps = $("s-paste"); if (ps) ps.oninput = () => { const p = parseShared(ps.value); if (p.url) $("s-url").value = p.url; if (p.title) $("s-title").value = p.title; if (p.press) $("s-press").value = p.press; link(); if (p.url && !p.title) $("s-title").placeholder = "제목은 자동으로 못 읽어요. 기사 제목을 붙여넣어 주세요"; };
  $("s-save").onclick = () => busy($("s-save"), "저장 중…", async () => {
    const f = form(); if (!f.title) { toast("기사 제목을 적어 주세요", true); $("s-title").focus(); return; }
    if (f.url && !okUrl(f.url)) return toast("링크는 https:// 로 시작해야 해요", true);
    if (!card) { const same = f.url && scraps().find((x) => x.url === f.url); if (same) { if (confirm("이미 스크랩한 기사예요. 그 스크랩을 열까요?\n(지금 적은 내용은 저장되지 않아요)")) { quit(); closeModal(); openScrap(same); } return; } }
    const how = await saveCard(card, card ? f : { type: "scrap", nid: "", kws: [], free: [], ...f }, card ? card.updatedAt : 0);
    if (how) { quit(); closeModal(); toast(savedMsg(how, card ? "저장했어요" : "⭐ 스크랩했어요")); }
  });
  if (!card) { setTimeout(() => { const el = $(preset.shared || preset.title ? "s-gist" : "s-paste"); if (el) el.focus(); }, 60); return; }
  $("s-del").onclick = async () => { if (await updateCard(card.id, { deleted: true, deletedAt: Date.now() }, "휴지통으로 옮겼어요 (30일 보관)")) { quit(); closeModal(); } };
  $("s-bask").onclick = () => { if (!askClose()) return; UI.openBasket({ kind: "card", id: card.id, title: card.title }, defaultSec(card)); };
}

// ───────── 모아 보기 (#/news/scrap) ─────────
const V = { q: "", loc: "", reg: "", ym: "", st: "", n: 40 };
export const openNoGist = () => { Object.assign(V, { q: "", loc: "", reg: "", ym: "", st: "no", n: 40 }); };
const oldMemo = (c) => c.type === "memo" && (c.free || []).includes("뉴스") && /출처: [^\n]*\nhttps?:\/\/\S+\s*$/.test(c.body || "");      // 예전 "📝 메모"로 남긴 기사
const pass = (c) => (!V.loc || (c.locs || []).includes(V.loc)) && (!V.reg || c.region === V.reg) && (!V.ym || scrapYm(c) === V.ym);
function listPart() {
  const all = scraps(), base = all.filter(pass), terms = V.q.trim() ? parseQuery(V.q, S.synonyms) : null, no = base.filter((c) => !T(c.gist)).length;
  const rows = base.filter((c) => (V.st === "no" ? !T(c.gist) || c.id === V.keep : V.st === "star" ? c.star : true) && (!terms || matchCard(c, terms, searchText(c)) != null)), pill = (k, t) => `<button class="pill sm ${V.st === k ? "on" : ""}" data-ss="${k}">${t}</button>`;
  let last = "";
  return `<div data-part="slist"><div class="pills">${pill("", `전체 ${base.length}`)}${pill("no", `✍ 한 줄 안 적은 것 ${no}`)}${pill("star", `⭐ 중요 ${base.filter((c) => c.star).length}`)}${terms ? `<span class="muted">찾은 것 ${rows.length}개</span>` : ""}</div>
    ${rows.length ? `<div class="list scl">${rows.slice(0, V.n).map((c) => { const m = scrapYm(c), h = m !== last ? `<h3 class="h scm">${+m.slice(0, 4)}년 ${+m.slice(5)}월 <span class="muted">${rows.filter((x) => scrapYm(x) === m).length}</span></h3>` : ""; last = m;
      return `${h}<div class="item scr" data-id="${c.id}"><div class="main"><div class="ttl">${c.star ? "⭐ " : ""}${okUrl(c.url) ? `<a class="lnk" target="_blank" rel="noopener" href="${esc(c.url)}" data-sl>${terms ? highlight(c.title, terms) : esc(c.title)} ↗</a>` : esc(c.title)}${c.private ? " 🔒" : ""}</div>
        <div class="meta muted small">${esc(c.press || "")}${c.press ? " · " : ""}${dot(c.pub || c.createdAt)}${(c.locs || []).map((k) => (LOC[k] ? `<span class="chip">${LOC[k].i} ${LOC[k].n}</span>` : "")).join("")}${c.region ? `<span class="chip chip-r">📍 ${esc(regionLabel(c.region))}</span>` : ""}</div>
        ${gistInput(c)}${T(c.body) ? `<div class="sn">💭 ${terms ? highlight(c.body.slice(0, 220), terms) : esc(c.body.slice(0, 220))}</div>` : ""}</div>
        <div class="side col"><button class="btn btn-small" data-bask="${c.id}">🧺 임보에</button><button class="btn btn-small" data-se="${c.id}">✏ 고치기</button></div></div>`; }).join("")}</div>${rows.length > V.n ? `<button class="btn mt" id="s-more">더 보기 (${rows.length - V.n}개)</button>` : ""}`
      : `<div class="empty">${!S.loaded.cards ? "스크랩을 불러오는 중…" : V.st === "no" && base.length ? "모두 한 줄씩 적었어요 👍" : all.length ? "조건에 맞는 스크랩이 없어요." : "아직 스크랩이 없어요.<br><span class=\"muted\">새 기사에서 ⭐ 스크랩을 누르거나, 다른 곳에서 본 기사는 위의 ＋ 기사 직접 넣기로 남겨 보세요.</span>"}</div>`}</div>`;
}
export function viewScraps() {
  const all = scraps(), regs = [...new Set(all.map((c) => c.region).filter(Boolean))], yms = [...new Set(all.map(scrapYm))].sort().reverse(), old = liveCards().filter(oldMemo).length;
  const sel = (id, v, first, opts) => `<select data-sf="${id}" aria-label="${first}"><option value="">${first}</option>${opts.map(([k, n]) => `<option value="${k}" ${v === k ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  return `${old ? `<div class="note">예전에 📝 메모로 남긴 기사가 ${old}개 있어요. <button class="btn btn-small" id="s-old">스크랩으로 옮기기</button></div>` : ""}
    <div class="filters"><input id="s-q" placeholder="🔍 제목·한 줄·내 생각에서 찾기" value="${esc(V.q)}" autocomplete="off">${sel("loc", V.loc, "전체 입지", LOCS.map(([k, n, i]) => [k, `${i} ${n}`]))}${regs.length ? sel("reg", V.reg, "전체 지역", regs.map((x) => [x, regionLabel(x) || x])) : ""}${yms.length > 1 ? sel("ym", V.ym, "모든 달", yms.map((m) => [m, `${+m.slice(0, 4)}년 ${+m.slice(5)}월`])) : ""}</div>
    ${listPart()}`;
}
export function bindScraps(cardClicks) {
  const c = $("content"), q = $("s-q"); if (!q) return; let tm;
  const rows = () => {
    cardClicks(); bindGist(c); c.querySelectorAll("[data-sg]").forEach((i) => i.addEventListener("focus", () => { V.keep = i.dataset.sg; }));      // 한 줄을 적은 뒤에도 "안 적은 것" 목록에서 바로 사라지지 않게
    c.querySelectorAll("[data-sl]").forEach((a) => a.onclick = (e) => e.stopPropagation());
    c.querySelectorAll("[data-se]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); openScrap(S.cards.get(b.dataset.se)); });
    c.querySelectorAll("[data-ss]").forEach((b) => b.onclick = () => { V.st = b.dataset.ss; V.n = 40; V.keep = ""; UI.render(); });
    const m = $("s-more"); if (m) m.onclick = () => { V.n += 40; redraw(); };
  };
  const redraw = () => { drawPart(listPart()); rows(); };
  rows();
  c.querySelectorAll("[data-sf]").forEach((s) => s.onchange = () => { V[s.dataset.sf] = s.value; V.n = 40; s.blur(); UI.render(); });
  q.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { if (!q.isConnected) return; V.q = q.value; V.n = 40; redraw(); }, 180); };
  const ob = $("s-old"); if (ob) ob.onclick = () => busy(ob, "옮기는 중…", async () => {
    const l = liveCards().filter(oldMemo); let n = 0;
    for (const x of l) {
      const m = /^([\s\S]*?)\n*출처: ([^\n]*)\n(https?:\/\/\S+)\s*$/.exec(x.body), d = /(\d{4})\. ?(\d{1,2})\. ?(\d{1,2})/.exec(m[2]), pub = d ? Date.parse(`${d[1]}-${d[2].padStart(2, "0")}-${d[3].padStart(2, "0")}T12:00:00+09:00`) : x.createdAt;
      if (await updateCard(x.id, { type: "scrap", body: m[1].trim(), gist: "", url: m[3], press: m[2].replace(/\s*\d{4}\..*$/, "").trim(), pub, nid: "", kws: [], free: (x.free || []).filter((f) => f !== "뉴스") })) n++;
    }
    toast(`⭐ ${n}개를 스크랩으로 옮겼어요`); UI.render();
  });
}
// 휴대폰의 공유하기로 들어왔을 때 (manifest.json 의 share_target): 주소에 담긴 제목·링크를 꺼내고 주소를 깨끗하게 함
export function takeShared() {
  const p = new URLSearchParams(location.search); if (!["st", "sx", "su"].some((k) => p.has(k))) return;
  const x = parseShared([p.get("st"), p.get("sx"), p.get("su")].filter(Boolean).join("\n")), t = T(p.get("st")); history.replaceState(null, "", location.pathname + "#/news/scrap");
  setTimeout(() => openScrap(null, { ...x, title: x.title || t, shared: true }), 300);
}
