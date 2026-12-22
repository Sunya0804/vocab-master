"""Run against the pinned source corpus; does no synthesis."""
import collections,json,sys
from render_de import P,LEVELS,turns,plan,rowhash
def run(bank):
 total=groups=items=0;rules=collections.Counter();seen={}
 for m in ['mock','practice']:
  for l in LEVELS:
   b=json.loads((bank/'questions'/('german-exam' if m=='mock' else 'german-practice')/'v2'/(l+'.json')).read_bytes())
   total+=len(b['rounds'])
   for j,rd in enumerate(b['rounds'],1):
    key=f'de-{m}-{l}-{j}'
    for i,g in enumerate(rd['listen'],1):
     groups+=1;items+=len(g['items']);assert rowhash(g) not in seen or seen[rowhash(g)]!=(key,i)
     seen[rowhash(g)]=(key,i);rule,s=plan(g,l,key+str(i));rules[rule]+=1
     ac={r:v for r,v,t in s}
     assert len(ac)==len(set(ac.values())) and all(v==ac[r] and t.strip() for r,v,t in s)
     assert len(s)==1 or rule in ('reviewed-interview','marked-two-way','A1-authored-turns','speaker-labels')
     assert g['plays'] in [1,2]
 assert (total,groups,items)==(640,6144,16400)
 assert (rules['reviewed-interview'],rules['unresolved-preserve-text'])==(12,0)
 print('PASS',total,'sets',groups,'groups',items,'items',dict(rules))
if __name__=='__main__':run(P(sys.argv[1]))
