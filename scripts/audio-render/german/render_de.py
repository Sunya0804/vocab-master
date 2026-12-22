#!/usr/bin/env python3
"""Render canonical Vocab Master German listening rows with auditable, stable casts.
Requires piper-tts>=1.5 and ffmpeg/ffprobe. Never contacts the network.
"""
import argparse,collections,hashlib,itertools,json,os,pathlib,re,subprocess,sys,time,shutil
P=pathlib.Path
LEVELS='a1 a2 b1 b2 c1 c2'.split()
LENGTH={'a1':1.09,'a2':1.06,'b1':1.035,'b2':1.015,'c1':1.00,'c2':.99}
PROFILE='de-cast-1'
MODELHASH={'thorsten':'3fb6d89734bba7b995e398955722a1aae8ccd237bf64ed67f5256f79300fb62f','kerstin':'c56d70475fb99248a20e60dafbcd107475e60d7e01deec18ba65201d288d015d','mls':'69cd1d2aa5a35839a518966fcc4924b5f93e5f8c948ed0752b1a616ad53f65bf'}
def sha(b):return hashlib.sha256(b).hexdigest()
def wire(x):return json.dumps(x,ensure_ascii=False,separators=(',',':')).encode()
def filehash(p):
 with open(p,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def rowhash(g):return sha(wire([g['title'],g['text'],g['plays'],[[q['q'],q['options'],q['answer']] for q in g['items']]]))
NAME=r"(?:[A-ZÄÖÜ][a-zA-ZÄÖÜäöüßéÉïîçôáíàèù'-]{1,25})"
PAT=re.compile(r'^((?:(?:Dr\.|Frau|Herr|Professorin|Professor|Sprecherin|Sprecher|Stimme)\s+)?'+NAME+r'(?:\s+[A-C1-4])?|[A-D]):\s+(.+)')
OVERRIDES=json.loads(P(__file__).with_name('cast-overrides.json').read_bytes())
def turns(g,l):
 tx=g['text'].strip(); lines=[s.strip() for s in tx.splitlines() if s.strip()]
 if l=='c1' and 'Interview' in g['title'] and (ov:=OVERRIDES.get(rowhash(g))):
  assert len(lines)==ov['lines']
  return 'reviewed-interview', [(ov['roles'][i%2],s) for i,s in enumerate(lines)]
 if len(lines)>=2 and all(re.match(r'^[–—-]\s+',s) for s in lines):
  return 'marked-two-way', [('AB'[i%2],re.sub(r'^[–—-]\s+','',s)) for i,s in enumerate(lines)]
 if l=='a1' and re.search(r'Gespräch',g['title'],re.I) and ' – ' in tx and len(lines)==1:
  return 'A1-authored-turns',[('AB'[i%2],s) for i,s in enumerate(tx.split(' – '))]
 matches=[PAT.match(s) for s in lines]
 if sum(m is not None for m in matches)>=2 and len(set(m[1] for m in matches if m))>=2:
  seq=[]
  for s,m in zip(lines,matches):
   if m:seq.append((m[1],m[2]))
   elif not seq:seq.append(('Narration',s))
   else:seq[-1]=(seq[-1][0],seq[-1][1]+' '+s)
  return 'speaker-labels',seq
 # Do not turn punctuation in announcements/podcasts into speaker changes.
 return ('unresolved-preserve-text' if sum(bool(m) for m in matches)>=2 else 'narration'), [('Narration',tx)]
FEM=set('Anna Pia Samira Lena Helene Lotte Maja Klara Olga Dana Sarah Nora Daria Saliha Susanne Mina Karla Isabell Lea Mira Anja Ada Greta Emma Zora Britta Amelie Gabi Rita Martina Mara Laura'.split())
MASC=set('Emil Niklas Felix Finn Xaver Tobias Torben Benno Mats Farid Daniel Ben Rüdiger Ole Leo Yusuf Marcel Viktor Frank Paul Uwe Lukas'.split())
def hint(label,text):
 for chunk in [label]+re.findall(r'(?:[Hh]ier (?:ist|spricht)|[Ii]ch bin)\s+([^.,!? ]+(?:\s+[^.,!? ]+)?)',text[:85]):
  token=chunk.split(' ')[0]
  if token in FEM or token in ('Frau','Moderatorin','Sprecherin','Professorin'):return 'kerstin'
  if token in MASC or token in ('Herr','Moderator','Sprecher','Professor'):return 'thorsten'
 return None
def plan(g,l,seed):
 rule,seq=turns(g,l); labels=list(dict.fromkeys(x for x,_ in seq))
 casts={}; used=set(); flip=int(sha(seed.encode())[:8],16)%2
 pref=['kerstin','thorsten'][::1 if not flip else -1]
 # Explicit self-identification and addressee have priority over a default role coin flip.
 hints={r:hint(r,' '.join(t for a,t in seq if a==r)) for r in labels}
 if len(labels)==2:
  for a,t in seq:
   m=re.search(r'\b(Frau|Herr) +(?:Dr\. +)?[A-ZÄÖÜ][\w-]+(?=,|[!?])',t[:65])
   if m:
    other=next(r for r in labels if r!=a)
    if not hints[other]:hints[other]='kerstin' if m[1]=='Frau' else 'thorsten'
 for r in sorted(labels,key=lambda r:not bool(hints[r])):
  preferred=hints[r];v=next((v for v in ([preferred] if preferred else pref) if v not in used),None)
  if not v:
   # MLS is a separately trained multi-speaker voice, not pitch shifting. No
   # unsupported claims of gender or accent are made for its speaker IDs.
   # Audition with the same question/statement pair: preferentially retain
   # high/low register when an explicit role's usual actor is already cast.
   # These are register choices, not claims about real speakers' gender.
   alts=(['mls:14','mls:31','mls:38','mls:2','mls:0','mls:1','mls:7'] if preferred=='kerstin' else
         ['mls:1','mls:7','mls:0','mls:2','mls:14','mls:31','mls:38'] if preferred=='thorsten' else
         ['mls:0','mls:14','mls:1','mls:31','mls:7','mls:2','mls:38'])
   v=next(v for v in (alts if preferred else pref+alts) if v not in used)
  casts[r]=v;used.add(v)
 return rule,[(r,casts[r],t) for r,t in seq]
def bank(args,mode,l):
 path=args.bank/'questions'/('german-'+('exam' if mode=='mock' else 'practice'))/'v2'/(l+'.json')
 return json.loads(path.read_bytes())
def render(args,b,mode,l,n):
 import numpy as np
 from piper_tts import SynthesisConfig
 key=f'de-{mode}-{l}-{n}'; g=b['rounds'][n-1]['listen']; stem=key+'-'+PROFILE; report=args.out/(stem+'.json')
 if report.exists():
  d=json.loads(report.read_bytes())
  expected=[plan(row,l,key+str(i)) for i,row in enumerate(g,1)]
  validcast=len(d.get('audit',[]))==len(g) and all(a['rule']==rule and a['turns']==[{'label':lab,'voice':v} for lab,v,t in seq] for a,(rule,seq) in zip(d['audit'],expected))
  if validcast and [r['sourceHash'] for r in d['tracks'][0]['cues']]==list(map(rowhash,g)) and (args.out/d['audio']).is_file() and d['sha256']==filehash(args.out/d['audio']):return
 part=args.out/(stem+'.part.mp3')
 enc=subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-nostdin','-y','-f','s16le','-ar','22050','-ac','1','-i','pipe:0','-af','loudnorm=I=-20:TP=-2:LRA=8','-ar','24000','-c:a','libmp3lame','-b:a','48k','-threads','1',str(part)],stdin=subprocess.PIPE)
 rate=22050; frames=0;cues=[];audit=[];t0=time.time()
 committed=sum(x.stat().st_size for x in args.out.glob('*.mp3') if x!=part)
 def disk_guard():
  if args.max_mib and committed+(frames/rate+.2)*6000>args.max_mib*(1<<20):raise RuntimeError('spool cap: partial not published; consume verified files before resuming')
  if shutil.disk_usage(args.out).free<args.reserve_mib*(1<<20):raise RuntimeError('spool free-space reserve reached')
 def emit(x):
  nonlocal frames
  y=(np.clip(x,-.985,.985)*32767).astype('<i2'); enc.stdin.write(y.tobytes());frames+=y.size
 def gap(s):emit(np.zeros(round(s*rate),dtype='float32'))
 try:
  for i,row in enumerate(g,1):
   sh=rowhash(row);start=frames/rate;rule,seq=plan(row,l,key+str(i));gap(.12)
   disk_guard()
   for j,(name,v,t) in enumerate(seq):
    p=getvoice(v,args)
    scale=LENGTH[l]+(.025 if re.search('Durchsage|Nachricht',row['title']) else 0)
    opts=SynthesisConfig(length_scale=scale,speaker_id=int(v.split(':')[1]) if ':' in v else None)
    chunks=0
    for a in p.synthesize(t,syn_config=opts):
     assert a.sample_rate==rate,(v,a.sample_rate)
     y=a.audio_float_array.copy(); assert len(y)>0 and np.isfinite(y).all()
     idx=np.flatnonzero(np.abs(y)>max(.002,float(np.max(np.abs(y)))*.012))
     if not len(idx):continue
     y=y[max(0,idx[0]-int(.035*rate)):idx[-1]+int(.075*rate)+1]
     fade=min(int(.006*rate),len(y)//2)
     if fade:y[:fade]*=np.linspace(0,1,fade);y[-fade:]*=np.linspace(1,0,fade)
     if chunks:gap(.22 if len(seq)==1 else .19)
     emit(y);chunks+=1
    assert chunks,(key,i,j,t)
    gap(.34 if j+1<len(seq) else .30)
   disk_guard();end=frames/rate;cues.append(dict(id=f'g{i}',start=round(start,5),end=round(end,5),sourceHash=sh))
   audit.append(dict(id=f'g{i}',rule=rule,turns=[{'label':r,'voice':v} for r,v,t in seq],plays=row['plays']))
  enc.stdin.close()
  if enc.wait():raise RuntimeError('ffmpeg encoding failed')
  duration=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(part)],text=True))
  assert -.005<=duration-frames/rate<.18,(duration,frames/rate)
  dsha=filehash(part); fn=stem+'-'+dsha[:16]+'.mp3';part.replace(args.out/fn)
  d=dict(schema=1,key=key,audio=fn,sha256=dsha,bytes=(args.out/fn).stat().st_size,profile=PROFILE,elapsed=round(time.time()-t0,2),audit=audit,tracks=[dict(url=fn,duration=duration,cues=cues)])
  tmp=report.with_suffix('.json.tmp');tmp.write_bytes(wire(d));tmp.replace(report)
  print(key,d['bytes'],duration,d['elapsed'],flush=True)
 finally:
  if enc.poll() is None:enc.kill();enc.wait()
  part.unlink(missing_ok=True)
