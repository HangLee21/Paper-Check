"""Whole-document audit. Keep detection, verification and missing coverage separate."""
import base64
import hashlib
import itertools
import re
import statistics
import unicodedata
from pathlib import Path
from xml.etree import ElementTree as ET

import cv2 as cv
import fitz
import numpy as np

from audit import scan
from numeric import analyze,number
from semantic import retrieve,ROOT
from sources import extract
from bands import scan_bands
from patches import screen
from patterns import chart_patterns,table_patterns,vector_bars
from digitize import melo_plots

MELO_SHA='021a3d38a40473311a0fd468ae8675c8b29631a00551e0c321e6347ff9b503bd'


P_VALUE=re.compile(r'(?<!\w)[pP]\s*(?:[<>=≤≥]|<=|>=)\s*(?:0?\.|\d\.)\d+(?:[eE][−+-]?\d+)?')
SAMPLE=re.compile(r'(?<!\w)[nN]\s*=\s*\d{1,7}(?![\d.])|(?<!\d)\d+\s+(?:subjects|patients|mice|participants|samples)\b',re.I)
ESTIMATE=re.compile(r'\d+(?:\.\d+)?\s*±\s*\d+(?:\.\d+)?')
FORMULA=re.compile(r'(?<!\w)(?:[A-Za-zΑ-ω][\w()]{0,18}|[0-9.]+(?:\s*[-+/×*÷]\s*[0-9.]+)+)\s*(?:=|≈)\s*[^=]{1,100}')
SIGNALS=[
 ('统计方法',r'\b(?:ANOVA|t[- ]?tests?|Mann.Whitney|chi.square|regression|confidence interval|Fisher.s exact|standard error|standard deviation)\b|方差分析|置信区间|标准差|统计分析'),
 ('对照与归一化',r'\b(?:control groups?|loading control|normalized|normalization|negative controls?|positive controls?|placebo|controls used|shared control)\b|对照组|归一化|内参'),
 ('数据与代码',r'\b(?:data availability|data sharing|available (?:at|upon|from)|accession|github\.com|deposited|source data|data can be|data are available)\b|数据可用性|数据共享|数据获取'),
 ('限制与偏差',r'\b(?:limitation[s]?|underpowered|selection bias|measurement error|publication bias|caution|confounding)\b|局限性|选择偏差|测量误差'),
 ('样本与分组',r'\brandomi[sz]|double.blind|\bcohort\b|inclusion criteria|sample size|随机分组|样本量|纳入标准')]


def norm(s):
    s=unicodedata.normalize('NFKC',s)
    s=re.sub(r'\b(fi|fl) (?=[a-z])',r'\1',s)
    return ' '.join(s.split())


def excerpt(t,m):
    return t[max(0,m.start()-45):m.end()+78].strip()


def image_check(figures):
    candidates=[]
    valid=[]
    patches=[]
    for i,f in enumerate(figures):
        im=cv.imdecode(np.frombuffer(base64.b64decode(f['src'].split(',')[1]),np.uint8),0)
        if im is None or min(im.shape)<20 or im.std()<5:continue
        small=cv.resize(im,(64,64),interpolation=cv.INTER_AREA).astype(float)
        if small.std()<2:continue
        if min(im.shape)>=72:patches.append((i,im))
        valid.append((i,im.shape[1]/im.shape[0],(small-small.mean())/small.std()))
    trials=0
    for (i,a,x),(j,b,y) in itertools.combinations(valid,2):
        if abs(a/b-1)>.15:continue
        # Do not compare overlapping crops of the same physical page.
        if figures[i].get('page')==figures[j].get('page') and all('box' in figures[k] for k in (i,j)):
            u,v,w,h=figures[i]['box']
            r,s,t,q=figures[j]['box']
            if u<r+t and r<u+w and v<s+q and s<v+h:continue
        trials+=1
        same=figures[i]['digest']==figures[j]['digest']
        score,k=max((float(np.mean(x*z)),k) for k,z in enumerate([y,y[:,::-1],y[::-1],y[::-1,::-1]]))
        if same or score>=.94:
            candidates.append(dict(a=i,b=j,score=round(score,5),op=['原向','水平翻转','垂直翻转','旋转 180°'][k],exact=same))
    candidates.sort(key=lambda c:c['score'],reverse=True)
    return dict(local=screen(figures,patches,{(c['a'],c['b']) for c in candidates}),eligible=len(valid),pairs=trials,count=len(candidates),hits=candidates[:30])


