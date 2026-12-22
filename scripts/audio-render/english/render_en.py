"""Offline deterministic TOEIC rendering. Bound RAM and disk; publish only completed shard.
Requires pinned Kokoro 1.0 + kokoro-onnx, numpy, onnxruntime, ffmpeg; tree is READ ONLY.
--range indices are 1-based inclusive; keep shards separately and merge track arrays per key.
"""
import argparse,collections,hashlib,json,os,subprocess,tempfile,pathlib
from pathlib import Path
RATE=24000
MODEL_SHA='6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb'
VOICES_SHA='bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d'
PROFILES=(
 ('af_heart','am_michael','af_bella','bm_daniel'),
 ('bf_emma','am_michael','af_heart','bm_george'),
 ('af_bella','bm_george','bf_emma','am_adam'),
 ('bf_isabella','bm_daniel','af_bella','am_michael'),
)
def digest(v): return hashlib.sha256(v).hexdigest()
def pack(v): return json.dumps(v,ensure_ascii=False,separators=(',',':')).encode()
def getdata(a):
 rel=f'questions/mock/mock-{a.index}.json' if a.mode=='mock' else f'questions/toeic-part{a.index}.json'
 raw=subprocess.check_output(['git','-C',a.repo,'show',f'{a.revision}:{rel}'])
 return json.loads(raw),digest(raw)
def units(data,mode,index):
 out=[];n=1
 for part in (range(1,5) if mode=='mock' else [index]):
  group=data['parts'][str(part)] if mode=='mock' else data['questions' if part<=2 else 'sets']
  for x in group:
   qs=x.get('questions'); lim=len(qs) if qs else 1
   order=x.get('choiceOrder') if mode=='mock' else None
   ch=([x['choices'][i] for i in order] if order else x['choices']) if part<=2 else None
   h=[x['id'],x.get('q'),ch] if part<=2 else [x['id'],[[s['s'],s['t']] for s in x['script']],[q['q'] for q in qs]]
   yield part,x,n,ch,digest(pack(h))
   n+=lim
 if mode=='mock' and n!=101: raise ValueError((index,n))
def cast(key):
 idx=int.from_bytes(hashlib.sha256(key.encode()).digest()[:4],'big')%len(PROFILES)
 w,m,w2,m2=PROFILES[idx]
 return {'W':w,'M':m,'W2':w2,'M2':m2,'N':'af_sarah'}
def lines(part,x,n,ch,mode):
 who='W' if n%2 else 'M'; alt='M' if who=='W' else 'W'
 if part<=2:
  if mode=='mock': yield (f'Number {n}.','N','narrator',.23,'number')
  if part==2: yield (x['q'],who,'dialogue',.65,'prompt')
  for i,t in enumerate(ch): yield (f'{chr(65+i)}. {t}',alt if part==2 else who,'choice',.70,'choice')
 else:
  for i,s in enumerate(x['script']):yield (s['t'],s['s'],'dialogue' if part==3 else 'talk',.80 if i==len(x['script'])-1 else .34,'script')
  for i,q in enumerate(x['questions']):yield (f'Question {(n if mode=="mock" else 1)+i}. {q["q"]}','N','narrator',1.4,'question')
