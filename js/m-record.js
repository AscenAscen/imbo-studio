/* ─────────────────────────────────────────────────────────
   m-record.js — 휴대폰 새 화면의 [기록] (2026.12 · M4)
   위쪽 세 칸: 시세트래킹 · 1등뽑기 · 랜드마크 — 현장·출퇴근길에 "호가 적기"에 집중
   · 시세트래킹: 달을 고르고 단지 카드마다 매매·전세(억)와 매물 수를 적음
       - 지난 기록·전월 대비·투자금·전세가율이 바로 계산됨 · 메모 · 네이버 부동산
       - [지난 값 그대로] (카드 하나 / 안 적은 곳 한꺼번에) · 폴더·안 적은 곳만 보기
       - 저장은 PC 시세트래킹과 같은 곳(Tracking) → 구글 동기화로 PC 에 그대로
   · 1등뽑기: 평형 그룹(59·74·84…)을 고르면 가격대 칸(설정 폭)별로 단지가 나뉨
       - 칸마다 🥇 1등 지정·해제 (이번 달), ✔ 픽 켜고 끄기
       - 단지를 누르면 오늘 조사로 매매·전세·매물 수 적기 (PC 와 똑같이 '오늘 날짜 조사'에 들어감)
       - (2026.12) [🏅 5분위 보기]: PC [1등뽑기 › ④ 5분위]에서 정한 ① 매매 · ② 투자 · ③ 최종 1~5위를 보기만 함
   · 랜드마크: 등급(S·A·B)별 목록, 이번 달 매매·전세 호가 적기
   · 단지 추가·빼기, 평형 그룹·등급 바꾸기 같은 정리 작업은 PC 화면에서 (아래 [PC 화면에서 열기])
   금액은 모두 만원으로 저장하고 화면에는 억으로 보여 줌. 휴대폰 화면 상태: apt.m.rec (이 기기)
   ───────────────────────────────────────────────────────── */
