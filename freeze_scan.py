"""Save an unlabelled scan before opening any course references."""
import hashlib
import json
from pathlib import Path
import argparse
from crossdoc import compare_docs
from review import inspect_paper

def strip(hit):
    return {k:v for k,v in hit.items() if k not in ('preview','views','context')}

def freeze(main,other):
    data=main.read_bytes()
    bands=inspect_paper(data)['report']['images']['bands']
    result=compare_docs(data,other.read_bytes())
    for k in ('hits','extended'):
        result[k]=[strip(h) for h in result[k]]
    return dict(sha=hashlib.sha256(data).hexdigest(),bands=[strip(h) for h in bands['hits']],cross=[result])

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ['main','other','output']:parser.add_argument(name,type=Path)
    args=parser.parse_args()
    blob=json.dumps(freeze(args.main,args.other),ensure_ascii=False,indent=2).encode()
    with args.output.open('xb') as f:f.write(blob)
    print(hashlib.sha256(blob).hexdigest())
