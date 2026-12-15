import base64
import ipaddress
import socket
import time
from html.parser import HTMLParser
from urllib.parse import urlsplit, urljoin, unquote
from pathlib import PurePosixPath
import ssl
from urllib.request import getproxies
import urllib3
import fitz


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.pdf=None

    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='meta' and (a.get('name') or '').lower()=='citation_pdf_url':
            self.pdf=a.get('content')
        if tag=='link' and a.get('type')=='application/pdf' and not self.pdf:
            self.pdf=a.get('href')


def resolve(url):
    u=urlsplit(url)
    if u.scheme not in ('https','http') or not u.hostname or u.username is not None or u.port not in (None,80,443):
        raise ValueError('仅支持公开的 HTTP(S) 链接。')
    host=u.hostname.encode('idna').decode()
    if '%' in host or '\\' in host or ':' in host:
        raise ValueError('请使用公开域名。')
    port=u.port or (443 if u.scheme=='https' else 80)
    addresses=[ipaddress.ip_address(r[4][0]) for r in socket.getaddrinfo(host,port,type=socket.SOCK_STREAM)]
    if not addresses or any(not a.is_global or a.is_multicast or a.is_reserved or getattr(a,'ipv4_mapped',None) for a in addresses):
        raise ValueError('请使用公网地址，内网或本机文件请直接上传。')
    ip=next((a for a in addresses if a.version==4),addresses[0])
    return u,host,port,str(ip)


def fetch(url, *, manuscript=False):
    url=url.strip()
    if url.startswith('10.'):
        url='https://doi.org/'+url
    deadline=time.monotonic()+35
    for _ in range(7):
        u,host,port,ip=resolve(url)
        proxy=getproxies().get(u.scheme)
        if proxy:
            pool=urllib3.ProxyManager(proxy,ssl_context=ssl.create_default_context())
        elif u.scheme=='https':
            pool=urllib3.HTTPSConnectionPool(ip,port,server_hostname=host,assert_hostname=host,ssl_context=ssl.create_default_context())
        else:
            pool=urllib3.HTTPConnectionPool(ip,port)
        with pool:
            resp=pool.urlopen('GET',url if proxy else u._replace(scheme='',netloc='',fragment='').geturl() or '/',
                headers={'Host':host,'User-Agent':'PaperCheck/0.2','Accept-Encoding':'identity'},
                timeout=urllib3.Timeout(connect=6,read=10),redirect=False,retries=False,preload_content=False)
            try:
                if resp.status in (301,302,303,307,308):
                    url=urljoin(url,resp.headers['Location'])
                    continue
                if resp.status!=200:
                    raise ValueError(f'网站返回 HTTP {resp.status}。请下载后手动上传。')
                body=bytearray()
                for chunk in resp.stream(65536,decode_content=False):
                    body.extend(chunk)
                    if len(body)>47*1024*1024 or time.monotonic()>deadline:
                        raise ValueError('远程文件超过 47 MB 或读取超时，请改为手动上传。')
                if manuscript and body.lstrip().startswith((b'<!DOCTYPE article',b'<?xml')):
                    return bytes(body),'paper.xml',url
                if 'text/html' in resp.headers.get('Content-Type','').lower() or body.lstrip().startswith(b'<'):
                    parser=Links()
                    parser.feed(body.decode('utf-8','ignore'))
                    if not parser.pdf:
                        raise ValueError('网页未声明公开 PDF，可能需要登录。请粘贴文件直链或直接上传。')
                    url=urljoin(url,parser.pdf)
                    continue
                name=PurePosixPath(unquote(u.path)).name or 'download'
                return bytes(body),name,url
            finally:
                resp.close()
    raise ValueError('链接跳转次数过多，请改用文件直链。')


def thumb(page,rect,width):
    factor=min(width/rect.width,280/rect.height)
    pix=page.get_pixmap(matrix=fitz.Matrix(factor,factor),clip=rect,colorspace=fitz.csRGB)
    return 'data:image/jpeg;base64,'+base64.b64encode(pix.tobytes('jpeg')).decode()


def extract(data):
    figures,tables,pages,warnings,texts=[],[],[],[],[]
    with fitz.open(stream=data,filetype='pdf') as doc:
        if doc.needs_pass:
            raise ValueError('请上传解密后的 PDF。')
        total=len(doc)
        for i in range(min(total,60)):
            page=doc[i]
            texts.append(page.get_text()[:18000])
            pages.append(dict(page=i+1,src=thumb(page,page.rect,130)))
            # Multiple layers can produce the same rendered page crop.
            seen_regions=set()
            for info in page.get_image_info(hashes=True,xrefs=True):
                rect=(fitz.Rect(info['bbox'])*page.rotation_matrix)&page.rect
                if min(rect.width,rect.height)<12 or rect.get_area()<900 or len(figures)>=100:
                    continue
                region=tuple(rect)
                if region in seen_regions:continue
                seen_regions.add(region)
                figures.append(dict(page=i+1,xref=info.get('xref'),box=[rect.x0/page.rect.width,rect.y0/page.rect.height,
                    rect.width/page.rect.width,rect.height/page.rect.height],digest=info['digest'].hex(),
                    src=thumb(page,rect,300)))
            try:
                if len(tables)>=40 or len(page.get_drawings())>4000:
                    warnings.append(i+1)
                    continue
                for tab in page.find_tables().tables:
                    if tab.row_count<2 or tab.col_count<2 or tab.row_count*tab.col_count>5000:
                        continue
                    grid=tab.extract()
                    if len(tables)<40:
                        tables.append(dict(page=i+1,rows=grid))
            except Exception:
                warnings.append(i+1)
        return dict(pages=pages,figures=figures,tables=tables,total=total,warnings=warnings,texts=texts)


