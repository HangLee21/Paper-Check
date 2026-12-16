export function make(el,tag,text='',cls=''){
  const child=document.createElement(tag)
  child.textContent=text
  if(cls)child.className=cls
  el.append(child)
  return child
}
export const info=(el,txt)=>make(el,'p',txt,'detail')
export const heading=(el,txt)=>make(el,'h3',txt)
export const fmt=n=>Number.isFinite(n)?String(+n.toPrecision(6)):'超出范围'
export function kpis(root,pairs){
  const k=make(root,'div','','kpi')
  for(const [n,label] of pairs){
    const item=make(k,'div');make(item,'b',n);make(item,'span',label)
  }
}
