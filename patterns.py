"""Descriptive screens on reported values, never reconstructed trial-level observations."""
from collections import defaultdict
import re
import numpy as np
from audit import series


def vector_bars(page):
    """Only handle a zero baseline and three or more aligned numeric ticks."""
    words=page.get_text('words')
    ticks=[]
    for x,y,r,b,t,*_ in words:
        if re.fullmatch(r'(?:\d{1,7}(?:\.\d{1,8})?|\.\d{1,8})',t):
            ticks.append((x,r,(y+b)/2,float(t)))
    if not ticks or len(ticks)>500:return []
    groups=defaultdict(list)
    for path in page.get_drawings():
        fill=path.get('fill')
        if not fill or min(fill)>.93:continue
        for item in path['items']:
            if item[0]!='re':continue
            rect=item[1]
            if 2<=rect.width<=90 and rect.height>=4:
                groups[round(rect.y1),round(rect.width,1)].append(rect)
    results=[]
    for (base,width),bars in groups.items():
        if not 5<=len(bars)<=80:continue
        bars.sort(key=lambda r:r.x0)
        dx=np.diff([r.x0 for r in bars])
        if dx.min()<width*.95 or dx.max()>1.6*dx.min():continue
        height=max(r.height for r in bars)
        if height<24:continue
        for start,x,y,zero in ticks:
            if zero or abs(y-base)>3 or not 0<bars[0].x0-x<55:continue
            axis=[(y-b,v) for l,r,b,v in ticks if r<bars[0].x0 and min(abs(r-x),abs(l-start))<3 and 3<y-b<height*2.2 and v>0]
            if len(axis)<2 or len(set(v for _,v in axis))<2:continue
            scale=float(np.median([v/d for d,v in axis]))
            if max(abs(v/scale-d) for d,v in axis)>2 or max(d for d,v in axis)<.65*height:continue
            results.append(dict(title='第 %d 页 · 矢量柱图 %d'%(page.number+1,len(results)+1),
                                page=page.number+1,step=scale,labels=[str(i+1) for i in range(len(bars))],
                                values=[float(format(r.height*scale,".6g")) for r in bars],unit='原轴单位'))
            break
    return results


def table_patterns(rows,header,stats):
    checks=series(rows,header,[],False)
    found=[]
    for c in checks['profiles']:
        if c.get('adjusted',1)<.05:
            found.append(dict(kind='排列规律异常',col=c['label'],rows=[],
                              detail=f"中位数两侧共 {c['runs']} 段，游程检验校正 P = {c['adjusted']:.3g}。",
                              why='按数值排序、时间趋势或重复测量也会导致偏离随机排列。'))
    return dict(columns=sum(c['valid']>0 for c in stats),values=sum(c['valid'] for c in stats),
                longest=max((c['valid'] for c in stats),default=0),
                runs=sum(c.get('adjusted') is not None for c in checks['profiles'])),found


def chart_patterns(chart,vectors):
    groups=[]
    if chart:
        for c in chart['plots']:
            step=(c['high']-c['low'])/(c['box'][3]-c['box'][1])
            groups.append(dict(title=c['title'],page=chart['page'],step=step,unit=c['unit'],
                               labels=[p['label'] for p in c['points']],
                               values=[c['low']+step*(c['box'][3]-p['y']) for p in c['points']]))
    groups.extend(vectors)
    findings=[]
    for g in groups:
        x=np.array(g['values'])
        g['minimum']=float(x.min())
        g['maximum']=float(x.max())
        g['median']=float(np.median(x))
        # Compare positions, not sample distributions. Tolerance is one pixel/point.
        if len(x)>=6 and np.ptp(x)>=10*g['step']:
            if np.max(np.abs(x-np.linspace(x[0],x[-1],len(x))))<=g['step']:
                findings.append(dict(kind='柱高近似等差',col=g['title'],detail='各柱与首尾连线相差不超过一个读数单位。',
                                     why='可能是等间隔设定、模拟数据或绘图取整。'))
        if len(x)>=8:
            for start in range(4,len(x)-3):
                a=x[start:start+4]
                if np.ptp(a)<10*g['step'] or len(np.unique(a))<4:continue
                if any(np.max(np.abs(a-x[j:j+4]))<=g['step'] for j in range(start-3)):
                    findings.append(dict(kind='相似柱高片段',col=g['title'],detail=f'从第 {start+1} 柱开始的 4 个读数与此前一段近似重复。',
                                         why='图形分辨率和重复对照也可能产生相似片段。'))
                    break
    comparison=None
    if chart and len(groups)>=2:
        a,b=groups[:2]
        x,y=np.array(a['values']),np.array(b['values'])
        if a['labels']==b['labels'] and len(x)>=6 and np.ptp(x)>10*a['step'] and np.ptp(y)>10*b['step']:
            slope,offset=np.polyfit(x,y,1)
            error=float(np.max(np.abs(y-(slope*x+offset))))
            limit=float(abs(slope)*a['step']+b['step'])
            comparison=dict(error=error,limit=limit,r=float(np.corrcoef(x,y)[0,1]),matched=error<=limit)
            if error<=limit:
                findings.append(dict(kind='两组柱高近似线性变换',col=a['title']+' / '+b['title'],
                                     detail='逐项拟合的最大偏差在两组各一像素的合计误差内。',
                                     why='归一化、共用基准或单位换算也可能产生这种关系。'))
    return dict(groups=groups,findings=findings,comparison=comparison)

