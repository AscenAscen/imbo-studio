/* ─────────────────────────────────────────────────────────
   vault.js — 내 기록 지키기
   · 기기 사이 옮기기: [코드로 내보내기] → 긴 글자를 복사해 다른 기기의 [코드 가져오기] 에 붙여 넣기 (덮어쓰지 않고 합침)
   · 백업 파일 저장·불러오기, 마지막 백업 시점과 알림
   · 잠금: 켜면 적어 둔 값을 고칠 수 없음 (남에게 화면을 보여 줄 때)
   · 큰 삭제는 "삭제" 를 직접 입력해야 진행
   기록은 모두 이 브라우저에만 저장됩니다. 다른 사람이 접속해도 내 기록은 보이지 않고 바뀌지 않습니다.
   ───────────────────────────────────────────────────────── */
const Vault = (() => {
  const $ = (id) => document.getElementById(id);
  const BK = 'apt.lastBackup', REMIND_DAYS = 14;
  // 함께 옮기는 그 밖의 저장 항목 (시세그룹핑 표, 입지 메모, 조사 이름·메모, 대중교통 메모)
  const EXTRA = ['apt.smap.v1', 'apt.smapOpts.v1', 'apt.smapStyle.v1', 'apt.smapPos.v1', 'apt.smapAdd.v1', 'apt.smapHide.v1', 'apt.grouping.v1', 'apt.loc.v1', 'apt.surveyMeta.v1', 'apt.alias.v1', 'apt.pins.v1', 'apt.land.v1', 'apt.landMonths.v1', 'apt.imjang.v1', 'apt.my.v1', 'apt.tabs.v1', 'apt.aui.v1', 'apt.hubs.v1', 'apt.mapLabel.v1', 'apt.cmpPrice.v1', 'apt.eval.v1', 'apt.stations.v1', 'apt.cmpStations.v1', 'apt.saveFolders.v1', 'apt.sizes.v1', 'apt.tabZoom.v1', 'apt.pmLabels.v1', 'apt.pmExtra.v1', 'apt.evalTables.v1', 'apt.pmOpts.v1', 'apt.pmDirect.v1', 'apt.pmHidden.v1', 'apt.pmChecked.v1', 'apt.pmSize.v1', 'apt.pvEdit.v1', 'apt.trkChecked.v1', 'apt.pmAreas.v1', 'apt.trkPins.v1', 'apt.supply.v1', 'apt.supplyOpts.v1', 'apt.supplyPins.v1', 'apt.supplyStyles.v1', 'apt.supplyApi.v1', 'apt.supplyCmp.v1', 'apt.home.v2', 'apt.homePresets.v1', 'apt.migration.v1', 'apt.cxmap.v1', 'apt.cxmapStyle.v1', 'apt.cxmapPresets.v1', 'apt.cmdk.v1', 'apt.yard.v1', 'apt.yardSurveys.v1', 'apt.yardPicks.v1', 'apt.yardRank.v1', 'apt.yardOpts.v1', 'apt.yardmap.v1', 'apt.onepage.v1', 'apt.cmp2.v1', 'apt.imjangMap.v1', 'apt.onepan.v1', 'apt.onepanOpts.v1'];
  let locked = Store.get('apt.lock', false);

  /* ── 묶기 / 풀기 ── */
  function pack() {
    const extra = {};
    EXTRA.forEach(k => { const v = Store.get(k, null); if (v) extra[k] = v; });
    return { type: 'apt-tracking', v: 2, savedAt: new Date().toISOString(), ...Tracking.exportAll(), extra };
  }
  /** 저장함(큰 저장소)까지 담은 묶음 */
  async function packAll() { const o = pack(); try { o.saves = await Saves.exportAll(); } catch (e) { console.error(e); } return o; }
  function apply(obj, merge) {
    if (obj && obj.saves) Saves.importAll(obj.saves, merge).catch(console.error);
    if (!obj || obj.type !== 'apt-tracking' || !Array.isArray(obj.items)) throw new Error('형식이 맞지 않습니다.');
    (obj.items || []).forEach(it => { it.quotes = it.quotes || {}; });
    const extra = obj.extra || (obj.grouping ? { 'apt.grouping.v1': obj.grouping } : {});
    for (const k of Object.keys(extra)) {
      const cur = Store.get(k, null);
      if (!cur || !merge) Store.set(k, extra[k]);
      else if (k === 'apt.yardOpts.v1' || k === 'apt.yardmap.v1' || k === 'apt.imjangMap.v1' || k === 'apt.onepanOpts.v1' || k === 'apt.smapOpts.v1' || k === 'apt.smapStyle.v1' || k === 'apt.smapPos.v1' || k === 'apt.smapHide.v1') Store.set(k, extra[k]);         // 1등뽑기 설정(평형 그룹 목록)·앞마당 지역 판은 통째로
      else if (k === 'apt.grouping.v1') { const names = new Set(cur.boards.map(b => b.name)); cur.boards.push(...extra[k].boards.filter(b => !names.has(b.name))); Store.set(k, cur); }
      else { for (const id of Object.keys(extra[k])) cur[id] = { ...(cur[id] || {}), ...extra[k][id] }; Store.set(k, cur); }   // 단지별 메모는 칸 단위로 합침
    }
    const n = Tracking.importAll(obj, merge);
    if (typeof Grouping !== 'undefined') Grouping.reload();
    [typeof Alias !== 'undefined' && Alias, typeof Pins !== 'undefined' && Pins, typeof Land !== 'undefined' && Land, typeof Imjang !== 'undefined' && Imjang, typeof Yard !== 'undefined' && Yard.reload && Yard, typeof YardMap !== 'undefined' && YardMap.reload && YardMap, typeof OnePan !== 'undefined' && OnePan.reload && OnePan, typeof SiseMap2 !== 'undefined' && SiseMap2.reload && SiseMap2].forEach(m => m && m.reload());
    if (typeof Survey !== 'undefined') Survey.open();
    return n;
  }
  /** 가져올 내용(obj)을 지금 기록과 견줘, '바꾸기'를 하면 줄어드는 항목 목록 (Safety 가 없으면 빈 목록) */
  function lossOf(obj) {
    try {
      if (typeof Safety === 'undefined' || !Safety.loss || !obj) return [];
      if (obj.type === 'apt-full') return Safety.loss(obj.store || {}, true);
      const s = { 'apt.tracking.v1': obj.items, 'apt.folders.v1': obj.folders, 'apt.trkMonths.v1': obj.months, 'apt.survey.v1': obj.survey };
      Object.assign(s, obj.extra || (obj.grouping ? { 'apt.grouping.v1': obj.grouping } : {}));
      Object.keys(s).forEach(k => { if (s[k] === undefined) delete s[k]; });
      return Safety.loss(s, false);
    } catch (e) { return []; }
  }
  /** 합칠지 물음. 돌려주는 값: true=합치기, false=바꾸기(지금 기록 지움), null=아무것도 안 함.
   *  [취소]를 눌러도 바로 지워지지 않고, 무엇이 사라지는지 보여 준 뒤 한 번 더 확인함 */
  function askMerge(obj) {
    if (confirm('지금 기록과 합칠까요? (추천)\n\n[확인] 합치기 — 지금 기록은 그대로 두고, 가져온 기록을 더합니다. 같은 칸이 겹치면 가져온 값을 씁니다.\n[취소] 합치지 않음 — 다음 창에서 "바꾸기"(지금 기록을 지우고 교체) 또는 "그만두기"를 고릅니다.')) return true;
    const loss = lossOf(obj);
    const list = loss.length ? '\n\n⚠ 바꾸면 이렇게 줄어듭니다:\n' + loss.slice(0, 8).map(r => `  · ${r.name} ${r.cur}${r.unit} → ${r.n}${r.unit}`).join('\n') + (loss.length > 8 ? `\n  · 그 밖에 ${loss.length - 8}가지 더` : '') : '\n\n(줄어드는 중요 기록은 없습니다.)';
    const ok = confirm('정말 "바꾸기"를 할까요?\n지금 기록을 지우고, 가져온 것으로 교체합니다.' + list + '\n\n[확인] 바꾸기  /  [취소] 아무것도 하지 않고 돌아가기\n(바꾸기 직전 상태는 🛟 안전 보관에 자동으로 남깁니다)');
    return ok ? false : null;
  }
  const hasData = () => Tracking.all().length + Tracking.allRecords().length > 0;

  const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (text) => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  async function toCode(obj) {
    const raw = new TextEncoder().encode(JSON.stringify(obj));
    if (window.CompressionStream) {
      const buf = await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
      return 'APT2:' + b64(new Uint8Array(buf));          // 압축해서 짧게
    }
    return 'APT1:' + b64(raw);
  }
  async function fromCode(text) {
    const t = text.replace(/\s+/g, '');
    if (t.startsWith('APT2:')) {
      const buf = await new Response(new Blob([unb64(t.slice(5))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      return JSON.parse(new TextDecoder().decode(buf));
    }
    if (t.startsWith('APT1:')) return JSON.parse(new TextDecoder().decode(unb64(t.slice(5))));
    throw new Error('코드가 아닙니다.');
  }

  /* ── 전체 백업: 이 브라우저의 apt.* 저장값 전부 + 저장함. 새 기능의 저장값도 빠짐없이 들어감 ── */
  const FULL_SKIP = new Set(['apt.lastBackup', 'apt.lock', 'apt.saves.fallback', 'apt.sync.v1']);   // apt.sync.v1 = 동기화 토큰(이 기기에만)
  async function packFull() {
    const store = {};
    Store.keys().filter(k => !FULL_SKIP.has(k)).forEach(k => { const v = Store.get(k, undefined); if (v !== undefined) store[k] = v; });
    let saves = null; try { saves = await Saves.exportAll(); } catch (e) { console.error(e); }
    return { type: 'apt-full', v: 1, savedAt: new Date().toISOString(), count: Object.keys(store).length, store, saves };
  }
  const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  /** 합치기: 같은 id 의 항목은 가져온 값, 목록은 합집합, 칸이 있는 표는 칸 단위로 */
  function mergeVal(key, cur, inc) {
    if (key === 'apt.grouping.v1' && isObj(cur) && isObj(inc) && Array.isArray(cur.boards) && Array.isArray(inc.boards)) {
      const names = new Set(cur.boards.map(b => b.name)); return { ...cur, boards: [...cur.boards, ...inc.boards.filter(b => !names.has(b.name))] };
    }
    if (Array.isArray(cur) && Array.isArray(inc)) {
      if (cur.concat(inc).every(x => isObj(x) && x.id != null)) { const m = new Map(cur.map(x => [x.id, x])); inc.forEach(x => m.set(x.id, x)); return [...m.values()]; }
      const seen = new Set(cur.map(x => JSON.stringify(x))); return [...cur, ...inc.filter(x => !seen.has(JSON.stringify(x)))];
    }
    if (isObj(cur) && isObj(inc)) { const o = { ...cur }; for (const k of Object.keys(inc)) o[k] = isObj(o[k]) && isObj(inc[k]) ? { ...o[k], ...inc[k] } : inc[k]; return o; }
    return inc;
  }
  /** 복원. merge=true 면 지금 기록과 합치고, false 면 지금 기록을 지우고 백업으로 바꿈. 끝나면 화면을 새로 고침 */
  async function applyFull(obj, merge) {
    if (!obj || obj.type !== 'apt-full' || !isObj(obj.store)) throw new Error('전체 백업 파일이 아닙니다.');
    if (!merge) Store.keys().filter(k => !FULL_SKIP.has(k)).forEach(k => Store.remove(k));
    for (const k of Object.keys(obj.store)) { const cur = merge ? Store.get(k, null) : null; Store.set(k, cur != null ? mergeVal(k, cur, obj.store[k]) : obj.store[k]); }
    if (obj.saves) await Saves.importAll(obj.saves, merge);
    return Object.keys(obj.store).length;
  }
  async function fullBackup() {
    const o = await packFull();
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(o)], { type: 'application/json' }));
    a.download = `실거래대시보드_전체백업_${U.stamp()}.json`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000); touch();
    U.toast(`전체 백업을 저장했습니다. (저장 항목 ${o.count}개${o.saves?.items?.length ? ` · 저장함 ${o.saves.items.length}개` : ''})`);
  }
  async function fullRestore(e) {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      if (obj.type !== 'apt-full') throw new Error('x');
      const has = Store.keys().some(k => !FULL_SKIP.has(k));
      const merge = has ? askMerge(obj) : false;
      if (merge === null) return U.toast('취소했습니다. 아무것도 바뀌지 않았습니다.');
      const n = await applyFull(obj, merge);
      U.toast(`전체 백업을 불러왔습니다. (저장 항목 ${n}개) 화면을 새로 고칩니다.`);
      setTimeout(() => location.reload(), 900);
    } catch (err) { console.error(err); U.toast('전체 백업 파일을 읽을 수 없습니다. [전체 백업 저장]으로 만든 파일이 맞는지 확인하세요.'); }
  }

  /* ── 마지막 백업 시점 ── */
  const touch = () => { Store.set(BK, Date.now()); showInfo(); };
  const days = () => { const t = Store.get(BK, 0); return t ? Math.floor((Date.now() - t) / 864e5) : null; };
  function showInfo() {
    const d = days(), text = d == null ? '아직 백업한 적이 없습니다' : d === 0 ? '마지막 백업: 오늘' : `마지막 백업: ${d}일 전`;
    document.querySelectorAll('.bkinfo').forEach(el => { el.textContent = text; el.classList.toggle('warn', d == null || d >= REMIND_DAYS); });
  }
  /** 백업 알림 문구 (필요 없으면 빈 글자).  count = 기록 수 */
  function remindText(count) {
    const d = days();
    if (count < 3 || (d != null && d < REMIND_DAYS)) return '';
    return `${d == null ? '아직 백업한 적이 없습니다.' : `마지막 백업이 ${d}일 전입니다.`} ${typeof AutoSync !== 'undefined' && AutoSync.state && AutoSync.state().on ? '동기화 중이지만, 파일로도 가끔 받아 두면 더 안전합니다.' : '기록은 이 브라우저에만 있어서, 브라우저 기록을 지우면 사라집니다. (☁ 에서 Google 로그인을 하면 다른 기기와 맞춰집니다)'} <button class="mini" data-act="backup">지금 코드로 내보내기</button>`;
  }

  /* ── 코드 창 ── */
  function openModal(mode, text) {
    $('codeTitle').textContent = mode === 'out' ? '코드로 내보내기' : '코드 가져오기';
    $('codeHelp').innerHTML = mode === 'out'
      ? '아래 글자가 내 기록 전체입니다. <b>복사</b>해서 카카오톡 "나에게 보내기" 등으로 다른 기기에 보낸 뒤, 그 기기의 <b>코드 가져오기</b>에 붙여 넣으세요.'
      : '다른 기기에서 <b>코드로 내보내기</b>로 복사한 글자를 아래에 붙여 넣고 <b>가져오기</b>를 누르세요.';
    $('codeText').value = text || ''; $('codeText').readOnly = mode === 'out';
    $('codeCopy').hidden = mode !== 'out'; $('codeApply').hidden = mode !== 'in';
    $('codeModal').hidden = false;
    if (mode === 'out') $('codeText').select(); else $('codeText').focus();
  }
  async function copyCode() {
    if (!hasData()) return U.toast('내보낼 기록이 없습니다.');
    const code = await toCode(await packAll());
    openModal('out', code);
    try { await navigator.clipboard.writeText(code); U.toast(`복사했습니다. (${code.length.toLocaleString()}자) 다른 기기의 [코드 가져오기]에 붙여 넣으세요.`); } catch (e) { /* 창에서 직접 복사 */ }
    touch();
  }
  async function applyCode() {
    try {
      const obj = await fromCode($('codeText').value);
      const merge = hasData() ? askMerge(obj) : false;
      if (merge === null) return U.toast('취소했습니다. 아무것도 바뀌지 않았습니다.');
      const n = apply(obj, merge);
      $('codeModal').hidden = true;
      U.toast(`가져왔습니다. (시세트래킹 단지 ${n}개)`);
    } catch (e) { console.error(e); U.toast('코드를 읽을 수 없습니다. 처음부터 끝까지 모두 붙여 넣었는지 확인하세요.'); }
  }

  /* ── 백업 파일 ── */
  async function backupFile() {
    const blob = new Blob([JSON.stringify(await packAll(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `실거래대시보드_백업_${U.stamp()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    touch();
  }
  async function restoreFile(e) {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      const merge = hasData() ? askMerge(obj) : false;
      if (merge === null) return U.toast('취소했습니다. 아무것도 바뀌지 않았습니다.');
      const n = apply(obj, merge);
      U.toast(`백업을 불러왔습니다. (시세트래킹 단지 ${n}개)`);
    } catch (err) { console.error(err); U.toast('백업 파일을 읽을 수 없습니다.'); }
  }

  /** 큰 삭제 확인.  strong=true 면 "삭제" 를 직접 입력해야 진행 */
  function sure(message, strong) {
    if (!strong) return confirm(message + '\n\n계속할까요?');
    return (prompt(message + '\n\n되돌릴 수 없습니다. 진행하려면 아래에 "삭제" 라고 입력하세요.') || '').trim() === '삭제';
  }

  /* ── 잠금: 적어 둔 값 고치기 막기 ── */
  const PROTECT = '#trkTable input:not([type=checkbox]), #trkTable select, #trkCards input:not([type=checkbox]), #trkCards select, #svTable input:not([type=checkbox]), #svTable select, #svHist input, table.loc input, table.loc select, #grpTable textarea, #grpTable input, #cmpDist input, #ldQuotes input, #cmpTable input.cur';
  const BUTTONS = '#btnTrkAddMonth, #btnTrkSame, #btnTrkDelete, #btnTrkMove, #btnTrkAddTo, #btnTrkOut, #btnFolderNew, #btnFolderRename, #btnFolderDelete, [data-delmonth], #btnSvAddMonth, #btnSvSame, #btnSvPaste, #btnSvTrack, #btnAddTrackSel, #btnDetailTrack, [data-vault=in], [data-vault=restore], #btnGrpNew, #btnGrpRename, #btnGrpDelete, #btnGrpAuto, #btnGrpAddZone, #btnGrpBands, #grpResults button, #grpTable button, [data-track], [data-cand], #svHist [data-done], table.loc .pin, table.loc .rowlab, #evAddRow, #evReset, #evTable [data-rm], #evTable [data-custom-rm]';
  function showLock() {
    document.body.classList.toggle('readonly', locked);
    const g = $('btnTopSet'); if (g && g.firstChild) g.firstChild.textContent = locked ? '🔒' : '⚙';      // 잠가 둔 상태가 늘 보이게
    const b = $('btnLock'); if (b) { b.textContent = locked ? '🔒 잠금 켜짐' : '🔓 잠금'; b.classList.toggle('on', locked); b.title = locked ? '적어 둔 값을 고칠 수 없는 상태입니다. 누르면 풀립니다.' : '누르면 적어 둔 값을 고칠 수 없게 잠급니다.'; }
  }
  function initLock() {
    const block = (e) => { e.preventDefault(); e.stopPropagation(); U.toast('잠금 상태입니다. 오른쪽 위 ⚙ 의 [잠금]을 눌러 풀어 주세요.'); };
    document.addEventListener('beforeinput', (e) => { if (locked && e.target.matches && e.target.matches(PROTECT)) block(e); }, true);
    document.addEventListener('mousedown', (e) => { if (locked && e.target.matches && e.target.matches('select') && e.target.matches(PROTECT)) block(e); }, true);
    document.addEventListener('keydown', (e) => { if (locked && e.key !== 'Tab' && e.target.matches && e.target.matches('select') && e.target.matches(PROTECT)) block(e); }, true);
    document.addEventListener('click', (e) => { if (locked && e.target.closest && e.target.closest(BUTTONS)) block(e); }, true);
    $('btnLock').onclick = () => { locked = !locked; Store.set('apt.lock', locked); showLock(); U.toast(locked ? '잠갔습니다. 적어 둔 값을 고칠 수 없습니다.' : '잠금을 풀었습니다.'); };
    showLock();
  }

  function init() {
    initLock();
    document.querySelectorAll('[data-vault]').forEach(b => {
      const act = b.dataset.vault;
      if (act === 'out') b.onclick = copyCode;
      if (act === 'in') b.onclick = () => openModal('in', '');
      if (act === 'file') b.onclick = backupFile;
      if (act === 'restore') b.onclick = () => $('vaultFile').click();
      if (act === 'full') b.onclick = fullBackup;
      if (act === 'fullrestore') b.onclick = () => $('vaultFullFile').click();
    });
    $('vaultFile').onchange = restoreFile;
    $('vaultFullFile').onchange = fullRestore;
    $('codeClose').onclick = () => { $('codeModal').hidden = true; };
    $('codeCopy').onclick = async () => { $('codeText').select(); try { await navigator.clipboard.writeText($('codeText').value); U.toast('복사했습니다.'); } catch (e) { document.execCommand('copy'); } };
    $('codeApply').onclick = applyCode;
    showInfo();
  }

  return { init, sure, remindText, copyCode, touch, packFull, applyFull, isLocked: () => locked };
})();
