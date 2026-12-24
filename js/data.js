/* ─────────────────────────────────────────────────────────
   data.js — 데이터 읽기 + 공통 계산/도구
   (화면과 무관한 기능은 모두 여기 있습니다)

   데이터 파일 구조
     data/regions.json              [[지역코드, 시도, 시군구, 등급], …]
     data/index/{지역코드}.json      { c: {단지키: 건축년도}, y: {sale:[연도…], rent:[연도…]} }
     data/sale/{지역코드}/{연도}.json  { 단지키: { 면적키: [월일,층,금액, 월일,층,금액, …] } }
     data/rent/…                    (전세, 구조 동일)
     단지키 = "동|지번|단지명",  면적키 = 전용면적(끝에 d 가 붙으면 직거래),  금액 단위 = 만원
   ───────────────────────────────────────────────────────── */
/** 엑셀 라이브러리(약 880KB)는 처음부터 읽지 않고, 엑셀을 저장·읽을 때 한 번만 불러옵니다. */
let _xlsxP = null;
function needXLSX() {
  if (typeof XLSX !== 'undefined') return Promise.resolve();
  if (!_xlsxP) _xlsxP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'lib/xlsx.full.min.js';
    s.onload = () => res(); s.onerror = () => { _xlsxP = null; rej(new Error('엑셀 기능(lib/xlsx.full.min.js)을 불러오지 못했습니다.')); };
    document.head.appendChild(s);
  });
  return _xlsxP;
}

