"""Extract solid bars from a manually calibrated linear plot."""
import base64
import cv2
import fitz
import numpy as np


def bars(image,box):
    left,top,right,bottom=map(int,box)
    if not (0<=left<right<=image.shape[1] and 0<=top<bottom<=image.shape[0]):
        raise ValueError('选区超出图像。')
    w,h=right-left,bottom-top
    if w<36 or h<24:
        raise ValueError('选区太小。请放大图表，重新标定两角。')
    # Exclude axes, then find solid runs near the baseline.
    mask=image[top:bottom,left:right]<217
    gap=max(2,round(h*.02))
    strip=mask[h-gap-max(3,round(h*.035)):h-gap]
    cols=strip.mean(axis=0)>.65
    cols[:max(2,round(w*.009))]=False
    starts=np.diff(np.r_[0,cols,0])
    values=[]
    for a,b in zip(np.where(starts==1)[0],np.where(starts==-1)[0]):
        width=b-a
        if width<max(4,.008*w) or width>.65*w:continue
        # A thin error whisker does not span most of the bar.
        filled=mask[:,a:b].mean(axis=1)>.62
        span=np.flatnonzero(filled[:-gap])
        if not len(span):continue
        pos=len(span)-1
        while pos>0 and span[pos]-span[pos-1]<=max(2,h*.008):
            pos-=1
        y=int(span[pos])
        if h-y<=gap+2:continue
        values.append(dict(x=round(left+(int(a)+int(b)-1)/2,1),y=top+y,width=int(width)))
    return values


def melo_plots(data):
    with fitz.open(stream=data,filetype='pdf') as doc:
        page=doc[17]
        xref=page.get_images()[0][0]
        raw=doc.extract_image(xref)['image']
    pixels=cv2.imdecode(np.frombuffer(raw,np.uint8),cv2.IMREAD_COLOR)[:295]
    gray=cv2.cvtColor(pixels,cv2.COLOR_BGR2GRAY)
    plots=[]
    for title,box,max_y in [('MCF10A',[155,90,449,211],.12),('MDA-MB231',[679,90,985,214],1.5)]:
        pts=bars(gray,box)
        if len(pts)!=6:
            raise ValueError('图 2A 柱数不符合预期，请手动校准。')
        for p,label in zip(pts,['pre-10a','pre-10b','pre-21','pre-27a','pre-155','pre-373']):
            p.update(label=label)
        plots.append(dict(title=title,box=box,points=pts,low=0,high=max_y,mode='bars',unit='1/ΔCt'))
    return dict(page=18,src='data:image/png;base64,'+base64.b64encode(cv2.imencode('.png',pixels)[1]).decode(),plots=plots)

