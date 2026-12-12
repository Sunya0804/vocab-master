/* Local, versioned prefix index derived from the full English Kaikki dump. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory;
 else root.DictionaryPrefix=factory({
   fetch:(...args)=>root.fetch(...args),base:()=>new URL('./data/english-dictionary/',document.baseURI),
   decompress:async bytes=>new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
 });
})(globalThis,function makePrefix(config){
 'use strict';
 const {fetch,base,decompress}=config, byFile=new Map();
 const url=file=>new URL(file,typeof base==='function'?base():base);
 const clean=value=>String(value??'').normalize('NFC').trim().replace(/\s+/g,' ').replace(/[’‘]/g,"'");
 const valid=value=>/^[\p{Script=Latin}][\p{Script=Latin}\p{Mark}\p{N} '‐.\-]{0,69}$/u.test(value);
 const bucket=x=>/^[a-z]$/.test(x[0])?x[0]:'other';
 // Source sort is by Unicode scalar values, not browser locale.
 function compare(a,b){
   if(a===b)return 0;
   let i=0,j=0;
   while(i<a.length&&j<b.length){
     const x=a.codePointAt(i),y=b.codePointAt(j);
     if(x!==y)return x-y;
     i+=x>0xffff?2:1;j+=y>0xffff?2:1;
   }
   return a.length-i-(b.length-j);
 }
 let meta,koMeta;
 const koPacks=new Map();
 function manifest(){
   return meta ||= Promise.resolve().then(()=>fetch(url('index.json'))).then(r=>{
     if(!r.ok)throw Error('English index unavailable');
     return r.json();
   }).then(m=>{if(m?.version!==1||!m.initial||!m.shards)throw Error('English index invalid');return m;})
   .catch(error=>{meta=null;throw error;});
 }
 function shard(file){
   if(!/^(?:[a-z]|other)-[a-f0-9]{12}\.json\.gz$/.test(file))return Promise.reject(Error('invalid file'));
   if(!byFile.has(file)){
     const pending=(async()=>{
       const r=await fetch(url(file));if(!r.ok)throw Error('English index range unavailable');
       let bytes=new Uint8Array(await r.arrayBuffer());
       if(bytes[0]===0x1f&&bytes[1]===0x8b)bytes=await decompress(bytes);
       if(bytes.byteLength>3500000)throw Error('English index range too large');
       const records=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
       if(!Array.isArray(records))throw Error('Invalid index rows');
       return records;
     })().catch(err=>{byFile.delete(file);throw err;});
     byFile.set(file,pending);
     if(byFile.size>10)byFile.delete(byFile.keys().next().value);
   }
   return byFile.get(file);
 }
 async function korean(input){
   const word=clean(input);
   if(!valid(word))return null;
   const m=await (koMeta ||= Promise.resolve().then(()=>fetch(url('ko-index.json'))).then(r=>{
     if(!r.ok)throw Error('Korean index unavailable');return r.json();
   }).then(m=>{if(m?.version!==1||!m.files)throw Error('Invalid Korean index');return m;})
   .catch(err=>{koMeta=null;throw err;}));
   const initial=word[0].toLowerCase(), groups=['abc','def','ghi','jklm','nop','qrs','tuvw','xyz'];
   const group=groups.find(g=>initial.length===1&&g.includes(initial))||'other';
   const file=m.files[group];
   if(!file||!/^ko-en-[a-f0-9]{12}\.json\.gz$/.test(file))return null;
   if(!koPacks.has(file)){
     const pending=(async()=>{
       const r=await fetch(url(file));if(!r.ok)throw Error('Korean dictionary data unavailable');
       let bytes=new Uint8Array(await r.arrayBuffer());
       if(bytes[0]===0x1f&&bytes[1]===0x8b)bytes=await decompress(bytes);
       if(bytes.byteLength>2200000)throw Error('Korean dictionary data too large');
       const result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
       if(!result||typeof result!=='object'||Array.isArray(result))throw Error('Korean dictionary data invalid');
       return {records:result,folded:new Map(Object.keys(result).map(head=>[head.toLowerCase(),head]))};
     })().catch(err=>{koPacks.delete(file);throw err;});
     koPacks.set(file,pending);
     if(koPacks.size>5)koPacks.delete(koPacks.keys().next().value);
   }
   const {records,folded}=await koPacks.get(file);
   const head=Object.hasOwn(records,word)?word:folded.get(word.toLowerCase());
   return head&&Array.isArray(records[head])?{head,entries:records[head]}:null;
 }
 function lowerBound(rows,query){
   let lo=0,hi=rows.length;
   while(lo<hi){const mid=(lo+hi)>>1;if(compare(rows[mid][0].toLowerCase(),query)<0)lo=mid+1;else hi=mid;}
   return lo;
 }
 async function suggest(input,limit=10){
   const q=clean(input).toLowerCase();if(!valid(q)||limit<1)return [];
   const m=await manifest(), b=bucket(q);
   // A one-letter input is satisfied by the manifest's small common-word list.
   if(Array.from(q).length===1 && b!=='other')return (m.initial[b]||[]).slice(0,limit);
   const upper=q+'\u{10ffff}', spans=(m.shards[b]||[]).filter(([start,end])=>compare(end,q)>=0&&compare(start,upper)<=0);
   const exact=[], remaining=[], seen=new Set();
   const popular=new Set((m.initial[b]||[]).map(row=>row[0].toLowerCase()));
   const score=row=>row[0].length + (popular.has(row[0].toLowerCase())?-50:0) + (/[. ]/.test(row[0])?8:0);
   const order=(a,b)=>score(a)-score(b)||compare(a[0].toLowerCase(),b[0].toLowerCase());
   const portions=await Promise.all(spans.map(([, ,file])=>shard(file)));
   for(const rows of portions){
     for(let i=lowerBound(rows,q);i<rows.length&&rows[i][0].toLowerCase().startsWith(q);i++){
       const row=rows[i],key=row[0].toLowerCase();
       if(seen.has(row[0]))continue;
       seen.add(row[0]);
       if(key===q){exact.push(row);continue;}
       if(remaining.length===limit&&order(row,remaining.at(-1))>=0)continue;
       const at=remaining.findIndex(item=>order(row,item)<0);
       if(at<0)remaining.push(row);else remaining.splice(at,0,row);
       if(remaining.length>limit)remaining.pop();
     }
   }
   return [...exact,...remaining].slice(0,limit);
 }
 return Object.freeze({suggest,manifest,korean,clean,compare});
});
