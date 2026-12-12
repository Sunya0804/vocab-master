'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const Core = require('../core.js');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const pkg = {id:'demo', name:'검토용 단어장', words:Array.from({length:60}, (_,i)=>['word'+i,'뜻'+i])};
function memory() {
  const data = new Map();
  return {get length(){return data.size;},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
}
function ui(store=memory(), initial=Core.defaultState(), hash='#/home') {
  const handlers = {}, history = new Map();
  let nextId = 0;
  const element = {addEventListener(k,f){handlers[k]=f;},setAttribute(){},querySelector(){return element;},querySelectorAll(){return [];},focus(){},classList:{toggle(){}},textContent:'',hidden:false};
  const context = {window:{addEventListener(){}},document:{hidden:false,querySelector:()=>element,querySelectorAll:()=>[],addEventListener(k,f,capture){
      const id=(capture?'capture-':'doc-')+k, previous=handlers[id];
      handlers[id]=event=>{previous?.(event);f(event);};
    },getElementById:()=>element,documentElement:{dataset:{}}},
    location:{hash,protocol:'http:'},history:{},navigator:{onLine:true},setTimeout(){return 0;},clearTimeout(){},console,confirm:()=>true,CSS:{escape:v=>v}};
  const files=['js/shared.js','js/study.js','js/listen.js','js/exam.js','js/mock.js','js/settings.js','js/search.js','js/stats.js','js/dictation.js','app.js'];
  const code=files.map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n');
  vm.runInNewContext(code.replace('  init();',"globalThis.ui={\nsetup(core,st,io,pkgs) {Core=core;state=st;storage=io;preferenceStorage={getItem:k=>io.getItem(k.replace('vocab-master-v1','vocab-master-preferences-v1')),setItem:(k,v)=>io.setItem(k.replace('vocab-master-v1','vocab-master-preferences-v1'),v)};builtins=pkgs;selectedPackage=pkgs[0].id;ready=true;savedState=JSON.parse(JSON.stringify(st));},\nstar(w) {Core.toggleStar(state,'demo',w);return persist();},\nstudy(w) {Core.scheduleReview(state,'demo',w,true,Core.localDay());return persist();},\nlevel(name) {selectedLevels.demo=name;}, openLearningStore, renderHome,renderStarred,render,restoreBackup,\nget state(){return state;},get session(){return session;},get toast(){return document.querySelector('#toast').textContent;}\n};"),context);
  context.ui.setup(Core,initial,store,[pkg]);
  context.clearInterval = () => {};
  context.LearningBank = require('../js/learning-bank.js')({storage:()=>store});
  context.snapshotRequest = async operation => operation({
    add(copy){history.set(++nextId,copy);return {result:nextId};},
    get(id){return {result:history.get(id)};},
    delete(id){history.delete(id);}
  },[...history.keys()])?.result;
  const click = (action,id) => handlers.click({target:{closest:()=>({dataset:{action,id}})}});
  return {api:context.ui,context,handlers,history,click};
}

test('backup: legacy restore saves the complete previous device state and undo only keeps three copies',async()=>{
  const store=memory(), {api,context,history}=ui(store);
  const practice=context.LearningBank;
  const extra=practice.exportBackup();
  extra.banks.grammar.answers['gr-topic-001']={attempts:1,lastCorrect:true};
  practice.replaceBackup(extra);
  store.setItem('vocab-master-mock-wave3',JSON.stringify({attempts:[{test:250,at:10,answers:{1:1},lc:1,rc:0}],progress:{}}));
  const examKey=vm.runInContext('EXAM_KEY',context);
  const exam=JSON.stringify(Core.recordExamAnswer({answers:{}},'p5-1',true,100));
  store.setItem(examKey,exam);
  for (let i=1;i<=4;i++) {
    await api.restoreBackup({text:async()=>JSON.stringify({known:{['demo:word'+i]:true},wrong:{},custom:[],progress:{}})});
  }
  assert.equal(history.size,3);
  practice.reset();store.removeItem(examKey);store.removeItem('vocab-master-mock-wave3');
  for (const i of [3,2,1]) {
    await context.undoRecords();
    assert.equal(api.state.known['demo:word'+i],true);
    assert.equal(store.getItem(examKey),exam);
    assert.deepEqual(practice.exportBackup(),extra);
    assert.equal(context.loadMockState().attempts[0].test,250);
  }
  assert.equal(history.size,0);
});

test('resets and clear actions require a committed snapshot and warn signed-in users',async()=>{
  for(const action of ['reset','reset-exam','reset-extra-practice','clear-wrong','clear-confused']){
    const store=memory(), {api,context,click,history}=ui(store);
    store.setItem('vocab-master-cloud-signed-in','1');
    let prompt;
    context.confirm=message=>{prompt=message;return true;};
    api.state.known.one=true;
    await click(action);
    assert.match(prompt,/로그인된 모든 기기에서도 지워져요/);
    assert.equal(history.size,1,action);
  }
  const {api,context,click}=ui();
  api.state.known.one=true;
  context.snapshotRequest=async()=>{throw Error('quota');};
  await click('reset');
  assert.equal(api.state.known.one,true);
  assert.match(api.toast,/중단/);
});

test('failed wrong deletions keep the original UI and storage, without success feedback',async()=>{
  for(const action of ['delete-wrong','clear-wrong']){
    const store=memory(), {api,click}=ui(store);
    api.state.wrong.one={pkg:'demo',en:'one',ko:'하나',miss:1,streak:0};
    Core.saveState(store,api.state);
    const raw=store.getItem('vocab-master-v1');
    store.setItem=()=>{throw Error('quota');};
    await click(action,'one');
    assert.equal(api.state.wrong.one.en,'one');
    assert.equal(store.getItem('vocab-master-v1'),raw);
    assert.match(api.toast,/저장하지 못했어요/);
  }
});

function savedScreens(kind, books) {
  const state=Core.defaultState(), store=memory();
  for(const book of books) {
    const word=book.words[0];
    Core.recordConfused(state,book.id,word);
    Core.recordAnswer(state,book.id,word,false);
    Core.toggleStar(state,book.id,word);
  }
  const route='#/'+kind;
  const {api,handlers,context}=ui(store,state,route);
  api.setup(Core,state,store,books);
  const main=vm.runInContext('main',context);
  const open=page=>{context.location.hash='#/'+page;api.render();};
  function filter(savedFilter,value) {
    const chip={value,dataset:{kind,savedFilter}};
    handlers['doc-click']({target:{closest:s=>s==='[data-saved-filter]'?chip:null}});
    assert.equal(context.location.hash,route);
  }
  function launch(action,mode) {
    const button={dataset:{action,mode}};
    const event={target:{closest:s=>s==='button[data-action]'?button:null}};
    handlers.click(event);
    handlers['doc-click'](event);
    return api.session;
  }
  open(kind);
  return {main,api,context,store,open,filter,launch};
}

const savedBooks=[
  {id:'food',name:'Food & Drink',words:[['apple','사과','명','Eat an apple.'],['tea','차'],['milk','우유'],['bread','빵']]},
  {id:'work',name:'Work',words:[['office','사무실'],['work','일']]},
  {id:'de',name:'Deutsch',lang:'de-DE',words:[['lesen','읽다','동','Wir lesen.'],['gehen','가다'],['sehen','보다'],['essen','먹다']]}
];

for(const kind of ['wrong','confused','starred']) {
  test(kind+' filters stay local, reset on reload and recover when the selected book disappears',()=>{
    const {main,api,store,open,filter}=savedScreens(kind,savedBooks);
    assert.match(main.innerHTML,/aria-label="언어 필터"/);
    assert.match(main.innerHTML,/Food &amp; Drink/);
    filter('language','독일어');
    assert.match(main.innerHTML,/>lesen</);
    assert.doesNotMatch(main.innerHTML,/data-saved-filter="book"|>apple</);
    filter('language','영어');
    filter('book','work');
    assert.match(main.innerHTML,/>office</);
    assert.doesNotMatch(main.innerHTML,/>apple<|>lesen<|전체 비우기/);
    assert.equal(store.length,0);
    open(kind==='wrong'?'starred':'wrong');
    assert.match(main.innerHTML,/>lesen</);
    open(kind);
    assert.doesNotMatch(main.innerHTML,/>lesen</);
    assert.match(savedScreens(kind,savedBooks).main.innerHTML,/>lesen</);
    delete api.state[kind==='starred'?'stars':kind]['work:office'];
    api.render();
    assert.match(main.innerHTML,/>apple</);
    assert.doesNotMatch(main.innerHTML,/data-saved-filter="book"/);
    assert.doesNotMatch(savedScreens(kind,savedBooks.slice(0,1)).main.innerHTML,/data-saved-filter/);
    const singleLanguage=savedScreens(kind,savedBooks.slice(0,2)).main.innerHTML;
    assert.match(singleLanguage,/data-saved-filter="book"/);
    assert.doesNotMatch(singleLanguage,/data-saved-filter="language"/);
  });

  test(kind+' starts all four study modes from the filtered rows only',()=>{
    for(const [type,mode] of [['cards'],['quiz','en2ko'],['quiz','ko2en'],['cloze']]){
      const {main,filter,launch}=savedScreens(kind,savedBooks);
      filter('language','영어');
      filter('book','food');
      const controls=main.innerHTML.match(/class="saved-actions">([\s\S]*?)<\/div>/)[1];
      const buttons=Array.from(controls.matchAll(/<button[^>]*data-action="([^"]+)"[^>]*>/g));
      assert.equal(buttons.length,4);
      const button=buttons.find(([html,action])=>mode?html.includes('data-mode="'+mode+'"'):action.endsWith('-'+type));
      assert.doesNotMatch(button[0],/disabled/);
      const session=launch(button[1],mode);
      assert.equal(session.type,type);
      assert.equal(session.returnHash,'#/'+kind);
      assert.deepEqual(Array.from(session.items,item=>item.pkgId),['food']);
      if(mode) {
        assert.equal(session.mode,mode);
        assert.equal(session.questions[0].choices.length,4);
        assert.equal(session.questions[0].prompt,mode==='en2ko'?'apple':'사과');
      }
      if(type==='cloze') assert.equal(session.questions[0].cloze.answer,'apple');
    }
  });

  test(kind+' disables only unavailable directions and cloze with visible reasons',()=>{
    const repeated={id:'same',name:'동의어',words:[['run','달리다'],['race','달리다'],['jump','뛰다'],['walk','걷다'],['go','걷다']]};
    const {main,filter}=savedScreens(kind,[...savedBooks,repeated]);
    filter('book','same');
    assert.match(main.innerHTML,/data-mode="en2ko" disabled>퀴즈 외→한<small>서로 다른 뜻 4개 필요/);
    assert.match(main.innerHTML,/data-mode="ko2en">퀴즈 한→외/);
    assert.match(main.innerHTML,/-cloze" disabled>예문 빈칸<small>빈칸을 만들 예문 없음/);
    filter('book','work');
    assert.match(main.innerHTML,/data-mode="ko2en" disabled>퀴즈 한→외<small>서로 다른 단어 4개 필요/);
    assert.match(main.innerHTML,/-cards">카드 학습/);
  });
}

test('wrong list filters the separate unknown-cloze retry queue too',()=>{
  const {api,main,filter,launch}=savedScreens('wrong',savedBooks);
  for(const book of [savedBooks[0],savedBooks[2]]) Core.recordClozeAnswer(api.state,book.id,book.words[0],false,undefined,{unknown:true});
  api.render();
  filter('language','영어');
  assert.match(main.innerHTML,/data-action="saved-cloze-retry"/);
  assert.doesNotMatch(main.innerHTML,/>lesen</);
  const session=launch('saved-cloze-retry');
  assert.equal(session.questions.length,1);
  assert.equal(session.questions[0].pkgId,'food');
});

test('persistent storage requested once across reloads, reminder respects backup age and account',async()=>{
  const store=memory();
  let calls=0;
  for(const word of ['one','two']){
    const {api,context}=ui(store);
    context.navigator.storage={persist:async()=>{calls++;return false;}};
    assert.ok(api.star(word));
    assert.ok(api.star(word));
  }
  assert.equal(calls,1);
  const {context}=ui(store);
  const status=context.backupStatusHTML;
  assert.match(status(),/백업 파일/);
  context.Blob=Blob;
  context.URL=URL;
  let download;
  context.document.createElement=()=>({click(){download=this.download;},remove(){}});
  context.document.body={append(){}};
  await context.exportBackup();
  assert.match(download,/^vocab-master-.*\.json$/);
  assert.match(status(),/마지막 백업: 0일 전/);
  for(const days of [13,14]){
    store.setItem('vocab-master-last-backup',String(Date.now()-days*86400000));
    assert.equal(status().includes('백업 파일'),days===14);
  }
  store.setItem('vocab-master-cloud-signed-in','1');
  assert.doesNotMatch(status(),/백업 파일/);
});
function practiceUI(type, initial=Core.defaultState()) {
  const store=memory(), book={...pkg,words:pkg.words.slice(0,type==='quiz'?4:3)};
  Core.saveState(store,initial);
  const {api,context,handlers}=ui(store,initial,'#/'+type+'/demo/0');
  api.setup(Core,initial,store,[book]);
  const run=code=>vm.runInContext(code,context);
  const click=(action,data={})=>handlers.click({target:{closest:()=>({dataset:{action,...data}})}});
  const key=(key,input=false)=>handlers['doc-keydown']({key,target:{closest:()=>input},preventDefault(){}});
  const element=run('main');
  element.querySelector=selector=>selector.includes('reveal') ? {click:()=>click('reveal'),focus(){}} : element;
  element.querySelectorAll=selector=>selector.includes('card-answer')
    ? [{known:'false'},{answer:'confused'},{known:'true'}].map(data=>({click:()=>click('card-answer',data)})) : [];
  const timers=[];
  context.setTimeout=(fn,ms)=>timers.push({fn,ms});
  api.render();
  return {api,store,run,click,key,element,timers};
}

test('quiz number keys, wrong-answer pause, Enter, correct timeout and final manual next',()=>{
  const {api,element,key,timers,click}=practiceUI('quiz');
  const s=api.session;
  const pick=right=>String(1+s.questions[s.index].choices.findIndex(v=>(v===s.questions[s.index].answer)===right));
  key(pick(true),true);
  assert.equal(s.answered,false);
  key(pick(false));
  assert.ok(element.textContent.includes(s.questions[0].answer));
  assert.equal(timers.length,0);
  key('Enter',true);
  assert.equal(s.index,0);
  key('Enter');
  assert.equal(s.index,1);
  key(pick(true));
  assert.equal(timers[0].ms,800);
  timers[0].fn();
  assert.equal(s.index,2);
  key(pick(true));
  timers.at(-1).fn();
  key(pick(false));
  assert.equal(s.index,3);
  assert.equal(api.state.progress['demo:0'].best,50);
  click('quiz-next');
  assert.equal(s.index,4);
  assert.match(element.innerHTML,/퀴즈 결과/);
});

test('Space and 1/2/3 rate cards, undo restores draft and rating without losing a star',()=>{
  const {api,key,store,click,element}=practiceUI('cards');
  const s=api.session;
  key(' ',true);key('1',true);
  assert.equal(s.index,0);
  assert.equal(s.revealed,false);
  key(' ');assert.equal(s.revealed,true);
  key('1');
  assert.equal(s.unknown.length,1);
  assert.match(element.innerHTML,/card-run-head[\s\S]*?class="card-undo"[^>]*aria-keyshortcuts="Z"[\s\S]*?class="study-card/);
  assert.doesNotMatch(element.innerHTML,/card-run-controls[\s\S]*card-undo/);
  assert.equal(api.state.activity[Core.localDay()].learned,0);
  key('2');assert.equal(s.confused.length,1);
  api.star('word2');
  key('z',true);assert.equal(s.index,2);
  key('z');key('z');
  const saved=Core.loadState(store);
  assert.equal(s.index,1);
  assert.equal(s.confused.length,0);
  assert.deepEqual(saved.cardDrafts['demo:0'].answers,['unknown']);
  assert.equal(saved.activity[Core.localDay()].studied,1);
  assert.equal(saved.activity[Core.localDay()].learned,0);
  assert.ok(saved.stars['demo:word2']);
  assert.equal(saved.review['demo:word1'],undefined);
  key('2');key('3');
  assert.equal(s.known.length,1);
  assert.equal(api.state.progress['demo:0'].studied,false);
  assert.match(api.renderHome(),/학습 중/);
  click('unknown-cards');
  assert.equal(api.session.items.length,1);
  key('3');
  assert.equal(api.state.progress['demo:0'].studied,true);
  click('undo-card');
  assert.equal(api.state.progress['demo:0'].studied,false);
  assert.equal(api.session.index,0);
});

test('last-card undo restores the checkpoint and respects storage failure and stale ratings',()=>{
  const {api,store,key}=practiceUI('cards');
  key('2');key('3');key('3');
  assert.equal(api.state.progress['demo:0'].studied,true);
  const set=store.setItem;
  store.setItem=()=>{throw Error('quota');};
  key('Z');
  assert.equal(api.session.finished,true);
  assert.equal(api.state.progress['demo:0'].studied,true);
  store.setItem=set;
  key('z');
  assert.equal(api.session.index,2);
  assert.equal(api.state.progress['demo:0'],undefined);
  assert.deepEqual(Core.loadState(store).cardDrafts['demo:0'].answers,['confused','known']);
  key('1');
  const newer=Core.loadState(store);
  Core.markKnown(newer,'demo',pkg.words[2],true);
  Core.saveState(store,newer);
  key('z');
  assert.equal(api.session.finished,true);
  assert.ok(Core.loadState(store).known['demo:word2']);
});

test('a new run with misses does not revoke an already completed Day',()=>{
  const state=Core.defaultState();
  state.progress['demo:0']={studied:true,best:90};
  const {api,key}=practiceUI('cards',state);
  key('1');key('1');key('1');
  assert.equal(api.state.progress['demo:0'].studied,true);
  assert.equal(api.state.progress['demo:0'].best,90);
});

test('grammar and conversation log one activity only after a successful grade',()=>{
  for(const bank of ['grammar','conversation']){
    const {api,context}=ui();
    context.window.location={hash:'#/exam/'+bank};
    const source=fs.readFileSync(path.join(root,'js/learning-ui.js'),'utf8');
    vm.runInContext(source.replace('  window.LearningUI =', '  window.testViews=views; window.testClick=click; window.LearningUI ='),context);
    const view=context.window.testViews[bank];
    view.run={ids:['sample'],index:0,selected:0,checked:false,correct:0};
    view.entries=new Map([['sample',{id:'sample'}]]);
    const grade=()=>context.window.testClick({target:{closest:()=>({dataset:{learningAction:'grade'}})}});
    context.window.LearningBank={record(){throw Error('quota');}};
    grade();
    assert.deepEqual(api.state.activity,{});
    context.window.LearningBank.record=()=>({correct:bank==='grammar'});
    grade();grade();
    assert.equal(api.state.activity[Core.localDay()].exam,1);
    assert.equal(Core.streak(api.state.activity,Core.localDay()).count,1);
  }
});

test('today continuation stays in selected level, including completed-level restart',()=>{
  const state=Core.defaultState(),{api}=ui(undefined,state);
  const leveled={...pkg,levels:[{name:'기초',days:1},{name:'심화',days:2}]};
  api.setup(Core,state,memory(),[leveled]);api.level('심화');
  assert.match(api.renderHome(), /Day 02 학습 시작/);
  assert.match(api.renderHome(), /href="#\/day\/demo\/1"/);
  state.progress['demo:1']={studied:true};state.progress['demo:2']={studied:true};
  assert.match(api.renderHome(), /모든 Day를 마쳤어요/);
  assert.match(api.renderHome(), /href="#\/day\/demo\/1"/);
});
test('local day and calendar intervals handle timezone midnight and daylight-saving transitions',()=>{
  const corePath=path.join(root,'core.js');
  const script='const c=require('+JSON.stringify(corePath)+');console.log(JSON.stringify([c.localDay("2026-05-01T15:00:00Z"),c.addDays("2026-03-08",1),c.addDays("2026-11-01",1)]));';
  for(const [tz,day] of [['Asia/Seoul','2026-05-02'],['America/New_York','2026-05-01'],['Pacific/Honolulu','2026-05-01']]){
    const r=spawnSync(process.execPath,['-e',script],{encoding:'utf8',env:{...process.env,TZ:tz}});
    assert.equal(r.status,0,r.stderr);
    assert.deepEqual(JSON.parse(r.stdout),[day,'2026-03-09','2026-11-02'],tz);
  }
});
test('persist merges edits made in two tabs before a storage event arrives',()=>{
  const store=memory(),a=ui(store),b=ui(store);
  assert.equal(a.api.star('word1'),true);assert.equal(b.api.star('word2'),true);
  assert.deepEqual(Object.keys(Core.loadState(store).stars).sort(),['demo:word1','demo:word2']);
  a.api.study('word1');b.api.study('word2');
  const saved=Core.loadState(store);
  assert.deepEqual(Object.keys(saved.review).sort(),['demo:word1','demo:word2']);
  assert.equal(saved.activity[Core.localDay()].learned,2);
  a.api.star('word1');b.api.study('word3');
  assert.equal(Core.loadState(store).stars['demo:word1'],undefined,'stale tab does not resurrect removed stars');
});
test('invalid new backup data fails before confirmation and does not change storage',async()=>{
  const store=memory(),original=JSON.stringify(Core.defaultState());
  store.setItem('vocab-master-v1',original);
  const {api,context}=ui(store);let confirms=0;context.confirm=()=>{confirms++;return true;};
  const bad={...Core.defaultState(),review:{'demo:word0':{pkg:'demo',en:'word0',step:0,due:'2026-02-30'}}};
  await api.restoreBackup({text:async()=>JSON.stringify({version:1,state:bad})});
  assert.equal(confirms,0);
  assert.equal(store.getItem('vocab-master-v1'),original);
  assert.match(api.toast,/복원하지 못했어요/);
});
test('old backups seed known words and new backups preserve review, stars, goal and history',async()=>{
  const store=memory(),{api}=ui(store);
  await api.restoreBackup({text:async()=>JSON.stringify({known:{'demo:word0':true},wrong:{},custom:[],progress:{}})});
  assert.equal(Core.loadState(store).review['demo:word0'].step,0);
  const next=Core.defaultState();next.daily.goal=35;
  Core.scheduleReview(next,'demo','word1',true,Core.localDay());Core.toggleStar(next,'demo','word2');
  await api.restoreBackup({text:async()=>JSON.stringify({version:1,state:next})});
  const got=Core.loadState(store);
  assert.equal(got.daily.goal,35);assert.ok(got.stars['demo:word2']);assert.ok(got.review['demo:word1']);
  assert.equal(got.review['demo:word0'],undefined,'restore replaces rather than merges');
  assert.equal(got.activity[Core.localDay()].learned,1);
});
test('review answers count once and missing words do not inflate the home due count',()=>{
  const state=Core.defaultState(),today=Core.localDay();
  state.review['demo:word0']={pkg:'demo',en:'word0',step:2,due:today};
  state.review['demo:missing']={pkg:'demo',en:'missing',step:0,due:today};
  const {api,handlers,context}=ui(undefined,state,'#/review');
  api.render();context.startReview('cards');assert.equal(api.session.items.length,1);
  handlers.click({target:{closest:()=>({dataset:{action:'card-answer',known:'false'}})}});
  assert.equal(api.state.review['demo:word0'].step,0);
  assert.equal(api.state.review['demo:word0'].due,Core.addDays(today,1));
  assert.equal(api.state.activity[today].reviewed,1);
  assert.match(api.renderHome(),/복습 0개/);
});

test('learning namespace promotes once and never reimports writes by an old app',()=>{
  const store=memory();
  const legacy=Core.defaultState();
  legacy.daily.goal=35;
  legacy.known['toeic:bottle']=true;
  Core.saveState(store,legacy);
  const before=store.getItem('vocab-master-v1');
  const {api}=ui(store);
  const upgraded=api.openLearningStore(store);
  assert.equal(Core.loadState(upgraded).daily.goal,35);
  assert.ok(Core.loadState(upgraded).review['toeic:bottle']);
  assert.equal(store.getItem('vocab-master-v1'),before,'historical data is untouched');

  const upgradedState=Core.loadState(upgraded);
  upgradedState.daily.goal=40;
  Core.saveState(upgraded,upgradedState);
  const snapshot=store.getItem('vocab-master-learning-v2');
  Core.saveState(store,{...legacy,daily:{goal:20}});
  assert.equal(Core.loadState(api.openLearningStore(store)).daily.goal,40);
  assert.equal(store.getItem('vocab-master-learning-v2'),snapshot);
});

test('failed learning promotion keeps legacy bytes and can be retried',()=>{
  const store=memory();
  const legacy={...Core.defaultState(),daily:{goal:35}};
  Core.saveState(store,legacy);
  const raw=store.getItem('vocab-master-v1');
  const blocked={...store,setItem(){throw new Error('quota');}};
  const {api}=ui(store);
  assert.throws(()=>api.openLearningStore(blocked),/Learning migration unavailable/);
  assert.equal(store.getItem('vocab-master-v1'),raw);
  assert.equal(store.getItem('vocab-master-learning-v2'),null);
  assert.equal(Core.loadState(api.openLearningStore(store)).daily.goal,35);
});

test('quiz skips incomplete questions in both directions and offers cards when none qualify',()=>{
  for(const mode of ['en2ko','ko2en']){
    for(const size of [1,2,3,4]){
      const {api,context}=ui(memory(),Core.defaultState(),'#/quiz/custom-1/0/'+mode);
      const words=pkg.words.slice(0,size);
      if(size===4) words[3]=['word0','뜻1'];
      api.state.custom.push({id:'custom-1',name:'작은 단어장',words});
      api.render();
      assert.equal(api.session.questions.length,0);
      assert.match(vm.runInContext('main.innerHTML',context),/퀴즈는 단어가 4개 이상 필요해요.*href="#\/cards\/custom-1\/0">카드 학습/);
      context.answerQuiz(0);
      assert.equal(api.state.progress['custom-1:0'],undefined);
    }
    const {api,context}=ui();
    const words=[['a','1'],['a','2'],['b','3'],['c','4']].map(w=>mode==='en2ko'?w:w.reverse());
    api.state.custom.push({id:'custom-1',name:'중복',words});
    context.startSession('quiz',words.map(word=>({word,pkgId:'custom-1'})),{mode});
    assert.equal(api.session.questions.length,2);
    assert.ok(api.session.questions.every(q=>new Set(q.choices).size===4 && q.choices.includes(q.answer)));
  }
});

test('direct cards route speaks once after the asynchronous package is ready',async()=>{
  const state=Core.defaultState(), store=memory(), spoken=[];
  state.settings={autoSpeak:true};
  const {api,context}=ui(store,state,'#/cards/demo/0');
  api.setup(Core,state,store,[{id:'demo',file:'demo.json'}]);
  context.fetch=async()=>({ok:true,json:async()=>pkg});
  context.speak=word=>spoken.push(word);
  api.render();
  assert.deepEqual(spoken,[]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(spoken,['word0']);
  api.render();
  api.session.revealed=true;
  api.render();
  assert.deepEqual(spoken,['word0']);
  api.session.index++;
  api.render();
  assert.deepEqual(spoken,['word0','word1']);
});

test('phone controls use 16px below 600px',()=>{
  const css=fs.readFileSync(path.join(root,'ui-mobile-pages.css'),'utf8');
  assert.match(css,/@media\s*\(width < 600px\)\s*\{\s*input, select, textarea\s*\{\s*font-size: 16px !important/);
});

function captureDownload(context) {
  let file;
  context.Blob=Blob;
  context.downloadFile=(blob,name)=>{file={blob,name};};
  return async()=>({name:file.name,data:JSON.parse(await file.blob.text())});
}

test('backup preferences round trip, preserve absent values and undo with the previous records',async()=>{
  const store=memory(), {api,context}=ui(store);
  const run=code=>vm.runInContext(code,context);
  const theme='vocab-master-learning-theme', sound='vocab-master-sound-effects', listen='vocab-master-listen';
  const events=[], download=captureDownload(context);
  context.window.localStorage=store;
  context.StorageEvent=class {constructor(type,options){Object.assign(this,options);}};
  context.window.dispatchEvent=e=>events.push(e.key);
  store.setItem(theme,'sage');
  store.setItem(sound,'on');
  run("listenSettings={rate:1.2,examples:true,repeats:3}; selectedLevels.demo='Lv1'; selectedByLanguage.en='demo'");
  await context.exportBackup();
  const {data}=await download();
  assert.deepEqual(data.preferences,{theme:'sage',soundEffects:true,listening:{rate:1.2,examples:true,repeats:3},
    selection:{package:'demo',levels:{demo:'Lv1'},languages:{en:'demo'}}});
  store.setItem(theme,'amber');
  store.setItem(sound,'off');
  run("listenSettings=loadListenSettings(); selectedLevels.demo=null;persist({saveSelection:true})");
  const restore=value=>api.restoreBackup({text:async()=>JSON.stringify(value)});
  await restore(data);
  assert.equal(store.getItem(theme),'sage');
  assert.equal(store.getItem(sound),'on');
  assert.deepEqual(JSON.parse(store.getItem(listen)),data.preferences.listening);
  assert.deepEqual(events,[theme,sound]);
  assert.equal(run('listenSettings.repeats'),3);
  assert.equal(run('selectedLevels.demo'),'Lv1');
  assert.equal(run('selectedByLanguage.en'),'demo');
  assert.equal(run("Core.loadState(preferenceStorage).progress['preferences:selection'].package"),'demo');
  await context.undoRecords();
  assert.equal(store.getItem(theme),'amber');
  assert.equal(store.getItem(sound),'off');
  assert.equal(store.getItem(listen),null);
  assert.equal(run('listenSettings.repeats'),1);
  assert.equal(run('selectedLevels.demo'),null);
  const before=context.backupPreferences();
  await restore({state:data.state});
  assert.deepEqual(context.backupPreferences(),before);
});

test('invalid preferences fail before confirmation and storage failure rolls back all writes',async()=>{
  const store=memory(), {api,context,history}=ui(store);
  let confirmations=0;
  context.confirm=()=>{confirmations++;return true;};
  const restore=preferences=>api.restoreBackup({text:async()=>JSON.stringify({state:Core.defaultState(),preferences})});
  await restore({listening:{rate:400,examples:false,repeats:2}});
  assert.equal(confirmations,0);
  const set=store.setItem;
  store.setItem=(key,value)=>{if(key==='vocab-master-sound-effects')throw Error('quota');set(key,value);};
  await restore({theme:'amber',soundEffects:true});
  assert.equal(confirmations,1);
  assert.equal(store.getItem('vocab-master-learning-theme'),null);
  assert.equal(history.size,0);
  assert.match(api.toast,/저장하지 못했어요/);
});

test('corrupt export keeps raw app records separate from ordinary backups and private keys',async()=>{
  const store=memory(), {context}=ui(store), download=captureDownload(context);
  store.setItem('other-corrupt','other');
  store.setItem('vocab-master-cloud-owner','private');
  assert.doesNotMatch(context.backupSettingsHTML(),/손상된 기록/);
  const records={'vocab-master-v1-corrupt':'<bad>&\n','vocab-master-exam-corrupt':'{','vocab-master-mock-wave3-corrupt':''};
  for(const [key,value] of Object.entries(records)) store.setItem(key,value);
  const html=context.backupSettingsHTML();
  assert.match(html,/손상된 기록이 있어요/);
  assert.match(html,/손상 기록 내보내기/);
  assert.doesNotMatch(html,/<bad>/);
  context.exportCorruptRecords();
  const {name,data}=await download();
  assert.match(name,/corrupt.*\.json$/);
  assert.deepEqual(data,records);
  for(const [key,value] of Object.entries(records)) assert.equal(store.getItem(key),value);
  assert.equal(store.getItem('vocab-master-last-backup'),null);
});

function dailyReview(words, size=words.length) {
  const store=memory(), state=Core.defaultState(), today=Core.localDay();
  state.settings={autoSpeak:true};
  for(const [en] of words.slice(0,size)) state.review['demo:'+en]={pkg:'demo',en,step:1,due:today};
  Core.saveState(store,state);
  const {api,context,handlers}=ui(store,state,'#/review');
  api.setup(Core,state,store,[{...pkg,words}]);
  const main=vm.runInContext('main',context), spoken=[];
  context.speak=text=>spoken.push(text);
  function click(action,data={}) {
    const button={dataset:{action,...data}};
    const event={target:{closest:selector=>selector.includes(action)||selector==='button[data-action]'?button:null},
      stopPropagation(){this.stopped=true;}};
    handlers['capture-click'](event);
    if(!event.stopped) {handlers.click(event);handlers['doc-click'](event);}
  }
  main.querySelector=selector=>selector.includes('progress-track') ? null : selector.includes('reveal') ? {click:()=>click('reveal'),focus(){}} : main;
  main.querySelectorAll=selector=>selector.includes('card-answer')
    ? [{known:'false'},{answer:'confused'},{known:'true'}].map(data=>({click:()=>click('card-answer',data)})) : [];
  const key=key=>handlers['doc-keydown']({key,target:{closest:()=>null},preventDefault(){this.defaultPrevented=true;}});
  const start=value=>handlers['doc-submit']({target:{id:'review-start',elements:{method:{value}}},preventDefault(){}});
  api.render();
  return {store,api,context,main,key,start,click,spoken,today};
}

test('daily review cards support keyboard, undo and one ungraded repeat after the original deck',()=>{
  const {api,main,key,start,spoken,store,today,click}=dailyReview(pkg.words,3);
  assert.match(main.innerHTML,/value="cards"/);assert.doesNotMatch(main.innerHTML,/data-last/);
  start('cards');
  key(' ');assert.equal(api.session.revealed,true);
  key('1');assert.equal(api.session.items.length,4);
  assert.match(main.innerHTML,/재출제 1개/);
  key('z');assert.equal(api.session.items.length,3);
  assert.equal(api.state.review['demo:word0'].due,today);
  key('1');key('2');key('3');
  assert.equal(api.session.index,3);
  assert.equal(api.session.items[3].word[0],'word0');
  assert.equal(api.state.activity[today].reviewed,3);
  assert.equal(spoken.at(-1),'word0');
  const snapshot=store.getItem('vocab-master-v1');
  key(' ');key('3');
  assert.equal(api.session.finished,true);
  assert.match(main.innerHTML,/재출제 1개 완료/);
  key('Z');assert.equal(api.session.revealed,true);
  key('1');click('undo-card');key('2');
  assert.equal(api.session.finished,true);
  assert.equal(store.getItem('vocab-master-v1'),snapshot);
  assert.equal(api.state.wrong['demo:word0'].miss,1);
});

test('daily review offers the remainder of a 50-word batch and starts it without repeating saved words',()=>{
  const {api,main,key,start,click}=dailyReview(pkg.words);
  start('cards');
  for(let i=0;i<50;i++) key('3');
  assert.match(main.innerHTML,/남은 복습 10개 이어서/);
  const first=new Set(api.session.items.map(item=>item.word));
  click('review-more');
  assert.equal(api.session.items.length,10);
  assert.ok(api.session.items.every(item=>!first.has(item.word)));
  for(let i=0;i<10;i++) key('3');
  assert.doesNotMatch(main.innerHTML,/남은 복습/);
});

test('review quiz remembers mode, uses card scheduling, and Enter advances to an ungraded retry',()=>{
  const {api,main,context,key,start,today,store}=dailyReview(pkg.words,2);
  start('quiz');
  assert.match(context.reviewPicker(2),/value="quiz" data-last/);
  const s=api.session;
  const pick=right=>{const q=s.questions[s.index];key(String(1+q.choices.findIndex(v=>(v===q.answer)===right)));};
  const [miss,hit]=s.questions;
  pick(false);
  assert.equal(s.questions.length,3);
  key('Enter');pick(true);
  assert.equal(api.state.known['demo:'+hit.word[0]],true);
  assert.equal(api.state.review['demo:'+hit.word[0]].due,Core.addDays(today,7));
  assert.equal(api.state.review['demo:'+miss.word[0]].due,Core.addDays(today,1));
  context.nextQuiz(s);
  assert.equal(s.questions[2].word,miss.word);
  const snapshot=store.getItem('vocab-master-v1');
  pick(false);key('Enter');
  assert.match(main.innerHTML,/첫 시도 2문제 중 1개 정답/);
  assert.equal(s.questions.length,3);
  assert.equal(store.getItem('vocab-master-v1'),snapshot);
  assert.equal(api.state.activity[today].studied,2);
});

test('cloze keeps identical retry, skips missing examples and continues with cards when needed',()=>{
  const words=[['apple','사과','명사','An apple a day.'],['book','책','명사','Read the book.'],['paper','종이']];
  const {api,main,context,start,click,store,today}=dailyReview(words);
  start('cloze');
  const s=api.session;
  assert.equal(s.questions.length,2);
  context.gradeCloze(true);context.nextCloze();
  const q=s.questions[1];
  s.input=q.cloze.answer;
  context.gradeCloze();context.nextCloze();
  assert.equal(api.state.review['demo:'+q.word[0]].step,2);
  assert.equal(s.questions[2],s.questions[0]);
  const snapshot=store.getItem('vocab-master-v1');
  s.input=s.questions[2].cloze.answer;
  context.gradeCloze();context.nextCloze();
  assert.equal(store.getItem('vocab-master-v1'),snapshot);
  assert.equal(api.state.activity[today].reviewed,2);
  assert.match(main.innerHTML,/남은 복습 1개 이어서/);
  click('review-more');
  assert.equal(api.session.type,'cards');
  assert.equal(api.session.items[0].word[0],'paper');
  assert.match(context.reviewPicker(1),/value="cloze" data-last/);
});

test('a wrong cloze answer hides the answer until the learner gives up, and records one miss',()=>{
  const words=[['apple','사과','명사','An apple a day.'],['book','책','명사','Read the book.']];
  const {api,main,context,start}=dailyReview(words);
  start('cloze');
  const s=api.session, q=s.questions[0], answer=q.cloze.answer;
  const reviewBefore=JSON.stringify(api.state.review['demo:'+q.word[0]]);
  s.input='zzz';context.gradeCloze();
  assert.equal(s.answered,false);
  assert.equal(s.tried,'zzz');
  assert.match(main.innerHTML,/다시 입력하거나 모르겠어요를 눌러 정답을 확인하세요/);
  assert.doesNotMatch(main.innerHTML.replace(/<input[^>]*>/g,''),new RegExp('>'+answer+'<'));
  assert.equal(JSON.stringify(api.state.review['demo:'+q.word[0]]),reviewBefore);
  s.input=answer;context.gradeCloze();
  assert.equal(s.answered,true);
  assert.match(main.innerHTML,/다시 시도해서 맞혔어요/);
  assert.equal(s.correct,0);
  assert.equal(s.missed.length,1);
  context.nextCloze();
  assert.equal(s.tries,0);
  s.input='zzz';context.gradeCloze();
  context.gradeCloze(true);
  assert.equal(s.skippedUnknown,true);
  assert.match(main.innerHTML,new RegExp('정답 <strong[^>]*>'+s.questions[1].cloze.answer));
});
