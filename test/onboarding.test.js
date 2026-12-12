'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../core');

const books = [
  {id:'en', name:'English', words:[['dog','개']]},
  {id:'de', languageName:'독일어', lang:'de-DE', name:'Deutsch & mehr', words:[['Hund','개']]}
];
const source = ['shared','study','settings','search','exam'].map(name =>
  fs.readFileSync(require.resolve('../js/' + name), 'utf8')).join('\n');

function home(saved = new Map()) {
  const listeners = {};
  const element = {addEventListener(){},focus(){}};
  const storage = {getItem:k=>saved.get(k) ?? null, setItem:(k,v)=>saved.set(k,v), removeItem:k=>saved.delete(k)};
  const context = {window:{addEventListener(){}}, location:{hash:'#/home'}, navigator:{onLine:true},
    addEventListener(type,fn){(listeners[type] ||= []).push(fn);},
    document:{querySelector:()=>element, getElementById:()=>element,
      addEventListener(type,fn){(listeners[type] ||= []).push(fn);}},
    setTimeout(){},clearTimeout(){},render(){}, books, storageIO:storage, core:Core, mockState:{attempts:[],progress:{}},
    LearningBank:require('../js/learning-bank')({storage:()=>storage})};
  const run = code => vm.runInContext(code,context);
  vm.createContext(context);
  run(source + `
    Core = core; storage = storageIO; builtins = books;
    learningStorage = openLearningStore(storage);
    preferenceStorage = {
      getItem:k=>storage.getItem(k.replace(LEGACY_LEARNING_KEY,PREFERENCE_KEY)),
      setItem:(k,v)=>storage.setItem(k.replace(LEGACY_LEARNING_KEY,PREFERENCE_KEY),v)
    };
    state = loadSavedState({restoreSelection:true});
  `);
  const elements = {language:{name:'language',value:'독일어'},book:{value:'de'},goal:{value:'30'}};
  const form = {id:'study-welcome',elements};
  elements.language.form = form;
  const submit = value => listeners.submit.forEach(fn=>fn({target:form,submitter:{value},preventDefault(){}}));
  return {run, context, elements, submit, saved, storage,
    notifySelection:()=>listeners.storage.forEach(fn=>fn({storageArea:storage,key:'vocab-master-preferences-v1'})),
    change:()=>listeners.change.forEach(fn=>fn({target:elements.language})),
    html:()=>run('renderHome()')};
}

test('first visit filters books, saves language, book and goal, and opens the first Day', () => {
  const h = home();
  assert.match(h.html(), /^<form class="study-welcome"/);
  h.change();
  assert.match(h.elements.book.innerHTML,/Deutsch &amp; mehr/);
  assert.doesNotMatch(h.elements.book.innerHTML,/English/);
  h.submit('start');
  assert.equal(h.context.location.hash,'#/day/de/0');
  const reopened = home(h.saved);
  assert.equal(reopened.run('selectedPackage'),'de');
  assert.equal(reopened.run('selectedByLanguage["독일어"]'),'de');
  assert.equal(reopened.run('state.daily.goal'),30);
  assert.doesNotMatch(reopened.html(),/study-welcome/);
  assert.doesNotMatch(reopened.html(),/하루 20단어/);
});

test('later keeps the initial selection and dismisses the card across reloads', () => {
  const h = home();
  h.html();
  h.submit('later');
  assert.equal(h.context.location.hash,'#/home');
  const reopened = home(h.saved);
  assert.doesNotMatch(reopened.html(),/study-welcome/);
  assert.equal(reopened.run('state.daily.goal'),Core.defaultState().daily.goal);
  assert.equal(reopened.run('selectedPackage'),'en');
});

test('a second open tab drops its welcome card when the first skips setup', () => {
  const a = home(), b = home(a.saved);
  a.html();
  assert.match(b.html(), /study-welcome/);
  let removed = false;
  b.context.document.getElementById = id => id === 'study-welcome' && {remove(){removed=true;}};
  b.notifySelection();
  assert.equal(removed,false);
  a.submit('later');
  b.notifySelection();
  assert.equal(removed,true);
  assert.doesNotMatch(b.html(), /study-welcome/);
});

test('invalid goal and a failed preference write do not finish setup', () => {
  const h = home();
  h.html();
  for (const invalid of ['0','1.5','201']) {
    h.elements.goal.value = invalid;
    h.submit('start');
    assert.match(h.html(),/study-welcome/);
  }
  h.elements.goal.value = '30';
  h.run("preferenceStorage.setItem=()=>{throw Error('quota')}");
  h.submit('start');
  assert.equal(h.run('selectedPackage'),'en');
  assert.equal(h.run('state.daily.goal'),20);
  assert.equal(h.context.location.hash,'#/home');
  assert.match(home(h.saved).html(),/study-welcome/);
});

test('previous activity, active drafts and saved items each suppress onboarding', () => {
  const h = home();
  for (const field of ['known','wrong','confused','stars','progress','activity','review','clozeUnknown','cardDrafts','germanLegacy','custom']) {
    h.run(`state=Core.defaultState();state.${field}=` + (field==='custom'?'[books[0]]':'{saved:true}'));
    assert.equal(h.run('shouldOfferStart()'),false,field);
  }
  h.run('state=Core.defaultState();examState.answers.q={}');
  assert.equal(h.run('shouldOfferStart()'),false);
  h.run('examState.answers={};mockState.progress[1]={}');
  assert.equal(h.run('shouldOfferStart()'),false);
  h.run('mockState.progress={};mockState.attempts.push({})');
  assert.equal(h.run('shouldOfferStart()'),false);
  h.run('mockState.attempts=[]');
  const bank = h.context.LearningBank, extra = bank.exportBackup();
  extra.banks.grammar.answers['gr-topic-001'] = {attempts:1,lastCorrect:true};
  bank.replaceBackup(extra);
  assert.equal(h.run('shouldOfferStart()'),false);
});

test('a pending sign-in and a freshly merged cloud record both prevent onboarding', () => {
  const h = home();
  h.saved.set('vocab-master-cloud-signed-in','1');
  assert.doesNotMatch(h.html(),/study-welcome/);
  h.saved.delete('vocab-master-cloud-signed-in');
  h.run('accountStatus.busy=true');
  assert.doesNotMatch(h.html(),/study-welcome/);
  h.run('accountStatus.busy=false;state=Core.defaultState();state.activity[Core.localDay()]={learned:1}');
  assert.doesNotMatch(h.html(),/study-welcome/);
  h.submit('start');
  assert.equal(h.context.location.hash,'#/home');
});

test('saved lists use the starred title and explain the two removal rules', () => {
  const h = home();
  h.run("Core.toggleStar(state,'en',books[0].words[0])");
  assert.match(h.run('renderStarred()'), /<h1>별표 단어<\/h1>/);
  assert.match(h.html(),/별표 단어/);
  h.run("Core.recordAnswer(state,'en',books[0].words[0],false);Core.recordConfused(state,'en',books[0].words[0])");
  assert.match(h.run('renderWrong()'),/2번 연속 맞히면 오답노트에서 빠져요/);
  assert.match(h.run('renderConfused()'),/2번 연속 맞히거나 일반 카드에서 ‘알아요’/);
  const sidebar = fs.readFileSync(require.resolve('../index.html'),'utf8');
  assert.match(sidebar,/data-tab="starred".*별표 단어/);
  const app = fs.readFileSync(require.resolve('../app.js'),'utf8');
  assert.doesNotMatch(app,/내 단어장/);
  assert.match(app,/별표 단어에 담았어요/);
});
