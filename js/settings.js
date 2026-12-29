// ⚙ 설정 · 🛡 백업과 복구 · 🗑 휴지통 · 하루 한 번 정리
import { OWNER, db, F } from "./fb.js";
import * as B from "./backup.js";
import * as X from "./excel.js";
import { regionLabel } from "./regions.js";
import { esc } from "./search.js";
import { $, S, UI, isOwner, allCards, liveCards, byRecent, clone, LOC, TYPES, TRASH_DAYS, LEVELS, DEFAULT_STAGES, stagesOf, cardTitle, ymDot,
  openModal, closeModal, toast, errText, commit, savedMsg, busy, forget } from "./core.js";
import { chips, whoOf, isUntagged, updateCard } from "./cards.js";
import { trashedReps, repRef, regionOfRep, setRep } from "./report.js";
import { ext } from "./auto.js";
import { wipeReport } from "./pics.js";

export const accessRef = () => F.doc(db, "imbo_config", "access");
const setRef = (id) => F.doc(db, "imbo_settings", id);
const pack = () => ({ cards: allCards(), reports: [...S.reports.values()] });
const synced = () => S.loaded.cards === "server" && S.loaded.reports === "server";

// ───────── 하루 한 번: 휴지통 30일 정리 + 자동 백업 + 급감 경고 ─────────
// 카드와 임보를 서버에서 다 받은 뒤 한 번만 실행 (덜 받은 상태로 백업하지 않게)
export async function maintenance() {
  if (S.maintained || !isOwner() || !synced()) return;
  S.maintained = true;
  try {
    const limit = Date.now() - TRASH_DAYS * 86400000, gone = (x) => x.deleted && x.deletedAt && x.deletedAt < limit;
    for (const c of allCards().filter(gone)) await purgeCard(c.id);
    for (const r of trashedReps().filter(gone)) await purgeReport(r.id);
    const r = await B.autoDaily(pack());
    S.backupMeta = r.meta;
    if (r.warn) S.warn = r.warn;
    UI.soft();
  } catch (e) { console.warn("정리·백업 오류", e); S.backupErr = errText(e); }
}
async function purgeCard(id) {
  const c = S.cards.get(id);
  if (c && c.type === "excel") await X.deleteRows(id);
  await F.deleteDoc(F.doc(db, "imbo_cards", id));
}
async function purgeReport(id) { const r = S.reports.get(id); await F.deleteDoc(repRef(id)); wipeReport(r); }

export function renderBanner() {
  const w = S.warn;
  $("banner").innerHTML = w && isOwner() ? `
    <div class="warn">⚠ ${esc(w.what)}가 <b>${w.prev}개 → ${w.now}개</b>로 크게 줄었어요. 실수로 지워졌다면
      <a href="#/trash">휴지통</a>이나 <a href="#/settings">설정 → 백업</a>의 ${esc(w.date)} 보관본으로 되살릴 수 있어요.
      (확인 전까지 자동 백업을 멈춰 두었어요)
      <button class="btn btn-small" id="warn-ok">괜찮아요, 정상이에요</button></div>` : "";
  const ok = $("warn-ok");
  if (ok) ok.onclick = () => busy(ok, "백업 중…", async () => {
    try { await B.snapshot(pack()); S.backupMeta = await B.getMeta(); S.warn = null; toast("오늘 상태로 백업했어요"); UI.render(); }
    catch (e) { toast("백업 실패: " + errText(e), true); }
  });
}

