/* Word dictation shares cloze spelling rules and the existing wrong-answer store. */
'use strict';
const DICTATION_RATE_KEY = 'vocab-master-dictation-rate';
const DICTATION_RATES = [.7, .85, 1];

function dictationRate() {
  try {
    const rate = Number(window.localStorage.getItem(DICTATION_RATE_KEY));
    if (DICTATION_RATES.includes(rate)) return rate;
  } catch (_) { /* Use the default when local preferences are unavailable. */ }
  return .85;
}

function playDictation(s) {
  const item = s.items[s.index];
  if (!item || document.hidden || s.route !== location.hash) return;
  try {
    cancelSpeech();
    const utterance = new SpeechSynthesisUtterance(Core.dictationAnswer(item.word));
    utterance.lang = packageLang(item.pkgId);
    utterance.rate = s.rate;
    const voices = listenVoices(), voice = speechVoice(voices, utterance.lang);
    if (voice) utterance.voice = voice;
    warnMissingVoice(utterance.lang, voices, voice);
    window.speechSynthesis.speak(utterance);
  } catch (_) { toast('지금은 발음을 재생할 수 없어요.'); }
}

// Align substitutions, insertions and omissions without shifting the rest of the word.
// Compare with the same keyboard equivalents as grading, but show the original spelling.
function dictationDiff(input, answer, german) {
  const letters = text => Array.from(text.trim().replace(/\s+/g, ' '));
  const a = letters(input), b = letters(answer);
  const equal = (x,y) => Core.clozeCorrect(x,y,german);
  // Bound the matrix for pasted paragraphs and unusually long imported entries.
  if (a.length * b.length > 65536) {
    return Array.from({length:Math.max(a.length,b.length)}, (_,i) =>
      [a[i], b[i], !a[i] || !b[i] || !equal(a[i], b[i])]);
  }
  const cost = Array.from({length:a.length+1}, () => new Uint32Array(b.length+1));
  const equivalent = (i,j) => {
    if (equal(a[i-1], b[j-1])) return [1,1];
    if (german && i>1 && /[äöüß]/i.test(b[j-1]) && equal(a[i-2]+a[i-1], b[j-1])) return [2,1];
    if (german && j>1 && /[äöüß]/i.test(a[i-1]) && equal(a[i-1], b[j-2]+b[j-1])) return [1,2];
    return null;
  };
  for (let j=0; j<=b.length; j++) cost[0][j]=j;
  for (let i=1; i<=a.length; i++) {
    cost[i][0]=i;
    for (let j=1; j<=b.length; j++) {
      const match = equivalent(i,j);
      const change = 1 + Math.min(cost[i-1][j],cost[i][j-1],cost[i-1][j-1]);
      cost[i][j] = match ? Math.min(change,cost[i-match[0]][j-match[1]]) : change;
    }
  }
  const pairs = [];
  let i=a.length, j=b.length;
  while (i || j) {
    const match = i && j && equivalent(i,j);
    if (match && cost[i][j] === cost[i-match[0]][j-match[1]]) {
      pairs.push([a.slice(i-match[0],i).join(''), b.slice(j-match[1],j).join(''), false]);
      i-=match[0]; j-=match[1];
    } else if (i && j && cost[i][j] === cost[i-1][j-1]+1) pairs.push([a[--i],b[--j],true]);
    else if (i && cost[i][j] === cost[i-1][j]+1) pairs.push([a[--i],null,true]);
    else pairs.push([null,b[--j],true]);
  }
  return pairs.reverse();
}

function dictationComparison(input, answer, lang) {
  const pairs = dictationDiff(input, answer, lang.startsWith('de'));
  const row = (label, text, side) => {
    const marked = pairs.map(pair => {
      const char = pair[side];
      const value = char == null ? '·' : char === ' ' && pair[2] ? '␣' : escape(char);
      if (pair[2]) return `<mark>${value}</mark>`;
      // Keep both rows aligned for alternatives such as ß and ss.
      return pair[0].length !== pair[1].length ? `<span class="dictation-pair">${value}</span>` : value;
    }).join('');
    return `<dt>${label}</dt><dd lang="${escape(lang)}"><span class="sr-only">${escape(text)}</span><span aria-hidden="true">${marked}</span></dd>`;
  };
  return `<dl class="dictation-diff">${input ? row('내 답',input,0) : '<dt>내 답</dt><dd>입력 없음</dd>'}${row('정답',answer,1)}</dl>`;
}

