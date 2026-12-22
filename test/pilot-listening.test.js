'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function setup() {
  const instances = [];
  const intervals = new Set();
  class Audio extends EventTarget {
    constructor() {
      super();
      this.currentTime=0; this.readyState=0; this.paused=true;
      this.seeking=false; this.duration=NaN; instances.push(this);
    }
    getAttribute() { return this.src || null; }
    removeAttribute() { this.src = ''; }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    event(name) { this.dispatchEvent(new Event(name)); }
  }
  const c = vm.createContext({Audio,
    setInterval(fn) { intervals.add(fn); return fn; },
    clearInterval(fn) { intervals.delete(fn); },
    queueMicrotask,performance
  });
  for (const f of ['pilot-listening-cues.js', 'pilot-listening.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../js',f),'utf8'),c);
  return {...c, instances, intervals};
}
const fixture = name => JSON.parse(fs.readFileSync(path.join(__dirname,'../questions',name),'utf8'));

test('only the exact published pilot listening data qualifies', () => {
  const {PilotListening:a} = setup();
  const en = fixture('mock/mock-1.json'), de = fixture('german-exam/v2/a2.json').rounds[0].listen;
  assert.equal(a.toeic(en).cues.length,54);
  assert.equal(a.german(de).cues.length,12);
  en.parts[1][0].choiceOrder = [1,0,2,3];
  assert.equal(a.toeic(en),null);
  de[0].text += ' Zusatz.';
  assert.equal(a.german(de),null);
});

test('cold seek stays muted until positioned, clips stop at boundaries, and reuse the same element', () => {
  const {PilotListening:a, PilotListeningCues:{german:g},instances,intervals} = setup();
  const events = [];
  const listeners = {onStart:()=>events.push('start'),onEnd:()=>events.push('end'),onError:()=>events.push('error')};
  const cue=g.cues[3];
  a.play(g,cue,listeners);
  const [audio]=instances;
  assert.equal(audio.muted,true);
  audio.event('playing');
  assert.deepEqual(events,[]);
  audio.readyState=1; audio.duration=g.duration; audio.seeking=true;
  audio.event('loadedmetadata');
  assert.equal(audio.currentTime,cue.start);
  assert.equal(audio.muted,true);
  audio.seeking=false; audio.event('seeked');
  assert.equal(audio.muted,false);
  assert.deepEqual(events,['start']);
  audio.currentTime=cue.end;
  for (const fn of intervals) fn();
  assert.deepEqual(events,['start','end']);
  assert.equal(audio.paused,true);
  const cancel = a.play(g,g.cues[0],listeners);
  assert.equal(instances.length,1);
  cancel();
  audio.event('playing');
  assert.deepEqual(events,['start','end']);
  assert.equal(intervals.size,0);
});

test('transport failure cannot emit a start/end after cancel or double-report', () => {
  const {PilotListening:a, PilotListeningCues:{german:g},instances,intervals} = setup();
  const events = [];
  a.play(g,g.cues[0],{onStart:()=>events.push('start'),onEnd:()=>events.push('end'),onError:()=>events.push('error')});
  const [audio] = instances;
  audio.error={code:2}; audio.event('error'); audio.event('ended'); audio.event('error');
  assert.deepEqual(events,['error']);
  assert.equal(audio.src,'');
  assert.equal(intervals.size,0);
});
