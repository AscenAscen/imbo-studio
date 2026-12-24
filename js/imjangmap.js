/* ─────────────────────────────────────────────────────────
   imjangmap.js — [임장지도] 탭 : 현장에서 쓰는 카카오 지도
   · 표시 (체크): 단지 · 초등학교 · 중학교 · 대형마트  — 점을 누르면 이름만 말풍선으로 보여 줍니다 (거리는 안 보여 줌)
   · 단지 = 고른 지역(시군구)의 단지 전부.  [⚙ 단지 필터] 에서 세대수(기본 200 이상)·평형·연식·세대수 모름 포함·★만 보기를 고름
   · 선 그리기: [✏️ 선 그리기] → 지도를 누르면 점이 찍히고 앞 점과 직선으로 이어짐. 그리는 동안 점을 끌면 위치가 옮겨짐
   · 총거리(직선 거리의 합)는 위쪽 도구 줄에 늘 보임. [거리 표시]로 0.5·1·2·5km 또는 원하는 km 마다 번호 원을 선 위에 찍음
   · 방향 화살표, 구간 거리 라벨(켜고 끄기), 되돌리기·다시 실행(Ctrl+Z / Ctrl+Y), 🔒 편집 잠금(실수로 점이 찍히는 것 방지)
   · GPX: [⬇ 내보내기] 위도·경도만 담은 파일 (고도·시간 없음) / [⬆ 불러오기] 불러오면 지금 선이 "교체"됨. 선은 항상 하나만
   · 지도 종류 전환(일반·위성·혼합), 📍 내 위치 (경로 자동 기록은 하지 않음)
   · 글자 크기 배율(body zoom)이 100% 가 아니면 카카오 지도의 클릭 위치가 어긋나므로, 지도 칸만 배율을 되돌려 줌(zoomFix)
   저장: apt.imjangMap.v1 (지도 위치·지역·필터·체크 상태·그린 선·거리 표시 설정) — 이 기기에만 저장, 백업 파일에는 들어감
   좌표 원칙: 카카오 검색으로 찾은 단지·학교·마트 좌표는 저장하지 않고 화면에만 보여 줍니다. GPX 에도 직접 그린 선만 담습니다.
   다른 탭의 코드·저장값은 고치지 않고 읽기만 합니다.
   ───────────────────────────────────────────────────────── */
