"""Cross-check source workbooks against document evidence, without case identifiers."""
import re
from collections import defaultdict
from itertools import groupby
from statistics import mean, pstdev, stdev
from openpyxl.utils import get_column_letter as letter
import fitz
from scipy.stats import mannwhitneyu, ttest_ind
from measures import num

FIG = re.compile(r'(Extended Data )?Fig(?:ure)?\.?\s*(\d+)\s*\|',re.I)
LIMIT = re.compile(r'volume\s*(?:exceeding|above|greater than|>)\s*(\d+(?:\.\d+)?)\s*(cm|mm)\s*[³3]',re.I)


def figure_key(label):
    m = re.search(r'(Extended Data )?Fig(?:ure)?\.?\s*(\d+)',label,re.I)
    return (bool(m[1]),m[2]) if m else None


def document(pdf):
    figures=defaultdict(list)
    limits=set()
    formulas=[]
    if not pdf:
        return figures,limits,formulas
    with fitz.open(stream=pdf,filetype='pdf') as doc:
        for page in list_pages(doc):
            raw=page.get_text()
            t=' '.join(raw.split()).replace('–','-').replace('−','-')
            n=page.number+1
            for m in LIMIT.finditer(t):
                prev=t[max(0,m.start()-230):m.start()].lower()
                if re.search('tumou?r',prev) and re.search('end-?point|euthani|sacrifice',prev) and 0<float(m[1])<1e8:
                    limits.add((n,float(m[1]),m[2].lower()))
            for f in re.finditer(r'([\w-]+ score)\s*=.{0,60}?/\s*s\.?d\.?\s*\(.{0,10}?\)\s*\)?\s*[×*]\s*-1',t,re.I):
                note=t[f.end():f.end()+320]
                c=re.search(r'(?:average|mean).{0,70}?of the ([\w-]+) group',note,re.I)
                if c and re.search('end-?point',note,re.I):
                    formulas.append((n,f[1].lower(),c[1].lower()))
            matches=list(FIG.finditer(t))
            if len(matches)!=1:
                continue
            m=matches[0]
            words=[(x,y,v) for x,y,_,_,v,*_ in page.get_text('words')
                   if re.fullmatch(r'[a-z]|0\.\d{3,8}',v)]
            figures[bool(m[1]),m[2]].append((n,t,t[m.end():],words[:1800]))
    return figures,limits,formulas


def list_pages(doc):
    for i in range(min(len(doc),120)):
        yield doc[i]


def source(b,s):
    return dict(book=b['label'],url=b['url'],sheet=s['sheet'])


def pick(rows):
    """Keep only small labelled structures needed after the workbook closes."""
    pairs=[]
    scores=[]
    for i,row in enumerate(rows[:8]):
        labels=[(j,v.strip()) for j,v in enumerate(row) if isinstance(v,str) and v.strip()]
        if len(labels)==1 and labels[0][1].lower().endswith(' score'):
            for k,r in enumerate(rows[i+1:i+151],i+2):
                if isinstance(r[0],str):
                    vals=[v for v in r[1:] if num(v)]
                    if 3<=len(vals)<=50:
                        scores.append((labels[0][1].lower(),r[0].strip(),k,vals))
        if len(labels)!=2 or labels[1][0]!=labels[0][0]+1 or labels[0][1]==labels[1][1]:
            continue
        groups=[]
        for j,label in labels:
            values=[]
            for r in rows[i+1:i+102]:
                if not num(r[j]):
                    break
                values.append(r[j])
            if 3<=len(values)<=100 and len(set(values))>1:
                groups.append((label,letter(j+1),i+2,values))
        if len(groups)==2 and all(not any(v is not None for v in row) for row in rows[i+1+max(len(g[3]) for g in groups):]):
            pairs.append(groups)
    return (pairs[0] if len(pairs)==1 else []),scores


def precision(blocks,src):
    """Compare leading measurement dates against other groups on those same rows."""
    result=[]
    def counts(values):
        xs=[v for v in values if v is not None and 0<abs(v)<1e7]
        return [len(xs)]+[sum(abs(x-round(x,d))<1e-10 for x in xs) for d in range(2,7)]
    byrow=defaultdict(lambda:[0]*6)
    for _,_,_,lines in blocks:
        for row,_,values in lines:
            for j,n in enumerate(counts(values)):
                byrow[row][j]+=n
    for context,name,start,lines in blocks:
        if not 4<=len(lines)<=100:
            continue
        local,others,unique=[0]*6,[0]*6,set()
        best=None
        for row,_,values in lines:
            unique.update(v for v in values if v is not None and 0<abs(v)<1e7)
            for j,n in enumerate(counts(values)):
                local[j]+=n
                others[j]+=byrow[row][j]-n
            if local[0]<16 or others[0]<40 or len(unique)<10 or row<lines[3][0]:
                continue
            for d in range(2,7):
                short,peer=local[d-1],others[d-1]
                if short/local[0]>=.90 and peer/others[0]<=.20:
                    best=dict(**src,group=name,digits=d,n=local[0],short=short,peer=peer,total=others[0],
                              cells=f'{letter(start)}{lines[0][0]}:{letter(start+len(values)-1)}{row}')
                    break
        if best:
            result.append(best)
    return result


