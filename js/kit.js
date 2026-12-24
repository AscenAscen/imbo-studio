/* ─────────────────────────────────────────────────────────
   kit.js — 여러 탭이 함께 쓰는 작은 도구 모음
   · Kit    : 단지 번호 풀기, 가장 최근 호가, 작은 추세선(스파크라인), [잠정] 배지
   · Alias  : 단지 별칭 (예: "헬리오" → 헬리오시티)
   · Pins   : 자주 보는 지역 핀
   · QLog   : 호가 수정 이력
   · Real   : 단지별 실거래 요약 (최근가·전고점·최근 거래 건수·12개월 월평균)
   ───────────────────────────────────────────────────────── */
const Kit = (() => {
  let regMap = null;
  /** 지역코드 → [code, sido, sgg, tier] */
  async function regions() {
    if (!regMap) regMap = new Map((await Data.regions()).map(r => [r[0], r]));
    return regMap;
  }
  /** "41173|평촌동|932-6|꿈마을#84" → { code, key, g, dong, jibun, name } */
  /** 자동으로 채울 단지 정보: 세대수·구조(K-apt 복도유형)·방·화(전용면적·연식으로 추정한 흔한 구성)
      r: { hh, corr, g, buildYear } → { households, structure, rooms, baths } (모르면 '') */
  function autoInfo(r) {
    const g = +r.g || 0, y = +r.buildYear || 0, nw = !y || y >= 2000;
    const c = String(r.corr || '');
    const structure = /혼합/.test(c) ? '혼합' : /계단/.test(c) ? '계' : /복도/.test(c) ? '복' : '';
    let rooms = '', baths = '';
    if (g) {
      if (g < 40) { rooms = 1; baths = 1; } else if (g < 50) { rooms = 2; baths = 1; }
      else if (g < 67) { rooms = nw ? 3 : 2; baths = nw ? 2 : 1; } else if (g < 76) { rooms = 3; baths = nw ? 2 : 1; }
      else if (g < 100) { rooms = 3; baths = 2; } else { rooms = 4; baths = 2; }
    }
    if (r.nRooms) { rooms = r.nRooms; baths = r.nBaths || baths; }          // 네이버 평형 정보가 있으면 그 값 (전수조사 5단계)
    return { households: r.hh ? String(r.hh) : '', structure: structure || r.nSt || '', rooms: rooms ? String(rooms) : '', baths: baths ? String(baths) : '' };
  }
  function parseId(id) {
    const rest = id.slice(6), h = rest.lastIndexOf('#'), key = rest.slice(0, h);
    return { id, code: id.slice(0, 5), key, g: +rest.slice(h + 1), ...Data.parseKey(key) };
  }
  /** 기록에서 가장 최근에 적은 호가와 그 앞 기록 → { ym, s, r, sn, rn, p:{ym,s,r,sn,rn} } (없으면 null) */
  function quote(rec) {
    const ms = Object.keys(rec?.quotes || {}).map(Number).sort((a, b) => b - a).filter(m => { const q = rec.quotes[m]; return q && (q.s != null || q.r != null); });
    if (!ms.length) return null;
    const q = rec.quotes[ms[0]], p = ms[1] ? rec.quotes[ms[1]] : null;
    const pick = (f) => { const m = ms.find(x => rec.quotes[x][f] != null); return m ? rec.quotes[m][f] : null; };   // 이번 달에 빈 칸은 가장 가까운 지난 값
    return { ym: ms[0], s: q.s ?? pick('s'), r: q.r ?? pick('r'), sn: q.sn ?? null, rn: q.rn ?? null, at: rec.qt?.[ms[0]] || '',
      p: p ? { ym: ms[1], s: p.s ?? null, r: p.r ?? null, sn: p.sn ?? null, rn: p.rn ?? null } : null };
  }
  /** 작은 추세선. values = 숫자 배열(빈 값 null 가능) */
  function spark(values, w = 90, h = 22) {
    const pts = values.map((v, i) => [i, v]).filter(p => p[1] != null);
    if (pts.length < 2) return '<span class="spark none">·</span>';
    const min = Math.min(...pts.map(p => p[1])), max = Math.max(...pts.map(p => p[1])), n = values.length - 1 || 1;
    const xy = pts.map(([i, v]) => `${(i / n * (w - 4) + 2).toFixed(1)},${(h - 3 - (max === min ? 0.5 : (v - min) / (max - min)) * (h - 6)).toFixed(1)}`);
    const up = pts[pts.length - 1][1] >= pts[0][1];
    return `<svg class="spark ${up ? 'up' : 'down'}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline points="${xy.join(' ')}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="${xy[xy.length - 1].split(',')[0]}" cy="${xy[xy.length - 1].split(',')[1]}" r="2" fill="currentColor"/></svg>`;
  }
  /** 신고된 지 얼마 안 된 거래인지 (계약 해제로 사라질 수 있음) */
  function provisional(d) {
    if (!d) return false;
    const t = new Date(); t.setDate(t.getDate() - CONFIG.PROVISIONAL_DAYS);
    return d > U.ymd(t);
  }
  const badge = (d) => (provisional(d) ? '<span class="tag prov" title="최근 신고된 거래입니다. 계약이 해제되면 나중에 사라질 수 있습니다.">잠정</span>' : '');
  const eok = (v, digits = 2) => (v == null ? '-' : +(v / 10000).toFixed(digits) + '억');
  const ymText = (ym) => (ym ? `${String(ym).slice(2, 4)}.${String(ym).slice(4, 6)}` : '');
  /** 지난 n 개월의 연월 목록 (오래된 달부터) */
  function lastMonths(n) {
    const t = new Date(), out = [];
    for (let i = n - 1; i >= 0; i--) { const d = new Date(t.getFullYear(), t.getMonth() - i, 1); out.push(d.getFullYear() * 100 + d.getMonth() + 1); }
    return out;
  }
  /** 가격을 적어 둔 모든 단지 → [{ id, code, key, g, dong, jibun, name, sido, sgg, rec, tracked }] */
  async function records(trackedOnly) {
    const map = await regions();
    return Tracking.allRecords().filter(x => x.tracked || !trackedOnly).map(x => {
      const p = parseId(x.id), reg = map.get(p.code);
      return { ...p, sido: x.rec.sido || reg?.[1] || '', sgg: x.rec.sgg || reg?.[2] || '', rec: x.rec, tracked: x.tracked };
    });
  }
  /** 지역(시군구 코드)마다 마지막으로 시세를 적은 날과 평균 변화 (2026.12.24)
      보는 곳: 시세트래킹·전수조사, 랜드마크, 1등뽑기 조사, 한판정리. 변화 = 단지·평형마다 가장 최근 달 ÷ 그 앞에 적은 달 매매 호가의 평균(%)
      돌려줌: Map(코드 → { last: 'YYYY-MM-DD' 또는 'YYYY-MM', n: 시세를 적은 단지·평형 수, chg: 평균 변화 %, m: 견준 수 }) */
  function regionStats() {
    const by = new Map(), day = (t) => { if (typeof t === 'number' && t > 1e11) { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; } return /^\d{4}-\d{2}-\d{2}/.test(String(t || '')) ? String(t).slice(0, 10) : ''; };
    const put = (id, ym, s, at) => {
      ym = +ym; if (!(s > 0) || !(ym > 200000)) return;
      const code = String(id).slice(0, 5); let r = by.get(code); if (!r) by.set(code, r = { last: '', ids: new Map() });
      let q = r.ids.get(id); if (!q) r.ids.set(id, q = {}); if (q[ym] == null) q[ym] = s;
      const d = day(at) || `${String(ym).slice(0, 4)}-${String(ym).slice(4, 6)}`; if (d > r.last) r.last = d;
    };
    const recQ = (id, rec) => { for (const m of Object.keys(rec?.quotes || {})) put(id, m, rec.quotes[m]?.s, rec.qt?.[m]); };
    try { Tracking.allRecords().forEach(x => recQ(x.id, x.rec)); } catch (e) { /* 무시 */ }
    try { Land.all().forEach(l => recQ(l.id, l)); } catch (e) { /* 무시 */ }
    const sv = Store.get('apt.yardSurveys.v1', {}) || {};
    Object.values(sv).sort((a, b) => String(b.date).localeCompare(String(a.date))).forEach(v => { const m = String(v.date || '').slice(0, 7).replace('-', ''); for (const id of Object.keys(v.q || {})) put(id, m, v.q[id]?.s, v.date); });
    for (const it of Object.values(Store.get('apt.onepan.v1', {}) || {})) for (const g of Object.keys(it?.h || {})) for (const m of Object.keys(it.h[g])) put(`${it.code}|${it.key || it.n}#${g}`, m, it.h[g][m]?.s, it.h[g][m]?.at);
    const out = new Map();
    by.forEach((r, code) => {
      let sum = 0, m = 0;
      r.ids.forEach(q => { const k = Object.keys(q).map(Number).sort((a, b) => b - a); if (k.length > 1) { sum += (q[k[0]] / q[k[1]] - 1) * 100; m++; } });
      out.set(code, { last: r.last, n: r.ids.size, chg: m ? sum / m : null, m });
    });
    return out;
  }
  return { regionStats, regions, autoInfo, parseId, quote, spark, provisional, badge, eok, ymText, lastMonths, records };
})();

