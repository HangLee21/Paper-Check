"""Within-table exploratory screens. No filenames, labels from cases or reference findings."""
import re
from itertools import combinations
from functools import lru_cache
from collections import defaultdict
import numpy as np
from scipy.stats import binomtest, chisquare, levene
from openpyxl.utils import column_index_from_string,get_column_letter

DRAWS=19999
SEED=257031
P_NAME=re.compile(r'^(?:p|p[ _.-]?val(?:ue)?|p值)$',re.I)
SKIP=re.compile(r'^(?:mean|sd|se|sem|df|average|均值|标准差|标准误|n|rep(?:licate)?|dose|浓度|剂量|序号|group|组别|分组|处理组|treatment|condition)$',re.I)

def mc_result(actual,sim,both=True):
    # Include ties and the observed configuration. No zero simulation probabilities.
    tol=1e-12*max(1,abs(actual))
    lo=int(np.sum(sim<=actual+tol))
    hi=int(np.sum(sim>=actual-tol))
    extreme=min(lo,hi) if both else lo
    return dict(observed=float(actual),draws=len(sim),extreme=extreme,
                tail='高' if both and hi<lo else '低',
                interval=np.quantile(sim,[.025,.5,.975]).tolist(),
                p=min(1.,(2 if both else 1)*(extreme+1)/(len(sim)+1)))

def ratio(v):
    return np.divide(np.min(v,axis=-1),np.max(v,axis=-1),
                     out=np.zeros(np.shape(v)[:-1]),where=np.max(v,axis=-1)>0)

@lru_cache(maxsize=32)
def variance_null(sizes):
    # For normal populations with a shared variance, the common scale cancels.
    df=np.asarray(sizes)-1
    return ratio(np.random.default_rng(SEED).chisquare(df,(DRAWS,len(df)))/df)

def compare_variances(xs,where):
    sizes=tuple(map(len,xs))
    v=np.array([np.var(x,ddof=1) for x in xs])
    if len(xs)<3 or min(sizes)<8 or np.min(v)<=0 or not np.isfinite(v).all():return
    with np.errstate(all='ignore'):
        robust=float(levene(*xs,center='median').pvalue)
    return dict(kind='组间方差',where=where,sizes=sizes,variance=v.tolist(),
                robust=robust if np.isfinite(robust) else None,
                **mc_result(float(ratio(v)),variance_null(tuple(sorted(sizes)))))

def split_test(x,where):
    # Four contiguous blocks. Preserve the observed values and randomize order.
    n=len(x)
    if not 48<=n<=512 or np.all(np.diff(x)>=0) or np.all(np.diff(x)<=0):return
    sizes=[len(g) for g in np.array_split(x,4)]
    indices=np.cumsum(sizes)[:-1]
    def variances(a):
        return np.stack([g.var(axis=-1,ddof=1) for g in np.split(a,indices,axis=-1)],axis=-1)
    v=variances(x)
    rng=np.random.default_rng(SEED)
    sim=np.concatenate([ratio(variances(rng.permuted(np.tile(x,(k,1)),axis=1))) for k in [250]*19+[249]])
    return dict(kind='段内方差',where=where,variance=v.tolist(),sizes=sizes,
                **mc_result(float(ratio(v)),sim))

@lru_cache(maxsize=24)
def shape_null(n):
    rng=np.random.default_rng(SEED)
    a=np.sort(rng.uniform(size=(1999,n)),axis=1)
    b=np.sort(rng.normal(size=(1999,n)),axis=1)
    return spacing(a),mirror(b)

def spacing(x):
    gaps=np.diff(x,axis=-1)
    return gaps.std(axis=-1)/gaps.mean(axis=-1)

def mirror(x):
    return (x+x[...,::-1]).std(axis=-1)/x.std(axis=-1)

def shape_tests(x,where):
    if not 20<=len(x)<=256 or len(np.unique(x))!=len(x):return []
    z=np.sort(x)
    even,sym=shape_null(len(x))
    return [dict(kind='间距过齐',where=where,**mc_result(spacing(z),even,False)),
            dict(kind='镜像对称',where=where,**mc_result(mirror(z),sym,False))]

def digit_test(x,where):
    if len(x)<50 or len(np.unique(x))<20:return
    for d in range(1,7):
        y=np.abs(x)*10**d
        if y.max()>1e12:return
        if np.max(abs(y-y.round()))>1e-7:continue
        counts=np.bincount(y.round().astype(np.int64)%10,minlength=10)
        if counts[0]==len(x):return
        return dict(kind='数字偏好',where=where,n=len(x),places=d,hist=counts.tolist(),
                    p=float(chisquare(counts).pvalue))

def p_window(ps):
    p=np.asarray(ps,dtype=float)
    p=p[(p>=0)&(p<=1)]
    below=int(((p>=.045)&(p<.05)).sum())
    above=int(((p>=.05)&(p<.055)).sum())
    return dict(kind='显著性临界区',where='P 值',n=len(p),below=below,above=above,
                significant=int((p<.05).sum()),
                p=float(binomtest(below,below+above,.5,alternative='greater').pvalue) if below+above>=10 else None)

