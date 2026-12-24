'use strict';
const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createHash,webcrypto}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const digest=b=>createHash('sha256').update(b).digest('hex');
function environment(){
  const c={crypto:webcrypto,URL,TextEncoder,Uint8Array,TextDecoder,console,document:{baseURI:'https://sunya0804.github.io/vocab-master/'},location:{origin:'https://sunya0804.github.io'},setTimeout,clearTimeout};
  c.window=c;vm.createContext(c);
  for(const f of ['english-exam-content','english-exam-media','english-exam']) vm.runInContext(fs.readFileSync(path.join(root,'js',f+'.js'),'utf8'),c);
  return c;
}
const forms=(c)=>Object.entries(c.EnglishExamContent.forms).map(([k,pin])=>{
  const [e,id]=k.split('-'), raw=fs.readFileSync(path.join(root,'questions','english-exams','v1',e,id+'.'+pin.slice(0,16)+'.json'));
  assert.equal(digest(raw),pin);return JSON.parse(raw);
});
test('all 40 pinned forms preserve exact counts, unique IDs, all keys and review/evidence separation',()=>{
 const c=environment(),banks=forms(c),seen=new Set();let objective=0,open=0,clozes=0,chips=0,variants=0;
 assert.equal(banks.length,40);
 for(const b of banks){
   assert.equal(b.corpus,c.EnglishExamContent.corpus);
   const sizes=b.exam==='toefl'?{reading:50,listening:47,writing:12,speaking:11}:{listening:40,vocabulary:30,grammar:30,reading:35};
   for(const [s,qs] of Object.entries(b.sections)){
    assert.equal(qs.length,sizes[s]);
    for(const q of qs){
      assert.ok(!seen.has(q.id));seen.add(q.id);assert.ok(!('reviewEvidence'in q));
      if(typeof q.answer==='object'){open++;assert.equal(c.EnglishExam.verdict(q,'arbitrary answer'),null);assert.ok(q.answer.criteria.length>=2);continue;}
      objective++;
      assert.equal(c.EnglishExam.verdict(q,undefined),false);
      if(typeof q.answer==='number'){
        assert.equal(c.EnglishExam.verdict(q,q.answer),true);assert.equal(c.EnglishExam.verdict(q,(q.answer+1)%4),false);
      } else if(q.inputMode==='orderedChunks'){
        chips++;const order=q.answerChipOrder.map(v=>q.options.indexOf(v));assert.equal(c.EnglishExam.verdict(q,order),true,q.id);
        assert.equal(c.EnglishExam.verdict(q,order.slice(1)),false);assert.equal(c.EnglishExam.verdict(q,[]),false);
        if(q.acceptedAnswers.length>1)variants++;
      } else {
        clozes++;assert.equal(c.EnglishExam.verdict(q,' '+q.answer.toUpperCase()+' '),true,q.id);
        assert.equal(c.EnglishExam.verdict(q,'NO-SUCH-SUFFIX'),false);
      }
    }
   }
 }
 assert.deepEqual([seen.size,objective,open,clozes,chips],[5100,4840,260,600,200]);
 // Alternate orders are accepted based on explicit source variants, not fuzzy grammar.
 const q={inputMode:'orderedChunks',options:['now','come','please'],stimulus:{fixedPrefix:'',fixedSuffix:'.',slotCount:3},
 answer:'Please come now.',acceptedAnswers:['Please come now.','Come now please.']};
 assert.equal(c.EnglishExam.verdict(q,[1,0,2]),true);assert.equal(c.EnglishExam.verdict(q,[0,1,2]),false);assert.equal(c.EnglishExam.verdict(q,[0,1,1]),false);
});
test('role of shared TEPS clock, canonical routes and old tabs',()=>{
 const c=environment();for(const e of ['toefl','teps']) for(const f of ['01','20'])
 assert.equal(c.EnglishExam.route('#/exam/'+e+'/'+f).f,f);
 for(const h of ['#/exam/toefl/00','#/exam/toefl/21','#/exam/teps/01/writing','#/exam/toefl/01/x','#/exam/toefl/1'])
 assert.equal(c.EnglishExam.route(h),null);
 for(const h of ['#/exam','#/exam/german','#/exam/mock/1','#/exam/grammar','#/exam/conversation']) assert.equal(c.EnglishExam.isRoute(h),false);
 for(const s of ['vocabulary','grammar','reading'])assert.equal(c.EnglishExam.group('teps',s),'integrated');
});
test('stable item and bank hashes, strict release/relative track allowlist, no broken -> successful fallback',async()=>{
 const c=environment(),b=forms(c).find(b=>b.exam==='teps'),q=b.sections.listening[0],h='a'.repeat(64),media=c.EnglishExamMedia;
 const src=digest(Buffer.from(JSON.stringify([q.id,q.stimulusId,q.stimulus,q.prompt,q.options])));
 assert.equal(await media.sourceHash(q),src);
 const file='teps-listening-01-'+h.slice(0,12)+'.mp3',at=new URL('https://sunya0804.github.io/vocab-master/audio/english-exams/v1/teps-listening/01.json');
 const rel=media.trackUrl(at,at.origin,file);assert.ok(rel.endsWith('/teps-listening/'+file));
 assert.equal(media.trackUrl(at,at.origin,'https://example.com/'+file),null);
 assert.equal(media.trackUrl(at,at.origin,'../../../../wrong/'+file),null);
 assert.equal(media.trackUrl(at,at.origin,'https://github.com/other/project/releases/download/english-exams-audio-v1-20261224/'+file),null);
 assert.ok(media.trackUrl(at,at.origin,'https://github.com/Sunya0804/vocab-master/releases/download/english-exams-audio-v1-20261224/'+file));
 const m={schema:1,bank:'teps-listening',formId:'01',bankSha256:c.EnglishExamContent.banks['teps-listening'],track:{file,sha256:h,bytes:81600,duration:40},cues:{[q.id]:{start:0,end:12.1,stimulusId:q.stimulusId,sourceHash:src}}};
 c.fetch=async()=>({ok:true,json:async()=>m});assert.equal((await media.cueFor('teps-listening','01',q)).cue.end,12.1);
 await assert.rejects(media.cueFor('teps-listening','01',{...q,prompt:'wrong content'}),/mismatched/);
 m.cues[q.id].end=100;await assert.rejects(media.cueFor('teps-listening','01',q,true),/mismatched/);
 c.fetch=async()=>({ok:false});await assert.rejects(media.cueFor('teps-listening','01',q,true),/unavailable/);
});
test('cold seek never exposes earlier cue; out of range playback stops; late old events cannot start new question',()=>{
 const c=environment(),issued=[];
 class AudioMock{
   constructor(){this.l={};this.paused=true;this.readyState=0;this.currentTime=0;this.duration=120;issued.push(this);}
   addEventListener(n,fn){(this.l[n]??=[]).push(fn);}
   fire(n){for(const fn of this.l[n]||[])fn();}
   play(){this.paused=false;return Promise.resolve();}
   pause(){this.paused=true;this.fire('pause');}
   load(){} removeAttribute(){}
 }
 c.Audio=AudioMock;
 const events=[];
 c.EnglishExamMedia.play({url:'https://sunya0804.github.io/vocab-master/test.mp3',cue:{start:23,end:24}},false,s=>events.push(s));
 const a=issued[0];a.fire('playing');assert.equal(a.muted,true);
 a.fire('loadedmetadata');assert.equal(a.currentTime,23);a.readyState=3;a.fire('seeked');assert.equal(a.muted,false);assert.deepEqual(events,['playing']);
 a.currentTime=24.03;a.fire('timeupdate');assert.equal(a.paused,true);assert.deepEqual(events,['playing','ended']);
 c.EnglishExamMedia.play({url:'https://sunya0804.github.io/vocab-master/test.mp3',cue:{start:32,end:33}},false,s=>events.push(s));
 a.fire('playing');assert.deepEqual(events,['playing','ended']);c.EnglishExamMedia.stop();
});
test('resume preserves last open section and falls back safely for old schema-1 drafts',()=>{
 const c=environment(),b=forms(c).find(x=>x.exam==='toefl'&&x.formId==='20'),q=b.sections.writing[10];
 const old={mode:'practice',phase:{writing:{started:2,done:false}},pos:{writing:10},answers:{[q.id]:'saved email'}};
 assert.equal(c.EnglishExam.resumeSection('toefl',b,old),'writing');
 old.phase.listening={started:3,done:false};assert.equal(c.EnglishExam.resumeSection('toefl',b,old),'listening');
 old.lastSection='writing';assert.equal(c.EnglishExam.resumeSection('toefl',b,old),'writing');
 old.phase.writing.done=true;assert.equal(c.EnglishExam.resumeSection('toefl',b,old),'listening');
 old.mode='timed';assert.equal(c.EnglishExam.resumeSection('toefl',b,old),'reading');
 const teps=forms(c).find(x=>x.exam==='teps');
 const t={mode:'timed',phase:{listening:{done:true},integrated:{started:1,done:false}},pos:{grammar:3},answers:{},lastSection:'reading'};
 assert.equal(c.EnglishExam.resumeSection('teps',teps,t),'reading');
 delete t.lastSection;assert.equal(c.EnglishExam.resumeSection('teps',teps,t),'grammar');
 t.phase.integrated.done=true;assert.equal(c.EnglishExam.resumeSection('teps',teps,t),null);
});
test('actual waiting mutes and notifies; only real playback readiness resumes',()=>{
 const c=environment(),events=[];let a;
 class AudioMock {
  constructor(){a=this;this.l={};this.paused=true;this.readyState=3;this.currentTime=0;this.duration=24;}
  addEventListener(n,fn){(this.l[n]??=[]).push(fn);}
  fire(n){for(const f of this.l[n]||[])f();}
  play(){this.paused=false;return Promise.resolve();}
  pause(){this.paused=true;this.fire('pause');}
  load(){} removeAttribute(){}
 }
 c.Audio=AudioMock;c.EnglishExamMedia.play({url:'http://localhost/test.mp3',cue:{start:1,end:3}},false,e=>events.push(e));
 a.fire('loadedmetadata');a.fire('playing');assert.deepEqual(events,['playing']);
 a.currentTime=2;a.readyState=2;a.fire('waiting');assert.equal(a.muted,true);assert.deepEqual(events,['playing','buffering']);
 a.fire('timeupdate');assert.equal(a.muted,true);
 a.readyState=3;a.fire('playing');assert.equal(a.muted,false);assert.deepEqual(events,['playing','buffering','playing']);
 a.currentTime=3;a.fire('timeupdate');assert.deepEqual(events,['playing','buffering','playing','ended']);
 c.EnglishExamMedia.stop();
});
