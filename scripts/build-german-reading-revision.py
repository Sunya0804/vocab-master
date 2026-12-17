"""Build v3 overlays from independently authored B2 and C2 replacement banks."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
LEVELS = ('a1','a2','b1','b2','c1','c2')
PART = {'b2': 2, 'c2': 3}
MODULES = ('listen','read','write','speak')
MARKER = re.compile(r'\[([1-6])\]')
PART_RE = re.compile(r'^(?:Teil\s+)?([1-5])(?:\.\d+)?\s*[·.:—–-]', re.I)

def read(p):
    return json.loads(p.read_text(encoding='utf8'))

def bank(mode, level):
    return read(ROOT / 'questions' / f'german-{mode}/v2/{level}.json')

def teil(row):
    m = PART_RE.match(row["title"].strip())
    return int(m.group(1)) if m else None

def norm(text):
    return " ".join(re.findall(r"[^\W_]+", unicodedata.normalize('NFKC', text).casefold()))

def paragraph_matches(text):
    return [norm(p) for p in re.split(r'\n\s*\n', text) if p.strip()]

def baseline_indexes():
    old_texts, old_paragraphs, old_answers, old_options = set(), set(), set(), set()
    for mode in ('exam','practice'):
        for level in LEVELS:
            for rnd in bank(mode,level)['rounds']:
                for row in rnd['read']:
                    old_texts.add(norm(row['text']))
                    old_paragraphs.update(paragraph_matches(row['text']))
                    for q in row['items']:
                        old_answers.add(norm(q['options'][q['answer']]))
                        old_options.update(map(norm,q['options']))
    return old_texts, old_paragraphs, old_answers, old_options

def build(paths):
    old_texts, old_paragraphs, old_answers, old_options = baseline_indexes()
    used_texts, used_paragraphs, used_options = set(), set(), set()
    result={}
    for level,p in paths.items():
        before=bank('practice',level)
        after=read(p)
        if len(before['rounds'])!=64 or len(after['rounds'])!=64:
            raise ValueError(f'{level}: expected 64 practice rounds')
        meta=lambda b:{k:v for k,v in b.items() if k!='rounds'}
        if meta(before)!=meta(after):
            raise ValueError(f'{level}: unrequested metadata changes')
        part=PART[level]
        overlay={'revision':'v3','base':'v2','level':level.upper(),'teil':part,'groups':[]}
        positions=Counter()
        for n,(origin,revision) in enumerate(zip(before['rounds'],after['rounds']),1):
            loc=f'{level} {n} Teil {part}'
            if n<=8:
                if origin!=revision:
                    raise ValueError(f'{loc}: original round changed')
                continue
            targets=[i for i,row in enumerate(origin['read']) if teil(row)==part]
            assert len(targets)==1, loc
            index=targets[0]
            row=revision['read'][index]
            untouched={**revision,'read':[origin['read'][i] if i==index else x for i,x in enumerate(revision['read'])]}
            if untouched!=origin or teil(row)!=part:
                raise ValueError(f'{loc}: changes outside targeted section')
            text,rowitems=row['text'],row['items']
            if MARKER.findall(text)!=list('123456') or len(rowitems)!=6:
                raise ValueError(f'{loc}: expected six sequential gaps')
            normalized=norm(text)
            para=paragraph_matches(text)
            if normalized in old_texts|used_texts or any(x in old_paragraphs|used_paragraphs for x in para if len(x.split())>=8):
                raise ValueError(f'{loc}: repeated passage/evidence')
            used_texts.add(normalized)
            used_paragraphs.update(para)
            options=rowitems[0]['options']
            normalized_options=set(map(norm,options))
            if len(options)!=7 or len(normalized_options)!=7 or normalized_options & (used_options|old_options):
                raise ValueError(f'{loc}: repeated or missing candidate sentence')
            for q in rowitems:
                a=q['answer']
                if q['options']!=options or a not in range(7) or not re.search('[가-힣]',q['why']):
                    raise ValueError(f'{loc}: inconsistent option pool, key, or Korean rationale')
                phrase=norm(options[a])
                if phrase in old_answers or (' '+phrase+' ') in (' '+normalized+' '):
                    raise ValueError(f'{loc}: reused answer or answer appears in visible text')
                positions[a]+=1
            if len(set(q['answer'] for q in rowitems))!=6:
                raise ValueError(f'{loc}: repeated correct slot within exercise')
            used_options.update(normalized_options)
            overlay['groups'].append({'n':n,'row':row})
        assert len(overlay['groups'])==56, level
        if max(positions.values())-min(positions.values())>30 or len(positions)!=7:
            raise ValueError(f'{level}: review answer-position balance {positions}')
        result[level]=overlay
        print(f'{level.upper()}: {len(overlay["groups"])} passages / {sum(positions.values())} gaps, indexes {dict(sorted(positions.items()))}')
    return result

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for level in PART:
        p.add_argument(f'--{level}',type=Path,required=True)
    p.add_argument('--out',type=Path,default=ROOT/'questions/german-practice/v3')
    ns=p.parse_args()
    overlays=build({l:getattr(ns,l) for l in PART})
    ns.out.mkdir(parents=True,exist_ok=True)
    for level,overlay in overlays.items():
        (ns.out/f'{level}-reading.json').write_text(json.dumps(overlay,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
