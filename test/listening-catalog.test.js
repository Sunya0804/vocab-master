'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createHash,webcrypto}=require('node:crypto');
const source=n=>fs.readFileSync(path.join(__dirname,'..',n),'utf8'), sha=v=>createHash('sha256').update(v).digest('hex');
const key='en-practice-3', asset='https://github.com/Sunya0804/vocab-master/releases/download/audio-v1/part3-abc.mp3';
const value=['p3-row',[['W','Where are we?'],['M','At the office.']],['Who spoke?','Where?','What next?']];
const cue={id:value[0],sourceHash:sha(JSON.stringify(value)),number:1,start:0,end:8,passage:[0,1.1],lines:[[0,.45],[.65,1.1]],questions:[[1.4,2],[3,4],[5,7]]};
const base={schema:1,key,tracks:[{duration:8,url:asset,cues:[cue]}]};
function cat(doc=base,transform=raw=>raw){
 const requests=[],raw=JSON.stringify(doc),name=key+'.'+sha(raw).slice(0,20)+'.json';
 const ctx=vm.createContext({crypto:webcrypto, TextEncoder,ArrayBuffer,setTimeout,clearTimeout,AbortController,fetch:async url=>{
  requests.push(url);
  return {ok:true,text:async()=>url.endsWith('index.json')?JSON.stringify({schema:1,shards:{[key]:name}}):transform(raw)};
 }});
 vm.runInContext(source('js/listening-catalog.js'),ctx);
 return {api:ctx.ListeningCatalog,requests};
}
test('zero initial fetch, one same-origin bank lookup and content-keyed reuse; exact displayed input only',async()=>{
 const {api,requests}=cat();
 assert.equal(requests.length,0);
 const matches=await api.match(key,[{part:3,id:value[0],input:value}]);
 const hit=matches.get(value[0]);assert.equal(hit.track.url,asset);assert.ok(api.allowed(hit.track));assert.ok(!api.allowed({...hit.track}));
 assert.equal((await api.match(key,[{part:3,id:value[0],input:[...value,'edited']}])).size,0);
 assert.equal((await api.match(key,[{part:3,id:value[0],input:value,number:2}])).size,0);
 assert.equal((await api.match(key,[{part:2,id:value[0],input:value}])).size,0);
 assert.equal((await api.match('not-a-bank',[])).size,0);
 assert.equal(requests.length,2);assert.ok(requests.every(x=>x.startsWith('./audio/catalog/')));
});
test('reject stale shard bytes, off-repo URLs, duplicate IDs, nonmonotonic cues and line metadata',async()=>{
 const look=c=>c.api.match(key,[{part:3,id:value[0],input:value}]);
 assert.equal((await look(cat(base,raw=>raw+' '))).size,0);
 for(const edit of [d=>d.tracks[0].url=asset.replace('Sunya0804','OtherUser'),
   d=>d.tracks[0].cues.push(cue),d=>d.tracks[0].cues[0].questions[1]=[1,6],
   d=>d.tracks[0].cues[0].lines[1]=[.1,2],d=>d.tracks[0].duration=.5]){
  const d=structuredClone(base);edit(d);assert.equal((await look(cat(d))).size,0);
 }
});
test('expanded mock plays only target question after dialogue, with zero retry waits, and normal 5/8s response windows',()=>{
 const c=vm.createContext({});vm.runInContext(source('js/exam.js')+'\n'+source('js/mock.js'),c);
 c.hit={track:{url:asset},cue};c.q={part:3,entry:{id:value[0]},first:32,last:34};
 const ev=x=>JSON.parse(JSON.stringify(vm.runInContext(x,c)));
 const all=ev('mockPilotQueue({matched:new Map([[q.entry.id,hit]])},q)');
 assert.deepEqual(all.map(s=>[s.label,s.gap]),[['지문',0],['32번',8000],['33번',8000],['34번',8000]]);
 const retry=ev('mockPilotQueue({matched:new Map([[q.entry.id,hit]])},q,33)');
 assert.deepEqual(retry.map(s=>[s.label,s.gap,s.start,s.end]),[['지문',0,0,1.1],['33번',0,3,4]]);
 assert.equal(ev('mockPilotQueue({matched:new Map([[q.entry.id,hit]])},{...q,part:1,first:2,last:2})')[0].gap,5000);
 assert.equal(ev('mockPilotQueue({matched:new Map()},q)'),null);
});
test('offline catalog is optional, index revalidates after data-only changes; remote media is never cached',async()=>{
 let handler;const map=new Map(),store={match:async k=>map.get(k.url)?.clone(),put:async(k,r)=>map.set(k.url,r)};
 let response;
 const scope='https://example.test/vocab-master/',self={registration:{scope},addEventListener:(event,fn)=>{if(event==='fetch')handler=fn}};
 const ctx=vm.createContext({self,caches:{open:async()=>store},URL,Response,Request,fetch:async()=>{if(!response)throw Error('offline');return Response.json(response);}});
 vm.runInContext(source('sw.js'),ctx);
 const get=url=>{let value;handler({request:new Request(url),respondWith:p=>value=p});return value;};
 const url=scope+'audio/catalog/index.json';response={v:1};assert.deepEqual(await (await get(url)).json(),{v:1});
 response={v:2};assert.deepEqual(await (await get(url)).json(),{v:2});
 response=null;assert.deepEqual(await (await get(url)).json(),{v:2});assert.equal(get(asset),undefined);
});
