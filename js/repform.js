// 임보 작성 화면의 칸들 — 💡 쓸 것 안내 · 표/글 상자 · ↶ 되돌리기(이전 글) · 📁 지난 임보 보기 · 앞마당 모으기 (칸의 모양은 forms.js)
import { regionLabel } from "./regions.js";
import { esc } from "./search.js";
import { $, S, UI, LS, clone, toast, openModal, closeModal, fmtTime, savedMsg } from "./core.js";
import * as R from "./report.js";
import { GUIDE, colsOf, tbRows, bxHas } from "./forms.js";

const T = (v) => String(v ?? "").trim();
export const zcols = (r) => R.zonesOf(r).map((z) => ({ key: R.zoneKey(z), name: z.name }));

// ───────── 💡 쓸 것 ─────────
const GK = "imbo.guide";
export function guideHTML(cur) {
  const g = GUIDE[R.hintOf(cur)]; if (!g) return "";
  return `<details class="guide" id="rp-guide" ${LS.get(GK) === "0" ? "" : "open"}><summary>💡 이 장표에 쓸 것</summary><ul>${g.map((q) => `<li>${esc(q)}</li>`).join("")}</ul></details>`;
}

// ───────── 표 · 글 상자 ─────────
export function tableHTML(r, cur, s, shut) {
  const fm = R.formOf(cur); if (!fm || !fm.t) return "";
  const cols = colsOf(fm, zcols(r), s.tb || []), rows = s.tb || [], n = Math.min(fm.t.max, Math.max(rows.length, 3)), k = R.hintOf(cur);
  return `<div class="abox ftb"><div class="lbl0">📋 표 <span class="muted small">— 적은 줄만 PPT에 나가요${shut ? "" : " · 엑셀에서 복사한 표를 칸에 붙여넣어도 돼요"}</span></div>
    ${k === "front_list" && !shut ? `<div><button type="button" class="btn btn-small" id="fr-get">📥 지난 임보 TOP3 모으기</button></div>` : ""}
    <div class="xwrap" data-sk="ftb"><table class="xt t3"><thead><tr>${fm.t.rank ? "<th>순위</th>" : ""}${cols.map(([, h]) => `<th>${esc(h)}</th>`).join("")}<th></th></tr></thead><tbody>${Array.from({ length: n }, (_, i) => `<tr>
      ${fm.t.rank ? `<td class="prio">${i + 1}</td>` : ""}${cols.map(([c, h, w]) => `<td><input class="inp t3in tw${w >= 2.4 ? 3 : w >= 1.5 ? 2 : 1}" data-tb="${i}.${esc(c)}" value="${esc((rows[i] || {})[c] ?? "")}" aria-label="${i + 1}번째 줄 ${esc(h)}"></td>`).join("")}
      <td class="nowrap"><button type="button" class="btn btn-small" data-tbup="${i}" ${i ? "" : "disabled"} aria-label="위로">↑</button><button type="button" class="btn btn-small danger" data-tbrm="${i}" aria-label="줄 지우기">✕</button></td></tr>`).join("")}</tbody></table></div>
    ${n < fm.t.max && !shut ? `<div><button type="button" class="btn btn-small" id="tb-add">＋ 줄 추가</button></div>` : ""}</div>`;
}
export const boxesHTML = (cur, s) => { const fm = R.formOf(cur); return fm && fm.boxes ? fm.boxes.map(([k, h, hint]) => `<div class="lbl0 tlbl">${h}${hint ? ` <span class="muted small">— ${esc(hint)}</span>` : ""}</div><textarea class="inp fbx" rows="4" data-mkable data-f="bx.${k}" aria-label="${esc(h)}">${esc((s.bx || {})[k] || "")}</textarea>`).join("") : ""; };
// ctx: { rid, k, cur, now, sec, put } — put(칸들, 이전 글을 꼭 남길지)
export function bindForm(ctx) {
  const { r0, cur, sec, now, put } = ctx, c = $("content"), g = $("rp-guide"), fm = R.formOf(cur);
  if (g) g.ontoggle = () => LS.set(GK, g.open ? "1" : "0");
  const fg = $("fr-get"); if (fg) fg.onclick = () => openFront(ctx);
  if (!fm || !fm.t || r0.closed) return;
  const list = () => clone(sec().tb || []), cols = () => colsOf(fm, zcols(now()), sec().tb || []), focus = (i, k) => { const el = c.querySelector(`[data-tb="${i}.${CSS.escape(k)}"]`); if (el) el.focus(); };
  const add = $("tb-add"); if (add) add.onclick = () => { const l = list(); while (l.length < 3) l.push({}); l.push({}); put({ tb: l }); focus(l.length - 1, cols()[0][0]); };
  c.querySelectorAll("[data-tbrm]").forEach((b) => b.onclick = () => { const l = list(); if (+b.dataset.tbrm >= l.length) return; l.splice(+b.dataset.tbrm, 1); put({ tb: l }, true); });
  c.querySelectorAll("[data-tbup]").forEach((b) => b.onclick = () => { const l = list(), i = +b.dataset.tbup; if (i >= l.length) return; [l[i - 1], l[i]] = [l[i], l[i - 1]]; put({ tb: l }); });
  c.querySelectorAll("[data-tb]").forEach((el) => {
    const [i, k] = tbAt(el);
    el.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); focus(i + 1, k); } };
    el.onpaste = (e) => {                          // 엑셀에서 복사한 여러 칸 → 그 자리부터 채움
      const t = (e.clipboardData && e.clipboardData.getData("text/plain")) || ""; if (!/[\t\n]/.test(t.replace(/\s+$/, ""))) return;
      e.preventDefault(); e.stopPropagation();
      const cs = cols(), at = cs.findIndex(([x]) => x === k), l = list(); let g2 = t.replace(/\r/g, "").replace(/\n+$/, "").split("\n").map((x) => x.split("\t").map((y) => y.trim()));
      if (g2.length > 1 && g2[0].filter((x) => cs.some(([, h]) => h === x)).length >= 2) g2 = g2.slice(1);      // 머리글 줄은 뺌
      const room = fm.t.max - i, cut = g2.length - room; if (cut > 0) g2 = g2.slice(0, room);
      g2.forEach((row, y) => { while (l.length <= i + y) l.push({}); row.forEach((v, x) => { if (cs[at + x]) l[i + y] = { ...l[i + y], [cs[at + x][0]]: v }; }); });
      el.blur(); put({ tb: l }, true); toast(`📋 ${g2.length}줄을 붙여넣었어요${cut > 0 ? ` (${fm.t.max}줄까지라 ${cut}줄은 뺐어요)` : ""}`);
    };
  });
}
export const tbAt = (el) => { const v = el.dataset.tb, d = v.indexOf("."); return [+v.slice(0, d), v.slice(d + 1)]; };

