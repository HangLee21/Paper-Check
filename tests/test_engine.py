import unittest
import io
import numpy as np
import cv2 as cv
import fitz
from engine import compare,demo
from app import app


class Tests(unittest.TestCase):
    def test_known(self):
        r,a,b=compare(*demo())
        self.assertEqual(r['hit'],[202,118,320,100])
        self.assertEqual(r['direction'],'水平翻转')
        self.assertTrue(np.array_equal(a,b))

    def test_transforms(self):
        images,boxes=demo()
        a=images[0][24:124,80:400]
        for code,name in [(0,'垂直翻转'),(-1,'旋转 180°'),(1,'水平翻转')]:
            for scale in (.9,1.,1.1):
                b=images[1].copy()
                patch=cv.resize(cv.flip(a,code),None,fx=scale,fy=scale)
                h,w=patch.shape
                b[100:100+h,130:130+w]=patch
                r,_,_=compare([b,images[0]],boxes[::-1])
                self.assertEqual((r['direction'],r['scale'],r['hit']),(name,scale,[130,100,w,h]))

    def test_overlap(self):
        with self.assertRaisesRegex(ValueError,'相交'):
            compare(*demo(),same_page=True)

    def test_blank(self):
        images,boxes=demo()
        images[0][:]=255
        with self.assertRaisesRegex(ValueError,'纹理'):
            compare(images,boxes)

    def test_files(self):
        doc=fitz.open()
        doc.new_page()
        for data in (doc.tobytes(),cv.imencode('.png',demo()[0][0])[1].tobytes(),
                     cv.imencode('.jpg',demo()[0][0])[1].tobytes()):
            res=app.test_client().post('/render',headers={'X-PaperCheck':'1'},
                data={'page':'1','file':(io.BytesIO(data),'test')})
            self.assertEqual(res.status_code,200)
            self.assertTrue(res.json['src'].startswith('data:image/png'))

