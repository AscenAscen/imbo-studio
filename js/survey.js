/* ─────────────────────────────────────────────────────────
   survey.js — [전수조사] 탭
   ① 내 조사 기록: 어느 지역(시/군/구 → 동)을 언제 조사했는지 조회, 이름·메모·완료 표시, 지난 조사와 비교
   ② 조사 화면: 한 지역의 모든 단지·평형을 시세트래킹과 같은 양식으로 깔아 놓고 호가를 달마다 적음
      → 가격대 등으로 좁히고 정렬 → 후보 표시 → 시세트래킹에 담기
   호가·세대수·상태 등 적은 값은 시세트래킹과 같은 곳에 저장됩니다. (Tracking.rec)
   ③ (2026-12, 5단계) 네이버 단지 기준: data/naver/{지역코드}.json 이 있으면 그 단지 목록으로 표를 만듦
      (실거래가 없는 단지도 나옴) · 종류(아파트·재건축·분양권)·59/74/84 빠른 고르기 · 세대수 기본 300 이상
      [📥 네이버 시세 올리기] = 아틀라스 수집 버튼 "지역 호가" 결과(.json/.xlsx) → 미리보기 → 복구 지점 → 수집한 달 칸에 채움
      직접 적은 값은 덮어쓰지 않음 · 자동값 rec.qa[달][칸]=1, 세낀 rec.qs[달]=1, 수집 시각 rec.qn[달], 네이버 번호 rec.nv
   ───────────────────────────────────────────────────────── */
