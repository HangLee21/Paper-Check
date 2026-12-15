// Inline SVG keeps the projected, printed and offline versions identical.
function evidencePlot(root,kind,f){
  const main='#087469',alt='#b3432b',ink='#173b40',muted='#496467',grid='#d4dfdb'
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const put=(tag,attrs,content)=>{
    const el=document.createElementNS(svg.namespaceURI,tag)
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
    if(content!=null)el.textContent=content
    svg.append(el)
    return el
  }
  const txt=(x,y,s,color=ink,size=16,anchor='start',weight=500)=>put('text',{x,y,fill:color,'font-size':size,'text-anchor':anchor,'font-weight':weight},s)
  const line=(x1,y1,x2,y2,stroke=grid,w=1,dash='none')=>put('line',{x1,y1,x2,y2,stroke,'stroke-width':w,'stroke-dasharray':dash})
  const rect=(x,y,width,height,fill)=>put('rect',{x,y,width,height,rx:4,fill})
  const dot=(x,y,fill,r=6)=>put('circle',{cx:x,cy:y,r,fill,stroke:'white','stroke-width':1.6})
  const num=(v,n=5)=>String(+Number(v).toPrecision(n))
  const cap=(l,r='')=>{put('title',{},l+' '+r);txt(20,29,l,ink,17,'start',700);txt(658,29,r,muted,15,'end');line(20,44,660,44)}
  const pair=(x,y,a,b)=>{
    const lo=Math.min(0,...a,...b),hi=Math.max(0,...a,...b),h=129/(hi-lo||1)
    const Y=v=>84+(hi-v)*h
    line(20,Y(0),660,Y(0))
    const w=625/a.length
    a.forEach((v,i)=>{
      const cx=28+w*(i+.5),bw=Math.min(w*.34,38)
      for(const [j,u] of [v,b[i]].entries()){
        const pos=cx+(j?2:-bw-2)
        rect(pos,Math.min(Y(0),Y(u)),bw,Math.abs(u*h),j?alt:main)
        if(a.length<=7&&v!==b[i])txt(pos+bw/2,Y(u)+(u<0?17:-7),num(u,3),j?alt:main,12,'middle')
      }
      if(a.length<=7&&v===b[i])txt(cx,Y(v)+(v<0?17:-7),num(v,5),ink,15,'middle',650)
      if(a.length<=15)txt(cx,241,'#'+(i+1),muted,14,'middle')
    })
    txt(22,64,'■ '+x,main,14);txt(346,64,'■ '+y,alt,14)
  }
  if(kind==='growth'){
    const steps=f.steps
    cap('同组曲线的增长倍数相差多少？',f.count+' 条曲线 · 组内相对极差')
    const w=590/steps.length
    line(59,89,657,89,alt,2,'7 4')
    txt(652,76,'筛查上限 1.5%',alt,15,'end',650)
    txt(49,95,'1.5%',alt,14,'end')
    txt(49,210,'0%',muted,14,'end')
    line(59,205,657,205)
    steps.forEach((s,i)=>{
      const x=63+(i+.5)*w,bw=w*.52,y=205-116*s.spread/.015
      rect(x-bw/2,y,bw,205-y,main)
      dot(x,y,main,Math.min(5,bw/2))
      if(steps.length<=8){
        txt(x,y-12,num(100*s.spread,3)+'%',main,16,'middle',700)
        txt(x,235,s.t+' → '+s.u,muted,15,'middle')
      }
    })
  }else if(kind==='matches'||kind==='repeats'||kind==='link'){
    const same=kind!=='link',a=same?f.values:f.left.values,b=same?a:f.right.values
    cap(same?'逐个位置对照原始值':'两段数列的变化',same?a.length+' 个位置全部相同':f.operation+'关系')
    const place=o=>o.sheet+' · '+o.cells
    const labels=kind==='repeats'?f.times.map(t=>'时间点 '+t):[place(f.left),place(f.right)]
    pair(...labels,a.slice(0,16),b.slice(0,16))
    if(a.length>16)txt(651,241,'仅展示前 16 个位置',muted,13,'end')
  }else if(kind==='precision'){
    cap('最多保留 '+f.digits+' 位小数的记录占比','同表 · 相同测量行')
    ;[[f.group,f.short,f.n,alt],['其他组',f.peer,f.total,main]].forEach(([k,a,b,color],i)=>{
      const y=93+i*87
      txt(24,y-13,String(k).slice(0,28),ink,17,'start',650)
      txt(535,y-13,a+' / '+b,muted,16,'end')
      rect(24,y,512,28,'#e0e9e5');rect(24,y,512*a/b,28,color)
      txt(653,y+23,(100*a/b).toFixed(1)+'%',color,25,'end',700)
    })
  }else if(kind==='tests'){
    const p=Number(f.reported),list=[['精确 Mann–Whitney',f.mw],['等方差 t',f.pooled],['Welch t',f.welch]]
    const max=Math.max(...list.map(a=>Math.abs(a[1]-p)),1e-12)
    cap('复算值与论文标注的距离','双侧检验 · P 值')
    txt(368,71,'原文 '+f.reported,alt,16,'middle',700)
    line(368,79,368,222,alt,2,'5 4')
    list.forEach(([k,v],i)=>{
      const y=102+i*50,x=368+159*(v-p)/max
      const match=v.toFixed(f.reported.length-2)===f.reported
      txt(18,y+5,k,ink,15);line(195,y,540,y);line(368,y,x,y,main,3);dot(x,y,match?alt:main,8)
      txt(657,y+6,num(v,6),match?alt:ink,16,'end',700)
    })
    txt(193,241,'← 偏低',muted,14);txt(542,241,'偏高 →',muted,14,'end')
  }else if(kind==='scores'){
    cap('同一批数据，切换标准差口径','纵向位置表示排名')
    txt(218,78,'总体标准差',muted,16,'middle');txt(460,78,'样本标准差',muted,16,'middle')
    f.pair.forEach((a,i)=>{
      const other=f.pair[1-i],y=a.pop>other.pop?120:207,z=a.sample>other.sample?120:207,c=i?alt:main
      line(218,y,460,z,c,4);dot(218,y,c,8);dot(460,z,c,8)
      ;[[202,y,'end',a.pop],[476,z,'start',a.sample]].forEach(([x,h,anchor,v])=>{
        txt(x,h-3,a.name.slice(0,18),c,17,anchor,700);txt(x,h+18,v.toFixed(4),ink,16,anchor)
      })
    })
  }else if(kind==='limits'){
    const rows=f.rows.slice(0,6),max=Math.max(...rows.map(a=>a.value),f.threshold)*1.07
    const X=v=>242+313*v/max
    cap('各组最高记录与终点阈值',f.conditional?'假设与正文单位相同':'单位 '+f.unit)
    const gap=155/rows.length
    rows.forEach((a,i)=>{
      const y=81+gap*(i+.5),x=X(a.value)
      txt(229,y+5,a.group.length>30?a.group.slice(0,28)+'…':a.group,ink,a.group.length>22?12:14,'end')
      line(242,y,X(f.threshold),y,main,9);line(X(f.threshold),y,x,y,alt,9)
      txt(659,y+5,num(a.value),alt,15,'end',700)
    })
    line(X(f.threshold),76,X(f.threshold),238,ink,2,'4 3')
    txt(X(f.threshold),67,'阈值 '+f.threshold,ink,15,'middle',700)
    if(f.rows.length>6)txt(20,67,'显示最高的 6 组',muted,14)
  }else if(['sum','curve','grid'].includes(kind)){
    const data=kind==='sum'?f.values:kind==='curve'?f.y.map(y=>[y]):f.values.map(y=>[y])
    cap(kind==='sum'?'每次观测的组成':kind==='curve'?'各测量点的变化':'对数变换后的取值',kind==='sum'?'每行合计约 '+f.target:kind==='curve'?f.model:'底数 '+f.base)
    if(kind==='sum'){
      const w=610/data.length
      data.forEach((row,i)=>{
        let y=218
        row.forEach((v,j)=>{const h=150*v/f.target;y-=h;rect(35+i*w,y,w*.8,Math.max(h,0),[main,alt,'#dfa244','#465698'][j%4])})
      })
      txt(26,242,f.names.slice(0,4).join('　 /　 ').slice(0,55),muted,14)
    }else{
      const a=data.flat(),min=Math.min(...a),max=Math.max(...a)
      const xs=kind==='curve'?f.x:a.map((_,i)=>i+1),lo=Math.min(...xs),hi=Math.max(...xs)
      const X=x=>98+540*(x-lo)/(hi-lo||1),Y=v=>210-136*(v-min)/(max-min||1)
      for(const v of [min,max]){line(96,Y(v),643,Y(v));txt(87,Y(v)+5,num(v,4),muted,14,'end')}
      put('polyline',{points:a.map((v,i)=>X(xs[i])+','+Y(v)).join(' '),fill:'none',stroke:main,'stroke-width':2})
      a.forEach((v,i)=>dot(X(xs[i]),Y(v),main,a.length>40?2:5))
      txt(96,239,num(lo),muted,14);txt(644,239,num(hi),muted,14,'end');txt(365,239,kind==='curve'?f.axis:'记录顺序',muted,14,'middle')
    }
  }else return
  svg.setAttribute('viewBox','0 0 680 258')
  svg.setAttribute('role','img')
  svg.setAttribute('aria-label',svg.textContent)
  svg.setAttribute('font-family','system-ui, Microsoft YaHei, sans-serif')
  svg.setAttribute('class','slideEvidence')
  if(root.closest('.drBody')){
    const wrap=make(root,'div',undefined,'plotViewport')
    wrap.append(svg)
    const zoom=make(root,'button','放大图表','plotZoom')
    zoom.type='button'
    zoom.onclick=()=>{const large=wrap.classList.toggle('plotLarge');zoom.textContent=large?'还原图表':'放大图表'}
  }else root.append(svg)
}
function evidenceNumbers(el,headers,rows){
  const box=make(el,'details',undefined,'evidenceNumbers')
  make(box,'summary','查看精确数值与明细')
  table(box,headers,rows)
}