// ───────── 휴지통 ─────────
export function viewTrash() {
  const list = [...allCards().filter((c) => c.deleted).map((c) => ({ id: c.id, at: c.deletedAt || 0, ic: (TYPES[c.type] || TYPES.memo)[0], t: cardTitle(c), k: "card" })),
    ...trashedReps().map((r) => ({ id: r.id, at: r.deletedAt || 0, ic: "📝", t: `${r.title} (${r.ym || ""})`, k: "rep" }))].sort((a, b) => b.at - a.at);
  const left = (x) => (x.at ? Math.max(0, TRASH_DAYS - Math.floor((Date.now() - x.at) / 86400000)) : TRASH_DAYS);
  return `<div class="head"><h2>🗑 휴지통</h2></div>
    <div class="note">지운 카드와 임보는 ${TRASH_DAYS}일 동안 여기 보관돼요. 그 뒤엔 자동으로 완전히 지워져요.</div>
    ${list.length ? `<div class="list">${list.map((x) => `
      <div class="item trash">
        <div class="ic">${x.ic}</div>
        <div class="main"><div class="ttl">${esc(x.t)}</div><div class="meta muted">${x.k === "rep" ? "임보 · " : ""}${left(x)}일 뒤 완전 삭제</div></div>
        <div class="side"><button class="btn btn-small" data-restore="${x.k}|${x.id}">되살리기</button>
          <button class="btn btn-small danger" data-purge="${x.k}|${x.id}">완전 삭제</button></div>
      </div>`).join("")}</div>` : `<div class="empty">휴지통이 비어 있어요.</div>`}`;
}
export function bindTrash() {
  const c = $("content");
  c.querySelectorAll("[data-restore]").forEach((b) => b.onclick = async () => {
    const [k, id] = b.dataset.restore.split("|");
    if (k === "card") return updateCard(id, { deleted: false, deletedAt: null }, "되살렸어요");
    try { const how = await setRep(id, { deleted: false, deletedAt: null }, 0); toast(savedMsg(how, "임보를 되살렸어요")); UI.render(); } catch (e) { toast("실패: " + errText(e), true); }
  });
  c.querySelectorAll("[data-purge]").forEach((b) => b.onclick = () => {
    const [k, id] = b.dataset.purge.split("|");
    if (!confirm("완전히 삭제할까요? 되돌릴 수 없어요.")) return;
    if (navigator.onLine === false) return toast("인터넷이 연결된 뒤에 해 주세요", true);
    busy(b, "지우는 중…", async () => { try { await (k === "card" ? purgeCard(id) : purgeReport(id)); toast("완전히 삭제했어요"); } catch (e) { toast("실패: " + errText(e), true); } });
  });
}

