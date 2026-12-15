"""Synthetic data only. Use separate seeds for calibration and evaluation."""
import csv
import json
import time
from pathlib import Path
import cv2 as cv
import numpy as np
from engine import compare, sample


def generate(start,stress=False):
    images=[sample(start+i,240,120) for i in range(20)]
    rows=[]
    for i,img in enumerate(images):
        a=img[10:48,35:165]
        jpeg=cv.imencode('.jpg',cv.resize(a,None,fx=.93,fy=.93),[cv.IMWRITE_JPEG_QUALITY,45])[1]
        patches=[a,cv.flip(a,1),cv.flip(a,-1),cv.imdecode(jpeg,0)]
        for k,patch in enumerate(patches):
            for label in (0,1):
                b=images[(i+k+1)%20].copy()
                if label:
                    h,w=patch.shape
                    if stress:
                        # Partial occlusion and slight rotation, outside normal search.
                        patch=cv.warpAffine(patch,cv.getRotationMatrix2D((w/2,h/2),3,1),(w,h),borderMode=cv.BORDER_REFLECT)
                        patch[:,:20]=b[44:44+h,60:80]
                    b[44:44+h,60:60+w]=patch
                tic=time.perf_counter()
                r,_,_=compare([a,b],[[0,0,130,38],[0,0,240,120]])
                rows.append(dict(seed=start+i,kind=k,label=label,score=r['score'],
                    direct=max(t['score'] for t in r['trials'] if t['direction']=='原向'),
                    ms=(time.perf_counter()-tic)*1000))
    return rows


def evaluate(rows,key,threshold):
    tp,fn,fp,tn=[sum(r['label']==label and (r[key]>=threshold)==pred for r in rows)
                  for label,pred in [(1,1),(1,0),(0,1),(0,0)]]
    return dict(threshold=threshold,tp=tp,fn=fn,fp=fp,tn=tn,precision=tp/(tp+fp) if tp+fp else None,
                recall=tp/(tp+fn),fpr=fp/(fp+tn),f1=2*tp/max(1,2*tp+fn+fp))


if __name__=='__main__':
    cal,test,stress=generate(100),generate(200),generate(300,True)
    out=Path(__file__).parent/'evaluation'
    out.mkdir(exist_ok=True)
    with (out/'scores.csv').open('w',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=cal[0].keys())
        writer.writeheader()
        writer.writerows(cal+test+stress)
    summary={'median_ms':float(np.median([r['ms'] for r in test]))}
    for key in ['direct','score']:
        threshold=round(float(max(np.arange(.01,1,.005),key=lambda t:evaluate(cal,key,t)['f1'])),3)
        summary[key]=evaluate(test,key,threshold)
        summary[key+"_stress"]=evaluate(stress,key,threshold)
    print(summary)
    (out/'summary.json').write_text(json.dumps(summary,indent=2))




