'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),zlib=require('node:zlib');
const make=require('../js/dictionary-authored-examples');
const base=new URL('https://voorbeeld.test/vocab-master/data/english-dictionary/authored/');
const kind='app-authored-examples',hash='a'.repeat(64),file='authored-examples-1234567890abcdef.json.gz';
const enGloss='A container for liquids.';
const nounExample=['Ada rinsed the bottle after lunch.','아다는 점심을 먹고 병을 헹궜다.'];
const verbExample=['We bottle the juice after it cools.','우리는 주스가 식으면 병에 담는다.'];
const sourceLine='The bottle is on the table.';
const overlay={head:'bottle',rows:[
 ['noun','g',enGloss,'액체를 담는 병.',[]],
 ['verb','g','To put a liquid in bottles.','액체를 병에 담다.',[]],
 ['noun','e',sourceLine,'병이 탁자 위에 있다.',[]]
]};
function setup(){
 const seen=[], files=new Map(), browserCache=new Map();
 let offline=false, timestamp=100;
 const client=make({
   base,now:()=>timestamp,decompress:s=>s.pipeThrough(new DecompressionStream('gzip')),
   cache:async()=>({
     match:async url=>browserCache.get(String(url))?.clone(),
     put:async(url,data)=>browserCache.set(String(url),data.clone()),
     delete:async url=>browserCache.delete(String(url)),
     keys:async()=>[...browserCache.keys()].map(x=>new Request(x))
   }),
   fetch:async(url,options)=>{
     assert.equal(url.origin,base.origin);assert.ok(url.href.startsWith(base.href));
     assert.equal(options.credentials,'same-origin');assert.equal(options.redirect,'error');
     const name=url.href.slice(base.href.length);seen.push(name);
     if(offline)throw new Error('offline');
     return files.has(name)?new Response(files.get(name),{headers:{'content-type':'application/json'}}):new Response(null,{status:404});
   }
 });
 const bucket=client.bucket('bottle');
 const index={version:1,language:'en',kind,build:hash,files:{[bucket]:file}};
 function saveManifest(){
   files.set('index.json',JSON.stringify(index));
 }
 const payload={version:1,language:'en',kind,heads:{bottle:[
  ['noun',enGloss,[nounExample,[sourceLine,'병이 탁자 위에 있다.']]],
  ['verb','To put a liquid in bottles.',[verbExample]],
  ['noun','A narrow neck.',[['The narrow neck is blue.','좁은 목 부분은 파란색이다.']]]
 ]}};
 function savePack(){files.set(file,zlib.gzipSync(Buffer.from(JSON.stringify(payload))));}
 saveManifest();savePack();
 return {client,seen,files,browserCache,index,payload,saveManifest,savePack,
  time:t=>{timestamp=t;},offline:()=>{offline=true;}};
}
function out(x){return JSON.parse(JSON.stringify(x));}

