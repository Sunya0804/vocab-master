/* Original short synthesized cues; no network requests, downloads or speech changes. */
(() => {
  'use strict';
  const KEY='vocab-master-sound-effects';
  const LABELS={correct:'정답',incorrect:'오답',complete:'모의고사 완료'};
  // [offset in seconds, pitch in Hz, duration, peak gain]
  const CUES={
    correct:[[0,523.25,.11,.09],[.09,783.99,.15,.075]],
    incorrect:[[0,415.30,.13,.075],[.12,329.63,.17,.06]],
    complete:[[0,523.25,.12,.08],[.10,659.25,.13,.08],[.20,783.99,.15,.08],[.31,1046.50,.22,.065]]
  };
  let context,override=null,generation=0;
  const active=new Set();
  const enabled=()=>{
    if(override!==null)return override;
    try { return window.localStorage.getItem(KEY)==='on'; } catch (_) { return false; }
  };
  const supported=()=>typeof (window.AudioContext||window.webkitAudioContext)==='function';
  const available=()=>!document.hidden;
  const speechBusy=()=>{
    try { return !!(window.speechSynthesis?.speaking||window.speechSynthesis?.pending); } catch (_) { return false; }
  };
  function stop() {
    ++generation;
    const nodes=[...active];
    active.clear();
    for(const node of nodes)try{node.stop();}catch(_){/* Already finished. */}
  }
  async function ready() {
    if(!supported()||!available())return null;
    try {
      if(!context||context.state==='closed'){
        const Audio=window.AudioContext||window.webkitAudioContext;
        context=new Audio();
      }
      if(context.state!=='running')await context.resume();
      return context.state==='running'?context:null;
    } catch (_) { return null; }
  }
  function prepare() { if(enabled())void ready(); }
  async function play(kind,{preview=false}={}){
    if(!Object.hasOwn(CUES,kind)||(!preview&&!enabled())||!available()||speechBusy())return false;
    stop();
    const token=generation,audio=await ready();
    if(!audio||token!==generation||!available()||(!preview&&!enabled())||speechBusy())return false;
    const start=audio.currentTime+.012;
    try {
      for(const [offset,hz,duration,peak] of CUES[kind]){
        const at=start+offset,node=audio.createOscillator(),volume=audio.createGain();
        node.type='sine';
        node.frequency.setValueAtTime(hz,at);
        volume.gain.setValueAtTime(0,at);
        volume.gain.linearRampToValueAtTime(peak,at+.018);
        volume.gain.exponentialRampToValueAtTime(.001,at+duration-.023);
        volume.gain.linearRampToValueAtTime(0,at+duration);
        node.connect(volume);volume.connect(audio.destination);
        node.onended=()=>{active.delete(node);node.disconnect();volume.disconnect();};
        active.add(node);node.start(at);node.stop(at+duration+.008);
      }
      return true;
    } catch (_) { stop(); return false; }
  }
  function settings() {
    const ok=supported();
    return '<section class="settings-section"><h2>효과음</h2>'
      + '<label class="toggle-row"><span><strong>학습 효과음</strong>'
      + '<span class="toggle-description" id="sound-effects-help">'+(ok
        ?'정답·오답·모의고사 완료 때 짧게 재생해요. 단어 발음과 토익 듣기는 그대로예요.'
        :'이 브라우저에서는 효과음을 재생할 수 없어요.')+'</span></span>'
      + '<input type="checkbox" id="sound-effects-enabled" aria-label="학습 효과음" aria-describedby="sound-effects-help"'
      + (enabled()?' checked':'')+(ok?'':' disabled')+'></label>'
      + (ok?'<div class="sound-previews" role="group" aria-label="효과음 미리 듣기">'
        + Object.entries(LABELS).map(([id,label])=>'<button type="button" class="secondary" data-sound-preview="'+id+'" aria-label="'+label+' 효과음 미리 듣기">'+label+'</button>').join('')
        + '</div><p class="sound-help">설정이 꺼져 있어도 미리 들을 수 있어요.</p>':'')
      + '<p class="sound-status" id="sound-effects-status" role="status"></p></section>';
  }
  const status=text=>{const el=document.getElementById?.('sound-effects-status');if(el)el.textContent=text;};
  document.addEventListener('change',event=>{
    if(event.target.id!=='sound-effects-enabled'||!supported())return;
    const value=event.target.checked;
    override=value;
    let saved=true;
    try { window.localStorage.setItem(KEY,value?'on':'off');override=null; } catch (_) { saved=false; }
    if(value)prepare();else stop();
    status(saved?(value?'효과음을 켰어요.':'효과음을 껐어요.'):'이 탭에는 적용했지만 브라우저에 저장하지 못했어요.');
  });
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('[data-sound-preview]');
    const cue=button?.dataset.soundPreview;
    if(!Object.hasOwn(LABELS,cue))return;
    void play(cue,{preview:true}).then(ok=>status(ok?LABELS[cue]+' 효과음을 재생했어요.':'효과음을 재생하지 못했어요. 발음이 끝난 뒤 다시 눌러 보세요.'));
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  window.addEventListener('pagehide',stop);
  window.addEventListener('storage',event=>{
    try { if(event.storageArea!==window.localStorage)return; } catch (_) { return; }
    if(event.key!==KEY&&event.key!==null)return;
    if(!enabled())stop();
    const toggle=document.getElementById?.('sound-effects-enabled');
    if(toggle)toggle.checked=enabled();
  });
  window.AppSounds=Object.freeze({settings,prepare,answer:correct=>void play(correct?'correct':'incorrect'),complete:()=>void play('complete')});
})();
