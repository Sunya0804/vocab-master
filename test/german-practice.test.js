'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const specs={a1:[9,15,15,2,3],a2:[9,20,20,2,3],b1:[8,30,30,3,3],b2:[8,30,30,2,2],c1:[8,30,30,2,2],c2:[8,30,30,2,2]};
const parts=['listen','read','write','speak'];
const typeCounts={a1:[3,3,2,3],a2:[4,4,2,3],b1:[4,5,3,3],b2:[4,5,2,2],c1:[4,4,2,2],c2:[3,4,2,2]};
const partIndex=title=>Number(/^(?:Teil\s+)?([1-5])(?:\.\d+)?\s*[·.:—–-]/i.exec(title.trim())?.[1]);
const fold=s=>s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const ctx={window:{}};
vm.runInNewContext(read('js/german-exam.js'),ctx);
const api=ctx.window.GermanExam;
test('German practice level/part/set routes are disjoint from mocks',()=>{
  for(const [level,[size]] of Object.entries(specs)){
    const head='#/exam/german/practice/'+level;
    assert.equal(api.route(head).practice,true);
    for(const m of parts){
      assert.equal(api.route(head+'/'+m).n,null);
      assert.equal(api.route(head+'/'+m+'/'+size).module,m);
      assert.equal(api.route(head+'/'+m+'/teil-2').teil,2);
      assert.equal(api.route(head+'/'+m+'/'+size+'/teil-2').n,size);
      assert.equal(api.route(head+'/'+m+'/'+size+'/teil-2').teil,2);
      assert.equal(api.route(head+'/'+m+'/'+(size*8+1)),null);
    }
    assert.equal(api.route('#/exam/german/'+level+'/5/read').practice,false);
    assert.equal(api.route('#/exam/german/'+level+'/41/read'),null);
  }
  assert.match(read('sw.js'),/vocab-master-de-practice-v1/);
});
test('50 separate practice equivalents: counts, independent sources, keyed items and Korean guidance',()=>{
  const used=new Map(), mock=level=>JSON.parse(read('questions/german-exam/v1/'+level+'.json'));
  for(const level of Object.keys(specs)) for(const r of mock(level).rounds) for(const m of parts)
    for(const x of r[m]) used.set(fold(x.text??x.prompt),'mock '+level+' '+m+' '+r.title);
  const totals=[0,0,0,0];
  let sets=0;
  for(const [level,[size,...expected]] of Object.entries(specs)) {
    const data=JSON.parse(read('questions/german-practice/v1/'+level+'.json'));
    assert.equal(api.validate(data,level,true,true),true,level+' invalid schema or counts');
    assert.equal(data.rounds.length,size);
    assert.equal(new Set(data.rounds.map(r=>fold(r.title))).size,size);
    for(const [i,r] of data.rounds.entries()){
      sets++;
      for(const [j,m] of parts.entries()){
        const objective=j<2;
        const count=objective?r[m].reduce((sum,g)=>sum+g.items.length,0):r[m].length;
        assert.equal(count,expected[j],level+' '+(i+1)+' '+m);
        const tags=[...new Set(r[m].map(x=>partIndex(x.title)))].sort((a,b)=>a-b);
        assert.deepEqual(tags,Array.from({length:typeCounts[level][j]},(_,k)=>k+1),level+' '+(i+1)+' '+m+' Teil filter coverage');
        totals[j]+=count;
        for(const x of r[m]){
          const k=fold(x.text??x.prompt), origin=level+' '+(i+1)+' '+m+' '+x.title;
          assert.ok(!used.has(k),origin+' duplicates '+used.get(k));
          used.set(k,origin);
          if(objective) {
            const qids=new Set();
            for(const q of x.items){
              const key=fold(q.q)+'|'+q.options.map(fold).sort().join('|');
              assert.ok(!qids.has(key),origin+' repeats a question');
              qids.add(key);
              assert.equal(new Set(q.options.map(fold)).size,q.options.length,origin+' ambiguous choices');
              assert.match(q.why,/[가-힣]/,origin+' lacks Korean guidance');
            }
          } else {
            assert.ok(x.criteria.length>=2,origin+' needs self-check criteria');
            assert.ok(x.criteria.every(criterion=>/[가-힣]/.test(criterion)),origin+' lacks Korean criteria');
          }
        }
      }
    }
  }
  assert.equal(sets,50);
  assert.deepEqual(totals,[1275,1275,108,126]);
});