(() => {
  const { esc, I } = M;
  const $ = (s, r = document) => r.querySelector(s);
  const toast = (t) => U.toast(t);
  const UK = 'apt.m.rec';
  const YK = 'apt.yard.v1', YSK = 'apt.yardSurveys.v1', YPK = 'apt.yardPicks.v1', YOK = 'apt.yardOpts.v1', YRK = 'apt.yardRank.v1';
  const LK = 'apt.land.v1', LMK = 'apt.landMonths.v1';
  const DEF_GROUPS = [{ k: '59', min: 55, max: 65 }, { k: '74', min: 66, max: 79 }, { k: '84', min: 80, max: 89 }];
  const PAGE = 30;
  let ui = null, el = null, shown = PAGE;

  const thisYm = () => { const t = new Date(); return t.getFullYear() * 100 + t.getMonth() + 1; };
  const today = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  const ymL = (ym) => `${ym % 100}월`;
  const ymLL = (ym) => `${String(Math.floor(ym / 100)).slice(2)}년 ${ym % 100}월`;
  const eok = (v) => (v == null ? '-' : String(+(v / 10000).toFixed(2)));
  const eokIn = (v) => (v == null ? '' : String(+(v / 10000).toFixed(4)));
  const toMan = (t) => { const s = String(t ?? '').trim().replace(/,/g, ''); if (s === '') return null; const n = Number(s); return isNaN(n) || n < 0 ? NaN : Math.round(n * 10000); };
  const toN = (t) => { const s = String(t ?? '').trim(); if (s === '') return null; const n = parseInt(s, 10); return isNaN(n) || n < 0 ? NaN : n; };
  const diff = (v) => (v == null ? '-' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(+(v / 10000).toFixed(2))}억`);
  const dcls = (v) => (v > 0 ? 'up' : v < 0 ? 'dn' : '');
  const nvUrl = (nv) => (nv ? `https://new.land.naver.com/complexes/${encodeURIComponent(nv)}` : '');
  const loadUi = () => { ui = Object.assign({ tab: 'trk', ym: 0, folder: '', empty: 0, grp: '84', lgr: '', ymode: 'pick', kstg: 's' }, Store.get(UK, null) || {}); };
  const saveUi = () => Store.set(UK, ui);
  const warnUnit = (v) => { if (v != null && v > 0 && v < 1000) toast('억 단위로 적었는지 확인하세요. (예: 6억 3천 → 6.3)'); };

  /* ═════════ 공통: 입력칸 ═════════ */
  const inp = (f, val, ph, cls = '') => `<label class="rc-in ${cls}"><span>${ph}</span><input class="m-input num" data-f="${f}" inputmode="decimal" enterkeyhint="next" value="${esc(val)}" placeholder="${f === 'sn' || f === 'rn' || f === 'n' ? '개' : '억'}"></label>`;
  function nextOnEnter(root) {
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !e.target.dataset || !e.target.dataset.f) return;
      e.preventDefault();
      const all = [...root.querySelectorAll('input[data-f]')], i = all.indexOf(e.target);
      if (all[i + 1]) all[i + 1].focus(); else e.target.blur();
    });
  }

  /* ═════════ ① 시세트래킹 ═════════ */
  function trkMonths() { return (Tracking.getMonths() || []).slice().sort((a, b) => b - a); }
  function trkYm() {
    const ms = trkMonths();
    if (ui.ym && ms.includes(ui.ym)) return ui.ym;
    return ms[0] || 0;
  }
  /** 네이버 이름을 처음 받아 온 뒤 한 번 다시 그림 (적는 중이면 그대로 둠) */
  const redrawNm = () => { if (!/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) try { draw(); } catch (e) { console.error(e); } };
  function trkList(ym) {
    let list = Tracking.all().slice();
    if (ui.folder) list = list.filter(it => (it.folders || []).includes(ui.folder));
    if (ui.empty) list = list.filter(it => !(it.quotes && it.quotes[ym] && it.quotes[ym].s != null));
    return list.sort((a, b) => (a.sgg || '').localeCompare(b.sgg || '', 'ko') || (a.dong || '').localeCompare(b.dong || '', 'ko') || a.name.localeCompare(b.name, 'ko') || a.g - b.g);
  }
  const prevYmOf = (it, ym) => Object.keys(it.quotes || {}).map(Number).filter(m => m < ym && it.quotes[m] && (it.quotes[m].s != null || it.quotes[m].r != null)).sort((a, b) => b - a)[0] || null;
  function calcHtml(it, ym) {
    const q = (it.quotes || {})[ym] || {}, pm = prevYmOf(it, ym), p = pm ? it.quotes[pm] : {};
    const sd = q.s != null && p.s != null ? q.s - p.s : null, gap = q.s != null && q.r != null ? q.s - q.r : null, ratio = q.s && q.r != null ? q.r / q.s * 100 : null;
    return `<span>지난 대비 <b class="${dcls(sd)}">${diff(sd)}</b></span><span>투자금 <b>${gap != null ? eok(gap) + '억' : '-'}</b></span><span>전세가율 <b>${ratio != null ? ratio.toFixed(0) + '%' : '-'}</b></span>`;
  }
  function trkCard(it, ym, i) {
    const q = (it.quotes || {})[ym] || {}, pm = prevYmOf(it, ym), p = pm ? it.quotes[pm] : null, done = q.s != null;
    const py = CONFIG.toPyeong(it.g);
    return `<div class="m-card rc-card${done ? ' done' : ''}" data-i="${i}">
      <div class="rc-hd"><button class="rc-nm" data-cx>${esc(Nm.text(it.id, it.name))} <small>${it.g}㎡ · ${py}평</small></button>${done ? '<span class="rc-ok">✓</span>' : ''}</div>
      <div class="m-sub">${esc([it.sgg, it.dong].filter(Boolean).join(' '))}${it.buildYear ? ` · ${it.buildYear}년` : ''}${it.households ? ` · ${(+it.households || it.households).toLocaleString()}세대` : ''}</div>
      <div class="rc-prev">${p ? `${ymLL(pm)} 기록 · 매매 <b>${eok(p.s)}</b> / 전세 <b>${eok(p.r)}</b>${p.sn != null || p.rn != null ? ` <small>(매물 ${p.sn ?? '-'}/${p.rn ?? '-'})</small>` : ''}` : '지난 기록 없음'}
        ${p && !done ? '<button class="rc-same" data-same>지난 값 그대로</button>' : ''}</div>
      <div class="rc-grid">${inp('s', eokIn(q.s), '매매')}${inp('sn', q.sn ?? '', '매물', 'n')}${inp('r', eokIn(q.r), '전세')}${inp('rn', q.rn ?? '', '매물', 'n')}</div>
      <div class="rc-calc" data-calc>${calcHtml(it, ym)}</div>
      <div class="rc-ft"><input class="m-input" data-memo value="${esc(it.memo || '')}" placeholder="메모" enterkeyhint="done">${it.nv ? `<a class="m-btn sm" href="${esc(nvUrl(it.nv))}" target="_blank" rel="noopener">네이버 ${I.ext}</a>` : ''}</div>
    </div>`;
  }
  function drawTrk(box) {
    const items = Tracking.all(), ms = trkMonths(), tm = thisYm();
    Nm.want(items.map(it => it.id), redrawNm);
    if (!items.length) {
      box.innerHTML = `<div class="m-card m-soon"><b>시세트래킹에 담긴 단지가 없어요</b><p class="m-note">단지 검색(홈 위쪽 🔍)이나 지도에서 단지를 열고 [트래킹 담기]를 누르면 여기에 나와요.</p></div>`;
      return;
    }
    const ym = trkYm();
    const folders = [...new Set(items.flatMap(it => it.folders || []))];
    const list = trkList(ym), allN = (ui.folder ? items.filter(it => (it.folders || []).includes(ui.folder)) : items);
    const doneN = allN.filter(it => it.quotes && it.quotes[ym] && it.quotes[ym].s != null).length, pct = allN.length ? Math.round(doneN / allN.length * 100) : 0;
    const fillable = list.filter(it => { const q = (it.quotes || {})[ym]; return !(q && (q.s != null || q.r != null)) && prevYmOf(it, ym); }).length;
    box.innerHTML = `
      ${!ms.includes(tm) ? `<div class="m-card rc-new"><div class="m-grow"><b>${ymL(tm)} 시세 칸이 아직 없어요</b><div class="m-sub">만들면 이번 달 호가를 적을 수 있어요 (PC 에도 같이 생겨요)</div></div><button class="m-btn pri sm" data-newm>${ymL(tm)} 칸 만들기</button></div>` : ''}
      <div class="rc-bar">
        <select class="m-input rc-sel" data-ym aria-label="기록할 달">${ms.map(m => `<option value="${m}"${m === ym ? ' selected' : ''}>${ymLL(m)} 시세</option>`).join('') || '<option>달 없음</option>'}</select>
        <div class="rc-prog"><b>${doneN}</b> / ${allN.length} 입력<i style="width:${pct}%"></i></div></div>
      <div class="m-chips rc-chips"><button class="m-chip${ui.empty ? ' on' : ''}" data-empty>안 적은 곳만</button>${folders.length > 1 ? [['', '전체'], ...folders.map(f => [f, f])].map(([k, n]) => `<button class="m-chip${ui.folder === k ? ' on' : ''}" data-folder="${esc(k)}">${esc(n)}</button>`).join('') : ''}</div>
      ${fillable ? `<button class="m-btn rc-fill" data-fillall>안 적은 ${fillable}곳에 지난 값 그대로 넣기</button>` : ''}
      <div class="rc-list">${list.slice(0, shown).map((it, i) => trkCard(it, ym, i)).join('') || `<p class="m-empty">${ui.empty ? `${ymL(ym)} 호가를 모두 적었어요 👍` : '이 폴더에 단지가 없어요.'}</p>`}</div>
      ${list.length > shown ? `<button class="m-btn rc-more" data-more>더 보기 (${list.length - shown}곳 남음)</button>` : ''}`;
    const cards = box.querySelector('.rc-list');
    box.onclick = (e) => {
      const t = e.target, card = t.closest('.rc-card'), it = card ? list[+card.dataset.i] : null;
      if (t.closest('[data-newm]')) { Tracking.addMonth(tm); ui.ym = tm; saveUi(); return draw(); }
      if (t.closest('[data-empty]')) { ui.empty = ui.empty ? 0 : 1; shown = PAGE; saveUi(); return draw(); }
      const fb = t.closest('[data-folder]'); if (fb) { ui.folder = fb.dataset.folder; shown = PAGE; saveUi(); return draw(); }
      if (t.closest('[data-more]')) { shown += PAGE; return draw(); }
      if (t.closest('[data-fillall]')) return fillAll(list, ym);
      if (!it) return;
      if (t.closest('[data-cx]')) return M.openComplex(M.fromTracking(it));
      if (t.closest('[data-same]')) {
        const pm = prevYmOf(it, ym), p = it.quotes[pm];
        Tracking.setQuote(it.id, ym, { s: p.s ?? null, r: p.r ?? null, sn: p.sn ?? null, rn: p.rn ?? null });
        return draw();
      }
    };
    box.onchange = (e) => {
      const t = e.target;
      if (t.dataset.ym != null) { ui.ym = +t.value; shown = PAGE; saveUi(); return draw(); }
      const card = t.closest('.rc-card'); if (!card) return;
      const it = list[+card.dataset.i];
      if (t.dataset.memo != null) { Tracking.setField(it.id, 'memo', t.value.trim()); return; }
      const f = t.dataset.f; if (!f) return;
      const num = f === 'sn' || f === 'rn', v = num ? toN(t.value) : toMan(t.value);
      const q0 = (it.quotes || {})[ym] || {};
      if (Number.isNaN(v)) { toast(num ? '매물 수는 숫자로 적어 주세요.' : '숫자만 억 단위로 적어 주세요. (예: 9.3)'); t.value = num ? (q0[f] ?? '') : eokIn(q0[f]); return; }
      if (!num) warnUnit(v);
      Tracking.setQuote(it.id, ym, { [f]: v });
      card.querySelector('[data-calc]').innerHTML = calcHtml(it, ym);
      const done = ((it.quotes || {})[ym] || {}).s != null;
      card.classList.toggle('done', done);
      const hd = card.querySelector('.rc-hd'); const ok = hd.querySelector('.rc-ok');
      if (done && !ok) hd.insertAdjacentHTML('beforeend', '<span class="rc-ok">✓</span>'); else if (!done && ok) ok.remove();
      const dn = allN.filter(x => x.quotes && x.quotes[ym] && x.quotes[ym].s != null).length, pr = box.querySelector('.rc-prog');
      if (pr) pr.innerHTML = `<b>${dn}</b> / ${allN.length} 입력<i style="width:${allN.length ? Math.round(dn / allN.length * 100) : 0}%"></i>`;
    };
    nextOnEnter(cards);
  }
  function fillAll(list, ym) {
    const target = list.filter(it => { const q = (it.quotes || {})[ym]; return !(q && (q.s != null || q.r != null)) && prevYmOf(it, ym); });
    if (!target.length) return;
    if (!confirm(`아직 안 적은 ${target.length}곳에 바로 앞 기록 값을 그대로 넣을까요?\n(넣은 뒤에도 칸마다 고칠 수 있어요)`)) return;
    if (Safety.point) Safety.point('휴대폰 기록: 지난 값 한꺼번에 넣기 전');
    target.forEach(it => { const p = it.quotes[prevYmOf(it, ym)]; Tracking.setQuote(it.id, ym, { s: p.s ?? null, r: p.r ?? null, sn: p.sn ?? null, rn: p.rn ?? null }); });
    toast(`${target.length}곳에 지난 값을 넣었어요.`);
    draw();
  }

  /* ═════════ ② 1등뽑기 (PC [1등뽑기] 탭과 같은 저장소를 직접 읽고 씀) ═════════ */
  function yd() {
    const o = Store.get(YOK, {}) || {};
    return { cx: Store.get(YK, {}) || {}, sv: Store.get(YSK, {}) || {}, picks: Store.get(YPK, {}) || {},
      groups: Array.isArray(o.groups) && o.groups.length ? o.groups : DEF_GROUPS, step: +o.step > 0 ? +o.step : 1 };
  }
  const svAsc = (sv) => Object.keys(sv).map(id => ({ id, ...sv[id] })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.t || 0) - (b.t || 0)));
  function valueAt(list, rowId, endIdx) {
    for (let i = endIdx; i >= 0; i--) { const q = list[i].q && list[i].q[rowId]; if (q && (q.s != null || q.r != null)) return { s: q.s ?? null, r: q.r ?? null, n: q.n ?? null, date: list[i].date, i }; }
    return null;
  }
  function ydRows(D, grp) {
    const gr = D.groups.find(g => g.k === grp); if (!gr) return [];
    const list = svAsc(D.sv), out = [];
    for (const cid of Object.keys(D.cx)) {
      const c = D.cx[cid];
      for (const g of c.gs || []) {
        if ((c.hide && c.hide.includes(g)) || g < gr.min || g > gr.max) continue;
        const id = `${cid}#${g}`, v = valueAt(list, id, list.length - 1), p = v ? valueAt(list, id, v.i - 1) : null;
        out.push({ id, cid, c, g, v, p, s: v ? v.s : null, r: v ? v.r : null, pick: !!(c.pick && c.pick[g]) });
      }
    }
    return out;
  }
  /* ── 5분위 보기 (2026.12 · 보기 전용 — 순위 정하기는 PC [1등뽑기 › ④ 5분위]) ──
     ① 매매 1위 = 🥇 1등(apt.yardPicks.v1), 2~5위와 ② 투자 · ③ 최종 = apt.yardRank.v1 */
  const STG5 = [['s', '① 매매'], ['i', '② 투자'], ['f', '③ 최종']];
  const modeSeg = () => `<div class="seg" style="margin:0 0 10px">${[['pick', '🥇 1등 고르기'], ['rank', '🏅 5분위 보기']].map(([k, t]) => `<button data-ymode="${k}" class="${(ui.ymode || 'pick') === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  function drawRank(box, D) {
    const rank = Store.get(YRK, {}) || {}, stg = STG5.some(([k]) => k === ui.kstg) ? ui.kstg : 's', gk = stg === 'f' ? '*' : ui.grp;
    const bandsOf = (ym) => { const m = new Map();
      Object.entries((rank[ym] && rank[ym][stg] && rank[ym][stg][gk]) || {}).forEach(([lo, b]) => { if (b && (b.ids || []).length) m.set(+lo, b.hi); });
      if (stg === 's') Object.entries((D.picks[ym] || {})[gk] || {}).forEach(([lo, p]) => { if (p && p.id && !m.has(+lo)) m.set(+lo, p.hi); });
      return m; };
    const listOf = (ym, lo) => { const rest = ((((rank[ym] || {})[stg] || {})[gk] || {})[lo] || {}).ids || [];
      if (stg !== 's') return rest.slice(0, 5); const f = (((D.picks[ym] || {})[gk] || {})[lo] || {}).id; return [f, ...rest.filter(x => x !== f)].filter(Boolean).slice(0, 5); };
    const months = [...new Set([...Object.keys(rank), ...(stg === 's' ? Object.keys(D.picks) : [])].map(Number))].filter(m => m <= thisYm() && bandsOf(m).size).sort((a, b) => b - a);
    const ym = months[0] || thisYm(), bands = [...bandsOf(ym).entries()].sort((a, b) => b[0] - a[0]);
    const list = svAsc(D.sv), val = (id) => valueAt(list, id, list.length - 1) || {};
    const bl = (lo, hi) => (hi - lo === 10000 ? `${lo / 10000}억대` : `${+(lo / 10000).toFixed(2)}~${+(hi / 10000).toFixed(2)}억`);
    box.innerHTML = modeSeg() + `
      <div class="m-chips rc-chips">${STG5.map(([k, t]) => `<button class="m-chip${k === stg ? ' on' : ''}" data-kstg="${k}">${t}</button>`).join('')}</div>
      ${stg === 'f' ? '' : `<div class="m-chips rc-chips">${D.groups.map(g => `<button class="m-chip${g.k === ui.grp ? ' on' : ''}" data-grp="${esc(g.k)}">${esc(g.k)}㎡</button>`).join('')}</div>`}
      <p class="m-note rc-tip">${bands.length ? `${ymLL(ym)} 순위 · ${stg === 's' ? '매매 호가' : '투자금(매매 − 전세)'} 가격대` : ''} · 순위 정하기는 PC [1등뽑기 › ④ 5분위]</p>
      ${bands.map(([lo, hi]) => `<section class="yd-band"><div class="yd-bh"><b>${bl(lo, hi)}</b><span></span><small>${listOf(ym, lo).length}/5</small></div>${listOf(ym, lo).map((id, k) => {
        const c = D.cx[id.split('#')[0]] || {}, v = val(id), inv = v.s != null && v.r != null ? v.s - v.r : null;
        return `<div class="yd-r${k === 0 ? ' first' : ''}"><span class="yd-tk on" style="pointer-events:none;display:flex;align-items:center;justify-content:center;font-weight:700;padding:0">${k + 1}</span><span class="yd-main"><b>${esc(c.name || '(지운 단지)')}</b> <small>${id.split('#')[1]}㎡</small><span class="m-sub">${esc(c.dong || c.sgg || '')}</span></span>
          <span class="yd-pr"><b>${eok(stg === 's' ? v.s : inv)}</b><small>${stg === 's' ? (v.r != null ? `전 ${eok(v.r)}` : '') : `매 ${eok(v.s)} · 전 ${eok(v.r)}`}</small></span></div>`; }).join('')}</section>`).join('')}
      ${!bands.length ? `<p class="m-empty">아직 정한 ${STG5.find(x => x[0] === stg)[1]} 순위가 없어요.<br>PC [1등뽑기 › ④ 5분위]에서 정하면 동기화돼서 여기에 나와요.</p>` : ''}`;
    box.onclick = (e) => {
      const t = e.target, m = t.closest('[data-ymode]'); if (m) { ui.ymode = m.dataset.ymode; saveUi(); return draw(); }
      const k = t.closest('[data-kstg]'); if (k) { ui.kstg = k.dataset.kstg; saveUi(); return draw(); }
      const g = t.closest('[data-grp]'); if (g) { ui.grp = g.dataset.grp; saveUi(); return draw(); }
    };
  }
  function drawYard(box) {
    const D = yd(), ym = thisYm();
    if (ui.ymode === 'rank' && Object.keys(D.cx).length) { if (!D.groups.some(g => g.k === ui.grp)) ui.grp = D.groups[D.groups.length - 1].k; return drawRank(box, D); }
    if (!Object.keys(D.cx).length) {
      box.innerHTML = `<div class="m-card m-soon"><b>1등뽑기 단지가 없어요</b><p class="m-note">단지 추가와 평형 그룹 설정은 PC [1등뽑기] 탭에서 해 주세요. 추가한 단지는 동기화되면 여기에 나와요.</p><button class="m-btn" data-pc="yard">${I.pc} PC 화면에서 열기</button></div>`;
      return;
    }
    Nm.want(Object.keys(D.cx), redrawNm);
    if (!D.groups.some(g => g.k === ui.grp)) ui.grp = D.groups[D.groups.length - 1].k;
    const st = Math.round(D.step * 10000), lo = (s) => Math.floor(s / st) * st;
    const rows = ydRows(D, ui.grp), pk = (D.picks[ym] || {})[ui.grp] || {};
    const bands = new Map(), none = [];
    rows.forEach(r => { if (r.s != null) { const k = lo(r.s); if (!bands.has(k)) bands.set(k, []); bands.get(k).push(r); } else none.push(r); });
    const los = [...bands.keys()].sort((a, b) => a - b);
    const bl = (k) => (st === 10000 ? `${k / 10000}억대` : `${+(k / 10000).toFixed(2)}~${+((k + st) / 10000).toFixed(2)}억`);
    const lastSv = svAsc(D.sv).pop();
    const row = (r) => {
      const first = pk[lo(r.s)] && pk[lo(r.s)].id === r.id, chg = r.s != null && r.p && r.p.s != null ? r.s - r.p.s : null;
      return `<div class="yd-r${first ? ' first' : ''}${r.pick ? ' pk' : ''}" data-id="${esc(r.id)}">
        <button class="yd-tk${r.pick ? ' on' : ''}" data-pk aria-label="${r.pick ? '픽 끄기' : '픽 켜기'}">${r.pick ? '✔' : '○'}</button>
        <button class="yd-main" data-edit><b>${esc(Nm.text(r.id, r.c.name))}</b> <small>${r.g}㎡</small><span class="m-sub">${esc(r.c.dong || r.c.sgg || '')}${r.v ? ` · ${r.v.date.slice(5).replace('-', '.')}` : ''}</span></button>
        <span class="yd-pr"><b>${eok(r.s)}</b><small>${r.r != null ? `전 ${eok(r.r)}` : ''}${chg ? ` <i class="${dcls(chg)}">${diff(chg)}</i>` : ''}</small></span>
        ${r.s != null ? `<button class="yd-1${first ? ' on' : ''}" data-first aria-label="이 가격대 1등으로">🥇</button>` : ''}</div>`;
    };
    box.innerHTML = modeSeg() + `
      <div class="m-chips rc-chips">${D.groups.map(g => `<button class="m-chip${g.k === ui.grp ? ' on' : ''}" data-grp="${esc(g.k)}">${esc(g.k)}㎡</button>`).join('')}</div>
      <p class="m-note rc-tip">${ymL(ym)} 1등을 칸마다 🥇 로 골라요 · ○ 를 누르면 후보(픽) · 단지 이름을 누르면 오늘 호가 적기<br>최근 조사 ${lastSv ? esc(lastSv.date) : '없음'} · 가격대 폭 ${D.step}억</p>
      ${los.map(k => { const p = pk[k], pn = p ? (D.cx[p.id.split('#')[0]] || {}).name || p.name || '' : '';
        return `<section class="yd-band"><div class="yd-bh"><b>${bl(k)}</b><span>${p ? `🥇 ${esc(pn)}` : '<em>1등 미정</em>'}</span><small>${bands.get(k).length}곳</small></div>${bands.get(k).sort((a, b) => a.s - b.s).map(row).join('')}</section>`; }).join('')}
      ${none.length ? `<section class="yd-band"><div class="yd-bh"><b>아직 호가 없음</b><small>${none.length}곳</small></div>${none.map(row).join('')}</section>` : ''}
      ${!rows.length ? `<p class="m-empty">${esc(ui.grp)}㎡ 그룹에 단지가 없어요.</p>` : ''}`;
    box.onclick = (e) => {
      const t = e.target, gb = t.closest('[data-grp]');
      const ymd = t.closest('[data-ymode]'); if (ymd) { ui.ymode = ymd.dataset.ymode; saveUi(); return draw(); }
      if (gb) { ui.grp = gb.dataset.grp; saveUi(); return draw(); }
      const rEl = t.closest('.yd-r'); if (!rEl) return;
      const r = rows.find(x => x.id === rEl.dataset.id); if (!r) return;
      if (t.closest('[data-pk]')) {
        const cx = Store.get(YK, {}) || {}, c = cx[r.cid]; if (!c) return;
        c.pick = c.pick || {}; if (c.pick[r.g]) delete c.pick[r.g]; else c.pick[r.g] = 1; if (!Object.keys(c.pick).length) delete c.pick;
        Store.set(YK, cx); return draw();
      }
      if (t.closest('[data-first]')) {
        const picks = Store.get(YPK, {}) || {}, k = lo(r.s), g = ((picks[ym] = picks[ym] || {})[ui.grp] = picks[ym][ui.grp] || {});
        if (g[k] && g[k].id === r.id) delete g[k];
        else {
          g[k] = { id: r.id, hi: k + st, name: r.c.name };
          if (!r.pick) { const cx = Store.get(YK, {}) || {}, c = cx[r.cid]; if (c) { c.pick = c.pick || {}; c.pick[r.g] = 1; Store.set(YK, cx); } }
        }
        if (!Object.keys(g).length) delete picks[ym][ui.grp];
        if (!Object.keys(picks[ym]).length) delete picks[ym];
        Store.set(YPK, picks); return draw();
      }
      if (t.closest('[data-edit]')) return ydEdit(r);
    };
  }
  /** 오늘 조사 회차에 매매·전세·매물 수 적기 (PC 1등뽑기와 같은 방식: 같은 날 조사가 있으면 거기에, 없으면 새로 만듦) */
  function ydEdit(r) {
    const sv = Store.get(YSK, {}) || {}, d = today(), list = svAsc(sv), cur = list.slice().reverse().find(x => x.date === d);
    const q = cur && cur.q && cur.q[r.id] || {};
    const body = M.sheet(`<div class="cx-head"><div class="m-grow"><div class="cx-name">${esc(Nm.text(r.id, r.c.name))} <small style="font-weight:400">${r.g}㎡ · ${CONFIG.toPyeong(r.g)}평</small></div>
        <div class="m-sub">오늘(${d.slice(5).replace('-', '.')}) 조사로 적어요${r.v && r.v.date !== d ? ` · 최근 ${r.v.date.slice(5).replace('-', '.')} 매매 ${eok(r.v.s)} / 전세 ${eok(r.v.r)}` : ''}</div></div>
        <button class="m-icon" data-x aria-label="닫기">${I.close}</button></div>
      <div class="rc-grid three" style="margin-top:14px">${inp('s', eokIn(q.s), '매매')}${inp('r', eokIn(q.r), '전세')}${inp('n', q.n ?? '', '매물 수', 'n')}</div>
      <div class="m-row" style="margin-top:14px"><button class="m-btn" data-cx>단지 상세</button>${r.c.nv ? `<a class="m-btn" href="${esc(nvUrl(r.c.nv))}" target="_blank" rel="noopener">네이버 ${I.ext}</a>` : ''}<button class="m-btn pri" data-ok>저장</button></div>`);
    nextOnEnter(body);
    setTimeout(() => { const f = body.querySelector('input[data-f="s"]'); if (f) f.focus(); }, 80);
    body.addEventListener('click', (e) => {
      if (e.target.closest('[data-cx]')) { const p = Kit.parseId(r.id); return M.openComplex({ code: p.code, key: p.key, name: r.c.name, sido: r.c.sido, sgg: r.c.sgg, dong: r.c.dong, jibun: r.c.jibun, g: r.g, nv: r.c.nv }); }
      if (!e.target.closest('[data-ok]')) return;
      const val = {}; let bad = false;
      body.querySelectorAll('input[data-f]').forEach(i => { const f = i.dataset.f, v = f === 'n' ? toN(i.value) : toMan(i.value); if (Number.isNaN(v)) bad = true; val[f] = v; });
      if (bad) return toast('숫자만 적어 주세요. 가격은 억 단위 (예: 9.3)');
      warnUnit(val.s); warnUnit(val.r);
      const S = Store.get(YSK, {}) || {};
      let sid = Object.keys(S).filter(k => S[k].date === d).sort((a, b) => (S[b].t || 0) - (S[a].t || 0))[0];
      if (!sid) { if (val.s == null && val.r == null && val.n == null) return M.close(); sid = 's' + Date.now().toString(36); S[sid] = { date: d, memo: '', auto: true, t: Date.now(), q: {} }; }
      const qq = Object.assign({}, (S[sid].q = S[sid].q || {})[r.id] || {});
      ['s', 'r', 'n'].forEach(f => { if (val[f] == null) delete qq[f]; else qq[f] = val[f]; });
      if (Object.keys(qq).length) S[sid].q[r.id] = qq; else delete S[sid].q[r.id];
      Store.set(YSK, S); M.close(); toast('적었어요.'); draw();
    });
  }

  /* ═════════ ③ 랜드마크 ═════════ */
  function landSet(id, ym, patch) {
    const map = Store.get(LK, {}) || {}, l = map[id]; if (!l) return;
    let months = Store.get(LMK, []) || [];
    if (!months.includes(ym)) { months.push(ym); months.sort((a, b) => b - a); }
    const q = ((l.quotes = l.quotes || {})[ym] = l.quotes[ym] || {});
    for (const f of ['s', 'r']) if (f in patch) { if (patch[f] == null) delete q[f]; else q[f] = patch[f]; }
    l.qt = l.qt || {};
    if (Object.keys(q).length) l.qt[ym] = today(); else { delete l.quotes[ym]; delete l.qt[ym]; }
    Store.set(LK, map); Store.set(LMK, months);
  }
  function drawLand(box) {
    const map = Store.get(LK, {}) || {}, ym = thisYm(), G = CONFIG.GRADES || [];
    const rank = (k) => { const i = G.findIndex(g => g.k === k); return i < 0 ? 99 : i; };
    const ids = Object.keys(map);
    if (!ids.length) {
      box.innerHTML = `<div class="m-card m-soon"><b>랜드마크 단지가 없어요</b><p class="m-note">랜드마크 고르기와 등급 매기기는 PC [랜드마크] 탭에서 해 주세요.</p><button class="m-btn" data-pc="land">${I.pc} PC 화면에서 열기</button></div>`;
      return;
    }
    Nm.want(ids, redrawNm);
    const list = ids.map(id => ({ id, ...Kit.parseId(id), ...map[id] })).filter(l => !ui.lgr || l.grade === ui.lgr)
      .sort((a, b) => rank(a.grade) - rank(b.grade) || (a.sgg || '').localeCompare(b.sgg || '', 'ko') || a.name.localeCompare(b.name, 'ko'));
    const gb = (k) => G.find(g => g.k === k) || { k, name: k || '등급 없음', color: '#888' };
    let lastG = null;
    const lbp = typeof LandBase !== 'undefined' ? LandBase.pending() : null;     // 주인이 기본 랜드마크를 새로 올렸을 때 (js/landbase.js)
    box.innerHTML = `${lbp ? `<div class="m-card" style="margin:8px 0"><b>🆕 새 기본 랜드마크가 있어요</b><p class="m-note" style="margin:4px 0">${esc(lbp.asOf)} · 새 단지 ${lbp.add.length}곳${lbp.up.length ? ` · 등급 바뀜 ${lbp.up.length}곳` : ''} — 직접 고친 등급·뺀 단지·적은 호가는 그대로예요.</p><div class="m-row" style="gap:8px"><button class="m-btn pri" data-lb="go">반영하기</button><button class="m-btn" data-lb="later">나중에</button></div></div>` : ''}
      <div class="m-chips rc-chips">${[['', '전체'], ...G.map(g => [g.k, g.name])].map(([k, n]) => `<button class="m-chip${ui.lgr === k ? ' on' : ''}" data-lgr="${esc(k)}">${esc(n)}</button>`).join('')}</div>
      <p class="m-note rc-tip">${ymL(ym)} 매매·전세 호가를 적어요. 비워 두면 지난 기록이 그대로 쓰여요.</p>
      <div class="rc-list">${list.map((l, i) => {
        const g = gb(l.grade), q = (l.quotes || {})[ym] || {}, last = Kit.quote(l), head = l.grade !== lastG ? (lastG = l.grade, `<div class="ld-gh" style="--gc:${esc(g.color)}">${esc(g.name)}</div>`) : '';
        const prev = last && last.ym !== ym ? last : last && last.p ? { ...last.p, ym: last.p.ym } : null;
        return `${head}<div class="m-card rc-card ld${q.s != null ? ' done' : ''}" data-i="${i}" style="--gc:${esc(g.color)}">
          <div class="rc-hd"><button class="rc-nm" data-cx><i class="ld-dot"></i>${esc(Nm.text(l.id, l.name))} <small>${l.g}㎡ · ${CONFIG.toPyeong(l.g)}평</small></button></div>
          <div class="m-sub">${esc([l.sgg, l.dong].filter(Boolean).join(' '))}${prev ? ` · ${ymLL(prev.ym)} 매매 ${eok(prev.s)} / 전세 ${eok(prev.r)}` : ''}</div>
          <div class="rc-grid two">${inp('s', eokIn(q.s), '매매')}${inp('r', eokIn(q.r), '전세')}</div></div>`;
      }).join('') || '<p class="m-empty">이 등급의 랜드마크가 없어요.</p>'}</div>`;
    box.onclick = (e) => {
      const lb = e.target.closest('[data-lb]');
      if (lb) { if (lb.dataset.lb === 'go') { const n = LandBase.apply(); U.toast(`기본 랜드마크를 반영했어요 (${n}곳)`); } else LandBase.later(); drawLand(box); return; }
      const t = e.target, g = t.closest('[data-lgr]');
      if (g) { ui.lgr = g.dataset.lgr; saveUi(); return draw(); }
      const card = t.closest('.rc-card'); if (!card) return;
      const l = list[+card.dataset.i];
      if (t.closest('[data-cx]')) return M.openComplex({ code: l.code, key: l.key, name: l.name, sido: l.sido, sgg: l.sgg, dong: l.dong, jibun: l.jibun, g: l.g, nv: l.nv });
    };
    box.onchange = (e) => {
      const t = e.target, f = t.dataset.f, card = t.closest('.rc-card'); if (!f || !card) return;
      const l = list[+card.dataset.i], v = toMan(t.value);
      if (Number.isNaN(v)) { toast('숫자만 억 단위로 적어 주세요. (예: 15.5)'); t.value = eokIn(((l.quotes || {})[ym] || {})[f]); return; }
      warnUnit(v); landSet(l.id, ym, { [f]: v });
      const now = ((Store.get(LK, {})[l.id] || {}).quotes || {})[ym] || {};
      card.classList.toggle('done', now.s != null);
    };
    nextOnEnter(box);
  }

  /* ═════════ 화면 ═════════ */
  const TABS = [['trk', '시세트래킹'], ['yard', '1등뽑기'], ['land', '랜드마크']];
  function draw() {
    if (!el) return;
    const body = $('#rcBody', el); if (!body) return;
    el.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
    body.onclick = body.onchange = null;
    const fresh = body.cloneNode(false); body.replaceWith(fresh);          // 칸마다 붙은 이벤트를 깨끗이 (keydown 포함)
    try { (ui.tab === 'yard' ? drawYard : ui.tab === 'land' ? drawLand : drawTrk)(fresh); } catch (e) { console.error(e); fresh.innerHTML = `<div class="m-card m-soon"><b>기록을 그리지 못했어요</b><span class="m-sub">${esc(e.message || e)}</span></div>`; }
    fresh.addEventListener('click', (e) => { const b = e.target.closest('[data-pc]'); if (b) M.toPc(b.dataset.pc); });
  }
  M.register('record', {
    mount(host) {
      loadUi(); el = host; shown = PAGE;
      host.innerHTML = `<div class="m-top"><h1>기록</h1><button class="m-icon" data-topc aria-label="PC 화면에서 열기">${I.pc}</button></div>
        <div class="rc-wrap"><div class="seg rc-seg">${TABS.map(([k, n]) => `<button data-tab="${k}">${n}</button>`).join('')}</div><div id="rcBody"></div></div>`;
      host.querySelector('.rc-seg').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; ui.tab = b.dataset.tab; shown = PAGE; saveUi(); draw(); document.getElementById('mView').scrollTop = 0; });
      host.querySelector('[data-topc]').onclick = () => M.toPc(ui.tab === 'yard' ? 'yard' : ui.tab === 'land' ? 'land' : 'tracking');
      draw();
    },
    leave() { el = null; },
  });
})();