test('authored examples match exact published head/POS/gloss and suppress a pub-source duplicate',async()=>{
 const f=setup();
 assert.equal(f.client.bucket(''),'c5');
 assert.equal(f.client.bucket('a'),'2c');
 assert.notEqual(f.client.bucket('bottle'),f.client.bucket('Bottle'));
 const result=await f.client.lookup('  bottle  ',overlay);
 assert.deepEqual(out(result),{head:'bottle',groups:[
  {pos:'noun',gloss:enGloss,koGloss:'액체를 담는 병.',examples:[nounExample]},
  {pos:'verb',gloss:'To put a liquid in bottles.',koGloss:'액체를 병에 담다.',examples:[verbExample]}
 ]});
 assert.deepEqual(f.seen,['index.json',file]);
 const onlineDuplicate=await f.client.lookup('bottle',overlay,[nounExample[0]]);
 assert.deepEqual(out(onlineDuplicate.groups.map(r=>r.pos)),['verb']);
 assert.deepEqual(f.seen,['index.json',file]);
});
test('wrong-case fallback and ambiguous homographs cannot attach or fetch authored examples',async()=>{
 const f=setup();
 assert.equal(await f.client.lookup('Bottle',overlay),null);
 assert.equal(await f.client.lookup('bottle',{head:'Bottle',rows:overlay.rows}),null);
 assert.equal(await f.client.lookup('bottle',{head:'bottle',rows:[overlay.rows[0],overlay.rows[0]]}),null);
 assert.equal(await f.client.lookup('bottle',{head:'bottle',rows:[overlay.rows[2]]}),null);
 assert.deepEqual(f.seen,[]);
 const wrongPos={head:'bottle',rows:[['verb','g',enGloss,'잘못 연결된 뜻',[]]]};
 const nearGloss={head:'bottle',rows:[['noun','g','A container for liquids','마침표 없음',[]]]};
 assert.equal(await f.client.lookup('bottle',wrongPos),null);
 assert.equal(await f.client.lookup('bottle',nearGloss),null);
});
test('only compatible sparse manifests and fixed bucket assets load; absence quietly degrades',async()=>{
 for(const change of [
   x=>{x.language='de';},x=>{x.version=2;},x=>{x.kind='third-party-examples';},
   x=>{x.files={[Object.keys(x.files)[0]]:'../auto/ko-auto-1234567890abcdef.json.gz'};}
 ]){
  const f=setup();change(f.index);f.saveManifest();
  assert.equal(await f.client.lookup('bottle',overlay),null);
  assert.deepEqual(f.seen,['index.json']);
 }
 const f=setup();f.files.clear();
 assert.equal(await f.client.lookup('bottle',overlay),null);
 assert.equal(await f.client.lookup('bottle',overlay),null);
 assert.deepEqual(f.seen,['index.json']); // optional 404 miss has a bounded retry delay
});
test('pack rejects duplicate sense anchors, unrelated heads, and empty Korean',async()=>{
 for(const change of [
  p=>p.heads.bottle.push(p.heads.bottle[0]),
  p=>{p.heads.Bottle=p.heads.bottle;},
  p=>{p.heads.bottle[0][2]=[[nounExample[0],'']];}
 ]){
  const f=setup();change(f.payload);f.savePack();
  assert.equal(await f.client.lookup('bottle',overlay),null);
  assert.deepEqual(f.seen,['index.json',file]);
 }
});
test('independent authored cache works on a transport failure; a served 404 removes the old index',async()=>{
 const f=setup();
 assert.equal((await f.client.lookup('bottle',overlay)).head,'bottle');
 f.time(123456);f.offline();
 assert.equal((await f.client.lookup('bottle',overlay)).head,'bottle');
 const g=setup();
 assert.equal((await g.client.lookup('bottle',overlay)).head,'bottle');
 g.time(123456);g.files.delete('index.json');
 assert.equal(await g.client.lookup('bottle',overlay),null);
 assert.ok(!g.browserCache.has(new URL('index.json',base).href));
});
function searchHarness(){
 const zone={isConnected:true,innerHTML:'',replaceChildren(){this.innerHTML='';}}, region={innerHTML:''};
 const panel={value:'',writes:0,set innerHTML(value){this.value=value;this.writes++;},get innerHTML(){return this.value;}};
 const handlers={},pending=[];let external=0,typed=0;
 const en={lang:'en-US',id:'toeic',words:[]},de={lang:'de-DE',id:'german-a1',words:[]};
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const ctx=vm.createContext({escape:esc,location:{hash:'#/search'},navigator:{onLine:true},window:{addEventListener(){}},
  main:{querySelector:id=>id==='#dictionary-suggestions'?zone:id==='#public-dictionary-result'?panel:id==='#authored-dictionary-examples'?region:null,
   addEventListener:(name,func)=>handlers[name]=func},packages:()=>[en,de],builtins:[en,de],selectedPackage:'',
  DictionaryPrefix:{clean:x=>x,korean:async()=>null,suggest:async()=>{typed++;return[];}},
  DictionaryOverlay:{lookup:async()=>overlay},
  PublicDictionary:{localNote:()=>null,lookup:async lang=>{external++;return {status:'ready',data:{lang,word:'bottle',entries:[]}};}},
  DictionaryAuthoredExamples:{lookup:(query,value)=>new Promise(resolve=>pending.push({query,value,resolve}))}
 });
 const api=vm.runInContext(fs.readFileSync(require.resolve('../js/search.js'),'utf8')+
  ';({set(scope,query){searchScope=scope;searchQuery=query;},submitDictionary})',ctx);
 return {api,handlers,external:()=>external,typed:()=>typed,region,panel,pending};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('search typing is untouched, and delayed authored data alone patches its escaped sibling region',async()=>{
 const h=searchHarness();h.api.set('en','b');
 h.handlers.input({target:{id:'word-search',value:'bo'},isComposing:false});
 await settle();assert.equal(h.pending.length,0);assert.equal(h.typed(),1);
 h.api.set('en','bottle');await h.api.submitDictionary();await settle();
 assert.equal(h.pending.length,1);assert.equal(h.external(),0);
 assert.match(h.panel.innerHTML,/한국어 해석 · AI 번역/);
 assert.match(h.panel.innerHTML,/id="authored-dictionary-examples"/);assert.doesNotMatch(h.panel.innerHTML,/직접 작성 예문/);
 const beforehand=h.panel.writes;
 h.pending[0].resolve({head:'bottle',groups:[{pos:'noun',gloss:enGloss,koGloss:'병',examples:[
  ['Ada marked the label <img> in her notes.','아다는 <img>에 표시했다.']
 ]}]});
 await settle();assert.match(h.region.innerHTML,/직접 작성 예문/);
 assert.match(h.region.innerHTML,/원문 예문을 번역한 것이 아니에요/);assert.match(h.region.innerHTML,/&lt;img&gt;/);
 assert.doesNotMatch(h.region.innerHTML,/<img>/);assert.equal(h.panel.writes,beforehand);
});
test('scope switches and wrong-case current requests never get English authored cards',async()=>{
 const h=searchHarness();h.api.set('en','Bottle');await h.api.submitDictionary();await settle();
 assert.equal(h.pending.length,0);
 h.api.set('en','bottle');await h.api.submitDictionary();await settle();
 h.api.set('de','bottle');
 h.pending[0].resolve({head:'bottle',groups:[{pos:'noun',gloss:enGloss,koGloss:'병',examples:[nounExample]}]});
 await settle();assert.equal(h.region.innerHTML,'');
 await h.api.submitDictionary();await settle();
 assert.equal(h.pending.length,1);assert.equal(h.external(),1);
});
