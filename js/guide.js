/* ─────────────────────────────────────────────────────────
   guide.js — [가이드·설정] 탭
   글자 크기 · 정기 점검 · 점검(자료가 잘 들어오는지) · 단지 별칭 관리 · 호가 수정 이력
   ───────────────────────────────────────────────────────── */
const Guide = (() => {
  const $ = (id) => document.getElementById(id);

  /* ── 글자 크기 ── */
  function applyFont() { document.documentElement.style.setProperty('--zoom', Store.get('apt.font', '1')); }

  /* ── 점검: 위쪽 수집 상태 단추(js/health.js)와 같은 목록 + 이 기기에 관한 세 줄 ── */
  async function health() {
    if (typeof Health === 'undefined') return;
    const box = $('hcTable'); if (!box.innerHTML) box.innerHTML = '<tbody><tr><td class="hint">확인 중…</td></tr></tbody>';
    const items = await Health.recheck(), regs = await Data.regions();
    const use = Store.usage(), bytes = use.bytes, recs = Tracking.allRecords(), bk = Store.get('apt.lastBackup', 0), bd = bk ? Math.floor((Date.now() - bk) / 864e5) : null;
    const mine = [
      [CONFIG.KAKAO_JS_KEY ? 'ok' : 'warn', '카카오 지도 키', CONFIG.KAKAO_JS_KEY ? '설정됨 (지도가 안 보이면 카카오디벨로퍼스의 사이트 도메인 등록을 확인)' : 'js/config.js 에 KAKAO_JS_KEY 가 비어 있습니다.'],
      [!use.big && bytes > 4e6 ? 'warn' : 'ok', '내 기록', `시세트래킹 ${Tracking.all().length}개 · 전수조사 기록 ${recs.filter(x => !x.tracked).length}개 · 기록한 달 ${Tracking.getMonths().length}개 · 저장 공간 ${(bytes / 1048576).toFixed(2)}MB 사용 · ${use.big ? '큰 저장소(IndexedDB) 사용 중 — 용량 걱정 없이 쓸 수 있습니다' : '예전 저장소 사용 중 (한도 약 5MB)'} · 실거래 지역 ${regs.length}곳`],
      [bd == null || bd > 14 ? 'warn' : 'ok', '마지막 백업', bd == null ? '아직 백업한 적이 없습니다. 이 탭의 [백업·옮기기]에서 백업 파일을 받아 두세요.' : `${bd}일 전`]];
    const bad = items.filter(x => x.lv === 'bad').length, warn = items.filter(x => x.lv === 'warn').length, li = (t, a) => (a.length ? `<div class="hcm"><b>${t}</b> ${a.map(U.esc).join('<br>')}</div>` : '');
    const tr = (ic, n, sub, t) => `<tr><td class="c">${ic}</td><td class="n"><b>${n}</b>${sub ? `<small>${sub}</small>` : ''}</td><td class="t">${t}</td></tr>`;
    box.innerHTML = `<thead><tr><th class="c">상태</th><th>항목</th><th>내용</th></tr></thead><tbody>
      <tr class="g"><td colspan="3">자동 수집 — ${bad ? `문제 ${bad}개` : ''}${bad && warn ? ' · ' : ''}${warn ? `확인 필요 ${warn}개` : ''}${bad || warn ? '' : '모두 정상'}</td></tr>` +
      Health.sorted(items).map(x => tr(Health.ICON[x.lv], U.esc(x.name), U.esc(x.every), U.esc(x.sum) + li('문제', x.issues) + li('이렇게 하세요', x.fix) + li('참고', x.notes.slice(0, 3)))).join('') +
      '<tr class="g"><td colspan="3">이 기기</td></tr>' + mine.map(([lv, n, t]) => tr(Health.ICON[lv], n, '', t)).join('') + '</tbody>';
  }

  /* ── 정기 점검: K-apt 세대수 엑셀 갱신 · 브이월드 키 · KB (자료 저장소의 data/reminders_status.json + kapt_file_status.json) ── */
  const KAPT_DL = 'https://www.k-apt.go.kr/web/board/webReference/boardView.do?seq=20&boardSecret=0&boardType=03&pageNo=1&keyword=&board_pwd=&scodeT=04';
  const KAPT_INFO = 'https://www.data.go.kr/data/15073269/fileData.do';
  const dataRepo = () => CONFIG.DATA_REPO || 'AscenAscen/apt-data';
  const dayDiff = (s) => { const d = s ? new Date(String(s).slice(0, 10) + 'T00:00:00') : null; return d && !isNaN(d) ? Math.floor((Date.now() - d.getTime()) / 864e5) : null; };
  /** 엑셀 자료 날짜: 상태 파일의 fileDate → 파일 이름 앞 8자리 → 변환한 날 */
  function kaptDate(kf) {
    if (!kf) return null;
    if (kf.fileDate) return kf.fileDate;
    const m = /(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})/.exec(kf.file || '');
    return m ? `${m[1]}-${m[2]}-${m[3]}` : String(kf.updated || '').slice(0, 10) || null;
  }
  /** 다음 분기 알림일 (1·4·7·10월 1일) */
  function nextQuarter() {
    const n = new Date(); for (let i = 1; i <= 12; i++) { const d = new Date(n.getFullYear(), n.getMonth() + i, 1); if ([0, 3, 6, 9].includes(d.getMonth())) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; }
    return '';
  }
  async function maintInfo() {
    const [rs, kf] = await Promise.all([Data.json('reminders_status.json', null).catch(() => null), Data.kaptFile().catch(() => null)]);
    const kd = kaptDate(kf) || rs?.kapt?.fileDate, age = dayDiff(kd);
    const vexp = rs?.vworld?.expires || '2027-05-19', vleft = vexp ? -dayDiff(vexp) : null;
    return { rs, kf, kd, age, kaptDue: age == null || age >= 90, vexp, vleft, vDue: vleft != null && vleft <= 30 };
  }
  async function maint() {
    const el = $('maintBody'); if (!el) return;
    const i = await maintInfo(), k = i.rs?.kapt || {}, kf = i.kf || {}, repo = dataRepo();
    const btn = (href, text, main = false) => `<a class="btn" href="${href}" target="_blank" rel="noopener" style="display:inline-block;margin:2px 6px 2px 0;padding:6px 12px;border-radius:8px;border:1px solid ${main ? 'var(--accent)' : 'var(--line)'};background:${main ? 'var(--accent)' : 'var(--panel2)'};color:${main ? 'var(--on-accent)' : 'var(--text)'};font-weight:${main ? 700 : 400}">${text}</a>`;
    const kb = i.rs?.kb;
    el.innerHTML = `
      <div class="card" style="margin:6px 0 10px;border-color:${i.kaptDue ? '#ff5d5d' : 'var(--line)'}">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between">
          <b style="font-size:15px">📦 K-apt 세대수 엑셀 갱신</b>
          <span style="font-weight:700;color:${i.kaptDue ? '#ff5d5d' : '#3ecf8e'}">${i.kaptDue ? '🔴 갱신할 때예요' : '🟢 최신'}</span>
        </div>
        <div class="hint" style="margin:6px 0;line-height:1.7">
          지금 엑셀: <b>${U.esc(kf.file || '없음')}</b>${i.kd ? ` · 자료 날짜 ${U.esc(i.kd)} (<b>${i.age}일 전</b>)` : ''}${kf.matched ? ` · 세대수 연결 ${kf.matched.toLocaleString()}단지` : ''}${kf.source === 'release' ? ' · Releases 에서 받음' : ''}<br>
          ${k.newSince != null ? `그 뒤로 입주한 100세대 이상 단지: <b>${k.newSince}곳</b> (${(k.newSinceHh || 0).toLocaleString()}세대) — 0곳에 가까우면 이번엔 건너뛰어도 괜찮아요<br>` : ''}
          다음 텔레그램 알림: <b>${U.esc(k.nextReminder || nextQuarter())}</b> (1·4·7·10월 1일 아침 · 최근 60일 안에 올렸으면 건너뜀)
        </div>
        <div>
          ${btn(k.download || KAPT_DL, '① 엑셀 받기 (K-apt 자료실)', true)}
          ${btn(k.upload || `https://github.com/${repo}/releases/new`, '② Releases 에 올리기')}
          ${btn(k.actions || `https://github.com/${repo}/actions/workflows/kapt.yml`, '③ 변환 결과 보기')}
        </div>
        <details style="margin-top:8px" ${i.kaptDue ? 'open' : ''}><summary><b>순서 보기</b></summary>
          <ol style="line-height:1.8;margin:6px 0 0 18px">
            <li><b>①</b>을 눌러 K-apt 자료실에서 <b>단지 기본정보(공동주택 단지 면적 정보)</b> 엑셀(xlsx)을 받아요. <span class="hint">(주소가 바뀌었으면 <a href="${k.info || KAPT_INFO}" target="_blank" rel="noopener">공공데이터포털 소개 페이지</a>에서 찾기)</span></li>
            <li><b>②</b>를 누르면 GitHub 의 새 Release 화면이 열려요.
              <ul style="margin:2px 0 0 16px">
                <li><b>Choose a tag</b> 칸에 날짜 이름을 써요 (예: <code>kapt-${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}</code>) → <b>Create new tag</b></li>
                <li>아래 <b>Attach binaries</b> 칸에 받은 엑셀을 끌어다 놓아요 (파일 이름은 바꾸지 않아도 돼요)</li>
                <li>맨 아래 초록 <b>Publish release</b></li>
              </ul></li>
            <li>5분쯤 뒤 <b>③</b>에서 맨 위 실행이 초록 ✅ 이면 끝 — 이 칸의 "자료 날짜"가 새 날짜로 바뀌어요 (사이트 반영은 최대 2시간).</li>
          </ol>
          <div class="hint" style="margin-top:4px">💾 엑셀을 저장소 폴더(kapt)가 아니라 Releases 에 올리면 저장소 크기가 늘지 않아요. 세대수는 거의 안 바뀌어서 6개월에 한 번이면 충분해요.</div>
        </details>
      </div>
      <table style="width:100%;white-space:normal"><tbody>
        <tr><td class="l" style="width:170px"><b>🗺 브이월드 지도 키</b></td><td class="l">만료 ${U.esc(i.vexp)} · ${i.vleft != null ? (i.vleft > 0 ? `<b style="color:${i.vDue ? '#ff5d5d' : 'inherit'}">${i.vleft}일 남음</b>` : '<b style="color:#ff5d5d">만료됨</b>') : '-'} — 만료 30·7·1일 전에 텔레그램으로 알려요. 연장한 뒤에는 자료 저장소의 <code>config/reminders.json</code> 날짜를 바꿔 주세요. ${btn(i.rs?.vworld?.url || 'https://www.vworld.kr/dev/v4dv_2ddataguide2_s001.do', '브이월드 열기')}</td></tr>
        <tr><td class="l"><b>📈 KB 주간 json</b></td><td class="l">${kb?.last ? `마지막 ${U.esc(kb.last)} 주 (${kb.ageDays}일 전)${kb.due ? ' — <b style="color:#ff5d5d">올릴 때예요</b>' : ''}` : '아직 정보 없음'} — 30일 넘게 안 올리면 한 달에 한 번 텔레그램으로 알려요.</td></tr>
      </tbody></table>
      ${i.rs ? `<div class="hint" style="margin-top:6px">마지막 점검 ${U.esc(i.rs.at || '')} (매일 아침 8시 41분 자동)</div>` : '<div class="hint" style="margin-top:6px">아직 정기 점검이 한 번도 돌지 않았어요 — 자료 저장소 Actions 의 「정기 점검 알림」이 처음 돌면 채워져요.</div>'}`;
  }
  /** 위쪽 탭의 [가이드·설정]에 빨간 점 (K-apt 갱신 · 브이월드 키 30일 이내) — 접속하고 조금 뒤 한 번만 확인 */
  async function tabDot() {
    if (typeof Access !== 'undefined' && !Access.isOwner()) return;     // 정기 점검 빨간 점은 주인만
    try {
      const i = await maintInfo(), b = document.querySelector('[data-tab="guide"]');
      if (!b || b.querySelector('.tabdot')) return;
      if (i.kaptDue || i.vDue) b.insertAdjacentHTML('beforeend', `<span class="tabdot" title="정기 점검: ${i.kaptDue ? 'K-apt 엑셀 갱신' : ''}${i.kaptDue && i.vDue ? ' · ' : ''}${i.vDue ? '브이월드 키 연장' : ''}" style="color:#ff5d5d;margin-left:4px;font-size:10px;vertical-align:top">●</span>`);
    } catch (e) { /* 점검 정보가 없으면 조용히 넘어감 */ }
  }

  /* ── 별칭 · 수정 이력 ── */
  async function aliasTable() {
    const regs = await Kit.regions(), list = Alias.all();
    $('alTable').innerHTML = '<thead><tr><th class="l">지역</th><th class="l">단지</th><th class="l">별칭</th><th class="c">관리</th></tr></thead><tbody>' +
      (list.length ? list.map((a, i) => { const p = Data.parseKey(a.key); return `<tr><td class="l">${U.esc(regs.get(a.code)?.[2] || a.code)} ${U.esc(p.dong)}</td><td class="l">${U.esc(p.name)}</td><td class="l">${U.esc(a.a)}</td><td class="c"><button class="mini" data-edit="${i}">고치기</button></td></tr>`; }).join('')
        : '<tr><td colspan="4" style="color:var(--sub);padding:16px">등록한 별칭이 없습니다.</td></tr>') + '</tbody>';
    $('alTable').onclick = (e) => { const i = e.target.dataset.edit; if (i == null) return; const a = list[+i]; if (Alias.ask(a.code, a.key, Data.parseKey(a.key).name)) aliasTable(); };
  }
  function logTable() {
    const log = QLog.all();
    $('logTable').innerHTML = '<thead><tr><th class="c">고친 때</th><th class="l">단지</th><th>기록 달</th><th>항목</th><th>전</th><th>후</th></tr></thead><tbody>' +
      (log.length ? log.map(x => { if (x.bulk) return `<tr><td class="c">${U.esc(x.t)}</td><td class="l" colspan="5">한꺼번에 ${x.bulk}칸이 바뀜 (백업 불러오기 등)</td></tr>`;
        const p = Kit.parseId(x.id), money = x.f === 's' || x.f === 'r', show = (v) => (v == null ? '<small>지움</small>' : money ? Kit.eok(v) : v);
        return `<tr><td class="c">${U.esc(x.t)}</td><td class="l">${U.esc(p.dong)} ${U.esc(p.name)} ${p.g}㎡</td><td>${Kit.ymText(x.ym)}</td><td>${QLog.NAMES[x.f] || x.f}</td><td>${show(x.a)}</td><td><b>${show(x.b)}</b></td></tr>`; }).join('')
        : '<tr><td colspan="6" style="color:var(--sub);padding:16px">고친 기록이 없습니다.</td></tr>') + '</tbody>';
  }

  /* ── 월간 리포트 ── */
  /* (월간 리포트는 2026.12 메뉴 개편으로 없앰 — 원페이지 탭이 월간 보고서를 맡음) */

  let colP = null;              // 수집 버튼 파일(js/collector.js)을 한 번만 받기 (2026.12 월간 리포트를 지울 때 같이 지워졌던 줄 복구)
  /** 수집 버튼 내용: ① Firebase(shared/collector — 주인·명단만 받음) → ② 아직 옮기기 전이면 사이트의 js/collector.js */
  function loadCollector() {
    if (window.ATLAS_COLLECTOR) return Promise.resolve(window.ATLAS_COLLECTOR);
    if (!colP) colP = (async () => {
      try { const c = typeof Access !== 'undefined' ? await Access.collector() : null; if (c) return (window.ATLAS_COLLECTOR = c); } catch (e) { /* 아래 파일로 */ }
      return loadCollectorFile();
    })().catch((e) => { colP = null; throw e; });
    return colP;
  }
  function loadCollectorFile() {
    return new Promise((res, rej) => {
      const sc = document.createElement('script'); sc.src = 'js/collector.js?t=' + Math.floor(Date.now() / 6e5);   // 10분마다 새로 확인
      sc.onload = () => (window.ATLAS_COLLECTOR ? res(window.ATLAS_COLLECTOR) : rej(new Error('collector.js 내용이 비어 있어요')));
      sc.onerror = () => rej(new Error('수집 버튼을 받지 못했어요. Google 로그인했는지 확인해 주세요. (주인: 👥 다른 사용자 · 권한 → 📦 수집 버튼 파일을 올렸는지 확인)'));
      document.head.appendChild(sc);
    });
  }
  function colCss() {
    if (document.getElementById('colCss')) return;
    const st = document.createElement('style'); st.id = 'colCss';
    st.textContent = `#atlas-collector{scroll-margin-top:150px}
#atlas-collector .colwrap{display:flex;flex-wrap:wrap;gap:14px 24px;align-items:flex-start;margin:6px 0 10px}
#atlas-collector .colbtnbox{flex:0 0 auto;min-width:220px}
#atlas-collector .colbm{display:inline-flex;align-items:center;gap:6px;padding:10px 18px;border-radius:999px;background:linear-gradient(180deg,#facc15,#eab308);color:#1f1300!important;font-weight:800;font-size:15px;text-decoration:none;box-shadow:0 2px 10px rgba(234,179,8,.35);cursor:grab}
#atlas-collector .colbm::before{content:'🧲'}
#atlas-collector .colbm.off{opacity:.45;pointer-events:none}
#atlas-collector .colsteps{flex:1 1 320px;font-size:13px;line-height:1.6}
#atlas-collector .colsteps ol{margin:4px 0 0;padding-left:20px}
#atlas-collector table.coltbl{border-collapse:collapse;font-size:12.5px;width:100%;margin:4px 0 8px}
#atlas-collector .coltbl th,#atlas-collector .coltbl td{border:1px solid var(--line,#30363d);padding:5px 8px;text-align:left;vertical-align:top}
#atlas-collector .colnotes{font-size:12.5px;line-height:1.6}
#atlas-collector .colnotes ul{margin:4px 0;padding-left:20px}
#atlas-collector.flash{outline:2px solid #eab308;outline-offset:3px;transition:outline-color 1.5s}`;
    document.head.appendChild(st);
  }
  function collectorPanel() {
    colCss();
    const bm = $('colBm'); if (!bm) return;
    bm.classList.add('off'); $('colVer').textContent = '불러오는 중…';
    loadCollector().then(c => {
      const url = 'javascript:' + encodeURIComponent(c.src);
      bm.href = url; bm.textContent = `아틀라스 수집 v${c.ver}`; bm.classList.remove('off');
      $('colVer').textContent = `최신 v${c.ver} · ${c.date}`;
      $('colNotes').innerHTML = (c.notes || []).map(([v, t]) => `<li><b>${U.esc(v)}</b>: ${U.esc(t)}</li>`).join('');
      $('colCopy').onclick = async () => {
        try { await navigator.clipboard.writeText(url); $('colMsg').innerHTML = '복사했어요. 즐겨찾기 줄에서 오른쪽 클릭 → <b>페이지 추가</b> → 이름 "아틀라스 수집", URL 칸에 붙여넣기 하세요.'; }
        catch (e) { prompt('Ctrl+C로 복사하세요', url); }
      };
    }).catch(e => { $('colVer').textContent = ''; $('colMsg').textContent = e.message; });
  }
  /** 다른 탭의 "아틀라스 수집 버튼" 링크 → 가이드·설정 탭의 이 카드로 */
  function goCollector() {
    if (typeof App !== 'undefined' && App.showTab) App.showTab('guide');
    setTimeout(() => { const el = $('atlas-collector'); if (!el) return; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); }, 120);
  }

  function init() {
    applyFont();
    setTimeout(tabDot, 4000);
    if (typeof Access !== 'undefined') Access.onChange(() => { const g = $('tab-guide'); if (g && !g.hidden) open(); if (!Access.isOwner()) { const d = document.querySelector('[data-tab="guide"] .tabdot'); if (d) d.remove(); } });                        // 접속 4초 뒤 정기 점검 확인 → 필요하면 탭에 빨간 점
    $('colBm').addEventListener('click', (e) => { e.preventDefault(); $('colMsg').innerHTML = '누르는 게 아니라, <b>누른 채로 즐겨찾기 줄까지 끌어다 놓는</b> 버튼이에요.'; });
    document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href="#atlas-collector"]'); if (a) { e.preventDefault(); goCollector(); } });
    $('fontSel').value = Store.get('apt.font', '1');
    $('fontSel').onchange = () => { Store.set('apt.font', $('fontSel').value); applyFont(); };
    $('btnHealth').onclick = () => health().then(() => U.toast('다시 확인했습니다.'));
    $('btnLogClear').onclick = () => { if (confirm('호가 수정 이력을 모두 지울까요? (적어 둔 호가는 그대로입니다)')) { QLog.clear(); logTable(); } };
  }
  function open() {
    const own = typeof Access === 'undefined' || Access.isOwner(), col = typeof Access === 'undefined' || Access.canCollect();
    if (own) { maint(); health(); }                   // 정기 점검·수집 상태는 주인만 (js/access.js)
    if (col) collectorPanel();                        // 수집 버튼은 주인 + 명단만
    aliasTable(); logTable();
  }
  return { init, open, applyFont, goCollector, collector: loadCollector };   // collector: 수집 도우미(크롬 확장)에 최신 수집 버튼을 넘길 때 (js/extlink.js)
})();
