function advancedTotals(p){
  const parts=(p.publisher?.books||[]).flatMap(b=>b.sheets.filter(s=>s.advanced).map(s=>({...s.advanced,sheet:s.sheet,url:b.url})))
  const items=parts.flatMap(a=>a.items.map(v=>({...v,sheet:a.sheet,url:a.url})))
  if(p.publisher?.window)items.push(p.publisher.window)
  return {items,pairs:parts.reduce((s,a)=>s+a.pairs,0),checked:parts.reduce((s,a)=>s+a.checked,0),truncated:parts.some(a=>a.truncated),flags:items.filter(v=>v.flag)}
}
function advNum(x){return x==null?'—':String(+x.toPrecision(4))}
function advText(v){
  const loc=(v.sheet?v.sheet+'　':'')+v.where
  if(v.variance){
    const factor=v.observed?advNum(1/v.observed)+' 倍':'无法计算倍数'
    return (v.sheet||v.where)+'　'+(v.tail==='低'?'各组波动差距较大':'各组波动很接近')+'。最大方差与最小方差之比为 '+factor+'。'
  }
  if(v.kind==='显著性临界区')return v.n+' 个 P 值中 '+v.significant+' 个小于 0.05。临界线下方有 '+v.below+' 个，上方有 '+v.above+' 个。'+(v.p==null?'附近不足 10 个，暂不检验聚集。':'')
  if(v.kind==='加噪后近似重合')return loc+'　线性拟合后剩下的波动只有原来的 '+advNum(100*v.relative)+'%，请核对单位换算和数据来源。'
  if(v.kind==='数字偏好')return loc+'　小数点后第 '+v.places+' 位最常见的是 '+v.hist.indexOf(Math.max(...v.hist))+'，出现 '+Math.max(...v.hist)+' / '+v.n+' 次。'
  return loc+'　'+(v.kind==='间距过齐'?'排序后的相邻间距过于一致。':'排序后头尾配对，数值接近镜像对称。')
}
function advBar(root,v,low=0){
  const [a,mid,b]=v.interval,span=1-low
  const box=make(root,'div',undefined,'simPlot')
  const pct=x=>(x-low)/span*100+'%'
  const range=make(box,'i')
  range.style.left=pct(a);range.style.width=(b-a)/span*100+'%'
  const mark=make(box,'b');mark.style.left=pct(v.observed)
  make(root,'small','红点为实际值 '+advNum(v.observed)+'　·　色带为 '+v.draws.toLocaleString('zh-CN')+' 次模拟中间 95% 的范围 '+advNum(a)+' 至 '+advNum(b)+'　·　中位数 '+advNum(mid))
}
function renderAdvanced(root,a){
  if(!a||(!a.checked&&!a.items?.length))return
  const box=make(root,'section',undefined,'simSection')
  const flags=a.items.filter(v=>v.flag),vars=a.items.filter(v=>v.variance)
  make(box,'h3','进阶筛查 · '+flags.length+' 条提示')
  make(box,'p',a.checked+' 段数值　·　'+vars.length+' 次方差比较　·　'+a.pairs+' 对数列比对'+(a.truncated?'　·　每张表最多检查前 32 段':''))
  for(const v of flags.filter(v=>!v.variance))make(box,'p',v.kind+'　'+advText(v),'factLine')
  if(vars.length){
    const v=vars.find(v=>v.flag)||vars[0]
    make(box,'b',v.flag?advText(v):(v.sheet||v.where)+'　示例 · 方差比在模拟范围内或经校正未达提示阈值')
    make(box,'p','方差表示数据有多分散。这里用最小方差除以最大方差，越接近 1，各组波动越相似。')
    advBar(box,v)
    make(box,'p','模拟双侧 P = '+advNum(v.p)+'，同类比较校正后为 '+advNum(v.adjusted)+'。'+(v.robust!=null?'另用对极端值较稳健的 Brown–Forsythe 检验，P = '+advNum(v.robust)+(v.reported!=null?'，原表 '+v.reportedCell+' 为 '+v.reported:'')+'。':''))
    if(v.flag&&v.tail==='低'&&v.robust>=.05)make(box,'p','两种方法的判断不同。先看极端值、分组条件和分布形状，再解释波动差异。')
    const d=detail(box,'查看各组方差与模拟条件')
    for(const t of vars){
      make(d,'b',(t.sheet||'')+'　'+t.where+'　'+(t.flag?'值得回查':''))
      table(d,['组别','数量','样本方差','标准差'],t.variance.map((x,i)=>[t.names?.[i]||'第 '+(i+1)+' 段',t.sizes[i],advNum(x),advNum(Math.sqrt(x))]))
      make(d,'p','比值 '+advNum(t.observed)+'　·　模拟范围 '+advNum(t.interval[0])+' 至 '+advNum(t.interval[2])+'　·　校正 P = '+advNum(t.adjusted))
      if(t.url){const link=make(d,'a','查看期刊原表 ↗');link.href=t.url;link.target='_blank';link.rel='noopener'}
    }
    make(d,'p','组间模拟保留各组样本量，假设独立、正态、同方差。默认比较同表同起点的数值列，需确认单位和实验条件可比。单列 48–512 个未排序数值按顺序分四段，随机打乱 4,999 次。')
  }else make(box,'p','方差模拟需要至少三组可比较的数值，或一段 48–512 个未排序数值。')
  const windowResult=a.items.find(v=>v.kind==='显著性临界区')
  if(windowResult&&!windowResult.flag)make(box,'p',advText(windowResult))
  const d=detail(box,'统计方法与全部结果')
  if(a.items.length)table(d,['方法','位置','结果','P 值','校正 P'],a.items.map(v=>[v.kind,(v.sheet||'')+' '+v.where,v.flag?'回查':v.p==null?'仅计数':'未触发',advNum(v.p),advNum(v.adjusted)]))
  make(d,'p','至少 12 个连续数值、5 种取值。跳过时间序列所在区块、编号和已识别的汇总列。比较相同长度的列和单列前后两半，拟合后残余标准差不超过原来的 6% 时提示近似重合，需排除指标换算。')
  make(d,'p','20–256 个互异值才检验间距和对称性。分别用连续均匀分布和正态分布模拟 1,999 次。数字偏好要求至少 50 个值且至少 20 个不同，检验推算精度下的末位是否均匀，仪器刻度会影响结果。')
  make(d,'p','P 值只统计已识别的精确值。比较 [0.045, 0.05) 和 [0.05, 0.055) 的数量，至少 10 项时以两边等概率做单侧二项检验。论文筛选、重复检验和四舍五入都会影响结果。')
  make(d,'p','模拟种子 257031。同类 P 值用 Bonferroni 校正，期刊附件按本篇汇总，另传表按工作表计算。校正后低于 0.05 才提示。')
}
function renderPairSimulation(box,p){
  const ms=p.matrices.filter(m=>m.simulation)
  if(!ms.length)return
  make(box,'h3','蒙特卡洛模拟 · 同组样本是否更像？')
  make(box,'p','按样本名称识别两两重复的组，保留每个样本的完整数据，随机重新配对。比较真实配对和随机配对的平均相关系数。')
  for(const m of ms){
    const v=m.simulation
    make(box,'b',m.platform+'　·　'+v.pairs+' 对样本')
    if(!v.draws){make(box,'p','不足三对可识别的重复样本，跳过模拟。');continue}
    advBar(box,v,-1)
    make(box,'p',(v.observed>v.interval[2]?'同组样本整体比随机配对更相似。':v.observed<v.interval[0]?'同组样本整体比随机配对更不相似。':'同组平均值落在随机配对的常见范围。')+'双侧 P = '+advNum(v.p)+'（按平台分别计算）。')
  }
  make(box,'small','这是分组检查。每组仅两个样本时，跳过组间方差模拟。')
}
