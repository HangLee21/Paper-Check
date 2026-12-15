"""Optional local reading of labels next to automatically detected framed rows."""
from functools import lru_cache
import cv2 as cv
import numpy as np
import re

@lru_cache(maxsize=1)
def reader():
    from rapidocr_onnxruntime import RapidOCR
    return RapidOCR(intra_op_num_threads=2,inter_op_num_threads=1).text_rec

def margin(a,rect,rects):
    x,y,w,h=rect
    # Adjacent lanes in one row may have a common label at the far left.
    for l,t,r,b in reversed(sorted(rects)):
        if 0<=x-l-r<.18*w and abs((t+b/2)-(y+h/2))<.35*h:x=l
    clip=a[max(0,y):y+h,max(0,x-int(min(w*.85,h*5))):max(0,x-3)]
    if clip.size<30:return None
    col=np.flatnonzero((clip<164).any(0))
    if len(col)<3 or clip.shape[1]-col[-1]>.8*h:return None
    gaps=np.flatnonzero(np.diff(col)>max(4,h*.23))
    start=col[gaps[-1]+1] if len(gaps) else col[0]
    clip=clip[:,start:col[-1]+1]
    rows=np.flatnonzero((clip<164).any(1))
    if len(rows)<4 or clip.shape[1]<8:return None
    z=clip[rows[0]:rows[-1]+1]
    z=cv.resize(z,(round(z.shape[1]*48/len(z)),48),interpolation=cv.INTER_CUBIC)
    return cv.cvtColor(cv.copyMakeBorder(z,3,3,5,5,cv.BORDER_CONSTANT,value=255),cv.COLOR_GRAY2BGR)


def read_labels(images):
    results=[None]*len(images)
    try:
        ids=[i for i,img in enumerate(images) if img is not None]
        if not ids:return results
        variants=[cv.GaussianBlur(images[i],(5,5),s) for i in ids for s in (.5,1.2,1.6)]
        words=reader()(variants)[0]
        for j,i in enumerate(ids):
            group=words[3*j:3*j+3]
            for raw,score in sorted(group,key=lambda r:-r[1]):
                text=re.sub(r'\s+','',raw)
                if score<.72 or not re.fullmatch(r'[\w+-]{2,24}',text) or not re.search('[A-Za-z]',text):continue
                if sum(re.sub(r'\s+','',s).lower()==text.lower() for s,_ in group)<2:continue
                if text.startswith('tRNA') and text[4:] not in 'Ala Arg Asn Asp Cys Gln Glu Gly His Ile Leu Lys Met Phe Pro Ser Thr Trp Tyr Val'.split():continue
                if re.search(r'miR-\d+[a-z]$',text) and score<.90:continue
                if text.startswith('l') and len(text)>1 and text[1].isupper():continue
                results[i]=re.sub(r'^tRNA([A-Z][a-z]{2})$',r'tRNA-\1',text)
                break
    except Exception:
        # Label OCR must not prevent image analysis when the optional engine is absent.
        return results
    return results

