/* Presentation only for grammar/conversation; independent of the TOEIC state machine. */
(() => {
  'use strict';
  const BANKS = {
    grammar: {label:'문법', title:'영어 문법', intro:'문장 완성, 오류 고치기, 뜻이 같은 문장 찾기로 문법을 익혀요.'},
    conversation: {label:'회화', title:'실전 영어 회화', intro:'상황에 맞는 말, 이어지는 응답, 말투의 차이를 연습해요.'}
  };
  const LEVELS = {all:'전체', basic:'기초', intermediate:'중급', advanced:'고급'};
  const SET_SIZE = 10;
  const THEME_KEY = 'vocab-master-learning-theme';
  const THEMES = {indigo:'인디고 (기본)', sage:'세이지', amber:'앰버 (어두운 화면)'};
  let themeOverride = null;
  function theme() {
    try {
      const name = themeOverride ?? window.localStorage.getItem(THEME_KEY);
      return Object.hasOwn(THEMES,name) ? name : 'indigo';
    } catch (_) { return themeOverride ?? 'indigo'; }
  }
  function themeSetting() {
    const selected=theme();
    return '<section class="settings-section"><h2>문법·회화 화면</h2>'
      + '<p id="learning-theme-help">이 브라우저에서 문법·회화 탭에만 적용돼요. 문제와 학습 기록은 바뀌지 않아요.</p>'
      + '<div class="field learning-theme-control"><label class="field-label" for="learning-theme-select">화면 테마</label>'
      + '<select id="learning-theme-select" aria-describedby="learning-theme-help">'
      + Object.entries(THEMES).map(([id,label])=>'<option value="'+id+'"'+(id===selected?' selected':'')+'>'+label+'</option>').join('')
      + '</select></div><div class="learning-theme-preview" data-learning-theme="'+selected+'"><span></span><b aria-hidden="true">Aa</b><i aria-hidden="true"></i></div>'
      + '<p class="learning-theme-status" role="status" id="learning-theme-status"></p></section>';
  }
  function setTheme(event) {
    if (event.target.id!=='learning-theme-select'||!Object.hasOwn(THEMES,event.target.value)) return;
    const value=event.target.value;
    let saved=true;
    themeOverride=value;
    try { window.localStorage.setItem(THEME_KEY,value); themeOverride=null; } catch (_) { saved=false; }
    const preview=document.querySelector('.learning-theme-preview');
    if(preview) preview.dataset.learningTheme=value;
    const status=document.getElementById('learning-theme-status');
    if(status) status.textContent=saved ? '테마를 저장했어요.' : '이 탭에 적용했어요. 브라우저가 저장을 허용하지 않아 다시 열면 유지되지 않아요.';
  }
  const KINDS = {completion:'문장 완성', correction:'오류 고치기', equivalence:'같은 뜻 찾기', meaning:'문맥 속 의미', reply:'알맞은 응답', next:'대화 이어가기', intent:'말하는 의도', register:'알맞은 말투'};
  const NAV = [['toeic', '토익', '#/exam'], ['grammar', '문법', '#/exam/grammar'], ['conversation', '회화', '#/exam/conversation']];
  const makeView = () => ({level:'all', expanded:null, topicInfo:new Map(), run:null, entries:null, pending:null, error:null, notice:'', volatile:null, storageWarning:false, reveal:false});
  const views = {grammar:makeView(), conversation:makeView()};
  const manifest = {status:'idle', data:null};
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
  const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
  const letter = i => 'ABCD'[i];
  const bankFromHash = hash => /^#\/exam\/(grammar|conversation)$/.exec(hash || '')?.[1] || null;
  const currentBank = () => bankFromHash(window.location.hash);
  let host, refresh;

  function redraw(bank, focusId) {
    if (currentBank() !== bank || !host) return;
    const active = document.activeElement;
    const id = focusId || (host.contains(active) ? active?.id : '');
    refresh();
    if (id) document.getElementById(id)?.focus({preventScroll:!focusId});
  }

  function nav(active) {
    return '<nav class="learning-nav" aria-label="문제 종류">' + NAV.map(([id, text, href]) =>
      '<a href="' + href + '"' + (id === active ? ' aria-current="page"' : '') + '>' + text + '</a>'
    ).join('') + '</nav>';
  }

  function getManifest() {
    if (manifest.status !== 'idle') return;
    manifest.status = 'loading';
    Promise.resolve().then(() => window.LearningBank.loadManifest()).then(data => {
      if (data?.version !== 1 || !Array.isArray(data.banks?.grammar) || !Array.isArray(data.banks?.conversation)) throw Error('Unsupported catalog');
      manifest.data = data;
      manifest.status = 'ready';
    }).catch(() => {
      manifest.data = null;
      manifest.status = 'error';
    }).then(() => {
      const visible = currentBank();
      if (visible) redraw(visible);
    });
  }

  const button = (action, text, opt = {}) =>
    '<button type="button" data-learning-action="' + action + '"'
      + (opt.id ? ' id="' + escape(opt.id) + '"' : '')
      + (opt.topic ? ' data-learning-topic="' + escape(opt.topic) + '"' : '')
      + (opt.className ? ' class="' + opt.className + '"' : '')
      + (opt.attrs || '') + (opt.disabled ? ' disabled' : '') + '>' + escape(text) + '</button>';
  const amount = (topic, level) => count(level === 'all' ? topic.total : topic.levels?.[level]);
  const topicsFor = bank => manifest.data?.banks?.[bank] || [];
  const topicFor = (bank, id) => topicsFor(bank).find(topic => topic.id === id);
  const topicTag = id => 'learning-topic-' + id;

  function saved(bank) {
    const v = views[bank];
    if (v.volatile) return v.volatile;
    try { return window.LearningBank.loadSession(bank); }
    catch (_) { return null; }
  }
  function stats(bank, topic, ids) {
    try { return window.LearningBank.summary(bank, topic, ids); }
    catch (_) { return null; }
  }

  function loadCounts(bank, v, id, retry=false) {
    if (!id || v.level==='all' || (!retry && v.topicInfo.has(id))) return;
    const info={status:'loading'};
    v.topicInfo.set(id,info);
    Promise.resolve().then(()=>window.LearningBank.loadTopic(bank,id)).then(rows=>{
      info.ids={basic:new Set(),intermediate:new Set(),advanced:new Set()};
      for(const {id,level} of rows) info.ids[level].add(id);
      info.status='ready';
    }).catch(()=>{info.status='error';}).then(()=>{
      if(v.expanded===id && v.level!=='all' && !v.pending && !v.run && !v.error) redraw(bank);
    });
  }

  function summary(card, bank, v) {
    const total = amount(card, v.level);
    const active = v.expanded === card.id;
    const name = topicTag(card.id);
    const info = active && v.level!=='all' ? v.topicInfo.get(card.id) : null;
    const i = !active || v.level==='all' ? stats(bank,card.id)
      : info?.status==='ready' ? stats(bank,card.id,info.ids[v.level]) : null;
    const counts = i ? '푼 문제 ' + count(i.solved) + ' · 오답 ' + count(i.wrong) : '';
    const noCounts = info?.status==='loading' || !info && v.level!=='all' ? '선택한 난도의 기록을 확인 중이에요.'
      : info?.status==='error' ? '선택한 난도의 기록을 확인하지 못했어요. 연결을 확인해 주세요.' : '학습 기록을 읽지 못했어요.';
    return '<section class="learning-topic">'
      + '<h2>' + button('expand', card.title, {id:name,topic:card.id,className:'learning-topic-title',attrs:' aria-expanded="' + active + '" aria-controls="' + escape(name + '-details') + '"'}) + '</h2>'
      + (active ? '' : '<p class="learning-topic-count"><strong>' + total + '문항</strong>' + (counts ? ' · 전체 난도 ' + counts : '') + '</p>')
      + '<div class="learning-topic-details" id="' + escape(name + '-details') + '"' + (active ? '' : ' hidden') + '>'
      + (!active ? '' : '<p class="learning-topic-count" aria-live="polite"><strong>' + total + '문항</strong> · ' + LEVELS[v.level]
      + (counts ? ' · ' + counts : '') + '</p>'
      + '<div class="learning-actions">'
      + button('start', '문제 풀기', {id:name+'-start',topic:card.id,className:'primary',disabled:!total})
      + button('wrong', '오답 다시 풀기', {id:name+'-wrong',topic:card.id,disabled:!total || !i || !i.wrong})
      + '</div>'
      + (!i || !i.wrong ? '<p class="learning-topic-note" role="status">' + (i ? '이 난도에 다시 풀 오답이 없어요.' : noCounts) + '</p>' : '')
      + (info?.status==='error' ? button('counts-retry','기록 다시 확인',{topic:card.id,id:name+'-counts-retry',className:'learning-back'}) : ''))
      + '</div></section>';
  }

  function catalog(bank, v) {
    const config = BANKS[bank];
    let body = '<header class="learning-heading"><h1 id="learning-heading" tabindex="-1">' + config.title + '</h1><p>' + config.intro + '</p></header>';
    if (manifest.status === 'loading') return body + '<p class="learning-message" role="status">주제 목록을 불러오는 중이에요.</p>';
    if (manifest.status === 'error') return body + '<div class="learning-message"><p role="alert">주제 목록을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.</p>'
      + button('manifest-retry', '목록 다시 불러오기', {className:'primary',id:'learning-manifest-retry'}) + '</div>';
    const pending = saved(bank);
    if (pending) {
      const topic = topicFor(bank, pending.topic), finished = pending.index >= pending.ids.length;
      body += '<section class="learning-resume" aria-label="최근 학습"><div><strong>' + escape(topic?.title || '저장한 학습') + '</strong>'
        + '<p>' + (finished ? '마지막 학습 결과' : (pending.index + 1) + '/' + pending.ids.length + '번째 문항') + (!v.storageWarning ? '' : ' · 이 탭에만 있는 위치') + '</p></div>'
        + button('resume', finished ? '결과 보기' : '이어 풀기', {className:'primary',id:'learning-resume'}) + '</section>';
    }
    if (v.notice) body += '<p class="learning-message" role="status">' + escape(v.notice) + '</p>';
    if (!topicsFor(bank).length) return body + '<p class="learning-message" role="status">이 종류의 연습 문제가 아직 없어요.</p>';
    body += '<p class="learning-set-note"><strong>주제 ' + topicsFor(bank).length + '개</strong> · 한 번에 최대 ' + SET_SIZE + '문항을 풀어요. 안 푼 문제가 남아 있으면 먼저 보여 줍니다.</p>'
      + '<div class="learning-levels" role="group" aria-label="연습 난도">'
      + Object.entries(LEVELS).map(([code, name]) => button('level', name, {id:'learning-level-'+code,attrs:' data-learning-level="'+code+'" aria-pressed="'+(v.level===code)+'"'})).join('')
      + '</div><div class="learning-topics">' + topicsFor(bank).map(card => summary(card, bank, v)).join('') + '</div>';
    return body + '<a class="learning-theme-link" href="#/settings">설정에서 화면 테마 바꾸기</a>';
  }

  const storageStatus = v => '<div id="learning-storage-status">' + (v.storageWarning
    ? '<div class="learning-message"><p role="status">진행 위치를 저장하지 못했어요. 이 탭에서는 계속할 수 있지만 새로고침하면 이 위치를 잃을 수 있어요.</p>'
      + button('resave', '진행 위치 다시 저장', {id:'learning-resave'}) + '</div>' : '') + '</div>';

  function translation(e) {
    return '<div class="learning-translation" id="learning-translation" lang="ko"><p>' + escape(e.ko.context) + '</p><p>' + escape(e.ko.prompt) + '</p>'
      + '<ol type="A">' + e.ko.choices.map(s => '<li>' + escape(s) + '</li>').join('') + '</ol></div>';
  }

  function feedback(e, s) {
    const correct = s.selected === e.key;
    const compact = value => value.trim().replace(/\s+/g, ' ');
    const repeat = compact(e.explanation) === compact(e.contrast[s.selected]);
    return '<section class="learning-feedback' + (correct ? '' : ' learning-incorrect') + '" aria-labelledby="learning-feedback">'
      + '<h2 id="learning-feedback" tabindex="-1">' + (correct ? '✓ 맞았어요 · 정답 ' + letter(e.key) : '× 내 답 ' + letter(s.selected) + ' · ✓ 정답 ' + letter(e.key)) + '</h2>'
      + '<p class="learning-feedback-contrast">' + escape(e.contrast[s.selected]) + '</p>'
      + (repeat ? '' : '<p class="learning-feedback-summary">' + escape(e.explanation) + '</p>')
      + '<details class="learning-feedback-more"><summary>보기별 해설 · 한글 뜻</summary>'
      + '<h3>보기별 해설</h3><ol type="A">' + e.contrast.map(t => '<li>' + escape(t) + '</li>').join('') + '</ol>'
      + '<h3>한글 뜻</h3>' + translation(e) + '</details></section>';
  }

  function renderContext(e, bank) {
    const plain = '<p lang="en" class="learning-context">' + escape(e.context) + '</p>';
    if (bank!=='conversation') return plain;
    const lines=e.context.split(/\r?\n/).filter(line=>line.trim());
    const parts=lines.map(line=>/^\s*([A-Z]):\s+(.+)$/.exec(line));
    if (!parts.length || parts.some(part=>!part || /(?:^|\s)[A-Z]:\s/.test(part[2]))) return plain;
    return '<ol class="learning-dialogue" aria-label="대화" lang="en">' + parts.map(([,speaker,text])=>
      '<li><span class="learning-speaker" aria-label="Speaker '+speaker+'">'+speaker+'</span><p>'+escape(text)+'</p></li>'
    ).join('') + '</ol>';
  }

  function renderRun(bank, v) {
    const s = v.run, topic = topicFor(bank, s.topic), e = v.entries.get(s.ids[s.index]), total = s.ids.length;
    const back = button('catalog', '‹ 주제 목록', {className:'learning-back',id:'learning-back'});
    const mode = s.mode === 'wrong' ? '오답 다시 풀기' : '문제 풀기';
    const name = escape(topic?.title || BANKS[bank].title);
    if (s.index >= total) {
      let hasWrongAtLevel = false;
      try {
        hasWrongAtLevel = window.LearningBank.wrongIds(bank,s.topic).some(id => {
          const candidate = v.entries.get(id);
          return candidate && (s.level==='all' || candidate.level===s.level);
        });
      } catch (_) { /* Storage may be unavailable. */ }
      let hasUnanswered = false;
      try {
        const answered = new Set(window.LearningBank.answeredIds(bank,s.topic));
        hasUnanswered = Array.from(v.entries.values()).some(candidate => !answered.has(candidate.id) && (s.level==='all' || candidate.level===s.level));
      } catch (_) { /* Replay can still be offered from the topic list. */ }
      return back + '<div class="learning-result">'
        + '<header class="learning-heading"><h1 id="learning-result" tabindex="-1">학습 결과</h1><p>' + name + ' · ' + mode + '</p></header>'
        + '<p class="learning-result-score"><strong>' + count(s.correct) + '</strong> / ' + total + ' 정답</p>'
        + '<p>이번에 틀린 문제 ' + (total - count(s.correct)) + '문항</p>'
        + '<div class="learning-actions">'
        + button('continue-normal', hasUnanswered ? '안 푼 문제 계속 풀기' : '이 주제 다시 풀기', {className:'primary',id:'learning-result-normal'})
        + button('retry-result', s.level==='all' ? '이 주제 오답 다시 풀기' : '같은 난도 오답 다시 풀기', {id:'learning-result-retry',disabled:!hasWrongAtLevel})
        + button('catalog', '다른 주제 선택', {id:'learning-result-home'}) + '</div></div>'
        + (v.notice ? '<p class="learning-message" role="status">' + escape(v.notice) + '</p>' : '') + storageStatus(v);
    }
    if (!e) return '<p role="alert">저장한 문항을 찾지 못했어요.</p>' + back;
    const choices = e.choices.map((en, index) => {
      const keyed = s.checked && index === e.key, chosen = index === s.selected;
      const label = '<span class="sr-only">' + letter(index) + '. </span><span class="learning-letter" aria-hidden="true">' + letter(index) + '</span><span class="learning-choice-text" lang="en">' + escape(en) + '</span>';
      return s.checked
        ? '<li class="learning-option' + (keyed ? ' learning-answer-right' : chosen ? ' learning-answer-wrong' : '') + '">'
            + label + (keyed || chosen ? '<span class="learning-answer-note"><span aria-hidden="true">' + (keyed ? '✓' : '×') + '</span><span class="sr-only">' + (keyed ? (chosen ? '선택 · 정답' : '정답') : '내가 고른 오답') + '</span></span>' : '') + '</li>'
        : '<label class="learning-option"><input type="radio" name="learning-answer" id="learning-answer-' + index + '" data-learning-answer value="' + index + '"' + (chosen ? ' checked' : '') + '>'
            + label + '</label>';
    }).join('');
    return back
      + '<header class="learning-heading"><h1 id="learning-question" tabindex="-1" aria-describedby="learning-step">' + name + '</h1><p id="learning-step">' + mode + ' · ' + escape(LEVELS[s.level]) + ' · ' + (s.index+1) + ' / ' + total + '번째 문제</p></header>'
      + '<progress class="learning-progress" value="' + (s.index + (s.checked ? 1 : 0)) + '" max="' + total + '" aria-label="채점한 문제 수"></progress>'
      + '<div class="learning-prompt"><p class="learning-kind">' + escape(KINDS[e.kind] || '') + '</p>'
      + renderContext(e,bank) + '<p id="learning-prompt" lang="en">' + escape(e.prompt) + '</p></div>'
      + (s.checked
        ? '<ol class="learning-options" aria-label="채점한 보기">' + choices + '</ol>' + feedback(e,s)
          + button('next', s.index+1===total ? '결과 보기' : '다음 문제', {id:'learning-next',className:'primary full'})
        : '<fieldset class="learning-options" aria-describedby="learning-prompt"><legend class="sr-only">영어 보기 한 개 선택</legend>' + choices + '</fieldset>'
          + button('show-ko', v.reveal ? '한글 힌트 숨기기' : '한글 힌트 보기', {id:'learning-show-ko',className:'learning-back',attrs:' aria-expanded="'+v.reveal+'" aria-controls="learning-hint"'})
          + '<div id="learning-hint"' + (v.reveal ? '' : ' hidden') + '>' + (v.reveal ? translation(e) : '') + '</div>'
          + button('grade', '정답 확인', {id:'learning-grade',className:'primary full',disabled:s.selected===null})
      )
      + (v.notice ? '<p class="learning-message" role="status">' + escape(v.notice) + '</p>' : '')
      + storageStatus(v);
  }

  function render(bank) {
    const v = views[bank];
    getManifest();
    let view;
    if (v.pending) {
      view = '<div class="learning-message" role="status"><h1 id="learning-loading" tabindex="-1">문제를 불러오는 중이에요</h1><p>선택한 주제만 준비하고 있어요.</p></div>';
    } else if (v.error) {
      view = '<div class="learning-message"><h1 id="learning-error" tabindex="-1">문제를 열지 못했어요</h1><p role="alert">'
        + escape(v.error.message) + '</p><div class="learning-actions">'
        + (v.error.retry ? button('topic-retry', '다시 시도', {className:'primary',id:'learning-topic-retry'}) : '')
        + (v.error.discard ? button('clear', '이어 풀기 위치만 지우기', {id:'learning-clear'}) : '')
        + button('catalog', '주제 목록으로', {id:'learning-error-back'}) + '</div></div>';
    } else view = v.run ? renderRun(bank,v) : catalog(bank,v);
    return '<div class="learning-workspace" data-learning-theme="' + theme() + '" data-learning-bank="' + bank + '">' + nav(bank) + '<section class="learning-panel" aria-label="' + BANKS[bank].title + '"' + (v.pending || manifest.status==='loading' ? ' aria-busy="true"' : '') + '>' + view + '</section></div>';
  }

  function persist(bank, draft) {
    const v = views[bank];
    try {
      if (window.LearningBank.saveSession(bank,draft) === false) throw Error('save');
      v.volatile = null;
      v.storageWarning = false;
      return true;
    } catch (_) {
      v.volatile = draft;
      v.storageWarning = true;
      return false;
    }
  }

  function start(bank, req) {
    const v = views[bank];
    if (v.pending) return;
    const topic = topicFor(bank, req.topic);
    if (!topic) {
      v.error = {message:'문제 목록이 바뀌어 이 주제를 찾지 못했어요.',discard:!!req.saved};
      redraw(bank,'learning-error');
      return;
    }
    const token = {};
    v.pending = token;
    v.error = null;
    v.notice = '';
    redraw(bank,'learning-loading');
    Promise.resolve().then(() => window.LearningBank.loadTopic(bank, req.topic)).then(rows => {
      if (v.pending !== token || currentBank() !== bank) return;
      const entries = new Map(rows.map(row => [row.id,row]));
      let draft = req.saved;
      if (draft) {
        if (!draft.ids.length || draft.ids.some(id => !entries.has(id))) {
          v.error = {message:'문제 구성이 바뀌어 저장한 문제를 그대로 이어 풀 수 없어요. 기존 정오답 기록은 남아 있어요.',discard:true};
          return;
        }
      } else {
        let history;
        try {
          history = new Set(req.mode==='wrong' ? window.LearningBank.wrongIds(bank, req.topic) : window.LearningBank.answeredIds(bank, req.topic));
        } catch (_) {
          v.error = {message:'이전 학습 기록을 읽지 못했어요. 기록을 지우지 않았으니 저장 환경을 확인하고 다시 시도해 주세요.',retry:req};
          return;
        }
        const wrong = req.mode==='wrong';
        const pool = rows.filter(row => (req.level==='all' || row.level===req.level) && (!wrong || history.has(row.id)));
        if (!pool.length) {
          v.error = {message:wrong ? '이 주제의 선택한 난도에 다시 풀 오답이 없어요.' : '이 주제의 선택한 난도에는 아직 문제가 없어요.'};
          return;
        }
        const unanswered = wrong ? [] : pool.filter(row=>!history.has(row.id));
        let batch;
        if (unanswered.length) batch = unanswered.slice(0,SET_SIZE);
        else if (!wrong) {
          // After all items have been seen, continue beyond the last completed batch
          // when possible instead of always replaying the first set.
          const previous = saved(bank);
          const same = previous?.topic===req.topic && previous?.level===req.level && previous?.mode==='normal' && previous.index===previous.ids.length;
          const after = same ? pool.findIndex(row=>row.id===previous.ids.at(-1)) + 1 : 0;
          const startAt = after > 0 && after < pool.length ? after : 0;
          batch = pool.slice(startAt,startAt+SET_SIZE);
        } else {
          const previous = saved(bank);
          const same = previous?.topic===req.topic && previous?.level===req.level
            && previous?.mode==='wrong' && previous.index===previous.ids.length;
          batch = window.LearningBank.wrongBatch(
            rows.filter(row=>req.level==='all'||row.level===req.level),history,same?previous.ids.at(-1):null,SET_SIZE);
        }
        draft = {topic:req.topic,level:req.level,mode:req.mode,ids:batch.map(row=>row.id),index:0,selected:null,checked:false,correct:0};
        persist(bank,draft);
      }
      v.run = draft;
      v.entries = entries;
      v.reveal = false;
    }).catch(() => {
      if (v.pending !== token || currentBank() !== bank) return;
      v.error = {message:'선택한 주제의 문제를 불러오지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.',retry:req};
    }).then(() => {
      if (v.pending !== token) return;
      v.pending = null;
      if (currentBank() !== bank) return;
      redraw(bank, v.error ? 'learning-error'
        : v.run?.index >= v.run?.ids.length ? 'learning-result'
        : v.run?.checked ? 'learning-feedback' : 'learning-question');
    });
  }

  function leave(bank) {
    if (!BANKS[bank]) return;
    const v = views[bank];
    Object.assign(v,{run:null,entries:null,pending:null,error:null,notice:'',reveal:false});
  }

  function selection(event) {
    const bank = currentBank();
    if (!bank || !event.target.matches('input[data-learning-answer]')) return;
    const v = views[bank], s = v.run, choice = Number(event.target.value);
    if (!s || s.checked || ![0,1,2,3].includes(choice)) return;
    v.notice = '';
    v.run = {...s,selected:choice};
    if (!persist(bank,v.run)) { redraw(bank); return; }
    const grade = document.getElementById('learning-grade');
    if (grade) grade.disabled = false;
    const status = document.getElementById('learning-storage-status');
    if (status) status.innerHTML = '';
  }

  function click(event) {
    const bank = currentBank(), node = event.target.closest('button[data-learning-action]');
    if (!bank || !node || node.disabled) return;
    const v = views[bank], s = v.run, id = node.dataset.learningTopic, mode = node.dataset.learningAction;
    if (mode==='manifest-retry') { manifest.status = 'idle'; redraw(bank,'learning-heading'); }
    if (mode==='level' && Object.hasOwn(LEVELS,node.dataset.learningLevel)) { v.level=node.dataset.learningLevel; v.notice=''; loadCounts(bank,v,v.expanded); redraw(bank,node.id); }
    if (mode==='expand') { v.expanded=v.expanded===id ? null : id; v.notice=''; loadCounts(bank,v,v.expanded); redraw(bank,node.id); }
    if (mode==='counts-retry') { loadCounts(bank,v,id,true); redraw(bank,topicTag(id)); }
    if (mode==='catalog') { const focus=v.expanded ? topicTag(v.expanded) : 'learning-heading'; leave(bank); redraw(bank,focus); }
    if (mode==='resume') {
      const checkpoint = saved(bank);
      if (checkpoint) start(bank,{topic:checkpoint.topic,saved:checkpoint});
    }
    if (mode==='start' || mode==='wrong' || mode==='retry-result' || mode==='continue-normal') {
      const existing = saved(bank);
      if (existing && existing.index < existing.ids.length && !window.confirm('이어서 풀던 위치가 이번 연습으로 바뀌어요. 이미 채점한 정오답 기록은 남습니다. 새로 시작할까요?')) return;
      const fromResult = mode==='retry-result' || mode==='continue-normal';
      start(bank,{topic:id || s?.topic,level:fromResult ? s.level : v.level,mode:mode==='start' || mode==='continue-normal' ? 'normal' : 'wrong'});
    }
    if (mode==='topic-retry' && v.error?.retry) start(bank,v.error.retry);
    if (mode==='show-ko' && s && !s.checked) { v.reveal=!v.reveal; redraw(bank,node.id); }
    if (mode==='grade' && s && !s.checked && s.selected!==null) {
      const entry = v.entries.get(s.ids[s.index]);
      if (!entry) return;
      try {
        const {correct} = window.LearningBank.record(bank,entry,s.selected,s);
        v.run = {...s,checked:true,correct:s.correct + Number(correct)};
        v.notice = '';
        v.volatile = null;
        v.storageWarning = false;
        redraw(bank,'learning-feedback');
      } catch (_) {
        v.notice='채점 기록을 저장하지 못했어요. 선택은 그대로 두었으니 정답 확인을 다시 눌러 주세요.';
        redraw(bank,node.id);
      }
    }
    if (mode==='next' && s?.checked) {
      v.reveal=false;
      v.notice='';
      v.run = {...s,index:s.index+1,selected:null,checked:false};
      persist(bank,v.run);
      redraw(bank,v.run.index===s.ids.length ? 'learning-result' : 'learning-question');
    }
    if (mode==='resave' && v.volatile) {
      if (persist(bank,v.volatile)) v.notice='진행 위치를 저장했어요.';
      redraw(bank,s?.checked ? 'learning-next' : s?.index===s?.ids.length ? 'learning-result' : 'learning-grade');
    }
    if (mode==='clear') {
      if (!window.confirm('이어서 풀 위치만 지울까요? 이미 채점한 기록은 남아요.')) return;
      try {
        if (window.LearningBank.clearSession(bank) === false) throw Error('clear');
        v.volatile=null;v.storageWarning=false;
        leave(bank);redraw(bank,'learning-heading');
      } catch (_) {
        v.error = {...v.error,message:'저장한 위치를 지우지 못했어요. 다시 시도해 주세요.'};
        redraw(bank,'learning-error');
      }
    }
  }

  function mount(main, rerender) {
    host = main;
    refresh = rerender;
    host.addEventListener('click',click);
    host.addEventListener('change',selection);
    host.addEventListener('change',setTheme);
    window.addEventListener('storage',event => {
      if (event.key===THEME_KEY || event.key===null) {
        const scope=host.querySelector('.learning-workspace');
        const picker=host.querySelector('#learning-theme-select');
        const preview=host.querySelector('.learning-theme-preview');
        if (scope) scope.dataset.learningTheme=theme();
        if (picker) picker.value=theme();
        if (preview) preview.dataset.learningTheme=theme();
        if (event.key!==null) return;
      }
      if (!window.LearningBank || (event.key !== null && event.key !== window.LearningBank.KEY)) return;
      try { if (event.storageArea !== window.localStorage) return; } catch (_) { return; }
      const bank = currentBank();
      if (!bank) return;
      if (event.oldValue && event.newValue) {
        try {
          if (JSON.stringify(JSON.parse(event.oldValue)?.banks?.[bank]) === JSON.stringify(JSON.parse(event.newValue)?.banks?.[bank])) return;
        } catch (_) { /* Fall through and try the validated reader. */ }
      }
      const v = views[bank];
      if (!v.pending && !v.run && !v.volatile) { redraw(bank); return; }
      let actual;
      try { actual = window.LearningBank.loadSession(bank); } catch (_) { return; }
      if (!v.pending && !v.volatile && JSON.stringify(actual) === JSON.stringify(v.run)) { redraw(bank); return; }
      v.volatile = null;
      v.storageWarning = false;
      leave(bank);
      v.notice = '다른 탭에서 저장 위치가 바뀌었어요. 최신 위치에서 다시 이어 풀 수 있어요.';
      redraw(bank,'learning-heading');
    });
  }
  window.LearningUI = Object.freeze({nav,render,mount,leave,bankFromHash,themeSetting});
})();
