// All content comes from extracted worksheet data. The same cards drive both views.
function traceCards(p){
  const groups={sum:[],link:[...(p.publisher?.traceLinks||[])],curve:[],grid:[]}
  for(const b of p.publisher?.books||[])for(const s of b.sheets)
    for(const f of s.trace?.items||[])groups[f.kind].push({...f,sheet:s.sheet,url:b.url})
  for(const t of p.extraTables||[]){
    groups.link.push(...(t.trace?.links||[]))
    for(const f of t.trace?.items||[])groups[f.kind].push({...f,sheet:t.sheet,book:t.file})
  }
  groups.sum.sort((a,b)=>Number(b.alternative!=null)-Number(a.alternative!=null))
  const names={sum:'恒和数据',link:'跨表溯源',curve:'曲线拟合',grid:'对数精度'}
  const cards=[]
  const location=f=>f.kind==='link'?f.left.sheet+' ↔ '+f.right.sheet:f.sheet+' · '+f.cells
  const num=x=>String(+x.toPrecision(6))
  const sci=x=>Math.abs(x)>=.001?num(x):x.toExponential(2).replace('e-','e‑')
  function summary(f){
    if(f.kind==='sum'){
      if(f.alternative!=null)return '每行合计 '+f.target+'。'+(f.reported!=null?'原表 P = '+f.reported+'，':'')+'按每行一次独立观测重算 P = '+num(f.alternative)+'。'
      return f.n+' 行合计都约为 '+f.target+'，各列相互约束。'+(f.method?'同一表块提到 '+f.method+'。':'')
    }
    if(f.kind==='link')return '连续三个值'+(f.operation==='比例'?'相差同一个倍数 '+f.factor.toPrecision(10):'相差同一常数 '+num(f.factor))+'。'+(f.boundary?'其中一侧跨过了分组边界。':'短序列需对照原始记录。')
    if(f.kind==='curve')return f.model+'模型的最大绝对误差为 '+sci(f.error)+'。'+(f.n!==f.total?'取连续 '+f.n+' 点，全量 '+f.total+' 点误差为 '+sci(f.full)+'。':'共 '+f.n+' 个点。')
    return '取以 '+f.base+' 为底的对数后，连续 '+f.n+' 个值都落在 '+f.digits+' 位小数的刻度上。'
  }
  function source(el,f){
    if(f.book)make(el,'small',f.book+'　')
    if(f.url){const a=make(el,'a',f.sheet+' 原表 ↗　','drSource');a.href=f.url;a.target='_blank';a.rel='noopener'}
  }
  function show(el,f){
    make(el,'h2',location(f))
    const para=s=>make(el,'p',s,'drDetail')
    make(el,'p',summary(f),'drNote')
    if(f.model!=='单指数恢复')evidencePlot(el,f.kind,f)
    if(f.kind==='sum'){
      evidenceNumbers(el,[...f.names,'逐行合计'],f.values.map(r=>[...r.map(num),num(r.reduce((s,x)=>s+x,0))]))
      if(f.alternative!=null){
        para('原表标注独立双样本 t 检验。若两列来自同一批次的互补选择，每行只提供一个独立比例。')
        para('以第一列均值等于 '+f.target/2+' 为零假设，做双侧单样本 t 检验，自由度 '+f.df+'。'+(f.reported<.05&&f.alternative>=.05?'按 0.05 阈值，原先的显著差异不再成立。':''))
      }else para('比例总和固定，一列升高会约束其他列。请核对实验单位及各列是否按独立样本处理。')
    }else if(f.kind==='link'){
      const {left:a,right:b}=f
      evidenceNumbers(el,[a.sheet+' · '+a.cells,b.sheet+' · '+b.cells,f.operation==='比例'?'右 ÷ 左':'右 − 左'],a.values.map((x,i)=>[a.groups[i]+' '+x,b.groups[i]+' '+b.values[i],(f.operation==='比例'?b.values[i]/x:b.values[i]-x).toPrecision(11)]))
      if(f.operation==='比例'&&f.factor>0)para('换成 log₂ 尺度，整体偏移约 '+num(Math.log2(f.factor))+'。')
      para('最大相对偏差 '+sci(f.error)+'。请核对分组、共用对照、单位换算和复制范围。')
      source(el,a);source(el,b)
    }else if(f.kind==='curve'){
      if(f.model==='单指数恢复'){
        const [a,k]=f.params
        const low=Math.min(...f.x),high=Math.max(...f.x),peak=Math.max(...f.y)
        const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
        svg.setAttribute('viewBox','0 0 500 140');svg.setAttribute('role','img');svg.setAttribute('aria-label','原表各点与单指数拟合线')
        svg.style.cssText='display:block;width:100%;max-height:170px'
        el.append(svg)
        function draw(tag,attrs){
          const node=document.createElementNS(svg.namespaceURI,tag)
          for(const [key,val] of Object.entries(attrs))node.setAttribute(key,val)
          svg.append(node)
        }
        const X=x=>12+476*(x-low)/(high-low),Y=y=>128-110*y/peak
        draw('path',{d:'M12 8V128H490',stroke:'currentColor',opacity:.4,fill:'none'})
        draw('polyline',{points:Array.from({length:151},(_,i)=>{const x=low+(high-low)*i/150;return X(x)+','+Y(a*(1-Math.exp(-k*x)))}).join(' '),stroke:'#21887b','stroke-width':2.5,fill:'none'})
        f.x.forEach((x,i)=>draw('circle',{cx:X(x),cy:Y(f.y[i]),r:3.5,fill:'#c74e32',stroke:'white'}))
        para('横轴 '+f.axis+'，纵轴 '+f.cells+'。红点为原表，绿线为拟合值。')
      }
      if(f.limit)para('按数值推算的半个末位单位为 '+sci(f.limit)+'。请确认表里保存的是实测点还是拟合输出。')
      if(f.n!==f.total)para('时间不再递增时自动分段。全量误差来自同一模型，保留了所有原始行。')
    }else{
      make(el,'p',f.name+'　'+f.groups.join('、'),'drLabel')
      make(el,'p',f.values.join('　·　'),'factLine')
      para('距该小数刻度最远仅 '+sci(f.error)+'。计算前取整或导出精度也会留下这种规律。')
    }
    source(el,f)
  }
  const m=p.publisher?.measures
  for(const [kind,items] of [['growth',m?.growth],['matches',m?.matches]]){
    if(!items?.length)continue
    const growth=kind==='growth'
    const name=growth?'增长同步':'成组同值'
    const loc=a=>a.sheet+' · '+a.cells
    const at=f=>growth?loc(f)+'　'+f.group:loc(f.left)+' ↔ '+loc(f.right)
    const percent=v=>Number((100*v).toPrecision(3))+'%'
    const describe=f=>growth?f.group+' 的 '+f.count+' 条曲线有 '+(f.steps.length+1)+' 个共同测量点，每一步的增长倍数相差最多 '+percent(f.spread)+'。':
      f.left.group+' 与 '+f.right.group+' 有 '+f.values.length+' 个数按相同顺序完全一致。'
    const title=items.length+(growth?' 组曲线的变化比例接近':' 处不同分组出现相同数列')
    cards.push({plot:kind,trace:true,priority:0,name,title,items,measureRows:items.map(f=>[at(f),describe(f)]),tag:items.length+' 处',source:at(items[0]),
      annotation:at(items[0]),description:describe(items[0]),draw(el){
        const choice=items.length>1?make(el,'select',undefined,'drChoice'):null
        const area=make(el,'div')
        function render(f){
          area.replaceChildren()
          make(area,'h2',at(f))
          make(area,'p',describe(f),'drNote')
          evidencePlot(area,kind,f)
          if(growth){
            evidenceNumbers(area,['时间点','平均增长倍数','组内相对极差'],f.steps.map(s=>[s.t+' → '+s.u,'× '+num(s.mean),percent(s.spread)]))
            make(area,'p','逐条用后一次的值除以前一次，再比较各条曲线。相对极差为最大与最小倍数之差除以平均倍数。空白日期未补值。','drDetail')
            make(area,'p','筛选条件包括至少 4 条曲线、5 个测量点，各步相对极差不超过 1.5%。请核对是否为模型输出或统一换算。','drDetail')
            source(area,f)
          }else{
            evidenceNumbers(area,['顺序',loc(f.left),loc(f.right)],f.values.map((v,i)=>[i+1,String(v),String(v)]))
            for(const a of [f.left,f.right]){
              make(area,'p',[a.context,a.group,loc(a)].filter(Boolean).join(' · '),'drDetail')
              source(area,a)
            }
            make(area,'p',f.direction+'逐项比较原表存储值。先看两组是否共用对照或来自同一批样本。','drDetail')
          }
        }
        if(choice){
          choice.setAttribute('aria-label','切换'+name+'位置')
          items.forEach((f,i)=>choice.add(new Option((i+1)+' / '+items.length+'　'+at(f),i)))
          choice.onchange=()=>render(items[choice.selectedIndex])
        }
        render(items[0])
      }})
  }
  for(const [kind,items] of Object.entries(groups)){
    if(!items.length)continue
    const first=items[0],name=names[kind]
    const sheets=new Set(items.map(v=>v.sheet)).size
    const title=kind==='link'?location(first)+' · '+name:kind==='sum'?sheets+' 张表的比例总和固定':kind==='curve'?items.length+' 条曲线紧贴数学模型':items.length+' 段数据呈对数刻度规律'
    const places=[...new Set(items.map(v=>v.sheet))].join('、')
    const overview=kind==='curve'
      ?places+' 的最大误差为 '+sci(Math.min(...items.map(v=>v.error)))+' 至 '+sci(Math.max(...items.map(v=>v.error)))+'。'+(items.some(v=>v.total!==v.n)?'部分曲线按时间回退位置分段，需对照全量结果。':'请核对实测点与拟合输出。')
      :kind==='grid'?places+' 共 '+items.reduce((n,v)=>n+v.n,0)+' 个数在对数变换后落在规则刻度上。请核对计算前是否取整。'
      :kind==='sum'?first.sheet+' · '+summary(first):summary(first)
    const annotation=kind==='link'?first.left.cells+' ↔ '+first.right.cells:kind==='sum'?'每行代表一次独立选择时，互补比例只提供一份信息。':kind==='curve'?'检查曲线是否保存了原始测量波动。':'检查换算前的记录精度。'
    cards.push({plot:kind,annotation,name,tag:items.length+' 处',source:location(first),priority:0,trace:true,title,description:overview,items,
      draw(el){
        let choice
        if(items.length>1){
          choice=make(el,'select',undefined,'drChoice')
          choice.setAttribute('aria-label','选择'+name+'位置')
          items.forEach((f,i)=>choice.add(new Option((i+1)+' / '+items.length+'　'+location(f),i)))
        }
        const area=make(el,'div')
        if(choice)choice.onchange=()=>{area.replaceChildren();show(area,items[choice.selectedIndex])}
        show(area,first)
      }})
  }
  return cards.concat(evidenceCards(p.publisher?.evidence))
}
function traceDetails(root,p,standalone=false){
  const cards=traceCards(p)
  if(!cards.length)return
  const part=detail(root,'统计方法与数值来源 · '+cards.length+' 类线索')
  if(standalone)part.open=true
  for(const c of cards){
    make(part,'h3',c.title)
    if(standalone)c.draw(part)
    else if(c.measureRows)evidenceNumbers(part,['分组位置','发现'],c.measureRows)
    else evidenceNumbers(part,['工作表','位置','发现'],c.items.map(v=>v.kind==='link'?[v.left.sheet+' ↔ '+v.right.sheet,v.left.cells+' ↔ '+v.right.cells,v.operation+' '+v.factor.toPrecision(10)+(v.boundary?' · 跨组':'')]:[v.sheet,v.cells,
      v.kind==='sum'?'合计 '+v.target+' · '+(v.method||'方法未知')+(v.alternative!=null?' · 单样本 P = '+advNum(v.alternative):''):
      v.kind==='grid'?'log'+v.base+' · '+v.digits+' 位小数 · '+v.n+' 个值':v.model+' · '+v.n+'/'+v.total+' 点 · 误差 '+v.error.toExponential(2)+' · 全量 '+v.full.toExponential(2)]))
  }
  make(part,'p','按表头下方连续数据扫描，最多 1,024 行、96 列，每表最多 512 个高精度三值窗口。跨表搜索尝试固定倍数和固定差值，短片段可能偶然重合。时间列中断或回退时单独检查连续段。线性、二次、三次和单指数恢复模型均按最大绝对误差筛查。')
}

