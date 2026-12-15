"""Read public GEO series matrices. Sample titles imply possible groups, not replicates."""
import csv, gzip, hashlib, io, re
from pathlib import Path
import urllib.request
import numpy as np
from scipy.cluster.hierarchy import linkage, leaves_list
from scipy.spatial.distance import squareform

BUNDLE=Path(__file__).parent/'case'/'linked'
LIMIT=32*1024**2

def discover(pages):
    found={}
    for i,page in enumerate(pages,1):
        for code in re.findall(r'(?i)\bGSE\s*(\d{3,9})\b',page):
            found.setdefault('GSE'+code,i)
    return [dict(id=k,page=v) for k,v in found.items()]

class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def read_public(url,limit):
    with urllib.request.build_opener(Direct).open(url,timeout=12) as r:
        data=r.read(limit+1)
        if len(data)>limit:raise ValueError('下载超过限制，请单独导入矩阵。')
        return data

def series_files(code,online):
    if not re.fullmatch(r'GSE\d{3,9}',code):raise ValueError('无效的 GEO 编号。')
    base=f'https://ftp.ncbi.nlm.nih.gov/geo/series/{code[:-3]}nnn/{code}/matrix/'
    local=sorted(BUNDLE.glob(code+'*_series_matrix.txt.gz'))
    pattern=code+r'(?:-GPL\d+)?_series_matrix\.txt\.gz'
    local=[p for p in local if re.fullmatch(pattern,p.name)]
    if local:
        return [(p.name,base+p.name,p.read_bytes()) for p in local]
    if not online:raise ValueError('未启用联网，可导入本地矩阵。')
    index=read_public(base,1024*1024).decode('utf8','replace')
    names=sorted(set(re.findall('href="('+pattern+')"',index)))
    if not names:raise ValueError('GEO 目录中没有可读取的表达矩阵。')
    if len(names)>6:raise ValueError('该系列超过 6 份矩阵，请选择文件单独上传。')
    return [(n,base+n,None) for n in names]

def read_matrix(data):
    if data.startswith(b'\x1f\x8b'):
        with gzip.GzipFile(fileobj=io.BytesIO(data)) as f:data=f.read(96*1024**2+1)
    if len(data)>96*1024**2:raise ValueError('解压后矩阵超过 96 MB。')
    meta={}
    started=ended=False
    rows=[]
    columns=[]
    for row in csv.reader(io.TextIOWrapper(io.BytesIO(data),encoding='utf-8-sig',errors='replace'),delimiter='\t'):
        if not row:continue
        if row[0]=='!series_matrix_table_begin':started=True;continue
        if row[0]=='!series_matrix_table_end':ended=True;break
        if not started:
            if row[0] in ['!Sample_title','!Series_geo_accession','!Sample_platform_id']:meta[row[0]]=row[1:]
            continue
        if not columns:
            columns=row[1:]
            if not 2<=len(columns)<=96 or len(set(columns))!=len(columns):
                raise ValueError('需 2–96 个不同样本。')
            continue
        if len(row)!=len(columns)+1:raise ValueError('数据行与样本列未对齐。')
        if len(rows)>=250000 or (len(rows)+1)*len(columns)>3000000:raise ValueError('矩阵超出分析容量。')
        rows.append([float(v) if v.strip().lower() not in ('na','nan','null','','n/a') else np.nan for v in row[1:]])
    if not ended or len(rows)<10:raise ValueError('未找到完整的 GEO 数据区或有效行不足。')
    titles=meta.get('!Sample_title',[])
    if len(titles)!=len(columns):titles=columns
    platforms=set(meta.get('!Sample_platform_id',[]))
    if len(platforms)>1:raise ValueError('同一矩阵含多个平台，请先拆分。')
    return np.asarray(rows),columns,titles,next(iter(platforms),'未注明平台'),(meta.get('!Series_geo_accession') or [''])[0]

from advanced import geo_screen

