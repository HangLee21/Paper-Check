"""Descriptive pattern screening within contiguous numeric runs."""
from bisect import bisect_left, bisect_right
import re
import numpy as np
from openpyxl.utils import get_column_letter

MIN_GROUP=12

def patterns(x):
    x=np.asarray(x,dtype=float)
    n=len(x)
    if n<MIN_GROUP or not np.isfinite(x).all() or len(np.unique(x))<5:return []
    out=[]
    def flag(kind,detail,why):
        out.append(dict(kind=kind,detail=detail,why=why))
    # Do not infer printed precision from Excel's binary representation.
    if np.max(np.abs(x))<1e9:
        fraction=np.round(np.abs(x)%1,8)%1
        vals,counts=np.unique(fraction,return_counts=True)
        i=counts.argmax()
        if vals[i]!=0 and counts[i]>=.8*n:
            flag('小数部分集中',f'{n} 个数里有 {counts[i]} 个的小数部分是 {vals[i]:.8g}。','检查是否统一加了偏移量，或使用了区间中点。')
        elif n>=20:
            for places in range(1,7):
                y=np.abs(x)*10**places
                if y.max()>1e12:break
                rounded=np.rint(y)
                if np.max(np.abs(y-rounded))>1e-7:continue
                last=rounded.astype(np.int64)%10
                hist=np.bincount(last,minlength=10)
                digit=int(hist.argmax())
                if digit==0 and hist[0]==n:break
                if hist[digit]>=.70*n or hist[0]+hist[5]>=.85*n:
                    desc=(f'{hist[digit]} 个为 {digit}' if hist[digit]>=.70*n
                          else f'{hist[0]+hist[5]} 个为 0 或 5')
                    flag('末位数字集中',f'统一到小数点后 {places} 位，{n} 个数中有 {desc}。','检查仪器最小刻度、取整或手工录入。')
                break
    diff=np.diff(x)
    if np.min(diff)>=0 or np.max(diff)<=0:return out
    scale=float(np.ptp(x))
    if scale<=0 or not np.isfinite(scale):return out
    norm=diff/scale
    # Relative tolerance is tied to variation, not the magnitude of the baseline.
    tol=1e-9
    steps=np.abs(norm)
    step=np.median(steps)
    count=int((np.abs(steps-step)<=tol).sum())
    if step>tol and count>=.8*len(diff):
        flag('增减幅度固定',f'{len(diff)} 次相邻变化中有 {count} 次恰好增减 {step*scale:.7g}。','检查是否按固定步长模拟波动，或设备只能分档记录。')
    for period in range(2,min(12,len(diff)//3)+1):
        if np.max(np.abs(norm[period:]-norm[:-period]))<=tol:
            flag('波动循环重复',f'相邻差值每 {period} 步重复一次，至少出现 3 轮。','检查采集周期和重复填充的公式。')
            break
    if n>=16:
        seen={}
        keys=np.round(norm,9)
        for pos in range(n-7):
            key=keys[pos:pos+7].tobytes()
            start=seen.setdefault(key,pos)
            if pos-start<8:continue
            left=x[start:start+8]
            delta=x[pos:pos+8]-left
            if abs(delta[0])<=tol*scale or np.ptp(delta)>tol*scale:continue
            if len(np.unique(left))<6 or len(np.unique(keys[pos:pos+7]))<4:continue
            flag('片段整体平移',f'从组内第 {start+1} 和第 {pos+1} 个数开始，连续 8 个数逐一相差 {delta[0]:+.7g}。','检查复制后统一加减常数、校准和共用基线。')
            break
    return out

def column_role(name):
    name=str(name or '').strip().lower()
    if re.fullmatch(r'(?:time|timestamp|时间|时刻|时间点)(?:[ _/（(]+(?:ms|s|sec|min|h|hours?|days?|秒|分钟|小时|天)[）)]?)?',name):return 'time'
    if re.fullmatch(r'(?:(?:sample|subject|patient)[ _-]?)?(?:id|index|编号|序号|样本编号)',name):return 'id'
    return 'value'

def time_flags(x,col,first):
    diff=np.diff(x)
    if np.mean(diff>0)<.8:return []
    idx=np.flatnonzero(diff<0)
    if not len(idx):return []
    i=int(idx[0])
    start=max(0,i-4)
    return [dict(kind='时间顺序回退',trace=[dict(cell=col+str(first+j),value=float(x[j])) for j in range(start,i+2)],detail=f'{col}{first+i} 到 {col}{first+i+1} 从 {x[i]:.9g} 退到 {x[i+1]:.9g}，全段共 {len(idx)} 处回退。',
                 why='核对是否另起一轮测量、记录错位或末行另有含义。')]

def inspect_runs(a,j,offset=1,boundaries=(),name=''):
    role=column_role(name)
    if role=='id' or len(a)<MIN_GROUP:return []
    valid=np.isfinite(a)
    starts=np.flatnonzero(valid & np.r_[True,~valid[:-1]])
    ends=np.flatnonzero(valid & np.r_[~valid[1:],True])+1
    cuts=sorted(set(boundaries))
    col=get_column_letter(j+1)
    groups=[]
    for start,stop in zip(starts,ends):
        if stop-start<MIN_GROUP:continue
        points=[int(start),*cuts[bisect_right(cuts,start):bisect_left(cuts,stop)],int(stop)]
        for lo,hi in zip(points,points[1:]):
            if hi-lo<MIN_GROUP:continue
            x=a[lo:hi]
            if len(np.unique(x))<5:continue
            groups.append(dict(cells=f'{col}{lo+offset}:{col}{hi+offset-1}',n=len(x),
                role=role,first=lo+offset,last=hi+offset-1,sample=[float(v) for v in x[:6]],flags=time_flags(x,col,lo+offset) if role=='time' else patterns(x)))
    return groups

def group_breaks(labels):
    previous=None
    for i,label in enumerate(labels):
        if not isinstance(label,str) or not label.strip():
            previous=None
            continue
        if label!=previous:yield i
        previous=label

def sheet_groups(rows,number):
    if len(rows)<MIN_GROUP:return []
    groups=[]
    boundaries=list(group_breaks(row[0] for row in rows))
    for j,col in enumerate(zip(*rows)):
        a=np.array([float(v) if number(v) else np.nan for v in col])
        # A new treatment label at the left edge starts a new block.
        groups.extend(inspect_runs(a,j,boundaries=boundaries,name=col[0]))
    return groups