/* ───────────── 단지 세대수 찾기 (2026.12.24) ─────────────
   신고가·급락 표처럼 이름만 있는 목록에 세대수를 붙임. 단지 요약(data/cx/시도.json)의 동·이름으로 찾음 */
const HhOf = (() => {
  const m = new Map(), got = new Set(), k = (code, dong, name) => `${code}|${String(dong || '').replace(/\s/g, '')}|${String(name || '').replace(/\s/g, '')}`;
  async function load(codes) {
    const sds = [...new Set([...codes].map(c => String(c).slice(0, 2)))].filter(s => !got.has(s));
    for (const j of await Promise.all(sds.map(sd => Data.cx(sd).catch(() => null)))) for (const r of (j && j.rows) || []) { const p = String(r[1]).split('|'), id = k(r[0], p[0], p.slice(2).join('|')); if (r[4] && !m.has(id)) m.set(id, +r[4]); }
    sds.forEach(s => got.add(s));
  }
  return { load, of: (code, dong, name) => m.get(k(code, dong, name)) || null,
    /** 세대수 고르기 칸. sel 은 고른 값 (Store 'apt.hhMin.v1' 에 기억, 처음 300) */
    opts: (v) => [[0, '전체'], [100, '100세대↑'], [300, '300세대↑'], [500, '500세대↑'], [1000, '1,000세대↑']].map(([a, t]) => `<option value="${a}"${a === v ? ' selected' : ''}>${t}</option>`).join(''),
    min: () => { const v = Store.get('apt.hhMin.v1', 300); return typeof v === 'number' ? v : 300; }, setMin: (v) => Store.set('apt.hhMin.v1', +v) };
})();

/* ───────────── 단지 이름 하나로 (2026.12.24) ─────────────
   같은 단지가 탭마다 "목련우성"(실거래 자료 이름) / "목련3단지"(네이버 이름)로 달리 보이던 것을 네이버 이름으로 통일하고, 실거래 이름이 다르면 그 아래 작게 붙임.
   네이버 이름은 지역 단지 목록(data/naver/지역.json)에서 옴. 내가 담은 단지의 이름은 이 기기에 기억해 두어 다음부터는 바로 나옴 (저장: atlas.nm.v1 — 백업·동기화 대상 아님)
   적어 둔 기록 자체의 이름은 바꾸지 않음 → 화면에 보일 때만 */
const Nm = (() => {
  const LS = 'atlas.nm.v1', KEEP = 30 * 864e5;
  let mem = {}; try { const j = JSON.parse(localStorage.getItem(LS) || 'null'); if (j && Date.now() - j.t < KEEP) mem = j.m || {}; } catch (e) { /* 무시 */ }
  const got = new Set(), wait = new Map(), cid = (id) => String(id).split('#')[0];
  const flat = (t) => String(t || '').toLowerCase().replace(/주상복합|에스케이/g, (m) => (m === '에스케이' ? 'sk' : '')).replace(/[\s()\[\].,·_-]|아파트/g, '').replace(/단지$/, '');
  const real = (id) => { const p = cid(id).slice(6).split('|'); return p.length > 2 ? p.slice(2).join('|') : ''; };
  /** 네이버 이름 (모르면 '') */
  const of = (id) => { const c = cid(id), v = mem[c]; if (v) return v; const it = typeof Finder !== 'undefined' && Finder.naver ? Finder.naver(c.slice(0, 5), c.slice(6)) : null; return (it && it.nm) || ''; };
  /** 화면에 쓸 이름 (글자) */
  const text = (id, name) => of(id) || name || real(id);
  /** 이름이 다를 때의 다른 이름 */
  const sub = (id, name) => { const m = text(id, name), r = real(id) || name || ''; return r && flat(r) !== flat(m) && !m.endsWith(`(${r})`) ? r : ''; };
  const small = (id, name) => { const s = sub(id, name); return s ? `<small class="nm2" title="실거래 자료 이름">${U.esc(s)}</small>` : ''; };
  const html = (id, name) => U.esc(text(id, name)) + small(id, name);
  function file(code) {
    if (got.has(code)) return Promise.resolve(false);
    if (!wait.has(code)) wait.set(code, Data.naver(`${code}.json`).catch(() => null).then(f => { let n = 0; for (const it of (f && f.items) || []) { if (!it.nm) continue; const two = new Set((it.a || []).map(([c, k]) => real(`${c}|${k}`))).size > 1;      // 네이버 1곳 = 실거래 자료 여러 곳(목련8단지 = 목련경남·목련동아)이면 괄호로 구별
      for (const [c, k] of it.a || []) { const id = `${c}|${k}`, nm = two ? `${it.nm}(${real(id)})` : it.nm; if (mem[id] !== nm) { mem[id] = nm; n++; } } } got.add(code); return n > 0; }));
    return wait.get(code);
  }
  /** ids 의 이름이 준비되면 done() (새로 알게 된 이름이 있을 때만). 몇 지역씩 나눠 뒤에서 읽음 */
  async function want(ids, done) {
    const cs = [...new Set(ids.map(cid))], need = [...new Set(cs.filter(c => c.length < 7 || mem[c] == null).map(c => c.slice(0, 5))      /* '41173|' 처럼 지역만 주면 그 지역 전체 */)].filter(c => !got.has(c)); if (!need.length) return;
    let ch = false; const q = need.slice();
    await Promise.all([0, 1, 2, 3].map(async () => { while (q.length) if (await file(q.shift())) ch = true; }));
    try { const old = JSON.parse(localStorage.getItem(LS) || 'null'), m = old && Date.now() - old.t < KEEP ? old.m || {} : {}; cs.forEach(c => { if (c.length > 6) m[c] = mem[c] || ''; }); localStorage.setItem(LS, JSON.stringify({ t: old && Date.now() - old.t < KEEP ? old.t : Date.now(), m })); } catch (e) { /* 저장 못 해도 됨 */ }
    if (ch && done) done();
  }
  return { of, text, sub, small, html, want };
})();

