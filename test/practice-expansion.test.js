'use strict';
const {auditedBaseline}=require('./toeic-audit-baseline.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const baseline=[108,300,82,62,504,68,105];
const baselinePositions=[108,300,246,186,504,272,379];
// Complete original parsed objects are fingerprinted, not just ID/answer pairs.
// They retain account history keys, array order, answers, images and audio.
const originalSignatures=[
  'ca97f89f868b98715e52cae1ef959d4a20ce7c6286c71f012f9b72c45728bbe1',
  '4f54118ec593cb3336182abea678b5afe7efb681171a9eb4acae98cdefdaef97',
  '18cc39ccf3055ad017d0abcec70a2eca5e47f3dc69ee3a968e4ed9c7b195d2af',
  '6b251e11a743d00e613ced329a9623b4070614929f270dfe0a008ae1c255f47e',
  'f0bdbb7e0f3075671d7c10382fe4903ed341dfcf39939349509b2f646d6aa80a',
  '41f29bdb7cf944368daaa3409ce2b25c575f5f000fd7b708d7644f5b4586751c',
  '12e77ab0ec79310c4d0b0eb1fba89956a76609630ff9cb633f2aec1b5dd253c6',
];
const bank=p=>{
  const json=JSON.parse(fs.readFileSync(path.join(__dirname,'..','questions',`toeic-part${p}.json`),'utf8'));
  return json.questions||json.sets;
};
const slots=a=>a.reduce((n,q)=>n+(q.questions?.length??1),0);
test('all seven practice banks have twice their baseline content with original items verified apart from logged text repairs',()=>{
  let all=0;
  for (let p=1;p<=7;p++) {
    const a=bank(p),n=baseline[p-1],m=baselinePositions[p-1];
    assert.equal(a.length,n*8,`Part ${p} entries`);
    assert.equal(slots(a.slice(n,n*2)),m,`Part ${p} new graded positions`);
    const hash=createHash('sha256').update(JSON.stringify(auditedBaseline(a.slice(0,n),p))).digest('hex');
    assert.equal(hash,originalSignatures[p-1],`Part ${p} original data`);
    a.forEach((q,i)=>assert.equal(q.id,`p${p}-${String(i+1).padStart(3,'0')}`));
    all+=slots(a);
  }
  assert.equal(all,15960);
});
test('new Part 2 spreads keys evenly, retains type mix and uses unique prompts',()=>{
  const a=bank(2),n=baseline[1],more=a.slice(n,n*2);
  const norm=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const count=(a,k)=>a.reduce((acc,q)=>(acc[q[k]]=(acc[q[k]]||0)+1,acc),{});
  assert.equal(new Set(a.map(q=>norm(q.q))).size,a.length);
  assert.deepEqual(count(a.slice(0,n),'type'),count(more,'type'));
  assert.deepEqual(count(more,'answer'),{0:100,1:100,2:100});
  const foils=more.flatMap(q=>q.choices.filter((_,i)=>i!==q.answer).map(norm));
  assert.equal(new Set(foils).size,600,'new distractors are not reused');
  for(const q of more){
    assert.equal(new Set(q.choices.map(norm)).size,3,`Part 2 distinct options: ${q.id}`);
    assert.equal(new Set(q.ko.choices).size,3,`Part 2 distinct translations: ${q.id}`);
    assert.match(q.explain,new RegExp('^\\('+String.fromCharCode(65+q.answer)+'\\)'));
  }
});
test('every additional graded position has a valid unique persistent ID and is independently scored',()=>{
  const Core=require('../core.js');
  const records={};
  const totalHistory={answers:records};
  for(let p=1;p<=7;p++){
    const entries=bank(p),N=baseline[p-1],setMode=![1,2,5].includes(p);
    const before=entries.slice(0,N),added=entries.slice(N);
    const allIds=items=>items.flatMap(q=>q.questions?q.questions.map((_,i)=>`${q.id}-${i+1}`):[q.id]);
    const a=allIds(before),b=allIds(added);
    for (const [i,id] of a.entries()) {
      assert.ok(!Object.hasOwn(records,id),id);
      records[id]={correct:i%3===0,first:i%2===0,at:i,tries:2};
    }
    const stats=(items)=>setMode?Core.examSetStats(items,records):Core.examStats(items,records);
    const old=stats(entries);
    assert.equal(old.solved,a.length);
    for (const id of b) {
      assert.ok(!Object.hasOwn(records,id),id);
      records[id]={correct:true,first:false,at:2000,tries:2};
    }
    const newStats=stats(entries);
    assert.equal(newStats.solved,a.length+b.length);
    assert.equal(newStats.correct,old.correct+b.length);
    assert.equal(stats(before).firstAccuracy,old.firstAccuracy);
  }
  assert.ok(Core.validExamState(totalHistory));
  assert.equal(Object.keys(records).length,15960);
});
const words=s=>s.join(' ').trim().split(/\s+/).filter(Boolean).length;
test('added reading passages retain established TOEIC practice lengths and document structure',()=>{
  for(const set of bank(6).slice(68)){
    assert.ok(set.paragraphs.length>=2&&set.paragraphs.length<=4,set.id);
    const n=words(set.paragraphs);
    assert.ok(n>=100&&n<=160,`${set.id} ${n} words / 100–160`);
  }
  for(const set of bank(7).slice(105)){
    const n=words(set.passages.flatMap(p=>[
      ...(p.heading||[]),...(p.body||[]),...(p.lines||[]).map(l=>l.t),...(p.table||[]).flat()
    ]));
    const bounds=set.setType==='triple'?[400,550]:set.setType==='double'?[300,420]:{2:[80,150],3:[150,220],4:[200,280]}[set.questions.length];
    assert.ok(n>=bounds[0]&&n<=bounds[1],`${set.id} ${n} words / ${bounds.join('–')}`);
    if(set.setType!=='single') assert.ok(set.questions.filter(q=>q.crossRef).length>=(set.setType==='triple'?2:1),set.id);
    for(const p of set.passages){
      if(p.type==='text')assert.ok(p.lines.length>=6&&p.lines.length<=8&&new Set(p.lines.map(l=>l.name)).size===2,set.id);
      if(p.type==='chat')assert.ok(p.lines.length>=8&&p.lines.length<=12&&new Set(p.lines.map(l=>l.name)).size>=3,set.id);
    }
  }
});
