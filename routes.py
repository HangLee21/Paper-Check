import base64
import hashlib
import json
from flask import Blueprint,request
from sources import fetch,extract
from advanced import screen
import tracecheck
from numeric import read_table,analyze
from audit import grim,recompute,scan,series,interval
from semantic import caption,context,ROOT,retrieve
from flask import send_file
import cv2
import numpy as np
from digitize import bars
from review import inspect_paper
from workspace_checks import progress,state,replicate_checks,plot_values
import re
from publisher import discover_article,acquire_sources

tools=Blueprint('tools',__name__)


@tools.post('/digitize')
def read_chart():
    try:
        img=cv2.imdecode(np.frombuffer(request.files['file'].read(),np.uint8),cv2.IMREAD_GRAYSCALE)
        if img is None:
            raise ValueError('无法读取图片。')
        return dict(points=bars(img,json.loads(request.form['box'])))
    except (ValueError,cv2.error,TypeError):
        return dict(error='请检查选区，图表区域至少需要 36 × 24 像素。'),400

def additional_cases():
    return {p.name:p for p in (ROOT/'case').iterdir()
            if p.is_file() and not p.is_symlink() and p.suffix.lower()=='.pdf'
            and p.name.lower() not in {'course.pdf','ioannidis.pdf','nihms631122.pdf'}}


@tools.get('/case/library')
def library():
    import fitz
    papers=[]
    for name,path in sorted(additional_cases().items()):
        try:
            with fitz.open(path) as doc:
                if doc.needs_pass:continue
                papers.append(dict(name=name,title=(doc.metadata.get('title') or name)[:200],pages=len(doc)))
        except (RuntimeError,ValueError):
            continue
    return dict(papers=papers, melo=(ROOT/'case/nihms631122.pdf').is_file())


@tools.get('/case/library/<name>')
def library_file(name):
    path=additional_cases().get(name)
    if not path:return dict(error='文件不存在'),404
    return send_file(path)


@tools.get('/case')
def case():
    return send_file(ROOT/'case/ioannidis.pdf')


@tools.get('/case/melo')
def melo_pdf():
    path=ROOT/'case/nihms631122.pdf'
    if not path.is_file():
        return dict(error='请上传作者稿 PDF，或打开课堂演示。'),404
    return send_file(path)


@tools.route('/progress/<job>',methods=['GET','DELETE'])
def job_state(job):
    return state(job)

@tools.get('/reference/melo')
def course_references():
    path=ROOT/'case/concerns.json'
    if not path.is_file():
        return dict(error='本机没有课程对照资料。'),404
    return dict(items=json.loads(path.read_text(encoding='utf-8-sig')))

@tools.post('/review')
def review():
    try:
        if request.form.get('source')=='melo':
            path=ROOT/'case/paper.xml'
            if path.exists():
                data=path.read_bytes()
            else:
                data=fetch('https://pmc-oa-opendata.s3.amazonaws.com/PMC4254633.1/PMC4254633.1.xml',manuscript=True)[0]
                if hashlib.sha256(data).hexdigest()!='5994ab48430cf219bfb2f7b63979403bdb0c302acd1492b3ae1b141467275421':
                    raise ValueError('作者稿版本已变化，请直接导入原文 PDF。')
                path.write_bytes(data)
            return inspect_paper(data,xml=True)
        job=request.form.get('job','')
        if job and not re.fullmatch('[a-f0-9]{32}',job):raise ValueError('任务编号无效')
        data=request.files['file'].read()
        doc=inspect_paper(data,job=job)
        doc['courseAvailable']=(ROOT/'case/concerns.json').is_file()
        progress(job,'查找公开数据与期刊作图表')
        doc['accessions']=discover(doc['texts'])
        article=discover_article(doc['texts'][0]) if doc['texts'] else None
        if article:
            try:doc['publisher']=acquire_sources(article,request.form.get('online')=='1',pdf=data)
            except Exception:doc['publisher']=dict(article=article,books=[],other=[],errors=['期刊附表暂时无法读取，请检查网络或单独上传。'])
        return doc
    except ValueError as exc:
        return dict(error=str(exc)),400
    except Exception:
        return dict(error='原文读取失败。请检查网络、PDF 完整性与加密状态。'),400

@tools.get('/caption')
def example_caption():
    return dict(text=caption(),original=(ROOT/'case/paper.xml').exists())

