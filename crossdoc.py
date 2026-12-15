"""Search page images in separate documents. No case-dependent coordinates."""
import hashlib
import cv2 as cv
import numpy as np
import fitz
from bands import png
from multiscale import retrieve
from lanes import lane_pairs
from labels import margin,read_labels
from scipy.signal import find_peaks

def raster(page):
    s=min(2.3,1850/max(page.rect.width,page.rect.height))
    pix=page.get_pixmap(matrix=fitz.Matrix(s,s),colorspace=fitz.csGRAY)
    return np.frombuffer(pix.samples,np.uint8).reshape(pix.height,pix.width)

def locate(a):
    frames=[]
    mask=cv.threshold(a,180,255,cv.THRESH_BINARY_INV)[1]
    contours=cv.findContours(mask,cv.RETR_LIST,cv.CHAIN_APPROX_SIMPLE)[0]
    for c in contours:
        x,y,w,h=cv.boundingRect(c)
        if w<75 or h<17 or not .80<=w/h<=13 or h>280 or cv.contourArea(c)<.84*w*h:continue
        if any(abs(x-i)+abs(y-j)+abs(w-l)+abs(h-m)<24 for i,j,l,m in frames):continue
        tile=a[y+3:y+h-3,x+3:x+w-3]
        if tile.std()<7 or np.mean(tile>243)>.72:continue
        frames.append((x,y,w,h))
        if len(frames)>=28:break
    return sorted(frames,key=lambda r:(r[1],r[0]))

def inventory(pdf):
    tiles=[]
    counts=[]
    for i in range(min(len(pdf),200)):
        p=pdf[i]
        if not p.get_images() and not p.get_image_info():continue
        a=raster(p)
        boxes=locate(a)
        if boxes:counts.append((i+1,len(boxes)))
        for x,y,w,h in boxes:
            # Tall frames may contain stacked rows. Sample evenly, including interior rows.
            pad=max(3,round(w*.022))
            inner=a[y+pad:y+h-pad,x+pad:x+w-pad]
            height=min(len(inner),round(w*.24))
            for t in np.linspace(0,len(inner)-height, min(6,int(np.ceil(len(inner)/height))) if len(inner)>height*1.4 else 1,dtype=int).tolist():
                crop=inner[t:t+height]
                if w>200:crop=cv.GaussianBlur(crop,(0,0),w/170)
                bg=np.percentile(crop,80)
                dark=np.maximum(bg-crop,0)
                profile=np.percentile(dark,90,axis=1)
                mark=np.flatnonzero(profile>max(5,profile.max()*.27))
                if len(mark)<3:continue
                lo=max(0,int(mark[0])-2);hi=min(len(crop),int(mark[-1])+3)
                crop=crop[lo:hi]
                if crop.std()<7:continue
                z=cv.resize(crop,(112,24),interpolation=cv.INTER_AREA).astype('float32')
                z=cv.GaussianBlur(z,(5,5),1)
                if np.std(z.mean(0))<.32*z.std() or z.std()<5 or np.mean(z>245)>.72:continue
                tiles.append((i+1,(x+pad,y+pad+t+lo,w-pad*2,len(crop)),z))
                if len(tiles)>=200:return tiles,counts
    return tiles,counts


def signature(z):
    return cv.resize((z.mean(0)+z.min(0)*.25)[None,:],(36,1),interpolation=cv.INTER_AREA).ravel()

def normalize(a):
    a=np.asarray(a)
    a=a-a.mean(axis=1,keepdims=True)
    return a/np.maximum(np.linalg.norm(a,axis=1,keepdims=True),1e-6)

def shortlist(A,B):
    if not A or not B:return []
    windows=[(5,102),(2,70),(40,70)]
    shifts=[(x,w) for w in (48,56,70,80,92,102) for x in range(0,113-w,3)]
    left=normalize([signature(z[:,x:x+w]) for x,w in windows for _,_,z in A])
    right=normalize([signature(z[:,x:x+w]) for x,w in shifts for _,_,z in B])
    scores=np.maximum(left@right.T,left[:,::-1]@right.T).reshape(len(windows),len(A),-1,len(B)).max(2)
    out=[]
    for k,(x,w) in enumerate(windows):
        for i in range(len(A)):
            for j in np.argsort(scores[k,i])[::-1][:6]:
                if scores[k,i,j]>.69:out.append((float(scores[k,i,j]),i,int(j),x,w))
    return sorted(out,reverse=True)[:1200]

