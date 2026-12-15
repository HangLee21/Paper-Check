// Only called after scanning. Each rule is scoped to these exact document versions.
function checkCourse(scan,items){
  if(scan.sha!=='021a3d38a40473311a0fd468ae8675c8b29631a00551e0c321e6347ff9b503bd')return []
  const patent=scan.cross.find(c=>c.sha==='5e5fbe30b828c972e818031e2081a9dd57c4f0dd36c6d21e4c7fb024b3732458')
  const norm=s=>String(s||'').toLowerCase().replace(/[\s‐‑–-]/g,'')
  const rules={
    1:['Dicer','CD9','水平翻转'],
    7:['tRNA-Met','tRNA-Met','翻转'],
    8:['pre-miR-21','tRNA-Val'],
    9:['pre-miR-21','tRNA-Leu']
  }
  const needs={
    2:'要判断两幅图是否来自同次实验，需要实验编号和原始膜。',
    3:'要区分两次实验，需要批次记录和原始膜。',
    4:'需要补充图 S3A，才能定位最后三道。',
    5:'时间点和分子量标记需要采集记录与未裁剪原图。',
    6:'作者稿补图为 S1 至 S7。图 S1 的 I 面板提到 TSG101，可能是资料中的 S11，需核对图号和实验记录。'
  }
  return items.map(([fig,pages,claim],i)=>{
    const id=i+1
    const row=(status,reason,matches=[])=>({id,fig,claim,status,reason,matches})
    if(needs[id])return row(id===6?'图号待核对':id===4?'需核对补图':'需实验记录',needs[id])
    if(!rules[id])return row('未评估','暂无对应规则。')
    const cross=id!==1
    if(cross&&!patent)return row('缺指定专利','请添加 WO2015085096A1 对应版本。')
    const [a,b,expected]=rules[id]
    const source=cross?[...patent.hits,...(patent.extended||[])]:scan.bands
    const matches=source.filter(h=>{
      const [x,y]=(h.labels||[]).map(norm)
      return pages.includes(h.page)&&(!cross||h.other===103)&&
        ((x===norm(a)&&y===norm(b))||(!cross&&x===norm(b)&&y===norm(a)))
    })
    if(!matches.length)return row('未匹配',a+' 与 '+b+' 未同时匹配指定页和标签。'+(cross&&!patent.extended?'旧快照未做扩展检索。':''))
    const ok=h=>!expected||(expected==='翻转'?['水平翻转','垂直翻转'].includes(h.direction):h.op===expected)
    const hit=matches.find(ok)||matches[0]
    const move=hit.direction||hit.op
    const lead='主文第 '+hit.page+' 页'+(cross?' ↔ 专利第 '+hit.other+' 页':'')+'，'+a+' ↔ '+b+'。'
    if(!ok(hit))return row('方向不符',lead+'最佳方向为'+move+'，未复现资料所说的'+expected+'。',matches)
    if(hit.rank!=null){
      const rival=source.find(h=>h.rank>hit.rank&&h.page===hit.page&&norm(h.labels?.[0])===norm(a)&&h.labels?.[1]&&norm(h.labels[1])!==norm(b))
      return row('扩展候选',lead+move+'后有 '+hit.peaks+' 个深色峰对齐。'+(rival?'同页同名条带与 '+rival.labels[1]+' 的检索分更高。':''),matches)
    }
    return row('常规候选对应',lead+move+'，共 '+matches.filter(ok).length+' 处局部对应。',matches)
  })
}
if(typeof module!=='undefined')module.exports=checkCourse
