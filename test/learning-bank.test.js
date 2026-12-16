'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict'), {createHash,webcrypto}=require('node:crypto');
const create=require('../js/learning-bank.js');
const cef={tenses:'tenses-present',chat:'small-talk'};
const badResponse=new Response('',{status:404});
function row(bank,topic,no=1) {
  return {id:(bank==='grammar'?'gr':'cv')+'-'+topic+'-'+String(no).padStart(3,'0'),
    bank,topic,level:'basic',kind:bank==='grammar'?'completion':'reply',
    context:'The shop closes at five.',prompt:'Choose the most appropriate answer.',
    choices:['At four.','After nine.','At sunset.','In the evening.'],key:0,
    ko:{context:'그 가게는 다섯 시에 문을 닫습니다.',prompt:'알맞은 답을 고르세요.',
      choices:['네 시에요.','아홉 시 이후요.','해 질 때요.','저녁에요.']},
    explanation:'문이 닫히기 전인 네 시가 맞습니다.',contrast:['닫기 전','닫은 뒤','시간을 알 수 없음','가게가 닫은 뒤']};
}
function assets(){
  const meta={version:1,banks:{grammar:[],conversation:[]}}, bodies={};
  for(const [bank,topic] of [['grammar',cef.tenses],['conversation',cef.chat]]){
    const body=JSON.stringify([row(bank,topic)]);
    const sha256=createHash('sha256').update(body).digest('hex');
    const file=bank+'/'+topic+'.'+sha256.slice(0,20)+'.json';
    meta.banks[bank].push({id:topic,title:topic,total:1,levels:{basic:1,intermediate:0,advanced:0},file,sha256});
    bodies[file]=body;
  }
  return {meta,bodies};
}
function rig(customFetch){
  const a=assets(),records=new Map(),requests=[];
  let rejectWrites=false;
  const storage=()=>({getItem:k=>records.get(k)??null,setItem:(k,v)=>{
    if(rejectWrites)throw Error('write denied');records.set(k,v);
  },removeItem:k=>{records.delete(k);}});
  const defaultFetch=async (path,opts)=>{
    requests.push([path,opts.cache]);
    if(path==='index.json')return new Response(JSON.stringify(a.meta));
    return a.bodies[path]===undefined?badResponse:new Response(a.bodies[path]);
  };
  const fetch=(url,opts)=>(customFetch||((path,opts,next)=>next(path,opts)))(url.pathname.split('/questions/learning/')[1],opts,defaultFetch);
  return {...a,requests,records,deny:v=>{rejectWrites=v;},app:create({storage,fetch,base:'https://example.test/app/questions/learning/',crypto:webcrypto})};
}
test('manifest is small and only the requested topic fetches; callers share one fetch',async()=>{
  const {app,requests,meta}=rig();
  assert.equal((await app.loadManifest()).banks.grammar[0].total,1);
  assert.deepEqual(requests,[['index.json','no-cache']]);
  const [a,b]=await Promise.all([app.loadTopic('grammar',cef.tenses),app.loadTopic('grammar',cef.tenses)]);
  assert.equal(a,b);
  assert.deepEqual(requests.map(r=>r[0]),['index.json',meta.banks.grammar[0].file]);
  await assert.rejects(app.loadTopic('grammar','../small-talk'),/Unknown topic/);
});
test('catalog integrity errors are retryable and reload bypasses a corrupt topic cache',async()=>{
  let first=true;
  const r=rig((path,opts,next)=>{
    if(path==='index.json'&&first){first=false;return new Response('{}');}
    if(path!=='index.json'&&opts.cache!=='reload')return new Response('["tampered"]');
    return next(path,opts);
  });
  await assert.rejects(r.app.loadManifest(),/Invalid practice catalog/);
  assert.equal((await r.app.loadTopic('conversation',cef.chat))[0].id,'cv-small-talk-001');
  assert.ok(r.requests.some(([name,cache])=>name.startsWith('conversation/')&&cache==='reload'));
});
test('failed topic request never pins the rejected promise',async()=>{
  let first=true;
  const {app}=rig((path,opts,next)=>{
    if(path!=='index.json'&&first){first=false;return badResponse;}
    return next(path,opts);
  });
  await assert.rejects(app.loadTopic('grammar',cef.tenses),/unavailable/);
  assert.equal((await app.loadTopic('grammar',cef.tenses)).length,1);
});
test('answer state, wrong retry and sessions stay isolated between two banks and TOEIC',()=>{
  const {app,records}=rig();
  records.set('vocab-master-exam','historical');records.set('vocab-master-mock-wave2','mock-old');
  const g=row('grammar',cef.tenses),c=row('conversation',cef.chat);
  assert.deepEqual(app.record('grammar',g,2),{correct:false});
  assert.deepEqual(app.record('conversation',c,0),{correct:true});
  assert.deepEqual(app.summary('grammar',cef.tenses),{solved:1,wrong:1});
  assert.deepEqual(app.wrongIds('conversation',cef.chat),[]);
  assert.deepEqual(app.wrongIds('grammar',cef.tenses),[g.id]);
  app.record('grammar',g,0);
  assert.equal(app.summary('grammar',cef.tenses).wrong,0);
  const session={topic:cef.tenses,level:'basic',mode:'normal',ids:[g.id],index:0,selected:null,checked:false,correct:0};
  app.saveSession('grammar',session); assert.deepEqual(app.loadSession('grammar'),session);
  assert.equal(app.loadSession('conversation'),null);
  assert.throws(()=>app.saveSession('conversation',session),/Invalid practice session/);
  app.clearSession('grammar');
  assert.equal(app.loadSession('grammar'),null);
  assert.equal(records.get('vocab-master-exam'),'historical');assert.equal(records.get('vocab-master-mock-wave2'),'mock-old');
});
test('optional backup round-trip rejects wrong-bank or malformed values without writing',()=>{
  const {app,deny}=rig(),g=row('grammar',cef.tenses);
  app.record('grammar',g,2);
  const backup=app.exportBackup();
  const foreign=structuredClone(backup);foreign.banks.conversation.answers[g.id]={attempts:1,lastCorrect:false};
  assert.equal(app.validBackup(foreign),false);
  assert.throws(()=>app.replaceBackup(foreign),/Invalid learning history/);
  deny(true);assert.throws(()=>app.record('grammar',g,0),/write denied/);
  assert.deepEqual(app.exportBackup(),backup);
  deny(false);app.reset();assert.equal(app.summary('grammar',cef.tenses).solved,0);
  app.replaceBackup(backup);
  assert.deepEqual(app.wrongIds('grammar',cef.tenses),[g.id]);
});
test('grading commits the attempt and checkpoint together and retries cannot double count',()=>{
  const {app,deny}=rig(),g=row('grammar',cef.tenses);
  const draft={topic:cef.tenses,level:'all',mode:'normal',ids:[g.id],index:0,selected:2,checked:false,correct:0};
  app.saveSession('grammar',draft);
  deny(true);
  assert.throws(()=>app.record('grammar',g,2,draft),/write denied/);
  assert.deepEqual(app.loadSession('grammar'),draft);
  assert.deepEqual(app.summary('grammar',cef.tenses),{solved:0,wrong:0});
  deny(false);
  app.record('grammar',g,2,draft);
  assert.equal(app.loadSession('grammar').checked,true);
  app.record('grammar',g,2,draft);
  assert.equal(app.exportBackup().banks.grammar.answers[g.id].attempts,1);
});