/* ───────────── 단지 별칭 ───────────── */
const Alias = (() => {
  const KEY = 'apt.alias.v1';
  let map = Store.get(KEY, {});               // { "지역코드|단지키": { a: "헬리오, 헬리오시티" } }
  const id = (code, key) => `${code}|${key}`;
  const of = (code, key) => map[id(code, key)]?.a || '';
  function set(code, key, text) {
    const v = (text || '').split(',').map(x => x.trim()).filter(Boolean).join(', ');
    if (v) map[id(code, key)] = { a: v }; else delete map[id(code, key)];
    Store.set(KEY, map);
  }
  /** 검색어 q 가 단지명·동·별칭 중 하나에 들어 있는지 */
  function hit(code, key, name, dong, q) {
    if (!q) return true;
    const t = q.replace(/\s+/g, '').toLowerCase();
    return name.replace(/\s+/g, '').toLowerCase().includes(t) || (dong || '').includes(q) || of(code, key).replace(/\s+/g, '').toLowerCase().includes(t) || Nm.of(`${code}|${key}`).replace(/\s+/g, '').toLowerCase().includes(t);
  }
  /** 별칭을 묻는 창 */
  function ask(code, key, name) {
    const v = prompt(`"${name}" 의 별칭 (여러 개는 쉼표로 구분, 비우면 삭제)\n예: 헬리오, 헬시`, of(code, key));
    if (v == null) return false;
    set(code, key, v); U.toast(v.trim() ? '별칭을 저장했습니다. 이제 이 이름으로도 검색됩니다.' : '별칭을 지웠습니다.');
    return true;
  }
  const all = () => Object.keys(map).map(k => ({ k, code: k.slice(0, 5), key: k.slice(6), a: map[k].a }));
  const reload = () => { map = Store.get(KEY, {}); };
  return { of, set, hit, ask, all, reload };
})();

/* ───────────── 지역 핀 ───────────── */
const Pins = (() => {
  const KEY = 'apt.pins.v1';
  let map = Store.get(KEY, {});               // { 지역코드: { t: 핀한 시각 } }
  const has = (code) => !!map[code];
  function toggle(code) { if (map[code]) delete map[code]; else map[code] = { t: Date.now() }; Store.set(KEY, map); render(); return has(code); }
  const list = () => Object.keys(map).sort((a, b) => map[a].t - map[b].t);
  /** 핀 줄 그리기: class="pinbar" 인 곳마다 */
  async function render() {
    const regs = await Kit.regions();
    document.querySelectorAll('.pinbar').forEach(el => {
      const codes = list().filter(c => regs.has(c));
      el.hidden = !codes.length;
      el.innerHTML = '<span class="hint" style="margin:0">📌 핀한 지역</span>' + codes.map(c => `<button data-pin="${c}">${U.esc(regs.get(c)[2])}</button>`).join('');
    });
  }
  const reload = () => { map = Store.get(KEY, {}); render(); };
  return { has, toggle, list, render, reload };
})();

/* ───────────── 호가 수정 이력 ─────────────
   가격을 저장할 때마다 직전 상태와 견주어, "이미 적혀 있던 값이 바뀌거나 지워진 경우"만 남깁니다. (새로 적는 것은 남기지 않음) */
const QLog = (() => {
  const KEY = 'apt.qlog.v1', MAX = 400, NAMES = { s: '매매', r: '전세', sn: '매매 매물', rn: '전세 매물' };
  let prev = null;
  const flat = (recs) => { const m = new Map(); for (const { id, rec } of recs) for (const ym in rec.quotes || {}) for (const f in rec.quotes[ym]) m.set(`${id}\t${ym}\t${f}`, rec.quotes[ym][f]); return m; };
  function check() {
    if (typeof Tracking === 'undefined') return;
    const cur = flat(Tracking.allRecords());
    if (prev) {
      const changes = [];
      for (const [k, old] of prev) { const now = cur.get(k); if (now !== old) changes.push([k, old, now ?? null]); }
      if (changes.length) {
        const log = Store.get(KEY, []), t = new Date().toISOString().slice(0, 16).replace('T', ' ');
        if (changes.length > 40) log.unshift({ t, bulk: changes.length });          // 백업 불러오기 같은 일괄 변경
        else for (const [k, old, now] of changes) { const [id, ym, f] = k.split('\t'); log.unshift({ t, id, ym: +ym, f, a: old, b: now }); }
        Store.set(KEY, log.slice(0, MAX));
      }
    }
    prev = cur;
  }
  const all = () => Store.get(KEY, []);
  const clear = () => Store.set(KEY, []);
  const reset = () => { prev = null; check(); };
  return { check, all, clear, reset, NAMES };
})();

/* ───────────── 단지별 실거래 요약 ─────────────
   Real.load([{id, code, key, g}]) → 끝나면 Real.get(id) 로 꺼냄
   { sale, rent, peak, trough, recent, outside, warn, hot (Data.peakTrough: 2021~2022 월평균 전고점 · ~2024 전저점, 직거래 제외), n30, n90(매매 건수), r90(전세 건수), mon[12](월평균 매매가, 없으면 null), buildYear, hh(세대수) } */