def repeats(blocks,src):
    out=[]
    for context,name,start,lines in blocks:
        for (a,t,u),(b,w,v) in zip(lines,lines[1:]):
            equal=[x is not None and x>0 and x==y for x,y in zip(u,v)]
            if all(equal):
                continue
            for same,indices in groupby(range(len(v)),key=equal.__getitem__):
                if not same:
                    continue
                ix=list(indices)
                if len(set(v[i] for i in ix))<2 or not any(abs(v[i]-round(v[i],2))>1e-9 for i in ix):
                    continue
                l,r=letter(start+ix[0]),letter(start+ix[-1])
                out.append(dict(**src,group=(context+' '+name).strip(),cells=f'{l}{a}:{r}{a} ↔ {l}{b}:{r}{b}',
                                times=[t,w],values=[v[i] for i in ix]))
                if len(out)>=10:
                    return out
    return out


def panel_p(panel,pages):
    """Only use a unique numeric annotation inside a labelled panel."""
    if len(panel)!=1 or not panel.isalpha():
        return
    labels=[]
    for page,_,caption,words in pages:
        for m in re.finditer(r'two-(?:tailed|sided) (Mann-Whitney|(?:unpaired |independent )?t) (?:U )?tests?\s*\(([a-z, -]+)\)',caption,re.I):
            arms=re.sub(r'([a-z])-([a-z])',lambda x:''.join(map(chr,range(ord(x[1]),ord(x[2])+1))),m[2].lower())
            if panel in arms:
                labels.append((page,'MW' if m[1].lower().startswith('mann') else 't'))
    if len(labels)!=1:
        return
    positions=[]
    for page,_,_,words in pages:
        anchors=[(x,y,v) for x,y,v in words if len(v)==1]
        for x,y,v in anchors:
            if v!=panel:
                continue
            right=min([a for a,b,_ in anchors if a>x+10 and abs(b-y)<15]+[x+155])
            bottom=min([b for a,b,_ in anchors if b>y+25 and a<right]+[y+140])
            positions.extend((page,z) for a,b,z in words if len(z)>1 and x<a<right and y-2<b<bottom)
    if len(positions)==1:
        return (*labels[0],*positions[0])


def compare_test(groups,info,src):
    caption,method,page,label=info
    a,b=[g[3] for g in groups]
    if len(set(a+b))!=len(a+b) or max(len(a),len(b))>30:
        return
    mw=float(mannwhitneyu(a,b,method='exact',alternative='two-sided').pvalue)
    pooled=float(ttest_ind(a,b,equal_var=True).pvalue)
    welch=float(ttest_ind(a,b,equal_var=False).pvalue)
    p=float(label)
    tolerance=.5*10**(2-len(label))
    if not all(num(x) for x in [mw,pooled,welch]) or not 0<p<1:
        return
    declared=mw if method=='MW' else pooled
    alternate=pooled if method=='MW' else mw
    if abs(declared-p)<=tolerance or abs(alternate-p)>tolerance or (method=='t' and abs(welch-p)<=tolerance):
        return
    return dict(**src,caption=caption,page=page,method=method,reported=label,mw=mw,pooled=pooled,welch=welch,
                cells='、'.join(f'{c}{i}:{c}{i+len(v)-1}' for _,c,i,v in groups),
                sizes=[len(a),len(b)],names=[g[0] for g in groups])


