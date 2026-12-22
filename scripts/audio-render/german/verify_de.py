#!/usr/bin/env python3
"""Decode each rendered MP3, independently verify question-to-audio hashes and non-silent cue ranges."""
import argparse,json,subprocess,sys
from render_de import P,filehash,rowhash
import numpy as np
def main():
 p=argparse.ArgumentParser();p.add_argument('bank',type=P);p.add_argument('out',type=P);args=p.parse_args()
 for f in sorted(args.out.glob('de-*.json')):
  d=json.loads(f.read_bytes());key=d['key'];_,mode,l,n=key.split('-');b=json.loads((args.bank/'questions'/('german-exam' if mode=='mock' else 'german-practice')/'v2'/(l+'.json')).read_bytes());rows=b['rounds'][int(n)-1]['listen']
  tr,=d['tracks'];cues=tr['cues'];assert len(cues)==len(rows)==len(d['audit'])
  mp3=args.out/d['audio'];assert filehash(mp3)==d['sha256']
  y=np.frombuffer(subprocess.check_output(['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-i',str(mp3),'-ac','1','-ar','16000','-f','s16le','pipe:1']),dtype='<i2').astype(float)/32768
  assert abs(len(y)/16000-tr['duration'])<.15
  last=0.;levels=[]
  for i,(cue,g) in enumerate(zip(cues,rows),1):
   assert cue['id']==f'g{i}' and cue['sourceHash']==rowhash(g) and abs(cue['start']-last)<.0001 and cue['end']>last
   a=y[round(cue['start']*16000):round(cue['end']*16000)];last=cue['end']
   rms=20*np.log10(np.sqrt(np.mean(a*a)));levels.append(round(rms,1));assert -46<rms<-6,(key,i,rms); assert np.max(np.abs(a))<=1
   assert d['audit'][i-1]['plays']==g['plays']
  print(key,len(cues),tr['duration'],'s',d['bytes'],'B','RMS dBFS',min(levels),max(levels),'decoded+hash PASS')
if __name__=='__main__':main()
