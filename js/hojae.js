// 🚀 호재 — 단계 보드 · 타임라인 · 지도 · 호재 카드 · 📰 뉴스
import { db, F } from "./fb.js";
import { regionLabel, regionFull } from "./regions.js";
import { esc } from "./search.js";
import { todayKST } from "./backup.js";
import { $, S, UI, isOwner, liveCards, byRecent, clone, HKINDS, KIND_LOC, LEVELS, LEVEL_COLOR, stagesOf, levelOf, hColor, thisMonth, haversine, kmTxt,
  openModal, closeModal, toast, errText, commit, savedMsg, busy, markDirty, drafts, draftBar, onDiscard } from "./core.js";
import { defaultSec } from "./report.js";
import { loadKakao, K, okStatus, centerOn } from "./kakao.js";
import { regionSelect, saveCard, updateCard, critPanel } from "./cards.js";

const todayISO = () => todayKST();
export const isDue = (c) => c.type === "hojae" && c.nextCheck && c.nextCheck <= thisMonth();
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
  const t = `처음 ${esc(c.planFirst)} → 지금 ${esc(c.planNow)}`;
  return d > 0 ? `${t} <b class="late">(${d % 1 ? d : Math.round(d)}년 지연)</b>` : d < 0 ? `${t} (앞당겨짐)` : t;
}
const newsOf = (id) => [...S.news.values()].filter((n) => (n.cards || []).includes(id));
const newNewsOf = (id) => newsOf(id).filter((n) => n.status === "new").length;
export const newNewsAll = () => [...S.news.values()].filter((n) => n.status === "new").length;
export function hojaeChip(c) {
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
    .filter((c) => !S.region || UI.inRegion(c))
    .filter((c) => !hv.due || isDue(c));
}

