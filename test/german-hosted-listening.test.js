'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const root=path.resolve(__dirname,'..'), read=p=>fs.readFileSync(path.join(root,p),'utf8');
const src=read('js/german-exam.js'), bank=JSON.parse(read('questions/german-exam/v2/a2.json'));
async function app({hash='#/exam/german/a2/1/listen',local=false,match=true}={}) {
  const location={hash}, store=new Map(), state={html:'',renders:0}, ui={}, winEvents={}, docEvents={}, audio=[], plays=[], spoken=[];
  const sessionStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Audio {
    constructor(){audio.push(this);}
    removeAttribute(k){delete this[k];} load(){}
  }
  const document={hidden:false,addEventListener:(k,v)=>docEvents[k]=v,getElementById:()=>null};
  const track={url:'https://example.invalid/pilot.mp3',cues:bank.rounds[0].listen.map((_,i)=>({i}))};
  const window={location,sessionStorage,Audio,scrollTo(){},addEventListener:(k,v)=>winEvents[k]=v,
    PilotListening:{german:rows=>match&&rows[0].text===bank.rounds[0].listen[0].text?track:null,
      play:(t,q,callbacks)=>{assert.equal(t,track);const job={q,callbacks,cancelled:false};plays.push(job);return ()=>{job.cancelled=true;};}},
    speechSynthesis:{getVoices:()=>local?[{lang:'de-DE',localService:true}]:[],speak:u=>spoken.push(u),cancel(){}},
    SpeechSynthesisUtterance:class {constructor(text){this.text=text;}}
  };
  const host={addEventListener:(k,v)=>ui[k]=v,querySelector:()=>null};
  const ctx={window,location,sessionStorage,document,Intl,setInterval:()=>0,setTimeout:()=>0,clearTimeout(){},fetch:async()=>({ok:true,json:async()=>bank})};
  vm.runInNewContext(src,ctx);
  const api=window.GermanExam,render=()=>{state.html=api.render(location.hash);++state.renders;};
  api.mount(host,render);render();await new Promise(r=>setImmediate(r));
  const click=action=>ui.click({target:{closest:()=>({dataset:{deAction:action},disabled:false})}});
  const saved=()=>JSON.parse(store.get('vocab-master-german-mock-v1:'+hash)||'null');
  const metadata=ok=>{const a=audio.at(-1);if(ok){a.duration=207.48;a.onloadedmetadata();}else a.onerror();};
  return {state,render,click,saved,metadata,location,api,audio,plays,spoken,document,docEvents,ready:()=>{click('timed');if(!local)metadata(true);}};
}
test('hosted A2 checks metadata without starting playback or giving away timed content; starts clock only after success',async()=>{
  const a=await app();
  assert.match(a.state.html,/녹음 음원 연결 확인/);
  assert.doesNotMatch(a.state.html,/data-de-action="timed"[^>]*disabled/);
  a.click('voice-test');a.metadata(true);assert.equal(a.plays.length,0);assert.equal(a.saved(),null);
  a.click('timed');a.metadata(false);assert.equal(a.saved(),null);assert.match(a.state.html,/연결하지 못했어요/);
  a.ready();assert.ok(a.saved().end>Date.now());assert.equal(a.plays.length,0);
  assert.doesNotMatch(a.state.html,/Hier spricht Frau Roth/);assert.match(a.state.html,/남은 재생 2회/);
});
test('Teil 1 uses two starts, not attempts; hidden-page refund occurs once and deliberate stop does not refund',async()=>{
  const a=await app();a.ready();
  a.click('play');let p=a.plays.at(-1);p.callbacks.onError();assert.ok(!a.saved().plays[0]);assert.match(a.state.html,/차감되지 않았어요/);
  a.click('play');p=a.plays.at(-1);p.callbacks.onStart();p.callbacks.onStart();assert.equal(a.saved().plays[0],1);
  a.document.hidden=true;a.docEvents.visibilitychange();a.docEvents.visibilitychange();assert.equal(a.saved().plays[0],0);assert.ok(p.cancelled);
  p.callbacks.onStart();p.callbacks.onEnd();assert.equal(a.saved().plays[0],0);
  a.document.hidden=false;a.docEvents.visibilitychange();
  a.click('play');a.plays.at(-1).callbacks.onStart();a.click('stop-audio');assert.equal(a.saved().plays[0],1);
  a.click('play');p=a.plays.at(-1);p.callbacks.onStart();p.callbacks.onEnd();assert.equal(a.saved().plays[0],2);
  const count=a.plays.length;a.click('play');assert.equal(a.plays.length,count);assert.match(a.state.html,/data-de-action="play" disabled/);
});
test('Teil 3 selects the correct one-play clip, group navigation spends its play and review is unmetered',async()=>{
  const a=await app();a.ready();
  for(let i=0;i<6;i++)a.click('next');
  a.click('play');const p=a.plays.at(-1);assert.equal(p.q.i,6);p.callbacks.onStart();a.click('next');assert.ok(p.cancelled);
  a.click('prev');assert.equal(a.saved().plays[6],1);assert.match(a.state.html,/남은 재생 0회/);
  const n=a.plays.length;a.click('play');assert.equal(a.plays.length,n);
  a.click('finish');a.click('review-audio');const q=a.plays.at(-1);assert.equal(q.q.i,6);q.callbacks.onStart();q.callbacks.onEnd();assert.equal(a.saved().plays[6],1);
});
test('a failed started recording falls back to the same text, accounting for exactly one local play',async()=>{
  const a=await app({local:true});a.ready();
  a.click('play');let p=a.plays.at(-1);p.callbacks.onStart();p.callbacks.onError();assert.equal(a.saved().plays[0],0);
  const u=a.spoken.at(-1);assert.ok(bank.rounds[0].listen[0].text.startsWith(u.text));
  u.onstart();assert.equal(a.saved().plays[0],1);assert.match(a.state.html,/대신 기기의 독일어/);
  a.api.leave();assert.equal(a.saved().plays[0],0);p.callbacks.onEnd();assert.equal(a.saved().plays[0],0);
});
test('unmatched revisions and round 2 remain voice-only and timed route guard refuses programmatic starts',async()=>{
  for(const o of [{match:false},{hash:'#/exam/german/a2/2/listen'}]){
    const a=await app(o);assert.match(a.state.html,/data-de-action="timed"[^>]*disabled/);a.click('timed');assert.equal(a.saved(),null);assert.equal(a.audio.length,0);
  }
});
test('navigating away during a connectivity probe cannot start an old attempt',async()=>{
  const a=await app();a.click('timed');const late=a.audio.at(-1).onloadedmetadata;a.location.hash='#/exam';a.api.leave();late();assert.equal(a.saved(),null);
});
