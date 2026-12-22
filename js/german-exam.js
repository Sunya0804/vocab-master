/* Original CEFR practice. Deliberately independent of TOEIC score/history and speech state. */
(() => {
  'use strict';
  const FEEDBACK = '#/exam/german/feedback';
  const BASE = '#/exam/german', LEVELS = ['a1','a2','b1','b2','c1','c2'];
  const LABEL = {listen:'듣기',read:'읽기',write:'쓰기',speak:'말하기'};
  const PRACTICE_READY = true;
  const RELEASE_SCALE = 8, BASE_MOCK_ROUNDS = 5;
  const BASE_PRACTICE_ROUNDS = {a1:9,a2:9,b1:8,b2:8,c1:8,c2:8};
  const roundLimit = (level, practice, scale = RELEASE_SCALE) =>
    scale * (practice ? BASE_PRACTICE_ROUNDS[level] : BASE_MOCK_ROUNDS);
  const canSubmitForReview = r => r.n <= roundLimit(r.level, r.practice, 1);
  const MOCK_ROUNDS = roundLimit('a1',false);
  const PRACTICE_TOTAL = LEVELS.reduce((sum,level)=>sum+roundLimit(level,true),0);
  const COUNTS = {a1:[15,15,2,3],a2:[20,20,2,3],b1:[30,30,3,3],b2:[30,30,2,2],c1:[30,30,2,2],c2:[30,30,2,2]};
  const MODULES = Object.keys(LABEL), KEY = 'vocab-master-german-mock-v1:';
  const SOURCE = 'https://www.goethe.de/ins/de/en/prf/exc.html';
  const banks = new Map(), attempts = new Map(), recordings = new Map(), retryRevisions = new Set();
  let host, refresh, playing = null, audioCheck = null, recorder = null, micToken = 0, recordTimer, status = '';
  const h = value => String(value ?? '').replace(/[&<>"']/g, x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
  const de = text => '<p class="de-source" lang="de">'+h(text)+'</p>';
  const isText = v => typeof v === 'string' && v.trim() !== '';
  const item = q => q && isText(q.q) && isText(q.why) && Array.isArray(q.options) && q.options.length>=2 && q.options.length<=15 && q.options.every(isText) && new Set(q.options.map(x=>x.trim())).size===q.options.length && Number.isInteger(q.answer) && q.answer>=0 && q.answer<q.options.length;
  const task = t => t && isText(t.title) && isText(t.prompt) && isText(t.sample) && Array.isArray(t.criteria) && t.criteria.length && t.criteria.every(isText);
  function validate(bank, level, practice = false, legacy = false) {
    if (bank?.level !== level.toUpperCase() || bank.rounds?.length !== roundLimit(level,practice,legacy?1:RELEASE_SCALE) || !Array.isArray(bank.rounds) ||
        !MODULES.every(m=>Number.isInteger(bank.minutes?.[m]) && bank.minutes[m]>=1 && bank.minutes[m]<=120)) return false;
    const valid=bank.rounds.every(r=>r && isText(r.title) && MODULES.every(m=>Array.isArray(r[m]) && r[m].length &&
      (m==='listen'||m==='read'
        ? r[m].every(g=>g && isText(g.title) && isText(g.text) && (m==='read'||[1,2].includes(g.plays)) && Array.isArray(g.items) && g.items.length && g.items.every(item))
        : r[m].every(task))));
    return valid && bank.rounds.every(r=>MODULES.every((m,i)=>(objective(m)?total(r[m]):r[m].length)===COUNTS[level][i]));
  }
  const isRoute = hash => hash === BASE || (typeof hash === 'string' && hash.startsWith(BASE+'/'));
  function route(hash) {
    const practice = /^#\/exam\/german\/practice\/(a1|a2|b1|b2|c1|c2)(?:\/(listen|read|write|speak)(?:\/(?:([1-9]\d?)(?:\/teil-([1-5]))?|teil-([1-5])))?)?$/.exec(hash);
    if (practice) {
      const [,level,module,n,setTeil,listTeil] = practice;
      if (n && Number(n)>roundLimit(level,true)) return null;
      return {practice:true,level,module,n:n?Number(n):null,teil:Number(setTeil||listTeil)||null,hash};
    }
    const match = /^#\/exam\/german(?:\/(a1|a2|b1|b2|c1|c2)(?:\/([1-9]\d?)(?:\/(listen|read|write|speak))?)?)?$/.exec(hash);
    if (!match) return null;
    const [,level,n,module] = match;
    if (n && Number(n)>roundLimit(level,false)) return null;
    return {practice:false,level,n:n?Number(n):null,module,hash};
  }
  function visible() { return route(window.location.hash); }
  const replacementTeil = {b2:2,c2:3}, READING_REVISION = 'v3';
  const revisedRoute = r => r.practice && r.n>BASE_PRACTICE_ROUNDS[r.level] &&
    r.module==='read' && replacementTeil[r.level] && (!r.teil || r.teil===replacementTeil[r.level]);
  // Keep revised answers in a separate namespace. An older app shell must
  // never score indexes selected against the rewritten passage or options.
  const revisedKey = r => KEY+READING_REVISION+':'+r.hash;
  function stored(key) {
    try { return JSON.parse(window.sessionStorage.getItem(key)); } catch (_) { return null; }
  }
  const plausibleAttempt = st => st && (st.mode==='practice'||st.mode==='timed') &&
    Number.isInteger(st.i) && st.i>=0 && (!st.end || Number.isFinite(st.end)) && st.answers && st.plays && st.drafts;
  function readingRevision(r) {
    if (!revisedRoute(r)) return null;
    const open=attempts.get(r.hash);
    if (open) return open.contentRevision===READING_REVISION?READING_REVISION:'v2';
    const next=stored(revisedKey(r));
    if (plausibleAttempt(next)&&next.contentRevision===READING_REVISION) return READING_REVISION;
    return plausibleAttempt(stored(KEY+r.hash))?'v2':READING_REVISION;
  }
  const bankKey = r => (r.practice?'practice:':'mock:')+r.level+':'+(readingRevision(r)||'default');
  const practiceHref=(level,m,n,teil)=>BASE+'/practice/'+level+(m?'/'+m:'')+(n?'/'+n:'')+(teil?'/teil-'+teil:'');
  const partOf=row=>Number(/^(?:Teil\s+)?([1-5])(?:\.\d+)?\s*[·.:—–-]/i.exec(row.title.trim())?.[1])||null;
  const practiceRows=(r,round)=>r.practice&&r.teil ? round[r.module].filter(row=>partOf(row)===r.teil) : round[r.module];
  const practiceParts=(r,b)=>[...new Set(b.rounds.flatMap(round=>round[r.module].map(partOf)))].filter(Boolean).sort((a,b)=>a-b);
  function load(r) {
    const key=bankKey(r), current = banks.get(key);
    if (current) return current;
    const v = {state:'loading'};
    banks.set(key,v);
    const base='./questions/german-'+(r.practice?'practice':'exam')+'/';
    async function fetchBank(version,legacy) {
      const res=await fetch(base+version+'/'+r.level+'.json');
      if (!res.ok) throw Error('German practice file unavailable');
      const bank=await res.json();
      if (!validate(bank,r.level,r.practice,legacy)) throw Error('Invalid German practice file');
      return bank;
    }
    const revision=readingRevision(r);
    async function loadRevised() {
      const bankPromise=fetchBank('v2',false);
      const refreshOverlay=retryRevisions.delete(key);
      const path=base+READING_REVISION+'/'+r.level+'-reading.json';
      const overlayPromise=(refreshOverlay?fetch(path,{cache:'reload'}):fetch(path)).then(async response=>{
        if (!response.ok) throw Error('Revised German reading unavailable');
        return response.json();
      });
      const [bank,overlay]=await Promise.all([bankPromise,overlayPromise]);
      const part=replacementTeil[r.level], start=BASE_PRACTICE_ROUNDS[r.level];
      if (overlay?.revision!==READING_REVISION || overlay.level!==r.level.toUpperCase() || overlay.teil!==part ||
          overlay.base!=='v2' || !Array.isArray(overlay.groups) || overlay.groups.length!==bank.rounds.length-start)
        throw Error('Invalid German reading revision');
      const rounds=bank.rounds.map((round,index)=>{
        if (index<start) return round;
        const group=overlay.groups[index-start], originals=round.read.filter(row=>partOf(row)===part);
        if (!group || group.n!==index+1 || !group.row || !isText(group.row.title) || partOf(group.row)!==part ||
            originals.length!==1 || originals[0].items.length!==group.row.items?.length)
          throw Error('Invalid German section revision');
        return {...round,read:round.read.map(row=>row===originals[0]?group.row:row)};
      });
      const revised={...bank,rounds};
      if (!validate(revised,r.level,true)) throw Error('Invalid revised German practice bank');
      return revised;
    }
    const request=revision===READING_REVISION ? loadRevised() : revision==='v2' ? fetchBank('v2',false) : fetchBank('v2',false).catch(async()=>{
      const legacy=await fetchBank('v1',true);
      v.legacy=true;
      return legacy;
    });
    request.then(data=>{
      v.state='ready';v.data=data;v.contentRevision=revision;
    }).catch(()=>{v.state='error';}).finally(()=>{
      const shown=visible();
      if (shown && bankKey(shown)===key) refresh?.();
    });
    return v;
  }
  const objective = module => module === 'listen' || module === 'read';
  const href = (r,m) => BASE+'/'+r.level+'/'+r.n+(m?'/'+m:'');
  const total = rows => rows.reduce((sum,g)=>sum+g.items.length,0);
  const btn = (action,label,opt='') => '<button type="button" data-de-action="'+action+'" '+opt+'>'+h(label)+'</button>';
  const germanVoice = () => window.speechSynthesis?.getVoices?.().find(v=>v.localService&&/^de(?:-|_|$)/i.test(v.lang));
  const speechAvailable = () => Boolean(window.SpeechSynthesisUtterance && germanVoice());
  // Native/old pilot stays available while loading one small same-origin round manifest.
  const roundLoads=new WeakMap(), clips=new WeakMap();
  function prepareRecordings(r,round){
    const api=window.ListeningCatalog;
    if(r.module!=='listen'||typeof window.Audio!=='function'||!api||roundLoads.has(round))return;
    roundLoads.set(round,true);
    const groups=round.listen, key='de-'+(r.practice?'practice':'mock')+'-'+r.level+'-'+r.n;
    api.match(key,groups.map((x,i)=>({id:'g'+(i+1),input:[x.title,x.text,x.plays,x.items.map(q=>[q.q,q.options,q.answer])]}))).then(found=>{
      groups.forEach((x,i)=>{const hit=found.get('g'+(i+1));if(hit)clips.set(x,hit);});
      const shown=visible();
      if(found.size && shown?.module==='listen'&&shown.n===r.n&&shown.level===r.level&&shown.practice===r.practice)refresh?.();
    }).catch(()=>{});
  }
  function hostedTrack(r,rows) {
    // Map by original row identity: a Teil-filtered practice list starts at a different index.
    if(r.module==='listen' && rows.length && rows.every(x=>clips.has(x))){
      const hits=rows.map(x=>clips.get(x));
      return {url:hits[0].track.url,hits};
    }
    return !r.practice && r.module==='listen' && r.level==='a2' && r.n===1
      && typeof window.Audio==='function' && window.PilotListening?.german(rows) || null;
  }
  function cancelAudioCheck() {
    const check=audioCheck;
    if(!check)return;
    audioCheck=null;
    clearTimeout(check.timeout);
    check.audio.onloadedmetadata=check.audio.onerror=null;
    check.audio.removeAttribute('src');check.audio.load();
  }
  // Metadata only: checking the connection before a timed attempt must never reveal test content.
  function checkHosted(track,r,onReady) {
    cancelAudioCheck();stopAudio();
    const audio=new window.Audio(), check={audio,hash:r.hash};
    audioCheck=check;
    function finish(ok) {
      if(audioCheck!==check)return;
      cancelAudioCheck();
      if(location.hash!==r.hash||document.hidden)return;
      if(ok && onReady)onReady();
      else setStatus(ok?'녹음 음원에 연결됐어요. 시험 중 듣기 버튼으로 재생할 수 있어요.':
        '녹음 음원에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    }
    audio.preload='metadata';
    audio.onloadedmetadata=()=>finish(Number.isFinite(audio.duration)&&audio.duration>0);
    audio.onerror=()=>finish(false);
    check.timeout=setTimeout(()=>finish(false),30000);
    setStatus('녹음 음원에 연결할 수 있는지 확인하고 있어요.');
    try{audio.src=track.url;audio.load();}catch(_){finish(false);}
  }
  const timerText = s => {
    const left = Math.max(0,Math.ceil((s.end-Date.now())/1000));
    return Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
  };
  function get(r, rows) {
    if (attempts.has(r.hash)) return attempts.get(r.hash);
    const next=stored(revisedKey(r));
    const revised=plausibleAttempt(next)&&next.contentRevision===READING_REVISION;
    const st=revised?next:stored(KEY+r.hash);
    if (plausibleAttempt(st) && st.i<rows.length) {
      attempts.set(r.hash,st);return st;
    }
    return null;
  }
  function save(r,st) {
    attempts.set(r.hash,st);
    try { window.sessionStorage.setItem(st.contentRevision===READING_REVISION?revisedKey(r):KEY+r.hash,JSON.stringify(st)); } catch (_) {}
  }
  const score = (rows,st) => rows.reduce((acc,g,gi)=>acc+g.items.filter((q,qi)=>st.answers[gi+':'+qi]===q.answer).length,0);
  function header(title,text) {
    return '<header class="learning-heading"><h1 id="de-title" tabindex="-1">'+h(title)+'</h1><p>'+h(text)+'</p></header>';
  }
  function levelLinks(level,hrefFor) {
    return '<nav class="level-filter exam-filter de-filter" aria-label="연습 급수">'+LEVELS.map(i=>'<a class="level-chip" aria-current="'+(i===level?'page':'false')+'" href="'+hrefFor(i)+'">'+i.toUpperCase()+'</a>').join('')+'</nav>';
  }
  function landing(level='a1') {
    return header('독일어 문제','A1~C2 · 듣기, 읽기, 쓰기, 말하기')
      +'<section class="mock-home" aria-labelledby="de-mock-title"><h2 id="de-mock-title">실전 모의고사</h2><p class="exam-note">급수별 '+MOCK_ROUNDS+'회 · 괴테 시험 형식을 참고한 비공식 문제예요.</p>'
      +'<div class="de-levels" aria-label="독일어 모의고사 급수">'+LEVELS.map(i=>'<a href="'+BASE+'/'+i+'"><strong>'+i.toUpperCase()+'</strong><span class="de-meta">'+MOCK_ROUNDS+'회 · 네 영역</span></a>').join('')+'</div></section>'
      +'<section class="de-practice-list" aria-labelledby="de-practice-title"><h2 id="de-practice-title" class="exam-section-title">파트별 연습</h2><p class="exam-note">'+(PRACTICE_READY?'연습 문제 '+PRACTICE_TOTAL+'세트예요. 원하는 급수와 영역만 골라 풀어요.':'연습 문제 '+PRACTICE_TOTAL+'회분을 준비 중이에요.')+'</p>'
      +levelLinks(level,i=>practiceHref(i))
      +'<div class="exam-parts">'+MODULES.map((m,i)=>'<section class="exam-card"><div class="exam-card-heading"><h3>Part '+(i+1)+' · '+LABEL[m]+'</h3></div><p class="exam-note">'+level.toUpperCase()+' · '+roundLimit(level,true)+'세트 · 총 '+(roundLimit(level,true)*COUNTS[level][i])+(objective(m)?'문항':'과제')+(PRACTICE_READY?'':' 예정')+'</p><div class="button-row">'+(PRACTICE_READY?'<a class="button-link primary" href="'+practiceHref(level,m)+'">'+LABEL[m]+' 세트 선택</a>':'<button type="button" disabled>준비 중</button>')+'</div></section>').join('')+'</div></section>'
      +'<p class="de-meta">객관식은 자동 채점하고, 쓰기·말하기는 모범 답안과 기준으로 직접 점검해요. 앱 점수를 공식 성적으로 환산하지 않아요.</p>'
      +'<p class="de-meta"><a href="'+FEEDBACK+'">쓰기·말하기 채점 및 내 결과</a></p>'
      +'<p class="de-meta"><a href="'+SOURCE+'" target="_blank" rel="noopener noreferrer">괴테 인스티투트 공식 연습 자료</a></p>';
  }
  function roundCards(r,b) {
    const practice=r.practice;
    return '<div class="mock-cards de-round-cards">'+b.rounds.map((set,i)=>{
      const rows=practice?practiceRows(r,set):null;
      if(rows && !rows.length)return '';
      const url=practice?practiceHref(r.level,r.module,i+1,r.teil):BASE+'/'+r.level+'/'+(i+1);
      const states=(practice?[r.module]:MODULES).map(m=>get({hash:practice?url:url+'/'+m},rows||set[m]));
      const done=states.filter(st=>st?.done).length;
      const status=done===states.length?'완료':states.some(Boolean)?'이어 풀기':'시작';
      const count=practice?' · '+(objective(r.module)?total(rows)+'문항':rows.length+'과제'):'';
      return '<a class="mock-card de-round-card" href="'+url+'"><strong class="mock-card-title">'+String(i+1).padStart(2,'0')+(practice?'세트':'회')+'</strong><span class="de-meta">'+h(set.title)+'</span><span class="mock-card-status">'+status+count+'</span></a>';
    }).join('')+'</div>';
  }
  function levelPage(r,b) {
    return '<a class="learning-back" href="'+BASE+'">‹ 독일어 문제</a><section class="mock-home">'
      +header(r.level.toUpperCase()+' 실전 모의고사','연습할 회차를 골라요.')
      +levelLinks(r.level,i=>BASE+'/'+i)+roundCards(r,b)+'</section>';
  }
  function practicePage(r,b) {
    const parts=practiceParts(r,b);
    const filter=parts.length?'<nav class="de-teil-filter" aria-label="세부 유형">'+[null,...parts].map(n=>'<a class="level-chip" aria-current="'+(r.teil===n?'page':'false')+'" href="'+practiceHref(r.level,r.module,null,n)+'">'+(n?'Teil '+n:'전체')+'</a>').join('')+'</nav>':'';
    const valid=!r.teil||parts.includes(r.teil);
    return '<a class="learning-back" href="'+practiceHref(r.level)+'">‹ 파트별 연습</a><section class="mock-home">'
      +header(r.level.toUpperCase()+' '+LABEL[r.module]+' 연습','세트 전체를 풀거나 Teil을 골라 세부 유형만 연습할 수 있어요.')
      +levelLinks(r.level,i=>practiceHref(i,r.module))+filter
      +(r.module==='read' && replacementTeil[r.level] && (!r.teil || r.teil===replacementTeil[r.level]) ? '<p class="exam-note">Teil '+replacementTeil[r.level]+'의 9~64세트 지문을 교체했어요. 이미 시작한 풀이는 기존 문항으로 이어지고, 새로 풀면 새 문항이 나와요.</p>' : '')
      +(valid?roundCards(r,b):'<p class="exam-note">이 급수에는 해당 Teil이 없어요. 위에서 제공되는 유형을 골라 주세요.</p>')+'</section>';
  }
  function overview(r,b,round) {
    return '<a class="learning-back" href="'+BASE+'/'+r.level+'">‹ 회차 목록</a>'
      +header(r.level.toUpperCase()+' 모의고사 '+r.n+'회',round.title)
      +'<div class="exam-parts" aria-label="시험 영역">'+MODULES.map((m,i)=>{
        const marker = get({...r,hash:href(r,m)},round[m]);
        const right = objective(m)?total(round[m])+'문항':round[m].length+'과제';
        const cta = marker?.done ? '결과 보기' : marker ? '이어 풀기' : LABEL[m]+' 시작';
        return '<section class="exam-card"><div class="exam-card-heading"><h3>Part '+(i+1)+' · '+LABEL[m]+'</h3></div><p class="exam-note">'+right+' · '+b.minutes[m]+'분</p><a class="button-link primary" href="'+href(r,m)+'">'+cta+'</a></section>';
      }).join('')+'</div><p class="exam-note">영역별로 시간 제한 모드 또는 연습 모드를 선택할 수 있어요. 앱 점수는 공식 평가와 별개예요.</p>'
      +(r.level==='c2'?'<p class="exam-note">C2 쓰기는 일반 주제로 연습해요. 연도별 지정 문학 과제와 말하기의 실제 시험관 대화는 포함하지 않아요.</p>':'');
  }
  function source(r,st,g,track) {
    if(r.module==='read') return '<section class="de-source-box reading-passage" tabindex="0" aria-label="읽기 지문">'+de(g.text)+'</section>';
    const running = playing?.hash===r.hash;
    if(st.done || st.graded?.[st.i]) return '<div class="de-source-box"><strong>스크립트</strong>'+de(g.text)
      +'<div class="de-controls">'+btn(running?'stop-audio':'review-audio',running?'재생 정지':'다시 듣기')+'</div></div>';
    const left = Math.max(0,g.plays-(st.plays[st.i]||0));
    return '<div class="de-source-box"><strong>듣기 자료</strong>'
      +'<div class="de-controls">'+btn(running?'stop-audio':'play',running?'재생 정지':'독일어 듣기', !running&&st.mode==='timed'&&!left?'disabled':'')
      +(st.mode==='practice'?btn('transcript',st.transcript?.[st.i]?'스크립트 숨기기':'스크립트 보기'): '')+'</div>'
      +(st.transcript?.[st.i]?de(g.text):'')
      +'<p class="de-meta">'+(st.mode==='timed'?'남은 재생 '+left+'회':(track?'녹음 음원을 우선 재생해요.':'기기의 독일어 음성으로 재생해요.')+' 스크립트는 연습 모드에서 열 수 있어요.')+'</p></div>';
  }
  function question(r,st,q,qi,number) {
    const prefix = st.i+':'+qi, chosen = st.answers[prefix], revealed=st.done||st.graded?.[st.i];
    const options = q.options.map((opt,i)=>{
      const choice = '<span class="learning-letter" aria-hidden="true">'+String.fromCharCode(65+i)+'</span><span lang="de">'+h(opt)+'</span>';
      return revealed
        ? '<li class="learning-option exam-choice '+(i===q.answer?'learning-answer-right':i===chosen?'learning-answer-wrong':'')+'">'+choice+(i===q.answer?' <strong>정답</strong>':i===chosen?' <strong>내 답</strong>':'')+'</li>'
        : '<label class="learning-option exam-choice"><input type="radio" data-de-choice="'+qi+'" name="de-q-'+qi+'" value="'+i+'"'+(i===chosen?' checked':'')+'>'+choice+'</label>';
    }).join('');
    return '<fieldset class="de-card"><legend lang="de">'+number+'. '+h(q.q)+'</legend>'
      +(revealed?'<ul class="learning-options">'+options+'</ul><p class="de-feedback '+(chosen===q.answer?'is-correct':chosen===undefined?'':'is-incorrect')+'"><strong>'+(chosen===q.answer?'정답':chosen===undefined?'미응답':'오답')+'</strong> · '+h(q.why)+'</p>'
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
           +'</div>'+(clip?'<audio controls preload="metadata" src="'+h(clip.url)+'" aria-label="내 독일어 녹음"></audio>':'')
           +'<p class="de-meta">채점에 직접 제출하기 전에는 녹음이 브라우저를 벗어나지 않아요. 새로고침하면 사라져요. 혼자 말하기 연습은 상대와 주고받는 공식 시험과 달라요.</p>')
      +((st.done || st.shown?.[st.i])
        ? '<div class="de-feedback"><h3>모범 답안</h3>'+de(t.sample)+'<h3>채점 기준으로 확인하기</h3><ul>'+t.criteria.map(c=>'<li>'+h(c)+'</li>').join('')+'</ul></div>'
        : st.mode==='practice'?btn('sample','모범 답안과 채점 기준 보기'):'')
      +(st.done && (r.module==='write'?st.drafts[st.i]?.trim():clip)
        ? (canSubmitForReview(r) ? '<div class="de-controls">'+btn('send-for-review','이 답안 채점 제출')+'</div>' : '<p class="de-meta">이 신규 과제는 모범 답안과 기준으로 직접 점검할 수 있어요. 온라인 채점 제출은 기존 회차만 지원해요.</p>'):'');
  }
  function modulePage(r,b,round) {
    const rows=practiceRows(r,round), st=get(r,rows), minutes=b.minutes[r.module], obj=objective(r.module);
    prepareRecordings(r,round);
    const track=hostedTrack(r,rows);
    const title=r.level.toUpperCase()+' '+r.n+(r.practice?'세트':'회')+' · '+LABEL[r.module]+(r.teil?' · Teil '+r.teil:'');
    const back='<a class="learning-back" href="'+(r.practice?practiceHref(r.level,r.module,null,r.teil):href(r))+'">‹ '+(r.practice?'연습 세트':'영역 선택')+'</a>'
      +(st&&readingRevision(r)==='v2'?'<p class="exam-note">기존 문항으로 이어 풀고 있어요. 완료 후 새로 풀면 교체된 지문이 나와요.</p>':'');
    if(!rows.length)return back+header(title,'이 세트에는 해당 Teil이 없어요. 다른 세트나 전체 유형으로 돌아가 주세요.');
    if(!st) {
      const noVoice = r.module==='listen' && !track && !speechAvailable();
      return back+header(title,r.practice?'시간 제한 없이 파트별로 연습해요.':'공식 형식을 참고한 연습이에요.')
      +'<div class="exam-card"><p class="exam-note">'+(obj?total(rows)+'문항':rows.length+'과제')+(r.practice?'':' · '+minutes+'분')+'</p>'
      +'<div class="de-controls">'+(r.practice?btn('practice','연습 시작','class="primary full"'):btn('timed',minutes+'분 모드','class="primary"'+(noVoice?' disabled':''))+btn('practice','시간 제한 없이 연습'))+'</div>'
      +(r.module==='listen'?'<p class="exam-note">'+(noVoice?'기기에서 독일어 음성을 찾지 못했어요. 독일어 음성을 설치하거나 대본으로 연습할 수 있어요.':track?'이 회차는 녹음 음원을 사용해요. 기기에 독일어 음성이 없어도 들을 수 있어요.':'시작 전에 독일어 음성이 들리는지 확인할 수 있어요.')+'</p>'+btn('voice-test',track?'녹음 음원 연결 확인':'독일어 음성 확인',noVoice?'disabled':''):'')
      +'<p class="exam-note" role="status">'+h(status)+'</p></div>';
    }
    if(st.end && !st.done && st.end<=Date.now()){stopAudio();stopRecord(true);st.done=true;st.expired=true;save(r,st);}
    const row=rows[st.i], number = obj?total(rows.slice(0,st.i)):0, unit=obj?'묶음':'과제', last=st.i===rows.length-1;
    const graded=st.graded?.[st.i], allChosen=obj&&row.items.every((_,i)=>Number.isInteger(st.answers[st.i+':'+i]));
    if(r.practice && st.done && !st.review){
      return back+header('연습 결과',title)
        +'<section class="exam-card">'+(obj?'<p class="learning-result-score"><strong>'+score(rows,st)+'</strong> / '+total(rows)+' 정답</p>':'<p>모범 답안과 채점 기준으로 직접 점검할 수 있어요.</p>')
        +'<div class="de-controls">'+btn('review',obj?'답과 해설 보기':'모범 답안 보기','class="primary"')+btn('reset','새로 풀기')+'</div></section>';
    }
    const action=r.practice&&!st.done&&obj
      ? (!graded?btn('grade','채점','class="primary full"'+(!allChosen?' disabled':'')):btn(last?'finish':'next',last?'결과 보기':'다음 '+unit,'class="secondary full"'))
      : (!st.done&&r.practice&&!obj&&!last?btn('next','다음 '+unit,'class="primary full"'):!st.done?btn('finish',obj?'제출하고 채점':'완료하고 답안 보기','class="primary full"'):'');
    return back+header(title,st.done?(st.expired?'시간 종료 · 결과와 해설':'학습 결과'):(r.practice?'파트별 연습':'실전 모의고사'))
      +'<div class="session-top"><span class="pill">'+LABEL[r.module]+'</span><p>'+(st.i+1)+' / '+rows.length+' '+unit+'</p></div><progress class="de-progress" value="'+(st.done?rows.length:st.i+1)+'" max="'+rows.length+'" aria-label="문제 풀이 진행"></progress>'
      +(st.done && obj && !r.practice?'<p class="learning-result-score"><strong>'+score(rows,st)+'</strong> / '+total(rows)+' 정답</p>':'')
      +(st.done && !obj?'<p class="exam-note">자동 채점 없이 모범 답안과 기준으로 직접 점검해요.</p>':'')
      +(st.end && !st.done?'<p id="de-clock" class="de-clock" aria-label="남은 시간">'+timerText(st)+'</p>':'')
      +'<section class="exam-question de-work-card"><h2 lang="de">'+h(row.title)+'</h2>'
      +(obj ? (r.module==='read'?'<div class="exam-reading">':'') + source(r,st,row,track)
        +(r.module==='read'?'<section class="reading-questions" aria-label="문항">':'')
        +row.items.map((q,qi)=>question(r,st,q,qi,number+qi+1)).join('')
        +(r.module==='read'?'</section></div>':'') : renderTask(r,st,row))
      +(r.practice&&graded&&!st.done?'<p class="exam-note" id="de-grade-feedback" tabindex="-1">이 묶음 '+row.items.filter((q,i)=>st.answers[st.i+':'+i]===q.answer).length+' / '+row.items.length+' 정답</p>':'')
      +'<p class="exam-note" role="status">'+h(status)+'</p></section>'
      +'<div class="de-jump">'+btn('prev','이전 '+unit,st.i===0?'disabled':'')+(!r.practice||st.done?btn('next','다음 '+unit,last?'disabled':''):'')+'</div>'
      +action+(r.practice&&obj&&!st.done&&!graded?'<p class="exam-note">이 묶음의 답을 모두 고르면 채점할 수 있어요.</p>':'')
      +(st.done?'<div class="de-controls">'+(r.practice?btn('result','결과로 돌아가기'):btn('reset','새로 풀기'))+'</div>':'');
  }
  let grading, gradeLoad, gradeHash;
  const gradingRoute=hash=>[FEEDBACK,FEEDBACK+'/submit',FEEDBACK+'/inbox',FEEDBACK+'/inbox/speak',FEEDBACK+'/inbox/legacy'].includes(hash);
  async function loadGrading() {
    if(grading)return grading;
    if(!gradeLoad)gradeLoad=import('./german-grading.js').then(api=>{
      grading=api; grading.mount(host,refresh);
      return grading;
    }).catch(error=>{gradeLoad=null;throw error;});
    return gradeLoad;
  }
  function frame(body) {
    return '<div class="learning-workspace de-exam" data-learning-bank="german">'+(window.LearningUI?.nav('german')||'')+'<section class="learning-panel" aria-label="독일어 문제">'+body+'</section></div>';
  }
  function render(hash) {
    if(gradingRoute(hash)){
      if(gradeHash!==hash){
        gradeHash=hash;
        queueMicrotask(()=>void loadGrading().then(api=>{
          if(gradeHash===hash&&location.hash===hash)api.enter();
        }).catch(()=>{if(gradeHash===hash)host?.querySelector('#de-review-load')?.replaceChildren('채점 화면을 열 수 없어요. 연결을 확인하고 새로고침해 주세요.');}));
      }
      return frame(grading?grading.render(hash):'<p id="de-review-load" role="status">채점 화면을 불러오고 있어요.</p>');
    }
    const r=route(hash);
    let body;
    if(!r) body=header('문제를 찾을 수 없어요','급수와 회차를 다시 선택해 주세요.')+'<a href="'+BASE+'">독일어 문제로</a>';
    else if(!r.level || (r.practice&&!r.module)) body=landing(r.level);
    else if(r.practice&&!PRACTICE_READY) body=landing(r.level);
    else {
      const bank=load(r);
      if(bank.state==='loading') body='<p role="status">독일어 문제를 불러오고 있어요.</p>';
      else if(bank.state==='error') body=header('문제를 열지 못했어요','연결을 확인한 뒤 다시 시도해 주세요.')+btn('retry','다시 시도')+' <a href="'+BASE+'">독일어 문제로</a>';
      else if(!r.n) body=(r.practice?practicePage(r,bank.data):levelPage(r,bank.data))
        +(bank.legacy?'<p class="exam-note">저장된 기존 회차를 보여드리고 있어요. 새 회차는 연결 후 다시 불러올 수 있어요.</p>'+btn('retry','새 회차 불러오기'):'');
      else if(r.n>bank.data.rounds.length) body=header('새 회차를 불러오지 못했어요','연결을 확인한 뒤 다시 시도해 주세요.')+btn('retry','다시 시도');
      else {
        const round=bank.data.rounds[r.n-1];
        body=r.module?modulePage(r,bank.data,round):overview(r,bank.data,round);
      }
    }
    return frame(body);
  }
  function redraw(target) {
    if (!visible() || !host) return;
    refresh?.();
    if (target==='de-grade-feedback') { document.getElementById(target)?.focus(); }
    else if (target) { document.getElementById(target)?.focus({preventScroll:true}); window.scrollTo(0,0); }
  }
  function setStatus(message,draw=true) { status=message; if(draw) redraw(); }
  function stopAudio({interrupted=false}={}) {
    if(!playing) return false;
    const current=playing;playing=null;clearTimeout(current.watchdog);
    if(interrupted&&current.started&&current.attempt){
      const st=current.attempt;st.plays[current.group]=Math.max(0,(st.plays[current.group]||0)-1);
      save({hash:current.hash},st);
    }
    if(current.hosted)current.cancel?.();
    else window.speechSynthesis?.cancel();
    return true;
  }
  function playGroup(c,review=false) {
    const {r,rows,st}=c, idx=st.i, track=hostedTrack(r,rows), attempt=review?null:st;
    if(!track)return speech(rows[idx].text,r,attempt);
    stopAudio();
    const current={hash:r.hash,group:idx,started:false,attempt,hosted:true,cancel:null};
    playing=current;setStatus('녹음 음원을 불러오고 있어요.');
    const active=()=>playing===current&&location.hash===r.hash;
    function failed() {
      if(!active())return;
      stopAudio({interrupted:true});
      if(speechAvailable())speech(rows[idx].text,r,attempt,true);
      else setStatus('녹음 음원을 재생하지 못했고 기기 독일어 음성도 없어요. 연결을 확인한 뒤 다시 눌러 주세요. 재생 횟수는 차감되지 않았어요.');
    }
    try {
      const cancel=window.PilotListening.play(track.hits?.[idx].track || track,track.hits?.[idx].cue || track.cues[idx],{
        onStart:()=>{
          if(!active()||current.started)return;
          current.started=true;
          if(attempt){attempt.plays[idx]=(attempt.plays[idx]||0)+1;save(r,attempt);}
          setStatus('녹음 음원을 재생하고 있어요.');
        },
        onEnd:()=>{if(active()){playing=null;setStatus('재생이 끝났어요.');}},
        onError:failed
      });
      if(active())current.cancel=cancel;
      else cancel?.();
    }catch(_){failed();}
  }
  function speech(text,r,st,fallback=false) {
    const synth=window.speechSynthesis, voice=germanVoice();
    if(!voice||!window.SpeechSynthesisUtterance){setStatus('기기에 독일어 음성이 없어요. 기기의 텍스트 음성 변환 설정에서 독일어를 내려받거나, 연습 모드에서 스크립트를 확인해 주세요.');return;}
    stopAudio();
    const segmenter = typeof Intl.Segmenter==='function'?new Intl.Segmenter('de',{granularity:'sentence'}):null;
    const chunks=text.trim().split(/\n+/).flatMap(p=>segmenter?Array.from(segmenter.segment(p),x=>x.segment):[p])
      .flatMap(p=>p.length>230?(p.match(/.{1,215}(?:\s+|$)|\S+/gu)||[p]):[p]).map(x=>x.trim()).filter(Boolean);
    const current={hash:r.hash,index:0,started:false,attempt:st,group:st?.i};playing=current;setStatus(fallback?'녹음 음원 대신 기기의 독일어 음성으로 재생해요.':'독일어 음성을 재생하고 있어요.');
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
      try{mr=new window.MediaRecorder(stream,{audioBitsPerSecond:24000});}catch(err){stream.getTracks().forEach(t=>t.stop());throw err;}
      const active={key,mr,stream,keep:false,parts:[]};recorder=active;
      mr.ondataavailable=e=>{if(e.data?.size)active.parts.push(e.data);};
      mr.onstop=()=>{
        if(!active.keep||!active.parts.length)return;
        if(recordings.has(key))URL.revokeObjectURL(recordings.get(key).url);
        if(recordings.size>=6&&!recordings.has(key)){const first=recordings.keys().next().value;URL.revokeObjectURL(recordings.get(first).url);recordings.delete(first);}
        const blob=new Blob(active.parts,{type:mr.mimeType});
        recordings.set(key,{blob,url:URL.createObjectURL(blob)});
        if(location.hash===r.hash)setStatus('녹음을 다시 들을 수 있어요.');
      };
      mr.onerror=()=>{if(recorder===active){stopRecord(false);setStatus('녹음을 완료하지 못했어요.');}};
      try{mr.start();}catch(err){stopRecord(false);throw err;}
      recordTimer=setTimeout(()=>{if(recorder===active)stopRecord(true);},480000);
      setStatus('녹음 중이에요. 최대 8분까지 저장돼요.');
    } catch (_) { if(my===micToken)setStatus('마이크를 열지 못했어요. 기기 권한을 확인해 주세요.'); }
  }
  function context() {
    const r=visible(), bank=r&&banks.get(bankKey(r));
    if(!r?.n||!r.module||bank?.state!=='ready')return null;
    const round=bank.data.rounds[r.n-1];
    if(!round)return null;
    const rows=practiceRows(r,round);
    if(!rows.length)return null;
    return {r,rows,b:bank.data,revision:bank.contentRevision,st:get(r,rows)};
  }
  function click(event) {
    const button=event.target.closest('button[data-de-action]'), r=visible();
    if(!button||!r||button.disabled)return;
    const action=button.dataset.deAction;
    if(action==='retry'){
      const key=bankKey(r);
      if(readingRevision(r)===READING_REVISION)retryRevisions.add(key);
      banks.delete(key);redraw();return;
    }
    const c=context();if(!c)return;
    const {rows,b,st}=c;
    if(action==='voice-test' && !st && r.module==='listen'){
      const track=hostedTrack(r,rows);
      if(track)checkHosted(track,r);
      else speech('Guten Tag. Sie hören jetzt die deutsche Stimme.',r,null);
      return;
    }
    if(!st&&['timed','practice'].includes(action)){
      if(action==='timed'&&r.practice)return;
      function begin() {
        cancelAudioCheck();stopAudio();status='';
        save(r,{contentRevision:c.revision||undefined,mode:action,end:action==='timed'?Date.now()+b.minutes[r.module]*60000:null,done:false,i:0,answers:{},plays:{},drafts:{},shown:{},transcript:{}});
        redraw('de-title');
      }
      if(action==='timed'&&r.module==='listen'&&!speechAvailable()){
        const track=hostedTrack(r,rows);
        if(track)checkHosted(track,r,begin);
        else setStatus('독일어 음성을 먼저 준비해 주세요.');
      } else begin();
      return;
    }
    if(!st)return;
    if(st.end&&!st.done&&st.end<=Date.now()){finish(c,true);return;}
    if(['prev','next'].includes(action)){
      stopAudio();stopRecord(true);st.i=Math.max(0,Math.min(rows.length-1,st.i+(action==='next'?1:-1)));
      status='';save(r,st);redraw('de-title');return;
    }
    if(action==='reset'&&st.done){stopAudio();stopRecord(false);attempts.delete(r.hash);try{sessionStorage.removeItem(KEY+r.hash);if(revisedRoute(r))sessionStorage.removeItem(revisedKey(r));}catch(_){};for(const [key,url] of recordings){if(key.startsWith(r.hash+':')){URL.revokeObjectURL(url.url);recordings.delete(key);}}status='';redraw('de-title');return;}
    if(action==='review-audio'&&r.module==='listen'&&(st.done||st.graded?.[st.i])){playGroup(c,true);return;}
    if(action==='stop-audio'){stopAudio();setStatus('재생을 멈췄어요.');return;}
    if(st.done){
      if(action==='send-for-review'&&!objective(r.module)&&canSubmitForReview(r)){
        const round=b.rounds[r.n-1], taskIndex=round[r.module].indexOf(rows[st.i]);
        const text=r.module==='write'?st.drafts[st.i]:null, clip=r.module==='speak'?recordings.get(clipKey(r,st))?.blob:null;
        if(taskIndex<0||(!text?.trim()&&!clip))return;
        const draft={mode:r.practice?'practice':'mock',level:r.level,round:r.n,module:r.module,taskIndex,text,clip,returnPath:r.hash};
        button.disabled=true;
        void loadGrading().then(api=>{
          if(location.hash!==r.hash)return;
          api.setDraft(draft);location.hash=FEEDBACK+'/submit';
        }).catch(()=>setStatus('채점 화면을 불러오지 못했어요. 다시 시도해 주세요.'));
      }
      if(r.practice && ['review','result'].includes(action)){
        st.review=action==='review';if(st.review)st.i=0;save(r,st);redraw('de-title');
      }
      return;
    }
    if(action==='grade'&&r.practice&&objective(r.module)&&!st.graded?.[st.i]&&rows[st.i].items.every((_,i)=>Number.isInteger(st.answers[st.i+':'+i]))){
      stopAudio();(st.graded||={})[st.i]=true;save(r,st);
      window.AppSounds?.answer(rows[st.i].items.every((q,i)=>st.answers[st.i+':'+i]===q.answer));
      redraw('de-grade-feedback');return;
    }
    if(action==='finish'){finish(c,false);return;}
    if(action==='play'&&r.module==='listen'&&(st.mode!=='timed'||(st.plays[st.i]||0)<rows[st.i].plays)){playGroup(c);return;}
    if(action==='record'&&r.module==='speak'){void record(r,st);return;}
    if(action==='stop-record'&&r.module==='speak'){stopRecord(true);setStatus('녹음을 저장하고 있어요.');return;}
    if(action==='sample'&&st.mode==='practice'){st.shown[st.i]=true;save(r,st);redraw();return;}
    if(action==='transcript'&&st.mode==='practice'){st.transcript[st.i]=!st.transcript[st.i];save(r,st);redraw();}
  }
  function finish(c,expired) {
    stopAudio();stopRecord(true);status='';c.st.done=true;c.st.expired=expired;save(c.r,c.st);if(!expired)window.AppSounds?.complete();redraw('de-title');
  }
  function change(event) {
    const c=context(), e=event.target;
    if(!c?.st||c.st.done)return;
    if(c.st.end&&c.st.end<=Date.now()){finish(c,true);return;}
    if(e.id==='de-draft'&&c.r.module==='write')c.st.drafts[c.st.i]=e.value.slice(0,12000);
    else if(e.matches('input[data-de-choice]')&&objective(c.r.module)&&!c.st.graded?.[c.st.i]){
      const index=Number(e.dataset.deChoice), q=c.rows[c.st.i].items[index], answer=Number(e.value);
      if(!q||!Number.isInteger(answer)||answer<0||answer>=q.options.length)return;
      c.st.answers[c.st.i+':'+index]=answer;
      const grade=c.r.practice&&host?.querySelector('[data-de-action="grade"]');
      if(grade)grade.disabled=!c.rows[c.st.i].items.every((_,i)=>Number.isInteger(c.st.answers[c.st.i+':'+i]));
    } else return;
    save(c.r,c.st);
  }
  function leave() {cancelAudioCheck();stopAudio({interrupted:true});stopRecord(false);status='';gradeHash=null;grading?.leave();}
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
        if(audioCheck){cancelAudioCheck();status='음원 연결 확인을 중단했어요.';}
        if(stopAudio({interrupted:true}))status='화면을 벗어나 음성을 멈췄어요. 같은 자료를 처음부터 다시 들을 수 있어요.';
        stopRecord(true);
      } else redraw();
    });
  }
  window.GermanExam=Object.freeze({isRoute,render,mount,leave,validate,route});
})();