const Real = (() => {
  const cache = new Map(), loaded = new Set();
  async function load(list, force) {
    const need = list.filter(x => force || !cache.has(x.id));
    const months = Kit.lastMonths(12), pos = new Map(months.map((m, i) => [m, i]));
    const t = new Date(), d30 = U.ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 30)), d90 = U.ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 90));
    for (const code of new Set(need.map(x => x.code))) {
      if (force) Data.refresh(code);
      const [data, idx, kp] = await Promise.all([Data.loadYears(code, Math.floor(CONFIG.PEAK_FROM / 10000), t.getFullYear()), Data.index(code), Data.kapt(code)]);
      const mine = need.filter(x => x.code === code), keys = new Set(mine.map(x => x.key));
      const b = new Map(mine.map(x => [x.id, { sale: null, rent: null, peak: null, trough: null, n30: 0, n90: 0, r90: 0, sum: Array(12).fill(0), cnt: Array(12).fill(0),
        buildYear: idx.c[x.key] || null, hh: kp.m[x.key]?.[0] || null, dongs: kp.m[x.key]?.[1] || null, corr: kp.m[x.key]?.[3] || null }]));
      Data.eachTrade(data.sale, k => keys.has(k), (key, tr) => {
        const x = b.get(`${code}|${key}#${tr.g}`);
        if (!x || tr.direct) return;
        if (!x.sale || tr.d >= x.sale.d) x.sale = tr;
        if (tr.d >= CONFIG.PEAK_FROM) (x.ts || (x.ts = [])).push(tr);          // 전고점·전저점은 다 모은 뒤 Data.peakTrough 로
        if (tr.d > d30) x.n30++;
        if (tr.d > d90) x.n90++;
        const i = pos.get(Math.floor(tr.d / 100));
        if (i != null) { x.sum[i] += tr.price; x.cnt[i]++; }
      });
      Data.eachTrade(data.rent, k => keys.has(k), (key, tr) => {
        const x = b.get(`${code}|${key}#${tr.g}`);
        if (!x) return;
        if (!x.rent || tr.d >= x.rent.d) x.rent = tr;
        if (tr.d > d90) x.r90++;
      });
      for (const [id, x] of b) { x.mon = x.sum.map((s, i) => (x.cnt[i] ? s / x.cnt[i] : null)); delete x.sum; delete x.cnt; Object.assign(x, Data.peakTrough(x.ts || [])); delete x.ts; cache.set(id, x); }
      loaded.add(code);
    }
  }
  const get = (id) => cache.get(id) || null;

  /* ── 빠른 요약 (2026.12.24) ── 단지 요약 파일(data/cx/시도.json, 시도마다 1개)에서 최근 매매·전세·전고점만 꺼냄.
     실거래 파일을 지역마다 14개씩 받지 않아도 돼서 랜드마크·내 분석이 바로 열림. 전저점·12개월 흐름·90일 건수는 없음(fast: 1) → 필요할 때 load */
  const quickM = new Map();
  /** list = [{ id, code }] → 요약에 없는 단지(2년 넘게 거래가 없는 평형 등)의 목록을 돌려줌 */
  async function quick(list) {
    const need = new Set(list.filter(x => !cache.has(x.id) && !quickM.has(x.id)).map(x => x.id)); if (!need.size) return [];
    const sds = [...new Set(list.filter(x => need.has(x.id)).map(x => String(x.code).slice(0, 2)))];
    for (const j of await Promise.all(sds.map(sd => Data.cx(sd).catch(() => null)))) {
      if (!j || !Array.isArray(j.rows)) continue;
      const c = {}; (j.cols || []).forEach((k, i) => { c[k] = i; });
      const at = (r, k, i) => r[c[k] ?? i];
      for (const r of j.rows) {
        const id = `${r[0]}|${r[1]}#${r[2]}`; if (!need.has(id)) continue;
        const p = at(r, 'sale', 5), pk = at(r, 'peak', 8), rc = at(r, 'recent', 10), rt = at(r, 'rent', 7); if (!p) continue;
        quickM.set(id, { sale: { price: p, d: at(r, 'saleD', 6), floor: (c.saleF != null ? r[c.saleF] : null) ?? '-' }, rent: rt ? { price: rt } : null, peak: pk ? { price: pk } : null, recent: rc ? { price: rc } : null, trough: null, buildYear: at(r, 'year', 3) || null, hh: at(r, 'hh', 4) || null, fast: 1 });
      }
    }
    return list.filter(x => need.has(x.id) && !quickM.has(x.id));
  }
  /** 자세한 실거래 → 없으면 요약 */
  const any = (id) => cache.get(id) || quickM.get(id) || null;
  /** 지역을 나눠 몇 곳씩 동시에 자세히 읽기. step(끝난 지역 수, 전체) */
  async function loadMany(list, step, n = 6) {
    const by = new Map(); list.filter(l => !cache.has(l.id)).forEach(l => { if (!by.has(l.code)) by.set(l.code, []); by.get(l.code).push(l); });
    const jobs = [...by.values()], total = jobs.length; let done = 0;
    const worker = async () => { while (jobs.length) { const part = jobs.shift(); try { await load(part); } catch (e) { console.warn(e); } done++; if (step) step(done, total, part); } };
    await Promise.all(Array.from({ length: Math.min(n, total) }, worker));
  }
  return { load, get, quick, any, loadMany };
})();

/* ─────────────────────────────────────────────────────────
   Finder — 전국 단지 이름 검색 (지역을 고르지 않고 단지 이름·별칭만 입력)
   · 자료: data/names.json (자동 수집 때 만들어짐)
   · 쓰는 법: Finder.attach(입력칸, (단지) => { … })   단지 = { code, sido, sgg, key, dong, jibun, name }
   · Finder.areas(code, key) → 그 단지의 평형 목록 [{ g, n }] 과 가장 거래가 많은 평형
   · (2026-12, 2-6) 네이버 단지 목록(data/naver/*.json)도 함께 검색: 네이버 이름으로도 찾아지고,
     실거래가 없는 네이버 단지도 나옴(키 = 동|지번|네이버 단지명, 전수조사와 같은 키). 단지 = { …, nv, nvName, nvOnly, kind, hh, nlat, nlng }
   ───────────────────────────────────────────────────────── */
