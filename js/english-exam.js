/* 2026 uncalibrated fixed practice forms. Self-assessment is separate from objective correctness. */
(() => {
  'use strict';
  const BASE='#/exam/', EXAMS={toefl:['reading','listening','writing','speaking'],teps:['listening','vocabulary','grammar','reading']};
  const NAMES={reading:'읽기',listening:'듣기',writing:'쓰기',speaking:'말하기',vocabulary:'어휘',grammar:'문법',integrated:'어휘·문법·독해'};
  const LIMIT={toefl:{reading:30,listening:29,writing:23,speaking:8},teps:{listening:40,integrated:65}};
  const N={toefl:{reading:50,listening:47,writing:12,speaking:11},teps:{listening:40,vocabulary:30,grammar:30,reading:35}};
  const letters='ABCD', storePrefix='vocab-master-english-fixed-v1:', content=()=>window.EnglishExamContent, media=()=>window.EnglishExamMedia;
  const html=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const pad=n=>String(n).padStart(2,'0'), href=(e,f,s)=>BASE+e+(f?'/'+f:'')+(s?'/'+s:'');
  const label=e=>e.toUpperCase(), secName=(e,s)=>e==='teps'&&s==='reading'?'독해':NAMES[s];
  const normalize=x=>String(x??'').trim().toLowerCase();
  const normSentence=x=>normalize(x).replace(/[‘’]/g,"'").replace(/\s+/g,' ').replace(/\s+([.,?!])/g,'$1').replace(/\.$/,'');
  const chipSentence=(q,arr)=>[q.stimulus.fixedPrefix,...arr.map(i=>q.options[i]),q.stimulus.fixedSuffix].filter(Boolean).join(' ').replace(/\s+([.,?!])/g,'$1');
  const isOpen=q=>q.answer!=null&&typeof q.answer==='object';
  function answered(q,a){
    if(typeof q.answer==='number')return Number.isInteger(a)&&a>=0&&a<q.options.length;
    if(q.inputMode==='orderedChunks')return Array.isArray(a)&&a.length===q.stimulus.slotCount;
    return typeof a==='string'&&a.trim().length>0;
  }
  function verdict(q,a) {
    if(isOpen(q))return null;
    if(!answered(q,a))return false;
    if(typeof q.answer==='number')return a===q.answer;
    if(q.inputMode==='orderedChunks'){
      if(!a.every(i=>Number.isInteger(i)&&i>=0&&i<q.options.length)||new Set(a).size!==a.length)return false;
      return (q.acceptedAnswers||[q.answer]).some(x=>normSentence(x)===normSentence(chipSentence(q,a)));
    }
    return [q.answer,...(q.acceptedAnswers||[])].some(x=>normalize(a)===normalize(x));
  }
  const groups=e=>Object.keys(LIMIT[e]), group=(e,s)=>e==='teps'&&s!=='listening'?'integrated':s;
  const members=(e,g)=>EXAMS[e].filter(s=>group(e,s)===g);
  const timeText=ms=>{const sec=Math.max(0,Math.ceil(ms/1000));return Math.floor(sec/60)+':'+pad(sec%60);};
  const isRoute=hash=>/^#\/exam\/(?:toefl|teps)(?:\/|$)/.test(hash||'');
  function route(hash){
    const m=/^#\/exam\/(toefl|teps)(?:\/(0[1-9]|1\d|20)(?:\/(reading|listening|writing|speaking|grammar|vocabulary|results))?)?$/.exec(hash||'');
    return m && (!m[3] || m[3]==='results'||EXAMS[m[1]].includes(m[3])) ? {e:m[1],f:m[2],s:m[3]} : null;
  }
  const id=r=>r.e+'-'+r.f, appLabel=(r)=>label(r.e)+' '+Number(r.f)+'회';
  const attempts=new Map(), banks=new Map();
  let host,refresh,storageUnavailable=false, alertText='', responseTimer=null, lastRoute='',stageCue=null, lastHeard=null, playingId='', preparingMic='',confirming='';
  const P=(x,c='')=>'<p'+(c?' class="'+c+'"':'')+'>'+html(x)+'</p>';
  const btn=(a,txt,extra='')=>'<button type="button" data-ee-action="'+a+'" '+extra+'>'+html(txt)+'</button>';
  const anchor=(url,txt,extra='')=>'<a href="'+html(url)+'" '+extra+'>'+html(txt)+'</a>';
  const has=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
  const current=()=>route(location.hash);
  function store(r,at){at.updated=Date.now();attempts.set(id(r),at);try{localStorage.setItem(storePrefix+id(r),JSON.stringify(at));}catch(_){storageUnavailable=true;}}
  function read(r){
    if(!r.f)return null;
    const k=id(r);if(attempts.has(k))return attempts.get(k);
    try{
      const at=JSON.parse(localStorage.getItem(storePrefix+k));
      if(at?.schema===1 && at.revision===content().forms[k] && ['timed','practice'].includes(at.mode) &&
        at.answers && at.pos && at.phase && at.self && typeof at.created==='number'){
        attempts.set(k,at);return at;
      }
    }catch(_){/* Corrupt/session-disabled storage must not break a practice route. */}
    return null;
  }
  function fresh(r,mode){return {schema:1, revision:content().forms[id(r)],mode,created:Date.now(),phase:{},answers:{},pos:{},self:{}};}
  function timedListening(at,g){return at?.mode==='timed'&&g==='listening';}
  function startPhase(r,at,g){
    if(!at.phase[g]){
      const now=Date.now(),hold=timedListening(at,g);
      at.phase[g]={started:now,end:at.mode==='timed'&&!hold?now+LIMIT[r.e][g]*60000:0,done:false};
      if(hold)Object.assign(at.phase[g],{audioWait:LIMIT[r.e][g]*60000,audioPassed:{}});
    }
    store(r,at);
  }
  function currentGroup(e,at){return groups(e).find(g=>!at.phase[g]?.done)||null;}
  // Positions are still stored in pos: existing schema-1 drafts remain readable.
  function resumeSection(e,b,at){
    const g=currentGroup(e,at);
    if(!g)return null;
    const allowed=EXAMS[e].filter(s=>!at.phase[group(e,s)]?.done&&(at.mode==='practice'||group(e,s)===g));
    if(allowed.includes(at.lastSection)&&at.phase[group(e,at.lastSection)])return at.lastSection;
    const visited=allowed.filter(s=>at.phase[group(e,s)]||has(at.pos,s)||b.sections[s].some(q=>has(at.answers,q.id)));
    visited.sort((a,z)=>(at.phase[group(e,z)]?.started||0)-(at.phase[group(e,a)]?.started||0)||
      Number(has(at.pos,z)||b.sections[z].some(q=>has(at.answers,q.id)))-Number(has(at.pos,a)||b.sections[a].some(q=>has(at.answers,q.id))));
    return visited[0]||allowed[0]||null;
  }
  const audioWaiting=p=>typeof p?.audioWait==='number'&&p.audioWait>=0;
  function pauseListening(r,at,p){
    if(p.done||audioWaiting(p)||!p.end||p.end<=Date.now())return;
    p.audioWait=Math.max(0,p.end-Date.now());p.end=0;store(r,at);
  }
  function resumeListening(r,at,p){
    if(!p.done&&audioWaiting(p)){
      p.end=Date.now()+p.audioWait;delete p.audioWait;store(r,at);
    }
  }
  function gateListening(r,at,p,q){
    if(!timedListening(at,'listening')||r.s!=='listening'||p.done)return;
    // Already played items remain timed when revisited. Unheard items cannot be
    // answered while awaiting media. No retries/navigation can refill a clock.
    const prior=p.audioPassed?.[q.id];
    if(prior==='ended')resumeListening(r,at,p);
    else if(!prior)pauseListening(r,at,p);
  }
  function clockLabel(phase){
    if(phase.done)return '제출 완료';
    if(audioWaiting(phase))return '음원 대기 · '+timeText(phase.audioWait);
    return phase.end?'남은 시간 '+timeText(phase.end-Date.now()):'자율 연습';
  }
  const qs=(b,e,g)=>members(e,g).flatMap(s=>b.sections[s]);
  const bankKey=(r)=>id(r);
  function load(r,retry=false){
    const k=bankKey(r);if(retry)banks.delete(k);
    if(banks.has(k))return banks.get(k);
    const pin=content().forms[k], path='./questions/english-exams/v1/'+r.e+'/'+r.f+'.'+pin.slice(0,16)+'.json';
    const state={status:'pending'};banks.set(k,state);
    fetch(path,{cache:retry?'reload':'default'}).then(async res=>{
      if(!res.ok)throw Error('unavailable');
      const bytes=await res.arrayBuffer();
      if(await media().digest(bytes)!==pin)throw Error('integrity');
      const b=JSON.parse(new TextDecoder().decode(bytes));
      if(b.schema!==1||b.corpus!==content().corpus||b.exam!==r.e||b.formId!==r.f ||
        !EXAMS[r.e].every(s=>Array.isArray(b.sections?.[s]) && b.sections[s].length===N[r.e][s])) throw Error('form');
      // A first visit may fetch the form before this PWA's worker takes control.
      // Save only verified bytes so that first-open forms are available on the next offline launch.
      try {
        if(window.caches){
          const cn=await caches.open('vocab-master-en-exams-v1'), key=new URL(path,document.baseURI);
          await cn.put(key,new Response(bytes,{headers:{'Content-Type':'application/json; charset=utf-8'}}));
        }
      } catch (_) { /* Storage denial/quota must not block online practice. */ }
      state.data=b;state.status='ready';
    }).catch(()=>{state.status='error';}).finally(()=>{if(current()?.f&&id(current())===k && banks.get(k)===state)refresh?.();});
    return state;
  }
  const total=e=>Object.values(N[e]).reduce((a,b)=>a+b,0);
  const primary='class="ee-primary"';
  function list(r){
    const e=r.e;
    const recent=Array.from({length:20},(_,i)=>({f:pad(i+1),at:read({e,f:pad(i+1)})}))
      .filter(x=>x.at&&currentGroup(e,x.at)).sort((a,z)=>(z.at.updated||z.at.created)-(a.at.updated||a.at.created))[0];
    return '<header class="ee-hero"><span class="ee-kicker">ENGLISH PRACTICE</span><h1>'+label(e)+' 모의고사</h1>'+
      P(e==='toefl'?'읽기부터 말하기까지, 2026년 TOEFL iBT 형식의 고정형 연습입니다.':'듣기 40문항과 순서를 선택하는 어휘·문법·독해 95문항입니다.')+
      '<div class="ee-tags"><span>20회분</span><span>회당 '+total(e)+'문항</span><span>비공식 연습</span></div></header>'+
      (recent?'<section class="ee-box ee-recent"><h2>최근 학습</h2>'+
       anchor(href(e,recent.f),label(e)+' '+Number(recent.f)+'회 이어서 풀기',primary)+'</section>':'')+
      '<h2>회차 선택</h2><div class="ee-deck">'+Array.from({length:20},(_,i)=>{
        const f=pad(i+1),a=read({e,f}),completed=a&&groups(e).every(g=>a.phase[g]?.done);
        return '<a class="ee-form-link" href="'+href(e,f)+'"><strong>'+Number(f)+'회</strong><span>'+(completed?'결과 보기':a?'이어서 풀기':'시작하기')+'</span></a>';
      }).join('')+'</div><p class="ee-note">'+(e==='toefl'?'적응형 시험이 아니며 ETS 공식 점수(1–6)로 환산하지 않습니다.':'공식 TEPS 척도점수가 아닌 연습용 정답 수를 보여줍니다.')+'</p>';
  }
  function overview(r, b, at){
    const e=r.e;
    const gcur=at&&currentGroup(e,at),resume=at&&resumeSection(e,b,at),nh=resume?href(e,r.f,resume):null;
    return '<div class="ee-crumb">'+anchor(href(e),'‹ '+label(e)+' 회차 목록')+'</div><header class="ee-hero"><span class="ee-kicker">PRACTICE FORM '+r.f+'</span><h1>'+appLabel(r)+' 모의고사</h1>'+
      P(e==='toefl'?'읽기 50 · 듣기 47 · 쓰기 12 · 말하기 11':'듣기 40 · 어휘 30 · 문법 30 · 독해 35')+'</header>'+
      (!at? '<section class="ee-box"><h2>어떻게 풀까요?</h2>'+
      P(e==='toefl'?'시간제는 읽기 30분 → 듣기 29분 → 쓰기 23분 → 말하기 8분 순서예요. 각 영역을 시작할 때 시간이 흐릅니다. 듣기는 음원 재생 준비 전까지 시간을 보존해요.':'시간제는 듣기 약 40분 후 어휘·문법·독해를 합쳐 65분이에요. 세 영역은 하나의 시계를 공유하고 자유롭게 이동할 수 있어요. 듣기는 재생 준비 전까지 시간을 보존해요.')+
      P('자율 연습은 시간 제한 없이 원하는 영역부터 풀 수 있어요. 제출한 영역의 답은 바꿀 수 없고, 이후에 해설을 볼 수 있어요.')+
      '<div class="ee-actions ee-start-actions">'+btn('begin-timed','시간제 시작',primary+' aria-label="시간제 모의고사 시작"')+btn('begin-practice','자율 연습','aria-label="자율 연습 시작"')+'</div></section>':
      '<section class="ee-box"><h2>'+(gcur?'진행 중':'모의고사 완료')+'</h2>'+P((at.mode==='timed'?'시간제':'자율 연습')+' · 이 기기에 저장')+
      (nh?P(secName(e,resume)+' '+(Math.max(0,Math.min(N[e][resume]-1,Number(at.pos[resume])||0))+1)+'번부터','ee-note')+
        anchor(nh,at.mode==='timed'?'다음 영역 이어서 풀기':'연습 이어서 풀기',primary):anchor(href(e,r.f,'results'),'전체 결과와 복습',primary))+'</section>')+
      '<section class="ee-box"><h2>영역 구성</h2><div class="ee-stack">'+EXAMS[e].map(s=>{
        const g=group(e,s),ph=at?.phase[g],can=at && (at.mode!=='timed'||g===gcur||ph?.done);
        const desc=secName(e,s)+' · '+N[e][s]+'문항',tag=ph?.done?'복습':g==='integrated'?'통합 65분':LIMIT[e][g]+'분';
        return can?anchor(href(e,r.f,s),desc+'  ·  '+tag,'class="ee-row"'):'<div class="ee-row">'+html(desc)+'<span>'+html(tag)+'</span></div>';
      }).join('')+'</div></section>'+
      '<p class="ee-note">비공식 고정형 연습입니다. 정답 수와 자가 검토 기준만 제공하며 공식 환산점수는 산출하지 않아요. 작성한 답은 이 브라우저에만, 녹음은 이 탭에만 남아요.</p>'+
      (at?'<div class="ee-actions">'+anchor(href(e,r.f,'results'),'결과 요약')+(confirming==='reset'?'<span>이 회차의 답과 녹음을 지울까요?</span>'+btn('confirm-reset','이 회차 지우기')+btn('cancel','취소'):btn('reset','이 회차 다시 시작'))+'</div>':'');
  }
  const activeQ=(r,b,at)=>{const items=b.sections[r.s],i=Number(at.pos[r.s])||0;return {i:Math.max(0,Math.min(items.length-1,i)),q:items[Math.max(0,Math.min(items.length-1,i))],items};};
  function preparation(r,at,g){
    return '<div class="ee-crumb">'+anchor(href(r.e,r.f),'‹ 회차 안내')+'</div><section class="ee-box"><h1>'+appLabel(r)+' · '+secName(r.e,g)+'</h1>'+
      P(!at?'회차 안내에서 응시 방식을 먼저 선택해 주세요.':at.mode==='timed' && g!==currentGroup(r.e,at)?'시간제 모의고사는 앞 영역 제출 후 다음 영역을 시작할 수 있습니다.':
        (at.mode==='timed'?LIMIT[r.e][g]+'분이 주어집니다. '+(g==='listening'?'음원 준비 중에는 남은 시간이 보존되며, 실제 재생되면 시계가 이어집니다.':'시작을 누르면 다른 화면으로 이동해도 시계는 계속 갑니다.'):'이 영역을 시간 제한 없이 풀 수 있어요.'))+
      (at && (at.mode==='practice'||g===currentGroup(r.e,at))?btn('start-phase','영역 시작',primary):anchor(href(r.e,r.f),'회차 안내로',primary))+'</section>';
  }
  function visualStimulus(q,review=false){
    const x=q.stimulus;
    if(typeof x==='string'){
      if(q.blankNumber){
        const chunks=html(x).split(/(\[\d+\])/), target='['+q.blankNumber+']';
        return '<div class="ee-stim" lang="en">'+chunks.map(t=>t===target?'<mark>'+t+'</mark>':t).join('')+'</div>';
      }
      return '<div class="ee-stim" lang="en">'+html(x)+'</div>';
    }
    if(Array.isArray(x)||x.turns){
      const turns=Array.isArray(x)?x:x.turns;
      return review?'<div class="ee-stim" lang="en">'+turns.map(t=>html(t.speaker)+': '+html(t.text)).join('\n')+'</div>':'';
    }
    if(q.inputMode==='orderedChunks')return P(x.dialogue,'ee-stim');
    if(x.scenario)return P(x.scenario,'ee-stim')+P(x.instructionsKo,'ee-note');
    if(x.professor)return '<div class="ee-stim" lang="en"><b>Professor</b>'+P(x.professor)+x.posts.map(t=>'<b>'+html(t.name)+'</b>'+P(t.text)).join('')+'</div>'+P(x.instructionsKo,'ee-note');
    if(x.audioScript)return review?P(x.audioScript,'ee-stim'):P(x.situation,'ee-context');
    return '';
  }
  const auditory=(r)=>r.s==='listening'||r.s==='speaking';
  function prepareCue(r,q,force=false){
    if(!auditory(r))return;
    if(!force && stageCue?.id===q.id)return;
    const key=q.id,v={id:key,state:'pending',info:null};stageCue=v;
    media().cueFor(r.e+'-'+r.s,r.f,q,force).then(info=>{v.state='ready';v.info=info;}).catch(()=>{
      v.state='error';
      if(v===stageCue&&r.s==='listening'){
        const at=read(r),ph=at?.phase.listening;
        // A retry of already heard content is optional, not a free timer pause.
        if(timedListening(at,'listening')&&ph&&!ph.done&&ph.audioPassed?.[q.id]!=='ended')pauseListening(r,at,ph);
      }
    }).finally(()=>{if(v===stageCue) updateMediaDOM();});
  }
  function playbackForm(q){
    return '<section class="ee-audio" data-ee-audio="'+html(q.id)+'"><strong>문항 음원</strong><button type="button" class="ee-primary" data-ee-action="play">음원 확인 중</button><p data-ee-sound-status role="status"></p></section>';
  }
  function updateMediaDOM(){
    if(!stageCue||!host)return;
    const panel=host.querySelector('[data-ee-audio]');if(!panel||panel.dataset.eeAudio!==stageCue.id)return;
    const b=panel.querySelector('button'),s=panel.querySelector('[data-ee-sound-status]');
    const state=stageCue.state;
    const map={pending:['음원 확인 중','준비 중'],ready:['제작 음원 · 재생해서 들으세요.','재생'],starting:['음원을 재생하는 중이에요.','정지'],buffering:['음원을 다시 불러오는 중이에요.','정지'],playing:['문항 음원 재생 중','정지'],error:['음원을 불러오지 못했어요. 연결 후 다시 시도하세요.','다시 시도'],ended:['재생을 마쳤어요.','다시 듣기']};
    const pair=map[state]||map.error;s.textContent=pair[0];b.textContent=pair[1];b.disabled=state==='pending';
    const r=current(),at=r&&read(r),phase=at&&r.s==='listening'&&at.phase.listening;
    if(phase&&!phase.done&&timedListening(at,'listening')){
      const waiting=audioWaiting(phase);
      const field=host.querySelector('.ee-options');if(field)field.disabled=waiting;
      const content=host.querySelector('[data-ee-listening-text]');if(content)content.hidden=waiting;
      const msg=host.querySelector('[data-ee-listening-wait]');if(msg)msg.hidden=!waiting;
      const timer=host.querySelector('[data-ee-clock]');if(timer)timer.textContent=clockLabel(phase);
    }
  }
  function liveAnswer(r,q,at){
    const a=at.answers[q.id],tepsListen=r.e==='teps'&&r.s==='listening';
    if(typeof q.answer==='number')return '<fieldset class="ee-options"><legend>답 선택</legend>'+q.options.map((v,n)=>
      '<label><input type="radio" name="ee-choice" data-ee-choice="'+n+'" '+(n===a?'checked':'')+'><b>'+letters[n]+'</b>'+(tepsListen?'':'<span lang="en">'+html(v)+'</span>')+'</label>').join('')+'</fieldset>';
    if(q.inputMode==='orderedChunks'){
      const order=Array.isArray(a)?a:[], selected=new Set(order);
      return '<div class="ee-build"><strong>내 문장 · '+order.length+'/'+q.stimulus.slotCount+'칸</strong><div class="ee-chips ee-response"><span>'+html(q.stimulus.fixedPrefix)+'</span>'+
        order.map((n,i)=>btn('remove-chip',q.options[n],'data-i="'+i+'" aria-label="'+html(q.options[n]+' 빼기')+'"')).join('')+
        '<span>'+html(q.stimulus.fixedSuffix)+'</span></div><strong>선택할 조각</strong><div class="ee-chips">'+q.options.map((v,n)=>
        btn('chip',v,'data-i="'+n+'" '+(selected.has(n)||order.length>=q.stimulus.slotCount?'disabled':''))).join('')+'</div></div>';
    }
    if(!isOpen(q))return '<label class="ee-field">빈칸 ['+q.blankNumber+']에 빠진 철자만 입력<input type="text" data-ee-text maxlength="100" autocapitalize="none" autocomplete="off" spellcheck="false" value="'+html(a)+'"></label>';
    const speaking=r.s==='speaking',recorded=media().recording(q.id),rec=media().recordingId()===q.id,wait=preparingMic===q.id;
    const recorder=speaking?'<div class="ee-record"><strong>말하기 응답 · '+q.timeSeconds+'초</strong>'+
      '<div class="ee-actions ee-record-actions">'+btn('start-response','응답 타이머 시작',primary)+
      (rec?btn('stop-rec','녹음 끝내기'):btn('record',wait?'마이크 권한 확인 중':recorded?'다시 녹음':'마이크 켜고 녹음',''+(wait||!media().supported()?'disabled':'')))+
      '<output data-ee-response-clock aria-label="응답 시간">'+html(responseTimer?.id===q.id?'남은 응답 시간 '+timeText(responseTimer.end-Date.now()):q.timeSeconds+'초')+'</output></div>'+
      P('녹음은 선택 사항이며 이 탭 안에만 보관돼요. 전송되지 않으며 새로고침하면 삭제됩니다.','ee-note')+
      (!media().supported()?P('이 환경은 녹음을 지원하지 않아요. 아래에 전사를 남길 수 있어요.','ee-note'):'')+
      (recorded?'<audio controls preload="none" src="'+html(recorded)+'" aria-label="내 녹음 듣기"></audio>':'')+'</div>':'';
    return recorder+'<label class="ee-field">'+(speaking?'내가 말한 내용 (선택 전사)':'영어로 내 답 작성')+
      '<textarea data-ee-text maxlength="12000" rows="'+(speaking?3:8)+'" autocomplete="off" lang="en">'+html(a)+'</textarea></label>'+
      (!speaking?P('연습용 권장 시간 '+Math.round(q.timeSeconds/60)+'분 · 자동 채점하지 않아요.','ee-note'):'');
  }
  function reviewAnswer(r,q,at){
    const a=at.answers[q.id],check=verdict(q,a);
    if(!isOpen(q)){
      const user=typeof q.answer==='number'?(answered(q,a)?letters[a]+'. '+q.options[a]:'미응답'):
        q.inputMode==='orderedChunks'?(Array.isArray(a)&&a.length?chipSentence(q,a):'미응답'):(a||'미응답');
      const correct=typeof q.answer==='number'?letters[q.answer]+'. '+q.options[q.answer]:q.answer;
      return '<section class="ee-box ee-review"><h3>'+(check?'정답':'오답 · '+(!answered(q,a)?'미응답':'다시 확인'))+'</h3>'+
        P('내 답: '+user)+P('정답: '+correct)+(q.acceptedAnswers?.length>1?P('인정하는 답: '+q.acceptedAnswers.join(' / ')):'')+
        (r.e==='teps'&&r.s==='listening'?'<ol type="A">'+q.options.map(o=>'<li lang="en">'+html(o)+'</li>').join('')+'</ol>':'')+P(q.explanationKo)+'</section>';
    }
    const y=q.answer,rec=media().recording(q.id),evidence=Boolean(a?.trim()||rec);
    return '<section class="ee-box ee-review"><h3>내 응답 · 자가 검토</h3>'+P(a|| (rec?'녹음만 남겼어요.':'응답 자료 없음 · 미평가'))+
      (rec?'<audio controls src="'+html(rec)+'" aria-label="복습용 내 녹음"></audio>':'')+
      '<details><summary>예시 응답과 검토 기준</summary>'+P('예시 답변 (다른 적절한 답도 가능)','ee-note')+P(y.modelResponse,'ee-stim')+
      (y.checkpointsKo?.length?'<ul>'+y.checkpointsKo.map(v=>'<li>'+html(v)+'</li>').join('')+'</ul>':'')+
      (y.criteria||[]).map(c=>{
        const anchors=c.formativeAnchorsKo||y.levelsKo||{},value=at.self[q.id]?.[c.id];
        const allowed=evidence && (!c.requiresRecording||Boolean(rec));
        return '<div class="ee-rubric"><strong>'+html(c.nameKo)+'</strong>'+P(c.questionKo)+
          (allowed?'<label>내 평가 <select aria-label="'+html(c.nameKo)+' 자가평가" data-ee-self="'+html(c.id)+'"><option value="">미평가</option>'+
          Object.entries(anchors).map(([n,t])=>'<option value="'+html(n)+'" '+(value===n?'selected':'')+'>'+html(n+' · '+t)+'</option>').join('')+'</select></label>':
          P(c.requiresRecording?'재생 가능한 녹음이 없어 전달 평가는 미평가입니다.':'응답 자료가 없어 미평가입니다.','ee-note'))+'</div>';
      }).join('')+P(y.gradingNoteKo||'공식 점수와 별개인 자가 검토입니다.','ee-note')+'</details></section>';
  }
  function formNav(r,at){
    if(r.e!=='teps'||group(r.e,r.s)!=='integrated')return '';
    return '<nav class="ee-sections" aria-label="TEPS 통합 영역">'+members('teps','integrated').map(s=>
      anchor(href(r.e,r.f,s),secName(r.e,s),s===r.s?'aria-current="page"':'')).join('')+'</nav>';
  }
  function finishPhase(r,at,g,expired=false){
    const p=at.phase[g];if(!p||p.done)return;
    // Lock before exposing any key. Do not grade productive answers as incorrect.
    p.done=true;p.finished=Date.now();responseTimer=null;p.expired=Boolean(expired);store(r,at);
    media().stop();media().stopRecording();playingId='';confirming='';
    if(stageCue?.info)stageCue.state='ready';
    if(expired)alertText='제한 시간이 끝나 이 영역의 답을 제출했어요.';
  }
  function expire(r,at){
    if(!at)return false;
    let changed=false;
    for(const g of groups(r.e)){
      const p=at.phase[g];
      if(!p?.done && p?.end && p.end<=Date.now()){finishPhase(r,at,g,true);changed=true;}
    }
    return changed;
  }
  function section(r,b,at){
    const g=group(r.e,r.s),phase=at?.phase[g];
    if(!phase) return preparation(r,at,g);
    const done=Boolean(phase.done),{i,q,items}=activeQ(r,b,at),all=qs(b,r.e,g);
    const nextG=currentGroup(r.e,at),nextS=nextG&&members(r.e,nextG)[0];
    if(!done){
      if(at.lastSection!==r.s){at.lastSection=r.s;store(r,at);}
      gateListening(r,at,phase,q);
    }
    if(auditory(r))prepareCue(r,q);
    const verify=confirming==='submit', answeredCount=all.filter(x=>answered(x,at.answers[x.id])||media().recording(x.id)).length;
    const listeningWait=!done&&r.s==='listening'&&timedListening(at,g)&&audioWaiting(phase),
      tepsListening=r.e==='teps'&&r.s==='listening'&&!done, toeflListening=r.e==='toefl'&&r.s==='listening'&&!done,
      speech=r.s==='speaking'&&!done;
    let prompt=visualStimulus(q,done)+(tepsListening?P('질문과 보기를 듣고 A–D 중 하나를 고르세요.'):'<p class="ee-prompt">'+html(q.prompt)+'</p>');
    const body=done?reviewAnswer(r,q,at):liveAnswer(r,q,at);
    if(!done&&q.blankNumber)prompt=visualStimulus(q,false);
    if(toeflListening)prompt='<div data-ee-listening-text '+(listeningWait?'hidden':'')+'>'+prompt+body+'</div>';
    if(speech)prompt='<p class="ee-prompt">'+html(q.prompt)+'</p>'+body+'<details class="ee-speech-context"><summary>말하기 상황</summary>'+visualStimulus(q,false)+'</details>';
    return '<div class="ee-session-head"><div class="ee-crumb">'+anchor(href(r.e,r.f),'‹ '+appLabel(r))+
      '<span class="ee-clock" data-ee-clock>'+clockLabel(phase)+'</span></div>'+
      '<header class="ee-heading"><h1>'+secName(r.e,r.s)+(done?' 복습':'')+'</h1>'+
      (r.e==='teps'&&g==='integrated'?P('통합 영역 · 65분 공동 사용','ee-note'):'')+'</header></div>'+
      formNav(r,at)+'<div class="ee-qnav"><label>문항 <select data-ee-jump aria-label="문항으로 이동">'+items.map((item,n)=>
        '<option value="'+n+'" '+(i===n?'selected':'')+'>'+(n+1)+(answered(item,at.answers[item.id])||media().recording(item.id)?' · 응답':'')+'</option>').join('')+'</select> / '+items.length+'</label>'+
      '<span>'+html(q.part?'Part '+q.part:q.taskType)+'</span></div>'+
      '<article class="ee-question'+(tepsListening?' ee-teps-listening':'')+(speech?' ee-speaking-question':'')+'"><h2 class="sr-only" tabindex="-1" data-ee-title>문제 '+(i+1)+'</h2>'+
      (auditory(r)?playbackForm(q):'')+
      (r.s==='listening'&&!done&&timedListening(at,g)?'<p class="ee-note" data-ee-listening-wait '+(listeningWait?'':'hidden')+'>재생 전에는 시간과 응답을 멈춰요.</p>':'')+
      (r.e==='toefl'&&r.s==='listening'&&items[i-1]?.stimulusId===q.stimulusId?P('앞 문항과 같은 음원이에요. 필요할 때만 다시 들으세요.','ee-note'):'')+prompt+
      (!toeflListening&&!speech?(listeningWait?body.replace('<fieldset class="ee-options">','<fieldset class="ee-options" disabled>'):body):'')+'</article>'+
      '<div class="ee-actions ee-q-actions">'+btn('prev','이전 문항',''+(!i?'disabled':''))+
      (i<items.length-1?btn('next','다음 문항',primary):r.e==='teps'&&g==='integrated'&&r.s!=='reading'?
        anchor(href(r.e,r.f,r.s==='vocabulary'?'grammar':'reading'),'다음 영역',primary):'')+'</div>'+
      (done?'<div class="ee-actions">'+anchor(href(r.e,r.f,'results'),'결과 요약')+
      (nextS?anchor(href(r.e,r.f,nextS),'미제출 영역으로',primary):'')+'</div>':
      '<section class="ee-footer"><p>'+secName(r.e,g)+' 응답 '+answeredCount+' / '+all.length+'</p>'+
      (verify?'<p role="alert">미응답 '+(all.length-answeredCount)+'문항. 제출하면 이 영역의 답을 바꿀 수 없어요.</p><div class="ee-actions">'+btn('confirm-submit','확인하고 제출',primary)+btn('cancel','계속 풀기')+'</div>':
      btn('submit',(g==='integrated'?'어휘·문법·독해 함께':'이 영역')+' 제출'))+'</section>');
  }
  function tally(items,at){
    let scored=0,ok=0,open=0,responded=0;
    for(const q of items){if(answered(q,at.answers[q.id])||media().recording(q.id))responded++;if(isOpen(q)){open++;}else {scored++;if(verdict(q,at.answers[q.id]))ok++;}}
    return {scored,ok,open,responded};
  }
  function results(r,b,at){
    if(!at)return preparation(r,at,groups(r.e)[0]);
    const passed=EXAMS[r.e].filter(s=>at.phase[group(r.e,s)]?.done), all=passed.flatMap(s=>b.sections[s]);
    const t=tally(all,at),next=resumeSection(r.e,b,at),submittedOrder=passed.slice().sort((a,z)=>(at.phase[group(r.e,z)]?.finished||0)-(at.phase[group(r.e,a)]?.finished||0));
    return '<div class="ee-crumb">'+anchor(href(r.e,r.f),'‹ 회차 안내')+'</div><header class="ee-hero"><span class="ee-kicker">PRACTICE RECORD</span><h1>'+appLabel(r)+' 결과</h1>'+
      P(passed.length===4?'네 영역을 모두 제출했어요.':passed.length+' / 4개 영역 제출 · 미제출 영역은 채점하지 않았어요.')+
      (passed.length?'<div class="ee-tags"><span>자동 채점 정답 '+t.ok+' / '+t.scored+'</span>'+(t.open?'<span>자가 검토 '+t.open+'문항</span>':'')+'</div>':'')+'</header>'+
      (passed.length?'<h2 class="ee-result-subhead">제출한 영역 · 최근 제출순</h2>':'')+
      '<div class="ee-stack">'+submittedOrder.map(s=>{
        const done=passed.includes(s), tt=tally(b.sections[s],at);
        return '<article class="ee-box"><h2>'+secName(r.e,s)+'</h2>'+
          P(done?(tt.scored?'정답 '+tt.ok+' / '+tt.scored:'자동 채점 대상 없음')+(tt.open?' · 서술/구술 '+tt.open+'문항 별도 자가 검토':''):'미제출')+
          (done?anchor(href(r.e,r.f,s),'문항별 복습','class="ee-row" aria-label="'+html(secName(r.e,s)+' 문항별 복습')+'"'):'')+'</article>';
      }).join('')+'</div>'+
      (next?'<section class="ee-box"><h2>아직 미제출한 영역</h2>'+
      '<p>'+html(EXAMS[r.e].filter(s=>!passed.includes(s)).map(s=>secName(r.e,s)).join(' · '))+'</p><div class="ee-actions">'+
      anchor(href(r.e,r.f,next),'미제출 영역 이어서 풀기',primary)+'</div></section>':'')+
      P('미응답 객관식은 정답 수에 들어가지 않아요. 쓰기·말하기 과제는 정오를 자동 판정하지 않으며, 이 결과는 공식 점수가 아닙니다.','ee-note');
  }
  function render(hash){
    const r=route(hash);
    if(!r)return '<div class="ee-exam">'+P('존재하지 않는 모의고사 주소예요.')+anchor('#/exam','문제로 돌아가기')+'</div>';
    if(hash!==lastRoute){confirming='';lastRoute=hash;}
    let body,active=false;
    if(!r.f)body=list(r);
    else {
      const b=load(r),at=read(r);expire(r,at);
      if(b.status==='pending')body='<section class="ee-box" role="status">선택한 회차를 불러오는 중이에요.</section>';
      else if(b.status==='error')body='<section class="ee-box" role="alert"><h2>회차를 불러오지 못했어요</h2>'+
        P('연결을 확인하고 다시 시도하세요. 검증하지 못한 문제는 표시하지 않아요.')+btn('retry','다시 시도')+'</section>';
      else {
        active=Boolean(r.s&&r.s!=='results'&&at?.phase[group(r.e,r.s)]);
        body=!r.s?overview(r,b.data,at):r.s==='results'?results(r,b.data,at):section(r,b.data,at);
      }
    }
    const message=alertText;alertText='';
    queueMicrotask(updateMediaDOM);
    return '<div class="learning-workspace ee-exam'+(active?' ee-session':'')+'">'+(active?'':window.LearningUI?.nav(r.e)||'')+
      '<div class="ee-content">'+(message?'<p class="ee-notice" role="status">'+html(message)+'</p>':'')+
      (storageUnavailable?P('기기 저장소에 쓸 수 없어 이 탭에서만 응답을 유지해요.','ee-note'):'')+body+'</div></div>';
  }
  function session(){
    const r=current();if(!r?.f)return {};
    const at=read(r),b=banks.get(id(r))?.data;
    if(expire(r,at)) {refresh?.();return {r,at,b,expired:true};}
    if(!b||!at||!r.s||r.s==='results')return {r,at,b};
    return {r,at,b,g:group(r.e,r.s),...activeQ(r,b,at)};
  }
  function leave(){
    media().stop();media().stopRecording();stageCue=null;playingId='';preparingMic='';confirming='';
    // lastHeard is reset on navigation so a direct entry to a TEPS paired question replays its passage.
    lastHeard=null;responseTimer=null;
  }
  function move(x,n){
    if(!x?.items||!Number.isInteger(n)||n<0||n>=x.items.length)return;
    media().stop();media().stopRecording();stageCue=null;playingId='';preparingMic='';confirming='';
    responseTimer=null; x.at.pos[x.r.s]=n;store(x.r,x.at);refresh();
    host.querySelector('[data-ee-title]')?.focus({preventScroll:true});
    host.querySelector('.ee-session-head')?.scrollIntoView({block:'start'});
  }
  function playClicked(x){
    if(!x.q||!auditory(x.r))return;
    if(playingId===x.q.id){media().stop();playingId='';stageCue.state='ready';updateMediaDOM();return;}
    if(stageCue?.id!==x.q.id||!stageCue.info){prepareCue(x.r,x.q,true);updateMediaDOM();return;}
    const v=stageCue,prev=x.items[x.i-1],isSequential=prev?.id===lastHeard&&prev.stimulusId===x.q.stimulusId;
    const replay=x.r.e==='teps'&&x.q.part===5 && !isSequential;
    const ph=x.at.phase[x.g],timed=timedListening(x.at,x.g)&&!ph.done;
    media().stopRecording();playingId=x.q.id;v.state='starting';updateMediaDOM();
    media().play(v.info,replay,state=>{
      if(v!==stageCue)return;
      const known=ph.audioPassed?.[x.q.id]==='ended';
      if(state==='playing'){
        v.state='playing';
        if(timed){(ph.audioPassed||={})[x.q.id]=known?'ended':'started';resumeListening(x.r,x.at,ph);store(x.r,x.at);}
      }
      if(state==='buffering'){
        v.state='buffering';
        if(timed&&!known)pauseListening(x.r,x.at,ph);
      }
      if(state==='ended'){
        lastHeard=x.q.id;playingId='';v.state='ended';
        if(timed){
          const played=ph.audioPassed||={};played[x.q.id]='ended';
          if(x.r.e==='toefl')for(const q of x.items)if(q.stimulusId===x.q.stimulusId)played[q.id]='ended';
          resumeListening(x.r,x.at,ph);store(x.r,x.at);
        }
      }
      if(state==='error'){
        playingId='';v.info=null;v.state='error';
        if(timed&&!known)pauseListening(x.r,x.at,ph);
      }
      updateMediaDOM();
      // A genuine completed prompt makes the response control the next keyboard
      // target. Do not steal focus if the learner has already moved to a field.
      if(state==='ended'&&x.r.s==='speaking'&&!ph.done&&host.querySelector('[data-ee-audio]')?.contains(document.activeElement))
        host.querySelector('[data-ee-action="start-response"]')?.focus();
    });
  }
  async function handle(ev){
    const el=ev.target.closest?.('[data-ee-action]');if(!el||!host.contains(el)||el.disabled)return;
    const r=current();if(!r?.f)return;
    const x=session();if(x.expired)return;
    const {at,b,q}=x, action=el.dataset.eeAction,g=x.g;
    if(action==='retry'){load(r,true);refresh();return;}
    if(!b)return;
    if(action==='begin-timed'||action==='begin-practice'){
      if(at||r.s)return;
      const mode=action==='begin-timed'?'timed':'practice',st=fresh(r,mode);
      store(r,st);
      if(mode==='timed'){const first=EXAMS[r.e][0];startPhase(r,st,group(r.e,first));location.hash=href(r.e,r.f,first);}
      else refresh();
      return;
    }
    if(!at)return;
    if(action==='reset'&&!r.s){confirming='reset';refresh();return;}
    if(action==='confirm-reset'&&!r.s&&confirming==='reset'){
      media().clearForm(Object.values(b.sections).flat().map(x=>x.id));attempts.delete(id(r));
      try{localStorage.removeItem(storePrefix+id(r));}catch(_){}
      confirming='';refresh();return;
    }
    if(action==='cancel'){confirming='';refresh();return;}
    if(action==='start-phase'&&g&&!at.phase[g]&&(at.mode!=='timed'||currentGroup(r.e,at)===g)){
      startPhase(r,at,g);refresh();return;
    }
    if(!q||!at.phase[g])return;
    if(action==='prev'||action==='next'){move(x,x.i+(action==='prev'?-1:1));return;}
    if(action==='play'){playClicked(x);return;}
    if(at.phase[g].done)return;
    if(action==='submit'){confirming='submit';refresh();host.querySelector('[data-ee-action="confirm-submit"]')?.focus();return;}
    if(action==='confirm-submit'&&confirming==='submit'){
      finishPhase(r,at,g);alertText=secName(r.e,g)+' 답을 제출했어요.';location.hash=href(r.e,r.f,'results');return;
    }
    if((action==='chip'||action==='remove-chip')&&q.inputMode==='orderedChunks'){
      const n=Number(el.dataset.i),arr=Array.isArray(at.answers[q.id])?[...at.answers[q.id]]:[];
      if(action==='chip'&&Number.isInteger(n)&&q.options[n]!=null&&!arr.includes(n)&&arr.length<q.stimulus.slotCount)arr.push(n);
      if(action==='remove-chip'&&Number.isInteger(n)&&n>=0&&n<arr.length)arr.splice(n,1);
      at.answers[q.id]=arr;store(r,at);refresh();
      host.querySelector('.ee-chips [data-ee-action="'+(action==='chip'?'chip':'remove-chip')+'"]:not(:disabled)')?.focus({preventScroll:true});
    }
    if(action==='start-response'&&r.s==='speaking'){responseTimer={id:q.id,end:Date.now()+q.timeSeconds*1000};tick();return;}
    if(action==='stop-rec'&&r.s==='speaking'){media().stopRecording();return;}
    if(action==='record'&&r.s==='speaking'){
      if(preparingMic)return;
      media().stop();playingId='';if(stageCue?.info)stageCue.state='ready';preparingMic=q.id;refresh();
      try{
        await media().record(q.id,q.timeSeconds,state=>{
          if(preparingMic===q.id)preparingMic='';
          const now=session();if(now.q?.id!==q.id)return;
          if(state==='recording')responseTimer={id:q.id,end:Date.now()+q.timeSeconds*1000};
          if(state==='error')alertText='녹음을 저장할 수 없어요. 전사를 남길 수 있어요.';
          if(state==='saved')alertText='녹음이 이 탭에 저장됐어요.';
          refresh();
        });
      }catch(_){
        if(preparingMic===q.id)preparingMic='';
        if(session().q?.id===q.id){alertText='마이크를 사용할 수 없어요. 소리 내어 답하거나 전사를 남기세요.';refresh();}
      }
    }
  }
  function changed(ev){
    const el=ev.target;
    if(!el.matches?.('[data-ee-jump],[data-ee-choice],[data-ee-self],[data-ee-text]'))return;
    const x=session();if(x.expired||!x.q)return;
    const ph=x.at.phase[x.g];if(!ph)return;
    if(el.hasAttribute('data-ee-jump')){if(ev.type==='change')move(x,Number(el.value));return;}
    if(el.hasAttribute('data-ee-self')){
      const k=el.dataset.eeSelf,v=el.value,c=x.q.answer?.criteria?.find(c=>c.id===k);
      if(ph.done && c && (x.at.answers[x.q.id]?.trim?.()||media().recording(x.q.id)) && (!c.requiresRecording||media().recording(x.q.id)) && /^(?:[0-3]|)$/.test(v)){
        (x.at.self[x.q.id]||={})[k]=v;store(x.r,x.at);
      }
      return;
    }
    if(ph.done||(timedListening(x.at,x.g)&&audioWaiting(ph)))return;
    if(el.hasAttribute('data-ee-choice')){
      const n=Number(el.dataset.eeChoice);if(typeof x.q.answer!=='number'||!Number.isInteger(n)||!x.q.options[n])return;
      x.at.answers[x.q.id]=n;
    } else {
      if(typeof x.q.answer==='number'||x.q.inputMode==='orderedChunks')return;
      x.at.answers[x.q.id]=String(el.value).slice(0,isOpen(x.q)?12000:100);
    }
    store(x.r,x.at);
    const counts=host.querySelector('.ee-footer > p');
    if(counts){const all=qs(x.b,x.r.e,x.g),n=all.filter(q=>answered(q,x.at.answers[q.id])||media().recording(q.id)).length;
      counts.textContent=secName(x.r.e,x.g)+' 응답 '+n+' / '+all.length;}
    const jump=host.querySelector('[data-ee-jump]');if(jump?.options[x.i])jump.options[x.i].textContent=(x.i+1)+(answered(x.q,x.at.answers[x.q.id])?' · 응답':'');
  }
  function tick(){
    const r=current();if(!r?.f)return;
    const at=read(r);if(expire(r,at)){refresh();return;}
    if(!at||!r.s||r.s==='results')return;
    const phase=at.phase[group(r.e,r.s)],el=host?.querySelector('[data-ee-clock]');
    if(el&&phase&&!phase.done)el.textContent=clockLabel(phase);
    const response=host?.querySelector('[data-ee-response-clock]');
    if(response&&responseTimer){const left=responseTimer.end-Date.now();response.textContent=left>0?'남은 응답 시간 '+timeText(left):'응답 시간 종료';if(left<=0)responseTimer=null;}
  }
  function mount(node,repaint){
    host=node;refresh=repaint;
    node.addEventListener('click',handle);node.addEventListener('change',changed);node.addEventListener('input',changed);
    setInterval(tick,1000);
    window.addEventListener('storage',event=>{
      if(typeof event.key!=='string'||!event.key.startsWith(storePrefix))return;
      const k=event.key.slice(storePrefix.length);attempts.delete(k);
      const r=current();if(r?.f && id(r)===k){leave();refresh();}
    });
    window.addEventListener('pagehide',leave);document.addEventListener('visibilitychange',()=>{
      if(document.hidden){media().stop();media().stopRecording();playingId='';if(stageCue?.info)stageCue.state='ready';updateMediaDOM();}
      else tick();
    });
  }
  window.EnglishExam={isRoute,render,leave,mount,route,verdict,group,chipSentence,tally,resumeSection};
})();
