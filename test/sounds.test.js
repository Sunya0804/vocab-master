'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../js/sounds.js'),'utf8');
const key='vocab-master-sound-effects';
function harness(init=false){
  const events={}, pitches=[], starts=[], stops=[], errors=[], records=new Map(init?[[key,'on']]:[]);
  const storage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)};
  const speech={speaking:false,pending:false};let initialized=0;
  class AudioContext{
    constructor(){initialized++;this.state='suspended';this.currentTime=1;this.destination={};}
    async resume(){this.state='running';}
    createOscillator(){return {frequency:{setValueAtTime:hz=>pitches.push(hz)},connect(){},disconnect(){},start:at=>starts.push(at),stop:at=>stops.push(at)};}
    createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}
  }
  const document={hidden:false,addEventListener:(k,f)=>{events[k]=f;},getElementById:()=>null};
  const window={localStorage:storage,AudioContext,speechSynthesis:speech,addEventListener:(k,f)=>{events[k]=f;}};
  vm.runInNewContext(source,{window,document});
  return {document,window,records,pitches,starts,stops,errors,speech,instances:()=>initialized,
    audio:window.AppSounds,change:value=>events.change({target:{id:'sound-effects-enabled',checked:value}}),
    preview:key=>events.click({target:{closest:()=>({dataset:{soundPreview:key}})}}),
    hide:()=>{document.hidden=true;events.visibilitychange();}};
}
const tick=()=>new Promise(r=>setImmediate(r));
test('automatic sound is opt-in, but previews can be played while muted',async()=>{
  const h=harness();h.audio.answer(true);h.audio.complete();await tick();assert.equal(h.instances(),0);
  h.preview('correct');await tick();assert.equal(h.instances(),1);
  assert.deepEqual(h.pitches,[523.25,783.99]);assert.equal(h.records.has(key),false);
});
test('distinct incorrect and completion cues; no audio while speech or background is active',async()=>{
  const h=harness(true);h.audio.answer(false);await tick();
  assert.deepEqual(h.pitches,[415.30,329.63]);
  h.audio.complete();await tick();assert.deepEqual(h.pitches.slice(2),[523.25,659.25,783.99,1046.50]);
  h.speech.speaking=true;h.audio.answer(true);await tick();assert.equal(h.starts.length,6);
  h.speech.speaking=false;h.hide();h.audio.complete();await tick();assert.equal(h.starts.length,6);
});
test('muting cancels a cue awaiting browser audio and preserves the independent setting',async()=>{
  const h=harness(true);h.audio.answer(true);h.change(false);await tick();
  assert.equal(h.starts.length,0);assert.equal(h.records.get(key),'off');
});
