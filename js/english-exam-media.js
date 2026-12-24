/* Exam speech playback and opt-in local recording. No third-party synth, upload or new permissions on entry. */
(() => {
  'use strict';
  const catalogs = new Map();
  const recordings = new Map();
  const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,'0')).join('');
  const digest = async bytes => hex(await crypto.subtle.digest('SHA-256',bytes));
  const sourceHash = q => digest(new TextEncoder().encode(JSON.stringify([q.id,q.stimulusId,q.stimulus,q.prompt,q.options])));
  const code = n => Number.isFinite(n) && n>=0;
  const goodHash = h => /^[a-f0-9]{64}$/.test(h);
  const mediaBank = bank => ['toefl-speaking','toefl-listening','teps-listening'].includes(bank);
  const formOK = n => /^(0[1-9]|1\d|20)$/.test(n);
  const sidecarUrl = (bank, form) => new URL('./audio/english-exams/v1/'+bank+'/'+form+'.json',document.baseURI);
  function trackUrl(index, origin, ref) {
    if (typeof ref!=='string' || !ref || /[\\\s]/.test(ref)) return null;
    try {
      const u=new URL(ref,index), same = u.origin===origin && u.pathname.startsWith(new URL('.',index).pathname);
      const release = u.protocol==='https:' && u.hostname==='github.com' && /^\/sunya0804\/vocab-master\/releases\/download\/english-exams-audio-v1-20261224\/[^/]+\.mp3$/i.test(u.pathname);
      return (same||release) && !u.username && !u.password && !u.search && !u.hash && /\.mp3$/i.test(u.pathname) ? u.href:null;
    } catch (_) { return null; }
  }
  async function cueFor(bank, form, q, refresh=false) {
    if (!mediaBank(bank)||!formOK(form)) throw Error('invalid route');
    const index=sidecarUrl(bank,form), key=bank+'/'+form;
    if (refresh) catalogs.delete(key);
    if (!catalogs.has(key)) {
      const loading=fetch(index,{cache:refresh?'reload':'no-cache'}).then(async r => {
        if (!r.ok) throw Error('catalog unavailable');
        const x=await r.json();
        if (x.schema!==1 || x.bank!==bank || x.formId!==form || x.bankSha256!==window.EnglishExamContent.banks[bank] ||
          !goodHash(x.track?.sha256) || !Number.isSafeInteger(x.track.bytes) || x.track.bytes<=0 ||
          !code(x.track.duration) || !x.track.duration || !x.cues) throw Error('invalid audio manifest');
        const url=trackUrl(index,location.origin,x.track.file);
        if (!url || new URL(url).pathname.split('/').pop() !== bank+'-'+form+'-'+x.track.sha256.slice(0,12)+'.mp3') throw Error('unsupported audio URL');
        return {x,url};
      });
      catalogs.set(key,loading);
      loading.catch(()=>{ if(catalogs.get(key)===loading) catalogs.delete(key); });
    }
    const {x,url}=await catalogs.get(key), c=x.cues[q.id];
    if (!c || c.stimulusId!==q.stimulusId || !code(c.start) || !code(c.end) || c.end<=c.start ||
      c.end>x.track.duration+0.12 || c.sourceHash!==await sourceHash(q) ||
      (c.replayStart!=null && (!code(c.replayStart) || c.replayStart>c.start))) throw Error('mismatched audio source');
    return {url,cue:c};
  }
  let player=null,clock=0,startDeadline=0,serial=0;
  function stop() {
    serial++;clearTimeout(clock);clearTimeout(startDeadline);
    if (player) { const a=player;player=null; a.pause();a.removeAttribute('src');a.load(); }
  }
  function play(info,replay,notify) {
    stop();
    const token=serial, c=info.cue, start=replay && c.replayStart!=null?c.replayStart:c.start;
    const a=new Audio();player=a;a.preload='auto';a.muted=true;let started=false,buffering=false;
    const live=()=>player===a && token===serial;
    const finish=error=>{if(!live())return;stop();notify(error?'error':'ended');};
    const watch=()=>{
      clearTimeout(clock);
      if(!live() || a.paused) return;
      if(!started||buffering){
        // Some media stacks initially report 'playing' at track time zero during a cold seek.
        // Never let a previous question escape; wait for the requested frame before unmuting.
        if(a.seeking || a.readyState<(buffering?3:2) || a.currentTime<start-0.025 || a.currentTime>=c.end){
          clock=setTimeout(watch,30);return;
        }
        a.muted=false;started=true;buffering=false;clearTimeout(startDeadline);notify('playing');
      }
      const left=c.end-a.currentTime;
      if(left<=0.015){finish(false);return;}
      clock=setTimeout(watch,Math.min(250,Math.max(8,left*1000)));
    };
    a.addEventListener('loadedmetadata',()=>{
      if(!live())return;
      if(!Number.isFinite(a.duration)||a.duration+0.15<c.end){finish(true);return;}
      try { if(Math.abs(a.currentTime-start)>0.025) a.currentTime=start; } catch (_) {finish(true);}
    });
    a.addEventListener('playing',watch);a.addEventListener('seeked',watch);
    a.addEventListener('timeupdate',watch);
    a.addEventListener('waiting',()=>{
      if(!live()||a.paused||a.currentTime>=c.end-0.015||buffering)return;
      a.muted=true;buffering=true;notify('buffering');clearTimeout(clock);
      clearTimeout(startDeadline);startDeadline=setTimeout(()=>finish(true),18000);
      clock=setTimeout(watch,50);
    });
    a.addEventListener('ended',()=>finish(!started));
    a.addEventListener('pause',()=>{if(live() && Math.abs(a.currentTime-c.end)<0.3) finish(false);});
    a.addEventListener('error',()=>finish(true));
    // Media fragment supplies both bounds even while a background tab throttles JS.
    a.src=info.url+'#t='+start.toFixed(3)+','+c.end.toFixed(3);
    startDeadline=setTimeout(()=>finish(true),18000);
    try { a.play()?.catch(()=>finish(true)); } catch (_) {finish(true);}
  }
  let active=null, micGeneration=0,recordTimer=0;
  function supported(){return Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);}
  function stopRecording(drop=false) {
    micGeneration++;clearTimeout(recordTimer);
    const r=active;if(!r)return;
    r.drop ||= drop;
    if(r.rec.state!=='inactive') {try {r.rec.stop();}catch(_){}}
    r.stream.getTracks().forEach(t=>t.stop());
    active=null;
  }
  function clearRecord(id){const old=recordings.get(id);if(old){URL.revokeObjectURL(old);recordings.delete(id);}}
  async function record(id,seconds,notify) {
    if(!supported())throw Error('unsupported');
    stop();stopRecording();
    const g=micGeneration, stream=await navigator.mediaDevices.getUserMedia({audio:true});
    if(g!==micGeneration){stream.getTracks().forEach(t=>t.stop());return;}
    let rec;
    try{rec=new MediaRecorder(stream);}catch(err){stream.getTracks().forEach(t=>t.stop());throw err;}
    const r={id,rec,stream,chunks:[],drop:false};active=r;
    rec.ondataavailable=e=>{if(e.data.size)r.chunks.push(e.data);};
    rec.onstop=()=>{
      r.stream.getTracks().forEach(t=>t.stop());
      if(active===r){active=null;clearTimeout(recordTimer);}
      if(!r.drop && r.chunks.length){
        clearRecord(id);
        recordings.set(id,URL.createObjectURL(new Blob(r.chunks,{type:rec.mimeType||r.chunks[0].type})));
        notify('saved');
      } else notify('empty');
    };
    rec.onerror=()=>{r.drop=true;stopRecording(true);notify('error');};
    try {rec.start();}catch(err){stopRecording(true);throw err;}
    recordTimer=setTimeout(()=>stopRecording(),Math.max(1,Math.min(60,seconds))*1000);
    notify('recording');
  }
  function clearForm(ids){stopRecording(true);for(const id of ids) clearRecord(id);}
  window.EnglishExamMedia={digest,sourceHash,trackUrl,cueFor,play,stop,supported,record,stopRecording,clearForm,
    recordingId:()=>active?.id||null,recording:id=>recordings.get(id)||null};
})();
