// ▶ 유튜브 탭 — 등록한 채널의 새 영상 · 봤음 · 나중에 보기 · 보면서 메모(질문·강의·생각 카드로 저장)
//  · 유튜브 공식 사용법(YouTube Data API v3)으로 브라우저가 바로 받음. 채널 하나를 새로 볼 때 2단위, 하루 무료 10,000단위
//  · 내 열쇠(API 키)·채널·본 영상 기록은 users/{내 계정}/imboYt 에만 (본인만 읽고 쓰는 자리). 영상 목록은 이 기기에만 잠깐 둠
import { db, F } from "./fb.js";
import { esc } from "./search.js";
import { $, S, UI, LS, LOCS, TYPES, commit, savedMsg, toast, errText, busy, drawPart, fmtDate, liveCards, cardTitle, openModal, drafts, ytBody, ytTimes, hms } from "./core.js";
import { saveCard, openCard, regionSelect } from "./cards.js";

const API = "https://www.googleapis.com/youtube/v3/", WEOLBU = { id: "UCDSj40X9FFUAnx1nv7gQhcA", t: "월급쟁이부자들TV" };
const PROJECT = "apt-dashboard-pro", GC = (p) => `https://console.cloud.google.com/${p}?project=${PROJECT}`;
const CACHE = "imbo.yt.cache", STALE = 30 * 60000, SHORT = 180, FRESH = 30 * 86400000, KEEP = 400;
const Y = { ready: false, key: "", chs: [WEOLBU], short: true, seen: new Set(), later: [], at: 0, v: [], next: {}, err: "", busy: false };
const V = { ch: "", st: "new", q: "", n: 24, set: false, find: null };
const ref = (id) => F.doc(db, "users", S.user.uid, "imboYt", id);
const J = (t, no) => { try { return JSON.parse(t) ?? no; } catch (e) { return no; } };

// ───────── 자료 듣기 · 저장 ─────────
export function startYt() {
  const c = J(LS.get(CACHE), null);
  if (c && c.uid === S.user.uid && Date.now() - c.at < 29 * 86400000) { Y.at = c.at; Y.v = c.v || []; Y.next = c.next || {}; }
  F.onSnapshot(ref("main"), (s) => {
    if (!s.exists() && s.metadata.fromCache) return;
    const d = s.exists() ? s.data() : {}, first = !Y.ready;
    Y.ready = true; Y.key = d.key || ""; Y.chs = d.chs ? J(d.chs, [WEOLBU]) : [WEOLBU]; Y.short = d.short !== false;
    if (first && Y.key && Date.now() - Y.at > 3 * 3600000) refresh();       // 홈의 숫자가 너무 오래되지 않게
    UI.soft();
  }, (e) => { Y.ready = true; Y.err = errText(e); UI.soft(); });
  F.onSnapshot(ref("state"), (s) => { if (!s.exists()) return; const d = s.data(); Y.seen = new Set(J(d.seen, [])); Y.later = J(d.later, []); UI.soft(); }, () => {});
}
const put = (id, data, msg) => commit(() => F.setDoc(ref(id), data)).then((how) => { if (msg) toast(savedMsg(how, msg)); return true; }, (e) => { toast("저장 실패: " + errText(e), true); return false; });
const saveMain = (msg) => put("main", { key: Y.key, chs: JSON.stringify(Y.chs), short: Y.short }, msg);
const saveState = (msg) => put("state", { seen: JSON.stringify([...Y.seen].slice(-3000)), later: JSON.stringify(Y.later.slice(0, 200)) }, msg);
const keepCache = () => LS.set(CACHE, JSON.stringify({ uid: S.user.uid, at: Y.at, v: Y.v.slice(0, KEEP), next: Y.next }));

// ───────── 유튜브에서 받기 ─────────
const WHY = [[/API_KEY_INVALID|keyInvalid|API key not valid/i, "열쇠(API 키)가 맞지 않아요. ⚙에서 다시 붙여넣어 주세요"], [/REFERRER|referer/i, "열쇠의 웹사이트 제한에 이 주소가 없어요. https://ascenascen.github.io/* 를 넣어 주세요 (저장 뒤 5분쯤 걸릴 수 있어요)"],
  [/SERVICE_DISABLED|accessNotConfigured|has not been used|is disabled/i, "YouTube Data API v3가 아직 켜지지 않았어요. ⚙의 1번 단계에서 ‘사용’을 눌러 주세요 (켠 뒤 몇 분 걸려요)"],
  [/SERVICE_BLOCKED|are blocked/i, "열쇠의 API 제한에 YouTube Data API v3가 빠져 있어요. 열쇠 설정에서 골라 주세요"], [/quota|rateLimit/i, "하루 무료 사용량을 다 썼어요. 한국 시간 오후 4~5시쯤 다시 채워져요"], [/playlistNotFound|channelNotFound/i, "채널의 영상 목록을 찾지 못했어요"]];
