"""Screen textured, non-overlapping patches in PDF thumbnails."""
import cv2 as cv
import numpy as np
from itertools import combinations_with_replacement

def textured(tile, mask):
    # Require signal away from bright bars and dividers in multiple quadrants.
    parts=[tile[i:i+18,j:j+18][mask[i:i+18,j:j+18]] for i in (0,18) for j in (0,18)]
    return sum(part.size>=64 and part.std()>=5 for part in parts)>=2


def screen(figures,valid,whole):
    pool=valid[:10]
    hits=[]
    def region(i,x,y,w,h):
        a,b,c,d=figures[i]['box']
        return [a+c*x/w,b+d*y/h,c*36/w,d*36/h]
    for (i,src),(j,dst) in combinations_with_replacement(pool,2):
        if (i,j) in whole:continue
        if i!=j and figures[i]['page']==figures[j]['page']:
            a,b,c,d=figures[i]['box']
            x,y,w,h=figures[j]['box']
            if a<x+w and x<a+c and b<y+h and y<b+d:continue
        H,W=src.shape
        h,w=dst.shape
        best=None
        tiles=[]
        for y in range(0,H-35,24):
            for x in range(0,W-35,24):
                tile=src[y:y+36,x:x+36]
                if tile.std()<13 or np.mean(tile>245)>.65:continue
                if min(part.std() for part in (tile[:18,:18],tile[:18,18:],tile[18:,:18],tile[18:,18:]))<7:continue
                tiles.append((float(tile.std()),x,y))
        for _,x,y in sorted(tiles,reverse=True)[:8]:
            t=src[y:y+36,x:x+36]
            for k,r in enumerate((t,t[:,::-1],t[::-1],t[::-1,::-1])):
                scores=cv.matchTemplate(dst,r,cv.TM_CCOEFF_NORMED)
                if i==j:scores[max(0,y-35):y+36,max(0,x-35):x+36]=-1
                _,score,_,(u,v)=cv.minMaxLoc(scores)
                if score<.97 or (best and score<=best['score']):continue
                other=dst[v:v+36,u:u+36]
                # Mask gutters and compare residual texture after removing row/column effects.
                mask=cv.erode(((r<242)&(other<242)).astype('uint8'),np.ones((3,3),'uint8')).astype(bool)
                if mask.mean()<.42:continue
                interior=cv.erode(mask.astype('uint8'),np.ones((3,3),'uint8')).astype(bool)
                if not textured(r,interior) or not textured(other,interior):continue
                def residual(a):
                    z=a.astype(float)
                    return (z-z.mean(axis=0)-z.mean(axis=1)[:,None])[mask]
                left,right=residual(r),residual(other)
                if min(left.std(),right.std())<5 or np.corrcoef(left,right)[0,1]<.85:continue
                best=dict(a=i,b=j,op=['原向','水平翻转','垂直翻转','旋转 180°'][k],score=round(score,5),
                          boxes=[region(i,x,y,W,H),region(j,u,v,w,h)])
        if best:hits.append(best)
    return dict(eligible=len(pool),hits=sorted(hits,key=lambda r:-r['score'])[:20])

