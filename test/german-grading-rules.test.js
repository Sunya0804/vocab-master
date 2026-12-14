'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {randomUUID}=require('node:crypto');
const host=process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT='demo-vocab';
const skip=!host&&'Requires local demo-vocab Firestore emulator';
test('grading is gated by the admin-only control and a separate reviewer role',()=>{
  const rules=readFileSync(require.resolve('../firestore.rules'),'utf8');
  assert.match(rules,/gradingEnabled\(\)/);
  assert.match(rules,/deGradingReviewers/);
  assert.doesNotMatch(rules,/allow[^;]*if true;\s*}\s*match \/deGradingSubmissions/);
});
test('private submissions: login, consent, atomic audio, authorization, score, withdrawal, closed intake', {skip},async()=>{
  assert.equal(host,'127.0.0.1:8080');
  assert.equal(process.env.GCLOUD_PROJECT,PROJECT);
  const {initializeTestEnvironment}=require('@firebase/rules-unit-testing');
  const f=require('firebase/firestore');
  const env=await initializeTestEnvironment({projectId:PROJECT,firestore:{rules:readFileSync(require.resolve('../firestore.rules'),'utf8')}});
  const u='student', v='other', g='reviewer';
  const db=x=>env.authenticatedContext(x,{email_verified:true}).firestore();
  const [owner,other,reviewer]=[u,v,g].map(db);
  const anon=env.unauthenticatedContext().firestore();
  const unverified=env.authenticatedContext(u,{email_verified:false}).firestore();
  const doc=(d,id)=>f.doc(d,'deGradingSubmissions',id);
  const body=(d,id)=>f.doc(d,'deGradingSubmissions',id,'answer','body');
  const gate=d=>f.doc(d,'deGradingControl','config');
  const role=(d,id)=>f.doc(d,'deGradingReviewers',id);
  const data=(module='write',patch={})=>({uid:u,mode:'practice',level:'b1',round:2,module,taskIndex:0,
    status:'pending',schema:1,consent:1,createdAt:f.serverTimestamp(),...patch});
  const sample={text:'Guten Tag, ich möchte einen Termin vereinbaren.'};
  const audio={mime:'audio/webm',audio:f.Bytes.fromUint8Array(new Uint8Array(128))};
  const denied=request=>assert.rejects(request,{code:'permission-denied'});
  const submit=(d,id,info,answer)=>{const b=f.writeBatch(d);b.set(doc(d,id),info);b.set(body(d,id),answer);return b.commit();};
  const deletion=(d,id)=>{const b=f.writeBatch(d);b.delete(body(d,id));b.delete(doc(d,id));return b.commit();};
  const list=(d,...constraints)=>f.getDocs(f.query(f.collection(d,'deGradingSubmissions'),...constraints));
  const r={task:2,coherence:1,language:1,pronunciation:null,feedback:'핵심 요청이 보이지만 마무리를 보완하세요.',audioReviewed:false};
  const grade=(d,id,uid,result=r)=>f.updateDoc(doc(d,id),{status:'graded',reviewerUid:uid,gradedAt:f.serverTimestamp(),result});
  const w=randomUUID(), s=randomUUID();
  try {
    await denied(submit(owner,w,data(),sample));
    await denied(f.setDoc(gate(owner),{enabled:true}));
    const member=(d,uid)=>f.doc(d,'deGradingMembers',uid);
    await denied(f.setDoc(role(owner,u),{active:true}));
    await denied(f.setDoc(member(owner,u),{active:true}));
    await env.withSecurityRulesDisabled(async c=>{
      const d=c.firestore(); await f.setDoc(gate(d),{enabled:true}); await f.setDoc(role(d,g),{active:true});
    });
    assert.equal((await f.getDoc(gate(anon))).data().enabled,true);
    await denied(submit(owner,w,data(),sample));
    await env.withSecurityRulesDisabled(async c=>f.setDoc(member(c.firestore(),u),{active:true}));
    await denied(f.getDoc(member(other,u)));
    await denied(f.setDoc(doc(owner,w),data()));
    await denied(f.setDoc(body(owner,w),sample));
    await denied(submit(unverified,w,data(),sample));
    await denied(submit(anon,w,data(),sample));
    await denied(submit(other,w,data(),sample));
    await denied(submit(owner,w,data('write',{consent:0}),sample));
    await denied(submit(owner,w,data('write',{result:r}),sample));
    await denied(submit(owner,s,data('speak'),{...audio,mime:'text/html'}));
    await denied(submit(owner,s,data('speak'),{...audio,audio:f.Bytes.fromUint8Array(new Uint8Array(716801))}));
    await submit(owner,w,data(),sample);
    await submit(owner,s,data('speak'),audio);
    await denied(f.setDoc(body(owner,s),sample));
    assert.equal((await f.getDoc(body(owner,w))).data().text,sample.text);
    assert.equal((await f.getDoc(body(reviewer,s))).data().audio.toUint8Array().length,128);
    await denied(f.getDoc(body(other,w)));
    await denied(f.getDoc(doc(other,w)));
    await denied(f.getDoc(body(anon,s)));
    await denied(list(owner,f.limit(25)));
    await denied(list(anon,f.limit(25)));
    await denied(list(reviewer,f.limit(26)));
    assert.equal((await list(owner,f.where('uid','==',u),f.limit(25))).size,2);
    assert.equal((await list(reviewer,f.where('status','==','pending'),f.limit(25))).size,2);
    await denied(grade(owner,w,u));
    await denied(grade(other,w,v));
    await denied(grade(reviewer,w,u));
    await denied(grade(reviewer,w,g,{...r,audioReviewed:true,pronunciation:2}));
    await denied(grade(reviewer,s,g,{...r,pronunciation:2}));
    await grade(reviewer,w,g);
    await grade(reviewer,s,g,{...r,audioReviewed:true,pronunciation:1});
    await denied(grade(reviewer,s,g));
    assert.equal((await f.getDoc(doc(owner,w))).data().result.feedback,r.feedback);
    assert.equal((await list(reviewer,f.where('status','==','pending'),f.limit(25))).size,0);
    await denied(f.deleteDoc(doc(owner,w)));
    await denied(f.deleteDoc(body(owner,s)));
    await denied(deletion(reviewer,w));
    await denied(deletion(other,w));
    await deletion(owner,w);
    assert.equal((await f.getDoc(doc(reviewer,w))).exists(),false);
    await env.withSecurityRulesDisabled(c=>f.setDoc(gate(c.firestore()),{enabled:false}));
    await denied(submit(owner,randomUUID(),data(),sample));
    assert.equal((await f.getDoc(doc(owner,s))).data().status,'graded');
    await deletion(owner,s);
  } finally { await env.cleanup(); }
});

