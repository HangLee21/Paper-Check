// Scientific illustration only. The points do not represent paper measurements.
export function startSky(canvas){
  let enabled=false,timer=0,w=1,h=1,frame=0,last=0,mx=0,my=0,dx=0,dy=0
  const ctx=canvas.getContext('2d'),tau=Math.PI*2
  const hero=canvas.parentElement
  hero.addEventListener('pointermove',e=>{
    const r=hero.getBoundingClientRect()
    mx=(e.clientX-r.x)/r.width-.65;my=(e.clientY-r.y)/r.height-.5
  })
  hero.addEventListener('pointerleave',()=>{mx=my=0})
  const stars=Array.from({length:170},(_,i)=>[Math.sin(i*104.13)*.5+.5,Math.sin(i*31.67)*.5+.5,i%3])
  const curves=Array.from({length:110},(_,i)=>Array.from({length:161},(_,j)=>{
    const v=i/110*tau,u=j/160*tau
    const radius=1+.28*Math.cos(3*u+v)+.12*Math.cos(2*u-v)
    return [Math.cos(u)*radius,Math.sin(u)*radius,.49*Math.sin(3*u+v)+.15*Math.cos(u+2*v),u]
  }))
  function render(){
    dx+=(mx-dx)*.06;dy+=(my-dy)*.06
    const a=frame*.0022+dx*.35,b=.92+dy*.38+.13*Math.sin(frame*.009),sa=Math.sin(a),ca=Math.cos(a),sb=Math.sin(b),cb=Math.cos(b)
    ctx.clearRect(0,0,w,h)
    for(const [x,y,id] of stars){
      ctx.fillStyle='rgba(188,214,255,'+(.25+.16*Math.sin(frame*.035+x*100))+')'
      ctx.fillRect(x*w,y*h,1+id*.42,1+id*.42)
    }
    ctx.save()
    ctx.translate(w*.51+dx*17,h*.49+dy*15)
    ctx.rotate(-.31)
    const r=Math.min(w*.272,h*.395)
    const g=ctx.createLinearGradient(-r,-r,r,r)
    g.addColorStop(0,'#70dcbc');g.addColorStop(.45,'#94c5b8');g.addColorStop(.8,'#e7c098');g.addColorStop(1,'#fff5c8')
    ctx.globalCompositeOperation='lighter'
    for(let i=0;i<curves.length;i++){
      const line=curves[i]
      ctx.beginPath()
      const index=Math.floor((i*31+frame*.46)%160)
      for(let j=0;j<line.length;j++){
        const [x,y,z]=line[j]
        const x1=(x*ca-y*sa)*r*1.22,y1=((x*sa+y*ca)*cb-z*sb)*r
        ctx.lineTo(x1,y1)
        if(j===index&&i%3===0){
          ctx.fillStyle='#b7edff';ctx.globalAlpha=.85
          ctx.fillRect(x1-1,y1-1,2,2)
        }
      }
      ctx.globalAlpha=.136+.069*Math.sin(i*.19+frame*.016)
      ctx.lineWidth=i%6===0?1.2:.58;ctx.strokeStyle=g;ctx.stroke()
    }
    ctx.restore()
  }
  function loop(t){
    if(!enabled)return
    if(t-last>=45){frame++;last=t;render()}
    timer=requestAnimationFrame(loop)
  }
  function resize(){
    if(!canvas.clientWidth)return
    w=canvas.clientWidth;h=canvas.clientHeight
    const ratio=Math.min(devicePixelRatio||1,2)
    canvas.width=w*ratio;canvas.height=h*ratio
    ctx.setTransform(ratio,0,0,ratio,0,0);render()
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  return {resize,play(v){if(enabled===v)return;enabled=v;cancelAnimationFrame(timer);if(v)loop(0);else render()}}
}
