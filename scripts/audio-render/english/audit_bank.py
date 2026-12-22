"""Independent read-only corpus inventory, staged coverage and suspicious source screening.
Flags merit human inspection, not automatic replacements. No remote or app writes.
"""
from collections import Counter
import json,re
from types import SimpleNamespace
import render_en as R
def main():
 import argparse
 ap=argparse.ArgumentParser();ap.add_argument('--repo',default='/tmp/vm-audio-integrate');ap.add_argument('--revision',default='e637d0e9fca43ac60f04b8a7e3d1ef82f5647b85');a=ap.parse_args()
 counts,issues,roles=Counter(),Counter(),Counter();sample={}; seen=set(); longest=('',0)
 for a.mode,stop in [('mock',300),('practice',4)]:
  for a.index in range(1,stop+1):
   data,bh=R.getdata(a)
   for part,x,n,ch,h in R.units(data,a.mode,a.index):
    key=(a.mode,a.index,x['id']);assert key not in seen;seen.add(key)
    counts[(a.mode,part,'units')]+=1;counts[(a.mode,part,'questions')]+=len(x.get('questions',[1]))
    for text,sp,context,g,typ in R.lines(part,x,n,ch,a.mode):
     assert text.strip() and sp in R.cast(x['id'])
     roles[sp]+=1
     if len(text)>longest[1]:longest=(key,len(text))
     for rule,rx in [('stage',r'\[(?:[Ss]ound|[Mm]usic|[Bb]eep|[Pp]ause|[Ll]aughter|[Mm]ale|[Ff]emale)\b'),('korean',r'[가-힣]'),('xml',r'</?[A-Za-z][^>]+>'),('markdown',r'\*\*[^*]+\*\*')]:
      if re.search(rx,text):issues[rule]+=1;sample.setdefault(rule,(key,text[:120]))
 print(json.dumps({'counts':{'/'.join(map(str,k)):v for k,v in sorted(counts.items())},'uniqueUnits':len(seen),'speakerRows':roles,'flagCounts':issues,'flagExamples':sample,'longestUtterance':longest},ensure_ascii=False,indent=2))
if __name__=='__main__':main()