def profile(x,columns,titles):
    count=len(x)
    x=x[np.isfinite(x).all(axis=1)&(np.abs(x)<1e50).all(axis=1)]
    if len(x)<10:raise ValueError('所有样本共同有效的特征不足 10 行。')
    valid=np.flatnonzero(np.std(x,axis=0)>0)
    if len(valid)<2:raise ValueError('非恒定样本不足两个。')
    data=x[:,valid]
    cor=np.clip(np.corrcoef(data.T),-1,1)
    dist=1-cor
    np.fill_diagonal(dist,0)
    order=leaves_list(linkage(squareform(dist,checks=False),method='average')).tolist()
    samples=[dict(id=columns[j],title=titles[j]) for j in valid]
    groups={}
    flags=[]
    for i,s in enumerate(samples):
        name=re.sub(r'(?i)(?:[_ .-](?:rep(?:licate)?[_ .-]?)\d+|_\d+)$','',s['title']).strip()
        if name:groups.setdefault(name,[]).append(i)
        for j in range(i):
            if np.array_equal(data[:,i],data[:,j]):
                flags.append(f"{s['id']} 与 {samples[j]['id']} 在全部共同有效行完全相同。")
    groups={k:v for k,v in groups.items() if len(v)>=2}
    nearest=np.partition(dist,1,axis=1)[:,1]
    med=np.median(nearest)
    mad=np.median(abs(nearest-med))
    if len(samples)>=6 and mad>1e-9:
        for i,n in enumerate(nearest):
            if n>med+3.5*1.4826*mad:
                flags.append(f"{samples[i]['id']} 与最近样本的距离 {n:.4g} 偏大，可能受分组或批次影响。")
    # Direction stability is descriptive. Never infer statistical significance from two samples.
    neighbors=[]
    for name,ids in groups.items():
        outside=[j for j in range(len(samples)) if j not in ids]
        if not outside:continue
        for i in ids:
            within=max((j for j in ids if j!=i),key=lambda j:cor[i,j])
            other=max(outside,key=lambda j:cor[i,j])
            if cor[i,other]>cor[i,within]+1.e-6:
                neighbors.append(dict(sample=samples[i]['id'],within=samples[within]['id'],other=samples[other]['id'],
                    same=round(float(cor[i,within]),5),different=round(float(cor[i,other]),5)))
    contrasts=[]
    for k,(name,a) in enumerate(groups.items()):
        for other,b in list(groups.items())[k+1:]:
            if len(contrasts)>=120:break
            left,right=data[:,a],data[:,b]
            delta=right.mean(1)-left.mean(1)
            positive=right.min(1)>left.max(1)
            negative=right.max(1)<left.min(1)
            contrasts.append(dict(a=name,b=other,n=len(x),up=int(positive.sum()),down=int(negative.sum()),
                                  positive=int((delta>0).sum()),negative=int((delta<0).sum())))
    return dict(simulation=geo_screen(cor,groups,samples),rows=count,used=len(x),neighbors=neighbors,samples=samples,order=order,cor=cor.round(6).tolist(),
        omitted=[columns[i] for i in range(len(columns)) if i not in valid],flags=flags,
        groups=[dict(name=k,ids=v) for k,v in groups.items()],contrasts=contrasts)

def analyze_matrix(data,name,url='',expected=''):
    x,columns,titles,platform,code=read_matrix(data)
    if expected and code!=expected:raise ValueError('矩阵内系列编号与请求不符。')
    return dict(name=name,url=url,platform=platform,code=code,sha=hashlib.sha256(data).hexdigest(),
                **profile(x,columns,titles))

def acquire(code,online):
    out=dict(code=code,matrices=[],errors=[])
    try:
        files=series_files(code,online)
    except Exception as exc:
        out['errors'].append(str(exc) if isinstance(exc,ValueError) else 'NCBI 目录不可用，请稍后重试或上传本地矩阵。')
        return out
    for name,url,raw in files:
        try:
            out['matrices'].append(dict(analyze_matrix(raw if raw is not None else read_public(url,LIMIT),name,url,code),local=raw is not None))
        except Exception as exc:
            out['errors'].append(name+' · '+(str(exc) if isinstance(exc,ValueError) else '下载或解析失败。'))
    return out

