'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../core.js');

function audioApp(saved = {}) {
  const timers = new Map(), spoken = [], events = {}, changes = [];
  const io = new Map([['vocab-master-listen', JSON.stringify(saved)]]);
  const voices = [{lang:'en-US',name:'David'}, {lang:'en-GB',name:'Hazel'}];
  const effects = {shuffles:0,cancels:0};
  const location = {hash:'#/listen/demo/0'};
  const host = {
    addEventListener(type,fn) { if (type==='change') changes.push(fn); else events[type]=fn; },
    contains:()=>false, querySelector:()=>null, querySelectorAll:()=>[]
  };
  const addEventListener = (name,fn) => { events[name]=fn; };
  const document = {hidden:false,querySelector:()=>host,getElementById:()=>null,addEventListener};
  const SpeechSynthesisUtterance = function(text) { this.text=text; };
  const window = {
    location, addEventListener, SpeechSynthesisUtterance,
    localStorage:{getItem:key=>io.get(key),setItem:(key,value)=>io.set(key,value)},
    speechSynthesis:{getVoices:()=>voices,speak:u=>spoken.push(u),cancel:()=>effects.cancels++}
  };
  let serial=0;
  const context = vm.createContext({
    window, document, location, SpeechSynthesisUtterance,
    setTimeout(fn,ms) { timers.set(++serial,{fn,ms}); return serial; },
    clearTimeout:id=>timers.delete(id),
    api:{...core,shuffle(words){ effects.shuffles++; return words.slice().reverse(); }}
  });
  const run = source => vm.runInContext(source,context);
  for (const file of ['shared','listen','exam','learning-ui']) {
    const js=fs.readFileSync(require.resolve('../js/'+file+'.js'),'utf8');
    run(js.replace('  window.LearningUI =','  window.harness = {views,renderContext}; window.LearningUI ='));
  }
  run("Core=api; state=Core.defaultState(); builtins=[{id:'demo',words:[['one','하나'],['two','둘']]}];" +
    "function render(){return renderListen(builtins[0],0,{label:'Day 1'});}" +
    "function visit(){listenSettings=loadListenSettings(); listening={route:location.hash,pkgId:'demo',words:builtins[0].words,index:0};return render();}");
  function finishLine() {
    spoken.at(-1).onend();
    // Advance only gaps between lines/words, never a speech watchdog.
    for (let n=0; n<3; n++) {
      const next = [...timers].find(([,t])=>t.ms<1000);
      if (!next) break;
      timers.delete(next[0]); next[1].fn();
    }
  }
  function dialogue(bank,text) {
    location.hash='#/exam/'+bank;
    window.LearningUI.mount(host,()=>{});
    const v=window.harness.views[bank], entry={context:text};
    v.run={ids:['demo'],index:0,checked:true};
    v.entries=new Map([['demo',entry]]);
    return window.harness.renderContext(entry);
  }
  function click(target,action='dialogue') {
    events.click({target:{closest:()=>({dataset:{learningAction:action,dialogue:target}})}});
  }
  return {run, spoken, io, voices, effects, events, document, window, timers, dialogue, click, finishLine,
    change:(id,checked)=>changes[0]({target:{id:'listen-'+id,checked}})};
}

test('legacy listening settings default to ordered single playback and save both switches in the original key',()=>{
  const h=audioApp({rate:1.2,examples:true,repeats:2,shuffle:'yes'});
  assert.doesNotMatch(h.run('visit()'),/id="listen-(loop|shuffle)" type="checkbox" checked/);
  h.change('loop',true);
  h.change('shuffle',true);
  assert.deepEqual(JSON.parse(h.io.get('vocab-master-listen')),{rate:1.2,examples:true,repeats:2,loop:true,shuffle:true});
  assert.deepEqual({...h.run('listenSettings')},{rate:1.2,examples:true,repeats:2}); // v1 backup fields
  const html=h.run('visit()');
  assert.match(html,/id="listen-loop" type="checkbox" checked/);
  assert.match(html,/id="listen-shuffle" type="checkbox" checked/);
  assert.equal(h.run('listening.words[0][0]'),'two');
  h.change('shuffle',false);
  assert.equal(h.run('listening.words[0][0]'),'one');
});