const Finder = (() => {
  let list = null, state = '', loading = null;   // state: '' | 'loading' | 'none' | 'ok'
  let nvMap = new Map();                           // "코드|키" → 네이버 단지 (평형 목록에 씀)
  const KIND = { A04: '재건축', B01: '분양권' };
  /** 올려 둔 네이버 단지 목록 전부 → [{ code, items }] (없으면 []) */
  async function nvAll() {
    const get = Data.naver;
    const idx = await get('index.json');
    const codes = Object.keys((idx && idx.r) || {});
    const files = await Promise.all(codes.map(c => get(`${c}.json`)));
    return files.map((f, i) => ({ code: (f && f.code) || codes[i], items: (f && f.items) || [] }));
  }
  /* 이름 맞추기: 국토부 자료는 같은 브랜드도 표기가 제각각(e편한세상·e-편한세상·이편한세상, IPARK·아이파크, SKVIEW·SK뷰·에스케이뷰 …)
     → 검색어와 단지 이름을 모두 한 가지 표기로 바꾼 뒤 비교합니다. 새 표기를 더하려면 아래 BRAND 에 [찾을 모양, 바꿀 글자] 를 추가하세요. */
  const BRAND = [
    [/e-?편한/g, '이편한'], [/이-편한/g, '이편한'],
    [/i-?park/g, '아이파크'], [/아이-파크/g, '아이파크'],
    [/sk-?view/g, 'sk뷰'], [/에스케이/g, 'sk'], [/sk-뷰/g, 'sk뷰'],
    [/the-?sharp|더#/g, '더샵'],
    [/hill-?state/g, '힐스테이트'], [/raemian/g, '래미안'], [/prugio/g, '푸르지오'],
    [/lotte-?castle/g, '롯데캐슬'], [/we'?ve/g, '위브'],
    [/(^|[^a-z])xi(?![a-z])/g, '$1자이'],
    [/맨숀/g, '맨션'], [/ⅰ/g, '1'], [/ⅱ/g, '2'], [/ⅲ/g, '3'],
  ];
  const norm = (t) => {
    let s = String(t || '').toLowerCase().replace(/\s+/g, '');
    for (const [re, to] of BRAND) s = s.replace(re, to);
    return s.replace(/아파트|apt|[·.,()\[\]_]/g, '');
  };
  function load() { return loading || (loading = load0()); }    // 여러 곳에서 동시에 불러도 한 번만, 모두 끝날 때까지 기다림
  async function load0() {
    state = 'loading';
    const [names, regs, nv] = await Promise.all([Data.names(), Kit.regions(), nvAll().catch(() => [])]);
    list = [];
    const byKey = new Map();
    const make = (code, key, reg) => { const p = Data.parseKey(key), x = { code, sido: reg[1], sgg: reg[2], key, dong: p.dong, jibun: p.jibun, name: p.name, n: norm(p.name), w: norm(reg[1] + reg[2] + p.dong + p.name) }; list.push(x); byKey.set(code + '|' + key, x); return x; };
    if (names && names.r) for (const code of Object.keys(names.r)) {
      const reg = regs.get(code); if (!reg) continue;
      for (const key of names.r[code]) make(code, key, reg);
    }
    const jn = (j) => String(j || '').replace(/\s+/g, '').replace(/(외\d+필지|일원|일대|번지)$/g, '');
    const byJ = new Map(); list.forEach(x => { if (x.jibun) { const k = `${x.code}|${x.dong}|${jn(x.jibun)}`; if (!byJ.has(k)) byJ.set(k, x); } });
    // 네이버 단지 목록: 연결된 아틀라스 단지에는 네이버 이름·번호를 붙이고, 연결 안 된(실거래 없는) 단지는 새로 넣음
    nvMap = new Map();
    // 연결된 단지를 먼저, 연결 안 된 단지를 나중에 (이미 다른 네이버 단지가 붙은 아틀라스 단지는 빼앗지 않게)
    const ordered = [];
    for (const { code, items } of nv) for (const it of items) ordered.push({ code, it });
    ordered.sort((a, b) => ((b.it.a || []).length ? 1 : 0) - ((a.it.a || []).length ? 1 : 0));
    for (const { code, it } of ordered) {
      {
        let links = (it.a || []).filter(([c]) => regs.get(c));
        if (!links.length) { const y = byJ.get(`${code}|${it.dn}|${jn(it.j)}`); if (y && !y.nv) links = [[y.code, y.key]]; }   // 연결 안 됐어도 같은 동·지번의 아틀라스 단지가 있으면 그 단지로 (중복 방지)
        const tg = links.length ? links : [[code, `${it.dn || ''}|${it.j || ''}|${it.nm || it.n}`]];
        for (const [c, k] of tg) {
          const reg = regs.get(c); if (!reg) continue;
          const x = byKey.get(c + '|' + k) || make(c, k, reg);
          x.nv = it.n; x.nvName = it.nm || x.name; x.kind = it.t || ''; x.hh = it.hh || null; x.yr = +String(it.ua || '').slice(0, 4) || null; x.nlat = it.y || null; x.nlng = it.x || null;
          x.nvOnly = !links.length;
          const nn = norm(it.nm); if (nn && nn !== x.n) { x.n2 = nn; x.w += nn; }
          nvMap.set(c + '|' + k, it);
        }
      }
    }
    state = list.length ? 'ok' : 'none';
  }
  /** 검색: 띄어 쓴 낱말이 모두 들어 있는 단지. 예) "평촌 래미안", "송파 헬리오" */
  function find(q, max = 40) {
    const words = q.trim().split(/\s+/).map(norm).filter(Boolean);
    if (!list || !words.length) return [];
    const whole = norm(q), out = [], seen = new Set();
    const push = (x, score) => { const id = x.code + '|' + x.key; if (!seen.has(id)) { seen.add(id); out.push({ x, score }); } };
    for (const a of Alias.all()) if (norm(a.a).includes(whole)) { const x = list.find(v => v.code === a.code && v.key === a.key); if (x) push(x, 0); }
    for (const x of list) {
      if (out.length > 600) break;
      const n2 = x.n2 || '';
      if (x.n.startsWith(whole) || (n2 && n2.startsWith(whole))) push(x, 1); else if (x.n.includes(whole) || (n2 && n2.includes(whole))) push(x, 2); else if (words.every(w => x.w.includes(w))) push(x, 3);
    }
    return out.sort((a, b) => a.score - b.score || a.x.name.length - b.x.name.length || a.x.name.localeCompare(b.x.name, 'ko')).slice(0, max).map(v => v.x);
  }
  function attach(input, onPick) {
    if (!input) return;
    const host = input.parentElement; host.classList.add('fhost');
    const box = document.createElement('div'); box.className = 'fdrop'; box.hidden = true; host.appendChild(box);
    let hits = [], timer;
    const show = async () => {
      const q = input.value.trim();
      if (q.length < 2) { box.hidden = true; return; }
      if (state !== 'ok' && state !== 'none') { box.innerHTML = '<p>단지 목록을 불러오는 중…</p>'; box.hidden = false; await load(); if (input.value.trim() !== q) return; }
      if (state === 'none') { box.innerHTML = '<p>전국 단지 목록이 아직 준비되지 않았습니다. 새 수집이 한 번 돌면 생깁니다.<br>그때까지는 시/도 · 시/군/구를 골라서 찾아 주세요.</p>'; box.hidden = false; return; }
      hits = find(q);
      box.innerHTML = hits.length ? hits.map((x, i) => `<button type="button" data-i="${i}"><span class="fttl"><b>${U.esc(x.nvName || x.name)}</b>${KIND[x.kind] ? ` <span class="ftag">${KIND[x.kind]}</span>` : ''}${x.nvOnly ? ' <span class="ftag nv" title="네이버 단지 목록에만 있고 실거래 자료가 없는 단지">실거래 없음</span>' : ''}</span>` +
        `<small>${U.esc(x.sido)} ${U.esc(x.sgg)} ${U.esc(x.dong)}${x.hh ? ` · ${(+x.hh).toLocaleString()}세대` : ''}${x.nvName && x.nvName !== x.name && !x.nvOnly ? ' · 실거래 이름 ' + U.esc(x.name) : ''}${Alias.of(x.code, x.key) ? ' · 별칭 ' + U.esc(Alias.of(x.code, x.key)) : ''}</small></button>`).join('')
        : '<p>검색 결과가 없습니다. 이름의 일부만 넣어 보세요. (예: 래미안)</p>';
      box.hidden = false;
    };
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(show, 180); });
    input.addEventListener('focus', () => { if (input.value.trim().length >= 2) show(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') box.hidden = true; if (e.key === 'Enter' && !box.hidden && hits.length) { e.preventDefault(); pick(0); } });
    const pick = (i) => { const x = hits[i]; if (!x) return; box.hidden = true; input.value = x.nvName || x.name; onPick(x); };
    box.addEventListener('mousedown', (e) => e.preventDefault());       // 누르는 동안 입력칸의 포커스 유지
    box.addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) pick(+b.dataset.i); });
    input.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150));
  }
  /** 단지의 평형 목록. 개수는 최근 5년 기준(없으면 20년), 5년 전에만 거래가 있던 평형도 빠뜨리지 않고 넣음 */
  async function areas(code, key) {
    const y = new Date().getFullYear();
    const recent = await Data.complexTrades(code, key, null, y - 5, y);
    const long = await Data.complexTrades(code, key, null, y - 20, y);
    const tr = recent.sale.length || recent.rent.length ? recent : long;
    const countOf = (t) => { const m = new Map(); [...t.sale, ...t.rent].forEach(x => m.set(x.g, (m.get(x.g) || 0) + 1)); return m; };
    const cnt = countOf(tr), longCnt = countOf(long), old = new Set();
    for (const [g, n] of longCnt) if (!cnt.has(g)) { cnt.set(g, n); old.add(g); }   // 5년 전 거래만 있는 평형
    const all = [...cnt.entries()].map(([g, n]) => ({ g, n, old: old.has(g) }));
    // 네이버 평형 목록: 실거래가 없는 평형(신축·분양권·거래 없던 평형)도 고를 수 있게 넣음
    if (!list) await load().catch(() => {});
    const it = nvMap.get(code + '|' + key), nvHh = new Map();
    if (it) (it.p || []).forEach(p => { const g = Math.floor(+p[1]); if (g > 0) nvHh.set(g, (nvHh.get(g) || 0) + (+p[4] || 0)); });
    for (const g of nvHh.keys()) if (!cnt.has(g)) all.push({ g, n: 0, nv: true });
    all.sort((a, b) => a.g - b.g);
    const lastSale = (g) => long.sale.filter(t => t.g === g && !t.direct).sort((a, b) => b.d - a.d)[0] || null;
    const fresh = all.filter(a => !a.old && !a.nv);
    const best = fresh.length ? [...fresh].sort((a, b) => b.n - a.n)[0].g
      : all.some(a => !a.nv) ? [...all].filter(a => !a.nv).sort((a, b) => b.n - a.n)[0].g
      : nvHh.size ? [...nvHh.entries()].sort((a, b) => b[1] - a[1] || Math.abs(a[0] - 84) - Math.abs(b[0] - 84))[0][0] : null;   // 실거래가 없으면 세대수가 가장 많은 평형
    return { list: all, best, lastSale,
      html: all.map(a => `<option value="${a.g}">${a.g}㎡ (${CONFIG.toPyeong(a.g)}평) · ${a.nv ? '실거래 없음 (네이버 평형)' : a.n + '건' + (a.old ? ' · 5년 이전 거래' : '')}</option>`).join('') };
  }
  /** 네이버 단지 정보 (없으면 null) */
  const naver = (code, key) => nvMap.get(code + '|' + key) || null;
  /** 네이버 단지 번호 (목록을 아직 안 불러왔거나 없으면 null) */
  const nvNo = (code, key) => { const it = nvMap.get(code + '|' + key); return it ? it.n : null; };
  return { attach, areas, find, load, naver, nvNo, nvReady: () => nvMap.size > 0, all: () => list || [] };   // all: 휴대폰 지도(js/m-map.js)가 네이버 좌표로 단지를 찍을 때 씀
})();

