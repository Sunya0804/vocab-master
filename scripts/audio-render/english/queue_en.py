"""Run one serial English lane. Resume acknowledgements mark assets verified at Release.
Never delete outputs. Stop rather than fill a staging volume. Verified ledger can be passed
via --ledger (one sha256 per line) only after independent remote checksum verification.
--plan prints exact work without launching models. --proof-ledger maps job id to published
or preserved source/settings/checksum receipt (must have been independently validated).
"""
import argparse,fcntl,hashlib,json,os,shutil,sys,time,traceback
from pathlib import Path
import render_en as r
def jobs():
 # Pilot mock 1 exists; lead with early samples for both mock and practice UX.
 yield ('mock',2,1,6); yield ('practice',1,1,8)
 for i in range(2,301):
  # 6 photos, 25 short responses, 13 dialogues, 10 talks.
  for start,end in ((1,6),(7,18),(19,31),(32,38),(39,44),(45,49),(50,54)):
   if not(i==2 and start==1):yield ('mock',i,start,end)
  # Mix practice progressively while producing mocks.
  for p,count in enumerate((864,2400,656,496),1):
   stride=16 if p<3 else 8
   # start 9 for P1 so first eight never overlap any queued work.
   lo=(9 if p==1 else 1)+(i-2)*stride
   if lo<=count:yield ('practice',p,lo,min(count,lo+stride-1))
def main():
 a=argparse.ArgumentParser()
 a.add_argument('--out',required=True);a.add_argument('--model',default='/tmp/vm-voice-sample');a.add_argument('--repo',default='/tmp/vm-audio-integrate');a.add_argument('--revision',default='e637d0e9fca43ac60f04b8a7e3d1ef82f5647b85');a.add_argument('--threads',type=int,default=2);a.add_argument('--urlbase',default='');a.add_argument('--cap-mb',type=int,default=45);a.add_argument('--limit',type=int,default=0);a.add_argument('--plan',action='store_true');a.add_argument('--hold-while-capped',action='store_true');a.add_argument('--proof-ledger',type=Path);ns=a.parse_args()
 alljobs=list(jobs())
 if ns.plan: print(json.dumps(alljobs));return
 out=Path(ns.out);out.mkdir(exist_ok=True,parents=True)
 with (out/'.producer.lock').open('w') as lock:
  fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  engine=None;done=0
  for mode,index,lo,hi in alljobs:
   base=f'en-{mode}-{index}-{lo:04}-{hi:04}'
   receipts=json.loads(ns.proof_ledger.read_text()) if ns.proof_ledger and ns.proof_ledger.exists() else {}
   if base in receipts:
    rec=receipts[base];assert rec['revision']==ns.revision and len(rec['sha256'])==64 and rec['remoteVerified'] is True; continue
   meta=out/(base+'.json')
   if meta.exists():
    m=json.loads(meta.read_text()); t=m['tracks'][0]; f=out/t['file']
    if not(f.exists() and r.digest(f.read_bytes())==t['sha256'] and m['revision']==ns.revision):
     raise ValueError('missing/corrupt completed output: '+base)
    continue
   # Reserve upper bound for the next planned 5–16 cue track; actual is normally under 4 MB.
   while sum(p.stat().st_size for p in out.glob('*') if p.is_file())+8_000_000>ns.cap_mb*1_000_000 or shutil.disk_usage(out).free<30_000_000:
    print('STORAGE_PAUSE',base,flush=True)
    if not ns.hold_while_capped:return
    time.sleep(90)
   ns.mode,ns.index,ns.lo,ns.hi=mode,index,lo,hi
   if engine is None:engine=r.Synth(Path(ns.model),ns.threads)
   try:r.render(ns,engine=engine)
   except BaseException:
    print('JOB_FAILED',base,flush=True);traceback.print_exc();raise
   done+=1
   if ns.limit and done>=ns.limit:break
if __name__=='__main__':main()
