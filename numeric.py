"""Exploratory checks on one rectangular table, preserving source row numbers."""
from single_group import inspect_runs,group_breaks
import csv
import io
import json
import math
import zipfile
from collections import defaultdict
from itertools import combinations
from pathlib import Path

import numpy as np
from openpyxl import load_workbook
from scipy.stats import chisquare

LIMIT = 500000
MISSING = {'','na','n/a','null','nan','none','—','-','.'}


def bounded(rows):
    out=[]
    width=0
    for row in rows:
        width=max(width,len(row))
        if width>256 or len(out)>=50001 or width*(len(out)+1)>LIMIT:
            raise ValueError('表格过大。请拆分为不超过 5 万行、256 列、50 万个单元格的表。')
        out.append([str(x).strip() if x is not None else '' for x in row])
    return out


def read_table(data,name,index=0):
    ext=Path(name).suffix.lower()
    if data.startswith(b'PK'):
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            if sum(f.file_size for f in z.infolist())>80_000_000:
                raise ValueError('解压后超过 80 MB，请导出单表 CSV。')
        book=load_workbook(io.BytesIO(data),read_only=True,data_only=True,keep_links=False)
        try:
            sheet=book.worksheets[index]
            return bounded(sheet.values),[s.title for s in book.worksheets]
        finally:
            book.close()
    if data.startswith(b'\xd0\xcf'):
        raise ValueError('旧版 XLS 请另存为 XLSX 或 CSV。')
    try:
        text=data.decode('utf-8-sig')
    except UnicodeError:
        text=data.decode('gb18030')
    if text.lstrip().startswith('[') or ext=='.json':
        records=json.loads(text)
        if not isinstance(records,list) or not records or not all(isinstance(r,dict) for r in records):
            raise ValueError('JSON 需为对象数组，每个对象代表一行。')
        keys=list(dict.fromkeys(k for r in records for k in r))
        if len(keys)>256:
            raise ValueError('JSON 列数超过 256。')
        return [keys] + bounded([r.get(k) for k in keys] for r in records),['JSON']
    if '\x00' in text or text.lstrip().startswith('<'):
        raise ValueError('未识别为数据表，请上传 CSV、TSV、XLSX 或 JSON。')
    try:
        sep=csv.Sniffer().sniff(text[:8192],delimiters=',;\t|').delimiter
    except csv.Error:
        sep='\t' if ext=='.tsv' else ','
    return bounded(csv.reader(io.StringIO(text),delimiter=sep)),['数据表']


def number(s):
    try:
        v=float(s.replace('−','-'))
        return v if math.isfinite(v) and abs(v)<1e50 else np.nan
    except ValueError:
        return np.nan


def repeated_blocks(arrays,labels,add,first):
    # Index exact six-value windows. Collapse overlapping hits on one diagonal.
    windows={}
    reported=set()
    for j,a in arrays.items():
        for pos in range(len(a)-5):
            key=a[pos:pos+6].tobytes()
            if key not in windows:
                windows[key]=(j,pos)
                continue
            i,start=windows[key]
            if i==j and pos-start<6:
                continue
            if i!=j and pos==start:
                continue
            pair=(i,j)
            if pair in reported or not np.isfinite(a[pos:pos+6]).all() or len(set(a[pos:pos+6]))<5:
                continue
            reported.add(pair)
            length=6
            while start+length<len(arrays[i]) and pos+length<len(a) and arrays[i][start+length]==a[pos+length]:
                if i==j and length>=pos-start:
                    break
                length+=1
            add('重复数值片段',labels[i]+' ↔ '+labels[j],
                f'第 {first+start}–{first+start+length-1} 行与第 {first+pos}–{first+pos+length-1} 行连续 {length} 项数值相同。',
                '核对错行粘贴、周期性测量和共用基线。每对列仅展示首个命中。',[start,pos])