test('public Google intake requires atomic KST quotas, overrides and both project caps', {skip},async()=>{
  const {initializeTestEnvironment}=require('@firebase/rules-unit-testing');
  const f=require('firebase/firestore');
  const env=await initializeTestEnvironment({projectId:PROJECT,firestore:{rules:readFileSync(require.resolve('../firestore.rules'),'utf8')}});
  await env.clearFirestore();
  const db=(uid,provider='google.com',verified=true)=>env.authenticatedContext(uid,{email_verified:verified,firebase:{sign_in_provider:provider}}).firestore();
  const aa=db('quota-a'),bb=db('quota-b'),rr=db('review-queue');
  const stamp=()=>Math.floor((Date.now()+32400000)/86400000)*86400000-32400000;
  const day=stamp(), key=String(day);
  const doc=(d,id)=>f.doc(d,'deGradingSubmissions',id);
  const body=(d,id)=>f.doc(d,'deGradingSubmissions',id,'answer','body');
  const quota=(d,u,k=key)=>f.doc(d,'deGradingDailyUsers',u,'days',k);
  const global=(d,k=key)=>f.doc(d,'deGradingDaily',k);
  const overrides=(d,u)=>f.doc(d,'deGradingLimits',u);
  const control=d=>f.doc(d,'deGradingControl','config');
  const deny=p=>assert.rejects(p,{code:'permission-denied'});
  const count=async(d,doc)=> (await f.getDoc(doc)).data()?.count??0;
  const note={text:'Unpersönliche Schreibprobe.'};
  const voice={mime:'audio/webm',audio:f.Bytes.fromUint8Array(new Uint8Array(8))};
  async function put(d,u,{module='write', id=randomUUID(), at=day, skipPool=false, skipOwn=false, schema=2}={}){
    const b=f.writeBatch(d), k=String(at), createdAt=f.serverTimestamp();
    const info={uid:u,mode:'practice',level:'b1',round:1,module,taskIndex:0,status:'pending',schema,consent:1,createdAt};
    if(schema===2)info[module==='write'?'pendingWriteAt':'pendingSpeakAt']=createdAt;
    b.set(doc(d,id),info);
    b.set(body(d,id),module==='write'?note:voice);
    const fields={day:f.Timestamp.fromMillis(at),count:f.increment(1),lastAt:createdAt,lastId:id};
    if(!skipOwn)b.set(quota(d,u,k),fields,{merge:true});
    if(!skipPool)b.set(global(d,k),{...fields,speak:f.increment(module==='speak'?1:0)},{merge:true});
    await b.commit();return id;
  }
  const seed=(n,s)=>env.withSecurityRulesDisabled(c=>f.setDoc(global(c.firestore()),{
    count:n,speak:s,day:f.Timestamp.fromMillis(day),lastId:randomUUID(),lastAt:f.Timestamp.fromMillis(Date.now()-3000)
  }));
  try {
    await env.withSecurityRulesDisabled(async c=>{
      const admin=c.firestore();
      await f.setDoc(control(admin),{enabled:true,googleOpen:true});
      await f.setDoc(f.doc(admin,'deGradingReviewers','review-queue'),{active:true});
    });
    await deny(put(db('wrong-provider','password'),'wrong-provider'));
    await deny(put(db('not-verified','google.com',false),'not-verified'));
    await deny(put(aa,'quota-a',{schema:1,skipOwn:true,skipPool:true}));
    await deny(put(aa,'quota-a',{skipPool:true}));
    await deny(put(aa,'quota-a',{skipOwn:true}));
    await deny(put(aa,'quota-a',{at:day-86400000}));
    await deny(put(aa,'quota-a',{at:day+86400000}));
    await deny(f.setDoc(overrides(aa,'quota-a'),{daily:20}));
    await deny(f.getDoc(quota(bb,'quota-a')));
    await deny(f.getDoc(global(aa)));
    const first=await put(aa,'quota-a');
    await put(aa,'quota-a',{module:'speak'});
    const race=await Promise.allSettled([put(aa,'quota-a'),put(aa,'quota-a')]);
    assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
    assert.equal(await count(aa,quota(aa,'quota-a')),3);
    const remove=f.writeBatch(aa);remove.delete(doc(aa,first));remove.delete(body(aa,first));await remove.commit();
    await deny(put(aa,'quota-a',{id:first})); // deletion or ticket reuse cannot replenish quota
    assert.equal(await count(aa,quota(aa,'quota-a')),3);
    await env.withSecurityRulesDisabled(c=>f.setDoc(overrides(c.firestore(),'quota-a'),{daily:5}));
    await put(aa,'quota-a');await put(aa,'quota-a');
    await deny(put(aa,'quota-a'));
    assert.equal(await count(aa,quota(aa,'quota-a')),5);
    assert.equal(await count(rr,global(rr)),5);
    await seed(59,12);
    await deny(put(bb,'quota-b',{module:'speak'}));
    assert.equal(await count(bb,quota(bb,'quota-b')),0);
    await put(bb,'quota-b');
    await deny(put(bb,'quota-b')); // independent total daily ceiling
    assert.equal(await count(rr,global(rr)),60);
    assert.equal(await count(bb,quota(bb,'quota-b')),1);
    await env.withSecurityRulesDisabled(c=>f.setDoc(control(c.firestore()),{enabled:false,googleOpen:true}));
    await seed(0,0);
    await deny(put(bb,'quota-b'));
  } finally {await env.cleanup();}
});

