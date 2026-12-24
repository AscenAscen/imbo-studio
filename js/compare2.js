/* ─────────────────────────────────────────────────────────
   compare2.js — [비교] 탭 : 비교 양식을 골라 단지 1~4개를 한 장으로 비교하고 PPT 로 내려받기
   · 양식 = "항목 줄" 목록. [✎ 양식 편집]에서 화면으로 줄을 추가·삭제·순서 변경·이름 변경 (코드 수정 없음)
       줄 종류:  자동(계산해서 채움) · 직접 입력 · 긴 글(+ 자동 초안)   /  모든 칸에 ✔ 표시를 켜고 끌 수 있음
       처음 들어 있는 양식: 입지 비교 · 비교평가(표+판단) · 투자사례(지도+순위) · 빈 양식
       그림 양식 줄 종류: 선택(상·중·하) · 순위(A > B = C) · 묶음 이름 · 부호 칸(< = >, 단지 2개) · 판단 3단계 · PPT 2장
   · 단지: 전국 단지 검색(Finder)으로 1~4개, 평형은 단지마다 따로. (2026.12: 예전 [비교 평가] 탭은 '비교평가 · 수도권/지방' 양식으로 옮김)
   · 지도: 카카오맵에 단지 마커(1~4) + 기준점. 마커를 누르면 기준점까지 화살표와 직선거리,
           마커를 누른 뒤 다른 마커나 지도의 한 지점을 누르면 그 사이 거리 화살표.
   · 기준점: 강남역 기본 / 시청 · 여의도 · 구디 · 가디 · DMC · 판교 · 잠실 / 지도를 눌러 직접 지정
   · 자동 값: 카카오맵(Loc.auto) + 실거래·K-apt + 시세트래킹 + 공급지도. 값 옆 ✎ 로 고치면 📌 고정
   · PPT: 맑은 고딕, 표·글은 PowerPoint 에서 그대로 고칠 수 있음. 지도 칸 = 직접 캡처한 사진(붙여넣기) 또는 배경 없는 약도
   저장 위치: apt.cmp2.v1 (양식·적은 값·저장한 세트 — 백업·자동 동기화에 들어갑니다) · apt.cmp2Ui.v1 (화면 설정, 이 기기만)
   카카오 정책상 좌표·지도 사진은 저장하지 않습니다. (열 때마다 다시 찾음)
   ───────────────────────────────────────────────────────── */
let _pptx2P = null;
function needPptx2() {
  if (typeof PptxGenJS !== 'undefined') return Promise.resolve();
  if (!_pptx2P) _pptx2P = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'lib/pptxgen.bundle.js';
    s.onload = () => res(); s.onerror = () => { _pptx2P = null; rej(new Error('PPT 기능(lib/pptxgen.bundle.js)을 불러오지 못했습니다. 파일이 lib 폴더에 올라갔는지 확인하세요.')); };
    document.head.appendChild(s);
  });
  return _pptx2P;
}