test('difficulty-specific counts use the provided IDs without changing all-level history',()=>{
  const {app}=rig(), a=row('grammar',cef.tenses,1), b=row('grammar',cef.tenses,2);
  app.record('grammar',a,0);
  app.record('grammar',b,1);
  assert.deepEqual(app.summary('grammar',cef.tenses),{solved:2,wrong:1});
  assert.deepEqual(app.summary('grammar',cef.tenses,new Set([a.id])),{solved:1,wrong:0});
  assert.deepEqual(app.summary('grammar',cef.tenses,new Set([b.id])),{solved:1,wrong:1});
  assert.deepEqual(app.summary('grammar',cef.tenses,new Set()),{solved:0,wrong:0});
});

test('wrong batches rotate after the last completed position, including a corrected anchor',()=>{
  const {app}=rig(), rows=Array.from({length:13},(_,i)=>row('grammar',cef.tenses,i+1));
  const wrong=new Set(rows.slice(0,12).map(x=>x.id));
  const initial=app.wrongBatch(rows,wrong,null,10);
  assert.deepEqual(initial,rows.slice(0,10));
  assert.deepEqual(app.wrongBatch(rows,wrong,initial.at(-1).id,10),[...rows.slice(10,12),...rows.slice(0,8)]);
  wrong.delete(initial.at(-1).id);
  assert.deepEqual(app.wrongBatch(rows,wrong,initial.at(-1).id,10),[...rows.slice(10,12),...rows.slice(0,8)]);
  wrong.delete(rows[11].id);
  assert.deepEqual(app.wrongBatch(rows,wrong,initial.at(-1).id,10),[...rows.slice(0,9),rows[10]]);
});

test('published conversation topics pass the app loader and retain unique progress IDs', async () => {
  const fs=require('node:fs/promises'), path=require('node:path');
  const app=create({
    base:'https://example.test/questions/learning/', crypto:webcrypto,
    fetch:async url=>new Response(await fs.readFile(path.join(__dirname,'..',url.pathname)))
  });
  const {banks}=await app.loadManifest();
  const ids=new Set();
  for (const topic of banks.conversation) {
    const items=await app.loadTopic('conversation',topic.id);
    assert.equal(items.length,topic.total);
    for (const level of ['basic','intermediate','advanced']) {
      assert.equal(items.filter(q=>q.level===level).length,topic.levels[level]);
    }
    for (const q of items) {
      assert.ok(!ids.has(q.id),q.id);
      ids.add(q.id);
      // A marker after actual dialogue was spoken by the player like an English word.
      for (const line of q.context.split(/\r?\n|\s+(?=[A-Z]:\s)/)) {
        if (/^[A-Z]:\s+\[(?:reply|next)\]\s*$/i.test(line)) continue;
        assert.doesNotMatch(line,/^[A-Z]:\s+.+\s\[(?:reply|next)\]\s*$/i,q.id);
      }
    }
  }
  assert.ok(ids.size>=2000);
});
