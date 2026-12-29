// 임보 스튜디오 공통 도구 — 상태(S) · 고정 목록 · 알림 · 창 · 저장 · 쓰던 글 보관
import { esc } from "./search.js";
import { todayKST } from "./backup.js";

export const $ = (id) => document.getElementById(id);

// ───────── 고정 목록 ─────────
export const LOCS = [
  ["pop", "인구", "👥"], ["job", "직장", "🏢"], ["traffic", "교통", "🚇"], ["school", "학군", "🏫"],
  ["env", "환경", "🌳"], ["supply", "공급", "🏗"], ["hojae", "호재", "🚀"]
];
export const LOC = Object.fromEntries(LOCS.map(([k, n, i]) => [k, { n, i }]));
export const TYPES = {
  memo: ["⚡", "메모"], question: ["❓", "질문"], lecture: ["📖", "강의메모"],
  thought: ["💭", "생각"], excel: ["📊", "엑셀"], hojae: ["🚀", "호재"], scrap: ["⭐", "스크랩"]
};
export const EDITABLE_TYPES = ["memo", "question", "lecture", "thought"];
export const TRASH_DAYS = 30;
export const COURSES = ["기초반", "실전반", "지방투자기초반", "열반스쿨", "특강", "기타"];
export const SOURCES = ["강의 Q&A", "카페", "조모임", "임장 중", "내가 찾음", "기타"];

// 호재
export const HKINDS = { traffic: ["🚇", "교통"], job: ["🏢", "일자리"], dev: ["🏗", "개발"], env: ["🌳", "환경"], school: ["🏫", "학군"] };
export const KIND_LOC = { traffic: "traffic", job: "job", env: "env", school: "school" };
export const LEVELS = ["구상", "계획", "확정", "인허가", "착공", "완료", "무산"];
export const LEVEL_COLOR = ["#8A949B", "#7FB3E0", "#3D8BD9", "#3FB37F", "#F0A04B", "#E5484D", "#5E5E5E"];
export const DEFAULT_STAGES = {
  traffic: [["구상·공약", 0], ["계획 반영", 1], ["예타 통과", 2], ["기본·실시계획", 3], ["착공", 4], ["개통", 5], ["무산·보류", 6]],
  dev: [["정비구역 지정", 1], ["조합설립", 2], ["사업시행인가", 3], ["관리처분", 3], ["착공", 4], ["준공", 5], ["무산·보류", 6]],
  other: [["구상·발표", 0], ["계획 확정", 2], ["인허가", 3], ["착공", 4], ["완공", 5], ["무산·보류", 6]]
};

// ───────── 상태 ─────────
const LS = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 저장 공간이 없으면 넘어감 */ } }, del: (k) => { try { localStorage.removeItem(k); } catch (e) { /* 무시 */ } } };
export { LS };
export const S = {
  user: null, role: null,
  cards: new Map(),
  synonyms: [], criteria: {},
  region: LS.get("imbo.region") || "",
  incAll: LS.get("imbo.incAll") !== "0",
  q: "", qType: "",
  qf: { status: "", loc: "", text: "", sort: "status", dir: 1 }, lf: { src: "", loc: "", text: "", n: 30 },
  xdata: new Map(), xAll: false, xLoading: new Set(),
  news: new Map(), hstages: null, newsKw: [], newsEx: [], newsStatus: null, nf: "new",
  hv: { kind: "", view: "board", due: false, drawId: "" },
  xt: { id: "", sheet: 0, q: "", sort: -1, dir: 1, page: 0, regionOnly: true },
  maintained: false, warn: null, lastBackup: null, backupMeta: null,
  reports: new Map(), rpSec: "pop", reportTpl: null,
  loaded: { cards: false, reports: false }, setOk: {},
  unsent: 0
};
// 다른 파일의 화면 함수를 부르는 곳 (app.js 와 각 화면 파일이 채움): render, soft, part, openCard, openHojae, openBasket …
export const UI = {};
export const isOwner = () => S.role === "owner";
export const allCards = () => [...S.cards.values()];
export const liveCards = () => allCards().filter((c) => !c.deleted);

