"""Rule-based worksheet screening. No case, figure, file or reference lookups."""
import math
import re
from collections import defaultdict
from itertools import groupby
import numpy as np
from openpyxl.utils import get_column_letter as letter
from scipy.optimize import least_squares
from scipy.stats import ttest_1samp

def numeric(v):
    try:
        if isinstance(v,bool):return
        x=float(str(v).strip().replace('−','-'))
        if math.isfinite(x) and abs(x)<1e30:return x
    except (TypeError,ValueError):pass

def span(j,a,b):
    return f'{letter(j+1)}{a+1}:{letter(j+1)}{b+1}'

def composition(rows,values,header):
    results=[]
    if len(values)<3:return results
    for valid,cols in groupby(range(values.shape[1]),lambda j:bool(np.isfinite(values[0,j]))):
        ids=list(cols)
        if not valid or not 2<=len(ids)<=8:continue
        j=ids[0]
        data=values[:,ids]
        cut=np.flatnonzero(~np.isfinite(data).all(axis=1))
        if len(cut):data=data[:cut[0]]
        if len(data)<3 or (np.ptp(data,axis=0)==0).any() or data.min()<0:continue
        target=1 if data.max()<=1 else 100
        if data.max()>target or np.max(abs(data.sum(axis=1)-target))>target*.0002:continue
        # Restrict method evidence to the same block, below the measurements.
        labels=[str(r[j] or '').strip() for r in rows[header+len(data):header+len(data)+45]]
        text=' '.join(labels)
        method=re.search(r'unpaired t test|one.way ANOVA|ANOVA summary|Dunnett|Tukey|独立样本',text,re.I)
        item=dict(kind='sum',cells=letter(j+1)+str(header+1)+':'+letter(ids[-1]+1)+str(header+len(data)),
                  target=target,n=len(data),values=data[:10].tolist(),names=[str(rows[header-1][k] or letter(k+1)) if header else letter(k+1) for k in ids],
                  method=method[0] if method else '')
        if len(ids)==2 and re.search(r'unpaired t test|独立样本',text,re.I):
            q=ttest_1samp(data[:,0],target/2)
            if np.isfinite(q.pvalue):
                item.update(alternative=float(q.pvalue),df=len(data)-1)
            for k,label in enumerate(labels,header+len(data)):
                if re.fullmatch(r'p[ -]?value|P值',label,re.I):
                    p=numeric(rows[k][j+1])
                    if p is not None and 0<=p<=1:
                        item.update(reported=p,pCell=letter(j+2)+str(k+1))
                        break
        results.append(item)
    return results

def model(t,y):
    # Fit with normalized axes for numerical stability. Never optimize the row subset.
    z=(t-t.min())/np.ptp(t)
    models=[]
    for degree in (1,2,3):
        fit=np.polynomial.polynomial.polyval(z,np.polynomial.polynomial.polyfit(z,y,degree))
        models.append((['','线性','二次多项式','三次多项式'][degree],fit,[]))
    if t.min()>=0 and y.max()>0 and y.min()>=0:
        def predict(params):
            a,k=params
            return a*(-np.expm1(-k*t/t.max()))
        res=least_squares(lambda p:(predict(p)-y)/y.max(),[y.max(),2.],bounds=([0,0],[np.inf,1e5]),max_nfev=120,gtol=1e-13,ftol=1e-13,xtol=1e-13)
        models.append(('单指数恢复',predict(res.x),[float(res.x[0]),float(res.x[1]/t.max())]))
    for name,fit,params in models:
        residual=float(max(abs(fit-y)))
        yield dict(model=name,error=residual,params=params)

