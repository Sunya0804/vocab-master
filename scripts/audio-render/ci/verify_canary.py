"""Used by the ONE publicly hosted release build; no auth, login or side effects on GitHub."""
import hashlib, json, os, re, subprocess, sys, time
from pathlib import Path
from types import SimpleNamespace
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import render_en as r
from verify_en import check

OWNER="Sunya0804/vocab-master"
BASE="https://github.com/"+OWNER+"/releases/download/"
API="https://api.github.com/repos/"+OWNER+"/releases/tags/"
BANK="e637d0e9fca43ac60f04b8a7e3d1ef82f5647b85"
TAG="audio-canary-en-p1-0857-0864-v1"
KEY="en-practice-1-0857-0864"
DIG=re.compile(r"[0-9a-f]{64}")
PREFIX=re.compile(KEY+r"-[0-9a-f]{16}\.mp3")
OUT=Path("out")
def ensure(v, msg):
    if not v: raise ValueError(msg)
def get(url,limit,ran=False):
    h={"User-Agent":"vocab-master-release-canary"}
    if ran: h["Range"]="bytes=0-63"
    with urlopen(Request(url,headers=h), timeout=35) as resp:
        data=resp.read(limit+1)
        ensure(len(data)<=limit,"oversize")
        if ran: ensure(resp.status==206 and len(data)==64 and re.fullmatch(r"bytes 0-63/\d+",resp.headers.get("Content-Range","")),"invalid byte-range")
        return data
def release(tag):
    ensure(re.fullmatch(r"[a-zA-Z0-9._-]+",tag),"release tag")
    try: return json.loads(get(API+tag,3_000_000))
    except HTTPError as e:
        if e.code!=404:raise
        return None
def source():
    raw,bh=r.getdata(SimpleNamespace(mode="practice",index=1,repo="src",revision=BANK))
    desired=[(x["id"],h) for p,x,n,c,h in list(r.units(raw,"practice",1))[856:864]]
    current,_=r.getdata(SimpleNamespace(mode="practice",index=1,repo="src",revision=os.environ["GITHUB_SHA"]))
    now=[(x["id"],h) for p,x,n,c,h in list(r.units(current,"practice",1))[856:864]]
    ensure(len(desired)==8 and desired==now,"source changed in current default branch; do not publish")
    return bh,desired
def proof(meta, folder, remote=False):
    bankhash,desired=source()
    ensure(meta.get("revision")==BANK and meta.get("bankSha256")==bankhash and meta.get("key")=="en-practice-1" and len(meta.get("tracks",[]))==1,"revision/key")
    t,=meta["tracks"]; f=t["file"]; sha=t["sha256"]
    ensure(DIG.fullmatch(sha) and f==KEY+"-"+sha[:16]+".mp3","unsafe or inconsistent filename")
    ensure([(x["id"],x["sourceHash"]) for x in t["cues"]]==desired, "wrong/incomplete cues")
    if remote:
        url=t["url"]; ensure(re.fullmatch(re.escape(BASE)+r"[a-zA-Z0-9._-]+/"+re.escape(f),url),"remote source")
        raw=get(url,4_000_000)
        ensure(len(raw)>64 and hashlib.sha256(raw).hexdigest()==sha,"wrong bytes")
        ensure(get(url,64,True)==raw[:64],"range mismatch")
        (folder/f).write_bytes(raw)
    path=folder/(KEY+".json"); path.write_text(json.dumps(meta))
    ensure(check(path,"src")==8,"audio format/cues")
    Path("report.txt").write_text(f"{'Verified remote immutable bytes + byte-range' if remote else 'Verified locally; NOT published'}: {f}, 8 exact source cues, SHA256 {sha}. App activation is separate.\n")
def published():
    rel=release(TAG)
    if rel:
        ensure(not rel.get("draft"),"canary release draft")
        byname={a["name"]:a for a in rel["assets"]}; candidates=[n for n in byname if PREFIX.fullmatch(n)]
        if candidates or KEY+".json" in byname:
            ensure(len(candidates)==1 and KEY+".json" in byname,"partial or conflicting release; inspect manually; never clobber")
            m=json.loads(get(BASE+TAG+"/"+KEY+".json",150_000))
            ensure(m["tracks"][0]["url"]==BASE+TAG+"/"+candidates[0],"manifest/asset mismatch")
            return m
    # A prior normal release might already have published the same pack.
    def show(path): return json.loads(subprocess.check_output(["git","-C","src","show",os.environ["GITHUB_SHA"]+":audio/catalog/"+path]))
    index=show("index.json"); slot=index["shards"].get("en-practice-1")
    if not slot: return None
    ensure(re.fullmatch(r"en-practice-1\.[0-9a-f]{20}\.json",slot),"unsafe catalogue filename")
    cat=show(slot); bh,desired=source(); targets={i for i,h in desired}
    hits=[t for t in cat["tracks"] if targets.intersection(c["id"] for c in t["cues"])]
    if not hits:return None
    ensure(len(hits)==1,"overlap across tracks; inspect manually")
    t=dict(hits[0]); url=t["url"]; ensure(url.startswith(BASE),"unexpected host")
    seg=url[len(BASE):].split("/"); ensure(len(seg)==2 and PREFIX.fullmatch(seg[1]),"conflicting track")
    prior=release(seg[0]); ensure(prior and not prior["draft"],"origin not public")
    row=next((a for a in prior["assets"] if a["name"]==seg[1]),None)
    ensure(row and row.get("digest") and row["digest"].startswith("sha256:"),"missing GitHub source digest")
    t.update(file=seg[1],sha256=row["digest"][7:])
    return dict(schema=1,key="en-practice-1",revision=BANK,bankSha256=bh,tracks=[t])
def main():
    mode=sys.argv[1]; ensure(mode in ("local","lookup","require-remote"),"bad subcommand")
    if mode=="local": proof(json.loads((OUT/(KEY+".json")).read_text()), OUT);return
    meta=published()
    if mode=="require-remote" and not meta:
        time.sleep(4); meta=published()
    if not meta:
        ensure(mode=="lookup","missing published pair")
        return
    folder=Path("verified"); folder.mkdir(exist_ok=True); proof(meta,folder,True)
    with open(os.environ["GITHUB_ENV"],"a") as f:print("CANARY_EXISTS=true",file=f)
if __name__=="__main__":main()