const Survey = (() => {
  const $ = (id) => document.getElementById(id);
  const PAGE = 200, MKEY = 'apt.surveyMeta.v1';
  let regions = [], regMap = new Map(), reg = null, rows = [], view = [], base = [], shown = 0;
  const checked = new Set(), openGu = new Set();
  let ui = Store.get('apt.svUi', { info: false });
  let cmpLast = null;
  let nvInfo = { has: false, n: 0, asOf: '' };                     // 이 지역 네이버 단지 목록 상태
  const NV_KIND = { A01: '아파트', A04: '재건축', B01: '분양권' };
  const binOf = (a) => { a = +a; return a >= 58 && a < 61 ? 59 : a >= 72 && a < 77 ? 74 : a >= 83 && a < 86 ? 84 : Math.floor(a); };
  const jn = (j) => String(j || '').replace(/\s+/g, '').replace(/(외\s*\d+\s*필지|일원|일대|번지)$/g, '').replace(/^산/, '산');
  const nvLink = (n) => `https://fin.land.naver.com/complexes/${n}`;
  let colCode = Store.get('apt.svCfCode', null), sf = null;   // 엑셀식 열 필터 (다른 지역으로 바꾸면 값 필터만 초기화)
  const RC = (r) => (r._c || compute(r));
  function svCols() {
    const N = ColFilter.numCol, T = ColFilter.txtCol, m = month();
    const ai = (r, f) => { const v = RC(r).rc[f]; return v != null && String(v).trim() !== '' ? String(v).trim() : (Kit.autoInfo(r)[f] || ''); };
    const out = {
      cand: T('후보', (r) => (RC(r).rc.cand ? '후보' : '일반')), status: T('상태', (r) => RC(r).rc.status),
      band: { label: '가격대', get: (r) => RC(r).band, num: (r) => RC(r).base },
      si: T('시', () => U.siGu(reg[1], reg[2])[0]), gu: T('구', () => U.siGu(reg[1], reg[2])[1]), dong: T('동', (r) => r.dong), zone: T('생활권', (r) => RC(r).rc.zone),
      name: T('단지명', (r) => r.name), year: N('연식', (r) => r.buildYear || null, 'n'), age: N('연차', (r) => (r.buildYear ? CONFIG.toAge(r.buildYear) : null), 'n'),
      house: N('세대수', (r) => parseInt(RC(r).rc.households, 10) || r.hh || null, 'n'), area: { label: '평형', get: (r) => `${r.g}㎡ (${CONFIG.toPyeong(r.g)}평)`, num: (r) => r.g },
      struct: T('구조', (r) => ai(r, 'structure')), rooms: N('방', (r) => parseInt(ai(r, 'rooms'), 10) || null, 'n'), baths: N('화', (r) => parseInt(ai(r, 'baths'), 10) || null, 'n'),
      peak: N('전고점', (r) => RC(r).peak), drop: N('전고 대비 하락률', (r) => RC(r).drop, 'pct'), trough: N('전저점', (r) => RC(r).trough), rise: N('전저 대비 상승률', (r) => RC(r).rise, 'pct'),
      ask: N('호가-실거래', (r) => RC(r).askGap, 'diff'),
    };
    if (m) {
      const F = [['s', '매매', 'eok', (c) => c.q.s], ['sn', '매매 개수', 'n', (c) => c.q.sn], ['sd', '매매 전월 대비', 'diff', (c) => c.sd], ['r', '전세', 'eok', (c) => c.q.r], ['rn', '전세 개수', 'n', (c) => c.q.rn],
        ['rd', '전세 전월 대비', 'diff', (c) => c.rd], ['gap', '매-전(투자금)', 'eok', (c) => c.gap], ['gd', '투자금 전월 대비', 'diff', (c) => c.gd], ['ratio', '전세가율', 'rat', (c) => c.ratio], ['rtd', '전세가율 전월 대비', 'pctp', (c) => c.rtd]];
      F.forEach(([f, n, kind, g]) => { out['q_' + f] = N(`${Tracking.ymLabel(m)} ${n}`, (r) => g(RC(r)) ?? null, kind); });
    }
    out.sale = N('최근 매매 실거래', (r) => r.sale?.price ?? null); out.rent = N('최근 전세 실거래', (r) => r.rent?.price ?? null);
    out.memo = T('메모', (r) => RC(r).rc.memo);
    return out;
  }
  const SF = () => sf || (sf = ColFilter.create({ key: 'sv', cols: svCols, bar: 'svCfBar', sortSel: 'svSort', onChange: () => apply() }));

  const eok = (v) => (v == null ? '' : String(+(v / 10000).toFixed(4)));
  const eokT = (v) => (v == null ? '-' : +(v / 10000).toFixed(2) + '억');
  const toMan = (text) => { const n = parseFloat(String(text).replace(/,/g, '')); return isNaN(n) ? null : Math.round(n * 10000); };
  const month = () => +$('svMonth').value || 0;
  const prevMonth = () => { const ms = Tracking.getMonths(), i = ms.indexOf(month()); return i >= 0 ? ms[i + 1] : undefined; };
  const ymText = (ym) => `${String(ym).slice(0, 4)}-${String(ym).slice(4)}`;
  const meta = () => Store.get(MKEY, {});
  const parseId = (id) => { const rest = id.slice(6), h = rest.lastIndexOf('#'), key = rest.slice(0, h); return { code: id.slice(0, 5), key, g: +rest.slice(h + 1), ...Data.parseKey(key) }; };
  const regName = (code) => { const r = regMap.get(code); return r ? U.siGu(r[1], r[2]).filter(Boolean).join(' ') : code; };

  async function init() {
    nvCss();
    regions = await Data.regions();
    regMap = new Map(regions.map(r => [r[0], r]));
    const sidos = [...new Set(regions.map(r => r[1]))];
    $('svSido').innerHTML = sidos.map(x => `<option>${U.esc(x)}</option>`).join('');
    const saved = Store.get('apt.lastRegion', null);
    if (saved && sidos.includes(saved.sido)) $('svSido').value = saved.sido;
    fillSgg(saved?.code);
    $('svSido').onchange = () => fillSgg();
    $('btnSurvey').onclick = () => load();
    const now = new Date();
    $('svNewMonth').value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    $('btnSvAddMonth').onclick = () => {
      const ym = +($('svNewMonth').value || '').replace('-', '');
      if (!ym) return U.toast('추가할 달을 고르세요.');
      if (!Tracking.addMonth(ym)) return U.toast(`${Tracking.ymLabel(ym)} 은(는) 이미 있습니다. "기록할 달"에서 고르세요.`);
      fillMonths(ym); apply(); U.toast(`${Tracking.ymLabel(ym)} 기록 칸을 만들었습니다.`);
    };
    $('svMonth').onchange = apply;
    $('svStatus').innerHTML = '<option value="*">전체</option>' + Tracking.STATUSES.map(s => `<option value="${s}">${s || '(상태 없음)'}</option>`).join('');
    ['svDong', 'svSort', 'svZone', 'svStatus', 'svOnlyQuoted', 'svUnfilled', 'svCand', 'svRecent', 'svHouseNa', 'svKind', 'svNvOnly'].forEach(id => { $(id).onchange = apply; });
    if ($('svHouse').value === '') $('svHouse').value = '300';            // 세대수 기본 300 세대 이상 (지우면 전체)
    $('btnSvNv').onclick = () => { if (!rows.length) return U.toast('먼저 지역을 불러오세요. (올린 파일의 지역으로 자동으로 바꿔 줍니다)'); $('svNvFile').click(); };
    $('svNvFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) nvUpload(f); };
    // 평형: 체크박스 직접 고르기 + 소형·중형·대형 빠른 고르기
    $('svAreaList').onchange = () => { areaFromBox(); apply(); };
    $('svAreaBox').onclick = (e) => {
      const q = e.target.closest('button[data-area-q]')?.dataset.areaQ; if (!q) return;
      const bins = q === 'b3' ? [59, 74, 84] : /^\d+$/.test(q) ? [+q] : null;   // 수집 버튼과 같은 묶음: 59 = 58~60.9㎡, 74 = 72~76.9㎡, 84 = 83~85.9㎡
      $('svAreaList').querySelectorAll('input[data-g]').forEach(b => { const g = +b.dataset.g; b.checked = bins ? bins.includes(binOf(g)) : q === 'all' || (q === 's' ? g < 60 : q === 'm' ? g >= 60 && g <= 85 : g > 85); });
      areaFromBox(); apply();
    };
    let timer;
    ['svFind', 'svMin', 'svMax', 'svYear', 'svHouse', 'svHouseMax', 'svAreaMin', 'svAreaMax'].forEach(id => { $(id).oninput = () => { clearTimeout(timer); timer = setTimeout(apply, 300); }; });
    $('svAreaUnit').onchange = apply;
    document.addEventListener('mousedown', (e) => {
      const ab = $('svAreaBox'); if (ab.open && !ab.contains(e.target)) ab.open = false;   // 평형 목록도 바깥을 누르면 접힘
    });
    $('btnSvMore').onclick = () => { shown += PAGE; render(); };
    $('btnSvInfo').onclick = () => { ui.info = !ui.info; Store.set('apt.svUi', ui); render(); };
    $('btnSvTrack').onclick = () => {
      const sel = rows.filter(r => checked.has(r.id));
      if (!sel.length) return U.toast('먼저 표에서 단지를 체크하세요.');
      Tracking.add(sel);
      sel.forEach(r => { if (r.nv) { const rc = Tracking.rec(r.id); if (rc && rc.nv !== r.nv) rc.nv = r.nv; } });   // 네이버 번호도 같이 → 시세트래킹 수집용 엑셀에 바로 들어감
      Tracking.save(); checked.clear(); render();
    };
    if ($('btnSvToMap')) $('btnSvToMap').onclick = () => {
      const sel = rows.filter(r => checked.has(r.id));
      if (!sel.length) return U.toast('먼저 표에서 단지를 체크하세요.');
      const n = PriceMap.send(sel.map(r => r.id));
      U.toast(`${sel.length}개 단지를 트래킹지도로 보냈습니다. (새로 ${n}개) 트래킹지도 탭에서 확인하세요.`);
    };
    $('btnSvSame').onclick = sameAsLast;
    $('btnSvSeen').onclick = () => { rows.forEach(r => { const rc = Tracking.rec(r.id); if (rc && r.sale) rc.seenSale = r.sale.d; }); Tracking.save(); render(); U.toast('새 거래 표시를 지웠습니다.'); };
    $('btnSvExcel').onclick = excel;
    $('btnSvOp').onclick = () => {
      if (!rows.length) return U.toast('먼저 지역을 불러오세요.');
      OpFill.open({ title: `전수조사 · ${reg[2]}`, fields: ['s', 'sn', 'r', 'rn'], targets: rows.map(r => ({ id: r.id, nv: r.nv, name: r.name, sub: r.dong })), has: (t, ym, f) => OpFill.has(Tracking.rec(t.id), ym, f),
        apply: (L) => { L.forEach(r => OpFill.putRec(Tracking.rec(r.t.id, true), r)); const ms = [...new Set(L.map(r => r.ym))].sort((a, b) => b - a); ms.forEach(m => Tracking.addMonth(m)); Tracking.save(); if (ms.length) fillMonths(month() || ms[0]); apply(); } });
    };
    $('btnSvPaste').onclick = () => { if (!rows.length) return U.toast('먼저 지역을 불러오세요.'); if (!month()) return U.toast('먼저 [달 추가]로 기록할 달을 만드세요.'); $('pasteText').value = ''; $('pasteResult').textContent = ''; $('pastePreviewWrap').hidden = true; $('pasteApply').disabled = true; pastePlan = []; $('pasteModal').hidden = false; $('pasteText').focus(); };
    $('pasteClose').onclick = () => { $('pasteModal').hidden = true; };
    $('pasteApply').onclick = pasteApply;
    $('pasteCheck').onclick = pastePreview;
    $('pasteText').oninput = () => { $('pasteApply').disabled = true; };
    // 조사 기록
    ['svhRegion', 'svhFrom', 'svhTo'].forEach(id => { $(id).onchange = renderHistory; });
    $('btnSvhExcel').onclick = historyExcel;
    $('svcRegion').onchange = () => fillCompare();
    $('svcDong').onchange = () => fillCompare(true);
    $('btnSvCompare').onclick = compare;
    $('btnSvcExcel').onclick = compareExcel;
    fillMonths(); renderHistory();
  }

  function fillSgg(code) {
    const list = regions.filter(r => r[1] === $('svSido').value);
    $('svSgg').innerHTML = list.map(r => `<option value="${r[0]}">${U.esc(r[2])}</option>`).join('');
    if (code && list.some(r => r[0] === code)) $('svSgg').value = code;
  }
  function fillMonths(select) {
    const ms = Tracking.getMonths(), cur = select || month();
    $('svMonth').innerHTML = ms.length ? ms.map(m => `<option value="${m}">${Tracking.ymLabel(m)}</option>`).join('') : '<option value="">(달 추가를 먼저)</option>';
    if (ms.includes(cur)) $('svMonth').value = cur;
  }

  /* ═════════════ ① 내 조사 기록 ═════════════ */
  /** 적어 둔 호가를 (지역, 동, 달) 로 모음 → Map "code|dong|ym" → { code, dong, ym, list:[{id,name,g,q,rec}] } */
  function collect() {
    const out = new Map();
    for (const { id, rec } of Tracking.allRecords()) {
      const p = parseId(id);
      for (const m of Object.keys(rec.quotes || {})) {
        const q = rec.quotes[m];
        if (q.s == null && q.r == null) continue;
        const k = `${p.code}|${p.dong}|${m}`;
        if (!out.has(k)) out.set(k, { code: p.code, dong: p.dong, ym: +m, list: [] });
        out.get(k).list.push({ id, name: p.name, g: p.g, q, rec, at: (rec.qt || {})[m] || '' });
      }
    }
    return out;
  }
  const summarize = (list) => { const s = list.map(x => x.q.s).filter(v => v != null); return { n: list.length, avg: s.length ? s.reduce((a, b) => a + b, 0) / s.length : null, at: list.map(x => x.at).sort().pop() || '' }; };

  function renderHistory() {
    const data = [...collect().values()];
    const codes = [...new Set(data.map(d => d.code))].sort((a, b) => regName(a).localeCompare(regName(b), 'ko'));
    const keep = (sel, opts) => { const v = sel.value; sel.innerHTML = opts; if ([...sel.options].some(o => o.value === v)) sel.value = v; };
    keep($('svhRegion'), '<option value="">전체 지역</option>' + codes.map(c => `<option value="${c}">${U.esc(regName(c))}</option>`).join(''));
    keep($('svcRegion'), codes.map(c => `<option value="${c}">${U.esc(regName(c))}</option>`).join(''));
    fillCompare(true);
    const fr = +($('svhFrom').value || '').replace('-', '') || 0, to = +($('svhTo').value || '').replace('-', '') || 999999, rc = $('svhRegion').value;
    const list = data.filter(d => (!rc || d.code === rc) && d.ym >= fr && d.ym <= to);
    $('svHistCount').textContent = data.length ? `조사한 지역 ${codes.length}곳 · 달 ${new Set(data.map(d => d.ym)).size}개` : '';
    const table = $('svHist');
    if (!list.length) { table.innerHTML = `<tbody><tr><td class="c" style="color:var(--sub);padding:22px">${data.length ? '조건에 맞는 조사 기록이 없습니다.' : '아직 조사 기록이 없습니다. 아래에서 지역을 불러와 호가를 적으면 여기에 쌓입니다.'}</td></tr></tbody>`; return; }
    const mt = meta(), gus = new Map();
    for (const d of list) { const k = `${d.code}|${d.ym}`; if (!gus.has(k)) gus.set(k, { code: d.code, ym: d.ym, dongs: [] }); gus.get(k).dongs.push(d); }
    const order = [...gus.values()].sort((a, b) => b.ym - a.ym || regName(a.code).localeCompare(regName(b.code), 'ko'));
    const edit = (key, f, ph) => `<input data-meta="${U.esc(key)}" data-f="${f}" value="${U.esc((mt[key] || {})[f] || '')}" placeholder="${ph}">`;
    const done = (key) => `<input type="checkbox" data-done="${U.esc(key)}" ${(mt[key] || {}).done ? 'checked' : ''} title="조사 끝냄 표시">`;
    let body = '';
    for (const gu of order) {
      const gk = `${gu.code}|${gu.ym}`, mk = `${gu.code}||${gu.ym}`, s = summarize(gu.dongs.flatMap(d => d.list)), isOpen = openGu.has(gk);
      body += `<tr class="gu${(mt[mk] || {}).done ? ' done' : ''}"><td class="l"><button class="mini" data-toggle="${gk}">${isOpen ? '▼' : '▶'}</button> <b>${U.esc(regName(gu.code))}</b></td><td class="c">${Tracking.ymLabel(gu.ym)}</td>` +
        `<td>${s.n}개 <small>동 ${gu.dongs.length}곳</small></td><td>${eokT(s.avg)}</td><td class="c">${s.at ? s.at.slice(2).replace(/-/g, '.') : '-'}</td><td class="l">${edit(mk, 'name', '조사 이름')}</td><td class="l">${edit(mk, 'memo', '메모')}</td><td class="c">${done(mk)}</td>` +
        `<td class="c"><button class="mini" data-open="${gu.code}||${gu.ym}">열기</button> <button class="mini" data-cmp="${gu.code}||${gu.ym}">비교</button></td></tr>`;
      if (isOpen) for (const d of gu.dongs.sort((a, b) => a.dong.localeCompare(b.dong, 'ko'))) {
        const dk = `${d.code}|${d.dong}|${d.ym}`, ds = summarize(d.list);
        body += `<tr class="dong${(mt[dk] || {}).done ? ' done' : ''}"><td class="l">　　${U.esc(d.dong)}</td><td class="c">${Tracking.ymLabel(d.ym)}</td><td>${ds.n}개</td><td>${eokT(ds.avg)}</td><td class="c">${ds.at ? ds.at.slice(2).replace(/-/g, '.') : '-'}</td>` +
          `<td class="l">${edit(dk, 'name', '조사 이름')}</td><td class="l">${edit(dk, 'memo', '메모')}</td><td class="c">${done(dk)}</td>` +
          `<td class="c"><button class="mini" data-open="${dk}">열기</button> <button class="mini" data-cmp="${dk}">비교</button></td></tr>`;
      }
    }
    table.innerHTML = '<thead><tr><th class="l">지역 (▶ 를 누르면 동별로 펼쳐짐)</th><th class="c">조사한 달</th><th>입력한 단지</th><th>평균 매매 호가</th><th class="c">마지막 입력일</th><th class="l">조사 이름</th><th class="l">메모</th><th class="c">완료</th><th class="c">보기</th></tr></thead><tbody>' + body + '</tbody>';
    table.onclick = (e) => {
      const t = e.target;
      if (t.dataset.toggle) { openGu.has(t.dataset.toggle) ? openGu.delete(t.dataset.toggle) : openGu.add(t.dataset.toggle); renderHistory(); }
      if (t.dataset.open) { const [code, dong, ym] = t.dataset.open.split('|'); openSurvey(code, dong, +ym); }
      if (t.dataset.cmp) { const [code, dong, ym] = t.dataset.cmp.split('|'); startCompare(code, dong, +ym); }
    };
    table.onchange = (e) => {
      const t = e.target, all = meta();
      if (t.dataset.meta) { (all[t.dataset.meta] = all[t.dataset.meta] || {})[t.dataset.f] = t.value.trim(); Store.set(MKEY, all); }
      if (t.dataset.done) { (all[t.dataset.done] = all[t.dataset.done] || {}).done = t.checked; Store.set(MKEY, all); t.closest('tr').classList.toggle('done', t.checked); }
    };
  }

  /** 조사 기록에서 [열기]: 그 지역·동·달의 조사 화면으로 */
  async function openSurvey(code, dong, ym) {
    const r = regMap.get(code); if (!r) return;
    $('svSido').value = r[1]; fillSgg(code);
    await load(true);
    fillMonths(ym);
    $('svDong').value = dong || ''; $('svOnlyQuoted').checked = true; $('svUnfilled').checked = false; $('svCand').checked = false; $('svRecent').checked = false;
    ['svFind', 'svMin', 'svMax', 'svYear', 'svHouse', 'svHouseMax', 'svAreaMin', 'svAreaMax'].forEach(id => { $(id).value = ''; });
    SF().reset(); fillAreas(true); $('svHouseNa').checked = false; $('svZone').value = ''; $('svStatus').value = '*';
    apply();
    $('svBody').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function historyExcel() {
    const fr = +($('svhFrom').value || '').replace('-', '') || 0, to = +($('svhTo').value || '').replace('-', '') || 999999, rc = $('svhRegion').value;
    const list = [...collect().values()].filter(d => (!rc || d.code === rc) && d.ym >= fr && d.ym <= to);
    if (!list.length) return U.toast('내려받을 조사 기록이 없습니다.');
    const head = ['시', '구', '동', '단지명', '전용㎡', '평형', '상태', '매매(만원)', '매매 개수', '전세(만원)', '전세 개수', '매-전(만원)', '전세가율(%)', '세대수', '생활권', '메모', '입력일'];
    const sheets = [...new Set(list.map(d => d.ym))].sort((a, b) => b - a).map(ym => ({
      name: ymText(ym), rows: [head].concat(list.filter(d => d.ym === ym).flatMap(d => {
        const r = regMap.get(d.code), [si, gu] = r ? U.siGu(r[1], r[2]) : ['', ''];
        return d.list.map(x => [si, gu, d.dong, x.name, x.g, x.rec.pyeong || CONFIG.toPyeong(x.g) + '평', x.rec.status || '', x.q.s ?? '', x.q.sn ?? '', x.q.r ?? '', x.q.rn ?? '',
          x.q.s != null && x.q.r != null ? x.q.s - x.q.r : '', x.q.s && x.q.r ? +(x.q.r / x.q.s * 100).toFixed(1) : '', x.rec.households || '', x.rec.zone || '', x.rec.memo || '', x.at]);
      }).sort((a, b) => (b[7] || 0) - (a[7] || 0))),
    }));
    U.download(`전수조사_기록_${U.stamp()}`, sheets, 'xlsx');
  }

  /* ── 지난 조사와 비교 ── */
  function fillCompare(keepDong) {
    const code = $('svcRegion').value, data = [...collect().values()].filter(d => d.code === code);
    if (!keepDong) $('svcDong').value = '';
    const dv = $('svcDong').value, dongs = [...new Set(data.map(d => d.dong))].sort((a, b) => a.localeCompare(b, 'ko'));
    $('svcDong').innerHTML = '<option value="">구 전체</option>' + dongs.map(d => `<option>${U.esc(d)}</option>`).join('');
    if (dongs.includes(dv)) $('svcDong').value = dv;
    const dong = $('svcDong').value, ms = [...new Set(data.filter(d => !dong || d.dong === dong).map(d => d.ym))].sort((a, b) => b - a);
    const opts = ms.map(m => `<option value="${m}">${Tracking.ymLabel(m)}</option>`).join('');
    const a = $('svcA').value, b = $('svcB').value;
    $('svcA').innerHTML = opts; $('svcB').innerHTML = opts;
    $('svcB').value = ms.includes(+b) ? b : (ms[0] || '');
    $('svcA').value = ms.includes(+a) && a !== $('svcB').value ? a : (ms[1] || ms[0] || '');
  }
  function startCompare(code, dong, ym) {
    $('svcRegion').value = code; fillCompare(); $('svcDong').value = dong || ''; fillCompare(true);
    const ms = [...$('svcB').options].map(o => +o.value);
    $('svcB').value = ym; const older = ms.filter(m => m < ym)[0];
    if (!older) return U.toast('비교할 이전 조사가 없습니다. 같은 지역을 두 달 이상 조사해야 비교할 수 있습니다.');
    $('svcA').value = older; compare();
  }

  function compare() {
    const code = $('svcRegion').value, dong = $('svcDong').value, A = +$('svcA').value, B = +$('svcB').value;
    if (!code || !A || !B) return U.toast('비교할 조사 기록이 없습니다.');
    if (A === B) return U.toast('서로 다른 두 달을 고르세요.');
    const [a, b] = A < B ? [A, B] : [B, A];
    const map = new Map();
    for (const { id, rec } of Tracking.allRecords()) {
      const p = parseId(id);
      if (p.code !== code || (dong && p.dong !== dong)) continue;
      const qa = rec.quotes?.[a], qb = rec.quotes?.[b];
      if (!qa && !qb) continue;
      map.set(id, { dong: p.dong, name: p.name, g: p.g, a: qa || {}, b: qb || {} });
    }
    const sub = (x, y) => (x == null || y == null ? null : y - x);
    const list = [...map.values()].map(r => ({ ...r, ds: sub(r.a.s, r.b.s), dr: sub(r.a.r, r.b.r), dn: sub(r.a.sn, r.b.sn),
      ga: sub(r.a.r, r.a.s), gb: sub(r.b.r, r.b.s), note: r.a.s == null && r.a.r == null ? '새로 조사' : r.b.s == null && r.b.r == null ? '이번에 빠짐' : '' }));
    list.forEach(r => { r.dg = r.ga == null || r.gb == null ? null : r.gb - r.ga; });
    list.sort((x, y) => (x.ds == null) - (y.ds == null) || Math.abs(y.ds || 0) - Math.abs(x.ds || 0) || x.name.localeCompare(y.name, 'ko'));
    const both = list.filter(r => r.ds != null);
    const avg = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null);
    const up = both.filter(r => r.ds > 0).length, down = both.filter(r => r.ds < 0).length, same = both.length - up - down;
    const dAvg = avg(both.map(r => r.ds)), rAvg = avg(list.filter(r => r.dr != null).map(r => r.dr)), nSum = list.filter(r => r.dn != null).reduce((s, r) => s + r.dn, 0);
    const scope = `${regName(code)}${dong ? ' ' + dong : ''}`;
    cmpLast = { scope, a, b, list };
    const card = (k, v, s2 = '', cls = '') => `<div class="card"><div class="k">${k}</div><div class="v ${cls}">${v}</div><div class="s">${s2}</div></div>`;
    $('svcCards').innerHTML = card(`${scope} · ${Tracking.ymLabel(a)} → ${Tracking.ymLabel(b)}`, `${both.length}개 비교`, `전체 ${list.length}개 중 두 달 모두 매매 호가를 적은 단지`) +
      card('매매 호가', `<span class="up">상승 ${up}</span> · <span class="down">하락 ${down}</span>`, `그대로 ${same}개`) +
      card('평균 매매 변동', dAvg == null ? '-' : U.diff(Math.round(dAvg)), '두 달 모두 적은 단지 기준', U.cls(dAvg)) +
      card('평균 전세 변동', rAvg == null ? '-' : U.diff(Math.round(rAvg)), '', U.cls(rAvg)) +
      card('매물 수 변동', list.some(r => r.dn != null) ? (nSum > 0 ? '+' : '') + nSum + '개' : '-', '두 달 모두 매물 수를 적은 단지 합계');
    const pr = (v) => (v == null ? '-' : eokT(v)), df = (v) => `<td class="${U.cls(v)}">${U.diff(v)}</td>`;
    $('svcTable').innerHTML = `<thead><tr><th class="l">동</th><th class="l">단지명</th><th>평형</th><th>매매 ${a % 100}월</th><th>매매 ${b % 100}월</th><th>변동</th><th>전세 ${a % 100}월</th><th>전세 ${b % 100}월</th><th>변동</th><th>매물 수</th><th>투자금 ${a % 100}월</th><th>투자금 ${b % 100}월</th><th>변동</th><th class="l">비고</th></tr></thead><tbody>` +
      list.map(r => `<tr><td class="l">${U.esc(r.dong)}</td><td class="l"><b>${U.esc(r.name)}</b></td><td>${r.g}㎡</td><td>${pr(r.a.s)}</td><td>${pr(r.b.s)}</td>${df(r.ds)}<td>${pr(r.a.r)}</td><td>${pr(r.b.r)}</td>${df(r.dr)}` +
        `<td>${r.a.sn ?? '-'} → ${r.b.sn ?? '-'}</td><td>${pr(r.ga)}</td><td>${pr(r.gb)}</td>${df(r.dg)}<td class="l">${r.note ? `<span class="tag">${r.note}</span>` : ''}</td></tr>`).join('') + '</tbody>';
    $('svcTable').parentElement.hidden = false;
  }

  function compareExcel() {
    if (!cmpLast) return U.toast('먼저 [비교하기]를 눌러 주세요.');
    const { scope, a, b, list } = cmpLast;
    U.download(`전수조사_비교_${scope.replace(/\s+/g, '')}_${a}-${b}`, [{ name: '비교', rows: [['동', '단지명', '전용㎡', `매매 ${ymText(a)}`, `매매 ${ymText(b)}`, '매매 변동', `전세 ${ymText(a)}`, `전세 ${ymText(b)}`, '전세 변동', `매물 수 ${ymText(a)}`, `매물 수 ${ymText(b)}`, `투자금 ${ymText(a)}`, `투자금 ${ymText(b)}`, '투자금 변동', '비고'],
      ...list.map(r => [r.dong, r.name, r.g, r.a.s ?? '', r.b.s ?? '', r.ds ?? '', r.a.r ?? '', r.b.r ?? '', r.dr ?? '', r.a.sn ?? '', r.b.sn ?? '', r.ga ?? '', r.gb ?? '', r.dg ?? '', r.note])] },
      { name: '설명', rows: [['항목', '설명'], ['금액 단위', '만원'], ['변동', '최근 달 - 이전 달'], ['투자금', '매매 - 전세']] }], 'xlsx');
  }

  /* ═════════════ ② 조사 화면 ═════════════ */
  /** 이 지역 모든 단지·평형 불러오기 (2020년 이후 실거래로 전고점·전저점·최근 실거래 계산) */
  async function load(quiet) {
    const code = $('svSgg').value;
    reg = regMap.get(code);
    if (!reg) return;
    const btn = $('btnSurvey');
    btn.disabled = true; btn.textContent = '불러오는 중…';
    try {
      const idx = await Data.index(code);
      if (!Object.keys(idx.c).length) {
        rows = []; $('svBody').hidden = true; $('svEmpty').hidden = false;
        $('svEmpty').innerHTML = `<b>${U.esc(reg[1])} ${U.esc(reg[2])}</b> 은(는) 아직 수집된 데이터가 없습니다.`;
        return;
      }
      Store.set('apt.lastRegion', { sido: reg[1], code });
      const nowY = new Date().getFullYear();
      const [data, kp] = await Promise.all([Data.loadYears(code, Math.floor(CONFIG.PEAK_FROM / 10000), nowY), Data.kapt(code)]);
      const map = new Map();
      const get = (key, g) => {
        const id = `${code}|${key}#${g}`;
        if (!map.has(id)) map.set(id, { id, code, sido: reg[1], sgg: reg[2], key, ...Data.parseKey(key), g, buildYear: idx.c[key] || null, hh: kp.m[key]?.[0] || null, corr: kp.m[key]?.[3] || null, sale: null, rent: null, peak: null, trough: null });
        return map.get(id);
      };
      Data.eachTrade(data.sale, null, (key, t) => {
        if (t.direct) return;                                   // 직거래 제외
        const r = get(key, t.g);
        if (!r.sale || t.d >= r.sale.d) r.sale = t;
        (r.ts || (r.ts = [])).push(t);                          // 전고점·전저점은 다 모은 뒤 Data.peakTrough 로
      });
      for (const r of map.values()) { Object.assign(r, Data.peakTrough(r.ts || [])); delete r.ts; }
      Data.eachTrade(data.rent, null, (key, t) => { const r = get(key, t.g); if (!r.rent || t.d >= r.rent.d) r.rent = t; });
      // 네이버 단지 목록 (🔗 네이버 단지 연결에서 만든 data/naver/{코드}.json) — 있으면 그 단지·평형을 모두 표에 넣음
      const nvf = await nvFile(code); await Nm.want([`${code}|`]);      // 네이버 이름도 같이 준비 (같은 파일이라 다시 받지 않음)
      nvInfo = { has: !!(nvf && nvf.items), n: nvf?.items?.length || 0, asOf: nvf?.asOf || '' };
      if (nvInfo.has) {
        const byKey = new Map(), byJ = new Map();
        for (const r of map.values()) if (r.jibun) { const k = `${r.dong}|${jn(r.jibun)}`; if (!byJ.has(k)) byJ.set(k, r.key); }
        const nvItems = [...nvf.items].sort((a, b) => ((b.a || []).length ? 1 : 0) - ((a.a || []).length ? 1 : 0));   // 연결된 단지 먼저
        for (const it of nvItems) {
          let keys = (it.a || []).filter(([c]) => c === code).map(([, k]) => k);
          if (!keys.length) { const k = byJ.get(`${it.dn}|${jn(it.j)}`); if (k && !byKey.has(k)) keys = [k]; }   // 다른 네이버 단지가 이미 붙은 줄은 빼앗지 않음   // 연결 안 됐어도 같은 동·지번의 실거래 단지가 있으면 그 단지로 (중복 줄 방지)
          const tgt = keys.length ? keys : [nvKey(it)];
          const yr = +String(it.ua || '').slice(0, 4) || null;
          tgt.forEach(k => byKey.set(k, it));
          const gs = new Map(); (it.p || []).forEach(p => { const g = Math.floor(+p[1]); if (g > 0 && !gs.has(g)) gs.set(g, p); });
          for (const [g, p] of gs) {
            const has = tgt.find(k => map.has(`${code}|${k}#${g}`));          // 여러 아틀라스 단지에 연결된 경우 실거래가 있는 쪽에 붙임
            const r = get(has || tgt[0], g);
            if (!r.buildYear && yr) r.buildYear = yr;
            if (p[5]) { r.nRooms = String(p[5]); r.nBaths = p[6] ? String(p[6]) : ''; }
            if (p[7]) r.nSt = { 10: '계', 20: '복', 30: '혼합' }[p[7]] || '';
          }
        }
        for (const r of map.values()) { const it = byKey.get(r.key); if (it) nvAttach(r, it); }
      }
      // 실거래에는 없지만 예전에 호가를 적어 둔 단지도 목록에 넣음
      for (const { id } of Tracking.allRecords()) { if (id.startsWith(code + '|') && !map.has(id)) { const p = parseId(id); get(p.key, p.g); } }
      rows = [...map.values()];
      let touched = false;
      rows.forEach(r => {
        const rc = Tracking.rec(r.id);
        if (rc && rc.nv && !r.nv) r.nv = rc.nv;                    // 지역 호가를 올리며 붙은 네이버 번호
        if (rc && r.nv && rc.nv !== r.nv) { rc.nv = r.nv; touched = true; }   // 예전 조사 기록에도 네이버 번호를 붙여 둠
        if (!r.sale && rc && rc.nlast && rc.nlast.p) r.sale = { price: rc.nlast.p, d: +String(rc.nlast.d || '').replace(/-/g, '') || 0, nv: 1 };   // 실거래 자료가 없으면 네이버 실거래
        r.st = { last: r.sale };                                // 트래킹에 담을 때 쓰는 최근가
        if (rc && r.sale && !rc.seenSale && Object.keys(rc.quotes || {}).length) { rc.seenSale = r.sale.d; touched = true; }   // 처음 본 거래는 "새 거래"가 아님
      });
      if (touched) Tracking.save();
      $('svNvOnlyL').hidden = !nvInfo.has;
      nvHead();
      const dongs = [...new Set(rows.map(r => r.dong))].sort((a, b) => a.localeCompare(b, 'ko'));
      $('svDong').innerHTML = '<option value="">전체</option>' + dongs.map(d => `<option>${U.esc(d)}</option>`).join('');
      if (colCode !== code) { if (colCode != null) SF().reset(); colCode = code; Store.set('apt.svCfCode', code); }   // 다른 지역으로 바꾸면 값 필터 초기화
      checked.clear();
      fillAreas(false);
      $('svEmpty').hidden = true; $('svBody').hidden = false;
      fillMonths(); if (!quiet) apply();
    } finally {
      btn.disabled = false; btn.textContent = '이 지역 모든 단지 불러오기';
    }
  }

  /** 한 줄의 계산값 (만원) */
  function compute(r) {
    const rc = Tracking.rec(r.id) || { quotes: {} };
    const m = month(), q = rc.quotes[m] || {}, p = rc.quotes[prevMonth()] || {};
    const peak = rc.peakO ?? r.peak?.price ?? rc.npk ?? null, trough = rc.troughO ?? r.trough?.price ?? rc.ntr ?? null;   // 실거래 자료가 없으면 네이버 실거래로 계산한 값
    const bs = q.s ?? r.sale?.price ?? null;                    // 가격대·정렬 기준: 적은 호가, 없으면 최근 실거래
    const sub = (a, b) => (a == null || b == null ? null : a - b);
    const ratio = (s, x) => (s && x ? x / s * 100 : null);
    return { rc, q, peak, trough, base: bs, quoted: q.s != null, band: bs ? CONFIG.priceBand(bs) : '',
      drop: (q.s ?? Data.refPrice(r)) && peak ? ((q.s ?? Data.refPrice(r)) / peak - 1) * 100 : null, rise: (q.s ?? Data.refPrice(r)) && trough ? ((q.s ?? Data.refPrice(r)) / trough - 1) * 100 : null,   // 호가, 없으면 최근 월평균
      askGap: q.s != null && r.sale ? q.s - r.sale.price : null,
      isNew: !!(rc.seenSale && r.sale && r.sale.d > rc.seenSale),
      sd: sub(q.s, p.s), rd: sub(q.r, p.r), gap: sub(q.s, q.r), gd: sub(sub(q.s, q.r), sub(p.s, p.r)),
      ratio: ratio(q.s, q.r), rtd: sub(ratio(q.s, q.r), ratio(p.s, p.r)) };
  }

  function calcCells(c, r) {
    const d = (v) => [U.diff(v), U.cls(v)];
    return {
      band: [(c.band || '-') + (c.base && !c.quoted ? ' <span class="star" title="호가가 없어 최근 실거래가 기준">실</span>' : ''), ''],
      drop: [U.pct(c.drop), U.cls(c.drop)], rise: [U.pct(c.rise), U.cls(c.rise)],
      ask: [c.askGap == null ? '-' : `${U.diff(c.askGap)}<small>${U.pct(c.askGap / r.sale.price * 100)}</small>`, U.cls(c.askGap)],
      sd: d(c.sd), rd: d(c.rd), gap: [c.gap == null ? '-' : U.price(c.gap), ''], gd: d(c.gd),
      ratio: [c.ratio == null ? '-' : c.ratio.toFixed(1) + '%', ''],
      rtd: [c.rtd == null ? '-' : (c.rtd > 0 ? '+' : '') + c.rtd.toFixed(1) + '%p', U.cls(c.rtd)],
    };
  }

  /* ── 평형 고르기: 지역 안에 실제로 있는 평형만 체크박스로 보여 줌. areaSel = null 이면 전체 ── */
  let areaSel = null;
  function fillAreas(reset) {
    if (reset) areaSel = null;
    const cnt = new Map();
    rows.forEach(r => cnt.set(r.g, (cnt.get(r.g) || 0) + 1));
    const gs = [...cnt.keys()].sort((a, b) => a - b);
    $('svAreaList').innerHTML = gs.map(g => `<label><input type="checkbox" data-g="${g}" ${!areaSel || areaSel.has(g) ? 'checked' : ''}> ${g}㎡ · ${CONFIG.toPyeong(g)}평 <small>${cnt.get(g).toLocaleString()}개</small></label>`).join('')
      || '<span class="hint" style="margin:0">불러온 단지가 없습니다.</span>';
    updateAreaSum();
  }
  function areaFromBox() {
    const boxes = [...$('svAreaList').querySelectorAll('input[data-g]')];
    const picked = boxes.filter(b => b.checked).map(b => +b.dataset.g);
    areaSel = picked.length === boxes.length ? null : new Set(picked);
    updateAreaSum();
  }
  function updateAreaSum() {
    const boxes = [...$('svAreaList').querySelectorAll('input[data-g]')], n = boxes.filter(b => b.checked).length;
    $('svAreaSum').textContent = !areaSel ? '전체' : n ? `${n}개 평형 선택` : '선택 없음';
  }

  /** 조건으로 좁히고 정렬 (정렬은 이때 한 번만 — 입력 중에는 줄이 움직이지 않음) */
  function apply() {
    if (!rows.length) return;
    const dong = $('svDong').value, find = $('svFind').value.trim().toLowerCase();
    const min = parseFloat($('svMin').value), max = parseFloat($('svMax').value), year = parseInt($('svYear').value, 10);
    const hMin = parseInt($('svHouse').value, 10), hMax = parseInt($('svHouseMax').value, 10), hNa = $('svHouseNa').checked;
    const houseOn = !isNaN(hMin) || !isNaN(hMax);
    const aMin = parseFloat($('svAreaMin').value), aMax = parseFloat($('svAreaMax').value), aPy = $('svAreaUnit').value === 'p';
    const areaRangeOn = !isNaN(aMin) || !isNaN(aMax);
    const inRange = (g) => { if (!areaRangeOn) return true; const v = aPy ? g / 3.305785 : g; return (isNaN(aMin) || v >= aMin) && (isNaN(aMax) || v <= aMax); };
    const onlyQ = $('svOnlyQuoted').checked, unfilled = $('svUnfilled').checked, cand = $('svCand').checked, recent = $('svRecent').checked, st = $('svStatus').value;
    const kind = $('svKind').value, nvOnly = nvInfo.has && $('svNvOnly').checked;
    const t = new Date(); const from = (t.getFullYear() - 3) * 10000 + (t.getMonth() + 1) * 100 + t.getDate();
    const inSize = (g) => (!areaSel || areaSel.has(g)) && inRange(g);
    // 생활권 목록 (이 지역에서 적어 둔 값)
    const zones = [...new Set(rows.map(r => (Tracking.rec(r.id) || {}).zone).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
    const zv = $('svZone').value;
    $('svZone').innerHTML = '<option value="">전체</option>' + zones.map(z => `<option>${U.esc(z)}</option>`).join('');
    const zone = zones.includes(zv) ? ($('svZone').value = zv) : '';
    // 진행 상황의 기준이 되는 묶음: 동·평형·최근 거래 조건까지만 적용
    base = rows.filter(r => {
      if (dong && r.dong !== dong) return false;
      if (!inSize(r.g)) return false;
      if (nvOnly && !r.nv) return false;                         // 네이버 단지 목록에 있는 단지만
      if (kind && r.kind !== kind) return false;
      const c = compute(r); r._c = c;
      const hasAny = Object.keys(c.rc.quotes || {}).length > 0;
      if (recent && !hasAny && !r.nv && !((r.sale && r.sale.d >= from) || (r.rent && r.rent.d >= from))) return false;
      return true;
    });
    view = base.filter(r => {
      const c = r._c;
      if (find && !Alias.hit(r.code, r.key, r.name, '', find)) return false;
      if (!isNaN(year) && !(r.buildYear >= year)) return false;
      if (zone && c.rc.zone !== zone) return false;
      if (st !== '*' && (c.rc.status || '') !== st) return false;
      if (onlyQ && !c.quoted) return false;
      if (unfilled && c.quoted) return false;
      if (cand && !c.rc.cand) return false;
      if (!isNaN(min) && !(c.base >= min * 10000)) return false;
      if (!isNaN(max) && !(c.base != null && c.base <= max * 10000)) return false;
      if (houseOn) {                                              // 세대수 범위 (이상·이하). 모르는 단지는 체크해야 포함
        const hh = parseInt(c.rc.households, 10) || r.hh || null;
        if (hh == null) { if (!hNa) return false; }
        else if ((!isNaN(hMin) && hh < hMin) || (!isNaN(hMax) && hh > hMax)) return false;
      }
      return true;
    });
    const by = $('svSort').value, num = (v, none) => (v == null || isNaN(v) ? none : v);
    const key = {
      name: null,
      price: (r) => -num(r._c.base, -1), priceAsc: (r) => num(r._c.base, 1e12),
      house: (r) => -num(parseInt(r._c.rc.households, 10) || r.hh, -1),
      g: (r) => -r.g, gAsc: (r) => r.g,
      gap: (r) => num(r._c.gap, 1e12), year: (r) => -(r.buildYear || 0),
      chg: (r) => -Math.abs(num(r._c.sd, 0)), ask: (r) => -num(r._c.askGap, -1e12),
    }[by];
    const sortFn = (l) => { if (by === 'zone') l.sort((a, b) => (a._c.rc.zone || '힣').localeCompare(b._c.rc.zone || '힣', 'ko') || a.name.localeCompare(b.name, 'ko') || a.g - b.g);
      else l.sort((a, b) => (key ? key(a) - key(b) : 0) || a.name.localeCompare(b.name, 'ko') || a.g - b.g); return l; };
    view = SF().apply(view, sortFn);                               // 엑셀식 열 필터·머리글 정렬
    shown = PAGE;
    render();
  }

  function progress() {
    const m = month(), fresh = rows.filter(r => r._c ? r._c.isNew : compute(r).isNew).length;
    const dong = $('svDong').value;
    $('svProgress').innerHTML = m && base.length ? `${dong || '이 지역'} ${Tracking.ymLabel(m)} 입력 <b>${base.filter(r => (Tracking.rec(r.id)?.quotes?.[m] || {}).s != null).length}</b> / ${base.length}개` : '';
    $('btnSvSeen').hidden = !fresh;
    const out = [];
    if (fresh) out.push(`호가를 적어 둔 단지 중 <b>${fresh}곳</b>에 새 매매 실거래가 있습니다. 표에서 <span class="tag">새 거래</span> 표시를 확인하세요.`);
    const bk = Vault.remindText(Tracking.allRecords().length);
    if (bk) out.push(bk);
    $('svNotice').hidden = !out.length;
    $('svNotice').innerHTML = out.map(x => `<div>${x}</div>`).join('');
    $('svNotice').onclick = (e) => { if (e.target.dataset.act === 'backup') Vault.copyCode(); };
  }

  function render() {
    const list = view.slice(0, shown), m = month();
    $('svTitle').textContent = `${reg[1]} ${reg[2]} — 단지·평형 ${view.length.toLocaleString()}개` + (view.length !== rows.length ? ` (전체 ${rows.length.toLocaleString()}개 중)` : '');
    $('btnSvInfo').textContent = ui.info ? '단지 정보 접기' : '단지 정보 펼치기';
    const G = Tracking.GROUP;
    const fx = (label, cls = '') => `<th rowspan="2" class="${cls}">${label}</th>`;
    const cfb = (k) => SF().btn(k), QF = ['s', 'sn', 'sd', 'r', 'rn', 'rd', 'gap', 'gd', 'ratio', 'rtd'];
    const head = `<thead><tr>${fx('<input type="checkbox" id="svAll" title="보이는 줄 전체 선택">', 'c')}${fx('후보' + cfb('cand'), 'c')}${fx('상태' + cfb('status'))}${fx('가격대' + cfb('band'))}${fx('시' + cfb('si'), 'l')}${fx('구' + cfb('gu'), 'l')}${fx('동' + cfb('dong'), 'l')}${fx('생활권' + cfb('zone'), 'l info')}${fx('단지명' + cfb('name'), 'l name')}` +
      `${fx('연식' + cfb('year'))}${fx('연차' + cfb('age'))}${fx('세대수' + cfb('house'))}${fx('평형' + cfb('area'))}${fx('구조' + cfb('struct'), 'info')}${fx('방' + cfb('rooms'), 'info')}${fx('화' + cfb('baths'), 'info')}${fx('링크')}${fx('전고점' + cfb('peak'))}${fx('전고 대비 하락률' + cfb('drop'))}${fx('전저점' + cfb('trough'))}${fx('전저 대비 상승률' + cfb('rise'))}${fx('호가-실거래' + cfb('ask'))}` +
      (m ? `<th colspan="10" class="grp c">${Tracking.ymLabel(m)} 기록</th>` : '<th class="grp c">먼저 위에서 [달 추가]를 눌러 기록할 달을 만드세요</th>') +
      fx('최근 매매 실거래' + cfb('sale')) + fx('최근 전세 실거래' + cfb('rent')) + fx('메모' + cfb('memo'), 'l') + fx('지도', 'c') + '</tr><tr>' +
      (m ? G.map((n, i) => `<th class="${[0, 1, 3, 4].includes(i) ? 'in' : ''}${i === 0 ? ' gl' : ''}">${n}${i === 0 || i === 3 ? '(억)' : ''}${cfb('q_' + QF[i])}</th>`).join('') : '<th></th>') + '</tr></thead>';
    const [si, gu] = U.siGu(reg[1], reg[2]);
    const pk = (t) => (t ? `${U.price(t.price)}<small>${t.d ? U.date(t.d) : ''}${t.nv ? ' 네이버' : ''}</small>` : '-');
    const body = list.map((r, i) => {
      const c = r._c = compute(r), cells = calcCells(c, r), rc = c.rc;
      const cell = (k, extra = '') => `<td data-c="${k}" class="${cells[k][1]} ${extra}">${cells[k][0]}</td>`;
      const ai = Kit.autoInfo(r);   // 자동 값(세대수·구조는 K-apt, 방·화는 평형으로 추정) — 직접 적은 값이 있으면 그 값
      const fixed = (f) => {                                    // 고정 정보(세대수·구조·방·화): 직접 적어 둔 값 > 자동 값, 고칠 칸 없이 글자로
        const own = rc[f] != null && String(rc[f]).trim() !== '', v = own ? String(rc[f]).trim() : (ai[f] || '');
        if (!v) return '<span class="hint" style="margin:0">-</span>';
        const est = !own && (f === 'rooms' || f === 'baths');
        return `<span${est ? ' class="est" title="전용면적·연식으로 추정한 흔한 구성"' : ''}>${U.esc(f === 'households' && !isNaN(+v) ? (+v).toLocaleString() : v)}</span>`; };
      const inp = (f, ph = '', cls = '') => { const own = rc[f] != null && String(rc[f]).trim() !== '', v = own ? rc[f] : (ai[f] || ''); return `<input class="${cls}${!own && v ? ' auto' : ''}" data-f="${f}" value="${U.esc(v)}" placeholder="${ph}" title="${!own && v ? (f === 'rooms' || f === 'baths' ? '평형·연식으로 추정한 값 — 고치면 직접 적은 값이 됩니다' : 'K-apt 자료로 자동 입력 — 고치면 직접 적은 값이 됩니다') : ''}">`; };
      const mk = rc.peakO == null ? U.ptMark(r, 'i') : '';
      const over = (f, v, auto) => `<td><input class="num${rc[f] != null ? ' edited' : ''}" data-o="${f}" inputmode="decimal" value="${eok(v)}" placeholder="자동" title="${auto ? `실거래 월평균 ${U.price(auto.price)} (${U.ptdn(auto)}) · 눌러서 수정, 지우면 자동값` : '자동값 없음(기간 내 거래 없음) · 직접 입력'}">${mk && f === 'peakO' ? `<small>${mk}</small>` : ''}</td>`;
      const na = (f) => !!(rc.qa && rc.qa[m] && rc.qa[m][f]), qn = (rc.qn || {})[m] || '';
      const qin = (f, ph, isPrice, first) => `<td class="${first ? 'gl' : ''}"><input class="num${na(f) ? ' nauto' : ''}" data-m="${m}" data-q="${f}" inputmode="decimal" value="${isPrice ? eok(c.q[f]) : (c.q[f] ?? '')}" placeholder="${ph}"${na(f) ? ` title="네이버 자동 수집 ${U.esc(qn)} · 직접 고치면 직접 입력값이 됩니다"` : ''}>` +
        (f === 's' && rc.qs && rc.qs[m] ? '<small class="skmark" title="세입자 없는 매물이 없어서, 세 낀 매물 중 최저가를 넣었어요">세낀</small>' : '') +
        (first && qn ? `<small class="nvat" title="네이버에서 수집한 때">${U.esc(String(qn).slice(5, 10).replace('-', '.'))} 수집</small>` : '') + '</td>';
      const link = rc.link || (r.nv ? nvLink(r.nv) : U.landLink(r.sgg, r.dong, r.name));
      return `<tr data-i="${i}" class="${Tracking.has(r.id) ? 'tracked' : ''}${c.isNew ? ' newtrade' : ''}"><td class="c"><input type="checkbox" data-chk="${i}" ${checked.has(r.id) ? 'checked' : ''}></td>` +
        `<td class="c"><button class="mini cand${rc.cand ? ' on' : ''}" data-cand="${i}" title="후보로 표시">${rc.cand ? '★' : '☆'}</button></td>` +
        `<td><select data-f="status" class="st">${Tracking.STATUSES.map(s => `<option ${s === (rc.status || '') ? 'selected' : ''} value="${s}">${s || '-'}</option>`).join('')}</select></td>` +
        `${cell('band')}<td class="l">${U.esc(si)}</td><td class="l">${U.esc(gu)}</td><td class="l">${U.esc(r.dong)}</td><td class="l info">${inp('zone', '생활권')}</td>` +
        `<td class="l name"><a href="#" class="cxlink" data-cx="${U.esc(r.id)}" title="단지 한 장 요약">${U.esc(Nm.text(r.id, r.name))}</a>${Nm.small(r.id, r.name)}${c.isNew ? ' <span class="tag">새 거래</span>' : ''}${r.kind && r.kind !== 'A01' ? ` <span class="tag">${NV_KIND[r.kind] || r.kind}</span>` : ''}${r.nv && !r.peak && !r.rent && !(r.sale && !r.sale.nv) ? ' <span class="tag" title="네이버 단지 목록에만 있고 2020년 이후 실거래 자료가 없는 단지">네이버</span>' : ''}</td>` +
        `<td>${r.buildYear || '-'}</td><td>${r.buildYear ? CONFIG.toAge(r.buildYear) : '-'}</td><td>${fixed('households')}</td><td>${r.g}㎡<small>${U.esc(rc.pyeong || CONFIG.toPyeong(r.g) + '평')}</small></td><td class="info">${fixed('structure')}</td><td class="info">${fixed('rooms')}</td><td class="info">${fixed('baths')}</td>` +
        `<td><a class="btn mini" href="${U.esc(link)}" target="_blank" rel="noopener">열기</a></td>` +
        `${over('peakO', c.peak, r.peak)}${cell('drop')}${over('troughO', c.trough, r.trough)}${cell('rise')}${cell('ask')}` +
        (m ? qin('s', '예: 14.3', true, true) + qin('sn', '개') + cell('sd') + qin('r', '예: 7.5', true) + qin('rn', '개') + cell('rd') + cell('gap') + cell('gd') + cell('ratio') + cell('rtd') : '<td class="gl"></td>') +
        `<td class="sale">${pk(r.sale)}</td><td class="rent">${pk(r.rent)}</td><td class="l">${inp('memo', '메모', 'memo')}</td><td class="c"><button class="mini" data-map="${i}">위치</button></td></tr>`;
    }).join('');
    const table = $('svTable');
    table.className = ui.info ? '' : 'hideinfo';
    table.innerHTML = head + `<tbody>${body}</tbody>`;
    $('svNote').textContent = view.length > list.length ? `${view.length.toLocaleString()}개 중 ${list.length.toLocaleString()}개를 표시했습니다. 조건으로 좁히거나 [더 보기]를 누르세요. (엑셀에는 좁힌 결과 전체가 들어갑니다)` : (view.length ? '' : '조건에 맞는 단지가 없습니다.');
    $('btnSvMore').hidden = view.length <= list.length;
    progress();
    table.querySelector('#svAll').onclick = (e) => { list.forEach(r => (e.target.checked ? checked.add(r.id) : checked.delete(r.id))); render(); $('svAll').checked = e.target.checked; };
    const tbody = table.querySelector('tbody');
    tbody.onclick = (e) => {
      const t = e.target;
      if (t.dataset.chk != null) { const r = list[+t.dataset.chk]; t.checked ? checked.add(r.id) : checked.delete(r.id); }
      if (t.dataset.map != null) App.showMap(list[+t.dataset.map]);
      if (t.dataset.cand != null) { const rc = Tracking.rec(list[+t.dataset.cand].id, true); rc.cand = !rc.cand; Tracking.save(); t.textContent = rc.cand ? '★' : '☆'; t.classList.toggle('on', rc.cand); }
    };
    tbody.onchange = (e) => {
      const t = e.target, tr = t.closest('tr');
      if (!tr || t.type === 'checkbox') return;
      const r = list[+tr.dataset.i], rc = Tracking.rec(r.id, true);
      if (t.dataset.f) {
        rc[t.dataset.f] = t.value.trim();
        const av = Kit.autoInfo(r)[t.dataset.f] || '';               // 지우면 자동 값으로 돌아감
        if (!rc[t.dataset.f] && av) { t.value = av; t.classList.add('auto'); } else t.classList.remove('auto');
      }
      if (t.dataset.o) {
        const v = toMan(t.value), auto = (t.dataset.o === 'peakO' ? r.peak : r.trough)?.price ?? null;
        if (v == null || v === auto) { delete rc[t.dataset.o]; t.value = eok(auto); t.classList.remove('edited'); }
        else { rc[t.dataset.o] = v; t.classList.add('edited'); }
      }
      if (t.dataset.q) {
        const f = t.dataset.q, m2 = +t.dataset.m || month();     // 칸을 그릴 때의 달에 저장 (달을 바꾸는 순간에도 엉뚱한 달에 들어가지 않게)
        const q = rc.quotes[m2] = rc.quotes[m2] || {};
        const v = (f === 's' || f === 'r') ? toMan(t.value) : (t.value.trim() === '' || isNaN(parseInt(t.value, 10)) ? null : parseInt(t.value, 10));
        if (rc.qa && rc.qa[m2]) { delete rc.qa[m2][f]; if (!Object.keys(rc.qa[m2]).length) delete rc.qa[m2]; }   // 직접 고치면 자동값 표시를 뗌
        if (f === 's' && rc.qs) delete rc.qs[m2];
        t.classList.remove('nauto'); t.removeAttribute('title'); if (f === 's') t.parentElement.querySelector('.skmark')?.remove();
        if (v == null) { delete q[f]; t.value = ''; } else { q[f] = v; (rc.qt = rc.qt || {})[m2] = Tracking.sameDay(); if (r.sale && !rc.seenSale) rc.seenSale = r.sale.d; }
        if (!Object.keys(q).length) delete rc.quotes[m2];
        if (f === 's' && v != null && Tracking.has(r.id)) rc.lastSale = v;
      }
      const cells = calcCells(r._c = compute(r), r);             // 계산 칸만 다시 그림
      tr.querySelectorAll('td[data-c]').forEach(td => { const x = cells[td.dataset.c]; if (x) { td.innerHTML = x[0]; td.className = x[1]; } });
      Tracking.save(); progress();
      if (t.dataset.q) renderHistory();
    };
  }

  /** 지난 기록과 같음 — 체크한 단지에만 적용 */
  function sameAsLast() {
    const m = month(), p = prevMonth();
    if (!m || !p) return U.toast('복사할 지난 기록이 없습니다. (고른 달보다 앞선 기록 달이 있어야 합니다)');
    const sel = view.filter(r => checked.has(r.id));
    if (!sel.length) return U.toast('먼저 표에서 단지를 체크하세요. (전수조사에서는 체크한 단지에만 적용합니다)');
    let n = 0;
    for (const r of sel) {
      const rc = Tracking.rec(r.id, true);
      if (!rc.quotes[p] || (rc.quotes[m] && (rc.quotes[m].s != null || rc.quotes[m].r != null))) continue;
      rc.quotes[m] = { ...rc.quotes[p] }; (rc.qt = rc.qt || {})[m] = Tracking.sameDay(); n++;
    }
    Tracking.save(); apply(); renderHistory();
    U.toast(n ? `${n}개 단지에 ${Tracking.ymLabel(p)} 값을 넣었습니다.` : '채울 단지가 없습니다. (이미 적었거나 지난 기록이 없음)');
  }

  /** 엑셀 붙여넣기: 단지명 / 전용㎡ / 매매(억) / 전세(억) / 매매 개수 / 전세 개수
      ① [미리보기]로 줄마다 어느 단지에 들어갈지·이상한 값이 없는지 먼저 확인 → ② [넣기] */
  let pastePlan = [];
  function pasteParse() {
    const m = month(), pm = prevMonth(), lines = $('pasteText').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const norm = (s) => String(s).replace(/\s+/g, '').toLowerCase();
    const byName = new Map();
    rows.forEach(r => { [norm(r.name), ...Alias.of(r.code, r.key).split(',').map(norm).filter(Boolean)].forEach(k => { if (!byName.has(k)) byName.set(k, []); byName.get(k).push(r); }); });
    const dong = $('svDong').value, plan = [], used = new Set();
    for (const line of lines) {
      const c = line.split(/\t|,| {2,}/).map(x => x.trim());
      const nameKey = norm(c[0] || '');
      if (!nameKey || /단지명|아파트명/.test(c[0])) continue;                    // 제목 줄은 건너뜀
      let cand = byName.get(nameKey) || [...byName.entries()].filter(([k]) => k.includes(nameKey) || nameKey.includes(k)).flatMap(([, v]) => v);
      cand = [...new Set(cand)];
      if (dong) cand = cand.filter(r => r.dong === dong);
      const a = (c[1] || '').replace(/㎡|m2/gi, '');
      if (/평/.test(a)) { const py = parseInt(a, 10); cand = cand.filter(r => CONFIG.toPyeong(r.g) === py); }
      else if (a && !isNaN(parseFloat(a))) cand = cand.filter(r => r.g === Math.floor(parseFloat(a)));
      const p = { text: `${c[0]}${c[1] ? ' ' + c[1] : ''}`, s: toMan(c[2] || ''), r: toMan(c[3] || ''), sn: parseInt(c[4], 10), rn: parseInt(c[5], 10), err: '', warn: [] };
      const names = new Set(cand.map(r => r.key));
      if (!cand.length) p.err = '단지를 찾지 못함 (이름을 확인하거나 별칭을 등록하세요)';
      else if (cand.length !== 1 || names.size !== 1) p.err = `여러 개와 맞음 — 평형을 적어 주세요 (${[...new Set(cand.map(r => `${r.name} ${r.g}㎡`))].slice(0, 4).join(', ')})`;
      else if (p.s == null && p.r == null) p.err = '가격이 없음';
      else {
        const r = p.row = cand[0], rc = Tracking.rec(r.id) || { quotes: {} }, old = rc.quotes[m] || {}, last = rc.quotes[pm] || {};
        if (used.has(r.id)) p.warn.push('같은 단지가 두 번 나옴 (아래 줄 값이 남음)');
        used.add(r.id);
        const big = (v) => v != null && (v < 3000 || v > 2000000);
        if (big(p.s) || big(p.r)) p.warn.push('금액 단위 확인 (억 단위로 적어야 함. 예: 9.5)');
        if (p.s != null && p.r != null && p.r >= p.s) p.warn.push('전세가 매매보다 비쌈');
        if (p.s != null && last.s && Math.abs(p.s / last.s - 1) > 0.2) p.warn.push(`지난 기록(${Kit.eok(last.s)})과 20% 넘게 차이`);
        if (p.s != null && r.sale && Math.abs(p.s / r.sale.price - 1) > 0.3) p.warn.push(`최근 실거래(${Kit.eok(r.sale.price)})와 30% 넘게 차이`);
        if ((p.s != null && old.s != null && old.s !== p.s) || (p.r != null && old.r != null && old.r !== p.r)) p.warn.push(`이미 적은 값을 바꿈 (${old.s != null ? '매매 ' + Kit.eok(old.s) : ''}${old.r != null ? ' 전세 ' + Kit.eok(old.r) : ''})`);
      }
      plan.push(p);
    }
    return plan;
  }
  function pastePreview() {
    if (!$('pasteText').value.trim()) return U.toast('붙여 넣은 내용이 없습니다.');
    pastePlan = pasteParse();
    const ok = pastePlan.filter(p => !p.err), warn = ok.filter(p => p.warn.length), bad = pastePlan.filter(p => p.err);
    $('pasteResult').innerHTML = `<b>${Tracking.ymLabel(month())}</b> 기록에 넣을 줄 <b>${ok.length}개</b>` + (warn.length ? ` (그중 확인 필요 <b class="rent">${warn.length}개</b>)` : '') + (bad.length ? ` · 넣지 못하는 줄 <b class="up">${bad.length}개</b>` : '') +
      (ok.length ? ' — 표를 확인하고 <b>[넣기]</b>를 누르세요.' : '');
    $('pastePreview').innerHTML = '<thead><tr><th class="c">상태</th><th class="l">붙여 넣은 줄</th><th class="l">들어갈 단지</th><th>매매</th><th>전세</th><th>매물(매/전)</th><th class="l">확인할 점</th></tr></thead><tbody>' +
      pastePlan.map(p => `<tr><td class="c">${p.err ? '❌' : p.warn.length ? '⚠️' : '✅'}</td><td class="l">${U.esc(p.text)}</td><td class="l">${p.row ? `${U.esc(p.row.dong)} ${U.esc(p.row.name)} ${p.row.g}㎡` : '-'}</td>` +
        `<td>${Kit.eok(p.s)}</td><td>${Kit.eok(p.r)}</td><td>${isNaN(p.sn) ? '-' : p.sn} / ${isNaN(p.rn) ? '-' : p.rn}</td><td class="l ${p.err ? 'up' : 'rent'}">${U.esc(p.err || p.warn.join(' · '))}</td></tr>`).join('') + '</tbody>';
    $('pastePreviewWrap').hidden = !pastePlan.length;
    $('pasteApply').disabled = !ok.length;
  }
  function pasteApply() {
    const m = month(), skipWarn = $('pasteSkipWarn').checked;
    let ok = 0;
    for (const p of pastePlan) {
      if (p.err || (skipWarn && p.warn.length)) continue;
      const rc = Tracking.rec(p.row.id, true), q = rc.quotes[m] = rc.quotes[m] || {};
      if (p.s != null) q.s = p.s; if (p.r != null) q.r = p.r; if (!isNaN(p.sn)) q.sn = p.sn; if (!isNaN(p.rn)) q.rn = p.rn;
      (rc.qt = rc.qt || {})[m] = Tracking.sameDay(); ok++;
    }
    Tracking.save(); apply(); renderHistory();
    const left = pastePlan.length - ok;
    pastePlan = []; $('pasteApply').disabled = true;
    if (!left) { $('pasteModal').hidden = true; U.toast(`${ok}개 단지의 호가를 넣었습니다.`); }
    else $('pasteResult').innerHTML = `<b>${ok}개</b>를 넣었습니다. 넣지 않은 ${left}줄은 위 표에서 확인해 고친 뒤 다시 [미리보기]를 누르세요.`;
  }

  function excel() {
    const sel = view.filter(r => checked.has(r.id));
    const list = sel.length ? sel : view;
    if (!list.length) return U.toast('내려받을 단지가 없습니다.');
    const m = month(), [si, gu] = U.siGu(reg[1], reg[2]), r1 = (v) => (v == null ? '' : +v.toFixed(1));
    const F = Tracking.FIXED.map(n => (n === '구조' ? '구조(계,복)' : n)), G = Tracking.GROUP;
    const tail = ['호가-실거래', '최근 매매 실거래', '매매 실거래일', '최근 전세 실거래', '전세 실거래일', '가격대 기준', '상태', '후보', '메모', '네이버번호', '종류', '수집일', '세낀'];
    const top = [...F.map(() => ''), ...(m ? [Tracking.ymLabel(m), ...G.slice(1).map(() => '')] : []), ...tail.map(() => '')];
    const out = list.map(r => {
      const c = compute(r), rc = c.rc;
      return [c.band, si, gu, r.dong, rc.zone || '', r.name, r.buildYear || '', r.buildYear ? CONFIG.toAge(r.buildYear) : '', rc.households || r.hh || '', rc.pyeong || CONFIG.toPyeong(r.g) + '평',
        rc.structure || Kit.autoInfo(r).structure, rc.rooms || Kit.autoInfo(r).rooms, rc.baths || Kit.autoInfo(r).baths, rc.link || U.landLink(r.sgg, r.dong, r.name), c.peak ?? '', r1(c.drop), c.trough ?? '', r1(c.rise),
        ...(m ? [c.q.s ?? '', c.q.sn ?? '', c.sd ?? '', c.q.r ?? '', c.q.rn ?? '', c.rd ?? '', c.gap ?? '', c.gd ?? '', r1(c.ratio), r1(c.rtd)] : []),
        c.askGap ?? '', r.sale?.price ?? '', U.date(r.sale?.d), r.rent?.price ?? '', U.date(r.rent?.d), c.quoted ? '호가' : (c.base ? '실거래' : ''), rc.status || '', rc.cand ? '후보' : '', rc.memo || '',
        r.nv || '', NV_KIND[r.kind] || '', (m && rc.qn && rc.qn[m]) || '', m && rc.qs && rc.qs[m] ? '세낀' : ''];
    });
    U.download(`전수조사_${reg[2]}_${m || ''}_${U.stamp()}`, [
      { name: '전수조사', rows: [top, [...F, ...(m ? G : []), ...tail], ...out] },
      { name: '설명', rows: [['항목', '설명'], ['금액 단위', '만원'], ['매매·전세·개수', '기록한 달에 직접 적은 호가와 매물 수'], ['전월 대비', '기록한 달 값 - 바로 앞 기록 달 값'],
        ['가격대', '적은 매매 호가 기준. 호가가 없으면 최근 실거래가 기준("가격대 기준" 열에 표시)'], ['호가-실거래', '적은 매매 호가 - 최근 매매 실거래가'],
        ['전고점·전저점', '같은 평형의 달마다 평균 매매가(직거래 제외) 기준. 전고점 = 2021~2022년 중 월평균이 가장 높은 달, 전저점 = 전고점 다음 달~2024년 중 가장 낮은 달. 하락률·상승률은 적은 호가, 없으면 최근 월평균 기준. 직접 고친 값이 있으면 그 값'], ['실거래 자료', '국토교통부 실거래가 공개시스템']] },
    ], 'xlsx');
  }

  /* ═════════════ ③ 네이버 단지 기준 · 네이버 지역 호가 올리기 (5단계) ═════════════ */
  const nvCache = new Map();
  /** data/naver/{코드}.json (공개해도 되는 네이버 단지 기본 정보) — 없으면 null */
  function nvFile(code) {
    if (!nvCache.has(code)) nvCache.set(code, Data.naver(`${code}.json`)
      .then(j => (j && Array.isArray(j.items) ? j : null)).catch(() => null));
    return nvCache.get(code);
  }
  /** 아틀라스에 연결되지 않은(실거래 없는) 네이버 단지의 키: 동|지번|네이버 단지명 */
  const nvKey = (it) => `${it.dn || ''}|${it.j || ''}|${it.nm || it.n}`;
  function nvAttach(r, it) {
    r.nv = it.n; r.kind = it.t || ''; r.nvName = it.nm;
    if (!r.hh && it.hh) r.hh = it.hh;
    if (!r.buildYear && it.ua) r.buildYear = +String(it.ua).slice(0, 4) || null;
  }
  const nvMetaKey = (code) => `nv|${code}`;
  /** 조사 화면 위 안내: 네이버 단지 목록 기준인지 · 네이버 시세를 언제 올렸는지 */
  function nvHead() {
    const el = $('svNvInfo'); if (!el || !reg) return;
    const mt = meta()[nvMetaKey(reg[0])], nNv = rows.filter(r => r.nv).length;
    const head = nvInfo.has
      ? `🔗 <b>네이버 단지 목록 기준</b> · 네이버 단지 ${nvInfo.n.toLocaleString()}개 (목록 기준일 ${U.esc(nvInfo.asOf || '-')}) · 실거래가 없는 단지도 나와요 <span class="tag">네이버</span>`
      : `이 지역은 아직 <b>네이버 단지 목록</b>이 없어서 실거래 단지로 보여 줘요.<span class="own-only"> (가이드·설정 → 🔗 네이버 단지 연결에서 만들어 올리면 네이버 단지 기준이 돼요)</span>${nNv ? ` · 네이버 번호가 붙은 평형 ${nNv}개` : ''}`;
    const up = !(typeof Access === 'undefined' || Access.canCollect()) ? '' : mt && mt.at
      ? `<br>📥 <b>네이버 시세 업데이트: ${U.esc(mt.at)}</b> → ${Tracking.ymLabel(mt.ym)} 칸 · ${mt.n}개 평형` + ((mt.list || []).length > 1 ? ` <small>(이전: ${mt.list.slice(1, 4).map(x => `${U.esc(String(x.at).slice(0, 10))} → ${x.ym % 100}월`).join(', ')})</small>` : '')
      : '<br>📥 아직 이 지역에 네이버 시세를 올린 적이 없어요. <a href="#atlas-collector">아틀라스 수집 버튼</a>의 [지역 호가] 결과 파일을 <b>[📥 네이버 시세 올리기]</b>로 올리세요.';
    el.innerHTML = head + up;
  }

  const ymOf = (s) => { const m = String(s || '').match(/(20\d\d)\D?(\d{1,2})/); return m ? +m[1] * 100 + +m[2] : 0; };
  const numOr = (v) => (v === '' || v == null || isNaN(+v) ? null : Math.round(+v));
  /** 지역 호가 결과 읽기 (.json 또는 .xlsx) → { ym, at, rows:[{ n, code, dn, j, nm, t, hh, yr, exc, bin, s, sn, r, rn, sk, peak, trough, last }] } */
  async function nvRead(f) {
    if (/\.json$/i.test(f.name)) {
      const j = JSON.parse(await f.text());
      if (j && j.type === 'atlas-naver-quotes') throw new Error('이 파일은 [내 단지 호가] 결과예요. 시세트래킹 탭 → 도구 → 🔄 ② 수집 결과 올리기에 올려 주세요.');
      if (!j || j.type !== 'atlas-naver-region-quotes' || !Array.isArray(j.rows)) throw new Error('아틀라스 수집 버튼의 [지역 호가] 결과 파일이 아니에요.');
      const at = j.local || String(j.at || '').slice(0, 16).replace('T', ' ');
      return { ym: j.ym || ymOf(at), at, ver: j.v || '', rows: j.rows.map(x => ({ n: +x.n, code: String(x.d || '').slice(0, 5), dn: x.dn || '', j: x.j || '', nm: x.nm || '', t: x.t || '', hh: x.hh || null, yr: x.yr || null,
        exc: +x.exc || 0, bin: x.bin != null ? +x.bin : binOf(x.exc), s: numOr(x.s), sn: numOr(x.sn), r: numOr(x.r), rn: numOr(x.rn), sk: !!x.sk, peak: numOr(x.peak), trough: numOr(x.trough), last: x.last || null })) };
    }
    await needXLSX();
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }), ws = wb.Sheets[wb.SheetNames[0]];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    const h = aoa.findIndex(r => r.includes('네이버번호') && r.includes('법정동코드'));
    if (h < 1) throw new Error('[지역 호가] 결과 엑셀이 아니에요. (맨 뒤 "네이버번호·법정동코드" 칸이 없어요)');
    const head = aoa[h], top = aoa[h - 1], ci = (n) => head.indexOf(n);
    const nC = ci('네이버번호'), eC = ci('전용㎡'), dC = ci('수집일'), kC = ci('세낀'), lC = ci('법정동코드'), jC = ci('지번'), tC = ci('종류'), nmC = ci('단지명'), dnC = ci('동'), hC = ci('세대수'), yC = ci('연식'), pC = ci('전고점'), trC = ci('전저점');
    const body = aoa.slice(h + 1).filter(r => r[nC]);
    const at = String((body.find(r => r[dC]) || [])[dC] || ''), ym = ymOf(at);
    if (!ym) throw new Error('"수집일" 칸이 비어 있어요.');
    const g = head.findIndex((x, i) => x === '매매' && String(top[i]).trim() === Tracking.ymLabel(ym));
    if (g < 0) throw new Error(`엑셀에 ${Tracking.ymLabel(ym)} 칸이 없어요.`);
    const kindOf = (v) => (Object.entries(NV_KIND).find(([, n]) => n === String(v).trim()) || [String(v).trim()])[0];
    return { ym, at, ver: 'xlsx', rows: body.map(r => ({ n: +r[nC], code: String(r[lC]).slice(0, 5), dn: String(r[dnC] || ''), j: String(r[jC] || ''), nm: String(r[nmC] || ''), t: kindOf(r[tC]), hh: numOr(r[hC]), yr: numOr(r[yC]),
      exc: +r[eC] || 0, bin: binOf(r[eC]), s: numOr(r[g]), sn: numOr(r[g + 1]), r: numOr(r[g + 3]), rn: numOr(r[g + 4]), sk: String(r[kC]).trim() === '세낀', peak: pC >= 0 ? numOr(r[pC]) : null, trough: trC >= 0 ? numOr(r[trC]) : null, last: null })) };
  }

  /** 파일의 줄 → 표의 줄(단지·평형). ① 네이버 번호+평형대 ② 같은 동·지번+평형대 ③ 없으면 새 줄을 만듦 */
  function nvMatch(x) {
    const near = (l) => l.sort((a, b) => Math.abs(a.g - x.exc) - Math.abs(b.g - x.exc))[0];
    let l = rows.filter(r => r.nv === x.n && binOf(r.g) === x.bin);
    if (l.length) return { r: near(l), how: 'n' };
    const sameCx = rows.filter(r => r.nv === x.n);
    const byJ = sameCx.length ? sameCx : rows.filter(r => !r.nv && r.dong === x.dn && x.j && jn(r.jibun) === jn(x.j));
    l = byJ.filter(r => binOf(r.g) === x.bin);
    if (l.length) return { r: near(l), how: 'j' };
    const key = byJ.length ? byJ[0].key : nvKey(x), g = Math.floor(x.exc);
    return { r: null, how: 'new', key, g };
  }
  function nvPlan(res) {
    const code = reg[0], F4 = ['s', 'sn', 'r', 'rn'];
    const mine = res.rows.filter(x => x.code === code), other = res.rows.length - mine.length;
    const list = mine.map(x => {
      const mt = nvMatch(x), id = mt.r ? mt.r.id : `${code}|${mt.key}#${mt.g}`;
      const rc = Tracking.rec(id) || { quotes: {} }, q = (rc.quotes || {})[res.ym] || {}, qa = (rc.qa || {})[res.ym] || {}, ch = [];
      for (const f of F4) {
        const v = x[f]; if (v == null) continue;
        if (q[f] != null && !qa[f]) { if (q[f] !== v) ch.push({ f, old: q[f], v, act: 'keep' }); continue; }
        if (q[f] === v) continue;
        ch.push({ f, old: q[f] ?? null, v, act: q[f] == null ? 'new' : 'auto' });
      }
      return { x, mt, id, ch };
    });
    return { list, other };
  }
  function nvApplyPlan(res, pl) {
    Tracking.addMonth(res.ym);
    const code = reg[0], ym = res.ym, today = Tracking.sameDay();
    let n = 0, cells = 0, made = 0;
    for (const p of pl.list) {
      const { x, mt } = p;
      let r = mt.r;
      if (!r) {                                                   // 표에 없던 단지·평형 → 새 줄
        r = rows.find(y => y.id === p.id);
        if (!r) {
          r = { id: p.id, code, sido: reg[1], sgg: reg[2], key: mt.key, ...Data.parseKey(mt.key), g: mt.g, buildYear: x.yr || null, hh: x.hh || null, corr: null, sale: null, rent: null, peak: null, trough: null };
          r.nv = x.n; r.kind = x.t; r.st = { last: null }; rows.push(r); made++;
        }
      }
      if (!r.nv) r.nv = x.n;
      const rc = Tracking.rec(r.id, true);
      rc.nv = x.n;
      const q = rc.quotes[ym] = { ...(rc.quotes[ym] || {}) };
      rc.qa = rc.qa || {}; const qa = rc.qa[ym] = { ...(rc.qa[ym] || {}) };
      const todo = p.ch.filter(c => c.act !== 'keep');
      todo.forEach(c => { q[c.f] = c.v; qa[c.f] = 1; cells++; });
      if (!Object.keys(qa).length) delete rc.qa[ym];
      if (!Object.keys(q).length) delete rc.quotes[ym];
      rc.qs = rc.qs || {};
      if (q.s != null && qa.s && x.sk) rc.qs[ym] = 1; else if (qa.s || q.s == null) delete rc.qs[ym];
      if (x.peak) rc.npk = x.peak; if (x.trough) rc.ntr = x.trough;        // 실거래 자료가 없는 단지의 전고점·전저점 (네이버 실거래)
      if (x.last && x.last.p) rc.nlast = { p: x.last.p, d: x.last.d || '' };
      (rc.qn = rc.qn || {})[ym] = res.at;
      if (todo.length) (rc.qt = rc.qt || {})[ym] = today;
      n++;
    }
    Tracking.save();
    const all = meta(), k = nvMetaKey(code), old = all[k] || {}, item = { at: res.at, ym, n };
    all[k] = { ...item, list: [item, ...(old.list || []).filter(o => o.at !== res.at)].slice(0, 24) };   // 올린 날짜 기록 (최근 24번)
    Store.set(MKEY, all);
    return { n, cells, made };
  }

  async function nvUpload(f) {
    let res; try { res = await nvRead(f); } catch (e) { return U.toast('읽지 못했어요: ' + (e.message || e)); }
    if (!res.rows.length) return U.toast('파일에 단지가 없어요.');
    // 올린 파일의 지역으로 바꿈 (지금 지역이 파일에 없으면 가장 많은 지역)
    const cnt = new Map(); res.rows.forEach(x => cnt.set(x.code, (cnt.get(x.code) || 0) + 1));
    let code = reg && cnt.has(reg[0]) ? reg[0] : [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0];
    if (!regMap.has(code)) return U.toast(`파일의 지역(${code})을 아틀라스에서 찾지 못했어요.`);
    if (!reg || reg[0] !== code) { const r = regMap.get(code); $('svSido').value = r[1]; fillSgg(code); $('svSgg').value = code; await load(true); if (!reg || reg[0] !== code) return; }
    const pl = nvPlan(res);
    nvPreview(res, pl);
  }
  function nvPreview(res, pl) {
    let m = $('svNvModal');
    if (!m) {
      m = document.createElement('div'); m.className = 'modal'; m.id = 'svNvModal'; m.hidden = true;
      m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) m.hidden = true; });
      document.body.appendChild(m);
    }
    const FN = { s: '매매', sn: '매매 개수', r: '전세', rn: '전세 개수' };
    const val = (f, v) => (v == null ? '-' : f === 's' || f === 'r' ? eokT(v) : v + '개');
    const cls = { new: 'new', auto: 'auto', keep: 'keep' };
    const fill = pl.list.filter(p => p.ch.some(c => c.act !== 'keep')), keep = pl.list.reduce((a, p) => a + p.ch.filter(c => c.act === 'keep').length, 0);
    const made = pl.list.filter(p => !p.mt.r).length, byJ = pl.list.filter(p => p.mt.how === 'j').length;
    const sk = pl.list.filter(p => p.x.sk && p.x.s != null).length;
    const body = pl.list.filter(p => p.ch.length).slice(0, 400).map(p => {
      const nm = p.mt.r ? `${p.mt.r.dong} ${p.mt.r.name}` : `${p.x.dn} ${p.x.nm}`, g = p.mt.r ? p.mt.r.g : p.mt.g;
      return `<tr><td>${U.esc(nm)} <small>${g}㎡${p.mt.r ? '' : ' · 새 줄'}${p.x.sk ? ' · <span class="skmark">세낀</span>' : ''}</small></td><td>${p.ch.map(c => `<span class="${cls[c.act]}">${FN[c.f]} ${val(c.f, c.old)} → ${val(c.f, c.v)}</span>`).join('<br>')}</td></tr>`;
    }).join('');
    m.innerHTML = `<div class="modalbox nvbox"><div class="bar"><strong>📥 네이버 시세 올리기 — 미리보기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p style="margin:4px 0"><b>${U.esc(regName(reg[0]))}</b> · 수집 ${U.esc(res.at)} → <b>${Tracking.ymLabel(res.ym)}</b> 칸 · 파일의 평형 ${pl.list.length}개 중 값이 바뀌는 평형 <b>${fill.length}</b>개${keep ? ` · 직접 적은 값이라 그대로 두는 칸 ${keep}개` : ''}${pl.other ? ` · 다른 지역 줄 ${pl.other}개(건너뜀)` : ''}</p>
      <p class="hint" style="margin:0 0 6px">${made ? `표에 없던 단지·평형 ${made}개는 새 줄로 넣어요. ` : ''}${byJ ? `네이버 번호가 없던 ${byJ}개 평형은 동·지번으로 찾아 연결해요. ` : ''}${sk ? `<span class="skmark">세낀</span> ${sk}개 = 세입자 없는 매물이 없어서 세 낀 매물 최저가. ` : ''}<br>
      초록 = 빈 칸에 새로 채움 · 파랑 = 지난 자동값을 새 값으로 · 회색 줄긋기 = 직접 적은 값이라 안 바꿈. 올리기 직전 상태는 <b>복구 지점</b>으로 자동 저장돼요.</p>
      <div style="max-height:52vh;overflow:auto"><table><tr><th>단지 · 평형</th><th>바뀌는 값</th></tr>${body || '<tr><td colspan="2">바뀌는 값이 없어요. (수집일·네이버 번호만 기록해요)</td></tr>'}</table></div>
      <div class="nvrow"><button class="primary" id="svNvApply" ${pl.list.length ? '' : 'disabled'}>${Tracking.ymLabel(res.ym)} 칸에 올리기</button><button data-close>취소</button></div></div>`;
    m.hidden = false;
    $('svNvApply').onclick = async () => {
      $('svNvApply').disabled = true;
      if (typeof Safety !== 'undefined' && Safety.point) {
        const ok = await Safety.point('전수조사 네이버 시세 올리기 직전', `${regName(reg[0])} · ${Tracking.ymLabel(res.ym)} · ${pl.list.length}개 평형`);
        if (!ok && !confirm('복구 지점을 저장하지 못했어요. 그래도 올릴까요?')) { $('svNvApply').disabled = false; return; }
      }
      const r = nvApplyPlan(res, pl);
      m.hidden = true;
      fillMonths(res.ym); $('svMonth').value = res.ym;
      nvHead(); fillAreas(false); apply(); renderHistory();
      U.toast(`네이버 시세를 올렸어요: ${r.n}개 평형 · ${r.cells}칸${r.made ? ` · 새 줄 ${r.made}개` : ''} (되돌리려면 가이드·설정 → 안전 보관 → 복구 지점)`);
    };
  }
  function nvCss() {
    if ($('svNvCss')) return;
    const s = document.createElement('style'); s.id = 'svNvCss';
    s.textContent = `#svNvInfo{margin:6px 0 2px;font-size:12.5px;line-height:1.6}#svNvInfo .tag{font-size:10.5px}
#svTable small.nvat{display:block;font-size:10px;color:var(--muted,#8b949e);line-height:1.2}
#svNvModal .nvbox{width:min(900px,100%);max-height:92vh;overflow:auto}
#svNvModal table{width:100%;border-collapse:collapse;font-size:13px}#svNvModal td,#svNvModal th{padding:5px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
#svNvModal .keep{color:var(--muted,#8b949e);text-decoration:line-through}#svNvModal .new{color:#16a34a;font-weight:700}#svNvModal .auto{color:#2563eb;font-weight:700}
#svNvModal .nvrow{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px}`;
    document.head.appendChild(s);
  }

  /** 탭을 열 때 / 백업을 불러온 뒤: 달 목록과 조사 기록 갱신 */
  function open() { if (!regions.length) return; fillMonths(); renderHistory(); if (rows.length) apply(); }

  return { init, open };
})();
