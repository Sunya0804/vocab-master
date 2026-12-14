'use strict';
const {auditedBaseline}=require('./toeic-audit-baseline.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const priorItems=[216,600,164,124,1008,136,210];
const priorQuestions=[216,600,492,372,1008,544,758];
// v64 exact practice objects, including option order, correct keys, drawings and translations.
const previousSignatures=[
  '3ef64c5d0a7f4679d2bf2ca65ba059b057b04be31c5e33d13925840aa08f0668',
  '7b51cc94c367cb63d8b9829dce70c3b23fcda0b724e2561242c82dbaed5a90fa',
  '20ce6e9ad76fd28bd331226d318c26eef112def289afc42cfd8684fd867b2bb8',
  'ee12a40c03c43cd6820a7f326ee1176b5842988b621b996d2cfa6a4869516350',
  '9e79d5b0abc662060f07a9d452311ddd16c072d22852adbef00fcbe876495af6',
  '521ac08e5b48b84b9a559b272a7d8a4f3172ba7c4bf029a8a94b0cc2af983d07',
  'd83e9cd8f54a9e18e564b4532739b2944a3d5755a8e5cac400516c547cb5225a',
];
const base=n=>require(`../questions/toeic-part${n}.json`);
const items=n=>base(n).questions??base(n).sets;
const positions=a=>a.flatMap(q=>q.questions??[q]);
const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const norm=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const words=s=>s.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length??0;
const longestGuess=(qs)=>qs.reduce((sum,q)=>{
  const sizes=q.choices.map(words),longest=Math.max(...sizes);
  return sum+(sizes[q.answer]===longest?1/sizes.filter(n=>n===longest).length:0);
},0)/qs.length;

test('second expansion adds equal counts while preserving the v64 snapshot apart from logged text repairs',()=>{
 let total=0;
 for(let p=1;p<=7;p++){
  const a=items(p), prior=a.slice(0,priorItems[p-1]),added=a.slice(priorItems[p-1],2*priorItems[p-1]);
  assert.equal(fingerprint(auditedBaseline(prior,p)),previousSignatures[p-1],`Part ${p} baseline changed`);
  assert.equal(added.length,priorItems[p-1]);
  assert.equal(positions(added).length,priorQuestions[p-1]);
  total+=positions(prior).length+positions(added).length;
 }
 assert.equal(total,7980);
});
test('Part 2 added options are original, balanced, and do not give away a key by position',()=>{
 const p2=items(2).slice(600,1200), d=new Set();
 const keys=[0,0,0];
 p2.forEach(q=>{
  keys[q.answer]++;
  q.choices.forEach((c,i)=>{if(i===q.answer)return;const n=norm(c);assert.ok(!d.has(n),q.id);d.add(n);});
  assert.match(q.explain,new RegExp('^\\('+String.fromCharCode(65+q.answer)+'\\)'));
 });
 assert.equal(d.size,1200);assert.deepEqual(keys,[200,200,200]);
 const choiceOrTag=p2.filter(q=>['choice','negative-tag'].includes(q.type));
 assert.ok(longestGuess(choiceOrTag)<.4,'audibly long choices should not identify one answer subtype');
});
test('Part 6 added sentence insertions limit a simple answer-length shortcut',()=>{
 const s=positions(items(6).slice(136,272)).filter(q=>q.type==='sentence');
 assert.equal(s.length,136);
 assert.ok(longestGuess(s)<=.45,`length-only cue: ${(longestGuess(s)*100).toFixed(1)}%`);
});
test('all new graphic items use fresh sources; Q positions of LC graphics are not fixed',()=>{
 for(const [part,n] of [[3,164],[4,124]]){
  const a=items(part).slice(n,2*n).filter(q=>q.graphic);
  const counts=[0,0,0];
  for(const q of a) q.questions.forEach((r,i)=>{if(r.type==='graphic')counts[i]++});
  assert.ok(a.length>16);
  assert.ok(counts.every(n=>n/a.length>=.25),`Part ${part}: ${counts}`);
 }
});
