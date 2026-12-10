#!/usr/bin/env python3
"""Use a local copy of Princeton WordNet 3.0 dict/index.sense. No download or external API."""
import argparse, collections, hashlib, json
from pathlib import Path
parser=argparse.ArgumentParser()
parser.add_argument('index',type=Path)
parser.add_argument('--repo',type=Path,default=Path(__file__).resolve().parents[2])
parser.add_argument('--out',type=Path,required=True)
a=parser.parse_args()
pmap={'1':'명','2':'동','3':'형','4':'부','5':'형'}
inventory={w[0].lower() for pkg in ('toeic','suneung','teps') for w in json.loads((a.repo/'packages'/f'{pkg}.json').read_text())['words']}
q={w:collections.defaultdict(list) for w in inventory}
for l in a.index.read_text(encoding='ascii').splitlines():
 key,ofs,rank,c=l.split()
 h,rest=key.split('%',1);h=h.replace('_',' ')
 if h in q:q[h][pmap[rest[0]]].append(int(c))
with a.out.open('w') as f:
 print('head\tpos=synsets,total_tags,second_largest_tags',file=f)
 for h in sorted(q):
  terms=[p+'='+','.join(str(n) for n in (len(l),sum(l),sorted(l,reverse=True)[1] if len(l)>1 else 0)) for p,l in sorted(q[h].items())];print(h,';'.join(terms) or '-',sep='\t',file=f)
