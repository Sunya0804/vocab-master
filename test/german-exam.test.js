'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const context={window:{}};
vm.runInNewContext(read('js/german-exam.js'),context);
const api=context.window.GermanExam;
const stages=['A1','A2','B1','B2','C1','C2'];
const specs={
  A1:[15,15,2,3],
  A2:[20,20,2,3],
  B1:[30,30,3,3],
  B2:[30,30,2,2],
  C1:[30,30,2,2],
  C2:[30,30,2,2]
};
const fold=s=>s.toLowerCase().replace(/\s+/g,' ').trim();
const sources=new Set(), turns=new Set();
for(const level of stages) test(level+' contains five complete, independently sourced practice mocks',()=>{
  const b=JSON.parse(read('questions/german-exam/v1/'+level.toLowerCase()+'.json'));
  assert.equal(api.validate(b,level.toLowerCase(),false,true),true);
  assert.equal(new URL(b.source).hostname.split('.').slice(-2).join('.'),'goethe.de');
  assert.equal(new Set(b.rounds.map(r=>r.title)).size,5);
  for(const round of b.rounds){
    const count=key=>round[key].reduce((sum,g)=>sum+g.items.length,0);
    assert.deepEqual([count('listen'),count('read'),round.write.length,round.speak.length],specs[level]);
    for(const key of ['listen','read']){
      for(const g of round[key]){
        const k=fold(g.text);
        assert.ok(!sources.has(k),'duplicate source: '+level+' '+g.title);
        sources.add(k);
        const questions=new Set();
        for(const q of g.items){
          const qk=fold(q.q)+'|'+q.options.map(fold).sort().join('|');
          assert.ok(!questions.has(qk),'duplicate item inside source: '+level+' '+g.title);
          questions.add(qk);
          assert.equal(new Set(q.options.map(fold)).size,q.options.length);
          assert.match(q.why,/[가-힣]/);
        }
      }
    }
    for(const t of [...round.write,...round.speak]){
      const k=fold(t.prompt);assert.ok(!turns.has(k),'duplicated open task: '+level+' '+t.title);turns.add(k);
      assert.ok(t.criteria.length>=2);
      assert.ok(t.criteria.every(c=>/[가-힣]/.test(c)));
    }
  }
});
test('German route and nav are separate from TOEIC, grammar and conversation',()=>{
  assert.equal(api.isRoute('#/exam/german/a1/1/read'),true);
  for(const hash of ['#/exam', '#/exam/mock/1', '#/exam/grammar', '#/exam/conversation', '#/exam/germana'])
    assert.equal(api.isRoute(hash),false);
  const w={window:{}};vm.runInNewContext(read('js/learning-ui.js'),w);
  const nav=w.window.LearningUI.nav('german');
  const titles=Array.from(nav.matchAll(/>([^<]+)<\/a>/g),x=>x[1]);
  assert.deepEqual(titles,['토익','독일어','문법','회화']);
  assert.match(nav,/href="#\/exam\/german" aria-current="page"/);
  assert.match(read('sw.js'),/vocab-master-de-exam-v1/);
  assert.match(read('index.html'),/js\/german-exam\.js/);
});
