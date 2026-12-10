#!/usr/bin/env python3
"""Network-free corpus audit. Usage and pinned dictionary URLs: docs/reviews/german-lexicon/README.md."""
import argparse, collections, csv, hashlib, json, pathlib, re, sqlite3
ROOT = pathlib.Path(__file__).resolve().parents[1]
LEVELS = 'a1 a2 b1 b2 c1 c2'.split()
POS = {'Adjektiv':'형', 'Adverb':'부', 'Präposition':'전', 'Subjunktion':'접',
       'Konjunktion':'접', 'Verb':'동', 'Substantiv':'명', 'Partikel':'조', 'Interjektion':'감'}
def checked(path, value):
    if hashlib.sha256(path.read_bytes()).hexdigest()!=value: raise ValueError(f'Unexpected reference hash: {path}')
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('wikdict',type=pathlib.Path);p.add_argument('nouns',type=pathlib.Path)
    p.add_argument('output',type=pathlib.Path); a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True)
    checked(a.wikdict,'f5851d2f49cf4be6b4526ab4f909cee030598f566f0b34a9cbf4990fd9d2d60b')
    checked(a.nouns,'7b34ca76bb753fa5d3d2b683ecc987824ae874b375ac999a797074fafba2768e')
    packs=[json.loads((ROOT/f'packages/german-{i}.json').read_text()) for i in LEVELS];d=packs[-1]
    for i,pkg in enumerate(packs):
        assert pkg['words']==d['words'][:len(pkg['words'])]
        assert all(d['wordInfo'][h]==v for h,v in pkg['wordInfo'].items())
    assert len(set(r[0] for r in d['words']))==len(d['words'])
    nouns=collections.defaultdict(list); lexical=collections.defaultdict(set); vocab=collections.defaultdict(set)
    with a.nouns.open(encoding='utf-8',newline='') as f:
        for r in csv.DictReader(f):nouns[r['lemma']].append(r)
    with sqlite3.connect(a.wikdict.resolve().as_uri()+'?mode=ro',uri=True) as c:
        for h,entry,sense in c.execute('SELECT written_rep,lexentry,sense_num FROM translation WHERE is_good=1'):
            lexical[h].add((entry,sense))
            pieces=entry.split('__')
            if len(pieces)>1 and pieces[1] in POS:vocab[h].add(POS[pieces[1]])
    cnt=collections.Counter();stat=collections.Counter(); bare_heads=collections.defaultdict(list)
    out=[]
    for idx,w in enumerate(d['words']):
        head,g,pos=w[:3]; info=d['wordInfo'][head];art=info.get('article')
        bare=head[len(art)+1:] if art and head.startswith(art+' ') else head
        if art and not info.get('pluralOnly'):bare_heads[bare].append(head)
        entries=lexical[bare]; extras=sorted(vocab[bare]-set(pos.split('/')))
        # No automatic card edits: examples include gehören/gehört, measurement units, and regional senses.
        cnt['dictionary_head_match']+=bool(entries);cnt['multiple_external_senses']+=len(entries)>1
        cnt['different_external_pos']+=bool(extras)
        current_pl=set(info.get('plural',[])); num='not-article'
        if info.get('pluralOnly'):num='plural-only-kept'
        elif art:
            rows=nouns[bare];genus={'der':'m','die':'f','das':'n'}.get(art)
            refs=[r for r in rows if any(v==genus for k,v in r.items() if k.startswith('genus'))]
            pp={v for r in refs for k,v in r.items() if k.startswith('nominativ plural') and v and v not in ('–','—','-')}
            if not rows:num='unmatched-lemma'
            elif not refs:num='check-gender-or-declension'
            elif current_pl and pp and not current_pl&pp:num='compare-different-plurals'
            elif current_pl and pp and current_pl-pp:num='compare-variant'
            elif not current_pl and not info.get('singularOnly') and pp:num='reference-has-plural-check-sense'
            elif current_pl and not pp:num='reference-lacks-plural'
            else:num='no-flag-or-not-applicable'
        stat[num]+=1
        out.append([idx,info['cefr'],head,pos,len(entries),'/'.join(extras),num])
    with (a.output/'census.tsv').open('w',encoding='utf-8',newline='') as f:
        wr=csv.writer(f,delimiter='\t',lineterminator='\n')
        wr.writerow(['c2_index','first_level','exact_card','card_pos','external_sense_ids','candidate_extra_pos','noun_check'])
        wr.writerows(out)
    summary={'packageRows':{p['id']:len(p['words']) for p in packs},'totalPositions':sum(len(p['words']) for p in packs),
             'uniqueCards':len(out),'cardinfo':dict(sorted(collections.Counter(k for v in d['wordInfo'].values() for k in v).items())),
             'differentArticleGroups':sum(len(v)>1 for v in bare_heads.values()),
             'lexicalComparison':dict(cnt),'nounComparison':dict(sorted(stat.items()))}
    (a.output/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(summary,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