test('the writing queue cannot be hidden behind speaking, and removes graded items', {skip},async()=>{
  const {initializeTestEnvironment}=require('@firebase/rules-unit-testing');
  const f=require('firebase/firestore');
  const env=await initializeTestEnvironment({projectId:PROJECT,firestore:{rules:readFileSync(require.resolve('../firestore.rules'),'utf8')}});
  await env.clearFirestore();
  const reader=env.authenticatedContext('review-lane',{email_verified:true}).firestore();
  const normal=env.authenticatedContext('private-owner',{email_verified:true}).firestore();
  const col='deGradingSubmissions', old='zz-older-writing', newer='zz-newer-writing';
  const ts=n=>f.Timestamp.fromMillis(100000+n);
  await env.withSecurityRulesDisabled(async c=>{
    const db=c.firestore(), b=f.writeBatch(db);
    b.set(f.doc(db,'deGradingReviewers','review-lane'),{active:true});
    for(let i=0;i<25;i++)b.set(f.doc(db,col,'aa-speech-'+i),{uid:'other',status:'pending',module:'speak',pendingSpeakAt:ts(10+i)});
    b.set(f.doc(db,col,old),{uid:'other',status:'pending',module:'write',pendingWriteAt:ts(0)});
    b.set(f.doc(db,col,newer),{uid:'other',status:'pending',module:'write',pendingWriteAt:ts(1)});
    await b.commit();
  });
  const queue=d=>f.getDocs(f.query(f.collection(d,col),f.orderBy('pendingWriteAt'),f.limit(25)));
  try {
    assert.deepEqual((await queue(reader)).docs.map(x=>x.id),[old,newer]);
    await assert.rejects(queue(normal),{code:'permission-denied'});
    await f.updateDoc(f.doc(reader,col,old),{status:'graded',result:{task:2,coherence:2,language:2,pronunciation:null,feedback:'연습 평가',audioReviewed:false},gradedAt:f.serverTimestamp(),reviewerUid:'review-lane',pendingWriteAt:f.deleteField(),pendingSpeakAt:f.deleteField()});
    assert.deepEqual((await queue(reader)).docs.map(x=>x.id),[newer]);
  } finally {await env.cleanup();}
});
