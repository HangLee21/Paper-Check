"""Run the statistical modules offline against the bundled cases, export evidence."""
from pathlib import Path
import json
import numpy as np
from advanced import compare_variances,SEED
from geo import acquire
from publisher import acquire_sources

def run():
    source=acquire_sources('s41586-026-11259-z',False)
    geo=acquire('GSE60716',False)
    if source['errors'] or geo['errors']:raise RuntimeError(source['errors']+geo['errors'])
    tables=[dict(sheet=s['sheet'],url=b['url'],sha=b['sha'],advanced=s['advanced'],trace=s['trace'],
                 groups=s['groups'],tests=s['tests']) for b in source['books'] for s in b['sheets']]
    mats=[{k:m[k] for k in ('name','sha','platform','simulation','groups','neighbors','samples','flags','used')} for m in geo['matrices']]
    rng=np.random.default_rng(17094)
    # Independent synthetic controls, separate from both papers.
    trials=200
    counts=dict(equalPopulation=0,equalSample=0,unequalPopulation=0)
    for _ in range(trials):
        xs=rng.normal(size=(4,24))
        for label,values in [('equalPopulation',xs),('equalSample',xs/xs.std(axis=1,keepdims=True)),
                             ('unequalPopulation',xs*np.array([1,1,1,3])[:,None])]:
            counts[label]+=int(compare_variances(values,'control')['p']<.05)
    return dict(seed=SEED,synthetic=dict(seed=17094,trials=trials,flags=counts),
                nature=dict(traceLinks=source['traceLinks'],traceWindows=source['traceWindows'],workbooks=len(source['books']),sheets=tables,window=source['window']),cancer=mats)

if __name__=='__main__':
    report=run()
    print(report['synthetic'])
    target=Path(__file__).parent/'evaluation'/'advanced-cases.json'
    target.write_text(json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False),encoding='utf8')