async function api(path, q, key = Y.key) {
  let r; const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000);
  try { r = await fetch(`${API}${path}?${new URLSearchParams({ ...q, key })}`, { signal: ac.signal, referrerPolicy: "strict-origin-when-cross-origin" }); }
  catch (e) { throw new Error("유튜브에 연결하지 못했어요. 인터넷을 확인해 주세요"); } finally { clearTimeout(t); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const s = JSON.stringify(d.error || {}), w = WHY.find(([re]) => re.test(s)); throw new Error(w ? w[1] : `유튜브 응답 오류 (${r.status})`); }
  return d;
}
const secs = (iso) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || ""); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };
const dur = (s) => (s ? `${s >= 3600 ? Math.floor(s / 3600) + ":" : ""}${s >= 3600 ? String(Math.floor(s / 60) % 60).padStart(2, "0") : Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");
const chOf = async (q, key) => { const c = ((await api("channels", { part: "snippet,contentDetails", ...q }, key)).items || [])[0]; return c ? { id: c.id, t: c.snippet.title, up: c.contentDetails.relatedPlaylists.uploads } : null; };
async function page(ch, tok = "") {
  const d = await api("playlistItems", { part: "snippet,contentDetails", playlistId: ch.up, maxResults: 50, ...(tok ? { pageToken: tok } : {}) });
  const l = (d.items || []).filter((x) => x.contentDetails && x.contentDetails.videoPublishedAt).map((x) => ({ id: x.contentDetails.videoId, t: x.snippet.title, ch: ch.id, p: Date.parse(x.contentDetails.videoPublishedAt), d: 0 }));   // 비공개·지운 영상은 날짜가 없음
  if (l.length) { const m = new Map(((await api("videos", { part: "contentDetails,snippet", id: l.map((x) => x.id).join() })).items || []).map((x) => [x.id, x])); l.forEach((x) => { const v = m.get(x.id); if (v) { x.d = secs(v.contentDetails.duration); if (v.snippet.liveBroadcastContent !== "none") x.live = v.snippet.liveBroadcastContent; } }); }
  return { l, next: d.nextPageToken || "" };
}
const mix = (l) => { const m = new Map(Y.v.map((x) => [x.id, x])); l.forEach((x) => m.set(x.id, x)); Y.v = [...m.values()].sort((a, b) => b.p - a.p); };
export async function refresh() {
  if (Y.busy || !Y.key) return; Y.busy = true; Y.err = ""; UI.soft();
  let fixed = false; const bad = [];
  for (const ch of Y.chs) {
    try {
      if (!ch.up) { const c = await chOf({ id: ch.id }); if (!c) throw new Error("채널을 찾지 못했어요"); Object.assign(ch, c); fixed = true; }
      const { l, next } = await page(ch); mix(l); if (!(ch.id in Y.next)) Y.next[ch.id] = next;
    } catch (e) { bad.push([ch.t, e.message]); }
  }
  Y.busy = false; if (bad.length < Y.chs.length) Y.at = Date.now();
  Y.err = !bad.length ? "" : new Set(bad.map((x) => x[1])).size === 1 && bad.length === Y.chs.length ? bad[0][1] : bad.map(([t, m]) => `${t}: ${m}`).join(" · ");
  keepCache(); if (fixed) saveMain(); UI.soft();
}

// ───────── 화면 ─────────
const isShort = (v) => v.d > 0 && v.d <= SHORT && !v.live;
const nameOf = (id) => (Y.chs.find((c) => c.id === id) || {}).t || "";
const pool = () => { const ids = new Set(Y.chs.map((c) => c.id)); return Y.v.filter((v) => ids.has(v.ch) && !(Y.short && isShort(v))); };
const isNew = (v) => !Y.seen.has(v.id) && Date.now() - v.p < FRESH;
export const newVideoList = () => (Y.key ? pool().filter(isNew) : []);
export const newVideos = () => (Y.key ? pool().filter(isNew).length : 0);
const inSt = { new: isNew, all: () => true, seen: (v) => Y.seen.has(v.id) };
function picked() {
  const q = V.q.trim().toLowerCase().split(/\s+/).filter(Boolean), base = V.st === "later" ? Y.later : pool();
  return base.filter((v) => (!V.ch || v.ch === V.ch) && (q.length && V.st !== "later" ? true : (inSt[V.st] || inSt.all)(v)) && q.every((w) => v.t.toLowerCase().includes(w)));
}
const memosOf = (id) => liveCards().filter((c) => c.yt === id);
function cardHTML(v) {
  const seen = Y.seen.has(v.id), late = Y.later.some((x) => x.id === v.id), m = memosOf(v.id).length;
  return `<div class="ytc ${seen ? "seen" : ""}"><button class="ytt" data-yo="${esc(v.id)}" aria-label="${esc(v.t)} 보기"><img loading="lazy" src="https://i.ytimg.com/vi/${esc(v.id)}/mqdefault.jpg" alt="">${v.live ? `<span class="ytd live">${v.live === "upcoming" ? "예정" : "라이브"}</span>` : v.d ? `<span class="ytd">${dur(v.d)}</span>` : ""}${isNew(v) ? `<span class="ytn">NEW</span>` : ""}</button>
    <div class="ytb"><button class="ytl" data-yo="${esc(v.id)}">${esc(v.t)}</button><div class="muted small">${Y.chs.length > 1 ? esc(nameOf(v.ch)) + " · " : ""}${fmtDate(v.p)}${m ? ` · 📝 ${m}` : ""}</div>
      <div class="row"><button class="pill sm ${late ? "on2" : ""}" data-yl="${esc(v.id)}" aria-pressed="${late}">${late ? "⏰ 담아 둠" : "⏰ 나중에"}</button><button class="pill sm ${seen ? "on2" : ""}" data-ys="${esc(v.id)}" aria-pressed="${seen}">${seen ? "✓ 봤음" : "봤어요"}</button></div></div></div>`;
}
function listPart() {
  const list = picked(), all = pool().filter((v) => !V.ch || v.ch === V.ch), q = V.q.trim(), more = (V.ch ? [V.ch] : Y.chs.map((c) => c.id)).some((id) => Y.next[id]);
  return `<div data-part="ylist">
    <div class="pills">${[["new", `🆕 안 본 새 영상 ${all.filter(isNew).length}`], ["later", `⏰ 나중에 보기 ${Y.later.filter((v) => !V.ch || v.ch === V.ch).length}`], ["all", "전체"], ["seen", "✓ 본 영상"]].map(([k, n]) => `<button class="pill sm ${V.st === k ? "on" : ""}" data-yf="${k}">${n}</button>`).join("")}
      ${V.st === "new" && !q && list.length ? `<button class="btn btn-small" id="y-allseen">✓ 모두 봤음으로</button>` : ""}</div>
    ${list.length ? `<div class="ytg">${list.slice(0, V.n).map(cardHTML).join("")}</div>` : `<div class="empty">${Y.busy && !Y.v.length ? "유튜브에서 영상을 받는 중…" : q ? "찾는 영상이 없어요. 아래 ‘지난 영상 더 받기’를 누르면 더 예전 영상까지 찾아요." : V.st === "new" ? "새 영상을 모두 봤어요 👍" : V.st === "later" ? "영상에서 ⏰ 나중에를 누르면 여기에 모여요." : "영상이 없어요."}</div>`}
    <div class="row mt">${list.length > V.n ? `<button class="btn" id="y-more">더 보기 (${list.length - V.n}개)</button>` : ""}${more && ["all", "new", "seen"].includes(V.st) && list.length <= V.n && (V.st === "all" || q) ? `<button class="btn" id="y-old">지난 영상 더 받기</button>` : ""}</div></div>`;
}
const step = (n, t) => `<li><b>${n}</b><div>${t}</div></li>`, a = (h, t) => `<a class="btn btn-small" target="_blank" rel="noopener" href="${esc(h)}">${t} ↗</a>`;
const keyHelp = () => `<ol class="steps">
    ${step("유튜브 기능 켜기", `${a(GC("apis/library/youtube.googleapis.com"), "YouTube Data API v3 열기")} 를 눌러 파란 <b>사용</b> 단추를 눌러요. <span class="muted">(이미 ‘관리’라고 나오면 켜져 있는 거예요)</span>`)}
    ${step("열쇠 만들기", `${a(GC("apis/credentials"), "사용자 인증 정보 열기")} 에서 <b>+ 사용자 인증 정보 만들기 → API 키</b>를 눌러요.`)}
    ${step("이 사이트에서만 쓰게 잠그기", `<b>애플리케이션 제한사항</b>은 <b>웹사이트</b>를 고르고 <code>https://ascenascen.github.io/*</code> 를 추가해요. <b>API 제한사항</b>은 <b>키 제한</b>을 고르고 <b>YouTube Data API v3</b>만 체크한 뒤 저장(만들기)해요.`)}
    ${step("붙여넣기", `나온 열쇠(AIza로 시작하는 글자)를 복사해서 아래 칸에 붙여넣어요.`)}</ol>
    <p class="muted small">돈은 들지 않아요. 결제 카드를 넣으라는 화면이 나오면 넣지 말고 닫아 주세요. 다른 열쇠(Firebase·카카오)는 건드리지 마세요. 열쇠는 내 계정 자리에만 저장돼서 허용한 사람에게도 보이지 않아요.</p>`;
const keyBox = () => `<div class="row"><input id="y-key" class="inp" type="password" autocomplete="off" spellcheck="false" placeholder="AIza… 로 시작하는 열쇠"><button class="btn btn-gold-s" id="y-key-go">${Y.key ? "열쇠 바꾸기" : "연결하기"}</button></div>`;
function setHTML() {
  return `<div class="panel yset"><div class="lbl0">📺 내 채널</div>
    <div class="kwl">${Y.chs.map((c) => `<span class="chip kwc">${esc(c.t)}<button class="x tiny" data-yx="${esc(c.id)}" aria-label="${esc(c.t)} 빼기">✕</button></span>`).join("") || `<span class="muted small">채널을 추가해 주세요</span>`}</div>
    <div class="row"><input id="y-ch" class="inp" maxlength="120" placeholder="채널 이름, @핸들, 또는 채널 주소" enterkeyhint="search"><button class="btn btn-gold-s" id="y-ch-go">＋ 채널 추가</button></div>
    ${V.find ? `<div class="kwl idea"><span class="muted small">어느 채널인가요?</span>${V.find.map((c, i) => `<button class="pill sm" data-yp="${i}">＋ ${esc(c.t)}</button>`).join("") || `<span class="muted small">찾지 못했어요. 채널 주소를 붙여넣어 보세요.</span>`}</div>` : ""}
    <label class="chk mt"><input type="checkbox" id="y-short" ${Y.short ? "checked" : ""}> 쇼츠 숨기기 <span class="muted small">(3분 이하 영상)</span></label>
    <details class="hist mt" data-d="ykey"><summary>🔑 유튜브 열쇠 바꾸기</summary><div class="hitem">${keyHelp()}${keyBox()}</div></details></div>`;
}
export function viewYt() {
  const head = (x = "") => `<div class="head"><h2>▶ 유튜브</h2><div class="btns">${x}</div></div>`;
  if (!Y.ready) return head() + `<div class="empty">불러오는 중…</div>`;
  if (!Y.key) return head() + `<div class="panel"><h3>처음 한 번만 연결해 주세요 (약 5분)</h3><p>유튜브가 새 영상 목록을 주려면 <b>열쇠(API 키)</b>가 하나 필요해요. 연결하면 <b>월급쟁이부자들TV</b>의 새 영상이 바로 나와요.</p>${keyHelp()}${keyBox()}${Y.err ? `<p class="bad">⚠ ${esc(Y.err)}</p>` : ""}</div>`;
  if (!Y.busy && Date.now() - Y.at > STALE && Date.now() - (Y.tried || 0) > 60000) { Y.tried = Date.now(); setTimeout(refresh, 0); }
  const pill = (id, t) => { const n = pool().filter((v) => (!id || v.ch === id) && isNew(v)).length; return `<button class="pill ${V.ch === id ? "on" : ""}" data-yc="${esc(id)}">${esc(t)}${n ? ` <b>${n}</b>` : ""}</button>`; };
  return head(`<button class="btn btn-small" id="y-re" ${Y.busy ? "disabled" : ""}>${Y.busy ? "받는 중…" : "↻ 새로 받기"}</button><button class="btn btn-small ${V.set ? "on" : ""}" id="y-set" aria-expanded="${V.set}">⚙ 채널 관리</button>`) + `
    ${Y.err ? `<div class="note nbad">⚠ ${esc(Y.err)}${Y.v.length ? " · 아래는 전에 받아 둔 목록이에요" : ""}</div>` : Y.at ? `<div class="muted small ytat">${new Date(Y.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" })}에 받았어요 · 최근 30일 안의 안 본 영상이 “새 영상”이에요</div>` : ""}
    ${V.set ? setHTML() : ""}
    ${Y.chs.length > 1 ? `<div class="pills">${pill("", "전체 채널")}${Y.chs.map((c) => pill(c.id, c.t)).join("")}</div>` : ""}
    <div class="filters"><input id="y-q" placeholder="🔍 영상 제목에서 찾기" value="${esc(V.q)}" autocomplete="off"></div>
    ${listPart()}`;
}

// ───────── 영상 창: 보면서 메모 ─────────
const vById = (id) => Y.v.find((x) => x.id === id) || Y.later.find((x) => x.id === id);
const slim = ({ id, t, ch, p, d }) => ({ id, t, ch, p, d });
// 유튜브 재생기(공식 IFrame API): 지금 몇 분인지 묻고 원하는 곳으로 옮기는 데만 씀. 못 불러와도 영상은 그대로 볼 수 있음
let ytApi = null;
const loadApi = () => ytApi || (ytApi = new Promise((ok) => {
  if (window.YT && window.YT.Player) return ok(window.YT);
  const old = window.onYouTubeIframeAPIReady, fail = () => { ytApi = null; ok(null); }; window.onYouTubeIframeAPIReady = () => { if (old) old(); ok(window.YT); };
  const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; s.onerror = fail; document.head.appendChild(s); setTimeout(() => { if (!window.YT || !window.YT.Player) fail(); }, 12000);
}));
const noteOf = (id) => memosOf(id).filter((c) => c.type === "lecture").sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null;
const KINDS = { lecture: ["📖 강의노트", "노트 저장", "· 영상을 보며 배운 것을 적으세요. 영상 하나에 노트 하나로 이어서 적어요."], question: ["❓ 질문", "질문으로 저장", "첫 줄이 질문이 돼요. 아래 줄에는 배경을 적어 두세요."], thought: ["💭 생각", "생각으로 저장", "내 투자에 어떻게 적용할지 적어 보세요."] };
export function openVideo(id, meta = null, at = null) {
  const v = vById(id) || meta || { id, t: "유튜브 영상", ch: "", p: 0, d: 0 }, DK = "yt:" + id, url = `https://www.youtube.com/watch?v=${id}`, d0 = (drafts.load(DK) || {}).data;
  const n0 = noteOf(id), tag = { locs: [...((n0 && n0.locs) || [])], region: (n0 && n0.region) || "" }, base = () => { const n = noteOf(id); return n ? ytBody(n) : ""; };
  const buf = { lecture: base(), question: "", thought: "" }; let seen = n0 ? n0.updatedAt : 0, ty = "lecture", P = null, timer = 0;
  if (d0) { if (d0.b) { Object.assign(buf, d0.b); ty = d0.ty || ty; if (d0.b.lecture !== undefined) seen = d0.seen ?? seen; } else if (d0.t) { ty = KINDS[d0.ty] ? d0.ty : "lecture"; buf[ty] = ty === "lecture" && buf.lecture ? `${buf.lecture}\n${d0.t}` : d0.t; } }
  const src = `https://www.youtube.com/embed/${encodeURIComponent(id)}?rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`, from = (s) => (s === null ? "" : `&start=${Math.floor(s)}&autoplay=1`);
  openModal(`<div class="sheet-h ythd"><span>${esc(v.t)}</span><button class="x" data-close>✕</button></div>
    <div class="ytv"><div class="ytl0"><div class="ytf"><iframe id="y-frame" src="${esc(src + from(at))}" title="${esc(v.t)}" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" allowfullscreen></iframe></div>
      <div class="row wrap ytact"><button class="btn btn-small" id="y-seen"></button><button class="btn btn-small" id="y-late"></button><a class="btn btn-small" target="_blank" rel="noopener" href="${esc(url)}">유튜브에서 보기 ↗</a></div><div class="linkchips" id="y-times"></div></div>
    <div class="ytm"><div class="pills nomb">${Object.entries(KINDS).map(([k, x]) => `<button class="pill sm" data-yt="${k}">${x[0]}</button>`).join("")}</div>
      <textarea id="y-memo" class="inp" rows="9"></textarea>
      <div class="row wrap"><button class="btn btn-small" id="y-now" title="지금 재생 중인 시각을 글에 넣어요">⏱ 지금 시각 넣기</button><span class="spacer"></span><button class="btn btn-gold-s" id="y-save"></button></div>
      <div class="ytags"><div class="lbl0 small">꼬리표 <span class="muted">— 붙이면 그 입지의 임보 장표에 나와요</span></div><div class="pills nomb">${LOCS.map(([k, n, i]) => `<button class="pill sm ${tag.locs.includes(k) ? "on" : ""}" data-yk="${k}">${i} ${n}</button>`).join("")}</div><select id="y-reg" class="inp"></select></div>
      <div class="linkchips" id="y-memos"></div></div></div>`, { wide: true, onClose: () => { clearInterval(timer); P = null; } });
  const el = $("y-memo"), sheet = $("sheet"), alive = () => el.isConnected;
  const drawSeen = () => { $("y-seen").textContent = Y.seen.has(id) ? "✓ 봤음 (풀기)" : "봤어요"; };
  const mark = (on) => { if (on) Y.seen.add(id); else Y.seen.delete(id); saveState(); drawSeen(); UI.soft(); };
  drawSeen(); $("y-seen").onclick = () => mark(!Y.seen.has(id));
  const late = () => { $("y-late").textContent = Y.later.some((x) => x.id === id) ? "⏰ 나중에 보기에서 빼기" : "⏰ 나중에 보기"; };
  late(); $("y-late").onclick = () => { toggleLater(v); late(); };
  // 재생 시각
  const jump = (s) => { if (P && P.seekTo) { P.seekTo(s, true); if (P.playVideo) P.playVideo(); } else $("y-frame").src = src + from(s); };
  loadApi().then((YT) => { if (!YT || !alive()) return; const p = new YT.Player($("y-frame"), { events: { onReady: () => { P = p; } } }); });
  if (!v.live) timer = setInterval(() => { if (!alive()) return clearInterval(timer); if (!P || !P.getDuration || Y.seen.has(id)) return; const d = P.getDuration(); if (d > 0 && P.getCurrentTime() / d >= 0.9) { mark(true); toast("✓ 끝까지 봐서 ‘봤음’으로 바꿨어요"); } }, 3000);
  const times = () => { const l = ytTimes(el.value); $("y-times").innerHTML = l.map((t) => `<button class="chip lnkc" data-ygo="${t.s}">⏱ ${t.at}${t.t ? " " + esc(t.t.slice(0, 22)) : ""}</button>`).join(""); $("y-times").querySelectorAll("[data-ygo]").forEach((b) => b.onclick = () => jump(+b.dataset.ygo)); };
  $("y-now").onclick = () => {
    if (!P || !P.getCurrentTime) return toast("영상이 아직 준비되지 않았어요. 재생한 뒤 다시 누르거나 [12:30]처럼 직접 적어도 돼요", true);
    const a = el.selectionStart, s = el.value, pre = a && s[a - 1] !== "\n" ? "\n" : ""; el.setRangeText(`${pre}[${hms(P.getCurrentTime())}] `, a, el.selectionEnd, "end"); el.focus(); el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  // 글: 종류마다 따로 기억하고, 저장 전 글은 이 기기에 보관
  const keep = () => { const b = {}; if (buf.lecture !== base()) b.lecture = buf.lecture; ["question", "thought"].forEach((k) => { if (buf[k].trim()) b[k] = buf[k]; }); if (Object.keys(b).length) drafts.save(DK, { b, ty, seen }); else drafts.clear(DK); };
  const pick = (k) => { ty = k; el.value = buf[k]; el.placeholder = KINDS[k][2]; $("y-save").textContent = KINDS[k][1]; sheet.querySelectorAll("[data-yt]").forEach((x) => x.classList.toggle("on", x.dataset.yt === k)); times(); };
  pick(ty); sheet.querySelectorAll("[data-yt]").forEach((b) => b.onclick = () => { pick(b.dataset.yt); keep(); });
  el.oninput = () => { buf[ty] = el.value; keep(); times(); };
  sheet.querySelectorAll("[data-yk]").forEach((b) => b.onclick = () => { const k = b.dataset.yk; tag.locs = tag.locs.includes(k) ? tag.locs.filter((x) => x !== k) : [...tag.locs, k]; b.classList.toggle("on"); });
  regionSelect($("y-reg"), tag.region, false); $("y-reg").onchange = () => { tag.region = $("y-reg").value; };
  const memos = () => { if (!alive()) return; const n = noteOf(id), l = memosOf(id).filter((c) => c !== n); $("y-memos").innerHTML = l.length ? `<span class="muted small">이 영상에서 적은 것</span>${l.map((c) => `<button class="chip lnkc" data-ym="${c.id}">${TYPES[c.type][0]} ${esc(cardTitle(c))}</button>`).join("")}` : ""; $("y-memos").querySelectorAll("[data-ym]").forEach((b) => b.onclick = () => openCard(S.cards.get(b.dataset.ym))); };
  memos();
  $("y-save").onclick = () => busy($("y-save"), "저장 중…", async () => {
    const k = ty, txt = el.value.trim(), n = noteOf(id), link = `▶ ${v.t}\n${url}`, tags = { locs: [...tag.locs], region: tag.region };
    if (!txt) return toast(k === "lecture" && n ? "노트를 지우려면 질문·강의 탭에서 노트를 열고 🗑를 눌러 주세요" : "내용을 먼저 적어 주세요", true);
    const make = (x) => saveCard(null, { type: k, title: "", locs: tags.locs, region: tags.region, free: ["유튜브"], private: false, answers: [], status: "open", star: false, lecture: "", course: "", teacher: "", round: "", links: [], history: [], yt: id, ...x });
    let how;
    if (k === "lecture") how = n ? await saveCard(n, { body: `${txt}\n\n${link}`, ...tags }, seen) : await make({ title: v.t, body: `${txt}\n\n${link}`, teacher: nameOf(v.ch) });
    else if (k === "question") { const [first, ...rest] = txt.split("\n"); how = await make({ title: first.trim(), body: [rest.join("\n").trim(), link].filter(Boolean).join("\n\n"), lecture: v.t, lec: n ? n.id : "" }); }
    else how = await make({ body: `${txt}\n\n${link}` });
    if (!how) return;
    if (k === "lecture") { seen = Date.now() + 1000; buf.lecture = txt; } else buf[k] = "";
    if (alive() && ty === k) { el.value = buf[k]; times(); }
    toast(savedMsg(how, k === "lecture" ? "📖 강의노트에 저장했어요" : k === "question" ? "❓ 질문에 저장했어요" : "💭 생각에 저장했어요"));
    setTimeout(() => { keep(); memos(); UI.soft(); }, 300);
  });
}
function toggleLater(v) {
  const on = Y.later.some((x) => x.id === v.id); Y.later = on ? Y.later.filter((x) => x.id !== v.id) : [slim(v), ...Y.later];
  saveState(on ? "나중에 보기에서 뺐어요" : "⏰ 나중에 보기에 담았어요"); UI.render();
}

// ───────── 이벤트 ─────────
function bindList() {
  const c = $("content"), on = (q, f) => c.querySelectorAll(q).forEach((b) => b.onclick = () => f(b)), one = (id, f) => { const b = $(id); if (b) b.onclick = () => f(b); };
  on("[data-yo]", (b) => openVideo(b.dataset.yo)); on("[data-yl]", (b) => toggleLater(vById(b.dataset.yl)));
  on("[data-ys]", (b) => { const id = b.dataset.ys; if (Y.seen.has(id)) Y.seen.delete(id); else Y.seen.add(id); saveState(); UI.render(); });
  on("[data-yf]", (b) => { V.st = b.dataset.yf; V.n = 24; UI.render(); });
  one("y-more", () => { V.n += 24; drawPart(listPart()); bindList(); });
  one("y-allseen", () => { const l = picked(); l.forEach((v) => Y.seen.add(v.id)); saveState(`${l.length}개를 봤음으로 바꿨어요`); UI.render(); });
  one("y-old", (b) => busy(b, "받는 중…", async () => {
    try { for (const ch of Y.chs.filter((x) => (!V.ch || x.id === V.ch) && Y.next[x.id])) { const { l, next } = await page(ch, Y.next[ch.id]); mix(l); Y.next[ch.id] = next; } V.n += 48; } catch (e) { toast(e.message, true); }
    drawPart(listPart()); bindList();
  }));
}
// 붙여넣은 글자 → 채널 (주소 · @핸들 · UC번호 · 이름)
async function findCh(t) {
  const s = decodeURIComponent(t.trim()), id = /(UC[\w-]{22})/.exec(s), h = /@([^\s/?#]+)/.exec(s);
  if (id) return [await chOf({ id: id[1] })].filter(Boolean);
  if (h) return [await chOf({ forHandle: h[1] })].filter(Boolean);
  if (/^https?:|youtu/i.test(s)) throw new Error("채널 주소를 붙여넣어 주세요 (youtube.com/@이름 모양)");
  const l = (await api("search", { part: "snippet", type: "channel", q: s, maxResults: 5 })).items || [];
  return l.map((x) => ({ id: x.snippet.channelId || x.id.channelId, t: plain(x.snippet.title) }));
}
// 찾기 결과의 제목은 &amp; 처럼 바뀌어 옴 → 원래 글자로
const plain = (t) => { const x = document.createElement("textarea"); x.innerHTML = t; return x.value; };
async function addCh(c) {
  if (Y.chs.some((x) => x.id === c.id)) return toast("이미 있는 채널이에요", true);
  if (Y.chs.length >= 15) return toast("채널은 15개까지 넣을 수 있어요", true);
  Y.chs = [...Y.chs, { id: c.id, t: c.t, ...(c.up ? { up: c.up } : {}) }]; V.find = null; await saveMain(`📺 ${c.t} 채널을 추가했어요`); await refresh();
}
export function bindYt() {
  const c = $("content"), kg = $("y-key-go");
  if (kg) kg.onclick = () => busy(kg, "확인 중…", async () => {
    const k = $("y-key").value.trim(); if (!/^[\w.-]{20,}$/.test(k)) return toast("열쇠를 다시 확인해 주세요. 앞뒤 빈칸 없이 전부 복사해야 해요", true);
    try { await chOf({ id: WEOLBU.id }, k); } catch (e) { return toast("연결 실패: " + e.message, true); }     // 되는 열쇠인지 먼저 확인하고 저장
    $("y-key").blur(); Y.key = k; Y.err = ""; Y.at = 0; if (await saveMain("▶ 유튜브를 연결했어요")) await refresh(); UI.render();
  });
  if (!$("y-q")) return;
  bindList();
  $("y-re").onclick = () => refresh(); $("y-set").onclick = () => { V.set = !V.set; V.find = null; UI.render(); };
  c.querySelectorAll("[data-yc]").forEach((b) => b.onclick = () => { V.ch = b.dataset.yc; V.n = 24; UI.render(); });
  let tm; const q = $("y-q"); q.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { if (!q.isConnected) return; V.q = q.value; V.n = 24; drawPart(listPart()); bindList(); }, 180); };
  if (!V.set) return;
  $("y-short").onchange = (e) => { Y.short = e.target.checked; saveMain(); UI.render(); };
  const go = $("y-ch-go"), add = () => busy(go, "찾는 중…", async () => {
    const t = $("y-ch").value.trim(); if (!t) return toast("채널 이름이나 주소를 적어 주세요", true);
    try { const l = await findCh(t); $("y-ch").blur(); if (l.length === 1) return await addCh(l[0]); V.find = l; UI.render(); } catch (e) { toast(e.message, true); }
  });
  go.onclick = add; $("y-ch").onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) add(); };
  c.querySelectorAll("[data-yp]").forEach((b) => b.onclick = () => addCh(V.find[+b.dataset.yp]).then(() => UI.render()));
  c.querySelectorAll("[data-yx]").forEach((b) => b.onclick = () => { const x = Y.chs.find((y) => y.id === b.dataset.yx); if (!confirm(`${x.t} 채널을 뺄까요? 적어 둔 메모 카드는 그대로 남아요.`)) return; Y.chs = Y.chs.filter((y) => y !== x); if (V.ch === x.id) V.ch = ""; delete Y.next[x.id]; saveMain("채널을 뺐어요"); UI.render(); });
}
