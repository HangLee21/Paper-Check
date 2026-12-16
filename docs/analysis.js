// All indices in findings refer to the original one-based sheet rows / PDF pages.
export function num(x) {
  if (typeof x==='number') return Number.isFinite(x)?x:null
  if (typeof x!=='string') return null
  let t=x.trim().replace('−','-')
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t=t.replaceAll(',','')
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(t)&&Number.isFinite(+t)?+t:null
}

export function columns(rows) {
  const out=[]
  for (let i=0;i<Math.min(rows[0].length,60);i++) {
    const cells=rows.slice(1).map(row=>num(row?.[i]))
    const values=cells.filter(n=>n!==null)
    if(values.length<2)continue
    const mean=values.reduce((s,x)=>s+x,0)/values.length
    const variance=values.reduce((s,x)=>s+(x-mean)**2,0)/(values.length-1)
    const counts=new Map()
    for(const n of values)counts.set(n,(counts.get(n)||0)+1)
    const digits=Array(10).fill(0)
    const decimals=values.filter(n=>!Number.isInteger(n))
    for(const n of decimals)digits[Math.floor(Math.abs(n)%1*10+1e-9)%10]++
    const top=digits.indexOf(Math.max(...digits))
    const half=values.filter(n=>Math.abs(Math.abs(n%1)-.5)<1e-9).length
    const sorted=[...values].sort((a,b)=>a-b)
    const q=p=>{const x=(sorted.length-1)*p,k=Math.floor(x);return sorted[k]+(x-k)*(sorted[Math.ceil(x)]-sorted[k])}
    const l=q(.25),h=q(.75),r=1.5*(h-l)
    const outliers=values.length<8?[]:cells.flatMap((n,k)=>n!==null&&(n<l-r||n>h+r)?[k+2]:[])
    out.push({name:String(rows[0][i]||'第 '+(i+1)+' 列').slice(0,110),index:i,cells,values,mean,variance,
      counts,digits,top,half,outliers,decimalCount:decimals.length})
  }
  return out
}

// Runs of four or more consecutive, nonconstant values aligned by sheet row.
export function matchColumns(cols){
  const res=[]
  for(let a=0;a<cols.length;a++)for(let b=a+1;b<cols.length;b++){
    const x=cols[a].cells,y=cols[b].cells
    let start=0
    for(let i=0;i<=x.length;i++){
      if(i<x.length&&x[i]!==null&&x[i]===y[i])continue
      if(i-start>=4 && new Set(x.slice(start,i)).size>1){
        res.push({a:cols[a],b:cols[b],first:start+2,last:i+1,values:x.slice(start,i)})
        if(res.length===12)return res
      }
      start=i+1
    }
  }
  return res
}

export function checkStats(str){
  const re=/(?:^|[^a-z])([tFr]|χ²|χ2|χ\^2)\s*\(\s*(\d+)(?:\s*,\s*(\d+))?\s*\)\s*=\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*[,;，；]?\s*p\s*([=<>≤≥])\s*((?:0?\.\d+|1(?:\.0+)?)(?:e[-+]?\d+)?)(?!\d|\.\d|\s*[×x])/gi
  let found=[]
  for(const m of str.replace(/[−–]/g,'-').matchAll(re)){
    let [,kind,d,d2,val,sign,rep]=m
    const k=kind.toLowerCase(),x=+val,df=+d
    if(df<=0||df>1e6||+rep>1||!Number.isFinite(x)||(k==='f'?(!+d2||+d2>1e6||x<0):d2!==undefined)||(k==='r'&&Math.abs(x)>1)||(k[0]==='χ'&&x<0))continue
    const calc=t=>{
      if(k==='f')return jStat.centralF.cdf(1/Math.max(1e-100,t),+d2,df)
      if(k[0]==='χ')return 1-jStat.chisquare.cdf(Math.max(0,t),df)
      const v=k==='r'?Math.sqrt(df/Math.max(1e-30,1-t*t))*t:t
      return 2*jStat.studentt.cdf(-Math.abs(v),df)
    }
    const unit=s=>{let [a,e]=s.toLowerCase().split('e');return 10**(+(e||0)-(a.split('.')[1]||'').length)}
    const delta=unit(val)/2, p=calc(x), lo=calc(Math.abs(x)+delta),hi=calc(Math.max(0,Math.abs(x)-delta))
    if(![p,lo,hi].every(Number.isFinite))continue
    const bad=sign==='='? (lo>+rep+unit(rep)/2 || hi<+rep-unit(rep)/2):
      sign==='<'? lo>=+rep:sign==='≤'?lo>+rep:sign==='>'?hi<=+rep:hi<+rep
    found.push({text:m[0].slice(m[0].indexOf(kind)),p,bad})
    if(found.length>=80)break
  }
  return found
}

export function signature(canvas){
  const c=document.createElement('canvas')
  c.width=c.height=40
  const g=c.getContext('2d')
  g.fillStyle='#fff';g.fillRect(0,0,40,40);g.drawImage(canvas,0,0,40,40)
  const rgb=g.getImageData(0,0,40,40).data
  const arr=Float64Array.from({length:1600},(_,i)=>.299*rgb[4*i]+.587*rgb[4*i+1]+.114*rgb[4*i+2])
  const avg=arr.reduce((s,n)=>s+n,0)/1600
  const norm=Math.sqrt(arr.reduce((s,n)=>s+(n-avg)**2,0))
  if(norm<40*2)return null
  return arr.map(n=>(n-avg)/norm)
}

export function compare(a,b){
  if(!a||!b)return null
  const scores=[0,0,0,0]
  for(let i=0;i<1600;i++){
    const row=(i/40|0)*40,j=i%40
    scores[0]+=a[i]*b[i]
    scores[1]+=a[i]*b[row+39-j]
    scores[2]+=a[i]*b[1560-row+j]
    scores[3]+=a[i]*b[1599-i]
  }
  const best=scores.indexOf(Math.max(...scores))
  return {best,score:Math.min(1,scores[best]),scores}
}