const Cmp2 = (() => {
  const root = document.getElementById('tab-cmp2');
  if (!root) return {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => U.esc(s);
  const KEY = 'apt.cmp2.v1', UKEY = 'apt.cmp2Ui.v1', MAX = 4;
  const COLORS = ['#e60012', '#0033ff', '#111111', '#12a150'];       // 단지 1~4 색 (화면)
  const PCOL = ['E60012', '0033FF', '000000', '12A150'];             // (PPT)
  const COLS_B = ['#0033ff', '#e60012', '#111111', '#12a150'], PCOL_B = ['0033FF', 'E60012', '000000', '12A150'];   // 그림 양식은 파랑이 1번
  const REFS = [
    { id: 'gangnam', name: '강남역', lat: 37.497942, lng: 127.027621 },
    { id: 'cityhall', name: '시청', lat: 37.565715, lng: 126.977088 },
    { id: 'yeouido', name: '여의도', lat: 37.521624, lng: 126.924191 },
    { id: 'gudi', name: '구디 (구로디지털단지)', q: '구로디지털단지역' },
    { id: 'gadi', name: '가디 (가산디지털단지)', q: '가산디지털단지역' },
    { id: 'dmc', name: 'DMC', lat: 37.577475, lng: 126.900187 },
    { id: 'pangyo', name: '판교', lat: 37.394761, lng: 127.111217 },
    { id: 'jamsil', name: '잠실', q: '잠실역' },
    { id: 'magok', name: '마곡나루', q: '마곡나루역' },
  ];

  /* ═════════ 자동 항목 목록 (양식 편집에서 고르는 것) ═════════ */
  const near = (p) => (p ? `${p.name} ${Loc.meters(p.m)} (도보 약 ${Loc.walk(p.m)}분)` : null);
  const L = (a, f) => (a && a.loc ? f(a.loc) : null);                // 카카오 값이 아직 없으면 null → "불러오는 중"
  /* 중학교 학업성취도·특목고 진학률 (2016, 아실 자료 → data/mid_school.json). 열: 시도, 군구, 학교명, 성취도%, 특목고%, 응시자수 */
  let MID = null, MIDST = 0;                                          // 0 아직 · 1 받는 중 · 2 완료 · 3 실패
  const loadMid = () => {
    if (MIDST) return; MIDST = 1;
    Data.verUrl('mid_school.json').then(u => fetch(u)).then(r => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))).then((d) => {
      MID = new Map(); (d.s || []).forEach(o => { if (!MID.has(o[2])) MID.set(o[2], []); MID.get(o[2]).push(o); }); MIDST = 2;
    }).catch(() => { MIDST = 3; }).then(() => { if (typeof redraw === 'function') redraw(); });
  };
  const sidoKey = (t) => { t = String(t || ''); const m = t.match(/^(충청|전라|경상)(남|북)/); return m ? m[1][0] + m[2] : t.slice(0, 2); };
  const midFind = (p) => {                                            // 시도+군구+이름이 맞는 학교 1곳 (애매하면 null = 자료없음)
    const list = (MID && MID.get(String(p.name || '').trim())) || [];
    if (!list.length) return null;
    const tk = String(p.addr || '').trim().split(/\s+/), sk = sidoKey(tk[0]), rest = tk.slice(1).join(' ');
    const gun = (o) => o[1] === o[0] || rest === o[1] || rest.startsWith(o[1] + ' ');
    const e1 = list.filter(o => o[0] === sk && gun(o)); if (e1.length === 1) return e1[0]; if (e1.length > 1) return null;
    const e2 = list.filter(o => o[1] !== o[0] && gun(o)); return e2.length === 1 ? e2[0] : null;      // 시도 이름이 달라져도 군구·이름이 하나로 맞으면 인정
  };
  const pc = (v) => (v === 0 ? '0%' : `${(+v).toFixed(1)}%`);
  const midText = (p) => {
    if (!p) return '2km 안에서 찾지 못함';
    if (MIDST === 3) return `${p.name}(자료를 불러오지 못함)`;
    if (MIDST !== 2) { loadMid(); return '불러오는 중…'; }
    const o = midFind(p);
    return o ? `${p.name}(${pc(o[3])},${pc(o[4])})` : `${p.name}(자료없음)`;
  };
  /* 환경: 반경 1km 안 백화점 · 대형마트 · 종합병원 (카카오맵, js/locinfo.js 의 env1).
     화면: 종류마다 한 줄 (개수) + ▸ 를 누르면 찾은 곳 전부(가까운 순, 한 줄에 한 곳) · 줄마다 ✎ 로 고치면 📌 (저장 이름 = 줄 id + '.' + dept|mart|hosp)
     PPT·글자: 접힘과 상관없이 이름·거리를 모두 넣음 */
  const ENV_KINDS = [['dept', '백화점'], ['mart', '대형마트'], ['hosp', '종합병원']];
  const envOpen = new Set();                                          // 펼친 줄 (이번 화면에서만, 저장 안 함)
  const envGroups = (a) => (a && a.loc && a.loc.env1 ? ENV_KINDS.map(([k, nm]) => ({ k, nm, g: a.loc.env1[k] })) : null);
  const envBlock = (nm, g) => {                                       // 한 종류의 전체 글자 (고치기 입력칸 · PPT 에 들어가는 글자)
    const n = g.list.length;
    if (!n) return `${nm}(0개) 1km 안에 없음`;
    return `${nm}(${n}개)\n${g.list.map(o => `· ${o.name} ${Loc.meters(o.m)}`).join('\n')}${g.capped ? '\n(카카오가 보여주는 최대 45곳까지)' : ''}`;
  };
  /** 투자사례 지도 말풍선용 짧은 글자: 백화점 1 · 대형마트 4 · 종합병원 1  (이름은 표·PPT 표에 있음) */
  const envShort = (a, c, rid) => {
    const gs = envGroups(a); if (!gs) return null;
    const id = c ? cid(c) : null, parts = [];
    gs.forEach(({ k, nm, g }) => {
      const ov = id && valOf(id, `${rid || 'r_fac'}.${k}`);
      if (ov) parts.push(String(ov).split('\n')[0]);
      else if (g.list.length) parts.push(`${nm} ${g.list.length}`);
    });
    return parts.length ? parts.join(' · ') : '1km 안에 없음';
  };
  const envText = (a, c, rid) => {
    const gs = envGroups(a); if (!gs) return null;
    const id = c ? cid(c) : null;
    return gs.map(({ k, nm, g }) => { const ov = id && valOf(id, `${rid || 'r_fac'}.${k}`); return ov || envBlock(nm, g); }).join('\n');
  };
  const MID_NOTE = '중학교(학업성취도, 특목고 진학률): 2016년 기준(아실) · 특목고 = 과학고·외고·국제고 · 2016년 이후 신설교는 자료없음';
  const hasMid = () => form().rows.some(r => r.type === 'auto' && r.src === 'mid2');
  const AUTO = {
    dist2: { name: '기준점까지 거리 (km만, 예: 8.2km)', get: (a, c, x) => (x.km[cid(c)] == null ? null : `${x.km[cid(c)].toFixed(1)}km`) },
    dist: { name: '기준점까지 직선거리', get: (a, c, x) => (x.km[cid(c)] == null ? null : `${x.km[cid(c)].toFixed(1)}km (직선)`) },
    subway: { name: '가까운 지하철역', get: (a) => L(a, l => (l.subway.length ? l.subway.slice(0, 2).map(s => `${s.name} ${Loc.meters(s.m)} (도보 약 ${Loc.walk(s.m)}분)`).join('\n') : '1.5km 안에 없음')) },
    elem: { name: '가까운 초등학교', get: (a) => L(a, l => near(l.elem) || '2km 안에서 찾지 못함') },
    mid: { name: '가까운 중학교', get: (a) => L(a, l => near(l.mid) || '2km 안에서 찾지 못함') },
    mid2: { name: '가까운 중학교 (성취도·특목고)', get: (a) => L(a, l => midText(l.mid)) },
    academy: { name: '학원 수 (1km 안)', get: (a) => L(a, l => `${l.counts.AC5}곳`) },
    env1: { name: '환경 (1km 안 백화점·대형마트·종합병원)', get: (a, c, x, row) => envText(a, c, row && row.id) },
    fac: { name: '주변 시설 (1km 안 마트·병원·공원 개수)', get: (a) => L(a, l => `마트 ${l.counts.MT1} · 병원 ${l.counts.HP8} · 공원 ${l.counts.park}`) },
    mart: { name: '가까운 대형마트', get: (a) => L(a, l => near(l.mart) || '3km 안에서 찾지 못함') },
    dept: { name: '가까운 백화점', get: (a) => L(a, l => near(l.dept) || '5km 안에서 찾지 못함') },
    hosp: { name: '가까운 종합병원', get: (a) => L(a, l => near(l.hosp) || '5km 안에서 찾지 못함') },
    star: { name: '가까운 스타벅스', get: (a) => L(a, l => near(l.star) || '2km 안에 없음') },
    hh: { name: '세대수', get: (a) => (a && a.hh ? `${a.hh.toLocaleString()}세대` : '-') },
    struct: { name: '구조 (계단식/복도식)', get: (a) => (a && a.struct) || '-' },
    by: { name: '연식', get: (a) => (a && a.by ? `${a.by}년` : '-') },
    rooms: { name: '방/화장실 (시세트래킹에 있는 단지)', get: (a) => (a && a.rooms) || '-' },
    supply: { name: '주변 입주 예정 물량 (같은 시, 12개월)', get: (a) => (a && a.supply) || '공급지도에 입주물량 엑셀을 올리면 표시' },
    peak: { name: '전고점 (2020년 이후 월평균 최고)', get: (a) => (!a ? null : a.st && a.st.peak ? `${U.price(a.st.peak.price)} (${U.ptd(a.st.peak)})` : '-') },
    drop: { name: '전고점 대비 (최근 월평균)', get: (a) => (!a ? null : a.st && a.st.drop != null ? `${U.pct(a.st.drop)}${a.st.recent ? ` · 최근 ${U.price(a.st.recent.price)}` : ''}` : '-') },
  };

  const DEF_FORMS = () => [
    { id: 'f_loc', name: '입지 비교', rows: [
      { id: 'r_dist', label: '물리적거리(강남역)', type: 'auto', src: 'dist' },
      { id: 'r_tr', label: '교통', type: 'trn' },
      { id: 'r_mi', label: '학군 · 중학교', sub: '(학업성취도, 특목고 진학률)', type: 'auto', src: 'mid2' },
      { id: 'r_fac', label: '환경 · 백화점·대형마트·종합병원', sub: '(1km 안)', type: 'auto', src: 'env1' },
      { id: 'r_env', label: '환경 · 메모', type: 'input' },
      { id: 'r_think', label: '생각', type: 'long' }] },
    { id: 'f_blank', name: '빈 양식', rows: [
      { id: 'r_a1', label: '항목 1', type: 'input' },
      { id: 'r_think2', label: '생각', type: 'long' }] },
  ];

  const DEF_OPTS = ['상', '중상', '중', '중하', '하'];
  const DEF_PANEL = [
    { h: '①현재 입지가치는 어떠한가?', v: '현재가치', grp: '현재입지가치' },
    { h: '②미래가치가 반영되면 어떻게 달라지는가?\n그리고 미래가치가 실현될 가능성이 있는가?', v: '미래가치', grp: '미래가치' },
    { h: '①과②를 검토한 결과 생활권 내\n선호도로 가치를 역전할 수 있는가?' }];
  const NEW_FORMS = () => [
    { id: 'f_judge', name: '비교평가 (표+판단)', layout: 'judge', title: '매수: 비교평가', panel: DEF_PANEL.map(p => ({ ...p })), rows: [
      { id: 'j_dist', label: '물리적거리(강남역)', group: '현재입지가치', type: 'auto', src: 'dist' },
      { id: 'j_tr', label: '교통', group: '현재입지가치', type: 'trn' },
      { id: 'j_job', label: '직장', group: '현재입지가치', type: 'input' },
      { id: 'j_env', label: '환경', sub: '(1km 안 백화점·대형마트·종합병원)', group: '현재입지가치', type: 'auto', src: 'env1' },
      { id: 'j_sch', label: '학군', sub: '(학업성취도, 특목고 진학률)', group: '현재입지가치', type: 'auto', src: 'mid2' },
      { id: 'j_fu', label: '호재', group: '미래가치', type: 'input' },
      { id: 'j_pref', label: '생활권 내 선호도', type: 'choice', opts: DEF_OPTS.slice() }] },
    { id: 'f_cases', name: '투자사례 (지도+순위)', layout: 'cases', title: '아파트 투자의 기준 : 수도권 투자 사례', rows: [
      { id: 'k_time', label: '물리적거리(강남역)', type: 'auto', src: 'dist' },
      { id: 'k_loc', label: '교통', sub: '(강남&한강에 얼마나 가깝나)', type: 'trn', rk: 1 },
      { id: 'k_env', label: '환경', sub: '(있을 것 있고 없을 것 없나)', type: 'auto', src: 'env1', rk: 1, callout: 1 },
      { id: 'k_job', label: '직장', type: 'input', rk: 1, callout: 1 },
      { id: 'k_sch', label: '학군', sub: '(학업성취도, 특목고 진학률)', type: 'auto', src: 'mid2', rk: 1 },
      { id: 'k_etc', label: '+@ 기타', sub: '급지 및 개발호재', type: 'input', rk: 1, callout: 1, gray: 1 }] },
    /* 2026.12: 예전 [비교 평가] 탭의 수도권·지방 기준을 양식으로 옮김. 단지를 넣으면 모두 수도권 → 수도권 양식, 모두 지방 → 지방 양식으로 저절로 바뀜 */
    { id: 'f_ev_metro', name: '비교평가 · 수도권', rows: [
      { id: 'ev_dist', label: '물리적거리(강남역)', type: 'auto', src: 'dist' },
      { id: 'ev_tr', label: '교통', type: 'trn' },
      { id: 'ev_sch', label: '학군 · 중학교', sub: '(학업성취도, 특목고 진학률)', type: 'auto', src: 'mid2' },
      { id: 'ev_env', label: '환경', sub: '(1km 안 백화점·대형마트·종합병원)', type: 'auto', src: 'env1' },
      { id: 'ev_fu', label: '호재', type: 'input' },
      { id: 'ev_think', label: '생각', type: 'long' }] },
    { id: 'f_ev_local', name: '비교평가 · 지방', rows: [
      { id: 'el_dist', label: '도심 기준점까지 직선거리', sub: '(위 기준점에서 [지도에서 찍기]로 도심을 고르세요)', type: 'auto', src: 'dist' },
      { id: 'el_tr', label: '교통', type: 'trn' },
      { id: 'el_sch', label: '학군 · 중학교', sub: '(학업성취도, 특목고 진학률)', type: 'auto', src: 'mid2' },
      { id: 'el_env', label: '환경', sub: '(1km 안 백화점·대형마트·종합병원)', type: 'auto', src: 'env1' },
      { id: 'el_pop', label: '인구', sub: '(시·광역시 규모)', type: 'input' },
      { id: 'el_rka', label: '해당 생활권 순위', type: 'input' },
      { id: 'el_rkb', label: '단지 순위', type: 'input' },
      { id: 'el_by', label: '연식', type: 'auto', src: 'by' },
      { id: 'el_hh', label: '세대수', type: 'auto', src: 'hh' },
      { id: 'el_sup', label: '입주 물량', sub: '(같은 시, 앞으로 12개월)', type: 'auto', src: 'supply' },
      { id: 'el_peak', label: '전고점', type: 'auto', src: 'peak' },
      { id: 'el_drop', label: '전고점 대비', type: 'auto', src: 'drop' },
      { id: 'el_cur', label: '현재 호가', sub: '(직접 입력)', type: 'input' },
      { id: 'el_think', label: '생각', type: 'long' }] },
    { id: 'f_front', name: '앞마당 비교평가', layout: 'front', title: '수도권 앞마당 비교평가', rows: [
      { id: 'fr_price', label: '가격', type: 'text' },
      { id: 'fr_dist', label: '물리적거리(강남역)', type: 'auto', src: 'dist2' },
      { id: 'fr_tr', label: '교통', type: 'trn' },
      { id: 'fr_sch', label: '학군', type: 'auto', src: 'mid2' },
      { id: 'fr_env', label: '환경', sub: '(1km 안)', type: 'auto', src: 'env1' },
      { id: 'fr_think', label: '생각', type: 'long' }] },
  ];

  /* ═════════ 상태 ═════════ */
  let S = null, ui = {}, inited = false, seq = 0, mapSeq = 0, saveTimer = null, editing = false;
  const longTimers = {};
  const cust = { pos: null };                                         // 지도에서 찍은 기준점 (좌표라서 저장하지 않음)
  const refMemo = new Map(), posCache = new Map(), autos = new Map(), areaMemo = new Map();
  const img = { map: null };                                          // 지도 캡처 사진 (저장하지 않음)
  let kmap = null, pickRef = false, lastCtx = null;
  let mkList = [], autoArr = [], measureObjs = [], measuring = false, mA = null, curRp = null, fitKey = '';

  const cid = (c) => `${c.code}|${c.key}#${c.g}`;
  const CAPRE = /^(서울|경기|인천)/;
  /** 비교평가 양식을 쓰는 중이면: 넣은 단지가 모두 수도권 → 수도권 양식, 모두 지방 → 지방 양식 (섞이면 그대로) */
  function evAuto() {
    if (!/^f_ev_(metro|local)$/.test(ui.formId) || !ui.items.length) return false;
    const f = ui.items.map(c => CAPRE.test(c.sido || ''));
    const to = f.every(Boolean) ? 'f_ev_metro' : f.every(x => !x) ? 'f_ev_local' : null;
    if (!to || to === ui.formId || !S.forms.some(x => x.id === to)) return false;
    ui.formId = to; saveUi(); drawForms(); drawEditor();
    U.toast(to === 'f_ev_local' ? '모두 지방 단지라 [비교평가 · 지방] 양식으로 바꿨어요.' : '모두 수도권 단지라 [비교평가 · 수도권] 양식으로 바꿨어요.');
    return true;
  }
  const loadState = () => {
    const v = Store.get(KEY, null) || {};
    S = { forms: Array.isArray(v.forms) && v.forms.length ? v.forms : DEF_FORMS(), vals: v.vals && typeof v.vals === 'object' ? v.vals : {}, longs: v.longs && typeof v.longs === 'object' ? v.longs : {}, sets: Array.isArray(v.sets) ? v.sets : [], seeded: Array.isArray(v.seeded) ? v.seeded.slice() : [], mig: Array.isArray(v.mig) ? v.mig.slice() : [] };
    let added = false;                                                // 그림 양식은 처음 한 번만 넣음 (지운 양식이 다시 살아나지 않게)
    NEW_FORMS().forEach(d => {
      if (S.seeded.includes(d.id)) return;
      if (!S.forms.some(f => f.id === d.id)) { const k = S.forms.findIndex(f => f.id === 'f_blank'); S.forms.splice(k < 0 ? S.forms.length : k, 0, d); }
      S.seeded.push(d.id); added = true;
    });
    if (!S.mig.includes('evalImp')) {                                 // 예전 [비교 평가] 탭에 넣어 둔 단지 → 세트 "예전 비교 평가 단지" (한 번만)
      try {
        const ev = Store.get('apt.eval.v1', null), lst = ev && Array.isArray(ev.list) ? ev.list.filter(c => c && c.code && c.key) : [];
        if (lst.length && !S.sets.some(s => s.name === '예전 비교 평가 단지')) {
          const metro = lst.every(c => CAPRE.test(c.sido || '')), local = lst.every(c => !CAPRE.test(c.sido || ''));
          S.sets.push({ id: 's_evalImp', name: '예전 비교 평가 단지', formId: local && !metro ? 'f_ev_local' : 'f_ev_metro', ref: 'gangnam',
            items: lst.slice(0, MAX).map(c => ({ code: c.code, key: c.key, g: c.g, name: c.name, dong: c.dong, jibun: c.jibun, sido: c.sido, sgg: c.sgg })) });
        }
      } catch (e) { /* 무시 */ }
      S.mig.push('evalImp'); added = true;
    }
    if (!S.mig.includes('transit1')) {                                // 투자사례 양식: "기준점까지 시간"(직접 입력) → 자동 직선거리, 위치(교통)에 대중교통 표시
      const cf = S.forms.find(f => f.id === 'f_cases');
      if (cf) {
        const kt = cf.rows.find(r => r.id === 'k_time'), kl = cf.rows.find(r => r.id === 'k_loc');
        if (kt && kt.type === 'input' && kt.label === '기준점까지 시간') {
          kt.type = 'auto'; kt.src = 'dist'; kt.dyn = 1; kt.label = '기준점까지 (직선거리)'; delete kt.route; delete kt.callout;
          Object.keys(S.vals).forEach((id) => { const o = S.vals[id]; if (o && o.k_time) { if (!o.tr_manual_gangnam) o.tr_manual_gangnam = o.k_time; delete o.k_time; } });   // 예전에 직접 적은 시간은 "직접 입력"으로 옮김
        }
        if (kl && kl.type === 'rank') kl.transit = 1;
      }
      S.mig.push('transit1'); added = true;
    }
    if (!S.mig.includes('transit2')) {                                // 4개 양식: 물리적거리(강남역) · 교통 줄로 정리
      const mv = (rid) => Object.keys(S.vals).forEach((id) => { const o = S.vals[id]; if (o && o[rid]) { if (!o.tr_manual_gangnam) o.tr_manual_gangnam = o[rid]; else if (o.tr_manual_gangnam !== o[rid] && !o.tr_manual_gangnam.includes(o[rid])) o.tr_manual_gangnam += ' / ' + o[rid]; delete o[rid]; } });   // 예전에 직접 적은 값은 "강남역 직접 입력"으로 옮김
      S.forms.forEach((f) => {
        if (f.id === 'f_loc') {
          f.rows = f.rows.filter(r => !(r.id === 'r_sub' && r.src === 'subway'));
          f.rows.forEach((r) => {
            if (r.id === 'r_dist' && r.label === '위치 (기준점까지)') r.label = '물리적거리(강남역)';
            if (r.id === 'r_tr' && r.type === 'input' && r.label === '교통 · 기준점까지 시간') { r.type = 'trn'; r.label = '교통'; delete r.route; mv('r_tr'); }
          });
        }
        if (f.id === 'f_judge') {
          const i = f.rows.findIndex(r => r.id === 'j_tr'), r = f.rows[i];
          if (r && r.type === 'input' && r.label === '교통/위치') {
            f.rows.splice(i, 0, { id: 'j_dist', label: '물리적거리(강남역)', group: r.group, type: 'auto', src: 'dist' });
            r.type = 'trn'; r.label = '교통'; delete r.km; delete r.route; mv('j_tr');
          }
        }
        if (f.id === 'f_cases') f.rows.forEach((r) => {
          if (r.id === 'k_time' && /^기준점까지/.test(r.label)) { r.label = '물리적거리(강남역)'; delete r.dyn; }
          if (r.id === 'k_loc' && r.label === '위치(교통)') r.label = '교통';
        });
        if (f.id === 'f_front') f.rows.forEach((r) => {
          if (r.id === 'fr_dist' && r.label === '위치') r.label = '물리적거리(강남역)';
          if (r.id === 'fr_tr' && r.type === 'text' && r.label === '교통') { r.type = 'trn'; delete r.route; mv('fr_tr'); }
        });
      });
      S.mig.push('transit2'); added = true;
    }
    if (!S.mig.includes('transit3')) {                                // 투자사례: 순위 칩 → 부호·✔ / 교통 직접 입력: 글 한 칸 → 분·환승 두 칸
      S.forms.forEach((f) => {
        if (f.id !== 'f_cases') return;
        f.rows.forEach((r) => {
          if (r.id === 'k_loc' && r.type === 'rank') { r.type = 'trn'; r.rk = 1; delete r.transit; }
          if (['k_env', 'k_job', 'k_etc'].includes(r.id) && r.type === 'rank') { r.type = 'input'; r.rk = 1; r.callout = 1; }
        });
      });
      Object.keys(S.longs).forEach((lk) => {                          // 저장해 둔 순위 → 2개: 가운데 부호 / 3개 이상: 1위에 ✔
        if (!lk.startsWith('f_cases|')) return;
        const o = S.longs[lk], ids = lk.slice(8).split(',');
        ['k_loc', 'k_env', 'k_job', 'k_etc'].forEach((rid) => {
          const raw = o['rk_' + rid]; if (!raw) return;
          let v = null; try { v = JSON.parse(raw); } catch (e) { v = null; }
          if (v && Array.isArray(v.o) && Array.isArray(v.r)) {
            if (ids.length === 2 && v.o.length === 2 && v.r[0]) o['sym_' + rid] = v.o[0] === ids[0] ? v.r[0] : (INV[v.r[0]] || '');
            if (ids.length >= 3 && v.o[0]) { const vo = (S.vals[v.o[0]] = S.vals[v.o[0]] || {}); vo['ck_' + rid] = '1'; }
          }
          delete o['rk_' + rid];
        });
        if (!Object.keys(o).length) delete S.longs[lk];
      });
      const parseTr = (txt) => {                                      // "40분 환승1" · "1시간 10분" · "환승 1회" → { min, tf }. 다 읽지 못하면 null
        const t = String(txt || '').trim(); if (!t) return null;
        let min = null, tf = null;
        const h = t.match(/(\d+)\s*시간/), m = t.match(/(\d+)\s*분/);
        if (h || m) min = (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0);
        const f = t.match(/환승\s*(\d+)/);
        if (f) tf = +f[1]; else if (/환승\s*(없|x|X)/.test(t) || /직통/.test(t)) tf = 0;
        if (min == null && tf == null && /^\d+$/.test(t)) min = +t;
        if (min == null && tf == null) return null;
        const rest = t.replace(/(\d+)\s*시간/, '').replace(/(\d+)\s*분/, '').replace(/환승\s*(\d+|없음|없이|없|x|X)\s*회?/, '').replace(/직통/, '').replace(/^\d+$/, '').replace(/[\s()\[\]\/,·~약]/g, '');
        return rest ? null : { min, tf };
      };
      Object.keys(S.vals).forEach((id) => {
        const o = S.vals[id]; if (!o) return;
        Object.keys(o).forEach((k) => {
          const mm = k.match(/^tr_manual_(\w+)$/); if (!mm) return;
          const r = parseTr(o[k]); if (!r) return;                    // 읽지 못한 글은 그대로 두고 "이전 메모"로 보여 줌
          if (r.min != null && !o['tr_min_' + mm[1]]) o['tr_min_' + mm[1]] = String(r.min);
          if (r.tf != null && o['tr_tf_' + mm[1]] == null) o['tr_tf_' + mm[1]] = String(r.tf);
          delete o[k];
        });
      });
      S.mig.push('transit3'); added = true;
    }
    if (!S.mig.includes('school1')) {                                 // 학군: 초등학교 줄 삭제 · 중학교 줄 = 성취도·특목고 자동
      const typed = (rid) => Object.keys(S.vals).some(id => S.vals[id] && S.vals[id][rid] != null && S.vals[id][rid] !== '');
      S.forms.forEach((f) => {
        if (f.id === 'f_loc') {
          f.rows = f.rows.filter(r => r.id !== 'r_el' && !(r.id === 'r_ac' && !typed('r_ac')));    // 성취도 줄은 적어 둔 값이 있으면 남김
          f.rows.forEach((r) => { if (r.id === 'r_mi' && r.type === 'auto' && r.src === 'mid') { r.src = 'mid2'; r.sub = '(학업성취도, 특목고 진학률)'; } });
        }
        f.rows.forEach((r) => {
          if (f.id === 'f_judge' && r.id === 'j_sch' && (r.type === 'input' || r.type === 'text')) { r.type = 'auto'; r.src = 'mid2'; r.sub = '(학업성취도, 특목고 진학률)'; }
          if (f.id === 'f_front' && r.id === 'fr_sch' && (r.type === 'input' || r.type === 'text')) { r.type = 'auto'; r.src = 'mid2'; }
        });
        if (f.id === 'f_cases') {
          const i = f.rows.findIndex(r => r.id === 'k_job');
          if (i >= 0) {
            if (f.rows[i].label === '직장 / 학군') f.rows[i].label = '직장';
            if (!f.rows.some(r => r.id === 'k_sch')) f.rows.splice(i + 1, 0, { id: 'k_sch', label: '학군', sub: '(학업성취도, 특목고 진학률)', type: 'auto', src: 'mid2', rk: 1 });
          }
        }
      });
      S.mig.push('school1'); added = true;
    }
    if (!S.mig.includes('env2')) {                                    // 비교평가 · 투자사례 · 앞마당: 환경 직접 입력 → 1km 안 백화점·대형마트·종합병원 (적어 둔 글은 📌 값으로 그대로 남음)
      S.forms.forEach((f) => {
        f.rows.forEach((r) => {
          if (!((f.id === 'f_judge' && r.id === 'j_env') || (f.id === 'f_cases' && r.id === 'k_env') || (f.id === 'f_front' && r.id === 'fr_env'))) return;
          if (r.type !== 'input' && r.type !== 'text') return;
          r.type = 'auto'; r.src = 'env1';
          if (f.id === 'f_judge') r.sub = '(1km 안 백화점·대형마트·종합병원)';
          if (f.id === 'f_front') r.sub = '(1km 안)';
        });
      });
      S.mig.push('env2'); added = true;
    }
    if (!S.mig.includes('env1')) {                                    // 환경: 주변 시설(개수) → 1km 안 백화점·대형마트·종합병원 (이름·거리). 직접 고쳐 둔 값(📌)은 그대로
      S.forms.forEach((f) => {
        if (f.id !== 'f_loc') return;
        f.rows.forEach((r) => {
          if (r.id === 'r_fac' && r.type === 'auto' && r.src === 'fac') { r.src = 'env1'; if (r.label === '환경 · 주변 시설') { r.label = '환경 · 백화점·대형마트·종합병원'; r.sub = '(1km 안)'; } }
        });
      });
      S.mig.push('env1'); added = true;
    }
    if (added) Store.set(KEY, S);
  };
  const persist = () => { Store.set(KEY, S); const el = $('c2Saved'); if (el) { el.textContent = '✓ 자동 저장'; } };
  const loadUi = () => {
    const u = Store.get(UKEY, null) || {};
    ui = { formId: u.formId || 'f_loc', ref: u.ref || 'gangnam', items: Array.isArray(u.items) ? u.items.slice(0, MAX) : [], sketch: u.sketch === 0 ? 0 : 1, names: u.names ? 1 : 0, proc: u.proc ? 1 : 0, arrowOff: Array.isArray(u.arrowOff) ? u.arrowOff : [] };
    if (!S.forms.some(f => f.id === ui.formId)) ui.formId = S.forms[0].id;
    ui.ref = 'gangnam';                                               // 기준점은 강남역 고정
  };
  const saveUi = () => Store.set(UKEY, ui);
  const form = () => S.forms.find(f => f.id === ui.formId) || S.forms[0];
  const locked = () => { if (typeof Vault !== 'undefined' && Vault.isLocked()) { U.toast('잠금 상태입니다. 오른쪽 위 ⚙ 의 [잠금]을 풀면 고칠 수 있습니다.'); return true; } return false; };
  const newId = (p) => p + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
  const curRef = () => (ui.ref === 'custom' ? { id: 'custom', name: '지도에서 찍은 지점' } : REFS.find(r => r.id === ui.ref) || REFS[0]);
  const longKey = () => `${form().id}|${ui.items.map(cid).sort().join(',')}`;
  const valOf = (id, k) => (S.vals[id] || {})[k];
  function setVal(id, k, v) {
    const o = (S.vals[id] = S.vals[id] || {});
    if (v === undefined || v === null || v === '' || v === false) delete o[k]; else o[k] = v;
    if (!Object.keys(o).length) delete S.vals[id];
    persist();
  }

  /* ═════════ 그림 양식용 보조 (색 순서 · 부호 · 순위) ═════════ */
  const tplForm = () => form().layout === 'judge' || form().layout === 'cases';      // 파랑 먼저 + 이름표 색 칸 스타일
  const col = (i) => (tplForm() ? COLS_B : COLORS)[i];
  const pcol = (i) => (tplForm() ? PCOL_B : PCOL)[i];
  const LG = () => S.longs[longKey()] || {};                          // 이 양식 + 이 단지 조합에 적은 글·부호·순위
  function setLong(k, v) {
    const lk = longKey(), o = (S.longs[lk] = S.longs[lk] || {});
    if (v === '' || v == null) delete o[k]; else o[k] = v;
    if (!Object.keys(o).length) delete S.longs[lk];
    persist();
  }
  const SYMS = ['', '>', '≥', '=', '≤', '<'], INV = { '': '', '>': '<', '<': '>', '≥': '≤', '≤': '≥', '=': '=' };
  const symFirst = () => ui.items.length === 2 && cid(ui.items[0]) <= cid(ui.items[1]);   // 저장은 정렬 순서 기준 → 단지 순서를 바꾸면 부호도 같이 뒤집혀 보임
  const symGet = (rid) => { const v = LG()['sym_' + rid] || ''; return symFirst() ? v : (INV[v] || ''); };
  const symSet = (rid, s2) => setLong('sym_' + rid, symFirst() ? s2 : INV[s2]);
  const nameOf = (id) => { const c = ui.items.find(v => cid(v) === id); return c ? c.name : ''; };
  function rankGet(key) {                                             // {o:[단지 id 순서], r:[사이 부호], set:저장된 값인지}
    const ids = ui.items.map(cid); let v = null;
    try { v = JSON.parse(LG()[key] || 'null'); } catch (e) { v = null; }
    if (v && Array.isArray(v.o) && v.o.length === ids.length && ids.every(i => v.o.includes(i)) && Array.isArray(v.r) && v.r.length === ids.length - 1) return { o: v.o, r: v.r, set: true };
    return { o: ids, r: ids.slice(1).map(() => '>'), set: false };
  }
  const rankSave = (key, v) => setLong(key, JSON.stringify({ o: v.o, r: v.r }));
  const rankText = (key) => { if (ui.items.length < 2) return ''; const v = rankGet(key); return v.set ? v.o.map(nameOf).reduce((t, nm, i) => t + (i ? ` ${v.r[i - 1]} ` : '') + nm, '') : ''; };
  /** 줄마다 고른 부호를 세어 판단 ①②의 "A > B" 초안을 만듦 (단지 2개일 때) */
  function verdictDraft(i) {
    const f = form(), p = (f.panel && f.panel[i - 1]) || DEF_PANEL[i - 1];
    if (ui.items.length !== 2) return;
    const rows = f.rows.filter(r => r.group && r.group === p.grp);
    if (!rows.length) return U.toast(`"${p.grp}" 묶음에 속한 줄이 없습니다. (양식 편집에서 묶음 이름을 확인하세요)`);
    let a = 0, b = 0, eq = 0;
    rows.forEach(r => { const g = symGet(r.id); if (g === '>' || g === '≥') a++; else if (g === '<' || g === '≤') b++; else if (g === '=') eq++; });
    if (!a && !b && !eq) return U.toast('먼저 줄마다 가운데 부호를 눌러 골라 주세요.');
    const [c0, c1] = ui.items.map(cid);
    rankSave('rk_v' + i, { o: a >= b ? [c0, c1] : [c1, c0], r: [a === b ? '=' : '>'] });
  }

  /* ═════════ 위치·자동 값 ═════════ */
  async function posOf(c) {
    const id = cid(c);
    if (posCache.has(id)) return posCache.get(id);
    if (!KMap.ready()) return null;
    try { await KMap.load(); const p = await KMap.geocode(c); if (p) posCache.set(id, p); return p || null; } catch (e) { return null; }
  }
  async function refPos(r0) {
    const r = r0 || curRef();
    if (r.id === 'custom') return cust.pos;
    if (r.lat != null) return { lat: r.lat, lng: r.lng };
    if (refMemo.has(r.id)) return refMemo.get(r.id);
    if (!KMap.ready()) return null;
    try {
      await KMap.load();
      const Sv = kakao.maps.services;
      const p = await new Promise(res => new Sv.Places().keywordSearch(r.q, (l, st) => res(st === Sv.Status.OK && l.length ? { lat: +l[0].y, lng: +l[0].x } : null)));
      if (p) refMemo.set(r.id, p);
      return p;
    } catch (e) { return null; }
  }
  function supplyText(c) {
    const sp = Store.get('apt.supply.v1', null), rows = sp && Array.isArray(sp.rows) ? sp.rows : [];
    if (!rows.length) return '';
    const city = String(c.sgg || '').split(/\s+/)[0], sido2 = String(c.sido || '').slice(0, 2), now = new Date(), a = now.getFullYear() * 12 + now.getMonth(), b = a + 12;
    let hh = 0, n = 0;
    for (const r of rows) {
      if (!r.ym || !r.hh || !String(r.sgg || '').startsWith(city) || (r.sido && sido2 && !String(r.sido).startsWith(sido2) && !(typeof RegFix !== 'undefined' && RegFix.sameSido(r.sido, c.sido, r.sgg)))) continue;
      const [y, m] = String(r.ym).split('-').map(Number), t = y * 12 + (m || 1) - 1;
      if (t < a || t > b) continue;
      hh += +r.hh; n++;
    }
    return `${city} 향후 12개월 ${hh.toLocaleString()}세대 (${n}단지)`;
  }
  function autoOf(c) {
    const id = cid(c);
    if (autos.has(id)) return autos.get(id);
    const p = (async () => {
      let loc = null, idx = null, kp = null;
      if (KMap.ready()) { try { loc = await Loc.auto(c); } catch (e) { loc = null; } }
      try { [idx, kp] = await Promise.all([Data.index(c.code), Data.kapt(c.code)]); } catch (e) { /* 자료 없음 */ }
      const k = kp && kp.m ? kp.m[c.key] : null;
      const tr = (typeof Tracking !== 'undefined' && Tracking.all ? Tracking.all() : []).filter(t => t.code === c.code && t.key === c.key).sort((a, b) => Math.abs((a.g || 0) - c.g) - Math.abs((b.g || 0) - c.g));
      const t = tr[0] && Math.abs((tr[0].g || 0) - c.g) < 2 ? tr[0] : null;
      let st = null;                                                  // 전고점·전고점 대비 (비교평가 · 지방 양식) — 매매 실거래, 직거래 빼고
      try { const y = new Date().getFullYear(), tr2 = await Data.complexTrades(c.code, c.key, c.g, 2020, y); st = Data.stats(tr2.sale, tr2.rent, true); } catch (e) { st = null; }
      const out = { loc, st, by: (idx && idx.c && idx.c[c.key]) || (t && +t.buildYear) || null, hh: k ? k[0] : (t && +t.households) || null, struct: (k && k[3]) || (t && t.structure) || '', rooms: t && t.rooms ? `${t.rooms}/${t.baths || '-'}` : '', supply: supplyText(c) };
      if (KMap.ready() && !loc) autos.delete(id);                     // 카카오 값 실패 → 다음에 다시 시도
      return out;
    })();
    autos.set(id, p);
    return p;
  }
  async function buildCtx() {
    const rp = await refPos(), items = ui.items.slice();
    const list = await Promise.all(items.map(c => autoOf(c).catch(() => null)));
    const poss = await Promise.all(items.map(c => posOf(c)));
    const x = { rp, refName: curRef().name, km: {}, a: {}, pos: {} };
    items.forEach((c, i) => { const id = cid(c); x.a[id] = list[i]; x.pos[id] = poss[i]; x.km[id] = rp && poss[i] && trSupported(c) ? KMap.km(poss[i], rp) : null; });   // 서울·경기·인천 밖 단지는 직접 입력
    return x;
  }
  const emptyCtx = () => ({ rp: null, refName: curRef().name, km: {}, a: {}, pos: {}, loading: true });
  const routeUrl = (c, x, to) => { const p = x.pos[cid(c)], t = to || (x.rp ? { name: x.refName, lat: x.rp.lat, lng: x.rp.lng } : null); return p && t ? `https://map.kakao.com/link/from/${encodeURIComponent(c.name)},${p.lat},${p.lng}/to/${encodeURIComponent(t.name)},${t.lat},${t.lng}` : null; };
  const specOf = (c, x) => {                                          // "24평(복 3/1)"
    const a = x.a[cid(c)] || {}, st = /복도/.test(a.struct || '') ? '복' : /계단/.test(a.struct || '') ? '계' : '';
    const inner = [st, a.rooms && a.rooms !== '-' ? a.rooms : ''].filter(Boolean).join(' ');
    return `${CONFIG.toPyeong(c.g)}평${inner ? `(${inner})` : ''}`;
  };
  const calloutText = (row, c, x) => (row.type === 'auto' && row.src === 'env1' && !valOf(cid(c), row.id) ? (envShort(x.a[cid(c)], c, row.id) || '') : cellText(row, c, x));      // 투자사례 지도 말풍선: 환경은 짧게
  const cellText = (row, c, x) => {                                   // 화면·PPT 공통 글자
    const id = cid(c), ov = valOf(id, row.id);
    if (row.type === 'input' || row.type === 'choice' || row.type === 'text') {
      const k = row.km && x.km[id] != null ? `${x.km[id].toFixed(1)}km` : '';
      return row.km ? (ov && k ? `${ov} / ${k}` : (ov || k)) : (ov || '');
    }
    if (row.type === 'rank' || row.type === 'long') return '';
    if (row.type === 'trn') return trLines(c).join('\n');         // 자동 계산 값은 넣지 않음 — 직접 적은 값만
    if (ov) return ov;
    const src = AUTO[row.src];
    return src ? src.get(x.a[id], c, x, row) : '';
  };

  /* ═════════ 대중교통 (서울·경기·인천 단지: 강남역까지 자동 계산 · 임시값) ═════════
     · 계산 값은 transit.js 의 메모리에만 있습니다. 저장·동기화·PPT 에 넣지 않습니다.
     · 직접 적은 값(tr_manual_<역>)과 내 메모(tr_memo)만 단지 값으로 저장됩니다.
     · 서울·경기·인천 밖 단지와 지도 아래에서 체크한 다른 역은 직접 입력 + 길찾기 링크만 있습니다 (호출 없음).
     · 옵션·역 체크 상태는 열 때마다 꺼진 채로 시작합니다. (저장하지 않음) */
  const GN = { id: 'gangnam', nm: '강남역' };
  const STN = [['cityhall', '시청'], ['yeouido', '여의도'], ['gudi', '구디'], ['gadi', '가디'], ['dmc', 'DMC'], ['pangyo', '판교'], ['magok', '마곡나루']].map(a => ({ id: a[0], nm: a[1] }));
  const trKey = (c) => `${c.code}|${c.key}`;
  const trSupported = (c) => /^(11|41|28)/.test(String(c.code || ''));
  const trUi = { opt: false, env: false, sub: false, manual: false, memo: false };
  const trSt = new Set();                                             // 지도 아래에서 체크한 다른 역
  const trPending = new Set();
  let trPeeked = false;
  const trText = (id, st) => {                                        // "40분(환승 1회)" · "40분" · "환승 1회" · (읽지 못한 예전 글)
    const mn = valOf(id, 'tr_min_' + st.id), tf = valOf(id, 'tr_tf_' + st.id), old = valOf(id, 'tr_manual_' + st.id);
    const hasMn = mn != null && mn !== '', hasTf = tf != null && tf !== '';
    if (hasMn || hasTf) return (hasMn ? `${mn}분` : '') + (hasTf ? (hasMn ? `(환승 ${tf}회)` : `환승 ${tf}회`) : '');
    return old || '';
  };
  const trLines = (c) => { const id = cid(c), out = []; [GN, ...STN].forEach((st) => { const v = trText(id, st); if (v) out.push(`${st.nm} ${v}`); }); return out; };
  const needTr = () => needTransit().then(() => { Transit.setOnChange(() => { try { redraw(); } catch (e) { /* 화면 갱신 실패는 무시 */ } }); });
  const stPoint = (id) => { const r = REFS.find(v => v.id === id); return r && r.lat != null ? { lat: r.lat, lng: r.lng } : (refMemo.get(id) || null); };
  async function runTransit(list) {
    if (!list.length) return;
    try { await needTr(); } catch (e) { return U.toast(e.message); }
    const x = await buildCtx();                                       // 단지가 바뀌었을 수 있어 위치를 새로 읽음
    if (!x.rp) return U.toast('강남역 위치를 아직 찾지 못했습니다. 카카오맵이 연결된 뒤 다시 눌러 주세요.');
    for (const c of list) { if (trSupported(c)) await Transit.calc(c, x.pos[cid(c)], x.rp, { force: true }); }
  }
  async function autoTransit(x) {
    if (!trPending.size) return;
    if (!x.rp) return;                                                // 위치를 아직 못 찾음 → 다음에 다시 시도
    const need = ui.items.filter(c => trPending.has(trKey(c)));
    need.forEach(c => trPending.delete(trKey(c)));
    if (!need.length) return;
    try { await needTr(); } catch (e) { return U.toast(e.message); }
    for (const c of need) { if (trSupported(c)) await Transit.calc(c, x.pos[cid(c)], x.rp); }
  }
  const narrow = () => ui.items.length >= 3;                          // 3~4개: 칸이 좁아서 글자·입력칸을 줄임
  const trn = () => `display:flex;align-items:center;gap:${narrow() ? 2 : 4}px;flex-wrap:nowrap;margin:2px 0;font-weight:700;white-space:nowrap;font-size:${narrow() ? 12 : 14}px`;
  const trname = () => `display:inline-block;min-width:${narrow() ? 3.7 : 4.4}em;text-align:left`;
  const fmtT = (sm) => `${sm.min}분(환승 ${sm.tr == null ? '?' : sm.tr}회)`;
  const numIn = (key, id, w, ph) => `<input class="c2-in" inputmode="numeric" maxlength="3" style="width:${w};min-width:0;padding:2px 1px;text-align:center;font:inherit;font-weight:700" data-v="${key}" data-cid="${esc(id)}" value="${esc(valOf(id, key) || '')}" placeholder="${ph}">`;
  /** 직접 입력 한 줄: 역이름 [분]분(환승 [ ]회) 🔗 */
  function manLine(c, x, st) {
    const id = cid(c), pt = st.id === 'gangnam' ? null : stPoint(st.id), icon = ui.items.length >= 3;
    const url = st.id === 'gangnam' || pt ? routeUrl(c, x, pt ? { name: st.nm, lat: pt.lat, lng: pt.lng } : null) : null;
    const btn = url ? `<a class="btn mini" style="padding:1px ${icon ? 3 : 6}px;margin-left:auto" target="_blank" rel="noopener" href="${url}" title="카카오맵 길찾기">${icon ? '🔗' : '🔗 길찾기'}</a>` : '<small>(위치 확인 중)</small>';
    const old = valOf(id, 'tr_manual_' + st.id);
    return `<div style="${trn()}"><span style="${trname()}">${esc(st.nm)}</span>${numIn('tr_min_' + st.id, id, narrow() ? '2.3em' : '2.9em', '00')}<span>분(환승</span>${numIn('tr_tf_' + st.id, id, narrow() ? '1.6em' : '1.9em', '0')}<span>회)</span>${btn}</div>${old ? `<div style="margin:0 0 2px;white-space:normal"><small>이전 메모: ${esc(old)} <button class="mini" data-trold="${st.id}" data-cid="${esc(id)}" title="이전 메모 지우기">✕</button></small></div>` : ''}`;
  }
  /** 단지 하나의 교통 칸: 강남역 자동 값 + (필요하면) 직접 입력 + 체크한 다른 역 */
  function trCell(c, x) {
    const id = cid(c), ready = typeof Transit !== 'undefined', res = ready ? Transit.get(c) : null, ok = !!res && res.st === 'ok', k = esc(trKey(c));
    const redo = `<button class="mini" style="padding:1px 3px;margin-left:auto" data-trcalc="${k}" title="다시 계산">🔄</button>`, nm = `<span style="${trname()}">강남역</span>`;
    const out = []; let forceManual = false;
    if (!trSupported(c)) forceManual = true;
    else if (!res) out.push(`<div style="${trn()}">${nm}<button class="mini" data-trcalc="${k}" title="카카오 대중교통 길찾기로 계산합니다">🔄 계산</button></div>`);
    else if (res.st === 'loading') out.push(`<div style="${trn()}">${nm}<span>계산 중…</span></div>`);
    else if (ok) out.push(`<div style="${trn()}">${nm}<span>${esc(fmtT(res.best))}</span>${redo}</div>`);
    else if (res.st === 'none') { out.push(`<div style="${trn()}">${nm}<small>경로를 찾지 못했습니다.</small>${redo}</div>`); forceManual = true; }
    else { out.push(`<div style="${trn()}">${nm}<small class="red" style="white-space:normal">${esc(res.msg || '계산하지 못했습니다.')}</small>${redo}</div>`); forceManual = true; }
    if (trUi.env && ok) out.push(`<div style="margin:2px 0"><small>환승 수단: ${esc(res.best.parts.join(' → ') || '-')}</small></div>`);
    if (trUi.sub && ok) out.push(`<div style="margin:2px 0"><small>${res.sub ? `지하철만 이용 시: ${esc(fmtT(res.sub))}` : '지하철만 이용하는 경로는 없습니다.'}</small></div>`);
    if (trUi.manual || forceManual) out.push(manLine(c, x, GN));
    STN.forEach((st) => { if (trSt.has(st.id)) out.push(manLine(c, x, st)); });
    if (trUi.memo) out.push(`<div><input class="c2-in" style="width:min(100%,240px)" data-v="tr_memo" data-cid="${esc(id)}" value="${esc(valOf(id, 'tr_memo') || '')}" placeholder="내 메모"></div>`);
    return out.join('');
  }
  /** 투자사례(순위 줄 위): 단지별로 한 줄씩 */
  function transitHtml(x) {
    if (!ui.items.length) return '';
    return `<div class="c2-tr" style="margin:0 0 8px;text-align:left">${ui.items.map((c, i) => `<div style="margin:4px 0;display:flex;gap:6px;align-items:flex-start"><span class="c2-chip"><b style="background:${col(i)}">${i + 1}</b>${esc(c.name)}</span><div>${trCell(c, x)}</div></div>`).join('')}</div>`;
  }
  /** 지도 아래: 전체 계산 · 옵션 · 호출 수 · 다른 역 체크박스 */
  function drawTrBar() {
    const el = $('c2Tr'); if (!el) return;
    if (!ui.items.length || !form().rows.some(r => r.type === 'trn' || r.transit)) { el.innerHTML = ''; return; }
    const ready = typeof Transit !== 'undefined';
    if (!ready && !trPeeked) { trPeeked = true; needTr().then(() => Transit.peek()).then(() => drawTrBar()).catch(() => { /* 호출 수는 못 읽어도 계속 */ }); }
    const u = ready ? Transit.usage() : null, cap = ready ? Transit.CAP : 900, warn = ready ? Transit.WARN : 800;
    const flag = (k, t) => `<label class="inline"><input type="checkbox" data-trflag="${k}" ${trUi[k] ? 'checked' : ''}> ${t}</label>`;
    const opt = trUi.opt ? `<div style="margin:4px 0">${flag('env', '환승 수단 보기')} ${flag('sub', '지하철만 이용 시 보기')} ${flag('manual', '직접 입력 · 길찾기')} ${flag('memo', '내 메모')}</div>` : '';
    const stn = STN.map(st => `<label class="inline"><input type="checkbox" data-trst="${st.id}" ${trSt.has(st.id) ? 'checked' : ''}> ${st.nm}</label>`).join(' ');
    el.innerHTML = `<div style="margin:8px 0;padding:8px 10px;border:1px solid #ccc;border-radius:6px;text-align:left">
      <div><b>🚇 대중교통(강남역)</b> <button class="mini" data-trall="1">🔄 전체 계산</button> <button class="mini${trUi.opt ? ' on' : ''}" data-tropt="1">⚙ 옵션</button>
        <small>오늘 호출 ${u ? u.n : '—'} / ${cap}건${u ? ` (${u.where === 'cloud' ? 'Google 로그인 기준' : '이 기기 기준'})` : ''}${u && u.n >= warn ? ' ⚠ 곧 하루 한도입니다' : ''}</small></div>
      <div><small>자동 계산한 임시값 — 저장·PPT 에 들어가지 않습니다 (서울·경기·인천 단지만)</small></div>${opt}
      <div style="margin-top:4px"><small>다른 역 (직접 입력):</small> ${stn}</div></div>`;
  }

  /* ═════════ 화면 뼈대 ═════════ */
  function frame() {
    root.innerHTML = `
    <section class="panel c2-bar"><div class="c2-forms" id="c2Forms"></div><span class="grow"></span><span class="c2-saved" id="c2Saved">✓ 자동 저장</span>
      <button id="c2EditBtn">✎ 양식 편집</button><label class="inline c2-proc" title="PPT 맨 앞에 비교평가 3단계 설명 슬라이드를 한 장 넣습니다"><input type="checkbox" id="c2Proc" ${ui.proc ? 'checked' : ''}> 프로세스 설명 슬라이드 포함</label><button class="primary" id="c2Ppt">📊 PPT 다운로드</button></section>
    <section class="panel c2-editor" id="c2Editor" hidden></section>
    <section class="panel filters c2-pick">
      <label class="findlab">🔎 단지 검색 <input type="search" id="c2Nat" placeholder="단지 이름이나 별칭 (고르면 칸이 추가됩니다, 1~4개)" autocomplete="off"></label>
      <span class="c2-fixref">기준점: <b>강남역</b> (고정)</span><select id="c2Ref" hidden></select><button id="c2PickRef" hidden></button>
      <span class="grow"></span>
      <label>저장한 세트 <select id="c2Sets"></select></label>
      <button id="c2SaveSet">💾 저장</button><button id="c2LoadSet">📂 불러오기</button><button id="c2DelSet" class="danger">삭제</button>
    </section>
    <div class="c2-grid">
      <section class="panel c2-mapbox"><h3>지도 <small id="c2MapHint"></small></h3>
        <div class="c2-mapwrap"><div id="c2Map" class="c2-map"></div><div id="c2MapMsg" class="c2-mapmsg"></div></div>
        <div id="c2Legend" class="c2-legend"></div>
        <div class="c2-mapctl"><button id="c2ArrowAll">화살표 전체 끄기</button><button id="c2Measure" title="누른 뒤 출발할 단지나 지도 위 한 지점, 그다음 도착 지점을 누르면 거리 화살표">📏 거리재기</button><button id="c2ClrArrow">측정 지우기</button><button id="c2Fit">한눈에 보기</button></div>
        <div class="c2-mapctl"><label class="inline"><input type="checkbox" id="c2Names" ${ui.names ? 'checked' : ''}> 지도에 이름표 표시</label><label class="inline"><input type="checkbox" id="c2Sketch" ${ui.sketch ? 'checked' : ''}> 사진이 없으면 PPT 에 약도(점·화살표·거리) 넣기</label></div>
        <div id="c2Tr"></div>
        <div id="c2Cap"></div></section>
      <section class="panel c2-tbox"><div id="c2Title"></div><div class="tablewrap"><table id="c2Table" class="cmp c2-table"></table></div><div id="c2Extra"></div>
        <p class="hint">✎ 자동 값을 고치면 📌 이 붙고, 📌 을 누르면 자동 값으로 돌아갑니다. 칸 오른쪽 ✔ 는 PPT 에 노란 체크로 들어갑니다. 거리는 강남역까지 직선거리입니다. 서울·경기·인천 단지는 대중교통 시간을 자동 계산한 임시값으로 보여 주며(새로고침하면 사라지고 PPT 에 들어가지 않음), 그 밖의 단지와 다른 역은 [🔗 길찾기]로 확인해 직접 적으세요. 투자사례는 단지가 2개면 가운데 큰 부호로, 3개 이상이면 칸 오른쪽 ✔ 로 더 나은 단지를 표시합니다.</p></section>
    </div>`;
    drawForms(); drawRefSelect(); drawSets(); drawCap();
    Finder.attach($('c2Nat'), (x) => { addItem(x); $('c2Nat').value = ''; });
  }
  const drawForms = () => {
    $('c2Forms').innerHTML = S.forms.map(f => `<button data-form="${esc(f.id)}" class="${f.id === ui.formId ? 'on' : ''}">${esc(f.name)}</button>`).join('') + '<button data-newform="1" title="새 양식 만들기">+ 새 양식</button>';
  };
  const drawRefSelect = () => {
    $('c2Ref').innerHTML = REFS.map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('') + (cust.pos ? '<option value="custom">지도에서 찍은 지점</option>' : '');
    $('c2Ref').value = ui.ref;
  };
  const drawSets = () => {
    $('c2Sets').innerHTML = S.sets.length ? S.sets.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('') : '<option value="">(저장한 세트 없음)</option>';
  };
  function drawCap() {
    const el = $('c2Cap'); if (!el) return;
    el.innerHTML = `<div class="c2-slot${img.map ? ' has' : ''}" id="c2Slot" tabindex="0" title="클릭한 뒤 Ctrl+V 로 붙여넣기 · 사진을 끌어 놓기 · 두 번 눌러 파일 고르기">` +
      (img.map ? `<img src="${img.map.data}" alt="지도 캡처"><button class="mini c2-x" data-delimg="1" title="사진 지우기">✕</button>`
        : '<div class="c2-ph"><b>PPT 용 지도 사진 칸</b><span>지도를 화면 캡처(Win+Shift+S)한 뒤 여기를 눌러 <kbd>Ctrl</kbd>+<kbd>V</kbd><br>(사진은 저장되지 않고 PPT 에만 들어갑니다)</span></div>') + '</div><input type="file" id="c2File" accept="image/*" hidden>';
  }

  /* ═════════ 표 ═════════ */
  const keepFocus = (fn) => {
    const a = document.activeElement, keep = a && root.contains(a) && (a.dataset.v != null || a.dataset.long != null) ? [a.dataset.v, a.dataset.long, a.dataset.cid, a.value, a.selectionStart] : null;
    fn();
    if (!keep) return;
    const sel = keep[1] != null ? `[data-long="${CSS.escape(keep[1])}"]` : `[data-v="${CSS.escape(keep[0])}"][data-cid="${CSS.escape(keep[2])}"]`;
    const el = root.querySelector(sel); if (el) { el.value = keep[3]; el.focus(); try { el.setSelectionRange(keep[4], keep[4]); } catch (e) { /* 무시 */ } }
  };
  /** 환경 칸: 종류마다 한 줄 (회색 = 0개) · ▸ 로 이름 펼침 · ✎ 로 줄마다 고침 */
  function envCell(row, c, x) {
    const id = cid(c);
    return envGroups(x.a[id]).map(({ k, nm, g }) => {
      const key = `${row.id}.${k}`, pin = valOf(id, key), n = g.list.length, tk = `${id}|${key}`, open = envOpen.has(tk);
      if (pin) return `<div class="c2-ev"><textarea class="c2-in c2-tx" rows="${Math.min(8, Math.max(2, String(pin).split('\n').length))}" data-v="${esc(key)}" data-cid="${esc(id)}">${esc(pin)}</textarea><button class="c2-pin" data-unpin="${esc(key)}" data-cid="${esc(id)}" title="📌 직접 고친 값입니다. 누르면 자동 값으로 되돌립니다">📌</button></div>`;
      const edit = `<button class="c2-pin off" data-edit="${esc(key)}" data-cid="${esc(id)}" data-auto="${esc(envBlock(nm, g))}" title="이 줄을 직접 고치고 📌 고정합니다">✎</button>`;
      if (!n) return `<div class="c2-ev-h zero"><span>${esc(nm)}(0개) 1km 안에 없음</span>${edit}</div>`;
      return `<div class="c2-ev-h"><span class="tg" data-envtog="${esc(tk)}" title="눌러서 이름·거리 ${open ? '접기' : '보기'}">${esc(nm)}(${n}개) ${open ? '▾' : '▸'}</span>${edit}</div>` +
        (open ? `<div class="c2-ev-l">${g.list.map(o => `· ${esc(o.name)} ${esc(Loc.meters(o.m))}`).join('<br>')}${g.capped ? '<br><small>(카카오가 보여주는 최대 45곳까지)</small>' : ''}</div>` : '');
    }).join('');
  }
  function cellHtml(row, c, x) {
    const id = cid(c), ov = valOf(id, row.id), ck = valOf(id, 'ck_' + row.id);
    const ckb = (form().layout === 'cases' && ui.items.length < 3) ? '' : `<button class="c2-ck${ck ? ' on' : ''}" data-ck="${esc(row.id)}" data-cid="${esc(id)}" title="체크(✔) — PPT 에 노란 체크로 들어갑니다">✔</button>`;
    if (row.type === 'trn') return `<div${ckb ? ' style="padding-right:18px"' : ''}>${trCell(c, x)}</div>${ckb}`;
    if (row.type === 'input' || row.type === 'choice' || row.type === 'text') {
      const url = row.route ? routeUrl(c, x) : null;
      const kt = row.km && x.km[id] != null ? ` <span class="c2-kmtag">/ ${x.km[id].toFixed(1)}km</span>` : '';
      const chips = row.type === 'choice' ? `<div class="c2-opts" style="justify-content:flex-start">${(row.opts && row.opts.length ? row.opts : DEF_OPTS).map(o => `<button class="mini${ov === o ? ' on' : ''}" data-pick="${esc(row.id)}" data-cid="${esc(id)}" data-val="${esc(o)}">${esc(o)}</button>`).join('')}</div>` : '';
      const fld = row.type === 'text' ? `<textarea class="c2-in c2-tx" rows="2" data-v="${esc(row.id)}" data-cid="${esc(id)}" placeholder="직접 입력 (Enter 로 줄바꿈)">${esc(ov || '')}</textarea>` : `<input class="c2-in" data-v="${esc(row.id)}" data-cid="${esc(id)}" value="${esc(ov || '')}" placeholder="직접 입력">`;
      return `${fld}${kt}${row.route ? (url ? ` <a class="btn mini" target="_blank" rel="noopener" href="${url}">🔗 길찾기</a>` : ' <small>(단지 위치를 찾으면 길찾기 버튼이 생깁니다)</small>') : ''}${ckb}${chips}`;
    }
    if (row.type === 'auto' && (row.src === 'dist' || row.src === 'dist2') && !trSupported(c)) {          // 서울·경기·인천 밖 단지: 직접 입력 + 길찾기
      const url = routeUrl(c, x);
      return `<input class="c2-in" style="width:min(100%,${ui.items.length >= 3 ? 120 : 200}px)" data-v="${esc(row.id)}" data-cid="${esc(id)}" value="${esc(ov || '')}" placeholder="직접 입력">${url ? ` <a class="btn mini" target="_blank" rel="noopener" href="${url}" title="카카오맵 길찾기">${ui.items.length >= 3 ? '🔗' : '🔗 길찾기'}</a>` : ' <small>(위치 확인 중)</small>'}${ckb}`;
    }
    if (row.type === 'auto' && row.src === 'env1' && !ov && envGroups(x.a[id])) return `<div${ckb ? ' style="padding-right:18px"' : ''}>${envCell(row, c, x)}</div>${ckb}`;
    const src = AUTO[row.src], auto = src ? src.get(x.a[id], c, x, row) : null, autoTxt = auto == null ? '' : auto;
    if (ov && row.src === 'env1') return `<div class="c2-ov" style="align-items:flex-start"><textarea class="c2-in c2-tx" style="flex:1 1 auto;min-width:0" rows="${Math.min(8, Math.max(2, String(ov).split('\n').length))}" data-v="${esc(row.id)}" data-cid="${esc(id)}">${esc(ov)}</textarea><button class="c2-pin" data-unpin="${esc(row.id)}" data-cid="${esc(id)}" title="📌 직접 고친 값입니다. 누르면 자동 값으로 되돌립니다">📌</button></div><small class="c2-auto">자동:\n${esc(autoTxt || '-')}</small>${ckb}`;
    if (ov) return `<div class="c2-ov"><input class="c2-in" data-v="${esc(row.id)}" data-cid="${esc(id)}" value="${esc(ov)}"><button class="c2-pin" data-unpin="${esc(row.id)}" data-cid="${esc(id)}" title="📌 직접 고친 값입니다. 누르면 자동 값으로 되돌립니다">📌</button></div><small class="c2-auto">자동: ${esc(autoTxt || '-')}</small>${ckb}`;
    const shown = !src ? '<small>(없는 자동 항목 — 양식 편집에서 바꾸세요)</small>' : auto == null ? `<small>${x.loading ? '불러오는 중…' : KMap.ready() ? '위치를 찾지 못했습니다' : '카카오 키를 넣으면 표시'}</small>` : `<span class="c2-t">${esc(auto)}</span>`;
    return `${shown}${auto != null ? ` <button class="c2-pin off" data-edit="${esc(row.id)}" data-cid="${esc(id)}" data-auto="${esc(autoTxt)}" title="값을 직접 고치고 📌 고정합니다">✎</button>` : ''}${ckb}`;
  }
  async function areasOf(c) {
    const k = `${c.code}|${c.key}`;
    if (!areaMemo.has(k)) areaMemo.set(k, Finder.areas(c.code, c.key).catch(() => ({ list: [] })));
    return areaMemo.get(k);
  }
  /** 순위 입력 줄: [① 단지 ◀▶] > [② 단지 ◀▶] = [③ 단지 ◀▶]  (부호를 누르면 > ≥ = 로 바뀜) */
  function rankHtml(key, withDist) {
    const n = ui.items.length;
    if (n < 2) return '<small>단지를 2개 이상 고르면 순위를 정할 수 있습니다.</small>';
    const v = rankGet(key);
    const chips = v.o.map((id, k) => {
      const i = ui.items.findIndex(c => cid(c) === id), c = ui.items[i];
      return (k ? `<button class="c2-rel" data-rkrel="${esc(key)}" data-i="${k - 1}" title="누를 때마다 > ≥ = 로 바뀝니다">${esc(v.r[k - 1])}</button>` : '') +
        `<span class="c2-chip"><b style="background:${col(i)}">${i + 1}</b>${esc(c.name)}<button class="mini" data-rkmv="${esc(key)}" data-i="${k}" data-d="-1" title="앞으로">◀</button><button class="mini" data-rkmv="${esc(key)}" data-i="${k}" data-d="1" title="뒤로">▶</button></span>`;
    }).join('');
    return `<div class="c2-rank${v.set ? '' : ' unset'}">${chips}${withDist ? `<button class="mini" data-rkdist="${esc(key)}" title="기준점에 가까운 순서로 줄 세우기">📏 가까운 순</button>` : ''}</div>${v.set ? '' : '<small class="c2-sub">아직 저장 전 — 순서나 부호를 한 번 누르면 저장됩니다</small>'}`;
  }
  /** 비교평가 양식: 표 아래 판단 3단계 */
  function panelHtml() {
    const f = form(), n = ui.items.length, lg = LG(), steps = f.panel && f.panel.length ? f.panel : DEF_PANEL;
    return `<div class="c2-panel"><h4>판단 (PPT 오른쪽 칸)</h4>${steps.map((p, i) => `<div class="c2-step${i ? ' g' : ''}"><div class="c2-sh">${esc(p.h).replace(/\n/g, '<br>')}</div>
      <textarea class="c2-ta" data-long="p${i + 1}" rows="3" placeholder="생각을 적으세요">${esc(lg['p' + (i + 1)] || '')}</textarea>
      ${p.v && n > 1 ? `<div class="c2-vd"><b class="red">${esc(p.v)}:</b>${rankHtml('rk_v' + (i + 1))}${n === 2 ? `<button data-vdraft="${i + 1}" title="위 표의 부호를 세어 정합니다 (고쳐 쓸 수 있음)">✨ 부호로 정하기</button>` : ''}</div>` : ''}</div>`).join('')}</div>`;
  }
  const extraHtml = () => (ui.items.length && form().layout === 'judge' ? panelHtml() : '');
  const defTitle = () => form().title || form().name;
  function titleHtml() {
    const f = form(), lg = LG(); if (!ui.items.length) return '';
    return `<div class="c2-titlebar"><label>슬라이드 제목 <input data-long="_title" value="${esc(lg._title || '')}" placeholder="${esc(defTitle())}"></label>${f.layout === 'cases' ? `<label>초록 띠 문구 <input data-long="_sub" value="${esc(lg._sub || '')}" placeholder="비슷한 가격, 과연 가치도 비슷했을까?"></label>` : ''}</div>`;
  }
  function tableHtml(x, areas) {
    const f = form(), items = ui.items, n = items.length;
    if (!n) return '<tbody><tr><td class="c2-empty">위 검색창에서 단지를 고르면 칸이 추가됩니다. (1~4개)</td></tr></tbody>';
    const judge = f.layout === 'judge', cases = f.layout === 'cases', sym = (judge || cases) && n === 2, hasGrp = judge && f.rows.some(r => r.group), cs = hasGrp ? 2 : 1;
    const ths = items.map((c, i) => `<th class="c2-h" style="background:${col(i)};color:#fff"><div class="c2-hn">${i + 1}. ${esc(c.name)}</div>
      <div class="c2-hs">${esc(specOf(c, x))}</div><div class="evhead"><select data-area="${i}">${((areas[i] && areas[i].list) || []).map(a => `<option value="${a.g}" ${a.g === c.g ? 'selected' : ''}>${a.g}㎡ (${CONFIG.toPyeong(a.g)}평)</option>`).join('') || `<option value="${c.g}">${c.g}㎡</option>`}</select>
      <button class="mini danger" data-rm="${i}" title="이 단지 빼기">✕</button></div><small>${esc(c.sgg)} ${esc(c.dong)}</small></th>`);
    const head = `<thead><tr><th class="l c2-corner" colspan="${cs}">${esc(f.name)}</th>${ths.map((t, i) => (i === 1 && sym ? '<th class="c2-symh"></th>' : '') + t).join('')}</tr></thead>`;
    const lg = LG(), lab = (r) => `<span class="rowlab">${esc(r.dyn ? String(r.label).replace(/^기준점/, x.refName) : r.label)}</span>`;
    const body = f.rows.map((r, ri) => {
      if (r.type === 'long') return `<tr class="c2-long"><td class="l" colspan="${cs}">${lab(r)}</td><td colspan="${n + (sym ? 1 : 0)}"><textarea class="c2-ta" data-long="${esc(r.id)}" rows="5" placeholder="직접 쓰거나 [자동 초안]을 누르세요">${esc(lg[r.id] || '')}</textarea>
          <div class="c2-tabtn"><button data-draft="${esc(r.id)}">✨ 자동 초안 (숫자로 계산한 문장)</button></div></td></tr>`;
      if (r.type === 'rank') return `<tr class="c2-rkrow"><td class="l" colspan="${cs}">${lab(r)}${r.sub ? `<small class="c2-sub">${esc(r.sub)}</small>` : ''}</td><td colspan="${n + (sym ? 1 : 0)}" class="c2-rkc">${r.transit ? transitHtml(x) : ''}${rankHtml('rk_' + r.id, true)}</td></tr>`;
      let lead;
      if (hasGrp) {
        if (!r.group) lead = `<td class="l c2-nogrp" colspan="2">${lab(r)}${r.sub ? `<small class="c2-sub">${esc(r.sub)}</small>` : ''}</td>`;
        else {
          lead = '';
          if (!(f.rows[ri - 1] && f.rows[ri - 1].group === r.group)) { let sp = 1; while (f.rows[ri + sp] && f.rows[ri + sp].group === r.group) sp++; lead = `<td class="c2-grp" rowspan="${sp}"><span>${esc(r.group)}</span></td>`; }
          lead += `<td class="l">${lab(r)}${r.sub ? `<small class="c2-sub">${esc(r.sub)}</small>` : ''}</td>`;
        }
      } else lead = `<td class="l">${lab(r)}${r.sub ? `<small class="c2-sub">${esc(r.sub)}</small>` : ''}</td>`;
      const winOf = (i) => {                                          // 투자사례: 2개 → 부호가 가리키는 쪽 / 3개 이상 → ✔ 한 단지에 초록 테두리
        if (!cases || n < 2 || r.type === 'long' || r.type === 'rank') return '';
        if (n === 2) { const sg = symGet(r.id); if (sg === '=') return 'eq'; const w = sg === '>' || sg === '≥' ? 0 : sg === '<' || sg === '≤' ? 1 : -1; return w === i ? 'win' : ''; }
        return valOf(cid(items[i]), 'ck_' + r.id) ? 'win' : '';
      };
      const cells = items.map((c, i) => { const w = winOf(i); return `<td class="c2-c" style="text-align:left${w ? `;outline:3px solid ${w === 'win' ? '#12a150' : '#999'};outline-offset:-3px` : ''}">${cellHtml(r, c, x)}</td>`; });
      return `<tr>${lead}${cells.map((t, i) => (i === 1 && sym ? `<td class="c2-sym"${cases ? ' style="min-width:96px;text-align:center"' : ''}><button data-sym="${esc(r.id)}"${cases ? ' style="font-size:44px;font-weight:800;line-height:1;padding:2px 14px"' : ''} title="누를 때마다 > ≥ = ≤ < 로 바뀝니다 (왼쪽 단지 기준)">${esc(symGet(r.id) || '·')}</button></td>` : '') + t).join('')}</tr>`;
    }).join('');
    const note = hasMid() ? `<tfoot><tr><td class="l" colspan="${cs + n + (sym ? 1 : 0)}" style="text-align:left"><small>${esc(MID_NOTE)}</small></td></tr></tfoot>` : '';
    return head + `<tbody>${body}</tbody>` + note;
  }
  let lastAreas = [];
  function renderParts(x, areas) {
    keepFocus(() => {
      $('c2Table').innerHTML = tableHtml(x, areas);
      drawTrBar();
      const ex = $('c2Extra'), tt = $('c2Title');
      if (ex) ex.innerHTML = extraHtml();
      if (tt) tt.innerHTML = titleHtml();
    });
  }
  async function paint() {
    const my = ++seq;
    renderParts(emptyCtx(), []);
    const areas = await Promise.all(ui.items.map(areasOf));
    const x = await buildCtx();
    if (my !== seq) return;
    lastCtx = x; lastAreas = areas;
    renderParts(x, areas);
    autoTransit(x);
  }
  const redraw = () => (lastCtx ? renderParts(lastCtx, lastAreas) : paint());   // 부호·순위처럼 계산 없이 화면만 다시 그릴 때

  /* ═════════ 단지 넣기·빼기 ═════════ */
  async function addItem(x) {
    if (locked()) return;
    if (ui.items.length >= MAX) return U.toast(`비교는 ${MAX}개까지입니다. 한 칸을 빼고 넣으세요.`);
    const ar = await Finder.areas(x.code, x.key).catch(() => ({ list: [] }));
    const g = +x.g || (ar.best ?? (ar.list[0] && ar.list[0].g) ?? 84);          // 다른 탭에서 평형을 정해 보내면 그 평형
    const item = { id: `${x.code}|${x.key}#${g}`, code: x.code, key: x.key, g, name: x.name, dong: x.dong, jibun: x.jibun, sido: x.sido, sgg: x.sgg };
    if (ui.items.some(c => cid(c) === item.id)) return U.toast('이미 넣은 단지입니다.');
    if (form().rows.some(r => r.transit || r.type === 'trn')) trPending.add(trKey(item));        // 새로 넣은 단지만 자동 계산 (새로고침·탭 이동·평형 바꿈에서는 부르지 않음)
    ui.items.push(item); saveUi(); evAuto(); paint(); renderMap();
  }
  function changeItems() { ui.arrowOff = (ui.arrowOff || []).filter(id => ui.items.some(c => cid(c) === id)); saveUi(); evAuto(); paint(); renderMap(); }

  /* ═════════ 자동 초안 ═════════ */
  function makeDraft(x) {
    const items = ui.items, out = [], f = form();
    const nm = (c) => `${items.indexOf(c) + 1}번 ${c.name}`;
    const withKm = items.filter(c => x.km[cid(c)] != null).sort((a, b) => x.km[cid(a)] - x.km[cid(b)]);
    if (withKm.length > 1) out.push(`${x.refName}까지 직선거리는 ${withKm.map(c => `${nm(c)} ${x.km[cid(c)].toFixed(1)}km`).join(' < ')} 순입니다.`);
    else if (withKm.length === 1) out.push(`${nm(withKm[0])}은(는) ${x.refName}까지 직선 ${x.km[cid(withKm[0])].toFixed(1)}km 입니다.`);
    const sub = items.map(c => { const s = x.a[cid(c)] && x.a[cid(c)].loc && x.a[cid(c)].loc.subway[0]; return s && s.m <= 500 ? `${nm(c)}(${s.name} ${Loc.meters(s.m)})` : null; }).filter(Boolean);
    if (sub.length) out.push(`역에서 500m 이내(역세권): ${sub.join(', ')}.`);
    const by = items.filter(c => x.a[cid(c)] && x.a[cid(c)].by).sort((a, b) => x.a[cid(b)].by - x.a[cid(a)].by);
    if (by.length > 1) out.push(`연식은 ${nm(by[0])}(${x.a[cid(by[0])].by}년)이 가장 새롭습니다.`);
    const hh = items.filter(c => x.a[cid(c)] && x.a[cid(c)].hh).sort((a, b) => x.a[cid(b)].hh - x.a[cid(a)].hh);
    if (hh.length > 1) out.push(`세대수는 ${nm(hh[0])}(${x.a[cid(hh[0])].hh.toLocaleString()}세대)이 가장 큽니다.`);
    const sc = items.map(c => [c, f.rows.filter(r => valOf(cid(c), 'ck_' + r.id)).length]).filter(v => v[1] > 0).sort((a, b) => b[1] - a[1]);
    if (sc.length) out.push(`✔ 표시가 가장 많은 단지: ${nm(sc[0][0])} (${sc[0][1]}개).`);
    return out.length ? out.join('\n') : '자동으로 만들 숫자가 아직 없습니다. 단지를 고르고 카카오맵이 연결되면 채워집니다.';
  }

  /* ═════════ 지도 ═════════ */
  const clearList = (l) => { l.forEach(o => o.remove()); l.length = 0; };
  const lerp = (a, b, t) => ({ lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t });
  const offIds = () => ui.arrowOff || [];
  /** 화면에서 a→b 선이 향하는 각도(도, 오른쪽 = 0). 지도 투영을 먼저 쓰고, 안 되면 메르카토르 계산 */
  function screenAngle(a, b) {
    try {
      const pr = kmap.getProjection(), pa = pr.containerPointFromCoords(KMap.LL(a)), pb = pr.containerPointFromCoords(KMap.LL(b));
      const dx = pb.x - pa.x, dy = pb.y - pa.y;
      if (isFinite(dx) && isFinite(dy) && Math.hypot(dx, dy) > 2) return Math.atan2(dy, dx) * 180 / Math.PI;
    } catch (e) { /* 아래 계산으로 */ }
    const my = (q) => Math.log(Math.tan(Math.PI / 4 + q.lat * Math.PI / 360));
    return Math.atan2(-(my(b) - my(a)), (b.lng - a.lng) * Math.PI / 180) * 180 / Math.PI;
  }
  /** 굵은 색 선 + 흰 테두리 + 직접 그린 화살촉 + 색 알약 거리 글자. shrink: 선이 도착점 몇 % 앞에서 끝날지 (기준점에서 화살촉이 뭉치지 않게) */
  function makeArrow(a, b, color, text, opt = {}) {
    const LLf = KMap.LL, e = lerp(a, b, opt.shrink == null ? 0.93 : opt.shrink), ang = screenAngle(a, e);
    const mkLine = (weight, col, op, z) => { const pl = new kakao.maps.Polyline({ path: [LLf(a), LLf(e)], strokeWeight: weight, strokeColor: col, strokeOpacity: op, strokeStyle: 'solid', zIndex: z }); pl.setMap(kmap); return pl; };
    const outline = mkLine(8, '#ffffff', 0.95, 2), line = mkLine(4.5, color, 1, 3);
    const ov = (pos, el, z) => { const o = new kakao.maps.CustomOverlay({ position: LLf(pos), content: el, xAnchor: 0.5, yAnchor: 0.5, zIndex: z }); o.setMap(kmap); return o; };
    const headEl = document.createElement('div'); headEl.className = 'c2-head';
    headEl.innerHTML = `<svg width="26" height="26" viewBox="-13 -13 26 26" style="transform:rotate(${ang}deg)"><path d="M12 0 L-8 -9 L-3 0 L-8 9 Z" fill="${color}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>`;
    const head = ov(e, headEl, 5);
    const pillEl = document.createElement('div'); pillEl.className = 'c2-pill'; pillEl.style.background = color; pillEl.textContent = text;
    const pp = lerp(a, e, opt.t == null ? 0.5 : opt.t), pill = ov(pp, pillEl, 6), untag = KMap.tag(kmap, { p: pp, el: pillEl });      // 거리 글자끼리·번호와 겹치지 않게
    return {
      remove() { untag(); outline.setMap(null); line.setMap(null); head.setMap(null); pill.setMap(null); },
      dim(on) { try { outline.setOptions({ strokeOpacity: on ? 0.2 : 0.95 }); line.setOptions({ strokeOpacity: on ? 0.25 : 1 }); } catch (err) { /* 옵션 변경 미지원이면 선은 그대로 */ } headEl.style.opacity = pillEl.style.opacity = on ? 0.25 : 1; },
    };
  }
  const highlight = (i) => autoArr.forEach(a => a.dim(i != null && a.i !== i));
  function hint() {
    const h = $('c2MapHint'); if (!h) return;
    h.textContent = pickRef ? '기준점으로 삼을 곳을 지도에서 한 번 누르세요'
      : measuring ? (mA ? '📏 시작점 지정됨 — 도착할 단지나 지도 위 한 지점을 누르세요' : '📏 거리재기: 출발할 단지나 지도 위 한 지점을 누르세요')
        : '마커를 누르면 그 단지 화살표가 꺼지고 켜집니다';
  }
  function drawLegend() {
    const el = $('c2Legend'); if (!el) return;
    const off = offIds();
    el.innerHTML = ui.items.length ? `<div class="c2-lgh">기준점: <b>${esc(curRef().name)}</b> <small>(직선거리 · 체크를 끄면 그 단지 화살표를 숨김)</small></div>` +
      ui.items.map((c, i) => { const p = posCache.get(cid(c)), d = p && curRp && trSupported(c) ? KMap.km(p, curRp) : null;
        return `<label class="c2-lg" data-i="${i}"><input type="checkbox" data-arrow="${i}" ${off.includes(cid(c)) ? '' : 'checked'}><b style="background:${col(i)}">${i + 1}</b><span class="c2-lgn">${esc(c.name)}</span><span class="c2-lgk">${!trSupported(c) ? '직접 입력' : d == null ? '-' : d.toFixed(1) + 'km'}</span></label>`; }).join('') : '';
    const btn = $('c2ArrowAll'); if (btn) btn.textContent = ui.items.some(c => !off.includes(cid(c))) ? '화살표 전체 끄기' : '화살표 전체 켜기';
  }
  /** 켜 둔 단지마다 기준점까지 화살표 (단지가 늘면 늘어나고, 빼면 줄어듦) */
  function drawArrows() {
    clearList(autoArr);
    if (kmap && curRp) {
      const off = offIds();
      ui.items.forEach((c, i) => {
        const p = posCache.get(cid(c)); if (!p || off.includes(cid(c)) || !trSupported(c)) return;
        const a = makeArrow(p, curRp, col(i), `${KMap.km(p, curRp).toFixed(1)}km`, { t: [0.34, 0.5, 0.66, 0.42][i] }); a.i = i; autoArr.push(a);
      });
    }
    mkList.forEach(m => { if (m.idx != null) m.el.classList.toggle('off', offIds().includes(cid(ui.items[m.idx]))); });
    drawLegend();
  }
  function toggleArrow(i, on) {
    const id = cid(ui.items[i]), off = new Set(offIds()), nowOn = on == null ? off.has(id) : on;
    if (nowOn) off.delete(id); else off.add(id);
    ui.arrowOff = [...off]; saveUi(); drawArrows();
  }
  function toggleAll() { const anyOn = ui.items.some(c => !offIds().includes(cid(c))); ui.arrowOff = anyOn ? ui.items.map(cid) : []; saveUi(); drawArrows(); }
  function clearMeasure() { clearList(measureObjs); mA = null; hint(); }
  function measurePoint(p) {
    if (!mA) {
      mA = p;
      const d = document.createElement('div'); d.className = 'c2-adot';
      const o = new kakao.maps.CustomOverlay({ position: KMap.LL(p), content: d, xAnchor: 0.5, yAnchor: 0.5, zIndex: 7 }); o.setMap(kmap);
      measureObjs.push({ remove: () => o.setMap(null) }); hint(); return;
    }
    measureObjs.push(makeArrow(mA, p, '#444444', `${KMap.km(mA, p).toFixed(1)}km`, { shrink: 1, t: 0.5 })); mA = null; hint();
  }
  function onMarker(i) {
    if (pickRef) return;
    const p = posCache.get(cid(ui.items[i])); if (!p) return;
    if (measuring) return measurePoint(p);
    toggleArrow(i);
  }
  async function renderMap(force) {
    const my = ++mapSeq, msg = $('c2MapMsg'), box = $('c2Map');
    if (!msg || !box) return;
    const say = (html) => { msg.innerHTML = html; msg.hidden = !html; };
    clearList(mkList); clearList(autoArr); clearList(measureObjs); mA = null; hint();
    if (!ui.items.length) { fitKey = ''; drawLegend(); say('단지를 고르면 지도에 표시됩니다.'); return; }
    if (!KMap.ready()) { drawLegend(); say(KMap.needKeyHtml); return; }
    say('지도를 불러오는 중…');
    let poss, rp;
    try { await KMap.load(); poss = await Promise.all(ui.items.map(posOf)); rp = await refPos(); } catch (e) { if (my === mapSeq) { drawLegend(); say(esc(e.message || String(e))); } return; }
    if (my !== mapSeq) return;
    const ok = poss.filter(Boolean);
    if (!ok.length) { drawLegend(); say('단지 위치를 찾지 못했습니다.'); return; }
    say('');
    curRp = rp;
    if (!kmap) {
      kmap = KMap.create(box, rp || ok[0], 7);
      kakao.maps.event.addListener(kmap, 'click', (ev) => {
        const p = { lat: ev.latLng.getLat(), lng: ev.latLng.getLng() };
        if (pickRef) { pickRef = false; $('c2PickRef').classList.remove('on'); cust.pos = p; ui.ref = 'custom'; saveUi(); drawRefSelect(); hint(); paint(); renderMap(true); return; }
        if (measuring) measurePoint(p);
      });
    }
    const tpl = tplForm(), aList = ui.names && tpl ? await Promise.all(ui.items.map(c => autoOf(c).catch(() => null))) : [];
    if (my !== mapSeq) return;
    const mk = (pos, html, cls, idx, onClick) => {
      const el = document.createElement('div'); el.className = 'c2-mk ' + (cls || ''); el.innerHTML = html;
      if (onClick) el.onclick = (e) => { e.stopPropagation(); onClick(); };
      if (idx != null) { el.onmouseenter = () => highlight(idx); el.onmouseleave = () => highlight(null); }
      const ov = new kakao.maps.CustomOverlay({ position: KMap.LL(pos), content: el, xAnchor: 0.5, yAnchor: 0.5, zIndex: 8, clickable: true });
      ov.setMap(kmap);
      const untag = KMap.tag(kmap, { p: pos, el, dot: el.querySelector('b'), lab: el.querySelector('span') || null, push: idx != null });
      return { el, idx, remove: () => { untag(); ov.setMap(null); } };
    };
    if (rp) mkList.push(mk(rp, `<b class="ref">★</b><span>${esc(curRef().name)}</span>`, 'refmk'));
    ui.items.forEach((c, i) => {
      const p = poss[i]; if (!p) return;
      const rev = rp && rp.lng >= p.lng;                               // 이름표는 화살표 반대쪽에
      mkList.push(mk(p, `<b style="background:${col(i)}">${i + 1}</b>${ui.names ? `<span class="${rev ? 'rev' : ''}${tpl ? ' tpl' : ''}"${tpl ? ` style="background:${col(i)}"` : ''}>${esc(tpl ? tplLabel(c, aList[i]) : c.name)}</span>` : ''}`, '', i, () => onMarker(i)));
    });
    kmap.relayout();
    const key = ui.items.map(cid).join(',') + '|' + ui.ref + (cust.pos && ui.ref === 'custom' ? cust.pos.lat + ',' + cust.pos.lng : '');
    if (force || key !== fitKey) { { const near2 = poss.filter((q, i) => q && trSupported(ui.items[i])); KMap.fit(kmap, [...(rp ? [rp] : []), ...(near2.length ? near2 : ok)]); } fitKey = key; }   // 단지·기준점이 바뀔 때만 한눈에 맞춤 (직접 움직인 화면은 그대로)
    drawArrows();
  }

  /* ═════════ 지도 사진 (붙여넣기·끌어놓기·파일) ═════════ */
  function fitImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), im = new Image();
      im.onload = () => {
        const k = Math.min(1, 1600 / im.naturalWidth), cv = document.createElement('canvas');
        cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
        const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(im, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url); res({ data: cv.toDataURL('image/png'), w: cv.width, h: cv.height });
      };
      im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('사진을 읽지 못했습니다.')); };
      im.src = url;
    });
  }
  async function putImage(file) {
    if (!file || !/^image\//.test(file.type || 'image/png')) return U.toast('사진 파일만 넣을 수 있습니다.');
    try { img.map = await fitImage(file); drawCap(); } catch (e) { U.toast(e.message || '사진을 넣지 못했습니다.'); }
  }

  /* ═════════ 양식 편집 ═════════ */
  function drawEditor() {
    const ed = $('c2Editor'); if (!ed) return;
    ed.hidden = !editing; $('c2EditBtn').classList.toggle('on', editing);
    if (!editing) return;
    const f = form(), lay = f.layout || '';
    const types = [['auto', '자동 값'], ['input', '직접 입력 (한 줄)'], ['text', '직접 입력 (여러 줄)'], ['choice', '선택 (상·중·하…)'], ['trn', '교통 (강남역 대중교통)']].concat(lay === 'cases' ? [['rank', '순위']] : lay === 'judge' ? [] : [['long', '긴 글']]);
    ed.innerHTML = `<h3>양식 편집 <small>줄 이름·종류를 고치면 바로 저장됩니다${lay === 'judge' ? ' · 비교평가 양식: 같은 "묶음 이름"이 이어지면 PPT 에서 한 칸으로 합쳐집니다' : lay === 'cases' ? ' · 투자사례 양식: "순위" 줄이 PPT 오른쪽 박스가 됩니다' : ''}</small></h3>
      <div class="filters"><label>양식 이름 <input id="c2FName" value="${esc(f.name)}"></label>
        <button data-ed="copyform">이 양식 복사</button><button data-ed="delform" class="danger">이 양식 삭제</button><button data-ed="restore" title="지워 버린 기본 양식(비교평가·투자사례)을 다시 추가합니다">기본 양식 다시 추가</button><span class="grow"></span><button data-ed="close" class="primary">닫기</button></div>
      <div class="c2-edrows">${f.rows.map((r, i) => {
        const tl = types.some(t => t[0] === r.type) ? types : types.concat([[r.type, r.type]]);
        return `<div class="c2-edrow" data-i="${i}">
        <button class="mini" data-ed="up" title="위로">▲</button><button class="mini" data-ed="down" title="아래로">▼</button>
        <input class="c2-edlab" data-edf="label" value="${esc(r.label)}" placeholder="줄 이름">
        <select data-edf="type">${tl.map(t => `<option value="${t[0]}" ${r.type === t[0] ? 'selected' : ''}>${t[1]}</option>`).join('')}</select>
        ${r.type === 'auto' ? `<select data-edf="src">${Object.keys(AUTO).filter(k => k !== 'elem' || r.src === 'elem').map(k => `<option value="${k}" ${r.src === k ? 'selected' : ''}>${esc(AUTO[k].name)}</option>`).join('')}</select>` : ''}
        ${lay === 'judge' ? `<input class="c2-edgrp" data-edf="group" value="${esc(r.group || '')}" placeholder="묶음 이름(선택)" title="같은 이름이 이어지면 PPT 에서 한 칸으로 합쳐집니다. 비우면 줄 이름이 넓게 들어갑니다.">` : ''}
        ${r.type === 'rank' ? `<input class="c2-edgrp" data-edf="sub" value="${esc(r.sub || '')}" placeholder="작은 글씨(선택)">` : ''}
        ${r.type === 'choice' ? `<input class="c2-edgrp" data-edf="opts" value="${esc((r.opts && r.opts.length ? r.opts : DEF_OPTS).join(', '))}" placeholder="보기를 쉼표로 구분">` : ''}
        ${r.type === 'input' || r.type === 'text' ? `<label class="inline"><input type="checkbox" data-edf="route" ${r.route ? 'checked' : ''}> 🔗 길찾기 버튼</label>` : ''}${r.type === 'input' ? `<label class="inline"><input type="checkbox" data-edf="km" ${r.km ? 'checked' : ''}> 거리(km) 자동 붙이기</label>` : ''}
        ${lay === 'cases' && (r.type === 'input' || r.type === 'text' || r.type === 'choice' || r.type === 'auto') ? `<label class="inline"><input type="checkbox" data-edf="callout" ${r.callout ? 'checked' : ''}> 지도 말풍선에 넣기</label>` : ''}
        ${lay === 'cases' && r.type === 'rank' ? `<label class="inline"><input type="checkbox" data-edf="gray" ${r.gray ? 'checked' : ''}> 회색 박스</label>` : ''}
        <button class="mini danger" data-ed="delrow" title="이 줄 삭제">✕</button></div>`; }).join('')}</div>
      ${lay === 'judge' ? `<div class="c2-edpanel"><b>판단 질문 (PPT 오른쪽 칸 제목)</b>${(f.panel && f.panel.length ? f.panel : DEF_PANEL).map((p, i) => `<textarea data-edp="${i}" rows="2">${esc(p.h)}</textarea>`).join('')}</div>` : ''}
      <div class="filters"><button data-ed="addrow">+ 줄 추가</button><span class="hint" style="margin:0">자동 값은 카카오맵·실거래·시세트래킹·공급지도 자료로 채워지고, 칸마다 ✎ 로 고칠 수 있습니다.</span></div>`;
  }
  function mutForm(fn) { if (locked()) return; fn(form()); persist(); drawForms(); drawEditor(); paint(); }
  function onEditorClick(e) {
    const b = e.target.closest('[data-ed]'); if (!b) return;
    const k = b.dataset.ed, row = b.closest('.c2-edrow'), i = row ? +row.dataset.i : -1;
    if (k === 'close') { editing = false; return drawEditor(); }
    if (k === 'restore') {
      if (locked()) return;
      let n2 = 0; NEW_FORMS().forEach(d => { if (!S.forms.some(f => f.id === d.id)) { S.forms.push(d); n2++; } if (!S.seeded.includes(d.id)) S.seeded.push(d.id); });
      persist(); drawForms(); return U.toast(n2 ? `기본 양식 ${n2}개를 다시 추가했습니다.` : '이미 모두 들어 있습니다.');
    }
    if (k === 'addrow') return mutForm(f => f.rows.splice(Math.max(0, f.rows.findIndex(r => r.type === 'long') < 0 ? f.rows.length : f.rows.findIndex(r => r.type === 'long')), 0, { id: newId('r'), label: '새 항목', type: f.layout === 'cases' ? 'rank' : 'input' }));
    if (k === 'up') return mutForm(f => { if (i > 0) [f.rows[i - 1], f.rows[i]] = [f.rows[i], f.rows[i - 1]]; });
    if (k === 'down') return mutForm(f => { if (i < f.rows.length - 1) [f.rows[i + 1], f.rows[i]] = [f.rows[i], f.rows[i + 1]]; });
    if (k === 'delrow') { if (!confirm(`"${form().rows[i].label}" 줄을 지울까요? (적어 둔 값은 남아 있어 줄을 다시 만들면 보이지 않습니다)`)) return; return mutForm(f => f.rows.splice(i, 1)); }
    if (k === 'copyform') { if (locked()) return; const f = form(), nf = { ...f, id: newId('f'), name: f.name + ' (복사)', rows: f.rows.map(r => ({ ...r, id: newId('r') })) }; if (f.panel) nf.panel = f.panel.map(p => ({ ...p })); S.forms.push(nf); ui.formId = nf.id; saveUi(); persist(); drawForms(); drawEditor(); paint(); return; }
    if (k === 'delform') {
      if (S.forms.length <= 1) return U.toast('양식은 하나 이상 있어야 합니다.');
      if (locked() || !confirm(`"${form().name}" 양식을 삭제할까요?`)) return;
      S.forms = S.forms.filter(f => f.id !== ui.formId); ui.formId = S.forms[0].id; saveUi(); persist(); drawForms(); drawEditor(); paint(); renderMap();
    }
  }
  function onEditorChange(e) {
    const t = e.target;
    if (t.id === 'c2FName') return mutForm(f => { f.name = t.value.trim() || f.name; });
    if (t.dataset.edp != null) { const pi = +t.dataset.edp; return mutForm(f => { f.panel = (f.panel && f.panel.length ? f.panel : DEF_PANEL).map(p => ({ ...p })); if (t.value.trim()) f.panel[pi].h = t.value.trim(); }); }
    const k = t.dataset.edf; if (!k) return;
    const i = +t.closest('.c2-edrow').dataset.i;
    mutForm(f => {
      const r = f.rows[i], flag = (key) => { if (t.checked) r[key] = 1; else delete r[key]; };
      if (k === 'label') r.label = t.value.trim() || r.label;
      else if (k === 'type') {
        r.type = t.value; if (r.type === 'auto' && !r.src) r.src = 'dist';
        if (r.type !== 'input' && r.type !== 'text') delete r.route;
        if (r.type !== 'input') delete r.km;
        if (r.type === 'choice' && !(r.opts && r.opts.length)) r.opts = DEF_OPTS.slice();
      }
      else if (k === 'src') r.src = t.value;
      else if (k === 'group' || k === 'sub') { if (t.value.trim()) r[k] = t.value.trim(); else delete r[k]; }
      else if (k === 'opts') { const o = t.value.split(',').map(v => v.trim()).filter(Boolean); r.opts = o.length ? o : DEF_OPTS.slice(); }
      else if (k === 'route' || k === 'km' || k === 'callout' || k === 'gray') flag(k);
    });
  }

  /* ═════════ 세트 (단지 목록 저장) ═════════ */
  function saveSet() {
    if (locked()) return;
    if (!ui.items.length) return U.toast('저장할 단지가 없습니다.');
    const name = (prompt('저장할 이름 (예: 수도권 앞마당 비교)', ui.items.map(c => c.name).join(' · ').slice(0, 30)) || '').trim();
    if (!name) return;
    const prev = S.sets.find(s => s.name === name), id = prev ? prev.id : newId('s');
    const set = { id, name, formId: ui.formId, ref: ui.ref === 'custom' ? 'gangnam' : ui.ref, items: ui.items.map(c => ({ ...c })) };
    if (prev) S.sets[S.sets.indexOf(prev)] = set; else S.sets.push(set);
    persist(); drawSets(); $('c2Sets').value = id; U.toast(`"${name}" 을(를) 저장했습니다. (단지 목록과 적은 글만 저장 — 지도 좌표는 저장하지 않습니다)`);
  }
  function loadSet() {
    const s = S.sets.find(v => v.id === $('c2Sets').value); if (!s) return U.toast('불러올 세트를 고르세요.');
    ui.items = (s.items || []).slice(0, MAX).map(c => ({ ...c, id: cid(c) }));
    if (S.forms.some(f => f.id === s.formId)) ui.formId = s.formId;
    ui.ref = 'gangnam';
    ui.arrowOff = []; saveUi(); drawForms(); drawRefSelect(); drawEditor(); paint(); renderMap();
  }
  function delSet() {
    const s = S.sets.find(v => v.id === $('c2Sets').value); if (!s || locked() || !confirm(`"${s.name}" 세트를 삭제할까요?`)) return;
    S.sets = S.sets.filter(v => v !== s); persist(); drawSets();
  }

  /* ═════════ PPT: 그림 양식 (비교평가 · 투자사례 · 프로세스) — 모두 PowerPoint 도형·글상자라 PPT 에서 고칠 수 있음 ═════════ */
  const NAVY = '1F2A5C', LBLUE = 'CFE0F5', LGRAY = 'F3F4F8', PRED = 'C00000', PF = 'Malgun Gothic';
  const pWIn = (t, pt) => [...String(t)].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 1.0 : 0.56) * pt / 72, 0);
  const pLines = (t, pt, w) => String(t || '').split('\n').reduce((n2, ln) => n2 + Math.max(1, Math.ceil(pWIn(ln, pt) / Math.max(0.3, w - 0.14))), 0);
  const ageOf = (a) => (a && a.by ? new Date().getFullYear() - a.by : null);                       // 연차 = 올해 - 입주(준공)년
  const tplLabel = (c, a) => { const p = [ageOf(a), a && a.hh].filter(v => v != null && v !== ''); return p.length ? `${c.name} (${p.join(', ')})` : c.name; };   // "이름 (연차, 세대수)"
  const yyLabel = (a) => { const p = []; if (a && a.by) p.push(`${String(a.by).slice(2)}년`); if (a && a.hh) p.push(`${a.hh}세대`); return p.length ? `(${p.join(' ')})` : ''; };   // "(99년 1017세대)"
  const pbox = (pptx, slide, o) => slide.addText(o.text == null ? '' : o.text, {
    x: o.x, y: o.y, w: o.w, h: o.h, shape: pptx.ShapeType.rect, fill: { color: o.fill }, line: { color: o.line || o.fill, width: o.line ? (o.lw || 1.25) : 0 },
    fontFace: PF, fontSize: o.fs || 12, bold: !!o.bold, color: o.color || '000000', align: o.align || 'center', valign: o.valign || 'middle', margin: o.margin == null ? 0.05 : o.margin });
  const pfoot = (pptx, slide, x) => {
    const base = `기준점: ${x.refName} (직선거리) · 자료: 카카오맵 · 국토교통부 실거래 · K-apt · 직접 입력 · ${new Date().toISOString().slice(0, 10).replace(/-/g, '.')} 작성`;
    if (hasMid()) slide.addText([{ text: MID_NOTE, options: { breakLine: true } }, { text: base }], { x: 0.25, y: 7.1, w: 12.8, h: 0.38, fontFace: PF, fontSize: 8, color: '595959', valign: 'bottom', margin: 0 });
    else slide.addText(base, { x: 0.25, y: 7.2, w: 12.8, h: 0.25, fontFace: PF, fontSize: 8, color: '595959' });
  };
  function phead(pptx, slide, t, fs) {
    slide.addShape(pptx.ShapeType.rect, { x: 0.3, y: 0.28, w: 0.07, h: fs > 24 ? 0.55 : 0.42, fill: { color: '000000' }, line: { color: '000000', width: 0 } });
    slide.addText(t, { x: 0.5, y: 0.2, w: 12.5, h: fs > 24 ? 0.7 : 0.58, fontFace: PF, fontSize: fs, bold: true, color: '000000', valign: 'middle', margin: 0 });
  }
  /** 지도 칸: 붙여넣은 사진 > 약도(점·화살표·거리) > 빈 칸. 돌려주는 값 = {mode, pts} */
  function mapArea(pptx, slide, x, MX, MY, MW, MH, opt = {}) {
    slide.addShape(pptx.ShapeType.rect, { x: MX, y: MY, w: MW, h: MH, fill: { color: 'FFFFFF' }, line: { color: opt.border || '000000', width: 1.5 } });
    const AX = MX + 0.05, AY = MY + 0.05, AW = MW - 0.1, AH = MH - 0.1;
    if (img.map) {
      const r = Math.min(AW / img.map.w, AH / img.map.h), iw = img.map.w * r, ih = img.map.h * r;
      slide.addImage({ data: img.map.data, x: AX + (AW - iw) / 2, y: AY + (AH - ih) / 2, w: iw, h: ih });
      return { mode: 'img', pts: [] };
    }
    if (ui.sketch && ui.items.some(c => x.pos[cid(c)])) return { mode: 'sketch', pts: sketch(pptx, slide, x, AX, AY, AW, AH, PF, opt) };
    slide.addShape(pptx.ShapeType.rect, { x: AX, y: AY, w: AW, h: AH, fill: { color: 'F7F7F7' }, line: { color: 'A6A6A6', width: 0.75, dashType: 'dash' } });
    slide.addText('지도 캡처를\n여기에 붙여넣기', { x: AX, y: AY, w: AW, h: AH, fontFace: PF, fontSize: 14, color: '7F7F7F', align: 'center', valign: 'middle' });
    return { mode: 'none', pts: [] };
  }
  /** 비교평가 표: [묶음][줄 이름][단지1][부호][단지2]… — 칸 사이를 띄운 도형 격자 */
  function judgeTable(pptx, slide, x, o) {
    const f = form(), items = ui.items, n = items.length, G = 0.05;
    const rows = f.rows.filter(r => r.type !== 'long' && r.type !== 'rank');
    if (!rows.length) return null;
    const hasGrp = rows.some(r => r.group), sym = !!o.sym && n === 2;
    const GW = hasGrp ? 0.5 : 0, LW = 1.05, SW = sym ? 0.55 : 0;
    const cols = (hasGrp ? 1 : 0) + 1 + n + (sym ? 1 : 0);
    const vw = (o.W - GW - LW - SW - G * (cols - 1)) / n, HH = 0.62, avail = o.H - HH - G * rows.length;
    const ckT = (r, c) => (valOf(cid(c), 'ck_' + r.id) ? '✔ ' : '');
    const need = (fs) => rows.map(r => Math.max(0.55, Math.max(pLines(r.label, fs + 1, r.group || !hasGrp ? LW : LW + GW + G), ...items.map(c => pLines(ckT(r, c) + (cellText(r, c, x) || ''), fs, vw))) * fs * 1.28 / 72 + 0.16));
    const groups = [];
    rows.forEach((r, i) => { if (!r.group) return; const g = groups[groups.length - 1]; if (g && g.name === r.group && g.to === i - 1) g.to = i; else groups.push({ name: r.group, from: i, to: i }); });
    const gneed = (g, sz) => [...g.name].length * sz * 1.22 / 72 + 0.12;
    const build = (fs2, gf) => {                                                                    // 줄 높이 + 묶음 이름(세로 글자)이 들어갈 높이 확보
      const h2 = need(fs2);
      groups.forEach(g => { let t = 0; for (let i = g.from; i <= g.to; i++) t += h2[i]; t += G * (g.to - g.from); const d = gneed(g, gf) - t; if (d > 0) h2[g.to] += d; });
      return h2;
    };
    let fs = 15, gfs = 13, hs = build(fs, gfs);
    while (hs.reduce((a, b) => a + b, 0) > avail && fs > 8) { fs -= 0.5; hs = build(fs, gfs); }
    while (hs.reduce((a, b) => a + b, 0) > avail && gfs > 9) { gfs -= 1; hs = build(fs, gfs); }
    const gh = (g) => { let t = 0; for (let i = g.from; i <= g.to; i++) t += hs[i]; return t + G * (g.to - g.from); };
    const tot = hs.reduce((a, b) => a + b, 0);
    if (tot < avail) { const k = Math.min(1.6, avail / tot); hs = hs.map(h => h * k); }             // 남는 높이는 줄마다 나눠 키움
    let cx = o.X; const colX = { v: [] };
    if (hasGrp) { colX.g = cx; cx += GW + G; }
    colX.l = cx; cx += LW + G;
    items.forEach((c, i) => { colX.v.push(cx); cx += vw + G; if (sym && i === 0) { colX.s = cx; cx += SW + G; } });
    items.forEach((c, i) => {                                                                       // 머리: 단지 이름 (단지 색)
      const hf = pLines(c.name, 14, vw) * 14 * 1.28 / 72 <= HH - 0.06 ? 14 : 11;
      pbox(pptx, slide, { x: colX.v[i], y: o.Y, w: vw, h: HH, fill: pcol(i), text: c.name, fs: hf, bold: true, color: 'FFFFFF' });
    });
    const ys = []; let y = o.Y + HH + G;
    rows.forEach((r, i) => { ys.push(y); y += hs[i] + G; });
    groups.forEach(g => pbox(pptx, slide, { x: colX.g, y: ys[g.from], w: GW, h: gh(g), fill: NAVY, text: [...g.name].join('\n'), fs: gfs, bold: true, color: 'FFFFFF', margin: 0.02 }));
    rows.forEach((r, i) => {
      if (r.group || !hasGrp) pbox(pptx, slide, { x: colX.l, y: ys[i], w: LW, h: hs[i], fill: LBLUE, line: NAVY, text: r.label, fs: fs + 1, bold: true, color: NAVY });
      else pbox(pptx, slide, { x: colX.g, y: ys[i], w: GW + G + LW, h: hs[i], fill: NAVY, text: r.label, fs: fs + 1, bold: true, color: 'FFFFFF' });
      items.forEach((c, k) => {
        const t = cellText(r, c, x) || '', runs = [];
        if (ckT(r, c)) runs.push({ text: '✔ ', options: { color: 'FFC000', bold: true, fontSize: fs + 2, fontFace: 'Segoe UI Symbol' } });
        runs.push({ text: t, options: { fontSize: fs, color: '111111' } });
        pbox(pptx, slide, { x: colX.v[k], y: ys[i], w: vw, h: hs[i], fill: LGRAY, line: NAVY, text: runs, fs, color: '111111' });
      });
      if (sym) { const sg = symGet(r.id); if (sg) slide.addText(sg, { x: colX.s, y: ys[i], w: SW, h: hs[i], fontFace: PF, fontSize: 28, bold: true, color: PRED, align: 'center', valign: 'middle', margin: 0 }); }
    });
    return { ys, hs };
  }
  /** 비교평가 오른쪽 판단 3단계: 남색 질문 칸 + 답변 칸(마지막 줄 빨간 "현재가치: A > B") */
  function judgePanel(pptx, slide, x, X, Y, W, H) {
    const f = form(), n = ui.items.length, lg = LG(), steps = f.panel && f.panel.length ? f.panel : DEF_PANEL;
    const body = steps.map((p, i) => { const v = p.v && n > 1 ? rankText('rk_v' + (i + 1)) : ''; return { t: (lg['p' + (i + 1)] || '').trim(), v: v ? `${p.v}: ${v}` : '' }; });
    const GI = 0.03, GO = 0.12;
    let fs = 14, hh, bh;
    const calc = () => {
      hh = steps.map(p => Math.max(0.6, pLines(p.h, fs + 4, W) * (fs + 4) * 1.3 / 72 + 0.2));
      bh = body.map(b => Math.max(0.85, (b.t ? pLines(b.t, fs, W) * fs * 1.3 / 72 : 0) + (b.v ? pLines(b.v, fs + 1, W) * (fs + 1) * 1.3 / 72 : 0) + 0.3));
      return hh.reduce((a, b) => a + b, 0) + bh.reduce((a, b) => a + b, 0) + GI * steps.length + GO * (steps.length - 1);
    };
    while (calc() > H && fs > 8) fs -= 0.5;
    const extra = Math.max(0, H - calc()) / steps.length;
    let y = Y;
    steps.forEach((p, i) => {
      pbox(pptx, slide, { x: X, y, w: W, h: hh[i], fill: NAVY, text: p.h, fs: fs + 4, bold: true, color: i === 0 ? 'FFFFFF' : 'FFC000' });
      y += hh[i] + GI;
      const b = body[i], h = bh[i] + extra, runs = [];
      if (b.t) runs.push({ text: b.t, options: { fontSize: fs, color: '111111', breakLine: !!b.v } });
      if (b.v) runs.push({ text: b.v, options: { fontSize: fs + 1, bold: true, color: PRED } });
      pbox(pptx, slide, { x: X, y, w: W, h, fill: LGRAY, line: NAVY, text: runs.length ? runs : '', fs, color: '111111' });
      y += h + GO;
    });
  }
  /** 비교평가: 1장 = 지도 + 표 / 2장 = 표(+부호) + 판단 */
  function slidesJudge(pptx, x) {
    const f = form(), lg = LG(), title = lg._title || f.title || f.name;
    const s1 = pptx.addSlide(); s1.background = { color: 'FFFFFF' }; phead(pptx, s1, title, 20);
    mapArea(pptx, s1, x, 0.3, 1.0, 6.0, 6.1, { tpl: true, border: 'BFBFBF' });
    judgeTable(pptx, s1, x, { X: 6.55, Y: 1.0, W: 6.5, H: 6.1, sym: false }); pfoot(pptx, s1, x);
    const s2 = pptx.addSlide(); s2.background = { color: 'FFFFFF' }; phead(pptx, s2, title, 20);
    judgeTable(pptx, s2, x, { X: 0.3, Y: 1.0, W: 6.6, H: 6.1, sym: true });
    judgePanel(pptx, s2, x, 7.1, 1.0, 5.95, 6.1); pfoot(pptx, s2, x);
  }
  /** 투자사례: 제목 + 초록 띠 + 지도(말풍선) + 오른쪽 순위 박스 */
  function slideCases(pptx, x) {
    const f = form(), items = ui.items, n = items.length, lg = LG(), s = pptx.addSlide(); s.background = { color: 'FFFFFF' };
    phead(pptx, s, lg._title || f.title || f.name, 28);
    pbox(pptx, s, { x: 0.25, y: 0.95, w: 12.83, h: 0.85, fill: '2DB52D', text: lg._sub || '비슷한 가격, 과연 가치도 비슷했을까?', fs: 30, bold: true, color: 'FFFFFF' });
    const MX = 0.25, MY = 2.0, MW = 7.7, MH = 5.1;
    const m = mapArea(pptx, s, x, MX, MY, MW, MH, { noNames: true });
    const co = f.rows.filter(r => r.callout && r.type !== 'rank' && r.type !== 'long');
    const k = n >= 4 ? 0.8 : 1, sz = { nm: 16 * k, yy: 12 * k, ln: 17 * k };
    const drow = f.rows.find(r => r.src === 'dist' || r.src === 'dist2'), dm = (c) => (drow && !trSupported(c) ? valOf(cid(c), drow.id) || '' : '');
    const cards = items.map((c, i) => {
      const a = x.a[cid(c)], km = x.km[cid(c)];
      const hasCk = n >= 3 && f.rows.some(r => valOf(cid(c), 'ck_' + r.id));
      const ln = [{ t: c.name, fs: sz.nm, b: 1, ck: hasCk }, { t: yyLabel(a), fs: sz.yy, b: 0 }, { t: km != null ? `${x.refName}까지 ${km.toFixed(1)}km` : (dm(c) ? `${x.refName}까지 ${dm(c)}` : ''), fs: sz.ln, b: 1 }, ...trLines(c).map(t => ({ t, fs: sz.ln, b: 1 })), ...co.map(r => ({ t: calloutText(r, c, x) || '', fs: sz.ln, b: 1 }))].filter(l => l.t);
      return { i, ln, w: Math.min(MW * 0.62, Math.max(2.0, ...ln.map(l => pWIn(l.t, l.fs) + 0.35))), h: ln.reduce((a2, l) => a2 + l.fs * 1.3 / 72, 0) + 0.22 };
    });
    const placed = [], ref = m.pts.find(q => q.ref);
    cards.forEach((cd, idx) => {
      const q = m.mode === 'sketch' ? m.pts.find(p => !p.ref && p.i === cd.i) : null;
      let X0, Y0;
      if (q) { X0 = q.x - cd.w / 2; Y0 = (!ref || q.y <= ref.y) ? q.y - cd.h - 0.2 : q.y + 0.22; }       // 약도: 점 가까이 (기준점 반대쪽)
      else { X0 = MX + 0.12; Y0 = MY + 0.12 + idx * (cd.h + 0.1); }                                   // 사진: 왼쪽에 쌓아 두고 PPT 에서 끌어 옮기기
      const clamp = () => { X0 = Math.min(Math.max(X0, MX + 0.05), MX + MW - cd.w - 0.05); Y0 = Math.min(Math.max(Y0, MY + 0.05), MY + MH - cd.h - 0.05); };
      clamp();
      for (let t = 0; t < 10 && placed.some(p => X0 < p.x + p.w && p.x < X0 + cd.w && Y0 < p.y + p.h && p.y < Y0 + cd.h); t++) { Y0 += 0.3; if (Y0 > MY + MH - cd.h - 0.05) { Y0 = MY + 0.05; X0 += 0.9; } clamp(); }
      placed.push({ x: X0, y: Y0, w: cd.w, h: cd.h });
      const runs = cd.ln.flatMap((l, li) => [...(l.ck ? [{ text: '✔ ', options: { fontSize: l.fs, bold: true, color: 'FFC000', fontFace: 'Segoe UI Symbol' } }] : []), { text: l.t, options: { fontSize: l.fs, bold: !!l.b, color: '000000', breakLine: li < cd.ln.length - 1 } }]);
      pbox(pptx, s, { x: X0, y: Y0, w: cd.w, h: cd.h, fill: 'FFFFFF', line: '000000', lw: 3, text: runs, fs: sz.ln });
    });
    const boxText = (r) => {                                          // 2개 → "A ＞ B" / 3개 이상 → "✔ 이름 · 이름"
      if (n < 2) return '';
      if (n === 2) { const sg = symGet(r.id); return sg ? `${items[0].name} ${sg} ${items[1].name}` : ''; }
      const nm = items.filter(c => valOf(cid(c), 'ck_' + r.id)).map(c => c.name);
      return nm.length ? `✔ ${nm.join(' · ')}` : '';
    };
    const rk = f.rows.filter(r => r.type === 'rank' || r.rk), RX = 8.15, RW = 4.95, gap = 0.1, bh = (MH - gap * Math.max(rk.length - 1, 0)) / Math.max(rk.length, 1);
    rk.forEach((r, i) => {
      const y = MY + i * (bh + gap), hh = bh * 0.5, txt = r.type === 'rank' ? rankText('rk_' + r.id) : boxText(r);
      const hfs = r.sub ? Math.min(22, (hh * 72 / 1.2 + 8) / 2) : Math.min(24, hh * 72 / 1.25);
      pbox(pptx, s, { x: RX, y, w: RW, h: hh, fill: r.gray ? 'D9D9D9' : 'D4E6B5', line: '000000', text: [{ text: r.label, options: { fontSize: hfs, bold: true, breakLine: !!r.sub } }, ...(r.sub ? [{ text: r.sub, options: { fontSize: Math.max(8, hfs - 8) } }] : [])], fs: hfs });
      let rf = 26; while (pWIn(txt, rf) > RW - 0.3 && rf > 10) rf -= 1;
      pbox(pptx, s, { x: RX, y: y + hh, w: RW, h: bh - hh, fill: 'FFFFFF', line: '000000', text: txt, fs: Math.min(rf, (bh - hh) * 72 / 1.3), bold: true });
    });
    pfoot(pptx, s, x);
  }
  /** 앞마당 비교평가: 검은 띠 제목 + 왼쪽 지도 + 오른쪽 [줄 이름][단지…] 도형 격자, ✔ 는 칸 모서리에 크게 */
  function slideFront(pptx, x) {
    const f = form(), items = ui.items, n = items.length, lg = LG(), s = pptx.addSlide(); s.background = { color: 'FFFFFF' };
    s.addShape(pptx.ShapeType.rect, { x: 0, y: 0.1, w: 13.333, h: 0.78, fill: { color: '000000' }, line: { color: '000000', width: 0 } });
    s.addText(`★ ${lg._title || f.title || f.name} ★`, { x: 0.3, y: 0.1, w: 12.7, h: 0.78, fontFace: PF, fontSize: 34, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' });
    const flat = f.rows.filter(r => r.type !== 'rank'), G = 0.06, TX = 5.25, LW = 0.9, VX = TX + LW + G, R = 13.2, vw = (R - VX - G * (n - 1)) / n, Y0 = 1.0, HH = 0.8, YEND = 7.12;
    const ckT = (r, c) => (valOf(cid(c), 'ck_' + r.id) ? '✔ ' : ''), txt = (r, c) => cellText(r, c, x) || '';
    const lw = R - VX, avail = YEND - (Y0 + HH + G) - G * Math.max(flat.length - 1, 0);
    const need = (fs) => flat.map(r => r.type === 'long'
      ? Math.max(1.3, pLines((lg[r.id] || '').trim(), Math.min(fs, 20), lw) * Math.min(fs, 20) * 1.3 / 72 + 0.22)
      : Math.max(0.65, Math.max(pLines(r.label, fs + 2, LW), ...items.map(c => pLines(ckT(r, c) + txt(r, c), fs, vw))) * fs * 1.28 / 72 + 0.18));
    let fs = 22, hs = need(fs);
    while (hs.reduce((a, b) => a + b, 0) > avail && fs > 9) { fs -= 0.5; hs = need(fs); }
    const li = flat.findIndex(r => r.type === 'long');
    let tot = hs.reduce((a, b) => a + b, 0);
    if (tot < avail) {                                                                              // 남는 높이: 일반 줄은 최대 1.4배까지, 나머지는 긴 글 칸에
      const fixed = hs.reduce((a, h, i) => a + (i === li ? 0 : h), 0), k = fixed ? Math.min(1.4, (avail - (li >= 0 ? hs[li] : 0)) / fixed) : 1;
      hs = hs.map((h, i) => (i === li ? h : h * Math.max(1, k)));
      tot = hs.reduce((a, b) => a + b, 0);
      if (li >= 0 && tot < avail) hs[li] += avail - tot;
    }
    const ys = []; let y = Y0 + HH + G;
    flat.forEach((r, i) => { ys.push(y); y += hs[i] + G; });
    const guOf = (c) => String(c.sgg || '').split(/\s+/).filter(Boolean).pop() || '';
    items.forEach((c, i) => {
      const nm = `${guOf(c)} ${c.name}`.trim(), sp = specOf(c, x);
      let hf = 18; while (hf > 9 && (pLines(nm, hf, vw) + pLines(sp, hf - 1, vw)) * hf * 1.2 / 72 > HH - 0.06) hf -= 1;
      pbox(pptx, s, { x: VX + i * (vw + G), y: Y0, w: vw, h: HH, fill: pcol(i), line: pcol(i), lw: 1, text: [{ text: nm, options: { bold: true, fontSize: hf, breakLine: true } }, { text: sp, options: { bold: true, fontSize: hf - 1 } }], fs: hf, color: 'FFFFFF' });
    });
    const checks = [];
    flat.forEach((r, i) => {
      pbox(pptx, s, { x: TX, y: ys[i], w: LW, h: hs[i], fill: 'FFFFFF', line: '000000', lw: 3, text: r.label, fs: fs + 2, bold: true, margin: 0.02 });
      if (r.type === 'long') {
        pbox(pptx, s, { x: VX, y: ys[i], w: lw, h: hs[i], fill: 'F2F2F2', line: '000000', lw: 3, text: (lg[r.id] || '').trim(), fs: Math.min(fs, 20), bold: true });
        return;
      }
      items.forEach((c, k) => {
        const cx = VX + k * (vw + G);
        pbox(pptx, s, { x: cx, y: ys[i], w: vw, h: hs[i], fill: 'FFFFFF', line: '000000', lw: 3, text: txt(r, c), fs, bold: r.type === 'auto', color: '000000', margin: 0.08 });
        if (valOf(cid(c), 'ck_' + r.id)) checks.push({ x: cx - 0.22, y: ys[i] - 0.22 });
      });
    });
    const ckPts = [[0.04, 0.40], [0.17, 0.30], [0.28, 0.47], [0.57, 0.04], [0.70, 0.13], [0.29, 0.70], [0.27, 0.70]].map((p, i) => (i ? { x: p[0], y: p[1] } : { x: p[0], y: p[1], moveTo: true })).concat([{ close: true }]);
    checks.forEach(c => s.addShape(pptx.ShapeType.custGeom, { x: c.x, y: c.y, w: 0.75, h: 0.75, fill: { color: 'FFC000' }, line: { color: 'FFFFFF', width: 0.75 }, points: ckPts }));   // 글꼴과 무관한 노란 체크 도형
    if (flat.length) {                                                                              // 왼쪽: "지도" 이름표 + 지도 칸 (사진 > 약도)
      pbox(pptx, s, { x: 0.12, y: ys[0], w: TX - 0.22, h: hs[0], fill: 'FFFFFF', line: '000000', lw: 3, text: '지도', fs: fs + 4, bold: true });
      const my = ys[0] + hs[0] + G, mb = (li >= 0 ? ys[li] - G : YEND);
      if (mb - my > 1) mapArea(pptx, s, x, 0.12, my, TX - 0.22, mb - my, {});
    }
    pfoot(pptx, s, x);
  }
  /** 비교평가 프로세스 설명 슬라이드 (선택) */
  function slideProc(pptx, x) {
    const f = form(), steps = f.layout === 'judge' && f.panel && f.panel.length ? f.panel : DEF_PANEL, s = pptx.addSlide(); s.background = { color: 'FFFFFF' };
    phead(pptx, s, '매수: 비교평가 프로세스', 20);
    pbox(pptx, s, { x: 0.3, y: 1.1, w: 12.73, h: 0.9, fill: NAVY, text: '비교평가 프로세스', fs: 30, bold: true, color: 'FFFFFF' });
    const descs = ['교통(위치)·직장·환경·학군의\n객관적인 사실을 정리하고\n비교평가 한다', '- 미래가치(호재)가 단지의 가치를\n  어떻게 바꿀지 판단한다\n- 호재가 5년 안에 실현될 가능성이\n  있는지 확인한다', '현재 가치와 미래 가치를 정리한 뒤\n생활권 내 선호도를 판단했을 때\n선호도가 가치를 역전할 수 있는지\n판단한다'];
    const BW = 3.8, GP = 0.665;
    steps.forEach((p, i) => {
      const bx = 0.3 + i * (BW + GP);
      pbox(pptx, s, { x: bx, y: 2.4, w: BW, h: 1.9, fill: LBLUE, line: NAVY, text: p.h, fs: 20, bold: true, color: '111111' });
      pbox(pptx, s, { x: bx, y: 4.7, w: BW, h: 2.2, fill: LGRAY, line: NAVY, text: descs[i] || '', fs: 16, color: '111111' });
      if (i < steps.length - 1) s.addShape(pptx.ShapeType.rightArrow, { x: bx + BW + 0.05, y: 2.95, w: GP - 0.1, h: 0.8, fill: { color: '5B6AA0' }, line: { color: '5B6AA0', width: 0 } });
    });
    pfoot(pptx, s, x);
  }

  /* ═════════ PPT ═════════ */
  async function exportPptx() {
    if (!ui.items.length) return U.toast('비교할 단지를 먼저 고르세요.');
    const btn = $('c2Ppt'); btn.disabled = true; btn.textContent = '만드는 중…';
    try {
      await needPptx2();
      const x = await buildCtx(), f = form(), items = ui.items, n = items.length;
      const pptx = new PptxGenJS(); pptx.layout = 'LAYOUT_WIDE';
      const F = 'Malgun Gothic', BK = '000000', GR = '595959';
      if (ui.proc) slideProc(pptx, x);
      if (f.layout === 'judge') slidesJudge(pptx, x);
      else if (f.layout === 'cases') slideCases(pptx, x);
      else if (f.layout === 'front') slideFront(pptx, x);
      else {
      const slide = pptx.addSlide(); slide.background = { color: 'FFFFFF' };
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0.12, w: 13.333, h: 0.72, fill: { color: BK }, line: { color: BK, width: 0 } });
      slide.addText(`★ ${LG()._title || f.title || f.name} ★`, { x: 0.3, y: 0.12, w: 12.7, h: 0.72, fontFace: F, fontSize: 28, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' });
      // ── 왼쪽: 지도 칸 (사진 > 약도)
      const MX = 0.25, MY = 1.05, MW = 4.7, MH = 6.1;
      slide.addShape(pptx.ShapeType.rect, { x: MX, y: MY, w: MW, h: MH, fill: { color: 'FFFFFF' }, line: { color: BK, width: 1.5 } });
      slide.addText('지도', { x: MX, y: MY + 0.02, w: MW, h: 0.4, fontFace: F, fontSize: 16, bold: true, color: BK, align: 'center', valign: 'middle' });
      const AX = MX + 0.1, AY = MY + 0.5, AW = MW - 0.2, AH = MH - 0.6;
      if (img.map) {
        const r = Math.min(AW / img.map.w, AH / img.map.h), iw = img.map.w * r, ih = img.map.h * r;
        slide.addImage({ data: img.map.data, x: AX + (AW - iw) / 2, y: AY + (AH - ih) / 2, w: iw, h: ih });
      } else if (ui.sketch && items.some(c => x.pos[cid(c)])) sketch(pptx, slide, x, AX, AY, AW, AH, F);
      else {
        slide.addShape(pptx.ShapeType.rect, { x: AX, y: AY, w: AW, h: AH, fill: { color: 'F7F7F7' }, line: { color: 'A6A6A6', width: 0.75, dashType: 'dash' } });
        slide.addText('지도 캡처를\n여기에 붙여넣기', { x: AX, y: AY, w: AW, h: AH, fontFace: F, fontSize: 14, color: '7F7F7F', align: 'center', valign: 'middle' });
      }
      // ── 오른쪽: 표
      const TX = 5.1, TW = 8.0, LW = 1.7, CW = (TW - LW) / n, TY = 1.05, AVAIL = 7.12 - TY, HEADH = 0.75;
      const bd = { type: 'solid', pt: 1.25, color: BK };
      const longs = S.longs[longKey()] || {};
      // 글자 수로 칸 높이를 미리 계산해서 표가 슬라이드 아래로 넘치지 않게 글자 크기를 줄임
      const wIn = (t, pt) => [...String(t)].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 1.0 : 0.56) * pt / 72, 0);
      const linesOf = (t, pt, w) => String(t || '').split('\n').reduce((n2, ln) => n2 + Math.max(1, Math.ceil(wIn(ln, pt) / Math.max(0.3, w - 0.14))), 0);
      const plan = (fs) => {
        const out = []; let total = HEADH, longIdx = -1;
        f.rows.forEach((r, ri) => {
          if (r.type === 'long') { const txt = (longs[r.id] || '').trim(), sz = Math.min(fs, 11); out.push({ h: Math.max(1.1, linesOf(txt, sz, CW * n) * sz * 1.3 / 72 + 0.2), sz }); longIdx = ri; }
          else {
            const ln = Math.max(linesOf(r.label, fs + 1, LW), ...items.map(c => linesOf((valOf(cid(c), 'ck_' + r.id) ? '✔ ' : '') + (cellText(r, c, x) || ''), fs, CW)));
            out.push({ h: Math.max(0.4, ln * fs * 1.3 / 72 + 0.14), sz: fs });
          }
          total += out[out.length - 1].h;
        });
        return { out, total, longIdx };
      };
      let fs = n <= 3 ? 11 : 10, pl = plan(fs);
      while (pl.total > AVAIL && fs > 6.5) { fs -= 0.5; pl = plan(fs); }
      if (pl.total < AVAIL && pl.longIdx >= 0) pl.out[pl.longIdx].h += Math.min(AVAIL - pl.total, 1.2);      // 남는 높이는 긴 글 칸에
      const hdr = [{ text: '', options: { border: { type: 'none' } } }, ...items.map((c, i) => ({
        text: [{ text: c.name, options: { bold: true, fontSize: fs + 2, breakLine: true } }, { text: specOf(c, x), options: { bold: true, fontSize: fs + 1 } }],
        options: { fill: { color: pcol(i) }, color: 'FFFFFF', align: 'center', valign: 'middle', border: bd, fontFace: F } }))];
      const rowsP = [hdr], hs = [HEADH];
      f.rows.forEach((r, ri) => {
        const lab = { text: r.label, options: { bold: true, fontSize: fs + 1, align: 'center', valign: 'middle', fill: { color: 'F2F2F2' }, border: bd, fontFace: F } };
        if (r.type === 'long') {
          rowsP.push([lab, { text: (longs[r.id] || '').trim(), options: { colspan: n, fontSize: pl.out[ri].sz, align: 'left', valign: 'top', border: bd, fontFace: F, fill: { color: 'F7F7F7' } } }]);
        } else {
          rowsP.push([lab, ...items.map(c => {
            const t = cellText(r, c, x) || '', ck = valOf(cid(c), 'ck_' + r.id);
            const runs = [...(ck ? [{ text: '✔ ', options: { color: 'FFC000', bold: true, fontSize: fs + 3, fontFace: 'Segoe UI Symbol' } }] : []), { text: t, options: { fontSize: fs, bold: r.type === 'auto' && r.src === 'dist' } }];
            return { text: runs, options: { align: 'center', valign: 'middle', border: bd, fontFace: F } };
          })]);
        }
        hs.push(pl.out[ri].h);
      });
      slide.addTable(rowsP, { x: TX, y: TY, w: TW, colW: [LW, ...items.map(() => CW)], rowH: hs, fontFace: F, color: BK, margin: 0.04 });
      const base = `기준점: ${x.refName} (직선거리) · 자료: 카카오맵 · 국토교통부 실거래 · K-apt · 직접 입력 · ${new Date().toISOString().slice(0, 10).replace(/-/g, '.')} 작성`;
      if (hasMid()) slide.addText([{ text: MID_NOTE, options: { breakLine: true } }, { text: base }], { x: 0.25, y: 7.1, w: 12.8, h: 0.38, fontFace: F, fontSize: 8, color: GR, valign: 'bottom', margin: 0 });
      else slide.addText(base, { x: 0.25, y: 7.2, w: 12.8, h: 0.25, fontFace: F, fontSize: 8, color: GR });
      }
      const fname = `비교_${f.name.replace(/[\\/:*?"<>|\s]+/g, '')}_${new Date().toISOString().slice(0, 10)}.pptx`;
      await pptx.writeFile({ fileName: fname });
      U.toast(`${fname} 을(를) 내려받았습니다.${img.map || (ui.sketch && items.some(c => x.pos[cid(c)])) ? '' : ' (지도 칸은 비어 있습니다 — PPT 에서 붙여넣으세요)'}`);
    } catch (e) { console.error(e); U.toast('PPT 를 만들지 못했습니다: ' + (e.message || e)); }
    finally { btn.disabled = false; btn.textContent = '📊 PPT 다운로드'; }
  }
  /** 배경 없는 약도: 단지·기준점을 점으로, 단지→기준점을 화살표와 거리로 (모두 PowerPoint 도형이라 고칠 수 있음) */
  function sketch(pptx, slide, x, AX, AY, AW, AH, F, opt = {}) {
    const pts = [];
    if (x.rp) pts.push({ ref: true, name: x.refName, p: x.rp });
    ui.items.forEach((c, i) => { const p = x.pos[cid(c)]; if (p && trSupported(c)) pts.push({ i, name: c.name, p }); });
    const lat0 = pts.reduce((s, q) => s + q.p.lat, 0) / pts.length, kx = Math.cos(lat0 * Math.PI / 180);
    const xs = pts.map(q => q.p.lng * kx), ys = pts.map(q => -q.p.lat);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const spanX = Math.max(maxX - minX, 1e-4), spanY = Math.max(maxY - minY, 1e-4), padX = 0.9, padY = 0.55;
    const s = Math.min((AW - padX * 2) / spanX, (AH - padY * 2) / spanY);
    const offX = AX + (AW - spanX * s) / 2, offY = AY + (AH - spanY * s) / 2;
    pts.forEach((q, k) => { q.x = offX + (xs[k] - minX) * s; q.y = offY + (ys[k] - minY) * s; });
    slide.addShape(pptx.ShapeType.rect, { x: AX, y: AY, w: AW, h: AH, fill: { color: 'FAFAFA' }, line: { color: 'D0D0D0', width: 0.75, dashType: 'dash' } });
    const ref = pts.find(q => q.ref), off = ui.arrowOff || [];
    if (ref) pts.filter(q => !q.ref && !off.includes(cid(ui.items[q.i]))).forEach(q => {
      const dx = ref.x - q.x, dy = ref.y - q.y, L = Math.hypot(dx, dy) || 1, sx = q.x + dx / L * 0.14, sy = q.y + dy / L * 0.14, ex = ref.x - dx / L * 0.2, ey = ref.y - dy / L * 0.2;
      const w = Math.abs(ex - sx), h = Math.abs(ey - sy), opt = { x: Math.min(sx, ex), y: Math.min(sy, ey), w, h, line: { color: pcol(q.i), width: 2.5, endArrowType: 'triangle' } };
      if (ex < sx) opt.flipH = true;
      if (ey < sy) opt.flipV = true;
      slide.addShape(pptx.ShapeType.line, opt);
      const d = KMap.km(q.p, ref.p), t = [0.34, 0.5, 0.66, 0.42][q.i] || 0.5, mx = sx + (ex - sx) * t, my = sy + (ey - sy) * t;
      slide.addText(`${d.toFixed(1)}km`, { x: mx - 0.4, y: my - 0.12, w: 0.8, h: 0.24, shape: pptx.ShapeType.roundRect, wrap: false, margin: 0, fontFace: F, fontSize: 10, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', fill: { color: pcol(q.i) }, line: { color: 'FFFFFF', width: 1 } });
    });
    const placed = [];
    pts.forEach(q => {
      const it = q.ref ? null : ui.items[q.i];
      if (q.ref) { slide.addShape(pptx.ShapeType.star5, { x: q.x - 0.15, y: q.y - 0.15, w: 0.3, h: 0.3, fill: { color: 'FFC000' }, line: { color: '000000', width: 1 } }); }
      else slide.addShape(pptx.ShapeType.ellipse, { x: q.x - 0.14, y: q.y - 0.14, w: 0.28, h: 0.28, fill: { color: pcol(q.i) }, line: { color: 'FFFFFF', width: 1 } });
      if (!q.ref) slide.addText(String(q.i + 1), { x: q.x - 0.14, y: q.y - 0.14, w: 0.28, h: 0.28, fontFace: F, fontSize: 9, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
      if (it && opt.noNames) return;                                    // 투자사례: 이름은 말풍선에 들어감
      const tpl = !!(it && opt.tpl), lab = tpl ? tplLabel(it, x.a[cid(it)]) : q.name;
      const right = q.x < AX + AW / 2, tw = tpl ? Math.min(3.6, pWIn(lab, 11) + 0.3) : 1.7;
      let ly = q.y - 0.14;                                              // 이름표끼리 겹치면 아래로 밀기
      for (let tries = 0; tries < 6 && placed.some(r => r.right === right && Math.abs(r.y - ly) < 0.32 && Math.abs(r.x - q.x) < tw); tries++) ly += 0.33;
      ly = Math.min(ly, AY + AH - 0.32);                                // 지도 칸 밖으로 나가지 않게
      placed.push({ right, y: ly, x: q.x });
      const lx = right ? q.x + 0.2 : q.x - 0.2 - tw;
      if (tpl) slide.addText(lab, { x: lx, y: ly - 0.01, w: tw, h: 0.3, shape: pptx.ShapeType.rect, fill: { color: pcol(q.i) }, line: { color: pcol(q.i), width: 0 }, margin: 0.03, fontFace: F, fontSize: 11, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle' });
      else slide.addText(lab, { x: lx, y: ly, w: tw, h: 0.28, fontFace: F, fontSize: q.ref ? 11 : 10, bold: true, color: q.ref ? '000000' : pcol(q.i), align: right ? 'left' : 'right', valign: 'middle', margin: 0 });
    });
    return pts;
  }

  /* ═════════ 연결 ═════════ */
  function wire() {
    root.addEventListener('change', (e) => {
      const t = e.target;
      if (t.closest('#c2Editor')) return onEditorChange(e);
      if (t.id === 'c2Ref') { ui.ref = t.value; saveUi(); paint(); renderMap(); return; }
      if (t.dataset.trflag) { trUi[t.dataset.trflag] = t.checked; return redraw(); }
      if (t.dataset.trst) {
        const rr = REFS.find(v => v.id === t.dataset.trst);
        if (t.checked) trSt.add(t.dataset.trst); else trSt.delete(t.dataset.trst);
        redraw();
        if (t.checked && rr && rr.lat == null && !refMemo.has(rr.id)) refPos(rr).then(() => redraw()).catch(() => { /* 위치를 못 찾으면 길찾기 링크만 빠짐 */ });
        return;
      }
      if (t.id === 'c2Sketch') { ui.sketch = t.checked ? 1 : 0; saveUi(); return; }
      if (t.id === 'c2Proc') { ui.proc = t.checked ? 1 : 0; saveUi(); return; }
      if (t.id === 'c2Names') { ui.names = t.checked ? 1 : 0; saveUi(); renderMap(); return; }
      if (t.dataset.arrow != null) { toggleArrow(+t.dataset.arrow, t.checked); return; }
      if (t.id === 'c2File') { const f = t.files && t.files[0]; t.value = ''; if (f) putImage(f); return; }
      if (t.dataset.area != null) {
        const i = +t.dataset.area, c = ui.items[i], g = +t.value;
        if (ui.items.some((v, j) => j !== i && v.code === c.code && v.key === c.key && v.g === g)) { U.toast('같은 단지의 같은 평형이 이미 있습니다.'); return paint(); }
        c.g = g; c.id = cid(c); return changeItems();
      }
      if (t.dataset.v != null && t.dataset.cid) {
        if (locked()) return paint();
        let val = t.value.trim();
        if (/^tr_(min|tf)_/.test(t.dataset.v)) { val = val.replace(/\D/g, ''); if (val !== '') val = String(Math.min(+val, t.dataset.v.startsWith('tr_min_') ? 999 : 9)); t.value = val; }   // 숫자만 (분 0~999, 환승 0~9)
        const empty = !val; setVal(t.dataset.cid, t.dataset.v, empty ? '' : val);
        if (empty && t.closest('.c2-ov')) paint();
      }
    });
    root.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.v && /^tr_(min|tf)_/.test(t.dataset.v)) { const d = t.value.replace(/\D/g, ''); if (d !== t.value) t.value = d; return; }
      if (t.dataset.long != null) {
        if (locked()) return;
        const lk = longKey(), key = t.dataset.long;                       // 칸마다 따로 저장 (다른 칸으로 옮겨도 앞 칸 저장이 취소되지 않게)
        clearTimeout(longTimers[lk + '#' + key]);
        longTimers[lk + '#' + key] = setTimeout(() => { const o = (S.longs[lk] = S.longs[lk] || {}); if (t.value.trim()) o[key] = t.value; else delete o[key]; if (!Object.keys(o).length) delete S.longs[lk]; persist(); }, 400);
      }
    });
    root.addEventListener('focusin', (e) => { const t = e.target; if ((t.dataset.v != null || t.dataset.long != null || t.id === 'c2FName') && typeof Vault !== 'undefined' && Vault.isLocked()) { t.blur(); locked(); } });
    root.addEventListener('click', (e) => {
      const t = e.target;
      if (t.closest('#c2Editor')) return onEditorClick(e);
      const fb = t.closest('[data-form]');
      if (fb) {
        ui.formId = fb.dataset.form;
        if (tplForm() && !ui.names) { ui.names = 1; const cb = $('c2Names'); if (cb) cb.checked = true; }   // 그림 양식은 지도 이름표(이름·연차·세대수)를 켬
        saveUi(); drawForms(); drawEditor(); renderMap(); return paint();
      }
      if (t.closest('[data-newform]')) { if (locked()) return; const nf = { id: newId('f'), name: '새 양식', rows: [{ id: newId('r'), label: '항목 1', type: 'input' }, { id: newId('r'), label: '생각', type: 'long' }] }; S.forms.push(nf); ui.formId = nf.id; persist(); saveUi(); editing = true; drawForms(); drawEditor(); return paint(); }
      if (t.closest('#c2EditBtn')) { editing = !editing; return drawEditor(); }
      if (t.closest('#c2Ppt')) return exportPptx();
      if (t.closest('#c2SaveSet')) return saveSet();
      if (t.closest('#c2LoadSet')) return loadSet();
      if (t.closest('#c2DelSet')) return delSet();
      if (t.closest('#c2ClrArrow')) return clearMeasure();
      if (t.closest('#c2ArrowAll')) return toggleAll();
      if (t.closest('#c2Fit')) return renderMap(true);
      if (t.closest('#c2Measure')) { if (!kmap) return U.toast('지도가 아직 준비되지 않았습니다. 단지를 먼저 고르세요.'); measuring = !measuring; pickRef = false; $('c2PickRef').classList.remove('on'); mA = null; $('c2Measure').classList.toggle('on', measuring); if (!measuring) clearMeasure(); hint(); return; }
      if (t.closest('#c2PickRef')) { if (!kmap) return U.toast('지도가 아직 준비되지 않았습니다. 단지를 먼저 고르세요.'); pickRef = !pickRef; measuring = false; mA = null; $('c2Measure').classList.remove('on'); hint(); $('c2PickRef').classList.toggle('on', pickRef); U.toast(pickRef ? '지도에서 기준점으로 삼을 곳을 한 번 누르세요.' : '기준점 지정을 취소했습니다.'); return; }
      if (t.closest('[data-tropt]')) { trUi.opt = !trUi.opt; if (trUi.opt) needTr().then(() => Transit.peek()).then(() => redraw()).catch(() => {}); return redraw(); }
      const old = t.closest('[data-trold]'); if (old) { if (locked()) return; setVal(old.dataset.cid, 'tr_manual_' + old.dataset.trold, ''); return redraw(); }
      const trc = t.closest('[data-trcalc]');
      if (trc) return runTransit(ui.items.filter(c => trKey(c) === trc.dataset.trcalc));
      if (t.closest('[data-trall]')) return runTransit(ui.items.slice());
      const sy = t.closest('[data-sym]');
      if (sy) { if (locked()) return; const cur = symGet(sy.dataset.sym); symSet(sy.dataset.sym, SYMS[(SYMS.indexOf(cur) + 1) % SYMS.length]); return redraw(); }
      const rr = t.closest('[data-rkrel]');
      if (rr) { if (locked()) return; const key = rr.dataset.rkrel, v = rankGet(key), R = ['>', '≥', '='], k2 = +rr.dataset.i; v.r[k2] = R[(R.indexOf(v.r[k2]) + 1) % R.length]; rankSave(key, v); return redraw(); }
      const mv = t.closest('[data-rkmv]');
      if (mv) { if (locked()) return; const key = mv.dataset.rkmv, v = rankGet(key), a = +mv.dataset.i, b2 = a + +mv.dataset.d; if (b2 >= 0 && b2 < v.o.length) [v.o[a], v.o[b2]] = [v.o[b2], v.o[a]]; rankSave(key, v); return redraw(); }
      const vd = t.closest('[data-vdraft]');
      if (vd) { if (locked()) return; verdictDraft(+vd.dataset.vdraft); return redraw(); }
      const rdist = t.closest('[data-rkdist]');
      if (rdist) {
        if (locked()) return;
        const ids = ui.items.map(cid), km = lastCtx && lastCtx.km;
        if (!km || ids.some(id => km[id] == null)) return U.toast('거리를 아직 계산하지 못했습니다. 지도가 불러와진 뒤 다시 눌러 주세요.');
        const o = ids.slice().sort((p, q) => km[p] - km[q]); rankSave(rdist.dataset.rkdist, { o, r: o.slice(1).map(() => '>') }); return redraw();
      }
      const pk = t.closest('[data-pick]');
      if (pk) { if (locked()) return; const cur = valOf(pk.dataset.cid, pk.dataset.pick); setVal(pk.dataset.cid, pk.dataset.pick, cur === pk.dataset.val ? '' : pk.dataset.val); return redraw(); }
      const rm = t.closest('[data-rm]'); if (rm) { if (locked()) return; ui.items.splice(+rm.dataset.rm, 1); return changeItems(); }
      const ck = t.closest('[data-ck]'); if (ck) { if (locked()) return; const on = !valOf(ck.dataset.cid, 'ck_' + ck.dataset.ck); setVal(ck.dataset.cid, 'ck_' + ck.dataset.ck, on ? '1' : ''); ck.classList.toggle('on', on); if (form().layout === 'cases') redraw(); return; }
      const tg = t.closest('[data-envtog]'); if (tg) { const k = tg.dataset.envtog; if (envOpen.has(k)) envOpen.delete(k); else envOpen.add(k); return paint(); }
      const ed = t.closest('[data-edit]');
      if (ed) { if (locked()) return; setVal(ed.dataset.cid, ed.dataset.edit, ed.dataset.auto || '-'); paint().then(() => { const el = root.querySelector(`[data-v="${CSS.escape(ed.dataset.edit)}"][data-cid="${CSS.escape(ed.dataset.cid)}"]`); if (el) { el.focus(); el.select(); } }); return; }
      const up = t.closest('[data-unpin]'); if (up) { if (locked()) return; setVal(up.dataset.cid, up.dataset.unpin, ''); return paint(); }
      const dr = t.closest('[data-draft]');
      if (dr) {
        if (locked()) return;
        const ta = root.querySelector(`[data-long="${CSS.escape(dr.dataset.draft)}"]`); if (!ta) return;
        if (ta.value.trim() && !confirm('이미 적은 글이 있습니다. 자동 초안으로 바꿀까요?')) return;
        const run = async () => { const x = lastCtx || await buildCtx(); ta.value = makeDraft(x); ta.dispatchEvent(new Event('input', { bubbles: true })); };
        return run();
      }
      if (t.closest('[data-delimg]')) { img.map = null; return drawCap(); }
      const sl = t.closest('#c2Slot'); if (sl) sl.focus();
    });
    root.addEventListener('dblclick', (e) => { if (e.target.closest('#c2Slot') && !e.target.closest('[data-delimg]')) { const f = $('c2File'); if (f) f.click(); } });
    root.addEventListener('dragover', (e) => { const s = e.target.closest('#c2Slot'); if (s) { e.preventDefault(); s.classList.add('over'); } });
    root.addEventListener('dragleave', (e) => { const s = e.target.closest('#c2Slot'); if (s) s.classList.remove('over'); });
    root.addEventListener('drop', (e) => { const s = e.target.closest('#c2Slot'); if (!s) return; e.preventDefault(); s.classList.remove('over'); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) putImage(f); });
    root.addEventListener('mouseover', (e) => { const r = e.target.closest('.c2-lg'); if (r) highlight(+r.dataset.i); });
    root.addEventListener('mouseout', (e) => { if (e.target.closest('.c2-lg')) highlight(null); });
    document.addEventListener('paste', (e) => {                         // Ctrl+V: 이 탭이 보이고 글 입력 중이 아닐 때만 사진으로 받음
      if (root.hidden || !inited) return;
      const a = document.activeElement; if (a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'checkbox'))) return;
      const it = [...(e.clipboardData?.items || [])].find(v => v.kind === 'file' && /^image\//.test(v.type)); if (!it) return;
      e.preventDefault(); putImage(it.getAsFile());
    });
    if (typeof Stations !== 'undefined' && Stations.onChange) Stations.onChange(() => { autos.clear(); });
  }

  async function open() {
    if (!inited) { loadState(); loadUi(); inited = true; frame(); wire(); }
    paint();
    renderMap().then(() => { if (kmap) kmap.relayout(); });
  }
  const reload = () => {
    if (!inited) return;
    loadState(); if (!S.forms.some(f => f.id === ui.formId)) ui.formId = S.forms[0].id;
    drawForms(); drawSets(); drawEditor(); if (!root.hidden) paint();
  };
  /** 다른 탭(한 단지 입지 등)에서 단지를 넣고 양식을 고름 → 그다음 App.showTab('cmp2') */
  async function addFrom(x, formId) {
    if (!inited) { loadState(); loadUi(); inited = true; frame(); wire(); }
    if (formId && S.forms.some(f => f.id === formId) && ui.formId !== formId) { ui.formId = formId; saveUi(); drawForms(); drawEditor(); }
    if (x && x.code && x.key && !ui.items.some(c => c.code === x.code && c.key === x.key)) await addItem(x);
  }
  return { open, reload, addFrom, _state: () => S, _ui: () => ui, _ctx: () => lastCtx };
})();
