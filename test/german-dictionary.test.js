'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {gzipSync} = require('node:zlib');
const {createHash} = require('node:crypto');
const make = require('../js/german-dictionary');
const base = 'https://example.test/vocab-master/data/german-dictionary/';
const de = (word, ko, label='1') => ({word, pos:'noun', ko, label, credit:'de'});
const words = {
  haus:[de('Haus','집')],
  morgen:[de('Morgen','아침'),{...de('morgen','내일'),pos:'adv'}],
  keim:[de('Keim','싹','2'),de('Keim','하위 뜻 하나','2a'),de('Keim','하위 뜻 둘','2b')],
  bank:[de('Bank','은행'),de('Bank','벤치')],
  'öl':[de('Öl','기름')], 'maß':[de('Maß','치수')]
};

function fixture(){
  const calls=[], files=new Map(), m={version:1,language:'de',revision:'r7',prefix:[],exact:[],initial:{h:[['Haus','집']]},sha256:{}};
  function add(kind,key,row){
    let h=2166136261;
    for(const b of Buffer.from(key))h=Math.imul(h^b,16777619);
    const id=(h&63).toString(16).padStart(2,'0'),file=kind+'/'+id+'.json.gz';
    m[kind].push(id);
    if(!files.has(file))files.set(file,kind==='prefix'?[]:{});
    if(kind==='exact')files.get(file)[key]=row;
    else files.get(file).push(row);
  }
  for(const [key,senses] of Object.entries(words)){
    add('exact',key,senses);
    for(const head of new Set(senses.map(s=>s.word)))add('prefix',key[0],[head,senses.find(s=>s.word===head).ko]);
  }
  for(const [name,payload] of files){
    const bytes=gzipSync(JSON.stringify(payload));files.set(name,bytes);
    m.sha256[name]=createHash('sha256').update(bytes).digest('hex');
  }
  const api=make({base,fetch:async url=>{
    const path=url.href.slice(base.length);calls.push(path);
    if(path==='manifest.json')return Response.json(m);
    assert.match(path,/^(prefix|exact)\/[0-3][a-f0-9]\.json\.gz\?rev=r7$/);
    return new Response(files.get(path.split('?')[0]));
  }});
  return {api,calls,files};
}

test('single-letter preview, shared requests and German casing survive separate prefix/exact shards',async()=>{
  const {api,calls}=fixture();
  assert.deepEqual(await api.suggest('한국어'),[]);
  assert.equal(calls.length,0);
  assert.deepEqual(await api.suggest('H'),[['Haus',false,'집']]);
  assert.deepEqual(calls,['manifest.json']);
  const [lower,upper]=await Promise.all([api.suggest('morgen'),api.suggest('Morgen')]);
  assert.equal(calls.length,2);
  assert.equal(lower[0][0],'morgen');assert.equal(upper[0][0],'Morgen');
  assert.equal((await api.lookup('Morgen'))[0].senses[0].ko,'아침');
  assert.equal((await api.lookup('morgen'))[0].senses[0].ko,'내일');
  assert.equal((await api.lookup('MORGEN')).length,2);
  assert.equal((await api.lookup(' haus '))[0].head,'Haus');
  assert.equal((await api.lookup('o\u0308l'))[0].head,'Öl');
  assert.equal(await api.lookup('Mass'),null);
  assert.equal((await api.lookup('Maß'))[0].head,'Maß');
  assert.deepEqual((await api.lookup('Keim'))[0].senses.map(s=>s.label),['2','2a','2b']);
  assert.deepEqual((await api.lookup('Bank'))[0].senses.map(s=>s.ko),['은행','벤치']);
  assert.equal(await api.lookup('__proto__'),null);
});

test('a damaged German shard is rejected, not cached as a successful lookup',async()=>{
  const {api,files}=fixture();
  const old=new Map(files);
  for(const file of files.keys())files.set(file,gzipSync('{}'));
  await assert.rejects(api.lookup('Haus'),/revision mismatch/);
  for(const [file,bytes] of old)files.set(file,bytes);
  assert.equal((await api.lookup('Haus'))[0].head,'Haus');
});

