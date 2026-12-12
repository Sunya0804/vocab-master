'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Core=require('../core.js'),src=fs.readFileSync(path.join(__dirname,'../js/mock.js'),'utf8');
const mk=()=>{const v=new Map();return {getItem:k=>v.get(k)??null,setItem:(k,s)=>v.set(k,s),removeItem:k=>v.delete(k)}};
const old='vocab-master-mock',fresh='vocab-master-mock-wave2';
const legacy1={test:142,at:1,answers:{'1':0},lc:1,rc:0};
const legacy2={test:145,at:3,answers:{'2':1},lc:1,rc:0};
const draft={answers:{'12':2},section:'lc',unit:0,rcEndsAt:null,revision:1};
const coreContext=storage=>vm.createContext({Core,storage,toast:e=>{throw Error(e)},normal:JSON.stringify});
test('legacy tab can overwrite its own snapshot without losing v67 attempt or draft',()=>{
 const storage=mk(),ctx=coreContext(storage);
 storage.setItem(old,JSON.stringify({attempts:[legacy1],progress:{}}));
 vm.runInContext(src+';mockState=loadMockState()',ctx);
 ctx.draft=draft;
 vm.runInContext("mockState.progress[146]=draft;saveMockState(146);",ctx);
 assert.deepEqual(JSON.parse(storage.getItem(old)),{attempts:[legacy1],progress:{}});
 // An already-open v66 tab writes the whole legacy key from an earlier snapshot.
 storage.setItem(old,JSON.stringify({attempts:[legacy1,legacy2],progress:{}}));
 assert.deepEqual(JSON.parse(vm.runInContext('normal(loadMockState())',ctx)),{attempts:[legacy1,legacy2],progress:{146:draft}});
 assert.deepEqual(JSON.parse(storage.getItem(fresh)),{attempts:[],progress:{146:draft}});
});
test('mixed mock backup restores each range separately and existing order and answers round trip',()=>{
 const storage=mk(),ctx=coreContext(storage), value={attempts:[legacy1,{...legacy2,test:Core.mockTestCount}],progress:{145:draft,146:draft}};
 ctx.value=value;
 vm.runInContext(src+';replaceMockState(value)',ctx);
 assert.deepEqual(JSON.parse(storage.getItem(old)),{attempts:[legacy1],progress:{145:draft}});
 assert.deepEqual(JSON.parse(vm.runInContext('normal(loadMockState())',ctx)),value);
});
test('legacy backup cannot erase new mocks, and a current explicit replacement still can',()=>{
 const storage=mk(),ctx=coreContext(storage), current={attempts:[legacy1,{...legacy2,test:Core.mockTestCount}],progress:{146:draft}};
 const oldBackup={attempts:[legacy2],progress:{145:draft}};
 Object.assign(ctx,{current,oldBackup});
 vm.runInContext(src,ctx);
 const merged=JSON.parse(vm.runInContext('normal(mergeMockBackup(oldBackup,undefined,current))',ctx));
 assert.equal(merged.attempts[0].test,145);
 assert.equal(merged.attempts[1].test,Core.mockTestCount);
 assert.deepEqual(merged.progress,{145:draft,146:draft});
 assert.deepEqual(JSON.parse(vm.runInContext('normal(mergeMockBackup(oldBackup,3,current))',ctx)),oldBackup);
});
test('round 201+ saves are invisible to the round-200 partition and survive an older backup',()=>{
 const storage=mk(),ctx=coreContext(storage),latest='vocab-master-mock-wave3';
 const earlier={...legacy1,test:146}, later={...legacy2,test:201};
 const value={attempts:[earlier,later],progress:{200:draft,300:draft}};
 const backup={attempts:[{...earlier,test:147}],progress:{200:draft}};
 Object.assign(ctx,{value,backup});
 vm.runInContext(src+';replaceMockState(value);mockState=loadMockState();saveMockState(201)',ctx);
 assert.deepEqual(JSON.parse(storage.getItem(fresh)),{attempts:[earlier],progress:{200:draft}});
 assert.deepEqual(JSON.parse(storage.getItem(latest)),{attempts:[later],progress:{300:draft}});
 const merged=JSON.parse(vm.runInContext('normal(mergeMockBackup(backup,2,loadMockState()))',ctx));
 assert.deepEqual(merged,{attempts:[...backup.attempts,later],progress:{200:draft,300:draft}});
 assert.deepEqual(JSON.parse(vm.runInContext('normal(mergeMockBackup(backup,3,loadMockState()))',ctx)),backup);
});

