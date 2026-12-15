// Static procedural illustrations. Coordinates are decorative, not research data.
function art(){
  for(const id of ['cell']){
    const canvas=document.getElementById(id)
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)continue
    const g=canvas.getContext('2d')
    canvas.width=w*2;canvas.height=h*2;g.scale(2,2)
    let seed=782
    function rand(){seed=seed*16807%2147483647;return seed/2147483647}
    if(id==='cell'){
      g.translate(w*.52,h*.79)
      for(let n=0;n<7800;n++){
        const a=rand()*6.28,r=(.79+.21*rand())*w*.43*Math.sqrt(1-rand()**2)
        const radius=r*(1+.08*Math.sin(a*8)+.06*Math.cos(a*5))
        g.fillStyle=n%7?'rgba(118,230,206,'+rand()*.85+')':'#edbc81'
        g.fillRect(radius*Math.cos(a),radius*Math.sin(a),rand()*1.4,1.1)
      }
      continue
    }
  }
}
window.addEventListener("resize",art)
showPage("home")
