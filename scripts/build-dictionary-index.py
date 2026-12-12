#!/usr/bin/env python3
"""Reduce the full Kaikki English JSONL to lossless indexed headwords and sourced Korean link glosses."""
import argparse, collections, gzip, hashlib, json, pathlib, re, unicodedata
P=argparse.ArgumentParser()
P.add_argument('dump',type=pathlib.Path)
P.add_argument('output',type=pathlib.Path)
P.add_argument('--source',default='2026-10-01')
a=P.parse_args()
rows={}
stats=collections.Counter()
wordspace=re.compile(r'\s+')
hangul=re.compile(r'[가-힣]')
def clean(x):
 return wordspace.sub(' ',unicodedata.normalize('NFC',x).strip().replace('’',"'").replace('‘',"'"))
def latin(c):
 return c.isascii() and c.isalpha() or 'LATIN' in unicodedata.name(c,'')
def indexable(word):
 return 0<len(word)<=70 and latin(word[0]) and all(latin(c) or c.isdecimal() or c in " '-‐." or unicodedata.category(c).startswith('M') for c in word)
def sense_tagged(obj):
 return any(tag in ('slang','Internet-slang','internet slang') for s in obj.get('senses',[]) for tag in s.get('tags',[]))
def korean(obj):
 out=set()
 for t in obj.get('translations',()):
  if t.get('code',t.get('lang_code'))!='ko': continue
  k=t.get('word')
  if isinstance(k,str) and 0<len(k)<61 and hangul.search(k):
   out.add(clean(k))
 return out
op=gzip.open if a.dump.name.endswith('.gz') else open
with op(a.dump,'rb') as f:
 for raw in f:
  data=json.loads(raw)
  stats['rows']+=1
  if data.get('lang_code')!='en' or not isinstance(data.get('word'),str):
   stats['other']+=1
   continue
  original=clean(data['word'])
  if not original:
   stats['empty']+=1
   continue
  # Preserve every English headword in the source tally; only omit entries
  # the text search cannot send (symbol-only titles, e.g. emoji and braille).
  if not indexable(original):
   stats['not_indexable']+=1
   continue
  flags=int(sense_tagged(data))
  terms=korean(data)
  if original in rows:
   old,meaning=rows[original];meaning.update(terms)
   rows[original]=(flags|old,meaning)
  else:
   rows[original]=(flags,terms)
# A lowercased ASCII first-character path on most words; extended Latin gets its own compact bucket.
def bucket(w):
 c=w[0].lower()
 return c if len(c)==1 and 'a'<=c<='z' else 'other'
def dumps(x):
 return json.dumps(x,ensure_ascii=False,separators=(',',':')).encode('utf-8')
group=collections.defaultdict(list)
for word,(flag,ko) in rows.items():
 group[bucket(word)].append([word,flag,' · '.join(sorted(ko)[:5])])
a.output.mkdir(parents=True,exist_ok=True)
initial={}
shards={}
popular={}
for package in ['toeic','suneung','teps']:
 source=pathlib.Path(__file__).resolve().parents[1] / 'packages' / f'{package}.json'
 for row in json.loads(source.read_text())['words']:
  term=row[0]
  if term not in rows or ' ' in term or len(term)>13: continue
  key=bucket(term)
  if len(popular.setdefault(key,[]))<16 and term not in popular[key]:
   popular[key].append(term)
for letter,items in sorted(group.items()):
 items.sort(key=lambda row:(row[0].lower(),row[0]))
 initial[letter]=[ [w,*rows[w][:1],' · '.join(sorted(rows[w][1])[:3])] for w in popular.get(letter,[])[:12]]
 if not initial[letter]:initial[letter]=items[:8]
 # Never ship half a letter for a query: a manifest maps each adjacent range
 # to content-hashed gzip assets and the client loads the overlapping ranges.
 shards[letter]=[]
 rest=items
 while rest:
  size=min(20000,len(rest))
  while True:
   part=rest[:size]
   blob=gzip.compress(dumps(part),compresslevel=9,mtime=0)
   if len(blob)<=190000 or size<=1200:break
   size=max(1200,int(size*.72))
  digest=hashlib.sha256(blob).hexdigest()[:12]
  path=f'{letter}-{digest}.json.gz'
  (a.output/path).write_bytes(blob)
  shards[letter].append([part[0][0].lower(),part[-1][0].lower(),path,len(part)])
  rest=rest[size:]
manifest={'version':1,'source':a.source,'words':len(rows),'inputRows':stats['rows'],
 'notIndexableRows':stats['not_indexable'],'withKorean':sum(bool(k) for _,k in rows.values()),'slangTitles':sum(f for f,_ in rows.values()),
 'initial':initial,'shards':shards}
(a.output/'index.json').write_bytes(dumps(manifest)+b'\n')
print(json.dumps({**{k:v for k,v in manifest.items() if k not in ('initial','shards')},
 'files':sum(map(len,shards.values())),
 'bytes':sum(x.stat().st_size for x in a.output.iterdir()),'reading':dict(stats)},ensure_ascii=False))