// Independent VM globals model tabs sharing only localStorage and the clock.
const fixture = require('./fixtures/mock-1.json');
const deadline = 10000;
const rcDraft = {section:'rc',unit:0,answers:{},rcEndsAt:deadline};
function mockTab(storage, now = deadline, navigator = {}) {
  const events = [], timers = [], location = {hash:'#/exam/mock/1'};
  const ctx = vm.createContext({
    Core, storage, navigator, location, fixture, supportsSpeech:false,
    Date:class extends Date { static now() { return now; } },
    toast:msg => events.push(msg), noteActivity:kind => events.push(kind),
    render:()=>{}, confirm:()=>true, back:()=>'', intro:()=>'', escape:String,
    clearInterval, clearTimeout, setTimeout:fn=>timers.push(fn),
    setInterval:fn=>timers.push(fn), document:{getElementById:()=>null},
    window:{scrollTo(){}}, AppSounds:{complete:()=>events.push('complete')}
  });
  const run = code => vm.runInContext(code,ctx);
  run(src);
  run(`mockState=loadMockState();
    Object.assign(mockBanks[1],mockUnits(fixture),{status:'ready'});
    mockRun={test:1,route:location.hash};
    refreshMock=()=>{};`);
  return {run, events, location, timers};
}
function seedMock(progress=rcDraft,attempts=[]) {
  const storage=mk();
  storage.setItem(old,JSON.stringify({attempts,progress:{1:progress}}));
  return storage;
}
const disk = storage => JSON.parse(storage.getItem(old));

test('two tabs keep old results and new attempts for the same round, including a stale save', async () => {
  const storage=seedMock(rcDraft,[legacy1]), a=mockTab(storage), b=mockTab(storage);
  await a.run('submitMock(1,true)');
  await b.run('startMock(1)');
  const id=b.run('progressOf(1).attemptId');
  assert.ok(id);
  assert.deepEqual(disk(storage).attempts.map(x=>x.test),[142,1]);
  assert.equal(disk(storage).progress[1].attemptId,id);
  await b.run('submitMock(1,true)');
  const saved=disk(storage);
  assert.deepEqual(saved.attempts[0],legacy1);
  assert.deepEqual(saved.attempts.map(x=>x.test),[142,1,1]);
  assert.equal(saved.attempts[2].attemptId,id);
  assert.notEqual(saved.attempts[1].attemptId,id);
  assert.ok(Core.validMockState(saved));
});

test('serialized writes keep both independent attempts and do not delete another draft', async () => {
  let queue=Promise.resolve();
  const navigator={locks:{request:(name,fn)=>queue=queue.then(fn)}};
  const storage=mk(), a=mockTab(storage,deadline,navigator), b=mockTab(storage,deadline,navigator);
  await Promise.all([a.run('startMock(1)'),b.run('startMock(1)')]);
  await queue;
  const id=b.run('progressOf(1).attemptId');
  a.run('submitMock(1,true)');
  await queue;
  assert.equal(disk(storage).progress[1].attemptId,id);
  b.run('submitMock(1,true)');
  await queue;
  assert.equal(new Set(disk(storage).attempts.map(x=>x.attemptId)).size,2);
  assert.deepEqual(disk(storage).progress,{});
});

test('two tabs resuming a legacy RC draft cannot duplicate or reopen its submission', async () => {
  const storage=seedMock(), a=mockTab(storage), b=mockTab(storage);
  await a.run('submitMock(1,true)');
  await b.run('saveMockState(1)');
  assert.deepEqual(disk(storage).progress,{});
  await b.run('submitMock(1,true)');
  assert.equal(disk(storage).attempts.length,1);
  assert.ok(disk(storage).attempts[0].attemptId);
});

