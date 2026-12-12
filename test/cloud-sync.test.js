'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../core.js');
const bank = require('../js/learning-bank.js')({storage:() => ({getItem:() => null})});
const {merge,valid,split,join,limit} = require('../js/cloud-merge.js');

function blank() {
  return {
    state:{...Core.defaultState(),settings:{autoSpeak:false}},
    exam:{answers:{}}, mock:{attempts:[],progress:{}}, extraPractice:bank.exportBackup()
  };
}
const book = n => ({id:'custom-'+n,name:'단어장 '+n,words:[['word','단어']]});
const attempt = (test,at) => ({test,at,answers:{1:1},lc:1,rc:0});
const wrong = miss => ({pkg:'demo',en:'word',ko:'단어',miss,streak:0});

test('cloud: independent Days and overlapping progress on two devices converge', () => {
  const base = blank(), a = blank(), b = blank();
  a.state.progress = {'demo:0':{studied:true},'demo:1':{best:90}};
  b.state.progress = {'demo:1':{studied:true,best:70},'demo:2':{best:60}};
  const result = merge(base,a,b);
  assert.deepEqual(result.state.progress,{'demo:0':{studied:true},'demo:1':{best:90,studied:true},'demo:2':{best:60}});
  assert.deepEqual(merge(b,b,result),result);
  assert.equal(a.state.progress['demo:1'].studied,undefined);
});

test('cloud: same word retains higher counters and intact review schedule', () => {
  const a = blank(), b = blank(), id = 'demo:word';
  a.state.wrong[id] = {...wrong(3),streak:1};
  b.state.wrong[id] = wrong(5);
  a.state.review[id] = {pkg:'demo',en:'word',step:1,due:'2026-12-05'};
  b.state.review[id] = {...a.state.review[id],step:2,due:'2026-12-09'};
  const result = merge(blank(),a,b);
  assert.deepEqual(result.state.wrong[id],{...wrong(5),streak:1});
  assert.deepEqual(result.state.review[id],b.state.review[id]);
});

test('cloud: unilateral deletions propagate both ways, simultaneous edits survive deletion', () => {
  const base = blank();
  base.state.known = {'test:a':true,'test:b':true};
  base.state.wrong['demo:word'] = wrong(1);
  base.state.custom.push(book(1));
  base.mock.attempts.push(attempt(2,3));
  base.extraPractice.banks.grammar.answers['gr-topic-001'] = {attempts:1,lastCorrect:false};
  const a = structuredClone(base), b = structuredClone(base);
  delete a.state.known['test:a'];
  delete b.state.known['test:b'];
  a.state.custom = [];
  b.mock.attempts = [];
  b.extraPractice.banks.grammar.answers = {};
  a.state.wrong = {};
  b.state.wrong['demo:word'] = wrong(2);
  for (const merged of [merge(base,a,b),merge(base,b,a)]) {
    assert.deepEqual(merged.state.known,{});
    assert.deepEqual(merged.state.custom,[]);
    assert.deepEqual(merged.mock.attempts,[]);
    assert.deepEqual(merged.extraPractice.banks.grammar.answers,{});
    assert.deepEqual(merged.state.wrong['demo:word'],wrong(2));
  }
});

test('cloud: first login unions books, cloze, exam, mock and grammar records', () => {
  const a = blank(), b = blank();
  a.state.custom.push(book(1));
  b.state.custom.push(book(2));
  b.state.daily.goal = 50;
  b.state.settings.autoSpeak = true;
  b.state.clozeUnknown['demo:word'] = {...wrong(1),pos:'',ex:'One word.',exKo:'',sense:''};
  a.exam = Core.recordExamAnswer(a.exam,'p5-1',true,1);
  b.exam = Core.recordExamAnswer(b.exam,'p5-2',false,2);
  a.mock.attempts.push(attempt(250,3));
  b.mock.attempts.push(attempt(150,2),attempt(250,3));
  a.extraPractice.banks.grammar.answers['gr-topic-001'] = {attempts:2,lastCorrect:true};
  b.extraPractice.banks.grammar.answers['gr-topic-002'] = {attempts:1,lastCorrect:false};
  const result = merge(null,a,b);
  assert.ok(valid(result));
  assert.equal(result.state.custom.length,2);
  assert.equal(result.state.daily.goal,50);
  assert.equal(result.state.settings.autoSpeak,true);
  assert.deepEqual(result.state.clozeUnknown,b.state.clozeUnknown);
  assert.equal(Object.keys(result.exam.answers).length,2);
  assert.deepEqual(result.mock.attempts,b.mock.attempts);
  assert.equal(Object.keys(result.extraPractice.banks.grammar.answers).length,2);
  assert.deepEqual(merge(result,result,result),result);
});

