'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
const Core=require('../core.js'), routing=require('../js/cloze-routing.js');
const root=path.join(__dirname,'..'), output=path.join(root,'data');
const index=require('../packages/index.json');
const data={version:1,books:[]}, catalog=new Map(), examplesByLanguage={en:new Set(),de:new Set()};
const metrics={rows:0,mainEligible:0,alternateEligible:0,eligibleRows:0,excludedRows:0,languages:{en:0,de:0},byBook:[]};
for(const {file,id} of index){
 const book=JSON.parse(fs.readFileSync(path.join(root,'packages',file),'utf8')), lang=(book.lang||'en-US').split('-')[0];
 const values=new Set();let eligible=0,main=0,alternate=0;
 for(const word of book.words){
  for(const key of routing.keys(word[0],lang,word[2]))values.add(key);
  const source=[[word[3],word[4]],...Core.wordSenses(word).map(item=>item.slice(1))];
  let potential=0;
  for(const [i,[ex,ko]] of source.entries()){
   const task=Core.clozeExample([word[0],word[1],word[2],ex,ko],lang==='de');
   if(!task)continue;
   assert.ok(Core.clozeCorrect(task.answer,task.answer,lang==='de'));
   assert.equal(task.segments.map(s=>typeof s==='string'?s:s.blank).join(''),ex);
   examplesByLanguage[lang].add(JSON.stringify([word[0],ex]));
   potential++;
   if(i===0)main++;else alternate++;
  }
  eligible+=Number(potential>0);
 }
 metrics.rows+=book.words.length;metrics.languages[lang]+=book.words.length;metrics.eligibleRows+=eligible;
 metrics.mainEligible+=main;metrics.alternateEligible+=alternate;metrics.excludedRows+=book.words.length-eligible;
 metrics.byBook.push({id,lang,rows:book.words.length,eligible,main,alternate,keys:values.size});
 catalog.set(id,{values,lang});
 data.books.push({id,lang,bits:Buffer.from(routing.build(values)).toString('base64')});
}
for(const [id,{values,lang}] of catalog){
 const single={version:1,books:data.books.filter(x=>x.id===id)};
 for(const key of values)assert.deepEqual(routing.candidates(single,key,lang),[id],id+': '+key);
}
metrics.uniquePromptExamples=Object.fromEntries(Object.entries(examplesByLanguage).map(([k,v])=>[k,v.size]));
fs.mkdirSync(output,{recursive:true});
const bytes=JSON.stringify(data)+'\n',target=path.join(output,'cloze-lookup.json');
if(process.argv.includes('--check'))assert.equal(fs.readFileSync(target,'utf8'),bytes);
else fs.writeFileSync(target,bytes);
console.log(JSON.stringify({...metrics,bytes:Buffer.byteLength(bytes)},null,2));