def candidates(A,B):
    found={}
    pairs=shortlist(A,B)
    for _,i,j,start,length in pairs:
        a=A[i][-1][3:-3,start:start+length]
        b=B[j][-1]
        if a.std()<5:continue
        for width in ((66,70,75,80,86,92,102) if length>80 else (44,48,52,56,61,70)):
            src=cv.resize(a,(width,18),interpolation=cv.INTER_AREA)
            for k,t in enumerate((src,src[:,::-1],src[::-1],src[::-1,::-1])):
                _,score,_,(x,y)=cv.minMaxLoc(cv.matchTemplate(b,t,cv.TM_CCOEFF_NORMED))
                if score<.78:continue
                target=b[y:y+18,x:x+width]
                if target.std()<4:continue
                def hp(z):return z-cv.GaussianBlur(z,(0,0),3)
                u,v=hp(t),hp(target)
                texture=float(np.sum(u*v)/(np.linalg.norm(u)*np.linalg.norm(v)+1e-7))
                def center(z):return z-z.mean(axis=1,keepdims=True)
                u,v=center(t),center(target)
                detail=float(np.sum(u*v)/(np.linalg.norm(u)*np.linalg.norm(v)+1e-7))
                rank=min(score,texture,detail)
                if rank<.86:continue
                def informative(z):
                    profile=-cv.GaussianBlur(z.mean(0)[None,:],(5,1),1)[0]
                    return len(find_peaks(profile,prominence=max(2,np.ptp(profile)*.12),distance=5)[0])>=3
                if not informative(t) or not informative(target):continue
                key=i,j
                if key not in found or rank>found[key][0]:
                    found[key]=(rank,score,texture,detail,k,x,y,width,start,length,i,j)
    return sorted(found.values(),reverse=True),len(pairs)

