'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const Core = require('../core');
require('../js/english-details-data');
globalThis.VocabGermanLexicon = require('../js/german-lexicon');
const Lexical = require('../js/lexical-details');
const books = ['a1','a2','b1','b2','c1','c2'].map(level => require(`../packages/german-${level}.json`));
const toeic = require('../packages/toeic.json');

function harness(builtins = []) {
  const escape = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ctx = vm.createContext({Core, escape, main:{addEventListener(){}}, navigator:{onLine:true}, window:{addEventListener(){}},
    URL, packageIndexPending:true, selectedPackage:"", packages:() => builtins, packageReady:p => Array.isArray(p.words), wordDetails:Lexical.lookup,
    additionalSenses:(word,id) => Lexical.senseRows(Lexical.lookup(word,id)),
    packageLang:id => id.startsWith('german-') ? 'de-DE' : 'en-US', confusedBadge:() => '', starButton:() => '',
    dayHash:(id,day) => `#/day/${encodeURIComponent(id)}/${day}`});
  const api = vm.runInContext(fs.readFileSync(require.resolve('../js/search'), 'utf8') + `
    ({results(query) { return Core.searchMatches(packages(), query, lexicalSearchDetails); },
      html(query, scope="en") {searchQuery=query; searchScope=scope; discoveryFinished=true; return searchResultsHTML(); },
      form(scope) {searchScope=scope; searchQuery=''; discoveryFinished=true; return renderSearch();},
      searchTargetIndex, searchDayHash})
  `, ctx);
  return api;
}

test('search links show the matching supplemental gloss and one readable POS label', () => {
  const html = harness([toeic]).html('병');
  const line = html.match(/<a class="search-result"[^>]+>\s*<span[^>]+><strong[^>]+>bottle<\/strong>[\s\S]*?<\/a>/)?.[0];
  assert.ok(line);
  assert.match(line, /class="search-pos">명사<\/span>/);
  assert.match(line, /<mark>병<\/mark>/);
  assert.doesNotMatch(line, /담다|<details|<button|다른 뜻|품사 미표기/);
  assert.equal((line.match(/class="search-pos"/g) || []).length, 1);
});

test('known plurals resolve to correct sense and only first cumulative German book', () => {
  const api = harness(books);
  for (const [query,pkg,head,sense,form = query] of [
    ['Banken','german-a1','die Bank','은행'], ['Bänke','german-a1','die Bank','벤치'],
    ['die Bänke','german-a1','die Bank','벤치','Bänke'], ['Räte','german-b1','der Rat','평의회'],
    ['Muttern','german-a1','die Mutter','금속 너트']
  ]) {
    const all = api.results(query), exact = all.filter(r => r.word[0] === head);
    assert.equal(exact.length, 1, query);
    assert.equal(all[0], exact[0]);
    const result = exact[0];
    assert.equal(result.pkgId, pkg);
    assert.equal(result.match.kind, 'plural');
    assert.equal(result.match.gloss, sense);
    assert.equal(result.match.field, form);
  }
  assert.equal(api.results('Ratschläge').some(r => r.word[0] === 'der Rat'), false);
  assert.match(api.html('Bänke','de'), /복수형.+<mark>Bänke<\/mark>[\s\S]+명사[\s\S]+벤치/);
});

test('only real German plural fields are indexed; no guessed endings, notes, or placeholder entities', () => {
  const de = {id:'german-fixture',name:'Test',lang:'de-DE',words:[
    ['der Zaus','예', '명'], ['das Tuch','천', '명'], ['raten','조언하다','동']
  ],wordInfo:{
    'der Zaus':{plural:['-en','—','Zaus(en)','<img src=x>'],pluralNote:'Falschplural'},
    'das Tuch':{plural:['Tücher']}, raten:{plural:['Falschraten']}
  }};
  const api = harness([de]);
  for (const q of ['Zausen','-en','—','Zaus(en)','<img src=x>','Falschplural','Falschraten']) assert.deepEqual(api.results(q), [], q);
  assert.equal(api.results('Tücher')[0].word[0], 'das Tuch');
  assert.ok(api.results('Tüch').every(result => result.match.kind !== 'plural'));
});

