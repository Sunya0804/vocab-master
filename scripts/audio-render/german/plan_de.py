#!/usr/bin/env python3
"""Print canonical outstanding German jobs: one invocation row per round.
Reads local committed/verified catalog shards. Never treats a bare MP3 or an
unverified release as completed. A nonmatching or stale index fails closed.
"""
import argparse,json,re
from render_de import P,LEVELS,rowhash,sha
PUB=re.compile(r'https://github\.com/Sunya0804/vocab-master/releases/download/[A-Za-z0-9][A-Za-z0-9._-]*/[A-Za-z0-9][A-Za-z0-9._-]*\.mp3$')
def pending(bank,catalog):
 idx=json.loads((catalog/'index.json').read_bytes()) if catalog and (catalog/'index.json').is_file() else {'schema':1,'shards':{}}
 assert idx['schema']==1 and isinstance(idx['shards'],dict)
 for mode in ['mock','practice']:
  for level in LEVELS:
   b=json.loads((bank/'questions'/('german-exam' if mode=='mock' else 'german-practice')/'v2'/(level+'.json')).read_bytes())
   for n,r in enumerate(b['rounds'],1):
    key=f'de-{mode}-{level}-{n}';name=idx['shards'].get(key);seen={}
    if name:
     assert re.fullmatch(re.escape(key)+r'\.[a-f0-9]{12,64}\.json',name),key
     bb=(catalog/name).read_bytes();assert sha(bb).startswith(name.split('.')[1]),name
     shard=json.loads(bb);assert shard['schema']==1 and shard['key']==key
     for t in shard['tracks']:
      assert PUB.fullmatch(t['url'])
      for g in t['cues']:
       assert g['id'] not in seen;seen[g['id']]=g['sourceHash']
    expected={'g%d'%i:rowhash(x) for i,x in enumerate(r['listen'],1)}
    if seen!=expected:yield f'{mode}:{level}:{n}'
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--bank',type=P,required=True);p.add_argument('--catalog',type=P);a=p.parse_args()
 for job in pending(a.bank,a.catalog):print(job)
