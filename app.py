import base64
import hashlib
import sys
import webbrowser
from threading import Lock, Timer
from werkzeug.serving import make_server
import fitz
import cv2 as cv
import numpy as np
from flask import Flask, request, abort
from engine import demo, compare

from routes import tools
app = Flask(__name__)
app.register_blueprint(tools)
app.config['MAX_CONTENT_LENGTH'] = 48*1024*1024


def png(im):
    data=cv.imencode('.png',im)[1]
    return 'data:image/png;base64,'+base64.b64encode(data).decode()


@app.before_request
def local():
    if request.host.split(':')[0] not in ('localhost','127.0.0.1'):
        abort(403)
    if request.method=='POST' and request.headers.get('X-PaperCheck')!='1':
        abort(403)


@app.get('/')
def index():
    return app.send_static_file('index.html')


@app.get('/demo')
def example():
    images,boxes=demo()
    return dict(images=list(map(png,images)),boxes=boxes)


@app.post('/render')
def render():
    data=request.files['file'].read()
    page=int(request.form['page'])
    try:
        with fitz.open(stream=data) as doc:
            if doc.needs_pass or not 1<=page<=len(doc) or not (doc.is_pdf or data.startswith((b"\x89PNG",b"\xff\xd8"))):
                raise ValueError
            p=doc[page-1]
            factor=min(200/72 if doc.is_pdf else fitz.Pixmap(data).width/p.rect.width,
                       2400/max(p.rect.width,p.rect.height))
            pix=p.get_pixmap(matrix=fitz.Matrix(factor,factor),colorspace=fitz.csRGB,alpha=False)
            return dict(src='data:image/png;base64,'+base64.b64encode(pix.tobytes()).decode(),
                        pages=len(doc),sha=hashlib.sha256(data).hexdigest(),factor=factor)
    except Exception:
        return dict(error='无法读取文件，请检查页码，或换用未加密的 PDF、PNG、JPEG。'),400


@app.post('/compare')
def match():
    try:
        raw=[request.files[k].read() for k in 'AB']
        images=[cv.imdecode(np.frombuffer(r,np.uint8),cv.IMREAD_GRAYSCALE) for r in raw]
        boxes=[list(map(int,request.form[k].split(','))) for k in ('boxA','boxB')]
        result,a,b=compare(images,boxes,raw[0]==raw[1] or request.form.get('same')=='true')
        return dict(metrics=result,aligned=png(a),target=png(b),diff=png(cv.absdiff(a,b)))
    except ValueError as e:
        return dict(error=str(e)),400


analysis_lock = Lock()

def serve(environ, start_response):
    # Serialize PDF and model work while keeping the UI and static files available.
    if environ.get('REQUEST_METHOD') == 'POST':
        with analysis_lock:
            return app(environ, start_response)
    return app(environ, start_response)

if __name__=='__main__':
    server = make_server('127.0.0.1', 5178, serve, threaded=True)
    if '--open' in sys.argv:
        Timer(0.2,webbrowser.open,args=['http://127.0.0.1:5178']).start()
    server.serve_forever()


