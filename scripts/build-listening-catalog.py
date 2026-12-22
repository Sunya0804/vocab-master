#!/usr/bin/env python3
"""Build same-origin metadata only. Before running, upload immutable MP3 releases
and independently verify their bytes + byte-range playback. Never downloads audio,
opens a paid service, or overwrites a different recorded cue by accident."""
import argparse, hashlib, json, math, re, subprocess
from pathlib import Path
from collections import defaultdict
KEY=re.compile(r'(en)-(mock|practice)-([1-9]\d{0,2})|(de)-(mock|practice)-(a1|a2|b1|b2|c1|c2)-([1-9]\d?)')
HASH=re.compile('[a-f0-9]{64}')
TAG=re.compile(r'[\w.-]+',re.ASCII)
ASSET=re.compile(r'https://github\.com/Sunya0804/vocab-master/releases/download/[A-Za-z0-9][A-Za-z0-9_.-]*/[A-Za-z0-9][A-Za-z0-9_.-]*\.mp3')
def require(ok,msg):
 if not ok: raise ValueError(msg)
def pack(x): return json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
def sha(x): return hashlib.sha256(x).hexdigest()
def sha_file(path):
 with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def write(path,b):
 tmp=path.with_suffix('.tmp');tmp.write_bytes(b);tmp.replace(path)
def source(repo,ref,key):
 m=KEY.fullmatch(key);require(m,key)
 def read(path):return json.loads(subprocess.check_output(['git','-C',str(repo),'show',ref+':'+path]) if ref else (repo/path).read_bytes())
 ret={}
 if m[1]=='en':
  mode=m[2];n=int(m[3])
  if mode=='practice':require(n<=4,key)
  data=read('questions/mock/mock-%d.json'%n if mode=='mock' else 'questions/toeic-part%d.json'%n)
  no=1
  for p in range(1,5) if mode=='mock' else [n]:
   for x in data['parts'][str(p)] if mode=='mock' else data['questions' if p<=2 else 'sets']:
    if p<=2:
     order=x.get('choiceOrder') if mode=='mock' else None
     v=[x['id'],x.get('q'),x['choices'] if not order else [x['choices'][i] for i in order]]
    else:v=[x['id'],[[s['s'],s['t']] for s in x['script']],[q['q'] for q in x['questions']]]
    ret[x['id']]=(sha(pack(v)),no if mode=='mock' else None,p>=3,len(x['script']) if p>=3 else len(x['choices'])+(p==2))
    no+=len(x['questions']) if p>=3 else 1
 else:
  kind='exam' if m[5]=='mock' else 'practice';b=read('questions/german-'+kind+'/v2/'+m[6]+'.json')
  for i,g in enumerate(b['rounds'][int(m[7])-1]['listen'],1):
   ret['g%d'%i]=(sha(pack([g['title'],g['text'],g['plays'],[[q['q'],q['options'],q['answer']] for q in g['items']]])),None,False,None)
 return ret
def span(v,lo,hi):
 return isinstance(v,(list,tuple)) and len(v)==2 and all(type(x) in (float,int) and math.isfinite(x) for x in v) and lo<=v[0]<v[1]<=hi
def build(root,repo,ref,inputs,tag=None):
 root.mkdir(exist_ok=True,parents=True);idx=root/'index.json'
 index=json.loads(idx.read_bytes()) if idx.exists() else {'schema':1,'shards':{}}
 require(index['schema']==1 and isinstance(index['shards'],dict),'invalid index')
 grouped=defaultdict(list)
 for file in inputs:
  doc=json.loads(file.read_bytes());key=doc['key'];require(doc['schema']==1 and KEY.fullmatch(key),key)
  for t in doc['tracks']:
   rawfile=t.get('file') or (doc.get('audio') if len(doc['tracks'])==1 else None);expected=t.get('sha256') or (doc.get('sha256') if len(doc['tracks'])==1 else None)
   if rawfile:
    require(Path(rawfile).name==rawfile,'invalid local filename')
    if (file.parent/rawfile).exists() and expected:require(sha_file(file.parent/rawfile)==expected,'local audio mismatch')
   url=(None if t.get('url')==rawfile else t.get('url')) or ('https://github.com/Sunya0804/vocab-master/releases/download/'+tag+'/'+rawfile if tag and rawfile else None)
   require(ASSET.fullmatch(url or ''),'missing or invalid immutable Release URL')
   grouped[key].append(dict(url=url,duration=t['duration'],cues=t['cues']))
 for key,new in grouped.items():
  sources=source(repo,ref,key);old=index['shards'].get(key)
  if old:
   require(re.fullmatch(re.escape(key)+r'\.[a-f0-9]{12,64}\.json',old),'invalid old shard name')
   b=(root/old).read_bytes();require(sha(b).startswith(old.split('.')[1]),'old shard digest mismatch')
   existing=json.loads(b);require(existing['schema']==1 and existing['key']==key,'old shard key mismatch')
  else:existing={'schema':1,'key':key,'tracks':[]}
  by_url={t['url']:t for t in existing['tracks']}
  for t in new:
   require(t['url'] not in by_url or t==by_url[t['url']],'mutated immutable audio metadata: '+t['url']);by_url[t['url']]=t
  seen=set()
  for url,t in by_url.items():
   require(ASSET.fullmatch(url) and math.isfinite(t['duration']) and t['duration']>0 and t['cues'],'invalid track')
   end=0
   for c in t['cues']:
    id=c['id'];require(id not in seen and id in sources,'duplicate or unknown cue: '+id)
    h,no,group,numlines=sources[id];require(c['sourceHash']==h and (no is None or no==c['number']),'source changed: '+id)
    require(span([c['start'],c['end']],end,t['duration']+.08),'bad cue: '+id);seen.add(id);end=c['end']
    require(group==('passage' in c) and group==('questions' in c),'bad question type: '+id)
    if group:
     require(len(c['questions'])==3 and span(c['passage'],c['start'],end),'bad passage: '+id)
     low=c['passage'][1]
     for bounds in c['questions']:require(span(bounds,low,end),'question overlap: '+id);low=bounds[1]
    if 'lines' in c:
     require(len(c['lines'])==numlines,'wrong number of lines: '+id);low=c['start']
     for bounds in c['lines']:require(span(bounds,low,end),'line overlap: '+id);low=bounds[1]
  existing['tracks']=[by_url[u] for u in sorted(by_url)];b=pack(existing)+b'\n';name=key+'.'+sha(b)[:20]+'.json'
  write(root/name,b);index['shards'][key]=name
  print(f'{key}: {len(seen)} / {len(sources)} source-matched cues; {name}')
 write(idx,pack(index)+b'\n')
if __name__=='__main__':
 a=argparse.ArgumentParser(description=__doc__);a.add_argument('inputs',nargs='+',type=Path);a.add_argument('--repo',type=Path,default=Path('.'));a.add_argument('--ref',help='optional verified git ref to read bank blobs from');a.add_argument('--out',type=Path,default=Path('audio/catalog'));a.add_argument('--tag',help='release tag for local tracks that only specify a filename');a=a.parse_args();require(not a.tag or TAG.fullmatch(a.tag),'bad tag');build(a.out,a.repo,a.ref,a.inputs,a.tag)
