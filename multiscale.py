"""Second-pass image retrieval. Pixel arrays only, no labels, page numbers or paths."""
import numpy as np
import cv2 as cv
from scipy.signal import find_peaks

def peaks(z):
    v=-cv.GaussianBlur(z.mean(0)[None,:],(5,1),1)[0]
    return find_peaks(v,distance=5,prominence=max(2,.12*np.ptp(v)))[0]

def corr(a,b):
    return float(cv.matchTemplate(np.ascontiguousarray(a),np.ascontiguousarray(b),cv.TM_CCOEFF_NORMED)[0,0])

def metrics(t,d):
    def hp(z):return z-cv.GaussianBlur(z,(0,0),3)
    def row(z):return z-z.mean(1,keepdims=True)
    def residual(z):return row(z)-row(z).mean(0,keepdims=True)
    return corr(t,d),corr(hp(t),hp(d)),corr(row(t),row(d)),corr(residual(t),residual(d))

def schedule(tiles):
    for i,z in enumerate(tiles):
        p=peaks(z)
        if len(p)<4:continue
        for x,w in [(2,70),(21,70),(40,70),(5,102)]:
            v=z[3:21,x:x+w]
            ps=peaks(v)
            if len(ps)<3 or v.std()<5:continue
            yield i,x,w,v,ps

def search(left,right,short):
    targets=[(j,z,peaks(z)) for j,z in enumerate(right)]
    targets=[(j,z,ps) for j,z,ps in targets if len(ps)>=4]
    tried=0
    for i,x,w,t,ps in schedule(left):
        if (len(ps)==3)!=short:continue
        spans={}
        for j,z,pts in targets:
            for start in range(len(pts)-len(ps)+1):
                q=pts[start:start+len(ps)]
                for flip in (0,1):
                    s=ps if not flip else w-1-ps[::-1]
                    scale=(q[-1]-q[0])/(s[-1]-s[0])
                    if not .55<=scale<=1.6:continue
                    err=np.max(np.abs(q-q[0]-(s-s[0])*scale))
                    if err>max(3,np.median(np.diff(q))*.3):continue
                    width=round(scale*w)
                    for nw in (width-2,width,width+2):
                        u=round(q.mean()-(s.mean()+.5)*nw/w+.5)
                        if nw<40 or nw>112 or u< -4 or u+nw>116:continue
                        spans.setdefault((j,nw,flip),[]).append(u)
        for (j,nw,flip),starts in spans.items():
            b=right[j]
            for h in (12,15,18,21,24):
                src=cv.resize(t,(nw,h))
                if flip:src=src[:,::-1]
                for vert in (0,1):
                    a=src[::-1] if vert else src
                    if tried>=(90000 if short else 250000):
                        yield tried
                        return
                    tried+=1
                    vals=cv.matchTemplate(b,a,cv.TM_CCOEFF_NORMED)
                    _,score,_,(u,v)=cv.minMaxLoc(vals)
                    if score<(.96 if short else .85) or not any(abs(u-start)<=4 for start in starts):continue
                    d=b[v:v+h,u:u+nw]
                    if d.std()<4:continue
                    q=peaks(d)
                    if not short and len(q)!=len(ps):continue
                    e=peaks(a)
                    if not short and (len(e)!=len(q) or np.max(np.abs(q-e))>max(2,np.median(np.diff(q))*.2)):continue
                    scores=metrics(a,d)
                    if min(scores[:3])<.82 or scores[3]<.60:continue
                    if short and (min(scores)<.94 or len(q)<3):continue
                    rank=.7*min(scores[:3])+.3*scores[3]
                    yield (rank,i,j,flip+2*vert,(x,3,w,18),(u,v,nw,h),scores,len(q))
    yield tried

def retrieve(left,right):
    found={}
    count=0
    capped=False
    for reverse,(a,b) in enumerate(((left,right),(right,left))):
        for m in (value for short in (False,True) for value in search(a,b,short)):
            if isinstance(m,int):
                count+=m
                capped |= m in (90000,250000)
                continue
            rank,i,j,k,x,y,s,n=m
            if reverse:i,j,x,y=j,i,y,x
            key=(i,j,k)
            item=(rank,i,j,k,x,y,s,n)
            if key not in found or found[key]<item:found[key]=item
    return sorted(found.values(),reverse=True),count,capped

