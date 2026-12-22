"""Validate candidate metadata against pinned git source and local media, prior to release."""
import argparse,hashlib,json,subprocess
from pathlib import Path
from types import SimpleNamespace
import render_en as R
def check(path,repo):
 m=json.loads(path.read_text());assert m['schema']==1
 mode,i=m['key'].split('-')[1:]; i=int(i);ctx=SimpleNamespace(mode=mode,index=i,repo=repo,revision=m['revision']);data,bh=R.getdata(ctx);assert bh==m['bankSha256']
 source={x['id']:(part,x,n,ch,h) for part,x,n,ch,h in R.units(data,mode,i)};ids=set()
 for t in m['tracks']:
  f=path.parent/t['file'];assert f.parent==path.parent and R.digest(f.read_bytes())==t['sha256']
  info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(f)]));s=info['streams'][0]
  assert s['codec_name']=='mp3' and int(s['sample_rate'])==24000 and int(s['channels'])==1 and abs(float(info['format']['duration'])-t['duration'])<.005
  subprocess.run(['ffmpeg','-v','error','-xerror','-i',str(f),'-f','null','-'],check=True)
  prev=0
  for c in t['cues']:
   assert c['id'] not in ids;ids.add(c['id']);p,x,n,ch,h=source[c['id']]
   assert c['sourceHash']==h and c['number']==n and 0<=prev<=c['start']<c['end']<=t['duration'];prev=c['end']
   if p>2:
    a,b=c['passage'];assert c['start']<=a<b
    assert len(c['questions'])==len(x['questions'])
    for lo,hi in c['questions']:
     assert b<=lo<hi<=c['end'];b=hi
   if 'lines' in c:
    ex=len(ch)+(p==2) if p<3 else len(x['script']);assert len(c['lines'])==ex
    b=c['start']
    for lo,hi in c['lines']:assert b<=lo<hi<=c['end'];b=hi
 return len(ids)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('files',nargs='+',type=Path);p.add_argument('--repo',default='/tmp/vm-audio-integrate');a=p.parse_args()
 for f in a.files:print(f.name,check(f,a.repo),'verified')
