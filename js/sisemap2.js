/* ─────────────────────────────────────────────────────────
   sisemap2.js — [시세지도] 탭 (새 탭, 2026-12) : 네이버 단지 위에 내가 적은 호가를 보는 지도
   (예전 시세지도는 이름만 "트래킹지도"로 바뀌었고 js/pricemap.js 그대로입니다)

   0단계 · 탭 뼈대 · 카카오 지도 · 네이버 단지 목록(data/naver/<지역코드>.json) 표시
         · 지역: 고른 시군구 + 지도를 옮기면 옆 시군구 자동 (한 번에 최대 6곳)
         · 필터: 평형(전용㎡/평) · 세대수 · 연식 · 종류(아파트·재건축·분양권)
   1단계 · 호가 입력 창: 단지의 네이버 평형이 줄로 미리 채워짐 · 매매/전세/투자금/메모 (억 단위) · 엑셀 붙여넣기
         · 달별 기록 (위쪽 "기준 달" — 최신 기록 또는 고른 달, 그 달 기록이 없으면 그 전 기록을 흐리게)
         · 투자금: 비우면 매매−전세 자동(흐린 글씨), 직접 적으면 그 값 우선(✎)
         · 라벨 아래 평형 칩 "84 7.5/4.2" — 칩 색 = 매매 억대 (🏷 표시에서 시작 억·간격 조절)
         · 🏷 표시: 평형 표기(전용㎡ / 평 / 둘 다) · 점 색(매매 억대 / 연식) · 칩에 투자금 · 오래된 호가 흐리게
         · 필터 추가: 도시형·생활형 숨기기(기본 켜짐) · 시세 있는 단지만 · 매매·투자금 범위
   묶음①  · 라벨 디자인 39가지 (js/smapstyles.js) · 🎨 디자인 고르기 창 · ☆ 즐겨찾기(기기 간 동기화) · 기본 = S1 다크 글래스
         · 공통 옵션: 숫자 모양(8.3 / 8.30 / 8억3천) · 보일 값(전세·투자금·전세가율) · 대표 평형 · 크기 · 글꼴 · 긴 이름 줄이기
         · 가격 색: 기준(매매/전세/투자금/전세가율) · 구간(시작·간격 또는 경계 직접) · 프리셋 5가지(기본 노랑→빨강) · 칸 색 직접 · 칠할 곳 · 끄기 (기기 간 동기화)
         · 자동 정렬(겹치지 않게 · 지도 가장자리와 버튼 자리 피함 · 가는 선으로 이음) · 라벨 바로 끌어 옮기기(두 번 누르면 원위치) · ☐ 위치 기억하기
         · ⛶ 크게 보기 · 📷 캡처 모드 · 휴대폰: 필터 접기
   묶음②  · 한판정리 호가 자동입력 · 단지 직접 추가·목록 표·엑셀
   2026-12-22 · 선·점 다듬기: 선이 엇갈리지 않게 + 선 길이 제한(🏷 표시 → 선 길이) · 선은 가격 색, 끝이 둥글게 · 점은 흰 테두리 색 동그라미
              · 라벨·점에 마우스를 올리면(휴대폰은 누르면) 그 단지 선·점만 진하게, 나머지 선은 흐리게
              · 🏘 지역별 보기: 시군구 칩 눌러 켜기/끄기 + 법정동 체크 창 · 숨긴 지역 단지는 작은 회색 점
                (목록 표·엑셀 받기·한판정리 호가 넣기에서도 빠짐 · apt.smapHide.v1 에 "r:시군구코드"·"d:법정동코드"로 저장 → 기기 간 동기화)
   2026-12-22② 라벨 배치 새 규칙 (layout): ① 라벨끼리 절대 안 겹침 ② 선이 라벨을 지나가거나 라벨이 점을 덮는 자리는 먼저 빼고 찾음
              (자리가 정말 없을 때만 ② 양보 → 위쪽 "선 겹침 n곳" 알림) ③ 라벨은 숨기지 않음
              · 단지마다 지도 위 2층: 라벨 층 + 선·점 층(모든 라벨 밑) · ✨ 메뉴는 "라벨 정리" 하나만 (②줄 세우기 ③격자 ④가격순 뺌)
              · 🖼 크게 그려 PDF로 저장: 같은 지역을 2배·4배 큰 지도에 그려 라벨 자리를 넓히고 인쇄(PDF로 저장)로 한 장에 담음
   2026-12-22③ 라벨이 점·선과 따로 놀고 겹치던 문제: 카카오가 라벨 크기를 그릴 때 한 번 재서 기준점을 맞추는데,
              확대 뒤 라벨 내용이 커지면(세대수·평형 줄) 옛 크기 기준 자리에 남아 있었음 → 지도 위 틀을 크기 0으로, 라벨은 그 안에서 직접 위치

   2026-12-24 라벨 자리 계산을 새로 만듦 (js/labfree.js 의 arrange — 홈·휴대폰 지도와 함께 씀): 선이 다른 라벨을 지나가는 곳이 거의 없어짐
              · 붐비는 곳만 조금 작게 → "이름 + 대표 매매가" 한 줄로 줄임 (🏷 표시 → 붐비면 작게) · 버튼 자리·가장자리에 걸치지 않음
              · 단지가 화면 밖이면 라벨도 가림 · 확대·축소하는 순간과 새 라벨은 자리를 정한 뒤에 보임 · 남은 얽힘은 가만히 있는 동안 다듬음

   원칙: 다른 탭과 완전히 독립. 네이버 단지 목록은 읽기만 하고, 저장은 이 탭 자기 공간만 씁니다.
   저장: apt.smap.v1     = { 네이버번호: { nm, code, h: { 평형(전용㎡ 정수): { YYYYMM: { s, r, inv, memo, at } } } } }   (금액 = 만원)
                           → 기기 간 자동 동기화 · 백업 파일 · 안전 보관에 들어감
         apt.smapStyle.v1 = { fav: [디자인…], col: 가격 색 설정 }   → 기기 간 동기화 · 백업
         apt.smapPos.v1  = { 단지id: [dx, dy] } 옮긴 라벨 위치(화면 px) — "위치 기억하기"를 켰을 때만 → 기기 간 동기화 · 백업
         apt.smapOpts.v1 = 지역 · 필터 · 기준 달 · 표시 설정(디자인·숫자·크기 등) · 지도 위치 (이 기기 화면 설정)
   ───────────────────────────────────────────────────────── */
