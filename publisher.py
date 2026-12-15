"""Publisher source tables linked by the DOI on page one."""
import hashlib, io, json, math, re, zipfile
from decimal import Decimal
from urllib.parse import urljoin,urlsplit
from concurrent.futures import ThreadPoolExecutor
import requests
from openpyxl import load_workbook
from openpyxl.utils import get_column_letter
from scipy.stats import t as student
from geo import BUNDLE,read_public
import measures
import evidence_checks

ARTICLE=r's\d{5}-\d{3}-\d{4,6}-[a-z0-9]'
BASE='https://www.nature.com/articles/'

def discover_article(first):
    ids=set(re.findall(r'(?i)\b10\.1038/('+ARTICLE+r')\b',first.lower()))
    return ids.pop() if len(ids)==1 else None

def publisher_links(article):
    url=BASE+article
    with requests.Session() as session:
        for _ in range(5):
            parsed=urlsplit(url)
            if parsed.scheme!='https' or parsed.netloc not in ('www.nature.com','idp.nature.com'):
                raise ValueError('非期刊页面')
            with session.get(url,allow_redirects=False,timeout=6,stream=True) as r:
                if r.is_redirect:
                    url=urljoin(url,r.headers['Location'])
                    continue
                r.raise_for_status()
                if parsed.path!='/articles/'+article:break
                html=r.raw.read(3000001,decode_content=True)
                if len(html)>3000000:break
                return re.findall(r'href="([^"]+\.xlsx)"[^>]*>\s*([^<(]+)',html.decode('utf8','replace'))
    raise ValueError('无法读取期刊目录')

def number(x):
    return type(x) in (float,int) and math.isfinite(x)

def half_unit(x):
    return .5*10**Decimal(str(x)).as_tuple().exponent

def checks(rows):
    # Use adjacent labelled GraphPad output, never infer the tail from significance.
    for i,row in enumerate(rows):
        for j,label in enumerate(row):
            if str(label).strip().lower()!='t, df':continue
            for col in range(j+1,len(row)):
                m=re.fullmatch(r't\s*=\s*(-?\d+(?:\.\d+)?)\s*,\s*df\s*=\s*(\d+)',str(row[col]),re.I)
                if not m:break
                if i+1<len(rows) and str(rows[i+1][j]).lower()=='p value (two tailed)':
                    k=i+1
                elif i>=4 and str(rows[i-4][j]).lower()=='p value' and str(rows[i-1][col]).lower()=='two-tailed':
                    k=i-4
                else:continue
                p=rows[k][col]
                v,df=abs(float(m[1])),int(m[2])
                if not number(p) or not 0<p<1 or not df or not math.isfinite(v):continue
                err=half_unit(m[1])
                calc=lambda x:float(2*student.sf(x,df))
                lo,hi=calc(v+err),calc(max(0,v-err))
                if not math.isfinite(lo+hi):continue
                key=get_column_letter(col+1)
                raw=from_measurements(rows,i,j,col,df,p)
                yield dict(raw=raw,cell=key+str(k+1),stat=key+str(i+1),t=m[1],df=df,p=p,calc=calc(v),
                           ok=bool(lo<=p+half_unit(p) and hi>=p-half_unit(p)))

def from_measurements(rows,i,j,col,df,p):
    # Pair only explicitly named, unambiguous blocks with two adjacent groups.
    if i<5 or j<1 or col!=j+1 or i+4>=len(rows):return
    label,method=rows[i-5][j-1:j+1]
    if method!='Unpaired t test' or not isinstance(label,str) or not label.strip():return
    if [rows[i+k][j] for k in (3,4)]!=['Mean of column A','Mean of column B']:return
    hits=[(a,b) for a,row in enumerate(rows) for b,v in enumerate(row[:j-2]) if v==label and b>0 and all(number(n) for n in row[b+1:b+3])]
    if len(hits)!=1:return
    a,b=hits[0]
    c=b+1
    if not a or not b:return
    names=rows[0][c:c+2]
    if not all(isinstance(n,str) and n.strip() for n in names):return
    pairs=[]
    for row in rows[a:]:
        if pairs and row[b] is not None:break
        if not all(number(x) for x in row[c:c+2]):break
        pairs.append(row[c:c+2])
    if not 2<=len(pairs)<=100 or 2*len(pairs)-2!=df:return
    unit=next((row[b-1] for row in reversed(rows[1:a+1]) if row[b-1]),'')
    values=list(zip(*pairs))
    means=[sum(x)/len(x) for x in values]
    reported=[rows[i+k][col] for k in (3,4)]
    if not all(number(x) for x in reported):return
    from scipy.stats import ttest_ind
    result=ttest_ind(*values,equal_var=True)
    if not math.isfinite(result.pvalue):return
    return dict(label=label,names=names,unit=str(unit),values=values,means=means,reported=reported,
                cells=f'{get_column_letter(c+1)}{a+1}:{get_column_letter(c+2)}{a+len(pairs)}',
                calc=float(result.pvalue),ok=abs(float(result.pvalue)-p)<=half_unit(p) and
                all(abs(x-y)<=half_unit(y) for x,y in zip(means,reported)))