function harness(german,source='https://en.wiktionary.org/wiki/Haus'){
  const panel={},zone={isConnected:true,innerHTML:'',replaceChildren(){this.innerHTML='';}};
  const books=[{id:'german-a1',lang:'de-DE',words:[['das Haus','집'],['der See','호수'],['die See','바다'],['der Morgen','아침']]},{lang:'en-US'}];
  const external=[];
  const context=vm.createContext({location:{hash:'#/search'},navigator:{onLine:true},window:{addEventListener(){}},
    packages:()=>books,builtins:books,selectedPackage:'',escape:s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;'),
    main:{addEventListener(){},querySelector:s=>s==='#dictionary-suggestions'?zone:s==='#public-dictionary-result'?panel:null},
    GermanDictionary:german,PublicDictionary:{lookup:async(lang,word)=>{
      external.push([lang,word]);return {status:'ready',data:{lang,word,entries:[{pos:'noun',forms:[],
        senses:[{ko:[],definition:'A house.',examples:['Das Haus.'],tags:[]}]}],source,license:'license'}};
    }}
  });
  const api=vm.runInContext(fs.readFileSync(require.resolve('../js/search.js'),'utf8')+
    ';({set(scope,query){searchScope=scope;searchQuery=query;clearDictionary();refreshSuggestions();},submitDictionary,germanBookHTML})',context);
  return {api,panel,zone,external};
}

test('German local, Korean re-use, and optional English-edition lookup have distinct language and attribution',async()=>{
  const h=harness({suggest:async()=>[['Haus',false,'집']],lookup:async()=>[{head:'Haus',senses:[
    {...de('Haus','집 <b>'),gender:'neuter',credit:'de+ko'}]}]});
  h.api.set('de','haus');await h.api.submitDictionary();
  assert.equal(h.external.length,0);
  assert.match(h.zone.innerHTML,/독한사전 추천/);assert.match(h.zone.innerHTML,/lang="de">Haus/);
  assert.match(h.zone.innerHTML,/학습 단어장 · 집/);
  assert.match(h.api.germanBookHTML('See'),/der See.*호수.*die See.*바다/);
  assert.equal(h.api.germanBookHTML('morgen'),'');
  const html=h.panel.innerHTML;
  assert.match(html,/독한사전 결과/);assert.match(html,/학습 단어장/);assert.match(html,/das Haus/);
  assert.match(html,/중성 \(das\)/);assert.match(html,/집 &lt;b&gt;/);
  assert.match(html,/de.wiktionary.org\/wiki\/Haus/);assert.match(html,/ko.wiktionary.org\/wiki\/Haus/);
  assert.match(html,/CC BY-SA 4.0/);assert.doesNotMatch(html,/영어 위키|FreeDictionaryAPI|lang="en"/);
  await h.api.submitDictionary(true);
  assert.deepEqual(h.external,[['de','Haus']]);
  assert.match(h.panel.innerHTML,/독일어 원문/);assert.match(h.panel.innerHTML,/영어 위키낱말사전/);
  assert.match(h.panel.innerHTML,/lang="en">A house/);assert.match(h.panel.innerHTML,/lang="de">Das Haus/);
});

test('late German response cannot write to English search or start an external lookup',async()=>{
  let resolve;
  const delayed=new Promise(r=>resolve=r);
  const h=harness({suggest:async()=>{await delayed;return [['Bank',false,'은행']];},lookup:async()=>delayed});
  h.api.set('de','Bank'); const reading=h.api.submitDictionary();
  h.api.set('en','Bank');resolve(null);await reading;
  assert.equal(h.zone.innerHTML,'');assert.equal(h.panel.innerHTML,'');assert.equal(h.external.length,0);
});

test('a missing optional manifest does not suppress the explicit German dictionary lookup',async()=>{
  const h=harness(make({base,fetch:async()=>new Response('not found',{status:404})}));
  h.api.set('de','Haus');
  await h.api.submitDictionary();
  assert.deepEqual(h.external,[['de','Haus']]);
  assert.match(h.panel.innerHTML,/영어 위키낱말사전/);
  assert.doesNotMatch(h.panel.innerHTML,/독한사전 결과/);
});

test('German definitions precede their original sense references, preserving distinct sublabels',async()=>{
  const h=harness(fixture().api);
  h.api.set('de','Keim');await h.api.submitDictionary();
  const html=h.panel.innerHTML;
  for(const [text,label] of [['하위 뜻 하나','2a'],['하위 뜻 둘','2b']]){
    assert.ok(html.replace(/\s+/g,' ').includes(`<strong lang="ko">${text}</strong> <small class="dict-original-label">원문 ${label}</small>`));
  }
});

test('public citation follows its article edition without making unknown links clickable',async()=>{
  for(const [source,edition] of [['https://de.wiktionary.org/wiki/Haus','독일어'],['https://en.wiktionary.org/wiki/Haus#German','영어'],['https://de.wiktionary.org.invalid/wiki/Haus',null]]){
    const h=harness({suggest:async()=>[],lookup:async()=>null},source);
    h.api.set('de','Haus');await h.api.submitDictionary();
    if(edition)assert.ok(h.panel.innerHTML.includes(`href="${source}" target="_blank" rel="noopener noreferrer">${edition} 위키낱말사전</a>`));
    else {assert.ok(!h.panel.innerHTML.includes(source));assert.match(h.panel.innerHTML,/출처: 위키낱말사전/);}
  }
});
