// The report and data tab share the same evidence cards and plot functions.
const reportFocus=new WeakMap()
function plainReport(root,p){
  const src=sourceStats(p),adv=advancedTotals(p),extra=linkedCounts(p)
  const entries=galleryEntries(p),extended=expandedGallery(p)
  const cards=dataReader(null,p,true)
  const same=entries.filter(e=>!e.c).length
  const im=p.report.images
  const imageCount=extra.hits+same
  const findings=[]
  const add=(title,description,kind,draw,open,priority)=>findings.push({title,description,kind,draw,open,priority})
  for(const [i,c] of cards.entries()){
    if(c.priority&& !['统计复算','正文复算','附表复算','随机配对'].includes(c.name))continue
    let title=c.name,description=c.source
    const pattern=src.patterns.find(f=>f.kind===c.name&&c.source===f.g.sheet+' · '+f.g.cells)
    if(c.trace){title=c.title;description=c.description}
    else if(pattern){
      title=pattern.g.sheet+' · '+c.name
      description=pattern.detail
    }else if(c.name==='各组波动'){
      const v=adv.flags.find(t=>t.variance)
      if(v){
        title=v.sheet+' · 组间波动差异'
        description=advText(v).replace(v.sheet+'　','')+(v.robust>=.05?'稳健检验未达显著。':'')
      }
    }else if(c.name==='样本分组'){
      title=extra.neighbors+' 个样本更接近其他组'
      description='按样本名推测分组，比较每个样本最相似的组内与组外对象。'
    }else if(c.name==='统计复算'){
      title=src.bad.length?src.bad.length+' 项统计结果待核对':src.tests.length+' 项统计复算相符'
      description='根据原表统计量重算 P 值。'+(src.raw.length?'其中 '+src.raw.length+' 项还从测量值重算了均值和 P 值。':'')
    }else if(c.name==='随机配对'){
      const ms=p.matrices.filter(m=>m.simulation?.draws)
      const high=ms.filter(m=>m.simulation.observed>m.simulation.interval[2])
      title=high.length?high.length+' 个平台的组内相似度高于随机配对':'同组样本的整体相似度'
      description='按平台随机重配样本，比较全部配对的平均相关系数。'
    }else title+=' · '+c.tag
    add(title,description,c.priority?'核查结果':'数据线索',area=>{
      const box=make(area,'div',undefined,'drBody')
      c.draw(box)
      if(c.url&&!box.querySelector('a')){
        const link=make(box,'a','打开原始数据 ↗','drSource')
        link.href=c.url;link.target='_blank';link.rel='noopener'
      }
    },stage=>{
      const selected=stage.querySelector('.drChoice')?.selectedIndex
      $('#backNumbers').click();showPage('numbers')
      const el=$('#paperNumbers .drMobile')
      if(el){el.selectedIndex=i;el.dispatchEvent(new Event('change'))}
      const sub=$('#paperNumbers .drChoice')
      if(sub&&sub.options[selected]){sub.selectedIndex=selected;sub.dispatchEvent(new Event('change'))}
      $('#paperNumbers').scrollIntoView({block:'start'})
    },c.priority?4:1)
  }
  function imageFinding(list,isExtra){
    if(!list.length)return
    const caption=isExtra?'局部轮廓相近，单独列出。':extra.hits?'论文内 '+same+' 组，跨文件 '+extra.hits+' 组。':'请对照图注，确认两处是否共用对照。'
    const title=isExtra?'扩展检索 · '+list.length+' 组局部相似':(imageCount+' 组相似图像候选')
    add(title,caption+(isExtra?'':extended.length?'另有 '+extended.length+' 组扩展候选。':''),isExtra?'扩展检索':'图像线索',area=>{
      const gallery=make(area,'div',undefined,'auditGallery')
      readerGallery(gallery,p,list)
    },stage=>{
      const index=stage.querySelector('.readerGallery select')?.selectedIndex||0
      showPage('images')
      const tab=Array.from(document.querySelectorAll('#imageReader .filterBar button')).find(b=>b.textContent.startsWith(isExtra?'扩展检索':'常规候选'))
      tab?.click()
      const s=$('#imageReader select')
      if(s&&s.options[index]){s.selectedIndex=index;s.dispatchEvent(new Event('change'))}
      $('#imageReader').scrollIntoView({block:'start'})
    },isExtra?3:extra.hits?0:2)
  }
  imageFinding(entries,false)
  if(!entries.length)imageFinding(extended,true)
  if(!findings.length&&cards.length){
    const c=cards[0]
    add(c.name,c.source,'数据概览',area=>c.draw(make(area,'div',undefined,'drBody')),()=>{$('#backNumbers').click();showPage('numbers')},4)
  }
  findings.sort((a,b)=>a.priority-b.priority)
  const brief=make(root,'article',undefined,'brief digest reportDigest')
  const board=make(brief,'div',undefined,'auditBoard'+(findings.length>5?' auditMany':''))
  const rail=make(board,'div',undefined,'briefGrid auditRail')
  const stage=make(board,'section',undefined,'reportStage')
  const top=make(stage,'div',undefined,'auditTop')
  const tag=make(top,'b')
  let active=0
  const action=button(top,'',()=>findings[active].open(content))
  const content=make(stage,'div',undefined,'auditContent')
  content.setAttribute('aria-live','polite')
  make(rail,'div','核查要点 · '+findings.length+' 项','auditLabel')
  const list=findings.map((f,i)=>{
    const row=make(rail,'section',undefined,'auditRow')
    const txt=make(row,'div')
    make(txt,'small',String(i+1).padStart(2,'0')+'　'+f.kind)
    make(txt,'h3',f.title)
    make(txt,'p',f.description)
    const b=button(row,'',()=>paint(i))
    b.setAttribute('aria-label','查看'+f.title)
    return b
  })
  function paint(i){
    const f=findings[i]
    active=i
    list.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)))
    tag.textContent=String(i+1).padStart(2,'0')+'　/　'+f.kind
    action.textContent=(f.kind==='图像线索'||f.kind==='扩展检索'?'查看图像证据':'查看数据证据')+' ↗'
    content.replaceChildren()
    f.draw(content)
    const prior=reportFocus.get(p)
    const choice=content.querySelector('select')
    if(prior?.title===f.title&&choice?.options[prior.selected]){
      choice.selectedIndex=prior.selected
      choice.dispatchEvent(new Event('change'))
    }
    const remember=()=>reportFocus.set(p,{title:f.title,selected:choice?.selectedIndex})
    remember()
    content.onchange=remember
    content.onclick=remember
  }
  if(list.length)paint(Math.max(0,findings.findIndex(f=>f.title===reportFocus.get(p)?.title)))
  else{
    stage.remove()
    const checked=im.pairs||im.bands.pairs||im.local.eligible||extra.samples||src.runs.length||mathRows(p).length||p.report.tables.some(t=>t.numeric)
    make(rail,'h3',checked?'已检查的项目未发现明显异常':'可检查的材料有限')
    make(rail,'p',checked?'下方完整分析列出了检查范围和方法。':'可以添加附录或实验数据表继续检查。')
    board.classList.add('auditEmpty')
  }
  const info=detail(brief,'检查范围与补充材料')
  make(info,'p','论文内相似候选 '+same+' 组，跨文件 '+extra.hits+' 组。'+(extended.length?'扩展检索展示 '+extended.length+' 组，单独计数。':''))
  if(src.runs.length)make(info,'p','单组筛查覆盖 '+src.runs.length+' 段记录，发现 '+src.patterns.length+' 条提示。')
  if(p.extraTables?.length)make(info,'p','关联工作表 '+p.extraTables.length+' 张，发现 '+attachedCount(p)+' 条提示。')
  if(p.total>p.pages.length||p.report.missing.length)make(brief,'p','部分正文未读取或文字过少，详细范围见完整分析。')
  for(const err of p.linkErrors)make(brief,'p',err,'error')
  addNext(info,p)
}

