// Visual index for the current report. Every mark uses a returned observation or statistic.
function dataReader(root,p,collect=false){
  const src=sourceStats(p), adv=advancedTotals(p), cards=traceCards(p)
  const add=(name,tag,source,draw,url,priority=1)=>cards.push({name,tag,source,draw,url,priority})
  const label=(el,s)=>make(el,'small',s,'drLabel')
  const title=(el,s)=>make(el,'h2',s)
  const note=(el,s)=>make(el,'p',s,'drNote')
  const detailLine=(el,s)=>make(el,'p',s,'drDetail')
  const select=(el,items,paint)=>{
    if(!items.length)return
    const area=make(el,'div',undefined,'drSub')
    if(items.length>1){
      const s=make(el,'select',undefined,'drChoice')
      s.setAttribute('aria-label','切换数据组')
      el.insertBefore(s,area)
      items.forEach(([k],i)=>s.add(new Option(k,i)))
      s.onchange=()=>{area.replaceChildren();paint(area,items[s.selectedIndex][1])}
    }
    paint(area,items[0][1])
  }
  function bars(el,rows,domain){
    const max=domain||Math.max(...rows.map(r=>Math.abs(r[1])),1e-12)
    const signed=rows.some(r=>r[1]<0)
    const grid=make(el,'div',undefined,'drBars')
    for(const [name,value,hot] of rows){
      const row=make(grid,'div')
      make(row,'span',name)
      const bar=make(make(row,'div'),'i')
      bar.style.width=Math.abs(value)/max*(signed?50:100)+'%'
      if(signed){
        bar.parentElement.classList.add('drSigned')
        bar.style.marginLeft=(50+Math.min(0,value/max)*50)+'%'
      }
      if(hot)bar.className='drHot'
      make(row,'b',advNum(value))
    }
  }
  function timeChart(el,f){
    const pts=f.trace
    if(!pts?.length){title(el,f.kind);note(el,f.detail);detailLine(el,f.why);return}
    const last=pts.length-1, a=pts[last-1],b=pts[last]
    const u=f.g.heading?.match(/[（(]([^）)]+)[）)]/)?.[1]||''
    const unit=({s:'秒',ms:'毫秒',min:'分钟',h:'小时'})[u]||u
    title(el,'时间从 '+a.value+' 回到 '+b.value+(unit?' '+unit:''))
    note(el,'相邻两行的时间倒退了 '+advNum(a.value-b.value)+(unit?' '+unit:'')+'。'+f.why)
    const graph=make(el,'div',undefined,'drTrace')
    const lo=Math.min(...pts.map(t=>t.value)),hi=Math.max(...pts.map(t=>t.value))
    const y=t=>85-70*(t.value-lo)/(hi-lo)
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('preserveAspectRatio','none')
    svg.setAttribute('aria-hidden','true');graph.append(svg)
    pts.forEach((t,i)=>{
      const x=100*i/last
      if(i){
        const line=document.createElementNS(svg.namespaceURI,'line')
        for(const [k,v] of Object.entries({x1:100*(i-1)/last,x2:x,y1:y(pts[i-1]),y2:y(t),'vector-effect':'non-scaling-stroke',stroke:i===last?'var(--drRed)':'var(--drGreen)','stroke-width':i===last?3.5:2.5}))line.setAttribute(k,v)
        svg.append(line)
      }
      const mark=make(graph,'div',undefined,i===last?'drEnd':'')
      mark.style.left=x+'%';mark.style.top=y(t)+'%'
      make(mark,'b',String(t.value))
      const tick=make(graph,'small',t.cell)
      tick.style.left=x+'%'
    })
    detailLine(el,'横轴按工作表行号排列，纵向高度表示记录时间。红线标出首次回退。')
  }
  for(const f of src.patterns)add(f.kind,'待核对',f.g.sheet+' · '+f.g.cells,el=>timeChart(el,f),f.g.book.url,0)
  const vs=adv.items.filter(v=>v.variance).sort((a,b)=>Number(b.flag)-Number(a.flag))
  if(vs.length)add('各组波动',vs.some(v=>v.flag)?'待核对':vs.length+' 项','方差比较 · '+vs.length+' 项',el=>{
    select(el,vs.map(v=>[v.sheet+' · '+v.where+(v.flag?'　需关注':''),v]),(area,v)=>{
      title(area,v.observed?'最大方差是最小方差的 '+advNum(1/v.observed)+' 倍':'有一段数值没有波动')
      note(area,'条形越长，组内数据越分散。'+(v.flag?'这组差异在模拟中较少出现。':'校正后未达到提示阈值。'))
      bars(area,v.variance.map((n,i)=>[(v.names?.[i]||'第 '+(i+1)+' 段')+' · n='+v.sizes[i],n,v.flag&&n===Math.max(...v.variance)]))
      detailLine(area,'模拟 '+v.draws.toLocaleString('zh-CN')+' 次，校正 P = '+advNum(v.adjusted)+(v.robust!=null?'。稳健检验 P = '+advNum(v.robust)+(v.reported!=null?'，原表 '+v.reportedCell+' 为 '+v.reported:''):'')+'。')
      if(v.flag&&v.robust>=.05)detailLine(area,'两种方法的判断不同，建议查看极端值和组间实验条件。')
      sourceLink(area,v.url)
    })
  },null,vs.some(v=>v.flag)?0:1)
  const peers=p.matrices.flatMap(m=>m.neighbors.map(h=>({...h,m}))).sort((a,b)=>(b.different-b.same)-(a.different-a.same))
  if(peers.length)add('样本分组',peers.length+' 个','表达矩阵 · 样本相似度',el=>{
    title(el,peers.length+' 个样本更像其他组的样本')
    note(el,'按样本名称推测分组。相关系数越接近 1，两个样本的变化越相似。')
    select(el,peers.map(h=>[h.sample+' · '+h.m.platform+'　差值 '+advNum(h.different-h.same),h]),(area,h)=>{
      const name=id=>h.m.samples.find(s=>s.id===id)?.title||id
      label(area,'当前样本　'+h.sample+'　·　'+name(h.sample))
      bars(area,[['组内最近 · '+h.within,h.same],['组外最近 · '+h.other,h.different,true]],1)
      detailLine(area,'组外样本「'+name(h.other)+'」比组内样本「'+name(h.within)+'」的相关系数高 '+advNum(h.different-h.same)+'。')
      sourceLink(area,h.m.url)
    })
  },null,0)
  const sims=p.matrices.filter(m=>m.simulation?.draws)
  if(sims.length)add('随机配对',sims.length+' 个平台','表达矩阵 · 蒙特卡洛模拟',el=>{
    title(el,'同组样本整体更像吗？')
    note(el,'把同一平台的样本随机重新配对，比较实际配对和随机配对的平均相关系数。')
    for(const m of sims){
      const v=m.simulation
      const group=make(el,'div',undefined,'drInterval')
      make(group,'b',m.platform+' · '+v.pairs+' 对　'+(v.observed>v.interval[2]?'高于常见范围':v.observed<v.interval[0]?'低于常见范围':'在常见范围内'))
      advBar(group,v,-1)
    }
    detailLine(el,'这里看全部配对的平均值。即使整体更相似，单个样本仍可能更接近其他组。')
  })
  if(src.tests.length)add('统计复算',src.bad.length?src.bad.length+' 项待核对':src.tests.length+' 项相符','期刊作图表 · P 值',el=>{
    title(el,(src.tests.length-src.bad.length)+' / '+src.tests.length+' 项结果与原表相符')
    note(el,src.raw.length?'其中 '+src.raw.length+' 项可以从测量值重新计算。下图比较每组的平均数。':'根据作者报告的统计量复算 P 值。')
    select(el,src.raw.map(t=>[t.sheet+' · '+t.raw.label+' · '+t.raw.cells,t]),(area,t)=>{
      const r=t.raw
      label(area,'平均值 · '+r.unit)
      bars(area,r.names.map((name,i)=>[name,r.means[i]]))
      detailLine(area,'原表 P = '+t.p+'　·　复算 P = '+advNum(r.calc)+'　·　'+(r.ok?'原表精度内相符':'需核对'))
      sourceLink(area,t.book.url)
    })
    if(!src.raw.length||src.bad.length)bars(el,[['相符',src.tests.length-src.bad.length],['待核对',src.bad.length,true]],src.tests.length)
    if(src.bad.length)evidenceNumbers(el,['工作表','位置','原表 P','复算 P'],src.bad.map(t=>[t.sheet,t.cell,t.p,advNum(t.raw?.calc??t.calc)]))
  },null,src.bad.length?0:1)
  const win=p.publisher?.window
  if(win?.n)add('显著性分布',win.n+' 项','已复算的 P 值',el=>{
    title(el,win.n+' 项中有 '+win.significant+' 项低于 0.05')
    note(el,'关注临界线两侧的数量，查看结果是否集中在刚好低于 0.05 的位置。')
    const ranges=[[0,.01],[.01,.045],[.045,.05],[.05,.055],[.055,1.01]]
    bars(el,ranges.map(([l,r],i)=>[['低于 0.01','0.01 至 0.045','0.045 至 0.05','0.05 至 0.055','0.055 及以上'][i],src.tests.filter(t=>t.p>=l&&t.p<r).length,i===2]))
    detailLine(el,'各区间包含左端点，不含右端点。临界线两侧合计 '+(win.below+win.above)+' 项，'+(win.p==null?'不足 10 项，暂不判断聚集。':'校正 P = '+advNum(win.adjusted)+'。'))
  },null,win.flag?0:1)
  const charts=p.report.charts
  if(charts.groups.length)add('正文柱图',charts.groups.length+' 组','论文正文 · 柱高估读',el=>{
    title(el,'从论文图中读到的数值')
    note(el,'这些数值依据图中的高度估算，精度受原图分辨率影响。')
    select(el,charts.groups.map(g=>[g.title,g]),(area,g)=>{
      plotStrip(area,g)
      button(area,'打开第 '+g.page+' 页 ↗',()=>openPage(g.page))
    })
  })
  for(const v of adv.flags.filter(t=>!t.variance&&t.kind!=='显著性临界区')){
    add(v.kind,'待核对',v.sheet+' · '+v.where,el=>{
      title(el,v.kind)
      note(el,advText(v))
      if(v.hist)bars(el,v.hist.map((n,i)=>['末位 '+i,n,n===Math.max(...v.hist)]))
      if(v.interval)detailLine(el,'实际值 '+advNum(v.observed)+'，模拟中间 95% 的范围为 '+advNum(v.interval[0])+' 至 '+advNum(v.interval[2])+'。')
    },v.url,0)
  }
  const attached=p.extraTables||[]
  const checks=attached.flatMap(t=>t.replicates.map(r=>({...r,origin:t.file+' · '+t.sheet})))
  const formula=mathRows(p)
  const alerts=formula.filter(r=>r[3]==='待核对')
  if(alerts.length||formula.length&&!src.tests.length){
    add('正文复算',alerts.length?alerts.length+' 项待核对':formula.length+' 项','正文 · 统计与公式',el=>{
      title(el,alerts.length?alerts.length+' 项结果需要核对':'原文中的 '+formula.length+' 项复算结果')
      bars(el,[['相符',formula.length-alerts.length],['待核对',alerts.length,true]],formula.length)
      evidenceNumbers(el,['位置','报告值','复算值','结果'],alerts.length?alerts:formula)
    },null,alerts.length?0:1)
  }
  if(checks.length){
    const mismatches=checks.filter(r=>!r.ok)
    add('附表复算',mismatches.length?mismatches.length+' 项待核对':checks.length+' 项相符','关联表格 · 重复测量',el=>{
      select(el,(mismatches.length?mismatches:checks).map(r=>[r.origin+' · 第 '+r.row+' 行 · '+r.label,r]),(area,r)=>{
        title(area,r.label+' · '+(r.ok?'与原表相符':'与原表有差异'))
        bars(area,[['报告值',Number(r.reported)],['复算值',r.calc,!r.ok]])
        note(area,'使用同一行的 '+r.n+' 次测量值计算，原表为 '+r.reported+'，复算为 '+fmt(r.calc)+'。')
      })
    },null,mismatches.length?0:1)
  }
  const signals=[...(p.extraTables||[]).flatMap(t=>t.signals.map(f=>({...f,origin:t.file+' · '+t.sheet}))),...p.report.tables.flatMap(t=>t.findings.map(f=>({...f,origin:'第 '+t.page+' 页'}))),...charts.findings,
    ...p.matrices.flatMap(m=>m.flags.map(detail=>({kind:'表达矩阵提示',col:m.platform,detail,why:'查看完整数据中的样本矩阵。'}))),
    ...(p.linkErrors||[]).map(detail=>({kind:'附件读取提示',col:'关联数据',detail,why:'部分附件没有参与分析。'}))]
  if(signals.length)add('表格与图中线索',signals.length+' 条','提取数据 · 逐条核对',el=>{
    select(el,signals.map(f=>[f.kind+' · '+f.col,f]),(area,f)=>{
      title(area,f.kind)
      label(area,(f.origin||'')+' '+f.col)
      note(area,f.detail)
      detailLine(area,f.why)
      if(f.rows?.length)detailLine(area,'相关行号　'+f.rows.join('、'))
    })
  },null,0)
  function sourceLink(el,url){
    if(!url)return
    const a=make(el,'a','打开原始数据 ↗','drSource')
    a.href=url;a.target='_blank';a.rel='noopener'
  }
  cards.sort((a,b)=>a.priority-b.priority)
  if(collect)return cards
  if(!cards.length)return root
  const wrap=make(root,'div',undefined,'drLayout')
  const nav=make(wrap,'div',undefined,'drIndex')
  nav.setAttribute('role','group')
  nav.setAttribute('aria-label','数据证据目录')
  const mobile=make(wrap,'select',undefined,'drMobile')
  mobile.setAttribute('aria-label','选择数据证据')
  const doc=make(wrap,'section',undefined,'drFocus')
  const head=make(doc,'div',undefined,'drHeader')
  const meta=label(head,'')
  const controls=make(head,'div')
  const prev=button(controls,'←',()=>paint(pos-1)),counter=make(controls,'span'),next=button(controls,'→',()=>paint(pos+1))
  prev.setAttribute('aria-label','上一项数据证据');next.setAttribute('aria-label','下一项数据证据')
  const body=make(doc,'div',undefined,'drBody')
  body.setAttribute('aria-live','polite')
  let pos=0
  const buttons=cards.map((c,i)=>{
    const b=button(nav,'',()=>paint(i))
    make(b,'small',String(i+1).padStart(2,'0'))
    make(b,'b',c.name)
    make(b,'span',c.tag,c.priority?'':'drAttention')
    mobile.add(new Option((i+1)+' / '+cards.length+'　'+c.name+' · '+c.tag,i))
    return b
  })
  function paint(i){
    if(!cards[i])return
    pos=i;mobile.selectedIndex=i
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
    prev.disabled=!i;next.disabled=i===cards.length-1
    counter.textContent=(i+1)+' / '+cards.length
    meta.textContent=cards[i].source
    body.replaceChildren()
    cards[i].draw(body)
    sourceLink(body,cards[i].url)
  }
  mobile.onchange=()=>paint(mobile.selectedIndex)
  paint(0)
  const full=detail(root,'查看完整数据、来源与检验方法'+(attached.length?' · 已关联 '+attached.length+' 张工作表':''))
  full.className='drFull'
  return full
}
