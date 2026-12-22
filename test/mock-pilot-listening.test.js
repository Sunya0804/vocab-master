'use strict';
const {test} = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), Core = require('../core.js');
const bank = require('../questions/mock/mock-1.json');
const src = ['pilot-listening-cues','pilot-listening','exam','mock'].map(n =>
  fs.readFileSync(require.resolve('../js/' + n + '.js'), 'utf8')).join('\n');
function tab({tts = false, retry = false} = {}) {
  const context = vm.createContext({bank, Core, supportsSpeech:tts,
    location:{hash:'#/exam/mock/1'+(retry ? '/retry' : '')}, window:{scrollTo(){}},
    document:{hidden:false, getElementById:()=>null, querySelectorAll:()=>[]},
    render(){}, back:()=>'', intro:()=>'', icon:()=>'', escape:String, cancelSpeech(){}, haltListening(){},
    isObject:x => x !== null && typeof x === 'object' && !Array.isArray(x),
    listenVoices:()=>[{lang:'en-US',name:'Default'}], setTimeout:(f,ms)=>({f,ms}), clearTimeout(){},
    fetch:async()=>({status:200,ok:true,json:async()=>bank}), structuredClone});
  vm.runInContext(src, context);
  const run = s => vm.runInContext(s,context);
  run(`
    let started = [], spoken = null;
    globalThis.PilotListening = {...PilotListening, play(track, seg, handler) {
      const call = {seg,handler,canceled:false}; started.push(call);
      handler.onStart(); return ()=>{call.canceled=true;};
    }};
    speakQueue = (queue, controls) => { spoken = {queue,controls}; };
    saveMockState = () => true;
    const prep = async () => { await loadMockTest(1);
      mockState.progress[1] = {unit:0,section:'lc',answers:{},revision:1};
      const b = mockBanks[1]; mockRun = {test:1,route:location.hash,playing:false,status:'',fallback:!supportsSpeech&&!b.hosted};
    };
    const cur = () => started.at(-1);
  `);
  return run;
}
test('mock 1 loads its eligible recording and all 100 answer windows outside source editing silence',async()=>{
  const run=tab();await run('prep()');
  assert.equal(run('mockBanks[1].hosted?.cues.length'),54);
  assert.match(run('renderMockIntro(1)'),/미리 제작한 영어 음원/);
  const rows=run('mockBanks[1].lc.flatMap(u=>mockPilotQueue(mockBanks[1].hosted,u))');
  assert.deepEqual(Array.from(rows,s=>s.no),Array.from({length:100},(_,i)=>i+1));
  assert.equal(rows.filter(s=>s.gap===5000).length,31);
  assert.equal(rows.filter(s=>s.gap===8000).length,69);
  assert.ok(rows.every((s,i)=>s.end>s.start&&s.start>=(rows[i-1]?.end??0)));
  const cuts=run('mockBanks[1].hosted.cues');
  for (const cue of cuts) {
    const span=rows.filter(r=>r.start>=cue.start&&r.start<cue.end);
    assert.ok(span.length===1||span.length===3);
    assert.ok(span.every(s=>s.end<=cue.end));
  }
});
test('entry play, pause, fresh re-play, and navigation invalidation work with no speech API',async()=>{
  const run=tab();await run('prep();');
  await run('playMock()');
  assert.equal(run('cur().seg.no'),1);
  run('const stale = cur(); pauseMock(); stale.handler.onEnd()');
  assert.equal(run('stale.canceled && !mockRun.playing'),true);
  assert.equal(run('mockState.progress[1].unit'),0);
  await run('playMock()');
  assert.equal(run('cur().seg.start'),0);
  run('cur().handler.onEnd()');
  assert.equal(run('mockAudioTimer.ms'),5000);
  run('mockAudioTimer.f()');assert.equal(run('cur().seg.no'),2);
  run("location.hash='#/settings'; stopMockAudio(); cur().handler.onEnd()");
  assert.equal(run('cur().canceled'),true);
  assert.equal(run('mockState.progress[1].unit'),1);
});
test('wrong answer 33 replays the dialogue and only 33, with no examination wait',async()=>{
  const run=tab({retry:true});await run('prep()');
  await run("mockRun.retry={section:'lc',current:mockBanks[1].items[33]}; playMock()");
  assert.equal(run('cur().seg.label'),'지문');
  run('cur().handler.onEnd()');
  assert.equal(run('cur().seg.no'),33);
  assert.equal(run('cur().seg.gap'),0);
  assert.ok(run('cur().seg.start>503-.1 && cur().seg.end<507'));
  run('cur().handler.onEnd()');
  assert.equal(run('started.length'),2);assert.equal(run('mockRun.playing'),false);
});
test('transport failure after 32 falls back to TTS for 33 and 34, not dialogue or 32',async()=>{
  const run=tab({tts:true});await run('prep()');
  await run('mockState.progress[1].unit=31; playMock()');
  run('cur().handler.onEnd(); mockAudioTimer.f(); cur().handler.onError();');
  assert.deepEqual(Array.from(run('spoken.queue'),s=>s.label),['33번 질문','34번 질문']);
  assert.equal(run('spoken.queue.every(s=>s.gap===8000)'),true);
});
test('a transport error without device TTS exposes manual navigation and a transcript',async()=>{
  const run=tab();await run('prep()');await run('playMock()');
  run('cur().handler.onError()');
  assert.equal(run('mockRun.fallback && !mockRun.playing'),true);
  assert.match(run('renderMockLcControls()'),/대본/);
  assert.match(run('renderMockNav(mockBanks[1].lc, mockState.progress[1])'),/다음/);
});
