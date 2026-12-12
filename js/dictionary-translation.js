/* Translate only a displayed public dictionary definition or example, on request. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory;
 else root.DictionaryTranslation=factory({native:()=>root.Translator,fetch:(...args)=>root.fetch(...args)});
})(globalThis,function makeTranslator(config){
 'use strict';
 const {native,fetch}=config;
 const hangul=/[가-힣]/u;
 let local;
 const NETWORK='https://api.mymemory.translated.net/get';
 function plain(x){
   return String(x||'').replace(/&#(x[0-9a-f]+|[0-9]+);/gi,(full,value)=>{
     const n=value[0].toLowerCase()==='x'?parseInt(value.slice(1),16):Number(value);
     return n>0 && n<=0x10ffff ? String.fromCodePoint(n):full;
   }).replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').trim();
 }
 function groups(value){
   const measure=s=>new TextEncoder().encode(s).length;
   const segments=value.split(/\s+/u), chunks=[];let buf='';
   for(const word of segments){
     if(measure(word)>480)return [];
     const next=buf?buf+' '+word:word;
     if(measure(next)>480){chunks.push(buf);buf=word;}else buf=next;
   }
   if(buf)chunks.push(buf);
   return chunks.length<=3?chunks:[];
 }
 async function translate(raw){
   const source=String(raw||'').trim().replace(/\s+/gu,' ');
   if(!source||source.length>1200)return {status:'invalid'};
   try{
     const t=native();
     if(t){
       const opts={sourceLanguage:'en',targetLanguage:'ko'};
       const availability=await t.availability(opts);
       if(['available','downloadable','downloading'].includes(availability)){
         local ||= t.create(opts).catch(err=>{local=null;throw err;});
         const result=plain(await (await local).translate(source));
         if(hangul.test(result))return {status:'ready',text:result,kind:'device'};
       }
     }
   }catch(_){/* Fall back to the consented per-item public-text translation. */}
   const chunks=groups(source);
   if(!chunks.length)return {status:'long'};
   const out=[],controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
   try{
     for(const sample of chunks){
       const url=new URL(NETWORK);url.searchParams.set('q',sample);url.searchParams.set('langpair','en|ko');
       const response=await fetch(url.href,{signal:controller.signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
       if(response.status===429)return {status:'rate'};
       if(!response.ok)return {status:'error'};
       const data=await response.json();
       if(data.quotaFinished||Number(data.responseStatus)===429)return {status:'rate'};
       if(Number(data.responseStatus)!==200)return {status:'error'};
       const text=plain(data.responseData?.translatedText);
       if(!hangul.test(text))return {status:'error'};
       out.push(text);
     }
     return {status:'ready',text:out.join(' '),kind:'network'};
   }catch(_){return {status:'error'};}
   finally{clearTimeout(timer);}
 }
 return Object.freeze({translate,groups});
});
