"""Screen labelled repeated-measures blocks independently of paper identity."""
from collections import defaultdict
from itertools import groupby
import math
import re
from openpyxl.utils import get_column_letter as col

AXIS = re.compile(r'^(?:days?|weeks?|hours?|time|时刻|日期|时间|天数|周数)(?:$|[ (（/_-])', re.I)


def num(v):
    return type(v) in (int, float) and math.isfinite(v) and abs(v) < 1e50


def blocks(rows):
    """Preserve original coordinates. Never interpolate unmeasured days."""
    out = []
    for i, header in enumerate(rows):
        axes = [j for j, x in enumerate(header) if isinstance(x, str) and AXIS.match(x.strip())]
        for j, stop in zip(axes, axes[1:] + [len(header)]):
            days = []
            for k in range(i+1, len(rows)):
                t = rows[k][j]
                if not num(t) or (days and t <= rows[days[-1]][j]):
                    break
                days.append(k)
            if len(days) < 2:
                continue
            context = next((x.strip()[:70] for x in rows[i-1][:j+2]
                            if isinstance(x,str) and x.strip()), '') if i else ''
            for label, ids in groupby(range(j+1,stop), key=lambda z:str(header[z] or '').strip()):
                columns = list(ids)
                if not label or len(columns)<2 or not isinstance(header[columns[0]],str):
                    continue
                lines = []
                for k in days:
                    values = [rows[k][z] if num(rows[k][z]) else None for z in columns]
                    if any(v is not None for v in values):
                        lines.append((k+1,rows[k][j],values))
                if len(lines)>=2:
                    out.append((context,label[:100],columns[0]+1,lines))
    return out


def scaled(lines, start):
    complete = [r for r in lines if all(v is not None and v>1e-30 for v in r[2])]
    if not 5<=len(complete)<=100 or len(complete)!=len(lines):
        return
    base = complete[0][2]
    if not 4<=len(base)<=40 or len(set(base))<4 or max(base)/min(base)<1.1:
        return
    steps = []
    for (_,t,a),(row,u,b) in zip(complete,complete[1:]):
        ratios = [y/x for x,y in zip(a,b)]
        mean = sum(ratios)/len(ratios)
        spread = (max(ratios)-min(ratios))/mean
        if spread>.015:
            return
        steps.append(dict(t=t,u=u,row=row,mean=mean,spread=spread))
    if sum(abs(s['mean']-1)>.05 for s in steps)<3:
        return
    return dict(cells=f'{col(start)}{complete[0][0]}:{col(start+len(base)-1)}{complete[-1][0]}',
                count=len(base),steps=steps,spread=max(s['spread'] for s in steps))


def review(books):
    index = defaultdict(list)
    same, growth = [], []
    tested = total = windows = 0
    limited = False
    for b in books:
        for s in b['sheets']:
            for context,name,start,lines in s.pop('_blocks',[]):
                total += 1
                source = dict(sheet=s['sheet'],book=b['label'],url=b['url'],group=name,context=context)
                if len(lines)>=5 and len(lines[0][2])>=4:
                    tested += 1
                    hit = scaled(lines,start)
                    if hit:
                        growth.append(dict(**source,**hit))
                for vertical in (False,True):
                    runs = zip(*(line[2] for line in lines)) if vertical else (line[2] for line in lines)
                    for n,run in enumerate(runs):
                        if windows>=30000:
                            limited=True
                            break
                        for k in range(len(run)-3):
                            if windows>=30000:
                                limited=True
                                break
                            seq=tuple(run[k:k+4])
                            if None in seq or len(set(seq))<4 or sum(abs(x-round(x,4))>1e-10 for x in seq)<3:
                                continue
                            windows+=1
                            first=start+(n if vertical else k)
                            row=lines[k if vertical else n][0]
                            end=lines[k+3][0] if vertical else row
                            record=(source,run,k,first,row,lines if vertical else None)
                            for prev,other,pos,c,r,dates in index[seq]:
                                if prev['group'].casefold()==name.casefold() or bool(dates)!=vertical:
                                    continue
                                if pos and k and other[pos-1] is not None and other[pos-1]==run[k-1]:
                                    continue
                                length=4
                                while (length<64 and k+length<len(run) and pos+length<len(other)
                                       and run[k+length] is not None and run[k+length]==other[pos+length]):
                                    length+=1
                                def ref(obj,x,y,axis,offset):
                                    cells=(f'{col(x)}{y}:{col(x)}{axis[offset+length-1][0]}' if axis else
                                           f'{col(x)}{y}:{col(x+length-1)}{y}')
                                    return dict(**obj,cells=cells)
                                if len(same)<60:
                                    same.append(dict(left=ref(prev,c,r,dates,pos),right=ref(source,first,row,lines if vertical else None,k),
                                                     values=list(run[k:k+length]),direction='纵向' if vertical else '横向'))
                                else:
                                    limited=True
                            if len(index[seq])<8:
                                index[seq].append(record)
                            else:
                                limited=True
    return dict(blocks=total,windows=windows,candidates=tested,limited=limited or len(growth)>30,
                matches=same,growth=sorted(growth,key=lambda x:x['spread'])[:30])
