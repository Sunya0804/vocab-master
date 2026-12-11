'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const Core=require('../core.js');
const catalog=require('../js/german-progress-data.js');
const ids=['a1','a2','b1','b2','c1','c2'].map(l=>'german-'+l);
const packages=ids.map(id=>require('../packages/'+id+'.json'));
const [a1,a2,b1,b2,c1,c2]=ids;
const find=(pkg,head)=>packages.find(p=>p.id===pkg).words.find(w=>w[0]===head);
const bank=find(a1,'die Bank'), aka=(pkg,word=bank)=>Core.wordId(pkg,word), bankKey=Core.learningWordId(a1,bank);
const from=s=>Core.loadState({getItem:()=>JSON.stringify(s),setItem(){}});
const checkDay='2026-12-11', tomorrow='2026-12-12';

test('catalog derives 4,099 identical duplicated German cards, not article, POS, case or custom aliases',()=>{
  const validKeys=new Set(), learnedKeys=new Set(); let duplicatePositions=0;
  for(const {id,words} of packages) for(const word of words) {
    const item=catalog.lookup(id,word); const k=Core.learningWordId(id,word);
    if(item){duplicatePositions++;validKeys.add(k);assert.ok(catalog.get(k).books.includes(id));}
    assert.ok(!learnedKeys.has(k) || item);
    learnedKeys.add(k);
  }
  assert.equal(validKeys.size,4099);assert.equal(duplicatePositions,18085);
  assert.equal(learnedKeys.size,4371);
  assert.ok(ids.every(id=>Core.learningWordId(id,find(id,'die Bank'))===bankKey));
  assert.notEqual(Core.learningWordId(a1,['die Bank','다른 의미','명']),bankKey);
  assert.notEqual(Core.learningWordId(a1,['die Bank',bank[1],'동']),bankKey);
  assert.notEqual(Core.learningWordId(a1,['die bank',bank[1],bank[2]]),bankKey);
  assert.notEqual(Core.learningWordId(b1,find(b1,'der See')),Core.learningWordId(b1,find(b1,'die See')));
  assert.notEqual(Core.learningWordId('custom-222',bank),bankKey);
  assert.notEqual(Core.learningWordId('toeic',['bottle','병','명']),Core.learningWordId('suneung',['bottle','병','명']));
  assert.notEqual(aka(a1),aka(c2));
});

