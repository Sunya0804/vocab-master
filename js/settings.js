/* Settings: import preview, package deletion, backup and restore. */
  'use strict';
  function previewHTML() {
    const duplicateCount = Array.isArray(draft.words.duplicates) ? draft.words.duplicates.length : Number(draft.words.duplicates) || 0;
    const duplicates = duplicateCount ? `<p class="duplicate-note">중복 ${duplicateCount}개 제외</p>` : '';
    if (!draft.text.trim()) return '<span class="muted">단어를 붙여넣으면 가져올 개수를 확인할 수 있어요.</span>';
    if (!draft.words.length) return `<span>가져올 단어가 없어요. 영어와 뜻의 구분을 확인해 주세요.</span>${duplicates}`;
    return `<strong>${draft.words.length}개 단어를 찾았어요</strong>${duplicates}<ul>${draft.words.slice(0, 3).map(word => `<li>${escape(word[0])} · ${escape(word[1])}${word[2] ? ` · ${escape(word[2])}` : ''}</li>`).join('')}</ul>${draft.words.length > 3 ? '<small>외 나머지 단어도 함께 가져와요.</small>' : ''}`;
  }

  const cloudMarker = 'vocab-master-cloud-signed-in';
  const cloudOwnerKey = 'vocab-master-cloud-last-uid';
  let accountStatus = {busy:false, message:''};

  function chooseAccountRecords(email, local) {
    const dialog = document.createElement('dialog');
    dialog.style.cssText = 'margin:auto;width:min(420px,92vw);padding:20px;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:16px;overflow-wrap:anywhere';
    dialog.setAttribute('aria-labelledby','account-choice');
    dialog.innerHTML = `<form method="dialog" style="display:grid;gap:12px">
      <h2 id="account-choice">다른 계정으로 로그인했어요</h2>
      <p>${escape(email || 'Google 계정')}에 이 기기의 기록을 합칠까요?</p>
      <button value="merge">이 기기 기록을 이 계정에 합치기</button>
      <button type="button">합치지 않기(기기 기록은 백업 파일로 내려받은 뒤 계정 기록으로 바꿈)</button>
      <button value="cancel" autofocus>로그인 취소</button>
    </form>`;
    // Browsers don't tell us when the download actually reached the disk.
    dialog.querySelector('button[type=button]').onclick = async () => {
      try {
        await downloadBackup(local);
        dialog.querySelector('form').innerHTML = `<h2 id="account-choice">백업 파일을 확인해 주세요</h2>
          <p>파일을 저장했다면 이 기기의 기록을 로그인한 계정의 기록으로 바꿔 주세요. 계정에 기록이 없으면 이 기기의 기록이 비워져요.</p>
          <button value="replace">파일을 저장했어요. 계정 기록으로 바꾸기</button>
          <button value="cancel">로그인 취소</button>`;
      } catch (_) { dialog.querySelector('p').textContent = '백업 파일을 만들지 못했어요. 다시 시도해 주세요.'; }
    };
    document.body.append(dialog);
    return new Promise(resolve => {
      dialog.addEventListener('close', () => {
        dialog.remove();
        resolve(dialog.returnValue);
      }, {once:true});
      dialog.showModal();
    });
  }

  function accountHTML() {
    const {email, last, busy, message} = accountStatus;
    const disabled = busy ? 'disabled' : '';
    return `<h2>계정 동기화</h2>${email
      ? `<p style="overflow-wrap:anywhere"><strong>${escape(email)}</strong><br>마지막 동기화 · ${last ? new Date(last).toLocaleString('ko-KR') : '아직 동기화하지 않았어요.'}</p>
        <div class="button-row"><button class="secondary" data-cloud="sync" ${disabled}>지금 동기화</button>
        <button data-cloud="logout" ${disabled}>로그아웃</button></div>
        <button class="danger full" style="margin-top:12px" data-cloud="delete" ${disabled}>서버에 저장된 내 기록 삭제</button>`
      : `<p>로그인하면 학습 기록을 Google Firebase에 저장해 여러 기기에서 이어서 볼 수 있어요.</p>
        <button class="secondary full" data-cloud="login" ${disabled}>Google로 로그인</button>`}
      ${message ? `<div class="inline-status" role="status">${escape(message)}</div>` : ''}`;
  }

  function showAccount(status) {
    accountStatus = status;
    const section = document.getElementById('account-sync');
    if (section) section.innerHTML = accountHTML();
    updateBackupStatus();
  }

  async function cloudAction(action) {
    if (accountStatus.busy) return;
    if (action === 'delete' && !confirm('서버에 저장된 내 학습 기록을 모두 지우고 로그아웃할까요? 이 기기의 기록은 유지돼요. 다시 로그인하면 기록을 다시 올려요.')) return;
    if (!globalThis.CloudSync?.run) {
      showAccount({busy:true, message:'로그인을 준비하고 있어요.'});
      try { await window.loadCloudSync(); }
      catch (_) { showAccount({message:'로그인을 준비하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'}); return; }
    }
    await globalThis.CloudSync.run(action);
  }

  function resumeCloudSync() {
    try {
      if (storage.getItem(cloudMarker) === '1' && !accountStatus.email) void cloudAction('resume');
    } catch (_) { /* Optional sync must never block startup. */ }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest?.('button[data-cloud]');
    if (button && !button.disabled) void cloudAction(button.dataset.cloud);
  });

  const settingsSections = [
    ['account-sync','계정 동기화'], ['theme-settings','앱 화면 테마'], ['sound-settings','효과음'],
    ['study-settings','학습 환경'], ['offline-settings','오프라인용 전체 내려받기'],
    ['import-settings','단어장 가져오기'], ['custom-settings','가져온 단어장'],
    ['backup-settings','백업과 복원'], ['reset-settings','기록 초기화']
  ];

  function themeSettingsHTML() {
    if (!window.AppTheme) return '';
    // Use the existing picker for storage, cross-tab updates and save feedback.
    const themes = {indigo:'인디고',stone:'스톤',sage:'세이지',amber:'앰버',classic:'클래식'};
    return `<div id="theme-settings" class="settings-section" tabindex="-1">
      ${window.AppTheme.renderSettings()}
      <div class="theme-options" role="group" aria-label="앱 화면 테마">
        ${Object.entries(themes).map(([id,label]) => `<button type="button" data-palette="${id}"
          aria-pressed="${document.documentElement.dataset.appTheme === id}">${label}</button>`).join('')}
      </div>
    </div>`;
  }

  function studySettingsHTML() {
    const goals = [...new Set([10,20,30,50,100,state.daily.goal])].sort((a,b) => a-b);
    return `<section class="settings-section" id="study-settings" tabindex="-1"><h2>학습 환경</h2>
      <label class="toggle-row"><span>하루 목표<span class="toggle-description">하루에 새로 배울 단어 수예요.</span></span>
        <select id="daily-goal" aria-label="하루 목표 단어 수">${goals.map(n => `<option value="${n}" ${n === state.daily.goal ? 'selected' : ''}>${n}단어</option>`).join('')}</select>
      </label>
      <label class="toggle-row"><span>카드 자동 발음<span class="toggle-description">${supportsSpeech ? '다음 카드를 열면 발음을 들려줘요.' : '이 브라우저에서는 발음을 지원하지 않아요.'}</span></span>
        <input type="checkbox" id="auto-speak" aria-label="카드 자동 발음" ${state.settings?.autoSpeak ? 'checked' : ''} ${!supportsSpeech ? 'disabled' : ''}>
      </label>
    </section>`;
  }

  function importSettingsHTML() {
    return `<section class="settings-section" id="import-settings" tabindex="-1"><h2>단어장 가져오기</h2>
      <form id="import-form">
        <label class="field">단어장 이름<input id="import-name" maxlength="80" required placeholder="예: 내 업무 단어" value="${escape(draft.name)}"></label>
        <label class="field">단어 붙여넣기<textarea id="import-text" placeholder="한 줄에 하나씩, 단어와 뜻을 쉼표로" spellcheck="false">${escape(draft.text)}</textarea></label>
        <p class="import-guide">단어와 뜻은 띄어쓰기로도 나눌 수 있어요. 시트에서는 단어 · 뜻 · 품사 · 예문 · 해석 순서로 복사하세요. 뒤 세 칸은 비워도 돼요.</p>
        <div id="import-preview" class="preview" role="status" aria-live="polite">${previewHTML()}</div>
        <div class="settings-actions">
          <label class="file-choice">텍스트 파일 선택<input type="file" id="import-file" accept=".txt,.csv,text/plain,text/csv"></label>
          <button id="import-submit" type="submit" ${!draft.words.length ? 'disabled' : ''}>${draft.words.length ? `${draft.words.length}개 단어 가져오기` : '가져오기'}</button>
        </div>
      </form>
    </section>
    <section class="settings-section" id="custom-settings" tabindex="-1"><h2>가져온 단어장</h2>
      ${state.custom.length ? `<ul>${state.custom.map(pkg => `<li class="custom-row">
        <span>${escape(pkg.name)} <span class="book-total" aria-label="${pkg.words.length}개 단어">${pkg.words.length}</span></span>
        <button type="button" data-edit-custom="${escape(pkg.id)}" aria-haspopup="dialog" aria-label="${escape(pkg.name)} 편집">편집</button>
        <button class="danger" data-action="delete-package" data-pkg="${escape(pkg.id)}" aria-label="${escape(pkg.name)} 삭제">삭제</button>
      </li>`).join('')}</ul>` : '<small>아직 가져온 단어장이 없어요.</small>'}
    </section>`;
  }

  const backupTimeKey = 'vocab-master-last-backup';
  function backupStatusHTML() {
    let at, signedIn;
    try {
      at = Number(storage.getItem(backupTimeKey));
      signedIn = accountStatus.email || storage.getItem(cloudMarker) === '1';
    } catch (_) { return '마지막 백업을 확인할 수 없어요.'; }
    const days = at > 0 ? Math.max(0,Math.floor((Date.now()-at)/86400000)) : null;
    const remind = !signedIn && (days === null || days >= 14);
    return `마지막 백업: ${days === null ? '아직 없어요' : days+'일 전'}${remind ? '<br>학습 기록을 백업 파일로 저장해 주세요.' : ''}`;
  }

  function updateBackupStatus() {
    const status = document.getElementById('backup-status');
    if (status) status.innerHTML = backupStatusHTML();
  }

  function noteBackup() {
    try {
      storage.setItem(backupTimeKey,String(Date.now()));
      updateBackupStatus();
    } catch (_) { /* A full storage quota must not trigger a second download. */ }
  }

  function corruptKeys() {
    const keys = [];
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key?.startsWith('vocab-master-') && key.endsWith('-corrupt')) keys.push(key);
      }
    } catch (_) { return []; }
    return keys;
  }

  function exportCorruptRecords() {
    const keys = corruptKeys();
    if (!keys.length) return toast('내보낼 손상 기록이 없어요.');
    const records = Object.fromEntries(keys.map(key => [key, storage.getItem(key)]));
    downloadFile(new Blob([JSON.stringify(records, null, 2)], {type:'application/json'}),
      `vocab-master-corrupt-${new Date().toISOString().slice(0, 10)}.json`);
    toast('손상 기록을 원본 그대로 내보냈어요.');
  }

  // Approximate localStorage in UTF-16 bytes, including key names. Never read other apps' values.
  function localRecordBytes() {
    let bytes = 0;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith('vocab-master-')) continue;
      const value = storage.getItem(key);
      if (value !== null) bytes += 2 * (key.length + value.length);
    }
    return bytes;
  }

  async function cachedFileBytes(visit) {
    const store = globalThis.caches;
    if (!store) return null;
    let bytes = 0;
    for (const name of await store.keys()) {
      if (!name.startsWith('vocab-master-')) continue;
      const cache = await store.open(name);
      const requests = await cache.keys();
      // Limit concurrent body reads for large offline collections.
      for (let i = 0; i < requests.length; i += 4) {
        if (visit !== storageUsage) return null;
        const sizes = await Promise.all(requests.slice(i, i + 4).map(async request => {
          const response = await cache.match(request);
          if (!response) return 0;
          const length = response.headers.get('content-length');
          if (!response.headers.has('content-encoding') && /^\d+$/.test(length)) return Number(length);
          return (await response.blob()).size;
        }));
        for (const size of sizes) bytes += size;
      }
    }
    return bytes;
  }

  async function estimatedStorage() {
    const estimate = await navigator.storage?.estimate?.();
    if (!Number.isFinite(estimate?.usage) || estimate.usage < 0 ||
        !Number.isFinite(estimate.quota) || estimate.quota <= 0) return null;
    return estimate;
  }

  function storageSize(bytes) {
    if (bytes === undefined) return '계산 중…';
    if (bytes === null) return '확인 불가';
    if (bytes < 1000) return bytes + ' B';
    const unit = bytes < 1e6 ? 'KB' : bytes < 1e9 ? 'MB' : 'GB';
    return (bytes / {KB:1e3, MB:1e6, GB:1e9}[unit]).toLocaleString('ko-KR', {maximumFractionDigits:2}) + ' ' + unit;
  }

  function storageUsageHTML({local, cached, estimate}) {
    const warn = local > 4e6 || (estimate && estimate.usage / estimate.quota > 0.8);
    return `<h3>이 기기의 저장 공간 <small>추정치</small></h3>
      <dl>
        <div><dt>학습 기록</dt><dd>${storageSize(local)}</dd></div>
        <div><dt>내려받은 단어장·앱 파일</dt><dd>${storageSize(cached)}</dd></div>
        ${estimate ? `<div><dt>전체 사용량 / 한도</dt><dd>${storageSize(estimate.usage)} / ${storageSize(estimate.quota)}</dd></div>` : ''}
      </dl>
      ${estimate && estimate.usage < local + cached ? '<small>브라우저가 집계한 전체 사용량은 항목별 합계와 다를 수 있어요.</small>' : ''}
      ${warn ? '<p>저장 공간 부족에 대비해 백업해 주세요.</p>' : ''}`;
  }

  // Reading every cached file is slow on phones: reuse a finished snapshot for a few minutes,
  // but drop an unfinished one on navigation so leaving settings stops the reads.
  const storageUsageTTL = 5 * 60e3;
  let storageUsage = null;
  window.addEventListener('hashchange', () => { if (!storageUsage?.doneAt) storageUsage = null; });

  function settingsStorageUsage() {
    if (storageUsage && (!storageUsage.doneAt || Date.now() - storageUsage.doneAt < storageUsageTTL)) return storageUsage;
    const visit = storageUsage = {};
    let pending = 3;
    async function measure(field, read) {
      try { visit[field] = await read(visit); }
      catch (_) { visit[field] = null; }
      if (visit !== storageUsage) return;
      if (!--pending) visit.doneAt = Date.now();
      const target = document.getElementById('storage-usage');
      if (target) target.innerHTML = storageUsageHTML(visit);
    }
    setTimeout(() => {
      if (visit !== storageUsage) return;
      void measure('local', localRecordBytes);
      void measure('cached', cachedFileBytes);
      void measure('estimate', estimatedStorage);
    }, 0);
    return visit;
  }

  function backupSettingsHTML() {
    const resets = [['reset','학습 기록'],['reset-exam','문제 기록'],['reset-extra-practice','문법·회화 기록']];
    return `<section class="settings-section" id="backup-settings" tabindex="-1"><h2>백업과 복원</h2>
      ${corruptKeys().length ? `<div role="status"><strong>손상된 기록이 있어요</strong>
        <p>읽지 못한 기록을 별도 파일로 저장할 수 있어요.</p>
        <button class="secondary" data-action="export-corrupt">손상 기록 내보내기</button></div>` : ''}
      <p id="backup-status" role="status">${backupStatusHTML()}</p>
      <div id="storage-usage" role="status">${storageUsageHTML(settingsStorageUsage())}</div>
      <div class="settings-actions">
        <button data-action="export">백업 내보내기</button>
        <label class="file-choice">백업 파일 복원<input id="restore-file" type="file" accept=".json,application/json"></label>
      </div>
      <button class="secondary full" data-action="undo-records" style="margin-top:12px">직전 상태로 되돌리기</button>
      <small>초기화·복원·목록 비우기 직전의 전체 기록을 이 기기에 최근 3개까지 보관해요.</small>
    </section>
    <section class="settings-section" id="reset-settings" tabindex="-1"><h2>기록 초기화</h2>
      <p>중요한 기록은 먼저 파일로 백업해 두세요.</p>
      <ul>${resets.map(([action,label])=>`<li class="custom-row"><span>${label}</span>
        <button class="danger" data-action="${action}" aria-label="${label} 초기화">초기화</button></li>`).join('')}</ul>
    </section>`;
  }

  // The optional offline set is exactly the books and practice JSON formerly
  // downloaded at installation. Cache Storage is the source of truth on return.
  const offlineSet = {busy:false, total:0, saved:0, failed:[], error:''};
  function offlineSettingsHTML() {
    if (!offlineSet.busy && !offlineSet.failed.length && !offlineSet.error) {
      try { if (globalThis.caches) void downloadOfflineSet(true); }
      catch (_) { /* A browser may block access to Cache Storage. */ }
    }
    return `<section id="offline-settings" class="settings-section" tabindex="-1">
      <h2>오프라인용 전체 내려받기</h2>
      <p>기본 단어장과 토익 Part 1~7 문제를 모두 저장해요. 전체 약 26.5MB 중 이미 받은 파일은 건너뛰어요.</p>
      <p>사진과 모의고사, 문법·회화는 따로 열어 본 자료만 저장돼요.</p>
      <progress aria-label="오프라인 저장 진행률" max="${offlineSet.total || 1}" value="${offlineSet.saved}" style="width:100%"></progress>
      <p id="offline-status" role="status">${offlineStatus()}</p>
      <button type="button" id="offline-download" ${offlineSet.busy ? 'disabled' : ''}>${offlineLabel()}</button>
    </section>`;
  }

  function offlineStatus() {
    const {saved, total, failed, error, busy} = offlineSet;
    if (error) return error;
    if (!total) return busy ? '저장된 파일 확인 중…' : '';
    const count = `${saved}/${total}개 저장 · ${Math.floor(100 * saved / total)}%`;
    if (busy) return count;
    if (failed.length) return count + ` · ${failed.length}개 실패. 연결과 저장 공간을 확인해 주세요.`;
    return saved === total ? '내려받기 완료 · ' + count : count;
  }

  function offlineLabel() {
    if (offlineSet.busy) return offlineSet.checkOnly ? '확인 중…' : '내려받는 중…';
    if (offlineSet.failed.length) return '실패분 다시 받기';
    return offlineSet.total && offlineSet.saved === offlineSet.total ? '저장 상태 확인' : '전체 내려받기';
  }

  function updateOfflineStatus() {
    const section = document.getElementById('offline-settings');
    if (!section) return;
    const progress = section.querySelector('progress'), button = section.querySelector('button');
    progress.max = offlineSet.total || 1;
    progress.value = offlineSet.saved;
    section.querySelector('#offline-status').textContent = offlineStatus();
    button.textContent = offlineLabel();
    button.disabled = offlineSet.busy;
  }

  async function downloadOfflineSet(checkOnly = false) {
    const job = offlineSet;
    if (job.busy) return;
    job.busy = true;
    job.checkOnly = checkOnly;
    job.error = '';
    const retry = job.failed.length > 0;
    const pending = job.failed.splice(0);
    const get = path => fetch(path, {cache:'force-cache', signal:globalThis.AbortSignal?.timeout?.(30000)});
    try {
      if (!globalThis.caches || !navigator.serviceWorker?.controller) {
        if (!checkOnly) job.error = '오프라인 저장이 준비되지 않았어요. 연결 상태를 확인하고 다시 시도해 주세요.';
        job.failed = pending;
        return;
      }
      if (!retry) {
        const index = './packages/index.json';
        if (!checkOnly && !await caches.match(index)) await get(index);
        const catalog = await caches.match(index);
        if (!catalog && checkOnly) return;
        const books = await catalog?.json();
        // The original catalog used bare file names instead of metadata objects.
        const files = Array.isArray(books) && books.map(book => typeof book === 'string' ? book : book?.file);
        if (!files?.length || !files.every(file => /^[\w.-]+\.json$/.test(file))) throw Error('Invalid catalog');
        pending.push(...files.map(file => './packages/' + file));
        for (let part = 1; part <= 7; part++) pending.push('./questions/toeic-part' + part + '.json');
        job.total = pending.length;
        job.saved = 0;
      }
      updateOfflineStatus();
      async function worker() {
        while (pending.length) {
          const path = pending.shift();
          try {
            if (!await caches.match(path)) {
              if (checkOnly) continue;
              const response = await get(path);
              // A successful online response alone does not prove cache.put succeeded.
              if (!response.ok || !await caches.match(path)) throw Error('Not cached');
            }
            job.saved++;
          } catch (_) { if (!checkOnly) job.failed.push(path); }
          if (!checkOnly) updateOfflineStatus();
        }
      }
      await Promise.all([worker(), worker(), worker()]);
    } catch (_) {
      job.error = '단어장 목록을 읽지 못했어요. 연결과 저장 공간을 확인해 주세요.';
    } finally {
      job.busy = false;
      updateOfflineStatus();
    }
  }

  document.addEventListener('click', event => {
    if (event.target.id === 'offline-download') void downloadOfflineSet();
  });

  function renderSettings() {
    return `<h1 class="pages-heading">설정</h1><div class="settings-layout">
      <nav aria-label="설정 목차" class="settings-index">
        ${settingsSections.map(([id,title],i) => `<a href="#${id}" ${i ? '' : 'aria-current="location"'}>${title}</a>`).join('')}
      </nav>
      <div class="settings-column">
        <section class="settings-section" id="account-sync" tabindex="-1">${accountHTML()}</section>
        ${themeSettingsHTML()}
        <div id="sound-settings" tabindex="-1">${globalThis.AppSounds?.settings() || ''}</div>
        ${studySettingsHTML()}
        ${offlineSettingsHTML()}
      </div>
      <div class="settings-column">${importSettingsHTML()}${backupSettingsHTML()}</div>
    </div>`;
  }

  function updateThemeChoices() {
    document.querySelectorAll('[data-palette]').forEach(button =>
      button.setAttribute('aria-pressed', String(document.documentElement.dataset.appTheme === button.dataset.palette)));
  }
  window.addEventListener('storage', updateThemeChoices);
  document.addEventListener('click', event => {
    const choice = event.target.closest?.('[data-palette]');
    if (choice) {
      const picker = document.getElementById('app-theme-select');
      picker.value = choice.dataset.palette;
      picker.dispatchEvent(new Event('change', {bubbles:true}));
      updateThemeChoices();
    }
    const link = event.target.closest?.('.settings-index a');
    if (link) {
      // The app owns the hash. Keep the settings route while moving within this page.
      event.preventDefault();
      const section = document.getElementById(link.hash.slice(1));
      if (!section) return;
      link.parentElement.querySelector('[aria-current]')?.removeAttribute('aria-current');
      link.setAttribute('aria-current','location');
      section.focus({preventScroll:true});
      section.scrollIntoView({block:'start'});
    }
  });

  function updatePreview() {
    draft.words = Core.parseImport(draft.text);
    main.querySelector('#import-preview').innerHTML = previewHTML();
    const submit = main.querySelector('#import-submit');
    submit.disabled = !draft.words.length;
    submit.textContent = draft.words.length ? `${draft.words.length}개 단어 가져오기` : '단어 가져오기';
  }

  // Copy only changed maps. A failed persist may have replaced state during its three-way merge.
  function saveCustomEdit(pkg, name, index, word) {
    name = name.trim();
    if (!name || !state.custom.includes(pkg)) return '단어장 이름과 편집할 단어장을 확인해 주세요.';
    const old = pkg.words[index], book = {...pkg, name};
    const next = {...state, custom:state.custom.map(item => item === pkg ? book : item)};
    if (old && JSON.stringify(old) !== JSON.stringify(word)) {
      const from = Core.wordId(pkg.id, old);
      const to = word && Core.wordId(pkg.id, word);
      const fields = ['known','wrong','confused','clozeUnknown','review','stars'];
      if (word) {
        if (!word[0].trim() || !word[1].trim()) return '단어와 뜻을 모두 입력해 주세요.';
        if (pkg.words.some((other,i) => i !== index && other[0].toLowerCase() === word[0].toLowerCase()))
          return '같은 단어가 이미 있어요. 다른 단어를 입력해 주세요.';
        if (to !== from && fields.some(field => Object.hasOwn(state[field], to)))
          return '변경할 단어에 학습 기록이 이미 있어요. 다른 단어를 입력해 주세요.';
      }
      book.words = pkg.words.slice();
      if (word) book.words[index] = word;
      else book.words.splice(index, 1);
      for (const field of fields) {
        if (!Object.hasOwn(state[field], from)) continue;
        const entry = state[field][from];
        next[field] = {...state[field]};
        delete next[field][from];
        if (!word) continue;
        if (field === 'known') { next.known[to] = entry; continue; }
        const updated = {...entry, en:word[0]};
        if (field === 'confused') updated.ko = word[1];
        if (field === 'wrong' || field === 'clozeUnknown') {
          if (field === 'clozeUnknown' && !Core.clozeExample(word, false)) continue;
          Object.assign(updated, {ko:word[1], pos:word[2] || '', ex:word[3] || '', exKo:word[4] || ''});
          if (field === 'clozeUnknown' && entry.sense) updated.sense = word[1];
        }
        next[field][to] = updated;
      }
      // Ratings use positions within a Day. A rename keeps those positions, deletion can shift later Days.
      next.cardDrafts = {...state.cardDrafts};
      for (const [key, draft] of Object.entries(next.cardDrafts)) {
        if (draft.pkg !== pkg.id) continue;
        const unit = Core.studyUnit(book, draft.unit);
        if (unit && Core.cardDraftFor(state, pkg.id, draft.unit, unit.words)) continue;
        const original = Core.studyUnit(pkg, draft.unit);
        const deck = word && unit && Core.cardDeckSignature(unit.words, pkg.id);
        if (deck && original && Core.cardDraftFor(state, pkg.id, draft.unit, original.words))
          next.cardDrafts[key] = {...draft, deck};
        else delete next.cardDrafts[key];
      }
    }
    const previous = state;
    state = next;
    if (!persist()) {
      state = previous;
      return '저장하지 못했어요. 저장 공간을 확인하고 다시 시도해 주세요.';
    }
    return '';
  }

  function openCustomEditor(pkg, section) {
    const dialog = document.createElement('dialog');
    dialog.className = 'custom-editor';
    dialog.setAttribute('aria-labelledby', 'custom-title');
    dialog.innerHTML = `<form>
      <h2 id="custom-title">가져온 단어장 편집</h2>
      <label>단어장 이름<input name="book" maxlength="80" required value="${escape(pkg.name)}"></label>
      ${pkg.words.length ? `<label>편집할 단어<select name="pick">${pkg.words.map((w,i) =>
        `<option value="${i}">${i + 1}. ${escape(w[0])} · ${escape(w[1])}</option>`).join('')}</select></label>
        <div class="custom-pair"><label>단어<input name="head" required></label><label>뜻<input name="meaning" required></label></div>
        <label>예문<textarea name="example" rows="2"></textarea></label>
        <label>예문 해석<textarea name="translation" rows="2"></textarea></label>
        <small>단어를 수정해도 학습 기록은 유지돼요. 빈칸을 만들 수 없는 예문은 빈칸 복습에서 빠져요.</small>` : ''}
      <p role="alert"></p>
      <div class="custom-actions">${pkg.words.length ? '<button type="button" class="danger" data-remove-word>단어 삭제</button>' : ''}
        <button type="button" data-cancel-edit>취소</button><button class="primary" type="submit">저장</button></div>
    </form>`;
    section.append(dialog);
    const form = dialog.querySelector('form'), fields = form.elements, error = form.querySelector('[role=alert]');
    let index = 0;
    const inputs = [fields.head, fields.meaning, null, fields.example, fields.translation];
    function selectWord() {
      const word = pkg.words[index];
      inputs.forEach((input,i) => { if (input) input.defaultValue = input.value = word[i] || ''; });
      error.textContent = '';
    }
    if (pkg.words.length) {
      selectWord();
      fields.pick.onchange = () => {
        if (inputs.some(input => input && input.value !== input.defaultValue) && !confirm('저장하지 않은 단어 수정을 취소할까요?')) {
          fields.pick.value = String(index);
          return;
        }
        index = Number(fields.pick.value);
        selectWord();
      };
      form.querySelector('[data-remove-word]').onclick = () => {
        if (confirm(`“${pkg.words[index][0]}” 단어와 해당 학습 기록을 삭제할까요? 구성이 바뀌는 Day의 카드 이어풀기도 초기화돼요.`))
          save(pkg.name, null);
      };
    }
    function save(name, word) {
      const issue = saveCustomEdit(pkg, name, index, word);
      if (issue) { error.textContent = issue; return; }
      dialog.close();
      render();
      const target = document.getElementById('custom-settings');
      const opener = [...target.querySelectorAll('[data-edit-custom]')].find(b => b.dataset.editCustom === pkg.id);
      (opener || target).focus();
      toast(word === null ? '단어를 삭제했어요.' : '단어장을 저장했어요.');
    }
    form.onsubmit = event => {
      event.preventDefault();
      const word = pkg.words[index]?.slice();
      if (word) {
        inputs.forEach((input,i) => {
          if (!input || input.value === input.defaultValue) return;
          while (word.length < i) word.push('');
          word[i] = input.value.trim();
        });
        while (word.length > 2 && word.at(-1) === '') word.pop();
      }
      save(fields.book.value, word);
    };
    form.querySelector('[data-cancel-edit]').onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
  }

  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-edit-custom]');
    if (!button) return;
    const pkg = state.custom.find(item => item.id === button.dataset.editCustom);
    if (pkg) openCustomEditor(pkg, button.closest('#custom-settings'));
  });

  function deletePackage(id) {
    const pkg = findPackage(id);
    if (!pkg || !state.custom.some(item => item.id === id) || !confirm(`“${pkg.name}” 단어장과 관련 학습 기록을 삭제할까요?`)) return;
    const previous = state, selection = selectedPackage, languages = selectedByLanguage;
    state = {...state, custom:state.custom.filter(item => item.id !== id)};
    for (const field of ['known','progress','cardDrafts','wrong','confused','clozeUnknown','review','stars'])
      state[field] = {...state[field]};
    pkg.words.forEach(word => { delete state.known[Core.wordId(id, word[0])]; });
    for (const field of ['progress', 'cardDrafts']) Object.keys(state[field] || {}).forEach(key => { if (key.startsWith(`${id}:`)) delete state[field][key]; });
    for (const field of ['wrong', 'confused', 'clozeUnknown', 'review', 'stars']) Object.keys(state[field]).forEach(key => { if (state[field][key].pkg === id) delete state[field][key]; });
    if (selectedPackage === id) selectedPackage = packages()[0]?.id || '';
    if (!persist({saveSelection:true})) {
      state = previous;
      selectedPackage = selection;
      selectedByLanguage = languages;
      return;
    }
    delete selectedLevels[id];
    render(); toast('단어장을 삭제했어요.');
  }

  async function exportBackup() {
    let extraPractice;
    try { extraPractice=LearningBank.exportBackup(); } catch (_) {
      toast('문법·회화 기록을 읽지 못해 백업을 만들지 않았어요.');
      return;
    }
    return downloadBackup({state, exam:examState, mock:loadMockState(), extraPractice}, true);
  }

  const themeKey = 'vocab-master-learning-theme', soundKey = 'vocab-master-sound-effects';
  const backupThemes = ['indigo', 'stone', 'sage', 'amber', 'classic'];

  function backupPreferences() {
    const theme = storage.getItem(themeKey);
    return {
      theme:backupThemes.includes(theme) ? theme : 'indigo',
      soundEffects:storage.getItem(soundKey) === 'on',
      listening:{...listenSettings},
      selection:{package:selectedPackage, levels:{...selectedLevels}, languages:{...selectedByLanguage}}
    };
  }

  async function downloadBackup(records, allowShare = false) {
    const blob = new Blob([JSON.stringify({version:1, exportedAt:new Date().toISOString(), ...records, preferences:backupPreferences(), mockStorageSchema:MOCK_STORAGE_SCHEMA}, null, 2)], {type:'application/json'});
    const fileName = `vocab-master-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      const mobile = navigator.userAgentData?.mobile === true || window.matchMedia?.('(pointer: coarse)').matches;
      if (allowShare && mobile && typeof navigator.canShare === 'function' && typeof navigator.share === 'function' && typeof File === 'function') {
        const files = [new File([blob], fileName, {type:'application/json'})];
        if (navigator.canShare({files})) {
          await navigator.share({files, title:'Vocab Master 백업'});
          noteBackup();
          toast('백업 파일을 공유했어요.');
          return;
        }
      }
    } catch (error) {
      if (error.name === 'AbortError') return;
      // If the platform declines file sharing, keep the download available.
    }
    downloadFile(blob, fileName);
    noteBackup();
    toast('백업 파일을 내보냈어요.');
  }

  function downloadFile(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const validPackage = pkg => isObject(pkg) && typeof pkg.id === 'string' && pkg.id.length > 0 && typeof pkg.name === 'string' && pkg.name.trim().length > 0 && Array.isArray(pkg.words) && pkg.words.every(word => Array.isArray(word) && word.length >= 2 && typeof word[0] === 'string' && !!word[0].trim() && typeof word[1] === 'string' && !!word[1].trim());

  class BackupError extends Error {}

  // Only resolve after commit. A successful IDB request alone may still abort
  // at commit (e.g. insufficient quota). Read keys first to avoid loading all
  // three potentially large copies on every change.
  function snapshotRequest(operation) {
    return new Promise((resolve,reject) => {
      const open = indexedDB.open('vocab-master-recovery',1);
      open.onupgradeneeded = () => open.result.createObjectStore('history',{autoIncrement:true});
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('history','readwrite');
        const store = tx.objectStore('history');
        const keys = store.getAllKeys();
        let request;
        keys.onsuccess = () => { request = operation(store,keys.result); };
        tx.oncomplete = () => resolve(request?.result);
        tx.onabort = () => reject(tx.error);
        db.close();
      };
    });
  }

  // Save the physical partitions, including legacy fields and the cloze queue.
  // Do not capture sign-in markers, ownership or cloud baselines.
  function recordBytes(extraKeys = []) {
    const keys = [...studyKeys(),EXAM_KEY,...mockStorageKeys,...extraKeys];
    if (globalThis.LearningBank) keys.push(LearningBank.KEY);
    return Object.fromEntries(keys.map(key => [key,storage.getItem(key)]));
  }

  function confirmRecordChange(message) {
    const signedIn = accountStatus.email || storage.getItem(cloudMarker) === '1';
    return confirm(message + (signedIn ? '\n로그인된 모든 기기에서도 지워져요.' : ''));
  }

  let changingRecords = false;
  async function protectedChange(message, change, extraKeys = []) {
    if (changingRecords || !confirmRecordChange(message)) return;
    changingRecords = true;
    try {
      const owner = storage.getItem(cloudOwnerKey), bytes = recordBytes(extraKeys);
      const route = location.hash;
      const id = await snapshotRequest((store,keys) => {
        for (const key of keys.slice(0,-2)) store.delete(key);
        return store.add({owner,bytes});
      });
      // No asynchronous work between the final check and the local write.
      const stale = route !== location.hash || storage.getItem(cloudOwnerKey) !== owner
        || Object.entries(bytes).some(([key,value]) => storage.getItem(key) !== value);
      if (stale || change() === false) {
        if (stale) toast('화면이나 기록이 바뀌어 작업을 중단했어요. 다시 시도해 주세요.');
        await snapshotRequest(store => store.delete(id));
      }
    } catch (_) { toast('직전 상태를 보관하지 못해 작업을 중단했어요. 저장 공간을 확인해 주세요.'); }
    finally { changingRecords = false; }
  }

  function writeRecordBytes(bytes, keys) {
    // Free space before expanding any partition. Never write arbitrary IDB keys.
    const delta = key => (bytes[key]?.length || 0) - (storage.getItem(key)?.length || 0);
    const changed = keys.filter(key => storage.getItem(key) !== bytes[key]);
    for (const key of changed.sort((a,b) => delta(a)-delta(b))) {
      if (bytes[key] === null) storage.removeItem(key);
      else storage.setItem(key,bytes[key]);
    }
  }

  async function undoRecords() {
    if (changingRecords) return;
    changingRecords = true;
    try {
      let id;
      const copy = await snapshotRequest((store,keys) => {
        id = keys.at(-1);
        if (id !== undefined) return store.get(id);
      });
      if (!copy || copy.owner !== storage.getItem(cloudOwnerKey)) {
        toast('이 계정에서 되돌릴 기록이 없어요.');
        return;
      }
      // Older snapshots and non-backup actions leave device settings alone.
      const extraKeys = [themeKey, soundKey, LISTEN_KEY].filter(key => Object.hasOwn(copy.bytes, key));
      const current = recordBytes(extraKeys), keys = Object.keys(current);
      if (!keys.every(key => typeof copy.bytes[key] === 'string' || copy.bytes[key] === null)) throw new Error('Incomplete snapshot');
      if (!confirmRecordChange('직전 상태로 되돌릴까요? 그 이후 새로 저장한 기록은 지워져요.')) return;
      try { writeRecordBytes(copy.bytes,keys); }
      catch (error) { writeRecordBytes(current,keys); throw error; }
      state = loadSavedState({restoreSelection:true});
      refreshPreferences(extraKeys);
      examState = loadExamState();
      mockState = loadMockState();
      stopExamAudio(); examSession = null;
      stopMock(); mockRun = null;
      session = null;
      globalThis.CloudSync?.changed();
      render();
      try { await snapshotRequest(store => store.delete(id)); }
      catch (_) { toast('기록은 복구했지만 사용한 복구본을 지우지 못했어요.'); return; }
      toast('직전 상태로 되돌렸어요.');
    } catch (_) { toast('직전 상태로 되돌리지 못했어요. 저장 공간을 확인해 주세요.'); }
    finally { changingRecords = false; }
  }

  function preferenceWrites(preferences = {}) {
    const invalid = () => { throw new BackupError('백업의 환경 설정 형식이 올바르지 않아요.'); };
    if (!isObject(preferences)) invalid();
    const {theme, soundEffects, listening, selection} = preferences;
    const writes = {};
    if (theme !== undefined) {
      if (!backupThemes.includes(theme)) invalid();
      writes[themeKey] = theme;
    }
    if (soundEffects !== undefined) {
      if (typeof soundEffects !== 'boolean') invalid();
      writes[soundKey] = soundEffects ? 'on' : 'off';
    }
    if (listening !== undefined) {
      if (!isObject(listening)) invalid();
      const {rate, examples, repeats} = listening;
      if (!LISTEN_RATES.includes(rate) || typeof examples !== 'boolean' || ![1,2,3].includes(repeats)) invalid();
      writes[LISTEN_KEY] = JSON.stringify({rate, examples, repeats});
    }
    if (selection !== undefined && (!isObject(selection) || typeof selection.package !== 'string'
      || !isObject(selection.levels) || !Object.values(selection.levels).every(v => v === null || typeof v === 'string')
      || !isObject(selection.languages) || !Object.values(selection.languages).every(v => typeof v === 'string'))) invalid();
    return writes;
  }

  function refreshPreferences(keys) {
    if (keys.includes(LISTEN_KEY)) listenSettings = loadListenSettings();
    // Same-tab writes do not trigger the theme and sound modules' storage listeners.
    for (const key of [themeKey, soundKey]) {
      if (keys.includes(key)) window.dispatchEvent(new StorageEvent('storage', {key, storageArea:storage}));
    }
  }

  async function restoreBackup(file) {
    try {
      const json = JSON.parse(await file.text());
      if (!isObject(json)) throw new BackupError('백업의 최상위 형식이 올바르지 않아요.');
      if (json.version !== undefined && json.version !== 1) throw new BackupError('지원하지 않는 백업 버전이에요.');
      const value = json.state || json;
      if (!isObject(value) || !isObject(value.known) || !isObject(value.wrong) || !isObject(value.progress) || !Array.isArray(value.custom)) throw new BackupError('백업의 학습 기록 형식이 올바르지 않아요.');
      if (!Object.values(value.known).every(item => typeof item === 'boolean') || !value.custom.every(pkg => validPackage(pkg) && /^custom-\d+$/.test(pkg.id))) throw new BackupError('아는 단어 또는 가져온 단어장의 형식이 올바르지 않아요.');
      if (new Set(value.custom.map(pkg => pkg.id)).size !== value.custom.length) throw new BackupError('가져온 단어장의 식별자가 중복되어 있어요.');
      if (!Object.values(value.wrong).every(item => isObject(item) && typeof item.pkg === 'string' && typeof item.en === 'string' && !!item.en.trim() && typeof item.ko === 'string' && !!item.ko.trim() && Number.isInteger(item.miss) && item.miss >= 0 && Number.isInteger(item.streak) && item.streak >= 0)) throw new BackupError('오답노트 항목의 형식이 올바르지 않아요.');
      for (const item of Object.values(value.wrong)) {
        for (const [key, label] of [['pos', '품사'], ['ex', '영어 예문'], ['exKo', '예문 해석']]) {
          if (item[key] !== undefined && typeof item[key] !== 'string') throw new BackupError(`오답노트의 ${label} 값은 문자열이어야 해요.`);
        }
      }
      if (!Object.values(value.progress).every(item => isObject(item) && (item.studied === undefined || typeof item.studied === 'boolean') && (item.best === undefined || Number.isFinite(item.best) && item.best >= 0 && item.best <= 100))) throw new BackupError('학습 진행 기록의 형식이 올바르지 않아요.');
      if (value.settings !== undefined && (!isObject(value.settings) || typeof value.settings.autoSpeak !== 'boolean')) throw new BackupError('자동 발음 설정이 올바르지 않아요.');
      if (!Core.validLearningFields(value)) throw new BackupError('헷갈리는 단어, 복습 일정, 별표 단어, 학습일 또는 하루 목표의 형식이 올바르지 않아요.');
      const restoredExam = json.exam === undefined ? examState : json.exam;
      if (!Core.validExamState(restoredExam)) throw new BackupError('문제 학습 기록의 형식이 올바르지 않아요.');
      // Backups made before mock tests existed keep the current mock records.
      const restoredMock = json.mock === undefined ? mockState : mergeMockBackup(json.mock, json.mockStorageSchema, loadMockState());
      if (!Core.validMockState(restoredMock)) throw new BackupError('모의고사 기록의 형식이 올바르지 않아요.');
      const hasExtra = Object.prototype.hasOwnProperty.call(json,'extraPractice');
      if (hasExtra && !LearningBank.validBackup(json.extraPractice)) throw new BackupError('문법·회화 기록의 형식이 올바르지 않아요.');
      const writes = preferenceWrites(json.preferences);
      // Feed the validated payload through Core's storage boundary as well.
      const restored = Core.loadState({getItem:key => key === LEGACY_LEARNING_KEY ? JSON.stringify(value) : null, setItem:() => {}});
      // Backups from before review scheduling carry only "known" words.
      Core.seedReviews(restored, Core.localDay());
      if(value.clozeUnknown===undefined)restored.clozeUnknown={...state.clozeUnknown};
      await protectedChange('백업으로 복원할까요? 백업에 포함된 학습 기록과 가져온 단어장이 교체됩니다.', () =>
        applyBackup(restored,value.settings,restoredExam,restoredMock,json,writes), Object.keys(writes));
    } catch (error) {
      const reason = error instanceof SyntaxError ? 'JSON 형식이 아니에요. 백업 JSON 파일을 선택해 주세요.'
        : error instanceof BackupError ? error.message : '파일을 읽거나 복원하지 못했어요. 백업 파일을 다시 확인해 주세요.';
      toast(`백업을 복원하지 못했어요. ${reason}`);
    }
  }

  function applyBackup(restored,settings,restoredExam,restoredMock,json,writes) {
      const previous = state, previousExam = examState, previousMock = mockState;
      const hasExtra = Object.hasOwn(json,'extraPractice');
      const before = [...studyKeys(), ...Object.keys(writes), EXAM_KEY, ...mockStorageKeys, ...(hasExtra?[LearningBank.KEY]:[])].map(key => [key, storage.getItem(key)]);
      state = restored;
      state.settings = settings || previous.settings || {autoSpeak:false};
      try {
        if (json.exam !== undefined) storage.setItem(EXAM_KEY, JSON.stringify(restoredExam));
        if (json.mock !== undefined) replaceMockState(restoredMock);
        if (hasExtra) LearningBank.replaceBackup(json.extraPractice);
        for (const [key, raw] of Object.entries(writes)) storage.setItem(key, raw);
        if (json.preferences?.selection) {
          const prefs = Core.loadState(preferenceStorage);
          const {package:pkg, levels, languages} = json.preferences.selection;
          prefs.progress['preferences:selection'] = {package:pkg, levels, languages};
          if (!Core.saveState(preferenceStorage, prefs)) throw new Error('Selection unavailable');
        }
        if (!persist({replaceState:true})) throw new Error('Restore unavailable');
      } catch (_) {
        state = previous;
        examState = previousExam;
        mockState = previousMock;
        for (const [key, raw] of before) try { if (raw === null) storage.removeItem(key); else storage.setItem(key, raw); } catch (_) { /* Keep the save error visible. */ }
        toast('백업을 저장하지 못했어요. 저장 공간과 브라우저 설정을 확인해 주세요.');
        return false;
      }
      if (json.preferences?.selection) state = loadSavedState({restoreSelection:true});
      refreshPreferences(Object.keys(writes));
      examState = restoredExam;
      mockState = restoredMock;
      stopExamAudio(); examSession = null;
      stopMock(); mockRun = null;
      session = null; render(); toast('백업을 복원했어요.');
  }



  document.addEventListener('click',event => {
    if (event.target.closest?.('[data-action="undo-records"]')) void undoRecords();
    if (event.target.closest?.('[data-action="export-corrupt"]')) exportCorruptRecords();
  });
