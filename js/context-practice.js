/* Context practice reads reviewed example/gloss pairs without touching standard quizzes or study records. */
'use strict';
let contextRun = null;
const contextGroupsCache = new WeakMap();
const contextKey = value => typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ') : '';
const contextEligiblePOS = new Set(['명','동','형','부','접','전','감','대','수','관']);
// These source glosses overlap enough to admit more than one choice. Keep them in
// the vocabulary cards and standard exercises; skip only their context drill.
const contextAmbiguous = {
  toeic: new Set(['apply','role','take advantage of']),
  suneung: new Set(['screen']),
  german: new Set(['hier','die Klasse','der Platz','der Boden','inklusive','ohne','statt'])
};

function contextForms(head, german) {
  const text = contextKey(head).toLowerCase();
  const lexical = german ? text.replace(/^(?:der|die|das|sich)\s+/u, '') : text;
  if (!/^\p{L}+(?:['’ -]\p{L}+)*$/u.test(lexical)) return [];
  return lexical.match(/\p{L}+(?:['’]\p{L}+)*/gu) || [];
}

// Check a written occurrence, not just a shared prefix. Do not manufacture German inflections.
function contextWordMatches(written, head, german) {
  if (written === head) return true;
  if (german || !/^[a-z]{3,}$/.test(head)) return false;
  const forms = [head + 's', head + 'es', head + 'ed', head + 'ing'];
  if (head.endsWith('e')) forms.push(head + 'd', head.slice(0, -1) + 'ing');
  if (/[^aeiou]y$/.test(head)) forms.push(head.slice(0, -1) + 'ies', head.slice(0, -1) + 'ied');
  if (/[^aeiou][aeiou][bdfgklmnprst]$/.test(head)) forms.push(head + head.slice(-1) + 'ed', head + head.slice(-1) + 'ing');
  return forms.includes(written);
}

function contextOccurrence(example, head, german) {
  const words = contextForms(head, german);
  if (!words.length) return null;
  const tokens = Array.from(example.matchAll(/\p{L}+(?:['’]\p{L}+)*/gu));
  const ranges = [];
  for (let i = 0; i + words.length <= tokens.length; i++) {
    if (!words.every((lemma, offset) => {
      const current = tokens[i + offset], previous = tokens[i + offset - 1];
      return contextWordMatches(current[0].normalize('NFKC').toLowerCase(), lemma, german)
        && (!offset || /^[\s-]+$/.test(example.slice(previous.index + previous[0].length, current.index)));
    })) continue;
    const first = tokens[i], last = tokens[i + words.length - 1];
    ranges.push([first.index, last.index + last[0].length]);
  }
  return ranges.length === 1 ? ranges[0] : null;
}

function contextAlts(gloss) {
  return gloss.replace(/\([^)]*\)/g, '').split(/[,;]/u).map(text => text.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()).filter(Boolean);
}
function contextOverlaps(a, b) {
  if (contextKey(a.gloss) === contextKey(b.gloss)) return true;
  if (a.pos !== b.pos) return false;
  return contextAlts(a.gloss).some(x => contextAlts(b.gloss).some(y =>
    x === y || (x.length >= 3 && y.length >= 3 && (x.includes(y) || y.includes(x)))));
}

function contextAccepted(row, word, german, source) {
  if (!Array.isArray(row) || row.length !== 4) return null;
  const [pos, gloss, example, translation] = row.map(contextKey);
  // A combined card like “현재의; 선물” does not tell which gloss the example represents.
  if (!contextEligiblePOS.has(pos) || !gloss || /[;\/]/.test(gloss) || !example || !translation) return null;
  if (!/\p{L}/u.test(example) || !/[가-힣]/.test(translation)) return null;
  const occurrence = contextOccurrence(example, word[0], german);
  return occurrence ? {pos, gloss, example, translation, occurrence, source} : null;
}

function contextSenseGroups(pkg, words, deckLang = packageLang(pkg.id)) {
  const german = /^de/i.test(deckLang);
  const seenWords = new Set();
  return words.flatMap(word => {
    if (!Array.isArray(word) || !contextKey(word[0]) || typeof additionalSenses !== 'function') return [];
    const hold = german ? contextAmbiguous.german : contextAmbiguous[pkg.id];
    if (hold instanceof Set && hold.has(contextKey(word[0]))) return [];
    const key = JSON.stringify(word.slice(0, 3));
    const overlay = additionalSenses(word, pkg.id);
    if (!overlay.length || seenWords.has(key)) return [];
    seenWords.add(key);
    const base = contextAccepted([word[2], word[1], word[3], word[4]], word, german, 'base');
    const senses = base ? [base] : [];
    for (const row of overlay) {
      const sense = contextAccepted(row, word, german, 'reviewed');
      if (!sense || senses.some(old => old.example.toLowerCase() === sense.example.toLowerCase() || contextOverlaps(old, sense))) continue;
      senses.push(sense);
    }
    if (senses.length < 2) return [];
    return [{word, senses, sourceDay:Math.floor(pkg.words.indexOf(word) / 20)}];
  });
}

function contextUnitGroups(pkg, unitKey, unit) {
  let cache = contextGroupsCache.get(pkg);
  if (!cache || cache.words !== pkg.words) {
    cache = {words:pkg.words, units:new Map()};
    contextGroupsCache.set(pkg, cache);
  }
  const key = String(unitKey);
  if (!cache.units.has(key)) cache.units.set(key, contextSenseGroups(pkg, unit.words));
  return cache.units.get(key);
}

function contextQuestions(groups, rand = Math.random) {
  // First uses are distributed across words before revisiting another valid sense of the same word.
  const buckets = Core.shuffle(groups, rand).map(group => ({...group, senses:Core.shuffle(group.senses, rand)}));
  const questions = [];
  for (let n = 0; buckets.some(group => n < group.senses.length); n++) {
    for (const group of buckets) {
      const sense = group.senses[n];
      if (!sense) continue;
      const distractors = Core.shuffle(group.senses.filter(other => other !== sense), rand).slice(0, 3);
      questions.push({word:group.word, sourceDay:group.sourceDay, sense, choices:Core.shuffle([sense, ...distractors], rand)});
    }
  }
  return questions;
}

function contextPracticeLink(pkg, unitKey, unit) {
  const count = contextUnitGroups(pkg, unitKey, unit).reduce((sum, group) => sum + group.senses.length, 0);
  if (!count) return '';
  return `<a class="button-link context-practice-link" href="#/context/${path(pkg.id)}/${path(unitKey)}">문맥 뜻 연습 <small>· ${count}문제</small></a>`;
}

function contextPromptHTML(sense, lang) {
  const {example, occurrence:[from,to]} = sense;
  return `<p class="context-example" lang="${escape(lang)}">${escape(example.slice(0, from))}<strong>${escape(example.slice(from, to))}</strong>${escape(example.slice(to))}</p>`;
}

function renderContextPractice(pkgId, unitKey, validRoute = true) {
  const pkg = findPackage(pkgId);
  const unit = validRoute && pkg && Core.studyUnit(pkg, unitKey);
  if (!unit) return empty('문맥 뜻 연습을 열 수 없어요', '단어장이나 학습 범위를 찾을 수 없어요. 단어장에서 다시 선택해 주세요.');
  const route = location.hash, returnHash = dayHash(pkg.id, unitKey);
  const groups = contextUnitGroups(pkg, unitKey, unit);
  if (!groups.length) return empty('연습할 문맥 문제가 없어요', '같은 단어의 서로 다른 뜻에 원문과 해석이 모두 있는 경우에만 연습할 수 있어요. 이 범위는 아직 준비된 예문 쌍이 없어요.', returnHash, '학습 목록으로 돌아가기');
  if (contextRun?.route !== route || contextRun.pkg !== pkg) {
    contextRun = {route, pkg, groups, questions:contextQuestions(groups), index:0, answered:null, correct:0, misses:[]};
  }
  const s = contextRun;
  const adj = back(returnHash, '학습 목록으로 돌아가기');
  const note = '<p class="session-note context-note">이 연습은 퀴즈 점수나 학습 기록에 반영되지 않아요.</p>';
  if (s.index >= s.questions.length) {
    const review = s.misses.length ? `<button type="button" class="primary" data-context-action="retry">틀린 문제만 다시</button>
      <h2>틀린 문제 ${s.misses.length}개</h2>
      <ol class="context-misses">${s.misses.map(({question, picked}) => `<li class="context-prompt">
        ${contextPromptHTML(question.sense, packageLang(pkg.id))}
        <p><strong>고른 뜻</strong> ${escape(picked.gloss)}</p>
        <p><strong>맞는 뜻</strong> ${escape(question.sense.gloss)}</p>
      </li>`).join('')}</ol>` : '';
    return `${adj}<section class="context-practice" aria-labelledby="context-result">
      <h1 id="context-result" tabindex="-1">문맥 뜻 연습 완료</h1>
      <p role="status">${s.questions.length}문제 중 ${s.correct}개 맞혔어요.</p>${note}${review}
      <button type="button" class="secondary" data-context-action="restart">전체 다시 연습하기</button></section>`;
  }
  const q = s.questions[s.index], answered = s.answered !== null;
  const prompt = contextPromptHTML(q.sense, packageLang(pkg.id));
  const chosen = answered ? q.choices[s.answered] : null, isCorrect = q.sense === chosen;
  const source = q.sourceDay >= 0 && String(q.sourceDay) !== String(unitKey) ? `<a class="context-source" href="${escape(dayHash(pkg.id, q.sourceDay))}">원문 단어장 · Day ${q.sourceDay + 1}</a>` : '';
  return `${adj}<section class="context-practice" aria-labelledby="context-title">
    <div><p class="eyebrow">${escape(unit.label)} · ${s.index + 1}/${s.questions.length}</p><h1 id="context-title">문맥 뜻 연습</h1></div>
    <div class="context-prompt"><h2 id="context-question" tabindex="-1">굵게 표시된 단어는 여기서 무슨 뜻일까요?</h2>${prompt}</div>
    <div class="context-choices" role="group" aria-labelledby="context-question">${q.choices.map((choice, i) =>
      `<button type="button" data-context-action="answer" data-context-index="${i}" data-context-question="${s.index}"${answered ? ' disabled' : ''} class="context-choice${answered && choice === q.sense ? ' is-correct' : answered && chosen === choice ? ' is-incorrect' : ''}"><span>${escape(choice.gloss)}</span>${answered && choice === q.sense ? '<small>정답</small>' : answered && chosen === choice ? '<small>내 선택</small>' : ''}</button>`).join('')}</div>
    ${answered ? `<section class="context-feedback${isCorrect ? ' is-correct' : ' is-incorrect'}"><h2 id="context-feedback" tabindex="-1">${isCorrect ? '정답이에요' : '이 문장에서는 다른 뜻이에요'}</h2>
      <p class="context-feedback-meaning">${posBadge([q.word[0], q.sense.gloss, q.sense.pos])} <b>${escape(q.sense.gloss)}</b></p><p lang="ko">${escape(q.sense.translation)}</p>${source}</section>
      <button type="button" class="primary" data-context-action="next" data-context-question="${s.index}">${s.index + 1 === s.questions.length ? '결과 보기' : '다음 문장'}</button>` : ''}${note}
    </section>`;
}

function contextFocus(selector) {
  const target = main.querySelector(selector);
  if (target) { target.focus({preventScroll:true}); target.scrollIntoView({block:'nearest'}); }
}

main.addEventListener('click', event => {
  const button = event.target.closest('button[data-context-action]'), s = contextRun;
  if (!button || button.disabled || !s || s.route !== location.hash) return;
  const q = s.questions[s.index];
  if (s.index === s.questions.length) {
    if (button.dataset.contextAction === 'restart') contextRun = null;
    else if (button.dataset.contextAction === 'retry' && s.misses.length) {
      contextRun = {...s, questions:s.misses.map(miss => miss.question), index:0, answered:null, correct:0, misses:[]};
    } else return;
    render();
    contextFocus('#context-question');
  } else if (q && button.dataset.contextQuestion === String(s.index)) {
    if (button.dataset.contextAction === 'answer' && s.answered === null && /^(?:0|[1-3])$/.test(button.dataset.contextIndex || '')) {
      const choice = Number(button.dataset.contextIndex);
      if (!q.choices[choice]) return;
      s.answered = choice;
      const correct=q.choices[choice]===q.sense;
      if (correct) s.correct++;
      else s.misses.push({question:q, picked:q.choices[choice]});
      globalThis.AppSounds?.answer(correct);
      render();
      contextFocus('#context-feedback');
    } else if (button.dataset.contextAction === 'next' && s.answered !== null) {
      s.index++;
      s.answered = null;
      render();
      contextFocus(s.index < s.questions.length ? '#context-question' : '#context-result');
    }
  }
});

window.addEventListener('hashchange', event => {
  if (contextRun && contextRun.route !== new URL(event.newURL).hash) contextRun = null;
});