// ───────── 설정 화면 ─────────
function dataStatus() {
  const d = ext("dstat");
  if (d === undefined) return `<p class="muted">불러오는 중…</p>`;
  const line = (ok, name, good, bad) => `<p>${ok ? "🟢" : "🟡"} ${name}: ${ok ? good : esc(bad || "아직 없음")}</p>`;
  const p = (d && d.population) || {}, a = (d && d.age) || {}, h = (d && d.hospitals) || {}, k = p.kosis || {}, j = (d && d.jobs) || {};
  return `${d ? `<p class="muted">마지막 실행: ${esc(d.at || "")}</p>${d.stop ? `<p class="bad">⚠ ${esc(d.stop)}</p>` : ""}` : `<p>🟡 아직 수집 기록이 없어요 (GitHub → Actions → 입지 자료 자동 수집 → Run workflow)</p>`}
    ${line(p.ok, "인구·세대수", `${ymDot(p.latest || "")} 기준${p.missing ? ` · 아직 ${p.missing.toLocaleString()}개 남음 (다음 실행 때 이어서 받아요)` : " · 다 받음"}`, p.why)}
    ${line(k.ok, "2016~2021년 인구 (통계청)", `${esc(k.years || "")} 받음`, k.why || "KOSIS_API_KEY를 GitHub에 등록하면 10년 그래프가 돼요")}
    ${line(a.ok, "연령대별 인구", `${ymDot(a.ym || "")} 기준`, a.why)}
    ${line(h.ok, "종합병원", `${(h.count || 0).toLocaleString()}곳${h.why ? ` <span class="muted">(이번엔 못 받아서 전에 받은 것을 써요)</span>` : ""}`, h.why)}
    ${line(j.ok, "큰 사업장 (국민연금)", `${ymDot(j.ym || "")} 기준`, j.why || "다음 자동 수집 때 받아요")}`;
}
export function viewSettings() {
  const wait = `<p class="muted">불러오는 중이에요. 오래 걸리면 인터넷을 확인하고 새로고침해 주세요.</p>`;
  const m = S.backupMeta; if (!m && !S.backupErr) loadMeta();
  const vs = S.viewers;
  return `
    <div class="head"><h2>⚙ 설정</h2></div>

    <div class="panel"><h3>👥 허용 목록</h3>
      <div id="viewer-list"><div class="viewer"><span>${esc(OWNER)}</span><span class="role">주인</span></div>
        ${vs ? vs.map((v) => `<div class="viewer"><span>${esc(v)}</span><button class="btn btn-small" data-rm="${esc(v)}">삭제</button></div>`).join("") : `<span class="muted">불러오는 중…</span>`}</div>
      <div class="row"><input id="viewer-input" data-keep="viewer" type="email" placeholder="허용할 구글 이메일 입력"><button id="btn-add" class="btn">+ 추가</button></div>
      <p class="muted">허용한 사람은 <b>보기만</b> 할 수 있고, 🔒 카드와 임보는 아예 보이지 않아요.</p>
    </div>

    <div class="panel"><h3>🔤 동의어 사전</h3>
      <p class="muted">한 줄에 한 묶음, 같은 뜻인 말을 <b>=</b> 로 이어 주세요. 하나로 검색해도 다 찾아요.</p>
      ${S.setOk.synonyms ? `<textarea id="syn" class="inp wide" data-keep="set:syn" data-unsaved rows="6" placeholder="GTX = 지티엑스&#10;구디 = 구로디지털단지&#10;초품아 = 초등학교 품은 아파트">${esc(S.synonyms.map((g) => g.join(" = ")).join("\n"))}</textarea>
      <div class="row savebar"><button class="btn" id="syn-save">저장</button></div>` : wait}
    </div>

    <div class="panel"><h3>🛡 백업</h3>
      <p>${m && m.lastDate ? `🟢 마지막 자동 백업: <b>${esc(m.lastDate)}</b> <span class="muted">카드 ${m.lastCount || 0}개${m.lastReports !== undefined ? ` · 임보 ${m.lastReports}개` : ""}</span>` : S.backupErr ? `🔴 백업 기록을 읽지 못했어요: ${esc(S.backupErr)}` : m ? "🟡 아직 자동 백업 기록이 없어요" : "백업 기록 확인 중…"}
        <span class="muted"> · 하루 한 번 자동, 최근 7일 보관</span></p>
      <div class="row wrap">
        <button class="btn" id="bk-now">지금 백업</button>
        <button class="btn" id="bk-restore">보관본에서 되살리기</button>
        <button class="btn" id="bk-xlsx">📊 전체 엑셀 내보내기</button>
        <button class="btn" id="bk-json">💾 백업 파일 내려받기</button>
        <label class="btn">📂 백업 파일 불러오기<input type="file" id="bk-file" accept=".json" hidden></label>
      </div>
      <p class="muted">카드 · 임보 · 설정(판단 기준·동의어·내 목차 양식·호재 단계·뉴스 검색어)을 함께 보관해요. 백업 파일(.json)은 PC나 구글 드라이브에 가끔 따로 보관해 두면 더 안전해요.</p>
    </div>

    <div class="panel"><h3>📰 뉴스 자동 수집</h3>
      <p>${S.newsStatus && S.newsStatus.lastRun ? `🟢 마지막 수집: <b>${new Date(S.newsStatus.lastRun).toLocaleString("ko-KR")}</b> · 새 기사 ${S.newsStatus.added}건${S.newsStatus.merged ? ` · 같은 소식 ${S.newsStatus.merged}건은 묶음` : ""}${S.newsStatus.error ? ` <span class="bad">⚠ ${esc(S.newsStatus.error)}</span>` : ""}` : "🟡 아직 수집 기록이 없어요 (GitHub → Actions → 호재 뉴스 자동 수집 → Run workflow)"}</p>
      <p class="muted">호재 카드 이름(또는 카드의 뉴스 검색어)은 자동으로 찾아요. 그 밖에 찾고 싶은 말을 한 줄에 하나씩 적어 주세요.</p>
      ${S.setOk.news ? `<textarea id="news-kw" rows="4" class="inp wide" data-keep="set:news" data-unsaved placeholder="안양 재건축&#10;평촌 리모델링">${esc(S.newsKw.join("\n"))}</textarea>
      <div class="row savebar"><button class="btn" id="news-kw-save">저장</button><a class="btn" href="#/news">📰 기사 보기</a></div>` : wait}
    </div>

    <div class="panel"><h3>🚀 호재 단계</h3>
      <p class="muted">한 줄에 <b>단계 이름 = 칸</b> 으로 적어요. 칸은 ${LEVELS.join(" · ")} 중 하나예요. (전체 보기 보드에서 그 칸에 놓여요)</p>
      ${S.setOk.hojae_stages ? `<div class="grid3 eq">${[["traffic", "🚇 교통"], ["dev", "🏗 개발"], ["other", "🏢🌳🏫 일자리·환경·학군"]].map(([g, n]) => `<div><div class="lbl">${n}</div>
        <textarea class="inp wide hst" data-g="${g}" data-keep="set:hst-${g}" data-unsaved rows="8">${esc(stagesOf(g === "other" ? "job" : g).map(([a, lv]) => `${a} = ${LEVELS[lv]}`).join("\n"))}</textarea></div>`).join("")}</div>
      <div class="row savebar"><button class="btn" id="hst-save">저장</button><button class="btn" id="hst-reset">처음 상태로</button></div>` : wait}
    </div>

    <div class="panel"><h3>📥 입지 자료 자동 수집</h3>
      ${dataStatus()}
      <p class="muted">매달 3일 새벽에 자동으로 받고, 빠진 게 있으면 매주 월요일에 이어서 받아요. 바로 받으려면 GitHub → Actions → 입지 자료 자동 수집 → Run workflow. 학군·공급·인구 이동은 단지 아틀라스가 모은 자료를 바로 써서 따로 받을 필요가 없어요.</p>
    </div>

    <div class="panel"><h3>📊 엑셀 자료 관리</h3>
      ${(() => { const xs = liveCards().filter((c) => c.type === "excel").sort(byRecent);
        return xs.length ? `<div class="list">${xs.map((c) => `<div class="item" data-id="${c.id}"><div class="ic">📊</div><div class="main"><div class="ttl">${esc(c.title)}${c.private ? " 🔒" : ""}</div>
          <div class="meta">${chips(c)}</div></div></div>`).join("")}</div>
          <p class="muted">총 ${xs.reduce((a, c) => a + (c.rowCount || 0), 0).toLocaleString()}줄</p>` : `<p class="muted">아직 올린 엑셀이 없어요.</p>`; })()}
      <div class="row"><button class="btn" data-upload="">📤 엑셀 올리기</button></div>
      <p class="muted">엑셀 표 내용은 용량이 커서 백업에 들어가지 않아요. 원본 파일은 PC나 구글 드라이브에 따로 보관해 두세요.</p>
    </div>

    <div class="panel"><h3>🗂 정리</h3>
      <div class="row wrap"><a class="btn" href="#/trash">🗑 휴지통 (${allCards().filter((c) => c.deleted).length + trashedReps().length})</a>
        <a class="btn" href="#/untagged">🏷 꼬리표 없는 카드 (${liveCards().filter(isUntagged).length})</a></div>
    </div>`;
}
let metaBusy = false;
function loadMeta() {
  if (metaBusy) return; metaBusy = true;
  B.getMeta().then((m) => { S.backupMeta = m; }, (e) => { S.backupErr = errText(e); }).finally(() => { metaBusy = false; UI.soft(); });
}

