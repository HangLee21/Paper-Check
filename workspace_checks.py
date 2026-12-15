"""Local screening helpers. Never seed a scan with external controversy labels."""
import re,math,statistics,threading,time
import fitz,base64
from flask import request
jobs={}
guard=threading.Lock()

def progress(job,label):
    if not job:return
    with guard:
        if jobs.get(job,('',0))[0]=='cancel':raise ValueError('已取消分析。')
        now=time.monotonic()
        for key in list(jobs):
            if now-jobs[key][1]>600:jobs.pop(key,None)
        jobs[job]=(label,now)

def state(job):
    if not re.fullmatch('[a-f0-9]{32}',job):return {},400
    with guard:
        if request.method=='DELETE':
            if request.headers.get('X-PaperCheck')!='1':return {},403
            if job in jobs:jobs[job]=('cancel',time.monotonic())
        return dict(stage=jobs.get(job,('',0))[0])

def crops(data,doc,images):
    with fitz.open(stream=data,filetype='pdf') as pdf:
        for hit in images['hits']+images['local']['hits']:
            views=[]
            for k,idx in enumerate([hit['a'],hit['b']]):
                fig=doc['figures'][idx]
                page=pdf[fig['page']-1]
                x,y,w,h=hit['boxes'][k] if 'boxes' in hit else fig['box']
                W,H=page.rect.width,page.rect.height
                rect=fitz.Rect(x*W,y*H,(x+w)*W,(y+h)*H)&page.rect
                if rect.is_empty:break
                scale=min(18,450/max(rect.width,rect.height))
                pix=page.get_pixmap(matrix=fitz.Matrix(scale,scale),clip=rect)
                views.append('data:image/png;base64,'+base64.b64encode(pix.tobytes('png')).decode())
            if len(views)==2:hit['crops']=views

def replicate_checks(rows,header,exclude):
    """One row per group, explicitly numbered replicates plus labelled summaries."""
    if not header or header>=len(rows):return []
    labels=[str(v).strip().lower() if i not in exclude else '' for i,v in enumerate(rows[header-1])]
    reps=[i for i,v in enumerate(labels) if re.fullmatch(r'(?:rep(?:licate)?|重复|测量)[ _-]*\d+',v)]
    if len(reps)<2:return []
    checks=[]
    for n,row in enumerate(rows[header:],header+1):
        try:
            x=[float(row[i]) for i in reps]
            if not all(math.isfinite(v) and abs(v)<1e100 for v in x):continue
        except (IndexError,ValueError,TypeError):continue
        sd=statistics.stdev(x)
        for i,label in enumerate(labels):
            value={'mean':statistics.mean(x),'均值':statistics.mean(x),'sd':sd,'标准差':sd,
                   'sem':sd/math.sqrt(len(x)),'se':sd/math.sqrt(len(x)),'标准误':sd/math.sqrt(len(x))}.get(label)
            if value is None or i>=len(row):continue
            raw=str(row[i]).strip()
            if not re.fullmatch(r'-?\d{1,20}(?:\.\d{1,16})?',raw):continue
            tol=0.5*10**(-len(raw.partition('.')[2]))
            checks.append(dict(row=n,label=label,calc=value,reported=raw,ok=abs(float(raw)-value)<=tol+1e-12,n=len(x)))
            if len(checks)>=500:return checks
    return checks

def plot_values(rows,header):
    """Map explicit source means to labelled plot categories, never by row order."""
    if not header or header>=len(rows):return []
    labels=[str(v).strip().lower() for v in rows[header-1]]
    keys=[]
    for choices in [('figure','图名','图号'),('group','category','组别','类别'),('unit','单位'),('mean','均值')]:
        idx=[i for i,v in enumerate(labels) if v in choices]
        if len(idx)!=1:return []
        keys.append(idx[0])
    if len(rows)-header>1000:return []
    out=[]
    for row in rows[header:]:
        if len(row)<=max(keys):continue
        name,group,unit,mean=[str(row[j]).strip() for j in keys]
        if name and group and unit and re.fullmatch(r'-?\d{1,20}(?:\.\d{1,16})?',mean):
            out.append([name,group,unit,float(mean),.5*10**(-len(mean.partition('.')[2]))])
    return out