/* ─────────────────────────────────────────────────────────
   NvUrl — 네이버페이 부동산 "매물 목록" 바로 가기 주소 (2026.12 · 한판 앱에서 가져옴)
   · 매매만(A1) 또는 전세만(B1) · 낮은 가격순 · 평형 번호(articlePyeongTypeNumbers)를 붙여서 엶
   · 평형 번호는 네이버 단지 목록(data/naver/<지역코드>.json)의 p[0] 을 씀 → 수집 버튼을 고칠 필요 없음
     (같은 전용면적의 A·B·C 타입이 여러 개면 "5-6-7" 처럼 모두 골라진 채로 열림)
   · NvUrl.url(네이버번호, { t: 's'|'r', pt: '5-6' })  /  await NvUrl.pt(네이버번호, 지역코드, 전용면적)
   ───────────────────────────────────────────────────────── */
const NvUrl = (() => {
  const TT = { s: 'A1', r: 'B1' };
  const files = new Map();                          // 지역코드 → Promise<Map(네이버번호 → 단지)>
  function region(code) {
    code = String(code || '').slice(0, 5); if (!code) return Promise.resolve(new Map());
    if (!files.has(code)) {
      files.set(code, Data.naver(`${code}.json`)    // 단지 검색(Finder)과 같은 주소 → 브라우저가 한 번 받은 걸 같이 씀
        .then(f => { const m = new Map(); ((f && f.items) || []).forEach(it => m.set(String(it.n), it)); return m; }));
    }
    return files.get(code);
  }
  /** 네이버 단지(목록 한 줄)에서 이 전용면적(정수 ㎡)의 평형 번호들 → "5-6-7" (없으면 '') */
  function types(it, g) {
    if (!it || !g) return '';
    const ns = (it.p || []).filter(p => Math.floor(+p[1]) === Math.floor(+g)).map(p => p[0]).filter(x => x != null && x !== '');
    return [...new Set(ns.map(String))].join('-');
  }
  function url(nv, o = {}) {
    if (!nv) return '';
    const q = ['tab=article', 'articleTradeTypes=' + (TT[o.t] || 'A1')];
    if (o.pt && /\d/.test(o.pt)) q.push('articlePyeongTypeNumbers=' + o.pt);
    q.push('articleSortingType=PRICE_ASC');
    return `https://fin.land.naver.com/complexes/${encodeURIComponent(nv)}?${q.join('&')}`;
  }
  /** 평형 번호 찾기: 단지 검색 목록에 이미 있으면 그걸, 없으면 그 지역 파일 하나만 받아서 */
  async function pt(nv, code, g) {
    if (!nv || !g) return '';
    try {
      if (code) { const m = await region(code); const it = m.get(String(nv)); if (it) return types(it, g); }
    } catch (e) { /* 평형 없이 엶 */ }
    return '';
  }
  return { url, pt, types, region };
})();

