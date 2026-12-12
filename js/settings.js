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
  let accountStatus = {busy:false, message:''};

  function accountHTML() {
    const {email, last, busy, message} = accountStatus;
    const disabled = busy ? 'disabled' : '';
    return `<h2>계정 동기화</h2>${email
      ? `<p style="overflow-wrap:anywhere"><strong>${escape(email)}</strong><br>마지막 동기화 · ${last ? new Date(last).toLocaleString('ko-KR') : '아직 동기화하지 않았어요.'}</p>
        <div class="button-row"><button class="secondary" data-cloud="sync" ${disabled}>지금 동기화</button>
        <button data-cloud="logout" ${disabled}>로그아웃</button></div>
        <button class="danger full" style="margin-top:12px" data-cloud="delete" ${disabled}>서버에 저장된 내 기록 삭제</button>`
      : `<p style="word-break:keep-all">로그인하면 학습 기록이 Google Firebase 서버에 저장되어 휴대폰과 PC에서 이어서 볼 수 있어요. 로그인하지 않으면 지금처럼 이 기기에만 저장돼요.</p>
        <button class="secondary full" data-cloud="login" ${disabled}>Google로 로그인</button>`}
      ${message ? `<div class="inline-status" role="status">${escape(message)}</div>` : ''}`;
  }

  function showAccount(status) {
    accountStatus = status;
    const section = document.getElementById('account-sync');
    if (section) section.innerHTML = accountHTML();
  }

  async function cloudAction(action) {
    if (accountStatus.busy) return;
    if (action === 'delete' && !confirm('서버에 저장된 내 학습 기록을 모두 지우고 로그아웃할까요? 이 기기의 기록은 유지돼요. 다시 로그인하면 기록을 다시 올려요.')) return;
    if (!globalThis.CloudSync) {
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

  function renderSettings() {
    return `${intro('', '설정', '단어장 가져오기 · 학습 환경 · 백업')}<section class="settings-section" id="account-sync">${accountHTML()}</section>${window.AppTheme?.renderSettings() || ''}${globalThis.AppSounds?.settings() || ''}<section class="settings-section"><h2>단어장 가져오기</h2><p>한 줄에 한 단어씩, 단어와 뜻을 쉼표나 띄어쓰기로 나눠 주세요. PDF에서 복사한 텍스트도 붙여넣을 수 있어요.</p><p class="import-guide">품사·예문·해석까지 넣으려면 엑셀이나 구글 시트에 <strong>단어 · 뜻 · 품사 · 예문 · 해석</strong> 순서로 칸을 채운 뒤, 그 줄들을 복사해 붙여넣으세요. 뒤 세 칸은 비워도 돼요.</p><form id="import-form"><label class="field">단어장 이름<input id="import-name" maxlength="80" required placeholder="예: 출근길에 외우는 단어" value="${escape(draft.name)}"></label><label class="field">단어 붙여넣기<textarea id="import-text" placeholder="accommodate, 수용하다&#10;confirm, 확인하다&#10;available 이용 가능한" spellcheck="false">${escape(draft.text)}</textarea></label><label class="field">또는 텍스트 파일 선택<input type="file" id="import-file" accept=".txt,.csv,text/plain,text/csv"></label><div id="import-preview" class="preview" role="status" aria-live="polite">${previewHTML()}</div><button id="import-submit" class="secondary full" type="submit" ${!draft.words.length ? 'disabled' : ''}>${draft.words.length ? `${draft.words.length}개 단어 가져오기` : '단어 가져오기'}</button></form></section>
      <section class="settings-section"><h2>가져온 단어장</h2><p>삭제하면 이 단어장의 학습·오답 기록도 함께 지워져요.</p>${state.custom.length ? `<ul>${state.custom.map(pkg => `<li class="custom-row"><div><strong>${escape(pkg.name)}</strong><small>${pkg.words.length}개 단어 · ${Core.chunkDays(pkg.words).length} Days</small></div><button class="danger" data-action="delete-package" data-pkg="${escape(pkg.id)}" aria-label="${escape(pkg.name)} 삭제">삭제</button></li>`).join('')}</ul>` : '<small>아직 가져온 단어장이 없어요.</small>'}</section>
      <section class="settings-section"><h2>학습 환경</h2><label class="toggle-row"><span><strong>하루 목표</strong><span class="toggle-description">하루에 새로 학습할 단어 수예요. 복습은 그날 나온 단어를 모두 해요.</span></span><select id="daily-goal" aria-label="하루 목표 단어 수">${[...new Set([10, 20, 30, 50, 100, state.daily.goal])].sort((a, b) => a - b).map(n => `<option value="${n}" ${n === state.daily.goal ? 'selected' : ''}>${n}단어</option>`).join('')}</select></label><label class="toggle-row"><span><strong>카드 자동 발음</strong><span class="toggle-description">${supportsSpeech ? '다음 카드를 열면 단어장 언어로 발음을 들려줘요.' : '이 브라우저에서는 발음을 지원하지 않아요.'}</span></span><input type="checkbox" id="auto-speak" aria-label="카드 자동 발음" ${state.settings?.autoSpeak ? 'checked' : ''} ${!supportsSpeech ? 'disabled' : ''}></label></section>
      <section class="settings-section"><h2>백업과 복원</h2><p>단어장, 토익·모의고사, 문법·회화 풀이 기록을 JSON 파일로 보관하세요. 복원하면 백업에 포함된 기록이 교체돼요.</p><button class="secondary full" data-action="export">백업 내보내기 ${icon('download')}</button><label class="field" style="margin-top:16px">백업 JSON 복원<input id="restore-file" type="file" accept=".json,application/json"></label></section>
      <section class="settings-section"><h2>학습 기록 초기화</h2><p>아는 단어, 오답노트, 모르는 예문 빈칸, 헷갈리는 단어, Day별 기록, 복습 일정과 연속 학습 기록을 지워요. 가져온 단어장, 내 단어장, 하루 목표, 자동 발음 설정과 문제 기록은 유지해요.</p><button class="danger full" data-action="reset">학습 기록 초기화</button></section><section class="settings-section"><h2>문제 기록 초기화</h2><p>문제 풀이 횟수, 첫 시도 정답률과 틀린 문제 기록을 지워요. 단어 학습 기록은 유지해요.</p><button class="danger full" data-action="reset-exam">문제 기록 초기화</button></section><section class="settings-section"><h2>문법·회화 기록 초기화</h2><p>문법·회화의 정답·오답 기록과 진행 중인 세트만 지워요. 단어장과 토익 기록은 유지해요.</p><button class="danger full" data-action="reset-extra-practice">문법·회화 기록 초기화</button></section><p class="app-footer">Vocab Master<br>학습 기록은 이 브라우저에 저장돼요.</p>`;
  }

  function updatePreview() {
    draft.words = Core.parseImport(draft.text);
    main.querySelector('#import-preview').innerHTML = previewHTML();
    const submit = main.querySelector('#import-submit');
    submit.disabled = !draft.words.length;
    submit.textContent = draft.words.length ? `${draft.words.length}개 단어 가져오기` : '단어 가져오기';
  }

  function deletePackage(id) {
    const pkg = findPackage(id);
    if (!pkg || !state.custom.some(item => item.id === id) || !confirm(`“${pkg.name}” 단어장과 관련 학습 기록을 삭제할까요?`)) return;
    state.custom = state.custom.filter(item => item.id !== id);
    pkg.words.forEach(word => { delete state.known[Core.wordId(id, word[0])]; });
    for (const field of ['progress', 'cardDrafts']) Object.keys(state[field] || {}).forEach(key => { if (key.startsWith(`${id}:`)) delete state[field][key]; });
    for (const field of ['wrong', 'confused', 'clozeUnknown', 'review', 'stars']) Object.keys(state[field]).forEach(key => { if (state[field][key].pkg === id) delete state[field][key]; });
    delete selectedLevels[id];
    if (selectedPackage === id) selectedPackage = packages()[0]?.id || '';
    persist({saveSelection:true}); render(); toast('단어장을 삭제했어요.');
  }

  async function exportBackup() {
    let extraPractice;
    try { extraPractice=LearningBank.exportBackup(); } catch (_) {
      toast('문법·회화 기록을 읽지 못해 백업을 만들지 않았어요.');
      return;
    }
    const blob = new Blob([JSON.stringify({version:1, exportedAt:new Date().toISOString(), state, exam:examState, mock:loadMockState(), mockStorageSchema:MOCK_STORAGE_SCHEMA, extraPractice}, null, 2)], {type:'application/json'});
    const fileName = `vocab-master-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      const mobile = navigator.userAgentData?.mobile === true || window.matchMedia?.('(pointer: coarse)').matches;
      if (mobile && typeof navigator.canShare === 'function' && typeof navigator.share === 'function' && typeof File === 'function') {
        const files = [new File([blob], fileName, {type:'application/json'})];
        if (navigator.canShare({files})) {
          await navigator.share({files, title:'Vocab Master 백업'});
          toast('백업 파일을 공유했어요.');
          return;
        }
      }
    } catch (error) {
      if (error.name === 'AbortError') return;
      // If the platform declines file sharing, keep the download available.
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('백업 파일을 내보냈어요.');
  }

  const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const validPackage = pkg => isObject(pkg) && typeof pkg.id === 'string' && pkg.id.length > 0 && typeof pkg.name === 'string' && pkg.name.trim().length > 0 && Array.isArray(pkg.words) && pkg.words.every(word => Array.isArray(word) && word.length >= 2 && typeof word[0] === 'string' && !!word[0].trim() && typeof word[1] === 'string' && !!word[1].trim());

  class BackupError extends Error {}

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
      if (!Core.validLearningFields(value)) throw new BackupError('헷갈리는 단어, 복습 일정, 내 단어장, 학습일 또는 하루 목표의 형식이 올바르지 않아요.');
      const restoredExam = json.exam === undefined ? examState : json.exam;
      if (!Core.validExamState(restoredExam)) throw new BackupError('문제 학습 기록의 형식이 올바르지 않아요.');
      // Backups made before mock tests existed keep the current mock records.
      const restoredMock = json.mock === undefined ? mockState : mergeMockBackup(json.mock, json.mockStorageSchema, loadMockState());
      if (!Core.validMockState(restoredMock)) throw new BackupError('모의고사 기록의 형식이 올바르지 않아요.');
      const hasExtra = Object.prototype.hasOwnProperty.call(json,'extraPractice');
      if (hasExtra && !LearningBank.validBackup(json.extraPractice)) throw new BackupError('문법·회화 기록의 형식이 올바르지 않아요.');
      if (!confirm('백업으로 복원할까요? 백업에 포함된 학습 기록과 가져온 단어장이 교체됩니다.')) return;
      // Feed the validated payload through Core's storage boundary as well.
      const restored = Core.loadState({getItem:key => key === LEGACY_LEARNING_KEY ? JSON.stringify(value) : null, setItem:() => {}});
      // Backups from before review scheduling carry only "known" words.
      Core.seedReviews(restored, Core.localDay());
      if(value.clozeUnknown===undefined)restored.clozeUnknown={...state.clozeUnknown};
      const previous = state, previousExam = examState, previousMock = mockState;
      const before = [...studyKeys(), EXAM_KEY, ...mockStorageKeys, ...(hasExtra?[LearningBank.KEY]:[])].map(key => [key, storage.getItem(key)]);
      state = restored;
      state.settings = value.settings || {autoSpeak:false};
      try {
        storage.setItem(EXAM_KEY, JSON.stringify(restoredExam));
        if (json.mock !== undefined) replaceMockState(restoredMock);
        if (hasExtra) LearningBank.replaceBackup(json.extraPractice);
        if (!persist({replaceState:true})) throw new Error('Restore unavailable');
      } catch (_) {
        state = previous;
        examState = previousExam;
        mockState = previousMock;
        for (const [key, raw] of before) try { if (raw === null) storage.removeItem(key); else storage.setItem(key, raw); } catch (_) { /* Keep the save error visible. */ }
        toast('백업을 저장하지 못했어요. 저장 공간과 브라우저 설정을 확인해 주세요.');
        return;
      }
      examState = restoredExam;
      mockState = restoredMock;
      stopExamAudio(); examSession = null;
      stopMock(); mockRun = null;
      session = null; render(); toast('백업을 복원했어요.');
    } catch (error) {
      const reason = error instanceof SyntaxError ? 'JSON 형식이 아니에요. 백업 JSON 파일을 선택해 주세요.'
        : error instanceof BackupError ? error.message : '파일을 읽거나 복원하지 못했어요. 백업 파일을 다시 확인해 주세요.';
      toast(`백업을 복원하지 못했어요. ${reason}`);
    }
  }



  document.addEventListener('click',event => {
    if(!event.target.closest?.('[data-action="reset-extra-practice"]'))return;
    if(!confirm('문법·회화 기록과 진행 중인 세트만 지울까요? 토익과 단어장 기록은 유지돼요.'))return;
    try { LearningBank.reset(); } catch (_) { toast('문법·회화 기록을 지우지 못했어요.'); return; }
    toast('문법·회화 기록을 초기화했어요.');
  });
