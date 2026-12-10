'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const Core = require('../core.js');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const pkg = id => JSON.parse(read('packages/' + id + '.json'));
const hits = (html, pattern) => [...html.matchAll(pattern)].length;
function ui(packages) {
  const context = vm.createContext({bookCore:Core, books:packages, document:{querySelector:()=>null}, window:{},
    speechSynthesis: {}, SpeechSynthesisUtterance: function () {}});
  const run = js => vm.runInContext(js, context);
  ['js/english-details-data.js','js/german-lexicon.js','js/lexical-details.js','js/word-relations.js','js/shared.js','js/study.js']
    .forEach(file => run(read(file)));
  run("Core=bookCore;builtins=books;state=Core.defaultState();const pick=(id,head)=>findPackage(id).words.find(w=>w[0]===head)");
  return run;
}
test('Day word display presents TOEIC bottle meanings as text and puts only examples in expandable UI', () => {
  const run = ui([pkg('toeic')]);
  const html = run(`wordHTML(pick('toeic','bottle'),false,false,'toeic')`);
  const main = html.slice(0, html.indexOf('<details'));
  assert.match(main, /class="pos-badge" aria-label="품사 동사">동사<\/span><span class="word-meaning-text" lang="ko">병에 담다/);
  assert.match(main, /class="pos-badge" aria-label="품사 명사">명사<\/span><span class="word-meaning-text" lang="ko">병</);
  assert.doesNotMatch(html, /class="sense-meaning"|class="pos-badge"[^>]*>병/);
  assert.match(html, /<details class="meaning-examples"><summary>예문 보기<\/summary>/);
  assert.match(html, /<div class="meaning-example">/);
  const hidden = run(`wordHTML(pick('toeic','bottle'),true,false,'toeic')`);
  assert.match(hidden, /^<div class="word-title">.*<div class="word-meaning" data-meaning hidden>/);
  assert.doesNotMatch(hidden.slice(0, hidden.indexOf('data-meaning hidden')), /병|품사/);
  const plain = run(`wordMeaningHTML(pick('toeic','bottle'),'toeic',false,false,{showSenses:false})`);
  assert.doesNotMatch(plain, /명사|<details/);
});

test('phrasing-only mode is safe inside an interactive parent and highlights only matching gloss text', () => {
  const run = ui([pkg('toeic')]);
  const html = run(`wordMeaningHTML(pick('toeic','bottle'),'toeic',false,true,{inline:true, withExamples:true, senseExamples:true, highlight:'병'})`);
  assert.match(html, /^<span class="word-meaning"/);
  assert.doesNotMatch(html, /<button|<details|<div|<p\b/);
  assert.equal(hits(html,/<mark class="meaning-match">병<\/mark>/g),1);
  const imported = run(`wordMeaningHTML(['x','<b>욕심</b>','명/동'],'unknown',false,false,{highlight:'<b>욕심</b>'})`);
  assert.match(imported, /품사 명사 \/ 동사/);
  assert.match(imported, /<mark class="meaning-match">&lt;b&gt;욕심&lt;\/b&gt;<\/mark>/);
});

test('German Day rendering shows one shared gender and each plural once, not plural forms as confusables', () => {
  const run = ui([pkg('german-a1'),pkg('german-c2')]);
  const html = run(`wordHTML(pick('german-a1','die Bank'),false,false,'german-a1')`);
  assert.equal(hits(html,/die · 여성/g),1);
  assert.equal(hits(html,/Banken/g),1);
  assert.equal(hits(html,/Bänke/g),1);
  assert.match(html, /은행<\/b> · 복수: Banken/);
  assert.match(html, /벤치<\/b> · 복수: Bänke/);
  assert.doesNotMatch(html, /혼동 주의|관련 단어/);
  const m = run(`wordHTML(pick('german-c2','die Mutter'),false,false,'german-c2')`);
  assert.equal(hits(m,/Mütter/g),1);
  assert.equal(hits(m,/Muttern/g),1);
  const dir = run(`wordHTML(pick('german-c2','der Leiter'),false,false,'german-c2')`);
  assert.match(dir, /남성/);
  assert.match(dir, /혼동 주의[^]+>die Leiter</);
  const nach = run(`wordGrammarHTML(pick('german-c2','sich sehnen'),'german-c2')`);
  assert.match(nach, /nach \+ 3격/);
  assert.doesNotMatch(nach, /nach \+ 여격/);
  const betreten = run(`wordGrammarHTML(pick('german-c2','betreten'),'german-c2')`);
  assert.match(betreten,/전치사 없이 목적격 목적어를 씁니다/);
  assert.match(betreten,/비분리 동사/);
});
test('German family dedup retains new and old lexemes and two Band contrasts keep their notes', () => {
  const run = ui([pkg('german-c2')]);
  const f = run(`wordHTML(pick('german-c2','fahren'),false,false,'german-c2')`);
  assert.equal(hits(f,/die Fahrt(?![a-z])/g),1);
  assert.equal(hits(f,/der Fahrer(?![a-z])/g),1);
  assert.equal(hits(f,/die Fahrerin(?![a-z])/g),1);
  const b = run(`wordRelHTML(pick('german-c2','die Band'),'german-c2')`);
  assert.equal(hits(b,/reviewed-relation-sense/g),1);
  assert.match(b,/der Band<[^]+전집 중 한 권/);
  assert.match(b,/das Band<[^]+리본·띠/);
  run(`findPackage("german-c2").wordInfo["die Bank"].usage="은행과 벤치는 전치사구와 같이 학습";`);
  assert.match(run(`wordGrammarHTML(pick('german-c2','die Bank'),'german-c2')`),/은행과 벤치는 전치사구와 같이 학습/);
});