def curves(rows,a,header):
    result=[]
    if not header:return result
    for j,name in enumerate(rows[header-1]):
        if not re.fullmatch(r'(?:time|时间|时刻|t|x)(?:[ _/（(]+(?:ms|s|sec|min|h|hours?|days?|秒|分钟|小时|天)[）)]?)?',str(name).strip(),re.I):continue
        for col in range(j+1,min(j+17,a.shape[1])):
            if not np.isfinite(a[0,col]):break
            if re.fullmatch('time|时间|t|x',str(rows[header-1][col]),re.I):break
            raw=a[:,[j,col]]
            gaps=np.flatnonzero(~np.isfinite(raw).all(axis=1))
            if len(gaps):raw=raw[:gaps[0]]
            if not 10<=len(raw)<=512:continue
            t,y=raw.T
            if len(np.unique(t))<10 or len(np.unique(y))<8 or np.ptp(y)<1e-12:continue
            breaks=np.flatnonzero(np.diff(t)<=0)+1
            slices=[(0,len(t))]
            if len(breaks):
                boundaries=[0,*map(int,breaks),len(t)]
                slices.extend((i,k) for i,k in zip(boundaries,boundaries[1:]) if k-i>=10)
            full=None
            for start,end in slices[:8]:
                u,v=t[start:end],y[start:end]
                if len(np.unique(v))<8:continue
                try:fits=list(model(u,v))
                except (ValueError,FloatingPointError,OverflowError,np.linalg.LinAlgError):continue
                if not fits:continue
                if full is None:full={f['model']:f['error'] for f in fits}
                places=next((d for d in range(0,11) if np.max(abs(v*10**d-np.rint(v*10**d)))<1e-5),None)
                limit=.5*10**(-places) if places is not None else 0.
                threshold=max(limit*1.2,np.ptp(v)*1e-10)
                hits=[f for f in fits if f['error']<=threshold and f['error']<=np.ptp(v)*1e-5]
                best=hits[0] if hits else min(fits,key=lambda f:f['error'])
                item=dict(kind='curve',cells=span(col,header+start,header+end-1),axis=span(j,header+start,header+end-1),
                          n=end-start,total=len(t),full=full[best['model']],limit=limit,flag=bool(hits),**best)
                if hits:item.update(x=u.tolist(),y=v.tolist())
                result.append(item)
                if hits:break
            if len(result)>=64:return result
    return result

def scan(rows,header=1,exclude=(),only_windows=False):
    empty=dict(items=[],windows=[],fits=[],limited=False)
    if len(rows)<header+3:return empty
    width=min(96,max(map(len,rows)))
    data=[list(r[:width])+[None]*max(0,width-len(r)) for r in rows[:header+1024]]
    a=np.asarray([[numeric(x) for x in row] for row in data[header:]],dtype=float)
    for j in exclude:
        if 0<=j<width:a[:,j]=np.nan
    out=[] if only_windows else composition(data,a,header)
    fits=[] if only_windows else curves(data,a,header)
    out.extend(v for v in fits if v['flag'])
    windows=[]
    limited=len(rows)>len(data) or max(map(len,rows))>width
    for j,col in enumerate(a.T):
        if not np.isfinite(col[0]):continue
        stop=np.flatnonzero(~np.isfinite(col))
        x=col[:stop[0]] if len(stop) else col
        if len(x)<3:continue
        name=str(data[header-1][j] or '').strip() if header else ''
        if re.match(r'^(time\b|日期|时间|id$|序号|编号|index$|p[ _-]?value)',name,re.I):continue
        group=''
        labels=[]
        for r in data[header:header+len(x)]:
            if j and r[0] is not None and str(r[0]).strip() and numeric(r[0]) is None:group=str(r[0])[:80]
            labels.append(group)
        # Only compare nontrivial triplets with substantial input precision.
        for i in range(len(x)-2):
            if len(windows)>=512:
                limited=True
                break
            q=x[i:i+3]
            if min(abs(q))<1e-10 or len(set(q))<3 or np.ptp(q)/max(abs(q))<1e-4:continue
            if sum(abs(v-round(v,5))>1e-8 for v in q)<2:continue
            windows.append(dict(cells=span(j,header+i,header+i+2),name=name[:80],values=q.tolist(),groups=labels[i:i+3]))
        # Look for runs that land on a coarse grid in log space.
        if only_windows:continue
        for base in (2,10):
            positive=(x>1e-12)&(x<1e12)
            z=np.log(np.where(positive,x,1))/np.log(base)
            for digits in (1,2,3):
                err=abs(z-np.round(z,digits))
                good=positive&(err<1e-8)
                edges=np.flatnonzero(np.diff(np.r_[False,good,False]))
                for start,end in edges.reshape(-1,2):
                    if end-start<6 or len(np.unique(x[start:end]))<5:continue
                    if np.count_nonzero(abs(x[start:end]-np.round(x[start:end],5))>1e-8)<4:continue
                    if np.max(abs(z[start:end]-np.round(z[start:end],digits-1)))<1e-8:continue
                    out.append(dict(kind='grid',cells=span(j,header+int(start),header+int(end)-1),name=name[:80],
                                    base=base,digits=digits,n=int(end-start),error=float(max(err[start:end])),
                                    groups=list(dict.fromkeys(labels[start:end]))[:5],values=np.round(z[start:end],digits)[:12].tolist()))
                if any(t.get('kind')=='grid' and t['base']==base and t['cells'].split(':')[0].rstrip('0123456789')==letter(j+1) for t in out):break
    return dict(items=out[:80],windows=windows,fits=[{k:v for k,v in f.items() if k not in ('x','y')} for f in fits],limited=limited or len(out)>80)

