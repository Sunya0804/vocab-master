'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{gunzipSync}=require('node:zlib'),{createHash}=require('node:crypto');
const create=require('../js/dictionary-prefix.js');
const dir=path.join(__dirname,'../data/english-dictionary');
const files=[];
const prefix=create({base:'https://example.test/data/',decompress:gunzipSync,fetch:async url=>{
 const name=url.pathname.split('/').pop();files.push(name);return new Response(fs.readFileSync(path.join(dir,name)));
}});
test('full Kaikki prefix index integrity and source statistics',async()=>{
 const manifest=await prefix.manifest();let count=0,slang=0,ko=0;
 const seen=new Set();
 for(const [bucket,spans] of Object.entries(manifest.shards)){
  let last='';
  for(const [lo,hi,asset,length] of spans){
   assert.match(asset,new RegExp('^'+bucket+'-[a-f0-9]{12}\\.json\\.gz$'));
   const blob=fs.readFileSync(path.join(dir,asset)),digest=createHash('sha256').update(blob).digest('hex').slice(0,12);
   assert.equal(asset,bucket+'-'+digest+'.json.gz');const items=JSON.parse(gunzipSync(blob));
   assert.equal(length,items.length);
   assert.equal(items[0][0].toLowerCase(),lo);
   assert.equal(items.at(-1)[0].toLowerCase(),hi);
   for(const [head,flag,gloss] of items){
    assert.ok(!seen.has(head));seen.add(head);
    assert.ok(prefix.compare(last,head.toLowerCase())<=0);
    last=head.toLowerCase();count++;slang+=flag;ko+=!!gloss;
   }
  }
 }
 assert.equal(count,manifest.words);assert.equal(slang,manifest.slangTitles);assert.equal(ko,manifest.withKorean);
 assert.ok(count>1300000);
});
test('first letter gives immediate short suggestions, and case-insensitive prefixes load only overlapping shards',async()=>{
 await prefix.manifest();
 const before=files.length;
 const first=await prefix.suggest('a');assert.ok(first.length>5);
 assert.equal(files.length,before);
 assert.ok((await prefix.suggest('archd')).some(row=>row[0]==='archduke'));
 assert.equal((await prefix.suggest('IMPERIALISM'))[0][0].toLowerCase(),'imperialism');
 assert.ok((await prefix.suggest('rizz')).some(row=>row[0]==='rizz'&&row[1]===1));
 assert.deepEqual(await prefix.suggest('한글'),[]);
 assert.ok(files.length-before<10);
});

test('Korean Wiktionary supplement contains bilingual examples without conflating the English sense index',async()=>{
 const m=JSON.parse(fs.readFileSync(path.join(dir,'ko-index.json'),'utf8'));
 assert.equal(m.words,15346);
 let words=0;
 for(const file of Object.values(m.files)){
   const compressed=fs.readFileSync(path.join(dir,file));
   const content=JSON.parse(gunzipSync(compressed));words+=Object.keys(content).length;
   assert.equal(file,'ko-en-'+createHash('sha256').update(compressed).digest('hex').slice(0,12)+'.json.gz');
 }
 assert.equal(words,m.words);
 const k=await prefix.korean('Successive');assert.equal(k.head.toLowerCase(),'successive');
 assert.ok(k.entries.some(group=>group.glosses.some(gloss=>/[가-힣]/u.test(gloss))));
 assert.ok(k.entries.some(group=>group.examples.length));
});
