'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../core.js');

test('search folds case, umlauts, sharp s and German articles without changing English articles', () => {
  assert.equal(Core.normalizeSearch('  DER HÄUSER Straße  ', true), 'hauser strasse');
  assert.equal(Core.normalizeSearch('die casting', false), 'die casting');
  const words = Array.from({length:21}, (_, i) => [`word${i}`, '뜻', '', 'A contract example.', '계약 예문']);
  words[20] = ['die Häuser', '집들', '명사', 'Die Häuser sind groß.', '집들이 크다.', [['거처', 'Ein Zuhause.', '사는 곳']]];
  const books = [{id:'de', name:'독일어', lang:'de-DE', words}, {id:'custom', name:'가져온 단어장', words:[['Acquire', '취득', '', 'Sign this AGREEMENT.']]}];
  assert.equal(Core.searchWords(books, 'DER HAUSER')[0].day, 1);
  assert.equal(Core.searchWords(books, 'HÄUSER')[0].word[0], 'die Häuser');
  assert.equal(Core.searchWords(books, '거처')[0].pkgId, 'de');
  assert.equal(Core.searchWords(books, 'agreement')[0].pkgName, '가져온 단어장');
  assert.equal(Core.searchWords([{id:'custom-de', name:'가져온 독일어', words:[['Baum','나무']]}], 'der Baum')[0].pkgId, 'custom-de');
  assert.equal(Core.searchWords(books, '계약').length, 20);
  assert.deepEqual(Core.searchWords(books, '  '), []);
});

test('search preserves Hangul syllables and follows replacement or extended word lists', () => {
  const book = {id:'custom-1', name:'뜻 검색', words:[['each','각자'], ['go','가다']]};
  assert.deepEqual(Core.searchWords([book], '가').map(r => r.word[0]), ['go']);
  book.words.push(['price', '가격']);
  assert.deepEqual(Core.searchWords([book], '가').map(r => r.word[0]), ['go', 'price']);
  book.words = [['contract', '계약']];
  assert.equal(Core.searchWords([book], '계약')[0].word[0], 'contract');
  assert.deepEqual(Core.searchWords([book], '가'), []);
});

test('statistics count valid Days and existing known words, unique practice questions and latest test attempts', () => {
  const state = Core.defaultState();
  state.progress = {'book:0':{studied:true}, 'book:1':{best:100}, 'book:t0':{studied:true}, 'book:99':{studied:true}};
  state.known = {'book:w0':true, 'book:removed':true, 'other:w0':true};
  state.wrong = {a:{}, b:{}};
  const books = [{id:'book', name:'Book', words:Array.from({length:21}, (_, i) => ['w' + i, '뜻'])}, {id:'unloaded', name:'미저장'}];
  const exam = {answers:{'p3-001-1':{correct:true, tries:3}, 'p3-001-2':{correct:false}, 'p5-001':{correct:true}}};
  const mock = {attempts:[{test:2, at:10, lc:50, rc:60}, {test:1, at:15, lc:80, rc:90}, {test:2, at:20, lc:40, rc:30}]};
  const stats = Core.learningStats(state, books, exam, mock);
  assert.deepEqual(stats.books[0], {id:'book', name:'Book', studiedDays:1, totalDays:2, known:1});
  assert.equal(stats.books[1].known, null);
  assert.equal(stats.wrong, 2);
  assert.deepEqual(stats.parts[2], {part:3, solved:2, correct:1, accuracy:50});
  assert.equal(stats.parts[0].accuracy, null);
  assert.deepEqual(stats.scores.map(s => s.test), [1, 2]);
  assert.equal(stats.scores[1].lc, Core.mockScore(40));
  assert.equal(stats.scores[1].total, Core.mockScore(40) + Core.mockScore(30));
  assert.deepEqual(Core.learningStats(Core.defaultState(), [], {}, {}).scores, []);
});

