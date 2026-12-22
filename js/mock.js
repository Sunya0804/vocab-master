/* Mock tests: full TOEIC tests (questions/mock/mock-N.json) with continuous LC audio, a 75-minute RC timer,
   an answer sheet, approximate scores and resumable progress. Screens reuse the part renderers in exam.js. */
  'use strict';
  const MOCK_KEY = 'vocab-master-mock';
  let mockListOpen = false;
  // shared.js's Core is only assigned in init(); read the global core.js already set so all tests list.
  const MOCK_TESTS = Array.from({length:globalThis.Core?.mockTestCount ?? 20}, (_, i) => i + 1);
  const MOCK_COUNTS = {1:6, 2:25, 3:13, 4:10, 5:30, 6:4, 7:15};
  const MOCK_RC_MS = 75 * 60 * 1000;
  // Silence after each Part 1/2 item and after each Part 3/4 question, as on the test.
  const MOCK_GAP = {item:5000, question:8000};
  // The release includes complete files for every listed round. Read the selected bank on demand.
  const mockBanks = Object.fromEntries(MOCK_TESTS.map(n => [n, {status:'available', units:[], items:[]}]));
  let mockState = {attempts:[], progress:{}}, mockRun = null;
  let mockAudioGeneration = 0, mockAudioTimer, mockVoiceCleanup = null, mockMediaCleanup = null, mockClock;

  // Older tabs validate whole partitions against the rounds they know. Keep
  // each published range in a separate key so those tabs can still save.
  const MOCK_LEGACY_LIMIT = 145;
  const MOCK_WAVE2_LIMIT = 200;
  const MOCK_STORAGE_SCHEMA = 3;
  const MOCK_NEW_KEY = 'vocab-master-mock-wave2';
  const MOCK_WAVE3_KEY = 'vocab-master-mock-wave3';
  const mockStorageKeys = [MOCK_KEY, MOCK_NEW_KEY, MOCK_WAVE3_KEY];
  const mockKeyFor = test => Number(test) <= MOCK_LEGACY_LIMIT ? MOCK_KEY
    : Number(test) <= MOCK_WAVE2_LIMIT ? MOCK_NEW_KEY : MOCK_WAVE3_KEY;

  function readMockPartition(key, forWrite = false) {
    let raw;
    try {
      raw = storage.getItem(key);
      if (!raw) return {attempts:[], progress:{}};
      const value = JSON.parse(raw);
      if (!Core.validMockState(value)) throw new Error('Invalid mock state');
      return value;
    } catch (error) {
      // Never replace unreadable history with an empty partition on a write.
      if (forWrite) throw error;
      if (raw) try { storage.setItem(key + '-corrupt', raw); } catch (_) { /* Keep the current storage. */ }
      return {attempts:[], progress:{}};
    }
  }

  function loadMockState() {
    const partitions = mockStorageKeys.map(readMockPartition);
    return {attempts:partitions.flatMap(value => value.attempts).sort((a,b) => a.at-b.at),
      progress:Object.assign({}, ...partitions.map(value => value.progress))};
  }

  function mergeMockBackup(value, schema, current) {
    if (value === undefined) return current;
    if (!Core.validMockState(value) || schema === MOCK_STORAGE_SCHEMA) return value;
    // A backup can replace only the published rounds it knew about. Honor
    // explicit later rounds in an unversioned or preview backup as well.
    const recorded = new Set([...value.attempts.map(a => a.test), ...Object.keys(value.progress).map(Number)]);
    const limit = schema === 2 || [...recorded].some(test => test > MOCK_LEGACY_LIMIT)
      ? MOCK_WAVE2_LIMIT : MOCK_LEGACY_LIMIT;
    const keep = test => test > limit && !recorded.has(test);
    const attempts = current.attempts.filter(a => keep(a.test));
    const drafts = Object.entries(current.progress).filter(([test]) => keep(Number(test)));
    return {attempts:[...value.attempts, ...attempts].sort((a,b) => a.at-b.at),
      progress:{...value.progress, ...Object.fromEntries(drafts)}};
  }

  function replaceMockState(value) {
    for (const key of mockStorageKeys) storage.setItem(key, JSON.stringify({
      attempts:value.attempts.filter(a => mockKeyFor(a.test) === key),
      progress:Object.fromEntries(Object.entries(value.progress).filter(([test]) => mockKeyFor(test) === key))
    }));
  }

  const newMockId = () => globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2);
  // Old drafts have no ID. All tabs resuming the same RC deadline must agree.
  const mockAttemptId = (test, p) => p.attemptId || 'legacy-' + test + '-' + p.rcEndsAt;
  function saveMockState(test, attempt = null) {
    const key = mockKeyFor(test), p = mockState.progress[test];
    if (!p) return false;
    const draft = {...p, answers:{...p.answers}}, id = mockAttemptId(test, draft);
    const write = () => {
      const latest = readMockPartition(key, true);
      const submitted = latest.attempts.some(a => a.test === test && a.attemptId === id);
      if (attempt) {
        if (!submitted) latest.attempts.push(attempt);
        const current = latest.progress[test];
        if (current && mockAttemptId(test, current) === id) delete latest.progress[test];
      } else {
        if (submitted) return true;
        latest.progress[test] = draft;
      }
      storage.setItem(key, JSON.stringify(latest));
      if (attempt) {
        mockState.attempts = mockState.attempts.filter(a => mockKeyFor(a.test) !== key)
          .concat(latest.attempts).sort((a,b) => a.at-b.at);
        if (mockState.progress[test] === p) {
          if (latest.progress[test]) mockState.progress[test] = latest.progress[test];
          else delete mockState.progress[test];
        }
      }
      try { globalThis.CloudSync?.changed(); }
      catch (_) { toast('기기에 저장했지만 동기화를 시작하지 못했어요.'); }
      return true;
    };
    const failed = () => {
      toast('모의고사 기록을 저장하지 못했어요. 저장 공간을 확인해 주세요.');
      return false;
    };
    // Serialize the entire read/modify/write across tabs sharing this storage key.
    try {
      const locks = globalThis.navigator?.locks;
      return locks ? locks.request(key, write).catch(failed) : write();
    } catch (_) { return failed(); }
  }

  const validMockChoiceOrder = q => q.choiceOrder === undefined || Array.isArray(q.choiceOrder)
    && q.choiceOrder.length === q.choices.length && new Set(q.choiceOrder).size === q.choices.length
    && q.choiceOrder.every(index => Number.isInteger(index) && index >= 0 && index < q.choices.length);

  function validMockTest(data, n) {
    return isObject(data) && data.version === 1 && data.test === n && isObject(data.parts)
      && (data.revision === undefined || Number.isSafeInteger(data.revision) && data.revision > 0)
      && Object.entries(MOCK_COUNTS).every(([key, count]) => {
        const part = Number(key), list = data.parts[key], id = new RegExp(`^m-p${part}-${n}-\\d+$`);
        return Array.isArray(list) && list.length === count
          && list.every(item => EXAM_PARTS[part].sets
            ? validExamSet(item, part, id) && item.questions.every(validMockChoiceOrder)
            : validExamQuestion(item, part, id) && validMockChoiceOrder(item));
      });
  }

  // Stored answers use the original choice indices. Present the same reordered choices in the
  // question, narration, answer sheet and review, including when resuming an older attempt.
  function orderMockChoices(q) {
    const {choiceOrder:order} = q;
    if (!order) return q;
    const letterFor = value => String.fromCharCode(65 + order.indexOf(value.charCodeAt(0) - 65));
    // A reviewed explanation may explicitly enumerate all the choices. Remap
    // those references together. For older, unmarked prose only the leading
    // label is known to be an option, not chart codes or grammar variables.
    const refs = q.explainChoiceRefs === true ? /\(([A-D])\)/g : /^\(([A-D])\)/;
    const explain = q.explain.replace(refs, (match, value) =>
      value.charCodeAt(0) - 65 < order.length ? `(${letterFor(value)})` : match);
    const ko = Array.isArray(q.ko?.choices) ? {...q.ko, choices:order.map(index => q.ko.choices[index])} : q.ko;
    return {...q, choices:order.map(index => q.choices[index]), ko, explain, answer:order.indexOf(q.answer)};
  }

  const pickedMockChoice = (item, answers) => {
    const index = answers[item.no];
    return index === undefined || !item.q.choiceOrder ? index : item.q.choiceOrder.indexOf(index);
  };

  // Units are what one screen shows: a Part 1/2/5 question or a Part 3/4/6/7 set. items[no] maps test numbers 1-200.
  function mockUnits(data) {
    const units = [], items = [null];
    for (const part of [1, 2, 3, 4, 5, 6, 7]) for (const source of data.parts[part]) {
      const entry = source.questions ? {...source, questions:source.questions.map(orderMockChoices)} : orderMockChoices(source);
      const unit = {part, entry, first:items.length, section:part <= 4 ? 'lc' : 'rc'};
      (entry.questions || [entry]).forEach((q, qi) => items.push({no:items.length, part, q, qi, unit, storedAnswer:q.choiceOrder?.[q.answer] ?? q.answer}));
      unit.last = items.length - 1;
      units.push(unit);
    }
    return {units, items};
  }

  async function loadMockTest(n) {
    const bank = mockBanks[n];
    if (bank.status === 'loading' || bank.status === 'ready') return;
    bank.status = 'loading';
    try {
      const response = await fetch(`./questions/mock/mock-${n}.json`);
      if (response.status === 404) { bank.status = 'empty'; return; }
      if (!response.ok) throw new Error('Unavailable');
      const data = await response.json();
      if (!validMockTest(data, n)) throw new Error('Invalid mock test');
      const {units, items} = mockUnits(data);
      if (items.length !== 201) throw new Error('A mock test has 200 questions');
      Object.assign(bank, {status:'ready', revision:data.revision ?? 0, hosted:n === 1 ? globalThis.PilotListening?.toeic(data) : null, units, items, lc:units.filter(u => u.section === 'lc'), rc:units.filter(u => u.section === 'rc')});
    } catch (_) { bank.status = 'error'; }
    finally { if (location.hash === '#/exam' || location.hash.startsWith(`#/exam/mock/${n}`)) render(); }
  }

  // Home/results statistics may open many old banks. Fetch recording metadata only for
  // the round actually visited, not all those entries in the user's exam history.
  function prepareMockRecording(n,bank){
    const catalog=globalThis.ListeningCatalog;
    if(!catalog||bank.hosted||bank.recordingRequested)return;
    bank.recordingRequested=true;
    catalog.match('en-mock-'+n,bank.lc.map(u=>({id:u.entry.id,part:u.part,number:u.first,input:catalog.enInput(u.part,u.entry)}))).then(matched=>{
      // Keep uncovered questions on the device voice. Without TTS, expose the recorded
      // timed exam only when all questions are present; never strand the learner mid-round.
      const complete=matched.size===bank.lc.length;
      if(!matched.size||!complete&&!supportsSpeech)return;
      bank.hosted={matched,complete};
      if(!new RegExp('^#/exam/mock/'+n+'(?:/|$)').test(location.hash))return;
      if(mockRun?.test===n&&!mockRun.hostedFailed&&!mockRun.playing)mockRun.fallback=false;
      if(!mockRun?.playing)render();
    }).catch(()=>{});
  }
  const choiceCount = part => part === 2 ? 3 : 4;
  const letter = index => String.fromCharCode(65 + index);
  const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const day = at => new Date(at).toLocaleDateString('ko-KR', {month:'long', day:'numeric'});
  const attemptsFor = n => mockState.attempts.filter(a => a.test === n);
  const scoreOf = attempt => ({lc:Core.mockScore(attempt.lc), rc:Core.mockScore(attempt.rc)});

  function jumpToMock(form) {
    const input = form.querySelector('#mock-jump-round');
    const note = form.querySelector('#mock-jump-note');
    const value = input.value.trim(), round = Number(value);
    if (!/^[0-9]{1,3}$/.test(value) || !Object.hasOwn(mockBanks, round)) {
      input.setAttribute('aria-invalid', 'true');
      note.textContent = `1~${MOCK_TESTS.length} 사이의 회차 번호를 입력해 주세요.`;
      input.focus();
      return;
    }
    input.removeAttribute('aria-invalid');
    note.textContent = '';
    location.hash = `#/exam/mock/${round}`;
  }

  function renderMockHome() {
    for (const n of new Set(mockState.attempts.map(a => a.test))) {
      if (['idle', 'available'].includes(mockBanks[n].status)) void loadMockTest(n);
    }
    return `<section class="mock-home" aria-labelledby="mock-title"><h2 id="mock-title">실전 모의고사</h2><p class="exam-note">200문항 · LC 약 45분 음성이 이어서 나오고 RC는 75분이에요. 모두 새로 쓴 문제예요.</p>
      <form id="mock-jump-form" class="mock-jump-form"><label class="sr-only" for="mock-jump-round">회차 번호</label><div class="mock-jump-fields">
        <input id="mock-jump-round" inputmode="numeric" autocomplete="off" aria-describedby="mock-jump-note" placeholder="1~${MOCK_TESTS.length}"><button type="submit" class="secondary">이동</button>
      </div><p id="mock-jump-note" role="status"></p></form>
      <div class="mock-rounds">${mockRoundList()}</div></section>${renderMockWeakness()}`;
  }

  const phoneRounds = globalThis.matchMedia?.('(max-width:599px)');
  const compactRounds = globalThis.matchMedia?.('(max-width:899px)');
  // Reflow only the round links when a foldable opens. Leave form input and filters intact.
  function resizeMockRounds() {
    const rounds = document.querySelector('.mock-rounds');
    if (!rounds) return;
    const focus = rounds.contains(document.activeElement) ? document.activeElement : null;
    rounds.innerHTML = mockRoundList();
    if (focus) {
      const link = focus.href && [...rounds.querySelectorAll('a')].find(a => a.href === focus.href);
      const target = link?.getClientRects().length ? link : rounds.querySelector('summary');
      target?.focus({preventScroll:true});
    }
  }
  phoneRounds?.addEventListener?.('change', resizeMockRounds);
  compactRounds?.addEventListener?.('change', resizeMockRounds);

  function mockRoundList() {
    // Tests in progress or already taken stay visible, topped up to one row (two on phones); the rest fold away.
    const touched = n => mockState.progress[n] || attemptsFor(n).length;
    const limit = phoneRounds?.matches ? 4 : compactRounds?.matches ? 3 : 5;
    const shown = MOCK_TESTS.filter(touched);
    for (const n of MOCK_TESTS) if (shown.length < limit && !shown.includes(n)) shown.push(n);
    shown.sort((a, b) => a - b);
    const rest = MOCK_TESTS.filter(n => !shown.includes(n));
    return `${mockCards(shown)}${rest.length ? `<details class="mock-more" data-mock-more${mockListOpen ? ' open' : ''}><summary>나머지 ${rest.length}회 펼쳐 보기</summary>${mockCards(rest)}</details>` : ''}`;
  }

  function mockCards(tests) {
    return `<div class="mock-cards">${tests.map(n => {
        const bank = mockBanks[n], latest = attemptsFor(n).at(-1), progress = mockState.progress[n];
        const empty = bank.status === 'empty';
        const status = empty ? '준비 중' : progress ? `이어 풀기 · ${Object.keys(progress.answers).length}/200` : '응시하기';
        const score = latest && scoreOf(latest);
        return `<div class="mock-card${progress ? ' is-active' : ''}${empty ? ' is-empty' : ''}" data-mock-test="${n}">${empty ? `<span class="mock-card-title">${n}회</span>` : `<a class="mock-card-title" href="#/exam/mock/${n}">${n}회</a>`}
          ${!score || progress ? `<span class="mock-card-status">${status}</span>` : ''}${score ? `<a class="mock-card-score" href="#/exam/mock/${n}/result" title="${day(latest.at)} 최근 결과">${score.lc + score.rc}점 · 결과 보기</a>` : ''}</div>`;
      }).join('')}</div>`;
  }

  // The five weakest types stay visible; the rest fold away so a phone screen is not one long list.
  function renderWeakTypes(rows) {
    const list = items => `<ul class="mock-weak-types">${items.map(r => `<li><div><strong>Part ${r.part} · ${escape(EXAM_TYPES[r.type] || r.type)}</strong><p>${r.right} / ${r.total}문항 정답 · ${r.accuracy}%</p></div><button data-action="exam-type-start" data-part="${r.part}" data-type="${escape(r.type)}" aria-label="Part ${r.part} ${escape(EXAM_TYPES[r.type] || r.type)} 유형 연습">이 유형 연습</button></li>`).join('')}</ul>`;
    const rest = rows.slice(5);
    return list(rows.slice(0, 5)) + (rest.length ? `<details class="mock-weak-more"><summary>나머지 ${rest.length}개 유형 보기</summary>${list(rest)}</details>` : '');
  }

  function renderMockWeakness() {
    if (!mockState.attempts.length) return '';
    const stats = Core.mockWeakness(mockState.attempts, Object.fromEntries(MOCK_TESTS.filter(n => mockBanks[n].status === 'ready').map(n => [n, mockBanks[n].items])));
    const pending = [...new Set(mockState.attempts.map(a => a.test))].some(n => mockBanks[n].status === 'loading');
    const missing = stats.included < mockState.attempts.length;
    const weak = stats.types.filter(r => r.right < r.total).slice(0, 6);
    return `<section class="exam-card mock-weakness"><h3>약한 유형</h3><p class="exam-note">전체 응시 기록 ${stats.included}건 합산 · 정답률이 낮은 순서예요.${pending ? ' 나머지 기록을 불러오는 중이에요.' : ''}</p>
      ${weak.length ? renderWeakTypes(weak) : `<p>${pending ? '유형별 기록을 분석하고 있어요.' : stats.included ? '분석한 기록에서 모든 유형을 맞혔어요.' : '분석할 문제를 불러오지 못했어요.'}</p>`}
      ${missing && !pending ? '<p class="exam-note">일부 회차를 불러오지 못해 합산에서 제외했어요.</p><button data-action="mock-weak-retry">분석 다시 불러오기</button>' : ''}</section>`;
  }

  // ---- runner ----

  const progressOf = n => mockState.progress[n];
  const mockSubmissions = new WeakMap();
  const mockExpired = p => p.section === 'rc' && Date.now() >= p.rcEndsAt;
  const unitsOf = (bank, section) => section === 'lc' ? bank.lc : bank.rc;
  const differentMockRevision = (record, bank) => (record.revision ?? 0) !== (bank.revision ?? 0);
  const mockRevisionNotice = (record, bank, draft = false) => !differentMockRevision(record, bank) ? ''
    : `<p class="exam-note mock-revision-note">${draft
        ? '이어서 풀던 회차와 현재 문제판이 달라요. 저장된 선택은 유지되지만 일부 문제·보기 표현이나 순서가 달라졌을 수 있어요. 원하면 처음부터 다시 풀 수 있어요.'
        : '응시 당시와 현재 문제판이 달라요. 제출 당시 점수와 선택 기록은 유지되고, 아래 복습에는 현재 문제·보기·해설이 표시돼요.'}</p>`;

  // Load only the six images belonging to the chosen exam, before timed audio.
  const readyMockPhotos = new Set(), pendingMockPhotos = new Map();
  const startingMocks = new Set();
  function ensureMockPhoto(path) {
    if (readyMockPhotos.has(path)) return Promise.resolve(true);
    if (pendingMockPhotos.has(path)) return pendingMockPhotos.get(path);
    const img = new Image();
    const load = new Promise(resolve => {
      let timer, settled = false;
      const finish = ok => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        img.onload = img.onerror = null;
        if (ok) readyMockPhotos.add(path);
        resolve(ok);
      };
      timer = setTimeout(() => finish(false), 12000);
      img.onerror = () => finish(false);
      img.onload = () => finish(img.naturalWidth > 0);
      img.src = path;
    }).finally(() => pendingMockPhotos.delete(path));
    pendingMockPhotos.set(path, load);
    return load;
  }
  async function verifyMockPhotos(n) {
    const entries = mockBanks[n].lc.filter(unit => unit.part === 1);
    return (await Promise.all(entries.map(unit => ensureMockPhoto(unit.entry.image)))).every(Boolean);
  }
  async function startMock(n) {
    if (!MOCK_TESTS.includes(n) || mockBanks[n].status !== 'ready' || startingMocks.has(n)) return;
    if (progressOf(n) && !confirm(`${n}회 진행 기록을 지우고 처음부터 시작할까요?`)) return;
    if (n > MOCK_LEGACY_LIMIT) {
      const routeBeforeCheck = location.hash;
      startingMocks.add(n);
      let ready = false;
      try { ready = await verifyMockPhotos(n); }
      finally { startingMocks.delete(n); }
      if (location.hash !== routeBeforeCheck) return;
      if (!ready) {
        toast('Part 1 그림 6장을 모두 불러와야 시작할 수 있어요. 연결을 확인하고 다시 시도해 주세요.');
        return;
      }
    }
    stopMock();
    mockState.progress[n] = {attemptId:newMockId(), answers:{}, section:'lc', unit:0, rcEndsAt:null, revision:mockBanks[n].revision ?? 0};
    saveMockState(n);
    const route = `#/exam/mock/${n}`;
    mockRun = null;
    if (location.hash !== route) { location.hash = route; return; }
    render();
    playMock();
  }

  function renderMock(n, view) {
    if (!MOCK_TESTS.includes(n)) return empty('모의고사를 찾을 수 없어요', '문제 홈에서 회차를 다시 선택해 주세요.', '#/exam', '문제 홈');
    const bank = mockBanks[n];
    if (bank.status === 'empty') return empty(`실전 모의고사 ${n}회는 준비 중이에요`, '문제를 만들고 있어요. 다른 회차를 선택해 주세요.', '#/exam', '문제 홈');
    if (bank.status === 'error') return `${back('#/exam', '문제 홈')}<div class="empty-state"><h1>모의고사를 불러오지 못했어요</h1><p>연결을 확인한 뒤 다시 시도해 주세요. 한 번 연 회차는 오프라인에서도 열려요.</p><button class="primary" data-action="mock-reload" data-test="${n}">다시 불러오기</button></div>`;
    if (bank.status !== 'ready') { void loadMockTest(n); return '<div class="empty-state" aria-busy="true"><h1>모의고사를 준비하고 있어요</h1><p>문제를 불러오는 중</p></div>'; }
    prepareMockRecording(n,bank);
    if (view === 'result') return renderMockResult(n);
    if (!mockRun || mockRun.route !== location.hash) mockRun = {route:location.hash, test:n, playing:false, status:'', fallback:!supportsSpeech && !bank.hosted, sheet:false};
    if (view === 'retry') return renderMockRetry(n);
    const p = progressOf(n);
    if (!p) return renderMockIntro(n);
    const status = mockSubmissions.get(p);
    if (status === 'failed') return `<section class="mock-intro"><h1 role="alert">답안을 저장하지 못했어요</h1><p>답안은 이 탭에 남아 있어요. 창을 닫지 말고 저장 공간을 확인한 뒤 다시 제출해 주세요.</p><button class="primary full" data-action="mock-submit">다시 제출</button></section>`;
    if (status || mockExpired(p)) {
      if (!status) setTimeout(() => {
        if (progressOf(n) === p && !mockSubmissions.has(p) && mockExpired(p)) submitMock(n, true);
      });
      return '<div class="empty-state" role="status"><h1>답안을 제출하고 있어요</h1></div>';
    }
    if (p.section === 'rc') startMockClock(n);
    const revised = differentMockRevision(p, bank);
    const units = p.section === 'rc-intro' ? [] : unitsOf(bank, p.section);
    const unit = units[p.unit];
    const progress = unit && !mockRun.sheet ? mockProgress(bank, unit, p) : null;
    const top = `${back('#/exam', '문제 홈')}${mockRevisionNotice(p, bank, true)}${revised ? `<p><button class="secondary" data-action="mock-start" data-test="${n}">이 문제판으로 다시 시작</button></p>` : ''}<div class="session-top mock-top"><span class="pill">${n}회 · ${p.section === 'lc' ? 'LC' : 'RC'}</span>
      ${progress?.parts || ''}
      ${p.section === 'rc' ? `<p class="mock-timer" role="timer" aria-label="남은 시간"><span>남은 시간 </span><svg class="mock-watch" width="0" height="0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/></svg><span id="mock-timer">${clock(p.rcEndsAt - Date.now())}</span></p>` : ''}
      <div class="mock-tools">${p.section === 'rc' && !mockRun.sheet ? renderMockNav(units, p) : ''}<button data-action="mock-sheet" aria-pressed="${mockRun.sheet}">${mockRun.sheet ? '문제 보기' : '답안지'}</button>${p.section === 'rc' ? '<button class="primary" data-action="mock-submit">제출<span hidden>하기</span></button>' : ''}</div></div>`;
    if (mockRun.sheet) return top + renderMockSheet(n, p);
    if (p.section === 'rc-intro') return `${top}<section class="mock-intro"><h1>LC가 끝났어요</h1><p>LC ${Object.keys(p.answers).filter(no => no <= 100).length}/100문항에 답했어요. 이제부터 LC 답은 바꿀 수 없어요.</p>${mockTimeNotice}<p>시간이 0이 되면 자동으로 제출돼요.</p><button class="primary full" data-action="mock-rc">RC 시작 (75분)</button></section>`;
    return `${top}${meter(p.unit, units.length, `${p.section.toUpperCase()} 진행`)}${p.section === 'lc' ? renderMockLcControls() : ''}
      <section class="exam-question mock-unit" data-unit="${unit.first}">${renderMockUnit(n, unit, p)}${progress?.sheet || ''}</section>${p.section === 'lc' ? renderMockNav(units, p) : progress.nav}`;
  }

  // Keep the compact sheet in sync with the full sheet, including after a resize.
  function mockProgress(bank, unit, p) {
    const section = bank.items.filter(item => item?.unit.section === p.section);
    const answered = item => p.answers[item.no] !== undefined;
    const parts = [...new Set(section.map(item => item.part))].map(part => {
      const items = section.filter(item => item.part === part);
      return `<div style="flex-grow:${items.length}"${part === unit.part ? ' aria-current="step"' : ''}>
        ${meter(items.filter(answered).length, items.length, `Part ${part} 답한 문항`)}<span>P${part}</span></div>`;
    }).join('');
    const items = section.filter(item => item.part === unit.part);
    const current = items.find(item => item.unit === unit && !answered(item))?.no ?? unit.first;
    const count = `${section.filter(answered).length} / ${section.length}`;
    const sheet = p.section === 'rc' ? `<aside hidden class="mock-quick-sheet" aria-label="현재 파트 답안지">
      <h2>답안지 <small>${count}</small></h2>
      <p>Part ${unit.part} · ${items[0].no}–${items.at(-1).no}</p>
      <div class="mock-numbers">${items.map(item => {
        return `<button data-action="mock-goto" data-no="${item.no}" class="${answered(item) ? 'is-answered' : ''}"${item.no === current ? ' aria-current="true"' : ''}
          aria-label="${item.no}번 · ${answered(item) ? '답 고름' : '안 푼 문제'}${item.no === current ? ' · 현재 문항' : ''}">${item.no}</button>`;
      }).join('')}</div>
      <p class="mock-key"><span class="is-answered">답 고름</span><span>안 푼 문제</span><span>현재 문항</span></p>
    </aside>` : '';
    const title = `모의고사 ${mockRun.test}회 <span>· ${p.section === 'rc' ? 'Reading' : 'Listening'}</span>`;
    const heading = `<div hidden class="mock-heading">${title}</div><a hidden class="mock-mobile-heading" href="#/exam" aria-label="모의고사 ${mockRun.test}회 · 문제 홈으로">${title}</a>`;
    const nav = p.section === 'rc' ? mockMobileNav(bank.rc, unit, p, count) : '';
    return {parts:`${heading}<div hidden class="mock-parts">${parts}</div>`, sheet, nav};
  }

  function mockMobileNav(units, unit, p, count) {
    const move = step => {
      const label = `${step < 0 ? '이전' : '다음'} ${unit.part === 5 ? '문항' : '지문'}`;
      return `<button data-action="mock-move" data-step="${step}" aria-label="${label}" ${units[p.unit + step] ? '' : 'disabled'}>
        <span>${label}</span><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="${step < 0 ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'}"/></svg></button>`;
    };
    return `<div hidden class="mock-mobile-nav">${move(-1)}<button data-action="mock-sheet">답안지 <span>${count}</span></button>${move(1)}</div>`;
  }

  const mockTimeNotice = '<p class="exam-note">RC 75분은 화면을 나가도 계속 흘러요.</p>';
  function renderMockIntro(n) {
    const latest = attemptsFor(n).at(-1);
    return `${back('#/exam', '문제 홈')}${intro('', `실전 모의고사 ${n}회`, '200문항 · 약 2시간')}<section class="mock-intro">
      <ul><li><strong>LC 100문항 · 약 45분</strong> 시험처럼 음성이 끊김 없이 이어져요. 문항마다 다시 듣기는 없고 전체 일시정지만 있어요.</li>
      <li><strong>RC 100문항 · 75분</strong> 문항 사이를 자유롭게 오가요. 시간이 0이 되면 자동으로 제출돼요.</li>
      <li><strong>답안지</strong> 언제든 답을 확인하고, 안 푼 문항을 찾을 수 있어요.</li><li><strong>이어 풀기</strong> 중간에 나가도 이어서 풀 수 있어요.</li></ul>
      ${mockTimeNotice}
      ${mockBanks[n].hosted ? (mockBanks[n].hosted.complete===false ? '<p class="exam-note">녹음이 있는 문항은 녹음으로, 나머지는 기기 음성으로 들어요.</p>' : '<p class="exam-note">이 회차는 미리 제작한 영어 음원으로 들어요.</p>') : !supportsSpeech ? '<p class="exam-note">이 기기는 음성을 재생할 수 없어 LC 대본을 화면에 보여 줘요.</p>' : ''}
      <button class="primary full" data-action="mock-start" data-test="${n}">시작하기</button>${latest ? `<a class="button-link full" href="#/exam/mock/${n}/result">최근 결과 보기</a>` : ''}</section>`;
  }

  function renderMockLcControls() {
    const fallback = mockRun.fallback;
    return `<div class="button-row exam-audio-controls">${fallback ? '' : `<button id="mock-play" class="secondary" data-action="${mockRun.playing ? 'mock-pause' : 'mock-play'}">${icon(mockRun.playing ? 'pause' : 'play')} ${mockRun.playing ? '전체 일시정지' : '듣기 계속'}</button>`}</div>
      <p id="mock-status" class="exam-note exam-audio-status" aria-live="polite">${fallback ? '음성을 재생할 수 없어 대본을 표시해요 · 다음을 눌러 넘어가요' : escape(mockRun.status || '듣기 계속을 누르면 이 문항부터 이어서 읽어요')}</p>`;
  }

  // Previous/next: in the RC toolbar (always visible above the two-column panes); in LC below the script, only when it
  // replaces the audio.
  function renderMockNav(units, p) {
    if (p.section === 'lc' && !mockRun.fallback) return '';
    const lastUnit = p.unit === units.length - 1;
    const buttons = `<button data-action="mock-move" data-step="-1" aria-label="이전 문항" ${p.unit === 0 ? 'disabled' : ''}>${icon('arrow-left')} 이전</button>
      ${lastUnit && p.section === 'lc' ? '<button class="primary" data-action="mock-lc-end">LC 마치기</button>' : `<button class="secondary" data-action="mock-move" data-step="1" aria-label="다음 문항" ${lastUnit ? 'disabled' : ''}>다음 ${icon('arrow-right')}</button>`}`;
    return p.section === 'rc' ? buttons : `<div class="button-row mock-nav">${buttons}</div>`;
  }

  // LC answers can change only during LC; RC answers only during RC.
  const mockLocked = (no, p) => no <= 100 ? p.section !== 'lc' : p.section !== 'rc';

  function mockChoices(item, p, withText) {
    const picked = pickedMockChoice(item, p.answers), locked = mockLocked(item.no, p) || (p === mockRun?.retry && picked !== undefined);
    return `<div class="choices ${withText ? 'exam-set-choices' : `exam-letter-choices${item.part === 1 ? ' is-four' : ''}`}">${item.q.choices.map((text, index) =>
      `<button id="mock-choice-${item.no}-${index}" class="choice exam-choice ${picked === index ? 'is-picked' : ''}" data-action="mock-answer" data-no="${item.no}" data-index="${index}" aria-pressed="${picked === index}" aria-label="${item.no}번 (${letter(index)})${withText ? ` ${escape(text)}` : ''}" ${locked ? 'disabled' : ''}><span class="choice-number">${withText ? `(${letter(index)})` : letter(index)}</span>${withText ? `<span class="choice-text" lang="en">${escape(text)}</span>` : ''}</button>`).join('')}</div>`;
  }

  // Change only the visible pane. Keep the passage, choices and their scroll positions mounted.
  globalThis.document?.addEventListener?.('click', event => {
    const nextRetry = event.target.closest('[data-mock-next]');
    if (nextRetry) return advanceMockRetry(Number(nextRetry.dataset.mockNext));
    const control = event.target.closest('[data-mock-pane]');
    if (!control) return;
    const unit = control.closest('.mock-unit');
    const selected = unit.querySelector('.mock-switch [aria-pressed="true"]');
    const next = unit.querySelector(`.mock-switch [data-mock-pane="${control.dataset.mockPane}"]`);
    if (selected === next) return;
    selected.dataset.scroll = window.scrollY;
    selected.setAttribute('aria-pressed', 'false');
    next.setAttribute('aria-pressed', 'true');
    next.focus({preventScroll:true});
    window.scrollTo(0, Number(next.dataset.scroll || 0));
  });

  function mockReadingSwitch(unit, current) {
    const range = current?.no ?? `${unit.first}–${unit.last}`;
    const {passages, passageType} = unit.entry;
    const type = passages?.[0].type ?? passageType;
    const names = {email:'이메일', memo:'메모', notice:'공지', article:'기사', letter:'편지', advertisement:'광고',
      webpage:'웹페이지', text:'문자', chat:'대화', form:'양식', invitation:'초대장'};
    const label = passages?.length > 1 ? `지문 ${passages.length}개` : `${names[type] || EXAM_P7_KINDS[type] || ''} 지문`;
    return `<div hidden class="mock-switch" role="group" aria-label="보기 전환">
        <button data-mock-pane="passage" aria-pressed="false" aria-controls="mock-passage">지문</button>
        <button data-mock-pane="questions" aria-pressed="true" aria-controls="mock-questions">문제 ${range}</button>
      </div><div hidden class="mock-passage-link"><span>${range}번 · ${escape(label)}</span>
        <button data-mock-pane="passage" aria-controls="mock-passage">지문 보기</button></div>`;
  }

  function renderMockUnit(n, unit, p) {
    const items = p.current ? [p.current] : mockBanks[n].items.slice(unit.first, unit.last + 1);
    const entry = unit.entry, fallback = mockRun.fallback;
    const title = item => `<h2 class="mock-question-title"><span class="exam-set-number">${item.no}.</span> ${item.part === 6 ? '빈칸' : `<span lang="en">${escape(item.q.q)}</span>`}</h2>`;
    if (unit.part === 1) return `<h1 class="mock-number">${unit.first}.</h1><img class="exam-photo" src="${escape(entry.image)}" alt="${escape(entry.alt)}" width="1024" height="768">${fallback ? renderExamScript(entry, false) : ''}${mockChoices(items[0], p, false)}`;
    if (unit.part === 2) return `<h1 class="mock-number">${unit.first}.</h1><p class="exam-instruction">질문과 세 응답을 듣고 알맞은 답을 고르세요</p>${fallback ? renderExamScript(entry, false) : ''}${mockChoices(items[0], p, false)}`;
    if (unit.part === 5) return `<h1 class="mock-number">${unit.first}.</h1><p class="exam-stem" lang="en">${entry.q.split('-------').map(escape).join('<span class="exam-blank"><span aria-hidden="true">-------</span><span class="sr-only">빈칸</span></span>')}</p>${mockChoices(items[0], p, true)}`;
    const questions = `<ol class="exam-set-questions">${items.map(item => `<li class="exam-set-question">${title(item)}${mockChoices(item, p, true)}</li>`).join('')}</ol>`;
    if (unit.part <= 4) return `<p class="exam-set-direction" lang="en">${p.current ? `Question ${p.current.no} refers` : `Questions ${unit.first}–${unit.last} refer`} to the following ${EXAM_TALKS[entry.talkType]}${entry.graphic ? ' and graphic' : ''}.</p>
      ${fallback ? renderSetScript(entry, false) : ''}${entry.graphic ? renderExamGraphic(entry.graphic, false) : ''}${questions}`;
    const {passage, direction} = readingPassage(entry, unit.part, false, p.current?.qi ?? -1, unit.first);
    const nav = p.current ? '' : `<div hidden class="mock-reading-nav">${back('#/exam', '문제 홈')}${renderMockNav(mockBanks[n].rc, p)}<button data-action="mock-sheet">답안지</button></div>`;
    return `${mockReadingSwitch(unit, p.current)}<p class="exam-set-direction" lang="en">${escape(direction)}</p><div class="exam-reading"><section id="mock-passage" class="reading-passage" aria-label="지문" tabindex="0">${passage}</section><section id="mock-questions" class="reading-questions" aria-label="문항">${questions}${nav}</section></div>`;
  }

  function renderMockSheet(n, p) {
    const bank = mockBanks[n], open = bank.items.slice(1).filter(item => p.answers[item.no] === undefined).length;
    const canGo = section => section === p.section && (section === 'rc' || mockRun.fallback);
    return `<section class="mock-sheet" aria-label="답안지"><h1>답안지</h1><p class="exam-note">안 푼 문항 <strong id="mock-open">${open}</strong>개 · 지금 구간의 번호를 누르면 그 문항으로 가요</p>
      ${[1, 2, 3, 4, 5, 6, 7].map(part => {
        const items = bank.items.filter(item => item?.part === part);
        return `<h2>Part ${part} <small>${items[0].no}–${items.at(-1).no}</small></h2><div class="omr">${items.map(item => {
          const picked = pickedMockChoice(item, p.answers), locked = mockLocked(item.no, p);
          return `<div class="omr-row${picked === undefined ? ' is-open' : ''}">${canGo(item.unit.section) ? `<button class="omr-no" data-action="mock-goto" data-no="${item.no}" aria-label="${item.no}번으로 이동">${item.no}</button>` : `<span class="omr-no">${item.no}</span>`}${Array.from({length:choiceCount(part)}, (_, index) => `<button id="omr-${item.no}-${index}" class="omr-bubble" data-action="mock-answer" data-no="${item.no}" data-index="${index}" aria-pressed="${picked === index}" aria-label="${item.no}번 ${letter(index)}" ${locked ? 'disabled' : ''}>${letter(index)}</button>`).join('')}</div>`;
        }).join('')}</div>`;
      }).join('')}<button class="secondary full" data-action="mock-sheet">문제로 돌아가기</button></section>`;
  }

  function refreshMock() {
    if (!mockRun || mockRun.route !== location.hash) return;
    const focused = document.activeElement?.id, position = window.scrollY;
    const passageTop = globalThis.matchMedia?.('(min-width: 600px)').matches
      && document.querySelector('.mock-unit .reading-passage')?.scrollTop;
    render();
    if (passageTop) document.querySelector('.mock-unit .reading-passage')?.scrollTo(0, passageTop);
    window.scrollTo(0, position);
    if (focused) document.getElementById(focused)?.focus({preventScroll:true});
  }

  function answerMock(no, index) {
    const retry = mockRun?.retry;
    if (retry && (retry.current?.no !== no || mockRun.route !== location.hash)) return;
    const p = retry ?? (mockRun && progressOf(mockRun.test)), item = p && mockBanks[mockRun.test].items[no];
    if (p && mockSubmissions.has(p)) return;
    if (!retry && p && mockExpired(p)) return submitMock(mockRun.test, true);
    if (!item || !Number.isInteger(index) || index < 0 || index >= choiceCount(item.part) || mockLocked(no, p)) return;
    if (item.part === 1 && !readyMockPhotos.has(item.unit.entry.image)) {
      const path = item.unit.entry.image;
      const img = document.querySelector('.mock-unit .exam-photo');
      if (img?.getAttribute('src') === path && img.complete && img.naturalWidth > 0) readyMockPhotos.add(path);
      else {
        void ensureMockPhoto(path);
        toast('그림을 먼저 불러온 뒤 답을 선택해 주세요. 아직 답은 저장되지 않았어요.');
        return;
      }
    }
    p.answers[no] = item.q.choiceOrder?.[index] ?? index;
    if (retry) return refreshMock();
    saveMockState(mockRun.test);
    noteActivity('exam');
    refreshMock();
  }

  function moveMock(step) {
    const p = mockRun && progressOf(mockRun.test);
    if (!p || p.section === 'rc-intro' || p.section === 'lc' && !mockRun.fallback) return;
    const units = unitsOf(mockBanks[mockRun.test], p.section), next = p.unit + step;
    if (next < 0 || next >= units.length) return;
    p.unit = next;
    saveMockState(mockRun.test);
    render();
    window.scrollTo(0, 0);
  }

  function gotoMock(no) {
    const p = mockRun && progressOf(mockRun.test), item = p && mockBanks[mockRun.test].items[no];
    if (!item || item.unit.section !== p.section || p.section === 'lc' && !mockRun.fallback) return;
    p.unit = unitsOf(mockBanks[mockRun.test], p.section).indexOf(item.unit);
    mockRun.sheet = false;
    saveMockState(mockRun.test);
    render();
    // The first question of a set opens at its passage; later ones scroll to the question itself.
    if (item.no === item.unit.first) window.scrollTo(0, 0);
    else document.getElementById(`mock-choice-${no}-0`)?.scrollIntoView({block:'center'});
  }

  function toggleMockSheet() {
    if (!mockRun) return;
    mockRun.sheet = !mockRun.sheet;
    render();
    window.scrollTo(0, 0);
  }

  function endMockLc() {
    const p = mockRun && progressOf(mockRun.test);
    if (!p || p.section !== 'lc') return;
    stopMockAudio();
    p.section = 'rc-intro';
    p.unit = 0;
    saveMockState(mockRun.test);
    render();
    window.scrollTo(0, 0);
  }

  function startMockRc() {
    const p = mockRun && progressOf(mockRun.test);
    if (!p || p.section !== 'rc-intro') return;
    globalThis.AppSounds?.prepare();
    p.section = 'rc';
    p.unit = 0;
    p.rcEndsAt = Date.now() + MOCK_RC_MS;
    saveMockState(mockRun.test);
    render();
    window.scrollTo(0, 0);
  }

  function startMockClock(n) {
    clearInterval(mockClock);
    mockClock = setInterval(() => {
      const p = progressOf(n);
      if (!p || p.section !== 'rc' || location.hash !== `#/exam/mock/${n}`) { clearInterval(mockClock); return; }
      const left = p.rcEndsAt - Date.now();
      const timer = document.getElementById('mock-timer');
      if (timer) timer.textContent = clock(left);
      if (left <= 0) { clearInterval(mockClock); submitMock(n, true); }
    }, 1000);
  }

  function submitMock(n, timeUp = false) {
    const p = progressOf(n), bank = mockBanks[n];
    if (!p || bank.status !== 'ready' || mockSubmissions.get(p) === 'saving') return;
    const retry = mockSubmissions.get(p) === 'failed';
    if (timeUp && retry) return;
    timeUp = timeUp || mockExpired(p);
    if (!timeUp && !retry) {
      const open = 200 - Object.keys(p.answers).length;
      if (!confirm(open ? `안 푼 문항이 ${open}개 있어요. 제출할까요?` : '답안을 제출할까요?')) return;
    }
    stopMock();
    mockSubmissions.set(p, 'saving');
    const right = from => bank.items.slice(from, from + 100).filter(item => pickedMockChoice(item, p.answers) === item.q.answer).length;
    const attempt = {test:n, attemptId:mockAttemptId(n,p), at:Date.now(), answers:{...p.answers},
      lc:right(1), rc:right(101), revision:p.revision ?? 0};
    const finish = ok => {
      if (!ok) {
        mockSubmissions.set(p, 'failed');
        if (location.hash === `#/exam/mock/${n}`) render();
        return;
      }
      if (location.hash !== `#/exam/mock/${n}`) return;
      mockRun = null;
      if (timeUp) toast('시간이 끝나 답안을 제출했어요.');
      globalThis.AppSounds?.complete();
      location.hash = `#/exam/mock/${n}/result`;
    };
    const saved = saveMockState(n, attempt);
    return saved?.then ? saved.then(finish) : finish(saved);
  }

  // ---- LC audio ----

  // Timings for audio-pilot-20261221, TOEIC 1 (MP3 sha256 b90e605919ffd3fe81d9b04e1b0e1f2122e32649905b29562453195b35a068a5).
  // Measured in seconds from the exact lossless render: single-answer end, or the
  // starts and ends of the three spoken questions after each dialogue. These are
  // the inserted silence boundaries, not guesses from text length. The source
  // has 0.70/1.40 s of editing silence, NOT the exam's 5/8 s answer windows.
  const mockPilotCuts = [
    [13.016],
    [30.827],
    [45.047],
    [60.002],
    [72.766],
    [89.193],
    [102.535],
    [117.299],
    [132.774],
    [146.536],
    [162.027],
    [177.722],
    [191.322],
    [205.476],
    [219.932],
    [233.079],
    [247.422],
    [261.392],
    [276.345],
    [292.82],
    [308.163],
    [321.807],
    [339.395],
    [353.932],
    [371.693],
    [386.419],
    [402.112],
    [417.931],
    [434.245],
    [448.427],
    [462.752],
    [498.789, 501.63, 503.032, 506.897, 508.305, 510.624],
    [554.083, 557.636, 559.038, 563.051, 564.454, 567.105],
    [604.143, 608.321, 609.728, 614.092, 615.494, 617.964],
    [666.538, 669.296, 670.698, 673.75, 675.152, 678.784],
    [720.65, 724.491, 725.893, 729.15, 730.552, 733.564],
    [772.005, 775.72, 777.123, 780.05, 781.454, 784.498],
    [838.443, 841.168, 842.57, 847.253, 848.657, 851.663],
    [895.969, 899.97, 901.372, 904.641, 906.043, 908.965],
    [952.362, 955.845, 957.247, 961.18, 962.582, 965.016],
    [1011.799, 1014.787, 1016.189, 1019.271, 1020.673, 1023.415],
    [1071.477, 1074.736, 1076.139, 1078.48, 1079.883, 1084.811],
    [1130.547, 1134.082, 1135.485, 1140.463, 1141.865, 1144.633],
    [1192.628, 1197.072, 1198.475, 1202.241, 1203.643, 1207.056],
    [1252.883, 1256.349, 1257.751, 1262.267, 1263.674, 1266.666],
    [1306.407, 1309.574, 1310.977, 1313.73, 1315.133, 1318.469],
    [1368.982, 1371.979, 1373.382, 1376.575, 1377.979, 1381.854],
    [1430.789, 1433.512, 1434.914, 1438.641, 1440.043, 1442.583],
    [1492.971, 1495.348, 1496.753, 1501.05, 1502.453, 1505.341],
    [1566.841, 1569.522, 1570.924, 1575.946, 1577.351, 1580.685],
    [1635.153, 1638.259, 1639.665, 1642.913, 1644.316, 1647.388],
    [1700.759, 1704.096, 1705.5, 1708.636, 1710.038, 1713.847],
    [1762.333, 1766.863, 1768.266, 1772.069, 1773.471, 1777.361],
    [1831.22, 1834.42, 1835.823, 1840.239, 1841.642, 1845.638],
  ];

  function mockPilotQueue(track, unit, retryNo) {
    if (!track) return null;
    if(track.matched){
      const hit=track.matched.get(unit.entry.id);
      if(!hit)return null;
      const c=hit.cue, seg=(s,e,label,no,gap,questionOnly=false)=>({track:hit.track,start:s,end:e,label,no,gap:retryNo?0:gap,questionOnly});
      if(unit.part<=2)return [seg(c.start,c.end,unit.first+'번',unit.first,MOCK_GAP.item)];
      if(!c.passage||!c.questions||retryNo!=null&&(retryNo<unit.first||retryNo>unit.last))return null;
      const result=[seg(...c.passage,'지문',undefined,0)];
      c.questions.forEach(([s,e],i)=>{const no=unit.first+i;if(!retryNo||no===retryNo)result.push(seg(s,e,no+'번',no,MOCK_GAP.question,true));});
      return result;
    }
    const ix = track.cues.findIndex(c => c.id === unit.entry.id && c.number === unit.first);
    const cue = track.cues[ix], cuts = mockPilotCuts[ix];
    if (!cue || !cuts || cuts[0] <= cue.start || cuts.at(-1) >= cue.end) return null;
    const numbered = (start, end, no, questionOnly = false) => ({start, end:end + .02, no, questionOnly,
      label:no + '번', gap:retryNo ? 0 : (unit.part <= 2 ? MOCK_GAP.item : MOCK_GAP.question)});
    if (unit.part <= 2) return cuts.length === 1 ? [numbered(cue.start, cuts[0], unit.first)] : null;
    if (cuts.length !== 6 || unit.last !== unit.first + 2) return null;
    // Seek just inside the inserted silence, before the onset of each word.
    const rows = [0,1,2].map(i => numbered(i === 0 ? cue.start : cuts[2*i] - .04, cuts[2*i + 1], unit.first + i, i > 0));
    if (!retryNo) return rows;
    const i = retryNo - unit.first;
    if (i < 0 || i > 2) return null;
    if (!i) return [rows[0]];
    return [{start:cue.start, end:cuts[0] - .12, label:'지문', gap:0}, rows[i]];
  }

  const activeMockAudio = token => token === mockAudioGeneration && mockRun?.playing && mockRun.route === location.hash && !document.hidden;

  async function playMock() {
    const run = mockRun, p = run && (run.retry ?? progressOf(run.test));
    if (!p || p.section !== 'lc' || run.fallback || (!supportsSpeech && !mockBanks[run.test].hosted) || document.hidden || run.route !== location.hash) return;
    if (!run.retry && run.test > MOCK_LEGACY_LIMIT && mockBanks[run.test].lc.some(u => u.part === 1 && !readyMockPhotos.has(u.entry.image))) {
      if (run.checkingPhotos) return;
      run.checkingPhotos = true;
      run.status = 'Part 1 그림을 확인하고 있어요';
      refreshMock();
      let ready = false;
      try { ready = await verifyMockPhotos(run.test); }
      finally { run.checkingPhotos = false; }
      if (run !== mockRun || p !== progressOf(run.test) || p.section !== 'lc' || run.route !== location.hash || document.hidden) return;
      if (!ready) {
        run.status = 'Part 1 그림을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.';
        refreshMock();
        return;
      }
    }
    stopMockAudio();
    stopExamAudio();
    haltListening();
    run.playing = true;
    run.status = '음성을 준비하고 있어요';
    const token = mockAudioGeneration;
    refreshMock();
    const bank = mockBanks[run.test], unit = p.current?.unit ?? bank.lc[p.unit];
    const done = () => {
      if (!activeMockAudio(token)) return;
      if (run.retry) {
        run.playing = false;
        run.status = '재생이 끝났어요. 다시 들을 수 있어요.';
        return refreshMock();
      }
      if (p.unit < bank.lc.length - 1) {
        p.unit++;
        saveMockState(run.test);
        run.playing = false;
        render();
        window.scrollTo(0, 0);
        playMock();
      } else endMockLc();
    };
    const fail = () => {
      if (!activeMockAudio(token)) return;
      stopMockAudio();
      run.fallback = true;
      refreshMock();
    };
    const setStatus = text => {
      run.status = text;
      const status = document.getElementById('mock-status');
      if (status) status.textContent = text;
    };
    function speakRemaining(failedSegment) {
      if (!supportsSpeech) return fail();
      mockVoiceCleanup = whenVoices(voices => {
        if (!activeMockAudio(token)) return;
        const english = voices.filter(voice => voice.lang.toLowerCase().startsWith('en'));
        const entry = p.current && unit.entry.questions ? {...unit.entry, questions:[p.current.q]} : unit.entry;
        let queue = examAudioQueue(unit.part, entry, english, p.current?.no ?? unit.first);
        if (unit.part <= 2) queue.unshift({text:`Number ${unit.first}.`, voice:queue[0].voice, label:`${unit.first}번`});
        if (failedSegment?.questionOnly) queue = queue.filter(item => item.question).slice(p.current ? 0 : failedSegment.no - unit.first);
        if (!run.retry) {
          queue.forEach(item => { if (item.question) item.gap = MOCK_GAP.question; });
          if (unit.part <= 2) queue.at(-1).gap = MOCK_GAP.item;
        }
        speakQueue(queue, {
          active:() => activeMockAudio(token),
          timer:(fn, ms) => (mockAudioTimer = setTimeout(fn, ms)),
          onItem:item => setStatus(`${run.hostedFailed ? '기기 음성 · ' : ''}${item.label} 재생 중`),
          done, fail
        });
      });
    }

    const segments = !run.hostedFailed && mockPilotQueue(bank.hosted, unit, p.current?.no);
    if (!segments) return speakRemaining();
    function playSegment(index) {
      if (!activeMockAudio(token)) return;
      if (index === segments.length) return done();
      const segment = segments[index];
      const next = () => playSegment(index + 1);
      mockMediaCleanup = globalThis.PilotListening.play(segment.track || bank.hosted, segment, {
        onStart:() => { if (activeMockAudio(token)) setStatus(`녹음 음원 · ${segment.label} 재생 중`); },
        onEnd:() => {
          if (!activeMockAudio(token)) return;
          mockMediaCleanup = null;
          if (!segment.gap) return next();
          setStatus(`${segment.no}번 응답 시간`);
          mockAudioTimer = setTimeout(next, segment.gap);
        },
        onError:() => {
          if (!activeMockAudio(token)) return;
          mockMediaCleanup = null;
          run.hostedFailed = true;
          speakRemaining(segment);
        }
      });
    }
    playSegment(0);
  }

  function pauseMock() {
    if (!mockRun?.playing) return;
    stopMockAudio();
    mockRun.status = mockRun.retry ? '일시정지 · 다시 재생하면 처음부터 읽어요' : '일시정지 · 듣기 계속을 누르면 이 문항을 처음부터 읽어요';
    refreshMock();
  }

  function stopMockAudio() {
    mockAudioGeneration++;
    clearTimeout(mockAudioTimer);
    mockMediaCleanup?.();
    mockMediaCleanup = null;
    mockVoiceCleanup?.();
    mockVoiceCleanup = null;
    if (mockRun?.playing) { mockRun.playing = false; cancelSpeech(); }
  }

  function stopMock() {
    stopMockAudio();
    clearInterval(mockClock);
  }

  // ---- result ----

  const mockMisses = (bank, answers) => bank.items.slice(1).filter(item => pickedMockChoice(item, answers) !== item.q.answer);

  // Keep practice local to this route, even if a timed retake is in progress.
  function renderMockRetry(n) {
    const result = `#/exam/mock/${n}/result`;
    if (!mockRun.retry) {
      const attempt = attemptsFor(n).at(-1);
      if (!attempt) return renderMockResult(n);
      const items = mockMisses(mockBanks[n], attempt.answers);
      if (!items.length) return empty('다시 풀 오답이 없어요', '모든 문항을 맞혔어요.', result, '결과로 돌아가기');
      mockRun.retry = {items, index:0, answers:{}, right:0,
        get current() { return this.items[this.index]; },
        get section() { return this.current?.unit.section; }};
    }
    const retry = mockRun.retry, item = retry.current, total = retry.items.length;
    if (!item) return `<section class="mock-intro"><h1>${n}회 오답 다시 풀기</h1>
      <p class="result-score">${retry.right}/${total} 맞힘</p><p>모의고사 점수와 응시 기록은 그대로예요.</p>
      <a class="button-link primary full" href="${result}">결과로 돌아가기</a></section>`;
    const audio = retry.section !== 'lc' ? '' : mockRun.fallback ? '<p class="exam-note">음성을 재생할 수 없어 대본을 표시해요.</p>'
      : `<div class="exam-audio-controls"><button id="mock-play" data-action="${mockRun.playing ? 'mock-pause' : 'mock-play'}">${mockRun.playing ? '일시정지' : '듣기 재생'}</button>
        <span id="mock-status" class="exam-note" aria-live="polite">${escape(mockRun.status)}</span></div>`;
    return `<div class="session-top mock-top mock-retry"><a href="${result}">결과로</a>
      <strong>오답 다시 풀기 · ${retry.index + 1}/${total}</strong><span>Part ${item.part}</span></div>
      <div class="mock-retry-bar"><span>${n}회 · 시간 제한 없음</span>${audio}
        <button class="primary" data-mock-next="${item.no}" ${retry.answers[item.no] === undefined ? 'disabled' : ''}>${retry.index + 1 === total ? '결과 보기' : '다음 문항'}</button></div>
      <section class="exam-question mock-unit">${renderMockUnit(n, item.unit, retry)}</section>
      ${retry.answers[item.no] === undefined ? '' : `<section class="mock-retry-feedback" aria-live="polite">${mockVerdict(item, retry.answers)}${mockReviewBody(n, item.unit, true)}</section>`}`;
  }

  function advanceMockRetry(no) {
    const retry = mockRun?.retry, item = retry?.current;
    if (!item || item.no !== no || mockRun.route !== location.hash || retry.answers[no] === undefined) return;
    stopMockAudio();
    mockRun.status = '';
    if (pickedMockChoice(item, retry.answers) === item.q.answer) retry.right++;
    retry.index++;
    render();
    window.scrollTo(0, 0);
  }

  function renderMockResult(n) {
    const attempts = attemptsFor(n), attempt = attempts.at(-1), bank = mockBanks[n];
    if (!attempt) return empty('아직 응시 기록이 없어요', '모의고사를 풀고 제출하면 결과가 여기에 나와요.', `#/exam/mock/${n}`, `${n}회 시작`);
    const score = scoreOf(attempt), answers = attempt.answers;
    const {parts, types} = Core.examBreakdown(bank.items, answers);
    const misses = mockMisses(bank, answers);
    
    return `${back('#/exam', '문제 홈')}${intro('', `실전 모의고사 ${n}회 결과`, `${day(attempt.at)} 응시`)}
      <section class="result-hero mock-score"><p class="mock-score-label">예상 점수</p><div class="result-score">${score.lc + score.rc}<small>점</small></div>
        <p>LC ${attempt.lc}/100 → ${score.lc}점 · RC ${attempt.rc}/100 → ${score.rc}점</p>
        <p class="exam-note">근사치예요(섹션별 ±50점). 공식 환산표는 공개되지 않아, 알려진 근사표의 구간 중간값을 이어서 계산했어요.</p></section>
      ${mockRevisionNotice(attempt, bank)}
      <section class="exam-card"><h2>파트별 정답률</h2><dl class="exam-type-results mock-part-rates">${parts.map(r => `<div style="--accuracy:${r.accuracy}%"><dt>Part ${r.part} ${escape(EXAM_PARTS[r.part].name)}</dt><dd>${r.right} / ${r.total} · ${r.accuracy}%</dd></div>`).join('')}</dl></section>
      <section class="exam-card"><h2>유형별 정답률</h2><p class="exam-note">정답률이 낮은 유형부터 보여 드려요. 안 푼 문항도 포함돼요.</p>${renderWeakTypes(types)}</section>
      <section class="mock-review"><h2>문항별 복습</h2><p class="exam-note">틀린 문항 ${misses.length}개 · 안 푼 문항도 포함돼요. 맞힌 문항도 정답 해설과 함께 볼 수 있어요.</p>
        ${misses.length ? `<div class="mock-review-actions"><label><input type="checkbox"> 틀린 문항만 보기</label>
          <a class="button-link primary" href="#/exam/mock/${n}/retry">오답 다시 풀기</a></div>` : '<p>다시 풀 오답이 없어요.</p>'}
        ${[1, 2, 3, 4, 5, 6, 7].map(part => {
          // One fold per part: with many misses, 200 unit rows made the page several screens long.
          const units = bank.units.filter(unit => unit.part === part);
          const count = misses.filter(item => item.part === part).length;
          return units.length ? `<details class="mock-review-part"${count ? '' : ' data-all-right'}><summary>Part ${part} ${escape(EXAM_PARTS[part].name)} · 오답 ${count}개</summary>${units.map(unit => renderMockReview(n, unit, answers)).join('')}</details>` : '';
        }).join('')}</section>
      ${attempts.length > 1 ? `<section class="exam-card"><h2>응시 기록</h2><dl class="exam-type-results">${attempts.slice().reverse().map(a => { const s = scoreOf(a); return `<div><dt>${day(a.at)}</dt><dd>${s.lc + s.rc}점 (LC ${a.lc} · RC ${a.rc})</dd></div>`; }).join('')}</dl></section>` : ''}
      <div class="stack exam-result-actions"><button class="secondary full" data-action="mock-start" data-test="${n}">다시 응시</button><a class="button-link full" href="#/exam">문제 홈으로</a></div>`;
  }

  // One verdict line with the explanation, for right and wrong answers alike.
  function mockVerdict(item, answers) {
    const picked = pickedMockChoice(item, answers), right = picked === item.q.answer;
    const mine = picked >= 0 ? picked : undefined;
    // Set questions (Part 3, 4, 6, 7) list their choices with translations; Part 1/2/5 show them in the script.
    const choices = [3, 4, 6, 7].includes(item.part) ? `${item.q.q ? `<p lang="en">${item.no}. ${escape(item.q.q)}</p>${item.q.ko?.q ? `<p class="exam-set-ko" lang="ko">${escape(item.q.ko.q)}</p>` : ''}` : `<p>${item.no}. 빈칸</p>`}
      <ol class="mock-review-choices">${item.q.choices.map((text, i) => `<li class="${i === item.q.answer ? 'script-correct' : ''}">(${letter(i)}) <span lang="en">${escape(text)}</span> <small lang="ko">${escape(item.q.ko.choices[i])}</small></li>`).join('')}</ol>` : '';
    return `<div class="mock-review-item"${right ? ' data-all-right' : ''}>${choices}<div class="exam-set-feedback is-${right ? 'correct' : 'incorrect'}"><p class="exam-set-verdict">${item.no}번 · ${right ? '정답' : '오답'} · 내 답 ${mine === undefined ? '없음' : `(${letter(mine)})`} · 정답 (${letter(item.q.answer)}) · ${escape(EXAM_TYPES[item.q.type || item.unit.entry.photoType] || '')}</p><p>${escape(item.q.explain)}</p></div></div>`;
  }

  // The unit's photo, script, translation or passage, shown once above its verdicts.
  function mockReviewBody(n, unit, retrying = false) {
    const entry = unit.entry, review = {part:unit.part, entry:entry.id, test:n};
    if (unit.part === 1) return `${retrying ? '' : `<img class="exam-photo" src="${escape(entry.image)}" alt="${escape(entry.alt)}" width="1024" height="768" loading="lazy">`}${renderExamScript(entry, true, review)}`;
    if (unit.part === 2) return renderExamScript(entry, true, review);
    if (unit.part === 5) return `<p class="exam-stem" lang="en">${escape(entry.q.replace('-------', `(${entry.choices[entry.answer]})`))}</p><p class="exam-translation" lang="ko">${escape(entry.ko)}</p>`;
    if (unit.part <= 4) return `${entry.graphic ? renderExamGraphic(entry.graphic, true) : ''}${renderSetScript(entry, true, review)}`;
    const {passage, translation} = readingPassage(entry, unit.part, true, -1, unit.first);
    return `<div class="reading-passage">${passage}<details class="reading-ko"><summary>번역 보기</summary>${translation}</details></div>`;
  }

  function renderMockReview(n, unit, answers) {
    const items = mockBanks[n].items.slice(unit.first, unit.last + 1);
    const wrong = items.filter(item => pickedMockChoice(item, answers) !== item.q.answer);
    const body = mockReviewBody(n, unit), feedback = items.map(item => mockVerdict(item, answers)).join('');
    const summary = items.map(item => wrong.includes(item) ? `<span>${item.no}번 오답</span>` : `<span data-all-right>${item.no}번 정답</span>`).join('');
    return `<details class="mock-review-unit"${wrong.length ? '' : ' data-all-right'}><summary><span class="mock-verdicts">${summary}</span></summary>
      ${unit.part >= 6 ? `<div class="mock-review-reading">${body}<div>${feedback}</div></div>` : body + feedback}</details>`;
  }
