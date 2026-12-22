/* TOEIC questions Part 1-7: banks, sessions, screens and audio. */
  'use strict';
  const EXAM_KEY = 'vocab-master-exam';
  // size = one real test's share (Part 7: 10 single + 5 multi sets); per = questions per set when fixed.
  const EXAM_PARTS = {1:{name:'사진 묘사', total:60, size:6}, 2:{name:'질의응답 듣기', total:200, size:25}, 3:{name:'짧은 대화', total:156, size:13, sets:true, per:3}, 4:{name:'짧은 담화', total:120, size:10, sets:true, per:3}, 5:{name:'단문 빈칸', total:300, size:30}, 6:{name:'장문 빈칸', total:128, size:4, sets:true, per:4, reading:true}, 7:{name:'독해', total:162, size:15, sets:true, reading:true}};
  const EXAM_P1_TRAPS = {action:'동작 혼동', being:'진행 수동(being) 함정', wearing:'입는 중 vs 입은 상태', absent:'사진에 없는 사물', sound:'유사 발음', position:'위치·수 오류', association:'연상 단어',
    'wrong-action':'동작 혼동', 'wrong-position':'위치 혼동', 'wrong-state':'상태 혼동', 'related-object':'연상 사물', object:'사물 혼동', person:'인물 혼동', number:'수량 혼동', place:'장소 혼동'};
  const EXAM_P6_DOCS = {email:'e-mail', memo:'memo', notice:'notice', article:'article', advertisement:'advertisement', letter:'letter', webpage:'Web page', invitation:'invitation'};
  const EXAM_P6_TYPES = ['vocab', 'tense', 'pos', 'connector', 'pronoun', 'relative', 'sentence', 'verb', 'prep-conj'];
  const EXAM_DETAIL_TYPES = {where:'장소', when:'시점', who:'인물', condition:'조건'};
  const EXAM_P7_TYPES = ['detail', 'inference', 'infer', 'purpose', 'not-true', 'synonym', 'intention', 'insertion', 'speaker',
    'topic', 'reason', 'suggest', 'next', ...Object.keys(EXAM_DETAIL_TYPES)];
  // Published mock banks use both canonical and older granular document names.
  const EXAM_P7_TEXT_DOCS = {
    email:'e-mail', letter:'letter', memo:'memo', notice:'notice', article:'article', advertisement:'advertisement', webpage:'Web page',
    review:'review', announcement:'announcement', ad:'advertisement', web:'Web page', report:'report', instructions:'instruction sheet',
    message:'message', manual:'manual', invoice:'invoice', schedule:'schedule', directory:'directory', receipt:'receipt', 'form-notes':'form excerpt'
  };
  const EXAM_P7_KINDS = {...EXAM_P7_TEXT_DOCS, form:'form', text:'text-message chain', chat:'online chat discussion'};
  const EXAM_SET_TYPES = {topic:'주제·목적', speaker:'화자·장소', detail:'세부 정보', reason:'이유·문제', suggest:'제안·요청', next:'다음 할 일', inference:'추론', intention:'화자 의도', graphic:'시각 자료', ...EXAM_DETAIL_TYPES};
  const EXAM_TALKS = {conversation:'conversation', telephone:'telephone message', announcement:'announcement', meeting:'excerpt from a meeting', advertisement:'advertisement', broadcast:'broadcast', tour:'tour', speech:'speech'};
  const EXAM_SPEAKERS = {M:'남자', W:'여자', M2:'남자 2', W2:'여자 2'};
  const EXAM_TYPES = {pos:'품사', verb:'동사', 'prep-conj':'전치사·접속사', pronoun:'대명사', relative:'관계사·명사절', comparison:'비교·기타 문법', vocab:'어휘', wh:'의문사 질문', yesno:'일반 의문문', 'negative-tag':'부정·부가 의문문', choice:'선택 의문문', request:'요청·제안', statement:'평서문', ...EXAM_SET_TYPES, infer:'추론', purpose:'목적', 'not-true':'사실 불일치', synonym:'동의어', insertion:'문장 위치', tense:'시제', connector:'연결어', sentence:'문장 고르기', single:'1인 사진', group:'2인 이상 사진', object:'사물·풍경 사진'};
  const EXAM_TRAPS = {'repeat-word':'질문 단어 반복', 'similar-sound':'유사 발음', 'wh-mismatch':'다른 의문사 응답', 'yes-no-to-wh':'의문사 질문에 예·아니요 응답', 'related-word':'연상 단어', 'wrong-subject':'주체·시제 불일치'};
  const EXAM_LEVELS = ['전체', '쉬움', '보통', '어려움'];
  const examBanks = Object.fromEntries(Object.keys(EXAM_PARTS).map(part => [part, {status:'idle', questions:[]}]));
  let examState = {answers:{}}, examDifficulty = 0, examSession = null;
  let examAudioGeneration = 0, examAudioTimer, examVoiceCleanup;

  function loadExamState() {
    let raw;
    try {
      raw = storage.getItem(EXAM_KEY);
      if (!raw) return {answers:{}};
      const value = JSON.parse(raw);
      if (!Core.validExamState(value)) throw new Error('Invalid exam state');
      return value;
    } catch (_) {
      if (raw) try { storage.setItem(EXAM_KEY + '-corrupt', raw); } catch (_) { /* Preserve current storage. */ }
      return {answers:{}};
    }
  }

  const filled = value => typeof value === 'string' && !!value.trim();
  const strings = (list, length) => Array.isArray(list) && (length == null || list.length === length) && list.every(filled);
  const validTable = rows => Array.isArray(rows) && rows.length >= 2 && rows.every(row => Array.isArray(row) && row.length === rows[0].length && row.every(cell => typeof cell === 'string'));
  // Four distinct choices with Korean choice translations and an explanation (Part 1, 3, 4, 6, 7).
  const validChoices = q => isObject(q) && strings(q.choices, 4) && new Set(q.choices).size === 4
    && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4 && filled(q.explain) && isObject(q.ko) && strings(q.ko.choices, 4);

  // id: part banks use p5-001; mock tests use m-p5-2-07.
  function validExamQuestion(q, part, id = new RegExp(`^p${part}-\\d+$`)) {
    if (part === 1) return validChoices(q) && id.test(q.id) && [1, 2, 3].includes(q.difficulty)
      && ['single', 'group', 'object'].includes(q.photoType) && filled(q.image) && filled(q.alt)
      && Array.isArray(q.trap) && q.trap.every(tag => Object.hasOwn(EXAM_P1_TRAPS, tag));
    const count = part === 5 ? 4 : 3;
    return isObject(q) && id.test(q.id)
      && typeof q.q === 'string' && !!q.q.trim() && typeof q.explain === 'string' && !!q.explain.trim()
      && [1, 2, 3].includes(q.difficulty) && Object.hasOwn(EXAM_TYPES, q.type)
      && Array.isArray(q.choices) && q.choices.length === count
      && q.choices.every(choice => typeof choice === 'string' && !!choice.trim())
      && new Set(q.choices).size === count && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < count
      && (part === 5 ? typeof q.ko === 'string' && !!q.ko.trim() && q.q.split('-------').length === 2
        : isObject(q.ko) && typeof q.ko.q === 'string' && !!q.ko.q.trim()
          && Array.isArray(q.ko.choices) && q.ko.choices.length === count
          && q.ko.choices.every(text => typeof text === 'string' && !!text.trim())
          && Array.isArray(q.trap) && q.trap.every(tag => Object.hasOwn(EXAM_TRAPS, tag)));
  }

  function validExamSet(set, part, id = new RegExp(`^p${part}-\\d+$`)) {
    if (!isObject(set) || !id.test(set.id) || ![1, 2, 3].includes(set.difficulty) || !Array.isArray(set.questions)) return false;
    if (part === 6) return validPart6(set);
    if (part === 7) return validPart7(set);
    return (part === 3 ? set.talkType === 'conversation' : set.talkType !== 'conversation' && Object.hasOwn(EXAM_TALKS, set.talkType))
      && Array.isArray(set.script) && set.script.length > 0
      && set.script.every(line => isObject(line) && Object.hasOwn(EXAM_SPEAKERS, line.s) && filled(line.t))
      && strings(set.scriptKo, set.script.length)
      && (set.graphic == null || isObject(set.graphic) && filled(set.graphic.title) && filled(set.graphic.titleKo) && validTable(set.graphic.rows))
      && set.questions.length === 3
      && set.questions.every(q => validChoices(q) && Object.hasOwn(EXAM_SET_TYPES, q.type) && filled(q.q) && filled(q.ko.q));
  }

  // Part 6: blanks {1}-{4} appear once each, in order, matching the four questions.
  function validPart6(set) {
    const text = strings(set.paragraphs) ? set.paragraphs.join('\n') : '';
    return Object.hasOwn(EXAM_P6_DOCS, set.passageType) && strings(set.heading) && strings(set.headingKo, set.heading.length)
      && set.paragraphs.length > 0 && strings(set.paragraphsKo, set.paragraphs.length)
      && (text.match(/\{\d+\}/g) || []).join() === '{1},{2},{3},{4}' && set.questions.length === 4
      && set.questions.every((q, index) => validChoices(q) && q.blank === index + 1 && EXAM_P6_TYPES.includes(q.type));
  }

  const validPassage = p => isObject(p) && typeof p.type === 'string' && filled(p.title) && (p.heading == null || strings(p.heading))
    && (p.table == null || validTable(p.table) && p.table[0].length > 0)
    && (['text', 'chat'].includes(p.type)
      ? Array.isArray(p.lines) && p.lines.length > 0 && p.lines.every(line => isObject(line) && filled(line.time) && filled(line.name) && filled(line.t))
        && (p.body == null || strings(p.body))
      : p.lines == null && (p.type === 'form' ? validTable(p.table) && (p.body == null || strings(p.body))
        : Object.hasOwn(EXAM_P7_TEXT_DOCS, p.type) && strings(p.body) && p.body.length > 0));
  // Translations mirror the passage: same lines, heading, body and table shape.
  const validPassageKo = (ko, p) => isObject(ko) && filled(ko.title)
    && (!p.lines || strings(ko.lines, p.lines.length)) && (p.heading ? strings(ko.heading, p.heading.length) : ko.heading == null || strings(ko.heading))
    && (p.body ? strings(ko.body, p.body.length) : ko.body == null || strings(ko.body))
    && (p.table ? validTable(ko.table) && ko.table.length === p.table.length && ko.table[0].length === p.table[0].length : ko.table == null);

  function validPart7(set) {
    const count = {single:1, double:2, triple:3}[set.setType];
    return !!count && Array.isArray(set.passages) && set.passages.length === count && set.passages.every(validPassage)
      && Array.isArray(set.passagesKo) && set.passagesKo.length === count && set.passagesKo.every((ko, index) => validPassageKo(ko, set.passages[index]))
      && set.questions.length >= 2 && set.questions.length <= 5
      && set.questions.every(q => validChoices(q) && EXAM_P7_TYPES.includes(q.type) && filled(q.q) && filled(q.ko.q)
        && (q.ref == null || isObject(q.ref) && Number.isInteger(q.ref.passage) && Number.isInteger(q.ref.paragraph)
          && (typeof set.passages[q.ref.passage]?.body?.[q.ref.paragraph] === 'string'
            || typeof set.passages[q.ref.passage]?.lines?.[q.ref.paragraph]?.t === 'string')));
  }

  const examBankRequests = {};
  function loadExamBank(part) {
    if (!examBanks[part]) return Promise.resolve();
    if (!examBankRequests[part]) examBankRequests[part] = fetchExamBank(part).finally(() => { delete examBankRequests[part]; });
    return examBankRequests[part];
  }

  async function fetchExamBank(part) {
    const bank = examBanks[part];
    if (!bank || bank.status === 'loading') return;
    bank.status = 'loading';
    try {
      const response = await fetch(`./questions/toeic-part${part}.json`);
      // A part whose file is not published yet shows "준비 중" instead of an error.
      if (response.status === 404) { bank.status = 'empty'; bank.questions = []; return; }
      if (!response.ok) throw new Error('Unavailable');
      const data = await response.json();
      const sets = EXAM_PARTS[part].sets, items = sets ? data.sets : data.questions;
      if (data.version !== 1 || data.part !== part || !Array.isArray(items)
        || !items.every(q => sets ? validExamSet(q, part) : validExamQuestion(q, part))
        || new Set(items.map(q => q.id)).size !== items.length) throw new Error('Invalid questions');
      // Part 1 reports results by photo type.
      bank.questions = part === 1 ? items.map(q => ({...q, type:q.photoType})) : items;
      bank.status = items.length ? 'ready' : 'empty';
    } catch (_) { bank.status = 'error'; }
    finally { if (examPartsForRoute().includes(part)) render(); }
  }

  function examPartsForRoute() {
    const [,page,route] = location.hash.split('/');
    if (page !== 'exam') return [];
    if (!route) return Object.keys(EXAM_PARTS).map(Number);
    const part = Number(route);
    return EXAM_PARTS[part] ? [part] : [];
  }

  function ensureExamBanks() {
    for (const part of examPartsForRoute()) if (examBanks[part].status === 'idle') void loadExamBank(part);
  }

  let examTypeFilter = {};
  const examQuestionType = q => q.type || q.photoType;
  const examMatchesType = (part, q, type = examTypeFilter[part]) => !type || examQuestionType(q) === type;
  const examTargets = (set, part = examSession.part, type = examSession.type) => set.questions.map((q, i) => i).filter(i => examMatchesType(part, set.questions[i], type));
  const examPending = s => examTargets(s.questions[s.index]).some(i => s.picks[i] === null);

  function examPool(part, wrong = false) {
    const pool = examBanks[part].questions.filter(e => (!examDifficulty || e.difficulty === examDifficulty)
      && (e.questions || [e]).some(q => examMatchesType(part, q)));
    return wrong ? pool.filter(e => e.questions
      ? e.questions.some((q, i) => examMatchesType(part, q) && examState.answers[e.id + '-' + (i + 1)]?.correct === false)
      : examState.answers[e.id]?.correct === false) : pool;
  }

  function examStatsFor(part, items, answers = examState.answers) {
    const sets = EXAM_PARTS[part].sets;
    const stats = sets ? Core.examSetStats(items, answers) : Core.examStats(items, answers);
    if (!examTypeFilter[part]) return stats;
    // Flatten before filtering so set question IDs retain their original positions.
    return Core.examStats((sets ? stats.items : items).filter(q => examMatchesType(part, q)), answers);
  }
  const examAudioIdle = part => part === 1 ? '보기 듣기를 누르면 네 보기를 차례로 읽어요' : part === 2 ? '문제 듣기를 누르면 질문과 세 응답을 차례로 읽어요' : `듣기를 누르면 ${part === 3 ? '대화' : '담화'}와 질문 세 개를 차례로 읽어요`;
  const examPicks = item => item?.questions ? item.questions.map(() => null) : [];
  // Test order: Part 1 people photos before object photos; Part 7 2→3→4-question single sets, then double, then triple.
  const EXAM_ORDER = {1:q => q.photoType === 'object' ? 1 : 0, 7:set => ({single:0, double:10, triple:20})[set.setType] + set.questions.length};

  function examBatches(part, pool) {
    if (part !== 7) return [[pool, EXAM_PARTS[part].size]];
    return [[pool.filter(set => set.setType === 'single'), 10],
      [pool.filter(set => set.setType !== 'single'), 5]];
  }

  function makeExamSession(part, mode) {
    stopExamAudio();
    const pool = examPool(part, mode === 'wrong');
    const questions = mode === 'set'
      ? examBatches(part, pool).flatMap(([items, size]) => Core.selectExamQuestions(items, size, examDifficulty, Math.random, examState.answers))
      : Core.selectExamQuestions(pool, pool.length, examDifficulty);
    if (EXAM_ORDER[part]) questions.sort((a, b) => EXAM_ORDER[part](a) - EXAM_ORDER[part](b));
    examSession = {type:examTypeFilter[part] || '', route:`#/exam/${part}/${mode}`, part, mode, questions, index:0, selected:null, answered:false, finished:false, results:[], skipped:0, picks:examPicks(questions[0]), active:0, audioPlaying:false, audioStatus:examAudioIdle(part), heard:false, audioFallback:false};
    const session=examSession,catalog=globalThis.ListeningCatalog;
    if(part<=4 && catalog && questions.length){
      catalog.match('en-practice-'+part,questions.map(x=>({id:x.id,part,input:catalog.enInput(part,x)}))).then(matched=>{
        if(examSession!==session||!matched.size)return;
        session.recordings=matched;
        if(location.hash===session.route&&!document.hidden&&!session.audioPlaying)refreshExam();
      }).catch(()=>{});
    }
    if (questions[0]?.questions) examSession.active = examTargets(questions[0])[0] ?? 0;
  }

  function startExam(part, mode, type) {
    if (!EXAM_PARTS[part] || !['set', 'wrong'].includes(mode) || examBanks[part].status !== 'ready') return;
    if (type !== undefined) examTypeFilter[part] = type;
    makeExamSession(part, mode);
    if (location.hash === examSession.route) render(); else location.hash = examSession.route;
  }

  async function startExamType(part, type) {
    if (!EXAM_PARTS[part] || !Object.hasOwn(EXAM_TYPES, type)) return;
    examDifficulty = 0;
    const route = location.hash;
    if (examBanks[part].status !== 'ready') await loadExamBank(part);
    if (location.hash !== route) return;
    if (examBanks[part].status !== 'ready') { toast('연습 문제를 불러오지 못했어요. 문제 홈에서 다시 시도해 주세요.'); return; }
    startExam(part, 'set', type);
  }

  const formatExamCount = count => count.toLocaleString('ko-KR');

  function examSelectionNote(part, pool) {
    if (!pool.length) return '선택한 조건에 맞는 문제가 없어요';
    const times = Core.examAnswerTimes(pool, examState.answers);
    const unseen = pool.length - times.size;
    const unit = EXAM_PARTS[part].sets ? '세트' : '문제';
    if (unseen) return `안 푼 ${unit} ${formatExamCount(unseen)}개`;
    const done = unit === '세트' ? '모든 세트에 답한 기록이 있어요' : '모두 풀었어요';
    return [...times.values()].some(at => at !== null)
      ? `${done} · 오래전에 푼 ${unit}부터 다시 나와요`
      : `${done} · 무작위로 다시 나와요`;
  }

  function renderExamHome() {
    return `${intro('', '토익 문제', 'Part 1~4 듣기 · Part 5~7 읽기')}${renderMockHome()}<h2 class="exam-section-title">파트별 연습</h2><p class="exam-note">안 푼 문제부터 나와요. 다 풀면 오래전에 푼 순서로 나와요.</p><div class="level-filter exam-filter" role="group" aria-label="문제 난이도">${EXAM_LEVELS.map((label, level) => `<button class="level-chip" data-action="exam-level" data-level="${level}" aria-pressed="${examDifficulty === level}">${label}</button>`).join('')}</div>
      <p class="exam-note">${examDifficulty ? '선택한 난이도의 문제로 세트를 구성해요' : '실전 세트 난이도 · 쉬움 25% · 보통 45% · 어려움 30%'}</p>
      <div class="exam-parts">${Object.keys(EXAM_PARTS).map(Number).map(part => {
        const bank = examBanks[part], info = EXAM_PARTS[part];
        const stats = examStatsFor(part, bank.questions), pool = examPool(part), wrong = examPool(part, true);
        const size = examBatches(part, pool).reduce((total, [items, limit]) => total + Math.min(items.length, limit), 0);
        const total = examTypeFilter[part] ? stats.total : Math.max(info.total, stats.total);
        const heading = `<h2 class="exam-card-heading">Part ${part} · ${info.name}</h2>`;
        return `<section class="exam-card" data-exam-part="${part}">${bank.status === 'ready' ? '' : heading}
          ${bank.status === 'empty' ? '<p class="exam-note">준비 중 · 문제를 만들고 있어요</p>' : bank.status === 'error' ? `<p class="exam-note">문제를 불러오지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.</p><button class="full" data-action="exam-reload" data-part="${part}">다시 불러오기</button>`
            : bank.status !== 'ready' ? '<p class="exam-note">문제를 불러오는 중</p>'
            : `<details class="exam-settings" ${examTypeFilter[part] ? 'open' : ''}>
              <summary>${heading}<span class="exam-note">${examSelectionNote(part, pool)}${examTypeFilter[part] && pool.length ? ' · 선택한 유형만 연습하고 채점해요' : ''}</span><span class="sr-only">유형 및 기록</span></summary>
              <div class="exam-mini-stats"><span>푼 문제 <strong>${formatExamCount(stats.solved)} / ${formatExamCount(total)}</strong></span><span>첫 시도 정답률 <strong>${stats.solved ? `${stats.firstAccuracy}%` : '–'}</strong></span></div>
              <label class="exam-type-filter">문항 유형<select data-exam-type="${part}" aria-label="Part ${part} 문항 유형"><option value="">전체 유형</option>${[...new Set(bank.questions.flatMap(e => (e.questions || [e]).map(q => q.type || q.photoType)))].map(type => `<option value="${escape(type)}" ${examTypeFilter[part] === type ? 'selected' : ''}>${escape(EXAM_TYPES[type] || type)}</option>`).join('')}</select></label>
              <p class="exam-note">실전 세트 <span class="exam-button-count">${info.sets ? `${size}세트${info.per && !examTypeFilter[part] ? ` · ${size * info.per}문항` : ''}` : `${size}문항`}</span></p></details>
              <progress class="topic-rate" value="${stats.solved}" max="${total}" aria-label="Part ${part} 푼 문제"></progress>
              <div class="button-row"><button class="primary" data-action="exam-start" data-part="${part}" data-mode="set" aria-label="Part ${part} ${EXAM_LEVELS[examDifficulty]} 실전 세트 ${size}${info.sets ? '세트' : '문항'} 시작" ${!pool.length ? 'disabled' : ''}>실전 세트</button><button data-action="exam-start" data-part="${part}" data-mode="wrong" ${!wrong.length ? 'disabled' : ''}>틀린 ${info.sets ? '세트' : '문제'} ${formatExamCount(wrong.length)}</button></div>`}</section>`;
      }).join('')}</div>`;
  }

  let lcReviewRate = 1, lcReviewToken = 0, lcReviewCleanup, lcReviewTimer, lcReviewPlaying = false;

  function renderLcReviewControls() {
    return `<div class="lc-review-controls" role="group" aria-label="대본 다시 듣기"><span>문장을 눌러 다시 들어 보세요</span><div>${[.8, 1, 1.2].map(rate => `<button data-action="lc-review-rate" data-rate="${rate}" aria-pressed="${lcReviewRate === rate}">${rate}배</button>`).join('')}<button data-action="lc-review-stop">정지</button></div></div>`;
  }

  // Use only an exact aligned source line; never estimate where one sentence of a line begins.
  function reviewClip(review,line,text){
    const hit=review.test?mockBanks[review.test]?.hosted?.matched?.get(review.entry):examSession?.recordings?.get(review.entry);
    const cut=hit?.cue.lines?.[line];
    if(!cut||Core.lcSentences(text).length!==1)return null;
    return {track:hit.track,start:cut[0],end:cut[1]};
  }
  function renderLcLine(text, review, line) {
    const canPlay=supportsSpeech||!!reviewClip(review,line,text);
    return Core.lcSentences(text).map((sentence, index) => `<button class="lc-sentence" data-action="lc-review-line" data-part="${review.part}" data-entry="${escape(review.entry)}" data-test="${review.test || ''}" data-line="${line}" data-sentence="${index}" aria-label="문장 듣기: ${escape(sentence)}" ${canPlay ? '' : 'disabled'}>${escape(sentence)}</button>`).join(' ');
  }

  function stopLcReview() {
    lcReviewToken++;
    clearTimeout(lcReviewTimer);
    lcReviewCleanup?.(); lcReviewCleanup = null;
    if (lcReviewPlaying) cancelSpeech();
    lcReviewPlaying = false;
    document.querySelectorAll('.lc-sentence[aria-pressed]').forEach(b => b.removeAttribute('aria-pressed'));
  }

  function setLcReviewRate(rate) {
    if (![.8, 1, 1.2].includes(rate)) return;
    stopLcReview(); lcReviewRate = rate;
    document.querySelectorAll('[data-action="lc-review-rate"]').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.rate) === rate));
  }

  function playLcReview(button) {
    const {part:partText, entry:id, test:testText, line:lineText, sentence:sentenceText} = button.dataset;
    const part = Number(partText), test = Number(testText), line = Number(lineText), sentence = Number(sentenceText);
    if (![1, 2, 3, 4].includes(part) || document.hidden) return;
    let entry, first;
    if (test) {
      if (location.hash !== `#/exam/mock/${test}/result` || !attemptsFor(test).length) return;
      const unit = mockBanks[test]?.units.find(u => u.part === part && u.entry.id === id);
      entry = unit?.entry; first = unit?.first;
    } else {
      if (!examSession?.answered || examSession.finished || examSession.route !== location.hash || examSession.part !== part) return;
      entry = examSession.questions[examSession.index]; first = examSession.index + 1;
      if (entry?.id !== id) return;
    }
    if (!entry || !Number.isInteger(line) || !Number.isInteger(sentence)) return;
    stopExamAudio(); stopMockAudio(); haltListening();
    const route = location.hash, token = lcReviewToken;
    lcReviewPlaying = true;
    button.setAttribute('aria-pressed', 'true');
    const sourceText=part>=3?entry.script[line]?.t:part===2&&line===0?entry.q:entry.choices[line-(part===2?1:0)];
    const clip=sentence===0&&sourceText?reviewClip({test,entry:id},line,sourceText):null;
    if(clip){
      lcReviewCleanup=globalThis.PilotListening.play(clip.track,clip,{rate:lcReviewRate,
        onEnd:()=>{if(token===lcReviewToken){lcReviewPlaying=false;button.removeAttribute('aria-pressed');}},
        onError:()=>{if(token===lcReviewToken)native();}
      });return;
    }
    native();
    function native(){
      if(!supportsSpeech){stopLcReview();toast('이 문장의 음원을 재생하지 못했어요.');return;}
      lcReviewCleanup = whenVoices(voices => {
        const active = () => token === lcReviewToken && location.hash === route && !document.hidden;
        if (!active()) return;
        const queue = examAudioQueue(part, entry, voices.filter(v => /^en/i.test(v.lang)), first);
        const item = queue[line];
        // Set review covers spoken dialogue only; a question cannot be selected as a script line.
        if (!item || part >= 3 && line >= entry.script.length) { stopLcReview(); return; }
        const text = Core.lcSentences(part <= 2 && (part === 1 || line > 0) ? entry.choices[line - (part === 2 ? 1 : 0)] : item.text)[sentence];
        if (!text) { stopLcReview(); return; }
        speakQueue([{...item, text, rate:lcReviewRate}], {
          active, timer:(fn, ms) => (lcReviewTimer = setTimeout(fn, ms)), onItem:() => {},
          done:() => { lcReviewPlaying = false; button.removeAttribute('aria-pressed'); },
          fail:() => { stopLcReview(); toast('문장을 재생하지 못했어요. 다시 시도해 주세요.'); }
        });
      });
    }
  }

  function renderExamScript(q, revealAnswer, review) {
    // Part 1 has no question line: only the four spoken statements.
    return `<section class="exam-script" aria-label="${q.q ? '질문과 응답' : '보기'} 스크립트"><h2>스크립트</h2>${review ? renderLcReviewControls() : ''}${q.q ? `<p lang="en">${review ? renderLcLine(q.q, review, 0) : escape(q.q)}</p><p class="muted" lang="ko">${escape(q.ko.q)}</p>` : ''}<ol>${q.choices.map((text, index) => `<li class="${revealAnswer && index === q.answer ? 'script-correct' : ''}"><span>(${String.fromCharCode(65 + index)})</span><div><p lang="en">${review ? renderLcLine(text, review, index + (q.q ? 1 : 0)) : escape(text)}</p><p class="muted" lang="ko">${escape(q.ko.choices[index])}</p></div></li>`).join('')}</ol></section>`;
  }

  function renderExamResult() {
    const s = examSession, right = s.results.filter(r => r.correct).length;
    const attempted = s.skipped ? new Set(s.results.map(r => r.id)) : null;
    const items = (EXAM_PARTS[s.part].sets ? Core.examSetStats(s.questions, {}).items : s.questions)
      .filter(q => examMatchesType(s.part, q, s.type) && (!attempted || attempted.has(q.id)));
    const types = [...new Set(items.map(examQuestionType))];
    return `${back('#/exam', '문제 홈')}${intro('', `Part ${s.part} 결과`, s.mode === 'wrong' ? '틀린 문제 다시 풀기' : '실전 세트')}
      <section class="result-hero"><div class="result-score">${items.length ? Math.round(right / items.length * 100) + '<small>%</small>' : '–'}</div><p>${items.length ? `${items.length}문항 중 ${right}문항 정답` : '채점한 문항이 없어요'}</p>${s.skipped ? `<p>그림을 불러오지 못해 ${s.skipped}문항을 채점 없이 건너뛰었어요.</p>` : ''}</section>
      <section class="exam-card"><h2>유형별 정답</h2><dl class="exam-type-results">${types.map(type => `<div><dt>${escape(EXAM_TYPES[type])}</dt><dd>${s.results.filter(r => r.type === type && r.correct).length} / ${items.filter(q => examQuestionType(q) === type).length}</dd></div>`).join('')}</dl></section>
      <div class="stack exam-result-actions"><button class="secondary full" data-action="exam-start" data-part="${s.part}" data-mode="wrong" ${!examPool(s.part, true).length ? 'disabled' : ''}>틀린 ${EXAM_PARTS[s.part].sets ? '세트' : '문제'} 다시 풀기</button><a class="button-link full" href="#/exam">문제 홈으로</a></div>`;
  }

  const examHasAudio=s=>supportsSpeech||!!s.recordings?.has(s.questions[s.index]?.id);
  function renderExamPage(part, mode) {
    if (!EXAM_PARTS[part] || !['set', 'wrong'].includes(mode)) return empty('문제 세트를 찾을 수 없어요', '문제 홈에서 Part를 다시 선택해 주세요.', '#/exam', '문제 홈');
    if (examBanks[part].status !== 'ready') return renderExamHome();
    if (!examSession || examSession.route !== location.hash) makeExamSession(part, mode);
    const s = examSession;
    if (!s.questions.length) return empty(mode === 'wrong' ? '다시 풀 틀린 문제가 없어요' : '선택한 조건의 문제가 없어요', '문제 홈에서 다른 난이도나 유형을 선택해 주세요.', '#/exam', '문제 홈');
    if (s.finished) return renderExamResult();
    if (EXAM_PARTS[part].reading) return renderReadingSet();
    if (EXAM_PARTS[part].sets) return renderExamSet();
    const q = s.questions[s.index], fallback = !examHasAudio(s) || s.audioFallback;
    const correct = s.selected === q.answer, traps = part === 1 ? EXAM_P1_TRAPS : EXAM_TRAPS;
    const listening = part === 1
      ? `<div class="exam-listening-heading">${icon('headphones')}<h1>그림 묘사</h1></div><p class="exam-instruction">네 문장을 듣고 그림을 가장 잘 묘사한 것을 고르세요</p><img class="exam-photo" data-practice-photo="${escape(q.id)}" src="${escape(q.image)}" alt="${escape(q.alt)}" width="1024" height="768"><div class="practice-photo-notice exam-note" data-practice-photo-panel ${s.answered ? 'hidden' : ''}><p role="status" data-practice-photo-status>그림을 불러오는 중이에요.</p><div class="button-row" data-practice-photo-actions hidden><button class="secondary" data-action="exam-photo-retry">그림 다시 불러오기</button><button class="secondary" data-action="exam-photo-skip">채점 없이 건너뛰기</button></div></div>`
      : `<div class="exam-listening-heading">${icon('headphones')}<h1>질문과 응답 듣기</h1></div><p class="exam-instruction">질문과 세 응답을 듣고 알맞은 답을 고르세요</p>`;
    return `${part === 5 ? '<div class="practice-run practice-five">' : ''}${back('#/exam', '문제 홈')}<div class="session-top"><span class="pill">Part ${part} · ${s.type ? escape(EXAM_TYPES[s.type]) + ' 연습' : mode === 'wrong' ? '틀린 문제' : '실전 세트'}</span><p>${s.index + 1} / ${s.questions.length}</p></div>${meter(s.index + (part === 5 ? 1 : 0), s.questions.length, '문제 풀이 진행')}${part === 5 ? '<div class="practice-body">' : ''}${s.type ? `<p class="exam-note">${escape(EXAM_TYPES[s.type])} 유형만 답하고 채점해요.</p>` : ''}
      <section class="exam-question" data-question-id="${escape(q.id)}">${part === 5 ? `<p class="exam-instruction">빈칸에 들어갈 말을 고르세요</p><h1 class="exam-stem" lang="en">${q.q.split('-------').map(escape).join('<span class="exam-blank"><span aria-hidden="true">-------</span><span class="sr-only">빈칸</span></span>')}</h1>`
        : `${listening}<div class="button-row exam-audio-controls"><button id="exam-replay" class="secondary" data-action="exam-audio" aria-label="Part ${part} ${part === 1 ? '보기' : '질문과 응답'} ${s.heard ? '다시 듣기' : '듣기'}" ${!examHasAudio(s) ? 'disabled' : ''}>${icon('volume-2')} ${s.heard ? '다시 듣기' : part === 1 ? '보기 듣기' : '문제 듣기'}</button>${s.audioPlaying ? '<button data-action="exam-audio-stop" aria-label="문제 음성 정지">정지</button>' : ''}</div><p class="exam-note exam-audio-status">${fallback ? `음성을 재생할 수 없어 ${part === 1 ? '보기 문장을' : '스크립트를'} 표시해요` : escape(s.audioStatus)}</p>${fallback && !s.answered ? renderExamScript(q, false) : ''}`}
      <div class="choices ${part <= 2 ? `exam-letter-choices${part === 1 ? ' is-four' : ''}` : ''}">${q.choices.map((text, index) => {
        const letter = String.fromCharCode(65 + index), isRight = s.answered && index === q.answer, isWrong = s.answered && index === s.selected && !correct;
        return `<button id="exam-choice-${index}" class="choice exam-choice ${isRight ? 'correct' : ''} ${isWrong ? 'incorrect' : ''}" data-action="exam-answer" data-index="${index}" aria-label="${letter} ${part === 5 ? escape(text) : part === 1 ? '보기' : '응답'} 선택${isRight ? ', 정답' : isWrong ? ', 오답' : ''}" aria-disabled="${s.answered || part === 1}" ${part === 1 && !s.answered ? 'disabled' : ''}><span class="choice-number">${letter}</span>${part === 5 ? `<span class="choice-text" lang="en">${escape(text)}</span>` : ''}<span class="choice-result">${isRight ? `${icon('check')} 정답` : isWrong ? `${icon('x')} 오답` : ''}</span></button>`;
      }).join('')}</div></section>
      ${s.answered ? `<section id="exam-feedback" class="exam-feedback ${correct ? 'is-correct' : 'is-incorrect'}" tabindex="-1"><h2>${icon(correct ? 'check' : 'x')} ${correct ? '정답입니다' : '오답입니다'} <span>정답 (${String.fromCharCode(65 + q.answer)})</span></h2>${part === 5 ? `<p class="exam-translation" lang="ko">${escape(q.ko)}</p>` : renderExamScript(q, true, {part, entry:q.id})}<h3>해설 · ${escape(EXAM_TYPES[examQuestionType(q)])}</h3><p>${escape(q.explain)}</p>${part <= 2 ? `<h3>오답 함정</h3><ul class="exam-traps">${[...new Set(q.trap)].map(tag => `<li>${escape(traps[tag])}</li>`).join('')}</ul>` : ''}</section><button id="exam-next" class="secondary full" data-action="exam-next">${s.index === s.questions.length - 1 ? '결과 보기' : '다음 문제'} ${icon('arrow-right')}</button>`
        : `<p class="exam-note">숫자 ${part === 2 ? '1~3 또는 A~C' : '1~4 또는 A~D'}로 답 선택 · 답한 뒤 Enter로 다음</p>`}
      ${part === 5 ? `${s.answered ? '<p class="practice-keys"><kbd>1</kbd>~<kbd>4</kbd> 또는 <kbd>A</kbd>~<kbd>D</kbd> 답 선택 · <kbd>Enter</kbd> 다음</p>' : ''}</div></div>` : ''}`;
  }

  function renderSetScript(set, translated, review) {
    return `<section class="exam-script exam-set-script" aria-label="대본"><h2>대본</h2>${review ? renderLcReviewControls() : ''}<ol>${set.script.map((line, index) => `<li><abbr title="${EXAM_SPEAKERS[line.s]}">${line.s}</abbr><div><p lang="en">${review ? renderLcLine(line.t, review, index) : escape(line.t)}</p>${translated ? `<p lang="ko">${escape(set.scriptKo[index])}</p>` : ''}</div></li>`).join('')}</ol></section>`;
  }

  function renderExamGraphic(graphic, answered) {
    const [head, ...rows] = graphic.rows;
    return `<div class="exam-graphic"><table><caption><span lang="en">${escape(graphic.title)}</span>${answered ? ` <span lang="ko">${escape(graphic.titleKo)}</span>` : ''}</caption><thead><tr>${head.map(cell => `<th scope="col">${escape(cell)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map((cell, index) => index ? `<td>${escape(cell)}</td>` : `<th scope="row">${escape(cell)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  function renderExamSet() {
    const s = examSession, set = s.questions[s.index], part = s.part, fallback = !examHasAudio(s) || s.audioFallback, talk = part === 3 ? '대화' : '담화';
    const last = s.index === s.questions.length - 1, right = examTargets(set).filter(i => s.picks[i] === set.questions[i].answer).length;
    const numbers = examTargets(set).map(i => i + 1);
    const range = numbers.every((n, i) => n === numbers[0] + i) ? `${numbers[0]}–${numbers.at(-1)}` : numbers.join(' and ');
    const direction = numbers.length === 1 ? `Question ${numbers[0]} refers` : `Questions ${range} refer`;
    return `${back('#/exam', '문제 홈')}<div class="session-top"><span class="pill">Part ${part} · ${s.type ? escape(EXAM_TYPES[s.type]) + ' 연습' : s.mode === 'wrong' ? '틀린 세트' : '실전 세트'}</span><p>${s.index + 1} / ${s.questions.length} 세트</p></div>${meter(s.index, s.questions.length, '세트 풀이 진행')}${s.type ? `<p class="exam-note">${escape(EXAM_TYPES[s.type])} 유형만 답하고 채점해요.</p>` : ''}
      <section class="exam-question exam-set" data-question-id="${escape(set.id)}"><div class="exam-listening-heading">${icon('headphones')}<h1>세트 ${s.index + 1}</h1></div><p class="exam-set-direction" lang="en">${direction} to the following ${EXAM_TALKS[set.talkType]}.</p>
      <div class="button-row exam-audio-controls"><button id="exam-replay" class="secondary" data-action="exam-audio" aria-label="Part ${part} ${talk}와 질문 ${s.heard ? '다시 듣기' : '듣기'}" ${!examHasAudio(s) ? 'disabled' : ''}>${icon('volume-2')} ${s.heard ? '다시 듣기' : '듣기'}</button>${s.audioPlaying ? '<button data-action="exam-audio-stop" aria-label="문제 음성 정지">정지</button>' : ''}</div><p class="exam-note exam-audio-status">${fallback ? '음성을 재생할 수 없어 대본을 표시해요' : escape(s.audioStatus)}</p>${fallback && !s.answered ? renderSetScript(set, false) : ''}
      ${set.graphic ? renderExamGraphic(set.graphic, s.answered) : ''}
      <ol class="exam-set-questions">${set.questions.map((q, qi) => {
        if (!examMatchesType(part, q, s.type)) return '';
        const ok = s.picks[qi] === q.answer;
        return `<li class="exam-set-question"><h2><span class="exam-set-number">${qi + 1}.</span> <span lang="en">${escape(q.q)}</span></h2>${s.answered ? `<p class="exam-set-ko" lang="ko">${escape(q.ko.q)}</p>` : ''}<div class="choices exam-set-choices">${q.choices.map((text, index) => {
          const letter = `(${String.fromCharCode(65 + index)})`, picked = s.picks[qi] === index;
          const isRight = s.answered && index === q.answer, isWrong = s.answered && picked && !isRight;
          return `<button id="exam-choice-${qi}-${index}" class="choice exam-choice ${!s.answered && picked ? 'is-picked' : ''} ${isRight ? 'correct' : ''} ${isWrong ? 'incorrect' : ''}" data-action="exam-pick" data-q="${qi}" data-index="${index}" aria-label="${qi + 1}번 문항 ${letter} ${escape(text)}${isRight ? ', 정답' : isWrong ? ', 내 답, 오답' : ''}" ${s.answered ? 'aria-disabled="true"' : `aria-pressed="${picked}"`}><span class="choice-number">${letter}</span><span class="choice-text"><span lang="en">${escape(text)}</span>${s.answered ? `<small lang="ko">${escape(q.ko.choices[index])}</small>` : ''}</span><span class="choice-result">${isRight ? `${icon('check')} 정답` : isWrong ? `${icon('x')} 내 답` : ''}</span></button>`;
        }).join('')}</div>${s.answered ? `<div class="exam-set-feedback ${ok ? 'is-correct' : 'is-incorrect'}"><p class="exam-set-verdict">${icon(ok ? 'check' : 'x')} ${ok ? '정답' : '오답'} · 정답 (${String.fromCharCode(65 + q.answer)}) · ${escape(EXAM_TYPES[q.type])}</p><p>${escape(q.explain)}</p></div>` : ''}</li>`;
      }).join('')}</ol></section>
      ${s.answered ? `<p id="exam-feedback" class="exam-set-score" tabindex="-1">${examTargets(set).length}문항 중 ${right}문항 정답</p>${renderSetScript(set, true, {part, entry:set.id})}<button id="exam-next" class="secondary full" data-action="exam-next">${last ? '결과 보기' : '다음 세트'} ${icon('arrow-right')}</button>`
        : `<button id="exam-grade" class="primary full" data-action="exam-grade" ${examPending(s) ? 'disabled' : ''}>채점</button><p class="exam-note">연습 중인 문항의 답을 모두 고르면 채점할 수 있어요</p>`}`;
  }

  // Part 7 directions name the documents: "the following e-mail and order form".
  // Directions name document kinds as the test does ("the following e-mail and form", "two e-mails"), not their titles.
  const docList = passages => {
    const kinds = passages.map(p => EXAM_P7_KINDS[p.type]);
    if (kinds.length > 1 && kinds.every(kind => kind === kinds[0])) return `${kinds.length === 2 ? 'two' : 'three'} ${kinds[0]}s`;
    return kinds.length < 3 ? kinds.join(' and ') : `${kinds.slice(0, -1).join(', ')}, and ${kinds.at(-1)}`;
  };
  const markers = html => html.replace(/\[([1-4])\]/g, '<span class="reading-marker">[$1]</span>');
  const readingTable = rows => `<div class="exam-graphic reading-table"><table><thead><tr>${rows[0].map(cell => `<th scope="col">${escape(cell)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(row => `<tr>${row.map(cell => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

  // One Part 7 document; ko renders its translation with the same layout. refs: synonym questions pointing into this document.
  function readingDoc(p, index, total, ko, refs = []) {
    const src = ko || p;
    const renderParagraph = (text, paragraph) => {
      const ref = refs.find(r => r.q.ref.paragraph === paragraph);
      let html = escape(text);
      if (ref) {
        const word = (ref.q.q.match(/"([^"]+)"/) || [])[1];
        if (word) html = html.replace(new RegExp(`\\b${escape(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`), match => `<mark class="reading-word">${match}</mark>`);
      }
      return `<p class="${ref ? 'reading-ref' : ''}">${ref ? `<span class="reading-ref-label">${ref.n}번 문항</span>` : ''}${markers(html)}</p>`;
    };
    const body = (src.body || []).map(renderParagraph).join('');
    return `<article class="reading-doc">${total > 1 ? `<p class="reading-doc-label">문서 ${index + 1}</p>` : ''}<h2 class="reading-doc-title" lang="${ko ? 'ko' : 'en'}">${escape(src.title)}</h2>
      ${src.heading?.length ? `<div class="reading-heading">${src.heading.map(line => `<p>${escape(line)}</p>`).join('')}</div>` : ''}
      ${p.lines ? `<ol class="reading-chat">${p.lines.map((line, i) => `<li><p class="reading-chat-meta"><strong>${escape(line.name)}</strong> <time>${escape(line.time)}</time></p>${renderParagraph(ko ? ko.lines[i] : line.t, i)}</li>`).join('')}</ol>` : ''}
      ${src.table ? readingTable(src.table) : ''}${body ? `<div class="reading-body" lang="${ko ? 'ko' : 'en'}">${body}</div>` : ''}</article>`;
  }

  // Part 6/7 passage, its translation and the direction line; first = number of the set's first question
  // (1 in practice sets, the test number such as 131 in a mock test).
  function readingPassage(set, part, answered, active, first = 1, type = '') {
    let passage, translation;
    if (part === 6) {
      // Only target blanks stay open in type practice; other answers supply the full passage context.
      const gap = number => {
        const q = set.questions[number - 1], label = first + number - 1;
        return answered || type && !examMatchesType(part, q, type) ? `<mark class="reading-blank is-filled">(${label}) ${escape(q.choices[q.answer])}</mark>`
          : `<span class="reading-blank${number - 1 === active ? ' is-active' : ''}">(${label})<span aria-hidden="true"> -------</span><span class="sr-only"> 빈칸</span></span>`;
      };
      passage = `<article class="reading-doc">${set.heading.length ? `<div class="reading-heading">${set.heading.map(line => `<p>${escape(line)}</p>`).join('')}</div>` : ''}<div class="reading-body" lang="en">${set.paragraphs.map(text => `<p>${escape(text).replace(/\{(\d)\}/g, (_, d) => gap(Number(d)))}</p>`).join('')}</div></article>`;
      translation = `<article class="reading-doc">${set.headingKo.length ? `<div class="reading-heading">${set.headingKo.map(line => `<p>${escape(line)}</p>`).join('')}</div>` : ''}<div class="reading-body" lang="ko">${set.paragraphsKo.map(text => `<p>${escape(text).replace(/\{(\d)\}/g, '<span class="reading-blank is-filled">($1)</span>')}</p>`).join('')}</div></article>`;
    } else {
      const refs = set.questions.map((q, i) => ({q, n:first + i})).filter(r => r.q.ref);
      passage = set.passages.map((p, i) => readingDoc(p, i, set.passages.length, null, refs.filter(r => r.q.ref.passage === i))).join('');
      translation = set.passages.map((p, i) => readingDoc(p, i, set.passages.length, set.passagesKo[i])).join('');
    }
    const direction = `Questions ${first}–${first + set.questions.length - 1} refer to the following ${part === 6 ? EXAM_P6_DOCS[set.passageType] : docList(set.passages)}.`;
    return {passage, translation, direction};
  }

  function renderReadingSet() {
    const s = examSession, set = s.questions[s.index], part = s.part, n = examTargets(set).length, last = s.index === s.questions.length - 1;
    const right = examTargets(set).filter(i => s.picks[i] === set.questions[i].answer).length;
    const {passage, translation, direction} = readingPassage(set, part, s.answered, s.active, 1, s.type);
    return `${part === 7 ? '<div class="practice-run practice-seven">' : ''}${back('#/exam', '문제 홈')}<div class="session-top"><span class="pill">Part ${part} · ${s.type ? escape(EXAM_TYPES[s.type]) + ' 연습' : s.mode === 'wrong' ? '틀린 세트' : '실전 세트'}</span><p>${s.index + 1} / ${s.questions.length} 세트</p></div>${meter(s.index + (part === 7 ? 1 : 0), s.questions.length, '세트 풀이 진행')}${s.type ? `<p class="exam-note">${escape(EXAM_TYPES[s.type])} 유형만 답하고 채점해요.</p>` : ''}
      <section class="exam-question exam-set" data-question-id="${escape(set.id)}"><div class="exam-listening-heading">${icon('book-open')}<h1>세트 ${s.index + 1}</h1></div><p class="exam-set-direction" lang="en">${escape(direction)}</p>
      ${part === 7 ? `<div class="reading-switch" role="group" aria-label="독해 화면">
        <label data-reading-view="passage"><input class="sr-only" type="radio" name="reading-view" value="passage" ${s.answered ? '' : 'checked'}>지문</label>
        <label data-reading-view="questions"><input class="sr-only" type="radio" name="reading-view" value="questions" ${s.answered ? 'checked' : ''}>문제 ${n}</label>
      </div>` : ''}
      <div class="exam-reading"><section class="reading-passage" aria-label="지문" tabindex="0">${passage}${s.answered ? `<details class="reading-ko" ${part === 6 ? 'open' : ''}><summary>번역 보기</summary>${translation}</details>` : ''}</section>
      <section class="reading-questions" aria-label="문항"><ol class="exam-set-questions">${set.questions.map((q, qi) => {
        if (!examMatchesType(part, q, s.type)) return '';
        const ok = s.picks[qi] === q.answer;
        return `<li class="exam-set-question"><h2><span class="exam-set-number">${qi + 1}.</span> ${part === 6 ? `빈칸 (${q.blank})` : `<span lang="en">${escape(q.q)}</span>`}</h2>${s.answered && part === 7 ? `<p class="exam-set-ko" lang="ko">${escape(q.ko.q)}</p>` : ''}<div class="choices exam-set-choices">${q.choices.map((text, index) => {
          const letter = part === 7 ? String.fromCharCode(65 + index) : `(${String.fromCharCode(65 + index)})`, picked = s.picks[qi] === index;
          const isRight = s.answered && index === q.answer, isWrong = s.answered && picked && !isRight;
          return `<button id="exam-choice-${qi}-${index}" class="choice exam-choice ${!s.answered && picked ? 'is-picked' : ''} ${isRight ? 'correct' : ''} ${isWrong ? 'incorrect' : ''}" data-action="exam-pick" data-q="${qi}" data-index="${index}" aria-label="${qi + 1}번 문항 ${letter} ${escape(text)}${isRight ? ', 정답' : isWrong ? ', 내 답, 오답' : ''}" ${s.answered ? 'aria-disabled="true"' : `aria-pressed="${picked}"`}><span class="choice-number">${letter}</span><span class="choice-text"><span lang="en">${escape(text)}</span>${s.answered ? `<small lang="ko">${escape(q.ko.choices[index])}</small>` : ''}</span><span class="choice-result">${isRight ? `${icon('check')} 정답` : isWrong ? `${icon('x')} 내 답` : ''}</span></button>`;
        }).join('')}</div>${s.answered ? `<div class="exam-set-feedback ${ok ? 'is-correct' : 'is-incorrect'}"><p class="exam-set-verdict">${icon(ok ? 'check' : 'x')} ${ok ? '정답' : '오답'} · 정답 (${String.fromCharCode(65 + q.answer)}) · ${escape(EXAM_TYPES[q.type])}${q.crossRef ? ' · 연계 문항' : ''}</p><p>${escape(q.explain)}</p></div>` : ''}</li>`;
      }).join('')}</ol>
      ${s.answered ? `<p id="exam-feedback" class="exam-set-score" tabindex="-1">${n}문항 중 ${right}문항 정답</p><button id="exam-next" class="secondary full" data-action="exam-next">${last ? '결과 보기' : '다음 세트'} ${icon('arrow-right')}</button>`
        : `<button id="exam-grade" class="primary full" data-action="exam-grade" ${examPending(s) ? 'disabled' : ''}>${part === 7 ? '채점하기' : '채점'}</button><p class="exam-note">${n}문항의 답을 모두 고르면 채점할 수 있어요</p>`}</section></div></section>${part === 7 ? '</div>' : ''}`;
  }

  function saveExamState() {
    try { storage.setItem(EXAM_KEY, JSON.stringify(examState)); globalThis.CloudSync?.changed(); }
    catch (_) { toast('문제 기록을 저장하지 못했어요. 저장 공간을 확인해 주세요.'); }
  }

  function pickExam(question, index) {
    const s = examSession;
    if (!s || s.route !== location.hash || s.finished || s.answered || !EXAM_PARTS[s.part].sets
      || !Number.isInteger(question) || question < 0 || question >= s.picks.length || !Number.isInteger(index) || index < 0 || index > 3) return;
    s.picks[question] = index;
    // Part 6 highlights the next unanswered blank.
    const next = examTargets(s.questions[s.index]).find(i => s.picks[i] === null) ?? -1;
    s.active = next === -1 ? question : next;
    refreshExam();
  }

  function gradeExamSet() {
    const s = examSession;
    if (!s || s.route !== location.hash || s.finished || s.answered || !EXAM_PARTS[s.part].sets || examPending(s)) return;
    stopExamAudio('채점 완료 · 다시 듣기로 음성을 확인할 수 있어요');
    s.answered = true;
    const set = s.questions[s.index];
    let exam = loadExamState();
    set.questions.forEach((q, index) => {
      if (!examMatchesType(s.part, q, s.type)) return;
      const id = `${set.id}-${index + 1}`, correct = s.picks[index] === q.answer;
      s.results.push({id, type:q.type, correct});
      exam = Core.recordExamAnswer(exam, id, correct);
    });
    examState = exam;
    saveExamState();
    noteActivity('exam');
    render();
    const targets=examTargets(set), right=targets.filter(i=>s.picks[i]===set.questions[i].answer).length;
    globalThis.AppSounds?.answer(right===targets.length);
    quizAnnouncement.textContent = `채점 완료. ${targets.length}문항 중 ${right}문항 정답`;
    document.querySelector('#exam-feedback')?.focus({preventScroll:true});
  }

  // A scored picture question must have real visual evidence; do not let a
  // missing or still-loading image create even a keyboard first attempt.
  function practicePhotoReady() {
    const img = main.querySelector('[data-practice-photo]');
    return !!img && img.dataset.practicePhoto === examSession?.questions[examSession.index]?.id
      && img.complete && img.naturalWidth > 0;
  }

  function bindPracticePhoto() {
    const img = main.querySelector('[data-practice-photo]');
    if (!img || examSession?.answered) return;
    const panel = main.querySelector('[data-practice-photo-panel]');
    const status = panel.querySelector('[data-practice-photo-status]');
    const actions = panel.querySelector('[data-practice-photo-actions]');
    function refresh(failed) {
      if (!img.isConnected) return;
      const loaded = practicePhotoReady();
      img.dataset.failed = String(!loaded && failed);
      img.hidden = !loaded && failed;
      panel.hidden = loaded;
      actions.hidden = loaded || !failed;
      status.textContent = failed ? '그림을 불러오지 못했어요. 연결을 확인하고 다시 시도하거나 이 문항을 건너뛸 수 있어요.' : '그림을 불러오는 중이에요.';
      for (const button of main.querySelectorAll('[data-action="exam-answer"]')) {
        button.disabled = !loaded;
        button.setAttribute('aria-disabled', String(!loaded));
      }
    }
    const watchTimeout = () => setTimeout(() => {
      if (img.isConnected && !practicePhotoReady()) refresh(true);
    }, 8000);
    let deadline = watchTimeout();
    const settle = failed => { clearTimeout(deadline); refresh(failed); };
    img.addEventListener('load', () => settle(false));
    img.addEventListener('error', () => settle(true));
    if (img.complete) settle(!img.naturalWidth);
    panel.querySelector('[data-action="exam-photo-retry"]').addEventListener('click', () => {
      const path = examSession?.questions[examSession.index]?.image;
      if (!path) return;
      refresh(false);
      clearTimeout(deadline);
      deadline = watchTimeout();
      img.src = path + '?retry=' + Date.now();
    });
  }

  function skipPracticePhoto() {
    const s = examSession, img = main.querySelector('[data-practice-photo]');
    if (!s || s.part !== 1 || s.route !== location.hash || s.answered || s.finished || practicePhotoReady()
      || img?.dataset.failed !== 'true') return;
    s.skipped++;
    advanceExam(s);
  }

  function answerExam(index) {
    const s = examSession;
    if (!s || s.route !== location.hash || s.finished || s.answered || EXAM_PARTS[s.part].sets || !Number.isInteger(index)) return;
    const q = s.questions[s.index];
    if (!q || index < 0 || index >= q.choices.length || s.part === 1 && !practicePhotoReady()) return;
    stopExamAudio('답변 완료 · 다시 듣기로 음성을 확인할 수 있어요');
    s.selected = index;
    s.answered = true;
    const correct = index === q.answer;
    s.results.push({id:q.id, type:examQuestionType(q), correct});
    examState = Core.recordExamAnswer(loadExamState(), q.id, correct);
    saveExamState();
    noteActivity('exam');
    render();
    globalThis.AppSounds?.answer(correct);
    quizAnnouncement.textContent = `${correct ? '정답' : '오답'}. 정답 ${String.fromCharCode(65 + q.answer)}`;
    document.querySelector('#exam-next')?.focus({preventScroll:true});
  }

  function nextExam() {
    const s = examSession;
    if (!s || s.route !== location.hash || !s.answered || s.finished) return;
    advanceExam(s);
  }

  function advanceExam(s) {
    stopExamAudio();
    if (s.index === s.questions.length - 1) s.finished = true;
    else { s.index++; s.selected = null; s.answered = false; s.heard = false; s.picks = examPicks(s.questions[s.index]); s.active = s.questions[s.index]?.questions ? examTargets(s.questions[s.index])[0] ?? 0 : 0; s.audioFallback = false; s.audioStatus = examAudioIdle(s.part); }
    render();
    quizAnnouncement.textContent = s.finished ? '문제 세트 완료' : `${s.index + 1}/${s.questions.length} ${EXAM_PARTS[s.part].sets ? '세트' : '문제'}`;
    main.focus({preventScroll:true});
    window.scrollTo(0, 0);
  }

  function stopExamAudio(status) {
    stopLcReview();
    examAudioGeneration++;
    clearTimeout(examAudioTimer);
    examSession?.cancelMedia?.();
    if(examSession)examSession.cancelMedia=null;
    examVoiceCleanup?.();
    examVoiceCleanup = null;
    const active = examSession?.audioPlaying;
    if (examSession) {
      examSession.audioPlaying = false;
      if (status) examSession.audioStatus = status;
      if (examSession.audioUtterance) {
        examSession.audioUtterance.onend = null;
        examSession.audioUtterance.onerror = null;
        examSession.audioUtterance = null;
      }
    }
    if (active) cancelSpeech();
  }

  function refreshExam() {
    if (!examSession || examSession.route !== location.hash) return;
    const focused = document.activeElement?.id;
    // A pick redraws the question list. Keep both reading panes at the same lines.
    const reading = examSession.part === 7;
    const pane = selector => document.querySelector('.practice-seven ' + selector);
    const questions = reading && pane('[value="questions"]')?.checked;
    const scroll = reading && ['.reading-passage', '.reading-questions'].map(sel => [sel, pane(sel)?.scrollTop]);
    render();
    if (reading) {
      const tab = pane('[value="questions"]');
      if (tab && questions) tab.checked = true;
      for (const [sel, top] of scroll) {
        const el = pane(sel);
        if (el && top) el.scrollTop = top;
      }
    }
    if (focused?.startsWith('exam-')) document.getElementById(focused)?.focus({preventScroll:true});
  }

  const activeExamAudio = token => token === examAudioGeneration && examSession?.audioPlaying
    && examSession.route === location.hash && !examSession.finished && !document.hidden;

  // Spoken items for one Part 1/2 question or Part 3/4 set. first = number read before each set question
  // ("Question 32." in a mock test). Part 3/4 question items carry question:true so a caller can add pauses.
  function examAudioQueue(part, item, english, first = 1) {
    if (part <= 2) {
      const questionSpeaker = first % 2 ? 'W' : 'M', responseSpeaker = questionSpeaker === 'W' ? 'M' : 'W';
      const cast = Core.examVoiceCast(english, [questionSpeaker, responseSpeaker]);
      return (part === 2 ? [{text:item.q, ...cast[questionSpeaker], label:'질문'}] : []).concat(item.choices.map((text, index) => ({
        text:`(${String.fromCharCode(65 + index)}) ${text}`, ...cast[part === 1 ? questionSpeaker : responseSpeaker],
        label:`${part === 1 ? '보기' : '응답'} (${String.fromCharCode(65 + index)})`
      })));
    }
    const cast = Core.examVoiceCast(english, item.script.map(line => line.s)), pool = english;
    return item.script.map((line, index) => ({text:line.t, ...cast[line.s], label:`${part === 3 ? '대화' : '담화'} ${index + 1}/${item.script.length}`}))
      .concat(item.questions.map((q, index) => ({text:`Question ${first + index}. ${q.q}`, voice:pool[0], label:`${first + index}번 질문`, question:true})));
  }

  // Speaks queue items in order; item.gap = pause after the item in ms. Stops silently once active() is false.
  // timer(fn, ms) schedules and lets the caller keep the handle to cancel; onItem reports progress; fail = speech error.
  function speakQueue(queue, {active, timer, onItem, done, fail}) {
    function step(index) {
      if (!active()) return;
      if (index >= queue.length) { done(); return; }
      const item = queue[index], utterance = new SpeechSynthesisUtterance(item.text);
      utterance.lang = item.voice?.lang || 'en-US';
      utterance.rate = item.rate ?? 1;
      utterance.pitch = item.pitch ?? 1;
      if (item.voice) utterance.voice = item.voice;
      onItem(item, utterance);
      let settled = false;
      const timeout = timer(() => advance(true), Math.min(60000, Math.max(4000, item.text.length * 180 + 1500)));
      function advance(error) {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        utterance.onend = null;
        utterance.onerror = null;
        if (!active()) return;
        if (error) fail(); else timer(() => step(index + 1), item.gap ?? 250);
      }
      utterance.onend = () => advance(false);
      utterance.onerror = () => advance(true);
      try { window.speechSynthesis.speak(utterance); } catch (_) { advance(true); }
    }
    step(0);
  }

  // Calls begin(voices) now, or once voices load (up to 800 ms). Returns a cleanup that cancels the wait.
  function whenVoices(begin) {
    const voices = listenVoices();
    if (voices.length) { begin(voices); return () => {}; }
    const speech = window.speechSynthesis;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      speech.removeEventListener?.('voiceschanged', changed);
      begin(listenVoices());
    };
    const changed = () => { if (listenVoices().length) finish(); };
    const timeout = setTimeout(finish, 800);
    speech.addEventListener?.('voiceschanged', changed);
    return () => { settled = true; clearTimeout(timeout); speech.removeEventListener?.('voiceschanged', changed); };
  }

  function playExamAudio() {
    const s = examSession;
    if (!s || s.part >= 5 || s.route !== location.hash || s.finished || !examHasAudio(s) || document.hidden) return;
    stopExamAudio();
    haltListening();
    s.audioPlaying = true;
    s.heard = true;
    s.audioFallback = false;
    s.audioStatus = '음성을 준비하고 있어요';
    const token = examAudioGeneration;
    refreshExam();
    const entry=s.questions[s.index],recording=s.recordings?.get(entry.id);
    if(recording){
      const {track,cue}=recording;
      const clips=s.part<=2?[[cue.start,cue.end]]:[cue.passage,...examTargets(entry).map(i=>cue.questions[i])];
      const run=i=>{
        if(!activeExamAudio(token))return;
        if(i===clips.length){s.audioPlaying=false;s.cancelMedia=null;s.audioStatus='재생 완료 · 답을 고르세요';refreshExam();return;}
        const [start,end]=clips[i];
        s.cancelMedia=globalThis.PilotListening.play(track,{start,end},{
          onStart:()=>{if(activeExamAudio(token)){s.audioStatus='녹음 음원 재생 중';refreshExam();}},
          onEnd:()=>run(i+1),onError:()=>{
            if(!activeExamAudio(token))return;
            if(!supportsSpeech){stopExamAudio('녹음 음원을 재생하지 못했어요');s.audioFallback=true;refreshExam();return;}
            // Resume at the failed question, not the start of a dialogue already heard.
            native(i===0?null:examTargets(entry)[i-1]);
          }
        });
      };
      run(0);return;
    }
    native(null);
    function native(fromQuestion){
      examVoiceCleanup = whenVoices(voices => {
        if (!activeExamAudio(token)) return;
        const english = voices.filter(voice => voice.lang.toLowerCase().startsWith('en'));
        const entry = s.questions[s.index];
        const queue = examAudioQueue(s.part, entry, english, s.part === 2 ? s.index + 1 : 1)
          .filter((item, i) => (fromQuestion==null||i>=entry.script.length+fromQuestion) &&
            (!s.type || s.part <= 2 || i < entry.script.length || examMatchesType(s.part, entry.questions[i - entry.script.length], s.type)));
        speakQueue(queue, {
          active:() => activeExamAudio(token),
          timer:(fn, ms) => (examAudioTimer = setTimeout(fn, ms)),
          onItem:(item, utterance) => { s.audioUtterance = utterance; s.audioStatus = `${item.label} 재생 중`; refreshExam(); },
          done:() => {
            s.audioPlaying = false;
            s.audioStatus = s.part === 1 ? '재생 완료 · 사진에 맞는 보기를 고르세요' : s.part === 2 ? '재생 완료 · 알맞은 응답을 고르세요' : s.type ? '재생 완료 · 연습 중인 문항의 답을 고르세요' : '재생 완료 · 세 문항의 답을 고르세요';
            refreshExam();
          },
          fail:() => { s.audioUtterance = null; stopExamAudio('음성을 재생하지 못했어요'); s.audioFallback = true; refreshExam(); }
        });
    });
    }
  }

