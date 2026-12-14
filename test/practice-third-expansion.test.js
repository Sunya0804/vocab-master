'use strict';
const {auditedBaseline}=require('./toeic-audit-baseline.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const counts=[432,1200,328,248,2016,272,420];
const qcounts=[432,1200,984,744,2016,1088,1516];
const baseline=[
  "204586d66cfd163e2616919b15428c92e8857b2ac33ee8529f7bf1ee5a5f9d69",
  "828d45ad191f2ed0cea29bf93d6122856cc3b26e36ba2523048455083b78ad5b",
  "c37b8455b8d1e0f05accc06e43dd004945dbe4cd0a76b7ba220680b1515df4a8",
  "35f1ed7f51d9c58cfbe40398ec90848fd795ed57bf39ded38d29d91296eb444e",
  "6eceefaae66151367efdc3582e1b152453687871ba652e67e37150c4a84d073e",
  "13b5d26a5ae7430d4605f401ff64e1d6238cf6318643ce3d753fc16f086991a6",
  "033232978aea37678fa38bcad0e723dbd0d391df1e8b65e91869ba57de77ce0d"
];
const bank=p=>{const d=require(`../questions/toeic-part${p}.json`);return d.questions??d.sets};
const slot=a=>a.reduce((n,q)=>n+(q.questions?.length??1),0);
const sha=a=>createHash('sha256').update(JSON.stringify(a)).digest('hex');
const norm=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
test('third expansion doubles each part and verifies the v65 snapshot apart from logged text repairs',()=>{
  let total=0;
  for(let p=1;p<=7;p++){
    const a=bank(p),n=counts[p-1];
    assert.equal(sha(auditedBaseline(a.slice(0,n),p)),baseline[p-1],`Part ${p} v65 baseline`);
    assert.equal(a.length,2*n);
    assert.equal(slot(a.slice(n)),qcounts[p-1]);
    total+=slot(a);
  }
  assert.equal(total,15960);
});
test('third Part 2 addition has unique distractors and balanced correct keys',()=>{
  const a=bank(2).slice(1200), wrong=new Set(), pos=[0,0,0];
  for (const q of a){
    pos[q.answer]++;
    for (const [i,s] of q.choices.entries()){
      if(i===q.answer)continue;
      assert.ok(!wrong.has(norm(s)),q.id); wrong.add(norm(s));
    }
    assert.match(q.explain,new RegExp('^\\('+String.fromCharCode(65+q.answer)+'\\)'));
  }
  assert.equal(wrong.size,2400);assert.deepEqual(pos,[400,400,400]);
});