from single_group import sheet_groups
import tracecheck
from advanced import screen,adjust,p_window

def inspect_book(data, *, collect_blocks=False):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        if sum(x.file_size for x in z.infolist())>24000000:raise ValueError('工作簿过大')
    book=load_workbook(io.BytesIO(data),read_only=True,data_only=True,keep_links=False)
    results=[]
    budget=300000
    try:
        for sheet in book:
            if not sheet.max_row or not sheet.max_column or sheet.max_column>256 or sheet.max_row>30000:
                raise ValueError('超出工作表范围')
            budget-=sheet.max_row*sheet.max_column
            if budget<0:raise ValueError('单元格过多')
            rows=list(sheet.values)
            groups=sheet_groups(rows,number)
            for g in groups:
                if g['role']=='time':
                    from openpyxl.utils import column_index_from_string
                    col=column_index_from_string(re.match('[A-Z]+',g['cells'])[0])-1
                    g['heading']=str(rows[0][col] or '')
            results.append(dict(sheet=sheet.title,trace=tracecheck.scan(rows),groups=groups,advanced=screen(rows,groups,published=True),numbers=sum(number(x) for row in rows for x in row),
                                tests=list(checks(rows))[:100]))
            if collect_blocks:
                results[-1]['_blocks']=measures.blocks(rows)
                results[-1]['_small']=evidence_checks.pick(rows)
    finally:book.close()
    return results

def acquire_sources(article,online,pdf=None):
    if not re.fullmatch(ARTICLE,article):raise ValueError('编号格式错误')
    folder=BUNDLE/article
    index=folder/'links.json'
    out=dict(article=article,books=[],errors=[],other=[],local=index.is_file())
    if not index.is_file() and not online:
        out['errors'].append('未开启联网，未查询期刊附表。')
        return out
    links=json.loads(index.read_text(encoding='utf8')) if index.is_file() else publisher_links(article)
    jobs={}
    for url,label in links:
        if not re.fullmatch(r'https://static-content\.springer\.com/esm/art%3A10\.1038%2F'+article+r'/MediaObjects/[\w.-]+\.xlsx',url,re.I):continue
        if not label.lower().strip().startswith('source data'):
            out['other'].append(dict(url=url,label=label.strip()))
            continue
        jobs[url]=label.strip()
    if len(jobs)>16:out['errors'].append('最多自动读取前 16 份作图表。')
    def load(url):
        try:
            file=folder/url.split('/')[-1]
            if file.is_file():data=file.read_bytes()
            elif online:data=read_public(url,4000000)
            else:raise ValueError()
            return dict(label=jobs[url],url=url,sha=hashlib.sha256(data).hexdigest(),sheets=inspect_book(data,collect_blocks=True))
        except Exception:return None
    with ThreadPoolExecutor(4) as pool:
        for url,book in zip(jobs,pool.map(load,list(jobs)[:16])):
            if book:out['books'].append(book)
            else:out['errors'].append(jobs[url]+' 未能读取，可能超出大小限制或下载失败。')
    try:
        out['evidence']=evidence_checks.run(out['books'],pdf)
    except Exception:
        out['errors'].append('正文与附表联合检查未完成，其他筛查结果仍可查看。')
    for b in out['books']:
        for s in b['sheets']:
            s.pop('_small',None)
    out['measures']=measures.review(out['books'])
    sheets=[s for b in out['books'] for s in b['sheets']]
    tests=[t['p'] for s in sheets for t in s['tests']]
    parts=[dict(sheet=s['sheet'],book=b['url'].split('/')[-1],url=b['url'],windows=s['trace'].pop('windows'))
           for b in out['books'] for s in b['sheets']]
    out['traceLinks']=tracecheck.compare(parts)
    out['traceWindows']=sum(len(p['windows']) for p in parts)
    if tests:out['window']=p_window(tests)
    adjust([item for s in sheets for item in s['advanced']['items']]+([out['window']] if tests else []))
    return out
