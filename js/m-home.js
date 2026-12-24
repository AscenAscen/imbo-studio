/* ─────────────────────────────────────────────────────────
   m-home.js — 휴대폰 새 화면의 홈 (2026.12 · M1)
   · 기본 카드 6개: 새 실거래 알림 · 이번 달 호가 입력 진행 · 내 트래킹 요약 · 관심 단지 실거래 · 한판정리 요약 · 백업·동기화 상태
   · [＋ 카드 추가 · 순서]: 한 줄 요약 · 전저점 대비 상승 TOP · 최근 거래 소식 · 관심 단지 그래프 · 조건별 거래 조회 ·
     신고가 경신 · 전고점 회복률 · 전저점 대비 상승률 분포 · 빠른 메모 · 오늘 할 일 · 부동산 용어 · 이번 주 일정표
   · 카드 켜기·끄기·순서는 apt.m.home (이 기기 + 백업), 카드 안의 내용(관심 단지·메모·할 일·일정·조회 조건)은
     예전 휴대폰 화면과 같은 apt.aui.v1 에 그대로 저장 → 예전에 적어 둔 메모·관심 단지가 그대로 보입니다.
   · 계산은 예전 홈 카드(js/atlasui.js)와 같은 방식입니다.
   ───────────────────────────────────────────────────────── */
