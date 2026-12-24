/* ─────────────────────────────────────────────────────────
   land.js — [랜드마크] 탭
   · 지역 대표(랜드마크) 단지를 직접 골라 등급(S/A/B)을 매김
   · S(대표) 등급은 "판"(js/landboard.js)에 시군구 칸별 최근 실거래가로 표시, 칸을 누르면 단지 카드(가격·전고 대비·추세)
   · 랜드마크 대비 격차: 내 단지(시세트래킹)가 랜드마크보다 얼마나 싼지
   등급 이름·색은 js/config.js 의 GRADES 에서 바꿉니다. 좌표는 저장하지 않고 열 때마다 다시 찾습니다.
   · (2026.12) 판 바로 보여 주기: ② 이 기기에 기억해 둔 지난 판 → ① 자료 저장소의 단지 요약(data/cx/시도.json, 매일 배포 때 만듦)
     순서로 판을 먼저 그리고, 단지별 자세한 실거래(아래 표·카드용)는 그 뒤에 읽어서 다시 그림
   ───────────────────────────────────────────────────────── */
const Land = (() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'apt.land.v1', MKEY = 'apt.landMonths.v1';
  let map = Store.get(KEY, {});        // { 단지번호: { grade, name, sido, sgg, dong, jibun, t, quotes: { 연월: { s, sn, r, rn } } } }  ← 시세트래킹과 따로 저장
  let months = Store.get(MKEY, []);    // 시세 기록 표에 있는 달들 (예: 202611)
  let regions = [], idx = { c: {} }, inited = false;
  const grade = (k) => CONFIG.GRADES.find(g => g.k === k) || CONFIG.GRADES[CONFIG.GRADES.length - 1];
  const rank = (k) => { const i = CONFIG.GRADES.findIndex(g => g.k === k); return i < 0 ? 99 : i; };
  const save = () => { Store.set(KEY, map); Store.set(MKEY, months); };
  const todayStr = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  /** 'YYYY-MM-DD'(또는 시각 숫자) → '11.26' (입력일 표시용) */
  const qdText = (at) => { const m = typeof at === 'string' ? at.match(/^\d{4}-(\d{2})-(\d{2})/) : null; if (m) return `${m[1]}.${m[2]}`; if (typeof at === 'number' && at > 1e9) { const d = new Date(at); return `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; } return ''; };
  const all = () => Object.keys(map).map(id => ({ ...Kit.parseId(id), ...map[id] })).sort((a, b) => rank(a.grade) - rank(b.grade) || a.name.localeCompare(b.name, 'ko'));
  /* ── 판 바로 보여 주기 (2026.12) ──
     fast: 단지번호 → 요약 실거래 { sale:{price,d,floor}, peak:{price}, recent:{price}, rent:{price}, fast:1 }
     자세한 실거래(Real)를 읽은 단지는 그쪽이 늘 우선입니다.
     2026.12.24: 자세한 실거래는 필요한 것만 받음 — 칸을 누른 단지 · 아래 목록에서 화면에 보이는 줄 · 엑셀을 받을 때 */
  const FKEY = 'atlasLandFast.v1';     // 지난 판 기억 (이 기기에만 · 동기화·백업에는 안 들어감)
  const fast = new Map();
  const rlOf = (id) => Real.any(id) || fast.get(id) || null;
  const mkFast = (sale, saleD, floor, peak, recent, rent) => (sale ? { sale: { price: sale, d: saleD, floor: floor ?? '-' }, peak: peak ? { price: peak } : null, recent: recent ? { price: recent } : null, rent: rent ? { price: rent } : null, fast: 1 } : null);
  /** ② 지난번에 그린 판 (이 기기에 기억해 둔 것) */
  function fastFromSnap(list) {
    let j = null; try { j = JSON.parse(localStorage.getItem(FKEY) || 'null'); } catch (e) { /* 무시 */ }
    if (!j || !j.items) return 0;
    let n = 0;
    for (const l of list) { const a = j.items[l.id]; if (!a || fast.has(l.id)) continue; const x = mkFast(...a); if (x) { fast.set(l.id, x); n++; } }
    return n;
  }
  /** 다음에 바로 보여 줄 판 기억 */
  function saveSnap(list) {
    const items = {};
    for (const l of list) { const r = Real.any(l.id); if (r && r.sale) items[l.id] = [r.sale.price, r.sale.d, r.sale.floor ?? null, r.peak ? r.peak.price : null, r.recent ? r.recent.price : null, r.rent ? r.rent.price : null]; }
    try { localStorage.setItem(FKEY, JSON.stringify({ v: 1, t: Date.now(), items })); } catch (e) { /* 저장 공간이 없으면 건너뜀 */ }
  }

  /** 랜드마크의 지금 가격: 이 탭의 시세 기록에 적은 매매 호가 → 없으면 최근 실거래 */
  function price(l) {
    const q = Kit.quote(map[l.id]), rl = rlOf(l.id);
    return q?.s != null ? { v: q.s, quoted: true, p: q.p?.s ?? null } : rl?.sale ? { v: rl.sale.price, quoted: false, p: null } : null;
  }
  /** 같은 시군구에서 등급이 가장 높은 랜드마크와 견준 값 (내 분석 탭의 "랜드마크 대비" 칸) */
  function leadOf(row) {
    if (!row.s) return null;
    const cand = all().filter(l => l.code === row.code && l.id !== row.id).map(l => ({ l, p: price(l) })).filter(x => x.p).sort((a, b) => rank(a.l.grade) - rank(b.l.grade) || b.p.v - a.p.v)[0];
    return cand ? { name: cand.l.name, price: cand.p.v, pct: row.s / cand.p.v * 100 } : null;
  }

  function add(r, g) {
    if (map[r.id]) { map[r.id].grade = g; save(); U.toast('이미 등록된 단지입니다. 등급만 바꿨습니다.'); }
    else { const p = Kit.parseId ? Kit.parseId(r.id) : null, nv = r.nv || (p && Finder.nvNo(p.code, p.key));
      map[r.id] = { grade: g, name: r.name, sido: r.sido, sgg: r.sgg, dong: r.dong, jibun: r.jibun, ...(nv ? { nv } : {}), t: Date.now() }; save(); U.toast(`${r.name} 을(를) ${grade(g).name} 등급으로 등록했습니다.`); }
    render();
  }

  /* ── 등록 칸 ── */
  function fillSgg(code) {   // 끝나면 단지 목록까지 채워짐
    const list = regions.filter(r => r[1] === $('ldSido').value);
    $('ldSgg').innerHTML = list.map(r => `<option value="${r[0]}">${U.esc(r[2])}</option>`).join('');
    if (code && list.some(r => r[0] === code)) $('ldSgg').value = code;
    return fillApt(true);
  }
  async function fillApt(reload) {
    const code = $('ldSgg').value;
    if (reload) { idx = await Data.index(code); if (code !== $('ldSgg').value) return; }
    const find = $('ldFind').value.trim();
    const keys = Object.keys(idx.c).map(k => ({ k, ...Data.parseKey(k) })).filter(x => Alias.hit(code, x.k, x.name, x.dong, find)).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    $('ldApt').innerHTML = `<option value="">${keys.length ? `선택하세요 (${keys.length}개)` : (Object.keys(idx.c).length ? '검색 결과 없음' : '수집된 자료 없음')}</option>` +
      keys.slice(0, 800).map(x => `<option value="${U.esc(x.k)}">${U.esc(x.name)} (${U.esc(x.dong)})</option>`).join('');
    if (find && keys.length === 1) $('ldApt').value = keys[0].k;
    return fillArea();
  }
  async function fillArea() {
    const code = $('ldSgg').value, key = $('ldApt').value, sel = $('ldArea');
    if (!key) { sel.innerHTML = ''; return; }
    const y = new Date().getFullYear();
    let tr = await Data.complexTrades(code, key, null, y - 5, y);
    if (!tr.sale.length && !tr.rent.length) tr = await Data.complexTrades(code, key, null, y - 20, y);
    if (key !== $('ldApt').value) return;
    const cnt = new Map();
    [...tr.sale, ...tr.rent].forEach(t => cnt.set(t.g, (cnt.get(t.g) || 0) + 1));
    const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0];
    sel.innerHTML = [...cnt.keys()].sort((a, b) => a - b).map(g => `<option value="${g}">${g}㎡ (${CONFIG.toPyeong(g)}평) · ${cnt.get(g)}건</option>`).join('');
    if (best) sel.value = best[0];
  }

  /* ── 화면 ── */
  let seq = 0, eye = null, baseSet = false;
  async function render() {
    const my = ++seq, list = all();
    $('ldEmpty').hidden = list.length > 0; $('ldBody').hidden = !list.length;
    if (!list.length) return;
    if (list.some(l => !Real.any(l.id))) {
      if (fastFromSnap(list)) await draw().catch(console.error);       // ② 지난 판 (0초)
      if (my !== seq) return;
    }
    const miss = await Real.quick(list).catch(e => { console.warn(e); return list; });      // ① 단지 요약 (시도마다 파일 1개)
    if (my !== seq) return;
    await draw().catch(console.error);
    if (miss.length) {                                                 // 요약에 없는 단지(2년 넘게 거래가 없는 평형 등)만 실거래에서 읽음
      const msg = $('lbMsg');
      await Real.loadMany(miss, (d, t) => { if (msg && t > 3) msg.textContent = `요약에 없는 단지의 실거래를 읽는 중… 지역 ${d}/${t}`; });
      if (my !== seq) return;
      await draw().catch(console.error);
    }
    saveSnap(list);
    Nm.want(list.map(l => l.id), () => { if (my === seq) { draw().catch(console.error); table(list); quoteTable(list); [...$('ldBase').options].forEach(o => { const l = map[o.value]; if (l) o.textContent = `[${l.grade}] ${l.sgg} ${Nm.text(o.value, l.name)} ${Kit.parseId(o.value).g}㎡`; }); } });
    table(list);
    quoteTable(list);
    const b = $('ldBase').value;
    $('ldBase').innerHTML = list.map(l => `<option value="${U.esc(l.id)}">[${l.grade}] ${U.esc(l.sgg)} ${U.esc(Nm.text(l.id, l.name))} ${l.g}㎡</option>`).join('');
    if (map[b] && baseSet) $('ldBase').value = b; else await firstBase(list);
    gap();
  }
  /** 기준 랜드마크의 처음 값: 내 단지(시세트래킹)가 가장 많은 시군구 → 없으면 같은 시도의 랜드마크 (예전엔 늘 목록 맨 앞) */
  async function firstBase(list) {
    const n = new Map(), add = (k) => n.set(k, (n.get(k) || 0) + 1);
    try { (await Kit.records(true)).forEach(x => { add(x.code); add('s' + String(x.code).slice(0, 2)); }); } catch (e) { return; }
    const best = [...list].map(l => ({ l, a: n.get(l.code) || 0, b: n.get('s' + String(l.code).slice(0, 2)) || 0 })).filter(x => x.a || x.b).sort((x, y) => y.a - x.a || y.b - x.b || rank(x.l.grade) - rank(y.l.grade))[0];
    if (!best) return;
    $('ldBase').value = best.l.id;
    if (!best.a && $('ldVs').value === 'sgg') $('ldVs').value = 'sido';      // 같은 시군구에 내 단지가 없으면 시도로 넓혀 보여 줌
  }
  /** 목록에서 화면에 보이는 줄의 지역만 자세히 읽어 전저점·12개월 흐름을 채움 */
  function watchRows() {
    if (eye) eye.disconnect();
    if (typeof IntersectionObserver === 'undefined') return;
    eye = new IntersectionObserver((es) => {
      const ids = es.filter(e => e.isIntersecting).map(e => e.target.dataset.id).filter(id => map[id] && !Real.get(id)); if (!ids.length) return;
      const codes = new Set(ids.map(id => Kit.parseId(id).code));
      Real.loadMany(all().filter(l => codes.has(l.code)), (d, t, part) => part.forEach(l => { const tr = [...$('ldTable').querySelectorAll('tbody tr')].find(x => x.dataset.id === l.id); if (tr && map[l.id]) { const h = document.createElement('tbody'); h.innerHTML = rowHtml({ ...l, ...map[l.id] }); tr.innerHTML = h.firstChild.innerHTML; } }), 3);
    }, { rootMargin: '80px 0px' });
    $('ldTable').querySelectorAll('tbody tr[data-id]').forEach(tr => eye.observe(tr));
  }

  function info(l) {
    const p = price(l), rl = rlOf(l.id) || {}, tr = Tracking.has(l.id) ? Tracking.rec(l.id) : null;     // 시세트래킹에서 직접 고친 전고점·전저점이 있으면 그 값
    const peak = tr?.peakO ?? rl.peak?.price, trough = tr?.troughO ?? rl.trough?.price;
    const dv = p ? (p.quoted ? p.v : (Data.refPrice(rl) ?? p.v)) : null;      // 하락률·상승률: 호가, 없으면 최근 월평균
    return { p, rl, peak, trough, drop: dv && peak ? (dv / peak - 1) * 100 : null, rise: dv && trough ? (dv / trough - 1) * 100 : null };
  }
  function rowHtml(l) {
    const x = info(l), wait = x.rl.fast ? '<small class="ldwait">…</small>' : '-', when = (t, v) => (t && t.price === v ? (x.rl.fast ? '' : U.ptd(t)) : '직접 입력');
    return `<tr data-id="${U.esc(l.id)}"><td><select class="st" data-grade>${CONFIG.GRADES.map(g => `<option value="${g.k}" ${g.k === l.grade ? 'selected' : ''}>${g.k}</option>`).join('')}</select></td>` +
      `<td class="l">${U.esc(l.sgg)} ${U.esc(l.dong)}</td><td class="l"><b style="color:${grade(l.grade).color}">●</b> <a href="#" class="cxlink" data-cx="${U.esc(l.id)}">${U.esc(Nm.text(l.id, l.name))}</a>${Nm.small(l.id, l.name)}</td><td>${l.g}㎡<small>${CONFIG.toPyeong(l.g)}평</small></td>` +
      `<td class="sale">${x.p ? U.price(x.p.v) + (x.p.quoted ? '' : ' <span class="star">실</span>') : '-'}</td><td>${x.rl.sale ? `${U.price(x.rl.sale.price)}<small>${U.date(x.rl.sale.d)}${Kit.badge(x.rl.sale.d)}</small>` : '-'}</td>` +
      `<td>${x.peak ? `${U.price(x.peak)}<small>${when(x.rl.peak, x.peak)}</small>` : '-'}</td><td class="${U.cls(x.drop)}">${U.pct(x.drop)}</td>` +
      `<td>${x.trough ? `${U.price(x.trough)}<small>${when(x.rl.trough, x.trough)}</small>` : wait}</td><td class="${U.cls(x.rise)}">${x.rise == null ? wait : U.pct(x.rise)}</td><td>${x.rl.fast ? wait : Kit.spark(x.rl.mon || [])}</td><td>${x.rl.hh ? x.rl.hh.toLocaleString() : '-'}</td>` +
      `<td class="c"><button class="mini" data-track>${Tracking.has(l.id) ? '★' : '트래킹 담기'}</button> <button class="mini danger" data-del>빼기</button></td></tr>`;
  }
  function table(list) {
    $('ldTable').innerHTML = '<thead><tr><th>등급</th><th class="l">지역</th><th class="l">단지</th><th>평형</th><th>지금 가격</th><th>최근 실거래</th><th>전고점</th><th>전고 대비</th><th>전저점</th><th>전저 대비</th><th>12개월 실거래</th><th>세대수</th><th class="c">관리</th></tr></thead><tbody>' + list.map(rowHtml).join('') + '</tbody>';
    watchRows();
  }
  async function excel() {
    const list = all();
    if (list.some(l => !Real.get(l.id))) { U.toast('전저점까지 담으려고 실거래를 자세히 읽는 중이에요. 잠시만 기다려 주세요.'); await Real.loadMany(list); table(list); }
    U.download(`랜드마크_${U.stamp()}`, [{ name: '랜드마크 단지', rows: [['등급', '시도', '시군구', '동', '단지', '전용㎡', '지금 가격(만원)', '호가 여부', '최근 실거래(만원)', '전고점(만원)', '전고 대비(%)', '전저점(만원)', '전저 대비(%)', '세대수'],
      ...list.map(l => { const x = info(l); return [l.grade, l.sido, l.sgg, l.dong, l.name, l.g, x.p?.v ?? '', x.p ? (x.p.quoted ? '호가' : '실거래') : '', x.rl.sale?.price ?? '', x.peak ?? '', x.drop == null ? '' : +x.drop.toFixed(1), x.trough ?? '', x.rise == null ? '' : +x.rise.toFixed(1), x.rl.hh || '']; })] }]);
  }

  /* ── 랜드마크 시세 기록 (달마다 적는 호가. 시세트래킹과 따로) ── */
  const QF = [['s', '매매(억)'], ['sn', '매물'], ['r', '전세(억)'], ['rn', '매물']];
  const sortedMonths = () => [...months].sort((a, b) => b - a);
  function quoteTable(list) {
    const ms = sortedMonths();
    if (!ms.length) { $('ldQuotes').innerHTML = '<tbody><tr><td style="color:var(--sub);padding:18px">아직 기록한 달이 없습니다. 위에서 달을 고르고 [시세 추가]를 누르세요.</td></tr></tbody>'; return; }
    const val = (l, m, f) => { const v = l.quotes?.[m]?.[f]; return v == null ? '' : (f === 's' || f === 'r') ? +(v / 10000).toFixed(2) : v; };
    $('ldQuotes').innerHTML = '<thead><tr><th rowspan="2">등급</th><th rowspan="2" class="l">단지</th><th rowspan="2">평형</th>' +
      ms.map((m, k) => `<th colspan="4" class="grp c">${Kit.ymText(m)}${k === 0 ? ' · 최신' : ''} <button class="mini" data-delm="${m}" title="이 달 기록 삭제">×</button></th>`).join('') + '</tr><tr>' +
      ms.map(() => QF.map(f => `<th>${f[1]}</th>`).join('')).join('') + '</tr></thead><tbody>' +
      list.map(l => `<tr data-id="${U.esc(l.id)}"><td><b style="color:${grade(l.grade).color}">${U.esc(l.grade)}</b></td><td class="l">${U.esc(l.sgg)} ${U.esc(l.dong)} <b>${U.esc(Nm.text(l.id, l.name))}</b></td><td>${l.g}㎡<small>${CONFIG.toPyeong(l.g)}평</small></td>` +
        ms.map(m => QF.map(f => { const mny = f[0] === 's' || f[0] === 'r', at = mny && l.quotes?.[m]?.[f[0]] != null ? qdText(l.qt?.[m]) : '';
          return `<td><input class="num" inputmode="decimal" data-m="${m}" data-f="${f[0]}" value="${val(l, m, f[0])}" placeholder="${mny ? '억' : '개'}">${at ? `<small class="qd" title="${at} 입력">${at}</small>` : ''}</td>`; }).join('')).join('') + '</tr>').join('') + '</tbody>';
  }
  function quoteExcel() {
    const ms = sortedMonths(), list = all();
    U.download(`랜드마크_시세기록_${U.stamp()}`, [{ name: '랜드마크 시세', rows: [
      ['등급', '시도', '시군구', '동', '단지', '전용㎡', ...ms.flatMap(m => [`${Kit.ymText(m)} 매매(만원)`, `${Kit.ymText(m)} 매매 매물`, `${Kit.ymText(m)} 전세(만원)`, `${Kit.ymText(m)} 전세 매물`])],
      ...list.map(l => [l.grade, l.sido, l.sgg, l.dong, l.name, l.g, ...ms.flatMap(m => QF.map(f => l.quotes?.[m]?.[f[0]] ?? ''))])] }]);
  }

  /* ── 랜드마크 대비 격차 ── */
  async function gap() {
    const base = all().find(l => l.id === $('ldBase').value), vs = $('ldVs').value;
    if (!base) { $('ldGap').innerHTML = ''; return; }
    let mine = (await Kit.records(true)).filter(x => x.id !== base.id && (vs === 'all' || (vs === 'sido' ? x.sido === base.sido : x.code === base.code)));
    await Real.loadMany(await Real.quick(mine));
    const bp = price(base);
    const rows = mine.map(x => { const r = My.calc(x), q = r.q; return { r, pct: bp && r.s ? r.s / bp.v * 100 : null, diff: bp && r.s ? bp.v - r.s : null,
      prev: bp?.p && q?.p?.s ? bp.p - q.p.s : null }; }).sort((a, b) => (b.r.s || 0) - (a.r.s || 0));
    $('ldGap').innerHTML = `<thead><tr><th class="l">단지</th><th>평형</th><th>내 단지 가격</th><th>랜드마크 가격<small>${U.esc(Nm.text(base.id, base.name))} ${base.g}㎡</small></th><th>격차 (랜드마크 − 내 단지)</th><th>랜드마크 대비</th><th>지난 기록의 격차</th><th>격차 변화</th></tr></thead><tbody>` +
      (rows.length ? rows.map(({ r, pct, diff, prev }) => { const chg = prev != null && diff != null ? diff - prev : null;
        return `<tr><td class="l">${U.esc(r.sgg)} ${U.esc(r.dong)} <b>${U.esc(Nm.text(r.id, r.name))}</b></td><td>${r.g}㎡<small>${CONFIG.toPyeong(r.g)}평</small></td><td class="sale">${r.s == null ? '-' : U.price(r.s) + (r.sQ ? '' : ' <span class="star">실</span>')}</td>` +
          `<td>${bp ? U.price(bp.v) + (bp.quoted ? '' : ' <span class="star">실</span>') : '-'}</td><td>${diff == null ? '-' : U.diff(diff)}</td><td><b>${pct == null ? '-' : pct.toFixed(0) + '%'}</b></td>` +
          `<td>${prev == null ? '<small>지난 호가 없음</small>' : U.diff(prev)}</td><td class="${U.cls(chg)}">${chg == null ? '-' : U.diff(chg) + `<small>${chg > 0 ? '벌어짐' : chg < 0 ? '좁혀짐' : ''}</small>`}</td></tr>`; }).join('')
        : '<tr><td colspan="8" style="color:var(--sub);padding:20px">견줄 내 단지가 없습니다. 시세트래킹에 단지를 담거나 "견줄 단지" 범위를 넓혀 보세요.</td></tr>') + '</tbody>';
  }

  /* ── 지도 ── */
  let cardId = '';
  function card(l) {
    if (!Real.get(l.id)) Real.loadMany([l]).then(() => { if (cardId === l.id && Real.get(l.id)) card(l); });      // 칸을 누른 단지만 자세히 읽음
    cardId = l.id;
    const x = info(l), q = Kit.quote(map[l.id]);
    const c = (k, v, s = '', cls = '') => `<div class="card"><div class="k">${k}</div><div class="v ${cls}">${v}</div><div class="s">${s}</div></div>`;
    $('ldCard').innerHTML = [
      c(`<b style="color:${grade(l.grade).color}">●</b> ${U.esc(grade(l.grade).name)}`, Nm.html(l.id, l.name), `${U.esc(l.sgg)} ${U.esc(l.dong)} · ${l.g}㎡(${CONFIG.toPyeong(l.g)}평)${x.rl.hh ? ` · ${x.rl.hh.toLocaleString()}세대` : ''}`),
      c('지금 가격', x.p ? U.price(x.p.v) : '-', x.p ? (x.p.quoted ? `적어 둔 호가 (${Kit.ymText(q.ym)})` : '최근 실거래 기준') : '', 'sale'),
      c('최근 실거래', x.rl.sale ? U.price(x.rl.sale.price) : '-', x.rl.sale ? `${U.date(x.rl.sale.d)} · ${x.rl.sale.floor}층 ${Kit.badge(x.rl.sale.d)}` : ''),
      c('전고 대비', U.pct(x.drop), x.rl.peak ? `전고점 ${U.price(x.rl.peak.price)}${x.rl.fast ? '' : ` (${U.ptd(x.rl.peak)})`}` : '', U.cls(x.drop)),
      c('12개월 실거래 흐름', x.rl.fast ? '<small>읽는 중…</small>' : Kit.spark(x.rl.mon || [], 130, 30), `${x.rl.fast ? '' : `최근 90일 매매 ${x.rl.n90 ?? 0}건 · `} <button class="mini" data-open="${U.esc(l.id)}">실거래 그래프</button>`),
    ].join('') + `<div style="grid-column:1/-1">${Loc.summary(l)}</div>`;      // 입지 메모(단지 비교에서 적은 값)도 함께
  }
  /** 판 그리기 (S 등급만 올라감 — 실제 그리기는 js/landboard.js) */
  function draw() { return LandBoard.draw(all(), { onPick: (l) => card(l), real: (l) => rlOf(l.id) || { pending: 1 } }); }

  async function init() {
    regions = await Data.regions();
    const sidos = [...new Set(regions.map(r => r[1]))], last = Store.get('apt.lastRegion', null);
    $('ldSido').innerHTML = sidos.map(s => `<option>${U.esc(s)}</option>`).join('');
    if (last && sidos.includes(last.sido)) $('ldSido').value = last.sido;
    $('ldGrade').innerHTML = CONFIG.GRADES.map(g => `<option value="${g.k}">${U.esc(g.name)}</option>`).join('');
    $('btnLdOp').onclick = opFill;
    $('ldSido').onchange = () => fillSgg();
    $('ldSgg').onchange = () => fillApt(true);
    $('ldFind').oninput = () => fillApt(false);
    $('ldApt').onchange = fillArea;
    $('btnLdAdd').onclick = () => {
      const code = $('ldSgg').value, key = $('ldApt').value, g = +$('ldArea').value, reg = regions.find(r => r[0] === code);
      if (!key || !g) return U.toast('단지와 평형을 고르세요.');
      add({ id: `${code}|${key}#${g}`, sido: reg[1], sgg: reg[2], ...Data.parseKey(key) }, $('ldGrade').value);
    };
    Finder.attach($('ldFindAll'), async (x) => {           // 전국 검색 → 아래 칸들을 채워 줌. 평형·등급을 확인하고 [랜드마크로 등록]
      $('ldSido').value = x.sido; $('ldFind').value = '';
      await fillSgg(x.code);
      $('ldApt').value = x.key;
      if ($('ldApt').value !== x.key) return U.toast('이 단지는 아직 수집된 자료가 없습니다.');
      await fillArea();
      U.toast('평형과 등급을 확인하고 [랜드마크로 등록]을 누르세요.');
    });
    const now = new Date(); $('ldNewMonth').value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    $('btnLdAddMonth').onclick = () => {
      const ym = +$('ldNewMonth').value.replace('-', '');
      if (!ym) return U.toast('기록할 달을 고르세요.');
      if (months.includes(ym)) return U.toast('이미 있는 달입니다.');
      months.push(ym); save(); quoteTable(all()); U.toast(`${Kit.ymText(ym)} 칸을 만들었습니다.`);
    };
    $('btnLdQExcel').onclick = quoteExcel;
    $('ldQuotes').onchange = (e) => {
      const t = e.target, id = t.closest('tr')?.dataset.id; if (!id || !map[id] || !t.dataset.f) return;
      const m = t.dataset.m, f = t.dataset.f, raw = t.value.trim().replace(/,/g, ''), v = raw === '' ? null : Number(raw);
      if (v != null && (isNaN(v) || v < 0)) { U.toast('숫자만 적어 주세요.'); t.value = ''; return; }
      const q = ((map[id].quotes = map[id].quotes || {})[m] = map[id].quotes[m] || {});
      if (v == null) delete q[f]; else { q[f] = (f === 's' || f === 'r') ? Math.round(v * 10000) : Math.round(v); (map[id].qt = map[id].qt || {})[m] = todayStr(); }
      if (!Object.keys(q).length) { delete map[id].quotes[m]; if (map[id].qt) delete map[id].qt[m]; }
      save(); table(all()); gap();
    };
    $('ldQuotes').onclick = (e) => {
      const m = e.target.dataset.delm; if (!m) return;
      if (!confirm(`${Kit.ymText(+m)} 랜드마크 시세 기록을 모두 지울까요? 되돌릴 수 없습니다.`)) return;
      months = months.filter(x => x !== +m); Object.values(map).forEach(v => { if (v.quotes) delete v.quotes[m]; });
      save(); render();
    };
    $('ldBase').onchange = () => { baseSet = true; gap(); }; $('ldVs').onchange = gap;
    $('btnLdExcel').onclick = excel;
    $('ldTable').onchange = (e) => { const id = e.target.closest('tr')?.dataset.id; if (id && e.target.dataset.grade != null) { map[id].grade = e.target.value; save(); render(); } };
    $('ldTable').onclick = (e) => {
      const id = e.target.closest('tr')?.dataset.id; if (!id) return;
      if (e.target.dataset.del != null) { if (!confirm(`${map[id].name} 을(를) 랜드마크 목록에서 뺄까요?`)) return; delete map[id]; if (typeof LandBase !== 'undefined') LandBase.noteDelete(id); save(); $('ldCard').innerHTML = ''; render(); }
      if (e.target.dataset.track != null && !Tracking.has(id)) { const l = all().find(x => x.id === id), rl = Real.any(id); Tracking.add([{ ...l, buildYear: rl?.buildYear, st: { last: rl?.sale } }]); render(); }
    };
    $('ldCard').onclick = async (e) => {
      const id = e.target.dataset.open; if (!id) return;
      const l = Kit.parseId(id);
      App.showTab('search'); await Search.openRegion(l.code);
      U.toast('목록에서 단지명을 검색해 누르면 그래프가 열립니다.');
      const f = document.getElementById('listFilter'); if (f) { f.value = l.name; f.dispatchEvent(new Event('input')); }
    };
    fillSgg(last?.code);
    inited = true;
    baseBar();
  }
  /** 기본 랜드마크 (js/landbase.js): 주인 = 📤 공개 칸 · 다른 사용자 = 새 목록 [반영하기] 안내 */
  async function baseBar() {
    const el = $('ldBaseBar'); if (!el || typeof LandBase === 'undefined') return;
    await LandBase.fetchBase();
    const owner = typeof Access === 'undefined' || Access.isOwner(), b = LandBase.base();
    if (owner) {
      if (typeof Access !== 'undefined' && Access.unset()) { el.hidden = true; return; }       // 주인을 정하기 전엔 공개 칸을 안 보여 줌
      el.hidden = false;
      el.innerHTML = `<div class="bar"><strong>📤 기본 랜드마크 공개</strong><span class="hint" style="margin-left:8px">다른 사용자에게 처음부터 들어갈 목록 — <b>단지·등급만</b> 담고 호가 기록은 담지 않아요</span><span class="grow"></span><button id="btnLdPub">📤 기본 목록으로 공개</button></div>
        <p class="hint" style="margin:4px 0 0">지금 내 랜드마크 <b>${Object.keys(map).length}곳</b> · 공개된 목록: ${b ? `<b>${U.esc(b.asOf || '')}</b> (${Object.keys(b.items).length}곳)` : '아직 없음'}<br>
        단추를 누르면 <code>landmarks.json</code> 이 받아져요 → GitHub <b>apt-data</b> 저장소의 <b>data/shared</b> 폴더에 올리면(같은 이름이면 덮어쓰기) 다른 사용자 화면에 반영돼요.</p>`;
      $('btnLdPub').onclick = () => {
        const j = LandBase.publishJson();
        if (!j.n) return U.toast('공개할 랜드마크가 없어요.');
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(j, null, 1)], { type: 'application/json' })); a.download = 'landmarks.json';
        document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        U.toast(`landmarks.json (${j.n}곳)을 받았어요. apt-data 저장소의 data/shared 폴더에 올려 주세요.`);
      };
      return;
    }
    const p = LandBase.pending();
    if (!p) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `<div class="bar"><strong>🆕 새 기본 랜드마크가 있어요</strong><span class="hint" style="margin-left:8px">${U.esc(p.asOf)} · 새 단지 ${p.add.length}곳${p.up.length ? ` · 등급 바뀜 ${p.up.length}곳` : ''}</span><span class="grow"></span><button id="btnLdBaseGo" class="primary">반영하기</button><button id="btnLdBaseLater">나중에</button></div>
      <p class="hint" style="margin:4px 0 0">직접 고친 등급과 직접 뺀 단지는 그대로 둬요. 적어 둔 호가도 그대로예요.</p>`;
    $('btnLdBaseGo').onclick = () => { const n = LandBase.apply(); U.toast(`기본 랜드마크를 반영했어요 (${n}곳).`); baseBar(); };
    $('btnLdBaseLater').onclick = () => { LandBase.later(); el.hidden = true; };
  }
  const open = () => { if (inited) { render(); baseBar(); } };
  const reload = () => { map = Store.get(KEY, {}); months = (Store.get(MKEY, []) || []).slice().sort((a, b) => b - a); const t = document.getElementById('tab-land'); if (inited && t && !t.hidden) render().catch(console.error); };   // 자동 동기화에서 받은 뒤에도 달 순서 유지 · 열려 있으면 다시 그림
  const has = (id) => !!map[id];
  /** 🔄 한판정리 호가 가져오기 (빈칸에만) */
  function opFill() {
    OpFill.open({ title: '랜드마크', fields: QF.map(f => f[0]), targets: all().map(l => ({ id: l.id, nv: l.nv, name: l.name, sub: `${l.sgg} ${l.dong}` })), has: (t, ym, f) => OpFill.has(map[t.id], ym, f),
      apply: (L) => { L.forEach(r => { const l = map[r.t.id]; if (!l) return; if (!months.includes(r.ym)) months.push(r.ym); l.quotes = l.quotes || {}; Object.assign(l.quotes[r.ym] = l.quotes[r.ym] || {}, r.ch); l.qt = l.qt || {}; if (!l.qt[r.ym]) l.qt[r.ym] = /^\d{4}-\d{2}-\d{2}/.test(r.at) ? r.at.slice(0, 10) : todayStr(); }); months.sort((a, b) => b - a); save(); const list = all(); table(list); quoteTable(list); gap(); } });
  }
  /** 다른 탭(앞마당)에서 호가 넣기: patch = { s, r } (만원, null 이면 지움). 입력일(qt)도 함께 기록 */
  function setQuote(id, ym, patch) {
    const l = map[id]; if (!l) return false;
    if (!months.includes(ym)) { months.push(ym); months.sort((a, b) => b - a); }
    const q = ((l.quotes = l.quotes || {})[ym] = l.quotes[ym] || {});
    for (const f of ['s', 'r']) if (f in patch) { if (patch[f] == null) delete q[f]; else q[f] = patch[f]; }
    l.qt = l.qt || {};
    if (Object.keys(q).length) l.qt[ym] = todayStr(); else { delete l.quotes[ym]; delete l.qt[ym]; }
    save();
    if (inited) { try { const list = all(); table(list); quoteTable(list); gap(); } catch (e) { console.error(e); } }
    return true;
  }
  /** 네이버 번호가 없는 랜드마크에 붙임 (2-5) → 붙인 개수 */
  function fillNv() {
    let n = 0;
    for (const id of Object.keys(map)) { const r = map[id]; if (!r || r.nv) continue; const p = Kit.parseId(id), v = Finder.nvNo(p.code, p.key); if (v) { r.nv = v; n++; } }
    if (n) save();
    return n;
  }
  return { init, open, all, leadOf, reload, has, setQuote, fillNv };
})();
