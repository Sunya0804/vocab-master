/* App-authored English examples. No network except allowlisted same-origin assets. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory;
  else {
    const base=new URL('./data/english-dictionary/authored/',document.baseURI);
    const name='vocab-master-english-authored-examples-v1';
    root.DictionaryAuthoredExamples=factory({
      base,fetch:(...args)=>root.fetch(...args),
      cache:()=>root.caches.open(name),
      decompress:stream=>stream.pipeThrough(new DecompressionStream('gzip'))
    });
  }
})(globalThis,function createAuthoredExamples(config){
  'use strict';
  const {base,fetch,cache,decompress,now=Date.now}=config;
  const kind='app-authored-examples',indexName='index.json';
  const validFile=/^authored-examples-[a-f0-9]{16}\.json\.gz$/u;
  const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
  const memo=new Map();
  let indexJob=null,indexCached=null,indexUntil=0;
  const caps=Object.freeze({index:32*1024,pack:96*1024,inflate:1024*1024,heads:6000,
    groupsPerHead:32,examplesPerSense:4,displayGroups:12,displayExamples:24});
  const isObject=obj=>obj&&typeof obj==='object'&&!Array.isArray(obj);
  const isText=(s,length)=>typeof s==='string'&&s.length>0&&s.length<=length&&s===s.trim()&&
    s===s.normalize('NFC')&&!/[\p{Cc}\p{Cf}]/u.test(s);
  const isHead=s=>isText(s,250)&&/\p{Script=Latin}/u.test(s);
  const isPos=s=>isText(s,40)&&/^[a-z][a-z0-9_-]*$/u.test(s);
  const isGloss=s=>isText(s,1200)&&/\p{Script=Latin}/u.test(s);
  const isPair=r=>Array.isArray(r)&&r.length===2&&isText(r[0],380)&&/\p{Script=Latin}/u.test(r[0])&&
    isText(r[1],380)&&/\p{Script=Hangul}/u.test(r[1]);
  const identity=(pos,gloss)=>pos+'\u001f'+gloss;
  const sentence=s=>String(s??'').normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
  function bucket(head){
    let hash=0x811c9dc5;
    for(const byte of encoder.encode(head.normalize('NFC')))hash=Math.imul(hash^byte,0x01000193)>>>0;
    return (hash&255).toString(16).padStart(2,'0');
  }
  function schema(o){
    return isObject(o)&&o.version===1&&o.language==='en'&&o.kind===kind;
  }
  function manifestData(o){
    if(!schema(o)||typeof o.build!=='string'||!/^[a-f0-9]{64}$/u.test(o.build)||!isObject(o.files))
      throw new Error('Unsupported authored examples manifest');
    const routes=Object.entries(o.files);
    if(routes.length>256||routes.some(([b,file])=>!/^[a-f0-9]{2}$/u.test(b)||typeof file!=='string'||!validFile.test(file))||
       new Set(routes.map(([,f])=>f)).size!==routes.length)
      throw new Error('Invalid authored examples routes');
    return o;
  }
  function packData(o,b){
    if(!schema(o)||!isObject(o.heads))throw new Error('Unsupported authored examples pack');
    const entries=Object.entries(o.heads);
    if(!entries.length||entries.length>caps.heads)throw new Error('Invalid authored examples pack size');
    for(const [head,groups] of entries){
      if(!isHead(head)||bucket(head)!==b||!Array.isArray(groups)||!groups.length||groups.length>caps.groupsPerHead)
        throw new Error('Authored example head is outside the validated bucket');
      const seen=new Set();
      for(const g of groups){
        if(!Array.isArray(g)||g.length!==3||!isPos(g[0])||!isGloss(g[1])||!Array.isArray(g[2])||
           !g[2].length||g[2].length>caps.examplesPerSense||!g[2].every(isPair)||seen.has(identity(g[0],g[1])))
          throw new Error('Invalid authored examples sense group');
        const seenPairs=new Set(g[2].map(row=>sentence(row[0])));
        if(seenPairs.size!==g[2].length)throw new Error('Duplicate authored example text');
        seen.add(identity(g[0],g[1]));
      }
    }
    return o.heads;
  }
  async function dataBytes(response,limit){
    if(!response?.ok||!response.body||/\btext\/html\b/iu.test(response.headers?.get('content-type')||''))
      throw new Error('Optional authored examples unavailable');
    const reader=response.body.getReader(),chunks=[];let size=0;
    try{
      for(;;){
        const p=await reader.read();
        if(p.done)break;
        size+=p.value.byteLength;
        if(size>limit){void reader.cancel().catch(()=>{});throw new Error('Oversized authored examples asset');}
        chunks.push(p.value);
      }
    }finally{reader.releaseLock();}
    const out=new Uint8Array(size);let offset=0;
    for(const c of chunks){out.set(c,offset);offset+=c.length;}
    return out;
  }
  async function json(response,limit,inflated=0){
    let bytes=await dataBytes(response,limit);
    if(bytes[0]===31&&bytes[1]===139){
      if(!inflated||typeof decompress!=='function')throw new Error('Optional authored examples compression unavailable');
      bytes=await dataBytes(new Response(decompress(new Blob([bytes]).stream())),inflated);
    }
    return JSON.parse(decoder.decode(bytes));
  }
  function asset(file){
    if(file!==indexName&&!validFile.test(file))throw new Error('Invalid authored examples asset name');
    const url=new URL(file,base);
    if(url.origin!==base.origin||!url.href.startsWith(base.href))throw new Error('Authored examples asset outside its base');
    return url;
  }
  async function cacheObject(){
    try{return typeof cache==='function'?await cache():null;}catch(_){return null;}
  }
  async function remember(storage,key,copy,max){
    if(storage&&copy)try{
      await storage.put(key,copy);
      if(max){
        const packs=(await storage.keys()).filter(req=>validFile.test(new URL(req.url).pathname.split('/').at(-1)));
        await Promise.all(packs.slice(0,Math.max(0,packs.length-max)).map(old=>storage.delete(old)));
      }
    }catch(_){/* Unavailable storage does not block the selected dictionary entry. */}
  }
  async function manifest(){
    if(now()<indexUntil)return indexCached;
    if(indexJob)return indexJob;
    indexJob=(async()=>{
      const uri=asset(indexName),storage=await cacheObject();
      let response;
      try{response=await fetch(uri,{cache:'no-cache',credentials:'same-origin',redirect:'error'});}
      catch(_){
        try{
          const saved=await storage?.match(uri);
          return saved?manifestData(await json(saved,caps.index)):null;
        }catch(_){return null;}
      }
      if(response.status===404||response.status===410){
        try{await storage?.delete(uri);}catch(_){}
        return null;
      }
      try{
        const copy=storage?response.clone():null;
        const index=manifestData(await json(response,caps.index));
        await remember(storage,uri,copy);
        return index;
      }catch(_){return null;}
    })().then(value=>{indexCached=value;indexUntil=now()+120000;return value;})
      .finally(()=>{indexJob=null;});
    return indexJob;
  }
  async function pack(file,b){
    const key=b+':'+file;
    if(memo.has(key))return memo.get(key);
    const pending=(async()=>{
      const uri=asset(file),storage=await cacheObject();
      try{
        const hit=await storage?.match(uri);
        if(hit)return packData(await json(hit,caps.pack,caps.inflate),b);
      }catch(_){ /* Retry a broken local copy using the immutable asset. */ }
      const res=await fetch(uri,{credentials:'same-origin',redirect:'error'});
      const copy=storage?res.clone():null;
      const decoded=packData(await json(res,caps.pack,caps.inflate),b);
      await remember(storage,uri,copy,12);
      return decoded;
    })().catch(error=>{if(memo.get(key)===pending)memo.delete(key);throw error;});
    memo.set(key,pending);
    if(memo.size>8)memo.delete(memo.keys().next().value);
    return pending;
  }
  async function lookup(query,overlay,sourceExamples=[]){
    if(typeof query!=='string'||!isHead(overlay?.head)||!Array.isArray(overlay.rows)||
      query.trim().normalize('NFC')!==overlay.head)return null;
    const {head}=overlay,glosses=new Map(),duplicates=new Set();
    const used=new Set(Array.isArray(sourceExamples)?sourceExamples.slice(0,1500).filter(x=>typeof x==='string').map(sentence):[]);
    for(const row of overlay.rows){
      if(!Array.isArray(row))continue;
      const [pos,k,text,ko]=row;
      if(k==='e'&&typeof text==='string')used.add(sentence(text));
      if(k!=='g'||!isPos(pos)||!isGloss(text))continue;
      const k0=identity(pos,text);
      if(glosses.has(k0))duplicates.add(k0);
      else glosses.set(k0,typeof ko==='string'&&ko.length<=1200?ko:'');
    }
    for(const dupe of duplicates)glosses.delete(dupe);
    if(!glosses.size)return null;
    try{
      const b=bucket(head), index=await manifest();
      const file=index&&Object.hasOwn(index.files,b)?index.files[b]:null;
      if(!file)return null;
      const blocks=await pack(file,b);
      if(!Object.hasOwn(blocks,head))return null;
      const groups=[];let count=0;
      for(const [pos,gloss,examples] of blocks[head]){
        const key=identity(pos,gloss);
        if(!glosses.has(key))continue;
        const accepted=[];
        for(const pair of examples){
          const normalized=sentence(pair[0]);
          if(used.has(normalized)||count>=caps.displayExamples)continue;
          used.add(normalized);accepted.push(pair);count++;
        }
        if(accepted.length)groups.push({pos,gloss,koGloss:glosses.get(key),examples:accepted});
        if(groups.length>=caps.displayGroups||count>=caps.displayExamples)break;
      }
      return groups.length?{head,groups}:null;
    }catch(_){return null;}
  }
  return Object.freeze({lookup,bucket});
});