function dictationHintResults(s) {
  if (!s.hinted.length) return '';
  return `<section class="dictation-hints"><h2>힌트를 쓴 문제 · ${s.hinted.length}개</h2><ul>${s.hinted.map(index => {
    const item = s.items[index];
    return `<li><span>${index+1}번</span><strong lang="${escape(packageLang(item.pkgId))}">${escape(Core.dictationAnswer(item.word))}</strong><span>${s.missed.includes(item) ? '오답' : '정답'}</span></li>`;
  }).join('')}</ul></section>`;
}

function renderDictation(pkg, day, unit) {
  if (!supportsSpeech) return empty('받아쓰기를 지원하지 않는 브라우저예요', '음성 합성을 지원하는 브라우저에서 이용해 주세요.', dayHash(pkg.id, day), 'Day로 돌아가기');
  if (!session || session.route !== location.hash) {
    session = {type:'dictation', route:location.hash, items:Core.shuffle(unit.words.map(word => ({pkgId:pkg.id, word}))), index:0, input:'', answered:false, correct:0, missed:[], hinted:[], rate:dictationRate(), returnHash:dayHash(pkg.id, day), label:unit.label};
  }
  const s = session;
  if (s.index >= s.items.length) return `${back(s.returnHash)}${intro('', '받아쓰기 결과')}<section id="dictation-result" class="result-hero" tabindex="-1" aria-label="받아쓰기 결과"><div class="result-score">${Math.round(s.correct / s.items.length * 100)}<small> 점</small></div><p>${s.items.length}문제 중 ${s.correct}개 정답</p></section>${dictationHintResults(s)}${s.missed.length ? '<button class="secondary" data-action="dictation-retry">틀린 단어 다시 듣기</button><p class="session-note">틀린 단어는 오답노트에도 모았어요.</p>' : '<p class="session-note">모든 단어를 맞혔어요.</p>'}<a class="button-link full" href="${s.returnHash}">Day로 돌아가기</a>`;
  const item = s.items[s.index], lang = packageLang(pkg.id);
  const answer = Core.dictationAnswer(item.word);
  if (!s.answered && s.spokenIndex !== s.index && state.settings?.autoSpeak && !document.hidden) {
    s.spokenIndex = s.index;
    playDictation(s);
  }
  return `<div class="audio-study">
    ${audioStudyHeader(s.returnHash, '학습 나가기', s.label + ' · 받아쓰기', s.index + 1, s.items.length, '받아쓰기 진행')}
    <div class="dictation-practice">
      <p class="dictation-prompt">듣고 철자를 입력해 주세요</p>
      <div class="dictation-sound">
        <button data-action="dictation-play" aria-label="발음 듣기">
          <svg aria-hidden="true" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11.5 5L6.5 9h-3v6h3l5 4zM16 8.5a5 5 0 0 1 0 7"/>
          </svg>
        </button>
        <span aria-hidden="true">발음 듣기</span>
      </div>
      <div class="dictation-rates" role="group" aria-label="받아쓰기 재생 속도">
        ${DICTATION_RATES.map(rate => `<button type="button" data-action="dictation-rate" data-rate="${rate}" aria-pressed="${s.rate === rate}">${rate === 1 ? '1.0' : rate}배</button>`).join('')}
      </div>
      <form id="dictation-form">
        <label class="sr-only" for="dictation-input">들은 단어</label>
        <input id="dictation-input" lang="${escape(lang)}" placeholder="들은 단어" value="${escape(s.input)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-describedby="dictation-guide dictation-feedback" ${s.answered ? 'readonly' : ''}>
        <button type="submit" class="primary" ${s.answered ? 'disabled' : ''}>확인</button>
      </form>
      ${s.answered ? '' : `<div class="dictation-help">
        ${s.hinted.includes(s.index) ? `<span role="status">첫 글자 <strong lang="${escape(lang)}">${escape(Array.from(answer)[0])}</strong></span>` : '<button type="button" data-action="dictation-hint">힌트</button>'}
        <button type="button" data-action="dictation-skip">모르겠어요</button>
      </div>`}
      <p id="dictation-guide" class="audio-note">${lang.startsWith('de') ? '대소문자는 구분하지 않아요. ä·ö·ü·ß는 ae·oe·ue·ss로 입력해도 돼요.' : '대소문자는 구분하지 않아요'}</p>
      <div id="dictation-feedback" aria-live="polite">${s.answered ? `
        <p class="answer-feedback">${s.lastCorrect ? '정답이에요' : '오답이에요'}</p>
        <div class="stats-book">${s.lastCorrect ? `<strong lang="${escape(lang)}">${escape(answer)}</strong>` : dictationComparison(s.input, answer, lang)}<p>${escape(item.word[1])}</p></div>
        <button class="primary full" data-action="dictation-next">${s.index + 1 === s.items.length ? '결과 보기' : '다음'}</button>`
        : s.notice ? `<p class="answer-feedback">${escape(s.notice)}</p>` : ''}</div>
    </div>
  </div>`;
}

