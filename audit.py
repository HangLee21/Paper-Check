"""Integer-mean feasibility, reported tests and exploratory series diagnostics."""
import re
import math
from fractions import Fraction
from itertools import combinations
import numpy as np
from scipy import stats
from numeric import number


def decimal(s):
    s=str(s).strip().replace('−','-')
    if not re.fullmatch(r'[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d{1,2})?',s) or len(s)>30:
        raise ValueError('请用十进制数字，保留论文报告的小数位。')
    part,_,power=s.lower().partition('e')
    unit=Fraction(10)**(int(power or 0)-len(part.partition('.')[2]))
    return Fraction(s), unit/2


def interval(n,mean,sd,level='95'):
    n=int(n)
    mean,sd,level=map(float,(mean,sd,level))
    if not (2<=n<=10**8 and 0<sd<1e50 and abs(mean)<1e50 and level in (90,95,99)):
        raise ValueError('请检查样本量（至少 2）、样本标准差（大于零）与置信水平。')
    se=sd/math.sqrt(n)
    radius=float(stats.t.ppf(.5+level/200,n-1))*se
    return dict(n=n,mean=mean,sd=sd,level=level,se=se,low=mean-radius,high=mean+radius)


def grim(n,mean,items=1):
    n,items=int(str(n)),int(str(items))
    if not 1<=n<=10**7 or not 1<=items<=10000:
        raise ValueError('样本量与题项数应为正整数。')
    x,h=decimal(mean)
    size=n*items
    low,high=(x-h)*size,(x+h)*size
    a,b=math.ceil(low),math.floor(high)
    state='不相容' if a>b else ('边界待核对' if math.floor(low)+1>=high else '可相容')
    return dict(state=state,totals=[a,b] if a<=b else [],nearest=float(Fraction(round(x*size),size)),
                bound=[float(low),float(high)],n=n,items=items,mean=mean)


def recompute(kind,value,df,df2,op,p,tail='two'):
    val,delta=decimal(value)
    pv,half=decimal(p)
    x=float(val)
    if not 0<=pv<=1 or op not in ['=','<','>','<=','>=']:
        raise ValueError('请检查 P 值及不等号。')
    a=float(df or 0)
    b=float(df2 or 0)
    if not math.isfinite(a+b) or (kind!='z' and a<=0) or (kind=='F' and b<=0):
        raise ValueError('请填写正的自由度。')
    if kind in ('F','chi') and x<0:
        raise ValueError('F 和卡方值不能为负。')
    if kind=='r' and abs(x)>1:
        raise ValueError('相关系数必须在 [-1,1] 内。')
    def prob(v):
        if kind=='F':
            return stats.f.sf(max(v,0),a,b)
        if kind=='chi':
            return stats.chi2.sf(max(v,0),a)
        if kind=='r':
            v=math.copysign(math.inf,v) if abs(v)>=1 else v*math.sqrt(a/(1-v*v))
        dist=stats.norm if kind=='z' else stats.t(a)
        if tail=='left':return dist.cdf(v)
        if tail=='right':return dist.sf(v)
        return 2*dist.sf(abs(v))
    h=float(delta)
    probs=[prob(v) for v in [x,x-h,x+h]+([0] if abs(x)<=h else [])]
    if not all(math.isfinite(v) for v in probs):
        raise ValueError('参数超出可计算范围。')
    lo,hi=map(float,(min(probs),max(probs)))
    target=float(pv)
    compatible={'=':hi>=float(pv-half) and lo<=float(pv+half),
                '<':lo<target,'>':hi>target,'<=':lo<=target,'>=':hi>=target}[op]
    return dict(kind=kind,value=value,df=df,df2=df2,op=op,reported=p,prob=float(probs[0]),
                interval=[lo,hi],tail=tail if kind not in ('F','chi') else 'right',
                state='可相容' if compatible else '待核对')