/* ─────────────────────────────────────────────────────────
   NvChip — 단지를 한 번 누르면 바로 넘어가지 않고 작은 칩이 뜸 (2026.12 · 한판 앱에서 가져옴)
     [네이버 매매 ↗] [전세 ↗] [⋯ 메뉴] [✕]   → 잘못 눌러 화면이 넘어가는 일이 없어짐
   · 같은 단지를 다시 누르거나, 바깥을 누르거나, 화면을 밀면 닫힘
   · NvChip.show(누른 칸, { id, nv, code, g, name, sgg, dong, ignore: '눌러도 닫지 않을 칸(카드) 선택자', onMenu, bottom: 아래 가림 높이 })
   ───────────────────────────────────────────────────────── */
const NvChip = (() => {
  let el = null, cur = null, ignore = '', anc = null, bot = 0;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function make() {
    if (el) return el;
    const st = document.createElement('style');
    st.textContent = `#nvChip{position:fixed;z-index:9000;display:none;align-items:center;gap:4px;padding:5px;border-radius:12px;background:#151b24;border:1px solid #2c3644;box-shadow:0 8px 24px rgba(0,0,0,.4);max-width:calc(100vw - 16px);font-family:inherit}
#nvChip.on{display:flex}
#nvChip a,#nvChip button{display:flex;align-items:center;gap:4px;height:36px;padding:0 11px;border-radius:9px;border:0;font:inherit;font-size:13.5px;font-weight:700;white-space:nowrap;text-decoration:none;cursor:pointer}
#nvChip a{background:#03c75a;color:#fff}
#nvChip a.r{background:#24303f;color:#cfe3ff}
#nvChip button{background:transparent;color:#b9c3cf}
#nvChip button:hover,#nvChip a:hover{filter:brightness(1.12)}
#nvChip .pt{font-size:11px;font-weight:600;opacity:.8}`;
    document.head.appendChild(st);
    el = document.createElement('div'); el.id = 'nvChip'; el.setAttribute('role', 'menu');
    document.body.appendChild(el);
    document.addEventListener('pointerdown', (e) => { if (cur == null) return; if (e.target.closest('#nvChip')) return; if (ignore && e.target.closest(ignore)) return; off(); }, true);
    const follow = () => {                                                       // 화면을 밀면 칩이 단지를 따라가고, 단지가 화면 밖으로 나가면 닫힘
      if (cur == null) return;
      const r = anc && anc.isConnected ? anc.getBoundingClientRect() : null;
      if (!r || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) off(); else place(anc, bot);
    };
    document.addEventListener('scroll', follow, { capture: true, passive: true });
    window.addEventListener('resize', follow);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur != null) off(); });
    return el;
  }
  function off() { if (el) el.classList.remove('on'); cur = null; anc = null; }
  function place(anchor, bottom) {
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    const x = Math.min(Math.max(8, r.left), innerWidth - w - 8);
    let y = r.bottom + 6;
    if (y + h > innerHeight - (bottom || 8)) y = Math.max(8, r.top - h - 6);       // 아래가 가리면 위로
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }
  function show(anchor, o) {
    make();
    if (cur === o.id && el.classList.contains('on')) { off(); return; }          // 같은 단지를 다시 누르면 닫기
    cur = o.id; ignore = o.ignore || ''; anc = anchor; bot = o.bottom || 0;
    const links = o.nv
      ? `<a href="${esc(NvUrl.url(o.nv, { t: 's' }))}" target="_blank" rel="noopener" data-t="s">네이버 매매<span class="pt" data-pt></span> ↗</a><a class="r" href="${esc(NvUrl.url(o.nv, { t: 'r' }))}" target="_blank" rel="noopener" data-t="r">전세 ↗</a>`
      : `<a href="${esc(CONFIG.landLink(o.sgg, o.dong, o.name, null))}" target="_blank" rel="noopener">네이버에서 찾기 ↗</a>`;
    el.innerHTML = links + (o.onMenu ? '<button type="button" data-m>⋯ 메뉴</button>' : '') + '<button type="button" data-x aria-label="닫기">✕</button>';
    el.classList.add('on'); place(anchor, o.bottom);
    el.querySelectorAll('a').forEach(a => { a.onclick = () => setTimeout(off, 60); });
    const m = el.querySelector('[data-m]'); if (m) m.onclick = () => { off(); o.onMenu(); };
    el.querySelector('[data-x]').onclick = off;
    if (o.nv && o.g) {                                                            // 평형 번호를 찾으면 주소에 붙임 (보통 바로 찾음)
      const id = o.id;
      NvUrl.pt(o.nv, o.code, o.g).then(pt => {
        if (!pt || cur !== id) return;
        el.querySelectorAll('a[data-t]').forEach(a => { a.href = NvUrl.url(o.nv, { t: a.dataset.t, pt }); });
        const s = el.querySelector('[data-pt]'); if (s) s.textContent = ' ' + Math.floor(+o.g) + '㎡';
        place(anchor, o.bottom);
      });
    }
  }
  return { show, off, isOn: () => cur != null };
})();

/* ───────────── 🔄 한판정리 호가 가져오기 (2026.12.24) ─────────────
   시세트래킹 · 1등뽑기 · 랜드마크 · 전수조사가 함께 씀. 한판정리에 모아 둔 단지·평형의 가장 최근 달 호가를 "그 달 칸"에, 빈칸에만 넣음 (이미 적은 값은 그대로)
   OpFill.open({ title, targets: [{ id, nv, name, sub, g }], has: (t, ym, 칸) => 이미 적힌 값|null, fields: ['s','sn','r','rn'], apply: (줄들) => void }) */
