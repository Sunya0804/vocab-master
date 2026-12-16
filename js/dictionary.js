/* Language-specific lookups in the public Wiktionary index, with a bounded local cache. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory;
  else root.PublicDictionary=factory({
    fetch:(...args)=>root.fetch(...args), caches:()=>root.caches,
    location:document.baseURI, online:()=>root.navigator.onLine,
  });
})(globalThis,function createDictionary(config){
  'use strict';
  const {fetch,caches,location,online=()=>true,now=Date.now}=config;
  const SERVICE='https://freedictionaryapi.com';
  const SOURCE='https://en.wiktionary.org';
  const LICENSE='https://creativecommons.org/licenses/by-sa/4.0/';
  const CACHE='vocab-master-dictionary-lookups-v1', LIMIT=120, MAX_AGE=7*86400000;
  const supports=lang=>lang==='en'||lang==='de';
  const clean=value=>String(value??'').normalize('NFC').trim().replace(/\s+/g,' ').replace(/[’‘]/g,"'");
  const validQuery=value=>/^[\p{Script=Latin}][\p{Script=Latin}\p{Mark}\p{N} '‐.\-]{0,69}$/u.test(value);
  const str=(value,size=500)=>typeof value==='string'?value.trim().slice(0,size):'';
  const bounded=(value,fn,size)=>Array.isArray(value)?value.slice(0,size).map(fn).filter(Boolean):[];
  const tags=value=>[...new Set(bounded(value,x=>str(x,40),35))];
  const handNotes={
    en:{
      archduke:{ko:'대공 (오스트리아 합스부르크 왕가의 칭호)',example:'The museum displayed a letter written by an Austrian archduke.',translation:'그 박물관은 오스트리아 대공이 쓴 편지를 전시했다.'},
      imperialism:{ko:'제국주의',example:'The class discussed how imperialism shaped trade and political power in the region.',translation:'수업에서는 제국주의가 그 지역의 교역과 정치 권력에 어떤 영향을 주었는지 토론했다.'}
    },de:{}
  };
  function lexeme(lang,query,data){
    if(!supports(lang)||!Array.isArray(data?.entries))throw Error('사전 응답 형식이 달라졌어요.');
    const word=str(data.word,90)||query;
    const flat=(list,depth=0)=>bounded(list,s=>{
      const definition=str(s?.definition,1200);
      const ko=bounded(s?.translations,t=>t?.language?.code==='ko'?str(t.word,100):'',1000).slice(0,8);
      return {definition,tags:tags(s?.tags),examples:bounded(s?.examples,e=>str(e,380),2),ko:[...new Set(ko)],
        nested:depth<2?flat(s?.subsenses,depth+1):[]};
    },35).flatMap(({nested,...sense})=>[(sense.definition?sense:null),...nested].filter(Boolean));
    const entries=data.entries.filter(e=>e?.language?.code===lang).slice(0,18).flatMap(e=>{
      const senses=flat(e.senses).slice(0,40);
      const forms=bounded(e.forms,f=>{
        const form=str(f?.word,90), meta=tags(f?.tags);
        return form&&meta.includes('plural')?form:'';
      },80).slice(0,5);
      return senses.length?[{pos:str(e.partOfSpeech,40),forms:[...new Set(forms)],senses}]:[];
    });
    const u=String(data.source?.url||'');
    let source=SOURCE+'/wiki/'+encodeURIComponent(word);
    try {
      const parsed=new URL(u);
      if((parsed.origin===SOURCE||parsed.origin==='https://de.wiktionary.org')&&
         !parsed.username&&!parsed.password&&parsed.pathname.startsWith('/wiki/')&&parsed.pathname.length>6)source=parsed.href;
    } catch (_) { /* Use the standard article link. */ }
    return {word,lang,entries,source,license:LICENSE,own:Object.hasOwn(handNotes[lang],word.toLowerCase())?handNotes[lang][word.toLowerCase()]:null};
  }
  function localNote(lang,query){
    const choice=handNotes[lang];const key=query.toLowerCase();
    return Object.hasOwn(choice,key)?{lang,word:query,entries:[],source:SOURCE+'/wiki/'+encodeURIComponent(key),license:LICENSE,own:choice[key]}:null;
  }
  const inFlight=new Map();
  async function lookup(lang,input){
    const query=clean(input);
    if(!supports(lang)||!validQuery(query))return {status:'invalid'};
    const url=SERVICE+'/api/v1/entries/'+lang+'/'+encodeURIComponent(query)+'?translations=true';
    if(inFlight.has(url))return inFlight.get(url);
    const task=(async()=>{
      let cache=null,key=null,previous=null;
      try {
        cache=await caches()?.open(CACHE);
        if(cache)key=new URL('./__dictionary_cache__/'+lang+'/'+encodeURIComponent(query),location).href;
        const hit=key&&await cache.match(key);
        if(hit)previous=await hit.json();
      }catch(_){/* Storage is optional. */}
      if(previous&&previous.at+MAX_AGE>now())return {status:'ready',data:previous.data,cached:true};
      const note=localNote(lang,query);
      if(!online())return previous?{status:'ready',data:previous.data,cached:true}:note?{status:'ready',data:note,local:true}:{status:'offline'};
      try{
        const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),9000);
        let response,payload;
        try{
          const get=word=>fetch(SERVICE+'/api/v1/entries/'+lang+'/'+encodeURIComponent(word)+'?translations=true',{
            signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'
          });
          response=await get(query);
          const alternative=lang==='de'?(query[0]===query[0].toUpperCase()?query[0].toLowerCase()+query.slice(1):query[0].toUpperCase()+query.slice(1)):query.toLowerCase();
          if(response.status===404&&alternative!==query)response=await get(alternative);
          if(response.status===404)return note?{status:'ready',data:note,local:true}:{status:'empty'};
          if(response.status===429)return previous?{status:'ready',data:previous.data,cached:true}:{status:'rate'};
          if(!response.ok)throw Error('Dictionary unavailable');
          const text=await response.text();
          if(text.length>6000000)throw Error('Dictionary response too large');
          payload=JSON.parse(text);
        }finally{clearTimeout(timeout);}
        const data=lexeme(lang,query,payload);
        if(!data.entries.length)return note?{status:'ready',data:note,local:true}:{status:'empty'};
        if(key)try{
          await cache.put(key,new Response(JSON.stringify({at:now(),data}),{headers:{'Content-Type':'application/json'}}));
          const records=await cache.keys();
          if(records.length>LIMIT)await Promise.all(records.slice(0,records.length-LIMIT).map(record=>cache.delete(record)));
        }catch(_){/* Lookup still works when the cache is full or disabled. */}
        return {status:'ready',data};
      }catch(_){return previous?{status:'ready',data:previous.data,cached:true}:note?{status:'ready',data:note,local:true}:{status:'error'};}
    })().finally(()=>inFlight.delete(url));
    inFlight.set(url,task);
    return task;
  }
  return Object.freeze({lookup,localNote,clean,validQuery,lexeme,CACHE,SERVICE});
});