test('dictation uses the spoken first spelling and existing cloze keyboard rules', () => {
  assert.equal(Core.dictationAnswer(['ihr / Ihr', '그들의']), 'ihr');
  assert.equal(Core.spokenText('Deutsch / deutsch'), 'Deutsch');
  assert.equal(Core.spokenText('entweder ... oder'), 'entweder ... oder');
  assert.ok(Core.clozeCorrect('GROESSE', Core.dictationAnswer(['Größe', '크기']), true));
  assert.ok(Core.clozeCorrect('  ACQUIRE  ', 'acquire', false));
  assert.ok(!Core.clozeCorrect('gross', 'Größe', true));
});

test('offline discovery reads cached books and never fetches uncached books', async () => {
  let network = 0;
  const context = {navigator:{onLine:false}, window:{caches:true, addEventListener(){}}, location:{href:'https://example.test/', hash:'#/home'}, URL,
    builtins:[{id:'cached', file:'cached.json'}, {id:'absent', file:'absent.json'}], Core,
    packageReady:pkg => Array.isArray(pkg.words), validPackage:pkg => pkg.id === 'cached',
    loadPackages(){ network++; }, caches:{async match(url){ return url.endsWith('/cached.json') ? {ok:true, json:async () => ({id:'cached', words:[['hello','안녕']]})} : undefined; }},
    main:{addEventListener(){}}, render(){}
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(require.resolve('../js/search.js'), 'utf8'), context);
  await vm.runInContext('discoverWordbooks()', context);
  assert.equal(network, 0);
  assert.equal(context.builtins[0].words[0][0], 'hello');
  assert.equal(context.builtins[1].words, undefined);
});

test('speak selects a German voice and missing-German warning is shown only once', () => {
  const spoken = [], notices = [];
  const voices = [{lang:'en-US'}, {lang:'de-DE'}];
  const context = {window:{speechSynthesis:{cancel(){}, getVoices:() => voices, speak:u => spoken.push(u)}, SpeechSynthesisUtterance:function(text){this.text=text;}},
    document:{querySelector(){return {};}}, SpeechSynthesisUtterance:function(text){this.text=text;}, Core, setTimeout(){}, clearTimeout(){}};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(require.resolve('../js/shared.js'), 'utf8') + '\nCore = window.Core; toast = msg => notices.push(msg);', Object.assign(context, {notices}));
  // shared.js binds its own Core variable, as init() does in the app.
  context.window.Core = Core;
  vm.runInContext('Core = window.Core; speak("Deutsch / deutsch", "de-DE");', context);
  assert.equal(spoken[0].text, 'Deutsch');
  assert.equal(spoken[0].voice.lang, 'de-DE');
  voices.splice(1);
  vm.runInContext('speak("Hallo", "de-DE"); speak("Haus", "de-DE");', context);
  assert.equal(notices.length, 1);
});

