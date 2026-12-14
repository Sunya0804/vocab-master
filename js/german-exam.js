/* Original CEFR practice. Deliberately independent of TOEIC score/history and speech state. */
(() => {
  'use strict';
  const BASE = '#/exam/german', LEVELS = ['a1','a2','b1','b2','c1','c2'];
  const LABEL = {listen:'듣기',read:'읽기',write:'쓰기',speak:'말하기'};
  const MODULES = Object.keys(LABEL), KEY = 'vocab-master-german-mock-v1:';
  const SOURCE = 'https://www.goethe.de/ins/de/en/prf/exc.html';
  const banks = new Map(), attempts = new Map(), recordings = new Map();
  let host, refresh, playing = null, recorder = null, micToken = 0, recordTimer, status = '';
  const h = value => String(value ?? '').replace(/[&<>"']/g, x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
  const de = text => '<p class="de-source" lang="de">'+h(text)+'</p>';
  const isText = v => typeof v === 'string' && v.trim() !== '';
  const item = q => q && isText(q.q) && isText(q.why) && Array.isArray(q.options) && q.options.length>=2 && q.options.length<=15 && q.options.every(isText) && new Set(q.options.map(x=>x.trim())).size===q.options.length && Number.isInteger(q.answer) && q.answer>=0 && q.answer<q.options.length;
  const task = t => t && isText(t.title) && isText(t.prompt) && isText(t.sample) && Array.isArray(t.criteria) && t.criteria.length && t.criteria.every(isText);
  function validate(bank, level) {
    if (bank?.level !== level.toUpperCase() || bank.rounds?.length !== 5 || !Array.isArray(bank.rounds) ||
        !MODULES.every(m=>Number.isInteger(bank.minutes?.[m]) && bank.minutes[m]>=1 && bank.minutes[m]<=120)) return false;
    return bank.rounds.every(r=>r && isText(r.title) && MODULES.every(m=>Array.isArray(r[m]) && r[m].length &&
      (m==='listen'||m==='read'
        ? r[m].every(g=>g && isText(g.title) && isText(g.text) && (m==='read'||[1,2].includes(g.plays)) && Array.isArray(g.items) && g.items.length && g.items.every(item))
        : r[m].every(task))));
  }
  const isRoute = hash => hash === BASE || (typeof hash === 'string' && hash.startsWith(BASE+'/'));
  function route(hash) {
    const match = /^#\/exam\/german(?:\/(a1|a2|b1|b2|c1|c2)(?:\/([1-5])(?:\/(listen|read|write|speak))?)?)?$/.exec(hash);
    if (!match) return null;
    const [,level,n,module] = match;
    return {level,n:n?Number(n):null,module,hash};
  }
  function visible() { return route(window.location.hash); }
  function load(level) {
    const current = banks.get(level);
    if (current) return current;
    const v = {state:'loading'};
    banks.set(level,v);
    fetch('./questions/german-exam/v1/'+level+'.json').then(r=>{
      if (!r.ok) throw Error('German practice file unavailable');
      return r.json();
    }).then(data=>{
      if (!validate(data,level)) throw Error('Invalid German practice file');
      v.state='ready';v.data=data;
    }).catch(()=>{v.state='error';}).finally(()=>{
      if (visible()?.level===level) refresh?.();
    });
    return v;
  }
  const objective = module => module === 'listen' || module === 'read';
  const href = (r,m) => BASE+'/'+r.level+'/'+r.n+(m?'/'+m:'');
  const total = rows => rows.reduce((sum,g)=>sum+g.items.length,0);
  const btn = (action,label,opt='') => '<button type="button" data-de-action="'+action+'" '+opt+'>'+h(label)+'</button>';
  const germanVoice = () => window.speechSynthesis?.getVoices?.().find(v=>v.localService&&/^de(?:-|_|$)/i.test(v.lang));
  const speechAvailable = () => Boolean(window.SpeechSynthesisUtterance && germanVoice());
  const timerText = s => {
    const left = Math.max(0,Math.ceil((s.end-Date.now())/1000));
    return Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
  };
  function get(r, rows) {
    if (attempts.has(r.hash)) return attempts.get(r.hash);
    let st=null;
    try { st=JSON.parse(window.sessionStorage.getItem(KEY+r.hash)); } catch (_) {}
    if (st && (st.mode==='practice'||st.mode==='timed') && Number.isInteger(st.i) && st.i>=0 && st.i<rows.length &&
      (!st.end || Number.isFinite(st.end)) && st.answers && st.plays && st.drafts) {
      attempts.set(r.hash,st);return st;
    }
    return null;
  }
  function save(r,st) {
    attempts.set(r.hash,st);
    try { window.sessionStorage.setItem(KEY+r.hash,JSON.stringify(st)); } catch (_) {}
  }
  const score = (rows,st) => rows.reduce((acc,g,gi)=>acc+g.items.filter((q,qi)=>st.answers[gi+':'+qi]===q.answer).length,0);
  function header(title,text) {
    return '<header class="learning-heading"><h1 id="de-title" tabindex="-1">'+h(title)+'</h1><p>'+h(text)+'</p></header>';
  }
  function landing() {
    return header('독일어 모의고사','괴테 성인 시험의 유형을 참고해 직접 만든 비공식 연습 문제예요.')
      +'<div class="de-levels" aria-label="독일어 급수">'+LEVELS.map(level=>'<a href="'+BASE+'/'+level+'"><strong>'+level.toUpperCase()+'</strong><span class="de-meta">5회 · 네 영역</span></a>').join('')+'</div>'
      +'<p>읽기·듣기는 자동 채점하고, 쓰기·말하기는 모범 답안과 기준으로 스스로 점검해요. 실전과 문장 길이·방식이 다를 수 있고 공식 점수는 제공하지 않아요.</p>'
      +'<p class="de-meta"><a href="'+SOURCE+'" target="_blank" rel="noopener noreferrer">괴테 인스티투트 공식 연습 자료</a></p>';
  }
  function levelPage(r,b) {
    return '<a class="learning-back" href="'+BASE+'">‹ 급수 선택</a>'
      +header(r.level.toUpperCase()+' 모의고사','연습할 회차를 골라요.')
      +'<ol class="de-rounds">'+b.rounds.map((set,i)=>'<li><a href="'+BASE+'/'+r.level+'/'+(i+1)+'"><strong>'+String(i+1).padStart(2,'0')+'회</strong><span class="de-meta">'+h(set.title)+'</span></a></li>').join('')+'</ol>';
  }
  function overview(r,b,round) {
    return '<a class="learning-back" href="'+BASE+'/'+r.level+'">‹ 회차 목록</a>'
      +header(r.level.toUpperCase()+' 모의고사 '+r.n+'회',round.title)
      +'<div class="de-modules" aria-label="시험 영역">'+MODULES.map(m=>{
        const marker = get({...r,hash:href(r,m)},round[m]);
        const right = objective(m)?total(round[m])+'문항':round[m].length+'과제';
        const done = marker?.done ? ' · 완료' : marker ? ' · 이어 풀기' : '';
        return '<a href="'+href(r,m)+'"><strong>'+LABEL[m]+'</strong><span class="de-meta">'+right+done+'</span></a>';
      }).join('')+'</div><p class="de-meta">영역별로 시간 제한 모드 또는 연습 모드를 선택할 수 있어요. 앱 점수는 공식 평가와 별개예요.</p>'
      +(r.level==='c2'?'<p class="de-meta">C2 쓰기는 일반 주제로 연습해요. 연도별 지정 문학 과제와 말하기의 실제 시험관 대화는 포함하지 않아요.</p>':'');
  }
  function source(r,st,g) {
    if(r.module==='read') return '<div class="de-source-box">'+de(g.text)+'</div>';
    if(st.done) return '<div class="de-source-box"><strong>스크립트</strong>'+de(g.text)+'</div>';
    const running = playing?.hash===r.hash;
    const left = Math.max(0,g.plays-(st.plays[st.i]||0));
    return '<div class="de-source-box"><strong>듣기 자료</strong>'
      +'<div class="de-controls">'+btn(running?'stop-audio':'play',running?'재생 정지':'독일어 듣기', !running&&st.mode==='timed'&&!left?'disabled':'')
      +(st.mode==='practice'?btn('transcript',st.transcript?.[st.i]?'스크립트 숨기기':'스크립트 보기'): '')+'</div>'
      +(st.transcript?.[st.i]?de(g.text):'')
      +'<p class="de-meta">'+(st.mode==='timed'?'남은 재생 '+left+'회':'기기의 독일어 음성으로 재생해요. 스크립트는 연습 모드에서 열 수 있어요.')+'</p></div>';
  }
  function question(r,st,q,qi,number) {
    const prefix = st.i+':'+qi, chosen = st.answers[prefix];
    const options = q.options.map((opt,i)=>{
      const choice = '<span class="learning-letter" aria-hidden="true">'+String.fromCharCode(65+i)+'</span><span lang="de">'+h(opt)+'</span>';
      return st.done
        ? '<li class="learning-option '+(i===q.answer?'learning-answer-right':i===chosen?'learning-answer-wrong':'')+'">'+choice+(i===q.answer?' <strong>정답</strong>':i===chosen?' <strong>내 답</strong>':'')+'</li>'
        : '<label class="learning-option"><input type="radio" data-de-choice="'+qi+'" name="de-q-'+qi+'" value="'+i+'"'+(i===chosen?' checked':'')+'>'+choice+'</label>';
    }).join('');
    return '<fieldset class="de-card"><legend lang="de">'+number+'. '+h(q.q)+'</legend>'
      +(st.done?'<ul class="learning-options">'+options+'</ul><p class="de-feedback"><strong>'+(chosen===q.answer?'정답':chosen===undefined?'미응답':'오답')+'</strong> · '+h(q.why)+'</p>'
      :'<div class="learning-options">'+options+'</div>')+'</fieldset>';
  }
  const clipKey = (r,st) => r.hash+':'+st.i;
  function renderTask(r,st,t) {
    const clip = recordings.get(clipKey(r,st));
    const recording = recorder?.key===clipKey(r,st);
    return '<div class="de-source-box">'+de(t.prompt)+'</div>'
      +(r.module==='write'
        ? '<label for="de-draft">독일어 답안</label><textarea id="de-draft" rows="6" lang="de" maxlength="12000" '+(st.done?'readonly ':'')+'autocomplete="off">'+h(st.drafts[st.i]||'')+'</textarea>'
        : '<div class="de-controls">'+(!recording && st.done?'':btn(recording?'stop-record':'record',recording?'녹음 끝내기':clip?'다시 녹음':'녹음 시작'))
           +'</div>'+(clip?'<audio controls preload="metadata" src="'+h(clip)+'" aria-label="내 독일어 녹음"></audio>':'')
           +'<p class="de-meta">녹음은 이 브라우저에서만 재생되고 밖으로 전송되지 않아요. 새로고침하면 사라져요. 혼자 말하기 연습은 상대와 주고받는 공식 시험과 달라요.</p>')
      +((st.done || st.shown?.[st.i])
        ? '<div class="de-feedback"><h3>모범 답안</h3>'+de(t.sample)+'<h3>채점 기준으로 확인하기</h3><ul>'+t.criteria.map(c=>'<li>'+h(c)+'</li>').join('')+'</ul></div>'
        : st.mode==='practice'?btn('sample','모범 답안과 채점 기준 보기'):'');
  }
  function modulePage(r,b,round) {
    const rows=round[r.module], st=get(r,rows), minutes=b.minutes[r.module], title=r.level.toUpperCase()+' '+r.n+'회 · '+LABEL[r.module];
    const back='<a class="learning-back" href="'+href(r)+'">‹ 영역 선택</a>';
    if(!st) {
      const noVoice = r.module==='listen' && !speechAvailable();
      return back+header(title,'공식 형식을 참고한 연습이에요.')
      +'<div class="de-controls">'+btn('timed',minutes+'분 모드','class="primary"'+(noVoice?' disabled':''))+btn('practice','시간 제한 없이 연습')+'</div>'
      +(r.module==='listen'?'<p class="de-meta">'+(noVoice?'기기에서 독일어 음성을 찾지 못했어요. 독일어 음성을 설치하거나 시간 제한 없이 대본으로 연습할 수 있어요.':'시작 전에 독일어 음성이 들리는지 확인할 수 있어요.')+'</p>'+btn('voice-test','독일어 음성 확인',noVoice?'disabled':''):'')
      +'<p class="de-meta" role="status">'+h(status)+'</p>';
    }
    if(st.end && !st.done && st.end<=Date.now()){stopAudio();stopRecord(true);st.done=true;st.expired=true;save(r,st);}
    const row=rows[st.i], obj=objective(r.module);
    const number = obj?total(rows.slice(0,st.i)):0;
    return back+header(title,st.done?(st.expired?'시간 종료 · 결과와 해설':'학습 결과'):(st.i+1)+' / '+rows.length+' 묶음')
      +(st.done && obj?'<p class="learning-result-score"><strong>'+score(rows,st)+'</strong> / '+total(rows)+' 정답</p>':'')
      +(st.done && !obj?'<p class="de-meta">자동 채점 없이 모범 답안과 기준으로 직접 점검해요.</p>':'')
      +(st.end && !st.done?'<p id="de-clock" class="de-clock" aria-label="남은 시간">'+timerText(st)+'</p>':'')
      +'<h2 lang="de">'+h(row.title)+'</h2>'
      +(obj?source(r,st,row)+row.items.map((q,qi)=>question(r,st,q,qi,number+qi+1)).join(''):renderTask(r,st,row))
      +'<p class="de-meta" role="status">'+h(status)+'</p>'
      +'<div class="de-jump">'+btn('prev','이전 '+(obj?'묶음':'과제'),st.i===0?'disabled':'')+btn('next','다음 '+(obj?'묶음':'과제'),st.i===rows.length-1?'disabled':'')+'</div>'
      +'<div class="de-controls">'+(st.done?btn('reset','새로 풀기'):btn('finish',obj?'제출하고 채점':'완료하고 답안 보기','class="primary"'))+'</div>';
  }
  function render(hash) {
    const r=route(hash);
    let body;
    if(!r) body=header('문제를 찾을 수 없어요','급수와 회차를 다시 선택해 주세요.')+'<a href="'+BASE+'">독일어 모의고사로</a>';
    else if(!r.level) body=landing();
    else {
      const bank=load(r.level);
      if(bank.state==='loading') body='<p role="status">독일어 문제를 불러오고 있어요.</p>';
      else if(bank.state==='error') body=header('문제를 열지 못했어요','오프라인이거나 새 문제가 아직 준비되지 않았을 수 있어요.')+btn('retry','다시 시도')+' <a href="'+BASE+'">급수 선택</a>';
      else if(!r.n) body=levelPage(r,bank.data);
      else {
        const round=bank.data.rounds[r.n-1];
        body=r.module?modulePage(r,bank.data,round):overview(r,bank.data,round);
      }
    }
    return '<div class="learning-workspace de-exam" data-learning-bank="german">'+(window.LearningUI?.nav('german')||'')+'<section class="learning-panel" aria-label="독일어 모의고사">'+body+'</section></div>';
  }
  function redraw(target) {
    if (!visible() || !host) return;
    refresh?.();
    if (target) { document.getElementById(target)?.focus({preventScroll:true}); window.scrollTo(0,0); }
  }
  function setStatus(message,draw=true) { status=message; if(draw) redraw(); }
  function stopAudio({interrupted=false}={}) {
    if(!playing) return false;
    const current=playing;playing=null;clearTimeout(current.watchdog);
    if(interrupted&&current.started&&current.attempt){
      const st=current.attempt;st.plays[current.group]=Math.max(0,(st.plays[current.group]||0)-1);
      save({hash:current.hash},st);
    }
    window.speechSynthesis?.cancel();
    return true;
  }
  function speech(text,r,st) {
    const synth=window.speechSynthesis, voice=germanVoice();
    if(!voice||!window.SpeechSynthesisUtterance){setStatus('기기에 독일어 음성이 없어요. 기기의 텍스트 음성 변환 설정에서 독일어를 내려받거나, 연습 모드에서 스크립트를 확인해 주세요.');return;}
    stopAudio();
    const segmenter = typeof Intl.Segmenter==='function'?new Intl.Segmenter('de',{granularity:'sentence'}):null;
    const chunks=text.trim().split(/\n+/).flatMap(p=>segmenter?Array.from(segmenter.segment(p),x=>x.segment):[p])
      .flatMap(p=>p.length>230?(p.match(/.{1,215}(?:\s+|$)|\S+/gu)||[p]):[p]).map(x=>x.trim()).filter(Boolean);
    const current={hash:r.hash,index:0,started:false,attempt:st,group:st?.i};playing=current;setStatus('독일어 음성을 재생하고 있어요.');
    function advance() {
      if(playing!==current||location.hash!==r.hash)return;
      clearTimeout(current.watchdog);
      if(current.index>=chunks.length){playing=null;setStatus('재생이 끝났어요.');return;}
      const u=new window.SpeechSynthesisUtterance(chunks[current.index++]);u.voice=voice;u.lang=voice.lang;u.rate=r.level==='a1'?.84:r.level==='a2'?.91:1;
      current.utterance=u;
      u.onstart=()=>{if(playing!==current)return;clearTimeout(current.watchdog);
        if(!current.started){current.started=true;if(st){st.plays[st.i]=(st.plays[st.i]||0)+1;save(r,st);}}};
      u.onend=advance;
      u.onerror=()=>{if(playing===current){stopAudio({interrupted:true});setStatus('음성을 재생하지 못했어요. 기기의 독일어 음성 설정을 확인해 주세요.');}};
      current.watchdog=setTimeout(()=>{if(playing===current){stopAudio({interrupted:true});setStatus('음성이 시작되지 않았어요. 기기의 독일어 음성을 확인해 주세요.');}},9000);
      try{synth.speak(u);}catch(_){stopAudio({interrupted:true});setStatus('음성을 재생하지 못했어요.');}
    }
    advance();
  }
  function stopRecord(keep) {
    micToken++;
    if(!recorder) return;
    const active=recorder;recorder=null;clearTimeout(recordTimer);
    active.keep=keep;
    if(active.mr.state!=='inactive') active.mr.stop();
    active.stream.getTracks().forEach(t=>t.stop());
  }
  async function record(r,st) {
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){setStatus('이 브라우저에서는 녹음을 사용할 수 없어요. 소리 내 답하고 모범 답안을 확인해 주세요.');return;}
    stopRecord(false);
    const my=++micToken,key=clipKey(r,st);
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(my!==micToken||r.hash!==location.hash){stream.getTracks().forEach(t=>t.stop());return;}
      let mr;
      try{mr=new window.MediaRecorder(stream);}catch(err){stream.getTracks().forEach(t=>t.stop());throw err;}
      const active={key,mr,stream,keep:false,parts:[]};recorder=active;
      mr.ondataavailable=e=>{if(e.data?.size)active.parts.push(e.data);};
      mr.onstop=()=>{
        if(!active.keep||!active.parts.length)return;
        if(recordings.has(key))URL.revokeObjectURL(recordings.get(key));
        if(recordings.size>=6&&!recordings.has(key)){const first=recordings.keys().next().value;URL.revokeObjectURL(recordings.get(first));recordings.delete(first);}
        recordings.set(key,URL.createObjectURL(new Blob(active.parts,{type:mr.mimeType})));
        if(location.hash===r.hash)setStatus('녹음을 다시 들을 수 있어요.');
      };
      mr.onerror=()=>{if(recorder===active){stopRecord(false);setStatus('녹음을 완료하지 못했어요.');}};
      try{mr.start();}catch(err){stopRecord(false);throw err;}
      recordTimer=setTimeout(()=>{if(recorder===active)stopRecord(true);},480000);
      setStatus('녹음 중이에요. 최대 8분까지 저장돼요.');
    } catch (_) { if(my===micToken)setStatus('마이크를 열지 못했어요. 기기 권한을 확인해 주세요.'); }
  }
  function context() {
    const r=visible(), bank=banks.get(r?.level);
    if(!r?.module||bank?.state!=='ready')return null;
    const rows=bank.data.rounds[r.n-1][r.module];
    return {r,rows,b:bank.data,st:get(r,rows)};
  }
  function click(event) {
    const button=event.target.closest('button[data-de-action]'), r=visible();
    if(!button||!r||button.disabled)return;
    const action=button.dataset.deAction;
    if(action==='retry'){banks.delete(r.level);redraw();return;}
    if(action==='voice-test'){speech('Guten Tag. Sie hören jetzt die deutsche Stimme.',r,null);return;}
    const c=context();if(!c)return;
    const {rows,b,st}=c;
    if(!st&&['timed','practice'].includes(action)){
      if(action==='timed'&&r.module==='listen'&&!speechAvailable()){setStatus('독일어 음성을 먼저 준비해 주세요.');return;}
      stopAudio();status='';
      save(r,{mode:action,end:action==='timed'?Date.now()+b.minutes[r.module]*60000:null,done:false,i:0,answers:{},plays:{},drafts:{},shown:{},transcript:{}});
      redraw('de-title');return;
    }
    if(!st)return;
    if(st.end&&!st.done&&st.end<=Date.now()){finish(c,true);return;}
    if(['prev','next'].includes(action)){
      stopAudio();stopRecord(true);st.i=Math.max(0,Math.min(rows.length-1,st.i+(action==='next'?1:-1)));
      status='';save(r,st);redraw('de-title');return;
    }
    if(action==='reset'&&st.done){stopAudio();stopRecord(false);attempts.delete(r.hash);try{sessionStorage.removeItem(KEY+r.hash);}catch(_){};for(const [key,url] of recordings){if(key.startsWith(r.hash+':')){URL.revokeObjectURL(url);recordings.delete(key);}}status='';redraw('de-title');return;}
    if(st.done)return;
    if(action==='finish'){finish(c,false);return;}
    if(action==='stop-audio'){stopAudio();setStatus('재생을 멈췄어요.');return;}
    if(action==='play'&&r.module==='listen'&&(st.mode!=='timed'||(st.plays[st.i]||0)<rows[st.i].plays)){speech(rows[st.i].text,r,st);return;}
    if(action==='record'&&r.module==='speak'){void record(r,st);return;}
    if(action==='stop-record'&&r.module==='speak'){stopRecord(true);setStatus('녹음을 저장하고 있어요.');return;}
    if(action==='sample'&&st.mode==='practice'){st.shown[st.i]=true;save(r,st);redraw();return;}
    if(action==='transcript'&&st.mode==='practice'){st.transcript[st.i]=!st.transcript[st.i];save(r,st);redraw();}
  }
  function finish(c,expired) {
    stopAudio();stopRecord(true);status='';c.st.done=true;c.st.expired=expired;save(c.r,c.st);redraw('de-title');
  }
  function change(event) {
    const c=context(), e=event.target;
    if(!c?.st||c.st.done)return;
    if(c.st.end&&c.st.end<=Date.now()){finish(c,true);return;}
    if(e.id==='de-draft'&&c.r.module==='write')c.st.drafts[c.st.i]=e.value.slice(0,12000);
    else if(e.matches('input[data-de-choice]')&&objective(c.r.module)){
      const index=Number(e.dataset.deChoice), q=c.rows[c.st.i].items[index], answer=Number(e.value);
      if(!q||!Number.isInteger(answer)||answer<0||answer>=q.options.length)return;
      c.st.answers[c.st.i+':'+index]=answer;
    } else return;
    save(c.r,c.st);
  }
  function leave() {stopAudio({interrupted:true});stopRecord(false);status='';}
  function mount(root,draw) {
    if(host)return;host=root;refresh=draw;
    root.addEventListener('click',click);root.addEventListener('change',change);
    root.addEventListener('input',e=>{if(e.target.id==='de-draft')change(e);});
    setInterval(()=>{
      const clock=document.getElementById('de-clock');if(!clock)return;
      const c=context();if(!c?.st?.end||c.st.done)return;
      if(c.st.end<=Date.now())finish(c,true);else clock.textContent=timerText(c.st);
    },1000);
    window.addEventListener('pagehide',leave);
    window.speechSynthesis?.addEventListener?.('voiceschanged',()=>{
      const c=context();if(c?.r.module==='listen'&&!c.st)redraw();
    });
    document.addEventListener('visibilitychange',()=>{
      if(!visible())return;
      if(document.hidden){
        if(stopAudio({interrupted:true}))status='화면을 벗어나 음성을 멈췄어요. 같은 자료를 처음부터 다시 들을 수 있어요.';
        stopRecord(true);
      } else redraw();
    });
  }
  window.GermanExam=Object.freeze({isRoute,render,mount,leave,validate});
})();