def near_copy(x,y,where):
    if len(x)<12 or len(x)!=len(y):return
    if any(np.all(np.diff(a)>=0) or np.all(np.diff(a)<=0) or len(np.unique(a))<8 for a in (x,y)):return
    a,b=x-x.mean(),y-y.mean()
    if min(a.std(),b.std())==0:return
    r=float(np.clip(np.mean((a/a.std())*(b/b.std())),-1,1))
    if abs(r)<.995:return
    slope=float(np.mean(a*b)/np.mean(a*a))
    error=float(np.std(b-slope*a)/b.std())
    if error<1.e-8 or error>.06:return
    return dict(kind='加噪后近似重合',where=where,r=r,relative=error,n=len(x),flag=True)

def adjust(items):
    families=defaultdict(list)
    for item in items:
        if item.get('p') is not None:families[item['kind']].append(item)
    for family in families.values():
        for row in family:
            row['adjusted']=min(1.,len(family)*row['p'])
            row['flag']=row['adjusted']<.05
    return items

def compare_reported(rows,v):
    matches=[]
    for i,row in enumerate(rows):
        for j,cell in enumerate(row):
            if not re.fullmatch(r'brown[– -]forsythe test',str(cell).strip(),re.I):continue
            for k in range(i+1,min(len(rows),i+5)):
                if len(rows[k])<=j+1 or not P_NAME.fullmatch(str(rows[k][j]).strip()):continue
                p=rows[k][j+1]
                if type(p) in (int,float) and 0<=p<=1:matches.append((p,get_column_letter(j+2)+str(k+1)))
    if len(matches)==1 and v['robust'] is not None:
        p,cell=matches[0]
        v.update(reported=p,reportedCell=cell)

def screen(rows,groups,header=1,exclude=(),published=False):
    # Cells are 1-based original spreadsheet positions, including headers.
    names=rows[header-1] if header else []
    items=[]
    blocks=defaultdict(list)
    labels={}
    group_col=next((j for j,name in enumerate(names) if j not in exclude and
                    str(name).strip().lower() in ('group','treatment','condition','组别','分组','处理组')),None)
    truncated=False
    checked=0
    correlations=0
    timed={g['first'] for g in groups if g['role']=='time'}
    for g in groups:
        if g['role']!='value' or g['first'] in timed:continue
        j=column_index_from_string(re.match('[A-Z]+',g['cells'])[0])-1
        name=str(names[j] or '').strip() if j<len(names) else ''
        if SKIP.fullmatch(name) or P_NAME.fullmatch(name):continue
        if checked>=32:
            truncated=True
            break
        x=np.asarray([float(str(r[j]).replace('−','-')) for r in rows[g['first']-1:g['last']]])
        if not np.isfinite(x).all() or max(abs(x))>1e50:continue
        checked+=1
        cells=g['cells']
        label=rows[g['first']-1][group_col] if group_col is not None and group_col<len(rows[g['first']-1]) else None
        labels[cells]=str(label or name or cells)
        blocks[('long',j) if label else ('wide',g['first'])].append((cells,x))
        items.extend(shape_tests(x,cells))
        for v in (digit_test(x,cells),split_test(x,cells)):
            if v:items.append(v)
        if 24<=len(x)<=5000:
            n=len(x)//2
            h=near_copy(x[:n],x[-n:],cells+' 前后两半')
            correlations+=1
            if h:items.append(h)
    for key,block in blocks.items():
        if len(block)>=3 and (key[0]=='wide' or len({labels[c] for c,_ in block})==len(block)):
            v=compare_variances([x for _,x in block],'、'.join(c for c,_ in block))
            if v:
                v['names']=[labels[c] for c,_ in block]
                if published and len(blocks)==1:
                    compare_reported(rows,v)
                items.append(v)
        if key[0]=='long':continue
        for (a,x),(b,y) in combinations(block,2):
            if len(x)!=len(y):continue
            correlations+=1
            h=near_copy(x,y,a+' ↔ '+b)
            if h:items.append(h)
    if not published:
        ps=[]
        for j,name in enumerate(names):
            if j in exclude or not P_NAME.fullmatch(str(name).strip()):continue
            for row in rows[header:]:
                try:ps.append(float(row[j]))
                except (IndexError,TypeError,ValueError):pass
        if ps:items.append(p_window(ps))
    return dict(items=adjust(items),checked=checked,pairs=correlations,truncated=truncated,seed=SEED)

def geo_screen(cor,groups,samples):
    # Randomly re-pair only the matched samples. Probes stay together.
    pairs=[ids for ids in groups.values() if len(ids)==2]
    result=dict(pairs=len(pairs),draws=0,seed=SEED)
    i,j=np.tril_indices(len(cor),-1)
    k=int(np.argmax(abs(cor[i,j])))
    result.update(closest=[samples[t]['id'] for t in (i[k],j[k])],r=float(cor[i[k],j[k]]))
    if len(pairs)<3:return result
    a=np.array(pairs)
    obs=cor[a[:,0],a[:,1]].mean()
    rng=np.random.default_rng(SEED)
    perm=rng.permuted(np.tile(a.ravel(),(DRAWS,1)),axis=1)
    sim=cor[perm[:,::2],perm[:,1::2]].mean(axis=1)
    result.update(mc_result(obs,sim))
    return result
