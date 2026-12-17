'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('js/german-exam.js');
const levels=['a1','a2','b1','b2','c1','c2'];
const modules=['listen','read','write','speak'];
const limits={a1:9,a2:9,b1:8,b2:8,c1:8,c2:8};
const mockPath=(method,version,level)=>'questions/german-'+(method?'practice':'exam')+'/'+version+'/'+level+'.json';
const fold=s=>s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const numberIndependent=s=>fold(s.replace(/(?<![\p{L}\p{N}])\p{Nd}+(?:[.:,]\p{Nd}+)*(?![\p{L}\p{N}])/gu,' NUMBER '));
const load=p=>JSON.parse(read(p));
const setup=(env={})=>{ const c={window:{},...env}; vm.runInNewContext(source,c); return c.window.GermanExam; };
test('expanded route uses canonical two-digit round numbers and hard bounds',()=>{
  const api=setup();
  for(const l of levels){
    for(const m of modules){
      for(const n of [1,5,6,10,39,40]) assert.equal(api.route('#/exam/german/'+l+'/'+n+'/'+m).n,n);
      for(const n of [1,9,10,limits[l]*8]) {
        const row=api.route('#/exam/german/practice/'+l+'/'+m+'/'+n+'/teil-2');
        assert.equal(row.n,n); assert.equal(row.teil,2);
      }
      for(const n of ['00','01','0','41','40junk','100']) assert.equal(api.route('#/exam/german/'+l+'/'+n+'/'+m),null);
      assert.equal(api.route('#/exam/german/practice/'+l+'/'+m+'/'+(limits[l]*8+1)),null);
    }
  }
});
test('reader keeps old rounds usable if expanded assets are unavailable',async()=>{
  const hash='#/exam/german/a1/1/read', urls=[];
  const api=setup({window:{location:{hash},sessionStorage:{getItem:()=>null}},fetch:async url=>{
    urls.push(url);
    return url.includes('/v2/')?{ok:false}:{ok:true,json:async()=>load(mockPath(false,'v1','a1'))};
  }});
  assert.match(api.render(hash),/불러오고/);
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(api.render(hash),/시간 제한 없이 연습/);
  assert.match(api.render('#/exam/german/a1/40/read'),/새 회차를 불러오지 못했어요/);
  assert.deepEqual(urls,['./questions/german-exam/v2/a1.json','./questions/german-exam/v1/a1.json']);
});
test('existing grading opens canonical prompts from the preserved v1 banks',async()=>{
  const urls=[], real=setup();
  const ctx={window:{GermanExam:real},fetch:async url=>{
    urls.push(url);
    return {ok:true,json:async()=>load(url.slice(2))};
  }};
  const grading=read('js/german-grading.js').replace(/^import .*;$/gm,'').replace(/^export /gm,'');
  vm.runInNewContext(grading+'\nthis.lookup=promptFor;',ctx);
  for(const [mode,round] of [['mock',5],['practice',9]]){
    const bank=load(mockPath(mode==='practice','v1','a1'));
    assert.equal((await ctx.lookup({mode,round,level:'a1',module:'write',taskIndex:0})).prompt,bank.rounds[round-1].write[0].prompt);
    await assert.rejects(ctx.lookup({mode,round:round+1,level:'a1',module:'write',taskIndex:0}),/bad-task/);
  }
  assert.deepEqual(urls,['./questions/german-exam/v1/a1.json','./questions/german-practice/v1/a1.json']);
});
test('release banks preserve all original rounds, validate, and contain independent new source material',()=>{
  const api=setup();
  const globalSources=new Set();
  const numericShapes=new Set();
  // Legacy overlap, if any, is not a reason to invalidate an append-only change.
  for(const l of levels) for(const p of [false,true]) for(const old of load(mockPath(p,'v1',l)).rounds) {
    for(const m of modules) for(const row of old[m]) {
      globalSources.add(fold(row.text??row.prompt));
      numericShapes.add(numberIndependent(row.text??row.prompt));
    }
  }
  const all=[0,0];
  for(const l of levels) for(const p of [false,true]) {
    const old=load(mockPath(p,'v1',l)), bank=load(mockPath(p,'v2',l));
    assert.equal(bank.rounds.length,p?limits[l]*8:40);
    assert.equal(api.validate(bank,l,p),true,l+' invalid bank or per-module counts');
    assert.deepEqual({...bank,rounds:bank.rounds.slice(0,old.rounds.length)},old,l+' original rounds or metadata changed');
    assert.equal(new Set(bank.rounds.map(r=>fold(r.title))).size,bank.rounds.length,l+' duplicate round title');
    const part=r=>Number(/^(?:Teil\s+)?([1-5])(?:\.\d+)?\s*[·.:—–-]/i.exec(r.title.trim())?.[1]);
    all[Number(p)]+=bank.rounds.length;
    const expectedParts=m=>[...new Set(old.rounds[0][m].map(part))].sort();
    for(const [index,r] of bank.rounds.slice(old.rounds.length).entries()) for(const m of modules) {
      const loc=[l,p,index+old.rounds.length+1,m].join(':');
      assert.deepEqual([...new Set(r[m].map(part))].sort(),expectedParts(m),loc+' Teil coverage');
      for(const row of r[m]) {
        const s=fold(row.text??row.prompt);
        assert.ok(s,loc+' empty source');
        assert.ok(!globalSources.has(s),loc+' duplicate source: '+row.title+' | '+s.slice(0,120));
        globalSources.add(s);
        const shape=numberIndependent(row.text??row.prompt);
        assert.ok(!numericShapes.has(shape),loc+' source differs only by numbers: '+row.title);
        numericShapes.add(shape);
        if(row.items){
          const qids=new Set();
          for(const q of row.items) {
            const k=fold(q.q)+'|'+q.options.map(fold).sort().join('|');
            assert.ok(!qids.has(k),loc+' repeats a question: '+q.q);
            qids.add(k);
            assert.equal(new Set(q.options.map(fold)).size,q.options.length,loc+' equivalent options');
            assert.match(q.why,/[가-힣]/,loc+' missing Korean rationale');
          }
        } else {
          assert.ok(row.criteria.length>=2,loc+' missing self-check');
          assert.ok(row.criteria.every(x=>/[가-힣]/.test(x)),loc+' missing Korean criteria');
        }
      }
    }
  }
  assert.deepEqual(all,[240,400]);
});
