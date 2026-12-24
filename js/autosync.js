/* ─────────────────────────────────────────────────────────
   autosync.js — 자동 동기화 (PC ↔ 휴대폰): 시세트래킹 + 1등뽑기 기록 + 앞마당 지역 판 + 지도 라벨(설정·짧은 이름·숨김·강조) + 원페이지 글 + 비교 탭 + 랜드마크 탭 + 임장지도(그린 선) + 공급지도(올린 자료·찍은 위치·내 스타일·라벨 모양)
   · 저장소·토큰은 기존 [올리기/내려받기] 동기화(js/sync.js)와 같은 값을 씀 (나만 보는 비공개 GitHub 저장소)
   · 파일: 그 저장소의 sync/apt-autosync.json  (기존 전체 백업 파일 sync/apt-backup.json 과 따로)
   · 열 때 · 다른 앱 보다가 돌아올 때 · 5분마다 → 받아서 합침 / 고치면 30초 뒤 → 받아서 합친 뒤 올림
   · 합치는 방법: 지난번 동기화 때의 기록(기준)과 비교해서, 바뀐 쪽 값을 씀 → 한쪽에서 지운 단지는 다른 쪽에서도 지워짐
     두 기기가 같은 칸을 고쳤으면 나중에 동기화한 쪽 값이 남음 (처음 연결할 때만 저장소 쪽 값 우선)
   · 휴대폰 연결 (GitHub 방식): PC 에서 QR 을 띄우고 휴대폰 카메라로 찍으면 저장소·토큰이 자동으로 들어감
   · Google 방식 (추천): 각 기기에서 Google 로그인 한 번 — QR·토큰 필요 없음 (js/fbsync.js · 설정값 js/fbconfig.js)
     두 방식은 따로 저장되며, Google 로 로그인해 두면 Google 쪽이 쓰이고 GitHub 설정은 예비로 남음
   · 지우기 사고 막기 (버전이 섞여도 안전하게):
       ① 저장소 파일에 "이 기기가 맡는 항목 목록(keys)"과 버전(cv)을 같이 적음. 목록이 없는 예전 기기가 쓴 파일은 "예전 항목만 아는 기기"로 보고,
         그 기기가 모르는 항목(랜드마크 등)이 비어 있어도 지운 것으로 보지 않고 이 기기 값을 지키며 다시 올림
       ② 이 기기가 모르는 항목(더 새 버전이 추가한 것)은 지우지 않고 그대로 다시 올림
       ③ 다른 기기가 한 항목을 통째로 비웠을 때(예: 랜드마크 133개 → 0개)는 먼저 물어봄 (취소 = 이 기기 것을 지키고 다시 올림)
       ④ 받아서 줄어드는 항목은 이 기기의 이전 값을 최근 3번까지 따로 보관 → ☁ 창의 [복구]
       ⑤ 다른 기기가 더 새 버전이면 "새로고침하세요" 안내
   · 아껴 받기 (2026.12.24 · Google 방식): 목차의 꼬리표(버전|시각)만 먼저 읽어, 지난번 맞춘 저장본 그대로이고 이 기기도 안 고쳤으면 기록을 내려받지 않음
     ([지금 맞추기]는 언제나 전체를 다시 받아 확인)
   · 한판정리는 지역별·달별 조각으로 저장 (2026.12.24 2차 · Google 방식)
       조각: "i|지역코드" = 단지 정보, "h|지역코드|달" = 그 달 호가. 조각마다 지문(글자 수+해시)을 목록에 적어 두고 지문이 다른 조각만 주고받음
       처음 한 번은 예전 덩어리에서 자동으로 옮김: 복구 지점 저장 → 조각 올리기 → 다시 받아 지문·개수 확인 → 목차 바꾸기. 확인에 실패하면 예전 방식을 그대로 씀
       ☁ 창에서 예전 방식으로 되돌릴 수 있음. GitHub 방식은 예전처럼 한 덩어리
   · 바뀐 것 살피기: 저장된 글자가 그대로면 풀어 보지 않음 (예전에는 10초마다 전체 기록을 풀어 비교)
   이 기기에만 저장 (백업 파일에 안 들어감): autosync.cfg (켜기/끄기·방식), autosync.base / autosync.base.g (지난번 동기화 기준 · GitHub / Google), autosync.snap (지워지기 전 값 보관)
   ───────────────────────────────────────────────────────── */