const OpFill = (() => {
  const FN = { s: '매매', sn: '매매 매물', r: '전세', rn: '전세 매물' }, esc = (s) => U.esc(s);
  const eok = (v) => +(v / 10000).toFixed(2) + '억';
  /** 단지·평형 → 한판정리 기록. 단지는 네이버 번호 → 실거래 이름표 순서로 맞추고, 평형은 같은 ㎡(없으면 1㎡ 차이까지) */
  function finder() {
    const op = Store.get('apt.onepan.v1', null) || {}, byKey = new Map();
    for (const it of Object.values(op)) if (it && it.key) byKey.set(`${it.code}|${it.key}`, it);
    return (t) => {
      const p = Kit.parseId(t.id), it = byKey.get(`${p.code}|${p.key}`) || (t.nv && op[String(t.nv)]) || op[String(Finder.nvNo(p.code, p.key) || '')]; if (!it) return null;
      const gs = Object.keys(it.h || {}).map(Number).filter(g => Object.keys(it.h[g] || {}).length), G = +p.g;
      const g = gs.includes(G) ? G : gs.filter(x => Math.abs(x - G) <= 1).sort((a, b) => Math.abs(a - G) - Math.abs(b - G))[0];
      if (g == null) return { it, none: 1 };
      const ym = Object.keys(it.h[g]).map(Number).filter(y => y && it.h[g][y] && (it.h[g][y].s != null || it.h[g][y].r != null)).sort((a, b) => b - a)[0];
      return ym ? { it, g, ym, q: it.h[g][ym] } : { it, none: 1 };
    };
  }
  function plan(o) {
    const find = finder(), rows = []; let miss = 0, keep = 0, same = 0;
    for (const t of o.targets) {
      const m = find(t); if (!m || m.none) { miss++; continue; }
      const ch = {}; let k = 0;
      for (const f of o.fields) { const v = m.q[f]; if (v == null || ((f === 's' || f === 'r') && !(v > 0))) continue; const old = o.has(t, m.ym, f); if (old == null) ch[f] = v; else if (old !== v) k++; }
      keep += k; if (Object.keys(ch).length) rows.push({ t, ym: m.ym, at: String(m.q.at || ''), sk: !!(m.q.sk && ch.s != null), ch }); else same++;
    }
    return { rows, miss, keep, same };
  }
  function open(o) {
    if (typeof Vault !== 'undefined' && Vault.isLocked()) return U.toast('잠금 상태입니다. 오른쪽 위 ⚙ 에서 [잠금]을 풀면 고칠 수 있습니다.');
    if (!Object.keys(Store.get('apt.onepan.v1', null) || {}).length) return U.toast('한판정리에 모아 둔 단지가 아직 없어요.');
    if (!o.targets.length) return U.toast('호가를 넣을 단지가 없어요.');
    const p = plan(o); let m = document.getElementById('opfModal');
    if (!m) { m = document.createElement('div'); m.className = 'modal'; m.id = 'opfModal'; document.body.appendChild(m); m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) m.hidden = true; }); document.addEventListener('keydown', (e) => { if (e.key === 'Escape') m.hidden = true; }); }
    const cells = (f) => p.rows.filter(r => r.ch[f] != null).length, tot = p.rows.reduce((a, r) => a + Object.keys(r.ch).length, 0);
    const yms = [...new Set(p.rows.map(r => r.ym))].sort((a, b) => b - a), cell = (r, f) => (r.ch[f] == null ? '<span class="hint" style="margin:0">-</span>' : f === 's' || f === 'r' ? eok(r.ch[f]) : r.ch[f] + '개');
    m.innerHTML = `<div class="modalbox" style="width:min(760px,100%);max-height:88vh;overflow:auto">
      <div class="bar"><strong>🔄 한판정리 호가 가져오기 · ${esc(o.title)}</strong><span class="grow"></span><button data-close>닫기 ✕</button></div>
      <p class="hint" style="margin:6px 0">빈칸 <b>${tot}</b>칸을 채워요 (${o.fields.map(f => `${FN[f]} ${cells(f)}`).join(' · ')}). 이미 적은 값은 바꾸지 않아요${p.keep ? ` — 한판정리와 값이 다른 <b>${p.keep}</b>칸은 그대로 둬요` : ''}.<br>
        넣는 달: ${yms.map(y => `${Kit.ymText(y)} ${p.rows.filter(r => r.ym === y).length}개`).join(' · ') || '-'} (한판정리에 마지막으로 기록된 달)${p.miss ? ` · 한판정리에 없는 평형 ${p.miss}개` : ''}${p.same ? ` · 채울 칸이 없는 평형 ${p.same}개` : ''}</p>
      <div class="tablewrap short"><table><thead><tr><th class="l">단지</th><th>평형</th><th>달</th>${o.fields.map(f => `<th>${FN[f]}</th>`).join('')}</tr></thead><tbody>${p.rows.slice(0, 300).map(r => `<tr><td class="l">${esc(r.t.sub || '')} <b>${esc(Nm.text(r.t.id, r.t.name))}</b></td><td>${Kit.parseId(r.t.id).g}㎡</td><td>${Kit.ymText(r.ym)}</td>${o.fields.map(f => `<td>${cell(r, f)}${f === 's' && r.sk ? ' <small>세낀</small>' : ''}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${3 + o.fields.length}" class="l">채울 빈칸이 없어요.</td></tr>`}</tbody></table></div>
      ${p.rows.length > 300 ? `<p class="hint">앞의 300개만 보여 줍니다. 넣기는 ${p.rows.length}개 모두 됩니다.</p>` : ''}
      <div class="bar" style="margin-top:10px"><span class="grow"></span><button data-close>취소</button><button class="primary" id="opfGo" ${tot ? '' : 'disabled'}>빈칸 ${tot}칸 채우기</button></div></div>`;
    m.hidden = false;
    document.getElementById('opfGo').onclick = async (e) => {
      e.target.disabled = true;
      if (typeof Safety !== 'undefined' && Safety.point) { try { await Safety.point(`${o.title} 한판정리 호가 가져오기 직전`); } catch (er) { console.warn(er); } }
      try { o.apply(p.rows); m.hidden = true; U.toast(`한판정리 호가 ${tot}칸을 넣었어요. (되돌리기: 동기화 ☁ → 안전 보관)`); } catch (er) { console.error(er); U.toast('넣지 못했어요: ' + (er.message || er)); }
    };
  }
  /** 시세트래킹·전수조사 기록 한 건에 넣기. qa = 자동으로 넣은 칸 표시(직접 고치면 풀림) */
  function putRec(rec, r) {
    rec.quotes = rec.quotes || {}; Object.assign(rec.quotes[r.ym] = { ...(rec.quotes[r.ym] || {}) }, r.ch);
    const qa = ((rec.qa = rec.qa || {})[r.ym] = { ...(rec.qa[r.ym] || {}) }); Object.keys(r.ch).forEach(f => { qa[f] = 1; });
    if (r.sk) (rec.qs = rec.qs || {})[r.ym] = 1;
    if (r.at) (rec.qn = rec.qn || {})[r.ym] = r.at.slice(0, 16);
    if (!(rec.qt = rec.qt || {})[r.ym]) rec.qt[r.ym] = /^\d{4}-\d{2}-\d{2}/.test(r.at) ? r.at.slice(0, 10) : (() => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; })();
  }
  const has = (rec, ym, f) => rec?.quotes?.[ym]?.[f] ?? null;
  return { open, plan, putRec, has };
})();
