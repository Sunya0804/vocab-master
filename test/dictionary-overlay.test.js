'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process'),{gunzipSync}=require('node:zlib');
const make=require('../js/dictionary-overlay.js');

test('publisher and reader share exact identity, preserve bilingual text and append without replacing',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ko-pack-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const input=path.join(tmp,'input.jsonl'),out=path.join(tmp,'auto');
  function emit(rows){
    fs.writeFileSync(input,rows.map(row=>JSON.stringify(row)).join('\n'));
    return JSON.parse(execFileSync('python3',[path.join(__dirname,'../scripts/pack-dictionary-ko.py'),input,'--output',out],{stdio:'pipe'}));
  }
  const dict=path.join(__dirname,'../data/english-dictionary');
  const koManifest=JSON.parse(fs.readFileSync(path.join(dict,'ko-index.json')));
  const first=Object.values(koManifest.files)[0];
  const original=Object.values(JSON.parse(gunzipSync(fs.readFileSync(path.join(dict,first))))).flat().flatMap(e=>e.examples)[0];
  const gloss={kind:'gloss',headword:'café',pos:'noun',text:'A small coffee shop.',ko:'작은 커피 가게.',aliases:[{headword:'cafe',pos:'noun'}]};
  const example={kind:'example',headword:'café',pos:'noun',text:'At the café.',ko:'카페에서.'};
  const stats=emit([gloss,{...example,text:original[0]}]);
  assert.equal(stats.already_bilingual,1);assert.equal(stats.added_slots,2);
  assert.equal(emit([gloss]).added_distinct,0);
  assert.equal(emit([example]).added_distinct,1);
  assert.throws(()=>emit([{...gloss,ko:'다른 번역'}]),/conflicting/);
  assert.throws(()=>emit([{...gloss,id:'wrong'}]),/digest mismatch/);
  assert.throws(()=>emit([{...example,ref:'citation'}]),/not a publishable/);
  const seen=[];
  function client(){
    return make({base:'https://example.org/auto/',decompress:gunzipSync,fetch:async url=>{
      const name=path.basename(url.pathname);seen.push(name);
      return new Response(fs.readFileSync(path.join(out,name)));
    }});
  }
  const app=client();
  assert.deepEqual(seen,[]);
  const found=await app.lookup(' cafe\u0301 ');
  assert.deepEqual(found.rows.map(row=>row[3]),[gloss.ko,example.ko]);
  assert.equal(seen.filter(name=>name.endsWith('.json')).length,1);
  const requests=seen.length;
  assert.equal((await app.lookup('CAFÉ')).rows.length,2);
  assert.equal(seen.length,requests);
  assert.equal((await app.lookup('cafe')).rows.length,1);
  emit(['Friday','ABC','Abc'].map(headword=>({...gloss,aliases:[],headword})));
  assert.equal((await client().lookup('friday')).head,'Friday');
  assert.equal(await client().lookup('abc'),null);
  assert.equal((await client().lookup('Abc')).head,'Abc');
  // Simulate rollover and force every probed key to be a Bloom positive.
  const route=path.join(out,seen[0]);
  const catalog=JSON.parse(fs.readFileSync(route));
  fs.writeFileSync(route.replace('.json','-0.json'),JSON.stringify(catalog));
  fs.writeFileSync(route,JSON.stringify({version:1,segments:1,packs:[]}));
  assert.equal((await client().lookup('café')).rows.length,2);
  for(let n=0;n<8;n++)fs.writeFileSync(path.join(out,'route-'+n+'.json'),JSON.stringify({version:1,packs:catalog.packs.map(([file])=>[file,'/w=='])}));
  assert.equal(await client().lookup('cafeteria'),null);
});
