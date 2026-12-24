"""Pack reviewed TOEFL/TEPS banks into independently loaded, pinned form files.
Usage: python scripts/english-exams/pack.py /path/to/reviewed/ready
No reviewer notes, account data, recordings, or existing audio are published.
"""
from pathlib import Path
import hashlib, json, sys

root = Path(__file__).resolve().parents[2]
src = Path(sys.argv[1])
digest = lambda b: hashlib.sha256(b).hexdigest()
manifest = json.loads((src/'manifest.json').read_bytes())
assert digest((src/'manifest.json').read_bytes()) == '9fd6c8d06c38e4e36fd7fd8937ef14bc78be54ea407d80999aa1e8b55b66511d'
corpus = manifest['corpusCanonicalSha256']
encode = lambda obj: json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode()
section_counts = {'toefl': {'reading':50,'listening':47,'writing':12,'speaking':11}, 'teps': {'listening':40,'vocabulary':30,'grammar':30,'reading':35}}
meta = {'corpus':corpus,'banks':{},'forms':{}}
ids=set()
for exam, sections in section_counts.items():
    banks={}
    for sec,count in sections.items():
        name=exam+'-'+sec
        path='banks/'+name+'.json'
        raw=(src/path).read_bytes()
        assert digest(raw)==manifest['files'][path]['sha256']
        meta['banks'][name]=digest(raw)
        banks[sec]={f['formId']:f['items'] for f in json.loads(raw)['forms']}
        assert len(banks[sec])==20
    for num in range(1,21):
        form=f'{num:02}'
        sections_out={}
        for sec,count in sections.items():
            items=banks[sec][form]
            assert len(items)==count
            public=[]
            for q in items:
                assert q['id'] not in ids
                ids.add(q['id'])
                public.append({k:v for k,v in q.items() if k not in ('reviewEvidence','normalizationKo')})
            sections_out[sec]=public
        body=encode({'schema':1,'corpus':corpus,'exam':exam,'formId':form,'sections':sections_out})+b'\n'
        hash_=digest(body)
        output=root/'questions/english-exams/v1'/exam/f'{form}.{hash_[:16]}.json'
        output.parent.mkdir(parents=True,exist_ok=True)
        output.write_bytes(body)
        meta['forms'][exam+'-'+form]=hash_
assert len(ids)==5100
(root/'js/english-exam-content.js').write_text("/* Generated from the reviewed form bundle; source integrity pins only. */\nwindow.EnglishExamContent = Object.freeze("+encode(meta).decode()+");\n")
print('Packed',len(meta['forms']),'forms;',len(ids),'items.')
