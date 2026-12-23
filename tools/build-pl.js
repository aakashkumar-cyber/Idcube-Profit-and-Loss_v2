/* Refresh India + Dubai FY 26-27 months in pl-data.js from the workbook tab `Profit & Loss FY 26-27`.
   usage: node build-pl.js <workbook.xlsx> <repoDir> */
const X=require('xlsx'), fs=require('fs'), path=require('path');
const [,,WB,REPO]=process.argv;
const wb=X.readFile(WB), ws=wb.Sheets['Profit & Loss FY 26-27'];
const rows=X.utils.sheet_to_json(ws,{header:1,defval:null,raw:true});
const plPath=path.join(REPO,'pl-data.js'); const src=fs.readFileSync(plPath,'utf8'); const crlf=src.includes('\r\n');
global.window={}; eval(src); const D=window.PLDATA;
const M0=24, NM=D.months.length;                      // Apr 2026 = index 24
const hdr=rows[2]; /* row 3 of sheet */
const TAG={'hardware':'hw','software':'sw','services':'sv','cost of materials consumed':'cogs','employee benefit expense':'eb',
  'other expenses':'other','finane cost':'fin','finance cost':'fin','finance costs':'fin','other income':'oi',
  'depreciation and amortisation expense':'dep','income tax expense':'tax'};
const BLK={India:{code:0,name:1,m0:2,tag:10},Dubai:{code:17,name:18,m0:19,tag:27}};
const sheetMonths=e=>{ const out=[]; for(let c=BLK[e].m0;;c++){ const h=hdr[c]; if(!/^[A-Z][a-z]{2} 20\d\d$/.test(String(h||''))) break; out.push(h); } return out; };
const report={};
for(const e of ['India','Dubai']){
  const b=BLK[e], ms=sheetMonths(e); const n=ms.length;
  ms.forEach((m,i)=>{ if(D.months[M0+i]!==m) throw new Error(e+' month mismatch '+m+' vs '+D.months[M0+i]); });
  const E=D.entities[e], cats=Object.keys(E.detail);
  const before={}; for(const k of cats) before[k]=E.detail[k].map(r=>r.v.slice(M0,M0+n));
  for(const k of cats) for(const r of E.detail[k]) for(let i=0;i<NM-M0;i++) r.v[M0+i]=0;   // wipe FY 26-27, refill from sheet
  const add=[];
  for(let r=0;r<rows.length;r++){
    const row=rows[r], code=row[b.code], name=row[b.name], tag=row[b.tag];
    if(!code||!name||!tag) continue;
    const cat=TAG[String(tag).trim().toLowerCase()]; if(!cat){ add.push('UNTAGGED '+code+' '+name+' ['+tag+']'); continue; }
    const vals=[]; for(let i=0;i<n;i++){ const v=row[b.m0+i]; vals.push(typeof v==='number'?v:0); }
    const nm=String(name).trim();
    /* an existing row in this category: by "name (code)" first, then plain name */
    let hit=E.detail[cat].find(x=>x.name===nm+' ('+code+')')||E.detail[cat].find(x=>x.name===nm);
    if(hit && hit._used) hit=E.detail[cat].find(x=>x.name===nm+' ('+code+')'&&!x._used)||null;   // same name twice in the sheet
    if(!hit){
      const dup=Object.keys(E.detail).some(k=>E.detail[k].some(x=>x.name===nm))||E.detail[cat].some(x=>x.name===nm);
      const used=rows.some((r2,i2)=>i2!==r&&String(r2[b.name]||'').trim()===nm&&r2[b.code]&&r2[b.tag]);
      hit={name:(used&&dup)?nm+' ('+code+')':nm,v:new Array(NM).fill(0)}; E.detail[cat].push(hit); add.push('NEW '+cat+' '+hit.name);
    }
    hit._used=1; for(let i=0;i<n;i++) hit.v[M0+i]=Math.round((hit.v[M0+i]+vals[i])*100)/100;
  }
  for(const k of cats) for(const r of E.detail[k]) delete r._used;
  for(const k of cats) for(let m=0;m<NM;m++){ let s=0; for(const r of E.detail[k]) s+=r.v[m]||0; E.series[k][m]=Math.round(s*100)/100; }
  report[e]={months:ms,added:add};
  /* tie to the sheet's own Net Profit row */
  const npRow=rows.find(r=>String(r[b.name]||'').trim()==='Net Profit'&&(e==='India'?r[0]===null:true)&&typeof r[b.m0]==='number');
  const revRow=e==='Dubai'?rows.find(r=>r[b.name]==='Revenue'&&typeof r[b.m0]==='number'):rows.find(r=>r[b.name]==='Direct Income'&&typeof r[b.m0]==='number');
  report[e].tie=ms.map((m,i)=>{ const S=E.series, g=k=>S[k][M0+i];
    const np=g('hw')+g('sw')+g('sv')-g('cogs')-g('eb')-g('other')-g('fin')-g('dep')-g('tax')+g('oi');
    return {m,app:Math.round(np*100)/100,sheet:Math.round(npRow[b.m0+i]*100)/100,diff:Math.round((np-npRow[b.m0+i])*100)/100,
      rev:Math.round(g('hw')+g('sw')+g('sv')), sheetRev:Math.round(revRow[b.m0+i])}; });
  /* what moved vs the previous load */
  report[e].moved=[]; for(const k of cats) E.detail[k].forEach((r,ri)=>{ const old=before[k][ri]; if(!old) return;
    for(let i=0;i<n;i++) if(Math.abs((old[i]||0)-r.v[M0+i])>0.5) report[e].moved.push(k+'|'+r.name+'|'+ms[i]+'|'+Math.round(old[i]||0)+'→'+Math.round(r.v[M0+i])); });
}
const out='window.PLDATA='+JSON.stringify(D)+';'+(src.endsWith('\n')?'\n':'');
fs.writeFileSync(plPath,crlf?out.replace(/\n/g,'\r\n'):out);
fs.writeFileSync(path.join(REPO,'..','pl-report.json'),JSON.stringify(report,null,1));
for(const e of Object.keys(report)){ console.log(e,'new/untagged:',report[e].added.join('; ')||'none'); console.table(report[e].tie); console.log('cells moved:',report[e].moved.length); }