test('pause, resume, jump and repeat use the same shuffled queue without changing the book',()=>{
  const h=audioApp({loop:true,shuffle:true});
  h.run('visit(); toggleListening(); toggleListening(); toggleListening(); moveListening(1)');
  h.finishLine();
  assert.deepEqual(h.spoken.map(u=>u.text),['two','two','one','two']);
  assert.equal(h.effects.shuffles,1);
  assert.equal(h.run('builtins[0].words[0][0]'),'one');
  h.change('loop',false);
  h.finishLine();
  h.finishLine();
  assert.equal(h.run('listening.finished && !listening.playing'),true);
  assert.equal(h.spoken.length,5);
});

test('switching order during playback replaces the active word and invalidates its pending callback',()=>{
  const h=audioApp();
  h.run('visit(); startListening()');
  const previous=h.spoken[0].onend;
  h.change('shuffle',true);
  previous();
  h.finishLine();
  assert.deepEqual(h.spoken.map(u=>u.text),['one','two','one']);
  assert.equal(h.effects.shuffles,1);
});

test('grammar inline dialogue and conversation lines use the same A/B voices for single and full playback',()=>{
  for (const bank of ['grammar','conversation']) {
    const h=audioApp();
    const html=h.dialogue(bank,['A: Ready?', 'B: Yes!', 'A: Go.'].join(bank==='grammar'?' ':'\n'));
    assert.match(html,/대화 전체 듣기/);
    assert.equal((html.match(/data-dialogue="/g)||[]).length,4);
    h.click('1'); h.finishLine();
    h.click('all'); h.finishLine(); h.finishLine(); h.finishLine();
    assert.deepEqual(h.spoken.map(u=>u.text),['Yes!','Ready?','Yes!','Go.']);
    assert.deepEqual(h.spoken.map(u=>u.voice.name),['Hazel','David','Hazel','David']);
    assert.equal(h.timers.size,0);
  }
});

test('plain prompts stay plain and answer slots are displayed but skipped, including with only one voice',()=>{
  const h=audioApp();
  h.voices.pop();
  assert.doesNotMatch(h.window.harness.renderContext({context:'Read <this>.'}),/button|<this>/);
  const html=h.dialogue('conversation','A: OK?\nB: _____\nA: Thanks.\nB: [reply]');
  assert.match(html,/data-dialogue="1"[^>]*disabled/);
  h.click('all'); h.finishLine(); h.finishLine();
  assert.deepEqual(h.spoken.map(u=>u.text),['OK?','Thanks.']);
});

test('stop, next, bank exit, hiding and page departure prevent late speech callbacks from advancing',()=>{
  for (const stop of [
    h=>h.click('all'), h=>h.click(null,'next'), h=>h.window.LearningUI.leave('conversation'),
    h=>{h.document.hidden=true;h.events.visibilitychange();}, h=>h.events.pagehide()
  ]) {
    const h=audioApp();
    h.dialogue('conversation','A: Ready?\nB: Yes!');
    h.click('all');
    const late=h.spoken[0].onend;
    stop(h); late();
    assert.equal(h.effects.cancels,1);
    assert.equal(h.timers.size,0);
    assert.equal(h.spoken.length,1);
  }
});

test('leaving while voices load cancels the wait before any speech starts',()=>{
  const h=audioApp();
  h.voices.length=0;
  h.dialogue('grammar','A: Are you ready? B: Yes!');
  h.click('all');
  const pending=[...h.timers.values()][0];
  h.window.LearningUI.leave('grammar');
  pending.fn();
  assert.equal(h.timers.size,0);
  assert.equal(h.spoken.length,0);
});