def analyze(rows,header=1,exclude=(),digits=False):
    if header<0 or len(rows)<=header:
        raise ValueError('请确认表头行，表头下至少需要一行数据。')
    width=max(map(len,rows))
    raw=rows[header:]
    if not width or width*len(raw)>LIMIT:
        raise ValueError('数据为空或超过 50 万单元格。')
    names=(rows[header-1] if header else [])+['']*width
    labels=[f'{i+1} · {names[i] or "未命名"}' for i in range(width)]
    active=[i for i in range(width) if i not in exclude]
    if not active:
        raise ValueError('请至少保留一列。')
    raw=[r+['']*(width-len(r)) for r in raw]
    first=header+1
    findings=[]
    stats=[]
    arrays={}
    digit_tests=[]
    groups=[]
    def add(kind,col,detail,why,positions=()):
        findings.append(dict(kind=kind,col=col,detail=detail,why=why,rows=[int(k)+first for k in positions[:12]]))
    seen={}
    duplicates=[]
    for n,row in enumerate(raw):
        key=tuple(row[j] for j in active)
        if all(x.lower() in MISSING for x in key):
            continue
        if key in seen:
            duplicates.append((seen[key],n))
        else:
            seen[key]=n
    if duplicates:
        add('重复记录','所选列',f'{len(duplicates)} 行与此前记录完全相同。行号按每两项一组列出。','核对重复导入、技术重复或取整。',[n for pair in duplicates[:6] for n in pair])
    group_col=next((j for j in active if str(names[j]).strip().lower() in ('group','treatment','condition','组别','分组','处理组')),None)
    cuts=list(group_breaks(r[group_col] for r in raw)) if group_col is not None else []
    for j in active:
        name=labels[j]
        strings=[r[j] for r in raw]
        a=np.array([number(x) for x in strings])
        ok=np.isfinite(a)
        x=a[ok]
        n=len(x)
        missing=sum(s.lower() in MISSING for s in strings)
        info=dict(name=name,valid=n,missing=missing,other=len(raw)-n-missing)
        stats.append(info)
        if not n:
            continue
        q1,median,q3=np.percentile(x,[25,50,75])
        info.update(mean=float(x.mean()),median=float(median),sd=float(x.std(ddof=1)) if n>1 else None,
                    minimum=float(x.min()),maximum=float(x.max()),unique=len(np.unique(x)))
        if n<5:
            continue
        if n>=12:
            for g in inspect_runs(a,j,first,boundaries=cuts,name=names[j]):
                groups.append(g)
                for f in g['flags']:
                    add(f['kind'],name+' · '+g['cells'],f['detail'],f['why'],[g['first']-first,g['last']-first])
        if n>=8 and q3>q1:
            lo,hi=q1-1.5*(q3-q1),q3+1.5*(q3-q1)
            idx=np.flatnonzero((a<lo)|(a>hi))
            if len(idx):
                add('离群值',name,f'{len(idx)} 个值超出四分位距界限 [{lo:.6g}, {hi:.6g}]。','偏态分布也会产生极端值，请核查单位与录入。',idx)
        if x.min()==x.max():
            add('恒定数值',name,f'{n} 个有效值均为 {x[0]:.8g}。','可能是固定实验条件或默认填充值。',np.flatnonzero(ok))
            continue
        if digits and n>=100 and not info['other']:
            values=[s.strip('+-−') for s in strings if s.lower() not in MISSING]
            prec={len(s.split('.')[1]) if '.' in s else 0 for s in values}
            if len(prec)==1 and all(s.replace('.','',1).isascii() and s.replace('.','',1).isdigit() for s in values):
                hist=np.bincount([int(s[-1]) for s in values],minlength=10)
                p=float(chisquare(hist).pvalue)
                digit_tests.append(dict(col=name,hist=hist.tolist(),p=p,n=n))
        if len(arrays)<32:
            arrays[j]=a
    repeated_blocks(arrays,labels,add,first)
    for i,j in combinations(arrays,2):
        a,b=arrays[i],arrays[j]
        ok=np.isfinite(a)&np.isfinite(b)
        x,y=a[ok],b[ok]
        if len(x)<6 or min(len(np.unique(x)),len(np.unique(y)))<5:
            continue
        dx=x-x.mean()
        slope=float(np.sum(dx*(y-y.mean()))/np.sum(dx**2))
        intercept=float(y.mean()-slope*x.mean())
        error=float(np.max(np.abs(y-(x*slope+intercept))))
        if (len(x)>=15 and min(len(np.unique(x)),len(np.unique(y)))>=10
                and 1e-8*np.ptp(y)<error<=.01*np.ptp(y)
                and not (np.all(np.diff(x)>=0) or np.all(np.diff(x)<=0))
                and np.isfinite(error)):
            add('近似线性变化',labels[i]+' → '+labels[j],f'{len(x)} 对数值的最大拟合偏差为目标列极差的 {error/np.ptp(y):.3%}。','两列可能是同一信号的换算、校准或轻微扰动。请核对是否声称独立测量。',np.flatnonzero(ok))
        if not math.isfinite(error) or error>1e-8*np.ptp(y):
            continue
        kind='相同数列' if np.array_equal(x,y) else ('互补数列' if abs(slope+1)<1e-8 else '线性关系')
        add(kind,labels[i]+' → '+labels[j],f'同一行配对 {len(x)} 条，跳过 {len(a)-len(x)} 条。y = {slope:.8g}x {intercept:+.8g}，最大绝对残差 {error:.3g}。','检查派生指标、单位换算、样本顺序及是否声称独立测量。',np.flatnonzero(ok))
    for t in digit_tests:
        t['adjusted']=min(1.,t['p']*len(digit_tests))
        if t['adjusted']<.05:
            add('末位分布偏离均匀',t['col'],f"卡方检验，Bonferroni 校正后 p = {t['adjusted']:.3g}。",'检查仪器步长、取整和记录习惯。若末位本不应均匀，请忽略。')
    positions=set(range(min(8,len(raw))))
    for item in findings:
        positions.update(r-first for r in item['rows'])
    return dict(groups=groups,labels=labels,count=len(raw),stats=stats,findings=findings,digits=digit_tests,
                paired=[labels[i] for i in arrays],preview=[[i+first,*raw[i]] for i in sorted(positions)[:80]])

