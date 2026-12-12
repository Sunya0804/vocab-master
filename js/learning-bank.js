/* Versioned English problem content and separate learner history. */
(function(root, factory){
  'use strict';
  if(typeof module==='object' && module.exports) module.exports=factory;
  else root.LearningBank=factory({
    storage:()=>root.localStorage, fetch:(...args)=>root.fetch(...args),
    base:new URL('./questions/learning/',document.baseURI), crypto:root.crypto,
    changed:()=>root.CloudSync?.changed()
  });
})(globalThis,function createLearningBank(config){
  'use strict';
  const {storage,fetch,base,crypto}=config;
  const KEY='vocab-master-extra-practice-v1';
  const banks=['grammar','conversation'], prefixes={grammar:'gr',conversation:'cv'};
  const levels=['basic','intermediate','advanced'];
  const kinds={grammar:['completion','correction','equivalence','meaning'],conversation:['reply','next','intent','register']};
  const version=1, topicRe=/^[a-z]+(?:-[a-z]+)*$/, shaRe=/^[a-f0-9]{64}$/;
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const bounded=(n,max=100000)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
  const str=(s,max=1400)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
  const strings=(x,n,max)=>Array.isArray(x)&&x.length===n&&x.every(v=>str(v,max));
  const selected=x=>x===null||bounded(x,3);
  const bankOK=b=>banks.includes(b);
  const topicOK=t=>typeof t==='string'&&t.length<70&&topicRe.test(t);
  const normal=s=>s.normalize('NFKC').toLocaleLowerCase('en').trim().replace(/\s+/g,' ');
  const idTopic=(bank,id)=>{
    if(!bankOK(bank)||typeof id!=='string'||id.length>80)return null;
    const m=id.match(new RegExp('^'+prefixes[bank]+'-([a-z]+(?:-[a-z]+)*)-([0-9]{3})$'));
    return m&&topicOK(m[1])&&Number(m[2])>0?m[1]:null;
  };
  const fail=(message)=>{throw new Error(message);};
  const blank=()=>({version,banks:{grammar:{answers:{},session:null},conversation:{answers:{},session:null}}});
  function validSession(bank,s){
    return s===null||(object(s)&&topicOK(s.topic)&&['all',...levels].includes(s.level)&&['normal','wrong'].includes(s.mode)
      &&Array.isArray(s.ids)&&s.ids.length>0&&s.ids.length<=100&&new Set(s.ids).size===s.ids.length
      &&s.ids.every(id=>idTopic(bank,id)===s.topic)&&bounded(s.index,s.ids.length)&&selected(s.selected)
      &&typeof s.checked==='boolean'&&(!s.checked||s.selected!==null)&&bounded(s.correct,s.ids.length));
  }
  function validBackup(x){
    if(!object(x)||x.version!==version||!object(x.banks)||Object.keys(x.banks).length!==2)return false;
    return banks.every(bank=>{
      const v=x.banks[bank];
      return object(v)&&own(v,'session')&&validSession(bank,v.session)&&object(v.answers)
        &&Object.keys(v.answers).length<=2500&&Object.entries(v.answers).every(([id,a])=>
          !!idTopic(bank,id)&&object(a)&&bounded(a.attempts)&&a.attempts>0&&typeof a.lastCorrect==='boolean');
    });
  }
  function read(){
    const raw=storage().getItem(KEY);
    if(raw===null)return blank();
    const data=JSON.parse(raw); if(!validBackup(data))fail('Invalid learning history');
    return data;
  }
  function write(data){
    if(!validBackup(data))fail('Invalid learning history');
    storage().setItem(KEY,JSON.stringify(data));
    config.changed?.();
  }
  function access(bank){if(!bankOK(bank))fail('Unknown bank');return read();}
  function record(bank,entry,choice,session){
    if(!bankOK(bank)||!object(entry)||!topicOK(entry.topic)||idTopic(bank,entry.id)!==entry.topic||bank!==entry.bank||!bounded(entry.key,3)||!bounded(choice,3))
      fail('Invalid answer');
    const data=access(bank),slot=data.banks[bank],answers=slot.answers,old=answers[entry.id];
    const correct=entry.key===choice;
    if(session!==undefined){
      if(!session||!validSession(bank,session)||session.checked||session.selected!==choice||session.ids[session.index]!==entry.id)
        fail('Invalid grading checkpoint');
      const existing=slot.session;
      if(existing?.checked&&existing.index===session.index&&existing.mode===session.mode
          &&existing.ids.join('|')===session.ids.join('|')&&existing.correct===session.correct+Number(existing.selected===entry.key)){
        if(existing.selected===choice)return {correct};
        fail('Grading checkpoint already answered elsewhere');
      }
      slot.session={...session,checked:true,correct:session.correct+Number(correct)};
    }
    answers[entry.id]={attempts:Math.min(100000,(old?.attempts||0)+1),lastCorrect:correct};
    write(data);return {correct};
  }
  function answeredIds(bank,topic){
    return Object.keys(access(bank).banks[bank].answers).filter(id=>idTopic(bank,id)===topic);
  }
  function wrongIds(bank,topic){
    return Object.entries(access(bank).banks[bank].answers).filter(([id,a])=>idTopic(bank,id)===topic&&!a.lastCorrect).map(([id])=>id);
  }
  function summary(bank,topic,ids){
    return Object.entries(access(bank).banks[bank].answers).reduce((out,[id,a])=>{
      if(idTopic(bank,id)===topic&&(!ids||ids.has(id))){out.solved++;if(!a.lastCorrect)out.wrong++;}return out;
    },{solved:0,wrong:0});
  }
  // Use the last completed batch as a cursor, even if its last answer is now correct.
  // Keep content order and wrap once so an 11th still-wrong item cannot starve.
  function wrongBatch(rows,history,anchor,limit){
    const at=anchor ? rows.findIndex(row=>row.id===anchor)+1 : 0;
    const eligible=rows.filter(row=>history.has(row.id));
    if(eligible.length<=limit||at===0||at===rows.length)return eligible.slice(0,limit);
    return rows.slice(at).concat(rows.slice(0,at)).filter(row=>history.has(row.id)).slice(0,limit);
  }
  function saveSession(bank,session){
    if(!bankOK(bank)||!validSession(bank,session))fail('Invalid practice session');
    const data=access(bank);data.banks[bank].session=session;write(data);
  }
  function validEntry(entry,bank,topic){
    return object(entry)&&entry.bank===bank&&entry.topic===topic&&idTopic(bank,entry.id)===topic
      &&levels.includes(entry.level)&&kinds[bank].includes(entry.kind)&&str(entry.context,1700)&&str(entry.prompt,540)
      &&strings(entry.choices,4,540)&&new Set(entry.choices.map(normal)).size===4&&bounded(entry.key,3)
      &&object(entry.ko)&&str(entry.ko.context,1700)&&str(entry.ko.prompt,540)&&strings(entry.ko.choices,4,540)
      &&str(entry.explanation,1200)&&strings(entry.contrast,4,750);
  }
  function validManifest(m){
    if(!object(m)||m.version!==version||!object(m.banks)||Object.keys(m.banks).length!==2)return false;
    return banks.every(bank=>{
      const list=m.banks[bank];if(!Array.isArray(list)||list.length>40)return false;
      const seen=new Set();
      return list.every(t=>{
        if(!object(t)||!topicOK(t.id)||seen.has(t.id)||!str(t.title,60)||!bounded(t.total,100)||t.total===0||!object(t.levels)
          ||!shaRe.test(t.sha256||'')||levels.some(k=>!bounded(t.levels[k],100))
          ||levels.reduce((sum,k)=>sum+t.levels[k],0)!==t.total)return false;
        if(t.file!==bank+'/'+t.id+'.'+t.sha256.slice(0,20)+'.json')return false;
        seen.add(t.id);return true;
      });
    });
  }
  let manifestPromise;
  const topics=new Map();
  async function response(url,cache){
    const r=await fetch(new URL(url,base),{cache});
    if(!r.ok)fail('Practice content unavailable');
    return r;
  }
  function loadManifest(){
    if(manifestPromise)return manifestPromise;
    manifestPromise=(async()=>{
      const data=await (await response('index.json','no-cache')).json();
      if(!validManifest(data))fail('Invalid practice catalog');
      return data;
    })().catch(error=>{manifestPromise=null;throw error;});
    return manifestPromise;
  }
  async function checkedTopic(meta,bank,cache){
    const bytes=await (await response(meta.file,cache)).arrayBuffer();
    if(bytes.byteLength>650000)fail('Practice content is too large');
    if(!crypto?.subtle)fail('Practice content integrity requires a secure browser context');
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),d=>d.toString(16).padStart(2,'0')).join('');
    if(hash!==meta.sha256)fail('Practice content integrity mismatch');
    const rows=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    if(!Array.isArray(rows)||rows.length!==meta.total||
        rows.some(r=>!validEntry(r,bank,meta.id))||new Set(rows.map(r=>r.id)).size!==rows.length||
        levels.some(level=>rows.filter(r=>r.level===level).length!==meta.levels[level]))fail('Invalid practice bank');
    return rows;
  }
  async function loadTopic(bank,topic){
    if(!bankOK(bank)||!topicOK(topic))fail('Unknown topic');
    const manifest=await loadManifest();
    const meta=manifest.banks[bank].find(t=>t.id===topic);if(!meta)fail('Unknown topic');
    if(!topics.has(meta.file)){
      const pending=checkedTopic(meta,bank,'default')
        .catch(first=>/integrity mismatch/.test(first.message)?checkedTopic(meta,bank,'reload'):Promise.reject(first))
        .catch(error=>{topics.delete(meta.file);throw error;});
      topics.set(meta.file,pending);
    }
    return topics.get(meta.file);
  }
  return Object.freeze({KEY,loadManifest,loadTopic,summary,answeredIds,wrongIds,wrongBatch,record,saveSession,
    loadSession:bank=>access(bank).banks[bank].session,
    clearSession:bank=>saveSession(bank,null),
    validBackup, exportBackup:read, replaceBackup:write,
    reset:()=>{ storage().removeItem(KEY); config.changed?.(); }
  });
});
