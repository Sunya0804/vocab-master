'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const root=path.resolve(__dirname,'..'), read=f=>fs.readFileSync(path.join(root,f),'utf8');
const json=f=>JSON.parse(read(f)), flush=()=>new Promise(resolve=>setImmediate(resolve));
const prefix='vocab-master-german-mock-v1:';
const selectors={b2:2,c2:3};
const spec=level=>{
  const base='questions/german-practice/v2/'+level+'.json';
  const next='questions/german-practice/v3/'+level+'-reading.json';
  const part=selectors[level], bank=json(base);
  const groups=bank.rounds.slice(8).map((round,i)=>{
    const row=structuredClone(round.read[part-1]);
    row.text='Synthetic alternate revision '+(i+9)+'. '+row.text;
    row.items[0].options[0]='Synthetic choice replaced.';
    row.items[0].answer=(row.items[0].answer+1)%row.items[0].options.length;
    return {n:i+9,row};
  });
  return {base,next,bank,overlay:{level:level.toUpperCase(),revision:'v3',base:'v2',teil:part,groups},part};
};
const boot=(hash,s,storage,{deny=[],overlay=s.overlay}={})=>{
  const urls=[], actions={}, sessionStorage={
    getItem:key=>storage.get(key)??null,
    setItem:(key,value)=>storage.set(key,value),
    removeItem:key=>storage.delete(key)
  };
  const ctx={window:{location:{hash},sessionStorage,scrollTo:()=>{},addEventListener:()=>{}},sessionStorage,
    document:{addEventListener:()=>{},getElementById:()=>null},setInterval:()=>0,
    fetch:async href=>{
      const file=href.slice(2); urls.push(file);
      if(deny.includes(file))return {ok:false};
      const data=file===s.base?s.bank:file===s.next?overlay:JSON.parse(read(file));
      return {ok:true,json:async()=>structuredClone(data)};
    }
  };
  vm.runInNewContext(read('js/german-exam.js'),ctx);
  const api=ctx.window.GermanExam, draw=()=>api.render(hash);
  const host={addEventListener:(type,cb)=>{actions[type]=cb;},querySelector:()=>null};
  api.mount(host,draw);
  return {urls,draw,click:action=>actions.click({target:{closest:()=>({dataset:{deAction:action}})}}),
    choose:(index,value)=>actions.change({target:{matches:()=>true,dataset:{deChoice:String(index)},value:String(value)}})};
};
const attempt=(answers={},done=false,i=0)=>JSON.stringify({mode:'practice',end:null,done,i,answers,plays:{},drafts:{}});

for(const [level,part] of Object.entries(selectors)){
  const s=spec(level), url='#/exam/german/practice/'+level+'/read/9', teil=url+'/teil-'+part;
  test(level+' old unchecked choice and completed score keep v2, reset starts v3',async()=>{
    const old=s.bank.rounds[8].read[part-1].items[0].answer;
    const storage=new Map([[prefix+teil,attempt({'0:0':old})]]);
    let app=boot(teil,s,storage);
    assert.match(app.draw(),/불러오고/); await flush();
    assert.match(app.draw(),new RegExp('name="de-q-0" value="'+old+'" checked'));
    assert.doesNotMatch(app.draw(),/Synthetic alternate/);
    assert.deepEqual(app.urls,[s.base]);

    storage.set(prefix+teil,attempt({'0:0':old},true));
    app=boot(teil,s,storage);
    app.draw();await flush();
    assert.match(app.draw(),/<strong>1<\/strong> \/ 6 정답/);
    app.click('review');assert.doesNotMatch(app.draw(),/Synthetic alternate/);
    app.click('result');app.click('reset');await flush();
    assert.match(app.draw(),/연습 시작/);app.click('practice');
    assert.match(app.draw(),/Synthetic alternate revision 9/);
    const next=s.overlay.groups[0].row.items[0].answer;
    app.choose(0,next);
    assert.ok(!storage.has(prefix+teil),'older shell must not read v3 selections');
    assert.equal(JSON.parse(storage.get(prefix+'v3:'+teil)).answers['0:0'],next);

    app=boot(teil,s,storage);
    app.draw();await flush();
    assert.match(app.draw(),new RegExp('name="de-q-0" value="'+next+'" checked'));
    assert.match(app.draw(),/Synthetic alternate revision 9/);
    assert.deepEqual(app.urls,[s.base,s.next]);
  });

  test(level+' preserves full-section legacy and missing exact revision never changes scoring',async()=>{
    const old=s.bank.rounds[8].read[part-1].items[0].answer, i=part-1;
    const storage=new Map([[prefix+url,attempt({[i+':0']:old},true,i)]]);
    let app=boot(url,s,storage);
    app.draw();await flush(); assert.match(app.draw(),/<strong>1<\/strong> \/ 30 정답/);
    assert.deepEqual(app.urls,[s.base]);
    const legacy=storage.get(prefix+url);
    app=boot(url,s,storage,{deny:[s.base]});
    app.draw();await flush();
    assert.match(app.draw(),/문제를 열지 못했어요/);
    assert.deepEqual(app.urls,[s.base]);
    assert.equal(storage.get(prefix+url),legacy);

    app=boot(teil,s,new Map(),{overlay:{...s.overlay,revision:'v2'}});
    app.draw();await flush();
    assert.match(app.draw(),/문제를 열지 못했어요/);
    assert.deepEqual(app.urls,[s.base,s.next]);
  });

  test(level+' other parts, previous sets and mock do not load repair assets',async()=>{
    for(const hash of [url.replace('/9','/8'),url+'/teil-1','#/exam/german/'+level+'/9/read']){
      const app=boot(hash,s,new Map());
      app.draw();await flush();
      assert.match(app.draw(),/연습/);
      assert.equal(app.urls.length,1);
      assert.ok(app.urls[0].includes('/v2/'));
    }
  });
}
