/* Progressive, release-pinned prerecorded audio. No discovery, media fetch, or
   permission prompt on startup; only the requested question bank opens a shard. */
(() => {
  'use strict';
  const safeKey=/^(?:en-mock-[1-9]\d{0,2}|en-practice-[1-4]|de-(?:mock|practice)-(?:a1|a2|b1|b2|c1|c2)-[1-9]\d?)$/;
  const safeAsset=/^https:\/\/github\.com\/Sunya0804\/vocab-master\/releases\/download\/[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*\.mp3$/;
  const hex64=/^[0-9a-f]{64}$/;
  const allowed=new WeakSet(), shards=new Map();
  let indexRequest=null,indexTime=0;
  const hash=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),v=>v.toString(16).padStart(2,'0')).join('');
  const fetchText=async name=>{
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),5000);
    try{
      const res=await fetch('./audio/catalog/'+name,{signal:controller.signal, cache:'no-cache',credentials:'same-origin'});
      if(!res.ok)throw Error('catalog unavailable');
      return await res.text();
    }finally{clearTimeout(timeout);}
  };
  function index() {
    if(!indexRequest||Date.now()-indexTime>300000) {
      indexTime=Date.now();
      indexRequest=fetchText('index.json').then(JSON.parse).then(i=>i.schema===1&&i.shards||{}).catch(()=>{indexRequest=null;return {};});
    }
    return indexRequest;
  }
  const span=(b,s,e)=>Array.isArray(b)&&b.length===2&&b.every(Number.isFinite)&&b[0]>=s&&b[1]>b[0]&&b[1]<=e;
  function catalog(data,key) {
    if(data?.schema!==1||data.key!==key||!Array.isArray(data.tracks))return null;
    const rows=new Map();
    for(const t of data.tracks){
      if(!safeAsset.test(t?.url)||!Number.isFinite(t.duration)||t.duration<=0||!Array.isArray(t.cues))return null;
      const track=Object.freeze({url:t.url,duration:t.duration});allowed.add(track);
      let prev=0;
      for(const c of t.cues){
        if(!c||typeof c.id!=='string'||!c.id||rows.has(c.id)||!hex64.test(c.sourceHash)||
          !span([c.start,c.end],prev,t.duration+.08))return null;
        if(c.passage!==undefined||c.questions!==undefined){
          if(!span(c.passage,c.start,c.end)||c.questions?.length!==3)return null;
          let p=c.passage[1];for(const q of c.questions){if(!span(q,p,c.end))return null;p=q[1];}
        }
        if(c.lines!==undefined){
          if(!Array.isArray(c.lines)||!c.lines.length)return null;
          let p=c.start;for(const line of c.lines){if(!span(line,p,c.end))return null;p=line[1];}
        }
        prev=c.end;
        rows.set(c.id,{track,cue:c});
      }
    }
    return rows;
  }
  async function getShard(key){
    const name=(await index())[key];
    if(typeof name!=='string'||!new RegExp('^'+key+'\\.[a-f0-9]{12,64}\\.json$').test(name))return null;
    if(shards.has(name))return shards.get(name);
    const load=fetchText(name).then(async text=>{
      if(!(await hash(text)).startsWith(name.split('.')[1]))return null;
      return catalog(JSON.parse(text),key);
    }).catch(()=>{shards.delete(name);return null;});
    shards.set(name,load);return load;
  }
  const enInput=(p,x)=>p<=2?[x.id,x.q??null,x.choices]:[x.id,x.script.map(s=>[s.s,s.t]),x.questions.map(q=>q.q)];
  // Rows are projections of the app's current, *displayed* source, including authored order.
  async function match(key,rows){
    const out=new Map();
    if(!safeKey.test(key)||!globalThis.crypto?.subtle)return out;
    try{
      const bank=await getShard(key);if(!bank)return out;
      await Promise.all(rows.map(async ({id,input,part,number})=>{
        const hit=bank.get(id);if(!hit || (number!=null&&hit.cue.number!==number)||
          (part!=null && (part>=3)!==Boolean(hit.cue.passage))||
          await hash(JSON.stringify(input))!==hit.cue.sourceHash)return;
        out.set(id,hit);
      }));
    }catch(_){/* Absent shard or unsupported browser: leave native audio available. */}
    return out;
  }
  Object.defineProperty(globalThis,'ListeningCatalog',{value:Object.freeze({match,enInput,allowed:t=>allowed.has(t)})});
})();