const SiseMap2 = (() => {
  const root = document.getElementById('tab-smap');
  if (!root) return {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => U.esc(s);
  const DKEY = 'apt.smap.v1', OKEY = 'apt.smapOpts.v1', SKEY = 'apt.smapStyle.v1', PKEY = 'apt.smapPos.v1';
  const MAX_REG = 6;                                              // 한 번에 불러 두는 시군구 수 (넘으면 오래된 것부터 내림)
  const KIND = { A01: '아파트', A04: '재건축', B01: '분양권' };
  const DOSI = /도시형|생활형|도시생활/;                           // 도시형 생활주택 (이름에 붙어 있음)
  const NOW = new Date(), NOW_Y = NOW.getFullYear(), NOW_YM = NOW_Y * 100 + NOW.getMonth() + 1;
  const LV_DOT = 7, LV_NAME = 5;                                  // 카카오 지도 단계: 7 이상 = 점, 5~6 = 이름 + 대표 평형, 4 이하 = 전체 라벨
  const MAX_FULL = 450;                                           // 화면 안 단지가 이보다 많으면 이름만으로 줄임 (느려지지 않게)
  const OLD_M = 2;                                                // 이보다 오래된 호가(개월)는 흐리게
  const SS = typeof SmapStyles !== 'undefined' ? SmapStyles : null;            // 라벨 디자인·색 프리셋 (js/smapstyles.js)
  const DEF_F = { kinds: ['A01', 'A04', 'B01'], dosi: true, unit: 'm2', gMin: '', gMax: '', hhMin: 200, hhMax: '', hhNa: true, yFrom: '', yTo: '', priced: false, sMin: '', sMax: '', iMin: '', iMax: '' };
  const DEF_SH = { design: 'S1', py: 'm2', dot: 'price', old: true, num: '1', showR: true, inv: false, ratio: false, rep: 'auto', sc: 1, font: 'pretendard', cut: 10, autoWhen: 'move', noX: true, fit: true, lmax: 140, arrK: 's-', keep: false, legend: true, findOpen: false, src: true };
  const DEF_COL = { by: 's', pre: 'yr', mode: 'step', lo: 3, w: 1, cuts: '', pal: null, tgt: { chip: true, name: false, bd: false }, off: false, one: '#2563eb' };
  const DEF = { v: 1, codes: [], auto: true, view: null, vm: 0, fold: null, f: { ...DEF_F }, sh: { ...DEF_SH } };

  let st = null, data = {}, stl = null, inited = false, map = null, geocoder = null;
  let nvIdx = null, nvIdxP = null;                                // { 지역코드: { label, n, … } }
  const regFiles = new Map();                                     // 지역코드 → Promise<[단지…]>
  const loaded = new Map();                                       // 지역코드 → [단지…]
  const ovs = new Map();                                          // 단지 id → { ov, el, mode, sig, cx }
  const memPos = new Map(); const arrIds = new Set();   // arrIds = ✨ 정리가 놓은 라벨 ("✨ 누를 때만"일 때만 그 자리를 지킴)
                                        // 옮긴 라벨 위치 (이번 화면 동안) 단지id → [dx, dy]
  let cur = null, ed = null, myDot = null, idleT = null, autoBusy = false, layT = null;
  let big = null;                                                 // 🖼 크게 그리기 중: { k, d(단계 차), lv, c(가운데) }

  /* ── 저장값 ── */
  function loadOpts() {
    const o = Store.get(OKEY, null) || {};
    st = { ...DEF, ...o, f: { ...DEF_F, ...(o.f || {}) }, sh: { ...DEF_SH, ...(o.sh || {}) } };
    if (!Array.isArray(st.codes)) st.codes = [];
    if (!Array.isArray(st.f.kinds)) st.f.kinds = DEF_F.kinds.slice();
    if (!SS || !SS.LIST.some(d => d.id === st.sh.design)) st.sh.design = 'S1';
    if ((o.sh && o.sh.auto === false && !o.sh.autoWhen) || st.sh.autoWhen === 'off') st.sh.autoWhen = 'btn';      // 2026-12-22 "끄기" 없앰 (라벨 겹침 금지)
    if (!st.ls) st.ls = { k: 'nm', d: 1, all: true, q: '' };
    loadStyle(o.sh);
  }
  /** 디자인 즐겨찾기 · 가격 색 (기기 간 동기화). 예전(1단계) 억대 시작·간격이 있으면 이어받음 */
  function loadStyle(oldSh) {
    const v = Store.get(SKEY, null) || {};
    const c = { ...DEF_COL, ...(v.col || {}), tgt: { ...DEF_COL.tgt, ...((v.col || {}).tgt || {}) } };
    if (!v.col && oldSh && oldSh.lo != null) { c.lo = +oldSh.lo || 3; c.w = +oldSh.w || 1; }
    if (!Array.isArray(c.pal) || !c.pal.length) c.pal = presetPal(c.pre);
    stl = { fav: Array.isArray(v.fav) ? v.fav.filter(id => SS && SS.LIST.some(d => d.id === id)) : (SS ? SS.FAV0.slice() : []), col: c };
  }
  const saveStyle = () => Store.set(SKEY, stl);
  const presetPal = (k) => (SS && SS.PRESETS[k] ? SS.PRESETS[k][1].slice() : SS ? SS.PRESETS.yr[1].slice() : ['#2563eb']);
  function loadPos() { memPos.clear(); arrIds.clear(); if (!st.sh.keep) return; const v = Store.get(PKEY, null) || {}; Object.keys(v).forEach(k => { if (Array.isArray(v[k])) { memPos.set(k, [v[k][0], v[k][1], v[k][3] || 0]); if (v[k][2]) arrIds.add(k); } }); }
  function savePos() { if (!st.sh.keep) return; const o = {}; memPos.forEach((v, k) => { o[k] = arrIds.has(k) ? [Math.round(v[0]), Math.round(v[1]), 1, v[2] || 0] : [Math.round(v[0]), Math.round(v[1])]; }); Store.set(PKEY, o); }
  const save = () => Store.set(OKEY, st);
  function loadData() { const v = Store.get(DKEY, null); data = v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function saveData() {
    for (const k of Object.keys(data)) {                          // 빈 기록 정리
      const H = (data[k] && data[k].h) || {};
      for (const g of Object.keys(H)) { for (const y of Object.keys(H[g])) if (!H[g][y]) delete H[g][y]; if (!Object.keys(H[g]).length) delete H[g]; }
      if (!Object.keys(H).length) delete data[k];
    }
    Store.set(DKEY, data);
  }

  /* ── 금액 ── */
  const eok = (v) => (v == null ? '' : String(+(v / 10000).toFixed(2)));               // 만원 → "7.5"
  const toMan = (t) => { const s = String(t || '').replace(/[,\s억]/g, ''); if (!s) return null; const n = +s; return isFinite(n) ? Math.round(n * 10000) : NaN; };
  const ymText = (ym) => `${String(Math.floor(ym / 100)).slice(2)}.${String(ym % 100).padStart(2, '0')}`;
  const ymAdd = (ym, k) => { let y = Math.floor(ym / 100), m = (ym % 100) + k; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y * 100 + m; };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const has = (q) => !!q && (q.s != null || q.r != null || q.inv != null);
  const invOf = (q) => (q && q.inv != null ? { v: q.inv, man: true } : q && q.s != null && q.r != null ? { v: q.s - q.r, man: false } : null);
  /** 숫자 모양: 1 = 8.3 · 2 = 8.30 · 3 = 8억3천 (만원 → 글자) */
  function fmt(v) {
    if (v == null || isNaN(v)) return '-';
    const n = st.sh.num, x = v / 10000;
    if (n === '2') return x.toFixed(2);
    if (n === '3') { const sg = v < 0 ? '-' : '', a = Math.abs(v); let e = Math.floor(a / 10000), ch = Math.round((a - e * 10000) / 1000); if (ch === 10) { e++; ch = 0; } return sg + (e ? `${e}억${ch ? ch + '천' : ''}` : `${ch}천`); }
    return String(+x.toFixed(2));
  }

  /* ── 가격 색 (기준 · 구간 · 프리셋 · 칸 색 · 칠할 곳) ── */
  const COL_BY = { s: ['매매', '억'], r: ['전세', '억'], inv: ['투자금', '억'], ratio: ['전세가율', '%'] };
  const COL_DEF_RANGE = { s: [3, 1], r: [2, 1], inv: [1, 1], ratio: [40, 10] };
  function colVal(q) {
    const by = stl.col.by;
    if (!q) return null;
    if (by === 'r') return q.r == null ? null : q.r / 10000;
    if (by === 'inv') { const iv = invOf(q); return iv ? iv.v / 10000 : null; }
    if (by === 'ratio') return q.s && q.r != null ? q.r / q.s * 100 : null;
    return q.s == null ? null : q.s / 10000;
  }
  /** 구간 경계 목록 (경계 n개 → 칸 n+1개) */
  function edges() {
    const c = stl.col;
    if (c.mode === 'cuts') { const e = String(c.cuts || '').split(/[,\s]+/).map(Number).filter(x => isFinite(x) && String(x) !== '').sort((a, b) => a - b); if (e.length) return [...new Set(e)]; }
    const lo = +c.lo || 0, w = +c.w > 0 ? +c.w : 1, n = Math.max(2, c.pal.length);
    return Array.from({ length: n - 1 }, (_, i) => +(lo + i * w).toFixed(3));
  }
  const nBands = () => edges().length + 1;
  function bandOf(v) { if (v == null) return -1; const e = edges(); let i = 0; while (i < e.length && v >= e[i]) i++; return i; }
  function palAt(i) { const p = stl.col.pal; return p[Math.min(i, p.length - 1)] || '#94a3b8'; }
  const colorOfV = (v) => (stl.col.off ? stl.col.one : v == null ? '#9ca3af' : palAt(bandOf(v)));
  const colorOfQ = (q) => colorOfV(colVal(q));
  function bandText(i) {
    const e = edges(), u = COL_BY[stl.col.by][1], f = (x) => +(+x).toFixed(2);
    if (i === 0) return `${f(e[0])}${u}↓`;
    if (i >= e.length) return `${f(e[e.length - 1])}${u}↑`;
    const a = e[i - 1], b = e[i];
    return u === '억' && b - a === 1 && Number.isInteger(a) ? `${a}억대` : `${f(a)}~${f(b)}`;
  }

  /* ── 네이버 단지 목록 읽기 (바뀐 파일만 새로 받음 — js/data.js) ── */
  const getJson = (f) => Data.naver(f);
  function index() {
    if (nvIdx) return Promise.resolve(nvIdx);
    return nvIdxP || (nvIdxP = getJson('index.json').then(d => { nvIdx = (d && d.r) || {}; return nvIdx; }));
  }
  /** 네이버 평형 [평형번호, 전용, 공급, 타입, 세대수, …] → 전용㎡ 정수로 묶은 목록 (한판정리와 같은 묶음) */
  function pyeongs(it) {
    const m = new Map();
    (it.p || []).forEach(p => {
      const exc = +p[1]; const g = Math.floor(exc); if (!(g > 0)) return;
      const o = m.get(g) || { g, exc, sup: +p[2] || null, hh: 0, types: [] };
      o.hh += +p[4] || 0; if (p[3]) o.types.push(String(p[3])); if (!o.sup && +p[2]) o.sup = +p[2];
      m.set(g, o);
    });
    return [...m.values()].sort((a, b) => a.g - b.g).map(o => ({ ...o, py: o.sup ? Math.round(o.sup / 3.3058) : CONFIG.toPyeong(o.g) }));
  }
  function toCx(code, it) {
    const ua = String(it.ua || ''), yr = +ua.slice(0, 4) || null;
    return { id: 'n:' + it.n, n: it.n, code, nm: it.nm || String(it.n), dn: it.dn || '', dc: it.d ? String(it.d) : '', gu: it.gu || '', kind: it.t || 'A01', hh: +it.hh || null,
      yr, ym: yr ? ua.slice(2, 4) + '.' + (ua.slice(4, 6) || '01') : '', lat: +it.y, lng: +it.x, ps: pyeongs(it), rd: it.rd || '', j: it.j || '',
      dosi: DOSI.test(it.nm || ''), a: Array.isArray(it.a) ? it.a : [] };
  }
  function regionFile(code) {
    if (!regFiles.has(code)) {
      regFiles.set(code, getJson(`${code}.json`).then(d => {
        const list = ((d && d.items) || []).filter(it => it && it.x && it.y).map(it => toCx(code, it));
        loaded.set(code, list); return list;
      }).catch(() => { regFiles.delete(code); return []; }));
    }
    return regFiles.get(code);
  }
  const regLabel = (code) => ((nvIdx && nvIdx[code] && nvIdx[code].label) || code).replace(/^(\S+?)(특별자치시|특별자치도|특별시|광역시|도)\s/, '');

  /* ── 평형 ── */
  const pOf = (cx, g) => (cx.ps || []).find(p => p.g === +g) || null;
  const pyOf = (cx, g) => { const p = pOf(cx, g); return p ? p.py : CONFIG.toPyeong(+g); };
  /** 평형 표기 (🏷 표시 설정): 전용84 / 34평 / 전용84·34평 */
  function gText(cx, g, mode = st.sh.py) { return mode === 'py' ? `${pyOf(cx, g)}평` : mode === 'both' ? `전용${g}·${pyOf(cx, g)}평` : `전용${g}`; }
  const unitVal = (cx, g) => (st.f.unit === 'py' ? pyOf(cx, g) : +g);

  /* ── 기록 → 화면에 보일 줄 ── */
  const H = (cx) => (data[String(cx.n)] && data[String(cx.n)].h) || {};
  const ymsOf = (map) => Object.keys(map || {}).map(Number).filter(y => y && has(map[y])).sort((a, b) => b - a);
  /** 단지의 평형별 표시 값 [{ g, q, ym, dim }] — 기준 달이면 그 달(없으면 그 전 기록을 흐리게), 최신이면 가장 최근 기록 */
  function rowsOf(cx) {
    const out = [], h = H(cx);
    for (const g of Object.keys(h)) {
      const ys = ymsOf(h[g]); if (!ys.length) continue;
      let y = 0, dim = false;
      if (st.vm) { y = ys.find(x => x <= st.vm) || 0; dim = !!y && y !== st.vm; }
      else { y = ys[0]; dim = !!st.sh.old && y < ymAdd(NOW_YM, -OLD_M); }
      if (!y) continue;
      out.push({ g: +g, q: h[g][y], ym: y, dim });
    }
    return out.sort((a, b) => a.g - b.g);
  }
  /** 평형 필터(최소~최대)에 맞는 줄만 */
  function inGRange(cx, g) { const a = num(st.f.gMin), b = num(st.f.gMax), v = unitVal(cx, g); return (a == null || v >= a) && (b == null || v <= b); }
  function shownRows(cx) { return rowsOf(cx).filter(r => inGRange(cx, r.g) && passPrice(r)); }
  /** 대표 평형: 84㎡에 가장 가까운 줄 */
  function repOf(rows) {                                          // 대표 평형 (🏷 표시 → 대표 평형): 자동 = 84㎡에 가장 가까운 평형
    if (!rows.length) return null;
    const k = st.sh.rep;
    if (k === 'max') return rows.reduce((a, b) => (b.g > a.g ? b : a));
    if (k === 'min') return rows.reduce((a, b) => (b.g < a.g ? b : a));
    const t = +k || 84;
    return rows.slice().sort((a, b) => Math.abs(a.g - t) - Math.abs(b.g - t) || b.g - a.g)[0];
  }

  /* ── 필터 ── */
  const num = (v) => (v === '' || v == null || isNaN(+v) ? null : +v);
  function passPrice(r) {
    const f = st.f, s1 = num(f.sMin), s2 = num(f.sMax), i1 = num(f.iMin), i2 = num(f.iMax);
    if (s1 != null || s2 != null) { const s = r.q.s; if (s == null || (s1 != null && s < s1 * 10000) || (s2 != null && s > s2 * 10000)) return false; }
    if (i1 != null || i2 != null) { const iv = invOf(r.q); if (!iv || (i1 != null && iv.v < i1 * 10000) || (i2 != null && iv.v > i2 * 10000)) return false; }
    return true;
  }
  const priceFilterOn = () => ['sMin', 'sMax', 'iMin', 'iMax'].some(k => num(st.f[k]) != null);
  function passCx(cx) {
    const f = st.f;
    if (cx.id && hidAll().has(cx.id)) return false;
    if (f.dosi && cx.dosi) return false;
    if (!f.kinds.includes(KIND[cx.kind] ? cx.kind : 'A01')) return false;
    const hMin = num(f.hhMin), hMax = num(f.hhMax);
    if (cx.hh == null) { if (!f.hhNa && (hMin != null || hMax != null)) return false; }
    else if ((hMin != null && cx.hh < hMin) || (hMax != null && cx.hh > hMax)) return false;
    const yF = num(f.yFrom), yT = num(f.yTo);
    if (cx.yr != null && ((yF != null && cx.yr < yF) || (yT != null && cx.yr > yT))) return false;
    if (cx.yr == null && cx.kind !== 'B01' && (yF != null || yT != null)) return false;      // 연식을 모르는 기존 단지는 연식 필터를 걸면 뺌 (분양권은 '분양권' 체크로 고름)
    const gMin = num(f.gMin), gMax = num(f.gMax);
    if (gMin != null || gMax != null) {
      const gs = new Set([...(cx.ps || []).map(p => p.g), ...Object.keys(H(cx)).map(Number)]);
      if (gs.size && ![...gs].some(g => inGRange(cx, g))) return false;
    }
    if (f.priced || priceFilterOn()) { if (!shownRows(cx).length) return false; }
    return true;
  }
  const filterOn = () => { const f = st.f; return ['gMin', 'gMax', 'hhMax', 'yFrom', 'yTo', 'sMin', 'sMax', 'iMin', 'iMax'].some(k => num(f[k]) != null) || num(f.hhMin) !== 200 || f.kinds.length !== 3 || !f.hhNa || !f.dosi || f.priced; };

  /* ── 화면 ── */
  function css() {
    if ($('sm2Css')) return;
    const s = document.createElement('style'); s.id = 'sm2Css';
    s.textContent = `
#tab-smap > .panel{position:relative}
#tab-smap .sm2top{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-bottom:8px}
#tab-smap .sm2top h2{margin:0;font-size:18px}
#tab-smap .sm2bar{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:6px 0}
#tab-smap .sm2bar label{font-size:13px;display:inline-flex;gap:4px;align-items:center;white-space:nowrap}
#tab-smap .sm2bar input[type=number]{width:64px}
#tab-smap .sm2chip{display:inline-flex;align-items:center;gap:4px;padding:2px 4px 2px 10px;border:1px solid var(--line);border-radius:999px;background:var(--panel2);font-size:12.5px}
#tab-smap .sm2chip button{border:0;background:none;color:var(--sub);padding:0 4px;cursor:pointer;font-size:12px}
#tab-smap .sm2chip.ld{opacity:.6}
#tab-smap .sm2filt{border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--panel)}
#tab-smap .sm2filt .grp{display:inline-flex;flex-wrap:wrap;gap:4px;align-items:center;padding-right:10px;margin-right:4px;border-right:1px solid var(--line)}
#tab-smap .sm2filt .grp:last-of-type{border-right:0}
#tab-smap .sm2filt b{font-size:12.5px;color:var(--sub);font-weight:600}
#tab-smap .sm2filt.on{border-color:var(--accent)}
#tab-smap .sm2msg{font-size:12.5px;color:var(--sub);min-height:18px}
#tab-smap .sm2box{position:relative;border:1px solid var(--line);border-radius:12px;overflow:hidden;isolation:isolate}
#tab-smap .sm2map{position:relative;z-index:0;width:100%;height:calc(100vh - 330px);min-height:440px;background:#e9edf2}
#tab-smap .sm2float{position:absolute;z-index:20;display:flex;flex-direction:column;gap:6px;left:10px;top:10px}
#tab-smap .sm2float button{width:36px;height:36px;padding:0;border-radius:10px;border:1px solid #cfd5dd;background:#fff;color:#222;font-size:17px;box-shadow:0 1px 4px rgba(0,0,0,.18);cursor:pointer}
#tab-smap .sm2lv{position:absolute;z-index:20;left:10px;bottom:10px;max-width:calc(100% - 20px);background:rgba(255,255,255,.95);color:#333;border:1px solid #d5dae1;border-radius:8px;padding:4px 8px;font-size:11.5px;line-height:1.7;box-shadow:0 1px 4px rgba(0,0,0,.15)}
#tab-smap .sm2lv i{display:inline-block;width:10px;height:10px;border-radius:3px;margin:0 2px 0 6px;vertical-align:-1px}
#tab-smap .sm2pop{position:absolute;z-index:30;top:10px;left:56px;width:430px;max-width:calc(100% - 66px);max-height:calc(100% - 20px);overflow:auto;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 12px;box-shadow:0 8px 24px rgba(0,0,0,.35);font-size:13px}
#tab-smap .sm2pop[hidden]{display:none}
#tab-smap .sm2pop .hd{display:flex;gap:6px;align-items:flex-start}
#tab-smap .sm2pop .hd b{font-size:15px;line-height:1.3}
#tab-smap .sm2pop .hd small{display:block;color:var(--sub);font-size:12px}
#tab-smap .sm2pop table{width:100%;border-collapse:collapse;margin:6px 0;font-size:12.5px}
#tab-smap .sm2pop th,#tab-smap .sm2pop td{border-bottom:1px solid var(--line);padding:3px 3px;text-align:center}
#tab-smap .sm2pop th{color:var(--sub);font-weight:500;white-space:nowrap}
#tab-smap .sm2pop td.g{text-align:left;white-space:nowrap;font-weight:700}
#tab-smap .sm2pop td.g small{display:block;font-weight:400;color:var(--sub);font-size:11px}
#tab-smap .sm2pop tr.out{opacity:.5}
#tab-smap .sm2pop input.e{width:62px;padding:3px 4px;text-align:right}
#tab-smap .sm2pop input.e.m{width:84px;text-align:left}
#tab-smap .sm2pop input.e.bad{border-color:#ef4444;background:rgba(239,68,68,.12)}
#tab-smap .sm2pop input.e.auto::placeholder{color:var(--sub);opacity:.9}
#tab-smap .sm2pop .ok{color:#16a34a;font-size:12px;margin-left:6px}
#tab-smap .sm2pop .nx{font-size:12px;color:var(--sub);margin:6px 0 0;line-height:1.5}
#tab-smap .sm2pop .hist td,#tab-smap .sm2pop .hist th{font-size:11.5px;padding:2px 3px}
#tab-smap .sm2regpop,#tab-smap .sm2shpop{position:absolute;z-index:40;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px;box-shadow:0 8px 24px rgba(0,0,0,.35);width:min(560px,calc(100vw - 30px));max-height:60vh;overflow:auto}
#tab-smap .sm2shpop{width:min(460px,calc(100vw - 30px));max-height:78vh}
#tab-smap .sm2shpop .row{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin:6px 0;font-size:13px}
#tab-smap .sm2shpop .row>b{min-width:78px;color:var(--sub);font-weight:600;font-size:12.5px}
#tab-smap .sm2shpop input[type=number]{width:60px}
#tab-smap .sm2shpop .pal i{display:inline-block;width:14px;height:14px;border-radius:3px;margin-right:2px;vertical-align:-2px}
#tab-smap .sm2regpop .gus{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:8px}
#tab-smap .sm2regpop .gus label{font-size:13px;white-space:nowrap}
#tab-smap .sm2regpop .gus small{color:var(--sub)}
/* 지도 위 라벨 — 모양은 js/smapstyles.js 의 디자인이 정함 (여기는 공통 틀) */
#sm2Map{--sf:'Pretendard',system-ui,sans-serif}
.sm2w{position:relative;cursor:pointer;font-family:var(--sf);user-select:none;-webkit-user-select:none;width:max-content;font-variant-numeric:tabular-nums}
.sm2w .pt{position:absolute;left:50%;bottom:0;width:9px;height:9px;margin-left:-4.5px;border-radius:50%;background:var(--lc,#475569);border:2px solid #fff;transform:translateY(50%);box-shadow:0 0 0 1px rgba(15,23,42,.35),0 1px 3px rgba(0,0,0,.35);z-index:2;transition:transform .12s}
.sm2w .bx{margin-bottom:9px;display:flex;flex-direction:column;align-items:center;transform:translate(var(--dx,0px),var(--dy,0px)) scale(var(--sc,1));transform-origin:50% 100%;touch-action:none;position:relative;z-index:1}
/* (2026-12-22③) 카카오는 라벨을 그릴 때 잰 크기로 기준점(점 위치)을 맞추고, 나중에 내용이 커져도(확대해서 세대수·평형 줄이 생기는 등) 다음 지도 이동 전까지 그대로 둠
   → 라벨이 계산한 자리에서 벗어나 선과 따로 놀고 겹쳐 보였음. 지도 위 틀은 크기 0으로 두고 라벨을 그 안에서 직접 위치시켜, 내용이 바뀌어도 기준점이 흔들리지 않게 함 */
#sm2Map .sm2w{width:0;height:0}
#sm2Map .sm2w>.bx{position:absolute;left:0;bottom:9px;margin:0;width:max-content;transform:translateX(-50%) translate(var(--dx,0px),var(--dy,0px)) scale(calc(var(--sc,1)*var(--ss,1)))}
.sm2w .fu{display:flex;flex-direction:column;align-items:center}
.sm2w .cp{display:none;align-items:center;gap:4px;height:19px;box-sizing:border-box;padding:0 4px 0 6px;border-radius:6px;background:#fff;color:#0f172a;border:1.5px solid var(--pc,#cbd5e1);font:700 11.5px/16px var(--sf);letter-spacing:-.3px;white-space:nowrap;box-shadow:0 1px 3px rgba(15,23,42,.3)}
.sm2w .cp b{background:var(--pc,#64748b);color:var(--pf,#fff);border-radius:4px;padding:0 4px;font-weight:800;line-height:14px}.sm2w .cp span:last-child{padding-right:2px}
.sm2w[data-k="2"] .fu{display:none}.sm2w[data-k="2"] .cp{display:flex}
.sm2w.hv[data-k="2"]:not(.drag) .fu{display:flex}.sm2w.hv[data-k="2"]:not(.drag) .cp{display:none}.sm2w.hv:not(.drag){--ss:1!important}
#sm2Map.wt .sm2w:not(.m-dot)>.bx,#sm2Map.wt .sm2w>.ln,#sm2Map .sm2w.nw>.bx,#sm2Map .sm2w.nw>.ln,#sm2Map .sm2w.so>.bx,#sm2Map .sm2w.so>.ln{visibility:hidden!important}
@keyframes sm2In{from{opacity:0}to{opacity:1}}.sm2w>.bx.in{animation:sm2In .22s ease-out}
.sm2w.sel .cp{outline:3px solid #ff3b30;outline-offset:1px}
.sm2w .ln{position:absolute;left:50%;bottom:-1px;height:2px;border-radius:2px;background:var(--lc,#475569);transform-origin:0 50%;display:none;pointer-events:none;box-shadow:0 0 0 1px rgba(255,255,255,.85);opacity:.8;transition:opacity .12s}
.sm2w .ln::after{content:'';position:absolute;right:-3px;top:50%;width:6px;height:6px;margin-top:-3px;border-radius:50%;background:inherit;box-shadow:0 0 0 1px rgba(255,255,255,.85)}
#sm2Map.hv .sm2w .ln{opacity:.22}
#sm2Map .sm2w.hv .ln,#sm2Map .sm2w.sel .ln{opacity:1;height:3px;bottom:-1.5px}
.sm2w.hv .pt{transform:translateY(50%) scale(1.5);box-shadow:0 0 0 2px var(--lc,#475569),0 1px 4px rgba(0,0,0,.45)}
.sm2w.hv .bdx{filter:brightness(1.06)}
#sm2Map .sm2w.ar .bx,#sm2Map .sm2w.ar .ln{display:none!important}
#sm2Map .sm2w.ar .pt{width:7px;height:7px;margin-left:-3.5px;background:#9ca3af;border:1.5px solid #fff;opacity:.7;box-shadow:0 0 0 .5px rgba(0,0,0,.25)}
#sm2Map .sm2w.ar.hv .pt{opacity:1;transform:translateY(50%) scale(1.4)}
.sm2w.drag .bx{cursor:grabbing;filter:drop-shadow(0 4px 8px rgba(0,0,0,.35))}
.sm2w.pn .nmx{background:var(--pc)!important;color:var(--pf)!important}
.sm2w.pb .bdx{border-color:var(--pc)!important;box-shadow:0 0 0 2px var(--pc),0 2px 6px rgba(0,0,0,.25)!important}
.sm2w.m-dot .bx,.sm2w.m-dot .ln{display:none}
.sm2w.m-dot .pt{width:var(--d,8px);height:var(--d,8px);margin-left:calc(var(--d,8px) / -2);background:var(--c,#1f2a37);opacity:.9}
.sm2w.m-dot.has .pt{border-color:#111;border-width:2px;opacity:1}
.sm2w.sel .bdx{outline:3px solid #ff3b30;outline-offset:1px}
.sm2w.sel .pt{background:#ff3b30}
.sm2me{width:14px;height:14px;border-radius:50%;background:#1a73e8;border:3px solid #fff;box-shadow:0 0 0 6px rgba(26,115,232,.25)}
/* 크게 보기 · 캡처 모드 */
#tab-smap .sm2box.fs{position:fixed;inset:0;z-index:400;border-radius:0;border:0}
#tab-smap .sm2box.fs .sm2map{height:100vh!important;min-height:0}
#tab-smap .sm2box.cap .sm2float,#tab-smap .sm2box.cap .sm2pop{display:none!important}
#tab-smap .sm2capx{position:absolute;z-index:30;top:8px;right:8px;opacity:.28;border-radius:8px;font-size:12px;padding:3px 8px;background:#fff;color:#222;border:1px solid #ccc}
#tab-smap .sm2capx:hover{opacity:1}
#tab-smap .sm2warn{display:inline-block;background:rgba(245,158,11,.95);color:#111;font-size:12px;font-weight:600;padding:0 9px;border-radius:999px}
#tab-smap .sm2warn.i{background:rgba(127,127,127,.18);color:var(--text);font-weight:500}
#tab-smap .sm2warn[hidden]{display:none}
/* 🖼 크게 그리기 */
#tab-smap .sm2box.fs.big{overflow:auto}
#tab-smap .sm2box.fs.big .sm2map{width:var(--bw)!important;height:var(--bh)!important;min-height:0}
#tab-smap .sm2box.big .sm2float,#tab-smap .sm2box.big .sm2pop{display:none!important}
#tab-smap .sm2bigbar{position:fixed;z-index:450;top:10px;left:50%;transform:translateX(-50%);display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:12px;padding:8px 12px;box-shadow:0 6px 20px rgba(0,0,0,.45);font-size:13px;max-width:calc(100vw - 20px)}
#tab-smap .sm2bigbar[hidden]{display:none}
#tab-smap .sm2bigbar .w{color:#f59e0b}#tab-smap .sm2bigbar .ok{color:#16a34a}
/* 디자인 고르기 창 */
#tab-smap .sm2gal{position:fixed;inset:0;z-index:500;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px}
#tab-smap .sm2gal[hidden]{display:none}
#tab-smap .sm2gal .in{background:var(--panel);border:1px solid var(--line);border-radius:14px;width:min(1100px,100%);max-height:92vh;display:flex;flex-direction:column;box-shadow:0 10px 40px rgba(0,0,0,.5)}
#tab-smap .sm2gal .hd{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line)}
#tab-smap .sm2gal .hd button.on{background:var(--accent);color:var(--on-accent,#fff);border-color:var(--accent)}
#tab-smap .sm2gal .gr{overflow:auto;padding:12px 14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));grid-auto-rows:max-content;gap:10px;min-height:0}
#tab-smap .sm2gal .cardd{border:1px solid var(--line);border-radius:10px;overflow:hidden;cursor:pointer;background:var(--panel2);display:flex;flex-direction:column}
#tab-smap .sm2gal .cardd.on{border:2px solid var(--accent)}
#tab-smap .sm2gal .pv{background:#e9edf2;min-height:118px;display:flex;align-items:center;justify-content:center;padding:12px 6px;overflow:hidden;flex:none}
#tab-smap .sm2gal .pv .sm2w{cursor:pointer}
#tab-smap .sm2gal .pv .sm2w .pt,#tab-smap .sm2gal .pv .sm2w .ln{display:none}
#tab-smap .sm2gal .ft{display:flex;align-items:center;gap:6px;padding:6px 8px;font-size:12.5px;flex:none}
#tab-smap .sm2gal .ft b{font-weight:700}#tab-smap .sm2gal .wy{margin:0;padding:0 9px 8px;font-size:12px;line-height:1.4;color:var(--sub);word-break:keep-all}
#tab-smap .sm2gal .ft .star{border:0;background:none;font-size:17px;padding:0 2px;cursor:pointer;color:#f5b301}
#tab-smap .sm2gal .ft small{color:var(--sub)}
/* 가격 색 편집 */
#tab-smap .sm2col .bands{display:flex;flex-wrap:wrap;gap:4px 8px;margin:6px 0}
#tab-smap .sm2col .bands label{display:inline-flex;align-items:center;gap:3px;font-size:12px;white-space:nowrap}
#tab-smap .sm2col .bands input[type=color]{width:26px;height:22px;padding:0;border:1px solid var(--line);border-radius:4px;background:none}
#tab-smap .sm2col .prs{display:flex;flex-wrap:wrap;gap:6px}
#tab-smap .sm2col .prs button{display:inline-flex;align-items:center;gap:4px;font-size:12px}
#tab-smap .sm2col .prs i{display:inline-block;width:6px;height:12px}
#tab-smap .sm2shpop details{border-top:1px solid var(--line);margin-top:6px;padding-top:4px}
#tab-smap .sm2shpop summary{cursor:pointer;font-weight:600;font-size:13px;padding:4px 0}
/* 찾기 · 지역 · 작업 줄 */
#tab-smap .sm2find{position:relative;flex:1 1 260px;max-width:380px}
#tab-smap .sm2find input{width:100%}
#tab-smap .sm2fdrop{position:absolute;z-index:60;left:0;right:0;top:calc(100% + 4px);background:var(--panel);border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.35);max-height:60vh;overflow:auto;padding:4px}
#tab-smap .sm2fdrop .fh{font-size:11.5px;color:var(--sub);padding:4px 8px 2px}
#tab-smap .sm2fdrop button{display:block;width:100%;text-align:left;border:0;background:none;padding:5px 8px;border-radius:6px;white-space:normal;line-height:1.35}
#tab-smap .sm2fdrop button:hover{background:var(--hover,rgba(127,127,127,.12))}
#tab-smap .sm2fdrop small{color:var(--sub)}#tab-smap .sm2fdrop small.no{color:#f59e0b}
#tab-smap .sm2fdrop .fo{display:flex;gap:4px;align-items:center;font-size:12px;color:var(--sub);padding:6px 8px;border-top:1px solid var(--line);margin-top:4px}
#tab-smap .tg{display:inline-block;font-size:10px;font-weight:700;padding:0 4px;border-radius:3px;background:#475569;color:#fff;margin-left:2px;vertical-align:1px}
#tab-smap .sm2regs{font-size:12.5px;color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
#tab-smap .sm2regs b{color:var(--text);font-weight:600}
#tab-smap .sm2regs.ch{display:inline-flex;flex-wrap:wrap;gap:4px;align-items:center;white-space:normal;overflow:visible}
#tab-smap .sm2rc{font-size:12px;padding:2px 9px;border-radius:999px;border:1px solid var(--accent);background:rgba(127,127,127,.08);color:var(--text);font-weight:600;cursor:pointer;line-height:1.5}
#tab-smap .sm2rc.part{border-style:dashed}
#tab-smap .sm2rc.off{border-color:var(--line);color:var(--sub);text-decoration:line-through;opacity:.65;font-weight:400}
#tab-smap .sm2arpop{position:absolute;z-index:40;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px;box-shadow:0 8px 24px rgba(0,0,0,.35);width:min(620px,calc(100vw - 30px));max-height:70vh;overflow:auto;font-size:13px}
#tab-smap .sm2arpop[hidden]{display:none}
#tab-smap .sm2arpop .rg{border:1px solid var(--line);border-radius:10px;margin:8px 0 0;padding:6px 8px;background:var(--panel2)}
#tab-smap .sm2arpop .rg.off{opacity:.75}
#tab-smap .sm2arpop .rh{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center}
#tab-smap .sm2arpop .rh>label{font-weight:700;font-size:13.5px;display:inline-flex;gap:5px;align-items:center}
#tab-smap .sm2arpop .rh small{color:var(--sub)}
#tab-smap .sm2arpop .ds{display:flex;flex-wrap:wrap;gap:3px 12px;margin-top:6px;padding-top:6px;border-top:1px dashed var(--line)}
#tab-smap .sm2arpop .ds label{font-size:12.5px;white-space:nowrap;display:inline-flex;gap:3px;align-items:center}
#tab-smap .sm2arpop .ds label.z{opacity:.5}
#tab-smap .sm2arpop .ds label.dis{opacity:.4}
#tab-smap .sm2arpop .ds small{color:var(--sub)}
#tab-smap .sm2arpop input[type=search]{width:130px}
#tab-smap .sm2regpop .gus button.on{border-color:var(--accent)}
#tab-smap .sm2act{margin:4px 0 6px}
#tab-smap .sm2act button.on,#tab-smap .sm2float button.on{background:var(--accent);color:var(--on-accent,#fff);border-color:var(--accent)}
/* 지도 + 목록 표 */
#tab-smap .sm2wrap{display:block}
#tab-smap .sm2wrap.wl{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:10px;align-items:start}
#tab-smap .sm2list{border:1px solid var(--line);border-radius:12px;background:var(--panel);padding:8px;display:flex;flex-direction:column;max-height:calc(100vh - 330px);min-height:440px}
#tab-smap .sm2list .lh{display:flex;gap:6px;align-items:center;margin-bottom:4px;font-size:12.5px}
#tab-smap .sm2list .lh input[type=search]{flex:1;min-width:0}
#tab-smap .sm2list .lt{overflow:auto;flex:1}
#tab-smap .sm2list table{width:100%;border-collapse:collapse;font-size:12px}
#tab-smap .sm2list th{position:sticky;top:0;background:var(--panel2);color:var(--sub);font-weight:500;padding:3px;cursor:pointer;white-space:nowrap;z-index:1}
#tab-smap .sm2list td{border-bottom:1px solid var(--line);padding:2px 3px;text-align:center;white-space:nowrap}
#tab-smap .sm2list td.l,#tab-smap .sm2list th.l{text-align:left;white-space:normal}
#tab-smap .sm2list td.l a{color:var(--text);text-decoration:none;font-weight:600}
#tab-smap .sm2list td.l a:hover{text-decoration:underline}
#tab-smap .sm2list tr.dim td{opacity:.75}
#tab-smap .sm2list input.li{width:52px;padding:2px 3px;text-align:right}
#tab-smap .sm2list input.li.bad{border-color:#ef4444}
/* ✨ 정렬 · 공용 창 */
#tab-smap .sm2arrpop{position:absolute;z-index:35;left:56px;top:150px;width:300px;max-width:calc(100% - 66px);background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:8px 10px;box-shadow:0 8px 24px rgba(0,0,0,.35);font-size:13px}
#tab-smap .sm2arrpop .ab{display:flex;flex-direction:column;gap:4px;margin:6px 0}
#tab-smap .sm2arrpop .ab button{text-align:left;padding:5px 8px;white-space:normal;line-height:1.3}
#tab-smap .sm2arrpop .ab small{display:block;color:var(--sub);font-size:11.5px}
#tab-smap .sm2arrpop .pr{display:flex;gap:4px;align-items:stretch}#tab-smap .sm2arrpop .pr button{flex:1}
#tab-smap .sm2arrpop .row{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;font-size:12.5px}
#tab-smap .sm2dlg{position:fixed;inset:0;z-index:520;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px}
#tab-smap .sm2dlg[hidden]{display:none}
#tab-smap .sm2dlg .in{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 16px;width:min(720px,100%);max-height:90vh;overflow:auto;box-shadow:0 10px 40px rgba(0,0,0,.5);font-size:13px}
#tab-smap .sm2dlg h3{margin:0 0 8px;font-size:16px}
#tab-smap .sm2dlg ul.sm{margin:4px 0 8px;padding-left:18px;line-height:1.7}
#tab-smap .sm2dlg .tw{max-height:44vh;overflow:auto;border:1px solid var(--line);border-radius:8px;margin:6px 0 10px}
#tab-smap .sm2dlg table{width:100%;border-collapse:collapse;font-size:12px}
#tab-smap .sm2dlg th,#tab-smap .sm2dlg td{border-bottom:1px solid var(--line);padding:3px 6px;text-align:right;white-space:nowrap}
#tab-smap .sm2dlg th.l,#tab-smap .sm2dlg td.l{text-align:left}
#tab-smap .sm2dlg th{position:sticky;top:0;background:var(--panel2);color:var(--sub);font-weight:500}
#tab-smap .sm2dlg .fm{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px}
#tab-smap .sm2dlg .fm label{display:flex;flex-direction:column;gap:3px;font-size:12.5px;color:var(--sub)}
#tab-smap .sm2dlg .opscope{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center;margin:4px 0 6px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--panel2)}
#tab-smap .sm2dlg .opscope small{color:var(--sub)}
#tab-smap .sm2dlg .hr{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid var(--line)}
.sm2w.flash .bdx{animation:sm2fl .55s ease-in-out 4}
@keyframes sm2fl{0%,100%{outline:3px solid rgba(255,59,48,0);outline-offset:2px}50%{outline:3px solid #ff3b30;outline-offset:4px}}
@media (max-width:1100px){#tab-smap .sm2wrap.wl{display:block}#tab-smap .sm2list{margin-top:10px;max-height:60vh;min-height:0}}
#tab-smap .sm2foldb{display:inline-flex}#tab-smap .sm2filt.fold{display:none}
@media (min-width:701px){#tab-smap .sm2top{display:none}}
@media (max-width:700px){#tab-smap .sm2map{height:calc(100vh - 300px);min-height:380px}
  #tab-smap .sm2pop{position:fixed;left:0;right:0;bottom:0;top:auto;width:auto;max-width:none;max-height:72vh;border-radius:14px 14px 0 0;z-index:200}
  #tab-smap .sm2pop input.e{width:54px}#tab-smap .sm2pop input.e.m{width:64px}
  #tab-smap .sm2gal{padding:0}#tab-smap .sm2gal .in{max-height:100vh;height:100vh;border-radius:0}#tab-smap .sm2gal .gr{grid-template-columns:repeat(2,minmax(0,1fr))}}`;
    document.head.appendChild(s);
  }
  function html() {
    const f = st.f, ck = (k) => (f.kinds.includes(k) ? 'checked' : '');
    root.innerHTML = `
<section class="panel">
  <div class="sm2top"><h2>시세지도</h2><span class="hint" style="margin:0">네이버 단지 위에 내가 적은 호가를 보는 지도 · 라벨을 누르면 호가를 적고, 끌면 옮겨요</span></div>
  <div class="sm2bar">
    <span class="sm2find"><input type="search" id="sm2Find" placeholder="🔎 지역·단지 찾기 (예: 동안구, 평촌 래미안)" autocomplete="off"><div class="sm2fdrop" id="sm2FDrop" hidden></div></span>
    <button id="sm2RegBtn" class="mini" title="시·도 → 시군구를 골라 그곳으로 이동">🗺 지역 이동</button>
    <button id="sm2ArBtn" class="mini" title="시군구·동(법정동)별로 단지를 켜고 꺼요 — 끈 곳은 작은 회색 점으로">🏘 지역별 보기</button>
    <span id="sm2Chips" class="sm2regs"></span>
    <span class="grow"></span>
    <label title="최신 기록 = 평형마다 가장 최근에 적은 호가 · 달을 고르면 그 달 호가 (그 달 기록이 없으면 그 전 기록을 흐리게)">기준 달 <select id="sm2Vm"></select></label>
    <label title="라벨 디자인 (☆ 즐겨찾기한 것만 · 전체는 🎨 디자인 고르기)">디자인 <select id="sm2Ds"></select></label>
    <button id="sm2GalBtn" class="mini" title="39가지 디자인을 미리 보고 고르기">🎨 디자인 고르기</button>
    <button id="sm2ShBtn" class="mini" title="평형 표기 · 숫자 모양 · 보일 값 · 크기 · 글꼴 · 가격 색 · 라벨 위치">🏷 표시</button>
  </div>
  <div class="sm2bar sm2act"><button id="sm2FoldBtn" class="mini sm2foldb" title="필터 펴기·접기">필터 ▾</button><button id="sm2OpBtn" class="mini" title="한판정리에 넣어 둔 단지의 최근 호가를 빈 칸에 넣어요 (누르면 미리보기)">🔄 한판정리 호가 넣기</button>
    <button id="sm2AddBtn" class="mini" title="검색에 없는 단지를 지도에 직접 추가">➕ 단지 추가</button><button id="sm2HidBtn" class="mini" hidden></button>
    <span class="grow"></span><button id="sm2ListBtn" class="mini" title="지금 화면의 단지를 표로 보고 바로 입력">📋 목록 표</button>
    <button id="sm2XlOut" class="mini" title="불러온 지역의 호가 기록을 엑셀로">⬇ 엑셀 받기</button><button id="sm2XlIn" class="mini" title="엑셀로 고친 호가를 올리기 (미리보기 후 반영)">⬆ 엑셀 올리기</button><input type="file" id="sm2XlFile" accept=".xlsx,.xls,.csv" hidden></div>
  <div class="sm2filt sm2bar" id="sm2Filt">
    <span class="grp"><b>평형</b>
      <select id="sm2Unit" title="평형을 전용면적(㎡) 또는 평(공급 기준)으로"><option value="m2">전용㎡</option><option value="py">평</option></select>
      <input type="number" id="sm2GMin" min="0" placeholder="최소" value="${esc(f.gMin)}"> ~ <input type="number" id="sm2GMax" min="0" placeholder="최대" value="${esc(f.gMax)}"></span>
    <span class="grp"><b>세대수</b>
      <input type="number" id="sm2HMin" min="0" step="50" placeholder="최소" value="${esc(f.hhMin)}"> ~ <input type="number" id="sm2HMax" min="0" step="50" placeholder="최대" value="${esc(f.hhMax)}">
      <label title="세대수 자료가 없는 단지도 보여 줘요"><input type="checkbox" id="sm2HNa" ${f.hhNa ? 'checked' : ''}> 모름 포함</label></span>
    <span class="grp"><b>연식</b>
      <input type="number" id="sm2YF" min="1950" max="2100" placeholder="시작" value="${esc(f.yFrom)}"> ~ <input type="number" id="sm2YT" min="1950" max="2100" placeholder="끝" value="${esc(f.yTo)}"> <small class="hint" style="margin:0">년</small></span>
    <span class="grp"><b>종류</b>
      <label><input type="checkbox" data-kind="A01" ${ck('A01')}> 아파트</label>
      <label><input type="checkbox" data-kind="A04" ${ck('A04')}> 재건축</label>
      <label><input type="checkbox" data-kind="B01" ${ck('B01')}> 분양권</label>
      <label title="이름에 '도시형'·'생활형'이 붙은 도시형 생활주택을 지도에서 뺍니다"><input type="checkbox" id="sm2Dosi" ${f.dosi ? 'checked' : ''}> 도시형·생활형 숨기기</label></span>
    <span class="grp"><b>시세</b>
      <label title="호가를 적어 둔 단지만 보여 줘요" style="margin-right:8px"><input type="checkbox" id="sm2Priced" ${f.priced ? 'checked' : ''}> 시세 있는 단지만</label>
      <span>매매</span> <input type="number" id="sm2SMin" min="0" step="0.5" placeholder="억" value="${esc(f.sMin)}"> ~ <input type="number" id="sm2SMax" min="0" step="0.5" placeholder="억" value="${esc(f.sMax)}">
      <span style="margin-left:6px">투자금</span> <input type="number" id="sm2IMin" step="0.5" placeholder="억" value="${esc(f.iMin)}"> ~ <input type="number" id="sm2IMax" step="0.5" placeholder="억" value="${esc(f.iMax)}"></span>
    <button id="sm2FReset" class="mini">필터 초기화</button>
  </div>
  <div class="sm2msg"><span id="sm2Msg"></span> <span class="sm2warn" id="sm2Warn" hidden></span></div>
  <div class="sm2wrap" id="sm2Wrap"><div class="sm2box">
    <div class="sm2map" id="sm2Map"></div>
    <div class="sm2float"><button id="sm2Me" title="내 위치로">📍</button><button id="sm2Fit" title="불러온 지역 전체 보기">⤢</button><button id="sm2Fs" title="지도 크게 보기 (Esc = 돌아가기)">⛶</button><button id="sm2Cap" title="📷 캡처 모드 — 버튼을 숨기고 지도·라벨·범례만 (Esc = 끝내기)">📷</button><button id="sm2Big" title="🖼 크게 그려 PDF로 저장 — 구 전체처럼 단지가 많을 때, 화면보다 큰 그림에 라벨을 겹침 없이 다 놓아요">🖼</button><button id="sm2Arr" title="✨ 라벨 정렬 — 펼치기 · 줄 세우기 · 격자 · 가격순">✨</button><button id="sm2Rst" title="옮긴·정렬한 라벨을 모두 원위치로">↺</button></div>
    <button class="sm2capx" id="sm2CapX" hidden>캡처 끝내기 ✕</button>
    <div class="sm2bigbar" id="sm2BigBar" hidden></div>
    <div class="sm2lv" id="sm2Lv"></div>
    <div class="sm2pop" id="sm2Pop" hidden></div>
    <div class="sm2arrpop" id="sm2ArrPop" hidden></div>
  </div><aside class="sm2list" id="sm2List" hidden></aside></div>
  <div class="sm2regpop" id="sm2RegPop" hidden></div>
  <div class="sm2arpop" id="sm2ArPop" hidden></div>
  <div class="sm2shpop" id="sm2ShPop" hidden></div>
  <div class="sm2gal" id="sm2Gal" hidden></div>
  <div class="sm2dlg" id="sm2Dlg" hidden></div>
</section>`;
    $('sm2Unit').value = f.unit === 'py' ? 'py' : 'm2';
  }
  /** 기준 달 목록: 최신 기록 + 기록이 있는 달 + 이번 달 */
  function fillVm() {
    const ys = new Set([NOW_YM]);
    for (const k of Object.keys(data)) for (const g of Object.keys((data[k] && data[k].h) || {})) Object.keys(data[k].h[g]).forEach(y => ys.add(+y));
    if (st.vm) ys.add(st.vm);
    const list = [...ys].filter(Boolean).sort((a, b) => b - a);
    $('sm2Vm').innerHTML = '<option value="0">최신 기록</option>' + list.map(y => `<option value="${y}">${Math.floor(y / 100)}년 ${y % 100}월</option>`).join('');
    $('sm2Vm').value = String(st.vm || 0);
  }

  /* ── 지역 (항상 자동: 화면에 보이는 시군구를 불러오고, 6곳이 넘으면 화면에서 가장 먼 지역부터 내림) ── */
  function chips() {
    const el = $('sm2Chips'); if (!el) return;
    if (!st.codes.length) { el.innerHTML = '<span class="hint" style="margin:0">지역 없음 — 📍 내 위치 · 🗺 지역 이동 · 🔎 찾기</span>'; return; }
    const n = st.codes.reduce((a, c) => a + ((loaded.get(c) || []).length), 0), short = (c) => regLabel(c).replace(/^\S+시\s/, ''), h = hidAll();
    el.classList.add('ch');
    el.innerHTML = `<span>보이는 지역:</span> ${st.codes.map(c => { const off = h.has('r:' + c), part = !off && dongsOff(c) > 0;
      return `<button type="button" class="sm2rc${off ? ' off' : part ? ' part' : ''}" data-rc="${c}" title="${esc(regLabel(c))} — 누르면 ${off ? '다시 보여요' : '이 지역 단지를 숨겨요 (작은 회색 점)'}${part ? ` · 숨긴 동 ${dongsOff(c)}곳 (🏘 지역별 보기)` : ''}">${esc(short(c))}${loaded.has(c) ? '' : '…'}${part ? ' ◐' : ''}</button>`; }).join('')}
      <small>(단지 ${n.toLocaleString()}개)</small>`;
    el.title = '';
    arBtn();
  }
  const regCen = new Map();
  function centerOf(code) {
    if (regCen.has(code)) return regCen.get(code);
    const l = loaded.get(code); if (!l || !l.length) return null;
    const c = { lat: l.reduce((a, x) => a + x.lat, 0) / l.length, lng: l.reduce((a, x) => a + x.lng, 0) / l.length }; regCen.set(code, c); return c;
  }
  /** 6곳이 넘으면 지금 화면에 걸친 지역(keep)은 두고, 화면 가운데에서 가장 먼 지역부터 내림 */
  function trimRegions(keep) {
    if (st.codes.length <= MAX_REG || !map) return;
    const c = map.getCenter(), cy = c.getLat(), cxl = c.getLng();
    const far = (code) => { const p = centerOf(code); return p ? (p.lat - cy) ** 2 + (p.lng - cxl) ** 2 : 1e9; };
    while (st.codes.length > MAX_REG) {
      const cand = st.codes.filter(x => !keep.has(x)), pool = cand.length ? cand : st.codes.slice();
      const out = pool.sort((a, b) => far(b) - far(a))[0];
      st.codes = st.codes.filter(x => x !== out); dropRegion(out);
    }
    save();
  }
  async function addRegion(code, opt = {}) {
    await index();
    if (!nvIdx[code]) { if (!opt.quiet) U.toast(`${regLabel(code)} 지역은 네이버 단지 목록이 아직 없어요.`); return false; }
    if (!st.codes.includes(code)) { st.codes.push(code); save(); }
    chips();
    if (!loaded.has(code)) say(`${regLabel(code)} 단지 불러오는 중…`);
    await regionFile(code);
    trimRegions(opt.keep || new Set([code]));
    chips(); redraw();
    if (opt.fit) fitTo([code]);
    return true;
  }
  function dropRegion(code) {
    for (const cx of loaded.get(code) || []) { const o = ovs.get(cx.id); if (o) { if (o === hovO) hover(o, false); ovMap(o, null); ovs.delete(cx.id); } }
    if (cur && cur.code === code && !cur.custom) closePop(true);
  }
  /** 지역으로 이동: 불러온 뒤 그 지역 단지가 다 보이게 */
  async function goRegion(code) {
    if (typeof RegSync !== 'undefined') RegSync.pick(code);          // 다른 탭도 이 지역으로 열리게
    $('sm2RegPop').hidden = true;
    const ok = await addRegion(code, { quiet: true });
    if (ok) { fitTo([code]); return; }
    const lab = (nvIdx[code] && nvIdx[code].label) || ((await Kit.regions()).get(code) || []).slice(1, 3).join(' ');
    if (!lab || !geocoder) return;
    geocoder.addressSearch(lab, (rs, stt) => { if (stt === kakao.maps.services.Status.OK && rs[0]) { map.setLevel(6); map.setCenter(KMap.LL({ lat: +rs[0].y, lng: +rs[0].x })); } });
    U.toast(`${lab}: 네이버 단지 목록이 아직 없는 지역이라 단지 라벨은 안 나와요. ${typeof Access === 'undefined' || Access.isOwner() ? '(가이드·설정의 수집 버튼으로 "단지 목록"을 올리면 나와요)' : '(준비되는 대로 추가돼요)'}`);
  }
  function fitTo(codes) {
    let cs = codes.flatMap(c => (loaded.get(c) || []).filter(passCx)); const on = cs.filter(cx => !areaOff(cx)); if (on.length) cs = on;     // 켠 지역 단지 위주로
    const pts = cs.map(cx => ({ lat: cx.lat, lng: cx.lng }));
    if (pts.length > 1) KMap.fit(map, pts); else if (pts.length) { map.setCenter(KMap.LL(pts[0])); map.setLevel(4); }
  }
  function placePop(p, btn) {
    const b = btn.getBoundingClientRect(), host = root.querySelector('.panel').getBoundingClientRect();
    const w = p.offsetWidth || 400;
    p.style.left = Math.max(0, Math.min(b.left - host.left, host.width - w)) + 'px'; p.style.top = (b.bottom - host.top + 6) + 'px';
  }
  function regPop() {
    const p = $('sm2RegPop'), list = Object.entries(nvIdx || {}).map(([code, v]) => ({ code, label: v.label || code, n: v.n || 0 }));
    const sidoOf = (l) => l.split(/\s+/)[0];
    const sidos = [...new Set(list.map(x => sidoOf(x.label)))], cs = p.dataset.sido || sidoOf((nvIdx[st.codes[0]] || {}).label || '') || sidos[0] || '';
    p.innerHTML = `<div class="sm2bar" style="margin:0"><b>지역 이동</b><select id="sm2Sido">${sidos.map(s0 => `<option${s0 === cs ? ' selected' : ''}>${esc(s0)}</option>`).join('')}</select>
      <span class="hint" style="margin:0">누르면 그 지역으로 이동해요 · 네이버 단지 목록이 올라간 지역</span><span class="grow"></span><button class="mini" data-close="1">닫기 ✕</button></div>
      <div class="gus">${list.filter(x => sidoOf(x.label) === cs).map(x => `<button class="mini${st.codes.includes(x.code) ? ' on' : ''}" data-go="${x.code}">${esc(x.label.replace(/^\S+\s/, ''))} <small>${x.n}</small></button>`).join('')}</div>`;
    placePop(p, $('sm2RegBtn'));
  }
  /** 좌표 → 지역코드 (카카오 행정구역 → 네이버 목록 코드, 코드가 다르면 이름으로) */
  const ptMemo = new Map();
  function regionAt(lat, lng) {
    const k = lat.toFixed(3) + ',' + lng.toFixed(3);
    if (ptMemo.has(k)) return Promise.resolve(ptMemo.get(k));
    return new Promise(res => {
      if (!geocoder) return res(null);
      geocoder.coord2RegionCode(lng, lat, (rs, s) => {
        let code = null;
        if (s === kakao.maps.services.Status.OK) {
          const b = rs.find(x => x.region_type === 'B') || rs[0];
          if (b) {
            code = String(b.code || '').slice(0, 5);
            if (!nvIdx[code] && typeof RegFix !== 'undefined' && nvIdx[RegFix.newCode(code)]) code = RegFix.newCode(code);   // 2026.12 예전 광주·전남 코드 → 새 코드
            if (!nvIdx[code]) {                              // 코드가 다르면 (예: 새로 바뀐 구) 이름으로 맞춤
              const want = (((typeof RegFix !== 'undefined' && RegFix.sidoName(b.region_1depth_name, b.region_2depth_name)) || String(b.region_1depth_name || '').slice(0, 2)) + ' ' + String(b.region_2depth_name || '')).replace(/\s+/g, '');
              const hit = Object.entries(nvIdx).find(([, v]) => { const l = String(v.label || ''); return (l.slice(0, 2) + ' ' + l.replace(/^\S+\s/, '')).replace(/\s+/g, '') === want; });
              code = hit ? hit[0] : null;
            }
          }
        }
        ptMemo.set(k, code); res(code);
      });
    });
  }
  /** 지도를 옮기면: 가운데 + 네 변 가운데의 시군구를 불러옴 */
  async function autoRegions() {
    if (!map || autoBusy || map.getLevel() > 7) return;
    autoBusy = true;
    try {
      await index();
      const b = map.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast(), c = map.getCenter();
      const y0 = sw.getLat(), y1 = ne.getLat(), x0 = sw.getLng(), x1 = ne.getLng(), my = (y0 + y1) / 2, mx = (x0 + x1) / 2, iy = (y1 - y0) * 0.1, ix = (x1 - x0) * 0.1;
      const pts = [[c.getLat(), c.getLng()], [y1 - iy, mx], [y0 + iy, mx], [my, x0 + ix], [my, x1 - ix], [y1 - iy, x0 + ix], [y1 - iy, x1 - ix], [y0 + iy, x0 + ix], [y0 + iy, x1 - ix]];
      const codes = [];
      for (const [la, ln] of pts) { const code = await regionAt(la, ln); if (code && !codes.includes(code)) codes.push(code); }
      const keep = new Set(codes);
      for (const code of codes.slice(0, MAX_REG)) if (!st.codes.includes(code)) await addRegion(code, { quiet: true, keep });
      trimRegions(keep); chips();
      if (!codes.length) say('지도 가운데 지역은 네이버 단지 목록이 아직 없어요. ' + (typeof Access === 'undefined' || Access.isOwner() ? '(가이드·설정의 수집 버튼으로 "단지 목록"을 올리면 나와요)' : '(준비되는 대로 추가돼요)'));
    } finally { autoBusy = false; }
  }

  /* ── 지도 그리기 ── */
  function say(t) { const m = $('sm2Msg'); if (m) m.textContent = t || ''; }
  const modeOf = (lv0) => { const lv = lv0 + (big ? big.d : 0); return lv >= LV_DOT ? 'dot' : lv >= LV_NAME ? 'name' : 'full'; };     // 🖼 크게 그리기 중에는 원래 단계의 라벨 모양 그대로
  const AGE = [['#16a34a', '5년↓'], ['#2563eb', '10년↓'], ['#1e3a8a', '20년↓'], ['#64748b', '30년↓'], ['#8b5e3c', '30년↑'], ['#7c3aed', '분양권']];
  function ageColor(cx) {                       // 연식 색 (분양권 보라 · 5년 이내 초록 · 10년 파랑 · 20년 남색 · 30년 회색 · 그 이상 갈색)
    if (cx.kind === 'B01' || cx.yr == null) return AGE[5][0];
    const a = NOW_Y - cx.yr;
    return a <= 5 ? AGE[0][0] : a <= 10 ? AGE[1][0] : a <= 20 ? AGE[2][0] : a <= 30 ? AGE[3][0] : AGE[4][0];
  }
  function dotSize(cx) { const h = cx.hh || 0; return h >= 2000 ? 18 : h >= 1000 ? 15 : h >= 500 ? 12 : h >= 300 ? 10 : 8; }
  /** 짧은 평형 글자: 49 / 21평 / 49·21평 */
  const gShort = (cx, g) => (st.sh.py === 'py' ? `${pyOf(cx, g)}평` : st.sh.py === 'both' ? `${g}·${pyOf(cx, g)}평` : `${g}`);
  /** 긴 이름 줄이기 (N글자 넘으면 …) */
  function shortName(nm) { const n = +st.sh.cut || 0, t = String(nm || '').replace(/\s*아파트$/, ''); return n && t.length > n ? t.slice(0, n - 1) + '…' : t; }
  /** 한 평형 줄 → 디자인에 넘길 값 */
  function rowCtx(cx, r) {
    const q = r.q, iv = invOf(q), ratio = q.s && q.r != null ? q.r / q.s * 100 : null;
    const paint = stl.col.tgt.chip !== false, c = paint ? colorOfQ(q) : '#64748b';
    const h = H(cx)[r.g] || {}, ys = ymsOf(h).sort((a, b) => a - b), prev = ys.filter(y => y < r.ym);
    const pS = prev.slice().reverse().map(y => h[y]).find(x => x.s != null), pR = prev.slice().reverse().map(y => h[y]).find(x => x.r != null);
    const pz = SS ? SS.pastel(c) : { bg: '#f1f5f9', fg: '#111' };
    const sup = (t) => (st.sh.src ? `<sup style="font-size:8px;opacity:.85;margin-left:1px">${t}</sup>` : ''), src = q.src || {};
    return { sP: fmt(q.s), rP: fmt(q.r), iP: iv ? fmt(iv.v) : '', sk: !!q.sk, rx: src.r === 'x',      // 새 디자인(js/cxlabels.js)용: 표시 없는 숫자
      g: r.g, gt: gText(cx, r.g), gs: gShort(cx, r.g), sT: fmt(q.s) + (q.sk ? sup('세') : ''), rT: fmt(q.r) + (src.r === 'x' ? sup('실') : ''), iT: iv ? fmt(iv.v) + (iv.man ? '✎' : '') : '',
      sN: q.s == null ? null : q.s / 10000, rN: q.r == null ? null : q.r / 10000, iN: iv ? iv.v / 10000 : null, ratio, ratioT: ratio == null ? '' : Math.round(ratio) + '%',
      col: c, fg: SS ? SS.fgOf(c) : '#fff', lite: SS ? SS.liteOf(c) : c, pbg: pz.bg, pfg: pz.fg, dim: r.dim,
      dS: q.s != null && pS ? (q.s - pS.s) / 10000 : null, dR: q.r != null && pR ? (q.r - pR.r) / 10000 : null,
      spark: ys.filter(y => y <= r.ym).slice(-6).map(y => (h[y].s == null ? null : h[y].s / 10000)) };
  }
  /** 단지 하나 → 디자인에 넘길 값 (mode 'name' 이면 대표 평형 한 줄만) */
  function ctxOf(cx, mode, rows) {
    const rep = repOf(rows), use = mode === 'name' ? (rep ? [rep] : []) : rows, rc = use.map(r => rowCtx(cx, r));
    const yy = cx.yr ? `'${String(cx.yr).slice(2)}` : '', hh = cx.hh ? cx.hh.toLocaleString() + '세대' : '';
    const sub = mode === 'full' ? (cx.kind === 'B01' && !cx.yr ? '입주 예정' : [cx.ym ? "'" + cx.ym : '', hh].filter(Boolean).join(' · ')) : '';
    return { nm: shortName(cx.nm), full: cx.nm, yy: mode === 'full' ? yy : '', ym: cx.ym ? "'" + cx.ym : '', hh: mode === 'full' ? hh : '', hhN: mode === 'full' ? cx.hh : 0, sub, age: ageColor(cx),
      kt: cx.kind === 'A04' ? '재건축' : cx.kind === 'B01' ? '분양권' : '', mode, show: { r: !!st.sh.showR, inv: !!st.sh.inv, ratio: !!st.sh.ratio },
      rows: rc, rep: rep ? rc[use.indexOf(rep)] || rowCtx(cx, rep) : null };
  }
  function fill(o, cx) {
    const rows = shownRows(cx), mode = o.mode || 'full';
    const sig = JSON.stringify([rows.map(r => [r.g, r.q, r.ym, r.dim]), mode, st.sh, stl.col, st.f.unit, !!o.ar]);
    if (o.sig === sig) return;
    o.sig = sig;
    const el = o.el, c = ctxOf(cx, mode, rows), rep = repOf(rows);
    const html = SS ? (rows.length ? SS.render(st.sh.design, c) : SS.bare(st.sh.design, c)) : esc(cx.nm);
    o.bx.innerHTML = `<div class="fu">${html}</div>${chip(cx, rep)}`;
    el.classList.toggle('has', !!rows.length);
    const pc = rep ? colorOfQ(rep.q) : '#cbd5e1';
    el.style.setProperty('--pc', pc); el.style.setProperty('--pf', SS ? SS.fgOf(pc) : '#fff');
    el.style.setProperty('--lc', rep ? pc : '#64748b');                 // 선·점 색 = 라벨의 가격 색 (시세 없으면 회색)
    el.classList.toggle('pn', !!rep && !!stl.col.tgt.name); el.classList.toggle('pb', !!rep && !!stl.col.tgt.bd);
    el.style.setProperty('--d', dotSize(cx) + 'px');
    el.style.setProperty('--c', st.sh.dot === 'age' ? ageColor(cx) : rep ? pc : '#cbd5e1');
    o.el2.title = el.title = o.ar ? `${cx.nm}${cx.dn ? ' · ' + cx.dn : ''} — 🏘 숨긴 지역 (누르면 호가 창)` : `${cx.nm}${cx.dn ? ' · ' + cx.dn : ''}${rows.length ? '' : ' — 누르면 호가를 적어요'} (끌면 옮기기 · 두 번 누르면 원위치)`;
    o.size = null;
    sync(o);
  }
  /** 자리가 모자랄 때 쓰는 한 줄 라벨: 이름 + 대표 평형 매매가 (없으면 전세가) */
  function chip(cx, rep) {
    const q = rep && rep.q, t = !q ? '' : q.s != null ? fmt(q.s) : q.r != null ? '전 ' + fmt(q.r) : '';
    return `<div class="cp"><span>${esc(shortName(cx.nm))}</span>${t ? `<b>${t}</b>` : ''}</div>`;
  }
  /* 단지 하나 = 지도 위 2층: 라벨 층(el · 위) + 선·점 층(el2 · 모든 라벨 밑) → 선·점이 다른 라벨 글씨를 가리지 않음 (2026-12-22) */
  const Z_DOT = 1, Z_LAB = 20, Z_HOV = 60;
  /** 라벨 층의 모양 표시(class·색)를 선·점 층에 그대로 옮김 */
  function sync(o) {
    o.el2.className = o.el.className.replace(/\b(drag|flash)\b/g, '');
    for (const v of ['--lc', '--c', '--d']) o.el2.style.setProperty(v, o.el.style.getPropertyValue(v));
  }
  function zOf(o) { o.ov.setZIndex(o.hv ? Z_HOV : Z_LAB + o.z); o.ov2.setZIndex(o.hv ? Z_HOV - 1 : o.ar ? 0 : Z_DOT); }
  function ovMap(o, m) { o.ov.setMap(m); o.ov2.setMap(m); }
  function build(cx) {
    const el = document.createElement('div'), el2 = document.createElement('div');
    el.className = el2.className = `sm2w k-${cx.kind}`;
    el.innerHTML = '<div class="bx"></div>';
    el2.innerHTML = '<i class="ln"></i><i class="pt"></i>';
    const o = { ov: null, ov2: null, el, el2, bx: el.firstChild, ln: el2.firstChild, mode: '', sig: '', cx, off: [0, 0], k: 0, auto: null, size: null, z: 3, hv: false, ar: false };
    [el, el2].forEach(x => x.classList.add('nw'));                    // 자리를 정한 뒤에 보여 줌 (겹친 채로 잠깐 보이지 않게)
    wireDrag(o);
    [el, el2].forEach(x => { x.addEventListener('mouseenter', () => hover(o, true)); x.addEventListener('mouseleave', () => hover(o, false)); });
    o.ov = new kakao.maps.CustomOverlay({ position: KMap.LL(cx), content: el, xAnchor: 0.5, yAnchor: 1, zIndex: Z_LAB, clickable: true });
    o.ov2 = new kakao.maps.CustomOverlay({ position: KMap.LL(cx), content: el2, xAnchor: 0.5, yAnchor: 1, zIndex: Z_DOT, clickable: true });
    return o;
  }
  /** 마우스를 올린 단지: 그 선·점만 진하게 + 맨 위로, 다른 선은 흐리게 (휴대폰은 누르면 .sel 로 같은 효과) */
  let hovO = null;
  function hover(o, on) {
    if (on && hovO && hovO !== o) hover(hovO, false);
    o.hv = on; o.el.classList.toggle('hv', on); o.el2.classList.toggle('hv', on);
    if (o.ov) zOf(o);
    hovO = on ? o : (hovO === o ? null : hovO);
    const m = $('sm2Map'); if (m) m.classList.toggle('hv', !!hovO && hovO.mode !== 'dot' && !hovO.ar);
  }
  function redraw() {
    opBadge();
    if (!map) return;
    const lv = map.getLevel(), b = map.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast();
    if (lv !== layLv && modeOf(lv) !== 'dot') wait(true);             // 단계가 바뀌면 라벨 내용도 달라짐 → 자리를 다시 정할 때까지 가림
    const dy = (ne.getLat() - sw.getLat()) * 0.15, dx = (ne.getLng() - sw.getLng()) * 0.15;
    const inB = (cx) => cx.lat >= sw.getLat() - dy && cx.lat <= ne.getLat() + dy && cx.lng >= sw.getLng() - dx && cx.lng <= ne.getLng() + dx;
    const all = allCx();
    const pass = all.filter(passCx), shown = pass.filter(cx => !areaOff(cx)), vis = shown.filter(inB);
    const gray = pass.length === shown.length ? [] : pass.filter(cx => areaOff(cx) && inB(cx)).slice(0, 1500);     // 🏘 숨긴 지역 단지 = 작은 회색 점
    let mode = modeOf(lv);
    if (mode === 'full' && vis.length > MAX_FULL) mode = 'name';
    const want = new Set([...vis, ...gray].map(cx => cx.id));
    for (const [id, o] of ovs) if (!want.has(id)) { if (o === hovO) hover(o, false); ovMap(o, null); ovs.delete(id); }
    let priced = 0;
    const put = (cx, m, ar) => {
      let o = ovs.get(cx.id), fresh = false;
      if (!o) { o = build(cx); ovs.set(cx.id, o); fresh = true; }
      if (o.mode !== m) { o.el.classList.remove('m-dot', 'm-name', 'm-full'); o.el.classList.add('m-' + m); o.mode = m; }
      if (o.ar !== ar) { o.ar = ar; o.el.classList.toggle('ar', ar); o.sig = ''; }
      fill(o, cx);
      if (fresh) ovMap(o, map);
      o.el.classList.toggle('sel', !!cur && cur.id === cx.id); sync(o);
      const hp = !ar && o.el.classList.contains('has'); if (hp) priced++;
      o.z = (cur && cur.id === cx.id) ? 9 : ar ? 1 : memPos.has(cx.id) ? 8 : hp ? 6 : m === 'dot' ? 2 : (cx.hh || 0) >= 1000 ? 4 : 3;     // 시세 있는 단지가 위로
      zOf(o);
    };
    for (const cx of vis) put(cx, mode, false);
    for (const cx of gray) put(cx, 'dot', true);
    legend(mode, lv, vis.length);
    $('sm2Filt').classList.toggle('on', filterOn());
    foldTxt();
    const hid = all.length - pass.length, arN = pass.length - shown.length;
    if (!st.codes.length) say('지역을 골라 주세요. 📍 내 위치를 누르거나 ＋ 지역에서 고르면 그 지역 네이버 단지가 나와요.');
    else if (st.codes.some(c => !loaded.has(c))) say('단지 불러오는 중…');
    else say(`불러온 단지 ${all.length.toLocaleString()}개 · 필터 통과 ${pass.length.toLocaleString()}개${hid ? ` (필터로 ${hid.toLocaleString()}개 숨김)` : ''}${arN ? ` · 🏘 숨긴 지역 ${arN.toLocaleString()}개 (회색 점)` : ''} · 화면 안 ${vis.length.toLocaleString()}개 (시세 있음 ${priced}개)`);
    queueLayout(); queueList();
  }
  function legend(mode, lv, n) {
    const box = $('sm2Lv'); if (!box) return;
    box.hidden = st.sh.legend === false;
    const head = { dot: '멀리: 점 (크기 = 세대수)', name: '중간: 대표 평형', full: '가까이: 평형별 호가' }[mode] + (mode === 'name' && modeOf(lv) === 'full' ? ` (화면 안 ${n}개라 줄임)` : '');
    const age = AGE.map(([c, t]) => `<i style="background:${c};border-radius:50%"></i>${t}`).join('');
    const nb = nBands(), used = new Set();
    for (const o of ovs.values()) { if (o.ar) continue; const rows = shownRows(o.cx); rows.forEach(r => { const v = colVal(r.q); if (v != null) used.add(bandOf(v)); }); }
    const idx = used.size ? [...used].sort((a, b) => a - b) : Array.from({ length: Math.min(nb, 8) }, (_, i) => i);
    const band = stl.col.off ? `<i style="background:${stl.col.one}"></i>한 가지 색` : idx.map(i => `<i style="background:${palAt(i)}"></i>${bandText(i)}`).join('');
    const showAge = mode !== 'dot' || st.sh.dot === 'age', showBand = mode !== 'dot' || st.sh.dot !== 'age';
    const lg = mode !== 'dot' && typeof CxLabels !== 'undefined' && /^N\d/.test(st.sh.design) ? CxLabels.legendOf(st.sh.design) : null;      // 새 디자인: 그림·모양이 뜻하는 것
    const mean = !lg ? '' : lg.marks ? `<br>모양 ${lg.items.map(([, t, h]) => `${h}${t}`).join(' ')}` : lg.note ? `<br><span style="color:#444">${esc(lg.note)}</span>` : '';
    box.innerHTML = `<b>${esc(head)}</b>` + mean + (showBand ? `<br>${COL_BY[stl.col.by][0]} ${band}` : '') + (showAge ? `<br>연식 ${age}` : '') +
      `<br><span style="color:#666">흐린 값 = ${st.vm ? '기준 달보다 전 기록' : `${OLD_M}개월 넘은 기록`} · 라벨은 끌어서 옮겨요</span>${mode === 'dot' ? '' : '<br><span id="sm2LvS" style="color:#666">라벨 자리 정하는 중…</span>'}`;
  }

  /* ── 자동 정렬: 라벨끼리·점·버튼 자리와 겹치지 않게 놓고, 멀어지면 가는 선으로 이음 ── */
  function queueLayout() { clearTimeout(layT); layT = setTimeout(() => layout(), 60); }
  function zones(W, Hh) {                                         // 지도 위 버튼·범례 자리 (라벨이 피함)
    const host = $('sm2Map').getBoundingClientRect(), out = [];
    ['.sm2float', '#sm2Lv', '.sm2pop:not([hidden])'].forEach(sel => { const e = root.querySelector(sel); if (e && !e.hidden && e.offsetParent) { const r = e.getBoundingClientRect(); out.push({ x0: r.left - host.left - 4, y0: r.top - host.top - 4, x1: r.right - host.left + 4, y1: r.bottom - host.top + 4 }); } });
    if (!root.querySelector('.sm2box.cap')) out.push(...LabFree.zoomZones(map, W, Hh));     // 카카오 확대·축소 버튼
    return out;
  }
  /** 라벨 자리 정하기 (2026-12-24 — 자리 계산은 js/labfree.js 의 arrange 를 홈·휴대폰 지도와 함께 씀)
   *  ① 라벨끼리는 절대 안 겹침 (여백 3px) · 버튼 자리·화면 밖으로도 안 나감
   *  ② 선이 다른 라벨을 지나가거나, 선끼리 엇갈리거나, 라벨이 다른 단지 점을 덮지 않는 자리를 고름
   *  ③ 라벨은 하나도 숨기지 않음 — 붐비는 곳만 조금 작게(0.85배) → 이름 + 대표 매매가 한 줄로 줄임 (🏷 표시 → "붐비면 작게" 로 끌 수 있음 · 마우스를 올리면 원래 모양)
   *  남은 얽힘은 가만히 있는 동안 몇 번 더 다듬음. opt.deep = ✨ 라벨 정리(옮긴 위치는 무시하고 더 오래) · opt.ret = 위치만 돌려줌 */
  let lastClash = 0, lastShort = 0, moreT = null, waitT = null, layLv = 0;
  const KS = [1, .85, 1, .85];                                        // 모양 번호 → 배율 (0 원래 · 1 조금 작게 · 2 한 줄 · 3 한 줄 작게)
  /** 확대·축소하는 순간엔 라벨을 가렸다가 자리를 정한 뒤 보여 줌 (만약을 위해 1.5초 뒤엔 꼭 보임) */
  function wait(on) { const m = $('sm2Map'); clearTimeout(waitT); if (!m) return; m.classList.toggle('wt', on); if (on) waitT = setTimeout(() => m.classList.remove('wt'), 1500); }
  /** 라벨 크기 재기 — 내용이 바뀐 라벨만 */
  function sizes(list) {
    const a = list.filter(o => !o.size); if (!a.length) return;
    a.forEach(o => { o.el.dataset.k = 0; }); a.forEach(o => { o.size = { f: [o.bx.offsetWidth, o.bx.offsetHeight] }; });
    a.forEach(o => { o.el.dataset.k = 2; }); a.forEach(o => { o.size.c = [o.bx.offsetWidth, o.bx.offsetHeight]; o.el.dataset.k = o.k > 1 ? 2 : 0; });
  }
  function layout(opt = {}) {
    const res = new Map(); clearTimeout(moreT); moreT = null;
    if (!map || !map.getProjection || typeof LabFree === 'undefined') return res;
    const proj = map.getProjection(), mapEl = $('sm2Map'), W = mapEl.clientWidth, H = mapEl.clientHeight, sc = +st.sh.sc || 1, lv = map.getLevel(), on = [];
    if (!W || !H) return res; layLv = lv;
    for (const o of ovs.values()) {
      [o.el, o.el2].forEach(x => x.classList.remove('nw'));
      if (o.mode === 'dot' || o.ar) { if (!opt.ret) setOff(o, [0, 0], 0); continue; }
      const p = proj.containerPointFromCoords(KMap.LL(o.cx)), man = opt.deep || (st.sh.autoWhen === 'move' && arrIds.has(o.cx.id)) ? null : memPos.get(o.cx.id) || null, inn = p.x >= 0 && p.y >= 0 && p.x <= W && p.y <= H;
      [o.el, o.el2].forEach(x => x.classList.toggle('so', !inn));                                  // 단지가 화면 밖 → 라벨도 가림 (화면 안 라벨과 겹치거나 가장자리에서 잘리지 않게)
      if (!inn) { if (!opt.ret) setOff(o, man || [0, 0], 0); continue; }
      on.push({ o, p, man, me: !!cur && cur.id === o.cx.id, pri: (cur && cur.id === o.cx.id ? 1e7 : 0) + (man ? 5e6 : 0) + (o.el.classList.contains('has') ? 1e6 : 0) + (o.cx.hh || 0) });
    }
    on.sort((a, b) => b.pri - a.pri); sizes(on.map(q => q.o));
    const N = on.length, z = zones(W, H), fit = st.sh.fit !== false; if (!N) { lastClash = lastShort = 0; if (!opt.ret) { clashMsg(); wait(false); } return res; }
    const items = on.map((q, i) => {
      const o = q.o, k = 1.5 - i / N, [w, h] = o.size.f, [cw, ch] = o.size.c, f = [[w * sc, h * sc, 0]];
      if (fit && !q.me) { f.push([w * sc * KS[1], h * sc * KS[1], 50 * k]); if (cw * ch < w * h * .85) f.push([cw * sc, ch * sc, 110 * k], [cw * sc * KS[3], ch * sc * KS[3], 150 * k]); }      // 줄인 값: 큰 단지일수록 덜 줄임
      const it = { x: q.p.x, y: q.p.y, f }, at = (d, a) => [q.p.x + d[0] - f[a][0] / 2, q.p.y - 9 + d[1] - f[a][1], a];
      if (q.man) it.pin = at(q.man, Math.min(q.man[2] || 0, f.length - 1)); else if (!opt.deep && o.auto && o.auto[3] === lv && o.auto[2] < f.length) it.at = at(o.auto, o.auto[2]);
      return it;
    });
    const LM = +st.sh.lmax || 140, base = { W, H, up: 9, len: LM < 120 ? 40 : LM > 180 ? 130 : 70, cross: st.sh.noX === false ? 40 : 200 };
    const go = (ms, list, zz) => LabFree.arrange({ ...base, zones: zz || z, items: list || items, ms });
    let r = go(big ? 1500 : opt.deep ? 400 : N > 90 ? 110 : 80), sq = 1;
    /* 가장 짧게 줄여도 다 못 놓으면(휴대폰에서 구 전체를 볼 때 등) 라벨 전체를 조금씩 더 작게 — 숨기거나 겹치지는 않음 */
    for (const s of [.8, .65, .5, .4]) { if (r) break; sq = s; const l2 = items.map(it => ({ x: it.x, y: it.y, f: it.f.map(q => [q[0] * s, q[1] * s, q[2]]) })); r = go(150, l2) || (s < .6 ? go(150, l2, []) : null); }
    if (!r) { wait(false); return res; }
    const apply = (r1, soft) => {
      lastClash = r1.bad; lastShort = 0;
      r1.at.forEach((a, i) => {
        const q = on[i], d = [Math.round((a.x0 + a.x1) / 2 - q.p.x), Math.round(a.y1 + 9 - q.p.y), a.k, lv]; if (a.k) lastShort++;
        if (opt.ret) { res.set(q.o.cx.id, d.slice(0, 3)); return; }
        if (!q.man) q.o.auto = sq < 1 ? null : d;                    // 끌어 옮긴 라벨은 자리가 겹쳐 잠깐 비켜도 기억한 위치는 그대로
        if (soft && Math.hypot(d[0] - q.o.off[0], d[1] - q.o.off[1]) > 2) { q.o.bx.classList.remove('in'); void q.o.bx.offsetWidth; q.o.bx.classList.add('in'); }
        setOff(q.o, d, a.k, sq);
      });
      if (!opt.ret) clashMsg();
    };
    apply(r); if (!opt.ret) wait(false);
    /* 얽힌 곳이 남았으면 가만히 있는 동안 몇 번 더 다듬음 */
    let n = 0, cost = r.cost, last = r;
    const more = () => {
      moreT = null; if (!map || root.hidden || document.hidden || map.getLevel() !== lv || n++ >= 5 || on.some(q => !q.o.el.isConnected || q.o.el.classList.contains('drag'))) return;
      items.forEach((it, i) => { if (!it.pin) { const a = last.at[i]; it.at = [a.x0, a.y0, a.k]; } });
      const r2 = go(big ? 500 : 90); if (!r2) return;
      if (r2.cost < cost * .99) { cost = r2.cost; last = r2; apply(r2, true); }
      if (last.bad) moreT = setTimeout(more, 320);
    };
    if (!opt.ret && r.bad && sq === 1) moreT = setTimeout(more, 260);
    return res;
  }
  /** 위쪽 알림: ②를 못 지킨 라벨 수 */
  function clashMsg() {
    const b = $('sm2Warn'); if (!b) return;
    b.hidden = !lastClash && !lastShort; b.classList.toggle('i', !lastClash);
    b.textContent = (lastClash ? `⚠ 선·점이 라벨에 가린 곳 ${lastClash} — 확대하면 사라져요 (구 전체는 🖼 크게 그리기)` : '') + (lastClash && lastShort ? ' · ' : '') + (lastShort ? `붐비는 라벨 ${lastShort}개는 작게 (마우스를 올리거나 확대하면 원래 모양)` : '');
    const l = $('sm2LvS'); if (l) l.textContent = `라벨 겹침 0 · 가린 선 ${lastClash}${lastShort ? ` · 작게 줄인 라벨 ${lastShort}` : ''}`;      // 크게 보기에서도 보이게 범례에도 한 줄
    if (big) bigBar();
  }
  /** 라벨을 점에서 (dx, dy)만큼 옮겨 그리고, 멀어지면 점과 라벨을 가는 선으로 이음 */
  function setOff(o, d, k, sq) {
    o.off = d; if (k != null) { o.k = k; o.sq = sq || 1; o.el.dataset.k = k > 1 ? 2 : 0; o.el.style.setProperty('--ss', KS[k] * o.sq); }
    o.el.style.setProperty('--dx', d[0] + 'px'); o.el.style.setProperty('--dy', d[1] + 'px');
    if (o.mode === 'dot') { o.ln.style.display = 'none'; return; }
    if (!o.size) sizes([o]);
    const sc = (+st.sh.sc || 1) * KS[o.k] * (o.sq || 1), [w0, h0] = o.k > 1 ? o.size.c : o.size.f, w = w0 * sc, h = h0 * sc;
    const x0 = d[0] - w / 2, x1 = d[0] + w / 2, y1 = d[1] - 9, y0 = y1 - h;                      // 점 기준 라벨 상자 (라벨은 점보다 9px 위)
    const tx = Math.max(x0, Math.min(0, x1)), ty = Math.max(y0, Math.min(0, y1)), L = Math.hypot(tx, ty);
    if (o.mode === 'dot' || L < 12) { o.ln.style.display = 'none'; return; }
    o.ln.style.display = 'block'; o.ln.style.width = L + 'px'; o.ln.style.transform = `rotate(${Math.atan2(ty, tx)}rad)`;
  }
  /* ── 라벨 끌어 옮기기 (바로 끌기 · 두 번 누르면 원위치 · 위치 기억하기) ── */
  function wireDrag(o) {
    let st0 = null, moved = false, lastTap = 0;
    const stop = (e) => e.stopPropagation();
    ['mousedown', 'dblclick'].forEach(t => o.bx.addEventListener(t, stop));
    o.bx.addEventListener('touchstart', stop, { passive: true });                  // 라벨 위에서 끌면 지도 대신 라벨이 움직임
    o.bx.addEventListener('pointerdown', (e) => {
      if (o.mode === 'dot' || (e.button != null && e.button !== 0)) return;
      e.stopPropagation();
      st0 = { x: e.clientX, y: e.clientY, d: o.off.slice(), id: e.pointerId }; moved = false;
      try { o.bx.setPointerCapture(e.pointerId); } catch (er) { /* 무시 */ }
    });
    o.bx.addEventListener('pointermove', (e) => {
      if (!st0) return;
      const dx = e.clientX - st0.x, dy = e.clientY - st0.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      if (!moved) { moved = true; if (map) map.setDraggable(false); o.el.classList.add('drag'); o.ov.setZIndex(Z_HOV + 1); }
      setOff(o, [st0.d[0] + dx, st0.d[1] + dy]);
    });
    const up = (e) => {
      if (!st0) return;
      const was = moved; st0 = null; moved = false;
      if (map) map.setDraggable(true);
      o.el.classList.remove('drag'); zOf(o);
      if (was) { memPos.set(o.cx.id, o.off.slice()); arrIds.delete(o.cx.id); savePos(); queueLayout(); return; }
      const now = Date.now();
      if (now - lastTap < 320 && memPos.has(o.cx.id)) { memPos.delete(o.cx.id); arrIds.delete(o.cx.id); savePos(); queueLayout(); lastTap = 0; U.toast('라벨을 원위치로 돌렸어요.'); return; }
      lastTap = now;
      if (e.type === 'pointerup') openPop(o.cx);
    };
    o.bx.addEventListener('pointerup', up);
    o.bx.addEventListener('pointercancel', () => { st0 = null; moved = false; if (map) map.setDraggable(true); o.el.classList.remove('drag'); });
    o.el2.querySelector('.pt').addEventListener('click', (e) => { e.stopPropagation(); openPop(o.cx); });
  }
  function resetPos() { memPos.clear(); arrIds.clear(); Store.set(PKEY, {}); queueLayout(); U.toast('모든 라벨을 원위치(자동 정렬)로 돌렸어요.'); }

  /* ── 호가 입력 창 ── */
  function edRows(cx) {
    const gs = new Set([...(cx.ps || []).map(p => p.g), ...Object.keys(H(cx)).map(Number)]);
    (ed && ed.extra || []).forEach(g => gs.add(g));
    return [...gs].filter(g => g > 0).sort((a, b) => a - b);
  }
  function openPop(cx, ym) {
    if (cur && ed && cur.id === cx.id && !ym) return;                   // 이미 열려 있는 단지를 또 누르면 그대로 (적던 값 지킴)
    if (ed && ed.dirty && !(cur && cur.id === cx.id) && !confirm('적고 저장하지 않은 호가가 있어요. 저장하지 않고 다른 단지를 열까요?')) return;
    const keepExtra = ed && cur && cur.id === cx.id ? ed.extra : [];
    cur = cx; ed = { ym: ym || (ed && cur && ed.cx === cx.id ? ed.ym : 0) || st.vm || NOW_YM, dirty: false, extra: keepExtra, cx: cx.id, hist: ed && ed.cx === cx.id ? ed.hist : false };
    redraw(); drawEd();
  }
  function drawEd() {
    const cx = cur; if (!cx || !ed) return;
    const h = H(cx), ym = ed.ym, rows = edRows(cx);
    const yOpts = (() => { const s = new Set([NOW_YM, ym, ymAdd(NOW_YM, -1), ymAdd(NOW_YM, -2)]); Object.values(h).forEach(m => Object.keys(m).forEach(y => s.add(+y))); return [...s].sort((a, b) => b - a); })();
    const fRange = num(st.f.gMin) != null || num(st.f.gMax) != null;
    const tr = rows.map(g => {
      const q = (h[g] || {})[ym] || {}, p = pOf(cx, g), iv = invOf(q);
      const auto = q.inv == null && q.s != null && q.r != null ? eok(q.s - q.r) : '';
      return `<tr data-g="${g}"${fRange && !inGRange(cx, g) ? ' class="out"' : ''}><td class="g">${esc(gText(cx, g, 'both'))}<small>${p ? `${p.hh ? p.hh.toLocaleString() + '세대' : ''}${p.types.length ? ' · ' + esc(p.types.slice(0, 3).join(',')) : ''}` : '직접 추가'}</small></td>` +
        `<td><input class="e" data-k="s" inputmode="decimal" value="${eok(q.s)}" placeholder="억">${srcTag(q, 's')}</td><td><input class="e" data-k="r" inputmode="decimal" value="${eok(q.r)}" placeholder="억">${srcTag(q, 'r')}</td>` +
        `<td><input class="e${q.inv == null ? ' auto' : ''}" data-k="inv" inputmode="decimal" value="${q.inv != null ? eok(q.inv) : ''}" placeholder="${auto || '자동'}" title="비우면 매매−전세 자동 · 적으면 그 값이 우선"></td>` +
        `<td><input class="e m" data-k="memo" value="${esc(q.memo || '')}" placeholder="메모"></td></tr>`;
    }).join('');
    const hist = ed.hist ? histHtml(cx) : '';
    $('sm2Pop').innerHTML = `<div class="hd"><div style="flex:1"><b>${esc(cx.nm)}</b><small>${esc(regLabel(cx.code))} ${esc(cx.dn)}${cx.j ? ' ' + esc(cx.j) : ''} · ${KIND[cx.kind] || cx.kind} · ${cx.yr ? `${cx.yr}년 (${NOW_Y - cx.yr}년차)` : cx.kind === 'B01' ? '입주 예정' : '연식 모름'} · ${cx.hh ? cx.hh.toLocaleString() + '세대' : '세대수 모름'}</small></div>
        ${cx.custom ? '<button class="mini" data-pp="del" title="직접 추가한 단지 지우기">지우기</button>' : `<a class="btn mini" href="https://fin.land.naver.com/complexes/${encodeURIComponent(cx.n)}" target="_blank" rel="noopener" title="네이버페이 부동산">네이버</a>`}<button class="mini" data-pp="hide" title="이 단지를 지도에서 숨기기 (위쪽 '숨긴 단지'에서 되살려요)">숨기기</button><button class="mini" data-pp="close" title="닫기 (Esc)">✕</button></div>
      <div class="sm2bar" style="margin:6px 0 0"><label>기록할 달 <select id="sm2EdYm">${yOpts.map(y => `<option value="${y}"${y === ym ? ' selected' : ''}>${Math.floor(y / 100)}년 ${y % 100}월${y === NOW_YM ? ' (이번 달)' : ''}</option>`).join('')}</select></label>
        <label title="목록에 없는 달 고르기">다른 달 <input type="month" id="sm2EdYm2" style="width:140px"></label></div>
      ${rows.length ? `<table><tr><th style="text-align:left">평형</th><th>매매</th><th>전세</th><th>투자금</th><th>메모</th></tr>${tr}</table>` : '<p class="hint">평형 정보가 없어요. ＋ 평형 추가로 넣어 주세요.</p>'}
      <div class="bar" style="margin:4px 0 0;flex-wrap:wrap;gap:6px"><button class="primary" data-pp="save">저장</button><button data-pp="addg">＋ 평형 추가</button><button data-pp="clr" title="이 달에 적은 이 단지 호가를 모두 지움">이 달 지우기</button>
        ${cx.custom ? '' : '<button data-pp="op" title="이 단지의 한판정리 최신 호가를 입력 칸에 채워요 (확인 후 저장)">🔄 한판 호가</button>'}<button data-pp="hist">${ed.hist ? '지난 기록 닫기' : '지난 기록'}</button><span id="sm2EdOk" class="ok"></span></div>
      ${hist}
      <p class="nx">억 단위로 적어요 (예: 7.5). 투자금은 비우면 매매−전세로 자동 계산되고, 적으면 그 값을 써요(✎). 엑셀에서 <b>매매·전세·투자금·메모</b> 순서로 여러 줄을 복사해 칸에 붙여넣으면 아래로 채워져요. Enter = 아래 칸 · Ctrl+Enter = 저장</p>`;
    $('sm2Pop').hidden = false;
    markBad();
  }
  /** 값 출처 표시: 한 = 한판정리 · 3개월 = 지난 전세 호가 · 실 = 실거래 · 세낀 */
  function srcTag(q, k) {
    const s0 = (q && q.src) || {}, t = [];
    if (k === 's' && s0.s === 'o') t.push(['한', '한판정리 매매 호가']);
    if (k === 's' && q && q.sk) t.push(['세낀', '세 낀 매물만 있어 그 최저가']);
    if (k === 'r' && s0.r === 'o') t.push(['한', '한판정리 전세 호가']);
    if (k === 'r' && s0.r === 'o3') t.push([`${(q.rym || 0) % 100}월`, `이번 달 전세 호가가 없어 ${ymText(q.rym || 0)} 한판정리 전세 호가`]);
    if (k === 'r' && s0.r === 'x') t.push(['실', `전세 호가가 없어 최근 전세 실거래${q.rd ? ' (' + String(q.rd).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3') + ')' : ''}`]);
    return t.map(([a, b]) => `<span class="tg" title="${esc(b)}">${a}</span>`).join('');
  }
  function histHtml(cx) {
    const h = H(cx), gs = Object.keys(h).map(Number).sort((a, b) => a - b), ys = [...new Set(gs.flatMap(g => ymsOf(h[g])))].sort((a, b) => b - a);
    if (!ys.length) return '<p class="hint">아직 기록이 없어요.</p>';
    return `<table class="hist"><tr><th>달</th>${gs.map(g => `<th>${esc(gText(cx, g))}</th>`).join('')}</tr>${ys.map(y => `<tr><td>${ymText(y)}</td>${gs.map(g => { const q = h[g][y]; return `<td>${has(q) ? `${q.s != null ? eok(q.s) : '-'}/${q.r != null ? eok(q.r) : '-'}` : ''}</td>`; }).join('')}</tr>`).join('')}</table>`;
  }
  function markBad() {
    let bad = 0;
    $('sm2Pop').querySelectorAll('input.e:not(.m)').forEach(i => { const v = toMan(i.value); const b = i.value.trim() !== '' && (v == null || isNaN(v)); i.classList.toggle('bad', b); if (b) bad++; });
    $('sm2Pop').querySelectorAll('tr[data-g]').forEach(tr => {          // 투자금 자동 값 미리 보기
      const s = toMan(tr.querySelector('[data-k="s"]').value), r = toMan(tr.querySelector('[data-k="r"]').value), iv = tr.querySelector('[data-k="inv"]');
      iv.placeholder = s != null && r != null && !isNaN(s) && !isNaN(r) ? eok(s - r) : '자동';
      iv.classList.toggle('auto', !iv.value.trim());
    });
    return bad;
  }
  function saveEd(silent) {
    const cx = cur; if (!cx || !ed) return false;
    if (markBad()) { U.toast('숫자가 아닌 칸이 있어요 (빨간 칸). 억 단위 숫자로 적어 주세요. 예: 7.5'); return false; }
    const k = String(cx.n), ym = ed.ym, at = today();
    const rec = data[k] || { nm: cx.nm, code: cx.code, h: {} };
    rec.nm = cx.nm; rec.code = cx.code; rec.h = rec.h || {};
    let n = 0;
    $('sm2Pop').querySelectorAll('tr[data-g]').forEach(tr => {
      const g = tr.dataset.g, get = (key) => tr.querySelector(`[data-k="${key}"]`).value.trim();
      const s = toMan(get('s')), r = toMan(get('r')), inv = toMan(get('inv')), memo = get('memo');
      const old = (rec.h[g] || {})[ym];
      if (s == null && r == null && inv == null && !memo) { if (old) { delete rec.h[g][ym]; n++; } return; }
      const q = { s, r }; if (inv != null) q.inv = inv; if (memo) q.memo = memo;
      if (old && old.s === q.s && old.r === q.r && (old.inv ?? null) === (q.inv ?? null) && (old.memo || '') === (q.memo || '')) return;   // 그대로면 날짜도 그대로
      if (old && old.src) {                                                // 안 고친 칸은 출처(한판·실거래)를 그대로 둠
        const src = {};
        if (old.s === q.s && old.src.s) { src.s = old.src.s; if (old.sk) q.sk = true; }
        if (old.r === q.r && old.src.r) { src.r = old.src.r; if (old.rym) q.rym = old.rym; if (old.rd) q.rd = old.rd; }
        if (Object.keys(src).length) q.src = src;
      }
      const pd = ed.pend && ed.pend[g];                                     // [🔄 한판 호가]로 채운 칸은 출처를 남김
      if (pd) {
        const src = { ...(q.src || {}) };
        if (pd.s && q.s === pd.s.v) { src.s = pd.s.src; if (pd.s.sk) q.sk = true; }
        if (pd.r && q.r === pd.r.v) { src.r = pd.r.src; if (pd.r.rym) q.rym = pd.r.rym; if (pd.r.rd) q.rd = pd.r.rd; }
        if (Object.keys(src).length) q.src = src;
      }
      q.at = at;
      (rec.h[g] || (rec.h[g] = {}))[ym] = q; n++;
    });
    data[k] = rec; saveData();
    ed.dirty = false; ed.pend = null;
    if (!silent) { const ok = $('sm2EdOk'); if (ok) ok.textContent = n ? `✓ ${ymText(ym)} 저장했어요` : '바뀐 칸이 없어요'; }
    fillVm(); redraw();
    return true;
  }
  /** 엑셀에서 붙여넣기: 탭·줄바꿈으로 나뉜 값을 지금 칸부터 오른쪽·아래로 */
  function pasteGrid(e) {
    const t = e.target; if (!t.matches || !t.matches('#sm2Pop input.e')) return;
    const txt = (e.clipboardData || window.clipboardData).getData('text') || '';
    if (!/[\t\n]/.test(txt.trim())) return;
    e.preventDefault();
    const KS = ['s', 'r', 'inv', 'memo'], trs = [...$('sm2Pop').querySelectorAll('tr[data-g]')];
    const r0 = trs.indexOf(t.closest('tr')), c0 = KS.indexOf(t.dataset.k);
    txt.replace(/\r/g, '').replace(/\n+$/, '').split('\n').forEach((line, i) => {
      const tr = trs[r0 + i]; if (!tr) return;
      line.split('\t').forEach((v, j) => { const k = KS[c0 + j]; if (!k) return; const inp = tr.querySelector(`[data-k="${k}"]`); if (inp) inp.value = v.trim(); });
    });
    ed.dirty = true; markBad();
  }
  function closePop(force) {
    if (!force && ed && ed.dirty && !confirm('적고 저장하지 않은 호가가 있어요. 저장하지 않고 닫을까요?')) return;
    cur = null; ed = null; const p = $('sm2Pop'); if (p) { p.hidden = true; p.innerHTML = ''; } if (map) redraw();
  }
  function popAct(e) {
    const b = e.target.closest('[data-pp]'); if (!b) return;
    const a = b.dataset.pp;
    if (a === 'close') return closePop();
    if (a === 'hide') return hideCx(cur, true);
    if (a === 'op') return opFillEditor().catch(er => U.toast('한판정리 호가를 읽지 못했어요: ' + (er.message || er)));
    if (a === 'del') return delCustom(cur);
    if (a === 'save') return saveEd();
    if (a === 'hist') { ed.hist = !ed.hist; const d = ed.dirty; keepInputs(() => drawEd()); ed.dirty = d; return; }
    if (a === 'addg') {
      const t = prompt(`넣을 평형의 전용면적(㎡)을 적어 주세요. 예: 84\n(평으로 적으려면 숫자 뒤에 "평" — 예: 34평)`); if (!t) return;
      const m = String(t).trim().match(/^([\d.]+)\s*(평)?$/); if (!m) return U.toast('숫자로 적어 주세요. 예: 84 또는 34평');
      const g = m[2] ? Math.round(+m[1] * 3.3058 / 1.33) : Math.floor(+m[1]);
      if (!(g > 0 && g < 400)) return U.toast('평형이 너무 크거나 작아요.');
      if (edRows(cur).includes(g)) return U.toast(`${g}㎡ 줄은 이미 있어요.`);
      ed.extra = [...(ed.extra || []), g]; const d = ed.dirty; keepInputs(() => drawEd()); ed.dirty = d;
      U.toast(`${g}㎡ 줄을 넣었어요. 호가를 적고 저장하면 남아요.`); return;
    }
    if (a === 'clr') {
      const k = String(cur.n), h = (data[k] && data[k].h) || {}, ym = ed.ym;
      const n = Object.keys(h).filter(g => h[g][ym]).length;
      if (!n) { $('sm2Pop').querySelectorAll('input.e').forEach(i => { i.value = ''; }); ed.dirty = false; markBad(); return; }
      if (!confirm(`${cur.nm}의 ${Math.floor(ym / 100)}년 ${ym % 100}월 호가 ${n}줄을 지울까요? (다른 달 기록은 그대로)`)) return;
      Object.keys(h).forEach(g => { delete h[g][ym]; }); saveData(); ed.dirty = false; fillVm(); drawEd(); redraw(); U.toast('이 달 기록을 지웠어요.');
    }
  }
  /** 화면을 다시 그리는 동안 적던 값을 지킴 */
  function keepInputs(fn) {
    const v = {}; $('sm2Pop').querySelectorAll('tr[data-g]').forEach(tr => { v[tr.dataset.g] = {}; tr.querySelectorAll('input.e').forEach(i => { v[tr.dataset.g][i.dataset.k] = i.value; }); });
    fn();
    $('sm2Pop').querySelectorAll('tr[data-g]').forEach(tr => { const o = v[tr.dataset.g]; if (o) tr.querySelectorAll('input.e').forEach(i => { if (o[i.dataset.k] != null) i.value = o[i.dataset.k]; }); });
    markBad();
  }
  function changeYm(y) {
    if (!y || y === ed.ym) return;
    if (ed.dirty && !confirm('적고 저장하지 않은 호가가 있어요. 저장하지 않고 다른 달로 바꿀까요?')) { $('sm2EdYm').value = String(ed.ym); return; }
    ed.ym = y; ed.dirty = false; drawEd();
  }

  /* ── 🏷 표시 설정 ── */
  const FONTS = () => (typeof LabelKit !== 'undefined' && LabelKit.FONTS ? LabelKit.FONTS : [{ k: 'pretendard', name: '프리텐다드', fam: "'Pretendard', system-ui, sans-serif" }]);
  function applyFont() {
    const k = st.sh.font || 'pretendard', fam = typeof LabelKit !== 'undefined' && LabelKit.font ? LabelKit.font(k) : (FONTS().find(f => f.k === k) || FONTS()[0]).fam;
    const m = $('sm2Map'); if (m) m.style.setProperty('--sf', fam);
    root.style.setProperty('--sc', st.sh.sc || 1);
  }
  const dName = (id) => { const d = SS && SS.LIST.find(x => x.id === id); return d ? (d.g === 'M' ? `내 디자인 · ${d.name}` : `${id} ${d.name}`) : id; };
  function fillDs() {
    const sel = $('sm2Ds'); if (!sel) return;
    const ids = [...new Set([...(stl.fav || []), st.sh.design])].filter(id => SS && SS.LIST.some(d => d.id === id));
    sel.innerHTML = ids.map(id => `<option value="${id}">${esc(dName(id))}${stl.fav.includes(id) ? '' : ' (즐겨찾기 아님)'}</option>`).join('') + '<option value="__more">🎨 전체 디자인 보기…</option>';
    sel.value = st.sh.design;
  }
  function setDesign(id) { if (!SS || !SS.LIST.some(d => d.id === id)) return; st.sh.design = id; save(); fillDs(); refreshAll(); }
  function shPop() {
    const p = $('sm2ShPop'), s = st.sh, r = (name, v, t) => `<label><input type="radio" name="sm2_${name}" data-r="${name}" value="${v}" ${String(s[name]) === String(v) ? 'checked' : ''}> ${t}</label>`;
    const ck = (k, t, tip = '') => `<label${tip ? ` title="${esc(tip)}"` : ''}><input type="checkbox" data-sh="${k}" ${s[k] ? 'checked' : ''}> ${t}</label>`;
    const ids = [...new Set([...(stl.fav || []), s.design])];
    p.innerHTML = `<div class="sm2bar" style="margin:0"><b>🏷 표시</b><span class="grow"></span><button class="mini" data-close="1">닫기 ✕</button></div>
      <div class="row"><b>디자인</b><select data-sel="design">${ids.map(id => `<option value="${id}" ${id === s.design ? 'selected' : ''}>${esc(dName(id))}</option>`).join('')}</select><button class="mini" data-act="gal">🎨 전체 보기</button></div>
      <div class="row"><b>평형 표기</b>${r('py', 'm2', '전용 (전용84)')}${r('py', 'py', '평 (34평)')}${r('py', 'both', '둘 다')}</div>
      <div class="row"><b>숫자 모양</b>${r('num', '1', '8.3')}${r('num', '2', '8.30')}${r('num', '3', '8억3천')}</div>
      <div class="row"><b>보일 값</b><label><input type="checkbox" checked disabled> 매매</label>${ck('showR', '전세')}${ck('inv', '투자금', '✎ = 직접 적은 투자금')}${ck('ratio', '전세가율')}</div>
      <div class="row"><b>대표 평형</b><select data-sel="rep">${[['auto', '자동 (84에 가까운 평형)'], ['59', '59 근처'], ['74', '74 근처'], ['84', '84 근처'], ['max', '가장 큰 평형'], ['min', '가장 작은 평형']].map(([v, t]) => `<option value="${v}" ${s.rep === v ? 'selected' : ''}>${t}</option>`).join('')}</select><small class="hint" style="margin:0">중간 확대·한 평형 디자인에 써요</small></div>
      <div class="row"><b>크기</b><input type="range" data-sh="sc" min="0.7" max="1.5" step="0.05" value="${s.sc}" style="width:140px"> <span id="sm2ScV">${(+s.sc).toFixed(2)}배</span></div>
      <div class="row"><b>글꼴</b><select data-sel="font">${FONTS().map(f => `<option value="${f.k}" ${s.font === f.k ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></div>
      <div class="row"><b>긴 이름</b><select data-sel="cut">${[[0, '줄이지 않음'], [8, '8글자 넘으면 …'], [10, '10글자 넘으면 …'], [12, '12글자 넘으면 …']].map(([v, t]) => `<option value="${v}" ${+s.cut === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="row"><b>멀리 볼 때 점</b>${r('dot', 'price', '가격 색')}${r('dot', 'age', '연식 색')}</div>
      <div class="row"><b>기타</b>${ck('old', `${OLD_M}개월 넘은 호가 흐리게`)}${ck('legend', '범례 보이기')}</div>
      <div class="row"><b>라벨 위치</b>${ck('fit', '붐비면 작게', '자리가 모자란 곳의 라벨만 조금 작게 → 이름+대표 매매가 한 줄로 줄여서, 라벨끼리도 선과도 겹치지 않게 해요 (끄면 늘 원래 모양)')}${ck('noX', '선 엇갈림 줄이기', '선끼리 X자로 엇갈리는 자리를 되도록 피해요 (라벨끼리는 이 설정과 상관없이 절대 안 겹쳐요)')}${ck('keep', '위치 기억하기', '끌어 옮긴 위치를 저장해 새로고침·다른 기기에서도 그대로')}<button class="mini" data-act="rst">↺ 모두 원위치</button></div>
      <div class="row" title="자동 정렬이 라벨을 점에서 얼마나 멀리까지 보낼지 (짧을수록 선이 덜 엉키고, 길수록 라벨이 덜 겹쳐요)"><b>선 길이</b><select data-sel="lmax">${[[90, '짧게'], [140, '보통 (기본)'], [220, '길게']].map(([v, t]) => `<option value="${v}" ${+s.lmax === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <details id="sm2ColD" ${p.dataset.col ? 'open' : ''}><summary>🎨 가격 색</summary><div class="sm2col">${colHtml()}</div></details>`;
    placePop(p, $('sm2ShBtn'));
  }
  function colHtml() {
    const c = stl.col, nb = nBands(), sel = (v, t, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${t}</option>`;
    while (c.pal.length < nb) c.pal.push(c.pal[c.pal.length - 1] || '#94a3b8');
    return `<div class="row"><b>색 기준</b><select data-col="by">${Object.entries(COL_BY).map(([k, v]) => sel(k, v[0], c.by)).join('')}</select>
        <label title="가격 색 없이 한 가지 색으로"><input type="checkbox" data-col="off" ${c.off ? 'checked' : ''}> 끄기</label>${c.off ? `<input type="color" data-col="one" value="${c.one}">` : ''}</div>
      <div class="row"><b>프리셋</b><span class="prs">${Object.entries(SS ? SS.PRESETS : {}).map(([k, v]) => `<button class="mini${c.pre === k ? ' on' : ''}" data-pre="${k}">${v[1].slice(0, 6).map(x => `<i style="background:${x}"></i>`).join('')} ${v[0]}</button>`).join('')}</span></div>
      <div class="row"><b>구간</b><label><input type="radio" name="sm2_cm" data-col="mode" value="step" ${c.mode !== 'cuts' ? 'checked' : ''}> 시작·간격</label><label><input type="radio" name="sm2_cm" data-col="mode" value="cuts" ${c.mode === 'cuts' ? 'checked' : ''}> 경계 직접</label></div>
      ${c.mode === 'cuts' ? `<div class="row"><b></b><input data-col="cuts" value="${esc(c.cuts)}" placeholder="예: 3, 5, 7, 10, 15" style="width:200px"> <small class="hint" style="margin:0">${COL_BY[c.by][1]} · 쉼표로</small></div>`
        : `<div class="row"><b></b>시작 <input type="number" data-col="lo" step="0.5" value="${esc(c.lo)}">${COL_BY[c.by][1]} · 간격 <input type="number" data-col="w" step="0.5" min="0.5" value="${esc(c.w)}">${COL_BY[c.by][1]} · 칸 <button class="mini" data-act="band-">−</button> ${nb} <button class="mini" data-act="band+">＋</button></div>`}
      <div class="bands">${Array.from({ length: nb }, (_, i) => `<label><input type="color" data-band="${i}" value="${palAt(i)}"> ${esc(bandText(i))}</label>`).join('')}</div>
      <div class="row"><b>칠할 곳</b><label><input type="checkbox" data-tgt="chip" ${c.tgt.chip !== false ? 'checked' : ''}> 칩·숫자</label><label><input type="checkbox" data-tgt="name" ${c.tgt.name ? 'checked' : ''}> 이름 칸</label><label><input type="checkbox" data-tgt="bd" ${c.tgt.bd ? 'checked' : ''}> 테두리</label>
        <small class="hint" style="margin:0">점은 위 "멀리 볼 때 점"</small></div>
      <div class="row"><button class="mini" data-act="colreset">가격 색 기본값</button><small class="hint" style="margin:0">색 설정·즐겨찾기는 PC·휴대폰이 같이 써요</small></div>`;
  }
  function shChange(e) {
    const t = e.target, s = st.sh, c = stl.col;
    let redrawPop = t.type !== 'range' && t.type !== 'color' && t.type !== 'number' && !(t.dataset.col === 'cuts');
    if (t.dataset.r) s[t.dataset.r] = t.value;
    else if (t.dataset.sel) { s[t.dataset.sel] = t.dataset.sel === 'cut' || t.dataset.sel === 'lmax' ? +t.value : t.value; if (t.dataset.sel === 'font') applyFont(); if (t.dataset.sel === 'design') fillDs(); }
    else if (t.dataset.sh === 'sc') { s.sc = +t.value; const v = $('sm2ScV'); if (v) v.textContent = s.sc.toFixed(2) + '배'; applyFont(); }
    else if (t.dataset.sh) { s[t.dataset.sh] = t.checked; if (t.dataset.sh === 'keep') { if (s.keep) savePos(); else Store.set(PKEY, {}); } }
    else if (t.dataset.col) {
      const k = t.dataset.col;
      if (k === 'by') { c.by = t.value; const d = COL_DEF_RANGE[c.by]; c.lo = d[0]; c.w = d[1]; c.mode = 'step'; }
      else if (k === 'off') c.off = t.checked;
      else if (k === 'one') c.one = t.value;
      else if (k === 'mode') c.mode = t.value;
      else if (k === 'cuts') c.cuts = t.value;
      else if (k === 'lo' || k === 'w') { const v = +t.value; if (t.value === '' || isNaN(v) || (k === 'w' && v <= 0)) return; c[k] = v; }
      saveStyle();
      if (k === 'lo' || k === 'w' || k === 'cuts') { const b = $('sm2ShPop').querySelector('.bands'); if (b) b.innerHTML = Array.from({ length: nBands() }, (_, i) => `<label><input type="color" data-band="${i}" value="${palAt(i)}"> ${esc(bandText(i))}</label>`).join(''); }
    }
    else if (t.dataset.band != null) { c.pal[+t.dataset.band] = t.value; c.pre = ''; saveStyle(); }
    else if (t.dataset.tgt) { c.tgt[t.dataset.tgt] = t.checked; saveStyle(); }
    else return;
    save(); refreshAll(); if (t.dataset.sel === 'design') fillDs();
    if (redrawPop) shPop();
  }
  function shClick(e) {
    const p = $('sm2ShPop');
    if (e.target.closest('[data-close]')) { p.hidden = true; return; }
    const pre = e.target.closest('[data-pre]');
    if (pre) { const c = stl.col; c.pre = pre.dataset.pre; c.pal = presetPal(c.pre); if (c.mode !== 'cuts') { /* 칸 수 = 프리셋 색 수 */ } saveStyle(); refreshAll(); shPop(); return; }
    const a = e.target.closest('[data-act]'); if (!a) return;
    const k = a.dataset.act, c = stl.col;
    if (k === 'gal') { p.hidden = true; openGal(); }
    else if (k === 'rst') resetPos();
    else if (k === 'band+') { c.pal.push(c.pal[c.pal.length - 1]); saveStyle(); refreshAll(); shPop(); }
    else if (k === 'band-') { if (c.pal.length > 2) { c.pal.pop(); saveStyle(); refreshAll(); shPop(); } }
    else if (k === 'colreset') { stl.col = { ...DEF_COL, tgt: { ...DEF_COL.tgt }, pal: presetPal(DEF_COL.pre) }; saveStyle(); refreshAll(); shPop(); }
  }
  /** 표시 설정·기록이 바뀌면 라벨을 모두 다시 채움 */
  function refreshAll() { for (const o of ovs.values()) o.sig = ''; redraw(); if (cur && ed) { const d = ed.dirty; keepInputs(() => drawEd()); ed.dirty = d; } if (!$('sm2Gal').hidden) drawGal(); }

  /* ── 🎨 디자인 고르기 창 ── */
  let galG = 'all';
  /** 미리보기에 쓸 단지: 지금 연 단지 → 화면 안 시세가 가장 많은 단지 → 예시 단지 */
  function sampleCx() {
    if (cur && rowsOf(cur).length) return cur;
    let best = null, n = 0;
    for (const o of ovs.values()) { const k = shownRows(o.cx).length; if (k > n) { n = k; best = o.cx; } }
    if (best) return best;
    return null;
  }
  function sampleCtx() {
    const cx = sampleCx();
    if (cx) return ctxOf(cx, 'full', shownRows(cx).length ? shownRows(cx) : rowsOf(cx));
    const fake = { n: 0, nm: '예시 아파트', kind: 'A01', yr: 2009, ym: '09.04', hh: 1200, ps: [{ g: 59, py: 25 }, { g: 84, py: 34 }] };
    const mk = (g, s, r, ym) => ({ g, q: { s, r }, ym, dim: false });
    const rows = [mk(59, 62000, 38000, NOW_YM), mk(84, 83000, 48000, NOW_YM)];
    const save0 = data[0]; data[0] = { h: { 59: { [ymAdd(NOW_YM, -2)]: { s: 60000, r: 38000 }, [ymAdd(NOW_YM, -1)]: { s: 61000, r: 37000 }, [NOW_YM]: { s: 62000, r: 38000 } }, 84: { [ymAdd(NOW_YM, -2)]: { s: 80000, r: 47000 }, [ymAdd(NOW_YM, -1)]: { s: 81500, r: 49000 }, [NOW_YM]: { s: 83000, r: 48000 } } } };
    const c = ctxOf(fake, 'full', rows);
    if (save0) data[0] = save0; else delete data[0];
    return c;
  }
  function openGal() { $('sm2Gal').hidden = false; drawGal(); }
  function drawGal() {
    if (!SS) return;
    const c = sampleCtx(), cx = sampleCx(), list = SS.LIST.filter(d => galG === 'all' || d.g === galG);
    const pc = c.rep ? c.rep.col : '#cbd5e1';
    const wcls = `sm2w m-full has${stl.col.tgt.name ? ' pn' : ''}${stl.col.tgt.bd ? ' pb' : ''}`;
    $('sm2Gal').innerHTML = `<div class="in"><div class="hd"><b style="font-size:15px">🎨 디자인 고르기</b>${SS.GROUPS.map(([k, t]) => `<button class="mini${galG === k ? ' on' : ''}" data-gg="${k}">${t}</button>`).join('')}
        ${typeof CxLabels !== 'undefined' ? '<button class="mini" data-mk="1">＋ 내 디자인 만들기</button>' : ''}<span class="grow"></span><small class="hint" style="margin:0">미리보기: ${esc(cx ? cx.nm : '예시 단지')} · 누르면 적용 · ☆ = 빠른 선택 목록에 넣기</small><button class="mini" data-galx="1">닫기 ✕</button></div>
      <div class="gr" style="--sf:${esc(getComputedStyle($('sm2Map')).getPropertyValue('--sf') || 'Pretendard')}">${list.map(d => `<div class="cardd${st.sh.design === d.id ? ' on' : ''}" data-ds="${d.id}">
        <div class="pv"${d.id === 'N57' ? ' style="background:#26313c"' : ''}><div class="${wcls}" style="--pc:${pc};--pf:${SS.fgOf(pc)};--sc:1;font-family:var(--sf)"><div class="bx" style="margin:0">${SS.render(d.id, c)}</div></div></div>
        <div class="ft"><button class="star" data-fav="${d.id}" title="빠른 선택 목록에 넣기·빼기">${stl.fav.includes(d.id) ? '★' : '☆'}</button><b>${d.g === 'M' ? '내' : d.id}</b> ${esc(d.name)}${d.one ? ' <small>(대표 평형)</small>' : ''}${d.top ? ' <small>· 추천</small>' : ''}${st.sh.design === d.id ? ' <small>· 사용 중</small>' : ''}</div>${d.why ? `<p class="wy">${esc(d.why)}</p>` : ''}</div>`).join('')}</div></div>`;
  }
  function galClick(e) {
    if (e.target === $('sm2Gal') || e.target.closest('[data-galx]')) { $('sm2Gal').hidden = true; return; }
    if (e.target.closest('[data-mk]')) { CxLabels.openDrawer('smap', { grp: 'my', make: !CxLabels.myList().length, base: st.sh.design, after: () => { fillDs(); galG = 'M'; drawGal(); } }); return; }
    const g = e.target.closest('[data-gg]'); if (g) { galG = g.dataset.gg; drawGal(); return; }
    const f = e.target.closest('[data-fav]');
    if (f) { const id = f.dataset.fav, i = stl.fav.indexOf(id); if (i >= 0) stl.fav.splice(i, 1); else stl.fav.push(id); saveStyle(); fillDs(); drawGal(); return; }
    const d = e.target.closest('[data-ds]'); if (d) { setDesign(d.dataset.ds); drawGal(); U.toast(`${dName(d.dataset.ds)} 디자인으로 바꿨어요.`); }
  }

  /* ── ⛶ 크게 보기 · 📷 캡처 모드 · 휴대폰 필터 접기 ── */
  function setFs(on) {
    const b = root.querySelector('.sm2box'); b.classList.toggle('fs', on);
    $('sm2Fs').textContent = on ? '🗗' : '⛶'; $('sm2Fs').title = on ? '원래 크기로 (Esc)' : '지도 크게 보기 (Esc = 돌아가기)';
    setTimeout(() => { if (map) { map.relayout(); redraw(); } }, 60);
  }
  function setCap(on) {
    const b = root.querySelector('.sm2box'); b.classList.toggle('cap', on); $('sm2CapX').hidden = !on;
    if (on) { if (!b.classList.contains('fs')) { b.dataset.capfs = '1'; setFs(true); } if (map && map._zc) map.removeControl(map._zc); if (cur) closePop(true); U.toast('캡처 모드: 화면 캡처(Win+Shift+S 등)로 찍으세요. 끝내기 = Esc 또는 오른쪽 위 ✕'); }
    else { if (map && map._zc) map.addControl(map._zc, kakao.maps.ControlPosition.RIGHT); if (b.dataset.capfs) { delete b.dataset.capfs; setFs(false); } }
    queueLayout();
  }
  /* ── 🖼 크게 그려 PDF로 저장 (2026-12-22) ──
     구 전체처럼 단지가 많으면 화면 한 장에는 라벨을 겹침 없이 다 놓을 빈자리가 모자람
     → 같은 지역을 화면보다 2배·4배 큰 지도에 그려(지도 단계를 1·2단계 확대) 라벨 자리를 넓히고, 브라우저 인쇄의 "PDF로 저장"으로 한 장에 담음 */
  function bigAsk() {
    if (!map) return;
    const lv = map.getLevel();
    if (lv >= LV_DOT) return U.toast('라벨이 보이는 단계에서 써 주세요. (지금은 멀어서 점만 보여요 — 조금 확대해 주세요)');
    const opt = [[2, 1], [4, 2]].filter(([, d]) => lv - d >= 1);
    dlg(`<h3>🖼 크게 그려 PDF로 저장</h3>
      <ul class="sm"><li>지금 보이는 지역을 <b>화면보다 큰 지도</b>에 그려요. 라벨 자리가 넓어져서 라벨끼리 겹치지 않고, 선이 라벨과 겹치는 곳도 거의 없어져요.</li>
        <li>다 그려지면 위쪽 <b>🖨 PDF로 저장</b>을 누르고, 인쇄 창에서 대상(프린터)을 <b>"PDF로 저장"</b>으로 골라 저장해요.</li>
        <li>PDF는 글씨가 선명해서 크게 확대해도 깨지지 않아요. 원페이지·임보에 넣을 땐 PDF를 열어 필요한 부분을 캡처하면 돼요.</li></ul>
      ${opt.length ? '' : '<p class="hint">지금 단계에서는 더 크게 그릴 수 없어요. 지도를 조금 멀리 본 뒤 다시 눌러 주세요.</p>'}
      <div class="bar">${opt.map(([k]) => `<button class="${k === 2 ? 'primary' : ''}" data-dlg="k${k}">${k}배로 그리기${k === 2 ? ' (추천)' : ' (단지가 아주 많을 때)'}</button>`).join('')}<button data-dlg="x">취소</button></div>`, (act) => {
      if (act === 'k2') bigOn(2); else if (act === 'k4') bigOn(4);
      return true;
    });
  }
  function bigOn(k) {
    if (!map || big) return;
    if (cur) closePop(true);
    const box = root.querySelector('.sm2box'), m = $('sm2Map'), d = Math.round(Math.log2(k));
    const w0 = m.clientWidth, h0 = m.clientHeight;                    // 지금 보던 지도 크기 × k = 같은 지역을 k배 큰 그림으로
    big = { k, d, lv: map.getLevel(), c: map.getCenter(), fs: box.classList.contains('fs') };
    box.style.setProperty('--bw', w0 * k + 'px'); box.style.setProperty('--bh', h0 * k + 'px');
    box.classList.add('fs', 'big');
    if (map._zc) map.removeControl(map._zc);
    setTimeout(() => { map.relayout(); map.setLevel(big.lv - d); map.setCenter(big.c); box.scrollTop = 0; box.scrollLeft = 0; bigBar('그리는 중…'); }, 60);
    bigBar('그리는 중…');
  }
  function bigOff() {
    if (!big) return;
    const box = root.querySelector('.sm2box'), b = big; big = null;
    box.classList.remove('big'); if (!b.fs) box.classList.remove('fs');
    box.style.removeProperty('--bw'); box.style.removeProperty('--bh');
    $('sm2BigBar').hidden = true;
    if (map._zc) map.addControl(map._zc, kakao.maps.ControlPosition.RIGHT);
    setTimeout(() => { map.relayout(); map.setLevel(b.lv); map.setCenter(b.c); redraw(); }, 60);
  }
  function bigBar(msg) {
    const bar = $('sm2BigBar'); if (!bar || !big) return;
    const m = $('sm2Map');
    bar.hidden = false;
    bar.innerHTML = `<b>🖼 ${big.k}배로 그림</b><small>${m.clientWidth.toLocaleString()} × ${m.clientHeight.toLocaleString()}px · 스크롤로 둘러보기</small>
      ${msg ? `<span>${esc(msg)}</span>` : lastClash ? `<span class="w">선·점이 라벨에 가린 곳 ${lastClash}${big.k < 4 && big.lv - 2 >= 1 ? ' — 4배로 그리면 줄어요' : ''}</span>` : '<span class="ok">라벨 겹침 0 · 선 겹침 0</span>'}
      <button class="primary" data-big="pdf">🖨 PDF로 저장</button>${big.k < 4 && big.lv - 2 >= 1 ? '<button data-big="k4">4배로</button>' : ''}<button data-big="x">끝내기 ✕</button>`;
  }
  /** 큰 지도를 복사해 인쇄 전용 판에 올려 인쇄 → "PDF로 저장" (지금 지도는 그대로) */
  async function bigPrint() {
    const m = $('sm2Map'); if (!m || !big) return;
    const MW = m.offsetWidth, MH = m.offsetHeight, mr = m.getBoundingClientRect();
    /* 라벨·점이 있는 곳만 잘라서 한 장에 (빈 바깥은 뺌 · 둘레 여백 60px) */
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    m.querySelectorAll('.sm2w:not(.ar)').forEach(w => {
      if (w.classList.contains('so')) return; const t = w.querySelector(':scope > .bx') ? (w.dataset.k === '2' ? w.querySelector('.cp') : w.querySelector('.bdx') || w.querySelector('.bx')) : w.querySelector('.pt'); if (!t) return;
      const r = t.getBoundingClientRect(); if (!r.width) return;
      x0 = Math.min(x0, r.left - mr.left); y0 = Math.min(y0, r.top - mr.top); x1 = Math.max(x1, r.right - mr.left); y1 = Math.max(y1, r.bottom - mr.top);
    });
    if (!isFinite(x0)) { x0 = 0; y0 = 0; x1 = MW; y1 = MH; }
    x0 = Math.max(0, Math.floor(x0 - 60)); y0 = Math.max(0, Math.floor(y0 - 60)); x1 = Math.min(MW, Math.ceil(x1 + 60)); y1 = Math.min(MH, Math.ceil(y1 + 60));
    const W = x1 - x0, H = y1 - y0;
    const host = document.createElement('div'); host.id = 'sm2PrintHost';
    host.style.cssText = `position:relative;width:${W}px;height:${H}px;overflow:hidden;background:#e9edf2`;
    const cl = m.cloneNode(true); cl.removeAttribute('id'); cl.id = 'sm2Map';                     // 라벨 모양 규칙(#sm2Map …)이 그대로 먹게 같은 이름
    cl.style.cssText += `;width:${MW}px;height:${MH}px;position:absolute;left:${-x0}px;top:${-y0}px`;
    const src = m.querySelectorAll('canvas'), dst = cl.querySelectorAll('canvas');           // 지도 그림이 canvas 면 내용도 옮겨 그림
    src.forEach((c, i) => { try { const g = dst[i].getContext('2d'); dst[i].width = c.width; dst[i].height = c.height; g.drawImage(c, 0, 0); } catch (er) { /* 무시 */ } });
    host.appendChild(cl);
    const lg = $('sm2Lv'); if (lg && !lg.hidden) { const l2 = lg.cloneNode(true); l2.removeAttribute('id'); l2.style.cssText += ';position:absolute;left:10px;bottom:10px;z-index:9999;background:rgba(255,255,255,.95);color:#333;border:1px solid #d5dae1;border-radius:8px;padding:4px 8px;font-size:11.5px;line-height:1.7'; host.appendChild(l2); }
    const css = document.createElement('style'); css.id = 'sm2PrintCss';
    css.textContent = `@page{size:${W}px ${H}px;margin:0}
@media print{html,body{margin:0!important;padding:0!important;background:#fff!important;width:${W}px!important;height:${H}px!important;overflow:hidden!important}
body>*:not(#sm2PrintHost){display:none!important}
#sm2PrintHost{display:block!important}
#sm2PrintHost .sm2lv i{display:inline-block;width:10px;height:10px;border-radius:3px;margin:0 2px 0 6px;vertical-align:-1px}
*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}}
@media screen{#sm2PrintHost{position:fixed!important;left:-100000px!important;top:0!important}}`;
    document.head.appendChild(css); document.body.appendChild(host);
    bigBar('지도 그림 준비 중…');
    await Promise.all([...host.querySelectorAll('img')].map(im => (im.complete ? Promise.resolve() : new Promise(r => { im.onload = im.onerror = r; setTimeout(r, 4000); })).then(() => (im.decode ? im.decode().catch(() => {}) : null))));
    if (document.fonts && document.fonts.ready) await document.fonts.ready.catch(() => {});
    const clean = () => { host.remove(); css.remove(); bigBar(); window.removeEventListener('afterprint', clean); };
    window.addEventListener('afterprint', clean);
    U.toast('인쇄 창에서 대상(프린터)을 "PDF로 저장"으로 고르고 저장을 누르세요.');
    setTimeout(() => { window.print(); setTimeout(() => { if (document.getElementById('sm2PrintHost')) clean(); }, 1500); }, 100);
  }
  const isNarrow = () => window.matchMedia && window.matchMedia('(max-width:700px)').matches;
  function foldTxt() {
    const b = $('sm2FoldBtn'); if (!b) return;
    const folded = $('sm2Filt').classList.contains('fold'), f = st.f;
    const n = ['gMin', 'gMax', 'hhMax', 'yFrom', 'yTo', 'sMin', 'sMax', 'iMin', 'iMax'].filter(k => num(f[k]) != null).length + (num(f.hhMin) ? 1 : 0) + (f.priced ? 1 : 0);
    b.textContent = `필터${n ? ` ${n}` : ''} ${folded ? '▾' : '▴'}`;
  }
  function setFold(on, keep) { $('sm2Filt').classList.toggle('fold', on); if (keep) { st.fold = on; save(); } foldTxt(); }

  /* ═════════ 🔎 지역·단지 찾기 ═════════ */
  const normQ = (t) => String(t || '').toLowerCase().replace(/\s+/g, '');
  let findT = null, findHits = [];
  function wireFind() {
    const inp = $('sm2Find'), box = $('sm2FDrop');
    inp.addEventListener('input', () => { clearTimeout(findT); findT = setTimeout(findShow, 180); });
    inp.addEventListener('focus', () => { if (inp.value.trim()) findShow(); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Escape') box.hidden = true; if (e.key === 'Enter' && findHits.length) { e.preventDefault(); findPick(0); } });
    box.addEventListener('click', (e) => {
      const o = e.target.closest('[data-fo]'); if (o) { st.sh.findOpen = o.checked; save(); return; }
      const b = e.target.closest('[data-fi]'); if (b) findPick(+b.dataset.fi);
    });
    document.addEventListener('click', (e) => { if (!box.hidden && !box.contains(e.target) && e.target !== inp) box.hidden = true; });
  }
  async function findShow() {
    const inp = $('sm2Find'), box = $('sm2FDrop'), q = inp.value.trim();
    if (!q) { box.hidden = true; return; }
    await index();
    const words = q.split(/\s+/).map(normQ).filter(Boolean);
    const regs = await Kit.regions(), seen = new Set(), rh = [];
    for (const [code, v] of Object.entries(nvIdx)) { const l = normQ(v.label); if (words.every(w => l.includes(w))) { rh.push({ t: 'r', code, label: v.label, n: v.n, nv: true }); seen.add(code); } }
    for (const [code, r] of regs) { if (seen.has(code)) continue; const l = normQ(r[1] + r[2]); if (words.every(w => l.includes(w))) rh.push({ t: 'r', code, label: `${r[1]} ${r[2]}`, nv: false }); }
    let ch = [], wait = false;
    if (q.length >= 2 && typeof Finder !== 'undefined') {
      if (!Finder.nvReady || !Finder.nvReady()) {                    // 지역 결과는 먼저 보여 주고, 단지 목록은 받는 대로
        findHits = rh.slice(0, 8);
        box.innerHTML = (rh.length ? `<div class="fh">지역</div>${rh.slice(0, 8).map((h, i) => `<button type="button" data-fi="${i}"><b>${esc(h.label)}</b>${h.nv ? ` <small>단지 ${h.n || ''}</small>` : ' <small class="no">목록 없음</small>'}</button>`).join('')}` : '') + '<p class="hint" style="margin:6px 8px">단지 목록을 불러오는 중… (처음 한 번만 몇 초)</p>';
        box.hidden = false; wait = true; await Finder.load(); if (inp.value.trim() !== q) return;
      }
      ch = Finder.find(q, 30).map(x => ({ t: 'c', x }));
    }
    const cust = Object.entries(customs()).filter(([, c]) => words.every(w => normQ(c.nm).includes(w))).map(([k, c]) => ({ t: 'u', k, c }));
    findHits = [...rh.slice(0, 8), ...cust, ...ch];
    const KD = { A04: '재건축', B01: '분양권' };
    box.innerHTML = (findHits.length ? '' : '<p class="hint" style="margin:6px 8px">찾는 지역·단지가 없어요. 이름 일부만 넣어 보세요. (예: 래미안)</p>') +
      (rh.length ? `<div class="fh">지역</div>${rh.slice(0, 8).map((h, i) => `<button type="button" data-fi="${i}"><b>${esc(h.label)}</b>${h.nv ? ` <small>단지 ${h.n || ''}</small>` : ' <small class="no">목록 없음</small>'}</button>`).join('')}` : '') +
      (cust.length || ch.length ? `<div class="fh">단지</div>` : '') +
      findHits.map((h, i) => (h.t === 'u' ? `<button type="button" data-fi="${i}"><b>${esc(h.c.nm)}</b> <small>직접 추가한 단지</small></button>`
        : h.t === 'c' ? `<button type="button" data-fi="${i}"><b>${esc(h.x.nvName || h.x.name)}</b>${KD[h.x.kind] ? ` <span class="tg">${KD[h.x.kind]}</span>` : ''} <small>${esc(h.x.sgg)} ${esc(h.x.dong)}${h.x.yr ? ` · '${String(h.x.yr).slice(2)}` : ''}${h.x.hh ? ` · ${(+h.x.hh).toLocaleString()}세대` : ''}${h.x.nv ? '' : ' · 네이버 목록 없음'}</small></button>` : '')).join('') +
      `<label class="fo"><input type="checkbox" data-fo="1" ${st.sh.findOpen ? 'checked' : ''}> 단지를 고르면 호가 입력 창도 열기</label>`;
    box.hidden = false;
    if (wait) inp.focus();
  }
  async function findPick(i) {
    const h = findHits[i]; if (!h) return;
    $('sm2FDrop').hidden = true; $('sm2Find').blur();
    if (h.t === 'r') return goRegion(h.code);
    if (h.t === 'u') { const cx = customCx(h.k, h.c); map.setLevel(3); map.setCenter(KMap.LL(cx)); return afterJump(cx.id, cx); }
    const x = h.x;
    let pos = x.nlat && x.nlng ? { lat: +x.nlat, lng: +x.nlng } : null;
    if (!pos) { say('단지 위치 찾는 중…'); pos = await KMap.geocode(x).catch(() => null); }
    if (!pos) return U.toast('단지 위치를 찾지 못했어요.');
    map.setLevel(3); map.setCenter(KMap.LL(pos));
    if (x.code && nvIdx[x.code]) await addRegion(x.code, { quiet: true, keep: new Set([x.code]) });
    if (!x.nv) { U.toast(`${x.name}: 네이버 단지 목록에 없는 단지라 위치만 옮겼어요.`); return; }
    afterJump('n:' + x.nv);
  }
  /** 이동한 단지 라벨을 잠깐 반짝이고, 설정에 따라 입력 창을 엶 */
  function afterJump(id, cx0) {
    setTimeout(() => {
      const o = ovs.get(id);
      if (o) { o.el.classList.remove('flash'); void o.el.offsetWidth; o.el.classList.add('flash'); setTimeout(() => o.el.classList.remove('flash'), 2600); }
      const cx = cx0 || (o && o.cx) || allCx().find(c => c.id === id);
      if (!o && cx && !passCx(cx)) U.toast('이 단지는 지금 필터(세대수·연식·종류 등)에 걸려 지도에서 숨겨져 있어요.');
      else if (cx && areaOff(cx)) U.toast(`이 단지는 🏘 지역별 보기에서 끈 곳(${cx.dn || regLabel(cx.code)})이라 회색 점으로만 보여요.`);
      if (st.sh.findOpen && cx) openPop(cx);
    }, 700);
  }

  /* ═════════ ✨ 라벨 정리 (2026-12-22: ①만 남김 — 예전 ②줄 세우기 ③격자 ④가격순은 선이 길게 엉켜서 뺌) ═════════ */
  function arrPop() {
    const p = $('sm2ArrPop'), s = st.sh, r = (v, t, tip) => `<label title="${esc(tip)}"><input type="radio" name="sm2_aw" data-aw="${v}" ${s.autoWhen === v ? 'checked' : ''}> ${t}</label>`;
    p.innerHTML = `<div class="sm2bar" style="margin:0"><b>✨ 라벨 정리</b><span class="grow"></span><button class="mini" data-arrx="1">✕</button></div>
      <div class="ab"><button data-arr="spread"><b>✨ 지금 화면 라벨 다시 정리</b><small>끌어 옮긴 라벨도 모두 풀고, 겹치지 않게 점 가까이 다시 놓아요</small></button></div>
      <div class="row"><b>자동 정리</b>${r('move', '지도를 움직일 때마다', '움직일 때마다 새로 놓아요')}${r('btn', '✨ 누를 때만', '정리한 배치를 그대로 두고, 새로 보이는 라벨만 빈자리에 놓아요')}</div>
      <p class="hint" style="margin:4px 0 0">어느 쪽이든 라벨끼리는 절대 겹치지 않고, 라벨을 숨기지도 않아요. 끈 라벨은 두 번 누르면 원위치 · ↺ 모두 원위치.</p>`;
    p.hidden = false;
  }
  function arrange() {
    $('sm2ArrPop').hidden = true;
    if (map.getLevel() >= LV_DOT) return U.toast('지도를 조금 더 확대해서 라벨이 보일 때 써 주세요.');
    memPos.clear(); arrIds.clear();
    if (st.sh.autoWhen === 'btn') { const res = layout({ deep: true, ret: true }); res.forEach((d, id) => { memPos.set(id, d); arrIds.add(id); }); }
    savePos(); layout(st.sh.autoWhen === 'btn' ? {} : { deep: true });
    U.toast(`라벨을 다시 정리했어요.${lastClash ? ` (자리가 모자라 선·점이 라벨에 가린 곳 ${lastClash} — 확대하면 사라져요)` : ''}`);
  }

  /* ═════════ 직접 추가한 단지 · 숨긴 단지 (기기 간 동기화) ═════════ */
  const AKEY = 'apt.smapAdd.v1', HKEY = 'apt.smapHide.v1';
  const customs = () => { const v = Store.get(AKEY, null); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
  const hiddenSet = () => new Set(Store.get(HKEY, []) || []);       // 쓰기용 (새 Set)
  /* apt.smapHide.v1 한 목록에 함께 저장: "n:…"·"u:…" = 하나씩 숨긴 단지 · "r:시군구코드" = 끈 시군구 · "d:법정동코드" = 끈 동 (🏘 지역별 보기) */
  let hidMemo = null;
  /** 읽기용 — 한 번 그리는 동안은 같은 값을 다시 씀 (단지마다 저장소를 읽지 않게) */
  function hidAll() { if (!hidMemo) { hidMemo = hiddenSet(); queueMicrotask(() => { hidMemo = null; }); } return hidMemo; }
  function setHid(set) { Store.set(HKEY, [...set]); hidMemo = null; }
  const isArea = (k) => /^[rd]:/.test(String(k));
  const dkey = (cx) => cx.dc || `${cx.code}:${cx.dn || ''}`;            // 법정동 열쇠 (네이버 법정동 코드, 없으면 시군구:동이름)
  /** 🏘 지역별 보기에서 끈 시군구·동의 단지인지 */
  function areaOff(cx) { const h = hidAll(); return (!!cx.code && h.has('r:' + cx.code)) || (!!cx.dn && h.has('d:' + dkey(cx))); }
  /** 시군구 안에서 끈 동 수 (지금 불러온 단지 기준) */
  function dongsOff(code) { const h = hidAll(), ks = new Set(); for (const cx of loaded.get(code) || []) if (cx.dn && h.has('d:' + dkey(cx))) ks.add(dkey(cx)); return ks.size; }
  /** 켜기(on=true)·끄기 */
  function setArea(keys, on) {
    const h = hiddenSet(); keys.forEach(k => { if (on) h.delete(k); else h.add(k); }); setHid(h);
    chips(); refreshAll(); if (!$('sm2ArPop').hidden) arPop();
  }
  function arBtn() {
    const b = $('sm2ArBtn'); if (!b) return;
    const n = st.codes.filter(c => hidAll().has('r:' + c)).length + st.codes.reduce((a, c) => a + dongsOff(c), 0);
    b.textContent = n ? `🏘 지역별 보기 (끈 곳 ${n})` : '🏘 지역별 보기'; b.classList.toggle('on', !!n);
  }
  let arQ = '';
  function arPop() {
    const p = $('sm2ArPop'), h = hidAll(), q = normQ(arQ), byCode = new Map(st.codes.map(c => [c, new Map()]));
    for (const cx of allCx()) {
      const m = byCode.get(cx.code); if (!m || !cx.dn) continue;
      const k = dkey(cx), e = m.get(k) || { k, dn: cx.dn, n: 0, v: 0 }; e.n++; if (passCx(cx)) e.v++; m.set(k, e);
    }
    const known = new Set(); byCode.forEach((m, c) => { known.add('r:' + c); m.forEach((e, k) => known.add('d:' + k)); });
    const extra = [...h].filter(k => isArea(k) && !known.has(k)).length;
    const regs = st.codes.map(code => {
      const ds = [...byCode.get(code).values()].sort((a, b) => a.dn.localeCompare(b.dn, 'ko')), off = h.has('r:' + code), nOff = ds.filter(d => h.has('d:' + d.k)).length;
      const show = q ? ds.filter(d => normQ(d.dn).includes(q)) : ds;
      if (q && !show.length && !normQ(regLabel(code)).includes(q)) return '';
      return `<div class="rg${off ? ' off' : ''}"><div class="rh"><label title="이 시군구 전체 켜기/끄기"><input type="checkbox" data-ar="r:${esc(code)}" ${off ? '' : 'checked'}> ${esc(regLabel(code))}</label>
        <small>동 ${ds.length}곳${nOff ? ` · 끈 동 ${nOff}곳` : ''}${loaded.has(code) ? '' : ' · 불러오는 중…'}</small><span class="grow"></span>
        <button class="mini" data-ard="${esc(code)}" data-v="1" ${nOff ? '' : 'disabled'}>동 모두 켜기</button><button class="mini" data-ard="${esc(code)}" data-v="0" ${nOff < ds.length ? '' : 'disabled'}>동 모두 끄기</button></div>
        <div class="ds">${show.map(d => `<label class="${d.v ? '' : 'z'}${off ? ' dis' : ''}" title="${esc(d.dn)} · 필터 통과 ${d.v}개 / 전체 ${d.n}개${off ? ' (시군구가 꺼져 있어요)' : ''}"><input type="checkbox" data-ar="d:${esc(d.k)}" ${h.has('d:' + d.k) ? '' : 'checked'} ${off ? 'disabled' : ''}> ${esc(d.dn)} <small>${d.v}</small></label>`).join('') || '<small class="hint" style="margin:0">찾는 동이 없어요</small>'}</div></div>`;
    }).join('');
    p.innerHTML = `<div class="sm2bar" style="margin:0"><b>🏘 지역별 보기</b><input type="search" id="sm2ArQ" placeholder="동 찾기 (예: 비산)" value="${esc(arQ)}" autocomplete="off"><span class="grow"></span>
        <button class="mini" data-ara="on" title="끈 시군구·동을 모두 다시 켜요 (지금 안 불러온 지역 설정까지)">모두 켜기</button><button class="mini" data-ara="off" title="불러온 시군구를 모두 꺼요">모두 끄기</button><button class="mini" data-close="1">닫기 ✕</button></div>
      <p class="hint" style="margin:4px 0 0">체크를 빼면 그곳 단지는 작은 <b>회색 점</b>으로만 남고, 📋 목록 표·⬇ 엑셀 받기·🔄 한판정리 호가 넣기에서도 빠져요. 숫자 = 필터를 통과한 단지 수 · 법정동 기준 (비산1·2·3동 → 비산동) · PC·휴대폰이 같이 써요.</p>
      ${regs || '<p class="hint">불러온 지역이 없어요. 지도를 옮기거나 🗺 지역 이동으로 먼저 지역을 불러 주세요.</p>'}
      ${extra ? `<p class="hint" style="margin:8px 0 0">지금 불러오지 않은 지역의 끈 설정 ${extra}개도 기억하고 있어요. ("모두 켜기"를 누르면 함께 지워져요)</p>` : ''}`;
    placePop(p, $('sm2ArBtn'));
  }
  function arClick(e) {
    const p = $('sm2ArPop');
    if (e.target.closest('[data-close]')) { p.hidden = true; return; }
    const a = e.target.closest('[data-ara]');
    if (a) {
      if (a.dataset.ara === 'on') { const h = hiddenSet(); [...h].forEach(k => { if (isArea(k)) h.delete(k); }); setHid(h); chips(); refreshAll(); arPop(); U.toast('모든 지역을 다시 켰어요.'); }
      else setArea(st.codes.map(c => 'r:' + c), false);
      return;
    }
    const d = e.target.closest('[data-ard]');
    if (d) { const code = d.dataset.ard, ks = [...new Set(allCx().filter(cx => cx.code === code && cx.dn).map(cx => 'd:' + dkey(cx)))]; setArea(ks, d.dataset.v === '1'); }
  }
  function arChange(e) { const k = e.target.dataset && e.target.dataset.ar; if (k) setArea([k], e.target.checked); }
  const custCache = new Map();
  function customCx(k, c) {
    const sig = JSON.stringify(c), hit = custCache.get(k);
    if (hit && hit.sig === sig) return hit.cx;
    const yr = +c.yr || null, cx = { id: 'u:' + k, n: 'u:' + k, code: c.code || '', nm: c.nm, dn: c.dn || '', gu: '', kind: c.kind || 'A01', hh: +c.hh || null, yr, ym: yr ? String(yr).slice(2) + '.01' : '',
      lat: +c.lat, lng: +c.lng, ps: (c.ps || []).map(Number).filter(g => g > 0).sort((a, b) => a - b).map(g => ({ g, exc: g, sup: null, hh: 0, types: [], py: CONFIG.toPyeong(g) })), rd: '', j: '', a: [], dosi: false, custom: true };
    custCache.set(k, { sig, cx }); return cx;
  }
  const allCx = () => [...st.codes.flatMap(c => loaded.get(c) || []), ...Object.entries(customs()).map(([k, c]) => customCx(k, c))];
  let addMode = false;
  function startAdd() {
    addMode = !addMode;
    $('sm2AddBtn').classList.toggle('on', addMode);
    $('sm2Map').style.cursor = addMode ? 'crosshair' : '';
    say(addMode ? '➕ 지도에서 단지 위치를 누르세요. (Esc 또는 ➕ 다시 누르면 취소)' : ''); if (!addMode) redraw();
  }
  async function addAt(ll) {
    startAdd();
    const code = await regionAt(ll.lat, ll.lng).catch(() => null);
    dlg(`<h3>➕ 단지 추가</h3><div class="fm">
        <label>단지 이름 <input id="sm2AdNm" placeholder="예: 평촌 OO아파트"></label>
        <label>사용승인 연도 <input id="sm2AdYr" type="number" min="1960" max="2100" placeholder="예: 2009"></label>
        <label>세대수 <input id="sm2AdHh" type="number" min="0" placeholder="예: 850"></label>
        <label>평형 (전용㎡, 쉼표로) <input id="sm2AdPs" placeholder="예: 59, 84"></label>
        <label>종류 <select id="sm2AdKd"><option value="A01">아파트</option><option value="A04">재건축</option><option value="B01">분양권</option></select></label></div>
      <p class="hint">위치: ${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}${code ? ' · ' + esc(regLabel(code)) : ''}. 이 탭에만 저장되고 PC·휴대폰이 같이 써요.</p>
      <div class="bar"><button class="primary" data-dlg="ok">추가</button><button data-dlg="x">취소</button></div>`, (act) => {
      if (act !== 'ok') return true;
      const nm = $('sm2AdNm').value.trim(); if (!nm) { U.toast('단지 이름을 적어 주세요.'); return false; }
      const ps = $('sm2AdPs').value.split(/[,\s]+/).map(Number).filter(g => g > 0 && g < 400).map(Math.floor);
      const k = Date.now().toString(36), all = customs();
      all[k] = { nm, lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), yr: +$('sm2AdYr').value || null, hh: +$('sm2AdHh').value || null, ps, kind: $('sm2AdKd').value, code: code || '', t: Date.now() };
      Store.set(AKEY, all); redraw();
      setTimeout(() => openPop(customCx(k, all[k])), 100);
      U.toast(`${nm}을(를) 추가했어요. 평형별 호가를 적어 보세요.`);
      return true;
    });
    setTimeout(() => { const i = $('sm2AdNm'); if (i) i.focus(); }, 50);
  }
  function hideCx(cx, on) {
    const h = hiddenSet(); if (on) h.add(cx.id); else h.delete(cx.id);
    setHid(h); hidBtn();
    if (on) { closePop(true); U.toast(`${cx.nm}을(를) 지도에서 숨겼어요. (위쪽 "숨긴 단지"에서 되살려요)`); }
    refreshAll();
  }
  function hidBtn() { const n = [...hidAll()].filter(k => !isArea(k)).length, b = $('sm2HidBtn'); if (!b) return; b.hidden = !n; b.textContent = `🙈 숨긴 단지 ${n}`; }
  function hidList() {
    const h = [...hiddenSet()].filter(k => !isArea(k)), all = allCx(), byId = new Map(all.map(c => [c.id, c]));
    dlg(`<h3>🙈 숨긴 단지 ${h.length}개</h3><div class="tl">${h.map(id => { const c = byId.get(id); return `<div class="hr"><span>${c ? esc(c.nm) + ` <small>${esc(regLabel(c.code))}</small>` : `<small>${esc(id)} (지금 불러온 지역 밖)</small>`}</span><button class="mini" data-un="${esc(id)}">되살리기</button></div>`; }).join('') || '<p class="hint">없어요.</p>'}</div>
      <div class="bar">${h.length ? '<button data-dlg="all">모두 되살리기</button>' : ''}<button data-dlg="x">닫기</button></div>`, (act, e) => {
      const u = e && e.target.closest('[data-un]');
      if (u) { const s0 = hiddenSet(); s0.delete(u.dataset.un); setHid(s0); hidBtn(); refreshAll(); hidList(); return false; }
      if (act === 'all') { setHid(new Set([...hiddenSet()].filter(isArea))); hidBtn(); refreshAll(); return true; }      // 🏘 지역별 보기 설정은 그대로
      return true;
    });
  }
  function delCustom(cx) {
    if (!cx.custom || !confirm(`직접 추가한 "${cx.nm}"과(와) 이 단지에 적은 호가를 모두 지울까요?`)) return;
    const all = customs(), k = String(cx.id).slice(2); delete all[k]; Store.set(AKEY, all);
    delete data[String(cx.n)]; saveData(); closePop(true); refreshAll(); U.toast('지웠어요.');
  }

  /* ═════════ 공용 창 ═════════ */
  let dlgFn = null;
  function dlg(htmlStr, fn) { const d = $('sm2Dlg'); d.innerHTML = `<div class="in">${htmlStr}</div>`; d.hidden = false; dlgFn = fn; d.onchange = null; }
  function dlgClose() { $('sm2Dlg').hidden = true; $('sm2Dlg').innerHTML = ''; dlgFn = null; }

  /* ═════════ 🔄 한판정리 호가 넣기 ═════════ */
  const rentCache = new Map();
  /** 아틀라스 실거래 전세 (네이버 단지에 연결된 실거래 단지 · 같은 평형 · 최근 6개월 · 가장 최근 거래) */
  async function realRent(cx, g) {
    const links = cx.a || []; if (!links.length || typeof Data === 'undefined') return null;
    const t = new Date(), y = t.getFullYear(), from = new Date(t.getFullYear(), t.getMonth() - 6, t.getDate()), cut = from.getFullYear() * 10000 + (from.getMonth() + 1) * 100 + from.getDate();
    let best = null;
    for (const [code, key] of links) {
      if (!rentCache.has(code)) rentCache.set(code, Data.loadYears(code, y - 1, y).catch(() => ({ rent: {} })));
      const d = await rentCache.get(code);
      Data.eachTrade(d.rent || {}, k => k === key, (k, tr) => { if (tr.g === +g && tr.d >= cut && (!best || tr.d > best.d)) best = tr; });
    }
    return best;
  }
  /** 한판정리 기록 → 넣을 계획 [{ cx, g, ym, s, sk, r, rs, rym, rd }] (단지마다 평형별 가장 최근 달 값) */
  async function opPlan(list) {
    const op = Store.get('apt.onepan.v1', null), plan = [];
    let noQ = 0;
    if (!op || typeof op !== 'object') return { plan, noQ, none: true };
    const ymsH = (m) => Object.keys(m || {}).map(Number).filter(y => y && m[y]).sort((a, b) => b - a);
    for (const cx of list) {
      const it = cx.custom ? null : op[String(cx.n)]; if (!it) continue;
      const gs = [...new Set([...(it.sel || []), ...Object.keys(it.h || {}).map(Number)])];
      for (const g of gs) {
        const Hm = (it.h && it.h[g]) || {}, ys = ymsH(Hm);
        let base = ys[0], q = base ? Hm[base] : (it.q && it.q[g]) || null;
        if (!base && q && q.at) { const m = String(q.at).match(/(\d{4})\D{1,3}(\d{1,2})/); base = m ? +m[1] * 100 + +m[2] : 0; }
        if (!q || q.s == null || !base) { noQ++; continue; }                     // 매매 호가가 없으면 매매·전세 모두 비움
        let r = q.r ?? null, rs = r != null ? 'o' : '', rym = 0, rd = '';
        if (r == null) { const y3 = ys.find(y => y < base && y >= ymAdd(base, -3) && Hm[y].r != null); if (y3) { r = Hm[y3].r; rs = 'o3'; rym = y3; } }
        if (r == null) { const tr = await realRent(cx, g); if (tr) { r = tr.price; rs = 'x'; rd = String(tr.d); } }
        plan.push({ cx, g: +g, ym: base, s: q.s, sk: !!q.sk, r, rs, rym, rd });
      }
    }
    return { plan, noQ };
  }
  /** 지도 화면 안(여백 없이)에 점이 있는 단지 */
  function inView(cx) { const b = map.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast(); return cx.lat >= sw.getLat() && cx.lat <= ne.getLat() && cx.lng >= sw.getLng() && cx.lng <= ne.getLng(); }
  /** 🔄 단추에 "새 호가 N": 시세지도에 적힌 것보다 한판정리 호가가 더 새롭거나, 한판에서 가져온 값이 그 뒤에 바뀐 평형 수 (알려만 주고 덮어쓰지 않음) */
  let opbT = null, opbAt = 0;
  function opBadge() {
    clearTimeout(opbT);
    opbT = setTimeout(() => {
      const b = $('sm2OpBtn'); if (!b) return;
      if (Date.now() - opbAt < 4000) return opBadge(); opbAt = Date.now();       // 지도를 자주 움직여도 4초에 한 번만
      const op = Store.get('apt.onepan.v1', null); let n = 0;
      if (op && typeof op === 'object') for (const cx of allCx()) {
        const it = cx.custom || areaOff(cx) ? null : op[String(cx.n)]; if (!it || !it.h) continue;
        const h = H(cx);
        for (const g of Object.keys(it.h)) {
          const y = Object.keys(it.h[g] || {}).map(Number).filter(v => v && it.h[g][v]).sort((p, q) => q - p)[0], v = y && it.h[g][y].s, my = ymsOf(h[g] || {})[0];
          if (v == null || !my) continue;
          const old = h[g][y];
          if (y > my || (y === my && old && old.src && old.src.s && old.s !== v)) n++;
        }
      }
      b.innerHTML = `🔄 한판정리 호가 넣기${n ? ` <b style="background:#dc2626;color:#fff;border-radius:9px;padding:0 6px;font-size:11px">새 호가 ${n}</b>` : ''}`;
      b.title = n ? `한판정리에 더 새로운 매매 호가가 ${n}개 평형 있어요. 누르면 미리 보고 넣을 수 있어요` : '한판정리에 넣어 둔 단지의 최근 호가를 빈 칸에 넣어요 (누르면 미리보기)';
    }, 600);
  }
  async function onepanFill() {
    const op = Store.get('apt.onepan.v1', null);
    if (!op || typeof op !== 'object' || !Object.keys(op).length) return U.toast('한판정리에 넣어 둔 단지가 없어요.');
    say('한판정리 호가를 살펴보는 중…');
    const cands0 = allCx().filter(cx => !cx.custom && op[String(cx.n)] && !hidAll().has(cx.id)), cands = cands0.filter(cx => !areaOff(cx)), arEx = cands0.length - cands.length;     // 🏘 끈 지역 단지는 뺌
    const { plan, noQ } = await opPlan(cands);
    say(''); redraw();
    if (!plan.length) return U.toast(arEx && !cands.length ? `한판정리 단지 ${arEx}개가 모두 🏘 지역별 보기에서 끈 곳에 있어요. 그 지역을 켠 뒤 다시 눌러 주세요.` : '지금 불러온 지역에는 넣을 한판정리 호가가 없어요. (한판정리에 넣은 단지가 있는 곳으로 지도를 옮겨 보세요)');
    plan.forEach((p, i) => { p.i = i; p.view = inView(p.cx); p.on = true; });
    const regs = [...new Set(plan.map(p => p.cx.code))];
    const S = { mode: plan.some(p => p.view) ? 'view' : 'reg', regs: new Set(regs) };
    const inScope = (p) => (S.mode === 'view' ? p.view : S.mode === 'reg' ? S.regs.has(p.cx.code) : true);
    const chosen = () => plan.filter(p => inScope(p) && p.on);
    const cnt = (ow) => { let fill = 0, skip = 0; chosen().forEach(p => { const old = (H(p.cx)[p.g] || {})[p.ym] || {}; ['s', 'r'].forEach(k => { const v = p[k]; if (v == null) return; if (old[k] != null && !ow) { if (old[k] !== v) skip++; } else if (old[k] !== v) fill++; }); }); return { fill, skip }; };
    const row = (p) => { const old = (H(p.cx)[p.g] || {})[p.ym] || {}; return `<tr><td><input type="checkbox" data-op="${p.i}" ${p.on ? 'checked' : ''}></td><td class="l">${esc(p.cx.nm)} <small>${esc(regLabel(p.cx.code).replace(/^\S+시\s/, ''))}</small></td><td>${esc(gText(p.cx, p.g))}</td><td>${ymText(p.ym)}</td>
      <td>${fmt(p.s)}${p.sk ? ' <span class="tg">세낀</span>' : ''}${old.s != null && old.s !== p.s ? ` <small>(지금 ${fmt(old.s)})</small>` : ''}</td>
      <td>${p.r == null ? '-' : fmt(p.r)}${p.rs === 'x' ? ' <span class="tg">실</span>' : p.rs === 'o3' ? ` <span class="tg">${p.rym % 100}월</span>` : ''}${old.r != null && p.r != null && old.r !== p.r ? ` <small>(지금 ${fmt(old.r)})</small>` : ''}</td></tr>`; };
    const draw = () => {
      const sc = plan.filter(inScope), ch = chosen(), c1 = cnt(false), c2 = cnt(true);
      const nX = ch.filter(p => p.rs === 'x').length, n3 = ch.filter(p => p.rs === 'o3').length, nSk = ch.filter(p => p.sk).length, nV = plan.filter(p => p.view).length;
      dlg(`<h3>🔄 한판정리 호가 넣기</h3>
        <div class="opscope"><b>범위</b>
          <label><input type="radio" name="sm2_os" data-os="view" ${S.mode === 'view' ? 'checked' : ''}> 화면에 보이는 단지 <small>(${nV}개 평형)</small></label>
          <label><input type="radio" name="sm2_os" data-os="reg" ${S.mode === 'reg' ? 'checked' : ''}> 지역 고르기</label>
          <label><input type="radio" name="sm2_os" data-os="pick" ${S.mode === 'pick' ? 'checked' : ''}> 단지 직접 고르기 <small>(아래 체크)</small></label></div>
        ${S.mode === 'reg' ? `<div class="opscope">${regs.map(c => `<label><input type="checkbox" data-or="${c}" ${S.regs.has(c) ? 'checked' : ''}> ${esc(regLabel(c))} <small>${plan.filter(p => p.cx.code === c).length}</small></label>`).join('')}</div>` : ''}
        <ul class="sm"><li>고른 평형 <b>${ch.length}</b>개 (범위 안 ${sc.length}개) · 한판정리에 마지막으로 기록된 달의 호가를 <b>그 달 칸</b>에 넣어요</li>
          <li>빈 칸만 채우면: <b>${c1.fill}</b>칸 채움 · <b>${c1.skip}</b>칸 건너뜀 (직접 적은 값이 달라서)</li>
          ${arEx ? `<li>🏘 지역별 보기에서 끈 곳의 한판정리 단지 <b>${arEx}</b>개는 뺐어요</li>` : ''}
          <li>전세 대신 채움: 3개월 안 전세 호가 <b>${n3}</b> · 최근 6개월 전세 실거래 <b>${nX}</b> · 세 낀 매물 최저가 <b>${nSk}</b> · 매매 호가가 없어 비워 둔 평형 <b>${noQ}</b>개</li></ul>
        <div class="bar" style="margin:0 0 4px"><button class="mini" data-dlg="on">전체 선택</button><button class="mini" data-dlg="off">전체 해제</button></div>
        <div class="tw"><table><tr><th></th><th class="l">단지</th><th>평형</th><th>달</th><th>매매</th><th>전세</th></tr>${sc.slice(0, 400).map(row).join('') || '<tr><td colspan="6" class="l">범위 안에 넣을 호가가 없어요. 범위를 바꿔 보세요.</td></tr>'}</table></div>
        <div class="bar"><button class="primary" data-dlg="fill" ${c1.fill ? '' : 'disabled'}>빈 칸만 채우기 (${c1.fill}칸)</button><button data-dlg="all" title="직접 적은 값도 한판정리 값으로 바꿔요" ${c2.fill ? '' : 'disabled'}>모두 덮어쓰기 (${c2.fill}칸)</button><button data-dlg="x">취소</button></div>`, handle);
      $('sm2Dlg').onchange = onCh;
    };
    const onCh = (e) => {
      const t = e.target;
      if (t.dataset.os) { S.mode = t.dataset.os; draw(); }
      else if (t.dataset.or) { if (t.checked) S.regs.add(t.dataset.or); else S.regs.delete(t.dataset.or); draw(); }
      else if (t.dataset.op != null) { plan[+t.dataset.op].on = t.checked; draw(); }
    };
    const handle = (act, e) => {
      const t = e && e.target;
      if (act === 'on' || act === 'off') { plan.filter(inScope).forEach(p => { p.on = act === 'on'; }); draw(); return false; }
      if (act !== 'fill' && act !== 'all') return true;
      const ow = act === 'all', at = today(); let n = 0;
      if (typeof Safety !== 'undefined' && Safety.point) Safety.point('시세지도 한판정리 호가 넣기 직전').catch(() => {});
      for (const p of chosen()) if (applyOp(p, ow, at)) n++;
      saveData(); fillVm(); refreshAll();
      U.toast(`한판정리 호가를 ${n}개 평형에 넣었어요.`);
      return true;
    };
    draw();
  }
  /** 계획 한 줄을 기록에 넣음 (ow = 직접 적은 값도 덮어쓰기). 바뀌면 true */
  function applyOp(p, ow, at) {
    const k = String(p.cx.n), rec = data[k] || (data[k] = { nm: p.cx.nm, code: p.cx.code, h: {} }); rec.h = rec.h || {};
    const old = (rec.h[p.g] || {})[p.ym] || {}, q = { ...old }, src = { ...(old.src || {}) };
    let ch = false;
    if (p.s != null && (ow || old.s == null) && old.s !== p.s) { q.s = p.s; src.s = 'o'; if (p.sk) q.sk = true; else delete q.sk; ch = true; }
    if (p.r != null && (ow || old.r == null) && old.r !== p.r) { q.r = p.r; src.r = p.rs; if (p.rym) q.rym = p.rym; else delete q.rym; if (p.rd) q.rd = p.rd; else delete q.rd; ch = true; }
    if (!ch) return false;
    if (q.s === undefined) q.s = null; if (q.r === undefined) q.r = null;
    q.src = src; q.at = at; (rec.h[p.g] || (rec.h[p.g] = {}))[p.ym] = q;
    return true;
  }
  /** 입력 창의 [🔄 한판 호가]: 이 단지의 한판정리 최신 호가를 입력 칸에만 채움 (저장은 [저장]을 눌러야) */
  async function opFillEditor() {
    const cx = cur; if (!cx || !ed) return;
    const { plan, noQ } = await opPlan([cx]);
    if (!plan.length) return U.toast(noQ ? '한판정리에 이 단지 매매 호가가 없어요 (저층·꼭대기 층만 있거나 매물 없음).' : '이 단지는 한판정리에 넣어 둔 기록이 없어요.');
    const ms = [...new Set(plan.map(p => p.ym))].sort((a, b) => b - a), ym = ms.includes(ed.ym) ? ed.ym : ms[0];   // 지금 보는 달에 기록이 있으면 그 달, 없으면 가장 최근 달
    const use = plan.filter(p => p.ym === ym), later = plan.length - use.length, other = ms.filter(m => m !== ym);
    if (ym !== ed.ym) {
      if (ed.dirty && !confirm(`한판정리 기록이 ${Math.floor(ym / 100)}년 ${ym % 100}월이에요. 적던 값을 두고 그 달로 바꿀까요?`)) return;
      ed.ym = ym; ed.dirty = false; drawEd();
    }
    ed.pend = {};
    let n = 0, skip = 0;
    for (const p of use) {
      const tr = $('sm2Pop').querySelector(`tr[data-g="${p.g}"]`); if (!tr) continue;
      const put = (key, v, info) => { if (v == null) return; const inp = tr.querySelector(`[data-k="${key}"]`); if (inp.value.trim() && toMan(inp.value) !== v) { skip++; return; } inp.value = eok(v); (ed.pend[p.g] || (ed.pend[p.g] = {}))[key] = { v, ...info }; n++; };
      put('s', p.s, { src: 'o', sk: p.sk }); put('r', p.r, { src: p.rs, rym: p.rym, rd: p.rd });
    }
    ed.dirty = n > 0; markBad();
    const ok = $('sm2EdOk'); if (ok) ok.textContent = n ? `🔄 한판 ${ymText(ym)} 값 ${n}칸 채움 — 확인 후 [저장]` : '채울 빈 칸이 없어요';
    if (skip || later) U.toast(`${skip ? `이미 다른 값이 적힌 ${skip}칸은 그대로 뒀어요. ` : ''}${later ? `한판정리 기록 달이 다른 평형 ${later}개(${other.map(m => `${m % 100}월`).join('·')})는 기록할 달을 그 달로 바꾼 뒤 다시 눌러 주세요.` : ''}`);
  }

  /* ═════════ 📋 보이는 단지 목록 표 ═════════ */
  let listT = null;
  const entryYm = () => st.vm || NOW_YM;
  function listOn() { return !$('sm2List').hidden; }
  function setList(on, keep) {
    $('sm2List').hidden = !on; $('sm2ListBtn').classList.toggle('on', on); $('sm2Wrap').classList.toggle('wl', on);
    if (keep) { st.list = on; save(); }
    if (on) drawList();
    setTimeout(() => { if (map) { map.relayout(); queueLayout(); } }, 60);
  }
  function queueList() { if (!listOn()) return; clearTimeout(listT); listT = setTimeout(() => { const a = document.activeElement; if (a && $('sm2List').contains(a) && a.tagName === 'INPUT' && a.type !== 'search') return; drawList(); }, 250); }
  function drawList() {
    const box = $('sm2List'); if (!box || box.hidden) return;
    const ls = st.ls || (st.ls = { k: 'nm', d: 1, all: true, q: '' }), q0 = normQ(ls.q);
    const rows = [];
    for (const o of ovs.values()) {
      const cx = o.cx;
      if (o.ar) continue;                                            // 🏘 끈 지역 (회색 점)은 목록에서 뺌
      if (q0 && !normQ(cx.nm).includes(q0)) continue;
      const rs = shownRows(cx), byG = new Map(rs.map(r => [r.g, r]));
      const gs = ls.all ? [...new Set([...byG.keys(), ...(cx.ps || []).map(p => p.g).filter(g => inGRange(cx, g))])] : [...byG.keys()];
      gs.sort((a, b) => a - b).forEach(g => { const r = byG.get(g); rows.push({ cx, g, r, q: r ? r.q : null }); });
    }
    const val = (x, k) => (k === 'nm' ? x.cx.nm : k === 'g' ? x.g : !x.q ? null : k === 's' ? x.q.s : k === 'r' ? x.q.r : k === 'inv' ? (invOf(x.q) || {}).v ?? null : null);
    rows.sort((a, b) => { const x = val(a, ls.k), y = val(b, ls.k); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === 'string' ? x.localeCompare(y, 'ko') : x - y) * ls.d || a.g - b.g; });
    const ym = entryYm(), arr = (k) => (ls.k === k ? (ls.d > 0 ? ' ▲' : ' ▼') : '');
    const cell = (x, k) => { const own = x.q && x.r.ym === ym, v = x.q ? x.q[k] : null; return `<input class="li" data-k="${k}" inputmode="decimal" value="${own && v != null ? eok(v) : ''}" placeholder="${!own && v != null ? eok(v) : ''}" title="${!own && v != null ? `${ymText(x.r.ym)} 기록 (흐린 값) — 적으면 ${ymText(ym)}에 저장` : ''}">`; };
    box.innerHTML = `<div class="lh"><b>📋 화면 안 단지 ${new Set(rows.map(r => r.cx.id)).size}개</b><span class="grow"></span><button class="mini" data-lx="1" title="목록 닫기">✕</button></div>
      <div class="lh"><input type="search" id="sm2LQ" placeholder="단지 이름으로 거르기" value="${esc(ls.q)}"><label title="호가가 없는 평형도 줄로 보여 줘요"><input type="checkbox" id="sm2LAll" ${ls.all ? 'checked' : ''}> 빈 평형도</label></div>
      <p class="hint" style="margin:2px 0 4px">입력 달: <b>${Math.floor(ym / 100)}년 ${ym % 100}월</b> (위쪽 기준 달) · 흐린 숫자 = 다른 달 기록 · 칸을 고치고 Enter${[...ovs.values()].some(o => o.ar) ? ' · 🏘 끈 지역 단지는 빠졌어요' : ''}</p>
      <div class="lt"><table><thead><tr><th class="l" data-ls="nm">단지${arr('nm')}</th><th data-ls="g">평형${arr('g')}</th><th data-ls="s">매매${arr('s')}</th><th data-ls="r">전세${arr('r')}</th><th data-ls="inv">투자${arr('inv')}</th></tr></thead><tbody>
      ${rows.slice(0, 800).map(x => `<tr data-id="${esc(x.cx.id)}" data-g="${x.g}"${x.r && x.r.dim ? ' class="dim"' : ''}><td class="l"><a href="#" data-go="1">${esc(x.cx.nm)}</a></td><td>${esc(gText(x.cx, x.g))}</td><td>${cell(x, 's')}</td><td>${cell(x, 'r')}</td><td class="iv">${x.q && invOf(x.q) ? fmt(invOf(x.q).v) : ''}</td></tr>`).join('')}
      </tbody></table>${rows.length > 800 ? '<p class="hint">800줄까지만 보여요. 지도를 확대해 주세요.</p>' : ''}${!rows.length ? '<p class="hint">화면 안에 단지가 없어요. (멀리 보면 점으로만 나와서 목록도 비어요 — 확대해 주세요)</p>' : ''}</div>`;
  }
  function listSave(inp) {
    const tr = inp.closest('tr'), id = tr.dataset.id, g = +tr.dataset.g, o = ovs.get(id), cx = o ? o.cx : allCx().find(c => c.id === id); if (!cx) return;
    const v = toMan(inp.value); if (inp.value.trim() && (v == null || isNaN(v))) { inp.classList.add('bad'); return U.toast('억 단위 숫자로 적어 주세요. 예: 7.5'); }
    inp.classList.remove('bad');
    const k = String(cx.n), ym = entryYm(), rec = data[k] || (data[k] = { nm: cx.nm, code: cx.code, h: {} }); rec.h = rec.h || {};
    const old = (rec.h[g] || {})[ym] || {}, q = { s: old.s ?? null, r: old.r ?? null, ...old }, key = inp.dataset.k;
    if (q[key] === v) return;
    q[key] = v; if (q.src) { delete q.src[key]; if (key === 's') delete q.sk; if (key === 'r') { delete q.rym; delete q.rd; } }
    q.at = today();
    if (q.s == null && q.r == null && q.inv == null && !q.memo) { if (rec.h[g]) delete rec.h[g][ym]; } else (rec.h[g] || (rec.h[g] = {}))[ym] = q;
    saveData(); fillVm(); for (const oo of ovs.values()) if (oo.cx.id === id) oo.sig = '';
    redraw();
    const ivc = tr.querySelector('.iv'); if (ivc) { const iv = invOf((H(cx)[g] || {})[ym]); ivc.textContent = iv ? fmt(iv.v) : ''; }
  }

  /* ═════════ ⬇⬆ 엑셀 ═════════ */
  const XH = ['지역', '단지', '단지번호', '평형(전용㎡)', '평', '달', '매매(억)', '전세(억)', '투자금(억)', '투자금 직접', '출처', '메모'];
  const srcTxt = (q) => { const s0 = (q.src || {}); return [s0.s === 'o' ? '매매=한판' : '', s0.r === 'o' ? '전세=한판' : s0.r === 'o3' ? `전세=한판 ${q.rym % 100}월` : s0.r === 'x' ? '전세=실거래' : '', q.sk ? '세낀' : ''].filter(Boolean).join(' · ') || '직접'; };
  async function xlOut() {
    await needXLSX();
    const byN = new Map(allCx().map(c => [String(c.n), c])), out = [XH]; let arEx = 0;
    for (const [k, rec] of Object.entries(data)) {
      const cx = byN.get(k); if (!cx) continue;                      // 지금 불러온 지역 · 직접 추가 단지만
      if (areaOff(cx)) { arEx++; continue; }                         // 🏘 지역별 보기에서 끈 곳은 뺌
      for (const g of Object.keys(rec.h || {}).map(Number).sort((a, b) => a - b)) for (const y of Object.keys(rec.h[g]).map(Number).sort((a, b) => b - a)) {
        const q = rec.h[g][y]; if (!has(q)) continue; const iv = invOf(q);
        out.push([regLabel(cx.code), cx.nm, k, g, pyOf(cx, g), `${Math.floor(y / 100)}-${String(y % 100).padStart(2, '0')}`, q.s == null ? '' : q.s / 10000, q.r == null ? '' : q.r / 10000, iv ? iv.v / 10000 : '', q.inv != null ? 'Y' : '', srcTxt(q), q.memo || '']);
      }
    }
    if (out.length < 2) return U.toast(arEx ? `적은 호가가 모두 🏘 지역별 보기에서 끈 곳(단지 ${arEx}개)에 있어요. 그 지역을 켠 뒤 받아 주세요.` : '지금 불러온 지역에 적은 호가가 없어요.');
    const ws = XLSX.utils.aoa_to_sheet(out); ws['!cols'] = [16, 22, 10, 10, 6, 9, 9, 9, 9, 8, 18, 20].map(w => ({ wch: w })); ws['!autofilter'] = { ref: ws['!ref'] };
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '시세지도');
    const names = [...new Set(out.slice(1).map(r => r[0]))], d = new Date();
    XLSX.writeFile(wb, `시세지도_${(names.length <= 2 ? names.join('_') : names[0] + '외' + (names.length - 1)).replace(/[\\/:*?"<>|\s]+/g, '')}_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.xlsx`);
    U.toast(`호가 ${out.length - 1}줄을 엑셀로 받았어요.${arEx ? ` (🏘 끈 지역 단지 ${arEx}개는 뺐어요)` : ''} 고친 뒤 ⬆ 엑셀 올리기로 다시 넣을 수 있어요.`);
  }
  async function xlIn(file) {
    await needXLSX();
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' }), ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    const head = (rows[0] || []).map(x => String(x).trim()), ix = (n) => head.indexOf(n);
    if (ix('단지번호') < 0 || ix('평형(전용㎡)') < 0 || ix('달') < 0) return U.toast('양식이 달라요. ⬇ 엑셀 받기로 받은 파일의 머리줄(단지번호·평형(전용㎡)·달)을 그대로 두고 고쳐 주세요.');
    const num0 = (v) => (v === '' || v == null ? null : Math.round(+String(v).replace(/[,억\s]/g, '') * 10000));
    const byN = new Map(allCx().map(c => [String(c.n), c])), plan = []; let bad = 0, unk = 0;
    for (const r of rows.slice(1)) {
      const k = String(r[ix('단지번호')]).trim(), g = Math.floor(+r[ix('평형(전용㎡)')]); if (!k || !g) continue;
      const m = String(r[ix('달')]).match(/(\d{4})\D?(\d{1,2})/); if (!m) { bad++; continue; }
      const ym = +m[1] * 100 + +m[2], s = num0(r[ix('매매(억)')]), rr = num0(r[ix('전세(억)')]);
      const ivMan = String(r[ix('투자금 직접')] || '').trim().toUpperCase() === 'Y', inv = ivMan ? num0(r[ix('투자금(억)')]) : null, memo = ix('메모') >= 0 ? String(r[ix('메모')] || '').trim() : '';
      if ([s, rr, inv].some(v => v != null && isNaN(v))) { bad++; continue; }
      const cx = byN.get(k);
      if (!cx && !(data[k])) { unk++; continue; }
      const old = ((data[k] || {}).h || {})[g] ? data[k].h[g][ym] : null;
      const same = old && old.s === s && old.r === rr && (old.inv ?? null) === inv && (old.memo || '') === memo;
      if (!same) plan.push({ k, g, ym, s, r: rr, inv, memo, nm: cx ? cx.nm : data[k].nm, code: cx ? cx.code : data[k].code, old });
    }
    dlg(`<h3>⬆ 엑셀 올리기 — 미리보기</h3><ul class="sm"><li>바뀌거나 새로 들어갈 줄: <b>${plan.length}</b></li><li>건너뜀: 숫자·달이 잘못된 줄 <b>${bad}</b> · 모르는 단지번호 <b>${unk}</b> (그 지역을 불러온 뒤 올려 주세요)</li></ul>
      <div class="tw"><table><tr><th class="l">단지</th><th>평형</th><th>달</th><th>매매</th><th>전세</th></tr>${plan.slice(0, 300).map(p => `<tr><td class="l">${esc(p.nm)}</td><td>${p.g}</td><td>${ymText(p.ym)}</td><td>${fmt(p.s)}${p.old && p.old.s != null && p.old.s !== p.s ? ` <small>(지금 ${fmt(p.old.s)})</small>` : ''}</td><td>${fmt(p.r)}${p.old && p.old.r != null && p.old.r !== p.r ? ` <small>(지금 ${fmt(p.old.r)})</small>` : ''}</td></tr>`).join('')}</table></div>
      <div class="bar">${plan.length ? `<button class="primary" data-dlg="ok">${plan.length}줄 반영</button>` : ''}<button data-dlg="x">닫기</button></div>`, (act) => {
      if (act !== 'ok') return true;
      if (typeof Safety !== 'undefined' && Safety.point) Safety.point('시세지도 엑셀 올리기 직전').catch(() => {});
      const at = today();
      for (const p of plan) {
        const rec = data[p.k] || (data[p.k] = { nm: p.nm, code: p.code, h: {} }); rec.h = rec.h || {};
        if (p.s == null && p.r == null && p.inv == null && !p.memo) { if (rec.h[p.g]) delete rec.h[p.g][p.ym]; continue; }
        const q = { s: p.s, r: p.r, at }; if (p.inv != null) q.inv = p.inv; if (p.memo) q.memo = p.memo;
        const o = p.old;                                                   // 안 바뀐 칸은 출처(한판·실거래)를 그대로 둠
        if (o && o.src) { const src = {}; if (o.s === q.s && o.src.s) { src.s = o.src.s; if (o.sk) q.sk = true; } if (o.r === q.r && o.src.r) { src.r = o.src.r; if (o.rym) q.rym = o.rym; if (o.rd) q.rd = o.rd; } if (Object.keys(src).length) q.src = src; }
        (rec.h[p.g] || (rec.h[p.g] = {}))[p.ym] = q;
      }
      saveData(); fillVm(); refreshAll(); U.toast(`${plan.length}줄을 반영했어요.`);
      return true;
    });
  }

  /* ═════════ 연결 ═════════ */
  function wireExtra() {
    $('sm2Arr').onclick = () => { const p = $('sm2ArrPop'); if (!p.hidden) { p.hidden = true; return; } arrPop(); };
    $('sm2ArrPop').onclick = (e) => { if (e.target.closest('[data-arrx]')) { $('sm2ArrPop').hidden = true; return; } const b = e.target.closest('[data-arr]'); if (b) arrange(); };
    $('sm2ArrPop').onchange = (e) => { if (e.target.dataset.aw) { st.sh.autoWhen = e.target.value; if (e.target.value === 'move') { arrIds.forEach(id => memPos.delete(id)); arrIds.clear(); savePos(); } save(); layout(); } };
    $('sm2OpBtn').onclick = () => onepanFill().catch(er => { console.error(er); U.toast('한판정리 호가를 넣지 못했어요: ' + (er.message || er)); });
    $('sm2AddBtn').onclick = startAdd;
    $('sm2HidBtn').onclick = hidList;
    $('sm2ListBtn').onclick = () => setList(!listOn(), true);
    $('sm2XlOut').onclick = () => xlOut().catch(er => U.toast('엑셀을 만들지 못했어요: ' + (er.message || er)));
    $('sm2XlIn').onclick = () => $('sm2XlFile').click();
    $('sm2XlFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) xlIn(f).catch(er => U.toast('엑셀을 읽지 못했어요: ' + (er.message || er))); };
    $('sm2Dlg').addEventListener('click', (e) => {
      if (e.target === $('sm2Dlg')) return dlgClose();
      const b = e.target.closest('[data-dlg]'), u = e.target.closest('[data-un]');
      if (!b && !u) return;
      const act = b ? b.dataset.dlg : 'un';
      if (act === 'x') return dlgClose();
      if (!dlgFn || dlgFn(act, e) !== false) { if (act !== 'un') dlgClose(); }
    });
    const L = $('sm2List');
    L.addEventListener('click', (e) => {
      if (e.target.closest('[data-lx]')) return setList(false, true);
      const th = e.target.closest('[data-ls]'); if (th) { const ls = st.ls; ls.d = ls.k === th.dataset.ls ? -ls.d : 1; ls.k = th.dataset.ls; save(); return drawList(); }
      const a = e.target.closest('[data-go]');
      if (a) { e.preventDefault(); const id = a.closest('tr').dataset.id, o = ovs.get(id); const cx = o ? o.cx : allCx().find(c => c.id === id); if (cx) { map.setCenter(KMap.LL(cx)); if (map.getLevel() > 4) map.setLevel(4); afterJump(id, cx); } }
    });
    L.addEventListener('input', (e) => { if (e.target.id === 'sm2LQ') { st.ls.q = e.target.value; clearTimeout(listT); listT = setTimeout(() => { drawList(); const q = $('sm2LQ'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 250); } });
    L.addEventListener('change', (e) => { if (e.target.id === 'sm2LAll') { st.ls.all = e.target.checked; save(); drawList(); } else if (e.target.classList.contains('li')) listSave(e.target); });
    L.addEventListener('keydown', (e) => {
      if (!e.target.classList.contains('li') || e.key !== 'Enter') return;
      e.preventDefault(); listSave(e.target);
      const tr = e.target.closest('tr').nextElementSibling, nx = tr && tr.querySelector(`[data-k="${e.target.dataset.k}"]`); if (nx) { nx.focus(); nx.select(); }
    });
  }

  /* ── 내 위치 ── */
  function myLocation(first) {
    if (!navigator.geolocation) { if (first) startFallback(); else U.toast('이 브라우저는 위치 찾기를 지원하지 않아요.'); return; }
    say('📍 내 위치 찾는 중… (브라우저가 위치 허용을 물으면 "허용")');
    navigator.geolocation.getCurrentPosition(async (p) => {
      const ll = { lat: p.coords.latitude, lng: p.coords.longitude };
      map.setLevel(4); map.setCenter(KMap.LL(ll));
      if (myDot) myDot.setMap(null);
      const el = document.createElement('div'); el.className = 'sm2me'; el.title = '내 위치';
      myDot = new kakao.maps.CustomOverlay({ position: KMap.LL(ll), content: el, zIndex: 9 }); myDot.setMap(map);
      await index();
      const code = await regionAt(ll.lat, ll.lng);
      if (code) await addRegion(code); else say('내 위치 지역은 네이버 단지 목록이 아직 없어요. ＋ 지역에서 골라 주세요.');
    }, () => { if (first) startFallback(); else U.toast('위치를 가져오지 못했어요. 브라우저의 위치 허용을 확인하세요.'); }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
  }
  function startFallback() {
    if (st.codes.length) { Promise.all(st.codes.map(regionFile)).then(() => { chips(); fitTo(st.codes); redraw(); }); }
    else { say('＋ 지역에서 지역을 골라 주세요.'); openRegPop(); }
  }
  function openRegPop() { const p = $('sm2RegPop'); p.hidden = false; regPop(); }

  /* ── 이벤트 ── */
  /** 저장된 필터 값 → 입력칸 */
  function fillFilter() {
    const f = st.f, set = (id, v) => { $(id).value = v ?? ''; };
    $('sm2Unit').value = f.unit === 'py' ? 'py' : 'm2';
    set('sm2GMin', f.gMin); set('sm2GMax', f.gMax); set('sm2HMin', f.hhMin); set('sm2HMax', f.hhMax); set('sm2YF', f.yFrom); set('sm2YT', f.yTo);
    set('sm2SMin', f.sMin); set('sm2SMax', f.sMax); set('sm2IMin', f.iMin); set('sm2IMax', f.iMax);
    $('sm2HNa').checked = !!f.hhNa; $('sm2Dosi').checked = !!f.dosi; $('sm2Priced').checked = !!f.priced;
    root.querySelectorAll('[data-kind]').forEach(x => { x.checked = f.kinds.includes(x.dataset.kind); });
  }
  function readFilter() {
    const f = st.f, v = (id) => $(id).value.trim();
    f.unit = $('sm2Unit').value; f.gMin = v('sm2GMin'); f.gMax = v('sm2GMax'); f.hhMin = v('sm2HMin'); f.hhMax = v('sm2HMax'); f.hhNa = $('sm2HNa').checked;
    f.yFrom = v('sm2YF'); f.yTo = v('sm2YT'); f.dosi = $('sm2Dosi').checked; f.priced = $('sm2Priced').checked;
    f.sMin = v('sm2SMin'); f.sMax = v('sm2SMax'); f.iMin = v('sm2IMin'); f.iMax = v('sm2IMax');
    f.kinds = [...root.querySelectorAll('[data-kind]')].filter(x => x.checked).map(x => x.dataset.kind);
    save(); refreshAll();
  }
  function wire() {
    let ft = null;
    $('sm2Filt').addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(readFilter, 250); });
    $('sm2Filt').addEventListener('change', () => { clearTimeout(ft); readFilter(); });
    $('sm2Unit').addEventListener('change', () => { $('sm2GMin').value = ''; $('sm2GMax').value = ''; readFilter(); });     // 단위를 바꾸면 숫자 뜻이 달라지므로 비움
    $('sm2FReset').onclick = () => { st.f = { ...DEF_F, kinds: DEF_F.kinds.slice() }; fillFilter(); readFilter(); };   // 지도는 그대로 두고 필터 칸만 되돌림
    $('sm2Vm').onchange = () => { st.vm = +$('sm2Vm').value || 0; save(); refreshAll(); };
    $('sm2RegBtn').onclick = async () => { const p = $('sm2RegPop'); if (!p.hidden) { p.hidden = true; return; } $('sm2ShPop').hidden = true; await index(); openRegPop(); };
    $('sm2RegPop').onclick = (e) => { if (e.target.closest('[data-close]')) { $('sm2RegPop').hidden = true; return; } const g = e.target.closest('[data-go]'); if (g) goRegion(g.dataset.go); };
    $('sm2RegPop').onchange = (e) => { if (e.target.id === 'sm2Sido') { $('sm2RegPop').dataset.sido = e.target.value; regPop(); } };
    wireFind(); wireExtra();
    $('sm2ArBtn').onclick = (e) => { e.stopPropagation(); const p = $('sm2ArPop'); if (!p.hidden) { p.hidden = true; return; } $('sm2RegPop').hidden = true; $('sm2ShPop').hidden = true; p.hidden = false; arPop(); };
    $('sm2ArPop').onclick = arClick;
    $('sm2ArPop').onchange = arChange;
    $('sm2ArPop').addEventListener('input', (e) => { if (e.target.id !== 'sm2ArQ') return; arQ = e.target.value; const c = e.target.selectionStart; arPop(); const i = $('sm2ArQ'); if (i) { i.focus(); try { i.setSelectionRange(c, c); } catch (er) { /* 무시 */ } } });
    $('sm2Chips').onclick = (e) => { const b = e.target.closest('[data-rc]'); if (!b) return; const k = 'r:' + b.dataset.rc, off = hidAll().has(k); setArea([k], off); U.toast(`${regLabel(b.dataset.rc)}: ${off ? '다시 보여요' : '단지를 숨겼어요 (회색 점) · 칩을 다시 누르면 보여요'}`); };
    $('sm2ShBtn').onclick = () => { const p = $('sm2ShPop'); if (!p.hidden) { p.hidden = true; return; } $('sm2RegPop').hidden = true; p.hidden = false; shPop(); };
    $('sm2ShPop').onclick = shClick;
    $('sm2ShPop').addEventListener('change', (e) => { if (e.target.type !== 'range' && e.target.type !== 'color') shChange(e); });
    $('sm2ShPop').addEventListener('input', (e) => { if (['number', 'range', 'color'].includes(e.target.type) || e.target.dataset.col === 'cuts') shChange(e); });
    $('sm2ShPop').addEventListener('toggle', (e) => { if (e.target.id === 'sm2ColD') $('sm2ShPop').dataset.col = e.target.open ? '1' : ''; }, true);
    $('sm2Ds').onchange = () => { const v = $('sm2Ds').value; if (v === '__more') { $('sm2Ds').value = st.sh.design; openGal(); } else setDesign(v); };
    $('sm2GalBtn').onclick = openGal;
    $('sm2Gal').onclick = galClick;
    $('sm2Fs').onclick = () => setFs(!root.querySelector('.sm2box').classList.contains('fs'));
    $('sm2Cap').onclick = () => setCap(true);
    $('sm2CapX').onclick = () => setCap(false);
    $('sm2Big').onclick = bigAsk;
    $('sm2BigBar').onclick = (e) => { const b = e.target.closest('[data-big]'); if (!b) return; const a = b.dataset.big; if (a === 'pdf') bigPrint(); else if (a === 'x') bigOff(); else if (a === 'k4') { const lv = big.lv, c = big.c; bigOff(); setTimeout(() => { map.setLevel(lv); map.setCenter(c); setTimeout(() => bigOn(4), 120); }, 120); } };
    $('sm2Rst').onclick = resetPos;
    $('sm2FoldBtn').onclick = () => setFold(!$('sm2Filt').classList.contains('fold'), true);
    let rzT = null; window.addEventListener('resize', () => { if (root.hidden) return; clearTimeout(rzT); rzT = setTimeout(() => { if (map) { map.relayout(); queueLayout(); } }, 200); });
    $('sm2Me').onclick = () => myLocation(false);
    $('sm2Fit').onclick = () => { if (st.codes.length) fitTo(st.codes); };
    const pop = $('sm2Pop');
    pop.onclick = popAct;
    pop.addEventListener('input', (e) => { if (e.target.matches('input.e')) { ed.dirty = true; markBad(); const ok = $('sm2EdOk'); if (ok) ok.textContent = ''; } });
    pop.addEventListener('change', (e) => {
      if (e.target.id === 'sm2EdYm') changeYm(+e.target.value);
      if (e.target.id === 'sm2EdYm2' && e.target.value) { const [y, m] = e.target.value.split('-').map(Number); changeYm(y * 100 + m); }
    });
    pop.addEventListener('paste', pasteGrid);
    pop.addEventListener('keydown', (e) => {
      if (!e.target.matches('input.e')) return;
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveEd(); return; }
      if (e.key === 'Enter') {                                           // 아래 칸으로
        e.preventDefault();
        const tr = e.target.closest('tr').nextElementSibling, nx = tr && tr.querySelector(`[data-k="${e.target.dataset.k}"]`);
        if (nx) { nx.focus(); nx.select(); }
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || root.hidden) return;
      const box = root.querySelector('.sm2box');
      if (addMode) startAdd();
      else if (big && $('sm2Dlg').hidden) bigOff();
      else if (!$('sm2Dlg').hidden) dlgClose();
      else if (!$('sm2ArrPop').hidden) $('sm2ArrPop').hidden = true;
      else if (!$('sm2FDrop').hidden) $('sm2FDrop').hidden = true;
      else if (!$('sm2Gal').hidden) $('sm2Gal').hidden = true;
      else if (!$('sm2ArPop').hidden) $('sm2ArPop').hidden = true;
      else if (!$('sm2RegPop').hidden) $('sm2RegPop').hidden = true; else if (!$('sm2ShPop').hidden) $('sm2ShPop').hidden = true; else if (cur) closePop();
      else if (box.classList.contains('cap')) setCap(false); else if (box.classList.contains('fs')) setFs(false);
    });
    document.addEventListener('click', (e) => {
      const p = $('sm2RegPop'); if (p && !p.hidden && !p.contains(e.target) && e.target.id !== 'sm2RegBtn') p.hidden = true;
      const ap = $('sm2ArPop'); if (ap && !ap.hidden && !ap.contains(e.target) && !e.target.closest('#sm2ArBtn') && document.body.contains(e.target)) ap.hidden = true;
      const q = $('sm2ShPop'); if (q && !q.hidden && !q.contains(e.target) && e.target.id !== 'sm2ShBtn' && document.body.contains(e.target)) q.hidden = true;
    });
  }

  async function init() {
    if (inited) return;
    inited = true;
    loadOpts(); loadData(); loadPos(); css(); html(); wire(); chips(); fillVm(); fillDs(); applyFont();
    if (typeof CxLabels !== 'undefined') CxLabels.onChange(() => { if (SS && !SS.LIST.some(d => d.id === st.sh.design)) { st.sh.design = 'S1'; save(); } fillDs(); refreshAll(); });   // 내 디자인을 고치거나 지우면 바로 반영
    setFold(st.fold == null ? true : !!st.fold, false);          // 처음엔 필터를 접어 지도를 넓게 (2026.12.24: PC 도) · 편 상태는 기억
    hidBtn();
    if (st.list == null ? window.innerWidth >= 1200 : st.list) setList(true, false);     // 넓은 화면은 처음에 목록 표를 열어 둠
    if (!KMap.ready()) { $('sm2Map').innerHTML = `<p class="empty" style="padding:20px">${KMap.needKeyHtml}</p>`; return; }
    try { await KMap.load(); } catch (e) { $('sm2Map').innerHTML = `<p class="empty" style="padding:20px">${esc(e.message || e)}</p>`; return; }
    await index();
    const v = st.view && st.view.lat ? st.view : { lat: 37.3943, lng: 126.9568, lv: 5 };
    map = KMap.create($('sm2Map'), v, v.lv || 5);
    applyFont();
    geocoder = new kakao.maps.services.Geocoder();
    kakao.maps.event.addListener(map, 'click', (e) => { if (addMode && e && e.latLng) { addAt({ lat: e.latLng.getLat(), lng: e.latLng.getLng() }); return; } if (cur) closePop(); });
    kakao.maps.event.addListener(map, 'zoom_start', () => { clearTimeout(moreT); clearTimeout(layT); wait(true); });
    kakao.maps.event.addListener(map, 'dragstart', () => clearTimeout(moreT));
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { for (const o of ovs.values()) o.size = null; if (!root.hidden) queueLayout(); });      // 글꼴이 늦게 오면 라벨 너비가 달라짐
    kakao.maps.event.addListener(map, 'idle', () => {
      const c = map.getCenter(); st.view = { lat: +c.getLat().toFixed(5), lng: +c.getLng().toFixed(5), lv: map.getLevel() }; save();
      redraw();
      clearTimeout(idleT); idleT = setTimeout(autoRegions, 500);
    });
    if (st.codes.length) {
      say('단지 불러오는 중…');
      await Promise.all(st.codes.map(regionFile));
      chips();
      if (!st.view) fitTo(st.codes);
      redraw();
      autoRegions();
    } else myLocation(true);
  }
  /** 탭을 열 때 (app.js 가 부름) */
  async function open() {
    if (!inited) await init();
    else if (map) { map.relayout(); redraw(); }
  }
  /** 다른 기기에서 바뀐 호가가 들어왔을 때 (js/autosync.js 가 부름) */
  function reload() {
    loadData();
    if (!inited) return;
    hidMemo = null; custCache.clear(); loadStyle(); loadPos(); fillDs(); fillVm(); hidBtn(); chips(); refreshAll(); queueList();
    if (!$('sm2ArPop').hidden) arPop();
    if (!$('sm2ShPop').hidden) shPop();
  }
  return { open, reload, _st: () => st, _data: () => data, _loaded: () => loaded, _map: () => map };
})();