function expandedGallery(p){
  return p.cross.flatMap(c=>(c.extended||[]).map(h=>({h,c,name:'扩展检索',views:h.views,labels:h.labels,move:h.direction})))
}
function galleryEntries(p){
  const same=pairsFor(p),entries=[]
  for(const c of p.cross)for(const h of c.hits)entries.push({h,c,name:'跨文件',views:h.views,labels:h.labels,move:h.direction})
  for(const pair of same){
    const h=pair.band
    entries.push({pair,h,name:'论文内',views:h?[h.context,h.preview]:pair.crops||pair.views.map(v=>p.pages[v.page-1]?.src),labels:h?.labels,move:h?.op})
  }
  return entries
}
function addNext(brief,p){
  const next=make(brief,'div',undefined,'nextActions')
  make(next,'b','还缺什么材料？')
  make(next,'p',p.cross.length?'这里只比较了已添加的文件。如果论文引用了补充图，可以再加一份附录 PDF 继续检查。':'只有主文时，无法核对补充图或其他论文里的图片。添加相关 PDF 后系统会自动比对。')
  if(p.chart){
    const a=make(next,'a','查找这篇论文的补充材料 ↗　')
    a.href=originalAuthors;a.target='_blank';a.rel='noopener'
  }
  button(next,'添加附录 PDF',()=>$('#docFiles').click())
  const guide=detail(brief,'几个常见词是什么意思？')
  for(const [key,value] of [['条带与泳道','图上的深色印迹叫条带。并排的样本各占一条纵向通道，叫泳道。'],['对照','用于比较的参照样本。如果几组实验使用同一对照，图片可能合理重复。'],['相关系数','表示两个图案或两列数值变化有多一致。越接近 1，走势越相似。'],['GEO','存放基因表达数据的公共数据库。GSE 开头的编号用来找到一项研究的数据。'],['P 值','在零假设成立时，得到当前或更极端结果的概率。']]){
    const line=make(guide,'p');make(line,'b',key+'　');line.append(value)
  }
}
function readerGallery(brief,p,entries,idx=0){
  const gallery=make(brief,'div',undefined,'readerGallery')
  const head=make(gallery,'div',undefined,'row')
  make(head,'h3','看原图，找相似处')
  const select=make(head,'select')
  select.setAttribute('aria-label','选择一组图片')
  const desc=e=>e.c?'主文 '+e.h.page+' 页与附件 '+e.h.other+' 页'+(e.labels?.every(Boolean)?' · '+e.labels.join(' ↔ '):''):'主文 '+e.pair.views.map(x=>x.page).filter((v,i,a)=>a.indexOf(v)===i).join('、')+' 页'
  entries.forEach((e,i)=>select.add(new Option((i+1)+' / '+entries.length+'　'+desc(e),i)))
  const prev=button(head,'上一组',()=>paint(select.selectedIndex-1))
  const next=button(head,'下一组',()=>paint(select.selectedIndex+1))
  const content=make(gallery,'div')
  function paint(i){
    select.selectedIndex=i
    prev.disabled=i===0;next.disabled=i===entries.length-1
    content.replaceChildren()
    const e=entries[i],h=e.h
    make(content,'b','第 '+(i+1)+' 组 · '+desc(e)+(e.c?' · '+e.c.name:''))
    const labels=e.labels?.every(Boolean)
    if(h?.rank!=null){
      make(content,'p','扩展检索 · '+h.peaks+' 个深色峰 · 最佳方向为'+h.direction+'。等间距条带容易相似，单独列出。','factLine')
      make(content,'small','检索分 '+h.rank+' · 灰度相关 '+h.score+' · 纹理相关 '+h.texture+' · 去背景相关 '+h.residual+(h.alternatives||[]).map(a=>' · 其他窗口'+a.direction+' '+a.rank).join(''))
    }
    const tip=e.c?'看红框和蓝框里的深色图案。':h?'左图标出两个位置，右图将它们上下对齐。':'请比较区域 A 和 B 的纹理。相似度可能受背景和图片分辨率影响。'
    make(content,'p',tip+(e.move&&e.move!=='原向'?'其中一块经过'+e.move+'后更相似。':'')+(h?.lanes?'另外检测到连续四个深色区域的形状相近。':''))
    const grid=make(content,'div',undefined,'readerPictures')
    e.views.forEach((src,j)=>{
      const col=make(grid,'figure')
      const img=make(col,'img');img.src=src;zoomable(img);img.alt=j?'第二处对照图':'第一处对照图'
      make(col,'figcaption',e.c?(j?'附件 · 蓝框':'主文 · 红框'):h?(j?'对齐后 · 上方对应红框，下方对应蓝框':'原图 · 红框与蓝框'):'区域 '+'AB'[j]+' · 主文第 '+e.pair.views[j].page+' 页')
    })
    drawLocator(grid,e,p)
    if(labels)make(content,'p','程序读到的图旁文字为 '+e.labels.join(' 和 ')+'。小字可能读错，请以原图为准。')
    make(content,'p',labels&&e.labels[0]!==e.labels[1]?'值得回查的是，两处名称不同。查看图注是否说明共用对照或来自同一次实验。':'建议对照图注，看这两处是否代表不同的样本或时间点。')
    const actions=make(content,'div',undefined,'row')
    if(e.c){
      button(actions,'打开论文原页 ↗',()=>openPage(h.page))
      button(actions,'打开附件原页 ↗',()=>openOther(e.c.file,h.other))
    }else button(actions,'查看选区 ↗',()=>inspectPair(p,e.pair))
  }
  select.onchange=()=>paint(select.selectedIndex)
  paint(idx)
}

