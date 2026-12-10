#!/usr/bin/env python3
"""Independent data-contract + regression smoke tests (no network, no package edits)."""
import argparse,csv,gzip,io,json
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--repo',type=Path,default=Path(__file__).resolve().parents[2]);ap.add_argument('--assets',type=Path);a=ap.parse_args()
d=a.assets or a.repo/'docs/lexical-audit'
sets=('toeic','suneung','teps')
packs={s:json.loads((a.repo/'packages'/f'{s}.json').read_text())['words']for s in sets}
over=json.loads((d/'en-additions.json').read_text())
ledger=list(csv.DictReader(gzip.open(d/'en/inventory.tsv.gz','rt',encoding='utf8'),delimiter='\t'))
assert set(over)==set(sets) and len(ledger)==sum(map(len,packs.values()))
allkeys=set()
for row in ledger:
 s,i=row['package'],int(row['index']); assert (s,i)not in allkeys;allkeys.add((s,i))
 w=packs[s][i];assert [row['head'],row['base_gloss'],row['base_POS']]==[w[0],w[1],w[2]]
 assert int(row['overlay_count'])==len(over[s].get(str(i),{}).get('senses',[]))
for s,byindex in over.items():
 for i,rec in byindex.items():
  w=packs[s][int(i)];assert [rec['head'],rec['gloss'],rec['pos']]==w[:3],(s,i)
  senses=rec['senses']; assert len(senses)==len({(p,k) for p,k,*_ in senses})>0
  for p,k,e,ek in senses:
   assert p in ('명','동','형','부','접','전','감','대') and len(k.strip())>0 and bool(e.strip())==bool(ek.strip())
   assert any('가'<=c<='힣' for c in k) and (not ek or any('가'<=c<='힣' for c in ek)),(s,i,p,k,e,ek)
def meanings(s,h):
 i=next(i for i,w in enumerate(packs[s])if w[0]==h)
 return over[s].get(str(i),{}).get('senses',[])
assert packs['toeic'][36][:3]==['bottle','병에 담다','동']
assert ('명','병')in{(p,k)for p,k,*_ in meanings('toeic','bottle')}
assert ('동','병에 담다')in{(p,k)for p,k,*_ in meanings('suneung','bottle')}
assert all(e and ek for s in ('toeic','suneung')for _,_,e,ek in meanings(s,'bottle'))
assert not any('낳다' in k for _,k,*_ in meanings('suneung','bear'))
assert any(p=='명'and'전하'in k for p,k,*_ in meanings('suneung','charge'))
assert any(p=='동'and'충전'in k for p,k,*_ in meanings('toeic','charge'))
assert any(p=='명'and'물고기 떼'in k for p,k,*_ in meanings('suneung','school'))
assert any('할인'in k for _,k,*_ in meanings('toeic','on sale'))
assert not any(p=='명'and k=='추상적인' for rs in over.values() for r in rs.values() for p,k,*_ in r['senses'])
assert not any(p=='형'and '폴란드' in k for rs in over.values() for r in rs.values() if r['head']=='polish'for p,k,*_ in r['senses'])
print('PASS',len(ledger),'unchanged identities and counts; all guarded rows, POS, Korean fields, concrete lexical and duplicate-suppression regressions')