const Data = (() => {
  const cache = new Map();

  /* 속도·요청 수: 자료 파일은 "수집 시각(status.json)" 을 주소 뒤에 붙여 받습니다.
     → 수집으로 자료가 바뀌면 주소가 달라져 새로 받고, 안 바뀌었으면 브라우저에 저장된 것을 그대로 씁니다(요청 0번).
     예전엔 { cache: 'no-cache' } 라서 새로고침할 때마다 파일 하나하나를 서버에 "바뀌었어요?" 하고 물어봤습니다. */
  let verP = null;
  function dataVer() {
    if (!verP) verP = getJson('status.json', null)
      .then(j => (j && (j.updatedAt || j.lastUpdate) ? encodeURIComponent(String(j.updatedAt || j.lastUpdate)) : String(Math.floor(Date.now() / 600000))))
      .catch(() => String(Math.floor(Date.now() / 600000)));
    return verP;
  }
  /* 2026.12 바뀐 파일만 다시 받기: 자료 사이트가 배포할 때 만드는 ver.json(파일마다 내용 지문)을 먼저 한 번 읽고,
     파일 주소 뒤에 그 파일의 지문을 붙입니다 → 내용이 같으면 주소도 같아서 저장해 둔 것을 그대로 씀(요청 0번).
     ver.json 이 없거나 목록에 없는 파일은 예전처럼 수집 시각을 붙임. 오래된 해 실거래는 지역마다 묶은 지문(sale/코드/old). */
  let mapP = null;
  function verMap() {
    if (!mapP) mapP = fetch(`${CONFIG.DATA_URL}/ver.json?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null)).catch(() => null);
    return mapP;
  }
  async function withVer(path) {
    const m = await verMap();
    if (m && m.f) {
      let v = m.f[path];
      if (!v) { const t = /^(sale|rent)\/(\d{5})\/(\d{4})\.json$/.exec(path); if (t && +t[3] < (m.y0 || 0)) v = m.f[`${t[1]}/${t[2]}/old`]; }
      if (v) return `${CONFIG.DATA_URL}/${path}?v=${v}`;
    }
    return `${CONFIG.DATA_URL}/${path}?v=${await dataVer()}`;
  }

  function getJson(path, fallback) {
    if (!cache.has(path)) {
      const p = path === 'status.json'
        ? fetch(`${CONFIG.DATA_URL}/${path}`, { cache: 'no-cache' })
        : withVer(path).then(u => fetch(u));
      cache.set(path, p.then(r => (r.ok ? r.json() : fallback)).catch(() => fallback));
    }
    return cache.get(path);
  }

  /** 네이버 단지 목록(data/naver/○○.json) — 지문이 같으면 저장해 둔 것을 그대로 씀.
      예전에는 주소에 시각(?t=…)을 붙여, 켤 때마다(10분이 지나면) 107개 3.7MB 를 다시 받았음. 바뀐 파일만 새로 받게 함 (2026.12.24) */
  const naver = (file) => withVer(`naver/${file}`).then(u => fetch(u)).then(r => (r.ok ? r.json() : null)).catch(() => null);

  const regions = () => getJson('regions.json', []);
  const status = () => getJson('status.json', null);
  const index = (code) => getJson(`index/${code}.json`, { c: {}, y: { sale: [], rent: [] } });

  /** 한 지역의 여러 해 파일을 읽어 { sale: {연도: 자료}, rent: {…} } 로 돌려줌 */
  async function loadYears(code, fromYear, toYear) {
    const idx = await index(code);
    const out = { sale: {}, rent: {} };
    const jobs = [];
    for (const kind of ['sale', 'rent']) {
      for (const y of idx.y[kind] || []) {
        if (y >= fromYear && y <= toYear) {
          jobs.push(getJson(`${kind}/${code}/${y}.json`, {}).then(d => { out[kind][y] = d; }));
        }
      }
    }
    await Promise.all(jobs);
    return out;
  }

  function parseKey(key) {
    const p = key.split('|');
    return { dong: p[0], jibun: p[1] || '', name: p.slice(2).join('|') };
  }

  /** 연도별 자료에서 거래를 하나씩 꺼내 fn(단지키, 거래) 호출. keyFilter(단지키) 가 false 면 건너뜀 */
  function eachTrade(yearMap, keyFilter, fn) {
    for (const y of Object.keys(yearMap)) {
      const ydata = yearMap[y];
      for (const key in ydata) {
        if (keyFilter && !keyFilter(key)) continue;
        const areas = ydata[key];
        for (const akey in areas) {
          const direct = akey.endsWith('d');
          const area = parseFloat(akey);
          const g = Math.floor(area);
          const flat = areas[akey];
          for (let i = 0; i < flat.length; i += 3) {
            fn(key, { d: y * 10000 + flat[i], area, g, direct, floor: flat[i + 1], price: flat[i + 2] });
          }
        }
      }
    }
  }

  /** 전고점·전저점 (대시보드 전체가 이 한 곳의 기준을 씀). trades = 한 단지·한 평형의 거래 (순서 상관없음)
      같은 평형의 "달마다 평균 매매가"(월평균)로 찾습니다. 기간은 js/config.js 의 PEAK_RANGE · TROUGH_TO (전국 공통)
      · 전고점 peak   = PEAK_RANGE(2021.01~2022.12) 중 월평균이 가장 높은 달 (1건짜리 달도 인정, 같으면 나중 달)
      · 전저점 trough = 전고점 다음 달 ~ TROUGH_TO(2024.12): 앞뒤 달을 묶은 3개월 평균이 가장 낮은 구간을 고른 뒤,
                        그 앞뒤 한 달 안에서 실제 월평균이 가장 낮은 달 (같으면 먼저 달). 한두 건 튀는 거래를 거르기 위함
      · 최근 recent   = 가장 최근에 거래가 있던 달의 월평균 → 하락률·상승률의 기준
      · 기간 밖 고점 outside = 2020년(PEAK_FROM~) 또는 2023년 이후에 3개월 평균이 전고점보다 높은 구간의 가장 높은 달
      · hot  = 최근 월평균이 전고점보다 높음 (🔥 전고점 돌파)
      · warn = 기간 밖 고점이 있음 (최근이어도 표시) → 화면에 📈 기간 밖 고점 (전고점이 없으면 기간 밖에서 가장 높은 달)
      돌려주는 달 값: { d: 연월일(그 달 1일), ym, price: 월평균(만원), n: 건수, m: 1(월평균 표시), floor: null } */
  const ymAdd = (ym, k) => { const t = Math.floor(ym / 100) * 12 + (ym % 100) - 1 + k; return Math.floor(t / 12) * 100 + (t % 12) + 1; };
  function peakTrough(trades) {
    const PR = CONFIG.PEAK_RANGE || [202101, 202212], TT = CONFIG.TROUGH_TO || 202412, SCAN = Math.floor((CONFIG.PEAK_FROM || 20200101) / 100);
    const mp = new Map();                                      // 연월 → { s: 합계, n: 건수 }
    for (const t of trades || []) {
      if (!t || !(t.price > 0) || !t.d) continue;
      const ym = Math.floor(t.d / 100), o = mp.get(ym);
      if (o) { o.s += t.price; o.n++; } else mp.set(ym, { s: t.price, n: 1 });
    }
    const yms = [...mp.keys()].sort((a, b) => a - b);
    const avg = (ym) => { const o = mp.get(ym); return o ? o.s / o.n : null; };
    const win = (ym, lo, hi, a = -1, b = 1) => {               // ym 앞뒤 달을 묶은 평균 (lo~hi 밖의 달은 섞지 않음)
      let s = 0, n = 0;
      for (let k = a; k <= b; k++) { const x = ymAdd(ym, k); if (x < lo || x > hi) continue; const o = mp.get(x); if (o) { s += o.s; n += o.n; } }
      return n ? s / n : null;
    };
    const snap = (ym, lo, hi, low) => {                        // ym 앞뒤 한 달 안에서 실제 월평균이 가장 낮은(높은) 달
      let best = null;
      for (let k = -1; k <= 1; k++) {
        const x = ymAdd(ym, k); if (x < lo || x > hi || !mp.has(x)) continue;
        const p = avg(x); if (best == null || (low ? p < avg(best) : p > avg(best))) best = x;
      }
      return best;
    };
    const mk = (ym) => { const o = mp.get(ym); return { d: ym * 100 + 1, ym, price: Math.round(o.s / o.n), n: o.n, m: 1, floor: null }; };

    let pk = null;                                             // 전고점 달
    for (const ym of yms) if (ym >= PR[0] && ym <= PR[1] && (pk == null || avg(ym) >= avg(pk))) pk = ym;
    let tr = null;                                             // 전저점 달
    if (pk != null) {
      const lo = ymAdd(pk, 1), hi = TT;
      let c = null, cw = null;
      for (const ym of yms) if (ym >= lo && ym <= hi) { const w = win(ym, lo, hi); if (cw == null || w < cw) { c = ym; cw = w; } }
      if (c != null) tr = snap(c, lo, hi, true);
    }
    const last = yms.length ? yms[yms.length - 1] : null;
    let out = null, outW = null;                               // 기간 밖 고점 (2020년 / 2023년 이후)
    const pkP = pk != null ? avg(pk) : null;
    for (const ym of yms) {
      if (ym < SCAN || (ym >= PR[0] && ym <= PR[1])) continue;
      const before = ym < PR[0], lo = before ? SCAN : ymAdd(PR[1], 1), hi = before ? ymAdd(PR[0], -1) : 999912;
      const w = win(ym, lo, hi);
      if (w != null && (pkP == null || w > pkP) && (outW == null || w > outW)) { out = ym; outW = w; }
    }
    if (out != null) { const before = out < PR[0]; out = snap(out, before ? SCAN : ymAdd(PR[1], 1), before ? ymAdd(PR[0], -1) : 999912, false); }

    const peak = pk != null ? mk(pk) : null, trough = tr != null ? mk(tr) : null, recent = last != null ? mk(last) : null;
    const outside = out != null ? mk(out) : null;
    const warn = !!outside;                                    // 📈 표시 여부 (기간 밖에 전고점보다 높은 구간이 있으면 늘 표시)
    const hot = !!(peak && recent && recent.price > peak.price);
    return { peak, trough, recent, outside, warn, hot };
  }

  /** 전고점·전저점·등락률 계산. sale/rent = 날짜순 거래 배열
      · last = 최근 거래 1건(화면의 "최근 매매"), recent = 최근 거래가 있던 달의 월평균 → 하락률·상승률은 recent 기준 */
  function stats(sale, rent, noDirect) {
    const s = noDirect ? sale.filter(t => !t.direct) : sale;
    const pick = (arr) => ({ last: arr[arr.length - 1] || null, ...peakTrough(arr) });
    const a = pick(s), b = pick(rent);
    const rate = (x, base) => (x && base ? (x.price / base.price - 1) * 100 : null);
    return {
      last: a.last, peak: a.peak, trough: a.trough, recent: a.recent, outside: a.outside, warn: a.warn, hot: a.hot,
      drop: rate(a.recent, a.peak),        // 전고대비 하락률(%) — 최근 월평균 기준
      rise: rate(a.recent, a.trough),      // 전저대비 상승률(%) — 최근 월평균 기준
      rentLast: b.last, rentPeak: b.peak, rentTrough: b.trough, rentRecent: b.recent,
      rentDrop: rate(b.recent, b.peak), rentRise: rate(b.recent, b.trough),
      ratio: a.last && b.last ? b.last.price / a.last.price * 100 : null,  // 전세가율(%)
    };
  }

  /** 하락률·상승률 기준값: 내가 적은 값(호가 등)이 없을 때 쓰는 실거래 기준 = 최근 월평균 (없으면 최근 거래 1건) */
  const refPrice = (rl) => (rl ? (rl.recent?.price ?? rl.sale?.price ?? rl.last?.price ?? null) : null);

  /** 한 단지·한 평형의 거래를 날짜순으로 → { sale:[…], rent:[…] }. g 를 비우면 모든 평형 */
  async function complexTrades(code, key, g, fromYear, toYear) {
    const data = await loadYears(code, fromYear, toYear);
    const out = { sale: [], rent: [] };
    for (const kind of ['sale', 'rent']) {
      eachTrade(data[kind], k => k === key, (k, t) => { if (g == null || t.g === g) out[kind].push(t); });
      out[kind].sort((a, b) => a.d - b.d);
    }
    return out;
  }

  /** 작은 상태 파일만 잊고 다시 받게 함 (큰 자료·실거래는 그대로 둠) — 수집 상태 확인용 */
  const STATUS_FILES = ['status.json', 'extra_status.json', 'kapt_file_status.json', 'population_status.json', 'supply_status.json', 'migration_status.json', 'bldg_status.json'];
  function refreshStatus() { STATUS_FILES.forEach(f => cache.delete(f)); mapP = null; }

  /** 저장해 둔 파일을 잊고 다음에 다시 받게 함 (code 를 주면 그 지역만) */
  function refresh(code) {
    for (const k of [...cache.keys()]) if (!code || k.includes(`/${code}/`) || k === `index/${code}.json`) cache.delete(k);
    if (code) kaptCache.delete(code); else kaptCache.clear();
    mapP = null;                                                   // 지문 표도 새로 받아서 바뀐 파일이면 새로 받게
  }

  const summary = () => getJson('summary.json', null);
  /* 전국 단지 이름 목록 = 실거래 단지(names.json) + 실거래가 아직 없는 단지(names_extra.json: K-apt·청약홈, scripts/names_extra.py)
     보충 단지 정보: extraOf(지역코드, 단지키) → { hh, year, ym, src, addr, approx }  (실거래 단지면 null) */
  let EX = {}, namesP = null;
  const names = () => namesP || (namesP = Promise.all([getJson('names.json', null), getJson('names_extra.json', null)]).then(([a, x]) => {
    if (!a || !a.r) return a;
    EX = (x && x.r) || {};
    const r = {}; let n = a.n || 0;
    for (const c of Object.keys(a.r)) r[c] = a.r[c];
    for (const c of Object.keys(EX)) {
      const have = new Set(r[c] || []), add = Object.keys(EX[c]).filter(k => !have.has(k));
      if (add.length) { r[c] = (r[c] || []).concat(add); n += add.length; }
    }
    return { ...a, n, r };
  }));
  function extraOf(code, key) {
    const v = EX[code] && EX[code][key]; if (!v) return null;
    const ym = v[2] === 'k' ? null : v[1];
    return { hh: v[0] || null, year: v[2] === 'k' ? (v[1] || null) : Math.floor(v[1] / 100), ym, src: v[2], addr: v[3] || '', approx: v[2] === 's1' };
  }
  /** 단지 정보(세대수 등): { m: {단지키: [세대수, 동수, 단지코드]} } — 아직 못 받은 지역은 빈 값 */
  /** 단지 세대수 등: 네이버 단지 목록(data/naver) → K-apt(data/kapt) → 건축물대장(data/bldg) 합본.  m[단지키] = [세대수, 동수, 단지코드, 복도유형, 표시]
      · K-apt 값이 먼저. 단, K-apt 가 여러 단지를 한데 묶은 값('g')이면 지번별로 정확한 건축물대장 값으로 바꿈
      · K-apt 에 없으면 건축물대장 값으로 채움(표시 'b').  b[단지키] = [세대수, 용적률, 건폐율, 동수, 출처]  (용적률 0 = 대장에 없음) */
  const kaptCache = new Map();
  const kapt = (code) => {
    if (!kaptCache.has(code)) kaptCache.set(code, Promise.all([
      getJson(`kapt/${code}.json`, { m: {} }), getJson(`bldg/${code}.json`, { m: {} }), names().catch(() => null),
      getJson('naver/index.json', null).then(ix => (ix && ix.r && ix.r[code] ? getJson(`naver/${code}.json`, null) : null)).catch(() => null),   // 목록이 있는 지역만 받음 (없는 지역에 404 안 남김)
    ]).then(([k, b, , nv]) => {
      const m = Object.assign({}, (k && k.m) || {}), bm = (b && b.m) || {};
      for (const key in bm) {
        const v = bm[key], cur = m[key];
        if (!v || !v[0]) continue;
        if (!cur || !cur[0] || cur[4] === 'g') m[key] = [v[0], v[3] || (cur && cur[1]) || 0, (cur && cur[2]) || '', (cur && cur[3]) || '', 'b'];
      }
      /* 2026.12: 세대수는 네이버 단지 목록(data/naver/<지역>.json)을 가장 먼저 씀 — 연결된 실거래 단지키(a)마다 hh 로 덮어씀 (표시 'n').
         동수·단지코드·복도유형은 원래 값을 그대로 둠. 네이버 목록이 없는 지역은 예전처럼 K-apt → 건축물대장 */
      ((nv && nv.items) || []).forEach((it) => {
        if (!it || !(+it.hh > 0) || !Array.isArray(it.a)) return;
        it.a.forEach((x) => { if (!x || x[0] !== code || !x[1]) return; const cur = m[x[1]]; m[x[1]] = [+it.hh, (cur && cur[1]) || +it.dc || 0, (cur && cur[2]) || '', (cur && cur[3]) || '', 'n']; });
      });
      for (const key of Object.keys(EX[code] || {})) {             // 실거래 없는 단지 (K-apt·청약홈)
        const e = extraOf(code, key); if (e && e.hh && !(m[key] && m[key][0])) m[key] = [e.hh, 0, '', '', e.approx ? 'x' : 'e'];
      }
      return { m, b: bm };
    }));
    return kaptCache.get(code);
  };
  /** 용적률(%) — 건축물대장에 있을 때만, 없으면 null */
  const vlRat = (kp, key) => { const v = kp && kp.b && kp.b[key]; return v && v[1] > 0 ? v[1] : null; };
  const bldgStatus = () => getJson('bldg_status.json', null);
  const signals = () => getJson('signals.json', null);      // 시장 신호 (신고가·급락·월별 거래량)
  const rone = () => getJson('rone.json', null);
  const monthly = () => getJson('monthly_summary.json', null);   // 월간 요약 (scripts/monthly_summary.py)
  const kbWeekly = () => getJson('kb_weekly.json', null);    // KB 주간 시계열 (kb/ 폴더 엑셀을 자동 변환)            // 한국부동산원 가격지수
  const extraStatus = () => getJson('extra_status.json', null);
  const cx = (sd) => getJson(`cx/${sd}.json`, null);   // 단지 요약 (비슷한 단지 찾기용, scripts/cx_summary.py)
  const kaptFile = () => getJson('kapt_file_status.json', null);   // K-apt 엑셀 → 세대수 변환 결과 (scripts/kapt_file.py)

  return { json: getJson, verUrl: withVer, naver, refreshStatus, regions, status, index, loadYears, parseKey, eachTrade, stats, peakTrough, refPrice, ymAdd, complexTrades, refresh, summary, kapt, vlRat, extraOf, bldgStatus, signals, rone, monthly, kbWeekly, extraStatus, kaptFile, cx, names };
})();

/* ───────────── 공통 도구 ───────────── */
const U = {
  esc: (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  /** 만원 → "12억 3,000" */
  price(v) {
    if (v == null) return '-';
    const neg = v < 0; v = Math.abs(Math.round(v));
    const eok = Math.floor(v / 10000), rest = v % 10000;
    const txt = eok ? `${eok}억${rest ? ' ' + rest.toLocaleString() : ''}` : rest.toLocaleString();
    return (neg ? '-' : '') + txt;
  },
  date: (d) => (d ? `${String(d).slice(2, 4)}.${String(d).slice(4, 6)}.${String(d).slice(6, 8)}` : ''),
  /** 전고점·전저점 날짜 글자: 월평균 값이면 "2022.05"(+ 1건이면 " · 1건"), 거래 1건이면 예전처럼 "22.05.14" */
  ptd: (t) => (!t ? '' : t.m ? `${String(t.ym).slice(0, 4)}.${String(t.ym).slice(4, 6)}${t.n === 1 ? ' · 1건' : ''}` : U.date(t.d)),
  /** 월평균 값의 "2022.05 · 3건 평균" (거래 1건 값이면 날짜만) */
  ptdn: (t) => (!t ? '' : t.m ? `${String(t.ym).slice(0, 4)}.${String(t.ym).slice(4, 6)} · ${t.n}건 평균` : U.date(t.d)),
  /** 🔥 전고점 돌파 / 📈 기간 밖 고점 표시 (pt = Data.peakTrough·stats 결과 또는 Real.get 값). text=true 면 글자만 */
  ptMark(pt, text) {
    if (!pt) return '';
    const o = pt.outside, out = [], ico = text === 'i';            // 'i' = 표 칸이 좁은 곳: 그림만 (마우스를 올리면 설명)
    if (ico) text = false;
    if (pt.warn && o) {
      const tip = `기간 밖 고점: ${U.ptd(o)} 월평균 ${U.price(o.price)}. ${pt.peak ? '2021~2022년 전고점보다 높았던 달이 있어요' : '2021~2022년 거래가 없어 기간 밖에서 가장 높은 달을 보여 드려요'} (앞뒤 달을 묶은 3개월 평균 기준).`;
      out.push(text ? `📈 기간 밖 고점 ${U.ptd(o)} ${U.price(o.price)}` : ico ? `<span class="pti" title="${U.esc(tip)}">📈</span>` : `<span class="ptout" title="${U.esc(tip)}">📈 기간 밖 고점 ${U.ptd(o)}</span>`);
    }
    if (pt.hot) out.push(text ? '🔥 전고점 돌파' : `<span class="${ico ? 'pti' : 'pthot'}" title="전고점 돌파 — 최근 월평균이 2021~2022년 전고점보다 높아요">🔥${ico ? '' : ' 전고점 돌파'}</span>`);
    return out.join(ico ? '' : ' ');
  },
  pct: (v, digits = 1) => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`),
  cls: (v) => (v == null || v === 0 ? '' : v > 0 ? 'up' : 'down'),
  diff: (v) => (v == null ? '-' : v === 0 ? '0' : `${v > 0 ? '+' : '-'}${U.price(Math.abs(v))}`),
  today: () => { const t = new Date(); return t.getFullYear() * 10000 + (t.getMonth() + 1) * 100 + t.getDate(); },
  /** 시도·시군구 → 엑셀의 "시", "구" */
  siGu(sido, sgg) {
    if (sgg.includes(' ')) { const [si, ...gu] = sgg.split(' '); return [si, gu.join(' ')]; }
    if (/특별시|광역시|특별자치시/.test(sido)) return [sido.replace(/특별자치시|특별시|광역시/, ''), sgg];
    return [sgg, ''];
  },
  landLink: (sgg, dong, name, nv) => CONFIG.landLink(sgg, dong, name, nv),
  toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(U._t); U._t = setTimeout(() => { el.hidden = true; }, 2600);
  },
  /** 엑셀 저장. sheets = [{ name, rows: [[…], …] }] · opt.b64 = 저장하지 않고 파일 내용(base64)만 돌려줌 (수집 도우미로 보낼 때) */
  async xlsx(filename, sheets, opt) {
    await needXLSX();                                // 처음 한 번만 엑셀 라이브러리를 받음
    const wb = XLSX.utils.book_new();
    for (const s of sheets) {
      const ws = XLSX.utils.aoa_to_sheet(s.rows);
      const head = s.rows[0] || [];
      ws['!cols'] = head.map((h, i) => ({
        wch: Math.min(40, Math.max(String(h).length * 2, ...s.rows.slice(1, 200).map(r => String(r[i] ?? '').length * 1.3)) + 2),
      }));
      XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
    }
    if (opt && opt.b64) return XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
    XLSX.writeFile(wb, filename);
  },
  /** CSV 저장 (엑셀에서 한글이 깨지지 않게 BOM 포함). rows = [[…], …] */
  csv(filename, rows) {
    const cell = (v) => { const t = String(v ?? ''); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const blob = new Blob(['\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  /** 파일 내려받기 공통: format 이 'csv' 이거나 엑셀 만들기에 실패하면 CSV 로 저장 */
  download(name, sheets, format) {
    if (format !== 'csv') {
      return U.xlsx(name + '.xlsx', sheets).catch((e) => {
        console.error(e); U.toast('엑셀 파일을 만들지 못해 CSV 로 저장합니다. (' + (e.message || e) + ')');
        for (const s of sheets) U.csv(sheets.length > 1 ? `${name}_${s.name}.csv` : `${name}.csv`, s.rows);
      });
    }
    for (const s of sheets) U.csv(sheets.length > 1 ? `${name}_${s.name}.csv` : `${name}.csv`, s.rows);
  },
  ymd: (dt) => dt.getFullYear() * 10000 + (dt.getMonth() + 1) * 100 + dt.getDate(),
  stamp: () => { const t = new Date(); return `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}`; },
};

/* 브라우저 저장소 (트래킹 목록·그룹핑 표 보관) */
/* ─────────────────────────────────────────────────────────
   Store — 이 브라우저에 적어 두는 모든 값의 저장소
   · 큰 저장소(IndexedDB)를 씁니다. 예전 저장소(localStorage, 약 5MB 한도)에 있던 값은 처음 열 때 자동으로 옮겨집니다.
   · 쓰는 법은 예전과 같습니다: Store.get(이름, 없을 때 값) / Store.set(이름, 값) / Store.remove(이름)
   · 화면을 시작하기 전에 Store.ready() 가 한 번 끝나야 합니다 (index.html 맨 아래에서 처리).
   · saves 칸: 탭별 "저장함"(js/common.js 의 Saves)이 쓰는 별도 공간
   ───────────────────────────────────────────────────────── */
const Store = (() => {
  const cache = new Map();          // 이름 → JSON 글자
  let db = null, started = null;
  const MIRROR_MAX = 200000;        // 이보다 작은 값은 예전 저장소에도 같이 적어 둠 (큰 저장소를 못 쓰는 브라우저 대비)
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  function openDb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('apt-dashboard', 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); if (!d.objectStoreNames.contains('saves')) d.createObjectStore('saves', { keyPath: 'id' }); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('blocked'));
    });
  }
  const put = (k, v) => { if (!db) return; try { db.transaction('kv', 'readwrite').objectStore('kv').put(v, k); } catch (e) { console.error(e); } };
  function ready() {
    if (started) return started;
    started = (async () => {
      try {
        db = await Promise.race([openDb(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);
        const os = db.transaction('kv').objectStore('kv');
        const [keys, vals] = await Promise.all([req(os.getAllKeys()), req(os.getAll())]);
        keys.forEach((k, i) => cache.set(k, vals[i]));
      } catch (e) { console.warn('큰 저장소(IndexedDB)를 쓸 수 없어 예전 저장소를 씁니다.', e); db = null; }
      try {                          // 예전 저장소에만 있는 값 옮기기
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('apt.') && !cache.has(k)) { const v = localStorage.getItem(k); cache.set(k, v); put(k, v); }
        }
      } catch (e) { /* 무시 */ }
    })();
    return started;
  }
  function get(key, fallback) {
    try { const v = cache.has(key) ? cache.get(key) : null; return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  /** 저장된 글자 그대로 (풀지 않음) — "그 사이 바뀌었나?"만 가볍게 볼 때 (js/autosync.js) */
  const raw = (key) => (cache.has(key) ? cache.get(key) : null);
  function set(key, value) {
    let v; try { v = JSON.stringify(value); } catch (e) { return false; }
    cache.set(key, v);
    let mirrored = false;
    try { if (v.length <= MIRROR_MAX) { localStorage.setItem(key, v); mirrored = true; } else localStorage.removeItem(key); } catch (e) { /* 예전 저장소가 가득 참 → 큰 저장소에만 */ }
    if (db) put(key, v);
    else if (!mirrored) { U.toast('브라우저 저장에 실패했습니다. 백업 파일로 저장해 두세요.'); return false; }
    return true;
  }
  function remove(key) {
    cache.delete(key);
    try { localStorage.removeItem(key); } catch (e) { /* 무시 */ }
    if (db) try { db.transaction('kv', 'readwrite').objectStore('kv').delete(key); } catch (e) { /* 무시 */ }
  }
  /** 쓰고 있는 용량(바이트)과 저장소 종류 */
  function usage() { let n = 0; for (const [k, v] of cache) if (k.startsWith('apt.')) n += (k.length + v.length) * 2; return { bytes: n, big: !!db }; }
  /* 저장함(saves) 전용 */
  const saves = {
    async all() { if (!db) return get('apt.saves.fallback', []); return req(db.transaction('saves').objectStore('saves').getAll()); },
    async put(rec) { if (!db) { const a = get('apt.saves.fallback', []).filter(x => x.id !== rec.id); a.push(rec); return set('apt.saves.fallback', a); } return req(db.transaction('saves', 'readwrite').objectStore('saves').put(rec)); },
    async del(id) { if (!db) return set('apt.saves.fallback', get('apt.saves.fallback', []).filter(x => x.id !== id)); return req(db.transaction('saves', 'readwrite').objectStore('saves').delete(id)); },
  };
  /** 저장된 이름 목록 (apt. 로 시작하는 것만) */
  const keys = () => [...cache.keys()].filter(k => String(k).startsWith('apt.'));
  return { ready, get, raw, set, remove, usage, saves, keys };
})();