export function viewHojae() {
  const hv = S.hv;
  const all = liveCards().filter((c) => c.type === "hojae");
  const cards = hojaeCards().sort(byRecent);
  const due = all.filter(isDue).length;
  let body;
  if (!all.length) body = `<div class="empty">아직 호재 카드가 없어요.${isOwner() ? "<br>+ 호재 추가로 첫 호재를 등록해 보세요." : ""}</div>`;
  else if (hv.view === "timeline") body = hojaeTimeline(cards);
  else if (hv.view === "map") body = hojaeMapHTML();
  else body = hojaeBoard(cards);
  return `
    <div class="head"><h2>🚀 호재</h2><div class="btns">
      ${isOwner() ? `<a class="btn btn-small" href="#/news">📰 새 기사 ${newNewsAll()}</a><button class="btn btn-small" data-new="hojae">+ 호재 추가</button>` : ""}</div></div>
    ${critPanel("hojae", "예: 착공 이상만 임보에 반영 / 가격 선반영 여부를 꼭 본다")}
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
  return `<div class="board" data-sk="board">${cols.map((col) => `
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
  const years = Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i), step = Math.ceil(years.length / 16);
  const sorted = [...rows].sort((a, b) => (ynum(a.planNow) || 9999) - (ynum(b.planNow) || 9999));
  return `<div class="tl" data-sk="tl">
    <div class="tl-row tl-axis"><div class="tl-l"></div><div class="tl-t">${years.map((y, i) => (i % step ? "" : `<span style="left:${pct(y)}%">${y}</span>`)).join("")}<i class="tl-now" style="left:${pct(nowY)}%"></i></div></div>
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

// ───────── 지도 ─────────
// 지도는 한 번만 만들어 두고 화면을 다시 그릴 때 옮겨 붙임 → 거르기를 바꾸거나 다른 탭에 다녀와도 그리던 선이 남음
let HM = null;
const geoOf = (c) => { try { return JSON.parse(c.geo || "{}"); } catch (e) { return {}; } };
export const mapDirty = () => !!(HM && (HM.changed || HM.path.length));
function hojaeMapHTML() {
  const drawable = liveCards().filter((c) => c.type === "hojae").sort((a, b) => a.title.localeCompare(b.title, "ko"));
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
      <button class="btn btn-small hidden" id="hm-cancel">그리기 취소</button>
      <span class="muted small" id="hm-msg"></span>
    </div>` : ""}
    <div id="hmap" class="hmap"><div class="muted" style="padding:20px">지도 불러오는 중…</div></div>
    <div class="filters">
      <input id="hm-apt" data-keep="hm-apt" placeholder="🏢 단지 이름으로 가까운 예정 역 찾기 (예: 관악성원)">
      <button class="btn btn-small" id="hm-find">찾기</button>
    </div>
    <div id="hm-near"></div>
    <p class="muted small">노선은 선, 개발 구역은 영역, 역은 점으로 그려요. 색은 단계 색이에요 (점선 = 착공 전). 그림을 누르면 그 호재 카드가 열려요.</p>`;
}
async function initHojaeMap() {
  let el = $("hmap"); if (!el) return;
  if (HM) {
    const c = HM.map.getCenter();
    el.replaceWith(HM.el); HM.map.relayout(); HM.map.setCenter(c);
    if (HM.near) $("hm-near").replaceWith(HM.near);
    if (isOwner()) bindMapTools();
    if (HM.fit !== S.hv.drawId + S.region) fitMap();
    redraw(); return;
  }
  try { await loadKakao(); } catch (e) { if ($("hmap")) $("hmap").innerHTML = `<div class="bad" style="padding:20px">${esc(e.message)}</div>`; return; }
  el = $("hmap"); if (!el || HM) return;
  el.innerHTML = "";
  HM = { el, map: new (K().Map)(el, { center: new (K().LatLng)(37.5665, 126.978), level: 8 }), shapes: [], temp: [], tool: "", path: [], draft: null, draftId: "", changed: false, near: null, fit: "" };
  if (isOwner()) bindMapTools();
  fitMap(); redraw();
  K().event.addListener(HM.map, "click", (e) => {
    if (!HM.tool || !HM.draft) return;
    const ll = e.latLng;
    if (HM.tool === "point") {
      const name = prompt("역(지점) 이름을 적어 주세요", "");
      if (name === null) return;
      HM.draft.points.push({ lat: ll.getLat(), lng: ll.getLng(), name: name.trim() });
      HM.changed = true; redraw(); toolState(); return;
    }
    HM.path.push([ll.getLat(), ll.getLng()]);
    drawTemp(); toolState();
  });
}
const shown = () => { const l = hojaeCards(); const d = S.hv.drawId && S.cards.get(S.hv.drawId); if (d && !l.includes(d)) l.push(d); return l; };
const geoNow = (c) => (HM.draft && HM.draftId === c.id ? HM.draft : geoOf(c));
// 그림이 있는 곳이 한눈에 들어오게 (호재나 지역을 바꿨을 때만)
function fitMap() {
  HM.fit = S.hv.drawId + S.region;
  const b = new (K().LatLngBounds)(); let any = false;
  const list = S.hv.drawId && S.cards.get(S.hv.drawId) && Object.values(geoNow(S.cards.get(S.hv.drawId))).some((x) => x && x.length) ? [S.cards.get(S.hv.drawId)] : hojaeCards();
  list.forEach((c) => { const g = geoNow(c); [...(g.lines || []), ...(g.areas || [])].flat().concat((g.points || []).map((p) => [p.lat, p.lng])).forEach(([a, x]) => { b.extend(new (K().LatLng)(a, x)); any = true; }); });
  if (any) HM.map.setBounds(b); else if (S.region) centerOn(HM.map, regionFull(S.region).replace(/^\S+ /, ""));
}
function redraw() {
  const { map } = HM, LL = K().LatLng, add = (o) => { HM.shapes.push(o); return o; };
  HM.shapes.forEach((s) => s.setMap(null)); HM.shapes = [];
  shown().forEach((c) => {
    const g = geoNow(c), edit = c.id === S.hv.drawId, color = hColor(c), dashed = levelOf(c) < 4 ? "shortdash" : "solid";
    const open = () => !HM.tool && openHojae(S.cards.get(c.id));
    (g.lines || []).forEach((line) => K().event.addListener(add(new (K().Polyline)({ map, path: line.map(([a, b]) => new LL(a, b)), strokeWeight: edit ? 7 : 5, strokeColor: color, strokeOpacity: 0.95, strokeStyle: dashed })), "click", open));
    (g.areas || []).forEach((area) => K().event.addListener(add(new (K().Polygon)({ map, path: area.map(([a, b]) => new LL(a, b)), strokeWeight: 2, strokeColor: color, strokeOpacity: 0.9, strokeStyle: dashed, fillColor: color, fillOpacity: 0.22 })), "click", open));
    (g.points || []).forEach((p) => {
      const div = document.createElement("div");
      div.className = "hpt"; div.style.setProperty("--hc", color);
      div.innerHTML = `<i></i><span>${esc(p.name || "")}</span>`; div.onclick = open;
      add(new (K().CustomOverlay)({ map, position: new LL(p.lat, p.lng), content: div, yAnchor: 0.5, xAnchor: 0.1 }));
    });
  });
  drawTemp();
}
function drawTemp() {
  const { map } = HM, LL = K().LatLng;
  HM.temp.forEach((s) => s.setMap(null)); HM.temp = [];
  if (!HM.path.length) return;
  const path = HM.path.map(([a, b]) => new LL(a, b));
  HM.temp.push(new (K().Polyline)({ map, path, strokeWeight: 4, strokeColor: "#D9B56C", strokeOpacity: 1, strokeStyle: "solid" }));
  path.forEach((p) => HM.temp.push(new (K().Circle)({ map, center: p, radius: 25, strokeWeight: 1, strokeColor: "#D9B56C", fillColor: "#D9B56C", fillOpacity: 1 })));
}
function finishPath() {
  if (HM.draft && HM.path.length >= 2) {
    if (HM.tool === "area" && HM.path.length >= 3) { HM.draft.areas.push(HM.path); HM.changed = true; }
    else if (HM.tool === "line") { HM.draft.lines.push(HM.path); HM.changed = true; }
  }
  HM.path = []; redraw(); toolState();
}
function dropDraft() { HM.draft = null; HM.draftId = ""; HM.changed = false; HM.tool = ""; HM.path = []; redraw(); toolState(); }
function toolState(msg) {
  const m = $("hm-msg"); if (!m) return;
  document.querySelectorAll("[data-tool]").forEach((x) => x.classList.toggle("on", !!HM.tool && x.dataset.tool === HM.tool));
  $("hm-cancel").classList.toggle("hidden", !HM.draft);
  m.innerHTML = msg || (HM.tool === "point" ? "지도에서 역 자리를 누르세요" : HM.tool ? "지도를 눌러 점을 찍고, 끝나면 ✓ 그리기 끝" : mapDirty() ? `<b class="late">● 저장 안 한 그림이 있어요 — 💾 저장을 눌러 주세요</b>` : "");
}
async function saveMap() {
  if (!HM || !HM.draft) { toast("바뀐 그림이 없어요", true); return; }
  finishPath();
  const id = HM.draftId, r = await updateCard(id, { geo: JSON.stringify(HM.draft), updatedAt: Date.now() }, "지도 그림을 저장했어요");
  if (r) dropDraft();
}
// 저장 안 한 그림을 두고 다른 곳으로 갈 때
export function leaveMap() {
  if (!mapDirty()) return;
  const c = S.cards.get(HM.draftId);
  if (confirm(`"${c ? c.title : "호재"}" 지도 그림을 아직 저장하지 않았어요. 지금 저장할까요?\n(취소를 누르면 저장하지 않지만, 지도로 돌아오면 그리던 그림이 그대로 있어요)`)) saveMap();
}
function bindMapTools() {
  const startDraft = () => {
    const c = S.cards.get(S.hv.drawId);
    if (!c) { toast("먼저 그릴 호재를 골라 주세요", true); return false; }
    if (!HM.draft) { const g = geoOf(c); HM.draft = { lines: g.lines || [], areas: g.areas || [], points: g.points || [] }; HM.draftId = c.id; }
    return true;
  };
  $("hm-card").onchange = async (e) => {
    const to = e.target.value;
    if (mapDirty()) { const c = S.cards.get(HM.draftId); if (confirm(`"${c ? c.title : ""}" 그림을 저장하고 넘어갈까요?\n(취소를 누르면 그리던 것을 버려요)`)) await saveMap(); }
    S.hv.drawId = to; dropDraft(); fitMap();
  };
  document.querySelectorAll("[data-tool]").forEach((b) => b.onclick = () => { if (!startDraft()) return; finishPath(); HM.tool = b.dataset.tool; toolState(); });
  $("hm-done").onclick = () => { finishPath(); HM.tool = ""; toolState(); };
  $("hm-cancel").onclick = () => { if (!mapDirty() || confirm("저장 안 한 그림을 버릴까요?")) dropDraft(); };
  $("hm-undo").onclick = () => {
    if (HM.path.length) { HM.path.pop(); drawTemp(); return; }
    const d = HM.draft; if (!d) return;
    const a = HM.tool === "point" ? [d.points, d.lines, d.areas] : HM.tool === "area" ? [d.areas, d.lines, d.points] : [d.lines, d.areas, d.points], x = a.find((l) => l.length);
    if (x) { x.pop(); HM.changed = true; redraw(); toolState(); }
  };
  $("hm-clear").onclick = () => {
    if (!startDraft() || !confirm("이 호재의 그림을 모두 지울까요? (💾 저장해야 반영돼요)")) return;
    HM.draft = { lines: [], areas: [], points: [] }; HM.path = []; HM.changed = true; redraw(); toolState();
  };
  $("hm-save").onclick = () => busy($("hm-save"), "저장 중…", saveMap);
  toolState();
}
function findNearStation() {
  const q = $("hm-apt").value.trim();
  if (!q || !HM) return;
  const map = HM.map;
  new (K().services.Places)().keywordSearch(q, (res, st) => {
    const out = $("hm-near"); if (!out) return; HM.near = out;
    if (!okStatus(st) || !res.length) { out.innerHTML = `<div class="muted">"${esc(q)}"을(를) 찾지 못했어요.</div>`; return; }
    const p = res.find((x) => /아파트/.test(x.category_name)) || res[0];
    const lat = +p.y, lng = +p.x, pos = new (K().LatLng)(lat, lng);
    if (HM.aptMarker) HM.aptMarker.setMap(null);
    HM.aptMarker = new (K().CustomOverlay)({ map, position: pos, content: `<div class="aptpin">🏢 ${esc(p.place_name)}</div>`, yAnchor: 1.2 });
    map.setCenter(pos);
    const list = liveCards().filter((c) => c.type === "hojae").flatMap((c) => (geoOf(c).points || []).map((pt) => ({ c, pt, km: haversine(lat, lng, pt.lat, pt.lng) }))).sort((a, b) => a.km - b.km);
    out.innerHTML = list.length ? `<div class="panel"><b>🏢 ${esc(p.place_name)}</b> <span class="muted">${esc(p.road_address_name || p.address_name)}</span>
      <div class="list mt">${list.slice(0, 3).map(({ c, pt, km }) => `<div class="item" data-hid="${c.id}"><div class="ic"><span class="dot" style="background:${hColor(c)}"></span></div>
        <div class="main"><div class="ttl">${esc(pt.name || "(이름 없음)")} <span class="muted">· ${esc(c.title)} · ${esc(c.stage || "")}</span></div></div>
        <div class="side"><b>${kmTxt(km)}</b></div></div>`).join("")}</div>
      <p class="muted small">직선거리예요. 🗺 지도에 역(● 점)을 찍어 둔 호재만 계산돼요.</p></div>`
      : `<div class="muted">아직 지도에 역(● 점)을 찍은 호재가 없어요.</div>`;
    out.querySelectorAll("[data-hid]").forEach((el) => el.onclick = () => openHojae(S.cards.get(el.dataset.hid)));
  });
}

export function bindHojae() {
  const c = $("content");
  c.querySelectorAll("[data-hkind]").forEach((b) => b.onclick = () => { S.hv.kind = b.dataset.hkind; UI.render(); });
  c.querySelectorAll("[data-hview]").forEach((b) => b.onclick = () => { if (b.dataset.hview !== "map") leaveMap(); S.hv.view = b.dataset.hview; UI.render(); });
  const due = $("h-due"); if (due) due.onchange = () => { S.hv.due = due.checked; UI.render(); };
  c.querySelectorAll(".hcard[data-hid], .tl-row[data-hid]").forEach((el) => el.onclick = () => openHojae(S.cards.get(el.dataset.hid)));
  if (isOwner()) {
    c.querySelectorAll(".hcard").forEach((el) => el.ondragstart = (e) => { e.dataTransfer.setData("text/plain", el.dataset.hid); el.classList.add("drag"); });
    c.querySelectorAll(".hcard").forEach((el) => el.ondragend = () => el.classList.remove("drag"));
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
    initHojaeMap();
    const f = $("hm-find"); if (f) f.onclick = findNearStation;
    const a = $("hm-apt"); if (a) a.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) findNearStation(); };
  }
}

// ───────── 호재 카드 열기 ─────────
export function openHojae(card, preset = {}, draft = null) {
  if (!card && !isOwner()) return;
  const c = card ? clone(card) : {
    type: "hojae", title: "", kind: "traffic", regions: S.region ? [S.region] : [], stage: "", stageLog: [],
    planFirst: "", planNow: "", sources: [], impact: "중", priced: "none", nextCheck: "", apts: "", newsKw: "",
    body: "", star: false, private: false, free: [], ...preset
  };
  Object.assign(c, draft || {});
  c.regions = c.regions || []; c.sources = c.sources || []; c.stageLog = c.stageLog || [];
  if (!c.stage) c.stage = stagesOf(c.kind)[0][0];
  const ro = !isOwner(), DKEY = "hojae:" + (card ? card.id : "new");
  let seen = card ? card.updatedAt : 0;
  const news = card && isOwner() ? newsOf(card.id).filter((n) => n.status !== "hidden").sort((a, b) => b.pub - a.pub) : [];
  const dis = ro ? "disabled" : "";
  openModal(`
    <div class="sheet-h">🚀 ${card ? (ro ? "호재" : "호재 고치기") : "새 호재"}<button class="x" data-close>✕</button></div>
    <div id="h-draft"></div>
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
    </div>`, { guard: !ro });
  const sheet = $("sheet");
  const kindNow = () => (sheet.querySelector("#h-kinds input:checked") || {}).value || c.kind;
  const fillStages = () => {
    const st = stagesOf(kindNow()), cur = st.some((s) => s[0] === c.stage) ? c.stage : st[0][0];
    $("h-stage").innerHTML = st.map(([n]) => `<option ${n === cur ? "selected" : ""}>${esc(n)}</option>`).join("");
  };
  fillStages();
  $("h-stage").onchange = () => { c.stage = $("h-stage").value; };
  ["h-kinds", "h-imp", "h-pri"].forEach((id) => sheet.querySelectorAll(`#${id} input`).forEach((inp) => inp.onchange = () => {
    sheet.querySelectorAll(`#${id} .pill`).forEach((p) => p.classList.toggle("on", p.querySelector("input").checked));
    if (id === "h-kinds") fillStages();
  }));
  const regs = c.regions;
  const drawRegs = () => {
    $("h-regs").innerHTML = regs.map((r, i) => `<span class="chip chip-r">📍 ${esc(regionLabel(r))}${ro ? "" : ` <button class="x tiny" data-rr="${i}">✕</button>`}</span>`).join("") || `<span class="muted small">지역을 추가해 주세요.</span>`;
    $("h-regs").querySelectorAll("[data-rr]").forEach((b) => b.onclick = () => { regs.splice(+b.dataset.rr, 1); drawRegs(); keep(); });
  };
  drawRegs();
  const log = c.stageLog;
  const drawLog = () => {
    $("h-log").innerHTML = log.length ? log.map((l, i) => `<div class="hl"><span class="muted">${esc(l.date || "")}</span> <b>${esc(l.stage)}</b>${ro ? "" : ` <button class="x tiny" data-dl="${i}">✕</button>`}</div>`).join(`<span class="arrow">→</span>`)
      : `<span class="muted small">저장하면 지금 단계가 첫 기록으로 남아요.</span>`;
    $("h-log").querySelectorAll("[data-dl]").forEach((b) => b.onclick = () => { log.splice(+b.dataset.dl, 1); drawLog(); keep(); });
  };
  drawLog();
  const srcs = c.sources, okUrl = (u) => /^https?:\/\//i.test(u || "");
  const syncSrc = () => sheet.querySelectorAll(".srow").forEach((el, i) => { srcs[i] = { title: el.querySelector(".s-t").value.trim(), url: el.querySelector(".s-u").value.trim() }; });
  const drawSrc = () => {
    $("h-srcs").innerHTML = ro
      ? (srcs.map((s) => `<div>${okUrl(s.url) ? `<a class="lnk" target="_blank" rel="noopener" href="${esc(s.url)}">🔗 ${esc(s.title || s.url)}</a>` : `🔗 ${esc(s.title || s.url)}`}</div>`).join("") || `<span class="muted small">없음</span>`)
      : srcs.map((s, i) => `<div class="srow"><input class="inp s-t" placeholder="제목 (예: 국토부 보도자료 2019.09)" value="${esc(s.title)}"><input class="inp s-u" placeholder="https://..." value="${esc(s.url)}">
          ${okUrl(s.url) ? `<a class="btn btn-small" target="_blank" rel="noopener" href="${esc(s.url)}">↗</a>` : ""}<button class="x" data-ds="${i}">✕</button></div>`).join("");
    $("h-srcs").querySelectorAll("[data-ds]").forEach((b) => b.onclick = () => { syncSrc(); srcs.splice(+b.dataset.ds, 1); drawSrc(); keep(); });
  };
  drawSrc();
  bindNewsButtons(sheet, (id, src) => {
    const el = sheet.querySelector(`[data-nid="${CSS.escape(id)}"]`); if (el) el.remove();
    if (src && !srcs.some((s) => s.url === src.url)) { syncSrc(); srcs.push(src); drawSrc(); seen = Date.now() + 1000; }     // 고치던 내용은 그대로 두고 출처 칸에만 더함
  });
  if (ro) return;

  const form = () => {
    syncSrc();
    return { title: $("h-title").value.trim(), kind: kindNow(), stage: $("h-stage").value, stageLog: [...log], regions: [...regs],
      planFirst: $("h-pf").value.trim(), planNow: $("h-pn").value.trim(), nextCheck: $("h-next").value,
      impact: sheet.querySelector("#h-imp input:checked")?.value || "중", priced: sheet.querySelector("#h-pri input:checked")?.value || "none",
      sources: srcs.filter((s) => s.title || s.url), apts: $("h-apts").value.trim(), newsKw: $("h-kw").value.trim(), body: $("h-body").value.trim(),
      star: $("h-star").checked, private: $("h-private").checked };
  };
  let dt; const keep = () => { markDirty(); clearTimeout(dt); dt = setTimeout(() => { if ($("h-save")) drafts.save(DKEY, form()); }, 500); };
  sheet.oninput = sheet.onchange = keep;
  const quit = () => { clearTimeout(dt); drafts.clear(DKEY); };
  onDiscard(quit);
  if (!draft) { const bar = draftBar(DKEY, (d) => { closeModal(); openHojae(card, preset, d); markDirty(); }); if (bar) $("h-draft").append(bar); }
  regionSelect($("h-reg"), "", true);
  $("h-reg").options[0].textContent = "지역 고르기";
  $("h-reg-add").onclick = () => { const v = $("h-reg").value; if (v && !regs.includes(v)) { regs.push(v); drawRegs(); keep(); } };
  $("h-src-add").onclick = () => { syncSrc(); srcs.push({ title: "", url: "" }); drawSrc(); keep(); };

  $("h-save").onclick = () => busy($("h-save"), "저장 중…", async () => {
    const f = form();
    if (!f.title) { toast("호재 이름을 적어 주세요", true); return; }
    if (!card || f.stage !== card.stage || !f.stageLog.length) f.stageLog.push({ stage: f.stage, date: $("h-sdate").value || todayISO() });
    const how = await saveCard(card, { type: "hojae", ...f, region: regs[0] || "", locs: ["hojae", KIND_LOC[f.kind]].filter(Boolean), free: c.free || [] }, seen);
    if (how) { quit(); closeModal(); toast(savedMsg(how)); }
  });
  const del = $("h-del");
  if (del) del.onclick = async () => { if (await updateCard(card.id, { deleted: true, deletedAt: Date.now() }, "휴지통으로 옮겼어요 (30일 보관)")) { quit(); closeModal(); } };
  const hb = $("h-bask");
  if (hb) hb.onclick = () => { closeModal(); UI.openBasket({ kind: "card", id: card.id, title: card.title }, defaultSec(card)); };
  const mp = $("h-map");
  if (mp) mp.onclick = async () => {
    closeModal();
    if (mapDirty() && HM.draftId !== card.id) leaveMap();
    if (HM && HM.draftId !== card.id) dropDraft();
    S.hv.view = "map"; S.hv.drawId = card.id; S.hv.kind = "";
    if (location.hash !== "#/loc/hojae") location.hash = "#/loc/hojae"; else UI.render();
  };
  setTimeout(() => { if (!card && $("h-title")) $("h-title").focus(); }, 50);
}

// ───────── 📰 뉴스 ─────────
const newsRef = (id) => F.doc(db, "imbo_news", id);
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "#");
function newsItemHTML(n) {
  const cards = (n.cards || []).map((id) => S.cards.get(id)).filter(Boolean);
  return `<div class="item news ${esc(n.status)}" data-nid="${esc(n.id)}">
    <div class="ic">${n.status === "new" ? "🆕" : n.status === "used" ? "🔗" : "📰"}</div>
    <div class="main">
      <a class="ttl lnk" target="_blank" rel="noopener" href="${esc(safeUrl(n.link))}" data-read="${esc(n.id)}">${esc(n.title)} ↗</a>
      <div class="meta muted small">${esc(n.source || "")}${n.more ? ` <span class="chip" title="${esc((n.moreSrc || []).join(", "))}">같은 소식 ${n.more}곳 더</span>` : ""} · ${new Date(n.pub).toLocaleDateString("ko-KR")} · 검색어 "${esc(n.kw || "")}"
        ${cards.map((c) => `<span class="chip">🚀 ${esc(c.title)}</span>`).join("")}</div>
    </div>
    <div class="side col">
      ${n.status === "used" ? `<span class="ok small">출처로 씀</span>` : `<button class="btn btn-small" data-use="${esc(n.id)}">출처로 추가</button>`}
      ${n.status !== "used" ? `<button class="btn btn-small" data-hide="${esc(n.id)}">관련 없음</button>` : ""}
    </div></div>`;
}
function bindNewsButtons(root, inCard) {
  root.querySelectorAll("[data-read]").forEach((a) => a.onclick = () => {
    const n = S.news.get(a.dataset.read);
    if (n && n.status === "new") F.updateDoc(newsRef(n.id), { status: "read" }).catch(() => {});
  });
  root.querySelectorAll("[data-hide]").forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    try { const how = await commit(() => F.updateDoc(newsRef(b.dataset.hide), { status: "hidden" })); toast(savedMsg(how, "숨겼어요")); if (inCard) inCard(b.dataset.hide); }
    catch (x) { toast("실패: " + errText(x), true); }
  });
  root.querySelectorAll("[data-use]").forEach((b) => b.onclick = async (e) => {
    e.stopPropagation();
    const n = S.news.get(b.dataset.use);
    const src = { title: `${n.source || ""} ${new Date(n.pub).toLocaleDateString("ko-KR")} — ${n.title}`.trim(), url: n.link };
    let targets = (n.cards || []).map((id) => S.cards.get(id)).filter((c) => c && !c.deleted);
    if (!targets.length) {
      const hs = liveCards().filter((c) => c.type === "hojae");
      if (!hs.length) return toast("먼저 호재 카드를 만들어 주세요", true);
      const pick = prompt("어느 호재의 출처로 넣을까요? 번호를 적어 주세요.\n" + hs.map((c, i) => `${i + 1}. ${c.title}`).join("\n"), "1");
      const t = hs[(+pick || 0) - 1];
      if (!t) return;
      targets = [t];
    }
    try {
      const how = await commit(() => {
        const w = F.writeBatch(db);
        targets.forEach((t) => { const l = t.sources || []; if (!l.some((s) => s.url === n.link)) w.update(F.doc(db, "imbo_cards", t.id), { sources: [...l, src], updatedAt: Date.now() }); });
        w.update(newsRef(n.id), { status: "used" });
        return w.commit();
      });
      toast(savedMsg(how, `출처로 추가했어요 (${targets.map((t) => t.title).join(", ")})`));
      if (inCard) inCard(n.id, src);
    } catch (x) { toast("실패: " + errText(x), true); }
  });
}
export function viewNews() {
  const f = S.nf || "new";
  const all = [...S.news.values()].sort((a, b) => b.pub - a.pub);
  const list = all.filter((n) => f === "all" ? n.status !== "hidden" : f === "used" ? n.status === "used" : n.status === "new");
  const st = S.newsStatus;
  return `<div class="head"><h2>📰 호재 뉴스</h2><a class="btn btn-small" href="#/loc/hojae">← 호재</a></div>
    <div class="note">${st && st.lastRun ? `마지막 자동 수집 (${st.via === "naver" ? "네이버" : "구글 뉴스"}): ${new Date(st.lastRun).toLocaleString("ko-KR")} · 검색어 ${st.kwCount}개 · 새 기사 ${st.added}건${st.merged ? ` · 같은 소식 ${st.merged}건 묶음` : ""}${st.error ? ` · ⚠ ${esc(st.error)}` : ""}` : "아직 자동 수집 기록이 없어요. GitHub → Actions → 호재 뉴스 자동 수집 → Run workflow 로 한 번 실행해 보세요."}
      <br>매일 새벽 5시 30분에 호재 이름(또는 뉴스 검색어)과 설정의 추가 키워드로 찾아요. 제목·링크·날짜·언론사만 저장해요.</div>
    <div class="pills">${[["new", `🆕 새 기사 ${all.filter((n) => n.status === "new").length}`], ["all", "전체"], ["used", "🔗 출처로 쓴 기사"]].map(([k, n]) => `<button class="pill ${f === k ? "on" : ""}" data-nf="${k}">${n}</button>`).join("")}
      ${f === "new" && list.length ? `<button class="btn btn-small" id="news-allread">모두 읽음</button>` : ""}</div>
    ${list.length ? `<div class="list newslist">${list.slice(0, 300).map(newsItemHTML).join("")}</div>${list.length > 300 ? `<p class="muted small">최근 300건만 보여요 (전체 ${list.length}건)</p>` : ""}` : `<div class="empty">기사가 없어요.</div>`}`;
}
export function bindNews() {
  const c = $("content");
  c.querySelectorAll("[data-nf]").forEach((b) => b.onclick = () => { S.nf = b.dataset.nf; UI.render(); });
  if (c.querySelector(".newslist")) bindNewsButtons(c);
  const ar = $("news-allread");
  if (ar) ar.onclick = () => busy(ar, "", async () => {
    const ids = [...S.news.values()].filter((n) => n.status === "new").map((n) => n.id);
    try {
      let how;
      for (let i = 0; i < ids.length; i += 400) how = await commit(() => { const b = F.writeBatch(db); ids.slice(i, i + 400).forEach((id) => b.update(newsRef(id), { status: "read" })); return b.commit(); });
      toast(savedMsg(how, "모두 읽음으로 바꿨어요"));
    } catch (e) { toast("실패: " + errText(e), true); }
  });
}