// Cross-checks share the same rendering in the report, data tab and export.
function evidenceCards(e){
  if(!e)return []
  const cards=[]
  const loc=f=>f.sheet+' · '+f.cells
  const fmt=x=>Number(x.toPrecision(6))
  const detail=(el,t)=>make(el,'p',t,'drDetail')
  const add=(kind,items,name,title,at,describe,draw)=>{
    if(!items.length)return
    cards.push({plot:kind,trace:true,priority:0,name,title,items,source:at(items[0]),tag:items.length+' 处',
      annotation:at(items[0]),description:describe(items[0]),measureRows:items.map(f=>[at(f),describe(f)]),
      draw(el){
        const menu=items.length>1?make(el,'select',undefined,'drChoice'):null
        const body=make(el,'div')
        function paint(f){
          body.replaceChildren()
          make(body,'h2',at(f))
          make(body,'p',describe(f),'drNote')
          evidencePlot(body,kind,f)
          draw(body,f)
          if(f.url){
            const a=make(body,'a',f.book+' · 打开原表 ↗','drSource')
            a.href=f.url;a.target='_blank';a.rel='noopener'
          }
        }
        if(menu){
          menu.setAttribute('aria-label','切换'+name+'位置')
          items.forEach((f,i)=>menu.add(new Option((i+1)+' / '+items.length+'　'+at(f),i)))
          menu.onchange=()=>paint(items[menu.selectedIndex])
        }
        paint(items[0])
      }})
  }
  add('tests',e.tests,'检验反推',e.tests.length+' 个面板的 P 值与图注检验不符',loc,
    f=>'图中标注 '+f.reported+'，按图注的'+(f.method==='MW'?'双侧 Mann–Whitney 检验':'双侧 t 检验')+'复算为 '+fmt(f.method==='MW'?f.mw:f.pooled)+'。'+(f.method==='MW'?'等方差独立样本 t 检验':'精确 Mann–Whitney 检验')+'与标注吻合。',
    (el,f)=>{
      evidenceNumbers(el,['双侧检验','复算 P 值','与标注比较'],[['精确 Mann–Whitney',f.mw],['等方差 t',f.pooled],['Welch t',f.welch]].map(([k,v])=>[k,fmt(v),v.toFixed(f.reported.length-2)===f.reported?'吻合':'有差异']))
      detail(el,'原图第 '+f.page+' 页，图注第 '+f.caption+' 页。'+f.names.map((n,i)=>n+' 组 n = '+f.sizes[i]).join('，')+'。按标注的小数位比较，实际检验方法还需原始统计输出确认。')
    })
  add('scores',e.scores,'标准差口径','换一种标准差算法，两组排名互换',
    f=>f.pair[0].data+' → '+f.pair[0].score+' · 第 '+f.page+' 页公式',
    f=>f.pair.map(a=>a.name).join(' 和 ')+' 的分数符合'+f.pair[0].match+'标准差算法。分母改用另一种约定时，两组平均分的高低顺序反转。',
    (el,f)=>{
      evidenceNumbers(el,['组别','对照数','总体标准差算分','样本标准差算分'],f.pair.map(a=>[a.name,a.n,fmt(a.pop),fmt(a.sample)]))
      detail(el,'用对照组终点均值减去每个处理组终点值，再除以对照组标准差。总体算法把平方差之和除以 n，样本算法除以 n−1。表中列出平均分。')
      for(const a of f.pair)detail(el,a.name+'　'+a.data+' 第 '+a.end+' 行 → '+a.score+' 第 '+a.row+' 行。分数排序后最大绝对误差 '+a.error.toExponential(2)+'。')
      detail(el,'同一批实验可能在多张图里重复呈现。')
    })
  add('precision',e.precision,'局部精度',e.precision.length+' 个区域的小数位明显减少',f=>loc(f)+' · '+f.group,
    f=>'这里有 '+f.short+' / '+f.n+' 个值最多保留 '+f.digits+' 位小数。同表相同测量行的其他组只有 '+Math.round(100*f.peer/f.total)+'% 符合这一特征。',
    (el,f)=>{
      evidenceNumbers(el,['范围','短小数个数','占比'],[[f.group,f.short+' / '+f.n,(100*f.short/f.n).toFixed(1)+'%'],['同行其他组',f.peer+' / '+f.total,(100*f.peer/f.total).toFixed(1)+'%']])
      detail(el,'比较 Excel 实际存储值，跳过空白和零值。筛查连续测量日期开头的区段，至少 16 个值，本组占比达到 90%、其他组不超过 20%。先核对取整和导出方式。')
    })
  add('repeats',e.repeats,'跨日重复',e.repeats.length+' 处相邻样本跨日同值',f=>loc(f)+' · '+f.group,
    f=>'测量时间为 '+f.times[0]+' 和 '+f.times[1]+' 时，连续 '+f.values.length+' 个位置的值完全相同，组内其他位置有变化。',
    (el,f)=>{evidenceNumbers(el,['时间',...f.values.map((_,i)=>'位置 '+(i+1))],f.times.map(t=>[t,...f.values]))
      detail(el,'按相邻实测日比较。不同图版可能展示同一批记录，不能按出现次数推算样本数。')})
  const groups=new Map()
  for(const f of e.limits){
    const k=f.url+'#'+f.sheet
    if(!groups.has(k))groups.set(k,{...f,rows:[]})
    groups.get(k).rows.push(f)
  }
  add('limits',[...groups.values()],'正文阈值','部分记录高于方法中写明的体积阈值',f=>loc(f)+' · '+f.group,
    f=>'方法第 '+f.page+' 页写明超过 '+f.threshold+' '+f.unit+' 为提前终点。'+(f.conditional?'该图未读到单位，若沿用正文单位，':'')+'表内最高记录为 '+f.value+' '+f.unit+'。',
    (el,f)=>{
      evidenceNumbers(el,['实验组','超过阈值 / 总数','最大值','位置'],f.rows.map(a=>[a.group,a.count+' / '+a.total,a.value,a.cells]))
      if(f.seq[0][1]!=null){
        detail(el,'按样本列计数，每列只计一次。以下为最高值所在列首次超过阈值后的记录，包含首次。')
        evidenceNumbers(el,['行号','时间','记录值'],f.seq)
      }else detail(el,'按终点表中的数值计数。')
      detail(el,'请核对单位、测量与处置时点。各表可能复用同一批动物，未跨图累加。')
    })
  return cards
}
