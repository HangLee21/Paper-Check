// Keep data coverage separate from signals. Chart categories are never experimental replicates.
function dataFinding(root,f){
  const box=make(root,'div',undefined,'signalRow')
  make(box,'b',f.kind+'　·　'+f.col)
  make(box,'p',f.detail)
  if(f.rows?.length)make(box,'small','记录行 '+f.rows.join('、')+'　')
  make(box,'small',f.why)
}
function chartSummary(root,c,full=false){
  for(const f of c.findings)dataFinding(root,f)
  if(c.comparison){
    const v=c.comparison
    const sentence=v.matched?'两组柱高可以用同一线性变换近似解释。':v.r>.8?'两组柱高走势相近。':''
    make(root,'p',sentence+'按相同类别配对，最大偏差为 '+v.error.toFixed(3)+'，估读容差约为 '+v.limit.toFixed(3)+'。')
    if(full)make(root,'small','两组各有 6 个类别，相关系数 r = '+v.r.toFixed(3)+'。容差按两组各一个像素折算，不代表统计显著性。')
  }
  if(full)for(const g of c.groups){
    if(c.comparison&&!g.title.startsWith('第 '))continue
    make(root,'p',g.title+' · '+g.values.length+' 个柱高估读值，按从左到右排列。')
    table(root,['位置','估读值'],g.values.map((y,i)=>[g.labels[i],fmt(y)]))
  }
}
function plotStrip(parent,g){
  const box=make(parent,'div',undefined,'barGroup')
  make(box,'b',g.title)
  make(box,'small','第 '+g.page+' 页 · '+g.values.length+' 个柱高 · '+g.unit)
  const digits=Math.min(10,Math.max(0,Math.round(-Math.log10(g.step))))
  const bars=make(box,'div',undefined,'miniBars')
  const precision=x=>Number(x.toFixed(digits)).toString()
  g.values.forEach((v,i)=>{
    const col=make(bars,'div')
    make(col,'b',precision(v))
    make(col,'i').style.height=(v/g.maximum*74)+'px'
    make(col,'span',g.labels[i])
  })
  make(box,'small','范围 '+precision(g.minimum)+' – '+precision(g.maximum)+'　·　中位数 '+precision(g.median)+'　·　按本组最大值绘制')
}
function showNumbers(p){
  let root=$('#paperNumbers')
  root.hidden=false
  root.replaceChildren()
  if(!p){
    const empty=make(root,'article')
    make(empty,'h2','导入论文，查看图表中的数值规律')
    make(empty,'p','系统自动检查可读取的表格和柱图。也可以直接上传 CSV 或 Excel。')
    button(empty,'上传论文',()=>$('#files').click()).className='primary'
    button(empty,'查看 Cancer Cell 样例',()=>$('#exampleXml').click())
    return
  }
  root=dataReader(root,p)
  renderAttached(root,p)
  renderSources(root,p)
  renderGeo(root,p)
  const {tables,charts:c,text:t}=p.report
  const rows=mathRows(p),bad=rows.filter(r=>r[3]==='待核对')
  const usable=tables.filter(v=>v.numeric||v.ppv?.length)
  const count=usable.reduce((n,v)=>n+v.findings.length,0)+c.findings.length+bad.length
  const total=c.groups.reduce((n,g)=>n+g.values.length,0)
  const checked=rows.length||usable.some(v=>v.coverage?.longest>=5)||c.comparison||c.groups.some(g=>g.values.length>=8||(g.values.length>=6&&g.maximum-g.minimum>=10*g.step))
  const head=make(root,'article',undefined,'dataLead')
  make(head,'small','论文正文　 /　 表格、图和算式')
  make(head,'h2',count?'发现 '+count+' 条需要解释的数值规律':!checked?'正文里能直接检查的数字不足':c.comparison&&!usable.length&&!rows.length?'两组柱高未见简单缩放复制或等差排列':'可检查的数值中未发现明显异常')
  const summary=[total?c.groups.length+' 组柱图，共 '+total+' 个估读值':'',usable.length?usable.length+' 张数值表':'',rows.length?'复算 '+rows.length+' 项':''].filter(Boolean)
  make(head,'p',(summary.join('　·　')||'未提取到足够的数值表、可读柱图或完整算式')+'。')
  if(total)make(head,'p','这里比较的是图中各组的柱高。')

  if(bad.length)table(head,['位置','报告值','复算值','结果'],bad)
  for(const v of usable)for(const f of v.findings)dataFinding(head,{...f,col:'第 '+v.page+' 页 · 表 '+(v.index+1)+' · '+f.col})
  chartSummary(head,c)
  if(total){
    const chart=make(root,'article',undefined,'dataBlock')
    make(chart,'h2',p.chart?'图 2A · 两组柱高对照':'从图中读取的数值')
    const grid=make(chart,'div',undefined,'groupGrid')
    for(const group of c.groups)plotStrip(grid,group)
    if(c.comparison)make(chart,'p','两图纵轴刻度不同。按同名类别配对，相关系数 r = '+c.comparison.r.toFixed(3)+'。')
  }
  for(const v of usable){
    const box=make(root,'article',undefined,'dataBlock')
    make(box,'h2','第 '+v.page+' 页 · '+(v.ppv?'表 4 · PPV 复算':'候选表 '+(v.index+1)))
    const cov=v.coverage
    if(v.ppv?.length)make(box,'p',v.ppv.filter(x=>x.ok).length+' / '+v.ppv.length+' 行符合原文公式和舍入精度。')
    else if(cov){
      make(box,'p',cov.columns+' 列共 '+cov.values+' 个可用数值。'+(v.findings.length?'已在上方列出 '+v.findings.length+' 条线索。':cov.longest>=5?'在适用的检查中未发现异常规律。':'每列不足 5 个值，仅检查重复记录。')+(cov.runs?' 已对 '+cov.runs+' 列检查排列规律。':''))
    }else make(box,'p',v.status)
    const d=detail(box,'查看提取数据')
    table(d,v.preview[0].map((_,j)=>'列 '+(j+1)),p.tables[v.index].rows.slice(0,30))
    if(p.tables[v.index].rows.length>30)make(d,'small','仅展示前 30 行。')
  }
  if(rows.length){
    const d=detail(root,'统计与公式复算 · '+rows.length+' 项，'+bad.length+' 项不一致')
    table(d,['位置','报告值','复算值','结果'],rows)
  }
  const n=t.mentions['P 值'].length
  if(n&&!t.checks.some(v=>v.prob!==undefined))make(root,'p','正文中找到 '+n+' 处 P 值，但没有匹配到完整检验参数，无法复算。')
  const limits=detail(root,'检查范围与限制')
  make(limits,'p','统计复算用论文报告的统计量、自由度等重新计算 P 值，或用原文参数代入公式，检查结果能否在舍入范围内对上。检验方向、校正方法也会影响结果。')
  make(limits,'p','表格按提取值检查重复行、恒定列、连续重复片段、离群值、精确线性变换及排列规律。适用条件依数据量而定，序列已排序时也可能出现规律。')
  make(limits,'p','柱图检查至少 6 根柱的近似等差规律，至少 8 根柱时检查不重叠的连续 4 项重复。'+(p.chart?'图 2A 还会比较同名类别的线性变换，容差按两组各 1 像素折算。':'')+'')
  make(limits,'p','自动读图支持部分零基线、等宽等距、带可读线性刻度的矢量柱图。未读取误差线、散点、折线或其他图片中的数值。')
  if(tables.length!==usable.length)make(limits,'p',(tables.length-usable.length)+' 张候选表没有可直接解析的数值。')
}
showNumbers(null)
