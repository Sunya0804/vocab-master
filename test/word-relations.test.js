'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const {lookup} = require('../js/word-relations.js');
const Core = require('../core.js');
const names = rows => rows.flatMap(row => row.terms.map(term => term.word));
const pkg = id => JSON.parse(read('packages/'+id+'.json'));
const entry = (id, en) => pkg(id).words.find(w=>w[0] === en);

test('real 수능/TOEIC entries distinguish result from sequence, and identify the family reference', () => {
  const success = lookup(entry('suneung','success'), 'en-US');
  assert.ok(names(success.synonyms).includes('achievement'));
  assert.ok(names(success.antonyms).includes('failure'));
  assert.deepEqual(success.forms.find(row => row.role === '기준형').term, {word:'succeed', pos:'동사', gloss:'성공하다'});
  assert.ok(success.forms.some(row => row.term.word === 'successful'));
  assert.ok(names(success.confusables).includes('successive'));
  assert.ok(success.confusables.find(row => row.terms.some(t=>t.word==='successive')).note.includes('연이은 승리'));
  assert.ok(!names(success.synonyms).includes('successive'));
  const successive = lookup(entry('toeic','successive'), 'en');
  assert.ok(names(successive.synonyms).includes('consecutive'));
  assert.ok(names(successive.confusables).includes('success'));
  assert.ok(successive.forms.some(row=>row.term.word==='succession'));
  assert.ok(!successive.forms.some(row=>row.term.word==='success'));
});

test('lookup is language-, POS- and sense-scoped for built-in or imported words', () => {
  assert.equal(lookup(['train','기차']), null);
  assert.equal(lookup(['success','성공','형']), null);
  assert.equal(lookup(['success','성공하지 못함','명']), null);
  assert.equal(lookup(['success','<img src=x>','명']), null);
  assert.equal(lookup(['success','성공','명'],'ko'), null);
  assert.equal(lookup(['success','성공','명'],'constructor'), null);
  assert.equal(lookup(['success','성공','명'],null), null);
  assert.equal(lookup(['unknown spell-alike', '성공']), null);
  assert.equal(lookup(null), null);
  assert.ok(lookup(['  Success  ','성공'],'en-US'));
  assert.ok(lookup(['adapt','적응하다; 개작하다','동사'],'en'));
  assert.ok(lookup(['train','훈련하다','동/명'],'en-GB'));
  assert.equal(lookup(['train','기차; 열차','명/동'],'en-GB'), null);
  const enEffect = lookup(['effect','효과','명'],'en');
  assert.ok(names(enEffect.confusables).includes('affect'));
});

test('German homographs keep articles and case; a comparison is not an invented antonym', () => {
  const sea = lookup(entry('german-c2','die See'),'de-DE');
  const lake = lookup(entry('german-c2','der See'),'de-DE');
  assert.ok(names(sea.synonyms).includes('das Meer'));
  assert.ok(names(sea.confusables).includes('der See'));
  assert.ok(!names(lake.synonyms).includes('das Meer'));
  assert.ok(!names(lake.antonyms).includes('die See'));
  assert.equal(lookup(['der See','바다','명'],'de'), null);
  assert.equal(lookup(['die see','바다','명'],'de'), null);
  assert.equal(lookup(['die See','바다','명'],'en'), null);
  const f = lookup(['die Prüfung'.normalize('NFD'),'시험','명'],'de-DE');
  assert.ok(f.forms.some(row=>row.term.word === 'prüfen'));
});

test('UI: concealed day details stay hidden, unrevealed cards leak nothing, revealed details are outside card button', () => {
  const index = read('index.html'), sw = read('sw.js');
  assert.ok(index.indexOf('./js/word-relations.js') > -1 && index.indexOf('./js/word-relations.js') < index.indexOf('./js/shared.js'));
  assert.ok(sw.includes('./js/word-relations.js'));
  const ctx = vm.createContext({document:{querySelector:()=>({})}, window:{}, BookCore:Core, word:entry('suneung','success')});
  const run = code => vm.runInContext(code, ctx);
  ['js/word-relations.js','js/shared.js','js/study.js'].forEach(file=>run(read(file)));
  run("Core=BookCore;state=Core.defaultState();selectedPackage='fixture';builtins=[{id:'fixture',name:'검증용',words:[word]}]");
  const d = run("wordHTML(word,true,false,'fixture')");
  assert.match(d, /<details class="word-relations" data-meaning hidden>/);
  assert.ok(d.includes('단어 관계 보기'));
  run("session={items:[{word,pkgId:'fixture'}],index:0,returnHash:'#/home',label:'시험',revealed:false}");
  assert.doesNotMatch(run('renderCards()'),/word-relations|successive|기준형|연이은 승리/);
  const revealed = run('session.revealed=true;renderCards()');
  assert.ok(revealed.includes('유의어') && revealed.includes('반의어') && revealed.includes('기본형·같은 계열') && revealed.includes('혼동 주의'));
  assert.ok(revealed.indexOf('class="word-relations"') > revealed.indexOf('</button>',revealed.indexOf('class="card-face"')));
  assert.equal(run("wordRelationsHTML(['new headword','무관한 단어'],'fixture')"), '');
  assert.match(run("wordHTML(['<x-word>', '<img src=x>'],false,false,'fixture')"),/&lt;img src=x&gt;/);
  assert.doesNotMatch(run("wordHTML(['<x-word>', '<img src=x>'],false,false,'fixture')"), /<img src=x>/);
});

test('all built-in matches have a useful relation, gloss, concrete target, and no self-links', () => {
  for (const {id} of JSON.parse(read('packages/index.json'))) {
    const p = pkg(id);
    let matched = 0;
    for (const w of p.words) {
      const rel = lookup(w,p.lang);
      if (!rel) continue;
      matched++;
      const targets = [...rel.forms.map(row=>row.term), ...['synonyms','antonyms','confusables'].flatMap(type=>rel[type].flatMap(row=>row.terms))];
      assert.ok(targets.length && targets.every(t=>t.word && t.pos && t.gloss && t.word!==rel.sense.word), w[0]);
      const syns = new Set(names(rel.synonyms));
      assert.ok(!names(rel.antonyms).some(t=>syns.has(t)), 'synonym/antonym conflict: '+w[0]);
    }
    assert.ok(matched >= 70, id+' needs meaningful coverage');
  }
});
