/* Study screens: home, word list, Day, cards, multiple-choice quiz, example cloze and wrong-answer notes. */
  'use strict';
  // The card ratings sit above the mobile tab bar, even when text sizing changes the tab height.
  if (typeof ResizeObserver === 'function') {
    const tabBar = document.querySelector('.bottom-nav');
    if (tabBar) new ResizeObserver(() => {
      document.documentElement.style.setProperty('--study-tabs-height', `${tabBar.getBoundingClientRect().height}px`);
    }).observe(tabBar);
  }

  // The home list shows the wordbook's topics instead of Days (only when it has topics).
  let topicView = false;

  function currentCardDraft(pkg) {
    const candidates = Object.values(state.cardDrafts || {}).filter(draft => draft?.pkg === pkg.id)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    for (const candidate of candidates) {
      const unit = Core.studyUnit(pkg, candidate.unit);
      const draft = unit && Core.cardDraftFor(state, pkg.id, candidate.unit, unit.words);
      if (draft) return {draft, label:unit.label};
    }
    return null;
  }

  // A rating can coexist with an older wrong answer. Count each card only once.
  function studyStatus(pkgId, word) {
    const id = Core.learningWordId(pkgId, word);
    if (state.known[id]) return 'known';
    if (state.confused[id]) return 'confused';
    if (state.wrong[id]) return 'wrong';
    return '';
  }

  function bookSummary(pkg) {
    const totals = {known:0, confused:0, wrong:0};
    for (const word of pkg.words) {
      const status = studyStatus(pkg.id, word);
      if (status) totals[status]++;
    }
    const labels = {known:'알아요', confused:'헷갈려요', wrong:'몰라요<span class="rating-source"> (오답)</span>'};
    const sum = totals.known + totals.confused + totals.wrong;
    const format = n => n.toLocaleString('ko-KR');
    return `<div class="book-meter" aria-hidden="true">${Object.entries(totals).map(([key, n]) =>
      `<i class="rating-${key}" style="width:${n / (pkg.words.length || 1) * 100}%"></i>`).join('')}</div>
      <div class="book-legend">${Object.entries(totals).map(([key, n]) =>
        `<span><i class="rating-${key}"></i>${labels[key]} <b>${format(n)}</b></span>`).join('')}
        <span>${format(sum)} / ${format(pkg.words.length)}</span></div>`;
  }

  function studySidebar(today, count, due, stars) {
    const todayIndex = (new Date(`${today}T00:00`).getDay() + 6) % 7;
    const week = Array.from({length:7}, (_, i) => {
      const day = Core.addDays(today, i - todayIndex), record = state.activity[day];
      const total = record ? (record.studied ?? record.learned + record.reviewed) + record.exam : 0;
      const label = i === todayIndex ? '오늘' : new Date(`${day}T00:00`).toLocaleDateString('ko-KR', {weekday:'short'});
      return {label, total, future:i > todayIndex};
    });
    const peak = Math.max(1, ...week.map(day => day.total));
    const tomorrow = Core.addDays(today, 1), end = Core.addDays(today, 3);
    let next = 0, later = 0;
    for (const entry of Object.values(state.review)) {
      if (entry.due <= today || entry.due > end || !findPackage(entry.pkg)) continue;
      if (entry.due === tomorrow) next++;
      else later++;
    }
    const confused = Object.values(state.confused).sort((a, b) => b.count - a.count || a.en.localeCompare(b.en));
    return `<aside class="study-aside study-wide" hidden aria-label="학습 현황">
      <section><div class="study-between"><h2>연속 학습</h2><a href="#/stats">학습 통계</a></div>
        <div class="study-streak"><b>${count}</b>일</div>
        <small class="study-compact" hidden>이번 주 ${week.filter(day => day.total > 0).length}일 학습</small>
        <div class="study-week">${week.map(({label, total, future}) => `<span class="${future ? 'future' : label === '오늘' ? 'today' : ''}" title="${label} ${total}건" aria-label="${label} ${total}건"><i style="height:${Math.max(3, Math.round(52 * total / peak))}px"></i>${label}</span>`).join('')}</div>
        <p>이번 주 학습 ${week.reduce((sum, day) => sum + day.total, 0)}건 · 오늘 목표 ${Math.min(state.activity[today]?.learned || 0, state.daily.goal)}/${state.daily.goal}</p>
      </section>
      <section><h2>복습 예정</h2>
        <dl><div><dt>오늘</dt><dd>${due}</dd></div><div><dt>내일</dt><dd>${next}</dd></div><div><dt>2~3일 뒤</dt><dd>${later}</dd></div></dl>
        ${due ? `<a class="button-link" href="#/review">오늘 복습 ${due}개</a>${due > 50 ? '<p>한 번에 50개씩 복습해요</p>' : ''}` : '<p>오늘 복습할 단어를 모두 마쳤어요</p>'}
      </section>
      <section><div class="study-between"><h2>헷갈리는 단어</h2><a href="#/confused">전체 ${confused.length}</a></div>
        ${confused.length ? confused.slice(0, 3).map(item => `<div class="study-sample"><b>${escape(item.en)}</b><small>${escape(item.ko)}</small></div>`).join('') : '<p>‘헷갈려요’를 누른 단어가 모여요. 2번 연속 맞히거나 일반 카드에서 ‘알아요’를 누르면 목록에서 빠져요.</p>'}
        <a class="study-stars" href="#/starred">${icon('star')} 별표 단어 ${stars}개</a>
      </section>
    </aside>`;
  }

  function todayTarget(pkg) {
    const days = Core.chunkDays(pkg.words);
    const levels = Core.dayLevels(pkg), chosen = selectedLevels[pkg.id];
    const allowed = days.map((_, index) => index).filter(index => !levels.includes(chosen) || levels[index] === chosen);
    const next = allowed.find(index => !state.progress[`${pkg.id}:${index}`]?.studied) ?? -1;
    const resume = next < 0 ? allowed[0] ?? 0 : next;
    const inProgress = currentCardDraft(pkg);
    const active = inProgress ? inProgress.draft.unit : next;
    const label = inProgress ? inProgress.label : next < 0 ? '모든 Day를 마쳤어요' : `Day ${String(next + 1).padStart(2, '0')}`;
    const href = inProgress ? cardStudyHash(pkg.id, active) : dayHash(pkg.id, resume);
    return {days, next, resume, inProgress, active, label, href};
  }

  const goalDateKey = 'vocab-master-goal-celebrated';
  let celebratedDay = '';

  function celebrateDailyGoal(today, due) {
    const learned = state.activity[today]?.learned || 0;
    if (celebratedDay === today || learned < state.daily.goal || (due ?? dueEntries().length)) return;
    const announce = () => {
      if (celebratedDay === today) return;
      celebratedDay = today;
      try {
        if (storage.getItem(goalDateKey) === today) return;
        storage.setItem(goalDateKey, today);
      } catch (_) { /* The in-memory date still prevents repeats in this tab. */ }
      toast('오늘의 학습 목표를 달성했어요! 축하해요.');
      globalThis.AppSounds?.complete?.();
    };
    // Two tabs can finish the same day together. Check the marker inside the lock.
    if (navigator.locks?.request) void navigator.locks.request(goalDateKey, announce).catch(announce);
    else announce();
  }

  // Cards and cloze replace main, quizzes update their live region in place,
  // and a Day checkbox can finish the goal without replacing the screen.
  function checkStudyGoal() {
    if (!ready || !savedState || main.getAttribute?.('aria-busy') === 'true') return;
    if (!/^#\/(cards|review|practice|quiz|cloze|dictation|day)(\/|$)/.test(location.hash)) return;
    const today = Core.localDay();
    const saved = savedState.activity[today];
    if (saved && saved.learned === state.activity[today]?.learned && saved.reviewed === state.activity[today].reviewed) {
      celebrateDailyGoal(today);
    }
  }
  if (typeof MutationObserver === 'function') {
    const goalObserver = new MutationObserver(checkStudyGoal);
    goalObserver.observe(main, {childList:true});
    goalObserver.observe(quizAnnouncement, {childList:true});
  }
  document.addEventListener?.('change', event => {
    if (event.target.dataset?.action === 'known') checkStudyGoal();
  });

  // "오늘 할 것": due reviews, the first unfinished Day of this wordbook, the daily goal and the streak.
  function todayCard(pkg) {
    const today = Core.localDay(), done = state.activity[today] || {learned:0, reviewed:0};
    const due = dueEntries().length, goal = state.daily.goal;
    const {count, week} = Core.streak(state.activity, today);
    const {days, next, resume, inProgress, active, label, href} = todayTarget(pkg);
    const stars = Object.keys(state.stars).length;
    const confused = Object.keys(state.confused).length;
    const target = goal + done.reviewed + due, reached = Math.min(done.learned, goal) + done.reviewed;
    if (reached === target) celebrateDailyGoal(today, due);
    const goalText = `하루 목표 · 새 단어 ${Math.min(done.learned, goal)}/${goal} · 복습 ${done.reviewed}/${done.reviewed + due}`;
    const weekday = ['일', '월', '화', '수', '목', '금', '토'];
    const mobile = `<section class="hero today-card" aria-label="오늘 할 것"><div class="hero-heading"><h2>오늘 할 것</h2><span>${count ? `연속 ${count}일 학습` : '오늘 첫 학습을 시작해요'}</span></div>
      <ol class="streak-week" aria-label="최근 7일 학습 기록">${week.map((active, i) => {
        const day = Core.addDays(today, i - 6), label = i === 6 ? '오늘' : weekday[new Date(`${day}T00:00`).getDay()];
        return `<li class="${active ? 'is-active' : ''}" aria-label="${escape(label)} ${active ? '학습함' : '학습 안 함'}">${escape(label)}</li>`;
      }).join('')}</ol>
      <div class="today-row"><p><strong>복습 ${due}개</strong><small>${due ? `오늘 다시 볼 단어예요${due > 50 ? ' · 한 번에 50개씩' : ''}` : '오늘 복습할 단어를 모두 마쳤어요'}</small></p>${due ? `<a class="button-link primary" href="#/review">복습 시작</a>` : ''}</div>
      ${inProgress ? `<div class="today-row"><p><strong>${escape(inProgress.label)} 카드 학습 중</strong><small>${inProgress.draft.answers.length} / ${inProgress.draft.total}장 평가함</small></p><a class="button-link${due ? '' : ' primary'}" href="${cardStudyHash(pkg.id, inProgress.draft.unit)}">이어 풀기</a></div>`
        : `<div class="today-row"><p><strong>${next < 0 ? '모든 Day를 마쳤어요' : `Day ${String(next + 1).padStart(2, '0')} 학습 시작`}</strong><small>${escape(pkg.name)} · ${days[resume]?.length || 0}단어</small></p><a class="button-link${!due && next >= 0 ? ' primary' : ''}" href="${dayHash(pkg.id, resume)}">${next < 0 ? '다시 학습' : '학습'}</a></div>`}
      <div class="today-goal"><div class="hero-meta"><span>${goalText}</span><span>${target ? Math.round(reached / target * 100) : 100}%</span></div>${meter(reached, target, '하루 목표 진행')}</div></section>
      <div class="saved-wordbook-links">
        <a class="day-card" href="#/starred"><span class="day-number star-mark" aria-hidden="true">${icon('star')}</span><div><div class="day-title"><strong>별표 단어</strong></div><div class="day-meta"><span>${stars ? `${stars}개` : '단어 옆 별표를 누르면 여기에 모여요'}</span></div></div><span class="chevron" aria-hidden="true">${icon('chevron-right')}</span></a>
        <a class="day-card" href="#/confused"><span class="day-number" aria-hidden="true">${icon('book-open')}</span><div><div class="day-title"><strong>헷갈리는 단어</strong></div><div class="day-meta"><span>${confused}개</span></div></div><span class="chevron" aria-hidden="true">${icon('chevron-right')}</span></a>
      </div>`;
    const detail = inProgress ? `${inProgress.draft.answers.length} / ${inProgress.draft.total}장 평가함`
      : next < 0 ? `Day ${String(resume + 1).padStart(2, '0')}` : '';
    const date = new Date(`${today}T00:00`).toLocaleDateString('ko-KR', {month:'long', day:'numeric', weekday:'long'});
    const hero = `<section class="study-today study-wide" hidden aria-label="오늘 할 것">
      <div class="study-between"><h2>오늘 할 것</h2><time datetime="${today}"><span class="study-date-full">${date}</span><span class="study-compact" hidden>${date.replace(/요일$/, '')}</span></time></div>
      <div class="study-between study-start"><div><h3>${escape(label)}</h3>${detail ? `<p>${detail}</p>` : ''}<p>${goalText}</p></div>
        <a class="button-link primary" href="${href}">${inProgress ? '이어 풀기' : next < 0 ? '다시 학습' : '학습 시작'} ${icon('arrow-right')}</a>
      </div>${bookSummary(pkg)}
    </section>`;
    return {mobile, hero, active:String(active), aside:studySidebar(today, count, due, stars)};
  }

  // A deliberate book selection is already persisted across reloads. Both
  // ways out of the welcome card save one, so no new storage format is needed.
  function shouldOfferStart() {
    const hasEntries = records => !!records && Object.keys(records).length > 0;
    if (['known','wrong','confused','clozeUnknown','progress','cardDrafts','review','stars','activity','custom','germanLegacy']
      .some(field => hasEntries(state[field]))) return false;
    if (typeof examState !== 'undefined' && hasEntries(examState.answers)) return false;
    if (typeof mockState !== 'undefined' && (mockState.attempts.length || hasEntries(mockState.progress))) return false;
    try {
      // A returning account can have an empty local store while its records are downloading.
      if (storage.getItem(cloudMarker) === '1' || accountStatus.email || accountStatus.busy) return false;
      if (Core.loadState(preferenceStorage).progress['preferences:selection']) return false;
      const banks = globalThis.LearningBank?.exportBackup().banks;
      return !Object.values(banks || {}).some(bank => bank.session || hasEntries(bank.answers));
    } catch (_) {
      // Unreadable history is not evidence of a new learner.
      return false;
    }
  }

  function startBookOptions(language, selected) {
    return packages().filter(book => languageName(book.id) === language).map(book =>
      `<option value="${escape(book.id)}"${book.id === selected ? ' selected' : ''}>${escape(book.name)}</option>`
    ).join('');
  }

  function startCard(languages, language) {
    if (!shouldOfferStart()) return '';
    const goals = [...new Set([10, 20, 30, 50, 100, state.daily.goal])].sort((a,b) => a-b);
    return `<form class="study-welcome" id="study-welcome" aria-labelledby="welcome-title">
      <h2 id="welcome-title">어떤 단어로 시작할까요?</h2>
      <label>언어<select name="language">${languages.map(name =>
        `<option${name === language ? ' selected' : ''}>${escape(name)}</option>`).join('')}</select></label>
      <label>단어장<select name="book">${startBookOptions(language, selectedPackage)}</select></label>
      <label>하루 목표<select name="goal">${goals.map(n =>
        `<option value="${n}"${n === state.daily.goal ? ' selected' : ''}>${n}단어</option>`).join('')}</select></label>
      <button class="primary" type="submit" value="start">시작하기 ${icon('arrow-right')}</button>
      <button type="submit" value="later">나중에</button>
    </form>`;
  }

  // A preference-only update intentionally skips the normal home redraw in app.js.
  globalThis.addEventListener?.('storage', event => {
    if (event.storageArea !== storage || event.key !== PREFERENCE_KEY) return;
    const card = document.getElementById('study-welcome');
    if (card && !shouldOfferStart()) card.remove();
  });

  document.addEventListener?.('change', event => {
    const field = event.target;
    if (field.form?.id !== 'study-welcome' || field.name !== 'language') return;
    field.form.elements.book.innerHTML = startBookOptions(field.value, selectedByLanguage[field.value]);
  });

  document.addEventListener?.('submit', event => {
    const form = event.target;
    if (form.id !== 'study-welcome') return;
    event.preventDefault();
    if (!shouldOfferStart()) { render(); return; }
    const later = event.submitter?.value === 'later';
    const previous = {state, selectedPackage, selectedByLanguage};
    if (!later) {
      const {book, language, goal} = form.elements;
      const count = Number(goal.value);
      if (!findPackage(book.value) || languageName(book.value) !== language.value ||
          !Number.isInteger(count) || count < 1 || count > 200) return;
      selectedPackage = book.value;
      state = {...state, daily:{...state.daily, goal:count}};
    }
    if (!persist({saveSelection:true})) {
      ({state, selectedPackage, selectedByLanguage} = previous);
      return;
    }
    if (later) {
      render();
      main.focus({preventScroll:true});
    } else location.hash = dayHash(selectedPackage, 0);
  });

  function renderHome() {
    const all = packages();
    const pkg = findPackage(selectedPackage) || all[0];
    if (!pkg) return empty('나만의 단어장을 만들어 볼까요?', '설정에서 텍스트나 파일로 단어를 가져올 수 있어요.', '#/settings', '단어장 가져오기');
    selectedPackage = pkg.id;
    const days = Core.chunkDays(pkg.words);
    const dayLevels = Core.dayLevels(pkg);
    const levels = [...new Set(dayLevels.filter(name => name !== null))];
    const selectedLevel = levels.includes(selectedLevels[pkg.id]) ? selectedLevels[pkg.id] : null;
    const visibleDays = days.map((words, index) => ({words, index}))
      .filter(({index}) => selectedLevel === null || dayLevels[index] === selectedLevel);
    const languages = [...new Set(all.map(item => languageName(item.id)))], language = languageName(pkg.id);
    const topics = [];
    for (const [index,topic] of (pkg.topics || []).entries()) {
      const key = `t${index}`, unit = Core.studyUnit(pkg,key);
      if (unit) topics.push({key,name:topic.name,unit});
      if (unit && !topicView) break; // Only the view switch needs a topic in Day mode.
    }
    const byTopic = topicView && topics.length > 0;
    const viewSwitch = topics.length ? `<div class="language-switch view-switch" role="group" aria-label="학습 방식 선택"><button class="segment" data-action="home-view" data-view="day" aria-pressed="${!byTopic}">Day별</button><button class="segment" data-action="home-view" data-view="topic" aria-pressed="${byTopic}">주제별</button></div>` : '';
    const plan = todayCard(pkg);
    const units = byTopic ? topics.map(({key, name, unit}) => ({
      key, group:name, label:unit.label, words:unit.words, number:unit.label === name ? 1 : unit.label.slice(name.length + 1)
    })) : visibleDays.map(({index, words}) => ({
      key:index, group:dayLevels[index], label:`Day ${index + 1}`, words, number:index + 1
    }));
    const description = byTopic ? `${new Set(topics.map(topic => topic.name)).size}개 주제 · 상황별 단어` : `${days.length} Days · Day당 최대 20단어`;
    const levelRange = !byTopic && levels.length > 1 ? [levels[0], levels.at(-1)].map(name => name.split(' ')[0]).join('–') : '';
    const heading = byTopic ? '주제별 학습' : selectedLevel ?? 'Day별 학습';
    const finished = units.filter(({key}) => state.progress[`${pkg.id}:${key}`]?.studied).length;
    // Keep the current Day in the first grid. Remember expansion for the
    // lifetime of this book, including a trip to a Day and back.
    if (!byTopic && units.length > 36 && !renderHome.expanded) {
      renderHome.expanded = new WeakSet();
      main?.addEventListener?.('click', event => {
        const button = event.target.closest?.('[data-expand-days]');
        if (!button) return;
        const book = findPackage(selectedPackage);
        renderHome.expanded.add(book.words);
        const index = Number(button.dataset.expandDays);
        render();
        const link = main.querySelectorAll('.day-list .day-card')[index];
        link?.focus({preventScroll:true});
        link?.scrollIntoView({block:'center'});
      });
    }
    const size = byTopic || renderHome.expanded?.has(pkg.words) ? units.length : 36;
    const current = units.findIndex(unit => String(unit.key) === plan.active);
    const start = Math.max(0,Math.min(current - 6,units.length - size));
    const end = start + size;
    const more = (index,label) => `<button type="button" class="secondary" style="grid-column:1/-1" data-expand-days="${index}">${label} Day 더 보기</button>`;
    return `${startCard(languages, language)}<div class="study-library">
      ${featureLinks()}<div class="page-intro"><h1>${escape(pkg.name)}</h1><p>${escape(description)}${levelRange ? `<span class="study-compact" hidden> · ${escape(levelRange)}</span>` : ''}${!byTopic && levels.length > 1 ? `<span class="study-wide" hidden> · ${escape(levels[0])}부터 ${escape(levels.at(-1))}까지</span>` : ''}</p></div>
      ${!byTopic && !navigator.onLine ? '<p class="offline-banner">오프라인 학습 중 · 기록은 이 기기에 저장돼요.</p>' : ''}
      <div class="home-controls">${languages.length > 1 ? `<div class="language-switch" role="group" aria-label="언어 선택">${languages.map(name => `<button class="segment" data-action="pick-language" data-language="${escape(name)}" aria-pressed="${name === language}">${escape(name)}</button>`).join('')}</div>` : ''}
      <label class="package-picker"><span class="field-label">지금 학습할 ${escape(language)} 단어장</span><span class="study-wide" hidden>단어장 바꾸기</span><select id="package-select" aria-label="${escape(language)} 단어장 선택">${all.filter(item => languageName(item.id) === language).map(item => `<option value="${escape(item.id)}" ${item.id === pkg.id ? 'selected' : ''}>${escape(item.name)}</option>`).join('')}</select></label>
      ${!byTopic && levels.length > 1 ? `<div class="level-filter" role="group" aria-label="난이도 레벨 선택"><button class="level-chip" data-action="filter-level" data-level="-1" aria-pressed="${selectedLevel === null}">전체</button>${levels.map((name, index) => `<button class="level-chip" data-action="filter-level" data-level="${index}" aria-pressed="${selectedLevel === name}">${escape(name)}</button>`).join('')}</div>` : ''}</div>
      ${plan.mobile}${plan.hero}
      ${viewSwitch}<div class="section-heading"><h2>${escape(heading)}</h2><small>학습 완료 ${finished} / ${units.length}${byTopic ? '' : ' Days'}</small></div>
      <div class="day-list">${start ? more(start-1,'이전') : ''}${units.slice(start,end).map(({key, group, label, words, number}, position) => {
        const count = words.filter(word => isKnown(pkg.id, word)).length;
        const progress = state.progress[`${pkg.id}:${key}`];
        const title = group != null && (!position || units[start + position - 1].group !== group)
          ? `<h3 class="level-heading">${escape(group)}</h3>` : '';
        const active = String(key) === plan.active;
        const inProgress = !progress?.studied && (progress?.studied === false || state.cardDrafts?.[`${pkg.id}:${key}`]);
        const note = inProgress ? '학습 중' : active ? '오늘 학습' : progress?.studied ? (count === words.length ? '완료' : '복습 남음') : count ? '학습 중' : '시작 전';
        const sample = escape(words.slice(0, 3).map(word => word[0]).join(' · '));
        return `${title}<a class="day-card" href="${dayHash(pkg.id, key)}" title="${sample}"${active ? ' aria-current="step"' : ''} aria-label="${escape(label)}, ${words.length}단어, 아는 단어 ${count}개, ${progress?.studied ? '학습 완료' : inProgress ? '학습 중' : '학습 미완료'}, ${progress?.best != null ? `퀴즈 최고 ${progress.best}점` : '퀴즈 기록 없음'}">
          <span class="day-number"><small>${byTopic ? 'Part' : 'Day'}</small>${escape(String(number || 1).padStart(2, '0'))}</span>
          <div><div class="day-title"><strong>${sample}</strong></div>
            <span class="study-wide day-percent" hidden>${count ? Math.round(count / words.length * 100) + '%' : ''}</span>
            ${meter(count, words.length, '', true, true)}
            <div class="day-meta"><span>아는 단어 ${count} / ${words.length}</span><span class="study-wide" hidden>${note}</span><span class="score-pill">${progress?.best != null ? `최고 ${progress.best}점` : progress?.studied ? '학습 완료' : ''}</span></div>
          </div><span class="chevron" aria-hidden="true">${icon('chevron-right')}</span></a>`;
      }).join('')}${end < units.length ? more(end,'다음') : ''}</div>
    </div>${plan.aside}`;
  }

  const cardStudyHash = (pkgId, day) => `#/cards/${path(pkgId)}/${escape(day)}`;

  function cardCheckpoint(pkgId, day, words) {
    const unit = Core.cardUnitKey(day), deck = Core.cardDeckSignature(words);
    if (unit === null || !deck || !/^[\w.-]{1,128}$/.test(pkgId)) return null;
    const stored = Core.cardDraftFor(state, pkgId, unit, words);
    return {key:`${pkgId}:${unit}`, pkg:pkgId, unit, deck, total:words.length, stored,
      token:stored?.token || globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      answers:stored ? [...stored.answers] : []};
  }

  function dayStatus(pkgId, word) {
    const status = studyStatus(pkgId, word);
    if (status) return {known:'알아요', confused:'헷갈려요', wrong:'몰라요'}[status];
    return state.review[Core.learningWordId(pkgId, word)] ? '복습 중' : '학습 전';
  }

  // The delegated handlers update the checkboxes and stars in place, without a render.
  function updateDaySummary(event) {
    const row = event.target.closest?.('.word-row');
    if (!row || !main.querySelector('.day-counts')) return;
    const input = row.querySelector('[data-action="known"]');
    if (!input) return;
    const pkg = findPackage(input.dataset.pkg);
    const {words} = Core.studyUnit(pkg, input.dataset.day);
    const word = words[input.dataset.index];
    input.dataset.rating = studyStatus(pkg.id, word);
    row.querySelector('.day-status').textContent = dayStatus(pkg.id, word);
    main.querySelector('.day-known').textContent = words.filter(word => isKnown(pkg.id, word)).length;
    const active = main.querySelector('[data-day-filter][aria-pressed="true"]');
    applyDayFilter(active.dataset.dayFilter, pkg.id, words);
    if (row.hidden) active.focus({preventScroll:true});
  }
  document.addEventListener?.('change', event => {
    if (event.target.dataset?.action === 'known') updateDaySummary(event);
  });
  document.addEventListener?.('click', event => {
    const filter = event.target.closest?.('[data-day-filter]');
    if (filter) {
      const {pkg, day} = filter.parentElement.dataset;
      applyDayFilter(filter.dataset.dayFilter, pkg, Core.studyUnit(findPackage(pkg), day).words);
      return;
    }
    if (event.target.closest?.('.star-button')) updateDaySummary(event);
    if (event.target.closest?.('[data-action="quiz-cards"]') && session?.type === 'quiz' && !session.questions.length) {
      startSession('cards', session.items, {returnHash:session.returnHash, label:session.label});
    }
  });

  const dayFilters = {all:'전체', starred:'별표', wrong:'몰라요', confused:'헷갈려요', known:'알아요'};

  function daySelection(pkgId, words, filter) {
    const counts = {all:words.length, starred:0, wrong:0, confused:0, known:0};
    const visible = words.map(word => {
      const status = studyStatus(pkgId, word), starred = isStarred(pkgId, word);
      if (status) counts[status]++;
      if (starred) counts.starred++;
      return filter === 'all' || (filter === 'starred' ? starred : status === filter);
    });
    return {counts, visible};
  }

  // Keep rows in their original order: search and the known checkbox use Day indices.
  function applyDayFilter(filter, pkgId, words) {
    const {counts, visible} = daySelection(pkgId, words, filter);
    main.querySelectorAll('[data-day-filter]').forEach(button => {
      const key = button.dataset.dayFilter;
      button.setAttribute('aria-pressed', String(key === filter));
      button.querySelector('b').textContent = counts[key];
    });
    main.querySelectorAll('.day-words > .word-row').forEach((row, index) => { row.hidden = !visible[index]; });
    main.querySelector('.day-filter-empty').hidden = counts[filter] > 0;
  }

  function dayWordRow(pkgId, day, word, index, visible) {
    // Keep the original disclosure and its speech controls; use the example as its wide label.
    const content = wordHTML(word, meaningsHidden, true, pkgId, {showConfused:true});
    const preview = `<summary><span>예문 보기</span><span class="day-preview study-wide" hidden lang="${escape(packageLang(pkgId))}" title="${escape(word[3])}">${escape(word[3])}</span></summary>`;
    return `<li class="word-row"${visible ? '' : ' hidden'}>
      <div class="word-content">${word[3] ? content.replace('<summary>예문 보기</summary>', () => preview) : content}</div>
      ${speaker(word[0], pkgId)}${starButton(word, pkgId)}
      <label class="check-label"><input type="checkbox" data-action="known" data-pkg="${escape(pkgId)}" data-day="${escape(day)}" data-index="${index}" data-rating="${studyStatus(pkgId, word)}" aria-label="${escape(word[0])} 알아요" ${isKnown(pkgId, word) ? 'checked' : ''}>
        <span class="day-status study-wide" hidden>${dayStatus(pkgId, word)}</span></label>
    </li>`;
  }

  function dayStep(pkg, day, step) {
    const next = Number(day) + step;
    if (!/^\d+$/.test(day) || next < 0 || !Core.studyUnit(pkg, next)) return '';
    return step < 0
      ? `<a class="button-link" href="${dayHash(pkg.id, next)}">${icon('arrow-left')} 이전 Day</a>`
      : `<a class="button-link day-next" href="${dayHash(pkg.id, next)}">다음 Day ${icon('arrow-right')}</a>`;
  }

  function dayResultActions(run) {
    if (!run.dayKey || run.review || run.route?.startsWith('#/practice/')) return '';
    const day = run.dayKey.split(':').at(-1);
    const pkg = findPackage(run.items[0].pkgId);
    if (!pkg?.words || !/^\d+$/.test(day)) return '';
    const quiz = run.type === 'cards'
      ? `<button class="primary" data-action="start-quiz" data-pkg="${escape(pkg.id)}" data-day="${day}" data-mode="en2ko">퀴즈로 확인</button>` : '';
    return quiz + dayStep(pkg, day, 1);
  }

  // day: unit key from the route (Day number or "t<n>" topic); unit: Core.studyUnit(pkg, day).
  function renderDay(pkg, day, unit = Core.studyUnit(pkg, day)) {
    if (!unit) return empty('해당 Day를 찾을 수 없어요', '단어장에서 학습할 Day를 선택해 주세요.');
    const {words, label} = unit;
    const clozeCount = words.filter(word => clozeFor({pkgId:pkg.id, word})).length;
    const origin = `data-pkg="${escape(pkg.id)}" data-day="${escape(day)}"`;
    const short = languageShort(pkg.id);
    const cardDraft = Core.cardDraftFor(state, pkg.id, day, words);
    const progress = cardDraft ? `<div class="day-card-resume"><small id="day-card-progress">${cardDraft.answers.length} / ${cardDraft.total}장 평가함</small><button class="day-card-restart" data-action="restart-cards" ${origin}>처음부터</button></div>` : '';
    const level = /^\d+$/.test(day) ? Core.dayLevels(pkg)[day] : null;
    const previous = main?.querySelector?.('.day-counts');
    const filter = previous?.dataset?.pkg === pkg.id && previous.dataset.day === String(day)
      ? previous.querySelector('[aria-pressed="true"]')?.dataset.dayFilter || 'all' : 'all';
    const {counts, visible} = daySelection(pkg.id, words, filter);
    const steps = dayStep(pkg, day, -1) + dayStep(pkg, day, 1);
    const filters = Object.entries(dayFilters).map(([key, label]) =>
      `<button type="button" data-day-filter="${key}" aria-controls="day-words" aria-pressed="${key === filter}">${label} <b>${counts[key]}</b></button>`).join('');
    return `<header class="day-intro"><a class="back-link" href="#/home">${icon('arrow-left')} <span class="study-mobile">단어장으로</span><span class="study-wide" hidden>${escape(pkg.name)}</span></a>${intro(pkg.name, label, `${words.length}개 단어`)}
      <div class="study-wide day-description" hidden>${words.length}단어${level ? ' · ' + escape(level) : ''} · 외움 <span class="day-known">${words.filter(word => isKnown(pkg.id, word)).length}</span> / ${words.length}</div></header>
      <div class="day-actions"><button class="primary day-cards-cta" data-action="start-cards" ${origin}${cardDraft ? ' aria-describedby="day-card-progress"' : ''}>${cardDraft ? '카드 이어 풀기' : '카드 학습 시작'} ${icon('arrow-right')}</button>
        ${progress}
        <div class="day-alt-modes" role="group" aria-label="다른 학습 방식">
          <div class="day-quiz-modes"><button data-action="start-quiz" ${origin} data-mode="en2ko">퀴즈 ${short} ${icon('arrow-right')} 한</button><button data-action="start-quiz" ${origin} data-mode="ko2en">퀴즈 한 ${icon('arrow-right')} ${short}</button></div>
          <div class="day-extra-modes"><button class="secondary" data-action="start-cloze" ${origin} ${!clozeCount ? 'disabled aria-describedby="day-no-cloze"' : ''}>예문 빈칸${clozeCount && clozeCount < words.length ? ` <small>· ${clozeCount}문제</small>` : ''}</button><button class="secondary" data-action="start-dictation" ${origin} ${!supportsSpeech ? 'disabled aria-describedby="day-no-speech"' : ''}>받아쓰기</button><button class="secondary" data-action="start-listen" ${origin} aria-label="${escape(label)} 듣기" ${!supportsSpeech ? 'disabled aria-describedby="day-no-speech"' : ''}>${icon('headphones')} 듣기</button></div>
          ${typeof contextPracticeLink === 'function' ? contextPracticeLink(pkg, day, unit) : ''}
        </div>
        ${!clozeCount ? '<p class="session-note" id="day-no-cloze">예문에서 단어를 찾지 못해 예문 빈칸 문제를 만들 수 없어요.</p>' : ''}
        ${!supportsSpeech ? '<p class="session-note" id="day-no-speech">이 브라우저는 음성 합성을 지원하지 않아요.</p>' : ''}
      </div>
      ${/^german-(?:a[12]|b[12]|c[12])$/.test(pkg.id) ? '<details class="german-guide"><summary>독일어 문법 표시 읽기</summary><p><b>관사와 성:</b> 사전형에서 der는 남성, die는 여성, das는 중성이에요. 문법상 성은 사람이나 동물의 성별과 항상 같지 않아요. 예: das Mädchen(소녀).</p><p><b>복수:</b> 주격 복수 관사는 die예요. 같은 단어라도 뜻에 따라 복수형이 다를 수 있어요. die Bank는 은행이면 Banken, 벤치면 Bänke예요.</p><p><b>분리 동사·격:</b> anrufen(전화하다)은 평서문에서 Ich rufe dich an.처럼 갈라져요. mit는 여격, für는 대격과 쓰여요.</p></details>' : ''}
      <div class="section-heading day-word-heading"><h2>오늘의 단어 <span class="pill">${words.length}</span></h2><div class="day-counts" role="group" aria-label="단어 필터" ${origin}>${filters}</div><label class="toggle-label"><input id="hide-meanings" type="checkbox" ${meaningsHidden ? 'checked' : ''}> 뜻 가리기</label></div>
      <ul class="word-list day-words" id="day-words">${words.map((word, index) => dayWordRow(pkg.id, day, word, index, visible[index])).join('')}
        <li class="day-filter-empty"${counts[filter] ? ' hidden' : ''}><span role="status">이 필터에 해당하는 단어가 없어요.</span></li></ul>
      ${steps ? `<nav class="day-steps" aria-label="Day 이동">${steps}</nav>` : ''}`;
  }

  const reviewModeKey = 'vocab-master-review-mode';
  const reviewModes = [
    ['cards', '카드', '뜻을 떠올린 뒤 기억한 정도를 표시해요.'],
    ['quiz', '퀴즈', '보기 네 개 중 알맞은 뜻을 골라요.'],
    ['cloze', '예문 빈칸', '문장에 빠진 단어를 직접 입력해요.']
  ];

  function reviewPicker(count) {
    let saved;
    try { saved = storage.getItem(reviewModeKey); } catch (_) { /* Use the default in private mode. */ }
    const mode = reviewModes.some(([id]) => id === saved) ? saved : 'cards';
    return `<section class="review-picker">
      ${back('#/home', '단어장으로')}
      <h1>오늘의 복습 <span>${count}개</span></h1>
      <form id="review-start">
        <fieldset><legend>복습 방식</legend>
          ${reviewModes.map(([id, label, detail]) => `<label>
            <input type="radio" name="method" value="${id}" ${id === mode ? 'checked' : ''}>
            <span><strong>${label}</strong><small>${detail}</small></span>
          </label>`).join('')}
        </fieldset>
        <p>틀린 단어는 마지막에 한 번 더 나와요. 첫 답변만 복습 일정에 반영돼요.</p>
        <button class="primary full" type="submit">복습 시작${count > 50 ? ' · 50개씩' : ''} ${icon('arrow-right')}</button>
      </form>
    </section>`;
  }

  function startReview(type) {
    if (location.hash !== '#/review' || !reviewModes.some(([id]) => id === type)) return;
    const items = dueEntries().filter(entry => entry.word).slice(0, 50).map(entry => ({pkgId:entry.pkg, word:entry.word}));
    if (!items.length) { session = null; render(); return; }
    try { storage.setItem(reviewModeKey, type); } catch (_) { toast('복습 방식은 이번에만 적용돼요.'); }
    startSession(type, items, {route:location.hash, returnHash:'#/home', label:'오늘의 복습', review:true});
    window.scrollTo?.(0, 0);
    main.querySelector('[data-action="reveal"], .choice, #cloze-input')?.focus({preventScroll:true});
  }

  document.addEventListener?.('submit', event => {
    if (event.target.id !== 'review-start') return;
    event.preventDefault();
    startReview(event.target.elements.method.value);
  });

  document.addEventListener?.('click', event => {
    if (event.target.closest?.('[data-action="review-more"]') && session?.review && session.finished) startReview(session.type);
  });

  function startSession(type, items, options = {}) {
    if (!items.length) { toast('학습할 단어가 없어요.'); return; }
    const route = options.route || `#/practice/${type}/${++practiceId}`;
    const next = {type, route, items, index:0, revealed:false, known:[], unknown:[], confused:[], missed:[], correct:0, answered:false, selected:null, finished:false, mode:options.mode || 'en2ko', returnHash:options.returnHash || '#/wrong', label:options.label || '오답 복습', dayKey:options.dayKey || null, review:!!options.review};
    if (type === 'cards' && options.checkpoint) {
      next.checkpoint = options.checkpoint;
      next.index = next.checkpoint.answers.length;
      // Rebuild the session summary queues without regrading any saved ratings.
      next.checkpoint.answers.forEach((answer, i) => next[answer].push(items[i]));
    }
    if (type === 'quiz') {
      // Each word uses the FULL pool of its own package, including mixed-package reviews.
      next.questions = Core.shuffle(items.flatMap(item => {
        const pool = findPackage(item.pkgId)?.words || items.filter(candidate => candidate.pkgId === item.pkgId).map(candidate => candidate.word);
        return Core.buildQuiz([item.word], next.mode, pool)
          .filter(question => question.choices.length === 4)
          .map(question => ({...question, pkgId:item.pkgId}));
      }));
      if (!next.questions.length) next.finished = true;
    }
    if (type === 'cloze') {
      next.questions = Core.shuffle(items.map(item => ({...item, ...(item.savedCloze||clozeFor(item))})).filter(question => question.cloze));
      Object.assign(next, {hint:0, hinted:0, input:'', notice:'', lastCorrect:null});
      if (!next.review && !next.questions.length) { toast('예문 빈칸 문제를 만들 수 있는 단어가 없어요.'); return; }
    }
    if (next.review) {
      if (next.questions && !next.questions.length) {
        toast('이 단어들로 문제를 만들 수 없어 카드로 복습해요.');
        return startSession('cards', items, options);
      }
      next.firstCount = next.questions?.length ?? items.length;
      if (next.firstCount < items.length) toast('문제를 만들 수 없는 단어는 남은 복습에 보관해요.');
    }
    session = next;
    if (location.hash === route) render(); else location.hash = route;
  }

  function autoSpeak() {
    if (session?.type !== 'cards' || session.finished || session.spokenIndex === session.index || !state.settings?.autoSpeak) return;
    const item = session.items[session.index];
    session.spokenIndex = session.index;
    speak(item.word[0], packageLang(item.pkgId));
  }

  function completeSession() {
    if (session.finished) return;
    session.finished = true;
    if (session.dayKey) {
      const previous = state.progress[session.dayKey] || {};
      state.progress[session.dayKey] = session.type === 'cards'
        ? {...previous, studied:previous.studied === true || (session.index === session.items.length && session.unknown.length === 0)}
        : {...previous, best:Math.max(previous.best || 0, Math.round(session.correct / session.questions.length * 100))};
    }
  }

  // Preview the real review schedule against a private copy of only this word.
  function reviewHint(pkgId, word, correct) {
    const today = Core.localDay(), id = Core.learningWordId(pkgId, word);
    const preview = Core.defaultState();
    if (state.review[id]) preview.review[id] = {...state.review[id]};
    Core.scheduleReview(preview, pkgId, word, correct, today);
    const days = (Date.parse(preview.review[id].due) - Date.parse(today)) / 86400000;
    return `<small class="study-wide" hidden>${days === 1 ? '내일 다시' : days + '일 뒤 복습'}</small>`;
  }

  function cardSummary(s, knownLabel, unknownLabel) {
    return `<aside class="study-aside study-wide" hidden aria-label="이번 학습">
      <section><h2>이번 학습</h2><dl>
        <div><dt>${knownLabel}</dt><dd>${s.known?.length || 0}</dd></div>
        <div><dt>헷갈려요</dt><dd>${s.confused?.length || 0}</dd></div>
        <div><dt>${unknownLabel}</dt><dd>${s.unknown?.length || 0}</dd></div>
        <div><dt>남은 카드</dt><dd>${s.items.length - s.index}</dd></div>
      </dl></section>
    </aside>`;
  }

  // Derive the tail from committed misses so undo and failed saves never leave a stale card.
  function syncReviewCards(s) {
    if (s.items.length !== s.firstCount + s.unknown.length) {
      s.items = s.items.slice(0, s.firstCount).concat(s.unknown);
    }
    s.finished = s.index >= s.items.length;
  }

  const repeatingReview = s => s.review && s.index >= s.firstCount;
  function reviewCount(s) {
    if (!s.review || !s.firstCount) return '';
    const count = s.type === 'cards' ? s.unknown.length : s.missed.length;
    return count ? `<small class="review-count">재출제 ${count}개</small>` : '';
  }

  function finishRecall(s, undo) {
    if (undo) {
      s.index--;
      s.revealed = s.recallUndo.revealed;
      s.recallUndo = null;
    } else {
      s.recallUndo = {revealed:s.revealed};
      s.undo = null;
      s.index++;
      s.revealed = false;
    }
    render();
    window.scrollTo?.(0, 0);
    main.querySelector('[data-action="reveal"], [data-action="review-more"], [data-action="return"]')?.focus({preventScroll:true});
  }

  // Keyboard ratings also click these buttons. Consume only second attempts
  // before the main rating handler, without writing any study records.
  document.addEventListener?.('click', event => {
    const s = session;
    if (s?.type !== 'cards' || !repeatingReview(s) || s.route !== location.hash) return;
    const button = event.target.closest?.('button[data-action]');
    const action = button?.dataset.action;
    if ((action === 'card-answer' && !s.finished) || (action === 'undo-card' && s.recallUndo)) {
      event.stopPropagation();
      finishRecall(s, action === 'undo-card');
    }
  }, true);

  document.addEventListener?.('keydown', event => {
    if (!session?.recallUndo || session.route !== location.hash || event.defaultPrevented || event.isComposing
      || event.repeat || event.ctrlKey || event.altKey || event.metaKey || !['Z','z'].includes(event.key)
      || event.target.closest('input, select, textarea, [contenteditable]')) return;
    event.preventDefault();
    finishRecall(session, true);
  });

  function reviewResult(s, undo = '') {
    const left = dueEntries().filter(entry => entry.word).length;
    const cards = s.type === 'cards';
    const misses = cards ? s.unknown.length : s.missed.length;
    const summary = cards ? `기억나요 ${s.known.length} · 헷갈려요 ${s.confused.length} · 잊었어요 ${misses}`
      : `첫 시도 ${s.firstCount}문제 중 ${s.correct}개 정답`;
    return `${back(s.returnHash, '돌아가기')}${intro('', '오늘의 복습 결과')}
      <section class="result-hero"><span class="result-icon" aria-hidden="true">${icon('check')}</span>
        <h2>${s.firstCount}개 복습을 마쳤어요</h2><p>${summary}</p>
        ${misses ? `<p>재출제 ${misses}개 완료 · 첫 답변만 기록했어요.</p>` : ''}
      </section><div class="stack">
        ${left ? `<button class="primary" data-action="review-more">남은 복습 ${left}개 이어서</button>` : ''}
        ${undo}<button data-action="return">돌아가기</button>
      </div>`;
  }

  function renderCards() {
    const s = session;
    const undo = s.undo || s.recallUndo ? '<button class="card-undo" data-action="undo-card" aria-keyshortcuts="Z">되돌리기</button>' : '';
    const unknownLabel = s.review ? '잊었어요' : '몰라요';
    const knownLabel = s.review ? '기억나요' : '알아요';
    if (s.index >= s.items.length) {
      if (s.review) return reviewResult(s, undo);
      return `${back(s.returnHash, '돌아가기')}${intro('', '카드 학습 결과')}
        <section class="result-hero"><span class="result-icon" aria-hidden="true">${icon('check')}</span><h2>${s.unknown.length ? `${unknownLabel} 카드가 ${s.unknown.length}개 남았어요` : '카드 학습을 마쳤어요'}</h2><p>${escape(s.label)} · ${s.items.length}단어</p>
          <div class="result-counts"><div><strong>${s.known.length}</strong><span>${icon('check')} ${knownLabel}</span></div><div><strong>${s.confused.length}</strong><span>헷갈려요</span></div><div><strong>${s.unknown.length}</strong><span>${icon('rotate-ccw')} ${unknownLabel}</span></div></div>
        </section><div class="stack">
          ${s.unknown.length ? `<button class="primary" data-action="unknown-cards">${unknownLabel} 단어 다시 보기 · ${s.unknown.length}개</button>` : ''}
          ${undo}
          <button class="secondary" data-action="unknown-quiz" ${!s.unknown.length ? 'disabled' : ''}>모르는 단어 퀴즈${s.unknown.length ? ` · ${s.unknown.length}개` : ''}</button>
          <button class="secondary" data-action="session-confused-quiz" ${!s.confused.length ? 'disabled' : ''}>헷갈리는 단어 퀴즈${s.confused.length ? ` · ${s.confused.length}개` : ''}</button>
          ${dayResultActions(s)}
          <button data-action="return">돌아가기</button></div>`;
    }
    const item = s.items[s.index];
    const {word, pkgId} = item;
    const grammar = s.revealed ? wordGrammarHTML(word, pkgId) : '';
    const relations = s.revealed ? wordRelHTML(word, pkgId) : '';
    const book = findPackage(pkgId);
    const retry = repeatingReview(s) ? '' : reviewHint(pkgId, word, false);
    const level = book?.words && s.checkpoint && /^\d+$/.test(s.checkpoint.unit) ? Core.dayLevels(book)[s.checkpoint.unit] : null;
    return `<div class="card-run-head"><a class="back-link" href="${escape(s.returnHash)}" aria-label="${s.dayKey ? escape(s.label) + '로 돌아가기' : '학습 나가기'}">${icon('arrow-left')} <span class="study-mobile">학습 나가기</span><span class="study-wide" hidden>${s.dayKey ? escape(s.label) + '로 돌아가기' : '학습 나가기'}</span></a><div class="session-top"><span class="pill"><span class="study-wide" hidden>${book ? escape(book.name) + ' · ' : ''}</span>${repeatingReview(s) ? '다시 보기' : escape(s.label)}</span><p><span><span class="study-mobile">카드 </span><strong>${s.index + 1}</strong> / ${s.items.length}</span>${reviewCount(s)}${undo}</p></div>${meter(s.index, s.items.length, '카드 학습 진행')}</div>
      <section class="study-card card-run ${s.revealed ? 'is-revealed' : ''}" aria-label="학습 카드">
        <button class="card-face" data-action="reveal" aria-expanded="${s.revealed}" aria-controls="card-revealed" aria-label="${escape(word[0])}, ${s.revealed ? '뜻 가리기' : '탭해서 뜻 보기'}"><span class="eyebrow">${repeatingReview(s) ? '재출제' : s.revealed ? '뜻 확인' : '뜻 떠올리기'}</span><span class="english" lang="${escape(packageLang(pkgId))}">${escape(word[0])}</span>${s.revealed ? '' : '<span class="card-hint"><span class="study-mobile">카드를 탭하면 뜻이 나타나요</span><span class="study-wide" hidden>뜻 보기</span></span>'}</button>
        <div class="card-run-revealed" id="card-revealed"${s.revealed ? '' : ' hidden'}>${s.revealed ? wordMeaningHTML(word, pkgId, false, true, {withExamples:true, senseExamples:true}) : ''}</div>
        ${s.revealed && (word[3] || word[4]) ? `<div class="study-wide card-example" hidden>${exampleHTML(word, false, true, pkgId)}</div>` : ''}
        <div class="card-bottom card-run-controls"><span class="study-wide card-kind" hidden>${posBadge(word)}${level ? ` · ${escape(level)}` : ''}</span><p>${s.revealed ? s.review ? '기억났는지 선택해 주세요' : '알고 있는 단어인지 선택해 주세요' : '뜻을 떠올려 본 뒤 카드를 뒤집어 보세요'}</p>${speaker(word[0], pkgId)}${starButton(word, pkgId)}</div>
        <div class="study-actions card-rating-dock" role="group" aria-label="기억 여부 선택"><button class="danger-fill" data-action="card-answer" data-known="false">${icon('rotate-ccw')} ${unknownLabel}${retry}</button><button data-action="card-answer" data-answer="confused">헷갈려요${retry}</button><button class="secondary" data-action="card-answer" data-known="true">${icon('check')} ${knownLabel}${repeatingReview(s) ? '' : reviewHint(pkgId, word, true)}</button></div>
        ${grammar || relations ? `<div class="card-lookup-more">${grammar ? `<details><summary>문법 보기</summary>${grammar}</details>` : ''}${relations}</div>` : ''}
      </section>${cardSummary(s, knownLabel, unknownLabel)}
      <button class="study-wide card-toggle" hidden data-action="reveal" aria-controls="card-revealed" aria-expanded="${s.revealed}">${s.revealed ? '뜻 가린 상태 보기' : '뜻 보인 상태 보기'}</button>
      <p class="session-note">${s.review ? '잊었거나 헷갈리는 단어는 내일 다시 나와요.' : '헷갈리는 단어는 모아 두고 다시 학습할 수 있어요.'}</p>`;

  }

  function questionHeader(s, title, exit) {
    return `<header class="question-head">
      <a class="back-link" href="${escape(s.returnHash)}" aria-label="${exit}">${icon('arrow-left')}<span>${exit}</span></a>
      <span class="pill">${repeatingReview(s) ? '다시 풀기' : escape(title)}</span>
      <span class="question-number">${s.index + 1} / ${s.questions.length}${reviewCount(s)}</span>
      ${meter(s.index + 1, s.questions.length, title + ' 진행')}
    </header>`;
  }

  function renderQuiz() {
    const s = session;
    if (!s.questions.length) {
      const cards = s.dayKey
        ? `<a class="button-link primary" href="${cardStudyHash(s.items[0].pkgId, s.dayKey.split(':').at(-1))}">카드 학습</a>`
        : '<button class="primary" data-action="quiz-cards">카드 학습</button>';
      return `${back(s.returnHash, '돌아가기')}<div class="empty-state quiz-empty"><h1>퀴즈는 단어가 4개 이상 필요해요</h1><p>서로 다른 보기 4개를 만들 수 없어요. 먼저 카드로 학습해 보세요.</p>${cards}</div>`;
    }
    if (s.index >= s.questions.length) {
      if (s.review) return reviewResult(s);
      const score = Math.round(s.correct / s.questions.length * 100);
      return `${back(s.returnHash, '돌아가기')}${intro('', s.type === 'cloze' ? '예문 빈칸 결과' : '퀴즈 결과')}<section class="result-hero"><span class="eyebrow">퀴즈 점수</span><div class="result-score">${score}<small> 점</small></div><p>${s.questions.length}문제 중 ${s.correct}개 정답 · ${escape(s.label)}</p>${s.type === 'cloze' ? `<p>힌트 사용 ${s.hinted}문제</p>` : ''}</section><div class="stack"><button class="secondary" data-action="retry-quiz" ${!s.missed.length ? 'disabled' : ''}>틀린 것만 다시${s.missed.length ? ` · ${s.missed.length}개` : ''}</button>${dayResultActions(s)}<button data-action="return">돌아가기</button></div><div class="section-heading"><h2>틀린 단어</h2><small>${s.missed.length}개</small></div>${s.missed.length ? `<ul class="word-list">${s.missed.map(item => `<li class="word-row"><div class="word-content">${wordHTML(item.word, false, false, item.pkgId)}</div>${speaker(item.word[0], item.pkgId)}</li>`).join('')}</ul>` : '<p class="session-note">틀린 단어가 없어요. 다음 Day에도 도전해 보세요.</p>'}`;
    }
    const question = s.questions[s.index];
    const meaningHint = s.mode === 'en2ko' && additionalSenses(question.word, question.pkgId).length
      ? `<div class="quiz-sense-context">${posBadge(question.word)} <span>이 카드의 기본 뜻</span>${question.word[3] ? `<p lang="${escape(packageLang(question.pkgId))}">${highlightedExample(question.word, question.pkgId)}</p>` : ''}</div>` : '';
    const language = languageName(question.pkgId);
    const title = s.mode === 'en2ko' ? `${language}에서 한국어` : `한국어에서 ${language}`;
    return `${questionHeader(s, title, '퀴즈 나가기')}<div class="question-body"><div class="quiz-prompt"><span class="eyebrow">${s.mode === 'en2ko' ? '알맞은 뜻을 골라 주세요' : `알맞은 ${escape(languageName(question.pkgId))} 단어를 골라 주세요`}</span><h1 lang="${s.mode === 'en2ko' ? escape(packageLang(question.pkgId)) : 'ko'}">${escape(question.prompt)}</h1>${meaningHint}${s.mode === 'en2ko' ? speaker(question.prompt, question.pkgId) : ''}</div><div class="choices">${question.choices.map((choice, index) => {
      const correct = s.answered && choice === question.answer;
      const incorrect = s.answered && choice === s.selected && choice !== question.answer;
      return `<button class="choice ${correct ? 'correct' : ''} ${incorrect ? 'incorrect' : ''}" data-action="answer" data-index="${index}" aria-disabled="${s.answered}"><span class="choice-number">${index + 1}</span><span class="choice-text">${escape(choice)}</span><span class="choice-result">${correct ? '정답' : incorrect ? '오답' : ''}</span></button>`;
    }).join('')}</div><p class="answer-feedback">${s.answered ? s.selected === question.answer ? '정답이에요' : `정답: ${escape(question.answer)}` : '알맞은 답을 선택해 주세요'}</p><button class="primary full" data-action="quiz-next" aria-keyshortcuts="Enter"${s.answered && s.selected !== question.answer ? '' : ' hidden'}>다음</button><p class="session-note">오답은 2번 연속 맞히면 오답노트에서 졸업해요.</p></div>`;
  }

  let clozeRoutingIndex;
  const clozeLanguage=pkgId=>String(packageLang(pkgId)).split('-')[0].toLowerCase();
  const sameLanguageBooks=pkgId=>packages().filter(pkg=>clozeLanguage(pkg.id)===clozeLanguage(pkgId));
  function knownContrast(q,input) {
    const books=sameLanguageBooks(q.pkgId).filter(packageReady);
    const here=books.find(book=>book.id===q.pkgId);
    return globalThis.ClozeFeedback?.explain({input,answer:q.cloze.answer,head:q.word[0],lang:packageLang(q.pkgId),
      books:here?[here,...books.filter(book=>book!==here)]:books});
  }

  function clozeContrast(q,input,s) {
    const lang=packageLang(q.pkgId);
    const info=knownContrast(q,input);
    if(!info)return '';
    const answer=escape(q.cloze.answer), typed=escape(input.trim()), code=escape(lang);
    const picked=`<strong lang="${code}">${typed}</strong>`;
    const right=`<strong lang="${code}">${answer}</strong>`;
    const publicCue=s.publicContrast, hidden=!s.answered;
    let body;
    if(info.spacing)body=`<p>단어 사이의 띄어쓰기를 확인해 보세요.${hidden?'':` 이 빈칸의 정답은 ${right}예요.`}</p>`;
    else if(info.unknown){
      if(publicCue?.status==='ready'){
        const sense=publicCue.data.entries.flatMap(part=>part.senses.map(sense=>({...sense,pos:part.pos}))).slice(0,3);
        body=`<p>${picked} · 공개 사전</p>${sense.map(item=>`<p>${item.ko.length?`<strong>${escape(item.ko.join(' · '))}</strong> · `:''}<span lang="en">${escape(item.definition)}</span>
          ${item.examples.length?`<small>예문</small> <span lang="${code}">${escape(item.examples[0])}</span>`:''}</p>`).join('')}${publicCue.data.own?`<p>${escape(publicCue.data.own.ko)} · <span lang="${code}">${escape(publicCue.data.own.example)}</span></p>`:''}
          <p class="dictionary-source"><a href="${escape(publicCue.data.source)}" target="_blank" rel="noopener noreferrer">위키낱말사전 원문</a> · <a href="https://freedictionaryapi.com/" target="_blank" rel="noopener noreferrer">FreeDictionaryAPI.com</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a></p>`;
      }else{
        const pending=s.localContrastPending||publicCue?.status==='loading';
        const explanation=s.localContrastPending?'다른 기본 단어장에서도 확인하는 중이에요.'
          : publicCue?.status==='loading'?'공개 사전에서 확인하는 중이에요.'
          : publicCue?.status==='empty'?'공개 사전에 일치하는 표제어가 없어요. 기본형이나 철자를 확인해 보세요.'
          : publicCue?'공개 사전에 연결하지 못했어요.':'단어장에서 뜻을 확인하지 못했어요. 철자와 문맥을 확인해 보세요.';
        const query=globalThis.PublicDictionary?.clean(input), eligible=globalThis.PublicDictionary?.validQuery(query)
          && ['en','de'].includes(clozeLanguage(q.pkgId));
        body=`<p>${picked}: ${explanation}</p>${eligible&&!pending?`<button type="button" class="secondary cloze-public-lookup" data-action="cloze-lookup">공개 사전에서 뜻 보기</button><small> 누르면 이 표현만 공개 사전에 보내요.</small>`:''}`;
      }
    }else body=`<p>${picked} · ${escape([info.pos,info.meaning].filter(Boolean).join(' · '))}</p>${info.usage?`<p>${escape(info.usage)}</p>`:''}
      ${info.example?`<p class="cloze-contrast-example"><small>${info.book?'단어장 예문':'앱 예문'}</small> · ${escape(info.example)}${info.translation?` · ${escape(info.translation)}`:''}</p>`:''}
      ${info.other?.length?`<details class="cloze-other-meanings"><summary>다른 뜻 보기</summary><ul>${info.other.map(other=>`<li>${escape([other.pos,other.meaning].filter(Boolean).join(' · '))}${other.example?` · ${escape(other.example)}`:''}</li>`).join('')}</ul></details>`:''}`;
    // Until the learner gives up, name only what the typed word means, never the answer.
    if(hidden)return `<aside class="cloze-contrast" aria-label="입력한 단어 설명">${body}</aside>`;
    return `<aside class="cloze-contrast" aria-label="오답 표현 설명">${body}
      <p>이 예문의 표현: ${right}${q.word[1]?` · ${escape(q.sense||q.word[1])}`:''}</p>
      ${info.targetNote?`<p>${escape(info.targetNote)}</p>`:''}
      <p class="cloze-contrast-note">빈칸은 원문 표현으로 채점해요. 비슷한 표현도 다른 문맥에서는 자연스러울 수 있어요.</p></aside>`;
  }

  function refreshClozeContrast(s,q){
    if(session!==s||location.hash!==s.route||s.questions[s.index]!==q||!(s.answered||s.tried))return;
    const slot=main.querySelector('#cloze-contrast-slot');
    if(slot)slot.innerHTML=clozeContrast(q,s.answered?s.input:s.tried,s);
  }
  function checkOtherClozeBooks(s,q) {
    const route=globalThis.ClozeRouting;
    const typed=s.answered?s.input:s.tried, initial=knownContrast(q,typed);
    const available=sameLanguageBooks(q.pkgId).filter(pkg=>!packageReady(pkg)&&pkg.file);
    if(!route||!initial?.unknown||!available.length||typed.trim().length>70)return;
    s.localContrastPending=true;refreshClozeContrast(s,q);
    clozeRoutingIndex ||= fetch('./data/cloze-lookup.json').then(r=>{
      if(!r.ok)throw Error('wordbook route index');
      return r.json();
    }).catch(()=>{clozeRoutingIndex=null;return null;});
    void clozeRoutingIndex.then(async index=>{
      if(!index||session!==s||s.questions[s.index]!==q)return;
      const ids=route.candidates(index,typed,clozeLanguage(q.pkgId));
      const shortlisted=available.filter(book=>ids.includes(book.id));
      // Books are lazy and often cumulative. Stop after the first exact registered match.
      for(const book of shortlisted){
        if(session!==s||s.questions[s.index]!==q)break;
        await loadPackages([book.id]);
        if(!knownContrast(q,typed)?.unknown)break;
      }
    }).catch(()=>{}).finally(()=>{s.localContrastPending=false;refreshClozeContrast(s,q);});
  }
  async function lookupClozeContrast(){
    const s=session;
    const typed=s?.answered?s.input:s?.tried;
    if(s?.type!=='cloze'||!typed||s.lastCorrect||s.skippedUnknown||s.publicContrast?.status==='loading'||!globalThis.PublicDictionary)return;
    const q=s.questions[s.index],lang=clozeLanguage(q.pkgId);
    if(!knownContrast(q,typed)?.unknown)return;
    s.publicContrast={status:'loading'};refreshClozeContrast(s,q);
    const result=await PublicDictionary.lookup(lang,typed);
    if(session!==s||s.questions[s.index]!==q)return;
    s.publicContrast=result;refreshClozeContrast(s,q);
  }

  function renderCloze() {
    const s = session;
    if (s.index >= s.questions.length) return renderQuiz();
    const q = s.questions[s.index];
    const lang = escape(packageLang(q.pkgId));
    // The example has one blank per word; preserve separators and do not count them.
    const units=text=>Array.from(text.normalize('NFC'));
    const letter=char=>/[\p{L}\p{N}]/u.test(char);
    const groups=q.cloze.segments.filter(segment=>typeof segment!=='string');
    const length=groups.reduce((sum,{blank})=>sum+units(blank).filter(letter).length,0);
    const maxHint=Math.min(2,Math.max(0,length-1));
    let hintLeft=s.hint;
    const sentence=q.cloze.segments.map(segment=>{
      if(typeof segment==='string')return escape(segment);
      if(s.answered)return `<strong>${escape(segment.blank)}</strong>`;
      const chars=units(segment.blank);
      let shown='';
      const mask=chars.map(char=>{
        if(!letter(char))return char;
        if(hintLeft>0){hintLeft--;shown+=char;return char;}
        return '_';
      }).join('');
      return `<span class="cloze-blank"><span aria-hidden="true">${shown ? escape(mask) : `빈칸 ${chars.filter(letter).length}글자`}</span><span class="sr-only">빈칸 ${chars.filter(letter).length}글자${shown ? `, ${escape(shown)}로 시작` : ''}</span></span>`;
    }).join('');
    const shape=`총 ${length}글자 · ${groups.length}단어`;
    const feedback = !s.answered ? s.tried && !s.notice ? `${icon('x')} 오답이에요 · 다시 입력하거나 모르겠어요를 눌러 정답을 확인하세요`
        : escape(s.notice || '예문 뜻을 보고 빈칸에 들어갈 단어를 입력해 주세요')
      : s.lastCorrect ? `${icon('check')} 정답이에요 · ${s.tries ? '다시 시도해서 맞혔어요' : '학습 완료'}`
      : s.skippedUnknown ? `${escape(s.notice || (repeatingReview(s) ? '다시 확인해 보세요' : '모르겠어요로 저장했어요'))} · 정답 <strong lang="${lang}">${escape(q.cloze.answer)}</strong>`
      : `${icon('x')} 오답이에요 · 정답 <strong lang="${lang}">${escape(q.cloze.answer)}</strong> · 내 답 <span lang="${lang}">${escape(s.input.trim())}</span>`;
    const prompt = `빈칸에 들어갈 ${escape(languageName(q.pkgId))} 단어`;
    return `${questionHeader(s, '예문 빈칸', '학습 나가기')}<div class="question-body cloze-body">
      <section class="cloze-card${s.answered ? ` is-${s.lastCorrect ? 'correct' : 'incorrect'}` : ''}" aria-label="예문 빈칸 문제"><div class="example-line"><p class="cloze-sentence" lang="${lang}">${sentence}</p>${s.answered ? speaker(q.exWord[3], q.pkgId) : ''}</div>${s.answered ? '' : `<p class="cloze-shape" id="cloze-shape">${shape}</p>`}${q.exWord[4] ? `<p class="cloze-translation" lang="ko">${escape(q.exWord[4])}</p>` : ''}${s.answered ? `<div class="cloze-word"><span class="english" lang="${lang}">${escape(q.word[0])}</span>${posBadge(q.word)}${speaker(q.word[0], q.pkgId)}</div><p class="card-meaning">${escape(q.word[1])}</p>${q.sense ? `<p class="cloze-sense">이 예문의 뜻 · ${escape(q.sense)}</p>` : ''}` : ''}</section>
      <div class="cloze-entry"><form id="cloze-form" class="cloze-form" novalidate><label class="sr-only" for="cloze-input">${prompt}</label><div class="cloze-row"><input id="cloze-input" type="text" placeholder="${prompt}" lang="${lang}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" value="${escape(s.input)}" aria-describedby="cloze-feedback${s.answered ? '' : ' cloze-shape'}" ${s.answered ? 'readonly' : ''}><button type="submit" class="primary" ${s.answered ? 'disabled' : ''}>확인</button></div></form>
      <p id="cloze-feedback" class="answer-feedback${!s.answered && !s.notice && !s.tried ? ' sr-only' : ''}">${feedback}</p>
      ${!s.answered && s.tried ? `<div id="cloze-contrast-slot" aria-live="polite">${clozeContrast(q,s.tried,s)}</div>`
        : s.answered && !s.lastCorrect && !s.skippedUnknown ? `<div id="cloze-contrast-slot" aria-live="polite">${clozeContrast(q,s.input,s)}</div>` : ''}
      ${s.answered ? `<button class="primary" id="cloze-next" data-action="cloze-next">${s.index + 1 >= s.questions.length ? '결과 보기' : '다음 문제'} ${icon('arrow-right')}</button>` : `<div class="cloze-tools"><button class="secondary" type="button" data-action="cloze-unknown">모르겠어요</button><button class="secondary" id="cloze-hint" data-action="cloze-hint" ${s.hint >= maxHint ? 'disabled' : ''}>힌트 보기 · ${s.hint}/${maxHint}</button></div><p class="sr-only">힌트를 보면 첫 글자부터 최대 두 글자까지 보여요.</p>`}</div></div>`;
  }

  function gradeCloze(unknown=false) {
    const s = session;
    if (!s || s.type !== 'cloze' || s.answered || s.finished) return;
    const q = s.questions[s.index];
    if (!unknown && !s.input.trim()) { s.notice = '답을 입력해 주세요.'; render(); main.querySelector('#cloze-input')?.focus({preventScroll:true}); return; }
    const right = !unknown && Core.clozeCorrect(s.input, q.cloze.answer, packageLang(q.pkgId).startsWith('de'));
    s.notice = '';
    if (!unknown && !right) {
      // Keep the answer hidden: explain the typed word and let the learner try again or give up.
      s.tries = (s.tries || 0) + 1;
      s.tried = s.input.trim();
      s.publicContrast = null;
      render();
      checkOtherClozeBooks(s,q);
      globalThis.AppSounds?.answer(false);
      quizAnnouncement.textContent = `문제 ${s.index + 1}. 오답이에요. 다시 입력하거나 모르겠어요를 눌러 정답을 확인하세요.`;
      const input = main.querySelector('#cloze-input');
      input?.focus({preventScroll:true}); input?.select?.();
      return;
    }
    s.answered = true;
    s.skippedUnknown=unknown;
    s.lastCorrect = right;
    // Only a first-try answer counts as correct; a later fix still records the miss.
    const firstTry = right && !s.tries;
    const repeat = repeatingReview(s);
    if (!repeat) {
      Core.recordClozeAnswer(state,q.pkgId,q.word,firstTry,undefined,{unknown,example:q.exWord,sense:q.sense});
      if (firstTry) s.correct++;
      else {
        s.missed.push({pkgId:q.pkgId,word:q.word,savedCloze:{cloze:q.cloze,exWord:q.exWord,sense:q.sense}});
        if (s.review) s.questions.push(q);
      }
      if (s.hint) s.hinted++;
    }
    if (s.index === s.questions.length - 1) completeSession();
    const saved=repeat || persist();
    if(!saved && unknown)s.notice='이 단어를 저장하지 못했어요.';
    render();
    if(!unknown)globalThis.AppSounds?.answer(s.lastCorrect);
    quizAnnouncement.textContent = `문제 ${s.index + 1}. ${s.lastCorrect ? '정답이에요' : `오답이에요. 정답: ${q.cloze.answer}`}`;
    main.querySelector('#cloze-next')?.focus({preventScroll:true});
  }

  function nextCloze() {
    const s=session;
    if(s?.type!=='cloze'||!s.answered)return;
    Object.assign(s,{index:s.index+1,answered:false,hint:0,input:'',notice:'',lastCorrect:null,skippedUnknown:false,publicContrast:null,localContrastPending:false,tries:0,tried:''});
    render();
    main.querySelector('#cloze-input, [data-action="retry-quiz"]:not(:disabled), [data-action="return"]')?.focus({preventScroll:true});
  }

  function clozeUnknownItems() {
    return Object.values(state.clozeUnknown||{}).flatMap(entry=>{
      const word=[entry.en,entry.ko,entry.pos,entry.ex,entry.exKo];
      const cloze=Core.clozeExample(word,packageLang(entry.pkg).startsWith('de'));
      return cloze?[{pkgId:entry.pkg,word,savedCloze:{cloze,exWord:word,sense:entry.sense}}]:[];
    });
  }

  // The router renders the shared empty template directly. Enrich only that
  // state, never a loading/error panel or an active review session.
  function showReviewSchedule() {
    if (location.hash !== '#/review') return;
    const panel = main.querySelector(':scope > .empty-state');
    if (panel?.querySelector('h1')?.textContent !== '오늘 복습할 단어가 없어요') return;
    const today = Core.localDay();
    const tomorrow = Core.addDays(today, 1), third = Core.addDays(today, 3);
    const sunday = Core.addDays(today, (7 - new Date(`${today}T00:00`).getDay()) % 7);
    const dates = Object.values(state.review).filter(item => item.due > today && findPackage(item.pkg));
    const counts = [
      ['내일', dates.filter(item => item.due === tomorrow).length],
      ['2~3일 뒤', dates.filter(item => item.due > tomorrow && item.due <= third).length],
      ['이번 주', dates.filter(item => item.due <= sunday).length]
    ];
    panel.classList.add('review-empty');
    panel.querySelector('.empty-symbol').innerHTML = icon('rotate-ccw');
    const link = panel.querySelector('a');
    link.insertAdjacentHTML('beforebegin', `<dl class="review-dates">${counts.map(([name, count]) =>
      `<div><dt>${name}</dt><dd>${count}</dd></div>`).join('')}</dl>`);
    const pkg = findPackage(selectedPackage);
    if (pkg?.words?.length) {
      const target = todayTarget(pkg);
      if (target.inProgress || target.next >= 0) {
        link.href = target.href;
        link.textContent = '오늘 학습 이어 하기 · ' + target.label;
      }
    }
    link.classList.add('primary');
    link.insertAdjacentHTML('afterend', '<a class="review-confused" href="#/confused">헷갈리는 단어 보기</a>');
  }
  if (typeof MutationObserver === 'function') {
    new MutationObserver(showReviewSchedule).observe(main, {childList:true});
  }

  // The soft keyboard can resize the visual viewport without resizing the layout.
  function positionClozeInput() {
    const viewport = window.visualViewport;
    if (document.documentElement.dataset.page !== 'cloze' && session?.type !== 'cloze') return;
    const entry = main.querySelector('.cloze-body .cloze-entry');
    if (!entry) return;
    const bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    entry.style.setProperty('--keyboard-inset', `${viewport.scale === 1 ? bottom : 0}px`);
  }
  if (globalThis.visualViewport) {
    visualViewport.addEventListener('resize', positionClozeInput);
    visualViewport.addEventListener('scroll', positionClozeInput);
  }

  function renderUnknownCloze(items, filtered) {
    if (!items.length) return '';
    return `<section class="saved-unknown" aria-labelledby="cloze-unknown-heading">
      <details class="cloze-unknown-list"><summary><h2 id="cloze-unknown-heading">예문 빈칸에서 모르겠어요 <span class="pill">${items.length}</span></h2><span class="sr-only">모아 둔 단어 보기</span></summary>
        <ul>${items.map(({word,pkgId})=>`<li><strong lang="${escape(packageLang(pkgId))}">${escape(word[0])}</strong><span> · ${escape(word[1])}</span></li>`).join('')}</ul>
      </details>
      <p>‘모르겠어요’를 누른 단어예요. 예문 빈칸을 맞히면 빠져요.</p>
      <button class="secondary full" data-action="${filtered ? 'saved-cloze-retry' : 'cloze-unknown-retry'}">다시 풀기</button>
    </section>`;
  }

  // A collapsed row shows the main meaning. Keep the other senses, grammar
  // and example audio reachable without making every card as tall as the longest entry.
  function savedRow(pkgId, word, meta, action, {starred = false, confused = false, record = ''} = {}) {
    const hidden = starred && meaningsHidden;
    const description = starred ? escape(findPackage(pkgId)?.name || '') : record;
    const detail = (description ? `<small>${description}</small>` : '')
      + posBadge(word) + exampleHTML(word, hidden, starred, pkgId)
      + sensesHTML(word, hidden, starred, pkgId) + wordGrammarHTML(word, pkgId, hidden)
      + wordRelHTML(word, pkgId, hidden, confused);
    const line = `<span class="english" lang="${escape(packageLang(pkgId))}">${escape(word[0])}</span>
      <span class="saved-meaning" data-meaning${hidden ? ' hidden' : ''}>${escape(word[1])}</span>
      <small>${meta}</small>`;
    return `<li class="word-row"><div class="word-content">
      ${detail ? `<details><summary>${line}</summary>${detail}</details>` : line}
      </div>${speaker(word[0], pkgId)}${action}</li>`;
  }

  // Per-list UI state only. A new document starts with all books selected.
  const savedFilters = new Map();

  function savedView(kind, rows, extra = []) {
    const filter = savedFilters.get(kind) || {language:'', book:''};
    const ids = [...new Set([...rows, ...extra].map(item => item.pkgId))];
    const language = id => packageLang(id).startsWith('de') ? '독일어' : '영어';
    const languages = ['영어', '독일어'].filter(name => ids.some(id => language(id) === name));
    if (languages.length < 2 || !languages.includes(filter.language)) filter.language = '';
    const books = ids.filter(id => !filter.language || language(id) === filter.language);
    if (books.length < 2 || !books.includes(filter.book)) filter.book = '';
    savedFilters.set(kind, filter);
    const selected = new Set(filter.book ? [filter.book] : books);
    const matches = item => selected.has(item.pkgId);
    return {kind, filter, languages, books, items:rows.filter(matches), extra:extra.filter(matches),
      filtered:!!(filter.language || filter.book)};
  }

  function savedChips({kind, filter, languages, books}) {
    function group(key, label, values, name) {
      if (values.length < 2) return '';
      return `<div class="saved-filters" role="group" aria-label="${label} 필터">
        ${['', ...values].map(value => `<button type="button" data-saved-filter="${key}" data-kind="${kind}"
          value="${escape(value)}" aria-pressed="${value === filter[key]}">${value ? escape(name(value)) : '전체 ' + label}</button>`).join('')}
      </div>`;
    }
    return group('language', '언어', languages, value => value)
      + group('book', '단어장', books, id => findPackage(id)?.name || '이전 단어장');
  }

  document.addEventListener?.('click', event => {
    const chip = event.target.closest?.('[data-saved-filter]');
    if (!chip) return;
    const {kind, savedFilter:key} = chip.dataset;
    const filter = savedFilters.get(kind);
    if (!filter || filter[key] === chip.value) return;
    filter[key] = chip.value;
    if (key === 'language') filter.book = '';
    render();
    main.querySelector(`[data-saved-filter="${key}"][aria-pressed="true"]`)?.focus({preventScroll:true});
  });

  function savedActions(kind, items) {
    // Test the same prompt exclusions and per-book choice pool as startSession.
    const pools = new Map();
    const canQuiz = mode => items.some(({pkgId, word}) => {
      if (!pools.has(pkgId)) pools.set(pkgId, findPackage(pkgId)?.words
        || items.filter(item => item.pkgId === pkgId).map(item => item.word));
      return Core.buildQuiz([word], mode, pools.get(pkgId), () => 0)[0].choices.length === 4;
    });
    function option(action, label, reason, mode = '') {
      return `<button class="secondary" data-action="${action}"${mode ? ` data-mode="${mode}"` : ''}${reason ? ' disabled' : ''}>${label}${reason ? `<small>${reason}</small>` : ''}</button>`;
    }
    return `<div class="saved-actions">
      <button class="primary" data-action="${kind}-cards">카드 학습</button>
      ${option(kind + '-quiz', '퀴즈 외→한', !canQuiz('en2ko') && '서로 다른 뜻 4개 필요', 'en2ko')}
      ${option(kind === 'starred' ? 'starred-quiz' : kind + '-reverse', '퀴즈 한→외', !canQuiz('ko2en') && '서로 다른 단어 4개 필요', 'ko2en')}
      ${option(kind + '-cloze', '예문 빈칸', !items.some(item => clozeFor(item)) && '빈칸을 만들 예문 없음')}
    </div>`;
  }

  // The main router already handles cards, forward quizzes and the original cloze buttons.
  document.addEventListener?.('click', event => {
    const button = event.target.closest?.('button[data-action]');
    if (!button || button.disabled) return;
    switch (button.dataset.action) {
      case 'wrong-reverse':
        startSession('quiz', reviewItems(), {mode:'ko2en'});
        break;
      case 'confused-reverse':
        startSession('quiz', confusedItems(), {mode:'ko2en', returnHash:'#/confused', label:'헷갈리는 단어'});
        break;
      case 'starred-cloze':
        startSession('cloze', starredItems(), {returnHash:'#/starred', label:'별표 단어'});
        break;
      case 'saved-cloze-retry':
        startSession('cloze', wrongList().extra, {returnHash:'#/wrong', label:'모르는 예문 빈칸'});
        break;
    }
  });

  function renderWrong() {
    const view = wrongList();
    const {items, filtered} = view;
    const unknown = renderUnknownCloze(view.extra, filtered);
    if (!items.length && !unknown) return empty('오답노트가 비어 있어요', '모르는 단어와 틀린 단어가 모여요. 2번 연속 맞히면 목록에서 빠져요.');
    return `<div class="saved-list wrong-list">
      <header><h1>오답노트 <span>${items.length}</span></h1><p>같은 단어를 2번 연속 맞히면 오답노트에서 빠져요.</p>${savedChips(view)}</header>
      <div class="wrong-tools">${items.length ? savedActions('wrong', items) : ''}${unknown}</div>
      ${items.length ? `<div class="saved-bar"><span>많이 틀린 단어부터</span>${filtered ? '' : '<button class="danger" data-action="clear-wrong">전체 비우기</button>'}</div>
      <ul class="word-list">${items.map(({id, entry, pkgId, word}) => savedRow(pkgId, word,
        `${escape(findPackage(pkgId)?.name || '이전 단어장')}<span class="saved-record">오답 ${entry.miss}회 · 연속 정답 ${entry.streak}/2</span>`,
        `<button class="icon-button danger" data-action="delete-wrong" data-id="${escape(id)}" aria-label="${escape(entry.en)} 오답노트에서 삭제">${icon('x')}</button>`)).join('')}</ul>`
        : '<p>일반 오답 목록이 비어 있어요.</p>'}
    </div>`;
  }

  function confusedList() {
    const rows = Object.entries(state.confused)
      .sort(([, a], [, b]) => b.count - a.count || a.en.localeCompare(b.en))
      .map(([id, entry]) => ({id, entry, pkgId:entry.pkg, word:savedWord(entry) || [entry.en, entry.ko]}));
    return savedView('confused', rows);
  }

  function confusedItems() { return confusedList().items; }

  function renderConfused() {
    const view = confusedList();
    const {items} = view;
    const home = back('#/home', '단어장');
    if (!items.length) return `${home}${empty('헷갈리는 단어가 없어요', '‘헷갈려요’를 누른 단어가 모여요. 2번 연속 맞히거나 일반 카드에서 ‘알아요’를 누르면 목록에서 빠져요.')}`;
    return `<div class="saved-list confused-list">${home}
      <header><h1>헷갈리는 단어 <span>${items.length}</span></h1><p>2번 연속 맞히거나 일반 카드에서 ‘알아요’를 누르면 목록에서 빠져요.</p>${savedChips(view)}</header>
      ${savedActions('confused', items)}
      ${view.filtered ? '' : '<div class="saved-bar"><button class="danger" data-action="clear-confused">전체 비우기</button></div>'}
      <ul class="word-list">${items.map(({id, entry, pkgId, word}) => savedRow(pkgId, word,
        `${escape(findPackage(pkgId)?.name || '이전 단어장')} · 헷갈림 ${entry.count}회`,
        `<button class="icon-button danger" data-action="delete-confused" data-id="${escape(id)}" aria-label="${escape(word[0])} 헷갈리는 단어에서 삭제">${icon('x')}</button>`, {confused:true, record:`연속 정답 ${entry.streak}/2`})).join('')}</ul>
    </div>`;
  }

  const renderSession = () => session.type === 'cards' ? renderCards() : session.type === 'cloze' ? renderCloze() : renderQuiz();

  function answerQuiz(index) {
    const s = session;
    if (!s || s.type !== 'quiz' || s.answered || s.finished) return;
    const question = s.questions[s.index];
    const choice = question.choices[index];
    if (choice === undefined) return;
    s.answered = true;
    s.selected = choice;
    const correct = choice === question.answer;
    const repeat = repeatingReview(s);
    if (!repeat) {
      if (s.review) Core.markKnown(state, question.pkgId, question.word, correct, Core.localDay(), {review:true});
      else Core.recordAnswer(state, question.pkgId, question.word, correct);
      if (correct) s.correct++;
      else {
        s.missed.push({pkgId:question.pkgId, word:question.word});
        if (s.review) {
          s.questions.push({...question, choices:Core.shuffle(question.choices)});
          const counter = main.querySelector('.question-number');
          if (counter) counter.innerHTML = `${s.index + 1} / ${s.questions.length}${reviewCount(s)}`;
          const progress = main.querySelector('.question-head .progress-track');
          if (progress) {
            progress.setAttribute('aria-valuemax', s.questions.length);
            progress.querySelector('span').style.width = Math.round((s.index + 1) / s.questions.length * 100) + '%';
          }
        }
      }
    }
    // Save the final score in the same write as the last answer, before the delay.
    if (s.index === s.questions.length - 1) completeSession();
    if (!repeat) persist();
    // Keep the existing buttons mounted and focusable while feedback is visible.
    main.querySelectorAll('.choice').forEach((button, choiceIndex) => {
      const value = question.choices[choiceIndex];
      const isCorrect = value === question.answer;
      const isIncorrect = value === choice && !correct;
      button.setAttribute('aria-disabled', 'true');
      button.classList.toggle('correct', isCorrect);
      button.classList.toggle('incorrect', isIncorrect);
      button.querySelector('.choice-result').textContent = isCorrect ? '정답' : isIncorrect ? '오답' : '';
    });
    const feedback = correct ? '정답이에요' : `오답이에요. 정답: ${question.answer}`;
    main.querySelector('.answer-feedback').textContent = feedback;
    globalThis.AppSounds?.answer(correct);
    quizAnnouncement.textContent = `문제 ${s.index + 1}. ${feedback}`;
    if (correct) quizTimer = setTimeout(() => nextQuiz(s), 800);
    else {
      const next = main.querySelector('[data-action="quiz-next"]');
      next.hidden = false;
      next.focus({preventScroll:true});
      next.scrollIntoView?.({block:'nearest'});
    }
  }

  function nextQuiz(s) {
    // The final score is already saved, but the final feedback still needs dismissal.
    if (!s || session !== s || s.type !== 'quiz' || !s.answered || location.hash !== s.route) return;
    clearTimeout(quizTimer);
    s.index++;
    s.answered = false;
    s.selected = null;
    render();
    window.scrollTo?.(0, 0);
    main.querySelector('.choice, [data-action="retry-quiz"]:not(:disabled), [data-action="return"]')?.focus({preventScroll:true});
  }

  // 별표 단어: starred words of every wordbook, studied like a Day.
  function starredList() {
    const rows = Object.values(state.stars).map(entry => ({pkgId:entry.pkg, word:savedWord(entry)})).filter(item => item.word);
    return savedView('starred', rows);
  }
  function starredItems() { return starredList().items; }
  function renderStarred() {
    const view = starredList();
    const {items} = view;
    if (!items.length) return empty('아직 별표한 단어가 없어요', '단어 목록이나 카드에서 별표를 누르면 여기에 모여요.');
    const sources = new Map();
    function source(pkgId, word) {
      const pkg = findPackage(pkgId);
      if (!sources.has(pkgId)) {
        const numbers = new Map();
        Core.chunkDays(pkg.words).forEach((day, index) => {
          for (const item of day) numbers.set(item, index + 1);
        });
        sources.set(pkgId, numbers);
      }
      const day = sources.get(pkgId).get(word);
      return day ? `<span title="${escape(pkg.name)}">Day ${String(day).padStart(2, '0')}</span>` : escape(pkg.name);
    }
    return `<div class="saved-list starred-list">
      <header><h1>별표 단어</h1><p>모든 단어장에서 별표로 표시한 단어를 모았어요.</p>${savedChips(view)}</header>
      ${savedActions('starred', items)}
      <div class="saved-bar"><h2>별표 단어 <span>${items.length}</span></h2><label class="toggle-label"><input id="hide-meanings" type="checkbox" ${meaningsHidden ? 'checked' : ''}> 뜻 가리기</label></div>
      <ul class="word-list">${items.map(({pkgId, word}) => savedRow(pkgId, word,
        source(pkgId, word), starButton(word, pkgId), {starred:true})).join('')}</ul>
    </div>`;
  }

  function wrongList() {
    const rows = wrongEntries().map(([id, entry]) => ({id, entry, pkgId:entry.pkg, word:wrongWord(entry)}));
    return savedView('wrong', rows, clozeUnknownItems());
  }
  function reviewItems() { return wrongList().items; }