NUM=r'[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[Ee][+-]?\d{1,2})?'
PATTERN=re.compile(r'(?<!\w)(t|F|r|z|χ²|χ2|chi2)\s*(?:\(\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\))?\s*=\s*('+NUM+r')\s*[,;，]?\s*p\s*(<=|>=|=|<|>|≤|≥)\s*('+NUM+')',re.I)


def scan(text):
    results=[]
    for m in PATTERN.finditer(text.replace('−','-')):
        k,a,b,v,op,p=m.groups()
        k={'f':'F','t':'t','r':'r','z':'z'}.get(k.lower(),'chi')
        try:
            result=recompute(k,v,a,b,{'≤':'<=','≥':'>='}.get(op,op),p)
        except (ValueError,OverflowError):
            result={'state':'参数不足'}
        results.append(dict(raw=m.group(),**result))
        if len(results)>=80:break
    return results


def series(rows,header,exclude,independent):
    data={}
    profiles=[]
    for i in range(max(map(len,rows))):
        if i in exclude:continue
        a=np.array([number(r[i]) if i<len(r) else np.nan for r in rows[header:]])
        x=a[np.isfinite(a)]
        if len(x)<8:continue
        name=rows[header-1][i] if header and i<len(rows[header-1]) else ''
        label=f'{i+1} · {name}'
        data[label]=a
        med=np.median(x)
        signs=x[x!=med]>med
        u=int(signs.sum())
        v=len(signs)-u
        runs=int(1+np.count_nonzero(np.diff(signs))) if len(signs) else 0
        p=None
        if min(u,v)>=10 and len(a)==len(x):
            n=u+v
            mu=1+2*u*v/n
            se=math.sqrt(2*u*v*(2*u*v-n)/(n*n*(n-1)))
            p=float(2*stats.norm.sf(max(0,abs(runs-mu)-.5)/se))
        counts=np.bincount([int(format(abs(f),'.14e')[0]) for f in x if f],minlength=10)[1:]
        profiles.append(dict(label=label,n=len(x),variance=float(x.var(ddof=1)),runs=runs,p=p,
                             digits=counts.tolist()))
        if len(data)>=12:break
    tests=sum(c['p'] is not None for c in profiles)
    for c in profiles:
        if c['p'] is not None:c['adjusted']=min(1.,tests*c['p'])
    pairs=[]
    for left,right in combinations(data,2):
        a,b=data[left],data[right]
        ok=np.isfinite(a)&np.isfinite(b)
        x,y=a[ok],b[ok]
        lp=None
        if independent and max(np.ptp(a[np.isfinite(a)]),np.ptp(b[np.isfinite(b)]))>0:
            with np.errstate(all='ignore'):
                pv=stats.levene(a[np.isfinite(a)],b[np.isfinite(b)],center='median').pvalue
            if np.isfinite(pv):lp=float(pv)
        corr=None
        if len(x)>=8 and min(x.std(),y.std())>0:
            corr=float(np.mean(((x-x.mean())/x.std())*((y-y.mean())/y.std())))
        pairs.append(dict(left=left,right=right,n=len(x),r=corr,levene=lp))
    tests=sum(c['levene'] is not None for c in pairs)
    for c in pairs:
        if c['levene'] is not None:c['adjusted']=min(1.,tests*c['levene'])
    pairs.sort(key=lambda c:abs(c['r']) if c['r'] is not None else -1,reverse=True)
    for c in pairs[:6]:
        if c['r'] is None:continue
        x,y=data[c['left']],data[c['right']]
        ids=np.where(np.isfinite(x)&np.isfinite(y))[0]
        plot=ids[np.linspace(0,len(ids)-1,min(250,len(ids)),dtype=int)]
        c['points']=[((a[plot]-a[ids].mean())/a[ids].std()).tolist() for a in [x,y]]
        c['rows']=(plot+header+1).tolist()
    return dict(profiles=profiles,pairs=pairs,independent=independent)