test('cloud: exam keeps first and latest grades, mock draft merges answers per question', () => {
  const base = blank();
  base.exam = Core.recordExamAnswer(base.exam,'p1-1',false,1);
  const a = structuredClone(base), b = structuredClone(base);
  a.exam = Core.recordExamAnswer(Core.recordExamAnswer(a.exam,'p1-1',false,2),'p1-1',false,3);
  b.exam = Core.recordExamAnswer(b.exam,'p1-1',true,4);
  a.mock.progress[1] = {answers:{1:2},section:'lc',unit:1,rcEndsAt:null};
  b.mock.progress[1] = {...a.mock.progress[1],answers:{2:3},unit:2};
  const result = merge(base,a,b);
  assert.deepEqual(result.exam.answers['p1-1'],{tries:3,first:false,correct:true,at:4});
  assert.deepEqual(result.mock.progress[1],{...b.mock.progress[1],answers:{1:2,2:3}});
});

test('cloud: invalid remote snapshots and missing parts cannot clear local data', () => {
  const local = blank();
  local.state.known['demo:word'] = true;
  const broken = blank();
  broken.state.wrong['demo:word'] = wrong(-1);
  for (const remote of [null,{},broken,{...blank(),mock:{}},{...blank(),extraPractice:null}]) {
    assert.deepEqual(merge(structuredClone(local),local,remote),local);
  }
  const {counts,parts} = split(local);
  delete parts['state-0'];
  assert.throws(() => join(counts,parts),/Missing part/);
});

test('cloud: large multilingual profile round-trips in bounded Firestore documents', t => {
  const data = blank();
  for (let i = 0; i < 12000; i++) {
    const en = 'word'+i;
    data.state.known['demo:'+en] = true;
    data.state.review['demo:'+en] = {pkg:'demo',en,step:3,due:'2026-12-12'};
  }
  data.state.custom.push({...book(1),words:Array.from({length:20000},(_,i) =>
    ['word'+i,'한글 뜻 𐐀','명사','A short example.','짧은 예문이에요.'])});
  for (let i = 1; i <= 2200; i++) data.exam.answers['p5-'+i] = {correct:true,at:i,tries:2,first:false};
  const answers = Object.fromEntries(Array.from({length:200},(_,i) => [i+1,i%4]));
  for (let i = 0; i < 600; i++) data.mock.attempts.push({...attempt(i%300+1,i),answers});
  for (const [key,prefix] of [['grammar','gr'],['conversation','cv']]) {
    for (let i = 1; i <= 999; i++) data.extraPractice.banks[key].answers[prefix+'-topic-'+String(i).padStart(3,'0')] =
      {attempts:3,lastCorrect:true};
  }
  assert.ok(valid(data));
  assert.ok(JSON.stringify(data).length < 5*1024*1024);
  const {counts,parts} = split(data);
  assert.ok(counts.custom > 1 && counts.state > 1 && counts.mock > 1);
  const sizes = Object.fromEntries(Object.entries(parts).map(([id,text]) => [id,Buffer.byteLength(text)]));
  t.diagnostic('UTF-8 bytes: '+JSON.stringify(sizes));
  for (const size of Object.values(sizes)) assert.ok(size <= limit && size + 1024 < 1024*1024);
  assert.deepEqual(join(counts,parts),data);
});
