#!/usr/bin/env python3
"""Rebuild/check supplemental English meanings and a reproducible full-inventory candidate ledger, offline."""
import argparse, collections, hashlib, gzip, json, re, sys, unicodedata
from pathlib import Path
sets=('toeic','suneung','teps')
pset=set('명동형부접전감대')
def norm(s):return unicodedata.normalize('NFKC',s).lower().replace('’',"'").strip()
def nko(s):return re.sub(r'[^가-힣a-z0-9]+','',norm(s))
def pieces(s):return [nko(x) for x in re.split(r'[;,·]',s) if nko(x)]
def similar(k,markers,old):
 bits=pieces(old); target=nko(old)
 bare=re.sub(r'\([^()]*\)', '', k).strip()
 if bare!=k and nko(bare) in bits:return True
 items=markers.split('|')
 exact={nko(x[:-1]) for x in items if x.endswith('@')}
 for x in [k,*items]:
  token=nko(x)
  if token in exact:
   if token in bits:return True
   continue
  if not token:continue
  if token in bits or (len(token)>=3 and any(token in word for word in bits)):return True
 return False
def summarize_pos(proj,ps,change):
 return ','.join(p for p,(ct,tags,second)in proj.items()if p not in ps|change)
def main():
 ap=argparse.ArgumentParser()
 ap.add_argument('--repo',type=Path,default=Path(__file__).resolve().parents[2])
 ap.add_argument('--assets',type=Path,default=None,help='audit assets root (docs/lexical-audit)')
 ap.add_argument('--check',action='store_true')
 a=ap.parse_args(); r=a.repo; d=a.assets or r/'docs/lexical-audit'
 setsdata={s:json.loads((r/'packages'/f'{s}.json').read_text())['words'] for s in sets}
 packs,records={},collections.defaultdict(list);heads=set()
 for s,rows in setsdata.items():
  for i,w in enumerate(rows):
   head=norm(w[0]);heads.add(head)
   assert len(w)>=5 and all(isinstance(x,str)for x in w[:5]),(s,i)
   records[head].append((s,i,w))
 proj={}
 for line in (d/'en/wordnet-index.tsv').read_text().splitlines()[1:]:
  h,p=line.split('\t')
  assert h not in proj
  proj[h]={z[0]:tuple(map(int,z[2:].split(','))) for z in p.split(';')} if p!='-' else {}
 if set(proj)!=heads:raise ValueError('Headword inventory changed: reproject WordNet (do not assume unseen words have no senses).')
 cur=collections.defaultdict(list)
 for line in (d/'en/reviewed.tsv').read_text().splitlines()[1:]:
  fields=line.split('\t')
  if not 4<=len(fields)<=7:raise ValueError(f'Invalid reviewed TSV row: {line!r}')
  src,h,p,k,m,e,ek=fields+['']*(7-len(fields))
  if norm(h)not in records or p not in pset or not k.strip() or bool(e)!=bool(ek):raise ValueError((h,p,k,e,ek))
  cur[norm(h)].append((src,p,k,m,e,ek))
 ledger=['package\tindex\thead\tbase_POS\tbase_gloss\twordnet\toverlay_count\tmissing_POS_after\tmulti_sense_in_named_POS\treview']
 cnt=collections.Counter(); stats={};outHeads=set(); coverage=collections.Counter(); addedSources=collections.Counter(); tagged_after=set(); poly_after=set()
 for s,rows in setsdata.items():
  result={};cat=collections.Counter()
  for i,w in enumerate(rows):
   h=norm(w[0]); pos=set(w[2].split('/')); choices=[]; bypos=collections.defaultdict(list); pr=proj[h];category='indexed' if pr else ('unmatched-phrase' if ' 'in h else'unmatched-single')
   cat[category]+=1
   for source,p,k,m,e,ek in cur.get(h,[]):
    if source=='native' and p in pos: continue  # reviewed native suggestions only bridge a genuinely absent POS
    if p in pos and similar(k,m,w[1]):continue
    if any(similar(k,m,old) or similar(old,oldm,k) for old,oldm in bypos[p]):continue
    bypos[p].append((k,m));choices.append([p,k,e,ek]);addedSources[source]+=1
   cs=set(bypos);diff=summarize_pos(pr,pos,cs)
   unresolved=[p for p in pr if p not in pos|cs and pr[p][1]>0]
   if unresolved:tagged_after.update((h,p) for p in unresolved)
   polys=[p for p in pr if p in pos|cs and pr[p][0]>1]
   poly_after.update((h,p) for p in polys)
   if choices:
    result[str(i)]={'head':w[0],'gloss':w[1],'pos':w[2],'senses':choices}
    cat['changed']+=1;cat['additional_senses']+=len(choices);outHeads.add(h)
   if diff:cat['possible_additional_POS']+=1
   if unresolved:cat['possible_additional_tagged_POS']+=1
   if polys:cat['within_POS_multiple_synsets']+=1
   status='/'.join(filter(None,[('supplemented' if choices else 'screened'),('POS-candidate' if diff else ''),('within-POS-candidate' if polys else''),('no-reference-match' if not pr else '')]))
   ledger.append('\t'.join(map(str,[s,i,w[0],w[2],w[1],category,len(choices),diff,','.join(polys),status])))
  packs[s]=result;stats[s]=dict(cat)
 summary={'rows':sum(map(len,setsdata.values())),'distinct_heads':len(heads),'multiword_heads':sum(' 'in h for h in heads),'indexed_heads':sum(bool(proj[h])for h in heads),'unmatched_heads':sum(not proj[h]for h in heads),'corrected_heads':len(outHeads),'new_meanings_across_rows':sum(addedSources.values()),'distinct_tagged_missing_head_pos_remaining_in_at_least_one_package':len(tagged_after),'non_unique_within_POS_signals_not_exhaustive_semantic_labels':len(poly_after),'by_package':stats,'added_by_input':dict(addedSources)}
 def dump(o):return json.dumps(o,ensure_ascii=False,indent=2)+'\n'
 def writ(path,txt):
  if a.check:
   if not path.exists() or path.read_text()!=txt:raise ValueError(f'Generated audit drift: {path}')
  else: path.write_text(txt)
 # One line per card: smaller enough for review and reproducible diffs.
 text='{\n'+',\n'.join('  '+json.dumps(s)+': {\n'+',\n'.join('    '+json.dumps(i)+': '+json.dumps(rec,ensure_ascii=False,separators=(',',':'))for i,rec in rs.items())+'\n  }'for s,rs in packs.items())+'\n}\n'
 writ(d/'en-additions.json',text)
 ledger_path=d/'en/inventory.tsv.gz'; payload=('\n'.join(ledger)+'\n').encode('utf-8')
 if a.check:
  if not ledger_path.exists() or gzip.decompress(ledger_path.read_bytes())!=payload:raise ValueError('Generated compressed ledger drift')
 else:
  with ledger_path.open('wb') as raw:
   with gzip.GzipFile(filename='', mode='wb', fileobj=raw,mtime=0,compresslevel=9) as gz:gz.write(payload)
 writ(d/'en/summary.json',dump(summary))
 print(dump(summary))
if __name__=='__main__':main()