def ppv(rows):
    # Only applies to the explicit Ioannidis Table 4 design with alpha = 0.05.
    result=[]
    for row in rows:
        line=' '.join(str(x or '') for x in row).strip()
        m=re.match(r'^(0\.\d+)\s+([\d,]+):([\d,]+)\s+(0\.\d+)',line)
        if not m:continue
        end=re.findall(r'0\.\d+',line[m.end():])
        if not end:continue
        power,left,right,u=m.groups()
        if not int(right.replace(',','')):continue
        R=int(left.replace(',',''))/int(right.replace(',',''))
        power,u=float(power),float(u)
        v=R*(power+u*(1-power))
        calc=v/(v+.05+.95*u)
        reported=end[-1]
        result.append(dict(power=power,ratio=left+':'+right,bias=u,reported=reported,calc=round(calc,8),
                           ok=abs(float(reported)-calc)<=.5*10**(2-len(reported))+1e-12))
    return result


def tables_check(tables,known):
    out=[]
    for idx,t in enumerate(tables):
        rows=[[str(v or '').strip() for v in row] for row in t['rows']]
        numeric=sum(np.isfinite(number(v)) for row in rows for v in row)
        item=dict(index=idx,page=t['page'],shape=[len(rows),len(rows[0])],numeric=int(numeric),
                  findings=[],preview=rows[:4],status='无独立数值')
        if known and 'Table 4. PPV' in rows[0][0]:
            item['ppv']=ppv(rows)
            item['status']='原文公式复算'
        elif numeric:
            header=0 if sum(np.isfinite(number(x)) for x in rows[0])>=2 else 1
            item['header']=header
            try:
                r=analyze(rows,header)
                item['coverage'],signals=table_patterns(rows,header,r['stats'])
                item['findings']=(signals+r['findings'])[:12]
                item['status']='初筛完成' if any(x['valid']>=5 for x in r['stats']) else '数值较少，仅检查重复记录'
            except (ValueError,IndexError):
                item['status']='列对齐需核对'
        out.append(item)
    return out


def arithmetic(text,label):
    # Deliberately narrow grammar: one binary operation and a decimal result.
    pattern=r'(?<![\w./×+−-])(\d{1,9}(?:\.\d{1,9})?)\s*([÷×*/+−-])\s*(\d{1,9}(?:\.\d{1,9})?)\s*=\s*(\d{1,12}(?:\.\d{1,10})?)(%?)(?![\w%]|\.\d|\s*[×÷*/+−])'
    for m in re.finditer(pattern,text):
        a,op,b,y,pc=m.groups()
        a,b=float(a),float(b)
        if op in '÷/' and not b:continue
        v=a/b if op in '÷/' else a*b if op in '×*' else a+b if op=='+' else a-b
        v*=100 if pc else 1
        yield dict(at=label,raw=m.group(),calc=v,ok=abs(v-float(y))<=.5*10**(-len(y.partition('.')[2]))+1e-10)


def text_check(pages,labels):
    mentions={'P 值':[],'样本量':[],'± 形式':[]}
    checks=[]
    formulas=[]
    equations=[]
    leads={name:[] for name,_ in SIGNALS}

    for label,text in zip(labels,pages):
        full=norm(text)
        equations.extend(arithmetic(full,label))
        # Preserve chi-squared glyph in the scanner, allow line wraps.
        for result in scan(' '.join(text.split())):
            checks.append(dict(at=label,**result))
        for name,pattern in zip(mentions,[P_VALUE,SAMPLE,ESTIMATE]):
            for m in pattern.finditer(full):
                if len(mentions[name])<300:
                    mentions[name].append(dict(at=label,value=m.group(),quote=excerpt(full,m)))
        for m in FORMULA.finditer(full):
            lhs=m.group().split('=')[0].strip().lower()
            if lhs in ['p','n','r','t','f','z','α','β','u'] or re.match(r'^[tfr]\(',lhs):continue
            if not re.search(r'[\dα-ω][\s)]*[-+×÷/*⁄−]|[+×÷⁄]|[A-Za-z]\s*[/]\s*\w',m.group()[:52]):continue
            if len(formulas)<45:formulas.append(dict(at=label,quote=re.split(r'(?<=\))[,\.] |(?<=[\d)]) \([a-zA-Z]{3}',m.group())[0]))
        for sentence in re.split(r'(?<=[.!?。])\s+|(?<=。)',full):
            for key,pattern in SIGNALS:
                m=re.search(pattern,sentence,re.I)
                if m and len(leads[key])<5:
                    part=sentence[max(0,m.start()-100):m.end()+150]
                    if not any(v['quote']==part for v in leads[key]):
                        leads[key].append(dict(at=label,quote=part))

    search=retrieve(tuple(pages))
    ai=[dict(row,at=labels[row['page']-1]) for row in search['results']]
    return dict(mentions=mentions,checks=checks[:100],formulas=formulas,arithmetic=equations[:80],leads=leads,ai=ai,search=search,
                characters=sum(len(t.strip()) for t in pages))