test('partial or duplicate headwords deep-link to exact slot including its original row identity', () => {
  const book = {...toeic, id:'custom-test', words:[
    ...Array.from({length:20}, (_,i) => [`filler${i}`,'채우기']),
    ['double','일반적인 두 배','명'], ['double','대역 배우','명']
  ]};
  const api = harness([book]), result = api.results('대역')[0], unit = Core.studyUnit(book, 1);
  assert.equal(result.index, 1);
  const url = api.searchDayHash(result), parts = url.slice(2).split('/');
  assert.match(url, /^#\/day\/custom-test\/1\/w\/1\/[a-z0-9]+$/);
  assert.equal(api.searchTargetIndex(parts, unit), 1);
  assert.equal(api.searchTargetIndex(parts, {...unit, words:unit.words.slice().reverse()}), -1);
  assert.equal(api.searchTargetIndex(parts, {words:[]}), -1);
  assert.equal(api.searchTargetIndex(parts.slice(0,5), unit), -1);
});

test('native additional examples remain searchable without inferring a POS and are escaped', () => {
  const sample = ['sample','일차','명','','',[['새로운 뜻','a <b>sample</b>','두 번째 예문']]];
  const api = harness([{id:'fixture',name:'Fixture',words:[sample]}]);
  const hit = api.results('<b>sample')[0];
  assert.equal(hit.match.gloss, '새로운 뜻');
  assert.equal(hit.match.pos, '');
  assert.equal(hit.match.kind, 'example');
  assert.doesNotMatch(api.html('<b>sample'), /<b>sample/);
  assert.match(api.html('<b>sample'), /<mark>&lt;b&gt;sample<\/mark>/);
});

test('a German-looking query does not discard English words from the untagged built-in English books', () => {
  const words = [['casting','주조'], ['die casting','압력 주조']];
  assert.deepEqual(harness([{id:'toeic',name:'Test',words}]).results('die casting').map(r => r.word[0]), ['die casting']);
});

test('language scope never mixes German into English wordbook results',()=>{
 const en={id:'toeic',lang:'en-US',name:'English',words:[['bank','은행']]};
 const de={id:'german-a1',lang:'de-DE',name:'Deutsch',words:[['die Bank','은행']]};
 const api=harness([en,de]);
 const form=api.form('de');
 assert.match(form,/<option value="en"\s*>영어<\/option>/);
 assert.match(form,/<option value="de" selected>독일어<\/option>/);
 assert.match(form,/<option value="books"\s*>학습 단어장만<\/option>/);
 assert.match(api.form('books'),/disabled>사전 조회/);
 assert.match(api.html('bank','de'),/학습 단어장 · 단어/);
 assert.match(api.html('bank','en'),/\/day\/toeic/);
 assert.doesNotMatch(api.html('bank','en'),/\/day\/german/);
 assert.match(api.html('bank','de'),/\/day\/german/);
 assert.doesNotMatch(api.html('bank','de'),/\/day\/toeic/);
 assert.match(api.html('bank','books'),/\/day\/german/);
 assert.match(api.html('bank','books'),/\/day\/toeic/);
});

test('a dictionary hit hides only an empty wordbook region, even when online lookup misses', async () => {
  const results = {}, panel = {};
  const fixtures = [
    {id:'german-fixture',name:'German',lang:'de-DE',words:[['das Haus','집','명']]},
    {id:'english-fixture',name:'English',lang:'en-US',words:[]}
  ];
  const ctx = vm.createContext({Core, packages:()=>fixtures, builtins:fixtures,
    packageReady:pkg=>Array.isArray(pkg.words), escape:String, selectedPackage:'',
    document:{activeElement:null}, window:{addEventListener(){}},
    location:{hash:'#/search'}, navigator:{onLine:true},
    main:{querySelector:id=>({'#search-results':results,'#public-dictionary-result':panel})[id],addEventListener(){}},
    PublicDictionary:{lookup:async()=>({status:'empty'})},
    GermanDictionary:{lookup:async q=>q==='ZZUnmatched' ? null : [{head:q,senses:[{ko:'발아',pos:'noun'}]}]},
    packageLang:()=> 'de-DE', confusedBadge:()=>'', starButton:()=>'', dayHash:()=> '#/day/german-fixture/0'});
  const api = vm.runInContext(fs.readFileSync(require.resolve('../js/search.js'),'utf8') +
    `;({set(q){searchScope='de'; searchQuery=q; discoveryFinished=true; clearDictionary(); updateSearchResults();},
        submitDictionary,updateSearchResults})`,ctx);
  api.set('Keim');
  assert.match(results.innerHTML,/role="status"/);
  await api.submitDictionary();
  assert.match(panel.innerHTML,/발아/);
  assert.equal(results.innerHTML.trim(),'');
  api.updateSearchResults();
  assert.equal(results.innerHTML.trim(),'');
  await api.submitDictionary(true);
  assert.match(panel.innerHTML,/발아/);
  assert.equal(results.innerHTML.trim(),'');
  api.set('ZZUnmatched');
  await api.submitDictionary();
  assert.doesNotMatch(panel.innerHTML,/dictionary-card/);
  assert.match(results.innerHTML,/role="status"/);
  api.set('Haus');
  await api.submitDictionary();
  assert.match(results.innerHTML,/class="search-result"/);
  assert.match(results.innerHTML,/집/);
});
