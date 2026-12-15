"""Local passage retrieval. No remote inference or generative claims."""
from functools import lru_cache
from pathlib import Path
import xml.etree.ElementTree as ET
import re
import numpy as np

ROOT=Path(__file__).resolve().parent


@lru_cache(maxsize=1)
def encoder():
    from tokenizers import Tokenizer
    import onnxruntime as ort
    tok=Tokenizer.from_file(str(ROOT/'models/tokenizer.json'))
    tok.enable_truncation(max_length=192)
    tok.enable_padding()
    opts=ort.SessionOptions()
    opts.intra_op_num_threads=3
    model=ort.InferenceSession(str(ROOT/'models/encoder.onnx'),opts,providers=['CPUExecutionProvider'])
    return tok,model


def embedding(texts):
    tok,model=encoder()
    rows=[]
    for i in range(0,len(texts),12):
        batch=tok.encode_batch(texts[i:i+12])
        fields={'input_ids':'ids','attention_mask':'attention_mask','token_type_ids':'type_ids'}
        inputs={k:np.array([getattr(t,v) for t in batch],dtype=np.int64) for k,v in fields.items()}
        hidden=model.run(None,inputs)[0]
        pooled=(hidden*inputs['attention_mask'][:,:,None]).sum(1)
        rows.extend(pooled/np.maximum(np.linalg.norm(pooled,axis=1,keepdims=True),1e-9))
    return np.array(rows)


def caption():
    path=ROOT/'case/paper.xml'
    if not path.exists():
        return 'Figure 3A summarizes Dicer signals in exosomes from six cell lines, including MCF7 and 4T1 cells. The controls compare proteinase K treatment alone with treatment after Triton exposure. TSG101 and CD9 appear in separate rows. The ratio of Dicer to CD9 band intensity is the reported measurement.'
    f=ET.parse(path).find('.//fig[@id="F3"]')
    return 'Figure 3A. '+''.join(f.itertext()).split('(A)')[1].split('(B)')[0].strip()


QUESTIONS={
'样本与分组':'Which cell lines, subjects, samples, replicates and experimental groups were studied?',
'处理条件':'Which treatments, dose, concentration or time points were used in the experiment?',
'对照与归一化':'What loading controls, normalization, ratios, reference controls or shared control samples are described?',
'图像复用说明':'The same image, blot, gel, or common loading control was reused, shared or reprinted across different panels.'}


def context(text,query=''):
    if not text.strip():raise ValueError('请先提供图注或实验段落。')
    passages=[s.strip()[:650] for s in re.split(r'(?<=[.!?。；])\s+|\n+',text) if len(s.strip())>=14][:90]
    if not passages:raise ValueError('文本过短，无法检索。')
    q=dict(QUESTIONS)
    if query.strip():q['自定义问题']=query.strip()[:300]
    vectors=embedding(list(q.values())+passages)
    scores=vectors[:len(q)]@vectors[len(q):].T
    results=[]
    anchors={'样本与分组':r'\bcells?\b|\bpatients?\b|\bsubjects?\b|\bgroup[s]?\b',
             '处理条件':r'treat|dose|\bmin\b|hours?|concentration',
             '对照与归一化':r'control|normaliz|ratio of',
             '图像复用说明':r'\breus|\bshare[ds]?\b|\bsame\b|reprint|common control|duplicat'}
    for label,row in zip(q,scores):
        ids=[i for i,s in enumerate(passages) if re.search(anchors.get(label,'.'),s,re.I)]
        best=max(ids,key=lambda i:row[i]) if ids else int(np.argmax(row))
        absent=not ids and (label=='图像复用说明' or row[best]<.3)
        results.append(dict(label=label,score=float(row[best]),passage='' if absent else passages[best]))
    return dict(results=results,total=len(passages))



# Scan every extracted page, then rank a bounded shortlist per topic locally.
TOPICS={
 '样本与分组': (QUESTIONS['样本与分组'],r'\bn\s*=|sample size|patients?|replicates?|subjects?|participants?|sample[s]?\b|样本|分组'),
 '对照与归一化': (QUESTIONS['对照与归一化'],r'\bcontrols?\b|normaliz|normalized|ratio of|对照|归一化'),
 '统计方法': ('Statistical tests, p values, significance, analysis of variance and standard errors',r'statistic|t.test|anova|standard (?:error|deviation)|\bp\s*[=<>]|统计|显著'),
 '数据可用性': ('Raw data sharing and source data availability or deposition',r'accession|data availab|data sharing|deposited|source data|raw data|数据共享|原始数据'),
 '图像复用说明': (QUESTIONS['图像复用说明'],r'reus|shared control|same (?:image|blot|gel)|reprint|duplicat|复用|重复使用')
}

@lru_cache(maxsize=6)
def retrieve(pages,query=''):
    chunks=[]
    for i,s in enumerate(pages):
        for sentence in re.split(r'(?<=[.!?。；])\s+|(?<=。)',' '.join(s.split())):
            for j in range(0,len(sentence),420):
                chunk=sentence[j:j+480].strip()
                if len(chunk)>=4:chunks.append((i,chunk))
    topics=TOPICS.copy()
    if query:
        keys=re.findall(r'[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*|[\u4e00-\u9fff]+',query)
        words=[re.escape(w) for w in keys if w.lower() not in 'what is are how which were the was in to of and for did used'.split()]
        hint=next((v for k,v in TOPICS.items() if any(x in query for x in re.split('与|可用性',k) if x)),None)
        if hint:words.append(hint[1])
        topics={'检索结果':(query+(' '+hint[0] if hint else ''),'|'.join(words) or re.escape(query))}
    pending=[]
    for title,(question,pattern) in topics.items():
        rx=re.compile(pattern,re.I)
        bypage={}
        for i,s in chunks:
            hits=len(set(m.lower() for m in rx.findall(s)))
            if hits or query:bypage.setdefault(i,[]).append((hits,i,s))
        # Guarantee representation of later pages even when earlier ones are dense.
        rows=[row for group in bypage.values() for row in sorted(group,key=lambda x:-x[0])[:(4 if query else 2)]]
        if rows:pending.append((title,question,rows))
    strings=list(dict.fromkeys(x for _,q,rows in pending for x in [q]+[s for _,_,s in rows]))
    vectors={}
    if strings:
        try:vectors=dict(zip(strings,embedding(strings)))
        except Exception:pass
    results=[]
    for title,q,rows in pending:
        ranked=[]
        for hits,i,s in rows:
            score=float(vectors[q]@vectors[s]) if vectors else 0
            if not hits and score<.37:continue
            rank=score+(.35 if hits else 0)+.08*min(hits,4)
            ranked.append((rank,i,s,score))
        used=set()
        for rank,i,s,score in sorted(ranked,reverse=True):
            if i in used:continue
            used.add(i)
            results.append(dict(label=title,page=i+1,at=f'第 {i+1} 页',passage=s,score=round(score,3)))
            if len(used)>=(12 if query else 3):break
    return dict(results=results,total=len(chunks),semantic=bool(vectors),pages=len(pages))