for (const offset of [-1,0,1]) test('RC answer at deadline '+offset+' ms', () => {
  const storage=seedMock(), {run,events,timers}=mockTab(storage,deadline+offset);
  run('startMockClock(1);answerMock(101,2)');
  if (offset<0) {
    assert.equal(disk(storage).progress[1].answers[101],2);
    assert.deepEqual(events,['exam']);
  } else {
    run('answerMock(101,1)');
    timers.forEach(fn=>fn());
    assert.deepEqual(events.filter(x=>x==='exam'||x==='complete'),['complete']);
    assert.deepEqual(disk(storage).attempts.map(x=>x.answers),[{}]);
  }
});

for (const automatic of [true,false]) test('failed '+(automatic?'timed':'manual')+' submission retains answers and retry commits once', () => {
  const storage=seedMock({...rcDraft,answers:{101:2}}), {run,events,location,timers}=mockTab(storage,deadline-Number(!automatic));
  const write=storage.setItem;
  storage.setItem=()=>{throw Error('quota')};
  run(automatic?'startMockClock(1);answerMock(101,1)':'submitMock(1)');
  timers.forEach(fn=>fn());
  assert.equal(location.hash,'#/exam/mock/1');
  assert.equal(run('progressOf(1).answers[101]'),2);
  assert.equal(disk(storage).progress[1].answers[101],2);
  assert.equal(disk(storage).attempts.length,0);
  assert.match(run('renderMock(1)'),/다시 제출/);
  assert.ok(events.some(s=>s.includes('저장하지 못')));
  assert.ok(!events.includes('complete'));
  storage.setItem=write;
  run('submitMock(1);submitMock(1)');
  assert.equal(location.hash,'#/exam/mock/1/result');
  assert.equal(disk(storage).attempts.length,1);
  assert.equal(disk(storage).attempts[0].answers[101],2);
  assert.deepEqual(disk(storage).progress,{});
});

test('queued timeout, repeated render and manual click share one write, including retry after a read failure', async () => {
  const storage=seedMock({...rcDraft,attemptId:'session-1'},[legacy1]);
  const read=storage.getItem, write=storage.setItem;
  let writes=0, locks=0;
  const navigator={locks:{request:(key,fn)=>{ locks++; return Promise.resolve().then(fn); }}};
  const {run,timers,events}=mockTab(storage,deadline,navigator);
  storage.getItem=()=>{throw Error('unavailable')};
  storage.setItem=(k,v)=>{writes++;write(k,v)};
  run('renderMock(1);renderMock(1)');
  const pending=run('answerMock(101,2)');
  timers.forEach(fn=>fn());
  run('submitMock(1)');
  await pending;
  assert.equal(locks,1);
  assert.equal(writes,0);
  assert.match(run('renderMock(1)'),/다시 제출/);
  storage.getItem=read;
  await run('submitMock(1)');
  assert.equal(writes,1);
  assert.deepEqual(disk(storage).attempts.map(x=>x.test),[142,1]);
  assert.equal(events.filter(x=>x==='complete').length,1);
});

test('both introductions explain elapsed time and review summaries grade individual LC items', () => {
  const {run}=mockTab(seedMock({...draft,section:'rc-intro'}));
  for (const screen of ['renderMockIntro(1)','renderMock(1)'])
    assert.match(run(screen),/RC 75분은 화면을 나가도 계속 흘러요/);
  run('const renderExamScript=()=>"", renderSetScript=()=>"", EXAM_TYPES={}');
  for (const no of [1,7,32]) {
    const review=answers=>run('renderMockReview(1,mockBanks[1].items['+no+'].unit,'+answers+')').match(/<summary>(.*?)<\/summary>/s)[1];
    assert.match(review('{'+no+':mockBanks[1].items['+no+'].storedAnswer}'),new RegExp(no+'번 정답'));
    assert.match(review('{}'),new RegExp(no+'번 오답'));
  }
});
