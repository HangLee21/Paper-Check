const paths={
 plots:'M3 4v16h18M7 17v-6h3v6zM13 17V6h3v11zM17 4h4v4',
 home:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 images:'M3 4h18v16H3zM3 17l5-5 4 4 4-6 5 6M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
 numbers:'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
 checks:'M5 3h14v18H5zM8 7h8M9 12h1m4 0h1m-6 4h1m4 0h1',
 ai:'M11 3q0 9 9 9-9 0-9 9 0-9-9-9 9 0 9-9zM19 2v6m-3-3h6',
 plus:'M4 12h16M12 4v16',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.1',
 book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 arrow:'M4 12h16m-7-7 7 7-7 7',
 shield:'M12 2l9 4v6q0 6-9 10-9-4-9-10V6zM8 12l3 3 5-6',
 upload:'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
 link:'M10 14l4-4M7 10l-3 3a5 5 0 0 0 7 7l3-3M17 14l3-3a5 5 0 0 0-7-7l-3 3'}
function icon(k){
  return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>'
}
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon))
const titles={home:'研究工作台',images:'图像证据',plots:'图表数字化',numbers:'数据证据',ai:'论文问答',case:'核查报告'}
const notes=['','条带匹配与翻转定位','柱高、散点与折线取值','图表读数与异常规律','找出实验条件与对照原句']
Object.keys(titles).filter(id=>id!=="case").forEach((id,i)=>{
  if(id==='plots')return
  const enter=()=>showPage(id)
  const b=button($('#menu'),'',enter)
  b.id='open-'+id
  b.innerHTML=icon(id)+titles[id]
  if(i)button($('#launchers'),'',enter).innerHTML='<span>'+icon(id)+'</span><b>'+titles[id]+'</b><small>'+notes[i]+'</small>'+icon('arrow')
})
function showPage(id){
  for(const name in titles){
    $('#'+name).hidden=id!==name
    if(name==='plots')continue
    $(name==='case'?'#caseNav':'#open-'+name).classList.toggle('selected',id===name)
  }
  if(id==='plots')$('#open-numbers').classList.add('selected')
  $('#crumb').textContent=titles[id]
  if(typeof syncPage==='function')syncPage(id)
  else $('#library').hidden=true
  if(!['images','numbers'].includes(id))collapse(true)
  notify('')
  if(id==='case')renderReview()
  if(id==='images'&&(typeof selectedReport==='undefined'||!selectedReport()))$('#manual').open=true
  if(id==='home')art()
  window.stagePage?.(id)
  if(id==='plots')window.studioOpen?.()
  window.scrollTo(0,0)
}
$('#topUpload').onclick=()=>$('#files').click()
$('#help').onclick=()=>$('#guide').showModal()
$('#linkMode').onclick=()=>{
  const f=$('#remote')
  f.hidden=!f.hidden
  $('#drop').hidden=!f.hidden
  $('#linkMode').innerHTML=f.hidden?icon('link')+'粘贴链接':'取消'
  if(!f.hidden)$('#url').focus()
  $('#intake small').textContent=f.hidden?'或拖放 PDF、图片、CSV、Excel 等文件至此':'读取链接会访问公网，网页需声明可访问的 PDF。'
}
function audit(params){
  const f=new FormData()
  f.set('params',JSON.stringify(params))
  return api('audit',f)
}
const historyRows=[]
function saveLog(item){
  historyRows.push({paper:selectedReport()?.name||null,...item})
  $('#saveChecks').textContent='导出本次记录 ('+historyRows.length+')'
}
$('#saveChecks').onclick=()=>historyRows.length?download('json',JSON.stringify(historyRows,null,2)):notify('先运行一项核验。')
function runLab(el,fn){
  task(async()=>{
    el.textContent='正在计算…'
    try{await fn()}catch(e){el.textContent=e.message}
  })
}
function configure(){
  const f=$('#test').elements,k=f.kind.value
  $('#kindHint').textContent=({t:'t 检验常用于比较均值，需提供 t 值和自由度。',F:'F 检验比较方差或模型差异。按顺序输入分子、分母自由度。',chi:'卡方检验常用于比较计数分布，按右尾计算。',r:'Pearson 相关系数衡量线性关系。简单相关检验自由度为配对样本量减 2。',z:'z 检验根据标准正态分布计算，无需自由度。'})[k]
  f.df.disabled=k==='z';f.df2.disabled=k!=='F';f.tail.disabled=['F','chi'].includes(k)
}
$('#test').elements.kind.onchange=configure
configure()
for(const id of ['grim','test']){
  const form=$('#'+id),out=form.nextElementSibling
  form.oninput=()=>out.replaceChildren()
  form.onsubmit=e=>{
    e.preventDefault()
    runLab(out,async()=>{
      const params=Object.fromEntries(new FormData(form))
      if(params.op)params.op=({'≤':'<=','≥':'>='})[params.op]||params.op
      const r=await audit({job:id,...(id==='test'?{df:'',df2:'',tail:'two'}:{}),...params})
      saveLog(r)
      out.replaceChildren()
      make(out,'b',r.state)
      make(out,'p',id==='grim'?'总分区间 ['+r.bound.join(', ')+']，'+(r.totals.length?'候选整数 '+r.totals.join(' 至 '):'无整数')+'。最接近的可行均值 '+fmt(r.nearest)+'。边界需确认舍入规则。':
        '复算 p = '+fmt(r.prob)+'。考虑统计量末位舍入，范围约为 ['+r.interval.map(fmt).join(', ')+']。')
    })
  }
}
$('#scanBtn').onclick=()=>runLab($('#scanResult'),async()=>{
  const r=await audit({job:'scan',text:$('#scanText').value})
  saveLog(r)
  const el=$('#scanResult')
  el.replaceChildren()
  if(!r.hits.length)make(el,'p','未识别到格式完整的统计量，请在上方手动核对。')
  else table(el,['原句','复算 P','结果'],r.hits.map(x=>[x.raw,fmt(x.prob),x.state]))
})
$('#scanText').oninput=()=>$('#scanResult').replaceChildren()
$('#fromPDF').onclick=()=>{
  if(selectedReport())$('#scanText').value=selectedReport().texts.join('\n').slice(0,250000)
  $('#scanBtn').click()
}
$('#passages').oninput=()=>{$('#evidence').replaceChildren();$('#passageTitle').textContent='自定义文本'}
$('#query').oninput=()=>$('#evidence').replaceChildren()
$('#ask').onclick=()=>runLab($('#evidence'),async()=>{
  const root=$('#evidence')
  const r=await audit({job:'context',text:$('#passages').value,query:$('#query').value})
  root.replaceChildren()
  for(const item of r.results){
    const box=make(root,'article')
    make(box,'h3',item.label)
    make(box,'p',item.passage||'未定位到明确说明，请人工核实。')
    if(item.passage)make(box,'small','粘贴文字 · 语义相似度 '+fmt(item.score))
  }
})
function drawSeries(s){
  if(!s.profiles.length)return
  const out=$('#statDetail')
  make(out,'h2','方差与序列随机性')
  make(out,'p','前 12 个有效数值不少于 8 的列。中位数游程检验仅在无缺失且两侧各至少 10 个值时计算，剔除中位数并作连续性与多重校正。排序、时间趋势或仪器规律也会导致偏离随机。首位数字仅描述非零绝对值。')
  table(out,['列','样本方差','游程数','校正 P','首位 1–9 计数'],s.profiles.map(c=>[c.label,fmt(c.variance),c.runs,fmt(c.adjusted),c.digits.join(' / ')]))
  if(!s.pairs.length)return
  make(out,'h2','曲线对照')
  make(out,'p','按同一行有效数值计算 Pearson 相关，按绝对值排序。下图按列标准化，最多显示 250 个共同有效点。'+(s.independent?'方差比较采用以中位数为中心的 Levene 检验和 Bonferroni 校正。':'独立组方差检验未启用。'))
  table(out,['列 A','列 B','配对数','相关系数','方差检验校正 P'],s.pairs.map(c=>[c.left,c.right,c.n,fmt(c.r),fmt(c.adjusted)]))
  for(const c of s.pairs.filter(c=>c.points)){
    const card=make(out,'article')
    make(card,'b','蓝绿 · '+c.left+'　　 珊瑚 · '+c.right+'　　 r = '+fmt(c.r))
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('viewBox','0 0 800 115')
    const bound=Math.max(...c.points.flat().map(Math.abs),1)
    svg.innerHTML='<path d="M0 58H800" stroke="#cedcd9"/>'+c.points.map((line,i)=>'<polyline fill="none" stroke="'+(i?'#ec7941':'#00857d')+'" stroke-width="2" '+(i?'stroke-dasharray="5 3"':'')+' points="'+line.map((v,k)=>[k*798/(line.length-1)+1,58-54*v/bound].join(',')).join(' ')+'"/>').join('')
    card.append(svg)
  }
}
