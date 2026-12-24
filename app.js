/* Routing, event delegation and init. UI only: learning, quiz construction, import parsing and persistence belong to Core. */
  'use strict';
  const learningRouteBank = hash => window.LearningUI?.bankFromHash(hash) || null;
  const englishExamRoute = hash => window.EnglishExam?.isRoute(hash) || false;
  const germanExamRoute = hash => window.GermanExam?.isRoute(hash) || false;
  const sideMenu = window.matchMedia?.('(min-width:600px)');
  const iconRail = window.matchMedia?.('(min-width:600px) and (max-width:1023px), (min-width:1024px) and (max-width:1279px) and (max-height:1099px)');
  function updateMenuLayout() {
    document.querySelectorAll('[data-desktop-nav]').forEach(item => {
      item.toggleAttribute('hidden', !sideMenu?.matches);
    });
    // Keep one search link in the same keyboard order as the visible menu.
    const search = document.querySelector('.header-search');
    if (search?.parentElement) {
      const rail = iconRail?.matches;
      const parent = document.querySelector(rail ? '.bottom-nav' : '.brand-bar');
      if (search.parentElement !== parent) parent.insertBefore(search, rail ? parent.querySelector('[data-tab=settings]') : null);
    }
    if (ready) updateNavigation();
  }
  sideMenu?.addEventListener?.('change', updateMenuLayout);
  iconRail?.addEventListener?.('change', updateMenuLayout);
  updateMenuLayout();

  function updateBadge(tab, count) {
    const badge = document.querySelector(`#${tab}-badge`);
    badge.textContent = count;
    badge.hidden = !count;
  }

  function updateNavigation() {
    const page = location.hash.slice(2).split('/')[0];
    const section = page === 'practice' ? session?.returnHash?.slice(2).split('/')[0] : page;
    const mainTab = ['exam','wrong','settings'].includes(section);
    const sideTab = sideMenu?.matches && ['search','review','stats','starred','confused'].includes(section);
    const tab = mainTab || sideTab ? section : 'home';
    document.querySelectorAll('[data-tab]').forEach(link => {
      if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    updateBadge('wrong', Object.keys(state.wrong).length);
    if (sideMenu?.matches) {
      updateBadge('review', dueEntries().length);
      updateBadge('starred', Object.keys(state.stars).length);
      updateBadge('confused', Object.keys(state.confused).length);
    }
  }

  let packageIndexPending = false;
  const independentPage = page => ['settings','exam','search'].includes(page);

  function render() {
    if (!ready) return;
    try {
      const route = location.hash;
      const refreshRoute = () => { if (location.hash === route) render(); };
      const parts = (route || '#/home').slice(2).split('/').map(decodeURIComponent);
      const page = parts[0], targetedDay = page === 'day' && parts[3] === 'w';
      const learningBank = learningRouteBank(location.hash);
      let searchIndex = -1;
      // Wide-screen CSS (style.css, min-width:1024px) sizes the main column per screen.
      document.documentElement.dataset.page = !page ? 'home' : page === 'exam' && parts[1] ? 'exam-sub' : page;
      if (packageIndexPending && !independentPage(page)) {
        main.innerHTML = '<div class="empty-state">단어장 목록을 불러오고 있어요.</div>';
        main.setAttribute('aria-busy','true');
        return;
      }
      // Fetch only the built-in packages this screen reads; show the loading state meanwhile.
      const due = page === 'review' && session?.route !== route ? dueEntries() : [];
      const needed = page === 'home' || !page ? [(findPackage(selectedPackage) || packages()[0])?.id]
        : ['day','cards','quiz','cloze','listen','dictation','context'].includes(page) ? [parts[1]]
        : page === 'wrong' ? [...new Set(Object.values(state.wrong).map(entry => entry.pkg))]
        : page === 'confused' ? [...new Set(Object.values(state.confused).map(entry => entry.pkg))]
        : page === 'review' ? [...new Set(due.map(entry => entry.pkg))]
        : page === 'starred' ? [...new Set(Object.values(state.stars).map(entry => entry.pkg))] : [];
      const resources = vocabularyFor(page,needed);
      const pending = builtins.filter(pkg => needed.includes(pkg.id) && !packageReady(pkg));
      if (pending.some(pkg => pkg.failed)) {
        pending.forEach(pkg => { delete pkg.failed; });
        main.innerHTML = `<div class="empty-state"><h1>단어장을 불러오지 못했어요</h1><p>연결을 확인한 뒤 다시 시도해 주세요. 저장된 단어장은 오프라인에서도 열려요.</p><button class="primary" data-action="reload-packages">다시 시도</button>${targetedDay ? searchReturnLink() : ''}</div>`;
        main.setAttribute('aria-busy', 'false');
        return;
      }
      if (pending.length || resources.length) {
        main.innerHTML = `<div class="empty-state"><h1>단어장을 준비하고 있어요</h1><p>단어장 불러오는 중</p>${targetedDay ? searchReturnLink() : ''}</div>`;
        main.setAttribute('aria-busy', 'true');
        const books = targetedDay && !navigator.onLine
          ? Promise.all(pending.map(async entry => {
            if (!(await discoverCachedPackage(entry)) && !packageReady(findPackage(entry.id))) entry.failed = true;
          })) : loadPackages(pending.map(pkg => pkg.id));
        void Promise.all([books,...resources.map(loadVocabulary)]).then(refreshRoute, () => {
          if (location.hash !== route) return;
          main.innerHTML = '<div class="empty-state">어휘 정보를 불러오지 못했어요.<button data-action="reload-packages">다시 시도</button></div>';
          main.setAttribute('aria-busy','false');
        });
        return;
      }
      let html;
      if (page === 'home' || !page) html = renderHome();
      else if (page === 'search') html = renderSearch();
      else if (page === 'context') html = renderContextPractice(parts[1], parts[2], parts.length === 3);
      else if (page === 'stats') html = renderStats();
      else if (page === 'wrong') html = renderWrong();
      else if (page === 'confused') html = renderConfused();
      else if (page === 'settings') html = renderSettings();
      else if (page === 'starred') html = renderStarred();
      else if (page === 'review') {
        if (!session || session.route !== location.hash) {
          const count = due.filter(entry => entry.word).length;
          html = count ? reviewPicker(count) : empty('오늘 복습할 단어가 없어요', '학습한 단어는 1·3·7·14·30일 뒤에 다시 보여 드려요.');
        } else {
          if (session.type === 'cards') syncReviewCards(session);
          html = renderSession();
        }
      }
      else if (page === 'exam') html = englishExamRoute(route) ? window.EnglishExam.render(route)
        : germanExamRoute(route) ? window.GermanExam.render(route)
        : learningBank ? window.LearningUI.render(learningBank)
        : parts[1] === 'mock' ? renderMock(Number(parts[2]), parts[3]) : parts[1] ? renderExamPage(Number(parts[1]), parts[2] || 'set')
        : (window.LearningUI?.nav('toeic') || '') + renderExamHome();
      else if (['day','cards','quiz','cloze','listen','dictation'].includes(page)) {
        const pkg = findPackage(parts[1]);
        // Unit key: a Day number or "t<n>" for a topic (Core.studyUnit).
        const day = parts[2], unit = pkg && Core.studyUnit(pkg, day);
        if (!unit) {
          if (listening) { haltListening(); listening = null; }
          html = targetedDay
            ? empty('검색 단어를 찾을 수 없어요', '단어장이 삭제됐거나 이 Day가 더 이상 없어요.', '#/search', '검색 결과로 돌아가기')
            : empty('학습할 Day를 찾을 수 없어요', '단어장에서 Day를 다시 선택해 주세요.');
        }
        else if (page === 'dictation') html = renderDictation(pkg, day, unit);
        else if (page === 'listen') {
          selectedPackage = pkg.id;
          if (!listening || listening.route !== location.hash) {
            listening = {route:location.hash, pkgId:pkg.id, words:unit.words, index:0, playing:false, finished:false, notice:'', status:'재생을 누르면 첫 단어부터 들어요.'};
          }
          html = renderListen(pkg, day, unit);
        }
        else if (page === 'day') {
          selectedPackage = pkg.id;
          if (targetedDay) searchIndex = searchTargetIndex(parts, unit);
          html = targetedDay && searchIndex < 0
            ? empty('검색 단어를 찾을 수 없어요', '단어장 내용이 바뀌었어요. 다시 검색해 주세요.', '#/search', '검색 결과로 돌아가기')
            : renderDay(pkg, day, unit);
        }
        else {
          if (!session || session.route !== location.hash) {
            // Cloze scores stay out of the Day's quiz best record.
            startSession(page, unit.words.map(word => ({pkgId:pkg.id, word})), {route:location.hash, mode:parts[3] === 'ko2en' ? 'ko2en' : 'en2ko', returnHash:dayHash(pkg.id, day), label:unit.label, dayKey:page === 'cloze' ? null : `${pkg.id}:${day}`, checkpoint:page === 'cards' ? cardCheckpoint(pkg.id, day, unit.words) : null});
            return;
          }
          html = renderSession();
        }
      } else if (page === 'practice' && session?.route === location.hash) html = renderSession();
      else html = empty('학습을 새로 시작해 주세요', '이전 복습 화면은 새로고침하면 종료돼요. 저장된 기록은 오답노트에서 확인하세요.', '#/wrong', '오답노트 보기');
      main.innerHTML = html;
      if (session?.type === 'cards' && session.route === location.hash) autoSpeak();
      if (page === 'exam' && !learningBank) bindPracticePhoto();
      if (page === 'listen') {
        // Share the persistent announcement node outside main with the quiz screen.
        const announcement = listening ? `${listening.index + 1}/${listening.words.length} ${listening.words[listening.index][0]}` : '';
        if (quizAnnouncement.textContent !== announcement) quizAnnouncement.textContent = announcement;
      }
      if (page === 'exam' && examSession?.route === location.hash && !examSession.answered && examSession.questions.length) {
        const announcement = `Part ${examSession.part} ${examSession.index + 1}/${examSession.questions.length} ${EXAM_PARTS[examSession.part].sets ? '세트' : '문제'}`;
        if (quizAnnouncement.textContent !== announcement) quizAnnouncement.textContent = announcement;
      }
      main.setAttribute('aria-busy', 'false');
      if (searchIndex >= 0) focusSearchDay(searchIndex, location.hash);
      updateNavigation();
      document.title = `${page === 'context' ? '문맥 뜻 연습' : page === 'search' ? '전체 검색' : page === 'stats' ? '학습 통계' : page === 'dictation' ? '받아쓰기' : page === 'exam' ? (learningBank === 'grammar' ? '영어 문법' : learningBank === 'conversation' ? '실전 영어 회화' : '문제') : page === 'settings' ? '설정' : page === 'wrong' ? '오답노트' : page === 'confused' ? '헷갈리는 단어' : page === 'listen' ? '듣기' : page === 'review' ? '오늘의 복습' : page === 'starred' ? '별표 단어' : page === 'cards' || (page === 'practice' && session?.type === 'cards') ? '카드 학습' : page === 'cloze' || (page === 'practice' && session?.type === 'cloze') ? '예문 빈칸' : page === 'quiz' || page === 'practice' ? '퀴즈' : page === 'day' ? 'Day 학습' : '단어장'} · Vocab Master`;
    } catch (_) {
      main.innerHTML = empty('화면을 불러오지 못했어요', '단어장으로 돌아가 다시 시도해 주세요.');
      main.setAttribute('aria-busy', 'false');
    }
  }

  const sameCardDraft = (a, b) => !a && !b || !!a && !!b && a.token === b.token
    && a.answers.length === b.answers.length && a.answers.every((answer, i) => answer === b.answers[i]);

  function withCardSaveLock(save) {
    // Cross-tab serialization where supported; every save also checks the latest draft.
    if (typeof navigator.locks?.request === 'function') {
      let entered = false;
      void navigator.locks.request('vocab-master-card-ratings', () => { entered = true; save(); })
        .catch(() => {
          // Some restricted browser contexts expose the API but deny lock requests.
          // Never replay a callback that already started; it may have saved.
          if (!entered) save();
          else toast('카드 진행을 저장하지 못했어요. 다시 눌러 주세요.');
        });
    } else save();
  }

  // Capture only the entries a rating can change. Never roll back a whole book,
  // other tabs' activity, or a star toggled between the rating and its undo.
  function ratingEntries(source, id, run) {
    const keys = ['known','wrong','confused','review'].map(field => [field, id]);
    if (run.dayKey) keys.push(['progress', run.dayKey]);
    if (run.checkpoint) keys.push(['cardDrafts', run.checkpoint.key]);
    return keys.map(([field, key]) => {
      const value = source[field][key];
      return {field, key, value:value === undefined ? undefined : JSON.parse(JSON.stringify(value))};
    });
  }

  function restoreRating(target, entries) {
    for (const {field, key, value} of entries) {
      if (value === undefined) delete target[field][key];
      else target[field][key] = value;
    }
  }

  function undoCard() {
    const run = session, undo = run?.undo;
    if (run?.type !== 'cards' || !undo) return;
    withCardSaveLock(() => {
      if (session !== run || run.undo !== undo || run.route !== location.hash) return;
      const disk = Core.loadState(studyStore());
      const day = disk.activity[undo.today];
      const checkpoint = run.checkpoint;
      const book = checkpoint && (builtins.find(pkg => pkg.id === checkpoint.pkg) || disk.custom.find(pkg => pkg.id === checkpoint.pkg));
      const unit = book && Core.studyUnit(book, checkpoint.unit);
      if ((checkpoint && (!unit || Core.cardDeckSignature(unit.words) !== checkpoint.deck))
        || JSON.stringify(ratingEntries(disk, undo.id, run)) !== JSON.stringify(undo.after)
        || !day || undo.increments.some(key => !day[key])) {
        toast('저장된 학습 기록이 바뀌어 되돌릴 수 없어요.');
        return;
      }
      const previous = state, baseline = savedState;
      state = {...disk, settings:previous.settings};
      savedState = JSON.parse(JSON.stringify(state));
      restoreRating(state, undo.before);
      for (const key of undo.increments) day[key]--;
      if (!day.studied && undo.activity?.studied === undefined) delete day.studied;
      if (!undo.activity && !Object.values(day).some(Boolean)) delete state.activity[undo.today];
      if (!persist()) { state = previous; savedState = baseline; return; }
      if (checkpoint) {
        checkpoint.stored = state.cardDrafts[checkpoint.key] || null;
        checkpoint.answers = [...(checkpoint.stored?.answers || [])];
      }
      run[undo.answer].pop();
      run.index--;
      run.revealed = undo.revealed;
      run.finished = false;
      run.undo = null;
      render();
      window.scrollTo?.(0, 0);
      main.querySelector('[data-action="reveal"]')?.focus({preventScroll:true});
    });
  }

  function rateCard(button) {
    const run = session, position = run.index;
    const answer = button.dataset.answer === 'confused' ? 'confused' : button.dataset.known === 'true' ? 'known' : 'unknown';
    const save = () => {
      if (session !== run || run.index !== position || run.finished || run.route !== location.hash) return;
      const checkpoint = run.checkpoint;
      let previousState, previousSavedState;
      if (checkpoint) {
        const disk = Core.loadState(studyStore());
        const livePkg = builtins.find(pkg => pkg.id === checkpoint.pkg) || disk.custom.find(pkg => pkg.id === checkpoint.pkg);
        const liveUnit = livePkg && Core.studyUnit(livePkg, checkpoint.unit);
        const onDisk = liveUnit && Core.cardDraftFor(disk, checkpoint.pkg, checkpoint.unit, liveUnit.words);
        if (!liveUnit || Core.cardDeckSignature(liveUnit.words) !== checkpoint.deck || !sameCardDraft(onDisk, checkpoint.stored)) {
          state = loadSavedState();
          session = null;
          render();
          window.scrollTo?.(0, 0);
          main.querySelector('[data-action="reveal"]')?.focus({preventScroll:true});
          toast('다른 탭 또는 단어장의 최신 카드 진행을 불러왔어요.');
          return;
        }
        // Apply this rating to the same state version used to verify the draft.
        previousState = {...disk, settings:state.settings};
        previousSavedState = JSON.parse(JSON.stringify(previousState));
        state = JSON.parse(JSON.stringify(previousState));
        savedState = previousSavedState;
      }
      const item = run.items[position];
      const id = Core.learningWordId(item.pkgId, item.word), today = Core.localDay();
      const before = ratingEntries(state, id, run);
      const activity = state.activity[today] && {...state.activity[today]};
      if (answer === 'confused') Core.recordConfused(state, item.pkgId, item.word, today);
      else Core.markKnown(state, item.pkgId, item.word, answer === 'known', today, {review:run.review});
      const increments = ['studied','learned','reviewed'].filter(key => state.activity[today][key] > (activity?.[key] || 0));
      const revealed = run.revealed;
      run[answer].push(item);
      run.index++;
      run.revealed = false;
      if (run.index >= run.items.length) completeSession();
      let nextDraft;
      if (checkpoint) {
        if (run.finished) delete state.cardDrafts[checkpoint.key];
        else {
          nextDraft = {version:1, pkg:checkpoint.pkg, unit:checkpoint.unit, deck:checkpoint.deck, total:checkpoint.total,
            token:checkpoint.token, answers:[...checkpoint.answers, answer], updatedAt:Date.now()};
          state.cardDrafts[checkpoint.key] = nextDraft;
        }
      }
      const persisted = persist();
      if (!persisted) {
        if (checkpoint) {
          state = previousState;
          savedState = previousSavedState;
        } else {
          restoreRating(state, before);
          if (activity) state.activity[today] = activity;
          else delete state.activity[today];
        }
        run.index = position;
        run[answer].pop();
        run.finished = false;
        run.revealed = revealed;
        return;
      }
      run.undo = {id, today, answer, revealed, activity, increments, before, after:ratingEntries(state, id, run)};
      if (nextDraft) {
        checkpoint.stored = nextDraft;
        checkpoint.answers = nextDraft.answers;
      }
      render();
      window.scrollTo?.(0, 0);
      main.querySelector('[data-action="reveal"], [data-action="return"]')?.focus({preventScroll:true});
    };
    if (run.checkpoint) withCardSaveLock(save); else save();
  }

  function restartDayCards(pkgId, day) {
    const pkg = findPackage(pkgId), unit = pkg && Core.studyUnit(pkg, day);
    if (!unit) return;
    const before = Core.cardDraftFor(state, pkgId, day, unit.words);
    if (!before) { location.hash = cardStudyHash(pkgId, day); return; }
    if (!confirm('이 카드 학습을 처음부터 시작할까요? 지금 이어 풀기 위치만 지워지고 이미 기록된 학습 결과는 유지돼요.')) return;
    const route = location.hash;
    withCardSaveLock(() => {
      if (route !== location.hash) return;
      const disk = Core.loadState(studyStore()), latest = Core.cardDraftFor(disk, pkgId, day, unit.words);
      if (!sameCardDraft(latest, before)) {
        state = loadSavedState(); render(); toast('이어 풀기 위치가 바뀌었어요. 다시 선택해 주세요.'); return;
      }
      state = {...disk, settings:state.settings};
      savedState = JSON.parse(JSON.stringify(state));
      const key = `${pkgId}:${latest.unit}`;
      delete state.cardDrafts[key];
      if (!persist()) { state.cardDrafts[key] = latest; return; }
      location.hash = cardStudyHash(pkgId, day);
    });
  }

  // toggle does not bubble; capture it so the folded mock list stays open across re-renders.
  main.addEventListener('toggle', event => { if (event.target.matches('[data-mock-more]')) mockListOpen = event.target.open; }, true);
  main.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button || button.disabled || !ready) return;
    const {action, pkg:pkgId, day} = button.dataset;
    if (action === 'speak') speak(button.dataset.text, button.dataset.lang);
    else if (action === 'reload-packages') render();
    else if (action === 'exam-level') { const level = Number(button.dataset.level); if ([0, 1, 2, 3].includes(level)) { examDifficulty = level; render(); } }
    else if (action === 'exam-start') startExam(Number(button.dataset.part), button.dataset.mode);
    else if (action === 'exam-type-start') void startExamType(Number(button.dataset.part), button.dataset.type);
    else if (action === 'lc-review-line') playLcReview(button);
    else if (action === 'lc-review-rate') setLcReviewRate(Number(button.dataset.rate));
    else if (action === 'lc-review-stop') stopLcReview();
    else if (action === 'mock-weak-retry') { for (const n of new Set(mockState.attempts.map(a => a.test))) if (mockBanks[n].status !== 'ready') void loadMockTest(n); }
    else if (action === 'exam-reload') { void loadExamBank(Number(button.dataset.part)); render(); }
    else if (action === 'exam-answer') answerExam(Number(button.dataset.index));
    else if (action === 'exam-pick') pickExam(Number(button.dataset.q), Number(button.dataset.index));
    else if (action === 'exam-grade') gradeExamSet();
    else if (action === 'exam-next') nextExam();
    else if (action === 'exam-photo-skip') skipPracticePhoto();
    else if (action === 'exam-audio') playExamAudio();
    else if (action === 'exam-audio-stop') { stopExamAudio('재생 정지 · 다시 듣기를 누르면 처음부터 읽어요'); refreshExam(); }
    else if (action === 'mock-start') startMock(Number(button.dataset.test));
    else if (action === 'mock-reload') { const test = Number(button.dataset.test); if (mockBanks[test]) { mockBanks[test].status = 'idle'; render(); } }
    else if (action === 'mock-play') playMock();
    else if (action === 'mock-pause') pauseMock();
    else if (action === 'mock-answer') answerMock(Number(button.dataset.no), Number(button.dataset.index));
    else if (action === 'mock-move') moveMock(Number(button.dataset.step));
    else if (action === 'mock-goto') gotoMock(Number(button.dataset.no));
    else if (action === 'mock-sheet') toggleMockSheet();
    else if (action === 'mock-lc-end') endMockLc();
    else if (action === 'mock-rc') startMockRc();
    else if (action === 'mock-submit') submitMock(mockRun?.test);
    else if (action === 'start-listen') location.hash = `#/listen/${path(pkgId)}/${day}`;
    else if (action === 'listen-toggle') toggleListening();
    else if (action === 'listen-prev') moveListening(listening.index - 1);
    else if (action === 'listen-next') moveListening(listening.index + 1);
    else if (action === 'listen-jump') moveListening(Number(button.dataset.index), true);
    else if (action === 'filter-level') {
      const pkg = findPackage(selectedPackage);
      const levels = [...new Set(Core.dayLevels(pkg).filter(name => name !== null))];
      const index = Number(button.dataset.level);
      selectedLevels[pkg.id] = levels[index] ?? null;
      persist({saveSelection:true}); render();
      main.querySelector(`[data-action="filter-level"][data-level="${index}"]`)?.focus({preventScroll:true});
    }
    else if (action === 'home-view') {
      topicView = button.dataset.view === 'topic'; render();
      main.querySelector(`[data-action="home-view"][data-view="${button.dataset.view}"]`)?.focus({preventScroll:true});
    }
    else if (action === 'pick-language') {
      // Returns to the wordbook last opened in that language; its first wordbook otherwise (or if that one was deleted).
      const inLanguage = packages().filter(item => languageName(item.id) === button.dataset.language);
      const pkg = inLanguage.find(item => item.id === selectedByLanguage[button.dataset.language]) || inLanguage[0];
      if (pkg && languageName(selectedPackage) !== button.dataset.language) { selectedPackage = pkg.id; persist({saveSelection:true}); render(); }
      main.querySelector(`[data-action="pick-language"][data-language="${CSS.escape(button.dataset.language)}"]`)?.focus({preventScroll:true});
    }
    else if (action === 'start-cards') location.hash = cardStudyHash(pkgId, day);
    else if (action === 'restart-cards') restartDayCards(pkgId, day);
    else if (action === 'start-cloze') location.hash = `#/cloze/${path(pkgId)}/${day}`;
    else if (action === 'cloze-hint' && session?.type === 'cloze' && !session.answered) {
      session.hint++;
      render();
      (main.querySelector('#cloze-hint:not(:disabled)') || main.querySelector('#cloze-input'))?.focus({preventScroll:true});
    } else if(action==='cloze-unknown') gradeCloze(true);
    else if(action==='cloze-lookup') void lookupClozeContrast();
    else if(action==='cloze-next') nextCloze();
    else if (action === 'start-quiz') location.hash = `#/quiz/${path(pkgId)}/${day}/${button.dataset.mode}`;
    else if (action === 'reveal') { session.revealed = !session.revealed; render(); main.querySelector('[data-action="reveal"]')?.focus({preventScroll:true}); }
    else if (action === 'card-answer' && session?.type === 'cards' && !session.finished) rateCard(button);
    else if (action === 'undo-card') undoCard();
    else if (action === 'answer') answerQuiz(Number(button.dataset.index));
    else if (action === 'quiz-next') nextQuiz(session);
    else if (action === 'unknown-cards' && session?.type === 'cards' && session.finished) {
      startSession('cards', session.unknown, {returnHash:session.returnHash, dayKey:session.dayKey, label:session.label, review:session.review});
    }
    else if (action === 'return') location.hash = session.returnHash;
    else if (action === 'unknown-quiz') startSession('quiz', session.unknown, {returnHash:session.returnHash, label:'모르는 단어 복습'});
    else if (action === 'session-confused-quiz') startSession('quiz', session.confused, {returnHash:session.returnHash, label:'헷갈리는 단어'});
    else if (action === 'retry-quiz') startSession(session.type, session.missed, {returnHash:session.returnHash, mode:session.mode, label:'틀린 단어 재도전'});
    else if (action === 'cloze-unknown-retry') startSession('cloze',clozeUnknownItems(),{returnHash:'#/wrong',label:'모르는 예문 빈칸'});
    else if (action === 'wrong-cards') startSession('cards', reviewItems());
    else if (action === 'wrong-quiz') startSession('quiz', reviewItems());
    else if (action === 'wrong-cloze') startSession('cloze', reviewItems(), {label:'오답 예문 빈칸'});
    else if (['confused-cards', 'confused-quiz', 'confused-cloze'].includes(action)) {
      startSession(action.slice('confused-'.length), confusedItems(), {returnHash:'#/confused', label:'헷갈리는 단어'});
    }
    else if (action === 'star') {
      const starred = Core.toggleStar(state, pkgId, button.dataset.word);
      if (!persist()) return;
      if (location.hash === '#/starred') render(); else {
        if (sideMenu?.matches) updateBadge('starred', Object.keys(state.stars).length);
        button.setAttribute('aria-pressed', starred);
        button.setAttribute('aria-label', `${button.dataset.word} ${starred ? '별표 단어에서 빼기' : '별표 단어에 담기'}`);
      }
      toast(starred ? '별표 단어에 담았어요.' : '별표 단어에서 뺐어요.');
    }
    else if (action === 'starred-cards') startSession('cards', starredItems(), {returnHash:'#/starred', label:'별표 단어'});
    else if (action === 'starred-quiz') startSession('quiz', starredItems(), {returnHash:'#/starred', mode:button.dataset.mode, label:'별표 단어'});
    else if (action === 'delete-wrong') removeStudyEntries('wrong','오답노트에서 지웠어요.',button.dataset.id);
    else if (action === 'delete-confused') removeStudyEntries('confused','헷갈리는 단어에서 지웠어요.',button.dataset.id);
    else if (action === 'clear-wrong') return protectedChange('오답노트를 모두 비울까요?', () =>
      removeStudyEntries('wrong','오답노트를 비웠어요.'));
    else if (action === 'clear-confused') return protectedChange('헷갈리는 단어를 모두 비울까요?', () =>
      removeStudyEntries('confused','헷갈리는 단어를 비웠어요.'));
    else if (action === 'delete-package') deletePackage(pkgId);
    else if (action === 'reset') return protectedChange('아는 단어, 오답노트, 헷갈리는 단어, Day별 기록, 복습 일정과 연속 학습 기록을 모두 초기화할까요? 가져온 단어장, 별표 단어와 하루 목표는 유지됩니다.', () => {
      const previous = state;
      state = {...Core.defaultState(), custom:state.custom, stars:state.stars, daily:state.daily, settings:state.settings || {autoSpeak:false}};
      if (!persist({replaceState:true})) { state = previous; return false; }
      session = null;
      render(); toast('학습 기록을 초기화했어요.');
    });
    else if (action === 'reset-exam') return protectedChange('문제 풀이 횟수, 첫 시도 정답률과 틀린 문제 기록을 모두 초기화할까요? 단어 학습 기록은 유지됩니다.', () => {
      try { storage.removeItem(EXAM_KEY); globalThis.CloudSync?.changed(); }
      catch (_) { toast('문제 기록을 지우지 못했어요. 저장 공간과 브라우저 설정을 확인해 주세요.'); return false; }
      stopExamAudio(); examSession = null; examState = {answers:{}};
      render(); toast('문제 기록을 초기화했어요.');
    });
    else if (action === 'reset-extra-practice') return protectedChange('문법·회화 기록과 진행 중인 세트만 지울까요? 토익과 단어장 기록은 유지돼요.', () => {
      try { LearningBank.reset(); } catch (_) { toast('문법·회화 기록을 지우지 못했어요.'); return false; }
      toast('문법·회화 기록을 초기화했어요.');
    });
    else if (action === 'export') exportBackup();
  });

  main.addEventListener('change', async event => {
    const target = event.target;
    if (target.matches('[data-exam-type]')) {
      const part = Number(target.dataset.examType);
      if (EXAM_PARTS[part] && (!target.value || Object.hasOwn(EXAM_TYPES, target.value))) {
        examTypeFilter[part] = target.value;
        render();
        main.querySelector(`[data-exam-type="${part}"]`)?.focus({preventScroll:true});
      }
    }
    else if (['listen-rate', 'listen-repeats', 'listen-examples'].includes(target.id)) {
      if (!listening) return;
      const wasPlaying = listening.playing;
      haltListening();
      if (target.id === 'listen-rate' && LISTEN_RATES.includes(Number(target.value))) listenSettings.rate = Number(target.value);
      else if (target.id === 'listen-repeats' && [1, 2, 3].includes(Number(target.value))) listenSettings.repeats = Number(target.value);
      else if (target.id === 'listen-examples') listenSettings.examples = target.checked;
      saveListenSettings();
      if (wasPlaying) startListening(); else refreshListening();
    }
    else if (target.id === 'package-select') { selectedPackage = target.value; persist({saveSelection:true}); render(); }
    else if (target.id === 'hide-meanings') {
      meaningsHidden = target.checked;
      main.querySelectorAll('[data-meaning]').forEach(element => { element.hidden = meaningsHidden; });
      main.querySelectorAll('[data-meaning-prompt]').forEach(element => { element.hidden = !meaningsHidden; });
    } else if (target.dataset.action === 'known') {
      const pkg = findPackage(target.dataset.pkg);
      const word = Core.studyUnit(pkg, target.dataset.day).words[Number(target.dataset.index)];
      Core.setLearningKnown(state, pkg.id, word, target.checked);
      if (persist() && target.checked) target.closest('.word-row')?.querySelector('.confused-badge')?.remove();
      updateNavigation();
    } else if (target.id === 'daily-goal' && Number.isInteger(Number(target.value)) && Number(target.value) >= 1 && Number(target.value) <= 200) {
      state.daily = {goal:Number(target.value)};
      if (persist()) toast(`하루 목표를 새 단어 ${state.daily.goal}개로 바꿨어요.`);
    } else if (target.id === 'auto-speak') {
      state.settings = {...state.settings, autoSpeak:target.checked};
      persist();
      if (!target.checked && supportsSpeech) window.speechSynthesis.cancel();
    } else if (target.id === 'import-file' && target.files[0]) {
      try {
        const file = target.files[0];
        const content = await file.text();
        if (!target.isConnected) return;
        draft.text = content;
        if (!draft.name) draft.name = file.name.replace(/\.(txt|csv)$/i, '').slice(0, 80);
        main.querySelector('#import-text').value = draft.text;
        main.querySelector('#import-name').value = draft.name;
        updatePreview();
      } catch (_) { toast('파일을 읽지 못했어요. 다시 선택해 주세요.'); }
      finally { if (target.isConnected) target.value = ''; }
    } else if (target.id === 'restore-file' && target.files[0]) {
      await restoreBackup(target.files[0]);
      if (target.isConnected) target.value = '';
    }
  });

  main.addEventListener('input', event => {
    if (event.target.id === 'mock-jump-round') {
      event.target.removeAttribute('aria-invalid');
      const note = document.getElementById('mock-jump-note');
      if (note) note.textContent = '';
    }
    if (event.target.id === 'cloze-input' && session?.type === 'cloze') session.input = event.target.value;
    if (event.target.id === 'import-name') draft.name = event.target.value;
    if (event.target.id === 'import-text') { draft.text = event.target.value; updatePreview(); }
  });

  main.addEventListener('submit', event => {
    if (event.target.id === 'mock-jump-form') { event.preventDefault(); jumpToMock(event.target); return; }
    if (event.target.id === 'cloze-form') { event.preventDefault(); gradeCloze(); return; }
    if (event.target.id !== 'import-form') return;
    event.preventDefault();
    const name = draft.name.trim();
    const words = Core.parseImport(draft.text);
    if (!name || !words.length) { toast('단어장 이름과 가져올 단어를 확인해 주세요.'); return; }
    let timestamp = Date.now();
    while (findPackage(`custom-${timestamp}`)) timestamp++;
    const pkg = {id:`custom-${timestamp}`, name, desc:'직접 가져온 나만의 단어장', words};
    state.custom.push(pkg);
    selectedPackage = pkg.id;
    if (!persist({saveSelection:true})) { state.custom.pop(); return; }
    draft.text = ''; draft.name = ''; draft.words = [];
    location.hash = '#/home';
    toast(`${words.length}개 단어를 가져왔어요.`);
  });

  window.addEventListener('hashchange', event => {
    const destination = new URL(event.newURL).hash;
    clearTimeout(quizTimer);
    stopExamAudio();
    stopMock();
    if (examSession && examSession.route !== destination) examSession = null;
    if (mockRun && mockRun.route !== destination) mockRun = null;
    if (listening) {
      haltListening();
      if (listening.route !== destination) listening = null;
    } else if (supportsSpeech) window.speechSynthesis.cancel();
    // Rapid back/forward navigation can queue several events before rendering.
    // Honor each departure, then render only the most recent destination.
    if (session && session.route !== destination) session = null;
    if (event.oldURL && new URL(event.oldURL).hash === '#/search' && document.documentElement.dataset.page === 'search') rememberSearch();
    const previousBank = event.oldURL && learningRouteBank(new URL(event.oldURL).hash);
    const nextBank = learningRouteBank(destination);
    if (previousBank && previousBank !== nextBank) window.LearningUI?.leave(previousBank);
    if (event.oldURL && englishExamRoute(new URL(event.oldURL).hash)) window.EnglishExam.leave();
    if (event.oldURL && germanExamRoute(new URL(event.oldURL).hash)) window.GermanExam.leave();
    if (destination !== location.hash) return;
    if (session?.answered) session = null;
    quizAnnouncement.textContent = '';
    if (destination.startsWith('#/exam') && !nextBank && !germanExamRoute(destination) && !englishExamRoute(destination)) ensureExamBanks();
    const targetedDay = /^#\/day\/[^/]+\/[^/]+\/w(?:\/|$)/.test(destination);
    if (targetedDay) searchDayFocused = '';
    if (targetedDay) window.scrollTo(0, 0);
    render();
    if (!targetedDay || searchDayFocused !== destination) main.focus({preventScroll:true});
    if (destination === '#/search') restoreSearch();
    else if (destination === '#/home') {
      const position = homePositions.get(selectedPackage) || 0;
      restoringHome = true;
      window.scrollTo(0, position);
      requestAnimationFrame(() => {
        if (location.hash === '#/home') window.scrollTo(0, position);
        restoringHome = false;
      });
    } else if (!targetedDay) window.scrollTo(0, 0);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLcReview();
    if (document.hidden && examSession?.audioPlaying) { stopExamAudio('화면을 벗어나 재생을 멈췄어요'); refreshExam(); }
    if (document.hidden && mockRun?.playing) pauseMock();
    if (document.hidden && listening?.playing) {
      haltListening('화면을 벗어나 일시정지했어요. 재생하면 현재 단어부터 다시 들어요.');
      refreshListening();
    }
  });
  window.addEventListener('pagehide', () => {
    stopLcReview();
    if (examSession?.audioPlaying) { stopExamAudio('화면을 벗어나 재생을 멈췄어요'); refreshExam(); }
    if (mockRun?.playing) pauseMock();
    if (listening) {
      haltListening('화면을 벗어나 일시정지했어요. 재생하면 현재 단어부터 다시 들어요.');
      refreshListening();
    }
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.target.closest('input, select, textarea, [contenteditable]')) return;
    if (ready && session?.route === location.hash && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const key = event.key;
      if (session.type === 'quiz') {
        if (!session.answered && /^[1-4]$/.test(key)) {
          event.preventDefault();
          answerQuiz(Number(key) - 1);
          return;
        }
        if (key === 'Enter' && session.answered && session.selected !== session.questions[session.index].answer
          && !event.target.closest('a, summary, button:not([data-action="quiz-next"]):not([data-action="answer"])')) {
          event.preventDefault();
          nextQuiz(session);
          return;
        }
      } else if (session.type === 'cards') {
        if ((key === 'z' || key === 'Z') && session.undo) {
          event.preventDefault();
          undoCard();
          return;
        }
        if (!session.finished && /^[1-3]$/.test(key)) {
          event.preventDefault();
          main.querySelectorAll('[data-action="card-answer"]')[Number(key) - 1]?.click();
          return;
        }
        if (!session.finished && (event.code === 'Space' || key === ' ')
          && !event.target.closest('a, summary, button:not([data-action="reveal"])')) {
          event.preventDefault();
          main.querySelector('[data-action="reveal"]')?.click();
          return;
        }
      }
    }
    if (examSession?.route === location.hash && examSession.questions.length && !examSession.finished && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const index = /^[1-4]$/.test(event.key) ? Number(event.key) - 1 : /^[a-d]$/i.test(event.key) ? event.key.toUpperCase().charCodeAt(0) - 65 : -1;
      if (index >= 0 && !examSession.answered && !EXAM_PARTS[examSession.part].sets && index < examSession.questions[examSession.index].choices.length) { event.preventDefault(); answerExam(index); return; }
      if (event.key === 'Enter' && examSession.answered && !event.target.closest('button, a, summary, [role="button"]')) { event.preventDefault(); nextExam(); return; }
    }
    if (event.code !== 'Space' || event.repeat || event.altKey || event.ctrlKey || event.metaKey
      || !listening || listening.route !== location.hash || !supportsSpeech) return;
    if (event.target.closest('button, a, summary, [role="button"], input, select, textarea, [contenteditable]')) return;
    event.preventDefault();
    toggleListening();
  });
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('scroll', () => {
    if (location.hash === '#/home' && !restoringHome) homePositions.set(selectedPackage, window.scrollY);
  }, {passive:true});
  document.addEventListener('click', event => {
    if (location.hash === '#/home' && event.target.closest('a[href^="#/"]')) homePositions.set(selectedPackage, window.scrollY);
  }, true);
  window.addEventListener('storage', event => {
    if (ready && event.storageArea === storage && (event.key === EXAM_KEY || event.key === null)) {
      examState = loadExamState();
      if (event.key === EXAM_KEY) { if (location.hash.startsWith('#/exam')) render(); return; }
    }
    if (!ready || event.storageArea !== storage) return;
    if (event.key === LEGACY_LEARNING_KEY) {
      toast('이전 버전 탭의 학습은 새 기록에 합쳐지지 않아요. 열려 있는 단어장 탭을 새로고침해 주세요.');
      return;
    }
    if (![null, LEARNING_KEY, CLOZE_UNKNOWN_KEY, PREFERENCE_KEY].includes(event.key)) return;
    clearTimeout(storageRefreshTimer);
    storageRefreshTimer = setTimeout(() => {
      const activeId = document.activeElement?.id;
      const choiceIndex = document.activeElement?.dataset.index;
      const position = window.scrollY;
      const nextState = loadSavedState();
      // Selection-only preference changes need no redraw or synchronization toast.
      if (JSON.stringify(nextState) === JSON.stringify(state)) return;
      state = nextState;
      render();
      const focused = activeId ? document.getElementById(activeId) : choiceIndex !== undefined ? main.querySelector(`.choice[data-index="${choiceIndex}"]`) : null;
      focused?.focus({preventScroll:true});
      window.scrollTo(0, position);
      if (!state.settings.autoSpeak && supportsSpeech && !listening?.playing && !examSession?.audioPlaying) window.speechSynthesis.cancel();
      toast('다른 탭의 변경 내용을 반영했어요.');
    }, 0);
  });
  window.addEventListener('offline', () => toast('오프라인이에요. 저장된 단어장은 계속 학습할 수 있어요.'));
  window.addEventListener('online', () => {
    toast('다시 연결되었어요.');
    if (ready) globalThis.resumeCloudSync?.();
  });

  async function init() {
    Core = window.Core;
    const required = ['chunkDays','dayLevels','wordId','cardUnitKey','cardDeckSignature','cardDraftFor','shuffle','buildQuiz','parseImport','defaultState','recordClozeAnswer','recordAnswer','recordConfused','markKnown','loadState','saveState','selectExamQuestions','validExamState','recordExamAnswer','examStats','examSetStats','mockScore','validMockState','wordSenses','localDay','addDays','logActivity','scheduleReview','seedReviews','dueReviews','toggleStar','streak','validLearningFields','mergeState'];
    if (!Core || required.some(name => typeof Core[name] !== 'function')) {
      main.innerHTML = empty('학습 기능을 준비하고 있어요', 'Core 모듈이 준비되면 새로고침해 주세요.');
      main.setAttribute('aria-busy', 'false');
      return;
    }
    try {
      storage = window.localStorage;
      const files = document.getElementById('vocabulary-files')?.textContent;
      if (files) vocabularyFiles = JSON.parse(files);
      if (requiresGermanProgress(storage) || storage.getItem(cloudMarker) === '1') {
        await loadVocabulary('VocabGermanProgress');
      }
      learningStorage = typeof navigator.locks?.request === 'function'
        ? await navigator.locks.request('vocab-master-card-ratings', () => openLearningStore(storage))
        : openLearningStore(storage);
      preferenceStorage = {
        getItem: key => storage.getItem(key.replace(LEGACY_LEARNING_KEY, PREFERENCE_KEY)),
        setItem: (key, value) => storage.setItem(key.replace(LEGACY_LEARNING_KEY, PREFERENCE_KEY), value)
      };
      state = loadSavedState({restoreSelection:true});
      listenSettings = loadListenSettings();
      examState = loadExamState();
      mockState = loadMockState();
    } catch (_) {
      main.innerHTML = empty('저장 공간에 접근할 수 없어요', '이 사이트의 저장 권한과 남은 공간을 확인한 뒤 새로고침해 주세요.');
      main.setAttribute('aria-busy', 'false');
      return;
    }
    if (!location.hash || location.hash === '#main') history.replaceState(null, '', '#/home');
    packageIndexPending = true;
    ready = true;
    if (location.hash.startsWith('#/exam') && !learningRouteBank(location.hash) && !germanExamRoute(location.hash) && !englishExamRoute(location.hash)) ensureExamBanks();
    render();
    globalThis.resumeCloudSync?.();
    try {
      const response = await fetch('./packages/index.json');
      if (!response.ok) throw new Error('Package index unavailable');
      const entries = await response.json();
      if (!Array.isArray(entries)) throw new Error('Invalid package index');
      // A stale cached index from before lazy loading lists bare file names; load those packages whole.
      if (entries.length && entries.every(entry => typeof entry === 'string')) {
        const pkgs = await Promise.all(entries.filter(file => /^[\w.-]+\.json$/.test(file))
          .map(file => fetch(`./packages/${file}`).then(r => r.ok ? r.json() : null).catch(() => null)));
        builtins = pkgs.filter(pkg => pkg && validPackage(pkg));
      } else
      // Only names and languages here; render() fetches a package's words when a screen needs them.
      builtins = entries.filter(entry => isObject(entry) && typeof entry.file === 'string' && /^[\w.-]+\.json$/.test(entry.file)
        && typeof entry.id === 'string' && entry.id && typeof entry.name === 'string' && entry.name.trim()
        && (entry.lang === undefined || typeof entry.lang === 'string') && (entry.languageName === undefined || typeof entry.languageName === 'string'))
        .map(entry => ({file:entry.file, id:entry.id, name:entry.name, ...(entry.lang ? {lang:entry.lang} : {}), ...(entry.languageName ? {languageName:entry.languageName} : {})}));
      if (builtins.length < entries.length) toast('일부 단어장을 불러오지 못했어요. 연결 후 새로고침해 주세요.');
    } catch (_) { toast('기본 단어장을 불러오지 못했어요. 연결 후 새로고침해 주세요.'); }
    packageIndexPending = false;
    const page = location.hash.split('/')[1];
    // Do not replace a running exam, a settings form or the focused search box.
    if (page === 'search') void discoverWordbooks(true);
    else if (!independentPage(page)) {
      render();
    }
    if ('serviceWorker' in navigator && ['http:', 'https:'].includes(location.protocol)) {
      let controlled = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', async () => {
        if (!navigator.serviceWorker.controller) return;
        if (!controlled) {
          controlled = true;
          // First navigation can read a book or part before the worker claims
          // this tab. Replay only those reads, reusing the browser HTTP cache.
          // Resource Timing lists in-flight reads only after they finish.
          await Promise.allSettled([
            ...Object.values(typeof packageLoads === 'undefined' ? {} : packageLoads),
            ...Object.values(typeof examBankRequests === 'undefined' ? {} : examBankRequests)
          ]);
          const scope = new URL('./', location.href).href;
          const opened = new Set(performance.getEntriesByType('resource').map(entry => entry.name)
            .filter(url => url.startsWith(scope) && /^(?:packages\/(?!index\.)[\w.-]+|questions\/toeic-part[1-7])\.json$/.test(url.slice(scope.length))));
          for (const url of opened) fetch(url, {cache:'force-cache'}).catch(() => {});
          return;
        }
        // Keep the current session alive until the user explicitly reloads.
        toast('새 버전이 준비됐어요 · ');
        const notice = document.querySelector('#toast');
        const reload = document.createElement('button');
        reload.type = 'button';
        reload.textContent = '새로고침';
        reload.addEventListener('click', () => location.reload(), {once:true});
        notice.append(reload);
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { notice.hidden = true; }, 15000);
      });
      navigator.serviceWorker.register('./sw.js').catch(() => toast('오프라인 준비에 실패했어요. 온라인 학습은 계속할 수 있어요.'));
    }
  }
  window.LearningUI?.mount(main, render);
  window.GermanExam?.mount(main, render);
  window.EnglishExam?.mount(main, render);
  init();
