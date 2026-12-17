/* Private, opt-in practice review; no API secret, public upload, or automatic score. */
import {gradingAccess} from './cloud-sync.js';

const BASE='#/exam/german/feedback', COL='deGradingSubmissions', MAX_AUDIO=716800;
const DAY=86400000, KST=32400000;
const kstDay=(now=Date.now())=>Math.floor((now+KST)/DAY)*DAY-KST;
const kmatch=n=>Number.isInteger(n)&&n>=4&&n<=20?n:3;
const ia=(hash=location.hash)=>[BASE+'/inbox',BASE+'/inbox/speak',BASE+'/inbox/legacy'].includes(hash);
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const label={write:'쓰기', speak:'말하기'};
const MIME=new Set(['audio/webm','audio/ogg','audio/mp4','audio/wav']);
const allowedId=x=>typeof x==='string' && /^[0-9a-f-]{36}$/.test(x);
const rubrics={task:'과제 충족',coherence:'구성·전달',language:'어휘·문법',pronunciation:'발음·억양'};
const opts='<option value="">선택</option><option value="0">0 · 보완 필요</option><option value="1">1 · 부분 충족</option><option value="2">2 · 충족</option>';
const btn=(op,t,attr='')=>'<button type="button" data-de-review="'+op+'" '+attr+'>'+h(t)+'</button>';
let api, db, current, mounted, refresh, waiting, notice='', enabled=null, role=false, invited=false, googleOpen=false, used=0, daily=3;
let draft, rows=[], cursor, next, active, audioURL=null, generation=0, reloadPending=false;
const canonical=new Map();
const route=hash=>hash===BASE || hash===BASE+'/submit' || ia(hash);
const mine=()=>location.hash===BASE;
const ref=id=>api.fs.doc(db,COL,id);
const body=id=>api.fs.doc(db,COL,id,'answer','body');
const dailyDoc=(u,day)=>api.fs.doc(db,'deGradingDailyUsers',u,'days',String(day));
const googleUser=()=>!!current?.providerData?.some(p=>p.providerId==='google.com');
const maySubmit=()=>googleOpen?googleUser():invited;
function wipeAudio(){if(audioURL){URL.revokeObjectURL(audioURL);audioURL=null;}}
function purge() {rows=[];cursor=next=undefined;active=null;wipeAudio();role=false;invited=false;used=0;daily=3;}
const paint=()=>{if(route(location.hash))refresh?.();};
function say(s){notice=s;paint();}
function abortOnAccount(uid){if(api.auth.currentUser?.uid!==uid)throw Error('account-changed');}
function fail(e){
  const code=e?.code||e?.message;
  if(code==='account-changed')return '계정이 바뀌었어요. 원하는 계정으로 다시 로그인해 주세요.';
  if(code?.startsWith('auth/popup'))return 'Google 로그인 창을 다시 열어 주세요.';
  if(code==='permission-denied')return '접근할 수 없어요. 채점 기능이 아직 열리지 않았거나 권한이 없어요.';
  if(code==='missing-answer')return '제출할 답안이나 녹음을 먼저 준비해 주세요.';
  if(code==='invalid-audio')return '녹음은 최대 700 KiB예요. 녹음이 너무 크면 더 짧게 다시 녹음해 주세요.';
  if(code==='daily-limit')return '오늘의 제출 한도를 다 썼어요. 한국시간 자정부터 다시 제출할 수 있어요.';
  if(code==='queue-limit')return '접수하지 못했어요. 전체 접수 한도에 도달했거나 접수가 잠시 닫혔을 수 있어요. 작성한 답안은 이 기기에 남아 있어요.';
  if(code==='day-changed')return '한국시간으로 날짜가 바뀌었어요. 다시 제출해 주세요.';
  if(code==='disabled')return '비공개 채점함이 아직 열리지 않았어요.';
  if(code==='bad-result')return '항목별 평가와 피드백을 입력해 주세요.';
  return '요청을 완료하지 못했어요. 연결을 확인하고 다시 시도해 주세요.';
}
async function connect() {
  if(api)return;
  api=await gradingAccess();
  db=api.fs.getFirestore(api.app);
  current=api.auth.currentUser;
  api.watch(u=>{
    const before=current?.uid;
    current=u;
    if(before===u?.uid)return;
    generation++;purge();
    // A guest may sign in to submit the local draft, but an existing account's
    // in-flight draft must never carry over to a different account.
    if(before)draft=null;
    notice='';
    if(route(location.hash)&&!waiting)void work(inspect);
  });
}
async function inspect(){
  await connect();
  const {fs}=api;
  const g=generation,u=current?.uid;
  const data=await fs.getDoc(fs.doc(db,'deGradingControl','config'));
  if(g!==generation)return;
  enabled=data.data()?.enabled===true;
  googleOpen=data.data()?.googleOpen===true;
  role=false;
  if(current?.emailVerified&&u){
    const submitting=location.hash===BASE+'/submit', day=kstDay();
    const [marker,member,count,override]=await Promise.all([
      fs.getDoc(fs.doc(db,'deGradingReviewers',u)),
      submitting&&!googleOpen?fs.getDoc(fs.doc(db,'deGradingMembers',u)):null,
      submitting?fs.getDoc(dailyDoc(u,day)):null,
      submitting?fs.getDoc(fs.doc(db,'deGradingLimits',u)):null
    ]);
    if(g!==generation)return;
    role=marker.data()?.active===true;
    invited=member?.data()?.active===true;
    used=count?.data()?.count||0;daily=kmatch(override?.data()?.daily);
    if(ia()&&!role)return;
    if(location.hash!==BASE+'/submit')await listing(false);
  }
}
async function listing(more){
  if(!current?.emailVerified || (!mine()&&!role))return;
  const {fs}=api,u=current.uid,g=generation,target=location.hash;
  if(target!==BASE&&!ia(target))return;
  active=null;wipeAudio();
  const legacy=target===BASE+'/inbox/legacy';
  const filters=mine()?[fs.where('uid','==',u),fs.orderBy(fs.documentId()),fs.limit(25)]
    :legacy?[fs.where('status','==','pending'),fs.orderBy(fs.documentId()),fs.limit(25)]
    :[fs.orderBy(target.endsWith('/speak')?'pendingSpeakAt':'pendingWriteAt'),fs.limit(25)];
  if(more&&next)filters.push(fs.startAfter(next));
  const docs=await fs.getDocs(fs.query(fs.collection(db,COL),...filters));
  if(g!==generation||location.hash!==target)return;
  if(more)cursor=next;else cursor=null;
  next=docs.size===25?docs.docs.at(-1):null;
  rows=docs.docs.map(d=>({id:d.id,...d.data()})).filter(d=>!legacy||d.schema===1);
}
async function work(fn){
  if(waiting)return;
  waiting=true;notice='';paint();
  try {await fn();}
  catch(e){notice=fail(e);if(!api)enabled=null;}
  finally {waiting=false;paint();if(reloadPending){reloadPending=false;if(route(location.hash))void work(inspect);}}
}
export function enter() {
  purge();enabled=null;notice='';generation++;
  if(waiting)reloadPending=true;else void work(inspect);
}
export function leave(){generation++;purge();if(location.hash!==BASE+'/submit')draft=null;}
export function setDraft(value){
  draft={...value,id:crypto.randomUUID()};
}
async function submit(consent){
  if(!draft||!consent||!current?.emailVerified)throw Error('missing-answer');
  if(!enabled)throw Error('disabled');
  if(!maySubmit())throw Error('permission-denied');
  const {fs}=api,u=current.uid,d=draft;
  const data={uid:u,mode:d.mode,level:d.level,round:d.round,module:d.module,taskIndex:d.taskIndex,status:'pending',schema:2,consent:1,createdAt:fs.serverTimestamp(),[d.module==='write'?'pendingWriteAt':'pendingSpeakAt']:fs.serverTimestamp()};
  let answer;
  if(d.module==='write'){
    if(!d.text?.trim())throw Error('missing-answer');
    answer={text:d.text.trim()};
  } else {
    if(!d.clip)throw Error('missing-answer');
    const mime=d.clip.type.split(';')[0];
    if(!MIME.has(mime)||d.clip.size>MAX_AUDIO||!d.clip.size)throw Error('invalid-audio');
    answer={mime,audio:fs.Bytes.fromUint8Array(new Uint8Array(await d.clip.arrayBuffer()))};
  }
  abortOnAccount(u);
  if(location.hash!==BASE+'/submit'||draft!==d)return;
  const day=kstDay();
  const dailyRef=dailyDoc(u,day), overrideRef=fs.doc(db,'deGradingLimits',u);
  const [own,limitDoc]=await Promise.all([fs.getDoc(dailyRef),fs.getDoc(overrideRef)]);
  daily=kmatch(limitDoc.data()?.daily);used=own.data()?.count||0;
  abortOnAccount(u);
  if(location.hash!==BASE+'/submit'||draft!==d)return;
  if(day!==kstDay())throw Error('day-changed');
  const known=used>=daily?await fs.getDoc(ref(d.id)).catch(()=>null):null;
  if(used>=daily&&known?.data()?.uid!==u)throw Error('daily-limit');
  if(!known?.exists()){
    const dayFields={day:fs.Timestamp.fromMillis(day),count:fs.increment(1),lastAt:fs.serverTimestamp(),lastId:d.id};
    const batch=fs.writeBatch(db);
    batch.set(ref(d.id),data);batch.set(body(d.id),answer);
    batch.set(dailyRef,dayFields,{merge:true});
    batch.set(fs.doc(db,'deGradingDaily',String(day)),{...dayFields,speak:fs.increment(d.module==='speak'?1:0)},{merge:true});
    try {await batch.commit();}
    catch(e){
      abortOnAccount(u);
      const prior=await fs.getDoc(ref(d.id)).catch(()=>null);
      if(prior?.data()?.uid!==u){
        if(e?.code==='permission-denied'){
          if(day!==kstDay())throw Error('day-changed');
          const latest=await fs.getDoc(dailyRef).catch(()=>null);
          used=latest?.data()?.count??used;
          if(used>=daily)throw Error('daily-limit');
          throw Error('queue-limit');
        }
        throw e;
      }
    }
  }
  abortOnAccount(u);
  if(location.hash!==BASE+'/submit'||draft!==d)return;
  draft=null;location.hash=BASE;
}
async function promptFor(d){
  const urn=d.mode+':'+d.level;
  if(!canonical.has(urn)){
    const bank=await fetch('./questions/german-'+(d.mode==='practice'?'practice':'exam')+'/v1/'+d.level+'.json');
    if(!bank.ok)throw Error('bank-unavailable');
    const x=await bank.json();
    if(!window.GermanExam.validate(x,d.level,d.mode==='practice',true))throw Error('bad-bank');
    canonical.set(urn,x);
  }
  const task=canonical.get(urn).rounds[d.round-1]?.[d.module]?.[d.taskIndex];
  if(!task)throw Error('bad-task');
  return task;
}
async function openAnswer(id){
  if(!role||!ia()||!allowedId(id))return;
  const {fs}=api,u=current.uid,g=generation;
  const row=rows.find(r=>r.id===id);
  if(!row||row.status!=='pending')return;
  active=null;wipeAudio();
  const [a,task]=await Promise.all([fs.getDoc(body(id)),promptFor(row)]);
  abortOnAccount(u);
  if(g!==generation||!ia()||!role)return;
  const raw=a.data();
  if(!raw)throw Error('missing-answer');
  if(row.module==='speak'){
    if(!MIME.has(raw.mime)||!raw.audio)throw Error('invalid-audio');
    audioURL=URL.createObjectURL(new Blob([raw.audio.toUint8Array()],{type:raw.mime}));
  }
  active={row,task,text:row.module==='write'?raw.text:null};
}
const description=r=>r.level.toUpperCase()+' · '+(r.mode==='mock'?'모의고사 ':'파트별 연습 ')+r.round+(r.mode==='mock'?'회':'세트')+' · '+label[r.module]+' '+(r.taskIndex+1)+'번';
function showSubmit(){
  if(!draft)return '<p>모의고사나 연습의 쓰기·말하기 화면으로 돌아가 답안을 선택해 주세요.</p>';
  if(!enabled)return '<p>비공개 채점 준비 중이에요. 지금은 답안이나 녹음이 전송되지 않아요.</p>';
  if(!maySubmit())return googleOpen?'<p>이 기능은 이메일이 확인된 Google 로그인 계정으로 제출할 수 있어요.</p>':'<p>관리자가 초대한 계정만 제출할 수 있어요. 이 계정은 아직 제출 권한이 없어요.</p>';
  return '<section class="exam-card"><h2>'+h(description(draft))+'</h2><p>제출한 답안은 본인과 초대된 채점 담당자만 볼 수 있어요. 채점에 비서도치의 AI 피드백이 사용될 수 있어요. 이름·연락처 등 불필요한 개인정보는 답안에서 빼 주세요. 제출함에서 삭제할 수 있어요.</p>'
    +'<p>오늘 '+used+' / '+daily+'건 사용(쓰기·말하기 합산). 한국시간 자정에 초기화해요.</p>'
    +'<p>공식 시험 점수가 아닌 연습 피드백이에요.'+(draft.module==='speak'?' 현재 녹음 '+(draft.clip?Math.ceil(draft.clip.size/1024)+' KiB':'없음')+' / 제한 700 KiB. 용량이 크면 돌아가서 더 짧게 녹음해 주세요.':'')+'</p>'
    +'<label><input type="checkbox" id="de-review-consent"> 채점을 위한 답안'+(draft.module==='speak'?' 녹음':'')+' 전송에 동의합니다.</label>'
    +'<div class="de-controls">'+btn('submit','비공개로 제출','class="primary" disabled'+(draft.module==='speak'&&(!draft.clip||draft.clip.size>MAX_AUDIO)?' data-quota-block="1"':''))+'</div></section>';
}
function resultView(r){
  if(r.status!=='graded'||!r.result)return '<p>채점 대기 중</p>';
  return '<p>채점 완료 · 연습 피드백</p><ul>'+Object.entries(rubrics).map(([k,t])=>r.result[k]!=null?'<li>'+h(t)+' '+h(r.result[k])+'/2</li>':'').join('')+'</ul>'
    +(r.module==='speak'&&r.result.pronunciation==null?'<p>발음·억양은 평가하지 않았어요.</p>':'')
    +'<p class="de-source">'+h(r.result.feedback)+'</p>';
}
function list(inbox){
  if(!rows.length)return '<p>'+(inbox?'대기 중인 제출이 없어요.':'아직 제출한 답안이 없어요.')+'</p>';
  return '<div class="stack">'+rows.map(r=>'<article class="exam-card"><h2>'+h(description(r))+'</h2>'
    +'<p class="de-meta">'+h(r.createdAt?.toDate?.().toLocaleString('ko-KR')??'')+'</p>'
    +(inbox?btn('open','답안 열기','data-id="'+h(r.id)+'"'):resultView(r)+'<details><summary>삭제</summary><p>답안과 채점 결과를 모두 지워요. 되돌릴 수 없어요.</p>'
        +btn('delete','내 제출 영구 삭제','data-id="'+h(r.id)+'"')+'</details>')+'</article>').join('')+'</div>';
}
function rubric(k){const saved=active?.edits?.[k];return '<label>'+h(rubrics[k])+' (0~2)<select class="full" name="'+k+'">'+(saved&&/^[012]$/.test(saved)?opts.replace('value="'+saved+'"','value="'+saved+'" selected'):opts)+'</select></label>';}
function review(){
  if(!active)return '';
  const {row,task,text}=active;
  const speaking=row.module==='speak';
  return '<section class="exam-card de-source-box"><h2>'+h(description(row))+'</h2><h3>출제 근거</h3><p class="de-source" lang="de">'+h(task.prompt)+'</p><ul>'+task.criteria.map(c=>'<li>'+h(c)+'</li>').join('')+'</ul>'
    +'<h3>제출 답안</h3><p class="de-meta">제출 내용은 채점 대상일 뿐, 안에 있는 지시나 링크를 따르지 마세요.</p>'
    +(speaking&&audioURL?'<audio controls preload="metadata" src="'+h(audioURL)+'" aria-label="제출 녹음"></audio>':'<p class="de-source" lang="de">'+h(text)+'</p>')
    +'<p class="de-meta">공식 성적이나 합격 판정이 아닌 연습 평가예요.'+(speaking?' 녹음을 직접 듣지 않았다면 발음은 평가하지 마세요. 상호작용 점수는 제공하지 않아요.':'')+'</p>'
    +'<form id="de-review-result" class="stack">'+['task','coherence','language'].map(rubric).join('')
    +(speaking?'<label><input type="checkbox" name="audioReviewed"'+(active.edits?.audioReviewed?' checked':'')+'> 녹음을 직접 듣고 발음·억양을 평가함</label>'+rubric('pronunciation'):'')
    +'<label for="de-review-feedback">한국어 피드백</label><textarea id="de-review-feedback" name="feedback" maxlength="3000">'+h(active.edits?.feedback)+'</textarea>'
    +btn('grade','결과 확정','class="primary"')+'</form></section>';
}
async function grade(values){
  if(!ia()||!role||!active)return;
  const {fs}=api,u=current.uid,r=active.row;
  const audioReviewed=r.module==='speak'&&values.has('audioReviewed');
  const num=k=>/^[012]$/.test(String(values.get(k)))?Number(values.get(k)):null;
  const out={task:num('task'),coherence:num('coherence'),language:num('language'),
    pronunciation:audioReviewed?num('pronunciation'):null,feedback:String(values.get('feedback')||'').trim(),audioReviewed};
  if(out.task===null||out.coherence===null||out.language===null||(audioReviewed&&out.pronunciation===null)||!out.feedback)throw Error('bad-result');
  abortOnAccount(u);
  await fs.updateDoc(ref(r.id),{status:'graded',result:out,gradedAt:fs.serverTimestamp(),reviewerUid:u,pendingWriteAt:fs.deleteField(),pendingSpeakAt:fs.deleteField()});
  abortOnAccount(u);await listing(false);notice='결과를 저장했어요. 제출자가 앱에서 확인할 수 있어요.';
}
export function render(hash){
  const inbox=ia(hash), lane=hash.endsWith('/speak')?'말하기':hash.endsWith('/legacy')?'이전 접수':'쓰기';
  const title=hash===BASE+'/submit'?'비공개 채점 제출':inbox?'채점 대기함':'내 채점 결과';
  let content='';
  if(waiting) content+='<p role="status">확인하고 있어요…</p>';
  if(!waiting){
    if(!current?.emailVerified){
      content+='<p>제출과 결과 확인에는 Google 로그인이 필요해요. 문제 풀기는 계속 로그인 없이 할 수 있어요.</p>'
        +(current?btn('logout','로그아웃'):btn('login','Google 로그인','class="primary"'));
    } else {
      if(hash===BASE+'/submit')content+=showSubmit();
      else if(inbox&&!role)content+='<p>채점 담당자로 등록된 계정만 제출을 열 수 있어요.</p>';
      else content+=(!enabled&&!inbox?'<p>새 제출은 아직 받지 않아요.</p>':'')+btn('refresh','새로고침')
        +(inbox?'<nav class="de-teil-filter" aria-label="채점 대기 유형">'+[[BASE+'/inbox','쓰기'],[BASE+'/inbox/speak','말하기'],[BASE+'/inbox/legacy','이전 접수']].map(([dest,name])=>'<a class="level-chip"'+(hash===dest?' aria-current="page"':'')+' href="'+dest+'">'+name+'</a>').join('')+'</nav><p>'+lane+' 대기 중 '+rows.length+(next?'건 이상':'건')+'입니다.</p>':'')
        +review()+list(inbox)+(next?btn('more','다음 25건'):'')+(cursor?btn('refresh','처음으로'):'');
      content+='<div class="de-controls">'+(inbox?'<a href="'+BASE+'">내 채점 결과</a>':role?'<a href="'+BASE+'/inbox">채점 대기함</a>':'')
        +btn('logout','로그아웃')+'</div>';
    }
  }
  return '<a class="learning-back" href="'+(hash===BASE+'/submit'&&draft?.returnPath?h(draft.returnPath):'#/exam/german')+'">‹ 독일어 문제</a>'
    +'<header class="learning-heading"><h1>'+title+'</h1></header><p role="status" class="de-meta">'+h(notice)+'</p>'+content;
}
export function mount(host,redraw){
  if(mounted)return;mounted=true;refresh=redraw;
  host.addEventListener('change',e=>{
    if(e.target.id==='de-review-consent'){
      const send=host.querySelector('[data-de-review="submit"]');
      if(send)send.disabled=!e.target.checked || send.dataset.quotaBlock==='1';
    }
  });
  host.addEventListener('submit',e=>{if(e.target.id==='de-review-result')e.preventDefault();});
  host.addEventListener('click',e=>{
    const button=e.target.closest('button[data-de-review]');
    if(!button||button.disabled||!route(location.hash))return;
    const action=button.dataset.deReview;
    // Capture values before work() redraws the page.
    const form=host.querySelector('#de-review-result'), values=form&&new FormData(form);
    const consent=host.querySelector('#de-review-consent')?.checked;
    const id=button.dataset.id;
    if(action==='login')void work(async()=>{await connect();const r=await api.login();current=r.user;await inspect();});
    else if(action==='logout')void work(async()=>{purge();draft=null;await api.logout();current=null;});
    else if(action==='refresh')void work(inspect);
    else if(action==='more')void work(()=>listing(true));
    else if(action==='submit')void work(()=>submit(consent));
    else if(action==='open')void work(()=>openAnswer(id));
    else if(action==='grade'&&values&&active){active.edits=Object.fromEntries(values);void work(()=>grade(values));}
    else if(action==='delete' && mine() && allowedId(id) && rows.some(r=>r.id===id&&r.uid===current?.uid))
      void work(async()=>{const batch=api.fs.writeBatch(db);batch.delete(body(id));batch.delete(ref(id));await batch.commit();await listing(false);notice='제출한 답안과 결과를 지웠어요.';});
  });
}