@tools.post('/audit')
def audit():
    try:
        params=json.loads(request.form['params'])
        job=params.pop('job')
        if job=='search':
            pages=params['pages']
            if not isinstance(pages,list) or len(pages)>60 or not all(isinstance(s,str) and len(s)<=18000 for s in pages):
                raise ValueError('超出页面范围。')
            return retrieve(tuple(pages),params.get('query','').strip()[:300])
        if job=='scan':
            return dict(hits=scan(params['text'][:250000]))
        if job=='context':
            return context(params['text'][:60000],params.get('query',''))
        return {'grim':grim,'test':recompute,'interval':interval}[job](**params)
    except (KeyError,TypeError,ValueError,OverflowError) as e:
        return dict(error=str(e) or '请核对输入参数。'),400
    except ImportError:
        return dict(error='缺少本地模型运行库，请按 requirements.txt 安装。'),400


@tools.post('/fetch')
def remote():
    try:
        body,name,url=fetch(request.form['url'])
        return dict(name=name,src='data:application/octet-stream;base64,'+base64.b64encode(body).decode())
    except ValueError as e:
        return dict(error=str(e)),400
    except Exception:
        return dict(error='无法下载链接，请检查网络或手动上传公开文件。'),400


@tools.post('/extract')
def pdf():
    try:
        return extract(request.files['file'].read())
    except Exception:
        return dict(error='无法自动提取，请确认文件未加密，或使用图像区的单页导入。'),400


@tools.post('/stats')
def stats():
    f=request.files['file']
    data=f.read()
    try:
        rows,sheets=read_table(data,f.filename,int(request.form.get('sheet',0)))
        header=int(request.form.get('header',1))
        if len(sheets)>1 and len(rows)<=header:
            return dict(sheets=sheets,empty=True)
        exclude=json.loads(request.form.get('exclude','[]'))
        result=analyze(rows,header,exclude,request.form.get('digits')=='true')
        result['advanced']=screen(rows,result['groups'],header,exclude)
        trace=tracecheck.scan(rows,header,exclude)
        current=dict(sheet=sheets[int(request.form.get('sheet',0))],book=f.filename,windows=trace['windows'])
        parts=[]
        if request.form.get('attached')=='1':
            parts=tracecheck.prior(request.form.get('prior','[]'))
        elif len(sheets)>1 and not exclude and header==1:
            from openpyxl import load_workbook
            import io
            book=load_workbook(io.BytesIO(data),read_only=True,data_only=True,keep_links=False)
            try:
                for s in book.worksheets[:12]:
                    if s.title==current['sheet'] or not s.max_column or s.max_column>96:continue
                    block=list(s.iter_rows(max_row=min(s.max_row or 0,1025),values_only=True))
                    parts.append(dict(sheet=s.title,book=f.filename,windows=tracecheck.scan(block,only_windows=True)['windows']))
            finally:book.close()
        trace['links']=tracecheck.compare(parts+[current],last_only=True) if parts else []
        if request.form.get('attached')!='1':trace.pop('windows')
        result['trace']=trace
        result['series']=series(rows,header,exclude,request.form.get('independent')=='true')
        if request.form.get('attached')=='1':result['points']=plot_values(rows,header)
        result['replicates']=replicate_checks(rows,header,exclude)
        return dict(**result,sheets=sheets,sha=hashlib.sha256(data).hexdigest(),head=rows[:5])
    except (UnicodeError,json.JSONDecodeError):
        return dict(error='请核对编码与格式。支持 UTF-8、GB18030 和 JSON 对象数组。'),400
    except ValueError as exc:
        return dict(error=str(exc)),400
    except Exception:
        return dict(error='无法读取数据，请检查文件格式、工作表与表头。'),400


from geo import acquire,discover,analyze_matrix,BUNDLE
from crossdoc import compare_docs

@tools.post('/linked/geo')
def geo_request():
    if 'matrix' in request.files:
        f=request.files['matrix']
        try:return dict(matrices=[analyze_matrix(f.read(),f.filename)],errors=[])
        except Exception as e:return dict(matrices=[],errors=[str(e)[:160] if isinstance(e,ValueError) else '无法解析 GEO 矩阵。'])
    return acquire(request.form.get('id',''),request.form.get('online')=='1')

@tools.get('/linked/example')
def linked_example():
    return send_file(BUNDLE/'WO2015085096A1.pdf')

@tools.post('/linked/compare')
def linked_compare():
    try:
        return compare_docs(request.files['paper'].read(),request.files['other'].read())
    except Exception as exc:
        return dict(error=str(exc) if isinstance(exc,ValueError) else '无法比对，请检查 PDF 文件。'),400

