'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../core.js');

function screen(books, state = Core.defaultState(), records = new Map()) {
  const messages = [], observers = [], changes = [];
  const storage = {getItem:key => records.get(key) ?? null, setItem:(key,value) => records.set(key,value)};
  const ctx = vm.createContext({
    books, model:state, core:Core, storageIO:storage, messages,
    document:{
      querySelector:selector => selector === '#main' ? {getAttribute:() => ctx.busy} : selector,
      addEventListener(type, fn) { if (type === 'change') changes.push(fn); }
    },
    window:{addEventListener(){}}, location:{hash:'#/home'}, navigator:{},
    MutationObserver:class {
      constructor(callback) { this.callback = callback; }
      observe(target) { observers.push({target:target.getAttribute ? '#main' : target, callback:this.callback}); }
    },
    AppSounds:{complete(){ messages.push('sound'); }},
    discoverWordbooks(){}, discoveryFinished:true, discoveryNotice:text => text
  });
  for (const file of ['shared','study','stats']) {
    vm.runInContext(fs.readFileSync(require.resolve('../js/'+file+'.js'),'utf8'), ctx);
  }
  const run = code => vm.runInContext(code, ctx);
  run(`Core=core; state=model; storage=storageIO; builtins=books; ready=true;
    const examState={answers:{}}, mockState={attempts:[]};
    toast = text => messages.push(text);`);
  return {ctx, run, messages, records, changes, observers};
}

test('both languages show Day and known counts by book and by home level', () => {
  const en = require('../packages/toeic.json'), de = require('../packages/german-a2.json');
  for (const book of [en,de]) {
    const state = Core.defaultState();
    const levels = Core.dayLevels(book), index = levels.findIndex(level => level !== levels[0]);
    const level = levels[index], total = levels.filter(value => value === level).length;
    state.progress[book.id+':'+index] = {studied:true};
    state.known[Core.learningWordId(book.id,book.words[index*20])] = true;
    const before = JSON.stringify(state);
    const html = screen([book], state).run('renderStats()');
    assert.ok(html.includes('<h4>'+book.name+'</h4>'));
    assert.ok(html.includes('학습한 Day 1 / '+levels.length+' · 아는 단어 1개'));
    assert.match(html, /<caption>레벨별 진행<\/caption>/);
    assert.ok(html.replace(/\s+/g,' ').includes('<th scope="row">'+level+'</th> <td>1 / '+total+'</td><td>1개</td>'));
    assert.equal(JSON.stringify(state),before);
  }
});

test('missing language, unlevelled import and uncached books have distinct messages', () => {
  const en = {id:'custom-1',name:'<My book>',words:[['run','달리다']]};
  const html = screen([en]).run('renderStats()');
  assert.match(html,/아직 독일어 단어장이 없어요/);
  assert.match(html,/레벨 구분이 없는 단어장/);
  assert.match(html,/&lt;My book&gt;/);
  const offline = screen([{id:'de',name:'Deutsch',lang:'de-DE'}]).run('renderStats()');
  assert.match(offline,/아직 영어 단어장이 없어요/);
  assert.match(offline,/저장되지 않은 단어장/);
  assert.doesNotMatch(offline,/아직 독일어 단어장이 없어요/);
});

const demo = {id:'demo',name:'영어',words:[['one','하나'],['two','둘']]};
const today = Core.localDay();
function goalState() {
  const state = Core.defaultState();
  state.daily.goal = 1;
  state.activity[today] = {learned:1, reviewed:0, exam:0};
  return state;
}

test('goal requires the new-word target and every due review, once per local date across reloads', () => {
  const state = goalState(), view = screen([demo],state);
  state.review['demo:one'] = {pkg:'demo',en:'one',due:today,step:0};
  view.run('todayCard(books[0])');
  Core.markKnown(state,'demo',demo.words[0],true,today,{review:true});
  state.activity[today].learned = 0;
  view.run('todayCard(books[0])');
  assert.deepEqual(view.messages,[]);
  state.activity[today].learned = 1;
  view.run('todayCard(books[0]); todayCard(books[0])');
  assert.equal(view.messages.length,2);
  assert.match(view.messages[0],/목표를 달성/);
  assert.equal(view.messages[1],'sound');
  assert.equal(view.records.get('vocab-master-goal-celebrated'),today);
  const reload = screen([demo],state,view.records);
  reload.run('todayCard(books[0])');
  assert.deepEqual(reload.messages,[]);
  const tomorrow = Core.addDays(today,1);
  state.activity[tomorrow] = {...state.activity[today]};
  reload.ctx.tomorrow = tomorrow;
  reload.run('celebrateDailyGoal(tomorrow,0)');
  assert.equal(reload.messages.length,2);
});

test('successful ratings, live quiz feedback and Day checkbox changes trigger the goal without visiting home', () => {
  for (const [page,target] of [['cards','#main'],['quiz','#quiz-announcement'],['day','checkbox']]) {
    const view = screen([demo],goalState());
    view.ctx.location.hash = '#/'+page+'/demo/0';
    const notify = target === 'checkbox'
      ? () => view.changes.forEach(fn => fn({target:{dataset:{action:'known'}}}))
      : () => view.observers.filter(o => o.target===target).forEach(o => o.callback());
    view.run('savedState=Core.defaultState()');
    notify();
    assert.equal(view.messages.length,0);
    view.run('savedState=JSON.parse(JSON.stringify(state))');
    view.ctx.busy = 'true';
    notify();
    assert.equal(view.messages.length,0);
    view.ctx.busy = 'false';
    notify(); notify();
    assert.equal(view.messages.length,2);
  }
});

test('two tabs sharing the same marker only announce once, and blocked storage falls back to tab memory', async () => {
  const records = new Map();
  const tabs = [screen([demo],goalState(),records),screen([demo],goalState(),records)];
  const requests = [];
  for (const tab of tabs) {
    tab.ctx.navigator.locks = {request(key,fn) {requests.push(fn); return Promise.resolve();}};
    tab.run('todayCard(books[0])');
  }
  assert.equal(requests.length,2);
  requests.forEach(fn => fn());
  assert.equal(tabs.flatMap(tab => tab.messages).length,2);
  const blocked = screen([demo],goalState());
  blocked.ctx.storageIO.setItem = () => {throw Error('quota');};
  blocked.run('todayCard(books[0]); todayCard(books[0])');
  assert.equal(blocked.messages.length,2);
});