export function bindSettings() {
  if (!$("viewer-list")) return;
  document.querySelectorAll("#viewer-list [data-rm]").forEach((b) => b.onclick = async () => {
    if (!confirm(b.dataset.rm + " 을(를) 허용 목록에서 삭제할까요?")) return;
    try { toast(savedMsg(await commit(() => F.updateDoc(accessRef(), { viewers: F.arrayRemove(b.dataset.rm) })), "삭제했어요")); } catch (e) { toast("실패: " + errText(e), true); }
  });
  $("btn-add").onclick = () => busy($("btn-add"), "", async () => {
    const v = $("viewer-input").value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return toast("이메일 형식을 확인해 주세요", true);
    if (v === OWNER) return toast("주인 이메일은 추가할 필요가 없어요", true);
    try { const how = await commit(() => F.updateDoc(accessRef(), { viewers: F.arrayUnion(v) })); forget("viewer"); if ($("viewer-input")) $("viewer-input").value = ""; toast(savedMsg(how, v + " 추가했어요")); UI.render(); }
    catch (e) { toast("실패: " + errText(e), true); }
  });

  // 설정 하나 저장 → 적던 표시를 지우고 다시 그림
  const save = (btn, id, value, keys, after, msg) => busy(btn, "저장 중…", async () => {
    try { const how = await commit(() => F.setDoc(setRef(id), { json: JSON.stringify(value) })); after(); forget(...keys); toast(savedMsg(how, msg)); UI.render(); }
    catch (e) { toast("저장 실패: " + errText(e), true); }
  });
  const nk = $("news-kw-save"); if (nk) nk.onclick = () => {
    const kws = [...new Set($("news-kw").value.split(/[\n,]/).map((x) => x.trim()).filter(Boolean))];
    save(nk, "news", kws, ["set:news"], () => { S.newsKw = kws; }, `추가 키워드 ${kws.length}개 저장했어요`);
  };
  const HK = ["set:hst-traffic", "set:hst-dev", "set:hst-other"], hs = $("hst-save");
  if (hs) {
    hs.onclick = () => {
      const obj = {};
      for (const ta of document.querySelectorAll(".hst")) {
        const rows = ta.value.split("\n").map((l) => l.split("=").map((x) => x.trim())).filter((r) => r[0]);
        const bad = rows.find((r) => !LEVELS.includes(r[1]));
        if (bad) return toast(`"${bad[0]}" 의 칸을 ${LEVELS.join("·")} 중에서 적어 주세요`, true);
        if (!rows.length) return toast("단계가 비어 있어요", true);
        obj[ta.dataset.g] = rows.map((r) => [r[0], LEVELS.indexOf(r[1])]);
      }
      save(hs, "hojae_stages", obj, HK, () => { S.hstages = obj; }, "호재 단계를 저장했어요");
    };
    $("hst-reset").onclick = () => { if (confirm("호재 단계를 처음 상태로 되돌릴까요?")) { const o = clone(DEFAULT_STAGES); save($("hst-reset"), "hojae_stages", o, HK, () => { S.hstages = o; }, "처음 상태로 되돌렸어요"); } };
  }
  const sy = $("syn-save"); if (sy) sy.onclick = () => {
    const lines = $("syn").value.split("\n").map((l) => l.trim()).filter(Boolean), groups = lines.map((l) => l.split("=").map((x) => x.trim()).filter(Boolean)).filter((g) => g.length >= 2);
    if (groups.length < lines.length && !confirm(`"=" 로 이어지지 않은 줄이 ${lines.length - groups.length}개 있어요. 그 줄은 빼고 저장할까요?`)) return;
    save(sy, "synonyms", groups, ["set:syn"], () => { S.synonyms = groups; }, `동의어 ${groups.length}묶음 저장했어요`);
  };

  const ready = () => { if (synced()) return true; toast("자료를 아직 다 불러오지 못했어요. 인터넷을 확인하고 잠시 뒤 다시 해 주세요", true); return false; };
  $("bk-now").onclick = () => ready() && busy($("bk-now"), "백업 중…", async () => {
    try { const r = await B.snapshot(pack()); S.backupMeta = await B.getMeta(); S.backupErr = ""; S.warn = null; toast(`백업했어요 (카드 ${r.count}개 · 임보 ${r.reports}개)`); UI.render(); }
    catch (e) { toast("백업 실패: " + errText(e), true); }
  });
  $("bk-json").onclick = () => ready() && busy($("bk-json"), "만드는 중…", async () => { try { await B.downloadJSON(pack()); toast("백업 파일을 내려받았어요"); } catch (e) { toast("실패: " + errText(e), true); } });
  $("bk-xlsx").onclick = () => busy($("bk-xlsx"), "만드는 중…", async () => {
    const rows = liveCards().sort(byRecent).map((c) => ({
      종류: (TYPES[c.type] || TYPES.memo)[1], 제목: cardTitle(c), 내용: c.body || "",
      답변: (c.answers || []).map((a) => `[${a.who || ""}/${a.source || ""}] ${a.text || ""}`).join("\n"),
      상태: c.type === "question" ? (c.status === "done" ? "해결" : "미해결") : c.stage || "",
      강의: c.type === "lecture" ? whoOf(c) : (c.lecture || ""), 중요: c.star ? "⭐" : "",
      입지: (c.locs || []).map((k) => LOC[k]?.n).join(", "), 지역: (c.type === "hojae" ? (c.regions || []).map(regionLabel).join(", ") : "") || regionLabel(c.region),
      꼬리표: (c.free || []).join(", "), 나만보기: c.private ? "예" : "",
      만든날: new Date(c.createdAt).toLocaleString("ko-KR"), 고친날: new Date(c.updatedAt).toLocaleString("ko-KR")
    }));
    if (!rows.length) return toast("내보낼 카드가 없어요", true);
    try { await B.downloadExcel(rows); } catch (e) { toast(e.message, true); }
  });
  $("bk-file").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { confirmRestore(await B.readJSONFile(f), `파일 "${f.name}"`); } catch (err) { toast(err.message, true); }
    e.target.value = "";
  };
  $("bk-restore").onclick = () => busy($("bk-restore"), "불러오는 중…", async () => {
    let meta; try { meta = await B.getMeta(); } catch (e) { return toast("실패: " + errText(e), true); }
    const ds = meta.dates || [];
    if (!ds.length) return toast("아직 보관본이 없어요", true);
    openModal(`<div class="sheet-h">보관본에서 되살리기<button class="x" data-close>✕</button></div>
      <p class="muted">날짜를 고르면 무엇을 되살릴지 먼저 보여드려요. 그 뒤에 새로 만든 것은 지우지 않아요.</p>
      <div class="list">${ds.map((d) => `<div class="item flat"><div class="main"><div class="ttl">${esc(d.date)}</div>
        <div class="meta muted">카드 ${d.count}개${d.reports !== undefined ? ` · 임보 ${d.reports}개` : " · 임보는 없음(예전 방식)"}</div></div><div class="side"><button class="btn btn-small" data-day="${esc(d.date)}">살펴보기</button></div></div>`).join("")}</div>`);
    $("sheet").querySelectorAll("[data-day]").forEach((b) => b.onclick = () => busy(b, "여는 중…", async () => {
      try { confirmRestore(await B.loadSnapshot(b.dataset.day), `${b.dataset.day} 보관본`); } catch (err) { toast(errText(err), true); }
    }));
  });
}

