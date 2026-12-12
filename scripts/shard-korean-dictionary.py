#!/usr/bin/env python3
"""Write compact Korean Wiktionary gloss groups as content-addressed gzip shards."""
import argparse,collections,gzip,hashlib,json,pathlib
p=argparse.ArgumentParser()
p.add_argument('normalized',type=pathlib.Path)
p.add_argument('output',type=pathlib.Path)
a=p.parse_args()
with gzip.open(a.normalized,'rt',encoding='utf-8') as f:
 rows=json.load(f)
groups=('abc','def','ghi','jklm','nop','qrs','tuvw','xyz','other')
def bucket(word):
 c=word[0].lower()
 return next((group for group in groups[:-1] if len(c)==1 and c in group),'other')
buckets=collections.defaultdict(dict)
for word,record in rows.items():
 if word and record:buckets[bucket(word)][word]=record
a.output.mkdir(parents=True,exist_ok=True)
manifest={'version':1,'source':'2026-11-01','words':len(rows),'files':{}}
for group,entries in buckets.items():
 blob=gzip.compress(json.dumps(entries,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode(),mtime=0)
 name='ko-en-'+hashlib.sha256(blob).hexdigest()[:12]+'.json.gz'
 (a.output/name).write_bytes(blob)
 manifest['files'][group]=name
(a.output/'ko-index.json').write_text(json.dumps(manifest,sort_keys=True,separators=(',',':'))+'\n')
print(len(rows),sum(len(v) for v in buckets.values()),len(buckets),sum(x.stat().st_size for x in a.output.glob('ko-en-*.gz')))