(() => {
  const { esc, eok, I } = M;
  const $ = (s, r = document) => r.querySelector(s);
  const toast = (t) => U.toast(t);
  const AKEY = 'apt.aui.v1', HKEY = 'apt.m.home';
  const FKEY = 'apt.aui.fresh', WKEY = 'apt.aui.watch', GKEY = 'apt.aui.graph', QKEY = 'apt.aui.q', RKEY = 'apt.aui.rg';
  const DEF_ON = ['fresh', 'hoga', 'hero', 'watch', 'onepan', 'backup'];
  const CARDS = [['fresh', '새 실거래 알림'], ['hoga', '이번 달 호가 입력 진행'], ['hero', '내 트래킹 요약'], ['watch', '관심 단지 실거래 (최대 5개)'], ['onepan', '한판정리 요약'], ['backup', '백업·동기화 상태'], ['land', '랜드마크 시세'],
    ['oneline', '오늘의 한 줄 요약'], ['rise', '전저점 대비 상승 TOP'], ['recent', '최근 거래 소식'], ['graph', '관심 단지 그래프 (1개)'],
    ['qry', '조건별 거래 조회'], ['hinew', '신고가 경신 단지'], ['rcov', '전고점 회복률'], ['rdist', '전저점 대비 상승률 분포'],
    ['memo', '빠른 메모'], ['todo', '오늘 할 일'], ['term', '오늘의 부동산 용어'], ['week', '이번 주 일정표']];
  const cname = (id) => (CARDS.find(c => c[0] === id) || [id, id])[1];

  /* ── 저장 ── */
  const lsGet = (k, d) => { try { const o = JSON.parse(localStorage.getItem(k) || 'null'); return o == null ? d : o; } catch (e) { return d; } };
  const lsPut = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 무시 */ } };
  const A = () => Store.get(AKEY, {}) || {};
  const setA = (patch) => Store.set(AKEY, Object.assign({}, A(), patch));
  function layout() {
    const v = Store.get(HKEY, null) || {};
    const ids = CARDS.map(c => c[0]);
    const order = (Array.isArray(v.order) ? v.order : []).filter(id => ids.includes(id));
    ids.forEach(id => { if (!order.includes(id)) order.push(id); });
    const on = Array.isArray(v.on) ? v.on.filter(id => ids.includes(id)) : DEF_ON.slice();
    return { order, on };
  }
  const saveLayout = (l) => Store.set(HKEY, { order: l.order, on: l.on });

  /* ── 작은 도움 ── */
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const agoTxt = (t) => { if (!t) return ''; const m = Math.floor((Date.now() - t) / 60000); if (m < 1) return '방금'; if (m < 60) return `${m}분 전`; const h = Math.floor(m / 60); return h < 24 ? `${h}시간 전` : `${Math.floor(h / 24)}일 전`; };
  const md = (d) => (d ? `${+String(d).slice(4, 6)}.${+String(d).slice(6, 8)}` : '');
  const fullD = (d) => `${String(d).slice(2, 4)}.${String(d).slice(4, 6)}.${String(d).slice(6, 8)}`;
  const sgn = (v, d = 1) => (v == null || !isFinite(v) ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`);
  const ccls = (v) => (v == null || Math.abs(v) < 0.05 ? '' : v > 0 ? 'm-up' : 'm-down');
  const arrow = (v) => (v == null ? '—' : `${v > 0 ? '▲' : v < 0 ? '▼' : ''}${Math.abs(v).toFixed(1)}%`);
  const ymdOf = (dt) => dt.getFullYear() * 10000 + (dt.getMonth() + 1) * 100 + dt.getDate();
  const thisYm = M.thisYm;
  const ymAdd = (ym, n) => { let y = Math.floor(ym / 100), m = (ym % 100) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y * 100 + m + 1; };
  const ymSpan = (a, b) => (Math.floor(b / 100) - Math.floor(a / 100)) * 12 + (b % 100) - (a % 100) + 1;
  const ymTxt = (ym) => `${String(Math.floor(ym / 100)).slice(2)}.${String(ym % 100).padStart(2, '0')}`;
  const ymIn = (ym) => `${Math.floor(ym / 100)}-${String(ym % 100).padStart(2, '0')}`;
  const inYm = (s) => { const m = /^(\d{4})-(\d{2})$/.exec(s || ''); return m ? +m[1] * 100 + +m[2] : 0; };
  function spark(vals, w = 64, h = 26, color = 'currentColor') {
    if (!vals || vals.length < 2) return '';
    const mn = Math.min(...vals), mx = Math.max(...vals), n = vals.length;
    const pts = vals.map((v, i) => `${(2 + i * (w - 4) / (n - 1)).toFixed(1)},${(h - 3 - (v - mn) / ((mx - mn) || 1) * (h - 7)).toFixed(1)}`).join(' ');
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }
  function ring(size, pct, label) {
    const sw = 8, r = (size - sw) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct || 0));
    return `<span style="position:relative;display:inline-flex;width:${size}px;height:${size}px;align-items:center;justify-content:center;flex:none"><svg width="${size}" height="${size}" style="position:absolute;inset:0" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--line2)" stroke-width="${sw}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--gold)" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${(c * p / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg><b style="font-size:16px">${label}</b></span>`;
  }
  const seg = (attr, cur, opts) => `<div class="seg" style="margin-top:8px">${opts.map(([v, t]) => `<button type="button" ${attr}="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const mini = (attr, text, pri) => `<button type="button" class="m-chip${pri ? ' on' : ''}" ${attr}>${text}</button>`;
  const row = (attrs, left, sub, right) => `<button type="button" class="m-li" ${attrs}><span class="m-grow"><span style="display:block;font-size:14px">${left}</span>${sub ? `<span class="m-sub">${sub}</span>` : ''}</span><span style="text-align:right;flex:none">${right}</span></button>`;
  const itemOf = (id) => Tracking.all().find(i => i.id === id);
  const openItem = (id) => { const it = itemOf(id); if (it) M.openComplex(M.fromTracking(it)); };

  /* 지역 이름 (시군구) */
  let regP = null; const regBy = new Map();
  const regs = () => regP || (regP = Data.regions().then(l => { (l || []).forEach(r => regBy.set(r[0], r)); return l || []; }));
  /** 지역 목록을 한 번만 받고 다시 그림 (2026.12 고침: 목록이 비어 오면 그리기 → 받기 → 그리기가 끝없이 되풀이되던 것) */
  let regAsked = false;
  const regsOnce = () => { if (regBy.size || regAsked) return; regAsked = true; regs().then(() => { if (regBy.size) draw(); }).catch(() => {}); };
  const regName = (code) => { const r = regBy.get(code); if (!r) return code; const [si, gu] = U.siGu(r[1], r[2]); return [si, gu].filter(Boolean).join(' '); };
  const cxOf = (code, key) => { const p = Data.parseKey(key), r = regBy.get(code); return { code, key, name: p.name, sido: r ? r[1] : '', sgg: r ? r[2] : '', dong: p.dong, jibun: p.jibun }; };

  /* ═════ 새 실거래 (시세트래킹 단지의 실거래를 읽어 새로 생긴 거래를 찾음) ═════ */
  let freshBusy = false, freshAt = 0, autoFresh = false;
  function freshState() {
    if (!Tracking.freshInfo) return null;
    const items = new Map(Tracking.all().map(it => [it.id, it])), fi = Tracking.freshInfo();
    let o, live = false;
    if (fi.total && fi.checked >= fi.total) { if (!freshAt) freshAt = Date.now(); o = { t: freshAt, list: fi.list, rise: fi.rise, recent: fi.recent }; lsPut(FKEY, o); live = true; }
    else o = lsGet(FKEY, null);
    if (!o || !Array.isArray(o.list)) return null;
    const list = o.list.filter(x => { const it = items.get(x.id); return it && ((x.sd && x.sd > (it.seenSale || 0)) || (x.rd && x.rd > (it.seenRent || 0))); });
    const have = (a) => (Array.isArray(a) ? a.filter(x => items.has(x.id)) : null);
    return { t: o.t, live, list, rise: have(o.rise), recent: have(o.recent) };
  }
  async function freshCheck(again) {
    if (freshBusy || !Tracking.all().length) return;
    freshBusy = true; draw();
    try { const fi = Tracking.freshInfo(); if (again && fi.total && fi.checked >= fi.total) await Tracking.recheck(); else await Tracking.ensureReal(); } catch (e) { console.error(e); }
    freshBusy = false; freshAt = Date.now(); draw();
  }
  const freshBtn = (t) => mini('data-fresh', freshBusy ? '확인 중…' : t);
  function cFresh() {
    const n = Tracking.all().length;
    if (!n) return { body: '<p class="m-sub">시세트래킹에 단지를 담으면 새 실거래가 생겼을 때 여기서 알려 드려요.</p>' };
    const fs = freshState();
    if (!fs) return { body: `<p class="m-sub">${freshBusy ? '담은 단지의 실거래를 읽고 있어요…' : '아직 새 거래를 확인하지 않았어요.'}</p><div class="m-chips" style="margin-top:8px">${freshBtn('새 거래 확인하기')}</div>` };
    if (!fs.list.length) return { right: `<span class="m-sub">${agoTxt(fs.t)} 확인</span>`, body: `<p class="m-sub">새 실거래가 없어요.</p><div class="m-chips" style="margin-top:8px">${freshBtn('다시 확인')}</div>` };
    const rows = fs.list.slice(0, 5).map(x => {
      const tag = x.hi ? ' <span class="m-up" style="font-size:11px">신고가</span>' : x.low ? ' <span class="m-sub">호가보다 낮음</span>' : '';
      const p = [x.sp ? `매매 <b>${eok(x.sp)}</b> <span class="m-sub">${md(x.sd)}</span>${tag}` : '', x.rp ? `전세 <b>${eok(x.rp)}</b> <span class="m-sub">${md(x.rd)}</span>` : ''].filter(Boolean).join('<br>');
      return row(`data-open="${esc(x.id)}"`, `${esc(x.name)} <span class="m-sub">${x.g}㎡</span>`, esc(x.loc), `<span style="font-size:13px">${p}</span>`);
    }).join('');
    return { hero: true, right: `<b class="m-gold">${fs.list.length}곳</b>`, body: `<div class="m-list">${rows}</div>${fs.list.length > 5 ? `<p class="m-sub">그 밖에 ${fs.list.length - 5}곳</p>` : ''}
      <div class="m-row" style="margin-top:8px"><span class="m-sub m-grow">${agoTxt(fs.t)} 확인</span>${mini('data-seen', '확인했어요', true)}</div>` };
  }

  /* ═════ 내 트래킹 요약 · 호가 입력 진행 · 한 줄 요약 (예전 briefing 과 같은 계산) ═════ */
  function brief() {
    const ext = Tracking.ext(), items = Tracking.all(), months = (ext.months || []).slice();
    const rows = items.map(it => {
      const qs = months.map(m => (it.quotes && it.quotes[m] ? it.quotes[m].s : null));
      const i0 = qs.findIndex(v => v != null), i1 = i0 < 0 ? -1 : qs.findIndex((v, i) => i > i0 && v != null);
      let base = null; try { base = ext.compute(it).base; } catch (e) { /* 무시 */ }
      const now = i0 >= 0 ? qs[i0] : base;
      const ch = i0 >= 0 && i1 >= 0 && qs[i1] > 0 ? (qs[i0] - qs[i1]) / qs[i1] * 100 : null;
      return { it, price: now, ch };
    });
    const asc = months.slice().reverse(), idx = [100];
    for (let k = 1; k < asc.length; k++) {
      const a = asc[k - 1], b = asc[k], d = [];
      for (const it of items) { const x = it.quotes && it.quotes[a] && it.quotes[a].s, y = it.quotes && it.quotes[b] && it.quotes[b].s; if (x > 0 && y != null) d.push((y - x) / x); }
      if (d.length) idx.push(idx[idx.length - 1] * (1 + d.reduce((s, v) => s + v, 0) / d.length));
    }
    const chs = rows.filter(r => r.ch != null), avgCh = chs.length ? chs.reduce((s, r) => s + r.ch, 0) / chs.length : null;
    const m0 = months[0] || null, m1 = months[1] || null;
    const empty = m0 ? items.filter(it => !(it.quotes && it.quotes[m0] && it.quotes[m0].s != null)).length : items.length;
    let svTotal = 0, svDone = 0;
    try { for (const r of Tracking.allRecords()) { if (r.tracked) continue; svTotal++; const q = m0 && r.rec && r.rec.quotes && r.rec.quotes[m0]; if (q && (q.s != null || q.r != null)) svDone++; } } catch (e) { /* 무시 */ }
    return { rows, chs, avgCh, idx: idx.length >= 2 ? idx : [], up: chs.filter(r => r.ch > 0).length, down: chs.filter(r => r.ch < 0).length, m0, m1, empty, svTotal, svDone, n: items.length };
  }
  const mLab = (ym) => (ym ? `${ym % 100}월` : '');
  function cHero(d) {
    if (!d.n) return { body: '<p class="m-sub">아직 담은 단지가 없어요. 위에서 단지를 검색해 [트래킹 담기]를 눌러 보세요.</p>' };
    const top = d.rows.filter(r => r.ch != null).sort((a, b) => Math.abs(b.ch) - Math.abs(a.ch)).slice(0, 3);
    const same = d.chs.length - d.up - d.down;
    return {
      right: `<span class="m-sub">${d.n}단지${d.m1 ? ` · ${mLab(d.m1)}→${mLab(d.m0)}` : ''}</span>`,
      body: `<div class="m-row" style="align-items:flex-end;justify-content:space-between;margin-top:4px">
          <div><span style="font-size:26px;font-weight:700" class="${ccls(d.avgCh)}">${sgn(d.avgCh)}</span> <span class="m-sub">평균 매매 호가</span></div>
          <span class="${ccls(d.avgCh) || 'm-sub'}">${spark(d.idx.slice(-8), 92, 34)}</span></div>
        <p class="m-sub" style="margin:6px 0 0">${d.chs.length ? `오른 단지 ${d.up} · 내린 단지 ${d.down} · 그대로 ${same}` : '두 달 이상 호가를 적으면 변동을 계산해요.'}</p>
        ${top.length ? `<div class="m-list" style="margin-top:6px">${top.map(r => row(`data-open="${esc(r.it.id)}"`, `${esc(r.it.name)} <span class="m-sub">${r.it.g}㎡</span>`, esc(`${r.it.sgg || ''} ${r.it.dong || ''}`), `<b>${eok(r.price)}</b><br><span class="${ccls(r.ch)}" style="font-size:12px">${arrow(r.ch)}</span>`)).join('')}</div>` : ''}`,
    };
  }
  function cHoga(d) {
    const tt = d.n, td = d.n - d.empty, st2 = d.svTotal, sd = d.svDone, tot = tt + st2, done = td + sd, pct = tot ? Math.round(done / tot * 100) : 0, ym = thisYm();
    const mn = d.m0 ? mLab(d.m0) : '이번 달';
    if (!tot) return { title: `${mn} 호가 입력 진행`, body: '<p class="m-sub">단지를 담거나 전수조사를 시작하면 호가를 얼마나 적었는지 보여 드려요.</p>' };
    const bar = (nm, a, b) => `<div style="margin:4px 0"><div class="m-row"><span class="m-sub m-grow">${nm}</span><b style="font-size:13px">${a}<span class="m-sub"> / ${b}</span></b></div><div style="height:7px;border-radius:4px;background:var(--line2);overflow:hidden;margin-top:3px"><div style="height:100%;width:${b ? Math.round(a / b * 100) : 0}%;background:var(--gold)"></div></div></div>`;
    const firstEmpty = d.m0 ? Tracking.all().find(it => !(it.quotes && it.quotes[d.m0] && it.quotes[d.m0].s != null)) : null;
    return {
      title: `${mn} 호가 입력 진행`,
      body: `<div class="m-row" style="gap:14px;margin-top:6px">${ring(78, pct, pct + '%')}<div class="m-grow">${tt ? bar('내 트래킹', td, tt) : ''}${st2 ? bar('전수조사', sd, st2) : ''}</div></div>
        ${d.m0 && d.m0 !== ym ? `<p class="m-sub" style="margin:6px 0 0">이번 달(${ym % 100}월) 칸은 아직 없어요. ${mn} 기록 기준이에요.</p>` : ''}
        ${firstEmpty ? `<button class="m-btn block" style="margin-top:10px" data-open="${esc(firstEmpty.id)}">빈 단지 이어서 적기 (${d.empty}곳)</button>` : '<p class="m-sub" style="margin:8px 0 0">모두 적었어요 👏</p>'}`,
    };
  }
  function cOneline(d) {
    if (!d.n) return { body: '<p style="margin:4px 0 0;font-size:15px">아직 담은 단지가 없어요.</p>' };
    const fs = freshState(), same = d.chs.length - d.up - d.down;
    const main = d.chs.length ? `담은 ${d.n}단지 중 <span class="m-up">${d.up}곳 올랐고</span> <span class="m-down">${d.down}곳 내렸어요</span>${same > 0 ? ` <span class="m-sub">(${same}곳은 그대로)</span>` : ''}.` : `담은 ${d.n}단지 — 두 달 이상 호가를 적으면 오르고 내린 곳을 알려 드려요.`;
    const bits = [];
    if (d.chs.length) bits.push(`${mLab(d.m1)} → ${mLab(d.m0)} 호가 기준`);
    if (fs) bits.push(fs.list.length ? `새 실거래 ${fs.list.length}곳` : '새 실거래 없음');
    if (d.empty > 0 && d.m0) bits.push(`${mLab(d.m0)} 호가 빈 단지 ${d.empty}곳`);
    return { body: `<p style="margin:4px 0 0;font-size:16px;line-height:1.5">${main}</p>${bits.length ? `<p class="m-sub" style="margin:4px 0 0">${bits.join(' · ')}</p>` : ''}` };
  }
  function trkNeed(field) {
    if (!Tracking.all().length) return '<p class="m-sub">단지를 담으면 여기서 보여 드려요.</p>';
    const fs = freshState(); if (fs && Array.isArray(fs[field])) return '';
    return `<p class="m-sub">${freshBusy ? '담은 단지의 실거래를 읽고 있어요…' : '담은 단지의 실거래를 읽어야 볼 수 있어요.'}</p><div class="m-chips" style="margin-top:8px">${freshBtn('실거래 읽기')}</div>`;
  }
  function cRise() {
    const need = trkNeed('rise'); if (need) return { body: need };
    const fs = freshState(), L = fs.rise.slice(0, 5);
    return { right: `<span class="m-sub">${agoTxt(fs.t)} 확인</span>`, body: (L.length ? `<div class="m-list">${L.map(x => row(`data-open="${esc(x.id)}"`, `${esc(x.name)} <span class="m-sub">${x.g}㎡</span>`, esc(x.loc), `<span class="${ccls(x.rise)}" style="font-size:13px">${x.rise >= 0 ? '▲' : '▼'} ${Math.abs(x.rise) >= 100 ? Math.abs(x.rise).toFixed(0) : Math.abs(x.rise).toFixed(1)}%</span><br><span style="font-size:12px">${eok(x.tr)} → <b>${eok(x.p)}</b></span>`)).join('')}</div>` : '<p class="m-sub">전저점이 계산된 단지가 아직 없어요.</p>') +
      `<p class="m-sub" style="margin:6px 0 0">전저점 = 전고점 뒤~2024년 월평균 바닥 · 최근 월평균 기준</p>` };
  }
  function cRecent() {
    const need = trkNeed('recent'); if (need) return { body: need };
    const fs = freshState(), L = fs.recent.slice(0, 8);
    return { right: `<span class="m-sub">${agoTxt(fs.t)} 확인</span>`, body: L.length ? `<div class="m-list">${L.map(x => row(`data-open="${esc(x.id)}"`, `${esc(x.name)} <span class="m-sub">${x.g}㎡</span>`, esc(x.loc), `<span style="font-size:13px">${x.k === 's' ? '매매' : '전세'} <b>${eok(x.p)}</b>${x.f ? ` · ${x.f}층` : ''}</span><br><span class="m-sub">${fullD(x.d)}</span>`)).join('')}</div>` : '<p class="m-sub">최근 실거래가 없어요.</p>' };
  }

  /* ═════ 관심 단지 실거래 (최대 5개) · 관심 단지 그래프 (1개) — 예전 홈과 같은 목록·저장 ═════ */
  const cxId = (x) => `${x.code}|${x.key}#${x.g}`;
  const WIN = { 1: 12, 3: 36, 5: 60 };
  async function fetchCx(x) {
    const y = new Date().getFullYear(), tr = await Data.complexTrades(x.code, x.key, x.g, y - 5, y);
    const f = (a) => a.map(t => [t.d, t.price, t.floor == null ? 0 : t.floor, t.direct ? 1 : 0]);
    return { t: Date.now(), sale: f(tr.sale), rent: f(tr.rent) };
  }
  function monthAvg(arr, skip) {
    const n = new Date(), base = n.getFullYear() * 12 + n.getMonth(), sum = Array(60).fill(0), cnt = Array(60).fill(0);
    arr.forEach(r => { if (skip && r[3]) return; const i = 59 - (base - (Math.floor(r[0] / 10000) * 12 + (Math.floor(r[0] / 100) % 100) - 1)); if (i >= 0 && i < 60) { sum[i] += r[1]; cnt[i]++; } });
    return sum.map((v, i) => (cnt[i] ? Math.round(v / cnt[i]) : null));
  }
  function summarize(raw) {
    const kind = (arr, skip) => { const a = skip ? arr.filter(r => !r[3]) : arr; return { last: a[a.length - 1] || null, prev: a[a.length - 2] || null, mon: monthAvg(arr, skip), recent: arr.slice(-5).reverse() }; };
    return { t: raw.t, sale: kind(raw.sale, true), rent: kind(raw.rent, false) };
  }
  const fillSeries = (a) => { const out = []; let last = null; a.forEach(v => { if (v != null) last = v; if (last != null) out.push(last); }); return out; };
  const watchList = () => (Array.isArray(A().watch) ? A().watch : []).filter(w => w && w.code && w.key && +w.g).slice(0, 5);
  const wopt = () => { const o = A().wopt || {}; return { kind: o.kind === 'rent' ? 'rent' : 'sale', range: [1, 3, 5].includes(+o.range) ? +o.range : 3 }; };
  let wBusy = false, wAuto = false; const wOpen = new Set();
  async function watchRefresh(list) {
    if (wBusy) return; wBusy = true; draw();
    const cache = lsGet(WKEY, {});
    try { for (const w of list || watchList()) { try { cache[cxId(w)] = summarize(await fetchCx(w)); lsPut(WKEY, cache); } catch (e) { /* 이 단지는 건너뜀 */ } } } finally { wBusy = false; }
    draw();
  }
  function cWatch() {
    const L = watchList(), o = wopt(), cache = lsGet(WKEY, {});
    if (!L.length) return { right: '<span class="m-sub">0 / 5</span>', body: `<p class="m-sub">자주 보는 단지를 5개까지 골라 두면 최근 실거래를 한눈에 볼 수 있어요.</p><div class="m-chips" style="margin-top:8px">${mini('data-wpick="watch"', '단지 고르기', true)}</div>` };
    const win = WIN[o.range];
    const rows = L.map(w => {
      const id = cxId(w), c = cache[id], nm = `${esc(w.name)} <span class="m-sub">${w.g}㎡</span>`, sub = esc(`${w.sgg || ''} ${w.dong || ''}`.trim());
      if (!c) return row(`data-cx="${esc(id)}"`, nm, sub, `<span class="m-sub">${wBusy ? '읽는 중…' : '아직 안 읽음'}</span>`);
      const k = c[o.kind], last = k.last;
      if (!last) return row(`data-cx="${esc(id)}"`, nm, sub, `<span class="m-sub">${o.kind === 'sale' ? '매매' : '전세'} 거래 없음</span>`);
      const ch = k.prev && k.prev[1] ? (last[1] - k.prev[1]) / k.prev[1] * 100 : null;
      const wv = k.mon.slice(-win), nn = wv.filter(v => v != null), pp = nn.length >= 2 ? (nn[nn.length - 1] - nn[0]) / nn[0] * 100 : null;
      const open = wOpen.has(id);
      return `<button type="button" class="m-li" data-wx="${esc(id)}" aria-expanded="${open}"><span class="m-grow"><span style="display:block;font-size:14px">${nm}</span><span class="m-sub">${sub}</span></span>
          <span class="${ccls(pp) || 'm-sub'}" style="text-align:center;flex:none">${spark(fillSeries(wv), 58, 24)}<span style="display:block;font-size:10px">${o.range}년 ${sgn(pp)}</span></span>
          <span style="text-align:right;flex:none;min-width:70px"><b>${eok(last[1])}</b><br><span class="${ccls(ch)}" style="font-size:12px">${arrow(ch)}</span> <span class="m-sub">${md(last[0])}</span></span></button>` +
        (open ? `<div style="padding:4px 0 10px;border-bottom:1px solid var(--line)">${k.recent.map(r => `<div class="m-row" style="font-size:13px;padding:2px 0"><span class="m-sub" style="width:70px">${fullD(r[0])}</span><span class="m-sub m-grow">${r[2] ? r[2] + '층' : '-'}${r[3] ? ' · 직거래' : ''}</span><b>${eok(r[1])}</b></div>`).join('')}
          <button class="m-chip" style="margin-top:6px" data-cx="${esc(id)}">단지 상세 보기</button></div>` : '');
    }).join('');
    const ts = L.map(w => (cache[cxId(w)] || {}).t).filter(Boolean), oldest = ts.length ? Math.min(...ts) : 0;
    return { right: `<span class="m-sub">${L.length} / 5</span>`, body: `${seg('data-wk', o.kind, [['sale', '매매'], ['rent', '전세']])}${seg('data-wr', o.range, [[1, '1년'], [3, '3년'], [5, '5년']])}
      <div class="m-list" style="margin-top:6px">${rows}</div>
      <div class="m-row" style="margin-top:8px;gap:6px"><span class="m-sub m-grow">${oldest ? agoTxt(oldest) + ' 읽음' : ''}</span>${mini('data-wpick="watch"', '단지 고르기')}${mini('data-wref', wBusy ? '읽는 중…' : '새로고침', true)}</div>` };
  }
  const graphOf = () => { const g = A().graph; return g && g.code && g.key && +g.g ? g : null; };
  let gBusy = false;
  async function graphLoad() {
    const g = graphOf(); if (!g || gBusy) return; gBusy = true; draw();
    try { lsPut(GKEY, Object.assign({ id: cxId(g) }, await fetchCx(g))); } catch (e) { /* 무시 */ }
    gBusy = false; draw();
  }
  function cGraph() {
    const g = graphOf();
    if (!g) return { body: `<p class="m-sub">단지 1개를 골라 두면 매매·전세 월평균 그래프를 그려 드려요.</p><div class="m-chips" style="margin-top:8px">${mini('data-wpick="graph"', '단지 고르기', true)}</div>` };
    const raw = lsGet(GKEY, null), yrs = [1, 3, 5].includes(+g.range) ? +g.range : 3;
    const head = `<p style="margin:2px 0 6px"><b>${esc(g.name)}</b> <span class="m-sub">${g.g}㎡ · ${esc(`${g.sgg || ''} ${g.dong || ''}`.trim())}</span></p>`;
    if (!raw || raw.id !== cxId(g)) { if (!gBusy) setTimeout(graphLoad, 0); return { body: `${head}<p class="m-sub">실거래를 읽는 중이에요…</p>` }; }
    const toT = (a) => a.map(r => ({ d: r[0], price: r[1], floor: r[2], direct: !!r[3] }));
    const sale = toT(raw.sale), rent = toT(raw.rent), st = Data.stats(sale, rent, true);
    return { body: `${head}<div class="cx-chart" data-cx="${esc(cxId(g))}">${M.chartSvg(sale, rent, yrs, st)}<div class="cx-legend"><span class="m-gold">━ 매매</span><span class="m-down">━ 전세</span><span>● 전고점·전저점</span></div></div>
      ${seg('data-gr', yrs, [[1, '1년'], [3, '3년'], [5, '5년']])}
      <div class="m-row" style="margin-top:8px;gap:6px"><span class="m-sub m-grow">${agoTxt(raw.t)} 읽음</span>${mini('data-wpick="graph"', '단지 바꾸기')}${mini('data-gref', gBusy ? '읽는 중…' : '새로고침', true)}</div>` };
  }
  /** 관심 단지 · 그래프 단지 고르기 창 (검색 → 평형 → 담기) */
  function openPick(mode) {
    const body = M.sheet(`<div class="cx-head"><div class="cx-name">${mode === 'watch' ? '관심 단지 고르기' : '그래프로 볼 단지'}</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      <div id="hpList" style="margin:8px 0"></div><input class="m-input" id="hpQ" type="search" placeholder="단지 이름 (예: 래미안 퍼스티지)" autocomplete="off"><div id="hpRes"></div>`);
    const list = $('#hpList', body), res = $('#hpRes', body), q = $('#hpQ', body);
    let hits = [], pend = null, timer = null;
    const cur = () => (mode === 'watch' ? watchList() : (graphOf() ? [graphOf()] : []));
    const drawList = () => {
      list.innerHTML = `<p class="m-sub">${mode === 'watch' ? `담은 단지 ${cur().length} / 5 · 같은 단지도 평형이 다르면 따로 담아요` : '1개만 볼 수 있어요. 새로 고르면 바뀌어요.'}</p>` +
        cur().map(w => `<div class="m-row" style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="m-grow">${esc(w.name)} <span class="m-sub">${w.g}㎡ ${esc(w.sgg || '')}</span></span><button class="m-icon" data-rm="${esc(cxId(w))}" aria-label="빼기">${I.close}</button></div>`).join('');
    };
    drawList();
    q.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const t = q.value.trim(); if (t.length < 2) { res.innerHTML = ''; return; }
        res.innerHTML = '<p class="m-empty">찾는 중…</p>';
        try { await Finder.load(); } catch (e) { res.innerHTML = '<p class="m-empty">단지 목록을 불러오지 못했어요.</p>'; return; }
        hits = Finder.find(t, 20);
        res.innerHTML = hits.length ? hits.map((x, i) => `<button class="sr-item" data-h="${i}"><b>${esc(x.nvName || x.name)}</b><div class="m-sub">${esc([x.sido, x.sgg, x.dong].join(' '))}</div></button>`).join('') : '<p class="m-empty">찾는 단지가 없어요.</p>';
      }, 180);
    });
    body.addEventListener('click', async (e) => {
      const rm = e.target.closest('[data-rm]');
      if (rm) {
        if (mode === 'watch') { setA({ watch: watchList().filter(w => cxId(w) !== rm.dataset.rm) }); const c = lsGet(WKEY, {}); delete c[rm.dataset.rm]; lsPut(WKEY, c); }
        else { setA({ graph: null }); try { localStorage.removeItem(GKEY); } catch (x) { /* 무시 */ } }
        drawList(); draw(); return;
      }
      const h = e.target.closest('[data-h]');
      if (h) {
        const x = hits[+h.dataset.h]; pend = x; res.innerHTML = '<p class="m-empty">평형을 찾는 중…</p>';
        try {
          const a = await Finder.areas(x.code, x.key); if (pend !== x) return;
          if (!a.list.length) { res.innerHTML = '<p class="m-empty">이 단지는 실거래가 아직 없어요.</p>'; return; }
          res.innerHTML = `<div class="m-card" style="margin-top:8px"><b>${esc(x.nvName || x.name)}</b><div class="m-sub">${esc([x.sido, x.sgg, x.dong].join(' '))}</div>
            <p class="m-label" style="margin-top:10px">평형을 누르면 담겨요</p><div class="m-chips" style="flex-wrap:wrap">${a.list.filter(v => !v.nv).map(v => `<button class="m-chip${v.g === a.best ? ' on' : ''}" data-pg="${v.g}">${v.g}㎡ <small>${CONFIG.toPyeong(v.g)}평</small></button>`).join('')}</div></div>`;
        } catch (err) { res.innerHTML = '<p class="m-empty">평형을 읽지 못했어요.</p>'; }
        return;
      }
      const pg = e.target.closest('[data-pg]');
      if (pg && pend) {
        const x = pend, item = { code: x.code, key: x.key, g: +pg.dataset.pg, name: x.nvName || x.name, sgg: x.sgg, dong: x.dong };
        if (mode === 'watch') {
          const L = watchList();
          if (L.some(w => cxId(w) === cxId(item))) return toast('이미 담은 단지·평형이에요');
          if (L.length >= 5) return toast('5개가 가득 찼어요. 하나를 먼저 빼 주세요');
          setA({ watch: [...L, item] });
        } else setA({ graph: Object.assign(item, { range: 3 }) });
        pend = null; q.value = ''; res.innerHTML = '<p class="m-empty">담았어요. 실거래를 읽는 중…</p>'; drawList();
        try { const raw = await fetchCx(item); if (mode === 'watch') { const c = lsGet(WKEY, {}); c[cxId(item)] = summarize(raw); lsPut(WKEY, c); } else lsPut(GKEY, Object.assign({ id: cxId(item) }, raw)); } catch (x2) { /* 나중에 새로고침 */ }
        if (res.isConnected) res.innerHTML = '<p class="m-empty">담았어요. 닫으면 홈에서 볼 수 있어요.</p>';
        draw();
      }
    });
    setTimeout(() => q.focus(), 60);
  }

  /* ═════ 한판정리 요약 (한판정리 기록 apt.onepan.v1 을 읽기만 함 · 자세한 화면은 M2) ═════ */
  function cOnepan() {
    const items = Object.values(Store.get('apt.onepan.v1', {}) || {}).filter(it => it && it.code);
    if (!items.length) return { body: `<p class="m-sub">한판정리에 단지를 넣으면 지역별로 억대마다 몇 곳인지 요약해 드려요.</p><div class="m-chips" style="margin-top:8px">${mini('data-go="onepan"', '한판정리 열기', true)}</div>` };
    const byCode = new Map(); items.forEach(it => { const a = byCode.get(it.code) || []; a.push(it); byCode.set(it.code, a); });
    const codes = [...byCode.keys()].sort((a, b) => byCode.get(b).length - byCode.get(a).length);
    /* 처음 지역: 앞마당으로 켜 둔 지역(단지 많은 순)부터 → 없으면 단지가 가장 많은 지역. 직접 고른 지역이 있으면 그대로 */
    const yd = Store.get('apt.yardmap.v1', null), on = new Set(((yd && Array.isArray(yd.groups) && yd.groups) || []).flatMap(g => g.boxes || []).filter(b => b && b.on).map(b => `${b.sido}|${b.sgg}`)), isY = (c) => { const r = regBy.get(c); return !!r && on.has(`${r[1]}|${r[2]}`); };
    if (on.size) codes.sort((a, b) => isY(b) - isY(a) || byCode.get(b).length - byCode.get(a).length);
    let code = Store.get('apt.m.opReg', '') || ''; if (!byCode.has(code)) code = codes[0];
    const bands = new Map(); let latest = 0, priced = 0;
    for (const it of byCode.get(code)) {
      const gs = Array.isArray(it.sel) && it.sel.length ? it.sel : Object.keys(it.h || {});
      for (const g of gs) {
        const H = (it.h && it.h[g]) || {}, ym = Object.keys(H).map(Number).filter(y => H[y] && H[y].s != null).sort((a, b) => b - a)[0];
        if (!ym) continue; priced++; if (ym > latest) latest = ym;
        const b = Math.floor(H[ym].s / 10000); bands.set(b, (bands.get(b) || 0) + 1);
      }
    }
    const L = [...bands.entries()].sort((a, b) => b[0] - a[0]), mx = Math.max(0, ...L.map(x => x[1]));
    regsOnce();
    return {
      right: `<span class="m-sub">${items.length}곳 · ${byCode.size}개 지역</span>`,
      body: `${codes.length > 1 ? `<div class="m-chips" style="margin:6px 0">${codes.slice(0, 8).map(c => `<button class="m-chip${c === code ? ' on' : ''}" data-opreg="${c}">${esc(regName(c))} ${byCode.get(c).length}</button>`).join('')}</div>` : `<p class="m-sub" style="margin:4px 0">${esc(regName(code))}</p>`}
        ${L.length ? `<div class="m-chips" style="flex-wrap:wrap">${L.map(([b, n]) => `<span class="m-chip" style="cursor:default${n === mx ? ';border-color:var(--gold);color:var(--gold)' : ''}">${b ? b + '억대' : '1억 미만'} ${n}곳</span>`).join('')}</div>` : '<p class="m-sub">이 지역은 아직 올린 호가가 없어요.</p>'}
        <p class="m-sub" style="margin:8px 0 0">호가 있는 평형 ${priced}개${latest ? ` · 최근 기록 ${ymTxt(latest)}` : ''} · 매매 호가 기준</p>
        <div class="m-chips" style="margin-top:8px">${mini('data-go="onepan"', '한판정리 열기', true)}</div>`,
    };
  }

  /* ═════ 랜드마크 시세 (PC [랜드마크] 탭과 같은 저장소 apt.land.v1) ═════
     · 위 칩으로 지역(전체·서울·경기·인천·광역시·기타)을 골라 그 지역 랜드마크만 봄 (고른 지역은 이 기기에 기억)
     · 줄마다 내 호가 + 최근 실거래(매매·전세 각 1건, 거래일). 매매는 직거래 빼고, 최근 5년 중 가장 높으면 "신고가"
     · 실거래는 보이는 줄만 읽고 6시간 동안 이 기기에 기억(apt.m.landTr) → 휴대폰이 느려지지 않게 */
  const LTKEY = 'apt.m.landTr', LT_TTL = 6 * 3600e3;
  const LREG = [['all', '전체'], ['seoul', '서울'], ['gg', '경기'], ['ic', '인천'], ['metro', '광역시'], ['etc', '기타']];
  const regOfCode = (c) => { const p = typeof RegFix !== 'undefined' && RegFix.sido2 ? RegFix.sido2(c) : String(c || '').slice(0, 2);   // 2026.12 광주 새 코드(12xxx)도 광역시로
    return p === '11' ? 'seoul' : p === '41' ? 'gg' : p === '28' ? 'ic' : ['26', '27', '29', '30', '31'].includes(p) ? 'metro' : 'etc'; };
  let hLand = [], landN = 6, lBusy = false; const lTried = new Set(), lNone = new Set();      // lNone: 거래가 없던 단지 (인터넷이 끊겨 비었을 수도 있어 저장하지 않고, 앱을 다시 열면 또 읽음)
  async function landLoad(list) {
    if (lBusy || !list.length) return; lBusy = true; draw();
    const cache = lsGet(LTKEY, {}), y = new Date().getFullYear();
    try {
      for (const x of list) {
        lTried.add(x.id);
        try {
          const tr = await Data.complexTrades(x.p.code, x.p.key, x.p.g, y - 5, y);
          const sale = tr.sale.filter(t => !t.direct), rent = tr.rent;
          const ls = sale[sale.length - 1] || null, lr = rent[rent.length - 1] || null;
          const prevMax = sale.slice(0, -1).reduce((m, t) => Math.max(m, t.price), 0);
          if (!ls && !lr) { lNone.add(x.id); delete cache[x.id]; continue; }
          lNone.delete(x.id);
          cache[x.id] = { t: Date.now(), s: ls ? [ls.d, ls.price] : null, r: lr ? [lr.d, lr.price] : null, hi: !!(ls && prevMax && ls.price > prevMax) ? 1 : 0 };
        } catch (e) { /* 이 단지는 건너뜀 */ }
      }
      const keep = Store.get('apt.land.v1', {}) || {};
      Object.keys(cache).forEach(k => { if (!keep[k]) delete cache[k]; });       // 랜드마크에서 뺀 단지는 정리
      lsPut(LTKEY, cache);
    } finally { lBusy = false; }
    draw();
  }
  function cLand() {
    const map = Store.get('apt.land.v1', {}) || {}, ids = Object.keys(map), G = CONFIG.GRADES || [], ym = M.thisYm();
    const goBtn = mini('data-goland', '랜드마크 호가 적기', true);
    if (!ids.length) return { body: `<p class="m-sub">랜드마크(대장 단지)를 PC [랜드마크] 탭에서 고르고 등급을 매기면, 여기서 대표 시세와 변화를 한눈에 봐요.</p><div class="m-chips" style="margin-top:8px">${mini('data-pcland', 'PC 랜드마크 탭')}</div>` };
    const cache = lsGet(LTKEY, {}), now = Date.now();
    const rank = (k) => { const i = G.findIndex(g => g.k === k); return i < 0 ? 99 : i; };
    const gOf = (k) => G.find(g => g.k === k) || { name: k || '-', color: '#888' };
    const priceOf = (x) => (x.q && x.q.s != null ? x.q.s : cache[x.id] && cache[x.id].s ? cache[x.id].s[1] : 0);      // 호가가 없으면 실거래로 줄 세움
    const L = ids.map(id => { const p = Kit.parseId(id), l = map[id], q = Kit.quote(l); return { id, p, l, q, chg: q && q.p && q.s != null && q.p.s != null ? q.s - q.p.s : null }; })
      .sort((a, b) => rank(a.l.grade) - rank(b.l.grade) || priceOf(b) - priceOf(a));
    const done = L.filter(x => x.l.quotes && x.l.quotes[ym] && x.l.quotes[ym].s != null).length;
    const rc = new Map(); L.forEach(x => { const r = regOfCode(x.p.code); rc.set(r, (rc.get(r) || 0) + 1); });
    let reg = Store.get('apt.m.landReg', 'all') || 'all'; if (reg !== 'all' && !rc.get(reg)) reg = 'all';
    const F = reg === 'all' ? L : L.filter(x => regOfCode(x.p.code) === reg);
    const cnt = G.map(g => [g, F.filter(x => x.l.grade === g.k).length]).filter(x => x[1]);
    const ups = F.filter(x => x.chg > 0).length, dns = F.filter(x => x.chg < 0).length;
    hLand = F.slice(0, landN);
    const stale = hLand.filter(x => !lTried.has(x.id) && (!cache[x.id] || now - cache[x.id].t > LT_TTL));
    if (stale.length && !lBusy) setTimeout(() => landLoad(stale), 300);
    const regChips = LREG.filter(([k]) => k === 'all' || rc.get(k)).map(([k, n]) => `<button type="button" class="m-chip${k === reg ? ' on' : ''}" data-lreg="${k}" style="white-space:nowrap">${n} ${k === 'all' ? L.length : rc.get(k)}</button>`).join('');
    const trLine = (kind, v, hi) => (v ? `<span class="m-sub" style="display:block;white-space:nowrap">${kind} <b style="color:var(--text)">${eok(v[1])}</b> ${md(v[0])}${hi ? ' <span class="m-up" style="font-size:11px">신고가</span>' : ''}</span>` : '');
    const right = (x) => {
      const c = cache[x.id] || (lNone.has(x.id) ? {} : null), hq = x.q && x.q.s != null;
      const hoga = hq ? `<span style="display:block"><span class="m-sub">호가</span> <b style="font-size:15px">${eok(x.q.s)}</b>${x.chg ? ` <span style="font-size:12px;color:${x.chg > 0 ? 'var(--up)' : 'var(--down)'}">${x.chg > 0 ? '▲' : '▼'}${+(Math.abs(x.chg) / 10000).toFixed(2)}억</span>` : ''}</span>` : '';
      const tr = c ? (c.s || c.r ? trLine('매매', c.s, c.hi) + trLine('전세', c.r) : '<span class="m-sub" style="display:block">최근 5년 거래 없음</span>')
        : `<span class="m-sub" style="display:block">${lBusy ? '실거래 읽는 중…' : '실거래 아직 안 읽음'}</span>`;
      return hoga + tr;
    };
    return {
      right: `<span class="m-sub">${ym % 100}월 입력 ${done}/${L.length}</span>`,
      body: `${rc.size > 1 ? `<div class="m-chips" style="margin:4px 0 6px;flex-wrap:nowrap;overflow-x:auto">${regChips}</div>` : ''}
        <div class="m-chips" style="margin:4px 0 6px">${cnt.map(([g, n]) => `<span class="m-chip" title="${esc(g.name)}" style="cursor:default;white-space:nowrap;border-color:${esc(g.color)};color:${esc(g.color)}">${esc(g.k)} ${n}곳</span>`).join('')}<span class="m-sub" style="align-self:center;white-space:nowrap">지난 기록보다 ▲${ups} ▼${dns}</span></div>
        <div class="m-list">${hLand.map((x, i) => `<button class="m-li" data-hland="${i}"><span class="m-grow"><span style="display:block;font-size:14px"><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${esc(gOf(x.l.grade).color)};margin-right:6px"></i>${esc(x.l.name || x.p.name)} <span class="m-sub">${x.p.g}㎡</span></span>
            <span class="m-sub">${esc(x.p.dong || '')}${x.q ? ` · ${ymTxt(x.q.ym)} 기록` : ''}</span></span>
            <span style="text-align:right;flex:none">${right(x)}</span></button>`).join('') || '<p class="m-empty">이 지역 랜드마크가 없어요.</p>'}</div>
        ${F.length > hLand.length ? `<div class="m-row" style="margin-top:6px"><span class="m-sub m-grow">외 ${F.length - hLand.length}곳</span>${mini('data-lmore', `${Math.min(10, F.length - hLand.length)}곳 더 보기`)}</div>` : ''}
        <div class="m-chips" style="margin-top:8px">${goBtn}${mini('data-lref', lBusy ? '읽는 중…' : '실거래 새로고침')}</div>`,
    };
  }

  /* ═════ 백업·동기화 상태 ═════ */
  let bkSeq = 0, bkBusy = false;
  function cBackup() {
    return { right: '<span class="m-sub" id="hBkLv"></span>', body: `<div id="hBkRows" class="m-list"><p class="m-sub">확인 중…</p></div>
      <div class="m-chips" style="margin-top:8px;flex-wrap:wrap">${mini('data-bknow', bkBusy ? '저장 중…' : '지금 백업', true)}${mini('data-sync', '동기화')}${mini('data-bkopen', '안전 보관 열기')}</div>` };
  }
  async function backupFill() {
    const seq = ++bkSeq, box = $('#hBkRows'); if (!box) return;
    try {
      const h = (typeof Safety !== 'undefined' && Safety.health) ? await Safety.health() : { level: 'off', label: '', items: [] };
      if (seq !== bkSeq || !$('#hBkRows')) return;
      const rows = (h.items || []).filter(x => x.key !== 'file').map(x => ({ name: x.name, level: x.level, text: x.text }));    // 휴대폰은 PC 폴더 백업이 없어서 뺌
      const c = Store.get('autosync.cfg', null);
      if (!c || (!c.last && !c.mode)) rows.push({ name: '기기 간 자동 동기화', level: 'off', text: '아직 연결하지 않았어요' });
      else if (c.on === 0) rows.push({ name: '기기 간 자동 동기화', level: 'warn', text: '꺼져 있어요' });
      else if (!c.last) rows.push({ name: '기기 간 자동 동기화', level: 'warn', text: '아직 동기화한 적이 없어요' });
      else { const dd = (Date.now() - c.last) / 864e5; rows.push({ name: '기기 간 자동 동기화', level: dd > 7 ? 'bad' : dd > 2 ? 'warn' : 'ok', text: `마지막 ${agoTxt(c.last)}` }); }
      const col = (l) => (l === 'ok' ? 'var(--ok)' : l === 'warn' ? 'var(--gold)' : l === 'bad' ? 'var(--up)' : 'var(--sub)');
      $('#hBkLv').innerHTML = h.label ? `<span style="color:${col(h.level)}">● ${esc(h.label)}</span>` : '';
      $('#hBkRows').innerHTML = rows.map(r => `<div class="m-row" style="padding:7px 0;border-bottom:1px solid var(--line);align-items:flex-start"><span style="color:${col(r.level)};font-size:10px;margin-top:5px">●</span><span class="m-grow"><span style="font-size:14px">${esc(r.name)}</span><br><span class="m-sub">${esc(r.text)}</span></span></div>`).join('') || '<p class="m-sub">확인할 곳이 없어요.</p>';
    } catch (e) { /* 무시 */ }
  }

  /* ═════ 조건별 거래 조회 · 신고가 경신 · 전고점 회복률 · 전저점 대비 상승률 분포 (예전 홈과 같은 계산·저장) ═════ */
  const PYG = [['59', 55, 65], ['74', 66, 79], ['84', 80, 89]];
  const qDef = () => ({ regs: [], from: ymAdd(thisYm(), -6), to: ymAdd(thisYm(), -1), lo: 0, hi: 0, iv: 1, g: 'all', kind: 'sale', nd: 1 });
  function qNorm(o) {
    const d = qDef(); o = o && typeof o === 'object' ? o : {};
    const rs = (Array.isArray(o.regs) ? o.regs : []).map(String).filter((c, i, a) => /^\d{5}$/.test(c) && a.indexOf(c) === i).slice(0, 3), now = thisYm();
    let from = +o.from || d.from, to = +o.to || d.to; const lo = Math.min(60, Math.max(0, Math.floor(+o.lo) || 0)); let hi = Math.min(60, Math.max(0, Math.floor(+o.hi) || 0));
    if (to > now) to = now; if (from > to) from = to; if (ymSpan(from, to) > 24) from = ymAdd(to, -23); if (hi && hi <= lo) hi = 0;
    return { regs: rs, from, to, lo, hi, iv: [1, 2, 3, 5, 10].includes(+o.iv) ? +o.iv : 1, g: ['all', '59', '74', '84'].includes(o.g) ? o.g : 'all', kind: o.kind === 'rent' ? 'rent' : 'sale', nd: o.nd === 0 ? 0 : 1 };
  }
  const rgNorm = (o) => { o = o && typeof o === 'object' ? o : {}; return { code: /^\d{5}$/.test(String(o.code || '')) ? String(o.code) : '', g: ['all', '59', '74', '84'].includes(o.g) ? o.g : '84', days: [30, 90, 180].includes(+o.days) ? +o.days : 30 }; };
  const Q = () => qNorm(A().q), RG = () => rgNorm(A().rg);
  const qSig = (q) => [q.regs.join(','), q.from, q.to, q.g, q.kind, q.nd].join('|');
  const rgSig = () => { const r = RG(); return `${r.code}|${r.g}|${r.days}`; };
  let qBusy = false, qMsg = '', rgBusy = false, rgMsg = '', rgMore = false;
  async function qRun() {
    const q = Q(); if (!q.regs.length || qBusy) return; qBusy = true; qMsg = ''; draw();
    try {
      const y0 = Math.floor(q.from / 100), y1 = Math.floor(q.to / 100), gr = q.g === 'all' ? null : PYG.find(p => p[0] === q.g), cnt = new Map();
      for (const code of q.regs) {
        const data = await Data.loadYears(code, y0, y1);
        Data.eachTrade(data[q.kind], null, (key, t) => {
          const ym = Math.floor(t.d / 100); if (ym < q.from || ym > q.to) return;
          if (q.nd && t.direct) return; if (gr && (t.g < gr[1] || t.g > gr[2])) return;
          const b = Math.min(60, Math.floor(t.price / 10000)); let o = cnt.get(b); if (!o) cnt.set(b, o = [b, 0, 0, Infinity, 0]);
          o[1]++; o[2] += t.price; if (t.price < o[3]) o[3] = t.price; if (t.price > o[4]) o[4] = t.price;
        });
      }
      lsPut(QKEY, { v: 4, sig: qSig(q), t: Date.now(), res: { bands: [...cnt.values()].sort((x, y) => x[0] - y[0]) } });
    } catch (e) { qMsg = '불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.'; }
    qBusy = false; draw();
  }
  function qGroup(r, q) {
    const base = q.lo || 0, top = q.hi ? 0 : base + 20, src = r.bands.filter(x => x[0] >= base && (!q.hi || x[0] < q.hi));
    const run = (iv) => { const tq = top ? base + Math.ceil((top - base) / iv) * iv : 0, m = new Map();
      src.forEach(([b, n]) => { let s = base + Math.floor((b - base) / iv) * iv; if (tq && s >= tq) s = tq; const o = m.get(s) || m.set(s, { s, n: 0 }).get(s); o.n += n; });
      return { tq, rows: [...m.values()].sort((a, b) => a.s - b.s) }; };
    let iv = q.iv, g = run(iv); for (const x of [1, 2, 3, 5, 10, 20].filter(v => v >= q.iv)) { iv = x; g = run(x); if (g.rows.length <= 10) break; }
    const lab = (o) => { if (g.tq && o.s === g.tq) return `${g.tq}억 이상`; const e = Math.min(o.s + iv, q.hi || 1e9); return iv === 1 ? (o.s === 0 ? '1억 미만' : `${o.s}억대`) : o.s === 0 ? `${e}억 미만` : `${o.s}~${e}억`; };
    let n = 0, sum = 0, mn = Infinity, mx = 0; src.forEach(x => { n += x[1]; sum += x[2]; if (x[3] < mn) mn = x[3]; if (x[4] > mx) mx = x[4]; });
    return { rows: g.rows.map(o => [lab(o), o.n, !!(g.tq && o.s === g.tq)]), n, avg: n ? Math.round(sum / n) : 0, mn: n ? mn : 0, mx, iv };
  }
  const bars = (rows, attr) => { const mx = Math.max(1, ...rows.map(r => r[1])); return rows.map(([lb, n, k]) => `<${attr ? `button type="button" ${attr}="${k}"` : 'div'} class="m-row" style="width:100%;gap:8px;padding:4px 0;background:none;border:0;color:inherit;font-size:12px;text-align:left${attr ? ';cursor:pointer' : ''}"><span style="width:118px;flex:none">${esc(lb)}</span><span class="m-grow" style="height:10px;border-radius:5px;background:var(--line2);overflow:hidden"><span style="display:block;height:100%;width:${Math.max(2, Math.round(n / mx * 100))}%;background:var(--acc)"></span></span><b style="width:52px;text-align:right">${n.toLocaleString()}</b></${attr ? 'button' : 'div'}>`).join(''); };
  function cQry() {
    const q = Q(); regsOnce();
    if (!q.regs.length) return { right: mini('data-qedit', '조건'), body: `<p class="m-sub">지역·기간·평형을 정하면 그 기간 거래가 억대별로 몇 건인지 보여 드려요.</p><div class="m-chips" style="margin-top:8px">${mini('data-qedit', '조건 정하기', true)}</div>` };
    const sum = `${q.regs.map(regName).join('·')} · ${ymTxt(q.from)}~${ymTxt(q.to)} · ${q.g === 'all' ? '평형 전체' : q.g + '㎡'} · ${q.kind === 'rent' ? '전세' : '매매'}`;
    const c = lsGet(QKEY, null), ok = c && c.v === 4 && c.sig === qSig(q) ? c : null, last = ymAdd(thisYm(), -1);
    const pnow = q.to === last ? [1, 3, 6, 12].find(n => q.from === ymAdd(last, -(n - 1))) : 0;
    const per = seg('data-qp', pnow || '', [[1, '지난달'], [3, '3개월'], [6, '6개월'], [12, '1년']]);
    const head = `<p class="m-sub" style="margin:2px 0 0">${esc(sum)}</p>${per}`;
    if (qBusy) return { right: mini('data-qedit', '조건'), body: `${head}<p class="m-sub">실거래 파일을 읽는 중이에요…</p>` };
    if (!ok) return { right: mini('data-qedit', '조건'), body: `${head}${qMsg ? `<p class="m-sub">${qMsg}</p>` : ''}<div class="m-chips" style="margin-top:8px">${mini('data-qrun', '조회', true)}</div>` };
    const g = qGroup(ok.res, q);
    return { right: mini('data-qedit', '조건'), body: `${head}${g.n ? `<p style="margin:10px 0 4px">총 <b>${g.n.toLocaleString()}건</b> · 평균 <b>${eok(g.avg)}</b> <span class="m-sub">(${eok(g.mn)}~${eok(g.mx)})</span></p>${bars(g.rows)}` : '<p class="m-sub">이 조건에는 거래가 없어요.</p>'}
      ${seg('data-qiv', q.iv, [1, 2, 3, 5, 10].map(v => [v, v + '억']))}<div class="m-row" style="margin-top:8px"><span class="m-sub m-grow">${agoTxt(ok.t)} 조회</span>${mini('data-qrun', '다시 조회')}</div>` };
  }
  async function openQ() {
    const list = await regs(), q = Q(), sidos = [...new Set(list.map(r => r[1]))];
    const body = M.sheet(`<div class="cx-head"><div class="cx-name">조건 정하기</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      <p class="m-label" style="margin-top:10px">지역 (최대 3곳)</p><div id="qR"></div>
      <div class="m-row"><select class="m-input" id="qSi" style="flex:1">${sidos.map(s => `<option>${esc(s)}</option>`).join('')}</select><select class="m-input" id="qSg" style="flex:1.3"></select><button class="m-btn" data-radd>추가</button></div>
      <p class="m-label" style="margin-top:12px">기간 (최대 24개월)</p><div class="m-row"><input class="m-input" type="month" id="qF" value="${ymIn(q.from)}"><span class="m-sub">~</span><input class="m-input" type="month" id="qT" value="${ymIn(q.to)}"></div>
      <p class="m-label" style="margin-top:12px">평형 (전용면적)</p><div id="qG"></div><p class="m-label" style="margin-top:12px">종류</p><div id="qK"></div>
      <label class="m-row" style="margin:12px 0"><input type="checkbox" id="qD"${q.nd ? ' checked' : ''}> 직거래 제외</label>
      <button class="m-btn pri block" data-qgo>저장하고 조회</button>`);
    const fillSg = () => { $('#qSg', body).innerHTML = list.filter(r => r[1] === $('#qSi', body).value).map(r => `<option value="${r[0]}">${esc(r[2])}</option>`).join(''); };
    const cur0 = q.regs[0] ? regBy.get(q.regs[0]) : null; if (cur0) $('#qSi', body).value = cur0[1]; fillSg(); if (cur0) $('#qSg', body).value = cur0[0];
    const drawQ = () => {
      $('#qR', body).innerHTML = q.regs.map(c => `<div class="m-row" style="padding:6px 0"><span class="m-grow">${esc(regName(c))}</span><button class="m-icon" data-rrm="${c}" aria-label="빼기">${I.close}</button></div>`).join('') || '<p class="m-sub">아직 없어요. 아래에서 골라 [추가]를 눌러 주세요.</p>';
      $('#qG', body).innerHTML = seg('data-qg', q.g, [['all', '전체'], ['59', '59㎡'], ['74', '74㎡'], ['84', '84㎡']]);
      $('#qK', body).innerHTML = seg('data-qk', q.kind, [['sale', '매매'], ['rent', '전세']]);
    };
    drawQ();
    body.addEventListener('change', (e) => { if (e.target.id === 'qSi') fillSg(); });
    body.addEventListener('click', (e) => {
      const g = e.target.closest('[data-qg]'); if (g) { q.g = g.dataset.qg; return drawQ(); }
      const k = e.target.closest('[data-qk]'); if (k) { q.kind = k.dataset.qk; return drawQ(); }
      const rm = e.target.closest('[data-rrm]'); if (rm) { q.regs = q.regs.filter(c => c !== rm.dataset.rrm); return drawQ(); }
      if (e.target.closest('[data-radd]')) { const c = $('#qSg', body).value; if (!c || q.regs.includes(c)) return; if (q.regs.length >= 3) return toast('지역은 3곳까지예요. 하나를 먼저 빼 주세요'); q.regs.push(c); return drawQ(); }
      if (e.target.closest('[data-qgo]')) {
        if (!q.regs.length) return toast('지역을 하나 이상 추가해 주세요');
        let from = inYm($('#qF', body).value), to = inYm($('#qT', body).value); if (!from || !to) return toast('기간을 골라 주세요');
        if (from > to) { const x = from; from = to; to = x; }
        setA({ q: qNorm(Object.assign({}, A().q || {}, { regs: q.regs, from, to, g: q.g, kind: q.kind, nd: $('#qD', body).checked ? 1 : 0 })) });
        M.close(); setTimeout(qRun, 50);
      }
    });
  }
  const rgCache = new Map();
  function rgSeries(code, g) {
    const k = code + '|' + g;
    if (!rgCache.has(k)) rgCache.set(k, (async () => {
      const data = await Data.loadYears(code, Math.floor(CONFIG.PEAK_FROM / 10000), new Date().getFullYear()), m = new Map();
      Data.eachTrade(data.sale, null, (key, t) => {
        if (t.direct || t.d < CONFIG.PEAK_FROM) return;
        const gp = PYG.find(p => t.g >= p[1] && t.g <= p[2]); if (!gp || (g !== 'all' && gp[0] !== g)) return;
        const id = key + '#' + gp[0]; let s = m.get(id); if (!s) m.set(id, s = { k: key, g: gp[0], t: [] });
        s.t.push([t.d, t.price, t.floor]);
      });
      const out = [...m.values()]; out.forEach(s => s.t.sort((a, b) => a[0] - b[0] || a[1] - b[1])); return out;
    })().catch(e => { rgCache.delete(k); throw e; }));
    return rgCache.get(k);
  }
  const RCL = ['전고점 이상 (돌파)', '전고점의 95~100%', '전고점의 90~95%', '전고점의 80~90%', '전고점의 80% 미만'], RSL = ['0~10%', '10~20%', '20~30%', '30~50%', '50% 이상', '전저점 없음'];
  async function rgRun() {
    const r = RG(); if (!r.code || rgBusy) return; rgBusy = true; rgMsg = ''; draw();
    try {
      const ser = await rgSeries(r.code, r.g), now = Date.now(), cut = ymdOf(new Date(now - r.days * 864e5)), yAgo = ymdOf(new Date(now - 365 * 864e5));
      const hi = [], rcL = [[], [], [], [], []], rsL = [[], [], [], [], [], []], ups = []; let few = 0, old = 0;
      for (const s of ser) {
        if (s.t.length < 3) { few++; continue; }
        const arr = s.t.map(x => ({ d: x[0], price: x[1], floor: x[2] })), lastT = arr[arr.length - 1], pt = Data.peakTrough(arr), pk = pt.peak, tr = pt.trough;
        let top = null; for (const x of arr) if (!top || x.price >= top.price) top = x;
        if (top && top.d >= cut) { let pv = 0; for (const x of arr) if (x.d < top.d && x.price > pv) pv = x.price; if (pv && top.price > pv) hi.push([s.k, s.g, top.price, pv, top.d, top.floor]); }
        if (!pk || lastT.d < yAgo) { old++; continue; }
        const last = { d: lastT.d, price: pt.recent.price }, ratio = last.price / pk.price, bi = ratio >= 1 ? 0 : ratio >= 0.95 ? 1 : ratio >= 0.9 ? 2 : ratio >= 0.8 ? 3 : 4;
        rcL[bi].push([s.k, s.g, last.price, pk.price, (ratio - 1) * 100, last.d]);
        if (!tr) rsL[5].push([s.k, s.g, last.price, 0, null, last.d]);
        else { const up = (last.price / tr.price - 1) * 100, ri = up < 10 ? 0 : up < 20 ? 1 : up < 30 ? 2 : up < 50 ? 3 : 4; ups.push(up); rsL[ri].push([s.k, s.g, last.price, tr.price, up, last.d]); }
      }
      hi.sort((a, b) => b[2] / b[3] - a[2] / a[3]);
      const cap = (L, f) => L.map(l => l.slice().sort(f).slice(0, 40)), med = ups.length ? ups.slice().sort((a, b) => a - b)[Math.floor(ups.length / 2)] : null;
      lsPut(RKEY, { sig: rgSig(), t: Date.now(), hi: { n: hi.length, l: hi.slice(0, 40) }, rc: { b: rcL.map(l => l.length), l: cap(rcL, (a, b) => (a[4] - b[4]) || (b[5] - a[5])), few, old },
        rs: { b: rsL.map(l => l.length), l: cap(rsL, (a, b) => (b[4] == null ? 0 : b[4]) - (a[4] == null ? 0 : a[4]) || (b[5] - a[5])), med } });
    } catch (e) { rgMsg = '불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.'; }
    rgBusy = false; draw();
  }
  function rgCard(intro, render) {
    const r = RG(); regsOnce();
    if (!r.code) return { right: mini('data-rgedit', '지역'), body: `<p class="m-sub">${intro}</p><div class="m-chips" style="margin-top:8px">${mini('data-rgedit', '지역 정하기', true)}</div>` };
    const sub = `<p class="m-sub" style="margin:2px 0 0">${esc(regName(r.code))} · ${r.g === 'all' ? '평형 전체' : r.g + '㎡'}</p>`, c = lsGet(RKEY, null), ok = c && c.sig === rgSig() ? c : null;
    if (rgBusy) return { right: mini('data-rgedit', '지역'), body: `${sub}<p class="m-sub">실거래 파일을 읽는 중이에요…</p>` };
    if (!ok) return { right: mini('data-rgedit', '지역'), body: `${sub}${rgMsg ? `<p class="m-sub">${rgMsg}</p>` : ''}<div class="m-chips" style="margin-top:8px">${mini('data-rgrun', '조회', true)}</div><p class="m-sub" style="margin:6px 0 0">신고가·회복률·상승률 세 카드가 함께 갱신돼요.</p>` };
    return { right: mini('data-rgedit', '지역'), body: sub + render(ok) + `<div class="m-row" style="margin-top:8px"><span class="m-sub m-grow">${agoTxt(ok.t)} 조회</span>${mini('data-rgrun', '다시 조회')}</div>` };
  }
  const cxRow = (x, i, attr, sub) => { const p = Data.parseKey(x[0]); return `<button type="button" class="m-li" ${attr}="${i}"><span class="m-grow"><span style="display:block;font-size:14px">${esc(p.name)} <span class="m-sub">${x[1]}㎡ · ${esc(p.dong)}</span></span><span class="m-sub">${sub}</span></span><span class="m-sub">›</span></button>`; };
  const cHinew = () => rgCard('지역과 평형을 정하면 최근 새 최고가를 쓴 단지를 찾아 드려요.', (c) => {
    const r = RG(), L = c.hi.l, show = rgMore ? 12 : 3;
    return seg('data-rgdays', r.days, [[30, '30일'], [90, '90일'], [180, '180일']]) + `<p style="margin:10px 0 4px">최근 ${r.days}일 새 최고가 <b>${c.hi.n}곳</b></p>` +
      (L.length ? `<div class="m-list">${L.slice(0, show).map((x, i) => cxRow(x, i, 'data-rghi', `<b style="color:var(--text)">${eok(x[2])}</b> (이전 ${eok(x[3])} <span class="m-up">+${((x[2] / x[3] - 1) * 100).toFixed(1)}%</span>) · ${md(x[4])}${x[5] ? ` · ${x[5]}층` : ''}`)).join('')}</div>${L.length > 3 ? `<div class="m-chips" style="margin-top:6px">${mini('data-rgmore', rgMore ? '접기' : '더 보기')}</div>` : ''}` : '<p class="m-sub">이 기간에는 새 최고가가 없어요.</p>');
  });
  const cRcov = () => rgCard('지역과 평형을 정하면 단지들이 전고점의 몇 %까지 회복했는지 보여 드려요.', (c) => {
    const b = c.rc.b, tot = b.reduce((a, x) => a + x, 0); if (!tot) return '<p class="m-sub">최근 1년 거래가 있는 단지·평형이 없어요.</p>';
    const rec = b[0] + b[1], pct = Math.round(rec / tot * 100);
    return `<div class="m-row" style="gap:14px;margin:10px 0">${ring(78, pct, pct + '%')}<p style="margin:0"><b>${tot}곳</b> 중 <b>${rec}곳</b>이 전고점의 95% 이상으로 회복했어요</p></div>${bars(b.map((n, i) => [RCL[i], n, 'rc:' + i]), 'data-rgb')}<p class="m-sub" style="margin:6px 0 0">막대를 누르면 단지 목록이 열려요.</p>`;
  });
  const cRdist = () => rgCard('지역과 평형을 정하면 단지들이 전저점에서 얼마나 올랐는지 구간별로 보여 드려요.', (c) => {
    const b = c.rs.b, tot = b.reduce((a, x) => a + x, 0); if (!tot) return '<p class="m-sub">최근 1년 거래가 있는 단지·평형이 없어요.</p>';
    return `<p style="margin:10px 0 4px"><b>${tot}곳</b>${c.rs.med != null ? ` <span class="m-sub">· 중간값 +${c.rs.med.toFixed(1)}%</span>` : ''}</p>${bars(b.map((n, i) => [RSL[i], n, 'rs:' + i]), 'data-rgb')}<p class="m-sub" style="margin:6px 0 0">막대를 누르면 단지 목록이 열려요.</p>`;
  });
  function openBucket(kind, i) {
    const c = lsGet(RKEY, null), r = RG(); if (!c) return;
    const D = kind === 'rc' ? c.rc : c.rs, L = (D.l && D.l[i]) || [], nm = (kind === 'rc' ? RCL : RSL)[i];
    const body = M.sheet(`<div class="cx-head"><div><div class="cx-name">${esc(nm)}</div><div class="m-sub">${esc(regName(r.code))} · ${D.b[i]}곳${D.b[i] > L.length ? ` · 위쪽 ${L.length}곳` : ''}</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      <div class="m-list">${L.map((x, j) => cxRow(x, j, 'data-bx', kind === 'rc' ? `최근 ${eok(x[2])} / 전고점 ${eok(x[3])} (${sgn(x[4])})` : x[4] == null ? `최근 ${eok(x[2])}` : `최근 ${eok(x[2])} / 전저점 ${eok(x[3])} (${sgn(x[4])})`)).join('') || '<p class="m-empty">없어요.</p>'}</div>`);
    body.addEventListener('click', (e) => { const b = e.target.closest('[data-bx]'); if (b && L[+b.dataset.bx]) M.openComplex(cxOf(r.code, L[+b.dataset.bx][0]), { replace: true }); });
  }
  async function openRg() {
    const list = await regs(), r = RG(), sidos = [...new Set(list.map(x => x[1]))];
    const body = M.sheet(`<div class="cx-head"><div class="cx-name">지역·평형 정하기</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      <p class="m-sub">신고가 · 회복률 · 상승률 분포 카드가 같은 지역·평형을 써요.</p>
      <div class="m-row" style="margin-top:10px"><select class="m-input" id="rSi" style="flex:1">${sidos.map(s => `<option>${esc(s)}</option>`).join('')}</select><select class="m-input" id="rSg" style="flex:1.3"></select></div>
      <p class="m-label" style="margin-top:12px">평형</p><div id="rG"></div><button class="m-btn pri block" style="margin-top:14px" data-rgsave>저장하고 조회</button>`);
    const fillSg = () => { $('#rSg', body).innerHTML = list.filter(x => x[1] === $('#rSi', body).value).map(x => `<option value="${x[0]}"${x[0] === r.code ? ' selected' : ''}>${esc(x[2])}</option>`).join(''); };
    const cur = r.code ? regBy.get(r.code) : null; if (cur) $('#rSi', body).value = cur[1]; fillSg();
    const drawG = () => { $('#rG', body).innerHTML = seg('data-rgg', r.g, [['59', '59㎡'], ['74', '74㎡'], ['84', '84㎡'], ['all', '전체']]); };
    drawG();
    body.addEventListener('change', (e) => { if (e.target.id === 'rSi') fillSg(); });
    body.addEventListener('click', (e) => {
      const g = e.target.closest('[data-rgg]'); if (g) { r.g = g.dataset.rgg; return drawG(); }
      if (e.target.closest('[data-rgsave]')) { const c = $('#rSg', body).value; if (!c) return; setA({ rg: rgNorm({ code: c, g: r.g, days: r.days }) }); rgMore = false; M.close(); setTimeout(rgRun, 50); }
    });
  }

  /* ═════ 빠른 메모 · 오늘 할 일 · 오늘의 부동산 용어 · 이번 주 일정표 ═════ */
  let memoMore = false, termShift = 0, wkOff = 0;
  const notes = () => (Array.isArray(A().notes) ? A().notes : []).filter(n => n && n.x);
  const todos = () => (Array.isArray(A().todos) ? A().todos : []).filter(t => t && t.t);
  const events = () => (Array.isArray(A().events) ? A().events : []).filter(e => e && +e.d && e.title);
  function cMemo() {
    const n = notes(), L = memoMore ? n : n.slice(0, 3);
    return { right: `<span class="m-sub">${n.length}개</span>`, body: `<div class="m-row" style="margin-top:6px"><input class="m-input" id="hMemo" maxlength="80" placeholder="한 줄 메모 (예: 반포 래미안 주차 불편)" autocomplete="off" enterkeyhint="done"><button class="m-btn pri" data-memoadd>저장</button></div>
      ${L.length ? L.map(x => { const d = new Date(x.t); return `<div class="m-row" style="padding:8px 0;border-bottom:1px solid var(--line);align-items:flex-start"><span class="m-sub" style="width:38px;flex:none">${d.getMonth() + 1}.${d.getDate()}</span><span class="m-grow" style="font-size:14px">${esc(x.x)}</span><button class="m-icon" style="width:32px;height:32px" data-memorm="${x.t}" aria-label="지우기">${I.close}</button></div>`; }).join('') : '<p class="m-sub">임장하다 떠오른 생각을 바로 적어 두세요.</p>'}
      ${n.length > 3 ? `<div class="m-chips" style="margin-top:6px">${mini('data-memomore', memoMore ? '접기' : `더 보기 (${n.length - 3})`)}</div>` : ''}` };
  }
  function cTodo() {
    const t = todos(), left = t.filter(x => !x.done).length, ord = t.filter(x => !x.done).concat(t.filter(x => x.done));
    return { right: `<span class="m-sub">${t.length ? `${left}개 남음` : ''}</span>`, body: `<div class="m-row" style="margin-top:6px"><input class="m-input" id="hTodo" maxlength="60" placeholder="할 일 (예: 등기부 떼어 보기)" autocomplete="off" enterkeyhint="done"><button class="m-btn pri" data-tdadd>추가</button></div>
      ${ord.map(x => `<div class="m-row" style="padding:6px 0;border-bottom:1px solid var(--line)"><label class="m-row m-grow" style="min-height:36px${x.done ? ';opacity:.5;text-decoration:line-through' : ''}"><input type="checkbox" data-td="${esc(x.id)}"${x.done ? ' checked' : ''} style="width:20px;height:20px"><span style="font-size:14px">${esc(x.t)}</span></label><button class="m-icon" style="width:32px;height:32px" data-tdrm="${esc(x.id)}" aria-label="지우기">${I.close}</button></div>`).join('') || '<p class="m-sub">할 일을 적고 체크해 보세요.</p>'}
      ${t.some(x => x.done) ? `<div class="m-chips" style="margin-top:6px">${mini('data-tdclear', '완료한 것 지우기')}</div>` : ''}` };
  }
  const TERMS = [
    ['갭투자', '집값(매매가)에서 세입자 전세보증금을 뺀 차액만 내 돈으로 내고 집을 사는 방법이에요.', '전세가가 매매가에 가까울수록 내 돈이 적게 들지만, 집값이 떨어지면 위험도 커져요.'],
    ['전세가율', '매매가 대비 전세가의 비율이에요. 전세가 ÷ 매매가로 계산해요.', '높을수록 갭(내 돈)이 작아요. 너무 높으면 보증금을 못 돌려줄 위험이 커져요.'],
    ['역전세', '전세 시세가 내려가서, 새 보증금이 기존 세입자에게 돌려줄 보증금보다 적은 상황이에요.', '모자란 차액은 집주인이 마련해야 해서 갭투자의 대표적인 위험이에요.'],
    ['LTV', '집값 대비 대출 비율이에요. 집값이 5억이고 LTV가 60%면 최대 3억까지 빌릴 수 있다는 뜻이에요.', '실제 한도는 규제와 지역에 따라 달라져요. 은행에서 꼭 확인하세요.'],
    ['DSR', '내 연 소득 대비, 모든 대출의 1년 치 원금·이자 합계 비율이에요.', '대출이 여러 개면 전부 더해서 따져요.'],
    ['전용면적', '현관문 안쪽에서 실제로 우리 집으로 쓰는 면적이에요.', '이 앱의 "84㎡"도 전용면적이에요.'],
    ['공급면적', '전용면적에 계단·복도 같은 공용 공간을 더한 면적이에요.', '"34평형"이라고 하면 보통 공급면적 기준이에요.'],
    ['실거래가', '실제로 사고판 가격이에요. 거래 후 신고된 것을 국토부가 공개해요.', '호가(부르는 값)와 다를 수 있어서 둘을 같이 봐야 해요.'],
    ['호가', '집주인이나 중개사가 "이 가격에 팔겠다"고 부르는 희망 가격이에요.', '호가가 실거래보다 낮으면 급매일 수도 있어요.'],
    ['급매', '시세보다 싸게 빨리 팔려고 내놓은 매물이에요.', '이유를 확인하고 실거래가와 비교해서 판단하세요.'],
    ['신고가', '그 단지·평형에서 지금까지 가장 높게 거래된 가격이에요.', '신고가가 연달아 나오면 분위기가 뜨겁다는 신호로 볼 수 있어요.'],
    ['전고점 · 전저점', '전고점은 예전에 거래된 가장 높은 가격, 전저점은 가장 낮은 가격이에요.', '지금 가격의 위치를 가늠하는 기준이에요.'],
    ['대장 단지', '그 지역에서 가격을 이끄는 대표 단지예요.', '대장 단지가 먼저 오르면 주변 단지가 뒤따르는 경우가 많아요.'],
    ['임장', '현장에 직접 가서 집과 동네를 둘러보며 조사하는 일이에요.', '교통·학교·소음·경사·주차를 직접 걸어 보면서 확인해요.'],
    ['등기부등본', '부동산의 소유자와 권리관계(대출, 압류 등)가 적힌 공식 문서예요.', '계약 전과 잔금 날에 꼭 확인하세요.'],
    ['근저당', '대출을 받을 때 집을 담보로 잡히는 권리예요.', '근저당이 많은 집은 세입자 보증금 순위가 밀릴 수 있어요.'],
    ['확정일자', '임대차 계약서에 "이 날짜에 계약했다"는 도장을 받는 거예요.', '경매로 넘어갈 때 보증금을 돌려받는 순위가 정해져요.'],
    ['대항력', '집주인이 바뀌어도 세입자가 계속 살 수 있는 권리예요.', '전입신고를 하고 실제로 살기 시작해야 생겨요.'],
    ['재건축', '낡은 아파트를 허물고 그 자리에 새 아파트를 짓는 사업이에요.', '기대가 가격에 붙기도 하지만 시간이 오래 걸려요.'],
    ['재개발', '낡은 동네 전체를 새로 정비하는 사업이에요.', '재건축이 "단지"라면 재개발은 "동네 단위"예요.'],
    ['용적률', '땅 넓이 대비 건물 전체 바닥면적의 비율이에요.', '용적률이 낮은 오래된 단지가 재건축 때 유리하다고 봐요.'],
    ['입주물량', '앞으로 새로 입주하는 아파트의 수예요.', '입주가 몰리면 전세와 매매가 약해질 수 있어요.'],
    ['초품아', '단지 바로 옆에 초등학교가 있는 아파트예요.', '가격 방어가 잘 되는 경우가 많아요.'],
    ['역세권', '지하철역에서 걸어서 가까운 지역이에요.', '직접 걸어서 시간을 재 보세요.'],
    ['특약', '계약서에 일반 조건 말고 따로 적어 넣는 약속이에요.', '말로만 한 약속은 증거가 없어요. 꼭 계약서에 적으세요.'],
  ];
  function cTerm() {
    const n = TERMS.length, day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5), i = ((day + termShift) % n + n) % n, x = TERMS[i];
    return { right: `<span class="m-sub">${i + 1} / ${n}</span>`, body: `<p style="margin:6px 0 2px;font-size:19px;font-weight:700">${esc(x[0])}</p><p style="margin:0;font-size:14px">${esc(x[1])}</p><p class="m-sub" style="margin:6px 0 0">💡 ${esc(x[2])}</p><div class="m-chips" style="margin-top:8px">${mini('data-termnext', '다른 용어 보기')}</div>` };
  }
  const EVK = [['imjang', '임장'], ['pay', '계약·납부'], ['loan', '대출·전세'], ['etc', '기타']];
  const kName = (k) => (EVK.find(x => x[0] === k) || EVK[3])[1];
  const evSort = (a, b) => a.d - b.d || (a.tm || '99').localeCompare(b.tm || '99');
  function cWeek() {
    const now = new Date(), mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + wkOff * 7), td = ymdOf(now), E = events();
    const days = [0, 1, 2, 3, 4, 5, 6].map(i => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)), D = '일월화수목금토';
    const title = wkOff === 0 ? '이번 주 일정표' : wkOff === 1 ? '다음 주 일정표' : wkOff === -1 ? '지난주 일정표' : `${days[0].getMonth() + 1}/${days[0].getDate()} 주 일정표`;
    const rows = days.map(dt => {
      const n = ymdOf(dt), ev = E.filter(e => e.d === n).sort(evSort);
      return `<div class="m-row" style="padding:7px 0;border-bottom:1px solid var(--line);align-items:flex-start${n === td ? ';background:var(--acc-soft);margin:0 -8px;padding-left:8px;padding-right:8px;border-radius:8px' : ''}"><span style="width:64px;flex:none;white-space:nowrap"><b style="font-size:13px">${D[dt.getDay()]}</b> <span class="m-sub">${dt.getMonth() + 1}/${dt.getDate()}</span></span>
        <span class="m-grow">${ev.length ? ev.map(e => `<span class="m-row" style="gap:6px"><input type="checkbox" data-evdone="${esc(e.id)}"${e.done ? ' checked' : ''} aria-label="완료" style="width:18px;height:18px"><button class="m-li" style="padding:4px 0;border:0${e.done ? ';opacity:.5;text-decoration:line-through' : ''}" data-ev="${esc(e.id)}"><span class="m-grow" style="font-size:13px">${e.tm ? esc(e.tm) + ' ' : ''}${esc(e.title)} <span class="m-sub">${esc(kName(e.k))}${e.cx ? ' · ' + esc(e.cx.name) : ''}</span></span></button></span>`).join('') : '<span class="m-sub">—</span>'}</span></div>`;
    }).join('');
    return { title, right: `<span class="m-sub">${E.filter(e => e.d >= ymdOf(days[0]) && e.d <= ymdOf(days[6])).length}건</span>`, body: `${seg('data-wknav', wkOff === 0 ? 0 : '', [[-1, '◀ 이전'], [0, '이번 주'], [1, '다음 ▶']])}<div style="margin-top:6px">${rows}</div><div class="m-chips" style="margin-top:8px">${mini('data-evadd', '＋ 일정 추가', true)}</div>` };
  }
  function openEvent(id) {
    const E = events(), old = id ? E.find(e => e.id === id) : null, d0 = old ? old.d : ymdOf(new Date());
    const dv = `${Math.floor(d0 / 10000)}-${String(Math.floor(d0 / 100) % 100).padStart(2, '0')}-${String(d0 % 100).padStart(2, '0')}`;
    const body = M.sheet(`<div class="cx-head"><div class="cx-name">${old ? '일정 고치기' : '일정 추가'}</div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      <div class="m-stack" style="margin-top:10px"><div class="m-row"><label class="m-grow"><span class="m-label">날짜</span><input class="m-input" type="date" id="eD" value="${dv}"></label><label style="width:120px"><span class="m-label">시간</span><input class="m-input" type="time" id="eT" value="${old ? esc(old.tm || '') : ''}"></label></div>
      <label><span class="m-label">종류</span><select class="m-input" id="eK">${EVK.map(([v, t]) => `<option value="${v}"${v === (old ? old.k : 'imjang') ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label><span class="m-label">제목</span><input class="m-input" id="eN" maxlength="30" placeholder="예) 평촌 임장" value="${old ? esc(old.title) : ''}"></label>
      <label><span class="m-label">메모 (선택)</span><input class="m-input" id="eM" maxlength="60" value="${old ? esc(old.memo || '') : ''}"></label>
      ${old && old.cx ? `<p class="m-sub" style="margin:0">연결한 단지: ${esc(old.cx.name)}</p>` : ''}
      <button class="m-btn pri block" data-evsave>저장</button>${old ? '<button class="m-btn block" data-evdel>삭제</button>' : ''}</div>`);
    body.addEventListener('click', (e) => {
      if (e.target.closest('[data-evdel]')) { if (!confirm('이 일정을 지울까요?')) return; setA({ events: events().filter(x => x.id !== id) }); M.close(); draw(); return; }
      if (e.target.closest('[data-evsave]')) {
        const d = +String($('#eD', body).value || '').replace(/-/g, ''), title = $('#eN', body).value.trim();
        if (!d) return toast('날짜를 골라 주세요'); if (!title) return toast('제목을 적어 주세요');
        const rec = { id: old ? old.id : uid(), d, tm: $('#eT', body).value || '', k: $('#eK', body).value, title, memo: $('#eM', body).value.trim(), cx: old ? old.cx || null : null, done: old ? !!old.done : false };
        let L = old ? events().map(x => (x.id === old.id ? rec : x)) : [...events(), rec];
        if (L.length > 300) L = L.sort(evSort).slice(-300);
        setA({ events: L }); M.close(); draw();
      }
    });
  }

  /* ═════ 카드 그리기 ═════ */
  const RENDER = { fresh: cFresh, hoga: cHoga, hero: cHero, watch: cWatch, onepan: cOnepan, backup: cBackup, land: cLand, oneline: cOneline, rise: cRise, recent: cRecent, graph: cGraph,
    qry: cQry, hinew: cHinew, rcov: cRcov, rdist: cRdist, memo: cMemo, todo: cTodo, term: cTerm, week: cWeek };
  let root = null;
  function cardHtml(id, d) {
    let c; try { c = RENDER[id](d) || {}; } catch (e) { console.error(id, e); c = { body: `<p class="m-sub">이 카드를 그리지 못했어요. (${esc(e.message || e)})</p>` }; }
    return `<section class="m-card${c.hero ? ' hero' : ''}" data-card="${id}"><div class="m-card-head"><h2>${c.title || cname(id).replace(/ \(.*\)$/, '')}</h2><span class="m-row" style="gap:4px">${c.right || ''}<button class="m-icon" style="width:30px;height:30px;color:var(--sub)" data-off="${id}" aria-label="${esc(cname(id))} 카드 빼기">${M.I.close}</button></span></div>${c.body || ''}</section>`;
  }
  function draw() {
    if (!root || !root.isConnected) return;
    const box = $('#hCards', root); if (!box) return;
    const a = document.activeElement, keep = a && (a.id === 'hMemo' || a.id === 'hTodo') ? { id: a.id, v: a.value } : null;
    const l = layout(), d = brief(), ids = l.order.filter(id => l.on.includes(id) && RENDER[id]);
    box.innerHTML = ids.length ? ids.map(id => cardHtml(id, d)).join('') : '<p class="m-empty">켜 둔 카드가 없어요. 아래 [＋ 카드 추가]에서 골라 주세요.</p>';
    if (keep) { const i = document.getElementById(keep.id); if (i) { i.value = keep.v; i.focus(); } }
    if (ids.includes('backup')) backupFill();
  }
  M.homeManage = () => openManage();          // 더보기 › 설정 › 홈 카드에서 부름
  function openManage() {
    const body = M.sheet('<div id="hmBox"></div>');
    const drawM = () => {
      const l = layout();
      $('#hmBox', body).innerHTML = `<div class="cx-head"><div><div class="cx-name">홈 카드</div><div class="m-sub">켜고 끄고, ▲▼로 순서를 바꿔요</div></div><button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
        <div style="margin-top:8px">${l.order.map((id, i) => `<div class="m-row" style="padding:6px 0;border-bottom:1px solid var(--line)"><label class="m-row m-grow" style="min-height:40px"><input type="checkbox" data-mon="${id}"${l.on.includes(id) ? ' checked' : ''} style="width:20px;height:20px"><span style="font-size:14px">${esc(cname(id))}</span>${DEF_ON.includes(id) ? '<span class="m-sub">기본</span>' : ''}</label>
          <button class="m-icon" style="width:36px;height:36px" data-mup="${i}" aria-label="위로"${i ? '' : ' disabled'}>▲</button><button class="m-icon" style="width:36px;height:36px" data-mdn="${i}" aria-label="아래로"${i < l.order.length - 1 ? '' : ' disabled'}>▼</button></div>`).join('')}</div>
        <button class="m-btn block" style="margin-top:12px" data-mreset>처음 상태로 (기본 6개)</button>`;
    };
    drawM();
    body.addEventListener('change', (e) => { const c = e.target.closest('[data-mon]'); if (!c) return; const l = layout(), id = c.dataset.mon; l.on = c.checked ? [...new Set([...l.on, id])] : l.on.filter(x => x !== id); saveLayout(l); draw(); });
    body.addEventListener('click', (e) => {
      const up = e.target.closest('[data-mup]'), dn = e.target.closest('[data-mdn]');
      if (up || dn) { const l = layout(), i = +(up || dn).dataset[up ? 'mup' : 'mdn'], j = up ? i - 1 : i + 1; if (j < 0 || j >= l.order.length) return; [l.order[i], l.order[j]] = [l.order[j], l.order[i]]; saveLayout(l); drawM(); draw(); }
      if (e.target.closest('[data-mreset]')) { saveLayout({ order: CARDS.map(c => c[0]), on: DEF_ON.slice() }); drawM(); draw(); }
    });
  }

  /* ═════ 누르기 ═════ */
  function onClick(e) {
    const t = e.target, q = (s) => t.closest(s);
    let b;
    if (q('[data-search]')) return M.openSearch();
    if ((b = q('[data-open]'))) return openItem(b.dataset.open);
    if ((b = q('[data-off]'))) { const l = layout(); l.on = l.on.filter(x => x !== b.dataset.off); saveLayout(l); toast(`[${cname(b.dataset.off)}] 카드를 뺐어요. 아래 [＋ 카드 추가]에서 다시 넣을 수 있어요.`); return draw(); }
    if (q('[data-manage]')) return openManage();
    if ((b = q('[data-go]'))) return M.go(b.dataset.go);
    if (q('[data-goland]')) { Store.set('apt.m.rec', Object.assign({}, Store.get('apt.m.rec', null) || {}, { tab: 'land' })); return M.go('record'); }
    if (q('[data-pcland]')) return M.toPc('land');
    if ((b = q('[data-lreg]'))) { Store.set('apt.m.landReg', b.dataset.lreg); landN = 6; return draw(); }
    if (q('[data-lmore]')) { landN += 10; return draw(); }
    if (q('[data-lref]')) { if (lBusy) return; const c = lsGet(LTKEY, {}); hLand.forEach(x => { delete c[x.id]; lTried.delete(x.id); lNone.delete(x.id); }); lsPut(LTKEY, c); return landLoad(hLand.slice()); }
    if ((b = q('[data-hland]'))) { const x = hLand[+b.dataset.hland]; if (x) M.openComplex({ code: x.p.code, key: x.p.key, name: x.l.name || x.p.name, sido: x.l.sido, sgg: x.l.sgg || x.p.sgg, dong: x.l.dong || x.p.dong, jibun: x.l.jibun || x.p.jibun, g: x.p.g, nv: x.l.nv }); return; }
    if (q('[data-fresh]')) return freshCheck(true);
    if (q('[data-seen]')) { try { Tracking.markSeen(); } catch (err) { console.error(err); } toast('확인했어요.'); return draw(); }
    if ((b = q('[data-wpick]'))) return openPick(b.dataset.wpick);
    if (q('[data-wref]')) return watchRefresh();
    if ((b = q('[data-wk]'))) { setA({ wopt: Object.assign(wopt(), { kind: b.dataset.wk }) }); return draw(); }
    if ((b = q('[data-wr]'))) { setA({ wopt: Object.assign(wopt(), { range: +b.dataset.wr }) }); return draw(); }
    if ((b = q('[data-wx]'))) { const id = b.dataset.wx; if (wOpen.has(id)) wOpen.delete(id); else wOpen.add(id); return draw(); }
    if ((b = q('[data-cx]'))) { const id = b.dataset.cx, m = /^(\d+)\|(.+)#(\d+)$/.exec(id); if (!m) return; return regs().then(() => M.openComplex(Object.assign(cxOf(m[1], m[2]), { g: +m[3] }))); }
    if (q('[data-gref]')) return graphLoad();
    if ((b = q('[data-gr]'))) { const g = graphOf(); if (g) { setA({ graph: Object.assign(g, { range: +b.dataset.gr }) }); draw(); } return; }
    if ((b = q('[data-opreg]'))) { Store.set('apt.m.opReg', b.dataset.opreg); return draw(); }
    if (q('[data-bknow]')) { if (bkBusy || typeof Safety === 'undefined' || !Safety.snapshot) return; bkBusy = true; draw(); return Promise.resolve(Safety.snapshot()).catch(() => {}).then(() => { bkBusy = false; toast('이 브라우저에 보관했어요.'); draw(); }); }
    if (q('[data-bkopen]')) { if (typeof Safety !== 'undefined' && Safety.open) Safety.open(); return; }
    if (q('[data-qedit]')) return openQ();
    if (q('[data-qrun]')) return qRun();
    if ((b = q('[data-qp]'))) { const n = +b.dataset.qp, to = ymAdd(thisYm(), -1); setA({ q: qNorm(Object.assign({}, A().q || {}, { from: ymAdd(to, -(n - 1)), to })) }); return qRun(); }
    if ((b = q('[data-qiv]'))) { setA({ q: qNorm(Object.assign({}, A().q || {}, { iv: +b.dataset.qiv })) }); return draw(); }
    if (q('[data-rgedit]')) return openRg();
    if (q('[data-rgrun]')) return rgRun();
    if ((b = q('[data-rgdays]'))) { setA({ rg: rgNorm(Object.assign({}, RG(), { days: +b.dataset.rgdays })) }); rgMore = false; return rgRun(); }
    if (q('[data-rgmore]')) { rgMore = !rgMore; return draw(); }
    if ((b = q('[data-rghi]'))) { const c = lsGet(RKEY, null), x = c && c.hi.l[+b.dataset.rghi]; if (x) M.openComplex(cxOf(RG().code, x[0])); return; }
    if ((b = q('[data-rgb]'))) { const [k, i] = b.dataset.rgb.split(':'); return openBucket(k, +i); }
    if (q('[data-memoadd]')) return memoAdd();
    if ((b = q('[data-memorm]'))) { setA({ notes: notes().filter(n => String(n.t) !== b.dataset.memorm) }); return draw(); }
    if (q('[data-memomore]')) { memoMore = !memoMore; return draw(); }
    if (q('[data-tdadd]')) return tdAdd();
    if ((b = q('[data-tdrm]'))) { setA({ todos: todos().filter(x => x.id !== b.dataset.tdrm) }); return draw(); }
    if (q('[data-tdclear]')) { setA({ todos: todos().filter(x => !x.done) }); return draw(); }
    if (q('[data-termnext]')) { termShift++; return draw(); }
    if ((b = q('[data-wknav]'))) { const v = +b.dataset.wknav; wkOff = v === 0 ? 0 : wkOff + v; return draw(); }
    if (q('[data-evadd]')) return openEvent(null);
    if ((b = q('[data-ev]'))) return openEvent(b.dataset.ev);
    if (q('[data-sync]')) return;           // 동기화 창은 m-shell 이 엶
  }
  function onChange(e) {
    const t = e.target;
    if (t.dataset.td) { setA({ todos: todos().map(x => (x.id === t.dataset.td ? Object.assign({}, x, { done: t.checked ? 1 : 0 }) : x)) }); return draw(); }
    if (t.dataset.evdone) { setA({ events: events().map(x => (x.id === t.dataset.evdone ? Object.assign({}, x, { done: t.checked }) : x)) }); return draw(); }
  }
  function memoAdd() { const i = $('#hMemo'); const x = i ? i.value.trim() : ''; if (!x) return; setA({ notes: [{ t: Date.now(), x: x.slice(0, 80) }, ...notes()].slice(0, 30) }); i.value = ''; draw(); }
  function tdAdd() { const i = $('#hTodo'); const x = i ? i.value.trim() : ''; if (!x) return; setA({ todos: [...todos(), { id: uid(), t: x.slice(0, 60), done: 0 }].slice(-50) }); i.value = ''; draw(); }

  M.register('home', {
    mount(el) {
      root = el;
      const d = new Date(), day = '일월화수목금토'[d.getDay()];
      el.innerHTML = `<div class="m-top"><div class="m-brand"><img src="icons/atlas-192.png" alt="">단지 아틀라스</div><span data-syncpill></span></div>
        <div class="m-pad"><div class="m-date">${d.getMonth() + 1}월 ${d.getDate()}일 ${day}요일</div><h1 class="m-h1">오늘의 단지</h1>
          <button class="m-search" data-search>${I.search}<span>단지·지역 검색 (예: 평촌 향촌롯데)</span></button></div>
        <div class="m-pad m-stack" style="margin-top:12px" id="hCards"></div>
        <div class="m-pad" style="margin-top:10px"><button class="m-btn ghost block" data-manage>＋ 카드 추가 · 순서 바꾸기</button></div>`;
      el.addEventListener('click', onClick);
      el.addEventListener('change', onChange);
      el.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; if (e.target.id === 'hMemo') { e.preventDefault(); memoAdd(); } if (e.target.id === 'hTodo') { e.preventDefault(); tdAdd(); } });
      draw();
      M.paintPills();
      const l = layout();
      if (!autoFresh && Tracking.all().length && (l.on.includes('fresh') || l.on.includes('rise') || l.on.includes('recent') || l.on.includes('hero'))) { autoFresh = true; setTimeout(() => freshCheck(false), 1200); }
      if (!wAuto && l.on.includes('watch')) { const c = lsGet(WKEY, {}), L = watchList(), stale = L.filter(w => !c[cxId(w)] || Date.now() - c[cxId(w)].t > 6 * 3600e3); if (stale.length) { wAuto = true; setTimeout(() => watchRefresh(stale), 2500); } }
    },
    leave() { root = null; },
  });
})();
