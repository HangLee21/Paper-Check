"""Find and compare horizontal framed regions without page or figure templates."""
import base64
from labels import margin,read_labels
import fitz
import cv2 as cv
import numpy as np
from itertools import combinations

def panels(a):
    rects=[]
    for c in cv.findContours((a<115).astype('uint8'),cv.RETR_LIST,cv.CHAIN_APPROX_SIMPLE)[0]:
        x,y,w,h=cv.boundingRect(c)
        if w<96 or h<20 or not 3<=w/h<=15 or cv.contourArea(c)<.85*w*h:continue
        if any(abs(x-l)+abs(y-t)+abs(w-r)+abs(h-b)<18 for l,t,r,b in rects):continue
        tile=a[y+4:y+h-4,x+4:x+w-4]
        if tile.std()<6 or np.mean(tile>245)>.8:continue
        rects.append((x,y,w,h))
        if len(rects)>=40:break
    return sorted(rects,key=lambda r:(r[1],r[0]))

def match(a,rs):
    tiles=[]
    for x,y,w,h in rs:
        tile=cv.resize(a[y+4:y+h-4,x+4:x+w-4],(160,32),interpolation=cv.INTER_AREA).astype('float32')
        tiles.append(tile)
    rows=[]
    tried=0
    for i,j in combinations(range(len(rs)),2):
        x,y,w,h=rs[i]
        l,t,r,b=rs[j]
        if not .8<=w/r<=1.25 or not .7<=h/b<=1.43:continue
        if x<l+r and l<x+w and y<t+b and t<y+h:continue
        tried+=1
        A,B=tiles[i],tiles[j]
        tests=[]
        for k,C in enumerate((B,B[:,::-1],B[::-1],B[::-1,::-1])):
            for width in (144,160,176):
                raw=cv.resize(C,(width,32))
                for pos in (0,28,56):
                    src=A[6:26,pos:pos+104]
                    if src.std()<6:continue
                    _,score,_,(u,v)=cv.minMaxLoc(cv.matchTemplate(raw,src,cv.TM_CCOEFF_NORMED))
                    if score<.8:continue
                    dst=raw[v:v+20,u:u+104]
                    if dst.std()<6:continue
                    def residual(z):return z-cv.GaussianBlur(z,(0,0),3)
                    f,g=residual(src),residual(dst)
                    hp=float(np.sum(f*g)/(np.linalg.norm(f)*np.linalg.norm(g)+1e-8))
                    tests.append((score,hp,k,pos,width,u,v))
        if tests:
            score,hp,k,pos,width,u,v=max(tests)
            if hp<.8:continue
            src=A[6:26,pos:pos+104]
            raw=cv.resize((B,B[:,::-1],B[::-1],B[::-1,::-1])[k],(width,32))
            aligned=raw[v:v+20,u:u+104]
            if k in (1,3):u=width-u-104
            if k in (2,3):v=32-v-20
            def sub(rect,left,top,scale):
                x,y,w,h=rect
                return [x+4+left*(w-8)/scale,y+4+top*(h-8)/32,104*(w-8)/scale,20*(h-8)/32]
            boxes=[sub(rs[i],pos,6,160),sub(rs[j],u,v,width)]
            # Preserve absolute intensities in the aligned preview.
            preview=np.vstack([src,np.full((3,104),255),aligned]).astype('uint8')
            rows.append(dict(score=round(score,5),texture=round(hp,5),op=['原向','水平翻转','垂直翻转','旋转 180°'][k],
                rects=[rs[i],rs[j]],native=boxes,ids=[i+1,j+1],scale=width/160,
                preview=png(preview)))
    return rows,tried


def png(image):
    return 'data:image/png;base64,'+base64.b64encode(cv.imencode('.png',image)[1]).decode()


def scan_bands(data,figures):
    hits=[]
    count=tried=processed=0
    with fitz.open(stream=data,filetype='pdf') as pdf:
        for idx,f in enumerate(figures):
            if processed>=15 or tried>=1800:break
            if not f.get('xref') or pdf[f['page']-1].rotation:continue
            try:
                info=pdf.extract_image(f['xref'])
                if not info or info['width']*info['height']>10000000:continue
                a=cv.imdecode(np.frombuffer(info['image'],np.uint8),cv.IMREAD_GRAYSCALE)
                if a is None or min(a.shape)<96:continue
                processed+=1
                rects=panels(a)
                count+=len(rects)
                rows,n=match(a,rects)
                tried+=n
                for hit in rows:
                    left,top,w,h=f['box']
                    hit.update(a=idx,b=idx,page=f['page'],boxes=[
                        [left+x*w/a.shape[1],top+y*h/a.shape[0],dx*w/a.shape[1],dy*h/a.shape[0]]
                        for x,y,dx,dy in hit['native']])
                    # Include neighboring labels and preserve native coordinates for auditing.
                    x0=max(0,min(r[0] for r in hit['rects'])-120)
                    y0=max(0,min(r[1] for r in hit['rects'])-50)
                    x1=max(r[0]+r[2] for r in hit['rects'])+24
                    y1=max(r[1]+r[3] for r in hit['rects'])+20
                    region=cv.cvtColor(a[y0:y1,x0:x1],cv.COLOR_GRAY2BGR)
                    for (x,y,dx,dy),color in zip(hit['native'],[(30,50,210),(165,115,0)]):
                        cv.rectangle(region,(round(x-x0)-2,round(y-y0)-2),(round(x+dx-x0)+2,round(y+dy-y0)+2),color,2)
                    if region.shape[1]>820:
                        region=cv.resize(region,(820,round(region.shape[0]*820/region.shape[1])),interpolation=cv.INTER_AREA)
                    hit['context']=png(region)
                    hit['_labels']=[margin(a,r,rects) for r in hit['rects']]
                    hits.append(hit)
            except (cv.error,RuntimeError,ValueError,KeyError):
                continue
    hits.sort(key=lambda r:min(r['score'],r['texture']),reverse=True)
    labels=read_labels([m for h in hits[:20] for m in h.pop('_labels')])
    for i,h in enumerate(hits[:20]):h['labels']=labels[2*i:2*i+2]
    return dict(figures=processed,panels=count,pairs=tried,hits=hits[:20],count=len(hits))
