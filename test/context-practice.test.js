'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const Core = require('../core');
require('../js/english-details-data');
globalThis.VocabGermanLexicon = require('../js/german-lexicon');
const Lexical = require('../js/lexical-details');
const toeic = require('../packages/toeic.json');
const german = require('../packages/german-c2.json');

function harness(books = [toeic], details = (word, id) => Lexical.senseRows(Lexical.lookup(word,id))) {
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const listeners = {}, windowHandlers = {};
  const location = {hash:'#/context/toeic/1'};
  let focused, html = '';
  const api = vm.runInNewContext(fs.readFileSync(require.resolve('../js/context-practice'), 'utf8') + `
    ({
      groups:contextSenseGroups, questions:contextQuestions, link:contextPracticeLink, occurrence:contextOccurrence,
      render:renderContextPractice, state() {return JSON.parse(JSON.stringify(contextRun));}
    })
  `, {Core, location, URL, escape, path:encodeURIComponent, additionalSenses:details,
    findPackage:id => books.find(book => book.id === id), packageLang:id => id.startsWith('german-') ? 'de-DE' : 'en-US',
    dayHash:(id,unit) => `#/day/${encodeURIComponent(id)}/${unit}`, empty:(title,desc) => `<h1>${escape(title)}</h1><p>${escape(desc)}</p>`,
    back:(href,text) => `<a href="${escape(href)}">${escape(text)}</a>`, posBadge:word => `<span>${escape(word[2])}</span>`,
    main:{addEventListener(type,fn) {listeners[type] = fn;}, querySelector(selector) { return {focus(){ focused = selector; }, scrollIntoView(){}}; }},
    window:{addEventListener(type,fn) {windowHandlers[type] = fn;}},
    render(){html = api.render(...location.hash.split('/').slice(2).map(decodeURIComponent));},
    // Any accidental write into the standard learning-flow state fails this test.
    get state(){throw new Error('Do not read or write progress in contextual practice');},
    persist(){throw new Error('Contextual practice may not persist history');}
  });
  return {api, location, focused:() => focused, html:() => html,
    go(hash) {location.hash = hash; windowHandlers.hashchange({newURL:'https://example.test/'+hash});},
    click(action,index,question,disabled = false) {
      listeners.click({target:{closest:() => ({disabled,dataset:{contextAction:action,contextIndex:String(index),contextQuestion:String(question)}})}});
    }};
}

test('TOEIC Day 02 practices bottle as two different written contexts with one answer each', () => {
  const {api} = harness();
  const unit = Core.studyUnit(toeic, '1');
  const groups = api.groups(toeic, unit.words);
  assert.match(api.link(toeic, '1', unit), /href="#\/context\/toeic\/1"[^>]*>문맥 뜻 연습 <small>· 2문제/);
  const questions = api.questions(groups, () => .2);
  assert.equal(questions.length, 2);
  assert.equal(questions.every(question => question.word[0] === 'bottle'), true);
  const [verb,noun] = ['동','명'].map(pos => questions.find(question => question.sense.pos === pos));
  assert.match(verb.sense.example, /to bottle the juice/);
  assert.match(verb.sense.gloss, /병에 담다/);
  assert.match(noun.sense.example, /a bottle of water/);
  assert.equal(noun.sense.gloss, '병');
  assert.equal(questions.every(q => q.choices.filter(c => c === q.sense).length === 1 && new Set(q.choices.map(c => c.gloss)).size === 2), true);
});

test('a reviewed, complete German example pair has no word- or case-based guess', () => {
  const {api} = harness([german]);
  const word = german.words.find(word => word[0] === 'der Rat');
  const group = api.groups(german,[word])[0];
  assert.equal(group.senses.find(row => row.gloss.startsWith('평의회')).example, 'Der Rat stimmt morgen über den Plan ab.');
  assert.equal(group.senses[0].gloss, '조언');
  assert.equal(api.occurrence('Mütter und Kinder', 'die Mutter', true), null);
  assert.equal(api.occurrence('We measured a bottleneck first.', 'bottle', false), null);
  assert.equal(api.occurrence('A bottle, another bottle.', 'bottle', false), null);
  assert.equal(api.occurrence('Laid out.', 'lay out', false), null);
  assert.equal(api.occurrence('She bottles the juice.', 'bottle', false).join(','),'4,11');
});