// ───────── 작은 도우미 ─────────
export const clone = (x) => JSON.parse(JSON.stringify(x));
export const newId = (p) => p + Math.random().toString(36).slice(2, 8);
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const man = (n) => (Math.abs(n) >= 10000 ? (Math.round(n / 1000) / 10).toLocaleString() + "만" : Math.round(n).toLocaleString());
export const pct = (a, b) => (a ? ((b - a) / a) * 100 : 0);
export const sgn = (n) => `${n > 0 ? "+" : ""}${Math.round(n).toLocaleString()}`;
export const sgnPct = (p) => `${p > 0 ? "+" : ""}${p.toFixed(1)}%`;
export const kmTxt = (km) => (km < 1 ? Math.round(km * 1000) + "m" : km.toFixed(1) + "km");
export const ymDot = (ym) => { const s = String(ym || ""); return s.length >= 6 ? `${s.slice(0, 4)}.${s.slice(4, 6)}` : s; };
export function haversine(a, b, c, d) {
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
export function fmtDate(ms) {
  if (!ms) return "";
  const d = new Date(ms), now = new Date();
  const md = `${d.getMonth() + 1}.${d.getDate()}`;
  return d.getFullYear() === now.getFullYear() ? md : `${String(d.getFullYear()).slice(2)}.${md}`;
}
export const fmtTime = (ms) => new Date(ms).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });
export const thisMonth = () => todayKST().slice(0, 7);
// 기준일("2025-03" 또는 "2025")이 1년 넘었는지
export function isStale(baseDate) {
  if (!baseDate) return false;
  const [y, m] = String(baseDate).split("-").map(Number);
  return (new Date().getFullYear() - y) * 12 + (new Date().getMonth() + 1 - (m || 12)) > 12;
}