// ───────── ↶ 되돌리기: 장표마다 이전 글을 8개까지, 이 기기에만 ─────────
const HK = "imbo.hist", HF = ["text", "fact", "feel", "bx", "tb", "top3", "jh", "grade", "kw", "reason"], ZF = new Set(["zones", "sisemap", "zonepref", "zoneanal"]);
let H = null; const hist = () => { if (!H) { try { H = JSON.parse(LS.get(HK) || "{}"); } catch (e) { H = {}; } } return H; };
const EMPTY = { bx: {}, tb: [], top3: [], jh: [], kw: [] };
const zy = (r, k) => { const sl = R.slideById(r, k); return !!sl && ZF.has(R.flagsOf(sl).auto); };
function shot(r, k) {
  const s = R.repSec(r, k), v = {}; HF.forEach((f) => { const x = s[f]; if (f === "bx" ? bxHas(s) : Array.isArray(x) ? x.some((y) => (typeof y === "object" ? Object.values(y || {}).some(T) : T(y))) : T(x)) v[f] = x; });
  if (zy(r, k) && (r.zones || []).length) v.zones = r.zones; return v;
}
let hT = 0;
const saveHist = () => { clearTimeout(hT); hT = setTimeout(() => { let t = JSON.stringify(H); while (t.length > 1200000) { const old = Object.keys(H).sort((a, b) => (H[a][H[a].length - 1] || {}).at - (H[b][H[b].length - 1] || {}).at)[0]; if (!old) break; delete H[old]; t = JSON.stringify(H); } LS.set(HK, t); }, 400); };
// 고치기 바로 전에 부름. sure: 꼭 남김(많이 지울 때·한꺼번에 바꿀 때), 아니면 1분에 한 번만
export function keepOld(rid, k, sure = false) {
  const r = S.reports.get(rid); if (!r) return; const v = shot(r, k), t = JSON.stringify(v); if (t === "{}") return;
  const id = `${rid}|${k}`, l = hist()[id] || [], last = l[l.length - 1], lt = last ? JSON.stringify(last.v) : "";
  if (lt === t || (!sure && last && Date.now() - last.at < 60000)) return;
  H[id] = [...l, { at: Date.now(), v: clone(v) }].slice(-8); saveHist();
}
// 글칸에 적는 중: 늘어나다가 줄기 시작하면(지우기 시작) 지우기 전 글을 남김
export function keepTyping(rid, k, el) {
  const n = el.value.length, was = el._n ?? (el.defaultValue || "").length, less = n < was; let sure = false;
  if (less) { if (was - n > 20) sure = true; else if (!el._less) { const l = hist()[`${rid}|${k}`], last = l && l[l.length - 1]; sure = !last || Math.abs(JSON.stringify(shot(S.reports.get(rid), k)).length - JSON.stringify(last.v).length) > 40; } }
  el._n = n; el._less = less; keepOld(rid, k, sure);
}
const gist = (v) => [v.grade && `등급 ${v.grade}`, ...["text", "fact", "feel", "reason"].map((f) => v[f]), ...Object.values(v.bx || {}), ...["tb", "top3", "jh"].map((f) => (v[f] || []).map((x) => Object.values(x || {}).filter(T).slice(0, 3).join(" ")).filter(Boolean).join(" / ")), (v.zones || []).map((z) => [z.name, z.mood, z.locsum, z.pref].filter(T).join(" ")).join(" / ")].filter(T).join(" · ");
export function openHist(rid, k) {
  const r = S.reports.get(rid), now = JSON.stringify(shot(r, k)), l = (hist()[`${rid}|${k}`] || []).filter((x) => JSON.stringify(x.v) !== now).reverse();
  if (!l.length) return toast("되돌릴 이전 글이 아직 없어요. 이 기기에서 고치기 시작하면 남아요");
  openModal(`<div class="sheet-h">↶ 이전 글로 되돌리기<button class="x" data-close>✕</button></div>
    <p class="muted small">${esc(R.slidePath(r, k))} · 이 기기에서 고친 것만 8개까지 남아요. 되돌린 뒤에도 지금 글이 여기에 남아서 다시 돌아올 수 있어요.</p>
    <div class="list">${l.map((x, i) => { const g = gist(x.v); return `<div class="item rpi hs"><div class="main"><div class="ttl">${i ? "" : "바로 전 · "}${esc(fmtTime(x.at))} <span class="muted small">${g.length.toLocaleString()}글자</span></div><div class="sn">${esc(g.slice(0, 260))}${g.length > 260 ? "…" : ""}</div></div><button class="btn btn-small btn-gold-s" data-hs="${i}">이걸로 되돌리기</button></div>`; }).join("")}</div>`);
  $("sheet").querySelectorAll("[data-hs]").forEach((b) => b.onclick = () => {
    const v = l[+b.dataset.hs].v, patch = {}; keepOld(rid, k, true);
    HF.forEach((f) => { patch[`sections.${k}.${f}`] = v[f] ?? EMPTY[f] ?? ""; }); if (v.zones) patch.zones = v.zones;
    R.setRep(rid, patch, 0).then((how) => toast(savedMsg(how, "↶ 되돌렸어요")), () => toast("저장하지 못했어요. 인터넷을 확인해 주세요", true)); closeModal(); UI.render();
  });
}