main.addEventListener('input', event => {
  if (event.target.id === 'dictation-input' && session?.type === 'dictation' && !session.answered) session.input = event.target.value;
});
main.addEventListener('submit', event => {
  if (event.target.id !== 'dictation-form') return;
  event.preventDefault();
  gradeDictation(false);
});

function gradeDictation(skip) {
  const s = session;
  if (s?.type !== 'dictation' || s.answered || !s.items[s.index]) return;
  if (skip) s.input = '';
  else if (!s.input.trim()) { s.notice = '답을 입력해 주세요.'; render(); main.querySelector('#dictation-input')?.focus(); return; }
  const item = s.items[s.index];
  s.lastCorrect = !skip && Core.clozeCorrect(s.input, Core.dictationAnswer(item.word), packageLang(item.pkgId).startsWith('de'));
  s.answered = true;
  Core.recordAnswer(state, item.pkgId, item.word, s.lastCorrect);
  if (s.lastCorrect) s.correct++; else s.missed.push(item);
  persist(); render();
  globalThis.AppSounds?.answer(s.lastCorrect);
  quizAnnouncement.textContent = s.lastCorrect ? '정답이에요' : `오답이에요. 정답: ${Core.dictationAnswer(item.word)}`;
  main.querySelector('[data-action="dictation-next"]')?.focus();
}
main.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  if (button.dataset.action === 'start-dictation') { location.hash = `#/dictation/${path(button.dataset.pkg)}/${button.dataset.day}`; return; }
  const s = session;
  if (s?.type !== 'dictation') return;
  if (button.dataset.action === 'dictation-play') playDictation(s);
  if (button.dataset.action === 'dictation-skip') gradeDictation(true);
  if (button.dataset.action === 'dictation-hint' && !s.answered && s.items[s.index] && !s.hinted.includes(s.index)) {
    s.hinted.push(s.index);
    s.notice = '';
    render();
    main.querySelector('#dictation-input')?.focus();
  }
  if (button.dataset.action === 'dictation-rate') {
    const rate = Number(button.dataset.rate);
    if (!DICTATION_RATES.includes(rate)) return;
    s.rate = rate;
    main.querySelectorAll('[data-action="dictation-rate"]').forEach(option =>
      option.setAttribute('aria-pressed', String(Number(option.dataset.rate) === rate)));
    try { window.localStorage.setItem(DICTATION_RATE_KEY, String(rate)); }
    catch (_) { toast('속도를 저장하지 못했어요. 이번 연습에는 적용돼요.'); }
  }
  if (button.dataset.action === 'dictation-next' && s.answered) {
    cancelSpeech(); Object.assign(s, {index:s.index + 1, input:'', answered:false, notice:''}); render(); main.querySelector('#dictation-input, #dictation-result')?.focus();
  }
  if (button.dataset.action === 'dictation-retry') {
    Object.assign(s, {items:Core.shuffle(s.missed), index:0, input:'', answered:false, correct:0, missed:[], hinted:[], spokenIndex:null, notice:''}); render(); main.querySelector('[data-action="dictation-play"]')?.focus();
  }
});

function stopDictationSpeech() {
  if (session?.type === 'dictation') cancelSpeech();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopDictationSpeech(); });
window.addEventListener('pagehide', stopDictationSpeech);