class Synth:
 def __init__(self,model,threads):
  import onnxruntime as ort,numpy as np
  from kokoro_onnx import Kokoro
  for f,s in [('kokoro.onnx',MODEL_SHA),('voices.bin',VOICES_SHA)]:
   with (model/f).open('rb') as h:
    if hashlib.file_digest(h,'sha256').hexdigest()!=s:raise ValueError(f+' hash mismatch')
  ops=ort.SessionOptions();ops.intra_op_num_threads=threads;ops.inter_op_num_threads=1
  self.k=Kokoro.from_session(ort.InferenceSession(str(model/'kokoro.onnx'),sess_options=ops,providers=['CPUExecutionProvider']),str(model/'voices.bin'));self.cache=collections.OrderedDict();self.size=0
  self.np=np
  for w in set(sum((list(x) for x in PROFILES),[])+['af_sarah']):assert w in self.k.get_voices(),w
 def render(self,text,voice,context):
  np=self.np;key=(text,voice,context)
  if key in self.cache:self.cache.move_to_end(key);return self.cache[key]
  speed={'dialogue':1.00,'narrator':.97,'talk':.99,'choice':.99}[context]
  x,hz=self.k.create(text,voice,speed=speed,lang='en-gb' if voice[0]=='b' else 'en-us',sentence_pause=.23,clause_pause=.11)
  a=np.asarray(x,dtype=np.float32); assert hz==RATE and a.size and np.isfinite(a).all()
  nz=np.flatnonzero(np.abs(a)>max(.004,float(np.max(np.abs(a)))*.02)); assert len(nz)>RATE*.075,(text,voice)
  a=a[max(nz[0]-int(.035*RATE),0):min(nz[-1]+int(.065*RATE)+1,len(a))].copy()
  fade=min(int(.008*RATE),len(a)//2)
  if fade:a[:fade]*=np.linspace(0,1,fade);a[-fade:]*=np.linspace(1,0,fade)
  pcm=(np.clip(a,-.98,.98)*32767).astype('<i2').tobytes()
  self.cache[key]=pcm;self.size+=len(pcm)
  while self.size>12_000_000:self.size-=len(self.cache.popitem(last=False)[1])
  return pcm
def render(a,engine=None):
 data,banksha=getdata(a);allunits=list(units(data,a.mode,a.index)); hi=a.hi or len(allunits);assert 1<=a.lo<=hi<=len(allunits)
 selected=allunits[a.lo-1:hi];key=f'en-{a.mode}-{a.index}';base=f'{key}-{a.lo:04}-{hi:04}';out=Path(a.out);out.mkdir(exist_ok=True,parents=True); meta=out/(base+'.json');tmp=out/(base+'.part.mp3')
 if meta.exists():
  m=json.loads(meta.read_text());t=m['tracks'][0];f=out/t['file'];assert m['bankSha256']==banksha and f.is_file() and digest(f.read_bytes())==t['sha256']
  print('already verified',base,flush=True);return
 engine=engine or Synth(Path(a.model),a.threads);clock=0;cues=[];roles=collections.Counter()
 ff=subprocess.Popen(['ffmpeg','-v','error','-nostdin','-y','-f','s16le','-ar',str(RATE),'-ac','1','-i','pipe:0','-af','loudnorm=I=-20:LRA=8:TP=-2','-ar',str(RATE),'-ac','1','-c:a','libmp3lame','-b:a','48k','-threads','1',str(tmp)],stdin=subprocess.PIPE)
 try:
  def emit(pcm):
   nonlocal clock
   ff.stdin.write(pcm);clock+=len(pcm)//2
  def gap(n):emit(b'\0\0'*round(RATE*n))
  def now():return round(clock/RATE,6)
  for part,x,n,ch,h in selected:
   c=dict(id=x['id'],number=n,start=now(),sourceHash=h);gap(.14);profile=cast(x['id']);qs=[];ps=c['start']
   for text,speaker,context,g,typ in lines(part,x,n,ch,a.mode):
    voice=profile[speaker];roles[voice]+=1;start=now();emit(engine.render(text,voice,context));end=now()
    if typ not in ('number','question'):c.setdefault('lines',[]).append([round(start-.10,6),end])
    if typ=='script':c['passage']=[ps,end]
    if typ=='question':qs.append([round(start-.12,6),end])  # only within prescribed silent preroll
    c['end']=end;gap(g)
   if qs:c['questions']=qs
   assert c['end']>c['start'] and (not qs or len(qs)==len(x['questions']) and c['passage'][1]<=qs[0][0])
   cues.append(c);print('cue',len(cues),'/',len(selected),x['id'],now(),flush=True)
  ff.stdin.close()
  if ff.wait():raise RuntimeError('ffmpeg encoding failed')
 except BaseException:
  ff.kill();ff.wait();tmp.unlink(missing_ok=True);raise
 subprocess.run(['ffmpeg','-v','error','-xerror','-i',str(tmp),'-f','null','-'],check=True)
 duration=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(tmp)])); assert abs(duration-now())<.15 and cues[-1]['end']<=duration
 sha=digest(tmp.read_bytes());name=f'{base}-{sha[:16]}.mp3';tmp.rename(out/name)
 track={'file':name,'url':a.urlbase.rstrip('/')+'/'+name if a.urlbase else None,'duration':duration,'sha256':sha,'cues':cues}
 m=dict(schema=1,key=key,bankSha256=banksha,revision=a.revision,voices=dict(sorted(roles.items())),tracks=[track]);mp=meta.with_suffix('.part.json');mp.write_bytes(pack(m));mp.replace(meta)
 print('DONE',meta,'seconds',duration,flush=True)
def main():
 ap=argparse.ArgumentParser();ap.add_argument('mode',choices=('mock','practice'));ap.add_argument('index',type=int);ap.add_argument('--repo',default='/tmp/vm-audio-integrate');ap.add_argument('--revision',default='e637d0e9fca43ac60f04b8a7e3d1ef82f5647b85');ap.add_argument('--lo',type=int,default=1);ap.add_argument('--hi',type=int);ap.add_argument('--threads',type=int,default=2);ap.add_argument('--model',default='/tmp/vm-voice-sample');ap.add_argument('--out',required=True);ap.add_argument('--urlbase',default='');render(ap.parse_args())
if __name__=='__main__':main()
