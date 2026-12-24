/* ─────────────────────────────────────────────────────────
   onepan.js — [한판정리] 탭 : 수도권 단지를 한 장의 판에 "가격대별로" 늘어놓는 탭
   · 가로 = 지역 (서울 급지순 → 경기 급지순, 급지 이름은 표시하지 않음 · 순서는 설정에서 바꿈)
   · 세로 = 억대 칸 (네이버 매매 호가 기준 · 기본 1억 단위 · 폭 또는 경계를 직접 정함)
   · 카드 = 단지명·연식·세대수 / 평형·매매 호가·전세 호가 — 호가가 없으면 판 아래 "호가 없음" 칸
   · 다른 탭과 완전히 독립: 이 탭은 자기 저장 공간만 쓰고, 시세트래킹 등 다른 탭 기록은 읽기만 합니다.
   저장 위치: apt.onepan.v1 (단지 — { 네이버번호: 단지 }) · apt.onepanOpts.v1 (지역 순서·억대 칸·필터·올린 기록)
     둘 다 자동 동기화·백업·안전 보관(복구 지점)에 들어갑니다.
   단계: 0단계(뼈대·빈 판) → 1단계(단지 넣기·평형 넣고 빼기) → 2단계(엑셀로 호가 넣기) → 3단계(지역 전체) → 4단계(시세트래킹 보기) → 5단계(설정·휴대폰)
   2026.12 가격대·지역 거르기: 억대 칸을 직접 눌러 가격대 고르기 · 빈 줄 저절로 접기 · 머리글/판 위 🔎 표시로 지역 고르기(검색·보기/숨기기) · 접기
     ("투자금 ○억 이하" 칸은 이 기능으로 바뀜 — 아래 '가격대·지역 거르기' 부분)
   2026.12 빈 값 채우기 (🔴 채우기 ▾): 매매 호가가 없으면 최근 매매 실거래(빨강·날짜) · 전세 호가가 없으면 지난 전세 호가(주황) → 전세 실거래(빨강)
     매매가 실거래인 카드는 전세도 빨강(출처 글자는 그대로). 기간 안에 없으면 "최근거래 없음"/"전세 없음" · 매매 값이 없는 카드는 맨 아래 "가격 없음" 줄
     계산은 js/onepan-core.js (휴대폰과 같이 씀) · 채운 값은 저장하지 않아요
   2026.12 버튼 정리: 판 위 권역 칩(서울·경기·인천·5대 광역시·중소도시, 수도권 묶음) · 버튼 줄 하나(검색·평형·필터·보기·기록·비교·가져오기·내보내기·⚙·?)
     메뉴를 누르면 바로 아래 펼침 칸 · 켜진 필터는 작은 칩(✕로 끄기) · 수집 도우미가 연결되면 ①② 엑셀 버튼은 숨김 · 버튼 id 는 예전 그대로
   ───────────────────────────────────────────────────────── */
const OnePan = (() => {
  const root = document.getElementById('tab-onepan');
  if (!root) return {};
  const esc = (s) => U.esc(s);
  const rnm = (it) => { const r = it.key ? String(it.key).split('|').slice(2).join('|') : ''; return r && r.replace(/\s/g, '') !== String(it.nm).replace(/\s/g, '') ? ` (실거래 이름 ${esc(r)})` : ''; };
  /* 계산 부분은 js/onepan-core.js (휴대폰 화면과 같이 씀) — 상태는 S.items · S.opts · S.regMap */
  const C = OnePanCore, S = C.S;
  const { KEY, SEOUL, GG, DEF_ORDER, DEF_OPTS, load, ymOfAt, ymAdd, ymShort, hist, ymsOf, recOf, migrate, syncQ, pickView, pickCmp, rentAlt, viewQ, enrich, noteOf, setNote, passNote, passInv, save, saveOpts, bands, fmt, binOf, eok, KIND, nvLink, pyeongsOf, fromFinder, passItem, passG, trkCards, cards, bandIdx, rowOf, monthsAll, cmpName, cmpOf, SORTS, sortCards, ymLabel, nowYm, rowId, regName, readResult, fromNaver, plan, applyRows, OKEY,
    SIDO, SIDO_ORDER, sidoKey, sidoOf, regRaw, regDup, jitOf, readMany, planMany, applyMany, chgLatest, nowStr } = C;

  let inited = false;
  let CHG = null;                       // 가장 최근 올리기의 바뀐 카드 { e, map } (🔄 이번에 바뀜 표시)

  /* ═════════ 권역 (2026.12 버튼 정리): 판 위 칩 한 줄 — 서울 · 경기 · 인천 · 부산 · 대구 · 대전 · 광주 · 울산 · 중소도시 ═════════
     · 수도권 = 서울+경기+인천 묶음 단추 · 여러 개 같이 고를 수 있음 · 아무것도 안 고르면 전체
     · 중소도시 = 수도권과 5대 광역시를 뺀 나머지 전부 (세종·50만 이상 도시 포함)
     · 고른 권역은 기기마다 따로 기억 (apt.onepanRgn.v1 — 자동 동기화 안 함)
     · 판·가격순 표·한판 엑셀·한판 이미지·① 수집용 엑셀(처음 고른 지역)·📋 수집 현황에 같이 적용 */
  const RGN = [['sl', '서울', '11'], ['gg', '경기', '41'], ['ic', '인천', '28'], ['bs', '부산', '26'], ['dg', '대구', '27'], ['dj', '대전', '30'], ['gj', '광주', '29'], ['us', '울산', '31'], ['etc', '중소도시', '']];
  const RGN_METRO = ['sl', 'gg', 'ic'];
  const RGN_NAME = Object.fromEntries(RGN.map(([k, n]) => [k, n]));
  const RGN_OF_SIDO = Object.fromEntries(RGN.filter(r => r[2]).map(([k, , sd]) => [sd, k]));
  const RGN_RANK = Object.fromEntries(RGN.map(([k], i) => [k, i]));
  const RKEY = 'apt.onepanRgn.v1';
  /** 지역코드 → 권역 키 */
  const rgOf = (code) => RGN_OF_SIDO[sidoKey(code)] || 'etc';   // 2026.12 광주 고침: 새 코드(12xxx)도 광주로
  let RSEL = new Set();
  function rgLoad() { const v = Store.get(RKEY, []); RSEL = new Set((Array.isArray(v) ? v : []).filter(k => RGN_NAME[k])); }
  function rgSave() { Store.set(RKEY, [...RSEL]); }
  /* ═════════ 🏡 앞마당 체크 (2026.12): [앞마당] 탭(yardmap.js)에서 색이 켜진 박스(on)의 지역만 보기 ═════════
     · 앞마당 탭 저장값 apt.yardmap.v1 을 읽기만 함 (박스 = "시도|시군구" 이름 → 지역 목록에서 지역코드로 바꿈)
     · 한판정리 탭을 열 때마다 다시 읽음 → 앞마당 탭에서 켜고 끈 것이 바로 반영
     · 켜짐 상태는 권역 칩처럼 기기마다 따로 기억 (apt.onepanYard.v1 — 자동 동기화 안 함)
     · 권역 칩과 같이 켜면 둘 다 맞는 지역만 (예: 앞마당 + 서울 = 서울 안의 앞마당) */
  const YKEY = 'apt.onepanYard.v1';
  let YON = false, YSET = new Set(), YN = 0, YNONE = true;
  function ydLoad() { YON = Store.get(YKEY, false) === true; }
  function ydSave() { Store.set(YKEY, YON); }
  function ydRead() {
    const st = Store.get('apt.yardmap.v1', null), ids = new Set();
    YNONE = !(st && Array.isArray(st.groups));
    if (!YNONE) st.groups.forEach(g => (g && Array.isArray(g.boxes) ? g.boxes : []).forEach(b => { if (b && b.on) ids.add(`${b.sido}|${b.sgg}`); }));
    YN = ids.size; YSET = new Set();
    for (const r of S.regMap.values()) if (ids.has(`${r[1]}|${r[2]}`)) YSET.add(String(r[0]));
  }
  /** 앞마당 지역인가 (앞마당 체크를 안 켰으면 모두) */
  const ydOk = (code) => !YON || YSET.has(String(code));
  /** 권역 칩이나 앞마당 체크 중 하나라도 켜져 있나 */
  const rgOn = () => RSEL.size > 0 || YON;
  /** 고른 권역 안의 지역인가 (안 골랐으면 모두) — 앞마당 체크도 같이 봄 */
  const rgOk = (code) => ydOk(code) && (!RSEL.size || RSEL.has(rgOf(code)));
  /** 고른 권역 이름 (+ 앞마당) — 화면·파일 이름용 */
  function rgLabel() { const r = rgLabelR(); return YON ? (r ? `앞마당+${r}` : '앞마당') : r; }
  /** 권역 칩만의 이름 (수도권 묶음은 "수도권"으로) */
  function rgLabelR() {
    if (!RSEL.size) return '';
    const ks = RGN.map(r => r[0]).filter(k => RSEL.has(k)), metro = RGN_METRO.every(k => RSEL.has(k));
    const rest = metro ? ks.filter(k => !RGN_METRO.includes(k)) : ks;
    return [...(metro ? ['수도권'] : []), ...rest.map(k => RGN_NAME[k])].join('+');
  }
  /** 판의 지역 순서: 설정에 있는 순서 그대로 + 설정에 없는 지역은 서울 → 경기 → 인천 → 광역시 → 중소도시 순으로 뒤에 */
  function columns() {
    const base = C.columns(), set = new Set(S.opts.order || []);
    const keep = base.filter(c => set.has(c)), extra = base.filter(c => !set.has(c));
    extra.sort((a, b) => RGN_RANK[rgOf(a)] - RGN_RANK[rgOf(b)] || String(a).localeCompare(String(b)));
    return keep.concat(extra);
  }

  /* ── 가로 지역 순서 바꾸기 (2026.12) — 머리글 ⠿ 끌기 · 자동 정렬 · 되돌리기
     · 순서는 S.opts.order 한 줄에 다 들어 있고, 권역마다 지역 코드가 달라서 대구를 옮겨도 부산·서울 순서는 그대로예요.
     · 정렬·되돌리기는 지금 판에 보이는 지역(VIEW_COLS)만 그 자리들 안에서 바꿔요. 설정은 apt.onepanOpts.v1 → 휴대폰과 자동 동기화 */
  let VIEW_COLS = [], LAST_LIST = [], ORD_UNDO = null;
  /** 판 열 순서 전체 = 설정 순서 + 아직 순서에 없는 지역(끝에) */
  function fullOrder() {
    const o = (S.opts.order || []).slice(), set = new Set(o);
    columns().forEach(c => { if (!set.has(c)) { o.push(c); set.add(c); } });
    return o;
  }
  function setOrder(next, msg) {
    ORD_UNDO = (S.opts.order || []).slice();
    S.opts.order = next; saveOpts(); render();
    const u = document.getElementById('opCsUndo'); if (u) u.disabled = false;
    if (msg) U.toast(msg);
  }
  function undoOrder() {
    if (!ORD_UNDO) return U.toast('되돌릴 순서 바꾸기가 없어요.');
    S.opts.order = ORD_UNDO; ORD_UNDO = null; saveOpts(); render();
    const u = document.getElementById('opCsUndo'); if (u) u.disabled = true;
    U.toast('가로 지역 순서를 바꾸기 전으로 되돌렸어요.');
  }
  const shortReg = (c) => String(regName(c));
  /** 한 열을 다른 열 앞(after=false)·뒤(after=true)로 */
  function moveCol(code, to, after) {
    if (!to || to === code) return;
    const o = fullOrder().filter(c => c !== code), i = o.indexOf(to); if (i < 0) return;
    o.splice(after ? i + 1 : i, 0, code);
    setOrder(o, `${shortReg(code)} 열을 ${shortReg(to)} ${after ? '뒤' : '앞'}로 옮겼어요.`);
  }
  /** 보이는 열 안에서 한 칸 옆으로 (d = -1 왼쪽 · 1 오른쪽 · -99 맨 앞) */
  function stepCol(code, d) {
    const v = VIEW_COLS, i = v.indexOf(code); if (i < 0) return;
    if (d === -99) { if (i > 0) moveCol(code, v[0], false); return; }
    const j = i + d; if (j < 0 || j >= v.length) return;
    moveCol(code, v[j], d > 0);
  }
  /** 머리글 ⠿ 를 잡고 옆으로 끌어 열 옮기기 (마우스·손가락 모두) — 놓은 머리글의 왼쪽 반이면 그 앞, 오른쪽 반이면 그 뒤 */
  let MV = null, MVJ = false;
  function colMoveWire() {
    const wrap = document.getElementById('opWrap'); if (!wrap || wrap.dataset.mv) return; wrap.dataset.mv = '1';
    const clear = () => wrap.querySelectorAll('.opmvL,.opmvR,.opmving').forEach(x => x.classList.remove('opmvL', 'opmvR', 'opmving'));
    const ghost = () => { let g = document.getElementById('opMvGhost'); if (!g) { g = document.createElement('div'); g.id = 'opMvGhost'; document.body.appendChild(g); } return g; };
    const stop = () => { clear(); document.body.classList.remove('opmvgo'); const g = document.getElementById('opMvGhost'); if (g) g.hidden = true; clearInterval(MV && MV.t); };
    wrap.addEventListener('pointerdown', (e) => {
      const g = e.target.closest('.opgrip'); if (!g || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      MV = { code: g.dataset.grip, id: e.pointerId, x0: e.clientX, x: e.clientX, moved: false, to: null, after: false, t: 0 };
      try { g.setPointerCapture(e.pointerId); } catch (_) { /* 없어도 됨 */ }
    });
    const mark = () => {
      const m = MV; if (!m) return; clear();
      wrap.querySelector(`thead th[data-code="${m.code}"]`)?.classList.add('opmving');
      m.to = null;
      for (const th of wrap.querySelectorAll('thead th[data-code]')) {        // 손가락이 아래 칸에 있어도 가로 위치로 그 열을 찾음
        const r = th.getBoundingClientRect(); if (m.x < r.left || m.x >= r.right) continue;
        if (th.dataset.code !== m.code) { m.to = th.dataset.code; m.after = m.x > r.left + r.width / 2; th.classList.add(m.after ? 'opmvR' : 'opmvL'); }
        break;
      }
    };
    document.addEventListener('pointermove', (e) => {
      const m = MV; if (!m || e.pointerId !== m.id) return;
      m.x = e.clientX;
      if (!m.moved) {
        if (Math.abs(e.clientX - m.x0) < 6) return;
        m.moved = true; document.body.classList.add('opmvgo');
        const g = ghost(); g.textContent = `⇆ ${shortReg(m.code)}`; g.hidden = false;
        m.t = setInterval(() => {                                               // 판 가장자리에 가면 옆으로 저절로 넘어감
          if (!MV) return; const r = wrap.getBoundingClientRect(), d = MV.x < r.left + 60 ? -24 : MV.x > r.right - 60 ? 24 : 0;
          if (d) { wrap.scrollLeft += d; mark(); }
        }, 40);
      }
      e.preventDefault();
      const g = ghost(); g.style.left = `${e.clientX + 12}px`; g.style.top = `${e.clientY + 12}px`;
      mark();
    }, { passive: false });
    const end = (e) => {
      const m = MV; if (!m || e.pointerId !== m.id) return;
      stop(); MV = null;
      MVJ = true; setTimeout(() => { MVJ = false; }, 0);                       // 놓을 때 생기는 click 무시
      if (e.type === 'pointerup' && m.moved && m.to) moveCol(m.code, m.to, m.after);
    };
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && MV) { stop(); MV = null; } });
  }
  /** 기본 순서 비교: 서울·경기는 내 급지순(기본 순서) → 그 밖은 권역 → 지역 코드(행정 순서) */
  let DEF_I = null;
  function defCmp(a, b) {
    DEF_I = DEF_I || new Map(DEF_ORDER.map((c, i) => [c, i]));
    const x = DEF_I.has(a), y = DEF_I.has(b);
    if (x && y) return DEF_I.get(a) - DEF_I.get(b);
    if (x !== y) return x ? -1 : 1;
    return RGN_RANK[rgOf(a)] - RGN_RANK[rgOf(b)] || String(a).localeCompare(String(b));
  }
  const CS_RO = { def: '기본 순서로', price: '비싼 순으로', count: '카드 많은 순으로' }, CS_IS = { def: '기본 순서예요', price: '비싼 순이에요', count: '카드 많은 순이에요' };
  /** 자동 정렬 — 지금 판에 보이는 지역만, 그 지역들이 있던 자리 안에서 */
  function sortCols(kind) {
    const v = VIEW_COLS.filter(c => c !== 'ALL');
    if (v.length < 2) return U.toast('정렬할 지역이 2곳 이상 보여야 해요.');
    const st = new Map(v.map(c => [c, []]));
    LAST_LIST.forEach(c => { const a = st.get(c.it.code); if (a && c.v != null && isFinite(c.v)) a.push(c.v); });
    const cnt = new Map(), med = new Map();
    LAST_LIST.forEach(c => { if (st.has(c.it.code)) cnt.set(c.it.code, (cnt.get(c.it.code) || 0) + 1); });
    st.forEach((a, c) => { if (!a.length) return; a.sort((x, y) => x - y); const m = a.length >> 1; med.set(c, a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2); });
    const by = {
      def: defCmp,
      price: (a, b) => (med.has(b) - med.has(a)) || ((med.get(b) || 0) - (med.get(a) || 0)) || defCmp(a, b),   // 값 없는 지역은 맨 뒤
      count: (a, b) => ((cnt.get(b) || 0) - (cnt.get(a) || 0)) || defCmp(a, b),
    }[kind];
    if (!by) return;
    const sorted = v.slice().sort(by);
    if (sorted.every((c, i) => c === v[i])) return U.toast(`이미 ${CS_IS[kind]}.`);
    const o = fullOrder(), slots = v.map(c => o.indexOf(c)).sort((a, b) => a - b);
    slots.forEach((p, i) => { o[p] = sorted[i]; });
    const scope = rgOn() ? (rgLabel() || '고른 권역') : '보이는 지역';
    setOrder(o, `${scope} ${v.length}곳을 ${CS_RO[kind]} 바꿨어요. (다른 권역 순서는 그대로 · ↶ 되돌리기 가능)`);
  }
  /** 권역 칩 그리기 — cnt = { 권역 키: 카드 수 } (다른 필터는 적용한 뒤, 권역은 적용하기 전) */
  function rgDraw(cnt, total) {
    const el = document.getElementById('opRgn'); if (!el) return;
    const metroN = RGN_METRO.reduce((a, k) => a + (cnt[k] || 0), 0), metroOn = RGN_METRO.every(k => RSEL.has(k));
    const b = (k, name, n, on, title) => `<button type="button" data-rg="${k}" class="${on ? 'on' : ''}${n ? '' : ' zero'}" aria-pressed="${on ? 'true' : 'false'}"${title ? ` title="${esc(title)}"` : ''}>${esc(name)} <small>${n.toLocaleString()}</small></button>`;
    const one = (k) => b(k, RGN_NAME[k], cnt[k] || 0, RSEL.has(k), k === 'etc' ? '수도권과 5대 광역시를 뺀 나머지 (세종·50만 이상 도시 포함)' : '');
    const yT = YNONE ? '앞마당 탭을 열어 지역 박스를 켜 주세요' : YN ? `앞마당 탭에서 색을 켠 지역 ${YN}곳만 보기${YSET.size < YN ? ` (지역 자료와 연결된 곳 ${YSET.size}곳)` : ''}` : '앞마당 탭에서 켠 지역이 없어요';
    el.innerHTML = `<button type="button" data-rg="yd" class="ydchip${YON ? ' on' : ''}${YN ? '' : ' zero'}" aria-pressed="${YON ? 'true' : 'false'}" title="${esc(yT)}">🏡 앞마당 <small>${YN}</small></button><span class="sep"></span>`
      + `<span class="lb">권역</span>${b('all', '전체', total, !RSEL.size, '모든 권역 보기')}${b('metro', '수도권', metroN, metroOn, '서울 · 경기 · 인천을 한꺼번에 켜고 꺼요')}<span class="sep"></span>`
      + RGN_METRO.map(one).join('') + '<span class="sep"></span>' + ['bs', 'dg', 'dj', 'gj', 'us'].map(one).join('') + '<span class="sep"></span>' + one('etc');
  }
  function rgClick(e) {
    const t = e.target.closest('button[data-rg]'); if (!t) return;
    const k = t.dataset.rg;
    if (k === 'yd') {
      if (!YON) { ydRead(); if (!YN) return U.toast(YNONE ? '앞마당 탭을 열어 지역 박스를 먼저 켜 주세요.' : '앞마당 탭에서 켠 지역이 없어요. 앞마당 탭에서 지역 박스를 먼저 켜 주세요.'); }
      YON = !YON; ydSave(); mPage = 0;
      t.classList.toggle('on', YON); t.setAttribute('aria-pressed', YON ? 'true' : 'false');
      return renderSoon();
    }
    if (k === 'all') RSEL.clear();
    else if (k === 'metro') { const on = RGN_METRO.every(x => RSEL.has(x)); RGN_METRO.forEach(x => (on ? RSEL.delete(x) : RSEL.add(x))); }
    else if (RSEL.has(k)) RSEL.delete(k); else RSEL.add(k);
    rgSave(); mPage = 0;
    const metroOn = RGN_METRO.every(x => RSEL.has(x));                         // 누르자마자 칩 색부터 (그리기는 잠깐 뒤 한 번)
    document.querySelectorAll('#opRgn button[data-rg]:not([data-rg="yd"])').forEach(x => { const r = x.dataset.rg, on = r === 'all' ? !RSEL.size : r === 'metro' ? metroOn : RSEL.has(r); x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    renderSoon();
  }

  /* ── 버튼 줄 메뉴 → 바로 아래 펼침 칸 (한 번에 하나) ── */
  let PANE = null, HELP = false, SHOW12 = false;
  const HKEY = 'apt.onepanHelp.v1';
  const PANE_T = { flt: '필터 — 보기만 바꿔요 (넣어 둔 단지·호가는 그대로)', view: '보기 — 판 모양·세로 기준·카드 표시', hist: '기록·비교 — 달별 기록과 지난 호가 비교',
    imp: '가져오기 — 한판에 단지·호가 넣기', exp: '내보내기 — 지금 판을 파일로', more: '메뉴' };
  function pane(k) {
    PANE = k && k !== PANE ? k : null;
    const p = document.getElementById('opPnl'); if (!p) return;
    p.hidden = !PANE;
    p.querySelectorAll('.oppane').forEach(x => { x.hidden = x.dataset.pane !== PANE; });
    root.querySelectorAll('.opmain button[data-mn]').forEach(b => { const on = b.dataset.mn === PANE; b.classList.toggle('open', on); b.setAttribute('aria-expanded', on ? 'true' : 'false'); });
    document.getElementById('opPnlT').textContent = PANE ? PANE_T[PANE] || '' : '';
    if (PANE === 'imp') { extBadge(); dirBadge(); }
    barDraw();
  }
  function help(on) {
    HELP = !!on;
    const n = document.getElementById('opNote'), b = document.getElementById('opHelp');
    if (n) n.hidden = !HELP; if (b) b.classList.toggle('on', HELP);
  }
  /** 켜진 필터 칩의 ✕ */
  function chipOff(k) {
    const f = S.opts.f, f2 = S.opts.f2;
    if (k === 'g') { f.gmin = 0; f.gmax = 0; } else if (k === 'hh') f.hh = 0; else if (k === 'yr') f.yr = 0;
    else if (k === 'star') f2.star = false; else if (k === 'tag') f2.tag = ''; else if (k === 'surge') f2.surge = false;
    else if (k === 'trk') S.opts.trk = false; else if (k === 'cmpOnly') S.opts.cmpOnly = false; else if (k === 'vm') S.opts.vm = 0;
    else if (k === 'fill') { S.fill.sr.on = false; S.fill.rr.on = false; C.saveFill(); }
    saveOpts(); syncFilters(); renderSoon();
  }
  /** 가져오기 버튼의 숫자 = 도우미에 대기 중인 결과 + 폴더에 아직 안 올린 결과 */
  function impBadge() {
    const st = typeof ExtLink !== 'undefined' && ExtLink.on() ? ExtLink.info() : null;
    const n = ((st && st.pending) || []).length + (DIRN || 0);
    root.querySelectorAll('[data-bd="imp"],[data-bd="more"]').forEach(x => { x.textContent = n ? String(n) : ''; x.classList.toggle('on', n > 0); x.title = n ? `아직 안 넣은 수집 결과 ${n}개` : ''; });
  }
  /** 켜진 필터 칩 · 메뉴 숫자 · 오른쪽 상태 글자 (render 끝에 매번) */
  function barDraw() {
    const fcs = document.getElementById('opFcs'); if (!fcs) return;
    const f = S.opts.f, f2 = S.opts.f2 || {}, ch = [];
    const chip = (k, t) => ch.push(`<span class="fc">${esc(t)}<button type="button" data-opx="${k}" aria-label="${esc(t)} 끄기" title="끄기">✕</button></span>`);
    if (f.gmin || f.gmax) chip('g', `전용 ${f.gmin || ''}~${f.gmax || ''}㎡`);
    if (f.hh) chip('hh', `세대수 ${(+f.hh).toLocaleString()}세대 이상`);
    if (f.yr) chip('yr', `${f.yr}년 이후`);
    if (f2.star) chip('star', '★만');
    if (f2.tag) chip('tag', `#${f2.tag}`);
    if (f2.surge) chip('surge', '매물 급증·급감만');
    const nFlt = ch.length;
    if (S.opts.trk) chip('trk', `📈 시세트래킹 단지${S.opts.trkF ? ` · ${S.opts.trkF}` : ''}`);
    if (S.opts.cmp && S.opts.cmpOnly) chip('cmpOnly', '바뀐 카드만');
    if (S.opts.vm) chip('vm', `🗓 ${ymLabel(S.opts.vm)} 기록`);
    const nFill = (S.fill.sr.on ? 1 : 0) + (S.fill.rr.on ? 1 : 0);
    if (nFill) chip('fill', `🔴 빈 값 채우기${nFill > 1 ? ' 2' : ''}`);
    fcs.innerHTML = ch.length ? `<span>켜진 필터</span>${ch.join('')}` : '';
    const bdF = root.querySelector('[data-bd="flt"]'), nF = nFlt + (S.opts.trk ? 1 : 0);
    if (bdF) { bdF.textContent = nF ? String(nF) : ''; bdF.classList.toggle('on', nF > 0); }
    const bdH = root.querySelector('[data-bd="hist"]'), hT = S.opts.vm ? `${S.opts.vm % 100}월` : S.opts.cmp ? '비교' : '';
    if (bdH) { bdH.textContent = hT; bdH.classList.toggle('on', !!hT); }
    impBadge();
    const lay = { reg: '지역별', one: '한 줄', tbl: '가격순 표' }[S.opts.lay || 'reg'] || '지역별';
    document.getElementById('opState').textContent = `판 모양 ${lay} · 세로 기준 ${S.opts.axis === 'inv' ? '투자금' : S.opts.axis === 'real' ? `실거래(최근 ${S.opts.rper || 3}개월)` : '매매 호가'} · 기준 달 ${S.opts.vm ? ymLabel(S.opts.vm) : '최신'}${rgOn() ? ` · ${YON ? '' : '권역 '}${rgLabel()}` : ''}`;
    const rl = rgLabel();
    document.getElementById('opExpH').textContent = `한판 엑셀·이미지는 지금 화면(필터·가격대·지역 거르기)을 따라요.${rl ? ` 고른 ${YON ? '지역' : '권역'}(${rl})만 담기고, 파일 이름에 ${YON ? '그' : '권역'} 이름이 붙어요.` : ''}`;
    document.getElementById('opImpH').textContent = rl ? `① 수집용 엑셀 받기 창에는 고른 ${YON ? '지역' : '권역'}(${rl})의 지역이 미리 골라져 있어요.` : '';
  }

  function colName(code) {
    const r = S.regMap.get(code); if (!r) return code;
    const sgg = String(r[2] || ''), m = sgg.match(/^(\S+시)\s+(\S+구)$/);
    if (regDup(code)) return `${esc(sgg)}<small>${esc(sidoOf(code))}</small>`;      // 중구·남구처럼 겹치는 이름 → 시·도 작게
    return m ? `${m[2]}<small>${esc(m[1])}</small>` : esc(sgg);
  }


  /* ── 그리기 ── */
  function css() {
    if (document.getElementById('onepanCss')) return;
    const s = document.createElement('style'); s.id = 'onepanCss';
    s.textContent = `#tab-onepan .ophead{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:6px}
#tab-onepan .ophead h2{margin:0;font-size:18px}
#tab-onepan .opbar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin:6px 0}
#tab-onepan .opbar .fhost{position:relative;flex:1 1 280px;max-width:460px}
#tab-onepan .opbar input[type=search]{width:100%}
#tab-onepan .opbar input[type=number]{width:76px}
#tab-onepan .opbar label{font-size:13px;display:inline-flex;gap:4px;align-items:center}
#tab-onepan .opnote{font-size:12.5px;color:var(--sub,#8b949e);line-height:1.6;margin:0 0 8px}
#tab-onepan .opwrap{overflow:auto;max-height:calc(100vh - 250px);border:1px solid var(--line,#30363d);border-radius:10px}
#tab-onepan table.opboard{border-collapse:separate;border-spacing:0;font-size:12px;min-width:100%}
#tab-onepan .opboard th,#tab-onepan .opboard td{border-right:1px solid var(--line,#30363d);border-bottom:1px solid var(--line,#30363d);vertical-align:top;padding:4px}
#tab-onepan .opboard thead th{position:sticky;top:0;z-index:3;background:var(--card,#161b22);font-weight:700;text-align:center;min-width:132px;white-space:nowrap;line-height:1.25}
#tab-onepan .opboard thead th small{display:block;font-weight:400;font-size:10.5px;color:var(--sub,#8b949e)}
#tab-onepan .opboard th.band{position:sticky;left:0;z-index:2;background:var(--card,#161b22);text-align:right;white-space:nowrap;min-width:70px;font-weight:700}
#tab-onepan .opboard thead th.band{z-index:4}
#tab-onepan .opboard td{height:30px}
#tab-onepan .opboard tr.none th.band,#tab-onepan .opboard tr.none td{background:rgba(139,148,158,.08)}
#tab-onepan .opcard{display:block;width:100%;text-align:left;background:var(--panel2,#1c2128);border:1px solid var(--line,#30363d);border-left:3px solid var(--accent,#58a6ff);border-radius:7px;padding:4px 6px;margin:0 0 4px;color:var(--text);font-size:12px;line-height:1.35;cursor:pointer}
#tab-onepan .opcard:hover{border-color:var(--accent,#58a6ff)}
#tab-onepan .opcard b{font-size:12.5px}
#tab-onepan .opcard .m{color:var(--sub,#8b949e);font-size:11px}
#tab-onepan .opcard .p{display:block;font-size:11.5px}
#tab-onepan .opcard .p em{font-style:normal;font-weight:800}
.opbxpre button{width:auto!important;padding:3px 10px!important;font-size:12px;margin:0!important}
#tab-onepan .opcard .p2{display:block;font-size:10.5px;color:var(--sub,#8b949e)}
#tab-onepan .opcard small.alt{font-size:9.5px;color:var(--sub,#8b949e);margin-left:1px}
#tab-onepan .opcard .fr,#tab-onepan .opcard .fr em,#tab-onepan .opcard .fr small{color:#ef4444!important}
#tab-onepan .opcard .fo,#tab-onepan .opcard .fo small{color:#f59e0b!important}
#tab-onepan .opcard small.src{font-size:9.5px;margin-left:1px;font-weight:400}
#tab-onepan .opcard .nx{color:var(--sub,#8b949e)}
#tab-onepan .opfillm label{display:flex;gap:6px;align-items:center;white-space:nowrap}
#tab-onepan .opfillm select{font-size:12px;padding:1px 4px}
#tab-onepan .opfillm .fh{font-size:11px;color:var(--sub,#8b949e);margin:6px 0 0;white-space:normal;max-width:300px;line-height:1.45}
#tab-onepan #opFillB.on{border-color:#ef4444;color:#ef4444}
#tab-onepan .opseg{display:inline-flex;align-items:center;gap:0;font-size:13px}
#tab-onepan .opseg button{border-radius:0;padding:4px 10px;margin:0}
#tab-onepan .opseg button:first-of-type{border-radius:8px 0 0 8px;margin-left:6px}#tab-onepan .opseg button:last-of-type{border-radius:0 8px 8px 0;border-left:0}
#tab-onepan .opseg button.on{background:var(--accent,#58a6ff);border-color:var(--accent,#58a6ff);color:var(--on-accent,#fff);font-weight:700}
#tab-onepan .opcard .lx{display:block;font-size:10.5px;color:#d97706;opacity:.9}
#tab-onepan .opcard.noq{border-left-color:var(--sub,#8b949e);opacity:.85}
#tab-onepan .opcard.old{opacity:.55}
#tab-onepan .dl{font-size:10.5px;font-weight:700;white-space:nowrap}#tab-onepan .dl.up{color:#e5484d}#tab-onepan .dl.dn{color:#3e8bff}#tab-onepan .dl.same{color:var(--sub,#8b949e);font-weight:400}#tab-onepan .dl.nw{color:#16a34a}
#tab-onepan.trkmode .opcard{border-left-color:#30a46c}
#tab-onepan[data-size="s"] .opcard{font-size:11px;padding:2px 5px}#tab-onepan[data-size="s"] .opcard b{font-size:11.5px}#tab-onepan[data-size="s"] .opboard thead th{min-width:104px}
#tab-onepan[data-size="l"] .opcard{font-size:13.5px;padding:6px 8px}#tab-onepan[data-size="l"] .opcard b{font-size:14px}#tab-onepan[data-size="l"] .opboard thead th{min-width:170px}
#tab-onepan .oppager{display:flex;gap:6px;align-items:center;padding:6px;position:sticky;left:0;background:var(--card,#161b22);border-bottom:1px solid var(--line,#30363d)}
#tab-onepan .oppager select{flex:1;min-width:0}
#tab-onepan .oprgn{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:7px 10px;margin:4px 0 8px;border:1px solid var(--line,#30363d);border-radius:12px;background:var(--card,#161b22)}
#tab-onepan .oprgn .lb{font-size:12px;color:var(--sub,#8b949e);margin-right:2px;white-space:nowrap}
#tab-onepan .oprgn .sep{width:1px;height:20px;background:var(--line,#30363d);margin:0 2px;flex:none}
#tab-onepan .oprgn button{border-radius:999px;padding:4px 12px;font-size:13px;margin:0;width:auto;display:inline-flex;gap:5px;align-items:center;white-space:nowrap}
#tab-onepan .oprgn button small{font-size:11px;color:var(--sub,#8b949e);font-weight:400}
#tab-onepan .oprgn button.on{background:var(--accent,#58a6ff);border-color:var(--accent,#58a6ff);color:var(--on-accent,#fff);font-weight:700}
#tab-onepan .oprgn button.on small{color:inherit;opacity:.85}
#tab-onepan .oprgn button.zero:not(.on){opacity:.45}
#tab-onepan .oprgn button.ydchip.on{background:#2f9e6b;border-color:#2f9e6b;color:#fff}
#tab-onepan .opmain{margin:0 0 6px}
#tab-onepan:not(.capmode) .opcard{content-visibility:auto;contain-intrinsic-block-size:auto 46px}
#tab-onepan .opwrap.opbusy{opacity:.55;transition:opacity .12s}
#tab-onepan .opmain .grow{flex:1}
#tab-onepan .opmain .presets button{margin:0}
#tab-onepan .opmn{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
#tab-onepan .opmn.open{border-color:var(--accent,#58a6ff);color:var(--accent,#58a6ff);box-shadow:inset 0 0 0 1px var(--accent,#58a6ff)}
#tab-onepan .opmn.primary.open{color:var(--on-accent,#fff)}
#tab-onepan .opmn .bd{display:none;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--accent,#58a6ff);color:var(--on-accent,#fff);font-size:11px;font-weight:700;line-height:18px;text-align:center}
#tab-onepan .opmn .bd.on{display:inline-block}
#tab-onepan .opmn.primary .bd{background:#eab308;color:#111}
#tab-onepan .opmn-mo{display:none}
#tab-onepan #opSet,#tab-onepan #opHelp{min-width:36px;padding-left:0;padding-right:0;justify-content:center}
#tab-onepan #opHelp.on{border-color:var(--accent,#58a6ff);color:var(--accent,#58a6ff)}
#tab-onepan .oppnl{border:1px solid var(--accent,#58a6ff);border-radius:12px;padding:8px 12px 6px;margin:0 0 8px;background:var(--card,#161b22)}
#tab-onepan .oppnl[hidden],#tab-onepan .oppane[hidden]{display:none}
#tab-onepan .oppane{margin:2px 0 4px}
#tab-onepan .oppnlx{display:flex;align-items:center;gap:8px;border-top:1px dashed var(--line,#30363d);padding-top:5px;margin-top:4px}
#tab-onepan .oppnlx button{padding:3px 12px;font-size:12px}
#tab-onepan .opchips{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;font-size:12.5px;color:var(--sub,#8b949e);margin:0 0 8px}
#tab-onepan .opchips .fcs{display:inline-flex;flex-wrap:wrap;gap:6px;align-items:center}
#tab-onepan .opchips .fc{display:inline-flex;align-items:center;gap:2px;border:1px solid var(--line,#30363d);border-radius:999px;padding:1px 2px 1px 10px;background:var(--panel2,#1c2128);color:var(--text);white-space:nowrap}
#tab-onepan .opchips .fc button{border:0;background:none;padding:0 7px;margin:0;width:auto;color:var(--sub,#8b949e);font-size:12px;line-height:20px}
#tab-onepan .opchips .fc button:hover{color:#ef4444}
#tab-onepan .opchips .opst{margin-left:auto;text-align:right}
#tab-onepan .opnote #opNoteX{padding:1px 10px;font-size:12px;margin-left:4px}
@media (max-width:700px){#tab-onepan .opmn-pc{display:none!important}#tab-onepan .opmn-mo{display:inline-flex}#tab-onepan .oprgn{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}#tab-onepan .oprgn::-webkit-scrollbar{display:none}#tab-onepan .oprgn button,#tab-onepan .oprgn .lb{flex:none}#tab-onepan .opddm{position:fixed;left:8px;right:8px;top:auto}#tab-onepan .opwrap{max-height:calc(100vh - 170px)}#tab-onepan .opboard thead th{min-width:0;width:45%}#tab-onepan .opboard th.band{min-width:54px;font-size:11px}#tab-onepan .opbar .fhost{flex-basis:100%;max-width:none}#tab-onepan .opchips .opst{margin-left:0;text-align:left}}
#opSetDlg .ordlist{max-height:44vh;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:4px}
#opSetDlg .ordlist div{display:flex;gap:6px;align-items:center;padding:4px 6px;border-radius:6px;cursor:grab;font-size:13px}
#opSetDlg .ordlist div:hover{background:var(--hover)}#opSetDlg .ordlist div.drag{opacity:.4}#opSetDlg .ordlist div.over{box-shadow:inset 0 2px 0 var(--accent)}
#opSetDlg .ordlist .num{width:26px;color:var(--sub);text-align:right;font-size:11px}#opSetDlg .ordlist .grow{flex:1}
#opSetDlg .ordlist button{padding:1px 7px;font-size:12px}
#tab-onepan .opbar button:disabled,#tab-onepan .opbar input:disabled{opacity:.35;cursor:not-allowed}
#tab-onepan .optrk{background:rgba(48,164,108,.12);border:1px solid rgba(48,164,108,.4);border-radius:8px;padding:3px 8px}
#tab-onepan .opcard .tg{display:inline-block;font-size:10px;padding:0 4px;border-radius:5px;background:rgba(234,179,8,.18);color:#d97706;margin-left:3px;vertical-align:1px}
#opModal .opps{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:6px;margin:8px 0}
#opModal .opps label{display:flex;gap:6px;align-items:flex-start;border:1px solid var(--line);border-radius:8px;padding:6px 8px;font-size:13px;cursor:pointer}
#opModal .opps label small{display:block;color:var(--sub);font-size:11px}
#opModal .opps label.on{border-color:var(--accent);background:rgba(88,166,255,.08)}
#opModal table{width:100%;border-collapse:collapse;font-size:13px}#opModal td,#opModal th{padding:4px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
#opModal .up{color:#e5484d;font-weight:700}#opModal .dn{color:#3e8bff;font-weight:700}#opModal .nw{color:#16a34a;font-weight:700}
#opModal .tg{display:inline-block;font-size:10px;padding:0 4px;border-radius:5px;background:rgba(234,179,8,.18);color:#d97706}
#tab-onepan .opcard .st{color:#eab308;margin-right:2px}
#tab-onepan .opcard .tgu{display:inline-block;font-size:10px;padding:0 5px;border-radius:999px;background:rgba(88,166,255,.15);color:var(--accent,#58a6ff);margin-left:3px;vertical-align:1px}
#tab-onepan .opcard .sg{font-size:10.5px;font-weight:700}#tab-onepan .opcard .sg.up{color:#e5484d}#tab-onepan .opcard .sg.dn{color:#3e8bff}
#tab-onepan .opcard .rl{display:block;font-size:10.5px;color:var(--sub,#8b949e)}#tab-onepan .opcard .rl b.up{color:#e5484d}#tab-onepan .opcard .rl b.dn{color:#3e8bff}
#tab-onepan .opcard .mm{display:block;font-size:10.5px;color:var(--sub,#8b949e);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#tab-onepan .opdd{position:relative}
#tab-onepan .opddm{position:absolute;z-index:20;top:100%;left:0;margin-top:4px;background:var(--card,#161b22);border:1px solid var(--line,#30363d);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:5px;min-width:250px;box-shadow:0 8px 24px rgba(0,0,0,.35)}
#tab-onepan .opddm[hidden]{display:none}
#tab-onepan .opddm button{padding:3px 8px;font-size:12px}
#tab-onepan .opremind{background:rgba(234,179,8,.12);border:1px solid rgba(234,179,8,.45);border-radius:10px;padding:7px 10px;margin:4px 0 6px;font-size:13px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#tab-onepan .opremind[hidden]{display:none}
#tab-onepan .opremind button{padding:3px 9px;font-size:12px}
#tab-onepan .opboard thead th[data-code]{cursor:pointer}
#tab-onepan .opgrip{display:inline-block;cursor:grab;color:var(--sub,#8b949e);opacity:.5;padding:0 4px 0 0;font-size:12px;line-height:1;user-select:none;-webkit-user-select:none;touch-action:none;vertical-align:1px}
#tab-onepan .opboard thead th:hover .opgrip{opacity:1;color:var(--accent,#58a6ff)}
#tab-onepan .opboard thead th.opmving{opacity:.35}
#tab-onepan .opboard thead th.opmvL{box-shadow:inset 4px 0 0 var(--accent,#58a6ff)}
#tab-onepan .opboard thead th.opmvR{box-shadow:inset -4px 0 0 var(--accent,#58a6ff)}
body.opmvgo,body.opmvgo *{cursor:grabbing!important;user-select:none!important}
#opMvGhost{position:fixed;z-index:9000;pointer-events:none;padding:4px 10px;border-radius:8px;background:var(--accent,#58a6ff);color:var(--on-accent,#fff);font-size:12.5px;font-weight:700;box-shadow:0 6px 18px rgba(0,0,0,.35)}
#tab-onepan #opCsUndo{padding:4px 9px}
#tab-onepan .opboard th.fold{min-width:34px!important;max-width:40px;writing-mode:vertical-rl;padding:6px 2px;font-size:11px}
#tab-onepan .opboard td.fold{min-width:34px;max-width:40px;text-align:center;color:var(--sub);font-size:11px;cursor:pointer}
#tab-onepan .opcapbar,#tab-onepan .opcaptitle{display:none}
#tab-onepan.capmode .opcapbar{display:block;position:sticky;top:0;z-index:30;text-align:right;margin-bottom:4px}
#tab-onepan.capmode .opcaptitle{display:inline;font-weight:700;font-size:15px}
#tab-onepan.capmode .opbar,#tab-onepan.capmode .opnote,#tab-onepan.capmode #opSum,#tab-onepan.capmode .opremind,#tab-onepan.capmode .oppanel,#tab-onepan.capmode .oprgn,#tab-onepan.capmode .oppnl,#tab-onepan.capmode .opchips{display:none!important}
#tab-onepan.capmode .opwrap{max-height:none}
#opModal .opnoteui{display:flex;flex-direction:column;gap:6px;margin:8px 0;padding:8px;border:1px dashed var(--line);border-radius:8px}
#opModal .opnoteui #opNStar.on{color:#eab308;font-weight:700}
#opModal .optags{display:flex;flex-wrap:wrap;gap:4px}#opModal .optags button{padding:2px 8px;font-size:12px;border-radius:999px;width:auto}
#opModal .optags button.on{background:rgba(88,166,255,.18);border-color:var(--accent);color:var(--accent);font-weight:700}
#opModal .opnoteui textarea{width:100%;font-size:13px;resize:vertical}
#tab-onepan .oppanel{margin-top:12px;border:1px solid var(--line,#30363d);border-radius:10px;padding:8px 10px;background:var(--card,#161b22)}
#tab-onepan .oppanel[hidden]{display:none}
#tab-onepan .oppanel .ph{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}
#tab-onepan .oppanel .ph strong{font-size:14px;cursor:pointer}
#tab-onepan .oppanel .ph button{padding:3px 9px;font-size:12px}
#tab-onepan .oppanel .seg button{border-radius:0;margin:0;padding:3px 9px;font-size:12px}#tab-onepan .oppanel .seg button.on,#opModal .seg button.on{background:var(--accent,#58a6ff);color:var(--on-accent,#fff);border-color:var(--accent,#58a6ff);font-weight:700}
#tab-onepan .oppanel .seg button:first-child{border-radius:7px 0 0 7px}#tab-onepan .oppanel .seg button:last-child{border-radius:0 7px 7px 0}
#tab-onepan .gbox{position:relative;height:300px;margin-top:8px}
#tab-onepan .gchips{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
#tab-onepan .gchips span{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--line);border-radius:999px;padding:2px 4px 2px 9px;font-size:12px;cursor:pointer;user-select:none}
#tab-onepan .gchips span i{width:9px;height:9px;border-radius:50%;display:inline-block}
#tab-onepan .gchips span.off{opacity:.4}
#tab-onepan .gchips span button{padding:0 6px;font-size:11px;border:0;background:none}
#tab-onepan table.gtbl{border-collapse:collapse;font-size:12.5px;margin-top:8px;width:100%}
#tab-onepan .gtbl th,#tab-onepan .gtbl td{border-bottom:1px solid var(--line);padding:4px 8px;text-align:right;white-space:nowrap}
#tab-onepan .gtbl th{cursor:pointer;color:var(--sub)}#tab-onepan .gtbl td:first-child,#tab-onepan .gtbl th:first-child{text-align:left}
#tab-onepan .gtbl .up{color:#e5484d;font-weight:700}#tab-onepan .gtbl .dn{color:#3e8bff;font-weight:700}
#tab-onepan .gtbl a{cursor:pointer;color:var(--text);text-decoration:underline dotted}
#tab-onepan .opboard th.flash{outline:2px solid #eab308;outline-offset:-2px}
#opModal .seg button{border-radius:0;margin:0;padding:3px 9px;font-size:12px}
#opModal .gbox{position:relative;height:320px;margin-top:8px}
#opModal .oprow{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}
#opModal tr.jit,#tab-onepan .opcard .jit{opacity:.45}
#tab-onepan.lay-one .opboard{width:100%}#tab-onepan .opflow{display:grid;grid-template-columns:repeat(auto-fill,minmax(178px,1fr));gap:4px}
#tab-onepan[data-size="s"] .opflow{grid-template-columns:repeat(auto-fill,minmax(140px,1fr))}#tab-onepan[data-size="l"] .opflow{grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
#tab-onepan .opboard th.opall{text-align:left}#tab-onepan .opboard th.opall small{font-weight:400;color:var(--sub,#8b949e);margin-left:6px}
#tab-onepan .opcard .rgn{font-size:10px;color:var(--sub,#8b949e);margin-left:4px;font-weight:400}
#tab-onepan .optblbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:4px 0 6px}
#tab-onepan .optblw{overflow:auto;max-height:78vh;border:1px solid var(--line,#30363d);border-radius:10px}
#tab-onepan .optbl{border-collapse:collapse;width:100%;font-size:12.5px}#tab-onepan .optbl th{position:sticky;top:0;background:var(--panel2,#1c2128);cursor:pointer;white-space:nowrap;padding:6px 8px;text-align:left;z-index:1}
#tab-onepan .optbl th.on{color:var(--accent,#58a6ff)}#tab-onepan .optbl th.ns{cursor:default}#tab-onepan .optbl td{padding:4px 8px;border-top:1px solid var(--line,#30363d);white-space:nowrap}
#tab-onepan .optbl td.r{text-align:right}#tab-onepan .optbl tr.optr{cursor:pointer}#tab-onepan .optbl tr.optr:hover td{background:rgba(88,166,255,.08)}#tab-onepan .optbl tr.sr td:nth-child(2){color:#ef4444}
#tab-onepan .optbl .dl.up,#tab-onepan .optbl .cg.up{color:#e5484d}#tab-onepan .optbl .dl.dn,#tab-onepan .optbl .cg.dn{color:#3e8bff}#tab-onepan .optbl .cg{font-size:11px;font-weight:700;margin-left:4px}
#tab-onepan .opdirw{display:inline-flex;gap:0}#tab-onepan .opdirw button:first-child{border-radius:8px 0 0 8px}#tab-onepan .opdirw button:last-child{border-radius:0 8px 8px 0;border-left:0;padding:0 8px}
#tab-onepan #opExt.ok{border-color:#22c55e;color:#22c55e}#tab-onepan #opExt.hot{background:rgba(234,179,8,.18);border-color:#eab308;color:#eab308;font-weight:700}
#tab-onepan #opDir.hot{background:rgba(234,179,8,.18);border-color:#eab308;color:#eab308;font-weight:700}
#opModal .opstt td,#opModal .opstt th{padding:4px 8px;border-bottom:1px solid var(--line,#30363d);white-space:nowrap}#opModal .opstt .r{text-align:right}
#opModal .opstt tr.st-old td:first-child b{color:#f87171}#opModal .opstt tr.st-none td{color:var(--sub,#8b949e)}
#opModal .opchg tr[data-n]{cursor:pointer}#opModal .opchg tr[data-n]:hover td{background:rgba(88,166,255,.08)}
#opModal .opchg td.up{color:#e5484d;font-weight:700}#opModal .opchg td.dn{color:#3e8bff;font-weight:700}#opModal .opchg td.nw{color:#eab308;font-weight:700}
#opModal .tg.flx,#tab-onepan .opcard .tg.flx{background:rgba(245,158,11,.16);color:#f59e0b;font-size:10.5px;padding:0 5px;border-radius:5px;margin-left:3px}
#tab-onepan .opcard .cg{display:inline-block;font-size:10.5px;font-weight:700;padding:0 5px;border-radius:6px;margin-left:3px;white-space:nowrap;vertical-align:1px}
#tab-onepan .opcard .cg.up{color:#e5484d;background:rgba(229,72,77,.13)}#tab-onepan .opcard .cg.dn{color:#3e8bff;background:rgba(62,139,255,.13)}
#tab-onepan .opcard .cg.nw{color:#eab308;background:rgba(234,179,8,.15)}#tab-onepan .opcard .cg.gone,#tab-onepan .opcard .cg.same{color:var(--sub,#8b949e);background:rgba(127,127,127,.15)}
#tab-onepan .opcard.flash{outline:3px solid #eab308;outline-offset:2px}
#opModal .opregs{max-height:34vh;overflow:auto;padding:6px 8px;margin-top:6px;border:1px solid var(--line,#30363d);border-radius:10px}
#opModal .opsg{padding:4px 0;border-bottom:1px dashed var(--line,#30363d)}#opModal .opsg:last-child{border-bottom:0}
#opModal .opsgh{display:flex;align-items:center;gap:6px;margin-bottom:4px}
#opModal .opregs .opsgh label{border:0;padding:0;background:none;font-size:13px;gap:6px}
#opModal .opsg.has .opsgh b{color:var(--accent,#58a6ff)}
#opModal .opsgt{padding:0 8px;font-size:11.5px;width:auto;margin:0;line-height:20px}
#opModal .opsgb{display:flex;flex-wrap:wrap;gap:5px 6px;padding-left:20px}#opModal .opsg.fold .opsgb{display:none}
#opModal .opregs label{display:inline-flex;gap:5px;align-items:center;padding:3px 10px 3px 6px;border:1px solid var(--line,#30363d);border-radius:999px;font-size:12.5px;cursor:pointer;user-select:none}
#opModal .opregs label.on{background:rgba(88,166,255,.16);border-color:var(--accent,#58a6ff)}
#opModal .opregs input{margin:0}
#opModal .opregq button{padding:3px 10px;font-size:12px}
#tab-onepan .opflt{display:inline-flex;gap:6px;align-items:center}
#tab-onepan .opfchip{display:inline-flex;align-items:center;border:1px solid var(--accent,#58a6ff);border-radius:999px;background:rgba(88,166,255,.14);overflow:hidden}
#tab-onepan .opfchip button{border:0;background:none;color:var(--accent,#58a6ff);padding:3px 10px;font-size:12.5px;font-weight:700;margin:0;border-radius:0;width:auto}
#tab-onepan .opfchip button+button{border-left:1px solid rgba(88,166,255,.4);padding:3px 9px}
#tab-onepan .opffold{padding:3px 10px;font-size:12px;border-radius:999px;width:auto;margin:0}
#tab-onepan .opfdot{width:26px;height:26px;padding:0;margin:0;border-radius:50%;border:1px solid var(--accent,#58a6ff);background:rgba(88,166,255,.14);font-size:12px;line-height:1}
#tab-onepan .opfltp{border:1px solid var(--line,#30363d);border-radius:10px;background:var(--card,#161b22);padding:8px 10px;margin:2px 0 8px}
#tab-onepan .opfltp[hidden]{display:none}
#tab-onepan .opfltp .oprow1{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin-bottom:6px}
#tab-onepan .opfltp .oprow1 button{padding:3px 10px;font-size:12px;width:auto;margin:0}
#tab-onepan .opfltp .oprow1 .grow{flex:1}
#tab-onepan .opfltp input[type=search]{flex:1 1 220px;max-width:340px}
#tab-onepan .opseg2{display:inline-flex}#tab-onepan .opseg2 button{border-radius:0!important}#tab-onepan .opseg2 button:first-child{border-radius:8px 0 0 8px!important}#tab-onepan .opseg2 button:last-child{border-radius:0 8px 8px 0!important;border-left:0}
#tab-onepan .opseg2 button.on{background:var(--accent,#58a6ff);border-color:var(--accent,#58a6ff);color:var(--on-accent,#fff);font-weight:700}
#tab-onepan .opseg2 button.on.hide{background:#d9443f;border-color:#d9443f;color:#fff}
#tab-onepan .oprgh{font-size:11.5px;color:var(--sub,#8b949e);margin:6px 0 3px}
#tab-onepan .oprgs{display:flex;flex-wrap:wrap;gap:5px}
#tab-onepan .oprgs button{padding:3px 9px;font-size:12.5px;border-radius:7px;margin:0;width:auto}
#tab-onepan .oprgs button.on{background:rgba(88,166,255,.18);border-color:var(--accent,#58a6ff);color:var(--accent,#58a6ff);font-weight:700}
#tab-onepan .oprgs button.hid{background:rgba(229,72,77,.15);border-color:#e5484d;color:#e5484d;text-decoration:line-through}
#tab-onepan .opboard tbody th[data-bi]{cursor:pointer;user-select:none}
#tab-onepan .opboard tbody th[data-bi]:hover{color:var(--accent,#58a6ff)}
#tab-onepan:not(.capmode) .opboard th.opbsel{background:color-mix(in srgb,var(--accent,#58a6ff) 24%,var(--card,#161b22));color:var(--accent,#58a6ff);box-shadow:inset 3px 0 0 var(--accent,#58a6ff)}
#tab-onepan .opboard th.opdrag{background:color-mix(in srgb,var(--accent,#58a6ff) 38%,var(--card,#161b22))!important;outline:1px dashed var(--accent,#58a6ff);outline-offset:-2px}
#tab-onepan .opboard thead th.oppick{background:color-mix(in srgb,var(--accent,#58a6ff) 38%,var(--card,#161b22));color:var(--accent,#58a6ff)}
#tab-onepan .opboard thead th.opunpick{opacity:.4;text-decoration:line-through}
#tab-onepan .opboard tr.opgap td,#tab-onepan .opboard tr.opext td{height:auto;padding:3px 8px;font-size:11.5px;color:var(--sub,#8b949e);background:rgba(139,148,158,.07);cursor:pointer;white-space:nowrap;text-align:left}
#tab-onepan .opboard tr.opext td{color:var(--accent,#58a6ff)}
#tab-onepan .opboard tr.opgap td span,#tab-onepan .opboard tr.opext td span{position:sticky;left:8px}
#tab-onepan.capmode .opflt,#tab-onepan.capmode .opfltp,#tab-onepan.capmode tr.opext{display:none!important}
/* 2026.12 실거래 판 · 열 요약 · 🏁 거래·매물 순위 */
#tab-onepan .opboard thead th small.opsum{font-size:10.5px;font-weight:700;margin-top:1px}#tab-onepan small.opsum .up{color:#e5484d}#tab-onepan small.opsum .dn{color:#3e8bff}
#tab-onepan .opcard.rhi{background:rgba(245,165,36,.16)}#tab-onepan .opcard.rlo{background:rgba(62,139,255,.14)}
#tab-onepan .rtg{font-size:10px;font-weight:800;border-radius:4px;padding:0 4px;margin-left:3px;white-space:nowrap}#tab-onepan .rtg.hi{background:rgba(245,165,36,.25);color:#f5a524}#tab-onepan .rtg.lo{background:rgba(62,139,255,.22);color:#3e8bff}
#tab-onepan .trk2{display:grid;gap:3px;margin-top:8px}#tab-onepan .trk2 .rw{display:flex;align-items:center;gap:8px;font-size:12.5px;padding:2px 0}
#tab-onepan .trk2 .rk{width:22px;text-align:right;color:var(--sub,#8b949e);font-size:11px;flex:none}#tab-onepan .trk2 .nm{flex:1 1 0;min-width:0;line-height:1.25;cursor:pointer}
#tab-onepan .trk2 .nm b{font-weight:600;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#tab-onepan .trk2 .nm span{font-size:11px;color:var(--sub,#8b949e);display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#tab-onepan .trk2 .bar{flex:0 0 110px;height:8px;background:rgba(128,128,128,.18);border-radius:4px;overflow:hidden;position:relative}#tab-onepan .trk2 .bar i{display:block;height:100%;border-radius:4px}
#tab-onepan .trk2 .bar.dv{background:transparent;overflow:visible}#tab-onepan .trk2 .bar.dv .z{position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:rgba(128,128,128,.5)}#tab-onepan .trk2 .bar.dv i{position:absolute;top:0}
#tab-onepan .trk2 .v{min-width:92px;text-align:right;font-weight:700;white-space:nowrap}#tab-onepan .trk2 .v small{font-weight:400;color:var(--sub,#8b949e);margin-left:3px}#tab-onepan .trk2 .cu{color:#e5484d}#tab-onepan .trk2 .cd{color:#3e8bff}
#tab-onepan .trk2 .more{text-align:center;font-size:12px;color:var(--accent,#58a6ff);cursor:pointer;padding:4px 0;border-top:1px dashed rgba(128,128,128,.3)}`;
    document.head.appendChild(s);
  }
  function shell() {
    root.innerHTML = `<div class="opcapbar"><button type="button" id="opCapEnd" class="primary">✕ 캡처 모드 끝내기</button></div>
      <div class="ophead"><h2>한판정리</h2><span class="opflt" id="opFlt"></span><span class="opcaptitle" id="opCapT"></span><span class="hint" id="opSum"></span></div>
      <div class="oprgn" id="opRgn" role="group" aria-label="권역"></div>
      <div class="opfltp" id="opFltP" hidden></div>
      <div class="opremind" id="opRemind" hidden></div>
      <div class="opbar opmain">
        <span class="fhost"><input type="search" id="opFind" placeholder="🔎 단지 검색해서 넣기 (네이버 단지 이름, 예: 헬리오시티)" autocomplete="off"></span>
        <span class="presets" id="opPs" title="평형 묶음: 59 = 58~60.9㎡ · 74 = 72~76.9㎡ · 84 = 83~85.9㎡">
          <button type="button" data-ps="">전체</button><button type="button" data-ps="59">59</button><button type="button" data-ps="74">74</button><button type="button" data-ps="84">84</button></span>
        <button type="button" class="opmn" data-mn="flt" title="전용·세대수·연식·별표·태그·매물 급증·시세트래킹 단지로 보기">필터<span class="bd" data-bd="flt"></span> ▾</button>
        <button type="button" class="opmn opmn-pc" data-mn="view" title="판 모양 · 세로 기준 · 칸 안 정렬 · 카드 표시 · 빈 값 채우기 · 빈 지역">보기 ▾</button>
        <button type="button" class="opmn opmn-pc" data-mn="hist" title="기준 달 · 비교 달 · 달별 기록 · 최근 변동 · 수집 현황 · 그래프">기록·비교<span class="bd" data-bd="hist"></span> ▾</button>
        <span class="grow"></span>
        <button type="button" class="opmn opmn-pc primary" data-mn="imp" title="한판에 자료 넣기 — 지역 전체 넣기 · 수집 도우미 · 폴더에서 새 결과 · 수집용 엑셀">가져오기<span class="bd" data-bd="imp"></span> ▾</button>
        <button type="button" class="opmn opmn-pc" data-mn="exp" title="한판을 파일로 — 한판 엑셀 · 한판 이미지 · 캡처 모드">내보내기 ▾</button>
        <button type="button" id="opSet" class="opmn-pc" title="지역 순서 · 억대 칸 · 카드 크기" aria-label="설정">⚙</button>
        <button type="button" id="opHelp" class="opmn-pc" title="이 탭 쓰는 법 보기·닫기" aria-label="도움말">?</button>
        <button type="button" class="opmn opmn-mo" data-mn="more" aria-label="메뉴 더 보기">⋯<span class="bd" data-bd="more"></span></button>
      </div>
      <div class="oppnl" id="opPnl" hidden>
        <div class="oppane opbar" data-pane="flt" hidden>
          <label>전용 <input type="number" id="opGmin" min="0" placeholder="㎡~"> ~ <input type="number" id="opGmax" min="0" placeholder="~㎡"></label>
          <label>세대수 <input type="number" id="opHh" min="0" step="50" placeholder="전체"> 이상</label>
          <label>연식 <input type="number" id="opYr" min="1970" max="2035" placeholder="전체"> 년 이후</label>
          <label><input type="checkbox" id="opStarOnly"> ★만 보기</label>
          <label>태그 <select id="opTagF"></select></label>
          <label title="비교 달보다 매물 수가 30% 넘게 늘거나 줄어든 카드만"><input type="checkbox" id="opSurgeOnly"> 매물 급증·급감만</label>
          <label class="optrk" title="시세트래킹 단지와 그 최근 호가로 판을 그려요 (시세트래킹에 있는 지역만 · 읽기만 해요)"><input type="checkbox" id="opTrk"> 📈 시세트래킹 단지로 보기</label>
          <select id="opTrkF" hidden title="시세트래킹 폴더"></select>
        </div>
        <div class="oppane opbar" data-pane="view" hidden>
          <span class="opseg" id="opLay" title="판 모양 — 지역별: 지역마다 열 · 한 줄: 모든 지역을 억대 줄 하나에 비싼 순 · 가격순 표: 순위 표">판 모양 <button type="button" data-lay="reg">지역별</button><button type="button" data-lay="one">한 줄</button><button type="button" data-lay="tbl">가격순 표</button></span>
          <span class="opseg" id="opAxis" title="세로 칸을 매매 호가 억대 · 투자금(매매−전세) 억대 · 최근 매매 실거래가 억대로">세로 기준 <button type="button" data-ax="sale">매매 호가</button><button type="button" data-ax="inv">투자금</button><button type="button" data-ax="real" title="최근 매매 실거래가로 칸을 나눠요 (직거래 제외) · 3달 신고가 노랑 · 신저가 파랑 · ▲▼ 직전 거래 대비">실거래</button>
            <select id="opRper" title="최근 몇 개월 안의 마지막 매매 실거래로 볼까요" hidden>${[3, 6, 12].map(n => `<option value="${n}">최근 ${n}개월</option>`).join('')}</select></span>
          <span class="opseg" id="opColSort" title="가로 지역(열) 순서 — 지금 판에 보이는 지역만 바꿔요 (권역마다 따로 기억 · 휴대폰과 같이). 하나씩은 머리글의 ⠿ 를 잡고 옆으로 끌어요">가로 지역 순서 <button type="button" data-cs="def" title="서울·경기는 내 급지순, 그 밖은 행정 순서">기본</button><button type="button" data-cs="price" title="그 지역 카드 값(지금 세로 기준)의 가운데 값이 높은 지역부터">비싼 순</button><button type="button" data-cs="count" title="카드가 많은 지역부터">카드 많은 순</button><button type="button" data-cs="undo" id="opCsUndo" disabled title="방금 바꾼 순서를 되돌려요">↶</button></span>
          <label>칸 안 정렬 <select id="opSort">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></label>
          <span class="opdd" id="opShowDD"><button type="button" id="opShowB" title="카드에 보일 항목을 켜고 꺼요 (기록은 그대로)">🏷 카드 표시 ▾</button>
            <span class="opddm" id="opShowM" hidden>
              <label><input type="checkbox" id="opRent"> 전세</label>
              <label title="세 낀 매물까지 포함한 최저 호가가 매매 호가보다 쌀 때 (수집 버튼 v3.4 결과부터)"><input type="checkbox" id="opLs"> 세낀 최저</label>
              <label><input type="checkbox" data-shc="1"> 지난 호가와 비교 (▲▼)</label>
              <label><input type="checkbox" data-sh="star"> ★ 별표</label>
              <label><input type="checkbox" data-sh="tag"> 태그</label>
              <label><input type="checkbox" data-sh="memo"> 📝 메모</label>
              <label title="가장 최근에 올린 결과에서 바뀐 카드에 ▲▼·NEW 표시 (다음에 올리면 새로 바뀐 카드로 바뀌어요)"><input type="checkbox" data-sh="chg"> 🔄 이번에 바뀜 표시</label>
              <label title="1% 미만 변동이거나 매물이 1개뿐인 값의 ▲▼ 표시를 흐리게"><input type="checkbox" data-sh="jit"> 작은 변동 흐리게</label>
              <label title="비교 달보다 매물 수가 30% 넘게 늘거나 줄면"><input type="checkbox" data-sh="surge"> 🔺🔻 매물 급증·급감</label>
              <label title="국토부 최근 매매 실거래와 비교 (처음 켤 때 실거래 자료를 불러와요)"><input type="checkbox" data-sh="real"> 실거래 대비 호가 %</label>
              <label title="전세가율이 높을수록 카드 왼쪽 띠가 진한 초록"><input type="checkbox" data-sh="rateBar"> 전세가율 색 띠</label>
              <span class="oprow" style="margin:4px 0 0"><button type="button" data-sha="1">모두 켜기</button><button type="button" data-sha="0">모두 끄기</button><button type="button" data-sha="d">기본값</button></span>
            </span></span>
          <span class="opdd" id="opFillDD"><button type="button" id="opFillB" title="호가가 없을 때 실거래·지난 호가로 채워 보여 줘요 (저장은 안 해요)">🔴 빈 값 채우기 ▾</button>
            <span class="opddm opfillm" id="opFillM" hidden></span></span>
          <label><input type="checkbox" id="opEmpty"> 빈 지역도 보기</label>
        </div>
        <div class="oppane opbar" data-pane="hist" hidden>
          <label title="판을 그 달 호가 기록으로 보여 줘요. '최신'은 카드마다 가장 최근에 올린 달">🗓 기준 달 <select id="opVm"></select></label>
          <label title="📊 지난 호가와 비교를 켰을 때 ▲▼를 어느 달과 비교할지">비교 달 <select id="opCm"></select></label>
          <label title="비교 달의 호가와 비교해 오름·내림을 카드에 표시해요"><input type="checkbox" id="opCmp"> 📊 지난 호가와 비교</label>
          <label id="opCmpOnlyL" hidden><input type="checkbox" id="opCmpOnly"> 바뀐 카드만</label>
          <button type="button" id="opHist" title="달별로 올린 호가 기록 보기 · 지우기 · 엑셀로 받기">🗂 달별 기록</button>
          <button type="button" id="opChg" title="올릴 때마다 바뀐 카드 (오름·내림·새 호가·억대 이동·수집 실패) — 최근 20번">🔄 최근 변동</button>
          <button type="button" id="opStat" title="지역마다 마지막 수집일 · 호가 있는 카드 · 수집 실패 (오래된 지역 바로 받기)">📋 수집 현황</button>
          <button type="button" id="opGoFav" class="ghost" title="표 아래 관심 단지 그래프로 내려가요">📈 관심 그래프 ↓</button>
          <button type="button" id="opGoCnt" class="ghost" title="표 아래 지역별 매물 개수로 내려가요">📊 매물 개수 ↓</button>
          <button type="button" id="opGoRank" class="ghost" title="표 아래 거래·매물 순위(회전율 · 매물 증감 · 거래 증감)로 내려가요">🏁 순위 ↓</button>
        </div>
        <div class="oppane opbar" data-pane="imp" hidden>
          <button type="button" id="opRegion" title="지역을 골라 그 지역 네이버 단지를 조건에 맞게 한꺼번에 넣어요 (호가는 모으지 않아요)">🗺 지역 전체 넣기</button>
          <button type="button" id="opExt" hidden title="크롬 확장 '아틀라스 수집 도우미' — 수집 결과 자동 반영 · 수집용 목록 보내기">🔌 수집 도우미</button>
          <span class="opdirw"><button type="button" id="opDir">📁 폴더에서 새 결과 올리기</button><button type="button" id="opDirSet" title="결과 폴더 연결·바꾸기">⚙</button></span>
          <button type="button" id="opXls" title="넣어 둔 평형을 아틀라스 수집 버튼 [내 단지 호가]에 넣을 엑셀로 받아요">⬇ ① 수집용 엑셀 받기</button>
          <button type="button" id="opUp" title="수집 버튼이 만든 결과 엑셀(.xlsx) 또는 .json — 여러 개 골라도 돼요">⬆ ② 수집 결과 올리기</button>
          <button type="button" id="opShow12" class="ghost" hidden title="수집 도우미가 연결돼 있어 숨긴 ①② 엑셀 버튼을 보여요">① ② 엑셀 버튼 보이기</button>
          <input type="file" id="opFile" accept=".xlsx,.json" multiple hidden>
          <span class="hint" id="opImpH" style="margin:0;flex-basis:100%"></span>
        </div>
        <div class="oppane opbar" data-pane="exp" hidden>
          <button type="button" id="opBoardX" title="호가가 채워진 지금 한판을 엑셀로 받아요 (시트 두 장: 한판 · 목록). 내 컴퓨터에만 저장돼요">📥 한판 엑셀</button>
          <button type="button" id="opImg" title="표 전체를 그림(PNG)으로 저장해요">🖼 한판 이미지</button>
          <button type="button" id="opCap" title="버튼·필터를 숨기고 제목과 판만 남겨요 (보고서용 캡처)">📷 캡처 모드</button>
          <span class="hint" id="opExpH" style="margin:0;flex-basis:100%"></span>
        </div>
        <div class="oppane opbar" data-pane="more" hidden>
          <button type="button" data-opgo="view">보기 ▸</button><button type="button" data-opgo="hist">기록·비교 ▸</button>
          <button type="button" data-opgo="imp">가져오기 ▸</button><button type="button" data-opgo="exp">내보내기 ▸</button>
          <button type="button" data-opgo="set">⚙ 설정</button><button type="button" data-opgo="help">? 도움말</button>
        </div>
        <div class="oppnlx"><span class="hint" id="opPnlT" style="margin:0"></span><span class="grow"></span><button type="button" id="opPnlX">닫기</button></div>
      </div>
      <div class="opchips" id="opChips"><span class="fcs" id="opFcs"></span><span class="opst"><span id="opState"></span> · <span id="opUpd"></span></span></div>
      <p class="opnote" id="opNote" hidden>가로는 서울 → 경기 → 인천 → 광역시 → 중소도시 순으로 지역, 세로는 <b>네이버 매매 호가</b>(또는 <b>투자금</b>) 억대 칸이에요. 맨 위 <b>권역</b> 칩으로 보고 싶은 권역만 고를 수 있어요(여러 개 가능). 호가는 올린 <b>달별로 기록</b>돼서 <b>기록·비교 ▾ → 🗓 기준 달</b>로 지난 판을 볼 수 있어요. 호가가 없는 카드는 맨 아래 <b>가격 없음</b> 줄에 모여요. 카드를 누르면 <b>[네이버 매매 ↗] [전세 ↗] [⋯ 메뉴]</b> 칩이 떠요. 평형 넣기/빼기·그래프·빼기는 <b>⋯ 메뉴</b>(또는 Shift + 클릭)에서 해요.
      <br><span class="col-only">호가 넣기: <b>가져오기 ▾</b> → 🔌 수집 도우미(크롬 확장)가 있으면 수집 결과가 저절로 들어오고, 없으면 <b>① 수집용 엑셀 받기</b> → 네이버페이 부동산에서 <a href="#atlas-collector">아틀라스 수집 버튼</a> <b>[내 단지 호가]</b>에 그 엑셀 넣기 → 나온 결과 엑셀을 <b>② 수집 결과 올리기</b>. </span><span class="col-no">호가 보기: <b>필터 ▾ → 📈 시세트래킹 단지로 보기</b>를 켜면 시세트래킹에 직접 적은 호가로 한판을 정리해 볼 수 있어요. </span>이 탭은 다른 탭과 따로 저장되고, 다른 탭의 기록은 바꾸지 않아요. <button type="button" id="opNoteX" class="ghost">닫기</button></p>
      <div class="opwrap" id="opWrap"></div>
      <section class="oppanel" id="opFavP"></section>
      <section class="oppanel" id="opCntP"></section>
      <section class="oppanel" id="opRankP"></section>`;
    Finder.attach(document.getElementById('opFind'), (x) => { document.getElementById('opFind').value = ''; addFound(x); });
    const $ = (id) => document.getElementById(id);
    $('opPs').onclick = (e) => {
      const b = e.target.closest('button[data-ps]'); if (!b) return;
      const v = b.dataset.ps, cur = new Set(S.opts.f.ps || []);
      if (!v) cur.clear(); else if (cur.has(+v)) cur.delete(+v); else cur.add(+v);
      S.opts.f.ps = [...cur].sort((a, c) => a - c); saveOpts(); syncFilters(); renderSoon();
    };
    const num = (id, k) => { $(id).onchange = () => { const v = $(id).value.trim(); S.opts.f[k] = v === '' ? 0 : +v; saveOpts(); renderSoon(); }; };
    num('opGmin', 'gmin'); num('opGmax', 'gmax'); num('opHh', 'hh'); num('opYr', 'yr');
    $('opRent').onchange = () => { S.opts.rent = $('opRent').checked; saveOpts(); renderSoon(); };
    $('opLs').onchange = () => { S.opts.ls = $('opLs').checked; saveOpts(); renderSoon(); };
    $('opEmpty').onchange = () => { S.opts.empty = $('opEmpty').checked; saveOpts(); renderSoon(); };
    $('opCmp').onchange = () => { S.opts.cmp = $('opCmp').checked; saveOpts(); syncFilters(); renderSoon(); };
    $('opCmpOnly').onchange = () => { S.opts.cmpOnly = $('opCmpOnly').checked; saveOpts(); renderSoon(); };
    $('opTrk').onchange = () => { S.opts.trk = $('opTrk').checked; saveOpts(); syncFilters(); renderSoon(); };
    $('opTrkF').onchange = () => { S.opts.trkF = $('opTrkF').value; saveOpts(); renderSoon(); };
    $('opVm').onchange = () => { S.opts.vm = +$('opVm').value || 0; saveOpts(); syncFilters(); renderSoon(); };
    $('opCm').onchange = () => { S.opts.cm = $('opCm').value; S.opts.cmp = true; saveOpts(); syncFilters(); renderSoon(); };
    $('opHist').onclick = histDlg;
    $('opChg').onclick = chgDlg;
    $('opStat').onclick = statusDlg;
    $('opLay').onclick = (e) => { const b = e.target.closest('button[data-lay]'); if (!b) return; S.opts.lay = b.dataset.lay; saveOpts(); $('opLay').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); renderSoon(); };
    $('opAxis').onclick = (e) => { const b = e.target.closest('button[data-ax]'); if (!b) return; S.opts.axis = b.dataset.ax; saveOpts(); syncFilters(); renderSoon(); };
    $('opRper').onchange = (e) => { S.opts.rper = +e.target.value || 3; saveOpts(); renderSoon(); };
    $('opSort').onchange = () => { S.opts.sort = $('opSort').value; saveOpts(); renderSoon(); };
    $('opColSort').onclick = (e) => { const b = e.target.closest('button[data-cs]'); if (!b) return; if (b.dataset.cs === 'undo') undoOrder(); else sortCols(b.dataset.cs); };
    colMoveWire();
    // 🏷 카드 표시
    $('opShowB').onclick = (e) => { e.stopPropagation(); $('opShowM').hidden = !$('opShowM').hidden; };
    document.addEventListener('click', (e) => { const mm = document.getElementById('opShowM'); if (mm && !mm.hidden && !e.target.closest('#opShowDD')) mm.hidden = true; });
    $('opShowM').onchange = (e) => {
      const k = e.target.dataset.sh;
      if (k) { S.opts.show[k] = e.target.checked; if (k === 'real' && e.target.checked) realLoad(); }
      if (e.target.dataset.shc) S.opts.cmp = e.target.checked;
      saveOpts(); syncFilters(); renderSoon();
    };
    $('opShowM').onclick = (e) => {
      const b = e.target.closest('button[data-sha]'); if (!b) return;
      const v = b.dataset.sha, on = v === '1';
      if (v === 'd') { S.opts.show = { ...DEF_OPTS.show }; S.opts.rent = true; S.opts.ls = true; }
      else { Object.keys(DEF_OPTS.show).forEach(k => { S.opts.show[k] = on; }); S.opts.rent = on; S.opts.ls = on; S.opts.cmp = on; }
      if (S.opts.show.real) realLoad();
      saveOpts(); syncFilters(); renderSoon();
    };
    // 🔴 빈 값 채우기
    $('opFillB').onclick = (e) => { e.stopPropagation(); const mm = $('opFillM'); mm.hidden = !mm.hidden; if (!mm.hidden) fillMenu(); };
    document.addEventListener('click', (e) => { const mm = document.getElementById('opFillM'); if (mm && !mm.hidden && !e.target.closest('#opFillDD')) mm.hidden = true; });
    $('opFillM').onchange = (e) => {
      const t = e.target, fl = S.fill;
      if (t.dataset.fon) fl[t.dataset.fon].on = t.checked;
      if (t.dataset.fper) fl[t.dataset.fper].per = +t.value || 12;
      if (t.dataset.rfb) { S.opts.rfb = t.value; saveOpts(); }
      C.saveFill(); syncFilters(); realLoad(); renderSoon();
    };
    $('opStarOnly').onchange = () => { S.opts.f2.star = $('opStarOnly').checked; saveOpts(); renderSoon(); };
    $('opTagF').onchange = () => { S.opts.f2.tag = $('opTagF').value; saveOpts(); renderSoon(); };
    $('opSurgeOnly').onchange = () => { S.opts.f2.surge = $('opSurgeOnly').checked; if (S.opts.f2.surge && !S.opts.cmp) { S.opts.cmp = true; } saveOpts(); syncFilters(); renderSoon(); };
    $('opCap').onclick = () => capture(true);
    $('opCapEnd').onclick = () => capture(false);
    $('opImg').onclick = imgDlg;
    $('opRemind').onclick = (e) => {
      if (e.target.closest('[data-rx]')) exportXls();
      if (e.target.closest('[data-rclose]')) { S.opts.remindOff = new Date().toISOString().slice(0, 10); saveOpts(); $('opRemind').hidden = true; }
    };
    $('opGoFav').onclick = () => G.jump('gv');
    $('opGoCnt').onclick = () => G.jump('rc');
    $('opFavP').onclick = (e) => G.favClick(e);
    $('opCntP').onclick = (e) => G.cntClick(e);
    $('opRankP').onclick = (e) => TR.click(e);
    $('opGoRank').onclick = () => TR.jump();
    $('opXls').onclick = exportXls;
    $('opRegion').onclick = regionDlg;
    $('opSet').onclick = settingsDlg;
    window.addEventListener('resize', () => { if (!root.hidden && isMobile() !== lastMobile) render(); });
    $('opUp').onclick = () => $('opFile').click();
    $('opDir').onclick = () => dirUpload();
    $('opDirSet').onclick = async () => { if (await dirPick()) dirBadge(); };
    $('opExt').onclick = () => extDlg();
    // 권역 칩 · 메뉴(펼침 칸) · 켜진 필터 칩 · 도움말 (2026.12 버튼 정리)
    $('opRgn').onclick = rgClick;
    root.querySelector('.opmain').addEventListener('click', (e) => { const b = e.target.closest('button[data-mn]'); if (b) pane(b.dataset.mn); });
    $('opPnlX').onclick = () => pane(null);
    $('opPnl').addEventListener('click', (e) => {
      const g = e.target.closest('button[data-opgo]'); if (!g) return;
      const k = g.dataset.opgo;
      if (k === 'set') { pane(null); settingsDlg(); } else if (k === 'help') { pane(null); help(true); } else pane(k);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && PANE && !root.hidden && !document.querySelector('.modal:not([hidden])')) pane(null); });
    $('opHelp').onclick = () => help(!HELP);
    $('opNoteX').onclick = () => help(false);
    $('opShow12').onclick = () => { SHOW12 = true; extBadge(); };
    $('opFcs').onclick = (e) => { const b = e.target.closest('button[data-opx]'); if (b) chipOff(b.dataset.opx); };
    if (!Store.get(HKEY, false)) { Store.set(HKEY, true); HELP = true; }          // 처음 한 번만 도움말을 펼쳐 둠
    help(HELP);
    extBadge();
    dirKV('readonly', st => st.get('dir')).then(h => { if (h && h.kind === 'directory') DIRH = h; dirBadge(); }).catch(() => dirBadge());
    window.addEventListener('focus', () => { if (root && root.offsetParent) dirBadge(); });   // 다른 창에서 수집하고 돌아오면 개수 다시 셈
    $('opBoardX').onclick = boardXlsDlg;
    $('opFile').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) handleFiles(fs); };
    root.addEventListener('dragover', (e) => { if (e.dataTransfer && [...(e.dataTransfer.items || [])].some(i => i.kind === 'file')) e.preventDefault(); });   // 결과 파일을 판에 끌어다 놓아도 올라감
    root.addEventListener('drop', (e) => { const fs = [...((e.dataTransfer && e.dataTransfer.files) || [])]; if (!fs.length) return; e.preventDefault(); handleFiles(fs); });
    $('opWrap').onchange = (e) => { if (e.target.id === 'opPgSel') { mPage = +e.target.value; render(); } };
    $('opWrap').onclick = (e) => {
      const pg = e.target.closest('button[data-pg]'); if (pg) { mPage += +pg.dataset.pg; render(); return; }
      if (F.dragJust || MVJ || e.target.closest('.opgrip')) return;           // 방금 끌어서 고르거나 옮긴 경우 · ⠿ 는 누르기만 하면 아무 일 없음
      const ext = e.target.closest('tr.opext'); if (ext) { F.extend(ext.dataset.ext); return; }
      const gp = e.target.closest('tr.opgap'); if (gp) { F.gapOpen.add(gp.dataset.gap); render(); return; }
      const bt = e.target.closest('tbody th[data-bi]'); if (bt) { F.bandClick(+bt.dataset.bi, e, bt); return; }
      const th = e.target.closest('thead th[data-code]'); if (th) { if (e.ctrlKey || e.metaKey) { F.ctrlPick(th.dataset.code, th); return; } colMenu(th.dataset.code); return; }
      const fc = e.target.closest('td.fold'); if (fc) { colMenu(fc.dataset.code); return; }
      const ts = e.target.closest('th[data-ts]');
      if (ts && !ts.classList.contains('ns')) { const k = ts.dataset.ts, o = S.opts.tsort || { k: 'v', d: -1 }; S.opts.tsort = { k, d: o.k === k ? -o.d : (['nm', 'reg', 'at'].includes(k) ? 1 : -1) }; saveOpts(); render(); return; }
      if (e.target.closest('[data-act="tblx"]')) { tblXls(); return; }
      const c = e.target.closest('.opcard, .optr'); if (!c) return;
      const n = c.dataset.n, g = +c.dataset.g, menu = () => (S.opts.trk ? trkMenu(n, g) : cardMenu(n, g));
      if (e.shiftKey || typeof NvChip === 'undefined') return menu();                  // Shift + 클릭 = 바로 메뉴
      chipFor(c, n, g, menu); };
    F.wire();
    syncFilters();
  }
  function syncFilters() {
    const $ = (id) => document.getElementById(id), f = S.opts.f, ps = f.ps || [];
    $('opPs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.ps ? ps.includes(+b.dataset.ps) : !ps.length));
    $('opGmin').value = f.gmin || ''; $('opGmax').value = f.gmax || ''; $('opHh').value = f.hh || ''; $('opYr').value = f.yr || '';
    $('opRent').checked = !!S.opts.rent; $('opLs').checked = S.opts.ls !== false; $('opEmpty').checked = !!S.opts.empty;
    $('opCmp').checked = !!S.opts.cmp; $('opCmpOnly').checked = !!S.opts.cmpOnly; $('opCmpOnlyL').hidden = !S.opts.cmp;
    const trk = !!S.opts.trk; $('opTrk').checked = trk;
    ['opFind', 'opRegion'].forEach(id => { $(id).disabled = trk; });
    $('opXls').disabled = false; $('opUp').disabled = false;
    $('opXls').title = trk ? '지금 보는 시세트래킹 단지를 아틀라스 수집 버튼 [내 단지 호가]에 넣을 엑셀로 받아요' : '넣어 둔 평형을 아틀라스 수집 버튼 [내 단지 호가]에 넣을 엑셀로 받아요';
    $('opUp').title = trk ? '수집 결과를 시세트래킹 기록에 올려요 (한판정리 시세트래킹 보기에도 바로 보여요)' : '수집 버튼이 만든 결과 엑셀(.xlsx) 또는 .json';
    $('opTrkF').hidden = !trk;
    if (trk && typeof Tracking !== 'undefined') {
      const fs = Tracking.folderList ? Tracking.folderList() : [];
      $('opTrkF').innerHTML = `<option value="">모든 폴더</option>${fs.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('')}`;
      $('opTrkF').value = fs.includes(S.opts.trkF) ? S.opts.trkF : '';
    }
    root.classList.toggle('trkmode', trk);
    // 기준 달 · 비교 달 (기록이 있는 달만)
    const ms = monthsAll();
    if (S.opts.vm && !ms.includes(S.opts.vm)) S.opts.vm = 0;
    $('opVm').innerHTML = `<option value="0">최신 (카드마다 가장 최근)</option>${ms.map(y => `<option value="${y}">${ymLabel(y)}</option>`).join('')}`;
    $('opVm').value = String(S.opts.vm || 0);
    const base = S.opts.vm || ms[0] || 0;
    $('opCm').innerHTML = [['auto', '바로 전 기록 달'], ['m1', '1개월 전'], ['m3', '3개월 전'], ['m6', '6개월 전'], ['m12', '1년 전']].map(([v, t]) => `<option value="${v}">${t}</option>`).join('')
      + ms.filter(y => !base || y < base).map(y => `<option value="${y}">${ymLabel(y)}</option>`).join('');
    if (![...$('opCm').options].some(o => o.value === String(S.opts.cm))) S.opts.cm = 'auto';
    $('opCm').value = String(S.opts.cm);
    $('opAxis').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.ax === (S.opts.axis || 'sale')));
    $('opRper').hidden = S.opts.axis !== 'real'; $('opRper').value = String(S.opts.rper || 3);
    $('opSort').value = SORTS[S.opts.sort] ? S.opts.sort : 'sd';
    m3sync();
    extBadge();
  }
  function m3sync() {
    const $ = (id) => document.getElementById(id);
    const fb = $('opFillB'); if (fb) { const n = (S.fill.sr.on ? 1 : 0) + (S.fill.rr.on ? 1 : 0); fb.classList.toggle('on', n > 0); fb.textContent = `🔴 빈 값 채우기${n ? ` ${n}` : ''} ▾`; }
    $('opShowM').querySelectorAll('input[data-sh]').forEach(x => { x.checked = !!S.opts.show[x.dataset.sh]; });
    $('opShowM').querySelector('input[data-shc]').checked = !!S.opts.cmp;
    $('opStarOnly').checked = !!S.opts.f2.star; $('opSurgeOnly').checked = !!S.opts.f2.surge;
    const tags = new Set(S.opts.tagList || []); Object.values(S.opts.notes || {}).forEach(n => (n.tags || []).forEach(t => tags.add(t)));
    $('opTagF').innerHTML = `<option value="">전체</option>${[...tags].map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}`;
    $('opTagF').value = tags.has(S.opts.f2.tag) ? S.opts.f2.tag : '';
  }
  /** 실거래 자료 불러오기 (켜진 기능에 필요한 해만 · 판에 있는 지역만) → 다 오면 다시 그림 */
  function realLoad() {
    if (!Real.on()) return;
    const codes = (S.opts.trk && typeof Tracking !== 'undefined' ? Tracking.all() : Object.values(S.items)).map(it => it.code);
    // 2026.12 속도: 받는 동안(1초마다) 판 전체를 다시 그리지 않고, 다 받은 뒤 한 번만 그림.
    //   새로 받은 게 없으면(이미 받았거나 받는 중) 다시 그리지 않음 → render 안에서 불려도 되풀이되지 않음
    let got = false;
    const p = Real.load(codes, () => { got = true; });
    if (p && p.then) p.then(() => { if (got && !root.hidden) render(); }).catch(e => console.warn('[onepan] 실거래', e));
  }
  /** 🔴 빈 값 채우기 메뉴 */
  function fillMenu() {
    const fl = S.fill, per = (k) => `<select data-fper="${k}">${C.FILL_PER.map(n => `<option value="${n}" ${+fl[k].per === n ? 'selected' : ''}>최근 ${n % 12 ? n + '개월' : n / 12 + '년'}</option>`).join('')}</select>`;
    document.getElementById('opFillM').innerHTML = `
      <label><input type="checkbox" data-fon="sr" ${fl.sr.on ? 'checked' : ''}> <b style="color:#ef4444">매매</b> 호가 없으면 실거래 ${per('sr')}</label>
      <label style="margin-top:6px"><b style="color:#f59e0b">전세</b> 호가 없으면 지난 호가 <select data-rfb="1">${[['m3', '최근 3개월'], ['m6', '최근 6개월'], ['m12', '최근 1년'], ['none', '안 씀']].map(([v, t]) => `<option value="${v}" ${S.opts.rfb === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label><input type="checkbox" data-fon="rr" ${fl.rr.on ? 'checked' : ''}> 그래도 없으면 <b style="color:#ef4444">전세</b> 실거래 ${per('rr')}</label>
      <p class="fh"><span style="color:#ef4444">빨강</span> = 국토부 실거래(날짜), <span style="color:#f59e0b">주황</span> = 지난달 호가. 매매가 실거래인 카드는 전세도 빨강이에요.<br>
      매매는 직거래 빼고 층 상관없이 가장 최근 거래, 전세는 월세 빼고 가장 최근 거래예요 (갱신 계약도 섞여 있어요). 기간 안에 없으면 "최근거래 없음"·"전세 없음".<br>
      채운 값은 화면에서만 계산하고 호가 기록에는 저장하지 않아요. 이 설정은 기기마다 따로예요.</p>`;
  }
  const eokD = (d) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d) >= 10000 ? (Math.abs(d) / 10000).toFixed(2).replace(/\.?0+$/, '') + '억' : Math.abs(d).toLocaleString() + '만'}`;
  /** 2026.12 실거래 판 카드: 최근 매매 실거래(날짜·층) · 직전 거래 대비 · 3달 건수 · 3달 신고가(노랑)·신저가(파랑) · 아래 줄에 지금 호가 */
  function realCardHtml(c, saleV) {      // rnm: 실거래 자료 이름이 네이버 이름과 다르면 마우스를 올렸을 때 같이 보임
    const it = c.it, q = c.q || {}, t = c.rl, yy = it.yr ? `’${String(it.yr).slice(2)}` : '', hh = it.hh ? `${(+it.hh).toLocaleString()}세대` : '';
    const d = c.rlD, dTxt = d == null ? '' : d === 0 ? ' <span class="dl same">→ 같음</span>' : ` <span class="dl ${d > 0 ? 'up' : 'dn'}" title="직전 거래 대비">${d > 0 ? '▲' : '▼'}${eokD(d).replace(/^[+−]/, '')}</span>`;
    const tag = c.rlHi ? ' <span class="rtg hi" title="그 거래까지 3달 안에서 가장 높은 값">3달 신고가</span>' : c.rlLo ? ' <span class="rtg lo" title="그 거래까지 3달 안에서 가장 낮은 값">3달 신저가</span>' : '';
    const main = t ? `<span class="p">${c.g}㎡ · 실거래 <em>${eok(t.price)}</em> <small class="src">${dFull(t.d).slice(2).replace(/-/g, '.')} · ${t.floor}층 · 3달 ${c.rlN}건</small>${dTxt}${tag}</span>`
      : `<span class="p">${c.g}㎡ · <span class="nx">${c.rlNo ? `최근 ${S.opts.rper || 3}개월 거래 없음` : '실거래 불러오는 중'}</span></span>`;
    const quote = c.s != null && !c.sR ? `<span class="p2">호가 ${saleV}${t ? ` <small class="src">(실거래 대비 ${c.s >= t.price ? '+' : ''}${((c.s / t.price - 1) * 100).toFixed(1)}%)</small>` : ''}</span>` : '';
    const nt = c.note || {}, sh = S.opts.show || {};
    const star = sh.star && nt.star ? '<span class="st" title="별표">★</span>' : '';
    return `<button type="button" class="opcard${t ? '' : ' noq'}${c.rlHi ? ' rhi' : c.rlLo ? ' rlo' : ''}" data-n="${esc(String(it.n))}" data-g="${c.g}" title="${esc(it.dn || '')} ${esc(it.nm)}${rnm(it)}${t ? ` · 국토부 매매 실거래 ${dFull(t.d)} · ${t.floor}층 (직거래 제외)` : ''} · 눌러서 메뉴">` +
      `${star}<b>${esc(it.nm)}</b>${ONE ? `<span class="rgn">${esc(regName(it.code))}</span>` : ''}${KIND[it.kind] ? `<span class="tg">${KIND[it.kind]}</span>` : ''} <span class="m">${[yy, hh].filter(Boolean).join(' · ')}</span>${main}${quote}</button>`;
  }
  function cardHtml(c) {
    const it = c.it, q = c.q || {}, yy = it.yr ? `’${String(it.yr).slice(2)}` : '', hh = it.hh ? `${(+it.hh).toLocaleString()}세대` : '';
    const inv = S.opts.axis === 'inv';
    const altTxt = c.rAlt ? `(${q.rAltYm % 100}월)` : '';
    // 전세: 호가 → 지난 호가(주황) → 실거래(빨강). 매매가 실거래(빨강)면 전세도 빨강 + 출처 글자
    const red = !!c.sR;
    const rentV = q.r != null ? (red ? `<span class="fr">${eok(q.r)}<small class="src">(호가)</small></span>` : eok(q.r))
      : c.rAlt ? `<span class="${red ? 'fr' : 'fo'}">${eok(q.rAlt)}<small class="src" title="이번 달 전세 호가가 없어 ${ymLabel(q.rAltYm)} 전세 호가를 썼어요">(${q.rAltYm % 100}월 호가)</small></span>`
      : c.rR ? `<span class="fr" title="국토부 전세 실거래 ${dFull(c.rR.d)} · ${c.rR.floor}층">${eok(c.rR.price)}<small class="src">(${dShort(c.rR.d)})</small></span>` : '';
    const rentNo = c.s != null ? ' · <span class="nx">전세 없음</span>' : '';
    const rent = S.opts.rent ? (rentV ? ` · 전세 ${rentV}` : rentNo) : '';
    const saleV = c.sR ? `<span class="fr" title="매매 호가가 없어 국토부 매매 실거래 ${dFull(c.sR.d)} · ${c.sR.floor}층 거래를 썼어요">매매 <em>${eok(c.s)}</em><small class="src">(${dShort(c.sR.d)})</small></span>` : `매매 <em>${eok(c.s)}</em>`;
    const whyT = q.ym && c.s == null && q.sn != null ? (q.sn > 0 ? 'low' : 'none') : '';     // 매매 빈칸 이유 (수집 버튼 결과의 매물 수로)
    const noTxt = c.sNo ? '<span class="nx">최근거래 없음</span>' : whyT === 'low' ? `<span class="nx" title="매매 매물 ${q.sn}개가 있지만 모두 3층 이하·꼭대기 층이라 빈칸">저층·꼭대기만</span>`
      : whyT === 'none' ? '<span class="nx" title="이 달 네이버에 이 평형 매매 매물이 없어요">매물 없음</span>' : '<span class="nx">호가 없음</span>';
    const shw = S.opts.show || {}, jitOn = shw.jit !== false;
    const flD = it.fl && it.fl[c.g];
    const flTag = flD ? `<span class="tg flx" title="${esc(flD)} 수집 때 수집 버튼이 이 카드를 못 모았어요 (네이버에서 못 찾음·불러오기 실패·중간에 멈춤). 보이는 값은 지난 호가예요.">⚠ 수집 실패</span>` : '';
    const ck = CHG && CHG.map.get(`${it.n}#${c.g}`);
    let chg = '';
    if (ck && ck[4] !== 'fail') {
      const [, , os, ns, kd, mv, , nsn] = ck, j = jitOn && jitOf(os, ns, nsn) ? ' jit' : '';
      const t = kd === 'up' || kd === 'dn' ? `${kd === 'up' ? '▲' : '▼'}${eokD(ns - os).replace(/^[+−]/, '')}` : kd === 'nw' ? 'NEW' : kd === 'gone' ? '빈칸' : '';
      const mvT = mv && (kd === 'up' || kd === 'dn');                         // ⇅ = 억대 칸이 바뀜 (새 호가·빈칸은 표시 안 함)
      if (t) chg = ` <span class="cg ${kd}${j}" title="이번 올리기(${esc(CHG.e.at)})에서 바뀜: 매매 ${os != null ? eok(os) : '-'} → ${ns != null ? eok(ns) : '-'}${mvT ? ' · 억대 칸 이동' : ''}">이번 ${t}${mvT ? '⇅' : ''}</span>`;
    }
    let cmp = '';
    if (S.opts.cmp && c.cmp) {
      const k = c.cmp.kind, pv = c.cmp.prev, what = inv ? '투자금' : '매매';
      const cj = jitOn && jitOf(c.cmp.pv, inv ? c.inv : c.s, q.sn) ? ' jit' : '';
      cmp = k === 'up' || k === 'dn' ? ` <span class="dl ${k}${cj}" title="${what} ${esc(pv.at || '')} ${eok(c.cmp.pv)} → ${eok(inv ? c.inv : c.s)}">${k === 'up' ? '▲' : '▼'}${eokD(c.cmp.d).replace(/^[+−]/, '')}${c.cmp.moved ? (c.cmp.moved === 'up' ? ' ⇡칸' : ' ⇣칸') : ''}</span>`
        : k === 'same' ? ' <span class="dl same">→ 그대로</span>' : k === 'new' ? ' <span class="dl nw">새 호가</span>' : k === 'gone' ? ` <span class="dl" title="${esc(pv.at || '')} ${what} ${eok(c.cmp.pv)}">호가 사라짐</span>` : '';
    }
    const skTag = q.sk ? '<span class="tg" title="세입자 없는 매물이 없어 세 낀 매물 최저가">세낀</span>' : '';
    let line;
    const fx = c.rAlt || c.rR || c.sR ? '*' : '';
    if (S.opts.axis === 'real') return realCardHtml(c, saleV);
    if (!inv) line = `<span class="p">${c.g}㎡ · ${c.s != null ? `${saleV}${skTag}${rent}` : `${noTxt}${rent}`}${cmp}${chg}${flTag}</span>`;
    else if (c.inv != null) line = `<span class="p${c.sR ? ' fr' : ''}">${c.g}㎡ · 투자금 <em>${eok(c.inv)}${fx}</em> · 전세가율 <em>${c.rate}%${fx}</em>${cmp}${chg}${flTag}</span><span class="p2">${saleV}${skTag} · 전세 ${rentV}</span>`;
    else line = `<span class="p">${c.g}㎡ · ${c.s != null ? `${saleV}${skTag} · <span class="nx">전세 없음</span>` : noTxt}${cmp}${chg}${flTag}</span>`;
    const nt = c.note || {}, sh = S.opts.show || {};
    const star = sh.star && nt.star ? '<span class="st" title="별표">★</span>' : '';
    const tags = sh.tag && (nt.tags || []).length ? nt.tags.map(t => `<span class="tgu">${esc(t)}</span>`).join('') : '';
    const surge = sh.surge && c.surge != null ? ` <span class="sg ${c.surge > 0 ? 'up' : 'dn'}" title="매물 수 ${esc(q.prev && q.prev.at || '')} ${q.prev && q.prev.sn}개 → ${q.sn}개">${c.surge > 0 ? '🔺' : '🔻'}매물 ${c.surge > 0 ? '+' : ''}${c.surge}%</span>` : '';
    const rl = sh.real && c.s != null && !c.sR ? Real.of(it, c.g) : null;
    const real = rl ? `<span class="rl" title="국토부 최근 매매 실거래 ${String(rl.d).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3')} · ${rl.floor}층">실거래 ${eok(rl.price)}(${String(rl.d).slice(2, 4)}.${+String(rl.d).slice(4, 6)}) 대비 호가 <b class="${c.s >= rl.price ? 'up' : 'dn'}">${c.s >= rl.price ? '+' : ''}${((c.s / rl.price - 1) * 100).toFixed(1)}%</b></span>` : '';
    const memo = sh.memo && nt.memo ? `<span class="mm" title="${esc(nt.memo)}">📝 ${esc(String(nt.memo).slice(0, 40))}${String(nt.memo).length > 40 ? '…' : ''}</span>` : '';
    const bar = sh.rateBar && c.rate != null ? ` style="border-left-color:rgba(48,164,108,${Math.min(1, Math.max(.15, (c.rate - 40) / 40)).toFixed(2)})"` : '';
    const old = !it.trk && !S.opts.vm && q.at && (Date.now() - new Date(String(q.at).replace(' ', 'T')).getTime()) > 30 * 864e5;
    return `<button type="button" class="opcard${c.s == null ? ' noq' : ''}${old ? ' old' : ''}"${bar} data-n="${esc(String(it.n))}" data-g="${c.g}" title="${esc(it.dn || '')} ${esc(it.nm)}${rnm(it)}${q.ym ? ` · ${ymLabel(q.ym)} 기록` : ''}${q.at ? ` · ${esc(String(q.at).slice(0, 16))} 수집` : ''}${q.atText ? ` · ${esc(q.atText)}` : ''}${old ? ' (30일 넘은 호가)' : ''}${c.rAlt ? ` · * 전세는 ${ymLabel(q.rAltYm)} 호가로 계산` : ''}${c.sR ? ` · 매매는 ${dFull(c.sR.d)} 실거래` : ''}${c.rR ? ` · 전세는 ${dFull(c.rR.d)} 실거래` : ''} · 눌러서 메뉴">` +
      `${star}<b>${esc(it.nm)}</b>${ONE ? `<span class="rgn">${esc(regName(it.code))}</span>` : ''}${KIND[it.kind] ? `<span class="tg">${KIND[it.kind]}</span>` : ''} <span class="m">${[yy, hh].filter(Boolean).join(' · ')}</span>${tags}` + line.replace(/<\/span>$/, `${surge}</span>`) + real + memo +
      (S.opts.ls !== false && q.ls != null && (c.s == null || q.ls < c.s) ? `<span class="lx" title="세 낀 매물까지 포함한 최저 호가${q.lsd ? ' · 그 매물 입주가능일: ' + esc(q.lsd) : ''}">세낀 최저 ${eok(q.ls)}${q.lsd ? ` · ${esc(String(q.lsd).replace(/\s*이후.*$/, '').slice(0, 14))}` : ''}</span>` : '') + `</button>`;
  }
  /* ═════════ 가격대·지역 거르기 (2026.12) ═════════
     · 가격대 S.opts.pr = { ax: 'sale'|'inv', lo, hi } (억 · lo 이상 hi 미만 · null = 끝 없음) — 지금 세로 기준(ax)과 같을 때만 적용
       억대 칸을 눌러 고름: 한 칸 = 그 줄만 · PC는 끌기 또는 Shift를 누른 채 두 칸 = 범위 · ▲▼ 줄 = 한 칸씩 넓히기 · 고른 칸을 다시 누르면 풀기
     · 지역 S.opts.colOnly = [보는 지역] (비면 전체) · S.opts.colHide = [숨긴 지역] (머리글 "이 열 숨기기"와 같은 기록)
       머리글 창 "이 지역만 보기" · PC는 Ctrl+클릭(Ctrl을 떼면 반영)·머리글 끌기 · 판 위 🔎 표시를 누르면 지역 창(검색·보기/숨기기)
     · S.opts.fFold = 표시·선택 상태·창을 접어 둠 (거르기는 그대로)
     · PC 한판정리 판에만 적용 (휴대폰 새 화면 m.html 한판은 그대로). 한판 엑셀·이미지의 "보이는 카드"는 이 거르기를 따름 */
  const F = (() => {
    const gapOpen = new Set();                         // 눌러서 편 "비어 있음" 줄 (이번에 열어 둔 동안만)
    let open = false, mode = 'only', q = '', shiftA = null, ctrlSel = null, ctrlFrom = false, drag = null, lastAll = [];
    const st = { dragJust: false, curCols: [], gapOpen };
    const prOn = () => { const p = S.opts.pr; return !!(p && p.ax === (S.opts.axis || 'sale') && (p.lo != null || p.hi != null)); };
    const inPr = (v) => { const p = S.opts.pr; return v != null && (p.lo == null || v / 10000 >= p.lo) && (p.hi == null || v / 10000 < p.hi); };
    const bandIn = (b) => { const p = S.opts.pr; return (p.lo == null || (b.lo !== -Infinity && b.lo >= p.lo)) && (p.hi == null || (b.hi !== Infinity && b.hi <= p.hi)); };
    const regOk = (code) => { const o = S.opts.colOnly || [], h = S.opts.colHide || []; return (!o.length || o.includes(code)) && !h.includes(code); };
    const passView = (c) => rgOk(c.it.code) && regOk(c.it.code) && (!prOn() || inPr(c.v));
    const anyOn = () => prOn() || (S.opts.colOnly || []).length > 0 || (S.opts.colHide || []).length > 0;
    /** 가격 구간 글자: 1억 폭 칸이면 "10~12억대", 아니면 "10~13억" (lo 이상 hi 미만) */
    const rangeText = (lo, hi, unit1) => ((lo == null || lo === -Infinity) && (hi == null || hi === Infinity) ? '모든 가격대' : hi == null || hi === Infinity ? `${fmt(lo)}억 이상` : lo == null || lo === -Infinity ? `${fmt(hi)}억 미만`
      : unit1 && Number.isInteger(lo) && Number.isInteger(hi) ? (hi - lo === 1 ? `${fmt(lo)}억대` : `${fmt(lo)}~${fmt(hi - 1)}억대`) : `${fmt(lo)}~${fmt(hi)}억`);
    const unit1Of = (bs, a, z) => bs.slice(a, z + 1).every(b => b.lo === -Infinity || b.hi === Infinity || b.hi - b.lo === 1);
    const spanLabel = (bs, i, j) => rangeText(bs[j].lo, bs[i].hi, unit1Of(bs, i, j));
    const ordered = (set) => { const all = allCols(); return all.filter(c => set.has(c)).concat([...set].filter(c => !all.includes(c))); };
    const norm = (t) => String(t || '').replace(/\s+/g, '').toLowerCase();

    function fixOpts() {
      if (!Array.isArray(S.opts.colOnly)) S.opts.colOnly = [];
      if (!Array.isArray(S.opts.colHide)) S.opts.colHide = [];
      if (S.opts.pr != null && typeof S.opts.pr !== 'object') S.opts.pr = null;
      if (S.opts.invMax > 0) {                         // 예전 "투자금 ○억 이하" 칸 → 투자금 가격대로 옮김 (그 칸은 없앰)
        if (!S.opts.pr) S.opts.pr = { ax: 'inv', lo: null, hi: +S.opts.invMax };
        S.opts.invMax = 0; S.opts.invNa = false; saveOpts();
      }
    }
    /** 칸 i~j (번호가 작을수록 비싼 칸) → 가격대 */
    function prSet(bs, i, j) {
      const a = Math.min(i, j), b = Math.max(i, j), lo = bs[b].lo, hi = bs[a].hi;
      S.opts.pr = { ax: S.opts.axis || 'sale', lo: lo === -Infinity ? null : lo, hi: hi === Infinity ? null : hi };
      S.opts.fFold = false; gapOpen.clear(); shiftA = null;
      saveOpts(); render();
    }
    function bandClick(i, e, th) {
      const bs = bands();
      if (e.shiftKey) {                                // Shift를 누른 채 두 칸 → 범위
        if (shiftA == null) { shiftA = i; th.classList.add('opdrag'); U.toast('Shift를 누른 채 범위의 다른 끝 칸을 누르세요.'); }
        else prSet(bs, shiftA, i);
        return;
      }
      shiftA = null;
      if (prOn() && bandIn(bs[i])) { S.opts.pr = null; gapOpen.clear(); saveOpts(); render(); return; }   // 고른 칸을 다시 누르면 풀기
      prSet(bs, i, i);
    }
    function extend(dir) {
      if (!prOn()) return;
      const bs = bands(), sel = bs.map((b, i) => (bandIn(b) ? i : -1)).filter(i => i >= 0); if (!sel.length) return;
      const top = sel[0], bot = sel[sel.length - 1];
      if (dir === 'up' && top > 0) prSet(bs, top - 1, bot);
      if (dir === 'down' && bot < bs.length - 1) prSet(bs, top, bot + 1);
    }
    function setOnly(codes) {
      S.opts.colOnly = ordered(new Set(codes));
      S.opts.colHide = (S.opts.colHide || []).filter(c => !S.opts.colOnly.includes(c));   // 보기로 고른 지역은 숨김에서 뺌
      S.opts.fFold = false; saveOpts(); render();
    }
    /** PC: Ctrl을 누른 채 머리글 여러 개 → Ctrl을 떼면 반영 */
    function ctrlPick(code, th) {
      if (!ctrlSel) { const o = (S.opts.colOnly || []).filter(c => st.curCols.includes(c)); ctrlSel = new Set(o); ctrlFrom = o.length > 0; if (!ctrlFrom) U.toast('Ctrl을 누른 채 더 고르고, Ctrl을 떼면 고른 지역만 보여요.'); }
      if (ctrlSel.has(code)) ctrlSel.delete(code); else ctrlSel.add(code);
      if (ctrlFrom) th.classList.toggle('opunpick', !ctrlSel.has(code)); else th.classList.toggle('oppick', ctrlSel.has(code));
    }
    function ctrlDone() { if (!ctrlSel) return; const s = ctrlSel; ctrlSel = null; if (s.size) setOnly([...s]); else if (ctrlFrom) setOnly([]); else render(); }

    /* 판 위 🔎 표시 · 지역 창 */
    function chipText(all) {
      const o = (S.opts.colOnly || []).filter(c => all.includes(c)), h = S.opts.colHide || [], out = [];
      if (prOn()) { const p = S.opts.pr, bs = bands(), sel = bs.map((b, i) => (bandIn(b) ? i : -1)).filter(i => i >= 0); out.push((S.opts.axis === 'inv' ? '투자금 ' : '') + rangeText(p.lo, p.hi, sel.length ? unit1Of(bs, sel[0], sel[sel.length - 1]) : false)); }
      if (o.length) out.push(o.length === 1 ? `${regName(o[0])}만` : `${regName(o[0])} 외 ${o.length - 1}곳만`);
      if (h.length) out.push(`${h.length}곳 숨김`);
      return out.join(' · ') || '지역 고르기';
    }
    function draw(all) {
      lastAll = all;
      const el = document.getElementById('opFlt'), pane = document.getElementById('opFltP'); if (!el || !pane) return;
      if (!anyOn() && !open) { el.innerHTML = ''; pane.hidden = true; pane.innerHTML = ''; S.opts.fFold && (S.opts.fFold = false); return; }
      if (S.opts.fFold && anyOn()) { el.innerHTML = `<button type="button" class="opfdot" data-fx="unfold" title="고른 가격대·지역 펼치기 (거르기는 지금도 적용 중)">🔎</button>`; pane.hidden = true; pane.innerHTML = ''; open = false; return; }
      el.innerHTML = `<span class="opfchip"><button type="button" data-fx="open" title="눌러서 지역 고르기 창 열기·닫기">🔎 ${esc(chipText(all))} ${open ? '▴' : '▾'}</button>${anyOn() ? '<button type="button" data-fx="clear" title="가격대·지역 거르기를 모두 지워요">✕</button>' : ''}</span>${anyOn() ? '<button type="button" class="opffold" data-fx="fold" title="표시·선택 상태·창을 접어요 (거르기는 그대로)">« 접기</button>' : ''}`;
      pane.hidden = !open;
      if (open) drawPane();
    }
    function drawPane() {
      const pane = document.getElementById('opFltP');
      if (!pane.querySelector('#opRgQ')) {            // 검색칸은 처음 한 번만 그림 (한글 입력이 끊기지 않게)
        pane.innerHTML = `<div class="oprow1" id="opRgTop"></div>
          <div class="oprow1"><input type="search" id="opRgQ" placeholder="지역 검색 (분당, 영통, 동안…) · Enter = 맨 위 결과 고르기" autocomplete="off"><button type="button" data-ra="11">서울 전체</button><button type="button" data-ra="41">경기 전체</button><button type="button" data-ra="none">모두 해제</button></div>
          <div id="opRgL"></div>`;
      }
      const list = mode === 'only' ? (S.opts.colOnly || []) : (S.opts.colHide || []), set = new Set(list);
      pane.querySelector('#opRgTop').innerHTML = `<span class="opseg2"><button type="button" data-rm="only" class="${mode === 'only' ? 'on' : ''}">고른 지역만 보기</button><button type="button" data-rm="hide" class="${mode === 'hide' ? 'on hide' : ''}">고른 지역 숨기기</button></span>
        <span class="hint" style="margin:0">${mode === 'only' ? (set.size ? `${set.size}곳 보는 중` : '고른 지역이 없으면 전체가 보여요') : `${set.size}곳 숨김`} · 누르는 즉시 판에 반영</span><span class="grow"></span><button type="button" data-fx="close">닫기</button>`;
      const k = norm(q), hit = lastAll.filter(c => !k || norm(regName(c)).includes(k));
      const chip = (c) => { const on = set.has(c); return `<button type="button" data-rg="${esc(c)}" class="${on ? (mode === 'only' ? 'on' : 'hid') : ''}">${on ? (mode === 'only' ? '✓ ' : '⊘ ') : ''}${esc(regName(c))}</button>`; };
      const groups = [['서울', (c) => String(c).startsWith('11')], ['경기', (c) => String(c).startsWith('41')], ['인천·그 밖', (c) => !/^(11|41)/.test(String(c))]];
      pane.querySelector('#opRgL').innerHTML = groups.map(([n, f]) => { const cs = hit.filter(f); return cs.length ? `<div class="oprgh">${n}</div><div class="oprgs">${cs.map(chip).join('')}</div>` : ''; }).join('')
        || '<div class="hint" style="padding:4px 0">찾는 지역이 없어요.</div>';
    }
    function toggle(c) {
      if (mode === 'only') { const s = new Set(S.opts.colOnly || []); if (s.has(c)) s.delete(c); else s.add(c); setOnly([...s]); return; }
      const s = new Set(S.opts.colHide || []); if (s.has(c)) s.delete(c); else s.add(c);
      S.opts.colHide = ordered(s); S.opts.colOnly = (S.opts.colOnly || []).filter(x => !s.has(x)); saveOpts(); render();
    }
    function openPane(m) { open = true; S.opts.fFold = false; mode = m || ((S.opts.colHide || []).length && !(S.opts.colOnly || []).length ? 'hide' : 'only'); render(); setTimeout(() => { const i = document.getElementById('opRgQ'); if (i) i.focus(); }, 0); }
    function onClick(e) {
      const b = e.target.closest('button'); if (!b) return;
      const fx = b.dataset.fx;
      if (fx === 'open') { if (open) { open = false; q = ''; } else return openPane(); render(); return; }
      if (fx === 'close') { open = false; q = ''; render(); return; }
      if (fx === 'clear') { S.opts.pr = null; S.opts.colOnly = []; S.opts.colHide = []; S.opts.fFold = false; open = false; q = ''; gapOpen.clear(); saveOpts(); render(); return; }
      if (fx === 'fold') { S.opts.fFold = true; open = false; saveOpts(); render(); return; }
      if (fx === 'unfold') { S.opts.fFold = false; saveOpts(); render(); return; }
      if (b.dataset.rm) { mode = b.dataset.rm; drawPane(); return; }
      if (b.dataset.rg) { toggle(b.dataset.rg); return; }
      const ra = b.dataset.ra;
      if (ra) {
        const k = mode === 'only' ? 'colOnly' : 'colHide';
        const s = ra === 'none' ? new Set() : new Set([...(S.opts[k] || []), ...lastAll.filter(c => String(c).startsWith(ra))]);
        if (mode === 'only') setOnly([...s]); else { S.opts.colHide = ordered(s); S.opts.colOnly = (S.opts.colOnly || []).filter(x => !s.has(x)); saveOpts(); render(); }
      }
    }
    /* 끌어서 고르기 (PC 마우스) — 억대 칸 위아래 · 머리글 옆으로 */
    function paint() {
      const wrap = document.getElementById('opWrap'); if (!wrap || !drag) return;
      wrap.querySelectorAll('.opdrag').forEach(x => x.classList.remove('opdrag'));
      if (drag.k === 'b') { const a = Math.min(drag.a, drag.b), z = Math.max(drag.a, drag.b); wrap.querySelectorAll('tbody th[data-bi]').forEach(t => { const i = +t.dataset.bi; if (i >= a && i <= z) t.classList.add('opdrag'); }); }
      else { const cs = st.curCols, i = cs.indexOf(drag.a), j = cs.indexOf(drag.b), a = Math.min(i, j), z = Math.max(i, j); wrap.querySelectorAll('thead th[data-code]').forEach(t => { const x = cs.indexOf(t.dataset.code); if (x >= a && x <= z) t.classList.add('opdrag'); }); }
    }
    function wire() {
      document.getElementById('opFlt').onclick = onClick;
      const pane = document.getElementById('opFltP');
      pane.onclick = onClick;
      pane.oninput = (e) => { if (e.target.id === 'opRgQ') { q = e.target.value; drawPane(); } };
      pane.onkeydown = (e) => {
        if (e.target.id !== 'opRgQ') return;
        if (e.key === 'Escape') { if (q) { q = ''; e.target.value = ''; drawPane(); } else { open = false; render(); } return; }
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        const k = norm(e.target.value), first = lastAll.find(c => k && norm(regName(c)).includes(k));
        if (!first) return U.toast('찾는 지역이 없어요.');
        q = ''; e.target.value = ''; toggle(first);
      };
      const wrap = document.getElementById('opWrap');
      wrap.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey) return;
        if (e.target.closest('.opgrip')) return;        // ⠿ 는 열 옮기기 (colMove)
        const bt = e.target.closest('tbody th[data-bi]'), ht = e.target.closest('thead th[data-code]');
        if (bt) drag = { k: 'b', a: +bt.dataset.bi, b: +bt.dataset.bi };
        else if (ht && st.curCols.includes(ht.dataset.code)) drag = { k: 'c', a: ht.dataset.code, b: ht.dataset.code };
        if (drag) e.preventDefault();                  // 끄는 동안 글자가 선택되지 않게
      });
      wrap.addEventListener('pointerover', (e) => {
        if (!drag) return;
        const t = drag.k === 'b' ? e.target.closest('tbody th[data-bi]') : e.target.closest('thead th[data-code]');
        if (!t) return;
        const v = drag.k === 'b' ? +t.dataset.bi : t.dataset.code;
        if (v !== drag.b) { drag.b = v; paint(); }
      });
      document.addEventListener('pointerup', () => {
        if (!drag) return;
        const d = drag; drag = null;
        if (d.a === d.b) return;                        // 그냥 누른 것 → click 에서 처리
        st.dragJust = true; setTimeout(() => { st.dragJust = false; }, 0);
        if (d.k === 'b') prSet(bands(), d.a, d.b);
        else { const cs = st.curCols, i = cs.indexOf(d.a), j = cs.indexOf(d.b); setOnly(cs.slice(Math.min(i, j), Math.max(i, j) + 1)); }
      });
      window.addEventListener('keyup', (e) => { if (e.key === 'Control' || e.key === 'Meta') ctrlDone(); if (e.key === 'Shift' && shiftA != null) { shiftA = null; document.querySelectorAll('#opWrap .opdrag').forEach(x => x.classList.remove('opdrag')); } });
      window.addEventListener('blur', ctrlDone);
    }
    return Object.assign(st, { prOn, inPr, bandIn, regOk, passView, spanLabel, fixOpts, bandClick, extend, setOnly, ctrlPick, draw, openPane, wire });
  })();

  /* ═════════ 판 모양 (2026.12): 지역별 · 한 줄(모든 지역을 억대 줄 하나에, 비싼 순) · 가격순 표 ═════════ */
  const byValDesc = (a, b) => ((b.v ?? -Infinity) - (a.v ?? -Infinity)) || a.it.nm.localeCompare(b.it.nm, 'ko') || a.g - b.g;
  let ONE = false;                                    // 한 줄 판을 그리는 중 → 카드에 지역 이름
  const TCOL = [
    ['rk', '#', null], ['v', '', (c) => c.v], ['band', '억대 칸', null], ['nm', '단지', (c) => c.it.nm], ['reg', '지역', null], ['g', '평형', (c) => c.g],
    ['yr', '연식', (c) => +c.it.yr || null], ['hh', '세대수', (c) => +c.it.hh || null], ['s', '매매 호가', (c) => c.s], ['r', '전세', (c) => tblR(c)], ['gap', '갭(매−전)', (c) => tblGap(c)],
    ['rate', '전세가율', (c) => c.rate], ['sn', '매매 매물', (c) => (c.q || {}).sn], ['chg', '변동', null], ['at', '수집일', (c) => String((c.q || {}).at || '')],
  ];
  const tblR = (c) => { const q = c.q || {}; return q.r != null ? q.r : c.rAlt ? q.rAlt : null; };
  const tblGap = (c) => (c.inv != null ? c.inv : c.s != null && tblR(c) != null ? c.s - tblR(c) : null);
  function tblHtml(list, bs, inv) {
    const ts = S.opts.tsort || { k: 'v', d: -1 }, cols = columns(), ord = (code) => { const i = cols.indexOf(code); return i < 0 ? 999 : i; };
    const val = { v: (c) => c.v, reg: (c) => ord(c.it.code), band: (c) => c.v, ...Object.fromEntries(TCOL.filter(x => x[2]).map(x => [x[0], x[2]])) };
    const get = val[ts.k] || val.v;
    const withV = list.filter(c => c.v != null), noV = list.length - withV.length;
    const rows = withV.slice().sort((a, b) => { const x = get(a), y = get(b); if (x == null && y == null) return byValDesc(a, b); if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * ts.d || byValDesc(a, b); });
    const lab = (v) => { const i = bandIdx(bs, v); return i < 0 ? '' : bs[i].label; };
    const head = TCOL.map(([k, t]) => `<th data-ts="${k}" class="${k === ts.k ? 'on' : ''}${['rk', 'chg'].includes(k) ? ' ns' : ''}">${k === 'v' ? (inv ? '투자금' : '매매 호가') : t}${k === ts.k ? (ts.d < 0 ? ' ▼' : ' ▲') : ''}</th>`).filter((_, i) => !(TCOL[i][0] === 's' && !inv)).join('');
    const body = rows.slice(0, 3000).map((c, i) => {
      const q = c.q || {}, r = tblR(c), gap = tblGap(c), ck = CHG && CHG.map.get(`${c.it.n}#${c.g}`);
      const cmp = c.cmp && (c.cmp.kind === 'up' || c.cmp.kind === 'dn') ? `<span class="dl ${c.cmp.kind}">${c.cmp.kind === 'up' ? '▲' : '▼'}${eokD(Math.abs(c.cmp.d))}</span>` : c.cmp && c.cmp.kind === 'new' ? '<span class="dl new">새 호가</span>' : '';
      const ch = ck && ck[4] !== 'fail' && ck[2] != null && ck[3] != null && ck[2] !== ck[3] ? `<span class="cg ${ck[4]}">이번 ${ck[3] > ck[2] ? '▲' : '▼'}${eokD(Math.abs(ck[3] - ck[2]))}</span>` : ck && ck[4] === 'nw' ? '<span class="cg nw">이번 NEW</span>' : '';
      const fl = c.it.fl && c.it.fl[c.g] ? '<span class="tg flx">⚠</span>' : '';
      return `<tr class="optr${c.sR ? ' sr' : ''}" data-n="${esc(String(c.it.n))}" data-g="${c.g}"><td class="r">${i + 1}</td><td class="r"><b>${eok(c.v)}</b></td><td>${esc(lab(c.v))}</td><td>${esc(c.it.nm)}${KIND[c.it.kind] ? ` <span class="tg">${KIND[c.it.kind]}</span>` : ''}${q.sk ? ' <span class="tg">세낀</span>' : ''}${fl}</td>
        <td>${esc(regName(c.it.code))}</td><td class="r">${c.g}㎡</td><td class="r">${c.it.yr || ''}</td><td class="r">${c.it.hh ? (+c.it.hh).toLocaleString() : ''}</td>${inv ? `<td class="r">${c.s != null ? eok(c.s) : ''}</td>` : ''}
        <td class="r">${r != null ? eok(r) : ''}</td><td class="r">${gap != null ? eok(gap) : ''}</td><td class="r">${c.rate != null ? c.rate + '%' : ''}</td><td class="r">${q.sn ?? ''}</td><td>${cmp}${ch}</td><td>${esc(String(q.at || '').slice(2, 10))}</td></tr>`;
    }).join('');
    return `<div class="optblbar"><b>가격순 표</b><span class="hint" style="margin:0">카드 ${withV.length}장${noV ? ` · 가격 없는 카드 ${noV}장은 빼고 보여요` : ''}${rows.length > 3000 ? ' · 3,000줄까지 보여요 (엑셀은 전부)' : ''} · 칸 제목을 누르면 정렬 · 줄을 누르면 카드 메뉴</span><span class="grow"></span><button type="button" data-act="tblx">📥 이 표 엑셀로</button></div>
      <div class="optblw"><table class="optbl"><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${TCOL.length}">보여 줄 카드가 없어요.</td></tr>`}</tbody></table></div>`;
  }
  function tblXls() {
    const bs = bands(); let list = cards().list; list.forEach(c => { c.cmp = cmpOf(c, bs); });
    list = list.filter(F.passView).filter(c => c.v != null).sort(byValDesc);
    const inv = S.opts.axis === 'inv', lab = (v) => { const i = bandIdx(bs, v); return i < 0 ? '' : bs[i].label; };
    const head = ['순위', inv ? '투자금(만원)' : '매매 호가(만원)', '억대 칸', '단지', '시·도', '지역', '평형(㎡)', '연식', '세대수', '매매 호가(만원)', '전세(만원)', '갭(만원)', '전세가율(%)', '매매 매물 수', '세낀', '수집일', '네이버번호'];
    const rows = list.map((c, i) => { const q = c.q || {}; return [i + 1, c.v, lab(c.v), c.it.nm, sidoOf(c.it.code), regName(c.it.code), c.g, c.it.yr || '', c.it.hh || '', c.s ?? '', tblR(c) ?? '', tblGap(c) ?? '', c.rate ?? '', q.sn ?? '', q.sk ? '세낀' : '', String(q.at || '').slice(0, 16), c.it.n]; });
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    U.xlsx(`한판정리_가격순_${rgOn() ? rgLabel() + '_' : ''}${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.xlsx`, [{ name: '가격순', rows: [head, ...rows] }]);
  }

  /* ═════════ 📁 폴더에서 새 결과 올리기 (2026.12): 수집 버튼이 결과를 저장하는 폴더를 한 번 연결 → 아직 안 올린 결과 파일만 골라 미리보기 ═════════
     올린 파일 이름은 S.opts.upl 에 기록 (js/onepan-core.js applyMany) · 45일 넘은 파일은 빼요 · 휴대폰은 폴더를 못 읽어서 PC 만 */
  let DIRH = null, DIRN = 0;
  const RES_RE = /^네이버(호가|지역호가)_.*\.(xlsx|json)$/i;
  const dirKV = (mode, fn) => new Promise((res, rej) => {
    const o = indexedDB.open('atlasOnepan', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('kv');
    o.onsuccess = () => { const tx = o.result.transaction('kv', mode), r = fn(tx.objectStore('kv')); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); };
    o.onerror = () => rej(o.error);
  });
  async function dirPerm(ask) {
    if (!DIRH) return false;
    try { const o = { mode: 'read' }; if (await DIRH.queryPermission(o) === 'granted') return true; if (ask && await DIRH.requestPermission(o) === 'granted') return true; } catch (e) {}
    return false;
  }
  async function dirNew() {
    const done = new Set([...(S.opts.upl || []), ...(S.opts.log || []).map(l => l.file)]), lim = Date.now() - 45 * 864e5, out = [];
    for await (const [name, h] of DIRH.entries()) {
      if (h.kind !== 'file' || !RES_RE.test(name) || done.has(name)) continue;
      const f = await h.getFile(); if (f.lastModified < lim) continue;
      out.push(f);
    }
    const xl = new Set(out.filter(f => /\.xlsx$/i.test(f.name)).map(f => f.name.replace(/\.xlsx$/i, '')));
    return out.filter(f => !(/\.json$/i.test(f.name) && xl.has(f.name.replace(/\.json$/i, '')))).sort((a, b) => a.lastModified - b.lastModified);   // 같은 이름 엑셀이 있으면 json 은 뺌
  }
  /** 버튼에 "아직 안 올린 결과 N개" 표시 (허락이 이미 있을 때만 조용히 셈) */
  async function dirBadge() {
    const b = document.getElementById('opDir'); if (!b) return;
    DIRN = 0;
    if (DIRH && await dirPerm(false)) { try { DIRN = (await dirNew()).length; } catch (e) { DIRN = 0; } }
    b.textContent = `📁 폴더에서 새 결과 올리기${DIRN ? ` (${DIRN})` : ''}`; impBadge();
    b.classList.toggle('hot', DIRN > 0);
    b.title = DIRH ? `연결한 폴더: ${DIRH.name}${DIRN ? ` · 아직 안 올린 결과 ${DIRN}개` : ''} (⚙로 폴더 바꾸기)` : '수집 버튼이 결과를 저장하는 폴더를 연결하면, 아직 안 올린 결과만 골라 한 번에 올려요';
  }
  async function dirPick() {
    if (!window.showDirectoryPicker) { U.toast('이 브라우저는 폴더 연결을 지원하지 않아요. 크롬 PC 에서 써 주세요.'); return false; }
    try { DIRH = await window.showDirectoryPicker({ id: 'atlasOnepan', mode: 'read' }); await dirKV('readwrite', st => st.put(DIRH, 'dir')); }
    catch (e) { if (e && e.name !== 'AbortError') U.toast('폴더를 연결하지 못했어요: ' + (e.message || e)); return false; }
    U.toast(`"${DIRH.name}" 폴더를 연결했어요. 앞으로 [📁 폴더에서 새 결과 올리기]를 누르면 아직 안 올린 결과만 골라 올려요.`);
    return true;
  }
  async function dirUpload() {
    if (!DIRH && !(await dirPick())) return;
    if (!(await dirPerm(true))) return U.toast('폴더 읽기를 허락해야 올릴 수 있어요.');
    let fs; try { fs = await dirNew(); } catch (e) { return U.toast('폴더를 읽지 못했어요: ' + (e.message || e) + ' · ⚙로 폴더를 다시 연결해 주세요.'); }
    if (!fs.length) { dirBadge(); return U.toast(`"${DIRH.name}" 폴더에 아직 안 올린 결과가 없어요. (45일 안의 네이버호가_… 파일만 봐요)`); }
    handleFiles(fs);
  }

  /* 2026.12 속도 D: 버튼을 연달아 누르면(평형 59·74, 권역 여러 개 …) 몰아서 그림.
     · 한동안 안 누르다 처음 누르면: 판을 흐리게 한 뒤(받았다는 표시) 바로 다음 화면에서 그림 — 기다림 없음
     · 방금 그린 직후(0.35초 안)에 또 누르면: 0.2초 동안 더 누르는지 보고 마지막 한 번만 그림 */
  let rPend = false, rTok = 0, rT = 0, rEnd = 0;
  function renderSoon() {
    const w = document.getElementById('opWrap'); if (w) w.classList.add('opbusy');
    if (performance.now() - rEnd < 350) { rPend = true; const tok = ++rTok; clearTimeout(rT); rT = setTimeout(() => { if (tok === rTok && rPend) render(); }, 200); return; }
    if (rPend) return;
    rPend = true; const tok = ++rTok;
    requestAnimationFrame(() => setTimeout(() => { if (tok === rTok && rPend) render(); }, 0));
  }
  function render() {
    rPend = false; rTok++; clearTimeout(rT);
    try { render0(); } finally { rEnd = performance.now(); }
  }
  function render0() {
    const wrap = document.getElementById('opWrap'); if (!wrap) return;
    wrap.classList.remove('opbusy');
    realLoad();
    CHG = (S.opts.show || {}).chg !== false && !S.opts.trk && !S.opts.vm ? chgLatest() : null;   // 가장 최근 올리기에서 바뀐 카드
    const bs = bands(), got = cards(), hid = got.hid;
    let list = got.list;
    list.forEach(c => { c.cmp = cmpOf(c, bs); });
    let cmpHid = 0;
    if (S.opts.cmp && S.opts.cmpOnly) { const keep = list.filter(c => ['up', 'dn', 'new', 'gone'].includes(c.cmp.kind)); cmpHid = list.length - keep.length; list = keep; }
    // 권역 (칩 숫자는 권역을 거르기 전 — 다른 필터는 적용한 뒤)
    const rgBase = YON ? list.filter(c => ydOk(c.it.code)) : list, ydHid = list.length - rgBase.length;   // 앞마당 밖 카드
    const rgCnt = {}; rgBase.forEach(c => { const k = rgOf(c.it.code); rgCnt[k] = (rgCnt[k] || 0) + 1; });
    const rgTotal = rgBase.length;
    list = list.filter(c => rgOk(c.it.code));
    const rgHid = rgTotal - list.length;
    // 가격대·지역 거르기 (listR = 지역만 거른 카드 → ▲▼ 줄의 "그 위/아래 카드 수"에 씀)
    const nPre = list.length, pOn = F.prOn();
    const listR = list.filter(c => F.regOk(c.it.code));
    list = pOn ? listR.filter(c => F.inPr(c.v)) : listR;
    const fHid = nPre - list.length;
    // 칸마다 카드 모으기
    const lay = S.opts.trk && S.opts.lay === 'tbl' ? 'tbl' : (S.opts.lay || 'reg'); ONE = lay === 'one';
    root.classList.toggle('lay-one', ONE); root.classList.toggle('lay-tbl', lay === 'tbl');
    document.querySelectorAll('#opLay button').forEach(b => b.classList.toggle('on', b.dataset.lay === lay));
    const cell = new Map();          // `${code}|${band idx or 'none'}` → [card]  (한 줄 판: code = ALL)
    const used = new Set();
    for (const c of list) {
      const k = `${ONE ? 'ALL' : c.it.code}|${rowOf(bs, c)}`;
      if (!cell.has(k)) cell.set(k, []); cell.get(k).push(c); used.add(c.it.code);
    }
    for (const arr of cell.values()) { if (ONE) arr.sort(byValDesc); else sortCards(arr); }   // 한 줄 판은 비싼 순
    const all = allCols().filter(rgOk);                                        // 고른 권역의 지역만
    const only = (S.opts.colOnly || []).filter(c => all.includes(c));
    let cols = only.length ? all.filter(c => only.includes(c))                 // 고른 지역은 카드가 없어도 보여 줌
      : S.opts.empty || !used.size ? all : all.filter(c => used.has(c));
    cols = cols.filter(c => !(S.opts.colHide || []).includes(c));
    VIEW_COLS = cols.slice(); LAST_LIST = list;                                // 열 자동 정렬·한 칸 옮기기가 쓰는 '지금 보이는 지역'
    const nRegs = cols.length;
    if (ONE) cols = ['ALL'];
    // 휴대폰: 지역 2곳씩 넘겨 보기
    lastMobile = isMobile();
    let pager = '';
    if (lastMobile && cols.length > MPER) {
      const pages = Math.ceil(cols.length / MPER); mPage = Math.min(Math.max(0, mPage), pages - 1);
      const opt = cols.map((c, i) => `<option value="${Math.floor(i / MPER)}" ${Math.floor(i / MPER) === mPage && i % MPER === 0 ? 'selected' : ''}>${esc(regName(c))}</option>`).filter((_, i) => i % MPER === 0).join('');
      pager = `<div class="oppager"><button type="button" data-pg="-1" ${mPage ? '' : 'disabled'}>◀</button><select id="opPgSel">${cols.map((c, i) => i % MPER === 0 ? `<option value="${i / MPER}" ${i / MPER === mPage ? 'selected' : ''}>${cols.slice(i, i + MPER).map(regName).map(esc).join(' · ')}</option>` : '').join('')}</select><span class="hint">${mPage + 1}/${pages}</span><button type="button" data-pg="1" ${mPage < pages - 1 ? '' : 'disabled'}>▶</button></div>`;
      void opt;
      cols = cols.slice(mPage * MPER, mPage * MPER + MPER);
    }
    F.curCols = cols.slice();
    const folded = new Set(S.opts.colFold || []);
    const td = (code, k) => { const arr = cell.get(`${code}|${k}`) || []; if (code === 'ALL') return `<td><div class="opflow">${arr.map(cardHtml).join('')}</div></td>`; return folded.has(code) ? `<td class="fold" data-code="${code}" title="접힌 지역 — 눌러서 펴기">${arr.length ? arr.length + '장' : ''}</td>` : `<td>${arr.map(cardHtml).join('')}</td>`; };
    const inv = S.opts.axis === 'inv', real = S.opts.axis === 'real';
    /* 2026.12 열 제목 아래 요약: 호가 판 = 비교 달 대비 오른/내린 카드 수 · 실거래 판 = 3달 신고가/신저가 카드 수 */
    const sumOf = new Map();
    for (const c of list) { const k = real ? (c.rlHi ? 'u' : c.rlLo ? 'd' : '') : c.cmp && c.cmp.kind === 'up' ? 'u' : c.cmp && c.cmp.kind === 'dn' ? 'd' : ''; if (!k) continue; const o = sumOf.get(c.it.code) || { u: 0, d: 0 }; o[k]++; sumOf.set(c.it.code, o); }
    const sumHtml = (code) => { const o = sumOf.get(code); if (!o) return ''; return `<small class="opsum" title="${real ? '3달 신고가 · 신저가 카드 수' : `${esc(cmpName())} 대비 매매 호가가 오른 · 내린 카드 수`}">${o.u ? `<b class="up">${real ? '신고' : '▲'}${o.u}</b>` : ''}${o.u && o.d ? ' ' : ''}${o.d ? `<b class="dn">${real ? '신저' : '▼'}${o.d}</b>` : ''}</small>`; };
    const head = ONE ? `<tr><th class="band">${inv ? '투자금' : real ? '실거래' : '억대'}</th><th class="opall">전체 <small>지역 ${used.size}곳 · 억대 칸 안은 비싼 순</small></th></tr>` : `<tr><th class="band">${inv ? '투자금' : real ? '실거래' : '억대'}</th>${cols.map(c => `<th data-code="${c}" class="${folded.has(c) ? 'fold' : ''}" title="눌러서 이 지역 열 접기 · 숨기기 · 옮기기"><span class="opgrip" data-grip="${c}" title="잡고 옆으로 끌면 이 열을 옮겨요">⠿</span>${folded.has(c) ? esc(regName(c).replace(/^\S+시\s+/, '')) : colName(c)}${folded.has(c) ? '' : sumHtml(c)}</th>`).join('')}</tr>`;
    // 보여 줄 억대 줄: 가격대를 골랐으면 그 칸들 · 아니면 카드가 있는 맨 위~맨 아래 (단지가 있을 때만)
    let top = 0, bot = bs.length - 1;
    const selI = pOn ? bs.map((b, i) => (F.bandIn(b) ? i : -1)).filter(i => i >= 0) : [];
    if (selI.length) { top = selI[0]; bot = selI[selI.length - 1]; }
    else { const idx = list.map(c => bandIdx(bs, c.v)).filter(i => i >= 0); if (idx.length) { top = Math.max(0, Math.min(...idx)); bot = Math.min(bs.length - 1, Math.max(...idx)); } else { top = bs.length; bot = bs.length - 1; } }   // 값 있는 카드가 없으면 억대 줄 없이 '가격 없음'만
    const showSel = pOn && !S.opts.fFold, W = cols.length + 1;
    const filled = (i) => cols.some(c => (cell.get(`${c}|${i}`) || []).length);
    const bandRow = (i) => `<tr><th class="band${showSel && selI.includes(i) ? ' opbsel' : ''}" data-bi="${i}" title="누르면 이 줄만 보기${showSel && selI.includes(i) ? ' · 다시 누르면 풀기' : ''} · 끌거나 Shift를 누른 채 두 칸을 누르면 범위">${esc(bs[i].label)}</th>${cols.map(c => td(c, i)).join('')}</tr>`;
    let rows = '';
    if (showSel && top > 0) { const n = listR.filter(c => { const k = bandIdx(bs, c.v); return k >= 0 && k < top; }).length; rows += `<tr class="opext" data-ext="up"><td colspan="${W}"><span>▲ 위로 한 칸 넓히기 · ${esc(bs[top - 1].label)}${n ? ` (그 위 카드 ${n}장)` : ''}</span></td></tr>`; }
    for (let i = top; i <= bot; i++) {
      if (!filled(i)) {                                                       // 카드가 없는 줄이 2줄 넘게 이어지면 한 줄로 접음
        let j = i; while (j + 1 <= bot && !filled(j + 1)) j++;
        if (j > i) {
          const k = `${i}-${j}`;
          if (F.gapOpen.has(k)) for (let x = i; x <= j; x++) rows += bandRow(x);
          else rows += `<tr class="opgap" data-gap="${k}"><td colspan="${W}"><span>⋯ ${esc(F.spanLabel(bs, i, j))} · 비어 있음 (눌러서 펴기)</span></td></tr>`;
          i = j; continue;
        }
      }
      rows += bandRow(i);
    }
    if (showSel && bot < bs.length - 1) { const n = listR.filter(c => { const k = bandIdx(bs, c.v); return k > bot; }).length; rows += `<tr class="opext" data-ext="down"><td colspan="${W}"><span>▼ 아래로 한 칸 넓히기 · ${esc(bs[bot + 1].label)}${n ? ` (그 아래 카드 ${n}장)` : ''}</span></td></tr>`; }
    const nor = inv && list.some(c => rowOf(bs, c) === 'nor') ? `<tr class="none"><th class="band" title="매매 호가는 있는데 전세 호가가 없어(최근 3개월에도 없음) 투자금을 계산하지 못한 카드">전세 호가 없음</th>${cols.map(c => td(c, 'nor')).join('')}</tr>` : '';
    const none = pOn ? '' : `<tr class="none"><th class="band" title="${real ? `최근 ${S.opts.rper || 3}개월 안에 매매 실거래가 없는 카드` : `매매 값이 없는 카드 (호가 없음${S.fill.sr.on ? ' · 기간 안 실거래도 없음' : ''})`}">${real ? '최근 거래 없음' : '가격 없음'}</th>${cols.map(c => td(c, 'none')).join('')}</tr>`;   // 가격대를 고르면 호가 없음 줄은 숨김
    root.dataset.size = S.opts.size || 'm';
    const rgEmpty = rgOn() && rgTotal - rgHid === 0;                    // 고른 권역에 카드가 하나도 없음
    const rgHas = rgEmpty && (S.opts.trk ? allCols().some(rgOk) : Object.values(S.items).some(it => it && rgOk(it.code)));   // 단지는 있는데 필터로 숨었는지
    wrap.innerHTML = rgEmpty ? `<p class="hint" style="padding:18px 14px;margin:0">${YON && !RSEL.size ? '🏡 <b>앞마당</b> 지역' : `고른 권역(<b>${esc(rgLabel())}</b>)`}에 보여 줄 카드가 없어요. ${YON && !YSET.size
      ? `<b>앞마당</b> 탭에서 켠 지역이 없어요 — 앞마당 탭에서 지역 박스를 켜거나, 위 <b>🏡 앞마당</b> 칩을 꺼 주세요.`
      : rgHas
      ? `그 권역 단지가 지금 <b>필터</b>에 걸려 숨어 있어요 — 위 <b>켜진 필터</b>의 ✕로 풀어 보세요.`
      : `위 <b>권역</b>${YON ? '·<b>🏡 앞마당</b>' : ''} 칩을 바꾸거나, <b>가져오기 ▾ → 🗺 지역 전체 넣기</b>로 그 지역의 단지를 먼저 넣어 주세요.`}</p>`
      : lay === 'tbl' ? tblHtml(list, bs, inv) : pager + `<table class="opboard"><thead>${head}</thead><tbody>${rows}${nor}${none}</tbody></table>`;
    const nCx = S.opts.trk ? new Set(list.map(c => c.it.id)).size : Object.keys(S.items).length, nCard = list.length, nQ = list.filter(c => c.s != null && !c.sR).length;
    const last = (S.opts.log || [])[0];
    document.getElementById('opUpd').textContent = S.opts.vm ? `🗓 ${ymLabel(S.opts.vm)} 기록으로 보는 중${S.opts.trk ? ' (시세트래킹)' : ''}` : S.opts.trk ? '📈 시세트래킹 단지를 보는 중 (각 단지의 가장 최근 달 호가 · 읽기만 해요)' : last ? `호가 업데이트: ${String(last.at).slice(0, 16)} (${last.n}장)` : '아직 올린 호가가 없어요';
    const cc = (k) => list.filter(c => c.cmp && c.cmp.kind === k).length;
    const nAlt = list.filter(c => c.rAlt).length, nSR = list.filter(c => c.sR).length, nRR = list.filter(c => c.rR).length;
    const cmpTxt = S.opts.cmp ? ` · ${cmpName()} 대비${inv ? ' 투자금' : ''} 오름 ${cc('up')} · 내림 ${cc('dn')} · 그대로 ${cc('same')}${cc('new') ? ` · 새 호가 ${cc('new')}` : ''}${cmpHid ? ` · 그대로이거나 비교할 호가가 없는 카드 ${cmpHid}장 숨김` : ''}` : '';
    TR.later();                                                                // 🏁 거래·매물 순위 (판 다음에)
    G.later();                                                                 // 아래 그래프 두 개는 판을 먼저 보여 준 뒤, 화면 가까이 있을 때만 (2026.12 속도)
    remind();
    document.getElementById('opCapT').textContent = `${rgOn() ? `· ${rgLabel()} ` : ''}· ${S.opts.vm ? ymLabel(S.opts.vm) : (() => { const ms = monthsAll(); return ms[0] ? ymLabel(ms[0]) : ''; })()} · ${inv ? '투자금(매매−전세)' : real ? `매매 실거래(최근 ${S.opts.rper || 3}개월)` : '매매 호가'} 기준 · 카드 ${list.length}장`;
    document.getElementById('opSum').innerHTML = esc(`${S.opts.trk ? '시세트래킹 ' : ''}단지 ${nCx}개 · 카드 ${nCard}장 (호가 있음 ${nQ}) · 지역 ${ONE ? used.size : cols.length}곳${hid ? ` · 필터로 숨긴 카드 ${hid}장` : ''}${ydHid ? ` · 앞마당 밖 카드 ${ydHid}장` : ''}${rgHid ? ` · 권역(${rgLabelR()}) 밖 카드 ${rgHid}장` : ''}${fHid ? ` · 가격대·지역으로 뺀 카드 ${fHid}장` : ''}${nAlt && (inv || S.opts.rent) ? ` · 지난 전세 호가 ${nAlt}장` : ''}${nSR ? ` · 매매 실거래로 채움 ${nSR}장` : ''}${nRR ? ` · 전세 실거래로 채움 ${nRR}장` : ''}${cmpTxt}`);
    F.draw(all);
    rgDraw(rgCnt, rgTotal); barDraw();
  }
  /** 판의 지역 열 전체 (시세트래킹 보기면 시세트래킹에 있는 지역만) */
  function allCols() {
    let all = columns();
    if (S.opts.trk) { const tc = new Set(typeof Tracking !== 'undefined' ? Tracking.all().map(t => t.code) : []); all = [...all, ...[...tc].filter(c => !all.includes(c) && S.regMap.has(c))].filter(c => tc.has(c)); }
    return all;
  }

  /* ── 단지 넣기 · 평형 넣고 빼기 ── */
  async function addFound(x) {
    if (!x) return;
    if (!x.nv) { U.toast('네이버 단지 목록이 없는 지역의 단지예요. 🔗 네이버 단지 연결에서 그 지역 목록을 먼저 올려 주세요.'); return; }
    const had = S.items[x.nv];
    const it = had || fromFinder(x);
    if (!Object.keys(it.ps || {}).length) { U.toast('이 단지의 평형 정보를 찾지 못했어요.'); return; }
    pickPyeong(it, !had);
  }
  function modal() {
    let m = document.getElementById('opModal');
    if (!m) {
      m = document.createElement('div'); m.className = 'modal'; m.id = 'opModal'; m.hidden = true;
      m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) m.hidden = true; });
      document.body.appendChild(m);
    }
    return m;
  }
  /** 평형 넣기/빼기 창 — isNew 면 저장하며 단지를 새로 넣음 */
  function pickPyeong(it, isNew) {
    const m = modal(), gs = Object.keys(it.ps).map(Number).sort((a, b) => a - b), sel = new Set(it.sel || []);
    const opt = (g) => { const p = it.ps[g]; return `<label class="${sel.has(g) ? 'on' : ''}"><input type="checkbox" data-g="${g}" ${sel.has(g) ? 'checked' : ''}>
      <span><b>${g}㎡</b> <small>${p.sup ? `공급 ${Math.round(p.sup)}㎡ · ` : ''}${p.hh ? `${p.hh.toLocaleString()}세대` : ''}${p.types.length > 1 ? ` · ${p.types.length}타입` : ''}</small></span></label>`; };
    m.innerHTML = `<div class="modalbox" style="width:min(640px,100%)"><div class="bar"><strong>${esc(it.nm)} — 평형 ${isNew ? '골라서 넣기' : '넣기/빼기'}</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0 0">${esc(S.regMap.get(it.code) ? S.regMap.get(it.code)[2] : '')} ${esc(it.dn || '')}${it.yr ? ` · ${it.yr}년` : ''}${it.hh ? ` · ${(+it.hh).toLocaleString()}세대` : ''} · 체크한 평형마다 카드가 한 장씩 생겨요.</p>
      <div class="presets" style="margin-top:8px"><button type="button" data-q="b3">59·74·84</button><button type="button" data-q="all">모두</button><button type="button" data-q="none">모두 해제</button></div>
      <div class="opps">${gs.map(opt).join('')}</div>
      <div class="oprow"><button class="primary" id="opOk">${isNew ? '이 평형으로 넣기' : '저장'}</button><button data-close>취소</button></div></div>`;
    m.hidden = false;
    const boxes = () => [...m.querySelectorAll('input[data-g]')];
    m.querySelector('.opps').onchange = (e) => { const l = e.target.closest('label'); if (l) l.classList.toggle('on', e.target.checked); };
    m.querySelector('.presets').onclick = (e) => {
      const q = e.target.dataset.q; if (!q) return;
      boxes().forEach(b => { b.checked = q === 'all' ? true : q === 'none' ? false : [59, 74, 84].includes(binOf(+b.dataset.g)); b.closest('label').classList.toggle('on', b.checked); });
    };
    document.getElementById('opOk').onclick = () => {
      const pick = boxes().filter(b => b.checked).map(b => +b.dataset.g);
      if (!pick.length) { if (isNew) return U.toast('평형을 하나 이상 골라 주세요.'); if (!confirm(`${it.nm}의 평형을 모두 빼면 단지도 판에서 빠져요. 뺄까요?`)) return; delete S.items[it.n]; }
      else { it.sel = pick; S.items[it.n] = it; }
      save(); m.hidden = true; render();
      const hidden = pick.length && (!passItem(it) || !pick.some(passG));
      U.toast(pick.length ? `${it.nm}: ${pick.map(g => g + '㎡').join(', ')} ${isNew ? '넣었어요' : '로 바꿨어요'}${hidden ? ' — 지금 필터(세대수·연식·평형) 때문에 판에는 안 보여요' : ''}` : `${it.nm}을(를) 뺐어요`);
    };
  }
  /** 카드 메뉴 안 ★ · 태그 · 메모 */
  function noteUi(n) {
    const nt = noteOf(n) || {}, tags = [...new Set([...(S.opts.tagList || []), ...(nt.tags || [])])];
    return `<div class="opnoteui"><button type="button" id="opNStar" class="${nt.star ? 'on' : ''}">${nt.star ? '★ 별표 빼기' : '☆ 별표 달기'}</button>
      <div class="optags">${tags.map(t => `<button type="button" data-tag="${esc(t)}" class="${(nt.tags || []).includes(t) ? 'on' : ''}">#${esc(t)}</button>`).join('')}<button type="button" data-newtag="1" title="새 태그 만들기">＋ 태그</button></div>
      <textarea id="opNMemo" rows="2" maxlength="200" placeholder="📝 메모 (예: 동 간 거리 좁음, 104동 뷰 좋음)">${esc(nt.memo || '')}</textarea></div>`;
  }
  function noteBind(m, n) {
    const re = () => { render(); const box = m.querySelector('.opnoteui'); if (box) box.outerHTML = noteUi(n); noteBind(m, n); };
    document.getElementById('opNStar').onclick = () => { setNote(n, { star: !(noteOf(n) || {}).star }); re(); };
    m.querySelector('.optags').onclick = (e) => {
      const b = e.target.closest('button[data-tag]');
      if (b) { const t = b.dataset.tag, cur = new Set((noteOf(n) || {}).tags || []); cur.has(t) ? cur.delete(t) : cur.add(t); setNote(n, { tags: [...cur] }); syncFilters(); re(); return; }
      if (e.target.closest('button[data-newtag]')) { const t = (prompt('새 태그 이름 (예: 초품아)') || '').trim().replace(/^#/, '').slice(0, 12); if (!t) return; if (!S.opts.tagList.includes(t)) S.opts.tagList.push(t); const cur = new Set((noteOf(n) || {}).tags || []); cur.add(t); setNote(n, { tags: [...cur] }); syncFilters(); re(); }
    };
    const ta = document.getElementById('opNMemo'); ta.onchange = () => { setNote(n, { memo: ta.value.trim() }); render(); };
  }
  /** 시세트래킹 보기에서 카드를 눌렀을 때 — 보기만 */
  function trkMenu(n, g) {
    const c = trkCards().list.find(x => x.it.n === n && x.g === g); if (!c) return;
    const it = c.it, q = c.q, m = modal();
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>${esc(it.nm)} ${g}㎡</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">${esc(regName(it.code))} ${esc(it.dn || '')}${it.yr ? ` · ${it.yr}년` : ''}${it.hh ? ` · ${(+it.hh).toLocaleString()}세대` : ''}<br>
      ${q.s != null || q.r != null ? `매매 ${q.s != null ? eok(q.s) : '-'}${q.r != null ? ` · 전세 ${eok(q.r)}` : ''} · ${esc(q.atText || '')}` : '시세트래킹에 적힌 호가가 없어요.'}<br>
      시세트래킹 단지는 여기서 볼 수만 있어요. 호가를 고치려면 시세트래킹 탭에서 해 주세요.</p>
      ${noteUi(n)}
      <button id="opTGr" class="primary">📈 호가 그래프</button>
      <button id="opTFav">${G.isFav(n, g) ? '➖ 관심 그래프에서 빼기' : '➕ 관심 그래프에 담기'}</button>
      <button id="opTGo">시세트래킹 탭으로 가기</button></div>`;
    m.hidden = false;
    document.getElementById('opTGr').onclick = () => G.cardDlg(n, g);
    noteBind(m, n);
    document.getElementById('opTFav').onclick = () => { m.hidden = true; G.toggleFav(n, g); };
    document.getElementById('opTGo').onclick = () => { m.hidden = true; const b = document.querySelector('#tabs button[data-tab="tracking"]'); if (b) b.click(); };
  }
  /** 카드를 눌렀을 때 */
  /** 2026.12 링크 칩: 카드를 누르면 [네이버 매매 ↗] [전세 ↗] [⋯ 메뉴] 칩이 먼저 뜸 (한판 앱 방식) */
  function nvOfCard(n) {
    if (String(n).startsWith('trk:')) {
      const t = typeof Tracking !== 'undefined' ? Tracking.all().find(x => 'trk:' + x.id === n) : null; if (!t) return null;
      const reg = S.regMap.get(t.code) || [];
      return { nv: t.nv || (typeof Finder !== 'undefined' && Finder.nvNo(t.code, t.key)) || null, code: t.code, name: t.name, sgg: reg[2], dong: t.dong };
    }
    const it = S.items[n]; if (!it) return null;
    return { nv: it.n, code: it.code, name: it.nm, sgg: (S.regMap.get(it.code) || [])[2], dong: it.dn };
  }
  function chipFor(el, n, g, menu) {
    const x = nvOfCard(n); if (!x) return menu();
    NvChip.show(el, Object.assign({ id: n + '#' + g, g, ignore: '#tab-onepan .opcard, #tab-onepan .optr', onMenu: menu }, x));
  }
  function cardMenu(n, g) {
    const it = S.items[n]; if (!it) return;
    const m = modal(), q = (it.q || {})[g] || {}, H = hist(it, g), hy = ymsOf(H).slice(0, 6);
    const hrows = hy.length ? `<table style="margin:6px 0;font-size:12.5px"><tr><th>달</th><th>매매</th><th>전세</th><th>투자금</th><th>매물(매/전)</th></tr>${hy.map(y => { const v = H[y]; return `<tr><td>${ymLabel(y)}</td><td>${v.s != null ? eok(v.s) : '-'}${v.sk ? ' <span class="tg">세낀</span>' : ''}</td><td>${v.r != null ? eok(v.r) : '-'}</td><td>${v.s != null && v.r != null ? eok(v.s - v.r) : '-'}</td><td>${v.sn ?? '-'} / ${v.rn ?? '-'}</td></tr>`; }).join('')}</table>` : '';
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>${esc(it.nm)} ${g}㎡</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">${esc(S.regMap.get(it.code) ? S.regMap.get(it.code)[2] : '')} ${esc(it.dn || '')}${it.yr ? ` · ${it.yr}년` : ''}${it.hh ? ` · ${(+it.hh).toLocaleString()}세대` : ''}<br>
      ${q.s != null ? `매매 ${eok(q.s)}${q.sn != null ? ` (${q.sn}개)` : ''}${q.r != null ? ` · 전세 ${eok(q.r)}` : ''}${q.at ? ` · ${esc(String(q.at).slice(0, 10))} 수집` : ''}` : '아직 호가가 없어요.'}</p>${hrows}
      ${noteUi(n)}
      <button id="opMGr" class="primary">📈 호가 그래프</button>
      <button id="opMFav">${G.isFav(n, g) ? '➖ 관심 그래프에서 빼기' : '➕ 관심 그래프에 담기'}</button>
      <button id="opMPs">평형 넣기/빼기</button>
      <button id="opMNv">네이버 매물 열기 (매매 · 낮은 가격순)</button>
      <button id="opMDelG">이 평형(${g}㎡)만 빼기</button>
      <button id="opMDel">단지 통째로 빼기</button></div>`;
    m.hidden = false;
    document.getElementById('opMPs').onclick = () => pickPyeong(it, false);
    document.getElementById('opMGr').onclick = () => G.cardDlg(n, g);
    noteBind(m, n);
    document.getElementById('opMFav').onclick = () => { m.hidden = true; G.toggleFav(n, g); };
    let nvPt = ''; NvUrl.pt(it.n, it.code, g).then(pt => { nvPt = pt; });                       // 평형 번호 (보통 바로 찾음)
    document.getElementById('opMNv').onclick = () => { window.open(NvUrl.url(it.n, { t: 's', pt: nvPt }), '_blank', 'noopener'); };
    document.getElementById('opMDelG').onclick = () => {
      it.sel = (it.sel || []).filter(x => x !== g);
      if (!it.sel.length) delete S.items[n];
      save(); m.hidden = true; render(); U.toast(`${it.nm} ${g}㎡ 카드를 뺐어요`);
    };
    document.getElementById('opMDel').onclick = () => {
      if (!confirm(`${it.nm}을(를) 한판정리에서 뺄까요? (모은 호가도 같이 지워져요)`)) return;
      delete S.items[n]; save(); m.hidden = true; render(); U.toast(`${it.nm}을(를) 뺐어요`);
    };
  }

  /* ═════════ 2단계: 엑셀로 호가 넣기 ═════════ */
  const GROUP = ['매매', '매매 개수', '전월 대비', '전세', '전세 개수', '전월 대비', '매-전(투자금)', '전월 대비', '전세가율', '전월 대비'];   // 수집 버튼·시세트래킹과 같은 양식

  /* ── 📥 한판 엑셀: 호가가 채워진 판을 그대로 (시트 ① 한판 · ② 목록) ── */
  function boardCards(all) {
    if (!all) {                                       // 지금 화면 그대로 (필터 · 바뀐 카드만 적용)
      const bs = bands(); let list = cards().list;
      list.forEach(c => { c.cmp = cmpOf(c, bs); });
      if (S.opts.cmp && S.opts.cmpOnly) list = list.filter(c => ['up', 'dn', 'new', 'gone'].includes(c.cmp.kind));
      return list.filter(F.passView);                 // 고른 가격대·지역

    }
    const keep = S.opts;                                // 필터를 잠깐 끄고 모든 카드
    S.opts = { ...keep, f: { ...DEF_OPTS.f, hh: 0, hhNa: true, yr: 0, ps: [], gmin: 0, gmax: 0 }, cmpOnly: false, invMax: 0, f2: { star: false, tag: '', surge: false } };
    try { const bs = bands(), list = cards().list; list.forEach(c => { c.cmp = cmpOf(c, bs); }); return list; }
    finally { S.opts = keep; }
  }
  function boardXlsDlg() {
    const vis0 = boardCards(false), all0 = boardCards(true);
    if (!all0.length) return U.toast('한판에 카드가 없어요. 먼저 단지를 넣어 주세요.');
    const bx = { lo: '', hi: '', none: false, regs: [], ...(S.opts.bx || {}) };
    const regAll = (() => { const used = new Set(all0.map(c => c.it.code)), cols0 = columns(); return cols0.filter(c => used.has(c)).concat([...used].filter(c => !cols0.includes(c))); })();
    const rgRegs = rgOn() ? regAll.filter(rgOk) : [];
    const regSel = new Set((rgRegs.length && rgRegs.length < regAll.length ? rgRegs : (bx.regs || [])).filter(c => regAll.includes(c)));   // 비면 전체 · 권역을 골랐으면 그 권역 지역
    const PRE = [['전체', '', ''], ['~5억', '', 5], ['5~10억', 5, 10], ['10~15억', 10, 15], ['15~20억', 15, 20], ['20~30억', 20, 30], ['30억~', 30, '']];
    const m = modal();
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>📥 한판 엑셀 받기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">호가가 채워진 한판을 엑셀로 받아요. 시트 두 장이에요 — <b>한판</b>(화면 모양 그대로) · <b>목록</b>(카드 한 장 = 한 줄, 정렬·필터·계산용).<br>
      ${S.opts.trk ? '지금은 📈 시세트래킹 단지로 보는 중이라 그 화면을 받아요.<br>' : ''}호가가 들어 있으니 <b>내 컴퓨터에만</b> 두세요.</p>
      <div style="margin-top:8px"><b style="font-size:13px">지역</b> <span class="hint" id="opBxRegN"></span>
        <span class="oprow" style="display:inline-flex;gap:4px;margin:0 0 0 6px"><button type="button" class="chip" data-rq="all">모두</button><button type="button" class="chip" data-rq="11">서울만</button><button type="button" class="chip" data-rq="41">경기만</button><button type="button" class="chip" data-rq="view">지금 판에 보이는 지역</button>${rgOn() ? `<button type="button" class="chip" data-rq="rg">${YON && !RSEL.size ? '🏡 앞마당 지역' : `고른 권역 (${esc(rgLabel())})`}</button>` : ''}</span>
        <div id="opBxReg" style="display:flex;flex-wrap:wrap;gap:2px 10px;max-height:120px;overflow:auto;margin-top:4px;font-size:12.5px">${regAll.map(c => `<label><input type="checkbox" data-reg="${c}"> ${esc(regName(c))}</label>`).join('')}</div></div>
      <div class="oprow" style="flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px">
        <b style="font-size:13px">가격대 (매매${S.fill.sr.on ? ' · 실거래로 채운 값 포함' : ' 호가'})</b>
        <input type="number" id="opBxLo" min="0" step="0.5" placeholder="최소" style="width:62px" value="${bx.lo}">억 이상 ~
        <input type="number" id="opBxHi" min="0" step="0.5" placeholder="최대" style="width:62px" value="${bx.hi}">억 미만
        <label style="font-size:12.5px"><input type="checkbox" id="opBxNone" ${bx.none ? 'checked' : ''}> 가격 없는 카드도 넣기</label></div>
      <div class="oprow chips opbxpre" style="flex-wrap:wrap;gap:4px;margin-top:4px" id="opBxPre">${PRE.map(([t, lo, hi]) => `<button type="button" class="chip" data-lo="${lo}" data-hi="${hi}">${t}</button>`).join('')}</div>
      <div class="hint" id="opBxCnt" style="margin:6px 0 2px"></div>
      <button class="primary" id="opBxVis"></button>
      <button id="opBxAll"></button>
      <div class="hint" id="opBxWhy" style="margin-top:4px"></div></div>`;
    m.hidden = false;
    const $i = (id) => document.getElementById(id);
    const read = () => {
      const lo = $i('opBxLo').value.trim(), hi = $i('opBxHi').value.trim();
      return { lo: lo === '' ? '' : +lo, hi: hi === '' ? '' : +hi, none: $i('opBxNone').checked, regs: [...regSel] };
    };
    const drawReg = () => {
      document.querySelectorAll('#opBxReg input[data-reg]').forEach(x => { x.checked = !regSel.size || regSel.has(x.dataset.reg); });
      $i('opBxRegN').textContent = regSel.size ? `${regSel.size}곳 / ${regAll.length}곳` : `전체 ${regAll.length}곳`;
    };
    $i('opBxReg').onchange = (e) => {
      const c = e.target.dataset.reg; if (!c) return;
      if (!regSel.size) regAll.forEach(x => regSel.add(x));
      if (e.target.checked) regSel.add(c); else regSel.delete(c);
      if (!regSel.size) { regSel.add(c); U.toast('지역을 하나 이상 골라 주세요.'); }
      if (regSel.size === regAll.length) regSel.clear();
      drawReg(); upd();
    };
    m.querySelector('.modalbox').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-rq]'); if (!b) return;
      const q = b.dataset.rq; regSel.clear();
      if (q === '11' || q === '41') regAll.filter(c => c.startsWith(q)).forEach(c => regSel.add(c));
      else if (q === 'view') { const v = new Set(vis0.map(c => c.it.code)); regAll.filter(c => v.has(c)).forEach(c => regSel.add(c)); }
      else if (q === 'rg') regAll.filter(rgOk).forEach(c => regSel.add(c));
      if (regSel.size === regAll.length) regSel.clear();
      drawReg(); upd();
    });
    const pass = (r) => (c) => {
      if (regSel.size && !regSel.has(c.it.code)) return false;
      if (c.s == null) return r.none;
      const e = c.s / 10000;
      return (r.lo === '' || e >= r.lo) && (r.hi === '' || e < r.hi);
    };
    const tagOf = (r) => (r.lo === '' && r.hi === '' ? '' : `${r.lo === '' ? '' : r.lo}-${r.hi === '' ? '' : r.hi}억`);
    let cur = null;
    const upd = () => {
      const r = read(), f = pass(r), vis = vis0.filter(f), all = all0.filter(f), ranged = r.lo !== '' || r.hi !== '';
      cur = { r, vis, all };
      $i('opBxCnt').innerHTML = ranged || !r.none
        ? `조건: ${ranged ? `<b>${r.lo === '' ? '' : r.lo + '억 이상'}${r.lo !== '' && r.hi !== '' ? ' ~ ' : ''}${r.hi === '' ? '' : r.hi + '억 미만'}</b>` : '<b>모든 가격</b>'}${r.none ? ' · 가격 없는 카드 포함' : ' · 가격 없는 카드 빼고'}`
        : '조건: <b>모든 가격</b> · 가격 없는 카드 포함';
      if (r.lo !== '' && r.hi !== '' && r.lo >= r.hi) $i('opBxCnt').innerHTML += ' — <span style="color:#ef4444">최소가 최대보다 작아야 해요</span>';
      $i('opBxVis').textContent = `지금 화면에 보이는 카드만 (${vis.length}장)`;
      $i('opBxVis').disabled = !vis.length;
      $i('opBxAll').textContent = `화면 필터 없이 (${all0.length}장 중 ${all.length}장)`;
      const same = vis0.length === all0.length;
      $i('opBxAll').disabled = same || !all.length;
      $i('opBxWhy').textContent = same ? '아래 버튼이 꺼진 이유: 지금은 화면 필터(평형·세대수·연식·전용)로 숨긴 카드가 없어서, "보이는 카드만"과 "전체"가 같은 파일이에요. 위 버튼으로 받으면 돼요.'
        : !all.length ? '이 가격대에 맞는 카드가 없어요.' : '';
      document.querySelectorAll('#opBxPre .chip').forEach(b => b.classList.toggle('on', String(b.dataset.lo) === String(r.lo) && String(b.dataset.hi) === String(r.hi)));
    };
    ['opBxLo', 'opBxHi'].forEach(id => { $i(id).oninput = upd; });
    $i('opBxNone').onchange = upd;
    $i('opBxPre').onclick = (e) => { const b = e.target.closest('.chip'); if (!b) return; $i('opBxLo').value = b.dataset.lo; $i('opBxHi').value = b.dataset.hi; upd(); };
    const go = (list, isAll) => {
      const r = cur.r; S.opts.bx = r; saveOpts();
      if (r.lo !== '' && r.hi !== '' && r.lo >= r.hi) return U.toast('가격대의 최소가 최대보다 작아야 해요.');
      m.hidden = true;
      const rgSame = rgOn() && regSel.size && regAll.filter(rgOk).length === regSel.size && [...regSel].every(rgOk);
      const rt = rgSame ? rgLabel() : regSel.size ? (regSel.size <= 2 ? [...regSel].map(c => regName(c).replace(/\s+/g, '')).join('+') : `${regSel.size}개지역`) : '';
      writeBoardXls(list, isAll, [rt, tagOf(r)].filter(Boolean).join('_'), r);
    };
    $i('opBxVis').onclick = () => go(cur.vis, false);
    $i('opBxAll').onclick = () => go(cur.all, true);
    drawReg(); upd();
  }
  /** 색 칠하는 엑셀 도구 (lib/xlsx-style.min.js · 한판 엑셀 받을 때만 한 번 불러옴). 못 불러오면 색 없이 기본 도구로 */
  let _xsP = null;
  function needXS() {
    if (window.XLSXS) return Promise.resolve(window.XLSXS);
    if (!_xsP) _xsP = new Promise((res, rej) => {
      const keep = window.XLSX, sc = document.createElement('script'); sc.src = 'lib/xlsx-style.min.js';
      sc.onload = () => { window.XLSXS = window.XLSX; if (keep) window.XLSX = keep; res(window.XLSXS); };
      sc.onerror = () => { _xsP = null; if (keep) window.XLSX = keep; rej(new Error('색 엑셀 도구를 못 불러왔어요')); };
      document.head.appendChild(sc);
    });
    return _xsP;
  }
  async function writeBoardXls(list, isAll, ptag, pr) {
    let X = null;
    try { X = await needXS(); } catch (e) { console.warn('[onepan] 색 엑셀', e); }
    if (!X) { try { await needXLSX(); X = XLSX; } catch (e) { return U.toast(e.message); } }
    const RED = 'EF4444', ORA = 'F59E0B';
    const paint = (ws, r, c, rgb, bold) => { const a = X.utils.encode_cell({ r, c }); if (!ws[a]) return; ws[a].s = { ...(ws[a].s || {}), font: { color: { rgb }, ...(bold ? { bold: true } : {}) } }; };
    const bs = bands(), cols0 = columns();
    const sgg = (c) => String((S.regMap.get(c) || [])[2] || c);
    const inv = S.opts.axis === 'inv';
    const bi = (c) => bandIdx(bs, c.v);
    const bandLab = (c) => { const r = rowOf(bs, c); return r === 'none' ? '가격 없음' : r === 'nor' ? '전세 호가 없음' : bs[r].label; };
    const sr = (c) => C.srcOf(c);
    const fillCol = (c) => (c.sR || c.rR ? RED : c.rAlt ? ORA : null);       // 판 칸 글자색: 실거래가 하나라도 있으면 빨강, 지난 호가만 있으면 주황
    const used = [...new Set(list.map(c => c.it.code))];
    let cols = cols0.filter(c => used.includes(c)).concat(used.filter(c => !cols0.includes(c)));
    if ((S.opts.empty || (S.opts.colOnly || []).length) && !isAll && !S.opts.trk) cols = cols0.filter(c => F.regOk(c) && rgOk(c));
    const ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
    const sorted = sortCards(list.slice()).sort((a, b) => ord(a.it.code) - ord(b.it.code));   // 지역 순 (같은 지역 안은 칸 안 정렬 순서 — 정렬은 순서를 지켜요)
    const cmpTxt = (c) => {
      const k = c.cmp && c.cmp.kind;
      if (k === 'up' || k === 'dn') return `${k === 'up' ? '▲' : '▼'}${eokD(c.cmp.d).replace(/^[+−]/, '')}${c.cmp.moved ? ' (칸 이동)' : ''}`;
      return k === 'new' ? '새 호가' : k === 'gone' ? '호가 사라짐' : k === 'same' ? '그대로' : '';
    };
    const lsOk = (c) => c.q && c.q.ls != null && (c.s == null || c.q.ls < c.s);
    const cellText = (c) => {
      const q = c.q || {};
      const rr = c.rr != null ? `${eok(c.rr)}${q.r != null ? (c.sR ? '(호가)' : '') : c.rAlt ? `(${q.rAltYm % 100}월 호가)` : c.rR ? `(실거래 ${dShort(c.rR.d)})` : ''}` : '';
      const ss = c.s != null ? `${eok(c.s)}${c.sR ? `(실거래 ${dShort(c.sR.d)})` : ''}` : c.sNo ? '최근거래 없음' : '호가 없음';
      let t = inv && c.inv != null ? `${c.it.nm} ${c.g}㎡ 투자금 ${eok(c.inv)}${c.rAlt || c.rR || c.sR ? '*' : ''} (매매 ${ss} / 전세 ${rr} · ${c.rate}%)`
        : `${c.it.nm} ${c.g}㎡ ${ss}${q.sk ? ' 세낀' : ''}`;
      if (!inv && S.opts.rent) t += rr ? ` / 전세 ${rr}` : c.s != null ? ' / 전세 없음' : '';
      if (S.opts.ls !== false && lsOk(c)) t += ` (세낀 최저 ${eok(q.ls)})`;
      const nt = c.note || {};
      if (S.opts.show.star && nt.star) t = '★ ' + t;
      if (S.opts.show.tag && (nt.tags || []).length) t += ' ' + nt.tags.map(x => '#' + x).join(' ');
      if (S.opts.cmp) { const x = cmpTxt(c); if (x && x !== '그대로') t += ` ${x}`; }
      return t;
    };
    const d = new Date(), pad = (n) => String(n).padStart(2, '0'), ymd = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const W = cols.length + 1;
    // 시트 ① 한판: 억대 칸마다 카드 수만큼 줄을 써요 (한 칸에 카드 한 장)
    const prTxt = pr && (pr.lo !== '' || pr.hi !== '') ? ` · 가격대 ${pr.lo === '' ? '' : pr.lo + '억 이상'}${pr.lo !== '' && pr.hi !== '' ? ' ~ ' : ''}${pr.hi === '' ? '' : pr.hi + '억 미만'}` : '';
    const title = `한판정리 · ${ymd}${S.opts.vm ? ` · ${ymLabel(S.opts.vm)} 기록` : ''} · ${isAll ? '전체' : '보이는 카드'} ${list.length}장${prTxt} · 세로 기준: ${inv ? '투자금(매매−전세)' : S.opts.trk ? '시세트래킹 매매 호가' : '네이버 매매 호가'} · 금액은 억 원${list.some(c => c.rAlt) ? ' · 주황 = 지난 달 전세 호가' : ''}${list.some(c => c.sR || c.rR) ? ' · 빨강 = 국토부 실거래(괄호 안 날짜)' : ''}`;
    const A = [[title, ...Array(W - 1).fill('')], [inv ? '투자금' : '억대', ...cols.map(sgg)]];
    const merges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(0, W - 1) } }];
    const idxs = list.map(bi).filter(i => i >= 0);
    const top = idxs.length ? Math.min(...idxs) : 0, bot = idxs.length ? Math.max(...idxs) : -1;
    const blocks = [];
    for (let i = top; i <= bot; i++) blocks.push({ lab: bs[i].label, pick: (c) => bi(c) === i });
    if (inv) blocks.push({ lab: '전세 호가 없음', pick: (c) => rowOf(bs, c) === 'nor', opt: 1 });
    blocks.push({ lab: '가격 없음', pick: (c) => rowOf(bs, c) === 'none', opt: 1 });
    const colorA = [];                                                     // [행, 열, 색]
    for (const b of blocks) {
      const per = cols.map(code => sorted.filter(c => c.it.code === code && b.pick(c)));
      const n = Math.max(1, ...per.map(a => a.length));
      if (b.opt && per.every(a => !a.length)) continue;
      const r0 = A.length;
      for (let k = 0; k < n; k++) {
        A.push([k ? '' : b.lab, ...per.map(a => (a[k] ? cellText(a[k]) : ''))]);
        per.forEach((a, j) => { const c = a[k]; const fc = c && fillCol(c); if (fc) colorA.push([r0 + k, j + 1, fc]); });
      }
      if (n > 1) merges.push({ s: { r: r0, c: 0 }, e: { r: r0 + n - 1, c: 0 } });
    }
    const ws1 = X.utils.aoa_to_sheet(A);
    colorA.forEach(([r, c, rgb]) => paint(ws1, r, c, rgb));
    paint(ws1, 0, 0, '000000', true);
    ws1['!merges'] = merges;
    ws1['!cols'] = [{ wch: 11 }, ...cols.map((_, j) => ({ wch: Math.min(48, Math.max(12, ...A.slice(1).map(r => String(r[j + 1] || '').length * 1.6))) }))];
    // 시트 ② 목록: 카드 한 장 = 한 줄 (금액은 만원 숫자)
    const head = ['지역', '단지명', '동', '종류', '연식', '세대수', '전용㎡', '매매(만원)', '매매 출처', '매매 개수', '전세(만원)', '전세 출처', '전세 개수', '투자금(만원)', '전세가율(%)', '투자금 계산 방법', '세낀', '세낀 최저(만원)', '세낀 입주', inv ? '투자금 칸' : '억대 칸',
      '기록 달', inv ? '비교 달 투자금(만원)' : '비교 달 매매(만원)', '변동(만원)', '비교', '비교 달', '매물 증감(%)', '최근 실거래(만원)', '실거래일', '실거래 대비 호가(%)', '별표', '태그', '메모', '수집일', '네이버번호'];
    const B = [head, ...sorted.map(c => {
      const it = c.it, q = c.q || {}, pv = q.prev || {};
      const rl = c.sR ? null : Real.of(it, c.g), nt = c.note || {};
      const how = c.inv == null ? (c.s == null ? '' : '계산 불가 (전세 없음)') : [c.sR ? '매매 실거래' : '', c.rAlt ? `${ymLabel(q.rAltYm)} 전세 호가` : c.rR ? '전세 실거래' : ''].filter(Boolean).join(' · ') || '이번 달 호가';
      return [sgg(it.code), it.nm, it.dn || '', KIND[it.kind] || (it.trk ? '' : '아파트'), it.yr || '', it.hh || '', c.g,
        c.s ?? '', sr(c).sTxt, c.sR ? '' : (q.sn ?? ''), c.rr ?? '', sr(c).rTxt, q.r != null ? (q.rn ?? '') : '', c.inv ?? '', c.rate ?? '', how, q.sk ? '세낀' : '', lsOk(c) ? q.ls : '', lsOk(c) ? (q.lsd || '') : '', bandLab(c),
        q.ym ? ymLabel(q.ym) : '', c.cmp && c.cmp.pv != null ? c.cmp.pv : '', c.cmp && c.cmp.d != null ? c.cmp.d : '', cmpTxt(c), pv.at ? String(pv.at).slice(0, 16) : '',
        c.surge ?? '', rl ? rl.price : '', rl ? String(rl.d).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3') : '', rl && c.s != null ? Math.round((c.s / rl.price - 1) * 1000) / 10 : '', nt.star ? '★' : '', (nt.tags || []).join(', '), nt.memo || '', it.trk ? (q.atText || '') : (q.at ? String(q.at).slice(0, 16) : ''), it.trk ? '' : (it.n ?? '')];
    })];
    const ws2 = X.utils.aoa_to_sheet(B);
    const iS = head.indexOf('매매(만원)'), iSs = iS + 1, iR = head.indexOf('전세(만원)'), iRs = iR + 1;
    sorted.forEach((c, k) => {
      const r = k + 1;
      if (c.sR) { paint(ws2, r, iS, RED); paint(ws2, r, iSs, RED); }
      const rc = c.rR || (c.sR && c.rr != null) ? RED : c.rAlt ? ORA : null;
      if (rc) { paint(ws2, r, iR, rc); paint(ws2, r, iRs, rc); }
    });
    head.forEach((_, i) => paint(ws2, 0, i, '000000', true));
    ws2['!cols'] = head.map((h, i) => ({ wch: Math.min(30, Math.max(String(h).length * 2 + 1, ...B.slice(1, 300).map(r => String(r[i] ?? '').length * 1.4)) + 1) }));
    ws2['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, B.length - 1), c: head.length - 1 } }) };
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws1, '한판');
    X.utils.book_append_sheet(wb, ws2, '목록');
    const tag = `${S.opts.trk ? '시세트래킹_' : ''}${inv ? '투자금기준_' : ''}${S.opts.vm ? S.opts.vm + '기록_' : ''}${isAll ? '전체_' : ''}${ptag ? ptag + '_' : ''}`;
    X.writeFile(wb, `한판정리_${tag}${ymd.replace(/-/g, '')}.xlsx`);
    U.toast(`한판 엑셀을 받았어요 (${list.length}장 · 시트 한판 · 목록)`);
  }

  /** 📈 시세트래킹 단지로 보는 중: 그 단지만 수집용 엑셀 (형식은 시세트래킹 탭과 같음 → 결과는 ②로 시세트래킹 기록에) */
  function exportTrkXls() {
    if (typeof Tracking === 'undefined' || typeof NaverQuote === 'undefined' || !NaverQuote.exportList) return U.toast('시세트래킹 기능을 찾지 못했어요.');
    const byId = new Map(Tracking.all().map(t => [t.id, t]));
    const f = S.opts.trkF || '';
    const all = Tracking.all().filter(t => !f || (t.folders || []).includes(f));
    const vis = [...new Set(cards().list.map(c => c.it.id))].map(id => byId.get(id)).filter(Boolean);
    if (!all.length) return U.toast('시세트래킹 단지가 없어요.');
    const m = modal(), fTxt = f ? `[${esc(f)}] 폴더 ` : '', safe = (s) => String(s).replace(/[\\/:*?"<>|\s]+/g, '_');
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>① 수집용 엑셀 받기 · 📈 시세트래킹 단지</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">받은 엑셀을 네이버페이 부동산(fin.land.naver.com)에서 <b><a href="#atlas-collector">아틀라스 수집 버튼</a> → [내 단지 호가]</b>에 넣고, 나온 결과를 <b>② 수집 결과 올리기</b>로 올리면 <b>시세트래킹 기록</b>에 들어가요 (이 판에도 바로 보여요).<br>호가가 들어 있는 파일이니 <b>내 컴퓨터에만</b> 두세요.</p>
      <div class="oprow"><button class="primary" id="opXVis" ${vis.length ? '' : 'disabled'}>지금 판에 보이는 카드만 (${vis.length}개)</button>
      <button id="opXAll">${fTxt}시세트래킹 단지 전부 (${all.length}개)</button></div></div>`;
    m.hidden = false;
    const go = (list, tag) => { m.hidden = true; NaverQuote.exportList(list, tag); };
    const codesIn = [...new Set(vis.map(t => t.code))];
    const cols0 = columns(); codesIn.sort((a, b) => cols0.indexOf(a) - cols0.indexOf(b));
    if (codesIn.length > 1) {
      m.querySelector('.modalbox').insertAdjacentHTML('beforeend', `<div class="oprow"><select id="opXReg">${codesIn.map(c => `<option value="${c}">${esc(regName(c))} (${vis.filter(t => t.code === c).length}개)</option>`).join('')}</select><button id="opXRegGo">이 지역만 (보이는 카드 중)</button></div>`);
      document.getElementById('opXRegGo').onclick = () => { const c = document.getElementById('opXReg').value; go(vis.filter(t => t.code === c), '한판정리_' + safe(regName(c))); };
    }
    document.getElementById('opXVis').onclick = () => go(vis, '한판정리_보이는카드');
    document.getElementById('opXAll').onclick = () => go(all, '한판정리' + (f ? '_' + safe(f) : ''));
  }
  /* ── 지역 고르기 칸 (① 수집용 엑셀 받기 · 🗺 지역 전체 넣기가 같이 씀) — 2026.12 시·도별 묶음 (서울·경기·인천·부산·대구·광주·대전·울산·세종 …) ──
     시·도 이름 앞 칸 = 그 시·도 전체 더하기/빼기 · ▾ = 접기/펴기(기억) · 지역 칸에는 시군구 이름만 (묶음이 시·도를 알려 줌) */
  const pause = (ms) => new Promise(r => setTimeout(r, ms));
  /** codes: 보일 지역들(판 순서) · sel: 고른 지역 Set · lab(code) → 이름 옆 작은 글자 */
  function regPickHtml(codes, sel, lab) {
    const groups = new Map();
    codes.forEach(c => { const k = sidoKey(c); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); });
    const rank = (k) => { const i = SIDO_ORDER.indexOf(k); return i < 0 ? 99 : i; };
    const keys = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const fold = new Set(S.opts.sgFold || []);
    const chip = (c) => `<label class="${sel.has(c) ? 'on' : ''}"><input type="checkbox" data-rc="${c}" ${sel.has(c) ? 'checked' : ''}>${esc(regRaw(c))}<span class="hint" style="margin:0">${lab ? lab(c) : ''}</span></label>`;
    return `<div class="oprow" style="margin-top:6px"><span>지역</span><span class="presets opregq"><button type="button" data-rq="all">전체</button><button type="button" data-rq="none">모두 해제</button></span><span class="hint" data-rcnt style="margin:0"></span><span class="hint" style="margin:0">· 시·도 이름 앞 칸을 누르면 그 시·도 전체를 더하거나 빼요</span></div>
      <div class="opregs">${keys.map(k => `<div class="opsg${fold.has(k) ? ' fold' : ''}" data-sg="${k}"><div class="opsgh"><label><input type="checkbox" data-sgc="${k}"><b>${esc(SIDO[k] || '기타')}</b><span class="hint" data-sgn="${k}" style="margin:0"></span></label><button type="button" class="opsgt" data-sgt="${k}" title="접기·펴기">${fold.has(k) ? '▸ 펴기' : '▾'}</button></div><div class="opsgb">${groups.get(k).map(chip).join('')}</div></div>`).join('')}</div>`;
  }
  /** 지역 칸 동작 연결 → onChange(고른 지역 배열). 고른 지역 배열을 돌려주는 함수를 돌려줌 */
  function regPickWire(m, onChange) {
    const boxes = () => [...m.querySelectorAll('input[data-rc]')];
    const picked = () => boxes().filter(b => b.checked).map(b => b.dataset.rc);
    const sync = () => {
      boxes().forEach(b => b.closest('label').classList.toggle('on', b.checked));
      m.querySelectorAll('.opsg').forEach(g => {
        const bs = [...g.querySelectorAll('input[data-rc]')], n = bs.filter(b => b.checked).length, h = g.querySelector('input[data-sgc]');
        h.checked = n > 0 && n === bs.length; h.indeterminate = n > 0 && n < bs.length;
        g.querySelector('[data-sgn]').textContent = ` ${n}/${bs.length}`; g.classList.toggle('has', n > 0);
      });
      const c = m.querySelector('[data-rcnt]'); if (c) c.textContent = `${picked().length}곳 고름`;
      onChange(picked());
    };
    m.querySelector('.opregq').onclick = (e) => {
      const b = e.target.closest('button[data-rq]'); if (!b) return;
      boxes().forEach(x => { x.checked = b.dataset.rq === 'all'; });
      sync();
    };
    const box = m.querySelector('.opregs');
    box.onchange = (e) => {
      const h = e.target.closest('input[data-sgc]');
      if (h) { const bs = [...h.closest('.opsg').querySelectorAll('input[data-rc]')], all = bs.every(b => b.checked); bs.forEach(b => { b.checked = !all; }); }
      sync();
    };
    box.onclick = (e) => {
      const t = e.target.closest('button[data-sgt]'); if (!t) return;
      const g = t.closest('.opsg'); g.classList.toggle('fold'); t.textContent = g.classList.contains('fold') ? '▸ 펴기' : '▾';
      S.opts.sgFold = [...m.querySelectorAll('.opsg.fold')].map(x => x.dataset.sg); saveOpts();
    };
    sync();
    return picked;
  }
  /** 받는 방식 고르기 (지역마다 따로 / 한 파일로) */
  const xModeHtml = (mode) => `<div class="oprow"><span>받는 방식</span>
      <label><input type="radio" name="opXm" value="each" ${mode !== 'one' ? 'checked' : ''}> 지역마다 따로 <span class="hint" style="margin:0">(지역 하나 = 파일 하나)</span></label>
      <label><input type="radio" name="opXm" value="one" ${mode === 'one' ? 'checked' : ''}> 고른 지역을 한 파일로</label></div>`;
  const xModeOf = (m) => ((m.querySelector('input[name="opXm"]:checked') || {}).value === 'one' ? 'one' : 'each');
  /** 여러 지역 수집용 엑셀 받기. groups = [{ code, list:[{it,g}] }] (판의 지역 순서대로) */
  async function writeMany(groups, mode, btn) {
    groups = groups.filter(g => g.list.length);
    if (!groups.length) return U.toast('받을 카드가 없어요.');
    const total = groups.reduce((a, g) => a + g.list.length, 0);
    if (mode === 'one' || groups.length === 1) {
      const names = groups.map(g => regName(g.code));
      await writeXls(groups.flatMap(g => g.list), names.length === 1 ? names[0] : `${names[0]}외${names.length - 1}곳`);
      return;
    }
    const keep = btn ? btn.textContent : '';
    try {
      for (let i = 0; i < groups.length; i++) {
        if (btn) { btn.disabled = true; btn.textContent = `받는 중 ${i + 1}/${groups.length} · ${regName(groups[i].code)}`; }
        await writeXls(groups[i].list, regName(groups[i].code), true);
        if (i < groups.length - 1) await pause(900);            // 크롬이 연달아 받는 파일을 놓치지 않게 조금씩 띄움
      }
    } finally { if (btn) { btn.disabled = false; btn.textContent = keep; } }
    U.toast(`수집용 엑셀 ${groups.length}개를 받았어요 (모두 ${total}장). 수집 버튼 [내 단지 호가]에 여러 개를 한꺼번에 넣으면 차례대로 모아요.`);
  }

  /** ① 수집용 엑셀 — 지역을 골라서 (지역마다 따로 / 한 파일로) · 지금 판에 보이는 카드만도 가능 */
  function exportXls(preset) {
    if (S.opts.trk) return exportTrkXls();
    if (preset && preset.type) preset = null;                          // 버튼 클릭 이벤트로 불렸을 때
    const all = [];
    for (const it of Object.values(S.items)) for (const g of (it.sel || [])) all.push({ it, g });
    if (!all.length) return U.toast('먼저 단지를 넣어 주세요.');
    const visKey = new Set(cards().list.map(c => `${c.it.n}#${c.g}`));
    const cols0 = columns(), ord = (c) => { const i = cols0.indexOf(c); return i < 0 ? 999 : i; };
    const codesIn = [...new Set(all.map(x => x.it.code))].sort((a, b) => ord(a) - ord(b));
    const xr = S.opts.xr || {};
    const rgCodes = rgOn() ? codesIn.filter(rgOk) : [];                    // 권역을 골랐으면 그 권역 지역부터
    const sel = new Set(((preset && preset.codes) || (rgCodes.length ? rgCodes : xr.codes) || []).filter(c => codesIn.includes(c)));
    const stMap = regStatus(), ym0 = nowYm();
    if (!sel.size) codesIn.forEach(c => sel.add(c));
    const m = modal();
    m.innerHTML = `<div class="modalbox" style="width:min(680px,100%);max-height:92vh;overflow:auto"><div class="bar"><strong>① 수집용 엑셀 받기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">받은 엑셀을 네이버페이 부동산(fin.land.naver.com)에서 <b><a href="#atlas-collector">아틀라스 수집 버튼</a> → [내 단지 호가]</b>에 넣으면 호가가 채워진 결과 엑셀이 나와요. 수집 버튼 v3.5부터는 <b>여러 파일을 한꺼번에 넣으면 차례대로</b> 모아요.</p>
      ${regPickHtml(codesIn, sel, c => ` ${all.filter(x => x.it.code === c).length} ${ST_DOT[(stMap.get(c) || {}).st || 'none']}`)}
      <p class="hint" style="margin:4px 0 0">지역 옆 점 = 마지막 수집 ${ST_DOT.ok} ${ST_DAYS[0]}일 안 · ${ST_DOT.mid} ${ST_DAYS[1]}일 안 · ${ST_DOT.old} ${ST_DAYS[1]}일 넘음 · ${ST_DOT.none} 아직 안 모음 (📋 수집 현황에서 자세히)</p>
      <div class="oprow"><span>카드</span>${[['all', '모두'], ['notyet', '이번 달 아직 안 모은 카드만'], ['fail', '⚠ 수집 실패 카드만']].map(([k, t]) => `<label><input type="radio" name="opXo" value="${k}" ${(xr.only || 'all') === k ? 'checked' : ''}> ${t} <span class="hint" data-xon="${k}" style="margin:0"></span></label>`).join('')}</div>
      <div class="oprow"><label><input type="checkbox" id="opXVisOnly" ${xr.vis && visKey.size !== all.length ? 'checked' : ''} ${visKey.size && visKey.size !== all.length ? '' : 'disabled'}> 지금 판에 보이는 카드만 <span class="hint" style="margin:0">(필터·거르기 적용, ${visKey.size}장)</span></label></div>
      ${xModeHtml(xr.mode)}
      <p class="hint" style="margin:4px 0 0">지역마다 따로 받으면 크롬이 처음 한 번 "여러 파일 다운로드 허용?"을 물어요 → <b>허용</b>을 눌러 주세요.</p>
      <div class="oprow"><button class="primary" id="opXGo">받기</button><button type="button" id="opXExt" hidden title="파일을 받지 않고 크롬 확장 '아틀라스 수집 도우미'에 바로 넣어요 — 예약 수집이 이 목록으로 돌아요">🔌 수집 도우미로 보내기</button><button data-close>취소</button></div>
      <p class="hint" id="opXExtH" hidden style="margin:4px 0 0">🔌 수집 도우미로 보내면 고른 <b>지역</b>과 <b>받는 방식</b>을 기억해서, 아틀라스를 열 때마다 그 지역의 <b>모든 카드</b>로 도우미 목록을 저절로 새로 고쳐요 (🔌 수집 도우미 창에서 끌 수 있어요).</p></div>`;
    m.hidden = false;
    const btn = m.querySelector('#opXGo');
    const groupsOf = (codes) => {
      const vis = m.querySelector('#opXVisOnly').checked;
      const only = (m.querySelector('input[name="opXo"]:checked') || {}).value || 'all';
      const okOnly = (x) => only === 'notyet' ? !hist(x.it, x.g)[ym0] : only === 'fail' ? !!(x.it.fl && x.it.fl[x.g]) : true;
      return codes.map(code => ({ code, list: all.filter(x => x.it.code === code && (!vis || visKey.has(`${x.it.n}#${x.g}`)) && okOnly(x)) }));
    };
    let picked = () => [];
    const upd = () => {
      const gs = groupsOf(picked()).filter(g => g.list.length), n = gs.reduce((a, g) => a + g.list.length, 0);
      const files = xModeOf(m) === 'one' || gs.length <= 1 ? (gs.length ? 1 : 0) : gs.length;
      btn.disabled = !n; btn.textContent = n ? `받기 (${n}장 · 파일 ${files}개)` : '받을 카드가 없어요';
      const cs = picked(), inC = all.filter(x => cs.includes(x.it.code));
      const cn = { all: inC.length, notyet: inC.filter(x => !hist(x.it, x.g)[ym0]).length, fail: inC.filter(x => x.it.fl && x.it.fl[x.g]).length };
      m.querySelectorAll('[data-xon]').forEach(e => { e.textContent = `(${cn[e.dataset.xon]})`; });
    };
    picked = regPickWire(m, upd);
    m.querySelector('#opXVisOnly').onchange = upd;
    m.querySelectorAll('input[name="opXo"]').forEach(r => { r.onchange = upd; });
    m.querySelectorAll('input[name="opXm"]').forEach(r => { r.onchange = upd; });
    upd();
    btn.onclick = async () => {
      const codes = picked(), mode = xModeOf(m);
      S.opts.xr = { codes, mode, vis: m.querySelector('#opXVisOnly').checked, only: (m.querySelector('input[name="opXo"]:checked') || {}).value || 'all' }; saveOpts();
      await writeMany(groupsOf(codes), mode, btn);
      m.hidden = true;
    };
    const xb = m.querySelector('#opXExt');
    if (typeof ExtLink !== 'undefined' && ExtLink.on()) {
      xb.hidden = false; m.querySelector('#opXExtH').hidden = false;
      xb.onclick = async () => {
        const codes = picked(), mode = xModeOf(m);
        S.opts.xe = { codes, mode }; saveOpts();
        xb.disabled = true; xb.textContent = '보내는 중…';
        try { const r = await ExtLink.sendList(false, groupsOf(codes), mode); U.toast(r.msg); if (r.ok) m.hidden = true; }
        finally { xb.disabled = false; xb.textContent = '🔌 수집 도우미로 보내기'; }
      };
    }
  }
  /** 수집 도우미에 보낼 수집용 파일 만들기. groups 를 안 주면 기억해 둔 지역(S.opts.xe)의 모든 카드 → { files:[{name,b64}], sig, cards } */
  async function extFiles(groups, mode) {
    await extEnsure();
    if (!groups) {
      const all = [];
      for (const it of Object.values(S.items)) for (const g of (it.sel || [])) all.push({ it, g });
      const cols0 = columns(), ord = (c) => { const i = cols0.indexOf(c); return i < 0 ? 999 : i; };
      const codesIn = [...new Set(all.map(x => x.it.code))].sort((a, b) => ord(a) - ord(b));
      const xe = S.opts.xe || {}, want = (xe.codes || []).filter(c => codesIn.includes(c));
      const codes = want.length ? want : codesIn;
      mode = xe.mode || 'each';
      groups = codes.map(code => ({ code, list: all.filter(x => x.it.code === code) }));
    }
    groups = groups.filter(g => g.list.length);
    const files = [];
    if (mode === 'one' || groups.length === 1) {
      const names = groups.map(g => regName(g.code));
      if (groups.length) await writeXls(groups.flatMap(g => g.list), names.length === 1 ? names[0] : `${names[0]}외${names.length - 1}곳`, true, files);
    } else for (const g of groups) await writeXls(g.list, regName(g.code), true, files);
    const cards = groups.reduce((a, g) => a + g.list.length, 0);
    const sig = String(nowStr().slice(0, 10)) + '|' + files.map(f => f.name.replace(/_\d{8}_/, '_') + ':' + f.ids.join(',')).join('|');   // 날짜가 바뀌거나 카드가 바뀌면 다시 보냄
    let h = 0; for (let i = 0; i < sig.length; i++) h = (h * 31 + sig.charCodeAt(i)) | 0;
    return { files: files.map(({ name, b64 }) => ({ name, b64 })), sig: String(h >>> 0), cards };
  }
  /** 수집용 엑셀 파일 만들기 (list = [{ it, g }], tag = 파일 이름에 넣을 지역) · 이름: 네이버수집용_한판정리_지역_날짜_장수.xlsx */
  async function writeXls(list, tag, quiet, out) {
    const cols = columns(), ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
    list = list.slice().sort((a, b) => ord(a.it.code) - ord(b.it.code) || a.it.nm.localeCompare(b.it.nm, 'ko') || a.g - b.g);
    const ym = nowYm();
    const fixed = ['지역', '단지명', '동', '연식', '세대수', '종류'], tail = ['아틀라스ID', '네이버번호', '전용㎡', '수집일', '세낀'];
    const top = ['한판정리 수집용 엑셀 — 아틀라스 수집 버튼 [내 단지 호가]에 넣으세요', '', '', '', '', '', ymLabel(ym), ...Array(GROUP.length - 1).fill(''), ...tail.map(() => '')];
    const head = [...fixed, ...GROUP, ...tail];
    const rows = list.map(({ it, g }) => [regName(it.code), it.nm, it.dn || '', it.yr || '', it.hh || '', KIND[it.kind] || '아파트', ...GROUP.map(() => ''), rowId(it, g), it.n, g, '', '']);
    const d = new Date(), pad = (n) => String(n).padStart(2, '0');
    const safe = (t) => String(t || '').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, '').slice(0, 30);
    const fname = `네이버수집용_한판정리_${safe(tag) || '전체'}_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${list.length}장.xlsx`;
    if (out) { out.push({ name: fname, b64: await U.xlsx(fname, [{ name: '시세트래킹', rows: [top, head, ...rows] }], { b64: true }), ids: rows.map(r => r[6 + GROUP.length]) }); return; }   // 수집 도우미로 보낼 때: 파일 내용만
    await U.xlsx(fname, [{ name: '시세트래킹', rows: [top, head, ...rows] }]);
    if (!quiet) U.toast(`${list.length}장짜리 수집용 엑셀을 받았어요. 수집 버튼 [내 단지 호가]에 넣어 주세요.`);
  }

  /* ═════════ ② 수집 결과 올리기 — 여러 파일 한 번에 (2026.12 2단계) ═════════
     파일마다 읽어 같은 달끼리 합친 미리보기 → 복구 지점 한 번 → 올리기 (계산은 js/onepan-core.js readMany·planMany·applyMany — 휴대폰과 같이 씀)
     · 이미 올린 파일은 건너뜀(다시 올리기 버튼) · 수집 버튼이 못 모은 카드는 지난 호가 그대로 + "⚠ 수집 실패" · 판에 없는 단지는 골라서 넣고 다시 보기 */
  const WHY = { low: '저층·꼭대기만', none: '매물 없음' };
  function handleFiles(fs) {
    fs = [...fs].filter(f => /\.(xlsx|json)$/i.test(f.name));
    if (!fs.length) return U.toast('수집 버튼 결과 파일(.xlsx 또는 .json)을 골라 주세요.');
    if (S.opts.trk) {                                   // 시세트래킹 보기: 결과는 시세트래킹 기록으로 (미리보기·복구 지점·직접 적은 값 보호는 시세트래킹과 같음)
      if (typeof NaverQuote === 'undefined' || !NaverQuote.upload) return U.toast('시세트래킹 올리기 기능을 찾지 못했어요.');
      return fs.length > 1 && NaverQuote.uploadMany ? NaverQuote.uploadMany(fs, () => render()) : NaverQuote.upload(fs[0], () => render());
    }
    uploadMany(fs);
  }
  async function uploadMany(files, force) {
    const rd = await readMany(files, force), pm = planMany(rd);
    const bad = rd.info.filter(f => f.err), before = rd.info.filter(f => f.dup === 'before'), twice = rd.info.filter(f => f.dup === 'twice');
    if (!pm.pl.length && !rd.fail.length && !rd.miss.length && !rd.add.length) {
      if (before.length && !bad.length) { if (confirm(`이미 올린 파일이에요:\n${before.map(f => '· ' + f.name).join('\n')}\n\n그래도 다시 올릴까요?`)) uploadMany(files, true); return; }
      return U.toast(bad.length ? `읽지 못했어요: ${bad[0].name} — ${bad[0].err}` : '파일에 단지가 없어요.');
    }
    const { pl, cnt, moves, had, later, lab } = pm;
    const jitOn = (S.opts.show || {}).jit !== false;
    const fmtQ = (q, why) => (q.s != null ? eok(q.s) : why ? `<span class="nx">${WHY[why]}</span>` : '-');
    const body = pl.filter(p => p.kind !== 'same').slice(0, 400).map(p => `<tr class="${jitOn && p.jit ? 'jit' : ''}"><td>${esc(regName(p.it.code))} <b>${esc(p.it.nm)}</b> ${p.x.g}㎡${p.x.sk ? ' <span class="tg">세낀</span>' : ''}</td>
      <td class="${p.kind === 'gone' ? '' : p.kind}">${fmtQ(p.old)} → ${fmtQ(p.x, p.why)}</td><td>${p.move ? `${esc(lab(p.old.s))} → <b>${esc(lab(p.x.s))}</b>` : ''}</td></tr>`).join('');
    const okF = rd.info.filter(f => f.n != null && !f.dup);
    const fileRows = rd.info.map(f => `<tr><td>${esc(f.name)}</td><td>${f.err ? `<span style="color:#f87171">읽지 못함: ${esc(f.err)}</span>`
      : f.dup === 'twice' ? '같은 파일을 두 번 골랐어요 — 한 번만 올려요' : f.dup === 'before' ? `<span style="color:#f59e0b">이미 올린 파일 — 건너뜀</span>`
      : `${f.region ? '<span class="tg">지역 호가</span> ' : ''}${esc(String(f.at).slice(0, 16))} → ${ymLabel(f.ym)} · 판의 카드 ${f.n}장${f.add ? ` · 판에 없는 ${f.add}장` : ''}${f.fail ? ` · 못 모은 카드 ${f.fail}` : ''}${f.skipped > f.fail ? ` · 판에 없는 못 모은 줄 ${f.skipped - f.fail}` : ''}${f.miss ? ` · 판에 없는 단지 ${f.miss}` : ''}`}</td></tr>`).join('');
    const yms = [...new Set(pm.yms)];
    const m = modal();
    m.innerHTML = `<div class="modalbox" style="width:min(860px,100%);max-height:92vh;overflow:auto"><div class="bar"><strong>② 수집 결과 올리기 — 미리보기${files.length > 1 ? ` (파일 ${files.length}개)` : ''}</strong><span class="grow"></span><button data-close>닫기</button></div>
      ${files.length > 1 || bad.length || before.length || twice.length ? `<div style="max-height:22vh;overflow:auto;margin:6px 0"><table><tr><th>파일</th><th>내용</th></tr>${fileRows}</table></div>${before.length ? `<div class="oprow" style="margin:0 0 6px"><button id="opForce">이미 올린 파일 ${before.length}개도 다시 올리기</button></div>` : ''}` : ''}
      <p style="margin:6px 0">카드 ${pl.length}장 — 새로 생긴 호가 <b class="nw">${cnt('nw')}</b> · 오름 <b class="up">${cnt('up')}</b> · 내림 <b class="dn">${cnt('dn')}</b> · 같음 ${cnt('same')}${cnt('gone') ? ` · 매매 호가 빈칸 ${cnt('gone')} (${['low', 'none'].map(w => [w, pl.filter(p => p.kind === 'gone' && p.why === w).length]).filter(x => x[1]).map(([w, n]) => `${WHY[w]} ${n}`).join(' · ')})` : ''} · 억대 칸이 바뀌는 카드 ${moves}장</p>
      ${yms.length ? `<p style="margin:0 0 6px">🗓 ${yms.map(ymLabel).join(' · ')} 기록으로 넣어요.${had ? ` 이 달 기록이 이미 있는 카드 ${had}장은 <b>새 것으로 바꿔요.</b>` : ''}${later ? ` (더 최근 달 기록이 있는 카드 ${later}장은 판의 '최신'이 그대로예요)` : ''}</p>` : ''}
      ${rd.fail.length ? `<p style="margin:0 0 6px;color:#f59e0b">⚠ 수집 버튼이 못 모은 카드 <b>${rd.fail.length}장</b>(네이버에서 못 찾음·불러오기 실패·중간에 멈춤)은 지난 호가를 그대로 두고 카드에 "⚠ 수집 실패"로 표시해요.</p>` : ''}
      ${rd.add.length ? `<details id="opAddD" open style="margin:0 0 6px"><summary style="cursor:pointer">🆕 판에 없는 단지·평형 <b>${rd.add.length}장</b> (지역 호가 결과) — 체크한 것은 판에 넣으면서 호가도 같이 올려요</summary>
        <div class="oprow" style="margin:4px 0"><button type="button" id="opAddAll">모두 고르기</button><button type="button" id="opAddNone">모두 풀기</button><span class="hint" data-addn style="margin:0"></span></div>
        <div style="max-height:24vh;overflow:auto;font-size:12.5px">${(() => { let last = ''; return rd.add.map((x, i) => { const h = x.code !== last ? `<div style="margin-top:4px;font-weight:700">${esc(regName(x.code))}</div>` : ''; last = x.code;
          return h + `<label style="display:block"><input type="checkbox" data-ai="${i}" checked> ${esc(x.nm)} ${x.bin}㎡${x.has ? ' <span class="hint">(판에 있는 단지 · 새 평형)</span>' : ''} <span class="hint">${(+x.hh || 0).toLocaleString()}세대${x.yr ? ` · ${x.yr}년` : ''} · 매매 ${x.s != null ? eok(x.s) : '없음'}</span></label>`; }).join(''); })()}</div></details>` : ''}
      ${rd.miss.length ? `<details id="opMissD" style="margin:0 0 6px"><summary style="cursor:pointer">📥 판에 없는 단지 <b>${rd.miss.length}줄</b> — 골라서 판에 넣고 같이 올리기</summary>
        <div class="oprow" style="margin:4px 0"><button type="button" id="opMissAll">모두 고르기</button><button type="button" id="opMissNone">모두 풀기</button><button type="button" class="primary" id="opMissAdd">고른 단지 판에 넣고 다시 보기</button></div>
        <div style="max-height:22vh;overflow:auto;font-size:12.5px">${rd.miss.map((x, i) => `<label style="display:block"><input type="checkbox" data-mi="${i}" checked> ${esc(missName(x))} ${missG(x) ? missG(x) + '㎡' : ''} <span class="hint">${x.s != null ? '매매 ' + eok(x.s) : '매매 없음'} · ${esc(x.file)}</span></label>`).join('')}</div></details>` : ''}
      ${jitOn ? '<p class="hint" style="margin:0 0 6px">흐린 줄 = 1% 미만 변동이거나 매물이 1개뿐인 값 (🏷 카드 표시에서 끌 수 있어요)</p>' : ''}
      <p class="hint" style="margin:0 0 6px">올리기 직전 상태는 <b>복구 지점</b>으로 자동 저장돼요. 다른 탭(시세트래킹·전수조사)의 기록은 바뀌지 않아요.</p>
      <div style="max-height:46vh;overflow:auto"><table><tr><th>단지 · 평형</th><th>매매 호가</th><th>억대 칸</th></tr>${body || '<tr><td colspan="3">바뀌는 호가가 없어요. (수집일만 새로 적어요)</td></tr>'}</table></div>
      <div class="oprow"><button class="primary" id="opApply" ${pl.length || rd.fail.length || rd.add.length ? '' : 'disabled'}>한판에 올리기</button><button data-close>취소</button></div></div>`;
    m.hidden = false;
    const $m = (id) => document.getElementById(id);
    if ($m('opForce')) $m('opForce').onclick = () => uploadMany(files, true);
    const addPick = () => [...m.querySelectorAll('input[data-ai]:checked')].map(b => rd.add[+b.dataset.ai]);
    if ($m('opAddD')) {
      const updA = () => { m.querySelector('[data-addn]').textContent = `${addPick().length}장 고름`; };
      $m('opAddAll').onclick = () => { m.querySelectorAll('input[data-ai]').forEach(b => { b.checked = true; }); updA(); };
      $m('opAddNone').onclick = () => { m.querySelectorAll('input[data-ai]').forEach(b => { b.checked = false; }); updA(); };
      $m('opAddD').addEventListener('change', updA); updA();
    }
    if ($m('opMissAdd')) {
      $m('opMissAll').onclick = () => m.querySelectorAll('input[data-mi]').forEach(b => { b.checked = true; });
      $m('opMissNone').onclick = () => m.querySelectorAll('input[data-mi]').forEach(b => { b.checked = false; });
      $m('opMissAdd').onclick = async () => {
        const pick = [...m.querySelectorAll('input[data-mi]:checked')].map(b => rd.miss[+b.dataset.mi]);
        if (!pick.length) return U.toast('넣을 단지를 골라 주세요.');
        $m('opMissAdd').disabled = true; $m('opMissAdd').textContent = '넣는 중…';
        const n = await addMissing(pick);
        U.toast(`판에 단지 ${n.cx}개(카드 ${n.cards}장)를 넣었어요. 미리보기를 다시 계산해요.`);
        render(); uploadMany(files, force);
      };
    }
    $m('opApply').onclick = async () => {
      $m('opApply').disabled = true;
      if (typeof Safety !== 'undefined' && Safety.point) {
        const ok = await Safety.point('한판정리 호가 올리기 직전', `${okF.map(f => f.name).join(', ').slice(0, 120)} · ${pl.length}장`);
        if (!ok && !confirm('복구 지점을 저장하지 못했어요. 그래도 올릴까요?')) { $m('opApply').disabled = false; return; }
      }
      let rdA = rd, pmA = pm, nAdd = 0;
      const ap = addPick();
      if (ap.length) {                                                    // 지역 호가: 고른 단지·평형을 판에 넣고 → 다시 읽어 같이 올림
        $m('opApply').textContent = '판에 넣는 중…';
        nAdd = (await addRegion(ap)).cards;
        rdA = await readMany(files, true); pmA = planMany(rdA);
      }
      applyMany(rdA, pmA);                                                // 달별 기록 · 올린 기록 · 수집 실패 표시 · 변동 기록 (js/onepan-core.js)
      m.hidden = true; render(); dirBadge(); extSyncUpl();
      syncFilters(); U.toast(`${yms.map(ymLabel).join('·') || '이번'} 호가를 올렸어요: 파일 ${okF.length}개 · ${pmA.pl.length}장${nAdd ? ` (새로 넣은 카드 ${nAdd}장 포함)` : ''} (억대 칸 바뀐 카드 ${moves}장)${rd.fail.length ? ` · 수집 실패 ${rd.fail.length}장` : ''} — 🔄 최근 변동에서 다시 볼 수 있어요`);
    };
  }
  /** 지역 호가에서 고른 단지·평형 → 판에 넣기 (네이버 단지 목록이 있으면 그 정보로, 없으면 결과 파일 정보로) */
  async function addRegion(list) {
    let cx = 0, cards = 0;
    const byCode = new Map();
    for (const x of list) {
      const code = x.code; if (!/^\d{5}$/.test(code)) continue;
      if (!byCode.has(code)) { const j = await nvGet(`${code}.json`); byCode.set(code, new Map(((j && j.items) || []).map(v => [+v.n, v]))); }
      const nx = byCode.get(code).get(+x.n);
      let it = S.items[x.n];
      if (!it) {
        it = nx ? fromNaver(code, nx) : { n: x.n, code, key: `${x.dn || ''}|${x.j || ''}|${x.nm || x.n}`, nm: x.nm || String(x.n), dn: x.dn || '', yr: x.yr || null, hh: x.hh || null, kind: x.kind || '', ps: {}, sel: [], q: {}, t: Date.now() };
        S.items[x.n] = it; cx++;
      }
      it.ps = it.ps || {};
      const b = binOf(x.exc), cand = Object.keys(it.ps).map(Number).filter(v => binOf(v) === b).sort((p, q) => Math.abs(p - x.exc) - Math.abs(q - x.exc));
      const g = cand[0] || Math.floor(x.exc);
      if (!it.ps[g]) it.ps[g] = { exc: x.exc, sup: x.sup || null, hh: 0, types: [] };
      if (!(it.sel || []).includes(g)) { it.sel = [...(it.sel || []), g].sort((p, q) => p - q); cards++; }
    }
    save();
    return { cx, cards };
  }
  /** 판에 없는 줄 → 이름·평형 (아틀라스ID = 지역코드|동|지번|이름#평형) */
  const missName = (x) => x.nm || String(x.id || '').split('#')[0].split('|').slice(3).join('|') || String(x.n || '');
  const missG = (x) => Math.floor(+(x.g || String(x.id || '').split('#')[1]) || 0);
  /** 판에 없는 단지 넣기 — 네이버 단지 목록에서 찾고, 없으면 파일에 있는 정보만으로 */
  async function addMissing(list) {
    let cx = 0, cards = 0;
    const byCode = new Map();
    for (const x of list) {
      const code = String(x.id || '').split('|')[0], n = +x.n || 0, g = missG(x);
      if (!/^\d{5}$/.test(code) || !n || !g) continue;
      if (!byCode.has(code)) { const j = await nvGet(`${code}.json`); byCode.set(code, new Map(((j && j.items) || []).map(v => [+v.n, v]))); }
      const nx = byCode.get(code).get(n);
      let it = S.items[n];
      if (!it) {
        const idp = String(x.id).split('#')[0].split('|');
        it = nx ? fromNaver(code, nx) : { n, code, key: idp.slice(1).join('|'), nm: missName(x), dn: idp[1] || '', yr: null, hh: null, kind: '', ps: {}, sel: [], q: {}, t: Date.now() };
        S.items[n] = it; cx++;
      }
      it.ps = it.ps || {}; if (!it.ps[g]) it.ps[g] = { exc: g, sup: null, hh: 0, types: [] };
      if (!(it.sel || []).includes(g)) { it.sel = [...(it.sel || []), g].sort((a, b) => a - b); cards++; }
    }
    save();
    return { cx, cards };
  }

  /* ═════════ 📋 수집 현황 (2026.12 3단계 C1): 지역마다 카드 · 호가 있음 · 이번 달 모음 · 마지막 수집 · 수집 실패 ═════════
     색: 🟢 14일 안 · 🟡 15~30일 · 🔴 30일 넘음 · ⚪ 아직 안 모음 — "오래된 지역 받기" = 30일 넘었거나 안 모은 지역을 골라 ① 수집용 엑셀 받기 창 열기 */
  const ST_DAYS = [14, 30];
  function regStatus() {
    const ym = nowYm(), today = Date.now(), map = new Map();
    for (const it of Object.values(S.items)) {
      if (!it || !it.code) continue;
      const o = map.get(it.code) || { code: it.code, cards: 0, q: 0, mon: 0, fail: 0, last: '' }; map.set(it.code, o);
      for (const g of (it.sel || [])) {
        o.cards++;
        const H = hist(it, g), y = ymsOf(H)[0], rec = y ? H[y] : null;
        if (rec && rec.s != null) o.q++;
        if (H[ym]) o.mon++;
        if (it.fl && it.fl[g]) o.fail++;
        const at = String((rec && rec.at) || '').slice(0, 16); if (at > o.last) o.last = at;
      }
    }
    for (const o of map.values()) {
      const t = o.last ? new Date(o.last.slice(0, 10) + 'T00:00:00').getTime() : NaN;
      o.days = isNaN(t) ? null : Math.max(0, Math.floor((today - t) / 864e5));
      o.st = o.days == null ? 'none' : o.days <= ST_DAYS[0] ? 'ok' : o.days <= ST_DAYS[1] ? 'mid' : 'old';
    }
    return map;
  }
  const ST_DOT = { ok: '🟢', mid: '🟡', old: '🔴', none: '⚪' };
  const stTxt = (o) => (!o ? '' : o.days == null ? '아직 안 모음' : `${o.last.slice(5, 10).replace('-', '/')} (${o.days}일 전)`);
  function statusDlg() {
    const map = regStatus();
    if (!map.size) return U.toast('판에 넣은 단지가 없어요. 🗺 지역 전체 넣기로 먼저 넣어 주세요.');
    const cols = columns(), ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
    let sg = rgOn() ? 'cur' : '', sort = (S.opts.stSort || 'ord');      // 권역을 골랐으면 그 권역부터
    const m = modal();
    const draw = () => {
      const all = [...map.values()];
      const sgs = [...new Set(all.map(o => rgOf(o.code)))].sort((a, b) => RGN_RANK[a] - RGN_RANK[b]);
      const inSg = (code) => !sg || (sg === 'cur' ? rgOk(code) : sg === 'metro' ? RGN_METRO.includes(rgOf(code)) : rgOf(code) === sg);
      let list = all.filter(o => inSg(o.code));
      list.sort(sort === 'old' ? (a, b) => (b.days == null ? 1e9 : b.days) - (a.days == null ? 1e9 : a.days) || ord(a.code) - ord(b.code) : (a, b) => ord(a.code) - ord(b.code));
      const cnt = (st) => list.filter(o => o.st === st).length, olds = list.filter(o => o.st === 'old' || o.st === 'none');
      m.innerHTML = `<div class="modalbox" style="width:min(820px,100%);max-height:92vh;overflow:auto"><div class="bar"><strong>📋 수집 현황</strong><span class="grow"></span><button data-close>닫기</button></div>
        ${DIRN ? `<p style="margin:4px 0;color:#eab308">📁 "${esc(DIRH ? DIRH.name : '')}" 폴더에 아직 안 올린 결과가 <b>${DIRN}개</b> 있어요. <button type="button" id="opStDir">지금 올리기</button></p>` : ''}
        <p class="hint" style="margin:4px 0">지역마다 마지막으로 호가를 모은 날이에요. ${ST_DOT.ok} ${ST_DAYS[0]}일 안 · ${ST_DOT.mid} ${ST_DAYS[0] + 1}~${ST_DAYS[1]}일 · ${ST_DOT.old} ${ST_DAYS[1]}일 넘음 · ${ST_DOT.none} 아직 안 모음</p>
        <div class="oprow"><label>권역 <select id="opStS"><option value="">전체</option>${rgOn() ? `<option value="cur" ${sg === 'cur' ? 'selected' : ''}>${YON && !RSEL.size ? '🏡 앞마당 지역' : `지금 고른 권역 (${esc(rgLabel())})`}</option>` : ''}${sgs.some(k => RGN_METRO.includes(k)) ? `<option value="metro" ${sg === 'metro' ? 'selected' : ''}>수도권 (서울+경기+인천)</option>` : ''}${sgs.map(k => `<option value="${k}" ${k === sg ? 'selected' : ''}>${esc(RGN_NAME[k])}</option>`).join('')}</select></label>
          <span class="opseg" id="opStO"><button type="button" data-o="ord" class="${sort === 'ord' ? 'on' : ''}">판 순서</button><button type="button" data-o="old" class="${sort === 'old' ? 'on' : ''}">오래된 순</button></span>
          <span class="hint" style="margin:0">${ST_DOT.ok} ${cnt('ok')} · ${ST_DOT.mid} ${cnt('mid')} · ${ST_DOT.old} ${cnt('old')} · ${ST_DOT.none} ${cnt('none')}</span>
          <span class="grow"></span><button type="button" class="primary" id="opStGo" ${olds.length ? '' : 'disabled'} title="${ST_DAYS[1]}일 넘었거나 아직 안 모은 지역을 골라 ① 수집용 엑셀 받기 창을 열어요">⬇ 오래된 지역 받기 (${olds.length}곳)</button></div>
        <div style="max-height:58vh;overflow:auto;margin-top:6px"><table class="opstt"><tr><th>지역</th><th class="r">카드</th><th class="r">호가 있음</th><th class="r">이번 달 모음</th><th>마지막 수집</th><th class="r">수집 실패</th></tr>
          ${list.map(o => `<tr class="st-${o.st}"><td>${ST_DOT[o.st]} <b>${esc(regName(o.code))}</b></td><td class="r">${o.cards}</td><td class="r">${o.q} <span class="hint" style="margin:0">(${o.cards ? Math.round(o.q / o.cards * 100) : 0}%)</span></td><td class="r">${o.mon}/${o.cards}</td><td>${esc(stTxt(o))}</td><td class="r">${o.fail ? `<span class="tg flx">⚠ ${o.fail}</span>` : ''}</td></tr>`).join('')}</table></div>
        <div class="oprow"><span class="grow"></span><button data-close>닫기</button></div></div>`;
      m.querySelector('#opStS').onchange = (e) => { sg = e.target.value; draw(); };
      m.querySelector('#opStO').onclick = (e) => { const b = e.target.closest('button[data-o]'); if (!b) return; sort = b.dataset.o; S.opts.stSort = sort; saveOpts(); draw(); };
      m.querySelector('#opStGo').onclick = () => exportXls({ codes: olds.map(o => o.code) });
      const sd = m.querySelector('#opStDir'); if (sd) sd.onclick = () => { m.hidden = true; dirUpload(); };
    };
    m.hidden = false; draw();
  }

  /* ── 🔄 최근 변동: 올릴 때마다 바뀐 카드 (최근 20번 · S.opts.chg) ── */
  function chgDlg() {
    const list = Array.isArray(S.opts.chg) ? S.opts.chg : [];
    if (!list.length) return U.toast('아직 변동 기록이 없어요. ② 수집 결과를 올리면 그때부터 쌓여요.');
    const KN = [['all', '전체'], ['up', '▲ 오름'], ['dn', '▼ 내림'], ['nw', '새 호가'], ['gone', '빈칸'], ['mv', '⇅ 억대 이동'], ['fail', '⚠ 수집 실패']];
    const cols = columns(), ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
    const m = modal();
    let ei = 0, kf = 'all', sg = '', rc = '';
    const draw = () => {
      const e = list[ei], jitOn = (S.opts.show || {}).jit !== false;
      const keep = S.opts.axis; S.opts.axis = 'sale'; const bs = bands(); S.opts.axis = keep;
      const lab = (s) => { if (s == null) return ''; const i = bandIdx(bs, s); return i < 0 ? '' : bs[i].label; };
      const rows = e.rows.map(r => { const it = S.items[r[0]]; return { r, it, code: it ? it.code : '', nm: it ? it.nm : `(판에서 뺀 단지 ${r[0]})` }; });
      const kOk = (x, k) => k === 'all' || (k === 'mv' ? !!x.r[5] : x.r[4] === k);
      const sgs = [...new Set(rows.map(x => x.code).filter(Boolean).map(sidoKey))].sort((a, b) => SIDO_ORDER.indexOf(a) - SIDO_ORDER.indexOf(b));
      const regs = [...new Set(rows.filter(x => x.code && (!sg || sidoKey(x.code) === sg)).map(x => x.code))].sort((a, b) => ord(a) - ord(b));
      if (rc && !regs.includes(rc)) rc = '';
      const inPlace = (x) => (!sg || sidoKey(x.code) === sg) && (!rc || x.code === rc);
      const view = rows.filter(x => inPlace(x) && kOk(x, kf)).sort((a, b) => ord(a.code) - ord(b.code) || a.nm.localeCompare(b.nm, 'ko') || a.r[1] - b.r[1]);
      const val = (s, why) => (s != null ? eok(s) : why ? `<span class="nx">${WHY[why]}</span>` : '-');
      const c = e.c || {};
      m.innerHTML = `<div class="modalbox" style="width:min(900px,100%);max-height:92vh;overflow:auto"><div class="bar"><strong>🔄 최근 변동</strong><span class="grow"></span><button data-close>닫기</button></div>
        <div class="oprow"><label>올린 때 <select id="opChE">${list.map((x, i) => `<option value="${i}" ${i === ei ? 'selected' : ''}>${esc(x.at)} · 파일 ${(x.files || []).length}개 · 바뀐 카드 ${x.rows.length}장${i === 0 ? ' (가장 최근)' : ''}</option>`).join('')}</select></label></div>
        <p class="hint" style="margin:4px 0">${esc((e.files || []).join(', ').slice(0, 300))} · 카드 ${e.n}장 중 새 호가 ${c.nw || 0} · 오름 ${c.up || 0} · 내림 ${c.dn || 0} · 빈칸 ${c.gone || 0} · 억대 이동 ${c.mv || 0}${c.fail ? ` · 수집 실패 ${c.fail}` : ''}</p>
        <div class="oprow"><span class="presets" id="opChK">${KN.map(([k, t]) => { const n = rows.filter(x => inPlace(x) && kOk(x, k)).length; return k === 'all' || n ? `<button type="button" data-k="${k}" class="${kf === k ? 'on' : ''}">${t} ${n}</button>` : ''; }).join('')}</span></div>
        <div class="oprow"><label>시·도 <select id="opChS"><option value="">전체</option>${sgs.map(k => `<option value="${k}" ${k === sg ? 'selected' : ''}>${esc(SIDO[k] || '기타')}</option>`).join('')}</select></label>
          <label>지역 <select id="opChR"><option value="">전체</option>${regs.map(cd => `<option value="${cd}" ${cd === rc ? 'selected' : ''}>${esc(regName(cd))}</option>`).join('')}</select></label>
          <span class="grow"></span><button type="button" id="opChX" ${view.length ? '' : 'disabled'}>📥 엑셀로 받기 (${view.length}줄)</button></div>
        <div style="max-height:52vh;overflow:auto;margin-top:6px"><table class="opchg"><tr><th>지역</th><th>단지</th><th>평형</th><th>매매 호가</th><th>차이</th><th>억대 칸</th></tr>${view.slice(0, 600).map(x => {
          const [n, g, os, ns, kd, mv, , nsn, , why] = x.r, d = os != null && ns != null ? ns - os : null;
          return `<tr data-n="${n}" data-g="${g}" class="${jitOn && kd !== 'fail' && jitOf(os, ns, nsn) ? 'jit' : ''}" title="눌러서 판의 그 카드로 가기"><td>${esc(x.code ? regName(x.code) : '')}</td><td><b>${esc(x.nm)}</b></td><td>${g}㎡</td>
            <td>${kd === 'fail' ? `${val(os)} <span class="tg flx">⚠ 수집 실패</span>` : `${val(os)} → ${val(ns, why)}`}</td><td class="${kd}">${d ? (d > 0 ? '▲' : '▼') + eokD(d).replace(/^[+−]/, '') : kd === 'nw' ? '새 호가' : ''}</td><td>${mv ? `${esc(lab(os))} → <b>${esc(lab(ns))}</b>` : ''}</td></tr>`;
        }).join('') || '<tr><td colspan="6">조건에 맞는 카드가 없어요.</td></tr>'}${view.length > 600 ? '<tr><td colspan="6" class="hint">… 600줄까지만 보여요 (엑셀로 받으면 전부)</td></tr>' : ''}</table></div>
        <div class="oprow"><span class="hint" style="margin:0">흐린 줄 = 1% 미만 변동이거나 매물 1개뿐인 값 · 변동 기록은 최근 20번까지 남아요</span><span class="grow"></span><button type="button" id="opChDel">변동 기록 모두 지우기</button><button data-close>닫기</button></div></div>`;
      m.querySelector('#opChE').onchange = (ev) => { ei = +ev.target.value; draw(); };
      m.querySelector('#opChK').onclick = (ev) => { const b = ev.target.closest('button[data-k]'); if (b) { kf = b.dataset.k; draw(); } };
      m.querySelector('#opChS').onchange = (ev) => { sg = ev.target.value; rc = ''; draw(); };
      m.querySelector('#opChR').onchange = (ev) => { rc = ev.target.value; draw(); };
      m.querySelector('.opchg').onclick = (ev) => {
        const tr = ev.target.closest('tr[data-n]'); if (!tr) return;
        m.hidden = true;
        const card = document.querySelector(`#tab-onepan .opcard[data-n="${tr.dataset.n}"][data-g="${tr.dataset.g}"]`);
        if (!card) return U.toast('이 카드는 지금 판에 안 보여요 (필터·지역 거르기·기준 달 때문일 수 있어요).');
        card.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }); card.classList.add('flash'); setTimeout(() => card.classList.remove('flash'), 2200);
      };
      m.querySelector('#opChX').onclick = () => {
        const head = ['시·도', '지역', '단지', '평형(㎡)', '이전 매매(만원)', '새 매매(만원)', '차이(만원)', '종류', '빈칸 이유', '이전 억대', '새 억대', '새 매물 수', '네이버번호'];
        const KT = { up: '오름', dn: '내림', nw: '새 호가', gone: '빈칸', fail: '수집 실패', same: '같음' };
        const out = view.map(x => { const [n, g, os, ns, kd, mv, , nsn, , why] = x.r; return [x.code ? sidoOf(x.code) : '', x.code ? regName(x.code) : '', x.nm, g, os ?? '', ns ?? '', os != null && ns != null ? ns - os : '', KT[kd] || kd, WHY[why] || '', mv ? lab(os) : '', mv ? lab(ns) : '', nsn ?? '', n]; });
        U.xlsx(`한판정리_최근변동_${String(e.at).replace(/\D/g, '').slice(0, 12)}.xlsx`, [{ name: '변동', rows: [head, ...out] }]);
      };
      m.querySelector('#opChDel').onclick = () => {
        if (!confirm('변동 기록을 모두 지울까요? (달별 호가 기록은 그대로예요 · 카드의 "이번" 표시도 사라져요)')) return;
        S.opts.chg = []; saveOpts(); m.hidden = true; render(); U.toast('변동 기록을 지웠어요.');
      };
    };
    m.hidden = false; draw();
  }

  /* ── 🗂 달별 기록 창: 달마다 카드 수 · 수집일 · 지우기 · 엑셀 ── */
  function histDlg() {
    if (S.opts.trk) return U.toast('시세트래킹 단지로 보는 중에는 시세트래킹 탭의 기록을 써요. 한판정리 달별 기록은 시세트래킹 보기를 끄고 열어 주세요.');
    const stat = new Map();
    for (const it of Object.values(S.items)) for (const g of it.sel || []) for (const [y, v] of Object.entries(hist(it, g))) {
      const o = stat.get(+y) || { n: 0, q: 0, at: '' }; o.n++; if (v.s != null) o.q++; if (String(v.at || '') > o.at) o.at = String(v.at || ''); stat.set(+y, o);
    }
    const ys = [...stat.keys()].sort((a, b) => b - a);
    const m = modal();
    m.innerHTML = `<div class="modalbox" style="width:min(640px,100%);max-height:92vh;overflow:auto"><div class="bar"><strong>🗂 달별 호가 기록</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0">② 수집 결과를 올리면 <b>수집일이 속한 달</b>에 기록돼요. 같은 달에 다시 올리면 새 것으로 바뀌어요. 위쪽 🗓 기준 달로 그 달 판을 볼 수 있어요.</p>
      ${ys.length ? `<table><tr><th>달</th><th>카드</th><th>호가 있음</th><th>마지막 수집</th><th></th></tr>${ys.map(y => { const o = stat.get(y); return `<tr><td><b>${ymLabel(y)}</b></td><td>${o.n}</td><td>${o.q}</td><td>${esc(o.at.slice(5, 16))}</td><td><button type="button" data-view="${y}">이 달 보기</button> <button type="button" data-del="${y}">지우기</button></td></tr>`; }).join('')}</table>` : '<p>아직 기록이 없어요. ② 수집 결과 올리기로 호가를 넣으면 달별로 쌓여요.</p>'}
      <div class="oprow"><label>보관 기간 <select id="opKeep">${[12, 24, 36, 60].map(k => `<option value="${k}" ${(+S.opts.keep || 24) === k ? 'selected' : ''}>${k}개월</option>`).join('')}</select></label><span class="hint">이보다 오래된 달은 다음에 올릴 때 정리돼요</span></div>
      <div class="oprow"><button id="opHistX" ${ys.length ? '' : 'disabled'}>📥 달별 기록 엑셀로 받기</button><button data-close>닫기</button></div></div>`;
    m.hidden = false;
    document.getElementById('opKeep').onchange = (e) => { S.opts.keep = +e.target.value; saveOpts(); };
    document.getElementById('opHistX').onclick = () => histXls(ys);
    m.querySelector('table') && (m.querySelector('table').onclick = async (e) => {
      const v = e.target.closest('button[data-view]'), d = e.target.closest('button[data-del]');
      if (v) { S.opts.vm = +v.dataset.view; saveOpts(); m.hidden = true; syncFilters(); render(); return; }
      if (!d) return;
      const y = +d.dataset.del;
      if (!confirm(`${ymLabel(y)} 기록을 모든 카드에서 지울까요? (지우기 전 상태는 복구 지점으로 저장돼요)`)) return;
      if (typeof Safety !== 'undefined' && Safety.point) await Safety.point(`한판정리 ${ymLabel(y)} 기록 지우기 직전`, '');
      for (const it of Object.values(S.items)) for (const g of Object.keys(it.h || {})) if (it.h[g][y]) { delete it.h[g][y]; syncQ(it, g); }
      if (S.opts.vm === y) S.opts.vm = 0;
      save(); saveOpts(); syncFilters(); render(); histDlg(); U.toast(`${ymLabel(y)} 기록을 지웠어요`);
    });
  }
  async function histXls(ys) {
    try { await needXLSX(); } catch (e) { return U.toast(e.message); }
    const asc = ys.slice().sort((a, b) => a - b), cols = columns(), ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
    const cardsAll = [];
    for (const it of Object.values(S.items)) for (const g of it.sel || []) cardsAll.push({ it, g, H: hist(it, g) });
    cardsAll.sort((a, b) => ord(a.it.code) - ord(b.it.code) || a.it.nm.localeCompare(b.it.nm, 'ko') || a.g - b.g);
    const base = (c) => [regName(c.it.code), c.it.nm, c.it.dn || '', c.g];
    const wide = (k) => [['지역', '단지명', '동', '전용㎡', ...asc.map(ymLabel)], ...cardsAll.map(c => [...base(c), ...asc.map(y => (c.H[y] && c.H[y][k] != null ? c.H[y][k] : ''))])];
    const invW = [['지역', '단지명', '동', '전용㎡', ...asc.map(ymLabel)], ...cardsAll.map(c => [...base(c), ...asc.map(y => { const v = c.H[y]; return v && v.s != null && v.r != null ? v.s - v.r : ''; })])];
    const long = [['지역', '단지명', '동', '전용㎡', '달', '매매(만원)', '매매 개수', '전세(만원)', '전세 개수', '투자금(만원)', '전세가율(%)', '세낀', '세낀 최저(만원)', '수집일', '네이버번호']];
    for (const c of cardsAll) for (const y of asc) { const v = c.H[y]; if (!v) continue; long.push([...base(c), ymLabel(y), v.s ?? '', v.sn ?? '', v.r ?? '', v.rn ?? '', v.s != null && v.r != null ? v.s - v.r : '', v.s && v.r != null ? Math.round(v.r / v.s * 1000) / 10 : '', v.sk ? '세낀' : '', v.ls ?? '', String(v.at || '').slice(0, 16), c.it.n]); }
    const wb = XLSX.utils.book_new(), add = (aoa, name, w) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = aoa[0].map((h, i) => ({ wch: i === 1 ? 22 : w })); ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, aoa.length - 1), c: aoa[0].length - 1 } }) }; XLSX.utils.book_append_sheet(wb, ws, name); };
    add(wide('s'), '매매 달별', 12); add(wide('r'), '전세 달별', 12); add(invW, '투자금 달별', 12); add(wide('sn'), '매매 개수 달별', 10); add(long, '전체 기록', 12);
    const d = new Date(), ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    XLSX.writeFile(wb, `한판정리_달별기록_${ymd}.xlsx`);
    U.toast('달별 기록 엑셀을 받았어요 (금액은 만원)');
  }

  /* ═════════ 3단계: 지역 전체 넣기 (네이버 단지 목록에서 단지만 — 호가는 모으지 않음) ═════════ */
  const nvGet = (f) => Data.naver(f);
  let nvIndex = null;
  async function regionDlg() {
    if (!nvIndex) nvIndex = await nvGet('index.json');
    const regs = Object.entries((nvIndex && nvIndex.r) || {});
    if (!regs.length) return U.toast('올라간 네이버 단지 목록이 없어요. 🔗 네이버 단지 연결에서 지역 목록을 먼저 만들어 올려 주세요.');
    const cols = columns(), ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
    regs.sort((a, b) => ord(a[0]) - ord(b[0]) || a[1].label.localeCompare(b[1].label, 'ko'));
    const codes = regs.map(([c]) => c), info = Object.fromEntries(regs);
    const inPan = (code) => Object.values(S.items).filter(it => it.code === code).length;
    const f = { ps: [59, 74, 84], gmin: 0, gmax: 0, hh: 300, yr: 0, kinds: ['A01', 'A04', 'B01'], ...(S.opts.rf || {}) };
    const sel = new Set((f.codes || []).filter(c => info[c]));
    const m = modal();
    m.innerHTML = `<div class="modalbox" style="width:min(760px,100%);max-height:92vh;overflow:auto"><div class="bar"><strong>🗺 지역 전체 넣기</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:6px 0">고른 지역들의 네이버 단지 중 조건에 맞는 단지·평형을 한꺼번에 넣어요. <b>호가는 모으지 않아요</b> — 넣은 카드는 "호가 없음" 줄에 모여요<span class="col-only">. ① 수집용 엑셀 → 수집 버튼 → ② 결과 올리기로 호가를 채워요</span>.</p>
      ${regPickHtml(codes, sel, c => ` ${info[c].n}${inPan(c) ? ` · 판에 ${inPan(c)}` : ''}`)}
      <div class="oprow"><span>평형</span><span class="presets" id="opRPs">${[59, 74, 84].map(b => `<button type="button" data-b="${b}" class="${f.ps.includes(b) ? 'on' : ''}">${b}</button>`).join('')}<button type="button" data-b="all" class="${!f.ps.length ? 'on' : ''}">전체 평형</button></span>
        <label>전용 <input type="number" id="opRGmin" min="0" style="width:70px" value="${f.gmin || ''}" placeholder="㎡~"> ~ <input type="number" id="opRGmax" min="0" style="width:70px" value="${f.gmax || ''}" placeholder="~㎡"></label></div>
      <div class="oprow"><label>세대수 <input type="number" id="opRHh" min="0" step="50" style="width:80px" value="${f.hh || ''}" placeholder="전체"> 이상</label>
        <label>연식 <input type="number" id="opRYr" min="1970" max="2035" style="width:80px" value="${f.yr || ''}" placeholder="전체"> 년 이후</label></div>
      <div class="oprow"><span>종류</span>${[['A01', '아파트'], ['A04', '재건축'], ['B01', '분양권']].map(([k, n]) => `<label><input type="checkbox" data-k="${k}" ${f.kinds.includes(k) ? 'checked' : ''}> ${n}</label>`).join('')}</div>
      <p id="opRCnt" style="margin:8px 0;font-weight:700">지역을 골라 주세요.</p>
      <div id="opRList" style="max-height:28vh;overflow:auto;font-size:12.5px"></div>
      <div class="col-only">${xModeHtml((S.opts.xr || {}).mode)}</div>
      <div class="oprow"><button class="primary" id="opRGoX" disabled title="조건에 맞는 단지를 판에 넣고, 이 단지들만 수집용 엑셀로 바로 받아요">넣고 수집용 엑셀 받기</button><button id="opRGo" disabled>넣기만</button><button id="opRDel" disabled>고른 지역 단지 판에서 모두 빼기</button><button data-close>닫기</button></div></div>`;
    m.hidden = false;
    const $ = (id) => document.getElementById(id);
    const files = new Map();                 // 지역코드 → 네이버 단지 목록 (한 번만 받음)
    let picks = new Map(), run = 0, picked = () => [];
    const read = () => ({ ps: [...m.querySelectorAll('#opRPs button.on[data-b]')].map(b => b.dataset.b).filter(b => b !== 'all').map(Number),
      gmin: +$('opRGmin').value || 0, gmax: +$('opRGmax').value || 0, hh: +$('opRHh').value || 0, yr: +$('opRYr').value || 0,
      kinds: [...m.querySelectorAll('input[data-k]:checked')].map(x => x.dataset.k) });
    const pickOf = (items, c) => {
      const out = [];
      for (const x of items) {
        if (c.kinds.length && !c.kinds.includes(x.t || 'A01')) continue;
        if (c.hh && (+x.hh || 0) < c.hh) continue;
        const yr = +String(x.ua || '').slice(0, 4) || 0;
        if (c.yr && yr && yr < c.yr) continue;
        const gs = Object.keys(pyeongsOf(x)).map(Number).filter(g => (!c.ps.length || c.ps.includes(binOf(g))) && (!c.gmin || g >= c.gmin) && (!c.gmax || g <= c.gmax));
        if (gs.length) out.push({ x, gs });
      }
      return out.sort((a, b) => (b.x.hh || 0) - (a.x.hh || 0));
    };
    const count = async (codesArg) => {
      const my = ++run, codesSel = Array.isArray(codesArg) ? codesArg : picked();
      ['opRGo', 'opRGoX'].forEach(id => { $(id).disabled = true; }); $('opRDel').disabled = !codesSel.some(c => inPan(c));
      if (!codesSel.length) { picks = new Map(); $('opRCnt').textContent = '지역을 골라 주세요.'; $('opRList').innerHTML = ''; return; }
      const need = codesSel.filter(c => !files.has(c));
      if (need.length) {
        $('opRCnt').textContent = `단지 목록을 불러오는 중… (${need.length}곳)`;
        await Promise.all(need.map(async c => { const j = await nvGet(`${c}.json`); files.set(c, (j && j.items) || []); }));
      }
      if (my !== run) return;
      const c = read(); picks = new Map(codesSel.map(code => [code, pickOf(files.get(code) || [], c)]));
      let nCx = 0, nCard = 0, had = 0;
      for (const ps of picks.values()) { nCx += ps.length; nCard += ps.reduce((a, p) => a + p.gs.length, 0); had += ps.filter(p => S.items[p.x.n]).length; }
      $('opRCnt').textContent = `${codesSel.length}곳 · 조건에 맞는 단지 ${nCx}개 · 카드 ${nCard}장${had ? ` (이미 판에 있는 단지 ${had}개는 평형만 더해요)` : ''}`;
      let shown = 0;
      $('opRList').innerHTML = [...picks].map(([code, ps]) => {
        const head = `<div style="margin-top:6px;font-weight:700">${esc(regName(code))} <span class="hint" style="margin:0">단지 ${ps.length}개 · 카드 ${ps.reduce((a, p) => a + p.gs.length, 0)}장</span></div>`;
        const lines = ps.slice(0, Math.max(0, 300 - shown)).map(p => `<div>${esc(p.x.nm)}${KIND[p.x.t] ? ` <span class="tg">${KIND[p.x.t]}</span>` : ''} <span class="hint">${esc(p.x.dn || '')} · ${(+p.x.hh || 0).toLocaleString()}세대${p.x.ua ? ` · ${String(p.x.ua).slice(0, 4)}년` : ''} · ${p.gs.map(g => g + '㎡').join(', ')}</span></div>`);
        shown += lines.length;
        return head + lines.join('');
      }).join('') + (shown >= 300 ? '<div class="hint">… (목록은 300개까지만 보여요)</div>' : '');
      $('opRGo').disabled = $('opRGoX').disabled = !nCard;
    };
    m.querySelector('#opRPs').onclick = (e) => {
      const b = e.target.closest('button[data-b]'); if (!b) return;
      if (b.dataset.b === 'all') { m.querySelectorAll('#opRPs button').forEach(x => x.classList.toggle('on', x === b)); }
      else { b.classList.toggle('on'); const any = m.querySelectorAll('#opRPs button.on[data-b]:not([data-b="all"])').length; m.querySelector('#opRPs [data-b="all"]').classList.toggle('on', !any); }
      count();
    };
    ['opRGmin', 'opRGmax', 'opRHh', 'opRYr'].forEach(id => { $(id).onchange = () => count(); });
    m.querySelectorAll('input[data-k]').forEach(x => { x.onchange = () => count(); });
    picked = regPickWire(m, (cs) => count(cs));
    const addPicks = async (withXls) => {
      let nNew = 0, nCard = 0;
      const groups = [];
      for (const [code, ps] of picks) {
        const list = [];
        for (const { x, gs } of ps) {
          const it = S.items[x.n] || fromNaver(code, x);
          if (!S.items[x.n]) nNew++;
          const before = new Set(it.sel || []); gs.forEach(g => before.add(g));
          nCard += before.size - (it.sel || []).length;
          it.sel = [...before].sort((a, b) => a - b); S.items[x.n] = it;
          gs.forEach(g => list.push({ it, g }));
        }
        groups.push({ code, list });
      }
      S.opts.rf = { ...read(), codes: [...picks.keys()] };
      if (withXls) S.opts.xr = { ...(S.opts.xr || {}), mode: xModeOf(m) };
      save(); saveOpts(); render();
      const rn = groups.length === 1 ? regName(groups[0].code) : `${groups.length}곳`;
      if (withXls) {
        await writeMany(groups, xModeOf(m), $('opRGoX'));
        m.hidden = true;
        U.toast(`${rn}: 단지 ${nNew}개 새로 넣고(카드 +${nCard}) 수집용 엑셀을 받았어요. 수집 버튼 [내 단지 호가]에 넣어 주세요.`);
      } else { m.hidden = true; U.toast(`${rn}: 단지 ${nNew}개 새로 넣고 카드 ${nCard}장 늘었어요. 이제 ① 수집용 엑셀로 호가를 모아 주세요.`); }
    };
    $('opRGo').onclick = () => addPicks(false);
    $('opRGoX').onclick = () => addPicks(true);
    $('opRDel').onclick = async () => {
      const codesSel = picked(), list = Object.values(S.items).filter(it => codesSel.includes(it.code));
      if (!list.length) return U.toast('고른 지역에는 판에 넣은 단지가 없어요.');
      const names = codesSel.filter(c => inPan(c)).map(regName).join(', ');
      if (!confirm(`${names}의 단지 ${list.length}개를 한판정리에서 모두 뺄까요? (모은 호가도 같이 지워져요 · 복구 지점이 먼저 저장돼요)`)) return;
      if (typeof Safety !== 'undefined' && Safety.point) await Safety.point('한판정리 지역 빼기 직전', `${names} · ${list.length}개`);
      list.forEach(it => { delete S.items[it.n]; }); save(); m.hidden = true; render();
      U.toast(`${names} 단지 ${list.length}개를 뺐어요.`);
    };
  }

  /* ═════════ 5단계: 설정 (지역 순서 · 억대 칸 · 카드 크기) · 휴대폰 넘겨 보기 ═════════ */
  const MPER = 2;                    // 휴대폰에서 한 번에 보는 지역 수
  let mPage = 0, lastMobile = false;
  const isMobile = () => window.innerWidth <= 700;

  function settingsDlg() {
    const m = modal();
    let ord = columns();                                             // 지금 순서 (+ 단지가 있는 다른 지역)
    if (nvIndex && nvIndex.r) Object.keys(nvIndex.r).forEach(c => { if (!ord.includes(c) && S.regMap.has(c)) ord.push(c); });
    const b = S.opts.band, cutsTxt = Array.isArray(b.cuts) && b.cuts.length ? b.cuts.join(', ') : '';
    const inPan = (c) => Object.values(S.items).filter(it => it.code === c).length;
    const def = new Set(DEF_ORDER);
    m.innerHTML = `<div class="modalbox" id="opSetDlg" style="width:min(720px,100%);max-height:94vh;overflow:auto"><div class="bar"><strong>⚙ 한판정리 설정</strong><span class="grow"></span><button data-close>닫기</button></div>
      <h4 style="margin:10px 0 4px">가로 지역 순서</h4>
      <p class="hint" style="margin:0 0 6px">끌어서 옮기거나 ▲▼로 옮겨요. 맨 위가 판의 맨 왼쪽이에요. (✕ = 순서에서 빼기 — 단지가 있으면 맨 끝에 다시 나와요)</p>
      <div class="ordlist" id="opOrd"></div>
      <div class="oprow"><button type="button" id="opOrdDef">기본 순서로 되돌리기</button>${nvIndex ? '' : '<button type="button" id="opOrdMore">네이버 목록이 있는 지역 모두 불러오기</button>'}</div>
      <h4 style="margin:14px 0 4px">세로 매매 호가 억대 칸</h4>
      <div class="oprow"><label><input type="radio" name="opBm" value="w" ${cutsTxt ? '' : 'checked'}> 같은 폭으로</label>
        <label>폭 <input type="number" id="opBw" min="0.5" step="0.5" style="width:70px" value="${b.w || 1}"> 억</label>
        <label>범위 <input type="number" id="opBlo" min="1" step="1" style="width:64px" value="${b.lo ?? 3}"> ~ <input type="number" id="opBhi" min="1" step="1" style="width:64px" value="${b.hi ?? 30}"> 억</label></div>
      <div class="oprow"><label><input type="radio" name="opBm" value="c" ${cutsTxt ? 'checked' : ''}> 경계 직접 입력</label>
        <input type="text" id="opBc" style="flex:1;min-width:220px" value="${esc(cutsTxt)}" placeholder="예: 3, 5, 6, 7, 8, 9, 10, 12, 15, 20, 30"></div>
      <p class="hint" style="margin:4px 0 0" id="opBprev"></p>
      <h4 style="margin:14px 0 4px">세로 투자금 칸 <span class="hint" style="font-weight:400">(세로 기준 = 투자금일 때)</span></h4>
      <div class="oprow"><label>폭 <input type="number" id="opIw" min="0.5" step="0.5" style="width:70px" value="${S.opts.ib.w || 1}"> 억</label>
        <label>범위 <input type="number" id="opIlo" min="0.5" step="0.5" style="width:64px" value="${S.opts.ib.lo ?? 1}"> ~ <input type="number" id="opIhi" min="1" step="1" style="width:64px" value="${S.opts.ib.hi ?? 10}"> 억</label></div>
      <p class="hint" style="margin:4px 0 0" id="opIprev"></p>
      <h4 style="margin:14px 0 4px">빈 값 채우기 <span class="hint" style="font-weight:400">(판 위 🔴 빈 값 채우기 ▾ 와 같아요 · 실거래 켜기/끄기는 기기마다 따로)</span></h4>
      <div class="oprow" style="flex-direction:column;align-items:flex-start;gap:6px">
        <label><input type="checkbox" id="opSFsr" ${S.fill.sr.on ? 'checked' : ''}> 매매 호가가 없으면 최근 매매 실거래 (빨강) <select id="opSFsrP">${C.FILL_PER.map(n => `<option value="${n}" ${+S.fill.sr.per === n ? 'selected' : ''}>최근 ${n % 12 ? n + '개월' : n / 12 + '년'}</option>`).join('')}</select></label>
        <label>전세 호가가 없으면 지난 전세 호가 (주황) <select id="opSRfb">${[['m3', '최근 3개월'], ['m6', '최근 6개월'], ['m12', '최근 1년'], ['none', '안 씀']].map(([v, t]) => `<option value="${v}" ${S.opts.rfb === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label><input type="checkbox" id="opSFrr" ${S.fill.rr.on ? 'checked' : ''}> 그래도 없으면 최근 전세 실거래 (빨강) <select id="opSFrrP">${C.FILL_PER.map(n => `<option value="${n}" ${+S.fill.rr.per === n ? 'selected' : ''}>최근 ${n % 12 ? n + '개월' : n / 12 + '년'}</option>`).join('')}</select></label>
        <span class="hint">전세가 끝까지 없으면 투자금 기준 판에서는 "전세 호가 없음" 줄로 가요.</span></div>
      <h4 style="margin:14px 0 4px">카드 크기</h4>
      <div class="presets" id="opSz">${[['s', '작게'], ['m', '보통'], ['l', '크게']].map(([k, n]) => `<button type="button" data-sz="${k}" class="${(S.opts.size || 'm') === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="oprow" style="margin-top:14px"><button class="primary" id="opSetOk">저장</button><button data-close>취소</button></div></div>`;
    m.hidden = false;
    const $ = (id) => document.getElementById(id);
    let size = S.opts.size || 'm', dragI = -1;
    const drawOrd = () => {
      $('opOrd').innerHTML = ord.map((c, i) => `<div draggable="true" data-i="${i}"><span class="num">${i + 1}</span><span class="grow">${esc(regName(c))}${inPan(c) ? ` <span class="hint">· 단지 ${inPan(c)}</span>` : ''}${def.has(c) ? '' : ' <span class="hint">(추가 지역)</span>'}</span>
        <button type="button" data-mv="-1" ${i ? '' : 'disabled'}>▲</button><button type="button" data-mv="1" ${i < ord.length - 1 ? '' : 'disabled'}>▼</button><button type="button" data-rm="1">✕</button></div>`).join('');
    };
    drawOrd();
    const L = $('opOrd');
    L.onclick = (e) => {
      const row = e.target.closest('div[data-i]'); if (!row) return; const i = +row.dataset.i;
      const mv = e.target.closest('button[data-mv]');
      if (mv) { const j = i + +mv.dataset.mv; [ord[i], ord[j]] = [ord[j], ord[i]]; drawOrd(); return; }
      if (e.target.closest('button[data-rm]')) { ord.splice(i, 1); drawOrd(); }
    };
    L.ondragstart = (e) => { const r = e.target.closest('div[data-i]'); if (!r) return; dragI = +r.dataset.i; r.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; };
    L.ondragover = (e) => { e.preventDefault(); L.querySelectorAll('.over').forEach(x => x.classList.remove('over')); const r = e.target.closest('div[data-i]'); if (r) r.classList.add('over'); };
    L.ondrop = (e) => {
      e.preventDefault(); const r = e.target.closest('div[data-i]'); if (!r || dragI < 0) return;
      const to = +r.dataset.i, [x] = ord.splice(dragI, 1); ord.splice(to, 0, x); dragI = -1; drawOrd();
    };
    L.ondragend = () => { dragI = -1; L.querySelectorAll('.drag,.over').forEach(x => x.classList.remove('drag', 'over')); };
    $('opOrdDef').onclick = () => { ord = DEF_ORDER.filter(c => S.regMap.has(c)); drawOrd(); };
    if ($('opOrdMore')) $('opOrdMore').onclick = async () => {
      nvIndex = nvIndex || await nvGet('index.json');
      Object.keys((nvIndex && nvIndex.r) || {}).forEach(c => { if (!ord.includes(c) && S.regMap.has(c)) ord.push(c); });
      $('opOrdMore').remove(); drawOrd();
    };
    const readBand = () => {
      const mode = (m.querySelector('input[name="opBm"]:checked') || {}).value;
      const cuts = $('opBc').value.split(/[,\s]+/).map(Number).filter(x => x > 0);
      return mode === 'c' && cuts.length >= 2 ? { w: +$('opBw').value || 1, lo: +$('opBlo').value || 3, hi: +$('opBhi').value || 30, cuts }
        : { w: Math.max(0.5, +$('opBw').value || 1), lo: Math.max(1, +$('opBlo').value || 3), hi: Math.max(1, +$('opBhi').value || 30), cuts: null };
    };
    const prev = () => {
      const keep = S.opts.band, ka = S.opts.axis; S.opts.band = readBand(); S.opts.axis = 'sale'; const bs = bands(); S.opts.band = keep; S.opts.axis = ka;
      $('opBprev').textContent = `칸 ${bs.length}개: ${bs.slice(0, 6).map(x => x.label).join(' · ')}${bs.length > 6 ? ' … ' + bs[bs.length - 1].label : ''}`;
    };
    ['opBw', 'opBlo', 'opBhi', 'opBc'].forEach(id => { $(id).oninput = prev; });
    m.querySelectorAll('input[name="opBm"]').forEach(x => { x.onchange = prev; });
    $('opBc').onfocus = () => { m.querySelector('input[name="opBm"][value="c"]').checked = true; prev(); };
    prev();
    const readIb = () => ({ w: Math.max(0.5, +$('opIw').value || 1), lo: Math.max(0.5, +$('opIlo').value || 1), hi: Math.max(1, +$('opIhi').value || 10), cuts: null });
    const iprev = () => { const k1 = S.opts.ib, k2 = S.opts.axis; S.opts.ib = readIb(); S.opts.axis = 'inv'; const bs = bands(); S.opts.ib = k1; S.opts.axis = k2; $('opIprev').textContent = `칸 ${bs.length}개: ${bs.slice(0, 5).map(x => x.label).join(' · ')}${bs.length > 5 ? ' … ' + bs[bs.length - 1].label : ''}`; };
    ['opIw', 'opIlo', 'opIhi'].forEach(id => { $(id).oninput = iprev; }); iprev();
    $('opSz').onclick = (e) => { const bt = e.target.closest('button[data-sz]'); if (!bt) return; size = bt.dataset.sz; $('opSz').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === bt)); };
    $('opSetOk').onclick = () => {
      const band = readBand();
      if (band.cuts === null && band.hi <= band.lo) return U.toast('범위의 끝이 시작보다 커야 해요.');
      const ib = readIb(); if (ib.hi <= ib.lo) return U.toast('투자금 칸 범위의 끝이 시작보다 커야 해요.');
      S.opts.order = ord.slice(); S.opts.band = band; S.opts.size = size; S.opts.ib = ib;
      S.opts.rfb = $('opSRfb').value || 'm3';
      S.fill.sr = { on: $('opSFsr').checked, per: +$('opSFsrP').value || 12 }; S.fill.rr = { on: $('opSFrr').checked, per: +$('opSFrrP').value || 12 }; C.saveFill();
      saveOpts(); m.hidden = true; syncFilters(); render(); U.toast('설정을 저장했어요.');
    };
  }

  /* ═════════ 3단계: 편의 기능 ═════════ */
  /** 수집 알림: 마지막 호가 올린 지 30일이 지나면 */
  function remind() {
    const el = document.getElementById('opRemind'); if (!el) return;
    const last = (S.opts.log || [])[0], today = new Date().toISOString().slice(0, 10);
    const days = last ? Math.floor((Date.now() - new Date(String(last.at).replace(' ', 'T')).getTime()) / 864e5) : null;
    const show = !S.opts.trk && days != null && days >= 30 && S.opts.remindOff !== today && Object.keys(S.items).length;
    el.hidden = !show; if (!show) return;
    el.innerHTML = `🔔 마지막 호가 수집이 <b>${days}일 전</b>이에요 (${esc(String(last.at).slice(0, 10))}). 이번 달 호가를 모을 때예요.
      <button type="button" data-rx="1">⬇ ① 수집용 엑셀 받기</button><button type="button" data-rclose="1">오늘은 닫기</button>`;
  }
  /** 📷 캡처 모드 */
  function capture(on) {
    root.classList.toggle('capmode', on);
    if (on) { window.scrollTo({ top: root.getBoundingClientRect().top + window.scrollY - 70 }); U.toast('캡처 모드: 버튼·필터를 숨겼어요. 표 전체가 필요하면 🖼 한판 이미지를 쓰세요.'); }
  }
  /** 지역 열 메뉴: 접기 · 숨기기 */
  function colMenu(code) {
    const m = modal(), fold = (S.opts.colFold || []).includes(code), vi = VIEW_COLS.indexOf(code);
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>${esc(regName(code))} 열</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">이 지역만 보거나 숨기면 판 제목 옆 🔎 표시로 바꾸거나 되돌려요. 접으면 좁은 열에 카드 수만 보여요. (단지·기록은 그대로)</p>
      <div class="oprow"><button class="primary" id="opCO">👁 이 지역만 보기</button>${(S.opts.colOnly || []).length > 1 && S.opts.colOnly.includes(code) ? '<button id="opCOx">보는 지역에서 빼기</button>' : ''}<button id="opCM">🔎 여러 지역 고르기·검색</button></div>
      <div class="oprow"><b style="font-size:13px">열 옮기기</b><button id="opMvF" ${vi > 0 ? '' : 'disabled'}>⇤ 맨 앞</button><button id="opMvL" ${vi > 0 ? '' : 'disabled'}>◀ 왼쪽</button><button id="opMvR" ${vi >= 0 && vi < VIEW_COLS.length - 1 ? '' : 'disabled'}>오른쪽 ▶</button></div>
      <div class="oprow"><button id="opCF">${fold ? '펴기' : '이 열 접기'}</button><button id="opCH">이 열 숨기기</button>
      <button id="opCFA">${(S.opts.colFold || []).length ? '모든 열 펴기' : '이 열만 빼고 모두 접기'}</button></div>
      <p class="hint" style="margin:8px 0 0">열 순서: 머리글의 <b>⠿</b> 를 잡고 옆으로 끌면 옮겨져요 · 한꺼번에는 <b>보기 ▾ → 가로 지역 순서</b> (권역마다 따로 기억)<br>PC: 머리글을 Ctrl을 누른 채 여러 개 누르고 Ctrl을 떼면 그 지역들만 · 머리글(⠿ 말고)을 옆으로 끌면 이어진 지역만</p></div>`;
    m.hidden = false;
    document.getElementById('opMvF').onclick = () => { m.hidden = true; stepCol(code, -99); };
    document.getElementById('opMvL').onclick = () => { m.hidden = true; stepCol(code, -1); };
    document.getElementById('opMvR').onclick = () => { m.hidden = true; stepCol(code, 1); };
    document.getElementById('opCO').onclick = () => { m.hidden = true; F.setOnly([code]); };
    const cox = document.getElementById('opCOx'); if (cox) cox.onclick = () => { m.hidden = true; F.setOnly(S.opts.colOnly.filter(c => c !== code)); };
    document.getElementById('opCM').onclick = () => { m.hidden = true; F.openPane(); };
    document.getElementById('opCF').onclick = () => { S.opts.colFold = fold ? S.opts.colFold.filter(c => c !== code) : [...(S.opts.colFold || []), code]; saveOpts(); m.hidden = true; render(); };
    document.getElementById('opCH').onclick = () => { S.opts.colHide = [...new Set([...(S.opts.colHide || []), code])]; S.opts.colOnly = (S.opts.colOnly || []).filter(c => c !== code); S.opts.fFold = false; saveOpts(); m.hidden = true; render(); };
    document.getElementById('opCFA').onclick = () => { S.opts.colFold = (S.opts.colFold || []).length ? [] : columns().filter(c => c !== code); saveOpts(); m.hidden = true; render(); };
  }
  /** 실거래 (매매·전세) — js/onepan-core.js 의 OnePanCore.Real (휴대폰과 같이 씀) */
  const Real = C.Real, dShort = C.dShort, dFull = C.dFull;

  /* ── 🖼 한판 이미지 저장 (표 전체를 그림으로 — 직접 그려요) ── */
  function imgDlg() {
    const m = modal(), b = S.opts.bx || {};
    m.innerHTML = `<div class="modalbox small"><div class="bar"><strong>🖼 한판 이미지 저장</strong><span class="grow"></span><button data-close>닫기</button></div>
      <p class="hint" style="margin:0">지금 화면의 판(필터·세로 기준·카드 표시 그대로)을 스크롤 없이 <b>그림 한 장</b>으로 만들어요. 너무 길면 여러 장으로 나눠요.</p>
      <div class="oprow"><b style="font-size:13px">범위</b><label><input type="radio" name="opIr" value="all" checked> 보이는 카드 전체</label>
        <label><input type="radio" name="opIr" value="pr"> ${S.opts.axis === 'inv' ? '투자금' : '가격대'} <input type="number" id="opIlo2" style="width:56px" step="0.5" value="${b.lo ?? ''}">~<input type="number" id="opIhi2" style="width:56px" step="0.5" value="${b.hi ?? ''}">억</label></div>
      <div class="oprow"><b style="font-size:13px">지역</b>${[['all', '전체'], ['11', '서울만'], ['41', '경기만']].map(([v, t], i) => `<label><input type="radio" name="opIg" value="${v}" ${i ? '' : 'checked'}> ${t}</label>`).join('')}</div>
      <div class="oprow"><b style="font-size:13px">크기</b><label><input type="radio" name="opIs" value="1"> 보통</label><label><input type="radio" name="opIs" value="2" checked> 크게 (글씨 선명)</label>
        <label><input type="checkbox" id="opIt" checked> 맨 위에 제목 넣기</label></div>
      <p class="hint" id="opIinfo" style="margin:6px 0"></p>
      <button class="primary" id="opIgo">🖼 이미지 받기</button></div>`;
    m.hidden = false;
    const $ = (id) => document.getElementById(id), val = (n) => (m.querySelector(`input[name="${n}"]:checked`) || {}).value;
    const plan = () => {
      const bs = bands(); let list = boardCards(false);
      if (val('opIr') === 'pr') { const lo = $('opIlo2').value.trim(), hi = $('opIhi2').value.trim(); list = list.filter(c => c.v != null && (lo === '' || c.v / 10000 >= +lo) && (hi === '' || c.v / 10000 < +hi)); }
      const g = val('opIg'); if (g !== 'all') list = list.filter(c => String(c.it.code).startsWith(g));
      return { bs, list };
    };
    const info = () => { const { list } = plan(); $('opIinfo').textContent = `카드 ${list.length}장 · 지역 ${new Set(list.map(c => c.it.code)).size}곳`; };
    m.onchange = info; m.oninput = info; info();
    $('opIgo').onclick = () => { const { bs, list } = plan(); if (!list.length) return U.toast('그릴 카드가 없어요.'); m.hidden = true; drawImage(list, bs, +val('opIs') || 2, $('opIt').checked); };
  }
  function drawImage(list, bs, scale, withTitle) {
    const inv = S.opts.axis === 'inv', cs = getComputedStyle(document.documentElement), cv = (n, d) => cs.getPropertyValue(n).trim() || d;
    const COL = { bg: cv('--card', '#161b22'), card: cv('--panel2', '#1c2128'), line: cv('--line', '#30363d'), text: cv('--text', '#e6edf3'), sub: cv('--sub', '#8b949e'), acc: cv('--accent', '#58a6ff') };
    const cols0 = columns().filter(c => F.regOk(c) && rgOk(c)), used = new Set(list.map(c => c.it.code));
    const cols = cols0.filter(c => used.has(c)).concat([...used].filter(c => !cols0.includes(c)));
    const rowKeys = [], idx = list.map(c => bandIdx(bs, c.v)).filter(i => i >= 0);
    if (idx.length) for (let i = Math.min(...idx); i <= Math.max(...idx); i++) rowKeys.push(i);
    if (inv && list.some(c => rowOf(bs, c) === 'nor')) rowKeys.push('nor');
    if (list.some(c => rowOf(bs, c) === 'none')) rowKeys.push('none');
    const cellOf = new Map(); for (const c of list) { const k = `${c.it.code}|${rowOf(bs, c)}`; if (!cellOf.has(k)) cellOf.set(k, []); cellOf.get(k).push(c); }
    for (const a of cellOf.values()) sortCards(a);
    const linesOf = (c) => {
      const q = c.q || {}, nt = c.note || {}, sh = S.opts.show || {}, L = [];
      L.push({ t: `${sh.star && nt.star ? '★ ' : ''}${c.it.nm}${c.it.yr ? `  ’${String(c.it.yr).slice(2)}` : ''}${c.it.hh ? ` · ${(+c.it.hh).toLocaleString()}세대` : ''}`, b: 1 });
      const ch = S.opts.cmp && c.cmp && (c.cmp.kind === 'up' || c.cmp.kind === 'dn') ? ` ${c.cmp.kind === 'up' ? '▲' : '▼'}${eokD(c.cmp.d).replace(/^[+−]/, '')}` : '';
      const sT = c.sR ? `매매 ${eok(c.s)}(${dShort(c.sR.d)})` : `매매 ${eok(c.s)}${q.sk ? ' 세낀' : ''}`;
      const rT = c.rr == null ? '' : `${eok(c.rr)}${q.r != null ? (c.sR ? '(호가)' : '') : c.rAlt ? `(${q.rAltYm % 100}월 호가)` : c.rR ? `(${dShort(c.rR.d)})` : ''}`;
      const fc = c.sR || c.rR ? 'red' : c.rAlt ? 'ora' : '';
      if (inv && c.inv != null) { L.push({ t: `${c.g}㎡ · 투자금 ${eok(c.inv)}${c.rAlt || c.rR || c.sR ? '*' : ''} · ${c.rate}%${ch}`, b: 1, k: c.cmp && c.cmp.kind, fc: c.sR ? 'red' : '' }); L.push({ t: `${sT} · 전세 ${rT}`, s: 1, fc }); }
      else L.push({ t: `${c.g}㎡ · ${c.s != null ? sT : c.sNo ? '최근거래 없음' : '호가 없음'}${S.opts.rent ? (rT ? ` · 전세 ${rT}` : c.s != null ? ' · 전세 없음' : '') : ''}${ch}`, k: c.cmp && c.cmp.kind, fc: c.sR ? 'red' : fc });
      if (S.opts.ls !== false && q.ls != null && (c.s == null || q.ls < c.s)) L.push({ t: `세낀 최저 ${eok(q.ls)}`, s: 1, o: 1 });
      if (sh.surge && c.surge != null) L.push({ t: `매물 ${c.surge > 0 ? '+' : ''}${c.surge}%`, s: 1 });
      if (sh.tag && (nt.tags || []).length) L.push({ t: nt.tags.map(t => '#' + t).join(' '), s: 1, o: 1 });
      if (sh.memo && nt.memo) L.push({ t: '📝 ' + String(nt.memo).slice(0, 26), s: 1 });
      return L;
    };
    const W0 = 90, CW = 270, LH = 15, PAD = 5, GAP = 4;
    const cardH = (c) => linesOf(c).length * LH + PAD * 2;
    const rowH = rowKeys.map(k => Math.max(30, ...cols.map(code => (cellOf.get(`${code}|${k}`) || []).reduce((a, c) => a + cardH(c) + GAP, 8))));
    const TH = withTitle ? 40 : 0, HH = 30, width = W0 + cols.length * CW;
    const labOf = (k) => (k === 'none' ? '가격 없음' : k === 'nor' ? '전세 호가 없음' : bs[k].label);
    // 높이가 너무 크면 여러 장으로
    const MAXH = Math.floor(15000 / scale), pages = []; let cur = [], h = TH + HH;
    rowKeys.forEach((k, i) => { if (cur.length && h + rowH[i] > MAXH) { pages.push(cur); cur = []; h = TH + HH; } cur.push(i); h += rowH[i]; });
    if (cur.length) pages.push(cur);
    const font = (px, bold) => `${bold ? '700 ' : ''}${px}px Pretendard, 'Noto Sans KR', system-ui, sans-serif`;
    const fit = (x, t, w) => { if (x.measureText(t).width <= w) return t; while (t.length > 1 && x.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; };
    const d = new Date(), ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    pages.forEach((rows, pi) => {
      const H = TH + HH + rows.reduce((a, i) => a + rowH[i], 0) + 2;
      const cvs = document.createElement('canvas'); cvs.width = width * scale; cvs.height = H * scale;
      const x = cvs.getContext('2d'); x.scale(scale, scale);
      x.fillStyle = COL.bg; x.fillRect(0, 0, width, H); x.textBaseline = 'middle';
      if (withTitle) { x.fillStyle = COL.text; x.font = font(16, 1); x.fillText(`한판정리 · ${S.opts.vm ? ymLabel(S.opts.vm) : '최신'} · ${inv ? '투자금(매매−전세)' : '매매 호가'} 기준 · 카드 ${list.length}장${pages.length > 1 ? ` (${pi + 1}/${pages.length})` : ''}`, 10, 20); }
      let y = TH;
      x.strokeStyle = COL.line; x.lineWidth = 1;
      x.fillStyle = COL.sub; x.font = font(12, 1); x.textAlign = 'right'; x.fillText(inv ? '투자금' : '억대', W0 - 8, y + HH / 2);
      x.textAlign = 'center'; x.fillStyle = COL.text;
      cols.forEach((code, j) => { x.fillText(fit(x, regName(code), CW - 10), W0 + j * CW + CW / 2, y + HH / 2); x.beginPath(); x.moveTo(W0 + j * CW, y); x.lineTo(W0 + j * CW, H); x.stroke(); });
      y += HH; x.beginPath(); x.moveTo(0, y); x.lineTo(width, y); x.stroke();
      for (const i of rows) {
        const k = rowKeys[i], rh = rowH[i];
        if (k === 'none' || k === 'nor') { x.fillStyle = 'rgba(139,148,158,.08)'; x.fillRect(0, y, width, rh); }
        x.textAlign = 'right'; x.fillStyle = COL.text; x.font = font(12, 1); x.fillText(labOf(k), W0 - 8, y + 14);
        cols.forEach((code, j) => {
          let cy = y + 4; const cx = W0 + j * CW + 4;
          for (const c of cellOf.get(`${code}|${k}`) || []) {
            const L = linesOf(c), ch = L.length * LH + PAD * 2;
            x.fillStyle = COL.card; x.fillRect(cx, cy, CW - 8, ch);
            x.fillStyle = S.opts.show.rateBar && c.rate != null ? `rgba(48,164,108,${Math.min(1, Math.max(.15, (c.rate - 40) / 40)).toFixed(2)})` : c.s == null ? COL.sub : COL.acc; x.fillRect(cx, cy, 3, ch);
            x.textAlign = 'left';
            L.forEach((l, li) => { x.font = font(l.s ? 10.5 : 11.5, l.b); x.fillStyle = l.fc === 'red' ? '#ef4444' : l.fc === 'ora' ? '#f59e0b' : l.o ? '#d97706' : l.s ? COL.sub : COL.text; x.fillText(fit(x, l.t, CW - 20), cx + 9, cy + PAD + LH * li + LH / 2); });
            cy += ch + GAP;
          }
        });
        y += rh; x.beginPath(); x.moveTo(0, y); x.lineTo(width, y); x.stroke();
      }
      const a = document.createElement('a'); a.href = cvs.toDataURL('image/png');
      a.download = `한판정리_${rgOn() ? rgLabel() + '_' : ''}${inv ? '투자금기준_' : ''}${ymd}${pages.length > 1 ? '_' + (pi + 1) : ''}.png`; document.body.appendChild(a); a.click(); a.remove();
    });
    U.toast(`한판 이미지를 ${pages.length}장 받았어요 (카드 ${list.length}장)`);
  }

  /* ═════════ 그래프 (표 아래): 단지 호가 그래프 · 관심 단지 겹쳐 보기 · 지역별 매물 개수 ═════════ */
  const G = (() => {
    const PAL = ['#e5484d', '#3e8bff', '#30a46c', '#f5a524', '#a855f7', '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#64748b', '#14b8a6', '#eab308'];
    const charts = {};
    const kill = (k) => { if (charts[k]) { charts[k].destroy(); delete charts[k]; } };
    const okChart = () => typeof Chart !== 'undefined';
    const ok = (v) => v != null && isFinite(v);
    /** 카드(n, g) → { it, g, H: { YYYYMM: { s, sn, r, rn, ls } } } — 한판 단지 또는 시세트래킹 단지 */
    function src(n, g) {
      n = String(n); g = +g;
      if (n.startsWith('trk:')) {
        if (typeof Tracking === 'undefined') return null;
        const t = Tracking.all().find(x => String(x.id) === n.slice(4)); if (!t) return null;
        const H = {}; Object.keys(t.quotes || {}).forEach(y => { const v = t.quotes[y]; if (v && (v.s != null || v.r != null)) H[y] = { s: v.s ?? null, sn: v.sn ?? null, r: v.r ?? null, rn: v.rn ?? null }; });
        return { it: { n, code: t.code, nm: t.name, trk: true }, g: +t.g, H };
      }
      const it = S.items[n]; if (!it) return null;
      return { it, g, H: hist(it, g) };
    }
    const metric = { s: ['매매', (v) => v.s], r: ['전세', (v) => v.r], inv: ['투자금', (v) => (ok(v.s) && ok(v.r) ? v.s - v.r : null)], rate: ['전세가율', (v) => (v.s && ok(v.r) ? Math.round(v.r / v.s * 1000) / 10 : null)],
      sn: ['매매 개수', (v) => v.sn], rn: ['전세 개수', (v) => v.rn] };
    const monthsIn = (yset, rg) => { const ys = [...yset].filter(Boolean).sort((a, b) => a - b); if (!rg || !ys.length) return ys; const lo = ymAdd(ys[ys.length - 1], -(rg - 1)); return ys.filter(y => y >= lo); };
    const toE = (man) => (ok(man) ? Math.round(man / 100) / 100 : null);          // 만원 → 억 (소수 2자리)
    function savePng(ch, name) {
      if (!ch) return;
      const c = ch.canvas, o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
      const x = o.getContext('2d'); x.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--card').trim() || '#161b22'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0);
      const a = document.createElement('a'); a.href = o.toDataURL('image/png'); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    }
    const fname = (t) => `한판정리_${t}_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.png`.replace(/[\\/:*?"<>|]/g, '');
    const rgSeg = (cur, key) => `<span class="seg" data-rgk="${key}">${[[6, '6개월'], [12, '1년'], [24, '2년'], [0, '전체']].map(([v, t]) => `<button type="button" data-rg="${v}" class="${+cur === v ? 'on' : ''}">${t}</button>`).join('')}</span>`;

    /* ── 관심 단지 ── */
    const favKey = (n, g) => `${n}#${g}`;
    const isFav = (n, g) => (S.opts.fav || []).includes(favKey(n, g));
    function toggleFav(n, g) {
      const k = favKey(n, g), had = isFav(n, g);
      S.opts.fav = had ? S.opts.fav.filter(x => x !== k) : [...(S.opts.fav || []), k];
      if (!had) { S.opts.gv.show = true; S.opts.gv.open = true; }
      saveOpts(); draw();
      const s0 = src(n, g);
      U.toast(had ? '관심 그래프에서 뺐어요' : `${s0 ? s0.it.nm + ' ' + g + '㎡ ' : ''}관심 그래프에 담았어요 — 표 아래 📈 관심 단지 그래프 (위의 [📈 관심 그래프 ↓])`);
    }

    /* ── 단지 하나 호가 그래프 창 ── */
    function cardDlg(n, g) {
      const S = src(n, g); if (!S) return;
      const m = modal(); let rg = 0;
      const ysAll = ymsOf(S.H).slice().reverse();
      m.innerHTML = `<div class="modalbox" style="width:min(860px,100%);max-height:94vh;overflow:auto"><div class="bar"><strong>📈 ${esc(S.it.nm)} ${S.g}㎡ 호가 변화</strong><span class="grow"></span>
        ${rgSeg(rg, 'card')} <button type="button" id="opGPng">🖼 그래프 저장</button> <button data-close>닫기</button></div>
        ${ysAll.length ? '' : '<p>아직 달별 기록이 없어요.<span class="col-only"> ② 수집 결과를 올리면 쌓여요.</span></p>'}
        ${ysAll.length === 1 ? '<p class="hint" style="margin:4px 0">기록이 한 달뿐이라 점 하나로 보여요. 두 달 이상 모이면 선이 돼요.</p>' : ''}
        <p class="hint" style="margin:4px 0">선 = 매매 · 전세 · 세낀 최저 · 투자금(억) / 막대 = 매매 매물 수(오른쪽 눈금). 아래 이름을 누르면 켜고 꺼요.</p>
        <div class="gbox"><canvas id="opGC"></canvas></div><div id="opGT" style="max-height:30vh;overflow:auto"></div></div>`;
      m.hidden = false;
      const drawC = () => {
        kill('card');
        const ys = monthsIn(new Set(ysAll), rg), lab = ys.map(ymShort), V = (f) => ys.map(y => (S.H[y] ? f(S.H[y]) : null));
        document.getElementById('opGT').innerHTML = ys.length ? `<table style="font-size:12.5px"><tr><th>달</th><th>매매</th><th>전세</th><th>투자금</th><th>전세가율</th><th>세낀 최저</th><th>매물(매/전)</th><th>전달 대비 매매</th></tr>${ys.slice().reverse().map((y, i, arr) => {
          const v = S.H[y], pv = arr[i + 1] ? S.H[arr[i + 1]] : null, d = v && pv && ok(v.s) && ok(pv.s) ? v.s - pv.s : null;
          return `<tr><td>${ymLabel(y)}</td><td>${ok(v.s) ? eok(v.s) : '-'}${v.sk ? ' <span class="tg">세낀</span>' : ''}</td><td>${ok(v.r) ? eok(v.r) : '-'}</td><td>${ok(v.s) && ok(v.r) ? eok(v.s - v.r) : '-'}</td><td>${v.s && ok(v.r) ? (v.r / v.s * 100).toFixed(1) + '%' : '-'}</td><td>${ok(v.ls) ? eok(v.ls) : '-'}</td><td>${v.sn ?? '-'} / ${v.rn ?? '-'}</td><td class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${d == null ? '' : d === 0 ? '그대로' : (d > 0 ? '▲' : '▼') + eokD(d).replace(/^[+−]/, '')}</td></tr>`; }).join('')}</table>` : '';
        if (!okChart() || !ys.length) return;
        const inv = V(v => metric.inv[1](v)).map(toE);
        charts.card = new Chart(document.getElementById('opGC'), { data: { labels: lab, datasets: [
          { type: 'line', label: '매매', data: V(v => v.s).map(toE), borderColor: CK.C.sale(), backgroundColor: CK.C.sale(), spanGaps: true, yAxisID: 'y' },
          { type: 'line', label: '전세', data: V(v => v.r).map(toE), borderColor: CK.C.rent(), backgroundColor: CK.C.rent(), spanGaps: true, yAxisID: 'y' },
          { type: 'line', label: '세낀 최저', data: V(v => v.ls).map(toE), borderColor: '#d97706', backgroundColor: '#d97706', borderDash: [5, 4], spanGaps: true, yAxisID: 'y', hidden: !ys.some(y => S.H[y] && ok(S.H[y].ls)) },
          { type: 'line', label: '투자금', data: inv, borderColor: CK.C.quote(), backgroundColor: CK.C.quote(), spanGaps: true, yAxisID: 'y' },
          { type: 'bar', label: '매매 매물 수', data: V(v => v.sn), backgroundColor: 'rgba(139,148,158,.35)', yAxisID: 'y2', order: 9 }] },
          options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
            scales: { y: { ticks: { callback: (x) => x + '억' } }, y2: { position: 'right', grid: { display: false }, ticks: { callback: (x) => x + '개' }, beginAtZero: true } },
            plugins: { ckCross: true, tooltip: { callbacks: { label: (c) => `${c.dataset.label} ${c.raw == null ? '-' : c.raw + (c.dataset.yAxisID === 'y2' ? '개' : '억')}` } } } } });
      };
      drawC();
      m.querySelector('[data-rgk="card"]').onclick = (e) => { const b = e.target.closest('button[data-rg]'); if (!b) return; rg = +b.dataset.rg; m.querySelectorAll('[data-rgk="card"] button').forEach(x => x.classList.toggle('on', x === b)); drawC(); };
      document.getElementById('opGPng').onclick = () => savePng(charts.card, fname(`${S.it.nm}_${S.g}`));
      const obs = new MutationObserver(() => { if (m.hidden) { kill('card'); obs.disconnect(); } }); obs.observe(m, { attributes: true, attributeFilter: ['hidden'] });
    }

    /* ── 패널 머리 ── */
    const head = (key, title, extra) => {
      const o = S.opts[key];
      return `<div class="ph"><strong data-tog="1" title="접기/펴기">${o.open ? '▼' : '▶'} ${title}</strong>${o.open ? extra : ''}<span class="grow" style="flex:1"></span>
        ${o.open ? `<button type="button" data-png="1">🖼 그래프 저장</button>` : ''}<button type="button" data-top="1">↑ 표로</button><button type="button" data-tog="1">${o.open ? '접기' : '펴기'}</button><button type="button" data-hide="1" title="이 칸을 숨겨요 (위의 바로 가기 단추로 다시 보여요)">숨기기 ✕</button></div>`;
    };
    function panelCommon(e, key, chartKey, png) {
      const o = S.opts[key];
      if (e.target.closest('[data-tog]')) { o.open = !o.open; saveOpts(); draw(); return true; }
      if (e.target.closest('[data-hide]')) { o.show = false; saveOpts(); draw(); U.toast('그래프 칸을 숨겼어요. 위 보기 줄의 바로 가기 단추로 다시 볼 수 있어요.'); return true; }
      if (e.target.closest('[data-top]')) { root.scrollIntoView({ behavior: 'smooth', block: 'start' }); return true; }
      if (e.target.closest('[data-png]')) { savePng(charts[chartKey], fname(png)); return true; }
      const r = e.target.closest('button[data-rg]'); if (r) { o.rg = +r.dataset.rg; saveOpts(); draw(); return true; }
      return false;
    }
    function jump(key) {
      const o = S.opts[key]; if (!o.show || !o.open) { o.show = true; o.open = true; saveOpts(); draw(); } else if (dirty) draw();
      const el = document.getElementById(key === 'gv' ? 'opFavP' : 'opCntP'); if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
    }

    /* ── 📈 관심 단지 그래프 ── */
    function drawFav() {
      const P = document.getElementById('opFavP'); if (!P) return;
      const o = S.opts.gv; P.hidden = !o.show; kill('fav'); if (!o.show) return;
      const favs = (S.opts.fav || []).map(k => { const i = k.lastIndexOf('#'); return { k, n: k.slice(0, i), g: +k.slice(i + 1) }; }).map(f => ({ ...f, S: src(f.n, f.g) })).filter(f => f.S && (S.opts.trk ? f.n.startsWith('trk:') : !f.n.startsWith('trk:')));
      const mseg = `<span class="seg" data-ms="1">${['s', 'r', 'inv', 'rate'].map(k => `<button type="button" data-m="${k}" class="${o.m === k ? 'on' : ''}">${metric[k][0]}</button>`).join('')}</span>`;
      P.innerHTML = head('gv', `📈 관심 단지 그래프 (${favs.length}개)`, `${mseg} ${rgSeg(o.rg, 'gv')}`) + (!o.open ? '' : !favs.length
        ? '<p class="hint" style="margin:8px 0 2px">카드를 누르고 <b>➕ 관심 그래프에 담기</b>를 누르면 여기에 겹쳐 그려요. 여러 단지를 비교해 보세요.</p>'
        : `<div class="gbox"><canvas id="opFavC"></canvas></div><div class="gchips">${favs.map((f, i) => `<span data-k="${esc(f.k)}" title="누르면 그 단지 호가 그래프"><i style="background:${PAL[i % PAL.length]}"></i>${esc(f.S.it.nm)} ${f.S.g}㎡<button type="button" data-rm="${esc(f.k)}" title="빼기">✕</button></span>`).join('')}</div>`);
      if (!o.open || !favs.length || !okChart()) return;
      const ys = monthsIn(new Set(favs.flatMap(f => ymsOf(f.S.H))), o.rg), f0 = metric[o.m] || metric.s, pct = o.m === 'rate';
      charts.fav = new Chart(document.getElementById('opFavC'), { type: 'line', data: { labels: ys.map(ymShort), datasets: favs.map((f, i) => ({
        label: `${f.S.it.nm} ${f.S.g}㎡`, data: ys.map(y => { const v = f.S.H[y]; const x = v ? f0[1](v) : null; return pct ? x : toE(x); }), borderColor: PAL[i % PAL.length], backgroundColor: PAL[i % PAL.length], spanGaps: true })) },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false }, ckCross: true, tooltip: { callbacks: { label: (c) => `${c.dataset.label} ${c.raw == null ? '-' : c.raw + (pct ? '%' : '억')}` } } },
          scales: { y: { ticks: { callback: (x) => x + (pct ? '%' : '억') } } } } });
    }
    function favClick(e) {
      if (panelCommon(e, 'gv', 'fav', '관심단지그래프')) return;
      const mb = e.target.closest('button[data-m]'); if (mb) { S.opts.gv.m = mb.dataset.m; saveOpts(); drawFav(); return; }
      const rm = e.target.closest('button[data-rm]'); if (rm) { S.opts.fav = S.opts.fav.filter(x => x !== rm.dataset.rm); saveOpts(); drawFav(); return; }
      const ch = e.target.closest('.gchips span[data-k]'); if (ch) { const k = ch.dataset.k, i = k.lastIndexOf('#'); cardDlg(k.slice(0, i), +k.slice(i + 1)); }
    }

    /* ── 📊 지역별 매물 개수 ── */
    function cntSrc() {                       // 지금 필터(평형·세대수·연식·전용)에 맞는 모든 카드의 달별 기록
      const out = [];
      if (S.opts.trk) { if (typeof Tracking !== 'undefined') for (const t of Tracking.all()) { const it = { code: t.code, hh: +String(t.households || '').replace(/[^\d]/g, '') || null, yr: +t.buildYear || null }; if (!passItem(it) || !passG(+t.g)) continue; const S = src('trk:' + t.id, +t.g); if (S) out.push({ code: t.code, H: S.H }); } }
      else for (const it of Object.values(S.items)) for (const g of it.sel || []) { if (!passItem(it) || !passG(g)) continue; out.push({ code: it.code, H: hist(it, g) }); }
      return out;
    }
    function drawCnt() {
      const P = document.getElementById('opCntP'); if (!P) return;
      const o = S.opts.rc; P.hidden = !o.show; kill('cnt'); if (!o.show) return;
      const kseg = `<span class="seg" data-ks="1">${[['sn', '매매'], ['rn', '전세']].map(([k, t]) => `<button type="button" data-kk="${k}" class="${o.k === k ? 'on' : ''}">${t}</button>`).join('')}</span>`;
      const fair = `<label style="font-size:12.5px" title="달마다 넣어 둔 단지가 달라도 공정하게: 비교하는 달 모두에 매물 수가 있는 카드만 더해요"><input type="checkbox" data-fair="1" ${o.fair ? 'checked' : ''}> 비교하는 달 모두 수집된 카드만</label>`;
      const rows = cntSrc(), cols = columns(), ord = (c) => { const i = cols.indexOf(c); return i < 0 ? 999 : i; };
      const ys = monthsIn(new Set(rows.flatMap(r => ymsOf(r.H))), o.rg);
      const K = o.k, has = (r, y) => r.H[y] && ok(r.H[y][K]);
      const codes = [...new Set(rows.map(r => r.code))].sort((a, b) => ord(a) - ord(b));
      const on = Array.isArray(o.codes) ? o.codes.filter(c => codes.includes(c)) : codes.slice(0, 6);
      // 그래프: 공정 모드면 보이는 달 모두에 값이 있는 카드만
      const use = (code) => rows.filter(r => r.code === code && (!o.fair || ys.every(y => has(r, y))));
      const sum = (rs, y) => { const v = rs.filter(r => has(r, y)); return v.length ? v.reduce((a, r) => a + r.H[y][K], 0) : null; };
      // 표: 마지막 두 달 (공정 모드면 두 달 모두 있는 카드만)
      const y1 = ys[ys.length - 1], y0 = ys[ys.length - 2];
      const trows = codes.map(code => {
        const rs = rows.filter(r => r.code === code), both = rs.filter(r => (!o.fair || (has(r, y0) && has(r, y1))));
        const val = (k, y) => { const v = both.filter(r => r.H[y] && ok(r.H[y][k])); return v.length ? v.reduce((a, r) => a + r.H[y][k], 0) : null; };
        const a = { code, n: o.fair ? rs.filter(r => has(r, y0) && has(r, y1)).length : rs.length, s0: y0 ? val('sn', y0) : null, s1: val('sn', y1), r0: y0 ? val('rn', y0) : null, r1: val('rn', y1) };
        a.sp = ok(a.s0) && a.s0 && ok(a.s1) ? (a.s1 - a.s0) / a.s0 * 100 : null; a.rp = ok(a.r0) && a.r0 && ok(a.r1) ? (a.r1 - a.r0) / a.r0 * 100 : null; return a;
      }).filter(a => ok(a.s1) || ok(a.r1) || ok(a.s0));
      const sk = o.sk || 'ord', sd = o.sd || 1;
      if (sk !== 'ord') trows.sort((a, b) => { const x = a[sk], y = b[sk]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return sd * (y - x); });
      const pc = (p) => (p == null ? '' : ` <span class="${p > 0 ? 'up' : p < 0 ? 'dn' : ''}">${p > 0 ? '▲' : p < 0 ? '▼' : ''}${Math.abs(p).toFixed(1)}%</span>`);
      const cell = (a, b) => `${a ?? '-'} → <b>${b ?? '-'}</b>`;
      const tbl = ys.length < 1 ? '' : `<table class="gtbl"><tr><th data-sk="ord">지역</th><th data-sk="sp">매매 ${y0 ? ymShort(y0) + '→' : ''}${ymShort(y1)} ${sk === 'sp' ? '↓' : ''}</th><th data-sk="rp">전세 ${y0 ? ymShort(y0) + '→' : ''}${ymShort(y1)} ${sk === 'rp' ? '↓' : ''}</th><th data-sk="n">비교 카드</th></tr>
        ${trows.map(a => `<tr><td><a data-col="${a.code}">${esc(regName(a.code))}</a></td><td>${cell(a.s0, a.s1)}${pc(a.sp)}</td><td>${cell(a.r0, a.r1)}${pc(a.rp)}</td><td>${a.n}장</td></tr>`).join('')}</table>`;
      P.innerHTML = head('rc', '📊 지역별 매물 개수', `${kseg} ${rgSeg(o.rg, 'rc')} ${fair}`) + (!o.open ? '' : !ys.length
        ? '<p class="hint" style="margin:8px 0 2px">아직 달별 기록이 없어요.<span class="col-only"> ② 수집 결과를 올리면 지역별 매물 수가 달마다 쌓여요.</span></p>'
        : `<div class="gchips">${codes.map((c, i) => `<span data-code="${c}" class="${on.includes(c) ? '' : 'off'}" title="누르면 그래프에서 켜고 꺼요"><i style="background:${PAL[i % PAL.length]}"></i>${esc(regName(c))}</span>`).join('')}</div>
          ${ys.length === 1 ? '<p class="hint" style="margin:4px 0">기록이 한 달뿐이라 점으로 보여요. 두 달 이상 모이면 선이 되고 증감이 계산돼요.</p>' : ''}
          <div class="gbox"><canvas id="opCntC"></canvas></div>${tbl}
          <p class="hint" style="margin:6px 0 0">※ 한판에 넣어 둔 단지·평형(지금 필터 적용)의 매물 수 합계예요 — 지역 전체 매물 수가 아니에요. 같은 집을 여러 중개사가 올린 건 1건으로 세요.${o.fair ? ' 공정 비교: 비교하는 달 모두 수집된 카드만 더했어요.' : ''}</p>`);
      if (!o.open || !ys.length || !okChart()) return;
      charts.cnt = new Chart(document.getElementById('opCntC'), { type: 'line', data: { labels: ys.map(ymShort), datasets: codes.map((c, i) => ({ code: c, label: regName(c), data: ys.map(y => sum(use(c), y)), borderColor: PAL[i % PAL.length], backgroundColor: PAL[i % PAL.length], spanGaps: true, hidden: !on.includes(c) })) },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false }, ckCross: true, tooltip: { filter: (it) => it.raw != null, callbacks: { label: (c) => `${c.dataset.label} ${c.raw}개` } } },
          scales: { y: { beginAtZero: false, ticks: { callback: (x) => x + '개' } } } } });
    }
    function cntClick(e) {
      if (panelCommon(e, 'rc', 'cnt', '지역별매물개수')) return;
      const o = S.opts.rc;
      const kb = e.target.closest('button[data-kk]'); if (kb) { o.k = kb.dataset.kk; saveOpts(); drawCnt(); return; }
      const fr = e.target.closest('input[data-fair]'); if (fr) { o.fair = fr.checked; saveOpts(); drawCnt(); return; }
      const th = e.target.closest('th[data-sk]'); if (th) { o.sd = o.sk === th.dataset.sk ? -(o.sd || 1) : 1; o.sk = th.dataset.sk; saveOpts(); drawCnt(); return; }
      const a = e.target.closest('a[data-col]'); if (a) { const t = document.querySelector(`#opWrap th[data-code="${a.dataset.col}"]`); if (t) { root.scrollIntoView({ behavior: 'smooth', block: 'start' }); t.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1800); } else U.toast('그 지역은 지금 판에 보이지 않아요 (필터 · 휴대폰 넘겨 보기)'); return; }
      const ch = e.target.closest('.gchips span[data-code]'); if (ch) {
        const codes = [...document.querySelectorAll('#opCntP .gchips span[data-code]')].map(x => x.dataset.code);
        let cur = Array.isArray(o.codes) ? o.codes.filter(c => codes.includes(c)) : codes.slice(0, 6);
        const c = ch.dataset.code; cur = cur.includes(c) ? cur.filter(x => x !== c) : [...cur, c];
        o.codes = cur; saveOpts(); drawCnt();
      }
    }
    function labels() {
      const g1 = document.getElementById('opGoFav'), g2 = document.getElementById('opGoCnt');
      if (g1) g1.textContent = S.opts.gv.show ? '📈 관심 그래프 ↓' : '📈 관심 그래프 보이기';
      if (g2) g2.textContent = S.opts.rc.show ? '📊 매물 개수 ↓' : '📊 매물 개수 보이기';
    }
    function draw() {
      if (!document.getElementById('opFavP')) return;
      dirty = false; clearTimeout(tm);
      drawFav(); drawCnt(); labels();
    }
    /* 2026.12 속도: 판을 다시 그릴 때마다 그래프 두 개를 바로 새로 만들면, 브라우저가 카드 7천 장짜리 판의 자리 계산을
       그 자리에서 끝내야 해서 버튼 반응이 늦어짐 → 판이 화면에 나온 다음에 그리고, 그래프 칸이 화면에서 멀면(스크롤 아래) 미뤘다가
       가까이 오면 그림. 여러 번 연달아 불려도 한 번만 그림 */
    let dirty = false, tm = 0, io = null;
    const near = new Set();
    const PIDS = ['opFavP', 'opCntP'];
    function sched() { clearTimeout(tm); requestAnimationFrame(() => { clearTimeout(tm); tm = setTimeout(() => { if (dirty) draw(); }, 40); }); }
    function later() {
      dirty = true; labels();
      if (!S.opts.gv.show && !S.opts.rc.show) { draw(); return; }              // 둘 다 숨김 → 그릴 게 없음 (숨김 처리만)
      if (!io && typeof IntersectionObserver !== 'undefined') {
        io = new IntersectionObserver((es) => {
          es.forEach(e => (e.isIntersecting ? near.add(e.target.id) : near.delete(e.target.id)));
          if (dirty && near.size) sched();
        }, { rootMargin: '400px 0px' });
        PIDS.forEach(id => { const el = document.getElementById(id); if (el) io.observe(el); });
      }
      if (!io || near.size) sched();
    }
    return { draw, later, jump, favClick, cntClick, cardDlg, toggleFav, isFav };
  })();

  /* ═════════ 🏁 거래·매물 순위 (2026.12 · 한판 앱 순위 카드) ═════════
     지금 판에 보이는 카드(필터·권역·지역 거르기 적용)를 기준으로 순위를 매겨요.
     · 회전율   : 최근 12달(이번 달 빼고) 매매 건수(모든 평형, 직거래 제외) ÷ 세대수. ↑↓ = 직전 3달을 1년으로 늘린 값이 1년 평균보다 25% 넘게 활발·뜸함
     · 매물 증감 : 수집한 매매 매물 수(한판 달별 기록) — 가장 최근 달 vs 1·3달 전 (두 달 모두 수집된 평형만 더함)
     · 거래 증감 : 매매 건수 직전 n달 vs 그 전 n달 (이번 달은 신고가 덜 돼서 뺌)
     · 단위 '지역' = 회전율·거래는 그 시군구 전체 단지(K-apt 세대수가 있는 단지) · 매물은 판에 있는 카드 합계 */
  const TR = (() => {
    const kapt = new Map();                  // 지역코드 → K-apt 세대수 표 (지역 회전율용)
    let tm = 0, all = false, waitTok = 0;
    const opt = () => (S.opts.tr = Object.assign({ show: true, open: true, m: 't', u: 'cx', p: 3, lk: 1 }, S.opts.tr || {}));
    const LAB = { t: '회전율', l: '매물 증감', d: '거래 증감' };
    /** 기준 달(이번 달)에서 i 달 앞 */
    const mAgo = (i) => ymAdd(nowYm(), -i);
    const sumM = (m, list) => (m ? list.reduce((a, ym) => a + (m[ym] || 0), 0) : 0);
    const range = (a, b) => { const out = []; for (let i = a; i <= b; i++) out.push(mAgo(i)); return out; };   // a~b 달 전
    const ymS = (ym) => `${String(Math.floor(ym / 100)).slice(2)}.${ym % 100}`;
    const lab2 = (ms) => `${ymS(ms[ms.length - 1])}~${ymS(ms[0])}`;
    /** 카드의 달별 매물 수 기록 { YYYYMM: { sn } } */
    function histOf(c) {
      if (String(c.it.n).startsWith('trk:')) { const t = typeof Tracking !== 'undefined' && Tracking.all().find(x => 'trk:' + x.id === c.it.n); return t ? t.quotes || {} : {}; }
      return hist(c.it, c.g);
    }
    function need() { const o = opt(); return o.m === 'l' ? 0 : Math.floor(mAgo(o.m === 'd' ? 2 * o.p + 1 : 13) / 100); }   // 필요한 가장 이른 해
    function compute() {
      const o = opt(), list = LAST_LIST || [], rows = [];
      const cx = new Map();                                        // 단지 → { n, nm, code, key, hh, cards }
      for (const c of list) { const k = `${c.it.code}|${c.it.key || c.it.n}`; const x = cx.get(k) || { n: c.it.n, nm: c.it.nm, code: c.it.code, key: c.it.key, hh: +c.it.hh || 0, cards: [] }; x.cards.push(c); cx.set(k, x); }
      const codes = [...new Set(list.map(c => c.it.code))];
      if (o.m === 'l') {                                           // 매물 증감 (수집 기록)
        let L = 0; list.forEach(c => { const H = histOf(c); Object.keys(H).forEach(y => { if (H[y] && H[y].sn != null && +y > L) L = +y; }); });
        if (!L) return { rows, note: '매물 수 기록이 없어요. ② 수집 결과를 올리면 달마다 쌓여요.' };
        const B = ymAdd(L, -o.lk);
        const pick = (H) => { const a = H[L] && H[L].sn; let bm = 0; Object.keys(H).map(Number).forEach(y => { if (y <= B && H[y] && H[y].sn != null && y > bm) bm = y; }); return a != null && bm ? { a, b: H[bm].sn } : null; };
        const add = (map, k, base, v) => { const x = map.get(k) || { ...base, a: 0, b: 0, nc: 0 }; x.a += v.a; x.b += v.b; x.nc++; map.set(k, x); };
        const g = new Map();
        for (const [k, x] of cx) for (const c of x.cards) { const v = pick(histOf(c)); if (!v) continue; if (o.u === 'cx') add(g, k, { n: x.n, nm: x.nm, sub: regName(x.code), code: x.code }, v); else add(g, x.code, { nm: regName(x.code), sub: '', code: x.code }, v); }
        g.forEach(x => { if (x.b > 0) rows.push({ ...x, y: (x.a - x.b) / x.b * 100, vtx: `${x.a - x.b > 0 ? '+' : ''}${x.a - x.b}개`, small: `${x.b}→${x.a}`, sub: x.sub || `카드 ${x.nc}장` }); });
        return { rows, div: true, pct: true, note: `수집한 매매 매물 수 · ${ymS(L)}월 vs ${o.lk}달 전(${ymS(B)}월 또는 그 앞 기록) · 빨강 늘어남 · 파랑 줄어듦` };
      }
      const from = need(), miss = codes.filter(c => !Real.ready(c) || Real.loadedFrom(c) > from);
      if (miss.length) return { load: miss, from };
      if (o.m === 't') {                                           // 회전율
        const M12 = range(1, 12), M3 = range(1, 3);
        if (o.u === 'cx') {
          for (const x of cx.values()) { const m = x.key && Real.monthly(x.code)?.get(x.key); if (!x.hh || !m) continue; const n12 = sumM(m, M12), n3 = sumM(m, M3);
            rows.push({ n: x.n, nm: x.nm, sub: `${regName(x.code)} · ${x.hh.toLocaleString()}세대`, code: x.code, y: n12 / x.hh * 100, q: n3 * 4 / x.hh * 100, small: `${n12}건` }); }
        } else {
          const miss2 = codes.filter(c => !kapt.has(c)); if (miss2.length) return { kapt: miss2 };
          for (const code of codes) { const mon = Real.monthly(code), kp = kapt.get(code); if (!mon || !kp) continue; let h = 0, n12 = 0, n3 = 0, nc = 0;
            for (const [key, m] of mon) { const hh = +((kp.m || {})[key] || [])[0] || 0; if (!hh) continue; h += hh; n12 += sumM(m, M12); n3 += sumM(m, M3); nc++; }
            if (h) rows.push({ nm: regName(code), sub: `지역 전체 ${nc}단지 · ${h.toLocaleString()}세대`, code, y: n12 / h * 100, q: n3 * 4 / h * 100, small: `${n12.toLocaleString()}건` }); }
        }
        return { rows, turn: true, note: `최근 12달(${lab2(M12)}) 매매 ÷ 세대수 · 모든 평형 · 직거래 제외 · ↑↓ 직전 3달이 1년 평균보다 활발·뜸함${o.u === 'rg' ? ' · 지역 = 그 시군구에서 세대수를 아는 단지 전체' : ''}` };
      }
      const cur = range(1, o.p), prev = range(o.p + 1, 2 * o.p);   // 거래 증감
      if (o.u === 'cx') {
        for (const x of cx.values()) { const m = x.key && Real.monthly(x.code)?.get(x.key); if (!m) continue; const a = sumM(m, cur), b = sumM(m, prev); if (!a && !b) continue;
          rows.push({ n: x.n, nm: x.nm, sub: regName(x.code), code: x.code, y: a - b, vtx: `${a - b > 0 ? '+' : ''}${a - b}건`, small: `${b}→${a}` }); }
        return { rows, div: true, note: `매매 건수(모든 평형) ${lab2(cur)} vs ${lab2(prev)} · 건수 차이로 줄 세움 (적은 건수의 %는 크게 튀어서) · 이번 달은 신고가 덜 돼서 뺌` };
      }
      for (const code of codes) { const mon = Real.monthly(code); if (!mon) continue; let a = 0, b = 0; mon.forEach(m => { a += sumM(m, cur); b += sumM(m, prev); });
        if (b) rows.push({ nm: regName(code), sub: '지역 전체 단지', code, y: (a - b) / b * 100, vtx: `${a >= b ? '+' : ''}${((a - b) / b * 100).toFixed(0)}%`, small: `${b.toLocaleString()}→${a.toLocaleString()}` }); }
      return { rows, div: true, pct: true, note: `지역 전체 매매 건수 ${lab2(cur)} vs ${lab2(prev)} · 이번 달은 신고가 덜 돼서 뺌` };
    }
    function draw() {
      const P = document.getElementById('opRankP'); if (!P) return;
      const o = opt(); P.hidden = !o.show; if (!o.show) return;
      const seg = (k, list, cur) => `<span class="seg">${list.map(([v, t]) => `<button type="button" data-${k}="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</span>`;
      const ctl = `${seg('trm', [['t', '회전율'], ['l', '매물 증감'], ['d', '거래 증감']], o.m)} ${seg('tru', [['cx', '단지'], ['rg', '지역']], o.u)} ${o.m === 'd' ? seg('trp', [[3, '3달'], [6, '6달'], [12, '1년']], o.p) : o.m === 'l' ? seg('trl', [[1, '1달 전'], [3, '3달 전']], o.lk) : ''}`;
      const headH = `<div class="ph"><strong data-trtog="1" title="접기/펴기">${o.open ? '▼' : '▶'} 🏁 거래·매물 순위</strong>${o.open ? ctl : ''}<span class="grow" style="flex:1"></span><button type="button" data-trtop="1">↑ 표로</button><button type="button" data-trtog="1">${o.open ? '접기' : '펴기'}</button><button type="button" data-trhide="1">숨기기 ✕</button></div>`;
      if (!o.open) { P.innerHTML = headH; return; }
      if (!(LAST_LIST || []).length) { P.innerHTML = headH + '<p class="hint" style="margin:8px 0 2px">판에 보이는 카드가 없어요.</p>'; return; }
      const R = compute();
      if (R.load || R.kapt) {
        P.innerHTML = headH + `<p class="hint" style="margin:8px 0 2px">${R.load ? `실거래 자료를 불러오는 중… (${R.load.length}개 지역)` : `세대수 자료를 불러오는 중… (${R.kapt.length}개 지역)`}</p>`;
        const tok = ++waitTok;
        const job = R.load ? Real.load(R.load, null, R.from) : Promise.all(R.kapt.map(c => Data.kapt(c).then(k => kapt.set(c, k)).catch(() => kapt.set(c, { m: {} }))));
        Promise.resolve(job).then(() => { if (tok === waitTok) draw(); }).catch(e => console.warn('[onepan] 순위', e));
        return;
      }
      const L = R.rows.sort((a, b) => b.y - a.y), show = all ? L : L.slice(0, 15);
      let body = '';
      if (R.turn) {
        const mx = L.length ? L[0].y || 1 : 1, mn = L.length ? L[L.length - 1].y : 0, col = (y) => { const f = mx === mn ? 0.5 : (y - mn) / (mx - mn); return `rgb(${[179, 179, 179].map((v, i) => Math.round(v + ([229, 72, 77][i] - v) * f)).join(',')})`; };
        body = show.map((x, i) => `<div class="rw"><span class="rk">${i + 1}</span><span class="nm" ${x.n ? `data-trn="${esc(String(x.n))}"` : `data-trc="${x.code}"`}><b>${esc(x.nm)}</b><span>${esc(x.sub)}</span></span><span class="bar"><i style="width:${Math.max(2, x.y / mx * 100).toFixed(0)}%;background:${col(x.y)}"></i></span>` +
          `<span class="v">${x.y.toFixed(1)}%<small>${x.q > x.y * 1.25 ? '↑' : x.q < x.y * 0.75 ? '↓' : ''} ${x.small}</small></span></div>`).join('');
      } else {
        const mx = Math.max(1, ...L.map(x => Math.abs(x.y)));
        body = show.map((x, i) => { const up = x.y > 0, w = Math.min(50, Math.abs(x.y) / mx * 50);
          return `<div class="rw"><span class="rk">${i + 1}</span><span class="nm" ${x.n ? `data-trn="${esc(String(x.n))}"` : `data-trc="${x.code}"`}><b>${esc(x.nm)}</b><span>${esc(x.sub)}</span></span><span class="bar dv"><span class="z"></span><i style="${up ? 'left:50%' : 'right:50%'};width:${w.toFixed(1)}%;background:${up ? '#e5484d' : '#3e8bff'}"></i></span>` +
            `<span class="v"><b class="${x.y > 0 ? 'cu' : x.y < 0 ? 'cd' : ''}">${x.vtx || (x.y > 0 ? '+' : '') + x.y.toFixed(0) + '%'}</b><small>${x.small}</small></span></div>`; }).join('');
      }
      P.innerHTML = headH + (L.length ? `<div class="trk2">${body}${L.length > 15 ? `<div class="more" data-trall="1">${all ? '접기 ▴' : `전체 ${L.length}개 보기 ▾`}</div>` : ''}</div>` : `<p class="hint" style="margin:8px 0 2px">${R.note && !R.rows ? R.note : '비교할 자료가 없어요.'}</p>`) +
        `<p class="hint" style="margin:6px 0 0">${esc(R.note || '')} · 지금 판에 보이는 카드 기준 · 이름을 누르면 판에서 찾아요</p>`;
    }
    function click(e) {
      const o = opt(), b = (k) => e.target.closest(`[data-${k}]`);
      let x;
      if (b('trtog')) { o.open = !o.open; saveOpts(); return draw(); }
      if (b('trhide')) { o.show = false; saveOpts(); labels(); draw(); return U.toast('순위 칸을 숨겼어요. 위의 🏁 순위 단추로 다시 볼 수 있어요.'); }
      if (b('trtop')) return root.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if ((x = b('trm'))) { o.m = x.dataset.trm; all = false; saveOpts(); return draw(); }
      if ((x = b('tru'))) { o.u = x.dataset.tru; all = false; saveOpts(); return draw(); }
      if ((x = b('trp'))) { o.p = +x.dataset.trp; saveOpts(); return draw(); }
      if ((x = b('trl'))) { o.lk = +x.dataset.trl; saveOpts(); return draw(); }
      if (b('trall')) { all = !all; return draw(); }
      if ((x = b('trn'))) { const el = document.querySelector(`#opWrap .opcard[data-n="${CSS.escape(x.dataset.trn)}"]`); if (!el) return U.toast('그 단지 카드는 지금 판에 안 보여요 (휴대폰 넘겨 보기 · 접힌 열)'); el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1800); return; }
      if ((x = b('trc'))) { const t = document.querySelector(`#opWrap th[data-code="${x.dataset.trc}"]`); if (!t) return U.toast('그 지역은 지금 판에 보이지 않아요'); root.scrollIntoView({ behavior: 'smooth', block: 'start' }); t.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1800); }
    }
    function labels() { const g = document.getElementById('opGoRank'); if (g) g.textContent = opt().show ? '🏁 순위 ↓' : '🏁 순위 보이기'; }
    function jump() { const o = opt(); if (!o.show || !o.open) { o.show = true; o.open = true; saveOpts(); } draw(); labels(); const el = document.getElementById('opRankP'); if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); }
    /** 판을 그린 뒤 조금 있다가 (판이 먼저 보이게) */
    function later() { labels(); clearTimeout(tm); tm = setTimeout(draw, 120); }
    return { draw, later, click, jump };
  })();

  /* ═════════ 🔌 수집 도우미 (크롬 확장) 연결 — E3 (2026.12) ═════════
     · 도우미가 모은 결과를 확인 창 없이 바로 판에 넣음 (복구 지점 → 올리기 → 🔄 최근 변동 기록) · 연결·주고받기는 js/extlink.js
     · 시세트래킹 결과(네이버호가_시세트래킹…)는 자동으로 넣지 않고 이 창에서 직접 올림 · 판에 없는 단지는 넣지 않음(이 창에서 미리보기로 골라 넣기) */
  let extReady = null;
  /** 탭을 아직 안 열었어도 계산에 필요한 상태(단지·설정·지역 목록)를 준비 */
  function extEnsure() {
    if (inited) return Promise.resolve();
    if (!extReady) extReady = (async () => { load(); try { S.regMap = await Kit.regions(); } catch (e) { console.warn('[onepan] 지역 목록', e); } })().catch(e => { extReady = null; throw e; });
    return extReady;
  }
  const isTrkFile = (name) => /^네이버호가_/.test(name) && !/한판정리/.test(name);     // 시세트래킹 수집용으로 모은 결과
  /** 수집 도우미 결과 자동 반영. files = File[] → { applied, text, files, cards, c, miss, add, fail, dup, bad, trk } */
  async function extApply(files) {
    await extEnsure(); load(); if (inited) F.fixOpts();             // 다른 탭·동기화로 바뀐 최신 값에서 시작
    const trk = files.filter(f => isTrkFile(f.name)), mine = files.filter(f => !isTrkFile(f.name));
    const rd = await readMany(mine, false), pm = planMany(rd);
    const okF = rd.info.filter(f => f.n != null && !f.dup && !f.err), dup = rd.info.filter(f => f.dup), bad = rd.info.filter(f => f.err);
    const r = { applied: 0, files: okF.length, cards: 0, c: null, miss: rd.miss.length, add: rd.add.length, fail: rd.fail.length, dup: dup.length, bad: bad.map(f => `${f.name}: ${f.err}`), trk: trk.map(f => f.name) };
    if (pm.pl.length || rd.fail.length) {
      if (typeof Safety !== 'undefined' && Safety.point) { try { await Safety.point('한판정리 자동 반영 직전 (수집 도우미)', `${okF.map(f => f.name).join(', ').slice(0, 120)} · ${pm.pl.length}장`); } catch (e) { console.warn('[onepan] 복구 지점', e); } }
      applyMany(rd, pm);
      r.applied = 1; r.cards = pm.pl.length; r.c = (S.opts.chg && S.opts.chg[0] && S.opts.chg[0].c) || null;
      if (inited) { render(); syncFilters(); }
    } else if (okF.length) {                                          // 바뀐 카드가 없어도 "올린 파일" 로는 남김 (📁 폴더에서 다시 안 고르게)
      S.opts.upl = [...new Set([...okF.map(f => f.name), ...(S.opts.upl || [])])].slice(0, 800); saveOpts();
    }
    if (inited) dirBadge();
    const c = r.c || {}, bits = [];
    if (r.applied) bits.push(`카드 ${r.cards}장${c.up || c.dn || c.nw ? ` (오름 ${c.up || 0} · 내림 ${c.dn || 0} · 새 호가 ${c.nw || 0})` : ''}`);
    if (r.fail) bits.push(`수집 실패 ${r.fail}장`);
    if (r.miss + r.add) bits.push(`판에 없는 단지 ${r.miss + r.add}줄은 안 넣음`);
    if (r.dup) bits.push(`이미 올린 파일 ${r.dup}개 건너뜀`);
    if (r.bad.length) bits.push(`못 읽은 파일 ${r.bad.length}개`);
    if (r.trk.length) bits.push(`시세트래킹 결과 ${r.trk.length}개는 직접 올리기`);
    r.text = `${r.files ? `파일 ${r.files}개 · ` : ''}${bits.join(' · ') || '바뀐 호가 없음'}`;
    return r;
  }
  /** 직접 올린 결과(미리보기·📁 폴더)가 도우미에 "대기"로 남아 있으면 넣음으로 표시 */
  async function extSyncUpl() {
    if (typeof ExtLink === 'undefined' || !ExtLink.on()) return;
    const st = ExtLink.info(), upl = new Set(S.opts.upl || []);
    const names = ((st && st.pending) || []).map(x => x.name).filter(n => upl.has(n));
    if (names.length) await ExtLink.ack(names, '직접 올림');
  }
  /** 🔌 버튼 모양: 연결됨(초록) · 아직 안 넣은 결과가 있으면 노랑 */
  function extBadge() {
    const b = document.getElementById('opExt'); if (!b) return;
    const on = typeof ExtLink !== 'undefined' && ExtLink.on(), st = on ? ExtLink.info() : null;
    b.hidden = !on;
    // 도우미가 연결돼 있으면 ① 수집용 엑셀 받기 · ② 수집 결과 올리기는 숨김 (📈 시세트래킹 보기는 도우미가 안 받으니 그대로 보임)
    const hide12 = on && !S.opts.trk && !SHOW12, x1 = document.getElementById('opXls'), x2 = document.getElementById('opUp'), x3 = document.getElementById('opShow12');
    if (x1) x1.hidden = hide12; if (x2) x2.hidden = hide12; if (x3) x3.hidden = !hide12;
    impBadge();
    if (!on) return;
    const n = st && st.pending ? st.pending.length : 0;
    b.textContent = `🔌 수집 도우미${n ? ` (${n})` : ''}`;
    b.classList.toggle('hot', n > 0); b.classList.toggle('ok', !n);
    const la = ExtLink.lastApply();
    b.title = `크롬 확장 '아틀라스 수집 도우미' v${(st && st.ver) || '?'} 연결됨${la ? ` · 마지막 자동 반영 ${la.at}: ${la.text}` : ''}`;
  }
  async function extDlg() {
    if (typeof ExtLink === 'undefined' || !ExtLink.on()) return U.toast('수집 도우미(크롬 확장)가 이 크롬에 없어요.');
    const m = modal();
    const draw = async () => {
      await ExtLink.hello(); await extSyncUpl();
      const st = await ExtLink.hello(), rec = await ExtLink.recent(), o = ExtLink.opts(), la = ExtLink.lastApply();
      const fm = (st && st.files) || {}, cv = (st && st.col) || {};
      const when = (t) => { if (!t) return ''; const d = new Date(t), p = (n) => String(n).padStart(2, '0'); return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
      const wr = 'white-space:normal;word-break:break-all';
      const rows = (rec || []).slice(0, 30).map((x, i) => `<tr><td style="white-space:nowrap">${when(x.at)}</td><td style="${wr}">${esc(x.name.replace(/\.xlsx$/i, ''))}</td><td style="${wr}">${x.done ? `✓ ${esc(x.sum || '넣음')}` : '<b style="color:#eab308">대기</b>'}</td><td style="white-space:nowrap"><button type="button" data-rf="${i}">${isTrkFile(x.name) ? '시세트래킹에 올리기' : '미리보기로 올리기'}</button></td></tr>`).join('');
      m.innerHTML = `<div class="modalbox" style="width:min(860px,100%);max-height:92vh;overflow:auto"><div class="bar"><strong>🔌 수집 도우미 (크롬 확장)</strong><span class="grow"></span><button data-close>닫기</button></div>
        <p class="hint" style="margin:0">도우미 v${esc((st && st.ver) || '?')} 연결됨${st && st.run ? ' · <b>지금 수집 중</b>' : ''}. 수집이 끝나면 결과가 <b>확인 창 없이 바로</b> 한판에 들어가요 — 넣기 직전 상태는 <b>복구 지점</b>으로, 바뀐 카드는 <b>🔄 최근 변동</b>에 남아요.</p>
        ${la ? `<p class="hint" style="margin:6px 0 0">마지막 자동 반영: <b>${esc(la.at)}</b> — ${esc(la.text)}</p>` : ''}
        <div class="oprow" style="margin-top:8px"><label><input type="checkbox" id="exAuto" ${o.auto ? 'checked' : ''}> 수집 결과 자동으로 넣기</label>
          <label><input type="checkbox" id="exList" ${o.list ? 'checked' : ''}> 아틀라스를 열 때 수집용 목록 보내기</label>
          <label><input type="checkbox" id="exCol" ${o.col ? 'checked' : ''}> 최신 수집 버튼 보내기</label></div>
        <p class="hint" style="margin:2px 0 0">수집용 목록: ${fm.n ? `파일 ${fm.n}개 (${fm.src === 'atlas' ? `아틀라스에서 보냄 ${when(fm.at)}` : '도우미에서 <b>직접 고른 파일</b> — 자동으로 덮어쓰지 않아요. 아래 [지금 보내기]는 덮어써요'})` : '없음'}
          · 보내는 지역: ${(S.opts.xe && (S.opts.xe.codes || []).length) ? `${S.opts.xe.codes.length}곳 (① 수집용 엑셀 받기 창에서 고른 지역)` : '판의 모든 지역'} · 수집 버튼: 도우미에 ${cv.ver ? `v${esc(cv.ver)}` : `기본 v${esc(cv.bundled || '?')}`}</p>
        <div class="oprow"><button type="button" class="primary" id="exPull" ${st && st.pending && st.pending.length ? '' : 'disabled'}>대기 중인 결과 지금 넣기${st && st.pending && st.pending.length ? ` (${st.pending.length})` : ''}</button><button type="button" id="exSend">수집용 목록 지금 보내기</button><button type="button" id="exPick">보낼 지역 고르기…</button></div>
        <h4 style="margin:10px 0 4px">도우미가 보관한 결과 (45일)</h4>
        <div style="max-height:40vh;overflow:auto"><table class="optbl" style="width:100%;table-layout:fixed;font-size:12px"><colgroup><col style="width:78px"><col><col style="width:34%"><col style="width:132px"></colgroup><tr><th>받은 때</th><th>파일</th><th>넣은 결과</th><th></th></tr>${rows || '<tr><td colspan="4">아직 없어요.</td></tr>'}</table></div>
        <p class="hint" style="margin:6px 0 0">판에 없는 단지가 든 결과나 시세트래킹 결과는 [미리보기로 올리기]·[시세트래킹에 올리기]로 직접 골라 넣어요.</p></div>`;
      m.hidden = false;
      const $m = (id) => m.querySelector('#' + id);
      const setO = () => ExtLink.setOpts({ auto: $m('exAuto').checked, list: $m('exList').checked, col: $m('exCol').checked });
      ['exAuto', 'exList', 'exCol'].forEach(id => { $m(id).onchange = setO; });
      $m('exPull').onclick = async () => { $m('exPull').disabled = true; await ExtLink.pull(true); draw(); };
      $m('exSend').onclick = async () => { $m('exSend').disabled = true; const r = await ExtLink.sendList(false); U.toast(r.msg); draw(); };
      $m('exPick').onclick = () => { m.hidden = true; exportXls(); };
      m.querySelectorAll('button[data-rf]').forEach(b => {
        b.onclick = async () => {
          const x = rec[+b.dataset.rf], f = await ExtLink.file(x.name);
          if (!f) return U.toast('파일을 받지 못했어요 (45일이 지나 지웠을 수 있어요).');
          m.hidden = true;
          if (isTrkFile(x.name)) { if (typeof NaverQuote !== 'undefined' && NaverQuote.upload) NaverQuote.upload(f, () => { if (inited) render(); }); else U.toast('시세트래킹 올리기 기능을 찾지 못했어요.'); }
          else { await extEnsure(); uploadMany([f], true); }
        };
      });
    };
    await draw();
  }

  async function open() {
    css();
    if (!inited) {
      inited = true; load(); F.fixOpts(); rgLoad(); ydLoad();
      try { S.regMap = await Kit.regions(); } catch (e) { console.warn('[onepan] 지역 목록', e); }
      shell();
    }
    ydRead();                                                                  // 앞마당 탭에서 켜고 끈 것 반영 (열 때마다)
    render(); dirBadge(); extBadge();
  }
  /** 다른 기기·백업에서 값이 바뀌었을 때 */
  function reload() { load(); F.fixOpts(); rgLoad(); ydLoad(); if (inited) { ydRead(); syncFilters(); render(); } }

  return { open, reload, bands, columns, cards, extApply, extFiles, extBadge, _keys: [KEY, OKEY], _dir: (h) => { DIRH = h; return dirBadge(); } };   // _dir: 시험용
})();
