'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../core.js');

const root = path.join(__dirname, '..');
const scripts = ['js/word-relations.js','js/english-details-data.js','js/german-lexicon.js','js/lexical-details.js','js/shared.js','js/study.js'];
const source = scripts.map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');
const pkg = require('../packages/toeic.json');
const bottle = pkg.words.find(word => word[0] === 'bottle');
function studyContext(speech = false) {
  const window = speech ? {SpeechSynthesisUtterance(){}, speechSynthesis:{}} : {};
  const testWindow = vm.createContext({document:{querySelector:() => null}, window, pkg, bottle, TestCore:Core});
  vm.runInContext(source + `
    Core = TestCore;
    builtins = [pkg];
    selectedPackage = pkg.id;
    state = Core.defaultState();
    session = {items:[{word:bottle,pkgId:pkg.id}],label:'Day 02',returnHash:'#/day/toeic/1',index:0,revealed:false};
  `, testWindow);
  return s => vm.runInContext(s, testWindow);
}

test('Day primary action remains first, routes and mode availability survive the compact toolbar', () => {
  const render = studyContext();
  const html = render(`renderDay(pkg,'t3',{words:[bottle],label:'음료'})`);
  assert.match(html, /class="primary day-cards-cta" data-action="start-cards" data-pkg="toeic" data-day="t3"/);
  assert.match(html, /data-action="start-quiz" data-pkg="toeic" data-day="t3" data-mode="en2ko"/);
  assert.match(html, /data-action="start-quiz" data-pkg="toeic" data-day="t3" data-mode="ko2en"/);
  assert.match(html, /data-action="start-cloze" data-pkg="toeic" data-day="t3"\s*[^>]*>예문 빈칸/);
  assert.match(html, /data-action="start-dictation"[^>]*disabled aria-describedby="day-no-speech"/);
  assert.match(html, /data-action="start-listen"[^>]*disabled aria-describedby="day-no-speech"/);
  assert.match(html, /id="hide-meanings"/);
  const noExample = render(`renderDay(pkg,0,{words:[['Bespoke','맞춤형의','형']],label:'Day 01'})`);
  assert.match(noExample, /data-action="start-cloze"[^>]*disabled aria-describedby="day-no-cloze"/);
  const speechOn = studyContext(true)(`renderDay(pkg,1,{words:[bottle],label:'Day 02'})`);
  assert.doesNotMatch(speechOn, /data-action="start-(?:listen|dictation)"[^>]*disabled/);
});

test('Card ratings are available before and after reveal; only the revealed card contains definitions', () => {
  const run = studyContext();
  const front = run('renderCards()');
  assert.match(front, /aria-expanded="false" aria-controls="card-revealed"/);
  assert.match(front, /id="card-revealed" hidden><\/div>/);
  assert.doesNotMatch(front, /병에 담다|다른 뜻|drink a bottle/);
  const back = run('session.revealed = true; renderCards()');
  assert.match(back, /aria-expanded="true" aria-controls="card-revealed"/);
  assert.match(back, /id="card-revealed"><div class="word-meaning"[^>]*>/);
  assert.match(back, /병에 담다/);
  assert.match(back, /<span class="word-meaning-text" lang="ko">병<\/span>/);
  assert.doesNotMatch(back.split('</button>')[0], /word-meaning|data-action="speak"/);
  for (const html of [front, back]) {
    assert.equal((html.match(/class="study-actions card-rating-dock"/g) || []).length, 1);
    assert.equal((html.match(/data-action="card-answer"/g) || []).length, 3);
  }
  const review = run('session.review = true; renderCards()');
  assert.match(review, /잊었어요/);
  assert.match(review, /기억나요/);
  assert.match(review, /헷갈려요/);
});
