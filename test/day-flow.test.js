'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../core.js');
const source = ['shared', 'study'].map(name =>
  fs.readFileSync(require.resolve('../js/' + name + '.js'), 'utf8')).join('\n');

function setup() {
  const pkg = {id:'demo', name:'Book', words:Array.from({length:41}, (_,i)=>['w'+i, '뜻'+i])};
  const state = core.defaultState(), handlers = {};
  const location = {hash:'#/day/demo/0'};
  const buttons = ['all','starred','wrong','confused','known'].map(dayFilter => ({
    dataset:{dayFilter}, count:{}, parentElement:null, pressed:dayFilter==='all',
    setAttribute(name, value) { assert.equal(name,'aria-pressed'); this.pressed=value==='true'; },
    querySelector() { return this.count; },
    focus() { this.focused=true; }
  }));
  const active = () => buttons.find(b=>b.pressed);
  const group = {dataset:{pkg:pkg.id,day:'0'},querySelector:active};
  buttons.forEach(b=>{ b.parentElement=group; });
  const empty = {}, rows = pkg.words.slice(0,20).map((word,index)=>{
    const input = {dataset:{pkg:pkg.id,day:'0',index:String(index),action:'known'}};
    const row = {querySelector:key=>key==='.day-status'?{}:input};
    input.closest = key=>key==='.word-row'?row:null;
    return row;
  });
  const main = {
    querySelector:key=>key==='.day-counts'?group:key==='.day-filter-empty'?empty:key==='.day-known'?{}:active(),
    querySelectorAll:key=>key==='[data-day-filter]'?buttons:rows
  };
  const document = {querySelector:key=>key==='#main'?main:null,
    addEventListener:(type,fn)=>(handlers[type] ||= []).push(fn)};
  const ctx = vm.createContext({document,window:{},location,pkg,core,records:state});
  const run = code=>vm.runInContext(code,ctx);
  run(source + '\nCore=core;state=records;builtins=[pkg];');
  const emit = (type,target)=>handlers[type].forEach(fn=>fn({target}));
  function pick(key) {
    emit('click',{closest:selector=>selector==='[data-day-filter]'?buttons.find(b=>b.dataset.dayFilter===key):null});
    assert.deepEqual(buttons.filter(b=>b.pressed).map(b=>b.dataset.dayFilter),[key]);
    assert.equal(location.hash,'#/day/demo/0');
    return rows.flatMap((row,i)=>row.hidden?[]:[i]);
  }
  return {run,pkg,state,pick,rows,buttons,empty,emit,active};
}

test('Day filters keep original word indices, count overlapping stars and preserve the current Day only',()=>{
  const {run,pkg,state,pick,buttons}=setup();
  state.wrong['demo:w2']={};
  state.wrong['demo:w4']={};
  state.confused['demo:w4']={count:1};
  state.known['demo:w7']=true;
  core.toggleStar(state,pkg.id,'w4');
  assert.deepEqual(pick('wrong'),[2]);
  assert.deepEqual(pick('starred'),[4]);
  assert.deepEqual(pick('confused'),[4]);
  assert.deepEqual(pick('known'),[7]);
  assert.deepEqual(buttons.map(b=>b.count.textContent),[20,1,1,1,1]);
  const html=run('renderDay(pkg,0)');
  assert.match(html,/data-day-filter="known"[^>]*aria-pressed="true"/);
  assert.equal((html.match(/<li class="word-row" hidden>/g)||[]).length,19);
  assert.match(html,/data-index="7" data-rating="known"/);
  assert.match(run('renderDay(pkg,1)'),/data-day-filter="all"[^>]*aria-pressed="true"/);
  assert.equal(pick('all').length,20);
});

test('empty Day filters are selectable and live changes remove the last visible row',()=>{
  const {run,pkg,state,pick,rows,empty,emit,active}=setup();
  assert.deepEqual(pick('starred'),[]);
  assert.equal(empty.hidden,false);
  assert.match(run('renderDay(pkg,0)'),/class="day-filter-empty"><span role="status">/);
  core.toggleStar(state,pkg.id,'w3');
  assert.deepEqual(pick('starred'),[3]);
  assert.equal(empty.hidden,true);
  core.toggleStar(state,pkg.id,'w3');
  emit('click',{closest:key=>key==='.star-button'?true:key==='.word-row'?rows[3]:null});
  assert.ok(rows[3].hidden && !empty.hidden && active().focused);
  state.known['demo:w5']=true;
  assert.deepEqual(pick('known'),[5]);
  delete state.known['demo:w5'];
  emit('change',rows[5].querySelector('input'));
  assert.ok(rows[5].hidden && !empty.hidden);
  assert.equal(active().count.textContent,0);
});

test('Day links stop at both ends, including a partial last Day, and skip topics',()=>{
  const {run}=setup();
  const links=day=>Array.from(run('renderDay(pkg,'+day+')').matchAll(/href="#\/day\/demo\/(\d+)"/g),m=>m[1]);
  assert.deepEqual(links(0),['1']);
  assert.deepEqual(links(1),['0','2']);
  assert.deepEqual(links(2),['1']);
  run("pkg.topics=[{name:'Topic',words:['w1']}]");
  assert.deepEqual(links("'t0'"),[]);
  run('pkg.words.length=10');
  assert.deepEqual(links(0),[]);
});

test('only Day card results offer a full Day quiz, both result types link to the next available Day',()=>{
  const {run}=setup();
  run(`session={type:'cards',items:[{pkgId:'demo',word:pkg.words[0]}],label:'Day 01',index:1,
    known:[],unknown:[],confused:[],missed:[],questions:[{}],correct:1,dayKey:'demo:0',returnHash:'#/day/demo/0'}`);
  const cards=run('renderCards()');
  assert.match(cards,/data-action="start-quiz" data-pkg="demo" data-day="0" data-mode="en2ko">퀴즈로 확인/);
  assert.match(cards,/href="#\/day\/demo\/1"/);
  const quiz=run("session.type='quiz';renderQuiz()");
  assert.match(quiz,/href="#\/day\/demo\/1"/);
  assert.doesNotMatch(quiz,/퀴즈로 확인/);
  for (const type of ['cards','quiz']) {
    const render=type==='cards'?'renderCards()':'renderQuiz()';
    run("session.type='"+type+"';session.dayKey='demo:2';session.review=false");
    assert.doesNotMatch(run(render),/class="button-link day-next"/);
    for(const key of ['null',"'demo:t1'","'demo:0';session.review=true"])
      assert.doesNotMatch(run('session.dayKey='+key+';'+render),/퀴즈로 확인|class="button-link day-next"/);
  }
});
