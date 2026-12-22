#!/usr/bin/env python3
"""Download only 3 voice weights and 12 v2 input banks, pinned and checksum verified."""
import argparse,json,hashlib,os,pathlib,shutil,time,urllib.request
from render_de import MODELHASH,filehash
P=pathlib.Path
cfgsha={'kerstin':'cf620f4fa16400f7e49d16b08fda3979d50f12d245870c0657e3b2e7ebf05081','mls':'b0af1c89ddfdc72d32e015729b0e89b99eec13c2c8caa1db7488d98e9e570b40','thorsten':'d5909431612ff35daa899ed89c26fffa0de037a64559a9e4aecd80c7fddb9c41'}
def get(dst,url,h):
 if dst.is_file() and filehash(dst)==h:return
 dst.parent.mkdir(parents=True,exist_ok=True)
 tmp=dst.with_name(dst.name+'.download')
 for i in range(3):
  try:
   with urllib.request.urlopen(url,timeout=90) as r,tmp.open('wb') as f:shutil.copyfileobj(r,f,128*1024)
   if filehash(tmp)!=h:raise RuntimeError('SHA256 mismatch: '+str(dst))
   tmp.replace(dst);return
  except Exception:
   tmp.unlink(missing_ok=True)
   if i==2:raise
   time.sleep(i+1)
def main():
 p=argparse.ArgumentParser();p.add_argument('cache',type=P);a=p.parse_args()
 base='https://raw.githubusercontent.com/Sunya0804/vocab-master/e637d0e9fca43ac60f04b8a7e3d1ef82f5647b85/'
 for path,h in json.loads(P(__file__).with_name('sources.json').read_text()).items():get(a.cache/'bank'/path,base+path,h)
 for m,h in MODELHASH.items():
  url='https://huggingface.co/rhasspy/piper-voices/resolve/97f2183611472245675bc257b5849a85ad0e853e/de/de_DE/'+m+'/medium/de_DE-'+m+'-medium.onnx'
  get(a.cache/'models'/(m+'.onnx'),url+'?download=true',h);get(a.cache/'models'/(m+'.onnx.json'),url+'.json',cfgsha[m])
if __name__=='__main__':main()
