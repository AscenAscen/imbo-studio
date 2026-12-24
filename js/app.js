/* ─────────────────────────────────────────────────────────
   app.js — 시작, 탭 전환, 지도 창, 데이터 상태 표시
   ───────────────────────────────────────────────────────── */
const App = (() => {
  const $ = (id) => document.getElementById(id);

  /* 큰 자료를 받는 탭은 처음 열 때 준비합니다 (공급 2MB · 인구이동 0.5MB 를 접속할 때마다 받지 않도록) */
  const LAZY = {
    supply: () => { if (typeof Supply !== 'undefined') Supply.init(); },
    migration: () => { if (typeof Migration !== 'undefined') Migration.init(); },
  };
  const lazyDone = new Set();
  function lazyOpen(name) {
    if (!LAZY[name] || lazyDone.has(name)) return;
    lazyDone.add(name);
    try { const p = LAZY[name](); if (p && p.catch) p.catch(e => console.error(e)); } catch (e) { console.error(e); }
  }

  /* 묶음에서 뺀 큰 탭(index.html 의 LAZY_JS): 처음 열 때 그 탭 파일을 받고, 다 받으면 다시 열기 */
  const jsDone = new Set(), jsLoading = new Map();
  /** 열어 둔 화면보다 사이트가 새 버전이면(탭 파일 맨 앞에서 물어봄) 한 번 새로고침 → 옛 화면과 새 탭 파일이 섞이지 않게. true = 그 탭 파일은 실행하지 않음 */
  let stale = false;
  window.staleBuild = (v) => {
    if (!window.BUILD || v === window.BUILD) return false;
    try { if (sessionStorage.getItem('apt.reloadFor') === v) return false; sessionStorage.setItem('apt.reloadFor', v); } catch (e) { return false; }     // 이미 한 번 해 봤으면 그냥 실행 (끝없이 새로고침하지 않게)
    stale = true; if (typeof U !== 'undefined' && U.toast) U.toast('새 버전이 올라와서 화면을 새로 엽니다.');
    setTimeout(() => location.reload(), 900); return true;
  };
  function lazyJs(name) {
    const map = window.LAZY_JS || {};
    if (window.LAZY_RAW || !map[name] || jsDone.has(name)) return null;
    if (!jsLoading.has(name)) jsLoading.set(name, new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = `js/lazy-${name}.js?v=${window.BUILD || ''}`; s.async = false;
      s.onload = () => { if (stale) return; jsDone.add(name); res(); };
      s.onerror = () => { jsLoading.delete(name); rej(new Error(`js/lazy-${name}.js 파일을 읽지 못했습니다`)); };
      document.body.appendChild(s);
    }));
    return jsLoading.get(name);
  }

  /** 탭 열기. 묶인 탭(js/tabgroups.js)이면: 대표 탭을 누르면 마지막으로 본 화면부터, 없앤 탭은 대신할 탭으로.
      opt.exact = 대표 탭 자신의 화면을 그대로 열기 · opt.anchor = 그 화면 안에서 바로 내려갈 곳 */
  function showTab(name, opt) {
    opt = opt || {};
    if (typeof TabGroups !== 'undefined') {
      if (TabGroups.REMOVED[name]) name = TabGroups.REMOVED[name];
      if ((name === 'alerts' || name === 'alerts2') && typeof Access !== 'undefined' && !Access.isOwner()) name = 'start';   // 🔔 알림은 주인만 (js/access.js)
      if (!opt.exact && TabGroups.isHost(name)) name = TabGroups.entry(name);
    }
    if (!document.getElementById('tab-' + name)) return;
    try { const ae = document.activeElement; if (ae && ae.tagName === 'SELECT') ae.blur(); } catch (e) { /* 무시 */ }   // 탭을 바꿀 때 열려 있던 선택 목록(예: 원페이지 지역 선택)을 닫음 — 다른 탭 위에 목록만 떠 있는 것 방지
    const host = typeof TabGroups !== 'undefined' ? TabGroups.hostOf(name) : name;
    const wait = lazyJs(name);
    if (wait) {                                      // 탭 파일을 받는 동안에도 화면은 먼저 바꿔 두고, 다 받으면 다시 열어 채움
      wait.then(() => { const el = document.getElementById('tab-' + name); if (el && !el.hidden) showTab(name, { exact: true, anchor: opt.anchor }); })
        .catch(e => { console.error(e); if (typeof U !== 'undefined' && U.toast) U.toast('이 탭 파일을 읽지 못했어요. 새로고침해 주세요.'); });
    }
    lazyOpen(name);
    document.querySelectorAll('.tab').forEach(el => { el.hidden = el.id !== 'tab-' + name; });
    TabTools.open(name);
    Jump.open(name);
    if (typeof Settings !== 'undefined' && Settings.sync) Settings.sync(host);      // 지금 탭이 [더보기] 안에 있으면 단추에 이름 표시
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === host));     // 묶인 화면이면 대표 탭에 불
    try { sessionStorage.setItem('apt.curTab', name); } catch (e) { /* 무시 */ }      // 새로고침하면 이 탭으로 돌아옴
    const nav = $('tabs'), on = nav && nav.querySelector('button.on');               // 휴대폰처럼 메뉴가 옆으로 넘칠 때: 누른 탭을 가운데로
    if (on && nav.scrollWidth > nav.clientWidth + 4) nav.scrollTo({ left: on.offsetLeft - nav.clientWidth / 2 + on.offsetWidth / 2, behavior: 'smooth' });
    if (name === 'home' && typeof Home !== 'undefined' && Home.openTab) Home.openTab();      // 실거래 조회 탭: 처음 열 때만 자료 읽기
    if (name === 'tracking') Tracking.open();
    if (name === 'map') PriceMap.open();
    if (name === 'eval') Eval.open();
    if (name === 'survey') Survey.open();
    if (name === 'market') Market.open();
    if (name === 'invest') Invest.open();
    if (name === 'my') My.open();
    if (name === 'land') Land.open();
    if (name === 'yardmap' && typeof YardMap !== 'undefined') YardMap.open();      // 앞마당 지역 판 (js/yardmap.js)
    if (name === 'onepan' && typeof OnePan !== 'undefined' && OnePan.open) OnePan.open();      // 한판정리 (js/onepan.js)
    if (name === 'smap' && typeof SiseMap2 !== 'undefined' && SiseMap2.open) SiseMap2.open();      // 새 시세지도 (js/sisemap2.js)
    if (name === 'onepage' && typeof OnePage !== 'undefined') OnePage.open();      // 원페이지 탭 (js/onepage.js)
    if (name === 'cmp2' && typeof Cmp2 !== 'undefined') Cmp2.open();      // 비교 탭 (js/compare2.js)
    if (name === 'imjangmap' && typeof ImjangMap !== 'undefined') ImjangMap.open();      // 임장지도 탭 (js/imjangmap.js)
    if (name === 'guide') Guide.open();
    if (name === 'grouping') My.pivot();
    if (name === 'supplymap' && typeof SupplyMap !== 'undefined') SupplyMap.open();
    if (name === 'cxmap' && typeof CxMap !== 'undefined') CxMap.open();
    if (typeof View3D !== 'undefined') { if (name === 'v3d') View3D.open(); else View3D.leave(); }     // 3D 탭 (js/view3d.js)
    if (typeof Start !== 'undefined') { if (name === 'start') Start.open(); else Start.leave(); }     // 홈 탭 (js/start.js)
    RegSync.open(name);                                      // 다른 탭에서 고른 지역으로 맞춤 (js/common.js)
    if (typeof TabGroups !== 'undefined') { TabGroups.shown(name, opt.anchor); if (opt.anchor) TabGroups.jump(name, opt.anchor); }   // 묶인 탭: 맨 위 [화면 고르기] 줄
  }

  /** 지도 창 열기. 단지 정보(code, key, sido, sgg, dong, jibun, name)가 있으면 됩니다.
      카카오 키가 있으면 카카오맵, 없거나 실패하면 구글 지도로 보여 줍니다. */
  let modalMap = null, modalDot = null, mapSeq = 0;
  async function showMap(r) {
    const addr = `${r.sido} ${r.sgg} ${r.dong} ${r.jibun || ''}`.trim();
    const q = encodeURIComponent(`${r.sgg} ${r.dong} ${r.name}`);
    const seq = ++mapSeq;
    $('mapTitle').textContent = `${r.name} — ${addr}`;
    $('mapNaver').href = `https://map.naver.com/p/search/${q}`;
    $('mapKakao').hidden = true; $('mapFrame').hidden = false;
    $('mapKakaoLink').href = `https://map.kakao.com/?q=${q}`;
    $('mapLand').href = U.landLink(r.sgg, r.dong, r.name);
    $('mapModal').hidden = false;
    const google = () => { $('mapKakao').hidden = true; $('mapFrame').hidden = false; $('mapFrame').src = `https://maps.google.com/maps?q=${encodeURIComponent(addr)}&z=16&hl=ko&output=embed`; };
    if (!KMap.ready()) return google();
    try {
      $('mapFrame').hidden = true; $('mapKakao').hidden = false;
      await KMap.load();
      const pos = await KMap.geocode(r);
      if (seq !== mapSeq) return;
      if (!pos) return google();
      if (!modalMap) modalMap = KMap.create($('mapKakao'), pos, 4);
      modalMap.relayout(); modalMap.setLevel(4); modalMap.setCenter(KMap.LL(pos));
      if (modalDot) modalDot.remove();
      modalDot = KMap.dot(modalMap, pos, r.name);
    } catch (e) { console.error(e); if (seq === mapSeq) google(); }
  }
  function closeMap() { mapSeq++; $('mapModal').hidden = true; $('mapFrame').src = 'about:blank'; }

  async function showStatus() {
    const s = await Data.status();
    const el = $('status');
    if (!s) { el.textContent = '아직 수집된 데이터가 없습니다. README 의 설정을 마치면 자동으로 채워집니다.'; el.classList.add('warn'); return; }
    const p = (k) => { const x = s.progress?.[k]; return x && x.total ? Math.floor(x.done / x.total * 100) : 0; };
    let text = `데이터 기준 ${s.updatedAt} · 수집률 매매 ${p('sale')}% / 전세 ${p('rent')}%`;
    const stop = s.lastRun?.stop || '';
    if (stop.startsWith('인증키')) { text += ` · ⚠ ${stop}`; el.classList.add('warn'); }
    if (s.emptyRegions?.length) { text += ` · ⚠ 자료 없는 지역 ${s.emptyRegions.length}곳`; el.title = '지역코드 변경 의심: ' + s.emptyRegions.join(', '); }
    el.textContent = text;
    const g = $('btnTopSet'); if (g) { g.title = `잠금 · 배경색 · ${text}`; if (text.includes('⚠')) g.dataset.dot = 'warn'; }
  }

  /* ── 접속 비밀번호 (js/config.js 의 PASSWORD_HASH) ── */
  async function sha(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('apt-dashboard:' + text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  function gate() {
    const making = location.hash === '#pw';             // 주소 뒤에 #pw → 비밀번호 만들기 화면
    const hash = CONFIG.PASSWORD_HASH || '';
    if (!making && (!hash || Store.get('apt.unlock', '') === hash)) return Promise.resolve();
    document.body.classList.add('locked');
    $('lock').hidden = false;
    $('lockInput').focus();
    if (making) {
      $('lockTitle').textContent = '비밀번호 만들기';
      $('lockBtn').textContent = '만들기';
      $('lockMsg').textContent = '사용할 비밀번호를 입력하고 [만들기]를 누르세요.';
    }
    return new Promise((resolve) => {
      $('lockForm').onsubmit = async (e) => {
        e.preventDefault();
        const value = $('lockInput').value;
        if (!value) return;
        const h = await sha(value);
        if (making) {
          $('lockOut').hidden = false;
          $('lockOut').value = `PASSWORD_HASH: '${h}',`;
          $('lockOut').select();
          $('lockMsg').textContent = "위 한 줄을 복사해 js/config.js 의 PASSWORD_HASH: '', 줄과 바꿔 넣고 저장(Commit)하세요.";
          return;
        }
        if (h !== hash) { $('lockMsg').textContent = '비밀번호가 맞지 않습니다.'; $('lockInput').select(); return; }
        Store.set('apt.unlock', hash);
        $('lock').hidden = true;
        document.body.classList.remove('locked');
        resolve();
      };
    });
  }

  /* ── 배경 테마 고르기 (색은 css/style.css 맨 위 [data-theme=…] 에서 정함) ── */
  function initTheme() {
    const sel = $('themeSel');
    sel.value = Store.get('apt.theme', '');
    sel.onchange = () => {
      Store.set('apt.theme', sel.value);
      location.reload();        // 그래프 색까지 한 번에 맞추기 위해 화면을 다시 엶 (적어 둔 값은 모두 저장돼 있음)
    };
  }

  async function init() {
    initTheme();
    await gate();
    if (typeof RegFix !== 'undefined') { try { await RegFix.run(); } catch (e) { console.error(e); } }   // 행정구역 개편으로 바뀐 코드 → 내 기록에 반영
    if (!Store.get('apt.peakRule.v3', 0)) { Store.set('apt.peakRule.v3', 1); Store.set('apt.troughRule.v2', 1); setTimeout(() => U.toast('전고점·전저점 기준이 바뀌었습니다: 같은 평형의 월평균으로 전고점(2021~2022 최고 달)·전저점(~2024 바닥 달)을 찾고, 하락률은 최근 월평균 기준입니다.'), 4500); }
    document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => showTab(b.dataset.tab); });
    $('mapClose').onclick = closeMap;
    $('mapModal').onclick = (e) => { if (e.target.id === 'mapModal') closeMap(); };
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMap(); const sd = $('smDrawer'); if (sd && !sd.hidden) { sd.hidden = true; $('btnSmDrawer')?.classList.remove('on'); } ['realModal', 'codeModal', 'pasteModal'].forEach(id => { $(id).hidden = true; }); document.body.classList.remove('imjang-mode'); } });
    Guide.init();
    Tracking.init(); if (typeof TrkPlus !== "undefined") TrkPlus.init(); /* 예전 GitHub 올리기/내려받기 동기화(js/sync.js)는 2026.12 숨김 — Google 동기화·안전 보관이 대신함 */ if (typeof CxView !== "undefined") CxView.init(); if (typeof CK !== "undefined") CK.init();
    QLog.check();              // 지금 상태를 기준으로 삼아, 이후에 고친 호가만 이력에 남김
    Vault.init();
    Grouping.init();
    Survey.init();
    Trends.init();
    Compare.init();
    Infra.init();
    Home.init();
    if (typeof Start !== 'undefined') Start.init();     // 홈 탭 (js/start.js)
    if (typeof CxMap !== 'undefined') CxMap.init();
    if (typeof SupplyMap !== 'undefined') SupplyMap.init();
    if (typeof SupplyCmp !== 'undefined') SupplyCmp.init();
    Market.init(); PriceMap.init(); if (typeof PmArea !== "undefined") PmArea.init(); Eval.init();
    await Search.init();
    await Promise.all([My.init(), Land.init()]);
    Settings.init();           // 탭 순서·보이기, 업무지구 — 다른 탭이 모두 준비된 뒤에 적용해야 첫 화면이 바뀌어도 안전합니다
    // 저장함: 값이 Store 에 그대로 들어 있는 탭들 (단지 비교·입지 분석·비교 평가·시세지도는 각 파일에서 등록)
    Saves.register('survey', { name: '전수조사', keys: ['apt.survey.v1', 'apt.surveyMeta.v1'], hint: '전수조사에 적은 호가 기록 전체를 통째로 저장합니다. 불러오면 지금의 전수조사 기록 전체가 저장 당시 내용으로 바뀌니, 먼저 지금 화면도 저장해 두세요.' });
    Saves.register('grouping', { name: '시세그룹핑', keys: ['apt.grouping.v1'], hint: '그룹핑 판(생활권·가격대·배치) 전체를 저장합니다.' });
    const xa = $('btnXlAll'); if (xa) xa.onclick = () => Xl.all();
    showStatus();
    if (typeof Compact !== 'undefined') Compact.init();       // 휴대폰 위쪽 줄 접기 (js/compact.js)
    if (typeof AutoSync !== 'undefined') AutoSync.init();     // 시세트래킹·앞마당 자동 동기화 (js/autosync.js)
    if (typeof CmdK !== 'undefined') CmdK.init();
    if (typeof Health !== 'undefined') Health.init();
    const back = sessionStorage.getItem('apt.openTab');       // 저장함에서 불러온 뒤 다시 열린 경우 그 탭으로
    const again = (() => { try { return sessionStorage.getItem('apt.curTab'); } catch (e) { return null; } })();
    const okTab = (t) => { if (!t || !document.getElementById('tab-' + (TabGroups.REMOVED[t] || t))) return false; const h = TabGroups.hostOf(t), b = document.querySelector(`#tabs button[data-tab="${h}"]`); return !!b && !b.hidden; };   // 묶인 화면은 대표 탭 단추로 확인
    if (back) { sessionStorage.removeItem('apt.openTab'); if (okTab(back)) showTab(back); }
    else if (again && again !== document.querySelector('#tabs button.on')?.dataset.tab && okTab(again)) showTab(again, { exact: true });   // 새로고침 전에 보던 탭 (묶인 화면이면 그 화면 그대로)
    else { const cur = document.querySelector('#tabs button.on')?.dataset.tab; if (cur) { lazyOpen(cur); TabTools.open(cur); } }
    if (typeof AtlasUI !== 'undefined') AtlasUI.afterInit();     // 휴대폰 새 디자인 (js/atlasui.js)
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  // 휴대폰 홈 화면에 앱처럼 설치할 수 있게 (PWA)
  /* 서비스 워커 등록 — 이 파일은 페이지가 다 열린 뒤(load 뒤)에 실행되는 경우가 많아서, 이미 열렸으면 바로 등록 (2026.12 고침: 예전엔 등록이 안 되던 문제) */
  if ('serviceWorker' in navigator) {
    const reg = () => navigator.serviceWorker.register('sw.js').catch(() => {});
    if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);
  }
  if (typeof Access !== 'undefined') Access.onChange(() => {          // 주인이 아니게 되면 알림 탭에서 나감
    const cur = document.querySelector('main.tab:not([hidden])'); if (cur && /^tab-alerts2?$/.test(cur.id) && !Access.isOwner()) showTab('start');
  });
  return { showMap, showTab, lazyJs };
})();