function confirmRestore(data, label) {
  if (!synced()) return toast("지금 자료를 아직 다 불러오지 못했어요. 잠시 뒤 다시 해 주세요", true);
  const live = data.cards.filter((c) => c.id && !c.deleted), lost = live.filter((c) => { const n = S.cards.get(c.id); return !n || n.deleted; });
  const reps = data.reports.filter((r) => r.id && !r.deleted).map((r) => { const n = S.reports.get(r.id); return { r, st: !n || n.deleted ? "lost" : (n.updatedAt || 0) > (r.updatedAt || 0) ? "newer" : "same" }; }).sort((a, b) => (a.st === "lost" ? 0 : 1) - (b.st === "lost" ? 0 : 1) || (b.r.updatedAt || 0) - (a.r.updatedAt || 0));
  const nSet = Object.keys(data.settings || {}).length, ST = { lost: `<span class="chip warnc">지금 없음</span>`, newer: `<span class="chip">지금 것이 더 새로움</span>`, same: `<span class="chip">지금과 같음</span>` };
  openModal(`<div class="sheet-h">되살릴 것 고르기<button class="x" data-close>✕</button></div>
    <p>${esc(label)}</p>
    <div class="lbl">🗂 카드 <span class="muted">(지금 ${liveCards().length}개)</span></div>
    <div class="gbox"><label class="chk"><input type="radio" name="rs-c" value="lost" ${lost.length ? "checked" : ""}> 지워졌거나 없는 카드만 되살리기 <b>${lost.length}개</b></label>
      <label class="chk"><input type="radio" name="rs-c" value="all"> 모든 카드를 보관본 내용으로 덮어쓰기 <b>${live.length}개</b></label>
      <label class="chk"><input type="radio" name="rs-c" value="none" ${lost.length ? "" : "checked"}> 카드는 그대로 두기</label></div>
    <div class="lbl">📝 임보 <span class="muted">${data.reports.length ? "" : "(이 보관본에는 임보가 없어요)"}</span></div>
    ${reps.length ? `<div class="gbox scroll">${reps.map((x) => `<label class="chk"><input type="checkbox" data-rr="${esc(x.r.id)}" ${x.st === "lost" ? "checked" : ""}> ${esc(x.r.title)} (${esc(x.r.ym || "")}) <span class="muted small">${esc(regionOfRep(x.r))}</span> ${ST[x.st]}</label>`).join("")}</div>` : ""}
    ${nSet ? `<label class="chk"><input type="checkbox" id="rs-s"> ⚙ 설정도 보관본으로 <span class="muted small">(판단 기준·동의어·내 목차 양식·호재 단계·뉴스 검색어)</span></label>` : ""}
    <p class="muted small">보관본에 없는 지금 자료는 지우지 않아요.</p>
    <div class="sheet-f"><span class="spacer"></span><button class="btn" data-close>취소</button><button class="btn btn-gold-s" id="rs-go">되살리기</button></div>`);
  $("rs-go").onclick = async () => {
    const mode = $("sheet").querySelector("[name=rs-c]:checked").value, ids = [...$("sheet").querySelectorAll("[data-rr]:checked")].map((x) => x.dataset.rr), set = !!($("rs-s") && $("rs-s").checked);
    if (mode === "none" && !ids.length && !set) return toast("되살릴 것을 골라 주세요", true);
    if (navigator.onLine === false) return toast("인터넷이 연결된 뒤에 해 주세요", true);
    if (mode === "all" && !confirm(`카드 ${live.length}개를 모두 보관본 내용으로 덮어써요. 그 뒤에 고친 내용은 사라져요. 계속할까요?`)) return;
    const btn = $("rs-go"); btn.disabled = true;
    try {
      const n = await B.restore({ ...data, cards: mode === "all" ? data.cards : lost }, { cards: mode !== "none", reports: ids, settings: set }, (d, t) => { if (btn.isConnected) btn.textContent = `${d}/${t}`; });
      closeModal(); S.warn = null; toast(`${n}개를 되살렸어요`); UI.render();
    } catch (e) { toast("되살리기 실패: " + errText(e), true); btn.disabled = false; btn.textContent = "되살리기"; }
  };
}
