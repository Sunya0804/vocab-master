'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const create=require('../js/dictionary.js');
const sense=(definition,tags=[],examples=[])=>({definition,tags,examples});
const entry=(code,senses,forms=[])=>({language:{code},senses,partOfSpeech:'noun',forms});
const packet=(word,entries)=>({word,entries,source:{url:'https://en.wiktionary.org/wiki/'+word}});
function rig(fn){
 const seen=[], stored=new Map();let online=true,time=0;
 const cache={match:async k=>stored.get(k)?.clone(),put:async(k,v)=>stored.set(k,v.clone()),keys:async()=>[...stored.keys()],delete:async k=>stored.delete(k)};
 const api=create({location:'https://example.test/words/',caches:()=>({open:async()=>cache}),online:()=>online,now:()=>time,
   fetch:async(url,opts)=>{seen.push([url,opts]);return fn(url);}});
 return {api,seen,stored,offline:()=>{online=false;},age:ms=>{time+=ms;}};
}
test('source use keeps English/German separate, preserves genuine tags and rejects non-source links',async()=>{
 const fixture=packet('Haus',[entry('en',[sense('unrelated')]),entry('de',[sense('house',['neuter','slang'],['Das Haus ist alt.'])],[{word:'Häuser',tags:['plural']}])]);
 fixture.source.url='javascript:alert(1)';
 const {api,seen}=rig(()=>Response.json(fixture));
 const hit=await api.lookup('de','Haus');
 assert.equal(hit.data.entries.length,1);
 assert.equal(hit.data.entries[0].senses[0].definition,'house');
 assert.deepEqual(hit.data.entries[0].senses[0].tags,['neuter','slang']);
 assert.deepEqual(hit.data.entries[0].forms,['Häuser']);
 assert.equal(hit.data.source,'https://en.wiktionary.org/wiki/Haus');
 assert.match(seen[0][0],/\/entries\/de\/Haus\?translations=true$/);
 assert.equal(seen[0][1].credentials,'omit');assert.equal(seen[0][1].referrerPolicy,'no-referrer');
});
test('known lookup is shared in flight, cached offline and never used across languages',async()=>{
 const {api,seen,offline,age}=rig(url=>Response.json(packet('archduke',[entry('en',[sense('A title.')])])));
 const [a,b]=await Promise.all([api.lookup('en','archduke'),api.lookup('en','archduke')]);
 assert.equal(seen.length,1);assert.equal(a,b);
 assert.ok(a.data.own.example);
 offline();age(8*86400000);
 assert.equal((await api.lookup('en','archduke')).data.entries.length,1);
 assert.equal((await api.lookup('de','archduke')).status,'offline');
 assert.equal((await api.lookup('en','아이디')).status,'invalid');
 assert.equal(seen.length,1);
});
test('German capitalization has a same-language fallback; its source forms are never guessed',async()=>{
 const {api,seen}=rig(url=>url.includes('/haus?')?new Response(null,{status:404}):Response.json(packet('Haus',[entry('de',[sense('house',['neuter'])])])));
 const r=await api.lookup('de','haus');
 assert.equal(r.data.word,'Haus');assert.equal(seen.length,2);
 assert.ok(seen.every(([url])=>url.includes('/entries/de/')));assert.deepEqual(r.data.entries[0].forms,[]);
});
test('Korean translations and nested senses are preserved only when present; quotations are not imported',()=>{
 const {api}=rig(()=>null), s={...sense('Faithful'),quotes:[{text:'long quotation'}],
  translations:[{language:{code:'ko'},word:'충실한'},{language:{code:'ja'},word:'誠実'}],subsenses:[sense('Consistent',['archaic'])]};
 const data=api.lexeme('en','true',packet('true',[entry('en',[s])]));
 assert.deepEqual(data.entries[0].senses[0].ko,['충실한']);
 assert.deepEqual(data.entries[0].senses[1].tags,['archaic']);
 assert.equal('quotes' in data.entries[0].senses[0],false);
});

test('the German edition is preserved only for a genuine secure article URL',()=>{
 const {api}=rig(()=>null);
 const article='https://de.wiktionary.org/wiki/Haus';
 for(const url of [article,'https://de.wiktionary.org.invalid/wiki/Haus','https://wrong@de.wiktionary.org/wiki/Haus','http://de.wiktionary.org/wiki/Haus']){
   const data=api.lexeme('de','Haus',{word:'Haus',entries:[],source:{url}});
   assert.equal(data.source,url===article?article:'https://en.wiktionary.org/wiki/Haus');
 }
});