test('rejects missing translation, mismatched written example, and overlapping choices', () => {
  const word = ['school','학교','명','This is my school.','여기가 내 학교다.'];
  const fixture = {id:'toeic',name:'Example',words:[word]};
  for (const candidate of [
    ['명','학파','This school continued.',''], ['명','학파','This foundation continued.','그 재단은 남았다.'],
    ['명','학교, 교육기관','That school looks nice.','저 학교는 근사해 보인다.'],
    ['동','새로운 용례','This is my school.','여기가 내 학교다.']
  ]) {
    const {api} = harness([fixture], () => [candidate]);
    assert.equal(api.groups(fixture, fixture.words).length, 0);
    assert.equal(api.link(fixture, '0', Core.studyUnit(fixture, '0')), '');
    assert.match(api.render('toeic', '0'), /서로 다른 뜻에 원문과 해석/);
  }
  assert.match(harness([fixture]).api.render('unknown','1'), /단어장이나 학습 범위/);
});

test('feedback is revealed once; only a valid answer advances one ephemeral run', () => {
  const h = harness();
  h.go('#/context/toeic/1');
  const front = h.api.render('toeic', '1');
  const first = h.api.state().questions[0];
  assert.match(front, /<strong>bottle<\/strong>/);
  assert.ok(!front.includes(first.sense.translation));
  h.click('answer', 9, 0);
  h.click('next', 0, 0);
  h.click('answer', 0, 1);
  assert.equal(h.api.state().answered, null);
  assert.equal(h.api.state().index, 0);
  h.click('answer', first.choices.findIndex(c=>c.gloss===first.sense.gloss), 0);
  assert.equal(h.api.state().correct, 1);
  assert.ok(h.html().includes(first.sense.translation));
  assert.equal(h.focused(), '#context-feedback');
  h.click('answer', 1, 0);
  assert.equal(h.api.state().correct, 1);
  h.click('next', 0, 0);
  assert.equal(h.focused(), '#context-question');
  const second = h.api.state().questions[1];
  h.click('answer', second.choices.findIndex(c=>c.gloss!==second.sense.gloss), 1);
  assert.match(h.html(), /내 선택/);
  h.click('next', 0, 1);
  assert.match(h.html(), /2문제 중 1개 맞혔어요/);
  assert.equal(h.focused(), '#context-result');
  h.click('restart', 0, 0);
  assert.equal(h.api.state().index, 0);
  assert.equal(h.api.state().correct, 0);
  h.go('#/day/toeic/1');
  assert.equal(h.api.state(), null);
});

test('example HTML is escaped; topic route returns to its unit and names the canonical Day source', () => {
  const word = ['bottle','병에 담다','동','Please <tag>bottle</tag> the juice.','주스를 <b>병</b>에 담아 주세요.'];
  const fixture = {id:'toeic',name:'Test',words:[word],topics:[{name:'실험',words:['bottle']}]};
  const h = harness([fixture],()=>[['명','병','A <tag>bottle</tag> is here.','<tag>병</tag>이 여기 있다.']]);
  h.go('#/context/toeic/t0');
  const front = h.api.render('toeic','t0');
  assert.match(front,/href="#\/day\/toeic\/t0"/);
  assert.match(front,/&lt;tag&gt;<strong>bottle<\/strong>&lt;\/tag&gt;/);
  assert.doesNotMatch(front,/<tag>/);
  h.click('answer',0,0);
  assert.match(h.html(), /href="#\/day\/toeic\/0">원문 단어장 · Day 1/);
  assert.doesNotMatch(h.html(),/<tag>|<b>병<\/b>에 담아/);
});

test('results list missed sentences and both meanings, and retry only the last round of misses', () => {
  const h = harness();
  h.api.render('toeic','1');
  const answer = correct => {
    const {index,questions} = h.api.state(), q = questions[index];
    h.click('answer', q.choices.findIndex(c => (c.gloss === q.sense.gloss) === correct), index);
    h.click('next', 0, index);
  };
  answer(true);
  const missed = h.api.state().questions[1];
  answer(false);
  assert.ok(h.html().replace(/<\/?strong>/g,'').includes(missed.sense.example));
  assert.ok(h.html().includes('고른 뜻</strong> ' + missed.choices.find(c=>c.gloss!==missed.sense.gloss).gloss));
  assert.ok(h.html().includes('맞는 뜻</strong> ' + missed.sense.gloss));
  assert.match(h.html(), /틀린 문제만 다시/);
  h.click('retry');
  assert.deepEqual([...h.api.state().questions], [missed]);
  assert.equal(h.focused(), '#context-question');
  answer(false);
  assert.equal(h.api.state().misses.length, 1);
  h.click('retry');
  answer(true);
  assert.match(h.html(), /1문제 중 1개 맞혔어요/);
  assert.doesNotMatch(h.html(), /틀린 문제만 다시|고른 뜻/);
  h.click('restart');
  assert.equal(h.api.state().questions.length, 2);
});