// 카드·호재 이름과 단계
export function cardTitle(c) {
  if (c.type === "lecture") {
    const head = [c.course, c.round ? `${c.round}강` : ""].filter(Boolean).join(" ");
    const t = c.title || String(c.body || "").split("\n")[0].slice(0, 40) || "(강의명 없음)";
    return head ? `[${head}] ${t}` : t;
  }
  if (c.title) return c.title;
  const first = String(c.body || "").split("\n")[0].trim();
  return first.length > 40 ? first.slice(0, 40) + "…" : first || "(내용 없음)";
}
// 유튜브 영상을 보며 적은 카드: 맨 끝에 붙는 "▶ 제목 / 주소" 두 줄을 뺀 글 · 글 속의 [12:30] 시각들 · 초 → 12:30
export const ytBody = (c) => (c.yt ? String(c.body || "").replace(/\n*▶ [^\n]*\nhttps:\/\/www\.youtube\.com\/watch\?v=[\w-]+\s*$/, "") : c.body || "");
export const ytTimes = (t) => [...String(t || "").matchAll(/\[((?:\d{1,2}:)?\d{1,2}:\d{2})\][ \t]*([^\n[]*)/g)].map((m) => ({ s: m[1].split(":").reduce((a, x) => a * 60 + +x, 0), at: m[1], t: m[2].trim() }));
export const hms = (s) => { s = Math.floor(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? h + ":" + String(m).padStart(2, "0") : m}:${String(s % 60).padStart(2, "0")}`; };
export const byRecent = (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
const stageGroup = (kind) => (kind === "traffic" ? "traffic" : kind === "dev" ? "dev" : "other");
export const stagesOf = (kind) => (S.hstages && S.hstages[stageGroup(kind)]) || DEFAULT_STAGES[stageGroup(kind)];
export function levelOf(c) {
  const st = stagesOf(c.kind).find((s) => s[0] === c.stage);
  return st ? st[1] : 0;
}
export const hColor = (c) => LEVEL_COLOR[levelOf(c)];

// ───────── 알림 ─────────
let tTimer;
export function toast(msg, bad) {
  const t = $("toast");
  t.textContent = msg; t.className = "toast" + (bad ? " bad" : "");
  clearTimeout(tTimer); tTimer = setTimeout(() => t.classList.add("hidden"), Math.min(6000, 2200 + msg.length * 40));
}
export function errText(e) {
  const c = (e && e.code) || "";
  return { "permission-denied": "권한이 없어요 (Firebase 보안 규칙을 확인해 주세요)", unavailable: "인터넷 연결을 확인해 주세요", "resource-exhausted": "오늘 무료 사용량을 다 썼어요. 내일 다시 해 주세요",
    "invalid-argument": "저장할 수 없는 모양이거나 너무 커요" }[c] || c || (e && e.message) || "알 수 없는 오류";
}

// ───────── 창 ─────────
// guard: true 면 고친 내용이 있을 때 Esc·바깥 클릭·취소로 닫기 전에 물어봄
let M = { dirty: false, guard: false, onClose: null };
export function openModal(html, opt = {}) {
  $("sheet").oninput = $("sheet").onchange = null;
  $("sheet").innerHTML = html;
  $("sheet").classList.toggle("wide", !!opt.wide);
  $("sheet").scrollTop = 0;
  $("modal").classList.remove("hidden");
  const prev = M;
  M = { dirty: false, guard: !!opt.guard, onClose: opt.onClose || null };
  if (prev.onClose) prev.onClose();      // 창 위에 다른 창을 바로 열었을 때도 앞 창의 뒷정리를 함
  bindClose($("sheet"));
}
export const bindClose = (root) => root.querySelectorAll("[data-close]").forEach((b) => { b.onclick = () => askClose(); });
export function closeModal() {
  $("modal").classList.add("hidden"); $("sheet").innerHTML = "";
  const f = M.onClose; M = { dirty: false, guard: false, onClose: null };
  if (f) f();
}
export const modalOpen = () => !$("modal").classList.contains("hidden");
export const markDirty = () => { M.dirty = true; };
export const modalDirty = () => modalOpen() && M.guard && M.dirty;
export function askClose() {
  if (M.guard && M.dirty && !confirm("아직 저장하지 않은 내용이 있어요.\n닫으면 사라져요. 정말 닫을까요?")) return false;
  if (M.guard && M.dirty && M.discard) M.discard();
  closeModal();
  return true;
}
// 닫으면서 "버리기"를 고른 때 할 일 (쓰던 글 보관본 지우기)
export const onDiscard = (fn) => { M.discard = fn; };
$("sheet").addEventListener("input", markDirty);
$("sheet").addEventListener("change", markDirty);
let downOnBackdrop = false;
$("modal").addEventListener("mousedown", (e) => { downOnBackdrop = e.target === $("modal"); });
$("modal").addEventListener("click", (e) => { if (downOnBackdrop && e.target === $("modal")) askClose(); downOnBackdrop = false; });

// ───────── 저장 ─────────
// job: Firestore 쓰기를 시작하는 함수. 서버 확인을 잠깐만 기다리고, 오래 걸리면(인터넷 끊김) "local" 을 돌려줌.
// 이때 내용은 이 기기에 저장돼 있고, 인터넷이 돌아오면 저절로 올라가요.
export function commit(job) {
  let p;
  try { p = Promise.resolve(job()); } catch (e) { return Promise.reject(e); }
  let done = false;
  p.then(() => { done = true; }, () => { done = true; });
  const local = sleep(navigator.onLine === false ? 120 : 2500).then(() => "local");
  return Promise.race([p.then(() => "server"), local]).then((r) => {
    if (r === "local" && !done) {
      S.unsent++; netChip();
      p.then(() => { S.unsent--; netChip(); if (!S.unsent) toast("📶 기기에 저장해 둔 내용을 모두 올렸어요"); },
        (e) => { S.unsent--; netChip(); toast("저장하지 못했어요: " + errText(e), true); });
    }
    return r;
  });
}
export const savedMsg = (r, msg = "저장했어요") => (r === "local" ? "📴 이 기기에 저장했어요. 인터넷이 연결되면 저절로 올라가요" : msg);
// 버튼을 잠그고 실행 (두 번 눌러 두 장 생기는 일 막기)
export async function busy(btn, label, job) {
  if (!btn || btn.disabled) return undefined;
  const html = btn.innerHTML; btn.disabled = true; if (label) btn.textContent = label;
  try { return await job(); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = html; } }
}
// 위쪽 줄의 인터넷 표시
export function netChip() {
  const el = $("net-chip"); if (!el) return;
  const off = navigator.onLine === false;
  el.classList.toggle("hidden", !off && !S.unsent);
  el.textContent = off ? "📴 오프라인" : `⏫ 올리는 중 ${S.unsent}`;
  el.title = off ? "인터넷이 끊겼어요. 적은 내용은 이 기기에 저장되고, 연결되면 저절로 올라가요." : "기기에 저장해 둔 내용을 올리고 있어요.";
}
window.addEventListener("online", netChip); window.addEventListener("offline", netChip);

// ───────── 화면 다시 그리기 ─────────
// UI.render() : 사람이 눌러서 화면이 바뀔 때 — 바로 그림
// UI.soft()   : 자료가 바뀌었을 때(다른 기기·저장 확인) — 글을 쓰는 중이거나 누르는 중이면 끝날 때까지 기다렸다 그림
// data-keep="이름" 이 붙은 칸은 화면을 다시 그려도 적던 글이 남음. 저장한 뒤에는 forget("이름")
const keeps = new Map();
let pend = false, ptrDown = false, dragging = false, ptrT = 0, softT = 0;
const typing = () => {
  const a = document.activeElement;
  return !!(a && $("content").contains(a) && a.matches("textarea, select, input:not([type=checkbox]):not([type=radio]):not([type=file])"));
};
const hold = () => typing() || ptrDown || dragging;
function tryFlush() { if (pend && !hold()) { pend = false; UI.render(); } }
UI.soft = () => {
  if (hold()) { pend = true; return; }
  clearTimeout(softT); softT = setTimeout(() => { if (hold()) pend = true; else UI.render(); }, 20);
};
export const softDone = () => { pend = false; clearTimeout(softT); };
document.addEventListener("focusout", () => setTimeout(tryFlush, 0));
document.addEventListener("pointerdown", () => { ptrDown = true; clearTimeout(ptrT); }, true);
["pointerup", "pointercancel"].forEach((ev) => document.addEventListener(ev, (e) => {
  clearTimeout(ptrT); ptrT = setTimeout(() => { ptrDown = false; tryFlush(); }, e.pointerType === "mouse" ? 40 : 380);
}, true));
document.addEventListener("dragstart", () => { dragging = true; }, true);
["dragend", "drop"].forEach((ev) => document.addEventListener(ev, () => setTimeout(() => { dragging = false; tryFlush(); }, 60), true));

const remember = (e) => {
  const k = e.target.dataset && e.target.dataset.keep; if (!k) return;
  keeps.set(k, e.target.value);
  if (e.target.dataset.unsaved !== undefined) { const p = e.target.closest(".panel"); if (p) p.classList.add("unsaved"); }
};
$("content").addEventListener("input", remember);
$("content").addEventListener("change", remember);
export const forget = (...ks) => ks.forEach((k) => keeps.delete(k));
export const setKeep = (k, v) => keeps.set(k, v);
export const kept = (k) => keeps.get(k);
export const hasUnsaved = () => [...keeps.entries()].some(([k, v]) => k.startsWith("set:") && String(v).trim() !== "");

// 본문 바꾸기. same: 같은 화면을 다시 그리는 것이면 펼친 곳·스크롤 자리를 그대로 둠
export function drawContent(html, same) {
  const c = $("content");
  const sc = same ? [...c.querySelectorAll("[data-sk]")].map((el) => [el.dataset.sk, el.scrollLeft, el.scrollTop]) : [];
  const op = same ? [...c.querySelectorAll("details[data-d]")].map((d) => [d.dataset.d, d.open]) : [];
  c.innerHTML = html;
  c.querySelectorAll("[data-keep]").forEach((el) => {
    if (!keeps.has(el.dataset.keep)) return;
    const v = keeps.get(el.dataset.keep);
    if (v === el.value) return;
    el.value = v;
    if (el.dataset.unsaved !== undefined) { const p = el.closest(".panel"); if (p) p.classList.add("unsaved"); }
  });
  op.forEach(([k, o]) => { const d = c.querySelector(`details[data-d="${CSS.escape(k)}"]`); if (d) d.open = o; });
  sc.forEach(([k, l, t]) => { const el = c.querySelector(`[data-sk="${CSS.escape(k)}"]`); if (el) { el.scrollLeft = l; el.scrollTop = t; } });
}
// 찾기 칸에 글을 쓰는 동안에는 목록(data-part)만 바꿈 — 한글이 조합 중에 깨지지 않게
export function drawPart(html) {
  const tmp = document.createElement("div"); tmp.innerHTML = html;
  $("content").querySelectorAll("[data-part]").forEach((el) => { const n = tmp.querySelector(`[data-part="${el.dataset.part}"]`); if (n) el.replaceWith(n); });
}

// ───────── 쓰던 글 보관 (이 기기에만) ─────────
// 새로고침되거나 창이 꺼져도 다시 열면 이어 쓸 수 있게
const DK = "imbo.draft.";
export const drafts = {
  save(key, data) { LS.set(DK + key, JSON.stringify({ at: Date.now(), data })); },
  load(key) { try { const d = JSON.parse(LS.get(DK + key) || "null"); return d && Date.now() - d.at < 14 * 86400000 ? d : null; } catch (e) { return null; } },
  clear(key) { LS.del(DK + key); }
};
export function draftBar(key, onLoad) {
  const d = drafts.load(key); if (!d) return null;
  const el = document.createElement("div");
  el.className = "draftbar";
  el.innerHTML = `<span>🕘 저장하지 못한 글이 있어요 <span class="muted">(${esc(fmtTime(d.at))})</span></span><button class="btn btn-small btn-gold-s" type="button">이어 쓰기</button><button class="btn btn-small" type="button">버리기</button>`;
  const [a, b] = el.querySelectorAll("button");
  a.onclick = () => onLoad(d.data);
  b.onclick = () => { drafts.clear(key); el.remove(); };
  return el;
}
