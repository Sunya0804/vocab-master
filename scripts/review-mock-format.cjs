const fs=require('node:fs'),path=require('node:path');
const root=process.argv[2]||path.join(__dirname,'..'), rows=[];
for(let n=1;n<=145;n++){
 const m=JSON.parse(fs.readFileSync(path.join(root,'questions/mock',`mock-${n}.json`),'utf8'));
 for(const s of m.parts[6]) {
   const txt=s.paragraphs.join('\n');
   for(const q of s.questions){
    const name=s.id+'#'+q.blank, key=q.choices[q.answer].trim(), [before,after]=txt.split('{'+q.blank+'}');
    if(!after||!before)continue;
    if(/[,]$/.test(key)&&/^\s*,/.test(after))rows.push({id:name,kind:'double_comma',key,after:after.slice(0,45)});
    else if(/^(?:In addition|Therefore|However|Even so|Nevertheless|For example|In contrast|On the other hand|As a result|Instead)(?:,)?$/.test(key)){
     if(/(?:^|[.!?])\s*$/.test(before)&&/^\s+[A-Z][a-z]+\b/.test(after)&&!/^\s+(?:I\b|[A-Z][a-z]+,)/.test(after))rows.push({id:name,kind:'connector_capital_candidate',key,after:after.slice(0,45)});
     if(!/,$/.test(key)&&!( /^\s*,/.test(after)))rows.push({id:name,kind:'connector_comma_candidate',key,after:after.slice(0,45)});
    }
   }
 }
 for(const s of m.parts[7]){
  const ins=s.questions.map((q,i)=>({id:s.id+'#'+(i+1),q})).filter(({q})=>q.choices.every(x=>/^\[\d\]$/.test(x)));
  if(!ins.length)continue;
  for(const p of s.passages){
   const text=(p.body||p.lines?.map(i=>i.t)||[]).join('\n');
   for(const a of text.matchAll(/(\[[1-4]\])\s*(\[[1-4]\])/g))rows.push({id:ins.map(x=>x.id).join('; '),kind:'adjacent_insertion_slots',pair:[a[1],a[2]],raw:a[0]});
  }
 }
}
console.log(JSON.stringify(rows,null,2))