function screenHarness() {
  const handlers = {}, windowHandlers = {}, documentHandlers = {};
  let selected = '', focused = '', cancellations = 0;
  const spoken = [];
  const element = {innerHTML:'', textContent:'', addEventListener(type, fn){ (handlers[type] ||= []).push(fn); }, setAttribute(){},
    querySelector(selector){
      for (const candidate of selector.split(',').map(s => s.trim())) {
        const id = /^#([\w-]+)$/.exec(candidate), action = /^\[data-action="([\w-]+)"\]$/.exec(candidate);
        if (id && !element.innerHTML.includes(`id="${id[1]}"`)) continue;
        if (action && !element.innerHTML.includes(`data-action="${action[1]}"`)) continue;
        selected = candidate; return element;
      }
      return null;
    },
    querySelectorAll(selector){return selector === '.search-result'
      ? Array.from(element.innerHTML.matchAll(/class="search-result"/g), (_, i) => ({focus(){focused = `search-result:${i}`;}})) : [];},
    focus(){focused = selected;}};
  const saved = new Map();
  const memory = {getItem:k => saved.get(k) ?? null, setItem:(k,v) => saved.set(k, v), removeItem:k => saved.delete(k)};
  const Utterance = function(text){this.text = text;};
  const context = {window:{Core, addEventListener(type, fn){(windowHandlers[type] ||= []).push(fn);},
      speechSynthesis:{cancel(){cancellations++;}, getVoices:() => [{lang:'de-DE'}], speak(u){spoken.push(u);}}, SpeechSynthesisUtterance:Utterance},
    SpeechSynthesisUtterance:Utterance,
    document:{baseURI:'https://example.test/vocab-master/',querySelector:() => element, querySelectorAll:() => [], documentElement:{dataset:{}},
      addEventListener(type, fn){(documentHandlers[type] ||= []).push(fn);}}, location:{hash:'#/home'},
    navigator:{onLine:true}, history:{}, setTimeout(){}, clearTimeout(){}, confirm:() => true, URL};
  context.window.location = context.location;
  vm.createContext(context);
  const scripts = fs.readFileSync(require.resolve('../index.html'), 'utf8').matchAll(/<script src="\.\/([^\"]+)"/g);
  for (const [, file] of scripts) {
    if (file === 'core.js' || file === 'js/install.js') continue;
    let source = fs.readFileSync(require.resolve('../' + file), 'utf8');
    if (file === 'app.js') source = source.replace('  init();', `globalThis.screens = {
      setup() {Core=window.Core; state=Core.defaultState(); state.settings={}; storage=globalThis.memory; preferenceStorage=storage;
        builtins=[{id:'de', name:'독일어', lang:'de-DE', words:[['Größe','크기']]}]; ready=true; discoveryFinished=true;},
      route(hash) {location.hash=hash; render(); return main.innerHTML;},
      input(text) {session.input=text;}, getState() {return state;},
      dictationDiff,
      books(value) {builtins=value;},
      mock() {mockState={attempts:[{test:1,at:1,answers:{},lc:80,rc:70}],progress:{}};},
      restore(value) {return restoreBackup({text:async () => JSON.stringify(value)});},
      search(text, scope='de') {searchQuery=text; searchScope=scope; return searchResultsHTML();}
    };`);
    vm.runInContext(source, context, {filename:file});
  }
  context.memory = memory;
  context.window.localStorage = memory;
  // This VM has no IndexedDB. Supply the committed snapshot boundary used by restore.
  context.snapshotRequest = async operation => operation({add(copy){context.snapshot=copy;return {result:1};}},[])?.result;
  context.screens.setup();
  return {ui:context.screens, element, saved, get snapshot(){return context.snapshot;}, submit(){for(const fn of handlers.submit) fn({target:{id:'dictation-form'}, preventDefault(){}});},
    changeScope(value) {
      for (const fn of handlers.change) fn({target:{id:'search-scope', value, dataset:{}, matches:()=>false}});
    },
    toggleStar(pkg, word) {
      const attrs = {};
      const button = {dataset:{action:'star',pkg,word}, setAttribute(key,value){attrs[key]=String(value);}};
      for (const fn of handlers.click) fn({target:{closest:selector=>selector==='button[data-action]' ? button : null}});
      return attrs;
    },
    click(action,rate){const button = {dataset:{action,rate}, disabled:false}; for(const fn of handlers.click) fn({target:{closest(selector){
      const specific = /data-action="([\w-]+)"/.exec(selector); return !specific || specific[1] === action ? button : null;
    }}});},
    hide(){context.document.hidden=true; for(const fn of documentHandlers.visibilitychange || []) fn();},
    pagehide(){for(const fn of windowHandlers.pagehide || []) fn();},
    focus:() => focused, cancellations:() => cancellations, spoken};
}

