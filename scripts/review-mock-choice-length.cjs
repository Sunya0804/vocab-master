const fs=require('node:fs'),path=require('node:path');
const root=process.argv[2]||path.join(__dirname,'..'), stats={}, nwords=t=>(t.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)||[]).length;
for(let n=1;n<=145;n++){
 const m=JSON.parse(fs.readFileSync(path.join(root,'questions/mock',`mock-${n}.json`),'utf8'));
 for(const [part,entries] of Object.entries(m.parts)){
   const row=stats[part]||={total:0,uniqueLongest:0,longestCorrect:0,uniqueShortest:0,shortestCorrect:0};
   for(const entry of entries)for(const q of entry.questions||[entry]){
     const lengths=q.choices.map(nwords);
     row.total++;
     const max=Math.max(...lengths),min=Math.min(...lengths);
     if(lengths.filter(x=>x===max).length===1){row.uniqueLongest++;if(lengths[q.answer]===max)row.longestCorrect++}
     if(lengths.filter(x=>x===min).length===1){row.uniqueShortest++;if(lengths[q.answer]===min)row.shortestCorrect++}
   }
 }
}
console.log(JSON.stringify(stats,null,2));
