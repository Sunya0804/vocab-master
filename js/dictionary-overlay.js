/* On-demand English translations. Bloom routes are hints, never identity. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory;
  else root.DictionaryOverlay=factory({
    base:new URL('./data/english-dictionary/auto/',document.baseURI),
    fetch:(...args)=>root.fetch(...args),
    decompress:async bytes=>new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  });
})(globalThis,function makeOverlay(config){
  'use strict';
  const {base,fetch,decompress}=config,cache=new Map();
  function cached(file,loader,ttl=Infinity){
    const hit=cache.get(file);
    if(hit&&hit.expires>Date.now())return hit.promise;
    const promise=Promise.resolve().then(loader).catch(error=>{
      if(cache.get(file)?.promise===promise)cache.delete(file);
      throw error;
    });
    cache.set(file,{promise,expires:Date.now()+ttl});
    if(cache.size>24)cache.delete(cache.keys().next().value);
    return promise;
  }
  async function get(file){
    const response=await fetch(new URL(file,base),{cache:'no-cache'});
    if(!response.ok)throw Error('Translation data unavailable');
    return response;
  }
  function route(file,ttl){
    return cached(file,async()=>{
      const data=await (await get(file)).json();
      if(data?.version!==1||!Array.isArray(data.packs))throw Error('Invalid route');
      return data;
    },ttl);
  }
  function pack(file){
    return cached(file,async()=>{
      let bytes=new Uint8Array(await (await get(file)).arrayBuffer());
      if(bytes[0]===31&&bytes[1]===139)bytes=await decompress(bytes);
      if(bytes.length>1600000)throw Error('Oversized translation pack');
      return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    });
  }
  function possible(encoded,digest){
    const bits=atob(encoded);
    for(let j=0;j<32;j+=4){
      const i=digest.getUint32(j)%(bits.length*8);
      if(!(bits.charCodeAt(i>>3)&(1<<(i%8))))return false;
    }
    return true;
  }
  async function lookup(input){
    const word=String(input??'').normalize('NFC').trim().replace(/\s+/g,' ').replace(/[’‘]/g,"'");
    if(!word||word.length>250)return null;
    const lower=word.toLowerCase();
    const digest=new DataView(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(lower)));
    const prefix='route-'+digest.getUint8(0)%8;
    const active=await route(prefix+'.json',120000);
    const count=active.segments??0;
    if(!Number.isInteger(count)||count<0||count>64)return null;
    const pages=await Promise.all(Array.from({length:count},(_,i)=>route(prefix+'-'+i+'.json').catch(()=>null)));
    const files=new Set();
    for(const page of [...pages,active]){
      for(const [file,filter] of page?.packs||[]){
        if(/^ko-auto-[a-f0-9]{16}\.json\.gz$/.test(file)&&possible(filter,digest))files.add(file);
      }
    }
    const packs=await Promise.all([...files].map(file=>pack(file).catch(()=>null)));
    const candidates=new Set([word,lower]);
    const folded=new Set(packs.flatMap(p=>Object.keys(p||{}).filter(h=>h.toLowerCase()===lower)));
    if(folded.size===1&&packs.every(Boolean)&&pages.every(Boolean))candidates.add([...folded][0]);
    for(const head of candidates){
      const rows=packs.flatMap(p=>p&&Object.hasOwn(p,head)&&Array.isArray(p[head])?p[head]:[])
        .filter(row=>Array.isArray(row)&&['g','e'].includes(row[1])&&[row[0],row[2],row[3]].every(x=>typeof x==='string'&&x)&&Array.isArray(row[4]));
      if(rows.length)return {head,rows};
    }
    return null;
  }
  return Object.freeze({lookup});
});