// ───────── 📁 지난 임보 ─────────
const sameSlide = (x, cur) => R.allSlides(R.tocOf(x)).find((s) => s.id === cur.id) || R.allSlides(R.tocOf(x)).find((s) => s.name === cur.name) || null;
export function pastOf(r, cur) {
  return R.repList().filter((x) => x.id !== r.id && Array.isArray(x.toc)).map((x) => ({ x, sl: sameSlide(x, cur) })).filter(({ x, sl }) => sl && R.isWritten(x, sl))
    .sort((a, b) => (b.x.region === r.region) - (a.x.region === r.region) || String(b.x.ym || "").localeCompare(String(a.x.ym || "")) || b.x.updatedAt - a.x.updatedAt);
}
const mini = (heads, rows) => `<div class="xwrap small"><table class="xt"><thead><tr>${heads.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((v) => `<td>${esc(v ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
function pastParts(x, sl) {
  const s = R.repSec(x, sl.id), a = R.flagsOf(sl).auto, fm = R.formOf(sl), out = [];
  const txt = (f, nm, v) => { if (T(v)) out.push({ nm, f, v }); };
  txt("fact", "👀 본 것", s.fact); txt("feel", "💡 느낀 것", s.feel);
  if (fm && fm.t && tbRows(s).length) out.push({ nm: "📋 표", tf: "tb", rows: tbRows(s), html: mini(colsOf(fm, zcols(x), s.tb).map((c) => c[1]), tbRows(s).map((q) => colsOf(fm, zcols(x), s.tb).map(([k]) => q[k]))) });
  const rd = R.ROWDEFS[a]; if (rd) { const l = (s[rd.field] || []).filter((q) => T(q.name)); if (l.length) out.push({ nm: "📋 표", tf: rd.field, rows: l, html: mini(rd.cols.map((c) => c[1]), l.map((q) => rd.cols.map(([k]) => q[k]))) }); }
  txt("text", fm ? fm.main[0] : "✍ 글", s.text); if (fm && fm.boxes) fm.boxes.forEach(([k, h]) => txt("bx." + k, h, (s.bx || {})[k]));
  if (["zones", "sisemap", "zonepref", "zoneanal"].includes(a)) R.zonesOf(x).forEach((z) => { const F = a === "zoneanal" ? R.ANAL : a === "zonepref" ? R.LIKES : [...R.ZONE_FIELDS, ...R.LIKES], v = F.filter(([f]) => T(z[f])).map(([f, n]) => `${n}: ${z[f]}`).join("\n"); if (v) out.push({ nm: "🧭 " + z.name, v }); });
  return { s, out };
}
export function pastHTML(r, cur, rid) {
  const l = pastOf(r, cur); if (!l.length) return `<div class="empty small-empty">이 장표를 쓴 다른 임보가 아직 없어요.<br><span class="muted">임보가 쌓이면 지난번에 쓴 글이 여기에 나와요.</span></div>`;
  const it = l.find((y) => y.x.id === rid) || l[0], { s, out } = pastParts(it.x, it.sl), kw = R.kwOf(s);
  return `<select class="inp" id="ps-sel" aria-label="지난 임보 고르기">${l.map((y) => `<option value="${y.x.id}" ${y === it ? "selected" : ""}>${esc(regionLabel(y.x.region) || y.x.title)} (${esc(y.x.ym || "")})${y.x.region && y.x.region === r.region ? " · 같은 지역" : ""}</option>`).join("")}</select>
    ${s.grade || kw.length || T(s.reason) ? `<div class="row wrap ps-g">${s.grade ? `<b class="gchip g${s.grade}">${s.grade}</b>` : ""}${kw.map((w) => `<span class="chip">#${esc(w)}</span>`).join("")}<span class="muted small">${esc(s.reason || "")}</span></div>` : ""}
    ${out.map((p, i) => `<div class="pspart"><div class="row"><b class="small">${esc(p.nm)}</b><span class="spacer"></span>${p.f || p.tf ? `<button class="btn btn-small" data-ps1="${i}">⤵ 가져오기</button>` : ""}</div>${p.html || `<div class="pstxt">${esc(p.v)}</div>`}</div>`).join("")}
    ${s.items.length ? `<div class="muted small">🧺 그때 담은 자료: ${s.items.slice(0, 6).map((q) => esc(R.itemTitle(q))).join(", ")}${s.items.length > 6 ? ` 외 ${s.items.length - 6}개` : ""}</div>` : ""}
    <div class="muted small">가져오면 지금 글 <b>뒤에</b> 붙어요. 지역이 다르면 숫자와 이름을 꼭 고쳐 주세요.</div>`;
}
export function bindPast({ rid, k, cur, now, sec, put, setPast }, pid) {
  const sel = $("ps-sel"); if (!sel) return; sel.onchange = () => { const v = sel.value; sel.blur(); setPast(v); };
  const l = pastOf(now(), cur), it = l.find((y) => y.x.id === pid) || l[0], { out } = pastParts(it.x, it.sl);
  document.querySelectorAll("[data-ps1]").forEach((b) => b.onclick = () => {
    const p = out[+b.dataset.ps1], s = sec();
    if (p.tf) {
      const rd = R.ROWDEFS[R.flagsOf(cur).auto], fm = R.formOf(cur), max = rd ? rd.max : fm && fm.t ? fm.t.max : 20, have = (s[p.tf] || []).filter((q) => Object.values(q || {}).some(T)), next = [...have, ...clone(p.rows)].slice(0, max);
      put({ [p.tf]: next }, true); return toast(`⤵ 표 ${next.length - have.length}줄을 가져왔어요`);
    }
    const old = p.f.startsWith("bx.") ? (s.bx || {})[p.f.slice(3)] : s[p.f];
    put({ [p.f]: T(old) ? String(old).replace(/\s*$/, "") + "\n" + p.v : p.v }, true); toast("⤵ 글을 가져왔어요");
  });
}

// ───────── 📥 앞마당 모으기: 이 임보와 지난 임보들의 TOP3 ─────────
export function openFront({ rid, k, cur, now, sec, put }) {
  const r = now(), seen = new Set(), reps = [r, ...R.repList().filter((x) => x.id !== rid && Array.isArray(x.toc)).sort((a, b) => String(b.ym || "").localeCompare(String(a.ym || "")))].filter((x) => { const g = x.region || x.id; if (seen.has(g)) return false; seen.add(g); return true; });      // 지역마다 가장 최근 임보
  const rows = reps.flatMap((x) => R.allSlides(R.tocOf(x)).filter((sl) => R.flagsOf(sl).auto === "top3" && sl.id !== "front_top3").flatMap((sl) => (R.repSec(x, sl.id).top3 || []).filter((t) => T(t.name)).map((t, i) => ({ x, t, i }))));
  if (!rows.length) return toast("모을 TOP3가 아직 없어요. 임보의 ‘임장지 결론 › TOP3’를 먼저 채워 주세요", true);
  const tb = !R.ROWDEFS[R.flagsOf(cur).auto], f = tb ? "tb" : "top3", max = tb ? R.formOf(cur).t.max : R.ROWDEFS.top3.max, reg = (x) => regionLabel(x.region) || x.title;
  const nm = (o) => (tb ? o.t.name : `${o.t.name} (${reg(o.x)})`), key = (n, z) => `${T(n)}|${T(z)}`, have = new Set((sec()[f] || []).map((q) => key(q.name, q.size)));
  openModal(`<div class="sheet-h">📥 지난 임보 TOP3 모으기<button class="x" data-close>✕</button></div>
    <p class="muted small">지역마다 가장 최근 임보의 TOP3예요. ${tb ? "고른 단지가 투자후보 표에 들어가요." : `앞마당 TOP3에는 ${max}곳까지 넣을 수 있어요.`} 가격은 그 임보를 쓸 때 값이니 지금 시세를 다시 확인해 주세요.</p>
    <div class="xwrap fr-x"><table class="xt"><thead><tr><th></th><th>지역</th><th>순위</th><th>단지</th><th>매매/전세</th><th>한줄 판단</th></tr></thead><tbody>${rows.map((o, i) => { const on = have.has(key(nm(o), o.t.size)); return `<tr><td><input type="checkbox" data-fr="${i}" ${on ? "disabled" : ""} aria-label="${esc(o.t.name)} 고르기"></td><td>${esc(reg(o.x))} <span class="muted small">${esc(o.x.ym || "")}</span></td><td class="prio">${o.i + 1}</td><td>${esc(o.t.name)}${T(o.t.size) ? ` (${esc(o.t.size)})` : ""}${on ? ` <span class="chip okc">✓ 있음</span>` : ""}</td><td>${esc(o.t.price || "")}</td><td>${esc(o.t.note || "")}</td></tr>`; }).join("")}</tbody></table></div>
    <div class="sheet-f"><button class="btn btn-small" id="fr-1">지역마다 1순위만</button><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="fr-go">넣기</button></div>`, { wide: true });
  const bx = () => [...$("sheet").querySelectorAll("[data-fr]:not(:disabled)")];
  $("fr-1").onclick = () => bx().forEach((b) => { b.checked = rows[+b.dataset.fr].i === 0; });
  $("fr-go").onclick = () => {
    const pick = bx().filter((b) => b.checked).map((b) => rows[+b.dataset.fr]); if (!pick.length) return toast("넣을 단지를 골라 주세요", true);
    const cur0 = (sec()[f] || []).filter((q) => Object.values(q || {}).some(T)), add = pick.map((o) => {
      if (!tb) return { ...o.t, name: nm(o) };
      const [a, b] = String(o.t.price || "").split("/").map((v) => v.trim()), gap = a && b && !isNaN(+a) && !isNaN(+b) ? String(Math.round((+a - +b) * 100) / 100) : "";
      return { area: reg(o.x), name: o.t.name, size: o.t.size || "", sale: a || "", rent: b || "", gap, note: o.t.note || "" };
    }), next = [...cur0, ...add].slice(0, max), left = cur0.length + add.length - next.length;
    closeModal(); put({ [f]: next }, true); toast(`📥 ${add.length - left}곳을 넣었어요${left ? ` (${max}곳까지라 ${left}곳은 뺐어요)` : ""}`);
  };
}