const ImjangMap = (() => {
  const root = document.getElementById('tab-imjangmap');
  if (!root) return {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => U.esc(s == null ? '' : String(s));
  const SK = 'apt.imjangMap.v1';
  const NOW_Y = new Date().getFullYear();
  const MAX_REG = 6;                        // 한 번에 불러 두는 시군구 수 (넘으면 오래된 것부터 내림)
  const MAX_PTS = 2000;                     // 불러온 GPX 가 이보다 점이 많으면 모양을 지키며 줄여서 그림
  const PYC = [['s', '소형'], ['59', '59'], ['74', '74'], ['84', '84'], ['L', '대형']];
  const AGES = [[0, '전체'], [5, '5년 이내'], [10, '10년 이내'], [15, '15년 이내'], [20, '20년 이내'], [30, '30년 이내']];
  const HHS = [[0, '전체'], [200, '200'], [300, '300'], [500, '500'], [1000, '1000']];
  const DEF = { view: null, codes: [], auto: 1, layers: { cx: 1, elem: 0, mid: 0, mart: 0 }, f: { hh: 200, pys: [], age: 0, unk: 1, trk: 0 }, line: null, seg: 0, km: '1', kmc: 3, arrow: 0, lock: 0, mt: 'road', midVal: 1 };
  const FAC = [
    { k: 'elem', name: '초등학교', ico: '초', kind: 'kw', q: '초등학교', re: /초등학교$/, maxLv: 5 },
    { k: 'mid', name: '중학교', ico: '중', kind: 'kw', q: '중학교', re: /중학교$/, maxLv: 5 },
    { k: 'mart', name: '대형마트', ico: '🛒', kind: 'cat', q: 'MT1', re: null, maxLv: 6 },
  ];
  const CHIPS = [['cx', '🏢 단지'], ['elem', '🏫 초등학교'], ['mid', '🏫 중학교'], ['mart', '🛒 대형마트']];

  let st = JSON.parse(JSON.stringify(DEF));
  let inited = null, map = null, geocoder = null, places = null, regList = [], regs = new Map(), namesP = Promise.resolve(null);
  const loaded = new Map();                 // 지역 코드 → { state, list, p, tp }
  const cxs = new Map();                    // 단지 id → 단지
  const pos = new Map();                    // 단지 id → {lat, lng}  (이번 접속 동안만 기억, 저장 안 함)
  const ovs = new Map();                    // 단지 id → { ov, el }
  const fac = new Map(FAC.map(L => [L.k, new Map()]));   // 시설 종류 → (시설 id → 지도 위 점)
  let queue = [], working = 0, tracked = new Set(), lands = new Set(), centerDong = '';
  let facSeq = 0, idleTimer = null, bubble = null, myDot = null, drawing = false;
  let ln = { pl: null, dots: [], segs: [], kms: [], ars: [] };
  const hist = { u: [], r: [] };            // 되돌리기·다시 실행 (이번 접속 동안만)

  const save = () => Store.set(SK, st);
  const visible = () => !root.hidden;
  const msg = (h) => { const el = $('imMsg'); if (el) { el.innerHTML = h || ''; el.hidden = !h; } };
  const isEmph = (cx) => tracked.has(cx.id) || lands.has(cx.id);
  const LL = (p) => new kakao.maps.LatLng(p.lat != null ? p.lat : p[0], p.lng != null ? p.lng : p[1]);
  const fmtDist = (m) => (m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(2)}km`);

  /* ═════════ 자료: 한 지역의 단지 (이름·연식·세대수) ═════════ */
  async function loadRegion(code) {
    if (loaded.has(code)) return loaded.get(code).p;
    const rec = { state: 'loading', list: [], tp: null };
    rec.p = (async () => {
      const r = regs.get(code); if (!r) { rec.state = 'none'; return; }
      const [idx, kp, nm] = await Promise.all([Data.index(code), Data.kapt(code), namesP, Nm.want([`${code}|`]).catch(() => {})]);
      const by = new Map();
      const get = (key) => {
        if (!by.has(key)) {
          const p = Data.parseKey(key);
          const cx = { id: `${code}|${key}`, code, key, sido: r[1], sgg: r[2], dong: p.dong, jibun: p.jibun, name: p.name,
            year: (idx.c && idx.c[key]) || null, hh: (kp.m[key] && kp.m[key][0]) || null, pcs: null };
          const ex = Data.extraOf(code, key);
          if (ex) { cx.addr = ex.addr; cx.year = cx.year || ex.year; }
          cx.alias = (typeof Alias !== 'undefined' && Alias.of(code, key)) || '';
          by.set(key, cx);
        }
        return by.get(key);
      };
      for (const key of (nm && nm.r && nm.r[code]) || []) get(key);
      for (const key of Object.keys(idx.c || {})) get(key);
      rec.list = [...by.values()];
      rec.list.forEach(cx => { cx.name = Nm.text(cx.id, cx.name); });      // 다른 탭과 같은 이름(네이버 이름)으로
      rec.list.forEach(cx => cxs.set(cx.id, cx));
      rec.state = 'ok';
    })().catch(e => { console.error(e); rec.state = 'err'; });
    loaded.set(code, rec);
    return rec.p;
  }
  /** 평형 필터용: 최근 3년 거래에서 단지마다 어떤 평형 구분(소형·59·74·84·대형)이 있는지 */
  function ensureTrades(code) {
    const rec = loaded.get(code); if (!rec) return Promise.resolve();
    if (!rec.tp) {
      rec.tp = (async () => {
        await rec.p; if (rec.state !== 'ok') return;
        const d = await Data.loadYears(code, NOW_Y - 2, NOW_Y);
        const m = new Map(rec.list.map(cx => [cx.key, cx]));
        rec.list.forEach(cx => { cx.pcs = new Set(); });
        const add = (key, t) => { const cx = m.get(key); if (cx && typeof Home !== 'undefined') cx.pcs.add(Home.pyClass(t.g)); };
        Data.eachTrade(d.sale, null, add);
        Data.eachTrade(d.rent, null, add);
      })().catch(e => { console.error(e); });
    }
    return rec.tp;
  }

  /* ═════════ 거르기 ═════════ */
  function passes(cx) {
    const f = st.f;
    if (f.trk && !isEmph(cx)) return false;
    if (f.pys.length) { if (!cx.pcs) return false; if (![...cx.pcs].some(pc => f.pys.includes(pc))) return false; }
    if (f.hh) { if (!cx.hh) { if (!f.unk) return false; } else if (cx.hh < f.hh) return false; }
    if (f.age && (!cx.year || NOW_Y - cx.year > f.age)) return false;
    return true;
  }
  const shown = () => [...cxs.values()].filter(cx => st.codes.includes(cx.code) && passes(cx));
  function refreshSets() {
    try { tracked = new Set(Tracking.all().map(it => `${it.code}|${it.key}`)); } catch (e) { tracked = new Set(); }
    try { lands = typeof Land !== 'undefined' ? new Set(Land.all().map(l => `${l.code}|${l.key}`)) : new Set(); } catch (e) { lands = new Set(); }
  }

  /* ═════════ 단지 라벨 ═════════ */
  function renderLabel(cx, el) {
    const nm = (cx.alias || '').split(',')[0].trim() || cx.name;
    const yy = cx.year ? `${String(cx.year).slice(2)}년` : '', hh = cx.hh ? `${cx.hh.toLocaleString()}세대` : '';
    el.className = 'im-cx' + (isEmph(cx) ? ' emph' : '') + (st.f.hh && !cx.hh ? ' unk' : '');
    el.innerHTML = `<i></i><b>${esc(nm)}</b><small>${esc([yy, hh].filter(Boolean).join(' · '))}</small>`;
    el.title = st.f.hh && !cx.hh ? '세대수 모름' : '';
  }
  function place(cx) {
    const p = pos.get(cx.id); if (!p || !map) return;
    let o = ovs.get(cx.id);
    if (!o) {
      const el = document.createElement('div');
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const sub = [cx.dong && cx.jibun ? `${cx.dong} ${cx.jibun}` : cx.dong, cx.year ? `${cx.year}년` : '', cx.hh ? `${cx.hh.toLocaleString()}세대` : ''].filter(Boolean).join(' · ');
        showBubble(pos.get(cx.id), (cx.alias || '').split(',')[0].trim() || cx.name, sub, 30);
      });
      const ov = new kakao.maps.CustomOverlay({ position: LL(p), content: el, yAnchor: 1, xAnchor: 0.5, clickable: true, zIndex: 3 });
      o = { ov, el }; ovs.set(cx.id, o);
    }
    renderLabel(cx, o.el);
    if (!o.ov.getMap()) o.ov.setMap(map);
  }
  function redraw() {
    if (!map) return;
    refreshSets();
    const on = !!st.layers.cx;
    const want = new Set(on ? shown().map(cx => cx.id) : []);
    for (const [id, o] of ovs) if (!want.has(id)) o.ov.setMap(null);
    for (const id of want) { const cx = cxs.get(id); if (pos.has(id)) place(cx); else enqueue(cx); }
    pump(); declutterSoon(); counts();
  }
  /* 위치 찾기: 강조(★) 단지 → 화면 가운데 동 → 세대수 큰 순, 6개씩 동시에 */
  function enqueue(cx) { if (!cx.qd) { cx.qd = 1; queue.push(cx); } }
  function pump() {
    queue.sort((a, b) => (isEmph(b) - isEmph(a)) || ((b.dong === centerDong) - (a.dong === centerDong)) || ((b.hh || 0) - (a.hh || 0)));
    while (working < 6 && queue.length) {
      const cx = queue.shift(); working++;
      KMap.geocode(cx).then(p => { if (p) { pos.set(cx.id, p); if (st.layers.cx && st.codes.includes(cx.code) && passes(cx)) { place(cx); declutterSoon(); } } })
        .catch(() => {}).finally(() => { cx.qd = 0; working--; progress(); pump(); });
    }
    progress();
  }
  function progress() {
    if (!st.layers.cx) return msg('');
    const all = shown(), got = all.filter(cx => pos.has(cx.id)).length;
    if (queue.length || working) msg(`단지 위치 찾는 중… ${got.toLocaleString()}/${all.length.toLocaleString()}`);
    else if (!st.codes.length) msg('지도를 움직이면 그 지역 단지를 불러옵니다. (<b>⚙ 단지 필터</b> 에서 지역을 직접 고를 수도 있습니다)');
    else msg('');
  }
  function counts() {
    const el = $('imCount'); if (!el) return;
    const all = [...cxs.values()].filter(cx => st.codes.includes(cx.code));
    el.textContent = all.length ? `조건에 맞는 단지 ${shown().length.toLocaleString()} / 불러온 단지 ${all.length.toLocaleString()}` : '';
  }
  /* 겹치면 작은 점으로 (★ 단지·세대수 큰 단지 먼저) — 멀리 볼 때는 CSS 가 점으로만 보여 줌 */
  function declutterSoon() { clearTimeout(declutterSoon.t); declutterSoon.t = setTimeout(declutter, 120); }
  function declutter() {
    if (!map) return;
    const lv = map.getLevel(), box = $('imMap').getBoundingClientRect();
    $('imWrap').dataset.lv = lv;
    const items = [...ovs.entries()].filter(([, o]) => o.ov.getMap()).map(([id, o]) => ({ cx: cxs.get(id), o }))
      .sort((a, b) => (isEmph(b.cx) - isEmph(a.cx)) || ((b.cx.hh || 0) - (a.cx.hh || 0)));
    const placed = [];
    for (const { cx, o } of items) {
      o.el.classList.remove('mini');
      if (lv >= 7 && !isEmph(cx)) { o.ov.setZIndex(1); continue; }
      const r = o.el.getBoundingClientRect();
      if (r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom) continue;
      const hit = placed.some(q => !(r.right < q.left - 1 || r.left > q.right + 1 || r.bottom < q.top - 1 || r.top > q.bottom + 1));
      if (hit) o.el.classList.add('mini'); else placed.push(r);
      o.ov.setZIndex(hit ? 1 : isEmph(cx) ? 6 : 4);
    }
  }

  /* ═════════ 지역 ═════════ */
  function regionOfPoint(lat, lng) {
    return new Promise(res => {
      if (!geocoder) return res(null);
      geocoder.coord2RegionCode(lng, lat, (rs, s) => {
        if (s !== kakao.maps.services.Status.OK) return res(null);
        const b = rs.find(x => x.region_type === 'B') || rs[0]; if (!b) return res(null);
        let code = String(b.code || '').slice(0, 5);
        if (!regs.has(code) && typeof RegFix !== 'undefined' && regs.has(RegFix.newCode(code))) code = RegFix.newCode(code);   // 2026.12 예전 광주·전남 코드 → 새 코드
        if (!regs.has(code)) {                                  // 코드가 다르면 이름으로
          const n2 = String(b.region_2depth_name || '').replace(/\s/g, '');
          const hit = regList.filter(r => r[2].replace(/\s/g, '') === n2 || r[2].replace(/\s/g, '').endsWith(n2));
          code = hit.length === 1 ? hit[0][0] : (hit.find(r => (typeof RegFix !== 'undefined' ? RegFix.sameSido(b.region_1depth_name, r[1], r[2]) : String(b.region_1depth_name || '').slice(0, 2) === r[1].slice(0, 2))) || [])[0] || null;
        }
        res(code ? { code, dong: b.region_3depth_name || '' } : null);
      });
    });
  }
  async function addRegion(code) {
    if (!regs.has(code)) return;
    if (!st.codes.includes(code)) {
      st.codes.push(code);
      while (st.codes.length > MAX_REG) dropRegion(st.codes[0]);
      save(); regChips();
    }
    if (!loaded.has(code) || loaded.get(code).state === 'loading') msg(`${esc(regs.get(code)[2])} 단지 불러오는 중…`);
    await loadRegion(code);
    if (st.f.pys.length) await ensureTrades(code);
    redraw();
  }
  function dropRegion(code) {
    st.codes = st.codes.filter(c => c !== code);
    for (const cx of (loaded.get(code) || { list: [] }).list) { const o = ovs.get(cx.id); if (o) o.ov.setMap(null); }
  }
  function goRegion(code) {
    const r = regs.get(code); if (!r || !geocoder) return;
    geocoder.addressSearch(`${r[1]} ${r[2]}`, (list, s) => {
      if (s === kakao.maps.services.Status.OK && list.length) { map.setLevel(6); map.setCenter(new kakao.maps.LatLng(+list[0].y, +list[0].x)); }
    });
    addRegion(code);
  }

  /* ═════════ 시설 (초등학교·중학교·대형마트): 화면 안을 카카오로 검색, 점을 누르면 이름 ═════════ */
  /** 한 번에 최대 45곳만 나오므로, 꽉 차면 화면을 4등분해서 다시 찾음 (최대 2번 쪼갬) */
  function searchPages(L, bounds) {
    const S = kakao.maps.services;
    return new Promise(res => {
      const out = []; let total = 0;
      const cb = (data, s, pg) => {
        if (s === S.Status.OK) { out.push(...data); total = (pg && pg.totalCount) || out.length; }
        if (s === S.Status.OK && pg && pg.hasNextPage && pg.current < 3) pg.nextPage(); else res({ out, total });
      };
      if (L.kind === 'cat') places.categorySearch(L.q, cb, { bounds }); else places.keywordSearch(L.q, cb, { bounds });
    });
  }
  function quads(b) {
    const sw = b.getSouthWest(), ne = b.getNorthEast(), mx = (sw.getLng() + ne.getLng()) / 2, my = (sw.getLat() + ne.getLat()) / 2;
    const mk = (a, c, d, e) => new kakao.maps.LatLngBounds(new kakao.maps.LatLng(a, c), new kakao.maps.LatLng(d, e));
    return [mk(sw.getLat(), sw.getLng(), my, mx), mk(sw.getLat(), mx, my, ne.getLng()), mk(my, sw.getLng(), ne.getLat(), mx), mk(my, mx, ne.getLat(), ne.getLng())];
  }
  async function searchAll(L, bounds, depth) {
    const { out, total } = await searchPages(L, bounds);
    if (total > out.length && depth < 2) {
      const parts = await Promise.all(quads(bounds).map(q => searchAll(L, q, depth + 1)));
      return out.concat(...parts);
    }
    return out;
  }
  function facClear(k) { const m = fac.get(k); m.forEach(o => o.setMap(null)); m.clear(); }
  async function refreshFac() {
    if (!map || !places) return;
    const my = ++facSeq, lv = map.getLevel(), b = map.getBounds();
    for (const L of FAC) {
      const on = !!st.layers[L.k], far = on && lv > L.maxLv;
      const chip = document.querySelector(`#imChips [data-k="${L.k}"]`);
      if (chip) { chip.classList.toggle('on', on); chip.classList.toggle('far', far); }
      if (!on || far) { facClear(L.k); chipN(L.k, far ? '확대' : ''); continue; }
      try {
        let list = await searchAll(L, b, 0);
        if (my !== facSeq) return;
        if (!st.layers[L.k]) continue;
        if (L.re) list = list.filter(x => L.re.test(x.place_name) && (x.category_group_code === 'SC4' || /학교/.test(x.category_name || '')));
        const uniq = new Map(list.map(x => [x.id, x]));
        const m = fac.get(L.k);
        for (const [id, o] of m) if (!uniq.has(id)) { o.setMap(null); m.delete(id); }
        for (const [id, x] of uniq) if (!m.has(id)) m.set(id, pin(L, x));
        chipN(L.k, uniq.size ? String(uniq.size) : '0');
      } catch (e) { console.error(e); U.toast(`${L.name} 찾기 실패: ${e.message || e}`); }
    }
  }
  /* 중학교 핀: 학업성취도 구간별 색 + 옆에 짧은 글자  대왕중(97.6%,1.8%)  (js/schoolkit.js · 2016년 아실 자료) */
  function decorateMid(el, p) {
    el.className = `im-pin mid b-${SchoolKit.band(p)}`;
    const old = el.querySelector('.im-pl'); if (old) old.remove();
    if (st.midVal !== 0 && SchoolKit.ready()) {
      const lb = document.createElement('span'); lb.className = 'im-pl'; lb.textContent = SchoolKit.short(p); el.appendChild(lb);
    }
  }
  function midRepaint() { fac.get('mid').forEach(ov => { if (ov._mp) decorateMid(ov._mp.el, ov._mp.p); }); }
  function pin(L, x) {
    const el = document.createElement('div');
    el.className = `im-pin ${L.k}`; el.textContent = L.ico;
    const mp = L.k === 'mid' ? { el, p: { name: x.place_name, addr: x.address_name || '' } } : null;
    if (mp) { SchoolKit.load(); decorateMid(el, mp.p); }
    el.addEventListener('click', (e) => { e.stopPropagation(); showBubble({ lat: +x.y, lng: +x.x }, x.place_name, mp ? SchoolKit.detail(mp.p) : '', 16); });
    const ov = new kakao.maps.CustomOverlay({ position: LL({ lat: +x.y, lng: +x.x }), content: el, yAnchor: 0.5, xAnchor: 0.5, clickable: true, zIndex: 5 });
    ov._mp = mp;
    ov.setMap(map);
    return ov;
  }
  function chipN(k, t) { const el = document.querySelector(`#imChips [data-k="${k}"] em`); if (el) el.textContent = t; }

  /* 말풍선 하나 (점을 누르면 이름 — 지도의 빈 곳을 누르면 닫힘) */
  function showBubble(p, title, sub, lift) {
    hideBubble();
    if (!p || !map) return;
    const el = document.createElement('div'); el.className = 'im-bubw'; el.style.paddingBottom = `${lift || 16}px`;
    el.innerHTML = `<div class="im-bub"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
    el.addEventListener('click', (e) => { e.stopPropagation(); hideBubble(); });
    bubble = new kakao.maps.CustomOverlay({ position: LL(p), content: el, yAnchor: 1, xAnchor: 0.5, clickable: true, zIndex: 20 });
    bubble.setMap(map);
  }
  function hideBubble() { if (bubble) { bubble.setMap(null); bubble = null; } }

  /* ═════════ 선 그리기 ═════════ */
  const pts = () => (st.line && st.line.pts) || [];
  const locked = () => { if (st.lock) { U.toast('🔒 잠금 상태입니다. 🔒 버튼을 눌러 풀어 주세요.'); return true; } return false; };
  const snap = () => JSON.stringify(st.line);
  function pushHist() { hist.u.push(snap()); if (hist.u.length > 100) hist.u.shift(); hist.r = []; }
  function undo() {
    if (locked()) return;
    if (!hist.u.length) return U.toast('되돌릴 작업이 없습니다.');
    hist.r.push(snap()); st.line = JSON.parse(hist.u.pop()); save(); lineRender();
  }
  function redo() {
    if (locked()) return;
    if (!hist.r.length) return U.toast('다시 실행할 작업이 없습니다.');
    hist.u.push(snap()); st.line = JSON.parse(hist.r.pop()); save(); lineRender();
  }
  /** 총거리(m): 직선 거리의 합. 불러온 GPX 는 줄이기 전 원본 거리를 기본으로 하고, 그 뒤에 직접 이은 구간만 더함 */
  function totalM() {
    const P = pts(); if (P.length < 2) return 0;
    const seg = (from) => { let s = 0; for (let i = Math.max(1, from); i < P.length; i++) s += KMap.km({ lat: P[i - 1][0], lng: P[i - 1][1] }, { lat: P[i][0], lng: P[i][1] }) * 1000; return s; };
    const b = st.line.base;
    return b && P.length >= b.n ? b.km * 1000 + seg(b.n) : seg(1);
  }
  function lineClear() {
    if (ln.pl) ln.pl.setMap(null);
    [...ln.dots, ...ln.segs, ...ln.kms, ...ln.ars].forEach(o => o.setMap(null));
    ln = { pl: null, dots: [], segs: [], kms: [], ars: [] };
  }
  /** 선 위의 거리 지점 계산 도구: 점 사이 누적거리를 만들고, 보이는 거리(총거리)에 맞춰 늘려서(sc) 위치를 찾음 */
  function pathInfo() {
    const P = pts(), cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + KMap.km({ lat: P[i - 1][0], lng: P[i - 1][1] }, { lat: P[i][0], lng: P[i][1] }) * 1000);
    const raw = cum[cum.length - 1], tot = totalM();
    return { P, cum, tot, sc: raw > 0 ? tot / raw : 1 };
  }
  /** 거리를 작은 것부터 차례로 물어볼 때 쓰는 찾기 함수: d(m) 지점의 좌표와 진행 방향(북쪽 기준 시계방향 도) */
  function walker(info) {
    let i = 1;
    const my = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
    return (d) => {
      const t = d / info.sc;
      while (i < info.P.length - 1 && info.cum[i] < t) i++;
      const a = info.P[i - 1], b = info.P[i], len = info.cum[i] - info.cum[i - 1] || 1, f = Math.max(0, Math.min(1, (t - info.cum[i - 1]) / len));
      return { lat: a[0] + (b[0] - a[0]) * f, lng: a[1] + (b[1] - a[1]) * f, ang: Math.atan2((b[1] - a[1]) * Math.PI / 180, my(b[0]) - my(a[0])) * 180 / Math.PI };
    };
  }
  const stepM = () => { const v = st.km === 'c' ? +st.kmc : +st.km; return isFinite(v) && v > 0 ? v * 1000 : 0; };
  const kmText = (d) => String(+(d / 1000).toFixed(2));
  function kmMarks(info) {
    const step = stepM(); if (!step || info.tot < step) return;
    const n = Math.floor(info.tot / step + 1e-9);
    if (n > 400) return U.toast('거리 표시가 너무 많아 일부 생략했습니다. 간격을 늘려 주세요.');
    const w = walker(info);
    for (let k = 1; k <= n; k++) {
      const d = k * step, p = w(d), el = document.createElement('div');
      el.className = 'im-km'; el.textContent = kmText(d);
      const ov = new kakao.maps.CustomOverlay({ position: LL(p), content: el, yAnchor: 0.5, xAnchor: 0.5, zIndex: 11 });
      ov.setMap(map); ln.kms.push(ov);
    }
  }
  function arrows(info) {
    if (!st.arrow || info.tot < 30) return;
    const step = stepM(), ds = [];
    if (step) { for (let k = 1; (k - 0.5) * step < info.tot && ds.length < 400; k++) ds.push((k - 0.5) * step); }   // km 표시 사이사이
    else for (let i = 0; i < 6; i++) ds.push((i + 0.5) * info.tot / 6);
    const w = walker(info);
    for (const d of ds) {
      const p = w(d), el = document.createElement('div');
      el.className = 'im-ar'; el.innerHTML = `<i style="transform:rotate(${p.ang.toFixed(1)}deg)">▲</i>`;
      const ov = new kakao.maps.CustomOverlay({ position: LL(p), content: el, yAnchor: 0.5, xAnchor: 0.5, zIndex: 10 });
      ov.setMap(map); ln.ars.push(ov);
    }
  }
  function lineRender() {
    lineClear();
    const P = pts();
    if (map && P.length) {
      if (P.length >= 2) {
        ln.pl = new kakao.maps.Polyline({ path: P.map(LL), strokeWeight: 5, strokeColor: '#ff3b30', strokeOpacity: 0.9, strokeStyle: 'solid', zIndex: 8 });
        ln.pl.setMap(map);
      }
      if (P.length <= 300) P.forEach((p, i) => {                      // 점마다 작은 원 (그리는 중에는 끌어서 옮길 수 있음)
        const last = i === P.length - 1, el = document.createElement('div');
        el.className = 'im-vd' + (i === 0 ? ' s' : last ? ' e' : '');
        if (i === 0) el.innerHTML = '<span class="tx">시작</span>'; else if (last) el.innerHTML = '<span class="tx">끝</span>';
        const ov = new kakao.maps.CustomOverlay({ position: LL(p), content: el, yAnchor: 0.5, xAnchor: 0.5, zIndex: 12, clickable: true });
        ov.setMap(map); ln.dots.push(ov); bindDrag(el, i, ov);
      });
      else [0, P.length - 1].forEach((i) => {                         // 점이 아주 많으면 시작·끝만
        const el = document.createElement('div'); el.className = 'im-vd ' + (i ? 'e' : 's'); el.innerHTML = `<span class="tx">${i ? '끝' : '시작'}</span>`;
        const ov = new kakao.maps.CustomOverlay({ position: LL(P[i]), content: el, yAnchor: 0.5, xAnchor: 0.5, zIndex: 12 });
        ov.setMap(map); ln.dots.push(ov);
      });
      if (st.seg && P.length <= 300) {
        for (let i = 1; i < P.length; i++) {
          const a = { lat: P[i - 1][0], lng: P[i - 1][1] }, b = { lat: P[i][0], lng: P[i][1] };
          const el = document.createElement('div'); el.className = 'im-sg'; el.textContent = fmtDist(KMap.km(a, b) * 1000);
          const ov = new kakao.maps.CustomOverlay({ position: LL({ lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 }), content: el, yAnchor: 0.5, xAnchor: 0.5, zIndex: 7 });
          ov.setMap(map); ln.segs.push(ov);
        }
      }
      if (P.length >= 2) { const info = pathInfo(); kmMarks(info); arrows(info); }
    }
    totBox();
  }
  function totBox() {
    const el = $('imTot'); if (!el) return;
    const P = pts();
    el.innerHTML = P.length >= 2 ? `총 <b>${fmtDist(totalM())}</b><small>점 ${P.length.toLocaleString()}개</small>` : P.length ? '점 1개 <small>— 하나 더 찍으면 거리가 나옵니다</small>' : '선 없음';
  }
  /** 화면 위치(clientX·Y) → 지도 좌표. 글자 배율 보정(zoomFix) 뒤에는 지도 칸의 화면 좌표와 칸 안 좌표가 같음 */
  function clientToLatLng(cx, cy) {
    const r = $('imMap').getBoundingClientRect();
    const c = map.getProjection().coordsFromContainerPoint(new kakao.maps.Point(cx - r.left, cy - r.top));
    return { lat: c.getLat(), lng: c.getLng() };
  }
  /** 점을 끌어서 옮기기 (그리는 중일 때만) — 끝나면 되돌리기 목록에 한 번으로 기록 */
  function bindDrag(el, i, ov) {
    el.addEventListener('pointerdown', (e) => {
      if (!drawing || st.lock) return;
      e.preventDefault(); e.stopPropagation();
      const before = snap(); let moved = false;
      try { map.setDraggable(false); } catch (x) { /* 무시 */ }
      try { el.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ }
      const mv = (ev) => {
        const ll = clientToLatLng(ev.clientX, ev.clientY);
        moved = true; st.line.pts[i] = [+ll.lat.toFixed(6), +ll.lng.toFixed(6)];
        ov.setPosition(LL(ll)); if (ln.pl) ln.pl.setPath(pts().map(LL)); totBox();
      };
      const up = () => {
        el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
        try { map.setDraggable(true); } catch (x) { /* 무시 */ }
        if (moved) {
          hist.u.push(before); hist.r = [];
          if (st.line.base && i < st.line.base.n) st.line.base = null;      // 원본 점을 옮기면 원본 거리 기준은 버림
          save(); lineRender();
        }
      };
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
  }
  function addPoint(lat, lng) {
    if (st.lock) return;
    pushHist();
    if (!st.line) st.line = { pts: [], base: null };
    st.line.pts.push([+lat.toFixed(6), +lng.toFixed(6)]);
    save(); lineRender();
  }
  function clearLine() {
    if (locked()) return;
    if (!pts().length) return U.toast('지울 선이 없습니다.');
    if (!confirm('그린 선을 모두 지울까요? (되돌리기로 다시 살릴 수 있습니다)')) return;
    pushHist(); st.line = null; save(); lineRender();
  }
  function setDrawing(on) {
    if (on && locked()) return;
    drawing = on;
    $('imWrap').classList.toggle('drawing', on);
    const b = $('imBtnDraw'); b.classList.toggle('on', on); b.textContent = on ? '✅ 그리기 끝내기' : '✏️ 선 그리기';
    try { map.setCursor(on ? 'crosshair' : ''); } catch (e) { /* 무시 */ }
    if (on) { hideBubble(); if (!pts().length) U.toast('지도를 눌러 점을 찍으세요. 점은 끌어서 옮길 수 있습니다.'); }
  }
  function setLock(on) {
    st.lock = on ? 1 : 0; save();
    if (on && drawing) setDrawing(false);
    const b = $('imBtnLock'); b.classList.toggle('on', !!on); b.textContent = on ? '🔒' : '🔓'; b.title = on ? '잠김 — 누르면 편집 가능' : '편집 가능 — 누르면 잠금';
    $('imWrap').classList.toggle('locked', !!on);
  }

  /* ═════════ GPX ═════════ */
  /** 줄이기(Douglas–Peucker): 모양은 그대로 두고 점 수만 줄임. 점이 MAX_PTS 이하가 될 때까지 허용 오차를 키움 */
  function simplify(P) {
    if (P.length <= 2) return P.slice();
    const lat0 = P[0][0] * Math.PI / 180, kx = 111320 * Math.cos(lat0), ky = 110540;
    const xy = P.map(p => [p[1] * kx, p[0] * ky]);
    let tol = 2, keep = null;
    for (let i = 0; i < 10; i++) {
      keep = dp(xy, tol);
      if (keep.length <= MAX_PTS) break;
      tol *= 2.5;
    }
    return keep.map(i => P[i]);
  }
  function dp(xy, tol) {
    const n = xy.length, flag = new Uint8Array(n); flag[0] = flag[n - 1] = 1;
    const stack = [[0, n - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const ax = xy[a][0], ay = xy[a][1], dx = xy[b][0] - ax, dy = xy[b][1] - ay, L = dx * dx + dy * dy;
      let dmax = 0, idx = -1;
      for (let i = a + 1; i < b; i++) {
        const px = xy[i][0], py = xy[i][1];
        let d;
        if (L === 0) d = Math.hypot(px - ax, py - ay);
        else { const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)); d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy)); }
        if (d > dmax) { dmax = d; idx = i; }
      }
      if (dmax > tol && idx > 0) { flag[idx] = 1; stack.push([a, idx], [idx, b]); }
    }
    const out = []; for (let i = 0; i < n; i++) if (flag[i]) out.push(i);
    return out;
  }
  function parseGpx(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('GPX 파일 형식이 올바르지 않습니다.');
    const take = (tag) => [...doc.getElementsByTagNameNS('*', tag)].map(n => [parseFloat(n.getAttribute('lat')), parseFloat(n.getAttribute('lon'))])
      .filter(p => isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
    let P = take('trkpt'), kind = '트랙';
    if (P.length < 2) { P = take('rtept'); kind = '경로'; }
    if (P.length < 2) { P = take('wpt'); kind = '지점'; }
    P = P.filter((p, i) => !i || p[0] !== P[i - 1][0] || p[1] !== P[i - 1][1]);     // 같은 자리 연속 점 제거
    if (P.length < 2) throw new Error('GPX 파일에서 선(점 2개 이상)을 찾지 못했습니다.');
    return { pts: P, kind };
  }
  function importGpx(file) {
    if (!file) return;
    if (locked()) return;
    if (!/\.gpx$/i.test(file.name) && !confirm('확장자가 .gpx 가 아닙니다. 그래도 읽어 볼까요?')) return;
    const fr = new FileReader();
    fr.onerror = () => U.toast('파일을 읽지 못했습니다.');
    fr.onload = () => {
      try {
        const g = parseGpx(String(fr.result || ''));
        if (pts().length >= 2 && !confirm('지금 그린 선이 사라지고 불러온 선으로 바뀝니다. 계속할까요?')) return;
        let km = 0;
        for (let i = 1; i < g.pts.length; i++) km += KMap.km({ lat: g.pts[i - 1][0], lng: g.pts[i - 1][1] }, { lat: g.pts[i][0], lng: g.pts[i][1] });
        const s = simplify(g.pts).map(p => [+p[0].toFixed(6), +p[1].toFixed(6)]);
        pushHist();
        st.line = { pts: s, base: { n: s.length, km } };
        save(); lineRender();
        if (map) KMap.fit(map, s.map(p => ({ lat: p[0], lng: p[1] })));
        U.toast(`${g.kind} ${g.pts.length.toLocaleString()}점${s.length < g.pts.length ? ` → ${s.length.toLocaleString()}점으로 줄여` : ''} 불러왔습니다. 총 ${fmtDist(km * 1000)}`);
      } catch (e) { U.toast(e.message || String(e)); }
    };
    fr.readAsText(file);
  }
  function exportGpx() {
    const P = pts();
    if (P.length < 2) return U.toast('내보낼 선이 없습니다. 먼저 선을 그리거나 GPX 파일을 불러오세요.');
    const t = new Date(), name = `임장동선 ${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="단지 아틀라스" xmlns="http://www.topografix.com/GPX/1/1">\n'
      + `<trk><name>${esc(name)}</name><trkseg>\n${P.map(p => `<trkpt lat="${p[0].toFixed(6)}" lon="${p[1].toFixed(6)}"/>`).join('\n')}\n</trkseg></trk>\n</gpx>\n`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml' })); a.download = `임장동선_${U.stamp()}.gpx`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    U.toast(`선 ${P.length.toLocaleString()}점을 GPX 로 저장했습니다. (고도·시간 없음)`);
  }

  /* ═════════ 내 위치 ═════════ */
  function myLocation() {
    if (!navigator.geolocation) return U.toast('이 브라우저는 위치 찾기를 지원하지 않습니다.');
    msg('📍 내 위치 찾는 중… (위치 허용을 물으면 "허용")');
    navigator.geolocation.getCurrentPosition((p) => {
      const ll = { lat: p.coords.latitude, lng: p.coords.longitude };
      map.setLevel(4); map.setCenter(LL(ll));
      if (myDot) myDot.setMap(null);
      const el = document.createElement('div'); el.className = 'cxme'; el.title = '내 위치';
      myDot = new kakao.maps.CustomOverlay({ position: LL(ll), content: el, zIndex: 10 }); myDot.setMap(map);
      progress();
    }, () => { progress(); U.toast('위치를 가져오지 못했습니다. 브라우저의 위치 허용을 확인하세요.'); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 });
  }

  /* ═════════ 지도가 멈추면: 위치 저장 → 가운데 지역 불러오기 → 시설 다시 찾기 ═════════ */
  function onIdle() {
    if (!map) return;
    const c = map.getCenter();
    st.view = { lat: c.getLat(), lng: c.getLng(), level: map.getLevel() }; save();
    declutterSoon();
    clearTimeout(idleTimer);
    idleTimer = setTimeout(async () => {
      if (st.auto && st.layers.cx && map.getLevel() <= 7) {
        const r = await regionOfPoint(c.getLat(), c.getLng());
        if (r) { centerDong = r.dong; if (!st.codes.includes(r.code) || !loaded.has(r.code)) addRegion(r.code); }
      }
      refreshFac();
    }, 450);
  }

  /* ═════════ 화면 ═════════ */
  function build() {
    root.innerHTML = `
<div class="im-wrap" id="imWrap" data-lv="5">
  <div class="im-map" id="imMap"></div>
  <div class="im-top">
    <div class="im-row1">
      <div class="im-chips" id="imChips">${CHIPS.map(c => `<button type="button" class="im-chip" data-k="${c[0]}"><span class="bx"></span>${c[1]}<em></em></button>`).join('')}</div>
      <div class="im-btns">
        <button type="button" id="imBtnLoc" title="내 위치">📍</button>
        <button type="button" id="imBtnMenu">☰ 도구</button>
      </div>
    </div>
    <div class="im-leg" id="imLeg" hidden><b>🏫 중학교</b> <i class="b-hi"></i>90%↑ <i class="b-md"></i>80~90% <i class="b-lo"></i>80%↓ <i class="b-no"></i>자료없음 <small>글자: 학교(학업성취도,특목고 진학률) · 2016년 아실</small></div>
    <div class="im-menu" id="imMenu" hidden>
      <div class="im-mrow"><span class="t">지도 종류</span>
        <span class="im-seg im-mt" id="imMt"><button type="button" data-mt="road">일반</button><button type="button" data-mt="sky">위성</button><button type="button" data-mt="hybrid">혼합</button></span>
      </div>
      <div class="im-mrow"><button type="button" id="imBtnFilter">⚙ 단지 필터 열기</button></div>
      <div class="im-mrow"><span class="t">선 설정</span>
        <label class="im-ck">거리 표시
          <select id="imKm"><option value="0">끄기</option><option value="0.5">0.5km</option><option value="1">1km</option><option value="2">2km</option><option value="5">5km</option><option value="c">직접 입력</option></select>
        </label>
        <span id="imKmCW" hidden><input type="number" id="imKmC" min="0.1" step="0.1" inputmode="decimal"> km</span>
        <label class="im-ck"><input type="checkbox" id="imSeg"> 구간 거리</label>
        <label class="im-ck"><input type="checkbox" id="imArrow"> 방향 화살표</label>
      </div>
      <div class="im-mrow"><span class="t">중학교 핀</span>
        <label class="im-ck"><input type="checkbox" id="imMidVal"> 값 글자 표시 (대왕중(97.6%,1.8%))</label>
      </div>
      <div class="im-mrow"><span class="t">GPX</span>
        <button type="button" id="imBtnExp">⬇ 내보내기</button>
        <button type="button" id="imBtnImp">⬆ 불러오기</button>
        <input type="file" id="imFile" hidden>
      </div>
    </div>
  <div class="im-filter" id="imFilter" hidden>
    <div class="im-fh"><b>단지 필터</b><button type="button" data-act="close" aria-label="닫기">✕</button></div>
    <div class="im-fs"><span class="t">지역 <small>(최대 ${MAX_REG}곳)</small></span>
      <div class="im-regchips" id="imRegs"></div>
      <div class="im-regadd"><select id="imSido"></select><select id="imSgg"></select><button type="button" id="imRegAdd">추가</button></div>
      <label class="im-ck"><input type="checkbox" id="imAuto"> 지도를 옮기면 가운데 지역을 자동으로 추가</label>
    </div>
    <div class="im-fs"><span class="t">세대수 이상</span>
      <div class="im-row"><input type="number" id="imHh" min="0" step="50" inputmode="numeric"><span>세대</span></div>
      <div class="im-seg" id="imHhQ">${HHS.map(h => `<button type="button" data-hh="${h[0]}">${h[1]}</button>`).join('')}</div>
    </div>
    <div class="im-fs"><span class="t">평형 <small>(최근 3년 거래가 있는 단지 기준)</small></span>
      <div class="im-seg" id="imPys">${PYC.map(p => `<button type="button" data-py="${p[0]}">${p[1]}</button>`).join('')}</div>
    </div>
    <div class="im-fs"><span class="t">연식</span>
      <select id="imAge">${AGES.map(a => `<option value="${a[0]}">${a[1]}</option>`).join('')}</select>
    </div>
    <div class="im-fs">
      <label class="im-ck"><input type="checkbox" id="imUnk"> 세대수 모르는 단지도 보기 (흐리게)</label>
      <label class="im-ck"><input type="checkbox" id="imTrk"> ★ 시세트래킹·랜드마크 단지만 보기</label>
    </div>
    <div class="im-fs im-ff"><span id="imCount"></span><button type="button" id="imReset">필터 초기화</button></div>
  </div>
  </div>
  <div class="im-bar" id="imBar">
    <button type="button" id="imBtnLock" title="편집 잠금 (실수로 점이 찍히는 것 방지)">🔓</button>
    <button type="button" id="imBtnDraw">✏️ 선 그리기</button>
    <button type="button" id="imBtnUndo" title="되돌리기 (Ctrl+Z)">↩</button>
    <button type="button" id="imBtnRedo" title="다시 실행 (Ctrl+Y)">↪</button>
    <button type="button" id="imBtnClear" title="선 지우기">🗑</button>
    <span class="im-tot" id="imTot">선 없음</span>
  </div>
  <div class="im-msg" id="imMsg" hidden></div>
</div>`;
    const sidos = [...new Set(regList.map(r => r[1]))];
    $('imSido').innerHTML = sidos.map(s => `<option>${esc(s)}</option>`).join('');
    sggFill();
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    $('imFile').addEventListener('change', (e) => { importGpx(e.target.files && e.target.files[0]); e.target.value = ''; });
    syncUi();
  }
  function sggFill() {
    const s = $('imSido').value;
    $('imSgg').innerHTML = regList.filter(r => r[1] === s).map(r => `<option value="${r[0]}">${esc(r[2])}</option>`).join('');
  }
  function regChips() {
    const el = $('imRegs'); if (!el) return;
    el.innerHTML = st.codes.length
      ? st.codes.map(c => { const r = regs.get(c); return `<span class="rc">${esc(r ? r[2] : c)}<button type="button" data-drop="${c}" aria-label="빼기">✕</button></span>`; }).join('')
      : '<small>아직 없음 — 지도를 움직이면 자동으로 들어옵니다</small>';
  }
  /** 저장된 값을 화면 단추에 반영 */
  function syncUi() {
    CHIPS.forEach(c => { const b = document.querySelector(`#imChips [data-k="${c[0]}"]`); if (b) b.classList.toggle('on', !!st.layers[c[0]]); });
    $('imHh').value = st.f.hh;
    document.querySelectorAll('#imHhQ button').forEach(b => b.classList.toggle('on', +b.dataset.hh === +st.f.hh));
    document.querySelectorAll('#imPys button').forEach(b => b.classList.toggle('on', st.f.pys.includes(b.dataset.py)));
    $('imAge').value = String(st.f.age); $('imUnk').checked = !!st.f.unk; $('imTrk').checked = !!st.f.trk;
    $('imMidVal').checked = st.midVal !== 0; $('imLeg').hidden = !st.layers.mid;
    $('imAuto').checked = !!st.auto; $('imSeg').checked = !!st.seg; $('imArrow').checked = !!st.arrow;
    $('imKm').value = String(st.km); $('imKmC').value = st.kmc; $('imKmCW').hidden = st.km !== 'c';
    document.querySelectorAll('#imMt button').forEach(b => b.classList.toggle('on', b.dataset.mt === st.mt));
    setLock(!!st.lock);
    regChips();
  }
  async function filterChanged() {
    save(); syncUi();
    if (st.f.pys.length) { msg('평형 정보 불러오는 중…'); await Promise.all(st.codes.map(ensureTrades)); }
    redraw();
  }
  function onClick(e) {
    const t = e.target;
    const chip = t.closest('#imChips .im-chip');
    if (chip) {
      const k = chip.dataset.k; st.layers[k] = st.layers[k] ? 0 : 1; save(); syncUi();
      if (k === 'cx') { redraw(); if (st.layers.cx) onIdle(); } else refreshFac();
      return;
    }
    if (t.closest('#imBtnMenu')) { const m = $('imMenu'); m.hidden = !m.hidden; $('imFilter').hidden = true; $('imBtnMenu').classList.toggle('on', !m.hidden); return; }
    if (t.closest('#imBtnFilter')) { $('imMenu').hidden = true; $('imBtnMenu').classList.remove('on'); const f = $('imFilter'); f.hidden = !f.hidden; return; }
    if (t.closest('#imFilter [data-act="close"]')) { $('imFilter').hidden = true; return; }
    if (t.closest('#imBtnLoc')) return myLocation();
    if (t.closest('#imBtnDraw')) return setDrawing(!drawing);
    if (t.closest('#imBtnLock')) return setLock(!st.lock);
    if (t.closest('#imBtnUndo')) return undo();
    if (t.closest('#imBtnRedo')) return redo();
    const mt = t.closest('#imMt [data-mt]');
    if (mt) { st.mt = mt.dataset.mt; save(); applyMt(); syncUi(); return; }
    if (t.closest('#imBtnClear')) return clearLine();
    if (t.closest('#imBtnExp')) return exportGpx();
    if (t.closest('#imBtnImp')) { $('imFile').click(); return; }
    const drop = t.closest('[data-drop]');
    if (drop) { dropRegion(drop.dataset.drop); save(); regChips(); redraw(); return; }
    if (t.closest('#imRegAdd')) { const c = $('imSgg').value; if (c) goRegion(c); return; }
    const hq = t.closest('#imHhQ [data-hh]');
    if (hq) { st.f.hh = +hq.dataset.hh; return filterChanged(); }
    const py = t.closest('#imPys [data-py]');
    if (py) { const k = py.dataset.py, i = st.f.pys.indexOf(k); if (i >= 0) st.f.pys.splice(i, 1); else st.f.pys.push(k); return filterChanged(); }
    if (t.closest('#imReset')) { st.f = JSON.parse(JSON.stringify(DEF.f)); return filterChanged(); }
  }
  function onChange(e) {
    const t = e.target;
    if (t.id === 'imSido') return sggFill();
    if (t.id === 'imHh') { st.f.hh = Math.max(0, parseInt(t.value, 10) || 0); return filterChanged(); }
    if (t.id === 'imAge') { st.f.age = +t.value || 0; return filterChanged(); }
    if (t.id === 'imUnk') { st.f.unk = t.checked ? 1 : 0; return filterChanged(); }
    if (t.id === 'imTrk') { st.f.trk = t.checked ? 1 : 0; return filterChanged(); }
    if (t.id === 'imAuto') { st.auto = t.checked ? 1 : 0; save(); if (st.auto) onIdle(); return; }
    if (t.id === 'imKm') { st.km = t.value; save(); syncUi(); lineRender(); return; }
    if (t.id === 'imKmC') { const v = parseFloat(t.value); st.kmc = isFinite(v) && v > 0 ? Math.max(0.05, v) : 1; save(); syncUi(); lineRender(); return; }
    if (t.id === 'imMidVal') { st.midVal = t.checked ? 1 : 0; save(); midRepaint(); return; }
    if (t.id === 'imArrow') { st.arrow = t.checked ? 1 : 0; save(); lineRender(); return; }
    if (t.id === 'imSeg') { st.seg = t.checked ? 1 : 0; save(); lineRender(); return; }
  }
  function applyMt() {
    if (!map) return;
    const T = kakao.maps.MapTypeId, id = st.mt === 'sky' ? T.SKYVIEW : st.mt === 'hybrid' ? T.HYBRID : T.ROADMAP;
    try { map.setMapTypeId(id); } catch (e) { /* 무시 */ }
  }
  /** 글자 크기 배율(body zoom)이 1 이 아니면 카카오 지도의 클릭 좌표가 배율만큼 어긋남 → 지도 칸만 1/배율로 되돌리고, 위 도구 줄은 다시 배율을 곱해 글자 크기를 유지 */
  function zoomFix() {
    const w = $('imWrap'); if (!w) return;
    const z = parseFloat(getComputedStyle(document.body).zoom) || 1;
    w.style.zoom = z !== 1 ? String(1 / z) : '';
    const phone = window.matchMedia && window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
    const c = phone ? 1 : z;                                  // 휴대폰에서는 도구 상자 글자를 100%로 (지도를 덜 가리게)
    w.querySelectorAll('.im-top, .im-msg, .im-bar').forEach(e => { e.style.zoom = c !== 1 ? String(c) : ''; });
  }
  function fitHeight() {
    zoomFix();
    const w = $('imWrap'); if (!w) return;
    const top = w.getBoundingClientRect().top;
    w.style.height = Math.max(420, window.innerHeight - top - 12 - (document.body.classList.contains('mnav-open') ? 70 : 0)) + 'px';      // 폰 하단 탭바가 켜져 있으면 그만큼 뺌
  }

  /* ═════════ 시작·열기 ═════════ */
  async function init() {
    const saved = Store.get(SK, {}) || {};
    st = Object.assign(JSON.parse(JSON.stringify(DEF)), saved);
    st.layers = Object.assign({ ...DEF.layers }, saved.layers || {});
    st.f = Object.assign({ ...DEF.f }, saved.f || {}); st.f.pys = Array.isArray(st.f.pys) ? st.f.pys : [];
    st.codes = Array.isArray(st.codes) ? st.codes : [];
    SchoolKit.onLoad(midRepaint);                                  // 학교 자료가 도착하면 중학교 핀 색·글자를 다시 칠함
    regList = await Data.regions(); regs = new Map(regList.map(r => [r[0], r]));
    namesP = Data.names().catch(() => null);
    st.codes = st.codes.filter(c => regs.has(c));
    build();
    document.addEventListener('keydown', (e) => {
      if (!visible() || !(e.ctrlKey || e.metaKey)) return;
      const tg = e.target, tn = tg && tg.tagName;
      if (tn === 'INPUT' || tn === 'TEXTAREA' || tn === 'SELECT' || (tg && tg.isContentEditable)) return;
      const k = (e.key || '').toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    });
    window.addEventListener('resize', () => { if (visible()) { fitHeight(); if (map) map.relayout(); declutterSoon(); } });
  }
  async function open() {
    if (!inited) inited = init();
    await inited;
    fitHeight();
    if (map) { map.relayout(); redraw(); refreshFac(); return; }
    if (!KMap.ready()) return msg(KMap.needKeyHtml);
    try { await KMap.load(); } catch (e) { return msg(esc(e.message || String(e))); }
    const v = st.view;
    map = KMap.create($('imMap'), v ? { lat: v.lat, lng: v.lng } : { lat: 37.5665, lng: 126.978 }, v ? v.level : 5);
    geocoder = new kakao.maps.services.Geocoder();
    places = new kakao.maps.services.Places();
    kakao.maps.event.addListener(map, 'idle', onIdle);
    kakao.maps.event.addListener(map, 'zoom_changed', declutterSoon);
    kakao.maps.event.addListener(map, 'click', (ev) => {
      if (drawing && ev && ev.latLng) return addPoint(ev.latLng.getLat(), ev.latLng.getLng());
      hideBubble();
      const f = $('imFilter'); if (f && !f.hidden) f.hidden = true;
      const mn = $('imMenu'); if (mn && !mn.hidden) { mn.hidden = true; $('imBtnMenu').classList.remove('on'); }
    });
    applyMt();
    fitHeight(); map.relayout();
    lineRender();
    const saved = st.codes.slice(); st.codes = [];
    for (const c of saved) addRegion(c);
    redraw();
    onIdle();
  }
  const reload = () => { if (!inited) return; const saved = Store.get(SK, null); if (saved) { st.line = saved.line || null; if (map) lineRender(); } };

  return { open, reload };
})();