def score_check(sheets,formula):
    page,label,control=formula
    byname=defaultdict(list)
    for s in sheets:
        for context,group,col,lines in s['_blocks']:
            if context:
                byname[context.casefold()].append((s,group,col,lines[-1]))
    out=[]
    for s in sheets:
        for key,name,row,values in s['_small'][1]:
            blocks=byname[name.casefold()]
            if key!=label or len(blocks)!=2:
                continue
            blocks=sorted(blocks,key=lambda b:b[1].lower()!=control)
            a,b=blocks
            if a[0] is not b[0] or a[1].lower()!=control or b[1].lower()==control or a[3][:2]!=b[3][:2]:
                continue
            x,y=([v for v in z[3][2] if v is not None] for z in blocks)
            if len(x)<3 or len(y)!=len(values) or pstdev(x)<1e-10:
                continue
            def calc(sd):
                v=sorted((mean(x)-z)/sd for z in y)
                return mean(v),max(abs(i-j) for i,j in zip(v,sorted(values)))
            pop,ep=calc(pstdev(x))
            sample,es=calc(stdev(x))
            if min(ep,es)>1e-5 or max(ep,es)<1e-3:
                continue
            out.append(dict(name=name,score=s['sheet'],row=row,data=a[0]['sheet'],end=a[3][0],n=len(x),
                            sample=sample,pop=pop,error=min(ep,es),match='总体' if ep<es else '样本'))
    for i,a in enumerate(out):
        for b in out[i+1:]:
            if a['match']==b['match'] and (a['sample']-b['sample'])*(a['pop']-b['pop'])<0:
                return dict(page=page,control=control,matched=len(out),pair=[a,b])


def endpoints(blocks,groups,src,pages,limit):
    page,threshold,unit=limit
    panel=src['sheet'].strip()[-1].lower()
    pattern=r'(?:^|[.!?] )'+panel+r', (?:[\w.-]+ ){0,4}tumou?r (?:kinetics|growth|volume)\b|tumou?r (?:kinetics|growth|volume)(?: by calliper| via calliper)? \('+panel+r'\)'
    if not any(re.search(pattern,cap,re.I) for _,_,cap,_ in pages):
        return []
    units=set(u.lower() for _,t,_,_ in pages for u in re.findall(r'tumou?r volume\s*\((cm|mm)\s*[³3]\)',t,re.I))
    if units and units!={unit}:
        return []
    hits=[]
    def record(name,traces):
        cols=[]
        for c,trace in traces:
            if not trace:
                continue
            peak=max(trace,key=lambda x:x[2])
            if peak[2]<=threshold:
                continue
            i=next(i for i,z in enumerate(trace) if z[2]>threshold)
            cols.append((peak[2],c,peak[0],trace[i:i+4],i+1<len(trace)))
        if cols:
            value,c,row,seq,_=max(cols)
            hits.append(dict(**src,group=name,page=page,unit=unit+'³',threshold=threshold,conditional=not units,
                             cells=c+str(row),value=value,count=len(cols),total=len(traces),
                             later=sum(int(x[-1]) for x in cols),seq=seq))
    for context,name,start,lines in blocks:
        record((context+' '+name).strip(),[(letter(start+j),[(r,t,v[j]) for r,t,v in lines if v[j] is not None])
                                         for j in range(len(lines[0][2]))])
    # For non-time-series sheets require a volume axis specific to the panel.
    if not blocks and groups and units:
        if not any(re.search(r'tumou?r volume\s*\('+re.escape(panel)+r'\)',cap,re.I) for _,_,cap,_ in pages):
            return hits
        for name,c,i,values in groups:
            record(name,[(c,[(i+j,None,v)]) for j,v in enumerate(values)])
    return hits


def run(books,pdf=None):
    figures,limits,formulas=document(pdf)
    results=dict(precision=[],repeats=[],tests=[],scores=[],limits=[],panels=0,thresholds=len(limits))
    for b in books:
        pages=figures.get(figure_key(b['label']),[])
        for formula in formulas[:8]:
            hit=score_check(b['sheets'],formula)
            if hit:
                results['scores'].append(dict(**hit,book=b['label'],url=b['url']))
        for s in b['sheets']:
            src=source(b,s)
            blocks=s['_blocks']
            groups,_=s.pop('_small')
            if len(blocks)<=1500:
                results['precision'].extend(precision(blocks,src))
                results['repeats'].extend(repeats(blocks,src))
            key=figure_key(b['label'])
            if not key or not re.fullmatch(key[1]+'[a-z]',s['sheet'].strip(),re.I):
                continue
            if len(limits)==1:
                results['limits'].extend(endpoints(blocks,groups,src,pages,next(iter(limits))))
            info=panel_p(s['sheet'].strip()[-1].lower(),pages) if groups else None
            if info:
                results['panels']+=1
                hit=compare_test(groups,info,src)
                if hit:
                    results['tests'].append(hit)
    results['limits'].sort(key=lambda h:-h['value'])
    results['limited']=False
    for k in ['limits','repeats','precision','tests','scores']:
        results['limited'] |= len(results[k])>100
        results[k]=results[k][:100]
    return results
