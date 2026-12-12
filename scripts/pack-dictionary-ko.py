#!/usr/bin/env python3
"""Add validated English Wiktionary gloss/example translations to immutable search packs.

Run from the repository root: python scripts/pack-dictionary-ko.py reviewed.jsonl ...
The default output is data/english-dictionary/auto. No private notes or identifiers
are shipped. Rerunning an unchanged import is idempotent; conflicting text fails.
"""
import argparse, collections, base64, gzip, hashlib, json, os, pathlib, re, unicodedata

ROOT = pathlib.Path(__file__).resolve().parents[1]
DATA = ROOT / 'data' / 'english-dictionary'
SPACE = re.compile(r'[\x09-\x0d \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+')
META = re.compile(r'https?://|\bwww\.|\b(?:ISBN|OCLC|ISSN|DOI)\b|\[\s*(?:…|\.\.\.)\s*\]|\{\{|\}\}|<[^>]*>|\[\[|\]\]|^\s*\d{3,4}[,:]|\s+―\s+', re.I)
SAFE_FILE = re.compile(r'ko-auto-[a-f0-9]{16}\.json\.gz')
BUCKETS, LIMIT, ROUTE_LIMIT = 8, 110000, 75000

def norm(s):
    if not isinstance(s, str):
        raise ValueError('expected text')
    return SPACE.sub(' ', unicodedata.normalize('NFC',s)).strip(' ')

def sha(s):
    return hashlib.sha256(s.encode('utf-8')).hexdigest()

def head(s):
    return norm(s).replace('’',"'").replace('‘',"'")

def digest(w):
    return hashlib.sha256(w.lower().encode('utf-8')).digest()

def marks(d, size):
    # Independent 32-bit digest slices. 20 bits/key, 8 probes, exact lookup follows.
    return [int.from_bytes(d[j:j+4], 'big') % size for j in range(0,32,4)]