test('word results use the shared star action outside the Day link and keep the search intact', () => {
  const h = screenHarness();
  h.ui.books([{id:'de',name:'Deutsch',lang:'de-DE',words:[
    ['Haus','집','명'], ['neu','새로운','형','Das Haus ist neu.','집이 새롭다.']
  ]}]);
  h.ui.search('Haus');
  const html = h.ui.route('#/search');
  assert.match(html, /id="word-search"[^>]*value="Haus"/);
  assert.match(html, /<\/a><button [^>]*data-action="star" data-pkg="de" data-word="Haus" aria-pressed="false"/);
  assert.match(html, /data-result-key="ex/);
  assert.equal(html.match(/data-action="star"/g).length, 1);
  for (const pressed of [true,false]) {
    const attrs = h.toggleStar('de','Haus');
    assert.equal(attrs['aria-pressed'], String(pressed));
    assert.equal(!!JSON.parse(h.saved.get('vocab-master-v1')).stars['de:Haus'], pressed);
    assert.equal(h.element.innerHTML, html);
    assert.match(h.ui.search('Haus'), new RegExp('data-word="Haus" aria-pressed="'+pressed+'"'));
  }
});

test('a single search selector remembers language across routes and keeps the all-books option', () => {
  const h = screenHarness();
  h.ui.books([{id:'de',name:'Deutsch',lang:'de-DE',words:[['Haus','집']]},
    {id:'en',name:'English',words:[['house','집']]}]);
  h.ui.search('집','en');
  const html = h.ui.route('#/search');
  assert.equal(html.match(/<select /g).length, 1);
  assert.doesNotMatch(html, /data-search-scope|id="search-scope"[^>]*hidden/);
  h.changeScope('de');
  assert.equal(h.focus(), '#search-scope');
  h.ui.route('#/home');
  const restored = h.ui.route('#/search');
  assert.match(restored, /value="de" selected/);
  assert.match(restored, /#\/day\/de\//);
  assert.doesNotMatch(restored, /#\/day\/en\//);
  h.changeScope('books');
  assert.match(h.element.innerHTML, /#\/day\/en\//);
  assert.match(h.element.innerHTML, /#\/day\/de\//);
  assert.match(h.element.innerHTML, /disabled>사전 조회/);
});

test('a sole available language is applied even when the last search used another language', () => {
  const h = screenHarness();
  h.ui.search('Größe', 'en');
  const html = h.ui.route('#/search');
  assert.match(html, /id="search-scope"[^>]*hidden/);
  assert.match(html, /value="de" selected/);
  assert.match(html, /#\/day\/de\//);
});

test('real routes render search, empty statistics and a populated SVG trend', () => {
  const {ui} = screenHarness();
  // Search lives in the header; the home row only adds the statistics link.
  assert.match(ui.route('#/home'), /href="#\/stats"[^>]*>학습 통계/);
  assert.match(ui.route('#/search'), /id="word-search"/);
  assert.match(ui.search('grosse'), /#\/day\/de\/0/);
  assert.match(ui.route('#/stats'), /아직 모의고사 기록이 없어요/);
  ui.mock();
  const html = ui.route('#/stats');
  assert.match(html, /<svg class="stats-chart"/);
  assert.match(html, /<polyline/);
  assert.match(html, /<table class="stats-table"/);
});

test('dictation hides answers until graded, persists one miss, supports retry and keeps quiz best unchanged', () => {
  const h = screenHarness();
  assert.match(h.ui.route('#/day/de/0'), /data-action="start-dictation"/);
  assert.doesNotMatch(h.ui.route('#/dictation/de/0'), /Größe|크기/);
  h.ui.input('wrong'); h.submit(); h.submit();
  assert.equal(h.ui.getState().wrong['de:Größe'].miss, 1);
  assert.match(h.element.innerHTML, /Größe[\s\S]*크기/);
  assert.ok(h.saved.get('vocab-master-v1').includes('Größe'));
  assert.deepEqual(Object.keys(h.ui.getState().progress), []);
  h.click('dictation-next');
  assert.match(h.element.innerHTML, /받아쓰기 결과/);
  h.click('dictation-retry');
  h.ui.input('GROESSE'); h.submit();
  assert.equal(h.ui.getState().wrong['de:Größe'].streak, 1);
  assert.match(h.element.innerHTML, /정답이에요/);
});

test('dictation autoplays once per question or retry, respecting autoSpeak and the selected rate', () => {
  const h = screenHarness();
  h.ui.books([{id:'de', lang:'de-DE', name:'독일어', words:[['Größe','크기'],['Haus','집']]}]);
  h.ui.getState().settings.autoSpeak = true;
  const route = '#/dictation/de/0';
  h.ui.route(route);
  h.ui.route(route);
  h.click('dictation-hint');
  h.submit();
  assert.equal(h.spoken.length,1);
  assert.equal(h.spoken[0].lang,'de-DE');
  assert.equal(h.spoken[0].rate,.85);
  h.click('dictation-rate','0.7');
  h.click('dictation-play');
  assert.equal(h.spoken[1].rate,.7);
  h.click('dictation-skip');
  h.click('dictation-next');
  assert.equal(h.spoken[2].rate,.7);
  assert.notEqual(h.spoken[2].text,h.spoken[0].text);
  h.click('dictation-skip');
  h.click('dictation-next');
  assert.equal(h.spoken.length,3);
  h.click('dictation-retry');
  assert.equal(h.spoken.length,4);
  assert.doesNotMatch(h.element.innerHTML,/첫 글자/);
});

test('manual dictation remembers a device speed, rejects invalid rates and leaves listening alone', () => {
  const h=screenHarness();
  h.saved.set('vocab-master-listen','unchanged');
  h.saved.set('vocab-master-dictation-rate','2');
  h.ui.route('#/dictation/de/0');
  assert.equal(h.spoken.length,0);
  h.click('dictation-play');
  assert.equal(h.spoken[0].rate,.85);
  h.click('dictation-rate','1');
  h.click('dictation-rate','1.2');
  h.ui.route('#/dictation/de/00');
  assert.equal(h.spoken.length,1);
  assert.match(h.element.innerHTML,/data-rate="1" aria-pressed="true">1.0배/);
  h.click('dictation-play');
  assert.equal(h.spoken[1].rate,1);
  assert.equal(h.saved.get('vocab-master-listen'),'unchanged');
});

test('a hint keeps typed input, reveals only the initial and marks even a correct result', () => {
  const h=screenHarness();
  h.ui.route('#/dictation/de/0');
  h.ui.input('gr');
  h.click('dictation-hint');
  h.click('dictation-hint');
  assert.match(h.element.innerHTML,/첫 글자 .*?>G<\/strong>/);
  assert.match(h.element.innerHTML,/value="gr"/);
  assert.doesNotMatch(h.element.innerHTML,/Größe|크기/);
  h.ui.input('groesse');
  h.submit();
  h.click('dictation-next');
  assert.match(h.element.innerHTML,/힌트를 쓴 문제 · 1개[\s\S]*1번[\s\S]*Größe[\s\S]*정답/);
  assert.match(h.element.innerHTML,/1문제 중 1개 정답/);
});

test('skip discards typed text, grades once, reveals the answer and waits for Next', () => {
  const h=screenHarness();
  h.ui.route('#/dictation/de/0');
  h.submit();
  assert.match(h.element.innerHTML,/답을 입력해 주세요/);
  h.ui.input('Größe');
  h.click('dictation-hint');
  h.click('dictation-skip');
  h.click('dictation-skip');
  h.submit();
  assert.match(h.element.innerHTML,/입력 없음[\s\S]*Größe[\s\S]*크기/);
  assert.equal(h.ui.getState().wrong['de:Größe'].miss,1);
  assert.equal(h.focus(),'[data-action="dictation-next"]');
  h.click('dictation-next');
  assert.match(h.element.innerHTML,/힌트를 쓴 문제 · 1개[\s\S]*Größe[\s\S]*오답/);
  h.click('dictation-retry');
  h.ui.input('groesse');
  h.submit();
  h.click('dictation-next');
  assert.doesNotMatch(h.element.innerHTML,/힌트를 쓴 문제/);
  assert.equal(h.ui.getState().wrong['de:Größe'].streak,1);
});

test('spelling feedback aligns omissions, insertions and replacements and escapes typed HTML', () => {
  const h=screenHarness();
  const diff = (a,b,german=false) => JSON.parse(JSON.stringify(h.ui.dictationDiff(a,b,german)));
  assert.deepEqual(diff('cat','cart').filter(pair=>pair[2]),[[null,'r',true]]);
  assert.deepEqual(diff('cart','cat').filter(pair=>pair[2]),[['r',null,true]]);
  assert.deepEqual(diff('GROESSX','Größe',true).filter(pair=>pair[2]),[['X','e',true]]);
  assert.deepEqual(diff('Müller','Mueller',true).filter(pair=>pair[2]),[]);
  assert.deepEqual(diff('a b','ab',true).filter(pair=>pair[2]),[[' ',null,true]]);
  h.ui.route('#/dictation/de/0');
  h.ui.input('groessx');
  h.submit();
  assert.match(h.element.innerHTML,/class="dictation-pair">ss<\/span><mark>x<\/mark>/);
  assert.match(h.element.innerHTML,/class="dictation-pair">ß<\/span><mark>e<\/mark>/);
  h.click('dictation-next');
  h.click('dictation-retry');
  h.ui.input('<img>');
  h.submit();
  assert.match(h.element.innerHTML,/내 답[\s\S]*<mark>&lt;<\/mark>[\s\S]*정답/);
  assert.doesNotMatch(h.element.innerHTML,/<img>/);
});

test('dictation stops its speech when the document is hidden or the page is left', () => {
  const h = screenHarness();
  h.ui.route('#/dictation/de/0'); h.click('dictation-play');
  assert.equal(h.spoken[0].text, 'Größe');
  const beforeHide = h.cancellations();
  h.hide();
  assert.ok(h.cancellations() > beforeHide);
  const beforeLeave = h.cancellations();
  h.pagehide();
  assert.ok(h.cancellations() > beforeLeave);
});

test('a perfect dictation session puts keyboard focus on its result', () => {
  const h = screenHarness();
  h.ui.route('#/dictation/de/0'); h.ui.input('GROESSE'); h.submit(); h.click('dictation-next');
  assert.match(h.element.innerHTML, /id="dictation-result"[^>]*tabindex="-1"/);
  assert.equal(h.focus(), '#dictation-result');
});

test('showing more search results focuses the first newly revealed word', () => {
  const h = screenHarness();
  h.ui.books([{id:'de', name:'독일어', lang:'de-DE', words:Array.from({length:201}, (_, i) => ['Haus'+i, '집'])}]);
  h.ui.search('haus'); h.ui.route('#/search'); h.click('search-more');
  assert.equal(h.focus(), 'search-result:100');
});

test('dictation records reload with the existing schema and legacy backups still feed statistics', async () => {
  const h = screenHarness();
  h.ui.route('#/dictation/de/0'); h.ui.input('wrong'); h.submit();
  const reloaded = Core.loadState({getItem:k => h.saved.get(k) ?? null, setItem(){}});
  assert.equal(reloaded.wrong['de:Größe'].miss, 1);
  assert.equal(Core.learningStats(reloaded, [], {}, {}).wrong, 1);
  h.ui.mock();
  const legacy = Core.defaultState();
  legacy.custom = [{id:'custom-1', name:'이전 단어장', words:Array.from({length:21}, (_, i) => ['old'+i, '이전 뜻'])}];
  legacy.known['custom-1:old0'] = true;
  legacy.progress['custom-1:0'] = {studied:true};
  await h.ui.restore(legacy);
  assert.equal(JSON.parse(h.snapshot.bytes['vocab-master-v1']).wrong['de:Größe'].miss,1);
  assert.equal(h.ui.getState().custom[0].name, '이전 단어장');
  const html = h.ui.route('#/stats');
  assert.match(html, /학습한 Day 1 \/ 2 · 아는 단어 1개/);
  assert.match(html, /<svg class="stats-chart"/); // Backups without mock records keep current attempts.
});

test('search lists a word shared by cumulative German books once, but keeps English books separate', () => {

  const german = id => ({id, name:id, lang:'de-DE', cefr:'A1', words:[['das Mädchen', '소녀', '명', '', '']]});
  const english = id => ({id, name:id, lang:'en-US', words:[['girl', '소녀', '명', '', '']]});
  const hits = Core.searchWords([german('a1'), german('a2'), english('e1'), english('e2')], '소녀');
  assert.deepEqual(hits.map(hit => hit.pkgId), ['a1', 'e1', 'e2']);
});
