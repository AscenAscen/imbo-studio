/* ─────────────────────────────────────────────────────────
   naverquote.js — 🔄 네이버 시세 자동 수집 ↔ 시세트래킹 (2026-12, 3단계)
   ① [수집용 엑셀 받기]  시세트래킹 표 엑셀 + 맨 뒤 칸(아틀라스ID·네이버번호·전용㎡·수집일·세낀)
                          네이버번호는 data/naver/*.json (🔗 네이버 단지 연결 결과)에서 찾음
   ② 네이버부동산에서 [아틀라스 수집 버튼 → 내 단지 호가]에 그 엑셀을 넣어 수집 → 결과 .json / .xlsx
   ③ [수집 결과 올리기]  미리보기 → 복구 지점 자동 저장 → 수집한 달 칸에 매매·매매 개수·전세·전세 개수 채움
   규칙: 직접 적은 값은 절대 덮어쓰지 않음(자동값만 새 값으로) · 자동값 표시 it.qa[달][칸]=1, 수집 시각 it.qn[달]
         세 낀 매물만 있는 평형은 그 최저가 + it.qs[달]=1 (표에 "세낀" 표시) · 금액 단위는 만원 (시세트래킹과 같음)
   ───────────────────────────────────────────────────────── */
const NaverQuote = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => U.esc(s == null ? '' : String(s));
  const COLLECTOR = '#atlas-collector';   // 가이드·설정 탭의 수집 버튼 카드
  const F4 = ['s', 'sn', 'r', 'rn'], FN = { s: '매매', sn: '매매 개수', r: '전세', rn: '전세 개수' };

  /* ── 아틀라스 단지 → 네이버 번호 (올려 둔 네이버 단지 목록에서) ── */
  let mapP = null;
  function naverMap(fresh) {
    if (mapP && !fresh) return mapP;
    mapP = (async () => {
      const get = Data.naver;
      const idx = await get('index.json'), m = new Map();
      const files = await Promise.all(Object.keys((idx && idx.r) || {}).map(c => get(`${c}.json`)));
      files.forEach(f => ((f && f.items) || []).forEach(it => (it.a || []).forEach(([c, k]) => m.set(c + '|' + k, it.n))));
      return m;
    })();
    return mapP;
  }

  /* ── ① 수집용 엑셀 ── */
  async function exportForNaver() {
    const m = await naverMap(true), map = new Map();
    const ids = new Set(Tracking.checkedIds());
    let hit = 0, all = 0;
    for (const it of Tracking.all()) {
      const n = it.nv || m.get(it.code + '|' + it.key); if (n) map.set(it.id, n);
      if (!ids.size || ids.has(it.id)) { all++; if (n) hit++; }
    }
    await Tracking.excel({ naver: { map } });
    U.toast(`수집용 엑셀을 받았어요. 네이버 번호를 찾은 단지 ${hit}/${all}개 (못 찾은 단지는 수집 버튼이 이름으로 찾아요)`);
  }

  /** 정해진 시세트래킹 단지만 수집용 엑셀로 (한판정리 '시세트래킹 단지로 보기'에서 씀) — list: 시세트래킹 단지들, tag: 파일 이름 앞말 */
  async function exportList(list, tag) {
    if (!list || !list.length) return U.toast('받을 단지가 없어요.');
    const m = await naverMap(true), map = new Map(); let hit = 0;
    for (const it of list) { const n = it.nv || m.get(it.code + '|' + it.key); if (n) { map.set(it.id, n); hit++; } }
    await Tracking.excel({ naver: { map }, list, tag });
    U.toast(`수집용 엑셀을 받았어요 (${list.length}개). 네이버 번호를 찾은 단지 ${hit}/${list.length}개 (못 찾은 단지는 수집 버튼이 이름으로 찾아요)`);
  }

  /* ── ③ 결과 읽기 (.json 또는 .xlsx) → { ym, at, rows:[{ id, s, sn, r, rn, sk, note }] } ── */
  const ymOf = (s) => { const m = String(s || '').match(/(20\d\d)\D?(\d{1,2})/); return m ? +m[1] * 100 + +m[2] : 0; };
  const numOr = (v) => (v === '' || v == null || isNaN(+v) ? null : Math.round(+v));
  async function readFile(f) {
    if (/\.json$/i.test(f.name)) {
      const j = JSON.parse(await f.text());
      if (!j || j.type !== 'atlas-naver-quotes' || !Array.isArray(j.rows)) throw new Error('아틀라스 수집 버튼의 "내 단지 호가" 결과 파일이 아니에요.');
      return { ym: j.ym || ymOf(j.local || j.at), at: j.local || j.at || '', rows: j.rows };
    }
    await needXLSX();
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }), ws = wb.Sheets[wb.SheetNames[0]];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    const h = aoa.findIndex(r => r.includes('아틀라스ID'));
    if (h < 1) throw new Error('수집용 엑셀이 아니에요. (맨 뒤 "아틀라스ID" 칸이 없어요)');
    const head = aoa[h], top = aoa[h - 1], ci = (n) => head.indexOf(n);
    const idC = ci('아틀라스ID'), dC = ci('수집일'), kC = ci('세낀'), lsC = ci('세낀최저'), ldC = ci('세낀입주');
    const nC = ci('네이버번호'), gC = ci('전용㎡'), nmC = ci('단지명');                                   // 2026.12 한판정리: 판에 없는 단지를 넣을 때 씀
    const all = aoa.slice(h + 1).filter(r => r[idC]);
    /* 2026.12 수집 버튼이 못 모은 줄(네이버에서 못 찾음 · 불러오기 실패 · 멈춰서 안 모은 줄)은 "수집일"이 비어 있어요 → 건너뜀
       (예전엔 빈 값으로 읽혀서 한판정리에서 "호가 사라짐"으로 덮어썼음) */
    const body = dC >= 0 ? all.filter(r => String(r[dC] ?? '').trim()) : all, skipped = all.length - body.length;
    const skippedIds = dC >= 0 ? all.filter(r => !String(r[dC] ?? '').trim()).map(r => String(r[idC])) : [];
    const at = String((body.find(r => r[dC]) || [])[dC] || ''), ym = ymOf(at);
    if (!ym) throw new Error(all.length ? '수집한 줄이 하나도 없어요 ("수집일" 칸이 모두 비어 있어요). 수집 버튼으로 채운 결과 엑셀인지 확인해 주세요.' : '"수집일" 칸이 비어 있어요. 수집 버튼으로 채운 엑셀을 올려 주세요.');
    const g = head.findIndex((x, i) => x === '매매' && String(top[i]).trim() === Tracking.ymLabel(ym));
    if (g < 0) throw new Error(`엑셀에 ${Tracking.ymLabel(ym)} 칸이 없어요.`);
    return { ym, at, rows: body.map(r => ({ id: String(r[idC]), n: nC >= 0 ? (+r[nC] || null) : null, g: gC >= 0 ? (+r[gC] || null) : null, nm: nmC >= 0 ? String(r[nmC] || '') : '', s: numOr(r[g]), sn: numOr(r[g + 1]), r: numOr(r[g + 3]), rn: numOr(r[g + 4]), sk: String(r[kC]).trim() === '세낀', ls: lsC >= 0 ? numOr(r[lsC]) : null, lsd: ldC >= 0 ? String(r[ldC] || '') : '' })) , skipped, skippedIds };
  }

  /* ── 미리보기 계산 ── */
  function plan(res) {
    const byId = new Map(Tracking.all().map(it => [it.id, it]));
    return res.rows.map(x => {
      const it = byId.get(x.id);
      if (!it) return { x, it: null, ch: [], skip: '시세트래킹에 없는 단지' };
      const q = (it.quotes || {})[res.ym] || {}, qa = (it.qa || {})[res.ym] || {}, ch = [];
      for (const f of F4) {
        const v = x[f]; if (v == null) continue;
        if (q[f] != null && !qa[f]) { if (q[f] !== v) ch.push({ f, old: q[f], v, act: 'keep' }); continue; }
        if (q[f] === v) continue;
        ch.push({ f, old: q[f] ?? null, v, act: q[f] == null ? 'new' : 'auto' });
      }
      return { x, it, ch };
    });
  }
  function apply(res, pl) {
    let n = 0, cells = 0;
    Tracking.addMonth(res.ym);
    for (const p of pl) {
      if (!p.it) continue;
      const it = p.it, ym = res.ym, todo = p.ch.filter(c => c.act !== 'keep');
      it.quotes = it.quotes || {}; const q = it.quotes[ym] = { ...(it.quotes[ym] || {}) };
      it.qa = it.qa || {}; const qa = it.qa[ym] = { ...(it.qa[ym] || {}) };
      todo.forEach(c => { q[c.f] = c.v; qa[c.f] = 1; cells++; });
      if (!Object.keys(qa).length) delete it.qa[ym];
      const sAuto = q.s != null && qa.s;
      it.qs = it.qs || {}; if (sAuto && p.x.sk) it.qs[ym] = 1; else if (sAuto) delete it.qs[ym];
      if (todo.length || sAuto) { (it.qt = it.qt || {})[ym] = U.ymd(new Date()).toString().replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3'); (it.qn = it.qn || {})[ym] = res.at; n++; }
    }
    Tracking.save();
    Store.set('apt.trkNaverAt', String(res.at).slice(0, 16));
    Tracking.render();
    return { n, cells };
  }

  /* ── 화면 ── */
  const eok = (v) => (v == null ? '-' : (v / 10000).toFixed(2).replace(/\.?0+$/, '') + '억');
  const val = (f, v) => (v == null ? '-' : f === 's' || f === 'r' ? eok(v) : v + '개');
  function css() {
    if ($('nqCss')) return;
    const s = document.createElement('style'); s.id = 'nqCss';
    s.textContent = `
input.num.nauto{color:var(--text,#fff);font-weight:800;font-style:normal}
.skmark{display:inline-block;margin-left:3px;padding:0 5px;border-radius:6px;font-size:10.5px;line-height:1.6;background:rgba(234,179,8,.18);color:#b45309;font-weight:700;vertical-align:middle}
#nqModal .nqbox{width:min(900px,100%);max-height:92vh;overflow:auto}
#nqModal table{width:100%;border-collapse:collapse;font-size:13px}#nqModal td,#nqModal th{padding:5px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
#nqModal .keep{color:var(--muted,#8b949e);text-decoration:line-through}#nqModal .new{color:#16a34a;font-weight:700}#nqModal .auto{color:#2563eb;font-weight:700}
#nqModal .nqrow{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px}`;
    document.head.appendChild(s);
  }
  function modal() {
    let m = $('nqModal'); if (m) return m;
    m = document.createElement('div'); m.className = 'modal'; m.id = 'nqModal'; m.hidden = true;
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) m.hidden = true; });
    document.body.appendChild(m); return m;
  }
  async function upload(f, onDone) {
    let res; try { res = await readFile(f); } catch (e) { return U.toast('읽지 못했어요: ' + (e.message || e)); }
    const pl = plan(res), m = modal();
    const fill = pl.filter(p => p.ch.some(c => c.act !== 'keep')), keep = pl.reduce((a, p) => a + p.ch.filter(c => c.act === 'keep').length, 0), miss = pl.filter(p => !p.it);
    const rows = pl.filter(p => p.it && (p.ch.length || p.x.sk)).map(p => `<tr><td>${esc(p.it.name)} <small>${esc(p.it.g)}㎡</small>${p.x.sk ? ' <small class="skmark">세낀</small>' : ''}</td><td>${p.ch.map(c => `<div class="${c.act}">${FN[c.f]}: ${val(c.f, c.old)} → ${val(c.f, c.v)}${c.act === 'keep' ? ' (직접 적은 값이라 그대로 둠)' : c.act === 'auto' ? ' (지난 자동값 바꿈)' : ''}</div>`).join('') || '<span class="hint" style="margin:0">바뀌는 값 없음</span>'}</td></tr>`).join('');
    m.innerHTML = `<div class="modalbox nqbox"><div class="bar"><strong>🔄 네이버 시세 올리기 — 미리보기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0">수집: <b>${esc(res.at)}</b> → <b>${esc(Tracking.ymLabel(res.ym))}</b> 칸에 넣어요. 채울 단지 <b>${fill.length}</b>개${keep ? ` · 직접 적은 값이라 그대로 두는 칸 ${keep}개` : ''}${miss.length ? ` · 시세트래킹에 없는 단지 ${miss.length}개(건너뜀)` : ''}</p>
      <p class="hint" style="margin:0 0 6px">초록 = 빈 칸에 새로 채움 · 파랑 = 지난 자동값을 새 값으로 · 회색 줄 = 직접 적은 값이라 안 바꿈. 올리기 직전 상태는 <b>복구 지점</b>으로 자동 저장돼요.</p>
      <div style="max-height:52vh;overflow:auto"><table><tr><th>단지</th><th>바뀌는 값</th></tr>${rows || '<tr><td colspan="2">바뀌는 값이 없어요.</td></tr>'}</table></div>
      <div class="nqrow"><button class="primary" id="nqApply" ${fill.length ? '' : 'disabled'}>${esc(Tracking.ymLabel(res.ym))} 칸에 올리기</button><button data-close>취소</button></div></div>`;
    m.hidden = false;
    $('nqApply').onclick = async () => {
      $('nqApply').disabled = true;
      if (typeof Safety !== 'undefined' && Safety.point) { const ok = await Safety.point('시세트래킹 네이버 시세 올리기 직전', `${Tracking.ymLabel(res.ym)} · ${fill.length}개 단지`); if (!ok && !confirm('복구 지점을 저장하지 못했어요. 그래도 올릴까요?')) { $('nqApply').disabled = false; return; } }
      const r = apply(res, pl);
      m.hidden = true;
      if (typeof onDone === 'function') { try { onDone(r); } catch (e) { console.error(e); } }
      U.toast(`네이버 시세를 올렸어요: ${r.n}개 단지 · ${r.cells}칸 (되돌리려면 가이드·설정 → 안전 보관 → 복구 지점)`);
    };
  }

  /** 여러 결과 파일 한 번에 (2026.12) — 수집 시각이 이른 파일부터 차례로 올림 (같은 칸이면 나중 것이 남음). 복구 지점은 한 번만 */
  async function uploadMany(files, onDone) {
    files = [...(files || [])];
    if (files.length <= 1) return files[0] ? upload(files[0], onDone) : undefined;
    const list = [];
    for (const f of files) { try { const res = await readFile(f); list.push({ f, res }); } catch (e) { list.push({ f, err: String(e && e.message || e) }); } }
    const ok = list.filter(x => x.res).sort((a, b) => String(a.res.at).localeCompare(String(b.res.at)));
    const sum = (x) => { const pl = plan(x.res); return { fill: pl.filter(p => p.ch.some(c => c.act !== 'keep')).length, keep: pl.reduce((a, p) => a + p.ch.filter(c => c.act === 'keep').length, 0), miss: pl.filter(p => !p.it).length, skipped: x.res.skipped || 0 }; };
    const rows = list.map(x => { if (x.err) return `<tr><td>${esc(x.f.name)}</td><td colspan="2" style="color:#f87171">읽지 못했어요: ${esc(x.err)}</td></tr>`;
      const s = sum(x); return `<tr><td>${esc(x.f.name)}</td><td>${esc(String(x.res.at).slice(0, 16))} → ${esc(Tracking.ymLabel(x.res.ym))}</td><td>채울 단지 <b>${s.fill}</b>${s.keep ? ` · 직접 적은 칸 ${s.keep}개 그대로` : ''}${s.miss ? ` · 시세트래킹에 없는 단지 ${s.miss}` : ''}${s.skipped ? ` · 못 모은 줄 ${s.skipped} 건너뜀` : ''}</td></tr>`; }).join('');
    const m = modal();
    m.innerHTML = `<div class="modalbox nqbox"><div class="bar"><strong>🔄 네이버 시세 올리기 — 파일 ${files.length}개</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0">수집 시각이 이른 파일부터 차례로 올려요 (같은 칸이면 나중 파일 값이 남아요). 직접 적은 값은 바꾸지 않아요. 올리기 직전 상태는 <b>복구 지점</b>으로 한 번 저장돼요.</p>
      <div style="max-height:52vh;overflow:auto"><table><tr><th>파일</th><th>수집 → 칸</th><th>내용</th></tr>${rows}</table></div>
      <div class="nqrow"><button class="primary" id="nqApply" ${ok.length ? '' : 'disabled'}>${ok.length}개 파일 올리기</button><button data-close>취소</button></div></div>`;
    m.hidden = false;
    $('nqApply').onclick = async () => {
      $('nqApply').disabled = true;
      if (typeof Safety !== 'undefined' && Safety.point) { const done = await Safety.point('시세트래킹 네이버 시세 올리기 직전', `파일 ${ok.length}개`); if (!done && !confirm('복구 지점을 저장하지 못했어요. 그래도 올릴까요?')) { $('nqApply').disabled = false; return; } }
      let n = 0, cells = 0;
      for (const x of ok) { const r = apply(x.res, plan(x.res)); n += r.n; cells += r.cells; }
      m.hidden = true;
      if (typeof onDone === 'function') { try { onDone({ n, cells }); } catch (e) { console.error(e); } }
      U.toast(`네이버 시세를 올렸어요: 파일 ${ok.length}개 · ${n}개 단지 · ${cells}칸 (되돌리려면 가이드·설정 → 안전 보관 → 복구 지점)`);
    };
  }

  /* ── 시세트래킹 도구 서랍에 칸 추가 ── */
  function mount() {
    const ex = $('btnTrkExcel'); if (!ex || $('nqSec')) return;
    css();
    const sec = document.createElement('div'); sec.className = 'drawsec'; sec.id = 'nqSec';
    sec.innerHTML = `<h4>🔄 네이버 시세 자동 수집</h4>
      <button id="nqOut" class="primary">① 수집용 엑셀 받기</button><button id="nqIn">② 수집 결과 올리기</button><input type="file" id="nqFile" accept=".json,.xlsx,application/json" multiple hidden>
      <span class="hint" style="margin:0;width:100%">① 엑셀을 받아 → 네이버부동산에서 <a href="${COLLECTOR}">아틀라스 수집 버튼</a>의 [내 단지 호가]에 넣고 수집 → 받은 결과 파일(.json 또는 .xlsx)을 ②로 올리면 이번 달 칸이 채워져요. 체크한 단지만(없으면 보이는 단지 전체). <b>직접 적은 값은 바꾸지 않아요.</b> <b>진한 흰 글씨</b> = 네이버 자동값, <span class="skmark">세낀</span> = 세 낀 매물만 있어서 그 최저가.</span>`;
    const host = ex.closest('.drawsec'); host.parentNode.insertBefore(sec, host);
    $('nqOut').onclick = () => exportForNaver().catch(e => U.toast('실패: ' + (e.message || e)));
    $('nqIn').onclick = () => $('nqFile').click();
    $('nqFile').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) uploadMany(fs); };
  }
  function init() { css(); mount(); }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else setTimeout(init, 0); }
  return { naverMap, exportForNaver, exportList, readFile, plan, apply, upload, uploadMany, mount };
})();