test('known/review and Today new counts carry across repeated lessons; uncheck and confusion do not resurrect',()=>{
  const state=Core.defaultState();
  Core.setLearningKnown(state,a1,bank,true,checkDay);
  assert.ok(Core.learningKnown(state,c2,bank));
  Core.markKnown(state,c2,bank,true,checkDay);
  assert.equal(state.activity[checkDay].learned,1);
  assert.equal(Object.keys(state.review).length,1);
  assert.equal(state.review[bankKey].pkg,c2);
  assert.equal(Core.learningStats(state,packages,{},{}).books[0].known, 1);
  assert.equal(Core.dueReviews(state,tomorrow).length,1);
  Core.recordConfused(state,b1,bank,tomorrow);
  assert.equal(Core.learningKnown(state,a1,bank),false);
  assert.equal(state.confused[bankKey].count,1);
  assert.equal(state.activity[tomorrow].learned,0);
  assert.equal(state.activity[tomorrow].reviewed,1);
  Core.setLearningKnown(state,a1,bank,true,tomorrow);
  assert.ok(Core.learningKnown(state,c2,bank));assert.equal(state.confused[bankKey],undefined);
  Core.setLearningKnown(state,c1,bank,false,tomorrow);
  assert.equal(Core.learningKnown(state,a2,bank),false);
  assert.equal(from(state).known[bankKey],undefined);
  assert.ok(Core.validLearningFields(state));
});
test('old backup raw payloads survive while conflicting records stay conservative and only one review is due',()=>{
  const s=Core.defaultState(), ash=aka(a1), bsh=aka(b1), csh=aka(c2);
  s.known[ash]=true; s.known[csh]=true; s.known['toeic:bottle']=true;
  s.review[ash]={pkg:a1,en:bank[0],step:4,due:'2026-12-30'};
  s.review[bsh]={pkg:b1,en:bank[0],step:1,due:'2026-12-10'};
  s.wrong[bsh]={pkg:b1,en:bank[0],ko:bank[1],pos:bank[2],ex:bank[3],exKo:bank[4],miss:2,streak:1};
  s.wrong[csh]={...s.wrong[bsh],pkg:c2,miss:3,streak:0};
  s.confused[csh]={pkg:c2,en:bank[0],ko:bank[1],count:2,streak:0};
  s.stars[ash]={pkg:a1,en:bank[0]};s.stars[csh]={pkg:c2,en:bank[0]};
  s.progress[a1+':0']={studied:true};s.activity[checkDay]={learned:4,reviewed:2,exam:3};
  const m=from(s);
  assert.equal(m.known[bankKey],undefined);
  assert.deepEqual(m.review[bankKey],s.review[bsh]);
  assert.equal(Core.dueReviews(m,checkDay).length,1);
  assert.equal(m.wrong[bankKey].miss,5);assert.equal(m.wrong[bankKey].streak,0);
  assert.deepEqual(m.stars,s.stars);
  assert.deepEqual(m.progress,s.progress);assert.deepEqual(m.activity,s.activity);
  assert.deepEqual(m.germanLegacy.review,s.review);
  assert.deepEqual(m.germanLegacy.wrong,s.wrong);
  assert.equal(m.known['toeic:bottle'],true);
  assert.equal(Core.validLearningFields(m),true);
  assert.deepEqual(from(m),m);
  Core.toggleStar(m,c2,bank);assert.ok(m.stars[ash]&&!m.stars[csh]);
  Core.setLearningKnown(m,a1,bank,true,checkDay);
  assert.ok(Core.learningKnown(from(m),c2,bank)); // archive does not reapply its old negative.
});
test('same-head different-sense legacy evidence stays in its original record and cannot propagate known',()=>{
  const state=Core.defaultState();
  state.known[aka(a2)]=true;
  state.wrong[aka(b2)]={pkg:b2,en:bank[0],ko:'다른 뜻',pos:'동',miss:1,streak:0};
  const m=from(state);
  assert.equal(m.known[bankKey],undefined);
  assert.equal(m.wrong[aka(b2)].ko,'다른 뜻');
  assert.equal(m.wrong[bankKey],undefined);
});
test('an old known-only backup seeds once, and old unresolved records without a schedule get a review',()=>{
  const s=Core.defaultState();s.known[aka(c1)]=true;s.known[aka(c2)]=true;
  const see=find(b1,'die See');
  s.wrong[aka(c2,see)]={pkg:c2,en:see[0],ko:see[1],pos:see[2],miss:2,streak:0};
  const m=from(s);
  assert.equal(Core.seedReviews(m,checkDay),2);
  assert.equal(Core.seedReviews(m,checkDay),0);
  assert.ok(Core.learningKnown(m,a1,bank));
  assert.equal(m.review[bankKey].pkg,c1);assert.equal(m.review[bankKey].due,tomorrow);
  assert.ok(Core.dueReviews(m,tomorrow).some(e=>e.en==='die See'));
  assert.equal(Core.learningKnown(m,b1,see),false);
});
test('merging two tabs does not double-learn or double-review the same cumulative word',()=>{
  const base=Core.defaultState(), l=from(base), r=from(base);
  Core.markKnown(l,a1,bank,true,checkDay);
  Core.markKnown(r,c2,bank,true,checkDay);
  const m=Core.mergeState(base,l,r);
  assert.equal(m.activity[checkDay].learned,1);
  const later=from(m), newest=from(m);
  Core.markKnown(later,a2,bank,true,tomorrow);
  Core.markKnown(newest,c1,bank,true,tomorrow);
  const result=Core.mergeState(m,later,newest);
  assert.equal(result.activity[tomorrow].reviewed,1);
  assert.equal(Object.keys(result.review).length,1);
  assert.equal(result.review[bankKey].step,1);
});
test('shared due row can use a different already-loaded level, without loading a duplicate review',()=>{
  const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  const start=Core.defaultState();
  Core.markKnown(start,a1,bank,true,Core.addDays(Core.localDay(),-1));
  const ctx=vm.createContext({document:{querySelector:()=>null},window:{},sourceState:start,fixture:[{id:a1,lang:'de-DE',name:'A1'},packages[5]]});
  for(const file of ['core.js','js/german-progress-data.js','js/shared.js'])vm.runInContext(read(file),ctx);
  const result=vm.runInContext(`Core=window.Core;builtins=fixture;state=sourceState;
    [isKnown('${c2}',fixture[1].words.find(w=>w[0]==='die Bank')),dueEntries().map(entry=>[entry.pkg,savedWord(entry)?.[0]])];`,ctx);
  assert.deepEqual(JSON.parse(JSON.stringify(result)),[true,[[c2,'die Bank']]]);
  assert.ok(Core.validLearningFields(start));
  const forged={review:{[bankKey]:{pkg:c2,en:'der See',due:checkDay,step:0}}};
  assert.equal(Core.validLearningFields(forged),false);
});