voices={}
def getvoice(v,args):
 import onnxruntime as rt
 from piper_tts import PiperVoice,PiperConfig
 m=v.split(':')[0]
 if m not in voices:
  path=args.models/(m+'.onnx')
  assert filehash(path)==MODELHASH[m],path
  cfg=PiperConfig.from_dict(json.loads(P(str(path)+'.json').read_bytes()))
  opt=rt.SessionOptions();opt.intra_op_num_threads=2;opt.inter_op_num_threads=1;opt.add_session_config_entry('session.intra_op.allow_spinning','0')
  voices[m]=PiperVoice(rt.InferenceSession(str(path),sess_options=opt,providers=['CPUExecutionProvider']),cfg)
 return voices[m]
def main():
 a=argparse.ArgumentParser();a.add_argument('--bank',type=P,required=True);a.add_argument('--models',type=P,required=True);a.add_argument('--out',type=P,required=True);a.add_argument('--jobs',nargs='+',default=[]);a.add_argument('--inventory',action='store_true');a.add_argument('--max-mib',type=float,default=0);a.add_argument('--reserve-mib',type=float,default=24)
 args=a.parse_args();args.out.mkdir(exist_ok=True,parents=True)
 if args.inventory:
  c=collections.Counter();details={}
  for mode,l in itertools.product(['mock','practice'],LEVELS):
   b=bank(args,mode,l);rows=[r for t in b['rounds'] for r in t['listen']]
   details[f'{mode}-{l}']=[len(b['rounds']),len(rows),sum(len(x['items']) for x in rows)]
   for x in rows:
    a,seq=plan(x,l,'seed');c[a]+=1
  print(json.dumps({'byLevel':details,'ruleCounts':c},indent=2));return
 for job in args.jobs:
  m,l,n=job.split(':'); b=bank(args,m,l)
  for i in (range(1,len(b['rounds'])+1) if n=='all' else [int(n)]):render(args,b,m,l,i)
if __name__=='__main__':main()