def routing(records):
    bits = bytearray(max(8, (20*len(records)+7)//8))
    for w in records:
        for i in marks(digest(w), len(bits)*8):
            bits[i//8] |= 1 << (i%8)
    return base64.b64encode(bits).decode('ascii')

def dump(obj):
    return json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode('utf-8')

def protected():
    path=DATA/'ko-index.json'
    if not path.is_file():
        raise ValueError('Missing Korean Wiktionary manifest')
    for filename in json.loads(path.read_text(encoding='utf-8'))['files'].values():
        for entries in json.loads(gzip.decompress((DATA/filename).read_bytes())).values():
            for entry in entries:
                for en,ko in entry.get('examples',[]):
                    if ko: yield norm(en)

def read_rows(paths, counts):
    saved = set(protected())
    seen = {}
    for path in paths:
        with path.open(encoding='utf-8') as f:
            for n,line in enumerate(f,1):
                if not line.strip():continue
                obj=json.loads(line)
                kind=obj['kind']
                if kind in ('general','polysemy','slang'):kind='gloss'
                text=norm(obj['text'])
                ko=norm(obj['ko'])
                key=sha(kind+'\n'+text)
                if obj.get('id') and obj['id']!=key:
                    raise ValueError(f'{path}:{n}: source digest mismatch')
                if kind not in ('gloss','example') or not text or len(text)>(1200 if kind=='gloss' else 380):
                    raise ValueError(f'{path}:{n}: invalid source')
                if kind=='example' and text in saved:
                    counts['already_bilingual']+=1
                    continue
                if not re.search('[가-힣]',ko) or len(ko)>2400 or META.search(ko) or META.search(text) or obj.get('ref') or obj.get('quotation'):
                    raise ValueError(f'{path}:{n}: not a publishable translation')
                if key in seen and seen[key]!=ko:
                    raise ValueError(f'{path}:{n}: conflicting translations for the same text')
                seen[key]=ko
                for alias in [obj, *obj.get('aliases',[])]:
                    w=head(alias['headword'])
                    pos=norm(alias.get('pos') or 'unknown')
                    if not w or len(w)>250 or len(pos)>60 or not pos:
                        raise ValueError(f'{path}:{n}: invalid headword or part of speech')
                    labels=alias.get('labels') or []
                    if not isinstance(labels,list) or any(not isinstance(t,str) for t in labels):
                        raise ValueError(f'{path}:{n}: invalid labels')
                    labels=sorted(set(t for t in labels if t and len(t)<=80))[:35]
                    yield w, [pos, 'e' if kind=='example' else 'g', text,ko,labels], key
    counts['input_distinct']=len(seen)

def shards(records):
    keys=sorted(records)
    if not keys:return
    # Deterministic boundaries and ≤110 kB compressed; never split a headword.
    pending=[keys[i:i+1200] for i in range(0,len(keys),1200)]
    while pending:
        chunk=pending.pop(0)
        subset={k:records[k] for k in chunk}
        encoded=dump(subset)
        blob=gzip.compress(encoded,compresslevel=9,mtime=0)
        if len(blob)>LIMIT or len(encoded)>1600000:
            if len(chunk)==1:raise ValueError('one headword too large')
            mid=len(chunk)//2
            pending[:0]=[chunk[:mid],chunk[mid:]]
            continue
        yield 'ko-auto-'+hashlib.sha256(blob).hexdigest()[:16]+'.json.gz',blob,routing(subset)

def atomic(path,data):
    temp=path.with_name(path.name+'.tmp')
    temp.write_bytes(data)
    os.replace(temp,path)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('files',nargs='+',type=pathlib.Path)
    p.add_argument('--output',type=pathlib.Path,default=DATA/'auto')
    args=p.parse_args()
    out=args.output;out.mkdir(parents=True,exist_ok=True)
    counts=collections.Counter()
    pending=collections.defaultdict(dict)
    for w,row,key in read_rows(args.files,counts):
        b=digest(w)[0]%BUCKETS
        k=(w,row[0],row[1],row[2])
        if k in pending[b] and pending[b][k][0]!=row:
            raise ValueError(f'conflicting input at {w}')
        pending[b][k]=(row,key)
    routes={}
    made=set()
    added=set()
    for b in range(BUCKETS):
        route=out/f'route-{b}.json'
        catalog=json.loads(route.read_text(encoding='utf-8')) if route.exists() else {'version':1,'packs':[]}
        if catalog.get('version')!=1:raise ValueError('unsupported route version')
        # Existing packs are never rewritten. Exact slot identity prevents silent overwrite.
        archived = []
        segments = catalog.get('segments',0)
        for i in range(segments):
            archived.extend(json.loads((out/f'route-{b}-{i}.json').read_bytes())['packs'])
        for filename,_ in archived + catalog['packs']:
            if not SAFE_FILE.fullmatch(filename):raise ValueError('invalid pack filename')
            payload=(out/filename).read_bytes()
            if hashlib.sha256(payload).hexdigest()[:16]!=filename[8:24]:raise ValueError('broken pack '+filename)
            for w,entries in json.loads(gzip.decompress(payload)).items():
                for row in entries:
                    k=(w,row[0],row[1],row[2])
                    if k not in pending[b]:continue
                    if row[3]!=pending[b][k][0][3]:raise ValueError(f'conflicting published translation for {w}')
                    del pending[b][k]
                    counts['existing_slots']+=1
        by_head=collections.defaultdict(list)
        for (w,*_), (row,key) in pending[b].items():
            by_head[w].append(row)
            added.add(key);counts['added_slots']+=1
        for filename,blob,filterbits in shards(by_head):
            made.add(filename)
            atomic(out/filename,blob)
            catalog['packs'].append([filename,filterbits])
            if len(dump(catalog))>ROUTE_LIMIT:
                last=catalog['packs'].pop()
                page=out/f'route-{b}-{segments}.json'
                routes[page]=dump({'version':1,'packs':catalog['packs']})+b'\n'
                segments+=1
                catalog={'version':1,'packs':[last],'segments':segments}
        if by_head or not route.exists():
            routes[route]=dump(catalog)+b'\n'
    for path,blob in routes.items():atomic(path,blob)
    print(json.dumps(dict(counts,added_distinct=len(added),new_packs=len(made),updated_routes=len(routes)),sort_keys=True))

if __name__=='__main__':main()