def compare(parts,last_only=False):
    index=defaultdict(list)
    results=[]
    seen=set()
    for pos,part in enumerate(parts):
        for w in part['windows']:
            x=w['values']
            for op,key in [('比例',round(math.log(abs(x[1]/x[0])),5)),('平移',round(x[1]-x[0],5))]:
                bucket=index[op,key]
                for pi,other in (bucket if not last_only or pos==len(parts)-1 else []):
                    if pi==pos:continue
                    y=other['values']
                    # A short match has to agree in all three high-precision positions.
                    factor=x[0]/y[0] if op=='比例' else x[0]-y[0]
                    if abs(factor-(1 if op=='比例' else 0))<1e-7:continue
                    expected=[v*factor if op=='比例' else v+factor for v in y]
                    err=max(abs(a-b)/max(abs(a),abs(b),1e-12) for a,b in zip(x,expected))
                    if err>2e-8:continue
                    pair=(pi,pos,op,other['cells'].split(':')[0].rstrip('0123456789'),w['cells'].split(':')[0].rstrip('0123456789'),round(factor,7))
                    if pair in seen:continue
                    seen.add(pair)
                    def ref(k,z):
                        return dict(sheet=parts[k]['sheet'],book=parts[k].get('book',''),url=parts[k].get('url',''),**z)
                    results.append(dict(kind='link',operation=op,factor=factor,error=err,
                                        left=ref(pi,other),right=ref(pos,w),boundary=any(len(set(z['groups']))>1 for z in (other,w))))
                    if len(results)>=60:return results
                if len(bucket)<48:bucket.append((pos,w))
    return sorted(results,key=lambda z:not z['boundary'])

def prior(encoded):
    """Validate the compact signatures supplied by previously attached tables."""
    import json
    if len(encoded)>3000000:raise ValueError('已有工作表签名过多，请分批分析。')
    parts=[]
    records=json.loads(encoded)
    if not isinstance(records,list):raise ValueError('工作表格式错误')
    for p in records[-24:]:
        if not isinstance(p,dict) or not isinstance(p.get('windows'),list):continue
        windows=[]
        for w in p['windows'][:512]:
            if not isinstance(w,dict) or not isinstance(w.get('values'),list) or len(w['values'])!=3:continue
            x=[numeric(v) for v in w['values']]
            if any(v is None or abs(v)<1e-10 for v in x):continue
            g=w.get('groups')
            if not isinstance(g,list) or len(g)!=3:continue
            windows.append(dict(cells=str(w.get('cells',''))[:24],name=str(w.get('name',''))[:80],
                                values=x,groups=[str(v)[:80] for v in g]))
        parts.append(dict(sheet=str(p.get('sheet',''))[:80],book=str(p.get('book',''))[:160],windows=windows))
    return parts