const AutoSync = (() => {
  const $ = (id) => document.getElementById(id);
  const CFG = 'autosync.cfg', BASE = 'autosync.base', PATH = 'sync/apt-autosync.json', GH = 'apt.sync.v1';
  const TRK = ['apt.tracking.v1', 'apt.folders.v1', 'apt.trkMonths.v1', 'apt.survey.v1'];     // 시세트래킹이 한꺼번에 저장하는 값
  const TRK_ETC = ['apt.trkPins.v1'];                                                          // 고정한 폴더
  const YARD = ['apt.yard.v1', 'apt.yardSurveys.v1', 'apt.yardPicks.v1', 'apt.yardOpts.v1', 'apt.yardRank.v1'];   // 1등뽑기 (+ 2026.12 5분위 순위)
  const YM = ['apt.yardmap.v1'];
  const OPN = ['apt.onepan.v1', 'apt.onepanOpts.v1'];                                          // 한판정리: 단지·호가 · 지역 순서·억대 칸·필터 (js/onepan.js)                                                                 // 앞마당 지역 판 (켜짐 상태·급지 색·추가한 지역)
  const LBL = ['apt.labels.v1', 'apt.labelEdits.v1', 'apt.labelPresets.v1', 'apt.olFix.v1', 'apt.cxLabels.v1'];   // + 홈 단지 경계에서 손으로 고친 필지                  // 지도 라벨 설정·짧은 이름·숨김·강조 (js/labelkit.js)
  const OPC = ['apt.onepage.v1', 'apt.cmp2.v1'];                                                // 원페이지 글 · 비교 탭(양식·적은 값·저장한 세트). 화면 설정(apt.onepageUi.v1·apt.cmp2Ui.v1)은 이 기기만
  const LAND = ['apt.land.v1', 'apt.landMonths.v1', 'apt.landboard.v1'];                       // 랜드마크 탭: 단지·시세 기록 · 판 가격 구간 (js/land.js · js/landboard.js)
  const IMM = 'apt.imjangMap.v1';                                                               // 임장지도: 그린 선(line)만 맞춤 — 지도 위치·지역·필터는 기기마다 따로 (js/imjangmap.js)
  const SUP = ['apt.supply.v1', 'apt.supplyPins.v1', 'apt.supplyStyles.v1'];                   // 공급지도 탭: 올린 입주물량 자료 · 직접 찍은 위치 · 내 스타일 (js/supplymap.js)
  const SUPO = 'apt.supplyOpts.v1';                                                             // 공급지도 설정: 라벨 모양(label)·적정 수요 비율(ratio)만 맞춤 — 지역·보기·지도 높이·정렬은 기기마다 따로
  const SMP = ['apt.smap.v1', 'apt.smapStyle.v1', 'apt.smapPos.v1', 'apt.smapAdd.v1', 'apt.smapHide.v1'];                                                                  // 새 시세지도: 단지별·달별 호가 (js/sisemap2.js) — 화면 설정(apt.smapOpts.v1)은 기기마다 따로
  const LOC = ['apt.m.loc.v1'];                                                                 // 2026.12.21 휴대폰 "내 위치" 표시 모양·색·크기·옵션 (js/m-locate.js)
  const KEYS = [...TRK, ...TRK_ETC, ...YARD, ...YM, ...LBL, ...OPC, ...LAND, IMM, ...SUP, SUPO, ...OPN, ...SMP, ...LOC];
  const OPK = 'apt.onepan.v1', PEND = 'autosync.pend';
  const CV = 5, CV1 = 4;  /* CV1 = 한 덩어리로 올릴 때 적는 버전 */                                                                                  // 이 코드의 동기화 버전 (저장소 파일에 같이 적음 — 더 큰 값이 보이면 "새로고침하세요")
  const LEGACY = [...TRK, ...TRK_ETC, ...YARD.filter(k => k !== 'apt.yardRank.v1'), ...YM, ...LBL.filter(k => k !== 'apt.cxLabels.v1')];   // (5분위 순위는 새 항목이라 예전 기기 몫이 아님)                                  // 항목 목록(keys)이 없는 예전 기기가 맡았던 것 — 나머지는 "모르는 항목"으로 취급
  const SNAP = 'autosync.snap', SNAP_N = 3;
  const NAMES = { 'apt.tracking.v1': '시세트래킹 단지', 'apt.folders.v1': '트래킹 폴더', 'apt.trkMonths.v1': '트래킹 달', 'apt.survey.v1': '전수조사 값', 'apt.trkPins.v1': '고정한 폴더',
    'apt.yard.v1': '1등뽑기 기록', 'apt.yardSurveys.v1': '1등뽑기 조사', 'apt.yardPicks.v1': '1등뽑기 선택', 'apt.yardRank.v1': '1등뽑기 5분위 순위', 'apt.yardOpts.v1': '1등뽑기 설정', 'apt.yardmap.v1': '앞마당 지역 판', 'apt.onepan.v1': '한판정리 단지', 'apt.onepanOpts.v1': '한판정리 설정',
    'apt.labels.v1': '지도 라벨 설정', 'apt.labelEdits.v1': '라벨 고친 이름', 'apt.labelPresets.v1': '라벨 프리셋', 'apt.olFix.v1': '단지 경계 고친 필지', 'apt.cxLabels.v1': '새 라벨 디자인·내 디자인',
    'apt.onepage.v1': '원페이지 글', 'apt.cmp2.v1': '비교 탭 기록', 'apt.land.v1': '랜드마크 단지', 'apt.landMonths.v1': '랜드마크 시세 달', 'apt.landboard.v1': '랜드마크 판 설정', 'apt.imjangMap.v1': '임장지도 선',
    'apt.supply.v1': '공급지도 자료', 'apt.supplyPins.v1': '공급지도 찍은 위치', 'apt.supplyStyles.v1': '공급지도 내 스타일', 'apt.supplyOpts.v1': '공급지도 라벨 모양', 'apt.smap.v1': '시세지도 호가', 'apt.smapStyle.v1': '시세지도 즐겨찾기·가격 색', 'apt.smapPos.v1': '시세지도 라벨 위치', 'apt.smapAdd.v1': '시세지도 직접 추가 단지', 'apt.smapHide.v1': '시세지도 숨긴 단지' };
  const nm = (k) => NAMES[k] || k;
  const cnt = (v) => (v == null ? 0 : Array.isArray(v) ? v.length : (v && typeof v === 'object' && Array.isArray(v.rows)) ? v.rows.length :   // 공급지도 자료는 단지(rows) 개수로 셈 → 통째로 비워지면 물어봄·되돌리기 보관
       (v && typeof v === 'object') ? Object.keys(v).length : 1);   // 항목 개수 (비었나 보려는 용도)
  const DELAY = 30000, POLL = 10000, REMOTE_EVERY = 5 * 60000, MIN_GAP = 15000;
  let cfg = { on: 1, last: 0 }, newer = false, needLogin = false, busy = false, again = false, lastTry = 0, err = '', dirtyTimer = null, retryTimer = null, inited = false;

  const gh = () => Store.get(GH, { repo: '', token: '', path: 'sync/apt-backup.json' }) || {};
  const ready = () => { const c = gh(); return !!(c.repo && c.token); };                       // GitHub 방식 준비됨?
  const fbOn = () => typeof FbSync !== 'undefined' && FbSync.configured();
  const mode = () => (cfg.mode === 'google' && fbOn() ? 'google' : ready() ? 'github' : '');    // 지금 쓰는 방식
  const connected = () => !!mode();
  const baseKey = () => (mode() === 'google' ? BASE + '.g' : BASE);
  const gUser = () => (fbOn() ? FbSync.current() : null);
  const saveCfg = () => Store.set(CFG, cfg);

  /* ── 글자 ↔ base64 (한글 안전) ── */
  function b64(str) { const bytes = new TextEncoder().encode(str); let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s), ch => ch.charCodeAt(0)));
  const b64url = (str) => b64(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64url = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return unb64(s); };

  /* ── 비교 · 합치기 ── */
  function stable(v) {
    if (v === undefined) return '~';
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
    return JSON.stringify(v);
  }
  const same = (a, b) => stable(a) === stable(b);
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const isIdArr = (a) => a.every(x => isObj(x) && x.id != null);
  const isPrimArr = (a) => a.every(x => x == null || typeof x !== 'object');
  /** 세 갈래 합치기: b = 지난번 기준, l = 이 기기, r = 저장소. preferRemote = 둘 다 고쳤을 때 저장소 값 */
  function m3(b, l, r, pr, d = 0) {
    const sl = stable(l), sr = stable(r);
    if (sl === sr) return l;
    const sb = stable(b);
    if (sl === sb) return r;                       // 이 기기는 그대로 → 저장소 쪽 변경 (지운 것 포함)
    if (sr === sb) return l;                       // 저장소는 그대로 → 이 기기 변경
    if (l === undefined) return r;                 // 한쪽은 지우고 한쪽은 고침 → 고친 쪽을 살림
    if (r === undefined) return l;
    if (Array.isArray(l) && Array.isArray(r)) {
      const ba = Array.isArray(b) ? b : [];
      if (isIdArr(l) && isIdArr(r)) return byId(ba, l, r, pr, d);
      if (isPrimArr(l) && isPrimArr(r)) return asSet(ba, l, r);
      return pr ? r : l;
    }
    if (isObj(l) && isObj(r) && d < 6) {
      const bo = isObj(b) ? b : {}, out = {};
      for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) { const v = m3(bo[k], l[k], r[k], pr, d + 1); if (v !== undefined) out[k] = v; }
      return out;
    }
    return pr ? r : l;
  }
  function byId(b, l, r, pr, d) {
    const bm = new Map(b.filter(isObj).map(x => [x.id, x])), lm = new Map(l.map(x => [x.id, x])), rm = new Map(r.map(x => [x.id, x]));
    const ids = [...l.map(x => x.id), ...r.map(x => x.id).filter(id => !lm.has(id))], out = [];
    for (const id of ids) { const v = m3(bm.get(id), lm.get(id), rm.get(id), pr, d + 1); if (v !== undefined) out.push(v); }
    return out;
  }
  function asSet(b, l, r) {
    const k = stable, bs = new Set(b.map(k)), ls = new Set(l.map(k)), rs = new Set(r.map(k));
    const out = l.filter(x => !(bs.has(k(x)) && !rs.has(k(x))));            // 저장소에서 지운 것 빼기
    r.forEach(x => { if (!bs.has(k(x)) && !ls.has(k(x))) out.push(x); });   // 저장소에서 새로 생긴 것 더하기
    return out;
  }

  /* ── 한판정리 조각 나누기 · 합치기 ── */
  /** 글자 지문 (길이 + 53비트 해시) */
  function print(s) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return s.length.toString(36) + '.' + (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  const partMemo = new WeakMap();
  const codeOf = (it) => String((isObj(it) && it.code) || 'x').replace(/\|/g, '_');
  /** 한판정리 기록 → Map(조각 이름 → { s: 글자, h: 지문 }). 단지의 h(달별 호가)는 평형 칸만 남기고 달별 조각으로 뺌 */
  function parts(op) {
    if (!isObj(op)) return new Map();
    let m = partMemo.get(op); if (m) return m;
    const g = new Map(), put = (p, id, v) => { let o = g.get(p); if (!o) g.set(p, o = {}); o[id] = v; };
    for (const id of Object.keys(op)) {
      const it = op[id]; if (it === undefined) continue;
      const c = codeOf(it); let info = it;
      if (isObj(it) && isObj(it.h)) {
        const bone = {};
        for (const [ex, H] of Object.entries(it.h)) {
          if (!isObj(H)) { bone[ex] = H; continue; }
          bone[ex] = {};
          for (const [ym, rec] of Object.entries(H)) { const p = `h|${c}|${ym}`; let o = g.get(p); if (!o) g.set(p, o = {}); (o[id] || (o[id] = {}))[ex] = rec; }
        }
        info = { ...it, h: bone };
      }
      put('i|' + c, id, info);
    }
    m = new Map(); g.forEach((o, p) => { const s = stable(o); m.set(p, { s, h: print(s) }); });
    partMemo.set(op, m); return m;
  }
  /** 조각 → 한판정리 기록 */
  function join(m) {
    const op = {};
    m.forEach((x, p) => { if (p.startsWith('i|')) Object.assign(op, JSON.parse(x.s)); });
    m.forEach((x, p) => {
      if (!p.startsWith('h|')) return;
      const ym = p.slice(p.lastIndexOf('|') + 1);
      for (const [id, ex] of Object.entries(JSON.parse(x.s))) { const it = op[id]; if (isObj(it) && isObj(it.h)) for (const [g, rec] of Object.entries(ex)) if (isObj(it.h[g])) it.h[g][ym] = rec; }
    });
    return op;
  }
  /** 두 기록에서 서로 다른 조각 이름 */
  const diffParts = (a, b) => { const A = parts(a), B = parts(b), o = []; A.forEach((x, p) => { const y = B.get(p); if (!y || y.h !== x.h) o.push(p); }); B.forEach((x, p) => { if (!A.has(p)) o.push(p); }); return o; };
  const sameOp = (a, b) => a === b || (isObj(a) && isObj(b) ? !diffParts(a, b).length : same(a, b));
  /** 한판정리 합치기: 규칙은 m3 와 같고, 어느 쪽이든 바뀐 지역의 단지만 견줌 */
  function m3op(b, l, r, pr) {
    if (sameOp(l, r)) return l;
    if (sameOp(l, b)) return r;
    if (sameOp(r, b)) return l;
    if (!isObj(l) || !isObj(r)) return l === undefined ? r : r === undefined ? l : pr ? r : l;
    const codes = new Set([...diffParts(l, r), ...(isObj(b) ? [...diffParts(l, b), ...diffParts(r, b)] : [])].map(p => p.split('|')[1]));
    const pick = (o) => { const x = {}; if (isObj(o)) for (const id of Object.keys(o)) if (codes.has(codeOf(o[id]))) x[id] = o[id]; return x; };
    const out = {}; for (const id of Object.keys(l)) if (!codes.has(codeOf(l[id]))) out[id] = l[id];
    return Object.assign(out, m3(pick(b), pick(l), pick(r), pr, 1));
  }
  const sameKey = (k, a, b) => a === b || (k === OPK ? sameOp(a, b) : same(a, b));
  const MAIN = KEYS.filter(k => k !== OPK);
  const sameIn = (keys, a, b) => { const x = a || {}, y = b || {}; return keys.every(k => sameKey(k, x[k], y[k])); };
  const sameAll = (a, b) => sameIn(KEYS, a, b);
  function mergeAll(b, l, r, pr) {
    const out = {}, bo = b || {};
    KEYS.forEach(k => { const v = k === OPK ? m3op(bo[k], l[k], r[k], pr) : m3(bo[k], l[k], r[k], pr, 1); if (v !== undefined) out[k] = v; });
    return out;
  }

  /* ── 이 기기 기록 읽기 · 바꾸기 ── */
  /* 저장된 글자가 그대로면 지난번에 푼 값을 다시 씀 (여기서 받은 값은 고치지 말 것) */
  const memo = new Map();
  const rawOf = (k) => { if (Store.raw) return Store.raw(k); const v = Store.get(k, undefined); return v == null ? null : JSON.stringify(v); };
  function read(k) {
    const raw = rawOf(k), m = memo.get(k);
    if (m && m.raw === raw) return m.val;
    const val = Store.get(k, undefined) ?? undefined; memo.set(k, { raw, val }); return val;
  }
  const baseNow = () => read(baseKey()) || null;
  /* 마지막으로 맞춘 상태 기억 → 10초마다 "고쳤나?"만 봄 */
  let mark = {};
  function setMark(data) { mark = {}; KEYS.forEach(k => { const m = memo.get(k); mark[k] = { raw: m && m.val === data[k] ? m.raw : undefined, val: data[k] }; }); }
  function dirty() {
    let cur = null;
    return KEYS.some(k => {
      const raw = rawOf(k), m = mark[k] || (mark[k] = { raw: undefined, val: undefined });
      if (raw === m.raw) return false;
      cur = cur || readLocal();
      if (!sameKey(k, cur[k], m.val)) return true;
      m.raw = raw; return false;
    });
  }
  function readLocal() {
    const o = {};
    KEYS.forEach(k => {
      let v = read(k);
      if (k === IMM) v = v && isObj(v) && v.line ? { line: v.line } : undefined;     // 임장지도는 그린 선만
      if (k === SUPO) v = v && isObj(v) && (v.label || v.ratio != null) ? { label: v.label, ratio: v.ratio } : undefined;   // 공급지도 설정은 라벨 모양·수요 비율만
      if (v !== undefined && v !== null) o[k] = v;
    });
    return o;
  }
  function editing() {
    const a = document.activeElement;
    return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !!a.closest('#tab-tracking, #tab-yard, #tab-survey, #tab-onepage, #tab-cmp2, #tab-land, #tab-supplymap, #tab-smap');
  }
  /** 받은 변경을 이 기기에 적용 — 안전 보관(js/safety.js)이 있으면 "급감 경고 배너"는 끄고(이미 확인을 거침) 보관·기록만 함 */
  const applyLocal = (m, msg) => (typeof Safety !== 'undefined' && Safety.quiet ? Safety.quiet(() => applyLocalRaw(m, msg)) : applyLocalRaw(m, msg));
  function applyLocalRaw(m, msg) {
    const cur = readLocal(), chg = (keys) => keys.some(k => !sameKey(k, m[k], cur[k]));
    const put = (k) => { if (m[k] === undefined) Store.remove(k); else { Store.set(k, m[k]); if (k === OPK && Store.raw) memo.set(k, { raw: Store.raw(k), val: m[k] }); } };
    let n = 0;
    if (chg(TRK)) {                                 // 시세트래킹은 화면에 들고 있는 값까지 한 번에 바꿈
      Tracking.importAll(JSON.parse(JSON.stringify({ items: m['apt.tracking.v1'] || [], folders: m['apt.folders.v1'] || ['기본'], months: m['apt.trkMonths.v1'] ?? null, survey: m['apt.survey.v1'] || {} })), false);   // 복사본을 넘김 (화면이 고쳐도 기억해 둔 값은 그대로)
      n++;
    }
    if (chg(TRK_ETC)) { TRK_ETC.forEach(put); n++; }
    if (chg(YARD)) { YARD.forEach(put); if (typeof Yard !== 'undefined' && Yard.reload) Yard.reload(); n++; }
    if (chg(YM)) { YM.forEach(put); if (typeof YardMap !== 'undefined' && YardMap.reload) YardMap.reload(); n++; }
    if (chg(OPN)) { OPN.forEach(put); if (typeof OnePan !== 'undefined' && OnePan.reload) OnePan.reload(); n++; }
    if (chg(SMP)) { SMP.forEach(put); if (typeof SiseMap2 !== 'undefined' && SiseMap2.reload) SiseMap2.reload(); n++; }
    if (chg(LBL)) { LBL.forEach(put); if (typeof LabelKit !== 'undefined') LabelKit.reload(); if (typeof CxLabels !== 'undefined') CxLabels.reload(); n++; }
    if (chg(LOC)) { LOC.forEach(put); if (typeof M !== 'undefined' && M.Loc && M.Loc.reload) M.Loc.reload(); n++; }   // 내 위치 표시 설정 (휴대폰)
    if (chg(OPC)) {                                 // 원페이지 글 · 비교 탭
      OPC.forEach(put);
      if (typeof OnePage !== 'undefined' && OnePage.reload) OnePage.reload();
      if (typeof Cmp2 !== 'undefined' && Cmp2.reload) Cmp2.reload();
      n++;
    }
    if (chg(LAND)) {                                // 랜드마크 탭 (단지·시세 기록 · 판 가격 구간)
      LAND.forEach(put);
      if (typeof Land !== 'undefined' && Land.reload) Land.reload();
      if (typeof LandBoard !== 'undefined' && LandBoard.reload) LandBoard.reload();
      n++;
    }
    if (!same(m[IMM], cur[IMM])) {                  // 임장지도: 그린 선만 바꾸고 지도 위치·필터는 이 기기 것을 그대로 둠
      const keep = Store.get(IMM, {}) || {}, next = Object.assign({}, keep);
      if (m[IMM] && m[IMM].line) next.line = m[IMM].line; else delete next.line;
      Store.set(IMM, next);
      if (typeof ImjangMap !== 'undefined' && ImjangMap.reload) ImjangMap.reload();
      n++;
    }
    if (chg(SUP) || !same(m[SUPO], cur[SUPO])) {    // 공급지도 (올린 자료 · 찍은 위치 · 내 스타일 · 라벨 모양)
      if (chg(SUP)) SUP.forEach(put);
      if (!same(m[SUPO], cur[SUPO])) {              // 설정은 라벨 모양·수요 비율만 바꾸고 지역·보기·지도 높이는 이 기기 것을 그대로 둠
        const next = Object.assign({}, Store.get(SUPO, {}) || {}), r = m[SUPO] || {};
        if (r.label) next.label = r.label; else delete next.label;
        if (r.ratio != null) next.ratio = r.ratio; else delete next.ratio;
        Store.set(SUPO, next);
      }
      if (typeof SupplyMap !== 'undefined' && SupplyMap.reload) SupplyMap.reload();
      n++;
    }
    if (n) U.toast(msg || '☁ 다른 기기에서 고친 시세트래킹·1등뽑기·앞마당·지도 라벨·원페이지·비교·랜드마크·임장지도·공급지도·시세지도 기록을 받아 왔습니다.');
  }

  /* ── GitHub ── */
  const api = (c) => `https://api.github.com/repos/${c.repo}/contents/${PATH}`;
  const hdr = (c, raw) => ({ Authorization: `Bearer ${c.token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
  const why = (s) => (s === 401 || s === 403 ? '토큰이 맞지 않거나 권한이 없습니다. (Contents 읽기/쓰기 필요)' : s === 404 ? '저장소를 찾지 못했습니다. 저장소 이름과 토큰 권한을 확인하세요.' : `GitHub 응답 오류 ${s}`);
  async function getRemote(c) {
    const r = await fetch(api(c), { headers: hdr(c), cache: 'no-store' });
    if (r.status === 404) {                         // 파일이 없는지, 저장소가 없는지 구분
      const rr = await fetch(`https://api.github.com/repos/${c.repo}`, { headers: hdr(c), cache: 'no-store' });
      if (!rr.ok) throw new Error(why(rr.status));
      return { sha: null, doc: null };
    }
    if (!r.ok) throw new Error(why(r.status));
    const j = await r.json();
    let text;
    if (j.content && j.encoding === 'base64') text = unb64(j.content.replace(/\s/g, ''));
    else { const r2 = await fetch(api(c), { headers: hdr(c, true), cache: 'no-store' }); if (!r2.ok) throw new Error(why(r2.status)); text = await r2.text(); }
    const doc = JSON.parse(text);
    if (!doc || doc.type !== 'apt-autosync' || !isObj(doc.data)) throw new Error('저장소의 동기화 파일 형식이 다릅니다.');
    return { sha: j.sha, doc };
  }
  async function putRemote(c, data, sha) {
    const doc = { type: 'apt-autosync', v: 1, savedAt: new Date().toISOString(), device: deviceName(), data, ...tags() };
    const r = await fetch(api(c), { method: 'PUT', headers: { ...hdr(c), 'Content-Type': 'application/json' }, cache: 'no-store',
      body: JSON.stringify({ message: `자동 동기화 ${doc.savedAt.slice(0, 16)} (${doc.device})`, content: b64(JSON.stringify(doc)), ...(sha ? { sha } : {}) }) });
    if (r.status === 409 || r.status === 422) { const e = new Error('다른 기기가 방금 올렸습니다.'); e.conflict = true; throw e; }
    if (!r.ok) throw new Error(why(r.status));
  }
  const tags = (cv = CV1) => ({ keys: KEYS.slice(), cv });                    // 저장소 파일에 같이 적는 꼬리표 (이 기기가 맡는 항목 · 버전)
  const deviceName = () => (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? '휴대폰' : 'PC');
  /** 지금 방식의 받기/올리기 (get → {sha, doc}, put(data, sha)) */
  async function backend() {
    if (mode() === 'google') {
      const u = await FbSync.user();
      if (!u) { const e = new Error('Google 로그인이 필요합니다. 위쪽 ☁ 단추를 눌러 로그인해 주세요.'); e.login = true; throw e; }
      return { uid: u.uid, head: () => FbSync.head(u), get: async (ctx) => (await get2(u, ctx)) || FbSync.get(u), put: (d, sha, got) => (got && got.v2 ? put2(u, d, got) : FbSync.put(u, d, sha, deviceName(), tags())) };
    }
    const c = gh();
    return { get: () => getRemote(c), put: (d, sha) => putRemote(c, d, sha) };
  }

  /* ── 새 저장 방식: 받기 · 올리기 (Google) ── */
  const V2K = CV + '.' + KEYS.length;
  let v2state = '';                                                       // '' 아직 모름 · 'on' 조각 저장 · 'off' 예전 방식으로 되돌려 둠 · 'fail' 옮기기 확인 실패
  /** 받기. 예전 방식을 써야 하면 null */
  async function get2(u, { force, base, local }) {
    const { m2, old } = await FbSync.info2(u);
    if (m2 && m2.off) { v2state = 'off'; return null; }
    if (!m2) {
      if (cfg.v2fail && Date.now() - cfg.v2fail < 86400000) { v2state = 'fail'; return null; }     // 확인에 실패했으면 하루 동안은 예전 방식 그대로
      const g = old ? await FbSync.get(u) : { doc: null };
      return { v2: 1, fresh: 1, oldVer: old ? old.ver : null, sha: null, doc: g.doc, idx: {}, tag: null };
    }
    v2state = 'on';
    const s = (base && base.__v2) || {}, mine = s.uid === u.uid && s.k === V2K && !force;
    const mainSkip = mine && s.dv === m2.dv && sameIn(MAIN, local, base), opSkip = mine && s.ov === m2.ov && sameOp(local[OPK], base[OPK]);
    const [md, ix] = await Promise.all([mainSkip ? null : FbSync.main2(u, m2), opSkip ? null : FbSync.index2(u, m2)]);
    const data = {};
    if (md) Object.assign(data, md.data); else MAIN.forEach(k => { if (base[k] !== undefined) data[k] = base[k]; });
    delete data[OPK];
    if (opSkip) { if (base[OPK] !== undefined) data[OPK] = base[OPK]; }
    else if (!ix.none) {
      const B = parts(base && base[OPK]), L = parts(local[OPK]), P = Object.entries(ix.p), R = new Map(), want = [];
      P.forEach(([p, [id, n, h]]) => { const x = B.get(p), y = L.get(p); if (x && x.h === h) R.set(p, x); else if (y && y.h === h) R.set(p, y); else want.push([p, id, n, h]); });
      const got = want.length ? await FbSync.parts2(u, want.map(w => [w[1], w[2]])) : [];
      want.forEach(([p, , , h], i) => { if (print(got[i]) !== h) throw new Error(`한판정리 조각(${p})이 온전하지 않습니다. 잠시 뒤 다시 시도합니다.`); R.set(p, { s: got[i], h }); });
      const all = (m) => m.size === R.size && [...R].every(([p, x]) => (m.get(p) || {}).h === x.h);
      data[OPK] = isObj(base && base[OPK]) && all(B) ? base[OPK] : isObj(local[OPK]) && all(L) ? local[OPK] : join(R);
    }
    const doc = { type: 'apt-autosync', device: m2.device, savedAt: m2.savedAt, data, keys: md ? md.keys : KEYS.slice(), cv: md ? md.cv : CV };
    return { v2: 1, sha: m2.ver, doc, tag: '2:' + m2.ver + '|' + m2.savedAt, dv: m2.dv, ov: m2.ov, idx: ix ? (ix.p || {}) : null, none: ix ? !!ix.none : false };
  }
  /** 단지 수 · 호가 개수 (옮긴 뒤 확인용) */
  function tally(op) { let q = 0; const v = Object.values(op || {}); v.forEach(it => Object.values((it && it.h) || {}).forEach(H => { q += Object.keys(H || {}).length; })); return { n: v.length, q }; }
  /** 올리기: 바뀐 조각만. 새 이름으로 먼저 올린 뒤 목차를 한 번에 바꿈 → { tag, dv, ov } */
  async function put2(u, out, got) {
    const data = { ...out }, op = data[OPK]; delete data[OPK];
    const was = { ...((got.doc && got.doc.data) || {}) }; delete was[OPK];
    const keys = [...new Set([...Object.keys(data), ...Object.keys(was)])], mainChg = !!got.fresh || !sameIn(keys, data, was);
    const M = parts(op), idx = got.idx, none = !isObj(op);
    const ups = [], next = {}, drop = [];
    let opChg = !!got.fresh;
    if (!idx) { if (!sameOp(op, got.doc.data[OPK])) { const e = new Error('다시 맞추는 중입니다.'); e.conflict = true; throw e; } }
    else {
      const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); let i = 0;
      M.forEach((x, p) => { const c = idx[p]; if (c && c[2] === x.h) next[p] = c; else { const id = `op${stamp}n${i++}`; next[p] = [id, FbSync.nParts(x.s), x.h]; ups.push([id, x.s, p]); } });
      Object.entries(idx).forEach(([p, c]) => { if (next[p] !== c) drop.push([c[0], c[1]]); });
      if (ups.length || drop.length || none !== got.none) opChg = true;
      /* 예전에 올리다 끊겨 남은 조각 치우기: 1시간 넘었고 목록에 없는 것만 */
      const live = new Set(Object.values(idx).map(c => c[0])), now = Date.now(), pend = Store.get(PEND, []) || [];
      const stale = pend.filter(x => now - x[2] > 3600000);
      if (opChg) Store.set(PEND, [...pend.filter(x => now - x[2] <= 3600000), ...ups.map(([id, , p]) => [id, next[p][1], now]), ...drop.map(([id, n]) => [id, n, now])]);
      if (opChg && stale.length) FbSync.delParts2(u, stale.filter(x => !live.has(x[0]))).catch(() => {});
    }
    if (ups.length) await FbSync.putParts2(u, ups);
    if (got.fresh) {                                                      // 처음 옮길 때: 다시 받아서 하나하나 확인
      const back = ups.length ? await FbSync.parts2(u, ups.map(([id, , p]) => [id, next[p][1]])) : [];
      const R = new Map(ups.map(([, , p], i) => [p, { s: back[i], h: print(back[i]) }])), a = tally(op), b = tally(join(R));
      if (R.size !== M.size || [...M].some(([p, x]) => (R.get(p) || {}).h !== x.h) || a.n !== b.n || a.q !== b.q) { const e = new Error('옮긴 기록이 원래와 달라 예전 방식을 그대로 씁니다.'); e.v2bad = true; throw e; }
    }
    const r = await FbSync.commit2(u, { expVer: got.sha, fresh: !!got.fresh, oldVer: got.oldVer, data: mainChg ? data : null, extra: tags(CV), index: opChg ? (none ? { p: {}, none: 1 } : { p: next }) : null, device: deviceName() });
    if (drop.length) FbSync.delParts2(u, drop).catch((e) => console.warn('옛 조각 지우기는 다음에', e));
    v2state = 'on';
    if (got.fresh) { delete cfg.v2fail; const t = tally(op); U.toast(`✅ 한판정리 ${t.n.toLocaleString()}단지 · 호가 ${t.q.toLocaleString()}개를 지역별·달별로 나눠 저장했습니다. (개수 확인 완료)`); }
    return r;
  }
  /** ☁ 창: 예전 방식(한 덩어리) ↔ 새 방식 */
  async function switchV2() {
    const u = await FbSync.user(); if (!u) return U.toast('먼저 Google로 로그인해 주세요.');
    if (busy) return U.toast('동기화가 끝난 뒤 다시 눌러 주세요.');
    if (v2state === 'on') {
      if (!confirm('한판정리를 예전 방식(한 덩어리)으로 되돌릴까요?\n\n기록은 그대로이고 저장하는 방식만 바뀝니다.')) return;
      await sync(true); if (err || newer || busy) return U.toast('먼저 동기화가 정상으로 끝나야 되돌릴 수 있습니다.');
      busy = true;
      try {
        const { m2 } = await FbSync.info2(u), b = { ...baseNow() }, s = b.__v2 || {}; delete b.__v2;
        if (!m2 || m2.dv !== s.dv || m2.ov !== s.ov) throw new Error('다른 기기가 방금 올렸습니다. 다시 눌러 주세요.');
        const ix = await FbSync.index2(u, m2);
        await FbSync.off2(u, m2.ver, b, deviceName(), tags());
        FbSync.delParts2(u, Object.values(ix.p || {}).map(c => [c[0], c[1]])).catch(() => {});
        v2state = 'off'; U.toast('예전 방식으로 되돌렸습니다.');
      } catch (e) { U.toast(e.message || String(e)); } finally { busy = false; }
    } else { delete cfg.v2fail; saveCfg(); try { await FbSync.on2(u); } catch (e) { return U.toast(e.message || String(e)); } }
    cfg.seen = ''; saveCfg(); sync(true);
  }

  /* ── 지워지기 전 값 보관 · 복구 ── */
  const snaps = () => { const a = Store.get(SNAP, []); return Array.isArray(a) ? a : []; };
  /* 큰 기록(한판정리 등)도 남기도록 압축해서 보관 (2026.12.24). 예전에 압축 없이 남긴 것(keys)도 그대로 복구됨 */
  const SNAP_RAW = 1500000, SNAP_MAX = 6000000;                                            // 압축을 못 쓰는 브라우저의 한도 · 압축한 뒤의 한도 (글자 수)
  async function pack(text) {
    const cs = new CompressionStream('gzip'), out = new Response(cs.readable).arrayBuffer(), w = cs.writable.getWriter();
    await Promise.all([w.write(new TextEncoder().encode(text)), w.close()]);
    const u = new Uint8Array(await out); let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function unpack(z) {
    const ds = new DecompressionStream('gzip'), out = new Response(ds.readable).text(), w = ds.writable.getWriter();
    await Promise.all([w.write(Uint8Array.from(atob(z), c => c.charCodeAt(0))), w.close()]);
    return out;
  }
  async function keepSnap(keys, local, merged, doc) {
    let ok = false;
    try {
      const vals = {}, e = { t: Date.now(), from: (doc && doc.device) || '', n: {} };
      keys.forEach(k => { vals[k] = local[k]; e.n[k] = [cnt(local[k]), cnt(merged[k])]; });
      const text = JSON.stringify(vals);
      if (window.CompressionStream && window.DecompressionStream) { e.z = await pack(text); if (e.z.length > SNAP_MAX) throw new Error('압축해도 너무 큼'); }
      else if (text.length <= SNAP_RAW) e.keys = vals;
      else throw new Error('이 브라우저는 압축 보관을 못 씀');
      ok = Store.set(SNAP, [e, ...snaps()].slice(0, SNAP_N)) !== false || Store.set(SNAP, [e]) !== false;
    } catch (x) { console.warn('복구용 보관 실패', x); }
    if (ok) delete cfg.snapFail;
    else { cfg.snapFail = { t: Date.now(), k: keys.slice() }; setTimeout(() => U.toast(`⚠ ${keys.map(nm).join(', ')} 기록이 줄었는데 [복구]용 복사본을 남기지 못했습니다. ☁ 창의 [안전 보관]에서 되돌릴 수 있습니다.`), 2800);   /* '받아 왔습니다' 안내에 가려지지 않게 조금 뒤에 */ }
    saveCfg();
  }
  async function restore(i) {
    const e = snaps()[i]; if (!e) return;
    let vals = e.keys;
    if (e.z) try { vals = JSON.parse(await unpack(e.z)); } catch (x) { console.error(x); return U.toast('복구용 복사본을 읽지 못했습니다. [안전 보관]에서 되돌려 주세요.'); }
    const names = Object.keys(vals).map(nm).join(', ');
    if (!confirm(`${new Date(e.t).toLocaleString()} 에 지워지기 전 값으로 되돌릴까요?\n\n${names}\n\n(되돌린 뒤 다른 기기에도 올라갑니다)`)) return;
    applyLocal(Object.assign(readLocal(), vals), '↩ 지워지기 전 기록으로 되돌렸습니다. 곧 다른 기기에도 올라갑니다.');
    sync();
    if ($('asModal') && !$('asModal').hidden) renderModal();
  }

  /* ── 지난번에 맞춘 저장본 기억 (cfg.seen) ── 계정·버전이 다르거나 "새로고침 필요" 상태면 기억하지 않음 → 늘 전체 확인 */
  const seenTag = (B, tag) => (B.uid && tag ? [B.uid, CV, KEYS.length, tag].join('/') : '');
  /* ── 동기화 한 번 ── (force === true: [지금 맞추기] — 바뀐 게 없어 보여도 전체를 받아 확인) */
  async function sync(force) {
    if (!connected() || !cfg.on) return show();
    if (busy) { again = true; return; }
    if (editing()) return later(15000);             // 칸에 적는 중이면 잠시 뒤에
    busy = true; lastTry = Date.now(); show('busy');
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const B = await backend();
        if (B.head && force !== true && cfg.seen && cfg.seen === seenTag(B, await B.head().catch(() => null)) && baseNow() && sameAll(readLocal(), baseNow())) {
          if (!v2state) v2state = cfg.seen.includes('/2:') ? 'on' : mode() !== 'google' ? '' : cfg.v2fail ? 'fail' : 'off';
          setMark(readLocal()); cfg.last = Date.now(); saveCfg(); err = ''; needLogin = false;      // 저장소도 이 기기도 그대로 → 내려받지 않음
          break;
        }
        const local = readLocal(), base = baseNow();
        let got;
        try { got = await B.get({ force: force === true, base, local }); } catch (e) { if (e.transient && attempt < 2) { await new Promise(r => setTimeout(r, 1200)); continue; } throw e; }
        const { sha, doc } = got; let tag = got.tag, dv = got.dv, ov = got.ov;
        if (!sameAll(readLocal(), local)) { if (attempt < 2) continue; busy = false; return later(3000); }     // 받는 사이에 고쳤으면 고친 값으로 다시
        /* 받은 기록을 "이 기기가 아는 항목"과 "모르는 항목(더 새 버전이 추가한 것)"으로 나눔 */
        let remote = null, extra = {}, lifted = [];
        if (doc) {
          remote = {};
          Object.entries(doc.data).forEach(([k, v]) => { if (KEYS.includes(k)) remote[k] = v; else extra[k] = v; });
          const rkeys = Array.isArray(doc.keys) ? doc.keys : LEGACY;               // 목록이 없으면 예전 기기가 쓴 파일
          KEYS.forEach(k => { if (remote[k] === undefined && local[k] !== undefined && !rkeys.includes(k)) { remote[k] = local[k]; lifted.push(k); } });   // 쓴 기기가 모르는 항목은 지운 게 아님 → 이 기기 값 유지
          newer = (doc.cv || 0) > CV || rkeys.some(k => !KEYS.includes(k)) || Object.keys(extra).length > 0;
        }
        let merged = remote ? mergeAll(base, local, remote, !base) : local;
        if (!sameAll(merged, local)) {
          if (editing()) { busy = false; return later(15000); }
          /* 한 항목이 통째로 비워지는 변경은 먼저 물어봄 (보이지 않는 화면이면 안전하게 이 기기 값을 지킴) */
          const kills = KEYS.filter(k => local[k] && typeof local[k] === 'object' && cnt(local[k]) > 0 && cnt(merged[k]) === 0);
          if (kills.length) {
            const msg = `다른 기기(${(doc && doc.device) || '?'})에서 아래 기록이 통째로 비워졌습니다:\n\n${kills.map(k => `· ${nm(k)} (이 기기에는 ${cnt(local[k]).toLocaleString()}개)`).join('\n')}\n\n[확인] = 같이 지움\n[취소] = 이 기기 기록을 지키고 저장소에도 다시 올림 (안전)`;
            const keep = document.visibilityState !== 'visible' || !confirm(msg);
            if (keep) { merged = { ...merged }; kills.forEach(k => { merged[k] = local[k]; }); }
          }
          /* 줄어드는 항목은 지워지기 전 값을 따로 보관 (☁ 창 → 복구) */
          const shr = KEYS.filter(k => cnt(merged[k]) < cnt(local[k]));
          if (shr.length) {
            await keepSnap(shr, local, merged, doc);
            if (editing() || !sameAll(readLocal(), local)) { busy = false; return later(3000); }   // 보관하는 사이에 고쳤으면 그 값을 덮지 않고 처음부터 다시
          }
          if (!sameAll(merged, local)) { applyLocal(merged); merged = readLocal(); }       // 시세트래킹이 정리(normalize)한 값 그대로
        }
        const out = { ...merged, ...extra };                                              // 모르는 항목도 그대로 다시 올림
        if (!doc || got.fresh || !sameIn([...new Set([...Object.keys(out), ...Object.keys(doc.data)])], out, doc.data)) {
          if (got.fresh && doc && typeof Safety !== 'undefined' && Safety.point) try { await Safety.point('동기화 저장 방식 바꾸기 직전'); } catch (e) { console.warn('복구 지점 저장 실패 (예전 저장본은 그대로 남음)', e); }
          try { const r = await B.put(out, sha, got); if (got.v2) { tag = r.tag; dv = r.dv; ov = r.ov; } else tag = r; }
          catch (e) {
            if (e.v2bad) { cfg.v2fail = Date.now(); saveCfg(); U.toast('⚠ ' + e.message); if (attempt < 2) continue; }
            if (e.conflict && attempt < 2) continue; throw e;
          }
        }
        const nb = got.v2 ? { ...merged, __v2: { uid: B.uid, k: V2K, dv: newer ? -1 : dv, ov } } : merged, ob = baseNow();
        if (!ob || !sameAll(nb, ob) || !same(nb.__v2, ob.__v2)) { Store.set(baseKey(), nb); if (Store.raw) memo.set(baseKey(), { raw: Store.raw(baseKey()), val: nb }); }
        setMark(merged);
        cfg.seen = newer ? '' : seenTag(B, tag);
        cfg.last = Date.now(); saveCfg(); err = ''; needLogin = false;
        break;
      }
    } catch (e) { err = e.message || String(e); needLogin = !!e.login; console.error('자동 동기화', e); }
    finally {
      busy = false; show();
      if (again) { again = false; setTimeout(sync, 500); }
    }
  }
  function later(ms) { clearTimeout(retryTimer); retryTimer = setTimeout(sync, ms); show(); }
  const syncSoon = () => { if (Date.now() - lastTry > MIN_GAP) sync(); };

  /* ── 상태 표시 (화면 위 버튼) ── */
  function ago(t) {
    if (!t) return '';
    const s = Math.round((Date.now() - t) / 1000);
    return s < 60 ? '방금' : s < 3600 ? `${Math.floor(s / 60)}분 전` : s < 86400 ? `${Math.floor(s / 3600)}시간 전` : `${Math.floor(s / 86400)}일 전`;
  }
  function show(state) {
    const b = $('btnAutoSync'); if (!b) return;
    let t, cls = '';
    if (!connected()) t = '☁ 동기화 설정';
    else if (!cfg.on) t = '☁ 자동 동기화 꺼짐';
    else if (state === 'busy' || busy) t = '⏳ 동기화 중…';
    else if (needLogin) { t = '☁ Google 로그인 필요'; cls = 'warn'; }
    else if (err) { t = '⚠ 동기화 실패'; cls = 'bad'; }
    else if (newer) { t = '☁ 새로고침 필요'; cls = 'warn'; }
    else if (dirtyTimer) t = '☁ 고친 내용 곧 올림';
    else t = `☁ 동기화됨 · ${ago(cfg.last) || '아직'}`;
    const sp = t.indexOf(' ');                       // 좁은 화면에서는 앞의 그림만 보임 (글자는 .lg)
    b.innerHTML = `${U.esc(t.slice(0, sp))}<span class="lg"> ${U.esc(t.slice(sp + 1))}</span>`; b.setAttribute('aria-label', t); b.className = 'hbtn' + (cls ? ' ' + cls : '');
    b.title = (cls || err ? '' : t + ' — ') + (err ? `실패 이유: ${err} (눌러서 확인)` : newer ? '다른 기기가 더 새 버전입니다. 이 화면을 새로고침(Ctrl+Shift+R)해 주세요.' : `시세트래킹·1등뽑기·앞마당·랜드마크·임장지도·공급지도 자동 동기화${mode() === 'google' ? ' · Google' : mode() === 'github' ? ' · GitHub' : ''} (눌러서 설정)`);
    if ($('asModal') && !$('asModal').hidden) renderModal();
  }

  /* ── 설정 창 ── */
  function modal() {
    let m = $('asModal');
    if (m) return m;
    m = document.createElement('div'); m.className = 'modal'; m.id = 'asModal'; m.hidden = true;
    m.innerHTML = `<div class="modalbox" style="width:min(560px,100%);max-height:90vh;overflow:auto">
      <div class="bar"><strong>☁ 자동 동기화 · 시세트래킹 + 1등뽑기 + 앞마당 + 랜드마크 + 임장지도 + 공급지도</strong><span class="grow"></span><button id="asClose">닫기</button></div>
      <p id="asState" class="hint" style="margin:6px 0"></p>
      <div class="bar" style="margin:4px 0"><button id="asSafe">🛟 안전 보관 (지워진 기록 되돌리기)</button></div>
      <div style="margin:8px 0;padding:10px 12px;border:1px solid var(--line);border-radius:10px">
        <div class="bar"><strong>Google 계정으로 동기화</strong><span class="hint" style="margin:0 0 0 6px">추천 · QR·토큰 필요 없음</span></div>
        <p id="asGState" class="hint" style="margin:6px 0"></p>
        <div class="bar" style="gap:6px"><button id="asGLogin" class="primary">Google로 로그인</button><button id="asGLogout" hidden>로그아웃</button></div>
        <p class="hint" style="margin:6px 0 0">PC와 휴대폰에서 같은 Google 계정으로 한 번씩 로그인하면 끝입니다. 한 번 로그인하면 그 기기에서는 계속 유지됩니다.</p>
      </div>
      <div class="bar"><label class="inline"><input type="checkbox" id="asOn"> 자동 동기화 켜기</label><span class="grow"></span><button id="asNow" class="primary">지금 동기화</button></div>
      <details id="asOld" style="margin:10px 0"><summary><b>예전 방식 (예비)</b> <span class="hint" style="margin:0">GitHub 저장소 + QR</span></summary>
      <details id="asSetup" style="margin:10px 0"><summary><b>저장소 · 토큰</b> <span class="hint" style="margin:0">(처음 한 번)</span></summary>
        <div class="bar" style="margin-top:8px;flex-wrap:wrap;gap:6px">
          <label>저장소 <input id="asRepo" placeholder="아이디/저장소이름" style="width:200px"></label>
          <label>토큰 <input id="asToken" type="password" placeholder="github_pat_…" style="width:200px" autocomplete="off"></label>
          <button id="asSave">저장하고 연결</button></div>
        <ol class="hint" style="margin:6px 0 0 18px">
          <li>GitHub에서 <b>새 저장소를 비공개(Private)</b>로 만듭니다. (이름 예: apt-sync) — 지금 사이트 저장소는 공개라서 거기에 쓰면 안 됩니다.</li>
          <li>GitHub 오른쪽 위 프로필 → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token</li>
          <li>Repository access: <b>Only select repositories</b> → 방금 만든 저장소 하나만 · Permissions → <b>Contents: Read and write</b> → Generate</li>
          <li>나온 토큰(github_pat_…)과 저장소 이름(아이디/저장소이름)을 위 칸에 넣고 <b>저장하고 연결</b></li>
          <li>휴대폰은 아래 <b>📱 휴대폰 연결 QR</b>을 찍으면 끝입니다.</li></ol>
        <p class="hint">시세트래킹 탭 아래의 [⬆ 올리기 / ⬇ 내려받아 합치기]와 같은 저장소·토큰을 씁니다. 이미 넣어 두셨다면 그대로 연결됩니다.</p>
      </details>
      <div class="bar"><button id="asQr">📱 휴대폰 연결 QR 보기</button><span class="hint" style="margin:0">PC에서 띄우고 휴대폰 카메라로 찍으세요</span></div>
      <div id="asQrBox" hidden style="text-align:center;margin:10px 0"></div>
      </details>
      <div id="asV2" class="bar" style="gap:8px;margin:8px 0" hidden><span class="hint" id="asV2t" style="margin:0;flex:1"></span><button class="mini" id="asV2b"></button></div>
      <div id="asSnap" style="margin:10px 0"></div>
      <p class="hint" style="margin-top:10px">· 열 때, 다른 앱을 보다가 돌아올 때, 5분마다 받아 오고 / 고치면 30초 뒤 올립니다.<br>
        · 한쪽에서 지운 단지는 다른 기기에서도 지워집니다. 두 기기에서 같은 칸을 고치면 나중에 동기화한 쪽 값이 남습니다.<br>
        · 로그인 정보·토큰은 이 기기에만 저장되고 백업 파일에도 들어가지 않습니다. 기기를 남에게 빌려줄 땐 자동 동기화를 꺼 두세요.</p>
    </div>`;
    document.body.appendChild(m);
    m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; });
    $('asClose').onclick = () => { m.hidden = true; };
    $('asSafe').onclick = () => { m.hidden = true; if (typeof Safety !== 'undefined') Safety.open(); else U.toast('안전 보관 파일(js/safety.js)이 아직 올라가지 않았습니다.'); };
    $('asOn').onchange = () => { cfg.on = $('asOn').checked ? 1 : 0; saveCfg(); show(); if (cfg.on) sync(); };
    $('asNow').onclick = () => { if (!connected()) return U.toast(fbOn() ? '먼저 Google로 로그인해 주세요.' : '먼저 Google 로그인 또는 저장소·토큰을 설정해 주세요.'); sync(true); };
    $('asGLogin').onclick = async () => {
      if (!fbOn()) return U.toast('Firebase 설정값이 비어 있습니다. js/fbconfig.js 를 먼저 채워 주세요.');
      const was = cfg.mode; cfg.mode = 'google'; cfg.on = 1; saveCfg();             // 화면 이동 방식으로 로그인해도 돌아와서 이어지게 미리 저장
      try {
        const u = await FbSync.signIn();
        if (u) { err = ''; U.toast('Google 계정에 연결했습니다. 기록을 맞추는 중…'); sync(); }
      } catch (e) { cfg.mode = was; saveCfg(); err = e.message || String(e); U.toast(err); }
      show();
    };
    $('asGLogout').onclick = async () => {
      if (!confirm('이 기기에서 Google 로그아웃할까요?\n(기록은 지워지지 않고, 다시 로그인하면 이어집니다)')) return;
      try { await FbSync.signOut(); } catch (e) { console.error(e); }
      cfg.mode = ready() ? 'github' : ''; saveCfg(); err = ''; needLogin = false; show();
    };
    $('asSave').onclick = () => {
      const repo = $('asRepo').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, ''), token = $('asToken').value.trim();
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return U.toast('저장소 이름을 "아이디/저장소이름" 모양으로 적어 주세요. (예: AscenAscen/apt-sync)');
      if (!token) return U.toast('토큰을 붙여 넣어 주세요.');
      Store.set(GH, { ...gh(), repo, token, path: 'sync/apt-backup.json' });
      const sr = $('syRepo'), stk = $('syToken'); if (sr) sr.value = repo; if (stk) stk.value = token;     // 시세트래킹 탭의 칸도 같이
      cfg.on = 1; cfg.mode = 'github'; saveCfg(); U.toast('저장했습니다. 동기화를 시작합니다.'); sync();
    };
    $('asV2b').onclick = switchV2;
    $('asQr').onclick = qr;
    $('asSnap').addEventListener('click', (e) => { const t = e.target.closest('[data-rs]'); if (t) restore(+t.dataset.rs); });
    return m;
  }
  function renderModal() {
    const c = gh();
    $('asOn').checked = !!cfg.on;
    if (document.activeElement !== $('asRepo')) $('asRepo').value = c.repo || '';
    if (document.activeElement !== $('asToken')) $('asToken').value = c.token || '';
    const md0 = mode(); if ($('asOld')) $('asOld').hidden = md0 === 'google';     // 예전 GitHub+QR 방식은 Google 로 연결돼 있으면 숨김 (2026.12 — 코드는 예비로 남김)
    const md = mode(), u = gUser(), st = busy ? '동기화 중…' : err ? `<span class="warn">실패: ${U.esc(err)}</span>` : `마지막 동기화 ${ago(cfg.last) || '아직 없음'}`;
    $('asState').innerHTML = !md ? '아직 연결되지 않았습니다. 위 <b>Google로 로그인</b>을 눌러 주세요.'
      : md === 'google' ? `연결: <b>Google${u && u.email ? ' (' + U.esc(u.email) + ')' : ''}</b> · ${st}`
      : `연결된 저장소: <b>${U.esc(c.repo)}</b> (GitHub 방식) · ${st}`;
    $('asGState').innerHTML = !fbOn() ? '<span class="warn">아직 Firebase 설정값이 없습니다.</span> js/fbconfig.js 에 설정값을 넣어 주세요. (그전까지는 아래 예전 방식을 쓸 수 있습니다)'
      : md === 'google' ? (u ? `로그인됨: <b>${U.esc(u.email || u.displayName || '')}</b>` : '로그인이 필요합니다. 아래 단추를 눌러 주세요.')
      : '아직 로그인하지 않았습니다.';
    if (newer) $('asState').innerHTML += '<br><span class="warn">⚠ 다른 기기가 더 새 버전입니다. 이 화면을 <b>새로고침(Ctrl+Shift+R)</b>해 주세요.</span>';
    $('asV2').hidden = md !== 'google' || !u || !v2state;
    $('asV2t').innerHTML = v2state === 'on' ? '한판정리 저장: <b>지역별·달별로 나눠 저장 중</b> (바뀐 부분만 주고받음)' : v2state === 'fail' ? '<span class="warn">한판정리 저장: 옮긴 뒤 확인에 실패해 예전 방식을 쓰고 있습니다. (기록은 안전합니다)</span>' : '한판정리 저장: 예전 방식(한 덩어리)';
    $('asV2b').textContent = v2state === 'on' ? '예전 방식으로' : '새 방식으로';
    const sn = snaps(), sf = cfg.snapFail;
    $('asSnap').innerHTML = (sf ? `<p class="hint warn">⚠ ${U.esc(new Date(sf.t).toLocaleString())} · ${U.esc((sf.k || []).map(nm).join(', '))}: 복구용 복사본을 남기지 못했습니다. 위 [안전 보관]에서 되돌릴 수 있습니다.</p>` : '') + (sn.length ? `<div style="padding:10px 12px;border:1px solid var(--line);border-radius:10px"><b>↩ 지워진 기록 되돌리기</b> <span class="hint" style="margin:0">(최근 ${SNAP_N}번까지 · 이 기기에만 보관)</span>
      ${sn.map((e, i) => `<div class="bar" style="gap:8px;margin-top:6px"><span class="hint" style="margin:0;flex:1">${U.esc(new Date(e.t).toLocaleString())} · ${Object.keys(e.n).map(k => `${U.esc(nm(k))} ${e.n[k][0].toLocaleString()}→${e.n[k][1].toLocaleString()}`).join(', ')}</span><button class="mini" data-rs="${i}">복구</button></div>`).join('')}</div>` : '');
    $('asGLogin').hidden = !!(md === 'google' && u); $('asGLogout').hidden = !(md === 'google' && u);
    $('asGLogin').disabled = !fbOn();
    $('asOld').open = $('asOld').open || (md === 'github');
  }
  function openModal() { const m = modal(); renderModal(); if (typeof Safety !== 'undefined' && Safety.chip) Safety.chip(); if (!fbOn() && !ready()) { $('asOld').open = true; $('asSetup').open = true; } m.hidden = false; }

  /* ── 휴대폰 연결 QR (주소 뒤 #sync=… 에 저장소·토큰을 담음. 주소의 # 뒤는 서버로 가지 않음) ── */
  let qrP = null;
  function loadQr() {
    if (window.qrcode) return Promise.resolve();
    return qrP || (qrP = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
      s.onload = res; s.onerror = () => { qrP = null; rej(new Error('QR 도구를 불러오지 못했습니다. 인터넷 연결을 확인하세요.')); };
      document.head.appendChild(s);
    }));
  }
  async function qr() {
    if (!ready()) { $('asOld').open = true; $('asSetup').open = true; return U.toast('먼저 저장소와 토큰을 넣어 주세요.'); }
    const box = $('asQrBox');
    if (!box.hidden) { box.hidden = true; box.innerHTML = ''; return; }
    try {
      await loadQr();
      const c = gh(), url = location.origin + location.pathname + '#sync=' + b64url(JSON.stringify({ r: c.repo, t: c.token }));
      const q = qrcode(0, 'M'); q.addData(url); q.make();
      box.innerHTML = `<div style="display:inline-block;background:#fff;padding:12px;border-radius:10px">${q.createSvgTag({ cellSize: 5, margin: 2 })}</div>
        <p class="hint">휴대폰 기본 카메라로 찍고 나온 주소를 열면 → "연결할까요?"에서 확인. 이 QR에는 토큰이 들어 있으니 다른 사람에게 보여 주지 마세요.</p>
        <button class="mini" id="asQrHide">QR 숨기기</button>`;
      box.hidden = false;
      $('asQrHide').onclick = () => { box.hidden = true; box.innerHTML = ''; };
    } catch (e) { U.toast(e.message || String(e)); }
  }
  /** QR 로 연 주소(#sync=…)면 이 기기에 저장소·토큰을 넣음 */
  function takeHash() {
    const m = location.hash.match(/^#sync=([A-Za-z0-9_-]+)/); if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);          // 주소에서 토큰 지우기
    try {
      const o = JSON.parse(unb64url(m[1]));
      if (!o || !o.r || !o.t) throw new Error();
      if (!confirm(`이 기기를 동기화 저장소 ${o.r} 에 연결할까요?\n시세트래킹·1등뽑기·앞마당 기록이 다른 기기와 자동으로 맞춰집니다.\n(이 기기의 기록은 지워지지 않고 합쳐집니다)`)) return;
      Store.set(GH, { ...gh(), repo: o.r, token: o.t, path: 'sync/apt-backup.json' });
      cfg.on = 1; cfg.mode = 'github'; saveCfg();
      U.toast('동기화를 연결했습니다. 기록을 맞추는 중…');
    } catch (e) { U.toast('QR 연결 정보가 올바르지 않습니다. PC에서 QR을 다시 띄워 주세요.'); }
  }

  /* ── 시작 ── */
  function init() {
    if (inited) return; inited = true;
    cfg = Object.assign({ on: 1, last: 0 }, Store.get(CFG, {}) || {});
    if (!$('btnAutoSync')) {
      const b = document.createElement('button'); b.id = 'btnAutoSync'; b.className = 'hbtn';
      const anchor = $('btnHealth');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(b, anchor.nextSibling); else document.querySelector('header.top')?.appendChild(b);
      b.onclick = openModal;
    }
    takeHash();
    setMark(readLocal());
    show();
    // 고친 내용 살피기 (10초마다) → 30초 뒤 올림
    setInterval(() => {
      if (!connected() || !cfg.on || busy || dirtyTimer) return;
      if (dirty()) { dirtyTimer = setTimeout(() => { dirtyTimer = null; sync(); }, DELAY); show(); }
    }, POLL);
    // 저장소 살피기 (보고 있을 때 5분마다), 상태 글자 새로 고침
    setInterval(() => { if (document.visibilityState === 'visible' && connected() && cfg.on && Date.now() - lastTry > REMOTE_EVERY) sync(); else show(); }, 60000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') syncSoon();
      else if (dirtyTimer) { clearTimeout(dirtyTimer); dirtyTimer = null; sync(); }         // 화면을 떠나기 전에 바로 올림
    });
    window.addEventListener('focus', syncSoon);
    if (fbOn()) FbSync.setOnChange(() => { show(); if (connected() && cfg.on && mode() === 'google' && FbSync.current()) syncSoon(); });
    if (cfg.mode === 'google' && fbOn()) FbSync.load().then(() => show()).catch((e) => { err = e.message || String(e); show(); });   // 로그인 상태 미리 확인
    if (connected() && cfg.on) setTimeout(sync, 1500);
  }
  return { init, sync, open: openModal, state: () => ({ on: connected() && !!cfg.on, busy, last: cfg.last || 0, err }), _m3: m3, _t: { parts, join, m3op, sameOp, dirty, switchV2, v2: () => v2state }, _snaps: snaps, _restore: restore };   // state: 수집 도우미 자동 반영이 첫 동기화를 기다릴 때 씀 (js/extlink.js)
})();