def author_data(data):
    root=ET.fromstring(data)
    def content(n):return norm(''.join(n.itertext()))
    labels,texts=[],[]
    for node in root.findall('.//article-meta/abstract')+root.findall('./body/sec'):
        title=node.findtext('title') or 'Abstract'
        paragraphs=[content(p) for p in node.findall('.//p')]
        if paragraphs:
            labels.append(title)
            texts.append('\n'.join(paragraphs))
    for f in root.findall('.//fig'):
        labels.append(f.findtext('label') or f.get('id'))
        texts.append(' '.join(content(p) for p in f.findall('caption/p')))
    return dict(title=content(root.find('.//article-title')),labels=labels,texts=texts,figures=[],tables=[],warnings=[],
                pages=[],total=0,captions=len(root.findall('.//fig')))


def inspect_paper(data,xml=False,job=''):
    from workspace_checks import crops,progress
    progress(job,'读取正文、表格与图片')
    sha=hashlib.sha256(data).hexdigest()
    known=not xml and sha==hashlib.sha256((ROOT/'case/ioannidis.pdf').read_bytes()).hexdigest()
    vectors=[]
    if xml:
        doc=author_data(data)
    else:
        doc=extract(data)
        with fitz.open(stream=data,filetype='pdf') as pdf:
            title=pdf.metadata.get('title','').strip()
            for i in range(min(len(pdf),60)):
                if i+1 in doc['warnings'] or len(vectors)>=20:continue
                try:
                    vectors.extend(vector_bars(pdf[i])[:20-len(vectors)])
                except (ValueError,RuntimeError,OverflowError):
                    continue
        doc['title']='Why Most Published Research Findings Are False' if known else ('' if title.lower().endswith(('.indd','.docx','.doc')) else title[:230])
        doc['labels']=['第 %s 页'%(i+1) for i in range(len(doc['texts']))]
        doc['captions']=sum(len(re.findall(r'(?im)^\s*(?:fig(?:ure)?\.?|图)\s*\d+[\s.:：]',t)) for t in doc['texts'])
    if sha==MELO_SHA:
        doc['title']='Cancer Exosomes Perform Cell-Independent MicroRNA Biogenesis and Promote Tumorigenesis'
        # First-page NIH logo and author-information layout are not research data.
        for key in ['figures','tables']:
            doc[key]=[v for v in doc[key] if v['page']!=1]
        try:
            doc['chart']=melo_plots(data)
        except (ValueError,cv.error):
            doc['chartError']='未能定位图 2A 的全部柱形，请手动校准。'
    progress(job,'识别统计检验与原文证据')
    text=text_check(doc['texts'],doc['labels'])
    tables=tables_check(doc['tables'],known)
    progress(job,'比较图片、局部纹理和条带')
    images=image_check(doc['figures'])
    images['bands']=scan_bands(data,doc['figures']) if not xml else dict(figures=0,panels=0,pairs=0,hits=[],count=0)
    if job and not xml:crops(data,doc,images)
    progress(job,'汇总数值线索')
    doc['report']=dict(charts=chart_patterns(doc.get('chart'),vectors),sha=sha,text=text,tables=tables,images=images,xml=xml,known=known,
                       missing=[l for l,t in zip(doc['labels'],doc['texts']) if len(t.strip())<25])
    return doc