def context(pdf,n,box,color):
    a=raster(pdf[n-1])
    x,y,w,h=map(round,box)
    l=max(0,x-max(210,w//2));t=max(0,y-90)
    z=cv.cvtColor(a[t:y+h+68,l:x+w+96],cv.COLOR_GRAY2BGR)
    cv.rectangle(z,(x-l-2,y-t-2),(x-l+w+2,y-t+h+2),color,2)
    if z.shape[1]>660:z=cv.resize(z,(660,max(1,round(660*z.shape[0]/z.shape[1]))),interpolation=cv.INTER_AREA)
    return png(z)

def embedded(pdf):
    items=[]
    for n in range(min(len(pdf),200)):
        p=pdf[n]
        if p.rotation:continue
        for img in p.get_image_info():
            rect=fitz.Rect(img['bbox'])&p.rect
            if min(rect.width,rect.height)<40 or rect.get_area()>.88*p.rect.get_area():continue
            scale=70/max(rect.width,rect.height)
            pix=p.get_pixmap(matrix=fitz.Matrix(scale,scale),clip=rect,colorspace=fitz.csGRAY)
            z=cv.resize(np.frombuffer(pix.samples,np.uint8).reshape(pix.height,-1),(48,48)).astype('float32')
            if z.std()<10:continue
            s=min(2.3,1850/max(p.rect.width,p.rect.height))
            items.append((n+1,[v*s for v in [rect.x0,rect.y0,rect.width,rect.height]],(z-z.mean())/z.std()))
            if len(items)>=80:return items
    return items

def compare_docs(data,other):
    sha=hashlib.sha256(other).hexdigest()
    if hashlib.sha256(data).hexdigest()==sha:raise ValueError('两个文件完全相同，请选择其他附件。')
    with fitz.open(stream=data,filetype='pdf') as a,fitz.open(stream=other,filetype='pdf') as b:
        if a.needs_pass or b.needs_pass:raise ValueError('请先解除 PDF 加密。')
        A,_=inventory(a);B,_=inventory(b)
        rows,tried=candidates(A,B)
        items=[]
        indexed={}
        directions=['原向','水平翻转','垂直翻转','旋转 180°']
        for rank,score,texture,detail,k,x,y,w,start,length,i,j in rows:
            def coords(tile,x,y,w):
                l,t,dx,dy=tile[1]
                return [l+x*dx/112,t+y*dy/24,w*dx/112,18*dy/24]
            items.append(dict(kind='条带窗口',page=A[i][0],other=B[j][0],boxes=[coords(A[i],start,3,length),coords(B[j],x,y,w)],
                direction=directions[k],score=round(score,4),texture=round(texture,4),detail=round(detail,4)))
            indexed[i,j]=items[-1]
        extra,windows=lane_pairs(A,B)
        for score,k,i,j,x,end,u,last,values in extra:
            def crop(tile,start,stop):
                l,t,w,h=tile[1]
                return [l+w*start/112,t,w*(stop-start)/112,h]
            if (i,j) not in indexed:
                items.append(dict(kind='连续条带',page=A[i][0],other=B[j][0],
                  boxes=[crop(A[i],x,end),crop(B[j],u,last)],direction=directions[k],score=round(score,4)))
                indexed[i,j]=items[-1]
            item=indexed[i,j]
            item['lanes']=dict(direction=directions[k],scores=[round(v,3) for v in values],overall=round(score,4))
        full=0
        source,target=embedded(a),embedded(b)
        for n,box,z in source:
            for m,dest,t in target:
                if abs(box[2]*dest[3]/(box[3]*dest[2])-1)>.10:continue
                full+=1
                r,k=max((float(np.mean(t*u)),k) for k,u in enumerate((z,z[:,::-1],z[::-1],z[::-1,::-1])))
                if r>=.97:
                    items.append(dict(kind='嵌入图',page=n,other=m,boxes=[box,dest],direction=directions[k],score=round(min(1,r),4)))
        items.sort(key=lambda v:min(v['score'],v.get('texture',1),v.get('detail',1)),reverse=True)
        matches,attempts,capped=retrieve([t[2] for t in A],[t[2] for t in B])
        extended=[]
        seen=set(indexed)
        def project(tile,box):
            l,t,w,h=tile[1]
            x,y,dx,dy=box
            return [l+w*x/112,t+h*y/24,w*dx/112,h*dy/24]
        for rank,i,j,k,x,y,values,n in matches:
            if (i,j) in seen:continue
            seen.add((i,j))
            gray,hp,row,residual=map(lambda v:round(v,4),values)
            extended.append(dict(kind='局部形态',page=A[i][0],other=B[j][0],
                boxes=[project(A[i],x),project(B[j],y)],direction=directions[k],
                score=gray,texture=hp,detail=row,residual=residual,peaks=n,rank=round(rank,4),
                alternatives=[dict(direction=directions[m[3]],rank=round(m[0],4)) for m in matches
                              if m[1:3]==(i,j) and m[3]!=k]))
        preview=items[:16]+extended[:16]
        crops=[]
        for h in preview:
            for pdf,n,box in [(a,h['page'],h['boxes'][0]),(b,h['other'],h['boxes'][1])]:
                img=raster(pdf[n-1])
                rs=locate(img)
                cx,cy=box[0]+box[2]/2,box[1]+box[3]/2
                rect=next((r for r in rs if r[0]<=cx<r[0]+r[2] and r[1]<=cy<r[1]+r[3]),None)
                if rect and rect[2]/rect[3]<=2.2:
                    x,y,w,height=rect
                    band=round(w*.24)
                    rect=(x,max(y,min(y+height-band,round(cy-band/2))),w,band)
                crops.append(margin(img,rect,rs) if rect and h['kind']!='嵌入图' else None)

            h['views']=[context(a,h['page'],h['boxes'][0],(45,53,181)),context(b,h['other'],h['boxes'][1],(146,102,0))]
        words=read_labels(crops)
        for i,h in enumerate(preview):h['labels']=words[2*i:2*i+2]
        return dict(extended=extended[:16],extendedTotal=len(extended),extendedTests=attempts,extendedCapped=capped,laneTests=windows,pages=[len(a),len(b)],sha=sha,tiles=[len(A),len(B)],tried=tried,full=full,total=len(items),hits=items[:16])

